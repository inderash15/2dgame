const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '.env') });
const crypto = require('crypto');
const express = require('express');
const helmet = require('helmet');
const cors = require('cors');
const cookieParser = require('cookie-parser');
const rateLimit = require('express-rate-limit');
const mongoose = require('mongoose');
const {
  Game, Team, TeamLeaderAccount, Mentor, ProgressUpdate, Allocation, AdditionalGameAllocation, AdminUser, Announcement, AuditLog
} = require('./models');
const {
  hashPassword,
  verifyPassword,
  getSessionUser,
  issueSessionCookie,
  csrfProtection,
  requireAdmin,
  requireMentor
} = require('./middleware/auth');
const { normalizeTeamId, normalizeMentorUsername } = require('./middleware/validate');
const { FEATURE_FLAGS } = require('./config/features');
const { emitMonitoringEvent } = require('./services/progress.service');
const { recordAudit } = require('./services/audit.service');
const { ensureDefaultRubric, migrateGitHubRepositories } = require('./scripts/migrate');

const { createAuthRouter } = require('./routes/auth.routes');
const { createWorkspaceRouter, ensureWorkspaceForTeam } = require('./routes/workspace.routes');
const { createGitHubRouter } = require('./routes/github.routes');
const { createSubmissionRouter } = require('./routes/submission.routes');
const { createMonitoringRouter } = require('./routes/monitoring.routes');
const { createEvaluationRouter } = require('./routes/evaluation.routes');
const { createHodRouter, syncHodsFromTeams } = require('./routes/hod.routes');
const { createObserverRouter, syncDefaultObserver } = require('./routes/observer.routes');
const { createAssistantRouter } = require('./routes/assistant.routes');
const { createPromptsRouter } = require('./routes/prompts.routes');
const { createAdditionalGamesRouter } = require('./routes/additional-games.routes');
const { getDatasetInfo } = require('./services/prompts.service');

const app = express();
const PORT = process.env.PORT || 4000;

// Trust Render / reverse proxy for accurate client IP in rate limiting
app.set('trust proxy', 1);

const allowedOrigins = (process.env.CORS_ORIGINS || '').split(',').map(s => s.trim()).filter(Boolean);
app.use(helmet({ contentSecurityPolicy: false }));
app.use(cors((req, cb) => {
  const selfOrigin = req.get('host') ? `${req.protocol}://${req.get('host')}` : '';
  cb(null, {
    origin: (origin, originCb) => {
      if (!origin || allowedOrigins.length === 0 || allowedOrigins.includes(origin) || (selfOrigin && origin === selfOrigin)) {
        return originCb(null, true);
      }
      return originCb(new Error('Not allowed by CORS'));
    },
    credentials: true
  });
}));
app.use(express.json({
  limit: '20mb',
  verify: (req, _res, buf) => {
    req.rawBody = buf;
  }
}));
app.use(cookieParser());

// ============================================================================
// STRUCTURED LOGGING, REQUEST ID & NOSQL INJECTION SANITIZATION
// ============================================================================
function stripDollarKeys(obj) {
  if (!obj || typeof obj !== 'object') return obj;
  if (Array.isArray(obj)) return obj.map(stripDollarKeys);
  const clean = {};
  for (const [k, v] of Object.entries(obj)) {
    if (k.startsWith('$') || k.includes('.')) continue;
    clean[k] = stripDollarKeys(v);
  }
  return clean;
}

app.use((req, res, next) => {
  req.requestId = crypto.randomUUID();
  res.setHeader('X-Request-Id', req.requestId);
  // Preserve raw GitHub webhook payload keys untouched until after signature verification?
  // Note: GitHub payloads do not start with $ or contain dots in top-level keys except rare cases,
  // and req.rawBody preserves the exact untouched bytes for HMAC verification.
  if (req.path !== '/api/github/webhook') {
    if (req.body && typeof req.body === 'object') req.body = stripDollarKeys(req.body);
    if (req.query && typeof req.query === 'object') req.query = stripDollarKeys(req.query);
    if (req.params && typeof req.params === 'object') req.params = stripDollarKeys(req.params);
  }
  const start = Date.now();
  res.on('finish', () => {
    if (res.statusCode >= 400) {
      console.warn(JSON.stringify({
        ts: new Date().toISOString(), requestId: req.requestId, method: req.method,
        path: req.originalUrl, status: res.statusCode, ms: Date.now() - start, ip: req.ip
      }));
    }
  });
  next();
});

