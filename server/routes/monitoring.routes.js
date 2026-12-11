const crypto = require('crypto');
const express = require('express');
const {
  Team, TeamWorkspace, TeamTask, Milestone, GitHubRepository, GitHubActivity, ProjectSubmission, Evaluation, ProgressUpdate, Allocation
} = require('../models');
const { requireAuth, requireAdmin, requireMentor, requireTeamLeader } = require('../middleware/auth');
const { cleanString, parsePositiveInt, normalizeTeamId } = require('../middleware/validate');
const { registerSseClient } = require('../services/progress.service');
const { requireFeature } = require('../config/features');
const {
  getDashboardAnalytics,
  getRiskAlerts,
  globalSearch,
  getTeamIntelligence
} = require('../services/analytics.service');

async function computeMonitoringSnapshot(teamFilter = {}) {
  const now = new Date();
  const teams = await Team.find(teamFilter).select('-leaderContact -mentorMobile -accessCodeHash').sort({ teamId: 1 }).lean();
  const teamIds = teams.map(t => t.teamId);

  const [workspaces, taskAgg, milestoneDocs, repos, ghActivityAgg, latestSubs, finalizedEvals, latestAlloc] = await Promise.all([
    TeamWorkspace.find({ teamId: { $in: teamIds } }).lean(),
    TeamTask.aggregate([
      { $match: { teamId: { $in: teamIds } } },
      { $group: { _id: { teamId: '$teamId', status: '$status' }, count: { $sum: 1 } } }
    ]),
    Milestone.find({ teamId: { $in: teamIds } }).lean(),
    GitHubRepository.find({ teamId: { $in: teamIds }, isActive: true }).sort({ gameId: 1 }).lean(),
    GitHubActivity.aggregate([
      { $match: { teamId: { $in: teamIds } } },
      { $group: { _id: '$teamId', totalEvents: { $sum: 1 }, lastEventAt: { $max: '$occurredAt' } } }
    ]),
    ProjectSubmission.find({ teamId: { $in: teamIds }, isLatest: true }).lean(),
    Evaluation.find({ teamId: { $in: teamIds }, status: 'Finalized' }).lean(),
    Allocation.findOne({ status: { $in: ['Published', 'Locked'] } }).sort({ createdAt: -1 }).select('assignments').lean()
  ]);

  const wsMap = new Map(workspaces.map(w => [w.teamId, w]));
  const reposByTeamMap = new Map();
  for (const r of repos) {
    if (!reposByTeamMap.has(r.teamId)) reposByTeamMap.set(r.teamId, []);
    reposByTeamMap.get(r.teamId).push(r);
  }
  const allocCountMap = new Map();
  for (const a of (latestAlloc?.assignments || [])) {
    const tid = normalizeTeamId(a.teamId);
    allocCountMap.set(tid, (allocCountMap.get(tid) || 0) + 1);
  }
  const ghActMap = new Map(ghActivityAgg.map(a => [a._id, a]));
  const subMap = new Map(latestSubs.map(s => [s.teamId, s]));
  const evalMap = new Map(finalizedEvals.map(e => [e.teamId, e]));

  const taskStatsMap = new Map();
  for (const row of taskAgg) {
    const tid = row._id.teamId;
    if (!taskStatsMap.has(tid)) taskStatsMap.set(tid, { total: 0, pending: 0, inProgress: 0, underReview: 0, completed: 0 });
    const entry = taskStatsMap.get(tid);
    entry.total += row.count;
    if (row._id.status === 'Pending') entry.pending += row.count;
    else if (row._id.status === 'In Progress') entry.inProgress += row.count;
    else if (row._id.status === 'Under Review') entry.underReview += row.count;
    else if (row._id.status === 'Completed') entry.completed += row.count;
  }

  const msStatsMap = new Map();
  const upcomingDeadlines = [];
  for (const m of milestoneDocs) {
    if (!msStatsMap.has(m.teamId)) msStatsMap.set(m.teamId, { total: 0, completed: 0, delayed: 0, upcoming: 0 });
    const st = msStatsMap.get(m.teamId);
    st.total++;
    const isDelayed = m.status !== 'Completed' && m.dueDate && new Date(m.dueDate) < now;
    if (m.status === 'Completed') st.completed++;
    else if (isDelayed || m.status === 'Delayed') st.delayed++;
    else if (m.dueDate) {
      const daysUntil = (new Date(m.dueDate).getTime() - now.getTime()) / (86400 * 1000);
      if (daysUntil >= 0 && daysUntil <= 7) {
        st.upcoming++;
        upcomingDeadlines.push({ teamId: m.teamId, title: m.title, dueDate: m.dueDate, status: m.status });
      }
    }
  }

  const teamRows = teams.map(t => {
    const ws = wsMap.get(t.teamId);
    const teamRepos = reposByTeamMap.get(t.teamId) || [];
    const primaryRepo = teamRepos[0] || null;
    const allocatedGamesCount = allocCountMap.get(t.teamId) || 0;
    const ghAct = ghActMap.get(t.teamId);
    const sub = subMap.get(t.teamId);
    const evalDoc = evalMap.get(t.teamId);
    const tasks = taskStatsMap.get(t.teamId) || { total: 0, pending: 0, inProgress: 0, underReview: 0, completed: 0 };
    const milestones = msStatsMap.get(t.teamId) || { total: 0, completed: 0, delayed: 0, upcoming: 0 };
    const opPct = ws?.operationalProgress?.completionPct ?? 0;

    return {
      teamId: t.teamId,
      leaderName: t.leaderName,
      department: t.department,
      facultyMentor: t.facultyMentor,
      facultyProgressStatus: t.progressStatus || 'Not Started',
      facultyCompletionPct: t.completionPct || 0,
      lastFacultyUpdate: t.lastProgressUpdate || null,
      operationalCompletionPct: opPct,
      tasks,
      milestones,
      allocatedGamesCount,
      githubReposCount: teamRepos.length,
      githubConnected: teamRepos.length > 0,
      githubRepo: primaryRepo ? { fullName: primaryRepo.fullName, defaultBranch: primaryRepo.defaultBranch, lastSyncedAt: primaryRepo.lastSyncedAt, latestCommit: primaryRepo.latestCommit } : null,
      githubRepos: teamRepos.map(r => ({
        _id: r._id,
        gameId: r.gameId,
        gameTitle: r.gameTitle,
        repositoryId: r.repositoryId,
        fullName: r.fullName,
        defaultBranch: r.defaultBranch,
        commitCount: r.commitCount || 0,
        lastSyncedAt: r.lastSyncedAt,
        syncStatus: r.syncStatus
      })),
      githubEventCount: ghAct?.totalEvents || 0,
      lastGitHubEventAt: ghAct?.lastEventAt || null,
      submissionStatus: sub ? sub.status : 'None',
      submissionVersion: sub ? sub.version : 0,
      submittedAt: sub?.submittedAt || null,
      evaluationStatus: evalDoc ? 'Finalized' : 'Pending',
      evaluationTotalMarks: evalDoc ? evalDoc.totalMarks : null,
      lastActivityAt: ws?.operationalProgress?.lastActivityAt || ws?.updatedAt || null
    };
  });

  const activeTeams = teamRows.filter(r => r.operationalCompletionPct > 0 || r.tasks.total > 0 || r.githubConnected || r.submissionStatus !== 'None' || r.facultyProgressStatus !== 'Not Started').length;
  const notStartedTeams = teamRows.filter(r => r.facultyProgressStatus === 'Not Started' && r.operationalCompletionPct === 0).length;
  const inDevelopmentTeams = teamRows.filter(r => ['Planning', 'Development In Progress', 'Testing'].includes(r.facultyProgressStatus) || (r.operationalCompletionPct > 0 && !['Approved', 'Submitted'].includes(r.submissionStatus))).length;
  const delayedMilestoneTeams = teamRows.filter(r => r.milestones.delayed > 0).length;
  const submittedTeams = teamRows.filter(r => ['Submitted', 'Under Review', 'Revision Required', 'Approved', 'Rejected'].includes(r.submissionStatus)).length;
  const awaitingReviewTeams = teamRows.filter(r => ['Submitted', 'Under Review'].includes(r.submissionStatus)).length;
  const approvedTeams = teamRows.filter(r => r.submissionStatus === 'Approved').length;
  const githubConnectedTeams = teamRows.filter(r => r.githubConnected).length;
  const pendingEvaluations = teamRows.filter(r => r.evaluationStatus !== 'Finalized').length;
  const totalGitHubEvents = teamRows.reduce((s, r) => s + r.githubEventCount, 0);
  const avgOperationalPct = teamRows.length ? Math.round(teamRows.reduce((s, r) => s + r.operationalCompletionPct, 0) / teamRows.length) : 0;
  const avgFacultyPct = teamRows.length ? Math.round(teamRows.reduce((s, r) => s + r.facultyCompletionPct, 0) / teamRows.length) : 0;

  return {
    overview: {
      totalTeams: teamRows.length,
      activeTeams,
      notStartedTeams,
      inDevelopmentTeams,
      delayedMilestoneTeams,
      submittedTeams,
      awaitingReviewTeams,
      approvedTeams,
      githubConnectedTeams,
      githubUnconnectedTeams: Math.max(0, teamRows.length - githubConnectedTeams),
      totalGitHubEvents,
      pendingEvaluations,
      finalizedEvaluations: teamRows.length - pendingEvaluations,
      avgOperationalPct,
      avgFacultyPct
    },
    upcomingDeadlines: upcomingDeadlines.sort((a, b) => new Date(a.dueDate) - new Date(b.dueDate)).slice(0, 30),
    teams: teamRows
  };
}

