/* background.js — MV3 service worker: orchestrates the whole debate.
 *
 * Flow: panel sends council:start -> pre-flight readiness check (green/red
 * checklist) -> panel sends council:begin -> run phases -> synthesis ->
 * save result as 'lastDebate' -> panel shows download/print buttons.
 *
 * The worker can be terminated by Chrome mid-debate, so:
 *  - state is persisted to chrome.storage.local on every mutation,
 *  - every send is registered in state.pendingJobs; a 'council:answer'
 *    event from a content script can therefore be applied even after a
 *    worker restart (idempotent: jobId is recorded on the stored answer),
 *  - the side panel holds a long-lived Port while open, and a 1-minute
 *    alarm keeps the worker warm during a running debate.
 */

/* importScripts is a worker global; in Node (unit tests) the harness wires
 * the same globals before requiring this file. */
if (typeof importScripts === 'function') importScripts('adapters.js', 'scenarios.js', 'i18n.js');

const KEY_STATE = 'councilState';
const KEY_SCENARIOS = 'scenarios';
const KEY_SETTINGS = 'councilSettings';
const KEY_OVERRIDES = 'adapterOverrides';
const KEY_LAST = 'lastDebate';
const KEY_HISTORY = 'debateHistory';
const MAX_HISTORY = 10;
const KEY_PRESETS = 'councilPresets';
const KEY_FLOATING = 'council:floatingWindowId';

/* Built-in quick presets (v1.0.0): a saved combination of scenario,
 * participants, synthesiser and rounds override. The question is never
 * part of a preset — it is typed fresh for every debate. */
const BUILTIN_PRESETS = [
  { id: 'preset-decision', name: 'تصمیم فنی', nameEn: 'Technical decision', scenarioId: 'critique', participantIds: ['chatgpt', 'claude', 'gemini'], synthesizer: 'auto', roundsOverride: null },
  { id: 'preset-factcheck', name: 'بررسی ادعا', nameEn: 'Fact check', scenarioId: 'factcheck', participantIds: ['perplexity', 'chatgpt', 'gemini'], synthesizer: 'perplexity', roundsOverride: null },
  { id: 'preset-brainstorm', name: 'ایده‌یابی سریع', nameEn: 'Quick brainstorm', scenarioId: 'brainstorm', participantIds: ['chatgpt', 'gemini'], synthesizer: 'auto', roundsOverride: null },
  { id: 'preset-deep', name: 'تحلیل عمیق', nameEn: 'Deep analysis', scenarioId: 'deep', participantIds: ['claude', 'chatgpt', 'deepseek'], synthesizer: 'auto', roundsOverride: null }
];

/* Returns an error KEY or null when the preset is valid. */
function validatePreset(p) {
  if (!p || typeof p !== 'object') return 'err.preset.invalid';
  if (!p.id || !p.name || typeof p.name !== 'string' || !p.name.trim()) return 'err.preset.name';
  const recs = (scenarioRecords && scenarioRecords.length) ? scenarioRecords : cloneScenarios();
  if (!p.scenarioId || !recs.some((s) => s.id === p.scenarioId)) return 'err.preset.scenario';
  if (!Array.isArray(p.participantIds) || p.participantIds.length < 2 || p.participantIds.length > 4) return 'err.preset.participants';
  if (!p.participantIds.every((id) => getAdapter(id))) return 'err.preset.participants';
  if (p.synthesizer !== 'auto' && !getAdapter(p.synthesizer)) return 'err.preset.synthesizer';
  if (p.roundsOverride !== null && p.roundsOverride !== undefined &&
      !(p.roundsOverride >= 0 && p.roundsOverride <= 3)) return 'err.preset.rounds';
  return null;
}

async function loadCustomPresets() {
  try {
    const res = await chrome.storage.local.get([KEY_PRESETS]);
    return Array.isArray(res[KEY_PRESETS]) ? res[KEY_PRESETS] : [];
  } catch (e) {
    return [];
  }
}

let state = null;
/* Window id of the floating (pop-out) panel window, if open. Kept in
 * storage as well as memory so it survives a service-worker restart.
 * Only one panel window may exist at a time: opening the side panel
 * closes the floating window, and popping out closes the side panel. */
let floatingWindowId = null;
let settings = { font: 'B Nazanin', defaultSynthesizer: 'chatgpt', chunkChars: 3000, uiLang: 'fa', reportLang: 'ui', outputInstructions: null, notifyOnDone: true, answerLength: 'medium', comparisonTable: true, autoRetry: false, minAnswerChars: 30 };
/* True while a debate run loop is actually executing in this worker.
 * The stored state.status can stay 'running' after a worker restart
 * even though nothing is running; this flag tells resume apart. */
let debateRunning = false;
let scenarioRecords = null;
const pendingJobs = new Map(); // jobId -> { resolve, timer, aiId, phaseIndex }
/* Auto-retry (v1.1.0): one automatic retry per model+phase per run. */
const autoRetriedKeys = new Set();
/* Incremented on every "new topic" reset: in-flight work from the previous
 * debate (phase jobs, synthesis) checks the epoch and stops instead of
 * writing into the fresh state. */
let debateEpoch = 0;
let lastBroadcastAt = 0;
let saveTimer = null;

/* ---------- small helpers ---------- */

/* UI language for log messages and built-in prompts ('fa' default). */
function uiLang() {
  return (settings && settings.uiLang === 'en') ? 'en' : 'fa';
}

function timeStr(date) {
  try {
    return new Date(date).toLocaleTimeString(uiLang() === 'fa' ? 'fa-IR' : 'en-GB', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  } catch (e) {
    return new Date(date).toISOString();
  }
}

/* Log a message by i18n key (translated into the current UI language at
 * log time). Use logRaw only for messages that are already user text. */
function log(kind, aiId, key, vars) {
  if (!state) return;
  let message = key;
  try {
    if (typeof I18N !== 'undefined' && I18N) message = I18N.t(uiLang(), key, vars || {});
  } catch (e) { message = key; }
  state.log.push({ ts: Date.now(), time: timeStr(Date.now()), kind, aiId: aiId || null, message });
  if (state.log.length > 500) state.log = state.log.slice(-500);
}

function logRaw(kind, aiId, message) {
  if (!state) return;
  state.log.push({ ts: Date.now(), time: timeStr(Date.now()), kind, aiId: aiId || null, message });
  if (state.log.length > 500) state.log = state.log.slice(-500);
}

/* Normalise a thrown value for I18N.errText. */
function errObjOf(e) {
  return { error: (e && e.message) || '', errorParams: (e && e.errorParams) || {} };
}

function fmtN(n) {
  try {
    return (typeof I18N !== 'undefined' && I18N) ? I18N.fmtNum(n, uiLang()) : String(n);
  } catch (e) {
    return String(n);
  }
}

function errTextOf(obj) {
  try {
    return (typeof I18N !== 'undefined' && I18N) ? I18N.errText(obj, uiLang()) : ((obj && obj.error) || '');
  } catch (e) {
    return (obj && obj.error) || '';
  }
}

function scheduleSave() {
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    if (state) chrome.storage.local.set({ [KEY_STATE]: state }).catch(() => {});
  }, 400);
}

function saveNow() {
  if (state) chrome.storage.local.set({ [KEY_STATE]: state }).catch(() => {});
}

/* ---------- floating panel window ---------- */

/* Read the stored floating-window id into memory (survives worker restarts). */
async function getStoredFloatingWindowId() {
  if (floatingWindowId) return floatingWindowId;
  try {
    const res = await chrome.storage.local.get([KEY_FLOATING]);
    if (res && res[KEY_FLOATING]) { floatingWindowId = res[KEY_FLOATING]; return floatingWindowId; }
  } catch (e) { /* storage unavailable */ }
  return null;
}

async function forgetFloatingWindow() {
  floatingWindowId = null;
  try { await chrome.storage.local.remove([KEY_FLOATING]); } catch (e) { /* ignore */ }
}

/* Close the floating panel window, if one is open, and forget its id.
 * Removing an already-closed window throws and is ignored. */
async function closeFloatingWindow() {
  const id = await getStoredFloatingWindowId();
  if (!id) return false;
  try { await chrome.windows.remove(id); } catch (e) { /* already closed */ }
  await forgetFloatingWindow();
  return true;
}

/* ---------- debate history ---------- */

/* A finished debate, trimmed for storage: volatile tab/window/job
 * references and most of the log are dropped (the Word export, print
 * view and transcript only need the debate itself). */
function trimDebateForHistory(d) {
  if (!d) return null;
  const out = Object.assign({}, d);
  delete out.tabs;
  delete out.windows;
  delete out.pendingJobs;
  delete out.resetForNewTopic;
  if (Array.isArray(out.log)) out.log = out.log.slice(-100);
  return out;
}

/* Newest first, capped at MAX_HISTORY; re-saving the same debate id
 * (e.g. after retrying the synthesis) replaces it instead of doubling. */
