const assert = require('assert');
const path = require('path');
const { spawn } = require('child_process');
require('../server/node_modules/dotenv').config({ path: path.resolve(__dirname, '../server/.env') });
const mongoose = require('../server/node_modules/mongoose');
const {
  TeamWorkspace,
  GitHubRepository,
  GitHubCommit,
  StudentGitHubIdentity
} = require('../server/models');
const { recordCommitsFromWebhook } = require('../server/services/github-analytics.service');

const PORT = 4205;
const BASE = `http://127.0.0.1:${PORT}`;

async function api(p, opts = {}) {
  const res = await fetch(`${BASE}${p}`, { ...opts, signal: AbortSignal.timeout(10000) });
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch { json = null; }
  return { status: res.status, headers: res.headers, text, json };
}

(async () => {
  const srv = spawn('node', [path.resolve(__dirname, '../server/server.js')], {
    cwd: path.resolve(__dirname, '../server'),
    env: {
      ...process.env,
      PORT: String(PORT),
      NODE_ENV: 'test',
      RL_STANDARD_MAX: '5000',
      RL_AUTH_MAX: '100',
      RL_ADMIN_SENSITIVE_MAX: '200',
      GITHUB_APP_ID: '123456',
      GITHUB_APP_SLUG: 'gamehub-test-app',
      GITHUB_PRIVATE_KEY: 'test-only-unused'
    },
    stdio: 'pipe'
  });

  srv.stderr.on('data', d => process.stderr.write(d));

  const TEST_REPO_1 = 990001001;
  const TEST_REPO_2 = 990001002;
  const TEST_GH_USER = 'test-analytics-student-99';

  try {
    for (let i = 0; i < 40; i++) {
      const h = await api('/api/health').catch(() => null);
      if (h && h.status === 200 && h.json?.dbConnected) break;
      await new Promise(r => setTimeout(r, 250));
    }

    await mongoose.connect(process.env.MONGODB_URI);

    // Clean any leftover test artifacts
    await Promise.all([
      GitHubRepository.deleteMany({ repositoryId: { $in: [TEST_REPO_1, TEST_REPO_2] } }),
      GitHubCommit.deleteMany({ repositoryId: { $in: [TEST_REPO_1, TEST_REPO_2] } }),
      StudentGitHubIdentity.deleteMany({ githubUsername: TEST_GH_USER })
    ]);

    // 1. Authorization check: unauthenticated requests rejected
    const unauthOverview = await api('/api/admin/github/overview');
    assert.strictEqual(unauthOverview.status, 401, 'Unauthenticated overview must return 401');
    const unauthExport = await api('/api/admin/github/export?type=leaderboard');
    assert.strictEqual(unauthExport.status, 401, 'Unauthenticated export must return 401');

    // Admin login
    const adminLogin = await api('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'admin', password: process.env.ADMIN_INIT_PASSWORD || 'admin103' })
    });
    assert.strictEqual(adminLogin.status, 200, 'Admin login must succeed');
    const adminCookie = (adminLogin.headers.get('set-cookie') || '').split(';')[0];
    const adminCsrf = adminLogin.json.csrfToken;
    const adminHeaders = { Cookie: adminCookie, 'X-CSRF-Token': adminCsrf, 'Content-Type': 'application/json' };

    // 2. Create test repositories (1 active with commits, 1 disconnected with 0 commits)
    const ws1 = await TeamWorkspace.findOne({ teamId: 'T001' });
    const ws2 = await TeamWorkspace.findOne({ teamId: 'T002' });
    assert(ws1 && ws2, 'Workspaces T001 and T002 must exist');

    const repo1 = await GitHubRepository.create({
      teamId: 'T001',
      workspaceRef: ws1._id,
      gameId: 'G9901',
      gameTitle: 'Analytics Test Game A',
      installationId: 1,
      owner: 'testorg',
      repositoryName: 'test-game-a',
      name: 'test-game-a',
      fullName: 'testorg/test-game-a',
      htmlUrl: 'https://github.com/testorg/test-game-a',
      repositoryId: TEST_REPO_1,
      repoId: TEST_REPO_1,
      commitCount: 3,
      uniqueContributorsCount: 2,
      pullRequestsSummary: { open: 1, closed: 0, merged: 2 },
      issuesSummary: { open: 1, closed: 3 },
      syncStatus: 'Synced',
      isActive: true,
      active: true
    });

    await GitHubRepository.create({
      teamId: 'T002',
      workspaceRef: ws2._id,
      gameId: 'G9902',
      gameTitle: 'Analytics Test Game B',
      installationId: 1,
      owner: 'testorg',
      repositoryName: 'test-game-b',
      name: 'test-game-b',
      fullName: 'testorg/test-game-b',
      htmlUrl: 'https://github.com/testorg/test-game-b',
      repositoryId: TEST_REPO_2,
      repoId: TEST_REPO_2,
      commitCount: 0,
      syncStatus: 'Disconnected',
      isActive: false,
      active: false
    });

    // 3. SHA Deduplication & Bot Filtering
    const now = new Date();
    const res1 = await recordCommitsFromWebhook(repo1, [
      { id: 'sha-test-1', message: 'feat: first', author: { username: TEST_GH_USER, name: 'Test Student' }, timestamp: now.toISOString() },
      { id: 'sha-test-2', message: 'feat: second', author: { username: TEST_GH_USER, name: 'Test Student' }, timestamp: now.toISOString() },
      { id: 'sha-test-bot', message: 'chore: bump', author: { username: 'dependabot[bot]', name: 'dependabot[bot]' }, timestamp: now.toISOString() }
    ], 'main');
    assert.strictEqual(res1.inserted, 3, 'Should insert 3 unique commits');

    // Duplicate SHAs must be deduplicated
    const resDup = await recordCommitsFromWebhook(repo1, [
      { id: 'sha-test-1', message: 'feat: first', author: { username: TEST_GH_USER, name: 'Test Student' }, timestamp: now.toISOString() },
      { id: 'sha-test-2', message: 'feat: second', author: { username: TEST_GH_USER, name: 'Test Student' }, timestamp: now.toISOString() }
    ], 'main');
    assert.strictEqual(resDup.inserted, 0, 'Duplicate SHAs must insert 0 rows');

    // 4. Unmapped contributor visibility before mapping
    const ovBefore = await api('/api/admin/github/overview?gameId=G9901', { headers: adminHeaders });
    assert.strictEqual(ovBefore.status, 200);
    const unmapped = ovBefore.json.studentContributions.find(s => s.githubUsername === TEST_GH_USER);
    assert(unmapped && unmapped.mapped === false && unmapped.status === 'unmapped_identity' && unmapped.totalCommits === 2,
      'Unmapped contributor must be visible with 2 commits');
    const botEntry = ovBefore.json.studentContributions.find(s => s.githubUsername === 'dependabot[bot]');
    assert(!botEntry, 'Bot contributor must be excluded from studentContributions');

    // 5. Map GitHub identity & verify attribution
    const mapRes = await api('/api/admin/github/identities', {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({ teamId: 'T001', studentId: '99TEST001', studentName: 'Test Student', githubUsername: TEST_GH_USER })
    });
    assert.strictEqual(mapRes.status, 200);

    const ovAfter = await api('/api/admin/github/overview?gameId=G9901&period=weekly', { headers: adminHeaders });
    assert.strictEqual(ovAfter.status, 200);
    const mapped = ovAfter.json.studentContributions.find(s => s.githubUsername === TEST_GH_USER);
    assert(mapped && mapped.mapped === true && mapped.studentId === '99TEST001' && mapped.totalCommits === 2,
      'Mapped student must have 2 verified commits');
    assert.strictEqual(ovAfter.json.leaderboard.items[0].gameId, 'G9901');

    // 6. Disconnected & zero-commit filters
    const discRes = await api('/api/admin/github/overview?statusFilter=disconnected&gameId=G9902', { headers: adminHeaders });
    assert.strictEqual(discRes.status, 200);
    assert.strictEqual(discRes.json.leaderboard.total, 1, 'Disconnected filter should find G9902');

    // 7. CSV Exports
    const csvLb = await api('/api/admin/github/export?type=leaderboard&gameId=G9901', { headers: adminHeaders });
    assert.strictEqual(csvLb.status, 200);
    assert(csvLb.headers.get('content-type').includes('text/csv'));
    assert(csvLb.text.includes('G9901') && csvLb.text.includes('testorg/test-game-a'));

    const csvStu = await api('/api/admin/github/export?type=students', { headers: adminHeaders });
    assert.strictEqual(csvStu.status, 200);
    assert(csvStu.text.includes('99TEST001'));

    const delIdent = await api(`/api/admin/github/identities/${TEST_GH_USER}`, { method: 'DELETE', headers: adminHeaders });
    assert.strictEqual(delIdent.status, 200);

    console.log('ALL GITHUB ANALYTICS E2E TESTS PASSED (7/7 suites)');
  } finally {
    await Promise.all([
      GitHubRepository.deleteMany({ repositoryId: { $in: [TEST_REPO_1, TEST_REPO_2] } }),
      GitHubCommit.deleteMany({ repositoryId: { $in: [TEST_REPO_1, TEST_REPO_2] } }),
      StudentGitHubIdentity.deleteMany({ githubUsername: TEST_GH_USER })
    ]).catch(() => {});
    await mongoose.disconnect().catch(() => {});
    srv.kill();
  }
})();
