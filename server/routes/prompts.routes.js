const express = require('express');
const { requireTeamLeader } = require('../middleware/auth');
const { requireFeature } = require('../config/features');
const { ensureWorkspaceForTeam, getAllocatedGamesForTeam } = require('./workspace.routes');
const { getGamePrompts, getPromptSummary } = require('../services/prompts.service');

const GAME_ID_RE = /^G\d{4}$/;
const TOTAL_STEPS = 20;

function normalizeGameId(value) {
  return String(value || '').toUpperCase().trim();
}

function sanitizeSteps(input) {
  if (!Array.isArray(input)) return [];
  const valid = new Set();
  for (const raw of input) {
    const num = Number(raw);
    if (Number.isInteger(num) && num >= 1 && num <= TOTAL_STEPS) {
      valid.add(num);
    }
  }
  return [...valid].sort((a, b) => a - b);
}

function formatProgress(gameId, rawEntry) {
  const completedSteps = sanitizeSteps(rawEntry?.completedSteps);
  const completedSet = new Set(completedSteps);
  const rawStep = Number(rawEntry?.currentStep);
  const currentStep = Number.isInteger(rawStep) && rawStep >= 1 && rawStep <= TOTAL_STEPS ? rawStep : 1;
  let level1Completed = 0;
  let level2Completed = 0;
  for (const s of completedSet) {
    if (s <= 10) level1Completed++;
    else level2Completed++;
  }
  return {
    gameId,
    completedSteps,
    currentStep,
    completedCount: completedSteps.length,
    totalSteps: TOTAL_STEPS,
    level1Completed,
    level2Completed,
    pct: Math.round((completedSteps.length / TOTAL_STEPS) * 100),
    updatedAt: rawEntry?.updatedAt || null
  };
}

