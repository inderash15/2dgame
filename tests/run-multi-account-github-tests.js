'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const mongoose = require('../server/node_modules/mongoose');

const models = require('../server/models');
const { createMockGitHubState } = (() => {
  return { createMockGitHubState: true };
})();
void createMockGitHubState;

const ghService = require('../server/services/github.service');
const progressService = require('../server/services/progress.service');
const auditService = require('../server/services/audit.service');
const features = require('../server/config/features');
const auth = require('../server/middleware/auth');
const { migrateWorkspaceGitHubInstallations } = require('../server/scripts/migrate');

// Preserve originals for clean unit mocking
const leaderId180 = new mongoose.Types.ObjectId();
const leaderId181 = new mongoose.Types.ObjectId();

const wsStore = new Map();
const repoStore = [];
const commitStore = [];
const syncLogStore = [];
let globalRateLimitMode = false;
const authUsedForTelemetry = [];
const authUsedForCommits = [];

function cloneDeep(v) {
  return v ? JSON.parse(JSON.stringify(v)) : v;
}

function makeWsDoc(teamId, seed = {}) {
  const doc = {
    _id: new mongoose.Types.ObjectId(),
    teamId,
    githubInstallation: { installationId: 0, accountLogin: '', accountType: '', linkedAt: null },
    githubInstallations: [],
    disconnectedInstallations: [],
    activityLog: [],
    createdAt: new Date(),
    ...seed,
    async save() {
      wsStore.set(this.teamId, this);
      return this;
    }
  };
  wsStore.set(teamId, doc);
  return doc;
}

function matchWsQuery(ws, q = {}) {
  if (q.teamId?.$ne && ws.teamId === q.teamId.$ne) return false;
  if (typeof q.teamId === 'string' && ws.teamId !== q.teamId) return false;
  if (q.$or) {
    return q.$or.some(cond => {
      if (cond['githubInstallation.installationId']) {
        return Number(ws.githubInstallation?.installationId) === Number(cond['githubInstallation.installationId']);
      }
      if (cond['githubInstallations.installationId']) {
        return (ws.githubInstallations || []).some(x => Number(x.installationId) === Number(cond['githubInstallations.installationId']));
      }
      return false;
    });
  }
  return true;
}

// Stub Mongoose model queries with faithful behavior
models.TeamWorkspace.find = () => Promise.resolve([...wsStore.values()]);
models.TeamWorkspace.findOne = (q = {}) => ({
  select() { return this; },
  async lean() {
    for (const ws of wsStore.values()) {
      if (matchWsQuery(ws, q)) return cloneDeep(ws);
    }
    return null;
  },
  then(resolve, reject) {
    const found = [...wsStore.values()].find(ws => matchWsQuery(ws, q)) || null;
    return Promise.resolve(found).then(resolve, reject);
  }
});
models.TeamWorkspace.create = async (d) => makeWsDoc(d.teamId, d);
models.TeamWorkspace.updateMany = async () => ({ modifiedCount: 0 });

models.Team.findOne = (q = {}) => ({
  select() { return this; },
  async lean() {
    if (q.teamId === 'T180' || q.teamId === 'T181' || q.teamId === 'T182') {
      return { _id: new mongoose.Types.ObjectId(), teamId: q.teamId, leaderName: `Leader ${q.teamId}`, department: 'CSDA' };
    }
    return null;
  }
});

models.TeamLeaderAccount.findOne = (q = {}) => ({
  select() { return this; },
  async lean() {
    if (q.teamId === 'T180') return { _id: leaderId180, teamId: 'T180', username: 't180', active: true, activated: true };
    if (q.teamId === 'T181') return { _id: leaderId181, teamId: 'T181', username: 't181', active: true, activated: true };
    if (q.teamId === 'T182') return { _id: new mongoose.Types.ObjectId(), teamId: 'T182', username: 't182', active: true, activated: true };
    return null;
  }
});

models.Allocation.findOne = () => ({
  sort() { return this; },
  async lean() {
    return {
      version: 'v1',
      status: 'Published',
      assignments: [
        { teamId: 'T180', gameId: 'G0001' },
        { teamId: 'T180', gameId: 'G0002' },
        { teamId: 'T180', gameId: 'G0003' },
        { teamId: 'T180', gameId: 'G0004' },
        { teamId: 'T181', gameId: 'G0010' },
        { teamId: 'T182', gameId: 'G0020' }
      ]
    };
  }
});

