'use strict';

window.CopyProtectionModule = (() => {
  const RESTRICTED_SECTIONS = new Set([
    'section-lookup',
    'section-team-workspace'
  ]);

  let listenersAttached = false;
  let active = false;
  let lastNoticeAt = 0;

  function getActiveSection() {
    return document.querySelector('.page-section.active');
  }

  function isTargetInsideRestrictedSection(target) {
    const activeSec = getActiveSection();
    if (!activeSec || !RESTRICTED_SECTIONS.has(activeSec.id)) return false;
    if (!target || typeof target.closest !== 'function') return true;
    const targetSec = target.closest('.page-section');
    if (!targetSec) return true;
    return RESTRICTED_SECTIONS.has(targetSec.id);
  }

  function shouldRestrictNow() {
    const activeSec = getActiveSection();
    if (!activeSec) return false;
    if (!RESTRICTED_SECTIONS.has(activeSec.id)) return false;
    if (activeSec.id === 'section-team-workspace' && window.TeamAuthModule && !window.TeamAuthModule.isAuthenticated()) {
      return false;
    }
    return true;
  }

  function notifyBlocked(message) {
    const now = Date.now();
    if (now - lastNoticeAt < 1200) return;
    lastNoticeAt = now;
    if (window.Utils?.toast) {
      window.Utils.toast(message, 'warn');
    }
  }

  function onContextMenu(e) {
    if (!shouldRestrictNow()) return;
    if (!isTargetInsideRestrictedSection(e.target)) return;
    e.preventDefault();
    notifyBlocked('Right-click is disabled in this portal.');
  }

  function onCopy(e) {
    if (!shouldRestrictNow()) return;
    if (!isTargetInsideRestrictedSection(e.target)) return;
    e.preventDefault();
    notifyBlocked('Copying is disabled in this portal.');
  }

  function onPaste(e) {
    if (!shouldRestrictNow()) return;
    if (!isTargetInsideRestrictedSection(e.target)) return;
    e.preventDefault();
    notifyBlocked('Pasting is disabled in this portal.');
  }

  function onKeyDown(e) {
    if (!shouldRestrictNow()) return;
    if (!(e.ctrlKey || e.metaKey)) return;
    const key = String(e.key || '').toLowerCase();
    if (key !== 'c' && key !== 'v') return;
    if (!isTargetInsideRestrictedSection(document.activeElement || e.target)) return;
    e.preventDefault();
    notifyBlocked(key === 'c' ? 'Copying is disabled in this portal.' : 'Pasting is disabled in this portal.');
  }

  function attachListeners() {
    if (listenersAttached) return;
    listenersAttached = true;
    document.addEventListener('contextmenu', onContextMenu, true);
    document.addEventListener('copy', onCopy, true);
    document.addEventListener('paste', onPaste, true);
    document.addEventListener('keydown', onKeyDown, true);
  }

  function detachListeners() {
    if (!listenersAttached) return;
    listenersAttached = false;
    document.removeEventListener('contextmenu', onContextMenu, true);
    document.removeEventListener('copy', onCopy, true);
    document.removeEventListener('paste', onPaste, true);
    document.removeEventListener('keydown', onKeyDown, true);
  }

  function sync() {
    const nextActive = shouldRestrictNow();
    active = nextActive;
    document.body?.classList.toggle('portal-copy-restricted', nextActive);
    if (nextActive) {
      attachListeners();
    } else {
      detachListeners();
    }
    return active;
  }

  function disable() {
    active = false;
    document.body?.classList.remove('portal-copy-restricted');
    detachListeners();
  }

  function init() {
    sync();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

  return {
    RESTRICTED_SECTIONS: [...RESTRICTED_SECTIONS],
    isActive: () => active,
    shouldRestrictNow,
    sync,
    disable,
    init
  };
})();