async function saveToHistory(d) {
  try {
    const entry = trimDebateForHistory(d);
    if (!entry || !entry.id) return;
    const res = await chrome.storage.local.get([KEY_HISTORY]);
    const list = Array.isArray(res[KEY_HISTORY]) ? res[KEY_HISTORY] : [];
    const record = { id: entry.id, debate: entry, savedAt: Date.now() };
    const ix = list.findIndex((e) => e && e.id === entry.id);
    if (ix >= 0) list[ix] = record;
    else list.unshift(record);
    await chrome.storage.local.set({ [KEY_HISTORY]: list.slice(0, MAX_HISTORY) });
  } catch (e) { /* history is best-effort */ }
}

/* ---------- completion notification ---------- */

function notifyDebateDone() {
  try {
    if (settings && settings.notifyOnDone === false) return;
    if (!state || (state.status !== 'done' && state.status !== 'error')) return;
    if (typeof chrome === 'undefined' || !chrome.notifications || !chrome.notifications.create) return;
    const lang = uiLang();
    const q = String(state.question || '').slice(0, 80);
    const message = state.status === 'done'
      ? I18N.t(lang, 'notif.done', { question: q })
      : I18N.t(lang, 'notif.failed', { question: q });
    chrome.notifications.create('council-done', {
      type: 'basic',
      iconUrl: 'icons/icon128.png',
      title: I18N.t(lang, 'app.name'),
      message,
      priority: 0
    });
  } catch (e) { /* notifications are best-effort */ }
}

function broadcast(force) {
  const now = Date.now();
  if (!force && now - lastBroadcastAt < 1500) return;
  lastBroadcastAt = now;
  try {
    chrome.runtime.sendMessage({ type: 'council:state', state }).catch(() => {});
  } catch (e) { /* no panel listening */ }
}

async function ensureState() {
  if (state) return state;
  const res = await chrome.storage.local.get([KEY_STATE, KEY_SETTINGS, KEY_SCENARIOS]);
  if (res[KEY_STATE]) state = res[KEY_STATE];
  if (res[KEY_SETTINGS]) settings = Object.assign(settings, res[KEY_SETTINGS]);
  if (res[KEY_SCENARIOS]) scenarioRecords = res[KEY_SCENARIOS];
  return state;
}

function getScenarioRecord(id) {
  const list = scenarioRecords || cloneScenarios();
  return list.find((s) => s.id === id) || list[0];
}

async function loadScenarioRecords() {
  const res = await chrome.storage.local.get([KEY_SCENARIOS]);
  scenarioRecords = res[KEY_SCENARIOS] && res[KEY_SCENARIOS].length
    ? res[KEY_SCENARIOS]
    : cloneScenarios();
  return scenarioRecords;
}

function adapterName(aiId) {
  const a = getAdapter(aiId);
  return a ? a.name : aiId;
}

/* Output instruction appended to content prompts (opening, respond,
 * synthesis) in the debate language. Absent setting -> built-in default;
 * an empty string set by the user -> nothing appended. Never used for the
 * vote prompt (there only a number is asked for). The answer-length
 * instruction (short/long from the output settings) is appended after
 * it; 'medium' adds nothing. */
function currentOutputInstruction() {
  const lang = (state && state.debateLang) || uiLang();
  let out = '';
  try {
    if (typeof outputInstructionFor === 'function') {
      out = outputInstructionFor(lang, settings.outputInstructions);
    }
  } catch (e) { /* fall through */ }
  try {
    if (typeof lengthInstructionFor === 'function') {
      const li = lengthInstructionFor(lang, settings.answerLength);
      if (li) out = out ? out + '\n\n' + li : li;
    }
  } catch (e) { /* fall through */ }
  return out;
}

/* Manual pause (v1.0.0): while state.paused is set, the run loop waits
 * between phases (and before synthesis) until the user resumes or the
 * debate is stopped/reset. The waiter is resolved by resume, stop and
 * reset alike, so a paused debate can never hang the loop. */
let pauseWaiter = null;

function waitWhilePaused() {
  if (!state || !state.paused) return Promise.resolve();
  return new Promise((resolve) => { pauseWaiter = { resolve }; });
}

function releasePause() {
  if (pauseWaiter) {
    const w = pauseWaiter;
    pauseWaiter = null;
    w.resolve();
  }
}

function chunkText(text, size) {
  const out = [];
  const s = String(text || '');
  for (let i = 0; i < s.length; i += size) out.push(s.slice(i, i + size));
  return out.length ? out : [''];
}

/* ---------- window / tab management ---------- */

function gridBounds(n, screen) {
  const W = (screen && screen.w) || 1600;
  const H = (screen && screen.h) || 900;
  const m = 8;
  let cols = 2, rows = 1;
  if (n === 2) { cols = 2; rows = 1; }
  else if (n === 3) { cols = 3; rows = 1; }
  else { cols = 2; rows = 2; }
  const cw = Math.max(320, Math.floor((W - m * (cols + 1)) / cols));
  const ch = Math.max(300, Math.floor((H - m * (rows + 1)) / rows));
  const out = [];
  for (let i = 0; i < n; i++) {
    const col = i % cols;
    const row = Math.floor(i / cols);
    out.push({ left: m + col * (cw + m), top: m + row * (ch + m), width: cw, height: ch });
  }
  return out;
}

async function waitForTabComplete(tabId, timeoutMs) {
  const deadline = Date.now() + (timeoutMs || 30000);
  while (Date.now() < deadline) {
    try {
      const tab = await chrome.tabs.get(tabId);
      if (tab.status === 'complete') return true;
    } catch (e) {
      return false;
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  return false;
}

async function ensureContentScript(tabId) {
  const ping = () => new Promise((resolve) => {
    const t = setTimeout(() => resolve(false), 4000);
    chrome.tabs.sendMessage(tabId, { type: 'council:ping' }, (resp) => {
      clearTimeout(t);
      resolve(!!(resp && resp.ok));
    });
  });
  if (await ping()) return true;
  try {
    await chrome.scripting.executeScript({ target: { tabId }, files: ['adapters.js', 'content.js'] });
  } catch (e) {
    return false;
  }
  await new Promise((r) => setTimeout(r, 800));
  return ping();
}

/* Is the tab still on the adapter's site? A tab that followed a login
 * redirect (e.g. Microsoft sign-in) has no content script and no
 * composer; report its real URL instead of a generic no-response. */
async function tabHostMismatch(tabId, aiId) {
  const adapter = getAdapter(aiId);
  if (!adapter) return { mismatch: false, url: '' };
  let tab = null;
  try { tab = await chrome.tabs.get(tabId); } catch (e) { return { mismatch: false, url: '' }; }
  const url = (tab && tab.url) || '';
  let host = '';
  try { host = new URL(url).hostname; } catch (e) { host = ''; }
  if (!host) return { mismatch: false, url };
  const ok = host === adapter.host || host.endsWith('.' + adapter.host);
  return { mismatch: !ok, url };
}

async function openAIWindow(aiId, bounds, opts) {
  const adapter = getAdapter(aiId);
  // Re-use an existing tab for this site if one is already open, moving it
  // into a new tiled popup window so the user stays logged in — unless the
  // caller asked for a fresh tab (new-topic reset: the old chat must go).
  if (!opts || !opts.fresh) {
    let tabs = [];
    try {
      tabs = await chrome.tabs.query({ url: '*://*.' + adapter.host + '/*' });
    } catch (e) { tabs = []; }
    const existing = tabs.find((t) => t.url && !t.url.startsWith('chrome://'));
    if (existing) {
      const win = await chrome.windows.create({
        tabId: existing.id, type: 'popup',
        left: bounds.left, top: bounds.top, width: bounds.width, height: bounds.height, focused: false
      });
      state.windows[aiId] = win.id;
      return existing.id;
    }
  }
  const win = await chrome.windows.create({
    url: adapter.newChatUrl, type: 'popup',
    left: bounds.left, top: bounds.top, width: bounds.width, height: bounds.height, focused: false
  });
  state.windows[aiId] = win.id;
  return win.tabs && win.tabs[0] ? win.tabs[0].id : null;
}

function sendToTab(tabId, msg, timeoutMs) {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(null), timeoutMs || 12000);
    try {
      chrome.tabs.sendMessage(tabId, msg, (resp) => {
        clearTimeout(timer);
        if (chrome.runtime.lastError) resolve(null);
        else resolve(resp || null);
      });
    } catch (e) {
      clearTimeout(timer);
      resolve(null);
    }
  });
}

async function checkReadiness(aiId) {
  const tabId = state.tabs[aiId];
  if (!tabId) return { ok: false, error: 'err.tab-not-open' };
  return probeAdapter(aiId, tabId);
}

/* Readiness of one model on a specific tab (health check and auto-fix
 * use it with tabs that are not part of the current debate). */
async function probeAdapter(aiId, tabId) {
  await waitForTabComplete(tabId, 20000);
  const mm = await tabHostMismatch(tabId, aiId);
  if (mm.mismatch) return { ok: false, loggedIn: false, inputFound: false, inputEnabled: false, error: 'err.wrong-tab', errorParams: { url: mm.url } };
  let alive = await ensureContentScript(tabId);
  if (!alive) return { ok: false, loggedIn: false, inputFound: false, inputEnabled: false, error: 'err.not-connected' };
  const res = await sendToTab(tabId, { type: 'council:readiness' }, 10000);
  if (!res) return { ok: false, loggedIn: false, inputFound: false, inputEnabled: false, error: 'err.no-response' };
  return res;
}

