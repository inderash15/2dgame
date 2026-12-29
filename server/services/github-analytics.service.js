const {
  Team,
  Allocation,
  TeamWorkspace,
  GitHubRepository,
  GitHubActivity,
  GitHubCommit,
  StudentGitHubIdentity,
  GitHubSyncLog
} = require('../models');
const { normalizeTeamId } = require('../middleware/validate');
const {
  isGitHubAppConfigured,
  fetchPaginatedCommits,
  fetchRepositoryTelemetry
} = require('./github.service');
const { recomputeOperationalProgress } = require('./progress.service');

const activeSyncJobs = new Set();

function getDateWindow(period = 'all', fromStr = '', toStr = '') {
  const now = new Date();
  if (period === 'weekly') {
    return { start: new Date(now.getTime() - 7 * 86400000), end: now };
  }
  if (period === 'monthly') {
    return { start: new Date(now.getTime() - 30 * 86400000), end: now };
  }
  if (period === 'custom' && (fromStr || toStr)) {
    const start = fromStr ? new Date(fromStr) : new Date(0);
    const end = toStr ? new Date(toStr) : now;
    if (!Number.isNaN(end.getTime())) end.setUTCHours(23, 59, 59, 999);
    if (!Number.isNaN(start.getTime()) && !Number.isNaN(end.getTime())) {
      return { start, end };
    }
  }
  return { start: null, end: null };
}

