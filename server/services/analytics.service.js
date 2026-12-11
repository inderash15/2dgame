const {
  Team,
  Mentor,
  TeamWorkspace,
  TeamTask,
  Milestone,
  GitHubRepository,
  GitHubCommit,
  GitHubActivity,
  StudentGitHubIdentity,
  ProjectSubmission,
  Evaluation,
  ProgressUpdate,
  AuditLog
} = require('../models');

const DEFAULT_TTL_MS = 30 * 1000;
const analyticsCache = new Map();

function getCached(key) {
  const entry = analyticsCache.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    analyticsCache.delete(key);
    return null;
  }
  return entry.value;
}

function setCached(key, value, ttlMs = DEFAULT_TTL_MS) {
  analyticsCache.set(key, {
    value,
    expiresAt: Date.now() + ttlMs
  });
  return value;
}

function clearAnalyticsCache() {
  analyticsCache.clear();
}

function normalizeRole(user) {
  return String(user?.role || '').trim().toLowerCase();
}

function isSyncFailedOrUnknown(syncStatus) {
  const s = String(syncStatus || '').toLowerCase();
  return !s || s === 'error' || s === 'failed' || s === 'unknown';
}

function buildTeamScopeQuery(user, filters = {}) {
  const role = normalizeRole(user);
  const query = {};

  if (role === 'hod' && user?.department) {
    query.department = user.department;
  } else if (role === 'faculty_mentor' || role === 'mentor') {
    const mentorName = user?.displayName || user?.username || '';
    if (mentorName) query.facultyMentor = mentorName;
  } else if (role === 'team_leader' || role === 'team') {
    const tid = String(user?.teamId || '').trim().toUpperCase();
    query.teamId = tid || '__NONE__';
  }

  if (filters.department && !query.department) {
    query.department = filters.department;
  }
  if (filters.mentor && !query.facultyMentor) {
    query.facultyMentor = filters.mentor;
  }
  if (filters.status) {
    query.progressStatus = filters.status;
  }
  if (filters.teamId && !query.teamId) {
    query.teamId = String(filters.teamId).trim().toUpperCase();
  }

  return query;
}

function canAccessTeam(user, team) {
  if (!team) return false;
  const role = normalizeRole(user);
  if (role === 'admin' || role === 'superadmin') return true;
  if (role === 'hod') {
    return !user?.department || team.department === user.department;
  }
  if (role === 'faculty_mentor' || role === 'mentor') {
    const mentorName = user?.displayName || user?.username || '';
    return team.facultyMentor === mentorName;
  }
  if (role === 'team_leader' || role === 'team') {
    return team.teamId === String(user?.teamId || '').trim().toUpperCase();
  }
  return false;
}

