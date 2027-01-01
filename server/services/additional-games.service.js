const crypto = require('crypto');
const mongoose = require('mongoose');
const { Game, Team, Allocation, AdditionalGameAllocation } = require('../models');
const { normalizeTeamId } = require('../middleware/validate');
const { recordAudit } = require('./audit.service');

const TARGET_GAMES_PER_TEAM = 10;

function normalizeGameId(val) {
  return String(val || '').toUpperCase().trim();
}

function normalizeGenre(val) {
  return String(val || '').trim().toLowerCase();
}

function normalizeDifficulty(val) {
  const s = String(val || '').trim().toLowerCase();
  if (s === 'easy') return 'Easy';
  if (s === 'hard') return 'Hard';
  return 'Medium';
}

function shuffleInPlace(arr) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = crypto.randomInt(0, i + 1);
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

/**
 * Compute live allocation state from real MongoDB records (never hardcoded).
 */
async function getAllocationSnapshot() {
  const [teams, latestAlloc, additionalAllocs, originalGamesCount, additionalGames] = await Promise.all([
    Team.find({}).select('teamId leaderName department facultyMentor').sort({ teamId: 1 }).lean(),
    Allocation.findOne({ status: { $in: ['Published', 'Locked'] } }).sort({ createdAt: -1 }).lean(),
    AdditionalGameAllocation.find({}).sort({ teamId: 1, slotOrder: 1, gameId: 1 }).lean(),
    Game.countDocuments({
      archived: false,
      $or: [
        { datasetSource: 'ORIGINAL' },
        { datasetSource: { $exists: false } },
        { datasetSource: null }
      ]
    }),
    Game.find({ archived: false, datasetSource: 'ADDITIONAL' }).sort({ gameId: 1 }).lean()
  ]);

  const allTeamIds = new Set(teams.map(t => normalizeTeamId(t.teamId)));
  const origAssignments = (latestAlloc?.assignments || []).map(a => ({
    gameId: normalizeGameId(a.gameId),
    teamId: normalizeTeamId(a.teamId)
  }));

  const origGameIds = [...new Set(origAssignments.map(a => a.gameId))];
  const origGameDocs = origGameIds.length
    ? await Game.find({ gameId: { $in: origGameIds } }).select('gameId title genre difficulty').lean()
    : [];
  const origGameMap = new Map(origGameDocs.map(g => [normalizeGameId(g.gameId), g]));
  const addGameMap = new Map(additionalGames.map(g => [normalizeGameId(g.gameId), g]));

  // Duplicate detection across original + additional
  const gameOwners = new Map();
  const duplicateGameIds = new Set();
  for (const a of origAssignments) {
    if (!gameOwners.has(a.gameId)) gameOwners.set(a.gameId, []);
    gameOwners.get(a.gameId).push({ teamId: a.teamId, type: 'ORIGINAL' });
  }
  for (const a of additionalAllocs) {
    const gid = normalizeGameId(a.gameId);
    const tid = normalizeTeamId(a.teamId);
    if (!gameOwners.has(gid)) gameOwners.set(gid, []);
    gameOwners.get(gid).push({ teamId: tid, type: 'ADDITIONAL' });
  }
  for (const [gid, owners] of gameOwners.entries()) {
    if (owners.length > 1) duplicateGameIds.add(gid);
  }

  // Per-team buckets
  const origByTeam = new Map();
  const addByTeam = new Map();
  for (const tid of allTeamIds) {
    origByTeam.set(tid, []);
    addByTeam.set(tid, []);
  }
  for (const a of origAssignments) {
    if (!origByTeam.has(a.teamId)) origByTeam.set(a.teamId, []);
    origByTeam.get(a.teamId).push(a.gameId);
  }
  for (const a of additionalAllocs) {
    const tid = normalizeTeamId(a.teamId);
    const gid = normalizeGameId(a.gameId);
    if (!addByTeam.has(tid)) addByTeam.set(tid, []);
    addByTeam.get(tid).push({ ...a, gameId: gid, teamId: tid });
  }

  let teamsOrig6 = 0;
  let teamsOrig7 = 0;
  let teamsOrig10 = 0;
  let unexpectedCountTeams = 0;
  let totalAdditionalRequired = 0;
  let teamsWith10 = 0;
  let incompleteAllocations = 0;

  const teamRows = teams.map(t => {
    const tid = normalizeTeamId(t.teamId);
    const origIds = origByTeam.get(tid) || [];
    const addList = addByTeam.get(tid) || [];
    const origCount = origIds.length;
    const addCount = addList.length;
    const totalCount = origCount + addCount;
    const requiredAdditional = Math.max(0, TARGET_GAMES_PER_TEAM - totalCount);
    const targetAdditionalFromOrig = Math.max(0, TARGET_GAMES_PER_TEAM - origCount);
    const unexpected = ![6, 7, 10].includes(origCount);

    if (origCount === 6) teamsOrig6++;
    else if (origCount === 7) teamsOrig7++;
    else if (origCount === 10) teamsOrig10++;
    else unexpectedCountTeams++;

    if (totalCount === TARGET_GAMES_PER_TEAM) teamsWith10++;
    if (totalCount < TARGET_GAMES_PER_TEAM) incompleteAllocations++;
    totalAdditionalRequired += requiredAdditional;

    const existingGenres = origIds
      .map(id => normalizeGenre(origGameMap.get(id)?.genre))
      .filter(Boolean);
    const addGenres = addList
      .map(a => normalizeGenre(addGameMap.get(a.gameId)?.genre))
      .filter(Boolean);

    const existingDiff = { Easy: 0, Medium: 0, Hard: 0 };
    origIds.forEach(id => {
      const d = normalizeDifficulty(origGameMap.get(id)?.difficulty);
      existingDiff[d]++;
    });
    addList.forEach(a => {
      const d = normalizeDifficulty(addGameMap.get(a.gameId)?.difficulty);
      existingDiff[d]++;
    });

    return {
      teamId: tid,
      leaderName: t.leaderName,
      department: t.department,
      facultyMentor: t.facultyMentor,
      originalCount: origCount,
      additionalCount: addCount,
      totalCount,
      requiredAdditional,
      targetAdditionalFromOrig,
      flagged: unexpected,
      originalGameIds: origIds,
      additionalGameIds: addList.map(a => a.gameId),
      existingGenres,
      assignedGenres: [...existingGenres, ...addGenres],
      difficultyCounts: existingDiff
    };
  });

  const allocatedAdditionalIds = new Set(additionalAllocs.map(a => normalizeGameId(a.gameId)));
  const extras = additionalGames.filter(g => !allocatedAdditionalIds.has(normalizeGameId(g.gameId)));

  const stats = {
    targetGamesPerTeam: TARGET_GAMES_PER_TEAM,
    totalExistingGames: originalGamesCount,
    totalAdditionalGamesImported: additionalGames.length,
    overallDatasetGames: originalGamesCount + additionalGames.length,
    totalTeams: teams.length,
    teamsOriginally6: teamsOrig6,
    teamsOriginally7: teamsOrig7,
    teamsOriginally10: teamsOrig10,
    unexpectedTeamsCount: unexpectedCountTeams,
    totalAdditionalGamesRequired: totalAdditionalRequired,
    totalAdditionalGamesAllocated: additionalAllocs.length,
    totalGamesAllocatedAcrossAllTeams: origAssignments.length + additionalAllocs.length,
    remainingExtras: extras.length,
    teamsWith10Of10: teamsWith10,
    incompleteAllocations,
    duplicateAllocationCount: duplicateGameIds.size,
    duplicateGameIds: [...duplicateGameIds],
    allocationVersion: latestAlloc?.version || null,
    allocationPublished: Boolean(latestAlloc)
  };

  return { stats, teamRows, extras, additionalGames, additionalAllocs, origAssignments };
}

