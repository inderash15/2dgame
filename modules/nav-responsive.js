'use strict';

window.NavResponsive = (() => {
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

  function syncActive(sec) {
    const key = String(sec || 'home');
    document.querySelectorAll('.nav-btn, .mobile-bottom-btn, .drawer-btn').forEach((btn) => {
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
  function toggleRail() {}
  function toggle() {}

  function init() {
    const activeSec = document.querySelector('.page-section.active')?.id?.replace(/^section-/, '') || 'home';
    syncActive(activeSec);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

  return { init, toggleRail, toggle, close, syncActive, isExpanded: () => false };
})();
