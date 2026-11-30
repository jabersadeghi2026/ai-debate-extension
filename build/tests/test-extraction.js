/* Unit tests for the answer-extraction junk filter in content.js.
 * Run: node tests/test-extraction.js  (from build/)
 *
 * content.js is a browser IIFE, so chrome/document/window are stubbed
 * before requiring it; the module export at the end of content.js exposes
 * the pure filter plus the selector/fallback machinery for these tests.
 */
const assert = require('assert');

/* ---- minimal browser stubs (enough for content.js to load) ---- */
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
global.document = {
  querySelector: (sel) => containerMap[sel] || (selectorMap[sel] && selectorMap[sel][0]) || null,
  querySelectorAll: (sel) => selectorMap[sel] || [],
  body: { innerText: '' },
  execCommand: () => false
};
global.window = { location: { hostname: 'chat.qwen.ai' }, getSelection: () => ({ selectAllChildren: () => {} }) };
global.Event = class { constructor(type, opts) { this.type = type; this.bubbles = !!(opts && opts.bubbles); } };
global.InputEvent = class extends global.Event { constructor(type, opts) { super(type, opts); this.inputType = opts && opts.inputType; this.data = opts && opts.data; } };
global.KeyboardEvent = class extends global.Event { constructor(type, opts) { super(type, opts); this.key = opts && opts.key; this.code = opts && opts.code; } };

const C = require('../../content.js');