/**
 * Compute balanced, duplicate-free additional game allocation plan (pure dry-run).
 * Never mutates the database.
 */
function buildAllocationPlan(snapshot) {
  const { teamRows, extras, stats } = snapshot;

  // Only allocate to eligible teams that need games to reach 10
  const eligibleTeams = teamRows.filter(t => t.requiredAdditional > 0);
  const totalNeeded = eligibleTeams.reduce((sum, t) => sum + t.requiredAdditional, 0);

  if (totalNeeded === 0) {
    return {
      ok: true,
      alreadyComplete: true,
      totalNeeded: 0,
      availableExtras: extras.length,
      projectedRemainingExtras: extras.length,
      plannedAssignments: [],
      teamSummaries: []
    };
  }

  if (extras.length < totalNeeded) {
    return {
      ok: false,
      error: `Not enough unallocated additional games: need ${totalNeeded}, available ${extras.length}. Import 1250_Extra_2D_Games_G1751-G3000.xlsx first.`,
      totalNeeded,
      availableExtras: extras.length
    };
  }

  // Shuffle candidate pool so distribution is randomized and fair across teams
  const pool = shuffleInPlace(extras.map(g => ({
    gameId: normalizeGameId(g.gameId),
    title: g.title,
    genre: g.genre || 'General',
    genreKey: normalizeGenre(g.genre || 'general'),
    difficulty: normalizeDifficulty(g.difficulty)
  })));

  // Round-robin pass so teams receive balanced difficulty & avoid duplicate genres
  const teamStates = eligibleTeams.map(t => ({
    teamId: t.teamId,
    leaderName: t.leaderName,
    department: t.department,
    originalCount: t.originalCount,
    existingAddCount: t.additionalCount,
    needed: t.requiredAdditional,
    genreSet: new Set(t.assignedGenres),
    diffCounts: { ...t.difficultyCounts },
    picks: []
  }));
  shuffleInPlace(teamStates);

  const usedGameIds = new Set();
  const maxRounds = Math.max(...teamStates.map(t => t.needed), 0);

  for (let round = 0; round < maxRounds; round++) {
    for (const ts of teamStates) {
      if (ts.picks.length >= ts.needed) continue;

      // Choose candidate minimizing: (1) duplicate genre penalty, (2) difficulty imbalance
      let bestIdx = -1;
      let bestScore = Infinity;

      const sampleScan = Math.min(pool.length, 60);
      for (let i = 0; i < sampleScan; i++) {
        const cand = pool[i];
        if (!cand || usedGameIds.has(cand.gameId)) continue;
        const genrePenalty = ts.genreSet.has(cand.genreKey) ? 100 : 0;
        const diffCount = ts.diffCounts[cand.difficulty] || 0;
        const minDiff = Math.min(ts.diffCounts.Easy, ts.diffCounts.Medium, ts.diffCounts.Hard);
        const diffPenalty = (diffCount - minDiff) * 10;
        const score = genrePenalty + diffPenalty;
        if (score < bestScore) {
          bestScore = score;
          bestIdx = i;
          if (score === 0) break;
        }
      }

      if (bestIdx === -1) {
        bestIdx = pool.findIndex(c => c && !usedGameIds.has(c.gameId));
      }
      if (bestIdx === -1) {
        return { ok: false, error: 'Ran out of unique games during allocation planning.' };
      }

      const [picked] = pool.splice(bestIdx, 1);
      usedGameIds.add(picked.gameId);
      ts.genreSet.add(picked.genreKey);
      ts.diffCounts[picked.difficulty] = (ts.diffCounts[picked.difficulty] || 0) + 1;
      ts.picks.push({
        gameId: picked.gameId,
        title: picked.title,
        genre: picked.genre,
        difficulty: picked.difficulty,
        slotOrder: ts.existingAddCount + ts.picks.length + 1
      });
    }
  }

  const plannedAssignments = [];
  const teamSummaries = teamStates
    .sort((a, b) => a.teamId.localeCompare(b.teamId))
    .map(ts => {
      for (const p of ts.picks) {
        plannedAssignments.push({
          gameId: p.gameId,
          teamId: ts.teamId,
          title: p.title,
          genre: p.genre,
          difficulty: p.difficulty,
          slotOrder: p.slotOrder
        });
      }
      return {
        teamId: ts.teamId,
        leaderName: ts.leaderName,
        department: ts.department,
        originalCount: ts.originalCount,
        existingAdditionalCount: ts.existingAddCount,
        addingCount: ts.picks.length,
        projectedTotal: ts.originalCount + ts.existingAddCount + ts.picks.length,
        games: ts.picks
      };
    });

  return {
    ok: true,
    alreadyComplete: false,
    totalNeeded,
    availableExtras: extras.length,
    projectedRemainingExtras: extras.length - plannedAssignments.length,
    projectedTotalAllocated: stats.totalGamesAllocatedAcrossAllTeams + plannedAssignments.length,
    plannedAssignments,
    teamSummaries
  };
}

