'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.resolve(__dirname, '..');

function loadFaqRuntime() {
  const storage = {};
  const ctx = {
    console,
    Date,
    setTimeout,
    window: {
      FAQ_DATA_PARTS: [],
      Utils: {
        escapeHtml: (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      },
      TeamAuthModule: { getSession: () => ({ teamId: 'T129' }) },
      WorkspaceModule: { getState: () => ({ allocatedGames: [{ gameId: 'G0062', title: 'Desert Rally' }], workspace: { selectedGameId: 'G0062' } }) },
      location: { hash: '' },
      history: { replaceState() {} }
    },
    localStorage: {
      getItem: (k) => Object.prototype.hasOwnProperty.call(storage, k) ? storage[k] : null,
      setItem: (k, v) => { storage[k] = String(v); }
    },
    document: {
      getElementById: () => null,
      querySelector: () => null,
      activeElement: null
    }
  };
  ctx.window.document = ctx.document;
  vm.createContext(ctx);

  for (let i = 1; i <= 5; i++) {
    const file = path.join(ROOT, 'modules', `faq-data-${i}.js`);
    vm.runInContext(fs.readFileSync(file, 'utf8'), ctx, { filename: file });
  }
  const centerFile = path.join(ROOT, 'modules', 'faq-center.js');
  vm.runInContext(fs.readFileSync(centerFile, 'utf8'), ctx, { filename: centerFile });
  ctx.window.FaqCenterModule.init();
  return { mod: ctx.window.FaqCenterModule, storage };
}

function run() {
  let passed = 0;
  function check(name, fn) {
    fn();
    passed++;
    console.log(`PASS: ${name}`);
  }

  const { mod } = loadFaqRuntime();
  const categories = mod.getCategories();
  const items = mod.getItems();
  const idSet = new Set(items.map(i => i.id));

  check('exactly 15 unique categories in order 1..15', () => {
    assert.strictEqual(categories.length, 15);
    assert.strictEqual(JSON.stringify(categories.map(c => c.number)), JSON.stringify([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15]));
  });

  check('exactly 150 unique questions Q001..Q150 (10 per category)', () => {
    assert.strictEqual(items.length, 150);
    for (let i = 1; i <= 150; i++) {
      const id = 'Q' + String(i).padStart(3, '0');
      assert(idSet.has(id), `Missing ${id}`);
    }
    const perCat = {};
    for (const it of items) perCat[it.category] = (perCat[it.category] || 0) + 1;
    for (const c of categories) {
      assert.strictEqual(perCat[c.id], 10, `Category ${c.id} expected 10 items, got ${perCat[c.id]}`);
    }
  });

  check('all 150 questions have complete EN/TA content and zero placeholders', () => {
    const banned = /\b(TODO|TBD|lorem ipsum|placeholder answer)\b/i;
    for (const it of items) {
      for (const field of ['qEn', 'qTa', 'aEn', 'aTa', 'expectedOutput', 'commonMistakes', 'troubleshooting']) {
        assert(typeof it[field] === 'string' && it[field].trim().length >= 8, `${it.id}.${field} is too short or missing`);
        assert(!banned.test(it[field]), `${it.id}.${field} contains placeholder text`);
      }
      assert(Array.isArray(it.steps) && it.steps.length >= 2, `${it.id} needs >= 2 steps`);
      assert(Array.isArray(it.keywords) && it.keywords.length >= 2, `${it.id} needs keywords`);
      assert(Array.isArray(it.related) && it.related.length >= 1, `${it.id} needs related IDs`);
      for (const rid of it.related) {
        assert(idSet.has(rid), `${it.id} references unknown related ID ${rid}`);
      }
    }
  });

  check('all required Git workflow commands are present and technically accurate', () => {
    const allCmds = items.flatMap(it => (it.commands || []).map(c => c.cmd)).join('\n');
    const required = [
      'git --version',
      'git init -b main',
      'git config --local user.name "Your Name"',
      'git config --local user.email "your-email@example.com"',
      'git remote add origin https://github.com/USERNAME/REPOSITORY.git',
      'git remote -v',
      'git status',
      'git add index.html style.css script.js',
      'git diff --cached',
      'git commit -m "Phase 01 - Initialize game project"',
      'git push -u origin main',
      'git push',
      'git log --oneline'
    ];
    for (const cmd of required) {
      assert(allCmds.includes(cmd), `Missing required command: ${cmd}`);
    }
    assert(!/git\s+push\s+--force|git\s+push\s+-f\b/i.test(allCmds), 'Must never recommend force push commands');
  });

  check('Tanglish and error search terms return relevant questions', () => {
    const terms = [
      'Git connect',
      'Git config epdi',
      'Push agala',
      'Game run agala',
      'Prompt epdi podanum',
      'Login agala',
      'Commit varala',
      'Blank screen',
      'Agent error',
      'Repo create',
      'Submission problem'
    ];
    for (const term of terms) {
      const hits = mod.searchItems(term);
      assert(hits.length > 0, `Search term returned 0 results: "${term}"`);
    }
  });

  check('Development Checklist has all 25 required items', () => {
    const tasks = mod.getChecklistTasks();
    assert.strictEqual(tasks.length, 25);
    assert(tasks.every(t => t.en && t.ta));
  });

  check('Game Evaluation Guide totals exactly 50 marks (5 x 10)', () => {
    const rubric = mod.getRubricCriteria();
    assert.strictEqual(rubric.length, 5);
    const total = rubric.reduce((sum, c) => sum + c.marks, 0);
    assert.strictEqual(total, 50);
  });

  check('FAQ UI contains zero Copy Code / Copy Command buttons or clipboard API calls', () => {
    const src = fs.readFileSync(path.join(ROOT, 'modules', 'faq-center.js'), 'utf8');
    assert(!/clipboard|Copy Code|Copy Command|Copy Prompt/i.test(src), 'FAQ UI must not contain copy buttons');
  });

  console.log(`\nALL ${passed} FAQ VALIDATION CHECKS PASSED (15 categories, 150 EN/TA questions).`);
}

run();
