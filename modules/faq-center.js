'use strict';

window.FaqCenterModule = (() => {
  const LANG_KEY = 'gh_faq_lang_v1';
  const CHECKLIST_PREFIX = 'gh_faq_checklist_v1:';
  const SELF_EVAL_PREFIX = 'gh_faq_selfeval_v1:';

  let categories = [];
  let items = [];
  let initialized = false;
  let lang = 'en';
  let activeCategory = 'all';
  let searchQuery = '';
  let expandedIds = new Set();
  let activeSubView = 'faqs'; // 'faqs' | 'checklist' | 'rubric'
  let activeChecklistScope = 'general';

  const QUICK_HELP = [
    { labelEn: 'Start Here', labelTa: 'இங்கே தொடங்கு', icon: 'rocket', faqId: 'Q002' },
    { labelEn: 'Configure Git', labelTa: 'Git அமைப்பு', icon: 'settings', faqId: 'Q044' },
    { labelEn: 'Create GitHub Repository', labelTa: 'GitHub Repo உருவாக்கு', icon: 'folder-plus', faqId: 'Q037' },
    { labelEn: 'Connect GitHub', labelTa: 'GitHub இணை', icon: 'link', faqId: 'Q049' },
    { labelEn: 'Enter First Prompt', labelTa: 'முதல் Prompt', icon: 'message-square-code', faqId: 'Q064' },
    { labelEn: 'Run My Game', labelTa: 'Game Run செய்', icon: 'play', faqId: 'Q080' },
    { labelEn: 'Commit and Push', labelTa: 'Commit & Push', icon: 'git-commit', faqId: 'Q106' },
    { labelEn: 'Fix an Error', labelTa: 'Error சரிசெய்', icon: 'wrench', faqId: 'Q111' },
    { labelEn: 'Submit My Game', labelTa: 'Game Submit செய்', icon: 'send', faqId: 'Q144' }
  ];

  // Simple Tanglish synonym map to expand instant search matching
  const TANGLISH_MAP = {
    'epdi': ['how', 'configure', 'enter', 'create'],
    'agala': ['not', 'fail', 'error', 'rejected', 'blank', 'incorrect'],
    'varala': ['not visible', 'nothing', 'missing', 'sync', 'commit'],
    'podanum': ['enter', 'first prompt', 'type', 'where'],
    'enga': ['where', 'find'],
    'kanom': ['missing', 'not found'],
    'puriyala': ['understand', 'help', 'instructions'],
    'theriyuma': ['knowledge', 'beginner'],
    'irukka': ['check', 'installed', 'version']
  };

  const CHECKLIST_TASKS = [
    { id: 'c01', en: 'Log in to GameHub', ta: 'GameHub-ல் Login செய்யவும்' },
    { id: 'c02', en: 'Verify Team ID', ta: 'Team ID-ஐ சரிபார்க்கவும்' },
    { id: 'c03', en: 'Check allocated games', ta: 'ஒதுக்கப்பட்ட games-ஐப் பார்க்கவும்' },
    { id: 'c04', en: 'Sign in to Antigravity', ta: 'Antigravity-ல் Sign in செய்யவும்' },
    { id: 'c05', en: 'Sign in to GitHub', ta: 'GitHub-ல் Sign in செய்யவும்' },
    { id: 'c06', en: 'Check Git installation', ta: 'Git install ஆகியுள்ளதா எனச் சரிபார்க்கவும்' },
    { id: 'c07', en: 'Create or open the correct repository', ta: 'சரியான repository-ஐ உருவாக்க/திறக்கவும்' },
    { id: 'c08', en: 'Configure Git identity', ta: 'Git identity configure செய்யவும்' },
    { id: 'c09', en: 'Verify GitHub connection', ta: 'GitHub connection-ஐச் சரிபார்க்கவும்' },
    { id: 'c10', en: 'Open the correct project folder', ta: 'சரியான project folder-ஐத் திறக்கவும்' },
    { id: 'c11', en: 'Read game description', ta: 'Game description-ஐப் படிக்கவும்' },
    { id: 'c12', en: 'Understand core mechanic', ta: 'Core mechanic-ஐப் புரிந்துகொள்ளவும்' },
    { id: 'c13', en: 'Complete Prompts 01–10', ta: 'Prompts 01–10 முடிக்கவும்' },
    { id: 'c14', en: 'Test Level 1', ta: 'Level 1-ஐ test செய்யவும்' },
    { id: 'c15', en: 'Complete Prompts 11–20', ta: 'Prompts 11–20 முடிக்கவும்' },
    { id: 'c16', en: 'Test Level 2', ta: 'Level 2-ஐ test செய்யவும்' },
    { id: 'c17', en: 'Verify score or timer', ta: 'Score அல்லது timer-ஐச் சரிபார்க்கவும்' },
    { id: 'c18', en: 'Verify win and lose conditions', ta: 'Win & Lose conditions-ஐச் சரிபார்க்கவும்' },
    { id: 'c19', en: 'Verify restart functionality', ta: 'Restart சரியாக வேலை செய்கிறதா எனச் சரிபார்க்கவும்' },
    { id: 'c20', en: 'Review Git commits', ta: 'Git commits-ஐச் சரிபார்க்கவும்' },
    { id: 'c21', en: 'Push final changes', ta: 'இறுதி மாற்றங்களை push செய்யவும்' },
    { id: 'c22', en: 'Verify GitHub repository', ta: 'GitHub repository-ஐச் சரிபார்க்கவும்' },
    { id: 'c23', en: 'Complete final submission', ta: 'இறுதி submission முடிக்கவும்' },
    { id: 'c24', en: 'Confirm submission status', ta: 'Submission status-ஐ உறுதி செய்யவும்' },
    { id: 'c25', en: 'Sign out from shared computers', ta: 'Shared computers-லிருந்து Sign out செய்யவும்' }
  ];

  const RUBRIC_CRITERIA = [
    {
      id: 'r1',
      titleEn: 'Core Mechanic and Objective',
      titleTa: 'Core Mechanic & Objective',
      marks: 10,
      descEn: 'Does your game clearly implement the exact mechanic and goal assigned to your Game ID?',
      descTa: 'உங்கள் Game ID-க்கு ஒதுக்கப்பட்ட அதே core mechanic மற்றும் objective தெளிவாக உள்ளதா?',
      testEn: 'Play for 10 seconds without explaining anything—can a new player immediately tell what action matters and how to win?'
    },
    {
      id: 'r2',
      titleEn: 'Level 1 and Level 2 Gameplay',
      titleTa: 'Level 1 & Level 2 Gameplay',
      marks: 10,
      descEn: 'Are both levels playable, with Level 1 teaching the mechanic and Level 2 introducing a harder challenge without changing the goal?',
      descTa: 'இரு levels-ம் விளையாட முடியுமா? Level 2 அதே objective-உடன் கடினமான challenge தருகிறதா?',
      testEn: 'Beat Level 1 cleanly, confirm smooth transition to Level 2, and confirm Level 2 is noticeably harder yet winnable.'
    },
    {
      id: 'r3',
      titleEn: 'Score or Timer, Restart, Win and Lose',
      titleTa: 'Score/Timer, Restart, Win & Lose',
      marks: 10,
      descEn: 'Do score/timer updates, win state, lose state, and the Restart/Retry button all work reliably with no leftover bugs?',
      descTa: 'Score/timer, Win/Lose screens மற்றும் Restart button அனைத்தும் பிழையின்றி வேலை செய்கிறதா?',
      testEn: 'Score points, intentionally lose to trigger Game Over, click Restart 3 times, and verify speed/score reset cleanly.'
    },
    {
      id: 'r4',
      titleEn: 'Graphics, Controls and Collision',
      titleTa: 'Graphics, Controls & Collision',
      marks: 10,
      descEn: 'Are visuals readable with good contrast, controls responsive, and collisions accurate and fair?',
      descTa: 'Graphics தெளிவாக உள்ளதா, controls வேகமாக respond செய்கிறதா, collision துல்லியமாக உள்ளதா?',
      testEn: 'Test Arrow/WASD/mouse controls, hit walls and hazards intentionally, and check F12 Console for zero red errors.'
    },
    {
      id: 'r5',
      titleEn: 'AI Usage and Team Explanation',
      titleTa: 'AI Usage & Team Explanation',
      marks: 10,
      descEn: 'Can your team honestly explain how you used Antigravity prompts, how you tested the game, and show your genuine GitHub commit history?',
      descTa: 'Antigravity prompts, testing மற்றும் GitHub commit history பற்றி உங்கள் அணி நேர்மையாகவும் தெளிவாகவும் விளக்க முடியுமா?',
      testEn: 'Practice a 60–90 second demo showing Team ID, Game ID, Level 1 → 2, controls, and your GitHub commits.'
    }
  ];

  function loadData() {
    if (initialized) return;
    initialized = true;
    try {
      const savedLang = localStorage.getItem(LANG_KEY);
      if (savedLang === 'ta' || savedLang === 'en') lang = savedLang;
    } catch { /* ignore */ }

    const parts = Array.isArray(window.FAQ_DATA_PARTS) ? window.FAQ_DATA_PARTS : [];
    categories = [];
    items = [];
    const seenCat = new Set();
    const seenId = new Set();
    for (const part of parts) {
      for (const c of (part.categories || [])) {
        if (!seenCat.has(c.id)) {
          seenCat.add(c.id);
          categories.push(c);
        }
      }
      for (const it of (part.items || [])) {
        if (!seenId.has(it.id)) {
          seenId.add(it.id);
          items.push(it);
        }
      }
    }
    categories.sort((a, b) => (a.number || 0) - (b.number || 0));
  }

  function getDefaultScope() {
    const teamSess = window.TeamAuthModule?.getSession?.();
    const teamId = teamSess?.teamId || 'student';
    const gameId = window.WorkspaceModule?.getState?.()?.workspace?.selectedGameId || 'general';
    return `${teamId}:${gameId}`;
  }

  function getHostContainers() {
    const hosts = [];
    const standalone = document.getElementById('faqCenterRoot');
    const ws = document.getElementById('wsFaqContent');
    if (standalone) hosts.push(standalone);
    if (ws) hosts.push(ws);
    return hosts;
  }

  function esc(val) {
    return window.Utils?.escapeHtml ? Utils.escapeHtml(String(val ?? '')) : String(val ?? '')
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function t(en, ta) {
    return lang === 'ta' ? (ta || en) : en;
  }

  function expandQueryTokens(q) {
    const rawTokens = String(q || '').toLowerCase().trim().split(/\s+/).filter(Boolean);
    const expanded = new Set(rawTokens);
    for (const tok of rawTokens) {
      const mapped = TANGLISH_MAP[tok];
      if (mapped) mapped.forEach(m => expanded.add(m));
    }
    return [...expanded];
  }

  function matchesQuery(item, q) {
    const trimmed = String(q || '').toLowerCase().trim();
    if (!trimmed) return true;
    const haystack = [
      item.id,
      item.qEn, item.qTa,
      item.aEn, item.aTa,
      item.expectedOutput,
      item.commonMistakes,
      item.troubleshooting,
      ...(item.steps || []),
      ...((item.commands || []).map(c => `${c.label} ${c.cmd} ${c.note || ''}`)),
      ...(item.keywords || [])
    ].join(' ').toLowerCase();

    if (haystack.includes(trimmed)) return true;
    const tokens = expandQueryTokens(trimmed);
    return tokens.every(tok => haystack.includes(tok));
  }

  function getFilteredItems() {
    return items.filter(item => {
      if (activeCategory !== 'all' && !searchQuery.trim() && item.category !== activeCategory) return false;
      if (searchQuery.trim() && !matchesQuery(item, searchQuery)) return false;
      return true;
    });
  }

  function getChecklistState(scope) {
    try {
      const raw = localStorage.getItem(CHECKLIST_PREFIX + scope);
      return raw ? JSON.parse(raw) : {};
    } catch {
      return {};
    }
  }

  function saveChecklistState(scope, data) {
    try {
      localStorage.setItem(CHECKLIST_PREFIX + scope, JSON.stringify(data));
    } catch { /* ignore */ }
  }

  function getSelfEvalState(scope) {
    try {
      const raw = localStorage.getItem(SELF_EVAL_PREFIX + scope);
      return raw ? JSON.parse(raw) : {};
    } catch {
      return {};
    }
  }

  function saveSelfEvalState(scope, data) {
    try {
      localStorage.setItem(SELF_EVAL_PREFIX + scope, JSON.stringify(data));
    } catch { /* ignore */ }
  }

  function buildScopeOptions() {
    const teamSess = window.TeamAuthModule?.getSession?.();
    const teamId = teamSess?.teamId || 'student';
    const allocGames = window.WorkspaceModule?.getState?.()?.allocatedGames || [];
    const opts = [{ value: `${teamId}:general`, label: `${teamId.toUpperCase()} — General Checklist` }];
    for (const g of allocGames) {
      opts.push({ value: `${teamId}:${g.gameId}`, label: `${g.gameId} — ${g.title}` });
    }
    if (!opts.some(o => o.value === activeChecklistScope)) {
      activeChecklistScope = opts[0].value;
    }
    return opts;
  }

  function renderFaqItem(item, list, idx) {
    const isOpen = expandedIds.has(item.id);
    const cat = categories.find(c => c.id === item.category);
    const prevItem = idx > 0 ? list[idx - 1] : null;
    const nextItem = idx < list.length - 1 ? list[idx + 1] : null;

    const stepsHtml = (item.steps || []).length
      ? `<div class="faq-block"><div class="faq-block-title">${t('Step-by-Step Instructions', 'படிப்படியான வழிமுறைகள்')}</div><ol class="faq-steps">${item.steps.map(s => `<li>${esc(s)}</li>`).join('')}</ol></div>`
      : '';

    const cmdsHtml = (item.commands || []).length
      ? `<div class="faq-block"><div class="faq-block-title">${t('Commands (Type Manually in Terminal)', 'Commands (Terminal-ல் Manually Type செய்யவும்)')}</div>${item.commands.map(c => `
          <div class="faq-cmd-card">
            <div class="faq-cmd-label">${esc(c.label)}</div>
            <pre class="faq-code"><code>${esc(c.cmd)}</code></pre>
            ${c.note ? `<div class="text-xs text-muted">${esc(c.note)}</div>` : ''}
          </div>
        `).join('')}</div>`
      : '';

    const relatedHtml = (item.related || []).length
      ? `<div class="faq-related"><span class="text-xs text-muted">${t('Related:', 'தொடர்புடையவை:')}</span>${item.related.map(rid => {
          const target = items.find(x => x.id === rid);
          if (!target) return '';
          return `<button type="button" class="faq-related-chip" onclick="FaqCenterModule.openFaq('${esc(rid)}')">${esc(rid)} · ${esc(t(target.qEn, target.qTa).slice(0, 42))}${t(target.qEn, target.qTa).length > 42 ? '…' : ''}</button>`;
        }).join('')}</div>`
      : '';

    return `
      <article class="faq-item ${isOpen ? 'open' : ''}" id="faq-card-${esc(item.id)}">
        <button type="button" class="faq-item-header" aria-expanded="${isOpen ? 'true' : 'false'}" onclick="FaqCenterModule.toggleItem('${esc(item.id)}')">
          <div class="faq-item-meta">
            <span class="badge badge-slate mono">${esc(item.id)}</span>
            ${cat ? `<span class="badge badge-blue">${esc(t(cat.nameEn, cat.nameTa))}</span>` : ''}
          </div>
          <div class="faq-item-question">${esc(t(item.qEn, item.qTa))}</div>
          <span class="faq-chevron" aria-hidden="true">${isOpen ? '−' : '+'}</span>
        </button>
        ${isOpen ? `
          <div class="faq-item-body">
            <p class="faq-answer-text">${esc(t(item.aEn, item.aTa)).replace(/\n/g, '<br>')}</p>
            ${stepsHtml}
            ${cmdsHtml}
            <div class="faq-meta-grid">
              <div class="faq-meta-box"><div class="faq-block-title">${t('Expected Output', 'எதிர்பார்க்கப்படும் முடிவு')}</div><div class="text-xs">${esc(item.expectedOutput || '').replace(/\n/g, '<br>')}</div></div>
              <div class="faq-meta-box"><div class="faq-block-title">${t('Common Mistakes', 'பொதுவான தவறுகள்')}</div><div class="text-xs">${esc(item.commonMistakes || '')}</div></div>
              <div class="faq-meta-box"><div class="faq-block-title">${t('Troubleshooting', 'சிக்கல் தீர்வு')}</div><div class="text-xs">${esc(item.troubleshooting || '')}</div></div>
            </div>
            ${relatedHtml}
            <div class="faq-item-footer">
              <div class="flex-center" style="gap:0.4rem; flex-wrap:wrap;">
                <button type="button" class="btn btn-secondary btn-sm" ${prevItem ? '' : 'disabled'} onclick="FaqCenterModule.openFaq('${prevItem ? esc(prevItem.id) : ''}')">← ${t('Previous', 'முந்தையது')}</button>
                <button type="button" class="btn btn-secondary btn-sm" ${nextItem ? '' : 'disabled'} onclick="FaqCenterModule.openFaq('${nextItem ? esc(nextItem.id) : ''}')">${t('Next', 'அடுத்தது')} →</button>
              </div>
              <span class="text-xs text-muted mono">#faq=${esc(item.id)}</span>
            </div>
          </div>
        ` : ''}
      </article>
    `;
  }

  function renderChecklistHtml() {
    const scopeOpts = buildScopeOptions();
    const checked = getChecklistState(activeChecklistScope);
    const doneCount = CHECKLIST_TASKS.filter(task => Boolean(checked[task.id])).length;
    const pct = Math.round((doneCount / CHECKLIST_TASKS.length) * 100);

    return `
      <div class="surface-card faq-panel">
        <div class="flex-between" style="flex-wrap:wrap; gap:0.75rem; margin-bottom:0.85rem;">
          <div>
            <h3 style="margin:0; font-size:1.1rem;">${t('My Development Checklist', 'என் Development Checklist')}</h3>
            <div class="text-xs text-muted mt-1">${t('Track your personal progress independently. Manual checklist marks do NOT change official evaluation scores, GitHub analytics, or submission status.', 'உங்கள் தனிப்பட்ட progress-ஐ மட்டும் track செய்கிறது. இது official evaluation score, GitHub analytics அல்லது submission status-ஐ மாற்றாது.')}</div>
          </div>
          <div class="flex-center" style="gap:0.5rem; flex-wrap:wrap;">
            <select class="form-control" style="min-width:220px;" onchange="FaqCenterModule.setChecklistScope(this.value)">
              ${scopeOpts.map(o => `<option value="${esc(o.value)}" ${o.value === activeChecklistScope ? 'selected' : ''}>${esc(o.label)}</option>`).join('')}
            </select>
            <button type="button" class="btn btn-secondary btn-sm" onclick="FaqCenterModule.resetChecklist()">${t('Reset', 'மீட்டமை')}</button>
          </div>
        </div>
        <div class="flex-between text-xs mb-1">
          <strong>${doneCount} / ${CHECKLIST_TASKS.length} ${t('completed', 'முடிந்தது')}</strong>
          <span class="mono">${pct}%</span>
        </div>
        <div class="prompt-progress-track mb-2"><div class="prompt-progress-fill" style="width:${pct}%;"></div></div>
        <div class="faq-checklist-grid">
          ${CHECKLIST_TASKS.map(task => {
            const isDone = Boolean(checked[task.id]);
            return `
              <label class="faq-check-item ${isDone ? 'done' : ''}">
                <input type="checkbox" ${isDone ? 'checked' : ''} onchange="FaqCenterModule.toggleChecklist('${esc(task.id)}', this.checked)" />
                <span>${esc(t(task.en, task.ta))}</span>
              </label>
            `;
          }).join('')}
        </div>
      </div>
    `;
  }

  function renderRubricHtml() {
    const scopeOpts = buildScopeOptions();
    const selfState = getSelfEvalState(activeChecklistScope);
    const readyCount = RUBRIC_CRITERIA.filter(c => Boolean(selfState[c.id])).length;

    return `
      <div class="surface-card faq-panel">
        <div class="flex-between" style="flex-wrap:wrap; gap:0.75rem; margin-bottom:0.85rem;">
          <div>
            <h3 style="margin:0; font-size:1.1rem;">${t('Game Evaluation Guide (50 Marks)', 'Game Evaluation Guide (50 மதிப்பெண்கள்)')}</h3>
            <div class="text-xs text-muted mt-1">${t('Reference guide only — self-evaluation does not modify official evaluator scores.', 'வழிகாட்டலுக்காக மட்டுமே — இது official evaluator மதிப்பெண்களை மாற்றாது.')}</div>
          </div>
          <span class="badge badge-purple mono">${t('Total: 50 Marks', 'மொத்தம்: 50 மதிப்பெண்கள்')}</span>
        </div>
        <div class="faq-rubric-list">
          ${RUBRIC_CRITERIA.map((c, idx) => `
            <div class="faq-rubric-card">
              <div class="flex-between" style="gap:0.5rem; flex-wrap:wrap;">
                <strong>${idx + 1}. ${esc(t(c.titleEn, c.titleTa))}</strong>
                <span class="badge badge-blue mono">${c.marks} ${t('marks', 'மதிப்பெண்')}</span>
              </div>
              <p class="text-xs mt-1" style="margin-bottom:0.35rem;">${esc(t(c.descEn, c.descTa))}</p>
              <div class="text-xs text-muted"><strong>${t('How to test:', 'Test செய்வது எப்படி:')}</strong> ${esc(c.testEn)}</div>
            </div>
          `).join('')}
        </div>

        <div class="mt-2" style="padding-top:1rem; border-top:1px solid var(--border-subtle);">
          <div class="flex-between mb-1" style="flex-wrap:wrap; gap:0.5rem;">
            <h4 class="text-sm" style="margin:0;">${t('Final Self-Evaluation Checklist', 'இறுதி Self-Evaluation Checklist')} (${readyCount}/${RUBRIC_CRITERIA.length})</h4>
            <select class="form-control" style="max-width:240px;" onchange="FaqCenterModule.setChecklistScope(this.value)">
              ${scopeOpts.map(o => `<option value="${esc(o.value)}" ${o.value === activeChecklistScope ? 'selected' : ''}>${esc(o.label)}</option>`).join('')}
            </select>
          </div>
          <div class="faq-checklist-grid">
            ${RUBRIC_CRITERIA.map(c => `
              <label class="faq-check-item ${selfState[c.id] ? 'done' : ''}">
                <input type="checkbox" ${selfState[c.id] ? 'checked' : ''} onchange="FaqCenterModule.toggleSelfEval('${esc(c.id)}', this.checked)" />
                <span>${esc(t(c.titleEn, c.titleTa))} (${c.marks} ${t('marks', 'மதிப்பெண்')})</span>
              </label>
            `).join('')}
          </div>
        </div>
      </div>
    `;
  }

  function renderHtml() {
    const filtered = getFilteredItems();
    const countByCat = {};
    for (const c of categories) countByCat[c.id] = 0;
    for (const it of items) countByCat[it.category] = (countByCat[it.category] || 0) + 1;

    const quickHtml = QUICK_HELP.map(q => `
      <button type="button" class="faq-quick-btn" onclick="FaqCenterModule.openFaq('${esc(q.faqId)}')">
        <i data-lucide="${esc(q.icon)}" width="15"></i>
        <span>${esc(t(q.labelEn, q.labelTa))}</span>
      </button>
    `).join('');

    const catCardsHtml = categories.map(c => `
      <button type="button" class="faq-cat-card ${activeCategory === c.id && !searchQuery.trim() ? 'active' : ''}" onclick="FaqCenterModule.selectCategory('${esc(c.id)}')">
        <div class="flex-between" style="width:100%;">
          <span class="faq-cat-icon"><i data-lucide="${esc(c.icon)}" width="16"></i></span>
          <span class="badge badge-slate mono">${countByCat[c.id] || 0}</span>
        </div>
        <div class="faq-cat-name">${esc(c.number)}. ${esc(t(c.nameEn, c.nameTa))}</div>
        <div class="faq-cat-desc">${esc(t(c.descEn, c.descTa))}</div>
      </button>
    `).join('');

    const activeCatObj = categories.find(c => c.id === activeCategory);

    return `
      <div class="faq-shell">
        <div class="surface-card faq-hero-card">
          <div class="flex-between" style="flex-wrap:wrap; gap:0.75rem;">
            <div>
              <div class="text-xs text-muted">${t('BEGINNER-FRIENDLY GUIDE · 15 CATEGORIES · 150 QUESTIONS', 'முதல் முறை மாணவர்களுக்கான வழிகாட்டி · 15 பிரிவுகள் · 150 கேள்விகள்')}</div>
              <h2 style="margin:0.25rem 0 0.2rem; font-size:1.45rem;">${t('FAQ & Help Center', 'FAQ & Help Center')}</h2>
              <p class="text-xs text-muted" style="margin:0;">${t('Complete step-by-step guidance from initial setup to final game submission — written for zero prior experience.', 'ஆரம்ப setup முதல் இறுதி game submission வரை எளிய விளக்கத்துடன் கூடிய முழு வழிகாட்டி.')}</p>
            </div>
            <div class="faq-lang-switch" role="group" aria-label="Language Switcher">
              <button type="button" class="btn btn-sm ${lang === 'en' ? 'btn-primary' : 'btn-secondary'}" onclick="FaqCenterModule.setLanguage('en')">English</button>
              <button type="button" class="btn btn-sm ${lang === 'ta' ? 'btn-primary' : 'btn-secondary'}" onclick="FaqCenterModule.setLanguage('ta')">தமிழ்</button>
            </div>
          </div>

          <div class="faq-search-wrap mt-2">
            <i data-lucide="search" width="16" class="faq-search-icon"></i>
            <input type="search" id="faqSearchInput" class="form-control faq-search-input" value="${esc(searchQuery)}" placeholder="What do you need help with?" oninput="FaqCenterModule.setSearch(this.value)" aria-label="Search FAQ and Help Center" />
            ${searchQuery ? `<button type="button" class="btn btn-secondary btn-sm" onclick="FaqCenterModule.setSearch('')">${t('Clear', 'அழி')}</button>` : ''}
          </div>

          <div class="faq-subnav mt-2">
            <button type="button" class="btn btn-sm ${activeSubView === 'faqs' ? 'btn-primary' : 'btn-secondary'}" onclick="FaqCenterModule.setSubView('faqs')">${t('All FAQs', 'அனைத்து FAQs')} (${items.length})</button>
            <button type="button" class="btn btn-sm ${activeSubView === 'checklist' ? 'btn-primary' : 'btn-secondary'}" onclick="FaqCenterModule.setSubView('checklist')">${t('My Development Checklist', 'என் Checklist')} (${CHECKLIST_TASKS.length})</button>
            <button type="button" class="btn btn-sm ${activeSubView === 'rubric' ? 'btn-primary' : 'btn-secondary'}" onclick="FaqCenterModule.setSubView('rubric')">${t('Evaluation Guide (50 Marks)', 'மதிப்பீட்டு வழிகாட்டி (50)')}</button>
          </div>
        </div>

        ${activeSubView === 'faqs' ? `
          <div class="surface-card faq-panel">
            <div class="text-xs text-muted mb-1">${t('QUICK HELP SHORTCUTS', 'விரைவு உதவி')}</div>
            <div class="faq-quick-grid">${quickHtml}</div>
          </div>

          <div class="surface-card faq-panel">
            <div class="flex-between mb-1" style="flex-wrap:wrap; gap:0.5rem;">
              <div class="text-xs text-muted">${t('15 HELP CATEGORIES', '15 உதவி பிரிவுகள்')}</div>
              <button type="button" class="btn btn-secondary btn-sm" onclick="FaqCenterModule.selectCategory('all')">${t('Show All Categories', 'அனைத்து பிரிவுகள்')} (${items.length})</button>
            </div>
            <div class="faq-cat-grid">${catCardsHtml}</div>
          </div>

          <div class="surface-card faq-panel">
            <div class="flex-between mb-2" style="flex-wrap:wrap; gap:0.6rem;">
              <div>
                <h3 style="margin:0; font-size:1.05rem;">
                  ${searchQuery.trim()
                    ? `${t('Search results', 'தேடல் முடிவுகள்')}: "${esc(searchQuery)}" (${filtered.length})`
                    : activeCatObj
                      ? `${esc(activeCatObj.number)}. ${esc(t(activeCatObj.nameEn, activeCatObj.nameTa))} (${filtered.length})`
                      : `${t('All Questions', 'அனைத்து கேள்விகள்')} (${filtered.length})`}
                </h3>
              </div>
              <div class="flex-center" style="gap:0.4rem;">
                <button type="button" class="btn btn-secondary btn-sm" onclick="FaqCenterModule.expandAll()">${t('Expand All', 'அனைத்தையும் விரி')}</button>
                <button type="button" class="btn btn-secondary btn-sm" onclick="FaqCenterModule.collapseAll()">${t('Collapse All', 'அனைத்தையும் மூடு')}</button>
              </div>
            </div>
            <div class="faq-accordion-list">
              ${filtered.length
                ? filtered.map((item, idx) => renderFaqItem(item, filtered, idx)).join('')
                : `<div class="alert-box alert-info">${t('No matching questions found. Try simpler keywords like "git connect", "push agala", "blank screen", or "submit".', 'பொருந்தும் கேள்விகள் இல்லை. "git connect", "push agala", "blank screen" அல்லது "submit" போன்ற எளிய வார்த்தைகளை முயற்சிக்கவும்.')}</div>`}
            </div>
          </div>
        ` : activeSubView === 'checklist' ? renderChecklistHtml() : renderRubricHtml()}
      </div>
    `;
  }

  function render() {
    loadData();
    const hosts = getHostContainers();
    if (!hosts.length) return;
    const html = renderHtml();
    for (const host of hosts) {
      host.innerHTML = html;
    }
    if (window.lucide) lucide.createIcons();
  }

  function restoreHashIfPresent() {
    const m = String(window.location.hash || '').match(/faq=(Q\d{3})/i);
    if (m) {
      const id = m[1].toUpperCase();
      if (items.some(x => x.id === id)) {
        activeSubView = 'faqs';
        activeCategory = 'all';
        expandedIds.add(id);
      }
    }
  }

  function init() {
    loadData();
    activeChecklistScope = getDefaultScope();
    restoreHashIfPresent();
    render();
  }

  function setLanguage(nextLang) {
    lang = nextLang === 'ta' ? 'ta' : 'en';
    try { localStorage.setItem(LANG_KEY, lang); } catch { /* ignore */ }
    render();
  }

  function setSubView(view) {
    activeSubView = view;
    render();
  }

  function selectCategory(catId) {
    activeSubView = 'faqs';
    activeCategory = catId;
    searchQuery = '';
    render();
  }

  function setSearch(val) {
    searchQuery = String(val || '');
    activeSubView = 'faqs';
    const cursorPos = document.activeElement?.id === 'faqSearchInput' ? document.activeElement.selectionStart : null;
    render();
    if (cursorPos !== null) {
      const inp = getHostContainers().map(h => h.querySelector('#faqSearchInput')).find(Boolean);
      if (inp) {
        inp.focus();
        try { inp.setSelectionRange(cursorPos, cursorPos); } catch { /* ignore */ }
      }
    }
  }

  function toggleItem(id) {
    if (expandedIds.has(id)) expandedIds.delete(id);
    else expandedIds.add(id);
    render();
  }

  function openFaq(id) {
    if (!id) return;
    loadData();
    const target = items.find(x => x.id === id);
    if (!target) return;
    activeSubView = 'faqs';
    activeCategory = 'all';
    searchQuery = '';
    expandedIds.add(id);
    try { window.history.replaceState(null, '', `#faq=${id}`); } catch { /* ignore */ }
    render();
    setTimeout(() => {
      const el = document.querySelector(`.page-section.active #faq-card-${id}`);
      el?.scrollIntoView?.({ behavior: 'smooth', block: 'center' });
    }, 40);
  }

  function expandAll() {
    getFilteredItems().forEach(it => expandedIds.add(it.id));
    render();
  }

  function collapseAll() {
    expandedIds.clear();
    render();
  }

  function setChecklistScope(scope) {
    activeChecklistScope = scope || getDefaultScope();
    render();
  }

  function toggleChecklist(taskId, isChecked) {
    const state = getChecklistState(activeChecklistScope);
    state[taskId] = Boolean(isChecked);
    saveChecklistState(activeChecklistScope, state);
    render();
  }

  function resetChecklist() {
    saveChecklistState(activeChecklistScope, {});
    render();
  }

  function toggleSelfEval(criterionId, isChecked) {
    const state = getSelfEvalState(activeChecklistScope);
    state[criterionId] = Boolean(isChecked);
    saveSelfEvalState(activeChecklistScope, state);
    render();
  }

  return {
    init,
    render,
    setLanguage,
    setSubView,
    selectCategory,
    setSearch,
    toggleItem,
    openFaq,
    expandAll,
    collapseAll,
    setChecklistScope,
    toggleChecklist,
    resetChecklist,
    toggleSelfEval,
    getCategories: () => [...categories],
    getItems: () => [...items],
    getChecklistTasks: () => [...CHECKLIST_TASKS],
    getRubricCriteria: () => [...RUBRIC_CRITERIA],
    searchItems: (q) => items.filter(it => matchesQuery(it, q))
  };
})();
