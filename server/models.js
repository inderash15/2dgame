const mongoose = require('mongoose');

// ============================================================================
// EXISTING PRODUCTION MODELS (PRESERVED INTACT)
// ============================================================================
const GameSchema = new mongoose.Schema({
  gameId: { type: String, required: true, unique: true, index: true },
  sourceTeamId: String,
  gameSlot: String,
  genre: { type: String, index: true },
  title: { type: String, required: true, index: true },
  coreMechanic: String,
  description: String,
  objective: String,
  level1Focus: String,
  level2Focus: String,
  implementation2D: String,
  scope12Hour: String,
  difficulty: { type: String, enum: ['Easy', 'Medium', 'Hard'], default: 'Medium' },
  conceptOrigin: String,
  originalRef: String,
  uniquenessCheck: String,
  datasetSource: { type: String, enum: ['ORIGINAL', 'ADDITIONAL'], default: 'ORIGINAL', index: true },
  allocationType: { type: String, enum: ['ORIGINAL', 'ADDITIONAL', 'EXTRA'], default: 'ORIGINAL', index: true },
  allocatedTeamId: { type: String, default: '', uppercase: true, trim: true, index: true },
  archived: { type: Boolean, default: false }
}, { timestamps: true });
GameSchema.index({ archived: 1, genre: 1 });
GameSchema.index({ archived: 1, difficulty: 1 });
GameSchema.index({ datasetSource: 1, allocationType: 1 });

const TeamSchema = new mongoose.Schema({
  teamId: { type: String, required: true, unique: true, index: true, uppercase: true, trim: true },
  department: { type: String, index: true },
  classSheet: String,
  leaderName: { type: String, required: true },
  registerNumber: String,
  leaderClass: String,
  leaderContact: String, // Admin-only: excluded from public/team responses
  facultyMentor: { type: String, index: true },
  mentorMobile: String,  // Admin-only: excluded from public/team responses
  accessCodeHash: String,
  progressStatus: {
    type: String,
    enum: ['Not Started', 'Planning', 'Development In Progress', 'Testing', 'Completed', 'Submitted'],
    default: 'Not Started'
  },
  completionPct: { type: Number, min: 0, max: 100, default: 0 },
  progressRemarks: { type: String, default: '' },
  lastProgressUpdate: Date
}, { timestamps: true });
TeamSchema.index({ facultyMentor: 1, teamId: 1 });
TeamSchema.index({ department: 1, progressStatus: 1 });

const MentorSchema = new mongoose.Schema({
  username: { type: String, required: true, unique: true, index: true, lowercase: true, trim: true },
  displayName: { type: String, required: true, unique: true },
  department: { type: String, default: '' },
  passwordHash: { type: String, required: true },
  salt: { type: String, required: true },
  mustChangePassword: { type: Boolean, default: true },
  active: { type: Boolean, default: true },
  lastLoginAt: Date,
  loginCount: { type: Number, default: 0 }
}, { timestamps: true });

const HodUserSchema = new mongoose.Schema({
  username: { type: String, required: true, unique: true, index: true, lowercase: true, trim: true },
  displayName: { type: String, required: true, trim: true },
  department: { type: String, required: true, index: true, trim: true },
  email: { type: String, lowercase: true, trim: true, default: '' },
  passwordHash: { type: String, required: true },
  salt: { type: String, required: true },
  mustChangePassword: { type: Boolean, default: true },
  active: { type: Boolean, default: true, index: true },
  lastLoginAt: Date,
  loginCount: { type: Number, default: 0 }
}, { timestamps: true });

const ObserverUserSchema = new mongoose.Schema({
  username: { type: String, required: true, unique: true, index: true, lowercase: true, trim: true },
  displayName: { type: String, required: true, trim: true },
  institution: { type: String, default: 'SoISDS', trim: true },
  department: { type: String, default: '', trim: true }, // blank = institution-wide, or specific department
  passwordHash: { type: String, required: true },
  salt: { type: String, required: true },
  active: { type: Boolean, default: true, index: true },
  lastLoginAt: Date,
  loginCount: { type: Number, default: 0 }
}, { timestamps: true });