async function syncRepositoryCommits(repoDoc, { mode = 'incremental', triggeredBy = 'system' } = {}) {
  const repoKey = String(repoDoc.repositoryId || repoDoc._id);
  if (activeSyncJobs.has(repoKey)) {
    return { ok: false, skipped: true, reason: 'Sync already in progress for this repository' };
  }
  activeSyncJobs.add(repoKey);
  const startedAt = new Date();
  const log = await GitHubSyncLog.create({
    scope: 'repository',
    teamId: repoDoc.teamId,
    gameId: repoDoc.gameId,
    repositoryId: repoDoc.repositoryId,
    repoFullName: repoDoc.fullName,
    mode,
    status: 'Running',
    triggeredBy,
    startedAt
  });

  try {
    const ws = await TeamWorkspace.findOne({ teamId: repoDoc.teamId }).select('disconnectedInstallations').lean();
    const disconnectedSet = new Set((ws?.disconnectedInstallations || []).map(Number));
    if (!repoDoc.installationId || disconnectedSet.has(Number(repoDoc.installationId))) {
      const finishedAt = new Date();
      const msg = `GitHub account installation #${repoDoc.installationId || 0} (@${repoDoc.accountLogin || 'unknown'}) is disconnected for Team ${repoDoc.teamId}. Reconnect the account to sync.`;
      log.status = 'Failed';
      log.errorMessage = msg;
      log.finishedAt = finishedAt;
      log.durationMs = finishedAt.getTime() - startedAt.getTime();
      await log.save().catch(() => {});
      return {
        ok: false,
        disconnected: true,
        status: 409,
        code: 'INSTALLATION_DISCONNECTED',
        error: msg,
        repositoryId: repoDoc.repositoryId
      };
    }

    const since = mode === 'incremental' && repoDoc.syncCursor?.lastSyncedAt
      ? new Date(repoDoc.syncCursor.lastSyncedAt.getTime() - 60000) // 1 min overlap safety
      : null;

    const [telemetry, commitResult] = await Promise.all([
      fetchRepositoryTelemetry(repoDoc.installationId, repoDoc.owner, repoDoc.name),
      fetchPaginatedCommits(repoDoc.installationId, repoDoc.owner, repoDoc.name, {
        since,
        maxPages: mode === 'full' ? 15 : 5,
        perPage: 100
      })
    ]);

    const commits = commitResult.commits || [];
    let newCommitsInserted = 0;
    let deduplicatedCommits = 0;

    if (commits.length > 0) {
      const ops = commits.map(c => ({
        updateOne: {
          filter: { repositoryId: telemetry.repoId, sha: c.sha },
          update: {
            $setOnInsert: {
              repositoryId: telemetry.repoId,
              repoFullName: telemetry.fullName,
              teamId: repoDoc.teamId,
              gameId: repoDoc.gameId,
              sha: c.sha,
              branch: telemetry.defaultBranch || 'main',
              message: c.message,
              authorLogin: c.authorLogin,
              authorName: c.authorName,
              authorEmail: c.authorEmail,
              isBot: c.isBot,
              committedAt: c.committedAt,
              url: c.url
            }
          },
          upsert: true
        }
      }));
      const bulkRes = await GitHubCommit.bulkWrite(ops, { ordered: false });
      newCommitsInserted = bulkRes.upsertedCount || 0;
      deduplicatedCommits = Math.max(0, commits.length - newCommitsInserted);
    }

    // Compute exact commit stats from GitHubCommit collection for this repository
    const [commitStats] = await GitHubCommit.aggregate([
      { $match: { repositoryId: telemetry.repoId } },
      {
        $group: {
          _id: null,
          total: { $sum: 1 },
          firstAt: { $min: '$committedAt' },
          latestAt: { $max: '$committedAt' },
          days: { $addToSet: { $dateToString: { format: '%Y-%m-%d', date: '$committedAt' } } },
          authors: { $addToSet: { $cond: [{ $ne: ['$authorLogin', ''] }, '$authorLogin', '$authorName'] } }
        }
      }
    ]);

    const dbTotal = commitStats?.total || 0;
    const finalCommitCount = Math.max(telemetry.commitCount || 0, dbTotal);

    repoDoc.owner = telemetry.owner;
    repoDoc.repositoryName = telemetry.name;
    repoDoc.name = telemetry.name;
    repoDoc.fullName = telemetry.fullName;
    repoDoc.htmlUrl = telemetry.htmlUrl;
    repoDoc.isPrivate = telemetry.isPrivate;
    repoDoc.defaultBranch = telemetry.defaultBranch;
    repoDoc.description = telemetry.description;
    repoDoc.language = telemetry.language;
    repoDoc.latestCommit = telemetry.latestCommit;
    repoDoc.recentCommits = telemetry.recentCommits;
    repoDoc.commitCount = finalCommitCount;
    repoDoc.contributors = telemetry.contributors;
    repoDoc.uniqueContributorsCount = Math.max(telemetry.uniqueContributorsCount || 0, commitStats?.authors?.length || 0);
    repoDoc.humanContributorsCount = telemetry.humanContributorsCount || 0;
    repoDoc.botContributorsCount = telemetry.botContributorsCount || 0;
    repoDoc.pullRequestsSummary = telemetry.pullRequestsSummary;
    repoDoc.issuesSummary = telemetry.issuesSummary;
    repoDoc.branchesCount = telemetry.branchesCount;
    repoDoc.firstContributionAt = commitStats?.firstAt || repoDoc.firstContributionAt || null;
    repoDoc.latestContributionAt = commitStats?.latestAt || telemetry.latestCommit?.committedAt || repoDoc.latestContributionAt || null;
    repoDoc.activeDaysCount = commitStats?.days?.length || repoDoc.activeDaysCount || 0;
    repoDoc.lastSyncedAt = new Date();
    repoDoc.syncStatus = 'Synced';
    repoDoc.lastSyncError = '';
    repoDoc.syncCursor = {
      lastCommitSha: telemetry.latestCommit?.sha || repoDoc.syncCursor?.lastCommitSha || '',
      lastSyncedAt: new Date()
    };
    await repoDoc.save();

    await recomputeOperationalProgress(repoDoc.teamId);

    const finishedAt = new Date();
    log.status = 'Success';
    log.commitsFetched = commits.length;
    log.newCommitsInserted = newCommitsInserted;
    log.deduplicatedCommits = deduplicatedCommits;
    log.rateLimitRemaining = commitResult.rateLimitRemaining;
    log.rateLimitResetAt = commitResult.rateLimitResetAt;
    log.finishedAt = finishedAt;
    log.durationMs = finishedAt.getTime() - startedAt.getTime();
    await log.save();

    return {
      ok: true,
      repository: repoDoc,
      commitsFetched: commits.length,
      newCommitsInserted,
      deduplicatedCommits
    };
  } catch (err) {
    const finishedAt = new Date();
    repoDoc.syncStatus = 'Error';
    repoDoc.lastSyncError = err.message;
    await repoDoc.save().catch(() => {});

    log.status = 'Failed';
    log.errorMessage = err.message;
    log.rateLimitRemaining = err.rateLimitRemaining ?? null;
    log.rateLimitResetAt = err.rateLimitResetAt ?? null;
    log.finishedAt = finishedAt;
    log.durationMs = finishedAt.getTime() - startedAt.getTime();
    await log.save().catch(() => {});

    return {
      ok: false,
      error: err.message,
      isRateLimit: Boolean(err.isRateLimit),
      status: err.isRateLimit ? 429 : (err.status || 502),
      rateLimitResetAt: err.rateLimitResetAt || null,
      repositoryId: repoDoc.repositoryId
    };
  } finally {
    activeSyncJobs.delete(repoKey);
  }
}

