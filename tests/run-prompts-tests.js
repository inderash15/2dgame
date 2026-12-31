'use strict';

const assert = require('assert');
const crypto = require('crypto');
const http = require('http');
const path = require('path');
const express = require(path.resolve(__dirname, '../server/node_modules/express'));
const cookieParser = require(path.resolve(__dirname, '../server/node_modules/cookie-parser'));

// Load models and patch DB calls in-memory so zero writes touch any real database
const models = require('../server/models');
const { signToken } = require('../server/middleware/auth');
const promptsService = require('../server/services/prompts.service');
const { createPromptsRouter } = require('../server/routes/prompts.routes');

const fakeWorkspaces = new Map();
const fakeAlloc = {
  version: 'test-v1',
  status: 'Published',
  assignments: [
    { teamId: 'T001', gameId: 'G0001' },
    { teamId: 'T001', gameId: 'G0002' },
    { teamId: 'T002', gameId: 'G0003' },
    { teamId: 'T129', gameId: 'G0062' },
    { teamId: 'T129', gameId: 'G0261' },
    { teamId: 'T129', gameId: 'G0280' },
    { teamId: 'T129', gameId: 'G0618' },
    { teamId: 'T129', gameId: 'G1089' },
    { teamId: 'T129', gameId: 'G1491' }
  ]
};
const fakeGames = [
  { gameId: 'G0001', title: 'Circuit Shuffle', genre: 'Puzzle', difficulty: 'Easy' },
  { gameId: 'G0002', title: 'Color Vault', genre: 'Puzzle', difficulty: 'Medium' },
  { gameId: 'G0003', title: 'Box Logic', genre: 'Puzzle', difficulty: 'Medium' },
  { gameId: 'G0062', title: 'Desert Rally', genre: 'Racing', difficulty: 'Medium' },
  { gameId: 'G0261', title: 'Train Switch Race', genre: 'Racing', difficulty: 'Hard' },
  { gameId: 'G0280', title: 'Farm Manager', genre: 'Simulation', difficulty: 'Easy' },
  { gameId: 'G0618', title: 'Horology Theodolite', genre: 'Puzzle', difficulty: 'Hard' },
  { gameId: 'G1089', title: 'Jade Alembic', genre: 'Alchemy', difficulty: 'Medium' },
  { gameId: 'G1491', title: 'Fjord Autoclave', genre: 'Simulation', difficulty: 'Hard' }
];
const fakeAccounts = {
  T001: { active: true, activated: true, tokenVersion: 1, teamId: 'T001', username: 't001', leaderName: 'Leader One' },
  T002: { active: true, activated: true, tokenVersion: 1, teamId: 'T002', username: 't002', leaderName: 'Leader Two' },
  T129: { active: true, activated: true, tokenVersion: 1, teamId: 'T129', username: 't129', leaderName: 'RASHVANDH A' }
};

function makeWorkspaceDoc(teamId) {
  const doc = {
    teamId,
    selectedGameId: 'G0001',
    promptProgress: [],
    markModified() {},
    async save() {
      fakeWorkspaces.set(teamId, doc);
      return doc;
    }
  };
  fakeWorkspaces.set(teamId, doc);
  return doc;
}

// Stub Mongoose queries cleanly for isolated unit/integration testing
models.TeamLeaderAccount.findOne = (q) => ({
  select: () => ({
    lean: async () => fakeAccounts[q.teamId] || null
  })
});
models.Mentor.findOne = () => ({
  select: () => ({
    lean: async () => ({ active: true, username: 'mentor1', displayName: 'Mentor One' })
  })
});
models.TeamWorkspace.findOne = async (q) => fakeWorkspaces.get(q.teamId) || null;
models.Team.findOne = (q) => ({
  lean: async () => ({ _id: `obj-${q.teamId}`, teamId: q.teamId })
});
models.TeamWorkspace.create = async (data) => makeWorkspaceDoc(data.teamId);
models.Allocation.findOne = () => ({
  sort: () => ({
    lean: async () => fakeAlloc
  })
});
models.AdditionalGameAllocation.find = () => ({
  sort: () => ({
    lean: async () => []
  })
});
models.Game.find = (q) => ({
  lean: async () => {
    const ids = new Set(q?.gameId?.$in || []);
    return fakeGames.filter(g => ids.has(g.gameId));
  }
});

