const express = require('express');
const {
  ObserverUser,
  Team,
  Game,
  Allocation,
  TeamWorkspace,
  GitHubRepository,
  GitHubActivity,
  GitHubCommit,
  StudentGitHubIdentity,
  GitHubSyncLog,
  ProjectSubmission
} = require('../models');
const {
  hashPassword,
  verifyPassword,
  issueSessionCookie,
  requireObserver
} = require('../middleware/auth');
const { cleanString, normalizeTeamId } = require('../middleware/validate');
const { recordAudit } = require('../services/audit.service');

const INITIAL_OBSERVER_PASSWORD = process.env.OBSERVER_INIT_PASSWORD || 'observer123';

async function syncDefaultObserver() {
  const exists = await ObserverUser.findOne({ username: 'observer' }).lean();
  if (!exists) {
    const { salt, hash } = hashPassword(INITIAL_OBSERVER_PASSWORD);
    await ObserverUser.create({
      username: 'observer',
      displayName: 'Monitoring Observer',
      institution: 'SoISDS',
      department: '',
      passwordHash: hash,
      salt,
      active: true
    });
  }
}

function getTeamScopeFilter(user) {
  const filter = {};
  if (user?.department) filter.department = user.department;
  return filter;
}

function toIstHour(dateVal) {
  if (!dateVal) return null;
  const d = new Date(dateVal);
  if (Number.isNaN(d.getTime())) return null;
  const istMs = d.getTime() + (5.5 * 3600 * 1000);
  return new Date(istMs).getUTCHours();
}

function toIstDateKey(dateVal) {
  if (!dateVal) return '';
  const d = new Date(dateVal);
  if (Number.isNaN(d.getTime())) return '';
  const istMs = d.getTime() + (5.5 * 3600 * 1000);
  return new Date(istMs).toISOString().slice(0, 10);
}

function formatTeamName(team) {
  return team?.leaderName ? `${team.teamId} — ${team.leaderName}` : (team?.teamId || '');
}