// ============================================================================
// CONFIGURABLE GRANULAR API RATE LIMITERS
// ============================================================================
const makeLimiter = ({ windowMs, max, name, keyBy = 'userOrIp', skipSuccessfulRequests = false }) => rateLimit({
  windowMs,
  max,
  skipSuccessfulRequests,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => {
    if (keyBy === 'userOrIp') {
      const u = getSessionUser(req);
      if (u && u.username) return `${u.role}:${u.username}`;
    } else if (keyBy === 'authAccountOrIp') {
      const acct = String(req.body?.teamId || req.body?.username || '').trim().toLowerCase();
      return `${req.ip || 'unknown'}:${acct || 'anon'}`;
    }
    return req.ip || 'unknown';
  },
  handler: (req, res, _next, options) => {
    const resetMs = req.rateLimit?.resetTime ? (req.rateLimit.resetTime.getTime() - Date.now()) : options.windowMs;
    const retrySec = Math.max(1, Math.ceil(resetMs / 1000));
    res.setHeader('Retry-After', String(retrySec));
    console.warn(JSON.stringify({
      ts: new Date().toISOString(), event: 'RATE_LIMIT_EXCEEDED', limiter: name,
      requestId: req.requestId, path: req.originalUrl, ip: req.ip
    }));
    res.status(429).json({
      error: `Too many requests on ${name}. Please retry after ${retrySec} seconds.`,
      code: 'RATE_LIMIT_EXCEEDED',
      retryAfterSeconds: retrySec
    });
  }
});

const rlStandard = makeLimiter({ windowMs: 60 * 1000, max: Number(process.env.RL_STANDARD_MAX) || 300, name: 'standard' });
const rlDashboard = makeLimiter({ windowMs: 60 * 1000, max: Number(process.env.RL_DASHBOARD_MAX) || 120, name: 'dashboard' });
const rlSearch = makeLimiter({ windowMs: 60 * 1000, max: Number(process.env.RL_SEARCH_MAX) || 120, name: 'search' });
const rlAuth = makeLimiter({ windowMs: 2 * 60 * 1000, max: Number(process.env.RL_AUTH_MAX) || 20, name: 'login', keyBy: 'authAccountOrIp', skipSuccessfulRequests: true });
const rlPassReset = makeLimiter({ windowMs: 15 * 60 * 1000, max: Number(process.env.RL_PASS_RESET_MAX) || 10, name: 'password-reset', skipSuccessfulRequests: true });
const rlAdminSensitive = makeLimiter({ windowMs: 60 * 1000, max: Number(process.env.RL_ADMIN_SENSITIVE_MAX) || 60, name: 'admin-sensitive' });
const rlImport = makeLimiter({ windowMs: 15 * 60 * 1000, max: Number(process.env.RL_IMPORT_MAX) || 10, name: 'import' });
const rlProgress = makeLimiter({ windowMs: 60 * 1000, max: Number(process.env.RL_PROGRESS_MAX) || 60, name: 'progress' });

app.use('/api/', (req, res, next) => {
  res.setHeader('Cache-Control', 'no-store');
  next();
});
app.use('/api/', (req, res, next) => {
  // Do not throttle SSE long-lived connections or GitHub webhooks with standard limiter
  if (req.path === '/monitoring/events' || req.path === '/github/webhook') return next();
  return rlStandard(req, res, next);
});
app.use('/api/', csrfProtection(allowedOrigins));

// Protect sensitive backend/test/backup paths and private Excel/credential files from static serving
const PRIVATE_STATIC_FILES = new Set([
  '/gamehub_final_35000_prompts.xlsx',
  '/1250_extra_2d_games_g1751-g3000.xlsx',
  '/soisds_2d_game_team_wise_1750_games.xlsx',
  '/faculty_mentor_login_credentials.pdf',
  '/csda_final_teams_and_credentials.md',
  '/csda_class_wise_all_students.pdf',
  '/soisds_2d_game_final_db.pdf'
]);
app.use((req, res, next) => {
  const p = req.path.toLowerCase();
  if (p.startsWith('/server') || p.startsWith('/tests') || p.startsWith('/backups') ||
      p.includes('.env') || p.startsWith('/.git') || PRIVATE_STATIC_FILES.has(p) ||
      p.startsWith('/new team list/')) {
    return res.status(403).json({ error: 'Forbidden' });
  }
  next();
});
app.use(express.static(path.resolve(__dirname, '..')));

// ============================================================================
// EXISTING HELPERS & CACHE
// ============================================================================
function validateAllocationIntegrity(assignments, teams, games) {
  const gameIds = new Set(games.filter(g => !g.archived).map(g => g.gameId));
  const teamIds = new Set(teams.map(t => t.teamId));
  const assignedGames = new Set();
  const counts = Object.fromEntries([...teamIds].map(t => [t, 0]));

  for (const a of assignments) {
    const tid = normalizeTeamId(a.teamId);
    if (!gameIds.has(a.gameId)) return { ok: false, error: `Invalid Game ID: ${a.gameId}` };
    if (!teamIds.has(tid)) return { ok: false, error: `Invalid Team ID: ${tid}` };
    if (assignedGames.has(a.gameId)) return { ok: false, error: `Duplicate assignment: ${a.gameId}` };
    assignedGames.add(a.gameId);
    counts[tid]++;
  }
  const vals = Object.values(counts);
  const t7 = vals.filter(c => c === 7).length;
  const t6 = vals.filter(c => c === 6).length;
  const under6 = vals.filter(c => c < 6).length;
  const over7 = vals.filter(c => c > 7).length;
  const totalGames = gameIds.size;
  const totalTeams = teams.length;
  const expectedSix = 7 * totalTeams - totalGames;
  const expectedSeven = totalGames - 6 * totalTeams;
  if (assignedGames.size !== totalGames || under6 > 0 || over7 > 0 || t7 !== expectedSeven || t6 !== expectedSix) {
    return { ok: false, error: `Integrity failed: ${assignedGames.size}/${totalGames} games, ${t7}/${expectedSeven} seven-game teams, ${t6}/${expectedSix} six-game teams` };
  }
  return { ok: true };
}

