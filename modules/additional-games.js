'use strict';

window.AdditionalGamesModule = (() => {
  let stats = null;
  let activeSubTab = 'overview'; // overview | teams | extras | preview | verify
  let lastPreview = null;
  let lastVerify = null;
  let teamsCache = [];
  let extrasCache = [];
  let extrasGenres = [];
  let teamFilterQ = '';
  let teamFilterStatus = '';
  let extrasFilterQ = '';
  let extrasFilterGenre = '';
  let extrasFilterDiff = '';

  const esc = (v) => window.Utils?.escapeHtml ? Utils.escapeHtml(String(v ?? '')) : String(v ?? '');
  const diffCls = (d) => window.Utils?.diffBadgeClass ? Utils.diffBadgeClass(d) : 'badge-slate';

  function getContainer() {
    return document.getElementById('adminAdditionalGamesContent');
  }

  async function load(subTab) {
    if (subTab) activeSubTab = subTab;
    const el = getContainer();
    if (!el) return;
    el.innerHTML = '<div class="surface-card" style="padding:1.25rem;"><div class="text-sm text-muted">Loading Additional Game Management data…</div></div>';
    try {
      const data = await ApiClient.get('/api/admin/additional-games/stats', { roleHint: 'admin' });
      stats = data.stats;
      if (activeSubTab === 'teams') {
        const tData = await ApiClient.get(`/api/admin/additional-games/teams?q=${encodeURIComponent(teamFilterQ)}&status=${encodeURIComponent(teamFilterStatus)}`, { roleHint: 'admin' });
        teamsCache = tData.teams || [];
      } else if (activeSubTab === 'extras') {
        const eData = await ApiClient.get(`/api/admin/additional-games/extras?limit=100&q=${encodeURIComponent(extrasFilterQ)}&genre=${encodeURIComponent(extrasFilterGenre)}&difficulty=${encodeURIComponent(extrasFilterDiff)}`, { roleHint: 'admin' });
        extrasCache = eData.items || [];
        extrasGenres = eData.genres || [];
      }
      render();
    } catch (err) {
      el.innerHTML = `<div class="alert-box alert-danger">${esc(err.message || 'Failed to load Additional Game Management.')}</div>`;
    }
  }

  function renderKpis() {
    if (!stats) return '';
    const cards = [
      ['Total Existing Games', stats.totalExistingGames, ''],
      ['Additional Imported', stats.totalAdditionalGamesImported, 'badge-blue'],
      ['Total Teams', stats.totalTeams, ''],
      ['Orig. 6-Game Teams', stats.teamsOriginally6, ''],
      ['Orig. 7-Game Teams', stats.teamsOriginally7, ''],
      ['Additional Required', stats.totalAdditionalGamesRequired, 'amber'],
      ['Additional Allocated', stats.totalAdditionalGamesAllocated, 'emerald'],
      ['Total Allocated', stats.totalGamesAllocatedAcrossAllTeams, 'gold'],
      ['Remaining Extras', stats.remainingExtras, 'purple'],
      ['Teams With 10/10', `${stats.teamsWith10Of10} / ${stats.totalTeams}`, 'emerald'],
      ['Incomplete Allocations', stats.incompleteAllocations, stats.incompleteAllocations > 0 ? 'rose' : 'emerald'],
      ['Duplicate Allocations', stats.duplicateAllocationCount, stats.duplicateAllocationCount > 0 ? 'rose' : 'emerald']
    ];
    return `
      <div class="ag-kpi-grid mb-2">
        ${cards.map(([label, val, tone]) => `
          <div class="surface-card ag-kpi-card">
            <div class="text-xs text-muted">${esc(label)}</div>
            <div class="ag-kpi-val ${tone ? `tone-${tone}` : ''}">${esc(val)}</div>
          </div>
        `).join('')}
      </div>
    `;
  }

  function renderControls() {
    return `
      <div class="surface-card mb-2" style="padding:1rem;">
        <div class="flex-between mb-1" style="flex-wrap:wrap; gap:0.5rem;">
          <div>
            <h3 class="text-sm" style="margin:0;">Additional Game Controls</h3>
            <div class="text-xs text-muted">Original allocations remain completely unchanged. Every team targets 10/10 games.</div>
          </div>
          <div class="flex-center" style="gap:0.45rem; flex-wrap:wrap;">
            <button type="button" class="btn btn-primary btn-sm" onclick="AdditionalGamesModule.importBundled()">Import 1,250 Games (Server)</button>
            <label class="btn btn-secondary btn-sm" style="cursor:pointer;">
              <i data-lucide="upload" width="14"></i> Upload .xlsx
              <input type="file" accept=".xlsx,.xls" style="display:none;" onchange="AdditionalGamesModule.handleExcelImport(event)" />
            </label>
          </div>
        </div>
        <div class="flex-center" style="flex-wrap:wrap; gap:0.5rem; margin-top:0.65rem;">
          <button type="button" class="btn btn-secondary btn-sm" onclick="AdditionalGamesModule.previewAllocation()">Preview Allocation</button>
          <button type="button" class="btn btn-primary btn-sm" onclick="AdditionalGamesModule.runAutoAllocation()">Automatically Allocate Games</button>
          <button type="button" class="btn btn-secondary btn-sm" onclick="AdditionalGamesModule.load('teams')">View Team-wise Allocation</button>
          <button type="button" class="btn btn-secondary btn-sm" onclick="AdditionalGamesModule.load('extras')">View Extras (${stats?.remainingExtras ?? 0})</button>
          <button type="button" class="btn btn-secondary btn-sm" onclick="AdditionalGamesModule.exportReport()">Export Allocation Report</button>
          <button type="button" class="btn btn-secondary btn-sm" onclick="AdditionalGamesModule.verifyIntegrity()">Verify Allocation Integrity</button>
        </div>
      </div>
    `;
  }

  function renderPreviewSection() {
    if (!lastPreview) {
      return '<div class="alert-box alert-info">Click <strong>Preview Allocation</strong> to simulate a balanced, duplicate-free allocation before writing to the database.</div>';
    }
    if (!lastPreview.ok) {
      return `<div class="alert-box alert-danger">${esc(lastPreview.error || 'Preview failed.')}</div>`;
    }
    const plan = lastPreview.plan || {};
    if (plan.alreadyComplete) {
      return '<div class="alert-box alert-info">All eligible teams already have <strong>10/10</strong> allocated games. Running allocation again will not create duplicates.</div>';
    }
    return `
      <div class="surface-card" style="padding:1rem;">
        <div class="flex-between mb-2" style="flex-wrap:wrap; gap:0.5rem;">
          <div>
            <h3 class="text-sm" style="margin:0;">Dry-Run Allocation Preview (Not Yet Committed)</h3>
            <div class="text-xs text-muted">Will allocate <strong>${plan.totalNeeded}</strong> unique games from <strong>${plan.availableExtras}</strong> available Extras → <strong>${plan.projectedRemainingExtras}</strong> remaining in Extras.</div>
          </div>
          <button type="button" class="btn btn-primary btn-sm" onclick="AdditionalGamesModule.runAutoAllocation()">Commit Allocation Now</button>
        </div>
        <div class="table-wrap">
          <table>
            <thead><tr><th>Team</th><th>Department</th><th>Original</th><th>Adding</th><th>Projected Total</th><th>Previewed Game IDs</th></tr></thead>
            <tbody>
              ${(plan.teamSummaries || []).slice(0, 100).map(t => `
                <tr>
                  <td class="mono"><strong>${esc(t.teamId)}</strong></td>
                  <td>${esc(t.department)}</td>
                  <td class="mono">${t.originalCount}</td>
                  <td class="mono">+${t.addingCount}</td>
                  <td><span class="badge ${t.projectedTotal === 10 ? 'badge-green' : 'badge-amber'} mono">${t.projectedTotal}/10</span></td>
                  <td class="mono text-xs">${t.games.map(g => `${esc(g.gameId)}`).join(', ')}</td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      </div>
    `;
  }

  function renderTeamsSection() {
    return `
      <div class="surface-card" style="padding:1rem;">
        <div class="flex-between mb-2" style="flex-wrap:wrap; gap:0.5rem;">
          <h3 class="text-sm" style="margin:0;">Team-wise Allocation (${teamsCache.length})</h3>
          <div class="flex-center" style="gap:0.45rem; flex-wrap:wrap;">
            <input type="search" class="form-control" style="max-width:220px;" placeholder="Search team or Game ID…" value="${esc(teamFilterQ)}" oninput="AdditionalGamesModule.setTeamFilter(this.value, null)" />
            <select class="form-control" style="max-width:170px;" onchange="AdditionalGamesModule.setTeamFilter(null, this.value)">
              <option value="" ${teamFilterStatus === '' ? 'selected' : ''}>All Statuses</option>
              <option value="complete" ${teamFilterStatus === 'complete' ? 'selected' : ''}>10/10 Complete</option>
              <option value="incomplete" ${teamFilterStatus === 'incomplete' ? 'selected' : ''}>Incomplete (&lt;10)</option>
              <option value="flagged" ${teamFilterStatus === 'flagged' ? 'selected' : ''}>Flagged Original Count</option>
            </select>
          </div>
        </div>
        <div class="table-wrap">
          <table>
            <thead><tr><th>Team</th><th>Leader</th><th>Dept</th><th>Original</th><th>Additional</th><th>Total</th><th>Additional Game IDs</th></tr></thead>
            <tbody>
              ${teamsCache.map(t => `
                <tr>
                  <td class="mono"><strong>${esc(t.teamId)}</strong>${t.flagged ? ' <span class="badge badge-rose">FLAG</span>' : ''}</td>
                  <td>${esc(t.leaderName)}</td>
                  <td>${esc(t.department)}</td>
                  <td class="mono">${t.originalCount}</td>
                  <td class="mono">${t.additionalCount}</td>
                  <td><span class="badge ${t.totalCount === 10 ? 'badge-green' : 'badge-amber'} mono">${t.totalCount}/10</span></td>
                  <td class="mono text-xs">${(t.additionalGameIds || []).map(esc).join(', ') || '—'}</td>
                </tr>
              `).join('') || '<tr><td colspan="7" class="text-muted">No matching teams found.</td></tr>'}
            </tbody>
          </table>
        </div>
      </div>
    `;
  }

  function renderExtrasSection() {
    return `
      <div class="surface-card" style="padding:1rem;">
        <div class="flex-between mb-2" style="flex-wrap:wrap; gap:0.5rem;">
          <div>
            <h3 class="text-sm" style="margin:0;">Extras — Unallocated Reserve Games (${stats?.remainingExtras ?? 0} total)</h3>
            <div class="text-xs text-muted">Strictly Admin-only. Hidden from Students, Team Leaders, Mentors, HODs, and Observers.</div>
          </div>
          <div class="flex-center" style="gap:0.45rem; flex-wrap:wrap;">
            <input type="search" class="form-control" style="max-width:200px;" placeholder="Search Extras…" value="${esc(extrasFilterQ)}" oninput="AdditionalGamesModule.setExtrasFilter(this.value, null, null)" />
            <select class="form-control" style="max-width:150px;" onchange="AdditionalGamesModule.setExtrasFilter(null, this.value, null)">
              <option value="">All Genres</option>
              ${extrasGenres.map(g => `<option value="${esc(g)}" ${extrasFilterGenre === g ? 'selected' : ''}>${esc(g)}</option>`).join('')}
            </select>
            <select class="form-control" style="max-width:135px;" onchange="AdditionalGamesModule.setExtrasFilter(null, null, this.value)">
              <option value="">All Difficulty</option>
              <option value="Easy" ${extrasFilterDiff === 'Easy' ? 'selected' : ''}>Easy</option>
              <option value="Medium" ${extrasFilterDiff === 'Medium' ? 'selected' : ''}>Medium</option>
              <option value="Hard" ${extrasFilterDiff === 'Hard' ? 'selected' : ''}>Hard</option>
            </select>
          </div>
        </div>
        <div class="table-wrap">
          <table>
            <thead><tr><th>Game ID</th><th>Title</th><th>Genre</th><th>Difficulty</th><th>Core Mechanic</th><th>Actions</th></tr></thead>
            <tbody>
              ${extrasCache.map(g => `
                <tr>
                  <td class="mono"><span class="badge badge-purple">${esc(g.gameId)}</span></td>
                  <td><strong>${esc(g.title)}</strong></td>
                  <td><span class="badge badge-blue">${esc(g.genre)}</span></td>
                  <td><span class="badge ${diffCls(g.difficulty)}">${esc(g.difficulty)}</span></td>
                  <td class="text-xs">${esc(g.coreMechanic || g.description || '—').slice(0, 80)}</td>
                  <td class="flex-center" style="gap:0.35rem;">
                    <button type="button" class="btn btn-secondary btn-sm" onclick="AdditionalGamesModule.viewExtraDetail('${esc(g.gameId)}')">Details</button>
                    <button type="button" class="btn btn-primary btn-sm" onclick="AdditionalGamesModule.promptManualAssign('${esc(g.gameId)}', '${esc(g.title)}')">Assign</button>
                  </td>
                </tr>
              `).join('') || '<tr><td colspan="6" class="text-muted">No unallocated Extras games found.</td></tr>'}
            </tbody>
          </table>
        </div>
      </div>
    `;
  }

  function renderVerifySection() {
    if (!lastVerify) return '<div class="alert-box alert-info">Click <strong>Verify Allocation Integrity</strong> to run all database validation checks.</div>';
    const entries = Object.entries(lastVerify.checks || {});
    return `
      <div class="surface-card" style="padding:1rem;">
        <div class="flex-between mb-2">
          <h3 class="text-sm" style="margin:0;">Database Integrity Report</h3>
          <span class="badge ${lastVerify.ok ? 'badge-green' : 'badge-rose'}">${lastVerify.ok ? 'ALL CHECKS PASSED' : 'ISSUES DETECTED'}</span>
        </div>
        <div class="grid-2" style="gap:0.5rem;">
          ${entries.map(([k, ok]) => `
            <div style="padding:0.55rem 0.75rem; border:1px solid var(--border-subtle); border-radius:8px; display:flex; justify-content:space-between; align-items:center;">
              <span class="text-xs mono">${esc(k)}</span>
              <span class="badge ${ok ? 'badge-green' : 'badge-rose'}">${ok ? 'PASS' : 'FAIL'}</span>
            </div>
          `).join('')}
        </div>
      </div>
    `;
  }

  function render() {
    const el = getContainer();
    if (!el) return;
    let body = '';
    if (activeSubTab === 'preview') body = renderPreviewSection();
    else if (activeSubTab === 'teams') body = renderTeamsSection();
    else if (activeSubTab === 'extras') body = renderExtrasSection();
    else if (activeSubTab === 'verify') body = renderVerifySection();
    else {
      body = `
        <div class="alert-box alert-info">
          Use the controls above to import <strong>1250_Extra_2D_Games_G1751-G3000.xlsx</strong> (worksheet: <code>1250 Extra Games</code>), preview the balanced distribution, commit atomically, inspect Extras, and verify integrity.
        </div>
      `;
    }
    el.innerHTML = `${renderKpis()}${renderControls()}${body}`;
    if (window.lucide) lucide.createIcons();
  }

  async function importBundled() {
    if (!confirm('Import all 1,250 additional games (G1751–G3000) from the validated server bundle into this database? Existing original games will NOT be modified.')) return;
    try {
      const res = await ApiClient.post('/api/admin/additional-games/import', { useBundled: true }, { roleHint: 'admin' });
      stats = res.stats;
      Utils.toast(`Imported ${res.importedCount} additional games (G1751–G3000)! Now click Preview Allocation or Automatically Allocate Games.`, 'success');
      render();
    } catch (err) {
      Utils.toast(err.message || 'Bundled import failed', 'error');
    }
  }

  async function handleExcelImport(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      if (!window.ExcelJS) throw new Error('ExcelJS library not loaded.');
      const buf = await file.arrayBuffer();
      const wb = new ExcelJS.Workbook();
      await wb.xlsx.load(buf);
      const ws = wb.getWorksheet('1250 Extra Games');
      if (!ws) {
        throw new Error(`Worksheet "1250 Extra Games" not found. Available sheets: ${wb.worksheets.map(w => w.name).join(', ')}`);
      }
      const normKey = (v) => String(v || '').toLowerCase().replace(/[^a-z0-9]+/g, '');
      let headerRow = 1;
      const colMap = {};
      for (let r = 1; r <= Math.min(10, ws.rowCount); r++) {
        const vals = [];
        ws.getRow(r).eachCell({ includeEmpty: false }, (cell, col) => {
          vals.push({ key: normKey(cell.value), col });
        });
        if (vals.some(v => v.key === 'gameid' || v.key === 'id') && vals.some(v => v.key.includes('title') || v.key.includes('name'))) {
          headerRow = r;
          vals.forEach(v => { colMap[v.key] = v.col; });
          break;
        }
      }
      const pick = (row, aliases, fallback = '') => {
        for (const a of aliases) {
          const c = colMap[normKey(a)];
          if (c) {
            const v = row.getCell(c).value;
            if (v !== null && v !== undefined && String(v).trim() !== '') return String(v.text ?? v).trim();
          }
        }
        return fallback;
      };
      const games = [];
      for (let r = headerRow + 1; r <= ws.rowCount; r++) {
        const row = ws.getRow(r);
        const gameId = pick(row, ['Game ID', 'GameID', 'ID']).toUpperCase();
        const title = pick(row, ['Title', 'Game Title', 'Game Name', 'Name']);
        if (!gameId || !title) continue;
        // Explicitly ignore Team ID and Game Slot columns
        games.push({
          gameId,
          title,
          genre: pick(row, ['Genre / Category', 'Genre', 'Category'], 'General'),
          difficulty: pick(row, ['Difficulty', 'Level'], 'Medium'),
          coreMechanic: pick(row, ['Core Mechanic', 'Mechanic']),
          description: pick(row, ['Game Description', 'Description', 'Summary']),
          objective: pick(row, ['Gameplay Objective', 'Objective', 'Goal']),
          level1Focus: pick(row, ['Level 1 Focus', 'Level 1', 'Level 1 Requirement', 'Level 1 Requirements']),
          level2Focus: pick(row, ['Level 2 Focus', 'Level 2', 'Level 2 Requirement', 'Level 2 Requirements']),
          implementation2D: pick(row, ['2D Implementation', 'Implementation 2D']),
          scope12Hour: pick(row, ['12-Hour Scope', '12 Hour Scope', 'Scope']),
          conceptOrigin: pick(row, ['Concept Origin / Status', 'Concept Origin']),
          originalRef: pick(row, ['Original File Reference', 'Original Ref']),
          uniquenessCheck: pick(row, ['Live Title Uniqueness Check', 'Uniqueness Check'])
        });
      }
      if (!games.length) throw new Error('No valid games found in "1250 Extra Games" worksheet.');
      const res = await ApiClient.post('/api/admin/additional-games/import', { games }, { roleHint: 'admin' });
      stats = res.stats;
      Utils.toast(`Imported ${res.importedCount} additional games successfully!`, 'success');
      render();
    } catch (err) {
      Utils.toast(err.message || 'Excel import failed', 'error');
    } finally {
      e.target.value = '';
    }
  }

  async function previewAllocation() {
    try {
      lastPreview = await ApiClient.get('/api/admin/additional-games/preview', { roleHint: 'admin' });
      stats = lastPreview.stats;
      activeSubTab = 'preview';
      render();
    } catch (err) {
      Utils.toast(err.message, 'error');
    }
  }

  async function runAutoAllocation() {
    if (!confirm('Run atomic Additional Games Allocation so every eligible team reaches 10/10 games? Existing original allocations will NOT be modified.')) return;
    try {
      const res = await ApiClient.post('/api/admin/additional-games/allocate', {}, { roleHint: 'admin' });
      stats = res.stats;
      lastPreview = null;
      Utils.toast(res.idempotent ? res.message : `Allocated ${res.allocatedCount} additional games atomically!`, 'success');
      await load('teams');
    } catch (err) {
      Utils.toast(err.message, 'error');
    }
  }

  async function verifyIntegrity() {
    try {
      lastVerify = await ApiClient.get('/api/admin/additional-games/verify', { roleHint: 'admin' });
      stats = lastVerify.stats;
      activeSubTab = 'verify';
      render();
    } catch (err) {
      Utils.toast(err.message, 'error');
    }
  }

  async function setTeamFilter(q, status) {
    if (q !== null) teamFilterQ = q;
    if (status !== null) teamFilterStatus = status;
    await load('teams');
  }

  async function loadExtrasPortal() {
    const portalEl = document.getElementById('adminExtrasPortalContent');
    if (!portalEl) return;
    portalEl.innerHTML = '<div class="surface-card" style="padding:1.25rem;"><div class="text-sm text-muted">Loading Extras Portal…</div></div>';
    try {
      const [sData, eData] = await Promise.all([
        ApiClient.get('/api/admin/additional-games/stats', { roleHint: 'admin' }),
        ApiClient.get(`/api/admin/additional-games/extras?limit=100&q=${encodeURIComponent(extrasFilterQ)}&genre=${encodeURIComponent(extrasFilterGenre)}&difficulty=${encodeURIComponent(extrasFilterDiff)}`, { roleHint: 'admin' })
      ]);
      stats = sData.stats;
      extrasCache = eData.items || [];
      extrasGenres = eData.genres || [];
      activeSubTab = 'extras';
      portalEl.innerHTML = `
        <div class="surface-card mb-2" style="padding:1.1rem 1.25rem; border-left:3px solid #8b5cf6;">
          <div class="flex-between" style="flex-wrap:wrap; gap:0.75rem;">
            <div>
              <div class="text-xs text-muted">ADMIN-ONLY RESERVE CATALOG</div>
              <h2 style="margin:0.15rem 0; font-size:1.25rem;">Extras Games Portal</h2>
              <div class="text-xs text-muted">Unallocated reserve games from <code>1250_Extra_2D_Games_G1751-G3000.xlsx</code>. Hidden from Students, Team Leaders, Mentors, HODs, and Observers.</div>
            </div>
            <div class="flex-center" style="gap:0.5rem; flex-wrap:wrap;">
              <span class="badge badge-purple mono" style="font-size:0.85rem; padding:0.4rem 0.75rem;">Remaining: ${stats?.remainingExtras ?? 0}</span>
              <button type="button" class="btn btn-secondary btn-sm" onclick="AdditionalGamesModule.exportReport()">Export Excel</button>
              <button type="button" class="btn btn-secondary btn-sm" onclick="AdditionalGamesModule.loadExtrasPortal()">Refresh</button>
            </div>
          </div>
        </div>
        ${renderExtrasSection()}
      `;
      if (window.lucide) lucide.createIcons();
    } catch (err) {
      portalEl.innerHTML = `<div class="alert-box alert-danger">${esc(err.message || 'Failed to load Extras Portal.')}</div>`;
    }
  }

  async function setExtrasFilter(q, genre, diff) {
    if (q !== null) extrasFilterQ = q;
    if (genre !== null) extrasFilterGenre = genre;
    if (diff !== null) extrasFilterDiff = diff;
    const portalTab = document.getElementById('admin-tab-extras-portal');
    if (portalTab && portalTab.classList.contains('active')) {
      await loadExtrasPortal();
    } else {
      await load('extras');
    }
  }

  function viewExtraDetail(gameId) {
    const g = extrasCache.find(x => x.gameId === gameId);
    if (!g) return;
    ModalUI.openCustom(`Extra Game — ${g.gameId}: ${g.title}`, `
      <div class="flex-center mb-2" style="gap:0.4rem; flex-wrap:wrap;">
        <span class="badge badge-purple mono">${esc(g.gameId)}</span>
        <span class="badge badge-amber">EXTRA</span>
        <span class="badge badge-blue">${esc(g.genre)}</span>
        <span class="badge ${diffCls(g.difficulty)}">${esc(g.difficulty)}</span>
      </div>
      <p class="text-sm mb-1"><strong>Description:</strong> ${esc(g.description || '—')}</p>
      <p class="text-sm mb-1"><strong>Core Mechanic:</strong> ${esc(g.coreMechanic || '—')}</p>
      <p class="text-sm mb-1"><strong>Objective:</strong> ${esc(g.objective || '—')}</p>
      <p class="text-sm mb-1"><strong>Level 1 Focus:</strong> ${esc(g.level1Focus || '—')}</p>
      <p class="text-sm mb-1"><strong>Level 2 Focus:</strong> ${esc(g.level2Focus || '—')}</p>
    `);
  }

  function promptManualAssign(gameId, title) {
    ModalUI.openCustom(`Manually Assign Extra Game`, `
      <form onsubmit="AdditionalGamesModule.submitManualAssign(event, '${esc(gameId)}')">
        <p class="text-sm mb-2">Assign <strong>${esc(gameId)} — ${esc(title)}</strong> to an active team:</p>
        <div class="form-group">
          <label class="form-label">Team ID (e.g., T001)</label>
          <input id="manualAssignTeamId" class="form-control mono" required pattern="T\\d{3}" placeholder="T001" />
        </div>
        <button type="submit" class="btn btn-primary">Assign Game</button>
      </form>
    `);
  }

  async function submitManualAssign(e, gameId) {
    e.preventDefault();
    const teamId = document.getElementById('manualAssignTeamId')?.value?.trim().toUpperCase();
    try {
      const res = await ApiClient.post('/api/admin/additional-games/extras/assign', { gameId, teamId }, { roleHint: 'admin' });
      stats = res.stats;
      ModalUI.close();
      Utils.toast(`Assigned ${gameId} to Team ${teamId}.`, 'success');
      const portalTab = document.getElementById('admin-tab-extras-portal');
      if (portalTab && portalTab.classList.contains('active')) {
        await loadExtrasPortal();
      } else {
        await load('extras');
      }
    } catch (err) {
      Utils.toast(err.message, 'error');
    }
  }

  async function exportReport() {
    try {
      if (!window.ExcelJS) throw new Error('ExcelJS not available.');
      const data = await ApiClient.get('/api/admin/additional-games/export', { roleHint: 'admin' });
      const wb = new ExcelJS.Workbook();
      const wsTeams = wb.addWorksheet('Team Allocations');
      wsTeams.addRow(['Team ID', 'Leader', 'Department', 'Mentor', 'Original Count', 'Additional Count', 'Total', 'Original Games', 'Additional Games']);
      (data.teams || []).forEach(t => {
        wsTeams.addRow([t.teamId, t.leaderName, t.department, t.facultyMentor, t.originalCount, t.additionalCount, t.totalCount, (t.originalGameIds || []).join(', '), (t.additionalGameIds || []).join(', ')]);
      });
      const wsExtras = wb.addWorksheet('Extras');
      wsExtras.addRow(['Game ID', 'Title', 'Genre', 'Difficulty', 'Core Mechanic', 'Objective', 'Level 1 Focus', 'Level 2 Focus']);
      (data.extras || []).forEach(g => {
        wsExtras.addRow([g.gameId, g.title, g.genre, g.difficulty, g.coreMechanic || '', g.objective || '', g.level1Focus || '', g.level2Focus || '']);
      });
      const buf = await wb.xlsx.writeBuffer();
      const blob = new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `GameHub_Additional_Games_Report_${new Date().toISOString().slice(0, 10)}.xlsx`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
      Utils.toast('Exported Additional Games Allocation Report.', 'success');
    } catch (err) {
      Utils.toast(err.message, 'error');
    }
  }

  return {
    load,
    loadExtrasPortal,
    previewAllocation,
    runAutoAllocation,
    verifyIntegrity,
    importBundled,
    handleExcelImport,
    setTeamFilter,
    setExtrasFilter,
    viewExtraDetail,
    promptManualAssign,
    submitManualAssign,
    exportReport
  };
})();