function createObserverRouter({ rlAuth, rlDashboard }) {
  const router = express.Router();

  // Observer Login
  router.post('/api/observer/login', rlAuth, async (req, res, next) => {
    try {
      const username = String(req.body?.username || '').trim().toLowerCase();
      const password = String(req.body?.password || '');
      if (!username || !password) {
        return res.status(400).json({ error: 'Username and password required' });
      }
      const obs = await ObserverUser.findOne({ username });
      if (!obs || !obs.active || !verifyPassword(password, obs.salt, obs.passwordHash)) {
        return res.status(401).json({ error: 'Invalid Observer credentials or inactive account' });
      }
      obs.lastLoginAt = new Date();
      obs.loginCount = (obs.loginCount || 0) + 1;
      await obs.save();

      const { token, csrfToken } = issueSessionCookie(res, {
        username: obs.username,
        displayName: obs.displayName,
        institution: obs.institution || 'SoISDS',
        department: obs.department || '',
        role: 'observer'
      });

      await recordAudit({
        action: 'OBSERVER_LOGIN',
        details: `Observer ${obs.username} signed in`,
        actor: obs.username,
        actorRole: 'observer',
        ip: req.ip
      });

      res.json({
        ok: true,
        username: obs.username,
        displayName: obs.displayName,
        institution: obs.institution || 'SoISDS',
        department: obs.department || '',
        role: 'observer',
        csrfToken,
        token
      });
    } catch (err) {
      next(err);
    }
  });

  // ============================================================================
  // 1. GITHUB ACTIVITY MONITORING (STUDENT-WISE + COMMIT ANALYTICS)
  // ============================================================================
  router.get('/api/observer/git-activity', requireObserver, rlDashboard, async (req, res, next) => {
    try {
      const scopeFilter = getTeamScopeFilter(req.user);
      const teams = await Team.find(scopeFilter)
        .select('teamId leaderName registerNumber department progressStatus')
        .sort({ teamId: 1 })
        .lean();
      const teamIds = teams.map(t => t.teamId);
      const teamMap = new Map(teams.map(t => [t.teamId, t]));

      const [repos, commits, identities, submissions, activities, lastSync] = await Promise.all([
        GitHubRepository.find({ teamId: { $in: teamIds }, isActive: true })
          .select('repositoryId teamId gameId gameTitle fullName htmlUrl defaultBranch commitCount syncStatus lastSyncedAt latestCommit createdAt')
          .lean(),
        GitHubCommit.find({ teamId: { $in: teamIds }, isBot: { $ne: true } })
          .sort({ committedAt: -1 })
          .limit(2000)
          .lean(),
        StudentGitHubIdentity.find({ teamId: { $in: teamIds } }).lean(),
        ProjectSubmission.find({ teamId: { $in: teamIds }, isLatest: true, status: { $ne: 'Draft' } })
          .select('teamId status submittedAt')
          .lean(),
        GitHubActivity.find({ teamId: { $in: teamIds } })
          .sort({ occurredAt: -1 })
          .limit(80)
          .select('teamId gameId repoFullName eventType branch commitSha summary actorLogin occurredAt')
          .lean(),
        GitHubSyncLog.findOne({ status: { $in: ['Success', 'Partial'] } }).sort({ finishedAt: -1 }).select('finishedAt').lean()
      ]);

      const reposByTeam = new Map();
      for (const r of repos) {
        if (!reposByTeam.has(r.teamId)) reposByTeam.set(r.teamId, []);
        reposByTeam.get(r.teamId).push(r);
      }

      const idByTeam = new Map();
      const idByGithub = new Map();
      for (const idn of identities) {
        idByTeam.set(idn.teamId, idn);
        idByGithub.set(String(idn.githubUsername || '').toLowerCase(), idn);
      }

      const subSet = new Set(submissions.map(s => s.teamId));
      const commitsByTeam = new Map();
      const hourlyBuckets = Array.from({ length: 24 }, (_, h) => ({ hour: `${String(h).padStart(2, '0')}:00`, count: 0 }));
      const dailyMap = new Map();
      const unmatched = [];

      for (const c of commits) {
        if (!commitsByTeam.has(c.teamId)) commitsByTeam.set(c.teamId, []);
        commitsByTeam.get(c.teamId).push(c);

        const h = toIstHour(c.committedAt);
        if (h !== null && hourlyBuckets[h]) hourlyBuckets[h].count++;

        const dk = toIstDateKey(c.committedAt);
        if (dk) dailyMap.set(dk, (dailyMap.get(dk) || 0) + 1);

        const login = String(c.authorLogin || '').toLowerCase();
        if (login && !idByGithub.has(login) && unmatched.length < 100) {
          unmatched.push({
            sha: c.sha,
            teamId: c.teamId,
            gameId: c.gameId,
            repoFullName: c.repoFullName,
            authorLogin: c.authorLogin,
            authorName: c.authorName,
            message: c.message,
            committedAt: c.committedAt
          });
        }
      }

      // Build student-wise rows
      let totalCommits = 0;
      let activeStudents = 0;
      let zeroCommitStudents = 0;
      let connectedAccounts = 0;
      let lastActivityAt = null;

      let students = teams.map(t => {
        const tRepos = reposByTeam.get(t.teamId) || [];
        const tCommits = commitsByTeam.get(t.teamId) || [];
        const idn = idByTeam.get(t.teamId);
        const ghUser = idn?.githubUsername || tRepos[0]?.fullName?.split('/')[0] || '';
        if (idn || tRepos.length > 0) connectedAccounts++;

        const repoCommitSum = tRepos.reduce((s, r) => s + (r.commitCount || 0), 0);
        const commitCount = Math.max(tCommits.length, repoCommitSum);
        totalCommits += commitCount;

        const sortedTimes = tCommits.map(c => new Date(c.committedAt).getTime()).filter(Boolean).sort((a, b) => a - b);
        const firstCommitAt = sortedTimes.length ? new Date(sortedTimes[0]) : null;
        let latestCommitAt = sortedTimes.length ? new Date(sortedTimes[sortedTimes.length - 1]) : null;
        for (const r of tRepos) {
          const ts = r.latestCommit?.timestamp || r.lastSyncedAt;
          if (ts && (!latestCommitAt || new Date(ts) > latestCommitAt)) latestCommitAt = new Date(ts);
        }

        if (latestCommitAt && (!lastActivityAt || latestCommitAt > lastActivityAt)) {
          lastActivityAt = latestCommitAt;
        }

        if (commitCount > 0) activeStudents++;
        else zeroCommitStudents++;

        const primaryRepo = tRepos[0] || null;
        return {
          studentName: t.leaderName || t.teamId,
          registerNumber: t.registerNumber || '—',
          teamId: t.teamId,
          teamName: formatTeamName(t),
          department: t.department || '—',
          githubUsername: ghUser || 'Not Linked',
          repositoryName: primaryRepo ? primaryRepo.fullName : 'Not Connected',
          repositoryUrl: primaryRepo ? primaryRepo.htmlUrl : '',
          reposConnected: tRepos.length,
          reposSubmitted: subSet.has(t.teamId) ? tRepos.length : 0,
          totalCommits: commitCount,
          firstCommitAt,
          latestCommitAt,
          branch: primaryRepo?.defaultBranch || (tCommits[0]?.branch || '—'),
          lastActivityAt: latestCommitAt,
          activityStatus: commitCount > 0 ? 'Active' : (tRepos.length > 0 ? 'Idle (0 Commits)' : 'Inactive')
        };
      });

      // Apply search & filters
      const q = cleanString(req.query.q, 100).toLowerCase();
      const dept = cleanString(req.query.department, 60);
      const branch = cleanString(req.query.branch, 60);
      const status = cleanString(req.query.status, 40);
      const zeroOnly = req.query.zeroCommits === 'true';
      const dateFrom = req.query.dateFrom ? new Date(req.query.dateFrom) : null;
      const dateTo = req.query.dateTo ? new Date(req.query.dateTo) : null;
      const sort = cleanString(req.query.sort, 30) || 'commits_desc';

      students = students.filter(s => {
        if (dept && s.department !== dept) return false;
        if (branch && s.branch !== branch) return false;
        if (zeroOnly && s.totalCommits > 0) return false;
        if (status && s.activityStatus !== status) return false;
        if (dateFrom && s.latestCommitAt && new Date(s.latestCommitAt) < dateFrom) return false;
        if (dateTo && s.latestCommitAt && new Date(s.latestCommitAt) > dateTo) return false;
        if (q) {
          const hay = `${s.studentName} ${s.registerNumber} ${s.teamId} ${s.department} ${s.githubUsername} ${s.repositoryName}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      });

      if (sort === 'commits_asc') students.sort((a, b) => a.totalCommits - b.totalCommits || a.teamId.localeCompare(b.teamId));
      else if (sort === 'latest') students.sort((a, b) => (new Date(b.latestCommitAt || 0) - new Date(a.latestCommitAt || 0)));
      else if (sort === 'earliest') students.sort((a, b) => (new Date(a.firstCommitAt || 8640000000000000) - new Date(b.firstCommitAt || 8640000000000000)));
      else students.sort((a, b) => b.totalCommits - a.totalCommits || a.teamId.localeCompare(b.teamId));

      const teamComparison = [...students]
        .sort((a, b) => b.totalCommits - a.totalCommits)
        .slice(0, 12)
        .map(s => ({ teamId: s.teamId, commits: s.totalCommits }));

      const repoActivity = [...repos]
        .sort((a, b) => (b.commitCount || 0) - (a.commitCount || 0))
        .slice(0, 12)
        .map(r => ({ repo: r.fullName, gameId: r.gameId, commits: r.commitCount || 0 }));

      const recentTimeline = commits.slice(0, 40).map(c => {
        const t = teamMap.get(c.teamId) || {};
        return {
          sha: c.sha,
          teamId: c.teamId,
          studentName: t.leaderName || c.authorName || c.authorLogin || c.teamId,
          gameId: c.gameId || '',
          message: c.message,
          authorLogin: c.authorLogin,
          repoFullName: c.repoFullName,
          branch: c.branch || 'main',
          committedAt: c.committedAt,
          pushTime: c.pushTime || null,
          linesAdded: c.linesAdded || 0,
          linesDeleted: c.linesDeleted || 0,
          url: c.url || ''
        };
      });

      const dailyHeatmap = [...dailyMap.entries()]
        .sort((a, b) => a[0].localeCompare(b[0]))
        .slice(-30)
        .map(([date, count]) => ({ date, count }));

      res.json({
        ok: true,
        summary: {
          totalStudents: teams.length,
          totalGitHubConnected: connectedAccounts,
          totalReposConnected: repos.length,
          totalReposSubmitted: repos.filter(r => subSet.has(r.teamId)).length,
          totalCommits,
          activeStudents,
          inactiveStudents: Math.max(0, teams.length - activeStudents),
          zeroCommitStudents,
          lastActivityAt,
          lastSyncedAt: lastSync?.finishedAt || null
        },
        students,
        hourlyDistribution: hourlyBuckets,
        dailyHeatmap,
        teamComparison,
        repoActivity,
        recentTimeline,
        recentActivity: activities,
        unmatchedContributions: unmatched,
        departments: [...new Set(teams.map(t => t.department).filter(Boolean))].sort(),
        branches: [...new Set(repos.map(r => r.defaultBranch).filter(Boolean))].sort()
      });
    } catch (err) {
      next(err);
    }
  });

  // Individual Student Detailed Monitoring View
  router.get('/api/observer/students/:id', requireObserver, rlDashboard, async (req, res, next) => {
    try {
      const idParam = cleanString(req.params.id, 60).toUpperCase();
      const scopeFilter = getTeamScopeFilter(req.user);
      const team = await Team.findOne({
        ...scopeFilter,
        $or: [{ teamId: idParam }, { registerNumber: idParam }]
      }).select('teamId leaderName registerNumber department leaderClass classSheet progressStatus').lean();

      if (!team) {
        return res.status(404).json({ error: 'Student / Team not found within your authorized scope' });
      }

      const [repos, commits, identity, submissions] = await Promise.all([
        GitHubRepository.find({ teamId: team.teamId, isActive: true }).lean(),
        GitHubCommit.find({ teamId: team.teamId, isBot: { $ne: true } }).sort({ committedAt: -1 }).lean(),
        StudentGitHubIdentity.findOne({ teamId: team.teamId }).lean(),
        ProjectSubmission.find({ teamId: team.teamId }).sort({ version: -1 }).select('version projectTitle status submittedAt updatedAt githubRepoFullName').lean()
      ]);

      const hourlyTimeline = Array.from({ length: 24 }, (_, h) => ({ hour: `${String(h).padStart(2, '0')}:00`, count: 0 }));
      const dailyMap = new Map();
      let linesAdded = 0;
      let linesDeleted = 0;
      const modifiedFiles = new Set();

      for (const c of commits) {
        const h = toIstHour(c.committedAt);
        if (h !== null && hourlyTimeline[h]) hourlyTimeline[h].count++;
        const dk = toIstDateKey(c.committedAt);
        if (dk) dailyMap.set(dk, (dailyMap.get(dk) || 0) + 1);
        linesAdded += (c.linesAdded || 0);
        linesDeleted += (c.linesDeleted || 0);
        (c.filesModified || []).forEach(f => modifiedFiles.add(f));
      }

      const times = commits.map(c => new Date(c.committedAt).getTime()).filter(Boolean).sort((a, b) => a - b);

      res.json({
        ok: true,
        student: {
          studentName: team.leaderName,
          registerNumber: team.registerNumber,
          department: team.department,
          className: team.leaderClass || team.classSheet || ''
        },
        githubProfile: {
          username: identity?.githubUsername || repos[0]?.fullName?.split('/')[0] || 'Not Linked',
          verified: Boolean(identity?.verified)
        },
        team: {
          teamId: team.teamId,
          teamName: formatTeamName(team),
          progressStatus: team.progressStatus || 'Not Started'
        },
        repositories: repos.map(r => ({
          repositoryId: r.repositoryId,
          gameId: r.gameId,
          gameTitle: r.gameTitle,
          fullName: r.fullName,
          htmlUrl: r.htmlUrl,
          defaultBranch: r.defaultBranch,
          commitCount: r.commitCount || 0,
          lastSyncedAt: r.lastSyncedAt
        })),
        commits,
        hourlyTimeline,
        dailyContributions: [...dailyMap.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([date, count]) => ({ date, count })),
        submissionHistory: submissions,
        totals: {
          totalCommits: commits.length,
          firstActivityAt: times.length ? new Date(times[0]) : null,
          lastActivityAt: times.length ? new Date(times[times.length - 1]) : null,
          linesAdded,
          linesDeleted,
          filesModifiedCount: modifiedFiles.size
        }
      });
    } catch (err) {
      next(err);
    }
  });

  // Searchable Complete Commit History
  router.get('/api/observer/commits', requireObserver, rlDashboard, async (req, res, next) => {
    try {
      const scopeFilter = getTeamScopeFilter(req.user);
      const teams = await Team.find(scopeFilter).select('teamId leaderName department').lean();
      const teamIds = teams.map(t => t.teamId);
      const teamMap = new Map(teams.map(t => [t.teamId, t]));

      const filter = { teamId: { $in: teamIds }, isBot: { $ne: true } };
      if (req.query.sha) filter.sha = new RegExp(cleanString(req.query.sha, 40), 'i');
      if (req.query.branch) filter.branch = cleanString(req.query.branch, 60);
      if (req.query.teamId) filter.teamId = normalizeTeamId(req.query.teamId);

      const commits = await GitHubCommit.find(filter).sort({ committedAt: -1 }).limit(300).lean();
      const q = cleanString(req.query.q, 100).toLowerCase();
      const enriched = commits.map(c => {
        const t = teamMap.get(c.teamId) || {};
        return { ...c, studentName: t.leaderName || c.authorName || '', department: t.department || '' };
      }).filter(c => {
        if (!q) return true;
        return `${c.sha} ${c.message} ${c.authorLogin} ${c.studentName} ${c.teamId} ${c.repoFullName}`.toLowerCase().includes(q);
      });

      res.json({ ok: true, total: enriched.length, commits: enriched });
    } catch (err) {
      next(err);
    }
  });

  // ============================================================================
  // 2. REPOSITORY & GAME SUBMISSIONS
  // ============================================================================
  router.get('/api/observer/submissions', requireObserver, rlDashboard, async (req, res, next) => {
    try {
      const scopeFilter = getTeamScopeFilter(req.user);
      const [teams, repos, latestSubs, latestAlloc] = await Promise.all([
        Team.find(scopeFilter).select('teamId leaderName department').sort({ teamId: 1 }).lean(),
        GitHubRepository.find({ isActive: true }).lean(),
        ProjectSubmission.find({ isLatest: true }).select('teamId projectTitle status version submittedAt updatedAt githubRepoFullName').lean(),
        Allocation.findOne({ status: { $in: ['Published', 'Locked'] } }).sort({ createdAt: -1 }).select('assignments').lean()
      ]);

      const teamIds = new Set(teams.map(t => t.teamId));
      const scopedRepos = repos.filter(r => teamIds.has(r.teamId));
      const subMap = new Map(latestSubs.map(s => [s.teamId, s]));

      const firstGameMap = new Map();
      for (const a of (latestAlloc?.assignments || [])) {
        const tid = normalizeTeamId(a.teamId);
        if (teamIds.has(tid) && !firstGameMap.has(tid)) firstGameMap.set(tid, a.gameId);
      }

      let gamesSubmitted = 0;
      let reposSubmitted = 0;
      let latestSubmissionAt = null;

      const items = teams.map(t => {
        const sub = subMap.get(t.teamId);
        const tRepos = scopedRepos.filter(r => r.teamId === t.teamId);
        const primaryRepo = tRepos[0] || null;
        const isSubmitted = Boolean(sub && sub.status !== 'Draft');
        if (isSubmitted) {
          gamesSubmitted++;
          reposSubmitted += tRepos.length;
          if (sub.submittedAt && (!latestSubmissionAt || new Date(sub.submittedAt) > new Date(latestSubmissionAt))) {
            latestSubmissionAt = sub.submittedAt;
          }
        }
        return {
          teamId: t.teamId,
          teamName: formatTeamName(t),
          studentName: t.leaderName || t.teamId,
          department: t.department || '',
          gameId: primaryRepo?.gameId || firstGameMap.get(t.teamId) || '—',
          gameTitle: sub?.projectTitle || primaryRepo?.gameTitle || '—',
          repositoryId: primaryRepo?.repositoryId || 0,
          repoName: primaryRepo?.fullName || sub?.githubRepoFullName || 'Not Connected',
          repoUrl: primaryRepo?.htmlUrl || '',
          repoCreatedAt: primaryRepo?.createdAt || null,
          repoSubmittedAt: isSubmitted ? (sub.submittedAt || sub.updatedAt) : null,
          lastUpdatedAt: sub?.updatedAt || primaryRepo?.lastSyncedAt || null,
          totalCommits: tRepos.reduce((s, r) => s + (r.commitCount || 0), 0),
          totalContributors: tRepos.reduce((s, r) => s + (r.contributors?.length || 0), 0),
          languages: primaryRepo?.language || '—',
          submissionStatus: sub ? sub.status : 'Pending',
          repoAccessibility: primaryRepo ? (primaryRepo.isPrivate ? 'Private (App Authorized)' : 'Public') : 'N/A'
        };
      });

      const totalTeams = teams.length;
      const totalPendingSubmissions = Math.max(0, totalTeams - gamesSubmitted);

      res.json({
        ok: true,
        summary: {
          totalGamesSubmitted: gamesSubmitted,
          totalReposSubmitted: reposSubmitted,
          totalReposCreated: scopedRepos.length,
          totalReposConnected: scopedRepos.length,
          totalPendingSubmissions,
          teamsYetToSubmit: totalPendingSubmissions,
          overallSubmissionPct: totalTeams ? Math.round((gamesSubmitted / totalTeams) * 100) : 0,
          latestSubmissionAt
        },
        submissions: items
      });
    } catch (err) {
      next(err);
    }
  });

  // Repository Drill-down for Observer
  router.get('/api/observer/repositories/:repositoryId', requireObserver, rlDashboard, async (req, res, next) => {
    try {
      const repoId = Number(req.params.repositoryId);
      const repo = await GitHubRepository.findOne({ repositoryId: repoId, isActive: true }).lean();
      if (!repo) return res.status(404).json({ error: 'Repository not found' });

      const team = await Team.findOne({ teamId: repo.teamId, ...getTeamScopeFilter(req.user) }).select('teamId leaderName department').lean();
      if (!team) return res.status(403).json({ error: 'Forbidden: Repository outside your authorized scope' });

      const commits = await GitHubCommit.find({ repositoryId: repoId, isBot: { $ne: true } }).sort({ committedAt: -1 }).limit(300).lean();
      const contribMap = new Map();
      for (const c of commits) {
        const key = c.authorLogin || c.authorName || 'unknown';
        contribMap.set(key, (contribMap.get(key) || 0) + 1);
      }

      res.json({
        ok: true,
        repository: repo,
        team: { teamId: team.teamId, teamName: formatTeamName(team), department: team.department },
        contributors: [...contribMap.entries()].map(([author, commitsCount]) => ({ author, commits: commitsCount })).sort((a, b) => b.commits - a.commits),
        commits
      });
    } catch (err) {
      next(err);
    }
  });

  // ============================================================================
  // 3. TEAMS & STUDENT MONITORING + EXPANDABLE HIERARCHY
  // ============================================================================
  router.get('/api/observer/teams', requireObserver, rlDashboard, async (req, res, next) => {
    try {
      const scopeFilter = getTeamScopeFilter(req.user);
      const teams = await Team.find(scopeFilter).select('teamId leaderName registerNumber department progressStatus').sort({ teamId: 1 }).lean();
      const teamIds = teams.map(t => t.teamId);

      const [workspaces, repos, subs, commits] = await Promise.all([
        TeamWorkspace.find({ teamId: { $in: teamIds } }).select('teamId operationalProgress.completionPct').lean(),
        GitHubRepository.find({ teamId: { $in: teamIds }, isActive: true }).select('teamId gameId gameTitle fullName defaultBranch commitCount repositoryId').lean(),
        ProjectSubmission.find({ teamId: { $in: teamIds }, isLatest: true }).select('teamId status').lean(),
        GitHubCommit.find({ teamId: { $in: teamIds }, isBot: { $ne: true } }).select('teamId committedAt').lean()
      ]);

      const wsMap = new Map(workspaces.map(w => [w.teamId, w.operationalProgress?.completionPct || 0]));
      const subMap = new Map(subs.map(s => [s.teamId, s.status]));
      const reposByTeam = new Map();
      for (const r of repos) {
        if (!reposByTeam.has(r.teamId)) reposByTeam.set(r.teamId, []);
        reposByTeam.get(r.teamId).push(r);
      }
      const commitsByTeam = new Map();
      for (const c of commits) {
        if (!commitsByTeam.has(c.teamId)) commitsByTeam.set(c.teamId, []);
        commitsByTeam.get(c.teamId).push(c);
      }

      let activeTeams = 0;
      let teamsWithGitHub = 0;
      let teamsZeroCommits = 0;
      let teamsCompletedSubmission = 0;

      const deptHierarchy = new Map();

      const list = teams.map(t => {
        const tRepos = reposByTeam.get(t.teamId) || [];
        const tCommits = commitsByTeam.get(t.teamId) || [];
        const commitCount = Math.max(tCommits.length, tRepos.reduce((s, r) => s + (r.commitCount || 0), 0));
        const opPct = wsMap.get(t.teamId) || 0;
        const subStatus = subMap.get(t.teamId) || 'Pending';
        const isSubmitted = subStatus !== 'Pending' && subStatus !== 'Draft';
        const isActive = opPct > 0 || tRepos.length > 0 || isSubmitted || (t.progressStatus && t.progressStatus !== 'Not Started');

        if (isActive) activeTeams++;
        if (tRepos.length > 0) teamsWithGitHub++;
        if (commitCount === 0) teamsZeroCommits++;
        if (isSubmitted) teamsCompletedSubmission++;

        const times = tCommits.map(c => new Date(c.committedAt).getTime()).filter(Boolean).sort((a, b) => a - b);
        const dept = t.department || 'General';
        if (!deptHierarchy.has(dept)) deptHierarchy.set(dept, []);
        deptHierarchy.get(dept).push({
          teamId: t.teamId,
          teamName: formatTeamName(t),
          studentName: t.leaderName,
          registerNumber: t.registerNumber,
          repositories: tRepos.map(r => ({
            repositoryId: r.repositoryId,
            gameId: r.gameId,
            fullName: r.fullName,
            branch: r.defaultBranch || 'main',
            commitCount: r.commitCount || 0
          }))
        });

        return {
          teamId: t.teamId,
          teamName: formatTeamName(t),
          department: dept,
          studentName: t.leaderName,
          registerNumber: t.registerNumber,
          totalCommits: commitCount,
          totalRepos: tRepos.length,
          submittedGames: isSubmitted ? 1 : 0,
          firstCommitAt: times.length ? new Date(times[0]) : null,
          lastCommitAt: times.length ? new Date(times[times.length - 1]) : null,
          status: isActive ? 'Active' : 'Inactive',
          participationStatus: t.progressStatus || (isActive ? 'In Progress' : 'Not Started'),
          submissionStatus: subStatus
        };
      });

      res.json({
        ok: true,
        summary: {
          totalTeams: teams.length,
          totalStudents: teams.length,
          activeTeams,
          inactiveTeams: Math.max(0, teams.length - activeTeams),
          teamsWithGitHub,
          teamsZeroCommits,
          teamsCompletedSubmission,
          teamsPendingSubmission: Math.max(0, teams.length - teamsCompletedSubmission)
        },
        teams: list,
        hierarchy: {
          institution: req.user.institution || 'SoISDS',
          departments: [...deptHierarchy.entries()].map(([department, dTeams]) => ({ department, teams: dTeams }))
        }
      });
    } catch (err) {
      next(err);
    }
  });

  // Team Detailed View for Observer
  router.get('/api/observer/teams/:teamId', requireObserver, rlDashboard, async (req, res, next) => {
    try {
      const teamId = normalizeTeamId(req.params.teamId);
      const team = await Team.findOne({ teamId, ...getTeamScopeFilter(req.user) })
        .select('teamId leaderName registerNumber department progressStatus')
        .lean();
      if (!team) return res.status(404).json({ error: 'Team not found in your authorized scope' });

      const [repos, commits, subs, identities] = await Promise.all([
        GitHubRepository.find({ teamId, isActive: true }).lean(),
        GitHubCommit.find({ teamId, isBot: { $ne: true } }).sort({ committedAt: -1 }).lean(),
        ProjectSubmission.find({ teamId }).sort({ version: -1 }).select('version projectTitle status submittedAt').lean(),
        StudentGitHubIdentity.find({ teamId }).lean()
      ]);

      const totalCommits = Math.max(commits.length, repos.reduce((s, r) => s + (r.commitCount || 0), 0));
      const members = [
        {
          name: team.leaderName,
          registerNumber: team.registerNumber,
          githubUsername: identities[0]?.githubUsername || repos[0]?.fullName?.split('/')[0] || 'Not Linked',
          commitCount: totalCommits,
          repoCount: repos.length,
          contributionPct: totalCommits > 0 ? 100 : 0
        }
      ];

      const times = commits.map(c => new Date(c.committedAt).getTime()).filter(Boolean).sort((a, b) => a - b);

      res.json({
        ok: true,
        team: {
          teamId: team.teamId,
          teamName: formatTeamName(team),
          department: team.department,
          totalCommits,
          totalRepos: repos.length,
          submittedGames: subs.filter(s => s.status !== 'Draft').length,
          firstCommitAt: times.length ? new Date(times[0]) : null,
          lastCommitAt: times.length ? new Date(times[times.length - 1]) : null
        },
        members,
        repositories: repos,
        timeline: commits.slice(0, 50)
      });
    } catch (err) {
      next(err);
    }
  });

  return router;
}

module.exports = {
  createObserverRouter,
  syncDefaultObserver,
  INITIAL_OBSERVER_PASSWORD
};