const ProgressUpdateSchema = new mongoose.Schema({
  teamId: { type: String, required: true, index: true, uppercase: true },
  mentorId: { type: String, required: true, index: true },
  mentorName: { type: String, required: true },
  previousStatus: String,
  newStatus: { type: String, required: true },
  previousPct: { type: Number, default: 0 },
  newPct: { type: Number, required: true, min: 0, max: 100 },
  remarks: String,
  feedback: String,
  reviewDate: String
}, { timestamps: true });
ProgressUpdateSchema.index({ teamId: 1, createdAt: -1 });

const AllocationSchema = new mongoose.Schema({
  version: { type: String, required: true, index: true },
  seed: String,
  status: { type: String, enum: ['Draft', 'Published', 'Locked'], default: 'Draft' },
  assignments: [{
    gameId: { type: String, required: true },
    teamId: { type: String, required: true },
    allocatedAt: { type: Date, default: Date.now }
  }],
  teamMeta: { type: Map, of: mongoose.Schema.Types.Mixed },
  sixGameTeams: [String],
  createdBy: String
}, { timestamps: true });
AllocationSchema.index({ status: 1, createdAt: -1 });

const AdminUserSchema = new mongoose.Schema({
  username: { type: String, required: true, unique: true },
  passwordHash: { type: String, required: true },
  salt: { type: String, required: true },
  role: { type: String, enum: ['superadmin', 'admin'], default: 'admin' }
}, { timestamps: true });

const AnnouncementSchema = new mongoose.Schema({
  title: { type: String, required: true },
  body: { type: String, required: true },
  priority: { type: String, enum: ['Normal', 'Important', 'Urgent'], default: 'Normal' },
  target: { type: String, default: 'ALL', index: true },
  startDate: { type: Date, index: true },
  expiryDate: { type: Date, index: true }
}, { timestamps: true });
AnnouncementSchema.index({ target: 1, startDate: 1, expiryDate: 1 });

const AuditLogSchema = new mongoose.Schema({
  action: { type: String, required: true, index: true },
  details: String,
  actor: { type: String, index: true },
  actorRole: String,
  targetTeamId: { type: String, index: true },
  ip: String
}, { timestamps: true });
AuditLogSchema.index({ createdAt: -1 });

// ============================================================================
// NEW MONITORING PLATFORM MODELS (PHASES 1–10)
// ============================================================================

const TeamLeaderAccountSchema = new mongoose.Schema({
  teamId: { type: String, required: true, unique: true, uppercase: true, trim: true, index: true },
  teamRef: { type: mongoose.Schema.Types.ObjectId, ref: 'Team', required: true, index: true },
  username: { type: String, required: true, unique: true, lowercase: true, trim: true, index: true },
  leaderName: { type: String, required: true, trim: true },
  registerNumber: { type: String, trim: true, index: true },
  email: { type: String, lowercase: true, trim: true, default: '' },
  passwordHash: { type: String, default: '' },
  salt: { type: String, default: '' },
  activationTokenHash: { type: String, default: '' },
  activationTokenExpiresAt: Date,
  activated: { type: Boolean, default: false, index: true },
  activatedAt: Date,
  mustChangePassword: { type: Boolean, default: false },
  active: { type: Boolean, default: true, index: true },
  tokenVersion: { type: Number, default: 0 },
  failedLoginAttempts: { type: Number, default: 0 },
  lockedUntil: Date,
  lastLoginAt: Date,
  loginCount: { type: Number, default: 0 }
}, { timestamps: true });