/* An already-open tab on the adapter's site, if any. */
async function findTabForHost(host) {
  try {
    const tabs = await chrome.tabs.query({ url: '*://' + host + '/*' });
    return tabs && tabs.length ? tabs[0].id : null;
  } catch (e) { return null; }
}

/* Open the adapter's site in a background tab (inactive), for the
 * health check and the automatic selector fix. */
async function openAdapterTab(aiId) {
  const adapter = getAdapter(aiId);
  if (!adapter) return null;
  try {
    const tab = await chrome.tabs.create({ url: adapter.url, active: false });
    return tab && tab.id;
  } catch (e) { return null; }
}

/* ---------- sending prompts ---------- */

function registerPendingJob(jobId, aiId, phaseIndex, resolve, timer) {
  pendingJobs.set(jobId, { resolve, timer, aiId, phaseIndex });
  if (!state.pendingJobs) state.pendingJobs = [];
  state.pendingJobs.push({ jobId, aiId, phaseIndex });
  scheduleSave();
}

function finishJob(jobId, result) {
  const p = pendingJobs.get(jobId);
  if (p) {
    clearTimeout(p.timer);
    pendingJobs.delete(jobId);
    p.resolve(result);
    return true;
  }
  return false;
}

function sendToAI(aiId, text, phaseIndex, opts) {
  const tabId = state.tabs[aiId];
  const jobId = 'job-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8);
  const timeoutMs = ADAPTER_DEFAULTS.timeoutMs + 60000;
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      pendingJobs.delete(jobId);
      if (state && state.pendingJobs) {
        state.pendingJobs = state.pendingJobs.filter((j) => j.jobId !== jobId);
      }
      resolve({ ok: false, error: 'err.timeout', errorKey: 'timeout' });
    }, timeoutMs);
    registerPendingJob(jobId, aiId, phaseIndex, resolve, timer);
    chrome.tabs.sendMessage(tabId, { type: 'council:send', text, jobId, timeoutMs: ADAPTER_DEFAULTS.timeoutMs, minAnswerChars: settings.minAnswerChars, clearFirst: !!(opts && opts.clearFirst) }, (resp) => {
      if (chrome.runtime.lastError) return; // answer event or timeout will settle it
      if (resp) finishJob(jobId, resp);
    });
  });
}

/* Never throws: a dead tab or a messaging failure becomes an error result
 * instead of an unhandled rejection that would stall the debate. */
async function safeSendToAI(aiId, text, phaseIndex, opts) {
  try {
    return await sendToAI(aiId, text, phaseIndex, opts);
  } catch (e) {
    return { ok: false, error: 'خطای داخلی: ' + (e && e.message), errorKey: 'internal' };
  }
}

function applyAnswer(aiId, phaseIndex, result, jobId) {
  if (phaseIndex === null || phaseIndex === undefined || typeof phaseIndex !== 'number') return;
  // A late answer from a debate that was reset away: the fresh state has
  // no phases yet, so there is nothing to apply it to.
  if (!state.phases || phaseIndex >= state.phases.length) return;
  if (!state.answers[phaseIndex]) state.answers[phaseIndex] = {};
  const prev = state.answers[phaseIndex][aiId];
  if (prev && prev.jobId === jobId) return; // already applied (idempotent)
  const record = {
    text: result.text || '',
    chars: (result.text || '').length,
    edited: !!(prev && prev.edited),
    durationMs: result.durationMs || 0,
    status: result.ok ? 'done' : 'error',
    error: result.error || null,
    errorKey: result.errorKey || null,
    errorParams: result.errorParams || null,
    jobId: jobId || null,
    timedOut: !!result.timedOut
  };
  state.answers[phaseIndex][aiId] = record;
  state.aiStatus[aiId] = result.ok ? 'done' : 'error';
  if (result.ok) {
    log('answer', aiId, 'log.answerDone', { chars: fmtN(record.chars), secs: fmtN(Math.round(record.durationMs / 1000)) });
  } else {
    log('error', aiId, 'log.error', { error: errTextOf(result) || I18N.t(uiLang(), 'main.readyUnknown') });
  }
  if (state.pendingJobs) {
    state.pendingJobs = state.pendingJobs.filter((j) => j.jobId !== jobId);
  }
  scheduleSave();
  broadcast(true);
}

/* ---------- debate run ---------- */

/* opts: { fresh } opens a brand-new tab per model (new-topic reset) instead
 * of re-using an existing tab; { quiet } skips the routine open/ready log
 * lines (reset keeps only its own "new topic" line) while errors are still
 * logged. */
async function runPreflight(participantIds, screen, opts) {
  state.status = 'checking';
  state.tabs = {};
  state.windows = {};
  const bounds = gridBounds(participantIds.length, screen);
  for (let i = 0; i < participantIds.length; i++) {
    const aiId = participantIds[i];
    if (!opts || !opts.quiet) log('info', aiId, 'log.openWindow', { name: adapterName(aiId) });
    try {
      const tabId = await openAIWindow(aiId, bounds[i], opts);
      state.tabs[aiId] = tabId;
    } catch (e) {
      log('error', aiId, 'log.openWindowFailed', { error: (e && e.message) || '' });
      state.tabs[aiId] = null;
    }
    broadcast();
  }
  const readiness = {};
  for (const aiId of participantIds) {
    const r = await checkReadiness(aiId);
    readiness[aiId] = r;
    if (r.ok) {
      if (!opts || !opts.quiet) log('ready', aiId, 'log.ready');
    } else {
      log('error', aiId, 'log.notReady', { error: errTextOf({ error: r.error }) || I18N.t(uiLang(), 'main.readyUnknown') });
    }
    broadcast();
  }
  state.readiness = readiness;
  state.status = 'ready';
  saveNow();
  broadcast(true);
  return readiness;
}

async function runPhase(phaseIndex) {
  const phase = state.phases[phaseIndex];
  const scenario = getScenarioRecord(state.scenarioId);
  const prev = phaseIndex > 0 ? (state.answers[phaseIndex - 1] || {}) : {};
  const activeIds = state.participantIds.filter(
    (id) => state.aiStatus[id] !== 'skipped' && state.aiStatus[id] !== 'dropped'
  );
  log('info', null, 'log.phaseStarted', { label: phase.label });
  const jobs = activeIds.map(async (aiId) => {
    // Resume: an AI that already has a finished answer for this phase
    // is not asked again.
    const doneAlready = (state.answers[phaseIndex] || {})[aiId];
    if (doneAlready && doneAlready.status === 'done') return doneAlready;
    let prompt;
    if (phase.kind === 'opening') {
      prompt = buildOpeningPrompt(scenario, state.question, state.debateLang, currentOutputInstruction());
    } else {
      const own = (prev[aiId] && prev[aiId].text) || '';
      const others = activeIds
        .filter((x) => x !== aiId)
        .map((x) => ({ aiId: x, name: adapterName(x), text: (prev[x] && prev[x].text) || '' }))
        .filter((o) => o.text);
      prompt = buildRespondPrompt(scenario, phase.respondIndex, { question: state.question, own, others }, state.debateLang, currentOutputInstruction());
    }
    state.aiStatus[aiId] = 'typing';
    log('send', aiId, 'log.sendMessage', { label: phase.label });
    broadcast();
    // The opening prompt of a new debate goes into a composer that
    // must be empty first: a draft restored by the site itself (e.g.
    // ChatGPT in a fresh chat) must not survive into the new topic.
    // Later rounds never clear: the box is empty after a sent message.
    let res = await safeSendToAI(aiId, prompt, phaseIndex, phase.kind === 'opening' ? { clearFirst: true } : null);
    // Auto-retry (v1.1.0, opt-in): one retry per model+phase per run.
    // Only while the debate is still running — a stop must never be
    // followed by another prompt. clearFirst, because the failed
    // attempt may have left the prompt sitting in the composer.
    if (!res.ok && settings.autoRetry && state.status === 'running' &&
        state.aiStatus[aiId] !== 'skipped' && state.aiStatus[aiId] !== 'dropped' &&
        !autoRetriedKeys.has(phaseIndex + ':' + aiId)) {
      autoRetriedKeys.add(phaseIndex + ':' + aiId);
      log('info', aiId, 'log.autoRetry', { label: phase.label });
      state.aiStatus[aiId] = 'typing';
      broadcast();
      res = await safeSendToAI(aiId, prompt, phaseIndex, { clearFirst: true });
    }
    // The answer event may already have applied this result (idempotent
    // apply); only apply here when no finished answer is stored yet.
    const existing = (state.answers[phaseIndex] || {})[aiId];
    if (!existing || existing.status !== 'done') {
      const jobEntry = (state.pendingJobs || []).find((j) => j.aiId === aiId && j.phaseIndex === phaseIndex);
      applyAnswer(aiId, phaseIndex, res, jobEntry ? jobEntry.jobId : null);
    }
    return res;
  });
  await Promise.allSettled(jobs);
  const round = state.answers[phaseIndex] || {};
  const okCount = Object.values(round).filter((a) => a.status === 'done').length;
  log('info', null, 'log.phaseDone', { label: phase.label, n: fmtN(okCount) });
  // AIs that errored stay 'error' and are excluded from later phases unless retried.
  for (const id of state.participantIds) {
    const a = round[id];
    if (a && a.status === 'error') state.aiStatus[id] = 'error';
    else if (state.aiStatus[id] === 'typing') state.aiStatus[id] = 'done';
  }
  saveNow();
  broadcast(true);
  return okCount;
}