async function getDashboardAnalytics(user, filters = {}) {
  const cacheKey = `dashboard:${normalizeRole(user)}:${user?.department || ''}:${user?.displayName || user?.username || ''}:${user?.teamId || ''}:${JSON.stringify(filters)}`;
  const cached = getCached(cacheKey);
  if (cached) return cached;

  const teamQuery = buildTeamScopeQuery(user, filters);
  const teams = await Team.find(teamQuery)
    .select('teamId leaderName registerNumber department facultyMentor progressStatus completionPct lastProgressUpdate updatedAt')
    .lean();

  const teamIds = teams.map(t => t.teamId);
  const teamIdFilter = teamIds.length ? { $in: teamIds } : { $in: [] };

  const now = new Date();
  const fourteenDaysAgo = new Date(now.getTime() - 14 * 86400000);

  const mentorQuery = { active: true };
  if (teamQuery.department) mentorQuery.department = teamQuery.department;

  const [
    totalMentors,
    identitiesCount,
    repos,
    workspaces,
    submissions,
    evaluations,
    overdueTasks,
    completedMilestones
  ] = await Promise.all([
    Mentor.countDocuments(mentorQuery),
    StudentGitHubIdentity.countDocuments({ teamId: teamIdFilter }),
    GitHubRepository.find({ teamId: teamIdFilter, isActive: { $ne: false } })
      .select('teamId commitCount syncStatus lastSyncedAt latestContributionAt latestCommit')
      .lean(),
    TeamWorkspace.find({ teamId: teamIdFilter })
      .select('teamId operationalProgress.lastActivityAt')
      .lean(),
    ProjectSubmission.find({ teamId: teamIdFilter })
      .select('teamId status')
      .lean(),
    Evaluation.find({ teamId: teamIdFilter })
      .select('teamId status')
      .lean(),
    TeamTask.countDocuments({
      teamId: teamIdFilter,
      dueDate: { $lt: now },
      status: { $nin: ['Completed', 'Done', 'completed', 'done'] }
    }),
    Milestone.countDocuments({
      teamId: teamIdFilter,
      status: { $in: ['Completed', 'completed'] }
    })
  ]);

  const reposByTeam = new Map();
  for (const r of repos) {
    if (!reposByTeam.has(r.teamId)) reposByTeam.set(r.teamId, []);
    reposByTeam.get(r.teamId).push(r);
  }

  const workspaceByTeam = new Map(workspaces.map(w => [w.teamId, w]));

  const classification = {
    'zero-commits': [],
    'below-15': [],
    '15-30': [],
    '31-50': [],
    '50+': [],
    'no-repo': [],
    'inactive': [],
    'sync-failed/unknown': []
  };

  let activeTeams = 0;
  let inactiveTeams = 0;
  let totalGitHubCommits = 0;
  let zeroCommitTeams = 0;
  let below15Commits = 0;
  let commits15Plus = 0;
  let teamsWithoutLinkedRepos = 0;

  for (const team of teams) {
    const teamRepos = reposByTeam.get(team.teamId) || [];
    const ws = workspaceByTeam.get(team.teamId);

    const latestRepoActivity = teamRepos.reduce((maxDate, r) => {
      const candidate = r.latestContributionAt || r.latestCommit?.committedAt || r.lastSyncedAt;
      if (!candidate) return maxDate;
      const d = new Date(candidate);
      return !maxDate || d > maxDate ? d : maxDate;
    }, null);

    const lastActivity = [
      team.lastProgressUpdate ? new Date(team.lastProgressUpdate) : null,
      ws?.operationalProgress?.lastActivityAt ? new Date(ws.operationalProgress.lastActivityAt) : null,
      latestRepoActivity
    ].filter(Boolean).sort((a, b) => b - a)[0] || null;

    const isActive = Boolean(lastActivity && lastActivity >= fourteenDaysAgo);
    if (isActive) {
      activeTeams += 1;
    } else {
      inactiveTeams += 1;
      classification.inactive.push(team.teamId);
    }

    if (teamRepos.length === 0) {
      teamsWithoutLinkedRepos += 1;
      classification['no-repo'].push(team.teamId);
      continue;
    }

    const teamCommits = teamRepos.reduce((sum, r) => sum + (r.commitCount || 0), 0);
    totalGitHubCommits += teamCommits;

    const allSyncFailedOrUnknown = teamRepos.every(r => isSyncFailedOrUnknown(r.syncStatus));
    if (teamCommits === 0 && allSyncFailedOrUnknown) {
      classification['sync-failed/unknown'].push(team.teamId);
      continue;
    }

    if (teamCommits === 0) {
      zeroCommitTeams += 1;
      classification['zero-commits'].push(team.teamId);
    } else if (teamCommits < 15) {
      below15Commits += 1;
      classification['below-15'].push(team.teamId);
    } else {
      commits15Plus += 1;
      if (teamCommits <= 30) {
        classification['15-30'].push(team.teamId);
      } else if (teamCommits <= 50) {
        classification['31-50'].push(team.teamId);
      } else {
        classification['50+'].push(team.teamId);
      }
    }
  }

  let pendingSubmissions = 0;
  let approvedSubmissions = 0;
  let rejectedSubmissions = 0;
  for (const s of submissions) {
    const st = String(s.status || '').toLowerCase();
    if (st === 'approved' || st === 'accepted') approvedSubmissions += 1;
    else if (st === 'rejected') rejectedSubmissions += 1;
    else pendingSubmissions += 1;
  }

  let pendingEvaluations = 0;
  let completedEvaluations = 0;
  for (const e of evaluations) {
    const st = String(e.status || '').toLowerCase();
    if (st === 'completed' || st === 'submitted' || st === 'finalized') completedEvaluations += 1;
    else pendingEvaluations += 1;
  }

  const result = {
    ok: true,
    kpis: {
      totalTeams: teams.length,
      totalStudents: identitiesCount > 0 ? identitiesCount : teams.length,
      totalMentors,
      activeTeams,
      inactiveTeams,
      totalGitHubCommits,
      zeroCommitTeams,
      below15Commits,
      commits15Plus,
      teamsWithoutLinkedRepos,
      pendingSubmissions,
      approvedSubmissions,
      rejectedSubmissions,
      pendingEvaluations,
      completedEvaluations,
      overdueTasks,
      completedMilestones
    },
    githubClassification: {
      counts: {
        'zero-commits': classification['zero-commits'].length,
        'below-15': classification['below-15'].length,
        '15-30': classification['15-30'].length,
        '31-50': classification['31-50'].length,
        '50+': classification['50+'].length,
        'no-repo': classification['no-repo'].length,
        'inactive': classification.inactive.length,
        'sync-failed/unknown': classification['sync-failed/unknown'].length
      },
      teams: classification
    },
    generatedAt: now.toISOString()
  };

  return setCached(cacheKey, result);
}

