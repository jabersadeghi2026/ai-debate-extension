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
  querySelector: (sel) => containerMap[sel] || null,
  querySelectorAll: (sel) => selectorMap[sel] || [],
  body: { innerText: '' }
};
global.window = { location: { hostname: 'chat.qwen.ai' } };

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

console.log('EXTRACTION OK —', n, 'checks');
