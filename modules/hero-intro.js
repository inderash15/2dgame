'use strict';

window.HeroIntro = (() => {
  const SESSION_KEY = 'gh_kpr_intro_shown_v1';
  let dismissed = false;

  function dismiss() {
    if (dismissed) return;
    dismissed = true;
    const el = document.getElementById('kprSplashOverlay');
    if (!el) return;
    el.classList.add('splash-exit');
    document.body.classList.remove('splash-active');
    setTimeout(() => {
      el.style.display = 'none';
    }, 650);
  }

  function bindInteractiveGlow() {
    const prefersReduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const isFinePointer = window.matchMedia && window.matchMedia('(pointer: fine)').matches;
    if (prefersReduced || !isFinePointer) return;

    const stage = document.querySelector('.hero-stage');
    const spotlight = document.getElementById('heroSpotlight');
    if (stage && spotlight) {
      stage.addEventListener('pointermove', (e) => {
        const rect = stage.getBoundingClientRect();
        const x = ((e.clientX - rect.left) / rect.width) * 100;
        const y = ((e.clientY - rect.top) / rect.height) * 100;
        spotlight.style.setProperty('--mx', `${x.toFixed(2)}%`);
        spotlight.style.setProperty('--my', `${y.toFixed(2)}%`);
        spotlight.classList.add('active');
      });
      stage.addEventListener('pointerleave', () => {
        spotlight.classList.remove('active');
      });
    }

    document.querySelectorAll('.stat-card, .coord-pass-card').forEach((card) => {
      card.addEventListener('pointermove', (e) => {
        const rect = card.getBoundingClientRect();
        card.style.setProperty('--cx', `${(e.clientX - rect.left).toFixed(1)}px`);
        card.style.setProperty('--cy', `${(e.clientY - rect.top).toFixed(1)}px`);
      });
    });
  }

  function init() {
    bindInteractiveGlow();
    const el = document.getElementById('kprSplashOverlay');
    if (!el) return;

    const prefersReduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let alreadyShown = false;
    try {
      alreadyShown = sessionStorage.getItem(SESSION_KEY) === '1';
    } catch { /* ignore */ }

    if (prefersReduced || alreadyShown) {
      el.style.display = 'none';
      document.body.classList.add('hero-ready');
      return;
    }

    try {
      sessionStorage.setItem(SESSION_KEY, '1');
    } catch { /* ignore */ }

    document.body.classList.add('splash-active');
    el.addEventListener('click', dismiss, { once: true });

    setTimeout(() => {
      document.body.classList.add('hero-ready');
      dismiss();
    }, 1900);
  }

  function replay() {
    const el = document.getElementById('kprSplashOverlay');
    if (!el) return;
    dismissed = false;
    el.style.display = 'flex';
    el.classList.remove('splash-exit');
    // Force reflow so animations restart cleanly
    void el.offsetWidth;
    document.body.classList.add('splash-active');
    setTimeout(dismiss, 1900);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

  return { init, dismiss, replay };
})();
