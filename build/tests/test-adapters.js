/* Unit tests for adapter configs.
 * Run: node tests/test-adapters.js  (from build/)
 */
const assert = require('assert');
const A = require('../../adapters.js');

let n = 0;
function check(cond, label) {
  n++;
  assert.ok(cond, label);
  console.log('ok', n, '-', label);
}

check(A.AI_ADAPTERS.length === 10, 'exactly 10 adapters');

const ids = new Set();
const hosts = new Set();
for (const a of A.AI_ADAPTERS) {
  check(!ids.has(a.id), a.id + ': id unique');
  ids.add(a.id);
  check(!hosts.has(a.host), a.host + ': host unique');
  hosts.add(a.host);
  check(typeof a.name === 'string' && a.name.length > 0, a.id + ': has name');
  check(/^https:\/\//.test(a.url), a.id + ': url is https');
  check(/^https:\/\//.test(a.newChatUrl), a.id + ': newChatUrl is https');
  for (const field of ['input', 'sendButton', 'stopButton', 'answerItem', 'answerContainer']) {
    check(Array.isArray(a[field]) && a[field].length > 0, a.id + ': ' + field + ' has candidates');
    for (const sel of a[field]) {
      check(typeof sel === 'string' && sel.length > 0, a.id + ': ' + field + ' selector is a non-empty string');
    }
  }
  check(Array.isArray(a.loginText), a.id + ': loginText is an array');
  check(Array.isArray(a.errorTexts), a.id + ': errorTexts is an array');
}

const expectedIds = ['chatgpt', 'claude', 'gemini', 'deepseek', 'grok', 'perplexity', 'copilot', 'metaai', 'mistral', 'qwen'];
for (const id of expectedIds) {
  check(ids.has(id), 'roster contains ' + id);
}

check(A.getAdapter('claude').host === 'claude.ai', 'getAdapter works');
check(A.getAdapterForHost('www.chatgpt.com').id === 'chatgpt', 'getAdapterForHost strips www');
check(A.getAdapterForHost('chat.deepseek.com').id === 'deepseek', 'getAdapterForHost deepseek');
check(A.getAdapterForHost('unknown.example') === null, 'unknown host returns null');

// Overrides merge: user selectors replace built-ins per field.
const merged = A.applyAdapterOverrides({
  chatgpt: { input: ['#my-input'], sendButton: [] }
});
const cg = merged.find((a) => a.id === 'chatgpt');
check(cg.input[0] === '#my-input', 'override replaces input selectors');
check(cg.sendButton.length > 0, 'empty override array does not wipe built-ins');
const cl = merged.find((a) => a.id === 'claude');
check(cl.input[0] === 'div.ProseMirror[contenteditable="true"]', 'other adapters untouched');

check(A.ADAPTER_DEFAULTS.timeoutMs === 300000, 'default timeout 300s');
check(A.ADAPTER_DEFAULTS.chunkChars === 3000, 'default chunk 3000 chars');

/* v0.2.2 selector fixes (live-tested by the user). */
const mistral = A.getAdapter('mistral');
check(mistral.answerItem[0] === 'div.prose', 'mistral answerItem starts with div.prose');
check(mistral.answerItem[1] === 'article', 'mistral answerItem second is article');
check(mistral.answerItem.includes('div[class*="message"]'), 'mistral keeps generic selector as last fallback');
const gemini = A.getAdapter('gemini');
check(gemini.loginOut.length === 0, 'gemini loginOut empty (accounts.google.com removed)');
check(!gemini.loginOut.some((s) => s.includes('accounts.google.com')), 'gemini has no accounts.google.com selector');
check(gemini.loginText.includes('Sign in'), 'gemini loginText still has Sign in');
check(gemini.input.length > 0, 'gemini input selectors untouched');
check(gemini.answerItem.length > 0, 'gemini answerItem selectors untouched');

console.log('ADAPTERS OK —', n, 'checks');
