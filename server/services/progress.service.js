const {
  TeamWorkspace, TeamTask, Milestone, GitHubRepository, GitHubActivity, ProjectSubmission, Team, Allocation
} = require('../models');

// In-memory SSE subscriber registry
// Each subscriber: { id, res, role, username, displayName, teamId, assignedTeamIds: Set<string> }
const sseClients = new Set();

function registerSseClient(client) {
  sseClients.add(client);
  return () => sseClients.delete(client);
}

async function emitMonitoringEvent(eventType, payload = {}) {
  const teamId = payload.teamId ? String(payload.teamId).toUpperCase() : null;
  let teamMentor = payload.facultyMentor || null;
  let teamDept = payload.department || null;

  if (teamId && (!teamMentor || !teamDept)) {
    const t = await Team.findOne({ teamId }).select('facultyMentor department').lean().catch(() => null);
    if (t) {
      teamMentor = teamMentor || t.facultyMentor;
      teamDept = teamDept || t.department;
    }
  }

  const envelope = JSON.stringify({
    type: eventType,
    teamId,
    ts: new Date().toISOString(),
    ...payload
  });

  for (const client of sseClients) {
    try {
      let allowed = false;
      if (['admin', 'superadmin'].includes(client.role)) {
        allowed = true;
      } else if (client.role === 'team_leader') {
        allowed = Boolean(teamId && client.teamId === teamId);
      } else if (client.role === 'faculty_mentor') {
        allowed = Boolean(teamId && ((teamMentor && teamMentor === client.displayName) || client.assignedTeamIds?.has(teamId)));
      } else if (client.role === 'hod') {
        allowed = Boolean(teamId && ((teamDept && teamDept === client.department) || client.assignedTeamIds?.has(teamId)));
      } else if (client.role === 'observer') {
        allowed = ['github_activity', 'submission_updated', 'task_updated', 'milestone_updated', 'progress_updated', 'faculty_progress_updated'].includes(eventType);
      }
      if (allowed) {
        client.res.write(`event: ${eventType}\ndata: ${envelope}\n\n`);
      }
    } catch {
      sseClients.delete(client);
    }
  }
}

/**
 * Recompute real, non-fabricated operational progress from MongoDB records.
 * Keeps existing Team.progressStatus & Team.completionPct (faculty-assessed) untouched.
 */
async function recomputeOperationalProgress(teamId, { broadcast = true } = {}) {
  const tid = String(teamId || '').toUpperCase().trim();
  const now = new Date();

  const [ws, tasks, milestones, repos, ghActivityCount, latestSub, latestAlloc] = await Promise.all([
    TeamWorkspace.findOne({ teamId: tid }),
    TeamTask.find({ teamId: tid }).lean(),
    Milestone.find({ teamId: tid }).lean(),
    GitHubRepository.find({ teamId: tid, isActive: true }).lean(),
    GitHubActivity.countDocuments({ teamId: tid }),
    ProjectSubmission.findOne({ teamId: tid }).sort({ version: -1 }).lean(),
    Allocation.findOne({ status: { $in: ['Published', 'Locked'] } }).sort({ createdAt: -1 }).select('assignments').lean()
  ]);

  if (!ws) return null;

  // Mark overdue non-completed milestones as Delayed in computation & DB
  const delayedIds = [];
  let completedMilestones = 0;
  let delayedMilestones = 0;
  for (const m of milestones) {
    if (m.status === 'Completed') {
      completedMilestones++;
    } else if (m.dueDate && new Date(m.dueDate) < now) {
      delayedMilestones++;
      if (m.status !== 'Delayed') delayedIds.push(m._id);
    }
  }
  if (delayedIds.length > 0) {
    await Milestone.updateMany({ _id: { $in: delayedIds } }, { $set: { status: 'Delayed' } });
  }

  const totalTasks = tasks.length;
  const completedTasks = tasks.filter(t => t.status === 'Completed').length;
  const inProgressTasks = tasks.filter(t => t.status === 'In Progress' || t.status === 'Under Review').length;

  const taskScore = totalTasks > 0
    ? Math.round(((completedTasks + inProgressTasks * 0.35) / totalTasks) * 35)
    : 0;

  const totalMilestones = milestones.length;
  const milestoneScore = totalMilestones > 0
    ? Math.round((completedMilestones / totalMilestones) * 35)
    : 0;

  // Activity score (0-15): purely derived from real workspace updates, multi-repo GitHub links, and real GitHub activity
  const allocatedGamesCount = (latestAlloc?.assignments || []).filter(a => String(a.teamId || '').toUpperCase().trim() === tid).length;
  let activityScore = 0;
  if (ws.projectDescription && ws.projectDescription.trim().length >= 20) activityScore += 4;
  if (repos.length > 0) {
    const ratio = allocatedGamesCount > 0 ? Math.min(1, repos.length / allocatedGamesCount) : 1;
    activityScore += Math.max(2, Math.round(ratio * 5));
  }
  if (ghActivityCount > 0) activityScore += Math.min(6, ghActivityCount * 2);

  // Submission score (0-15)
  const subStatus = latestSub ? latestSub.status : 'None';
  const subScores = {
    None: 0,
    Draft: 3,
    Submitted: 11,
    'Under Review': 12,
    'Revision Required': 9,
    Rejected: 5,
    Approved: 15
  };
  const submissionScore = subScores[subStatus] ?? 0;

  const completionPct = Math.min(100, Math.max(0, taskScore + milestoneScore + activityScore + submissionScore));

  const lastActivityDates = [
    ws.updatedAt,
    ...repos.map(r => r.lastSyncedAt),
    latestSub?.submittedAt,
    ...tasks.map(t => t.updatedAt)
  ].filter(Boolean).map(d => new Date(d).getTime());

  const lastActivityAt = lastActivityDates.length > 0 ? new Date(Math.max(...lastActivityDates)) : ws.createdAt;

  ws.operationalProgress = {
    completionPct,
    taskScore,
    milestoneScore,
    activityScore,
    submissionScore,
    totalTasks,
    completedTasks,
    totalMilestones,
    completedMilestones,
    delayedMilestones,
    latestSubmissionStatus: subStatus,
    lastActivityAt,
    computedAt: now
  };
  await ws.save();

  if (broadcast) {
    await emitMonitoringEvent('progress_updated', {
      teamId: tid,
      operationalProgress: ws.operationalProgress
    });
  }

  return ws.operationalProgress;
}

module.exports = {
  registerSseClient,
  emitMonitoringEvent,
  recomputeOperationalProgress,
  getConnectedClientCount: () => sseClients.size
};