async function syncMentorsFromTeams() {
  const teams = await Team.find().select('facultyMentor department').lean();
  const uniqueMentors = new Map();
  for (const t of teams) {
    if (!t.facultyMentor) continue;
    const username = normalizeMentorUsername(t.facultyMentor);
    if (!uniqueMentors.has(username)) uniqueMentors.set(username, { displayName: t.facultyMentor, department: t.department || '' });
  }
  for (const [username, info] of uniqueMentors.entries()) {
    const exists = await Mentor.findOne({ username });
    if (!exists) {
      const { salt, hash } = hashPassword('pass123');
      await Mentor.create({ username, displayName: info.displayName, department: info.department, passwordHash: hash, salt, mustChangePassword: true, active: true });
    }
  }
}

const asyncHandler = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

const MemCache = {
  store: new Map(),
  get(k) {
    const e = this.store.get(k);
    if (!e) return null;
    if (Date.now() > e.exp) { this.store.delete(k); return null; }
    return e.val;
  },
  set(k, val, ttlMs = 30000) { this.store.set(k, { val, exp: Date.now() + ttlMs }); },
  invalidate(prefix = '') {
    for (const k of this.store.keys()) if (!prefix || k.startsWith(prefix)) this.store.delete(k);
  }
};

// ============================================================================
// HEALTH, READINESS & FEATURE FLAGS
// ============================================================================
app.get('/api/health', asyncHandler(async (_req, res) => {
  const dbReady = mongoose.connection.readyState === 1;
  const [teamCount, gameCount, mentorCount] = dbReady
    ? await Promise.all([Team.countDocuments(), Game.countDocuments(), Mentor.countDocuments()])
    : [0, 0, 0];
  let promptsDataset = { available: false, gameCount: 0, totalPrompts: 0 };
  try {
    const info = getDatasetInfo();
    promptsDataset = {
      available: info.available,
      format: info.format,
      gameCount: info.gameCount,
      totalPrompts: info.totalPrompts
    };
  } catch (e) {
    promptsDataset = { available: false, error: e.code || 'ERROR' };
  }
  res.json({ ok: true, dbConnected: dbReady, teamCount, gameCount, mentorCount, promptsDataset, uptimeSec: Math.round(process.uptime()) });
}));

app.get('/api/ready', (_req, res) => {
  if (mongoose.connection.readyState !== 1) return res.status(503).json({ ready: false, reason: 'Database not connected' });
  res.json({ ready: true });
});

app.get('/api/features', (_req, res) => {
  res.json({ ok: true, features: FEATURE_FLAGS });
});

// ============================================================================
// PAGINATED CATALOG & ADMIN DASHBOARD ENDPOINTS (EXISTING PRESERVED)
// ============================================================================
app.get('/api/games', rlSearch, asyncHandler(async (req, res) => {
  if (mongoose.connection.readyState !== 1) return res.status(503).json({ error: 'Database not connected' });
  const page = Math.max(1, parseInt(req.query.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 25));
  const filter = { archived: req.query.archived === 'true' };
  if (req.query.genre) filter.genre = String(req.query.genre);
  if (req.query.difficulty) filter.difficulty = String(req.query.difficulty);
  if (req.query.q) {
    const re = new RegExp(String(req.query.q).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    filter.$or = [{ gameId: re }, { title: re }, { coreMechanic: re }];
  }
  const cacheKey = `games:${page}:${limit}:${req.query.genre||''}:${req.query.difficulty||''}:${req.query.q||''}:${req.query.archived||'false'}`;
  const cached = MemCache.get(cacheKey);
  if (cached) return res.json(cached);
  const [total, items] = await Promise.all([
    Game.countDocuments(filter),
    Game.find(filter).sort({ gameId: 1 }).skip((page - 1) * limit).limit(limit).lean()
  ]);
  const payload = { ok: true, page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)), items };
  MemCache.set(cacheKey, payload, 30000);
  res.json(payload);
}));

app.get('/api/admin/dashboard', requireAdmin, rlDashboard, asyncHandler(async (_req, res) => {
  const [totalGames, totalTeams, totalMentors, latestAlloc, progressAgg] = await Promise.all([
    Game.countDocuments({ archived: false }),
    Team.countDocuments(),
    Mentor.countDocuments(),
    Allocation.findOne({ status: { $in: ['Published', 'Locked'] } }).sort({ createdAt: -1 }).select('version status').lean(),
    Team.aggregate([{ $group: { _id: '$progressStatus', count: { $sum: 1 } } }])
  ]);
  res.json({ ok: true, totalGames, totalTeams, totalMentors, publishedVersion: latestAlloc?.version || null, progressBreakdown: progressAgg });
}));