/**
 * Commit an allocation atomically using MongoDB transaction (rolls back on any error).
 */
async function executeAutoAllocation({ actor = 'admin', actorRole = 'admin', ip = '' } = {}) {
  const snapshot = await getAllocationSnapshot();
  if (!snapshot.stats.allocationPublished) {
    return { ok: false, status: 400, error: 'Original allocation must be published before running additional allocation.' };
  }
  const plan = buildAllocationPlan(snapshot);
  if (!plan.ok) {
    return { ok: false, status: 400, error: plan.error, details: plan };
  }
  if (plan.alreadyComplete || plan.plannedAssignments.length === 0) {
    return {
      ok: true,
      idempotent: true,
      message: 'All eligible teams already have 10/10 games. No duplicate allocations created.',
      allocatedCount: 0,
      stats: snapshot.stats
    };
  }

  const batchId = `add-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
  const now = new Date();
  const docs = plan.plannedAssignments.map(a => ({
    gameId: a.gameId,
    teamId: a.teamId,
    allocationType: 'ADDITIONAL',
    source: 'AUTO',
    slotOrder: a.slotOrder,
    batchId,
    allocatedBy: actor,
    allocatedAt: now
  }));

  let usedTransaction = false;
  const session = await mongoose.startSession();
  try {
    try {
      await session.withTransaction(async () => {
        await AdditionalGameAllocation.insertMany(docs, { session, ordered: true });
        const gameOps = docs.map(d => ({
          updateOne: {
            filter: { gameId: d.gameId, datasetSource: 'ADDITIONAL', allocationType: 'EXTRA' },
            update: { $set: { allocationType: 'ADDITIONAL', allocatedTeamId: d.teamId } }
          }
        }));
        const bulkRes = await Game.bulkWrite(gameOps, { session, ordered: true });
        if (bulkRes.modifiedCount !== docs.length) {
          throw new Error(`Atomic state check failed: updated ${bulkRes.modifiedCount}/${docs.length} game records. Rolled back.`);
        }
      });
      usedTransaction = true;
    } catch (txErr) {
      const msg = String(txErr?.message || '');
      const isStandalone = msg.includes('Transaction numbers are only allowed on a replica set member or mongos') || txErr?.code === 20;
      if (!isStandalone) throw txErr;

      // Fallback atomic batch with compensating rollback for standalone MongoDB
      const insertedIds = [];
      try {
        const inserted = await AdditionalGameAllocation.insertMany(docs, { ordered: true });
        inserted.forEach(d => insertedIds.push(d.gameId));
        const gameOps = docs.map(d => ({
          updateOne: {
            filter: { gameId: d.gameId, datasetSource: 'ADDITIONAL', allocationType: 'EXTRA' },
            update: { $set: { allocationType: 'ADDITIONAL', allocatedTeamId: d.teamId } }
          }
        }));
        const bulkRes = await Game.bulkWrite(gameOps, { ordered: true });
        if (bulkRes.modifiedCount !== docs.length) {
          throw new Error(`Atomic state check failed: updated ${bulkRes.modifiedCount}/${docs.length} game records. Rolling back.`);
        }
      } catch (fbErr) {
        if (insertedIds.length > 0) {
          await AdditionalGameAllocation.deleteMany({ batchId });
          await Game.updateMany(
            { gameId: { $in: insertedIds }, datasetSource: 'ADDITIONAL' },
            { $set: { allocationType: 'EXTRA', allocatedTeamId: '' } }
          );
        }
        throw fbErr;
      }
    }
  } finally {
    await session.endSession();
  }

  const after = await getAllocationSnapshot();
  await recordAudit({
    action: 'ADDITIONAL_GAMES_AUTO_ALLOCATE',
    details: `Batch ${batchId}: allocated ${docs.length} additional games. Remaining Extras: ${after.stats.remainingExtras}. Teams 10/10: ${after.stats.teamsWith10Of10}/${after.stats.totalTeams}.`,
    actor,
    actorRole,
    ip
  });

  return {
    ok: true,
    idempotent: false,
    batchId,
    usedTransaction,
    allocatedCount: docs.length,
    stats: after.stats
  };
}

/**
 * Manually allocate one unallocated EXTRA game to an active team atomically.
 */
async function manualAllocateExtra({ gameId, teamId, actor = 'admin', actorRole = 'admin', ip = '' }) {
  const gid = normalizeGameId(gameId);
  const tid = normalizeTeamId(teamId);
  if (!/^G\d{4}$/.test(gid)) return { ok: false, status: 400, error: 'Invalid Game ID format' };
  if (!/^T\d{3}$/.test(tid)) return { ok: false, status: 400, error: 'Invalid Team ID format' };

  const team = await Team.findOne({ teamId: tid }).lean();
  if (!team) return { ok: false, status: 404, error: `Team ${tid} not found` };

  const game = await Game.findOne({ gameId: gid, archived: false }).lean();
  if (!game) return { ok: false, status: 404, error: `Game ${gid} not found` };
  if (game.datasetSource !== 'ADDITIONAL') {
    return { ok: false, status: 400, error: `Game ${gid} is not from the additional games dataset.` };
  }

  const existingAdd = await AdditionalGameAllocation.findOne({ gameId: gid }).lean();
  if (existingAdd) {
    return { ok: false, status: 409, error: `Game ${gid} is already allocated to Team ${existingAdd.teamId}.` };
  }

  const teamAddCount = await AdditionalGameAllocation.countDocuments({ teamId: tid });
  const now = new Date();
  const batchId = `manual-${Date.now()}`;

  const session = await mongoose.startSession();
  try {
    try {
      await session.withTransaction(async () => {
        await AdditionalGameAllocation.create([{
          gameId: gid,
          teamId: tid,
          allocationType: 'ADDITIONAL',
          source: 'MANUAL',
          slotOrder: teamAddCount + 1,
          batchId,
          allocatedBy: actor,
          allocatedAt: now
        }], { session });

        const upd = await Game.updateOne(
          { gameId: gid, datasetSource: 'ADDITIONAL', allocationType: 'EXTRA' },
          { $set: { allocationType: 'ADDITIONAL', allocatedTeamId: tid } },
          { session }
        );
        if (upd.modifiedCount !== 1) {
          throw new Error(`Game ${gid} is no longer available in Extras.`);
        }
      });
    } catch (txErr) {
      const msg = String(txErr?.message || '');
      const isStandalone = msg.includes('Transaction numbers are only allowed on a replica set member or mongos') || txErr?.code === 20;
      if (!isStandalone) throw txErr;

      await AdditionalGameAllocation.create({
        gameId: gid,
        teamId: tid,
        allocationType: 'ADDITIONAL',
        source: 'MANUAL',
        slotOrder: teamAddCount + 1,
        batchId,
        allocatedBy: actor,
        allocatedAt: now
      });
      const upd = await Game.updateOne(
        { gameId: gid, datasetSource: 'ADDITIONAL', allocationType: 'EXTRA' },
        { $set: { allocationType: 'ADDITIONAL', allocatedTeamId: tid } }
      );
      if (upd.modifiedCount !== 1) {
        await AdditionalGameAllocation.deleteOne({ gameId: gid, batchId });
        throw new Error(`Game ${gid} is no longer available in Extras.`);
      }
    }
  } finally {
    await session.endSession();
  }

  await recordAudit({
    action: 'ADDITIONAL_GAME_MANUAL_ALLOCATE',
    details: `Manually allocated Extra game ${gid} (${game.title}) to Team ${tid}`,
    actor,
    actorRole,
    targetTeamId: tid,
    ip
  });

  const after = await getAllocationSnapshot();
  return { ok: true, gameId: gid, teamId: tid, stats: after.stats };
}

/**
 * Import additional games safely without touching any ORIGINAL games or existing allocations.
 */
async function importAdditionalGames(gamesInput, { actor = 'admin', actorRole = 'admin', ip = '' } = {}) {
  const incoming = Array.isArray(gamesInput) ? gamesInput : [];
  if (!incoming.length) return { ok: false, status: 400, error: 'No additional games supplied.' };

  const seen = new Set();
  const duplicates = [];
  const invalid = [];
  const cleanGames = [];

  for (const raw of incoming) {
    const gameId = normalizeGameId(raw.gameId);
    const title = String(raw.title || '').trim();
    if (!/^G\d{4}$/.test(gameId) || !title) {
      invalid.push({ gameId, reason: 'Invalid Game ID or missing Title' });
      continue;
    }
    if (seen.has(gameId)) {
      duplicates.push(gameId);
      continue;
    }
    seen.add(gameId);
    cleanGames.push({
      gameId,
      title,
      genre: String(raw.genre || 'General').trim(),
      difficulty: normalizeDifficulty(raw.difficulty),
      coreMechanic: String(raw.coreMechanic || '').trim(),
      description: String(raw.description || '').trim(),
      objective: String(raw.objective || '').trim(),
      level1Focus: String(raw.level1Focus || '').trim(),
      level2Focus: String(raw.level2Focus || '').trim(),
      implementation2D: String(raw.implementation2D || '').trim(),
      scope12Hour: String(raw.scope12Hour || '').trim(),
      conceptOrigin: String(raw.conceptOrigin || '').trim(),
      originalRef: String(raw.originalRef || '').trim(),
      uniquenessCheck: String(raw.uniquenessCheck || '').trim()
    });
  }

  // Never overwrite ORIGINAL games
  const conflictOriginals = await Game.find({
    gameId: { $in: cleanGames.map(g => g.gameId) },
    $or: [
      { datasetSource: 'ORIGINAL' },
      { datasetSource: { $exists: false } }
    ]
  }).select('gameId').lean();

  if (conflictOriginals.length > 0) {
    return {
      ok: false,
      status: 409,
      error: `Refused import: ${conflictOriginals.length} Game ID(s) conflict with existing ORIGINAL games (e.g. ${conflictOriginals.slice(0, 5).map(g => g.gameId).join(', ')}).`
    };
  }

  const ops = cleanGames.map(g => ({
    updateOne: {
      filter: { gameId: g.gameId },
      update: {
        $set: {
          title: g.title,
          genre: g.genre,
          difficulty: g.difficulty,
          coreMechanic: g.coreMechanic,
          description: g.description,
          objective: g.objective,
          level1Focus: g.level1Focus,
          level2Focus: g.level2Focus,
          implementation2D: g.implementation2D,
          scope12Hour: g.scope12Hour,
          conceptOrigin: g.conceptOrigin,
          originalRef: g.originalRef,
          uniquenessCheck: g.uniquenessCheck,
          datasetSource: 'ADDITIONAL',
          archived: false
        },
        $setOnInsert: {
          allocationType: 'EXTRA',
          allocatedTeamId: ''
        }
      },
      upsert: true
    }
  }));

  const bulkRes = await Game.bulkWrite(ops, { ordered: false });
  await recordAudit({
    action: 'ADDITIONAL_GAMES_IMPORT',
    details: `Imported/updated ${cleanGames.length} additional games (inserted: ${bulkRes.upsertedCount}, modified: ${bulkRes.modifiedCount}, dupSkipped: ${duplicates.length}, invalid: ${invalid.length})`,
    actor,
    actorRole,
    ip
  });

  const snapshot = await getAllocationSnapshot();
  return {
    ok: true,
    importedCount: cleanGames.length,
    upsertedCount: bulkRes.upsertedCount,
    modifiedCount: bulkRes.modifiedCount,
    duplicateCount: duplicates.length,
    invalidCount: invalid.length,
    stats: snapshot.stats
  };
}

/**
 * Verify complete database allocation integrity across ORIGINAL, ADDITIONAL, and EXTRA.
 */
async function verifyIntegrity() {
  const snapshot = await getAllocationSnapshot();
  const { stats, teamRows, extras, additionalGames } = snapshot;

  const checks = {
    originalGamesPreserved: stats.totalExistingGames > 0,
    noDuplicateAllocations: stats.duplicateAllocationCount === 0,
    allTeamsAt10Of10: stats.totalTeams > 0 && stats.incompleteAllocations === 0 && stats.teamsWith10Of10 === stats.totalTeams,
    additionalPlusExtrasMatchesImported: (stats.totalAdditionalGamesAllocated + stats.remainingExtras) === stats.totalAdditionalGamesImported,
    overallEqualsOriginalPlusImported: stats.overallDatasetGames === (stats.totalExistingGames + stats.totalAdditionalGamesImported),
    noUnexpectedOriginalCounts: stats.unexpectedTeamsCount === 0,
    sixGameTeamsGot4: teamRows.filter(t => t.originalCount === 6).every(t => t.additionalCount === 4),
    sevenGameTeamsGot3: teamRows.filter(t => t.originalCount === 7).every(t => t.additionalCount === 3),
    extrasAllUnallocated: extras.every(g => g.allocationType === 'EXTRA' && !g.allocatedTeamId),
    noOverlapOriginalAndAdditional: additionalGames.every(g => g.datasetSource === 'ADDITIONAL')
  };

  return {
    ok: Object.values(checks).every(Boolean),
    checks,
    stats,
    flaggedTeams: teamRows.filter(t => t.flagged || t.totalCount !== TARGET_GAMES_PER_TEAM).map(t => ({
      teamId: t.teamId,
      originalCount: t.originalCount,
      additionalCount: t.additionalCount,
      totalCount: t.totalCount,
      flagged: t.flagged
    }))
  };
}

module.exports = {
  TARGET_GAMES_PER_TEAM,
  getAllocationSnapshot,
  buildAllocationPlan,
  executeAutoAllocation,
  manualAllocateExtra,
  importAdditionalGames,
  verifyIntegrity
};