const WorkspaceFileSchema = new mongoose.Schema({
  fileId: { type: String, required: true },
  originalName: { type: String, required: true, maxlength: 255 },
  storedKey: { type: String, required: true },
  mimeType: { type: String, required: true },
  sizeBytes: { type: Number, required: true, min: 1 },
  sha256: { type: String, required: true },
  category: { type: String, enum: ['design_doc', 'asset', 'build', 'screenshot', 'report', 'other'], default: 'other' },
  uploadedBy: { type: String, required: true },
  uploadedAt: { type: Date, default: Date.now }
}, { _id: false });

const WorkspaceActivitySchema = new mongoose.Schema({
  type: { type: String, required: true },
  summary: { type: String, required: true, maxlength: 500 },
  actor: { type: String, required: true },
  actorRole: { type: String, required: true },
  meta: mongoose.Schema.Types.Mixed,
  createdAt: { type: Date, default: Date.now }
}, { _id: false });

const WorkspaceFeedbackSchema = new mongoose.Schema({
  feedbackId: { type: String, required: true },
  author: { type: String, required: true },
  authorName: { type: String, required: true },
  authorRole: { type: String, enum: ['faculty_mentor', 'hod', 'admin', 'superadmin'], required: true },
  category: { type: String, enum: ['General', 'Milestone', 'Task', 'Architecture', 'Revision'], default: 'General' },
  message: { type: String, required: true, maxlength: 3000 },
  createdAt: { type: Date, default: Date.now }
}, { _id: false });

const TeamWorkspaceSchema = new mongoose.Schema({
  teamId: { type: String, required: true, unique: true, uppercase: true, trim: true, index: true },
  teamRef: { type: mongoose.Schema.Types.ObjectId, ref: 'Team', required: true, index: true },
  selectedGameId: { type: String, default: '' },
  projectTitle: { type: String, default: '', maxlength: 200 },
  projectDescription: { type: String, default: '', maxlength: 5000 },
  projectObjectives: { type: [String], default: [] },
  deadlines: [{
    title: { type: String, required: true, maxlength: 160 },
    dueDate: { type: Date, required: true },
    description: { type: String, default: '', maxlength: 500 }
  }],
  promptProgress: {
    type: [{
      gameId: { type: String, required: true, uppercase: true, trim: true },
      completedSteps: { type: [Number], default: [] },
      currentStep: { type: Number, min: 1, max: 20, default: 1 },
      updatedAt: { type: Date, default: Date.now }
    }],
    default: []
  },
  files: { type: [WorkspaceFileSchema], default: [] },
  feedbackEntries: { type: [WorkspaceFeedbackSchema], default: [] },
  activityLog: { type: [WorkspaceActivitySchema], default: [] },
  githubInstallation: {
    installationId: { type: Number, default: 0 },
    accountLogin: { type: String, default: '' },
    accountType: { type: String, default: '' },
    linkedAt: Date
  },
  githubInstallations: {
    type: [{
      installationId: { type: Number, required: true },
      accountLogin: { type: String, default: '' },
      accountId: { type: Number, default: 0 },
      accountType: { type: String, default: '' },
      avatarUrl: { type: String, default: '' },
      connectedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'TeamLeaderAccount', default: null },
      addedBy: { type: String, default: '' },
      connectedAt: { type: Date, default: Date.now },
      linkedAt: { type: Date, default: Date.now },
      updatedAt: { type: Date, default: Date.now }
    }],
    default: []
  },
  disconnectedInstallations: {
    type: [Number],
    default: []
  },
  operationalProgress: {
    completionPct: { type: Number, min: 0, max: 100, default: 0 },
    taskScore: { type: Number, default: 0 },
    milestoneScore: { type: Number, default: 0 },
    activityScore: { type: Number, default: 0 },
    submissionScore: { type: Number, default: 0 },
    totalTasks: { type: Number, default: 0 },
    completedTasks: { type: Number, default: 0 },
    totalMilestones: { type: Number, default: 0 },
    completedMilestones: { type: Number, default: 0 },
    delayedMilestones: { type: Number, default: 0 },
    latestSubmissionStatus: { type: String, default: 'None' },
    lastActivityAt: Date,
    computedAt: Date
  },
  archived: { type: Boolean, default: false }
}, { timestamps: true });
TeamWorkspaceSchema.index({ 'operationalProgress.completionPct': -1 });
TeamWorkspaceSchema.index({ 'operationalProgress.delayedMilestones': -1 });
TeamWorkspaceSchema.index({ 'githubInstallation.installationId': 1 });
TeamWorkspaceSchema.index({ 'githubInstallations.installationId': 1 });

