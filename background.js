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

importScripts('adapters.js', 'scenarios.js');

const KEY_STATE = 'councilState';
const KEY_SCENARIOS = 'scenarios';
const KEY_SETTINGS = 'councilSettings';
const KEY_OVERRIDES = 'adapterOverrides';
const KEY_LAST = 'lastDebate';

let state = null;
let settings = { font: 'B Nazanin', defaultSynthesizer: 'chatgpt', chunkChars: 3000 };
let scenarioRecords = null;
const pendingJobs = new Map(); // jobId -> { resolve, timer, aiId, phaseIndex }
let lastBroadcastAt = 0;
let saveTimer = null;

/* ---------- small helpers ---------- */

function faTime(date) {
  try {
    return new Date(date).toLocaleTimeString('fa-IR', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  } catch (e) {
    return new Date(date).toISOString();
  }
}

function log(kind, aiId, message) {
  if (!state) return;
  state.log.push({ ts: Date.now(), time: faTime(Date.now()), kind, aiId: aiId || null, message });
  if (state.log.length > 500) state.log = state.log.slice(-500);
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

async function openAIWindow(aiId, bounds) {
  const adapter = getAdapter(aiId);
  // Re-use an existing tab for this site if one is already open, moving it
  // into a new tiled popup window so the user stays logged in.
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
  if (!tabId) return { ok: false, error: 'تب باز نشد' };
  await waitForTabComplete(tabId, 20000);
  let alive = await ensureContentScript(tabId);
  if (!alive) return { ok: false, loggedIn: false, inputFound: false, inputEnabled: false, error: 'به صفحه وصل نشد' };
  const res = await sendToTab(tabId, { type: 'council:readiness' }, 10000);
  if (!res) return { ok: false, loggedIn: false, inputFound: false, inputEnabled: false, error: 'پاسخ از صفحه نرسید' };
  return res;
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

function sendToAI(aiId, text, phaseIndex) {
  const tabId = state.tabs[aiId];
  const jobId = 'job-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8);
  const timeoutMs = ADAPTER_DEFAULTS.timeoutMs + 60000;
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      pendingJobs.delete(jobId);
      if (state && state.pendingJobs) {
        state.pendingJobs = state.pendingJobs.filter((j) => j.jobId !== jobId);
      }
      resolve({ ok: false, error: 'پاسخ نرسید (پایان زمان)', errorKey: 'timeout' });
    }, timeoutMs);
    registerPendingJob(jobId, aiId, phaseIndex, resolve, timer);
    chrome.tabs.sendMessage(tabId, { type: 'council:send', text, jobId, timeoutMs: ADAPTER_DEFAULTS.timeoutMs }, (resp) => {
      if (chrome.runtime.lastError) return; // answer event or timeout will settle it
      if (resp) finishJob(jobId, resp);
    });
  });
}

/* Never throws: a dead tab or a messaging failure becomes an error result
 * instead of an unhandled rejection that would stall the debate. */
async function safeSendToAI(aiId, text, phaseIndex) {
  try {
    return await sendToAI(aiId, text, phaseIndex);
  } catch (e) {
    return { ok: false, error: 'خطای داخلی: ' + (e && e.message), errorKey: 'internal' };
  }
}

function applyAnswer(aiId, phaseIndex, result, jobId) {
  if (phaseIndex === null || phaseIndex === undefined || typeof phaseIndex !== 'number') return;
  if (!state.answers[phaseIndex]) state.answers[phaseIndex] = {};
  const prev = state.answers[phaseIndex][aiId];
  if (prev && prev.jobId === jobId) return; // already applied (idempotent)
  const record = {
    text: result.text || '',
    chars: (result.text || '').length,
    durationMs: result.durationMs || 0,
    status: result.ok ? 'done' : 'error',
    error: result.error || null,
    jobId: jobId || null,
    timedOut: !!result.timedOut
  };
  state.answers[phaseIndex][aiId] = record;
  state.aiStatus[aiId] = result.ok ? 'done' : 'error';
  if (result.ok) {
    log('answer', aiId, 'جواب کامل شد (' + record.chars + ' نویسه، ' + Math.round(record.durationMs / 1000) + ' ثانیه)');
  } else {
    log('error', aiId, 'خطا: ' + (result.error || 'نامشخص'));
  }
  if (state.pendingJobs) {
    state.pendingJobs = state.pendingJobs.filter((j) => j.jobId !== jobId);
  }
  scheduleSave();
  broadcast(true);
}