app.get('/api/admin/progress', requireAdmin, rlDashboard, asyncHandler(async (req, res) => {
  const page = Math.max(1, parseInt(req.query.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 50));
  const filter = {};
  if (req.query.mentor) filter.facultyMentor = String(req.query.mentor);
  if (req.query.department) filter.department = String(req.query.department);
  if (req.query.status) filter.progressStatus = String(req.query.status);
  const [total, items] = await Promise.all([
    Team.countDocuments(filter),
    Team.find(filter).select('-accessCodeHash').sort({ teamId: 1 }).skip((page - 1) * limit).limit(limit).lean()
  ]);
  res.json({ ok: true, page, limit, total, items });
}));

// Admin audit log & announcement endpoints
app.get('/api/admin/audit-logs', requireAdmin, rlDashboard, asyncHandler(async (req, res) => {
  const limit = Math.min(500, Math.max(1, parseInt(req.query.limit, 10) || 150));
  const logs = await AuditLog.find().sort({ createdAt: -1 }).limit(limit).lean();
  res.json({ ok: true, logs });
}));

app.get('/api/announcements', asyncHandler(async (req, res) => {
  if (mongoose.connection.readyState !== 1) return res.json({ ok: true, announcements: [] });
  const target = req.query.teamId ? ['ALL', normalizeTeamId(req.query.teamId)] : ['ALL'];
  const announcements = await Announcement.find({ target: { $in: target } }).sort({ createdAt: -1 }).limit(50).lean();
  res.json({ ok: true, announcements });
}));

app.post('/api/admin/announcements', requireAdmin, rlAdminSensitive, asyncHandler(async (req, res) => {
  const { title, body, priority, target, startDate, expiryDate } = req.body || {};
  if (!title || !body) return res.status(400).json({ error: 'Title and body required' });
  const doc = await Announcement.create({
    title: String(title).trim().slice(0, 200),
    body: String(body).trim().slice(0, 3000),
    priority: ['Normal', 'Important', 'Urgent'].includes(priority) ? priority : 'Normal',
    target: target ? (String(target).toUpperCase() === 'ALL' ? 'ALL' : normalizeTeamId(target)) : 'ALL',
    startDate: startDate ? new Date(startDate) : undefined,
    expiryDate: expiryDate ? new Date(expiryDate) : undefined
  });
  MemCache.invalidate('portal:');
  await recordAudit({ action: 'ANNOUNCEMENT', details: `Published announcement: ${doc.title}`, actor: req.user.username, actorRole: req.user.role, ip: req.ip });
  res.status(201).json({ ok: true, announcement: doc });
}));

app.delete('/api/admin/announcements/:id', requireAdmin, rlAdminSensitive, asyncHandler(async (req, res) => {
  await Announcement.findByIdAndDelete(req.params.id);
  MemCache.invalidate('portal:');
  res.json({ ok: true });
}));

// ============================================================================
// ADMIN AUTH & MANAGEMENT ROUTES (EXISTING PRESERVED + CSRF)
// ============================================================================
app.post('/api/auth/login', rlAuth, asyncHandler(async (req, res) => {
  const { username, password } = req.body || {};
  if (!username || !password) return res.status(400).json({ error: 'Username and password required' });
  const admin = await AdminUser.findOne({ username: String(username).trim() });
  if (!admin || !verifyPassword(String(password), admin.salt, admin.passwordHash)) {
    return res.status(401).json({ error: 'Invalid credentials' });
  }
  const { token, csrfToken } = issueSessionCookie(res, { username: admin.username, role: admin.role });
  await recordAudit({ action: 'ADMIN_LOGIN', details: `Admin ${admin.username} signed in`, actor: admin.username, actorRole: admin.role, ip: req.ip });
  res.json({ ok: true, username: admin.username, role: admin.role, csrfToken, token });
}));

app.get('/api/admin/mentors', requireAdmin, rlDashboard, asyncHandler(async (_req, res) => {
  const [mentors, teams] = await Promise.all([
    Mentor.find().select('-passwordHash -salt').sort({ displayName: 1 }).lean(),
    Team.find().select('teamId facultyMentor progressStatus completionPct').lean()
  ]);
  res.json({ ok: true, mentors, teams });
}));

app.post('/api/admin/mentors', requireAdmin, rlAdminSensitive, asyncHandler(async (req, res) => {
  const { displayName, department, initialPassword } = req.body || {};
  if (!displayName) return res.status(400).json({ error: 'displayName required' });
  const username = normalizeMentorUsername(displayName);
  const { salt, hash } = hashPassword(initialPassword || 'pass123');
  const doc = await Mentor.findOneAndUpdate(
    { username },
    { $setOnInsert: { username, displayName, department: department || '', passwordHash: hash, salt, mustChangePassword: true, active: true } },
    { upsert: true, new: true }
  ).select('-passwordHash -salt');
  await recordAudit({ action: 'MENTOR_CREATE', details: `Created mentor ${username}`, actor: req.user.username, actorRole: req.user.role, ip: req.ip });
  res.json({ ok: true, mentor: doc });
}));

