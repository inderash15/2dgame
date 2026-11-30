const crypto = require('crypto');
const express = require('express');
const { Team, GitHubRepository, ProjectSubmission } = require('../models');
const { requireAuth, requireTeamLeader, requireMentor, requireAdmin, authorizeTeamAccess } = require('../middleware/auth');
const { normalizeTeamId, cleanString, isSafeHttpUrl, validateEnum } = require('../middleware/validate');
const { uploadMemory, sanitizeFilename, validateUploadedFile } = require('../middleware/upload');
const { putObject, getObjectBuffer, buildStorageKey } = require('../services/storage.service');
const { recomputeOperationalProgress, emitMonitoringEvent } = require('../services/progress.service');
const { recordAudit } = require('../services/audit.service');
const { requireFeature } = require('../config/features');
const { ensureWorkspaceForTeam } = require('./workspace.routes');

const submissionUpload = uploadMemory.fields([
  { name: 'zipFile', maxCount: 1 },
  { name: 'pdfDoc', maxCount: 1 },
  { name: 'screenshots', maxCount: 5 }
]);

function createSubmissionRouter() {
  const router = express.Router();

  // Team Leader: Create a Draft or Submit a new Project Submission version (never overwrites submitted versions!)
  router.post('/api/submissions', requireFeature('submissions'), requireTeamLeader, submissionUpload, async (req, res, next) => {
    try {
      const ws = await ensureWorkspaceForTeam(req.teamId);
      if (!ws) return res.status(404).json({ error: 'Workspace not found' });

      const projectTitle = cleanString(req.body?.projectTitle || ws.projectTitle, 200);
      const projectDescription = cleanString(req.body?.projectDescription || ws.projectDescription, 5000);
      const playableDemoUrl = cleanString(req.body?.playableDemoUrl, 500);
      const submitNow = req.body?.submitNow === 'true' || req.body?.submitNow === true;

      if (!projectTitle || !projectDescription) {
        return res.status(400).json({ error: 'Project title and description are required' });
      }
      if (playableDemoUrl && !isSafeHttpUrl(playableDemoUrl)) {
        return res.status(400).json({ error: 'Playable demo URL must use http:// or https://' });
      }

      const files = req.files || {};
      const zipRaw = files.zipFile?.[0] || null;
      const pdfRaw = files.pdfDoc?.[0] || null;
      const shotsRaw = Array.isArray(files.screenshots) ? files.screenshots : [];

      if (zipRaw) {
        const zCheck = validateUploadedFile(zipRaw, 'zip');
        if (!zCheck.ok) return res.status(400).json({ error: zCheck.error });
      }
      if (pdfRaw) {
        const pCheck = validateUploadedFile(pdfRaw, 'pdf');
        if (!pCheck.ok) return res.status(400).json({ error: pCheck.error });
      }
      for (const s of shotsRaw) {
        const sCheck = validateUploadedFile(s, 'screenshot');
        if (!sCheck.ok) return res.status(400).json({ error: sCheck.error });
      }

      const latest = await ProjectSubmission.findOne({ teamId: req.teamId }).sort({ version: -1 });
      // Determine if updating an existing Draft or creating a brand-new immutable version
      const canUpdateDraft = latest && latest.status === 'Draft' && req.body?.createNewVersion !== 'true' && req.body?.createNewVersion !== true;
      const targetVersion = canUpdateDraft ? latest.version : ((latest?.version || 0) + 1);

      const storeArtifact = async (file, kind, scope) => {
        const check = validateUploadedFile(file, kind);
        const fileId = crypto.randomUUID();
        const storedKey = buildStorageKey({ teamId: req.teamId, scope: `${scope}_v${targetVersion}`, fileId, ext: check.ext });
        const stored = await putObject({ key: storedKey, buffer: file.buffer, contentType: check.normalizedMime });
        return {
          fileId,
          originalName: sanitizeFilename(file.originalname),
          storedKey,
          mimeType: check.normalizedMime,
          sizeBytes: stored.sizeBytes,
          sha256: stored.sha256
        };
      };

      const zipFile = zipRaw ? await storeArtifact(zipRaw, 'zip', 'submission_zip') : (canUpdateDraft ? latest.zipFile : undefined);
      const pdfDoc = pdfRaw ? await storeArtifact(pdfRaw, 'pdf', 'submission_pdf') : (canUpdateDraft ? latest.pdfDoc : undefined);
      const newScreenshots = [];
      for (const s of shotsRaw) newScreenshots.push(await storeArtifact(s, 'screenshot', 'submission_shot'));
      const screenshots = newScreenshots.length > 0 ? newScreenshots : (canUpdateDraft ? latest.screenshots : []);

      const linkedRepos = await GitHubRepository.find({ teamId: req.teamId, isActive: true }).lean();
      const targetGameId = cleanString(req.body?.gameId || ws.selectedGameId, 30).toUpperCase();
      const linkedRepo = linkedRepos.find(r => r.gameId === targetGameId) || linkedRepos[0] || null;
      const githubRepoFullName = linkedRepo?.fullName || cleanString(req.body?.githubRepoFullName, 200);
      const githubRepoUrl = linkedRepo?.htmlUrl || cleanString(req.body?.githubRepoUrl, 500);
      if (githubRepoUrl && !isSafeHttpUrl(githubRepoUrl)) {
        return res.status(400).json({ error: 'Invalid GitHub repository URL' });
      }

      if (submitNow && !zipFile && !playableDemoUrl && !githubRepoUrl) {
        return res.status(400).json({ error: 'To submit, provide at least a Project ZIP, Playable Demo URL, or connected GitHub Repository' });
      }

      let submission;
      if (canUpdateDraft) {
        latest.projectTitle = projectTitle;
        latest.projectDescription = projectDescription;
        latest.githubRepoFullName = githubRepoFullName;
        latest.githubRepoUrl = githubRepoUrl;
        latest.commitShaSnapshot = linkedRepo?.latestCommit?.sha || latest.commitShaSnapshot || '';
        latest.playableDemoUrl = playableDemoUrl;
        latest.zipFile = zipFile;
        latest.pdfDoc = pdfDoc;
        latest.screenshots = screenshots;
        if (submitNow) {
          latest.status = 'Submitted';
          latest.submittedAt = new Date();
          latest.submittedBy = req.user.username;
        }
        submission = await latest.save();
      } else {
        await ProjectSubmission.updateMany({ teamId: req.teamId, isLatest: true }, { $set: { isLatest: false } });
        submission = await ProjectSubmission.create({
          teamId: req.teamId,
          workspaceRef: ws._id,
          version: targetVersion,
          projectTitle,
          projectDescription,
          githubRepoFullName,
          githubRepoUrl,
          commitShaSnapshot: linkedRepo?.latestCommit?.sha || '',
          playableDemoUrl,
          zipFile,
          pdfDoc,
          screenshots,
          status: submitNow ? 'Submitted' : 'Draft',
          submittedAt: submitNow ? new Date() : undefined,
          submittedBy: submitNow ? req.user.username : undefined,
          isLatest: true
        });
      }

      ws.activityLog.unshift({
        type: submitNow ? 'project_submitted' : 'submission_draft_saved',
        summary: `${submitNow ? 'Submitted' : 'Saved Draft'} Project v${submission.version}: ${submission.projectTitle}`,
        actor: req.user.username,
        actorRole: req.user.role,
        createdAt: new Date()
      });
      if (ws.activityLog.length > 100) ws.activityLog.length = 100;
      await ws.save();

      await recomputeOperationalProgress(req.teamId);
      await emitMonitoringEvent('submission_updated', {
        teamId: req.teamId,
        submissionId: submission._id,
        version: submission.version,
        status: submission.status
      });
      await recordAudit({
        action: submitNow ? 'SUBMISSION_SUBMITTED' : 'SUBMISSION_DRAFT',
        details: `Team ${req.teamId} ${submitNow ? 'submitted' : 'saved draft'} v${submission.version}`,
        actor: req.user.username,
        actorRole: req.user.role,
        targetTeamId: req.teamId,
        ip: req.ip
      });

      res.status(201).json({ ok: true, submission });
    } catch (err) {
      next(err);
    }
  });

  // Team Leader: Finalize an existing Draft -> Submitted
  router.post('/api/submissions/:id/submit', requireFeature('submissions'), requireTeamLeader, async (req, res, next) => {
    try {
      const submission = await ProjectSubmission.findOne({ _id: req.params.id, teamId: req.teamId });
      if (!submission) return res.status(404).json({ error: 'Submission not found' });
      if (submission.status !== 'Draft') {
        return res.status(409).json({ error: `Submission v${submission.version} is already ${submission.status} and cannot be overwritten. Create a new version instead.` });
      }
      if (!submission.zipFile && !submission.playableDemoUrl && !submission.githubRepoUrl) {
        return res.status(400).json({ error: 'Cannot submit without a ZIP archive, playable demo URL, or GitHub repository' });
      }
      submission.status = 'Submitted';
      submission.submittedAt = new Date();
      submission.submittedBy = req.user.username;
      await submission.save();

      await recomputeOperationalProgress(req.teamId);
      await emitMonitoringEvent('submission_updated', {
        teamId: req.teamId,
        submissionId: submission._id,
        version: submission.version,
        status: submission.status
      });
      await recordAudit({
        action: 'SUBMISSION_SUBMITTED',
        details: `Team ${req.teamId} submitted v${submission.version}`,
        actor: req.user.username,
        actorRole: req.user.role,
        targetTeamId: req.teamId,
        ip: req.ip
      });
      res.json({ ok: true, submission });
    } catch (err) {
      next(err);
    }
  });

  // Team Leader: View own submission history
  router.get('/api/submissions/me', requireFeature('submissions'), requireTeamLeader, async (req, res, next) => {
    try {
      const submissions = await ProjectSubmission.find({ teamId: req.teamId }).sort({ version: -1 }).lean();
      res.json({ ok: true, submissions });
    } catch (err) {
      next(err);
    }
  });

  // Secure Authorized Artifact Download (zip / pdf / screenshot)
  router.get('/api/submissions/:id/files/:kind/:fileId', requireFeature('submissions'), requireAuth, async (req, res, next) => {
    try {
      const submission = await ProjectSubmission.findById(req.params.id).lean();
      if (!submission) return res.status(404).json({ error: 'Submission not found' });

      const authz = await authorizeTeamAccess(req.user, submission.teamId);
      if (!authz.ok) return res.status(authz.status).json({ error: authz.error });

      let artifact = null;
      if (req.params.kind === 'zip' && submission.zipFile?.fileId === req.params.fileId) artifact = submission.zipFile;
      else if (req.params.kind === 'pdf' && submission.pdfDoc?.fileId === req.params.fileId) artifact = submission.pdfDoc;
      else if (req.params.kind === 'screenshot') {
        artifact = (submission.screenshots || []).find(s => s.fileId === req.params.fileId) || null;
      }
      if (!artifact) return res.status(404).json({ error: 'Requested submission file not found' });

      const buf = await getObjectBuffer(artifact.storedKey);
      res.setHeader('Content-Type', artifact.mimeType || 'application/octet-stream');
      res.setHeader('Content-Disposition', `attachment; filename="${sanitizeFilename(artifact.originalName)}"`);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.send(buf);
    } catch (err) {
      next(err);
    }
  });

  // ==========================================================================
  // FACULTY MENTOR & ADMIN SUBMISSION REVIEW WORKFLOW
  // ==========================================================================
  router.get('/api/mentor/submissions', requireFeature('submissions'), requireMentor, async (req, res, next) => {
    try {
      const myTeams = await Team.find({ facultyMentor: req.user.displayName }).select('teamId leaderName department').lean();
      const teamIds = myTeams.map(t => t.teamId);
      const filter = { teamId: { $in: teamIds } };
      if (req.query.teamId) {
        const tid = normalizeTeamId(req.query.teamId);
        if (!teamIds.includes(tid)) return res.status(403).json({ error: 'Forbidden: Team is not assigned to you' });
        filter.teamId = tid;
      }
      if (req.query.status) filter.status = cleanString(req.query.status, 40);

      const submissions = await ProjectSubmission.find(filter).sort({ submittedAt: -1, createdAt: -1 }).lean();
      res.json({ ok: true, teams: myTeams, submissions });
    } catch (err) {
      next(err);
    }
  });

  async function handleReview(req, res, { isAdmin }) {
    const submission = await ProjectSubmission.findById(req.params.id);
    if (!submission) return res.status(404).json({ error: 'Submission not found' });

    if (!isAdmin) {
      const team = await Team.findOne({ teamId: submission.teamId }).select('facultyMentor').lean();
      if (!team || team.facultyMentor !== req.user.displayName) {
        return res.status(403).json({ error: 'Forbidden: You can only review submissions for your assigned teams' });
      }
    }

    if (submission.status === 'Draft') {
      return res.status(400).json({ error: 'Cannot review a Draft submission before the team submits it' });
    }

    const nextStatus = validateEnum(req.body?.status, ['Under Review', 'Revision Required', 'Approved', 'Rejected']);
    if (!nextStatus) {
      return res.status(400).json({ error: 'Invalid review status (expected Under Review, Revision Required, Approved, or Rejected)' });
    }
    const feedback = cleanString(req.body?.feedback, 4000);
    if (['Revision Required', 'Rejected'].includes(nextStatus) && !feedback) {
      return res.status(400).json({ error: 'Feedback is required when requesting revisions or rejecting a submission' });
    }

    submission.status = nextStatus;
    submission.facultyReviewer = req.user.displayName || req.user.username;
    submission.facultyFeedback = feedback;
    submission.reviewedAt = new Date();
    submission.reviewHistory.unshift({
      status: nextStatus,
      feedback,
      reviewer: req.user.displayName || req.user.username,
      reviewerRole: req.user.role,
      reviewedAt: new Date()
    });
    await submission.save();

    await recomputeOperationalProgress(submission.teamId);
    await emitMonitoringEvent('submission_updated', {
      teamId: submission.teamId,
      submissionId: submission._id,
      version: submission.version,
      status: submission.status,
      facultyFeedback: feedback
    });
    await recordAudit({
      action: 'SUBMISSION_REVIEWED',
      details: `${req.user.username} marked ${submission.teamId} v${submission.version} as ${nextStatus}`,
      actor: req.user.username,
      actorRole: req.user.role,
      targetTeamId: submission.teamId,
      ip: req.ip
    });
    res.json({ ok: true, submission });
  }

  router.patch('/api/mentor/submissions/:id/review', requireFeature('submissions'), requireMentor, async (req, res, next) => {
    try { await handleReview(req, res, { isAdmin: false }); } catch (err) { next(err); }
  });

  router.get('/api/admin/submissions', requireFeature('submissions'), requireAdmin, async (req, res, next) => {
    try {
      const filter = {};
      if (req.query.status) filter.status = cleanString(req.query.status, 40);
      if (req.query.teamId) filter.teamId = normalizeTeamId(req.query.teamId);
      const submissions = await ProjectSubmission.find(filter).sort({ submittedAt: -1, createdAt: -1 }).limit(500).lean();
      res.json({ ok: true, total: submissions.length, submissions });
    } catch (err) {
      next(err);
    }
  });

  router.patch('/api/admin/submissions/:id/review', requireFeature('submissions'), requireAdmin, async (req, res, next) => {
    try { await handleReview(req, res, { isAdmin: true }); } catch (err) { next(err); }
  });

  return router;
}

module.exports = { createSubmissionRouter };