function reqJson(server, method, urlPath, { token = '', body = null } = {}) {
  return new Promise((resolve, reject) => {
    const addr = server.address();
    const payload = body !== null ? JSON.stringify(body) : null;
    const headers = {};
    if (token) headers.Authorization = `Bearer ${token}`;
    if (payload !== null) {
      headers['Content-Type'] = 'application/json';
      headers['Content-Length'] = Buffer.byteLength(payload);
    }
    const req = http.request({
      hostname: '127.0.0.1',
      port: addr.port,
      path: urlPath,
      method,
      headers
    }, res => {
      let raw = '';
      res.on('data', chunk => { raw += chunk; });
      res.on('end', () => {
        let json = null;
        try { json = JSON.parse(raw); } catch { /* ignore */ }
        resolve({ status: res.statusCode, json, raw });
      });
    });
    req.on('error', reject);
    if (payload !== null) req.write(payload);
    req.end();
  });
}

async function run() {
  let passed = 0;
  function check(name, fn) {
    return Promise.resolve().then(fn).then(() => {
      passed++;
      console.log(`PASS: ${name}`);
    });
  }

  // 1. Service-level exact dataset check
  await check('promptsService loads private JSON and returns exact 20 prompts for G0001', () => {
    const data = promptsService.getGamePrompts('g0001');
    assert(data, 'Expected G0001 data');
    assert.strictEqual(data.gameId, 'G0001');
    assert.strictEqual(data.prompts.length, 20);
    assert.strictEqual(data.level1.length, 10);
    assert.strictEqual(data.level2.length, 10);
    assert.deepStrictEqual(data.level1.map(p => p.step), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    assert.deepStrictEqual(data.level2.map(p => p.step), [11, 12, 13, 14, 15, 16, 17, 18, 19, 20]);
    assert(data.prompts[0].text.startsWith('G0001 / Circuit Shuffle / Step 01 of 20'));
    assert(data.prompts[19].text.startsWith('G0001 / Circuit Shuffle / Step 20 of 20'));
    assert.strictEqual(promptsService.getGamePrompts('G9999'), null);
  });

  // Mount minimal Express app with exact production static guard + prompts router
  const app = express();
  app.use(express.json());
  app.use(cookieParser());
  app.use((req, res, next) => {
    const p = req.path.toLowerCase();
    if (p.startsWith('/server') || p.startsWith('/tests') || p.startsWith('/backups') ||
        p.includes('.env') || p.startsWith('/.git')) {
      return res.status(403).json({ error: 'Forbidden' });
    }
    next();
  });
  app.use(createPromptsRouter());
  app.use((err, _req, res, _next) => {
    res.status(err.status || 500).json({ error: err.message });
  });

  const server = await new Promise(resolve => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });

  const tokenT001 = signToken({ role: 'team_leader', teamId: 'T001', username: 't001', tokenVersion: 1, exp: Date.now() + 60000 });
  const tokenT002 = signToken({ role: 'team_leader', teamId: 'T002', username: 't002', tokenVersion: 1, exp: Date.now() + 60000 });
  const tokenT129 = signToken({ role: 'team_leader', teamId: 'T129', username: 't129', tokenVersion: 1, exp: Date.now() + 60000 });
  const tokenMentor = signToken({ role: 'faculty_mentor', username: 'mentor1', displayName: 'Mentor One', exp: Date.now() + 60000 });

  try {
    await check('static path to private JSON dataset is blocked with 403', async () => {
      const r = await reqJson(server, 'GET', '/server/private_storage/game_prompts_dataset.json');
      assert.strictEqual(r.status, 403);
    });

    await check('static path to bundled gzip dataset is blocked with 403', async () => {
      const r = await reqJson(server, 'GET', '/server/data/game_prompts_dataset.json.gz');
      assert.strictEqual(r.status, 403);
    });

    await check('promptsService loads bundled gzip dataset directly (Render production mode)', () => {
      const prev = process.env.PROMPTS_DATASET_PATH;
      process.env.PROMPTS_DATASET_PATH = path.resolve(__dirname, '../server/data/game_prompts_dataset.json.gz');
      promptsService.clearDatasetCache();
      try {
        const info = promptsService.getDatasetInfo();
        assert.strictEqual(info.available, true);
        assert.strictEqual(info.format, 'json.gz');
        assert.strictEqual(info.gameCount, 1750);
        assert.strictEqual(info.totalPrompts, 35000);
      } finally {
        if (prev === undefined) delete process.env.PROMPTS_DATASET_PATH;
        else process.env.PROMPTS_DATASET_PATH = prev;
        promptsService.clearDatasetCache();
      }
    });

    await check('unauthenticated GET /api/workspace/me/prompts returns 401', async () => {
      const r = await reqJson(server, 'GET', '/api/workspace/me/prompts');
      assert.strictEqual(r.status, 401);
    });

    await check('unauthenticated GET /api/workspace/me/prompts/G0001 returns 401', async () => {
      const r = await reqJson(server, 'GET', '/api/workspace/me/prompts/G0001');
      assert.strictEqual(r.status, 401);
    });

    await check('non-team-leader role (faculty_mentor) returns 403', async () => {
      const r = await reqJson(server, 'GET', '/api/workspace/me/prompts', { token: tokenMentor });
      assert.strictEqual(r.status, 403);
    });

    await check('T001 GET /api/workspace/me/prompts returns only T001 allocated games (no prompt bodies)', async () => {
      const r = await reqJson(server, 'GET', '/api/workspace/me/prompts', { token: tokenT001 });
      assert.strictEqual(r.status, 200);
      assert.strictEqual(r.json.ok, true);
      assert.deepStrictEqual(r.json.games.map(g => g.gameId), ['G0001', 'G0002']);
      assert.strictEqual(r.json.games[0].promptCount, 20);
      assert.strictEqual(r.json.games[0].prompts, undefined, 'Summary must not dump prompt bodies');
    });

    await check('T001 GET /api/workspace/me/prompts/G0001 returns exact 20 prompts split into Level 1 and Level 2', async () => {
      const r = await reqJson(server, 'GET', '/api/workspace/me/prompts/G0001', { token: tokenT001 });
      assert.strictEqual(r.status, 200);
      assert.strictEqual(r.json.ok, true);
      assert.strictEqual(r.json.game.gameId, 'G0001');
      assert.strictEqual(r.json.prompts.length, 20);
      assert.strictEqual(r.json.level1.length, 10);
      assert.strictEqual(r.json.level2.length, 10);
      assert.strictEqual(r.json.progress.completedCount, 0);
      assert.strictEqual(r.json.progress.currentStep, 1);
    });

    await check('T001 cannot access T002 game G0003 (403 Forbidden)', async () => {
      const r = await reqJson(server, 'GET', '/api/workspace/me/prompts/G0003', { token: tokenT001 });
      assert.strictEqual(r.status, 403);
    });

    await check('T002 cannot access T001 game G0001 (403 Forbidden)', async () => {
      const r = await reqJson(server, 'GET', '/api/workspace/me/prompts/G0001', { token: tokenT002 });
      assert.strictEqual(r.status, 403);
    });

    await check('invalid Game ID format returns 400', async () => {
      const r = await reqJson(server, 'GET', '/api/workspace/me/prompts/NOTAGAME', { token: tokenT001 });
      assert.strictEqual(r.status, 400);
    });

    await check('PATCH progress toggles Level 1 & Level 2 steps and persists currentStep', async () => {
      let r = await reqJson(server, 'PATCH', '/api/workspace/me/prompts/G0001/progress', {
        token: tokenT001,
        body: { toggleStep: 1, currentStep: 2 }
      });
      assert.strictEqual(r.status, 200);
      assert.deepStrictEqual(r.json.progress.completedSteps, [1]);
      assert.strictEqual(r.json.progress.level1Completed, 1);
      assert.strictEqual(r.json.progress.level2Completed, 0);
      assert.strictEqual(r.json.progress.currentStep, 2);
      assert.strictEqual(r.json.progress.pct, 5);

      r = await reqJson(server, 'PATCH', '/api/workspace/me/prompts/G0001/progress', {
        token: tokenT001,
        body: { toggleStep: 11, currentStep: 12 }
      });
      assert.strictEqual(r.status, 200);
      assert.deepStrictEqual(r.json.progress.completedSteps, [1, 11]);
      assert.strictEqual(r.json.progress.level1Completed, 1);
      assert.strictEqual(r.json.progress.level2Completed, 1);
      assert.strictEqual(r.json.progress.currentStep, 12);
      assert.strictEqual(r.json.progress.pct, 10);

      // Untoggle step 1
      r = await reqJson(server, 'PATCH', '/api/workspace/me/prompts/G0001/progress', {
        token: tokenT001,
        body: { toggleStep: 1 }
      });
      assert.strictEqual(r.status, 200);
      assert.deepStrictEqual(r.json.progress.completedSteps, [11]);
      assert.strictEqual(r.json.progress.level1Completed, 0);
      assert.strictEqual(r.json.progress.level2Completed, 1);
      assert.strictEqual(r.json.progress.pct, 5);
    });

    await check('PATCH progress on unallocated game returns 403', async () => {
      const r = await reqJson(server, 'PATCH', '/api/workspace/me/prompts/G0003/progress', {
        token: tokenT001,
        body: { toggleStep: 1 }
      });
      assert.strictEqual(r.status, 403);
    });

    await check('PATCH progress rejects out-of-range step numbers with 400', async () => {
      const r = await reqJson(server, 'PATCH', '/api/workspace/me/prompts/G0001/progress', {
        token: tokenT001,
        body: { currentStep: 21 }
      });
      assert.strictEqual(r.status, 400);
    });

    await check('Team T129 (AIML) receives all 6 allocated games with exact 20 prompts each and cannot access unallocated G0001', async () => {
      const summary = await reqJson(server, 'GET', '/api/workspace/me/prompts', { token: tokenT129 });
      assert.strictEqual(summary.status, 200);
      const expected = ['G0062', 'G0261', 'G0280', 'G0618', 'G1089', 'G1491'];
      assert.deepStrictEqual(summary.json.games.map(g => g.gameId), expected);
      for (const gid of expected) {
        const r = await reqJson(server, 'GET', `/api/workspace/me/prompts/${gid}`, { token: tokenT129 });
        assert.strictEqual(r.status, 200, `Expected 200 for ${gid}`);
        assert.strictEqual(r.json.prompts.length, 20);
        assert.strictEqual(r.json.level1.length, 10);
        assert.strictEqual(r.json.level2.length, 10);
        for (const p of r.json.prompts) {
          const stepStr = String(p.step).padStart(2, '0');
          assert(
            p.text.startsWith(`${gid} / ${r.json.game.title} / Step ${stepStr} of 20`),
            `Header mismatch for ${gid} step ${stepStr}`
          );
        }
      }
      const forbidden = await reqJson(server, 'GET', '/api/workspace/me/prompts/G0001', { token: tokenT129 });
      assert.strictEqual(forbidden.status, 403);
    });

    await check('full dataset SHA-256 integrity matches extraction report', () => {
      const fs = require('fs');
      const raw = JSON.parse(fs.readFileSync(promptsService.getDatasetPath(), 'utf8'));
      const hasher = crypto.createHash('sha256');
      for (const [gid, gdata] of Object.entries(raw.games)) {
        for (const p of gdata.prompts) {
          hasher.update(`${gid}|${p.step}|`, 'utf8');
          hasher.update(p.text, 'utf8');
          hasher.update(Buffer.from([0]));
        }
      }
      assert.strictEqual(hasher.digest('hex'), raw.metadata.exact_prompts_sha256);
    });
  } finally {
    await new Promise(resolve => server.close(resolve));
  }

  console.log(`\nALL ${passed} PROMPT INTEGRATION TESTS PASSED.`);
}

run().catch(err => {
  console.error('TEST FAILED:', err);
  process.exit(1);
});