async function getRiskAlerts(user, thresholds = {}) {
  const {
    minCommits = 15,
    inactiveWarningDays = 7,
    inactiveCriticalDays = 15
  } = thresholds;

  const cacheKey = `risks:${normalizeRole(user)}:${user?.department || ''}:${user?.displayName || user?.username || ''}:${user?.teamId || ''}:${minCommits}:${inactiveWarningDays}:${inactiveCriticalDays}`;
  const cached = getCached(cacheKey);
  if (cached) return cached;

  const teamQuery = buildTeamScopeQuery(user);
  const teams = await Team.find(teamQuery)
    .select('teamId leaderName department facultyMentor lastProgressUpdate')
    .lean();

  const teamIds = teams.map(t => t.teamId);
  const teamIdFilter = teamIds.length ? { $in: teamIds } : { $in: [] };
  const now = new Date();
  const warnCutoff = new Date(now.getTime() - inactiveWarningDays * 86400000);
  const critCutoff = new Date(now.getTime() - inactiveCriticalDays * 86400000);

  const [repos, overdueMilestones, incompleteTasks, pendingSubs, pendingEvals] = await Promise.all([
    GitHubRepository.find({ teamId: teamIdFilter, isActive: { $ne: false } })
      .select('teamId fullName commitCount syncStatus lastSyncedAt latestContributionAt latestCommit')
      .lean(),
    Milestone.aggregate([
      { $match: { teamId: teamIdFilter, dueDate: { $lt: now }, status: { $nin: ['Completed', 'completed'] } } },
      { $group: { _id: '$teamId', count: { $sum: 1 } } }
    ]),
    TeamTask.aggregate([
      { $match: { teamId: teamIdFilter, status: { $nin: ['Completed', 'Done', 'completed', 'done'] } } },
      { $group: { _id: '$teamId', count: { $sum: 1 } } }
    ]),
    ProjectSubmission.aggregate([
      { $match: { teamId: teamIdFilter, status: { $nin: ['Approved', 'Accepted', 'Rejected', 'approved', 'accepted', 'rejected'] } } },
      { $group: { _id: '$teamId', count: { $sum: 1 } } }
    ]),
    Evaluation.aggregate([
      { $match: { teamId: teamIdFilter, status: { $nin: ['Completed', 'Submitted', 'Finalized', 'completed', 'submitted', 'finalized'] } } },
      { $group: { _id: '$teamId', count: { $sum: 1 } } }
    ])
  ]);

  const reposByTeam = new Map();
  for (const r of repos) {
    if (!reposByTeam.has(r.teamId)) reposByTeam.set(r.teamId, []);
    reposByTeam.get(r.teamId).push(r);
  }

  const toCountMap = (agg) => new Map(agg.map(x => [x._id, x.count]));
  const milestoneMap = toCountMap(overdueMilestones);
  const taskMap = toCountMap(incompleteTasks);
  const subMap = toCountMap(pendingSubs);
  const evalMap = toCountMap(pendingEvals);

  const alerts = [];

  for (const team of teams) {
    const teamRepos = reposByTeam.get(team.teamId) || [];
    const teamAlerts = [];

    if (teamRepos.length === 0) {
      teamAlerts.push({ type: 'missing_repo', severity: 'high', message: 'No GitHub repository linked' });
    } else {
      const totalCommits = teamRepos.reduce((s, r) => s + (r.commitCount || 0), 0);
      const anySyncFailed = teamRepos.some(r => isSyncFailedOrUnknown(r.syncStatus));
      const allSyncFailed = teamRepos.every(r => isSyncFailedOrUnknown(r.syncStatus));

      if (anySyncFailed) {
        teamAlerts.push({ type: 'failed_sync', severity: 'medium', message: 'GitHub repository sync failed or unknown' });
      }

      if (!allSyncFailed) {
        if (totalCommits === 0) {
          teamAlerts.push({ type: 'zero_commit', severity: 'critical', message: 'Zero commits recorded' });
        } else if (totalCommits < minCommits) {
          teamAlerts.push({ type: 'below_min_commits', severity: 'medium', message: `Only ${totalCommits} commits (< ${minCommits})` });
        }
      }

      const latestActivity = teamRepos.reduce((maxDate, r) => {
        const candidate = r.latestContributionAt || r.latestCommit?.committedAt || r.lastSyncedAt;
        if (!candidate) return maxDate;
        const d = new Date(candidate);
        return !maxDate || d > maxDate ? d : maxDate;
      }, team.lastProgressUpdate ? new Date(team.lastProgressUpdate) : null);

      if (!latestActivity || latestActivity < critCutoff) {
        teamAlerts.push({ type: 'inactive_15d', severity: 'high', message: `Inactive for ${inactiveCriticalDays}+ days` });
      } else if (latestActivity < warnCutoff) {
        teamAlerts.push({ type: 'inactive_7d', severity: 'medium', message: `Inactive for ${inactiveWarningDays}+ days` });
      }
    }

    const overdueM = milestoneMap.get(team.teamId) || 0;
    if (overdueM > 0) {
      teamAlerts.push({ type: 'overdue_milestones', severity: 'high', message: `${overdueM} overdue milestone(s)` });
    }

    const incTasks = taskMap.get(team.teamId) || 0;
    if (incTasks > 0) {
      teamAlerts.push({ type: 'incomplete_tasks', severity: 'low', message: `${incTasks} incomplete task(s)` });
    }

    const pSubs = subMap.get(team.teamId) || 0;
    if (pSubs > 0) {
      teamAlerts.push({ type: 'pending_submissions', severity: 'medium', message: `${pSubs} pending submission(s)` });
    }

    const pEvals = evalMap.get(team.teamId) || 0;
    if (pEvals > 0) {
      teamAlerts.push({ type: 'pending_evaluations', severity: 'medium', message: `${pEvals} pending evaluation(s)` });
    }

    if (teamAlerts.length > 0) {
      alerts.push({
        teamId: team.teamId,
        leaderName: team.leaderName,
        department: team.department,
        facultyMentor: team.facultyMentor,
        alerts: teamAlerts
      });
    }
  }

  return setCached(cacheKey, {
    ok: true,
    totalTeamsWithAlerts: alerts.length,
    alerts,
    generatedAt: now.toISOString()
  });
}

