const express = require('express');
const { Team, ProjectSubmission, EvaluationRubric, Evaluation } = require('../models');
const { requireAuth, requireAdmin, requireMentor, requireTeamLeader } = require('../middleware/auth');
const { normalizeTeamId, isValidTeamId, cleanString } = require('../middleware/validate');
const { ensureDefaultRubric } = require('../scripts/migrate');
const { emitMonitoringEvent } = require('../services/progress.service');
const { recordAudit } = require('../services/audit.service');
const { requireFeature } = require('../config/features');
const { ensureWorkspaceForTeam } = require('./workspace.routes');

function validateAndScoreCriteria(rubric, submittedScores) {
  const inputMap = new Map();
  if (Array.isArray(submittedScores)) {
    for (const s of submittedScores) {
      if (s && s.key) inputMap.set(String(s.key), s);
    }
  }
  const normalized = [];
  let totalMarks = 0;

  for (const crit of rubric.criteria) {
    const item = inputMap.get(crit.key);
    const rawMarks = item !== undefined ? Number(item.marks) : 0;
    if (Number.isNaN(rawMarks) || rawMarks < 0 || rawMarks > crit.maxMarks) {
      return { ok: false, error: `Marks for "${crit.label}" must be between 0 and ${crit.maxMarks}` };
    }
    const marks = Math.round(rawMarks * 100) / 100;
    totalMarks += marks;
    normalized.push({
      key: crit.key,
      label: crit.label,
      maxMarks: crit.maxMarks,
      marks,
      comment: cleanString(item?.comment, 1000)
    });
  }
  totalMarks = Math.round(totalMarks * 100) / 100;
  return { ok: true, scores: normalized, totalMarks };
}