const TeamTaskSchema = new mongoose.Schema({
  teamId: { type: String, required: true, uppercase: true, trim: true, index: true },
  workspaceRef: { type: mongoose.Schema.Types.ObjectId, ref: 'TeamWorkspace', required: true, index: true },
  title: { type: String, required: true, trim: true, maxlength: 200 },
  description: { type: String, default: '', maxlength: 2000 },
  priority: { type: String, enum: ['Low', 'Medium', 'High', 'Critical'], default: 'Medium' },
  status: { type: String, enum: ['Pending', 'In Progress', 'Under Review', 'Completed'], default: 'Pending', index: true },
  deadline: Date,
  completedAt: Date,
  milestoneRef: { type: mongoose.Schema.Types.ObjectId, ref: 'Milestone' },
  createdBy: { type: String, required: true },
  updatedBy: String
}, { timestamps: true });
TeamTaskSchema.index({ teamId: 1, status: 1, deadline: 1 });

const MilestoneSchema = new mongoose.Schema({
  teamId: { type: String, required: true, uppercase: true, trim: true, index: true },
  workspaceRef: { type: mongoose.Schema.Types.ObjectId, ref: 'TeamWorkspace', required: true, index: true },
  title: { type: String, required: true, trim: true, maxlength: 200 },
  description: { type: String, default: '', maxlength: 2000 },
  dueDate: { type: Date, required: true },
  status: { type: String, enum: ['Pending', 'In Progress', 'Completed', 'Delayed'], default: 'Pending', index: true },
  completedAt: Date,
  order: { type: Number, default: 1 },
  createdBy: { type: String, required: true }
}, { timestamps: true });
MilestoneSchema.index({ teamId: 1, dueDate: 1 });
MilestoneSchema.index({ teamId: 1, status: 1 });

