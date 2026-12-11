'use strict';

window.TeamIntelligenceModule = (() => {
  let currentTeamId = null;
  let currentRoleHint = null;
  let activeTab = 'analytics';
  let cachedData = null;
  let escBound = false;

  function esc(str) {
    return window.Utils ? Utils.escapeHtml(String(str ?? '')) : String(str ?? '').replace(/[&<>"']/g, s => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[s]));
  }

  function fmtDate(val) {
    if (!val) return '—';
    try {
      return new Date(val).toLocaleString(undefined, { month: 'short', day: 'numeric', year: 'numeric', hour: '2-digit', minute: '2-digit' });
    } catch {
      return String(val);
    }
  }

  function ensureModalContainer() {
    let el = document.getElementById('teamIntelligenceModal');
    if (!el) {
      el = document.createElement('div');
      el.id = 'teamIntelligenceModal';
      el.className = 'modal-backdrop ti-modal-backdrop';
      el.setAttribute('role', 'dialog');
      el.setAttribute('aria-modal', 'true');
      el.setAttribute('aria-labelledby', 'tiModalTitle');
      el.innerHTML = `<div class="modal-card ti-modal-card" id="tiModalCard"></div>`;
      el.addEventListener('click', (e) => {
        if (e.target === el) close();
      });
      document.body.appendChild(el);
    }
    if (!escBound) {
      escBound = true;
      document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && document.getElementById('teamIntelligenceModal')?.classList.contains('open')) {
          close();
        }
      });
    }
    return el;
  }

  async function open(teamId, options = {}) {
    if (!teamId) return;
    currentTeamId = String(teamId);
    currentRoleHint = options.roleHint || null;
    activeTab = options.tab || 'analytics';
    cachedData = null;

    const modal = ensureModalContainer();
    const card = document.getElementById('tiModalCard');
    modal.classList.add('open');
    document.body.style.overflow = 'hidden';

    card.innerHTML = `
      <div class="ti-loading">
        <div class="ti-spinner"></div>
        <div class="text-sm text-muted">Loading Team Intelligence for <strong>${esc(currentTeamId)}</strong>...</div>
      </div>
    `;

    try {
      const data = await ApiClient.get(`/api/analytics/teams/${encodeURIComponent(currentTeamId)}/intelligence`, {
        roleHint: currentRoleHint || undefined
      });
      cachedData = data;
      render();
    } catch (err) {
      card.innerHTML = `
        <div class="ti-header">
          <div>
            <h2 id="tiModalTitle" style="font-size:1.25rem;margin:0;">Team Intelligence · ${esc(currentTeamId)}</h2>
          </div>
          <button type="button" class="btn btn-secondary btn-sm" onclick="TeamIntelligenceModule.close()">Close</button>
        </div>
        <div class="alert-box alert-danger" style="margin:1rem 0;">
          <div>
            <strong>Failed to load team intelligence:</strong> ${esc(err?.message || 'Unknown error')}
          </div>
        </div>
        <div class="flex-end" style="gap:0.5rem;">
          <button type="button" class="btn btn-primary btn-sm" onclick="TeamIntelligenceModule.open('${esc(currentTeamId)}', { roleHint: ${currentRoleHint ? `'${esc(currentRoleHint)}'` : 'null'} })">Retry</button>
          <button type="button" class="btn btn-secondary btn-sm" onclick="TeamIntelligenceModule.close()">Close</button>
        </div>
      `;
    }
  }

  function close() {
    const modal = document.getElementById('teamIntelligenceModal');
    if (modal) modal.classList.remove('open');
    document.body.style.overflow = '';
  }

  function switchTab(tab) {
    activeTab = tab;
    render();
  }

  function riskBadge(risk) {
    const r = String(risk || 'Low').toLowerCase();
    if (r === 'high' || r === 'critical') return `<span class="badge badge-rose">Risk: ${esc(risk)}</span>`;
    if (r === 'medium' || r === 'moderate') return `<span class="badge badge-amber">Risk: ${esc(risk)}</span>`;
    return `<span class="badge badge-green">Risk: ${esc(risk || 'Low')}</span>`;
  }

  function renderAnalyticsTab(data) {
    const analytics = data.analytics || data.githubAnalytics || {};
    const commits = analytics.totalCommits ?? analytics.commitsCount ?? 0;
    const weekly = Array.isArray(analytics.weeklyCommits) ? analytics.weeklyCommits : (Array.isArray(analytics.weekly) ? analytics.weekly : []);
    const monthly = Array.isArray(analytics.monthlyCommits) ? analytics.monthlyCommits : (Array.isArray(analytics.monthly) ? analytics.monthly : []);
    const contributors = Array.isArray(analytics.contributors) ? analytics.contributors : [];
    const timeline = Array.isArray(analytics.timeline) ? analytics.timeline : (Array.isArray(analytics.recentEvents) ? analytics.recentEvents : []);
    const repos = Array.isArray(analytics.repositories) ? analytics.repositories : (Array.isArray(data.repositories) ? data.repositories : []);

    const maxWeekly = Math.max(1, ...weekly.map(w => Number(w.count ?? w.commits ?? 0)));
    const weeklyBars = weekly.length
      ? weekly.slice(-8).map(w => {
          const val = Number(w.count ?? w.commits ?? 0);
          const pct = Math.round((val / maxWeekly) * 100);
          return `
            <div class="ti-bar-row">
              <span class="ti-bar-label mono">${esc(w.label || w.week || '')}</span>
              <div class="ti-bar-track"><div class="ti-bar-fill" style="width:${pct}%"></div></div>
              <span class="ti-bar-val mono">${val}</span>
            </div>
          `;
        }).join('')
      : '<div class="text-xs text-muted">No weekly commit data available.</div>';

    const maxMonthly = Math.max(1, ...monthly.map(m => Number(m.count ?? m.commits ?? 0)));
    const monthlyBars = monthly.length
      ? monthly.slice(-6).map(m => {
          const val = Number(m.count ?? m.commits ?? 0);
          const pct = Math.round((val / maxMonthly) * 100);
          return `
            <div class="ti-bar-row">
              <span class="ti-bar-label mono">${esc(m.label || m.month || '')}</span>
              <div class="ti-bar-track"><div class="ti-bar-fill ti-bar-gold" style="width:${pct}%"></div></div>
              <span class="ti-bar-val mono">${val}</span>
            </div>
          `;
        }).join('')
      : '<div class="text-xs text-muted">No monthly commit data available.</div>';

    return `
      <div class="grid-4 mb-2">
        <div class="surface-card ti-kpi">
          <div class="text-xs text-muted">TOTAL COMMITS</div>
          <div class="stat-value mt-1">${commits}</div>
        </div>
        <div class="surface-card ti-kpi">
          <div class="text-xs text-muted">CONNECTED REPOS</div>
          <div class="stat-value mt-1">${repos.length}</div>
        </div>
        <div class="surface-card ti-kpi">
          <div class="text-xs text-muted">CONTRIBUTORS</div>
          <div class="stat-value mt-1">${contributors.length}</div>
        </div>
        <div class="surface-card ti-kpi">
          <div class="text-xs text-muted">LAST SYNC / PUSH</div>
          <div class="text-sm mt-1" style="font-weight:600;">${fmtDate(analytics.lastActivityAt || analytics.lastCommitAt)}</div>
        </div>
      </div>

      <div class="grid-2 mb-2">
        <div class="surface-card" style="padding:1rem;">
          <h4 class="text-sm mb-2">Weekly Activity</h4>
          ${weeklyBars}
        </div>
        <div class="surface-card" style="padding:1rem;">
          <h4 class="text-sm mb-2">Monthly Trend</h4>
          ${monthlyBars}
        </div>
      </div>

      <div class="grid-2">
        <div class="surface-card" style="padding:1rem;">
          <h4 class="text-sm mb-2">Contributors (${contributors.length})</h4>
          ${contributors.length ? `
            <div class="ti-list">
              ${contributors.map(c => `
                <div class="ti-list-item">
                  <div>
                    <strong>${esc(c.name || c.login || c.username || 'Contributor')}</strong>
                    ${c.email ? `<div class="text-xs text-muted">${esc(c.email)}</div>` : ''}
                  </div>
                  <span class="badge badge-amber mono">${c.commits ?? c.count ?? 0} commits</span>
                </div>
              `).join('')}
            </div>
          ` : '<div class="text-xs text-muted">No contributor breakdown recorded yet.</div>'}
        </div>

        <div class="surface-card" style="padding:1rem;">
          <h4 class="text-sm mb-2">Activity Timeline (${timeline.length})</h4>
          ${timeline.length ? `
            <div class="ti-list" style="max-height:240px;overflow:auto;">
              ${timeline.slice(0, 15).map(ev => `
                <div class="ti-list-item" style="align-items:flex-start;">
                  <div>
                    <div class="text-xs"><strong>${esc(ev.type || ev.event || 'Activity')}</strong> · ${esc(ev.actor || ev.author || '')}</div>
                    <div class="text-xs text-muted">${esc(ev.message || ev.summary || ev.title || '')}</div>
                  </div>
                  <span class="text-xs text-muted mono">${fmtDate(ev.timestamp || ev.createdAt || ev.date)}</span>
                </div>
              `).join('')}
            </div>
          ` : '<div class="text-xs text-muted">No recent timeline events.</div>'}
        </div>
      </div>
    `;
  }

  function renderAcademicTab(data) {
    const academic = data.academic || data.progress || {};
    const tasks = Array.isArray(academic.tasks) ? academic.tasks : (Array.isArray(data.tasks) ? data.tasks : []);
    const milestones = Array.isArray(academic.milestones) ? academic.milestones : (Array.isArray(data.milestones) ? data.milestones : []);
    const submissions = Array.isArray(academic.submissions) ? academic.submissions : (Array.isArray(data.submissions) ? data.submissions : []);
    const evaluations = Array.isArray(academic.evaluations) ? academic.evaluations : (Array.isArray(data.evaluations) ? data.evaluations : []);
    const feedback = Array.isArray(academic.feedback) ? academic.feedback : (Array.isArray(data.feedback) ? data.feedback : []);

    const doneTasks = tasks.filter(t => ['Done', 'Completed'].includes(t.status)).length;
    const doneMilestones = milestones.filter(m => ['Done', 'Completed', 'Approved'].includes(m.status)).length;

    return `
      <div class="grid-4 mb-2">
        <div class="surface-card ti-kpi">
          <div class="text-xs text-muted">TASKS</div>
          <div class="stat-value mt-1">${doneTasks} / ${tasks.length}</div>
        </div>
        <div class="surface-card ti-kpi">
          <div class="text-xs text-muted">MILESTONES</div>
          <div class="stat-value mt-1">${doneMilestones} / ${milestones.length}</div>
        </div>
        <div class="surface-card ti-kpi">
          <div class="text-xs text-muted">SUBMISSIONS</div>
          <div class="stat-value mt-1">${submissions.length}</div>
        </div>
        <div class="surface-card ti-kpi">
          <div class="text-xs text-muted">EVALUATIONS</div>
          <div class="stat-value mt-1">${evaluations.length}</div>
        </div>
      </div>

      <div class="grid-2 mb-2">
        <div class="surface-card" style="padding:1rem;">
          <h4 class="text-sm mb-2">Milestones (${milestones.length})</h4>
          ${milestones.length ? `
            <div class="ti-list" style="max-height:220px;overflow:auto;">
              ${milestones.map(m => `
                <div class="ti-list-item">
                  <div>
                    <strong>${esc(m.title || m.name)}</strong>
                    <div class="text-xs text-muted">Due: ${m.dueDate ? fmtDate(m.dueDate) : '—'}</div>
                  </div>
                  <span class="badge ${['Done', 'Completed', 'Approved'].includes(m.status) ? 'badge-green' : 'badge-amber'}">${esc(m.status || 'Pending')}</span>
                </div>
              `).join('')}
            </div>
          ` : '<div class="text-xs text-muted">No milestones defined.</div>'}
        </div>

        <div class="surface-card" style="padding:1rem;">
          <h4 class="text-sm mb-2">Tasks (${tasks.length})</h4>
          ${tasks.length ? `
            <div class="ti-list" style="max-height:220px;overflow:auto;">
              ${tasks.slice(0, 20).map(t => `
                <div class="ti-list-item">
                  <div>
                    <strong>${esc(t.title)}</strong>
                    <div class="text-xs text-muted">${esc(t.assignee || t.priority || '')}</div>
                  </div>
                  <span class="badge ${['Done', 'Completed'].includes(t.status) ? 'badge-green' : 'badge-slate'}">${esc(t.status || 'Todo')}</span>
                </div>
              `).join('')}
            </div>
          ` : '<div class="text-xs text-muted">No tasks recorded.</div>'}
        </div>
      </div>

      <div class="grid-2">
        <div class="surface-card" style="padding:1rem;">
          <h4 class="text-sm mb-2">Submissions & Evaluations</h4>
          ${submissions.length ? submissions.map(s => `
            <div class="ti-list-item">
              <div>
                <strong>Version ${esc(s.version || 1)}</strong> · ${esc(s.title || s.repoUrl || 'Submission')}
                <div class="text-xs text-muted">${fmtDate(s.submittedAt || s.createdAt)}</div>
              </div>
              <span class="badge badge-blue">${esc(s.status || 'Submitted')}</span>
            </div>
          `).join('') : '<div class="text-xs text-muted mb-2">No submissions yet.</div>'}
          ${evaluations.length ? evaluations.map(ev => `
            <div class="ti-list-item" style="margin-top:0.5rem;">
              <div>
                <strong>Evaluation (${esc(ev.stage || ev.phase || 'Final')})</strong>
                <div class="text-xs text-muted">Score: ${esc(ev.totalScore ?? ev.score ?? '—')} · ${esc(ev.status || 'Draft')}</div>
              </div>
              <span class="badge badge-amber">${esc(ev.grade || ev.status || 'Scored')}</span>
            </div>
          `).join('') : ''}
        </div>

        <div class="surface-card" style="padding:1rem;">
          <h4 class="text-sm mb-2">Mentor Feedback (${feedback.length})</h4>
          ${feedback.length ? `
            <div class="ti-list" style="max-height:220px;overflow:auto;">
              ${feedback.map(f => `
                <div class="ti-list-item" style="align-items:flex-start;">
                  <div>
                    <div class="text-xs"><strong>${esc(f.author || f.mentorName || 'Mentor')}</strong></div>
                    <div class="text-xs text-muted">${esc(f.comment || f.message || f.text || '')}</div>
                  </div>
                  <span class="text-xs text-muted mono">${fmtDate(f.createdAt || f.date)}</span>
                </div>
              `).join('')}
            </div>
          ` : '<div class="text-xs text-muted">No mentor feedback yet.</div>'}
        </div>
      </div>
    `;
  }

  function renderStudentsTab(data) {
    const team = data.team || {};
    const students = Array.isArray(data.students) ? data.students : (Array.isArray(data.members) ? data.members : (Array.isArray(team.members) ? team.members : []));
    const leader = data.leader || team.leader || {};

    return `
      <div class="surface-card mb-2" style="padding:1rem;">
        <h4 class="text-sm mb-2">Team Leader</h4>
        <div class="grid-3">
          <div><div class="text-xs text-muted">NAME</div><div class="text-sm"><strong>${esc(leader.name || team.teamLeaderName || '—')}</strong></div></div>
          <div><div class="text-xs text-muted">ROLL / ID</div><div class="text-sm mono">${esc(leader.rollNo || team.teamLeaderRollNo || team.teamId || '—')}</div></div>
          <div><div class="text-xs text-muted">EMAIL / GITHUB</div><div class="text-sm">${esc(leader.email || team.email || '—')} ${leader.githubUsername ? `· @${esc(leader.githubUsername)}` : ''}</div></div>
        </div>
      </div>

      <div class="surface-card" style="padding:1rem;">
        <h4 class="text-sm mb-2">Team Members (${students.length})</h4>
        ${students.length ? `
          <div class="ti-list">
            ${students.map(m => `
              <div class="ti-list-item">
                <div>
                  <strong>${esc(m.name || m.studentName || 'Member')}</strong>
                  <div class="text-xs text-muted">${esc(m.rollNo || m.regNo || '')} ${m.email ? `· ${esc(m.email)}` : ''}</div>
                </div>
                <div class="flex-center" style="gap:0.4rem;">
                  ${m.githubUsername ? `<span class="badge badge-slate mono">@${esc(m.githubUsername)}</span>` : ''}
                  <span class="badge badge-blue">${esc(m.role || 'Member')}</span>
                </div>
              </div>
            `).join('')}
          </div>
        ` : '<div class="text-xs text-muted">No additional student members listed.</div>'}
      </div>
    `;
  }

  function renderHistoryTab(data) {
    const history = Array.isArray(data.history) ? data.history : (Array.isArray(data.auditLogs) ? data.auditLogs : []);
    return `
      <div class="surface-card" style="padding:1rem;">
        <h4 class="text-sm mb-2">Audit & Activity History (${history.length})</h4>
        ${history.length ? `
          <div class="ti-list" style="max-height:360px;overflow:auto;">
            ${history.map(h => `
              <div class="ti-list-item" style="align-items:flex-start;">
                <div>
                  <div class="text-xs"><strong>${esc(h.action || h.event || 'Event')}</strong> · ${esc(h.actor || h.user || 'System')}</div>
                  <div class="text-xs text-muted">${esc(h.details || h.summary || h.message || '')}</div>
                </div>
                <span class="text-xs text-muted mono">${fmtDate(h.timestamp || h.createdAt)}</span>
              </div>
            `).join('')}
          </div>
        ` : '<div class="text-xs text-muted">No history records found for this team.</div>'}
      </div>
    `;
  }

  function render() {
    const card = document.getElementById('tiModalCard');
    if (!card || !cachedData) return;

    const data = cachedData;
    const team = data.team || data;
    const opPct = team.operationalProgress?.completionPct ?? team.operationalPct ?? 0;
    const facPct = team.completionPct ?? team.facultyCompletionPct ?? 0;

    let bodyHtml = '';
    if (activeTab === 'analytics') bodyHtml = renderAnalyticsTab(data);
    else if (activeTab === 'academic') bodyHtml = renderAcademicTab(data);
    else if (activeTab === 'students') bodyHtml = renderStudentsTab(data);
    else if (activeTab === 'history') bodyHtml = renderHistoryTab(data);

    card.innerHTML = `
      <div class="ti-header">
        <div>
          <div class="flex-center" style="gap:0.5rem;flex-wrap:wrap;">
            <span class="badge badge-amber mono">${esc(team.teamId || currentTeamId)}</span>
            <h2 id="tiModalTitle" style="font-size:1.25rem;margin:0;">${esc(team.gameTitle || team.teamName || 'Team Intelligence Profile')}</h2>
            ${riskBadge(data.riskLevel || team.riskLevel)}
          </div>
          <div class="text-xs text-muted mt-1">
            ${esc(team.department || '—')} · Year ${esc(team.year || '—')} · Sec ${esc(team.section || '—')} · Mentor: <strong>${esc(team.facultyMentor || 'Unassigned')}</strong>
          </div>
        </div>
        <div class="flex-center" style="gap:0.5rem;">
          <span class="badge badge-blue">Op: ${opPct}%</span>
          <span class="badge badge-green">Faculty: ${facPct}%</span>
          <button type="button" class="btn btn-secondary btn-sm" onclick="TeamIntelligenceModule.close()">Close</button>
        </div>
      </div>

      <div class="ti-tabs">
        <button type="button" class="ti-tab-btn ${activeTab === 'analytics' ? 'active' : ''}" onclick="TeamIntelligenceModule.switchTab('analytics')">Analytics</button>
        <button type="button" class="ti-tab-btn ${activeTab === 'academic' ? 'active' : ''}" onclick="TeamIntelligenceModule.switchTab('academic')">Academic Progress</button>
        <button type="button" class="ti-tab-btn ${activeTab === 'students' ? 'active' : ''}" onclick="TeamIntelligenceModule.switchTab('students')">Student Details</button>
        <button type="button" class="ti-tab-btn ${activeTab === 'history' ? 'active' : ''}" onclick="TeamIntelligenceModule.switchTab('history')">History</button>
      </div>

      <div class="ti-body">
        ${bodyHtml}
      </div>
    `;

    if (window.lucide) lucide.createIcons();
  }

  return {
    open,
    close,
    switchTab
  };
})();
