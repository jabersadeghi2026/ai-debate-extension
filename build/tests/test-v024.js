/* Tests for the v0.2.4 batch: wrong-tab diagnosis + content-script
 * re-injection in the selector test (Copilot), begin-time synthesiser /
 * scenario picks, and the floating-window pop-out.
 * Run: node tests/test-v024.js  (from build/)
 *
 * Loads background.js with stubbed chrome + classic-script globals wired
 * the way importScripts wires them in the service worker (same harness
 * as test-reset.js). The tab stub answers `chrome.tabs.sendMessage`
 * callbacks immediately: with no response (cb() with no args) while the
 * content script is "not injected", and with a real response once
 * executeScript has run — that exercises the retry path without waiting
 * out the real 10s message timeout.
 */
const assert = require('assert');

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
const sentToTab = [];
let tabUrl = 'https://copilot.microsoft.com/';
let injected = false;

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
    get: async (id) => ({ id, url: tabUrl, status: 'complete' }),
    sendMessage: (tabId, msg, cb) => {
      sentToTab.push({ tabId, type: msg.type });
      if (typeof cb !== 'function') return;
      if (msg.type === 'council:ping') { if (injected) cb({ ok: true }); else cb(); }
      else if (msg.type === 'council:readiness') cb({ ok: true, loggedIn: true, inputFound: true, inputEnabled: true });
      else if (msg.type === 'council:testSelectors') {
        if (injected) cb({ ok: true, adapterId: 'copilot', fields: {} });
        else cb();
      }
      else if (msg.type === 'council:send') cb({ ok: true, text: '1', durationMs: 50 });
      else if (msg.type === 'council:getText') cb({ text: 'متن تستی' });
      else cb({ ok: true });
    },
    remove: async () => {}
  },
  windows: {
    create: async (opts) => {
      const windowId = 1000 + createdWindows.length;
      const tabId = 2000 + createdWindows.length;
      createdWindows.push({
        windowId, tabId, url: opts.url, type: opts.type,
        left: opts.left, top: opts.top, width: opts.width, height: opts.height, focused: opts.focused
      });
      return { id: windowId, tabs: [{ id: tabId }] };
    },
    remove: async () => {}
  },
  scripting: { executeScript: async () => { injected = true; } }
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
async function waitFor(fn, timeoutMs) {
  const deadline = Date.now() + (timeoutMs || 10000);
  while (Date.now() < deadline) {
    if (fn()) return true;
    await new Promise((r) => setTimeout(r, 25));
  }
  return fn();
}

function readyState(overrides) {
  const st = B.newState(Object.assign({
    question: 'سوال تستی؟',
    scenarioId: 'critique',
    participantIds: ['chatgpt', 'claude'],
    synthesizer: 'auto',
    roundsOverride: null,
    debateLang: 'fa',
    screen: { w: 1600, h: 900 }
  }, overrides || {}));
  st.status = 'ready';
  st.tabs = { chatgpt: 11, claude: 12 };
  st.windows = { chatgpt: 21, claude: 22 };
  st.readiness = { chatgpt: { ok: true }, claude: { ok: true } };
  return st;
}

