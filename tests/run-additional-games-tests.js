'use strict';

const assert = require('assert');
const http = require('http');
const path = require('path');
const express = require(path.resolve(__dirname, '../server/node_modules/express'));
const cookieParser = require(path.resolve(__dirname, '../server/node_modules/cookie-parser'));

const { signToken } = require('../server/middleware/auth');
const models = require('../server/models');
const svc = require('../server/services/additional-games.service');
const { createAdditionalGamesRouter } = require('../server/routes/additional-games.routes');

// In-memory test double representing the EXACT real DB counts:
// 263 teams: 91 with 6 original games (546) + 172 with 7 original games (1204) = 1750 original games
// + 1250 additional games (G1751..G3000) in EXTRA state.
// ZERO changes touch any real MongoDB collection!
function buildTestFixture() {
  const genres = ['Puzzle', 'Racing', 'Platformer', 'Arcade', 'Strategy', 'Simulation', 'Adventure', 'Rhythm', 'Sports', 'Tower Defense'];
  const diffs = ['Easy', 'Medium', 'Hard'];

  const teams = [];
  const origAssignments = [];
  let gNum = 1;
  for (let i = 1; i <= 263; i++) {
    const teamId = `T${String(i).padStart(3, '0')}`;
    const origCount = i <= 91 ? 6 : 7;
    teams.push({
      teamId,
      leaderName: `Leader ${i}`,
      department: i % 2 === 0 ? 'AIML' : 'AIDS',
      facultyMentor: 'Dr. Mentor'
    });
    for (let k = 0; k < origCount; k++) {
      origAssignments.push({ gameId: `G${String(gNum).padStart(4, '0')}`, teamId });
      gNum++;
    }
  }
  assert.strictEqual(origAssignments.length, 1750);

  const games = [];
  for (let i = 1; i <= 1750; i++) {
    games.push({
      gameId: `G${String(i).padStart(4, '0')}`,
      title: `Orig ${i}`,
      genre: genres[i % genres.length],
      difficulty: diffs[i % diffs.length],
      datasetSource: 'ORIGINAL',
      allocationType: 'ORIGINAL',
      allocatedTeamId: '',
      archived: false
    });
  }
  for (let i = 1751; i <= 3000; i++) {
    games.push({
      gameId: `G${String(i).padStart(4, '0')}`,
      title: `Extra ${i}`,
      genre: genres[(i * 3) % genres.length],
      difficulty: diffs[i % diffs.length],
      datasetSource: 'ADDITIONAL',
      allocationType: 'EXTRA',
      allocatedTeamId: '',
      archived: false
    });
  }

  return { teams, origAssignments, games, addAllocs: [] };
}

