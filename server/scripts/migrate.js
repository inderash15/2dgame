const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });
const mongoose = require('mongoose');
const {
  Team, Allocation, Game, TeamWorkspace, TeamLeaderAccount, EvaluationRubric, GitHubRepository, GitHubActivity
} = require('../models');

const DEFAULT_RUBRIC_CRITERIA = [
  { key: 'game_functionality', label: 'Game functionality', maxMarks: 25, description: 'Core gameplay loop, mechanics, collision, win/lose states, and stability' },
  { key: 'creativity_innovation', label: 'Creativity and innovation', maxMarks: 20, description: 'Originality of concept execution, mechanics adaptation, and level design' },
  { key: 'technical_implementation', label: 'Technical implementation', maxMarks: 20, description: 'Code quality, 2D engine/canvas architecture, modularity, and GitHub workflow' },
  { key: 'ui_ux', label: 'User interface and experience', maxMarks: 15, description: 'Visual clarity, controls responsiveness, HUD, audio/visual polish' },
  { key: 'documentation', label: 'Documentation', maxMarks: 10, description: 'README, PDF project documentation, architecture notes, and submission completeness' },
  { key: 'presentation_demo', label: 'Presentation and demonstration', maxMarks: 10, description: 'Playable demo clarity, explanation of features, and Q&A readiness' }
];

async function ensureDefaultRubric() {
  const existing = await EvaluationRubric.findOne({ active: true });
  if (!existing) {
    await EvaluationRubric.create({
      name: 'Default 2D Game Evaluation Rubric',
      active: true,
      criteria: DEFAULT_RUBRIC_CRITERIA,
      totalMaxMarks: 100,
      updatedBy: 'migration'
    });
    console.log('Created default EvaluationRubric (100 marks)');
  }
  return EvaluationRubric.findOne({ active: true });
}

async function migrateGitHubRepositories({ teamGamesMap = null, gameMap = null } = {}) {
  // 1. Drop legacy single-repository-per-team unique index if present
  try {
    const indexes = await GitHubRepository.collection.indexes();
    for (const idx of indexes) {
      if (idx.name === 'teamId_1_active_1' && idx.unique) {
        await GitHubRepository.collection.dropIndex('teamId_1_active_1');
        console.log('Dropped legacy unique index teamId_1_active_1 on githubrepositories');
      }
    }
  } catch (err) {
    // Collection may not exist yet on fresh DB
    if (err.codeName !== 'NamespaceNotFound') {
      console.warn('GitHub index check note:', err.message);
    }
  }

  // Ensure multi-repository indexes are in place
  await GitHubRepository.createIndexes();
  await GitHubActivity.createIndexes();

  // 2. Backfill any existing single-repo documents safely without deleting records
  const legacyRepos = await GitHubRepository.find({
    $or: [
      { gameId: { $exists: false } },
      { gameId: '' },
      { repositoryId: { $exists: false } },
      { repositoryName: { $exists: false } },
      { isActive: { $exists: false } }
    ]
  });

  if (legacyRepos.length > 0 && (!teamGamesMap || !gameMap)) {
    const [latestAlloc, games] = await Promise.all([
      Allocation.findOne({ status: { $in: ['Published', 'Locked'] } }).sort({ createdAt: -1 }).lean(),
      Game.find({ archived: false }).select('gameId title').lean()
    ]);
    gameMap = new Map(games.map(g => [g.gameId, g]));
    teamGamesMap = new Map();
    if (latestAlloc && Array.isArray(latestAlloc.assignments)) {
      for (const a of latestAlloc.assignments) {
        const tid = String(a.teamId || '').toUpperCase().trim();
        if (!teamGamesMap.has(tid)) teamGamesMap.set(tid, []);
        teamGamesMap.get(tid).push(a.gameId);
      }
    }
  }

  let migratedRepos = 0;
  for (const repo of legacyRepos) {
    const tid = String(repo.teamId || '').toUpperCase().trim();
    const ws = await TeamWorkspace.findOne({ teamId: tid });
    const teamGames = teamGamesMap?.get(tid) || [];
    const fallbackGameId = repo.gameId || ws?.selectedGameId || teamGames[0] || 'UNASSIGNED';
    const game = gameMap?.get(fallbackGameId);

    repo.gameId = fallbackGameId;
    if (!repo.gameTitle && game?.title) repo.gameTitle = game.title;
    if (!repo.repositoryId && repo.repoId) repo.repositoryId = repo.repoId;
    if (!repo.repoId && repo.repositoryId) repo.repoId = repo.repositoryId;
    if (!repo.repositoryName && repo.name) repo.repositoryName = repo.name;
    if (!repo.name && repo.repositoryName) repo.name = repo.repositoryName;
    if (repo.isActive === undefined) repo.isActive = repo.active !== false;
    repo.active = repo.isActive;
    if (!repo.commitCount && Array.isArray(repo.recentCommits)) {
      repo.commitCount = repo.recentCommits.length;
    }
    await repo.save();

    if (ws && repo.installationId && !ws.githubInstallation?.installationId) {
      ws.githubInstallation = {
        installationId: repo.installationId,
        accountLogin: repo.accountLogin || repo.owner || '',
        accountType: repo.accountType || '',
        linkedAt: repo.connectedAt || repo.createdAt || new Date()
      };
      await ws.save();
    }

    await GitHubActivity.updateMany(
      { repoRef: repo._id, $or: [{ gameId: '' }, { gameId: { $exists: false } }, { repositoryId: 0 }, { repositoryId: { $exists: false } }] },
      {
        $set: {
          gameId: repo.gameId,
          gameTitle: repo.gameTitle || '',
          repositoryId: repo.repositoryId || 0,
          repositoryName: repo.repositoryName || ''
        }
      }
    );
    migratedRepos++;
  }

  return { migratedRepos };
}

