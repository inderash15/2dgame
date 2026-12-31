const crypto = require('crypto');
const express = require('express');
const {
  Team, Allocation, AdditionalGameAllocation, Game, TeamWorkspace, TeamTask, Milestone, ProgressUpdate, Announcement
} = require('../models');
const { requireAuth, requireTeamLeader, requireAdmin, authorizeTeamAccess } = require('../middleware/auth');
const { normalizeTeamId, cleanString, validateEnum, parseOptionalDate } = require('../middleware/validate');
const { uploadMemory, sanitizeFilename, validateUploadedFile } = require('../middleware/upload');
const { putObject, getObjectBuffer, deleteObject, buildStorageKey } = require('../services/storage.service');
const { recomputeOperationalProgress, emitMonitoringEvent } = require('../services/progress.service');
const { recordAudit } = require('../services/audit.service');
const { requireFeature } = require('../config/features');

async function ensureWorkspaceForTeam(teamId) {
  let ws = await TeamWorkspace.findOne({ teamId });
  if (ws) return ws;
  const team = await Team.findOne({ teamId }).lean();
  if (!team) return null;
  ws = await TeamWorkspace.create({
    teamId,
    teamRef: team._id,
    projectTitle: `Team ${teamId} 2D Game Project`,
    activityLog: [{ type: 'workspace_initialized', summary: 'Workspace auto-initialized', actor: 'system', actorRole: 'system', createdAt: new Date() }]
  });
  return ws;
}

async function getAllocatedGamesForTeam(teamId) {
  const normTid = normalizeTeamId(teamId);
  const [latestAlloc, additionalAllocs] = await Promise.all([
    Allocation.findOne({ status: { $in: ['Published', 'Locked'] } }).sort({ createdAt: -1 }).lean(),
    AdditionalGameAllocation.find({ teamId: normTid }).sort({ slotOrder: 1, gameId: 1 }).lean()
  ]);
  if (!latestAlloc && additionalAllocs.length === 0) {
    return { published: false, games: [], originalGames: [], additionalGames: [] };
  }
  const origIds = (latestAlloc?.assignments || [])
    .filter(a => normalizeTeamId(a.teamId) === normTid)
    .map(a => String(a.gameId || '').toUpperCase().trim());
  const addIds = additionalAllocs.map(a => String(a.gameId || '').toUpperCase().trim());
  const allIds = [...new Set([...origIds, ...addIds])];

  const gameDocs = allIds.length ? await Game.find({ gameId: { $in: allIds }, archived: false }).lean() : [];
  const gameMap = new Map(gameDocs.map(g => [String(g.gameId || '').toUpperCase().trim(), g]));

  const originalGames = origIds
    .map(id => gameMap.get(id))
    .filter(Boolean)
    .map(g => ({ ...g, allocationType: 'ORIGINAL' }));

  const addSet = new Set(origIds);
  const additionalGames = addIds
    .filter(id => !addSet.has(id))
    .map(id => gameMap.get(id))
    .filter(Boolean)
    .map(g => ({ ...g, allocationType: 'ADDITIONAL' }));

  return {
    published: Boolean(latestAlloc),
    version: latestAlloc?.version || null,
    games: [...originalGames, ...additionalGames],
    originalGames,
    additionalGames
  };
}

async function buildWorkspacePayload(teamId) {
  const [team, ws, allocData, tasks, milestones, progressHistory, announcements] = await Promise.all([
    Team.findOne({ teamId }).select('-leaderContact -mentorMobile -accessCodeHash').lean(),
    ensureWorkspaceForTeam(teamId),
    getAllocatedGamesForTeam(teamId),
    TeamTask.find({ teamId }).sort({ createdAt: -1 }).lean(),
    Milestone.find({ teamId }).sort({ order: 1, dueDate: 1 }).lean(),
    ProgressUpdate.find({ teamId }).sort({ createdAt: -1 }).limit(20).lean(),
    Announcement.find({ target: { $in: ['ALL', teamId] } }).sort({ createdAt: -1 }).limit(10).lean()
  ]);
  if (!team || !ws) return null;
  const selectedGame = allocData.games.find(g => g.gameId === ws.selectedGameId) || allocData.games[0] || null;
  return {
    team,
    workspace: ws,
    allocatedGames: allocData.games,
    originalGames: allocData.originalGames || [],
    additionalGames: allocData.additionalGames || [],
    allocationPublished: allocData.published,
    selectedGame,
    tasks,
    milestones,
    progressHistory,
    announcements
  };
}

