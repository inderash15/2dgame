const crypto = require('crypto');
const express = require('express');
const { Team, TeamLeaderAccount, Mentor } = require('../models');
const {
  hashPassword,
  verifyPassword,
  hashTokenSha256,
  timingSafeHexEqual,
  issueSessionCookie,
  clearSessionCookie,
  deriveCsrfToken,
  getRawToken,
  resolveVerifiedUser,
  requireAdmin,
  requireTeamLeader
} = require('../middleware/auth');
const { normalizeTeamId, isValidTeamId, cleanString } = require('../middleware/validate');
const { recordAudit } = require('../services/audit.service');
const { requireFeature } = require('../config/features');

function createAuthRouter({ rlAuth, rlPassReset, rlAdminSensitive }) {
  const router = express.Router();

  // CSRF token endpoint
  router.get('/api/auth/csrf', (req, res) => {
    const rawToken = getRawToken(req);
    res.json({ ok: true, csrfToken: deriveCsrfToken(rawToken) });
  });

  // Current authenticated session identity
  router.get('/api/auth/me', async (req, res, next) => {
    try {
      const user = await resolveVerifiedUser(req);
      if (!user) return res.json({ ok: true, authenticated: false });
      const rawToken = getRawToken(req);
      res.json({
        ok: true,
        authenticated: true,
        role: user.role,
        username: user.username,
        displayName: user.displayName || user.leaderName || user.username,
        department: user.department || null,
        teamId: user.teamId || null,
        leaderName: user.leaderName || null,
        csrfToken: deriveCsrfToken(rawToken)
      });
    } catch (err) {
      next(err);
    }
  });

  // Unified secure logout
  router.post('/api/auth/logout', async (req, res, next) => {
    try {
      const user = await resolveVerifiedUser(req);
      if (user && user.role === 'team_leader' && user.teamId) {
        await TeamLeaderAccount.updateOne({ teamId: user.teamId }, { $inc: { tokenVersion: 1 } });
      }
      clearSessionCookie(res);
      if (user) {
        await recordAudit({
          action: 'USER_LOGOUT',
          details: `${user.role} (${user.username || user.teamId}) logged out`,
          actor: user.username || user.teamId,
          actorRole: user.role,
          targetTeamId: user.teamId || '',
          ip: req.ip
        });
      }
      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  // Team Leader Account Activation (requires valid activation token + registerNumber match)
  router.post('/api/team/auth/activate', requireFeature('teamAuth'), rlAuth, async (req, res, next) => {
    try {
      const teamId = normalizeTeamId(req.body?.teamId);
      const registerNumber = cleanString(req.body?.registerNumber, 40).toUpperCase();
      const activationToken = cleanString(req.body?.activationToken, 128);
      const password = String(req.body?.password || '');
      const email = cleanString(req.body?.email, 160).toLowerCase();

      if (!isValidTeamId(teamId)) {
        return res.status(400).json({ error: 'Valid Team ID (e.g. T001) is required' });
      }
      if (!activationToken) {
        return res.status(400).json({ error: 'Activation token is required' });
      }
      if (password.length < 8) {
        return res.status(400).json({ error: 'Password must be at least 8 characters' });
      }

      const [team, account] = await Promise.all([
        Team.findOne({ teamId }).lean(),
        TeamLeaderAccount.findOne({ teamId })
      ]);
      if (!team || !account) {
        return res.status(404).json({ error: 'Team leader account not found' });
      }
      if (!account.active) {
        return res.status(403).json({ error: 'Team leader account is deactivated. Contact Administrator.' });
      }
      if (account.activated) {
        return res.status(409).json({ error: 'Account is already activated. Please sign in.' });
      }
      if (!account.activationTokenHash || !account.activationTokenExpiresAt || account.activationTokenExpiresAt < new Date()) {
        return res.status(400).json({ error: 'Activation token is missing or expired. Request a new token from Administrator.' });
      }

      const expectedReg = String(team.registerNumber || '').trim().toUpperCase();
      if (expectedReg && registerNumber !== expectedReg) {
        return res.status(403).json({ error: 'Register number does not match team leader roster.' });
      }

      const submittedHash = hashTokenSha256(activationToken);
      if (!timingSafeHexEqual(submittedHash, account.activationTokenHash)) {
        return res.status(401).json({ error: 'Invalid activation token' });
      }

      const { salt, hash } = hashPassword(password);
      account.passwordHash = hash;
      account.salt = salt;
      account.email = email || account.email;
      account.activationTokenHash = '';
      account.activationTokenExpiresAt = null;
      account.activated = true;
      account.activatedAt = new Date();
      account.mustChangePassword = false;
      account.failedLoginAttempts = 0;
      account.lockedUntil = null;
      account.tokenVersion = (account.tokenVersion || 0) + 1;
      account.lastLoginAt = new Date();
      account.loginCount = (account.loginCount || 0) + 1;
      await account.save();

      const { token, csrfToken } = issueSessionCookie(res, {
        role: 'team_leader',
        teamId: account.teamId,
        username: account.username,
        leaderName: account.leaderName,
        tokenVersion: account.tokenVersion
      });

      await recordAudit({
        action: 'TEAM_LEADER_ACTIVATED',
        details: `Team leader for ${teamId} activated account`,
        actor: account.username,
        actorRole: 'team_leader',
        targetTeamId: teamId,
        ip: req.ip
      });

      res.json({
        ok: true,
        role: 'team_leader',
        teamId: account.teamId,
        username: account.username,
        leaderName: account.leaderName,
        csrfToken,
        token
      });
    } catch (err) {
      next(err);
    }
  });

  // Team Leader Login
  router.post('/api/team/auth/login', requireFeature('teamAuth'), rlAuth, async (req, res, next) => {
    try {
      const rawId = cleanString(req.body?.teamId || req.body?.username, 60);
      const password = String(req.body?.password || '');
      if (!rawId || !password) {
        return res.status(400).json({ error: 'Team ID and password are required' });
      }

      const teamId = normalizeTeamId(rawId);
      const [team, existingAccount] = await Promise.all([
        Team.findOne({ teamId }).lean(),
        TeamLeaderAccount.findOne({ $or: [{ teamId }, { username: rawId.toLowerCase() }] })
      ]);

      let account = existingAccount;
      if (!account && team) {
        account = await TeamLeaderAccount.create({
          teamId: team.teamId,
          teamRef: team._id,
          username: team.teamId.toLowerCase(),
          leaderName: team.leaderName,
          registerNumber: team.registerNumber || '',
          activated: false,
          active: true,
          tokenVersion: 0
        });
      }

      if (!account || !account.active) {
        return res.status(401).json({ error: 'Invalid credentials or inactive account' });
      }
      if (account.lockedUntil && account.lockedUntil > new Date()) {
        return res.status(423).json({ error: 'Account temporarily locked due to failed attempts. Try again later.' });
      }

      if (!account.activated) {
        const expectedReg = String(team?.registerNumber || account.registerNumber || '').trim().toUpperCase();
        const submittedReg = password.trim().toUpperCase();
        if (!expectedReg || submittedReg !== expectedReg) {
          account.failedLoginAttempts = (account.failedLoginAttempts || 0) + 1;
          if (account.failedLoginAttempts >= 5) {
            account.lockedUntil = new Date(Date.now() + 15 * 60 * 1000);
          }
          await account.save();
          return res.status(401).json({ error: 'Invalid Team ID or Register Number' });
        }
        const { salt, hash } = hashPassword(password);
        account.passwordHash = hash;
        account.salt = salt;
        account.activationTokenHash = '';
        account.activationTokenExpiresAt = null;
        account.activated = true;
        account.activatedAt = new Date();
        account.mustChangePassword = false;
        account.tokenVersion = (account.tokenVersion || 0) + 1;
      } else if (!verifyPassword(password, account.salt, account.passwordHash)) {
        account.failedLoginAttempts = (account.failedLoginAttempts || 0) + 1;
        if (account.failedLoginAttempts >= 5) {
          account.lockedUntil = new Date(Date.now() + 15 * 60 * 1000);
        }
        await account.save();
        return res.status(401).json({ error: 'Invalid credentials' });
      }

      account.failedLoginAttempts = 0;
      account.lockedUntil = null;
      account.lastLoginAt = new Date();
      account.loginCount = (account.loginCount || 0) + 1;
      await account.save();

      const { token, csrfToken } = issueSessionCookie(res, {
        role: 'team_leader',
        teamId: account.teamId,
        username: account.username,
        leaderName: account.leaderName,
        tokenVersion: account.tokenVersion || 0
      });

      await recordAudit({
        action: 'TEAM_LEADER_LOGIN',
        details: `Team leader ${account.teamId} signed in`,
        actor: account.username,
        actorRole: 'team_leader',
        targetTeamId: account.teamId,
        ip: req.ip
      });

      res.json({
        ok: true,
        role: 'team_leader',
        teamId: account.teamId,
        username: account.username,
        leaderName: account.leaderName,
        mustChangePassword: account.mustChangePassword,
        csrfToken,
        token
      });
    } catch (err) {
      next(err);
    }
  });

  // Team Leader Password Change
  router.post('/api/team/auth/change-password', requireFeature('teamAuth'), requireTeamLeader, rlPassReset, async (req, res, next) => {
    try {
      const currentPassword = String(req.body?.currentPassword || '');
      const newPassword = String(req.body?.newPassword || '');
      if (newPassword.length < 8) {
        return res.status(400).json({ error: 'New password must be at least 8 characters' });
      }
      const account = await TeamLeaderAccount.findOne({ teamId: req.teamId });
      if (!account || !verifyPassword(currentPassword, account.salt, account.passwordHash)) {
        return res.status(401).json({ error: 'Current password is incorrect' });
      }
      const { salt, hash } = hashPassword(newPassword);
      account.passwordHash = hash;
      account.salt = salt;
      account.mustChangePassword = false;
      account.tokenVersion = (account.tokenVersion || 0) + 1;
      await account.save();

      const { token, csrfToken } = issueSessionCookie(res, {
        role: 'team_leader',
        teamId: account.teamId,
        username: account.username,
        leaderName: account.leaderName,
        tokenVersion: account.tokenVersion
      });

      await recordAudit({
        action: 'TEAM_LEADER_PASSWORD_CHANGE',
        details: `Team leader ${req.teamId} changed password`,
        actor: account.username,
        actorRole: 'team_leader',
        targetTeamId: req.teamId,
        ip: req.ip
      });
      res.json({ ok: true, csrfToken, token });
    } catch (err) {
      next(err);
    }
  });

  // ==========================================================================
  // ADMIN TEAM LEADER ACCOUNT & ACTIVATION MANAGEMENT
  // ==========================================================================
  router.get('/api/admin/team-leaders', requireAdmin, async (req, res, next) => {
    try {
      const q = cleanString(req.query.q, 80).toLowerCase();
      const statusFilter = cleanString(req.query.status, 30);
      const accounts = await TeamLeaderAccount.find()
        .select('-passwordHash -salt -activationTokenHash')
        .sort({ teamId: 1 })
        .lean();
      const filtered = accounts.filter(a => {
        if (statusFilter === 'activated' && !a.activated) return false;
        if (statusFilter === 'pending' && a.activated) return false;
        if (q && !a.teamId.toLowerCase().includes(q) && !a.leaderName.toLowerCase().includes(q) && !(a.registerNumber || '').toLowerCase().includes(q)) return false;
        return true;
      });
      res.json({
        ok: true,
        total: accounts.length,
        activatedCount: accounts.filter(a => a.activated).length,
        pendingCount: accounts.filter(a => !a.activated).length,
        items: filtered
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/api/admin/team-leaders/:teamId/activation-token', requireAdmin, rlAdminSensitive, async (req, res, next) => {
    try {
      const teamId = normalizeTeamId(req.params.teamId);
      if (!isValidTeamId(teamId)) return res.status(400).json({ error: 'Invalid Team ID' });
      const team = await Team.findOne({ teamId }).lean();
      if (!team) return res.status(404).json({ error: 'Team not found' });

      const rawToken = crypto.randomBytes(18).toString('base64url');
      const expiresAt = new Date(Date.now() + 7 * 24 * 3600 * 1000);
      const resetActivation = Boolean(req.body?.reset);

      const acct = await TeamLeaderAccount.findOneAndUpdate(
        { teamId },
        {
          $setOnInsert: { teamId, teamRef: team._id, username: teamId.toLowerCase(), leaderName: team.leaderName, registerNumber: team.registerNumber || '', active: true },
          $set: {
            activationTokenHash: hashTokenSha256(rawToken),
            activationTokenExpiresAt: expiresAt,
            ...(resetActivation ? { activated: false, passwordHash: '', salt: '', tokenVersion: 1 } : {})
          }
        },
        { upsert: true, new: true }
      );

      await recordAudit({
        action: 'TEAM_ACTIVATION_TOKEN_ISSUED',
        details: `Issued activation token for ${teamId}${resetActivation ? ' (reset)' : ''}`,
        actor: req.user.username,
        actorRole: req.user.role,
        targetTeamId: teamId,
        ip: req.ip
      });

      res.json({
        ok: true,
        teamId: acct.teamId,
        leaderName: acct.leaderName,
        registerNumber: acct.registerNumber,
        activationToken: rawToken,
        expiresAt
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/api/admin/team-leaders/bulk-activation-tokens', requireAdmin, rlAdminSensitive, async (req, res, next) => {
    try {
      const onlyUnactivated = req.body?.onlyUnactivated !== false;
      const filter = onlyUnactivated ? { activated: false, active: true } : { active: true };
      const accounts = await TeamLeaderAccount.find(filter).sort({ teamId: 1 });
      const expiresAt = new Date(Date.now() + 7 * 24 * 3600 * 1000);

      const issued = [];
      const bulkOps = [];
      for (const acct of accounts) {
        const rawToken = crypto.randomBytes(18).toString('base64url');
        bulkOps.push({
          updateOne: {
            filter: { _id: acct._id },
            update: {
              $set: {
                activationTokenHash: hashTokenSha256(rawToken),
                activationTokenExpiresAt: expiresAt,
                ...(onlyUnactivated ? {} : { activated: false, passwordHash: '', salt: '' })
              }
            }
          }
        });
        issued.push({
          teamId: acct.teamId,
          leaderName: acct.leaderName,
          registerNumber: acct.registerNumber,
          activationToken: rawToken,
          expiresAt
        });
      }
      if (bulkOps.length > 0) await TeamLeaderAccount.bulkWrite(bulkOps);

      await recordAudit({
        action: 'TEAM_BULK_ACTIVATION_TOKENS',
        details: `Issued ${issued.length} team leader activation tokens`,
        actor: req.user.username,
        actorRole: req.user.role,
        ip: req.ip
      });

      res.json({ ok: true, count: issued.length, expiresAt, tokens: issued });
    } catch (err) {
      next(err);
    }
  });

  router.patch('/api/admin/team-leaders/:teamId', requireAdmin, rlAdminSensitive, async (req, res, next) => {
    try {
      const teamId = normalizeTeamId(req.params.teamId);
      const update = {};
      if (typeof req.body?.active === 'boolean') update.active = req.body.active;
      if (req.body?.unlock === true || req.body?.resetPassword === true) {
        update.failedLoginAttempts = 0;
        update.lockedUntil = null;
        if (typeof req.body?.active !== 'boolean') update.active = true;
      }
      if (req.body?.resetPassword === true) {
        update.activated = false;
        update.passwordHash = '';
        update.salt = '';
        update.activationTokenHash = '';
        update.activationTokenExpiresAt = null;
      }
      const acct = await TeamLeaderAccount.findOneAndUpdate({ teamId }, { $set: update }, { new: true })
        .select('-passwordHash -salt -activationTokenHash');
      if (!acct) return res.status(404).json({ error: 'Account not found' });

      await recordAudit({
        action: 'TEAM_LEADER_ACCOUNT_UPDATE',
        details: `Updated account ${teamId}: ${JSON.stringify(update)}`,
        actor: req.user.username,
        actorRole: req.user.role,
        targetTeamId: teamId,
        ip: req.ip
      });
      res.json({ ok: true, account: acct });
    } catch (err) {
      next(err);
    }
  });

  return router;
}

module.exports = { createAuthRouter };