let n = 0;
function check(cond, label) {
  n++;
  assert.ok(cond, label);
  console.log('ok', n, '-', label);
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
function fakeContainer(blocks) {
  return { querySelectorAll: () => blocks };
}

const LONG_FA = 'الان شب است. بر اساس منطقه زمانی تهران، ساعت فعلی حدود ۲۲:۴۵ است و این یعنی پیش از نیمه‌شب دوشنبه است.';
const LONG_EN = 'It is night now. Based on the Tehran time zone, the current time is about 22:45, which is before midnight on Monday.';

/* 1. The junk filter rejects UI chrome. */
check(C.isJunkAnswerText('Auto') === true, 'Auto rejected');
check(C.isJunkAnswerText('Fast') === true, 'Fast rejected');
check(C.isJunkAnswerText('10:45pm') === true, '10:45pm rejected');
check(C.isJunkAnswerText('22:45') === true, '22:45 rejected');
check(C.isJunkAnswerText('10:45:30') === true, '10:45:30 rejected');
check(C.isJunkAnswerText('Qwen3.7-Plus') === true, 'lone model label rejected');
check(C.isJunkAnswerText('') === true, 'empty rejected');
check(C.isJunkAnswerText('   ') === true, 'whitespace-only rejected');
check(C.isJunkAnswerText('الان شب است.') === true, 'short real-looking text is rejected by the <30 rule');
check(C.isJunkAnswerText(LONG_FA) === false, 'long Persian answer kept');
check(C.isJunkAnswerText(LONG_EN) === false, 'long English answer kept');
check(C.isJunkAnswerText('ساعت فعلی حدود ۲۲:۴۵ است و الان در تهران شب است و هوا تاریک است.') === false, 'time inside a long sentence kept');

/* 2. Selector fall-through: when every match of a selector is junk, the
 * next selector is tried (Mistral case: timestamps on the first selector,
 * real answer on div.prose). */
const mistralLike = {
  id: 'mistral',
  answerItem: ['div[class*="message"]', 'div.prose', 'article'],
  answerContainer: ['main']
};
C._setAdapterForTest(mistralLike);
selectorMap = {
  'div[class*="message"]': [fakeEl('10:45pm'), fakeEl('10:46pm')],
  'div.prose': [fakeEl(LONG_FA)],
  'article': []
};
containerMap = {};
let hit = C.findAnswerSelector();
check(hit.selector === 'div.prose', 'all-junk first selector falls through to div.prose');
check(hit.elements.length === 1 && hit.elements[0].innerText === LONG_FA, 'filtered result is the real answer');
check(C.lastAnswerText() === LONG_FA, 'lastAnswerText returns the real answer, not the timestamp');

/* 3. Qwen case: the first selector mixes junk ("Auto") with the real
 * answer — the junk is dropped and the real answer survives. */
const qwenLike = {
  id: 'qwen',
  answerItem: ['div[class*="message"]', 'div[class*="response"]'],
  answerContainer: ['main']
};
C._setAdapterForTest(qwenLike);
selectorMap = {
  'div[class*="message"]': [fakeEl('Auto'), fakeEl(LONG_EN)],
  'div[class*="response"]': []
};
containerMap = {};
check(C.lastAnswerText() === LONG_EN, 'Qwen: Auto dropped, real answer kept');

/* 4. Everything junk -> container fallback (last block over 120 chars). */
selectorMap = {
  'div[class*="message"]': [fakeEl('Auto')],
  'div[class*="response"]': [fakeEl('10:49pm')]
};
containerMap = {
  main: fakeContainer([
    fakeEl('کوتاه'),
    fakeEl(LONG_FA + ' ' + LONG_EN)
  ])
};
check(C.lastAnswerText() === LONG_FA + ' ' + LONG_EN, 'all-junk falls back to last large block in container');

/* 5. Nothing anywhere -> empty string. */
selectorMap = {};
containerMap = { main: fakeContainer([fakeEl('کوتاه')]) };
check(C.lastAnswerText() === '', 'no usable text returns empty string');

/* 6. Verified send (v0.2.4): the prompt must really land in the input,
 * and the send must really happen — otherwise fail fast with
 * 'send-failed' instead of waiting 300s for an answer that can never
 * come (the Grok case). */
function fakeInput(opts) {
  const o = opts || {};
  let val = '';
  const el = {
    tagName: o.tagName || 'TEXTAREA',
    offsetParent: {},
    offsetWidth: 10,
    offsetHeight: 10,
    getClientRects: () => [{ width: 10, height: 10 }],
    focus: () => {},
    dispatchEvent: (ev) => { el._events = el._events || []; el._events.push(ev.type); return true; },
    click: o.click || (() => {}),
    disabled: false
  };
  if (o.stuck) {
    Object.defineProperty(el, 'value', { get: () => '', set: () => {} });
  } else {
    Object.defineProperty(el, 'value', { get: () => val, set: (v) => { val = v; } });
  }
  if (o.tagName === 'DIV') { el.innerText = ''; el.textContent = ''; }
  return el;
}
function fakeButton(clickFn) {
  return {
    offsetParent: {}, offsetWidth: 10, offsetHeight: 10,
    getClientRects: () => [{ width: 10, height: 10 }],
    disabled: false, click: clickFn || (() => {})
  };
}

(async () => {
  const grokLike = {
    id: 'grok',
    input: ['textarea'],
    sendButton: ['button[aria-label*="Send"]'],
    stopButton: [],
    answerItem: ['div.prose'],
    answerContainer: ['main']
  };
  C._setAdapterForTest(grokLike);
  const PROMPT = 'سوال تستی برای کاهش هزینه انرژی؟';

  // 6a. Input that never takes the text (Grok composer swallowing the
  // value) -> fast 'send-failed', not a 300s wait.
  check(C.setInputValueVerified(fakeInput({ stuck: true }), PROMPT) === false, 'stuck textarea is detected as not taking the text');
  check(C.setInputValueVerified(fakeInput({}), PROMPT) === true, 'working textarea takes the text');
  check(C.setInputValueVerified(fakeInput({ tagName: 'DIV' }), PROMPT) === true, 'contenteditable fallback (textContent) takes the text');
  selectorMap = { textarea: [fakeInput({ stuck: true })], 'div.prose': [] };
  containerMap = {};
  let t0 = Date.now();
  let res = await C.sendPrompt(PROMPT, 'job-6a', 300000);
  check(res && res.ok === false && res.errorKey === 'send-failed', 'stuck input fails fast with send-failed');
  check(Date.now() - t0 < 10000, 'stuck input fails in seconds, not after the 300s timeout');

  // 6b. No input at all -> 'no-input'.
  selectorMap = { textarea: [] };
  res = await C.sendPrompt(PROMPT, 'job-6b', 300000);
  check(res && res.ok === false && res.errorKey === 'no-input', 'no input gives no-input');

  // 6c. Input takes the text but the send button does nothing and the
  // box stays full -> fast 'send-failed'.
  selectorMap = {
    textarea: [fakeInput({})],
    'button[aria-label*="Send"]': [fakeButton()],
    'div.prose': []
  };
  containerMap = {};
  t0 = Date.now();
  res = await C.sendPrompt(PROMPT, 'job-6c', 300000);
  check(res && res.ok === false && res.errorKey === 'send-failed', 'unsent message fails fast with send-failed');
  check(Date.now() - t0 < 10000, 'unsent message fails in seconds');

  // 6d. Happy path still works: text lands, send clears the box, the
  // answer appears and stabilises.
  const working = fakeInput({});
  let answered = false;
  const sendBtn = fakeButton(() => {
    working.value = '';
    if (!answered) { answered = true; selectorMap['div.prose'] = [fakeEl(LONG_FA)]; }
  });
  selectorMap = { textarea: [working], 'button[aria-label*="Send"]': [sendBtn], 'div.prose': [] };
  containerMap = {};
  res = await C.sendPrompt(PROMPT, 'job-6d', 300000);
  check(res && res.ok === true && res.text === LONG_FA, 'working send returns the answer');

  console.log('EXTRACTION OK —', n, 'checks');
})().catch((e) => { console.error('EXTRACTION FAILED:', e); process.exit(1); });
