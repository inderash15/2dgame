'use strict';

window.GitHubModule = (() => {
  const PENDING_TOKEN_KEY = 'gh_pending_install_token_v1';
  let pendingSelectionToken = null;
  let pendingNotice = null;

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

  async function loadTeamGitHub() {
    const el = document.getElementById('wsGitHubContent');
    if (!el) return;
    el.innerHTML = `<div class="alert-box alert-info">Loading GitHub repository status...</div>`;
    try {
      const [repoData, actData] = await Promise.all([
        ApiClient.get('/api/github/me/repository', { roleHint: 'team_leader' }),
        ApiClient.get('/api/github/me/activity', { roleHint: 'team_leader' })
      ]);

      const { configured, repository } = repoData;
      const activities = actData.activities || [];

      if (pendingSelectionToken) {
        await renderRepoPicker(el, pendingSelectionToken);
        return;
      }

      if (pendingNotice) {
        const noticeHtml = `<div class="alert-box alert-info mb-2">${Utils.escapeHtml(pendingNotice)}</div>`;
        pendingNotice = null;
        el.innerHTML = noticeHtml;
      }

      if (!configured) {
        el.innerHTML = `
          <div class="alert-box alert-warn mb-2">
            <div>
              <strong>GitHub App Pending Administrator Configuration:</strong> The institution-managed GitHub App credentials (<code>GITHUB_APP_ID</code>, <code>GITHUB_APP_SLUG</code>, <code>GITHUB_PRIVATE_KEY</code>) are not yet configured on the server. Once configured by the Administrator, you can install and link your repository here.
            </div>
          </div>`;
        return;
      }

      if (!repository) {
        el.innerHTML = `
          <div class="surface-card" style="padding:1.5rem;">
            <h3 class="text-sm mb-1">Connect Your Team's GitHub Repository</h3>
            <p class="text-xs text-muted mb-2">Install the institution-managed GitHub App on your repository and select it to track commits, branches, and pull requests. Note: GitHub activity indicates development activity only.</p>
            <button type="button" class="btn btn-primary" onclick="GitHubModule.startInstall()">Install & Link GitHub Repository</button>
          </div>`;
        return;
      }

      const lc = repository.latestCommit;
      const prs = repository.pullRequestsSummary || { open: 0, closed: 0, merged: 0 };
      el.innerHTML = `
        <div class="surface-card mb-2" style="padding:1.25rem;">
          <div class="flex-between mb-2">
            <div>
              <span class="badge badge-green">Connected</span>
              <strong style="font-size:1.05rem;">${Utils.escapeHtml(repository.fullName)}</strong>
              <span class="badge badge-blue">${Utils.escapeHtml(repository.defaultBranch)}</span>
              ${repository.language ? `<span class="badge badge-purple">${Utils.escapeHtml(repository.language)}</span>` : ''}
            </div>
            <div class="flex-center">
              <a href="${Utils.escapeHtml(repository.htmlUrl)}" target="_blank" rel="noopener noreferrer" class="btn btn-secondary btn-sm">Open on GitHub</a>
              <button type="button" class="btn btn-primary btn-sm" onclick="GitHubModule.syncNow()">Sync Now</button>
              <button type="button" class="btn btn-danger btn-sm" onclick="GitHubModule.disconnectRepo()">Disconnect</button>
            </div>
          </div>
          <div class="grid-4 mb-2">
            <div><div class="text-xs text-muted">BRANCHES</div><strong>${repository.branchesCount || 1}</strong></div>
            <div><div class="text-xs text-muted">PULL REQUESTS</div><strong>${prs.open} Open · ${prs.merged} Merged</strong></div>
            <div><div class="text-xs text-muted">CONTRIBUTORS</div><strong>${(repository.contributors || []).length}</strong></div>
            <div><div class="text-xs text-muted">LAST SYNCED</div><strong class="text-xs">${repository.lastSyncedAt ? new Date(repository.lastSyncedAt).toLocaleString() : '—'}</strong></div>
          </div>
          ${lc ? `
            <div style="padding:0.75rem; background:var(--bg-elevated); border-radius:8px; border:1px solid var(--border-subtle);">
              <div class="text-xs text-muted">LATEST COMMIT</div>
              <div><strong class="mono text-xs">${Utils.escapeHtml((lc.sha || '').slice(0, 7))}</strong> — ${Utils.escapeHtml(lc.message || '')}</div>
              <div class="text-xs text-muted">${Utils.escapeHtml(lc.authorName || '')} · ${lc.committedAt ? new Date(lc.committedAt).toLocaleString() : ''}</div>
            </div>` : ''}
          ${(repository.contributors || []).length ? `
            <div class="mt-2">
              <div class="text-xs text-muted mb-1">CONTRIBUTORS</div>
              <div class="flex-center">
                ${(repository.contributors || []).map(c => `<span class="badge badge-slate">${Utils.escapeHtml(c.login)} (${c.contributions || 0})</span>`).join('')}
              </div>
            </div>` : ''}
        </div>

        <div class="grid-2">
          <div class="surface-card" style="padding:1.2rem;">
            <h3 class="text-sm mb-2">Recent Commits (${(repository.recentCommits || []).length})</h3>
            <div style="max-height:280px; overflow-y:auto; display:grid; gap:0.45rem;">
              ${(repository.recentCommits || []).map(c => `
                <div class="text-xs" style="padding:0.45rem; border:1px solid var(--border-subtle); border-radius:8px;">
                  <span class="mono badge badge-slate">${Utils.escapeHtml((c.sha || '').slice(0, 7))}</span>
                  <strong>${Utils.escapeHtml(c.message)}</strong>
                  <div class="text-muted mt-1">${Utils.escapeHtml(c.authorName)} · ${c.committedAt ? new Date(c.committedAt).toLocaleString() : ''}</div>
                </div>`).join('') || '<div class="text-xs text-muted">No commits fetched yet.</div>'}
            </div>
          </div>
          <div class="surface-card" style="padding:1.2rem;">
            <h3 class="text-sm mb-2">Webhook & Activity Feed (${activities.length})</h3>
            <div style="max-height:280px; overflow-y:auto; display:grid; gap:0.45rem;">
              ${activities.map(a => `
                <div class="text-xs" style="padding:0.45rem; border:1px solid var(--border-subtle); border-radius:8px;">
                  <span class="badge badge-blue">${Utils.escapeHtml(a.eventType)}</span>
                  <strong>${Utils.escapeHtml(a.summary)}</strong>
                  <div class="text-muted mt-1">${Utils.escapeHtml(a.actorLogin)} · ${new Date(a.occurredAt).toLocaleString()}</div>
                </div>`).join('') || '<div class="text-xs text-muted">No webhook events recorded yet.</div>'}
            </div>
          </div>
        </div>
        <div class="alert-box alert-info mt-2"><span>GitHub activity is an indicator of development activity, not proof of individual contribution or project quality.</span></div>
      `;
    } catch (err) {
      el.innerHTML = `<div class="alert-box alert-danger">${Utils.escapeHtml(err.message)}</div>`;
    }
  }

  async function startInstall() {
    try {
      const data = await ApiClient.get('/api/github/install-url', { roleHint: 'team_leader' });
      window.location.href = data.installUrl;
    } catch (err) {
      Utils.toast(err.message, 'error');
    }
  }

  async function renderRepoPicker(el, selectionToken) {
    try {
      const data = await ApiClient.get(`/api/github/installation/repositories?selectionToken=${encodeURIComponent(selectionToken)}`, { roleHint: 'team_leader' });
      const repos = data.repositories || [];
      el.innerHTML = `
        <div class="surface-card" style="padding:1.25rem;">
          <div class="flex-between mb-2">
            <h3 class="text-sm">Select Repository to Link to Your Team (Installation #${Utils.escapeHtml(data.installationId)})</h3>
            <button type="button" class="btn btn-secondary btn-sm" onclick="GitHubModule.cancelSelection()">Cancel</button>
          </div>
          <div style="display:grid; gap:0.55rem;">
            ${repos.map(r => `
              <div class="flex-between" style="padding:0.65rem; border:1px solid var(--border-subtle); border-radius:8px;">
                <div>
                  <strong>${Utils.escapeHtml(r.fullName)}</strong>
                  <span class="badge badge-slate">${r.isPrivate ? 'Private' : 'Public'}</span>
                  <span class="badge badge-blue">${Utils.escapeHtml(r.defaultBranch)}</span>
                </div>
                <button type="button" class="btn btn-primary btn-sm" onclick="GitHubModule.bindRepository('${Utils.escapeHtml(r.fullName)}')">Link Repository</button>
              </div>`).join('') || '<div class="alert-box alert-warn">No repositories granted to this GitHub App installation.</div>'}
          </div>
        </div>`;
    } catch (err) {
      clearPendingSelection();
      el.innerHTML = `<div class="alert-box alert-danger">${Utils.escapeHtml(err.message)}</div>`;
    }
  }

  function cancelSelection() {
    clearPendingSelection();
    loadTeamGitHub();
  }

  async function bindRepository(fullName) {
    try {
      await ApiClient.post('/api/github/me/repository', { selectionToken: pendingSelectionToken, fullName }, { roleHint: 'team_leader' });
      clearPendingSelection();
      Utils.toast(`Linked ${fullName}!`, 'success');
      loadTeamGitHub();
    } catch (err) {
      Utils.toast(err.message, 'error');
    }
  }

  async function syncNow() {
    try {
      await ApiClient.post('/api/github/me/repository/sync', {}, { roleHint: 'team_leader' });
      Utils.toast('Repository synced from GitHub.', 'success');
      loadTeamGitHub();
    } catch (err) {
      Utils.toast(err.message, 'error');
    }
  }

  async function disconnectRepo() {
    if (!confirm('Disconnect this GitHub repository from your team?')) return;
    try {
      await ApiClient.del('/api/github/me/repository', { roleHint: 'team_leader' });
      Utils.toast('Repository disconnected.', 'info');
      loadTeamGitHub();
    } catch (err) {
      Utils.toast(err.message, 'error');
    }
  }

  async function loadMentorGitHub() {
    const el = document.getElementById('mentorGitHubContent');
    if (!el) return;
    el.innerHTML = `<div class="alert-box alert-info">Loading assigned teams' GitHub activity...</div>`;
    try {
      const data = await ApiClient.get('/api/mentor/github/activity', { roleHint: 'mentor' });
      const repos = data.repositories || [];
      const acts = data.activities || [];
      el.innerHTML = `
        <div class="surface-card mb-2" style="padding:1.2rem;">
          <h3 class="text-sm mb-2">Connected Team Repositories (${repos.length})</h3>
          <div class="table-wrap">
            <table>
              <thead><tr><th>Team</th><th>Repository</th><th>Branch</th><th>Latest Commit</th><th>PRs</th><th>Last Synced</th></tr></thead>
              <tbody>
                ${repos.map(r => `
                  <tr>
                    <td class="mono"><strong>${Utils.escapeHtml(r.teamId)}</strong></td>
                    <td><a href="${Utils.escapeHtml(r.htmlUrl)}" target="_blank" rel="noopener noreferrer">${Utils.escapeHtml(r.fullName)}</a></td>
                    <td class="mono text-xs">${Utils.escapeHtml(r.defaultBranch)}</td>
                    <td class="text-xs">${Utils.escapeHtml(r.latestCommit?.message || '—')}</td>
                    <td class="text-xs">${r.pullRequestsSummary?.open || 0} open / ${r.pullRequestsSummary?.merged || 0} merged</td>
                    <td class="text-xs text-muted">${r.lastSyncedAt ? new Date(r.lastSyncedAt).toLocaleString() : '—'}</td>
                  </tr>`).join('') || '<tr><td colspan="6" class="text-muted">None of your assigned teams have connected a GitHub repository yet.</td></tr>'}
              </tbody>
            </table>
          </div>
        </div>
        <div class="surface-card" style="padding:1.2rem;">
          <h3 class="text-sm mb-2">Recent GitHub Events (${acts.length})</h3>
          <div style="max-height:320px; overflow-y:auto; display:grid; gap:0.45rem;">
            ${acts.map(a => `<div class="text-xs" style="padding:0.45rem; border:1px solid var(--border-subtle); border-radius:6px;"><span class="badge badge-purple mono">${Utils.escapeHtml(a.teamId)}</span> <span class="badge badge-blue">${Utils.escapeHtml(a.eventType)}</span> <strong>${Utils.escapeHtml(a.summary)}</strong> <span class="text-muted">· ${Utils.escapeHtml(a.actorLogin)} (${new Date(a.occurredAt).toLocaleString()})</span></div>`).join('') || '<div class="text-xs text-muted">No GitHub activity yet.</div>'}
          </div>
        </div>
      `;
    } catch (err) {
      el.innerHTML = `<div class="alert-box alert-danger">${Utils.escapeHtml(err.message)}</div>`;
    }
  }

  async function loadAdminGitHub() {
    const el = document.getElementById('adminGitHubContent');
    if (!el) return;
    el.innerHTML = `<div class="alert-box alert-info">Loading institution GitHub telemetry...</div>`;
    try {
      const data = await ApiClient.get('/api/admin/github/overview', { roleHint: 'admin' });
      const { stats, repositories, activities } = data;
      el.innerHTML = `
        <div class="grid-4 mb-2">
          <div class="surface-card" style="padding:1rem;"><div class="text-xs text-muted">CONNECTED TEAMS</div><div class="stat-value mt-1" style="color:var(--accent-emerald);">${stats.connectedTeams}</div></div>
          <div class="surface-card" style="padding:1rem;"><div class="text-xs text-muted">UNCONNECTED TEAMS</div><div class="stat-value mt-1">${stats.unconnectedTeams}</div></div>
          <div class="surface-card" style="padding:1rem;"><div class="text-xs text-muted">TOTAL TEAMS</div><div class="stat-value mt-1">${stats.totalTeams}</div></div>
          <div class="surface-card" style="padding:1rem;"><div class="text-xs text-muted">WEBHOOK / SYNC EVENTS</div><div class="stat-value mt-1">${stats.totalEvents}</div></div>
        </div>
        <div class="surface-card mb-2" style="padding:1.2rem;">
          <h3 class="text-sm mb-2">Admin Shared-Repository Authorization</h3>
          <form onsubmit="GitHubModule.adminAuthorizeShared(event)" class="flex-center">
            <input id="ghAuthTeamId" class="form-control" style="max-width:130px;" placeholder="Team (T050)" required />
            <input id="ghAuthRepo" class="form-control" style="max-width:260px;" placeholder="owner/repo" required />
            <input id="ghAuthInstId" type="number" class="form-control" style="max-width:160px;" placeholder="Installation ID" />
            <button type="submit" class="btn btn-secondary btn-sm">Authorize Shared Repo</button>
          </form>
        </div>
        <div class="surface-card mb-2" style="padding:1.2rem;">
          <h3 class="text-sm mb-2">Mapped Repositories (${repositories.length})</h3>
          <div class="table-wrap">
            <table>
              <thead><tr><th>Team</th><th>Repository</th><th>Latest Commit</th><th>Sync</th><th>Action</th></tr></thead>
              <tbody>
                ${repositories.map(r => `
                  <tr>
                    <td class="mono"><strong>${Utils.escapeHtml(r.teamId)}</strong></td>
                    <td><a href="${Utils.escapeHtml(r.htmlUrl)}" target="_blank" rel="noopener noreferrer">${Utils.escapeHtml(r.fullName)}</a> ${r.multiTeamAuthorized ? '<span class="badge badge-amber">Shared Auth</span>' : ''}</td>
                    <td class="text-xs">${Utils.escapeHtml(r.latestCommit?.message || '—')}</td>
                    <td><span class="badge badge-blue">${Utils.escapeHtml(r.syncStatus)}</span></td>
                    <td><button type="button" class="btn btn-danger btn-sm" onclick="GitHubModule.adminDisconnect('${Utils.escapeHtml(r.teamId)}')">Disconnect</button></td>
                  </tr>`).join('') || '<tr><td colspan="5" class="text-muted">No connected repositories yet.</td></tr>'}
              </tbody>
            </table>
          </div>
        </div>
        <div class="surface-card" style="padding:1.2rem;">
          <h3 class="text-sm mb-2">Institution GitHub Activity Log (${activities.length})</h3>
          <div style="max-height:280px; overflow-y:auto; display:grid; gap:0.4rem;">
            ${activities.map(a => `<div class="text-xs" style="padding:0.4rem; border:1px solid var(--border-subtle); border-radius:6px;"><span class="badge badge-purple mono">${Utils.escapeHtml(a.teamId)}</span> <span class="badge badge-blue">${Utils.escapeHtml(a.eventType)}</span> <strong>${Utils.escapeHtml(a.summary)}</strong> <span class="text-muted">· ${Utils.escapeHtml(a.actorLogin)} (${new Date(a.occurredAt).toLocaleString()})</span></div>`).join('') || '<div class="text-xs text-muted">No activity recorded yet.</div>'}
          </div>
        </div>
      `;
    } catch (err) {
      el.innerHTML = `<div class="alert-box alert-danger">${Utils.escapeHtml(err.message)}</div>`;
    }
  }

  async function adminAuthorizeShared(e) {
    e.preventDefault();
    try {
      await ApiClient.post('/api/admin/github/authorize-shared', {
        teamId: document.getElementById('ghAuthTeamId').value.trim(),
        fullName: document.getElementById('ghAuthRepo').value.trim(),
        installationId: document.getElementById('ghAuthInstId').value || 0
      }, { roleHint: 'admin' });
      Utils.toast('Shared repository authorized.', 'success');
      loadAdminGitHub();
    } catch (err) {
      Utils.toast(err.message, 'error');
    }
  }

  async function adminDisconnect(teamId) {
    if (!confirm(`Disconnect GitHub repository for ${teamId}?`)) return;
    try {
      await ApiClient.del(`/api/admin/github/repositories/${encodeURIComponent(teamId)}`, { roleHint: 'admin' });
      Utils.toast(`Disconnected ${teamId}.`, 'info');
      loadAdminGitHub();
    } catch (err) {
      Utils.toast(err.message, 'error');
    }
  }

  checkCallbackParam();

  return {
    hasPendingCallback: () => Boolean(pendingSelectionToken || pendingNotice),
    cancelSelection,
    loadTeamGitHub,
    startInstall,
    bindRepository,
    syncNow,
    disconnectRepo,
    loadMentorGitHub,
    loadAdminGitHub,
    adminAuthorizeShared,
    adminDisconnect
  };
})();