async function runVote() {
  const lastIndex = state.phases.length - 1;
  const finalRound = state.answers[lastIndex] || {};
  const cands = state.participantIds
    .filter((id) => finalRound[id] && finalRound[id].text)
    .map((id, i) => ({ num: i + 1, aiId: id, name: adapterName(id), text: finalRound[id].text }));
  if (cands.length < 2) return null;
  const lang = state.debateLang === 'en' ? 'en' : 'fa';
  const prompt =
    I18N.t(lang, 'vote.promptIntro') + '\n\n' +
    cands.map((c) => I18N.t(lang, 'vote.answerSep', { n: I18N.fmtNum(c.num, lang) }) + '\n' + c.text.slice(0, 1500)).join('\n\n');
  log('info', null, 'log.voteStarted');
  const votes = {};
  await Promise.allSettled(cands.map(async (c) => {
    const res = await safeSendToAI(c.aiId, prompt, null);
    const m = String((res && res.text) || '').match(/(\d+)/);
    if (m) {
      const n = parseInt(m[1], 10);
      if (n >= 1 && n <= cands.length) {
        votes[cands[n - 1].aiId] = (votes[cands[n - 1].aiId] || 0) + 1;
      }
    }
  }));
  let best = null;
  let bestVotes = 0;
  for (const [aiId, v] of Object.entries(votes)) {
    if (v > bestVotes) { best = aiId; bestVotes = v; }
  }
  if (best) log('info', null, 'log.voteWinner', { name: adapterName(best) });
  else log('info', null, 'log.voteNoWinner');
  return best;
}

async function ensureSynthTab(aiId) {
  if (state.tabs[aiId]) {
    await waitForTabComplete(state.tabs[aiId], 15000);
    await ensureContentScript(state.tabs[aiId]);
    return state.tabs[aiId];
  }
  const adapter = getAdapter(aiId);
  const screen = state.screen || { w: 1600, h: 900 };
  const bounds = {
    left: Math.floor(screen.w * 0.15), top: Math.floor(screen.h * 0.1),
    width: Math.floor(screen.w * 0.7), height: Math.floor(screen.h * 0.8)
  };
  const tabId = await openAIWindow(aiId, bounds);
  state.tabs[aiId] = tabId;
  await waitForTabComplete(tabId, 30000);
  await ensureContentScript(tabId);
  const ready = await checkReadiness(aiId);
  if (!ready.ok) {
    const err = new Error('err.synthNotReady');
    err.errorParams = { error: errTextOf({ error: ready.error }) };
    throw err;
  }
  return tabId;
}

async function runSynthesis() {
  const epoch = debateEpoch;
  const scenario = getScenarioRecord(state.scenarioId);
  let synthId;
  let mode;
  if (state.synthesizer === 'auto') {
    mode = 'auto';
    synthId = await runVote();
    if (epoch !== debateEpoch) return; // reset mid-vote: stop, do not touch the fresh state
    if (!synthId) {
      synthId = settings.defaultSynthesizer || 'chatgpt';
      log('info', null, 'log.voteFallback', { name: adapterName(synthId) });
    }
  } else {
    synthId = state.synthesizer;
    mode = 'manual';
  }
  state.synthesis = { by: synthId, mode, text: '', status: 'running' };
  broadcast(true);
  try {
    await ensureSynthTab(synthId);
  } catch (e) {
    if (epoch !== debateEpoch) return;
    state.synthesis = { by: synthId, mode, text: '', status: 'error', error: (e && e.message) || 'err.generic', errorParams: (e && e.errorParams) || {} };
    log('error', synthId, 'log.synthPrepareFailed', { error: errTextOf(errObjOf(e)) });
    saveNow();
    broadcast(true);
    return;
  }
  if (epoch !== debateEpoch) return;
  const transcript = buildTranscript({
    phases: state.phases,
    answers: state.answers,
    participantIds: state.participantIds,
    participantNames: Object.fromEntries(state.participantIds.map((id) => [id, adapterName(id)]))
  }, { excluded: state.excludedFromSynthesis || {} });
  state.transcript = transcript;
  const chunks = chunkText(transcript, settings.chunkChars || 3000);
  for (let i = 0; i < chunks.length; i++) {
    log('send', synthId, 'log.sendChunk', { i: fmtN(i + 1), n: fmtN(chunks.length) });
    await safeSendToAI(synthId,
      I18N.t(state.debateLang, 'chunk.prefix', { i: I18N.fmtNum(i + 1, state.debateLang), n: I18N.fmtNum(chunks.length, state.debateLang) }) + '\n' + chunks[i],
      null);
    if (epoch !== debateEpoch) return;
  }
  let synthPrompt = buildSynthesisPrompt(scenario, state.question, transcript, state.debateLang, currentOutputInstruction());
  // Comparison table in the synthesis (v1.1.0, on by default): appended
  // only to the synthesis prompt, never to the round prompts.
  if (settings.comparisonTable !== false && typeof comparisonInstructionFor === 'function') {
    synthPrompt += '\n' + comparisonInstructionFor(state.debateLang);
  }
  log('send', synthId, 'log.sendSynthesis');
  const res = await safeSendToAI(synthId, synthPrompt, null);
  if (epoch !== debateEpoch) return;
  state.synthesis = {
    by: synthId,
    mode,
    text: (res && res.text) || '',
    status: res && res.ok ? 'done' : 'error',
    error: (res && res.error) || null,
    errorKey: (res && res.errorKey) || null,
    errorParams: (res && res.errorParams) || null
  };
  if (res && res.ok) {
    log('answer', synthId, 'log.synthDone');
  } else {
    log('error', synthId, 'log.synthFailed', { error: errTextOf(res) });
  }
  saveNow();
  broadcast(true);
}

async function runDebate(opts) {
  const epoch = debateEpoch;
  autoRetriedKeys.clear();
  const resume = !!(opts && opts.resume);
  const scenario = getScenarioRecord(state.scenarioId);
  if (!resume) {
    state.phases = buildPhaseList(scenario, state.roundsOverride, state.debateLang);
    state.status = 'running';
    state.paused = false;
    state.startedAt = Date.now();
    state.answers = {};
    state.synthesis = null;
    log('info', null, 'log.debateStarted', {
      scenario: scenarioField(scenario, 'name', uiLang()),
      participants: state.participantIds.map(adapterName).join(uiLang() === 'fa' ? '، ' : ', ')
    });
  } else {
    if (!state.phases || !state.phases.length) return;
    state.status = 'running';
    state.paused = false;
    // Re-open windows for participants whose tabs are gone, then
    // re-check readiness, so a debate interrupted by a restart can
    // continue from the phase it stopped in.
    const bounds = gridBounds(state.participantIds.length, state.screen);
    for (let i = 0; i < state.participantIds.length; i++) {
      const id = state.participantIds[i];
      let alive = false;
      if (state.tabs[id]) {
        try { const t = await chrome.tabs.get(state.tabs[id]); alive = !!(t && t.id); } catch (e) { alive = false; }
      }
      if (!alive) {
        try { state.tabs[id] = await openAIWindow(id, bounds[i], {}); } catch (e) { state.tabs[id] = null; }
      }
    }
    const readiness = {};
    for (const id of state.participantIds) readiness[id] = await checkReadiness(id);
    state.readiness = readiness;
    const readyCount = state.participantIds.filter((id) => readiness[id] && readiness[id].ok).length;
    if (readyCount < 2) {
      state.status = 'error';
      state.error = 'err.tooFewReady';
      log('error', null, 'log.tooFewActive');
      saveNow();
      broadcast(true);
      return;
    }
    log('info', null, 'log.resumed');
  }
  debateRunning = true;
  chrome.alarms.create('council-keepalive', { periodInMinutes: 1 });
  broadcast(true);
  try {
    for (let i = resume ? Math.max(0, state.currentPhase) : 0; i < state.phases.length; i++) {
      // Manual pause: wait here until the user resumes, stops or resets.
      await waitWhilePaused();
      if (epoch !== debateEpoch) { debateRunning = false; return; }
      state.currentPhase = i;
      const okCount = await runPhase(i);
      if (epoch !== debateEpoch) { debateRunning = false; return; } // reset mid-debate: stop quietly
      const totalDone = Object.values(state.answers).reduce(
        (s, round) => s + Object.values(round).filter((a) => a.status === 'done').length, 0);
      const remaining = state.participantIds.filter(
        (id) => state.aiStatus[id] !== 'skipped' && state.aiStatus[id] !== 'dropped'
      ).length;
      if (totalDone < 1) {
        throw new Error('err.noAnswers');
      }
      if (remaining < 2) {
        log('info', null, 'log.tooFewActive');
        break;
      }
      if (okCount === 0) {
        log('info', null, 'log.noNewAnswers');
        break;
      }
    }
    if (epoch !== debateEpoch) { debateRunning = false; return; }
    // A pause requested while the last phase was running: hold the
    // synthesis until the user resumes.
    await waitWhilePaused();
    if (epoch !== debateEpoch) { debateRunning = false; return; }
    await runSynthesis();
    if (epoch !== debateEpoch) { debateRunning = false; return; }
    state.status = 'done';
    state.finishedAt = Date.now();
    log('info', null, 'log.debateDone');
  } catch (e) {
    if (epoch !== debateEpoch) return;
    state.status = 'error';
    state.error = (e && e.message) || 'err.generic';
    log('error', null, state.error);
  }
  try { chrome.alarms.clear('council-keepalive'); } catch (e) {}
  // Save the finished debate for export/print, add it to the history,
  // and (unless disabled) notify that it is done.
  try {
    await chrome.storage.local.set({ [KEY_LAST]: state });
  } catch (e) {}
  debateRunning = false;
  await saveToHistory(state);
  notifyDebateDone();
  saveNow();
  broadcast(true);
}