function createWorkspaceRouter() {
  const router = express.Router();
  router.use('/api/workspace', requireFeature('workspace'));

  // Team Leader: Get own workspace (teamId strictly from session)
  router.get('/api/workspace/me', requireTeamLeader, async (req, res, next) => {
    try {
      const payload = await buildWorkspacePayload(req.teamId);
      if (!payload) return res.status(404).json({ error: 'Workspace not found' });
      res.json({ ok: true, ...payload });
    } catch (err) {
      next(err);
    }
  });

  // Team Leader: Update workspace metadata
  router.patch('/api/workspace/me', requireTeamLeader, async (req, res, next) => {
    try {
      const ws = await ensureWorkspaceForTeam(req.teamId);
      if (!ws) return res.status(404).json({ error: 'Workspace not found' });

      const { selectedGameId, projectTitle, projectDescription, projectObjectives, deadlines } = req.body || {};
      if (selectedGameId !== undefined) {
        const alloc = await getAllocatedGamesForTeam(req.teamId);
        const validIds = new Set(alloc.games.map(g => g.gameId));
        const cleanGid = cleanString(selectedGameId, 20).toUpperCase();
        if (cleanGid && validIds.size > 0 && !validIds.has(cleanGid)) {
          return res.status(400).json({ error: 'Selected game must belong to your team allocation' });
        }
        ws.selectedGameId = cleanGid;
      }
      if (projectTitle !== undefined) ws.projectTitle = cleanString(projectTitle, 200);
      if (projectDescription !== undefined) ws.projectDescription = cleanString(projectDescription, 5000);
      if (Array.isArray(projectObjectives)) {
        ws.projectObjectives = projectObjectives.map(o => cleanString(o, 300)).filter(Boolean).slice(0, 20);
      }
      if (Array.isArray(deadlines)) {
        const parsedDeadlines = [];
        for (const d of deadlines.slice(0, 20)) {
          const dt = parseOptionalDate(d?.dueDate);
          if (!dt || dt === 'INVALID_DATE') return res.status(400).json({ error: 'Invalid deadline dueDate' });
          const title = cleanString(d?.title, 160);
          if (!title) continue;
          parsedDeadlines.push({ title, dueDate: dt, description: cleanString(d?.description, 500) });
        }
        ws.deadlines = parsedDeadlines;
      }

      ws.activityLog.unshift({
        type: 'workspace_updated',
        summary: `Updated project workspace details (${ws.projectTitle || req.teamId})`,
        actor: req.user.username,
        actorRole: req.user.role,
        createdAt: new Date()
      });
      if (ws.activityLog.length > 100) ws.activityLog.length = 100;
      await ws.save();

      const operationalProgress = await recomputeOperationalProgress(req.teamId);
      await recordAudit({
        action: 'WORKSPACE_UPDATE',
        details: `Team ${req.teamId} updated workspace metadata`,
        actor: req.user.username,
        actorRole: req.user.role,
        targetTeamId: req.teamId,
        ip: req.ip
      });
      res.json({ ok: true, workspace: ws, operationalProgress });
    } catch (err) {
      next(err);
    }
  });

  // ==========================================================================
  // TASKS (TEAM LEADER FULL CRUD)
  // ==========================================================================
  router.get('/api/workspace/me/tasks', requireTeamLeader, async (req, res, next) => {
    try {
      const tasks = await TeamTask.find({ teamId: req.teamId }).sort({ createdAt: -1 }).lean();
      res.json({ ok: true, tasks });
    } catch (err) {
      next(err);
    }
  });

  router.post('/api/workspace/me/tasks', requireTeamLeader, async (req, res, next) => {
    try {
      const ws = await ensureWorkspaceForTeam(req.teamId);
      if (!ws) return res.status(404).json({ error: 'Workspace not found' });

      const title = cleanString(req.body?.title, 200);
      if (!title) return res.status(400).json({ error: 'Task title is required' });
      const priority = validateEnum(req.body?.priority, ['Low', 'Medium', 'High', 'Critical'], 'Medium');
      const status = validateEnum(req.body?.status, ['Pending', 'In Progress', 'Under Review', 'Completed'], 'Pending');
      if (!priority || !status) return res.status(400).json({ error: 'Invalid task priority or status' });

      const deadline = parseOptionalDate(req.body?.deadline);
      if (deadline === 'INVALID_DATE') return res.status(400).json({ error: 'Invalid deadline date' });

      let milestoneRef = null;
      if (req.body?.milestoneRef) {
        const ms = await Milestone.findOne({ _id: req.body.milestoneRef, teamId: req.teamId }).select('_id').lean();
        if (!ms) return res.status(400).json({ error: 'Referenced milestone does not belong to your team' });
        milestoneRef = ms._id;
      }

      const task = await TeamTask.create({
        teamId: req.teamId,
        workspaceRef: ws._id,
        title,
        description: cleanString(req.body?.description, 2000),
        priority,
        status,
        deadline: deadline || undefined,
        completedAt: status === 'Completed' ? new Date() : undefined,
        milestoneRef: milestoneRef || undefined,
        createdBy: req.user.username,
        updatedBy: req.user.username
      });

      ws.activityLog.unshift({
        type: 'task_created',
        summary: `Created task "${task.title}" [${task.priority}]`,
        actor: req.user.username,
        actorRole: req.user.role,
        createdAt: new Date()
      });
      if (ws.activityLog.length > 100) ws.activityLog.length = 100;
      await ws.save();

      const operationalProgress = await recomputeOperationalProgress(req.teamId);
      await emitMonitoringEvent('task_updated', { teamId: req.teamId, action: 'created', taskId: task._id, status: task.status });
      await recordAudit({
        action: 'TASK_CREATE',
        details: `${req.teamId}: created task "${task.title}"`,
        actor: req.user.username,
        actorRole: req.user.role,
        targetTeamId: req.teamId,
        ip: req.ip
      });
      res.status(201).json({ ok: true, task, operationalProgress });
    } catch (err) {
      next(err);
    }
  });

  router.patch('/api/workspace/me/tasks/:taskId', requireTeamLeader, async (req, res, next) => {
    try {
      const task = await TeamTask.findOne({ _id: req.params.taskId, teamId: req.teamId });
      if (!task) return res.status(404).json({ error: 'Task not found in your team workspace' });

      if (req.body?.title !== undefined) {
        const t = cleanString(req.body.title, 200);
        if (!t) return res.status(400).json({ error: 'Task title cannot be empty' });
        task.title = t;
      }
      if (req.body?.description !== undefined) task.description = cleanString(req.body.description, 2000);
      if (req.body?.priority !== undefined) {
        const p = validateEnum(req.body.priority, ['Low', 'Medium', 'High', 'Critical']);
        if (!p) return res.status(400).json({ error: 'Invalid priority' });
        task.priority = p;
      }
      if (req.body?.status !== undefined) {
        const st = validateEnum(req.body.status, ['Pending', 'In Progress', 'Under Review', 'Completed']);
        if (!st) return res.status(400).json({ error: 'Invalid task status' });
        task.status = st;
        task.completedAt = st === 'Completed' ? (task.completedAt || new Date()) : null;
      }
      if (req.body?.deadline !== undefined) {
        const dl = parseOptionalDate(req.body.deadline);
        if (dl === 'INVALID_DATE') return res.status(400).json({ error: 'Invalid deadline date' });
        task.deadline = dl || undefined;
      }
      task.updatedBy = req.user.username;
      await task.save();

      await TeamWorkspace.updateOne(
        { teamId: req.teamId },
        {
          $push: {
            activityLog: {
              $each: [{
                type: 'task_updated',
                summary: `Updated task "${task.title}" → ${task.status}`,
                actor: req.user.username,
                actorRole: req.user.role,
                createdAt: new Date()
              }],
              $position: 0,
              $slice: 100
            }
          }
        }
      );

      const operationalProgress = await recomputeOperationalProgress(req.teamId);
      await emitMonitoringEvent('task_updated', { teamId: req.teamId, action: 'updated', taskId: task._id, status: task.status });
      res.json({ ok: true, task, operationalProgress });
    } catch (err) {
      next(err);
    }
  });

  router.delete('/api/workspace/me/tasks/:taskId', requireTeamLeader, async (req, res, next) => {
    try {
      const deleted = await TeamTask.findOneAndDelete({ _id: req.params.taskId, teamId: req.teamId });
      if (!deleted) return res.status(404).json({ error: 'Task not found in your team workspace' });

      await TeamWorkspace.updateOne(
        { teamId: req.teamId },
        {
          $push: {
            activityLog: {
              $each: [{
                type: 'task_deleted',
                summary: `Deleted task "${deleted.title}"`,
                actor: req.user.username,
                actorRole: req.user.role,
                createdAt: new Date()
              }],
              $position: 0,
              $slice: 100
            }
          }
        }
      );

      const operationalProgress = await recomputeOperationalProgress(req.teamId);
      await emitMonitoringEvent('task_updated', { teamId: req.teamId, action: 'deleted', taskId: req.params.taskId });
      res.json({ ok: true, operationalProgress });
    } catch (err) {
      next(err);
    }
  });

  // ==========================================================================
  // MILESTONES (TEAM LEADER FULL CRUD)
  // ==========================================================================
  router.get('/api/workspace/me/milestones', requireTeamLeader, async (req, res, next) => {
    try {
      const milestones = await Milestone.find({ teamId: req.teamId }).sort({ order: 1, dueDate: 1 }).lean();
      res.json({ ok: true, milestones });
    } catch (err) {
      next(err);
    }
  });

  router.post('/api/workspace/me/milestones', requireTeamLeader, async (req, res, next) => {
    try {
      const ws = await ensureWorkspaceForTeam(req.teamId);
      if (!ws) return res.status(404).json({ error: 'Workspace not found' });

      const title = cleanString(req.body?.title, 200);
      if (!title) return res.status(400).json({ error: 'Milestone title is required' });
      const dueDate = parseOptionalDate(req.body?.dueDate);
      if (!dueDate || dueDate === 'INVALID_DATE') return res.status(400).json({ error: 'Valid milestone dueDate is required' });
      const status = validateEnum(req.body?.status, ['Pending', 'In Progress', 'Completed', 'Delayed'], 'Pending');
      if (!status) return res.status(400).json({ error: 'Invalid milestone status' });

      const count = await Milestone.countDocuments({ teamId: req.teamId });
      const milestone = await Milestone.create({
        teamId: req.teamId,
        workspaceRef: ws._id,
        title,
        description: cleanString(req.body?.description, 2000),
        dueDate,
        status,
        completedAt: status === 'Completed' ? new Date() : undefined,
        order: Number(req.body?.order) || (count + 1),
        createdBy: req.user.username
      });

      ws.activityLog.unshift({
        type: 'milestone_created',
        summary: `Added milestone "${milestone.title}" (due ${dueDate.toISOString().slice(0, 10)})`,
        actor: req.user.username,
        actorRole: req.user.role,
        createdAt: new Date()
      });
      if (ws.activityLog.length > 100) ws.activityLog.length = 100;
      await ws.save();

      const operationalProgress = await recomputeOperationalProgress(req.teamId);
      await emitMonitoringEvent('milestone_updated', { teamId: req.teamId, action: 'created', milestoneId: milestone._id });
      res.status(201).json({ ok: true, milestone, operationalProgress });
    } catch (err) {
      next(err);
    }
  });

  router.patch('/api/workspace/me/milestones/:milestoneId', requireTeamLeader, async (req, res, next) => {
    try {
      const milestone = await Milestone.findOne({ _id: req.params.milestoneId, teamId: req.teamId });
      if (!milestone) return res.status(404).json({ error: 'Milestone not found in your team workspace' });

      if (req.body?.title !== undefined) {
        const t = cleanString(req.body.title, 200);
        if (!t) return res.status(400).json({ error: 'Title cannot be empty' });
        milestone.title = t;
      }
      if (req.body?.description !== undefined) milestone.description = cleanString(req.body.description, 2000);
      if (req.body?.dueDate !== undefined) {
        const dd = parseOptionalDate(req.body.dueDate);
        if (!dd || dd === 'INVALID_DATE') return res.status(400).json({ error: 'Invalid dueDate' });
        milestone.dueDate = dd;
      }
      if (req.body?.status !== undefined) {
        const st = validateEnum(req.body.status, ['Pending', 'In Progress', 'Completed', 'Delayed']);
        if (!st) return res.status(400).json({ error: 'Invalid milestone status' });
        milestone.status = st;
        milestone.completedAt = st === 'Completed' ? (milestone.completedAt || new Date()) : null;
      }
      if (req.body?.order !== undefined) milestone.order = Math.max(1, parseInt(req.body.order, 10) || 1);
      await milestone.save();

      await TeamWorkspace.updateOne(
        { teamId: req.teamId },
        {
          $push: {
            activityLog: {
              $each: [{
                type: 'milestone_updated',
                summary: `Updated milestone "${milestone.title}" → ${milestone.status}`,
                actor: req.user.username,
                actorRole: req.user.role,
                createdAt: new Date()
              }],
              $position: 0,
              $slice: 100
            }
          }
        }
      );

      const operationalProgress = await recomputeOperationalProgress(req.teamId);
      await emitMonitoringEvent('milestone_updated', { teamId: req.teamId, action: 'updated', milestoneId: milestone._id, status: milestone.status });
      res.json({ ok: true, milestone, operationalProgress });
    } catch (err) {
      next(err);
    }
  });

  router.delete('/api/workspace/me/milestones/:milestoneId', requireTeamLeader, async (req, res, next) => {
    try {
      const deleted = await Milestone.findOneAndDelete({ _id: req.params.milestoneId, teamId: req.teamId });
      if (!deleted) return res.status(404).json({ error: 'Milestone not found' });
      const operationalProgress = await recomputeOperationalProgress(req.teamId);
      await emitMonitoringEvent('milestone_updated', { teamId: req.teamId, action: 'deleted', milestoneId: req.params.milestoneId });
      res.json({ ok: true, operationalProgress });
    } catch (err) {
      next(err);
    }
  });

  // ==========================================================================
  // PROJECT WORKSPACE FILES (PRIVATE STORAGE + AUTH DOWNLOAD)
  // ==========================================================================
  router.post('/api/workspace/me/files', requireTeamLeader, uploadMemory.single('file'), async (req, res, next) => {
    try {
      const ws = await ensureWorkspaceForTeam(req.teamId);
      if (!ws) return res.status(404).json({ error: 'Workspace not found' });
      if (!req.file) return res.status(400).json({ error: 'No file uploaded' });

      const check = validateUploadedFile(req.file, 'workspace_file');
      if (!check.ok) return res.status(400).json({ error: check.error });

      const category = validateEnum(req.body?.category, ['design_doc', 'asset', 'build', 'screenshot', 'report', 'other'], 'other');
      const fileId = crypto.randomUUID();
      const storedKey = buildStorageKey({ teamId: req.teamId, scope: 'workspace', fileId, ext: check.ext });
      const stored = await putObject({ key: storedKey, buffer: req.file.buffer, contentType: check.normalizedMime });

      const entry = {
        fileId,
        originalName: sanitizeFilename(req.file.originalname),
        storedKey,
        mimeType: check.normalizedMime,
        sizeBytes: stored.sizeBytes,
        sha256: stored.sha256,
        category: category || 'other',
        uploadedBy: req.user.username,
        uploadedAt: new Date()
      };

      ws.files.unshift(entry);
      ws.activityLog.unshift({
        type: 'file_uploaded',
        summary: `Uploaded workspace file "${entry.originalName}" (${Math.round(entry.sizeBytes / 1024)} KB)`,
        actor: req.user.username,
        actorRole: req.user.role,
        createdAt: new Date()
      });
      if (ws.activityLog.length > 100) ws.activityLog.length = 100;
      await ws.save();

      await recordAudit({
        action: 'WORKSPACE_FILE_UPLOAD',
        details: `${req.teamId}: uploaded ${entry.originalName} (${entry.sizeBytes} B)`,
        actor: req.user.username,
        actorRole: req.user.role,
        targetTeamId: req.teamId,
        ip: req.ip
      });
      res.status(201).json({ ok: true, file: entry });
    } catch (err) {
      next(err);
    }
  });

  router.get('/api/workspace/files/:teamId/:fileId', requireAuth, async (req, res, next) => {
    try {
      const teamId = normalizeTeamId(req.params.teamId);
      const authz = await authorizeTeamAccess(req.user, teamId);
      if (!authz.ok) return res.status(authz.status).json({ error: authz.error });

      const ws = await TeamWorkspace.findOne({ teamId }).lean();
      if (!ws) return res.status(404).json({ error: 'Workspace not found' });
      const file = (ws.files || []).find(f => f.fileId === req.params.fileId);
      if (!file) return res.status(404).json({ error: 'File not found' });

      const buf = await getObjectBuffer(file.storedKey);
      res.setHeader('Content-Type', file.mimeType || 'application/octet-stream');
      res.setHeader('Content-Disposition', `attachment; filename="${sanitizeFilename(file.originalName)}"`);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.send(buf);
    } catch (err) {
      next(err);
    }
  });

  router.delete('/api/workspace/me/files/:fileId', requireTeamLeader, async (req, res, next) => {
    try {
      const ws = await TeamWorkspace.findOne({ teamId: req.teamId });
      if (!ws) return res.status(404).json({ error: 'Workspace not found' });
      const idx = (ws.files || []).findIndex(f => f.fileId === req.params.fileId);
      if (idx === -1) return res.status(404).json({ error: 'File not found' });

      const [removed] = ws.files.splice(idx, 1);
      await deleteObject(removed.storedKey);
      await ws.save();
      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  // ==========================================================================
  // MENTOR & ADMIN READ / FEEDBACK / ADMIN WORKSPACE ACCESS
  // ==========================================================================
  router.get('/api/teams/:teamId/workspace', requireAuth, async (req, res, next) => {
    try {
      const teamId = normalizeTeamId(req.params.teamId);
      const authz = await authorizeTeamAccess(req.user, teamId);
      if (!authz.ok) return res.status(authz.status).json({ error: authz.error });
      const payload = await buildWorkspacePayload(teamId);
      if (!payload) return res.status(404).json({ error: 'Workspace not found' });
      res.json({ ok: true, ...payload });
    } catch (err) {
      next(err);
    }
  });

  router.post('/api/teams/:teamId/feedback', requireAuth, async (req, res, next) => {
    try {
      const teamId = normalizeTeamId(req.params.teamId);
      const authz = await authorizeTeamAccess(req.user, teamId, { allowLeader: false });
      if (!authz.ok) return res.status(authz.status).json({ error: authz.error });

      const message = cleanString(req.body?.message, 3000);
      if (!message) return res.status(400).json({ error: 'Feedback message is required' });
      const category = validateEnum(req.body?.category, ['General', 'Milestone', 'Task', 'Architecture', 'Revision'], 'General');

      const ws = await ensureWorkspaceForTeam(teamId);
      if (!ws) return res.status(404).json({ error: 'Workspace not found' });

      const entry = {
        feedbackId: crypto.randomUUID(),
        author: req.user.username,
        authorName: req.user.displayName || req.user.username,
        authorRole: req.user.role,
        category: category || 'General',
        message,
        createdAt: new Date()
      };
      ws.feedbackEntries.unshift(entry);
      ws.activityLog.unshift({
        type: 'faculty_feedback',
        summary: `${entry.authorName} posted ${entry.category} feedback`,
        actor: req.user.username,
        actorRole: req.user.role,
        createdAt: new Date()
      });
      if (ws.activityLog.length > 100) ws.activityLog.length = 100;
      await ws.save();

      await emitMonitoringEvent('feedback_added', { teamId, feedback: entry });
      await recordAudit({
        action: 'WORKSPACE_FEEDBACK',
        details: `${req.user.username} posted feedback on ${teamId}`,
        actor: req.user.username,
        actorRole: req.user.role,
        targetTeamId: teamId,
        ip: req.ip
      });
      res.status(201).json({ ok: true, feedback: entry });
    } catch (err) {
      next(err);
    }
  });

  router.patch('/api/admin/teams/:teamId/workspace', requireAdmin, async (req, res, next) => {
    try {
      const teamId = normalizeTeamId(req.params.teamId);
      const ws = await ensureWorkspaceForTeam(teamId);
      if (!ws) return res.status(404).json({ error: 'Workspace not found' });
      if (req.body?.projectTitle !== undefined) ws.projectTitle = cleanString(req.body.projectTitle, 200);
      if (req.body?.projectDescription !== undefined) ws.projectDescription = cleanString(req.body.projectDescription, 5000);
      if (typeof req.body?.archived === 'boolean') ws.archived = req.body.archived;
      await ws.save();
      await recordAudit({
        action: 'ADMIN_WORKSPACE_UPDATE',
        details: `Admin updated workspace for ${teamId}`,
        actor: req.user.username,
        actorRole: req.user.role,
        targetTeamId: teamId,
        ip: req.ip
      });
      res.json({ ok: true, workspace: ws });
    } catch (err) {
      next(err);
    }
  });

  return router;
}

module.exports = { createWorkspaceRouter, ensureWorkspaceForTeam, buildWorkspacePayload, getAllocatedGamesForTeam };