function createMonitoringRouter() {
  const router = express.Router();

  // Admin Monitoring Overview
  router.get('/api/admin/monitoring/overview', requireFeature('monitoring'), requireAdmin, async (_req, res, next) => {
    try {
      const snapshot = await computeMonitoringSnapshot({});
      const recentEvents = await GitHubActivity.find().sort({ occurredAt: -1 }).limit(25).lean();
      res.json({ ok: true, overview: snapshot.overview, upcomingDeadlines: snapshot.upcomingDeadlines, recentEvents });
    } catch (err) {
      next(err);
    }
  });

  // Admin Monitoring Teams Table (paginated + filtered)
  router.get('/api/admin/monitoring/teams', requireFeature('monitoring'), requireAdmin, async (req, res, next) => {
    try {
      const snapshot = await computeMonitoringSnapshot({});
      const q = cleanString(req.query.q, 80).toLowerCase();
      const dept = cleanString(req.query.department, 60);
      const mentor = cleanString(req.query.mentor, 80);
      const subStatus = cleanString(req.query.submissionStatus, 40);
      const delayedOnly = req.query.delayedOnly === 'true';
      const page = parsePositiveInt(req.query.page, 1, 1, 1000);
      const limit = parsePositiveInt(req.query.limit, 50, 1, 300);

      const filtered = snapshot.teams.filter(r => {
        if (q && !r.teamId.toLowerCase().includes(q) && !r.leaderName.toLowerCase().includes(q)) return false;
        if (dept && r.department !== dept) return false;
        if (mentor && r.facultyMentor !== mentor) return false;
        if (subStatus && r.submissionStatus !== subStatus) return false;
        if (delayedOnly && r.milestones.delayed === 0) return false;
        return true;
      });

      const items = filtered.slice((page - 1) * limit, page * limit);
      res.json({ ok: true, total: filtered.length, page, limit, items });
    } catch (err) {
      next(err);
    }
  });

  // Faculty Mentor Monitoring Overview
  router.get('/api/mentor/monitoring/overview', requireFeature('monitoring'), requireMentor, async (req, res, next) => {
    try {
      const snapshot = await computeMonitoringSnapshot({ facultyMentor: req.user.displayName });
      const teamIds = snapshot.teams.map(t => t.teamId);
      const recentEvents = await GitHubActivity.find({ teamId: { $in: teamIds } }).sort({ occurredAt: -1 }).limit(30).lean();
      res.json({ ok: true, overview: snapshot.overview, upcomingDeadlines: snapshot.upcomingDeadlines, recentEvents });
    } catch (err) {
      next(err);
    }
  });

  // Faculty Mentor Monitoring Teams
  router.get('/api/mentor/monitoring/teams', requireFeature('monitoring'), requireMentor, async (req, res, next) => {
    try {
      const snapshot = await computeMonitoringSnapshot({ facultyMentor: req.user.displayName });
      res.json({ ok: true, overview: snapshot.overview, upcomingDeadlines: snapshot.upcomingDeadlines, teams: snapshot.teams });
    } catch (err) {
      next(err);
    }
  });

  // Team Leader Own Monitoring Dashboard
  router.get('/api/monitoring/me', requireFeature('monitoring'), requireTeamLeader, async (req, res, next) => {
    try {
      const snapshot = await computeMonitoringSnapshot({ teamId: req.teamId });
      const row = snapshot.teams[0] || null;
      const [ws, tasks, milestones, ghActivities, submissions, progressUpdates, evaluation] = await Promise.all([
        TeamWorkspace.findOne({ teamId: req.teamId }).lean(),
        TeamTask.find({ teamId: req.teamId }).sort({ deadline: 1, createdAt: -1 }).lean(),
        Milestone.find({ teamId: req.teamId }).sort({ dueDate: 1 }).lean(),
        GitHubActivity.find({ teamId: req.teamId }).sort({ occurredAt: -1 }).limit(20).lean(),
        ProjectSubmission.find({ teamId: req.teamId }).sort({ version: -1 }).limit(10).lean(),
        ProgressUpdate.find({ teamId: req.teamId }).sort({ createdAt: -1 }).limit(10).lean(),
        Evaluation.findOne({ teamId: req.teamId, status: 'Finalized' }).lean()
      ]);

      const now = new Date();
      const upcomingDeadlines = [
        ...milestones.filter(m => m.status !== 'Completed' && m.dueDate).map(m => ({ kind: 'Milestone', title: m.title, dueDate: m.dueDate, status: m.status, overdue: new Date(m.dueDate) < now })),
        ...tasks.filter(t => t.status !== 'Completed' && t.deadline).map(t => ({ kind: 'Task', title: t.title, dueDate: t.deadline, status: t.status, overdue: new Date(t.deadline) < now }))
      ].sort((a, b) => new Date(a.dueDate) - new Date(b.dueDate)).slice(0, 15);

      res.json({
        ok: true,
        summary: row,
        operationalProgress: ws?.operationalProgress || null,
        upcomingDeadlines,
        feedbackEntries: ws?.feedbackEntries || [],
        progressUpdates,
        ghActivities,
        submissions,
        evaluation
      });
    } catch (err) {
      next(err);
    }
  });

  // Real-time Server-Sent Events (SSE) endpoint with role-scoped authorization
  router.get('/api/monitoring/events', requireFeature('monitoring'), requireAuth, async (req, res, next) => {
    try {
      res.setHeader('Content-Type', 'text/event-stream');
      res.setHeader('Cache-Control', 'no-cache, no-transform');
      res.setHeader('Connection', 'keep-alive');
      res.setHeader('X-Accel-Buffering', 'no');
      res.flushHeaders?.();

      let assignedTeamIds = new Set();
      if (req.user.role === 'faculty_mentor') {
        const myTeams = await Team.find({ facultyMentor: req.user.displayName }).select('teamId').lean();
        assignedTeamIds = new Set(myTeams.map(t => t.teamId));
      } else if (req.user.role === 'hod' && req.user.department) {
        const deptTeams = await Team.find({ department: req.user.department }).select('teamId').lean();
        assignedTeamIds = new Set(deptTeams.map(t => t.teamId));
      }

      const client = {
        id: crypto.randomUUID(),
        res,
        role: req.user.role,
        username: req.user.username,
        displayName: req.user.displayName || '',
        department: req.user.department || '',
        teamId: req.user.teamId || '',
        assignedTeamIds
      };
      const unregister = registerSseClient(client);

      res.write(`event: connected\ndata: ${JSON.stringify({ ok: true, role: req.user.role, ts: new Date().toISOString() })}\n\n`);

      const heartbeat = setInterval(() => {
        try {
          res.write(`: heartbeat ${Date.now()}\n\n`);
        } catch {
          clearInterval(heartbeat);
          unregister();
        }
      }, 25000);

      req.on('close', () => {
        clearInterval(heartbeat);
        unregister();
      });
    } catch (err) {
      next(err);
    }
  });

  // ==========================================================================
  // ROLE-SCOPED ANALYTICS & INTELLIGENCE ENDPOINTS
  // ==========================================================================
  router.get('/api/analytics/dashboard', requireAuth, async (req, res, next) => {
    try {
      const filters = {
        department: cleanString(req.query.department, 60),
        mentor: cleanString(req.query.mentor, 120),
        period: cleanString(req.query.period, 20),
        from: cleanString(req.query.from, 40),
        to: cleanString(req.query.to, 40)
      };
      const data = await getDashboardAnalytics(req.user, filters);
      res.json({ ok: true, ...data });
    } catch (err) {
      next(err);
    }
  });

  router.get('/api/analytics/risks', requireAuth, async (req, res, next) => {
    try {
      const thresholds = {};
      if (req.query.inactiveDays !== undefined) thresholds.inactiveDays = parsePositiveInt(req.query.inactiveDays, 14, 1, 365);
      if (req.query.minCommits !== undefined) thresholds.minCommits = parsePositiveInt(req.query.minCommits, 1, 0, 1000);
      if (req.query.delayedMilestones !== undefined) thresholds.delayedMilestones = parsePositiveInt(req.query.delayedMilestones, 1, 1, 100);
      const data = await getRiskAlerts(req.user, thresholds);
      res.json({ ok: true, ...data });
    } catch (err) {
      next(err);
    }
  });

  router.get('/api/analytics/search', requireAuth, async (req, res, next) => {
    try {
      const q = cleanString(req.query.q, 120);
      const filters = {
        department: cleanString(req.query.department, 60),
        status: cleanString(req.query.status, 40),
        riskLevel: cleanString(req.query.riskLevel, 20)
      };
      const page = parsePositiveInt(req.query.page, 1, 1, 1000);
      const limit = parsePositiveInt(req.query.limit, 25, 1, 100);
      const data = await globalSearch(req.user, q, filters, page, limit);
      res.json({ ok: true, ...data });
    } catch (err) {
      next(err);
    }
  });

  router.get('/api/analytics/teams/:teamId/intelligence', requireAuth, async (req, res, next) => {
    try {
      const teamId = normalizeTeamId(req.params.teamId);
      if (!teamId) return res.status(400).json({ error: 'Invalid teamId' });
      const data = await getTeamIntelligence(req.user, teamId);
      if (!data) return res.status(404).json({ error: 'Team not found or access denied' });
      if (data.error) return res.status(data.status || 403).json({ error: data.error });
      res.json({ ok: true, ...data });
    } catch (err) {
      next(err);
    }
  });

  return router;
}

module.exports = { createMonitoringRouter, computeMonitoringSnapshot };
