/* Unit + integration tests for the "New topic" reset (v0.2.3) and the
 * v0.2.4 batch (wrong-tab check, pop-out, begin-time synthesiser pick).
 * Run: node tests/test-reset.js  (from build/)
 *
 * Loads background.js with stubbed chrome + classic-script globals wired
 * the way importScripts wires them in the service worker.
 */
const assert = require('assert');
const fs = require('fs');

/* ---- wire classic-script globals ---- */
global.I18N = require('../../i18n.js');
const A = require('../../adapters.js');
global.AI_ADAPTERS = A.AI_ADAPTERS;
global.ADAPTER_DEFAULTS = A.ADAPTER_DEFAULTS;
global.getAdapter = A.getAdapter;
global.getAdapterForHost = A.getAdapterForHost;
global.applyAdapterOverrides = A.applyAdapterOverrides;
const S = require('../../scenarios.js');
for (const k of Object.keys(S)) global[k] = S[k];

/* ---- stub chrome ---- */
const store = {};
const createdWindows = [];
const removedWindows = [];
const removedTabs = [];
const sentToTab = [];
let onMessageFn = null;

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
    }
  },
  runtime: {
    onMessage: { addListener: (fn) => { onMessageFn = fn; } },
    onConnect: { addListener: () => {} },
    onInstalled: { addListener: () => {} },
    sendMessage: () => Promise.resolve(),
    lastError: undefined
  },
  alarms: { onAlarm: { addListener: () => {} }, create: () => {}, clear: () => {} },
  tabs: {
    query: async () => [],
    get: async (id) => ({ id, status: 'complete' }),
    sendMessage: (tabId, msg, cb) => {
      sentToTab.push({ tabId, type: msg.type });
      if (typeof cb !== 'function') return;
      if (msg.type === 'council:ping') cb({ ok: true });
      else if (msg.type === 'council:readiness') cb({ ok: true, loggedIn: true, inputFound: true, inputEnabled: true });
      else if (msg.type === 'council:send') cb({ ok: true, text: '1', durationMs: 50 });
      else if (msg.type === 'council:getText') cb({ text: 'متن تستی' });
      else cb({ ok: true });
    },
    remove: async (id) => { removedTabs.push(id); }
  },
  windows: {
    create: async (opts) => {
      const windowId = 1000 + createdWindows.length;
      const tabId = 2000 + createdWindows.length;
      createdWindows.push({
        windowId, tabId, url: opts.url, type: opts.type,
        left: opts.left, top: opts.top, width: opts.width, height: opts.height
      });
      return { id: windowId, tabs: [{ id: tabId }] };
    },
    remove: async (id) => { removedWindows.push(id); }
  },
  scripting: { executeScript: async () => {} }
};
global.importScripts = () => {};

const B = require('../../background.js');
const I18N = global.I18N;

let n = 0;
function check(cond, label) {
  n++;
  assert.ok(cond, label);
  console.log('ok', n, '-', label);
}
const tick = () => new Promise((r) => setTimeout(r, 0));
async function waitFor(fn, timeoutMs) {
  const deadline = Date.now() + (timeoutMs || 5000);
  while (Date.now() < deadline) {
    if (fn()) return true;
    await new Promise((r) => setTimeout(r, 25));
  }
  return fn();
}

function finishedDebateState() {
  const st = B.newState({
    question: 'سوال قبلی؟',
    scenarioId: 'factcheck',
    participantIds: ['chatgpt', 'claude'],
    synthesizer: 'auto',
    roundsOverride: 2,
    debateLang: 'fa',
    screen: { w: 1600, h: 900 }
  });
  st.status = 'done';
  st.startedAt = Date.now() - 60000;
  st.finishedAt = Date.now();
  st.phases = [
    { id: 'opening', kind: 'opening', label: 'دور ۱' },
    { id: 'respond0', kind: 'respond', respondIndex: 0, label: 'دور ۲' }
  ];
  st.currentPhase = 1;
  st.answers = {
    0: {
      chatgpt: { text: 'جواب قدیمی چت‌جی‌پی‌تی', status: 'done', chars: 10, jobId: 'job-a' },
      claude: { text: 'جواب قدیمی کلاد', status: 'done', chars: 10, jobId: 'job-b' }
    },
    1: { chatgpt: { text: 'نقد قدیمی', status: 'done', chars: 5, jobId: 'job-c' } }
  };
  st.aiStatus = { chatgpt: 'done', claude: 'done' };
  st.synthesis = { by: 'chatgpt', mode: 'auto', text: 'جمع‌بندی قدیمی', status: 'done' };
  st.transcript = 'رونوشت قدیمی';
  st.tabs = { chatgpt: 11, claude: 12 };
  st.windows = { chatgpt: 21, claude: 22 };
  st.readiness = { chatgpt: { ok: true }, claude: { ok: true } };
  st.log = [{ ts: 1, time: '۰۱:۰۲:۰۳', kind: 'info', aiId: null, message: 'خط قدیمی لاگ' }];
  st.pendingJobs = [{ jobId: 'job-old', aiId: 'chatgpt', phaseIndex: 0 }];
  return st;
}

