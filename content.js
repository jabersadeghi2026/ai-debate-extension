/* content.js — runs inside each AI site's tab.
 *
 * Talks to the background service worker:
 *   council:ping           -> { ok, adapterId }
 *   council:readiness      -> { loggedIn, inputFound, inputEnabled, error }
 *   council:send           -> { text, jobId, timeoutMs } — types the prompt,
 *                             clicks send, waits for the answer to finish,
 *                             replies { text, chars, durationMs }
 *   council:getText        -> current last-answer text (for force-done)
 *   council:testSelectors  -> per-field report of which selector matched
 *   council:abort          -> stop the current wait
 *
 * Progress is streamed with chrome.runtime.sendMessage
 * ({ type: 'council:progress', jobId, chars }).
 *
 * The adapter config comes from adapters.js (global AI_ADAPTERS); user
 * overrides from chrome.storage.local ('adapterOverrides') are merged on
 * load and whenever storage changes.
 */

(function () {
  'use strict';

  let adapters = typeof AI_ADAPTERS !== 'undefined' ? AI_ADAPTERS : [];
  let adapter = null;
  let currentJob = null; // { jobId, abort, timer }

  function pickAdapter() {
    if (typeof getAdapterForHost === 'function') {
      adapter = getAdapterForHost(window.location.hostname);
    }
    return adapter;
  }

  function loadOverrides() {
    try {
      chrome.storage.local.get(['adapterOverrides'], (res) => {
        if (res && res.adapterOverrides && typeof applyAdapterOverrides === 'function') {
          adapters = applyAdapterOverrides(res.adapterOverrides);
          pickAdapter();
        }
      });
    } catch (e) { /* storage unavailable; use built-ins */ }
  }

  function isVisible(el) {
    if (!el) return false;
    if (el.offsetParent !== null) return true;
    const r = el.getClientRects();
    return r && r.length > 0 && (el.offsetWidth > 0 || el.offsetHeight > 0);
  }

  /* First visible element matching any selector in the list. */
  function findFirst(selectors) {
    for (const sel of selectors || []) {
      let el = null;
      try { el = document.querySelector(sel); } catch (e) { continue; }
      if (el && isVisible(el)) return { el, selector: sel };
    }
    return { el: null, selector: null };
  }

  /* Generic fallback: the largest visible contenteditable or textbox. */
  function findInputFallback() {
    const cands = Array.from(document.querySelectorAll(
      'div[contenteditable="true"], textarea, input[type="text"], input:not([type])'
    )).filter(isVisible);
    if (!cands.length) return { el: null, selector: null };
    cands.sort((a, b) => (b.offsetWidth * b.offsetHeight) - (a.offsetWidth * a.offsetHeight));
    return { el: cands[0], selector: '(fallback: largest editable)' };
  }

  function findInput() {
    if (!adapter) return { el: null, selector: null };
    const hit = findFirst(adapter.input);
    if (hit.el) return hit;
    return findInputFallback();
  }

  /* UI chrome that must never count as an answer: a very short text, a bare
   * time on its own (e.g. "10:45pm", "22:45"), or a lone model/mode label
   * ("Auto", "Fast"). Real answers are longer, multi-word texts. */
  /* Minimum answer length (v1.1.0): configurable from settings
   * (default 30). The background sends it with every send / selector
   * test / discovery message; tests pass it as the second argument. */
  let minAnswerChars = 30;

  function isJunkAnswerText(text, min) {
    const t = String(text || '').trim();
    const m = (typeof min === 'number' && isFinite(min)) ? min : minAnswerChars;
    if (t.length < m) return true;
    if (!/\s/.test(t)) return true; // single token: a label, not an answer
    if (/^\d{1,2}:\d{2}(:\d{2})?\s*([AaPp][Mm])?$/.test(t)) return true;
    return false;
  }

  /* Last assistant answer element. First selector whose visible matches
   * survive the junk filter wins; when every match of a selector is junk,
   * the next selector is tried. Falls back to the last large text block
   * inside the answer container (or <main>). */
  function findAnswerSelector() {
    if (!adapter) return { elements: [], selector: null };
    for (const sel of adapter.answerItem || []) {
      let list = [];
      try { list = Array.from(document.querySelectorAll(sel)); } catch (e) { continue; }
      const visible = list.filter((el) => isVisible(el) && (el.innerText || '').trim().length > 0);
      const kept = visible.filter((el) => !isJunkAnswerText(el.innerText));
      if (kept.length) return { elements: kept, selector: sel };
    }
    return { elements: [], selector: null };
  }

  function findAnswerElements() {
    return findAnswerSelector().elements;
  }

  function lastAnswerText() {
    const items = findAnswerElements();
    if (items.length) return (items[items.length - 1].innerText || '').trim();
    // Fallback: last sizeable text block in the container.
    for (const sel of (adapter && adapter.answerContainer) || ['main']) {
      let root = null;
      try { root = document.querySelector(sel); } catch (e) { continue; }
      if (!root) continue;
      const blocks = Array.from(root.querySelectorAll('div, article, section'))
        .filter((el) => isVisible(el) && (el.innerText || '').trim().length > 120);
      if (blocks.length) return (blocks[blocks.length - 1].innerText || '').trim();
    }
    return '';
  }

  function isGenerating() {
    if (!adapter) return false;
    for (const sel of adapter.stopButton || []) {
      let el = null;
      try { el = document.querySelector(sel); } catch (e) { continue; }
      if (el && isVisible(el)) return true;
    }
    return false;
  }

  function pageHasText(needles) {
    const bodyText = (document.body && document.body.innerText) || '';
    for (const n of needles || []) {
      if (n && bodyText.indexOf(n) !== -1) return n;
    }
    return null;
  }

  function checkReadiness() {
    if (!adapter) {
      return { ok: false, loggedIn: false, inputFound: false, inputEnabled: false, error: 'این سایت پشتیبانی نمی‌شود', adapterId: null };
    }
    const input = findInput();
    const loginHit = findFirst(adapter.loginOut || []);
    const loginTextHit = pageHasText(adapter.loginText || []);
    const loggedIn = !loginHit.el && !loginTextHit && !!input.el;
    let error = null;
    if (!input.el) {
      error = pageHasText(adapter.errorTexts || []) || (loginTextHit ? 'لاگین انجام نشده' : 'کادر پیام پیدا نشد');
    }
    const inputEnabled = !!input.el && !input.el.disabled;
    return {
      ok: loggedIn && !!input.el && inputEnabled && !error,
      loggedIn,
      inputFound: !!input.el,
      inputEnabled,
      error,
      adapterId: adapter.id,
      matchedInput: input.selector
    };
  }

  /* Read back what an input/composer currently holds. */
  function readInputText(el) {
    if (!el) return '';
    if (el.tagName === 'TEXTAREA' || el.tagName === 'INPUT') return el.value || '';
    return el.innerText || el.textContent || '';
  }

  /* Is the composer really empty? An editor holding only Quill's
   * restored <p><br></p> shell, whitespace, or zero-width characters
   * counts as empty. textContent (not innerText) is used: innerText
   * needs layout, and trim() does not strip zero-width characters. */
  function isInputEmpty(el) {
    if (!el) return true;
    let t = '';
    if (el.tagName === 'TEXTAREA' || el.tagName === 'INPUT') t = el.value || '';
    else t = el.textContent || '';
    return String(t).replace(/[\s\u200B-\u200D\uFEFF\u00A0]/g, '') === '';
  }

  /* Did the text actually land in the input? Some editors (Grok's
   * composer) swallow a plain value assignment, so a silent failure
   * here used to leave the debate waiting 300s for an answer to a
   * message that was never sent. */
  function inputHasText(el, text) {
    const cur = String(readInputText(el) || '').trim();
    const want = String(text || '').trim();
    if (!cur || !want) return false;
    return cur.indexOf(want.slice(0, 30)) !== -1 || want.indexOf(cur) !== -1;
  }

  function dispatchInputEvent(el) {
    try {
      if (typeof InputEvent !== 'undefined') {
        el.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText' }));
      } else if (typeof Event !== 'undefined') {
        el.dispatchEvent(new Event('input', { bubbles: true }));
      }
    } catch (e) { /* ignore */ }
  }

  /* React-style editors ignore a plain `el.value = x`; the framework
   * only notices when its own native setter is used. */
  function setNativeValue(el, text) {
    try {
      const proto = el.tagName === 'TEXTAREA'
        ? (typeof window !== 'undefined' && window.HTMLTextAreaElement ? window.HTMLTextAreaElement.prototype : null)
        : (typeof window !== 'undefined' && window.HTMLInputElement ? window.HTMLInputElement.prototype : null);
      const desc = proto && Object.getOwnPropertyDescriptor(proto, 'value');
      if (desc && desc.set) { desc.set.call(el, text); return true; }
    } catch (e) { /* fall through */ }
    try { el.value = text; return true; } catch (e) { return false; }
  }

  /* Insert text into a contenteditable by replacing its current
   * selection (select-all first, so a stale prompt is REPLACED, not
   * appended to). Retried once after a re-focus. Rich editors own their
   * DOM: for Quill (Gemini) the textContent fallback is FORBIDDEN — a
   * direct DOM write corrupts Quill's internal model, after which
   * insertText silently fails and foreign text is reverted (the v0.2.5
   * Gemini regression). Plain editables keep the textContent fallback. */
  function setEditableText(el, text) {
    const isQuill = !!(el.classList && el.classList.contains && el.classList.contains('ql-editor'));
    for (let attempt = 0; attempt < 2; attempt++) {
      try { if (el.focus) el.focus(); } catch (e) { /* ignore */ }
      try {
        const sel = (typeof window !== 'undefined' && window.getSelection) ? window.getSelection() : null;
        if (sel && sel.selectAllChildren) sel.selectAllChildren(el);
        if (typeof document !== 'undefined' && document.execCommand) {
          if (document.execCommand('insertText', false, text)) return true;
        }
      } catch (e) { /* fall through to the retry / fallback */ }
    }
    if (isQuill) return false;
    try {
      el.textContent = text;
      dispatchInputEvent(el);
      return true;
    } catch (e) { return false; }
  }

  /* Set the text and verify it stuck; tries the framework-friendly
   * methods in order. Returns true only when the input really holds
   * the text. (The contenteditable fallbacks live in setEditableText,
   * which knows which editors must never get a direct DOM write.) */
  function setInputValueVerified(el, text) {
    if (!el) return false;
    if (el.tagName === 'TEXTAREA' || el.tagName === 'INPUT') {
      if (setNativeValue(el, text)) {
        dispatchInputEvent(el);
        if (inputHasText(el, text)) return true;
      }
      return inputHasText(el, text);
    }
    if (setEditableText(el, text) && inputHasText(el, text)) return true;
    return inputHasText(el, text);
  }

  /* Clear a composer completely. Textarea/input: select-all + delete (a
   * genuine user edit the framework sees), then the native setter to ''
   * with a single input event. Never assign el.value directly: that
   * bypasses/desyncs a controlled component's value tracker, so the
   * next native-set insert can be silently reverted. Contenteditable:
   * select-all + delete ONLY — rich editors (Quill) own their DOM, and
   * wiping textContent directly corrupts their internal model (the
   * v0.2.5 Gemini regression: the clear "succeeded", but every later
   * insert failed silently). */
  function clearTextInput(el) {
    try { if (el.focus) el.focus(); } catch (e) { /* ignore */ }
    try { if (el.select) el.select(); } catch (e) { /* ignore */ }
    try { if (typeof document !== 'undefined' && document.execCommand) document.execCommand('delete', false, null); } catch (e) { /* ignore */ }
    setNativeValue(el, '');
    dispatchInputEvent(el);
  }

  function clearEditable(el) {
    try { if (el.focus) el.focus(); } catch (e) { /* ignore */ }
    try {
      const sel = (typeof window !== 'undefined' && window.getSelection) ? window.getSelection() : null;
      if (sel && sel.selectAllChildren) sel.selectAllChildren(el);
    } catch (e) { /* ignore */ }
    try { if (typeof document !== 'undefined' && document.execCommand) document.execCommand('delete', false, null); } catch (e) { /* ignore */ }
    dispatchInputEvent(el);
  }

  function clearInput(el) {
    if (!el) return false;
    if (el.tagName === 'TEXTAREA' || el.tagName === 'INPUT') clearTextInput(el);
    else clearEditable(el);
    return true;
  }

  /* Clear the input and confirm it is really empty. Some sites restore
   * a draft a moment after the page loads (ChatGPT restores the previous
   * unsent draft in a fresh chat), so after each clear we wait briefly
   * and re-check; if the text came back we clear again, up to 3 tries.
   * The result is ADVISORY ONLY: sendPrompt never blocks on it (see
   * there) — a composer that cannot be cleared must not stop a debate. */
  async function clearInputVerified(el) {
    if (!el) return false;
    for (let attempt = 0; attempt < 3; attempt++) {
      clearInput(el);
      await sleep(300);
      if (isInputEmpty(el)) return true;
    }
    return false;
  }

  /* Every visible input that could be the composer, best first: the
   * adapter's selectors in order, then the largest editable on the
   * page. sendPrompt tries them until one really takes the text. */
  function findInputCandidates() {
    const out = [];
    const seen = new Set();
    const add = (el, selector) => {
      if (el && isVisible(el) && !seen.has(el)) { seen.add(el); out.push({ el, selector }); }
    };
    if (adapter) {
      for (const sel of adapter.input || []) {
        let list = [];
        try { list = Array.from(document.querySelectorAll(sel)); } catch (e) { continue; }
        for (const el of list) add(el, sel);
      }
    }
    const fb = findInputFallback();
    if (fb.el) add(fb.el, fb.selector);
    return out;
  }

  function clickSend() {
    if (!adapter) return false;
    const hit = findFirst(adapter.sendButton || []);
    if (hit.el && !hit.el.disabled) {
      hit.el.click();
      return true;
    }
    return false;
  }

  function pressEnter(el) {
    el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', bubbles: true, cancelable: true }));
    el.dispatchEvent(new KeyboardEvent('keyup', { key: 'Enter', code: 'Enter', bubbles: true, cancelable: true }));
  }

  function sleep(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  function postProgress(jobId, chars) {
    try {
      chrome.runtime.sendMessage({ type: 'council:progress', jobId, chars });
    } catch (e) { /* background may be asleep; harmless */ }
  }

  async function sendPrompt(text, jobId, timeoutMs, opts) {
    const startedAt = Date.now();
    const candidates = findInputCandidates();
    if (!candidates.length) {
      return { ok: false, error: 'کادر پیام پیدا نشد', errorKey: 'no-input' };
    }
    const clearFirst = !!(opts && opts.clearFirst);
    const baseline = lastAnswerText();
    const baselineCount = findAnswerElements().length;
    const wantHead = String(text || '').trim().slice(0, 30);

    // Try each candidate input until one really takes the text AND the
    // send goes through. When clearFirst is set (opening prompt of a new
    // debate), the composer is emptied first — a draft restored by the
    // site itself (e.g. ChatGPT in a fresh chat) must not survive into
    // the new debate. But clearing is BEST EFFORT ONLY: it must never
    // block the send. If an input cannot be cleared, the new prompt is
    // still inserted over the old text (select-all + replace in
    // setEditableText / the native setter), and the failure is only
    // recorded in clearFailed. v0.2.5 skipped unclearable inputs and
    // failed the whole debate with input-not-cleared — that was the
    // regression: a draft-restoring composer (DeepSeek) failed the clear
    // check, so its real input was abandoned and nothing was ever sent.
    // Likewise, an input that takes the text but whose send never
    // confirms was the wrong input — try the next candidate instead of
    // failing the whole debate.
    let input = null;
    let clearFailed = false;
    for (const cand of candidates) {
      if (clearFirst && !(await clearInputVerified(cand.el))) clearFailed = true;
      if (!setInputValueVerified(cand.el, text)) continue;
      let sent = clickSend();
      if (!sent) {
        // Many chats send on Enter when the button is hidden/disabled.
        pressEnter(cand.el);
        sent = true;
      }
      // Confirm the message really left the box (it cleared, or the
      // model started generating). If it did not, fail over to the next
      // candidate.
      let sendConfirmed = false;
      for (let i = 0; i < 12; i++) {
        await sleep(250);
        const cur = String(readInputText(cand.el) || '').trim();
        if (!cur || cur.indexOf(wantHead) === -1 || isGenerating()) { sendConfirmed = true; break; }
      }
      if (sendConfirmed) { input = cand; break; }
    }
    if (!input) {
      // The text never landed in any input, or no send went through:
      // fail fast with a clear error instead of waiting for an answer
      // that can never come.
      return { ok: false, error: 'پیام ارسال نشد', errorKey: 'send-failed', clearFailed };
    }

    const pollMs = (typeof ADAPTER_DEFAULTS !== 'undefined' ? ADAPTER_DEFAULTS.pollMs : 1000);
    const stablePolls = (typeof ADAPTER_DEFAULTS !== 'undefined' ? ADAPTER_DEFAULTS.stablePolls : 3);
    const timeout = timeoutMs || (typeof ADAPTER_DEFAULTS !== 'undefined' ? ADAPTER_DEFAULTS.timeoutMs : 300000);
    let stable = 0;
    let lastText = '';
    let lastLen = -1;

    while (Date.now() - startedAt < timeout) {
      if (currentJob && currentJob.jobId === jobId && currentJob.abort) {
        return { ok: false, error: 'متوقف شد', errorKey: 'aborted', text: lastAnswerText() };
      }
      const generating = isGenerating();
      const current = lastAnswerText();
      const count = findAnswerElements().length;
      if (current && current.length !== lastLen) {
        lastLen = current.length;
        lastText = current;
        stable = 0;
        postProgress(jobId, current.length);
      } else if (current) {
        stable++;
      }
      const changed = current && (current !== baseline || count > baselineCount);
      if (!generating && changed && stable >= stablePolls) {
        return { ok: true, text: current, chars: current.length, durationMs: Date.now() - startedAt, clearFailed };
      }
      await sleep(pollMs);
    }
    const finalText = lastAnswerText();
    if (finalText && finalText !== baseline) {
      return { ok: true, text: finalText, chars: finalText.length, durationMs: Date.now() - startedAt, timedOut: true, clearFailed };
    }
    return { ok: false, error: 'پاسخ نرسید (پایان زمان)', errorKey: 'timeout', text: finalText, clearFailed };
  }

  function testSelectors() {
    if (!adapter) return { ok: false, error: 'این سایت پشتیبانی نمی‌شود', fields: {} };
    const fields = {};
    const groups = {
      input: adapter.input,
      sendButton: adapter.sendButton,
      stopButton: adapter.stopButton,
      answerItem: adapter.answerItem,
      answerContainer: adapter.answerContainer,
      loginOut: adapter.loginOut
    };
    for (const [field, selectors] of Object.entries(groups)) {
      // answerItem reports the FILTERED result (after the junk filter),
      // not the raw match: a selector that only matches timestamps or
      // model labels counts as not found.
      if (field === 'answerItem') {
        const hit = findAnswerSelector();
        fields[field] = { matched: hit.selector, count: hit.elements.length };
        continue;
      }
      let matched = null;
      let count = 0;
      for (const sel of selectors || []) {
        let list = [];
        try { list = Array.from(document.querySelectorAll(sel)); } catch (e) { continue; }
        const visible = list.filter(isVisible);
        if (visible.length) {
          matched = sel;
          count = visible.length;
          break;
        }
      }
      fields[field] = { matched, count };
    }
    const fallback = findInputFallback();
    fields.inputFallback = { matched: fallback.selector, count: fallback.el ? 1 : 0 };
    return { ok: true, adapterId: adapter.id, fields };
  }

  /* ---------- automatic selector discovery ---------- */

  /* Build a specific, stable CSS selector for an element, preferring
   * stable attributes (data-testid, aria-label, id) over positional
   * selectors. Generated-looking class names (css-*, hashes) are
   * skipped: they change on every deploy. Returns null when nothing
   * usable exists. */
  function selectorFor(el) {
    try {
      if (!el || !el.tagName) return null;
      const tag = String(el.tagName).toLowerCase();
      const attr = (name) => { try { return el.getAttribute ? el.getAttribute(name) : null; } catch (e) { return null; } };
      const testid = attr('data-testid');
      if (testid) return tag + '[data-testid="' + String(testid).replace(/"/g, '\\"') + '"]';
      const aria = attr('aria-label');
      if (aria) return tag + '[aria-label="' + String(aria).replace(/"/g, '\\"') + '"]';
      const id = el.id;
      if (id && /^[A-Za-z][\w:.-]*$/.test(id)) {
        try { if (document.querySelectorAll('#' + id).length === 1) return '#' + id; } catch (e) { /* fall through */ }
      }
      const cls = (el.className && typeof el.className === 'string') ? el.className.split(/\s+/).filter(Boolean) : [];
      for (const c of cls) {
        if (!/^[\w-]+$/.test(c) || c.length > 40) continue;
        if (/^(css-|[a-z]{1,2}-[0-9a-f]{5,}|[0-9a-f]{6,}$)/i.test(c)) continue; // generated hash
        try { if (document.querySelectorAll(tag + '.' + c).length === 1) return tag + '.' + c; } catch (e) { /* next */ }
      }
      let node = el;
      for (let d = 0; d < 3 && node; d++) {
        const p = node.parentElement;
        if (!p) break;
        const pid = p.id;
        if (pid && /^[A-Za-z][\w:.-]*$/.test(pid)) {
          try { if (document.querySelectorAll('#' + pid + ' ' + tag).length >= 1) return '#' + pid + ' ' + tag; } catch (e) { /* next */ }
        }
        node = p;
      }
      return tag; // last resort: the tag itself
    } catch (e) { return null; }
  }

  function getAttr(el, name) {
    try { return el && el.getAttribute ? el.getAttribute(name) : null; } catch (e) { return null; }
  }

  /* Composer discovery: visible editables, scored by position (the
   * composer sits at the bottom), hint text, and size. */
  function discoverInput() {
    let cands = [];
    try {
      cands = Array.from(document.querySelectorAll(
        'div[contenteditable="true"], textarea, input[type="text"], input:not([type])'
      )).filter((el) => isVisible(el) && !el.disabled && getAttr(el, 'readonly') === null);
    } catch (e) { cands = []; }
    const H = (typeof window !== 'undefined' && window.innerHeight) || 900;
    const scored = cands.map((el) => {
      let score = 0;
      try {
        const r = el.getBoundingClientRect ? el.getBoundingClientRect() : null;
        if (r) {
          if (r.top > H * 0.55) score += 3;
          score += Math.min(2, Math.floor(((r.width || 0) * (r.height || 0)) / 20000));
        }
      } catch (e) { /* ignore */ }
      const hint = String(getAttr(el, 'placeholder') || getAttr(el, 'aria-label') || '').toLowerCase();
      if (/(message|prompt|ask|chat|type|write|send|سوال|پیام|بنویس)/.test(hint)) score += 3;
      if (el.tagName === 'TEXTAREA') score += 1;
      return { el, score };
    });
    scored.sort((a, b) => b.score - a.score);
    if (!scored.length) return { found: false, reason: 'no-input', count: 0 };
    const selector = selectorFor(scored[0].el);
    if (!selector) return { found: false, reason: 'no-selector', count: scored.length };
    return { selector, confidence: scored[0].score >= 4 ? 'high' : 'medium', score: scored[0].score, count: scored.length };
  }

  /* Send-button discovery: buttons in the composer's form (or its
   * closest container) that look like a send action. */
  function discoverSendButton(inputEl) {
    let scope = null;
    if (inputEl) {
      try {
        scope = inputEl.form ||
          (inputEl.closest ? inputEl.closest('form') : null) ||
          (inputEl.parentElement && inputEl.parentElement.parentElement) ||
          (typeof document !== 'undefined' ? document.body : null);
      } catch (e) { scope = null; }
    }
    let btns = [];
    try {
      btns = Array.from((scope || document).querySelectorAll('button, [role="button"], input[type="submit"]'))
        .filter((el) => isVisible(el) && !el.disabled);
    } catch (e) { btns = []; }
    const scored = btns.map((el) => {
      let score = 0;
      const label = String(getAttr(el, 'aria-label') || getAttr(el, 'title') || '') + ' ' +
        String((el.innerText || el.textContent || ''));
      if (/(send|submit|arrow|ارسال)/i.test(label)) score += 4;
      if (el.type === 'submit') score += 2;
      return { el, score };
    }).filter((c) => c.score > 0);
    scored.sort((a, b) => b.score - a.score);
    if (!scored.length) return { found: false, reason: 'no-send-button', count: btns.length };
    const selector = selectorFor(scored[0].el);
    if (!selector) return { found: false, reason: 'no-selector', count: btns.length };
    return { selector, confidence: scored[0].score >= 4 ? 'high' : 'medium', score: scored[0].score, count: btns.length };
  }

  /* Answer discovery: assistant message elements first (role
   * attributes), then the last large text block in <main>. When the
   * chat is empty there is nothing to discover. */
  function discoverAnswer() {
    let roleCands = [];
    try {
      roleCands = Array.from(document.querySelectorAll('[data-message-author-role="assistant"], [data-role="assistant"], article'))
        .filter((el) => isVisible(el) && (el.innerText || '').trim().length > 120);
    } catch (e) { roleCands = []; }
    if (roleCands.length) {
      const selector = selectorFor(roleCands[0]);
      if (selector) return { selector, confidence: 'high', count: roleCands.length };
    }
    let root = null;
    try { root = document.querySelector('main') || document.body; } catch (e) { root = null; }
    if (root) {
      let blocks = [];
      try {
        blocks = Array.from(root.querySelectorAll('div, article, section'))
          .filter((el) => isVisible(el) && (el.innerText || '').trim().length > 120);
      } catch (e) { blocks = []; }
      if (blocks.length) {
        const selector = selectorFor(blocks[blocks.length - 1]);
        if (selector) return { selector, confidence: 'medium', count: blocks.length };
      }
    }
    return { found: false, reason: 'no-messages', count: 0 };
  }

  /* The stop button only exists while an answer is generating, so it
   * can never be discovered from an idle page; the login selectors are
   * only needed while logged out. Both are reported, never guessed. */
  function discoverSelectors() {
    if (!adapter) return { ok: false, error: 'این سایت پشتیبانی نمی‌شود', adapterId: null };
    const input = findInput();
    const loginHit = findFirst(adapter.loginOut || []);
    const loginTextHit = pageHasText(adapter.loginText || []);
    const loggedIn = !loginHit.el && !loginTextHit && !!input.el;
    const inputDisc = discoverInput();
    let inputEl = input.el || null;
    if (inputDisc.selector) {
      try { inputEl = document.querySelector(inputDisc.selector) || inputEl; } catch (e) { /* keep the found input */ }
    }
    const sendDisc = discoverSendButton(inputEl);
    const answerDisc = discoverAnswer();
    let containerDisc = { found: false, reason: 'no-container' };
    try {
      if (document.querySelector('main')) containerDisc = { selector: 'main', confidence: 'medium' };
    } catch (e) { /* ignore */ }
    const shape = (d) => d.selector
      ? { selector: d.selector, confidence: d.confidence }
      : { found: false, reason: d.reason };
    return {
      ok: true,
      adapterId: adapter.id,
      loggedIn,
      fields: {
        input: shape(inputDisc),
        sendButton: shape(sendDisc),
        stopButton: { found: false, reason: 'not-generating' },
        answerItem: shape(answerDisc),
        answerContainer: shape(containerDisc),
        loginOut: { found: false, reason: 'not-needed' },
        loginText: { found: false, reason: 'not-needed' }
      },
      tried: {
        input: inputDisc.count || 0,
        sendButton: sendDisc.count || 0,
        answerItem: answerDisc.count || 0
      }
    };
  }

  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (!msg || typeof msg.type !== 'string' || !msg.type.startsWith('council:')) return false;
    if (!adapter) pickAdapter();
    if (typeof msg.minAnswerChars === 'number' && isFinite(msg.minAnswerChars) &&
        msg.minAnswerChars >= 0 && msg.minAnswerChars <= 200) {
      minAnswerChars = msg.minAnswerChars;
    }

    if (msg.type === 'council:ping') {
      sendResponse({ ok: true, adapterId: adapter ? adapter.id : null, url: window.location.href });
      return false;
    }
    if (msg.type === 'council:readiness') {
      sendResponse(checkReadiness());
      return false;
    }
    if (msg.type === 'council:getText') {
      sendResponse({ ok: true, text: lastAnswerText() });
      return false;
    }
    if (msg.type === 'council:testSelectors') {
      sendResponse(testSelectors());
      return false;
    }
    if (msg.type === 'council:discoverSelectors') {
      sendResponse(discoverSelectors());
      return false;
    }
    if (msg.type === 'council:abort') {
      if (currentJob) currentJob.abort = true;
      sendResponse({ ok: true });
      return false;
    }
    if (msg.type === 'council:clearInput') {
      // "New topic" cleanup: empty every composer candidate and report
      // which ones could not be cleared. Async (clearing verifies with
      // a settle delay), so the response goes out later.
      (async () => {
        const cands = findInputCandidates();
        let cleared = 0;
        const failed = [];
        for (const cand of cands) {
          if (await clearInputVerified(cand.el)) cleared++;
          else failed.push(cand.selector);
        }
        sendResponse({ ok: cleared > 0 && failed.length === 0, cleared, failed });
      })();
      return true;
    }
    if (msg.type === 'council:send') {
      const jobId = msg.jobId || ('job-' + Date.now());
      currentJob = { jobId, abort: false };
      sendPrompt(String(msg.text || ''), jobId, msg.timeoutMs, { clearFirst: !!msg.clearFirst })
        .then((result) => {
          if (currentJob && currentJob.jobId === jobId) currentJob = null;
          try {
            chrome.runtime.sendMessage(Object.assign({ type: 'council:answer', jobId }, result));
          } catch (e) { /* ignore */ }
          sendResponse(Object.assign({ jobId }, result));
        })
        .catch((err) => {
          sendResponse({ ok: false, error: 'خطای داخلی: ' + (err && err.message), errorKey: 'internal' });
        });
      return true; // async response
    }
    return false;
  });

  loadOverrides();
  pickAdapter();
  try {
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area === 'local' && changes.adapterOverrides) loadOverrides();
    });
  } catch (e) { /* ignore */ }

  /* Node export for unit tests (build/tests/test-extraction.js stubs
   * chrome/document/window before requiring this file). _setAdapterForTest
   * is only used by tests to inject a fake adapter. */
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = {
      isJunkAnswerText,
      _setMinAnswerCharsForTest: (v) => { minAnswerChars = v; },
      findAnswerSelector,
      findAnswerElements,
      lastAnswerText,
      readInputText,
      isInputEmpty,
      inputHasText,
      setInputValueVerified,
      clearInput,
      clearInputVerified,
      findInputCandidates,
      sendPrompt,
      selectorFor,
      discoverInput,
      discoverSendButton,
      discoverAnswer,
      discoverSelectors,
      _setAdapterForTest: (a) => { adapter = a; }
    };
  }
})();
