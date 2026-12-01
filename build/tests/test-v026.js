/* Tests for v0.2.6: the v0.2.5 send regression is fixed — clearing an
 * input must never block sending.
 *
 * What broke in v0.2.5 (live test by the user: fact-check scenario,
 * Gemini + DeepSeek, readiness green for both, live monitor
 * "خطا: پیام ارسال نشد" for both): the opening prompt is sent with
 * clearFirst, and v0.2.5 SKIPPED any input whose clear could not be
 * verified, failing the whole debate with input-not-cleared. Two
 * confirmed mechanisms:
 *   1. Gemini (Quill): clearEditable wiped el.textContent directly,
 *      which corrupts Quill's internal model — every later insert
 *      silently fails and foreign text is reverted (send-failed after a
 *      "successful" clear).
 *   2. A draft-restoring composer (DeepSeek): the clear check never
 *      sees an empty box, so the real composer was abandoned and the
 *      text went nowhere.
 * The fix: clearing is best effort only (never skips a candidate);
 * insert replaces the old text via select-all; Quill never gets a
 * direct DOM write; textarea clearing uses the native setter only
 * (no direct el.value assignment, which desyncs React's tracker);
 * an input whose send does not confirm falls through to the next
 * candidate; the empty check uses textContent and treats <br> /
 * whitespace / zero-width characters as empty.
 * Run: node tests/test-v026.js  (from build/)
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
  let selectedEl = null;
  global.document = {
    querySelector: (sel) => (selectorMap[sel] && selectorMap[sel][0]) || null,
    querySelectorAll: (sel) => selectorMap[sel] || [],
    body: { innerText: '' },
    // Selection-aware execCommand: delete/insertText act on the element
    // the (fake) selection currently covers, like a real browser.
    execCommand: (cmd, _ui, value) => {
      if (cmd === 'delete' && selectedEl && typeof selectedEl._deleteSelection === 'function') { selectedEl._deleteSelection(); return true; }
      if (cmd === 'insertText' && selectedEl && typeof selectedEl._insertText === 'function') { return selectedEl._insertText(value); }
      return false;
    }
  };
  // The native value descriptor (what setNativeValue uses): writes the
  // DOM value only, bypassing a framework's instance-level tracker.
  const nativeDesc = {
    get() { return this._dom; },
    set(v) { this._dom = v; }
  };
  global.window = {
    location: { hostname: 'gemini.google.com' },
    getSelection: () => ({ selectAllChildren: (el) => { selectedEl = el; } }),
    HTMLTextAreaElement: { prototype: {} },
    HTMLInputElement: { prototype: {} }
  };
  Object.defineProperty(global.window.HTMLTextAreaElement.prototype, 'value', nativeDesc);
  Object.defineProperty(global.window.HTMLInputElement.prototype, 'value', nativeDesc);
  global.Event = class { constructor(type, opts) { this.type = type; this.bubbles = !!(opts && opts.bubbles); } };
  global.InputEvent = class extends global.Event { constructor(type, opts) { super(type, opts); this.inputType = opts && opts.inputType; } };
  global.KeyboardEvent = class extends global.Event { constructor(type, opts) { super(type, opts); this.key = opts && opts.key; this.code = opts && opts.code; } };

  const C = require('../../content.js');

  function fakeButton(clickFn) {
    return {
      offsetParent: {}, offsetWidth: 10, offsetHeight: 10,
      getClientRects: () => [{ width: 10, height: 10 }],
      disabled: false, click: clickFn || (() => {})
    };
  }
  function fakeEl(text) {
    return {
      offsetParent: {}, offsetWidth: 10, offsetHeight: 10,
      innerText: text, getClientRects: () => [{ width: 10, height: 10 }]
    };
  }
  function baseEl(tagName) {
    return {
      tagName,
      offsetParent: {}, offsetWidth: 10, offsetHeight: 10,
      getClientRects: () => [{ width: 10, height: 10 }],
      focus: () => {},
      dispatchEvent: () => true,
      disabled: false
    };
  }

  /* Quill-like editor (Gemini): the model is the source of truth. A
   * foreign textContent write corrupts it (Quill's observer reverts
   * foreign DOM edits); afterwards insertText silently fails.
   * execCommand delete / insertText go through the model and work —
   * unless broken. Options: draft (restore the old text once after a
   * clear), flakyInsert (first insertText fails, the retry succeeds). */
  function fakeQuill(initial, opts) {
    const o = opts || {};
    let model = initial || '';
    let broken = false;
    let restorePending = false;
    let restored = false;
    let insertTried = false;
    const el = baseEl('DIV');
    el.classList = { contains: (c) => c === 'ql-editor', add() {}, remove() {}, toggle() {} };
    Object.defineProperty(el, 'innerText', {
      get() {
        if (o.draft && restorePending && !restored) { restored = true; restorePending = false; model = initial; }
        return model === '' ? '\n' : model;
      }
    });
    Object.defineProperty(el, 'textContent', {
      get() {
        if (o.draft && restorePending && !restored) { restored = true; restorePending = false; model = initial; }
        return model;
      },
      set(_v) { broken = true; /* foreign write reverted; model unchanged */ }
    });
    el._deleteSelection = () => { model = ''; if (o.draft) restorePending = true; };
    el._insertText = (v) => {
      if (broken) return false;
      if (o.flakyInsert && !insertTried) { insertTried = true; return false; }
      model = v;
      return true;
    };
    el._isBroken = () => broken;
    return el;
  }

  /* Textarea fakes share the _dom model: the instance 'value' property
   * is the framework-level accessor, the prototype descriptor (native
   * setter) writes _dom directly. */
  function fakeTextarea(initial, opts) {
    const o = opts || {};
    const el = baseEl('TEXTAREA');
    el._dom = initial || '';
    el.select = () => {};
    el._deleteSelection = function () { this._dom = ''; };
    Object.defineProperty(el, 'value', {
      get() {
        if (o.draft && this._dom === '') this._dom = initial;
        return this._dom;
      },
      set(v) { this._dom = v; }
    });
    return el;
  }

  /* React-like controlled textarea: the instance setter updates the
   * framework tracker; the native setter writes _dom only; an input
   * event syncs the tracker/state from the DOM value. A direct
   * el.value assignment is counted, so the test can prove the new code
   * never does one. */
  function fakeReactTextarea(initial) {
    const el = baseEl('TEXTAREA');
    el._dom = initial || '';
    el._tracker = initial || '';
    el._state = initial || '';
    el._directAssigns = 0;
    el.select = () => {};
    el.dispatchEvent = function (ev) {
      if (ev && ev.type === 'input' && this._dom !== this._tracker) {
        this._state = this._dom;
        this._tracker = this._dom;
      }
      return true;
    };
    el._deleteSelection = function () { this._dom = ''; this._tracker = ''; this._state = ''; };
    Object.defineProperty(el, 'value', {
      get() { return this._dom; },
      set(v) { this._directAssigns++; this._dom = v; this._tracker = v; this._state = v; }
    });
    return el;
  }

  /* Plain contenteditable without execCommand support (no
   * _insertText/_deleteSelection): only the textContent fallback can
   * put text in it. */
  function fakePlainEditable(initial) {
    let text = initial || '';
    const el = baseEl('DIV');
    el.classList = { contains: () => false, add() {}, remove() {}, toggle() {} };
    Object.defineProperty(el, 'innerText', { get: () => text, set: (v) => { text = v; } });
    Object.defineProperty(el, 'textContent', { get: () => text, set: (v) => { text = v; } });
    el._clear = () => { text = ''; };
    el._getText = () => text;
    return el;
  }

  const geminiLike = {
    id: 'gemini',
    input: ['div.ql-editor[contenteditable="true"]'],
    sendButton: ['button.send-button'],
    stopButton: [],
    answerItem: ['div.model-response-text'],
    answerContainer: ['main']
  };
  const deepseekLike = {
    id: 'deepseek',
    input: ['textarea#chat-input'],
    sendButton: ['button[aria-label*="Send"]'],
    stopButton: [],
    answerItem: ['div.ds-message'],
    answerContainer: ['main']
  };

  /* A1. Gemini/Quill with a stale prompt, clearFirst: the clear must
   * not corrupt the editor, and the new prompt is sent. (This is the
   * exact live failure of v0.2.5.) */
  C._setAdapterForTest(geminiLike);
  let quill = fakeQuill(OLD_PROMPT);
  let clicks = 0;
  let sendBtn = fakeButton(() => {
    clicks++;
    quill._deleteSelection();
    selectorMap['div.model-response-text'] = [fakeEl(LONG_FA)];
  });
  selectorMap = { 'div.ql-editor[contenteditable="true"]': [quill], 'button.send-button': [sendBtn], 'div.model-response-text': [] };
  let res = await C.sendPrompt(NEW_PROMPT, 'job-A1', 300000, { clearFirst: true });
  check(res && res.ok === true && res.text === LONG_FA, 'A1 Quill stale prompt: send succeeds and returns the answer');
  check(quill._isBroken() === false, 'A1 Quill editor was not corrupted by the clear');
  check(clicks === 1, 'A1 send button clicked once');

  /* A2. Quill draft restored once after the first clear: the retry
   * clears it for good and the send goes through. */
  quill = fakeQuill(OLD_PROMPT, { draft: true });
  clicks = 0;
  sendBtn = fakeButton(() => {
    clicks++;
    quill._deleteSelection();
    selectorMap['div.model-response-text'] = [fakeEl(LONG_FA)];
  });
  selectorMap = { 'div.ql-editor[contenteditable="true"]': [quill], 'button.send-button': [sendBtn], 'div.model-response-text': [] };
  res = await C.sendPrompt(NEW_PROMPT, 'job-A2', 300000, { clearFirst: true });
  check(res && res.ok === true, 'A2 Quill restored draft: send succeeds after the retry clear');
  check(clicks === 1, 'A2 send button clicked once');

  /* A3. Quill insertText fails once (transient): the retry in
   * setEditableText succeeds. */
  quill = fakeQuill(OLD_PROMPT, { flakyInsert: true });
  clicks = 0;
  sendBtn = fakeButton(() => {
    clicks++;
    quill._deleteSelection();
    selectorMap['div.model-response-text'] = [fakeEl(LONG_FA)];
  });
  selectorMap = { 'div.ql-editor[contenteditable="true"]': [quill], 'button.send-button': [sendBtn], 'div.model-response-text': [] };
  res = await C.sendPrompt(NEW_PROMPT, 'job-A3', 300000, { clearFirst: true });
  check(res && res.ok === true, 'A3 Quill transient insert failure: retry succeeds and the send goes through');

  /* A4. Persistent-draft textarea (DeepSeek): the clear never sticks,
   * but the debate must still send (select-all replace) — never fail
   * with input-not-cleared. (The second live failure of v0.2.5.) */
  C._setAdapterForTest(deepseekLike);
  const drafty = fakeTextarea(OLD_PROMPT, { draft: true });
  check(await C.clearInputVerified(drafty) === false, 'A4 persistent draft: clearInputVerified still reports failure');
  clicks = 0;
  let capturedAtSend = null;
  const sendBtn4 = fakeButton(() => {
    clicks++;
    capturedAtSend = drafty.value;
    drafty._deleteSelection();
    selectorMap['div.ds-message'] = [fakeEl(LONG_FA)];
  });
  selectorMap = { 'textarea#chat-input': [drafty], 'button[aria-label*="Send"]': [sendBtn4], 'div.ds-message': [] };
  const t4 = Date.now();
  res = await C.sendPrompt(NEW_PROMPT, 'job-A4', 300000, { clearFirst: true });
  check(res && res.ok === true && res.text === LONG_FA, 'A4 persistent draft: send still succeeds');
  check(res && res.errorKey !== 'input-not-cleared', 'A4 no input-not-cleared failure');
  check(res && res.clearFailed === true, 'A4 the failed clear is recorded in clearFailed');
  check(capturedAtSend === NEW_PROMPT, 'A4 only the new prompt was in the box at send time');
  check(clicks === 1, 'A4 send button clicked once');
  check(Date.now() - t4 < 20000, 'A4 still fails/succeeds fast, not after the 300s timeout');

  /* A5. React-like controlled textarea: the new code never assigns
   * el.value directly (native setter only), and the send works. */
  const react = fakeReactTextarea(OLD_PROMPT);
  clicks = 0;
  const sendBtn5 = fakeButton(() => {
    clicks++;
    react._deleteSelection();
    selectorMap['div.ds-message'] = [fakeEl(LONG_FA)];
  });
  selectorMap = { 'textarea#chat-input': [react], 'button[aria-label*="Send"]': [sendBtn5], 'div.ds-message': [] };
  res = await C.sendPrompt(NEW_PROMPT, 'job-A5', 300000, { clearFirst: true });
  check(res && res.ok === true, 'A5 React textarea: send succeeds');
  check(react._directAssigns === 0, 'A5 no direct el.value assignment during clear+insert (native setter only)');
  check(react._state === '', 'A5 React state ends empty after the send');
  check(clicks === 1, 'A5 send button clicked once');

  /* A6. Wrong first candidate takes the text but its send never
   * confirms: fall through to the real input instead of failing. */
  C._setAdapterForTest({
    id: 'multi',
    input: ['div.wrong-input', 'div.real-input'],
    sendButton: ['button.send-button'],
    stopButton: [],
    answerItem: ['div.model-response-text'],
    answerContainer: ['main']
  });
  const wrong = fakePlainEditable(OLD_PROMPT);
  // Give the wrong one execCommand support so it really takes the text.
  wrong._deleteSelection = () => { wrong.textContent = ''; };
  wrong._insertText = (v) => { wrong.textContent = v; return true; };
  const real = fakePlainEditable('');
  real._deleteSelection = () => { real.textContent = ''; };
  real._insertText = (v) => { real.textContent = v; return true; };
  clicks = 0;
  const sendBtn6 = fakeButton(() => {
    clicks++;
    // The real send button only acts on the real composer.
    if (real.textContent === NEW_PROMPT) {
      real._deleteSelection();
      selectorMap['div.model-response-text'] = [fakeEl(LONG_FA)];
    }
  });
  selectorMap = {
    'div.wrong-input': [wrong], 'div.real-input': [real],
    'button.send-button': [sendBtn6], 'div.model-response-text': []
  };
  res = await C.sendPrompt(NEW_PROMPT, 'job-A6', 300000, { clearFirst: true });
  check(res && res.ok === true && res.text === LONG_FA, 'A6 wrong first candidate: falls through to the real input and sends');
  check(clicks === 2, 'A6 send button clicked once per candidate tried (wrong attempt + real attempt)');

  /* A7. Every candidate refuses the text: fast send-failed, never
   * input-not-cleared, even with clearFirst. The stuck input swallows
   * every write (its _dom accessor ignores sets), so neither the clear
   * nor the insert can land. */
  C._setAdapterForTest(deepseekLike);
  const stuck = baseEl('TEXTAREA');
  stuck.select = () => {};
  stuck._deleteSelection = function () { this._dom = ''; }; // swallowed
  Object.defineProperty(stuck, '_dom', {
    get: () => OLD_PROMPT,
    set: (_v) => { /* swallowed: the editor never takes a value */ },
    configurable: true
  });
  Object.defineProperty(stuck, 'value', {
    get() { return this._dom; },
    set(v) { this._dom = v; }
  });
  selectorMap = { 'textarea#chat-input': [stuck], 'button[aria-label*="Send"]': [fakeButton(() => {})], 'div.ds-message': [] };
  const t7 = Date.now();
  res = await C.sendPrompt(NEW_PROMPT, 'job-A7', 300000, { clearFirst: true });
  check(res && res.ok === false && res.errorKey === 'send-failed', 'A7 stuck input fails fast with send-failed, not input-not-cleared');
  check(Date.now() - t7 < 20000, 'A7 fails fast, not after the 300s timeout');

  /* A8. isInputEmpty: empty, whitespace, zero-width, and the Quill
   * <p><br></p> shell (innerText "\\n") all count as empty. */
  check(C.isInputEmpty(fakePlainEditable('')) === true, 'A8 empty string counts as empty');
  check(C.isInputEmpty(fakePlainEditable('   \n ')) === true, 'A8 whitespace only counts as empty');
  check(C.isInputEmpty(fakePlainEditable('﻿')) === true, 'A8 zero-width char only counts as empty');
  check(C.isInputEmpty(fakeQuill('')) === true, 'A8 Quill <p><br></p> shell counts as empty');
  check(C.isInputEmpty(fakePlainEditable('x')) === false, 'A8 real text does not count as empty');
  check(C.isInputEmpty(fakeTextarea('hello')) === false, 'A8 textarea with text does not count as empty');

  /* A9. Plain editable with no execCommand support at all: the
   * textContent fallback still takes the text, and a send with
   * clearFirst goes through even though the clear cannot work. */
  C._setAdapterForTest(geminiLike);
  const plain = fakePlainEditable(OLD_PROMPT);
  check(C.setInputValueVerified(plain, NEW_PROMPT) === true, 'A9 plain editable without execCommand takes the text via the fallback');
  check(plain._getText() === NEW_PROMPT, 'A9 the new prompt replaced the old text, not appended');
  const plain2 = fakePlainEditable(OLD_PROMPT);
  clicks = 0;
  const sendBtn9 = fakeButton(() => {
    clicks++;
    plain2._clear();
    selectorMap['div.model-response-text'] = [fakeEl(LONG_FA)];
  });
  selectorMap = { 'div.ql-editor[contenteditable="true"]': [plain2], 'button.send-button': [sendBtn9], 'div.model-response-text': [] };
  res = await C.sendPrompt(NEW_PROMPT, 'job-A9', 300000, { clearFirst: true });
  check(res && res.ok === true, 'A9 send with clearFirst succeeds even when the clear cannot work');
  check(res && res.clearFailed === true, 'A9 the failed clear is recorded in clearFailed');
  check(clicks === 1, 'A9 send button clicked once');

  console.log('PART A OK');

  /* ================= Part B: version + error keys ================= */
  const manifest = JSON.parse(fs.readFileSync(__dirname + '/../../manifest.json', 'utf8'));
  check(manifest.version === '0.2.8', 'B1 manifest version is 0.2.8');
  const I18N = require('../../i18n.js');
  check(I18N.t('fa', 'app.version') === '۰٫۲٫۸', 'B2 fa app.version is ۰٫۲٫۸');
  check(I18N.t('en', 'app.version') === '0.2.8', 'B3 en app.version is 0.2.8');
  check(I18N.errText({ errorKey: 'input-not-cleared' }, 'en') === 'Could not clear the message box',
    'B4 errText still resolves input-not-cleared in en (kept for old stored errors)');
  check(I18N.errText({ errorKey: 'input-not-cleared' }, 'fa') === 'کادر پیام خالی نشد',
    'B5 errText still resolves input-not-cleared in fa');

  console.log('PART B OK');
  console.log('V026 OK —', n, 'checks');
})().catch((e) => { console.error('V026 FAILED:', e); process.exit(1); });
