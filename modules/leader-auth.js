'use strict';

window.TeamAuthModule = (() => {
  function getSession() {
    try { return JSON.parse(sessionStorage.getItem(ApiClient.TEAM_SESSION_KEY) || 'null'); } catch { return null; }
  }

  function isAuthenticated() {
    const s = getSession();
    return Boolean(s && s.authenticated && s.role === 'team_leader' && s.teamId);
  }

  function setSession(data) {
    if (data.csrfToken) ApiClient.setCsrfToken(data.csrfToken);
    sessionStorage.setItem(ApiClient.TEAM_SESSION_KEY, JSON.stringify({
      authenticated: true,
      role: 'team_leader',
      teamId: data.teamId,
      username: data.username,
      leaderName: data.leaderName,
      token: data.token || ''
    }));
  }

  function syncNav() {
    const ok = isAuthenticated();
    const b1 = document.getElementById('navTeamAuthBtn');
    const b2 = document.getElementById('navTeamWorkspaceBtn');
    if (b1) b1.style.display = ok ? 'none' : 'inline-flex';
    if (b2) b2.style.display = ok ? 'inline-flex' : 'none';
    const d1 = document.getElementById('drawerTeamAuthBtn');
    const d2 = document.getElementById('drawerTeamWorkspaceBtn');
    if (d1) d1.style.display = ok ? 'none' : 'flex';
    if (d2) d2.style.display = ok ? 'flex' : 'none';
    if (ok) {
      const s = getSession();
      const el = document.getElementById('teamSessionLabel');
      if (el) el.textContent = `${s.teamId} · ${s.leaderName || s.username}`;
    }
  }

  async function restoreSessionFromBackend() {
    if (isAuthenticated()) return true;
    try {
      const me = await ApiClient.get('/api/auth/me');
      if (me.authenticated && me.role === 'team_leader' && me.teamId) {
        setSession(me);
        syncNav();
        return true;
      }
    } catch { /* ignore */ }
    return false;
  }

  function switchAuthTab(mode) {
    const loginBox = document.getElementById('teamLoginBox');
    const actBox = document.getElementById('teamActivateBox');
    const btnL = document.getElementById('tabTeamLoginBtn');
    const btnA = document.getElementById('tabTeamActivateBtn');
    if (!loginBox || !actBox) return;
    const isAct = mode === 'activate';
    loginBox.style.display = isAct ? 'none' : 'block';
    actBox.style.display = isAct ? 'block' : 'none';
    btnL?.classList.toggle('btn-primary', !isAct);
    btnL?.classList.toggle('btn-secondary', isAct);
    btnA?.classList.toggle('btn-primary', isAct);
    btnA?.classList.toggle('btn-secondary', !isAct);
  }

  async function handleLogin(e) {
    e.preventDefault();
    const teamId = document.getElementById('teamLoginId').value.trim();
    const password = document.getElementById('teamLoginPassword').value;

    if (typeof Utils !== 'undefined' && Utils.getApiBase && Utils.getApiBase() === null) {
      const normId = Utils.normalizeTeamNumber(teamId);
      if ((!AppState.teams || AppState.teams.length === 0) && window.location.protocol.startsWith('http') && window.App?.autoHydrateRoster) {
        await App.autoHydrateRoster();
      }
      const team = (AppState.teams || []).find(t => (t.teamId || t.teamNumber) === normId);
      if (!team) {
        Utils.toast(`Team ${normId || teamId} not found in demo roster.`, 'error');
        return;
      }
      const reg = String(team.registerNumber || '').trim();
      if (!reg || String(password || '').trim().toUpperCase() !== reg.toUpperCase()) {
        Utils.toast('Invalid Team ID or Register Number.', 'error');
        return;
      }
      setSession({
        teamId: team.teamId || team.teamNumber,
        username: team.teamId || team.teamNumber,
        leaderName: team.leaderName,
        token: 'local-demo-team'
      });
      syncNav();
      Utils.toast(`Welcome, ${team.leaderName} (${team.teamId || team.teamNumber}) — Local Demo Mode`, 'success');
      App.navigate('team-workspace');
      return;
    }

    try {
      const data = await ApiClient.post('/api/team/auth/login', { teamId, password }, { roleHint: 'team_leader' });
      setSession(data);
      syncNav();
      Utils.toast(`Welcome, ${data.leaderName} (${data.teamId})`, 'success');
      App.navigate('team-workspace');
    } catch (err) {
      Utils.toast(err.message, 'error');
    }
  }

  async function handleActivate(e) {
    e.preventDefault();
    const teamId = document.getElementById('teamActId').value.trim();
    const registerNumber = document.getElementById('teamActRegNo').value.trim();
    const activationToken = document.getElementById('teamActToken').value.trim();
    const email = document.getElementById('teamActEmail').value.trim();
    const password = document.getElementById('teamActPassword').value;
    const confirmPass = document.getElementById('teamActConfirm').value;
    if (password !== confirmPass) {
      Utils.toast('Passwords do not match.', 'error');
      return;
    }
    try {
      const data = await ApiClient.post('/api/team/auth/activate', {
        teamId, registerNumber, activationToken, email, password
      });
      setSession(data);
      syncNav();
      Utils.toast(`Account activated for ${data.teamId}!`, 'success');
      App.navigate('team-workspace');
    } catch (err) {
      Utils.toast(err.message, 'error');
    }
  }

  function openChangePasswordModal() {
    ModalUI.openCustom('Change Team Leader Password', `
      <form onsubmit="TeamAuthModule.changePassword(event)">
        <div class="form-group"><label class="form-label">Current Password</label><input type="password" id="tlCurPass" class="form-control" autocomplete="current-password" required /></div>
        <div class="form-group"><label class="form-label">New Password (min 8 chars)</label><input type="password" id="tlNewPass" class="form-control" autocomplete="new-password" minlength="8" required /></div>
        <button type="submit" class="btn btn-primary">Update Password</button>
      </form>
    `);
  }

  async function changePassword(e) {
    e.preventDefault();
    try {
      const data = await ApiClient.post('/api/team/auth/change-password', {
        currentPassword: document.getElementById('tlCurPass').value,
        newPassword: document.getElementById('tlNewPass').value
      }, { roleHint: 'team_leader' });
      const s = getSession() || {};
      s.token = data.token || s.token;
      sessionStorage.setItem(ApiClient.TEAM_SESSION_KEY, JSON.stringify(s));
      ModalUI.close();
      Utils.toast('Password updated successfully.', 'success');
    } catch (err) {
      Utils.toast(err.message, 'error');
    }
  }

  async function logout() {
    try { await ApiClient.post('/api/auth/logout', {}, { roleHint: 'team_leader' }); } catch { /* ignore */ }
    sessionStorage.removeItem(ApiClient.TEAM_SESSION_KEY);
    if (window.CopyProtectionModule) CopyProtectionModule.disable();
    if (window.MonitoringModule) MonitoringModule.disconnectStream();
    if (window.WorkspaceModule?.resetSessionState) WorkspaceModule.resetSessionState();
    syncNav();
    App.navigate('home');
    Utils.toast('Signed out of Team Workspace.', 'info');
  }

  return {
    getSession,
    isAuthenticated,
    syncNav,
    restoreSessionFromBackend,
    switchAuthTab,
    handleLogin,
    handleActivate,
    openChangePasswordModal,
    changePassword,
    logout
  };
})();
