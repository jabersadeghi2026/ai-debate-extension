/* Tests for v0.2.8: debate history, completion notification, transcript
 * copy / JSON export, health check for all models, resume, and the
 * automatic selector fix.
 *
 * What the user asked for (2026-12-01): implement every suggestion from
 * the previous turn — history, notification, test-all, resume, copy/JSON
 * — plus, in the model settings, an "auto-fix" button for models whose
 * test failed, which searches for the needed selectors by trial and
 * error and fixes the settings itself when it finds them.
 * Run: node tests/test-v028.js  (from build/)
 */
const assert = require('assert');
const fs = require('fs');

let n = 0;
function check(cond, label) {
  n++;
  assert.ok(cond, label);
  console.log('ok', n, '-', label);
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  /* ================= Part A: background.js ================= */
  global.I18N = require('../../i18n.js');
  const A = require('../../adapters.js');
  global.AI_ADAPTERS = A.AI_ADAPTERS;
  global.ADAPTER_DEFAULTS = A.ADAPTER_DEFAULTS;
  global.getAdapter = A.getAdapter;
  global.getAdapterForHost = A.getAdapterForHost;
  global.applyAdapterOverrides = A.applyAdapterOverrides;
  const S = require('../../scenarios.js');
  for (const k of Object.keys(S)) global[k] = S[k];

  const store = {};
  const createdWindows = [];
  const createdTabs = [];
  const notifCalls = [];
  let nextWindowId = 500;
  let nextTabId = 700;
  let discoveryMode = 'ok'; // 'ok' | 'loggedOut' | 'empty'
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
      get: async (id) => {
        const t = createdTabs.find((x) => x.id === id);
        if (t) return { id, url: t.url, status: 'complete' };
        const w = createdWindows.find((x) => 600 + x.windowId === id);
        if (w) return { id, url: w.url, status: 'complete' };
        return { id, url: 'https://chatgpt.com/', status: 'complete' };
      },
      create: async (opts) => {
        const id = nextTabId++;
        createdTabs.push({ id, url: opts.url, active: opts.active });
        return { id, url: opts.url };
      },
      sendMessage: (tabId, msg, cb) => {
        const done = (resp) => { if (typeof cb === 'function') cb(resp); };
        if (!msg || typeof msg.type !== 'string') return done({ ok: true });
        if (msg.type === 'council:ping') return done({ ok: true });
        if (msg.type === 'council:readiness') {
          return done({ ok: true, loggedIn: true, inputFound: true, inputEnabled: true });
        }
        if (msg.type === 'council:send') return done({ ok: true, text: '' });
        if (msg.type === 'council:discoverSelectors') {
          if (discoveryMode === 'loggedOut') {
            return done({ ok: true, adapterId: 'chatgpt', loggedIn: false, fields: {}, tried: {} });
          }
          if (discoveryMode === 'empty') {
            return done({
              ok: true, adapterId: 'chatgpt', loggedIn: true,
              fields: {
                input: { found: false, reason: 'no-input' },
                sendButton: { found: false, reason: 'no-send-button' },
                stopButton: { found: false, reason: 'not-generating' },
                answerItem: { found: false, reason: 'no-messages' },
                answerContainer: { found: false, reason: 'no-container' },
                loginOut: { found: false, reason: 'not-needed' },
                loginText: { found: false, reason: 'not-needed' }
              },
              tried: { input: 0, sendButton: 0, answerItem: 0 }
            });
          }
          return done({
            ok: true, adapterId: 'chatgpt', loggedIn: true,
            fields: {
              input: { selector: 'textarea#composer', confidence: 'high' },
              sendButton: { selector: 'button[data-testid="send"]', confidence: 'high' },
              stopButton: { found: false, reason: 'not-generating' },
              answerItem: { selector: 'div.answer', confidence: 'medium' },
              answerContainer: { selector: 'main', confidence: 'medium' },
              loginOut: { found: false, reason: 'not-needed' },
              loginText: { found: false, reason: 'not-needed' }
            },
            tried: { input: 2, sendButton: 3, answerItem: 5 }
          });
        }
        if (msg.type === 'council:testSelectors') {
          return done({
            ok: true,
            fields: {
              input: { matched: 'textarea#composer', count: 1 },
              sendButton: { matched: 'button[data-testid="send"]', count: 1 },
              stopButton: { matched: null, count: 0 },
              answerItem: { matched: 'div.answer', count: 2 },
              answerContainer: { matched: 'main', count: 1 },
              loginOut: { matched: null, count: 0 }
            }
          });
        }
        return done({ ok: true });
      },
      remove: async () => {}
    },
    windows: {
      create: async (opts) => {
        const windowId = nextWindowId++;
        createdWindows.push({
          windowId, url: opts.url, type: opts.type,
          left: opts.left, top: opts.top, width: opts.width, height: opts.height, focused: opts.focused
        });
        return { id: windowId, tabs: [{ id: 600 + windowId }] };
      },
      remove: async (id) => {
        const i = createdWindows.findIndex((w) => w.windowId === id);
        if (i < 0) throw new Error('No window with id: ' + id);
        createdWindows.splice(i, 1);
      }
    },
    scripting: { executeScript: async () => {} },
    notifications: {
      create: (id, opts) => { notifCalls.push({ id, opts }); return Promise.resolve('n1'); },
      onClicked: { addListener: () => {} },
      clear: () => {}
    }
  };
  global.importScripts = () => {};

  const B = require('../../background.js');

  /* A1. Every new state has a stable debate id. */
  const s0 = B.newState({ question: 'q', scenarioId: 'critique', participantIds: ['chatgpt', 'claude'] });
  check(typeof s0.id === 'string' && s0.id.indexOf('d-') === 0, 'A1 newState has a debate id');

  /* A2. History trimming drops volatile fields and caps the log. */
  const fat = B.newState({ question: 'q', scenarioId: 'critique', participantIds: ['chatgpt'] });
  fat.tabs = { chatgpt: 1 };
  fat.windows = { chatgpt: 2 };
  fat.pendingJobs = [{ jobId: 'j1' }];
  fat.resetForNewTopic = true;
  fat.log = Array.from({ length: 150 }, (_, i) => ({ time: 't' + i, message: 'm' + i }));
  const trimmed = B.trimDebateForHistory(fat);
  check(!trimmed.tabs && !trimmed.windows && !trimmed.pendingJobs && !trimmed.resetForNewTopic,
    'A2 trim drops tabs/windows/pendingJobs/resetForNewTopic');
  check(trimmed.log.length === 100 && trimmed.log[0].message === 'm50', 'A2 trim keeps the last 100 log lines');
  check(trimmed.question === 'q', 'A2 trim keeps the debate itself');

  /* A3. History: save, cap at 10, dedupe by id, get, delete one, clear. */
  for (let i = 0; i < 12; i++) {
    const d = B.newState({ question: 'q' + i, scenarioId: 'critique', participantIds: ['chatgpt'] });
    d.status = 'done';
    await B.saveToHistory(d);
  }
  let res = await B.handlePanelMessage({ type: 'council:getHistory' });
  check(res.ok && res.history.length === 10, 'A3 history capped at 10 entries');
  check(res.history[0].debate.question === 'q11', 'A3 history is newest first');
  const firstId = res.history[0].id;
  const dup = Object.assign({}, res.history[0].debate, { question: 'q11-again' });
  await B.saveToHistory(dup);
  res = await B.handlePanelMessage({ type: 'council:getHistory' });
  check(res.history.length === 10 && res.history[0].debate.question === 'q11-again',
    'A3 re-saving the same debate id replaces it instead of doubling');
  res = await B.handlePanelMessage({ type: 'council:deleteHistory', id: firstId });
  check(res.ok && res.history.length === 9, 'A3 deleteHistory removes one entry');
  res = await B.handlePanelMessage({ type: 'council:deleteHistory' });
  check(res.ok && res.history.length === 0, 'A3 deleteHistory without id clears all');

  /* A4. Resume refusals. */
  const doneState = B.newState({ question: 'q', scenarioId: 'critique', participantIds: ['chatgpt', 'claude'] });
  doneState.status = 'done';
  doneState.phases = [{ label: 'x' }];
  B._setStateForTest(doneState);
  res = await B.handlePanelMessage({ type: 'council:resume' });
  check(res && res.ok === false && res.error === 'err.alreadyDone', 'A4 resume refused for a finished debate');
  const idleState = B.newState({ question: 'q', scenarioId: 'critique', participantIds: ['chatgpt', 'claude'] });
  idleState.status = 'idle';
  idleState.phases = [{ label: 'x' }];
  B._setStateForTest(idleState);
  res = await B.handlePanelMessage({ type: 'council:resume' });
  check(res && res.ok === false && res.error === 'err.notResumable', 'A4 resume refused for an idle debate');
  const runningState = B.newState({ question: 'q', scenarioId: 'critique', participantIds: ['chatgpt', 'claude'] });
  runningState.status = 'running';
  runningState.phases = [{ label: 'x' }];
  B._setStateForTest(runningState);
  B._setDebateRunningForTest(true);
  res = await B.handlePanelMessage({ type: 'council:resume' });
  check(res && res.ok === false && res.error === 'err.alreadyRunning', 'A4 resume refused while a run is in progress');
  B._setDebateRunningForTest(false);
  const noPhaseState = B.newState({ question: 'q', scenarioId: 'critique', participantIds: ['chatgpt', 'claude'] });
  noPhaseState.status = 'running';
  B._setStateForTest(noPhaseState);
  res = await B.handlePanelMessage({ type: 'council:resume' });
  check(res && res.ok === false && res.error === 'err.noDebate', 'A4 resume refused with no phases to continue');

  /* A5. A successful resume runs to the end, saves history, notifies. */
  const sc = S.cloneScenarios().find((x) => x.id === 'critique');
  const st = B.newState({
    question: 'بهینه‌سازی کوره یا پنل خورشیدی؟', scenarioId: 'critique',
    participantIds: ['chatgpt', 'claude'], synthesizer: 'auto',
    roundsOverride: null, debateLang: 'fa', screen: null
  });
  st.phases = S.buildPhaseList(sc, null, 'fa');
  st.status = 'running';
  st.startedAt = Date.now() - 60000;
  st.currentPhase = 0;
  st.answers = {};
  st.tabs = {};
  B._setStateForTest(st);
  res = await B.handlePanelMessage({ type: 'council:resume' });
  check(res && res.ok === true, 'A5 resume accepted for an interrupted debate');
  let done = false;
  for (let i = 0; i < 100; i++) {
    await sleep(100);
    if (B._getStateForTest().status === 'done') { done = true; break; }
  }
  check(done, 'A5 resumed debate runs to done');
  check(B._getStateForTest().finishedAt != null, 'A5 resumed debate records finishedAt');
  res = await B.handlePanelMessage({ type: 'council:getHistory' });
  check(res.history.length === 1 && res.history[0].debate.question.indexOf('کوره') !== -1,
    'A5 finished debate is in the history');
  check(notifCalls.length === 1 && notifCalls[0].id === 'council-done',
    'A5 completion notification is created');
  check(notifCalls[0].opts.message.indexOf('کوره') !== -1, 'A5 notification names the question');
  check(B._getDebateRunningForTest() === false, 'A5 debateRunning flag is cleared at the end');

  /* A6. Health check: all ten models, each probed, background tabs left open. */
  const tabsBefore = createdTabs.length;
  res = await B.handlePanelMessage({ type: 'council:testAllAdapters' });
  check(res && res.ok === true, 'A6 testAll succeeds');
  check(res.results && Object.keys(res.results).length === 11, 'A6 testAll covers all 11 models');
  check(Object.values(res.results).every((r) => r.ok === true), 'A6 every model reports ready');
  check(createdTabs.length - tabsBefore === 11, 'A6 a background tab is opened per model');

  /* A7. Auto-fix: discovery applies selectors, verifies, saves overrides. */
  discoveryMode = 'ok';
  res = await B.handlePanelMessage({ type: 'council:autoFixAdapter', aiId: 'chatgpt' });
  check(res && res.ok === true, 'A7 auto-fix succeeds');
  check(res.verified === true, 'A7 auto-fix is verified by a fresh selector test');
  check(res.applied && res.applied.input && res.applied.input.selector === 'textarea#composer',
    'A7 auto-fix applies the discovered input selector');
  check(res.applied.sendButton && res.applied.sendButton.selector === 'button[data-testid="send"]',
    'A7 auto-fix applies the discovered send selector');
  check(res.applied.answerItem && res.applied.answerContainer,
    'A7 auto-fix applies the discovered answer selectors');
  check(!res.applied.stopButton, 'A7 auto-fix never guesses the stop button');
  const ov = store.adapterOverrides || {};
  check(ov.chatgpt && ov.chatgpt.input && ov.chatgpt.input[0] === 'textarea#composer',
    'A7 discovered selector is stored first in the overrides');

  /* A8. Auto-fix refuses when logged out, and when nothing is found. */
  discoveryMode = 'loggedOut';
  res = await B.handlePanelMessage({ type: 'council:autoFixAdapter', aiId: 'chatgpt' });
  check(res && res.ok === false && res.error === 'err.notLoggedIn', 'A8 auto-fix refuses while logged out');
  discoveryMode = 'empty';
  res = await B.handlePanelMessage({ type: 'council:autoFixAdapter', aiId: 'chatgpt' });
  check(res && res.ok === false && res.error === 'err.autofixNothingFound', 'A8 auto-fix reports when nothing is found');
  discoveryMode = 'ok';

  /* A9. Static: manifest version + the notifications permission. */
  const manifest = JSON.parse(fs.readFileSync('../manifest.json', 'utf8'));
  check(manifest.version === '1.1.0', 'A9 manifest version is 1.1.0');
  check(Array.isArray(manifest.permissions) && manifest.permissions.indexOf('notifications') !== -1,
    'A9 manifest requests the notifications permission');

  /* ================= Part B: content.js discovery ================= */
  function fakeEl(tag, attrs) {
    const a = attrs || {};
    return {
      tagName: tag,
      id: a.id || '',
      className: a.className || '',
      innerText: a.innerText || '',
      textContent: a.textContent || a.innerText || '',
      offsetParent: {},
      offsetWidth: a.width || 600,
      offsetHeight: a.height || 60,
      disabled: false,
      type: a.type || '',
      form: a.form || null,
      parentElement: a.parentElement || null,
      getAttribute: (name) => (a.attrs && a.attrs[name] !== undefined ? a.attrs[name] : null),
      getBoundingClientRect: () => ({ top: a.top != null ? a.top : 700, width: a.width || 600, height: a.height || 60 }),
      closest: (sel) => (sel === 'form' ? (a.form || null) : null)
    };
  }
  const LONG_ANSWER = 'این یک جواب طولانی است که بیش از صد و بیست نویسه دارد و برای تست کشف نشانه‌ها استفاده می‌شود تا مطمئن شویم فیلتر متن‌های کوتاه آن را رد نمی‌کند.';
  const formEl = { querySelectorAll: () => [sendBtn] };
  const textareaEl = fakeEl('TEXTAREA', {
    id: 'composer-input', className: 'composer',
    top: 700, width: 600, height: 60,
    attrs: { placeholder: 'Message ChatGPT' },
    form: formEl, parentElement: formEl
  });
  const sendBtn = fakeEl('BUTTON', {
    attrs: { 'aria-label': 'Send message' },
    innerText: 'Send', top: 710, width: 40, height: 40
  });
  const answerEl = fakeEl('DIV', {
    className: 'answer prose', innerText: LONG_ANSWER, top: 200, width: 700, height: 200,
    attrs: { 'data-message-author-role': 'assistant' }
  });
  const mainEl = { querySelectorAll: () => [] };
  let selectorMap = {
    'div[contenteditable="true"], textarea, input[type="text"], input:not([type])': [textareaEl],
    'textarea#composer-input': [textareaEl],
    '#composer-input': [textareaEl],
    'div.answer': [answerEl],
    '[data-message-author-role="assistant"], [data-role="assistant"], article': [answerEl]
  };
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
    querySelector: (sel) => {
      if (sel === 'main') return mainEl;
      return (selectorMap[sel] && selectorMap[sel][0]) || null;
    },
    querySelectorAll: (sel) => selectorMap[sel] || [],
    body: { innerText: '' },
    execCommand: () => false
  };
  global.window = { location: { hostname: 'chatgpt.com' }, innerHeight: 900, getSelection: () => ({ selectAllChildren: () => {} }) };
  global.Event = class { constructor(type, opts) { this.type = type; this.bubbles = !!(opts && opts.bubbles); } };
  global.InputEvent = class extends global.Event { constructor(type, opts) { super(type, opts); this.inputType = opts && opts.inputType; } };

  const C = require('../../content.js');
  const testAdapter = {
    id: 'chatgpt',
    input: ['textarea#composer-input'],
    sendButton: ['button[data-testid="send"]'],
    stopButton: [],
    answerItem: ['div.answer'],
    answerContainer: ['main'],
    loginOut: [],
    loginText: [],
    errorTexts: []
  };
  C._setAdapterForTest(testAdapter);

  /* B1. Input discovery finds the bottom composer by its id. */
  let d = C.discoverInput();
  check(d.selector === '#composer-input' && d.confidence === 'high', 'B1 discoverInput finds the composer with high confidence');

  /* B2. Send-button discovery finds the aria-labelled button in the form. */
  d = C.discoverSendButton(textareaEl);
  check(d.selector === 'button[aria-label="Send message"]' && d.confidence === 'high',
    'B2 discoverSendButton finds the send button');

  /* B3. Answer discovery finds the assistant message by its role. */
  d = C.discoverAnswer();
  check(d.selector === 'div.answer' && d.confidence === 'high', 'B3 discoverAnswer finds the assistant message');

  /* B4. Full discovery: logged in, input/send/answer found, stop honestly missing. */
  const full = C.discoverSelectors();
  check(full.ok === true && full.loggedIn === true, 'B4 discoverSelectors reports logged in');
  check(full.fields.input.selector === '#composer-input', 'B4 discovery reports the input selector');
  check(full.fields.sendButton.selector === 'button[aria-label="Send message"]', 'B4 discovery reports the send selector');
  check(full.fields.answerItem.selector === 'div.answer', 'B4 discovery reports the answer selector');
  check(full.fields.answerContainer.selector === 'main', 'B4 discovery reports the answer container');
  check(full.fields.stopButton.found === false && full.fields.stopButton.reason === 'not-generating',
    'B4 discovery honestly reports the stop button as not discoverable while idle');

  /* B5. Empty page: input discovery reports nothing to find. */
  selectorMap = {
    'div[contenteditable="true"], textarea, input[type="text"], input:not([type])': [],
    '[data-message-author-role="assistant"], [data-role="assistant"], article': []
  };
  d = C.discoverInput();
  check(d.found === false && d.reason === 'no-input', 'B5 discoverInput on an empty page reports no-input');

  /* ================= Part C: export.js ================= */
  const E = require('../../export.js');
  const debate = {
    question: 'بهینه‌سازی کوره یا پنل خورشیدی؟',
    startedAt: Date.now(),
    scenarioId: 'critique',
    scenarioName: 'نقد',
    participantIds: ['chatgpt', 'claude'],
    participantNames: { chatgpt: 'ChatGPT', claude: 'Claude' },
    phases: [{ label: 'دور اول' }],
    answers: { 0: { chatgpt: { text: 'جواب اول از ChatGPT' }, claude: { text: 'جواب اول از Claude' } } },
    synthesis: { by: 'chatgpt', mode: 'manual', text: 'جمع‌بندی نهایی' },
    tabs: { chatgpt: 1 },
    windows: { chatgpt: 2 },
    pendingJobs: [{ jobId: 'j1' }]
  };
  const scRec = S.cloneScenarios().find((x) => x.id === 'critique');
  const text = E.buildTranscriptText(debate, { scenario: scRec, reportLang: 'fa' });
  check(text.indexOf('بهینه‌سازی کوره') !== -1, 'C1 transcript contains the question');
  check(text.indexOf('جواب اول از ChatGPT') !== -1 && text.indexOf('جواب اول از Claude') !== -1,
    'C1 transcript contains both answers');
  check(text.indexOf('جمع‌بندی نهایی') !== -1, 'C1 transcript contains the synthesis');
  const trimmedJson = E.trimDebateForDownload(debate);
  check(!trimmedJson.tabs && !trimmedJson.windows && !trimmedJson.pendingJobs,
    'C2 JSON trim drops tabs/windows/pendingJobs');
  check(trimmedJson.question === debate.question && trimmedJson.answers[0].chatgpt.text === 'جواب اول از ChatGPT',
    'C2 JSON trim keeps the debate content');

  /* ================= Part D: static wiring ================= */
  const html = fs.readFileSync('../sidepanel.html', 'utf8');
  for (const id of ['historyModal', 'healthModal', 'resumeBanner', 'historyBanner', 'copyTranscriptBtn',
    'downloadJsonBtn', 'adapterAutoFixBtn', 'outNotify', 'healthResult', 'historyBackBtn',
    'resumeBtn', 'resumeDiscardBtn', 'historyClearBtn', 'healthTestAllBtn', 'historyMenuBtn']) {
    check(html.indexOf('id="' + id + '"') !== -1, 'D1 sidepanel.html has #' + id);
  }
  const panelJs = fs.readFileSync('../sidepanel.js', 'utf8');
  for (const msg of ['council:resume', 'council:getHistory', 'council:deleteHistory',
    'council:testAllAdapters', 'council:autoFixAdapter', 'council:healthProgress']) {
    check(panelJs.indexOf(msg) !== -1, 'D2 sidepanel.js handles ' + msg);
  }
  check(panelJs.indexOf('buildTranscriptText') !== -1, 'D2 sidepanel.js wires the transcript copy');
  check(panelJs.indexOf('trimDebateForDownload') !== -1, 'D2 sidepanel.js wires the JSON download');
  check(I18N.t('fa', 'menu.history') === 'تاریخچه مناظره‌ها', 'D3 fa menu.history exists');
  check(I18N.t('en', 'menu.history') === 'Debate history', 'D3 en menu.history exists');
  check(I18N.t('fa', 'history.title') === 'تاریخچه مناظره‌ها', 'D3 fa history.title exists');
  check(I18N.t('fa', 'health.title') === 'سلامت مدل‌ها', 'D3 fa health.title exists');
  check(I18N.t('fa', 'notif.done').indexOf('{question}') !== -1, 'D3 fa notif.done carries the question');
  check(I18N.t('fa', 'adapter.autoFix') === 'اصلاح خودکار', 'D3 fa adapter.autoFix exists');
  check(I18N.t('fa', 'main.resume') === 'ادامه مناظره نیمه‌کاره', 'D3 fa main.resume exists');
  check(I18N.t('fa', 'err.notLoggedIn').indexOf('لاگین') !== -1, 'D3 fa err.notLoggedIn exists');
  check(I18N.t('fa', 'log.resumed').indexOf('ادامه') !== -1, 'D3 fa log.resumed exists');
  check(I18N.t('en', 'err.notLoggedIn').indexOf('logged in') !== -1, 'D3 en err.notLoggedIn exists');

  console.log('\nAll ' + n + ' checks passed.');
})().catch((e) => {
  console.error('FAILED after ' + n + ' checks:', e);
  process.exit(1);
});