async function run() {
  let passed = 0;
  const check = async (name, fn) => {
    await fn();
    passed++;
    console.log(`PASS: ${name}`);
  };

  const fx = buildTestFixture();

  // Wire pure in-memory snapshot for buildAllocationPlan & verify logic
  function makeSnapshot() {
    const teamsOrig = new Map(fx.teams.map(t => [t.teamId, []]));
    fx.origAssignments.forEach(a => teamsOrig.get(a.teamId).push(a.gameId));
    const teamsAdd = new Map(fx.teams.map(t => [t.teamId, []]));
    fx.addAllocs.forEach(a => teamsAdd.get(a.teamId).push(a));
    const gMap = new Map(fx.games.map(g => [g.gameId, g]));

    const teamRows = fx.teams.map(t => {
      const origIds = teamsOrig.get(t.teamId);
      const addList = teamsAdd.get(t.teamId);
      const diffCounts = { Easy: 0, Medium: 0, Hard: 0 };
      origIds.forEach(id => { diffCounts[gMap.get(id).difficulty]++; });
      addList.forEach(a => { diffCounts[gMap.get(a.gameId).difficulty]++; });
      return {
        teamId: t.teamId,
        leaderName: t.leaderName,
        department: t.department,
        facultyMentor: t.facultyMentor,
        originalCount: origIds.length,
        additionalCount: addList.length,
        totalCount: origIds.length + addList.length,
        requiredAdditional: Math.max(0, 10 - (origIds.length + addList.length)),
        flagged: ![6, 7, 10].includes(origIds.length),
        originalGameIds: origIds,
        additionalGameIds: addList.map(a => a.gameId),
        assignedGenres: [...origIds, ...addList.map(a => a.gameId)].map(id => gMap.get(id).genre.toLowerCase()),
        difficultyCounts: diffCounts
      };
    });

    const usedAdd = new Set(fx.addAllocs.map(a => a.gameId));
    const extras = fx.games.filter(g => g.datasetSource === 'ADDITIONAL' && !usedAdd.has(g.gameId));

    return {
      stats: {
        totalExistingGames: 1750,
        totalAdditionalGamesImported: 1250,
        overallDatasetGames: 3000,
        totalTeams: 263,
        teamsOriginally6: 91,
        teamsOriginally7: 172,
        totalAdditionalGamesRequired: teamRows.reduce((s, r) => s + r.requiredAdditional, 0),
        totalAdditionalGamesAllocated: fx.addAllocs.length,
        totalGamesAllocatedAcrossAllTeams: fx.origAssignments.length + fx.addAllocs.length,
        remainingExtras: extras.length,
        teamsWith10Of10: teamRows.filter(r => r.totalCount === 10).length,
        incompleteAllocations: teamRows.filter(r => r.totalCount < 10).length,
        duplicateAllocationCount: 0,
        unexpectedTeamsCount: 0
      },
      teamRows,
      extras
    };
  }

  await check('dry-run allocation plan matches exact 91×4 + 172×3 = 880 & 370 Extras math', () => {
    const snap = makeSnapshot();
    assert.strictEqual(snap.stats.totalAdditionalGamesRequired, 880);
    assert.strictEqual(snap.stats.remainingExtras, 1250);

    const plan = svc.buildAllocationPlan(snap);
    assert.strictEqual(plan.ok, true);
    assert.strictEqual(plan.alreadyComplete, false);
    assert.strictEqual(plan.totalNeeded, 880);
    assert.strictEqual(plan.plannedAssignments.length, 880);
    assert.strictEqual(plan.projectedRemainingExtras, 370);
    assert.strictEqual(plan.projectedTotalAllocated, 2630);

    // Every planned gameId must be strictly unique & within G1751..G3000
    const seen = new Set();
    for (const a of plan.plannedAssignments) {
      assert(!seen.has(a.gameId), `Duplicate game ${a.gameId}`);
      seen.add(a.gameId);
      const n = parseInt(a.gameId.slice(1), 10);
      assert(n >= 1751 && n <= 3000, `Unexpected game ID ${a.gameId}`);
    }

    // Verify every 6-game team gets +4 and every 7-game team gets +3
    for (const ts of plan.teamSummaries) {
      assert.strictEqual(ts.projectedTotal, 10);
      assert.strictEqual(ts.addingCount, ts.originalCount === 6 ? 4 : 3);
    }

    // Commit into in-memory fixture
    plan.plannedAssignments.forEach(a => fx.addAllocs.push(a));
  });

  await check('re-running buildAllocationPlan is 100% idempotent (0 new assignments)', () => {
    const snapAfter = makeSnapshot();
    assert.strictEqual(snapAfter.stats.teamsWith10Of10, 263);
    assert.strictEqual(snapAfter.stats.incompleteAllocations, 0);
    assert.strictEqual(snapAfter.stats.totalAdditionalGamesAllocated, 880);
    assert.strictEqual(snapAfter.stats.remainingExtras, 370);
    assert.strictEqual(snapAfter.stats.totalAdditionalGamesAllocated + snapAfter.stats.remainingExtras, 1250);

    const secondPlan = svc.buildAllocationPlan(snapAfter);
    assert.strictEqual(secondPlan.ok, true);
    assert.strictEqual(secondPlan.alreadyComplete, true);
    assert.strictEqual(secondPlan.plannedAssignments.length, 0);
  });

  // Route authorization tests (Extras must be strictly Admin-only!)
  models.TeamLeaderAccount.findOne = () => ({
    select: () => ({ lean: async () => ({ active: true, activated: true, tokenVersion: 1, teamId: 'T001', username: 't001', leaderName: 'Leader 1' }) })
  });
  models.Mentor.findOne = () => ({
    select: () => ({ lean: async () => ({ active: true, username: 'mentor1', displayName: 'Mentor 1' }) })
  });
  models.HodUser.findOne = () => ({
    select: () => ({ lean: async () => ({ active: true, username: 'hod.aiml', displayName: 'HOD AIML', department: 'AIML' }) })
  });
  models.ObserverUser.findOne = () => ({
    select: () => ({ lean: async () => ({ active: true, username: 'observer', displayName: 'Observer' }) })
  });

  const app = express();
  app.use(express.json());
  app.use(cookieParser());
  app.use(createAdditionalGamesRouter());
  const server = await new Promise(r => { const s = app.listen(0, '127.0.0.1', () => r(s)); });

  const req = (urlPath, token = '') => new Promise((resolve, reject) => {
    const headers = token ? { Authorization: `Bearer ${token}` } : {};
    http.get({ hostname: '127.0.0.1', port: server.address().port, path: urlPath, headers }, res => {
      let raw = '';
      res.on('data', c => { raw += c; });
      res.on('end', () => resolve({ status: res.statusCode, raw }));
    }).on('error', reject);
  });

  const tLeader = signToken({ role: 'team_leader', teamId: 'T001', username: 't001', tokenVersion: 1, exp: Date.now() + 60000 });
  const tMentor = signToken({ role: 'faculty_mentor', username: 'mentor1', displayName: 'Mentor 1', exp: Date.now() + 60000 });
  const tHod = signToken({ role: 'hod', username: 'hod.aiml', displayName: 'HOD AIML', department: 'AIML', exp: Date.now() + 60000 });
  const tObs = signToken({ role: 'observer', username: 'observer', displayName: 'Observer', exp: Date.now() + 60000 });

  try {
    await check('Extras endpoint rejects unauthenticated (401) and all non-admin roles (403)', async () => {
      assert.strictEqual((await req('/api/admin/additional-games/extras')).status, 401);
      assert.strictEqual((await req('/api/admin/additional-games/extras', tLeader)).status, 403);
      assert.strictEqual((await req('/api/admin/additional-games/extras', tMentor)).status, 403);
      assert.strictEqual((await req('/api/admin/additional-games/extras', tHod)).status, 403);
      assert.strictEqual((await req('/api/admin/additional-games/extras', tObs)).status, 403);
    });

    await check('Auto-allocate endpoint rejects non-admin roles (403)', async () => {
      assert.strictEqual((await req('/api/admin/additional-games/stats', tLeader)).status, 403);
      assert.strictEqual((await req('/api/admin/additional-games/preview', tMentor)).status, 403);
      assert.strictEqual((await req('/api/admin/additional-games/verify', tHod)).status, 403);
    });
  } finally {
    await new Promise(r => server.close(r));
  }

  console.log(`\nALL ${passed} ADDITIONAL GAMES TESTS PASSED.`);
}

run().catch(err => {
  console.error('TEST FAILED:', err);
  process.exit(1);
});