async function syncAllActiveRepositories({ mode = 'incremental', triggeredBy = 'admin', onlyFailed = false } = {}) {
  if (!isGitHubAppConfigured()) {
    throw new Error('GitHub App is not configured on server');
  }
  const query = { isActive: true, ...(onlyFailed ? { syncStatus: 'Error' } : {}) };
  const repos = await GitHubRepository.find(query);
  const startedAt = new Date();
  let synced = 0;
  let failed = 0;
  let skipped = 0;
  let newCommitsInserted = 0;

  for (let i = 0; i < repos.length; i += 3) {
    const batch = repos.slice(i, i + 3);
    const results = await Promise.all(batch.map(r => syncRepositoryCommits(r, { mode, triggeredBy })));
    for (const r of results) {
      if (r.skipped) skipped++;
      else if (r.ok) { synced++; newCommitsInserted += r.newCommitsInserted || 0; }
      else failed++;
    }
  }

  const finishedAt = new Date();
  await GitHubSyncLog.create({
    scope: 'all',
    mode,
    status: failed === 0 ? 'Success' : (synced > 0 ? 'Partial' : 'Failed'),
    commitsFetched: newCommitsInserted,
    newCommitsInserted,
    triggeredBy,
    startedAt,
    finishedAt,
    durationMs: finishedAt.getTime() - startedAt.getTime(),
    errorMessage: failed > 0 ? `${failed} repositories failed to sync` : ''
  });

  return { totalRepos: repos.length, synced, failed, skipped, newCommitsInserted };
}

async function recordCommitsFromWebhook(repo, commitsList = [], branch = '') {
  if (!Array.isArray(commitsList) || commitsList.length === 0) return { inserted: 0 };
  const ops = commitsList.filter(c => c && c.id).map(c => {
    const login = String(c.author?.username || '').toLowerCase();
    return {
      updateOne: {
        filter: { repositoryId: repo.repositoryId, sha: c.id },
        update: {
          $setOnInsert: {
            repositoryId: repo.repositoryId,
            repoFullName: repo.fullName,
            teamId: repo.teamId,
            gameId: repo.gameId,
            sha: c.id,
            branch: branch || repo.defaultBranch || 'main',
            message: String(c.message || '').split('\n')[0].slice(0, 500),
            authorLogin: login,
            authorName: c.author?.name || login || 'Unknown',
            authorEmail: String(c.author?.email || '').toLowerCase(),
            isBot: login.endsWith('[bot]'),
            committedAt: c.timestamp ? new Date(c.timestamp) : new Date(),
            url: c.url || repo.htmlUrl || ''
          }
        },
        upsert: true
      }
    };
  });
  if (ops.length === 0) return { inserted: 0 };
  const res = await GitHubCommit.bulkWrite(ops, { ordered: false });
  return { inserted: res.upsertedCount || 0 };
}

