/* Tests for v1.1.0: standalone HTML report, manual answer edit,
 * exclude-from-synthesis, one-shot mode (0 respond rounds), comparison
 * table in the synthesis, per-answer stats, auto-retry (opt-in),
 * re-ask from history, and the configurable junk-filter threshold.
 *
 * What the user asked for (2026-12-01): implement every improvement
 * suggestion from the previous turn — all nine of them — and bump
 * the version to 1.1.0.
 * Run: node tests/test-v110.js  (from build/)
 */
const assert = require('assert');
const fs = require('fs');

let n = 0;
function check(cond, label) {
  n++;
  assert.ok(cond, label);
  console.log('ok', n, '-', label);
}

(async () => {
  /* ================= Part A: scenarios.js ================= */
  global.I18N = require('../../i18n.js');
  const A = require('../../adapters.js');
  global.AI_ADAPTERS = A.AI_ADAPTERS;
  global.ADAPTER_DEFAULTS = A.ADAPTER_DEFAULTS;
  global.getAdapter = A.getAdapter;
  global.getAdapterForHost = A.getAdapterForHost;
  global.applyAdapterOverrides = A.applyAdapterOverrides;
  const S = require('../../scenarios.js');
  for (const k of Object.keys(S)) global[k] = S[k];

  /* A1. One-shot: 0 respond rounds gives only the opening phase. */
  const scenario = S.getDefaultScenario('critique');
  const oneShot = S.buildPhaseList(scenario, 0, 'fa');
  check(oneShot.length === 1 && oneShot[0].kind === 'opening', 'A1 0 respond rounds builds only the opening phase');
  const withDefault = S.buildPhaseList(scenario, null, 'fa');
  check(withDefault.length === 1 + scenario.defaultRespondRounds, 'A1 null rounds fall back to the scenario default');
  const withTwo = S.buildPhaseList(scenario, 2, 'fa');
  check(withTwo.length === 3, 'A1 2 respond rounds builds 3 phases');

  /* A2. Estimate with 0 respond rounds: opening + synthesis only. */
  const est0 = S.estimateDebate({
    scenario, question: 'q', participantIds: ['chatgpt', 'gemini'],
    respondRounds: 0, synthesizer: 'chatgpt', lang: 'fa', chunkChars: 3000
  });
  // messages: 2 opening + synth (transcript 2*1*1500 = 3000 -> 1 chunk + 1).
  check(est0.messages === 2 + 2, 'A2 one-shot estimate is 4 messages, got ' + est0.messages);
  const est1 = S.estimateDebate({
    scenario, question: 'q', participantIds: ['chatgpt', 'gemini'],
    respondRounds: 1, synthesizer: 'chatgpt', lang: 'fa', chunkChars: 3000
  });
  check(est1.messages === 7, 'A2 one respond round is still 7 messages');

  /* A3. buildTranscript skips excluded models, keeps the rest. */
  const debate = {
    phases: [
      { id: 'opening', kind: 'opening', label: 'دور ۱' },
      { id: 'respond0', kind: 'respond', label: 'دور ۲' }
    ],
    answers: {
      0: {
        chatgpt: { text: 'جواب چت‌جی‌پی‌تی', status: 'done' },
        claude: { text: 'جواب کلاد', status: 'done' }
      },
      1: {
        chatgpt: { text: 'نقد چت‌جی‌پی‌تی', status: 'done' },
        claude: { text: 'نقد کلاد', status: 'done' }
      }
    },
    participantIds: ['chatgpt', 'claude'],
    participantNames: { chatgpt: 'ChatGPT', claude: 'Claude' }
  };
  const full = S.buildTranscript(debate);
  check(full.indexOf('جواب چت‌جی‌پی‌تی') >= 0 && full.indexOf('جواب کلاد') >= 0, 'A3 full transcript has both models');
  const trimmed = S.buildTranscript(debate, { excluded: { claude: true } });
  check(trimmed.indexOf('جواب چت‌جی‌پی‌تی') >= 0 && trimmed.indexOf('جواب کلاد') === -1, 'A3 excluded model is gone from the transcript');
  check(trimmed.indexOf('نقد کلاد') === -1 && trimmed.indexOf('نقد چت‌جی‌پی‌تی') >= 0, 'A3 exclusion applies to every round');

  /* A4. Comparison-table instruction exists in both languages. */
  check(S.comparisonInstructionFor('fa').indexOf('جدول مقایسه') >= 0, 'A4 fa comparison instruction asks for a table');
  check(S.comparisonInstructionFor('en').indexOf('comparison table') >= 0, 'A4 en comparison instruction asks for a table');
  check(S.COMPARISON_TABLE_INSTRUCTION.fa.indexOf('مدل | موضع | دلیل اصلی') >= 0, 'A4 fa instruction has the three columns');

  /* ================= Part B: background.js ================= */
  const store = {};
  const createdWindows = [];
  const createdTabs = [];
  let nextWindowId = 500;
  let nextTabId = 700;
  global.chrome = {
    storage: {
      local: {
        get: (keys) => {
          const out = {};
          for (const k of (Array.isArray(keys) ? keys : [keys])) out[k] = store[k];
          return Promise.resolve(out);
        },
        set: (obj) => { Object.assign(store, obj); return Promise.resolve(); },
        remove: (keys) => {
          for (const k of (Array.isArray(keys) ? keys : [keys])) delete store[k];
          return Promise.resolve();
        }
      },
      onChanged: { addListener: () => {} }
    },
    runtime: {
      onMessage: { addListener: () => {} },
      onConnect: { addListener: () => {} },
      onInstalled: { addListener: () => {} },
      sendMessage: () => Promise.resolve(),
      getURL: (p) => 'chrome-extension://test/' + p,
      lastError: undefined
    },
    alarms: { onAlarm: { addListener: () => {} }, create: () => {}, clear: () => {} },
    tabs: {
      query: async () => [],
      get: async (id) => ({ id, url: 'https://chatgpt.com/', status: 'complete' }),
      create: async (opts) => {
        const id = nextTabId++;
        createdTabs.push({ id, url: opts.url, active: opts.active });
        return { id, url: opts.url };
      },
      sendMessage: (tabId, msg, cb) => {
        const done = (resp) => { if (typeof cb === 'function') cb(resp); };
        if (msg && msg.type === 'council:ping') return done({ ok: true });
        if (msg && msg.type === 'council:readiness') {
          return done({ ok: true, loggedIn: true, inputFound: true, inputEnabled: true });
        }
        return done({ ok: true });
      },
      remove: async () => {}
    },
    windows: {
      create: async (opts) => {
        const windowId = nextWindowId++;
        createdWindows.push({ windowId, url: opts.url });
        return { id: windowId, tabs: [{ id: 600 + windowId }] };
      },
      remove: async () => {}
    },
    scripting: { executeScript: async () => {} },
    notifications: {
      create: () => Promise.resolve('n1'),
      onClicked: { addListener: () => {} },
      clear: () => {}
    }
  };
  global.importScripts = () => {};

  const B = require('../../background.js');

  /* B1. New settings defaults. */
  let res = await B.handlePanelMessage({ type: 'council:getSettings' });
  check(res.ok && res.settings.comparisonTable === true, 'B1 comparison table is on by default');
  check(res.settings.autoRetry === false, 'B1 auto-retry is off by default');
  check(res.settings.minAnswerChars === 30, 'B1 junk threshold defaults to 30 chars');

  /* B2. Preset validation accepts 0 rounds, rejects -1 and 4. */
  const base = { id: 'x', name: 'n', scenarioId: 'critique', participantIds: ['chatgpt', 'claude'], synthesizer: 'auto' };
  check(B.validatePreset(Object.assign({}, base, { roundsOverride: 0 })) === null, 'B2 preset with 0 rounds is valid (one-shot)');
  check(B.validatePreset(Object.assign({}, base, { roundsOverride: -1 })) === 'err.preset.rounds', 'B2 preset with -1 rounds is rejected');
  check(B.validatePreset(Object.assign({}, base, { roundsOverride: 4 })) === 'err.preset.rounds', 'B2 preset with 4 rounds is rejected');

  /* B3. Edit an answer by hand. */
  const st = B.newState({ question: 'q', scenarioId: 'critique', participantIds: ['chatgpt', 'claude'] });
  st.status = 'running';
  st.phases = [{ id: 'opening', kind: 'opening', label: 'دور ۱' }];
  st.currentPhase = 0;
  st.answers = { 0: { chatgpt: { text: 'جواب خراب', chars: 9, status: 'done', edited: false, durationMs: 12000 } } };
  B._setStateForTest(st);
  res = await B.handlePanelMessage({ type: 'council:editAnswer', phaseIndex: 0, aiId: 'chatgpt', text: 'جواب اصلاح‌شده توسط کاربر' });
  check(res.ok, 'B3 editing an answer succeeds');
  const after = B._getStateForTest().answers[0].chatgpt;
  check(after.text === 'جواب اصلاح‌شده توسط کاربر' && after.edited === true, 'B3 edited text and flag are stored');
  check(after.chars === 'جواب اصلاح‌شده توسط کاربر'.length, 'B3 edited chars are recomputed');
  res = await B.handlePanelMessage({ type: 'council:editAnswer', phaseIndex: 0, aiId: 'claude', text: 'x' });
  check(!res.ok && res.error === 'err.edit.invalid', 'B3 editing a missing answer is rejected');
  res = await B.handlePanelMessage({ type: 'council:editAnswer', phaseIndex: 5, aiId: 'chatgpt', text: 'x' });
  check(!res.ok && res.error === 'err.edit.invalid', 'B3 editing a missing phase is rejected');

  /* B3b. Editing an errored answer marks it done. */
  const st2 = B.newState({ question: 'q', scenarioId: 'critique', participantIds: ['chatgpt', 'claude'] });
  st2.status = 'running';
  st2.phases = [{ id: 'opening', kind: 'opening', label: 'دور ۱' }];
  st2.currentPhase = 0;
  st2.answers = { 0: { chatgpt: { text: '', chars: 0, status: 'error', error: 'خطا', errorKey: 'timeout', durationMs: 0 } } };
  st2.aiStatus = { chatgpt: 'error', claude: 'waiting' };
  B._setStateForTest(st2);
  res = await B.handlePanelMessage({ type: 'council:editAnswer', phaseIndex: 0, aiId: 'chatgpt', text: 'جواب دستی' });
  check(res.ok && B._getStateForTest().answers[0].chatgpt.status === 'done', 'B3b a hand-fixed error answer becomes done');
  check(B._getStateForTest().aiStatus.chatgpt === 'done', 'B3b the model status follows the edit');

  /* B4. Exclude / include from synthesis. */
  const st3 = B.newState({ question: 'q', scenarioId: 'critique', participantIds: ['chatgpt', 'claude'] });
  B._setStateForTest(st3);
  check(B._getStateForTest().excludedFromSynthesis !== undefined, 'B4 new state has the exclusion set');
  res = await B.handlePanelMessage({ type: 'council:excludeFromSynthesis', aiId: 'claude', excluded: true });
  check(res.ok && B._getStateForTest().excludedFromSynthesis.claude === true, 'B4 excluding a model is stored');
  res = await B.handlePanelMessage({ type: 'council:excludeFromSynthesis', aiId: 'claude', excluded: false });
  check(res.ok && !B._getStateForTest().excludedFromSynthesis.claude, 'B4 including it back clears the flag');
  res = await B.handlePanelMessage({ type: 'council:excludeFromSynthesis', aiId: 'nope', excluded: true });
  check(!res.ok, 'B4 excluding an unknown model is rejected');

  /* B5. Backup validation for the new settings keys. */
  res = await B.handlePanelMessage({
    type: 'council:importBackup',
    backup: { version: 1, data: { settings: { minAnswerChars: 10, autoRetry: true, comparisonTable: false } } }
  });
  check(res.ok && res.settings.minAnswerChars === 10 && res.settings.autoRetry === true && res.settings.comparisonTable === false,
    'B5 import accepts valid new settings');
  res = await B.handlePanelMessage({
    type: 'council:importBackup',
    backup: { version: 1, data: { settings: { minAnswerChars: 500 } } }
  });
  check(!res.ok && res.error === 'err.backup.invalid', 'B5 import with minAnswerChars 500 is rejected');
  res = await B.handlePanelMessage({
    type: 'council:importBackup',
    backup: { version: 1, data: { settings: { autoRetry: 'yes' } } }
  });
  check(!res.ok && res.error === 'err.backup.invalid', 'B5 import with a non-boolean autoRetry is rejected');

  /* B6. council:start keeps roundsOverride 0 (one-shot). */
  res = await B.handlePanelMessage({
    type: 'council:start',
    payload: {
      question: 'سوال یک‌دوره؟', scenarioId: 'critique',
      participantIds: ['chatgpt', 'claude'], synthesizer: 'auto',
      roundsOverride: 0, debateLang: 'fa', screen: { w: 1200, h: 800 }
    }
  });
  check(res.ok && res.state.roundsOverride === 0, 'B6 start keeps roundsOverride 0');

  /* ================= Part C: export.js ================= */
  const E = require('../../export.js');
  const fullDebate = {
    question: 'سوال؟',
    participantIds: ['chatgpt', 'claude'],
    participantNames: { chatgpt: 'ChatGPT', claude: 'Claude' },
    phases: [
      { id: 'opening', kind: 'opening', label: 'دور ۱ — جواب مستقل' },
      { id: 'respond0', kind: 'respond', respondIndex: 0, label: 'دور ۲ — پاسخ و نقد' }
    ],
    answers: {
      0: {
        chatgpt: { text: 'جواب اول', status: 'done', chars: 8, durationMs: 42000 },
        claude: { text: 'جواب دوم', status: 'done', chars: 8, durationMs: 31000, edited: true }
      },
      1: {
        chatgpt: { text: 'پنل خورشیدی ارزان‌تر است | درست | گزارش انرژی ۲۰۲۶', status: 'done', chars: 45, durationMs: 60000 },
        claude: { text: 'جواب دوم', status: 'done', chars: 8, durationMs: 20000 }
      }
    },
    synthesis: { by: 'chatgpt', mode: 'manual', text: 'جمع‌بندی نهایی', status: 'done' },
    excludedFromSynthesis: { claude: true },
    startedAt: Date.now()
  };
  const fc = S.getDefaultScenario('factcheck');

  /* C1. Standalone HTML report. */
  const html = E.buildHtmlReport(fullDebate, { scenario: fc, reportLang: 'fa' });
  check(html.indexOf('<!DOCTYPE html>') === 0, 'C1 HTML report starts with a doctype');
  check(html.indexOf('dir="rtl"') >= 0 && html.indexOf('<style>') >= 0, 'C1 HTML report is RTL with inline CSS');
  check(html.indexOf('جواب اول') >= 0 && html.indexOf('جمع‌بندی نهایی') >= 0, 'C1 HTML report has answers and synthesis');
  check(html.indexOf('ثانیه') >= 0 && html.indexOf('کاراکتر') >= 0, 'C1 HTML report shows answer stats');
  check(html.indexOf('از جمع‌بندی حذف شده: Claude') >= 0, 'C1 HTML report notes the excluded model');
  check(html.indexOf('پنل خورشیدی ارزان‌تر است | درست | گزارش انرژی ۲۰۲۶') >= 0, 'C1 HTML report has the claims table');
  check(html.indexOf('شورای هوش مصنوعی') >= 0, 'C1 HTML report has the footer');
  const htmlEn = E.buildHtmlReport(fullDebate, { scenario: fc, reportLang: 'en' });
  check(htmlEn.indexOf('dir="ltr"') >= 0 && htmlEn.indexOf('sec') >= 0, 'C1 HTML report works in English too');

  /* C2. Markdown + transcript carry the stats and the exclusion note. */
  const md = E.buildMarkdown(fullDebate, { scenario: fc, reportLang: 'fa' });
  check(md.indexOf('ثانیه') >= 0 && md.indexOf('کاراکتر') >= 0, 'C2 markdown shows answer stats');
  check(md.indexOf('از جمع‌بندی حذف شده: Claude') >= 0, 'C2 markdown notes the excluded model');
  const txt = E.buildTranscriptText(fullDebate, { scenario: fc, reportLang: 'fa' });
  check(txt.indexOf('ثانیه') >= 0, 'C2 transcript shows answer stats');
  check(txt.indexOf('از جمع‌بندی حذف شده: Claude') >= 0, 'C2 transcript notes the excluded model');

  /* ================= Part D: content.js junk threshold ================= */
  global.chrome = {
    storage: {
      local: { get: (keys, cb) => { if (typeof cb === 'function') cb({}); } },
      onChanged: { addListener: () => {} }
    },
    runtime: {
      onMessage: { addListener: () => {} },
      sendMessage: () => {}
    }
  };
  global.document = {
    querySelector: () => null,
    querySelectorAll: () => [],
    body: { innerText: '' },
    execCommand: () => false
  };
  global.window = { location: { hostname: 'chat.qwen.ai' }, getSelection: () => ({ selectAllChildren: () => {} }) };
  global.Event = class { constructor(type, opts) { this.type = type; this.bubbles = !!(opts && opts.bubbles); } };
  global.InputEvent = class extends global.Event { constructor(type, opts) { super(type, opts); this.inputType = opts && opts.inputType; this.data = opts && opts.data; } };
  global.KeyboardEvent = class extends global.Event { constructor(type, opts) { super(type, opts); this.key = opts && opts.key; this.code = opts && opts.code; } };
  const C = require('../../content.js');

  /* D1. Default 30 still rejects short text. */
  check(C.isJunkAnswerText('الان شب است.') === true, 'D1 short text is junk at the default 30');
  /* D2. A lower threshold keeps genuinely short answers. */
  check(C.isJunkAnswerText('الان شب است.', 10) === false, 'D2 the same text is kept at threshold 10');
  check(C.isJunkAnswerText('بله، حتماً', 5) === false, 'D2 a two-word short answer is kept at threshold 5');
  /* D3. Other junk rules still apply at any threshold. */
  check(C.isJunkAnswerText('Auto', 0) === true, 'D3 a lone label is junk even at threshold 0');
  check(C.isJunkAnswerText('22:45', 0) === true, 'D3 a bare time is junk even at threshold 0');
  check(C.isJunkAnswerText('این یک جواب واقعی و طولانی است که بیش از سی کاراکتر دارد.', 30) === false,
    'D3 a real long answer is kept at threshold 30');

  /* ================= Part E: panel HTML + version ================= */
  const panelHtml = fs.readFileSync('../sidepanel.html', 'utf8');
  for (const id of ['downloadHtmlBtn', 'outComparisonTable', 'outAutoRetry', 'outMinAnswerChars']) {
    check(panelHtml.indexOf('id="' + id + '"') >= 0, 'E1 sidepanel.html has #' + id);
  }
  check(panelHtml.indexOf('id="roundsInput" type="number" min="0"') >= 0, 'E1 rounds input allows 0 (one-shot)');

  /* E2. Version 1.1.0 everywhere + new i18n keys. */
  const manifest = JSON.parse(fs.readFileSync('../manifest.json', 'utf8'));
  check(manifest.version === '1.1.0', 'E2 manifest version is 1.1.0');
  check(I18N.t('fa', 'app.version') === '۱٫۱٫۰' && I18N.t('en', 'app.version') === '1.1.0', 'E2 app.version strings are 1.1.0');
  for (const key of ['main.downloadHtml', 'main.editAnswer', 'main.saveEdit', 'main.excludeFromSynthesis',
    'main.includeInSynthesis', 'history.reask', 'output.comparisonTable', 'output.autoRetry',
    'output.minAnswerChars', 'report.answerStats', 'report.excludedFromSynthesis',
    'log.answerEdited', 'log.autoRetry', 'log.excluded', 'err.edit.invalid']) {
    check(I18N.t('fa', key) !== key, 'E2 fa key exists: ' + key);
    check(I18N.t('en', key) !== key, 'E2 en key exists: ' + key);
  }

  console.log('\nAll ' + n + ' checks passed.');
})().catch((e) => {
  console.error('FAILED after ' + n + ' checks:', e && e.message);
  process.exit(1);
});