const GitHubRepositorySchema = new mongoose.Schema({
  teamId: { type: String, required: true, uppercase: true, trim: true, index: true },
  workspaceRef: { type: mongoose.Schema.Types.ObjectId, ref: 'TeamWorkspace', required: true, index: true },
  gameId: { type: String, required: true, uppercase: true, trim: true, index: true },
  gameTitle: { type: String, default: '', trim: true, maxlength: 200 },
  installationId: { type: Number, required: true, index: true },
  accountLogin: { type: String, default: '' },
  accountType: { type: String, default: '' },
  repositoryId: { type: Number, required: true, index: true },
  repoId: { type: Number, default: 0, index: true }, // Backwards-compatible alias of repositoryId
  owner: { type: String, required: true, trim: true },
  repositoryName: { type: String, required: true, trim: true },
  name: { type: String, default: '', trim: true }, // Backwards-compatible alias of repositoryName
  fullName: { type: String, required: true, trim: true, index: true },
  htmlUrl: { type: String, required: true },
  isPrivate: { type: Boolean, default: false },
  defaultBranch: { type: String, default: 'main' },
  description: { type: String, default: '' },
  language: { type: String, default: '' },
  latestCommit: {
    sha: String,
    message: String,
    authorName: String,
    authorEmail: String,
    committedAt: Date,
    url: String
  },
  recentCommits: [{
    sha: String,
    message: String,
    authorName: String,
    committedAt: Date,
    url: String
  }],
  commitCount: { type: Number, default: 0 },
  contributors: [{
    login: String,
    avatarUrl: String,
    contributions: Number,
    type: { type: String, default: 'User' }
  }],
  uniqueContributorsCount: { type: Number, default: 0 },
  humanContributorsCount: { type: Number, default: 0 },
  botContributorsCount: { type: Number, default: 0 },
  pullRequestsSummary: {
    open: { type: Number, default: 0 },
    closed: { type: Number, default: 0 },
    merged: { type: Number, default: 0 }
  },
  issuesSummary: {
    open: { type: Number, default: 0 },
    closed: { type: Number, default: 0 }
  },
  reviewsCount: { type: Number, default: 0 },
  branchesCount: { type: Number, default: 1 },
  firstContributionAt: Date,
  latestContributionAt: Date,
  activeDaysCount: { type: Number, default: 0 },
  syncCursor: {
    lastCommitSha: { type: String, default: '' },
    lastSyncedAt: Date
  },
  lastSyncedAt: Date,
  syncStatus: { type: String, enum: ['Pending', 'Synced', 'Error', 'Disconnected'], default: 'Pending' },
  lastSyncError: { type: String, default: '' },
  multiTeamAuthorized: { type: Boolean, default: false },
  authorizedBy: String,
  connectedBy: String,
  connectedAt: { type: Date, default: Date.now },
  isActive: { type: Boolean, default: true, index: true },
  active: { type: Boolean, default: true, index: true } // Backwards-compatible alias of isActive
}, { timestamps: true });

GitHubRepositorySchema.pre('validate', function syncGitHubRepoAliases(next) {
  if (this.repositoryId && !this.repoId) this.repoId = this.repositoryId;
  if (this.repoId && !this.repositoryId) this.repositoryId = this.repoId;
  if (this.repositoryName && !this.name) this.name = this.repositoryName;
  if (this.name && !this.repositoryName) this.repositoryName = this.name;
  if (this.isModified('isActive') && !this.isModified('active')) this.active = this.isActive;
  else if (this.isModified('active') && !this.isModified('isActive')) this.isActive = this.active;
  next();
});

// Enforce one active repository mapping per team and allocated game
GitHubRepositorySchema.index(
  { teamId: 1, gameId: 1, isActive: 1 },
  { unique: true, partialFilterExpression: { isActive: true } }
);
// Prevent linking the same repository to multiple games within the same team
GitHubRepositorySchema.index(
  { teamId: 1, repositoryId: 1, isActive: 1 },
  { unique: true, partialFilterExpression: { isActive: true, repositoryId: { $gt: 0 } } }
);
GitHubRepositorySchema.index({ repositoryId: 1, isActive: 1 });
GitHubRepositorySchema.index({ fullName: 1, isActive: 1 });

const GitHubActivitySchema = new mongoose.Schema({
  deliveryId: { type: String, required: true, unique: true, index: true },
  teamId: { type: String, required: true, uppercase: true, trim: true, index: true },
  gameId: { type: String, default: '', uppercase: true, trim: true, index: true },
  gameTitle: { type: String, default: '' },
  repositoryId: { type: Number, default: 0, index: true },
  repositoryName: { type: String, default: '' },
  repoFullName: { type: String, required: true, index: true },
  repoRef: { type: mongoose.Schema.Types.ObjectId, ref: 'GitHubRepository' },
  eventType: { type: String, enum: ['push', 'pull_request', 'pull_request_review', 'issues', 'issue_comment', 'create', 'delete', 'installation', 'sync'], required: true, index: true },
  action: { type: String, default: '' },
  actorLogin: { type: String, default: '' },
  branch: { type: String, default: '' },
  commitSha: { type: String, default: '' },
  commitCount: { type: Number, default: 0 },
  prNumber: Number,
  prTitle: String,
  prState: String,
  summary: { type: String, required: true, maxlength: 500 },
  payloadMeta: mongoose.Schema.Types.Mixed,
  occurredAt: { type: Date, default: Date.now, index: true }
}, { timestamps: true });
GitHubActivitySchema.index({ teamId: 1, occurredAt: -1 });
GitHubActivitySchema.index({ teamId: 1, gameId: 1, occurredAt: -1 });
GitHubActivitySchema.index({ repositoryId: 1, occurredAt: -1 });
GitHubActivitySchema.index({ repoFullName: 1, occurredAt: -1 });

