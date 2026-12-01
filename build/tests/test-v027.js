/* Tests for v0.2.7: the floating window is the ONLY panel window.
 *
 * What the user reported (2026-12-01): the pop-out button lived only in
 * the menu, and pressing it left the side panel open next to the new
 * floating window — two panel windows at once.
 * The fix:
 *   1. A pop-out button now sits in the header corner of the main form
 *      (next to the menu button), doing the same thing as the menu item.
 *   2. Popping out closes the side panel (window.close() in sidepanel.js
 *      after a successful council:popout), so only the floating window
 *      stays open.
 *   3. The floating window opens as sidepanel.html?floating=1; the panel
 *      hides both pop-out controls there (body.floating-mode).
 *   4. Opening the side panel while a floating window is open closes the
 *      floating window (council:closeFloating on panel init), so the
 *      panel is the only one. The background remembers the floating
 *      window id in storage so it survives a service-worker restart,
 *      and a stale id (window already closed by hand) is forgotten.
 * Run: node tests/test-v027.js  (from build/)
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
  const removedWindows = [];
  let nextWindowId = 500;
  let createThrows = false;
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
      sendMessage: (tabId, msg, cb) => { if (typeof cb === 'function') cb({ ok: true }); },
      remove: async () => {}
    },
    windows: {
      create: async (opts) => {
        if (createThrows) throw new Error('cannot create window');
        const windowId = nextWindowId++;
        createdWindows.push({
          windowId, url: opts.url, type: opts.type,
          left: opts.left, top: opts.top, width: opts.width, height: opts.height, focused: opts.focused
        });
        return { id: windowId, tabs: [{ id: 600 + windowId }] };
      },
      remove: async (id) => {
        const i = createdWindows.findIndex((w) => w.windowId === id);
        if (i < 0) throw new Error('No window with id: ' + id); // Chrome throws for a stale id
        createdWindows.splice(i, 1);
        removedWindows.push(id);
      }
    },
    scripting: { executeScript: async () => {} }
  };
  global.importScripts = () => {};

  const B = require('../../background.js');

  /* A1. Pop-out opens the panel in floating mode and remembers the id. */
  let res = await B.handlePanelMessage({ type: 'council:popout' });
  check(res && res.ok === true && res.windowId === 500, 'A1 popout succeeds with windowId 500');
  check(createdWindows.length === 1, 'A1 popout creates one window');
  check(createdWindows[0].url === 'chrome-extension://test/sidepanel.html?floating=1',
    'A1 popout URL carries ?floating=1');
  check(createdWindows[0].type === 'popup' && createdWindows[0].width === 420
    && createdWindows[0].height === 800 && createdWindows[0].focused === true,
    'A1 popout window is a focused 420x800 popup');
  check(store['council:floatingWindowId'] === 500, 'A1 floating window id is stored');

  /* A2. Popping out again closes the old floating window first. */
  res = await B.handlePanelMessage({ type: 'council:popout' });
  check(res && res.ok === true && res.windowId === 501, 'A2 second popout succeeds with windowId 501');
  check(removedWindows.indexOf(500) !== -1, 'A2 old floating window 500 was removed');
  check(createdWindows.length === 1 && createdWindows[0].windowId === 501,
    'A2 only the new floating window remains');
  check(store['council:floatingWindowId'] === 501, 'A2 stored id updated to 501');

  /* A3. closeFloating removes the window and forgets the id. */
  res = await B.handlePanelMessage({ type: 'council:closeFloating' });
  check(res && res.ok === true, 'A3 closeFloating succeeds');
  check(removedWindows.indexOf(501) !== -1, 'A3 floating window 501 was removed');
  check(store['council:floatingWindowId'] === undefined, 'A3 stored id is cleared');
  check(createdWindows.length === 0, 'A3 no floating window remains');

  /* A4. closeFloating with nothing open is a harmless no-op. */
  const removedBefore = removedWindows.length;
  res = await B.handlePanelMessage({ type: 'council:closeFloating' });
  check(res && res.ok === true, 'A4 closeFloating with nothing open succeeds');
  check(removedWindows.length === removedBefore, 'A4 no window removed when none is open');

  /* A5. A stale stored id (window closed by hand) is forgotten, not fatal. */
  store['council:floatingWindowId'] = 999;
  res = await B.handlePanelMessage({ type: 'council:closeFloating' });
  check(res && res.ok === true, 'A5 closeFloating with a stale id succeeds');
  check(store['council:floatingWindowId'] === undefined, 'A5 stale id is forgotten');

  /* A6. Pop-out failure (windows.create throws) reports ok:false. */
  createThrows = true;
  res = await B.handlePanelMessage({ type: 'council:popout' });
  check(res && res.ok === false, 'A6 failed popout reports ok:false');
  createThrows = false;
  check(createdWindows.length === 0, 'A6 no window was created on failure');

  console.log('PART A OK');

  /* ================= Part B/C: sidepanel.js ================= */
  class StubEl {
    constructor(tag) {
      this.tagName = (tag || 'div').toUpperCase();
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

  let byIdC, docListenersC, sentC, closedCount, alerts, popoutOk;
  function wirePanelChrome(search) {
    byIdC = {};
    docListenersC = {};
    sentC = [];
    closedCount = 0;
    alerts = [];
    popoutOk = true;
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
    global.window = {
      screen: { availWidth: 1600, availHeight: 900 },
      location: { search },
      close: () => { closedCount++; }
    };
    global.alert = (m) => { alerts.push(m); };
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
          else if (msg.type === 'council:popout') cb(popoutOk ? { ok: true, windowId: 501 } : { ok: false, error: 'err.generic' });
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
  }
  const $c = (id) => global.document.getElementById(id);

  /* ---- Panel mode (plain side panel, no query string) ---- */
  wirePanelChrome('');
  require('../../sidepanel.js');
  await sleep(100); // let init() settle

  check(sentC.some((m) => m.type === 'council:closeFloating'),
    'B1 panel init asks the background to close any floating window');
  check(global.document.body.classList.contains('floating-mode') === false,
    'B2 panel mode does not mark the body floating-mode');

  /* B3. The corner button pops out and closes this panel. */
  const sentBeforeB3 = sentC.length;
  $c('popoutCornerBtn').fire('click');
  await sleep(50);
  check(sentC.slice(sentBeforeB3).some((m) => m.type === 'council:popout'),
    'B3 corner button sends council:popout');
  check(closedCount === 1, 'B3 panel closes itself after a successful pop-out');

  /* B4. The menu item does the same. */
  closedCount = 0;
  const sentBeforeB4 = sentC.length;
  $c('popoutBtn').fire('click');
  await sleep(50);
  check(sentC.slice(sentBeforeB4).some((m) => m.type === 'council:popout'),
    'B4 menu item sends council:popout');
  check(closedCount === 1, 'B4 panel closes itself after a menu pop-out');

  /* B5. A failed pop-out shows an error and does NOT close the panel. */
  popoutOk = false;
  closedCount = 0;
  const alertsBefore = alerts.length;
  $c('popoutCornerBtn').fire('click');
  await sleep(50);
  check(alerts.length === alertsBefore + 1, 'B5 failed pop-out shows an error');
  check(closedCount === 0, 'B5 panel stays open when the pop-out fails');
  popoutOk = true;

  console.log('PART B OK');

  /* ---- Floating mode (sidepanel.html?floating=1) ---- */
  delete require.cache[require.resolve('../../sidepanel.js')];
  wirePanelChrome('?floating=1');
  require('../../sidepanel.js');
  await sleep(100); // let init() settle

  check(global.document.body.classList.contains('floating-mode') === true,
    'C1 floating mode marks the body floating-mode (pop-out controls hide)');
  check(sentC.some((m) => m.type === 'council:closeFloating') === false,
    'C2 floating window does not ask to close itself');

  console.log('PART C OK');

  /* ================= Part D: static wiring + version ================= */
  const html = fs.readFileSync(__dirname + '/../../sidepanel.html', 'utf8');
  const css = fs.readFileSync(__dirname + '/../../sidepanel.css', 'utf8');
  const bgSrc = fs.readFileSync(__dirname + '/../../background.js', 'utf8');
  const panelSrc = fs.readFileSync(__dirname + '/../../sidepanel.js', 'utf8');
  const manifest = JSON.parse(fs.readFileSync(__dirname + '/../../manifest.json', 'utf8'));

  check(html.indexOf('id="popoutCornerBtn"') !== -1, 'D1 header has the popoutCornerBtn button');
  check(html.indexOf('class="header-actions"') !== -1, 'D2 header buttons sit in a header-actions row');
  check(css.indexOf('body.floating-mode #popoutCornerBtn') !== -1,
    'D3 CSS hides the corner button in floating mode');
  check(css.indexOf('body.floating-mode #popoutBtn') !== -1,
    'D4 CSS hides the menu pop-out item in floating mode');
  check(bgSrc.indexOf('sidepanel.html?floating=1') !== -1,
    'D5 background opens the floating window with ?floating=1');
  check(panelSrc.indexOf('window.close()') !== -1,
    'D6 panel closes itself after popping out');
  check(manifest.version === '0.2.8', 'D7 manifest version is 0.2.8');
  check(I18N.t('fa', 'app.version') === '۰٫۲٫۸', 'D8 fa app.version is ۰٫۲٫۸');
  check(I18N.t('en', 'app.version') === '0.2.8', 'D9 en app.version is 0.2.8');

  console.log('V027 OK —', n, 'checks');
})().catch((e) => { console.error('V027 FAILED:', e); process.exit(1); });