app.patch('/api/admin/mentors/:username', requireAdmin, rlAdminSensitive, asyncHandler(async (req, res) => {
  const username = String(req.params.username || '').toLowerCase().trim();
  const { active, resetPassword, displayName, department } = req.body || {};
  const update = {};
  if (typeof active === 'boolean') update.active = active;
  if (displayName) update.displayName = displayName;
  if (department !== undefined) update.department = department;
  if (resetPassword) {
    const { salt, hash } = hashPassword('pass123');
    update.passwordHash = hash;
    update.salt = salt;
    update.mustChangePassword = true;
  }
  const mentor = await Mentor.findOneAndUpdate({ username }, { $set: update }, { new: true }).select('-passwordHash -salt');
  if (!mentor) return res.status(404).json({ error: 'Mentor not found' });
  await recordAudit({ action: 'MENTOR_UPDATE', details: `Updated mentor ${username}`, actor: req.user.username, actorRole: req.user.role, ip: req.ip });
  res.json({ ok: true, mentor });
}));

app.post('/api/admin/mentors/reassign', requireAdmin, rlAdminSensitive, asyncHandler(async (req, res) => {
  const teamId = normalizeTeamId(req.body?.teamId);
  const facultyMentor = String(req.body?.facultyMentor || '').trim();
  if (!teamId || !facultyMentor) return res.status(400).json({ error: 'teamId and facultyMentor required' });
  const team = await Team.findOneAndUpdate({ teamId }, { $set: { facultyMentor } }, { new: true });
  if (!team) return res.status(404).json({ error: 'Team not found' });
  await syncMentorsFromTeams();
  MemCache.invalidate(`portal:${teamId}`);
  MemCache.invalidate('mentorTeams:');
  await recordAudit({ action: 'MENTOR_REASSIGN', details: `Reassigned ${teamId} to ${facultyMentor}`, actor: req.user.username, actorRole: req.user.role, targetTeamId: teamId, ip: req.ip });
  res.json({ ok: true, team });
}));

// ============================================================================
// FACULTY MENTOR PORTAL ROUTES (EXISTING PRESERVED + SSE EVENT)
// ============================================================================
app.post('/api/mentor/login', rlAuth, asyncHandler(async (req, res) => {
  const username = String(req.body?.username || '').trim().toLowerCase();
  const password = String(req.body?.password || '');
  if (!username || !password) return res.status(400).json({ error: 'Username and password required' });
  const mentor = await Mentor.findOne({ username });
  if (!mentor || !mentor.active || !verifyPassword(password, mentor.salt, mentor.passwordHash)) {
    return res.status(401).json({ error: 'Invalid mentor credentials or inactive account' });
  }
  mentor.lastLoginAt = new Date();
  mentor.loginCount = (mentor.loginCount || 0) + 1;
  await mentor.save();

  const { token, csrfToken } = issueSessionCookie(res, {
    username: mentor.username,
    displayName: mentor.displayName,
    role: 'faculty_mentor'
  });
  await recordAudit({ action: 'MENTOR_LOGIN', details: `Mentor ${username} signed in`, actor: username, actorRole: 'faculty_mentor', ip: req.ip });
  res.json({ ok: true, username: mentor.username, displayName: mentor.displayName, mustChangePassword: mentor.mustChangePassword, csrfToken, token });
}));

app.post('/api/mentor/change-password', requireMentor, rlPassReset, asyncHandler(async (req, res) => {
  const { currentPassword, newPassword } = req.body || {};
  if (!newPassword || String(newPassword).length < 6) return res.status(400).json({ error: 'New password must be at least 6 characters' });
  const mentor = await Mentor.findOne({ username: req.user.username });
  if (!mentor || !verifyPassword(String(currentPassword || ''), mentor.salt, mentor.passwordHash)) {
    return res.status(401).json({ error: 'Current password is incorrect' });
  }
  const { salt, hash } = hashPassword(String(newPassword));
  mentor.passwordHash = hash;
  mentor.salt = salt;
  mentor.mustChangePassword = false;
  await mentor.save();
  await recordAudit({ action: 'MENTOR_PASSWORD_CHANGE', details: `Mentor ${mentor.username} changed password`, actor: mentor.username, actorRole: 'faculty_mentor', ip: req.ip });
  res.json({ ok: true });
}));

