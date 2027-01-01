const crypto = require('crypto');
const mongoose = require('mongoose');
const express = require('express');
const { Team, TeamLeaderAccount, Allocation, Game, TeamWorkspace, GitHubRepository, GitHubActivity, GitHubCommit, GitHubSyncLog, StudentGitHubIdentity } = require('../models');
const { requireTeamLeader, requireAdmin, requireMentor, getSessionUser } = require('../middleware/auth');
const { normalizeTeamId, cleanString } = require('../middleware/validate');
const {
  isGitHubAppConfigured,
  getGitHubStatusMeta,
  getInstallationDetails,
  listAppInstallations,
  listInstallationRepositories,
  fetchRepositoryTelemetry,
  signStatePayload,
  verifyStatePayload,
  verifyWebhookSignature
} = require('../services/github.service');
const {
  syncRepositoryCommits,
  syncAllActiveRepositories,
  recordCommitsFromWebhook,
  getAdminAnalytics
} = require('../services/github-analytics.service');
const { recomputeOperationalProgress, emitMonitoringEvent } = require('../services/progress.service');
const { clearAnalyticsCache } = require('../services/analytics.service');
const { recordAudit } = require('../services/audit.service');
const { requireFeature } = require('../config/features');
const { ensureWorkspaceForTeam, getAllocatedGamesForTeam } = require('./workspace.routes');

function buildOccurredAtFilter(query = {}) {
  const period = cleanString(query.period, 20).toLowerCase();
  const fromRaw = cleanString(query.from, 40);
  const toRaw = cleanString(query.to, 40);
  const range = {};

  if (period === '7d' || period === '30d' || period === '90d') {
    const days = parseInt(period, 10);
    range.$gte = new Date(Date.now() - days * 86400 * 1000);
  }
  if (fromRaw) {
    const fromDate = new Date(fromRaw);
    if (!Number.isNaN(fromDate.getTime())) range.$gte = fromDate;
  }
  if (toRaw) {
    const toDate = new Date(toRaw);
    if (!Number.isNaN(toDate.getTime())) range.$lte = toDate;
  }
  return Object.keys(range).length > 0 ? range : null;
}

function findTeamRepoQuery(teamId, paramId) {
  const clean = cleanString(paramId, 128);
  const or = [];
  if (mongoose.Types.ObjectId.isValid(clean)) {
    or.push({ _id: clean });
  }
  const num = Number(clean);
  if (Number.isInteger(num) && num > 0) {
    or.push({ repositoryId: num }, { repoId: num });
  }
  if (or.length === 0) return null;
  return { teamId, isActive: true, $or: or };
}

function normalizeInstallationEntry(entry = {}) {
  const installationId = Number(entry.installationId || entry.id || 0);
  if (!installationId || Number.isNaN(installationId)) return null;
  const linkedAt = entry.linkedAt ? new Date(entry.linkedAt) : (entry.connectedAt ? new Date(entry.connectedAt) : new Date());
  const connectedAt = entry.connectedAt ? new Date(entry.connectedAt) : linkedAt;
  const updatedAt = entry.updatedAt ? new Date(entry.updatedAt) : new Date();
  return {
    installationId,
    accountLogin: String(entry.accountLogin || entry.account?.login || '').trim(),
    accountId: Number(entry.accountId || entry.account?.id || 0),
    accountType: String(entry.accountType || entry.account?.type || '').trim(),
    avatarUrl: String(entry.avatarUrl || entry.account?.avatar_url || '').trim(),
    connectedBy: entry.connectedBy || null,
    addedBy: String(entry.addedBy || '').trim(),
    connectedAt,
    linkedAt,
    updatedAt
  };
}

function toSafeInstallationMeta(entry = {}) {
  const norm = normalizeInstallationEntry(entry);
  if (!norm) return null;
  return {
    installationId: norm.installationId,
    accountLogin: norm.accountLogin,
    accountId: norm.accountId,
    accountType: norm.accountType,
    avatarUrl: norm.avatarUrl,
    connectedBy: norm.connectedBy,
    addedBy: norm.addedBy,
    connectedAt: norm.connectedAt,
    linkedAt: norm.linkedAt,
    updatedAt: norm.updatedAt
  };
}

function getWorkspaceInstallations(ws) {
  const list = [];
  const seen = new Set();
  for (const raw of (ws?.githubInstallations || [])) {
    const item = normalizeInstallationEntry(raw);
    if (item && !seen.has(item.installationId)) {
      seen.add(item.installationId);
      list.push(item);
    }
  }
  const legacyId = Number(ws?.githubInstallation?.installationId || 0);
  const disconnectedSet = new Set((ws?.disconnectedInstallations || []).map(Number));
  if (list.length === 0 && legacyId > 0 && !disconnectedSet.has(legacyId)) {
    const legacy = normalizeInstallationEntry(ws.githubInstallation);
    if (legacy) list.push(legacy);
  }
  return list;
}

function upsertWorkspaceInstallation(ws, entry) {
  const item = normalizeInstallationEntry(entry);
  if (!item || !ws) return null;
  const existing = getWorkspaceInstallations(ws);
  const idx = existing.findIndex(x => x.installationId === item.installationId);
  const now = new Date();
  if (idx >= 0) {
    existing[idx] = {
      ...existing[idx],
      ...item,
      connectedBy: item.connectedBy || existing[idx].connectedBy || null,
      addedBy: item.addedBy || existing[idx].addedBy || '',
      connectedAt: existing[idx].connectedAt || item.connectedAt || now,
      updatedAt: now
    };
  } else {
    existing.push({ ...item, connectedAt: item.connectedAt || now, updatedAt: now });
  }
  ws.githubInstallations = existing;
  ws.disconnectedInstallations = (ws.disconnectedInstallations || [])
    .map(Number)
    .filter(id => id && id !== item.installationId);
  ws.githubInstallation = {
    installationId: item.installationId,
    accountLogin: item.accountLogin,
    accountType: item.accountType,
    linkedAt: item.linkedAt || now
  };
  return existing[idx >= 0 ? idx : existing.length - 1];
}

function removeWorkspaceInstallation(ws, installationId) {
  const targetId = Number(installationId || 0);
  const existing = getWorkspaceInstallations(ws);
  const remaining = existing.filter(x => x.installationId !== targetId);
  const removed = remaining.length !== existing.length;
  ws.githubInstallations = remaining;
  if (removed && targetId > 0) {
    const discSet = new Set((ws.disconnectedInstallations || []).map(Number).filter(Boolean));
    discSet.add(targetId);
    ws.disconnectedInstallations = [...discSet];
  }
  const primary = remaining[remaining.length - 1] || null;
  ws.githubInstallation = primary
    ? {
        installationId: primary.installationId,
        accountLogin: primary.accountLogin,
        accountType: primary.accountType,
        linkedAt: primary.linkedAt
      }
    : { installationId: 0, accountLogin: '', accountType: '', linkedAt: null };
  return { removed, remaining };
}

async function resolveInstallationsForTeam(teamId, selectionToken = '', explicitInstallationId = 0) {
  const ws = await ensureWorkspaceForTeam(teamId);
  const disconnectedSet = new Set((ws?.disconnectedInstallations || []).map(Number));
  const list = [];
  const seen = new Set();
  const pushInst = (entry) => {
    const item = normalizeInstallationEntry(entry);
    if (item && !seen.has(item.installationId) && !disconnectedSet.has(item.installationId)) {
      seen.add(item.installationId);
      list.push(item);
    }
  };

  if (selectionToken) {
    const verified = verifyStatePayload(selectionToken);
    if (!verified || verified.teamId !== teamId) {
      return { ok: false, status: 403, error: 'Invalid or mismatched installation selection token' };
    }
    const item = normalizeInstallationEntry({
      installationId: verified.installationId,
      accountLogin: verified.accountLogin || '',
      accountId: verified.accountId || 0,
      accountType: verified.accountType || '',
      avatarUrl: verified.avatarUrl || ''
    });
    if (item && !seen.has(item.installationId)) {
      seen.add(item.installationId);
      list.push(item);
    }
  }

  for (const item of getWorkspaceInstallations(ws)) {
    pushInst(item);
  }

  // Legacy fallback: if workspace has no installation list recorded yet, check linked repos
  if (list.length === 0) {
    const repoInsts = await GitHubRepository.find({ teamId, isActive: true, installationId: { $gt: 0 } })
      .sort({ updatedAt: -1 })
      .select('installationId accountLogin accountType')
      .lean();
    for (const r of repoInsts) pushInst(r);
  }

  if (explicitInstallationId) {
    const reqInstId = Number(explicitInstallationId);
    if (disconnectedSet.has(reqInstId)) {
      return { ok: false, status: 409, error: `GitHub installation #${reqInstId} is disconnected for your team. Reconnect the account first.`, code: 'INSTALLATION_DISCONNECTED' };
    }
    const matched = list.find(i => i.installationId === reqInstId);
    if (matched) return { ok: true, installations: [matched] };
    const owned = await GitHubRepository.findOne({ teamId, isActive: true, installationId: reqInstId })
      .select('installationId accountLogin accountType')
      .lean();
    if (!owned) {
      return { ok: false, status: 403, error: 'Installation is not verified for your team. Re-run GitHub App installation.' };
    }
    return {
      ok: true,
      installations: [normalizeInstallationEntry(owned)]
    };
  }

  if (list.length > 0) {
    return { ok: true, installations: list };
  }

  return { ok: false, status: 400, error: 'No verified GitHub App installation found for your team. Click "Install GitHub App" first.' };
}

