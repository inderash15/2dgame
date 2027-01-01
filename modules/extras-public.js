'use strict';

window.ExtrasPublicModule = (() => {
  let items = [];
  let genres = [];
  let totalRemaining = 0;
  let totalFiltered = 0;
  let currentPage = 1;
  let totalPages = 1;
  let q = '';
  let genre = '';
  let difficulty = '';
  let timer = null;

  const esc = (v) => window.Utils?.escapeHtml ? Utils.escapeHtml(String(v ?? '')) : String(v ?? '');
  const diffCls = (d) => window.Utils?.diffBadgeClass ? Utils.diffBadgeClass(d) : 'badge-slate';

  function getRoot() {
    return document.getElementById('extrasPublicRoot');
  }

  async function load(page = 1) {
    currentPage = Math.max(1, page);
    const root = getRoot();
    if (!root) return;
    if (!items.length) {
      root.innerHTML = '<div class="surface-card" style="padding:1.5rem;"><div class="text-sm text-muted">Loading remaining unallocated games…</div></div>';
    }
    try {
      const qs = new URLSearchParams({
        page: String(currentPage),
        limit: '60',
        ...(q ? { q } : {}),
        ...(genre ? { genre } : {}),
        ...(difficulty ? { difficulty } : {})
      });
      const data = await ApiClient.get(`/api/portal/extras?${qs.toString()}`);
      items = data.items || [];
      genres = data.genres || [];
      totalRemaining = data.totalRemaining || 0;
      totalFiltered = data.total || 0;
      totalPages = data.totalPages || 1;
      render();
    } catch (err) {
      root.innerHTML = `<div class="alert-box alert-danger">${esc(err.message || 'Could not load remaining reserve games.')}</div>`;
    }
  }

  function render() {
    const root = getRoot();
    if (!root) return;

    root.innerHTML = `
      <div class="surface-card mb-3" style="padding:1.25rem; border-left:3px solid #d4af37;">
        <div class="flex-between" style="flex-wrap:wrap; gap:0.75rem;">
          <div>
            <div class="text-xs text-muted">OPEN RESERVE CATALOG</div>
            <h1 style="margin:0.15rem 0; font-size:1.65rem;">Remaining Unallocated Games</h1>
            <p class="text-xs text-muted" style="margin:0;">Games from the additional pool that are not yet allocated to any team. Allocated games are excluded automatically.</p>
          </div>
          <div class="flex-center" style="gap:0.5rem;">
            <span class="badge badge-additional mono" style="font-size:0.86rem; padding:0.42rem 0.78rem;">Available: ${totalRemaining}</span>
            <button type="button" class="btn btn-secondary btn-sm" onclick="ExtrasPublicModule.load(1)">Refresh</button>
          </div>
        </div>
      </div>

      <div class="surface-card mb-2" style="padding:1rem;">
        <div class="flex-between" style="flex-wrap:wrap; gap:0.65rem;">
          <strong class="text-sm">Showing ${items.length} of ${totalFiltered} unallocated games</strong>
          <div class="flex-center" style="gap:0.45rem; flex-wrap:wrap;">
            <input type="search" id="extrasPublicSearch" class="form-control" style="max-width:220px;" placeholder="Search Game ID or title…" value="${esc(q)}" oninput="ExtrasPublicModule.onSearch(this.value)" />
            <select class="form-control" style="max-width:170px;" onchange="ExtrasPublicModule.setFilter('genre', this.value)">
              <option value="">All Genres</option>
              ${genres.map(g => `<option value="${esc(g)}" ${genre === g ? 'selected' : ''}>${esc(g)}</option>`).join('')}
            </select>
            <select class="form-control" style="max-width:150px;" onchange="ExtrasPublicModule.setFilter('difficulty', this.value)">
              <option value="">All Difficulties</option>
              <option value="Easy" ${difficulty === 'Easy' ? 'selected' : ''}>Easy</option>
              <option value="Medium" ${difficulty === 'Medium' ? 'selected' : ''}>Medium</option>
              <option value="Hard" ${difficulty === 'Hard' ? 'selected' : ''}>Hard</option>
            </select>
          </div>
        </div>
      </div>

      <div class="portal-games-grid mb-3">
        ${items.map(g => `
          <div class="surface-card interactive game-card portal-game-card" style="border-left:3px solid #d4af37;">
            <div>
              <div class="flex-between" style="gap:0.35rem; flex-wrap:wrap;">
                <div class="flex-center" style="gap:0.3rem;">
                  <span class="badge badge-purple mono">${esc(g.gameId)}</span>
                  <span class="badge badge-additional">UNALLOCATED</span>
                </div>
                <span class="badge ${diffCls(g.difficulty)}">${esc(g.difficulty)}</span>
              </div>
              <h3 class="game-card-title">${esc(g.title)}</h3>
              <span class="badge badge-blue mb-1">${esc(g.genre)}</span>
              <div class="text-xs text-muted mt-1"><strong>Mechanic:</strong> ${esc(g.coreMechanic || '—')}</div>
              <p class="game-card-desc">${esc(g.description || '')}</p>
            </div>
            <button type="button" class="btn team-card-pill-btn" onclick="ExtrasPublicModule.openDetail('${esc(g.gameId)}')">View Full Details →</button>
          </div>
        `).join('') || '<div class="empty-state" style="grid-column:1/-1;">No unallocated games match your filter.</div>'}
      </div>

      ${totalPages > 1 ? `
        <div class="flex-center" style="gap:0.5rem;">
          <button type="button" class="btn btn-secondary btn-sm" ${currentPage <= 1 ? 'disabled' : ''} onclick="ExtrasPublicModule.load(${currentPage - 1})">← Previous</button>
          <span class="text-xs text-muted mono">Page ${currentPage} / ${totalPages}</span>
          <button type="button" class="btn btn-secondary btn-sm" ${currentPage >= totalPages ? 'disabled' : ''} onclick="ExtrasPublicModule.load(${currentPage + 1})">Next →</button>
        </div>
      ` : ''}
    `;

    if (window.lucide) lucide.createIcons();
  }

  function onSearch(val) {
    q = String(val || '');
    clearTimeout(timer);
    timer = setTimeout(() => load(1), 220);
  }

  function setFilter(key, val) {
    if (key === 'genre') genre = val;
    if (key === 'difficulty') difficulty = val;
    load(1);
  }

  function openDetail(gameId) {
    const g = items.find(x => x.gameId === gameId);
    if (!g) return;
    ModalUI.openCustom(`${g.gameId} — ${g.title}`, `
      <div class="flex-center mb-2" style="gap:0.4rem; flex-wrap:wrap;">
        <span class="badge badge-purple mono">${esc(g.gameId)}</span>
        <span class="badge badge-additional">UNALLOCATED</span>
        <span class="badge badge-blue">${esc(g.genre)}</span>
        <span class="badge ${diffCls(g.difficulty)}">${esc(g.difficulty)}</span>
      </div>
      <p class="text-sm mb-1"><strong>Description:</strong> ${esc(g.description || '—')}</p>
      <p class="text-sm mb-1"><strong>Core Mechanic:</strong> ${esc(g.coreMechanic || '—')}</p>
      <p class="text-sm mb-1"><strong>Gameplay Objective:</strong> ${esc(g.objective || '—')}</p>
      <p class="text-sm mb-1"><strong>Level 1 Focus:</strong> ${esc(g.level1Focus || '—')}</p>
      <p class="text-sm mb-1"><strong>Level 2 Focus:</strong> ${esc(g.level2Focus || '—')}</p>
    `);
  }

  return { load, onSearch, setFilter, openDetail };
})();
