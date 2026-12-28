'use strict';

window.PromptsModule = (() => {
  let summaryGames = [];
  let activeGameId = '';
  let activeData = null; // { game, prompts, level1, level2, progress }
  let activeStep = 1;
  let loading = false;
  let savingProgress = false;
  let keyboardBound = false;
  let protectionBound = false;
  let lastNoticeAt = 0;

  const PROTECTED_TOAST_MSG = 'Copying is disabled. Please type the prompt manually in Antigravity.';
  const PROTECTED_BANNER_MSG = 'Protected Development Prompts – Manual typing is mandatory. Copying, downloading and dragging prompt content are restricted.';

  function notifyRestricted() {
    const now = Date.now();
    if (now - lastNoticeAt < 1200) return;
    lastNoticeAt = now;
    if (window.Utils?.toast) {
      Utils.toast(PROTECTED_TOAST_MSG, 'warn');
    }
  }

  function isPromptsTabActive() {
    const tab = document.getElementById('ws-tab-prompts');
    return Boolean(tab && tab.classList.contains('active'));
  }

  function isEditableTarget(el) {
    if (!el) return false;
    const tag = (el.tagName || '').toLowerCase();
    return tag === 'input' || tag === 'textarea' || tag === 'select' || Boolean(el.isContentEditable);
  }

  function bindProtection() {
    if (protectionBound) return;
    protectionBound = true;

    const host = container();
    if (host) {
      const blockEvent = (e) => {
        if (isEditableTarget(e.target)) return;
        e.preventDefault();
        e.stopPropagation();
        notifyRestricted();
      };
      host.addEventListener('copy', blockEvent);
      host.addEventListener('cut', blockEvent);
      host.addEventListener('contextmenu', blockEvent);
      host.addEventListener('dragstart', blockEvent);
      host.addEventListener('drop', blockEvent);
      host.addEventListener('selectstart', (e) => {
        if (isEditableTarget(e.target)) return;
        e.preventDefault();
      });
    }

    // Block clipboard & print shortcuts only while Development Prompts tab is active
    document.addEventListener('keydown', (e) => {
      if (!isPromptsTabActive()) return;
      if (isEditableTarget(document.activeElement)) return;
      const key = String(e.key || '').toLowerCase();
      const hasMod = e.ctrlKey || e.metaKey;
      if (hasMod && (key === 'c' || key === 'x' || key === 'a' || key === 'p' || key === 's')) {
        e.preventDefault();
        e.stopPropagation();
        notifyRestricted();
      }
    }, true);

    // Clear accidental text selection if user navigates back or triggers selection inside prompt box
    document.addEventListener('copy', (e) => {
      if (!isPromptsTabActive()) return;
      if (isEditableTarget(e.target)) return;
      const sel = window.getSelection?.();
      const anchor = sel?.anchorNode;
      const hostEl = container();
      if (hostEl && anchor && hostEl.contains(anchor)) {
        e.preventDefault();
        e.stopPropagation();
        notifyRestricted();
      }
    }, true);

    document.addEventListener('cut', (e) => {
      if (!isPromptsTabActive()) return;
      if (isEditableTarget(e.target)) return;
      const hostEl = container();
      if (hostEl && hostEl.contains(e.target)) {
        e.preventDefault();
        e.stopPropagation();
        notifyRestricted();
      }
    }, true);
  }

  function container() {
    return document.getElementById('wsPromptsContent');
  }

  function bindKeyboard() {
    if (keyboardBound) return;
    keyboardBound = true;
    document.addEventListener('keydown', (e) => {
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
      const tab = document.getElementById('ws-tab-prompts');
      if (!tab || !tab.classList.contains('active')) return;
      const tag = (document.activeElement?.tagName || '').toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select' || document.activeElement?.isContentEditable) return;
      if (!activeData || !activeData.prompts?.length) return;
      if (e.key === 'ArrowLeft' && activeStep > 1) {
        e.preventDefault();
        goToStep(activeStep - 1);
      } else if (e.key === 'ArrowRight' && activeStep < activeData.prompts.length) {
        e.preventDefault();
        goToStep(activeStep + 1);
      }
    });
  }

  function formatStep(step) {
    return String(step).padStart(2, '0');
  }

  function cleanPromptTitle(label) {
    return String(label || '').replace(/^Prompt\s+\d{2}\s*/i, '').trim() || label;
  }

  async function loadPrompts(preferredGameId = '') {
    const el = container();
    if (!el) return;
    bindKeyboard();
    bindProtection();

    loading = true;
    el.innerHTML = `<div class="surface-card" style="padding:1.5rem;"><div class="text-sm text-muted">Loading allocated game prompts…</div></div>`;

    try {
      const summary = await ApiClient.getTeamPromptsSummary();
      summaryGames = summary.games || [];

      if (!summary.allocationPublished || summaryGames.length === 0) {
        activeGameId = '';
        activeData = null;
        el.innerHTML = `
          <div class="alert-box alert-warn">
            No published game allocations are currently available for your team. Once games are allocated and published, their 20 development prompts will appear here.
          </div>
        `;
        return;
      }

      const wsSelected = WorkspaceModule?.getState?.()?.workspace?.selectedGameId || summary.selectedGameId || '';
      const candidate = [preferredGameId, activeGameId, wsSelected, summaryGames[0].gameId]
        .map(v => String(v || '').toUpperCase().trim())
        .find(gid => summaryGames.some(g => g.gameId === gid));

      await selectGame(candidate || summaryGames[0].gameId);
    } catch (err) {
      if (err.status === 401) {
        el.innerHTML = `<div class="alert-box alert-warn">Please sign in as a Team Leader to view your allocated game prompts.</div>`;
      } else {
        el.innerHTML = `<div class="alert-box alert-warn">${Utils.escapeHtml(err.message || 'Failed to load game prompts.')}</div>`;
      }
      Utils.toast(err.message || 'Failed to load prompts', 'error');
    } finally {
      loading = false;
    }
  }

  async function selectGame(gameId) {
    const gid = String(gameId || '').toUpperCase().trim();
    const el = container();
    if (!el || !gid) return;

    activeGameId = gid;
    el.innerHTML = `<div class="surface-card" style="padding:1.5rem;"><div class="text-sm text-muted">Loading 20 prompts for ${Utils.escapeHtml(gid)}…</div></div>`;

    try {
      const data = await ApiClient.getTeamGamePrompts(gid);
      activeData = data;
      const savedStep = Number(data.progress?.currentStep) || 1;
      activeStep = Math.min(Math.max(1, savedStep), Math.max(1, (data.prompts || []).length));
      syncSummaryProgress(gid, data.progress);
      render();
    } catch (err) {
      activeData = null;
      el.innerHTML = `<div class="alert-box alert-warn">${Utils.escapeHtml(err.message || `Could not load prompts for ${gid}.`)}</div>`;
      Utils.toast(err.message || 'Failed to load game prompts', 'error');
    }
  }

  function syncSummaryProgress(gameId, progress) {
    if (!progress) return;
    const target = summaryGames.find(g => g.gameId === gameId);
    if (target) {
      target.progress = progress;
    }
  }

  function renderStepGrid(items, completedSet, levelLabel) {
    return items.map(p => {
      const step = Number(p.step);
      const isActive = step === activeStep;
      const isDone = completedSet.has(step);
      const classes = ['prompt-step-pill'];
      if (isActive) classes.push('active');
      if (isDone) classes.push('done');
      const shortTitle = cleanPromptTitle(p.label);
      return `
        <button type="button" class="${classes.join(' ')}" onclick="PromptsModule.goToStep(${step})" title="${Utils.escapeHtml(levelLabel)} — Step ${formatStep(step)}: ${Utils.escapeHtml(shortTitle)}">
          <span class="mono prompt-step-num">${formatStep(step)}</span>
          <span class="prompt-step-title">${Utils.escapeHtml(shortTitle)}</span>
          ${isDone ? '<span class="prompt-step-check" aria-label="Completed">✓</span>' : ''}
        </button>
      `;
    }).join('');
  }

  function render() {
    const el = container();
    if (!el || !activeData) return;

    const { game, level1 = [], level2 = [], prompts = [], progress } = activeData;
    const completedList = Array.isArray(progress?.completedSteps) ? progress.completedSteps : [];
    const completedSet = new Set(completedList.map(Number));
    const totalSteps = prompts.length || 20;
    const completedCount = completedSet.size;
    const pct = Math.round((completedCount / totalSteps) * 100);
    const l1Done = level1.filter(p => completedSet.has(Number(p.step))).length;
    const l2Done = level2.filter(p => completedSet.has(Number(p.step))).length;

    const currentPrompt = prompts.find(p => Number(p.step) === activeStep) || prompts[0];
    const currentStep = Number(currentPrompt?.step || 1);
    const isCurrentDone = completedSet.has(currentStep);
    const isLevel1 = currentStep <= 10;
    const levelName = isLevel1 ? 'Level 1' : 'Level 2';

    const gameChips = summaryGames.map(g => {
      const done = g.progress?.completedCount || 0;
      const total = g.promptCount || 20;
      const isSelected = g.gameId === game.gameId;
      return `
        <button type="button" class="prompt-game-chip ${isSelected ? 'active' : ''}" onclick="PromptsModule.selectGame('${Utils.escapeHtml(g.gameId)}')">
          <span class="mono"><strong>${Utils.escapeHtml(g.gameId)}</strong></span>
          <span class="prompt-game-chip-title">${Utils.escapeHtml(g.title)}</span>
          <span class="badge ${done === total && total > 0 ? 'badge-green' : 'badge-slate'} mono">${done}/${total}</span>
        </button>
      `;
    }).join('');

    el.innerHTML = `
      <div class="surface-card mb-2" style="padding:1rem 1.2rem;">
        <div class="flex-between mb-1" style="flex-wrap:wrap; gap:0.5rem;">
          <div>
            <div class="text-xs text-muted">ALLOCATED GAMES (MATCHED BY GAME ID)</div>
            <strong class="text-sm">${summaryGames.length} Allocated Game${summaryGames.length === 1 ? '' : 's'} · Select a game to view its 20 prompts</strong>
          </div>
          <span class="badge badge-purple mono">${Utils.escapeHtml(game.gameId)}</span>
        </div>
        <div class="prompt-game-strip mt-1">${gameChips}</div>
      </div>

      <div class="surface-card mb-2" style="padding:1.15rem 1.2rem;">
        <div class="flex-between" style="flex-wrap:wrap; gap:0.75rem;">
          <div>
            <div class="flex-center" style="gap:0.45rem; flex-wrap:wrap;">
              <span class="badge badge-purple mono">${Utils.escapeHtml(game.gameId)}</span>
              <span class="badge badge-blue">${Utils.escapeHtml(game.genre)}</span>
              <span class="badge ${Utils.diffBadgeClass(game.difficulty)}">${Utils.escapeHtml(game.difficulty)}</span>
            </div>
            <h3 style="margin:0.4rem 0 0.25rem; font-size:1.15rem;">${Utils.escapeHtml(game.title)}</h3>
            <div class="text-xs text-muted">${Utils.escapeHtml(game.description || game.objective || '')}</div>
          </div>
          <div style="min-width:220px; text-align:right;">
            <div class="text-xs text-muted">PROMPT PROGRESS</div>
            <div style="font-size:1.35rem; font-weight:700; margin-top:0.1rem;">
              ${completedCount} / ${totalSteps} <span class="text-xs text-muted">(${pct}%)</span>
            </div>
          </div>
        </div>

        <div class="prompt-progress-track mt-1" role="progressbar" aria-valuenow="${pct}" aria-valuemin="0" aria-valuemax="100">
          <div class="prompt-progress-fill" style="width:${pct}%;"></div>
        </div>

        <div class="grid-2 mt-1" style="gap:0.75rem;">
          <div class="prompt-level-stat">
            <div class="flex-between text-xs"><strong>Level 1 (Prompts 01–10)</strong><span class="mono">${l1Done} / ${level1.length}</span></div>
            <div class="prompt-progress-track prompt-progress-sm mt-1">
              <div class="prompt-progress-fill level-1" style="width:${level1.length ? Math.round((l1Done / level1.length) * 100) : 0}%;"></div>
            </div>
          </div>
          <div class="prompt-level-stat">
            <div class="flex-between text-xs"><strong>Level 2 (Prompts 11–20)</strong><span class="mono">${l2Done} / ${level2.length}</span></div>
            <div class="prompt-progress-track prompt-progress-sm mt-1">
              <div class="prompt-progress-fill level-2" style="width:${level2.length ? Math.round((l2Done / level2.length) * 100) : 0}%;"></div>
            </div>
          </div>
        </div>
      </div>

      <div class="prompt-protected-banner" role="note" aria-label="Protected Development Prompts notice">
        <span class="prompt-lock-icon" aria-hidden="true"><i data-lucide="lock" width="16"></i></span>
        <span><strong>${Utils.escapeHtml(PROTECTED_BANNER_MSG)}</strong></span>
      </div>

      <div class="prompt-print-blocked" aria-hidden="true">
        Protected Development Prompts are excluded from print and PDF exports.
      </div>

      <div class="prompt-layout prompt-protected-surface" draggable="false" aria-readonly="true">
        <aside class="surface-card prompt-sidebar">
          <div class="prompt-level-group">
            <div class="prompt-level-header">
              <span>Level 1</span>
              <span class="badge badge-blue mono">01–10</span>
            </div>
            ${game.level1Focus ? `<div class="text-xs text-muted mb-1">${Utils.escapeHtml(game.level1Focus)}</div>` : ''}
            <div class="prompt-step-list">${renderStepGrid(level1, completedSet, 'Level 1')}</div>
          </div>

          <div class="prompt-level-group mt-2">
            <div class="prompt-level-header">
              <span>Level 2</span>
              <span class="badge badge-purple mono">11–20</span>
            </div>
            ${game.level2Focus ? `<div class="text-xs text-muted mb-1">${Utils.escapeHtml(game.level2Focus)}</div>` : ''}
            <div class="prompt-step-list">${renderStepGrid(level2, completedSet, 'Level 2')}</div>
          </div>
        </aside>

        <section class="surface-card prompt-viewer">
          <div class="flex-between" style="flex-wrap:wrap; gap:0.65rem; padding-bottom:0.85rem; border-bottom:1px solid var(--border-subtle);">
            <div>
              <div class="flex-center" style="gap:0.4rem; flex-wrap:wrap;">
                <span class="badge ${isLevel1 ? 'badge-blue' : 'badge-purple'}">${levelName}</span>
                <span class="badge badge-slate mono">Step ${formatStep(currentStep)} of ${formatStep(totalSteps)}</span>
                ${isCurrentDone ? '<span class="badge badge-green">Completed ✓</span>' : ''}
              </div>
              <h4 style="margin:0.4rem 0 0; font-size:1.05rem;">${Utils.escapeHtml(currentPrompt?.label || `Prompt ${formatStep(currentStep)}`)}</h4>
            </div>
            <div class="flex-center" style="gap:0.5rem; flex-wrap:wrap;">
              <button type="button" class="btn ${isCurrentDone ? 'btn-secondary' : 'btn-primary'} btn-sm" ${savingProgress ? 'disabled' : ''} onclick="PromptsModule.toggleStepCompleted(${currentStep})">
                ${isCurrentDone ? 'Mark Incomplete' : 'Mark Completed ✓'}
              </button>
            </div>
          </div>

          <div class="prompt-text-wrap prompt-protected-surface" draggable="false">
            <pre id="activePromptText" class="prompt-text-box prompt-protected-surface" draggable="false" aria-readonly="true">${Utils.escapeHtml(currentPrompt?.text || '')}</pre>
          </div>

          <div class="prompt-nav-footer">
            <button type="button" class="btn btn-secondary btn-sm" ${currentStep <= 1 ? 'disabled' : ''} onclick="PromptsModule.goToStep(${currentStep - 1})">
              ← Previous
            </button>
            <div class="text-xs text-muted mono">
              ${levelName} · Step ${formatStep(currentStep)} / ${formatStep(totalSteps)}
            </div>
            <button type="button" class="btn btn-primary btn-sm" ${currentStep >= totalSteps ? 'disabled' : ''} onclick="PromptsModule.goToStep(${currentStep + 1})">
              Next →
            </button>
          </div>
        </section>
      </div>
    `;

    if (window.lucide) lucide.createIcons();
  }

  async function goToStep(step) {
    if (!activeData?.prompts?.length) return;
    const total = activeData.prompts.length;
    const nextStep = Math.min(Math.max(1, Number(step) || 1), total);
    if (nextStep === activeStep) return;

    activeStep = nextStep;
    if (activeData.progress) activeData.progress.currentStep = nextStep;
    render();

    try {
      const res = await ApiClient.updateTeamPromptProgress(activeGameId, { currentStep: nextStep });
      if (res.progress) {
        activeData.progress = res.progress;
        syncSummaryProgress(activeGameId, res.progress);
      }
    } catch {
      // Keep UI responsive even if background step sync fails transiently
    }
  }

  async function toggleStepCompleted(step) {
    if (!activeGameId || savingProgress) return;
    savingProgress = true;
    try {
      const res = await ApiClient.updateTeamPromptProgress(activeGameId, {
        toggleStep: Number(step),
        currentStep: activeStep
      });
      if (res.progress) {
        activeData.progress = res.progress;
        syncSummaryProgress(activeGameId, res.progress);
      }
      render();
      const nowDone = (res.progress?.completedSteps || []).includes(Number(step));
      Utils.toast(
        nowDone ? `Step ${formatStep(step)} marked completed.` : `Step ${formatStep(step)} marked incomplete.`,
        nowDone ? 'success' : 'info'
      );
    } catch (err) {
      Utils.toast(err.message || 'Could not update prompt progress', 'error');
    } finally {
      savingProgress = false;
    }
  }

  return {
    loadPrompts,
    selectGame,
    goToStep,
    toggleStepCompleted,
    getActiveGameId: () => activeGameId,
    isLoading: () => loading
  };
})();
