const crypto = require('crypto');
const express = require('express');
const { Team, TeamWorkspace, GitHubRepository, GitHubActivity } = require('../models');
const { requireAuth, requireTeamLeader, requireAdmin, requireMentor } = require('../middleware/auth');
const { normalizeTeamId, cleanString } = require('../middleware/validate');
const {
  isGitHubAppConfigured,
  getGitHubStatusMeta,
  getInstallationDetails,
  listInstallationRepositories,
  fetchRepositoryTelemetry,
  signStatePayload,
  verifyStatePayload,
  verifyWebhookSignature
} = require('../services/github.service');
const { recomputeOperationalProgress, emitMonitoringEvent } = require('../services/progress.service');
const { recordAudit } = require('../services/audit.service');
const { requireFeature } = require('../config/features');
const { ensureWorkspaceForTeam } = require('./workspace.routes');

function createGitHubRouter() {
  const router = express.Router();

  // Status check (safe metadata only — never exposes credentials/private key)
  router.get('/api/github/status', (_req, res) => {
    res.json({ ok: true, ...getGitHubStatusMeta() });
  });

  // Team Leader: Generate signed GitHub App installation URL
  router.get('/api/github/install-url', requireFeature('github'), requireTeamLeader, async (req, res, next) => {
    try {
      if (!isGitHubAppConfigured()) {
        return res.status(503).json({
          error: 'GitHub App integration is not configured yet. Administrator must set GITHUB_APP_ID, GITHUB_APP_SLUG, and GITHUB_PRIVATE_KEY.',
          code: 'GITHUB_NOT_CONFIGURED'
        });
      }
      const requestOrigin = cleanString(
        req.headers.origin || (req.get('host') ? `${req.protocol}://${req.get('host')}` : ''),
        200
      ).replace(/\/+$/, '');
      const state = signStatePayload({
        teamId: req.teamId,
        username: req.user.username,
        origin: requestOrigin,
        nonce: crypto.randomBytes(12).toString('hex'),
        exp: Date.now() + 15 * 60 * 1000
      });
      const slug = encodeURIComponent(String(process.env.GITHUB_APP_SLUG).trim());
      const installUrl = `https://github.com/apps/${slug}/installations/new?state=${encodeURIComponent(state)}`;
      res.json({ ok: true, installUrl, state });
    } catch (err) {
      next(err);
    }
  });

  // Shared handler for GitHub App Setup & Installation Callback (/api/github/setup and /api/github/callback)
  async function handleGitHubSetupCallback(req, res, next) {
    try {
      const setupAction = cleanString(req.query.setup_action, 40) || 'install';
      const stateStr = cleanString(req.query.state, 1024);

      if (!stateStr) {
        return res.status(400).json({ error: 'Missing GitHub installation state parameter' });
      }
      const state = verifyStatePayload(stateStr);
      if (!state || !state.teamId) {
        return res.status(403).json({ error: 'Invalid or expired GitHub installation state token' });
      }

      if (setupAction === 'request' && !req.query.installation_id) {
        const fallbackOrigin = (process.env.FRONTEND_ORIGIN || process.env.CORS_ORIGINS?.split(',')[0] || '').trim().replace(/\/+$/, '');
        const frontendOrigin = state.origin || fallbackOrigin;
        if (req.query.format === 'json' || (req.headers.accept && req.headers.accept.includes('application/json') && !req.headers.accept.includes('text/html'))) {
          return res.json({ ok: true, pendingApproval: true, teamId: state.teamId });
        }
        return res.redirect(302, `${frontendOrigin}/?github_install_pending=1`);
      }

      const installationId = parseInt(req.query.installation_id, 10);
      if (!installationId || Number.isNaN(installationId)) {
        return res.status(400).json({ error: 'Missing or invalid installation_id' });
      }
      if (!isGitHubAppConfigured()) {
        return res.status(503).json({ error: 'GitHub App credentials not configured on server' });
      }

      // Validate installation exists via GitHub App JWT + REST API
      const installation = await getInstallationDetails(installationId);
      const selectionToken = signStatePayload({
        teamId: state.teamId,
        installationId,
        accountLogin: installation.account?.login || '',
        accountType: installation.account?.type || '',
        exp: Date.now() + 30 * 60 * 1000
      });

      await recordAudit({
        action: 'GITHUB_INSTALL_CALLBACK',
        details: `Validated GitHub installation ${installationId} (${installation.account?.login || 'unknown'}) for ${state.teamId} [${setupAction}]`,
        actor: state.username || state.teamId,
        actorRole: 'team_leader',
        targetTeamId: state.teamId,
        ip: req.ip
      });

      if (req.query.format === 'json' || (req.headers.accept && req.headers.accept.includes('application/json') && !req.headers.accept.includes('text/html'))) {
        return res.json({ ok: true, teamId: state.teamId, installationId, selectionToken });
      }

      const fallbackOrigin = (process.env.FRONTEND_ORIGIN || process.env.CORS_ORIGINS?.split(',')[0] || '').trim().replace(/\/+$/, '');
      const frontendOrigin = state.origin || fallbackOrigin;
      const redirectUrl = `${frontendOrigin}/?github_install=${encodeURIComponent(selectionToken)}`;
      res.redirect(302, redirectUrl);
    } catch (err) {
      next(err);
    }
  }

  router.get('/api/github/setup', requireFeature('github'), handleGitHubSetupCallback);
  router.get('/api/github/callback', requireFeature('github'), handleGitHubSetupCallback);

  // Team Leader: List accessible repositories for a verified installation selection token (or existing installationId)
  router.get('/api/github/installation/repositories', requireFeature('github'), requireTeamLeader, async (req, res, next) => {
    try {
      const selectionToken = cleanString(req.query.selectionToken, 2048);
      let installationId = parseInt(req.query.installationId, 10);

      if (selectionToken) {
        const verified = verifyStatePayload(selectionToken);
        if (!verified || verified.teamId !== req.teamId) {
          return res.status(403).json({ error: 'Invalid or mismatched installation selection token' });
        }
        installationId = verified.installationId;
      } else if (installationId) {
        // Must already belong to this team's previous connection
        const owned = await GitHubRepository.findOne({ teamId: req.teamId, installationId }).lean();
        if (!owned) {
          return res.status(403).json({ error: 'Installation is not verified for your team. Re-run GitHub App installation.' });
        }
      }

      if (!installationId || Number.isNaN(installationId)) {
        return res.status(400).json({ error: 'Verified selectionToken or installationId required' });
      }

      const { repositories } = await listInstallationRepositories(installationId);
      const items = repositories.map(r => ({
        repoId: r.id,
        owner: r.owner?.login,
        name: r.name,
        fullName: r.full_name,
        htmlUrl: r.html_url,
        isPrivate: Boolean(r.private),
        defaultBranch: r.default_branch || 'main',
        description: r.description || '',
        language: r.language || ''
      }));
      res.json({ ok: true, installationId, repositories: items });
    } catch (err) {
      next(err);
    }
  });

  // Team Leader: Select and bind repository to team (enforces 1-repo-to-1-team unless admin explicitly authorized)
  router.post('/api/github/me/repository', requireFeature('github'), requireTeamLeader, async (req, res, next) => {
    try {
      if (!isGitHubAppConfigured()) {
        return res.status(503).json({ error: 'GitHub App is not configured on server' });
      }
      const selectionToken = cleanString(req.body?.selectionToken, 2048);
      const fullNameInput = cleanString(req.body?.fullName, 200);
      if (!selectionToken || !fullNameInput || !fullNameInput.includes('/')) {
        return res.status(400).json({ error: 'Verified selectionToken and repository fullName (owner/repo) are required' });
      }

      const verified = verifyStatePayload(selectionToken);
      if (!verified || verified.teamId !== req.teamId) {
        return res.status(403).json({ error: 'Invalid or expired installation selection token for your team' });
      }

      // Validate that this repo actually belongs to the verified installation
      const { repositories } = await listInstallationRepositories(verified.installationId);
      const matched = repositories.find(r => r.full_name.toLowerCase() === fullNameInput.toLowerCase());
      if (!matched) {
        return res.status(403).json({ error: 'Selected repository is not accessible under your verified GitHub installation' });
      }

      // Enforce repository uniqueness across teams unless explicitly authorized by Admin
      const conflict = await GitHubRepository.findOne({
        fullName: matched.full_name,
        active: true,
        teamId: { $ne: req.teamId }
      }).lean();

      if (conflict) {
        const selfExisting = await GitHubRepository.findOne({ teamId: req.teamId, fullName: matched.full_name, multiTeamAuthorized: true }).lean();
        if (!selfExisting) {
          return res.status(409).json({
            error: `Repository ${matched.full_name} is already linked to Team ${conflict.teamId}. Contact an Administrator for explicit shared-repository authorization.`,
            code: 'REPOSITORY_OWNERSHIP_CONFLICT'
          });
        }
      }

      const ws = await ensureWorkspaceForTeam(req.teamId);
      const telemetry = await fetchRepositoryTelemetry(verified.installationId, matched.owner.login, matched.name);

      // Deactivate previous active repo for this team if changing repos
      await GitHubRepository.updateMany({ teamId: req.teamId, active: true }, { $set: { active: false, syncStatus: 'Disconnected' } });

      const repoDoc = await GitHubRepository.create({
        teamId: req.teamId,
        workspaceRef: ws._id,
        installationId: verified.installationId,
        accountLogin: verified.accountLogin || matched.owner.login,
        accountType: verified.accountType || matched.owner.type || '',
        ...telemetry,
        lastSyncedAt: new Date(),
        syncStatus: 'Synced',
        connectedBy: req.user.username,
        connectedAt: new Date(),
        active: true
      });

      // Record initial sync activity entries from real commits (idempotent deliveryId)
      for (const c of (telemetry.recentCommits || []).slice(0, 5)) {
        const deliveryId = `sync:${repoDoc.repoId}:${c.sha}`;
        await GitHubActivity.updateOne(
          { deliveryId },
          {
            $setOnInsert: {
              deliveryId,
              teamId: req.teamId,
              repoFullName: repoDoc.fullName,
              repoRef: repoDoc._id,
              eventType: 'sync',
              action: 'commit_snapshot',
              actorLogin: c.authorName,
              branch: repoDoc.defaultBranch,
              commitSha: c.sha,
              commitCount: 1,
              summary: c.message || `Commit ${c.sha?.slice(0, 7)}`,
              occurredAt: c.committedAt || new Date()
            }
          },
          { upsert: true }
        );
      }

      ws.activityLog.unshift({
        type: 'github_connected',
        summary: `Connected GitHub repository ${repoDoc.fullName}`,
        actor: req.user.username,
        actorRole: req.user.role,
        createdAt: new Date()
      });
      if (ws.activityLog.length > 100) ws.activityLog.length = 100;
      await ws.save();

      await recomputeOperationalProgress(req.teamId);
      await emitMonitoringEvent('github_activity', { teamId: req.teamId, eventType: 'sync', repoFullName: repoDoc.fullName });
      await recordAudit({
        action: 'GITHUB_REPO_LINKED',
        details: `Team ${req.teamId} linked repository ${repoDoc.fullName} (installation ${verified.installationId})`,
        actor: req.user.username,
        actorRole: req.user.role,
        targetTeamId: req.teamId,
        ip: req.ip
      });

      res.status(201).json({ ok: true, repository: repoDoc });
    } catch (err) {
      next(err);
    }
  });

  // Team Leader: Get connected repository
  router.get('/api/github/me/repository', requireFeature('github'), requireTeamLeader, async (req, res, next) => {
    try {
      const repo = await GitHubRepository.findOne({ teamId: req.teamId, active: true }).lean();
      res.json({ ok: true, configured: isGitHubAppConfigured(), repository: repo || null });
    } catch (err) {
      next(err);
    }
  });

  // Team Leader: Sync repository telemetry from GitHub API
  router.post('/api/github/me/repository/sync', requireFeature('github'), requireTeamLeader, async (req, res, next) => {
    try {
      if (!isGitHubAppConfigured()) return res.status(503).json({ error: 'GitHub App not configured' });
      const repo = await GitHubRepository.findOne({ teamId: req.teamId, active: true });
      if (!repo) return res.status(404).json({ error: 'No active GitHub repository linked for your team' });

      try {
        const telemetry = await fetchRepositoryTelemetry(repo.installationId, repo.owner, repo.name);
        Object.assign(repo, telemetry, { lastSyncedAt: new Date(), syncStatus: 'Synced', lastSyncError: '' });
        await repo.save();

        for (const c of (telemetry.recentCommits || []).slice(0, 5)) {
          const deliveryId = `sync:${repo.repoId}:${c.sha}`;
          await GitHubActivity.updateOne(
            { deliveryId },
            {
              $setOnInsert: {
                deliveryId,
                teamId: req.teamId,
                repoFullName: repo.fullName,
                repoRef: repo._id,
                eventType: 'sync',
                action: 'commit_snapshot',
                actorLogin: c.authorName,
                branch: repo.defaultBranch,
                commitSha: c.sha,
                commitCount: 1,
                summary: c.message || `Commit ${c.sha?.slice(0, 7)}`,
                occurredAt: c.committedAt || new Date()
              }
            },
            { upsert: true }
          );
        }
        await recomputeOperationalProgress(req.teamId);
        await emitMonitoringEvent('github_activity', { teamId: req.teamId, eventType: 'sync', repoFullName: repo.fullName });
        res.json({ ok: true, repository: repo });
      } catch (syncErr) {
        repo.syncStatus = 'Error';
        repo.lastSyncError = syncErr.message;
        await repo.save();
        return res.status(502).json({ error: `GitHub sync failed: ${syncErr.message}` });
      }
    } catch (err) {
      next(err);
    }
  });

  // Team Leader: Disconnect repository
  router.delete('/api/github/me/repository', requireFeature('github'), requireTeamLeader, async (req, res, next) => {
    try {
      const repo = await GitHubRepository.findOneAndUpdate(
        { teamId: req.teamId, active: true },
        { $set: { active: false, syncStatus: 'Disconnected' } },
        { new: true }
      );
      if (!repo) return res.status(404).json({ error: 'No active GitHub repository to disconnect' });

      await recomputeOperationalProgress(req.teamId);
      await recordAudit({
        action: 'GITHUB_REPO_DISCONNECTED',
        details: `Team ${req.teamId} disconnected ${repo.fullName}`,
        actor: req.user.username,
        actorRole: req.user.role,
        targetTeamId: req.teamId,
        ip: req.ip
      });
      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  // Team Leader: Get GitHub activity feed
  router.get('/api/github/me/activity', requireFeature('github'), requireTeamLeader, async (req, res, next) => {
    try {
      const activities = await GitHubActivity.find({ teamId: req.teamId })
        .sort({ occurredAt: -1 })
        .limit(50)
        .lean();
      res.json({ ok: true, activities });
    } catch (err) {
      next(err);
    }
  });

  // ==========================================================================
  // GITHUB WEBHOOK RECEIVER (HMAC-SHA256 VERIFIED + DUPLICATE-SAFE)
  // ==========================================================================
  router.post('/api/github/webhook', requireFeature('github'), async (req, res, next) => {
    try {
      const sig = req.headers['x-hub-signature-256'];
      const deliveryId = cleanString(req.headers['x-github-delivery'], 128);
      const eventType = cleanString(req.headers['x-github-event'], 60);

      if (!process.env.GITHUB_WEBHOOK_SECRET) {
        return res.status(503).json({ error: 'Webhook secret not configured on server' });
      }
      if (!verifyWebhookSignature(req.rawBody, sig)) {
        await recordAudit({
          action: 'GITHUB_WEBHOOK_INVALID_SIG',
          details: `Rejected webhook (${eventType || 'unknown'}) due to invalid HMAC signature`,
          actor: 'github-webhook',
          actorRole: 'webhook',
          ip: req.ip
        });
        return res.status(401).json({ error: 'Invalid webhook signature' });
      }
      if (!deliveryId || !eventType) {
        return res.status(400).json({ error: 'Missing X-GitHub-Delivery or X-GitHub-Event header' });
      }

      // Duplicate delivery prevention
      const existingDelivery = await GitHubActivity.findOne({ deliveryId }).select('_id').lean();
      if (existingDelivery) {
        return res.json({ ok: true, deduplicated: true });
      }

      const payload = req.body || {};
      const supportedEvents = new Set(['push', 'pull_request', 'create', 'delete', 'installation']);
      if (!supportedEvents.has(eventType)) {
        return res.json({ ok: true, ignored: true, eventType });
      }

      if (eventType === 'installation') {
        const instId = payload.installation?.id;
        if (instId && (payload.action === 'deleted' || payload.action === 'suspend')) {
          await GitHubRepository.updateMany(
            { installationId: instId, active: true },
            { $set: { active: false, syncStatus: 'Disconnected', lastSyncError: `Installation ${payload.action}` } }
          );
        }
        return res.json({ ok: true, eventType, action: payload.action });
      }

      const repoFullName = payload.repository?.full_name;
      const repoId = payload.repository?.id;
      if (!repoFullName && !repoId) {
        return res.json({ ok: true, ignored: true, reason: 'No repository in payload' });
      }

      const linkedRepos = await GitHubRepository.find({
        active: true,
        $or: [
          ...(repoFullName ? [{ fullName: repoFullName }] : []),
          ...(repoId ? [{ repoId }] : [])
        ]
      });

      if (linkedRepos.length === 0) {
        return res.json({ ok: true, ignored: true, reason: 'Repository not mapped to any active team' });
      }

      const actorLogin = payload.sender?.login || payload.pusher?.name || 'github';
      let branch = '';
      let commitSha = '';
      let commitCount = 0;
      let prNumber;
      let prTitle;
      let prState;
      let action = payload.action || '';
      let summary = '';

      if (eventType === 'push') {
        branch = String(payload.ref || '').replace(/^refs\/heads\//, '');
        const commits = Array.isArray(payload.commits) ? payload.commits : [];
        commitCount = commits.length;
        const head = payload.head_commit || commits[commits.length - 1];
        commitSha = head?.id || payload.after || '';
        const headMsg = (head?.message || '').split('\n')[0];
        summary = `Push to ${branch || 'branch'} (${commitCount} commit${commitCount === 1 ? '' : 's'}): ${headMsg}`.slice(0, 500);
      } else if (eventType === 'pull_request') {
        const pr = payload.pull_request || {};
        prNumber = payload.number || pr.number;
        prTitle = cleanString(pr.title, 200);
        prState = pr.merged ? 'merged' : pr.state;
        branch = pr.head?.ref || '';
        summary = `PR #${prNumber} ${action}${pr.merged ? ' (merged)' : ''}: ${prTitle}`.slice(0, 500);
      } else if (eventType === 'create' || eventType === 'delete') {
        const refType = payload.ref_type || 'branch';
        branch = payload.ref || '';
        action = `${eventType}_${refType}`;
        summary = `${eventType === 'create' ? 'Created' : 'Deleted'} ${refType} "${branch}"`;
      }

      let processedTeams = 0;
      for (const repo of linkedRepos) {
        const perTeamDeliveryId = linkedRepos.length === 1 ? deliveryId : `${deliveryId}:${repo.teamId}`;
        try {
          await GitHubActivity.create({
            deliveryId: perTeamDeliveryId,
            teamId: repo.teamId,
            repoFullName: repo.fullName,
            repoRef: repo._id,
            eventType,
            action,
            actorLogin,
            branch,
            commitSha,
            commitCount,
            prNumber,
            prTitle,
            prState,
            summary,
            occurredAt: new Date()
          });
        } catch (dupErr) {
          if (dupErr.code === 11000) continue;
          throw dupErr;
        }

        if (eventType === 'push' && commitSha) {
          const head = payload.head_commit;
          repo.latestCommit = {
            sha: commitSha,
            message: (head?.message || summary).split('\n')[0].slice(0, 200),
            authorName: head?.author?.name || actorLogin,
            authorEmail: head?.author?.email || '',
            committedAt: head?.timestamp ? new Date(head.timestamp) : new Date(),
            url: head?.url || repo.htmlUrl
          };
          if (repo.latestCommit.message) {
            repo.recentCommits = [
              {
                sha: commitSha,
                message: repo.latestCommit.message,
                authorName: repo.latestCommit.authorName,
                committedAt: repo.latestCommit.committedAt,
                url: repo.latestCommit.url
              },
              ...(repo.recentCommits || []).filter(c => c.sha !== commitSha)
            ].slice(0, 15);
          }
          if (actorLogin && actorLogin !== 'github') {
            const existingContrib = (repo.contributors || []).find(c => c.login?.toLowerCase() === actorLogin.toLowerCase());
            if (existingContrib) {
              existingContrib.contributions = (existingContrib.contributions || 0) + Math.max(1, commitCount);
            } else {
              repo.contributors = [
                ...(repo.contributors || []),
                { login: actorLogin, avatarUrl: payload.sender?.avatar_url || '', contributions: Math.max(1, commitCount) }
              ].slice(0, 30);
            }
          }
        } else if (eventType === 'create' && payload.ref_type === 'branch') {
          repo.branchesCount = (repo.branchesCount || 1) + 1;
        } else if (eventType === 'delete' && payload.ref_type === 'branch') {
          repo.branchesCount = Math.max(1, (repo.branchesCount || 1) - 1);
        } else if (eventType === 'pull_request') {
          if (action === 'opened' || action === 'reopened') {
            repo.pullRequestsSummary.open = (repo.pullRequestsSummary?.open || 0) + 1;
          } else if (action === 'closed') {
            repo.pullRequestsSummary.open = Math.max(0, (repo.pullRequestsSummary?.open || 0) - 1);
            if (payload.pull_request?.merged) {
              repo.pullRequestsSummary.merged = (repo.pullRequestsSummary?.merged || 0) + 1;
            } else {
              repo.pullRequestsSummary.closed = (repo.pullRequestsSummary?.closed || 0) + 1;
            }
          }
        }
        repo.lastSyncedAt = new Date();
        repo.syncStatus = 'Synced';
        await repo.save();

        await TeamWorkspace.updateOne(
          { teamId: repo.teamId },
          {
            $push: {
              activityLog: {
                $each: [{ type: `github_${eventType}`, summary, actor: actorLogin, actorRole: 'github', createdAt: new Date() }],
                $position: 0,
                $slice: 100
              }
            }
          }
        );

        await recomputeOperationalProgress(repo.teamId);
        await emitMonitoringEvent('github_activity', {
          teamId: repo.teamId,
          eventType,
          summary,
          actorLogin,
          branch,
          repoFullName: repo.fullName
        });
        processedTeams++;
      }

      res.json({ ok: true, processedTeams, eventType });
    } catch (err) {
      next(err);
    }
  });

  // ==========================================================================
  // MENTOR & ADMIN GITHUB DASHBOARDS & ADMIN CONTROLS
  // ==========================================================================
  router.get('/api/mentor/github/activity', requireFeature('github'), requireMentor, async (req, res, next) => {
    try {
      const myTeams = await Team.find({ facultyMentor: req.user.displayName }).select('teamId leaderName').lean();
      const teamIds = myTeams.map(t => t.teamId);
      const [repos, activities] = await Promise.all([
        GitHubRepository.find({ teamId: { $in: teamIds }, active: true }).lean(),
        GitHubActivity.find({ teamId: { $in: teamIds } }).sort({ occurredAt: -1 }).limit(100).lean()
      ]);
      res.json({ ok: true, repositories: repos, activities });
    } catch (err) {
      next(err);
    }
  });

  router.get('/api/admin/github/overview', requireFeature('github'), requireAdmin, async (req, res, next) => {
    try {
      const [repos, activities, totalTeams] = await Promise.all([
        GitHubRepository.find({ active: true }).sort({ updatedAt: -1 }).lean(),
        GitHubActivity.find().sort({ occurredAt: -1 }).limit(150).lean(),
        Team.countDocuments()
      ]);
      res.json({
        ok: true,
        stats: {
          totalTeams,
          connectedTeams: repos.length,
          unconnectedTeams: Math.max(0, totalTeams - repos.length),
          totalEvents: await GitHubActivity.countDocuments()
        },
        repositories: repos,
        activities
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/api/admin/github/authorize-shared', requireFeature('github'), requireAdmin, async (req, res, next) => {
    try {
      const teamId = normalizeTeamId(req.body?.teamId);
      const fullName = cleanString(req.body?.fullName, 200);
      const installationId = parseInt(req.body?.installationId, 10) || 0;
      if (!teamId || !fullName) return res.status(400).json({ error: 'teamId and fullName required' });

      const ws = await ensureWorkspaceForTeam(teamId);
      if (!ws) return res.status(404).json({ error: 'Team not found' });

      const [owner, name] = fullName.split('/');
      const doc = await GitHubRepository.findOneAndUpdate(
        { teamId, active: true },
        {
          $set: {
            teamId,
            workspaceRef: ws._id,
            installationId,
            repoId: 0,
            owner: owner || '',
            name: name || fullName,
            fullName,
            htmlUrl: `https://github.com/${fullName}`,
            multiTeamAuthorized: true,
            authorizedBy: req.user.username,
            connectedBy: req.user.username,
            syncStatus: installationId ? 'Pending' : 'Pending',
            active: true
          }
        },
        { upsert: true, new: true }
      );

      await recordAudit({
        action: 'ADMIN_GITHUB_SHARED_AUTH',
        details: `Admin authorized shared repo ${fullName} for team ${teamId}`,
        actor: req.user.username,
        actorRole: req.user.role,
        targetTeamId: teamId,
        ip: req.ip
      });
      res.json({ ok: true, repository: doc });
    } catch (err) {
      next(err);
    }
  });

  router.delete('/api/admin/github/repositories/:teamId', requireFeature('github'), requireAdmin, async (req, res, next) => {
    try {
      const teamId = normalizeTeamId(req.params.teamId);
      await GitHubRepository.updateMany({ teamId, active: true }, { $set: { active: false, syncStatus: 'Disconnected' } });
      await recomputeOperationalProgress(teamId);
      await recordAudit({
        action: 'ADMIN_GITHUB_DISCONNECT',
        details: `Admin disconnected GitHub repository for ${teamId}`,
        actor: req.user.username,
        actorRole: req.user.role,
        targetTeamId: teamId,
        ip: req.ip
      });
      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  return router;
}

module.exports = { createGitHubRouter };