/* ---------- panel message handling ---------- */

function newState(config) {
  return {
    version: 1,
    id: 'd-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 6),
    status: 'idle',
    question: config.question || '',
    scenarioId: config.scenarioId || 'critique',
    participantIds: config.participantIds || [],
    synthesizer: config.synthesizer || 'auto',
    roundsOverride: (config.roundsOverride === 0 || (config.roundsOverride >= 1 && config.roundsOverride <= 3)) ? config.roundsOverride : null,
    debateLang: (config.debateLang === 'en' || config.debateLang === 'fa') ? config.debateLang : 'fa',
    screen: config.screen || null,
    tabs: {},
    windows: {},
    readiness: {},
    excludedFromSynthesis: {},
    paused: false,
    phases: [],
    currentPhase: -1,
    answers: {},
    aiStatus: Object.fromEntries((config.participantIds || []).map((id) => [id, 'waiting'])),
    aiChars: {},
    synthesis: null,
    transcript: '',
    pendingJobs: [],
    log: [],
    error: null,
    startedAt: null,
    finishedAt: null,
    resetForNewTopic: false
  };
}

/* Does this reset need the panel to ask first? Only when a completed
 * synthesis exists (the user may not have downloaded the Word file yet). */
function resetNeedsConfirm(st) {
  return !!(st && st.synthesis && st.synthesis.status === 'done');
}

/* Close every tab/window the extension owns for the current debate. */
async function closeDebateTabs() {
  const windows = state ? Object.values(state.windows || {}) : [];
  const tabs = state ? Object.values(state.tabs || {}) : [];
  for (const wid of windows) {
    try { await chrome.windows.remove(wid); } catch (e) { /* already closed */ }
  }
  for (const tabId of tabs) {
    if (!tabId) continue;
    try { await chrome.tabs.remove(tabId); } catch (e) { /* already closed */ }
  }
}

/* "New topic": forget the finished/running debate and get ready for a new
 * question. Selections and settings are kept (models, scenario, rounds
 * override, synthesiser, debate language, screen); everything about the
 * old debate is cleared. Model tabs are closed and re-opened fresh on each
 * model's newChatUrl (per the user's explicit choice: do not hunt for a
 * per-site "new chat" button), then readiness is checked again, so the
 * panel ends up in the same "ready" state as after council:start — except
 * the question box is empty. A tab that fails to open or a failed readiness
 * check does not stop the reset; the error is logged and shown red in the
 * preflight checklist. */
async function resetDebate() {
  releasePause();
  if (state) {
    for (const aiId of Object.keys(state.tabs || {})) {
      if (state.tabs[aiId]) sendToTab(state.tabs[aiId], { type: 'council:abort' }, 3000);
    }
  }
  for (const job of pendingJobs.values()) {
    try { clearTimeout(job.timer); } catch (e) {}
  }
  pendingJobs.clear();
  debateEpoch++;
  try { chrome.alarms.clear('council-keepalive'); } catch (e) {}
  await closeDebateTabs();
  const prev = state;
  state = newState({
    scenarioId: prev ? prev.scenarioId : 'critique',
    participantIds: prev ? prev.participantIds.slice() : [],
    synthesizer: prev ? prev.synthesizer : 'auto',
    roundsOverride: prev ? prev.roundsOverride : null,
    debateLang: prev ? prev.debateLang : uiLang(),
    screen: prev ? prev.screen : null
  });
  state.resetForNewTopic = true;
  state.log = [];
  log('info', null, 'log.newTopic');
  saveNow();
  broadcast(true);
  const readiness = await runPreflight(state.participantIds.slice(), state.screen, { fresh: true, quiet: true });
  // A fresh chat can restore the site's own draft of the previous
  // debate's prompt (ChatGPT does this); empty every composer now so
  // no stale text survives into the new topic. Failures are logged;
  // the opening send clears again before inserting its prompt.
  for (const aiId of state.participantIds) {
    const tabId = state.tabs[aiId];
    if (!tabId) continue;
    const res = await sendToTab(tabId, { type: 'council:clearInput' }, 8000);
    if (!res || !res.ok) {
      const detail = res && res.failed && res.failed.length
        ? res.failed.join(', ')
        : I18N.t(uiLang(), 'err.no-response');
      log('error', aiId, 'log.clearInputFailed', { error: detail });
    }
  }
  return { ok: true, state, readiness };
}

/* "Re-run with other models" (v1.0.0): forget the finished/running
 * debate but KEEP the question, scenario, rounds override, synthesiser
 * and debate language — and the selected models, so the user only
 * changes the ones they want before starting the readiness check again.
 * No preflight runs here: the panel goes back to the setup form. */
async function rerunDebate() {
  releasePause();
  if (state) {
    for (const aiId of Object.keys(state.tabs || {})) {
      if (state.tabs[aiId]) sendToTab(state.tabs[aiId], { type: 'council:abort' }, 3000);
    }
  }
  for (const job of pendingJobs.values()) {
    try { clearTimeout(job.timer); } catch (e) {}
  }
  pendingJobs.clear();
  debateEpoch++;
  try { chrome.alarms.clear('council-keepalive'); } catch (e) {}
  await closeDebateTabs();
  const prev = state;
  state = newState({
    question: prev ? prev.question : '',
    scenarioId: prev ? prev.scenarioId : 'critique',
    participantIds: prev ? prev.participantIds.slice() : [],
    synthesizer: prev ? prev.synthesizer : 'auto',
    roundsOverride: prev ? prev.roundsOverride : null,
    debateLang: prev ? prev.debateLang : uiLang(),
    screen: prev ? prev.screen : null
  });
  state.log = [];
  log('info', null, 'log.rerun');
  saveNow();
  broadcast(true);
  return { ok: true, state };
}

