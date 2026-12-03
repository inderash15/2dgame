'use strict';

window.GitHubModule = (() => {
  const PENDING_TOKEN_KEY = 'gh_pending_install_token_v1';
  let pendingSelectionToken = null;
  let pendingNotice = null;
  let availableReposCache = [];

  function checkCallbackParam() {
    try {
      const saved = sessionStorage.getItem(PENDING_TOKEN_KEY);
      if (saved) pendingSelectionToken = saved;
      const params = new URLSearchParams(window.location.search);
      const token = params.get('github_install');
      const pend = params.get('github_install_pending');
      if (token) {
        pendingSelectionToken = token;
        sessionStorage.setItem(PENDING_TOKEN_KEY, token);
      }
      if (pend) pendingNotice = 'Installation request sent to your GitHub organization administrator. Return once approved.';
      if (token || pend) {
        const cleanUrl = window.location.pathname + window.location.hash;
        window.history.replaceState({}, document.title, cleanUrl);
      }
    } catch { /* ignore */ }
  }

  function clearPendingSelection() {
    pendingSelectionToken = null;
    try { sessionStorage.removeItem(PENDING_TOKEN_KEY); } catch { /* ignore */ }
  }

  function renderRepoDropdownOptions(availRepos) {
    if (!availRepos.length) {
      return '<option value="">No repositories accessible (click Install / Manage GitHub App)</option>';
    }
    return '<option value="">Select a GitHub repository...</option>' + availRepos.map(r => {
      const disabled = r.alreadyLinkedToThisTeam || r.linkedToOtherTeam;
      const suffix = r.alreadyLinkedToThisTeam
        ? ` (Linked to ${r.linkedGameId})`
        : r.linkedToOtherTeam
          ? ' (Owned by another team)'
          : ` (${r.isPrivate ? 'Private' : 'Public'} · ${r.defaultBranch})`;
      return `<option value="${Utils.escapeHtml(r.fullName)}" data-repo-id="${r.repositoryId}" ${disabled ? 'disabled' : ''}>${Utils.escapeHtml(r.fullName)}${Utils.escapeHtml(suffix)}</option>`;
    }).join('');
  }

  async function loadTeamGitHub() {
    const el = document.getElementById('wsGitHubContent');
    if (!el) return;
    el.innerHTML = `<div class="alert-box alert-info">Loading allocated games & GitHub repositories...</div>`;

    try {
      const [reposData, gamesData, actData] = await Promise.all([
        ApiClient.get('/api/github/me/repositories', { roleHint: 'team_leader' }),
        ApiClient.get('/api/github/me/available-games', { roleHint: 'team_leader' }),
        ApiClient.get('/api/github/me/activity', { roleHint: 'team_leader' })
      ]);

      const { configured, installation, summary } = reposData;
      const games = gamesData.games || [];
      const unlinkedGames = gamesData.unlinkedGames || [];
      const totalAllocated = gamesData.totalAllocated || 0;
      const connectedCount = gamesData.connectedCount || 0;
      const activities = actData.activities || [];
      const pct = totalAllocated > 0 ? Math.round((connectedCount / totalAllocated) * 100) : 0;

      availableReposCache = [];
      let availError = '';
      if (configured && (pendingSelectionToken || installation?.installationId)) {
        try {
          const q = pendingSelectionToken ? `?selectionToken=${encodeURIComponent(pendingSelectionToken)}` : '';
          const availData = await ApiClient.get(`/api/github/me/available-repositories${q}`, { roleHint: 'team_leader' });
          availableReposCache = availData.repositories || [];
          if (pendingSelectionToken) clearPendingSelection();
        } catch (err) {
          availError = err.message;
          if (pendingSelectionToken) clearPendingSelection();
        }
      }

      const noticeBanner = pendingNotice
        ? `<div class="alert-box alert-info mb-2">${Utils.escapeHtml(pendingNotice)}</div>`
        : '';
      pendingNotice = null;

      const configWarning = !configured
        ? `<div class="alert-box alert-warn mb-2"><strong>GitHub App Pending Configuration:</strong> Administrator must configure <code>GITHUB_APP_ID</code>, <code>GITHUB_APP_SLUG</code>, and <code>GITHUB_PRIVATE_KEY</code> on the server.</div>`
        : '';

      const availBanner = availError
        ? `<div class="alert-box alert-warn mb-2">${Utils.escapeHtml(availError)}</div>`
        : '';

      const hasInstall = Boolean(installation?.installationId || availableReposCache.length > 0);
      const activityFilterId = document.getElementById('ghActivityGameFilter')?.value || '';
      const filteredActivities = activities.filter(a => !activityFilterId || a.gameId === activityFilterId);

      el.innerHTML = `
        ${noticeBanner}${configWarning}${availBanner}

        <div class="surface-card mb-2" style="padding:1.25rem;">
          <div class="flex-between mb-2">
            <div>
              <h3 class="text-sm">Multi-Repository Connection Progress</h3>
              <p class="text-xs text-muted">Connect one GitHub repository for each allocated 2D game via the institution GitHub App.</p>
            </div>
            <div class="flex-center">
              <span class="badge ${connectedCount === totalAllocated && totalAllocated > 0 ? 'badge-green' : 'badge-blue'}">${connectedCount} / ${totalAllocated} Repositories Connected (${pct}%)</span>
              ${configured ? `<button type="button" class="btn btn-primary btn-sm" onclick="GitHubModule.startInstall()">${hasInstall ? 'Manage GitHub App Access' : 'Install GitHub App'}</button>` : ''}
              <button type="button" class="btn btn-secondary btn-sm" onclick="GitHubModule.loadTeamGitHub()">Refresh</button>
            </div>
          </div>
          <div style="height:8px; background:var(--bg-elevated); border-radius:999px; overflow:hidden; border:1px solid var(--border-subtle);" class="mb-2">
            <div style="height:100%; width:${pct}%; background:var(--gold-primary); transition:width 0.3s ease;"></div>
          </div>
          <div class="grid-4">
            <div><div class="text-xs text-muted">ALLOCATED GAMES</div><strong>${totalAllocated}</strong></div>
            <div><div class="text-xs text-muted">CONNECTED / UNLINKED</div><strong>${connectedCount} / ${unlinkedGames.length}</strong></div>
            <div><div class="text-xs text-muted">TOTAL COMMITS</div><strong>${summary?.totalCommits || 0}</strong></div>
            <div><div class="text-xs text-muted">OPEN / MERGED PRs</div><strong>${summary?.totalOpenPRs || 0} / ${summary?.totalMergedPRs || 0}</strong></div>
          </div>
          ${installation?.installationId
            ? `<div class="text-xs text-muted mt-1">GitHub App Installation #${Utils.escapeHtml(installation.installationId)} (${Utils.escapeHtml(installation.accountLogin || 'Authorized')})</div>`
            : (configured ? `
              <form onsubmit="GitHubModule.syncExistingInstallation(event)" class="flex-center mt-2" style="gap:0.6rem; flex-wrap:wrap; width:100%;">
                <span class="text-xs text-muted">Already clicked Save on GitHub?</span>
                <input type="text" id="ghSyncAccountInput" class="form-control" style="flex:1; min-width:260px; max-width:380px;" placeholder="GitHub username (e.g., inderash15)" required />
                <button type="submit" class="btn btn-secondary btn-sm">Sync Installation</button>
              </form>` : '')}
        </div>

        ${unlinkedGames.length > 0 ? `
          <div class="surface-card mb-2" style="padding:1.15rem; border-left:3px solid var(--accent-amber);">
            <div class="flex-between mb-1">
              <h3 class="text-sm">Unlinked Allocated Games (${unlinkedGames.length})</h3>
              <span class="text-xs text-muted">${hasInstall ? 'Select a repository below and click Connect Repository' : 'Click "Install GitHub App" above first to authorize repositories'}</span>
            </div>
            <div class="flex-center" style="gap:0.4rem;">
              ${unlinkedGames.map(g => `<span class="badge badge-amber mono">${Utils.escapeHtml(g.gameId)}: ${Utils.escapeHtml(g.title)}</span>`).join('')}
            </div>
          </div>` : (totalAllocated > 0 ? `<div class="alert-box alert-success mb-2">All ${totalAllocated} allocated games have linked GitHub repositories.</div>` : '')}

        <div style="display:grid; gap:0.85rem;" class="mb-3">
          ${games.map(g => renderGameRepoCard(g, hasInstall, configured)).join('') || `<div class="empty-state">No allocated games published for your team yet.</div>`}
        </div>

        <div class="surface-card" style="padding:1.25rem;">
          <div class="flex-between mb-2">
            <h3 class="text-sm">Aggregated Team GitHub Activity (${filteredActivities.length})</h3>
            <select id="ghActivityGameFilter" class="form-control" style="max-width:240px;" onchange="GitHubModule.loadTeamGitHub()">
              <option value="">All Allocated Games</option>
              ${games.map(g => `<option value="${Utils.escapeHtml(g.gameId)}" ${activityFilterId === g.gameId ? 'selected' : ''}>${Utils.escapeHtml(g.gameId)}: ${Utils.escapeHtml(g.title)}</option>`).join('')}
            </select>
          </div>
          <div style="max-height:300px; overflow-y:auto; display:grid; gap:0.45rem;">
            ${filteredActivities.map(a => `
              <div class="text-xs" style="padding:0.5rem; border:1px solid var(--border-subtle); border-radius:8px;">
                ${a.gameId ? `<span class="badge badge-purple mono">${Utils.escapeHtml(a.gameId)}</span>` : ''}
                <span class="badge badge-blue">${Utils.escapeHtml(a.eventType)}</span>
                <span class="mono text-muted">${Utils.escapeHtml(a.repoFullName)}</span> —
                <strong>${Utils.escapeHtml(a.summary)}</strong>
                <div class="text-muted mt-1">${Utils.escapeHtml(a.actorLogin)} · ${new Date(a.occurredAt).toLocaleString()}</div>
              </div>`).join('') || '<div class="text-xs text-muted">No GitHub webhook or sync events recorded yet.</div>'}
          </div>
        </div>
        <div class="alert-box alert-info mt-2"><span>GitHub activity is an indicator of development activity, not proof of individual contribution or project quality.</span></div>
      `;
    } catch (err) {
      el.innerHTML = `<div class="alert-box alert-danger">${Utils.escapeHtml(err.message)}</div>`;
    }
  }

  function renderGameRepoCard(g, hasInstall, configured) {
    const r = g.repository;
    if (!r) {
      return `
        <div class="surface-card" style="padding:1.1rem;">
          <div class="flex-between mb-2">
            <div>
              <span class="badge badge-purple mono">${Utils.escapeHtml(g.gameId)}</span>
              <strong>${Utils.escapeHtml(g.title)}</strong>
              <span class="badge badge-slate">${Utils.escapeHtml(g.genre)}</span>
              <span class="badge ${Utils.diffBadgeClass(g.difficulty)}">${Utils.escapeHtml(g.difficulty)}</span>
            </div>
            <span class="badge badge-amber">Unlinked</span>
          </div>
          ${configured && hasInstall ? `
            <div class="flex-center">
              <select id="repoSelect_${Utils.escapeHtml(g.gameId)}" class="form-control" style="flex:1; min-width:220px;">
                ${renderRepoDropdownOptions(availableReposCache)}
              </select>
              <button type="button" class="btn btn-primary btn-sm" onclick="GitHubModule.connectGameRepo('${Utils.escapeHtml(g.gameId)}')">Connect Repository</button>
            </div>` : `
            <div class="text-xs text-muted">${configured ? 'Click "Install GitHub App" above to authorize repositories for selection.' : 'Awaiting server GitHub App configuration.'}</div>`}
        </div>`;
    }

    const lc = r.latestCommit;
    const prs = r.pullRequestsSummary || { open: 0, closed: 0, merged: 0 };
    const repoKey = r._id || r.repositoryId;
    return `
      <div class="surface-card" style="padding:1.15rem; border-left:3px solid var(--accent-emerald);">
        <div class="flex-between mb-2">
          <div>
            <span class="badge badge-purple mono">${Utils.escapeHtml(g.gameId)}</span>
            <strong>${Utils.escapeHtml(g.title)}</strong>
            <span class="badge badge-green">Linked</span>
            <span class="badge badge-blue mono">${Utils.escapeHtml(r.defaultBranch || 'main')}</span>
          </div>
          <div class="flex-center">
            <a href="${Utils.escapeHtml(r.htmlUrl)}" target="_blank" rel="noopener noreferrer" class="btn btn-secondary btn-sm">${Utils.escapeHtml(r.fullName)} ↗</a>
            <button type="button" class="btn btn-primary btn-sm" onclick="GitHubModule.syncRepo('${Utils.escapeHtml(repoKey)}')">Sync</button>
            <button type="button" class="btn btn-secondary btn-sm" onclick="GitHubModule.openRepoActivityModal('${Utils.escapeHtml(repoKey)}', '${Utils.escapeHtml(g.gameId)}')">Activity</button>
            <button type="button" class="btn btn-danger btn-sm" onclick="GitHubModule.disconnectRepo('${Utils.escapeHtml(repoKey)}', '${Utils.escapeHtml(g.gameId)}')">Disconnect</button>
          </div>
        </div>
        <div class="grid-5 mb-1">
          <div><div class="text-xs text-muted">REPOSITORY</div><strong class="text-xs mono">${Utils.escapeHtml(r.fullName)}</strong></div>
          <div><div class="text-xs text-muted">COMMITS</div><strong>${r.commitCount ?? (r.recentCommits?.length || 0)}</strong></div>
          <div><div class="text-xs text-muted">PULL REQUESTS</div><strong class="text-xs">${prs.open} Open · ${prs.merged} Merged · ${prs.closed} Closed</strong></div>
          <div><div class="text-xs text-muted">SYNC STATUS</div><span class="badge ${r.syncStatus === 'Error' ? 'badge-rose' : 'badge-green'}">${Utils.escapeHtml(r.syncStatus || 'Synced')}</span></div>
          <div><div class="text-xs text-muted">LAST SYNCED</div><strong class="text-xs">${r.lastSyncedAt ? new Date(r.lastSyncedAt).toLocaleString() : '—'}</strong></div>
        </div>
        ${lc ? `
          <div class="text-xs" style="padding:0.55rem 0.7rem; background:var(--bg-elevated); border-radius:8px; border:1px solid var(--border-subtle);">
            <strong>Latest Commit:</strong> <span class="mono">${Utils.escapeHtml((lc.sha || '').slice(0, 7))}</span> — ${Utils.escapeHtml(lc.message || '')}
            <span class="text-muted"> (${Utils.escapeHtml(lc.authorName || '')}${lc.committedAt ? ', ' + new Date(lc.committedAt).toLocaleString() : ''})</span>
          </div>` : ''}
        ${(r.contributors || []).length ? `
          <div class="flex-center mt-1">
            <span class="text-xs text-muted">Contributors:</span>
            ${(r.contributors || []).map(c => `<span class="badge badge-slate">${Utils.escapeHtml(c.login)} (${c.contributions || 0})</span>`).join('')}
          </div>` : ''}
      </div>`;
  }

  async function startInstall() {
    try {
      const data = await ApiClient.get('/api/github/install-url', { roleHint: 'team_leader' });
      window.location.href = data.installUrl;
    } catch (err) {
      Utils.toast(err.message, 'error');
    }
  }

  async function syncExistingInstallation(e) {
    e.preventDefault();
    const val = (document.getElementById('ghSyncAccountInput')?.value || '').trim();
    if (!val) return;
    try {
      const payload = /^\d+$/.test(val) ? { installationId: Number(val) } : { accountLogin: val };
      const data = await ApiClient.post('/api/github/me/installation', payload, { roleHint: 'team_leader' });
      Utils.toast(`Synced GitHub installation #${data.installation?.installationId} (${data.installation?.accountLogin})`, 'success');
      loadTeamGitHub();
    } catch (err) {
      Utils.toast(err.message, 'error');
    }
  }

  async function connectGameRepo(gameId) {
    const sel = document.getElementById(`repoSelect_${gameId}`);
    const fullName = sel?.value;
    if (!fullName) {
      Utils.toast('Please select a repository from the dropdown.', 'warn');
      return;
    }
    const repoIdAttr = sel.options[sel.selectedIndex]?.dataset?.repoId;
    try {
      await ApiClient.post('/api/github/me/repositories', {
        gameId,
        fullName,
        repositoryId: repoIdAttr ? Number(repoIdAttr) : 0
      }, { roleHint: 'team_leader' });
      Utils.toast(`Linked ${fullName} to ${gameId}!`, 'success');
      loadTeamGitHub();
    } catch (err) {
      Utils.toast(err.message, 'error');
    }
  }

  async function syncRepo(repositoryId) {
    try {
      await ApiClient.post(`/api/github/me/repositories/${encodeURIComponent(repositoryId)}/sync`, {}, { roleHint: 'team_leader' });
      Utils.toast('Repository synced from GitHub.', 'success');
      loadTeamGitHub();
    } catch (err) {
      Utils.toast(err.message, 'error');
    }
  }

  async function disconnectRepo(repositoryId, gameId = '') {
    if (!confirm(`Disconnect GitHub repository${gameId ? ` from ${gameId}` : ''}?`)) return;
    try {
      await ApiClient.del(`/api/github/me/repositories/${encodeURIComponent(repositoryId)}`, { roleHint: 'team_leader' });
      Utils.toast('Repository disconnected.', 'info');
      loadTeamGitHub();
    } catch (err) {
      Utils.toast(err.message, 'error');
    }
  }

  async function openRepoActivityModal(repositoryId, gameId) {
    try {
      const data = await ApiClient.get(`/api/github/me/repositories/${encodeURIComponent(repositoryId)}/activity`, { roleHint: 'team_leader' });
      const acts = data.activities || [];
      const repo = data.repository;
      ModalUI.openCustom(`${gameId} — ${repo.fullName} Activity`, `
        <div class="mb-2 text-xs text-muted">Branch: <strong>${Utils.escapeHtml(repo.defaultBranch)}</strong> · Repo ID: <code class="mono">${repo.repositoryId}</code></div>
        <div style="max-height:360px; overflow-y:auto; display:grid; gap:0.45rem;">
          ${acts.map(a => `
            <div class="text-xs" style="padding:0.5rem; border:1px solid var(--border-subtle); border-radius:8px;">
              <span class="badge badge-blue">${Utils.escapeHtml(a.eventType)}</span>
              <strong>${Utils.escapeHtml(a.summary)}</strong>
              <div class="text-muted mt-1">${Utils.escapeHtml(a.actorLogin)} · ${new Date(a.occurredAt).toLocaleString()}</div>
            </div>`).join('') || '<div class="text-sm text-muted">No activity events recorded for this repository yet.</div>'}
        </div>
      `);
    } catch (err) {
      Utils.toast(err.message, 'error');
    }
  }

  async function loadMentorGitHub() {
    const el = document.getElementById('mentorGitHubContent');
    if (!el) return;
    el.innerHTML = `<div class="alert-box alert-info">Loading assigned teams' GitHub repositories...</div>`;
    try {
      const data = await ApiClient.get('/api/mentor/github/activity', { roleHint: 'mentor' });
      const teamSummary = data.teamSummary || [];
      const repos = data.repositories || [];
      const acts = data.activities || [];
      el.innerHTML = `
        <div class="surface-card mb-2" style="padding:1.2rem;">
          <div class="flex-between mb-2">
            <h3 class="text-sm">Assigned Teams GitHub Coverage (${teamSummary.length} Teams)</h3>
            <button type="button" class="btn btn-secondary btn-sm" onclick="GitHubModule.loadMentorGitHub()">Refresh</button>
          </div>
          <div class="table-wrap">
            <table>
              <thead><tr><th>Team</th><th>Leader</th><th>Dept</th><th>Repositories Linked</th><th>Per-Repo Commits</th><th>Total Commits</th></tr></thead>
              <tbody>
                ${teamSummary.map(t => `
                  <tr>
                    <td class="mono"><strong>${Utils.escapeHtml(t.teamId)}</strong></td>
                    <td>${Utils.escapeHtml(t.leaderName)}</td>
                    <td>${Utils.escapeHtml(t.department)}</td>
                    <td><span class="badge ${t.connectedRepositories === t.allocatedGames && t.allocatedGames > 0 ? 'badge-green' : 'badge-blue'}">${t.connectedRepositories} / ${t.allocatedGames}</span></td>
                    <td class="text-xs">${(t.repositories || []).length ? (t.repositories || []).map(r => `<span class="badge badge-slate mono" title="${Utils.escapeHtml(r.fullName)}">${Utils.escapeHtml(r.gameId)}: ${r.commitCount || 0}</span>`).join(' ') : '<span class="text-muted">—</span>'}</td>
                    <td class="mono"><span class="badge ${t.totalCommits > 0 ? 'badge-green' : 'badge-slate'}">${t.totalCommits}</span></td>
                  </tr>`).join('') || '<tr><td colspan="6" class="text-muted">No assigned teams.</td></tr>'}
              </tbody>
            </table>
          </div>
        </div>
        <div class="surface-card mb-2" style="padding:1.2rem;">
          <h3 class="text-sm mb-2">Linked Game Repositories (${repos.length})</h3>
          <div class="table-wrap">
            <table>
              <thead><tr><th>Team</th><th>Game</th><th>Repository</th><th>Branch</th><th>Commits</th><th>PRs</th><th>Latest Commit</th><th>Last Synced</th></tr></thead>
              <tbody>
                ${repos.map(r => `
                  <tr>
                    <td class="mono"><strong>${Utils.escapeHtml(r.teamId)}</strong></td>
                    <td class="text-xs"><span class="badge badge-purple mono">${Utils.escapeHtml(r.gameId)}</span> ${Utils.escapeHtml(r.gameTitle || '')}</td>
                    <td><a href="${Utils.escapeHtml(r.htmlUrl)}" target="_blank" rel="noopener noreferrer">${Utils.escapeHtml(r.fullName)}</a></td>
                    <td class="mono text-xs">${Utils.escapeHtml(r.defaultBranch)}</td>
                    <td class="mono"><span class="badge ${(r.commitCount || 0) > 0 ? 'badge-green' : 'badge-slate'}"><strong>${r.commitCount || 0}</strong></span></td>
                    <td class="text-xs">${r.pullRequestsSummary?.open || 0} open / ${r.pullRequestsSummary?.merged || 0} merged</td>
                    <td class="text-xs">${Utils.escapeHtml(r.latestCommit?.message || '—')}</td>
                    <td class="text-xs text-muted">${r.lastSyncedAt ? new Date(r.lastSyncedAt).toLocaleString() : '—'}</td>
                  </tr>`).join('') || '<tr><td colspan="8" class="text-muted">None of your assigned teams have connected GitHub repositories yet.</td></tr>'}
              </tbody>
            </table>
          </div>
        </div>
        <div class="surface-card" style="padding:1.2rem;">
          <h3 class="text-sm mb-2">Recent GitHub Events (${acts.length})</h3>
          <div style="max-height:320px; overflow-y:auto; display:grid; gap:0.45rem;">
            ${acts.map(a => `<div class="text-xs" style="padding:0.45rem; border:1px solid var(--border-subtle); border-radius:6px;"><span class="badge badge-purple mono">${Utils.escapeHtml(a.teamId)}</span> ${a.gameId ? `<span class="badge badge-slate mono">${Utils.escapeHtml(a.gameId)}</span>` : ''} <span class="badge badge-blue">${Utils.escapeHtml(a.eventType)}</span> <strong>${Utils.escapeHtml(a.summary)}</strong> <span class="text-muted">· ${Utils.escapeHtml(a.actorLogin)} (${new Date(a.occurredAt).toLocaleString()})</span></div>`).join('') || '<div class="text-xs text-muted">No GitHub activity yet.</div>'}
          </div>
        </div>
      `;
    } catch (err) {
      el.innerHTML = `<div class="alert-box alert-danger">${Utils.escapeHtml(err.message)}</div>`;
    }
  }

  let adminOverviewCache = null;
  let adminCharts = {};
  let adminLbPage = 1;

  function getAdminQueryParams(extra = {}) {
    const period = document.getElementById('adminLbPeriod')?.value || 'all';
    const from = document.getElementById('adminLbFrom')?.value || '';
    const to = document.getElementById('adminLbTo')?.value || '';
    const department = document.getElementById('adminLbDeptFilter')?.value || '';
    const mentor = document.getElementById('adminLbMentorFilter')?.value || '';
    const gameId = document.getElementById('adminLbGameFilter')?.value || '';
    const statusFilter = document.getElementById('adminLbStatusFilter')?.value || 'all';
    const search = (document.getElementById('adminLbSearch')?.value || '').trim();
    const params = new URLSearchParams({
      period,
      ...(from ? { from } : {}),
      ...(to ? { to } : {}),
      ...(department ? { department } : {}),
      ...(mentor ? { mentor } : {}),
      ...(gameId ? { gameId } : {}),
      statusFilter,
      ...(search ? { search } : {}),
      page: String(extra.page || adminLbPage || 1),
      limit: String(extra.limit || 25),
      ...extra
    });
    return params;
  }

  function renderAdminLeaderboardRows() {
    const tbody = document.getElementById('adminGameLeaderboardBody');
    const pager = document.getElementById('adminLbPager');
    if (!tbody || !adminOverviewCache) return;
    const period = document.getElementById('adminLbPeriod')?.value || 'all';
    const customBox = document.getElementById('adminLbCustomDates');
    if (customBox) customBox.style.display = period === 'custom' ? 'flex' : 'none';

    const items = adminOverviewCache.leaderboard?.items || adminOverviewCache.gameCommitActivity || [];
    const total = adminOverviewCache.leaderboard?.total ?? items.length;
    const page = adminOverviewCache.leaderboard?.page || 1;
    const limit = adminOverviewCache.leaderboard?.limit || 25;
    const totalPages = Math.max(1, Math.ceil(total / limit));

    tbody.innerHTML = items.map(r => {
      const rankNum = r.rank || 0;
      const rank = rankNum === 1 ? '🥇 #1' : rankNum === 2 ? '🥈 #2' : rankNum === 3 ? '🥉 #3' : `#${rankNum}`;
      const statusBadge = !r.isActive
        ? '<span class="badge badge-slate">Disconnected</span>'
        : r.syncStatus === 'Error'
          ? `<span class="badge badge-rose" title="${Utils.escapeHtml(r.lastSyncError || 'Sync error')}">Error</span>`
          : '<span class="badge badge-green">Synced</span>';
      return `
        <tr>
          <td class="mono"><strong>${rank}</strong></td>
          <td class="text-xs"><span class="badge badge-purple mono">${Utils.escapeHtml(r.gameId)}</span> ${Utils.escapeHtml(r.gameTitle || '')}</td>
          <td class="text-xs"><strong class="mono">${Utils.escapeHtml(r.teamId)}</strong> · ${Utils.escapeHtml(r.leaderName || '')}<div class="text-muted">${Utils.escapeHtml(r.department || '')} · ${Utils.escapeHtml(r.facultyMentor || '')}</div></td>
          <td class="text-xs"><a href="${Utils.escapeHtml(r.htmlUrl || `https://github.com/${r.fullName}`)}" target="_blank" rel="noopener noreferrer">${Utils.escapeHtml(r.fullName)}</a></td>
          <td class="mono"><span class="badge ${r.commitCount > 0 ? 'badge-green' : 'badge-slate'}"><strong>${r.commitCount}</strong></span></td>
          <td class="mono text-xs">${r.uniqueContributors || 0}</td>
          <td class="text-xs">${r.mergedPRs || 0}m / ${r.openPRs || 0}o</td>
          <td class="mono text-xs">${r.issuesClosed || 0}</td>
          <td class="text-xs text-muted">${r.lastActivityAt ? new Date(r.lastActivityAt).toLocaleDateString() : '—'}</td>
          <td>${statusBadge}</td>
          <td><button type="button" class="btn btn-secondary btn-sm" onclick="GitHubModule.adminSyncRepo('${Utils.escapeHtml(r.repositoryId)}')">Sync</button></td>
        </tr>`;
    }).join('') || '<tr><td colspan="11" class="text-muted">No matching game repositories found.</td></tr>';

    if (pager) {
      pager.innerHTML = `
        <span class="text-xs text-muted">Showing ${items.length} of ${total} entries (Page ${page}/${totalPages})</span>
        <div class="flex-center" style="gap:0.4rem;">
          <button type="button" class="btn btn-secondary btn-sm" ${page <= 1 ? 'disabled' : ''} onclick="GitHubModule.goAdminLbPage(${page - 1})">Prev</button>
          <button type="button" class="btn btn-secondary btn-sm" ${page >= totalPages ? 'disabled' : ''} onclick="GitHubModule.goAdminLbPage(${page + 1})">Next</button>
        </div>`;
    }
  }

  function renderAdminStudentRows() {
    const tbody = document.getElementById('adminStudentsBody');
    if (!tbody || !adminOverviewCache) return;
    const statusFilter = document.getElementById('adminStudentStatusFilter')?.value || 'all';
    const q = (document.getElementById('adminStudentSearch')?.value || '').trim().toLowerCase();
    const list = (adminOverviewCache.studentContributions || []).filter(s => {
      if (statusFilter !== 'all' && s.status !== statusFilter) return false;
      if (!q) return true;
      return `${s.studentId} ${s.studentName} ${s.githubUsername} ${s.teamId} ${s.department} ${(s.games || []).join(' ')}`.toLowerCase().includes(q);
    });
    const statusMap = {
      consistent: '<span class="badge badge-green">Consistent</span>',
      zero_contributions: '<span class="badge badge-amber">Zero Commits</span>',
      stopped: '<span class="badge badge-rose">Stopped (&gt;14d)</span>',
      unmapped_identity: '<span class="badge badge-purple">Unmapped GitHub</span>',
      tracking_unavailable: '<span class="badge badge-slate">No Linked Repo</span>'
    };
    tbody.innerHTML = list.slice(0, 100).map(s => `
      <tr>
        <td class="mono text-xs"><strong>${Utils.escapeHtml(s.studentId)}</strong></td>
        <td class="text-xs">${Utils.escapeHtml(s.studentName)}</td>
        <td class="mono text-xs">@${Utils.escapeHtml(s.githubUsername)}</td>
        <td class="mono text-xs">${Utils.escapeHtml(s.teamId || '—')}</td>
        <td class="text-xs">${(s.games || []).map(g => `<span class="badge badge-slate mono">${Utils.escapeHtml(g)}</span>`).join(' ') || '—'}</td>
        <td class="mono"><span class="badge ${s.totalCommits > 0 ? 'badge-green' : 'badge-slate'}">${s.totalCommits}</span></td>
        <td class="text-xs text-muted">${s.lastActivityAt ? new Date(s.lastActivityAt).toLocaleDateString() : '—'}</td>
        <td>${statusMap[s.status] || Utils.escapeHtml(s.status)}</td>
        <td>${!s.mapped ? `<button type="button" class="btn btn-secondary btn-sm" onclick="GitHubModule.prefillIdentity('${Utils.escapeHtml(s.githubUsername)}', '${Utils.escapeHtml(s.teamId || '')}')">Map</button>` : `<button type="button" class="btn btn-danger btn-sm" onclick="GitHubModule.adminDeleteIdentity('${Utils.escapeHtml(s.githubUsername)}')">Unmap</button>`}</td>
      </tr>`).join('') || '<tr><td colspan="9" class="text-muted">No student contribution records match this filter.</td></tr>';
  }

  function renderAdminCharts(analytics) {
    if (!window.Chart) return;
    Object.values(adminCharts).forEach(ch => { try { ch?.destroy(); } catch { /* ignore */ } });
    adminCharts = {};

    const daily = analytics?.dailyTrends || [];
    const dailyCanvas = document.getElementById('adminGhDailyChart');
    if (dailyCanvas && daily.length > 0) {
      adminCharts.daily = new Chart(dailyCanvas, {
        type: 'bar',
        data: {
          labels: daily.map(d => d.date.slice(5)),
          datasets: [{ label: 'Commits', data: daily.map(d => d.commits), backgroundColor: '#C9A45A', borderRadius: 4 }]
        },
        options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } } }
      });
    }

    const depts = analytics?.departmentDistribution || [];
    const deptCanvas = document.getElementById('adminGhDeptChart');
    if (deptCanvas && depts.length > 0) {
      adminCharts.dept = new Chart(deptCanvas, {
        type: 'bar',
        data: {
          labels: depts.map(d => d.department),
          datasets: [{ label: 'Commits', data: depts.map(d => d.commits), backgroundColor: '#2563eb', borderRadius: 4 }]
        },
        options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } } }
      });
    }
  }

  function renderAdminTeamCommitRows() {
    const tbody = document.getElementById('adminTeamCommitsBody');
    if (!tbody || !adminOverviewCache) return;
    const filter = document.getElementById('adminTeamCommitFilter')?.value || 'all';
    const q = (document.getElementById('adminTeamCommitSearch')?.value || '').trim().toLowerCase();
    const sorted = (adminOverviewCache.teamAdoption || []).slice().sort((a, b) =>
      (b.totalCommits - a.totalCommits) || (b.connectedRepositories - a.connectedRepositories) || a.teamId.localeCompare(b.teamId)
    );
    const list = sorted.filter(t => {
      if (filter === 'commits' && t.totalCommits <= 0) return false;
      if (filter === 'connected' && t.connectedRepositories <= 0) return false;
      if (filter === 'unconnected' && t.connectedRepositories > 0) return false;
      if (!q) return true;
      return `${t.teamId} ${t.leaderName} ${t.department} ${t.facultyMentor}`.toLowerCase().includes(q);
    });
    tbody.innerHTML = list.map(t => `
      <tr>
        <td class="mono"><strong>${Utils.escapeHtml(t.teamId)}</strong></td>
        <td>${Utils.escapeHtml(t.leaderName)}</td>
        <td class="text-xs">${Utils.escapeHtml(t.department || '')}</td>
        <td class="text-xs">${Utils.escapeHtml(t.facultyMentor)}</td>
        <td><span class="badge ${t.connectedRepositories === t.allocatedGames && t.allocatedGames > 0 ? 'badge-green' : 'badge-blue'}">${t.connectedRepositories} / ${t.allocatedGames}</span></td>
        <td class="mono"><span class="badge ${t.totalCommits > 0 ? 'badge-green' : 'badge-slate'}"><strong>${t.totalCommits}</strong></span></td>
      </tr>`).join('') || '<tr><td colspan="6" class="text-muted">No teams match the filter.</td></tr>';
  }

  async function goAdminLbPage(page) {
    adminLbPage = Math.max(1, page);
    await loadAdminGitHub(true);
  }

  async function applyAdminFilters() {
    adminLbPage = 1;
    await loadAdminGitHub(true);
  }

  async function adminSyncAll(mode = 'incremental', onlyFailed = false) {
    if (mode === 'full' && !confirm('Run full paginated commit resync across all connected repositories?')) return;
    Utils.toast('Synchronizing repositories...', 'info');
    try {
      const data = await ApiClient.post('/api/admin/github/sync-all', { mode, onlyFailed }, { roleHint: 'admin' });
      Utils.toast(`Synced ${data.synced}/${data.totalRepos} repos (${data.newCommitsInserted} new commits).`, 'success');
      await loadAdminGitHub(true);
    } catch (err) {
      Utils.toast(err.message, 'error');
    }
  }

  async function adminSyncRepo(repoId) {
    Utils.toast('Syncing repository commit history...', 'info');
    try {
      const data = await ApiClient.post(`/api/admin/github/repositories/${encodeURIComponent(repoId)}/sync`, { mode: 'incremental' }, { roleHint: 'admin' });
      Utils.toast(`Synced (${data.newCommitsInserted || 0} new commits, ${data.deduplicatedCommits || 0} deduplicated).`, 'success');
      await loadAdminGitHub(true);
    } catch (err) {
      Utils.toast(err.message, 'error');
    }
  }

  function prefillIdentity(githubUsername, teamId) {
    const ghEl = document.getElementById('mapGhUser');
    const tmEl = document.getElementById('mapTeamId');
    if (ghEl) ghEl.value = githubUsername;
    if (tmEl && teamId) tmEl.value = teamId;
    ghEl?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  async function adminMapIdentity(e) {
    e.preventDefault();
    try {
      await ApiClient.post('/api/admin/github/identities', {
        teamId: document.getElementById('mapTeamId').value.trim(),
        studentId: document.getElementById('mapStudentId').value.trim(),
        studentName: document.getElementById('mapStudentName').value.trim(),
        githubUsername: document.getElementById('mapGhUser').value.trim()
      }, { roleHint: 'admin' });
      Utils.toast('Student GitHub identity mapped.', 'success');
      await loadAdminGitHub(true);
    } catch (err) {
      Utils.toast(err.message, 'error');
    }
  }

  async function adminDeleteIdentity(githubUsername) {
    if (!confirm(`Remove identity mapping for @${githubUsername}?`)) return;
    try {
      await ApiClient.del(`/api/admin/github/identities/${encodeURIComponent(githubUsername)}`, { roleHint: 'admin' });
      Utils.toast('Identity mapping removed.', 'info');
      await loadAdminGitHub(true);
    } catch (err) {
      Utils.toast(err.message, 'error');
    }
  }

  function exportAdminCsv(type) {
    const params = getAdminQueryParams({ type, page: 1, limit: 5000 });
    const base = Utils.getApiBase() || '';
    window.open(`${base}/api/admin/github/export?${params.toString()}`, '_blank', 'noopener');
  }

  async function loadAdminGitHub(preserveFilters = false) {
    const el = document.getElementById('adminGitHubContent');
    if (!el) return;
    const saved = preserveFilters ? Object.fromEntries(getAdminQueryParams().entries()) : {};
    if (!preserveFilters) {
      el.innerHTML = `<div class="alert-box alert-info">Loading institution multi-repository GitHub analytics...</div>`;
    }
    try {
      const qs = preserveFilters ? `?${getAdminQueryParams().toString()}` : '?limit=25';
      const data = await ApiClient.get(`/api/admin/github/overview${qs}`, { roleHint: 'admin' });
      adminOverviewCache = data;
      const { stats, teamAdoption = [], gameCommitActivity = [], repositories = [], activities = [], analytics = {}, syncLogs = [] } = data;
      const uniqueGames = [...new Map(repositories.map(r => [r.gameId, r.gameTitle || r.gameId])).entries()].sort((a, b) => a[0].localeCompare(b[0]));
      const uniqueDepts = [...new Set(teamAdoption.map(t => t.department).filter(Boolean))].sort();
      const uniqueMentors = [...new Set(teamAdoption.map(t => t.facultyMentor).filter(Boolean))].sort();

      el.innerHTML = `
        <div class="grid-5 mb-2">
          <div class="surface-card" style="padding:1rem;"><div class="text-xs text-muted">CONNECTED REPOS</div><div class="stat-value mt-1" style="color:var(--accent-emerald);">${stats.totalConnectedRepositories || 0}</div><div class="text-xs text-muted">of ${stats.totalAllocatedGames || 0} games</div></div>
          <div class="surface-card" style="padding:1rem;"><div class="text-xs text-muted">TOTAL COMMITS</div><div class="stat-value mt-1" style="color:var(--gold-deep);">${stats.totalCommits || 0}</div><div class="text-xs text-muted">${stats.uniqueCommitsPlatform || 0} SHA-indexed</div></div>
          <div class="surface-card" style="padding:1rem;"><div class="text-xs text-muted">TEAMS WITH GITHUB</div><div class="stat-value mt-1">${stats.teamsWithGitHub || 0} / ${stats.totalTeams || 0}</div><div class="text-xs text-muted">${stats.teamAdoptionPct || 0}% adoption</div></div>
          <div class="surface-card" style="padding:1rem;"><div class="text-xs text-muted">CONTRIBUTORS &amp; PRs</div><div class="stat-value mt-1">${stats.totalContributors || 0}</div><div class="text-xs text-muted">${stats.totalMergedPRs || 0} merged / ${stats.totalOpenPRs || 0} open PRs</div></div>
          <div class="surface-card" style="padding:1rem;"><div class="text-xs text-muted">ISSUES &amp; EVENTS</div><div class="stat-value mt-1">${stats.totalEvents || 0}</div><div class="text-xs text-muted">${stats.totalIssuesClosed || 0} closed / ${stats.totalIssuesOpen || 0} open issues</div></div>
        </div>

        <div class="surface-card mb-2" style="padding:1rem;">
          <div class="flex-between" style="flex-wrap:wrap; gap:0.5rem;">
            <div class="flex-center" style="gap:0.45rem; flex-wrap:wrap;">
              <button type="button" class="btn btn-primary btn-sm" onclick="GitHubModule.adminSyncAll('incremental', false)">Sync All (Incremental)</button>
              <button type="button" class="btn btn-secondary btn-sm" onclick="GitHubModule.adminSyncAll('full', false)">Full Resync All</button>
              <button type="button" class="btn btn-secondary btn-sm" onclick="GitHubModule.adminSyncAll('incremental', true)">Retry Failed</button>
            </div>
            <div class="flex-center" style="gap:0.45rem; flex-wrap:wrap;">
              <button type="button" class="btn btn-secondary btn-sm" onclick="GitHubModule.exportAdminCsv('leaderboard')">Export Leaderboard CSV</button>
              <button type="button" class="btn btn-secondary btn-sm" onclick="GitHubModule.exportAdminCsv('students')">Export Students CSV</button>
              <button type="button" class="btn btn-secondary btn-sm" onclick="GitHubModule.exportAdminCsv('departments')">Export Departments CSV</button>
            </div>
          </div>
          <div class="text-xs text-muted mt-1">Counting Policy: SHA-deduplicated per repository (<code>repositoryId + sha</code>); bots excluded from student totals; unmapped contributors flagged separately.</div>
        </div>

        <div class="grid-2 mb-2">
          <div class="surface-card" style="padding:1.1rem;">
            <h3 class="text-sm mb-2">Daily Commit Activity (Last 30 Days)</h3>
            ${(analytics.dailyTrends || []).length ? '<div style="height:190px;"><canvas id="adminGhDailyChart"></canvas></div>' : '<div class="text-xs text-muted">No daily commit history indexed yet. Click "Sync All" to index commits.</div>'}
          </div>
          <div class="surface-card" style="padding:1.1rem;">
            <h3 class="text-sm mb-2">Department Commit Distribution</h3>
            ${(analytics.departmentDistribution || []).length ? '<div style="height:190px;"><canvas id="adminGhDeptChart"></canvas></div>' : '<div class="text-xs text-muted">No department commit data available yet.</div>'}
          </div>
        </div>

        <div class="surface-card mb-2" style="padding:1.2rem;">
          <div class="flex-between mb-2" style="flex-wrap:wrap; gap:0.5rem;">
            <div>
              <h3 class="text-sm">Game-Wise Commit Leaderboard (${data.leaderboard?.total ?? gameCommitActivity.length})</h3>
              <p class="text-xs text-muted">Ranked dynamically by verified commits → merged PRs → unique contributors → team ID.</p>
            </div>
            <button type="button" class="btn btn-secondary btn-sm" onclick="GitHubModule.loadAdminGitHub(true)">Refresh</button>
          </div>
          <div class="flex-center mb-2" style="gap:0.45rem; flex-wrap:wrap;">
            <select id="adminLbPeriod" class="form-control" style="max-width:145px;" onchange="GitHubModule.applyAdminFilters()">
              <option value="all" ${saved.period === 'all' || !saved.period ? 'selected' : ''}>All Time</option>
              <option value="weekly" ${saved.period === 'weekly' ? 'selected' : ''}>Last 7 Days</option>
              <option value="monthly" ${saved.period === 'monthly' ? 'selected' : ''}>Last 30 Days</option>
              <option value="custom" ${saved.period === 'custom' ? 'selected' : ''}>Custom Range</option>
            </select>
            <div id="adminLbCustomDates" class="flex-center" style="display:${saved.period === 'custom' ? 'flex' : 'none'}; gap:0.35rem;">
              <input type="date" id="adminLbFrom" class="form-control" style="max-width:140px;" value="${Utils.escapeHtml(saved.from || '')}" onchange="GitHubModule.applyAdminFilters()" />
              <input type="date" id="adminLbTo" class="form-control" style="max-width:140px;" value="${Utils.escapeHtml(saved.to || '')}" onchange="GitHubModule.applyAdminFilters()" />
            </div>
            <select id="adminLbGameFilter" class="form-control" style="max-width:190px;" onchange="GitHubModule.applyAdminFilters()">
              <option value="">All Games (${uniqueGames.length})</option>
              ${uniqueGames.map(([gid, title]) => `<option value="${Utils.escapeHtml(gid)}" ${saved.gameId === gid ? 'selected' : ''}>${Utils.escapeHtml(gid)}: ${Utils.escapeHtml(title)}</option>`).join('')}
            </select>
            <select id="adminLbDeptFilter" class="form-control" style="max-width:140px;" onchange="GitHubModule.applyAdminFilters()">
              <option value="">All Depts</option>
              ${uniqueDepts.map(d => `<option value="${Utils.escapeHtml(d)}" ${saved.department === d ? 'selected' : ''}>${Utils.escapeHtml(d)}</option>`).join('')}
            </select>
            <select id="adminLbMentorFilter" class="form-control" style="max-width:170px;" onchange="GitHubModule.applyAdminFilters()">
              <option value="">All Mentors</option>
              ${uniqueMentors.map(m => `<option value="${Utils.escapeHtml(m)}" ${saved.mentor === m ? 'selected' : ''}>${Utils.escapeHtml(m)}</option>`).join('')}
            </select>
            <select id="adminLbStatusFilter" class="form-control" style="max-width:160px;" onchange="GitHubModule.applyAdminFilters()">
              <option value="all" ${!saved.statusFilter || saved.statusFilter === 'all' ? 'selected' : ''}>All Linked</option>
              <option value="most_active" ${saved.statusFilter === 'most_active' ? 'selected' : ''}>Most Active</option>
              <option value="most_improved" ${saved.statusFilter === 'most_improved' ? 'selected' : ''}>Most Improved (7d)</option>
              <option value="zero_commits" ${saved.statusFilter === 'zero_commits' ? 'selected' : ''}>Zero Commits</option>
              <option value="disconnected" ${saved.statusFilter === 'disconnected' ? 'selected' : ''}>Disconnected</option>
            </select>
            <input id="adminLbSearch" class="form-control" style="max-width:190px;" value="${Utils.escapeHtml(saved.search || '')}" placeholder="Search team, game, repo..." oninput="clearTimeout(window._ghLbT); window._ghLbT=setTimeout(()=>GitHubModule.applyAdminFilters(), 280);" />
          </div>
          <div class="table-wrap" style="max-height:360px; overflow-y:auto;">
            <table>
              <thead><tr><th>Rank</th><th>Game</th><th>Team &amp; Leader</th><th>Repository</th><th>Commits</th><th>Contribs</th><th>PRs</th><th>Issues</th><th>Last Activity</th><th>Status</th><th>Sync</th></tr></thead>
              <tbody id="adminGameLeaderboardBody"></tbody>
            </table>
          </div>
          <div id="adminLbPager" class="flex-between mt-2"></div>
        </div>

        <div class="surface-card mb-2" style="padding:1.2rem;">
          <div class="flex-between mb-2" style="flex-wrap:wrap; gap:0.5rem;">
            <div>
              <h3 class="text-sm">Individual Student Contribution Tracker (${(data.studentContributions || []).length})</h3>
              <p class="text-xs text-muted">Maps GitHub usernames to verified student IDs while flagging unmapped contributors transparently.</p>
            </div>
            <div class="flex-center" style="gap:0.45rem; flex-wrap:wrap;">
              <select id="adminStudentStatusFilter" class="form-control" style="max-width:175px;" onchange="GitHubModule.renderAdminStudentRows()">
                <option value="all">All Contributors</option>
                <option value="consistent">Consistent</option>
                <option value="zero_contributions">Zero Commits</option>
                <option value="stopped">Stopped (&gt;14d)</option>
                <option value="unmapped_identity">Unmapped GitHub</option>
                <option value="tracking_unavailable">No Linked Repo</option>
              </select>
              <input id="adminStudentSearch" class="form-control" style="max-width:200px;" placeholder="Search student or @github..." oninput="GitHubModule.renderAdminStudentRows()" />
            </div>
          </div>
          <form onsubmit="GitHubModule.adminMapIdentity(event)" class="flex-center mb-2" style="gap:0.45rem; flex-wrap:wrap;">
            <input id="mapTeamId" class="form-control" style="max-width:105px;" placeholder="Team (T214)" required />
            <input id="mapStudentId" class="form-control" style="max-width:130px;" placeholder="Reg No (24CSD014)" required />
            <input id="mapStudentName" class="form-control" style="max-width:170px;" placeholder="Student Name" required />
            <input id="mapGhUser" class="form-control" style="max-width:170px;" placeholder="GitHub Username" required />
            <button type="submit" class="btn btn-secondary btn-sm">Map GitHub Identity</button>
          </form>
          <div class="table-wrap" style="max-height:300px; overflow-y:auto;">
            <table>
              <thead><tr><th>Student ID</th><th>Name</th><th>GitHub</th><th>Team</th><th>Games</th><th>Commits</th><th>Last Activity</th><th>Status</th><th>Action</th></tr></thead>
              <tbody id="adminStudentsBody"></tbody>
            </table>
          </div>
        </div>

        <div class="surface-card mb-2" style="padding:1.2rem;">
          <div class="flex-between mb-2" style="flex-wrap:wrap; gap:0.5rem;">
            <h3 class="text-sm">All Student Teams Commit Tracker (${stats.totalTeams || 0} Teams)</h3>
            <div class="flex-center" style="gap:0.5rem; flex-wrap:wrap;">
              <select id="adminTeamCommitFilter" class="form-control" style="max-width:175px;" onchange="GitHubModule.renderAdminTeamCommitRows()">
                <option value="all">All Teams</option>
                <option value="commits">With Commits (&gt;0)</option>
                <option value="connected">Connected Repos</option>
                <option value="unconnected">Not Connected</option>
              </select>
              <input id="adminTeamCommitSearch" class="form-control" style="max-width:220px;" placeholder="Search Team, Leader, Mentor..." oninput="GitHubModule.renderAdminTeamCommitRows()" />
            </div>
          </div>
          <div class="table-wrap" style="max-height:320px; overflow-y:auto;">
            <table>
              <thead><tr><th>Team</th><th>Leader</th><th>Dept</th><th>Mentor</th><th>Connected / Allocated</th><th>Total Commits</th></tr></thead>
              <tbody id="adminTeamCommitsBody"></tbody>
            </table>
          </div>
        </div>

        <div class="surface-card mb-2" style="padding:1.2rem;">
          <h3 class="text-sm mb-2">Admin Shared-Repository Authorization</h3>
          <form onsubmit="GitHubModule.adminAuthorizeShared(event)" class="flex-center">
            <input id="ghAuthTeamId" class="form-control" style="max-width:110px;" placeholder="Team (T050)" required />
            <input id="ghAuthGameId" class="form-control" style="max-width:120px;" placeholder="Game (G0001)" required />
            <input id="ghAuthRepo" class="form-control" style="max-width:220px;" placeholder="owner/repo" required />
            <input id="ghAuthRepoId" type="number" class="form-control" style="max-width:135px;" placeholder="Repo ID" />
            <input id="ghAuthInstId" type="number" class="form-control" style="max-width:140px;" placeholder="Installation ID" />
            <button type="submit" class="btn btn-secondary btn-sm">Authorize Shared Repo</button>
          </form>
        </div>

        <div class="surface-card mb-2" style="padding:1.2rem;">
          <h3 class="text-sm mb-2">Manage Connected Repositories (${repositories.length})</h3>
          <div class="table-wrap" style="max-height:260px; overflow-y:auto;">
            <table>
              <thead><tr><th>Team</th><th>Game</th><th>Repository</th><th>Commits</th><th>PRs</th><th>Sync Status</th><th>Actions</th></tr></thead>
              <tbody>
                ${repositories.map(r => `
                  <tr>
                    <td class="mono"><strong>${Utils.escapeHtml(r.teamId)}</strong></td>
                    <td class="text-xs"><span class="badge badge-purple mono">${Utils.escapeHtml(r.gameId)}</span> ${Utils.escapeHtml(r.gameTitle || '')}</td>
                    <td><a href="${Utils.escapeHtml(r.htmlUrl)}" target="_blank" rel="noopener noreferrer">${Utils.escapeHtml(r.fullName)}</a> ${r.multiTeamAuthorized ? '<span class="badge badge-amber">Shared Auth</span>' : ''}</td>
                    <td class="mono">${r.commitCount || 0}</td>
                    <td class="text-xs">${r.pullRequestsSummary?.open || 0}o / ${r.pullRequestsSummary?.merged || 0}m</td>
                    <td><span class="badge ${r.syncStatus === 'Error' ? 'badge-rose' : 'badge-blue'}">${Utils.escapeHtml(r.syncStatus)}</span></td>
                    <td class="flex-center" style="gap:0.3rem;"><button type="button" class="btn btn-secondary btn-sm" onclick="GitHubModule.adminSyncRepo('${Utils.escapeHtml(r.repositoryId)}')">Sync</button><button type="button" class="btn btn-danger btn-sm" onclick="GitHubModule.adminDisconnect('${Utils.escapeHtml(r.teamId)}', '${Utils.escapeHtml(r._id || r.repositoryId)}')">Disconnect</button></td>
                  </tr>`).join('') || '<tr><td colspan="7" class="text-muted">No connected repositories yet.</td></tr>'}
              </tbody>
            </table>
          </div>
        </div>

        <div class="grid-2">
          <div class="surface-card" style="padding:1.2rem;">
            <h3 class="text-sm mb-2">Synchronization History &amp; Errors (${syncLogs.length})</h3>
            <div style="max-height:260px; overflow-y:auto; display:grid; gap:0.4rem;">
              ${syncLogs.map(l => `<div class="text-xs" style="padding:0.45rem; border:1px solid var(--border-subtle); border-radius:6px;"><span class="badge ${l.status === 'Success' ? 'badge-green' : l.status === 'Failed' ? 'badge-rose' : 'badge-amber'}">${Utils.escapeHtml(l.status)}</span> <span class="badge badge-slate mono">${Utils.escapeHtml(l.mode)}</span> <strong>${Utils.escapeHtml(l.repoFullName || l.scope)}</strong> · +${l.newCommitsInserted || 0} new / ${l.deduplicatedCommits || 0} dedup (${l.durationMs || 0}ms)${l.errorMessage ? `<div style="color:var(--accent-rose);">${Utils.escapeHtml(l.errorMessage)}</div>` : ''}</div>`).join('') || '<div class="text-xs text-muted">No sync runs logged yet.</div>'}
            </div>
          </div>
          <div class="surface-card" style="padding:1.2rem;">
            <h3 class="text-sm mb-2">Institution GitHub Activity Log (${activities.length})</h3>
            <div style="max-height:260px; overflow-y:auto; display:grid; gap:0.4rem;">
              ${activities.map(a => `<div class="text-xs" style="padding:0.4rem; border:1px solid var(--border-subtle); border-radius:6px;"><span class="badge badge-purple mono">${Utils.escapeHtml(a.teamId)}</span> ${a.gameId ? `<span class="badge badge-slate mono">${Utils.escapeHtml(a.gameId)}</span>` : ''} <span class="badge badge-blue">${Utils.escapeHtml(a.eventType)}</span> <strong>${Utils.escapeHtml(a.summary)}</strong> <span class="text-muted">· ${Utils.escapeHtml(a.actorLogin)} (${new Date(a.occurredAt).toLocaleString()})</span></div>`).join('') || '<div class="text-xs text-muted">No activity recorded yet.</div>'}
            </div>
          </div>
        </div>
      `;
      renderAdminLeaderboardRows();
      renderAdminStudentRows();
      renderAdminTeamCommitRows();
      renderAdminCharts(analytics);
    } catch (err) {
      el.innerHTML = `<div class="alert-box alert-danger">${Utils.escapeHtml(err.message)}</div>`;
    }
  }

  async function adminAuthorizeShared(e) {
    e.preventDefault();
    try {
      await ApiClient.post('/api/admin/github/authorize-shared', {
        teamId: document.getElementById('ghAuthTeamId').value.trim(),
        gameId: document.getElementById('ghAuthGameId').value.trim(),
        fullName: document.getElementById('ghAuthRepo').value.trim(),
        repositoryId: document.getElementById('ghAuthRepoId').value || 0,
        installationId: document.getElementById('ghAuthInstId').value || 0
      }, { roleHint: 'admin' });
      Utils.toast('Shared repository authorized.', 'success');
      loadAdminGitHub();
    } catch (err) {
      Utils.toast(err.message, 'error');
    }
  }

  async function adminDisconnect(teamId, repositoryId = '') {
    if (!confirm(`Disconnect GitHub repository for ${teamId}?`)) return;
    try {
      const p = repositoryId
        ? `/api/admin/github/repositories/${encodeURIComponent(teamId)}/${encodeURIComponent(repositoryId)}`
        : `/api/admin/github/repositories/${encodeURIComponent(teamId)}`;
      await ApiClient.del(p, { roleHint: 'admin' });
      Utils.toast(`Disconnected repository for ${teamId}.`, 'info');
      loadAdminGitHub();
    } catch (err) {
      Utils.toast(err.message, 'error');
    }
  }

  checkCallbackParam();

  return {
    hasPendingCallback: () => Boolean(pendingSelectionToken || pendingNotice),
    loadTeamGitHub,
    startInstall,
    syncExistingInstallation,
    connectGameRepo,
    syncRepo,
    disconnectRepo,
    openRepoActivityModal,
    loadMentorGitHub,
    loadAdminGitHub,
    renderAdminLeaderboardRows,
    renderAdminStudentRows,
    renderAdminTeamCommitRows,
    goAdminLbPage,
    applyAdminFilters,
    adminSyncAll,
    adminSyncRepo,
    prefillIdentity,
    adminMapIdentity,
    adminDeleteIdentity,
    exportAdminCsv,
    adminAuthorizeShared,
    adminDisconnect
  };
})();
