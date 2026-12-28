'use strict';

window.NavResponsive = (() => {
  const RAIL_KEY = 'gh_rail_expanded_v1';

  const PAGE_LABELS = {
    home: 'Home',
    lookup: 'Team Lookup',
    'team-auth': 'Workspace Login',
    'team-workspace': 'My Workspace',
    'mentor-login': 'Mentor Login',
    'mentor-dashboard': 'Mentor Portal',
    'hod-login': 'HOD Login',
    'hod-dashboard': 'HOD Portal',
    'observer-login': 'Observer Login',
    'observer-dashboard': 'Observer Monitoring',
    library: 'Game Catalog',
    faq: 'FAQ & Help Center',
    'admin-login': 'Admin Login',
    'admin-dashboard': 'Admin Portal'
  };

  let expanded = false;
  let bound = false;

  function applyRailState() {
    document.body?.classList.toggle('rail-expanded', expanded);
    const btn = document.getElementById('railToggleBtn');
    if (btn) {
      btn.setAttribute('aria-expanded', expanded ? 'true' : 'false');
      btn.setAttribute('title', expanded ? 'Collapse Sidebar' : 'Expand Sidebar');
    }
  }

  function toggleRail() {
    expanded = !expanded;
    try { localStorage.setItem(RAIL_KEY, expanded ? '1' : '0'); } catch { /* ignore */ }
    applyRailState();
  }

  function syncActive(sec) {
    const key = String(sec || 'home');
    document.querySelectorAll('.rail-btn, .mobile-bottom-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.nav === key);
    });
    const label = PAGE_LABELS[key] || 'GameHub';
    const crumb = document.getElementById('topbarBreadcrumb');
    if (crumb) crumb.textContent = label;
    const mTitle = document.getElementById('mobilePageTitle');
    if (mTitle) mTitle.textContent = label;
  }

  // Keep backwards-compatible stub methods for older callers
  function close() {}
  function toggle() { toggleRail(); }

  function init() {
    try {
      expanded = localStorage.getItem(RAIL_KEY) === '1';
    } catch {
      expanded = false;
    }
    applyRailState();
    const activeSec = document.querySelector('.page-section.active')?.id?.replace(/^section-/, '') || 'home';
    syncActive(activeSec);

    if (!bound) {
      bound = true;
      document.addEventListener('keydown', (e) => {
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'b' && window.innerWidth > 1024) {
          const tag = (document.activeElement?.tagName || '').toLowerCase();
          if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
          e.preventDefault();
          toggleRail();
        }
      });
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

  return { init, toggleRail, toggle, close, syncActive, isExpanded: () => expanded };
})();