(async () => {
  /* 1. Selector test on a tab that followed a login redirect: the real
   * URL is reported instead of a generic no-response. */
  tabUrl = 'https://login.microsoftonline.com/common/oauth2/authorize?client_id=x';
  injected = true;
  B._setStateForTest(readyState());
  B._getStateForTest().tabs = { copilot: 31 };
  let res = await B.handlePanelMessage({ type: 'council:testSelectors', aiId: 'copilot' });
  check(res && res.ok === false && res.error === 'err.wrong-tab', 'wrong-host tab reports err.wrong-tab');
  check(res && res.errorParams && res.errorParams.url === tabUrl, 'wrong-tab error carries the real tab URL');
  check(I18N.t('fa', 'err.wrong-tab', { url: tabUrl }).indexOf(tabUrl) !== -1, 'fa wrong-tab message shows the URL');

  /* 2. Dead content script: the test re-injects once and retries. */
  tabUrl = 'https://copilot.microsoft.com/';
  injected = false;
  B._setStateForTest(readyState());
  B._getStateForTest().tabs = { copilot: 31 };
  const sentBefore = sentToTab.length;
  res = await B.handlePanelMessage({ type: 'council:testSelectors', aiId: 'copilot' });
  check(injected === true, 'test re-injects the content script when the page does not answer');
  check(res && res.ok === true && res.adapterId === 'copilot', 'test succeeds after re-injection');
  check(sentToTab.slice(sentBefore).some((m) => m.type === 'council:testSelectors'),
    'testSelectors was retried after injection');

  /* 3. Happy path: right host, script alive -> fields straight away. */
  injected = true;
  res = await B.handlePanelMessage({ type: 'council:testSelectors', aiId: 'copilot' });
  check(res && res.ok === true, 'test passes on a healthy tab');

  /* 4. Recheck on a wrong-host tab reports the same error. */
  tabUrl = 'https://login.microsoftonline.com/common/oauth2/authorize?client_id=x';
  B._setStateForTest(readyState());
  res = await B.handlePanelMessage({ type: 'council:recheck' });
  check(res && res.ok === true, 'recheck itself succeeds');
  check(res.readiness.chatgpt && res.readiness.chatgpt.error === 'err.wrong-tab',
    'recheck flags a wrong-host tab with err.wrong-tab');

  /* 5. Begin applies the synthesiser + scenario picked after the
   * readiness check (the panel sends the current values with begin). */
  tabUrl = 'https://copilot.microsoft.com/';
  injected = true;
  B._setStateForTest(readyState());
  res = await B.handlePanelMessage({
    type: 'council:begin', readyOnly: false, question: 'سوال تستی؟',
    synthesizer: 'deepseek', scenarioId: 'deep'
  });
  check(res && res.ok === true, 'begin succeeds with a manual synthesiser');
  let st = B._getStateForTest();
  check(st.synthesizer === 'deepseek', 'begin stores the manual synthesiser pick');
  check(st.scenarioId === 'deep', 'begin stores the scenario picked after the check');
  const done = await waitFor(() => B._getStateForTest().status === 'done', 15000);
  check(done, 'debate run in the stub finishes');
  st = B._getStateForTest();
  check(st.synthesis && st.synthesis.by === 'deepseek', 'the synthesis was actually written by the chosen synthesiser');
  check(st.synthesis && st.synthesis.mode === 'manual', 'manual synthesis mode recorded');

  /* 6. Invalid begin-time picks are ignored. */
  B._setStateForTest(readyState());
  res = await B.handlePanelMessage({
    type: 'council:begin', readyOnly: false, question: 'سوال تستی؟',
    synthesizer: 'notamodel', scenarioId: 'nosuchscenario'
  });
  check(res && res.ok === true, 'begin still succeeds with invalid picks');
  st = B._getStateForTest();
  check(st.synthesizer === 'auto', 'unknown synthesiser id is ignored');
  check(st.scenarioId === 'critique', 'unknown scenario id is ignored');

  /* 7. Pop-out opens the panel page as a standalone popup window. */
  const winBefore = createdWindows.length;
  res = await B.handlePanelMessage({ type: 'council:popout' });
  check(res && res.ok === true, 'popout succeeds');
  check(createdWindows.length === winBefore + 1, 'popout creates one window');
  const w = createdWindows[createdWindows.length - 1];
  check(w.type === 'popup', 'popout window is a popup, not a tab');
  check(w.url === 'chrome-extension://test/sidepanel.html?floating=1', 'popout opens the panel page in floating mode (?floating=1)');
  check(w.width === 420 && w.height === 800, 'popout window is 420x800');
  check(w.focused === true, 'popout window is focused');

  console.log('V024 OK —', n, 'checks');
})().catch((e) => { console.error('V024 FAILED:', e); process.exit(1); });