async function migrateWorkspaceGitHubInstallations({ logger = console } = {}) {
  const workspaces = await TeamWorkspace.find({});
  const activeRepos = await GitHubRepository.find({
    isActive: true,
    installationId: { $gt: 0 }
  }).select('teamId installationId accountLogin accountType connectedAt createdAt').lean();

  const reposByTeam = new Map();
  for (const r of activeRepos) {
    const tid = String(r.teamId || '').toUpperCase().trim();
    if (!reposByTeam.has(tid)) reposByTeam.set(tid, []);
    reposByTeam.get(tid).push(r);
  }

  let workspacesScanned = 0;
  let workspacesMigrated = 0;
  let installationsAdded = 0;
  let alreadyMigrated = 0;

  for (const ws of workspaces) {
    workspacesScanned++;
    const tid = String(ws.teamId || '').toUpperCase().trim();
    const existingList = Array.isArray(ws.githubInstallations) ? ws.githubInstallations : [];
    const seen = new Set(existingList.map(i => Number(i.installationId)).filter(Boolean));
    const disconnectedSet = new Set((ws.disconnectedInstallations || []).map(Number).filter(Boolean));

    const toAdd = [];
    const legacyId = Number(ws.githubInstallation?.installationId || 0);
    if (legacyId > 0 && !seen.has(legacyId) && !disconnectedSet.has(legacyId)) {
      seen.add(legacyId);
      toAdd.push({
        installationId: legacyId,
        accountLogin: ws.githubInstallation.accountLogin || '',
        accountId: 0,
        accountType: ws.githubInstallation.accountType || '',
        avatarUrl: '',
        connectedBy: null,
        addedBy: 'migration',
        connectedAt: ws.githubInstallation.linkedAt || ws.createdAt || new Date(),
        linkedAt: ws.githubInstallation.linkedAt || ws.createdAt || new Date(),
        updatedAt: new Date()
      });
    }

    // Backfill any additional active repo installations only when workspace was not yet populated
    if (existingList.length === 0) {
      for (const r of (reposByTeam.get(tid) || [])) {
        const rid = Number(r.installationId || 0);
        if (rid > 0 && !seen.has(rid) && !disconnectedSet.has(rid)) {
          seen.add(rid);
          toAdd.push({
            installationId: rid,
            accountLogin: r.accountLogin || '',
            accountId: 0,
            accountType: r.accountType || '',
            avatarUrl: '',
            connectedBy: null,
            addedBy: 'migration',
            connectedAt: r.connectedAt || r.createdAt || new Date(),
            linkedAt: r.connectedAt || r.createdAt || new Date(),
            updatedAt: new Date()
          });
        }
      }
    }

    if (toAdd.length > 0) {
      ws.githubInstallations = [...existingList, ...toAdd];
      if (!legacyId && toAdd[0]) {
        ws.githubInstallation = {
          installationId: toAdd[0].installationId,
          accountLogin: toAdd[0].accountLogin,
          accountType: toAdd[0].accountType,
          linkedAt: toAdd[0].linkedAt
        };
      }
      await ws.save();
      workspacesMigrated++;
      installationsAdded += toAdd.length;
    } else if (existingList.length > 0) {
      alreadyMigrated++;
    }
  }

  const summary = { workspacesScanned, workspacesMigrated, installationsAdded, alreadyMigrated };
  if (logger?.log) logger.log('Workspace githubInstallations migration (idempotent):', summary);
  return summary;
}