async function globalSearch(user, query = '', filters = {}, page = 1, limit = 25) {
  const safePage = Math.max(1, Number(page) || 1);
  const safeLimit = Math.min(100, Math.max(1, Number(limit) || 25));
  const q = String(query || '').trim();
  const teamScope = buildTeamScopeQuery(user, filters);

  const scopedTeams = await Team.find(teamScope)
    .select('teamId leaderName registerNumber department facultyMentor progressStatus completionPct')
    .lean();

  const scopedTeamIds = scopedTeams.map(t => t.teamId);
  if (scopedTeamIds.length === 0) {
    return { ok: true, total: 0, page: safePage, limit: safeLimit, items: [] };
  }

  const teamIdFilter = { $in: scopedTeamIds };
  const [workspaces, repos, submissions, identities] = await Promise.all([
    TeamWorkspace.find({ teamId: teamIdFilter }).select('teamId projectTitle').lean(),
    GitHubRepository.find({ teamId: teamIdFilter, isActive: { $ne: false } }).select('teamId fullName htmlUrl commitCount').lean(),
    ProjectSubmission.find({ teamId: teamIdFilter }).select('teamId title status submittedAt').lean(),
    StudentGitHubIdentity.find({ teamId: teamIdFilter }).select('teamId studentName studentId githubUsername').lean()
  ]);

  const wsMap = new Map(workspaces.map(w => [w.teamId, w]));
  const repoMap = new Map();
  for (const r of repos) {
    if (!repoMap.has(r.teamId)) repoMap.set(r.teamId, []);
    repoMap.get(r.teamId).push(r);
  }
  const subMap = new Map();
  for (const s of submissions) {
    if (!subMap.has(s.teamId)) subMap.set(s.teamId, []);
    subMap.get(s.teamId).push(s);
  }
  const idMap = new Map();
  for (const i of identities) {
    if (!idMap.has(i.teamId)) idMap.set(i.teamId, []);
    idMap.get(i.teamId).push(i);
  }

  const qLower = q.toLowerCase();
  const matched = scopedTeams
    .map(t => {
      const ws = wsMap.get(t.teamId);
      const tRepos = repoMap.get(t.teamId) || [];
      const tSubs = subMap.get(t.teamId) || [];
      const tStudents = idMap.get(t.teamId) || [];

      const searchable = [
        t.teamId,
        t.leaderName,
        t.registerNumber,
        t.facultyMentor,
        t.department,
        ws?.projectTitle || '',
        ...tRepos.map(r => r.fullName),
        ...tSubs.map(s => `${s.title || ''} ${s.status || ''}`),
        ...tStudents.map(s => `${s.studentName || ''} ${s.studentId || ''} ${s.githubUsername || ''}`)
      ].join(' ').toLowerCase();

      return {
        teamId: t.teamId,
        leaderName: t.leaderName,
        registerNumber: t.registerNumber || '',
        department: t.department || '',
        facultyMentor: t.facultyMentor || '',
        projectTitle: ws?.projectTitle || '',
        progressStatus: t.progressStatus,
        completionPct: t.completionPct || 0,
        repositories: tRepos,
        submissionsCount: tSubs.length,
        students: tStudents,
        _searchable: searchable
      };
    })
    .filter(item => !qLower || item._searchable.includes(qLower))
    .map(({ _searchable, ...rest }) => rest);

  const startIdx = (safePage - 1) * safeLimit;
  return {
    ok: true,
    total: matched.length,
    page: safePage,
    limit: safeLimit,
    items: matched.slice(startIdx, startIdx + safeLimit)
  };
}