async function getAdminAnalytics(filters = {}) {
  const {
    period = 'all',
    from = '',
    to = '',
    department = '',
    mentor = '',
    gameId = '',
    statusFilter = 'all',
    search = '',
    page = 1,
    limit = 50
  } = filters;

  const { start, end } = getDateWindow(period, from, to);
  const now = new Date();
  const sevenDaysAgo = new Date(now.getTime() - 7 * 86400000);
  const fourteenDaysAgo = new Date(now.getTime() - 14 * 86400000);
  const thirtyDaysAgo = new Date(now.getTime() - 30 * 86400000);

  const [teams, repos, activities, latestAlloc, totalEvents, identities, syncLogs] = await Promise.all([
    Team.find().select('teamId leaderName registerNumber department facultyMentor').sort({ teamId: 1 }).lean(),
    GitHubRepository.find().sort({ updatedAt: -1 }).lean(),
    GitHubActivity.find().sort({ occurredAt: -1 }).limit(150).lean(),
    Allocation.findOne({ status: { $in: ['Published', 'Locked'] } }).sort({ createdAt: -1 }).lean(),
    GitHubActivity.countDocuments(),
    StudentGitHubIdentity.find().lean(),
    GitHubSyncLog.find().sort({ startedAt: -1 }).limit(25).lean()
  ]);

  const activeRepos = repos.filter(r => r.isActive !== false);
  const teamById = new Map(teams.map(t => [t.teamId, t]));

  // Commit aggregations from GitHubCommit (respecting date window if provided)
  const commitMatch = {};
  if (start && end) commitMatch.committedAt = { $gte: start, $lte: end };

  const [
    repoPeriodCommits,
    recent7dCommits,
    prev7dCommits,
    contributorAgg,
    dailyAgg,
    uniquePlatformShaAgg
  ] = await Promise.all([
    GitHubCommit.aggregate([
      { $match: commitMatch },
      {
        $group: {
          _id: { repositoryId: '$repositoryId', gameId: '$gameId', teamId: '$teamId' },
          commits: { $sum: 1 },
          authors: { $addToSet: { $cond: [{ $ne: ['$authorLogin', ''] }, '$authorLogin', '$authorName'] } },
          lastCommitAt: { $max: '$committedAt' }
        }
      }
    ]),
    GitHubCommit.aggregate([
      { $match: { committedAt: { $gte: sevenDaysAgo } } },
      { $group: { _id: '$repositoryId', commits: { $sum: 1 } } }
    ]),
    GitHubCommit.aggregate([
      { $match: { committedAt: { $gte: fourteenDaysAgo, $lt: sevenDaysAgo } } },
      { $group: { _id: '$repositoryId', commits: { $sum: 1 } } }
    ]),
    GitHubCommit.aggregate([
      { $match: { ...commitMatch, isBot: false } },
      {
        $group: {
          _id: { $cond: [{ $ne: ['$authorLogin', ''] }, '$authorLogin', '$authorName'] },
          authorName: { $first: '$authorName' },
          authorEmail: { $first: '$authorEmail' },
          commits: { $sum: 1 },
          uniqueShas: { $addToSet: '$sha' },
          teams: { $addToSet: '$teamId' },
          games: { $addToSet: '$gameId' },
          repos: { $addToSet: '$repoFullName' },
          firstAt: { $min: '$committedAt' },
          lastAt: { $max: '$committedAt' }
        }
      },
      { $sort: { commits: -1 } }
    ]),
    GitHubCommit.aggregate([
      { $match: { committedAt: { $gte: thirtyDaysAgo } } },
      {
        $group: {
          _id: { $dateToString: { format: '%Y-%m-%d', date: '$committedAt' } },
          commits: { $sum: 1 },
          uniqueContributors: { $addToSet: '$authorLogin' }
        }
      },
      { $sort: { _id: 1 } }
    ]),
    GitHubCommit.aggregate([
      { $match: commitMatch },
      { $group: { _id: '$sha' } },
      { $count: 'count' }
    ])
  ]);

  const periodMap = new Map(repoPeriodCommits.map(x => [`${x._id.teamId}:${x._id.gameId}:${x._id.repositoryId}`, x]));
  const recent7dMap = new Map(recent7dCommits.map(x => [x._id, x.commits]));
  const prev7dMap = new Map(prev7dCommits.map(x => [x._id, x.commits]));

  const allocByTeam = new Map();
  let totalAllocatedGames = 0;
  for (const a of (latestAlloc?.assignments || [])) {
    const tid = normalizeTeamId(a.teamId);
    allocByTeam.set(tid, (allocByTeam.get(tid) || 0) + 1);
    totalAllocatedGames++;
  }

  const reposByTeam = new Map();
  for (const r of activeRepos) {
    if (!reposByTeam.has(r.teamId)) reposByTeam.set(r.teamId, []);
    reposByTeam.get(r.teamId).push(r);
  }

  const teamAdoption = teams.map(t => {
    const allocated = allocByTeam.get(t.teamId) || 0;
    const linked = reposByTeam.get(t.teamId) || [];
    return {
      teamId: t.teamId,
      leaderName: t.leaderName,
      registerNumber: t.registerNumber || '',
      department: t.department,
      facultyMentor: t.facultyMentor,
      allocatedGames: allocated,
      connectedRepositories: linked.length,
      unlinkedGames: Math.max(0, allocated - linked.length),
      totalCommits: linked.reduce((s, r) => s + (r.commitCount || 0), 0),
      syncStatuses: [...new Set(linked.map(r => r.syncStatus))]
    };
  });

  // Build game-wise leaderboard entries (include disconnected/zero-commit filters)
  const leaderboardAll = repos.map(r => {
    const t = teamById.get(r.teamId) || {};
    const pData = periodMap.get(`${r.teamId}:${r.gameId}:${r.repositoryId}`);
    const commits = (start && end) ? (pData?.commits || 0) : Math.max(r.commitCount || 0, pData?.commits || 0);
    const uniqueContributors = (start && end)
      ? (pData?.authors?.length || 0)
      : Math.max(r.uniqueContributorsCount || 0, (r.contributors || []).length, pData?.authors?.length || 0);
    const c7 = recent7dMap.get(r.repositoryId) || 0;
    const p7 = prev7dMap.get(r.repositoryId) || 0;
    const improvementDelta = c7 - p7;

    return {
      teamId: r.teamId,
      leaderName: t.leaderName || '',
      department: t.department || '',
      facultyMentor: t.facultyMentor || '',
      gameId: r.gameId,
      gameTitle: r.gameTitle || '',
      fullName: r.fullName,
      htmlUrl: r.htmlUrl,
      repositoryId: r.repositoryId,
      commitCount: commits,
      uniqueContributors,
      mergedPRs: r.pullRequestsSummary?.merged || 0,
      openPRs: r.pullRequestsSummary?.open || 0,
      closedPRs: r.pullRequestsSummary?.closed || 0,
      issuesOpen: r.issuesSummary?.open || 0,
      issuesClosed: r.issuesSummary?.closed || 0,
      recent7dCommits: c7,
      improvementDelta,
      isActive: r.isActive !== false,
      syncStatus: r.syncStatus,
      lastSyncedAt: r.lastSyncedAt,
      lastActivityAt: pData?.lastCommitAt || r.latestContributionAt || r.latestCommit?.committedAt || r.lastSyncedAt
    };
  });

  const isSyncFailedOrUnknown = (syncStatus) => {
    const s = String(syncStatus || '').toLowerCase();
    return !s || s === 'error' || s === 'failed' || s === 'unknown';
  };

  const qLower = String(search || '').trim().toLowerCase();
  const filteredLeaderboard = leaderboardAll
    .filter(item => {
      if (department && item.department !== department) return false;
      if (mentor && item.facultyMentor !== mentor) return false;
      if (gameId && item.gameId !== gameId.toUpperCase()) return false;
      if (statusFilter === 'active_only' && !item.isActive) return false;
      if (statusFilter === 'disconnected' && item.isActive) return false;
      if (statusFilter === 'zero_commits' && (item.commitCount > 0 || isSyncFailedOrUnknown(item.syncStatus))) return false;
      if (statusFilter === 'sync_failed' && !isSyncFailedOrUnknown(item.syncStatus)) return false;
      if (statusFilter === 'most_active' && item.commitCount <= 0) return false;
      if (statusFilter === 'most_improved' && item.improvementDelta <= 0) return false;
      if (qLower) {
        const hay = `${item.teamId} ${item.leaderName} ${item.department} ${item.facultyMentor} ${item.gameId} ${item.gameTitle} ${item.fullName}`.toLowerCase();
        if (!hay.includes(qLower)) return false;
      }
      return true;
    })
    .sort((a, b) => {
      if (statusFilter === 'most_improved' && b.improvementDelta !== a.improvementDelta) {
        return b.improvementDelta - a.improvementDelta;
      }
      if (b.commitCount !== a.commitCount) return b.commitCount - a.commitCount;
      if (b.mergedPRs !== a.mergedPRs) return b.mergedPRs - a.mergedPRs;
      if (b.uniqueContributors !== a.uniqueContributors) return b.uniqueContributors - a.uniqueContributors;
      return a.teamId.localeCompare(b.teamId);
    })
    .map((item, idx) => ({ ...item, rank: idx + 1 }));

  const safeLimit = Math.min(200, Math.max(1, Number(limit) || 50));
  const safePage = Math.max(1, Number(page) || 1);
  const startIdx = (safePage - 1) * safeLimit;
  const paginatedLeaderboard = filteredLeaderboard.slice(startIdx, startIdx + safeLimit);

  // Individual Student Contribution Tracker (mapped identities + unmapped contributors + zero-contribution teams)
  const identityByGh = new Map(identities.map(i => [i.githubUsername.toLowerCase(), i]));
  const identityByTeam = new Map();
  for (const i of identities) {
    if (!identityByTeam.has(i.teamId)) identityByTeam.set(i.teamId, []);
    identityByTeam.get(i.teamId).push(i);
  }

  const contribByLogin = new Map(contributorAgg.map(c => [String(c._id || '').toLowerCase(), c]));
  const studentContributions = [];
  const seenLogins = new Set();

  for (const ident of identities) {
    const login = ident.githubUsername.toLowerCase();
    seenLogins.add(login);
    const agg = contribByLogin.get(login);
    const t = teamById.get(ident.teamId) || {};
    const teamRepos = reposByTeam.get(ident.teamId) || [];
    const commits = agg?.uniqueShas?.length || 0;
    let status = 'consistent';
    if (teamRepos.length === 0) status = 'tracking_unavailable';
    else if (commits === 0) status = 'zero_contributions';
    else if (agg?.lastAt && agg.lastAt < fourteenDaysAgo) status = 'stopped';

    studentContributions.push({
      studentId: ident.studentId,
      studentName: ident.studentName,
      githubUsername: login,
      mapped: true,
      teamId: ident.teamId,
      department: t.department || '',
      facultyMentor: t.facultyMentor || '',
      games: agg?.games || teamRepos.map(r => r.gameId),
      repositories: agg?.repos || teamRepos.map(r => r.fullName),
      totalCommits: commits,
      lastActivityAt: agg?.lastAt || null,
      status
    });
  }

  // Include unmapped GitHub contributors so nothing is silently excluded
  for (const agg of contributorAgg) {
    const login = String(agg._id || '').toLowerCase();
    if (!login || seenLogins.has(login)) continue;
    const primaryTeamId = agg.teams?.[0] || '';
    const t = teamById.get(primaryTeamId) || {};
    studentContributions.push({
      studentId: 'UNMAPPED',
      studentName: agg.authorName || login,
      githubUsername: login,
      mapped: false,
      teamId: primaryTeamId,
      department: t.department || '',
      facultyMentor: t.facultyMentor || '',
      games: agg.games || [],
      repositories: agg.repos || [],
      totalCommits: agg.uniqueShas?.length || agg.commits || 0,
      lastActivityAt: agg.lastAt || null,
      status: 'unmapped_identity'
    });
  }

  // Department & Game distributions (include every department even with 0 connections)
  const deptDistMap = new Map();
  for (const t of teamAdoption) {
    const dept = t.department || 'Unknown';
    if (!deptDistMap.has(dept)) {
      deptDistMap.set(dept, {
        department: dept,
        totalTeams: 0,
        connectedTeams: 0,
        allocatedGames: 0,
        repos: 0,
        commits: 0,
        mergedPRs: 0
      });
    }
    const d = deptDistMap.get(dept);
    d.totalTeams += 1;
    if (t.connectedRepositories > 0) d.connectedTeams += 1;
    d.allocatedGames += t.allocatedGames || 0;
    d.repos += t.connectedRepositories || 0;
    d.commits += t.totalCommits || 0;
  }
  for (const r of activeRepos) {
    const dept = teamById.get(r.teamId)?.department || 'Unknown';
    if (deptDistMap.has(dept)) {
      deptDistMap.get(dept).mergedPRs += r.pullRequestsSummary?.merged || 0;
    }
  }

  const totalCommits = activeRepos.reduce((s, r) => s + (r.commitCount || 0), 0);
  const totalOpenPRs = activeRepos.reduce((s, r) => s + (r.pullRequestsSummary?.open || 0), 0);
  const totalMergedPRs = activeRepos.reduce((s, r) => s + (r.pullRequestsSummary?.merged || 0), 0);
  const totalClosedPRs = activeRepos.reduce((s, r) => s + (r.pullRequestsSummary?.closed || 0), 0);
  const totalIssuesOpen = activeRepos.reduce((s, r) => s + (r.issuesSummary?.open || 0), 0);
  const totalIssuesClosed = activeRepos.reduce((s, r) => s + (r.issuesSummary?.closed || 0), 0);
  const teamsWithGitHub = teamAdoption.filter(t => t.connectedRepositories > 0).length;

  return {
    ok: true,
    countingPolicy: {
      deduplicationKey: 'repositoryId + sha',
      botExclusionFromStudentStats: true,
      unmappedContributorsIncluded: true
    },
    stats: {
      totalTeams: teams.length,
      totalAllocatedGames,
      totalConnectedRepositories: activeRepos.length,
      unlinkedGameRepositories: Math.max(0, totalAllocatedGames - activeRepos.length),
      teamsWithGitHub,
      teamsWithoutGitHub: Math.max(0, teams.length - teamsWithGitHub),
      teamAdoptionPct: teams.length ? Math.round((teamsWithGitHub / teams.length) * 100) : 0,
      totalCommits,
      uniqueCommitsPlatform: uniquePlatformShaAgg[0]?.count || 0,
      totalContributors: contributorAgg.length,
      totalOpenPRs,
      totalMergedPRs,
      totalClosedPRs,
      totalIssuesOpen,
      totalIssuesClosed,
      totalEvents
    },
    leaderboard: {
      total: filteredLeaderboard.length,
      page: safePage,
      limit: safeLimit,
      items: paginatedLeaderboard,
      allItems: filteredLeaderboard
    },
    studentContributions,
    teamAdoption,
    gameCommitActivity: filteredLeaderboard,
    repositories: activeRepos,
    activities,
    analytics: {
      dailyTrends: dailyAgg.map(d => ({ date: d._id, commits: d.commits, contributors: d.uniqueContributors.length })),
      departmentDistribution: [...deptDistMap.values()].sort((a, b) => b.commits - a.commits)
    },
    syncLogs
  };
}

module.exports = {
  syncRepositoryCommits,
  syncAllActiveRepositories,
  recordCommitsFromWebhook,
  getAdminAnalytics,
  getDateWindow
};