async function runMigration({ disconnect = true } = {}) {
  if (!process.env.MONGODB_URI) {
    throw new Error('MONGODB_URI is not set');
  }
  if (mongoose.connection.readyState !== 1) {
    await mongoose.connect(process.env.MONGODB_URI);
  }

  await ensureDefaultRubric();

  const [teams, latestAlloc, games] = await Promise.all([
    Team.find().lean(),
    Allocation.findOne({ status: { $in: ['Published', 'Locked'] } }).sort({ createdAt: -1 }).lean(),
    Game.find({ archived: false }).select('gameId title description objective').lean()
  ]);

  const gameMap = new Map(games.map(g => [g.gameId, g]));
  const teamGamesMap = new Map();
  if (latestAlloc && Array.isArray(latestAlloc.assignments)) {
    for (const a of latestAlloc.assignments) {
      const tid = String(a.teamId || '').toUpperCase().trim();
      if (!teamGamesMap.has(tid)) teamGamesMap.set(tid, []);
      teamGamesMap.get(tid).push(a.gameId);
    }
  }

  let workspacesCreated = 0;
  let leaderAccountsCreated = 0;

  for (const t of teams) {
    const teamId = String(t.teamId).toUpperCase().trim();
    const assignedGameIds = teamGamesMap.get(teamId) || [];
    const primaryGameId = assignedGameIds[0] || '';
    const primaryGame = gameMap.get(primaryGameId);

    const wsRes = await TeamWorkspace.updateOne(
      { teamId },
      {
        $setOnInsert: {
          teamId,
          teamRef: t._id,
          selectedGameId: primaryGameId,
          projectTitle: primaryGame ? primaryGame.title : `Team ${teamId} 2D Game Project`,
          projectDescription: primaryGame ? (primaryGame.description || '') : '',
          projectObjectives: primaryGame && primaryGame.objective ? [primaryGame.objective] : [],
          deadlines: [],
          files: [],
          feedbackEntries: [],
          activityLog: [{
            type: 'workspace_initialized',
            summary: 'Team workspace initialized by migration',
            actor: 'system',
            actorRole: 'system',
            createdAt: new Date()
          }],
          operationalProgress: {
            completionPct: 0,
            taskScore: 0,
            milestoneScore: 0,
            activityScore: 0,
            submissionScore: 0,
            totalTasks: 0,
            completedTasks: 0,
            totalMilestones: 0,
            completedMilestones: 0,
            delayedMilestones: 0,
            latestSubmissionStatus: 'None'
          }
        }
      },
      { upsert: true }
    );
    if (wsRes.upsertedCount > 0) workspacesCreated++;

    const username = teamId.toLowerCase();
    const acctRes = await TeamLeaderAccount.updateOne(
      { teamId },
      {
        $setOnInsert: {
          teamId,
          teamRef: t._id,
          username,
          leaderName: t.leaderName,
          registerNumber: t.registerNumber || '',
          activated: false,
          active: true,
          tokenVersion: 0
        }
      },
      { upsert: true }
    );
    if (acctRes.upsertedCount > 0) leaderAccountsCreated++;
  }

  const ghMigration = await migrateGitHubRepositories({ teamGamesMap, gameMap });
  const wsInstallMigration = await migrateWorkspaceGitHubInstallations();

  const summary = {
    teamsScanned: teams.length,
    workspacesCreated,
    totalWorkspaces: await TeamWorkspace.countDocuments(),
    leaderAccountsCreated,
    totalLeaderAccounts: await TeamLeaderAccount.countDocuments(),
    migratedGitHubRepos: ghMigration.migratedRepos,
    migratedWorkspaceInstallations: wsInstallMigration.installationsAdded
  };

  console.log('Migration complete (idempotent):', summary);
  if (disconnect) await mongoose.disconnect();
  return summary;
}

if (require.main === module) {
  runMigration().catch(err => {
    console.error('Migration failed:', err);
    process.exit(1);
  });
}

module.exports = { runMigration, ensureDefaultRubric, migrateGitHubRepositories, migrateWorkspaceGitHubInstallations, DEFAULT_RUBRIC_CRITERIA };
