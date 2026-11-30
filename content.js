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
  function isJunkAnswerText(text) {
    const t = String(text || '').trim();
    if (t.length < 30) return true;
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

  function setInputValue(el, text) {
    el.focus();
    if (el.tagName === 'TEXTAREA' || el.tagName === 'INPUT') {
      const setter = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value').set;
      setter.call(el, text);
      el.dispatchEvent(new Event('input', { bubbles: true }));
      return true;
    }
    // contenteditable: use insertText so framework listeners fire.
    try {
      document.execCommand('selectAll', false, null);
      const ok = document.execCommand('insertText', false, text);
      if (ok) return true;
    } catch (e) { /* fall through */ }
    el.textContent = text;
    el.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: text }));
    return true;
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

  async function sendPrompt(text, jobId, timeoutMs) {
    const startedAt = Date.now();
    const input = findInput();
    if (!input.el) {
      return { ok: false, error: 'دکمه ارسال پیدا نشد', errorKey: 'no-input' };
    }
    const baseline = lastAnswerText();
    const baselineCount = findAnswerElements().length;

    setInputValue(input.el, text);
    await sleep(300);
    let sent = clickSend();
    if (!sent) {
      // Many chats send on Enter when the button is hidden/disabled.
      pressEnter(input.el);
      sent = true;
    }
    await sleep(800);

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
        return { ok: true, text: current, chars: current.length, durationMs: Date.now() - startedAt };
      }
      await sleep(pollMs);
    }
    const finalText = lastAnswerText();
    if (finalText && finalText !== baseline) {
      return { ok: true, text: finalText, chars: finalText.length, durationMs: Date.now() - startedAt, timedOut: true };
    }
    return { ok: false, error: 'پاسخ نرسید (پایان زمان)', errorKey: 'timeout', text: finalText };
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

  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (!msg || typeof msg.type !== 'string' || !msg.type.startsWith('council:')) return false;
    if (!adapter) pickAdapter();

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
    if (msg.type === 'council:abort') {
      if (currentJob) currentJob.abort = true;
      sendResponse({ ok: true });
      return false;
    }
    if (msg.type === 'council:send') {
      const jobId = msg.jobId || ('job-' + Date.now());
      currentJob = { jobId, abort: false };
      sendPrompt(String(msg.text || ''), jobId, msg.timeoutMs)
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
      findAnswerSelector,
      findAnswerElements,
      lastAnswerText,
      _setAdapterForTest: (a) => { adapter = a; }
    };
  }
})();