/* ---------- debate run ---------- */

async function runPreflight(participantIds, screen) {
  state.status = 'checking';
  state.tabs = {};
  state.windows = {};
  const bounds = gridBounds(participantIds.length, screen);
  for (let i = 0; i < participantIds.length; i++) {
    const aiId = participantIds[i];
    log('info', aiId, 'باز کردن پنجره ' + adapterName(aiId));
    try {
      const tabId = await openAIWindow(aiId, bounds[i]);
      state.tabs[aiId] = tabId;
    } catch (e) {
      log('error', aiId, 'باز کردن پنجره ناموفق: ' + (e && e.message));
      state.tabs[aiId] = null;
    }
    broadcast();
  }
  const readiness = {};
  for (const aiId of participantIds) {
    const r = await checkReadiness(aiId);
    readiness[aiId] = r;
    log(r.ok ? 'ready' : 'error', aiId, r.ok
      ? 'آماده است'
      : ('آماده نیست: ' + (r.error || 'نامشخص')));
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
  log('info', null, phase.label + ' شروع شد');
  const jobs = activeIds.map(async (aiId) => {
    let prompt;
    if (phase.kind === 'opening') {
      prompt = buildOpeningPrompt(scenario, state.question);
    } else {
      const own = (prev[aiId] && prev[aiId].text) || '';
      const others = activeIds
        .filter((x) => x !== aiId)
        .map((x) => ({ aiId: x, name: adapterName(x), text: (prev[x] && prev[x].text) || '' }))
        .filter((o) => o.text);
      prompt = buildRespondPrompt(scenario, phase.respondIndex, { question: state.question, own, others });
    }
    state.aiStatus[aiId] = 'typing';
    log('send', aiId, 'ارسال پیام در ' + phase.label);
    broadcast();
    const res = await safeSendToAI(aiId, prompt, phaseIndex);
    // The answer event may already have applied this result (idempotent
    // apply); only apply here when no answer is stored yet.
    const existing = (state.answers[phaseIndex] || {})[aiId];
    if (!existing) {
      const jobEntry = (state.pendingJobs || []).find((j) => j.aiId === aiId && j.phaseIndex === phaseIndex);
      applyAnswer(aiId, phaseIndex, res, jobEntry ? jobEntry.jobId : null);
    }
    return res;
  });
  await Promise.allSettled(jobs);
  const round = state.answers[phaseIndex] || {};
  const okCount = Object.values(round).filter((a) => a.status === 'done').length;
  log('info', null, phase.label + ' تمام شد — ' + okCount + ' جواب موفق');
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
  const prompt =
    'چند جواب نهایی به یک سوال داده شده است. بهترین جواب را انتخاب کن و فقط عدد آن را بنویس، بدون هیچ توضیح اضافه.\n\n' +
    cands.map((c) => '--- جواب ' + c.num + ' ---\n' + c.text.slice(0, 1500)).join('\n\n');
  log('info', null, 'رأی‌گیری ناشناس برای انتخاب جمع‌بندی‌کننده شروع شد');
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
  log('info', null, best ? ('برنده رأی‌گیری: ' + adapterName(best)) : 'رأی‌گیری نتیجه‌ای نداشت');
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
  if (!ready.ok) throw new Error('جمع‌بندی‌کننده آماده نیست: ' + (ready.error || 'نامشخص'));
  return tabId;
}

async function runSynthesis() {
  const scenario = getScenarioRecord(state.scenarioId);
  let synthId;
  let mode;
  if (state.synthesizer === 'auto') {
    mode = 'auto';
    synthId = await runVote();
    if (!synthId) {
      synthId = settings.defaultSynthesizer || 'chatgpt';
      log('info', null, 'رأی‌گیری ناموفق بود؛ جمع‌بندی‌کننده پیش‌فرض: ' + adapterName(synthId));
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
    state.synthesis = { by: synthId, mode, text: '', status: 'error', error: (e && e.message) || 'نامشخص' };
    log('error', synthId, 'آماده‌سازی جمع‌بندی‌کننده ناموفق: ' + (e && e.message));
    saveNow();
    broadcast(true);
    return;
  }
  const transcript = buildTranscript({
    phases: state.phases,
    answers: state.answers,
    participantIds: state.participantIds,
    participantNames: Object.fromEntries(state.participantIds.map((id) => [id, adapterName(id)]))
  });
  state.transcript = transcript;
  const chunks = chunkText(transcript, settings.chunkChars || 3000);
  for (let i = 0; i < chunks.length; i++) {
    log('send', synthId, 'ارسال بخش ' + (i + 1) + ' از ' + chunks.length + ' متن مناظره به جمع‌بندی‌کننده');
    await safeSendToAI(synthId,
      'بخش ' + (i + 1) + ' از ' + chunks.length + ' از متن یک مناظره — فقط بخوان و در جواب فقط بنویس «خواندم»:\n' + chunks[i],
      null);
  }
  const synthPrompt = buildSynthesisPrompt(scenario, state.question, transcript);
  log('send', synthId, 'ارسال دستور جمع‌بندی نهایی');
  const res = await safeSendToAI(synthId, synthPrompt, null);
  state.synthesis = {
    by: synthId,
    mode,
    text: (res && res.text) || '',
    status: res && res.ok ? 'done' : 'error',
    error: (res && res.error) || null
  };
  log(res && res.ok ? 'answer' : 'error', synthId,
    res && res.ok ? 'جمع‌بندی نهایی نوشته شد' : ('جمع‌بندی ناموفق: ' + (res && res.error)));
  saveNow();
  broadcast(true);
}

async function runDebate() {
  const scenario = getScenarioRecord(state.scenarioId);
  state.phases = buildPhaseList(scenario, state.roundsOverride);
  state.status = 'running';
  state.startedAt = Date.now();
  state.answers = {};
  state.synthesis = null;
  chrome.alarms.create('council-keepalive', { periodInMinutes: 1 });
  log('info', null, 'مناظره شروع شد — سناریو: ' + scenario.name + '، شرکت‌کننده‌ها: ' +
    state.participantIds.map(adapterName).join('، '));
  broadcast(true);
  try {
    for (let i = 0; i < state.phases.length; i++) {
      state.currentPhase = i;
      const okCount = await runPhase(i);
      const totalDone = Object.values(state.answers).reduce(
        (s, round) => s + Object.values(round).filter((a) => a.status === 'done').length, 0);
      const remaining = state.participantIds.filter(
        (id) => state.aiStatus[id] !== 'skipped' && state.aiStatus[id] !== 'dropped'
      ).length;
      if (totalDone < 1) {
        throw new Error('هیچ هوش مصنوعی جواب نداد؛ مناظره متوقف شد');
      }
      if (remaining < 2) {
        log('info', null, 'کمتر از ۲ مدل فعال باقی ماند؛ می‌رویم سراغ جمع‌بندی با جواب‌های موجود');
        break;
      }
      if (okCount === 0) {
        log('info', null, 'این دور جواب تازه‌ای نداشت؛ می‌رویم سراغ جمع‌بندی با جواب‌های موجود');
        break;
      }
    }
    await runSynthesis();
    state.status = 'done';
    state.finishedAt = Date.now();
    log('info', null, 'مناظره تمام شد');
  } catch (e) {
    state.status = 'error';
    state.error = (e && e.message) || 'خطای نامشخص';
    log('error', null, state.error);
  }
  try { chrome.alarms.clear('council-keepalive'); } catch (e) {}
  // Save the finished debate for export/print.
  try {
    await chrome.storage.local.set({ [KEY_LAST]: state });
  } catch (e) {}
  saveNow();
  broadcast(true);
}

/* ---------- panel message handling ---------- */

function newState(config) {
  return {
    version: 1,
    status: 'idle',
    question: config.question || '',
    scenarioId: config.scenarioId || 'critique',
    participantIds: config.participantIds || [],
    synthesizer: config.synthesizer || 'auto',
    roundsOverride: config.roundsOverride || null,
    screen: config.screen || null,
    tabs: {},
    windows: {},
    readiness: {},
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
    finishedAt: null
  };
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
      if (!tabId) return { ok: false, error: 'تب این مدل باز نیست' };
      const res = await sendToTab(tabId, { type: 'council:testSelectors' }, 10000);
      return res || { ok: false, error: 'پاسخ از صفحه نرسید' };
    }

    case 'council:start': {
      const cfg = msg.payload || {};
      const ids = (cfg.participantIds || []).slice(0, 4);
      if (ids.length < 2) return { ok: false, error: 'حداقل ۲ هوش مصنوعی انتخاب کنید' };
      if (!cfg.question || !cfg.question.trim()) return { ok: false, error: 'سوال را بنویسید' };
      await loadScenarioRecords();
      state = newState({
        question: cfg.question.trim(),
        scenarioId: cfg.scenarioId,
        participantIds: ids,
        synthesizer: cfg.synthesizer || 'auto',
        roundsOverride: cfg.roundsOverride || null,
        screen: cfg.screen || null
      });
      saveNow();
      const readiness = await runPreflight(ids, cfg.screen || null);
      return { ok: true, state, readiness };
    }

    case 'council:recheck': {
      if (!state || !state.participantIds.length) return { ok: false, error: 'مناظره‌ای شروع نشده است' };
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
      if (!state) return { ok: false, error: 'مناظره‌ای شروع نشده است' };
      const readyOnly = !!msg.readyOnly;
      if (readyOnly) {
        const readyIds = state.participantIds.filter((id) => state.readiness[id] && state.readiness[id].ok);
        if (readyIds.length < 2) return { ok: false, error: 'کمتر از ۲ مدل آماده‌اند' };
        state.participantIds = readyIds;
        state.aiStatus = Object.fromEntries(readyIds.map((id) => [id, 'waiting']));
      } else {
        const notReady = state.participantIds.filter((id) => !(state.readiness[id] && state.readiness[id].ok));
        if (notReady.length) {
          return { ok: false, error: 'این مدل‌ها آماده نیستند: ' + notReady.map(adapterName).join('، ') };
        }
      }
      runDebate(); // async; progress arrives via state broadcasts
      return { ok: true };
    }

    case 'council:stop': {
      if (!state) return { ok: true };
      for (const aiId of Object.keys(state.tabs || {})) {
        if (state.tabs[aiId]) sendToTab(state.tabs[aiId], { type: 'council:abort' }, 3000);
      }
      state.status = 'idle';
      log('info', null, 'مناظره توسط کاربر متوقف شد');
      try { chrome.alarms.clear('council-keepalive'); } catch (e) {}
      saveNow();
      broadcast(true);
      return { ok: true };
    }

    case 'council:retry': {
      if (!state || state.status !== 'running') return { ok: false, error: 'مناظره‌ای در حال اجرا نیست' };
      const aiId = msg.aiId;
      const phaseIndex = state.currentPhase;
      if (phaseIndex < 0) return { ok: false, error: 'دوری در حال اجرا نیست' };
      const scenario = getScenarioRecord(state.scenarioId);
      const phase = state.phases[phaseIndex];
      const prev = phaseIndex > 0 ? (state.answers[phaseIndex - 1] || {}) : {};
      let prompt;
      if (phase.kind === 'opening') {
        prompt = buildOpeningPrompt(scenario, state.question);
      } else {
        const own = (prev[aiId] && prev[aiId].text) || '';
        const others = state.participantIds
          .filter((x) => x !== aiId)
          .map((x) => ({ aiId: x, name: adapterName(x), text: (prev[x] && prev[x].text) || '' }))
          .filter((o) => o.text);
        prompt = buildRespondPrompt(scenario, phase.respondIndex, { question: state.question, own, others });
      }
      state.aiStatus[aiId] = 'typing';
      log('send', aiId, 'تلاش دوباره در ' + phase.label);
      broadcast(true);
      const res = await safeSendToAI(aiId, prompt, phaseIndex);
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
      log('info', msg.aiId, 'از ادامه مناظره کنار گذاشته شد');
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
      log('info', aiId, 'به صورت اجباری تمام‌شده اعلام شد');
      saveNow();
      broadcast(true);
      return { ok: true, text };
    }

    case 'council:retrySynthesis': {
      if (!state || (state.status !== 'done' && state.status !== 'error')) {
        return { ok: false, error: 'مناظره‌ای تمام نشده است' };
      }
      state.status = 'running';
      await runSynthesis();
      state.status = 'done';
      state.finishedAt = Date.now();
      try { await chrome.storage.local.set({ [KEY_LAST]: state }); } catch (e) {}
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

    default:
      return { ok: false, error: 'پیام ناشناخته: ' + msg.type };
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