const GitHubCommitSchema = new mongoose.Schema({
  repositoryId: { type: Number, required: true, index: true },
  repoFullName: { type: String, required: true, index: true },
  teamId: { type: String, required: true, uppercase: true, trim: true, index: true },
  gameId: { type: String, required: true, uppercase: true, trim: true, index: true },
  sha: { type: String, required: true, trim: true },
  branch: { type: String, default: '' },
  message: { type: String, default: '', maxlength: 500 },
  description: { type: String, default: '', maxlength: 2000 },
  authorLogin: { type: String, default: '', lowercase: true, trim: true, index: true },
  authorName: { type: String, default: '' },
  authorEmail: { type: String, default: '', lowercase: true, trim: true },
  isBot: { type: Boolean, default: false, index: true },
  authorTime: Date,
  committerTime: Date,
  pushTime: Date,
  committedAt: { type: Date, required: true, index: true },
  filesAdded: { type: [String], default: [] },
  filesModified: { type: [String], default: [] },
  filesDeleted: { type: [String], default: [] },
  linesAdded: { type: Number, default: 0 },
  linesDeleted: { type: Number, default: 0 },
  url: { type: String, default: '' }
}, { timestamps: true });
GitHubCommitSchema.index({ repositoryId: 1, sha: 1 }, { unique: true });
GitHubCommitSchema.index({ repositoryId: 1, committedAt: -1 });
GitHubCommitSchema.index({ teamId: 1, committedAt: -1 });
GitHubCommitSchema.index({ gameId: 1, committedAt: -1 });
GitHubCommitSchema.index({ authorLogin: 1, committedAt: -1 });
GitHubCommitSchema.index({ committedAt: -1 });

const StudentGitHubIdentitySchema = new mongoose.Schema({
  studentId: { type: String, required: true, uppercase: true, trim: true, index: true },
  studentName: { type: String, required: true, trim: true, maxlength: 160 },
  teamId: { type: String, required: true, uppercase: true, trim: true, index: true },
  githubUsername: { type: String, required: true, lowercase: true, trim: true, unique: true, index: true },
  verified: { type: Boolean, default: true },
  mappedBy: { type: String, default: 'admin' },
  mappedAt: { type: Date, default: Date.now },
  notes: { type: String, default: '', maxlength: 300 }
}, { timestamps: true });
StudentGitHubIdentitySchema.index({ teamId: 1, studentId: 1 });

const GitHubSyncLogSchema = new mongoose.Schema({
  scope: { type: String, enum: ['all', 'repository'], default: 'repository' },
  teamId: { type: String, default: '', uppercase: true, trim: true, index: true },
  gameId: { type: String, default: '', uppercase: true, trim: true },
  repositoryId: { type: Number, default: 0, index: true },
  repoFullName: { type: String, default: '' },
  mode: { type: String, enum: ['incremental', 'full'], default: 'incremental' },
  status: { type: String, enum: ['Running', 'Success', 'Partial', 'Failed'], default: 'Running', index: true },
  commitsFetched: { type: Number, default: 0 },
  newCommitsInserted: { type: Number, default: 0 },
  deduplicatedCommits: { type: Number, default: 0 },
  rateLimitRemaining: Number,
  rateLimitResetAt: Date,
  errorMessage: { type: String, default: '' },
  triggeredBy: { type: String, default: 'system' },
  startedAt: { type: Date, default: Date.now, index: true },
  finishedAt: Date,
  durationMs: { type: Number, default: 0 }
}, { timestamps: true });
GitHubSyncLogSchema.index({ startedAt: -1 });
GitHubSyncLogSchema.index({ repositoryId: 1, startedAt: -1 });