async function handlePanelMessage(msg) {
  await ensureState();
  switch (msg.type) {
    case 'council:getState':
      return { ok: true, state, settings, scenarios: scenarioRecords || cloneScenarios() };

    case 'council:getSettings':
      return { ok: true, settings };

    case 'council:saveSettings': {
      settings = Object.assign(settings, msg.settings || {});
      await chrome.storage.local.set({ [KEY_SETTINGS]: settings });
      return { ok: true, settings };
    }

    case 'council:getScenarios': {
      const list = await loadScenarioRecords();
      return { ok: true, scenarios: list };
    }

    case 'council:saveScenarios': {
      const list = msg.scenarios || [];
      for (const s of list) {
        const err = validateScenario(s);
        if (err) return { ok: false, error: err };
      }
      scenarioRecords = list;
      await chrome.storage.local.set({ [KEY_SCENARIOS]: list });
      return { ok: true };
    }

    case 'council:resetScenarios': {
      scenarioRecords = cloneScenarios();
      await chrome.storage.local.set({ [KEY_SCENARIOS]: scenarioRecords });
      return { ok: true, scenarios: scenarioRecords };
    }

    case 'council:getPresets': {
      const customs = await loadCustomPresets();
      return { ok: true, presets: BUILTIN_PRESETS.concat(customs), builtins: BUILTIN_PRESETS.map((p) => p.id) };
    }

    case 'council:savePreset': {
      const err = validatePreset(msg.preset);
      if (err) return { ok: false, error: err };
      const customs = await loadCustomPresets();
      const p = Object.assign({}, msg.preset, { name: String(msg.preset.name).trim() });
      if (p.roundsOverride === undefined) p.roundsOverride = null;
      const ix = customs.findIndex((x) => x.id === p.id);
      if (ix >= 0) customs[ix] = p;
      else customs.push(p);
      await chrome.storage.local.set({ [KEY_PRESETS]: customs });
      return { ok: true, presets: BUILTIN_PRESETS.concat(customs) };
    }

    case 'council:deletePreset': {
      if (BUILTIN_PRESETS.some((p) => p.id === msg.id)) return { ok: false, error: 'err.preset.builtin' };
      const customs = await loadCustomPresets();
      const next = customs.filter((x) => x.id !== msg.id);
      await chrome.storage.local.set({ [KEY_PRESETS]: next });
      return { ok: true, presets: BUILTIN_PRESETS.concat(next) };
    }

    case 'council:getAdapters': {
      const res = await chrome.storage.local.get([KEY_OVERRIDES]);
      return { ok: true, adapters: AI_ADAPTERS, overrides: res[KEY_OVERRIDES] || {} };
    }

    case 'council:saveAdapterOverrides': {
      await chrome.storage.local.set({ [KEY_OVERRIDES]: msg.overrides || {} });
      return { ok: true };
    }

    case 'council:resetAdapterOverrides': {
      await chrome.storage.local.remove([KEY_OVERRIDES]);
      return { ok: true };
    }

    case 'council:testSelectors': {
      const tabId = state && state.tabs[msg.aiId];
      if (!tabId) return { ok: false, error: 'err.tabClosed' };
      const mm = await tabHostMismatch(tabId, msg.aiId);
      if (mm.mismatch) return { ok: false, error: 'err.wrong-tab', errorParams: { url: mm.url } };
      let res = await sendToTab(tabId, { type: 'council:testSelectors', minAnswerChars: settings.minAnswerChars }, 10000);
      if (!res) {
        // The content script may not have loaded (e.g. the tab was
        // opened before the extension was installed): inject it once
        // and try again before reporting no-response.
        await ensureContentScript(tabId);
        res = await sendToTab(tabId, { type: 'council:testSelectors', minAnswerChars: settings.minAnswerChars }, 10000);
      }
      return res || { ok: false, error: 'err.no-response' };
    }

    case 'council:start': {
      const cfg = msg.payload || {};
      const ids = (cfg.participantIds || []).slice(0, 4);
      if (ids.length < 2) return { ok: false, error: 'err.minAIs' };
      if (!cfg.question || !cfg.question.trim()) return { ok: false, error: 'err.noQuestion' };
      await loadScenarioRecords();
      // Debate language: explicit from the panel, else the report-language
      // setting ('ui' = same as UI language), else the UI language.
      const debateLang = (cfg.debateLang === 'en' || cfg.debateLang === 'fa') ? cfg.debateLang
        : (settings.reportLang === 'fa' || settings.reportLang === 'en') ? settings.reportLang
        : uiLang();
      state = newState({
        question: cfg.question.trim(),
        scenarioId: cfg.scenarioId,
        participantIds: ids,
        synthesizer: cfg.synthesizer || 'auto',
        roundsOverride: (cfg.roundsOverride === 0 || (cfg.roundsOverride >= 1 && cfg.roundsOverride <= 3)) ? cfg.roundsOverride : null,
        debateLang,
        screen: cfg.screen || null
      });
      saveNow();
      const readiness = await runPreflight(ids, cfg.screen || null);
      return { ok: true, state, readiness };
    }

    case 'council:recheck': {
      if (!state || !state.participantIds.length) return { ok: false, error: 'err.noDebate' };
      const readiness = {};
      for (const aiId of state.participantIds) {
        readiness[aiId] = await checkReadiness(aiId);
      }
      state.readiness = readiness;
      saveNow();
      broadcast(true);
      return { ok: true, readiness };
    }

    case 'council:begin': {
      if (!state) return { ok: false, error: 'err.noDebate' };
      // After a reset the question box is empty until the user types a new
      // topic; the panel sends the current input with the message.
      if (!state.question || !state.question.trim()) {
        const q = (msg.question || '').trim();
        if (!q) return { ok: false, error: 'err.noQuestion' };
        state.question = q;
        saveNow();
      }
      // Picks made in the panel after the readiness check (synthesiser,
      // scenario) are sent with begin: the start-time values are stale
      // by then, and the user expects the current selection to win.
      if (typeof msg.synthesizer === 'string' && msg.synthesizer &&
          (msg.synthesizer === 'auto' || getAdapter(msg.synthesizer))) {
        state.synthesizer = msg.synthesizer;
      }
      if (typeof msg.scenarioId === 'string' && msg.scenarioId) {
        const recs = (scenarioRecords && scenarioRecords.length) ? scenarioRecords : cloneScenarios();
        if (recs.some((s) => s.id === msg.scenarioId)) state.scenarioId = msg.scenarioId;
      }
      // A pick the user made in the panel after the readiness check
      // (the model list): the begin-time selection wins over the
      // start-time one, mirroring the synthesiser/scenario picks.
      if (Array.isArray(msg.participantIds) && msg.participantIds.length >= 2 && msg.participantIds.length <= 4 &&
          msg.participantIds.every((id) => getAdapter(id))) {
        const prevIds = state.participantIds || [];
        const changed = msg.participantIds.length !== prevIds.length ||
          msg.participantIds.some((id) => !prevIds.includes(id));
        if (changed) {
          state.participantIds = msg.participantIds.slice();
          state.aiStatus = Object.fromEntries(state.participantIds.map((id) => [id, state.aiStatus[id] || 'waiting']));
          // Models added after the check have no tab yet: open their
          // window (re-using an already-open tab for the site) and
          // check their readiness, so begin does not stall on them.
          const bounds = gridBounds(state.participantIds.length, state.screen);
          for (let i = 0; i < state.participantIds.length; i++) {
            const id = state.participantIds[i];
            if (!state.tabs[id]) {
              try {
                state.tabs[id] = await openAIWindow(id, bounds[i], {});
              } catch (e) {
                log('error', id, 'log.openWindowFailed', { error: (e && e.message) || '' });
                state.tabs[id] = null;
              }
            }
          }
          for (const id of state.participantIds) {
            if (!state.readiness[id]) state.readiness[id] = await checkReadiness(id);
          }
          saveNow();
          broadcast(true);
        }
      }
      saveNow();
      const readyOnly = !!msg.readyOnly;
      if (readyOnly) {
        const readyIds = state.participantIds.filter((id) => state.readiness[id] && state.readiness[id].ok);
        if (readyIds.length < 2) return { ok: false, error: 'err.tooFewReady' };
        state.participantIds = readyIds;
        state.aiStatus = Object.fromEntries(readyIds.map((id) => [id, 'waiting']));
      } else {
        const notReady = state.participantIds.filter((id) => !(state.readiness[id] && state.readiness[id].ok));
        if (notReady.length) {
          return { ok: false, error: 'err.notReady', errorParams: { names: notReady.map(adapterName).join(uiLang() === 'fa' ? '، ' : ', ') } };
        }
      }
      if (debateRunning) return { ok: false, error: 'err.alreadyRunning' };
      runDebate(); // async; progress arrives via state broadcasts
      return { ok: true };
    }

    case 'council:resume': {
      // Continue a debate interrupted mid-run (worker restart, Chrome
      // closed): re-open missing windows, re-check readiness, and run
      // from the phase it stopped in, keeping finished answers.
      if (!state || !state.phases || !state.phases.length) return { ok: false, error: 'err.noDebate' };
      if (state.status === 'done') return { ok: false, error: 'err.alreadyDone' };
      if (debateRunning) return { ok: false, error: 'err.alreadyRunning' };
      if (state.status !== 'running' && state.status !== 'error') return { ok: false, error: 'err.notResumable' };
      runDebate({ resume: true }); // async; progress arrives via state broadcasts
      return { ok: true };
    }

    case 'council:pauseDebate': {
      if (!state || state.status !== 'running') return { ok: false, error: 'err.notRunning' };
      state.paused = true;
      log('info', null, 'log.paused');
      saveNow();
      broadcast(true);
      return { ok: true };
    }

    case 'council:resumeDebate': {
      if (!state || !state.paused) return { ok: false, error: 'err.notPaused' };
      state.paused = false;
      releasePause();
      log('info', null, 'log.resumedDebate');
      saveNow();
      broadcast(true);
      return { ok: true };
    }

    case 'council:rerun': {
      if (!state) return { ok: false, error: 'err.noDebate' };
      if (!msg.confirmed && resetNeedsConfirm(state)) {
        return { ok: false, error: 'err.resetNeedsConfirm' };
      }
      return rerunDebate();
    }

    case 'council:getHistory': {
      try {
        const res = await chrome.storage.local.get([KEY_HISTORY]);
        const list = Array.isArray(res[KEY_HISTORY]) ? res[KEY_HISTORY] : [];
        return { ok: true, history: list };
      } catch (e) {
        return { ok: true, history: [] };
      }
    }

    case 'council:deleteHistory': {
      try {
        const res = await chrome.storage.local.get([KEY_HISTORY]);
        let list = Array.isArray(res[KEY_HISTORY]) ? res[KEY_HISTORY] : [];
        if (msg.id) list = list.filter((e) => e && e.id !== msg.id);
        else list = [];
        await chrome.storage.local.set({ [KEY_HISTORY]: list });
        return { ok: true, history: list };
      } catch (e) {
        return { ok: false, error: 'err.generic' };
      }
    }

    case 'council:exportBackup': {
      const res = await chrome.storage.local.get([KEY_HISTORY, KEY_OVERRIDES, KEY_PRESETS]);
      const backup = {
        version: 1,
        app: 'ai-debate-extension',
        exportedAt: new Date().toISOString(),
        data: {
          settings: Object.assign({}, settings),
          scenarios: (scenarioRecords && scenarioRecords.length) ? scenarioRecords : cloneScenarios(),
          adapterOverrides: res[KEY_OVERRIDES] || {},
          presets: Array.isArray(res[KEY_PRESETS]) ? res[KEY_PRESETS] : [],
          history: Array.isArray(res[KEY_HISTORY]) ? res[KEY_HISTORY] : []
        }
      };
      return { ok: true, backup };
    }

    case 'council:importBackup': {
      const b = msg.backup;
      if (!b || typeof b !== 'object' || !b.data || typeof b.data !== 'object') {
        return { ok: false, error: 'err.backup.invalid' };
      }
      const d = b.data;
      // Settings: only known keys are accepted; unknown keys are dropped.
      if (d.settings && typeof d.settings === 'object') {
        const known = ['font', 'defaultSynthesizer', 'chunkChars', 'uiLang', 'reportLang', 'outputInstructions', 'notifyOnDone', 'answerLength', 'comparisonTable', 'autoRetry', 'minAnswerChars'];
        const next = {};
        for (const k of known) if (d.settings[k] !== undefined) next[k] = d.settings[k];
        if (next.defaultSynthesizer && next.defaultSynthesizer !== 'auto' && !getAdapter(next.defaultSynthesizer)) {
          return { ok: false, error: 'err.backup.invalid' };
        }
        if (next.answerLength && !['short', 'medium', 'long'].includes(next.answerLength)) {
          return { ok: false, error: 'err.backup.invalid' };
        }
        if ((next.comparisonTable !== undefined && typeof next.comparisonTable !== 'boolean') ||
            (next.autoRetry !== undefined && typeof next.autoRetry !== 'boolean') ||
            (next.minAnswerChars !== undefined && !(typeof next.minAnswerChars === 'number' && next.minAnswerChars >= 0 && next.minAnswerChars <= 200))) {
          return { ok: false, error: 'err.backup.invalid' };
        }
        settings = Object.assign(settings, next);
        await chrome.storage.local.set({ [KEY_SETTINGS]: settings });
      }
      if (Array.isArray(d.scenarios)) {
        for (const s of d.scenarios) {
          const err = validateScenario(s);
          if (err) return { ok: false, error: 'err.backup.invalid' };
        }
        scenarioRecords = d.scenarios;
        await chrome.storage.local.set({ [KEY_SCENARIOS]: d.scenarios });
      }
      if (d.adapterOverrides && typeof d.adapterOverrides === 'object') {
        const clean = {};
        for (const [id, rec] of Object.entries(d.adapterOverrides)) {
          if (!getAdapter(id) || !rec || typeof rec !== 'object') continue;
          clean[id] = rec;
        }
        await chrome.storage.local.set({ [KEY_OVERRIDES]: clean });
      }
      if (Array.isArray(d.presets)) {
        const clean = [];
        for (const p of d.presets) {
          if (!validatePreset(p)) clean.push(p);
        }
        await chrome.storage.local.set({ [KEY_PRESETS]: clean });
      }
      if (Array.isArray(d.history)) {
        const clean = d.history.filter((e) => e && e.id && e.debate).slice(0, MAX_HISTORY);
        await chrome.storage.local.set({ [KEY_HISTORY]: clean });
      }
      return { ok: true, settings };
    }

    case 'council:testAllAdapters': {
      // Health check for all models: re-use an open tab for the
      // site when there is one, otherwise open a background tab (left
      // open afterwards). Progress arrives per model.
      const results = {};
      for (const a of AI_ADAPTERS) {
        try {
          let tabId = await findTabForHost(a.host);
          let opened = false;
          if (!tabId) { tabId = await openAdapterTab(a.id); opened = true; }
          if (!tabId) {
            results[a.id] = { ok: false, error: 'err.tab-not-open' };
          } else {
            const r = await probeAdapter(a.id, tabId);
            results[a.id] = Object.assign({ openedTab: opened }, r);
          }
        } catch (e) {
          results[a.id] = { ok: false, error: 'err.generic' };
        }
        try { chrome.runtime.sendMessage({ type: 'council:healthProgress', aiId: a.id, result: results[a.id] }); } catch (e) { /* panel may be closed */ }
      }
      return { ok: true, results };
    }

    case 'council:autoFixAdapter': {
      // Automatic selector fix: discover the composer's selectors on the
      // live page by trial and error, prepend them to the saved
      // overrides (the old ones stay as fallbacks), and verify with a
      // fresh selector test.
      const aiId = msg.aiId;
      const adapter = getAdapter(aiId);
      if (!adapter) return { ok: false, error: 'err.unknownAdapter' };
      let tabId = await findTabForHost(adapter.host);
      if (!tabId) tabId = await openAdapterTab(aiId);
      if (!tabId) return { ok: false, error: 'err.tab-not-open' };
      await waitForTabComplete(tabId, 20000);
      const mm = await tabHostMismatch(tabId, aiId);
      if (mm.mismatch) return { ok: false, error: 'err.wrong-tab', errorParams: { url: mm.url } };
      let alive = await ensureContentScript(tabId);
      if (!alive) return { ok: false, error: 'err.not-connected' };
      let found = await sendToTab(tabId, { type: 'council:discoverSelectors', minAnswerChars: settings.minAnswerChars }, 20000);
      if (!found) {
        await ensureContentScript(tabId);
        found = await sendToTab(tabId, { type: 'council:discoverSelectors', minAnswerChars: settings.minAnswerChars }, 20000);
      }
      if (!found || !found.ok) return { ok: false, error: (found && found.error) || 'err.no-response' };
      if (found.loggedIn === false) return { ok: false, error: 'err.notLoggedIn', discovery: found };
      const FIXABLE = ['input', 'sendButton', 'answerItem', 'answerContainer'];
      const applied = {};
      const res = await chrome.storage.local.get([KEY_OVERRIDES]);
      const all = (res && res[KEY_OVERRIDES]) || {};
      const rec = Object.assign({}, all[aiId] || {});
      for (const f of FIXABLE) {
        const d = found.fields && found.fields[f];
        if (d && d.selector) {
          const prev = Array.isArray(rec[f]) ? rec[f].slice() : [];
          rec[f] = [d.selector].concat(prev.filter((s) => s !== d.selector));
          applied[f] = d;
        }
      }
      if (!Object.keys(applied).length) return { ok: false, error: 'err.autofixNothingFound', discovery: found };
      all[aiId] = rec;
      await chrome.storage.local.set({ [KEY_OVERRIDES]: all });
      // The content script re-reads overrides on storage change; give
      // it a moment, then verify with a fresh selector test.
      await new Promise((r) => setTimeout(r, 600));
      let verified = null;
      try { verified = await sendToTab(tabId, { type: 'council:testSelectors', minAnswerChars: settings.minAnswerChars }, 10000); } catch (e) { verified = null; }
      // Verified means the two fields a debate cannot run without now
      // match: the composer and the send button.
      const verifiedOk = !!(verified && verified.fields &&
        verified.fields.input && verified.fields.input.matched &&
        verified.fields.sendButton && verified.fields.sendButton.matched);
      return { ok: true, applied, verified: verifiedOk, test: verified || null, discovery: found };
    }

    case 'council:reset': {
      if (!state) return { ok: false, error: 'err.noDebate' };
      // A finished debate is only cleared after the panel confirms (the
      // user may not have downloaded the Word file yet).
      if (!msg.confirmed && resetNeedsConfirm(state)) {
        return { ok: false, error: 'err.resetNeedsConfirm' };
      }
      return resetDebate();
    }

    case 'council:stop': {
      if (!state) return { ok: true };
      releasePause();
      state.paused = false;
      for (const aiId of Object.keys(state.tabs || {})) {
        if (state.tabs[aiId]) sendToTab(state.tabs[aiId], { type: 'council:abort' }, 3000);
      }
      state.status = 'idle';
      log('info', null, 'log.stoppedByUser');
      try { chrome.alarms.clear('council-keepalive'); } catch (e) {}
      saveNow();
      broadcast(true);
      return { ok: true };
    }

    case 'council:editAnswer': {
      if (!state || !state.answers) return { ok: false, error: 'err.edit.invalid' };
      const pi = msg.phaseIndex;
      const aiId = msg.aiId;
      const text = typeof msg.text === 'string' ? msg.text : '';
      const round = state.answers[pi];
      if (typeof pi !== 'number' || pi < 0 || !round || !round[aiId] || text.length > 200000) {
        return { ok: false, error: 'err.edit.invalid' };
      }
      const rec = round[aiId];
      rec.text = text;
      rec.chars = text.length;
      rec.edited = true;
      // An answer the user fixed by hand counts as done, even if the
      // model itself had errored — the user supplied the text.
      if (rec.status === 'error' && text.trim()) {
        rec.status = 'done';
        rec.error = null;
        rec.errorKey = null;
        rec.errorParams = null;
        state.aiStatus[aiId] = 'done';
      }
      log('info', aiId, 'log.answerEdited');
      saveNow();
      broadcast(true);
      return { ok: true };
    }

    case 'council:excludeFromSynthesis': {
      if (!state || !state.participantIds.includes(msg.aiId)) return { ok: false, error: 'err.noDebate' };
      if (!state.excludedFromSynthesis) state.excludedFromSynthesis = {};
      if (msg.excluded) {
        state.excludedFromSynthesis[msg.aiId] = true;
        log('info', msg.aiId, 'log.excluded');
      } else {
        delete state.excludedFromSynthesis[msg.aiId];
        log('info', msg.aiId, 'log.included');
      }
      saveNow();
      broadcast(true);
      return { ok: true };
    }

    case 'council:retry': {
      if (!state || state.status !== 'running') return { ok: false, error: 'err.notRunning' };
      const aiId = msg.aiId;
      const phaseIndex = state.currentPhase;
      if (phaseIndex < 0) return { ok: false, error: 'err.noPhase' };
      const scenario = getScenarioRecord(state.scenarioId);
      const phase = state.phases[phaseIndex];
      const prev = phaseIndex > 0 ? (state.answers[phaseIndex - 1] || {}) : {};
      let prompt;
      if (phase.kind === 'opening') {
        prompt = buildOpeningPrompt(scenario, state.question, state.debateLang, currentOutputInstruction());
      } else {
        const own = (prev[aiId] && prev[aiId].text) || '';
        const others = state.participantIds
          .filter((x) => x !== aiId)
          .map((x) => ({ aiId: x, name: adapterName(x), text: (prev[x] && prev[x].text) || '' }))
          .filter((o) => o.text);
        prompt = buildRespondPrompt(scenario, phase.respondIndex, { question: state.question, own, others }, state.debateLang, currentOutputInstruction());
      }
      state.aiStatus[aiId] = 'typing';
      log('send', aiId, 'log.retry', { label: phase.label });
      broadcast(true);
      const res = await safeSendToAI(aiId, prompt, phaseIndex, phase.kind === 'opening' ? { clearFirst: true } : null);
      const existing = (state.answers[phaseIndex] || {})[aiId];
      if (!existing || existing.status !== 'done') {
        applyAnswer(aiId, phaseIndex, res, null);
      }
      return { ok: true, result: res };
    }

    case 'council:skip': {
      if (!state) return { ok: false };
      state.aiStatus[msg.aiId] = 'skipped';
      if (state.tabs[msg.aiId]) sendToTab(state.tabs[msg.aiId], { type: 'council:abort' }, 3000);
      log('info', msg.aiId, 'log.skipped');
      saveNow();
      broadcast(true);
      return { ok: true };
    }

    case 'council:forceDone': {
      if (!state) return { ok: false };
      const aiId = msg.aiId;
      const phaseIndex = state.currentPhase;
      const tabId = state.tabs[aiId];
      const res = tabId ? await sendToTab(tabId, { type: 'council:getText' }, 8000) : null;
      const text = (res && res.text) || '';
      if (phaseIndex >= 0) {
        applyAnswer(aiId, phaseIndex, { ok: !!text, text, chars: text.length, durationMs: 0, forced: true }, null);
      }
      if (tabId) sendToTab(tabId, { type: 'council:abort' }, 3000);
      log('info', aiId, 'log.forcedDone');
      saveNow();
      broadcast(true);
      return { ok: true, text };
    }

    case 'council:retrySynthesis': {
      if (!state || (state.status !== 'done' && state.status !== 'error')) {
        return { ok: false, error: 'err.notFinished' };
      }
      const epoch = debateEpoch;
      state.status = 'running';
      await runSynthesis();
      if (epoch !== debateEpoch) return { ok: true };
      state.status = 'done';
      state.finishedAt = Date.now();
      try { await chrome.storage.local.set({ [KEY_LAST]: state }); } catch (e) {}
      await saveToHistory(state);
      notifyDebateDone();
      saveNow();
      broadcast(true);
      return { ok: true };
    }

    case 'council:closeWindows': {
      if (!state) return { ok: true };
      for (const wid of Object.values(state.windows || {})) {
        try { await chrome.windows.remove(wid); } catch (e) { /* already closed */ }
      }
      state.windows = {};
      saveNow();
      return { ok: true };
    }

    case 'council:popout': {
      // Open the same panel page as a standalone floating window, so the
      // UI is not tied to a tab. The URL carries ?floating=1 so the panel
      // knows it runs in the floating window and hides its own pop-out
      // controls. The side panel then closes itself (window.close() in
      // sidepanel.js), so only one panel window stays open.
      try {
        // If a floating window is somehow already open, close it first.
        await closeFloatingWindow();
        const win = await chrome.windows.create({
          url: chrome.runtime.getURL('sidepanel.html?floating=1'),
          type: 'popup', width: 420, height: 800, focused: true
        });
        floatingWindowId = win && win.id;
        try { await chrome.storage.local.set({ [KEY_FLOATING]: floatingWindowId }); } catch (e) { /* ignore */ }
        return { ok: true, windowId: floatingWindowId };
      } catch (e) {
        return { ok: false, error: 'err.generic' };
      }
    }

    case 'council:closeFloating': {
      // Sent by the side panel when it opens: close the floating window
      // (if any) so the side panel is the only panel window.
      try {
        await closeFloatingWindow();
        return { ok: true };
      } catch (e) {
        return { ok: false, error: 'err.generic' };
      }
    }

    default:
      return { ok: false, error: 'err.unknownMessage', errorParams: { msg: msg.type } };
  }
}

