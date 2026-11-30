const assert = require('assert');
const crypto = require('crypto');
const path = require('path');
const { spawn } = require('child_process');
require('../server/node_modules/dotenv').config({ path: path.resolve(__dirname, '../server/.env') });
const mongoose = require('../server/node_modules/mongoose');
const {
  Team, Allocation, TeamWorkspace, GitHubRepository, GitHubActivity
} = require('../server/models');
const { migrateGitHubRepositories } = require('../server/scripts/migrate');

const PORT = 4202;
const BASE = `http://127.0.0.1:${PORT}`;
const WEBHOOK_SECRET = 'multi-repo-webhook-secret-256';

async function api(p, opts = {}) {
  const res = await fetch(`${BASE}${p}`, { ...opts, signal: AbortSignal.timeout(10000) });
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch { json = null; }
  return { status: res.status, headers: res.headers, text, json };
}

function signWebhook(bodyStr) {
  return 'sha256=' + crypto.createHmac('sha256', WEBHOOK_SECRET).update(Buffer.from(bodyStr)).digest('hex');
}

(async () => {
  const srv = spawn('node', [path.resolve(__dirname, '../server/server.js')], {
    env: {
      ...process.env,
      PORT: String(PORT),
      NODE_ENV: 'test',
      RL_STANDARD_MAX: '5000',
      RL_AUTH_MAX: '50',
      RL_ADMIN_SENSITIVE_MAX: '200',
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
    const pass = (name, detail = '') => results.push({ name, status: 'PASS', detail });

    await mongoose.connect(process.env.MONGODB_URI);

    // Determine a 7-game team (T001) and a 6-game team from Allocation
    const alloc = await Allocation.findOne({ status: { $in: ['Published', 'Locked'] } }).sort({ createdAt: -1 }).lean();
    assert(alloc && alloc.sixGameTeams?.length > 0, 'Published allocation with 6-game teams required');
    const team6Id = alloc.sixGameTeams[0];
    const team7Id = 'T001';
    const teamOtherId = 'T100';

    const adminLogin = await api('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'admin', password: process.env.ADMIN_INIT_PASSWORD || 'admin103' })
    });
    assert.strictEqual(adminLogin.status, 200);
    const adminCookie = (adminLogin.headers.get('set-cookie') || '').split(';')[0];
    const adminCsrf = adminLogin.json.csrfToken;

    async function activateAndLogin(tid) {
      const actTok = await api(`/api/admin/team-leaders/${tid}/activation-token`, {
        method: 'POST',
        headers: { Cookie: adminCookie, 'X-CSRF-Token': adminCsrf, 'Content-Type': 'application/json' },
        body: JSON.stringify({ reset: true })
      });
      assert.strictEqual(actTok.status, 200);
      const actRes = await api('/api/team/auth/activate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          teamId: tid,
          registerNumber: actTok.json.registerNumber,
          activationToken: actTok.json.activationToken,
          password: 'StrongPassword123!'
        })
      });
      assert.strictEqual(actRes.status, 200, `Activation failed for ${tid}: ${actRes.text}`);
      return {
        cookie: (actRes.headers.get('set-cookie') || '').split(';')[0],
        csrf: actRes.json.csrfToken
      };
    }

    const auth7 = await activateAndLogin(team7Id);
    const auth6 = await activateAndLogin(team6Id);
    const authOther = await activateAndLogin(teamOtherId);

    // 1. Dynamic allocated games: 7-game team vs 6-game team
    const g7 = await api('/api/github/me/available-games', { headers: { Cookie: auth7.cookie } });
    assert.strictEqual(g7.status, 200);
    assert.strictEqual(g7.json.totalAllocated, 7, 'T001 must dynamically report 7 allocated games');

    const g6 = await api('/api/github/me/available-games', { headers: { Cookie: auth6.cookie } });
    assert.strictEqual(g6.status, 200);
    assert.strictEqual(g6.json.totalAllocated, 6, `${team6Id} must dynamically report 6 allocated games`);

    // 2. Team with 5 allocated games (verify dynamic handling via temporary 5-game team allocation test)
    const test5Team = await Team.create({
      teamId: 'T905',
      department: 'AIDS',
      leaderName: 'Test 5-Game Leader',
      registerNumber: '24TEST905',
      facultyMentor: 'Dr.K.Priya'
    });
    const fiveGames = alloc.assignments.slice(0, 5).map(a => ({ gameId: a.gameId, teamId: 'T905' }));
    const tempAlloc = await Allocation.create({
      version: 'test-5-game-v1',
      status: 'Published',
      assignments: fiveGames,
      createdBy: 'test'
    });
    const auth5 = await activateAndLogin('T905');
    const g5 = await api('/api/github/me/available-games', { headers: { Cookie: auth5.cookie } });
    assert.strictEqual(g5.status, 200);
    assert.strictEqual(g5.json.totalAllocated, 5, '5-game team must dynamically report 5 allocated games');
    await Allocation.deleteOne({ _id: tempAlloc._id });
    await Team.deleteOne({ _id: test5Team._id });
    await TeamWorkspace.deleteOne({ teamId: 'T905' });
    pass('Dynamic allocated game counts (5, 6, 7)', `Verified 5, 6 (${team6Id}), and 7 (${team7Id}) games dynamically`);

    // 3. Existing single-repository legacy migration (preserve existing doc & backfill fields)
    await GitHubRepository.deleteMany({ teamId: { $in: [team7Id, teamOtherId] } });
    await GitHubActivity.deleteMany({ teamId: { $in: [team7Id, teamOtherId] } });
    const wsT001 = await TeamWorkspace.findOne({ teamId: team7Id });
    const legacyRaw = await GitHubRepository.collection.insertOne({
      teamId: team7Id,
      workspaceRef: wsT001._id,
      installationId: 777001,
      repoId: 910000,
      owner: 'legacy-org',
      name: 'legacy-game',
      fullName: 'legacy-org/legacy-game',
      htmlUrl: 'https://github.com/legacy-org/legacy-game',
      defaultBranch: 'main',
      active: true,
      createdAt: new Date(),
      updatedAt: new Date()
    });
    const migRes = await migrateGitHubRepositories();
    assert(migRes.migratedRepos >= 1, 'Legacy repository must be migrated');
    const migratedDoc = await GitHubRepository.findById(legacyRaw.insertedId).lean();
    assert(migratedDoc.gameId, 'Migrated legacy repo must have gameId');
    assert.strictEqual(migratedDoc.repositoryId, 910000);
    assert.strictEqual(migratedDoc.repositoryName, 'legacy-game');
    assert.strictEqual(migratedDoc.isActive, true);
    await GitHubRepository.deleteOne({ _id: legacyRaw.insertedId });
    pass('Legacy single-repo migration', `Backfilled gameId=${migratedDoc.gameId}, repositoryId=910000 without deletion`);

    // 4. Multiple repository connections per team (one repo per allocated game)
    const gameA = g7.json.games[0];
    const gameB = g7.json.games[1];
    const gameC = g7.json.games[2];
    const otherGames = await api('/api/github/me/available-games', { headers: { Cookie: authOther.cookie } });
    const gameOther = otherGames.json.games[0];

    const repoA = await GitHubRepository.create({
      teamId: team7Id,
      workspaceRef: wsT001._id,
      gameId: gameA.gameId,
      gameTitle: gameA.title,
      installationId: 777001,
      repositoryId: 910001,
      owner: 'soisds-test',
      repositoryName: 'game-a-repo',
      fullName: 'soisds-test/game-a-repo',
      htmlUrl: 'https://github.com/soisds-test/game-a-repo',
      defaultBranch: 'main',
      isActive: true
    });
    const repoB = await GitHubRepository.create({
      teamId: team7Id,
      workspaceRef: wsT001._id,
      gameId: gameB.gameId,
      gameTitle: gameB.title,
      installationId: 777001,
      repositoryId: 910002,
      owner: 'soisds-test',
      repositoryName: 'game-b-repo',
      fullName: 'soisds-test/game-b-repo',
      htmlUrl: 'https://github.com/soisds-test/game-b-repo',
      defaultBranch: 'main',
      isActive: true
    });

    const listRes = await api('/api/github/me/repositories', { headers: { Cookie: auth7.cookie } });
    assert.strictEqual(listRes.status, 200);
    assert.strictEqual(listRes.json.connectedCount, 2);
    assert.strictEqual(listRes.json.unlinkedCount, 5);
    assert.strictEqual(listRes.json.totalAllocatedGames, 7);
    pass('Multiple repository connections', `Connected 2/7 repositories for ${team7Id}`);

    // 5. One repository per allocated game & duplicate repository prevention (DB unique indexes)
    let dupGameErr = null;
    try {
      await GitHubRepository.create({
        teamId: team7Id,
        workspaceRef: wsT001._id,
        gameId: gameA.gameId,
        gameTitle: gameA.title,
        installationId: 777001,
        repositoryId: 910099,
        owner: 'soisds-test',
        repositoryName: 'game-a-second-repo',
        fullName: 'soisds-test/game-a-second-repo',
        htmlUrl: 'https://github.com/soisds-test/game-a-second-repo',
        isActive: true
      });
    } catch (e) { dupGameErr = e; }
    assert(dupGameErr && dupGameErr.code === 11000, 'Second active repo on same (teamId, gameId) must be rejected');

    let dupRepoErr = null;
    try {
      await GitHubRepository.create({
        teamId: team7Id,
        workspaceRef: wsT001._id,
        gameId: gameC.gameId,
        gameTitle: gameC.title,
        installationId: 777001,
        repositoryId: 910001,
        owner: 'soisds-test',
        repositoryName: 'game-a-repo',
        fullName: 'soisds-test/game-a-repo',
        htmlUrl: 'https://github.com/soisds-test/game-a-repo',
        isActive: true
      });
    } catch (e) { dupRepoErr = e; }
    assert(dupRepoErr && dupRepoErr.code === 11000, 'Same repositoryId mapped to two games in same team must be rejected');
    pass('Duplicate game & repository prevention', 'Unique indexes blocked second repo on same game and duplicate repo in team');

    // 6. Unauthorized game mapping denial & cross-team access denial
    const unauthGameBind = await api('/api/github/me/repositories', {
      method: 'POST',
      headers: { Cookie: auth7.cookie, 'X-CSRF-Token': auth7.csrf, 'Content-Type': 'application/json' },
      body: JSON.stringify({ gameId: gameOther.gameId, fullName: 'soisds-test/game-c-repo' })
    });
    assert.strictEqual(unauthGameBind.status, 403, 'Team must not link repo to a game allocated to another team');

    const crossPatch = await api(`/api/github/me/repositories/${repoA._id}`, {
      method: 'PATCH',
      headers: { Cookie: authOther.cookie, 'X-CSRF-Token': authOther.csrf, 'Content-Type': 'application/json' },
      body: JSON.stringify({ gameId: gameOther.gameId })
    });
    assert.strictEqual(crossPatch.status, 404, 'Cross-team PATCH must be denied');

    const crossDel = await api(`/api/github/me/repositories/${repoA._id}`, {
      method: 'DELETE',
      headers: { Cookie: authOther.cookie, 'X-CSRF-Token': authOther.csrf }
    });
    assert.strictEqual(crossDel.status, 404, 'Cross-team DELETE must be denied');

    const crossAct = await api(`/api/github/me/repositories/${repoA._id}/activity`, {
      headers: { Cookie: authOther.cookie }
    });
    assert.strictEqual(crossAct.status, 404, 'Cross-team activity read must be denied');
    pass('Cross-team & unauthorized game denial', '403 on unallocated game, 404 on cross-team PATCH/DELETE/activity');

    // 7. Webhook attribution by immutable repository.id (even with renamed full_name!) & aggregated activity
    const pushB = JSON.stringify({
      ref: 'refs/heads/main',
      after: 'deadbeef11112222',
      repository: { id: 910002, full_name: 'soisds-test/game-b-renamed', name: 'game-b-renamed', html_url: 'https://github.com/soisds-test/game-b-renamed' },
      sender: { login: 'dev-b' },
      commits: [
        { id: 'deadbeef11112221', message: 'Add sprite physics', timestamp: new Date().toISOString() },
        { id: 'deadbeef11112222', message: 'Add boss AI', timestamp: new Date().toISOString() }
      ],
      head_commit: { id: 'deadbeef11112222', message: 'Add boss AI', author: { name: 'Dev B' }, timestamp: new Date().toISOString() }
    });
    const whB = await api('/api/github/webhook', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-GitHub-Event': 'push', 'X-GitHub-Delivery': 'multi-deliv-b1', 'X-Hub-Signature-256': signWebhook(pushB) },
      body: pushB
    });
    assert.strictEqual(whB.status, 200);
    assert.strictEqual(whB.json.repositoryId, 910002);

    const pushA = JSON.stringify({
      ref: 'refs/heads/main',
      after: 'cafe111122223333',
      repository: { id: 910001, full_name: 'soisds-test/game-a-repo' },
      sender: { login: 'dev-a' },
      commits: [{ id: 'cafe111122223333', message: 'Initial tilemap', timestamp: new Date().toISOString() }],
      head_commit: { id: 'cafe111122223333', message: 'Initial tilemap', author: { name: 'Dev A' }, timestamp: new Date().toISOString() }
    });
    const whA = await api('/api/github/webhook', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-GitHub-Event': 'push', 'X-GitHub-Delivery': 'multi-deliv-a1', 'X-Hub-Signature-256': signWebhook(pushA) },
      body: pushA
    });
    assert.strictEqual(whA.status, 200);

    // Check repo-specific activity vs aggregated team activity
    const actRepoB = await api(`/api/github/me/repositories/${repoB._id}/activity`, { headers: { Cookie: auth7.cookie } });
    assert.strictEqual(actRepoB.status, 200);
    assert.strictEqual(actRepoB.json.activities.length, 1);
    assert.strictEqual(actRepoB.json.activities[0].gameId, gameB.gameId);
    assert.strictEqual(actRepoB.json.repository.fullName, 'soisds-test/game-b-renamed');
    assert.strictEqual(actRepoB.json.repository.commitCount, 2);

    const aggAct = await api('/api/github/me/activity', { headers: { Cookie: auth7.cookie } });
    assert.strictEqual(aggAct.status, 200);
    assert.strictEqual(aggAct.json.activities.length, 2);
    assert(aggAct.json.activities.some(a => a.gameId === gameA.gameId));
    assert(aggAct.json.activities.some(a => a.gameId === gameB.gameId));

    // Verify Admin & Mentor dashboards aggregate multi-repo stats properly
    const admGh = await api('/api/admin/github/overview', { headers: { Cookie: adminCookie } });
    assert.strictEqual(admGh.status, 200);
    assert(admGh.json.stats.totalAllocatedGames === 1750);
    assert(admGh.json.stats.totalConnectedRepositories >= 2);
    pass('Immutable repoId webhook routing & aggregated activity', 'Renamed repo B routed to game B by ID; aggregated feed + admin overview verified');

    // 8. Individual repository disconnection (disconnect repoA, keep repoB active!)
    const delA = await api(`/api/github/me/repositories/${repoA._id}`, {
      method: 'DELETE',
      headers: { Cookie: auth7.cookie, 'X-CSRF-Token': auth7.csrf }
    });
    assert.strictEqual(delA.status, 200);
    const afterDelList = await api('/api/github/me/repositories', { headers: { Cookie: auth7.cookie } });
    assert.strictEqual(afterDelList.json.connectedCount, 1);
    assert.strictEqual(afterDelList.json.repositories[0].gameId, gameB.gameId);
    pass('Individual repository disconnection', 'Disconnected game A only; game B remained linked (1/7)');

    // Clean up test repo docs & activities
    await GitHubRepository.deleteMany({ teamId: team7Id });
    await GitHubActivity.deleteMany({ teamId: team7Id });
    await mongoose.disconnect();

    console.table(results);
    console.log(`\nALL ${results.length}/${results.length} MULTI-REPOSITORY TESTS PASSED.`);
  } finally {
    srv.kill();
  }
})().catch(err => {
  console.error('MULTI-REPO TEST FAILURE:', err);
  process.exit(1);
});
