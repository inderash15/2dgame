const assert = require('assert');

const BASE = (process.env.RENDER_URL || 'https://twodgame-epcz.onrender.com').replace(/\/+$/, '');

async function req(path, opts = {}) {
  const res = await fetch(`${BASE}${path}`, { ...opts, signal: AbortSignal.timeout(15000) });
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch { json = null; }
  return { status: res.status, text, json };
}

(async () => {
  const report = [];
  const check = (name, ok, detail) => {
    report.push({ check: name, status: ok ? 'PASS' : 'FAIL', detail });
    if (!ok) process.exitCode = 1;
  };

  const health = await req('/api/health');
  check('GET /api/health', health.status === 200 && health.json?.dbConnected === true, health.text);

  const ghStatus = await req('/api/github/status');
  check(
    'GET /api/github/status',
    ghStatus.status === 200 && ghStatus.json?.configured === true && ghStatus.json?.webhookConfigured === true,
    ghStatus.text
  );

  // Auth protection checks on all protected team GitHub routes
  for (const [method, path] of [
    ['GET', '/api/github/install-url'],
    ['GET', '/api/github/me/repository'],
    ['GET', '/api/github/me/repositories'],
    ['GET', '/api/github/me/available-games'],
    ['GET', '/api/github/me/available-repositories'],
    ['POST', '/api/github/me/repositories'],
    ['GET', '/api/github/me/activity'],
    ['DELETE', '/api/github/me/repository']
  ]) {
    const r = await req(path, { method });
    check(`${method} ${path} (unauth -> 401)`, r.status === 401, `${r.status}: ${r.text.slice(0, 120)}`);
  }

  // Setup callback validation checks
  const setupMissing = await req('/api/github/setup');
  check('GET /api/github/setup (missing state -> 400)', setupMissing.status === 400, `${setupMissing.status}: ${setupMissing.text.slice(0, 120)}`);

  const setupBadState = await req('/api/github/setup?installation_id=1&state=invalid.sig');
  check('GET /api/github/setup (tampered state -> 403)', setupBadState.status === 403, `${setupBadState.status}: ${setupBadState.text.slice(0, 120)}`);

  // Webhook HMAC signature rejection check (must be 401 when GITHUB_WEBHOOK_SECRET is configured)
  const badWebhook = await req('/api/github/webhook', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-GitHub-Event': 'push',
      'X-GitHub-Delivery': 'verify-render-invalid-sig',
      'X-Hub-Signature-256': 'sha256=0000000000000000000000000000000000000000000000000000000000000000'
    },
    body: JSON.stringify({ zen: 'verify' })
  });
  check('POST /api/github/webhook (invalid HMAC -> 401)', badWebhook.status === 401, `${badWebhook.status}: ${badWebhook.text.slice(0, 120)}`);

  // Optional authenticated team leader smoke test if TEAM_ID & TEAM_PASSWORD are provided
  if (process.env.TEAM_ID && process.env.TEAM_PASSWORD) {
    const login = await req('/api/team/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ teamId: process.env.TEAM_ID, password: process.env.TEAM_PASSWORD })
    });
    const token = login.json?.token;
    check('POST /api/team/auth/login', login.status === 200 && Boolean(token), `${login.status}`);
    if (token) {
      const headers = { Authorization: `Bearer ${token}` };
      const installUrl = await req('/api/github/install-url', { headers });
      check('GET /api/github/install-url (authenticated)', installUrl.status === 200 && Boolean(installUrl.json?.installUrl), installUrl.text.slice(0, 160));
      const repo = await req('/api/github/me/repository', { headers });
      check('GET /api/github/me/repository (authenticated)', repo.status === 200, repo.text.slice(0, 160));
      const act = await req('/api/github/me/activity', { headers });
      check('GET /api/github/me/activity (authenticated)', act.status === 200, act.text.slice(0, 160));
    }
  }

  console.table(report);
  if (process.exitCode) process.exit(process.exitCode);
})().catch(err => {
  console.error(err);
  process.exit(1);
});
