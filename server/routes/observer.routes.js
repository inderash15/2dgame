const express = require('express');
const {
  ObserverUser,
  Team,
  TeamWorkspace,
  GitHubRepository,
  GitHubActivity,
  ProjectSubmission
} = require('../models');
const {
  hashPassword,
  verifyPassword,
  issueSessionCookie,
  requireObserver
} = require('../middleware/auth');
const { recordAudit } = require('../services/audit.service');

const INITIAL_OBSERVER_PASSWORD = process.env.OBSERVER_INIT_PASSWORD || 'observer123';

async function syncDefaultObserver() {
  const exists = await ObserverUser.findOne({ username: 'observer' }).lean();
  if (!exists) {
    const { salt, hash } = hashPassword(INITIAL_OBSERVER_PASSWORD);
    await ObserverUser.create({
      username: 'observer',
      displayName: 'Monitoring Observer',
      passwordHash: hash,
      salt,
      active: true
    });
  }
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
        role: 'observer',
        csrfToken,
        token
      });
    } catch (err) {
      next(err);
    }
  });

  // 1. Read-Only Git Activity
  router.get('/api/observer/git-activity', requireObserver, rlDashboard, async (_req, res, next) => {
    try {
      const [teams, repos, recentActivities, activityAgg] = await Promise.all([
        Team.find().select('teamId leaderName').sort({ teamId: 1 }).lean(),
        GitHubRepository.find({ isActive: true }).select('teamId gameId fullName commitCount syncStatus lastSyncedAt latestCommit').lean(),
        GitHubActivity.find().sort({ occurredAt: -1 }).limit(40).select('teamId gameId repoFullName eventType summary occurredAt').lean(),
        GitHubActivity.aggregate([
          { $group: { _id: '$teamId', events: { $sum: 1 }, lastEventAt: { $max: '$occurredAt' } } }
        ])
      ]);

      const reposByTeam = new Map();
      let totalCommits = 0;
      let activeReposCount = 0;
      let latestCommitAt = null;

      for (const r of repos) {
        if (!reposByTeam.has(r.teamId)) reposByTeam.set(r.teamId, []);
        reposByTeam.get(r.teamId).push(r);
        totalCommits += (r.commitCount || 0);
        if ((r.commitCount || 0) > 0 || r.syncStatus === 'Synced') activeReposCount++;
        const ts = r.latestCommit?.timestamp || r.lastSyncedAt;
        if (ts && (!latestCommitAt || new Date(ts) > new Date(latestCommitAt))) {
          latestCommitAt = ts;
        }
      }

      const actMap = new Map(activityAgg.map(a => [a._id, a]));
      const teamWise = teams.map(t => {
        const tRepos = reposByTeam.get(t.teamId) || [];
        const commits = tRepos.reduce((s, r) => s + (r.commitCount || 0), 0);
        const act = actMap.get(t.teamId);
        let latest = act?.lastEventAt || null;
        for (const r of tRepos) {
          const ts = r.latestCommit?.timestamp || r.lastSyncedAt;
          if (ts && (!latest || new Date(ts) > new Date(latest))) latest = ts;
        }
        return {
          teamId: t.teamId,
          teamName: formatTeamName(t),
          connectedRepos: tRepos.length,
          commitCount: commits,
          latestCommitAt: latest,
          activityStatus: tRepos.length === 0 ? 'Not Connected' : (commits > 0 ? 'Active' : 'Idle')
        };
      });

      // Daily activity counts (last 14 days from real GitHubActivity)
      const dayCounts = new Map();
      for (const a of recentActivities) {
        if (!a.occurredAt) continue;
        const day = new Date(a.occurredAt).toISOString().slice(0, 10);
        dayCounts.set(day, (dayCounts.get(day) || 0) + 1);
      }
      const dailyActivity = [...dayCounts.entries()]
        .sort((a, b) => a[0].localeCompare(b[0]))
        .slice(-14)
        .map(([date, count]) => ({ date, count }));

      res.json({
        ok: true,
        summary: {
          totalCommits,
          connectedRepos: repos.length,
          activeReposCount,
          totalTeams: teams.length,
          latestCommitAt
        },
        teamWise,
        recentActivity: recentActivities,
        dailyActivity
      });
    } catch (err) {
      next(err);
    }
  });

  // 2. Read-Only Game Submission
  router.get('/api/observer/submissions', requireObserver, rlDashboard, async (_req, res, next) => {
    try {
      const [teams, latestSubs] = await Promise.all([
        Team.find().select('teamId leaderName').sort({ teamId: 1 }).lean(),
        ProjectSubmission.find({ isLatest: true }).select('teamId status version submittedAt updatedAt').lean()
      ]);

      const subMap = new Map(latestSubs.map(s => [s.teamId, s]));
      let submittedCount = 0;
      let approvedCount = 0;

      const teamWise = teams.map(t => {
        const sub = subMap.get(t.teamId);
        const status = sub ? sub.status : 'Pending';
        const isSubmitted = Boolean(sub && sub.status !== 'Draft');
        if (isSubmitted) submittedCount++;
        if (sub && sub.status === 'Approved') approvedCount++;
        return {
          teamId: t.teamId,
          teamName: formatTeamName(t),
          status,
          version: sub ? sub.version : 0,
          submittedAt: sub?.submittedAt || null,
          updatedAt: sub?.updatedAt || null
        };
      });

      const totalTeams = teams.length;
      const pendingCount = Math.max(0, totalTeams - submittedCount);
      const progressPct = totalTeams ? Math.round((submittedCount / totalTeams) * 100) : 0;

      res.json({
        ok: true,
        summary: {
          totalTeams,
          submittedCount,
          pendingCount,
          approvedCount,
          progressPct
        },
        teamWise
      });
    } catch (err) {
      next(err);
    }
  });

  // 3. Read-Only Teams
  router.get('/api/observer/teams', requireObserver, rlDashboard, async (_req, res, next) => {
    try {
      const [teams, workspaces, repos, subs] = await Promise.all([
        Team.find().select('teamId leaderName progressStatus').sort({ teamId: 1 }).lean(),
        TeamWorkspace.find().select('teamId operationalProgress.completionPct').lean(),
        GitHubRepository.find({ isActive: true }).select('teamId').lean(),
        ProjectSubmission.find({ isLatest: true }).select('teamId status').lean()
      ]);

      const wsMap = new Map(workspaces.map(w => [w.teamId, w.operationalProgress?.completionPct || 0]));
      const repoSet = new Set(repos.map(r => r.teamId));
      const subMap = new Map(subs.map(s => [s.teamId, s.status]));

      let activeTeams = 0;
      const list = teams.map(t => {
        const opPct = wsMap.get(t.teamId) || 0;
        const hasRepo = repoSet.has(t.teamId);
        const subStatus = subMap.get(t.teamId) || 'None';
        const isActive = opPct > 0 || hasRepo || (subStatus !== 'None') || (t.progressStatus && t.progressStatus !== 'Not Started');
        if (isActive) activeTeams++;
        return {
          teamId: t.teamId,
          teamName: formatTeamName(t),
          status: isActive ? 'Active' : 'Inactive',
          participationStatus: t.progressStatus || (isActive ? 'In Progress' : 'Not Started')
        };
      });

      res.json({
        ok: true,
        summary: {
          totalTeams: teams.length,
          activeTeams,
          inactiveTeams: Math.max(0, teams.length - activeTeams)
        },
        teams: list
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
