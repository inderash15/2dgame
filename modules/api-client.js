'use strict';

window.ApiClient = (() => {
  const CSRF_KEY = 'gh_csrf_token_v1';
  const TEAM_SESSION_KEY = 'gh_team_sess_v1';
  const HOD_SESSION_KEY = 'gh_hod_sess_v1';
  const OBSERVER_SESSION_KEY = 'gh_observer_sess_v1';

  const DEFAULT_VERCEL_API = 'https://twodgame-epcz.onrender.com';

  function getBaseUrl() {
    const raw = (window.AppState?.settings?.apiBaseUrl || '').trim().replace(/\/+$/, '');
    if (raw) return raw;
    if (typeof window !== 'undefined' && window.location.hostname.endsWith('vercel.app')) {
      return DEFAULT_VERCEL_API;
    }
    return '';
  }

  function getCsrfToken() {
    try { return sessionStorage.getItem(CSRF_KEY) || ''; } catch { return ''; }
  }

  function setCsrfToken(token) {
    if (!token) return;
    try { sessionStorage.setItem(CSRF_KEY, token); } catch { /* ignore */ }
  }

  function getRoleToken(roleHint = null) {
    try {
      if (roleHint === 'admin') return JSON.parse(sessionStorage.getItem(window.LS_KEYS?.ADMIN_SESSION || 'gh_demo_sess_v3') || 'null')?.token || '';
      if (roleHint === 'mentor') return JSON.parse(sessionStorage.getItem(window.LS_KEYS?.MENTOR_SESSION || 'gh_mentor_sess_v3') || 'null')?.token || '';
      if (roleHint === 'hod') return JSON.parse(sessionStorage.getItem(window.LS_KEYS?.HOD_SESSION || HOD_SESSION_KEY) || 'null')?.token || '';
      if (roleHint === 'observer') return JSON.parse(sessionStorage.getItem(window.LS_KEYS?.OBSERVER_SESSION || OBSERVER_SESSION_KEY) || 'null')?.token || '';
      if (roleHint === 'team_leader') return JSON.parse(sessionStorage.getItem(TEAM_SESSION_KEY) || 'null')?.token || '';

      // Auto-detect active session token in priority of current section
      const activeSection = document.querySelector('.page-section.active')?.id || '';
      if (activeSection.includes('admin')) {
        const t = JSON.parse(sessionStorage.getItem(window.LS_KEYS?.ADMIN_SESSION || 'gh_demo_sess_v3') || 'null')?.token;
        if (t) return t;
      }
      if (activeSection.includes('hod')) {
        const t = JSON.parse(sessionStorage.getItem(window.LS_KEYS?.HOD_SESSION || HOD_SESSION_KEY) || 'null')?.token;
        if (t) return t;
      }
      if (activeSection.includes('observer')) {
        const t = JSON.parse(sessionStorage.getItem(window.LS_KEYS?.OBSERVER_SESSION || OBSERVER_SESSION_KEY) || 'null')?.token;
        if (t) return t;
      }
      if (activeSection.includes('mentor')) {
        const t = JSON.parse(sessionStorage.getItem(window.LS_KEYS?.MENTOR_SESSION || 'gh_mentor_sess_v3') || 'null')?.token;
        if (t) return t;
      }
      if (activeSection.includes('team')) {
        const t = JSON.parse(sessionStorage.getItem(TEAM_SESSION_KEY) || 'null')?.token;
        if (t) return t;
      }
      for (const k of [TEAM_SESSION_KEY, window.LS_KEYS?.HOD_SESSION || HOD_SESSION_KEY, window.LS_KEYS?.MENTOR_SESSION || 'gh_mentor_sess_v3', window.LS_KEYS?.ADMIN_SESSION || 'gh_demo_sess_v3']) {
        const t = JSON.parse(sessionStorage.getItem(k) || 'null')?.token;
        if (t) return t;
      }
    } catch { /* ignore */ }
    return '';
  }

  async function refreshCsrf() {
    try {
      const res = await fetch(`${getBaseUrl()}/api/auth/csrf`, { credentials: 'include', cache: 'no-store' });
      const data = await res.json().catch(() => ({}));
      if (data.csrfToken) setCsrfToken(data.csrfToken);
      return data.csrfToken || '';
    } catch {
      return '';
    }
  }

  async function request(path, options = {}) {
    const method = (options.method || 'GET').toUpperCase();
    const isFormData = typeof FormData !== 'undefined' && options.body instanceof FormData;
    const headers = { ...(options.headers || {}) };

    if (!isFormData && !headers['Content-Type'] && options.body !== undefined) {
      headers['Content-Type'] = 'application/json';
    }

    const token = options.token || getRoleToken(options.roleHint || null);
    if (token && !headers.Authorization) {
      headers.Authorization = `Bearer ${token}`;
    }

    if (!['GET', 'HEAD', 'OPTIONS'].includes(method)) {
      let csrf = getCsrfToken();
      if (!csrf) csrf = await refreshCsrf();
      if (csrf) headers['X-CSRF-Token'] = csrf;
    }

    const url = `${getBaseUrl()}${path}`;
    const body = (!isFormData && options.body && typeof options.body === 'object')
      ? JSON.stringify(options.body)
      : options.body;

    let res = await fetch(url, {
      method,
      credentials: 'include',
      cache: 'no-store',
      headers,
      body
    });

    if (res.status === 403 && !options._csrfRetried) {
      const cloneData = await res.clone().json().catch(() => ({}));
      if (cloneData.code === 'CSRF_INVALID') {
        const newCsrf = await refreshCsrf();
        if (newCsrf) {
          headers['X-CSRF-Token'] = newCsrf;
          res = await fetch(url, { method, credentials: 'include', cache: 'no-store', headers, body });
        }
      }
    }

    const data = await res.json().catch(() => ({}));
    if (data.csrfToken) setCsrfToken(data.csrfToken);

    if (!res.ok) {
      const err = new Error(data.error || `Request failed (${res.status})`);
      err.status = res.status;
      err.code = data.code;
      err.data = data;
      throw err;
    }
    return data;
  }

  async function downloadAuthorized(path, filenameFallback = 'download') {
    const token = getRoleToken(null);
    const headers = token ? { Authorization: `Bearer ${token}` } : {};
    const res = await fetch(`${getBaseUrl()}${path}`, { credentials: 'include', headers });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      throw new Error(data.error || `Download failed (${res.status})`);
    }
    const blob = await res.blob();
    const disp = res.headers.get('Content-Disposition') || '';
    const m = disp.match(/filename="([^"]+)"/i);
    const filename = m ? m[1] : filenameFallback;
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  }

  return {
    TEAM_SESSION_KEY,
    getBaseUrl,
    getCsrfToken,
    setCsrfToken,
    getRoleToken,
    refreshCsrf,
    request,
    get: (p, opts = {}) => request(p, { ...opts, method: 'GET' }),
    post: (p, body, opts = {}) => request(p, { ...opts, method: 'POST', body }),
    patch: (p, body, opts = {}) => request(p, { ...opts, method: 'PATCH', body }),
    put: (p, body, opts = {}) => request(p, { ...opts, method: 'PUT', body }),
    del: (p, opts = {}) => request(p, { ...opts, method: 'DELETE' }),
    downloadAuthorized,
    getTeamPromptsSummary: () => request('/api/workspace/me/prompts', { method: 'GET', roleHint: 'team_leader' }),
    getTeamGamePrompts: (gameId) => request(`/api/workspace/me/prompts/${encodeURIComponent(gameId)}`, { method: 'GET', roleHint: 'team_leader' }),
    updateTeamPromptProgress: (gameId, payload) => request(`/api/workspace/me/prompts/${encodeURIComponent(gameId)}/progress`, { method: 'PATCH', body: payload, roleHint: 'team_leader' })
  };
})();