async function getTeamIntelligence(user, teamId) {
  const normalizedId = String(teamId || '').trim().toUpperCase();
  if (!normalizedId) {
    return { ok: false, error: 'teamId is required' };
  }

  const cacheKey = `team-intel:${normalizeRole(user)}:${normalizedId}`;
  const cached = getCached(cacheKey);
  if (cached) return cached;

  const team = await Team.findOne({ teamId: normalizedId }).lean();
  if (!team || !canAccessTeam(user, team)) {
    return { ok: false, error: 'Team not found or access denied' };
  }

  const [
    workspace,
    repos,
    recentCommits,
    recentActivities,
    tasks,
    milestones,
    submissions,
    evaluations,
    identities,
    progressUpdates,
    auditLogs
  ] = await Promise.all([
    TeamWorkspace.findOne({ teamId: normalizedId }).lean(),
    GitHubRepository.find({ teamId: normalizedId, isActive: { $ne: false } }).lean(),
    GitHubCommit.find({ teamId: normalizedId }).sort({ committedAt: -1 }).limit(30).lean(),
    GitHubActivity.find({ teamId: normalizedId }).sort({ occurredAt: -1 }).limit(30).lean(),
    TeamTask.find({ teamId: normalizedId }).sort({ dueDate: 1 }).lean(),
    Milestone.find({ teamId: normalizedId }).sort({ dueDate: 1 }).lean(),
    ProjectSubmission.find({ teamId: normalizedId }).sort({ createdAt: -1 }).lean(),
    Evaluation.find({ teamId: normalizedId }).sort({ createdAt: -1 }).lean(),
    StudentGitHubIdentity.find({ teamId: normalizedId }).lean(),
    ProgressUpdate.find({ teamId: normalizedId }).sort({ createdAt: -1 }).limit(20).lean(),
    AuditLog.find({ targetTeamId: normalizedId }).sort({ createdAt: -1 }).limit(20).lean()
  ]);

  const totalCommits = repos.reduce((s, r) => s + (r.commitCount || 0), 0);

  const result = {
    ok: true,
    header: {
      teamId: team.teamId,
      leaderName: team.leaderName,
      registerNumber: team.registerNumber || '',
      department: team.department || '',
      facultyMentor: team.facultyMentor || '',
      projectTitle: workspace?.projectTitle || '',
      progressStatus: team.progressStatus,
      completionPct: team.completionPct || 0,
      lastProgressUpdate: team.lastProgressUpdate
    },
    githubAnalytics: {
      totalRepositories: repos.length,
      totalCommits,
      repositories: repos,
      recentCommits,
      recentActivities
    },
    academicProgress: {
      operationalProgress: workspace?.operationalProgress || {},
      tasks,
      milestones,
      submissions,
      evaluations
    },
    studentDetails: {
      leader: {
        name: team.leaderName,
        registerNumber: team.registerNumber || '',
        class: team.leaderClass || ''
      },
      githubIdentities: identities
    },
    history: {
      progressUpdates,
      auditLogs
    }
  };

  return setCached(cacheKey, result);
}

module.exports = {
  getDashboardAnalytics,
  getRiskAlerts,
  globalSearch,
  getTeamIntelligence,
  clearAnalyticsCache
};
