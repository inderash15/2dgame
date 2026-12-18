'use strict';

window.ObserverPortal = (() => {
  let currentTab = 'git-activity';
  let eventSource = null;
  let pollTimer = null;
  const charts = {};

  let gitCache = null;
  let subCache = null;
  let teamsCache = null;

  const getLsKeys = () => (typeof LS_KEYS !== 'undefined' ? LS_KEYS : null);
  function sessKey() {
    return getLsKeys()?.OBSERVER_SESSION || 'gh_observer_sess_v1';
  }

  function getSession() {
    try {
      return JSON.parse(sessionStorage.getItem(sessKey()) || 'null');
    } catch {
      return null;
    }
  }

  function isAuthenticated() {
    const s = getSession();
    return Boolean(s && s.authenticated && s.role === 'observer');
  }

  function syncNav() {
    const ok = isAuthenticated();
    const mainNav = document.getElementById('mainNavLinks');
    const ctaBtn = document.querySelector('.nav-cta-desktop');
    const mobileToggle = document.getElementById('mobileMenuToggle');

    if (ok) {
      if (mainNav) mainNav.style.display = 'none';
      if (ctaBtn) ctaBtn.style.display = 'none';
      if (mobileToggle) mobileToggle.style.display = 'none';
    } else {
      if (mainNav) mainNav.style.display = '';
      if (ctaBtn) ctaBtn.style.display = '';
      if (mobileToggle) mobileToggle.style.display = '';
    }

    const b1 = document.getElementById('navObserverBtn');
    const b2 = document.getElementById('navObserverDashBtn');
    if (b1) b1.style.display = ok ? 'none' : 'inline-flex';
    if (b2) b2.style.display = ok ? 'inline-flex' : 'none';

    const d1 = document.getElementById('drawerObserverBtn');
    const d2 = document.getElementById('drawerObserverDashBtn');
    if (d1) d1.style.display = ok ? 'none' : 'flex';
    if (d2) d2.style.display = ok ? 'flex' : 'none';
  }

  async function handleLogin(e) {
    e.preventDefault();
    const username = document.getElementById('observerUsername').value.trim().toLowerCase();
    const password = document.getElementById('observerPassword').value;
    const apiBase = Utils.getApiBase();
    if (apiBase === null) {
      Utils.toast('Observer portal requires backend connection.', 'error');
      return;
    }
    try {
      const res = await fetch(`${apiBase}/api/observer/login`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        Utils.toast(data.error || 'Invalid Observer credentials.', 'error');
        return;
      }
      if (data.csrfToken && window.ApiClient) ApiClient.setCsrfToken(data.csrfToken);
      sessionStorage.setItem(sessKey(), JSON.stringify({
        authenticated: true,
        role: 'observer',
        username: data.username,
        displayName: data.displayName,
        token: data.token || ''
      }));
      syncNav();
      App.navigate('observer-dashboard');
      Utils.toast('Signed in to Observer Monitoring Portal.', 'success');
    } catch (err) {
      Utils.toast('Backend unreachable: ' + err.message, 'error');
    }
  }

  function stopLiveStream() {
    if (eventSource) {
      eventSource.close();
      eventSource = null;
    }
    if (pollTimer) {
      clearInterval(pollTimer);
      pollTimer = null;
    }
  }

  function setLiveBadge(isLive, label) {
    const el = document.getElementById('obsLiveStatusBadge');
    if (!el) return;
    el.textContent = label;
    el.className = `badge ${isLive ? 'badge-green' : 'badge-amber'}`;
  }

  function startLiveStream() {
    if (eventSource || pollTimer) return;
    const refreshActive = () => {
      if (!isAuthenticated()) return;
      if (currentTab === 'git-activity') loadGitActivity();
      if (currentTab === 'game-submissions') loadSubmissions();
      if (currentTab === 'teams') loadTeams();
    };
    try {
      const url = `${ApiClient.getBaseUrl()}/api/monitoring/events`;
      eventSource = new EventSource(url, { withCredentials: true });
      eventSource.addEventListener('connected', () => setLiveBadge(true, 'Live SSE'));
      ['github_activity', 'submission_updated', 'task_updated', 'milestone_updated', 'progress_updated', 'faculty_progress_updated']
        .forEach(ev => eventSource.addEventListener(ev, () => {
          setLiveBadge(true, 'Live SSE');
          refreshActive();
        }));
      eventSource.onerror = () => {
        if (eventSource) { eventSource.close(); eventSource = null; }
        setLiveBadge(false, 'Auto-Sync (15s)');
        if (!pollTimer) pollTimer = setInterval(refreshActive, 15000);
      };
    } catch {
      setLiveBadge(false, 'Auto-Sync (15s)');
      pollTimer = setInterval(refreshActive, 15000);
    }
  }

  async function logout() {
    stopLiveStream();
    if (Utils.getApiBase() !== null && window.ApiClient) {
      try { await ApiClient.post('/api/auth/logout', {}, { roleHint: 'observer' }); } catch { /* ignore */ }
    }
    sessionStorage.removeItem(sessKey());
    gitCache = null;
    subCache = null;
    teamsCache = null;
    syncNav();
    App.navigate('observer-login');
  }

  function switchTab(tab) {
    currentTab = tab;
    document.querySelectorAll('#section-observer-dashboard .mentor-subnav .btn').forEach(b => b.classList.toggle('active', b.dataset.obsTab === tab));
    document.querySelectorAll('#section-observer-dashboard .hod-tab').forEach(t => t.classList.toggle('active', t.id === `obs-tab-${tab}`));
    if (tab === 'git-activity') loadGitActivity();
    if (tab === 'game-submissions') loadSubmissions();
    if (tab === 'teams') loadTeams();
    if (window.lucide) lucide.createIcons();
  }

  function mkChart(id, cfg) {
    if (!window.Chart) return;
    const canvas = document.getElementById(id);
    if (!canvas) return;
    if (charts[id]) charts[id].destroy();
    charts[id] = new Chart(canvas, cfg);
  }

  async function loadGitActivity() {
    const el = document.getElementById('obsGitActivityContent');
    if (!el) return;
    try {
      const data = await ApiClient.get('/api/observer/git-activity', { roleHint: 'observer' });
      gitCache = data;
      const s = data.summary || {};
      const daily = data.dailyActivity || [];
      const acts = data.recentActivity || [];
      const latestStr = s.latestCommitAt ? new Date(s.latestCommitAt).toLocaleString() : '—';

      el.innerHTML = `
        <div class="grid-4 mb-3">
          <div class="surface-card" style="padding:1rem;"><div class="text-xs text-muted">TOTAL COMMITS</div><div class="stat-value mt-1">${(s.totalCommits || 0).toLocaleString()}</div></div>
          <div class="surface-card" style="padding:1rem;"><div class="text-xs text-muted">CONNECTED REPOSITORIES</div><div class="stat-value mt-1" style="color:var(--accent-emerald);">${s.connectedRepos || 0}</div></div>
          <div class="surface-card" style="padding:1rem;"><div class="text-xs text-muted">ACTIVE REPOSITORIES</div><div class="stat-value mt-1" style="color:var(--accent-blue);">${s.activeReposCount || 0}</div></div>
          <div class="surface-card" style="padding:1rem;"><div class="text-xs text-muted">LATEST COMMIT</div><div class="stat-value mt-1" style="font-size:0.95rem;">${Utils.escapeHtml(latestStr)}</div></div>
        </div>

        <div class="grid-2 mb-3">
          <div class="surface-card chart-box">
            <h3 class="text-sm mb-2">Real-Time Git Activity (Last 14 Days)</h3>
            <div class="chart-canvas-wrap"><canvas id="obsGitChart"></canvas></div>
          </div>
          <div class="surface-card" style="padding:1.15rem;">
            <h3 class="text-sm mb-2">Live Commit &amp; Webhook Feed (${acts.length})</h3>
            <div style="max-height:230px; overflow-y:auto; display:grid; gap:0.45rem;">
              ${acts.map(a => `
                <div class="text-xs" style="padding:0.45rem 0.6rem; border:1px solid var(--border-subtle); border-radius:8px;">
                  <span class="badge badge-purple mono">${Utils.escapeHtml(a.teamId)}</span>
                  ${a.gameId ? `<span class="badge badge-slate mono">${Utils.escapeHtml(a.gameId)}</span>` : ''}
                  <span class="badge badge-blue">${Utils.escapeHtml(a.eventType)}</span>
                  <strong>${Utils.escapeHtml(a.summary)}</strong>
                  <div class="text-muted mt-1">${a.occurredAt ? new Date(a.occurredAt).toLocaleString() : '—'}</div>
                </div>
              `).join('') || '<div class="text-xs text-muted">No Git activity recorded yet.</div>'}
            </div>
          </div>
        </div>

        <div class="surface-card" style="padding:1.2rem;">
          <div class="flex-between mb-2">
            <h3 class="text-sm">Team-Wise Git Activity (${(data.teamWise || []).length} Teams)</h3>
            <input id="obsGitSearch" class="form-control" style="max-width:240px;" placeholder="Filter Team ID or Name..." oninput="ObserverPortal.renderGitRows()" />
          </div>
          <div class="table-wrap" style="max-height:420px; overflow-y:auto;">
            <table>
              <thead><tr><th>Team ID</th><th>Team Name</th><th>Connected Repos</th><th>Commit Count</th><th>Latest Commit</th><th>Activity Status</th></tr></thead>
              <tbody id="obsGitTbody"></tbody>
            </table>
          </div>
        </div>
      `;

      mkChart('obsGitChart', {
        type: 'bar',
        data: {
          labels: daily.length ? daily.map(d => d.date.slice(5)) : ['No Events'],
          datasets: [{ label: 'Events', data: daily.length ? daily.map(d => d.count) : [0], backgroundColor: '#C9A45A', borderRadius: 6 }]
        },
        options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } }, scales: { y: { beginAtZero: true, ticks: { precision: 0 } } } }
      });

      renderGitRows();
    } catch (err) {
      el.innerHTML = `<div class="alert-box alert-danger">${Utils.escapeHtml(err.message)}</div>`;
    }
  }

  function renderGitRows() {
    const tbody = document.getElementById('obsGitTbody');
    if (!tbody || !gitCache) return;
    const q = (document.getElementById('obsGitSearch')?.value || '').trim().toLowerCase();
    const list = (gitCache.teamWise || []).filter(t => !q || t.teamId.toLowerCase().includes(q) || t.teamName.toLowerCase().includes(q));
    tbody.innerHTML = list.map(t => {
      const cls = t.activityStatus === 'Active' ? 'badge-green' : t.activityStatus === 'Idle' ? 'badge-amber' : 'badge-slate';
      return `
        <tr>
          <td class="mono"><strong>${Utils.escapeHtml(t.teamId)}</strong></td>
          <td>${Utils.escapeHtml(t.teamName)}</td>
          <td class="mono">${t.connectedRepos}</td>
          <td class="mono"><strong>${t.commitCount}</strong></td>
          <td class="text-xs text-muted">${t.latestCommitAt ? new Date(t.latestCommitAt).toLocaleString() : '—'}</td>
          <td><span class="badge ${cls}">${Utils.escapeHtml(t.activityStatus)}</span></td>
        </tr>
      `;
    }).join('') || '<tr><td colspan="6" class="text-muted">No matching teams.</td></tr>';
  }

  async function loadSubmissions() {
    const el = document.getElementById('obsSubmissionsContent');
    if (!el) return;
    try {
      const data = await ApiClient.get('/api/observer/submissions', { roleHint: 'observer' });
      subCache = data;
      const s = data.summary || {};

      el.innerHTML = `
        <div class="grid-4 mb-3">
          <div class="surface-card" style="padding:1rem;"><div class="text-xs text-muted">TOTAL TEAMS</div><div class="stat-value mt-1">${s.totalTeams || 0}</div></div>
          <div class="surface-card" style="padding:1rem;"><div class="text-xs text-muted">SUBMITTED</div><div class="stat-value mt-1" style="color:var(--accent-emerald);">${s.submittedCount || 0}</div></div>
          <div class="surface-card" style="padding:1rem;"><div class="text-xs text-muted">PENDING</div><div class="stat-value mt-1" style="color:var(--accent-amber);">${s.pendingCount || 0}</div></div>
          <div class="surface-card" style="padding:1rem;"><div class="text-xs text-muted">SUBMISSION PROGRESS</div><div class="stat-value mt-1" style="color:var(--accent-blue);">${s.progressPct || 0}%</div></div>
        </div>

        <div class="surface-card mb-3" style="padding:1.2rem;">
          <div class="flex-between mb-1">
            <strong class="text-sm">Overall Submission Progress</strong>
            <span class="mono text-sm"><strong>${s.submittedCount || 0} / ${s.totalTeams || 0} (${s.progressPct || 0}%)</strong></span>
          </div>
          <div style="height:10px; background:var(--bg-elevated); border-radius:999px; overflow:hidden;">
            <div style="height:100%; width:${s.progressPct || 0}%; background:var(--accent-emerald); transition:width 0.3s ease;"></div>
          </div>
        </div>

        <div class="grid-2 mb-3">
          <div class="surface-card chart-box">
            <h3 class="text-sm mb-2">Submitted vs Pending</h3>
            <div class="chart-canvas-wrap"><canvas id="obsSubChart"></canvas></div>
          </div>
          <div class="surface-card" style="padding:1.2rem;">
            <div class="flex-between mb-2">
              <h3 class="text-sm">Team-Wise Submission Status</h3>
              <div class="flex-center">
                <input id="obsSubSearch" class="form-control" style="max-width:170px;" placeholder="Filter Team..." oninput="ObserverPortal.renderSubmissionRows()" />
                <select id="obsSubFilter" class="form-control" style="max-width:140px;" onchange="ObserverPortal.renderSubmissionRows()">
                  <option value="">All</option>
                  <option value="Submitted">Submitted</option>
                  <option value="Approved">Approved</option>
                  <option value="Under Review">Under Review</option>
                  <option value="Pending">Pending</option>
                </select>
              </div>
            </div>
            <div class="table-wrap" style="max-height:360px; overflow-y:auto;">
              <table>
                <thead><tr><th>Team ID</th><th>Team Name</th><th>Status</th><th>Submitted At</th></tr></thead>
                <tbody id="obsSubTbody"></tbody>
              </table>
            </div>
          </div>
        </div>
      `;

      mkChart('obsSubChart', {
        type: 'doughnut',
        data: {
          labels: ['Submitted', 'Pending'],
          datasets: [{ data: [(s.submittedCount || 0), (s.pendingCount || 0)], backgroundColor: ['#059669', '#E4E4E7'], borderWidth: 0 }]
        },
        options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { position: 'bottom' } } }
      });

      renderSubmissionRows();
    } catch (err) {
      el.innerHTML = `<div class="alert-box alert-danger">${Utils.escapeHtml(err.message)}</div>`;
    }
  }

  function renderSubmissionRows() {
    const tbody = document.getElementById('obsSubTbody');
    if (!tbody || !subCache) return;
    const q = (document.getElementById('obsSubSearch')?.value || '').trim().toLowerCase();
    const sf = document.getElementById('obsSubFilter')?.value || '';
    const list = (subCache.teamWise || []).filter(t => {
      if (q && !t.teamId.toLowerCase().includes(q) && !t.teamName.toLowerCase().includes(q)) return false;
      if (sf && t.status !== sf) return false;
      return true;
    });
    tbody.innerHTML = list.map(t => {
      const cls = t.status === 'Approved' ? 'badge-green' : (t.status === 'Submitted' || t.status === 'Under Review') ? 'badge-blue' : 'badge-amber';
      return `
        <tr>
          <td class="mono"><strong>${Utils.escapeHtml(t.teamId)}</strong></td>
          <td>${Utils.escapeHtml(t.teamName)}</td>
          <td><span class="badge ${cls}">${Utils.escapeHtml(t.status)}</span></td>
          <td class="text-xs text-muted">${t.submittedAt ? new Date(t.submittedAt).toLocaleString() : '—'}</td>
        </tr>
      `;
    }).join('') || '<tr><td colspan="4" class="text-muted">No matching teams.</td></tr>';
  }

  async function loadTeams() {
    const el = document.getElementById('obsTeamsContent');
    if (!el) return;
    try {
      const data = await ApiClient.get('/api/observer/teams', { roleHint: 'observer' });
      teamsCache = data;
      const s = data.summary || {};

      el.innerHTML = `
        <div class="grid-3 mb-3">
          <div class="surface-card" style="padding:1rem;"><div class="text-xs text-muted">REGISTERED TEAMS</div><div class="stat-value mt-1">${s.totalTeams || 0}</div></div>
          <div class="surface-card" style="padding:1rem;"><div class="text-xs text-muted">ACTIVE TEAMS</div><div class="stat-value mt-1" style="color:var(--accent-emerald);">${s.activeTeams || 0}</div></div>
          <div class="surface-card" style="padding:1rem;"><div class="text-xs text-muted">INACTIVE TEAMS</div><div class="stat-value mt-1" style="color:var(--accent-amber);">${s.inactiveTeams || 0}</div></div>
        </div>

        <div class="grid-2 mb-3">
          <div class="surface-card chart-box">
            <h3 class="text-sm mb-2">Active vs Inactive Teams</h3>
            <div class="chart-canvas-wrap"><canvas id="obsTeamsChart"></canvas></div>
          </div>
          <div class="surface-card" style="padding:1.2rem;">
            <div class="flex-between mb-2">
              <h3 class="text-sm">Registered Teams (${(data.teams || []).length})</h3>
              <div class="flex-center">
                <input id="obsTeamsSearch" class="form-control" style="max-width:170px;" placeholder="Filter Team..." oninput="ObserverPortal.renderTeamRows()" />
                <select id="obsTeamsFilter" class="form-control" style="max-width:130px;" onchange="ObserverPortal.renderTeamRows()">
                  <option value="">All</option>
                  <option value="Active">Active</option>
                  <option value="Inactive">Inactive</option>
                </select>
              </div>
            </div>
            <div class="table-wrap" style="max-height:360px; overflow-y:auto;">
              <table>
                <thead><tr><th>Team ID</th><th>Team Name</th><th>Status</th><th>Participation</th></tr></thead>
                <tbody id="obsTeamsTbody"></tbody>
              </table>
            </div>
          </div>
        </div>
      `;

      mkChart('obsTeamsChart', {
        type: 'doughnut',
        data: {
          labels: ['Active', 'Inactive'],
          datasets: [{ data: [(s.activeTeams || 0), (s.inactiveTeams || 0)], backgroundColor: ['#059669', '#E4E4E7'], borderWidth: 0 }]
        },
        options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { position: 'bottom' } } }
      });

      renderTeamRows();
    } catch (err) {
      el.innerHTML = `<div class="alert-box alert-danger">${Utils.escapeHtml(err.message)}</div>`;
    }
  }

  function renderTeamRows() {
    const tbody = document.getElementById('obsTeamsTbody');
    if (!tbody || !teamsCache) return;
    const q = (document.getElementById('obsTeamsSearch')?.value || '').trim().toLowerCase();
    const sf = document.getElementById('obsTeamsFilter')?.value || '';
    const list = (teamsCache.teams || []).filter(t => {
      if (q && !t.teamId.toLowerCase().includes(q) && !t.teamName.toLowerCase().includes(q)) return false;
      if (sf && t.status !== sf) return false;
      return true;
    });
    tbody.innerHTML = list.map(t => `
      <tr>
        <td class="mono"><strong>${Utils.escapeHtml(t.teamId)}</strong></td>
        <td>${Utils.escapeHtml(t.teamName)}</td>
        <td><span class="badge ${t.status === 'Active' ? 'badge-green' : 'badge-slate'}">${Utils.escapeHtml(t.status)}</span></td>
        <td><span class="badge badge-blue">${Utils.escapeHtml(t.participationStatus)}</span></td>
      </tr>
    `).join('') || '<tr><td colspan="4" class="text-muted">No matching teams.</td></tr>';
  }

  function renderDashboard() {
    if (!isAuthenticated()) return;
    syncNav();
    startLiveStream();
    switchTab(currentTab || 'git-activity');
  }

  return {
    getSession,
    isAuthenticated,
    syncNav,
    handleLogin,
    logout,
    switchTab,
    renderDashboard,
    renderGitRows,
    renderSubmissionRows,
    renderTeamRows
  };
})();