const StoredArtifactSchema = new mongoose.Schema({
  fileId: { type: String, required: true },
  originalName: { type: String, required: true, maxlength: 255 },
  storedKey: { type: String, required: true },
  mimeType: { type: String, required: true },
  sizeBytes: { type: Number, required: true, min: 1 },
  sha256: { type: String, required: true }
}, { _id: false });

const ProjectSubmissionSchema = new mongoose.Schema({
  teamId: { type: String, required: true, uppercase: true, trim: true, index: true },
  workspaceRef: { type: mongoose.Schema.Types.ObjectId, ref: 'TeamWorkspace', required: true, index: true },
  version: { type: Number, required: true, min: 1 },
  projectTitle: { type: String, required: true, trim: true, maxlength: 200 },
  projectDescription: { type: String, required: true, trim: true, maxlength: 5000 },
  githubRepoFullName: { type: String, default: '' },
  githubRepoUrl: { type: String, default: '' },
  commitShaSnapshot: { type: String, default: '' },
  playableDemoUrl: { type: String, default: '', maxlength: 500 },
  zipFile: StoredArtifactSchema,
  screenshots: { type: [StoredArtifactSchema], default: [] },
  pdfDoc: StoredArtifactSchema,
  status: {
    type: String,
    enum: ['Draft', 'Submitted', 'Under Review', 'Revision Required', 'Approved', 'Rejected'],
    default: 'Draft',
    index: true
  },
  submittedAt: Date,
  submittedBy: String,
  facultyReviewer: String,
  facultyFeedback: { type: String, default: '', maxlength: 4000 },
  reviewedAt: Date,
  reviewHistory: [{
    status: String,
    feedback: String,
    reviewer: String,
    reviewerRole: String,
    reviewedAt: { type: Date, default: Date.now }
  }],
  isLatest: { type: Boolean, default: true, index: true }
}, { timestamps: true });
ProjectSubmissionSchema.index({ teamId: 1, version: 1 }, { unique: true });
ProjectSubmissionSchema.index({ teamId: 1, isLatest: 1 });
ProjectSubmissionSchema.index({ status: 1, submittedAt: -1 });

const EvaluationRubricSchema = new mongoose.Schema({
  name: { type: String, required: true, default: 'Default 2D Game Evaluation Rubric' },
  active: { type: Boolean, default: true, index: true },
  criteria: [{
    key: { type: String, required: true },
    label: { type: String, required: true },
    maxMarks: { type: Number, required: true, min: 1 },
    description: { type: String, default: '' }
  }],
  totalMaxMarks: { type: Number, required: true, default: 100 },
  updatedBy: String
}, { timestamps: true });

