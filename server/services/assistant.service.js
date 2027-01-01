const {
  Game,
  Team,
  Mentor,
  Allocation,
  Announcement,
  TeamWorkspace,
  TeamTask,
  Milestone,
  GitHubRepository,
  GitHubActivity,
  GitHubCommit,
  StudentGitHubIdentity,
  GitHubSyncLog,
  ProjectSubmission,
  Evaluation
} = require('../models');
const { normalizeTeamId, cleanString } = require('../middleware/validate');

function escapeRegex(s) {
  return String(s || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

async function gatherLiveContext(question, user) {
  const isAdmin = user.role === 'admin' || user.role === 'superadmin';
  const q = String(question || '').trim();
  const qLower = q.toLowerCase();

  // Scope filter: Admin sees all; Mentor sees only assigned teams
  let scopedTeamIds = null;
  if (!isAdmin) {
    const myTeams = await Team.find({ facultyMentor: user.displayName }).select('teamId').lean();
    scopedTeamIds = myTeams.map(t => t.teamId);
  }
  const teamMatch = scopedTeamIds ? { teamId: { $in: scopedTeamIds } } : {};

  // Extract explicit entities from question
  const teamIdsInQ = [...new Set((q.toUpperCase().match(/\bT\d{3}\b/g) || []).map(normalizeTeamId))];
  const gameIdsInQ = [...new Set(q.toUpperCase().match(/\bG\d{4}\b/g) || [])];
  const regNosInQ = [...new Set(q.toUpperCase().match(/\b\d{2}[A-Z]{2,5}\d{2,4}\b/g) || [])];
  const ghHandlesInQ = [...new Set((q.match(/@([a-zA-Z0-9-]{2,39})/g) || []).map(h => h.slice(1).toLowerCase()))];

  // Filter explicit teamIds by mentor scope if needed
  const allowedTeamIdsInQ = scopedTeamIds
    ? teamIdsInQ.filter(tid => scopedTeamIds.includes(tid))
    : teamIdsInQ;

  // Base platform/scoped stats
  const [
    totalTeams,
    totalGames,
    totalMentors,
    activeRepos,
    totalCommitsAgg,
    submissionsSummary,
    evaluationsSummary,
    workspacesSummary,
    latestAlloc
  ] = await Promise.all([
    Team.countDocuments(teamMatch),
    Game.countDocuments({ archived: { $ne: true } }),
    isAdmin ? Mentor.countDocuments({ active: true }) : Promise.resolve(1),
    GitHubRepository.find({ ...teamMatch, isActive: true })
      .select('teamId gameId gameTitle fullName htmlUrl defaultBranch commitCount uniqueContributorsCount pullRequestsSummary issuesSummary latestCommit lastSyncedAt syncStatus')
      .sort({ commitCount: -1 })
      .lean(),
    GitHubCommit.countDocuments(teamMatch),
    ProjectSubmission.aggregate([
      { $match: { ...teamMatch, isLatest: true } },
      { $group: { _id: '$status', count: { $sum: 1 } } }
    ]),
    Evaluation.aggregate([
      { $match: teamMatch },
      { $group: { _id: '$status', count: { $sum: 1 }, avgMarks: { $avg: '$totalMarks' } } }
    ]),
    TeamWorkspace.aggregate([
      { $match: teamMatch },
      {
        $group: {
          _id: null,
          avgCompletion: { $avg: '$operationalProgress.completionPct' },
          delayedTeams: { $sum: { $cond: [{ $gt: ['$operationalProgress.delayedMilestones', 0] }, 1, 0] } }
        }
      }
    ]),
    Allocation.findOne({ status: { $in: ['Published', 'Locked'] } }).sort({ createdAt: -1 }).lean()
  ]);

  const totalCommits = activeRepos.reduce((s, r) => s + (r.commitCount || 0), 0);
  const totalMergedPRs = activeRepos.reduce((s, r) => s + (r.pullRequestsSummary?.merged || 0), 0);
  const totalOpenPRs = activeRepos.reduce((s, r) => s + (r.pullRequestsSummary?.open || 0), 0);

  const context = {
    role: user.role,
    scope: isAdmin ? 'ALL_INSTITUTION_DATA' : `MENTOR_ASSIGNED_TEAMS (${scopedTeamIds.length} teams for ${user.displayName})`,
    summary: {
      teamsCount: totalTeams,
      gamesCount: totalGames,
      activeMentorsCount: totalMentors,
      connectedRepositories: activeRepos.length,
      totalCommitsAcrossRepos: totalCommits,
      shaIndexedCommits: totalCommitsAgg,
      totalMergedPRs,
      totalOpenPRs,
      avgOperationalCompletionPct: Math.round(workspacesSummary[0]?.avgCompletion || 0),
      teamsWithDelayedMilestones: workspacesSummary[0]?.delayedTeams || 0,
      submissionsByStatus: Object.fromEntries(submissionsSummary.map(s => [s._id, s.count])),
      evaluationsByStatus: Object.fromEntries(evaluationsSummary.map(e => [e._id, { count: e.count, avgMarks: Math.round((e.avgMarks || 0) * 10) / 10 }]))
    },
    topRepositoriesByCommits: activeRepos.slice(0, 10),
    matchedTeams: [],
    matchedGames: [],
    matchedStudents: [],
    departmentBreakdown: [],
    recentActivities: [],
    recentSyncErrors: []
  };

  // Look up matched teams by ID, registerNumber, or name keyword
  const teamQueries = [];
  if (allowedTeamIdsInQ.length > 0) teamQueries.push({ teamId: { $in: allowedTeamIdsInQ } });
  if (regNosInQ.length > 0) teamQueries.push({ registerNumber: { $in: regNosInQ } });

  // Keyword search on leaderName / department / mentor if no explicit ID was given
  const deptMatch = q.match(/\b(AIDS|CSDA|AIML|DS\s*&\s*CC)\b/i);
  if (deptMatch) {
    const deptNorm = deptMatch[1].toUpperCase().replace(/\s+/g, ' ');
    const deptTeams = await Team.find({ ...teamMatch, department: new RegExp(escapeRegex(deptNorm), 'i') })
      .select('teamId leaderName registerNumber department facultyMentor')
      .lean();
    const deptTeamIds = deptTeams.map(t => t.teamId);
    const deptRepos = activeRepos.filter(r => deptTeamIds.includes(r.teamId));
    context.departmentBreakdown.push({
      department: deptNorm,
      teamsCount: deptTeams.length,
      connectedRepos: deptRepos.length,
      totalCommits: deptRepos.reduce((s, r) => s + (r.commitCount || 0), 0),
      sampleTeams: deptTeams.slice(0, 10)
    });
  }

  // Name / repo search tokens (ignore common stop words)
  const stop = new Set(['what', 'which', 'who', 'where', 'when', 'how', 'many', 'much', 'show', 'list', 'give', 'tell', 'find', 'check', 'status', 'detail', 'details', 'about', 'team', 'teams', 'game', 'games', 'github', 'commit', 'commits', 'repo', 'repos', 'repository', 'repositories', 'student', 'students', 'mentor', 'mentors', 'leader', 'total', 'all', 'the', 'for', 'with', 'from', 'have', 'has', 'are', 'is', 'in', 'of', 'to', 'and', 'or', 'on', 'my']);
  const tokens = q.split(/[^a-zA-Z0-9_.-]+/).filter(w => w.length >= 3 && !stop.has(w.toLowerCase()) && !/^T\d{3}$/i.test(w) && !/^G\d{4}$/i.test(w));

  if (teamQueries.length === 0 && tokens.length > 0 && tokens.length <= 5) {
    const nameRegex = new RegExp(tokens.map(escapeRegex).join('|'), 'i');
    teamQueries.push({ leaderName: nameRegex }, { facultyMentor: nameRegex });
  }

  if (teamQueries.length > 0) {
    const foundTeams = await Team.find({ ...teamMatch, $or: teamQueries })
      .select('teamId leaderName registerNumber department leaderClass facultyMentor')
      .limit(10)
      .lean();

    for (const t of foundTeams) {
      const assignedGameIds = (latestAlloc?.assignments || [])
        .filter(a => normalizeTeamId(a.teamId) === t.teamId)
        .map(a => a.gameId);
      const [ws, tasks, milestones, subs, evals, teamGames] = await Promise.all([
        TeamWorkspace.findOne({ teamId: t.teamId }).select('selectedGameId projectTitle operationalProgress githubInstallation githubInstallations').lean(),
        TeamTask.find({ teamId: t.teamId }).select('title status priority deadline').limit(15).lean(),
        Milestone.find({ teamId: t.teamId }).select('title status dueDate').limit(10).lean(),
        ProjectSubmission.find({ teamId: t.teamId, isLatest: true }).select('version projectTitle status submittedAt').lean(),
        Evaluation.find({ teamId: t.teamId }).select('revision status totalMarks maxTotalMarks mentorName finalizedAt').sort({ revision: -1 }).limit(3).lean(),
        Game.find({ gameId: { $in: assignedGameIds } }).select('gameId title genre difficulty').lean()
      ]);
      const teamRepos = activeRepos.filter(r => r.teamId === t.teamId);
      context.matchedTeams.push({
        ...t,
        allocatedGames: teamGames,
        githubRepositories: teamRepos,
        totalCommits: teamRepos.reduce((s, r) => s + (r.commitCount || 0), 0),
        operationalProgress: ws?.operationalProgress || null,
        githubInstallation: ws?.githubInstallation?.installationId ? ws.githubInstallation : null,
        githubInstallations: Array.isArray(ws?.githubInstallations) ? ws.githubInstallations.map(i => ({
          installationId: i.installationId,
          accountLogin: i.accountLogin,
          accountType: i.accountType
        })) : [],
        tasksCount: tasks.length,
        tasks: tasks.slice(0, 8),
        milestones,
        latestSubmission: subs[0] || null,
        latestEvaluation: evals[0] || null
      });
    }
  }

  // Specific Game IDs
  if (gameIdsInQ.length > 0) {
    const games = await Game.find({ gameId: { $in: gameIdsInQ } }).select('gameId title genre difficulty coreMechanic description').lean();
    for (const g of games) {
      const assignment = (latestAlloc?.assignments || []).find(a => a.gameId === g.gameId);
      const assignedTeamId = assignment ? normalizeTeamId(assignment.teamId) : null;
      const canSeeTeam = !scopedTeamIds || (assignedTeamId && scopedTeamIds.includes(assignedTeamId));
      const linkedRepo = canSeeTeam ? activeRepos.find(r => r.gameId === g.gameId) : null;
      context.matchedGames.push({
        ...g,
        assignedTeamId: canSeeTeam ? assignedTeamId : 'RESTRICTED_TO_OTHER_MENTOR',
        linkedRepo: linkedRepo || null
      });
    }
  }

  // Student GitHub identity / contributor lookup
  if (ghHandlesInQ.length > 0 || qLower.includes('student') || qLower.includes('contributor') || qLower.includes('unmapped') || tokens.length > 0) {
    const identOr = [];
    if (ghHandlesInQ.length > 0) identOr.push({ githubUsername: { $in: ghHandlesInQ } });
    if (regNosInQ.length > 0) identOr.push({ studentId: { $in: regNosInQ } });
    if (tokens.length > 0 && tokens.length <= 4) {
      const r = new RegExp(tokens.map(escapeRegex).join('|'), 'i');
      identOr.push({ studentName: r }, { githubUsername: r });
    }
    const idents = identOr.length > 0
      ? await StudentGitHubIdentity.find({ ...teamMatch, $or: identOr }).limit(15).lean()
      : await StudentGitHubIdentity.find(teamMatch).limit(15).lean();

    const commitByAuthor = await GitHubCommit.aggregate([
      { $match: { ...teamMatch, isBot: false } },
      {
        $group: {
          _id: { $cond: [{ $ne: ['$authorLogin', ''] }, '$authorLogin', '$authorName'] },
          commits: { $sum: 1 },
          teams: { $addToSet: '$teamId' },
          games: { $addToSet: '$gameId' },
          lastCommitAt: { $max: '$committedAt' }
        }
      },
      { $sort: { commits: -1 } },
      { $limit: 20 }
    ]);
    context.matchedStudents = {
      mappedIdentities: idents,
      topContributors: commitByAuthor
    };
  }

  // Zero-commit / disconnected / delayed / recent activity queries
  if (qLower.includes('zero') || qLower.includes('0 commit') || qLower.includes('inactive') || qLower.includes('not connected') || qLower.includes('without')) {
    const connectedTeamSet = new Set(activeRepos.map(r => r.teamId));
    const allTeams = await Team.find(teamMatch).select('teamId leaderName department facultyMentor').lean();
    context.teamsWithoutRepoCount = allTeams.filter(t => !connectedTeamSet.has(t.teamId)).length;
    context.sampleTeamsWithoutRepo = allTeams.filter(t => !connectedTeamSet.has(t.teamId)).slice(0, 15);
    context.zeroCommitRepos = activeRepos.filter(r => (r.commitCount || 0) === 0).slice(0, 15);
  }

  if (qLower.includes('delay') || qLower.includes('behind') || qLower.includes('milestone')) {
    context.delayedWorkspaces = await TeamWorkspace.find({ ...teamMatch, 'operationalProgress.delayedMilestones': { $gt: 0 } })
      .select('teamId operationalProgress')
      .limit(15)
      .lean();
  }

  if (qLower.includes('error') || qLower.includes('fail') || qLower.includes('sync')) {
    context.recentSyncErrors = await GitHubSyncLog.find({ ...teamMatch, status: { $in: ['Failed', 'Partial'] } })
      .sort({ startedAt: -1 })
      .limit(10)
      .lean();
  }

  context.recentActivities = await GitHubActivity.find(teamMatch)
    .select('teamId gameId repoFullName eventType actorLogin summary occurredAt')
    .sort({ occurredAt: -1 })
    .limit(10)
    .lean();

  if (isAdmin && (qLower.includes('announcement') || qLower.includes('notice'))) {
    context.recentAnnouncements = await Announcement.find().sort({ createdAt: -1 }).limit(5).lean();
  }

  return context;
}

function formatDeterministicAnswer(question, ctx) {
  const lines = [];
  const s = ctx.summary;

  if (ctx.matchedTeams.length > 0) {
    for (const t of ctx.matchedTeams) {
      lines.push(`### Team **${t.teamId}** — ${t.leaderName}`);
      lines.push(`- **Register No**: \`${t.registerNumber || '—'}\` · **Dept**: ${t.department} (${t.leaderClass || ''}) · **Mentor**: ${t.facultyMentor}`);
      lines.push(`- **Allocated Games (${t.allocatedGames.length})**: ${t.allocatedGames.map(g => `\`${g.gameId}\` ${g.title}`).join(', ') || 'None'}`);
      lines.push(`- **GitHub**: ${t.githubRepositories.length} linked repo(s), **${t.totalCommits} total commits**`);
      for (const r of t.githubRepositories) {
        lines.push(`  - \`${r.gameId}\` → **${r.fullName}** (${r.commitCount || 0} commits, ${r.pullRequestsSummary?.merged || 0} merged / ${r.pullRequestsSummary?.open || 0} open PRs, status: ${r.syncStatus})`);
      }
      if (t.operationalProgress) {
        lines.push(`- **Progress**: ${t.operationalProgress.completionPct || 0}% · Tasks: ${t.operationalProgress.completedTasks || 0}/${t.operationalProgress.totalTasks || 0} · Delayed Milestones: ${t.operationalProgress.delayedMilestones || 0}`);
      }
      if (t.latestSubmission) {
        lines.push(`- **Latest Submission**: v${t.latestSubmission.version} (${t.latestSubmission.status})`);
      }
      if (t.latestEvaluation) {
        lines.push(`- **Latest Evaluation**: ${t.latestEvaluation.totalMarks}/${t.latestEvaluation.maxTotalMarks} (${t.latestEvaluation.status})`);
      }
    }
    return lines.join('\n');
  }

  if (ctx.matchedGames.length > 0) {
    for (const g of ctx.matchedGames) {
      lines.push(`### Game **${g.gameId}** — ${g.title}`);
      lines.push(`- **Genre / Difficulty**: ${g.genre} · ${g.difficulty}`);
      lines.push(`- **Assigned Team**: ${g.assignedTeamId || 'Unassigned'}`);
      if (g.linkedRepo) {
        lines.push(`- **Linked Repo**: **${g.linkedRepo.fullName}** — **${g.linkedRepo.commitCount || 0} commits**`);
      } else {
        lines.push(`- **Linked Repo**: None connected yet`);
      }
    }
    return lines.join('\n');
  }

  if (ctx.departmentBreakdown.length > 0) {
    for (const d of ctx.departmentBreakdown) {
      lines.push(`### Department **${d.department}**`);
      lines.push(`- **Teams**: ${d.teamsCount} · **Connected Repos**: ${d.connectedRepos} · **Total Commits**: **${d.totalCommits}**`);
      if (d.sampleTeams.length) {
        lines.push(`- **Sample Teams**: ${d.sampleTeams.map(t => `\`${t.teamId}\` (${t.leaderName})`).join(', ')}`);
      }
    }
    return lines.join('\n');
  }

  if (ctx.zeroCommitRepos || ctx.sampleTeamsWithoutRepo) {
    lines.push(`### Teams & Repositories Needing Attention`);
    if (ctx.teamsWithoutRepoCount !== undefined) {
      lines.push(`- **Teams with 0 linked repositories**: **${ctx.teamsWithoutRepoCount}**`);
      if (ctx.sampleTeamsWithoutRepo?.length) {
        lines.push(`- **Sample**: ${ctx.sampleTeamsWithoutRepo.map(t => `\`${t.teamId}\` (${t.leaderName})`).join(', ')}`);
      }
    }
    if (ctx.zeroCommitRepos?.length) {
      lines.push(`- **Linked repos with 0 commits**: ${ctx.zeroCommitRepos.map(r => `\`${r.teamId}/${r.gameId}\` (${r.fullName})`).join(', ')}`);
    }
    return lines.join('\n');
  }

  if (ctx.delayedWorkspaces?.length) {
    lines.push(`### Teams with Delayed Milestones (${ctx.delayedWorkspaces.length})`);
    for (const w of ctx.delayedWorkspaces) {
      lines.push(`- \`${w.teamId}\`: ${w.operationalProgress?.delayedMilestones || 0} delayed (${w.operationalProgress?.completionPct || 0}% complete)`);
    }
    return lines.join('\n');
  }

  // Default comprehensive overview + top repos + top contributors
  lines.push(`### Live Platform Summary (${ctx.role === 'faculty_mentor' ? 'Your Assigned Teams' : 'Institution-Wide'})`);
  lines.push(`- **Teams**: ${s.teamsCount} · **Allocated/Catalog Games**: ${s.gamesCount}`);
  lines.push(`- **GitHub**: **${s.connectedRepositories}** connected repos · **${s.totalCommitsAcrossRepos}** total commits (${s.shaIndexedCommits} SHA-indexed) · **${s.totalMergedPRs}** merged / **${s.totalOpenPRs}** open PRs`);
  lines.push(`- **Operational Progress**: Avg **${s.avgOperationalCompletionPct}%** · Delayed milestone teams: **${s.teamsWithDelayedMilestones}**`);

  if (ctx.topRepositoriesByCommits.length > 0) {
    lines.push(`\n**Top Repositories by Commits:**`);
    ctx.topRepositoriesByCommits.slice(0, 5).forEach((r, i) => {
      lines.push(`${i + 1}. \`${r.teamId}\` / \`${r.gameId}\` — **${r.fullName}**: **${r.commitCount || 0} commits**`);
    });
  }

  if (ctx.matchedStudents?.topContributors?.length > 0) {
    lines.push(`\n**Top GitHub Contributors:**`);
    ctx.matchedStudents.topContributors.slice(0, 5).forEach((c, i) => {
      lines.push(`${i + 1}. \`@${c._id}\` — **${c.commits} commits** (Teams: ${(c.teams || []).join(', ')})`);
    });
  }

  lines.push(`\n*Tip: Ask about any Team ID (e.g. \`T214\`), Game ID (e.g. \`G0015\`), Department (\`CSDA\`, \`AIDS\`), Register No, or "teams without repos".*`);
  return lines.join('\n');
}

async function callGeminiIfConfigured(question, context) {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return null;
  try {
    const model = process.env.GEMINI_MODEL || 'gemini-2.5-flash';
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
    const systemPrompt = [
      'You are the GAMEHUB Operations & GitHub Analytics Assistant.',
      'Answer the user question strictly using ONLY the provided LIVE DATABASE JSON.',
      'Never invent, guess, or extrapolate numbers, team IDs, or commit counts not present in the JSON.',
      'If a record is missing or empty, state that clearly.',
      'Keep answers concise, well-structured with markdown bullets or short lists.'
    ].join(' ');

    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{
          role: 'user',
          parts: [{ text: `${systemPrompt}\n\nUSER ROLE: ${context.role}\nUSER QUESTION: ${question}\n\nLIVE DATABASE JSON:\n${JSON.stringify(context).slice(0, 28000)}` }]
        }],
        generationConfig: { temperature: 0.2, maxOutputTokens: 900 }
      }),
      signal: AbortSignal.timeout(15000)
    });
    if (!res.ok) return null;
    const data = await res.json();
    const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
    return text ? String(text).trim() : null;
  } catch {
    return null;
  }
}

async function askAssistant(question, user) {
  const cleanQ = cleanString(question, 1000);
  if (!cleanQ) {
    const err = new Error('Please enter a question.');
    err.status = 400;
    throw err;
  }
  const context = await gatherLiveContext(cleanQ, user);
  const aiAnswer = await callGeminiIfConfigured(cleanQ, context);
  const answer = aiAnswer || formatDeterministicAnswer(cleanQ, context);

  return {
    ok: true,
    answer,
    poweredBy: aiAnswer ? 'gemini+live-db' : 'live-db-engine',
    scope: context.scope,
    generatedAt: new Date().toISOString()
  };
}

module.exports = { askAssistant, gatherLiveContext };