async function syncInitialCommitsActivity(repoDoc, teamId, telemetry) {
  for (const c of (telemetry.recentCommits || []).slice(0, 5)) {
    const deliveryId = `sync:${teamId}:${repoDoc.gameId}:${repoDoc.repositoryId}:${c.sha}`;
    await GitHubActivity.updateOne(
      { deliveryId },
      {
        $setOnInsert: {
          deliveryId,
          teamId,
          gameId: repoDoc.gameId,
          gameTitle: repoDoc.gameTitle || '',
          repositoryId: repoDoc.repositoryId,
          repositoryName: repoDoc.repositoryName,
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
}

function createGitHubRouter() {
  const router = express.Router();

  // Status check (safe metadata only — never exposes credentials/private key)
  router.get('/api/github/status', (_req, res) => {
    res.json({ ok: true, ...getGitHubStatusMeta() });
  });

  // 1. Team Leader: Generate signed GitHub App installation URL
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
        userId: req.user.userId ? String(req.user.userId) : '',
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

  // 2. Secure GitHub App Installation Setup & Callback (/api/github/setup and /api/github/callback)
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

      // If a browser/API session is attached, verify it matches the state's target team (IDOR prevention)
      const sessionUser = getSessionUser(req);
      if (sessionUser && sessionUser.role === 'team_leader' && normalizeTeamId(sessionUser.teamId) !== normalizeTeamId(state.teamId)) {
        return res.status(403).json({ error: 'Forbidden: Session team does not match GitHub installation state' });
      }

      // Verify target team and active team leader account membership in DB
      const [teamDoc, leaderAcct] = await Promise.all([
        Team.findOne({ teamId: state.teamId }).select('teamId').lean(),
        TeamLeaderAccount.findOne({ teamId: state.teamId }).select('_id teamId username active activated').lean()
      ]);
      if (!teamDoc || !leaderAcct || !leaderAcct.active || !leaderAcct.activated ||
          (state.username && String(leaderAcct.username || '').toLowerCase() !== String(state.username).toLowerCase())) {
        return res.status(403).json({ error: 'Unauthorized: Team membership verification failed for installation callback' });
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

      let installation;
      try {
        installation = await getInstallationDetails(installationId);
      } catch (ghErr) {
        if (ghErr.isRateLimit) {
          return res.status(429).json({
            error: 'GitHub API rate limit reached while verifying installation. Please retry shortly.',
            code: 'GITHUB_RATE_LIMITED',
            rateLimitResetAt: ghErr.rateLimitResetAt || null
          });
        }
        throw ghErr;
      }
      if (!installation || !installation.account?.login) {
        return res.status(502).json({ error: 'Unable to verify GitHub installation account metadata from GitHub API' });
      }
      const accountLogin = installation.account?.login || '';
      const accountId = Number(installation.account?.id || 0);
      const accountType = installation.account?.type || '';
      const avatarUrl = installation.account?.avatar_url || '';

      const otherOwner = await TeamWorkspace.findOne({
        teamId: { $ne: state.teamId },
        $or: [
          { 'githubInstallation.installationId': installationId },
          { 'githubInstallations.installationId': installationId }
        ]
      }).select('teamId').lean();
      if (otherOwner) {
        const conflictMsg = `GitHub installation #${installationId} (${accountLogin || 'account'}) is already linked to Team ${otherOwner.teamId}.`;
        if (req.query.format === 'json' || (req.headers.accept && req.headers.accept.includes('application/json') && !req.headers.accept.includes('text/html'))) {
          return res.status(409).json({ error: conflictMsg });
        }
        const fallbackOrigin = (process.env.FRONTEND_ORIGIN || process.env.CORS_ORIGINS?.split(',')[0] || '').trim().replace(/\/+$/, '');
        const frontendOrigin = state.origin || fallbackOrigin;
        return res.redirect(302, `${frontendOrigin}/?github_install_error=${encodeURIComponent(conflictMsg)}`);
      }

      // Append/update verified installation on team workspace so multiple team members can link personal accounts
      const ws = await ensureWorkspaceForTeam(state.teamId);
      if (ws) {
        upsertWorkspaceInstallation(ws, {
          installationId,
          accountLogin,
          accountId,
          accountType,
          avatarUrl,
          connectedBy: leaderAcct._id,
          addedBy: state.username || leaderAcct.username || state.teamId,
          connectedAt: new Date(),
          linkedAt: new Date(),
          updatedAt: new Date()
        });
        await ws.save();
      }

      const selectionToken = signStatePayload({
        teamId: state.teamId,
        installationId,
        accountLogin,
        accountId,
        accountType,
        avatarUrl,
        exp: Date.now() + 60 * 60 * 1000
      });

      await recordAudit({
        action: 'GITHUB_INSTALL_CALLBACK',
        details: `Validated GitHub installation ${installationId} (${accountLogin || 'unknown'}) for ${state.teamId} [${setupAction}]`,
        actor: state.username || state.teamId,
        actorRole: 'team_leader',
        targetTeamId: state.teamId,
        ip: req.ip
      });

      if (req.query.format === 'json' || (req.headers.accept && req.headers.accept.includes('application/json') && !req.headers.accept.includes('text/html'))) {
        return res.json({ ok: true, teamId: state.teamId, installationId, accountLogin, selectionToken });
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

  // Sync an existing GitHub App installation by GitHub username or installationId (for users who clicked Save on GitHub's Configure page)
  router.post('/api/github/me/installation', requireFeature('github'), requireTeamLeader, async (req, res, next) => {
    try {
      if (!isGitHubAppConfigured()) {
        return res.status(503).json({ error: 'GitHub App is not configured on server', code: 'GITHUB_NOT_CONFIGURED' });
      }
      const accountLoginInput = cleanString(req.body?.accountLogin, 160)
        .replace(/^https?:\/\/(www\.)?github\.com\//i, '')
        .replace(/\/.*$/, '')
        .replace(/^@/, '')
        .trim()
        .toLowerCase();
      const instIdInput = parseInt(req.body?.installationId, 10) || 0;
      if (!accountLoginInput && !instIdInput) {
        return res.status(400).json({ error: 'Enter your GitHub username (or Installation ID) to sync.' });
      }

      let installations;
      try {
        installations = await listAppInstallations();
      } catch (ghErr) {
        if (ghErr.isRateLimit) {
          return res.status(429).json({
            error: 'GitHub API rate limit reached while looking up GitHub installations. Please retry shortly.',
            code: 'GITHUB_RATE_LIMITED',
            rateLimitResetAt: ghErr.rateLimitResetAt || null
          });
        }
        throw ghErr;
      }
      const matched = (Array.isArray(installations) ? installations : []).find(i =>
        (instIdInput && i.id === instIdInput) ||
        (accountLoginInput && String(i.account?.login || '').toLowerCase() === accountLoginInput)
      );
      if (!matched) {
        return res.status(404).json({
          error: `No GitHub App installation found for "${accountLoginInput || instIdInput}". Click "+ Add GitHub Account" first and grant repository access.`
        });
      }

      const otherOwner = await TeamWorkspace.findOne({
        teamId: { $ne: req.teamId },
        $or: [
          { 'githubInstallation.installationId': matched.id },
          { 'githubInstallations.installationId': matched.id }
        ]
      }).select('teamId').lean();
      if (otherOwner) {
        return res.status(409).json({
          error: `GitHub installation #${matched.id} (${matched.account?.login}) is already linked to Team ${otherOwner.teamId}.`
        });
      }

      const ws = await ensureWorkspaceForTeam(req.teamId);
      const savedEntry = upsertWorkspaceInstallation(ws, {
        installationId: matched.id,
        accountLogin: matched.account?.login || '',
        accountId: Number(matched.account?.id || 0),
        accountType: matched.account?.type || '',
        avatarUrl: matched.account?.avatar_url || '',
        connectedBy: req.user.userId || null,
        addedBy: req.user.username,
        connectedAt: new Date(),
        linkedAt: new Date(),
        updatedAt: new Date()
      });
      await ws.save();

      await recordAudit({
        action: 'GITHUB_INSTALL_SYNCED',
        details: `Synced existing GitHub installation ${matched.id} (${matched.account?.login}) for ${req.teamId}`,
        actor: req.user.username,
        actorRole: req.user.role,
        targetTeamId: req.teamId,
        ip: req.ip
      });

      const teamInstallations = getWorkspaceInstallations(ws).map(toSafeInstallationMeta);
      res.json({ ok: true, installation: toSafeInstallationMeta(savedEntry), installations: teamInstallations });
    } catch (err) {
      next(err);
    }
  });

  // Remove a linked member GitHub App installation from the team workspace
  router.delete('/api/github/me/installations/:installationId', requireFeature('github'), requireTeamLeader, async (req, res, next) => {
    try {
      const targetId = parseInt(req.params.installationId, 10) || 0;
      if (!targetId) {
        return res.status(400).json({ error: 'Invalid installationId' });
      }
      const ws = await ensureWorkspaceForTeam(req.teamId);
      const before = getWorkspaceInstallations(ws);
      const targetEntry = before.find(x => x.installationId === targetId);
      const { removed, remaining } = removeWorkspaceInstallation(ws, targetId);
      if (!removed) {
        return res.status(404).json({ error: 'Connected GitHub account not found on your team workspace.' });
      }
      await ws.save();

      const affectedRepoCount = await GitHubRepository.countDocuments({
        teamId: req.teamId,
        installationId: targetId,
        isActive: true
      });

      await recordAudit({
        action: 'GITHUB_INSTALL_REMOVED',
        details: `Removed GitHub installation ${targetId}${targetEntry?.accountLogin ? ` (@${targetEntry.accountLogin})` : ''} from ${req.teamId} (${affectedRepoCount} linked repos preserved with sync paused)`,
        actor: req.user.username,
        actorRole: req.user.role,
        targetTeamId: req.teamId,
        ip: req.ip
      });

      res.json({
        ok: true,
        installation: ws.githubInstallation?.installationId ? toSafeInstallationMeta(ws.githubInstallation) : null,
        installations: remaining.map(toSafeInstallationMeta),
        disconnectedInstallations: ws.disconnectedInstallations || [],
        affectedRepoCount
      });
    } catch (err) {
      next(err);
    }
  });

  // ==========================================================================
  // MULTI-REPOSITORY TEAM LEADER APIS (ONE TEAM -> MULTIPLE ALLOCATED GAMES -> ONE REPO/GAME)
  // ==========================================================================

  // List all active repositories linked by the authenticated team
  router.get('/api/github/me/repositories', requireFeature('github'), requireTeamLeader, async (req, res, next) => {
    try {
      const [ws, allocData, repos] = await Promise.all([
        ensureWorkspaceForTeam(req.teamId),
        getAllocatedGamesForTeam(req.teamId),
        GitHubRepository.find({ teamId: req.teamId, isActive: true }).sort({ gameId: 1 }).lean()
      ]);

      const totalAllocatedGames = allocData.games.length;
      const connectedCount = repos.length;
      const unlinkedCount = Math.max(0, totalAllocatedGames - connectedCount);
      const totalCommits = repos.reduce((s, r) => s + (r.commitCount || (r.recentCommits?.length || 0)), 0);
      const totalOpenPRs = repos.reduce((s, r) => s + (r.pullRequestsSummary?.open || 0), 0);
      const totalMergedPRs = repos.reduce((s, r) => s + (r.pullRequestsSummary?.merged || 0), 0);

      const disconnectedSet = new Set((ws?.disconnectedInstallations || []).map(Number));
      const installations = getWorkspaceInstallations(ws).map(toSafeInstallationMeta);
      const annotatedRepos = repos.map(r => ({
        ...r,
        installationConnected: !disconnectedSet.has(Number(r.installationId))
      }));
      res.json({
        ok: true,
        configured: isGitHubAppConfigured(),
        installation: ws?.githubInstallation?.installationId ? toSafeInstallationMeta(ws.githubInstallation) : (installations[0] || null),
        installations,
        disconnectedInstallations: ws?.disconnectedInstallations || [],
        totalAllocatedGames,
        connectedCount,
        unlinkedCount,
        summary: { totalCommits, totalOpenPRs, totalMergedPRs },
        repositories: annotatedRepos
      });
    } catch (err) {
      next(err);
    }
  });

  // List all games allocated to the authenticated team + their current GitHub linkage status
  router.get('/api/github/me/available-games', requireFeature('github'), requireTeamLeader, async (req, res, next) => {
    try {
      const [ws, allocData, repos] = await Promise.all([
        ensureWorkspaceForTeam(req.teamId),
        getAllocatedGamesForTeam(req.teamId),
        GitHubRepository.find({ teamId: req.teamId, isActive: true }).lean()
      ]);

      const disconnectedSet = new Set((ws?.disconnectedInstallations || []).map(Number));
      const repoByGame = new Map(repos.map(r => [r.gameId, {
        ...r,
        installationConnected: !disconnectedSet.has(Number(r.installationId))
      }]));
      const games = allocData.games.map(g => {
        const linkedRepo = repoByGame.get(g.gameId) || null;
        return {
          gameId: g.gameId,
          title: g.title,
          genre: g.genre,
          difficulty: g.difficulty,
          coreMechanic: g.coreMechanic,
          description: g.description,
          allocationType: g.allocationType || 'ORIGINAL',
          linked: Boolean(linkedRepo),
          repository: linkedRepo
        };
      });
      const unlinkedGames = games.filter(g => !g.linked);

      res.json({
        ok: true,
        published: allocData.published,
        allocationVersion: allocData.version || null,
        totalAllocated: games.length,
        connectedCount: games.length - unlinkedGames.length,
        unlinkedCount: unlinkedGames.length,
        games,
        unlinkedGames
      });
    } catch (err) {
      next(err);
    }
  });

  // List repositories accessible across all verified GitHub App installations of the team
  async function handleAvailableRepositories(req, res, next) {
    try {
      if (!isGitHubAppConfigured()) {
        return res.status(503).json({ error: 'GitHub App is not configured on server', code: 'GITHUB_NOT_CONFIGURED' });
      }
      const selectionToken = cleanString(req.query.selectionToken, 2048);
      const explicitInstId = parseInt(req.query.installationId, 10) || 0;
      const instRes = await resolveInstallationsForTeam(req.teamId, selectionToken, explicitInstId);
      if (!instRes.ok) return res.status(instRes.status).json({ error: instRes.error });

      const installations = instRes.installations;
      const settled = await Promise.allSettled(
        installations.map(async (inst) => {
          const data = await listInstallationRepositories(inst.installationId);
          return { inst, repositories: data.repositories || [] };
        })
      );

      const combinedRepos = [];
      const seenRepoIds = new Set();
      const installationErrors = [];

      for (let i = 0; i < settled.length; i++) {
        const inst = installations[i];
        const outcome = settled[i];
        if (outcome.status === 'rejected') {
          installationErrors.push({
            installationId: inst.installationId,
            accountLogin: inst.accountLogin || '',
            isRateLimit: Boolean(outcome.reason?.isRateLimit),
            rateLimitResetAt: outcome.reason?.rateLimitResetAt || null,
            error: outcome.reason?.message || 'Unable to load repositories'
          });
          continue;
        }
        for (const r of outcome.value.repositories) {
          if (!seenRepoIds.has(r.id)) {
            seenRepoIds.add(r.id);
            combinedRepos.push({ inst, repo: r });
          }
        }
      }

      if (combinedRepos.length === 0 && installationErrors.length === installations.length && installations.length > 0) {
        const anyRateLimit = installationErrors.find(e => e.isRateLimit);
        return res.status(anyRateLimit ? 429 : 502).json({
          error: installationErrors[0].error || 'Failed to fetch repositories from connected GitHub account(s).',
          code: anyRateLimit ? 'GITHUB_RATE_LIMITED' : 'GITHUB_FETCH_FAILED',
          rateLimitResetAt: anyRateLimit?.rateLimitResetAt || null,
          installationErrors
        });
      }

      const repoIds = combinedRepos.map(x => x.repo.id);
      const existingMappings = await GitHubRepository.find({
        repositoryId: { $in: repoIds },
        isActive: true
      }).select('teamId gameId repositoryId multiTeamAuthorized').lean();

      const selfByRepoId = new Map();
      const otherByRepoId = new Map();
      for (const m of existingMappings) {
        if (m.teamId === req.teamId) selfByRepoId.set(m.repositoryId, m);
        else otherByRepoId.set(m.repositoryId, m);
      }

      const items = combinedRepos.map(({ inst, repo: r }) => {
        const selfMap = selfByRepoId.get(r.id);
        const otherMap = otherByRepoId.get(r.id);
        return {
          id: r.id,
          name: r.name,
          full_name: r.full_name,
          owner: {
            login: r.owner?.login || inst.accountLogin || '',
            avatar_url: r.owner?.avatar_url || inst.avatarUrl || ''
          },
          html_url: r.html_url,
          private: Boolean(r.private),
          default_branch: r.default_branch || 'main',
          installationId: inst.installationId,
          accountLogin: inst.accountLogin || r.owner?.login || '',
          repositoryId: r.id,
          repoId: r.id,
          repositoryName: r.name,
          fullName: r.full_name,
          htmlUrl: r.html_url,
          isPrivate: Boolean(r.private),
          defaultBranch: r.default_branch || 'main',
          description: r.description || '',
          language: r.language || '',
          alreadyLinkedToThisTeam: Boolean(selfMap),
          linkedGameId: selfMap?.gameId || null,
          linkedToOtherTeam: Boolean(otherMap)
        };
      }).sort((a, b) => a.fullName.localeCompare(b.fullName));

      const primary = installations[installations.length - 1] || {};
      res.json({
        ok: true,
        installationId: primary.installationId || 0,
        accountLogin: primary.accountLogin || '',
        installations: installations.map(toSafeInstallationMeta),
        installationErrors,
        repositories: items
      });
    } catch (err) {
      next(err);
    }
  }

  router.get('/api/github/me/available-repositories', requireFeature('github'), requireTeamLeader, handleAvailableRepositories);
  router.get('/api/github/installation/repositories', requireFeature('github'), requireTeamLeader, handleAvailableRepositories);

  // Shared helper to bind a repository to a specific allocated game for req.teamId
  async function linkRepositoryToGame({ req, gameIdInput, fullNameInput, repositoryIdInput, installationIdInput = 0, selectionToken }) {
    const gameId = cleanString(gameIdInput, 30).toUpperCase();
    if (!gameId) return { ok: false, status: 400, error: 'gameId is required' };

    const allocData = await getAllocatedGamesForTeam(req.teamId);
    const allocatedGame = allocData.games.find(g => g.gameId === gameId);
    if (!allocatedGame) {
      return { ok: false, status: 403, error: `Game ${gameId} is not allocated to Team ${req.teamId}` };
    }

    const existingForGame = await GitHubRepository.findOne({ teamId: req.teamId, gameId, isActive: true }).lean();
    if (existingForGame) {
      return {
        ok: false,
        status: 409,
        error: `Game ${gameId} is already linked to ${existingForGame.fullName}. Disconnect or update that mapping first.`,
        code: 'GAME_ALREADY_LINKED'
      };
    }

    const instRes = await resolveInstallationsForTeam(req.teamId, selectionToken, installationIdInput);
    if (!instRes.ok) return instRes;

    let matched = null;
    let matchedInst = null;
    let rateLimitErr = null;
    for (const candidate of instRes.installations) {
      try {
        const { repositories } = await listInstallationRepositories(candidate.installationId);
        const found = repositories.find(r => {
          if (repositoryIdInput && Number(r.id) === Number(repositoryIdInput)) return true;
          if (fullNameInput && r.full_name.toLowerCase() === fullNameInput.toLowerCase()) return true;
          return false;
        });
        if (found) {
          matched = found;
          matchedInst = candidate;
          break;
        }
      } catch (listErr) {
        if (listErr?.isRateLimit && !rateLimitErr) rateLimitErr = listErr;
      }
    }
    if (!matched || !matchedInst) {
      if (rateLimitErr) {
        return {
          ok: false,
          status: 429,
          code: 'GITHUB_RATE_LIMITED',
          error: `GitHub API rate limit reached while locating repository: ${rateLimitErr.message}`
        };
      }
      return { ok: false, status: 403, error: 'Selected repository is not accessible under your team’s verified GitHub App installations' };
    }

    // Prevent mapping the same repository to multiple games within the same team
    const dupInTeam = await GitHubRepository.findOne({ teamId: req.teamId, repositoryId: matched.id, isActive: true }).lean();
    if (dupInTeam) {
      return {
        ok: false,
        status: 409,
        error: `Repository ${matched.full_name} is already linked to game ${dupInTeam.gameId} in your team.`,
        code: 'DUPLICATE_TEAM_REPOSITORY'
      };
    }

    // Enforce cross-team repository uniqueness unless explicitly authorized by Administrator
    const crossTeamConflict = await GitHubRepository.findOne({
      isActive: true,
      teamId: { $ne: req.teamId },
      $or: [{ repositoryId: matched.id }, { fullName: matched.full_name }]
    }).lean();

    let sharedAuthorized = false;
    if (crossTeamConflict) {
      const authOverride = await GitHubRepository.findOne({
        teamId: req.teamId,
        gameId,
        multiTeamAuthorized: true,
        $or: [{ repositoryId: matched.id }, { fullName: matched.full_name }]
      }).lean();
      if (!authOverride) {
        return {
          ok: false,
          status: 409,
          error: `Repository ${matched.full_name} is already owned by Team ${crossTeamConflict.teamId}. Contact an Administrator for explicit shared-repository authorization.`,
          code: 'REPOSITORY_OWNERSHIP_CONFLICT'
        };
      }
      sharedAuthorized = true;
    }

    const ws = await ensureWorkspaceForTeam(req.teamId);
    let telemetry;
    try {
      telemetry = await fetchRepositoryTelemetry(matchedInst.installationId, matched.owner.login, matched.name);
    } catch (ghErr) {
      if (ghErr.isRateLimit) {
        return {
          ok: false,
          status: 429,
          code: 'GITHUB_RATE_LIMITED',
          error: `GitHub API rate limit reached while linking repository: ${ghErr.message}`
        };
      }
      throw ghErr;
    }
    const commitCount = telemetry.commitCount || (telemetry.recentCommits || []).length;

    const repoDoc = await GitHubRepository.create({
      teamId: req.teamId,
      workspaceRef: ws._id,
      gameId: allocatedGame.gameId,
      gameTitle: allocatedGame.title || '',
      installationId: matchedInst.installationId,
      accountLogin: matchedInst.accountLogin || matched.owner.login,
      accountType: matchedInst.accountType || matched.owner.type || '',
      repositoryId: telemetry.repoId,
      repoId: telemetry.repoId,
      owner: telemetry.owner,
      repositoryName: telemetry.name,
      name: telemetry.name,
      fullName: telemetry.fullName,
      htmlUrl: telemetry.htmlUrl,
      isPrivate: telemetry.isPrivate,
      defaultBranch: telemetry.defaultBranch,
      description: telemetry.description,
      language: telemetry.language,
      latestCommit: telemetry.latestCommit,
      recentCommits: telemetry.recentCommits,
      commitCount,
      contributors: telemetry.contributors,
      uniqueContributorsCount: telemetry.uniqueContributorsCount || 0,
      humanContributorsCount: telemetry.humanContributorsCount || 0,
      botContributorsCount: telemetry.botContributorsCount || 0,
      pullRequestsSummary: telemetry.pullRequestsSummary,
      issuesSummary: telemetry.issuesSummary || { open: 0, closed: 0 },
      branchesCount: telemetry.branchesCount,
      lastSyncedAt: new Date(),
      syncStatus: 'Synced',
      multiTeamAuthorized: sharedAuthorized,
      connectedBy: req.user.username,
      connectedAt: new Date(),
      isActive: true,
      active: true
    });

    await syncInitialCommitsActivity(repoDoc, req.teamId, telemetry);
    syncRepositoryCommits(repoDoc, { mode: 'full', triggeredBy: req.user.username }).catch(() => {});

    ws.activityLog.unshift({
      type: 'github_connected',
      summary: `Linked ${repoDoc.fullName} to ${repoDoc.gameId} (${repoDoc.gameTitle})`,
      actor: req.user.username,
      actorRole: req.user.role,
      createdAt: new Date()
    });
    if (ws.activityLog.length > 100) ws.activityLog.length = 100;
    await ws.save();

    await recomputeOperationalProgress(req.teamId);
    await emitMonitoringEvent('github_activity', {
      teamId: req.teamId,
      gameId: repoDoc.gameId,
      gameTitle: repoDoc.gameTitle,
      repositoryId: repoDoc.repositoryId,
      eventType: 'sync',
      repoFullName: repoDoc.fullName
    });
    await recordAudit({
      action: 'GITHUB_REPO_LINKED',
      details: `Team ${req.teamId} linked ${repoDoc.fullName} (repoId=${repoDoc.repositoryId}) to ${repoDoc.gameId}`,
      actor: req.user.username,
      actorRole: req.user.role,
      targetTeamId: req.teamId,
      ip: req.ip
    });

    return { ok: true, status: 201, repository: repoDoc };
  }

  // Connect a repository to a specific allocated game
  router.post('/api/github/me/repositories', requireFeature('github'), requireTeamLeader, async (req, res, next) => {
    try {
      if (!isGitHubAppConfigured()) {
        return res.status(503).json({ error: 'GitHub App is not configured on server' });
      }
      const selectionToken = cleanString(req.body?.selectionToken, 2048);
      const gameId = cleanString(req.body?.gameId, 30);
      const fullName = cleanString(req.body?.fullName, 200);
      const repositoryId = req.body?.repositoryId ? Number(req.body.repositoryId) : 0;
      const installationId = req.body?.installationId ? Number(req.body.installationId) : 0;

      if (!gameId || (!fullName && !repositoryId)) {
        return res.status(400).json({ error: 'gameId and repository (fullName or repositoryId) are required' });
      }
      const result = await linkRepositoryToGame({
        req,
        gameIdInput: gameId,
        fullNameInput: fullName,
        repositoryIdInput: repositoryId,
        installationIdInput: installationId,
        selectionToken
      });
      if (!result.ok) {
        return res.status(result.status).json({ error: result.error, code: result.code });
      }
      res.status(201).json({ ok: true, repository: result.repository });
    } catch (err) {
      if (err.code === 11000) {
        return res.status(409).json({ error: 'Duplicate repository or game mapping detected', code: 'DUPLICATE_MAPPING' });
      }
      next(err);
    }
  });

  // Update/remap an existing linked repository record for req.teamId
  router.patch('/api/github/me/repositories/:repositoryId', requireFeature('github'), requireTeamLeader, async (req, res, next) => {
    try {
      const q = findTeamRepoQuery(req.teamId, req.params.repositoryId);
      if (!q) return res.status(400).json({ error: 'Invalid repository identifier' });
      const existing = await GitHubRepository.findOne(q);
      if (!existing) return res.status(404).json({ error: 'Linked repository not found for your team' });

      if (req.body?.gameId) {
        const nextGameId = cleanString(req.body.gameId, 30).toUpperCase();
        if (nextGameId !== existing.gameId) {
          const allocData = await getAllocatedGamesForTeam(req.teamId);
          const allocatedGame = allocData.games.find(g => g.gameId === nextGameId);
          if (!allocatedGame) return res.status(403).json({ error: `Game ${nextGameId} is not allocated to your team` });
          const conflictGame = await GitHubRepository.findOne({ teamId: req.teamId, gameId: nextGameId, isActive: true, _id: { $ne: existing._id } }).lean();
          if (conflictGame) return res.status(409).json({ error: `Game ${nextGameId} already has a linked repository` });
          existing.gameId = allocatedGame.gameId;
          existing.gameTitle = allocatedGame.title || '';
        }
      }

      if (req.body?.fullName || req.body?.newRepositoryId) {
        if (!isGitHubAppConfigured()) return res.status(503).json({ error: 'GitHub App is not configured' });
        const instRes = await resolveInstallationsForTeam(
          req.teamId,
          cleanString(req.body?.selectionToken, 2048),
          req.body?.installationId ? Number(req.body.installationId) : 0
        );
        if (!instRes.ok) return res.status(instRes.status).json({ error: instRes.error });

        let matched = null;
        let matchedInst = null;
        let rateLimitErr = null;
        for (const candidate of instRes.installations) {
          try {
            const { repositories } = await listInstallationRepositories(candidate.installationId);
            const found = repositories.find(r =>
              (req.body.newRepositoryId && Number(r.id) === Number(req.body.newRepositoryId)) ||
              (req.body.fullName && r.full_name.toLowerCase() === String(req.body.fullName).toLowerCase())
            );
            if (found) {
              matched = found;
              matchedInst = candidate;
              break;
            }
          } catch (listErr) {
            if (listErr?.isRateLimit && !rateLimitErr) rateLimitErr = listErr;
          }
        }
        if (!matched || !matchedInst) {
          if (rateLimitErr) {
            return res.status(429).json({
              error: `GitHub API rate limit reached: ${rateLimitErr.message}`,
              code: 'GITHUB_RATE_LIMITED'
            });
          }
          return res.status(403).json({ error: 'Selected repository is not accessible under your team’s verified GitHub installations' });
        }

        const dupInTeam = await GitHubRepository.findOne({ teamId: req.teamId, repositoryId: matched.id, isActive: true, _id: { $ne: existing._id } }).lean();
        if (dupInTeam) return res.status(409).json({ error: `Repository ${matched.full_name} is already linked to ${dupInTeam.gameId}` });

        const crossConflict = await GitHubRepository.findOne({ repositoryId: matched.id, isActive: true, teamId: { $ne: req.teamId } }).lean();
        if (crossConflict) return res.status(409).json({ error: `Repository ${matched.full_name} is already owned by Team ${crossConflict.teamId}` });

        const telemetry = await fetchRepositoryTelemetry(matchedInst.installationId, matched.owner.login, matched.name);
        Object.assign(existing, {
          installationId: matchedInst.installationId,
          accountLogin: matchedInst.accountLogin || matched.owner.login,
          accountType: matchedInst.accountType || matched.owner.type || '',
          repositoryId: telemetry.repoId,
          repoId: telemetry.repoId,
          owner: telemetry.owner,
          repositoryName: telemetry.name,
          name: telemetry.name,
          fullName: telemetry.fullName,
          htmlUrl: telemetry.htmlUrl,
          defaultBranch: telemetry.defaultBranch,
          latestCommit: telemetry.latestCommit,
          recentCommits: telemetry.recentCommits,
          commitCount: telemetry.commitCount || (telemetry.recentCommits || []).length,
          contributors: telemetry.contributors,
          pullRequestsSummary: telemetry.pullRequestsSummary,
          branchesCount: telemetry.branchesCount,
          lastSyncedAt: new Date(),
          syncStatus: 'Synced',
          lastSyncError: ''
        });
      }

      await existing.save();
      await recomputeOperationalProgress(req.teamId);
      res.json({ ok: true, repository: existing });
    } catch (err) {
      next(err);
    }
  });

  // Disconnect an individual repository
  router.delete('/api/github/me/repositories/:repositoryId', requireFeature('github'), requireTeamLeader, async (req, res, next) => {
    try {
      const q = findTeamRepoQuery(req.teamId, req.params.repositoryId);
      if (!q) return res.status(400).json({ error: 'Invalid repository identifier' });
      const repo = await GitHubRepository.findOneAndUpdate(
        q,
        { $set: { isActive: false, active: false, syncStatus: 'Disconnected' } },
        { new: true }
      );
      if (!repo) return res.status(404).json({ error: 'Linked repository not found for your team' });

      await recomputeOperationalProgress(req.teamId);
      await recordAudit({
        action: 'GITHUB_REPO_DISCONNECTED',
        details: `Team ${req.teamId} disconnected ${repo.fullName} from ${repo.gameId}`,
        actor: req.user.username,
        actorRole: req.user.role,
        targetTeamId: req.teamId,
        ip: req.ip
      });
      res.json({ ok: true, disconnected: { _id: repo._id, gameId: repo.gameId, fullName: repo.fullName } });
    } catch (err) {
      next(err);
    }
  });

  // Sync an individual linked repository from GitHub API (authenticating via repo.installationId)
  router.post('/api/github/me/repositories/:repositoryId/sync', requireFeature('github'), requireTeamLeader, async (req, res, next) => {
    try {
      if (!isGitHubAppConfigured()) return res.status(503).json({ error: 'GitHub App not configured' });
      const q = findTeamRepoQuery(req.teamId, req.params.repositoryId);
      if (!q) return res.status(400).json({ error: 'Invalid repository identifier' });
      const repo = await GitHubRepository.findOne(q);
      if (!repo) return res.status(404).json({ error: 'Linked repository not found for your team' });

      const mode = req.body?.mode === 'full' ? 'full' : 'incremental';
      const result = await syncRepositoryCommits(repo, { mode, triggeredBy: req.user.username });
      if (result.disconnected) {
        return res.status(409).json({
          error: result.error,
          code: 'INSTALLATION_DISCONNECTED'
        });
      }
      if (!result.ok && !result.skipped) {
        return res.status(result.isRateLimit ? 429 : 502).json({
          error: result.isRateLimit ? `GitHub API rate limit reached: ${result.error}` : `GitHub sync failed: ${result.error}`,
          code: result.isRateLimit ? 'GITHUB_RATE_LIMITED' : 'GITHUB_SYNC_FAILED',
          rateLimitResetAt: result.rateLimitResetAt || null
        });
      }
      const latestRepo = result.repository || repo;
      await syncInitialCommitsActivity(latestRepo, req.teamId, { recentCommits: latestRepo.recentCommits || [] });
      await emitMonitoringEvent('github_activity', {
        teamId: req.teamId,
        gameId: latestRepo.gameId,
        repositoryId: latestRepo.repositoryId,
        eventType: 'sync',
        repoFullName: latestRepo.fullName
      });
      res.json({ ok: true, repository: latestRepo });
    } catch (err) {
      next(err);
    }
  });

  // Get activity feed for an individual repository
  router.get('/api/github/me/repositories/:repositoryId/activity', requireFeature('github'), requireTeamLeader, async (req, res, next) => {
    try {
      const q = findTeamRepoQuery(req.teamId, req.params.repositoryId);
      if (!q) return res.status(400).json({ error: 'Invalid repository identifier' });
      const repo = await GitHubRepository.findOne(q).lean();
      if (!repo) return res.status(404).json({ error: 'Linked repository not found for your team' });

      const actFilter = {
        teamId: req.teamId,
        $or: [{ repoRef: repo._id }, { repositoryId: repo.repositoryId, gameId: repo.gameId }]
      };
      const occurredAt = buildOccurredAtFilter(req.query);
      if (occurredAt) actFilter.occurredAt = occurredAt;

      const activities = await GitHubActivity.find(actFilter).sort({ occurredAt: -1 }).limit(50).lean();

      res.json({ ok: true, repository: repo, activities });
    } catch (err) {
      next(err);
    }
  });

  // ==========================================================================
  // BACKWARDS-COMPATIBLE LEGACY SINGLE-REPO ROUTES (DELEGATING TO MULTI-REPO)
  // ==========================================================================
  router.get('/api/github/me/repository', requireFeature('github'), requireTeamLeader, async (req, res, next) => {
    try {
      const repos = await GitHubRepository.find({ teamId: req.teamId, isActive: true }).sort({ connectedAt: 1 }).lean();
      res.json({
        ok: true,
        configured: isGitHubAppConfigured(),
        repository: repos[0] || null,
        repositories: repos
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/api/github/me/repository', requireFeature('github'), requireTeamLeader, async (req, res, next) => {
    try {
      if (!isGitHubAppConfigured()) return res.status(503).json({ error: 'GitHub App is not configured on server' });
      const allocData = await getAllocatedGamesForTeam(req.teamId);
      const linked = await GitHubRepository.find({ teamId: req.teamId, isActive: true }).select('gameId').lean();
      const linkedSet = new Set(linked.map(r => r.gameId));
      const fallbackGame = allocData.games.find(g => !linkedSet.has(g.gameId)) || allocData.games[0];
      const gameId = cleanString(req.body?.gameId, 30) || fallbackGame?.gameId || '';
      const result = await linkRepositoryToGame({
        req,
        gameIdInput: gameId,
        fullNameInput: cleanString(req.body?.fullName, 200),
        repositoryIdInput: req.body?.repositoryId ? Number(req.body.repositoryId) : 0,
        installationIdInput: req.body?.installationId ? Number(req.body.installationId) : 0,
        selectionToken: cleanString(req.body?.selectionToken, 2048)
      });
      if (!result.ok) return res.status(result.status).json({ error: result.error, code: result.code });
      res.status(201).json({ ok: true, repository: result.repository });
    } catch (err) {
      next(err);
    }
  });

  router.post('/api/github/me/repository/sync', requireFeature('github'), requireTeamLeader, async (req, res, next) => {
    try {
      if (!isGitHubAppConfigured()) return res.status(503).json({ error: 'GitHub App not configured' });
      const repo = await GitHubRepository.findOne({ teamId: req.teamId, isActive: true }).sort({ connectedAt: 1 });
      if (!repo) return res.status(404).json({ error: 'No active GitHub repository linked for your team' });
      const result = await syncRepositoryCommits(repo, { mode: 'incremental', triggeredBy: req.user.username });
      if (result.disconnected) {
        return res.status(409).json({ error: result.error, code: 'INSTALLATION_DISCONNECTED' });
      }
      if (!result.ok && !result.skipped) {
        return res.status(result.isRateLimit ? 429 : 502).json({
          error: result.isRateLimit ? `GitHub API rate limit reached: ${result.error}` : `GitHub sync failed: ${result.error}`,
          code: result.isRateLimit ? 'GITHUB_RATE_LIMITED' : 'GITHUB_SYNC_FAILED',
          rateLimitResetAt: result.rateLimitResetAt || null
        });
      }
      res.json({ ok: true, repository: result.repository || repo });
    } catch (err) {
      next(err);
    }
  });

  router.delete('/api/github/me/repository', requireFeature('github'), requireTeamLeader, async (req, res, next) => {
    try {
      const repo = await GitHubRepository.findOneAndUpdate(
        { teamId: req.teamId, isActive: true },
        { $set: { isActive: false, active: false, syncStatus: 'Disconnected' } },
        { sort: { connectedAt: 1 }, new: true }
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

  // Aggregated GitHub activity across all linked repositories of the authenticated team
  router.get('/api/github/me/activity', requireFeature('github'), requireTeamLeader, async (req, res, next) => {
    try {
      const filter = { teamId: req.teamId };
      if (req.query.gameId) filter.gameId = cleanString(req.query.gameId, 30).toUpperCase();
      const occurredAt = buildOccurredAtFilter(req.query);
      if (occurredAt) filter.occurredAt = occurredAt;
      const activities = await GitHubActivity.find(filter)
        .sort({ occurredAt: -1 })
        .limit(100)
        .lean();
      res.json({ ok: true, activities });
    } catch (err) {
      next(err);
    }
  });

  // ==========================================================================
  // 5. GITHUB WEBHOOK RECEIVER (HMAC-SHA256 + IMMUTABLE REPOSITORY ID + MULTI-REPO)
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

      // Duplicate delivery prevention (matches exact deliveryId or fanned-out prefix deliveryId:)
      const escapedDelivery = deliveryId.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const existingDelivery = await GitHubActivity.findOne({
        $or: [{ deliveryId }, { deliveryId: { $regex: `^${escapedDelivery}:` } }]
      }).select('_id').lean();
      if (existingDelivery) {
        return res.json({ ok: true, deduplicated: true });
      }

      const payload = req.body || {};
      const supportedEvents = new Set(['push', 'pull_request', 'create', 'delete', 'installation', 'installation_repositories']);
      if (!supportedEvents.has(eventType)) {
        return res.json({ ok: true, ignored: true, eventType });
      }

      if (eventType === 'installation') {
        const instId = payload.installation?.id;
        if (instId && (payload.action === 'deleted' || payload.action === 'suspend')) {
          await GitHubRepository.updateMany(
            { installationId: instId, isActive: true },
            { $set: { isActive: false, active: false, syncStatus: 'Disconnected', lastSyncError: `Installation ${payload.action}` } }
          );
          if (payload.action === 'deleted') {
            const numericInstId = Number(instId);
            await TeamWorkspace.updateMany(
              { 'githubInstallations.installationId': numericInstId },
              {
                $pull: { githubInstallations: { installationId: numericInstId } },
                $addToSet: { disconnectedInstallations: numericInstId }
              }
            );
            await TeamWorkspace.updateMany(
              { 'githubInstallation.installationId': numericInstId },
              {
                $set: { 'githubInstallation.installationId': 0, 'githubInstallation.accountLogin': '', 'githubInstallation.accountType': '', 'githubInstallation.linkedAt': null },
                $addToSet: { disconnectedInstallations: numericInstId }
              }
            );
          }
        }
        return res.json({ ok: true, eventType, action: payload.action });
      }

      if (eventType === 'installation_repositories') {
        const instId = payload.installation?.id;
        const removedIds = (payload.repositories_removed || []).map(r => Number(r.id)).filter(Boolean);
        if (instId && payload.action === 'removed' && removedIds.length > 0) {
          await GitHubRepository.updateMany(
            { installationId: instId, repositoryId: { $in: removedIds }, isActive: true },
            { $set: { isActive: false, active: false, syncStatus: 'Disconnected', lastSyncError: 'Repository removed from GitHub App installation' } }
          );
        }
        return res.json({ ok: true, eventType, action: payload.action });
      }

      // Strictly identify repository by immutable numeric GitHub repository ID (never by name alone!)
      const repositoryId = Number(payload.repository?.id);
      if (!repositoryId || Number.isNaN(repositoryId)) {
        return res.status(400).json({ error: 'Missing immutable repository.id in webhook payload' });
      }

      const linkedRepos = await GitHubRepository.find({
        isActive: true,
        $or: [{ repositoryId }, { repoId: repositoryId }]
      });

      if (linkedRepos.length === 0) {
        return res.json({ ok: true, ignored: true, reason: `Repository ID ${repositoryId} is not mapped to any active team/game` });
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
      const updatedTeams = new Set();

      for (const repo of linkedRepos) {
        // Keep fullName / repositoryName synced if renamed on GitHub, matched via immutable repositoryId
        if (payload.repository?.full_name && payload.repository.full_name !== repo.fullName) {
          repo.fullName = payload.repository.full_name;
          if (payload.repository.name) {
            repo.repositoryName = payload.repository.name;
            repo.name = payload.repository.name;
          }
          if (payload.repository.html_url) repo.htmlUrl = payload.repository.html_url;
        }

        const perMappingDeliveryId = linkedRepos.length === 1 ? deliveryId : `${deliveryId}:${repo.teamId}:${repo.gameId}`;
        try {
          await GitHubActivity.create({
            deliveryId: perMappingDeliveryId,
            teamId: repo.teamId,
            gameId: repo.gameId || '',
            gameTitle: repo.gameTitle || '',
            repositoryId,
            repositoryName: repo.repositoryName || repo.name,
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
          await recordCommitsFromWebhook(repo, payload.commits || [], branch);
          repo.commitCount = (repo.commitCount || 0) + Math.max(1, commitCount);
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
                $each: [{
                  type: `github_${eventType}`,
                  summary: `[${repo.gameId}] ${summary}`,
                  actor: actorLogin,
                  actorRole: 'github',
                  createdAt: new Date()
                }],
                $position: 0,
                $slice: 100
              }
            }
          }
        );

        updatedTeams.add(repo.teamId);
        await emitMonitoringEvent('github_activity', {
          teamId: repo.teamId,
          gameId: repo.gameId,
          gameTitle: repo.gameTitle,
          repositoryId,
          eventType,
          summary,
          actorLogin,
          branch,
          repoFullName: repo.fullName
        });
        processedTeams++;
      }

      for (const tid of updatedTeams) {
        await recomputeOperationalProgress(tid);
      }

      res.json({ ok: true, processedTeams, eventType, repositoryId });
    } catch (err) {
      next(err);
    }
  });

  // ==========================================================================
  // 6. MENTOR & ADMIN MULTI-REPO GITHUB DASHBOARDS
  // ==========================================================================
  router.get('/api/mentor/github/activity', requireFeature('github'), requireMentor, async (req, res, next) => {
    try {
      const myTeams = await Team.find({ facultyMentor: req.user.displayName }).select('teamId leaderName department').lean();
      const teamIds = myTeams.map(t => t.teamId);
      const actFilter = { teamId: { $in: teamIds } };
      const occurredAt = buildOccurredAtFilter(req.query);
      if (occurredAt) actFilter.occurredAt = occurredAt;
      const [repos, activities, latestAlloc] = await Promise.all([
        GitHubRepository.find({ teamId: { $in: teamIds }, isActive: true }).sort({ teamId: 1, gameId: 1 }).lean(),
        GitHubActivity.find(actFilter).sort({ occurredAt: -1 }).limit(150).lean(),
        Allocation.findOne({ status: { $in: ['Published', 'Locked'] } }).sort({ createdAt: -1 }).lean()
      ]);

      const allocCountByTeam = new Map();
      for (const a of (latestAlloc?.assignments || [])) {
        const tid = normalizeTeamId(a.teamId);
        if (teamIds.includes(tid)) allocCountByTeam.set(tid, (allocCountByTeam.get(tid) || 0) + 1);
      }

      const teamSummary = myTeams.map(t => {
        const tRepos = repos.filter(r => r.teamId === t.teamId);
        return {
          teamId: t.teamId,
          leaderName: t.leaderName,
          department: t.department,
          allocatedGames: allocCountByTeam.get(t.teamId) || 0,
          connectedRepositories: tRepos.length,
          totalCommits: tRepos.reduce((s, r) => s + (r.commitCount || 0), 0),
          repositories: tRepos
        };
      });

      res.json({ ok: true, teamSummary, repositories: repos, activities });
    } catch (err) {
      next(err);
    }
  });

  router.get('/api/admin/github/overview', requireFeature('github'), requireAdmin, async (req, res, next) => {
    try {
      const result = await getAdminAnalytics({
        period: cleanString(req.query.period, 20) || 'all',
        from: cleanString(req.query.from, 40),
        to: cleanString(req.query.to, 40),
        department: cleanString(req.query.department, 60),
        mentor: cleanString(req.query.mentor, 120),
        gameId: cleanString(req.query.gameId, 30),
        statusFilter: cleanString(req.query.statusFilter, 40) || 'all',
        search: cleanString(req.query.search, 120),
        page: req.query.page,
        limit: req.query.limit
      });
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  // Admin: Sync all active repositories (incremental or full, or retry failed only)
  router.post('/api/admin/github/sync-all', requireFeature('github'), requireAdmin, async (req, res, next) => {
    try {
      const mode = req.body?.mode === 'full' ? 'full' : 'incremental';
      const onlyFailed = Boolean(req.body?.onlyFailed);
      const summary = await syncAllActiveRepositories({
        mode,
        onlyFailed,
        triggeredBy: req.user?.username || 'admin'
      });
      await recordAudit({
        action: 'ADMIN_GITHUB_SYNC_ALL',
        details: `Synced ${summary.synced}/${summary.totalRepos} repositories (${mode}, ${summary.newCommitsInserted} new commits)`,
        actor: req.user?.username || 'admin',
        actorRole: 'admin',
        ip: req.ip
      });
      res.json({ ok: true, ...summary });
    } catch (err) {
      next(err);
    }
  });

  // Admin: Sync an individual repository with full/incremental commit history
  router.post('/api/admin/github/repositories/:repoId/sync', requireFeature('github'), requireAdmin, async (req, res, next) => {
    try {
      const paramId = cleanString(req.params.repoId, 128);
      const or = [];
      if (mongoose.Types.ObjectId.isValid(paramId)) or.push({ _id: paramId });
      const num = Number(paramId);
      if (Number.isInteger(num) && num > 0) or.push({ repositoryId: num }, { repoId: num });
      if (or.length === 0) return res.status(400).json({ error: 'Invalid repository identifier' });

      const repo = await GitHubRepository.findOne({ isActive: true, $or: or });
      if (!repo) return res.status(404).json({ error: 'Active repository not found' });

      const mode = req.body?.mode === 'full' ? 'full' : 'incremental';
      const result = await syncRepositoryCommits(repo, { mode, triggeredBy: req.user?.username || 'admin' });
      if (result.disconnected) {
        return res.status(409).json({ error: result.error, code: 'INSTALLATION_DISCONNECTED' });
      }
      if (!result.ok && !result.skipped) {
        return res.status(result.isRateLimit ? 429 : 502).json({ error: result.error || 'Repository sync failed' });
      }
      await recordAudit({
        action: 'ADMIN_GITHUB_SYNC_REPO',
        details: `Synced ${repo.fullName} (${repo.teamId}/${repo.gameId}, mode=${mode})`,
        actor: req.user?.username || 'admin',
        actorRole: 'admin',
        targetTeamId: repo.teamId,
        ip: req.ip
      });
      res.json({ ok: true, ...result });
    } catch (err) {
      next(err);
    }
  });

  // Admin: Map GitHub username to a student identity
  router.post('/api/admin/github/identities', requireFeature('github'), requireAdmin, async (req, res, next) => {
    try {
      const teamId = normalizeTeamId(req.body?.teamId);
      const studentId = cleanString(req.body?.studentId, 40).toUpperCase();
      const studentName = cleanString(req.body?.studentName, 160);
      const githubUsername = cleanString(req.body?.githubUsername, 100).replace(/^@/, '').toLowerCase();
      const notes = cleanString(req.body?.notes, 300);

      if (!teamId || !studentId || !studentName || !githubUsername) {
        return res.status(400).json({ error: 'teamId, studentId, studentName, and githubUsername are required' });
      }
      const team = await Team.findOne({ teamId }).lean();
      if (!team) return res.status(404).json({ error: `Team ${teamId} not found` });

      const doc = await StudentGitHubIdentity.findOneAndUpdate(
        { githubUsername },
        {
          $set: {
            studentId,
            studentName,
            teamId,
            githubUsername,
            verified: true,
            mappedBy: req.user?.username || 'admin',
            mappedAt: new Date(),
            notes
          }
        },
        { upsert: true, new: true }
      );

      await recordAudit({
        action: 'ADMIN_GITHUB_IDENTITY_MAPPED',
        details: `Mapped GitHub @${githubUsername} to ${studentName} (${studentId}, ${teamId})`,
        actor: req.user?.username || 'admin',
        actorRole: 'admin',
        targetTeamId: teamId,
        ip: req.ip
      });
      res.json({ ok: true, identity: doc });
    } catch (err) {
      next(err);
    }
  });

  router.delete('/api/admin/github/identities/:githubUsername', requireFeature('github'), requireAdmin, async (req, res, next) => {
    try {
      const githubUsername = cleanString(req.params.githubUsername, 100).replace(/^@/, '').toLowerCase();
      if (!githubUsername) return res.status(400).json({ error: 'githubUsername required' });
      const deleted = await StudentGitHubIdentity.findOneAndDelete({ githubUsername });
      if (!deleted) return res.status(404).json({ error: 'Identity mapping not found' });
      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  // Admin: Export filtered CSV reports (leaderboard, students, departments, repositories)
  router.get('/api/admin/github/export', requireFeature('github'), requireAdmin, async (req, res, next) => {
    try {
      const type = cleanString(req.query.type, 30) || 'leaderboard';
      const analytics = await getAdminAnalytics({
        period: cleanString(req.query.period, 20) || 'all',
        from: cleanString(req.query.from, 40),
        to: cleanString(req.query.to, 40),
        department: cleanString(req.query.department, 60),
        mentor: cleanString(req.query.mentor, 120),
        gameId: cleanString(req.query.gameId, 30),
        statusFilter: cleanString(req.query.statusFilter, 40) || 'all',
        search: cleanString(req.query.search, 120),
        page: 1,
        limit: 5000
      });

      const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
      let rows = [];
      let filename = 'gamehub_github_report.csv';

      if (type === 'students') {
        filename = 'gamehub_student_contributions.csv';
        rows.push(['Student ID', 'Student Name', 'GitHub Username', 'Mapped', 'Team ID', 'Department', 'Mentor', 'Games', 'Total Commits', 'Status', 'Last Activity']);
        for (const s of analytics.studentContributions) {
          rows.push([s.studentId, s.studentName, s.githubUsername, s.mapped ? 'Yes' : 'No', s.teamId, s.department, s.facultyMentor, (s.games || []).join('; '), s.totalCommits, s.status, s.lastActivityAt ? new Date(s.lastActivityAt).toISOString() : '']);
        }
      } else if (type === 'departments') {
        filename = 'gamehub_department_leaderboard.csv';
        rows.push(['Department', 'Connected Repositories', 'Total Commits', 'Merged PRs']);
        for (const d of analytics.analytics.departmentDistribution) {
          rows.push([d.department, d.repos, d.commits, d.mergedPRs]);
        }
      } else {
        filename = 'gamehub_game_leaderboard.csv';
        rows.push(['Rank', 'Game ID', 'Game Title', 'Team ID', 'Leader', 'Department', 'Mentor', 'Repository', 'Commits', 'Unique Contributors', 'Merged PRs', 'Open PRs', 'Issues Closed', 'Status', 'Last Activity']);
        for (const item of analytics.leaderboard.allItems) {
          rows.push([item.rank, item.gameId, item.gameTitle, item.teamId, item.leaderName, item.department, item.facultyMentor, item.fullName, item.commitCount, item.uniqueContributors, item.mergedPRs, item.openPRs, item.issuesClosed, item.isActive ? item.syncStatus : 'Disconnected', item.lastActivityAt ? new Date(item.lastActivityAt).toISOString() : '']);
        }
      }

      const csv = rows.map(r => r.map(esc).join(',')).join('\r\n');
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
      res.send(csv);
    } catch (err) {
      next(err);
    }
  });

  router.post('/api/admin/github/authorize-shared', requireFeature('github'), requireAdmin, async (req, res, next) => {
    try {
      const teamId = normalizeTeamId(req.body?.teamId);
      const gameId = cleanString(req.body?.gameId, 30).toUpperCase();
      const fullName = cleanString(req.body?.fullName, 200);
      const repositoryId = parseInt(req.body?.repositoryId, 10) || 0;
      const installationId = parseInt(req.body?.installationId, 10) || 0;
      if (!teamId || !gameId || !fullName) {
        return res.status(400).json({ error: 'teamId, gameId, and fullName are required' });
      }

      const ws = await ensureWorkspaceForTeam(teamId);
      if (!ws) return res.status(404).json({ error: 'Team not found' });

      const allocData = await getAllocatedGamesForTeam(teamId);
      const game = allocData.games.find(g => g.gameId === gameId);
      if (!game) return res.status(400).json({ error: `Game ${gameId} is not allocated to ${teamId}` });

      const [owner, name] = fullName.split('/');
      const doc = await GitHubRepository.findOneAndUpdate(
        { teamId, gameId, isActive: true },
        {
          $set: {
            teamId,
            workspaceRef: ws._id,
            gameId,
            gameTitle: game.title || '',
            installationId,
            repositoryId,
            repoId: repositoryId,
            owner: owner || '',
            repositoryName: name || fullName,
            name: name || fullName,
            fullName,
            htmlUrl: `https://github.com/${fullName}`,
            multiTeamAuthorized: true,
            authorizedBy: req.user.username,
            connectedBy: req.user.username,
            syncStatus: 'Pending',
            isActive: true,
            active: true
          }
        },
        { upsert: true, new: true }
      );

      await recordAudit({
        action: 'ADMIN_GITHUB_SHARED_AUTH',
        details: `Admin authorized shared repo ${fullName} for ${teamId} (${gameId})`,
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

  router.delete('/api/admin/github/repositories/:teamId/:repositoryId?', requireFeature('github'), requireAdmin, async (req, res, next) => {
    try {
      const teamId = normalizeTeamId(req.params.teamId);
      const filter = req.params.repositoryId
        ? findTeamRepoQuery(teamId, req.params.repositoryId)
        : { teamId, isActive: true };
      if (!filter) return res.status(400).json({ error: 'Invalid repository identifier' });

      await GitHubRepository.updateMany(filter, { $set: { isActive: false, active: false, syncStatus: 'Disconnected' } });
      await recomputeOperationalProgress(teamId);
      await recordAudit({
        action: 'ADMIN_GITHUB_DISCONNECT',
        details: `Admin disconnected GitHub repository${req.params.repositoryId ? ` (${req.params.repositoryId})` : 's'} for ${teamId}`,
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

  router.post('/api/admin/github/reset-all', requireFeature('github'), requireAdmin, async (req, res, next) => {
    try {
      if (String(req.user?.role || '').toLowerCase() !== 'superadmin') {
        return res.status(403).json({ error: 'Only superadmin can reset all GitHub repository data.' });
      }
      if (req.body?.confirmReset !== 'RESET_ALL_GITHUB_DATA') {
        return res.status(400).json({ error: 'Confirmation phrase mismatch. Send { confirmReset: "RESET_ALL_GITHUB_DATA" }.' });
      }

      const [
        repoResult,
        commitResult,
        activityResult,
        syncLogResult,
        identityResult,
        workspaceResult,
        workspaceTeamIds
      ] = await Promise.all([
        GitHubRepository.deleteMany({}),
        GitHubCommit.deleteMany({}),
        GitHubActivity.deleteMany({}),
        GitHubSyncLog.deleteMany({}),
        StudentGitHubIdentity.deleteMany({}),
        TeamWorkspace.updateMany(
          {},
          {
            $set: {
              'githubInstallation.installationId': 0,
              'githubInstallation.accountLogin': '',
              'githubInstallation.accountType': '',
              'githubInstallation.linkedAt': null,
              githubInstallations: [],
              disconnectedInstallations: []
            },
            $pull: {
              activityLog: {
                $or: [{ actorRole: 'github' }, { type: /^github_/ }]
              }
            }
          }
        ),
        TeamWorkspace.distinct('teamId')
      ]);

      let teamsRecomputed = 0;
      const chunkSize = 15;
      for (let i = 0; i < workspaceTeamIds.length; i += chunkSize) {
        const chunk = workspaceTeamIds.slice(i, i + chunkSize);
        await Promise.all(chunk.map((teamId) => recomputeOperationalProgress(teamId, { broadcast: false })));
        teamsRecomputed += chunk.length;
      }

      clearAnalyticsCache();

      const deleted = {
        repositories: repoResult.deletedCount || 0,
        commits: commitResult.deletedCount || 0,
        activities: activityResult.deletedCount || 0,
        syncLogs: syncLogResult.deletedCount || 0,
        identities: identityResult.deletedCount || 0
      };
      const workspacesReset = workspaceResult.modifiedCount ?? workspaceResult.nModified ?? 0;

      await recordAudit({
        action: 'ADMIN_GITHUB_RESET_ALL',
        details: `Superadmin reset all GitHub data: ${deleted.repositories} repos, ${deleted.commits} commits, ${deleted.activities} activities, ${deleted.syncLogs} syncLogs, ${deleted.identities} identities; reset ${workspacesReset} workspaces, recomputed ${teamsRecomputed} teams`,
        actor: req.user.username,
        actorRole: req.user.role,
        ip: req.ip
      });

      res.json({
        ok: true,
        deleted,
        workspacesReset,
        teamsRecomputed
      });
    } catch (err) {
      next(err);
    }
  });

  return router;
}

module.exports = { createGitHubRouter };