/* ---------- content-script events ---------- */

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (!msg || typeof msg.type !== 'string') return false;

  if (msg.type === 'council:progress') {
    ensureState().then(() => {
      if (state && msg.jobId) {
        const job = (state.pendingJobs || []).find((j) => j.jobId === msg.jobId);
        if (job && state.aiChars) {
          state.aiChars[job.aiId] = msg.chars || 0;
          broadcast(false);
        }
      }
    });
    return false;
  }

  if (msg.type === 'council:answer') {
    ensureState().then(() => {
      if (!state) return;
      // Normal path: resolve the waiting promise (runPhase applies it).
      if (finishJob(msg.jobId, msg)) return;
      // Restart path: no in-memory waiter; apply from the persisted registry.
      const reg = (state.pendingJobs || []).find((j) => j.jobId === msg.jobId);
      if (reg) {
        if (reg.phaseIndex === null || reg.phaseIndex === undefined) {
          state.pendingJobs = state.pendingJobs.filter((j) => j.jobId !== msg.jobId);
          return;
        }
        applyAnswer(reg.aiId, reg.phaseIndex, msg, msg.jobId);
      }
    });
    return false;
  }

  if (msg.type === 'council:state-request') {
    ensureState().then(() => sendResponse({ ok: true, state }));
    return true;
  }

  // Panel messages (async).
  if (msg.type.startsWith('council:')) {
    handlePanelMessage(msg)
      .then((res) => sendResponse(res))
      .catch((e) => sendResponse({ ok: false, error: (e && e.message) || 'خطای داخلی' }));
    return true;
  }
  return false;
});

