const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });
const mongoose = require('mongoose');
const {
  Team, Allocation, Game, TeamWorkspace, TeamLeaderAccount, EvaluationRubric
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

  const summary = {
    teamsScanned: teams.length,
    workspacesCreated,
    totalWorkspaces: await TeamWorkspace.countDocuments(),
    leaderAccountsCreated,
    totalLeaderAccounts: await TeamLeaderAccount.countDocuments()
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

module.exports = { runMigration, ensureDefaultRubric, DEFAULT_RUBRIC_CRITERIA };
