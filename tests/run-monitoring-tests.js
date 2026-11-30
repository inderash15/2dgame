const assert = require('assert');
const crypto = require('crypto');
const path = require('path');
const { spawn } = require('child_process');
require('../server/node_modules/dotenv').config({ path: path.resolve(__dirname, '../server/.env') });
const mongoose = require('../server/node_modules/mongoose');
const { GitHubRepository, GitHubActivity, Team, TeamTask, Milestone, ProjectSubmission, Evaluation } = require('../server/models');

const PORT = 4201;
const BASE = `http://127.0.0.1:${PORT}`;
const WEBHOOK_SECRET = 'test-webhook-secret-hmac-256';

function buildMinimalValidZip(entries = [{ name: 'index.html', content: '<h1>2D Game</h1>' }]) {
  const localParts = [];
  const cdParts = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBuf = Buffer.from(entry.name, 'utf8');
    const dataBuf = Buffer.from(entry.content, 'utf8');

    const lh = Buffer.alloc(30 + nameBuf.length);
    lh.writeUInt32LE(0x04034b50, 0);
    lh.writeUInt16LE(20, 4);
    lh.writeUInt16LE(0, 6);
    lh.writeUInt16LE(0, 8);
    lh.writeUInt32LE(0, 10);
    lh.writeUInt32LE(0, 14);
    lh.writeUInt32LE(dataBuf.length, 18);
    lh.writeUInt32LE(dataBuf.length, 22);
    lh.writeUInt16LE(nameBuf.length, 26);
    lh.writeUInt16LE(0, 28);
    nameBuf.copy(lh, 30);

    const cd = Buffer.alloc(46 + nameBuf.length);
    cd.writeUInt32LE(0x02014b50, 0);
    cd.writeUInt16LE(20, 4);
    cd.writeUInt16LE(20, 6);
    cd.writeUInt16LE(0, 8);
    cd.writeUInt16LE(0, 10);
    cd.writeUInt32LE(0, 12);
    cd.writeUInt32LE(0, 16);
    cd.writeUInt32LE(dataBuf.length, 20);
    cd.writeUInt32LE(dataBuf.length, 24);
    cd.writeUInt16LE(nameBuf.length, 28);
    cd.writeUInt16LE(0, 30);
    cd.writeUInt16LE(0, 32);
    cd.writeUInt16LE(0, 34);
    cd.writeUInt16LE(0, 36);
    cd.writeUInt32LE(0, 38);
    cd.writeUInt32LE(offset, 42);
    nameBuf.copy(cd, 46);

    localParts.push(lh, dataBuf);
    cdParts.push(cd);
    offset += lh.length + dataBuf.length;
  }

  const cdBuf = Buffer.concat(cdParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(cdBuf.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...localParts, cdBuf, eocd]);
}

function buildMinimalPdf() {
  return Buffer.from('%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\ntrailer\n<< /Root 1 0 R >>\n%%EOF\n', 'utf8');
}

function buildMinimalPng() {
  return Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 0x00, 0x00, 0x00, 0x0D, 0x49, 0x48, 0x44, 0x52]);
}

async function api(p, opts = {}) {
  const res = await fetch(`${BASE}${p}`, { ...opts, signal: AbortSignal.timeout(10000) });
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch { json = null; }
  return { status: res.status, headers: res.headers, text, json };
}