const EvaluationSchema = new mongoose.Schema({
  teamId: { type: String, required: true, uppercase: true, trim: true, index: true },
  workspaceRef: { type: mongoose.Schema.Types.ObjectId, ref: 'TeamWorkspace', required: true },
  submissionRef: { type: mongoose.Schema.Types.ObjectId, ref: 'ProjectSubmission' },
  submissionVersion: Number,
  mentorUsername: { type: String, required: true, lowercase: true, trim: true, index: true },
  mentorName: { type: String, required: true },
  rubricId: { type: mongoose.Schema.Types.ObjectId, ref: 'EvaluationRubric', required: true },
  revision: { type: Number, required: true, default: 1, min: 1 },
  scores: [{
    key: { type: String, required: true },
    label: { type: String, required: true },
    maxMarks: { type: Number, required: true },
    marks: { type: Number, required: true, min: 0 },
    comment: { type: String, default: '', maxlength: 1000 }
  }],
  totalMarks: { type: Number, required: true, min: 0, default: 0 },
  maxTotalMarks: { type: Number, required: true, default: 100 },
  writtenFeedback: { type: String, default: '', maxlength: 4000 },
  revisionRequested: { type: Boolean, default: false },
  revisionNotes: { type: String, default: '', maxlength: 2000 },
  status: { type: String, enum: ['Draft', 'Finalized', 'Superseded'], default: 'Draft', index: true },
  finalizedAt: Date,
  finalizedBy: String,
  previousEvaluationId: { type: mongoose.Schema.Types.ObjectId, ref: 'Evaluation' },
  revisionReason: String,
  auditTrail: [{
    action: { type: String, required: true },
    actor: { type: String, required: true },
    timestamp: { type: Date, default: Date.now },
    details: String
  }]
}, { timestamps: true });
EvaluationSchema.index({ teamId: 1, revision: 1 }, { unique: true });
EvaluationSchema.index({ mentorUsername: 1, status: 1 });
EvaluationSchema.index({ status: 1, finalizedAt: -1 });

// Additional Games Allocation (kept completely separate from original v1 Allocation)
const AdditionalGameAllocationSchema = new mongoose.Schema({
  gameId: { type: String, required: true, unique: true, uppercase: true, trim: true, index: true },
  teamId: { type: String, required: true, uppercase: true, trim: true, index: true },
  allocationType: { type: String, enum: ['ADDITIONAL'], default: 'ADDITIONAL' },
  source: { type: String, enum: ['AUTO', 'MANUAL'], default: 'AUTO' },
  slotOrder: { type: Number, default: 1 },
  batchId: { type: String, default: '', index: true },
  allocatedBy: { type: String, default: 'admin' },
  allocatedAt: { type: Date, default: Date.now }
}, { timestamps: true });
AdditionalGameAllocationSchema.index({ teamId: 1, gameId: 1 }, { unique: true });

module.exports = {
  Game: mongoose.model('Game', GameSchema),
  Team: mongoose.model('Team', TeamSchema),
  Mentor: mongoose.model('Mentor', MentorSchema),
  HodUser: mongoose.model('HodUser', HodUserSchema),
  ObserverUser: mongoose.model('ObserverUser', ObserverUserSchema),
  ProgressUpdate: mongoose.model('ProgressUpdate', ProgressUpdateSchema),
  Allocation: mongoose.model('Allocation', AllocationSchema),
  AdminUser: mongoose.model('AdminUser', AdminUserSchema),
  Announcement: mongoose.model('Announcement', AnnouncementSchema),
  AuditLog: mongoose.model('AuditLog', AuditLogSchema),
  TeamLeaderAccount: mongoose.model('TeamLeaderAccount', TeamLeaderAccountSchema),
  TeamWorkspace: mongoose.model('TeamWorkspace', TeamWorkspaceSchema),
  TeamTask: mongoose.model('TeamTask', TeamTaskSchema),
  Milestone: mongoose.model('Milestone', MilestoneSchema),
  GitHubRepository: mongoose.model('GitHubRepository', GitHubRepositorySchema),
  GitHubActivity: mongoose.model('GitHubActivity', GitHubActivitySchema),
  GitHubCommit: mongoose.model('GitHubCommit', GitHubCommitSchema),
  StudentGitHubIdentity: mongoose.model('StudentGitHubIdentity', StudentGitHubIdentitySchema),
  GitHubSyncLog: mongoose.model('GitHubSyncLog', GitHubSyncLogSchema),
  ProjectSubmission: mongoose.model('ProjectSubmission', ProjectSubmissionSchema),
  EvaluationRubric: mongoose.model('EvaluationRubric', EvaluationRubricSchema),
  Evaluation: mongoose.model('Evaluation', EvaluationSchema),
  AdditionalGameAllocation: mongoose.model('AdditionalGameAllocation', AdditionalGameAllocationSchema)
};
