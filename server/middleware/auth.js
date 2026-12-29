const crypto = require('crypto');
const { Team, Mentor, HodUser, ObserverUser, TeamLeaderAccount } = require('../models');

const SESSION_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');
if (process.env.NODE_ENV === 'production' && !process.env.SESSION_SECRET) {
  console.warn('SECURITY WARNING: SESSION_SECRET env var is missing in production; ephemeral key generated.');
}

function hashPassword(password, salt = crypto.randomBytes(16).toString('hex')) {
  const hash = crypto.scryptSync(String(password), salt, 64).toString('hex');
  return { salt, hash };
}

function verifyPassword(password, salt, expectedHash) {
  if (!password || !salt || !expectedHash) return false;
  const hash = crypto.scryptSync(String(password), salt, 64).toString('hex');
  const bufA = Buffer.from(hash, 'hex');
  const bufB = Buffer.from(expectedHash, 'hex');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function hashTokenSha256(raw) {
  return crypto.createHash('sha256').update(String(raw)).digest('hex');
}

function timingSafeHexEqual(hexA, hexB) {
  if (!hexA || !hexB || hexA.length !== hexB.length) return false;
  try {
    return crypto.timingSafeEqual(Buffer.from(hexA, 'hex'), Buffer.from(hexB, 'hex'));
  } catch {
    return false;
  }
}

function signToken(payload) {
  const data = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(data).digest('base64url');
  return `${data}.${sig}`;
}

function verifyToken(token) {
  try {
    if (!token || typeof token !== 'string' || !token.includes('.')) return null;
    const [data, sig] = token.split('.');
    if (!data || !sig) return null;
    const expected = crypto.createHmac('sha256', SESSION_SECRET).update(data).digest('base64url');
    if (sig.length !== expected.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return null;
    const parsed = JSON.parse(Buffer.from(data, 'base64url').toString('utf8'));
    if (parsed.exp && Date.now() > parsed.exp) return null;
    return parsed;
  } catch {
    return null;
  }
}

function deriveCsrfToken(sessionToken) {
  const base = sessionToken ? String(sessionToken) : 'anonymous-csrf-seed';
  return crypto.createHmac('sha256', SESSION_SECRET).update(`csrf:${base}`).digest('base64url');
}

function getRawToken(req) {
  const cookieToken = req.cookies?.gh_session;
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    return authHeader.slice(7).trim();
  }
  return cookieToken || '';
}

function getSessionUser(req) {
  const token = getRawToken(req);
  return verifyToken(token);
}

function cookieOptions() {
  const isProd = process.env.NODE_ENV === 'production';
  return {
    httpOnly: true,
    sameSite: isProd ? 'none' : 'lax',
    secure: isProd,
    maxAge: 8 * 3600 * 1000,
    path: '/'
  };
}

function issueSessionCookie(res, payload) {
  const token = signToken({ ...payload, exp: payload.exp || (Date.now() + 8 * 3600 * 1000) });
  res.cookie('gh_session', token, cookieOptions());
  return { token, csrfToken: deriveCsrfToken(token) };
}

function clearSessionCookie(res) {
  const opts = cookieOptions();
  delete opts.maxAge;
  res.clearCookie('gh_session', opts);
}

const CSRF_EXEMPT_PATHS = new Set([
  '/api/auth/login',
  '/api/mentor/login',
  '/api/hod/login',
  '/api/observer/login',
  '/api/team/auth/login',
  '/api/team/auth/activate',
  '/api/github/webhook'
]);

function csrfProtection(allowedOrigins = []) {
  return (req, res, next) => {
    const method = req.method.toUpperCase();
    if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') return next();
    const fullPath = `${req.baseUrl || ''}${req.path}`;
    if (CSRF_EXEMPT_PATHS.has(fullPath) || CSRF_EXEMPT_PATHS.has(req.path)) return next();

    const hasCookieSession = Boolean(req.cookies?.gh_session);
    const hasBearer = Boolean(req.headers.authorization && req.headers.authorization.startsWith('Bearer '));
    const origin = req.headers.origin;
    const selfOrigin = req.get('host') ? `${req.protocol}://${req.get('host')}` : '';

    if (origin && allowedOrigins.length > 0 && !allowedOrigins.includes(origin) && origin !== selfOrigin) {
      return res.status(403).json({ error: 'Forbidden: Origin not allowed', code: 'CSRF_ORIGIN_DENIED' });
    }

    // Require CSRF token whenever cookie-auth is used from a browser origin (or when X-CSRF-Token is supplied)
    const sentCsrf = req.headers['x-csrf-token'];
    if (hasCookieSession && !hasBearer && (origin || req.headers.referer || sentCsrf !== undefined)) {
      const expected = deriveCsrfToken(req.cookies.gh_session);
      if (!sentCsrf || typeof sentCsrf !== 'string' || sentCsrf.length !== expected.length ||
          !crypto.timingSafeEqual(Buffer.from(sentCsrf), Buffer.from(expected))) {
        return res.status(403).json({ error: 'Invalid or missing CSRF token', code: 'CSRF_INVALID' });
      }
    }
    next();
  };
}

async function resolveVerifiedUser(req) {
  const user = getSessionUser(req);
  if (!user) return null;
  if (user.role === 'team_leader') {
    const acct = await TeamLeaderAccount.findOne({ teamId: user.teamId })
      .select('_id active activated tokenVersion teamId username leaderName')
      .lean();
    if (!acct || !acct.active || !acct.activated || (acct.tokenVersion || 0) !== (user.tokenVersion || 0)) {
      return null;
    }
    return { ...user, userId: acct._id, teamId: acct.teamId, leaderName: acct.leaderName, username: acct.username };
  }
  if (user.role === 'faculty_mentor') {
    const mentor = await Mentor.findOne({ username: user.username }).select('active displayName username').lean();
    if (!mentor || !mentor.active) return null;
    return { ...user, displayName: mentor.displayName, username: mentor.username };
  }
  if (user.role === 'hod') {
    const hod = await HodUser.findOne({ username: user.username }).select('active displayName username department').lean();
    if (!hod || !hod.active) return null;
    return { ...user, displayName: hod.displayName, username: hod.username, department: hod.department };
  }
  if (user.role === 'observer') {
    const obs = await ObserverUser.findOne({ username: user.username }).select('active displayName username').lean();
    if (!obs || !obs.active) return null;
    return { ...user, displayName: obs.displayName, username: obs.username };
  }
  return user;
}

function requireAuth(req, res, next) {
  resolveVerifiedUser(req).then(user => {
    if (!user) return res.status(401).json({ error: 'Unauthorized: Valid session required' });
    req.user = user;
    next();
  }).catch(next);
}

function requireAdmin(req, res, next) {
  const user = getSessionUser(req);
  if (!user) {
    return res.status(401).json({ error: 'Unauthorized: Administrator role required' });
  }
  if (!['admin', 'superadmin'].includes(user.role)) {
    return res.status(403).json({ error: 'Forbidden: Administrator role required' });
  }
  req.user = user;
  next();
}

function requireMentor(req, res, next) {
  resolveVerifiedUser(req).then(user => {
    if (!user) {
      return res.status(401).json({ error: 'Unauthorized: Faculty Mentor role required' });
    }
    if (user.role !== 'faculty_mentor') {
      return res.status(403).json({ error: 'Forbidden: Faculty Mentor role required' });
    }
    req.user = user;
    next();
  }).catch(next);
}

function requireHod(req, res, next) {
  resolveVerifiedUser(req).then(user => {
    if (!user) {
      return res.status(401).json({ error: 'Unauthorized: Department HOD role required' });
    }
    if (user.role !== 'hod' || !user.department) {
      return res.status(403).json({ error: 'Forbidden: Department HOD role required' });
    }
    req.user = user;
    req.hodDepartment = user.department;
    next();
  }).catch(next);
}

function requireObserver(req, res, next) {
  resolveVerifiedUser(req).then(user => {
    if (!user) {
      return res.status(401).json({ error: 'Unauthorized: Observer role required' });
    }
    if (user.role !== 'observer') {
      return res.status(403).json({ error: 'Forbidden: Observer role required' });
    }
    req.user = user;
    next();
  }).catch(next);
}

function requireTeamLeader(req, res, next) {
  resolveVerifiedUser(req).then(user => {
    if (!user) {
      return res.status(401).json({ error: 'Unauthorized: Authenticated Team Leader role required' });
    }
    if (user.role !== 'team_leader' || !user.teamId) {
      return res.status(403).json({ error: 'Forbidden: Authenticated Team Leader role required' });
    }
    req.user = user;
    req.teamId = user.teamId; // Always derived strictly from session
    next();
  }).catch(next);
}

async function authorizeTeamAccess(user, targetTeamId, { allowAdmin = true, allowMentor = true, allowHod = true, allowLeader = true } = {}) {
  const teamId = String(targetTeamId || '').toUpperCase().trim();
  if (!user || !teamId) return { ok: false, status: 401, error: 'Unauthorized' };

  if (['admin', 'superadmin'].includes(user.role)) {
    if (!allowAdmin) return { ok: false, status: 403, error: 'Forbidden' };
    if (user.role === 'admin' && user.department) {
      const team = await Team.findOne({ teamId }).select('department').lean();
      if (!team) return { ok: false, status: 404, error: 'Team not found' };
      if (team.department && team.department !== user.department) {
        return { ok: false, status: 403, error: 'Forbidden: Team is outside your department' };
      }
      return { ok: true, teamId, team };
    }
    return { ok: true, teamId };
  }
  if (user.role === 'team_leader') {
    if (!allowLeader || user.teamId !== teamId) {
      return { ok: false, status: 403, error: 'Forbidden: Team isolation violation' };
    }
    return { ok: true, teamId };
  }
  if (user.role === 'faculty_mentor') {
    if (!allowMentor) return { ok: false, status: 403, error: 'Forbidden: Team leader or admin access required' };
    const team = await Team.findOne({ teamId }).select('facultyMentor mentorUsername').lean();
    if (!team) return { ok: false, status: 404, error: 'Team not found' };
    const matchesMentor = (team.mentorUsername && user.username && team.mentorUsername === user.username)
      || (team.facultyMentor && user.displayName && team.facultyMentor === user.displayName);
    if (!matchesMentor) {
      return { ok: false, status: 403, error: 'Forbidden: Team is not assigned to you' };
    }
    return { ok: true, teamId, team };
  }
  if (user.role === 'hod') {
    if (!allowHod) return { ok: false, status: 403, error: 'Forbidden: Access denied for HOD role' };
    const team = await Team.findOne({ teamId }).select('department').lean();
    if (!team) return { ok: false, status: 404, error: 'Team not found' };
    if (String(team.department || '').trim() !== String(user.department || '').trim()) {
      return { ok: false, status: 403, error: `Forbidden: Team belongs to ${team.department}, outside your department (${user.department})` };
    }
    return { ok: true, teamId, team };
  }
  return { ok: false, status: 403, error: 'Forbidden' };
}

function buildMentorTeamFilter(user) {
  const or = [];
  if (user?.username) or.push({ mentorUsername: user.username });
  if (user?.displayName) or.push({ facultyMentor: user.displayName });
  return or.length > 0 ? { $or: or } : { _id: null };
}

function getScopedTeamFilter(user) {
  if (!user) return { _id: null };
  if (user.role === 'superadmin') return {};
  if (user.role === 'admin') {
    return user.department ? { department: user.department } : {};
  }
  if (user.role === 'faculty_mentor') {
    return buildMentorTeamFilter(user);
  }
  if (user.role === 'team_leader' && user.teamId) {
    return { teamId: user.teamId };
  }
  return { _id: null };
}

module.exports = {
  SESSION_SECRET,
  hashPassword,
  verifyPassword,
  hashTokenSha256,
  timingSafeHexEqual,
  signToken,
  verifyToken,
  deriveCsrfToken,
  getRawToken,
  getSessionUser,
  issueSessionCookie,
  clearSessionCookie,
  csrfProtection,
  resolveVerifiedUser,
  requireAuth,
  requireAdmin,
  requireMentor,
  requireHod,
  requireObserver,
  requireTeamLeader,
  authorizeTeamAccess,
  buildMentorTeamFilter,
  getScopedTeamFilter
};
