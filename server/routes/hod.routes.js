const express = require('express');
const {
  Team,
  Game,
  Mentor,
  HodUser,
  Allocation,
  Announcement,
  GitHubRepository,
  GitHubActivity,
  ProjectSubmission,
  Evaluation,
  ProgressUpdate
} = require('../models');
const {
  hashPassword,
  verifyPassword,
  issueSessionCookie,
  requireHod,
  requireAdmin
} = require('../middleware/auth');
const { normalizeTeamId, cleanString } = require('../middleware/validate');
const { recordAudit } = require('../services/audit.service');
const { computeMonitoringSnapshot } = require('./monitoring.routes');

const INITIAL_HOD_PASSWORD = process.env.HOD_INIT_PASSWORD || 'hod123';

function normalizeHodUsername(department) {
  const slug = String(department || '')
    .toLowerCase()
    .replace(/&/g, '')
    .replace(/[^a-z0-9]+/g, '');
  return slug ? `hod.${slug}` : '';
}

async function syncHodsFromTeams() {
  const departments = await Team.distinct('department');
  for (const rawDept of departments) {
    const department = String(rawDept || '').trim();
    if (!department) continue;
    const username = normalizeHodUsername(department);
    if (!username) continue;
    const exists = await HodUser.findOne({ username }).lean();
    if (!exists) {
      const { salt, hash } = hashPassword(INITIAL_HOD_PASSWORD);
      await HodUser.create({
        username,
        displayName: `HOD — ${department}`,
        department,
        passwordHash: hash,
        salt,
        mustChangePassword: true,
        active: true
      });
    }
  }
}

async function getDepartmentGamesMap(teamIds) {
  const latestAlloc = await Allocation.findOne({ status: { $in: ['Published', 'Locked'] } })
    .sort({ createdAt: -1 })
    .select('assignments')
    .lean();
  const teamIdSet = new Set(teamIds.map(t => normalizeTeamId(t)));
  const assignments = (latestAlloc?.assignments || []).filter(a => teamIdSet.has(normalizeTeamId(a.teamId)));
  const gameIds = [...new Set(assignments.map(a => a.gameId))];
  const games = gameIds.length ? await Game.find({ gameId: { $in: gameIds } }).lean() : [];
  const gameMap = new Map(games.map(g => [g.gameId, g]));

  const byTeam = new Map();
  for (const a of assignments) {
    const tid = normalizeTeamId(a.teamId);
    if (!byTeam.has(tid)) byTeam.set(tid, []);
    const g = gameMap.get(a.gameId);
    if (g) byTeam.get(tid).push(g);
  }
  return { byTeam, totalAllocatedGames: assignments.length };
}

