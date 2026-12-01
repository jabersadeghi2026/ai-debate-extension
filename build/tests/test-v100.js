/* Tests for v1.0.0: quick presets, re-run with other models, manual
 * pause, answer-length control, full backup/restore, Markdown export,
 * pre-start usage estimate, and Kimi as the 11th model.
 *
 * What the user asked for (2026-12-01): implement every improvement
 * suggestion from the previous turn — presets, re-run, pause, answer
 * length, full backup, Markdown export, cap estimate, Kimi — and bump
 * the version to 1.0.0.
 * Run: node tests/test-v100.js  (from build/)
 */
const assert = require('assert');
const fs = require('fs');

let n = 0;
function check(cond, label) {
  n++;
  assert.ok(cond, label);
  console.log('ok', n, '-', label);
}

(async () => {
  /* ================= Part A: scenarios.js ================= */
  global.I18N = require('../../i18n.js');
  const A = require('../../adapters.js');
  global.AI_ADAPTERS = A.AI_ADAPTERS;
  global.ADAPTER_DEFAULTS = A.ADAPTER_DEFAULTS;
  global.getAdapter = A.getAdapter;
  global.getAdapterForHost = A.getAdapterForHost;
  global.applyAdapterOverrides = A.applyAdapterOverrides;
  const S = require('../../scenarios.js');
  for (const k of Object.keys(S)) global[k] = S[k];

  /* A1. Answer-length instructions. */
  check(S.lengthInstructionFor('fa', 'short').indexOf('کوتاه') >= 0, 'A1 fa short length instruction');
  check(S.lengthInstructionFor('en', 'long').indexOf('detail') >= 0, 'A1 en long length instruction');
  check(S.lengthInstructionFor('fa', 'medium') === '', 'A1 medium adds no instruction');
  check(S.lengthInstructionFor('fa', 'bogus') === '', 'A1 unknown length adds nothing');

  /* A2. Pre-start estimate: 3 models, 1 respond round, auto synthesis. */
  const scenario = S.getDefaultScenario('critique');
  const est = S.estimateDebate({
    scenario, question: 'سوال تستی؟', participantIds: ['chatgpt', 'claude', 'gemini'],
    respondRounds: 1, synthesizer: 'auto', lang: 'fa', chunkChars: 3000
  });
  // messages: 3 models x (1 opening + 1 respond) + 3 votes + synth
  // (transcript 3*2*1500 = 9000 chars -> ceil(9000/3000) = 3 chunks + 1 prompt).
  check(est.messages === 6 + 3 + 4, 'A2 estimate message count is 13, got ' + est.messages);
  check(est.chars > 0 && est.chars > est.synthChars, 'A2 estimate chars are positive');
  check(Object.keys(est.perModel).length === 3 && est.perModel.chatgpt > 0, 'A2 per-model estimate for every participant');
  check(est.synthMessages === 4, 'A2 synthesis messages are 3 chunks + 1 prompt');

  /* A3. Manual synthesiser: no vote messages. */
  const est2 = S.estimateDebate({
    scenario, question: 'q', participantIds: ['chatgpt', 'gemini'],
    respondRounds: 1, synthesizer: 'chatgpt', lang: 'fa', chunkChars: 3000
  });
  // messages: 2 x 2 + synth (transcript 2*2*1500 = 6000 -> 2 chunks + 1).
  check(est2.messages === 4 + 3, 'A3 manual synthesis estimate is 7 messages, got ' + est2.messages);

  /* A4. Short answers estimate smaller than long ones. */
  const estShort = S.estimateDebate({
    scenario, question: 'q', participantIds: ['chatgpt', 'gemini'],
    respondRounds: 1, synthesizer: 'chatgpt', lang: 'fa', length: 'short'
  });
  const estLong = S.estimateDebate({
    scenario, question: 'q', participantIds: ['chatgpt', 'gemini'],
    respondRounds: 1, synthesizer: 'chatgpt', lang: 'fa', length: 'long'
  });
  check(estShort.chars < estLong.chars, 'A4 short estimate is smaller than long estimate');

  /* ================= Part B: background.js ================= */
  const store = {};
  const createdWindows = [];
  const createdTabs = [];
  let nextWindowId = 500;
  let nextTabId = 700;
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
      create: async (opts) => {
        const id = nextTabId++;
        createdTabs.push({ id, url: opts.url, active: opts.active });
        return { id, url: opts.url };
      },
      sendMessage: (tabId, msg, cb) => {
        const done = (resp) => { if (typeof cb === 'function') cb(resp); };
        if (msg && msg.type === 'council:ping') return done({ ok: true });
        if (msg && msg.type === 'council:readiness') {
          return done({ ok: true, loggedIn: true, inputFound: true, inputEnabled: true });
        }
        return done({ ok: true });
      },
      remove: async () => {}
    },
    windows: {
      create: async (opts) => {
        const windowId = nextWindowId++;
        createdWindows.push({ windowId, url: opts.url });
        return { id: windowId, tabs: [{ id: 600 + windowId }] };
      },
      remove: async () => {}
    },
    scripting: { executeScript: async () => {} },
    notifications: {
      create: () => Promise.resolve('n1'),
      onClicked: { addListener: () => {} },
      clear: () => {}
    }
  };
  global.importScripts = () => {};

  const B = require('../../background.js');

  /* B1. Built-in presets. */
  check(B.BUILTIN_PRESETS.length === 4, 'B1 four built-in presets');
  for (const p of B.BUILTIN_PRESETS) {
    check(B.validatePreset(p) === null, 'B1 preset ' + p.id + ' is valid');
  }
  check(B.validatePreset({ id: 'x', name: '', scenarioId: 'critique', participantIds: ['chatgpt', 'claude'], synthesizer: 'auto' }) === 'err.preset.name', 'B1 preset without a name is rejected');
  check(B.validatePreset({ id: 'x', name: 'n', scenarioId: 'critique', participantIds: ['chatgpt'], synthesizer: 'auto' }) === 'err.preset.participants', 'B1 preset with one model is rejected');
  check(B.validatePreset({ id: 'x', name: 'n', scenarioId: 'nope', participantIds: ['chatgpt', 'claude'], synthesizer: 'auto' }) === 'err.preset.scenario', 'B1 preset with an unknown scenario is rejected');
  check(B.validatePreset({ id: 'x', name: 'n', scenarioId: 'critique', participantIds: ['chatgpt', 'claude'], synthesizer: 'nope' }) === 'err.preset.synthesizer', 'B1 preset with an unknown synthesiser is rejected');
  check(B.validatePreset({ id: 'x', name: 'n', scenarioId: 'critique', participantIds: ['chatgpt', 'claude'], synthesizer: 'auto', roundsOverride: 5 }) === 'err.preset.rounds', 'B1 preset with 5 rounds is rejected');

  /* B2. Preset storage round-trip. */
  let res = await B.handlePanelMessage({ type: 'council:getPresets' });
  check(res.ok && res.presets.length === 4 && res.builtins.length === 4, 'B2 getPresets returns the 4 built-ins');
  res = await B.handlePanelMessage({
    type: 'council:savePreset',
    preset: { id: 'preset-custom1', name: 'ترکیب من', scenarioId: 'deep', participantIds: ['claude', 'deepseek'], synthesizer: 'claude', roundsOverride: 2 }
  });
  check(res.ok && res.presets.length === 5, 'B2 saving a custom preset makes 5');
  res = await B.handlePanelMessage({ type: 'council:getPresets' });
  check(res.presets.some((p) => p.id === 'preset-custom1' && p.roundsOverride === 2), 'B2 custom preset is stored with its rounds override');
  res = await B.handlePanelMessage({ type: 'council:deletePreset', id: 'preset-custom1' });
  check(res.ok && res.presets.length === 4, 'B2 deleting the custom preset leaves 4');
  res = await B.handlePanelMessage({ type: 'council:deletePreset', id: 'preset-decision' });
  check(!res.ok && res.error === 'err.preset.builtin', 'B2 a built-in preset cannot be deleted');

  /* B3. Manual pause / resume. */
  const st = B.newState({ question: 'q', scenarioId: 'critique', participantIds: ['chatgpt', 'claude'] });
  st.status = 'running';
  B._setStateForTest(st);
  res = await B.handlePanelMessage({ type: 'council:pauseDebate' });
  check(res.ok && B._getStateForTest().paused === true, 'B3 pause sets paused');
  res = await B.handlePanelMessage({ type: 'council:resumeDebate' });
  check(res.ok && B._getStateForTest().paused === false, 'B3 resume clears paused');
  res = await B.handlePanelMessage({ type: 'council:resumeDebate' });
  check(!res.ok && res.error === 'err.notPaused', 'B3 resume when not paused is rejected');
  B._getStateForTest().status = 'idle';
  res = await B.handlePanelMessage({ type: 'council:pauseDebate' });
  check(!res.ok && res.error === 'err.notRunning', 'B3 pause when idle is rejected');

  /* B4. Re-run with other models. */
  const done = B.newState({ question: 'سوال قدیمی', scenarioId: 'deep', participantIds: ['chatgpt', 'claude'] });
  done.status = 'done';
  done.synthesis = { by: 'chatgpt', mode: 'manual', text: 'جمع‌بندی', status: 'done' };
  done.phases = [{ id: 'opening', kind: 'opening', label: 'دور ۱' }];
  B._setStateForTest(done);
  res = await B.handlePanelMessage({ type: 'council:rerun', confirmed: false });
  check(!res.ok && res.error === 'err.resetNeedsConfirm', 'B4 re-run of a finished debate needs confirmation');
  res = await B.handlePanelMessage({ type: 'council:rerun', confirmed: true });
  check(res.ok && res.state.question === 'سوال قدیمی', 'B4 re-run keeps the question');
  check(res.state.status === 'idle' && res.state.phases.length === 0, 'B4 re-run resets to an idle setup');
  check(res.state.scenarioId === 'deep' && res.state.participantIds.length === 2, 'B4 re-run keeps scenario and models');

  /* B5. Full backup export / import. */
  res = await B.handlePanelMessage({ type: 'council:exportBackup' });
  check(res.ok && res.backup.version === 1 && res.backup.app === 'ai-debate-extension', 'B5 exportBackup has version and app');
  check(res.backup.data && res.backup.data.settings && Array.isArray(res.backup.data.scenarios) &&
    res.backup.data.adapterOverrides !== undefined && Array.isArray(res.backup.data.presets) &&
    Array.isArray(res.backup.data.history), 'B5 exportBackup carries all five sections');
  res = await B.handlePanelMessage({
    type: 'council:importBackup',
    backup: { version: 1, data: { settings: { answerLength: 'long', unknownKey: 'drop me' } } }
  });
  check(res.ok && res.settings.answerLength === 'long', 'B5 import applies the answer-length setting');
  check(res.settings.unknownKey === undefined, 'B5 import drops unknown setting keys');
  res = await B.handlePanelMessage({ type: 'council:importBackup', backup: { version: 1, data: {} } });
  check(res.ok, 'B5 import of an empty-data backup is accepted');
  res = await B.handlePanelMessage({ type: 'council:importBackup', backup: { version: 1 } });
  check(!res.ok && res.error === 'err.backup.invalid', 'B5 import without data is rejected');
  res = await B.handlePanelMessage({
    type: 'council:importBackup',
    backup: { version: 1, data: { settings: { answerLength: 'huge' } } }
  });
  check(!res.ok && res.error === 'err.backup.invalid', 'B5 import with a bad answer length is rejected');
  res = await B.handlePanelMessage({
    type: 'council:importBackup',
    backup: { version: 1, data: { scenarios: [{ id: 'bad' }] } }
  });
  check(!res.ok && res.error === 'err.backup.invalid', 'B5 import with an invalid scenario is rejected');

  /* ================= Part C: export.js + Kimi + version ================= */
  const E = require('../../export.js');
  const debate = {
    question: 'سوال؟',
    participantIds: ['chatgpt', 'claude'],
    participantNames: { chatgpt: 'ChatGPT', claude: 'Claude' },
    phases: [
      { id: 'opening', kind: 'opening', label: 'دور ۱ — جواب مستقل' },
      { id: 'respond0', kind: 'respond', respondIndex: 0, label: 'دور ۲ — پاسخ و نقد' }
    ],
    answers: {
      0: {
        chatgpt: { text: 'جواب اول', status: 'done' },
        claude: { text: 'جواب دوم', status: 'done' }
      },
      1: {
        chatgpt: { text: 'پنل خورشیدی ارزان‌تر است | درست | گزارش انرژی ۲۰۲۶', status: 'done' },
        claude: { text: 'جواب دوم', status: 'done' }
      }
    },
    synthesis: { by: 'chatgpt', mode: 'manual', text: 'جمع‌بندی نهایی\nادعا | درست | منبع', status: 'done' },
    startedAt: Date.now()
  };
  const fc = S.getDefaultScenario('factcheck');
  const md = E.buildMarkdown(debate, { scenario: fc, reportLang: 'fa' });
  check(md.indexOf('# ') === 0, 'C1 markdown starts with an H1 title');
  check(md.indexOf('## دور ۱') >= 0 && md.indexOf('### ChatGPT') >= 0, 'C1 markdown has round and model headings');
  check(md.indexOf('| --- |') >= 0 && md.indexOf('پنل خورشیدی ارزان‌تر است | درست | گزارش انرژی ۲۰۲۶') >= 0, 'C1 markdown has the claims table');
  check(md.indexOf('جمع‌بندی نهایی') >= 0, 'C1 markdown includes the synthesis');
  const mdEn = E.buildMarkdown(debate, { scenario: fc, reportLang: 'en' });
  check(mdEn.indexOf('# ') === 0 && mdEn.indexOf('### ChatGPT') >= 0, 'C1 markdown works in English too');

  /* C2. Kimi is the 11th adapter. */
  check(A.AI_ADAPTERS.length === 11, 'C2 exactly 11 adapters');
  const kimi = A.getAdapter('kimi');
  check(kimi && kimi.host === 'kimi.com' && kimi.url === 'https://www.kimi.com/', 'C2 Kimi adapter exists with its site');
  check(Array.isArray(kimi.input) && kimi.input.length > 0 && Array.isArray(kimi.sendButton) && kimi.sendButton.length > 0,
    'C2 Kimi has input and send selectors');

  /* C3. Version 1.0.0 everywhere. */
  const manifest = JSON.parse(fs.readFileSync('../manifest.json', 'utf8'));
  check(manifest.version === '1.1.0', 'C3 manifest version is 1.1.0');
  check(manifest.content_scripts[0].matches.some((m) => m.indexOf('kimi.com') >= 0), 'C3 manifest matches kimi.com');
  check(manifest.host_permissions.some((m) => m.indexOf('kimi.com') >= 0), 'C3 manifest has the kimi.com host permission');
  check(I18N.t('fa', 'app.version') === '۱٫۱٫۰' && I18N.t('en', 'app.version') === '1.1.0', 'C3 app.version strings are 1.1.0');
  check(I18N.t('fa', 'main.rerun') !== 'main.rerun', 'C3 fa rerun string exists');
  check(I18N.t('en', 'preset.title') === 'Quick presets', 'C3 en preset title exists');
  check(I18N.t('fa', 'backup.title') === 'پشتیبان‌گیری و بازیابی', 'C3 fa backup title exists');
  check(I18N.t('fa', 'output.answerLengthShort') === 'کوتاه', 'C3 fa answer-length options exist');
  check(I18N.t('fa', 'main.estimate', { chars: '۱٬۰۰۰', messages: '۵' }).indexOf('۱٬۰۰۰') >= 0, 'C3 estimate string takes its numbers');
  check(I18N.t('fa', 'err.preset.builtin') !== 'err.preset.builtin', 'C3 fa preset-builtin error exists');
  check(I18N.t('fa', 'health.help').indexOf('۱۱') >= 0, 'C3 health help says 11 models');

  console.log('\nAll ' + n + ' checks passed.');
})().catch((e) => {
  console.error('FAILED after ' + n + ' checks:', e && e.message);
  process.exit(1);
});