app.get('/api/mentor/teams', requireMentor, rlDashboard, asyncHandler(async (req, res) => {
  const cacheKey = `mentorTeams:${req.user.username}`;
  const cached = MemCache.get(cacheKey);
  if (cached) return res.json(cached);

  const cachedAlloc = MemCache.get('pubAlloc');
  const [mentor, fetchedAlloc] = await Promise.all([
    Mentor.findOne({ username: req.user.username }).select('username displayName mustChangePassword').lean(),
    cachedAlloc ? Promise.resolve(cachedAlloc) : Allocation.findOne({ status: { $in: ['Published', 'Locked'] } }).select('assignments').sort({ createdAt: -1 }).lean()
  ]);
  if (!mentor) return res.status(404).json({ error: 'Mentor not found' });
  if (fetchedAlloc && !cachedAlloc) MemCache.set('pubAlloc', fetchedAlloc, 60000);

  const teams = await Team.find({ facultyMentor: mentor.displayName }).select('-leaderContact -mentorMobile -accessCodeHash').sort({ teamId: 1 }).lean();
  const teamIdSet = new Set(teams.map(t => t.teamId));
  const assignments = fetchedAlloc ? fetchedAlloc.assignments.filter(a => teamIdSet.has(normalizeTeamId(a.teamId))).map(a => ({ ...a, allocationType: 'ORIGINAL' })) : [];
  const addAllocs = teams.length ? await AdditionalGameAllocation.find({ teamId: { $in: [...teamIdSet] } }).sort({ slotOrder: 1, gameId: 1 }).lean() : [];
  const combinedAssignments = [
    ...assignments,
    ...addAllocs.map(a => ({ gameId: a.gameId, teamId: a.teamId, allocationType: 'ADDITIONAL', source: a.source, slotOrder: a.slotOrder }))
  ];
  const gameIds = [...new Set(combinedAssignments.map(a => a.gameId))];
  const [gamesRaw, progressHistory] = await Promise.all([
    gameIds.length ? Game.find({ gameId: { $in: gameIds }, archived: false }).lean() : Promise.resolve([]),
    teams.length ? ProgressUpdate.find({ teamId: { $in: [...teamIdSet] } }).sort({ createdAt: -1 }).limit(100).lean() : Promise.resolve([])
  ]);
  const addIdSet = new Set(addAllocs.map(a => String(a.gameId || '').toUpperCase().trim()));
  const games = gamesRaw.map(g => ({ ...g, allocationType: addIdSet.has(String(g.gameId || '').toUpperCase().trim()) ? 'ADDITIONAL' : 'ORIGINAL' }));
  const payload = { ok: true, mentor: { username: mentor.username, displayName: mentor.displayName, mustChangePassword: mentor.mustChangePassword }, teams, assignments: combinedAssignments, games, progressHistory };
  MemCache.set(cacheKey, payload, 30000);
  res.json(payload);
}));

app.post('/api/mentor/progress', requireMentor, rlProgress, asyncHandler(async (req, res) => {
  const teamId = normalizeTeamId(req.body?.teamId);
  const { newStatus, newPct, remarks, feedback, reviewDate } = req.body || {};
  const validStatuses = ['Not Started', 'Planning', 'Development In Progress', 'Testing', 'Completed', 'Submitted'];
  if (newStatus && !validStatuses.includes(newStatus)) return res.status(400).json({ error: 'Invalid project status' });

  const mentor = await Mentor.findOne({ username: req.user.username }).lean();
  const team = await Team.findOne({ teamId });
  if (!team) return res.status(404).json({ error: 'Team not found' });
  if (team.facultyMentor !== mentor.displayName) {
    return res.status(403).json({ error: 'Forbidden: You can only update progress for your own assigned teams.' });
  }

  const pct = Math.min(100, Math.max(0, Number(newPct) || 0));
  const recentDup = await ProgressUpdate.findOne({
    teamId, mentorId: mentor.username, newStatus: newStatus || team.progressStatus, newPct: pct,
    createdAt: { $gte: new Date(Date.now() - 5000) }
  }).lean();
  if (recentDup) return res.json({ ok: true, deduplicated: true, update: recentDup, team });

  const updateRecord = await ProgressUpdate.create({
    teamId, mentorId: mentor.username, mentorName: mentor.displayName,
    previousStatus: team.progressStatus, newStatus: newStatus || team.progressStatus,
    previousPct: team.completionPct || 0, newPct: pct,
    remarks: remarks || '', feedback: feedback || '', reviewDate: reviewDate || new Date().toISOString().slice(0, 10)
  });
  team.progressStatus = updateRecord.newStatus;
  team.completionPct = pct;
  team.progressRemarks = remarks || '';
  team.lastProgressUpdate = new Date();
  await team.save();
  MemCache.invalidate(`portal:${teamId}`);
  MemCache.invalidate(`mentorTeams:`);

  await emitMonitoringEvent('faculty_progress_updated', {
    teamId,
    progressStatus: team.progressStatus,
    completionPct: team.completionPct,
    mentorName: mentor.displayName
  });

  res.json({ ok: true, update: updateRecord, team });
}));