function createPromptsRouter() {
  const router = express.Router();
  router.use('/api/workspace/me/prompts', requireFeature('workspace'), requireTeamLeader);

  // List allocated games for the signed-in team with prompt availability and progress summary.
  // Never returns prompt bodies for all games or exposes the complete dataset.
  router.get('/api/workspace/me/prompts', async (req, res, next) => {
    try {
      const [ws, allocData] = await Promise.all([
        ensureWorkspaceForTeam(req.teamId),
        getAllocatedGamesForTeam(req.teamId)
      ]);
      if (!ws) return res.status(404).json({ error: 'Workspace not found' });

      const progressByGame = new Map();
      for (const entry of (ws.promptProgress || [])) {
        progressByGame.set(normalizeGameId(entry.gameId), entry);
      }

      const games = (allocData.games || [])
        .map(g => {
          const gid = normalizeGameId(g.gameId);
          const summary = getPromptSummary(gid);
          const progress = formatProgress(gid, progressByGame.get(gid));
          return {
            gameId: gid,
            title: g.title || '',
            genre: g.genre || '',
            difficulty: g.difficulty || '',
            available: summary.available,
            promptCount: summary.promptCount,
            level1Count: summary.level1Count,
            level2Count: summary.level2Count,
            progress
          };
        })
        .sort((a, b) => a.gameId.localeCompare(b.gameId));

      res.json({
        ok: true,
        teamId: req.teamId,
        allocationPublished: allocData.published,
        selectedGameId: normalizeGameId(ws.selectedGameId),
        games
      });
    } catch (err) {
      next(err);
    }
  });

  // Fetch exact 20 prompts for a single allocated game belonging to req.teamId.
  router.get('/api/workspace/me/prompts/:gameId', async (req, res, next) => {
    try {
      const gameId = normalizeGameId(req.params.gameId);
      if (!GAME_ID_RE.test(gameId)) {
        return res.status(400).json({ error: 'Invalid Game ID format (expected e.g. G0001)' });
      }

      const [ws, allocData] = await Promise.all([
        ensureWorkspaceForTeam(req.teamId),
        getAllocatedGamesForTeam(req.teamId)
      ]);
      if (!ws) return res.status(404).json({ error: 'Workspace not found' });

      if (!allocData.published) {
        return res.status(403).json({ error: 'Forbidden: No published game allocation available for your team.' });
      }

      const allocatedGame = (allocData.games || []).find(g => normalizeGameId(g.gameId) === gameId);
      if (!allocatedGame) {
        return res.status(403).json({ error: `Forbidden: Game ${gameId} is not allocated to your team.` });
      }

      const promptData = getGamePrompts(gameId);
      if (!promptData) {
        return res.status(404).json({ error: `Prompt dataset entry not found for Game ${gameId}.` });
      }

      const rawProg = (ws.promptProgress || []).find(entry => normalizeGameId(entry.gameId) === gameId);
      const progress = formatProgress(gameId, rawProg);

      res.json({
        ok: true,
        teamId: req.teamId,
        game: {
          gameId: promptData.gameId,
          title: allocatedGame.title || promptData.title,
          genre: allocatedGame.genre || promptData.genre,
          difficulty: allocatedGame.difficulty || promptData.difficulty,
          coreMechanic: promptData.coreMechanic || allocatedGame.coreMechanic || '',
          description: promptData.description || allocatedGame.description || '',
          objective: promptData.objective || allocatedGame.objective || '',
          level1Focus: promptData.level1Focus || allocatedGame.level1Focus || '',
          level2Focus: promptData.level2Focus || allocatedGame.level2Focus || ''
        },
        prompts: promptData.prompts,
        level1: promptData.level1,
        level2: promptData.level2,
        progress
      });
    } catch (err) {
      next(err);
    }
  });

  // Update per-game prompt navigation & completion progress for an allocated game.
  router.patch('/api/workspace/me/prompts/:gameId/progress', async (req, res, next) => {
    try {
      const gameId = normalizeGameId(req.params.gameId);
      if (!GAME_ID_RE.test(gameId)) {
        return res.status(400).json({ error: 'Invalid Game ID format (expected e.g. G0001)' });
      }

      const [ws, allocData] = await Promise.all([
        ensureWorkspaceForTeam(req.teamId),
        getAllocatedGamesForTeam(req.teamId)
      ]);
      if (!ws) return res.status(404).json({ error: 'Workspace not found' });

      if (!allocData.published) {
        return res.status(403).json({ error: 'Forbidden: No published game allocation available for your team.' });
      }

      const isAllocated = (allocData.games || []).some(g => normalizeGameId(g.gameId) === gameId);
      if (!isAllocated) {
        return res.status(403).json({ error: `Forbidden: Game ${gameId} is not allocated to your team.` });
      }

      if (!Array.isArray(ws.promptProgress)) ws.promptProgress = [];
      let entry = ws.promptProgress.find(item => normalizeGameId(item.gameId) === gameId);
      if (!entry) {
        ws.promptProgress.push({ gameId, completedSteps: [], currentStep: 1, updatedAt: new Date() });
        entry = ws.promptProgress[ws.promptProgress.length - 1];
      }

      const body = req.body || {};

      if (body.completedSteps !== undefined) {
        entry.completedSteps = sanitizeSteps(body.completedSteps);
      }

      if (body.toggleStep !== undefined) {
        const stepNum = Number(body.toggleStep);
        if (!Number.isInteger(stepNum) || stepNum < 1 || stepNum > TOTAL_STEPS) {
          return res.status(400).json({ error: 'toggleStep must be an integer between 1 and 20' });
        }
        const nextSet = new Set(sanitizeSteps(entry.completedSteps));
        if (nextSet.has(stepNum)) nextSet.delete(stepNum);
        else nextSet.add(stepNum);
        entry.completedSteps = [...nextSet].sort((a, b) => a - b);
      }

      if (body.completedStep !== undefined) {
        const stepNum = Number(body.completedStep);
        if (!Number.isInteger(stepNum) || stepNum < 1 || stepNum > TOTAL_STEPS) {
          return res.status(400).json({ error: 'completedStep must be an integer between 1 and 20' });
        }
        const nextSet = new Set(sanitizeSteps(entry.completedSteps));
        if (body.completed === false) nextSet.delete(stepNum);
        else nextSet.add(stepNum);
        entry.completedSteps = [...nextSet].sort((a, b) => a - b);
      }

      if (body.currentStep !== undefined) {
        const stepNum = Number(body.currentStep);
        if (!Number.isInteger(stepNum) || stepNum < 1 || stepNum > TOTAL_STEPS) {
          return res.status(400).json({ error: 'currentStep must be an integer between 1 and 20' });
        }
        entry.currentStep = stepNum;
      }

      entry.updatedAt = new Date();
      ws.markModified('promptProgress');
      await ws.save();

      res.json({
        ok: true,
        progress: formatProgress(gameId, entry)
      });
    } catch (err) {
      next(err);
    }
  });

  return router;
}

module.exports = { createPromptsRouter };
