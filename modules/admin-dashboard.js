'use strict';

window.AdminDashboardModule = (() => {
  const charts = {};
  const liveState = {
    lastFetchedAt: 0,
    loading: false,
    dashboard: null,
    monOverview: null,
    monTeams: [],
    submissions: [],
    evaluations: null,
    github: null,
    auditLogs: [],
    announcements: null,
    risks: []
  };
  let searchDebounceTimer = null;

  let activitiesCache = [];
  let currentActPage = 1;
  const actPageSize = 8;
  let listenersBound = false;

  const getAppState = () => (typeof AppState !== 'undefined' ? AppState : null);
  const getLsKeys = () => (typeof LS_KEYS !== 'undefined' ? LS_KEYS : null);
  const getAuth = () => (typeof AuthModule !== 'undefined' ? AuthModule : null);
  const getValidation = () => (typeof ValidationEngine !== 'undefined' ? ValidationEngine : null);

  function palette() {
    const isDark = document.documentElement.classList.contains('dark');
    return {
      ink: isDark ? '#FAF7F0' : '#141311',
      muted: isDark ? '#9C9486' : '#787166',
      grid: isDark ? 'rgba(223,172,68,0.10)' : 'rgba(20,19,17,0.06)',
      orange: '#C88A1E',
      orangeSoft: '#DFAC44',
      orangePale: '#F3D68F',
      black: isDark ? '#2A2823' : '#18181B',
      charcoal: '#4B463C',
      slate: isDark ? '#3A3730' : '#E7E0D2',
      emerald: '#10B981',
      amber: '#D97706',
      rose: '#EF4444'
    };
  }

  function bindGlobalListeners() {
    if (listenersBound) return;
    listenersBound = true;
    document.addEventListener('click', (e) => {
      if (!e.target.closest('.fx-popover-wrap') && !e.target.closest('.fx-global-search')) {
        closeDropdowns();
      }
    });
  }

  function getAdminSession() {
    try {
      const keys = getLsKeys();
      return JSON.parse(sessionStorage.getItem(keys?.ADMIN_SESSION || 'gh_demo_sess_v3') || 'null');
    } catch {
      return null;
    }
  }

  function syncProfileHeader() {
    bindGlobalListeners();
    const sess = getAdminSession();
    const uname = sess?.username || 'admin';
    const initial = uname.charAt(0).toUpperCase() || 'A';

    const setTxt = (id, val) => {
      const el = document.getElementById(id);
      if (el) el.textContent = val;
    };
    setTxt('adminSessionUser', uname);
    setTxt('adminHeaderName', uname);
    setTxt('adminHeroUser', uname);
    setTxt('adminProfileName', uname);
    setTxt('adminDropdownUsername', uname);
    setTxt('adminProfileAvatar', initial);

    renderNotificationsPopover();
  }

  function renderNotificationsPopover() {
    const st = getAppState();
    const anns = Array.isArray(liveState.announcements) && liveState.announcements.length
      ? liveState.announcements
      : (st?.announcements || []);
    const pendingSubs = (liveState.submissions || []).filter(s => ['Submitted', 'Under Review'].includes(s.status)).length;
    const totalCount = anns.length + (pendingSubs > 0 ? 1 : 0);

    const badgeTop = document.getElementById('adminNotifCount');
    if (badgeTop) badgeTop.textContent = String(anns.length);
    const badgeSide = document.getElementById('adminSidebarNotifBadge');
    if (badgeSide) badgeSide.textContent = String(anns.length);

    const listEl = document.getElementById('adminNotifPopoverList');
    if (!listEl) return;

    const items = [];
    if (pendingSubs > 0) {
      items.push(`
        <button type="button" class="fx-dropdown-item" onclick="AdminDashboardModule.closeDropdowns(); AdminUI.switchTab('submissions')">
          <span class="badge badge-amber">Action</span>
          <span><strong>${pendingSubs}</strong> submission(s) awaiting review</span>
        </button>
      `);
    }
    anns.slice(0, 6).forEach(a => {
      const prioCls = a.priority === 'Urgent' ? 'badge-rose' : a.priority === 'Important' ? 'badge-amber' : 'badge-slate';
      items.push(`
        <button type="button" class="fx-dropdown-item" style="align-items:flex-start;" onclick="AdminDashboardModule.closeDropdowns(); AdminUI.switchTab('announcements')">
          <span class="badge ${prioCls}">${Utils.escapeHtml(a.priority || 'Normal')}</span>
          <div style="min-width:0;">
            <div style="font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${Utils.escapeHtml(a.title)}</div>
            <div class="text-xs text-muted">${Utils.escapeHtml(a.target || 'ALL')}</div>
          </div>
        </button>
      `);
    });

    listEl.innerHTML = items.length
      ? items.join('')
      : `<div class="text-xs text-muted" style="padding:0.75rem;">${totalCount === 0 ? 'No active alerts or announcements.' : ''}</div>`;
  }

  function closeDropdowns() {
    document.getElementById('adminNotifPopover')?.classList.remove('open');
    document.getElementById('adminProfileDropdown')?.classList.remove('open');
    document.getElementById('adminGlobalSearchResults')?.classList.remove('open');
    document.getElementById('adminProfileBtn')?.setAttribute('aria-expanded', 'false');
  }

  function toggleNotifPopover() {
    const pop = document.getElementById('adminNotifPopover');
    const wasOpen = pop?.classList.contains('open');
    closeDropdowns();
    if (!wasOpen && pop) {
      renderNotificationsPopover();
      pop.classList.add('open');
    }
  }

  function toggleProfileDropdown() {
    const menu = document.getElementById('adminProfileDropdown');
    const btn = document.getElementById('adminProfileBtn');
    const wasOpen = menu?.classList.contains('open');
    closeDropdowns();
    if (!wasOpen && menu) {
      menu.classList.add('open');
      btn?.setAttribute('aria-expanded', 'true');
    }
  }

  function toggleMobileSidebar() {
    const shell = document.getElementById('adminShell');
    const backdrop = document.getElementById('adminSidebarBackdrop');
    if (!shell) return;
    const opening = !shell.classList.contains('mobile-open');
    shell.classList.toggle('mobile-open', opening);
    backdrop?.classList.toggle('open', opening);
  }

  function closeMobileSidebar() {
    document.getElementById('adminShell')?.classList.remove('mobile-open');
    document.getElementById('adminSidebarBackdrop')?.classList.remove('open');
  }

  function handleGlobalSearch(rawQuery) {
    const box = document.getElementById('adminGlobalSearchResults');
    if (!box) return;
    const q = String(rawQuery || '').trim().toLowerCase();
    if (!q) {
      if (searchDebounceTimer) clearTimeout(searchDebounceTimer);
      box.classList.remove('open');
      box.innerHTML = '';
      return;
    }

    if (searchDebounceTimer) clearTimeout(searchDebounceTimer);
    if (q.length >= 2 && Utils.getApiBase() !== null && window.ApiClient) {
      searchDebounceTimer = setTimeout(async () => {
        try {
          const res = await ApiClient.get(`/api/analytics/search?q=${encodeURIComponent(q)}`, { roleHint: 'admin' });
          const serverItems = Array.isArray(res?.results) ? res.results : (Array.isArray(res?.teams) ? res.teams.map(t => ({
            type: 'team',
            badge: t.teamId,
            title: t.gameTitle || t.leaderName || t.teamId,
            sub: `${t.department || ''} · ${t.facultyMentor || ''}`,
            teamId: t.teamId
          })) : []);
          if (serverItems.length && document.getElementById('adminGlobalSearch')?.value.trim().toLowerCase() === q) {
            box.innerHTML = serverItems.slice(0, 10).map(r => {
              const tid = r.teamId || r.badge || '';
              const action = r.type === 'team' || tid.startsWith('T')
                ? `AdminDashboardModule.openTeamFromSearch('${Utils.escapeHtml(tid)}')`
                : `AdminDashboardModule.closeDropdowns()`;
              return `
                <button type="button" class="fx-search-item" onclick="${action}">
                  <div style="min-width:0;">
                    <div style="font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${Utils.escapeHtml(r.title || tid)}</div>
                    <div class="text-xs text-muted">${Utils.escapeHtml(r.sub || r.type || '')}</div>
                  </div>
                  <span class="badge badge-amber mono">${Utils.escapeHtml(r.badge || r.type || 'Match')}</span>
                </button>
              `;
            }).join('');
            box.classList.add('open');
          }
        } catch {
          // Keep local search results on network/API fallback
        }
      }, 250);
    }

    const st = getAppState();
    const results = [];
    // 1. Quick navigation tabs
    document.querySelectorAll('#section-admin-dashboard .sidebar-btn[data-tab]').forEach(btn => {
      const lbl = btn.querySelector('.sidebar-label')?.textContent || '';
      if (lbl.toLowerCase().includes(q)) {
        results.push({
          badge: 'Section',
          title: lbl,
          sub: 'Open admin module',
          action: `AdminDashboardModule.closeDropdowns(); AdminUI.switchTab('${btn.dataset.tab}')`
        });
      }
    });

    // 2. Teams
    (st?.teams || []).forEach(t => {
      if (results.length >= 12) return;
      if (
        (t.teamId || '').toLowerCase().includes(q) ||
        (t.leaderName || '').toLowerCase().includes(q) ||
        (t.registerNumber || '').toLowerCase().includes(q) ||
        (t.department || '').toLowerCase().includes(q)
      ) {
        const tid = Utils.escapeHtml(t.teamId || t.teamNumber);
        results.push({
          badge: tid,
          title: t.leaderName,
          sub: `${t.department || ''} · ${t.facultyMentor || ''}`,
          action: `AdminDashboardModule.openTeamFromSearch('${tid}')`
        });
      }
    });

    // 3. Games
    (st?.games || []).forEach(g => {
      if (results.length >= 14) return;
      if ((g.gameId || '').toLowerCase().includes(q) || (g.title || '').toLowerCase().includes(q)) {
        const gid = Utils.escapeHtml(g.gameId);
        results.push({
          badge: gid,
          title: g.title,
          sub: `${g.genre || ''} · ${g.difficulty || ''}`,
          action: `AdminDashboardModule.closeDropdowns(); ModalUI.openGame('${gid}')`
        });
      }
    });

    // 4. Mentors
    (st?.mentors || []).forEach(m => {
      if (results.length >= 16) return;
      if ((m.displayName || '').toLowerCase().includes(q) || (m.username || '').toLowerCase().includes(q)) {
        results.push({
          badge: 'Mentor',
          title: m.displayName,
          sub: m.username,
          action: `AdminDashboardModule.openMentorFromSearch('${Utils.escapeHtml(m.displayName)}')`
        });
      }
    });

    box.innerHTML = results.slice(0, 10).map(r => `
      <button type="button" class="fx-search-item" onclick="${r.action}">
        <div style="min-width:0;">
          <div style="font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${Utils.escapeHtml(r.title)}</div>
          <div class="text-xs text-muted">${Utils.escapeHtml(r.sub)}</div>
        </div>
        <span class="badge badge-slate mono">${Utils.escapeHtml(r.badge)}</span>
      </button>
    `).join('') || `<div class="text-xs text-muted" style="padding:0.75rem;">No matches for "${Utils.escapeHtml(rawQuery)}"</div>`;

    box.classList.add('open');
  }

  function openTeamFromSearch(teamId) {
    closeDropdowns();
    if (window.TeamIntelligenceModule?.open) {
      TeamIntelligenceModule.open(teamId, { roleHint: 'admin' });
    } else if (Utils.getApiBase() !== null && window.WorkspaceModule?.openInspectModal) {
      WorkspaceModule.openInspectModal(teamId, true);
    } else {
      AdminUI.switchTab('teams');
      const inp = document.getElementById('adminTeamSearch');
      if (inp) { inp.value = teamId; TeamManager.render(1); }
    }
  }

  function openMentorFromSearch(name) {
    closeDropdowns();
    AdminUI.switchTab('mentors');
    const inp = document.getElementById('adminMentorSearch');
    if (inp) { inp.value = name; MentorAdminModule.render(); }
  }

  async function refreshLive(force = false) {
    const apiBase = Utils.getApiBase();
    const auth = getAuth();
    if (apiBase === null || !window.ApiClient || !auth?.isAuthenticated()) return;
    const now = Date.now();
    if (!force && (liveState.loading || (now - liveState.lastFetchedAt < 20000))) return;

    liveState.loading = true;
    const refreshIcon = document.getElementById('adminRefreshIcon');
    if (refreshIcon) refreshIcon.style.opacity = '0.5';

    try {
      const results = await Promise.allSettled([
        ApiClient.get('/api/admin/dashboard', { roleHint: 'admin' }),
        ApiClient.get('/api/admin/monitoring/overview', { roleHint: 'admin' }),
        ApiClient.get('/api/admin/monitoring/teams?page=1&limit=150', { roleHint: 'admin' }),
        ApiClient.get('/api/admin/submissions', { roleHint: 'admin' }),
        ApiClient.get('/api/admin/evaluations', { roleHint: 'admin' }),
        ApiClient.get('/api/admin/github/overview', { roleHint: 'admin' }),
        ApiClient.get('/api/admin/audit-logs?limit=30', { roleHint: 'admin' }),
        ApiClient.get('/api/announcements'),
        ApiClient.get('/api/analytics/risks', { roleHint: 'admin' })
      ]);

      const pick = (idx) => (results[idx]?.status === 'fulfilled' ? results[idx].value : null);
      if (pick(0)) liveState.dashboard = pick(0);
      if (pick(1)) liveState.monOverview = pick(1);
      if (pick(2)?.items) liveState.monTeams = pick(2).items;
      if (pick(3)?.submissions) liveState.submissions = pick(3).submissions;
      if (pick(4)) liveState.evaluations = pick(4);
      if (pick(5)) liveState.github = pick(5);
      if (pick(6)?.logs) liveState.auditLogs = pick(6).logs;
      if (pick(7)?.announcements) {
        liveState.announcements = pick(7).announcements;
        const st = getAppState();
        if (st && Array.isArray(liveState.announcements)) {
          st.announcements = liveState.announcements;
        }
      }
      if (pick(8)) {
        liveState.risks = Array.isArray(pick(8).risks) ? pick(8).risks : (Array.isArray(pick(8).items) ? pick(8).items : []);
      }

      liveState.lastFetchedAt = Date.now();
      renderAll();
      if (force) Utils.toast('Synced live dashboard telemetry.', 'success');
    } catch (err) {
      console.warn('Admin live refresh skipped:', err.message);
    } finally {
      liveState.loading = false;
      if (refreshIcon) refreshIcon.style.opacity = '1';
    }
  }

  function makeChart(id, config) {
    if (!window.Chart) return;
    const canvas = document.getElementById(id);
    if (!canvas) return;
    if (charts[id]) charts[id].destroy();
    charts[id] = new Chart(canvas, config);
  }

  function computeLocalStats(val) {
    const st = getAppState();
    const teams = st?.teams || [];
    const games = st?.games || [];
    const allocs = st?.allocations || [];
    const pubAllocs = st?.publishedAllocations || [];
    const settings = st?.settings || {};

    const totalG = games.filter(g => !g.archived).length;
    const allocG = allocs.length;
    const pubG = settings.published ? (pubAllocs.length || allocG) : 0;
    const pendG = settings.published ? 0 : allocG;

    let ns = 0, ip = 0, cp = 0;
    teams.forEach(t => {
      const pSt = (st?.teamProgress?.[t.teamNumber]?.status || 'Not Started');
      if (pSt === 'Not Started') ns++;
      else if (pSt === 'Completed' || pSt === 'Submitted') cp++;
      else ip++;
    });

    const uniqueStudents = new Set(teams.map(t => (t.registerNumber || t.teamId || t.teamNumber)).filter(Boolean)).size || teams.length;
    const deptCount = new Set(teams.map(t => t.department).filter(Boolean)).size;

    return { val, teams, games, totalG, allocG, pubG, pendG, ns, ip, cp, uniqueStudents, deptCount };
  }

  function renderKpis(stats) {
    const st = getAppState();
    const { val, teams, totalG, allocG, pubG, pendG, ns, ip, cp, uniqueStudents, deptCount } = stats;
    const mon = liveState.monOverview?.overview || null;
    const evalStats = liveState.evaluations?.stats || null;
    const ghStats = liveState.github?.stats || null;
    const dash = liveState.dashboard || null;

    const totalTeams = mon?.totalTeams ?? dash?.totalTeams ?? teams.length;
    const totalStudents = uniqueStudents || totalTeams;
    const totalGames = dash?.totalGames ?? totalG;
    const totalMentors = dash?.totalMentors ?? (st?.mentors?.length || 0);
    const activeProjects = mon?.activeTeams ?? (ip + cp);
    const completedEvals = evalStats?.evaluatedTeams ?? mon?.finalizedEvaluations ?? 0;

    const subsList = liveState.submissions || [];
    const awaitingFromList = subsList.filter(s => ['Submitted', 'Under Review', 'Revision Required'].includes(s.status)).length;
    const awaitingReview = mon?.awaitingReviewTeams ?? awaitingFromList;
    const approvedCount = mon?.approvedTeams ?? subsList.filter(s => s.status === 'Approved').length;
    const pendingSubmissions = mon
      ? Math.max(0, totalTeams - approvedCount)
      : Math.max(0, totalTeams - cp);

    const setText = (id, v) => {
      const el = document.getElementById(id);
      if (el) el.textContent = v;
    };

    // Primary 6 Finexy KPI Cards
    setText('kpiTotalStudents', totalStudents.toLocaleString());
    setText('kpiStudentsSub', `${deptCount || 0} Depts · Roster`);
    setText('kpiTotalTeams', totalTeams.toLocaleString());
    setText('kpiTeamsSplitPill', `${val.t7}×7 · ${val.t6}×6 Games`);
    setText('kpiTotalGames', totalGames.toLocaleString());
    setText('kpiGamesAllocPill', `${allocG.toLocaleString()} allocated (${totalG ? Math.round((allocG / totalG) * 100) : 0}%)`);
    setText('kpiActiveProjects', activeProjects.toLocaleString());
    setText('kpiActiveProjectsPill', ghStats ? `${ghStats.teamsWithGitHub || 0} GitHub linked` : `${ip} active · ${cp} done`);
    setText('kpiPendingSubmissions', pendingSubmissions.toLocaleString());
    setText('kpiPendingSubPill', mon ? `${awaitingReview} review · ${approvedCount} approved` : `${ns} not started`);
    setText('kpiCompletedEvaluations', completedEvals.toLocaleString());
    setText('kpiEvalAvgPill', evalStats ? `Avg ${evalStats.averageScore ?? 0} · ${evalStats.pendingTeams ?? 0} pending` : 'Rubric finalized');

    // Legacy / Secondary Strip IDs preserved
    setText('kpiTotalMentors', totalMentors);
    setText('kpiAssignedGames', allocG);
    setText('kpiUnassignedGames', Math.max(0, totalG - allocG));
    setText('kpiPublishedCount', pubG);
    setText('kpiPendingCount', pendG);
    setText('kpiProgNotStarted', mon?.notStartedTeams ?? ns);
    setText('kpiProgInProgress', mon?.inDevelopmentTeams ?? ip);
    setText('kpiProgCompleted', mon?.approvedTeams ?? cp);
    setText('kpiTeams6', val.t6);
    setText('kpiTeams7', val.t7);
    setText('kpiCompletionPct', totalG ? Math.round((allocG / totalG) * 100) + '%' : '0%');

    const valEl = document.getElementById('kpiValidationStatus');
    if (valEl) {
      valEl.textContent = val.allPassed ? 'PASSED' : 'Incomplete';
      valEl.style.color = val.allPassed ? '#10B981' : '#FF6B00';
    }

    const pubBadge = document.getElementById('adminPubBadge');
    if (pubBadge) {
      pubBadge.textContent = st?.settings?.published ? 'Published' : 'Draft';
      pubBadge.className = `badge ${st?.settings?.published ? 'badge-green' : 'badge-blue'}`;
    }
    const lockBadge = document.getElementById('adminLockBadge');
    if (lockBadge) {
      lockBadge.textContent = st?.settings?.locked ? 'Locked' : 'Unlocked';
      lockBadge.className = `badge ${st?.settings?.locked ? 'badge-green' : 'badge-amber'}`;
    }
  }

  function renderCharts(stats) {
    if (!window.Chart) return;
    const p = palette();
    const { val, teams, games, ns, ip, cp } = stats;
    const mon = liveState.monOverview?.overview || null;

    const baseAxes = {
      x: { grid: { display: false }, ticks: { color: p.muted, font: { size: 11 } } },
      y: { beginAtZero: true, grid: { color: p.grid }, ticks: { color: p.muted, font: { size: 11 }, precision: 0 } }
    };
    const baseDoughnutOpts = {
      responsive: true,
      maintainAspectRatio: false,
      cutout: '66%',
      plugins: { legend: { position: 'bottom', labels: { color: p.muted, boxWidth: 10, padding: 12, font: { size: 11 } } } }
    };

    const mkDoughnut = (id, labels, data, colors) => {
      const sum = data.reduce((a, b) => a + (Number(b) || 0), 0);
      makeChart(id, {
        type: 'doughnut',
        data: sum > 0
          ? { labels, datasets: [{ data, backgroundColor: colors, borderWidth: 0 }] }
          : { labels: ['No Data Yet'], datasets: [{ data: [1], backgroundColor: [p.slate], borderWidth: 0 }] },
        options: baseDoughnutOpts
      });
    };

    // 1. Team Participation (Smooth Circular Radar Chart)
    const partLabels = mon
      ? ['In Development', 'Submitted', 'Approved', 'Not Started']
      : ['In Progress', 'Completed', 'Not Started'];
    const partData = mon
      ? [mon.inDevelopmentTeams || 0, mon.submittedTeams || 0, mon.approvedTeams || 0, mon.notStartedTeams || 0]
      : [ip, cp, ns];
    const partSum = partData.reduce((a, b) => a + (Number(b) || 0), 0);
    const radarAxisDotsPlugin = {
      id: 'radarAxisDots',
      afterDraw(chart) {
        const scale = chart.scales?.r;
        if (!scale || !partLabels.length) return;
        const { ctx } = chart;
        ctx.save();
        for (let i = 0; i < partLabels.length; i++) {
          const pt = scale.getPointPositionForValue(i, scale.max);
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, 4, 0, Math.PI * 2);
          ctx.fillStyle = p.orange;
          ctx.fill();
        }
        ctx.restore();
      }
    };
    makeChart('chartStudentProgress', {
      type: 'radar',
      data: {
        labels: partLabels,
        datasets: [{
          label: 'Teams',
          data: partData,
          fill: true,
          tension: 0.45,
          backgroundColor: 'rgba(200, 138, 30, 0.22)',
          borderColor: p.orange,
          borderWidth: 2.5,
          pointRadius: 0,
          pointHoverRadius: 5,
          pointHoverBackgroundColor: p.orange
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        layout: { padding: 8 },
        scales: {
          r: {
            beginAtZero: true,
            grid: { circular: true, color: p.grid },
            angleLines: { color: p.grid },
            pointLabels: { color: p.ink, font: { size: 11, weight: '600' }, padding: 12 },
            ticks: { color: p.muted, backdropColor: 'transparent', font: { size: 10 }, maxTicksLimit: 4, precision: 0 }
          }
        },
        plugins: {
          legend: { display: false },
          tooltip: {
            callbacks: {
              label: (ctx) => {
                const v = Number(ctx.raw) || 0;
                const pct = partSum > 0 ? Math.round((v / partSum) * 100) : 0;
                return ` ${ctx.label}: ${v} teams (${pct}%)`;
              }
            }
          }
        }
      },
      plugins: [radarAxisDotsPlugin]
    });

    // 2. Project Submission Progress
    const subs = liveState.submissions || [];
    const subCounts = { Approved: 0, 'Under Review': 0, Submitted: 0, 'Revision Required': 0, Draft: 0, 'Not Submitted': 0 };
    if (subs.length > 0) {
      subs.forEach(s => {
        if (Object.prototype.hasOwnProperty.call(subCounts, s.status)) subCounts[s.status]++;
      });
      const subTeams = mon?.submittedTeams ?? new Set(subs.filter(s => s.status !== 'Draft').map(s => s.teamId)).size;
      subCounts['Not Submitted'] = Math.max(0, (mon?.totalTeams ?? teams.length) - subTeams);
    } else if (mon) {
      subCounts.Approved = mon.approvedTeams || 0;
      subCounts['Under Review'] = mon.awaitingReviewTeams || 0;
      subCounts['Not Submitted'] = Math.max(0, (mon.totalTeams || 0) - (mon.submittedTeams || 0));
    } else {
      subCounts['Not Submitted'] = ns + ip;
      subCounts.Submitted = cp;
    }
    makeChart('chartSubmissionProgress', {
      type: 'bar',
      data: {
        labels: Object.keys(subCounts),
        datasets: [{
          data: Object.values(subCounts),
          backgroundColor: [p.emerald, p.orange, p.black, p.amber, p.charcoal, p.slate],
          borderRadius: 8,
          maxBarThickness: 32
        }]
      },
      options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } }, scales: baseAxes }
    });

    // 3. Faculty Evaluation Progress
    const evalStats = liveState.evaluations?.stats || null;
    const evDone = evalStats?.evaluatedTeams ?? mon?.finalizedEvaluations ?? 0;
    const evDraft = evalStats?.draftCount ?? 0;
    const evPending = evalStats?.pendingTeams ?? mon?.pendingEvaluations ?? teams.length;
    mkDoughnut('chartEvalProgress', ['Finalized', 'Draft', 'Pending'], [evDone, evDraft, evPending], [p.orange, p.black, p.slate]);

    // 4. GitHub Contribution Activity
    const gh = liveState.github;
    const ghActs = gh?.activities || [];
    if (ghActs.length > 0) {
      const byDay = new Map();
      ghActs.forEach(a => {
        const day = a.occurredAt ? new Date(a.occurredAt).toISOString().slice(0, 10) : 'Unknown';
        byDay.set(day, (byDay.get(day) || 0) + 1);
      });
      const days = [...byDay.entries()].sort((a, b) => a[0].localeCompare(b[0])).slice(-14);
      makeChart('chartGitHubActivity', {
        type: 'bar',
        data: {
          labels: days.map(d => d[0].slice(5)),
          datasets: [{ label: 'Events', data: days.map(d => d[1]), backgroundColor: p.orange, borderRadius: 8, maxBarThickness: 36 }]
        },
        options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } }, scales: baseAxes }
      });
    } else {
      const ghs = gh?.stats || {};
      makeChart('chartGitHubActivity', {
        type: 'bar',
        data: {
          labels: ['Allocated Games', 'Connected Repos', 'Unlinked Repos', 'Teams w/ GitHub', 'Total Events'],
          datasets: [{
            data: [
              ghs.totalAllocatedGames ?? stats.allocG,
              ghs.totalConnectedRepositories ?? 0,
              ghs.unlinkedGameRepositories ?? stats.allocG,
              ghs.teamsWithGitHub ?? (mon?.githubConnectedTeams || 0),
              ghs.totalEvents ?? (mon?.totalGitHubEvents || 0)
            ],
            backgroundColor: [p.black, p.emerald, p.orange, p.orangeSoft, p.charcoal],
            borderRadius: 8,
            maxBarThickness: 42
          }]
        },
        options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } }, scales: baseAxes }
      });
    }

    // 5. Allocation Split (7 vs 6 Games)
    mkDoughnut('chartAllocDist', ['7-Game Teams', '6-Game Teams'], [val.t7, val.t6], [p.orange, p.black]);

    // 6. Games by Genre (Top 12)
    const genres = {};
    games.forEach(g => { genres[g.genre] = (genres[g.genre] || 0) + 1; });
    const topG = Object.entries(genres).sort((a, b) => b[1] - a[1]).slice(0, 12);
    makeChart('chartGenre', {
      type: 'bar',
      data: {
        labels: topG.map(x => x[0]),
        datasets: [{ data: topG.map(x => x[1]), backgroundColor: p.orange, borderRadius: 6, maxBarThickness: 28 }]
      },
      options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } }, scales: baseAxes }
    });

    // 7. Department Teams
    const dTeams = {};
    teams.forEach(t => { dTeams[t.department] = (dTeams[t.department] || 0) + 1; });
    makeChart('chartDeptTeams', {
      type: 'bar',
      data: {
        labels: Object.keys(dTeams),
        datasets: [{ data: Object.values(dTeams), backgroundColor: p.black, borderRadius: 6, maxBarThickness: 32 }]
      },
      options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } }, scales: baseAxes }
    });

    // 8. Difficulty
    const diffs = { Easy: 0, Medium: 0, Hard: 0 };
    games.forEach(g => { diffs[g.difficulty] = (diffs[g.difficulty] || 0) + 1; });
    mkDoughnut('chartDifficulty', Object.keys(diffs), Object.values(diffs), [p.slate, p.orange, p.black]);

    // 9. Mentor Teams
    const mTeams = {};
    teams.forEach(t => { const m = t.facultyMentor || 'Unassigned'; mTeams[m] = (mTeams[m] || 0) + 1; });
    const topM = Object.entries(mTeams).sort((a, b) => b[1] - a[1]);
    makeChart('chartMentorTeams', {
      type: 'bar',
      data: {
        labels: topM.map(x => x[0]),
        datasets: [{ data: topM.map(x => x[1]), backgroundColor: p.orangeSoft, borderRadius: 6, maxBarThickness: 24 }]
      },
      options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } }, scales: baseAxes }
    });
  }

  function buildActivitiesFeed() {
    const st = getAppState();
    const teams = st?.teams || [];
    const gamesMap = new Map((st?.games || []).map(g => [g.gameId, g]));
    const teamMap = new Map(teams.map(t => [t.teamId || t.teamNumber, t]));
    const firstGameByTeam = new Map();
    const allocs = (st?.publishedAllocations?.length ? st.publishedAllocations : st?.allocations) || [];
    allocs.forEach(a => {
      const tid = a.teamId || a.teamNumber;
      if (!firstGameByTeam.has(tid)) firstGameByTeam.set(tid, a.gameId);
    });

    const rows = [];
    const gameLabel = (gid, tid) => {
      const id = gid || firstGameByTeam.get(tid);
      if (!id) return '—';
      const g = gamesMap.get(id);
      return g ? `${id} · ${g.title}` : id;
    };

    // 1. Live submissions
    (liveState.submissions || []).forEach(s => {
      const t = teamMap.get(s.teamId) || {};
      const ts = s.submittedAt || s.updatedAt || s.createdAt || '';
      rows.push({
        teamId: s.teamId,
        studentName: t.leaderName || s.teamId,
        dept: t.department || '',
        activity: `Project Submission v${s.version}: ${s.projectTitle || 'Untitled'}`,
        source: 'Submission',
        game: gameLabel(s.gameId, s.teamId),
        status: s.status || 'Submitted',
        updatedAt: ts,
        sortTs: ts ? new Date(ts).getTime() : 0
      });
    });

    // 2. Live GitHub events
    (liveState.github?.activities || []).forEach(a => {
      const t = teamMap.get(a.teamId) || {};
      const ts = a.occurredAt || a.createdAt || '';
      rows.push({
        teamId: a.teamId,
        studentName: t.leaderName || a.actorLogin || a.teamId,
        dept: t.department || '',
        activity: `GitHub ${a.eventType || 'event'}: ${a.summary || ''}`,
        source: 'GitHub',
        game: gameLabel(a.gameId, a.teamId),
        status: 'GitHub',
        updatedAt: ts,
        sortTs: ts ? new Date(ts).getTime() : 0
      });
    });

    // 3. Monitoring team snapshots (real operational / faculty states)
    if (liveState.monTeams.length > 0) {
      liveState.monTeams.forEach(r => {
        const ts = r.lastActivityAt || r.lastFacultyUpdate || '';
        const actSummary = r.githubConnected
          ? `Op ${r.operationalCompletionPct}% · ${r.githubReposCount || 0} repo(s), ${r.tasks?.completed || 0}/${r.tasks?.total || 0} tasks`
          : `Op ${r.operationalCompletionPct}% · Faculty: ${r.facultyProgressStatus || 'Not Started'}`;
        rows.push({
          teamId: r.teamId,
          studentName: r.leaderName || r.teamId,
          dept: r.department || '',
          activity: actSummary,
          source: 'Monitoring',
          game: gameLabel(r.githubRepos?.[0]?.gameId, r.teamId),
          status: r.submissionStatus !== 'None' ? r.submissionStatus : (r.facultyProgressStatus === 'Not Started' && r.operationalCompletionPct > 0 ? 'In Progress' : (r.facultyProgressStatus || 'Not Started')),
          updatedAt: ts,
          sortTs: ts ? new Date(ts).getTime() : 0
        });
      });
    } else {
      // Offline / local fallback from real AppState
      (st?.progressHistory || []).slice(0, 40).forEach(h => {
        const t = teamMap.get(h.teamId) || {};
        rows.push({
          teamId: h.teamId,
          studentName: t.leaderName || h.teamId,
          dept: t.department || '',
          activity: `Progress updated: ${h.previousStatus || '—'} → ${h.newStatus} (${h.newPct}%)`,
          source: 'Progress',
          game: gameLabel('', h.teamId),
          status: h.newStatus === 'Development In Progress' ? 'In Progress' : (h.newStatus || 'In Progress'),
          updatedAt: h.updatedAt || '',
          sortTs: h.updatedAt ? new Date(h.updatedAt).getTime() : 0
        });
      });

      teams.slice(0, 60).forEach(t => {
        const tid = t.teamId || t.teamNumber;
        const p = st?.teamProgress?.[tid] || { status: 'Not Started', pct: 0, updatedAt: '' };
        rows.push({
          teamId: tid,
          studentName: t.leaderName,
          dept: t.department || '',
          activity: `Team ${tid} · Mentor: ${t.facultyMentor || 'Unassigned'} (${p.pct || 0}%)`,
          source: 'Team',
          game: gameLabel('', tid),
          status: p.status || 'Not Started',
          updatedAt: p.updatedAt || '',
          sortTs: p.updatedAt ? new Date(p.updatedAt).getTime() : 0
        });
      });
    }

    activitiesCache = rows;
  }

  function statusBadgeClass(status) {
    const s = String(status || '').toLowerCase();
    if (s === 'approved' || s === 'completed') return 'badge-green';
    if (s === 'submitted' || s === 'under review') return 'badge-blue';
    if (s.includes('revision') || s.includes('progress') || s === 'planning' || s === 'testing') return 'badge-amber';
    if (s === 'rejected') return 'badge-rose';
    if (s === 'github') return 'badge-purple';
    return 'badge-slate';
  }

  function renderActivities(page = 1) {
    currentActPage = page;
    const tbody = document.getElementById('adminRecentActivitiesTbody');
    const pagEl = document.getElementById('adminRecentActivitiesPagination');
    if (!tbody) return;

    const q = (document.getElementById('recentActSearch')?.value || '').trim().toLowerCase();
    const filter = document.getElementById('recentActFilter')?.value || '';
    const sort = document.getElementById('recentActSort')?.value || 'recent';

    let list = activitiesCache.filter(item => {
      if (q) {
        const hay = `${item.teamId} ${item.studentName} ${item.dept} ${item.activity} ${item.game} ${item.status}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      if (filter) {
        if (filter === 'In Progress') {
          if (!['In Progress', 'Planning', 'Development In Progress', 'Testing'].includes(item.status)) return false;
        } else if (item.status !== filter) {
          return false;
        }
      }
      return true;
    });

    if (sort === 'team_asc') {
      list.sort((a, b) => (a.teamId || '').localeCompare(b.teamId || ''));
    } else if (sort === 'status') {
      list.sort((a, b) => (a.status || '').localeCompare(b.status || ''));
    } else {
      list.sort((a, b) => (b.sortTs || 0) - (a.sortTs || 0) || (a.teamId || '').localeCompare(b.teamId || ''));
    }

    const totalPages = Math.max(1, Math.ceil(list.length / actPageSize));
    const safePage = Math.min(Math.max(1, page), totalPages);
    const slice = list.slice((safePage - 1) * actPageSize, safePage * actPageSize);

    tbody.innerHTML = slice.map(r => {
      const dateStr = r.updatedAt ? new Date(r.updatedAt).toLocaleString() : '—';
      const tidEsc = Utils.escapeHtml(r.teamId || '');
      const inspectAction = Utils.getApiBase() !== null && window.WorkspaceModule?.openInspectModal
        ? `WorkspaceModule.openInspectModal('${tidEsc}', true)`
        : `TeamManager.openEdit('${tidEsc}')`;
      return `
        <tr>
          <td>
            <div class="fx-team-cell">
              <div class="fx-team-avatar mono">${tidEsc.slice(0, 4)}</div>
              <div style="min-width:0;">
                <div style="font-weight:600;">${Utils.escapeHtml(r.studentName)}</div>
                <div class="text-xs text-muted mono">${tidEsc}${r.dept ? ` · ${Utils.escapeHtml(r.dept)}` : ''}</div>
              </div>
            </div>
          </td>
          <td class="text-sm">${Utils.escapeHtml(r.activity)}</td>
          <td class="text-xs text-muted">${Utils.escapeHtml(r.game)}</td>
          <td><span class="badge ${statusBadgeClass(r.status)}">${Utils.escapeHtml(r.status)}</span></td>
          <td class="text-xs text-muted">${Utils.escapeHtml(dateStr)}</td>
          <td>
            <button type="button" class="btn btn-secondary btn-sm" onclick="${inspectAction}">Inspect</button>
          </td>
        </tr>
      `;
    }).join('') || `<tr><td colspan="6" class="text-muted">No matching activity records found.</td></tr>`;

    if (pagEl) {
      pagEl.innerHTML = `
        <span class="text-xs text-muted">Showing ${slice.length} of ${list.length} records</span>
        <div class="flex-center">
          <button type="button" class="btn btn-secondary btn-sm" ${safePage <= 1 ? 'disabled' : ''} onclick="AdminDashboardModule.renderActivities(${safePage - 1})">Prev</button>
          <span class="text-xs text-muted">Page ${safePage}/${totalPages}</span>
          <button type="button" class="btn btn-secondary btn-sm" ${safePage >= totalPages ? 'disabled' : ''} onclick="AdminDashboardModule.renderActivities(${safePage + 1})">Next</button>
        </div>
      `;
    }
  }

  function renderRiskAlerts() {
    const listEl = document.getElementById('adminRiskAlertsList');
    const countEl = document.getElementById('adminRiskAlertsCount');
    const risks = Array.isArray(liveState.risks) ? liveState.risks : [];
    if (countEl) countEl.textContent = String(risks.length);
    if (!listEl) return;

    if (!risks.length) {
      listEl.innerHTML = '<div class="text-xs text-muted" style="padding:0.75rem;">No automated risk alerts detected.</div>';
      return;
    }

    listEl.innerHTML = risks.slice(0, 12).map(r => {
      const sev = String(r.severity || r.riskLevel || 'Medium').toLowerCase();
      const badgeCls = sev === 'high' || sev === 'critical' ? 'badge-rose' : sev === 'low' ? 'badge-green' : 'badge-amber';
      const tid = Utils.escapeHtml(r.teamId || '');
      return `
        <div class="fx-risk-item">
          <div style="min-width:0;">
            <div class="flex-center" style="gap:0.4rem;flex-wrap:wrap;">
              <span class="badge ${badgeCls}">${Utils.escapeHtml(r.severity || r.riskLevel || 'Medium')}</span>
              <strong class="mono text-xs">${tid}</strong>
              <span class="text-xs text-muted">${Utils.escapeHtml(r.department || '')}</span>
            </div>
            <div class="text-xs text-muted mt-1">${Utils.escapeHtml(r.reason || r.summary || r.message || 'Attention required')}</div>
          </div>
          ${tid ? `<button type="button" class="btn btn-secondary btn-sm" onclick="TeamIntelligenceModule.open('${tid}', { roleHint: 'admin' })">Intelligence</button>` : ''}
        </div>
      `;
    }).join('');
  }

  function openFilteredTeams(filterPreset = {}) {
    if (window.AdminUI?.switchTab) AdminUI.switchTab('teams');
    const setVal = (id, val) => {
      const el = document.getElementById(id);
      if (el && val !== undefined) el.value = val;
    };
    setVal('adminTeamDeptFilter', filterPreset.department || '');
    setVal('adminTeamYearFilter', filterPreset.year || '');
    setVal('adminTeamSectionFilter', filterPreset.section || '');
    setVal('adminTeamMentorFilter', filterPreset.mentor || '');
    setVal('adminTeamStatusFilter', filterPreset.status || '');
    setVal('adminTeamGithubFilter', filterPreset.github || '');
    setVal('adminTeamSubmissionFilter', filterPreset.submission || '');
    setVal('adminTeamEvalFilter', filterPreset.evaluation || '');
    if (window.TeamManager?.render) TeamManager.render(1);
  }

  function getCachedData() {
    return liveState;
  }

  function renderProAnalytics(stats) {
    const st = getAppState();
    const { teams, totalG, allocG, ip, cp } = stats;
    const mon = liveState.monOverview?.overview || null;
    const ghStats = liveState.github?.stats || null;
    const evalStats = liveState.evaluations?.stats || null;
    const totalTeams = Math.max(1, mon?.totalTeams ?? teams.length);

    const funnelEl = document.getElementById('adminAnalyticsFunnel');
    if (funnelEl) {
      const allocTeams = teams.length;
      const ghLinked = ghStats?.connectedTeams ?? mon?.githubConnectedTeams ?? 0;
      const activeTeams = mon?.activeTeams ?? (ip + cp);
      const submitted = mon?.submittedTeams ?? (liveState.submissions || []).filter(s => s.status !== 'Draft').length;
      const approved = mon?.approvedTeams ?? (liveState.submissions || []).filter(s => s.status === 'Approved').length;
      const evaluated = evalStats?.evaluatedTeams ?? mon?.finalizedEvaluations ?? 0;
      const stages = [
        { label: 'Teams Allocated', val: allocTeams, max: totalTeams },
        { label: 'GitHub Linked', val: ghLinked, max: totalTeams },
        { label: 'Active Development', val: activeTeams, max: totalTeams },
        { label: 'Submitted Projects', val: submitted, max: totalTeams },
        { label: 'Approved Projects', val: approved, max: totalTeams },
        { label: 'Evaluated & Scored', val: evaluated, max: totalTeams }
      ];
      funnelEl.innerHTML = stages.map(s => {
        const pct = Math.min(100, Math.round((Number(s.val || 0) / s.max) * 100));
        return `
          <div class="adm-funnel-row">
            <div class="adm-funnel-head"><span>${s.label}</span><span class="mono">${s.val} (${pct}%)</span></div>
            <div class="adm-funnel-track"><div class="adm-funnel-fill" style="width:${pct}%;"></div></div>
          </div>`;
      }).join('');
    }

    if (window.Chart && document.getElementById('chartDeptHealthPie')) {
      const p = palette();
      const deptMap = new Map();
      teams.forEach(t => {
        const d = t.department || 'Other';
        if (!deptMap.has(d)) deptMap.set(d, { dept: d, teams: 0, active: 0, pctSum: 0 });
        const rec = deptMap.get(d);
        rec.teams += 1;
        const tp = (st?.teamProgress && st.teamProgress[t.teamId]) || { status: t.progressStatus || 'Not Started', pct: t.completionPct || 0 };
        if (tp.status !== 'Not Started' || Number(tp.pct) > 0) rec.active += 1;
        rec.pctSum += Number(tp.pct || 0);
      });
      const depts = Array.from(deptMap.values()).sort((a, b) => b.teams - a.teams);
      const pieColors = [p.orange, p.orangeSoft, p.black, p.charcoal, p.emerald, p.amber];
      makeChart('chartDeptHealthPie', {
        type: 'pie',
        data: {
          labels: depts.map(d => `${d.dept} (${Math.round((d.active / Math.max(1, d.teams)) * 100)}% active)`),
          datasets: [{
            data: depts.map(d => d.teams),
            backgroundColor: depts.map((_, i) => pieColors[i % pieColors.length]),
            borderColor: document.documentElement.classList.contains('dark') ? '#17171C' : '#FFFFFF',
            borderWidth: 3,
            hoverOffset: 8
          }]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: {
            legend: { position: 'bottom', labels: { color: p.muted, boxWidth: 11, padding: 12, font: { size: 11 } } },
            tooltip: {
              callbacks: {
                label: (ctx) => {
                  const d = depts[ctx.dataIndex];
                  const avg = d ? Math.round(d.pctSum / Math.max(1, d.teams)) : 0;
                  const actPct = d ? Math.round((d.active / Math.max(1, d.teams)) * 100) : 0;
                  return ` ${d?.dept}: ${ctx.raw} teams · ${actPct}% active · Avg ${avg}%`;
                }
              }
            }
          }
        }
      });
    }
  }

  function renderAll() {
    syncProfileHeader();
    const valEngine = getValidation();
    const val = valEngine ? valEngine.validateAll() : { t6: 0, t7: 0, allPassed: false };
    const stats = computeLocalStats(val);
    renderKpis(stats);
    renderProAnalytics(stats);
    renderCharts(stats);
    renderRiskAlerts();
    buildActivitiesFeed();
    renderActivities(currentActPage);
    if (window.lucide) lucide.createIcons();
  }

  function onOverviewRendered() {
    renderAll();
    refreshLive(false);
  }

  return {
    syncProfileHeader,
    onOverviewRendered,
    refreshLive,
    renderActivities,
    toggleNotifPopover,
    toggleProfileDropdown,
    closeDropdowns,
    toggleMobileSidebar,
    closeMobileSidebar,
    handleGlobalSearch,
    openTeamFromSearch,
    openMentorFromSearch,
    openFilteredTeams,
    getCachedData
  };
})();
