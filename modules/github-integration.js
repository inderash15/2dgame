'use strict';

window.GitHubModule = (() => {
  const PENDING_TOKEN_KEY = 'gh_pending_install_token_v1';
  let pendingSelectionToken = null;
  let pendingNotice = null;
  let pendingError = null;
  let availableReposCache = [];
  let syncFeedback = null;
  let repoSearchQuery = '';
  let repoOwnerFilter = '';

  function checkCallbackParam() {
    try {
      const saved = sessionStorage.getItem(PENDING_TOKEN_KEY);
      if (saved) pendingSelectionToken = saved;
      const params = new URLSearchParams(window.location.search);
      const token = params.get('github_install');
      const pend = params.get('github_install_pending');
      const errMsg = params.get('github_install_error');
      if (token) {
        pendingSelectionToken = token;
        sessionStorage.setItem(PENDING_TOKEN_KEY, token);
      }
      if (pend) pendingNotice = 'Installation request sent to your GitHub organization administrator. Return once approved.';
      if (errMsg) pendingError = errMsg;
      if (token || pend || errMsg) {
        const cleanUrl = window.location.pathname + window.location.hash;
        window.history.replaceState({}, document.title, cleanUrl);
      }
    } catch { /* ignore */ }
  }

  function clearPendingSelection() {
    pendingSelectionToken = null;
    try { sessionStorage.removeItem(PENDING_TOKEN_KEY); } catch { /* ignore */ }
  }

  function getFilteredAvailableRepos(availRepos = availableReposCache) {
    const q = String(repoSearchQuery || '').trim().toLowerCase();
    const ownerFilter = String(repoOwnerFilter || '').trim().toLowerCase();
    return (availRepos || []).filter(r => {
      const acct = String(r.accountLogin || r.owner?.login || r.owner || '').toLowerCase();
      if (ownerFilter && acct !== ownerFilter) return false;
      if (!q) return true;
      const fullName = String(r.fullName || r.full_name || '').toLowerCase();
      const name = String(r.name || r.repositoryName || '').toLowerCase();
      return fullName.includes(q) || name.includes(q) || acct.includes(q);
    });
  }

  function renderRepoDropdownOptions(availRepos) {
    if (!availRepos.length) {
      const emptyMsg = availableReposCache.length > 0
        ? 'No repositories match your current search/account filter'
        : 'No repositories accessible (click + Add GitHub Account above)';
      return `<option value="">${Utils.escapeHtml(emptyMsg)}</option>`;
    }
    const formatOpt = (r) => {
      const disabled = r.alreadyLinkedToThisTeam || r.linkedToOtherTeam;
      const ownerLogin = r.accountLogin || r.owner?.login || r.owner || '';
      const repoIdVal = r.repositoryId || r.id || 0;
      const fullNameVal = r.fullName || r.full_name || '';
      const isPriv = r.isPrivate ?? r.private;
      const branch = r.defaultBranch || r.default_branch || 'main';
      const suffix = r.alreadyLinkedToThisTeam
        ? ` (Linked to ${r.linkedGameId})`
        : r.linkedToOtherTeam
          ? ' (Owned by another team)'
          : ` (@${ownerLogin} · ${isPriv ? 'Private' : 'Public'} · ${branch})`;
      return `<option value="${Utils.escapeHtml(fullNameVal)}" data-repo-id="${repoIdVal}" data-installation-id="${r.installationId || 0}" ${disabled ? 'disabled' : ''}>${Utils.escapeHtml(fullNameVal)}${Utils.escapeHtml(suffix)}</option>`;
    };

    const grouped = new Map();
    for (const r of availRepos) {
      const acct = r.accountLogin || r.owner?.login || r.owner || 'GitHub Account';
      if (!grouped.has(acct)) grouped.set(acct, []);
      grouped.get(acct).push(r);
    }

    if (grouped.size <= 1) {
      return '<option value="">Select a GitHub repository...</option>' + availRepos.map(formatOpt).join('');
    }
    const optgroups = [...grouped.entries()].map(([acct, list]) =>
      `<optgroup label="@${Utils.escapeHtml(acct)} (${list.length})">${list.map(formatOpt).join('')}</optgroup>`
    ).join('');
    return '<option value="">Select a repository from any linked member account...</option>' + optgroups;
  }

  function filterRepoDropdowns() {
    const searchEl = document.getElementById('ghRepoSearchInput');
    const ownerEl = document.getElementById('ghRepoOwnerFilter');
    if (searchEl) repoSearchQuery = searchEl.value || '';
    if (ownerEl) repoOwnerFilter = ownerEl.value || '';
    const filtered = getFilteredAvailableRepos();
    const optsHtml = renderRepoDropdownOptions(filtered);
    document.querySelectorAll('select[id^="repoSelect_"]').forEach((sel) => {
      const prev = sel.value;
      sel.innerHTML = optsHtml;
      if (prev && [...sel.options].some(o => o.value === prev && !o.disabled)) {
        sel.value = prev;
      }
    });
    const countEl = document.getElementById('ghRepoFilterCount');
    if (countEl) {
      countEl.textContent = `${filtered.length} of ${availableReposCache.length} repos shown`;
    }
  }

  function prefillSyncUsername(username = '') {
    const input = document.getElementById('ghSyncAccountInput');
    if (!input) return;
    input.value = String(username || '').replace(/^@/, '').trim();
    input.focus();
    input.scrollIntoView({ behavior: 'smooth', block: 'center' });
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
      const installations = Array.isArray(reposData.installations) && reposData.installations.length
        ? reposData.installations
        : (installation?.installationId ? [installation] : []);
      const games = gamesData.games || [];
      const unlinkedGames = gamesData.unlinkedGames || [];
      const totalAllocated = gamesData.totalAllocated || 0;
      const connectedCount = gamesData.connectedCount || 0;
      const activities = actData.activities || [];
      const pct = totalAllocated > 0 ? Math.round((connectedCount / totalAllocated) * 100) : 0;

      availableReposCache = [];
      let availError = '';
      let installationErrors = [];
      if (configured && (pendingSelectionToken || installations.length > 0)) {
        try {
          const q = pendingSelectionToken ? `?selectionToken=${encodeURIComponent(pendingSelectionToken)}` : '';
          const availData = await ApiClient.get(`/api/github/me/available-repositories${q}`, { roleHint: 'team_leader' });
          availableReposCache = availData.repositories || [];
          installationErrors = availData.installationErrors || [];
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

      const errorBanner = pendingError
        ? `<div class="alert-box alert-danger mb-2">${Utils.escapeHtml(pendingError)}</div>`
        : '';
      pendingError = null;

      const configWarning = !configured
        ? `<div class="alert-box alert-warn mb-2"><strong>GitHub App Pending Configuration:</strong> Administrator must configure <code>GITHUB_APP_ID</code>, <code>GITHUB_APP_SLUG</code>, and <code>GITHUB_PRIVATE_KEY</code> on the server.</div>`
        : '';

      const availBanner = availError
        ? `<div class="alert-box alert-warn mb-2">${Utils.escapeHtml(availError)}</div>`
        : '';

      const errByInst = new Map((installationErrors || []).map(e => [Number(e.installationId), e]));
      const partialErrBanner = installationErrors.length > 0
        ? `<div class="alert-box alert-warn mb-2">${installationErrors.map(e => `Could not fetch repositories from <strong>@${Utils.escapeHtml(e.accountLogin || String(e.installationId))}</strong>: ${Utils.escapeHtml(e.error)}`).join('<br>')}</div>`
        : '';

      const hasInstall = Boolean(installations.length > 0 || availableReposCache.length > 0);
      const activityFilterId = document.getElementById('ghActivityGameFilter')?.value || '';
      const filteredActivities = activities.filter(a => !activityFilterId || a.gameId === activityFilterId);

      const maxSlotTarget = Math.max(4, installations.length);
      const syncBanner = syncFeedback
        ? `<div class="alert-box ${syncFeedback.type === 'error' ? 'alert-danger' : 'alert-success'} mt-2" id="ghSyncFeedback">${Utils.escapeHtml(syncFeedback.message)}</div>`
        : `<div id="ghSyncFeedback" style="display:none;"></div>`;

      const connectionsSectionHtml = `
        <div class="surface-card mb-2" style="padding:1.25rem;">
          <div class="flex-between mb-2" style="gap:0.65rem; flex-wrap:wrap;">
            <div>
              <div class="text-xs text-muted" style="letter-spacing:0.06em; font-weight:700;">GITHUB CONNECTIONS</div>
              <h3 class="text-sm" style="margin-top:0.15rem;">Team Member Personal GitHub Accounts</h3>
              <p class="text-xs text-muted">Each team member can link their own personal GitHub account independently without overwriting other teammates.</p>
            </div>
            <div class="flex-center" style="gap:0.5rem; flex-wrap:wrap;">
              <span class="badge ${installations.length >= 4 ? 'badge-green' : installations.length > 0 ? 'badge-blue' : 'badge-amber'}">Connected Accounts: ${installations.length}/${maxSlotTarget}</span>
              ${configured ? `<button type="button" class="btn btn-primary btn-sm" onclick="GitHubModule.startInstall()">+ Add GitHub Account</button>` : ''}
            </div>
          </div>

          ${(installations.length > 0 || configured) ? `
            <div class="gh-accounts-grid">
              ${installations.map((inst, idx) => {
                const errInfo = errByInst.get(Number(inst.installationId));
                const login = inst.accountLogin || String(inst.installationId);
                const initials = login.slice(0, 2).toUpperCase();
                const avatar = inst.avatarUrl
                  ? `<img src="${Utils.escapeHtml(inst.avatarUrl)}" alt="@${Utils.escapeHtml(login)}" width="34" height="34" style="border-radius:10px; border:1px solid var(--border-subtle); flex-shrink:0; object-fit:cover;" />`
                  : `<span style="width:34px; height:34px; border-radius:10px; display:inline-flex; align-items:center; justify-content:center; font-size:0.74rem; font-weight:700; background:var(--gold-soft); color:var(--gold-deep); border:1px solid var(--border-subtle); flex-shrink:0;">${Utils.escapeHtml(initials)}</span>`;
                return `
                  <div class="gh-account-card">
                    <div class="gh-account-card-head">
                      ${avatar}
                      <span class="badge ${errInfo ? 'badge-rose' : 'badge-green'}" style="font-size:0.66rem;">Member ${idx + 1} · ${errInfo ? 'Check Access' : 'Connected'}</span>
                    </div>
                    <div style="min-width:0;">
                      <div class="text-sm" style="font-weight:700; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">@${Utils.escapeHtml(login)}</div>
                      <div class="text-xs text-muted mono mt-1" title="Installation #${Utils.escapeHtml(inst.installationId)}">#${Utils.escapeHtml(inst.installationId)} · ${errInfo ? 'Error' : 'Active'}</div>
                    </div>
                    <button type="button" class="btn btn-danger btn-sm" style="width:100%; border-radius:999px;" onclick="GitHubModule.removeInstallation(${Number(inst.installationId)}, '${Utils.escapeHtml(login)}')" aria-label="Disconnect @${Utils.escapeHtml(login)}">Disconnect</button>
                  </div>`;
              }).join('')}
              ${Array.from({ length: Math.max(0, maxSlotTarget - installations.length) }, (_, slotOffset) => {
                const slotNum = installations.length + slotOffset + 1;
                if (configured && slotOffset === 0) {
                  return `
                    <form onsubmit="GitHubModule.syncExistingInstallation(event)" class="gh-account-card">
                      <div class="gh-account-card-head">
                        <span style="width:34px; height:34px; border-radius:10px; display:inline-flex; align-items:center; justify-content:center; background:var(--gold-soft); color:var(--gold-deep); border:1px solid var(--border-subtle); flex-shrink:0;"><i data-lucide="user-plus" width="16"></i></span>
                        <span class="badge badge-amber" style="font-size:0.66rem;">Member ${slotNum} · Sync</span>
                      </div>
                      <div>
                        <label for="ghSyncAccountInput" class="text-xs" style="display:block; font-weight:700; margin-bottom:0.35rem;">Sync GitHub Account by Username</label>
                        <input type="text" id="ghSyncAccountInput" class="form-control" style="width:100%;" placeholder="GitHub username (e.g., member2)" required />
                      </div>
                      <button type="submit" id="ghSyncAccountBtn" class="btn btn-secondary btn-sm" style="width:100%; border-radius:999px;">Sync Account</button>
                      ${syncBanner}
                    </form>`;
                }
                return `
                  <div class="gh-account-card" style="border-style:dashed;">
                    <div class="gh-account-card-head">
                      <span style="width:34px; height:34px; border-radius:10px; display:inline-flex; align-items:center; justify-content:center; background:var(--bg-elevated); color:var(--text-muted); border:1px solid var(--border-subtle); flex-shrink:0;"><i data-lucide="user" width="16"></i></span>
                      <span class="badge badge-slate" style="font-size:0.66rem;">Member ${slotNum} · Open</span>
                    </div>
                    <div>
                      <div class="text-sm" style="font-weight:700;">Slot ${slotNum} Available</div>
                      <div class="text-xs text-muted mt-1">Link teammate's personal GitHub account.</div>
                    </div>
                    ${configured
                      ? `<button type="button" class="btn btn-secondary btn-sm" style="width:100%; border-radius:999px;" onclick="GitHubModule.startInstall()">+ Add GitHub Account</button>`
                      : `<span class="text-xs text-muted">GitHub App not configured</span>`}
                  </div>`;
              }).join('')}
            </div>` : `
            <div class="text-xs text-muted" style="padding:0.65rem 0.75rem; border:1px dashed var(--border-subtle); border-radius:10px;">
              No team member GitHub accounts connected yet.
            </div>`}
        </div>
      `;

      const uniqueOwners = [...new Set(availableReposCache.map(r => r.accountLogin || r.owner?.login || r.owner).filter(Boolean))].sort();
      const filteredAvail = getFilteredAvailableRepos();
      const repoFilterBarHtml = (hasInstall && unlinkedGames.length > 0 && configured)
        ? `
          <div class="surface-card mb-2" style="padding:0.9rem 1.15rem;">
            <div class="flex-between" style="gap:0.65rem; flex-wrap:wrap;">
              <div class="flex-center" style="gap:0.5rem; flex:1; flex-wrap:wrap; justify-content:flex-start;">
                <input type="search" id="ghRepoSearchInput" class="form-control" style="min-width:210px; max-width:320px;" value="${Utils.escapeHtml(repoSearchQuery)}" placeholder="Search repositories (@owner or repo name)..." oninput="GitHubModule.filterRepoDropdowns()" aria-label="Search repositories" />
                <select id="ghRepoOwnerFilter" class="form-control" style="max-width:220px;" onchange="GitHubModule.filterRepoDropdowns()" aria-label="Filter repositories by GitHub account">
                  <option value="">All Connected Accounts (${uniqueOwners.length})</option>
                  ${uniqueOwners.map(o => `<option value="${Utils.escapeHtml(o)}" ${repoOwnerFilter.toLowerCase() === o.toLowerCase() ? 'selected' : ''}>@${Utils.escapeHtml(o)}</option>`).join('')}
                </select>
              </div>
              <span class="text-xs text-muted mono" id="ghRepoFilterCount">${filteredAvail.length} of ${availableReposCache.length} repos shown</span>
            </div>
          </div>`
        : '';

      el.innerHTML = `
        ${errorBanner}${noticeBanner}${configWarning}${availBanner}${partialErrBanner}

        <div class="surface-card mb-2" style="padding:1.25rem;">
          <div class="flex-between mb-2" style="gap:0.65rem; flex-wrap:wrap;">
            <div>
              <h3 class="text-sm">Multi-Repository Connection Progress</h3>
              <p class="text-xs text-muted">Link one repository per allocated 2D game from any connected member GitHub account.</p>
            </div>
            <div class="flex-center">
              <span class="badge ${connectedCount === totalAllocated && totalAllocated > 0 ? 'badge-green' : 'badge-blue'}">${connectedCount} / ${totalAllocated} Repositories Connected (${pct}%)</span>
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
        </div>

        ${connectionsSectionHtml}

        ${unlinkedGames.length > 0 ? `
          <div class="surface-card mb-2" style="padding:1.15rem; border-left:3px solid var(--accent-amber);">
            <div class="flex-between mb-1">
              <h3 class="text-sm">Unlinked Allocated Games (${unlinkedGames.length})</h3>
              <span class="text-xs text-muted">${hasInstall ? 'Select a repository below and click Connect Repository' : 'Click "+ Add GitHub Account" above first to authorize repositories'}</span>
            </div>
            <div class="flex-center" style="gap:0.4rem;">
              ${unlinkedGames.map(g => `<span class="badge ${g.allocationType === 'ADDITIONAL' ? 'badge-additional' : 'badge-amber'} mono">${g.allocationType === 'ADDITIONAL' ? '[ADDITIONAL] ' : ''}${Utils.escapeHtml(g.gameId)}: ${Utils.escapeHtml(g.title)}</span>`).join('')}
            </div>
          </div>` : (totalAllocated > 0 ? `<div class="alert-box alert-success mb-2">All ${totalAllocated} allocated games have linked GitHub repositories.</div>` : '')}

        ${repoFilterBarHtml}

        ${(() => {
          const origGames = games.filter(g => g.allocationType !== 'ADDITIONAL');
          const addGames = games.filter(g => g.allocationType === 'ADDITIONAL');
          if (!games.length) {
            return `<div class="empty-state mb-3">No allocated games published for your team yet.</div>`;
          }
          if (!addGames.length) {
            return `<div style="display:grid; gap:0.85rem;" class="mb-3">${games.map(g => renderGameRepoCard(g, hasInstall, configured, filteredAvail)).join('')}</div>`;
          }
          return `
            <div class="mb-3">
              <div class="flex-between mb-1" style="flex-wrap:wrap; gap:0.5rem;">
                <h3 class="text-sm" style="margin:0;">Existing Games (${origGames.length})</h3>
                <span class="badge badge-blue mono">Original Allocation</span>
              </div>
              <div style="display:grid; gap:0.85rem;">
                ${origGames.map(g => renderGameRepoCard(g, hasInstall, configured, filteredAvail)).join('')}
              </div>
            </div>
            <div class="mb-3" style="padding:1rem; border:1px solid rgba(212,175,55,0.45); border-left:3px solid #d4af37; border-radius:12px;">
              <div class="flex-between mb-1" style="flex-wrap:wrap; gap:0.5rem;">
                <div class="flex-center" style="gap:0.45rem;">
                  <h3 class="text-sm" style="margin:0;">Additional Games (${addGames.length})</h3>
                  <span class="badge badge-additional">ADDITIONAL</span>
                </div>
                <span class="badge badge-green mono">Total: ${games.length}/10</span>
              </div>
              <div class="text-xs text-muted mb-2">Purely Additional — Complete your original ${origGames.length} allocated games first before starting these ${addGames.length} additional games.</div>
              <div style="display:grid; gap:0.85rem;">
                ${addGames.map(g => renderGameRepoCard(g, hasInstall, configured, filteredAvail)).join('')}
              </div>
            </div>
          `;
        })()}

        <div class="surface-card" style="padding:1.25rem;">
          <div class="flex-between mb-2">
            <h3 class="text-sm">Aggregated Team GitHub Activity (${filteredActivities.length})</h3>
            <select id="ghActivityGameFilter" class="form-control" style="max-width:240px;" onchange="GitHubModule.loadTeamGitHub()">
              <option value="">All Allocated Games</option>
              ${games.map(g => `<option value="${Utils.escapeHtml(g.gameId)}" ${activityFilterId === g.gameId ? 'selected' : ''}>${g.allocationType === 'ADDITIONAL' ? '[ADDITIONAL] ' : ''}${Utils.escapeHtml(g.gameId)}: ${Utils.escapeHtml(g.title)}</option>`).join('')}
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

  function renderGameRepoCard(g, hasInstall, configured, filteredAvail = availableReposCache) {
    const r = g.repository;
    const isAdd = g.allocationType === 'ADDITIONAL';
    if (!r) {
      return `
        <div class="surface-card" style="padding:1.1rem;${isAdd ? ' border-left:3px solid #d4af37;' : ''}">
          <div class="flex-between mb-2">
            <div>
              <span class="badge badge-purple mono">${Utils.escapeHtml(g.gameId)}</span>
              ${isAdd ? '<span class="badge badge-additional">ADDITIONAL</span>' : ''}
              <strong>${Utils.escapeHtml(g.title)}</strong>
              <span class="badge badge-slate">${Utils.escapeHtml(g.genre)}</span>
              <span class="badge ${Utils.diffBadgeClass(g.difficulty)}">${Utils.escapeHtml(g.difficulty)}</span>
            </div>
            <span class="badge badge-amber">Unlinked</span>
          </div>
          ${configured && hasInstall ? `
            <div class="flex-center" style="gap:0.5rem; flex-wrap:wrap;">
              <select id="repoSelect_${Utils.escapeHtml(g.gameId)}" class="form-control" style="flex:1; min-width:220px;">
                ${renderRepoDropdownOptions(filteredAvail)}
              </select>
              <button type="button" class="btn btn-primary btn-sm" onclick="GitHubModule.connectGameRepo('${Utils.escapeHtml(g.gameId)}')">Connect Repository</button>
            </div>` : `
            <div class="text-xs text-muted">${configured ? 'Click "+ Add GitHub Account" above first to authorize repositories for selection.' : 'Awaiting server GitHub App configuration.'}</div>`}
        </div>`;
    }

    const lc = r.latestCommit;
    const prs = r.pullRequestsSummary || { open: 0, closed: 0, merged: 0 };
    const repoKey = r._id || r.repositoryId;
    const ownerAcct = r.accountLogin || r.owner || '';
    const acctDisconnected = r.installationConnected === false;
    return `
      <div class="surface-card" style="padding:1.15rem; border-left:3px solid ${acctDisconnected ? 'var(--accent-rose)' : 'var(--accent-emerald)'};">
        <div class="flex-between mb-2" style="gap:0.5rem; flex-wrap:wrap;">
          <div>
            <span class="badge badge-purple mono">${Utils.escapeHtml(g.gameId)}</span>
            ${isAdd ? '<span class="badge badge-additional">ADDITIONAL</span>' : ''}
            <strong>${Utils.escapeHtml(g.title)}</strong>
            <span class="badge ${acctDisconnected ? 'badge-rose' : 'badge-green'}">${acctDisconnected ? `Account @${Utils.escapeHtml(ownerAcct)} Disconnected` : 'Linked'}</span>
            ${ownerAcct ? `<span class="badge badge-slate mono">@${Utils.escapeHtml(ownerAcct)}</span>` : ''}
            <span class="badge badge-blue mono">${Utils.escapeHtml(r.defaultBranch || 'main')}</span>
          </div>
          <div class="flex-center" style="gap:0.4rem; flex-wrap:wrap;">
            <a href="${Utils.escapeHtml(r.htmlUrl)}" target="_blank" rel="noopener noreferrer" class="btn btn-secondary btn-sm">${Utils.escapeHtml(r.fullName)} ↗</a>
            ${acctDisconnected
              ? `<button type="button" class="btn btn-secondary btn-sm" onclick="GitHubModule.prefillSyncUsername('${Utils.escapeHtml(ownerAcct)}')">Reconnect @${Utils.escapeHtml(ownerAcct)}</button>`
              : `<button type="button" class="btn btn-primary btn-sm" onclick="GitHubModule.syncRepo('${Utils.escapeHtml(repoKey)}')">Sync</button>`}
            <button type="button" class="btn btn-secondary btn-sm" onclick="GitHubModule.openRepoActivityModal('${Utils.escapeHtml(repoKey)}', '${Utils.escapeHtml(g.gameId)}')">Activity</button>
            <button type="button" class="btn btn-danger btn-sm" onclick="GitHubModule.disconnectRepo('${Utils.escapeHtml(repoKey)}', '${Utils.escapeHtml(g.gameId)}')">Disconnect</button>
          </div>
        </div>
        ${acctDisconnected ? `
          <div class="alert-box alert-warn mb-2" style="padding:0.5rem 0.75rem; font-size:0.78rem;">
            Member account <strong>@${Utils.escapeHtml(ownerAcct)}</strong> is disconnected from this team workspace. Historical commits remain saved, and live syncing is paused until <strong>@${Utils.escapeHtml(ownerAcct)}</strong> is reconnected.
          </div>` : ''}
        <div class="grid-5 mb-1">
          <div><div class="text-xs text-muted">REPOSITORY</div><strong class="text-xs mono">${Utils.escapeHtml(r.fullName)}</strong></div>
          <div><div class="text-xs text-muted">COMMITS</div><strong>${r.commitCount ?? (r.recentCommits?.length || 0)}</strong></div>
          <div><div class="text-xs text-muted">PULL REQUESTS</div><strong class="text-xs">${prs.open} Open · ${prs.merged} Merged · ${prs.closed} Closed</strong></div>
          <div><div class="text-xs text-muted">SYNC STATUS</div><span class="badge ${acctDisconnected || r.syncStatus === 'Error' ? 'badge-rose' : 'badge-green'}">${acctDisconnected ? 'Account Disconnected' : Utils.escapeHtml(r.syncStatus || 'Synced')}</span></div>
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
    const inputEl = document.getElementById('ghSyncAccountInput');
    const btnEl = document.getElementById('ghSyncAccountBtn');
    const feedbackEl = document.getElementById('ghSyncFeedback');
    const val = (inputEl?.value || '').trim();
    if (!val) return;

    if (btnEl) { btnEl.disabled = true; btnEl.textContent = 'Syncing...'; }
    if (feedbackEl) { feedbackEl.style.display = 'none'; }

    try {
      const payload = /^\d+$/.test(val) ? { installationId: Number(val) } : { accountLogin: val };
      const data = await ApiClient.post('/api/github/me/installation', payload, { roleHint: 'team_leader' });
      const msg = `Connected @${data.installation?.accountLogin || val} (Installation #${data.installation?.installationId}).`;
      syncFeedback = { type: 'success', message: msg };
      Utils.toast(msg, 'success');
      await loadTeamGitHub();
    } catch (err) {
      syncFeedback = { type: 'error', message: err.message };
      if (feedbackEl) {
        feedbackEl.className = 'alert-box alert-danger mt-2';
        feedbackEl.style.display = 'block';
        feedbackEl.textContent = err.message;
      }
      Utils.toast(err.message, 'error');
    } finally {
      if (btnEl) { btnEl.disabled = false; btnEl.textContent = 'Sync Account'; }
    }
  }

  async function removeInstallation(installationId, accountLogin = '') {
    const label = accountLogin ? `@${accountLogin}` : `#${installationId}`;
    if (!confirm(`Disconnect GitHub account ${label} from this team workspace?\n\nAlready-linked repositories and historical commits stay preserved, and future syncing for ${label} will pause until reconnected.`)) return;
    try {
      await ApiClient.del(`/api/github/me/installations/${encodeURIComponent(installationId)}`, { roleHint: 'team_leader' });
      syncFeedback = { type: 'success', message: `Disconnected GitHub account ${label}. Historical commits stay preserved.` };
      Utils.toast(`Disconnected GitHub account ${label}.`, 'info');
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
    const opt = sel.options[sel.selectedIndex];
    const repoIdAttr = opt?.dataset?.repoId;
    const instIdAttr = opt?.dataset?.installationId;
    try {
      await ApiClient.post('/api/github/me/repositories', {
        gameId,
        fullName,
        repositoryId: repoIdAttr ? Number(repoIdAttr) : 0,
        installationId: instIdAttr ? Number(instIdAttr) : 0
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

  let mentorGitHubViewMode = 'cards';
  function setMentorGitHubViewMode(mode) {
    mentorGitHubViewMode = mode === 'list' ? 'list' : 'cards';
    document.getElementById('btnMentorGhCards')?.classList.toggle('active', mentorGitHubViewMode === 'cards');
    document.getElementById('btnMentorGhList')?.classList.toggle('active', mentorGitHubViewMode === 'list');
    document.querySelectorAll('.mentor-gh-cards-wrap').forEach(el => { el.style.display = mentorGitHubViewMode === 'cards' ? 'grid' : 'none'; });
    document.querySelectorAll('.mentor-gh-list-wrap').forEach(el => { el.style.display = mentorGitHubViewMode === 'list' ? 'block' : 'none'; });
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
      const isCards = mentorGitHubViewMode === 'cards';
      el.innerHTML = `
        <div class="surface-card mb-2" style="padding:1.2rem;">
          <div class="flex-between mb-2" style="gap:0.5rem; flex-wrap:wrap;">
            <h3 class="text-sm" style="margin:0;">Assigned Teams GitHub Coverage (${teamSummary.length} Teams)</h3>
            <div class="flex-center" style="gap:0.5rem;">
              <div class="fx-pill-group" role="group" aria-label="GitHub View Mode">
                <button type="button" class="fx-pill-tab ${isCards ? 'active' : ''}" id="btnMentorGhCards" onclick="GitHubModule.setMentorGitHubViewMode('cards')"><i data-lucide="layout-grid" width="14"></i> Cards</button>
                <button type="button" class="fx-pill-tab ${!isCards ? 'active' : ''}" id="btnMentorGhList" onclick="GitHubModule.setMentorGitHubViewMode('list')"><i data-lucide="list" width="14"></i> List</button>
              </div>
              <button type="button" class="btn btn-secondary btn-sm" onclick="GitHubModule.loadMentorGitHub()">Refresh</button>
            </div>
          </div>
          <div class="team-cards-grid mentor-gh-cards-wrap" style="display:${isCards ? 'grid' : 'none'};">
            ${teamSummary.map(t => `
              <div class="team-card-item">
                <div class="team-card-head">
                  <span class="team-card-avatar mono">${Utils.escapeHtml(t.teamId)}</span>
                  <span class="badge badge-amber">${Utils.escapeHtml(t.department)}</span>
                </div>
                <div>
                  <h4 class="team-card-title">${Utils.escapeHtml(t.leaderName)}</h4>
                  <div class="team-card-meta mt-1">
                    <div>Repos Linked: <span class="badge ${t.connectedRepositories === t.allocatedGames && t.allocatedGames > 0 ? 'badge-green' : 'badge-blue'}">${t.connectedRepositories} / ${t.allocatedGames}</span></div>
                    <div>Total Commits: <span class="badge ${t.totalCommits > 0 ? 'badge-green' : 'badge-slate'} mono">${t.totalCommits}</span></div>
                  </div>
                </div>
                <div class="team-card-badges">
                  ${(t.repositories || []).length ? (t.repositories || []).map(r => `<span class="badge badge-slate mono" title="${Utils.escapeHtml(r.fullName)}">${Utils.escapeHtml(r.gameId)}: ${r.commitCount || 0}</span>`).join(' ') : '<span class="text-xs text-muted">No repositories linked</span>'}
                </div>
              </div>`).join('') || '<div class="text-muted text-sm">No assigned teams.</div>'}
          </div>
          <div class="table-wrap mentor-gh-list-wrap" style="display:${isCards ? 'none' : 'block'};">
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
          <div class="team-cards-grid mentor-gh-cards-wrap" style="display:${isCards ? 'grid' : 'none'};">
            ${repos.map(r => `
              <div class="team-card-item">
                <div class="team-card-head">
                  <span class="team-card-avatar mono">${Utils.escapeHtml(r.teamId)}</span>
                  <span class="badge badge-purple mono">${Utils.escapeHtml(r.gameId)}</span>
                </div>
                <div>
                  <h4 class="team-card-title">${Utils.escapeHtml(r.gameTitle || r.fullName)}</h4>
                  <div class="team-card-meta mt-1">
                    <div><a href="${Utils.escapeHtml(r.htmlUrl)}" target="_blank" rel="noopener noreferrer" class="mono text-xs">${Utils.escapeHtml(r.fullName)}</a></div>
                    <div>Branch: <strong class="mono">${Utils.escapeHtml(r.defaultBranch)}</strong> · PRs: <strong>${r.pullRequestsSummary?.open || 0}</strong> open / <strong>${r.pullRequestsSummary?.merged || 0}</strong> merged</div>
                    <div class="text-xs text-muted">${Utils.escapeHtml(r.latestCommit?.message || 'No commits synced yet')}</div>
                  </div>
                </div>
                <div class="team-card-foot">
                  <div class="team-card-badges">
                    <span class="badge ${(r.commitCount || 0) > 0 ? 'badge-green' : 'badge-slate'} mono">${r.commitCount || 0} commits</span>
                    <span class="text-xs text-muted">${r.lastSyncedAt ? new Date(r.lastSyncedAt).toLocaleDateString() : '—'}</span>
                  </div>
                </div>
              </div>`).join('') || '<div class="text-muted text-sm">None of your assigned teams have connected GitHub repositories yet.</div>'}
          </div>
          <div class="table-wrap mentor-gh-list-wrap" style="display:${isCards ? 'none' : 'block'};">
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
          <td class="text-xs"><strong class="mono">${Utils.escapeHtml(r.teamId)}</strong> · ${Utils.escapeHtml(r.leaderName || '')}</td>
          <td class="mono"><span class="badge ${r.commitCount > 0 ? 'badge-green' : 'badge-slate'}"><strong>${r.commitCount}</strong></span></td>
          <td>${statusBadge}</td>
          <td><button type="button" class="btn btn-secondary btn-sm" onclick="GitHubModule.adminSyncRepo('${Utils.escapeHtml(r.repositoryId)}')">Sync</button></td>
          <td class="text-xs">${Utils.escapeHtml(r.department || '—')}</td>
          <td class="text-xs">${Utils.escapeHtml(r.facultyMentor || '—')}</td>
        </tr>`;
    }).join('') || '<tr><td colspan="7" class="text-muted">No matching game repositories found.</td></tr>';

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

    const depts = analytics?.departmentDistribution || [];
    const connCanvas = document.getElementById('adminGhDeptConnChart');
    if (connCanvas && depts.length > 0) {
      adminCharts.deptConn = new Chart(connCanvas, {
        type: 'bar',
        data: {
          labels: depts.map(d => d.department),
          datasets: [
            { label: 'Total Teams Needed', data: depts.map(d => d.totalTeams || 0), backgroundColor: 'rgba(148, 163, 184, 0.45)', borderRadius: 5 },
            { label: 'Connected Teams', data: depts.map(d => d.connectedTeams || 0), backgroundColor: '#10b981', borderRadius: 5 }
          ]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: { legend: { display: true, position: 'top' } },
          scales: { y: { beginAtZero: true } }
        }
      });
    }

    const deptCanvas = document.getElementById('adminGhDeptChart');
    if (deptCanvas && depts.length > 0) {
      adminCharts.dept = new Chart(deptCanvas, {
        type: 'bar',
        data: {
          labels: depts.map(d => d.department),
          datasets: [{ label: 'Total Commits', data: depts.map(d => d.commits || 0), backgroundColor: '#2563eb', borderRadius: 5 }]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: { legend: { display: false } },
          scales: { y: { beginAtZero: true } }
        }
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
        <div class="grid-3 mb-2">
          <div class="surface-card" style="padding:1rem;"><div class="text-xs text-muted">CONNECTED REPOS</div><div class="stat-value mt-1" style="color:var(--accent-emerald);">${stats.totalConnectedRepositories || 0}</div><div class="text-xs text-muted">of ${stats.totalAllocatedGames || 0} games</div></div>
          <div class="surface-card" style="padding:1rem;"><div class="text-xs text-muted">TOTAL COMMITS</div><div class="stat-value mt-1" style="color:var(--gold-deep);">${stats.totalCommits || 0}</div><div class="text-xs text-muted">${stats.uniqueCommitsPlatform || 0} SHA-indexed</div></div>
          <div class="surface-card" style="padding:1rem;"><div class="text-xs text-muted">TEAMS WITH GITHUB</div><div class="stat-value mt-1">${stats.teamsWithGitHub || 0} / ${stats.totalTeams || 0}</div><div class="text-xs text-muted">${stats.teamAdoptionPct || 0}% adoption</div></div>
        </div>

        <div class="surface-card mb-2" style="padding:0.8rem 1rem;">
          <div class="flex-between" style="flex-wrap:wrap; gap:0.5rem;">
            <div class="flex-center" style="gap:0.45rem; flex-wrap:wrap;">
              <button type="button" class="btn btn-primary btn-sm" onclick="GitHubModule.adminSyncAll('incremental', false)">Sync All</button>
              <button type="button" class="btn btn-secondary btn-sm" onclick="GitHubModule.adminSyncAll('incremental', true)">Retry Failed</button>
            </div>
            <div class="flex-center" style="gap:0.45rem; flex-wrap:wrap;">
              <button type="button" class="btn btn-secondary btn-sm" onclick="GitHubModule.exportAdminCsv('leaderboard')">Export Leaderboard CSV</button>
              <button type="button" class="btn btn-secondary btn-sm" onclick="GitHubModule.exportAdminCsv('departments')">Export Departments CSV</button>
            </div>
          </div>
        </div>

        <div class="grid-2 mb-2">
          <div class="surface-card" style="padding:1.1rem;">
            <div class="flex-between mb-1">
              <div>
                <h3 class="text-sm">Department Connection Progress</h3>
                <p class="text-xs text-muted">Total teams needed vs currently connected teams per department</p>
              </div>
            </div>
            ${(analytics.departmentDistribution || []).length ? `
              <div style="height:190px;"><canvas id="adminGhDeptConnChart"></canvas></div>
              <div class="flex-center mt-2" style="gap:0.4rem; flex-wrap:wrap; justify-content:flex-start;">
                ${(analytics.departmentDistribution || []).map(d => {
                  const pct = d.totalTeams ? Math.round((d.connectedTeams / d.totalTeams) * 100) : 0;
                  return `<span class="badge ${pct >= 50 ? 'badge-green' : pct > 0 ? 'badge-blue' : 'badge-slate'} mono">${Utils.escapeHtml(d.department)}: ${d.connectedTeams}/${d.totalTeams} teams (${pct}%)</span>`;
                }).join('')}
              </div>` : '<div class="text-xs text-muted">No department data available yet.</div>'}
          </div>
          <div class="surface-card" style="padding:1.1rem;">
            <div class="flex-between mb-1">
              <div>
                <h3 class="text-sm">Department-Wise Total Commit Contribution</h3>
                <p class="text-xs text-muted">Total verified GitHub commits contributed by each department</p>
              </div>
            </div>
            ${(analytics.departmentDistribution || []).length ? `
              <div style="height:190px;"><canvas id="adminGhDeptChart"></canvas></div>
              <div class="flex-center mt-2" style="gap:0.4rem; flex-wrap:wrap; justify-content:flex-start;">
                ${(analytics.departmentDistribution || []).map(d => `<span class="badge ${d.commits > 0 ? 'badge-amber' : 'badge-slate'} mono">${Utils.escapeHtml(d.department)}: ${d.commits} commits (${d.repos} repos)</span>`).join('')}
              </div>` : '<div class="text-xs text-muted">No department commit data available yet.</div>'}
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
              <thead><tr><th>Rank</th><th>Team &amp; Leader</th><th>Commits</th><th>Status</th><th>Sync</th><th>Department</th><th>Mentor</th></tr></thead>
              <tbody id="adminGameLeaderboardBody"></tbody>
            </table>
          </div>
          <div id="adminLbPager" class="flex-between mt-2"></div>
        </div>

        <div class="surface-card mb-2" style="padding:1.2rem;">
          <div class="flex-between mb-2" style="flex-wrap:wrap; gap:0.5rem;">
            <div>
              <h3 class="text-sm">All Teams — Connected Repositories (${teamAdoption.length} Teams)</h3>
              <p class="text-xs text-muted">Inspect every team's connected GitHub repositories, counts, and commit totals.</p>
            </div>
            <div class="flex-center" style="gap:0.45rem; flex-wrap:wrap;">
              <button type="button" class="btn btn-primary btn-sm" onclick="PdfReportModule.exportAdminSubpage('github')">Export PDF Report</button>
              <button type="button" class="btn btn-secondary btn-sm" onclick="GitHubModule.exportZeroConnectedCsv()">Export 0 Connected CSV</button>
              <button type="button" class="btn btn-secondary btn-sm" onclick="GitHubModule.exportUnder10CommitsCsv()">Export &lt;10 Commits CSV</button>
              <button type="button" class="btn btn-secondary btn-sm" onclick="GitHubModule.exportNotConnectedAndUnder20Csv()">Export Not Connected &amp; &lt;20 Commits CSV</button>
              <button type="button" class="btn btn-secondary btn-sm" onclick="GitHubModule.exportAdminTeamReposCsv()">Export Team Repos CSV</button>
            </div>
          </div>
          <div class="flex-center mb-2" style="gap:0.45rem; flex-wrap:wrap; justify-content:flex-start;">
            <input id="adminTeamRepoSearch" class="form-control" style="max-width:240px;" placeholder="Search Team ID, Leader, Reg No, Repo..." oninput="GitHubModule.renderAdminTeamRepoRows()" />
            <select id="adminTeamRepoDept" class="form-control" style="max-width:150px;" onchange="GitHubModule.renderAdminTeamRepoRows()">
              <option value="">All Depts</option>
              ${uniqueDepts.map(d => `<option value="${Utils.escapeHtml(d)}">${Utils.escapeHtml(d)}</option>`).join('')}
            </select>
            <select id="adminTeamRepoStatus" class="form-control" style="max-width:210px;" onchange="GitHubModule.renderAdminTeamRepoRows()">
              <option value="all">All Teams (${teamAdoption.length})</option>
              <option value="exact_0">0 Connected</option>
              <option value="exact_1">1 Connected</option>
              <option value="exact_2">2 Connected</option>
              <option value="exact_3">3 Connected</option>
              <option value="exact_4">4 Connected</option>
              <option value="exact_5">5 Connected</option>
              <option value="exact_6">6 Connected</option>
              <option value="exact_7">7 Connected</option>
              <option value="connected">Connected (&ge; 1 Repo)</option>
              <option value="full">Fully Linked (All Games)</option>
              <option value="partial">Partially Linked</option>
              <option value="under_10">Has &lt;10 Commit Games</option>
              <option value="under_20">Has &lt;20 Commit Games</option>
              <option value="not_connected_or_under_20">Not Connected or &lt;20 Commits</option>
              <option value="all_20_plus">All Connected &ge;20 Commits</option>
            </select>
            <select id="adminTeamRepoSort" class="form-control" style="max-width:230px;" onchange="GitHubModule.renderAdminTeamRepoRows()">
              <option value="team_asc">Sort: Team ID (T001→)</option>
              <option value="nc_and_under20_first">Sort: Not Connected &amp; &lt;20 First</option>
              <option value="under10_desc">Sort: Most &lt;10 Games First</option>
              <option value="commits_desc">Sort: Commits (High → Low)</option>
              <option value="commits_asc">Sort: Commits (Low → High)</option>
              <option value="repos_desc">Sort: Connected (High → Low)</option>
              <option value="under20_desc">Sort: Most &lt;20 Games First</option>
            </select>
          </div>
          <div id="adminTeamRepoCountPills" class="flex-center mb-1" style="gap:0.35rem; flex-wrap:wrap; justify-content:flex-start;"></div>
          <div class="flex-center mb-2 text-xs text-muted" style="gap:0.65rem; flex-wrap:wrap; justify-content:flex-start;">
            <span>Commit Target (20+ per game):</span>
            <span class="badge badge-green">20+ Commits</span>
            <span class="badge badge-amber">1–19 Commits (&lt;20)</span>
            <span class="badge badge-rose">0 Commits (&lt;20)</span>
          </div>
          <div class="table-wrap" style="max-height:460px; overflow-y:auto;">
            <table>
              <thead><tr><th>Team ID</th><th>Leader &amp; Reg No</th><th>Dept &amp; Mentor</th><th>Connected Repos</th><th>Commits</th><th>Connected Repository Links</th></tr></thead>
              <tbody id="adminTeamReposBody"></tbody>
            </table>
          </div>
        </div>
      `;
      renderAdminLeaderboardRows();
      renderAdminTeamRepoRows();
      renderAdminCharts(analytics);
    } catch (err) {
      el.innerHTML = `<div class="alert-box alert-danger">${Utils.escapeHtml(err.message)}</div>`;
    }
  }

  function getFilteredAdminTeamRepos() {
    const { teamAdoption = [], repositories = [] } = adminOverviewCache || {};
    const reposByTeam = new Map();
    for (const r of repositories) {
      if (!reposByTeam.has(r.teamId)) reposByTeam.set(r.teamId, []);
      reposByTeam.get(r.teamId).push(r);
    }
    const q = (document.getElementById('adminTeamRepoSearch')?.value || '').trim().toLowerCase();
    const dept = document.getElementById('adminTeamRepoDept')?.value || '';
    const status = document.getElementById('adminTeamRepoStatus')?.value || 'all';
    const sortBy = document.getElementById('adminTeamRepoSort')?.value || 'team_asc';

    const filtered = teamAdoption.map(t => ({ ...t, repos: reposByTeam.get(t.teamId) || [] })).filter(t => {
      if (dept && t.department !== dept) return false;
      const c = t.connectedRepositories || 0;
      const a = t.allocatedGames || 0;
      if (status.startsWith('exact_')) {
        const target = parseInt(status.replace('exact_', ''), 10);
        if (c !== target) return false;
      }
      if (status === 'connected' && c === 0) return false;
      if (status === 'full' && (a === 0 || c < a)) return false;
      if (status === 'partial' && (c === 0 || c >= a)) return false;
      if (status === 'none' && c > 0) return false;
      if (status === 'under_10' && !t.repos.some(r => (r.commitCount || 0) < 10)) return false;
      if (status === 'under_20' && !t.repos.some(r => (r.commitCount || 0) < 20)) return false;
      if (status === 'not_connected_or_under_20' && c > 0 && !t.repos.some(r => (r.commitCount || 0) < 20)) return false;
      if (status === 'all_20_plus' && (t.repos.length === 0 || !t.repos.every(r => (r.commitCount || 0) >= 20))) return false;
      if (q) {
        const repoText = t.repos.map(r => `${r.gameId} ${r.fullName}`).join(' ').toLowerCase();
        const hay = `${t.teamId} ${t.leaderName} ${t.registerNumber} ${t.facultyMentor} ${repoText}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    if (sortBy === 'commits_desc') {
      filtered.sort((a, b) => (b.totalCommits || 0) - (a.totalCommits || 0) || a.teamId.localeCompare(b.teamId));
    } else if (sortBy === 'commits_asc') {
      filtered.sort((a, b) => (a.totalCommits || 0) - (b.totalCommits || 0) || a.teamId.localeCompare(b.teamId));
    } else if (sortBy === 'repos_desc') {
      filtered.sort((a, b) => (b.connectedRepositories || 0) - (a.connectedRepositories || 0) || (b.totalCommits || 0) - (a.totalCommits || 0));
    } else if (sortBy === 'nc_and_under20_first') {
      const rank = (t) => {
        if ((t.connectedRepositories || 0) === 0) return 0;
        if (t.repos.some(r => (r.commitCount || 0) < 20)) return 1;
        return 2;
      };
      const under20Count = (t) => t.repos.filter(r => (r.commitCount || 0) < 20).length;
      filtered.sort((a, b) => rank(a) - rank(b) || under20Count(b) - under20Count(a) || a.teamId.localeCompare(b.teamId));
    } else if (sortBy === 'under10_desc') {
      const under10Count = (t) => t.repos.filter(r => (r.commitCount || 0) < 10).length;
      filtered.sort((a, b) => under10Count(b) - under10Count(a) || a.teamId.localeCompare(b.teamId));
    } else if (sortBy === 'under20_desc') {
      const under20Count = (t) => t.repos.filter(r => (r.commitCount || 0) < 20).length;
      filtered.sort((a, b) => under20Count(b) - under20Count(a) || a.teamId.localeCompare(b.teamId));
    } else {
      filtered.sort((a, b) => a.teamId.localeCompare(b.teamId));
    }

    const prioritizeUnder10 = status === 'under_10' || sortBy === 'under10_desc';
    const prioritizeUnder20 = prioritizeUnder10 || status === 'under_20' || status === 'not_connected_or_under_20' || sortBy === 'under20_desc' || sortBy === 'nc_and_under20_first';
    const threshold = prioritizeUnder10 ? 10 : 20;
    filtered.forEach(t => {
      t.repos.sort((a, b) => {
        if (prioritizeUnder20) {
          const au = (a.commitCount || 0) < threshold ? 0 : 1;
          const bu = (b.commitCount || 0) < threshold ? 0 : 1;
          if (au !== bu) return au - bu;
        }
        return String(a.gameId || '').localeCompare(String(b.gameId || ''));
      });
    });

    return filtered;
  }

  function renderAdminTeamRepoRows() {
    const tbody = document.getElementById('adminTeamReposBody');
    if (!tbody) return;
    const { teamAdoption = [] } = adminOverviewCache || {};
    const dept = document.getElementById('adminTeamRepoDept')?.value || '';
    const pillsEl = document.getElementById('adminTeamRepoCountPills');
    if (pillsEl) {
      const deptTeams = dept ? teamAdoption.filter(t => t.department === dept) : teamAdoption;
      const countBuckets = [0, 1, 2, 3, 4, 5, 6, 7];
      pillsEl.innerHTML = countBuckets.map(n => {
        const cnt = deptTeams.filter(t => (t.connectedRepositories || 0) === n).length;
        const cls = n === 0 ? 'badge-rose' : n >= 6 ? 'badge-green' : 'badge-amber';
        return `<button type="button" class="badge ${cls} mono" style="border:none; cursor:pointer;" onclick="document.getElementById('adminTeamRepoStatus').value='exact_${n}'; GitHubModule.renderAdminTeamRepoRows();">${n} Connect: ${cnt}</button>`;
      }).join('');
    }
    const rows = getFilteredAdminTeamRepos();
    if (rows.length === 0) {
      tbody.innerHTML = '<tr><td colspan="6" class="text-muted">No teams match the selected filters.</td></tr>';
      return;
    }
    tbody.innerHTML = rows.map(t => {
      const c = t.connectedRepositories || 0;
      const a = t.allocatedGames || 0;
      const badgeCls = c === 0 ? 'badge-rose' : (a > 0 && c >= a ? 'badge-green' : 'badge-amber');
      const repoLinks = t.repos.length
        ? t.repos.map(r => {
          const commits = r.commitCount || 0;
          const meetsTarget = commits >= 20;
          const commitBadgeCls = meetsTarget ? 'badge-green' : (commits > 0 ? 'badge-amber' : 'badge-rose');
          const pillBorder = meetsTarget ? 'rgba(16, 185, 129, 0.35)' : (commits > 0 ? 'rgba(245, 158, 11, 0.45)' : 'rgba(239, 68, 68, 0.4)');
          const commitLabel = meetsTarget ? `${commits} commits` : `${commits} commit${commits === 1 ? '' : 's'} (<20)`;
          return `<a href="${Utils.escapeHtml(r.htmlUrl || '#')}" target="_blank" rel="noopener noreferrer" style="display:inline-flex; align-items:center; gap:0.35rem; padding:0.25rem 0.5rem; margin:2px 4px 2px 0; border-radius:6px; border:1px solid ${pillBorder}; background:var(--surface-card, #fff); text-decoration:none; color:inherit; font-size:0.75rem;"><strong class="mono">${Utils.escapeHtml(r.gameId)}</strong><span class="mono">${Utils.escapeHtml(r.fullName)}</span><span class="badge ${commitBadgeCls} mono" style="font-size:0.7rem;">${commitLabel}</span></a>`;
        }).join('')
        : '<span class="text-xs text-muted">No repositories connected</span>';
      return `
        <tr>
          <td class="mono"><strong>${Utils.escapeHtml(t.teamId)}</strong></td>
          <td><strong>${Utils.escapeHtml(t.leaderName || '-')}</strong><br/><span class="mono text-xs text-muted">${Utils.escapeHtml(t.registerNumber || '-')}</span></td>
          <td>${Utils.escapeHtml(t.department || '-')}<br/><span class="text-xs text-muted">${Utils.escapeHtml(t.facultyMentor || '-')}</span></td>
          <td><span class="badge ${badgeCls} mono">${c} Connected (${c}/${a})</span></td>
          <td class="mono"><strong>${t.totalCommits || 0}</strong></td>
          <td><div style="display:flex; flex-wrap:wrap;">${repoLinks}</div></td>
        </tr>
      `;
    }).join('');
  }

  function exportZeroConnectedCsv() {
    const { teamAdoption = [] } = adminOverviewCache || {};
    const csvRows = [
      ['Team ID', 'Department', 'Leader Name', 'Register No', 'Faculty Mentor', 'Allocated Games']
    ];
    for (const t of [...teamAdoption].sort((a, b) => a.teamId.localeCompare(b.teamId))) {
      if ((t.connectedRepositories || 0) === 0) {
        csvRows.push([t.teamId, t.department, t.leaderName, t.registerNumber, t.facultyMentor, t.allocatedGames || 0]);
      }
    }
    const csv = csvRows.map(r => r.map(v => `"${String(v ?? '').replace(/"/g, '""')}"`).join(',')).join('\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
    a.download = `GameHub_0_Connected_Teams_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    Utils.toast(`Exported ${csvRows.length - 1} teams with 0 connected repositories.`, 'success');
  }

  function exportUnder10CommitsCsv() {
    const { teamAdoption = [], repositories = [] } = adminOverviewCache || {};
    const reposByTeam = new Map();
    for (const r of repositories) {
      if (!reposByTeam.has(r.teamId)) reposByTeam.set(r.teamId, []);
      reposByTeam.get(r.teamId).push(r);
    }
    const csvRows = [
      ['Team ID', 'Department', 'Leader Name', 'Register No', 'Faculty Mentor', 'Connected Repos', 'Allocated Games', 'Total Commits', 'Games With <10 Commits']
    ];
    for (const t of [...teamAdoption].sort((a, b) => a.teamId.localeCompare(b.teamId))) {
      const tRepos = (reposByTeam.get(t.teamId) || []).sort((a, b) => String(a.gameId || '').localeCompare(String(b.gameId || '')));
      const lowRepos = tRepos.filter(r => (r.commitCount || 0) < 10);
      if (tRepos.length > 0 && lowRepos.length > 0) {
        const lowStr = lowRepos.map(r => `${r.gameId} (${r.fullName}: ${r.commitCount || 0} commits)`).join('; ');
        csvRows.push([t.teamId, t.department, t.leaderName, t.registerNumber, t.facultyMentor, tRepos.length, t.allocatedGames || 0, t.totalCommits || 0, lowStr]);
      }
    }
    const csv = csvRows.map(r => r.map(v => `"${String(v ?? '').replace(/"/g, '""')}"`).join(',')).join('\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
    a.download = `GameHub_Under_10_Commits_Teams_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    Utils.toast(`Exported ${csvRows.length - 1} teams with <10 commit games.`, 'success');
  }

  function exportNotConnectedAndUnder20Csv() {
    const { teamAdoption = [], repositories = [] } = adminOverviewCache || {};
    const reposByTeam = new Map();
    for (const r of repositories) {
      if (!reposByTeam.has(r.teamId)) reposByTeam.set(r.teamId, []);
      reposByTeam.get(r.teamId).push(r);
    }
    const csvRows = [
      ['Category', 'Team ID', 'Department', 'Leader Name', 'Register No', 'Faculty Mentor', 'Connected Repos', 'Allocated Games', 'Total Commits', 'Games With <20 Commits']
    ];
    for (const t of [...teamAdoption].sort((a, b) => a.teamId.localeCompare(b.teamId))) {
      const tRepos = (reposByTeam.get(t.teamId) || []).sort((a, b) => String(a.gameId || '').localeCompare(String(b.gameId || '')));
      const c = t.connectedRepositories || 0;
      if (c === 0) {
        csvRows.push(['Not Connected', t.teamId, t.department, t.leaderName, t.registerNumber, t.facultyMentor, 0, t.allocatedGames, 0, 'All games unlinked']);
      } else {
        const lowRepos = tRepos.filter(r => (r.commitCount || 0) < 20);
        if (lowRepos.length > 0) {
          const lowStr = lowRepos.map(r => `${r.gameId} (${r.fullName}: ${r.commitCount || 0} commits)`).join('; ');
          csvRows.push(['<20 Commits', t.teamId, t.department, t.leaderName, t.registerNumber, t.facultyMentor, c, t.allocatedGames, t.totalCommits || 0, lowStr]);
        }
      }
    }
    const csv = csvRows.map(r => r.map(v => `"${String(v ?? '').replace(/"/g, '""')}"`).join(',')).join('\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
    a.download = `GameHub_NotConnected_And_Under20Commits_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    Utils.toast(`Exported ${csvRows.length - 1} teams (Not Connected + <20 Commits).`, 'success');
  }

  function exportAdminTeamReposCsv() {
    const rows = getFilteredAdminTeamRepos();
    const csvRows = [
      ['Team ID', 'Department', 'Leader Name', 'Register No', 'Faculty Mentor', 'Allocated Games', 'Connected Repos', 'Total Commits', 'Repository Names'],
      ...rows.map(t => [
        t.teamId, t.department, t.leaderName, t.registerNumber, t.facultyMentor,
        t.allocatedGames, t.connectedRepositories, t.totalCommits,
        t.repos.map(r => `${r.gameId}:${r.fullName}`).join(' | ')
      ])
    ];
    const csv = csvRows.map(r => r.map(v => `"${String(v ?? '').replace(/"/g, '""')}"`).join(',')).join('\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
    a.download = `GAMEHUB_All_Team_Connected_Repos_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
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
    hasPendingCallback: () => Boolean(pendingSelectionToken || pendingNotice || pendingError),
    loadTeamGitHub,
    startInstall,
    syncExistingInstallation,
    removeInstallation,
    filterRepoDropdowns,
    prefillSyncUsername,
    connectGameRepo,
    syncRepo,
    disconnectRepo,
    openRepoActivityModal,
    setMentorGitHubViewMode,
    loadMentorGitHub,
    loadAdminGitHub,
    renderAdminLeaderboardRows,
    renderAdminTeamRepoRows,
    getFilteredAdminTeamRepos,
    exportAdminTeamReposCsv,
    exportZeroConnectedCsv,
    exportUnder10CommitsCsv,
    exportNotConnectedAndUnder20Csv,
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