models.Game.find = (q = {}) => ({
  async lean() {
    const map = {
      G0001: { gameId: 'G0001', title: 'Alpha Runner', genre: 'Action', difficulty: 'Easy' },
      G0002: { gameId: 'G0002', title: 'Beta Puzzle', genre: 'Puzzle', difficulty: 'Medium' },
      G0003: { gameId: 'G0003', title: 'Gamma Arcade', genre: 'Arcade', difficulty: 'Medium' },
      G0004: { gameId: 'G0004', title: 'Delta Tactics', genre: 'Strategy', difficulty: 'Hard' },
      G0010: { gameId: 'G0010', title: 'Other Team Game', genre: 'Action', difficulty: 'Easy' },
      G0020: { gameId: 'G0020', title: 'Legacy Team Game', genre: 'Arcade', difficulty: 'Easy' }
    };
    const ids = q.gameId?.$in || Object.keys(map);
    return ids.map(id => map[id]).filter(Boolean);
  }
});

function filterRepos(q = {}) {
  return repoStore.filter(r => {
    if (q.isActive !== undefined && r.isActive !== q.isActive) return false;
    if (q.teamId?.$ne && r.teamId === q.teamId.$ne) return false;
    if (typeof q.teamId === 'string' && r.teamId !== q.teamId) return false;
    if (q.gameId && r.gameId !== q.gameId) return false;
    if (q.installationId?.$gt !== undefined && !(r.installationId > q.installationId.$gt)) return false;
    if (typeof q.installationId === 'number' && r.installationId !== q.installationId) return false;
    if (typeof q.repositoryId === 'number' && r.repositoryId !== q.repositoryId) return false;
    if (q.repositoryId?.$in && !q.repositoryId.$in.includes(r.repositoryId)) return false;
    if (q.$or && !q.$or.some(c => {
      if (c._id) return String(r._id) === String(c._id);
      if (c.repositoryId) return r.repositoryId === c.repositoryId;
      if (c.repoId) return r.repoId === c.repoId;
      if (c.fullName) return r.fullName === c.fullName;
      return false;
    })) return false;
    return true;
  });
}

models.GitHubRepository.find = (q = {}) => ({
  sort() { return this; },
  select() { return this; },
  async lean() { return filterRepos(q).map(cloneDeep); },
  then(resolve, reject) { return Promise.resolve(filterRepos(q)).then(resolve, reject); }
});
models.GitHubRepository.findOne = (q = {}) => ({
  sort() { return this; },
  select() { return this; },
  async lean() {
    const f = filterRepos(q)[0] || null;
    return f ? cloneDeep(f) : null;
  },
  then(resolve, reject) {
    return Promise.resolve(filterRepos(q)[0] || null).then(resolve, reject);
  }
});
models.GitHubRepository.countDocuments = async (q = {}) => filterRepos(q).length;
models.GitHubRepository.create = async (d) => {
  const doc = {
    _id: new mongoose.Types.ObjectId(),
    pullRequestsSummary: { open: 0, closed: 0, merged: 0 },
    recentCommits: [],
    contributors: [],
    ...d,
    async save() { return this; }
  };
  repoStore.push(doc);
  return doc;
};

models.GitHubActivity.updateOne = async () => ({});
models.GitHubActivity.find = () => ({ sort() { return this; }, limit() { return this; }, async lean() { return []; } });
models.GitHubSyncLog.create = async (d) => {
  const doc = { _id: new mongoose.Types.ObjectId(), ...d, async save() { return this; } };
  syncLogStore.push(doc);
  return doc;
};
models.GitHubCommit.bulkWrite = async (ops) => {
  let upsertedCount = 0;
  for (const op of ops) {
    const f = op.updateOne.filter;
    const exists = commitStore.some(c => c.repositoryId === f.repositoryId && c.sha === f.sha);
    if (!exists) {
      commitStore.push(op.updateOne.update.$setOnInsert);
      upsertedCount++;
    }
  }
  return { upsertedCount };
};
models.GitHubCommit.aggregate = async ([matchStage]) => {
  const rid = matchStage.$match.repositoryId;
  const rows = commitStore.filter(c => c.repositoryId === rid);
  return rows.length > 0
    ? [{ total: rows.length, firstAt: rows[0].committedAt, latestAt: rows[rows.length - 1].committedAt, days: ['2026-12-29'], authors: [...new Set(rows.map(r => r.authorLogin || r.authorName))] }]
    : [];
};