// ============================================================================
// PUBLIC TEAM GAME LOOKUP PORTAL (EXISTING PRESERVED)
// ============================================================================
app.get('/api/portal/team/:teamId', rlSearch, asyncHandler(async (req, res) => {
  if (mongoose.connection.readyState !== 1) return res.status(503).json({ error: 'Database not connected' });
  const teamId = normalizeTeamId(req.params.teamId);
  if (!/^T\d{3}$/.test(teamId)) return res.status(400).json({ error: 'Invalid Team ID format (expected e.g. T001)' });

  const cached = MemCache.get(`portal:${teamId}`);
  if (cached) return res.json(cached);

  const team = await Team.findOne({ teamId }).select('-leaderContact -mentorMobile -accessCodeHash').lean();
  if (!team) return res.status(404).json({ error: `Team ${teamId} not found in roster.` });

  let published = MemCache.get('pubAlloc');
  if (!published) {
    published = await Allocation.findOne({ status: { $in: ['Published', 'Locked'] } }).sort({ createdAt: -1 }).lean();
    if (published) MemCache.set('pubAlloc', published, 60000);
  }
  const [progressHistory, announcements] = await Promise.all([
    ProgressUpdate.find({ teamId }).sort({ createdAt: -1 }).limit(20).lean(),
    Announcement.find({ target: { $in: ['ALL', teamId] } }).sort({ createdAt: -1 }).limit(20).lean()
  ]);

  if (!published) {
    const p0 = { team, published: false, games: [], announcements, progressHistory };
    MemCache.set(`portal:${teamId}`, p0, 15000);
    return res.json(p0);
  }
  const myOrigIds = published.assignments.filter(a => normalizeTeamId(a.teamId) === teamId).map(a => String(a.gameId || '').toUpperCase().trim());
  const addAllocs = await AdditionalGameAllocation.find({ teamId }).sort({ slotOrder: 1, gameId: 1 }).lean();
  const myAddIds = addAllocs.map(a => String(a.gameId || '').toUpperCase().trim());
  const allIds = [...new Set([...myOrigIds, ...myAddIds])];
  const gameDocs = allIds.length ? await Game.find({ gameId: { $in: allIds }, archived: false }).lean() : [];
  const gameMap = new Map(gameDocs.map(g => [String(g.gameId || '').toUpperCase().trim(), g]));
  const origSet = new Set(myOrigIds);
  const originalGames = myOrigIds.map(id => gameMap.get(id)).filter(Boolean).map(g => ({ ...g, allocationType: 'ORIGINAL' }));
  const additionalGames = myAddIds.filter(id => !origSet.has(id)).map(id => gameMap.get(id)).filter(Boolean).map(g => ({ ...g, allocationType: 'ADDITIONAL' }));
  const games = [...originalGames, ...additionalGames];
  const payload = { team, published: true, games, originalGames, additionalGames, announcements, progressHistory };
  MemCache.set(`portal:${teamId}`, payload, 30000);
  res.json(payload);
}));

// ============================================================================
// ADMIN IMPORT & PUBLISH (EXISTING PRESERVED)
// ============================================================================
app.patch('/api/admin/teams/:teamId', requireAdmin, rlAdminSensitive, asyncHandler(async (req, res) => {
  const teamId = normalizeTeamId(req.params.teamId);
  if (!/^T\d{3}$/.test(teamId)) return res.status(400).json({ error: 'Invalid Team ID' });
  const team = await Team.findOne({ teamId });
  if (!team) return res.status(404).json({ error: `Team ${teamId} not found` });

  const leaderName = String(req.body?.leaderName ?? team.leaderName).trim().slice(0, 160);
  const registerNumber = String(req.body?.registerNumber ?? team.registerNumber).trim().toUpperCase().slice(0, 40);
  const department = String(req.body?.department ?? team.department).trim().slice(0, 80);
  const facultyMentor = String(req.body?.facultyMentor ?? team.facultyMentor).trim().slice(0, 160);

  const regChanged = registerNumber && registerNumber !== String(team.registerNumber || '').trim().toUpperCase();
  team.leaderName = leaderName;
  team.registerNumber = registerNumber;
  team.department = department;
  team.facultyMentor = facultyMentor;
  await team.save();

  const acctUpdate = {
    $set: {
      leaderName,
      registerNumber,
      failedLoginAttempts: 0,
      lockedUntil: null,
      ...(regChanged ? { activated: false, passwordHash: '', salt: '' } : {})
    }
  };
  await TeamLeaderAccount.updateOne({ teamId }, acctUpdate);
  MemCache.invalidate(`portal:${teamId}`);
  MemCache.invalidate(`mentorTeams:`);

  await AuditLog.create({
    action: 'ADMIN_TEAM_EDIT',
    details: `Updated ${teamId}: ${leaderName}, Reg=${registerNumber}, Dept=${department}, Mentor=${facultyMentor}`,
    actor: req.user?.username || 'admin',
    actorRole: 'admin',
    targetTeamId: teamId,
    ip: req.ip
  });

  res.json({ ok: true, team });
}));

app.post('/api/admin/import/teams', requireAdmin, rlImport, asyncHandler(async (req, res) => {
  const incoming = Array.isArray(req.body?.teams) ? req.body.teams : [];
  const seen = new Set(); const duplicateIds = []; const failedRecords = []; const validOps = [];
  for (const raw of incoming) {
    const teamId = normalizeTeamId(raw.teamId || raw.teamNumber);
    if (!/^T\d{3}$/.test(teamId) || !raw.leaderName) { failedRecords.push({ reason: 'Invalid teamId or leaderName' }); continue; }
    if (seen.has(teamId)) { duplicateIds.push(teamId); continue; }
    seen.add(teamId);
    validOps.push({
      updateOne: {
        filter: { teamId },
        update: { $set: { teamId, department: raw.department || '', classSheet: raw.classSheet || '', leaderName: raw.leaderName || '', registerNumber: raw.registerNumber || '', leaderClass: raw.leaderClass || '', leaderContact: raw.leaderContact || '-', facultyMentor: raw.facultyMentor || '', mentorMobile: raw.mentorMobile || '-' } },
        upsert: true
      }
    });
  }
  if (validOps.length > 0) {
    await Team.bulkWrite(validOps);
    await syncMentorsFromTeams();
    await syncHodsFromTeams();
    for (const tid of seen) {
      await ensureWorkspaceForTeam(tid);
    }
  }
  const expected = Array.from({ length: 263 }, (_, i) => 'T' + String(i + 1).padStart(3, '0'));
  res.json({ ok: true, stats: { totalExtracted: incoming.length, importedCount: validOps.length, failedCount: failedRecords.length, duplicateCount: duplicateIds.length, missingTeamIds: expected.filter(id => !seen.has(id)) } });
}));

