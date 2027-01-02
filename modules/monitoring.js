'use strict';

window.MonitoringModule = (() => {
  let eventSource = null;
  let pollTimer = null;
  let activeMode = null; // 'team' | 'mentor' | 'admin'
  let mentorViewMode = 'cards';

  function setMentorViewMode(mode) {
    mentorViewMode = mode === 'list' ? 'list' : 'cards';
    document.getElementById('btnMentorMonCards')?.classList.toggle('active', mentorViewMode === 'cards');
    document.getElementById('btnMentorMonList')?.classList.toggle('active', mentorViewMode === 'list');
    const cEl = document.getElementById('mentorMonCardsWrap');
    const lEl = document.getElementById('mentorMonListWrap');
    if (cEl) cEl.style.display = mentorViewMode === 'cards' ? 'block' : 'none';
    if (lEl) lEl.style.display = mentorViewMode === 'list' ? 'block' : 'none';
  }

  function disconnectStream() {
    if (eventSource) {
      eventSource.close();
      eventSource = null;
    }
    if (pollTimer) {
      clearInterval(pollTimer);
      pollTimer = null;
    }
    activeMode = null;
  }

  function startStream(mode) {
    if (activeMode === mode && (eventSource || pollTimer)) return;
    disconnectStream();
    activeMode = mode;

    const refreshCurrent = () => {
      if (mode === 'team' && WorkspaceModule.getCurrentTab() === 'progress') loadTeamMonitoring();
      if (mode === 'mentor' && window.MentorPortal?.getCurrentTab?.() === 'monitoring') loadMentorMonitoring();
      if (mode === 'admin' && document.getElementById('admin-tab-monitoring')?.classList.contains('active')) loadAdminMonitoring();
    };

    try {
      const url = `${ApiClient.getBaseUrl()}/api/monitoring/events`;
      eventSource = new EventSource(url, { withCredentials: true });
      const handleLive = () => {
        setLiveBadge(true, 'SSE Live');
        refreshCurrent();
      };
      eventSource.addEventListener('connected', () => setLiveBadge(true, 'SSE Live'));
      ['task_updated', 'milestone_updated', 'github_activity', 'submission_updated', 'evaluation_updated', 'progress_updated', 'faculty_progress_updated', 'feedback_added']
        .forEach(ev => eventSource.addEventListener(ev, handleLive));

      eventSource.onerror = () => {
        if (eventSource) { eventSource.close(); eventSource = null; }
        setLiveBadge(false, 'Polling (15s)');
        if (!pollTimer) pollTimer = setInterval(refreshCurrent, 15000);
      };
    } catch {
      setLiveBadge(false, 'Polling (15s)');
      pollTimer = setInterval(refreshCurrent, 15000);
    }
  }

  function setLiveBadge(isLive, label) {
    ['wsLiveStatusBadge', 'mentorLiveStatusBadge', 'adminLiveStatusBadge'].forEach(id => {
      const el = document.getElementById(id);
      if (!el) return;
      el.textContent = label;
      el.className = `badge ${isLive ? 'badge-green' : 'badge-amber'}`;
    });
  }

  async function loadTeamMonitoring() {
    const el = document.getElementById('wsProgressContent');
    if (!el) return;
    try {
      const data = await ApiClient.get('/api/monitoring/me', { roleHint: 'team_leader' });
      const op = data.operationalProgress || {};
      const sum = data.summary || {};
      const deadlines = data.upcomingDeadlines || [];
      el.innerHTML = `
        <div class="flex-between mb-2">
          <h3 class="text-sm">Live Project Progress & Deadlines</h3>
          <span class="badge badge-blue" id="wsLiveStatusBadge">Connecting...</span>
        </div>
        <div class="grid-4 mb-2">
          <div class="surface-card" style="padding:1rem;"><div class="text-xs text-muted">OPERATIONAL PROGRESS</div><div class="stat-value mt-1">${op.completionPct || 0}%</div><div class="text-xs text-muted">Tasks ${op.taskScore || 0}/35 · Milestones ${op.milestoneScore || 0}/35 · Activity ${op.activityScore || 0}/15 · Submission ${op.submissionScore || 0}/15</div></div>
          <div class="surface-card" style="padding:1rem;"><div class="text-xs text-muted">FACULTY ASSESSED</div><div class="stat-value mt-1" style="color:var(--accent-blue);">${sum.facultyCompletionPct || 0}%</div><div class="text-xs text-muted">${Utils.escapeHtml(sum.facultyProgressStatus || 'Not Started')}</div></div>
          <div class="surface-card" style="padding:1rem;"><div class="text-xs text-muted">GITHUB REPOS / EVENTS</div><div class="stat-value mt-1">${sum.githubReposCount || 0} / ${sum.allocatedGamesCount || 0}</div><div class="text-xs text-muted">${sum.githubEventCount || 0} events recorded</div></div>
          <div class="surface-card" style="padding:1rem;"><div class="text-xs text-muted">LATEST SUBMISSION</div><div class="stat-value mt-1" style="font-size:1.15rem;">${Utils.escapeHtml(sum.submissionStatus || 'None')}</div><div class="text-xs text-muted">Version ${sum.submissionVersion || 0}</div></div>
        </div>
        <div class="surface-card" style="padding:1.2rem;">
          <h3 class="text-sm mb-2">Upcoming & Overdue Deadlines (${deadlines.length})</h3>
          <div style="display:grid; gap:0.45rem;">
            ${deadlines.map(d => `
              <div class="flex-between" style="padding:0.5rem 0.7rem; border:1px solid var(--border-subtle); border-radius:8px;">
                <div><span class="badge badge-slate">${Utils.escapeHtml(d.kind)}</span> <strong>${Utils.escapeHtml(d.title)}</strong></div>
                <div class="flex-center">
                  <span class="badge ${d.overdue ? 'badge-rose' : 'badge-amber'} mono">${new Date(d.dueDate).toISOString().slice(0, 10)}${d.overdue ? ' (OVERDUE)' : ''}</span>
                  <span class="badge badge-blue">${Utils.escapeHtml(d.status)}</span>
                </div>
              </div>`).join('') || '<div class="text-xs text-muted">No upcoming task or milestone deadlines.</div>'}
          </div>
        </div>
      `;
      startStream('team');
    } catch (err) {
      el.innerHTML = `<div class="alert-box alert-danger">${Utils.escapeHtml(err.message)}</div>`;
    }
  }

  async function loadMentorMonitoring() {
    const el = document.getElementById('mentorMonitoringContent');
    if (!el) return;
    startStream('mentor');
    try {
      const data = await ApiClient.get('/api/mentor/monitoring/teams', { roleHint: 'mentor' });
      const ov = data.overview || {};
      const teams = data.teams || [];
      const deadlines = data.upcomingDeadlines || [];
      const avgOp = teams.length ? Math.round(teams.reduce((sum, t) => sum + (Number(t.operationalCompletionPct) || 0), 0) / teams.length) : 0;
      const cardsHtml = teams.length ? `
        <div class="mentor-team-cards mb-2">
          ${teams.map(t => `
            <div class="surface-card mentor-team-card">
              <div class="flex-between mb-1">
                <span class="badge badge-amber mono">${Utils.escapeHtml(t.teamId)}</span>
                <span class="badge ${t.milestones.delayed > 0 ? 'badge-rose' : 'badge-green'}">${t.milestones.delayed > 0 ? `${t.milestones.delayed} Delayed` : 'On Track'}</span>
              </div>
              <div class="text-sm" style="font-weight:700;">${Utils.escapeHtml(t.leaderName)}</div>
              <div class="text-xs text-muted mb-2">Tasks: ${t.tasks.completed}/${t.tasks.total} · Op: ${t.operationalCompletionPct}% · Faculty: ${t.facultyCompletionPct}%</div>
              <div class="ti-bar-track mb-2"><div class="ti-bar-fill ti-bar-gold" style="width:${Math.min(100, t.operationalCompletionPct || 0)}%"></div></div>
              <div class="flex-between" style="gap:0.4rem;">
                <button type="button" class="btn btn-primary btn-sm" onclick="TeamIntelligenceModule.open('${Utils.escapeHtml(t.teamId)}', { roleHint: 'mentor' })">Intelligence</button>
                <button type="button" class="btn btn-secondary btn-sm" onclick="WorkspaceModule.openInspectModal('${Utils.escapeHtml(t.teamId)}', true)">Workspace</button>
              </div>
            </div>
          `).join('')}
        </div>
      ` : '';
      const sparkBars = (vals, color) => {
        const arr = (vals && vals.length ? vals : [0, 0, 0, 0, 0]).slice(0, 8);
        const maxV = Math.max(1, ...arr);
        const bw = Math.floor(84 / Math.max(1, arr.length));
        const rects = arr.map((v, i) => {
          const h = Math.max(3, Math.round((Number(v || 0) / maxV) * 26));
          return `<rect x="${i * (bw + 2)}" y="${28 - h}" width="${Math.max(4, bw - 2)}" height="${h}" rx="2" fill="${color}" opacity="${v > 0 ? '0.92' : '0.22'}" />`;
        }).join('');
        return `<svg width="96" height="28" viewBox="0 0 96 28" aria-hidden="true" style="flex-shrink:0;">${rects}</svg>`;
      };
      const sparkLine = (vals, color) => {
        const arr = (vals && vals.length >= 2 ? vals : [0, 0, 0, 0]).slice(0, 10);
        const maxV = Math.max(1, ...arr);
        const pts = arr.map((v, i) => `${Math.round((i / Math.max(1, arr.length - 1)) * 90 + 3)},${Math.round(25 - (Number(v || 0) / maxV) * 20)}`).join(' ');
        return `<svg width="96" height="28" viewBox="0 0 96 28" aria-hidden="true" style="flex-shrink:0;"><polyline fill="none" stroke="${color}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" points="${pts}" /></svg>`;
      };
      const opSeries = teams.map(t => t.operationalCompletionPct || 0);
      const delSeries = teams.map(t => t.milestones?.delayed || 0);
      const ghSeries = teams.map(t => t.githubEventCount || (t.githubConnected ? 1 : 0));
      const revSeries = teams.map(t => (t.submissionStatus === 'Submitted' || t.submissionStatus === 'Under Review') ? 1 : 0);
      const evSeries = teams.map(t => t.evaluationStatus === 'Finalized' ? 0 : 1);

      el.innerHTML = `
        <div class="flex-between mb-2" style="gap:0.5rem; flex-wrap:wrap;">
          <h3 class="text-sm" style="margin:0;">Assigned Teams Live Monitoring</h3>
          <div class="flex-center" style="gap:0.5rem;">
            <div class="fx-pill-group" role="group" aria-label="Monitoring View Mode">
              <button type="button" class="fx-pill-tab ${mentorViewMode === 'cards' ? 'active' : ''}" id="btnMentorMonCards" onclick="MonitoringModule.setMentorViewMode('cards')"><i data-lucide="layout-grid" width="14"></i> Cards</button>
              <button type="button" class="fx-pill-tab ${mentorViewMode === 'list' ? 'active' : ''}" id="btnMentorMonList" onclick="MonitoringModule.setMentorViewMode('list')"><i data-lucide="list" width="14"></i> List</button>
            </div>
            <span class="badge badge-blue" id="mentorLiveStatusBadge">Live</span>
          </div>
        </div>
        <div class="grid-5 mb-2">
          <div class="surface-card flex-between" style="padding:0.9rem; gap:0.5rem;"><div><div class="text-xs text-muted">ASSIGNED TEAMS</div><div class="stat-value mt-1">${ov.totalTeams || 0}</div><div class="text-xs text-muted">Avg Op: ${avgOp}%</div></div>${sparkLine(opSeries, '#C88A1E')}</div>
          <div class="surface-card flex-between" style="padding:0.9rem; gap:0.5rem;"><div><div class="text-xs text-muted">DELAYED MILESTONES</div><div class="stat-value mt-1" style="color:var(--accent-rose);">${ov.delayedMilestoneTeams || 0}</div></div>${sparkBars(delSeries, '#EF4444')}</div>
          <div class="surface-card flex-between" style="padding:0.9rem; gap:0.5rem;"><div><div class="text-xs text-muted">GITHUB CONNECTED</div><div class="stat-value mt-1">${ov.githubConnectedTeams || 0}</div></div>${sparkBars(ghSeries, '#10B981')}</div>
          <div class="surface-card flex-between" style="padding:0.9rem; gap:0.5rem;"><div><div class="text-xs text-muted">AWAITING REVIEW</div><div class="stat-value mt-1" style="color:var(--accent-blue);">${ov.awaitingReviewTeams || 0}</div></div>${sparkBars(revSeries, '#3B82F6')}</div>
          <div class="surface-card flex-between" style="padding:0.9rem; gap:0.5rem;"><div><div class="text-xs text-muted">PENDING EVALS</div><div class="stat-value mt-1">${ov.pendingEvaluations || 0}</div></div>${sparkBars(evSeries, '#DFAC44')}</div>
        </div>
        <div id="mentorMonCardsWrap" style="display:${mentorViewMode === 'cards' ? 'block' : 'none'};">${cardsHtml}</div>
        <div id="mentorMonListWrap" class="table-wrap mb-2" style="display:${mentorViewMode === 'list' ? 'block' : 'none'};">
          <table>
            <thead><tr><th>Team</th><th>Leader</th><th>Tasks</th><th>Delayed MS</th><th>Operational %</th><th>Faculty %</th><th>GitHub</th><th>Submission</th><th>Eval</th><th>Inspect</th></tr></thead>
            <tbody>
              ${teams.map(t => `
                <tr>
                  <td class="mono"><strong>${Utils.escapeHtml(t.teamId)}</strong></td>
                  <td>${Utils.escapeHtml(t.leaderName)}</td>
                  <td class="mono text-xs">${t.tasks.completed}/${t.tasks.total}</td>
                  <td><span class="badge ${t.milestones.delayed > 0 ? 'badge-rose' : 'badge-green'}">${t.milestones.delayed}</span></td>
                  <td class="mono"><strong>${t.operationalCompletionPct}%</strong></td>
                  <td class="mono">${t.facultyCompletionPct}%</td>
                  <td class="text-xs">${t.githubConnected ? `<span class="badge badge-green">${t.githubReposCount || 1}/${t.allocatedGamesCount || '?'} (${t.githubEventCount} ev)</span>` : `<span class="badge badge-slate">0/${t.allocatedGamesCount || '?'}</span>`}</td>
                  <td><span class="badge badge-blue">${Utils.escapeHtml(t.submissionStatus)}</span></td>
                  <td><span class="badge ${t.evaluationStatus === 'Finalized' ? 'badge-green' : 'badge-amber'}">${Utils.escapeHtml(t.evaluationStatus)}</span></td>
                  <td><button type="button" class="btn btn-secondary btn-sm" onclick="WorkspaceModule.openInspectModal('${Utils.escapeHtml(t.teamId)}', true)">Workspace</button></td>
                </tr>`).join('')}
            </tbody>
          </table>
        </div>
        ${deadlines.length ? `<div class="surface-card" style="padding:1rem;"><h4 class="text-sm mb-1">Upcoming Deadlines (Next 7 Days)</h4>${deadlines.map(d => `<div class="text-xs"><strong class="mono">${Utils.escapeHtml(d.teamId)}</strong>: ${Utils.escapeHtml(d.title)} — ${new Date(d.dueDate).toISOString().slice(0, 10)}</div>`).join('')}</div>` : ''}
      `;
    } catch (err) {
      el.innerHTML = `<div class="alert-box alert-danger">${Utils.escapeHtml(err.message)}</div>`;
    }
  }

  async function loadAdminMonitoring(page = 1) {
    const el = document.getElementById('adminMonitoringContent');
    if (!el) return;
    startStream('admin');
    try {
      const q = document.getElementById('admMonSearch')?.value?.trim() || '';
      const delayedOnly = document.getElementById('admMonDelayedOnly')?.checked ? 'true' : 'false';
      const [ovData, teamsData] = await Promise.all([
        ApiClient.get('/api/admin/monitoring/overview', { roleHint: 'admin' }),
        ApiClient.get(`/api/admin/monitoring/teams?page=${page}&limit=30&q=${encodeURIComponent(q)}&delayedOnly=${delayedOnly}`, { roleHint: 'admin' })
      ]);
      const ov = ovData.overview || {};
      const rows = teamsData.items || [];
      const totalPages = Math.max(1, Math.ceil((teamsData.total || 0) / 30));

      el.innerHTML = `
        <div class="flex-between mb-2">
          <div class="text-sm text-muted">Real-time institutional operational & faculty progress monitoring</div>
          <span class="badge badge-blue" id="adminLiveStatusBadge">Live</span>
        </div>
        <div class="grid-5 mb-2">
          <div class="surface-card" style="padding:0.9rem;"><div class="text-xs text-muted">TOTAL TEAMS</div><div class="stat-value mt-1">${ov.totalTeams || 0}</div></div>
          <div class="surface-card" style="padding:0.9rem;"><div class="text-xs text-muted">ACTIVE TEAMS</div><div class="stat-value mt-1" style="color:var(--accent-emerald);">${ov.activeTeams || 0}</div></div>
          <div class="surface-card" style="padding:0.9rem;"><div class="text-xs text-muted">NOT STARTED</div><div class="stat-value mt-1">${ov.notStartedTeams || 0}</div></div>
          <div class="surface-card" style="padding:0.9rem;"><div class="text-xs text-muted">IN DEVELOPMENT</div><div class="stat-value mt-1" style="color:var(--accent-blue);">${ov.inDevelopmentTeams || 0}</div></div>
          <div class="surface-card" style="padding:0.9rem;"><div class="text-xs text-muted">DELAYED MILESTONES</div><div class="stat-value mt-1" style="color:var(--accent-rose);">${ov.delayedMilestoneTeams || 0}</div></div>
          <div class="surface-card" style="padding:0.9rem;"><div class="text-xs text-muted">SUBMITTED PROJECTS</div><div class="stat-value mt-1">${ov.submittedTeams || 0}</div></div>
          <div class="surface-card" style="padding:0.9rem;"><div class="text-xs text-muted">AWAITING REVIEW</div><div class="stat-value mt-1" style="color:var(--accent-amber);">${ov.awaitingReviewTeams || 0}</div></div>
          <div class="surface-card" style="padding:0.9rem;"><div class="text-xs text-muted">APPROVED PROJECTS</div><div class="stat-value mt-1" style="color:var(--accent-emerald);">${ov.approvedTeams || 0}</div></div>
          <div class="surface-card" style="padding:0.9rem;"><div class="text-xs text-muted">GITHUB CONNECTED</div><div class="stat-value mt-1">${ov.githubConnectedTeams || 0}</div></div>
          <div class="surface-card" style="padding:0.9rem;"><div class="text-xs text-muted">AVG OP / FACULTY %</div><div class="stat-value mt-1" style="font-size:1.15rem;">${ov.avgOperationalPct || 0}% / ${ov.avgFacultyPct || 0}%</div></div>
        </div>
        <div class="surface-card mb-2" style="padding:0.9rem;">
          <div class="flex-center">
            <input id="admMonSearch" class="form-control" style="max-width:260px;" placeholder="Filter Team ID or Leader..." value="${Utils.escapeHtml(q)}" />
            <label class="flex-center text-xs"><input type="checkbox" id="admMonDelayedOnly" ${delayedOnly === 'true' ? 'checked' : ''} onchange="MonitoringModule.loadAdminMonitoring(1)" /> Delayed Milestones Only</label>
            <button type="button" class="btn btn-primary btn-sm" onclick="MonitoringModule.loadAdminMonitoring(1)">Filter</button>
          </div>
        </div>
        <div class="table-wrap">
          <table>
            <thead><tr><th>Team</th><th>Leader</th><th>Mentor</th><th>Tasks</th><th>Delayed MS</th><th>Op %</th><th>Faculty %</th><th>GitHub</th><th>Submission</th><th>Inspect</th></tr></thead>
            <tbody>
              ${rows.map(t => `
                <tr>
                  <td class="mono"><strong>${Utils.escapeHtml(t.teamId)}</strong></td>
                  <td>${Utils.escapeHtml(t.leaderName)}</td>
                  <td class="text-xs">${Utils.escapeHtml(t.facultyMentor)}</td>
                  <td class="mono text-xs">${t.tasks.completed}/${t.tasks.total}</td>
                  <td><span class="badge ${t.milestones.delayed > 0 ? 'badge-rose' : 'badge-green'}">${t.milestones.delayed}</span></td>
                  <td class="mono"><strong>${t.operationalCompletionPct}%</strong></td>
                  <td class="mono">${t.facultyCompletionPct}%</td>
                  <td class="text-xs">${t.githubConnected ? `<span class="badge badge-green">${t.githubReposCount || 1}/${t.allocatedGamesCount || '?'} (${t.githubEventCount})</span>` : `<span class="badge badge-slate">0/${t.allocatedGamesCount || '?'}</span>`}</td>
                  <td><span class="badge badge-blue">${Utils.escapeHtml(t.submissionStatus)}</span></td>
                  <td><button type="button" class="btn btn-secondary btn-sm" onclick="WorkspaceModule.openInspectModal('${Utils.escapeHtml(t.teamId)}', true)">Inspect</button></td>
                </tr>`).join('') || '<tr><td colspan="10" class="text-muted">No matching teams.</td></tr>'}
            </tbody>
          </table>
        </div>
        <div class="flex-center mt-2" style="justify-content:center;">
          <button type="button" class="btn btn-secondary btn-sm" ${page <= 1 ? 'disabled' : ''} onclick="MonitoringModule.loadAdminMonitoring(${page - 1})">Prev</button>
          <span class="text-sm text-muted">Page ${page}/${totalPages} (${teamsData.total || 0})</span>
          <button type="button" class="btn btn-secondary btn-sm" ${page >= totalPages ? 'disabled' : ''} onclick="MonitoringModule.loadAdminMonitoring(${page + 1})">Next</button>
        </div>
      `;
    } catch (err) {
      el.innerHTML = `<div class="alert-box alert-danger">${Utils.escapeHtml(err.message)}</div>`;
    }
  }

  return {
    ensureTeamStream: () => startStream('team'),
    disconnectStream,
    setMentorViewMode,
    loadTeamMonitoring,
    loadMentorMonitoring,
    loadAdminMonitoring
  };
})();