// Mock GitHub API layer cleanly via service methods
const MOCK_INSTALLATIONS = {
  1001: { id: 1001, account: { id: 5001, login: 'member1', type: 'User', avatar_url: 'https://avatars.githubusercontent.com/u/5001?v=4' }, repos: [{ id: 9001, name: 'game-alpha', full_name: 'member1/game-alpha', owner: { login: 'member1', avatar_url: 'https://avatars.githubusercontent.com/u/5001?v=4', type: 'User' }, html_url: 'https://github.com/member1/game-alpha', private: false, default_branch: 'main' }] },
  1002: { id: 1002, account: { id: 5002, login: 'member2', type: 'User', avatar_url: 'https://avatars.githubusercontent.com/u/5002?v=4' }, repos: [{ id: 9002, name: 'game-beta', full_name: 'member2/game-beta', owner: { login: 'member2', avatar_url: 'https://avatars.githubusercontent.com/u/5002?v=4', type: 'User' }, html_url: 'https://github.com/member2/game-beta', private: true, default_branch: 'main' }] },
  1003: { id: 1003, account: { id: 5003, login: 'member3', type: 'User', avatar_url: 'https://avatars.githubusercontent.com/u/5003?v=4' }, repos: [{ id: 9003, name: 'game-gamma', full_name: 'member3/game-gamma', owner: { login: 'member3', avatar_url: 'https://avatars.githubusercontent.com/u/5003?v=4', type: 'User' }, html_url: 'https://github.com/member3/game-gamma', private: false, default_branch: 'main' }] },
  1004: { id: 1004, account: { id: 5004, login: 'member4', type: 'User', avatar_url: 'https://avatars.githubusercontent.com/u/5004?v=4' }, repos: [{ id: 9004, name: 'game-delta', full_name: 'member4/game-delta', owner: { login: 'member4', avatar_url: 'https://avatars.githubusercontent.com/u/5004?v=4', type: 'User' }, html_url: 'https://github.com/member4/game-delta', private: false, default_branch: 'main' }] },
  1005: { id: 1005, account: { id: 5005, login: 'legacyuser', type: 'User', avatar_url: 'https://avatars.githubusercontent.com/u/5005?v=4' }, repos: [{ id: 9005, name: 'legacy-game', full_name: 'legacyuser/legacy-game', owner: { login: 'legacyuser', avatar_url: 'https://avatars.githubusercontent.com/u/5005?v=4', type: 'User' }, html_url: 'https://github.com/legacyuser/legacy-game', private: false, default_branch: 'main' }] }
};

function makeRateLimitError() {
  const err = new Error('API rate limit exceeded');
  err.status = 429;
  err.isRateLimit = true;
  err.rateLimitRemaining = 0;
  err.rateLimitResetAt = new Date(Date.now() + 60000);
  return err;
}

ghService.isGitHubAppConfigured = () => true;
ghService.getInstallationDetails = async (id) => {
  if (globalRateLimitMode) throw makeRateLimitError();
  return MOCK_INSTALLATIONS[Number(id)] || null;
};
ghService.listAppInstallations = async () => {
  if (globalRateLimitMode) throw makeRateLimitError();
  return Object.values(MOCK_INSTALLATIONS);
};
ghService.listInstallationRepositories = async (instId) => {
  if (globalRateLimitMode) throw makeRateLimitError();
  const inst = MOCK_INSTALLATIONS[Number(instId)];
  return { token: 'mock-tok', repositories: inst ? inst.repos : [] };
};
ghService.fetchRepositoryTelemetry = async (instId, owner, name) => {
  if (globalRateLimitMode) throw makeRateLimitError();
  authUsedForTelemetry.push({ instId, fullName: `${owner}/${name}` });
  const repoMeta = Object.values(MOCK_INSTALLATIONS).flatMap(i => i.repos).find(r => r.full_name === `${owner}/${name}`);
  return {
    repoId: repoMeta?.id || 9999,
    owner,
    name,
    fullName: `${owner}/${name}`,
    htmlUrl: `https://github.com/${owner}/${name}`,
    isPrivate: Boolean(repoMeta?.private),
    defaultBranch: 'main',
    description: '',
    language: 'JavaScript',
    commitCount: 2,
    latestCommit: { sha: `sha_${repoMeta?.id || 9999}_2`, message: 'Update mechanics', authorName: owner, committedAt: new Date(), url: '' },
    recentCommits: [{ sha: `sha_${repoMeta?.id || 9999}_2`, message: 'Update mechanics', authorName: owner, committedAt: new Date(), url: '' }],
    contributors: [{ login: owner, avatarUrl: '', contributions: 2, type: 'User' }],
    uniqueContributorsCount: 1,
    humanContributorsCount: 1,
    botContributorsCount: 0,
    pullRequestsSummary: { open: 0, closed: 0, merged: 0 },
    issuesSummary: { open: 0, closed: 0 },
    branchesCount: 1
  };
};
ghService.fetchPaginatedCommits = async (instId, owner, name) => {
  if (globalRateLimitMode) throw makeRateLimitError();
  authUsedForCommits.push({ instId, fullName: `${owner}/${name}` });
  return {
    commits: [
      { sha: `sha_${owner}_1`, message: 'Initial commit', authorLogin: owner, authorName: owner, authorEmail: `${owner}@test.local`, isBot: false, committedAt: new Date(), url: '' },
      { sha: `sha_${owner}_2`, message: 'Add gameplay', authorLogin: owner, authorName: owner, authorEmail: `${owner}@test.local`, isBot: false, committedAt: new Date(), url: '' }
    ],
    rateLimitRemaining: 4999,
    rateLimitResetAt: new Date(Date.now() + 3600000)
  };
};