app.post('/api/admin/import/games', requireAdmin, rlImport, asyncHandler(async (req, res) => {
  const incoming = Array.isArray(req.body?.games) ? req.body.games : [];
  const ops = incoming.filter(g => g.gameId && g.title).map(g => ({ updateOne: { filter: { gameId: String(g.gameId).trim() }, update: { $set: { ...g, gameId: String(g.gameId).trim() } }, upsert: true } }));
  if (ops.length > 0) await Game.bulkWrite(ops);
  MemCache.invalidate('games:');
  res.json({ ok: true, importedCount: ops.length });
}));

app.post('/api/admin/allocations/publish', requireAdmin, rlAdminSensitive, asyncHandler(async (req, res) => {
  const { version, seed, assignments, teamMeta, sixGameTeams } = req.body || {};
  if (!version) return res.status(400).json({ error: 'Allocation version required' });
  const existingVer = await Allocation.findOne({ version, status: { $in: ['Published', 'Locked'] } }).lean();
  if (existingVer) return res.status(409).json({ error: `Allocation ${version} is already published.` });

  const [teams, games] = await Promise.all([Team.find().lean(), Game.find().lean()]);
  const normalizedAssignments = (assignments || []).map(a => ({ ...a, teamId: normalizeTeamId(a.teamId || a.teamNumber) }));
  const check = validateAllocationIntegrity(normalizedAssignments, teams, games);
  if (!check.ok) return res.status(400).json({ error: check.error });
  const doc = await Allocation.create({ version, seed, status: 'Published', assignments: normalizedAssignments, teamMeta, sixGameTeams, createdBy: req.user.username });
  MemCache.invalidate();
  await recordAudit({ action: 'ALLOC_PUBLISH', details: `Published ${version}`, actor: req.user.username, actorRole: req.user.role, ip: req.ip });
  res.json({ ok: true, id: doc._id });
}));

// ============================================================================
// NEW MONITORING PLATFORM MODULAR ROUTES (PHASES 2–10)
// ============================================================================
app.use(createAuthRouter({ rlAuth, rlPassReset, rlAdminSensitive }));
app.use(createWorkspaceRouter());
app.use(createGitHubRouter());
app.use(createSubmissionRouter());
app.use(createMonitoringRouter());
app.use(createEvaluationRouter());
app.use(createHodRouter({ rlAuth, rlPassReset, rlAdminSensitive, rlDashboard }));
app.use(createObserverRouter({ rlAuth, rlDashboard }));
app.use(createAssistantRouter());
app.use(createPromptsRouter());
app.use(createAdditionalGamesRouter({ rlAdminSensitive, rlDashboard, rlImport, memCache: MemCache }));

// Centralized Error Handler (never leaks stack traces in production)
app.use((err, req, res, _next) => {
  if (err && err.code === 'LIMIT_FILE_SIZE') {
    return res.status(413).json({ error: 'Uploaded file exceeds maximum allowed size limit', requestId: req.requestId });
  }
  if (err && err.name === 'MulterError') {
    return res.status(400).json({ error: `File upload error: ${err.message}`, requestId: req.requestId });
  }
  console.error(JSON.stringify({ ts: new Date().toISOString(), requestId: req.requestId, error: err.message }));
  const status = err.status || (err.message === 'Not allowed by CORS' ? 403 : 500);
  res.status(status).json({
    error: process.env.NODE_ENV === 'production' && status === 500 ? 'Internal server error' : err.message,
    requestId: req.requestId
  });
});

let httpServer = null;
async function start() {
  if (process.env.MONGODB_URI) {
    await mongoose.connect(process.env.MONGODB_URI, {
      maxPoolSize: 25,
      minPoolSize: 5,
      serverSelectionTimeoutMS: 5000,
      socketTimeoutMS: 20000
    });
    console.log('Connected to MongoDB Atlas (pool 5-25)');
    await ensureDefaultRubric().catch(e => console.warn('Rubric check skipped:', e.message));
    await migrateGitHubRepositories().catch(e => console.warn('GitHub multi-repo migration check skipped:', e.message));
    await syncHodsFromTeams().catch(e => console.warn('HOD sync check skipped:', e.message));
    await syncDefaultObserver().catch(e => console.warn('Observer sync check skipped:', e.message));
  } else {
    console.log('MONGODB_URI not set — running static server + API scaffold');
  }
  try {
    const info = getDatasetInfo();
    console.log(`Prompts dataset loaded: ${info.file} (${info.gameCount} games, ${info.totalPrompts} prompts)`);
  } catch (e) {
    console.warn('Prompts dataset warning:', e.message);
  }
  httpServer = app.listen(PORT, () => console.log(`GAMEHUB Server listening on http://localhost:${PORT}`));
}

async function shutdown(sig) {
  console.log(`Received ${sig}, shutting down gracefully...`);
  if (httpServer) await new Promise(r => httpServer.close(r));
  if (mongoose.connection.readyState === 1) await mongoose.disconnect();
  process.exit(0);
}
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));

start().catch(err => { console.error(err); process.exit(1); });
