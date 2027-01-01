'use strict';

window.WorkspaceModule = (() => {
  const WORKSPACE_TABS = new Set(['overview', 'prompts', 'tasks', 'github']);
  let state = null;
  let currentTab = 'github';
  let pendingPromptGameId = '';

  function openPrompts(gameId = '') {
    pendingPromptGameId = String(gameId || '').toUpperCase().trim();
    switchTab('prompts');
  }

  function getState() { return state; }

  function toggleSidebar() {
    document.getElementById('teamWorkspaceShell')?.classList.toggle('collapsed');
  }

  function switchTab(tab) {
    const resolvedTab = WORKSPACE_TABS.has(tab) ? tab : 'github';
    currentTab = resolvedTab;
    document.querySelectorAll('#teamWorkspaceShell .sidebar-btn').forEach(b => b.classList.toggle('active', b.dataset.wsTab === resolvedTab));
    document.querySelectorAll('#teamWorkspaceShell .ws-tab').forEach(t => t.classList.toggle('active', t.id === `ws-tab-${resolvedTab}`));
    const label = document.querySelector(`#teamWorkspaceShell .sidebar-btn[data-ws-tab="${resolvedTab}"] .sidebar-label`)?.textContent || resolvedTab;
    const bc = document.getElementById('wsBreadcrumb');
    if (bc) bc.textContent = label;

    if (resolvedTab === 'prompts' && window.PromptsModule) PromptsModule.loadPrompts(pendingPromptGameId);
    pendingPromptGameId = '';
    if (resolvedTab === 'tasks' && window.TaskManagerModule) TaskManagerModule.render();
    if (resolvedTab === 'github') {
      if (Utils.getApiBase() === null) {
        const ghEl = document.getElementById('wsGitHubContent');
        if (ghEl) {
          ghEl.innerHTML = `<div class="alert-box alert-info"><div><strong>Local Demo Mode:</strong> GitHub App OAuth &amp; live commit webhooks require a connected backend database. Use the <strong>Overview</strong> tab to view your assigned games and team details.</div></div>`;
        }
      } else if (window.GitHubModule) {
        GitHubModule.loadTeamGitHub();
      }
    }
    if (window.lucide) lucide.createIcons();
  }

  function resetSessionState() {
    state = null;
    pendingPromptGameId = '';
    currentTab = 'github';
    document.querySelectorAll('#teamWorkspaceShell .sidebar-btn').forEach(b => b.classList.toggle('active', b.dataset.wsTab === 'github'));
    document.querySelectorAll('#teamWorkspaceShell .ws-tab').forEach(t => t.classList.toggle('active', t.id === 'ws-tab-github'));
    const bc = document.getElementById('wsBreadcrumb');
    if (bc) bc.textContent = 'GitHub Repository';
  }

  async function loadWorkspace() {
    if (!TeamAuthModule.isAuthenticated()) {
      App.navigate('team-auth');
      return;
    }
    if (typeof Utils !== 'undefined' && Utils.getApiBase && Utils.getApiBase() === null) {
      const sess = TeamAuthModule.getSession();
      const tid = sess?.teamId;
      const team = (AppState.teams || []).find(t => (t.teamId || t.teamNumber) === tid) || {
        teamId: tid,
        leaderName: sess?.leaderName || tid,
        department: '—',
        facultyMentor: '—',
        completionPct: 0
      };
      const gameMap = new Map((AppState.games || []).map(g => [g.gameId, g]));
      const allocList = (AppState.publishedAllocations?.length ? AppState.publishedAllocations : AppState.allocations) || [];
      const allocatedGames = allocList
        .filter(a => (a.teamId || a.teamNumber) === tid)
        .map(a => gameMap.get(a.gameId))
        .filter(Boolean);
      const prog = (AppState.teamProgress && AppState.teamProgress[tid]) || { pct: team.completionPct || 0, status: team.progressStatus || 'Not Started' };
      const anns = (AppState.announcements || []).filter(a => a.target === 'ALL' || a.target === tid);
      state = {
        team: { ...team, teamId: tid, completionPct: Number(prog.pct || 0) },
        allocatedGames,
        selectedGame: allocatedGames[0] || null,
        workspace: {
          selectedGameId: allocatedGames[0]?.gameId || '',
          projectObjectives: [],
          deadlines: [],
          operationalProgress: { completionPct: Number(prog.pct || 0) }
        },
        tasks: [],
        milestones: [],
        announcements: anns
      };
      renderOverview();
      if (window.TaskManagerModule) TaskManagerModule.setData([], []);
      switchTab('overview');
      if (window.lucide) lucide.createIcons();
      return;
    }
    try {
      const data = await ApiClient.get('/api/workspace/me', { roleHint: 'team_leader' });
      state = data;
      renderOverview();
      if (window.TaskManagerModule) {
        TaskManagerModule.setData(data.tasks || [], data.milestones || []);
      }
      switchTab(pendingPromptGameId ? 'prompts' : currentTab);
      if (window.MonitoringModule) MonitoringModule.ensureTeamStream();
      if (window.lucide) lucide.createIcons();
    } catch (err) {
      if (err.status === 401) {
        sessionStorage.removeItem(ApiClient.TEAM_SESSION_KEY);
        TeamAuthModule.syncNav();
        App.navigate('team-auth');
      }
      Utils.toast(err.message, 'error');
    }
  }

  function renderOverview() {
    if (!state) return;
    const { team, workspace, allocatedGames, selectedGame, tasks, milestones, announcements } = state;
    const op = workspace.operationalProgress || {};
    const container = document.getElementById('wsOverviewContent');
    if (!container) return;

    const topBadge = document.getElementById('wsTeamBadge');
    if (topBadge) topBadge.textContent = `${team.teamId} · ${team.department}`;
    const opBadge = document.getElementById('wsOpProgBadge');
    if (opBadge) opBadge.textContent = `Operational: ${op.completionPct || 0}% | Faculty: ${team.completionPct || 0}%`;

    const annHtml = (announcements || []).length
      ? `<div class="mb-2">${announcements.map(a => `<div class="alert-box alert-info mb-1"><div><strong>[${Utils.escapeHtml(a.priority)}] ${Utils.escapeHtml(a.title)}:</strong> ${Utils.escapeHtml(a.body)}</div></div>`).join('')}</div>`
      : '';

    const gameOptions = (allocatedGames || []).map(g =>
      `<option value="${Utils.escapeHtml(g.gameId)}" ${workspace.selectedGameId === g.gameId ? 'selected' : ''}>${g.allocationType === 'ADDITIONAL' ? '[ADDITIONAL] ' : ''}${Utils.escapeHtml(g.gameId)}: ${Utils.escapeHtml(g.title)} (${Utils.escapeHtml(g.genre)} · ${Utils.escapeHtml(g.difficulty)})</option>`
    ).join('');

    const objectivesVal = (workspace.projectObjectives || []).join('\n');
    const deadlinesHtml = (workspace.deadlines || []).map((d, idx) => `
      <div class="flex-between" style="padding:0.45rem 0.65rem; border:1px solid var(--border-subtle); border-radius:8px;">
        <div><strong>${Utils.escapeHtml(d.title)}</strong> <span class="text-xs text-muted">${Utils.escapeHtml(d.description || '')}</span></div>
        <div class="flex-center">
          <span class="badge badge-amber mono">${new Date(d.dueDate).toISOString().slice(0, 10)}</span>
          <button type="button" class="btn btn-danger btn-sm" onclick="WorkspaceModule.removeDeadline(${idx})">×</button>
        </div>
      </div>`).join('') || '<div class="text-xs text-muted">No custom project deadlines added yet.</div>';

    const activityHtml = (workspace.activityLog || []).slice(0, 10).map(a => `
      <div class="text-xs" style="padding:0.45rem 0; border-bottom:1px solid var(--border-subtle);">
        <span class="badge badge-slate">${Utils.escapeHtml(a.type)}</span>
        <strong>${Utils.escapeHtml(a.summary)}</strong>
        <span class="text-muted"> · ${Utils.escapeHtml(a.actor)} (${new Date(a.createdAt).toLocaleString()})</span>
      </div>`).join('') || '<div class="text-xs text-muted">No workspace activity yet.</div>';

    const totalGames = Math.max(1, (allocatedGames || []).length);
    const ghRepos = Number(state.githubReposCount ?? workspace.githubReposCount ?? (state.repositories?.length || 0));
    const ghCommits = Number(state.githubCommitCount ?? state.githubEventCount ?? workspace.githubEventCount ?? 0);
    const tasksDone = (tasks || []).filter(t => t.status === 'Completed').length;
    const tasksTotal = (tasks || []).length;
    const msDone = (milestones || []).filter(m => m.status === 'Completed').length;
    const msTotal = (milestones || []).length;
    const subStatus = state.latestSubmission?.status || '';
    const opPct = Number(op.completionPct || team.completionPct || 0);
    const completionRatio = subStatus === 'Approved' || opPct >= 100
      ? 1
      : opPct > 0
        ? Math.min(1, opPct / 100)
        : (tasksTotal + msTotal > 0 ? Math.min(1, (tasksDone + msDone) / (tasksTotal + msTotal)) : 0);
    const repoRatio = Math.min(1, ghRepos / totalGames);
    const commitTarget = totalGames * 20;
    const commitRatio = Math.min(1, ghCommits / commitTarget);
    const overallScore = Math.max(0, Math.min(100, Math.round((completionRatio * 50) + (repoRatio * 25) + (commitRatio * 25))));
    const litSegments = Math.round(overallScore / 10);

    const ringSegmentsHtml = Array.from({ length: 10 }, (_, idx) => {
      const startDeg = -90 + idx * 36 + 3;
      const endDeg = -90 + (idx + 1) * 36 - 3;
      const toRad = (d) => (d * Math.PI) / 180;
      const r = 46;
      const cx = 60, cy = 60;
      const x1 = (cx + r * Math.cos(toRad(startDeg))).toFixed(2);
      const y1 = (cy + r * Math.sin(toRad(startDeg))).toFixed(2);
      const x2 = (cx + r * Math.cos(toRad(endDeg))).toFixed(2);
      const y2 = (cy + r * Math.sin(toRad(endDeg))).toFixed(2);
      const isLit = idx < litSegments;
      return `<path d="M ${x1} ${y1} A ${r} ${r} 0 0 1 ${x2} ${y2}" fill="none" stroke="${isLit ? '#F5CE75' : 'rgba(255,255,255,0.16)'}" stroke-width="10" stroke-linecap="butt" />`;
    }).join('');

    container.innerHTML = `
      ${annHtml}
      <div class="fx-hero-banner mb-2">
        <div class="fx-hero-copy">
          <div class="fx-hero-eyebrow">Welcome to GameHub</div>
          <h2 class="fx-hero-title">Project <span>Overview</span></h2>
          <p class="fx-hero-sub">Track your progress and manage your team projects efficiently.</p>
          <div class="mt-1"><span class="badge badge-amber mono">${Utils.escapeHtml(team.teamId)}</span></div>
        </div>
        <div class="fx-hero-actions">
          <div class="ws-score-ring-card" title="50% Game Completion + 25% Repo Connections + 25% (20+ Commits/Game)">
            <svg class="ws-score-ring-svg" viewBox="0 0 120 120" aria-label="Overall Score ${overallScore} Percent">
              <circle cx="60" cy="60" r="54" fill="none" stroke="rgba(255,255,255,0.14)" stroke-width="1" />
              ${ringSegmentsHtml}
              <circle cx="60" cy="60" r="35" fill="none" stroke="rgba(255,255,255,0.28)" stroke-width="3" stroke-dasharray="1.8 4.4" />
              <circle cx="60" cy="60" r="29" fill="rgba(255,255,255,0.05)" stroke="rgba(255,255,255,0.18)" stroke-width="1" />
              <text x="60" y="59" text-anchor="middle" fill="#FFFFFF" font-size="22" font-weight="800" font-family="Inter, system-ui, sans-serif">${overallScore}</text>
              <text x="60" y="72" text-anchor="middle" fill="#E7DEC9" font-size="7.5" font-weight="700" letter-spacing="1.2" font-family="Inter, system-ui, sans-serif">PERCENT</text>
            </svg>
            <div class="ws-score-ring-meta mono">${ghRepos}/${totalGames} Repos · ${ghCommits}/${commitTarget} Commits</div>
          </div>
        </div>
      </div>

      <div class="ws-kpi-grid">
        <div class="ws-kpi-card">
          <div>
            <div class="text-xs text-muted">OPERATIONAL COMPLETION</div>
            <div class="stat-value mt-1">${op.completionPct || 0}%</div>
            <div class="text-xs text-muted">Tasks + Milestones + Activity + Submission</div>
          </div>
          <div class="ws-kpi-icon" style="background:rgba(16,185,129,0.14); color:#059669;"><i data-lucide="check-circle-2" width="18"></i></div>
        </div>
        <div class="ws-kpi-card">
          <div>
            <div class="text-xs text-muted">FACULTY ASSESSED</div>
            <div class="stat-value mt-1" style="color:var(--accent-blue);">${team.completionPct || 0}%</div>
            <div class="text-xs text-muted">${Utils.escapeHtml(team.progressStatus || 'Not Started')}</div>
          </div>
          <div class="ws-kpi-icon" style="background:rgba(99,102,241,0.14); color:#4F46E5;"><i data-lucide="graduation-cap" width="18"></i></div>
        </div>
        <div class="ws-kpi-card">
          <div>
            <div class="text-xs text-muted">TASKS COMPLETED</div>
            <div class="stat-value mt-1" style="color:var(--accent-emerald);">${(tasks || []).filter(t => t.status === 'Completed').length} / ${(tasks || []).length}</div>
            <div class="text-xs text-muted">Active workspace tasks</div>
          </div>
          <div class="ws-kpi-icon" style="background:rgba(20,184,166,0.14); color:#0D9488;"><i data-lucide="check-square" width="18"></i></div>
        </div>
        <div class="ws-kpi-card">
          <div>
            <div class="text-xs text-muted">MILESTONES</div>
            <div class="stat-value mt-1">${(milestones || []).filter(m => m.status === 'Completed').length} / ${(milestones || []).length}</div>
            <div class="text-xs text-muted">${op.delayedMilestones || 0} delayed</div>
          </div>
          <div class="ws-kpi-icon" style="background:rgba(245,158,11,0.16); color:#D97706;"><i data-lucide="flag" width="18"></i></div>
        </div>
      </div>

      ${(() => {
        const pendingTasks = (tasks || []).filter(t => t.status !== 'Completed').length;
        const pendingMilestones = (milestones || []).filter(m => m.status !== 'Completed').length;
        const ghRepos = state.githubReposCount ?? workspace.githubReposCount ?? (state.repositories?.length || 0);
        const ghEvents = state.githubEventCount ?? workspace.githubEventCount ?? 0;
        const latestSub = state.latestSubmission || (Array.isArray(state.submissions) ? state.submissions[0] : null);
        const latestEval = state.latestEvaluation || (Array.isArray(state.evaluations) ? state.evaluations[0] : null);
        const feedbackList = workspace.mentorFeedback || state.feedback || [];
        const latestFb = feedbackList.length ? feedbackList[feedbackList.length - 1] : null;
        return `
          <div class="surface-card mb-2" style="padding:1.1rem 1.2rem;">
            <div class="flex-between mb-2">
              <div class="flex-center" style="gap:0.5rem;">
                <i data-lucide="users" width="16" style="color:var(--fx-orange);"></i>
                <h3 class="text-sm" style="margin:0;">Team Leader Overview</h3>
              </div>
              <button type="button" class="btn btn-primary btn-sm" style="background:var(--fx-gold-grad); color:#141311; border:none; border-radius:999px;" onclick="TeamIntelligenceModule.open('${Utils.escapeHtml(team.teamId)}', { roleHint: 'team_leader' })"><i data-lucide="bar-chart-2" width="14"></i> Team Intelligence</button>
            </div>
            <div class="grid-4" style="gap:0.75rem;">
              <div class="ws-summary-tile">
                <div class="ws-summary-icon" style="background:rgba(59,130,246,0.14); color:#2563EB;"><i data-lucide="hourglass" width="16"></i></div>
                <div>
                  <div class="text-xs text-muted">PENDING WORK</div>
                  <div class="text-sm mt-1"><strong>${pendingTasks}</strong> tasks · <strong>${pendingMilestones}</strong> milestones</div>
                </div>
              </div>
              <div class="ws-summary-tile">
                <div class="ws-summary-icon" style="background:rgba(16,185,129,0.14); color:#059669;"><i data-lucide="git-branch" width="16"></i></div>
                <div>
                  <div class="text-xs text-muted">GITHUB STATS</div>
                  <div class="text-sm mt-1"><strong>${ghRepos}</strong> repos · <strong>${ghEvents}</strong> events</div>
                </div>
              </div>
              <div class="ws-summary-tile">
                <div class="ws-summary-icon" style="background:rgba(139,92,246,0.14); color:#7C3AED;"><i data-lucide="upload-cloud" width="16"></i></div>
                <div>
                  <div class="text-xs text-muted">SUBMISSION &amp; EVAL</div>
                  <div class="text-sm mt-1"><strong>${Utils.escapeHtml(latestSub?.status || 'Not Submitted')}</strong>${latestEval ? ` · Score: ${Utils.escapeHtml(latestEval.totalScore ?? latestEval.score ?? '—')}` : ''}</div>
                </div>
              </div>
              <div class="ws-summary-tile">
                <div class="ws-summary-icon" style="background:rgba(245,158,11,0.16); color:#D97706;"><i data-lucide="message-square" width="16"></i></div>
                <div style="min-width:0;">
                  <div class="text-xs text-muted">MENTOR FEEDBACK</div>
                  <div class="text-xs mt-1 text-muted" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${latestFb ? Utils.escapeHtml(latestFb.comment || latestFb.message || 'Feedback received') : 'No feedback yet'}</div>
                </div>
              </div>
            </div>
          </div>
        `;
      })()}

      <div class="grid-2 mb-2">
        <div class="surface-card" style="padding:1.2rem;">
          <h3 class="text-sm mb-2">Team & Allocated Game Profile</h3>
          <div class="grid-2 mb-2">
            <div><div class="text-xs text-muted">TEAM ID</div><strong class="mono">${Utils.escapeHtml(team.teamId)}</strong></div>
            <div><div class="text-xs text-muted">TEAM LEADER</div><strong>${Utils.escapeHtml(team.leaderName)}</strong></div>
            <div><div class="text-xs text-muted">DEPARTMENT / CLASS</div><strong>${Utils.escapeHtml(team.department)} (${Utils.escapeHtml(team.leaderClass || team.classSheet)})</strong></div>
            <div><div class="text-xs text-muted">FACULTY MENTOR</div><strong>${Utils.escapeHtml(team.facultyMentor)}</strong></div>
          </div>
          ${selectedGame ? `
            <div class="ws-game-highlight">
              <div class="flex-between mb-1">
                <span class="badge badge-purple mono">${Utils.escapeHtml(selectedGame.gameId)}</span>
                <span class="badge ${Utils.diffBadgeClass(selectedGame.difficulty)}">${Utils.escapeHtml(selectedGame.difficulty)}</span>
              </div>
              <strong>${Utils.escapeHtml(selectedGame.title)}</strong> <span class="badge badge-blue">${Utils.escapeHtml(selectedGame.genre)}</span>
              <p class="text-xs text-muted mt-1">${Utils.escapeHtml(selectedGame.description || '')}</p>
              <div class="text-xs mt-1"><strong>Objective:</strong> ${Utils.escapeHtml(selectedGame.objective || '—')}</div>
              <div class="text-xs mt-1"><strong>12h Scope:</strong> ${Utils.escapeHtml(selectedGame.scope12Hour || '—')}</div>
              <div class="mt-2">
                <button type="button" class="btn btn-primary btn-sm" onclick="WorkspaceModule.openPrompts('${Utils.escapeHtml(selectedGame.gameId)}')">View Development Prompts</button>
              </div>
            </div>` : `<div class="alert-box alert-warn">No published game allocation available yet.</div>`}
        </div>

        <div class="surface-card" style="padding:1.2rem;">
          <h3 class="text-sm mb-2">Project Definition & Primary Game</h3>
          <form onsubmit="WorkspaceModule.saveMetadata(event)">
            <div class="form-group">
              <label class="form-label">Primary Allocated Game</label>
              <select id="wsSelectedGameId" class="form-control">${gameOptions || '<option value="">No allocated games</option>'}</select>
            </div>
            <div class="form-group">
              <label class="form-label">Project Title</label>
              <input id="wsProjectTitle" class="form-control" value="${Utils.escapeHtml(workspace.projectTitle || '')}" required maxlength="200" />
            </div>
            <div class="form-group">
              <label class="form-label">Project Description</label>
              <textarea id="wsProjectDesc" class="form-control" rows="3" maxlength="5000">${Utils.escapeHtml(workspace.projectDescription || '')}</textarea>
            </div>
            <div class="form-group">
              <label class="form-label">Project Objectives (one per line)</label>
              <textarea id="wsProjectObjectives" class="form-control" rows="3">${Utils.escapeHtml(objectivesVal)}</textarea>
            </div>
            <button type="submit" class="btn btn-primary btn-sm">Save Project Details</button>
          </form>
        </div>
      </div>

      ${(() => {
        const allAlloc = allocatedGames || [];
        const origList = (state.originalGames && state.originalGames.length)
          ? state.originalGames
          : allAlloc.filter(g => g.allocationType !== 'ADDITIONAL');
        const addList = (state.additionalGames && state.additionalGames.length)
          ? state.additionalGames
          : allAlloc.filter(g => g.allocationType === 'ADDITIONAL');
        const totalCount = origList.length + addList.length;

        const renderGameCard = (g, isAdditional) => `
          <div class="prompt-alloc-card">
            <div class="flex-between mb-1" style="gap:0.3rem; flex-wrap:wrap;">
              <div class="flex-center" style="gap:0.3rem;">
                <span class="badge badge-purple mono">${Utils.escapeHtml(g.gameId)}</span>
                ${isAdditional ? '<span class="badge badge-additional">ADDITIONAL</span>' : ''}
              </div>
              <span class="badge ${Utils.diffBadgeClass(g.difficulty)}">${Utils.escapeHtml(g.difficulty)}</span>
            </div>
            <div class="text-sm"><strong>${Utils.escapeHtml(g.title)}</strong></div>
            <div class="text-xs text-muted mb-1">${Utils.escapeHtml(g.genre)}</div>
            ${isAdditional ? `
              <div class="text-xs text-muted mb-1" style="display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;">${Utils.escapeHtml(g.description || g.coreMechanic || '')}</div>
            ` : ''}
            <div class="flex-center" style="gap:0.35rem; margin-top:auto; flex-wrap:wrap;">
              ${isAdditional ? `<button type="button" class="btn btn-secondary btn-sm" style="flex:1;" onclick="WorkspaceModule.openGameDetail('${Utils.escapeHtml(g.gameId)}')">View Details</button>` : ''}
              <button type="button" class="btn ${isAdditional ? 'btn-primary' : 'btn-secondary'} btn-sm" style="flex:1;" onclick="WorkspaceModule.openPrompts('${Utils.escapeHtml(g.gameId)}')">View Development Prompts</button>
            </div>
          </div>
        `;

        if (!totalCount) return '';
        return `
          <div class="surface-card mb-2" style="padding:1.2rem;">
            <div class="flex-between mb-2" style="flex-wrap:wrap; gap:0.5rem;">
              <h3 class="text-sm" style="margin:0;">Existing Games (${origList.length}) — Development Prompts</h3>
              <span class="badge ${totalCount === 10 ? 'badge-green' : 'badge-blue'} mono">Total Allocated Games: ${totalCount}/10</span>
            </div>
            <div class="prompt-alloc-grid">
              ${origList.map(g => renderGameCard(g, false)).join('')}
            </div>
          </div>
          ${addList.length ? `
            <div class="surface-card mb-2" style="padding:1.2rem; border-left:3px solid #d4af37;">
              <div class="flex-between mb-1" style="flex-wrap:wrap; gap:0.5rem;">
                <div class="flex-center" style="gap:0.5rem;">
                  <h3 class="text-sm" style="margin:0;">Additional Games (${addList.length})</h3>
                  <span class="badge badge-additional">ADDITIONAL</span>
                </div>
                <span class="badge badge-green mono">Total Allocated Games: ${totalCount}/10</span>
              </div>
              <div class="alert-box alert-warn mb-2" style="padding:0.65rem 0.85rem; font-size:0.8rem;">
                <strong>Purely Additional:</strong> Complete your original <strong>${origList.length}</strong> allocated games first before starting these ${addList.length} additional games.
              </div>
              <div class="prompt-alloc-grid">
                ${addList.map(g => renderGameCard(g, true)).join('')}
              </div>
            </div>
          ` : ''}
        `;
      })()}

      <div class="grid-2">
        <div class="surface-card" style="padding:1.2rem;">
          <div class="flex-between mb-2">
            <h3 class="text-sm">Project Deadlines</h3>
            <button type="button" class="btn btn-secondary btn-sm" onclick="WorkspaceModule.openAddDeadlineModal()">+ Add Deadline</button>
          </div>
          <div style="display:grid; gap:0.5rem;">${deadlinesHtml}</div>
        </div>
        <div class="surface-card" style="padding:1.2rem;">
          <h3 class="text-sm mb-2">Development Activity History</h3>
          <div style="max-height:260px; overflow-y:auto;">${activityHtml}</div>
        </div>
      </div>
    `;
  }

  async function saveMetadata(e) {
    e.preventDefault();
    try {
      const selectedGameId = document.getElementById('wsSelectedGameId')?.value || '';
      const projectTitle = document.getElementById('wsProjectTitle').value.trim();
      const projectDescription = document.getElementById('wsProjectDesc').value.trim();
      const projectObjectives = document.getElementById('wsProjectObjectives').value
        .split('\n').map(s => s.trim()).filter(Boolean);
      const data = await ApiClient.patch('/api/workspace/me', {
        selectedGameId, projectTitle, projectDescription, projectObjectives
      }, { roleHint: 'team_leader' });
      state.workspace = data.workspace;
      state.selectedGame = (state.allocatedGames || []).find(g => g.gameId === data.workspace.selectedGameId) || state.selectedGame;
      renderOverview();
      Utils.toast('Workspace project details updated.', 'success');
    } catch (err) {
      Utils.toast(err.message, 'error');
    }
  }

  function openAddDeadlineModal() {
    ModalUI.openCustom('Add Project Deadline', `
      <form onsubmit="WorkspaceModule.addDeadline(event)">
        <div class="form-group"><label class="form-label">Deadline Title</label><input id="wsDlTitle" class="form-control" required maxlength="160" placeholder="e.g., Playable Alpha Freeze" /></div>
        <div class="form-group"><label class="form-label">Due Date</label><input id="wsDlDate" type="date" class="form-control" required /></div>
        <div class="form-group"><label class="form-label">Description</label><input id="wsDlDesc" class="form-control" maxlength="500" /></div>
        <button type="submit" class="btn btn-primary">Save Deadline</button>
      </form>
    `);
  }

  async function addDeadline(e) {
    e.preventDefault();
    try {
      const current = [...(state?.workspace?.deadlines || [])];
      current.push({
        title: document.getElementById('wsDlTitle').value.trim(),
        dueDate: document.getElementById('wsDlDate').value,
        description: document.getElementById('wsDlDesc').value.trim()
      });
      const data = await ApiClient.patch('/api/workspace/me', { deadlines: current }, { roleHint: 'team_leader' });
      state.workspace = data.workspace;
      ModalUI.close();
      renderOverview();
      Utils.toast('Deadline added.', 'success');
    } catch (err) {
      Utils.toast(err.message, 'error');
    }
  }

  async function removeDeadline(idx) {
    try {
      const current = [...(state?.workspace?.deadlines || [])];
      current.splice(idx, 1);
      const data = await ApiClient.patch('/api/workspace/me', { deadlines: current }, { roleHint: 'team_leader' });
      state.workspace = data.workspace;
      renderOverview();
      Utils.toast('Deadline removed.', 'info');
    } catch (err) {
      Utils.toast(err.message, 'error');
    }
  }

  function renderFiles() {
    const el = document.getElementById('wsFilesContent');
    if (!el || !state) return;
    const files = state.workspace?.files || [];
    const teamId = state.team.teamId;
    el.innerHTML = `
      <div class="surface-card mb-2" style="padding:1.2rem;">
        <h3 class="text-sm mb-2">Upload Workspace File (Private Storage)</h3>
        <form onsubmit="WorkspaceModule.uploadFile(event)" class="grid-3" style="align-items:end;">
          <div>
            <label class="form-label">File (.zip, .pdf, .png, .jpg, .webp, .md, .txt, .json, .csv)</label>
            <input type="file" id="wsFileInput" class="form-control" required />
          </div>
          <div>
            <label class="form-label">Category</label>
            <select id="wsFileCategory" class="form-control">
              <option value="design_doc">Design Document</option>
              <option value="asset">Game Asset</option>
              <option value="build">Prototype / Build</option>
              <option value="screenshot">Screenshot</option>
              <option value="report">Report</option>
              <option value="other">Other</option>
            </select>
          </div>
          <div><button type="submit" class="btn btn-primary">Upload File</button></div>
        </form>
      </div>
      <div class="table-wrap">
        <table>
          <thead><tr><th>Filename</th><th>Category</th><th>Size</th><th>SHA-256 (prefix)</th><th>Uploaded</th><th>Actions</th></tr></thead>
          <tbody>
            ${files.map(f => `
              <tr>
                <td><strong>${Utils.escapeHtml(f.originalName)}</strong></td>
                <td><span class="badge badge-blue">${Utils.escapeHtml(f.category)}</span></td>
                <td class="mono text-xs">${Math.round((f.sizeBytes || 0) / 1024)} KB</td>
                <td class="mono text-xs">${Utils.escapeHtml((f.sha256 || '').slice(0, 12))}…</td>
                <td class="text-xs text-muted">${new Date(f.uploadedAt).toLocaleString()}</td>
                <td class="flex-center">
                  <button type="button" class="btn btn-secondary btn-sm" onclick="ApiClient.downloadAuthorized('/api/workspace/files/${Utils.escapeHtml(teamId)}/${Utils.escapeHtml(f.fileId)}', '${Utils.escapeHtml(f.originalName)}')">Download</button>
                  <button type="button" class="btn btn-danger btn-sm" onclick="WorkspaceModule.deleteFile('${Utils.escapeHtml(f.fileId)}')">Delete</button>
                </td>
              </tr>`).join('') || '<tr><td colspan="6" class="text-muted">No workspace files uploaded yet.</td></tr>'}
          </tbody>
        </table>
      </div>
    `;
  }

  async function uploadFile(e) {
    e.preventDefault();
    const input = document.getElementById('wsFileInput');
    const file = input?.files?.[0];
    if (!file) return;
    const fd = new FormData();
    fd.append('file', file);
    fd.append('category', document.getElementById('wsFileCategory').value);
    try {
      const data = await ApiClient.post('/api/workspace/me/files', fd, { roleHint: 'team_leader' });
      state.workspace.files.unshift(data.file);
      renderFiles();
      Utils.toast(`Uploaded ${data.file.originalName}`, 'success');
    } catch (err) {
      Utils.toast(err.message, 'error');
    }
  }

  async function deleteFile(fileId) {
    if (!confirm('Delete this file from private storage?')) return;
    try {
      await ApiClient.del(`/api/workspace/me/files/${encodeURIComponent(fileId)}`, { roleHint: 'team_leader' });
      state.workspace.files = (state.workspace.files || []).filter(f => f.fileId !== fileId);
      renderFiles();
      Utils.toast('File removed.', 'info');
    } catch (err) {
      Utils.toast(err.message, 'error');
    }
  }

  function renderFeedback() {
    const el = document.getElementById('wsFeedbackContent');
    if (!el || !state) return;
    const wsFeedback = state.workspace?.feedbackEntries || [];
    const progHist = state.progressHistory || [];

    el.innerHTML = `
      <div class="grid-2">
        <div class="surface-card" style="padding:1.2rem;">
          <h3 class="text-sm mb-2">Faculty Mentor & Admin Workspace Feedback (${wsFeedback.length})</h3>
          <div style="display:grid; gap:0.65rem;">
            ${wsFeedback.map(f => `
              <div style="padding:0.75rem; border:1px solid var(--border-subtle); border-radius:10px;">
                <div class="flex-between mb-1">
                  <strong>${Utils.escapeHtml(f.authorName)}</strong>
                  <span class="badge badge-purple">${Utils.escapeHtml(f.category)}</span>
                </div>
                <div class="text-sm">${Utils.escapeHtml(f.message)}</div>
                <div class="text-xs text-muted mt-1">${new Date(f.createdAt).toLocaleString()}</div>
              </div>`).join('') || '<div class="text-sm text-muted">No workspace feedback posted yet.</div>'}
          </div>
        </div>
        <div class="surface-card" style="padding:1.2rem;">
          <h3 class="text-sm mb-2">Faculty Progress Review History (${progHist.length})</h3>
          <div style="display:grid; gap:0.65rem;">
            ${progHist.map(h => `
              <div style="padding:0.75rem; border:1px solid var(--border-subtle); border-radius:10px;">
                <div class="flex-between mb-1">
                  <strong>${Utils.escapeHtml(h.mentorName || h.mentorId)}</strong>
                  <span class="badge badge-blue">${Utils.escapeHtml(h.newStatus)} (${h.newPct}%)</span>
                </div>
                <div class="text-sm">${Utils.escapeHtml(h.remarks || h.feedback || 'No remarks')}</div>
                <div class="text-xs text-muted mt-1">${new Date(h.createdAt || h.updatedAt).toLocaleString()}</div>
              </div>`).join('') || '<div class="text-sm text-muted">No faculty progress updates yet.</div>'}
          </div>
        </div>
      </div>
    `;
  }

  // Read-only workspace inspection modal for Faculty Mentor & Admin
  async function openInspectModal(teamId, allowFeedback = true) {
    try {
      const data = await ApiClient.get(`/api/teams/${encodeURIComponent(teamId)}/workspace`);
      const { team, workspace, tasks, milestones } = data;
      const op = workspace.operationalProgress || {};
      ModalUI.openCustom(`Workspace: ${team.teamId} — ${team.leaderName}`, `
        <div class="grid-3 mb-2" style="padding:0.8rem; background:var(--bg-elevated); border-radius:10px;">
          <div><div class="text-xs text-muted">PROJECT TITLE</div><strong>${Utils.escapeHtml(workspace.projectTitle || 'Untitled')}</strong></div>
          <div><div class="text-xs text-muted">OPERATIONAL %</div><strong>${op.completionPct || 0}%</strong></div>
          <div><div class="text-xs text-muted">FACULTY ASSESSED</div><strong>${team.completionPct || 0}% (${Utils.escapeHtml(team.progressStatus || 'Not Started')})</strong></div>
        </div>
        <p class="text-sm text-muted mb-2">${Utils.escapeHtml(workspace.projectDescription || 'No project description provided yet.')}</p>
        <div class="grid-2 mb-2">
          <div>
            <h4 class="text-xs text-muted mb-1">TASKS (${tasks.length})</h4>
            <div style="max-height:170px; overflow-y:auto; display:grid; gap:0.4rem;">
              ${tasks.map(t => `<div class="text-xs" style="padding:0.4rem; border:1px solid var(--border-subtle); border-radius:6px;"><strong>${Utils.escapeHtml(t.title)}</strong> · <span class="badge badge-blue">${Utils.escapeHtml(t.status)}</span> (${Utils.escapeHtml(t.priority)})</div>`).join('') || '<div class="text-xs text-muted">No tasks</div>'}
            </div>
          </div>
          <div>
            <h4 class="text-xs text-muted mb-1">MILESTONES (${milestones.length})</h4>
            <div style="max-height:170px; overflow-y:auto; display:grid; gap:0.4rem;">
              ${milestones.map(m => `<div class="text-xs" style="padding:0.4rem; border:1px solid var(--border-subtle); border-radius:6px;"><strong>${Utils.escapeHtml(m.title)}</strong> · <span class="badge ${m.status === 'Delayed' ? 'badge-rose' : 'badge-green'}">${Utils.escapeHtml(m.status)}</span> (${new Date(m.dueDate).toISOString().slice(0, 10)})</div>`).join('') || '<div class="text-xs text-muted">No milestones</div>'}
            </div>
          </div>
        </div>
        ${(workspace.files || []).length ? `
          <h4 class="text-xs text-muted mb-1">WORKSPACE FILES</h4>
          <div class="flex-center mb-2">${workspace.files.map(f => `<button type="button" class="btn btn-secondary btn-sm" onclick="ApiClient.downloadAuthorized('/api/workspace/files/${Utils.escapeHtml(team.teamId)}/${Utils.escapeHtml(f.fileId)}', '${Utils.escapeHtml(f.originalName)}')">⬇ ${Utils.escapeHtml(f.originalName)}</button>`).join('')}</div>
        ` : ''}
        ${allowFeedback ? `
          <form onsubmit="WorkspaceModule.submitTeamFeedback(event, '${Utils.escapeHtml(team.teamId)}')" style="padding-top:0.8rem; border-top:1px solid var(--border-subtle);">
            <h4 class="text-sm mb-1">Post Faculty / Admin Feedback</h4>
            <div class="grid-2">
              <div class="form-group"><label class="form-label">Category</label><select id="fbCat" class="form-control"><option>General</option><option>Milestone</option><option>Task</option><option>Architecture</option><option>Revision</option></select></div>
              <div class="form-group"><label class="form-label">Message</label><input id="fbMsg" class="form-control" required maxlength="3000" placeholder="Provide constructive guidance..." /></div>
            </div>
            <button type="submit" class="btn btn-primary btn-sm">Send Feedback</button>
          </form>` : ''}
      `);
    } catch (err) {
      Utils.toast(err.message, 'error');
    }
  }

  async function submitTeamFeedback(e, teamId) {
    e.preventDefault();
    try {
      await ApiClient.post(`/api/teams/${encodeURIComponent(teamId)}/feedback`, {
        category: document.getElementById('fbCat').value,
        message: document.getElementById('fbMsg').value.trim()
      });
      Utils.toast(`Feedback posted for ${teamId}`, 'success');
      ModalUI.close();
    } catch (err) {
      Utils.toast(err.message, 'error');
    }
  }

  function openGameDetail(gameId) {
    const g = (state?.allocatedGames || []).find(x => x.gameId === gameId);
    if (!g) return;
    const isAdd = g.allocationType === 'ADDITIONAL';
    ModalUI.openCustom(`${g.gameId} — ${g.title}`, `
      <div class="flex-center mb-2" style="gap:0.4rem; flex-wrap:wrap;">
        <span class="badge badge-purple mono">${Utils.escapeHtml(g.gameId)}</span>
        ${isAdd ? '<span class="badge badge-additional">ADDITIONAL</span>' : '<span class="badge badge-slate">ORIGINAL</span>'}
        <span class="badge badge-blue">${Utils.escapeHtml(g.genre)}</span>
        <span class="badge ${Utils.diffBadgeClass(g.difficulty)}">${Utils.escapeHtml(g.difficulty)}</span>
      </div>
      <p class="text-sm mb-1"><strong>Description:</strong> ${Utils.escapeHtml(g.description || '—')}</p>
      <p class="text-sm mb-1"><strong>Core Mechanic:</strong> ${Utils.escapeHtml(g.coreMechanic || '—')}</p>
      <p class="text-sm mb-1"><strong>Gameplay Objective:</strong> ${Utils.escapeHtml(g.objective || '—')}</p>
      <p class="text-sm mb-1"><strong>Level 1 Focus:</strong> ${Utils.escapeHtml(g.level1Focus || '—')}</p>
      <p class="text-sm mb-2"><strong>Level 2 Focus:</strong> ${Utils.escapeHtml(g.level2Focus || '—')}</p>
      <button type="button" class="btn btn-primary btn-sm" onclick="ModalUI.close(); WorkspaceModule.openPrompts('${Utils.escapeHtml(g.gameId)}')">View Development Prompts</button>
    `);
  }

  return {
    getState,
    getCurrentTab: () => currentTab,
    toggleSidebar,
    switchTab,
    resetSessionState,
    openPrompts,
    openGameDetail,
    loadWorkspace,
    renderOverview,
    saveMetadata,
    openAddDeadlineModal,
    addDeadline,
    removeDeadline,
    renderFiles,
    uploadFile,
    deleteFile,
    renderFeedback,
    openInspectModal,
    submitTeamFeedback
  };
})();