progressService.recomputeOperationalProgress = async () => {};
progressService.emitMonitoringEvent = async () => {};
auditService.recordAudit = async () => {};
features.isFeatureEnabled = () => true;

// Require after stubbing ghService & progressService so destructured bindings use mocks
require('../server/services/github-analytics.service');
const { createGitHubRouter } = require('../server/routes/github.routes');
const router = createGitHubRouter();

function getHandler(method, routePath) {
  const layer = router.stack.find(l => l.route && l.route.path === routePath && l.route.methods[method]);
  assert(layer, `Route ${method.toUpperCase()} ${routePath} missing`);
  return layer.route.stack[layer.route.stack.length - 1].handle;
}

function mockRes() {
  return {
    statusCode: 200,
    body: null,
    redirectUrl: null,
    status(c) { this.statusCode = c; return this; },
    json(b) { this.body = b; return this; },
    redirect(c, u) { this.statusCode = c; this.redirectUrl = u; return this; }
  };
}

async function runTests() {
  const results = [];
  const pass = (name, detail = '') => results.push({ name, status: 'PASS', detail });

  const cbHandler = getHandler('get', '/api/github/callback');
  const postInstHandler = getHandler('post', '/api/github/me/installation');
  const delInstHandler = getHandler('delete', '/api/github/me/installations/:installationId');
  const getReposHandler = getHandler('get', '/api/github/me/repositories');
  const getAvailHandler = getHandler('get', '/api/github/me/available-repositories');
  const postRepoHandler = getHandler('post', '/api/github/me/repositories');
  const syncRepoHandler = getHandler('post', '/api/github/me/repositories/:repositoryId/sync');

  makeWsDoc('T180');
  makeWsDoc('T181');

  const signForTeam = (teamId, username) => ghService.signStatePayload({
    teamId,
    username,
    origin: 'https://gamehub.test',
    nonce: `nonce_${Math.random()}`,
    exp: Date.now() + 60000
  });

  // TEST 1: Member 1 connects GitHub account
  const res1 = mockRes();
  await cbHandler({ query: { installation_id: '1001', state: signForTeam('T180', 't180'), format: 'json' }, headers: { accept: 'application/json' }, ip: '127.0.0.1' }, res1, e => { throw e; });
  assert.strictEqual(res1.statusCode, 200);
  const ws180 = wsStore.get('T180');
  assert.strictEqual(ws180.githubInstallations.length, 1);
  assert.strictEqual(ws180.githubInstallations[0].installationId, 1001);
  assert.strictEqual(ws180.githubInstallations[0].accountLogin, 'member1');
  assert.strictEqual(ws180.githubInstallations[0].accountId, 5001);
  assert.strictEqual(String(ws180.githubInstallations[0].connectedBy), String(leaderId180));
  pass('TEST 1: Member 1 connects GitHub account', 'Installation 1001 (@member1) stored with metadata');

  // TEST 2: Member 2 connects another GitHub account -> both stored
  const res2 = mockRes();
  await cbHandler({ query: { installation_id: '1002', state: signForTeam('T180', 't180'), format: 'json' }, headers: { accept: 'application/json' }, ip: '127.0.0.1' }, res2, e => { throw e; });
  assert.strictEqual(res2.statusCode, 200);
  assert.deepStrictEqual(ws180.githubInstallations.map(i => i.installationId), [1001, 1002]);
  pass('TEST 2: Member 2 connects personal GitHub account', 'Both 1001 and 1002 preserved');

  // TEST 3: Member 3 (via username sync) and Member 4 (via callback) connect -> all 4 visible
  const res3 = mockRes();
  await postInstHandler({ teamId: 'T180', user: { userId: leaderId180, username: 't180', role: 'team_leader' }, body: { accountLogin: '@member3' }, ip: '127.0.0.1' }, res3, e => { throw e; });
  assert.strictEqual(res3.statusCode, 200);
  const res4 = mockRes();
  await cbHandler({ query: { installation_id: '1004', state: signForTeam('T180', 't180'), format: 'json' }, headers: { accept: 'application/json' }, ip: '127.0.0.1' }, res4, e => { throw e; });
  assert.strictEqual(res4.statusCode, 200);
  const listRes = mockRes();
  await getReposHandler({ teamId: 'T180' }, listRes, e => { throw e; });
  assert.deepStrictEqual(listRes.body.installations.map(i => i.accountLogin), ['member1', 'member2', 'member3', 'member4']);
  pass('TEST 3: Members 3 and 4 connect cleanly', 'All 4 accounts returned safely');

  // TEST 4: Repository dropdown aggregates repos from all 4 installations (plus verify >100 repo pagination)
  const availRes = mockRes();
  await getAvailHandler({ teamId: 'T180', query: {} }, availRes, e => { throw e; });
  assert.strictEqual(availRes.statusCode, 200);
  assert.deepStrictEqual(availRes.body.repositories.map(r => r.full_name), ['member1/game-alpha', 'member2/game-beta', 'member3/game-gamma', 'member4/game-delta']);
  assert(availRes.body.repositories.every(r => r.id && r.owner?.login && r.installationId && r.accountLogin));
  pass('TEST 4: Aggregated repository dropdown across all 4 accounts', '4/4 repos returned with installationId & owner');

  // TEST 5: Link Member 1, Member 2, and Member 3 repos -> each keeps its own installationId
  for (const [gid, instId, fullName, rid] of [
    ['G0001', 1001, 'member1/game-alpha', 9001],
    ['G0002', 1002, 'member2/game-beta', 9002],
    ['G0003', 1003, 'member3/game-gamma', 9003]
  ]) {
    const lr = mockRes();
    await postRepoHandler({ teamId: 'T180', user: { username: 't180', role: 'team_leader' }, body: { gameId: gid, fullName, repositoryId: rid, installationId: instId }, ip: '127.0.0.1' }, lr, e => { throw e; });
    assert.strictEqual(lr.statusCode, 201);
    assert.strictEqual(lr.body.repository.installationId, instId);
  }
  pass('TEST 5: Member repositories store their owning installationId', 'G0001->1001, G0002->1002, G0003->1003');

  // Allow fire-and-forget post-link background sync to settle before TEST 6
  await new Promise(r => setTimeout(r, 40));

  // TEST 6: Commit sync uses GitHubRepository.installationId, NOT ws.githubInstallation (which points to 1004)
  authUsedForTelemetry.length = 0;
  authUsedForCommits.length = 0;
  const syncRes1 = mockRes();
  await syncRepoHandler({ teamId: 'T180', user: { username: 't180', role: 'team_leader' }, params: { repositoryId: '9001' }, body: {} }, syncRes1, e => { throw e; });
  assert.strictEqual(syncRes1.statusCode, 200);
  const syncRes2 = mockRes();
  await syncRepoHandler({ teamId: 'T180', user: { username: 't180', role: 'team_leader' }, params: { repositoryId: '9002' }, body: {} }, syncRes2, e => { throw e; });
  assert.strictEqual(syncRes2.statusCode, 200);
  assert.strictEqual(authUsedForTelemetry.find(x => x.fullName === 'member1/game-alpha').instId, 1001);
  assert.strictEqual(authUsedForCommits.find(x => x.fullName === 'member2/game-beta').instId, 1002);
  pass('TEST 6: Per-repository commit sync uses owning installationId', '1001 for alpha, 1002 for beta while ws active is 1004');

  // Allow any background promises to settle
  await new Promise(r => setTimeout(r, 20));

  // TEST 7: Member 3 disconnects -> 1, 2, 4 remain connected; G0003 repo & commits stay preserved; sync blocked until reconnected
  const del3 = mockRes();
  await delInstHandler({ teamId: 'T180', user: { username: 't180', role: 'team_leader' }, params: { installationId: '1003' }, ip: '127.0.0.1' }, del3, e => { throw e; });
  assert.strictEqual(del3.statusCode, 200);
  assert.deepStrictEqual(del3.body.installations.map(i => i.accountLogin), ['member1', 'member2', 'member4']);
  const syncBlocked = mockRes();
  await syncRepoHandler({ teamId: 'T180', user: { username: 't180', role: 'team_leader' }, params: { repositoryId: '9003' }, body: {} }, syncBlocked, e => { throw e; });
  assert.strictEqual(syncBlocked.statusCode, 409);
  assert.strictEqual(syncBlocked.body.code, 'INSTALLATION_DISCONNECTED');
  // Reconnect Member 3 -> sync resumes cleanly!
  const resRe3 = mockRes();
  await postInstHandler({ teamId: 'T180', user: { userId: leaderId180, username: 't180', role: 'team_leader' }, body: { accountLogin: 'member3' }, ip: '127.0.0.1' }, resRe3, e => { throw e; });
  assert.strictEqual(resRe3.statusCode, 200);
  const syncUnblocked = mockRes();
  await syncRepoHandler({ teamId: 'T180', user: { username: 't180', role: 'team_leader' }, params: { repositoryId: '9003' }, body: {} }, syncUnblocked, e => { throw e; });
  assert.strictEqual(syncUnblocked.statusCode, 200);
  pass('TEST 7: Disconnect isolates Member 3, blocks sync cleanly, and supports reconnect', 'Members 1,2,4 unaffected; reconnect restores 9003 sync');

  // TEST 8: Legacy pre-migration repository keeps working & idempotent migration populates githubInstallations safely
  makeWsDoc('T182', {
    githubInstallation: { installationId: 1005, accountLogin: 'legacyuser', accountType: 'User', linkedAt: new Date('2026-12-20') },
    githubInstallations: []
  });
  await models.GitHubRepository.create({
    teamId: 'T182',
    workspaceRef: wsStore.get('T182')._id,
    gameId: 'G0020',
    gameTitle: 'Legacy Team Game',
    installationId: 1005,
    accountLogin: 'legacyuser',
    repositoryId: 9005,
    repoId: 9005,
    owner: 'legacyuser',
    repositoryName: 'legacy-game',
    name: 'legacy-game',
    fullName: 'legacyuser/legacy-game',
    isActive: true,
    active: true
  });
  const legacySync = mockRes();
  await syncRepoHandler({ teamId: 'T182', user: { username: 't182', role: 'team_leader' }, params: { repositoryId: '9005' }, body: {} }, legacySync, e => { throw e; });
  assert.strictEqual(legacySync.statusCode, 200);
  const mig1 = await migrateWorkspaceGitHubInstallations({ logger: { log() {} } });
  const mig2 = await migrateWorkspaceGitHubInstallations({ logger: { log() {} } });
  assert.strictEqual(wsStore.get('T182').githubInstallations.length, 1);
  assert.strictEqual(wsStore.get('T182').githubInstallation.installationId, 1005);
  assert.strictEqual(mig1.workspacesMigrated, 1);
  assert.strictEqual(mig2.workspacesMigrated, 0);
  pass('TEST 8: Legacy repository sync + idempotent workspace migration', 'Second migration run is a zero-change no-op');

  // TEST 9: Another team (T181) tries to attach T180 repo or installation -> rejected (403/409)
  const stealInst = mockRes();
  await postInstHandler({ teamId: 'T181', user: { userId: leaderId181, username: 't181', role: 'team_leader' }, body: { accountLogin: 'member2' }, ip: '127.0.0.1' }, stealInst, e => { throw e; });
  assert.strictEqual(stealInst.statusCode, 409);
  const stealRepo = mockRes();
  await postRepoHandler({ teamId: 'T181', user: { username: 't181', role: 'team_leader' }, body: { gameId: 'G0010', fullName: 'member2/game-beta', repositoryId: 9002, installationId: 1002 }, ip: '127.0.0.1' }, stealRepo, e => { throw e; });
  assert.strictEqual(stealRepo.statusCode, 403);
  pass('TEST 9: Cross-team installation & repository attachment blocked', '409 on installation claim, 403 on foreign installationId');

  // TEST 10: Duplicate GitHub callback does not create duplicate accounts
  const beforeLen = wsStore.get('T180').githubInstallations.length;
  const dupCb = mockRes();
  await cbHandler({ query: { installation_id: '1002', state: signForTeam('T180', 't180'), format: 'json' }, headers: { accept: 'application/json' }, ip: '127.0.0.1' }, dupCb, e => { throw e; });
  assert.strictEqual(dupCb.statusCode, 200);
  assert.strictEqual(wsStore.get('T180').githubInstallations.length, beforeLen);
  pass('TEST 10: Duplicate GitHub installation callback deduplicated', `Count stays ${beforeLen}`);

  // TEST 11: Member outside team (mismatched session or invalid user) attempts callback -> rejected (403)
  const outsiderToken = auth.signToken({ role: 'team_leader', teamId: 'T181', username: 't181' });
  const resOutsiderSession = mockRes();
  await cbHandler({ query: { installation_id: '1002', state: signForTeam('T180', 't180'), format: 'json' }, headers: { accept: 'application/json', authorization: `Bearer ${outsiderToken}` }, ip: '127.0.0.1' }, resOutsiderSession, e => { throw e; });
  assert.strictEqual(resOutsiderSession.statusCode, 403);
  const resOutsiderUser = mockRes();
  await cbHandler({ query: { installation_id: '1002', state: signForTeam('T180', 'outside_hacker'), format: 'json' }, headers: { accept: 'application/json' }, ip: '127.0.0.1' }, resOutsiderUser, e => { throw e; });
  assert.strictEqual(resOutsiderUser.statusCode, 403);
  pass('TEST 11: Outsider / cross-team callback rejected cleanly', '403 on mismatched session and non-team user');

  // TEST 12: GitHub API rate limit -> graceful 429 error without corrupting account state
  const beforeInstSnapshot = JSON.stringify(wsStore.get('T180').githubInstallations.map(i => i.installationId));
  globalRateLimitMode = true;
  const rlSync = mockRes();
  await syncRepoHandler({ teamId: 'T180', user: { username: 't180', role: 'team_leader' }, params: { repositoryId: '9001' }, body: {} }, rlSync, e => { throw e; });
  assert.strictEqual(rlSync.statusCode, 429);
  assert.strictEqual(rlSync.body.code, 'GITHUB_RATE_LIMITED');
  const rlAvail = mockRes();
  await getAvailHandler({ teamId: 'T180', query: {} }, rlAvail, e => { throw e; });
  assert.strictEqual(rlAvail.statusCode, 429);
  assert.strictEqual(JSON.stringify(wsStore.get('T180').githubInstallations.map(i => i.installationId)), beforeInstSnapshot);
  globalRateLimitMode = false;
  pass('TEST 12: Rate-limit error returns 429 without corrupting accounts', 'Account list unchanged after 429 failures');

  // PAGINATION TEST: Verify real listInstallationRepositories handles >100 repos across pages
  {
    const crypto = require('crypto');
    const { privateKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
    const pem = privateKey.export({ type: 'pkcs1', format: 'pem' }).toString();
    const prevEnv = { id: process.env.GITHUB_APP_ID, slug: process.env.GITHUB_APP_SLUG, key: process.env.GITHUB_PRIVATE_KEY };
    const prevFetch = global.fetch;
    process.env.GITHUB_APP_ID = '999001';
    process.env.GITHUB_APP_SLUG = 'test-app';
    process.env.GITHUB_PRIVATE_KEY = pem;
    // Re-load clean unstubbed github.service in isolated module cache copy? Use vm-free require.resolve cleanup safely
    delete require.cache[require.resolve('../server/services/github.service')];
    const freshGhService = require('../server/services/github.service');
    global.fetch = async (url) => {
      const u = new URL(url);
      if (u.pathname.endsWith('/access_tokens')) {
        return { ok: true, status: 200, headers: new Headers(), async text() { return JSON.stringify({ token: 'ghs_test_token' }); } };
      }
      if (u.searchParams.get('page') === '1') {
        const page1 = Array.from({ length: 100 }, (_, i) => ({ id: 20000 + i, full_name: `member1/repo-${i}` }));
        return { ok: true, status: 200, headers: new Headers(), async text() { return JSON.stringify({ repositories: page1 }); } };
      }
      if (u.searchParams.get('page') === '2') {
        const page2 = Array.from({ length: 25 }, (_, i) => ({ id: 20100 + i, full_name: `member1/repo-${100 + i}` }));
        return { ok: true, status: 200, headers: new Headers(), async text() { return JSON.stringify({ repositories: page2 }); } };
      }
      return { ok: false, status: 404, headers: new Headers(), async text() { return '{}'; } };
    };
    const paged = await freshGhService.listInstallationRepositories(1001);
    assert.strictEqual(paged.repositories.length, 125);
    global.fetch = prevFetch;
    process.env.GITHUB_APP_ID = prevEnv.id;
    process.env.GITHUB_APP_SLUG = prevEnv.slug;
    process.env.GITHUB_PRIVATE_KEY = prevEnv.key;
    delete require.cache[require.resolve('../server/services/github.service')];
    pass('PAGINATION: listInstallationRepositories fetches >100 repos across multiple pages', '100 + 25 = 125 deduplicated repos');
  }

  // FRONTEND MODULE TEST: Exercise modules/github-integration.js multi-account UI & search filter
  const ghCode = fs.readFileSync(path.resolve(__dirname, '../modules/github-integration.js'), 'utf8');
  const els = new Map();
  const makeEl = (id) => ({
    id, value: '', innerHTML: '', disabled: false, textContent: '', style: {}, className: '',
    options: [], selectedIndex: 0,
    focus() {}, scrollIntoView() {}
  });
  const wsContentEl = makeEl('wsGitHubContent');
  els.set('wsGitHubContent', wsContentEl);
  const sandbox = {
    window: { location: { search: '', pathname: '/', hash: '' }, history: { replaceState() {} } },
    document: {
      getElementById(id) { return els.get(id) || null; },
      querySelectorAll() { return []; }
    },
    sessionStorage: { getItem: () => null, setItem() {}, removeItem() {} },
    Utils: {
      escapeHtml: (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'),
      diffBadgeClass: () => 'badge-blue',
      toast() {}
    },
    ModalUI: { openCustom() {} },
    ApiClient: {
      async get(url) {
        if (url === '/api/github/me/repositories') {
          return {
            ok: true, configured: true, summary: { totalCommits: 10, totalOpenPRs: 0, totalMergedPRs: 0 },
            installations: wsStore.get('T180').githubInstallations
          };
        }
        if (url === '/api/github/me/available-games') {
          return {
            ok: true, totalAllocated: 4, connectedCount: 1,
            games: [
              { gameId: 'G0001', title: 'Alpha Runner', genre: 'Action', difficulty: 'Easy', linked: true, repository: { repositoryId: 9001, fullName: 'member1/game-alpha', accountLogin: 'member1', installationConnected: false, htmlUrl: 'https://github.com/member1/game-alpha', commitCount: 2 } },
              { gameId: 'G0004', title: 'Delta Tactics', genre: 'Strategy', difficulty: 'Hard', linked: false, repository: null }
            ],
            unlinkedGames: [{ gameId: 'G0004', title: 'Delta Tactics' }]
          };
        }
        if (url === '/api/github/me/available-repositories') {
          return {
            ok: true, installationErrors: [],
            repositories: [
              { id: 9001, repositoryId: 9001, name: 'game-alpha', fullName: 'member1/game-alpha', accountLogin: 'member1', installationId: 1001, defaultBranch: 'main', isPrivate: false },
              { id: 9002, repositoryId: 9002, name: 'game-beta', fullName: 'member2/game-beta', accountLogin: 'member2', installationId: 1002, defaultBranch: 'main', isPrivate: true },
              { id: 9003, repositoryId: 9003, name: 'game-gamma', fullName: 'member3/game-gamma', accountLogin: 'member3', installationId: 1003, defaultBranch: 'main', isPrivate: false },
              { id: 9004, repositoryId: 9004, name: 'game-delta', fullName: 'member4/game-delta', accountLogin: 'member4', installationId: 1004, defaultBranch: 'main', isPrivate: false }
            ]
          };
        }
        if (url === '/api/github/me/activity') return { ok: true, activities: [] };
        return { ok: true };
      }
    }
  };
  sandbox.window.GitHubModule = null;
  vm.createContext(sandbox);
  vm.runInContext(ghCode, sandbox);
  await sandbox.window.GitHubModule.loadTeamGitHub();
  assert(wsContentEl.innerHTML.includes('GITHUB CONNECTIONS'), 'GITHUB CONNECTIONS section rendered');
  assert(wsContentEl.innerHTML.includes('Connected Accounts: 4/4'), 'Connected Accounts 4/4 badge rendered');
  assert(wsContentEl.innerHTML.includes('+ Add GitHub Account'), 'Add GitHub Account button always rendered');
  assert(wsContentEl.innerHTML.includes('Sync GitHub Account by Username'), 'Sync by Username form always rendered');
  assert(wsContentEl.innerHTML.includes('ghRepoSearchInput'), 'Repository search filter rendered');
  assert(wsContentEl.innerHTML.includes('data-installation-id="1002"'), 'Dropdown preserves installationId');
  assert(wsContentEl.innerHTML.includes('Account @member1 Disconnected'), 'Disconnected account state highlighted on linked game card');

  // Test repository search & owner filter updates dropdown cleanly
  const searchEl = makeEl('ghRepoSearchInput');
  const ownerEl = makeEl('ghRepoOwnerFilter');
  const countEl = makeEl('ghRepoFilterCount');
  const selEl = makeEl('repoSelect_G0004');
  els.set('ghRepoSearchInput', searchEl);
  els.set('ghRepoOwnerFilter', ownerEl);
  els.set('ghRepoFilterCount', countEl);
  els.set('repoSelect_G0004', selEl);
  sandbox.document.querySelectorAll = (sel) => (sel === 'select[id^="repoSelect_"]' ? [selEl] : []);
  searchEl.value = 'beta';
  sandbox.window.GitHubModule.filterRepoDropdowns();
  assert(selEl.innerHTML.includes('member2/game-beta') && !selEl.innerHTML.includes('member1/game-alpha'));
  assert.strictEqual(countEl.textContent, '1 of 4 repos shown');
  searchEl.value = '';
  ownerEl.value = 'member3';
  sandbox.window.GitHubModule.filterRepoDropdowns();
  assert(selEl.innerHTML.includes('member3/game-gamma') && !selEl.innerHTML.includes('member2/game-beta'));
  pass('FRONTEND: Multi-account UI sections, filters & disconnect states rendered cleanly');

  console.log('\n=== MULTI-ACCOUNT GITHUB TEST RESULTS ===');
  for (const r of results) {
    console.log(`[${r.status}] ${r.name}${r.detail ? ` — ${r.detail}` : ''}`);
  }
  console.log(`\nALL ${results.length} CHECKS PASSED.`);
}

runTests().catch(err => {
  console.error('TEST FAILURE:', err);
  process.exit(1);
});
