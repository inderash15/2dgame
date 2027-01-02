const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const express = require('express');
const { requireAdmin, requireHod, requireMentor, requireObserver } = require('../middleware/auth');
const {
  getAllocationSnapshot,
  buildAllocationPlan,
  executeAutoAllocation,
  manualAllocateExtra,
  importAdditionalGames,
  verifyIntegrity
} = require('../services/additional-games.service');
const { normalizeTeamId } = require('../middleware/validate');
const { Team } = require('../models');

function createAdditionalGamesRouter({ rlAdminSensitive, rlDashboard, rlImport, memCache } = {}) {
  const router = express.Router();
  const noop = (_req, _res, next) => next();
  const adm = rlAdminSensitive || noop;
  const dash = rlDashboard || noop;
  const imp = rlImport || noop;

  const invalidateAll = () => {
    if (memCache && typeof memCache.invalidate === 'function') memCache.invalidate();
  };

  // ==========================================================================
  // ADMIN ONLY: FULL ADDITIONAL GAME MANAGEMENT & EXTRAS
  // ==========================================================================
  router.get('/api/admin/additional-games/stats', requireAdmin, dash, async (_req, res, next) => {
    try {
      const snapshot = await getAllocationSnapshot();
      res.json({ ok: true, stats: snapshot.stats });
    } catch (err) {
      next(err);
    }
  });

  router.post('/api/admin/additional-games/import', requireAdmin, imp, async (req, res, next) => {
    try {
      let games = Array.isArray(req.body?.games) ? req.body.games : [];
      if (games.length === 0 && req.body?.useBundled === true) {
        const candidates = [
          path.resolve(__dirname, '../private_storage/additional_games_1250.json'),
          path.resolve(__dirname, '../data/additional_games_1250.json.gz')
        ];
        const found = candidates.find(p => fs.existsSync(p));
        if (!found) {
          return res.status(503).json({ ok: false, error: 'Bundled additional games dataset not found on server.' });
        }
        const buf = fs.readFileSync(found);
        const text = found.endsWith('.gz') ? zlib.gunzipSync(buf).toString('utf8') : buf.toString('utf8');
        const parsed = JSON.parse(text);
        games = Array.isArray(parsed.games) ? parsed.games : [];
      }
      const result = await importAdditionalGames(games, {
        actor: req.user.username,
        actorRole: req.user.role,
        ip: req.ip
      });
      if (!result.ok) return res.status(result.status || 400).json(result);
      invalidateAll();
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  router.get('/api/admin/additional-games/preview', requireAdmin, dash, async (_req, res, next) => {
    try {
      const snapshot = await getAllocationSnapshot();
      const plan = buildAllocationPlan(snapshot);
      res.json({
        ok: plan.ok,
        error: plan.error || null,
        stats: snapshot.stats,
        plan: {
          alreadyComplete: Boolean(plan.alreadyComplete),
          totalNeeded: plan.totalNeeded || 0,
          availableExtras: plan.availableExtras || 0,
          projectedRemainingExtras: plan.projectedRemainingExtras ?? snapshot.stats.remainingExtras,
          projectedTotalAllocated: plan.projectedTotalAllocated ?? snapshot.stats.totalGamesAllocatedAcrossAllTeams,
          sampleAssignments: (plan.plannedAssignments || []).slice(0, 60),
          teamSummaries: plan.teamSummaries || []
        }
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/api/admin/additional-games/allocate', requireAdmin, adm, async (req, res, next) => {
    try {
      const result = await executeAutoAllocation({
        actor: req.user.username,
        actorRole: req.user.role,
        ip: req.ip
      });
      if (!result.ok) return res.status(result.status || 400).json(result);
      invalidateAll();
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  router.get('/api/admin/additional-games/teams', requireAdmin, dash, async (req, res, next) => {
    try {
      const snapshot = await getAllocationSnapshot();
      const q = String(req.query.q || '').trim().toLowerCase();
      const dept = String(req.query.department || '').trim();
      const filterStatus = String(req.query.status || '').trim();

      let rows = snapshot.teamRows;
      if (dept) rows = rows.filter(r => r.department === dept);
      if (filterStatus === 'complete') rows = rows.filter(r => r.totalCount === 10);
      else if (filterStatus === 'incomplete') rows = rows.filter(r => r.totalCount < 10);
      else if (filterStatus === 'flagged') rows = rows.filter(r => r.flagged);
      if (q) {
        rows = rows.filter(r =>
          r.teamId.toLowerCase().includes(q) ||
          String(r.leaderName || '').toLowerCase().includes(q) ||
          String(r.department || '').toLowerCase().includes(q) ||
          r.additionalGameIds.some(id => id.toLowerCase().includes(q)) ||
          r.originalGameIds.some(id => id.toLowerCase().includes(q))
        );
      }

      res.json({
        ok: true,
        stats: snapshot.stats,
        teams: rows.map(r => ({
          teamId: r.teamId,
          leaderName: r.leaderName,
          department: r.department,
          facultyMentor: r.facultyMentor,
          originalCount: r.originalCount,
          additionalCount: r.additionalCount,
          totalCount: r.totalCount,
          requiredAdditional: r.requiredAdditional,
          flagged: r.flagged,
          originalGameIds: r.originalGameIds,
          additionalGameIds: r.additionalGameIds,
          difficultyCounts: r.difficultyCounts
        }))
      });
    } catch (err) {
      next(err);
    }
  });

  // EXTRAS — Strictly ADMIN ONLY (hidden from students, team leaders, mentors, HODs, observers)
  router.get('/api/admin/additional-games/extras', requireAdmin, dash, async (req, res, next) => {
    try {
      const snapshot = await getAllocationSnapshot();
      const q = String(req.query.q || '').trim().toLowerCase();
      const genre = String(req.query.genre || '').trim();
      const difficulty = String(req.query.difficulty || '').trim();
      const page = Math.max(1, parseInt(req.query.page, 10) || 1);
      const limit = Math.min(200, Math.max(1, parseInt(req.query.limit, 10) || 50));

      let list = snapshot.extras;
      const genres = [...new Set(list.map(g => g.genre).filter(Boolean))].sort();
      if (genre) list = list.filter(g => g.genre === genre);
      if (difficulty) list = list.filter(g => g.difficulty === difficulty);
      if (q) {
        list = list.filter(g =>
          String(g.gameId || '').toLowerCase().includes(q) ||
          String(g.title || '').toLowerCase().includes(q) ||
          String(g.genre || '').toLowerCase().includes(q) ||
          String(g.coreMechanic || '').toLowerCase().includes(q) ||
          String(g.description || '').toLowerCase().includes(q)
        );
      }

      const total = list.length;
      const items = req.query.all === 'true' ? list : list.slice((page - 1) * limit, page * limit);
      res.json({
        ok: true,
        total,
        totalRemainingExtras: snapshot.extras.length,
        page,
        limit,
        totalPages: Math.max(1, Math.ceil(total / limit)),
        genres,
        items
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/api/admin/additional-games/extras/assign', requireAdmin, adm, async (req, res, next) => {
    try {
      const { gameId, teamId } = req.body || {};
      const result = await manualAllocateExtra({
        gameId,
        teamId,
        actor: req.user.username,
        actorRole: req.user.role,
        ip: req.ip
      });
      if (!result.ok) return res.status(result.status || 400).json(result);
      invalidateAll();
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  router.get('/api/admin/additional-games/verify', requireAdmin, dash, async (_req, res, next) => {
    try {
      const report = await verifyIntegrity();
      res.json(report);
    } catch (err) {
      next(err);
    }
  });

  router.get('/api/admin/additional-games/export', requireAdmin, dash, async (_req, res, next) => {
    try {
      const snapshot = await getAllocationSnapshot();
      res.json({
        ok: true,
        stats: snapshot.stats,
        teams: snapshot.teamRows,
        extras: snapshot.extras
      });
    } catch (err) {
      next(err);
    }
  });

  // ==========================================================================
  // HOD: Department-scoped additional game allocations (NO Extras)
  // ==========================================================================
  router.get('/api/hod/additional-games', requireHod, dash, async (req, res, next) => {
    try {
      const snapshot = await getAllocationSnapshot();
      const dept = String(req.hodDepartment || '').trim();
      const rows = snapshot.teamRows.filter(r => r.department === dept);
      res.json({
        ok: true,
        department: dept,
        summary: {
          totalTeams: rows.length,
          teamsWith10Of10: rows.filter(r => r.totalCount === 10).length,
          totalOriginalGames: rows.reduce((s, r) => s + r.originalCount, 0),
          totalAdditionalGames: rows.reduce((s, r) => s + r.additionalCount, 0),
          totalGames: rows.reduce((s, r) => s + r.totalCount, 0)
        },
        teams: rows
      });
    } catch (err) {
      next(err);
    }
  });

  // ==========================================================================
  // MENTOR: Assigned-team additional game allocations (NO Extras)
  // ==========================================================================
  router.get('/api/mentor/additional-games', requireMentor, dash, async (req, res, next) => {
    try {
      const myTeams = await Team.find({ facultyMentor: req.user.displayName }).select('teamId').lean();
      const mySet = new Set(myTeams.map(t => normalizeTeamId(t.teamId)));
      const snapshot = await getAllocationSnapshot();
      const rows = snapshot.teamRows.filter(r => mySet.has(r.teamId));
      res.json({
        ok: true,
        summary: {
          totalTeams: rows.length,
          teamsWith10Of10: rows.filter(r => r.totalCount === 10).length,
          totalOriginalGames: rows.reduce((s, r) => s + r.originalCount, 0),
          totalAdditionalGames: rows.reduce((s, r) => s + r.additionalCount, 0),
          totalGames: rows.reduce((s, r) => s + r.totalCount, 0)
        },
        teams: rows
      });
    } catch (err) {
      next(err);
    }
  });

  // ==========================================================================
  // PUBLIC / OPEN PORTAL: Remaining unallocated reserve games (read-only)
  // ==========================================================================
  router.get('/api/portal/extras', dash, async (req, res, next) => {
    try {
      const snapshot = await getAllocationSnapshot();
      const q = String(req.query.q || '').trim().toLowerCase();
      const genre = String(req.query.genre || '').trim();
      const difficulty = String(req.query.difficulty || '').trim();
      const page = Math.max(1, parseInt(req.query.page, 10) || 1);
      const limit = Math.min(200, Math.max(1, parseInt(req.query.limit, 10) || 60));

      let list = snapshot.extras.map(g => ({
        gameId: g.gameId,
        title: g.title,
        genre: g.genre || 'General',
        difficulty: g.difficulty || 'Medium',
        coreMechanic: g.coreMechanic || '',
        description: g.description || '',
        objective: g.objective || '',
        level1Focus: g.level1Focus || '',
        level2Focus: g.level2Focus || '',
        allocationType: 'EXTRA'
      }));
      const genres = [...new Set(list.map(g => g.genre).filter(Boolean))].sort();
      if (genre) list = list.filter(g => g.genre === genre);
      if (difficulty) list = list.filter(g => g.difficulty === difficulty);
      if (q) {
        list = list.filter(g =>
          String(g.gameId || '').toLowerCase().includes(q) ||
          String(g.title || '').toLowerCase().includes(q) ||
          String(g.genre || '').toLowerCase().includes(q) ||
          String(g.coreMechanic || '').toLowerCase().includes(q) ||
          String(g.description || '').toLowerCase().includes(q)
        );
      }

      const total = list.length;
      const items = list.slice((page - 1) * limit, page * limit);
      res.json({
        ok: true,
        total,
        totalRemaining: snapshot.extras.length,
        page,
        limit,
        totalPages: Math.max(1, Math.ceil(total / limit)),
        genres,
        items
      });
    } catch (err) {
      next(err);
    }
  });

  // ==========================================================================
  // OBSERVER: Read-only statistics only (NO Extras list)
  // ==========================================================================
  router.get('/api/observer/additional-games/stats', requireObserver, dash, async (_req, res, next) => {
    try {
      const snapshot = await getAllocationSnapshot();
      const { duplicateGameIds, ...safeStats } = snapshot.stats;
      res.json({ ok: true, stats: safeStats });
    } catch (err) {
      next(err);
    }
  });

  return router;
}

module.exports = { createAdditionalGamesRouter };