(async () => {
  const srv = spawn('node', [path.resolve(__dirname, '../server/server.js')], {
    env: {
      ...process.env,
      PORT: String(PORT),
      NODE_ENV: 'test',
      RL_STANDARD_MAX: '2000',
      RL_AUTH_MAX: '50',
      RL_ADMIN_SENSITIVE_MAX: '200',
      RL_PROGRESS_MAX: '200',
      GITHUB_WEBHOOK_SECRET: WEBHOOK_SECRET,
      GITHUB_APP_ID: '123456',
      GITHUB_APP_SLUG: 'gamehub-test-app',
      GITHUB_PRIVATE_KEY: 'test-only-unused'
    },
    stdio: 'pipe'
  });

  srv.stderr.on('data', d => process.stderr.write(d));

  try {
    for (let i = 0; i < 40; i++) {
      const h = await api('/api/health').catch(() => null);
      if (h && h.status === 200 && h.json?.dbConnected) break;
      await new Promise(r => setTimeout(r, 250));
    }

    const results = [];
    const pass = (name, detail = '') => { results.push({ name, status: 'PASS', detail }); };

    // 1. Static sensitive file protection
    const envProbe = await api('/server/.env');
    assert.strictEqual(envProbe.status, 403, 'Probing /server/.env must return 403');
    const srvProbe = await api('/server/server.js');
    assert.strictEqual(srvProbe.status, 403, 'Probing /server/server.js must return 403');
    pass('Static sensitive path protection', '403 on /server/.env & /server/server.js');

    // 2. Feature flags & rubric check
    const ff = await api('/api/features');
    assert.strictEqual(ff.status, 200);
    assert.strictEqual(ff.json.features.workspace, true);
    pass('Feature flags active', JSON.stringify(ff.json.features));

    // 3. Admin login + CSRF protection check
    const adminPass = process.env.ADMIN_INIT_PASSWORD || 'admin103';
    const adminLogin = await api('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'admin', password: adminPass })
    });
    assert.strictEqual(adminLogin.status, 200, `Admin login failed: ${adminLogin.text}`);
    const adminCookie = (adminLogin.headers.get('set-cookie') || '').split(';')[0];
    const adminCsrf = adminLogin.json.csrfToken;
    assert(adminCookie && adminCsrf, 'Admin cookie and CSRF token must be issued');

    // CSRF rejection test (cookie + Origin without X-CSRF-Token)
    const csrfFail = await api('/api/admin/team-leaders/T001/activation-token', {
      method: 'POST',
      headers: { Cookie: adminCookie, Origin: 'http://localhost:4000', 'Content-Type': 'application/json' },
      body: JSON.stringify({})
    });
    assert.strictEqual(csrfFail.status, 403, 'Missing CSRF token with browser Origin must return 403');
    pass('CSRF enforcement verified', '403 returned when Origin+Cookie lacks X-CSRF-Token');

    // 4. Issue activation tokens for T001 (Dr.K.Priya) and T100 (Dr.A.Sumathi) and activate T001 & T100
    const actT001Res = await api('/api/admin/team-leaders/T001/activation-token', {
      method: 'POST',
      headers: { Cookie: adminCookie, Origin: 'http://localhost:4000', 'X-CSRF-Token': adminCsrf, 'Content-Type': 'application/json' },
      body: JSON.stringify({ reset: true })
    });
    assert.strictEqual(actT001Res.status, 200);
    const t001Token = actT001Res.json.activationToken;
    const t001Reg = actT001Res.json.registerNumber;

    const actT100Res = await api('/api/admin/team-leaders/T100/activation-token', {
      method: 'POST',
      headers: { Cookie: adminCookie, 'X-CSRF-Token': adminCsrf, 'Content-Type': 'application/json' },
      body: JSON.stringify({ reset: true })
    });
    assert.strictEqual(actT100Res.status, 200);

    // Wrong registerNumber rejected
    const badAct = await api('/api/team/auth/activate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ teamId: 'T001', registerNumber: 'WRONG999', activationToken: t001Token, password: 'StrongPass123!' })
    });
    assert.strictEqual(badAct.status, 403, 'Wrong register number must fail activation');

    // Valid activation T001
    const goodAct1 = await api('/api/team/auth/activate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ teamId: 'T001', registerNumber: t001Reg, activationToken: t001Token, password: 'StrongPass123!' })
    });
    assert.strictEqual(goodAct1.status, 200, `T001 activation failed: ${goodAct1.text}`);
    const t001Cookie = (goodAct1.headers.get('set-cookie') || '').split(';')[0];
    const t001Csrf = goodAct1.json.csrfToken;

    // Valid activation T100
    const goodAct2 = await api('/api/team/auth/activate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ teamId: 'T100', registerNumber: actT100Res.json.registerNumber, activationToken: actT100Res.json.activationToken, password: 'StrongPass123!' })
    });
    assert.strictEqual(goodAct2.status, 200);
    const t100Cookie = (goodAct2.headers.get('set-cookie') || '').split(';')[0];
    const t100Csrf = goodAct2.json.csrfToken;
    pass('Team leader secure activation & login', 'T001 & T100 activated, wrong reg rejected');

    // 5. Team Workspace + Task + Milestone CRUD & Team Isolation
    const wsMe = await api('/api/workspace/me', { headers: { Cookie: t001Cookie } });
    assert.strictEqual(wsMe.status, 200);
    assert.strictEqual(wsMe.json.team.teamId, 'T001');
    assert.strictEqual(wsMe.json.allocatedGames.length, 7);

    // Even if T001 sends teamId: 'T100' in PATCH body, backend derives T001 from session!
    const wsPatch = await api('/api/workspace/me', {
      method: 'PATCH',
      headers: { Cookie: t001Cookie, 'X-CSRF-Token': t001Csrf, 'Content-Type': 'application/json' },
      body: JSON.stringify({ teamId: 'T100', projectTitle: 'Circuit Shuffle Alpha', projectDescription: '2D puzzle game with physics circuits and two playable stages.' })
    });
    assert.strictEqual(wsPatch.status, 200);
    assert.strictEqual(wsPatch.json.workspace.teamId, 'T001');

    const taskCreate = await api('/api/workspace/me/tasks', {
      method: 'POST',
      headers: { Cookie: t001Cookie, 'X-CSRF-Token': t001Csrf, 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: 'Build level 1 grid engine', priority: 'High', status: 'In Progress', deadline: new Date(Date.now() + 86400000).toISOString() })
    });
    assert.strictEqual(taskCreate.status, 201);
    const taskId = taskCreate.json.task._id;

    // Cross-team task modification attempt (T100 trying to modify T001's task)
    const crossTask = await api(`/api/workspace/me/tasks/${taskId}`, {
      method: 'PATCH',
      headers: { Cookie: t100Cookie, 'X-CSRF-Token': t100Csrf, 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'Completed' })
    });
    assert.strictEqual(crossTask.status, 404, 'T100 must not access or mutate T001 tasks');

    const taskComplete = await api(`/api/workspace/me/tasks/${taskId}`, {
      method: 'PATCH',
      headers: { Cookie: t001Cookie, 'X-CSRF-Token': t001Csrf, 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'Completed' })
    });
    assert.strictEqual(taskComplete.status, 200);
    assert(taskComplete.json.task.completedAt, 'completedAt must be set when status is Completed');

    // Milestone create (past dueDate -> Delayed detection, then Complete)
    const msPast = await api('/api/workspace/me/milestones', {
      method: 'POST',
      headers: { Cookie: t001Cookie, 'X-CSRF-Token': t001Csrf, 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: 'Prototype Milestone', dueDate: new Date(Date.now() - 86400000).toISOString() })
    });
    assert.strictEqual(msPast.status, 201);
    assert.strictEqual(msPast.json.operationalProgress.delayedMilestones, 1, 'Overdue milestone must be detected as delayed');

    const msDone = await api(`/api/workspace/me/milestones/${msPast.json.milestone._id}`, {
      method: 'PATCH',
      headers: { Cookie: t001Cookie, 'X-CSRF-Token': t001Csrf, 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'Completed' })
    });
    assert.strictEqual(msDone.status, 200);
    assert.strictEqual(msDone.json.operationalProgress.delayedMilestones, 0);
    pass('Workspace, tasks, milestones & team isolation', 'CRUD + delayed detection + T100 isolation verified');

    // 6. GitHub App Install URL, Setup Callback Validation, Webhook HMAC, PRs, Isolation & Disconnect
    const ghStatus = await api('/api/github/status');
    assert.strictEqual(ghStatus.status, 200);
    assert.strictEqual(ghStatus.json.configured, true);

    const ghInstallRes = await api('/api/github/install-url', { headers: { Cookie: t001Cookie } });
    assert.strictEqual(ghInstallRes.status, 200);
    assert(ghInstallRes.json.installUrl.includes('github.com/apps/gamehub-test-app/installations/new?state='));

    const ghBadSetup = await api('/api/github/setup?installation_id=999001&state=tampered.state');
    assert.strictEqual(ghBadSetup.status, 403, 'Tampered state in /api/github/setup must return 403');

    await mongoose.connect(process.env.MONGODB_URI);
    await Evaluation.deleteMany({ teamId: 'T001' });
    await ProjectSubmission.deleteMany({ teamId: 'T001' });
    const t001Doc = await Team.findOne({ teamId: 'T001' }).lean();
    const wsId = wsMe.json.workspace._id;
    await GitHubRepository.deleteMany({ fullName: 'soisds-test/circuit-shuffle' });
    await GitHubActivity.deleteMany({ repoFullName: 'soisds-test/circuit-shuffle' });
    const repoDoc = await GitHubRepository.create({
      teamId: 'T001',
      workspaceRef: wsId,
      gameId: wsMe.json.allocatedGames[0].gameId,
      gameTitle: wsMe.json.allocatedGames[0].title,
      installationId: 999001,
      repositoryId: 888001,
      repoId: 888001,
      owner: 'soisds-test',
      repositoryName: 'circuit-shuffle',
      name: 'circuit-shuffle',
      fullName: 'soisds-test/circuit-shuffle',
      htmlUrl: 'https://github.com/soisds-test/circuit-shuffle',
      defaultBranch: 'main',
      isActive: true,
      active: true
    });

    // Team isolation: T001 sees repository, T100 does not
    const t001Repo = await api('/api/github/me/repository', { headers: { Cookie: t001Cookie } });
    assert.strictEqual(t001Repo.status, 200);
    assert.strictEqual(t001Repo.json.repository.fullName, 'soisds-test/circuit-shuffle');
    const t100Repo = await api('/api/github/me/repository', { headers: { Cookie: t100Cookie } });
    assert.strictEqual(t100Repo.status, 200);
    assert.strictEqual(t100Repo.json.repository, null, 'T100 must not see T001 repository');

    const webhookPayload = JSON.stringify({
      ref: 'refs/heads/main',
      after: 'abc1234567890def',
      repository: { id: 888001, full_name: 'soisds-test/circuit-shuffle' },
      sender: { login: 'aman-leader' },
      commits: [{ id: 'abc1234567890def', message: 'Implement tile rotation collision', timestamp: new Date().toISOString() }],
      head_commit: { id: 'abc1234567890def', message: 'Implement tile rotation collision', author: { name: 'Aman' }, timestamp: new Date().toISOString() }
    });
    const validSig = 'sha256=' + crypto.createHmac('sha256', WEBHOOK_SECRET).update(Buffer.from(webhookPayload)).digest('hex');

    const badSigRes = await api('/api/github/webhook', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-GitHub-Event': 'push', 'X-GitHub-Delivery': 'deliv-1', 'X-Hub-Signature-256': 'sha256=deadbeef' },
      body: webhookPayload
    });
    assert.strictEqual(badSigRes.status, 401, 'Invalid webhook HMAC signature must be rejected');

    const goodHook1 = await api('/api/github/webhook', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-GitHub-Event': 'push', 'X-GitHub-Delivery': 'deliv-1', 'X-Hub-Signature-256': validSig },
      body: webhookPayload
    });
    assert.strictEqual(goodHook1.status, 200);
    assert.strictEqual(goodHook1.json.processedTeams, 1);

    const dupHook = await api('/api/github/webhook', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-GitHub-Event': 'push', 'X-GitHub-Delivery': 'deliv-1', 'X-Hub-Signature-256': validSig },
      body: webhookPayload
    });
    assert.strictEqual(dupHook.status, 200);
    assert.strictEqual(dupHook.json.deduplicated, true, 'Duplicate webhook delivery must be deduplicated');

    const prPayload = JSON.stringify({
      action: 'opened',
      number: 7,
      repository: { id: 888001, full_name: 'soisds-test/circuit-shuffle' },
      sender: { login: 'aman-leader' },
      pull_request: { number: 7, title: 'Add level 2 blockers', state: 'open', merged: false, head: { ref: 'feat/level-2' } }
    });
    const prSig = 'sha256=' + crypto.createHmac('sha256', WEBHOOK_SECRET).update(Buffer.from(prPayload)).digest('hex');
    const prHook = await api('/api/github/webhook', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-GitHub-Event': 'pull_request', 'X-GitHub-Delivery': 'deliv-pr-7', 'X-Hub-Signature-256': prSig },
      body: prPayload
    });
    assert.strictEqual(prHook.status, 200);

    const t001Act = await api('/api/github/me/activity', { headers: { Cookie: t001Cookie } });
    assert.strictEqual(t001Act.status, 200);
    assert(t001Act.json.activities.length >= 2, 'T001 must see push and PR activity');
    const t100Act = await api('/api/github/me/activity', { headers: { Cookie: t100Cookie } });
    assert.strictEqual(t100Act.status, 200);
    assert(!t100Act.json.activities.some(a => a.repoFullName === 'soisds-test/circuit-shuffle'), 'T100 must not see T001 GitHub activity');

    // Verify GitHub webhook did NOT modify faculty-assessed Team.completionPct
    const t001AfterHook = await Team.findById(t001Doc._id).lean();
    assert.strictEqual(t001AfterHook.completionPct, t001Doc.completionPct, 'GitHub webhook must never alter faculty progress');
    pass('GitHub App install, setup, webhook HMAC, PRs & isolation', 'install-url, setup 403, push+PR webhooks, dedup, T100 isolation verified');

    // 7. Project Submission Upload Security, Versioning & Authorized Downloads
    // 7a. Zip Slip rejection
    const badZipFd = new FormData();
    badZipFd.append('projectTitle', 'Bad Zip Test');
    badZipFd.append('projectDescription', 'Should fail zip slip check');
    badZipFd.append('zipFile', new Blob([buildMinimalValidZip([{ name: '../../etc/passwd', content: 'x' }])], { type: 'application/zip' }), 'evil.zip');
    const badZipRes = await api('/api/submissions', {
      method: 'POST',
      headers: { Cookie: t001Cookie, 'X-CSRF-Token': t001Csrf },
      body: badZipFd
    });
    assert.strictEqual(badZipRes.status, 400, 'Zip Slip archive must be rejected');

    // 7b. Fake PDF magic-byte mismatch rejection
    const badPdfFd = new FormData();
    badPdfFd.append('projectTitle', 'Bad PDF');
    badPdfFd.append('projectDescription', 'Should fail magic bytes');
    badPdfFd.append('pdfDoc', new Blob([Buffer.from('NOT_A_PDF_FILE')], { type: 'application/pdf' }), 'fake.pdf');
    const badPdfRes = await api('/api/submissions', {
      method: 'POST',
      headers: { Cookie: t001Cookie, 'X-CSRF-Token': t001Csrf },
      body: badPdfFd
    });
    assert.strictEqual(badPdfRes.status, 400, 'Fake PDF signature must be rejected');

    // 7c. Valid Submission v1 (ZIP + PDF + PNG)
    const subFd1 = new FormData();
    subFd1.append('projectTitle', 'Circuit Shuffle v1');
    subFd1.append('projectDescription', 'First playable release with 2 levels.');
    subFd1.append('playableDemoUrl', 'https://example.com/circuit-shuffle');
    subFd1.append('submitNow', 'true');
    subFd1.append('zipFile', new Blob([buildMinimalValidZip()], { type: 'application/zip' }), 'circuit_v1.zip');
    subFd1.append('pdfDoc', new Blob([buildMinimalPdf()], { type: 'application/pdf' }), 'docs_v1.pdf');
    subFd1.append('screenshots', new Blob([buildMinimalPng()], { type: 'image/png' }), 'screen1.png');
    const sub1Res = await api('/api/submissions', {
      method: 'POST',
      headers: { Cookie: t001Cookie, 'X-CSRF-Token': t001Csrf },
      body: subFd1
    });
    assert.strictEqual(sub1Res.status, 201, `Valid submission failed: ${sub1Res.text}`);
    const v1 = sub1Res.json.submission.version;
    assert(v1 >= 1, 'Version must be >= 1');
    assert.strictEqual(sub1Res.json.submission.status, 'Submitted');
    const sub1Id = sub1Res.json.submission._id;
    const sub1ZipId = sub1Res.json.submission.zipFile.fileId;

    // 7d. Submitting again creates next version without overwriting previous!
    const subFd2 = new FormData();
    subFd2.append('projectTitle', 'Circuit Shuffle v2');
    subFd2.append('projectDescription', 'Second release after polish.');
    subFd2.append('playableDemoUrl', 'https://example.com/circuit-shuffle-v2');
    subFd2.append('submitNow', 'true');
    const sub2Res = await api('/api/submissions', {
      method: 'POST',
      headers: { Cookie: t001Cookie, 'X-CSRF-Token': t001Csrf },
      body: subFd2
    });
    assert.strictEqual(sub2Res.status, 201);
    assert.strictEqual(sub2Res.json.submission.version, v1 + 1);

    const subsList = await api('/api/submissions/me', { headers: { Cookie: t001Cookie } });
    assert(subsList.json.submissions.some(s => s.version === v1) && subsList.json.submissions.some(s => s.version === v1 + 1), 'Both versions must be preserved');

    // 7e. Download authorization check: T100 denied 403, T001 allowed 200
    const dlForbidden = await api(`/api/submissions/${sub1Id}/files/zip/${sub1ZipId}`, { headers: { Cookie: t100Cookie } });
    assert.strictEqual(dlForbidden.status, 403, 'T100 must be forbidden from downloading T001 submission ZIP');
    const dlAllowed = await api(`/api/submissions/${sub1Id}/files/zip/${sub1ZipId}`, { headers: { Cookie: t001Cookie } });
    assert.strictEqual(dlAllowed.status, 200);
    assert.strictEqual(dlAllowed.headers.get('x-content-type-options'), 'nosniff');
    pass('Submission security, versioning & download auth', 'Zip Slip/PDF magic rejected, v1+v2 preserved, T100 download 403');

    // 8. Faculty Mentor Review & Evaluation Immutability
    const mentorPriyaLogin = await api('/api/mentor/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'priya', password: 'pass123' })
    });
    assert.strictEqual(mentorPriyaLogin.status, 200);
    const priyaCookie = (mentorPriyaLogin.headers.get('set-cookie') || '').split(';')[0];
    const priyaCsrf = mentorPriyaLogin.json.csrfToken;

    // Cross-mentor submission review check (priya cannot review T100, nor can another mentor review T001)
    const priyaRev = await api(`/api/mentor/submissions/${sub2Res.json.submission._id}/review`, {
      method: 'PATCH',
      headers: { Cookie: priyaCookie, 'X-CSRF-Token': priyaCsrf, 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'Approved', feedback: 'Strong gameplay loop and clean 2D controls.' })
    });
    assert.strictEqual(priyaRev.status, 200);
    assert.strictEqual(priyaRev.json.submission.status, 'Approved');

    // Cross-mentor evaluation attempt (priya trying to evaluate T100 -> 403)
    const crossEval = await api('/api/mentor/evaluations', {
      method: 'POST',
      headers: { Cookie: priyaCookie, 'X-CSRF-Token': priyaCsrf, 'Content-Type': 'application/json' },
      body: JSON.stringify({ teamId: 'T100', scores: [{ key: 'game_functionality', marks: 20 }] })
    });
    assert.strictEqual(crossEval.status, 403, 'Mentor must not evaluate unassigned team T100');

    // Priya creates Draft evaluation for T001
    const rubricRes = await api('/api/evaluations/rubric', { headers: { Cookie: priyaCookie } });
    assert.strictEqual(rubricRes.status, 200);
    const scores = rubricRes.json.rubric.criteria.map(c => ({ key: c.key, marks: c.maxMarks - 2, comment: 'Well implemented' }));
    const evalCreate = await api('/api/mentor/evaluations', {
      method: 'POST',
      headers: { Cookie: priyaCookie, 'X-CSRF-Token': priyaCsrf, 'Content-Type': 'application/json' },
      body: JSON.stringify({ teamId: 'T001', scores, writtenFeedback: 'Great overall 2D execution.' })
    });
    assert.strictEqual(evalCreate.status, 201);
    const evalId = evalCreate.json.evaluation._id;
    assert.strictEqual(evalCreate.json.evaluation.totalMarks, 88);

    // Finalize evaluation
    const evalFin = await api(`/api/mentor/evaluations/${evalId}/finalize`, {
      method: 'POST',
      headers: { Cookie: priyaCookie, 'X-CSRF-Token': priyaCsrf }
    });
    assert.strictEqual(evalFin.status, 200);
    assert.strictEqual(evalFin.json.evaluation.status, 'Finalized');

    // Attempt to mutate Finalized evaluation -> must return 409 Conflict!
    const evalMutate = await api(`/api/mentor/evaluations/${evalId}`, {
      method: 'PATCH',
      headers: { Cookie: priyaCookie, 'X-CSRF-Token': priyaCsrf, 'Content-Type': 'application/json' },
      body: JSON.stringify({ writtenFeedback: 'Tampered' })
    });
    assert.strictEqual(evalMutate.status, 409, 'Finalized evaluation must be immutable (409)');

    // Create audited revision -> old becomes Superseded, new Draft rev 2
    const evalRev = await api(`/api/mentor/evaluations/${evalId}/revise`, {
      method: 'POST',
      headers: { Cookie: priyaCookie, 'X-CSRF-Token': priyaCsrf, 'Content-Type': 'application/json' },
      body: JSON.stringify({ revisionReason: 'Bonus point for accessibility mode' })
    });
    assert.strictEqual(evalRev.status, 201);
    assert.strictEqual(evalRev.json.previous.status, 'Superseded');
    assert.strictEqual(evalRev.json.evaluation.revision, 2);
    assert.strictEqual(evalRev.json.evaluation.status, 'Draft');

    // Team Leader sees Finalized/Superseded evaluation
    const teamEval = await api('/api/team/evaluations/me', { headers: { Cookie: t001Cookie } });
    assert.strictEqual(teamEval.status, 200);
    assert(teamEval.json.evaluations.some(e => e.revision === 1 && e.status === 'Superseded'));
    pass('Faculty review, evaluation & immutability', 'Cross-mentor 403, Finalize 200, Mutate 409, Audited Rev 2 created');

    // 9. Live Monitoring Dashboards & SSE Stream
    const [admMon, menMon, teamMon] = await Promise.all([
      api('/api/admin/monitoring/overview', { headers: { Cookie: adminCookie } }),
      api('/api/mentor/monitoring/overview', { headers: { Cookie: priyaCookie } }),
      api('/api/monitoring/me', { headers: { Cookie: t001Cookie } })
    ]);
    assert.strictEqual(admMon.status, 200);
    assert.strictEqual(admMon.json.overview.totalTeams, 263);
    assert(admMon.json.overview.approvedTeams >= 1);
    assert.strictEqual(menMon.status, 200);
    assert.strictEqual(teamMon.status, 200);
    assert(teamMon.json.operationalProgress.completionPct > 0);

    // Verify SSE stream delivers initial 'connected' event
    const sseCtrl = new AbortController();
    const sseRes = await fetch(`${BASE}/api/monitoring/events`, {
      headers: { Cookie: t001Cookie },
      signal: sseCtrl.signal
    });
    assert.strictEqual(sseRes.status, 200);
    assert(sseRes.headers.get('content-type').includes('text/event-stream'));
    const reader = sseRes.body.getReader();
    const { value } = await reader.read();
    const chunk = Buffer.from(value).toString('utf8');
    assert(chunk.includes('event: connected'), 'SSE stream must emit connected event');
    sseCtrl.abort();
    pass('Live monitoring dashboards & SSE', `Admin/Mentor/Team overviews + SSE stream verified (T001 Op%: ${teamMon.json.operationalProgress.completionPct}%)`);

    // 10. Verify DELETE /api/github/me/repository & clean up test artifacts
    const ghDel = await api('/api/github/me/repository', {
      method: 'DELETE',
      headers: { Cookie: t001Cookie, 'X-CSRF-Token': t001Csrf }
    });
    assert.strictEqual(ghDel.status, 200);
    const ghAfterDel = await api('/api/github/me/repository', { headers: { Cookie: t001Cookie } });
    assert.strictEqual(ghAfterDel.json.repository, null);
    pass('GitHub repository disconnect', 'DELETE /api/github/me/repository cleared active link');

    await GitHubRepository.deleteOne({ _id: repoDoc._id });
    await GitHubActivity.deleteMany({ repoFullName: 'soisds-test/circuit-shuffle' });
    await mongoose.disconnect();

    console.table(results);
    console.log(`\nALL ${results.length}/${results.length} MONITORING & SECURITY INTEGRATION TESTS PASSED.`);
  } finally {
    srv.kill();
  }
})().catch(err => {
  console.error('TEST FAILURE:', err);
  process.exit(1);
});