/* Long-lived port from the side panel: keeps the worker alive while the
 * panel is open and lets the panel know when the worker restarts. */
chrome.runtime.onConnect.addListener((port) => {
  if (port.name === 'council-panel') {
    port.onMessage.addListener(() => {});
    ensureState().then(() => {
      try { port.postMessage({ type: 'council:state', state }); } catch (e) {}
    });
  }
});

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === 'council-keepalive') {
    // No-op: the alarm itself wakes the worker while a debate runs.
    ensureState().then(() => { if (state) broadcast(false); });
  }
});

chrome.runtime.onInstalled.addListener(() => {
  try {
    chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(() => {});
  } catch (e) { /* older Chrome */ }
  loadScenarioRecords();
});

/* Clicking the "debate finished" notification brings the panel forward. */
try {
  if (chrome.notifications && chrome.notifications.onClicked) {
    chrome.notifications.onClicked.addListener((id) => {
      if (id !== 'council-done') return;
      try { chrome.notifications.clear(id); } catch (e) { /* ignore */ }
      try {
        chrome.windows.getLastFocused((w) => {
          if (w && w.id) chrome.sidePanel.open({ windowId: w.id }).catch(() => {});
        });
      } catch (e) { /* ignore */ }
    });
  }
} catch (e) { /* notifications unavailable */ }

/* Node export for unit tests (build/tests/test-reset.js stubs chrome and
 * wires the classic-script globals before requiring this file). */
if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    newState,
    resetNeedsConfirm,
    resetDebate,
    rerunDebate,
    handlePanelMessage,
    trimDebateForHistory,
    saveToHistory,
    BUILTIN_PRESETS,
    validatePreset,
    _setStateForTest: (s) => { state = s; },
    _getStateForTest: () => state,
    _setSettingsForTest: (s) => { settings = Object.assign(settings, s); },
    _setDebateRunningForTest: (v) => { debateRunning = !!v; },
    _getDebateRunningForTest: () => debateRunning
  };
}