function createHodRouter({ rlAuth, rlPassReset, rlAdminSensitive, rlDashboard }) {
  const router = express.Router();

  // Public department directory (names + HOD login usernames only, no sensitive info)
  router.get('/api/hod/departments', async (_req, res, next) => {
    try {
      const hods = await HodUser.find({ active: true })
        .select('username displayName department -_id')
        .sort({ department: 1 })
        .lean();
      res.json({ ok: true, departments: hods });
    } catch (err) {
      next(err);
    }
  });

  // HOD Login
  router.post('/api/hod/login', rlAuth, async (req, res, next) => {
    try {
      const username = String(req.body?.username || '').trim().toLowerCase();
      const password = String(req.body?.password || '');
      if (!username || !password) {
        return res.status(400).json({ error: 'Username and password required' });
      }
      const hod = await HodUser.findOne({ username });
      if (!hod || !hod.active || !verifyPassword(password, hod.salt, hod.passwordHash)) {
        return res.status(401).json({ error: 'Invalid HOD credentials or inactive account' });
      }
      hod.lastLoginAt = new Date();
      hod.loginCount = (hod.loginCount || 0) + 1;
      await hod.save();

      const { token, csrfToken } = issueSessionCookie(res, {
        username: hod.username,
        displayName: hod.displayName,
        department: hod.department,
        role: 'hod'
      });

      await recordAudit({
        action: 'HOD_LOGIN',
        details: `HOD ${hod.username} (${hod.department}) signed in`,
        actor: hod.username,
        actorRole: 'hod',
        ip: req.ip
      });

      res.json({
        ok: true,
        username: hod.username,
        displayName: hod.displayName,
        department: hod.department,
        mustChangePassword: Boolean(hod.mustChangePassword),
        csrfToken,
        token
      });
    } catch (err) {
      next(err);
    }
  });

  // HOD Change Password
  router.post('/api/hod/change-password', requireHod, rlPassReset, async (req, res, next) => {
    try {
      const { currentPassword, newPassword } = req.body || {};
      if (!newPassword || String(newPassword).length < 6) {
        return res.status(400).json({ error: 'New password must be at least 6 characters' });
      }
      const hod = await HodUser.findOne({ username: req.user.username });
      if (!hod || !verifyPassword(String(currentPassword || ''), hod.salt, hod.passwordHash)) {
        return res.status(401).json({ error: 'Current password is incorrect' });
      }
      const { salt, hash } = hashPassword(String(newPassword));
      hod.passwordHash = hash;
      hod.salt = salt;
      hod.mustChangePassword = false;
      await hod.save();

      await recordAudit({
        action: 'HOD_PASSWORD_CHANGE',
        details: `HOD ${hod.username} (${hod.department}) changed password`,
        actor: hod.username,
        actorRole: 'hod',
        ip: req.ip
      });

      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  // Department Overview (KPIs, class/section breakdown, mentor breakdown)
  router.get('/api/hod/overview', requireHod, rlDashboard, async (req, res, next) => {
    try {
      const dept = req.user.department;
      const snapshot = await computeMonitoringSnapshot({ department: dept });
      const teamsRaw = await Team.find({ department: dept })
        .select('teamId classSheet leaderClass registerNumber facultyMentor progressStatus completionPct')
        .sort({ teamId: 1 })
        .lean();
      const teamIds = teamsRaw.map(t => t.teamId);

      const [evals, announcements, { totalAllocatedGames }] = await Promise.all([
        Evaluation.find({ teamId: { $in: teamIds }, status: 'Finalized' }).select('teamId totalMarks maxTotalMarks').lean(),
        Announcement.find({ target: { $in: ['ALL', ...teamIds] } }).sort({ createdAt: -1 }).limit(15).lean(),
        getDepartmentGamesMap(teamIds)
      ]);

      const classMap = new Map();
      const mentorMap = new Map();
      const rowByTeamId = new Map(snapshot.teams.map(r => [r.teamId, r]));

      for (const t of teamsRaw) {
        const cls = t.leaderClass || t.classSheet || 'Unassigned';
        if (!classMap.has(cls)) {
          classMap.set(cls, { className: cls, teams: 0, active: 0, completed: 0, submitted: 0, sumPct: 0 });
        }
        const cEntry = classMap.get(cls);
        const snap = rowByTeamId.get(t.teamId);
        cEntry.teams++;
        cEntry.sumPct += (t.completionPct || 0);
        if (snap && (snap.operationalCompletionPct > 0 || snap.tasks.total > 0 || snap.githubConnected)) cEntry.active++;
        if (['Completed', 'Submitted'].includes(t.progressStatus)) cEntry.completed++;
        if (snap && snap.submissionStatus !== 'None' && snap.submissionStatus !== 'Draft') cEntry.submitted++;

        const mName = t.facultyMentor || 'Unassigned';
        if (!mentorMap.has(mName)) {
          mentorMap.set(mName, { mentorName: mName, teamCount: 0, completedCount: 0, inProgressCount: 0, notStartedCount: 0, sumPct: 0 });
        }
        const mEntry = mentorMap.get(mName);
        mEntry.teamCount++;
        mEntry.sumPct += (t.completionPct || 0);
        if (['Completed', 'Submitted'].includes(t.progressStatus)) mEntry.completedCount++;
        else if (t.progressStatus === 'Not Started') mEntry.notStartedCount++;
        else mEntry.inProgressCount++;
      }

      const classBreakdown = [...classMap.values()].map(c => ({
        ...c,
        avgPct: c.teams ? Math.round(c.sumPct / c.teams) : 0
      }));
      const mentorBreakdown = [...mentorMap.values()].map(m => ({
        ...m,
        avgPct: m.teamCount ? Math.round(m.sumPct / m.teamCount) : 0
      })).sort((a, b) => b.teamCount - a.teamCount);

      const avgEvaluationScore = evals.length
        ? Math.round((evals.reduce((s, e) => s + (e.totalMarks || 0), 0) / evals.length) * 10) / 10
        : 0;

      res.json({
        ok: true,
        hod: { username: req.user.username, displayName: req.user.displayName, department: dept },
        overview: {
          ...snapshot.overview,
          totalStudents: new Set(teamsRaw.map(t => t.registerNumber || t.teamId)).size,
          totalMentors: mentorBreakdown.length,
          allocatedGames: totalAllocatedGames,
          completedTeams: teamsRaw.filter(t => ['Completed', 'Submitted'].includes(t.progressStatus)).length,
          avgEvaluationScore
        },
        classBreakdown,
        mentorBreakdown,
        upcomingDeadlines: snapshot.upcomingDeadlines,
        announcements
      });
    } catch (err) {
      next(err);
    }
  });

  // Department Teams List (filtered)
  router.get('/api/hod/teams', requireHod, rlDashboard, async (req, res, next) => {
    try {
      const dept = req.user.department;
      const q = cleanString(req.query.q, 80).toLowerCase();
      const mentor = cleanString(req.query.mentor, 80);
      const classFilter = cleanString(req.query.className, 80);
      const statusFilter = cleanString(req.query.status, 40);

      const [snapshot, teamsRaw] = await Promise.all([
        computeMonitoringSnapshot({ department: dept }),
        Team.find({ department: dept })
          .select('teamId leaderName registerNumber leaderClass classSheet facultyMentor progressStatus completionPct progressRemarks lastProgressUpdate')
          .sort({ teamId: 1 })
          .lean()
      ]);

      const teamIds = teamsRaw.map(t => t.teamId);
      const { byTeam: gamesByTeam } = await getDepartmentGamesMap(teamIds);
      const snapMap = new Map(snapshot.teams.map(s => [s.teamId, s]));

      const items = teamsRaw.map(t => {
        const s = snapMap.get(t.teamId) || {};
        const games = gamesByTeam.get(t.teamId) || [];
        return {
          ...s,
          teamId: t.teamId,
          department: dept,
          leaderName: t.leaderName,
          registerNumber: t.registerNumber,
          leaderClass: t.leaderClass || t.classSheet || '',
          classSheet: t.classSheet || '',
          facultyMentor: t.facultyMentor,
          facultyProgressStatus: t.progressStatus || 'Not Started',
          facultyCompletionPct: t.completionPct || 0,
          progressRemarks: t.progressRemarks || '',
          allocatedGamesCount: s.allocatedGamesCount || games.length,
          allocatedGames: games.map(g => ({ gameId: g.gameId, title: g.title, genre: g.genre, difficulty: g.difficulty }))
        };
      }).filter(item => {
        if (q && !item.teamId.toLowerCase().includes(q) && !item.leaderName.toLowerCase().includes(q) && !(item.registerNumber || '').toLowerCase().includes(q)) return false;
        if (mentor && item.facultyMentor !== mentor) return false;
        if (classFilter && item.leaderClass !== classFilter && item.classSheet !== classFilter) return false;
        if (statusFilter && item.facultyProgressStatus !== statusFilter) return false;
        return true;
      });

      res.json({ ok: true, department: dept, total: items.length, teams: items });
    } catch (err) {
      next(err);
    }
  });

  // Department Faculty Mentors
  router.get('/api/hod/mentors', requireHod, rlDashboard, async (req, res, next) => {
    try {
      const dept = req.user.department;
      const teams = await Team.find({ department: dept })
        .select('teamId leaderName leaderClass classSheet facultyMentor progressStatus completionPct')
        .sort({ teamId: 1 })
        .lean();
      const teamIds = teams.map(t => t.teamId);
      const evals = await Evaluation.find({ teamId: { $in: teamIds }, status: 'Finalized' }).select('teamId totalMarks').lean();
      const evalSet = new Set(evals.map(e => e.teamId));

      const mentorDocs = await Mentor.find({ displayName: { $in: [...new Set(teams.map(t => t.facultyMentor).filter(Boolean))] } })
        .select('username displayName department active lastLoginAt loginCount')
        .lean();
      const docMap = new Map(mentorDocs.map(m => [m.displayName, m]));

      const grouped = new Map();
      for (const t of teams) {
        const name = t.facultyMentor || 'Unassigned';
        if (!grouped.has(name)) {
          const doc = docMap.get(name) || {};
          grouped.set(name, {
            displayName: name,
            username: doc.username || '',
            active: doc.active !== false,
            lastLoginAt: doc.lastLoginAt || null,
            teams: [],
            completed: 0,
            inProgress: 0,
            notStarted: 0,
            evaluated: 0,
            sumPct: 0
          });
        }
        const entry = grouped.get(name);
        entry.teams.push({
          teamId: t.teamId,
          leaderName: t.leaderName,
          leaderClass: t.leaderClass || t.classSheet || '',
          progressStatus: t.progressStatus || 'Not Started',
          completionPct: t.completionPct || 0
        });
        entry.sumPct += (t.completionPct || 0);
        if (['Completed', 'Submitted'].includes(t.progressStatus)) entry.completed++;
        else if (t.progressStatus === 'Not Started') entry.notStarted++;
        else entry.inProgress++;
        if (evalSet.has(t.teamId)) entry.evaluated++;
      }

      const mentors = [...grouped.values()].map(m => ({
        ...m,
        teamCount: m.teams.length,
        avgPct: m.teams.length ? Math.round(m.sumPct / m.teams.length) : 0
      })).sort((a, b) => b.teamCount - a.teamCount);

      res.json({ ok: true, department: dept, mentors });
    } catch (err) {
      next(err);
    }
  });

  // Department GitHub Activity
  router.get('/api/hod/github/activity', requireHod, rlDashboard, async (req, res, next) => {
    try {
      const dept = req.user.department;
      const teams = await Team.find({ department: dept })
        .select('teamId leaderName facultyMentor leaderClass classSheet')
        .sort({ teamId: 1 })
        .lean();
      const teamIds = teams.map(t => t.teamId);

      const [repos, activities, { byTeam: gamesByTeam }] = await Promise.all([
        GitHubRepository.find({ teamId: { $in: teamIds }, isActive: true }).sort({ teamId: 1, gameId: 1 }).lean(),
        GitHubActivity.find({ teamId: { $in: teamIds } }).sort({ occurredAt: -1 }).limit(100).lean(),
        getDepartmentGamesMap(teamIds)
      ]);

      const reposByTeam = new Map();
      for (const r of repos) {
        if (!reposByTeam.has(r.teamId)) reposByTeam.set(r.teamId, []);
        reposByTeam.get(r.teamId).push(r);
      }

      const teamSummary = teams.map(t => {
        const linked = reposByTeam.get(t.teamId) || [];
        const allocated = (gamesByTeam.get(t.teamId) || []).length;
        return {
          teamId: t.teamId,
          leaderName: t.leaderName,
          leaderClass: t.leaderClass || t.classSheet || '',
          facultyMentor: t.facultyMentor,
          allocatedGames: allocated,
          connectedRepositories: linked.length,
          totalCommits: linked.reduce((s, r) => s + (r.commitCount || 0), 0)
        };
      });

      res.json({ ok: true, department: dept, teamSummary, repositories: repos, activities });
    } catch (err) {
      next(err);
    }
  });

  // Department Submissions
  router.get('/api/hod/submissions', requireHod, rlDashboard, async (req, res, next) => {
    try {
      const dept = req.user.department;
      const status = cleanString(req.query.status, 40);
      const teams = await Team.find({ department: dept }).select('teamId leaderName facultyMentor leaderClass classSheet').lean();
      const teamIds = teams.map(t => t.teamId);
      const teamMap = new Map(teams.map(t => [t.teamId, t]));

      const filter = { teamId: { $in: teamIds } };
      if (status) filter.status = status;

      const subs = await ProjectSubmission.find(filter).sort({ updatedAt: -1 }).limit(300).lean();
      const enriched = subs.map(s => {
        const t = teamMap.get(s.teamId) || {};
        return {
          ...s,
          leaderName: t.leaderName || '',
          facultyMentor: t.facultyMentor || '',
          leaderClass: t.leaderClass || t.classSheet || ''
        };
      });

      res.json({ ok: true, department: dept, total: enriched.length, submissions: enriched });
    } catch (err) {
      next(err);
    }
  });

  // Department Evaluations
  router.get('/api/hod/evaluations', requireHod, rlDashboard, async (req, res, next) => {
    try {
      const dept = req.user.department;
      const teams = await Team.find({ department: dept }).select('teamId leaderName facultyMentor leaderClass classSheet').lean();
      const teamIds = teams.map(t => t.teamId);
      const teamMap = new Map(teams.map(t => [t.teamId, t]));

      const evaluations = await Evaluation.find({ teamId: { $in: teamIds } }).sort({ updatedAt: -1 }).lean();
      const finalized = evaluations.filter(e => e.status === 'Finalized');
      const avg = finalized.length
        ? Math.round((finalized.reduce((s, e) => s + (e.totalMarks || 0), 0) / finalized.length) * 10) / 10
        : 0;

      const enriched = evaluations.map(e => {
        const t = teamMap.get(e.teamId) || {};
        return {
          ...e,
          leaderName: t.leaderName || '',
          leaderClass: t.leaderClass || t.classSheet || ''
        };
      });

      res.json({
        ok: true,
        department: dept,
        stats: {
          totalTeams: teams.length,
          evaluatedTeams: new Set(finalized.map(e => e.teamId)).size,
          pendingTeams: Math.max(0, teams.length - new Set(finalized.map(e => e.teamId)).size),
          draftCount: evaluations.filter(e => e.status === 'Draft').length,
          averageScore: avg
        },
        evaluations: enriched
      });
    } catch (err) {
      next(err);
    }
  });

  // Department Progress History (Optional audit visibility for department)
  router.get('/api/hod/progress-history', requireHod, rlDashboard, async (req, res, next) => {
    try {
      const dept = req.user.department;
      const teams = await Team.find({ department: dept }).select('teamId').lean();
      const teamIds = teams.map(t => t.teamId);
      const history = await ProgressUpdate.find({ teamId: { $in: teamIds } }).sort({ createdAt: -1 }).limit(150).lean();
      res.json({ ok: true, department: dept, history });
    } catch (err) {
      next(err);
    }
  });

  // ============================================================================
  // ADMIN MANAGEMENT OF HOD ACCOUNTS
  // ============================================================================
  router.get('/api/admin/hods', requireAdmin, rlDashboard, async (_req, res, next) => {
    try {
      await syncHodsFromTeams();
      const [hods, deptCounts] = await Promise.all([
        HodUser.find().select('-passwordHash -salt').sort({ department: 1, username: 1 }).lean(),
        Team.aggregate([{ $group: { _id: '$department', teams: { $sum: 1 } } }])
      ]);
      const countMap = new Map(deptCounts.map(d => [d._id, d.teams]));
      const items = hods.map(h => ({ ...h, teamCount: countMap.get(h.department) || 0 }));
      res.json({ ok: true, hods: items, departments: [...countMap.keys()].filter(Boolean).sort() });
    } catch (err) {
      next(err);
    }
  });

  router.post('/api/admin/hods', requireAdmin, rlAdminSensitive, async (req, res, next) => {
    try {
      const department = cleanString(req.body?.department, 80);
      const displayName = cleanString(req.body?.displayName, 120) || `HOD — ${department}`;
      const rawUser = cleanString(req.body?.username, 60).toLowerCase();
      const username = rawUser || normalizeHodUsername(department);
      const email = cleanString(req.body?.email, 160).toLowerCase();
      const password = String(req.body?.initialPassword || INITIAL_HOD_PASSWORD);

      if (!department || !username) {
        return res.status(400).json({ error: 'Department and username are required' });
      }
      const existing = await HodUser.findOne({ username }).lean();
      if (existing) {
        return res.status(409).json({ error: `HOD username ${username} already exists` });
      }
      const { salt, hash } = hashPassword(password);
      const doc = await HodUser.create({
        username,
        displayName,
        department,
        email,
        passwordHash: hash,
        salt,
        mustChangePassword: true,
        active: true
      });
      await recordAudit({
        action: 'HOD_CREATE',
        details: `Created HOD ${username} for department ${department}`,
        actor: req.user.username,
        actorRole: req.user.role,
        ip: req.ip
      });
      const safe = doc.toObject();
      delete safe.passwordHash;
      delete safe.salt;
      res.status(201).json({ ok: true, hod: safe });
    } catch (err) {
      next(err);
    }
  });

  router.patch('/api/admin/hods/:username', requireAdmin, rlAdminSensitive, async (req, res, next) => {
    try {
      const username = String(req.params.username || '').toLowerCase().trim();
      const { active, resetPassword, displayName, department } = req.body || {};
      const update = {};
      if (typeof active === 'boolean') update.active = active;
      if (displayName) update.displayName = cleanString(displayName, 120);
      if (department) update.department = cleanString(department, 80);
      if (resetPassword) {
        const { salt, hash } = hashPassword(INITIAL_HOD_PASSWORD);
        update.passwordHash = hash;
        update.salt = salt;
        update.mustChangePassword = true;
      }
      const hod = await HodUser.findOneAndUpdate({ username }, { $set: update }, { new: true })
        .select('-passwordHash -salt');
      if (!hod) return res.status(404).json({ error: 'HOD account not found' });

      await recordAudit({
        action: 'HOD_UPDATE',
        details: `Updated HOD ${username} (${hod.department})`,
        actor: req.user.username,
        actorRole: req.user.role,
        ip: req.ip
      });
      res.json({ ok: true, hod });
    } catch (err) {
      next(err);
    }
  });

  return router;
}

module.exports = {
  createHodRouter,
  syncHodsFromTeams,
  normalizeHodUsername,
  INITIAL_HOD_PASSWORD
};