(async () => {
  /* 1. Reset without confirmation is refused while a synthesis is done. */
  B._setStateForTest(finishedDebateState());
  const winBefore1 = createdWindows.length;
  const remWinBefore1 = removedWindows.length;
  const remTabBefore1 = removedTabs.length;
  let res = await B.handlePanelMessage({ type: 'council:reset' });
  check(res && res.ok === false && res.error === 'err.resetNeedsConfirm',
    'reset without confirm is refused when synthesis is done');
  let st = B._getStateForTest();
  check(st.question === 'سوال قبلی؟', 'refused reset leaves the question untouched');
  check(st.synthesis && st.synthesis.status === 'done', 'refused reset leaves the synthesis untouched');
  check(Object.keys(st.answers).length === 2, 'refused reset leaves the answers untouched');
  check(removedWindows.length === remWinBefore1 && removedTabs.length === remTabBefore1,
    'refused reset closes no tabs');
  check(createdWindows.length === winBefore1, 'refused reset opens no windows');

  /* 2. Confirmed reset: old debate cleared, selections kept, fresh tabs. */
  const winBefore2 = createdWindows.length;
  const remWinBefore2 = removedWindows.length;
  const remTabBefore2 = removedTabs.length;
  res = await B.handlePanelMessage({ type: 'council:reset', confirmed: true });
  check(res && res.ok === true, 'confirmed reset succeeds');
  st = B._getStateForTest();
  check(st.question === '', 'reset clears the question');
  check(Object.keys(st.answers).length === 0, 'reset clears all round answers');
  check(st.synthesis === null, 'reset clears the synthesis');
  check(st.transcript === '', 'reset clears the transcript');
  check(Array.isArray(st.phases) && st.phases.length === 0, 'reset clears the phases');
  check(st.currentPhase === -1, 'reset resets the current phase');
  check(st.aiStatus.chatgpt === 'waiting' && st.aiStatus.claude === 'waiting',
    'reset returns model statuses to waiting');
  check(st.log.length === 1 && st.log[0].message === I18N.t('fa', 'log.newTopic'),
    'log is cleared to the single new-topic line');
  check(st.participantIds.join(',') === 'chatgpt,claude', 'reset keeps the selected models');
  check(st.scenarioId === 'factcheck', 'reset keeps the scenario');
  check(st.synthesizer === 'auto', 'reset keeps the synthesiser setting');
  check(st.roundsOverride === 2, 'reset keeps the rounds override');
  check(st.debateLang === 'fa', 'reset keeps the debate language');
  check(st.resetForNewTopic === true, 'reset marks the state as reset-for-new-topic');
  check(st.status === 'ready', 'reset ends in ready status');
  check(removedWindows.slice(remWinBefore2).includes(21) && removedWindows.slice(remWinBefore2).includes(22),
    'reset closes the old windows');
  check(removedTabs.slice(remTabBefore2).includes(11) && removedTabs.slice(remTabBefore2).includes(12),
    'reset closes the old tabs');
  const fresh = createdWindows.slice(winBefore2);
  check(fresh.length === 2, 'reset opens one fresh window per model');
  check(fresh[0].url === 'https://chatgpt.com/' && fresh[1].url === 'https://claude.ai/new',
    'fresh tabs open on newChatUrl');
  check(fresh.every((w) => w.type === 'popup'), 'fresh tabs open as tiled popup windows');
  check(fresh[0].left !== fresh[1].left, 'fresh windows are tiled (different positions)');
  check(st.readiness.chatgpt.ok === true && st.readiness.claude.ok === true,
    'readiness is re-checked after reset');
  check(st.tabs.chatgpt === fresh[0].tabId && st.tabs.claude === fresh[1].tabId,
    'fresh tab ids are recorded');

  /* 3. Reset with no completed synthesis needs no confirmation. */
  const seed3 = finishedDebateState();
  seed3.synthesis = { by: 'chatgpt', mode: 'auto', text: '', status: 'error' };
  seed3.status = 'error';
  B._setStateForTest(seed3);
  res = await B.handlePanelMessage({ type: 'council:reset' });
  check(res && res.ok === true, 'reset without done synthesis needs no confirmation');
  check(B._getStateForTest().question === '', 'reset clears the question (no-confirm path)');

  /* 4. The confirm rule itself. */
  check(B.resetNeedsConfirm({ synthesis: { status: 'done' } }) === true,
    'confirm needed when synthesis is done');
  check(B.resetNeedsConfirm({ synthesis: { status: 'error' } }) === false,
    'no confirm when synthesis errored');
  check(B.resetNeedsConfirm({ synthesis: null }) === false, 'no confirm without synthesis');
  check(B.resetNeedsConfirm(null) === false, 'no confirm without state');

  /* 5. Begin after a reset takes the typed question from the message. */
  res = await B.handlePanelMessage({ type: 'council:begin', readyOnly: false, question: 'سوال جدید؟' });
  check(res && res.ok === true, 'begin after reset accepts the typed question');
  check(B._getStateForTest().question === 'سوال جدید؟', 'begin stores the typed question');
  const ran = await waitFor(() => B._getStateForTest().status === 'done', 5000);
  check(ran, 'debate started from the typed question runs to completion (stubbed)');

  /* 6. Begin with no question at all is refused. */
  B._setStateForTest(B.newState({ participantIds: ['chatgpt', 'claude'], debateLang: 'fa' }));
  B._getStateForTest().readiness = { chatgpt: { ok: true }, claude: { ok: true } };
  res = await B.handlePanelMessage({ type: 'council:begin', readyOnly: false, question: '   ' });
  check(res && res.ok === false && res.error === 'err.noQuestion', 'begin without a question is refused');

  /* 7. A late answer event from the old debate is dropped after a reset. */
  B._setStateForTest(finishedDebateState());
  res = await B.handlePanelMessage({ type: 'council:reset', confirmed: true });
  check(res && res.ok === true, 'reset for late-answer test succeeds');
  onMessageFn(
    { type: 'council:answer', jobId: 'job-old', aiId: 'chatgpt', ok: true, text: 'جواب دیررسیده', durationMs: 10 },
    {}, () => {}
  );
  await tick();
  await tick();
  check(Object.keys(B._getStateForTest().answers).length === 0,
    'late answer from the old debate is dropped');

  /* 8. Version + new i18n keys exist in both languages. */
  const manifest = JSON.parse(fs.readFileSync(__dirname + '/../../manifest.json', 'utf8'));
  check(manifest.version === '0.2.4', 'manifest version is 0.2.4');
  check(I18N.t('fa', 'app.version') === '۰٫۲٫۴', 'fa app.version is ۰٫۲٫۴');
  check(I18N.t('en', 'app.version') === '0.2.4', 'en app.version is 0.2.4');
  for (const key of ['main.newTopic', 'main.newTopicReady', 'main.resetConfirm',
    'main.resetConfirmYes', 'main.resetConfirmNo', 'main.resetFailed',
    'err.resetNeedsConfirm', 'log.newTopic', 'about.creator', 'about.creatorName',
    'err.send-failed', 'err.wrong-tab', 'menu.popout', 'main.popoutFailed']) {
    check(typeof I18N.STRINGS.fa[key] === 'string' && I18N.STRINGS.fa[key].length > 0, 'fa has ' + key);
    check(typeof I18N.STRINGS.en[key] === 'string' && I18N.STRINGS.en[key].length > 0, 'en has ' + key);
  }

  console.log('RESET OK — ' + n + ' checks');
})().catch((e) => {
  console.error('RESET FAILED:', e);
  process.exit(1);
});
