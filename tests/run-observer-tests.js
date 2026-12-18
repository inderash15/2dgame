const assert = require('assert');
const path = require('path');
const { spawn } = require('child_process');
require('../server/node_modules/dotenv').config({ path: path.resolve(__dirname, '../server/.env') });

const PORT = 4204;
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

  const serverProc = spawn('node', [path.resolve(__dirname, '../server/server.js')], {
    cwd: path.resolve(__dirname, '..'),
    env: { ...process.env, PORT: String(PORT), RL_AUTH_MAX: '200', RL_STANDARD_MAX: '500' },
    stdio: 'pipe'
  });

  try {
    await waitForServer();

    // 1. Unauthenticated 401 checks
    for (const p of ['/api/observer/git-activity', '/api/observer/submissions', '/api/observer/teams']) {
      const r = await req(p);
      assert.strictEqual(r.status, 401, `Expected 401 on ${p}, got ${r.status}`);
    }
    pass('Unauthenticated 401 guards on Observer routes', 'All 3 routes rejected unauth');

    // 2. Observer login
    const badLogin = await req('/api/observer/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'observer', password: 'wrong' })
    });
    assert.strictEqual(badLogin.status, 401);

    const loginRes = await req('/api/observer/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'observer', password: process.env.OBSERVER_INIT_PASSWORD || 'observer123' })
    });
    assert.strictEqual(loginRes.status, 200);
    assert.strictEqual(loginRes.json.role, 'observer');
    const obsHeaders = { Authorization: `Bearer ${loginRes.json.token}` };
    pass('Observer login & token issuance', 'Authenticated as observer');

    // 3. Allowed 3 read-only modules & zero PII check
    const [gitRes, subRes, teamsRes] = await Promise.all([
      req('/api/observer/git-activity', { headers: obsHeaders }),
      req('/api/observer/submissions', { headers: obsHeaders }),
      req('/api/observer/teams', { headers: obsHeaders })
    ]);
    assert.strictEqual(gitRes.status, 200);
    assert.strictEqual(subRes.status, 200);
    assert.strictEqual(teamsRes.status, 200);
    assert(teamsRes.json.summary.totalTeams > 0);
    assert((subRes.json.summary.totalGamesSubmitted + subRes.json.summary.totalPendingSubmissions) === teamsRes.json.summary.totalTeams);

    const [stuRes, tmDetRes, comRes] = await Promise.all([
      req('/api/observer/students/T001', { headers: obsHeaders }),
      req('/api/observer/teams/T001', { headers: obsHeaders }),
      req('/api/observer/commits', { headers: obsHeaders })
    ]);
    assert.strictEqual(stuRes.status, 200);
    assert.strictEqual(tmDetRes.status, 200);
    assert.strictEqual(comRes.status, 200);

    const sampleTeam = teamsRes.json.teams[0];
    assert('registerNumber' in sampleTeam);
    assert(!('leaderContact' in sampleTeam));
    assert(!('mentorMobile' in sampleTeam));
    assert(!('passwordHash' in sampleTeam));
    pass('Observer 3 read-only modules & no-PII verification', `Teams=${teamsRes.json.summary.totalTeams}, Commits=${gitRes.json.summary.totalCommits}`);

    // 4. Strict 403 Forbidden on all unauthorized endpoints
    const forbiddenPaths = [
      '/api/admin/dashboard',
      '/api/admin/evaluations',
      '/api/admin/github/overview',
      '/api/admin/hods',
      '/api/mentor/teams',
      '/api/hod/overview',
      '/api/workspace/me',
      '/api/submissions/me',
      '/api/teams/T001/workspace'
    ];
    for (const fp of forbiddenPaths) {
      const r = await req(fp, { headers: obsHeaders });
      assert.strictEqual(r.status, 403, `Expected 403 for Observer on ${fp}, got ${r.status}`);
    }

    // Also verify Admin cannot call Observer routes (403)
    const adminLogin = await req('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'admin', password: process.env.ADMIN_INIT_PASSWORD || 'admin103' })
    });
    assert.strictEqual(adminLogin.status, 200);
    const adminToObs = await req('/api/observer/teams', { headers: { Authorization: `Bearer ${adminLogin.json.token}` } });
    assert.strictEqual(adminToObs.status, 403);
    pass('Strict RBAC 403 Forbidden isolation', `${forbiddenPaths.length} non-observer routes returned 403`);

    console.table(results);
    console.log('\nALL 4/4 OBSERVER PORTAL RBAC TESTS PASSED.');
  } finally {
    serverProc.kill();
  }
})();
