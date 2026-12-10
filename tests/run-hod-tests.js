const assert = require('assert');
const path = require('path');
const { spawn } = require('child_process');
require('../server/node_modules/dotenv').config({ path: path.resolve(__dirname, '../server/.env') });
const mongoose = require('../server/node_modules/mongoose');
const { Team, HodUser } = require('../server/models');
const { hashPassword } = require('../server/middleware/auth');

const PORT = 4203;
const BASE = `http://127.0.0.1:${PORT}`;

async function waitForServer(timeoutMs = 15000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const r = await fetch(`${BASE}/api/health`);
      if (r.ok) return;
    } catch { /* wait */ }
    await new Promise(r => setTimeout(r, 250));
  }
  throw new Error('Server did not start in time');
}

async function req(p, opts = {}) {
  const res = await fetch(`${BASE}${p}`, opts);
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch { json = null; }
  return { status: res.status, text, json };
}

(async () => {
  const results = [];
  const pass = (name, detail) => results.push({ name, status: 'PASS', detail });

  let serverProc = null;
  const customTestUser = 'hod.testaids';

  try {
    await mongoose.connect(process.env.MONGODB_URI);

    // Ensure clean baseline for test accounts
    const { salt, hash } = hashPassword('hod123');
    await HodUser.updateOne(
      { username: 'hod.aids' },
      { $set: { displayName: 'HOD — AIDS', department: 'AIDS', passwordHash: hash, salt, mustChangePassword: true, active: true } },
      { upsert: true }
    );
    await HodUser.deleteOne({ username: customTestUser });

    const [aidsCount, aimlCount, csdaCount, sampleAids, sampleAiml] = await Promise.all([
      Team.countDocuments({ department: 'AIDS' }),
      Team.countDocuments({ department: 'AIML' }),
      Team.countDocuments({ department: 'CSDA' }),
      Team.findOne({ department: 'AIDS' }).sort({ teamId: 1 }).lean(),
      Team.findOne({ department: 'AIML' }).sort({ teamId: 1 }).lean()
    ]);

    serverProc = spawn('node', [path.resolve(__dirname, '../server/server.js')], {
      cwd: path.resolve(__dirname, '..'),
      env: { ...process.env, PORT: String(PORT), RL_AUTH_MAX: '200', RL_STANDARD_MAX: '500' },
      stdio: 'pipe'
    });
    await waitForServer();

    // 1. Public department listing & auth guard checks
    const deptsRes = await req('/api/hod/departments');
    assert.strictEqual(deptsRes.status, 200);
    const deptNames = (deptsRes.json.departments || []).map(d => d.department);
    assert(deptNames.includes('AIDS') && deptNames.includes('AIML') && deptNames.includes('CSDA') && deptNames.includes('DS & CC'));

    const unauthOv = await req('/api/hod/overview');
    assert.strictEqual(unauthOv.status, 401);
    const unauthAdminHod = await req('/api/admin/hods');
    assert.strictEqual(unauthAdminHod.status, 401);
    pass('Auto-synced department HOD directory & 401 guards', `Depts: ${deptNames.join(', ')}`);

    // 2. HOD Login & Password Change
    const badLogin = await req('/api/hod/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'hod.aids', password: 'wrong' })
    });
    assert.strictEqual(badLogin.status, 401);

    const loginAids = await req('/api/hod/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'hod.aids', password: 'hod123' })
    });
    assert.strictEqual(loginAids.status, 200);
    assert.strictEqual(loginAids.json.department, 'AIDS');
    assert.strictEqual(loginAids.json.mustChangePassword, true);
    const aidsToken = loginAids.json.token;

    const chgRes = await req('/api/hod/change-password', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${aidsToken}` },
      body: JSON.stringify({ currentPassword: 'hod123', newPassword: 'newHodPass99' })
    });
    assert.strictEqual(chgRes.status, 200);

    const loginAids2 = await req('/api/hod/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'hod.aids', password: 'newHodPass99' })
    });
    assert.strictEqual(loginAids2.status, 200);
    assert.strictEqual(loginAids2.json.mustChangePassword, false);
    pass('HOD login & forced password change', 'hod.aids authenticated & updated password');

    // 3. Department-scoped overview, teams, mentors, github, submissions, evaluations
    const aidsHeaders = { Authorization: `Bearer ${loginAids2.json.token}` };
    const ovAids = await req('/api/hod/overview', { headers: aidsHeaders });
    assert.strictEqual(ovAids.status, 200);
    assert.strictEqual(ovAids.json.overview.totalTeams, aidsCount);

    const teamsAids = await req('/api/hod/teams', { headers: aidsHeaders });
    assert.strictEqual(teamsAids.status, 200);
    assert.strictEqual(teamsAids.json.total, aidsCount);
    assert(teamsAids.json.teams.every(t => t.department === 'AIDS'));

    const mentorsAids = await req('/api/hod/mentors', { headers: aidsHeaders });
    assert.strictEqual(mentorsAids.status, 200);
    assert(mentorsAids.json.mentors.length > 0);

    const ghAids = await req('/api/hod/github/activity', { headers: aidsHeaders });
    assert.strictEqual(ghAids.status, 200);
    assert.strictEqual(ghAids.json.teamSummary.length, aidsCount);

    const subAids = await req('/api/hod/submissions', { headers: aidsHeaders });
    assert.strictEqual(subAids.status, 200);
    const evalAids = await req('/api/hod/evaluations', { headers: aidsHeaders });
    assert.strictEqual(evalAids.status, 200);
    assert.strictEqual(evalAids.json.stats.totalTeams, aidsCount);
    pass('Department-scoped HOD APIs (AIDS)', `Teams=${aidsCount}, Mentors=${mentorsAids.json.mentors.length}`);

    // 4. Cross-department isolation (AIDS HOD vs AIML & CSDA)
    const loginCsda = await req('/api/hod/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'hod.csda', password: 'hod123' })
    });
    assert.strictEqual(loginCsda.status, 200);
    assert.strictEqual(loginCsda.json.department, 'CSDA');
    const teamsCsda = await req('/api/hod/teams', { headers: { Authorization: `Bearer ${loginCsda.json.token}` } });
    assert.strictEqual(teamsCsda.status, 200);
    assert.strictEqual(teamsCsda.json.total, csdaCount);
    assert(teamsCsda.json.teams.every(t => t.department === 'CSDA'));

    // AIDS HOD CAN inspect AIDS team workspace
    const ownWs = await req(`/api/teams/${sampleAids.teamId}/workspace`, { headers: aidsHeaders });
    assert.strictEqual(ownWs.status, 200);

    // AIDS HOD gets 403 on AIML team workspace & admin routes
    const crossWs = await req(`/api/teams/${sampleAiml.teamId}/workspace`, { headers: aidsHeaders });
    assert.strictEqual(crossWs.status, 403);
    const hodAdminAttempt = await req('/api/admin/hods', { headers: aidsHeaders });
    assert.strictEqual(hodAdminAttempt.status, 401);
    pass('Strict cross-department isolation & privilege boundary', `AIDS(${aidsCount}) / CSDA(${csdaCount}) / AIML(${aimlCount}) isolated, cross-dept 403`);

    // 5. Admin HOD management (create, deactivate/reactivate, reset password)
    const adminLogin = await req('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'admin', password: process.env.ADMIN_INIT_PASSWORD || 'admin103' })
    });
    assert.strictEqual(adminLogin.status, 200);
    const admHeaders = { 'Content-Type': 'application/json', Authorization: `Bearer ${adminLogin.json.token}` };

    const admList = await req('/api/admin/hods', { headers: admHeaders });
    assert.strictEqual(admList.status, 200);
    assert(admList.json.hods.length >= 4);

    const createRes = await req('/api/admin/hods', {
      method: 'POST',
      headers: admHeaders,
      body: JSON.stringify({ department: 'AIDS', displayName: 'Test Dept Co-HOD', username: customTestUser })
    });
    assert.strictEqual(createRes.status, 201);

    const deactRes = await req(`/api/admin/hods/${customTestUser}`, {
      method: 'PATCH',
      headers: admHeaders,
      body: JSON.stringify({ active: false })
    });
    assert.strictEqual(deactRes.status, 200);
    const blockedDeact = await req('/api/hod/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: customTestUser, password: 'hod123' })
    });
    assert.strictEqual(blockedDeact.status, 401);

    // Reset hod.aids password back to default
    const resetRes = await req('/api/admin/hods/hod.aids', {
      method: 'PATCH',
      headers: admHeaders,
      body: JSON.stringify({ resetPassword: true })
    });
    assert.strictEqual(resetRes.status, 200);
    assert.strictEqual(resetRes.json.hod.mustChangePassword, true);
    pass('Admin HOD account management (list, create, deactivate, reset)', 'All lifecycle operations verified');

    console.table(results);
    console.log('\nALL 5/5 HOD DEPARTMENT PORTAL TESTS PASSED.');
  } finally {
    if (serverProc) serverProc.kill();
    await HodUser.deleteOne({ username: customTestUser }).catch(() => {});
    // Restore hod.aids to clean initial state
    const { salt, hash } = hashPassword('hod123');
    await HodUser.updateOne(
      { username: 'hod.aids' },
      { $set: { passwordHash: hash, salt, mustChangePassword: true, active: true } }
    ).catch(() => {});
    await mongoose.disconnect().catch(() => {});
  }
})();
