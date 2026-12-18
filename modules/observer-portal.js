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

  function fmtIst(val) {
    if (!val) return '—';
    const d = new Date(val);
    if (Number.isNaN(d.getTime())) return '—';
    return d.toLocaleString('en-IN', {
      timeZone: 'Asia/Kolkata',
      year: 'numeric',
      month: 'short',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: true
    }) + ' IST';
  }

  function fmtIstTimeOnly(val) {
    if (!val) return '—';
    const d = new Date(val);
    if (Number.isNaN(d.getTime())) return '—';
    return d.toLocaleTimeString('en-IN', {
      timeZone: 'Asia/Kolkata',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: true
    });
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
        institution: data.institution || 'SoISDS',
        department: data.department || '',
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

  // ==========================================================================
  // 1. GITHUB ACTIVITY MONITORING
  // ==========================================================================
  async function loadGitActivity() {
    const el = document.getElementById('obsGitActivityContent');
    if (!el) return;
    try {
      const data = await ApiClient.get('/api/observer/git-activity', { roleHint: 'observer' });
      gitCache = data;
      const s = data.summary || {};
      const hourly = data.hourlyDistribution || [];
      const teamComp = data.teamComparison || [];
      const repoAct = data.repoActivity || [];
      const timeline = data.recentTimeline || [];
      const unmatched = data.unmatchedContributions || [];

      el.innerHTML = `
        <div class="flex-between mb-2">
          <div class="text-xs text-muted">Last Synced: <strong>${fmtIst(s.lastSyncedAt)}</strong> · Last Activity: <strong>${fmtIst(s.lastActivityAt)}</strong></div>
        </div>
        <div class="grid-4 mb-3">
          <div class="surface-card" style="padding:1rem;"><div class="text-xs text-muted">TOTAL STUDENTS</div><div class="stat-value mt-1">${s.totalStudents || 0}</div></div>
          <div class="surface-card" style="padding:1rem;"><div class="text-xs text-muted">GITHUB ACCOUNTS</div><div class="stat-value mt-1" style="color:var(--accent-blue);">${s.totalGitHubConnected || 0}</div></div>
          <div class="surface-card" style="padding:1rem;"><div class="text-xs text-muted">REPOS CONNECTED / SUBMITTED</div><div class="stat-value mt-1">${s.totalReposConnected || 0} / ${s.totalReposSubmitted || 0}</div></div>
          <div class="surface-card" style="padding:1rem;"><div class="text-xs text-muted">TOTAL COMMITS</div><div class="stat-value mt-1" style="color:var(--accent-emerald);">${(s.totalCommits || 0).toLocaleString()}</div></div>
          <div class="surface-card" style="padding:1rem;"><div class="text-xs text-muted">ACTIVE STUDENTS</div><div class="stat-value mt-1" style="color:var(--accent-emerald);">${s.activeStudents || 0}</div></div>
          <div class="surface-card" style="padding:1rem;"><div class="text-xs text-muted">INACTIVE STUDENTS</div><div class="stat-value mt-1">${s.inactiveStudents || 0}</div></div>
          <div class="surface-card" style="padding:1rem;"><div class="text-xs text-muted">ZERO COMMIT STUDENTS</div><div class="stat-value mt-1" style="color:var(--accent-rose);">${s.zeroCommitStudents || 0}</div></div>
          <div class="surface-card" style="padding:1rem;"><div class="text-xs text-muted">UNMATCHED COMMITS</div><div class="stat-value mt-1" style="color:var(--accent-amber);">${unmatched.length}</div></div>
        </div>

        <div class="charts-grid mb-3">
          <div class="surface-card chart-box">
            <h3 class="text-sm mb-2">Hour-Wise Commit Graph (IST)</h3>
            <div class="chart-canvas-wrap"><canvas id="obsHourlyChart"></canvas></div>
          </div>
          <div class="surface-card chart-box">
            <h3 class="text-sm mb-2">Team-Wise Commit Comparison (Top 12)</h3>
            <div class="chart-canvas-wrap"><canvas id="obsTeamCompChart"></canvas></div>
          </div>
          <div class="surface-card chart-box">
            <h3 class="text-sm mb-2">Repository-Wise Activity (Top 12)</h3>
            <div class="chart-canvas-wrap"><canvas id="obsRepoActChart"></canvas></div>
          </div>
        </div>

        <div class="surface-card mb-3" style="padding:1.15rem;">
          <h3 class="text-sm mb-2">Live Chronological Commit Timeline (IST)</h3>
          <div style="max-height:240px; overflow-y:auto; display:grid; gap:0.4rem;">
            ${timeline.map(c => `
              <div class="text-xs" style="padding:0.45rem 0.65rem; border:1px solid var(--border-subtle); border-radius:8px; display:flex; align-items:center; justify-content:space-between; gap:0.5rem; flex-wrap:wrap;">
                <div>
                  <span class="mono text-muted">${fmtIstTimeOnly(c.committedAt)}</span>
                  <span class="badge badge-purple mono">${Utils.escapeHtml(c.teamId)}</span>
                  <strong>${Utils.escapeHtml(c.studentName)}</strong>
                  ${c.gameId ? `<span class="badge badge-slate mono">${Utils.escapeHtml(c.gameId)}</span>` : ''}
                  <span>${Utils.escapeHtml(c.message)}</span>
                </div>
                <div class="flex-center">
                  <span class="mono text-muted">${Utils.escapeHtml(c.sha.slice(0, 7))}</span>
                  ${c.url ? `<a href="${Utils.escapeHtml(c.url)}" target="_blank" rel="noopener noreferrer" class="badge badge-blue">GitHub ↗</a>` : ''}
                </div>
              </div>
            `).join('') || '<div class="text-xs text-muted">No commits recorded yet.</div>'}
          </div>
        </div>

        <div class="surface-card" style="padding:1.2rem;">
          <div class="flex-between mb-2" style="flex-wrap:wrap; gap:0.5rem;">
            <h3 class="text-sm">Student-Wise GitHub Activity (${(data.students || []).length})</h3>
            <div class="flex-center" style="flex-wrap:wrap; gap:0.4rem;">
              <input id="obsGitSearch" class="form-control" style="max-width:210px;" placeholder="Name, Reg No, Team, Repo..." oninput="ObserverPortal.renderGitRows()" />
              <select id="obsGitDept" class="form-control" style="max-width:140px;" onchange="ObserverPortal.renderGitRows()">
                <option value="">All Depts</option>
                ${(data.departments || []).map(d => `<option value="${Utils.escapeHtml(d)}">${Utils.escapeHtml(d)}</option>`).join('')}
              </select>
              <select id="obsGitStatus" class="form-control" style="max-width:155px;" onchange="ObserverPortal.renderGitRows()">
                <option value="">All Statuses</option>
                <option value="Active">Active</option>
                <option value="Idle (0 Commits)">Idle (0 Commits)</option>
                <option value="Inactive">Inactive</option>
                <option value="zero">Zero Commits Only</option>
              </select>
              <select id="obsGitSort" class="form-control" style="max-width:170px;" onchange="ObserverPortal.renderGitRows()">
                <option value="commits_desc">Highest Commits</option>
                <option value="commits_asc">Lowest Commits</option>
                <option value="latest">Latest Activity</option>
                <option value="earliest">Earliest Activity</option>
              </select>
            </div>
          </div>
          <div class="table-wrap" style="max-height:460px; overflow-y:auto;">
            <table>
              <thead><tr><th>Student &amp; Reg No</th><th>Team &amp; Dept</th><th>GitHub</th><th>Repository</th><th>Submitted</th><th>Commits</th><th>First / Latest Commit (IST)</th><th>Branch</th><th>Status</th><th>Details</th></tr></thead>
              <tbody id="obsGitTbody"></tbody>
            </table>
          </div>
        </div>
      `;

      mkChart('obsHourlyChart', {
        type: 'bar',
        data: { labels: hourly.map(h => h.hour), datasets: [{ label: 'Commits', data: hourly.map(h => h.count), backgroundColor: '#2563eb', borderRadius: 4 }] },
        options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } }, scales: { y: { beginAtZero: true, ticks: { precision: 0 } } } }
      });

      mkChart('obsTeamCompChart', {
        type: 'bar',
        data: { labels: teamComp.map(t => t.teamId), datasets: [{ label: 'Commits', data: teamComp.map(t => t.commits), backgroundColor: '#059669', borderRadius: 6 }] },
        options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } }, scales: { y: { beginAtZero: true, ticks: { precision: 0 } } } }
      });

      mkChart('obsRepoActChart', {
        type: 'bar',
        data: { labels: repoAct.map(r => r.gameId || r.repo), datasets: [{ label: 'Commits', data: repoAct.map(r => r.commits), backgroundColor: '#C9A45A', borderRadius: 6 }] },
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
    const dept = document.getElementById('obsGitDept')?.value || '';
    const st = document.getElementById('obsGitStatus')?.value || '';
    const sort = document.getElementById('obsGitSort')?.value || 'commits_desc';

    let list = (gitCache.students || []).filter(s => {
      if (dept && s.department !== dept) return false;
      if (st === 'zero' && s.totalCommits > 0) return false;
      if (st && st !== 'zero' && s.activityStatus !== st) return false;
      if (q) {
        const hay = `${s.studentName} ${s.registerNumber} ${s.teamId} ${s.department} ${s.githubUsername} ${s.repositoryName}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    if (sort === 'commits_asc') list.sort((a, b) => a.totalCommits - b.totalCommits || a.teamId.localeCompare(b.teamId));
    else if (sort === 'latest') list.sort((a, b) => (new Date(b.latestCommitAt || 0) - new Date(a.latestCommitAt || 0)));
    else if (sort === 'earliest') list.sort((a, b) => (new Date(a.firstCommitAt || 8640000000000000) - new Date(b.firstCommitAt || 8640000000000000)));
    else list.sort((a, b) => b.totalCommits - a.totalCommits || a.teamId.localeCompare(b.teamId));

    tbody.innerHTML = list.map(s => {
      const cls = s.activityStatus === 'Active' ? 'badge-green' : s.activityStatus === 'Idle (0 Commits)' ? 'badge-amber' : 'badge-slate';
      return `
        <tr>
          <td><strong>${Utils.escapeHtml(s.studentName)}</strong><div class="mono text-xs text-muted">${Utils.escapeHtml(s.registerNumber)}</div></td>
          <td><span class="badge badge-purple mono">${Utils.escapeHtml(s.teamId)}</span><div class="text-xs text-muted">${Utils.escapeHtml(s.department)}</div></td>
          <td class="mono text-xs">${Utils.escapeHtml(s.githubUsername)}</td>
          <td class="text-xs">${s.repositoryUrl ? `<a href="${Utils.escapeHtml(s.repositoryUrl)}" target="_blank" rel="noopener noreferrer">${Utils.escapeHtml(s.repositoryName)}</a>` : Utils.escapeHtml(s.repositoryName)}</td>
          <td class="mono">${s.reposSubmitted}</td>
          <td class="mono"><strong>${s.totalCommits}</strong></td>
          <td class="text-xs text-muted">First: ${fmtIst(s.firstCommitAt)}<br/>Latest: ${fmtIst(s.latestCommitAt)}</td>
          <td class="mono text-xs">${Utils.escapeHtml(s.branch)}</td>
          <td><span class="badge ${cls}">${Utils.escapeHtml(s.activityStatus)}</span></td>
          <td><button type="button" class="btn btn-secondary btn-sm" onclick="ObserverPortal.openStudentDetail('${Utils.escapeHtml(s.teamId)}')">View</button></td>
        </tr>
      `;
    }).join('') || '<tr><td colspan="10" class="text-muted">No matching students.</td></tr>';
  }

  async function openStudentDetail(teamId) {
    try {
      const data = await ApiClient.get(`/api/observer/students/${encodeURIComponent(teamId)}`, { roleHint: 'observer' });
      const st = data.student || {};
      const tm = data.team || {};
      const tot = data.totals || {};
      const commits = data.commits || [];
      const repos = data.repositories || [];
      ModalUI.openCustom(`Student Monitoring — ${st.studentName} (${tm.teamId})`, `
        <div class="grid-4 mb-2" style="padding:0.8rem; background:var(--bg-elevated); border-radius:10px;">
          <div><div class="text-xs text-muted">REGISTER NO</div><strong class="mono">${Utils.escapeHtml(st.registerNumber)}</strong></div>
          <div><div class="text-xs text-muted">DEPARTMENT</div><strong>${Utils.escapeHtml(st.department)}</strong></div>
          <div><div class="text-xs text-muted">GITHUB</div><strong class="mono">${Utils.escapeHtml(data.githubProfile?.username || '—')}</strong></div>
          <div><div class="text-xs text-muted">TOTAL COMMITS</div><strong>${tot.totalCommits || 0}</strong></div>
        </div>
        <div class="grid-3 mb-2">
          <div class="surface-card" style="padding:0.75rem;"><div class="text-xs text-muted">LINES ADDED</div><strong style="color:var(--accent-emerald);">+${tot.linesAdded || 0}</strong></div>
          <div class="surface-card" style="padding:0.75rem;"><div class="text-xs text-muted">LINES DELETED</div><strong style="color:var(--accent-rose);">-${tot.linesDeleted || 0}</strong></div>
          <div class="surface-card" style="padding:0.75rem;"><div class="text-xs text-muted">FILES MODIFIED</div><strong>${tot.filesModifiedCount || 0}</strong></div>
        </div>
        <h4 class="text-sm mb-1">Event-Linked Repositories (${repos.length})</h4>
        <div class="mb-2" style="display:grid; gap:0.4rem;">
          ${repos.map(r => `<div class="flex-between text-xs" style="padding:0.45rem 0.65rem; border:1px solid var(--border-subtle); border-radius:8px;"><span><strong class="mono">${Utils.escapeHtml(r.gameId)}</strong> ${Utils.escapeHtml(r.fullName)} (${Utils.escapeHtml(r.defaultBranch)})</span><span class="badge badge-blue mono">${r.commitCount || 0} commits</span></div>`).join('') || '<div class="text-xs text-muted">No repositories connected.</div>'}
        </div>
        <h4 class="text-sm mb-1">Complete Commit History (${commits.length})</h4>
        <div class="table-wrap" style="max-height:280px; overflow-y:auto;">
          <table>
            <thead><tr><th>SHA</th><th>Message</th><th>Repo &amp; Branch</th><th>Committed (IST)</th><th>Changes</th></tr></thead>
            <tbody>
              ${commits.map(c => `
                <tr>
                  <td class="mono text-xs">${c.url ? `<a href="${Utils.escapeHtml(c.url)}" target="_blank" rel="noopener noreferrer">${Utils.escapeHtml(c.sha.slice(0, 7))}</a>` : Utils.escapeHtml(c.sha.slice(0, 7))}</td>
                  <td class="text-xs"><strong>${Utils.escapeHtml(c.message)}</strong>${c.description ? `<div class="text-muted">${Utils.escapeHtml(c.description)}</div>` : ''}</td>
                  <td class="text-xs mono">${Utils.escapeHtml(c.repoFullName)} (${Utils.escapeHtml(c.branch || 'main')})</td>
                  <td class="text-xs text-muted">${fmtIst(c.committedAt)}</td>
                  <td class="text-xs mono">+${c.linesAdded || 0} / -${c.linesDeleted || 0}</td>
                </tr>
              `).join('') || '<tr><td colspan="5" class="text-muted">No commits recorded.</td></tr>'}
            </tbody>
          </table>
        </div>
      `);
    } catch (err) {
      Utils.toast(err.message, 'error');
    }
  }

  // ==========================================================================
  // 2. REPOSITORY & GAME SUBMISSIONS
  // ==========================================================================
  async function loadSubmissions() {
    const el = document.getElementById('obsSubmissionsContent');
    if (!el) return;
    try {
      const data = await ApiClient.get('/api/observer/submissions', { roleHint: 'observer' });
      subCache = data;
      const s = data.summary || {};

      el.innerHTML = `
        <div class="grid-3 mb-3" style="grid-template-columns:repeat(auto-fit,minmax(175px,1fr));">
          <div class="surface-card" style="padding:1rem;"><div class="text-xs text-muted">GAMES SUBMITTED</div><div class="stat-value mt-1" style="color:var(--accent-emerald);">${s.totalGamesSubmitted || 0}</div></div>
          <div class="surface-card" style="padding:1rem;"><div class="text-xs text-muted">REPOS SUBMITTED</div><div class="stat-value mt-1">${s.totalReposSubmitted || 0}</div></div>
          <div class="surface-card" style="padding:1rem;"><div class="text-xs text-muted">REPOS CONNECTED</div><div class="stat-value mt-1" style="color:var(--accent-blue);">${s.totalReposConnected || 0}</div></div>
          <div class="surface-card" style="padding:1rem;"><div class="text-xs text-muted">PENDING SUBMISSIONS</div><div class="stat-value mt-1" style="color:var(--accent-amber);">${s.totalPendingSubmissions || 0}</div></div>
          <div class="surface-card" style="padding:1rem;"><div class="text-xs text-muted">SUBMISSION %</div><div class="stat-value mt-1">${s.overallSubmissionPct || 0}%</div></div>
          <div class="surface-card" style="padding:1rem;"><div class="text-xs text-muted">LATEST SUBMISSION</div><div class="stat-value mt-1" style="font-size:0.9rem;">${fmtIst(s.latestSubmissionAt)}</div></div>
        </div>

        <div class="surface-card mb-3" style="padding:1.2rem;">
          <div class="flex-between mb-1">
            <strong class="text-sm">Overall Submission Progress</strong>
            <span class="mono text-sm"><strong>${s.totalGamesSubmitted || 0} / ${(s.totalGamesSubmitted || 0) + (s.totalPendingSubmissions || 0)} (${s.overallSubmissionPct || 0}%)</strong></span>
          </div>
          <div style="height:10px; background:var(--bg-elevated); border-radius:999px; overflow:hidden;">
            <div style="height:100%; width:${s.overallSubmissionPct || 0}%; background:var(--accent-emerald);"></div>
          </div>
        </div>

        <div class="surface-card" style="padding:1.2rem;">
          <div class="flex-between mb-2" style="flex-wrap:wrap; gap:0.5rem;">
            <h3 class="text-sm">Submission Details (${(data.submissions || []).length})</h3>
            <div class="flex-center">
              <input id="obsSubSearch" class="form-control" style="max-width:200px;" placeholder="Team, Student, Game..." oninput="ObserverPortal.renderSubmissionRows()" />
              <select id="obsSubFilter" class="form-control" style="max-width:150px;" onchange="ObserverPortal.renderSubmissionRows()">
                <option value="">All Statuses</option>
                <option value="Submitted">Submitted</option>
                <option value="Approved">Approved</option>
                <option value="Under Review">Under Review</option>
                <option value="Pending">Pending</option>
              </select>
            </div>
          </div>
          <div class="table-wrap" style="max-height:460px; overflow-y:auto;">
            <table>
              <thead><tr><th>Team &amp; Student</th><th>Game</th><th>Repository</th><th>Commits / Contrib</th><th>Submitted (IST)</th><th>Status</th><th>Inspect</th></tr></thead>
              <tbody id="obsSubTbody"></tbody>
            </table>
          </div>
        </div>
      `;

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
    const list = (subCache.submissions || []).filter(t => {
      if (q && !`${t.teamId} ${t.studentName} ${t.gameId} ${t.gameTitle} ${t.repoName}`.toLowerCase().includes(q)) return false;
      if (sf && t.submissionStatus !== sf) return false;
      return true;
    });
    tbody.innerHTML = list.map(t => {
      const cls = t.submissionStatus === 'Approved' ? 'badge-green' : (t.submissionStatus === 'Submitted' || t.submissionStatus === 'Under Review') ? 'badge-blue' : 'badge-amber';
      return `
        <tr>
          <td><span class="badge badge-purple mono">${Utils.escapeHtml(t.teamId)}</span> <strong>${Utils.escapeHtml(t.studentName)}</strong></td>
          <td class="text-xs"><strong class="mono">${Utils.escapeHtml(t.gameId)}</strong><div class="text-muted">${Utils.escapeHtml(t.gameTitle)}</div></td>
          <td class="text-xs">${t.repoUrl ? `<a href="${Utils.escapeHtml(t.repoUrl)}" target="_blank" rel="noopener noreferrer">${Utils.escapeHtml(t.repoName)}</a>` : Utils.escapeHtml(t.repoName)}<div class="text-muted">${Utils.escapeHtml(t.repoAccessibility)}</div></td>
          <td class="mono text-xs">${t.totalCommits} / ${t.totalContributors}</td>
          <td class="text-xs text-muted">${fmtIst(t.repoSubmittedAt)}</td>
          <td><span class="badge ${cls}">${Utils.escapeHtml(t.submissionStatus)}</span></td>
          <td>${t.repositoryId ? `<button type="button" class="btn btn-secondary btn-sm" onclick="ObserverPortal.openRepoDetail(${t.repositoryId})">Activity</button>` : '—'}</td>
        </tr>
      `;
    }).join('') || '<tr><td colspan="7" class="text-muted">No matching submissions.</td></tr>';
  }

  async function openRepoDetail(repoId) {
    try {
      const data = await ApiClient.get(`/api/observer/repositories/${repoId}`, { roleHint: 'observer' });
      const repo = data.repository || {};
      const contribs = data.contributors || [];
      const commits = data.commits || [];
      ModalUI.openCustom(`Repository Activity — ${repo.fullName}`, `
        <div class="mb-2 text-xs text-muted">Team: <strong>${Utils.escapeHtml(data.team?.teamId)}</strong> · Game: <strong>${Utils.escapeHtml(repo.gameId)}</strong> · Branch: <strong>${Utils.escapeHtml(repo.defaultBranch)}</strong></div>
        <h4 class="text-sm mb-1">Contributor-Wise Commits</h4>
        <div class="flex-center mb-2" style="flex-wrap:wrap; gap:0.4rem;">
          ${contribs.map(c => `<span class="badge badge-blue mono">${Utils.escapeHtml(c.author)}: ${c.commits}</span>`).join('') || '<span class="text-xs text-muted">No contributors recorded.</span>'}
        </div>
        <h4 class="text-sm mb-1">Commit History (${commits.length})</h4>
        <div class="table-wrap" style="max-height:300px; overflow-y:auto;">
          <table>
            <thead><tr><th>SHA</th><th>Author</th><th>Message</th><th>Committed (IST)</th></tr></thead>
            <tbody>
              ${commits.map(c => `<tr><td class="mono text-xs">${Utils.escapeHtml(c.sha.slice(0, 7))}</td><td class="mono text-xs">${Utils.escapeHtml(c.authorLogin || c.authorName)}</td><td class="text-xs">${Utils.escapeHtml(c.message)}</td><td class="text-xs text-muted">${fmtIst(c.committedAt)}</td></tr>`).join('') || '<tr><td colspan="4" class="text-muted">No commits.</td></tr>'}
            </tbody>
          </table>
        </div>
      `);
    } catch (err) {
      Utils.toast(err.message, 'error');
    }
  }

  // ==========================================================================
  // 3. TEAMS & STUDENT MONITORING
  // ==========================================================================
  async function loadTeams() {
    const el = document.getElementById('obsTeamsContent');
    if (!el) return;
    try {
      const data = await ApiClient.get('/api/observer/teams', { roleHint: 'observer' });
      teamsCache = data;
      const s = data.summary || {};
      const hier = data.hierarchy || { institution: 'SoISDS', departments: [] };

      el.innerHTML = `
        <div class="grid-4 mb-3">
          <div class="surface-card" style="padding:1rem;"><div class="text-xs text-muted">REGISTERED TEAMS</div><div class="stat-value mt-1">${s.totalTeams || 0}</div></div>
          <div class="surface-card" style="padding:1rem;"><div class="text-xs text-muted">REGISTERED STUDENTS</div><div class="stat-value mt-1">${s.totalStudents || 0}</div></div>
          <div class="surface-card" style="padding:1rem;"><div class="text-xs text-muted">ACTIVE / INACTIVE</div><div class="stat-value mt-1"><span style="color:var(--accent-emerald);">${s.activeTeams || 0}</span> / <span style="color:var(--accent-amber);">${s.inactiveTeams || 0}</span></div></div>
          <div class="surface-card" style="padding:1rem;"><div class="text-xs text-muted">GITHUB CONNECTED</div><div class="stat-value mt-1" style="color:var(--accent-blue);">${s.teamsWithGitHub || 0}</div></div>
          <div class="surface-card" style="padding:1rem;"><div class="text-xs text-muted">ZERO COMMIT TEAMS</div><div class="stat-value mt-1" style="color:var(--accent-rose);">${s.teamsZeroCommits || 0}</div></div>
          <div class="surface-card" style="padding:1rem;"><div class="text-xs text-muted">SUBMITTED / PENDING</div><div class="stat-value mt-1">${s.teamsCompletedSubmission || 0} / ${s.teamsPendingSubmission || 0}</div></div>
        </div>

        <div class="surface-card mb-3" style="padding:1.2rem;">
          <h3 class="text-sm mb-2">Expandable Hierarchy: ${Utils.escapeHtml(hier.institution)} → Department → Team → Repository</h3>
          <div style="display:grid; gap:0.5rem;">
            ${(hier.departments || []).map(d => `
              <details style="border:1px solid var(--border-subtle); border-radius:10px; padding:0.55rem 0.85rem;">
                <summary style="cursor:pointer; font-weight:600;">${Utils.escapeHtml(d.department)} (${d.teams.length} Teams)</summary>
                <div class="mt-2" style="display:grid; gap:0.35rem; padding-left:0.75rem;">
                  ${d.teams.slice(0, 60).map(t => `
                    <details style="border-left:2px solid var(--border-subtle); padding-left:0.65rem;">
                      <summary class="text-xs" style="cursor:pointer;"><strong class="mono">${Utils.escapeHtml(t.teamId)}</strong> — ${Utils.escapeHtml(t.studentName)} (${t.repositories.length} repos)</summary>
                      <div class="text-xs text-muted mt-1" style="padding-left:0.6rem;">
                        ${t.repositories.map(r => `<div>• <strong class="mono">${Utils.escapeHtml(r.gameId)}</strong> ${Utils.escapeHtml(r.fullName)} [${Utils.escapeHtml(r.branch)}] — ${r.commitCount} commits</div>`).join('') || '<div>No repositories connected</div>'}
                      </div>
                    </details>
                  `).join('')}
                </div>
              </details>
            `).join('')}
          </div>
        </div>

        <div class="surface-card" style="padding:1.2rem;">
          <div class="flex-between mb-2" style="flex-wrap:wrap; gap:0.5rem;">
            <h3 class="text-sm">Registered Teams (${(data.teams || []).length})</h3>
            <div class="flex-center">
              <input id="obsTeamsSearch" class="form-control" style="max-width:190px;" placeholder="Filter Team..." oninput="ObserverPortal.renderTeamRows()" />
              <select id="obsTeamsFilter" class="form-control" style="max-width:130px;" onchange="ObserverPortal.renderTeamRows()">
                <option value="">All</option>
                <option value="Active">Active</option>
                <option value="Inactive">Inactive</option>
              </select>
            </div>
          </div>
          <div class="table-wrap" style="max-height:420px; overflow-y:auto;">
            <table>
              <thead><tr><th>Team ID</th><th>Team Name</th><th>Dept</th><th>Commits</th><th>Repos</th><th>Status</th><th>Participation</th><th>View</th></tr></thead>
              <tbody id="obsTeamsTbody"></tbody>
            </table>
          </div>
        </div>
      `;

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
      if (q && !`${t.teamId} ${t.teamName} ${t.department}`.toLowerCase().includes(q)) return false;
      if (sf && t.status !== sf) return false;
      return true;
    });
    tbody.innerHTML = list.map(t => `
      <tr>
        <td class="mono"><strong>${Utils.escapeHtml(t.teamId)}</strong></td>
        <td>${Utils.escapeHtml(t.teamName)}</td>
        <td class="text-xs">${Utils.escapeHtml(t.department)}</td>
        <td class="mono"><strong>${t.totalCommits}</strong></td>
        <td class="mono">${t.totalRepos}</td>
        <td><span class="badge ${t.status === 'Active' ? 'badge-green' : 'badge-slate'}">${Utils.escapeHtml(t.status)}</span></td>
        <td><span class="badge badge-blue">${Utils.escapeHtml(t.participationStatus)}</span></td>
        <td><button type="button" class="btn btn-secondary btn-sm" onclick="ObserverPortal.openTeamDetail('${Utils.escapeHtml(t.teamId)}')">Details</button></td>
      </tr>
    `).join('') || '<tr><td colspan="8" class="text-muted">No matching teams.</td></tr>';
  }

  async function openTeamDetail(teamId) {
    try {
      const data = await ApiClient.get(`/api/observer/teams/${encodeURIComponent(teamId)}`, { roleHint: 'observer' });
      const tm = data.team || {};
      const members = data.members || [];
      const timeline = data.timeline || [];
      ModalUI.openCustom(`Team Monitoring — ${tm.teamId} (${tm.department})`, `
        <div class="grid-4 mb-2" style="padding:0.8rem; background:var(--bg-elevated); border-radius:10px;">
          <div><div class="text-xs text-muted">COMMITS</div><strong>${tm.totalCommits || 0}</strong></div>
          <div><div class="text-xs text-muted">REPOS</div><strong>${tm.totalRepos || 0}</strong></div>
          <div><div class="text-xs text-muted">SUBMITTED GAMES</div><strong>${tm.submittedGames || 0}</strong></div>
          <div><div class="text-xs text-muted">LAST COMMIT (IST)</div><strong class="text-xs">${fmtIst(tm.lastCommitAt)}</strong></div>
        </div>
        <h4 class="text-sm mb-1">Team Members &amp; Contributions</h4>
        <div class="table-wrap mb-2">
          <table>
            <thead><tr><th>Member</th><th>Register No</th><th>GitHub</th><th>Commits</th><th>Repos</th><th>Contribution %</th></tr></thead>
            <tbody>
              ${members.map(m => `<tr><td><strong>${Utils.escapeHtml(m.name)}</strong></td><td class="mono text-xs">${Utils.escapeHtml(m.registerNumber)}</td><td class="mono text-xs">${Utils.escapeHtml(m.githubUsername)}</td><td class="mono">${m.commitCount}</td><td class="mono">${m.repoCount}</td><td class="mono">${m.contributionPct}%</td></tr>`).join('')}
            </tbody>
          </table>
        </div>
        <h4 class="text-sm mb-1">Team Activity Timeline (${timeline.length})</h4>
        <div style="max-height:220px; overflow-y:auto; display:grid; gap:0.35rem;">
          ${timeline.map(c => `<div class="text-xs" style="padding:0.4rem; border:1px solid var(--border-subtle); border-radius:6px;"><span class="mono text-muted">${fmtIst(c.committedAt)}</span> · <strong>${Utils.escapeHtml(c.message)}</strong> <span class="mono text-muted">(${Utils.escapeHtml(c.sha.slice(0, 7))})</span></div>`).join('') || '<div class="text-xs text-muted">No activity recorded yet.</div>'}
        </div>
      `);
    } catch (err) {
      Utils.toast(err.message, 'error');
    }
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
    renderTeamRows,
    openStudentDetail,
    openRepoDetail,
    openTeamDetail
  };
})();
