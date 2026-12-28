'use strict';

window.NavResponsive = (() => {
  const MORE_SECTIONS = new Set([
    'mentor-login',
    'mentor-dashboard',
    'hod-login',
    'hod-dashboard',
    'observer-login',
    'observer-dashboard',
    'admin-login',
    'admin-dashboard'
  ]);

  let bound = false;

  function getWrap() {
    return document.getElementById('navMoreWrap');
  }

  function getToggle() {
    return document.getElementById('navMoreBtn');
  }

  function getMenu() {
    return document.getElementById('navMoreMenu');
  }

  function isOpen() {
    return Boolean(getWrap()?.classList.contains('open'));
  }

  function setOpen(open) {
    const wrap = getWrap();
    const btn = getToggle();
    const menu = getMenu();
    if (!wrap || !btn || !menu) return;
    wrap.classList.toggle('open', Boolean(open));
    btn.setAttribute('aria-expanded', open ? 'true' : 'false');
    menu.setAttribute('aria-hidden', open ? 'false' : 'true');
  }

  function toggle(e) {
    if (e && typeof e.stopPropagation === 'function') e.stopPropagation();
    setOpen(!isOpen());
  }

  function close() {
    setOpen(false);
  }

  function syncActive(sec) {
    const btn = getToggle();
    if (btn) {
      btn.classList.toggle('active', MORE_SECTIONS.has(String(sec || '')));
    }
    close();
  }

  function bind() {
    if (bound) return;
    bound = true;

    document.addEventListener('click', (e) => {
      if (!isOpen()) return;
      const wrap = getWrap();
      if (wrap && !wrap.contains(e.target)) {
        close();
      }
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && isOpen()) {
        close();
        getToggle()?.focus?.();
      }
    });

    window.addEventListener('resize', () => {
      if (window.innerWidth <= 1024 && isOpen()) {
        close();
      }
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bind);
  } else {
    bind();
  }

  return { toggle, close, setOpen, isOpen, syncActive };
})();