function createEvaluationRouter() {
  const router = express.Router();

  // Active Evaluation Rubric (all authenticated roles)
  router.get('/api/evaluations/rubric', requireFeature('evaluation'), requireAuth, async (_req, res, next) => {
    try {
      const rubric = await ensureDefaultRubric();
      res.json({ ok: true, rubric });
    } catch (err) {
      next(err);
    }
  });

  // Admin: Configure / Update Evaluation Rubric
  router.put('/api/admin/evaluations/rubric', requireFeature('evaluation'), requireAdmin, async (req, res, next) => {
    try {
      const name = cleanString(req.body?.name, 160) || 'Configured 2D Game Evaluation Rubric';
      const rawCriteria = Array.isArray(req.body?.criteria) ? req.body.criteria : [];
      if (rawCriteria.length === 0 || rawCriteria.length > 20) {
        return res.status(400).json({ error: 'Rubric must contain between 1 and 20 criteria' });
      }
      const criteria = [];
      const seenKeys = new Set();
      let totalMaxMarks = 0;
      for (const c of rawCriteria) {
        const label = cleanString(c?.label, 120);
        const key = cleanString(c?.key || label.toLowerCase().replace(/[^a-z0-9]+/g, '_'), 60);
        const maxMarks = Number(c?.maxMarks);
        if (!label || !key || Number.isNaN(maxMarks) || maxMarks < 1 || maxMarks > 1000) {
          return res.status(400).json({ error: 'Each rubric criterion requires a valid label, key, and positive maxMarks' });
        }
        if (seenKeys.has(key)) return res.status(400).json({ error: `Duplicate criterion key: ${key}` });
        seenKeys.add(key);
        totalMaxMarks += maxMarks;
        criteria.push({ key, label, maxMarks, description: cleanString(c?.description, 400) });
      }

      await EvaluationRubric.updateMany({ active: true }, { $set: { active: false } });
      const rubric = await EvaluationRubric.create({
        name,
        active: true,
        criteria,
        totalMaxMarks,
        updatedBy: req.user.username
      });

      await recordAudit({
        action: 'EVALUATION_RUBRIC_UPDATED',
        details: `Admin updated evaluation rubric "${name}" (${criteria.length} criteria, ${totalMaxMarks} total marks)`,
        actor: req.user.username,
        actorRole: req.user.role,
        ip: req.ip
      });
      res.json({ ok: true, rubric });
    } catch (err) {
      next(err);
    }
  });

  // Faculty Mentor: List evaluations for assigned teams
  router.get('/api/mentor/evaluations', requireFeature('evaluation'), requireMentor, async (req, res, next) => {
    try {
      const myTeams = await Team.find({ facultyMentor: req.user.displayName }).select('teamId leaderName department').lean();
      const teamIds = myTeams.map(t => t.teamId);
      const filter = { teamId: { $in: teamIds } };
      if (req.query.teamId) {
        const tid = normalizeTeamId(req.query.teamId);
        if (!teamIds.includes(tid)) return res.status(403).json({ error: 'Forbidden: Team is not assigned to you' });
        filter.teamId = tid;
      }
      const evaluations = await Evaluation.find(filter).sort({ teamId: 1, revision: -1 }).lean();
      res.json({ ok: true, teams: myTeams, evaluations });
    } catch (err) {
      next(err);
    }
  });

  // Faculty Mentor: Create Draft evaluation for an assigned team
  router.post('/api/mentor/evaluations', requireFeature('evaluation'), requireMentor, async (req, res, next) => {
    try {
      const teamId = normalizeTeamId(req.body?.teamId);
      if (!isValidTeamId(teamId)) return res.status(400).json({ error: 'Valid teamId required' });

      const team = await Team.findOne({ teamId }).lean();
      if (!team) return res.status(404).json({ error: 'Team not found' });
      if (team.facultyMentor !== req.user.displayName) {
        return res.status(403).json({ error: 'Forbidden: You can only evaluate teams assigned to you' });
      }

      const existingActive = await Evaluation.findOne({ teamId, status: { $in: ['Draft', 'Finalized'] } }).lean();
      if (existingActive) {
        return res.status(409).json({
          error: existingActive.status === 'Finalized'
            ? `Evaluation for ${teamId} is already Finalized. Use revise endpoint to create a new revision.`
            : `A Draft evaluation for ${teamId} already exists. Update it via PATCH.`,
          existingId: existingActive._id
        });
      }

      const [ws, rubric, latestSub] = await Promise.all([
        ensureWorkspaceForTeam(teamId),
        ensureDefaultRubric(),
        ProjectSubmission.findOne({ teamId, status: { $ne: 'Draft' } }).sort({ version: -1 }).lean()
      ]);

      const scored = validateAndScoreCriteria(rubric, req.body?.scores);
      if (!scored.ok) return res.status(400).json({ error: scored.error });

      const lastRev = await Evaluation.findOne({ teamId }).sort({ revision: -1 }).select('revision').lean();
      const revision = (lastRev?.revision || 0) + 1;

      const evalDoc = await Evaluation.create({
        teamId,
        workspaceRef: ws._id,
        submissionRef: latestSub?._id || undefined,
        submissionVersion: latestSub?.version || undefined,
        mentorUsername: req.user.username,
        mentorName: req.user.displayName,
        rubricId: rubric._id,
        revision,
        scores: scored.scores,
        totalMarks: scored.totalMarks,
        maxTotalMarks: rubric.totalMaxMarks,
        writtenFeedback: cleanString(req.body?.writtenFeedback, 4000),
        revisionRequested: Boolean(req.body?.revisionRequested),
        revisionNotes: cleanString(req.body?.revisionNotes, 2000),
        status: 'Draft',
        auditTrail: [{
          action: 'CREATED_DRAFT',
          actor: req.user.username,
          timestamp: new Date(),
          details: `Created Draft evaluation rev ${revision} (${scored.totalMarks}/${rubric.totalMaxMarks})`
        }]
      });

      await recordAudit({
        action: 'EVALUATION_DRAFT_CREATED',
        details: `${req.user.username} created Draft evaluation rev ${revision} for ${teamId}`,
        actor: req.user.username,
        actorRole: req.user.role,
        targetTeamId: teamId,
        ip: req.ip
      });
      res.status(201).json({ ok: true, evaluation: evalDoc });
    } catch (err) {
      next(err);
    }
  });

  // Faculty Mentor: Update Draft evaluation (Finalized evaluations are IMMUTABLE)
  router.patch('/api/mentor/evaluations/:id', requireFeature('evaluation'), requireMentor, async (req, res, next) => {
    try {
      const evalDoc = await Evaluation.findById(req.params.id);
      if (!evalDoc) return res.status(404).json({ error: 'Evaluation not found' });

      const team = await Team.findOne({ teamId: evalDoc.teamId }).select('facultyMentor').lean();
      if (!team || team.facultyMentor !== req.user.displayName) {
        return res.status(403).json({ error: 'Forbidden: You can only update evaluations for your assigned teams' });
      }
      if (evalDoc.status !== 'Draft') {
        return res.status(409).json({
          error: `Evaluation is ${evalDoc.status} and immutable. Create a revision with an audit trail instead.`,
          code: 'EVALUATION_IMMUTABLE'
        });
      }

      if (req.body?.scores !== undefined) {
        const rubric = await ensureDefaultRubric();
        const scored = validateAndScoreCriteria(rubric, req.body.scores);
        if (!scored.ok) return res.status(400).json({ error: scored.error });
        evalDoc.scores = scored.scores;
        evalDoc.totalMarks = scored.totalMarks;
        evalDoc.maxTotalMarks = rubric.totalMaxMarks;
      }
      if (req.body?.writtenFeedback !== undefined) evalDoc.writtenFeedback = cleanString(req.body.writtenFeedback, 4000);
      if (req.body?.revisionRequested !== undefined) evalDoc.revisionRequested = Boolean(req.body.revisionRequested);
      if (req.body?.revisionNotes !== undefined) evalDoc.revisionNotes = cleanString(req.body.revisionNotes, 2000);

      evalDoc.auditTrail.push({
        action: 'UPDATED_DRAFT',
        actor: req.user.username,
        timestamp: new Date(),
        details: `Updated Draft rev ${evalDoc.revision} (${evalDoc.totalMarks}/${evalDoc.maxTotalMarks})`
      });
      await evalDoc.save();

      res.json({ ok: true, evaluation: evalDoc });
    } catch (err) {
      next(err);
    }
  });

  // Faculty Mentor: Finalize Evaluation (makes it immutable)
  router.post('/api/mentor/evaluations/:id/finalize', requireFeature('evaluation'), requireMentor, async (req, res, next) => {
    try {
      const evalDoc = await Evaluation.findById(req.params.id);
      if (!evalDoc) return res.status(404).json({ error: 'Evaluation not found' });

      const team = await Team.findOne({ teamId: evalDoc.teamId }).select('facultyMentor').lean();
      if (!team || team.facultyMentor !== req.user.displayName) {
        return res.status(403).json({ error: 'Forbidden: You can only finalize evaluations for your assigned teams' });
      }
      if (evalDoc.status !== 'Draft') {
        return res.status(409).json({ error: `Evaluation is already ${evalDoc.status}` });
      }

      evalDoc.status = 'Finalized';
      evalDoc.finalizedAt = new Date();
      evalDoc.finalizedBy = req.user.username;
      evalDoc.auditTrail.push({
        action: 'FINALIZED',
        actor: req.user.username,
        timestamp: new Date(),
        details: `Finalized evaluation rev ${evalDoc.revision} with total ${evalDoc.totalMarks}/${evalDoc.maxTotalMarks}`
      });
      await evalDoc.save();

      await emitMonitoringEvent('evaluation_updated', {
        teamId: evalDoc.teamId,
        evaluationId: evalDoc._id,
        revision: evalDoc.revision,
        status: 'Finalized',
        totalMarks: evalDoc.totalMarks
      });
      await recordAudit({
        action: 'EVALUATION_FINALIZED',
        details: `${req.user.username} finalized evaluation rev ${evalDoc.revision} for ${evalDoc.teamId} (${evalDoc.totalMarks}/${evalDoc.maxTotalMarks})`,
        actor: req.user.username,
        actorRole: req.user.role,
        targetTeamId: evalDoc.teamId,
        ip: req.ip
      });
      res.json({ ok: true, evaluation: evalDoc });
    } catch (err) {
      next(err);
    }
  });

  // Create new revision of a Finalized evaluation (preserves old record immutably as Superseded)
  router.post('/api/mentor/evaluations/:id/revise', requireFeature('evaluation'), requireAuth, async (req, res, next) => {
    try {
      if (!['faculty_mentor', 'admin', 'superadmin'].includes(req.user.role)) {
        return res.status(403).json({ error: 'Forbidden: Faculty Mentor or Admin role required' });
      }
      const prev = await Evaluation.findById(req.params.id);
      if (!prev) return res.status(404).json({ error: 'Evaluation not found' });

      if (req.user.role === 'faculty_mentor') {
        const team = await Team.findOne({ teamId: prev.teamId }).select('facultyMentor').lean();
        if (!team || team.facultyMentor !== req.user.displayName) {
          return res.status(403).json({ error: 'Forbidden: Team is not assigned to you' });
        }
      }
      if (prev.status !== 'Finalized') {
        return res.status(409).json({ error: 'Only a Finalized evaluation can be revised into a new revision' });
      }

      const revisionReason = cleanString(req.body?.revisionReason, 1000);
      if (!revisionReason) {
        return res.status(400).json({ error: 'revisionReason is required to revise a finalized evaluation' });
      }

      prev.status = 'Superseded';
      prev.auditTrail.push({
        action: 'SUPERSEDED',
        actor: req.user.username,
        timestamp: new Date(),
        details: `Superseded by revision ${prev.revision + 1}: ${revisionReason}`
      });
      await prev.save();

      const newRev = await Evaluation.create({
        teamId: prev.teamId,
        workspaceRef: prev.workspaceRef,
        submissionRef: prev.submissionRef,
        submissionVersion: prev.submissionVersion,
        mentorUsername: prev.mentorUsername,
        mentorName: prev.mentorName,
        rubricId: prev.rubricId,
        revision: prev.revision + 1,
        scores: prev.scores.map(s => ({ key: s.key, label: s.label, maxMarks: s.maxMarks, marks: s.marks, comment: s.comment })),
        totalMarks: prev.totalMarks,
        maxTotalMarks: prev.maxTotalMarks,
        writtenFeedback: prev.writtenFeedback,
        revisionRequested: prev.revisionRequested,
        revisionNotes: prev.revisionNotes,
        status: 'Draft',
        previousEvaluationId: prev._id,
        revisionReason,
        auditTrail: [{
          action: 'CREATED_REVISION_DRAFT',
          actor: req.user.username,
          timestamp: new Date(),
          details: `Created revision ${prev.revision + 1} from rev ${prev.revision}: ${revisionReason}`
        }]
      });

      await recordAudit({
        action: 'EVALUATION_REVISION_CREATED',
        details: `${req.user.username} created evaluation rev ${newRev.revision} for ${prev.teamId} (reason: ${revisionReason})`,
        actor: req.user.username,
        actorRole: req.user.role,
        targetTeamId: prev.teamId,
        ip: req.ip
      });
      res.status(201).json({ ok: true, previous: prev, evaluation: newRev });
    } catch (err) {
      next(err);
    }
  });

  // Team Leader: View own team's finalized evaluations & history
  router.get('/api/team/evaluations/me', requireFeature('evaluation'), requireTeamLeader, async (req, res, next) => {
    try {
      const evaluations = await Evaluation.find({
        teamId: req.teamId,
        status: { $in: ['Finalized', 'Superseded'] }
      }).sort({ revision: -1 }).lean();
      res.json({ ok: true, evaluations });
    } catch (err) {
      next(err);
    }
  });

  // Admin: System-wide Evaluation Reports
  router.get('/api/admin/evaluations', requireFeature('evaluation'), requireAdmin, async (req, res, next) => {
    try {
      const status = cleanString(req.query.status, 30);
      const filter = status ? { status } : {};
      const [evaluations, totalTeams] = await Promise.all([
        Evaluation.find(filter).sort({ teamId: 1, revision: -1 }).lean(),
        Team.countDocuments()
      ]);
      const finalized = evaluations.filter(e => e.status === 'Finalized');
      const avgMarks = finalized.length
        ? Math.round((finalized.reduce((s, e) => s + (e.totalMarks || 0), 0) / finalized.length) * 100) / 100
        : 0;
      res.json({
        ok: true,
        stats: {
          totalTeams,
          evaluatedTeams: finalized.length,
          pendingTeams: Math.max(0, totalTeams - finalized.length),
          draftCount: evaluations.filter(e => e.status === 'Draft').length,
          supersededCount: evaluations.filter(e => e.status === 'Superseded').length,
          averageScore: avgMarks
        },
        evaluations
      });
    } catch (err) {
      next(err);
    }
  });

  return router;
}

module.exports = { createEvaluationRouter };
