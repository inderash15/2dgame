'use strict';

window.HodPortal = (() => {
  const HOD_LOCAL_KEY = 'gh_hod_local_v1';
  let currentTab = 'overview';
  let overviewCache = null;
  let teamsCache = [];
  const charts = {};

  const getAppState = () => (typeof AppState !== 'undefined' ? AppState : null);
  const getLsKeys = () => (typeof LS_KEYS !== 'undefined' ? LS_KEYS : null);
  const getAuthMod = () => (typeof AuthModule !== 'undefined' ? AuthModule : null);

  function sessKey() {
    return getLsKeys()?.HOD_SESSION || 'gh_hod_sess_v1';
  }

  function normalizeHodUsername(dept) {
    const slug = String(dept || '').toLowerCase().replace(/&/g, '').replace(/[^a-z0-9]+/g, '');
    return slug ? `hod.${slug}` : '';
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
    return Boolean(s && s.authenticated && s.department && !s.mustChangePassword);
  }

  function syncNav() {
    const ok = isAuthenticated();
    const b1 = document.getElementById('navHodBtn');
    const b2 = document.getElementById('navHodDashBtn');
    if (b1) b1.style.display = ok ? 'none' : 'inline-flex';
    if (b2) b2.style.display = ok ? 'inline-flex' : 'none';
    const d1 = document.getElementById('drawerHodBtn');
    const d2 = document.getElementById('drawerHodDashBtn');
    if (d1) d1.style.display = ok ? 'none' : 'flex';
    if (d2) d2.style.display = ok ? 'flex' : 'none';
  }

  async function populateDeptDropdown() {
    const sel = document.getElementById('hodDeptSelect');
    if (!sel) return;
    let list = [];
    const apiBase = Utils.getApiBase();
    if (apiBase !== null) {
      try {
        const res = await fetch(`${apiBase}/api/hod/departments`, { cache: 'no-store' });
        const data = await res.json().catch(() => ({}));
        if (res.ok && Array.isArray(data.departments)) list = data.departments;
      } catch { /* fallback below */ }
    }
    if (list.length === 0) {
      const st = getAppState();
      const depts = [...new Set((st?.teams || []).map(t => t.department).filter(Boolean))].sort();
      list = depts.map(d => ({ department: d, username: normalizeHodUsername(d), displayName: `HOD — ${d}` }));
    }
    const cur = sel.value;
    sel.innerHTML = `<option value="">Choose department (${list.length} available)...</option>` +
      list.map(h => `<option value="${Utils.escapeHtml(h.username)}">${Utils.escapeHtml(h.department)} (${Utils.escapeHtml(h.username)})</option>`).join('');
    if (cur) sel.value = cur;
  }

  function selectDeptPreset(username) {
    if (!username) return;
    const inp = document.getElementById('hodUsername');
    if (inp) inp.value = username;
  }

  function getLocalHodAccounts() {
    const st = getAppState();
    const auth = getAuthMod();
    let saved = {};
    try { saved = JSON.parse(localStorage.getItem(HOD_LOCAL_KEY) || '{}'); } catch { saved = {}; }
    const depts = [...new Set((st?.teams || []).map(t => t.department).filter(Boolean))].sort();
    for (const d of depts) {
      const uname = normalizeHodUsername(d);
      if (uname && !saved[uname]) {
        saved[uname] = {
          username: uname,
          displayName: `HOD — ${d}`,
          department: d,
          passwordHash: auth ? auth.hashPass('hod123') : 'hod123',
          mustChangePassword: true,
          active: true
        };
      }
    }
    localStorage.setItem(HOD_LOCAL_KEY, JSON.stringify(saved));
    return saved;
  }

  async function handleLogin(e) {
    e.preventDefault();
    const username = document.getElementById('hodUsername').value.trim().toLowerCase();
    const password = document.getElementById('hodPassword').value;
    const apiBase = Utils.getApiBase();

    if (apiBase !== null) {
      try {
        const res = await fetch(`${apiBase}/api/hod/login`, {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ username, password })
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          Utils.toast(data.error || 'Invalid HOD credentials.', 'error');
          return;
        }
        if (data.csrfToken && window.ApiClient) ApiClient.setCsrfToken(data.csrfToken);
        sessionStorage.setItem(sessKey(), JSON.stringify({
          authenticated: true,
          username: data.username,
          displayName: data.displayName,
          department: data.department,
          mustChangePassword: Boolean(data.mustChangePassword),
          curPass: password,
          token: data.token || ''
        }));
        if (data.mustChangePassword) {
          document.getElementById('hodLoginBox').style.display = 'none';
          document.getElementById('hodForceChangeBox').style.display = 'block';
          Utils.toast('Temporary password detected. Please set a new password.', 'warn');
          return;
        }
        syncNav();
        App.navigate('hod-dashboard');
        Utils.toast(`Welcome, ${data.displayName} (${data.department})`, 'success');
        return;
      } catch (err) {
        Utils.toast('Backend unreachable: ' + err.message, 'error');
        return;
      }
    }

    // Local demo fallback
    const auth = getAuthMod();
    const accts = getLocalHodAccounts();
    const hod = accts[username];
    if (!hod || !hod.active || !auth || hod.passwordHash !== auth.hashPass(password)) {
      Utils.toast('Invalid HOD username/password or inactive account.', 'error');
      return;
    }
    sessionStorage.setItem(sessKey(), JSON.stringify({
      authenticated: true,
      username: hod.username,
      displayName: hod.displayName,
      department: hod.department,
      mustChangePassword: Boolean(hod.mustChangePassword)
    }));
    if (hod.mustChangePassword) {
      document.getElementById('hodLoginBox').style.display = 'none';
      document.getElementById('hodForceChangeBox').style.display = 'block';
      Utils.toast('Temporary password detected. Please set a new password.', 'warn');
      return;
    }
    syncNav();
    App.navigate('hod-dashboard');
    Utils.toast(`Welcome, ${hod.displayName}`, 'success');
  }

  async function handleForcePasswordChange(e) {
    e.preventDefault();
    const p1 = document.getElementById('hodNewPass').value;
    const p2 = document.getElementById('hodConfirmPass').value;
    if (p1 !== p2) { Utils.toast('Passwords do not match.', 'error'); return; }
    const s = getSession();
    if (!s) return;

    const apiBase = Utils.getApiBase();
    if (apiBase !== null && window.ApiClient) {
      try {
        await ApiClient.post('/api/hod/change-password', {
          currentPassword: s.curPass || 'hod123',
          newPassword: p1
        }, { roleHint: 'hod' });
      } catch (err) {
        Utils.toast(err.message || 'Password update failed.', 'error');
        return;
      }
    } else {
      const accts = getLocalHodAccounts();
      const auth = getAuthMod();
      if (accts[s.username] && auth) {
        accts[s.username].passwordHash = auth.hashPass(p1);
        accts[s.username].mustChangePassword = false;
        localStorage.setItem(HOD_LOCAL_KEY, JSON.stringify(accts));
      }
    }

    s.mustChangePassword = false;
    delete s.curPass;
    sessionStorage.setItem(sessKey(), JSON.stringify(s));
    document.getElementById('hodForceChangeBox').style.display = 'none';
    document.getElementById('hodLoginBox').style.display = 'block';
    syncNav();
    App.navigate('hod-dashboard');
    Utils.toast(`Password updated! Welcome to ${s.department} HOD Portal.`, 'success');
  }

  function openChangePasswordModal() {
    ModalUI.openCustom('Change HOD Password', `
      <form onsubmit="HodPortal.changePassword(event)">
        <div class="form-group"><label class="form-label">Current Password</label><input type="password" id="hodCurP" class="form-control" autocomplete="current-password" required /></div>
        <div class="form-group"><label class="form-label">New Password (min 6 chars)</label><input type="password" id="hodNewP" class="form-control" autocomplete="new-password" minlength="6" required /></div>
        <button type="submit" class="btn btn-primary">Update Password</button>
      </form>
    `);
  }

  async function changePassword(e) {
    e.preventDefault();
    const curP = document.getElementById('hodCurP').value;
    const newP = document.getElementById('hodNewP').value;
    const s = getSession();
    if (!s) return;

    const apiBase = Utils.getApiBase();
    if (apiBase !== null && window.ApiClient) {
      try {
        await ApiClient.post('/api/hod/change-password', { currentPassword: curP, newPassword: newP }, { roleHint: 'hod' });
        ModalUI.close();
        Utils.toast('HOD password updated.', 'success');
      } catch (err) {
        Utils.toast(err.message, 'error');
      }
      return;
    }

    const accts = getLocalHodAccounts();
    const auth = getAuthMod();
    const acct = accts[s.username];
    if (!acct || !auth || acct.passwordHash !== auth.hashPass(curP)) {
      Utils.toast('Current password incorrect.', 'error');
      return;
    }
    acct.passwordHash = auth.hashPass(newP);
    acct.mustChangePassword = false;
    localStorage.setItem(HOD_LOCAL_KEY, JSON.stringify(accts));
    ModalUI.close();
    Utils.toast('Password updated.', 'success');
  }

  async function logout() {
    if (Utils.getApiBase() !== null && window.ApiClient) {
      try { await ApiClient.post('/api/auth/logout', {}, { roleHint: 'hod' }); } catch { /* ignore */ }
    }
    sessionStorage.removeItem(sessKey());
    overviewCache = null;
    teamsCache = [];
    syncNav();
    App.navigate('home');
  }

  function switchTab(tab) {
    currentTab = tab;
    document.querySelectorAll('#section-hod-dashboard .mentor-subnav .btn').forEach(b => b.classList.toggle('active', b.dataset.hodTab === tab));
    document.querySelectorAll('#section-hod-dashboard .hod-tab').forEach(t => t.classList.toggle('active', t.id === `hod-tab-${tab}`));
    if (tab === 'overview') renderOverview();
    if (tab === 'teams') renderTeams();
    if (tab === 'mentors') loadMentors();
    if (tab === 'github') loadGitHub();
    if (tab === 'submissions') loadSubmissions();
    if (tab === 'evaluations') loadEvaluations();
    if (window.lucide) lucide.createIcons();
  }

  function buildLocalDepartmentSnapshot(dept) {
    const st = getAppState();
    const allocs = (st?.publishedAllocations?.length ? st.publishedAllocations : st?.allocations) || [];
    const gameMap = new Map((st?.games || []).map(g => [g.gameId, g]));
    const deptTeams = (st?.teams || []).filter(t => t.department === dept);

    const gamesByTeam = new Map();
    allocs.forEach(a => {
      const tid = a.teamId || a.teamNumber;
      if (!gamesByTeam.has(tid)) gamesByTeam.set(tid, []);
      const g = gameMap.get(a.gameId);
      if (g) gamesByTeam.get(tid).push(g);
    });

    const classMap = new Map();
    const mentorMap = new Map();
    let totalGames = 0;
    let completed = 0;
    let inProgress = 0;

    const teams = deptTeams.map(t => {
      const tid = t.teamId || t.teamNumber;
      const p = st?.teamProgress?.[tid] || { status: 'Not Started', pct: 0 };
      const games = gamesByTeam.get(tid) || [];
      totalGames += games.length;
      if (['Completed', 'Submitted'].includes(p.status)) completed++;
      else if (p.status !== 'Not Started') inProgress++;

      const cls = t.leaderClass || t.classSheet || 'Unassigned';
      if (!classMap.has(cls)) classMap.set(cls, { className: cls, teams: 0, active: 0, submitted: 0, completed: 0, sumPct: 0 });
      const ce = classMap.get(cls);
      ce.teams++;
      ce.sumPct += (p.pct || 0);
      if (p.status !== 'Not Started') ce.active++;
      if (['Completed', 'Submitted'].includes(p.status)) ce.completed++;

      const mName = t.facultyMentor || 'Unassigned';
      if (!mentorMap.has(mName)) mentorMap.set(mName, { mentorName: mName, teamCount: 0, completedCount: 0, inProgressCount: 0, notStartedCount: 0, sumPct: 0 });
      const me = mentorMap.get(mName);
      me.teamCount++;
      me.sumPct += (p.pct || 0);
      if (['Completed', 'Submitted'].includes(p.status)) me.completedCount++;
      else if (p.status === 'Not Started') me.notStartedCount++;
      else me.inProgressCount++;

      return {
        teamId: tid,
        department: dept,
        leaderName: t.leaderName,
        registerNumber: t.registerNumber,
        leaderClass: cls,
        classSheet: t.classSheet || '',
        facultyMentor: mName,
        facultyProgressStatus: p.status,
        facultyCompletionPct: p.pct || 0,
        operationalCompletionPct: 0,
        allocatedGamesCount: games.length,
        allocatedGames: games.map(g => ({ gameId: g.gameId, title: g.title, genre: g.genre, difficulty: g.difficulty })),
        githubConnected: false,
        githubReposCount: 0,
        githubEventCount: 0,
        submissionStatus: 'None'
      };
    });

    const classBreakdown = [...classMap.values()].map(c => ({ ...c, avgPct: c.teams ? Math.round(c.sumPct / c.teams) : 0 }));
    const mentorBreakdown = [...mentorMap.values()].map(m => ({ ...m, avgPct: m.teamCount ? Math.round(m.sumPct / m.teamCount) : 0 })).sort((a, b) => b.teamCount - a.teamCount);

    return {
      overviewData: {
        overview: {
          totalTeams: deptTeams.length,
          totalStudents: new Set(deptTeams.map(t => t.registerNumber || t.teamId)).size,
          totalMentors: mentorBreakdown.length,
          allocatedGames: totalGames,
          activeTeams: inProgress + completed,
          inDevelopmentTeams: inProgress,
          notStartedTeams: deptTeams.length - inProgress - completed,
          completedTeams: completed,
          approvedTeams: 0,
          submittedTeams: 0
        },
        classBreakdown,
        mentorBreakdown
      },
      teams
    };
  }

  async function renderDashboard() {
    const s = getSession();
    if (!s || !s.department) return;
    document.getElementById('hodDeptBadge').textContent = `Department: ${s.department}`;
    document.getElementById('hodWelcomeTitle').textContent = `Welcome, ${s.displayName || `HOD — ${s.department}`}`;
    document.getElementById('hodSubTitle').textContent = `Department-wise oversight strictly scoped to ${s.department} teams, class sections, mentors, GitHub repos & submissions.`;

    if (Utils.getApiBase() !== null && window.ApiClient) {
      try {
        const [ovRes, tRes] = await Promise.all([
          ApiClient.get('/api/hod/overview', { roleHint: 'hod' }),
          ApiClient.get('/api/hod/teams', { roleHint: 'hod' })
        ]);
        overviewCache = ovRes;
        teamsCache = tRes.teams || [];
      } catch (err) {
        Utils.toast(err.message || 'Could not load department data.', 'error');
        const fallback = buildLocalDepartmentSnapshot(s.department);
        overviewCache = fallback.overviewData;
        teamsCache = fallback.teams;
      }
    } else {
      const fallback = buildLocalDepartmentSnapshot(s.department);
      overviewCache = fallback.overviewData;
      teamsCache = fallback.teams;
    }

    populateTeamFilters();
    switchTab(currentTab || 'overview');
  }

  function populateTeamFilters() {
    const classes = [...new Set(teamsCache.map(t => t.leaderClass || t.classSheet).filter(Boolean))].sort();
    const mentors = [...new Set(teamsCache.map(t => t.facultyMentor).filter(Boolean))].sort();

    const cSel = document.getElementById('hodClassFilter');
    if (cSel) {
      const cur = cSel.value;
      cSel.innerHTML = `<option value="">All Classes (${classes.length})</option>` + classes.map(c => `<option value="${Utils.escapeHtml(c)}">${Utils.escapeHtml(c)}</option>`).join('');
      cSel.value = cur;
    }
    const mSel = document.getElementById('hodMentorFilter');
    if (mSel) {
      const cur = mSel.value;
      mSel.innerHTML = `<option value="">All Mentors (${mentors.length})</option>` + mentors.map(m => `<option value="${Utils.escapeHtml(m)}">${Utils.escapeHtml(m)}</option>`).join('');
      mSel.value = cur;
    }
  }

  function mkChart(id, cfg) {
    if (!window.Chart) return;
    const canvas = document.getElementById(id);
    if (!canvas) return;
    if (charts[id]) charts[id].destroy();
    charts[id] = new Chart(canvas, cfg);
  }

  function renderOverview() {
    const ov = overviewCache?.overview || {};
    const clsList = overviewCache?.classBreakdown || [];
    const mList = overviewCache?.mentorBreakdown || [];

    const setT = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = v; };
    setT('hodKpiTeams', ov.totalTeams || 0);
    setT('hodKpiStudents', ov.totalStudents || 0);
    setT('hodKpiMentors', ov.totalMentors || 0);
    setT('hodKpiGames', ov.allocatedGames || 0);
    setT('hodKpiActive', ov.activeTeams || 0);
    setT('hodKpiCompleted', ov.approvedTeams || ov.completedTeams || 0);

    const tbody = document.getElementById('hodClassSummaryTbody');
    if (tbody) {
      tbody.innerHTML = clsList.map(c => `
        <tr>
          <td><strong>${Utils.escapeHtml(c.className)}</strong></td>
          <td class="mono">${c.teams}</td>
          <td class="mono">${c.active}</td>
          <td class="mono">${c.submitted}</td>
          <td class="mono">${c.completed}</td>
          <td class="mono"><strong>${c.avgPct}%</strong></td>
        </tr>
      `).join('') || '<tr><td colspan="6" class="text-muted">No class data available.</td></tr>';
    }

    const ns = ov.notStartedTeams || 0;
    const dev = ov.inDevelopmentTeams || 0;
    const comp = ov.completedTeams || 0;
    mkChart('hodChartProgress', {
      type: 'doughnut',
      data: {
        labels: ['Not Started', 'In Progress', 'Completed / Submitted'],
        datasets: [{ data: (ns + dev + comp) > 0 ? [ns, dev, comp] : [1, 0, 0], backgroundColor: ['#E4E4E7', '#C9A45A', '#059669'], borderWidth: 0 }]
      },
      options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { position: 'bottom' } } }
    });

    mkChart('hodChartClasses', {
      type: 'bar',
      data: {
        labels: clsList.map(c => c.className),
        datasets: [{ label: 'Teams', data: clsList.map(c => c.teams), backgroundColor: '#C9A45A', borderRadius: 6 }]
      },
      options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } }, scales: { y: { beginAtZero: true, ticks: { precision: 0 } } } }
    });

    mkChart('hodChartMentors', {
      type: 'bar',
      data: {
        labels: mList.map(m => m.mentorName),
        datasets: [{ label: 'Assigned Teams', data: mList.map(m => m.teamCount), backgroundColor: '#292A2D', borderRadius: 6 }]
      },
      options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } }, scales: { y: { beginAtZero: true, ticks: { precision: 0 } } } }
    });
  }

  function renderTeams() {
    const tbody = document.getElementById('hodTeamsTbody');
    if (!tbody) return;
    const q = (document.getElementById('hodTeamSearch')?.value || '').trim().toLowerCase();
    const cf = document.getElementById('hodClassFilter')?.value || '';
    const mf = document.getElementById('hodMentorFilter')?.value || '';
    const sf = document.getElementById('hodStatusFilter')?.value || '';
    const sort = document.getElementById('hodSortSelect')?.value || 'id';

    const list = teamsCache.filter(t => {
      if (q && !t.teamId.toLowerCase().includes(q) && !t.leaderName.toLowerCase().includes(q) && !(t.registerNumber || '').toLowerCase().includes(q)) return false;
      if (cf && t.leaderClass !== cf && t.classSheet !== cf) return false;
      if (mf && t.facultyMentor !== mf) return false;
      if (sf && t.facultyProgressStatus !== sf) return false;
      return true;
    });

    if (sort === 'prog_desc') list.sort((a, b) => (b.facultyCompletionPct || 0) - (a.facultyCompletionPct || 0));
    else if (sort === 'op_desc') list.sort((a, b) => (b.operationalCompletionPct || 0) - (a.operationalCompletionPct || 0));
    else list.sort((a, b) => a.teamId.localeCompare(b.teamId));

    const hasBackend = Utils.getApiBase() !== null;
    tbody.innerHTML = list.map(t => `
      <tr>
        <td class="mono"><strong>${Utils.escapeHtml(t.teamId)}</strong></td>
        <td>${Utils.escapeHtml(t.leaderName)}</td>
        <td class="text-xs">${Utils.escapeHtml(t.leaderClass || t.classSheet)}</td>
        <td class="mono text-xs">${Utils.escapeHtml(t.registerNumber)}</td>
        <td class="text-xs">${Utils.escapeHtml(t.facultyMentor)}</td>
        <td><button type="button" class="btn btn-secondary btn-sm" onclick="HodPortal.openTeamGamesModal('${Utils.escapeHtml(t.teamId)}')">${t.allocatedGamesCount || 0} Games</button></td>
        <td class="text-xs">${t.githubConnected ? `<span class="badge badge-green">${t.githubReposCount}/${t.allocatedGamesCount} (${t.githubEventCount})</span>` : `<span class="badge badge-slate">0/${t.allocatedGamesCount}</span>`}</td>
        <td class="mono text-xs">${t.facultyCompletionPct || 0}% <span class="text-muted">(${Utils.escapeHtml(t.facultyProgressStatus || 'Not Started')})</span></td>
        <td class="mono"><strong>${t.operationalCompletionPct || 0}%</strong></td>
        <td><span class="badge badge-blue">${Utils.escapeHtml(t.submissionStatus || 'None')}</span></td>
        <td>
          <div class="flex-center" style="gap:0.35rem;flex-wrap:wrap;">
            ${window.TeamIntelligenceModule?.open
              ? `<button type="button" class="btn btn-primary btn-sm" onclick="TeamIntelligenceModule.open('${Utils.escapeHtml(t.teamId)}', { roleHint: 'hod' })">Intelligence</button>`
              : ''}
            ${hasBackend && window.WorkspaceModule?.openInspectModal
              ? `<button type="button" class="btn btn-secondary btn-sm" onclick="WorkspaceModule.openInspectModal('${Utils.escapeHtml(t.teamId)}', true)">Inspect</button>`
              : `<button type="button" class="btn btn-secondary btn-sm" onclick="HodPortal.openTeamGamesModal('${Utils.escapeHtml(t.teamId)}')">View</button>`}
          </div>
        </td>
      </tr>
    `).join('') || '<tr><td colspan="11" class="text-muted">No teams in this department match your filters.</td></tr>';
  }

  function openTeamGamesModal(teamId) {
    const t = teamsCache.find(x => x.teamId === teamId);
    if (!t) return;
    const games = t.allocatedGames || [];
    ModalUI.openCustom(`${t.teamId} (${t.department}) — ${t.leaderName}`, `
      <div class="grid-3 mb-2" style="padding:0.8rem; background:var(--bg-elevated); border-radius:10px;">
        <div><div class="text-xs text-muted">CLASS</div><strong>${Utils.escapeHtml(t.leaderClass || t.classSheet)}</strong></div>
        <div><div class="text-xs text-muted">MENTOR</div><strong>${Utils.escapeHtml(t.facultyMentor)}</strong></div>
        <div><div class="text-xs text-muted">PROGRESS</div><strong>${t.facultyCompletionPct || 0}% · Op ${t.operationalCompletionPct || 0}%</strong></div>
      </div>
      <h4 class="text-sm mb-1">Allocated Games (${games.length})</h4>
      <div style="display:grid; gap:0.45rem; max-height:320px; overflow-y:auto;">
        ${games.map(g => `
          <div style="padding:0.55rem 0.75rem; border:1px solid var(--border-subtle); border-radius:8px;" class="flex-between">
            <div><strong class="mono">${Utils.escapeHtml(g.gameId)}</strong>: ${Utils.escapeHtml(g.title)}</div>
            <div class="flex-center">
              <span class="badge badge-blue">${Utils.escapeHtml(g.genre)}</span>
              <span class="badge ${Utils.diffBadgeClass(g.difficulty)}">${Utils.escapeHtml(g.difficulty)}</span>
            </div>
          </div>
        `).join('') || '<div class="text-xs text-muted">No published games allocated to this team yet.</div>'}
      </div>
    `);
  }

  async function loadMentors() {
    const el = document.getElementById('hodMentorsContent');
    if (!el) return;
    el.innerHTML = `<div class="alert-box alert-info">Loading department faculty mentors...</div>`;

    let mentors = [];
    if (Utils.getApiBase() !== null && window.ApiClient) {
      try {
        const data = await ApiClient.get('/api/hod/mentors', { roleHint: 'hod' });
        mentors = data.mentors || [];
      } catch (err) {
        el.innerHTML = `<div class="alert-box alert-danger">${Utils.escapeHtml(err.message)}</div>`;
        return;
      }
    } else {
      mentors = (overviewCache?.mentorBreakdown || []).map(m => ({
        displayName: m.mentorName,
        username: '',
        teamCount: m.teamCount,
        completed: m.completedCount,
        inProgress: m.inProgressCount,
        notStarted: m.notStartedCount,
        evaluated: 0,
        avgPct: m.avgPct,
        active: true,
        teams: teamsCache.filter(t => t.facultyMentor === m.mentorName)
      }));
    }

    window._hodMentorsCache = mentors;
    el.innerHTML = `
      <div class="surface-card" style="padding:1.2rem;">
        <h3 class="text-sm mb-2">Faculty Mentors Supervising ${Utils.escapeHtml(getSession()?.department || '')} Teams (${mentors.length})</h3>
        <div class="table-wrap">
          <table>
            <thead><tr><th>Mentor Name</th><th>Username</th><th>Teams in Dept</th><th>Completed</th><th>In Progress</th><th>Not Started</th><th>Evaluated</th><th>Avg %</th><th>Action</th></tr></thead>
            <tbody>
              ${mentors.map((m, idx) => `
                <tr>
                  <td><strong>${Utils.escapeHtml(m.displayName)}</strong></td>
                  <td class="mono text-xs">${Utils.escapeHtml(m.username || '—')}</td>
                  <td class="mono"><strong>${m.teamCount}</strong></td>
                  <td class="mono" style="color:var(--accent-emerald);">${m.completed || 0}</td>
                  <td class="mono" style="color:var(--accent-blue);">${m.inProgress || 0}</td>
                  <td class="mono">${m.notStarted || 0}</td>
                  <td class="mono">${m.evaluated || 0}</td>
                  <td class="mono"><strong>${m.avgPct || 0}%</strong></td>
                  <td><button type="button" class="btn btn-secondary btn-sm" onclick="HodPortal.viewMentorTeams(${idx})">View Teams</button></td>
                </tr>
              `).join('') || '<tr><td colspan="9" class="text-muted">No mentors found in this department.</td></tr>'}
            </tbody>
          </table>
        </div>
      </div>
    `;
  }

  function viewMentorTeams(idx) {
    const m = (window._hodMentorsCache || [])[idx];
    if (!m) return;
    ModalUI.openCustom(`${m.displayName} — Department Teams (${m.teams?.length || 0})`, `
      <div class="table-wrap">
        <table>
          <thead><tr><th>Team ID</th><th>Leader</th><th>Class</th><th>Status</th><th>Completion</th></tr></thead>
          <tbody>
            ${(m.teams || []).map(t => `
              <tr>
                <td class="mono"><strong>${Utils.escapeHtml(t.teamId)}</strong></td>
                <td>${Utils.escapeHtml(t.leaderName)}</td>
                <td class="text-xs">${Utils.escapeHtml(t.leaderClass || t.classSheet || '')}</td>
                <td><span class="badge badge-blue">${Utils.escapeHtml(t.progressStatus || t.facultyProgressStatus || 'Not Started')}</span></td>
                <td class="mono">${t.completionPct ?? t.facultyCompletionPct ?? 0}%</td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    `);
  }

  async function loadGitHub() {
    const el = document.getElementById('hodGitHubContent');
    if (!el) return;
    if (Utils.getApiBase() === null || !window.ApiClient) {
      el.innerHTML = `<div class="alert-box alert-info">Connect to backend API to view live GitHub repositories and webhook activity for ${Utils.escapeHtml(getSession()?.department || 'this department')}.</div>`;
      return;
    }
    el.innerHTML = `<div class="alert-box alert-info">Loading department GitHub activity...</div>`;
    try {
      const data = await ApiClient.get('/api/hod/github/activity', { roleHint: 'hod' });
      const teamSummary = data.teamSummary || [];
      const repos = data.repositories || [];
      const acts = data.activities || [];
      el.innerHTML = `
        <div class="surface-card mb-2" style="padding:1.2rem;">
          <h3 class="text-sm mb-2">${Utils.escapeHtml(data.department)} GitHub Coverage (${teamSummary.length} Teams)</h3>
          <div class="table-wrap" style="max-height:300px; overflow-y:auto;">
            <table>
              <thead><tr><th>Team</th><th>Leader</th><th>Class</th><th>Mentor</th><th>Repos / Allocated</th><th>Commits</th></tr></thead>
              <tbody>
                ${teamSummary.map(t => `
                  <tr>
                    <td class="mono"><strong>${Utils.escapeHtml(t.teamId)}</strong></td>
                    <td>${Utils.escapeHtml(t.leaderName)}</td>
                    <td class="text-xs">${Utils.escapeHtml(t.leaderClass)}</td>
                    <td class="text-xs">${Utils.escapeHtml(t.facultyMentor)}</td>
                    <td><span class="badge ${t.connectedRepositories > 0 ? 'badge-green' : 'badge-slate'}">${t.connectedRepositories} / ${t.allocatedGames}</span></td>
                    <td class="mono">${t.totalCommits}</td>
                  </tr>
                `).join('') || '<tr><td colspan="6" class="text-muted">No teams found.</td></tr>'}
              </tbody>
            </table>
          </div>
        </div>
        <div class="surface-card mb-2" style="padding:1.2rem;">
          <h3 class="text-sm mb-2">Linked Repositories (${repos.length})</h3>
          <div class="table-wrap" style="max-height:280px; overflow-y:auto;">
            <table>
              <thead><tr><th>Team</th><th>Game</th><th>Repository</th><th>Branch</th><th>Commits</th><th>Latest Commit</th></tr></thead>
              <tbody>
                ${repos.map(r => `
                  <tr>
                    <td class="mono"><strong>${Utils.escapeHtml(r.teamId)}</strong></td>
                    <td class="text-xs"><span class="badge badge-purple mono">${Utils.escapeHtml(r.gameId)}</span> ${Utils.escapeHtml(r.gameTitle || '')}</td>
                    <td><a href="${Utils.escapeHtml(r.htmlUrl)}" target="_blank" rel="noopener noreferrer">${Utils.escapeHtml(r.fullName)}</a></td>
                    <td class="mono text-xs">${Utils.escapeHtml(r.defaultBranch)}</td>
                    <td class="mono">${r.commitCount || 0}</td>
                    <td class="text-xs">${Utils.escapeHtml(r.latestCommit?.message || '—')}</td>
                  </tr>
                `).join('') || '<tr><td colspan="6" class="text-muted">No repositories connected in this department yet.</td></tr>'}
              </tbody>
            </table>
          </div>
        </div>
        <div class="surface-card" style="padding:1.2rem;">
          <h3 class="text-sm mb-2">Recent Department GitHub Events (${acts.length})</h3>
          <div style="max-height:260px; overflow-y:auto; display:grid; gap:0.45rem;">
            ${acts.map(a => `<div class="text-xs" style="padding:0.45rem; border:1px solid var(--border-subtle); border-radius:6px;"><span class="badge badge-purple mono">${Utils.escapeHtml(a.teamId)}</span> ${a.gameId ? `<span class="badge badge-slate mono">${Utils.escapeHtml(a.gameId)}</span>` : ''} <span class="badge badge-blue">${Utils.escapeHtml(a.eventType)}</span> <strong>${Utils.escapeHtml(a.summary)}</strong> <span class="text-muted">· ${Utils.escapeHtml(a.actorLogin)} (${new Date(a.occurredAt).toLocaleString()})</span></div>`).join('') || '<div class="text-xs text-muted">No GitHub activity yet.</div>'}
          </div>
        </div>
      `;
    } catch (err) {
      el.innerHTML = `<div class="alert-box alert-danger">${Utils.escapeHtml(err.message)}</div>`;
    }
  }

  async function loadSubmissions() {
    const el = document.getElementById('hodSubmissionsContent');
    if (!el) return;
    if (Utils.getApiBase() === null || !window.ApiClient) {
      el.innerHTML = `<div class="alert-box alert-info">Connect to backend API to view project submissions for ${Utils.escapeHtml(getSession()?.department || 'this department')}.</div>`;
      return;
    }
    const status = document.getElementById('hodSubStatusFilter')?.value || '';
    el.innerHTML = `<div class="alert-box alert-info">Loading department submissions...</div>`;
    try {
      const path = status ? `/api/hod/submissions?status=${encodeURIComponent(status)}` : '/api/hod/submissions';
      const data = await ApiClient.get(path, { roleHint: 'hod' });
      const subs = data.submissions || [];
      el.innerHTML = `
        <div class="flex-between mb-2">
          <select id="hodSubStatusFilter" class="form-control" style="max-width:220px;" onchange="HodPortal.loadSubmissions()">
            <option value="">All Statuses (${subs.length})</option>
            ${['Submitted', 'Under Review', 'Revision Required', 'Approved', 'Rejected', 'Draft'].map(s => `<option ${status === s ? 'selected' : ''}>${s}</option>`).join('')}
          </select>
        </div>
        <div class="table-wrap">
          <table>
            <thead><tr><th>Team</th><th>Leader / Class</th><th>Ver</th><th>Project Title</th><th>Status</th><th>Submitted</th><th>Artifacts</th></tr></thead>
            <tbody>
              ${subs.map(s => {
                const btns = [];
                if (s.zipFile) btns.push(`<button type="button" class="btn btn-secondary btn-sm" onclick="ApiClient.downloadAuthorized('/api/submissions/${s._id}/files/zip/${s.zipFile.fileId}', '${Utils.escapeHtml(s.zipFile.originalName)}')">⬇ ZIP</button>`);
                if (s.pdfDoc) btns.push(`<button type="button" class="btn btn-secondary btn-sm" onclick="ApiClient.downloadAuthorized('/api/submissions/${s._id}/files/pdf/${s.pdfDoc.fileId}', '${Utils.escapeHtml(s.pdfDoc.originalName)}')">⬇ PDF</button>`);
                if (s.playableDemoUrl) btns.push(`<a href="${Utils.escapeHtml(s.playableDemoUrl)}" target="_blank" rel="noopener noreferrer" class="btn btn-secondary btn-sm">Demo ↗</a>`);
                return `
                  <tr>
                    <td class="mono"><strong>${Utils.escapeHtml(s.teamId)}</strong></td>
                    <td class="text-xs"><strong>${Utils.escapeHtml(s.leaderName)}</strong><div class="text-muted">${Utils.escapeHtml(s.leaderClass)}</div></td>
                    <td class="mono">v${s.version}</td>
                    <td><strong>${Utils.escapeHtml(s.projectTitle)}</strong></td>
                    <td><span class="badge badge-blue">${Utils.escapeHtml(s.status)}</span></td>
                    <td class="text-xs text-muted">${s.submittedAt ? new Date(s.submittedAt).toLocaleString() : 'Draft'}</td>
                    <td class="flex-center">${btns.join(' ') || '<span class="text-xs text-muted">None</span>'}</td>
                  </tr>
                `;
              }).join('') || '<tr><td colspan="7" class="text-muted">No project submissions in this department yet.</td></tr>'}
            </tbody>
          </table>
        </div>
      `;
    } catch (err) {
      el.innerHTML = `<div class="alert-box alert-danger">${Utils.escapeHtml(err.message)}</div>`;
    }
  }

  async function loadEvaluations() {
    const el = document.getElementById('hodEvaluationsContent');
    if (!el) return;
    if (Utils.getApiBase() === null || !window.ApiClient) {
      el.innerHTML = `<div class="alert-box alert-info">Connect to backend API to view faculty evaluations for ${Utils.escapeHtml(getSession()?.department || 'this department')}.</div>`;
      return;
    }
    el.innerHTML = `<div class="alert-box alert-info">Loading department evaluations...</div>`;
    try {
      const data = await ApiClient.get('/api/hod/evaluations', { roleHint: 'hod' });
      const stats = data.stats || {};
      const evals = data.evaluations || [];
      el.innerHTML = `
        <div class="grid-4 mb-2">
          <div class="surface-card" style="padding:0.9rem;"><div class="text-xs text-muted">DEPT TEAMS</div><div class="stat-value mt-1">${stats.totalTeams || 0}</div></div>
          <div class="surface-card" style="padding:0.9rem;"><div class="text-xs text-muted">FINALIZED EVALS</div><div class="stat-value mt-1" style="color:var(--accent-emerald);">${stats.evaluatedTeams || 0}</div></div>
          <div class="surface-card" style="padding:0.9rem;"><div class="text-xs text-muted">PENDING TEAMS</div><div class="stat-value mt-1">${stats.pendingTeams || 0}</div></div>
          <div class="surface-card" style="padding:0.9rem;"><div class="text-xs text-muted">AVG SCORE</div><div class="stat-value mt-1" style="color:var(--accent-blue);">${stats.averageScore || 0}</div></div>
        </div>
        <div class="table-wrap">
          <table>
            <thead><tr><th>Team</th><th>Leader / Class</th><th>Mentor</th><th>Rev</th><th>Total Marks</th><th>Status</th><th>Finalized</th></tr></thead>
            <tbody>
              ${evals.map(ev => `
                <tr>
                  <td class="mono"><strong>${Utils.escapeHtml(ev.teamId)}</strong></td>
                  <td class="text-xs"><strong>${Utils.escapeHtml(ev.leaderName)}</strong><div class="text-muted">${Utils.escapeHtml(ev.leaderClass)}</div></td>
                  <td class="text-xs">${Utils.escapeHtml(ev.mentorName)}</td>
                  <td class="mono">v${ev.revision}</td>
                  <td class="mono"><strong>${ev.totalMarks} / ${ev.maxTotalMarks}</strong></td>
                  <td><span class="badge ${ev.status === 'Finalized' ? 'badge-green' : 'badge-amber'}">${Utils.escapeHtml(ev.status)}</span></td>
                  <td class="text-xs text-muted">${ev.finalizedAt ? new Date(ev.finalizedAt).toLocaleString() : '—'}</td>
                </tr>
              `).join('') || '<tr><td colspan="7" class="text-muted">No evaluations submitted for this department yet.</td></tr>'}
            </tbody>
          </table>
        </div>
      `;
    } catch (err) {
      el.innerHTML = `<div class="alert-box alert-danger">${Utils.escapeHtml(err.message)}</div>`;
    }
  }

  async function exportDepartmentReport() {
    const s = getSession();
    if (!s || typeof ExcelJS === 'undefined') return;
    const wb = new ExcelJS.Workbook();

    const ws1 = wb.addWorksheet('Department Teams');
    ws1.addRow(['Team ID', 'Department', 'Class', 'Leader', 'Register No', 'Faculty Mentor', 'Allocated Games', 'GitHub Repos', 'Faculty Status', 'Faculty %', 'Operational %', 'Submission Status']);
    teamsCache.forEach(t => {
      ws1.addRow([
        t.teamId, s.department, t.leaderClass || t.classSheet, t.leaderName, t.registerNumber,
        t.facultyMentor, t.allocatedGamesCount || 0, t.githubReposCount || 0,
        t.facultyProgressStatus || 'Not Started', t.facultyCompletionPct || 0,
        t.operationalCompletionPct || 0, t.submissionStatus || 'None'
      ]);
    });

    const ws2 = wb.addWorksheet('Class Summary');
    ws2.addRow(['Class / Section', 'Teams', 'Active', 'Submitted', 'Completed', 'Avg Faculty %']);
    (overviewCache?.classBreakdown || []).forEach(c => {
      ws2.addRow([c.className, c.teams, c.active, c.submitted, c.completed, c.avgPct]);
    });

    const ws3 = wb.addWorksheet('Mentors');
    ws3.addRow(['Faculty Mentor', 'Teams in Dept', 'Completed', 'In Progress', 'Not Started', 'Avg Faculty %']);
    (overviewCache?.mentorBreakdown || []).forEach(m => {
      ws3.addRow([m.mentorName, m.teamCount, m.completedCount, m.inProgressCount, m.notStartedCount, m.avgPct]);
    });

    await ExportModule.dl(wb, `GameHub_HOD_${s.department.replace(/[^a-z0-9]/gi, '_')}_Report_${new Date().toISOString().slice(0, 10)}.xlsx`);
  }

  return {
    getSession,
    isAuthenticated,
    syncNav,
    populateDeptDropdown,
    selectDeptPreset,
    handleLogin,
    handleForcePasswordChange,
    openChangePasswordModal,
    changePassword,
    logout,
    switchTab,
    renderDashboard,
    renderOverview,
    renderTeams,
    openTeamGamesModal,
    loadMentors,
    viewMentorTeams,
    loadGitHub,
    loadSubmissions,
    loadEvaluations,
    exportDepartmentReport
  };
})();

window.AdminHodAccounts = (() => {
  async function openModal() {
    if (Utils.getApiBase() === null || !window.ApiClient) {
      const depts = [...new Set((typeof AppState !== 'undefined' ? AppState.teams : []).map(t => t.department).filter(Boolean))].sort();
      ModalUI.openCustom('Department HOD Accounts (Local Mode)', `
        <div class="alert-box alert-info mb-2">Initial password for department HOD accounts in local/demo mode is <code>hod123</code>.</div>
        <div class="table-wrap">
          <table>
            <thead><tr><th>Department</th><th>Username</th><th>Status</th></tr></thead>
            <tbody>${depts.map(d => {
              const u = `hod.${d.toLowerCase().replace(/&/g, '').replace(/[^a-z0-9]+/g, '')}`;
              return `<tr><td><strong>${Utils.escapeHtml(d)}</strong></td><td class="mono">${Utils.escapeHtml(u)}</td><td><span class="badge badge-green">Active</span></td></tr>`;
            }).join('')}</tbody>
          </table>
        </div>
      `);
      return;
    }

    try {
      const data = await ApiClient.get('/api/admin/hods', { roleHint: 'admin' });
      const hods = data.hods || [];
      const depts = data.departments || [];
      ModalUI.openCustom(`Department HOD Accounts (${hods.length})`, `
        <div class="surface-card mb-2" style="padding:1rem;">
          <h4 class="text-sm mb-2">Create / Add Department HOD Account</h4>
          <form onsubmit="AdminHodAccounts.createHod(event)" class="grid-3" style="align-items:end;">
            <div>
              <label class="form-label">Department</label>
              <select id="newHodDept" class="form-control" required>
                ${depts.map(d => `<option value="${Utils.escapeHtml(d)}">${Utils.escapeHtml(d)}</option>`).join('')}
              </select>
            </div>
            <div>
              <label class="form-label">HOD Display Name</label>
              <input id="newHodName" class="form-control" placeholder="e.g., Dr. HOD AIDS" required />
            </div>
            <div>
              <label class="form-label">Username (blank = auto)</label>
              <div class="flex-center">
                <input id="newHodUser" class="form-control mono" placeholder="hod.aids2" />
                <button type="submit" class="btn btn-primary btn-sm">Add</button>
              </div>
            </div>
          </form>
        </div>
        <div class="table-wrap" style="max-height:340px; overflow-y:auto;">
          <table>
            <thead><tr><th>Department</th><th>Display Name</th><th>Username</th><th>Teams</th><th>Status</th><th>Last Login</th><th>Actions</th></tr></thead>
            <tbody>
              ${hods.map(h => `
                <tr>
                  <td><span class="badge badge-purple">${Utils.escapeHtml(h.department)}</span></td>
                  <td><strong>${Utils.escapeHtml(h.displayName)}</strong></td>
                  <td class="mono text-xs">${Utils.escapeHtml(h.username)}</td>
                  <td class="mono">${h.teamCount || 0}</td>
                  <td><span class="badge ${h.active ? 'badge-green' : 'badge-rose'}">${h.active ? 'Active' : 'Inactive'}</span></td>
                  <td class="text-xs text-muted">${h.lastLoginAt ? new Date(h.lastLoginAt).toLocaleString() : 'Never'}</td>
                  <td class="flex-center">
                    <button type="button" class="btn btn-secondary btn-sm" onclick="AdminHodAccounts.toggleActive('${Utils.escapeHtml(h.username)}', ${!h.active})">${h.active ? 'Deactivate' : 'Activate'}</button>
                    <button type="button" class="btn btn-warning btn-sm" onclick="AdminHodAccounts.resetPass('${Utils.escapeHtml(h.username)}')">Reset Pass</button>
                  </td>
                </tr>
              `).join('') || '<tr><td colspan="7" class="text-muted">No HOD accounts configured.</td></tr>'}
            </tbody>
          </table>
        </div>
      `);
    } catch (err) {
      Utils.toast(err.message, 'error');
    }
  }

  async function createHod(e) {
    e.preventDefault();
    try {
      await ApiClient.post('/api/admin/hods', {
        department: document.getElementById('newHodDept').value,
        displayName: document.getElementById('newHodName').value.trim(),
        username: document.getElementById('newHodUser').value.trim()
      }, { roleHint: 'admin' });
      Utils.toast('HOD account created (initial password: hod123).', 'success');
      openModal();
    } catch (err) {
      Utils.toast(err.message, 'error');
    }
  }

  async function toggleActive(username, active) {
    try {
      await ApiClient.patch(`/api/admin/hods/${encodeURIComponent(username)}`, { active }, { roleHint: 'admin' });
      Utils.toast(`Updated ${username} status.`, 'success');
      openModal();
    } catch (err) {
      Utils.toast(err.message, 'error');
    }
  }

  async function resetPass(username) {
    try {
      await ApiClient.patch(`/api/admin/hods/${encodeURIComponent(username)}`, { resetPassword: true }, { roleHint: 'admin' });
      Utils.toast(`Reset ${username} password to hod123.`, 'success');
    } catch (err) {
      Utils.toast(err.message, 'error');
    }
  }

  return { openModal, createHod, toggleActive, resetPass };
})();
