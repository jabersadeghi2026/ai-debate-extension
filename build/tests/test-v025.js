/* Tests for v0.2.5: (1) the stale-draft fix — the composer is emptied
 * before the opening prompt of a new debate, and at "New topic"; (2) the
 * multi-select dropdown for the AI models, showing the selected names
 * when closed, with the begin-time selection reaching the background.
 * Run: node tests/test-v025.js  (from build/)
 *
 * Four parts, each with its own stubs (globals are re-stubbed between
 * parts; the parts run in order):
 *   A. content.js — clearInputVerified + sendPrompt({clearFirst})
 *   B. background.js — begin-time participantIds + reset clearInput
 *   C. sidepanel.js — the dropdown (fake DOM) + begin message
 *   D. i18n.js — the new strings in both languages
 */
const assert = require('assert');

let n = 0;
function check(cond, label) {
  n++;
  assert.ok(cond, label);
  console.log('ok', n, '-', label);
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function waitFor(fn, timeoutMs) {
  const deadline = Date.now() + (timeoutMs || 15000);
  while (Date.now() < deadline) {
    if (fn()) return true;
    await new Promise((r) => setTimeout(r, 25));
  }
  return fn();
}

const LONG_FA = 'الان شب است. بر اساس منطقه زمانی تهران، ساعت فعلی حدود ۲۲:۴۵ است و این یعنی پیش از نیمه‌شب دوشنبه است.';
const OLD_PROMPT = 'این موضوع را عمیق تحلیل کن: فرض‌های اصلی، مزایا و معایب، ریسک‌ها و نکات کلیدی را بگو. موضوع: حالت چطوره؟';
const NEW_PROMPT = 'سوال تستی برای کاهش هزینه انرژی؟';

(async () => {
  /* ================= Part A: content.js ================= */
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
  let selectorMap = {};
  let containerMap = {};
  let selectedEl = null;
  global.document = {
    querySelector: (sel) => containerMap[sel] || (selectorMap[sel] && selectorMap[sel][0]) || null,
    querySelectorAll: (sel) => selectorMap[sel] || [],
    body: { innerText: '' },
    // Selection-aware execCommand (like a real browser): delete /
    // insertText act on the element the selection currently covers.
    execCommand: (cmd, _ui, value) => {
      if (cmd === 'delete' && selectedEl && typeof selectedEl._deleteSelection === 'function') { selectedEl._deleteSelection(); return true; }
      if (cmd === 'insertText' && selectedEl && typeof selectedEl._insertText === 'function') { return selectedEl._insertText(value); }
      return false;
    }
  };
  global.window = { location: { hostname: 'chatgpt.com' }, getSelection: () => ({ selectAllChildren: (el) => { selectedEl = el; } }) };
  global.Event = class { constructor(type, opts) { this.type = type; this.bubbles = !!(opts && opts.bubbles); } };
  global.InputEvent = class extends global.Event { constructor(type, opts) { super(type, opts); this.inputType = opts && opts.inputType; this.data = opts && opts.data; } };
  global.KeyboardEvent = class extends global.Event { constructor(type, opts) { super(type, opts); this.key = opts && opts.key; this.code = opts && opts.code; } };

  const C = require('../../content.js');

  function fakeTextarea(opts) {
    const o = opts || {};
    let val = o.initial || '';
    const el = {
      tagName: 'TEXTAREA',
      offsetParent: {},
      offsetWidth: 10,
      offsetHeight: 10,
      getClientRects: () => [{ width: 10, height: 10 }],
      focus: () => {},
      select: () => {},
      dispatchEvent: (ev) => { (el._events = el._events || []).push(ev.type); return true; },
      disabled: false,
      _deleteSelection: () => { el.value = ''; },
      // The site clearing its own composer on send (through its own
      // state, not through the value setter the tests control).
      _forceClear: () => { val = ''; }
    };
    if (o.stubborn) {
      // Setter refuses to clear: the value stays whatever it was.
      Object.defineProperty(el, 'value', {
        get: () => val,
        set: (v) => { if (v !== '') val = v; }
      });
    } else if (o.draft) {
      // The site restores its draft once, on the first read after a
      // clear (ChatGPT restoring the previous unsent draft in a fresh
      // chat). A second clear must stick.
      let restored = false;
      let restorePending = false;
      Object.defineProperty(el, 'value', {
        get: () => {
          if (restorePending && !restored) { restored = true; restorePending = false; val = o.initial; }
          return val;
        },
        set: (v) => { val = v; if (v === '') restorePending = true; }
      });
    } else {
      Object.defineProperty(el, 'value', { get: () => val, set: (v) => { val = v; } });
    }
    return el;
  }
  function fakeEditable(initial) {
    let text = initial || '';
    return {
      tagName: 'DIV',
      offsetParent: {},
      offsetWidth: 10,
      offsetHeight: 10,
      getClientRects: () => [{ width: 10, height: 10 }],
      focus: () => {},
      dispatchEvent: () => true,
      get innerText() { return text; },
      set innerText(v) { text = v; },
      get textContent() { return text; },
      set textContent(v) { text = v; },
      _deleteSelection: () => { text = ''; },
      _insertText: (v) => { text = v; return true; }
    };
  }
  function fakeEl(text) {
    return {
      offsetParent: {},
      offsetWidth: 10,
      offsetHeight: 10,
      innerText: text,
      getClientRects: () => [{ width: 10, height: 10 }]
    };
  }

  /* A1. Plain textarea with stale text clears. */
  let el = fakeTextarea({ initial: OLD_PROMPT });
  check(await C.clearInputVerified(el) === true, 'A1 textarea with stale text clears');
  check(el.value === '', 'A1 textarea is empty after clear');

  /* A2. Contenteditable with stale text clears (execCommand is a no-op
   * in the stub, so the direct wipe is what does it). */
  const ed = fakeEditable(OLD_PROMPT);
  check(await C.clearInputVerified(ed) === true, 'A2 contenteditable with stale text clears');
  check(ed.textContent === '', 'A2 contenteditable is empty after clear');

  /* A3. Draft restored once after the first clear (the ChatGPT fresh-chat
   * case): the second attempt clears it for good. */
  el = fakeTextarea({ initial: OLD_PROMPT, draft: true });
  check(await C.clearInputVerified(el) === true, 'A3 draft restored once is cleared on the retry');
  check(el.value === '', 'A3 textarea stays empty after the restored draft is cleared');

  /* A4. An input that cannot be cleared reports failure. */
  el = fakeTextarea({ initial: OLD_PROMPT, stubborn: true });
  check(await C.clearInputVerified(el) === false, 'A4 stubborn input reports clear failure');
  check(el.value === OLD_PROMPT, 'A4 stubborn input keeps its text');

  /* A5–A7. sendPrompt with clearFirst. */
  const chatgptLike = {
    id: 'chatgpt',
    input: ['textarea'],
    sendButton: ['button[aria-label*="Send"]'],
    stopButton: [],
    answerItem: ['div.prose'],
    answerContainer: ['main']
  };
  C._setAdapterForTest(chatgptLike);

  function fakeButton(clickFn) {
    return {
      offsetParent: {}, offsetWidth: 10, offsetHeight: 10,
      getClientRects: () => [{ width: 10, height: 10 }],
      disabled: false, click: clickFn || (() => {})
    };
  }

  // A5. Stale prompt in the box + clearFirst: only the NEW prompt is
  // sent (the old text does not survive into the new debate).
  const working = fakeTextarea({ initial: OLD_PROMPT });
  let capturedAtSend = null;
  let clicks = 0;
  const sendBtn = fakeButton(() => {
    clicks++;
    capturedAtSend = working.value;
    working.value = '';
    selectorMap['div.prose'] = [fakeEl(LONG_FA)];
  });
  selectorMap = { textarea: [working], 'button[aria-label*="Send"]': [sendBtn], 'div.prose': [] };
  containerMap = {};
  let res = await C.sendPrompt(NEW_PROMPT, 'job-A5', 300000, { clearFirst: true });
  check(res && res.ok === true && res.text === LONG_FA, 'A5 clearFirst send returns the answer');
  check(capturedAtSend === NEW_PROMPT, 'A5 only the new prompt was in the box at send time (stale text gone)');
  check(clicks === 1, 'A5 send button clicked once');

  // A6. Input that cannot be cleared (v0.2.6): the clear is best
  // effort — the prompt is still inserted over the old text
  // (select-all replace) and sent. The v0.2.5 behaviour (fail with
  // input-not-cleared, nothing sent) was the regression.
  const stubborn = fakeTextarea({ initial: OLD_PROMPT, stubborn: true });
  clicks = 0;
  capturedAtSend = null;
  const sendBtn6 = fakeButton(() => {
    clicks++;
    capturedAtSend = stubborn.value;
    stubborn._forceClear();
    selectorMap['div.prose'] = [fakeEl(LONG_FA)];
  });
  selectorMap = { textarea: [stubborn], 'button[aria-label*="Send"]': [sendBtn6], 'div.prose': [] };
  containerMap = {};
  let t0 = Date.now();
  res = await C.sendPrompt(NEW_PROMPT, 'job-A6', 300000, { clearFirst: true });
  check(res && res.ok === true && res.text === LONG_FA, 'A6 unclearable input still sends and returns the answer');
  check(res && res.errorKey !== 'input-not-cleared', 'A6 no input-not-cleared failure');
  check(res && res.clearFailed === true, 'A6 the failed clear is recorded in clearFailed');
  check(capturedAtSend === NEW_PROMPT, 'A6 only the new prompt was in the box at send time');
  check(clicks === 1, 'A6 send button clicked once');
  check(Date.now() - t0 < 20000, 'A6 still fast, not after the 300s timeout');

  // A7. Without clearFirst the old behaviour is unchanged: the prompt
  // replaces the stale text and sends.
  const plain = fakeTextarea({ initial: OLD_PROMPT });
  clicks = 0;
  capturedAtSend = null;
  const sendBtn7 = fakeButton(() => {
    clicks++;
    capturedAtSend = plain.value;
    plain.value = '';
    selectorMap['div.prose'] = [fakeEl(LONG_FA)];
  });
  selectorMap = { textarea: [plain], 'button[aria-label*="Send"]': [sendBtn7], 'div.prose': [] };
  containerMap = {};
  res = await C.sendPrompt(NEW_PROMPT, 'job-A7', 300000);
  check(res && res.ok === true, 'A7 send without clearFirst still works');
  check(capturedAtSend === NEW_PROMPT, 'A7 prompt replaces the stale text without clearFirst');
  check(clicks === 1, 'A7 send button clicked once');

  console.log('PART A OK');

  /* ================= Part B: background.js ================= */
  global.I18N = require('../../i18n.js');
  const A = require('../../adapters.js');
  global.AI_ADAPTERS = A.AI_ADAPTERS;
  global.ADAPTER_DEFAULTS = A.ADAPTER_DEFAULTS;
  global.getAdapter = A.getAdapter;
  global.getAdapterForHost = A.getAdapterForHost;
  global.applyAdapterOverrides = A.applyAdapterOverrides;
  const S = require('../../scenarios.js');
  for (const k of Object.keys(S)) global[k] = S[k];

  const storeB = {};
  const createdWindowsB = [];
  const sentToTabB = [];
  global.chrome = {
    storage: {
      local: {
        get: (keys) => {
          const out = {};
          for (const k of (Array.isArray(keys) ? keys : [keys])) out[k] = storeB[k];
          return Promise.resolve(out);
        },
        set: (obj) => { Object.assign(storeB, obj); return Promise.resolve(); },
        remove: (keys) => {
          for (const k of (Array.isArray(keys) ? keys : [keys])) delete storeB[k];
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
      // No URL: tabHostMismatch treats it as "no host to check", so
      // readiness passes for every model in this harness.
      get: async (id) => ({ id, status: 'complete' }),
      sendMessage: (tabId, msg, cb) => {
        sentToTabB.push({ tabId, type: msg.type, clearFirst: msg.clearFirst });
        if (typeof cb !== 'function') return;
        if (msg.type === 'council:ping') cb({ ok: true });
        else if (msg.type === 'council:readiness') cb({ ok: true, loggedIn: true, inputFound: true, inputEnabled: true });
        else if (msg.type === 'council:clearInput') cb({ ok: true, cleared: 1, failed: [] });
        else if (msg.type === 'council:send') cb({ ok: true, text: '1', durationMs: 50 });
        else if (msg.type === 'council:getText') cb({ text: 'متن تستی' });
        else cb({ ok: true });
      },
      remove: async () => {}
    },
    windows: {
      create: async (opts) => {
        const windowId = 1000 + createdWindowsB.length;
        const tabId = 2000 + createdWindowsB.length;
        createdWindowsB.push({
          windowId, tabId, url: opts.url, type: opts.type,
          left: opts.left, top: opts.top, width: opts.width, height: opts.height, focused: opts.focused
        });
        return { id: windowId, tabs: [{ id: tabId }] };
      },
      remove: async () => {}
    },
    scripting: { executeScript: async () => {} }
  };
  global.importScripts = () => {};

  const B = require('../../background.js');

  function readyStateB(overrides) {
    const o = overrides || {};
    const st = B.newState(Object.assign({
      question: 'سوال تستی؟',
      scenarioId: 'critique',
      participantIds: ['chatgpt', 'claude'],
      synthesizer: 'auto',
      roundsOverride: null,
      debateLang: 'fa',
      screen: { w: 1600, h: 900 }
    }, o));
    st.status = 'ready';
    st.tabs = o.tabs || { chatgpt: 11, claude: 12 };
    st.windows = { chatgpt: 21, claude: 22 };
    st.readiness = o.readiness || { chatgpt: { ok: true }, claude: { ok: true } };
    return st;
  }

  /* B1. Begin with a reduced list drops the not-ready model: the debate
   * runs with the models the user kept after the check. */
  B._setStateForTest(readyStateB({
    participantIds: ['chatgpt', 'claude', 'gemini'],
    tabs: { chatgpt: 11, claude: 12, gemini: 13 },
    readiness: { chatgpt: { ok: true }, claude: { ok: true }, gemini: { ok: false, error: 'err.no-response' } }
  }));
  const sentBeforeB1 = sentToTabB.length;
  res = await B.handlePanelMessage({
    type: 'council:begin', readyOnly: false, question: 'سوال تستی؟',
    synthesizer: 'auto', scenarioId: 'critique', participantIds: ['chatgpt', 'claude']
  });
  check(res && res.ok === true, 'B1 begin succeeds after dropping the not-ready model');
  let st = B._getStateForTest();
  check(JSON.stringify(st.participantIds) === JSON.stringify(['chatgpt', 'claude']),
    'B1 begin stores the reduced participant list');
  let done = await waitFor(() => B._getStateForTest().status === 'done', 20000);
  check(done, 'B1 debate with the reduced list finishes');
  // Opening-phase sends clear the composer first; respond-phase sends do not.
  const sendsB1 = sentToTabB.slice(sentBeforeB1).filter((m) => m.type === 'council:send');
  check(sendsB1.length >= 4, 'B1 at least the two phases were sent (' + sendsB1.length + ' sends)');
  check(sendsB1[0].clearFirst === true && sendsB1[1].clearFirst === true,
    'B1 opening-phase sends carry clearFirst');
  check(sendsB1[2].clearFirst !== true && sendsB1[3].clearFirst !== true,
    'B1 respond-phase sends do not clear');

  /* B2. Begin with an added model opens its window and checks it. */
  B._setStateForTest(readyStateB());
  const winBeforeB2 = createdWindowsB.length;
  res = await B.handlePanelMessage({
    type: 'council:begin', readyOnly: false, question: 'سوال تستی؟',
    synthesizer: 'auto', scenarioId: 'critique', participantIds: ['chatgpt', 'claude', 'gemini']
  });
  check(res && res.ok === true, 'B2 begin succeeds after adding a model');
  st = B._getStateForTest();
  check(JSON.stringify(st.participantIds) === JSON.stringify(['chatgpt', 'claude', 'gemini']),
    'B2 begin stores the extended participant list');
  check(createdWindowsB.length === winBeforeB2 + 1, 'B2 a window was opened for the added model');
  check(createdWindowsB[createdWindowsB.length - 1].url === 'https://gemini.google.com/app',
    'B2 the new window opens the added model\'s new-chat page');
  check(st.readiness.gemini && st.readiness.gemini.ok === true, 'B2 the added model was readiness-checked');
  done = await waitFor(() => B._getStateForTest().status === 'done', 20000);
  check(done, 'B2 debate with the added model finishes');

  /* B3. Invalid begin-time lists are ignored — and no debate starts,
   * because the not-ready gate stops it (fast: no run to wait for). */
  B._setStateForTest(readyStateB({
    readiness: { chatgpt: { ok: true }, claude: { ok: false, error: 'err.no-response' } }
  }));
  res = await B.handlePanelMessage({
    type: 'council:begin', readyOnly: false, question: 'سوال تستی؟',
    synthesizer: 'auto', scenarioId: 'critique', participantIds: ['chatgpt']
  });
  check(res && res.ok === false && res.error === 'err.notReady', 'B3 one-model list is rejected by the not-ready gate');
  check(JSON.stringify(B._getStateForTest().participantIds) === JSON.stringify(['chatgpt', 'claude']),
    'B3 one-model list is ignored');
  res = await B.handlePanelMessage({
    type: 'council:begin', readyOnly: false, question: 'سوال تستی؟',
    synthesizer: 'auto', scenarioId: 'critique', participantIds: ['chatgpt', 'notamodel']
  });
  check(JSON.stringify(B._getStateForTest().participantIds) === JSON.stringify(['chatgpt', 'claude']),
    'B3 unknown model id is ignored');
  res = await B.handlePanelMessage({
    type: 'council:begin', readyOnly: false, question: 'سوال تستی؟',
    synthesizer: 'auto', scenarioId: 'critique',
    participantIds: ['chatgpt', 'claude', 'gemini', 'deepseek', 'grok']
  });
  check(JSON.stringify(B._getStateForTest().participantIds) === JSON.stringify(['chatgpt', 'claude']),
    'B3 five-model list is ignored');

  /* B4. "New topic" reset empties every model's composer after the
   * fresh preflight (the ChatGPT draft-restore case). */
  B._setStateForTest(readyStateB());
  const sentBeforeB4 = sentToTabB.length;
  res = await B.handlePanelMessage({ type: 'council:reset', confirmed: false });
  check(res && res.ok === true, 'B4 reset succeeds');
  const clearsB4 = sentToTabB.slice(sentBeforeB4).filter((m) => m.type === 'council:clearInput');
  check(clearsB4.length === 2, 'B4 clearInput was sent to both models after reset (' + clearsB4.length + ')');

  console.log('PART B OK');

  /* ================= Part C: sidepanel.js dropdown ================= */
  class StubEl {
    constructor(tag) {
      this.tagName = (tag || 'DIV').toUpperCase();
      this.children = [];
      this._listeners = {};
      this._attrs = {};
      this.style = {};
      const set = new Set();
      this.classList = {
        add: (c) => set.add(c),
        remove: (c) => set.delete(c),
        toggle: (c, f) => { if (f) set.add(c); else set.delete(c); },
        contains: (c) => set.has(c)
      };
      this.hidden = false;
      this.disabled = false;
      this.checked = false;
      this.value = '';
      this.textContent = '';
      this.className = '';
      this.dataset = {};
      this._innerHTML = '';
    }
    get innerHTML() { return this._innerHTML; }
    set innerHTML(v) { this._innerHTML = v; if (v === '') this.children = []; }
    get options() { return this.children.filter((c) => c.tagName === 'OPTION'); }
    appendChild(c) { this.children.push(c); return c; }
    append(...nodes) { for (const n of nodes) this.children.push(n); }
    addEventListener(type, fn) { (this._listeners[type] = this._listeners[type] || []).push(fn); }
    removeEventListener() {}
    setAttribute(k, v) { this._attrs[k] = v; }
    getAttribute(k) { return this._attrs[k]; }
    fire(type, ev) {
      const e = Object.assign({ target: this, stopPropagation: () => {} }, ev || {});
      (this._listeners[type] || []).forEach((f) => f(e));
    }
    contains(el) {
      if (el === this) return true;
      return this.children.some((c) => c === el || (c.contains && c.contains(el)));
    }
    querySelectorAll() { return []; }
    querySelector() { return null; }
    focus() {}
  }
  const byIdC = {};
  const docListenersC = {};
  global.document = {
    documentElement: { lang: '', dir: '' },
    title: '',
    getElementById: (id) => {
      if (!byIdC[id]) byIdC[id] = new StubEl('div');
      return byIdC[id];
    },
    createElement: (tag) => new StubEl(tag),
    createTextNode: (text) => ({ nodeType: 3, textContent: text }),
    querySelectorAll: () => [],
    querySelector: () => null,
    addEventListener: (type, fn) => { (docListenersC[type] = docListenersC[type] || []).push(fn); },
    body: new StubEl('body')
  };
  function fireDocC(type, ev) { (docListenersC[type] || []).forEach((f) => f(ev || {})); }
  const sentC = [];
  global.chrome = {
    runtime: {
      onMessage: { addListener: () => {} },
      onConnect: { addListener: () => {} },
      onInstalled: { addListener: () => {} },
      connect: () => ({ onMessage: { addListener: () => {} }, postMessage: () => {} }),
      sendMessage: (msg, cb) => {
        sentC.push(msg);
        if (typeof cb !== 'function') return;
        // getState/getAdapters answer "no" so the panel falls back to
        // the built-in scenarios/adapters, like a fresh install.
        if (msg.type === 'council:getState' || msg.type === 'council:getAdapters') cb({ ok: false });
        else cb({ ok: true });
      },
      getURL: (p) => 'chrome-extension://test/' + p,
      lastError: undefined
    },
    tabs: { create: async () => ({}) },
    downloads: { download: () => {} },
    storage: {
      local: {
        get: (k, cb) => { if (typeof cb === 'function') cb({}); return Promise.resolve({}); },
        set: () => Promise.resolve(),
        remove: () => Promise.resolve()
      },
      onChanged: { addListener: () => {} }
    },
    alarms: { onAlarm: { addListener: () => {} }, create: () => {}, clear: () => {} },
    windows: { create: async () => ({ id: 1 }), remove: async () => {} },
    scripting: { executeScript: async () => {} }
  };
  global.window = { screen: { availWidth: 1600, availHeight: 900 } };
  global.alert = () => {};

  // The real HTML starts with the dropdown list hidden; the stub
  // elements default to visible, so preset it.
  byIdC['aiDropdownList'] = new StubEl('div');
  byIdC['aiDropdownList'].hidden = true;

  require('../../sidepanel.js');
  await sleep(100); // let init() settle (getState/getAdapters fall back)

  const $c = (id) => global.document.getElementById(id);
  function findRowC(name) {
    const list = $c('aiDropdownList');
    for (const label of list.children) {
      const textNode = label.children[1];
      if (textNode && textNode.textContent === name) return { label, cb: label.children[0] };
    }
    return null;
  }

  /* C1. Closed, 3 models selected (the default): count + first names. */
  check($c('aiDropdownLabel').textContent === '۳ مدل انتخاب شده: ChatGPT، Claude، …',
    'C1 closed dropdown shows count + first names for 3 selected (fa)');
  check($c('aiCounter').textContent === '۳ انتخاب شده', 'C1 counter shows 3 selected');

  /* C2. Opens on button click. */
  $c('aiDropdownBtn').fire('click');
  check($c('aiDropdownList').hidden === false, 'C2 dropdown opens on button click');
  check($c('aiDropdownBtn').getAttribute('aria-expanded') === 'true', 'C2 aria-expanded is true when open');

  /* C3. Uncheck Gemini -> 2 selected: both names shown in full. */
  let row = findRowC('Gemini');
  check(!!row, 'C3 Gemini row exists');
  row.cb.checked = false;
  row.cb.fire('change');
  check($c('aiDropdownLabel').textContent === 'ChatGPT، Claude',
    'C3 two selected shows both names');
  check($c('aiCounter').textContent === '۲ انتخاب شده', 'C3 counter shows 2 selected');

  /* C4. Unchecking below 2 is refused, with an error. */
  row = findRowC('Claude');
  row.cb.checked = false;
  row.cb.fire('change');
  check(row.cb.checked === true, 'C4 unchecking below 2 is refused');
  check($c('formError').hidden === false, 'C4 min-models error is shown');
  check($c('aiDropdownLabel').textContent === 'ChatGPT، Claude',
    'C4 label unchanged after the refused uncheck');

  /* C5. Tick DeepSeek (3) and Grok (4): count + first names again;
   * a 5th model cannot be ticked (unchecked boxes disabled at 4). */
  row = findRowC('DeepSeek');
  row.cb.checked = true;
  row.cb.fire('change');
  check($c('aiDropdownLabel').textContent === '۳ مدل انتخاب شده: ChatGPT، Claude، …',
    'C5 three selected shows count + first two names');
  row = findRowC('Grok');
  row.cb.checked = true;
  row.cb.fire('change');
  check($c('aiDropdownLabel').textContent === '۴ مدل انتخاب شده: ChatGPT، Claude، …',
    'C5 four selected shows count + first two names');
  row = findRowC('Perplexity');
  check(row.cb.disabled === true, 'C5 unchecked boxes are disabled at 4 models');

  /* C6. Outside click and Escape close the list. */
  fireDocC('click', { target: $c('questionInput') });
  check($c('aiDropdownList').hidden === true, 'C6 outside click closes the dropdown');
  $c('aiDropdownBtn').fire('click');
  check($c('aiDropdownList').hidden === false, 'C6 dropdown reopens');
  fireDocC('keydown', { key: 'Escape' });
  check($c('aiDropdownList').hidden === true, 'C6 Escape closes the dropdown');

  /* C7. Begin sends the selection changed after the check (the
   * pendingAIs pattern, mirroring pendingSynth/pendingScenario). */
  $c('beginBtn').fire('click');
  await sleep(50);
  const beginMsg = sentC.filter((m) => m.type === 'council:begin').pop();
  check(!!beginMsg, 'C7 begin was sent');
  check(JSON.stringify(beginMsg.participantIds) === JSON.stringify(['chatgpt', 'claude', 'deepseek', 'grok']),
    'C7 begin carries the current selection: ' + JSON.stringify(beginMsg && beginMsg.participantIds));

  /* C8. English UI: closed label and counter in English. */
  $c('langEnBtn').fire('click');
  await sleep(100);
  check($c('aiDropdownLabel').textContent === '4 models selected: ChatGPT, Claude, …',
    'C8 en closed label shows count + names');
  check($c('aiCounter').textContent === '4 selected', 'C8 en counter shows 4 selected');

  console.log('PART C OK');

  /* ================= Part D: i18n strings ================= */
  const I18N = global.I18N;
  check(I18N.t('fa', 'main.aiSelectedNames', { n: '۳', names: 'ChatGPT، Claude' }) === '۳ مدل انتخاب شده: ChatGPT، Claude، …',
    'D1 fa aiSelectedNames formats count + names');
  check(I18N.t('en', 'main.aiSelectedNames', { n: '3', names: 'ChatGPT, Claude' }) === '3 models selected: ChatGPT, Claude, …',
    'D2 en aiSelectedNames formats count + names');
  check(I18N.t('fa', 'main.aiNoneSelected') === 'مدل‌ها را انتخاب کنید', 'D3 fa aiNoneSelected');
  check(I18N.t('en', 'main.aiNoneSelected') === 'Choose models', 'D4 en aiNoneSelected');
  check(I18N.errText({ errorKey: 'input-not-cleared' }, 'en') === 'Could not clear the message box',
    'D5 errText resolves input-not-cleared in en');
  check(I18N.errText({ errorKey: 'input-not-cleared' }, 'fa') === 'کادر پیام خالی نشد',
    'D6 errText resolves input-not-cleared in fa');
  check(I18N.errText({ error: 'کادر پیام خالی نشد' }, 'en') === 'Could not clear the message box',
    'D7 stored Persian clear error translates to en');
  check(I18N.t('fa', 'app.version') === '۰٫۲٫۶' && I18N.t('en', 'app.version') === '0.2.6',
    'D8 version strings are 0.2.6');

  console.log('PART D OK');
  console.log('V025 OK —', n, 'checks');
})().catch((e) => { console.error('V025 FAILED:', e); process.exit(1); });
