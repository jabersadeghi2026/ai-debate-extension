/* sidepanel.js — side panel UI for شورای هوش مصنوعی.
 * Talks to background.js via chrome.runtime.sendMessage; receives live
 * state broadcasts ({ type: 'council:state' }). Keeps a long-lived Port
 * open so the service worker stays alive while the panel is open.
 *
 * Bilingual: every user-visible string goes through I18N.t(uiLang, ...).
 * The UI language (settings.uiLang, default 'fa') is switched from the
 * menu and re-renders immediately; document lang/dir follow it.
 * The debate/report language (settings.reportLang: 'ui' | 'fa' | 'en')
 * is chosen in the output settings and is sent with council:start as
 * debateLang and with the Word export as reportLang.
 */
(function () {
  'use strict';

  const $ = (id) => document.getElementById(id);
  const ADAPTER_FIELDS = [
    { key: 'input' },
    { key: 'sendButton' },
    { key: 'stopButton' },
    { key: 'answerItem' },
    { key: 'answerContainer' },
    { key: 'loginOut' },
    { key: 'loginText' },
    { key: 'errorTexts' }
  ];
  const STATUS_KEYS = {
    waiting: 'status.waiting', typing: 'status.typing', done: 'status.done',
    error: 'status.error', skipped: 'status.skipped', dropped: 'status.dropped'
  };
  const CREATOR_EMAIL = 'jabersadeghi2026@gmail.com';

  let uiLang = 'fa';
  let state = null;
  let settings = { font: 'B Nazanin', defaultSynthesizer: 'chatgpt', chunkChars: 3000, uiLang: 'fa', reportLang: 'ui' };
  let scenarios = [];
  let adapters = [];
  let overrides = {};
  let selectedAIs = ['chatgpt', 'claude', 'gemini'];
  let pendingSynth = null; // user's in-progress synthesiser pick (not yet sent to background)
  let pendingScenario = null; // user's in-progress scenario pick (not yet sent to background)
  let pendingAIs = null; // user's in-progress model selection (not yet sent to background)
  let adapterAdvanced = false;
  let scEditLang = 'fa';
  let outputInstrEdit = null; // working copy {fa, en} of settings.outputInstructions
  let port = null;

  /* True when this page runs inside the floating pop-out window
   * (background.js opens it as sidepanel.html?floating=1). In the
   * floating window the pop-out controls are hidden (CSS) and the
   * panel must not ask to close itself. */
  const IS_FLOATING = (function () {
    try { return new URLSearchParams(window.location.search).has('floating'); } catch (e) { return false; }
  })();

  function t(key, vars) {
    return I18N.t(uiLang, key, vars);
  }

  function fmtN(n) {
    return I18N.fmtNum(n, uiLang);
  }

  /* Translate a background/content error (key, {errorKey}, or a stored
   * Persian string) into the current UI language. */
  function errMsg(e) {
    if (!e) return t('main.startFailed');
    return I18N.errText(e, uiLang);
  }

  function errMsgRes(res, fallbackKey) {
    if (!res) return t(fallbackKey || 'main.startFailed');
    if (res.ok) return '';
    return I18N.errText({ error: res.error, errorParams: res.errorParams }, uiLang)
      || t(fallbackKey || 'main.startFailed');
  }

  /* The debate/report language: explicit choice, or the UI language. */
  function resolveDebateLang() {
    return (settings.reportLang === 'fa' || settings.reportLang === 'en') ? settings.reportLang : uiLang;
  }

  function send(msg) {
    return new Promise((resolve) => {
      try {
        chrome.runtime.sendMessage(msg, (res) => resolve(res || { ok: false, error: 'err.no-response' }));
      } catch (e) {
        resolve({ ok: false, error: 'err.no-response' });
      }
    });
  }

  function adapterName(id) {
    const a = adapters.find((x) => x.id === id);
    return a ? a.name : id;
  }

  function scenarioById(id) {
    return scenarios.find((s) => s.id === id) || scenarios[0] || null;
  }

  function scenarioName(s) {
    return s ? scenarioField(s, 'name', uiLang) : '';
  }

  function statusText(status) {
    const key = STATUS_KEYS[status];
    return key ? t(key) : (status || t('main.readyUnknown'));
  }

  /* ---------- language ---------- */

  function applyStaticTexts() {
    document.querySelectorAll('[data-i18n]').forEach((el) => {
      el.textContent = t(el.getAttribute('data-i18n'));
    });
    document.querySelectorAll('[data-i18n-placeholder]').forEach((el) => {
      el.setAttribute('placeholder', t(el.getAttribute('data-i18n-placeholder')));
    });
    document.querySelectorAll('[data-i18n-aria]').forEach((el) => {
      el.setAttribute('aria-label', t(el.getAttribute('data-i18n-aria')));
    });
  }

  function applyLang() {
    I18N.applyDocLang(uiLang);
    document.title = t('app.name');
    applyStaticTexts();
    $('aboutHeading').textContent = t('about.heading', { name: t('app.name'), version: t('app.version') });
    $('aboutText').textContent = t('app.tagline');
    const creatorEl = $('aboutCreator');
    creatorEl.innerHTML = '';
    const creatorLabel = document.createElement('span');
    creatorLabel.textContent = t('about.creator') + ': ';
    creatorEl.appendChild(creatorLabel);
    const creatorName = document.createElement('span');
    creatorName.textContent = t('about.creatorName');
    creatorEl.appendChild(creatorName);
    creatorEl.appendChild(document.createTextNode(' — '));
    const creatorMail = document.createElement('a');
    creatorMail.href = 'mailto:' + CREATOR_EMAIL;
    creatorMail.dir = 'ltr';
    creatorMail.textContent = CREATOR_EMAIL;
    creatorEl.appendChild(creatorMail);
    $('aboutNote').textContent = t('app.aboutNote');
    $('langFaBtn').disabled = uiLang === 'fa';
    $('langEnBtn').disabled = uiLang === 'en';
    $('scenarioLangBtn').textContent = scEditLang === 'fa' ? 'فارسی' : 'English';
    $('adapterModeBtn').textContent = t(adapterAdvanced ? 'adapter.simple' : 'adapter.advanced');
    renderAIPicker();
    renderScenarioSelect();
    renderSynthSelect();
    renderScenarioEditSelect();
    renderAdapterSelect();
    fillOutputForm();
    renderAll();
  }

  async function setUiLang(lang) {
    uiLang = lang === 'en' ? 'en' : 'fa';
    settings.uiLang = uiLang;
    applyLang();
    await send({ type: 'council:saveSettings', settings: { uiLang } });
  }

  /* ---------- rendering ---------- */

  /* Multi-select dropdown for the AI models. Closed, it shows the names
   * of the selected models (or the count + first names when many are
   * selected); open, it is a checkbox list. The 2–4 rule is enforced
   * here: a 5th model cannot be ticked, and dropping below 2 is refused
   * with a message. */
  function aiDropdownLabel() {
    const names = selectedAIs.map(adapterName);
    if (!names.length) return t('main.aiNoneSelected');
    const sep = uiLang === 'fa' ? '، ' : ', ';
    if (names.length <= 2) return names.join(sep);
    return t('main.aiSelectedNames', { n: fmtN(names.length), names: names.slice(0, 2).join(sep) });
  }

  function setDropdownOpen(open) {
    const dd = $('aiDropdown');
    const list = $('aiDropdownList');
    const btn = $('aiDropdownBtn');
    if (!dd || !list || !btn) return;
    dd.classList.toggle('open', !!open);
    list.hidden = !open;
    btn.setAttribute('aria-expanded', open ? 'true' : 'false');
  }

  function renderAIPicker() {
    const btn = $('aiDropdownBtn');
    const list = $('aiDropdownList');
    if (!btn || !list) return;
    $('aiDropdownLabel').textContent = aiDropdownLabel();
    list.innerHTML = '';
    for (const a of adapters) {
      const label = document.createElement('label');
      label.className = 'ai-option' + ((!selectedAIs.includes(a.id) && selectedAIs.length >= 4) ? ' disabled' : '');
      const cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.checked = selectedAIs.includes(a.id);
      cb.disabled = !cb.checked && selectedAIs.length >= 4;
      cb.addEventListener('change', () => {
        if (cb.checked) {
          if (selectedAIs.length < 4) {
            selectedAIs.push(a.id);
          } else {
            cb.checked = false;
          }
        } else if (selectedAIs.length > 2) {
          selectedAIs = selectedAIs.filter((x) => x !== a.id);
        } else {
          // Refuse to drop below 2 models.
          cb.checked = true;
          $('formError').textContent = t('main.minAIs');
          $('formError').hidden = false;
          return;
        }
        pendingAIs = selectedAIs.slice();
        $('formError').hidden = true;
        renderAIPicker();
      });
      label.appendChild(cb);
      label.appendChild(document.createTextNode(a.name));
      list.appendChild(label);
    }
    $('aiCounter').textContent = t('main.aiSelected', { n: fmtN(selectedAIs.length) });
  }

  function renderScenarioSelect() {
    const sel = $('scenarioSelect');
    sel.innerHTML = '';
    for (const s of scenarios) {
      const opt = document.createElement('option');
      opt.value = s.id;
      opt.textContent = scenarioName(s);
      sel.appendChild(opt);
    }
    // A pick the user made after the last state update (e.g. after the
    // readiness check) wins over the stored value; otherwise follow state.
    const wantScenario = pendingScenario || (state && state.scenarioId);
    if (wantScenario && scenarios.some((s) => s.id === wantScenario)) sel.value = wantScenario;
    updateScenarioDesc();
  }

  function updateScenarioDesc() {
    const s = scenarioById($('scenarioSelect').value);
    $('scenarioDesc').textContent = s
      ? (scenarioField(s, 'description', uiLang) + t('main.scenarioDescSuffix', { n: fmtN(s.defaultRespondRounds) }))
      : '';
  }

  function renderSynthSelect() {
    const sel = $('synthSelect');
    sel.innerHTML = '';
    const auto = document.createElement('option');
    auto.value = 'auto';
    auto.textContent = t('main.synthAuto');
    sel.appendChild(auto);
    for (const a of adapters) {
      const opt = document.createElement('option');
      opt.value = a.id;
      opt.textContent = a.name;
      sel.appendChild(opt);
    }
    // A pick the user made after the last state update wins over the
    // stored value; otherwise follow state. (Re-rendering used to
    // discard the manual pick and silently fall back to 'auto'.)
    const wantSynth = pendingSynth || (state && state.synthesizer) || 'auto';
    if ([...sel.options].some((o) => o.value === wantSynth)) sel.value = wantSynth;
  }

  function renderPreflight() {
    const sec = $('preflightSection');
    if (!state || !state.readiness || !Object.keys(state.readiness).length) {
      sec.hidden = true;
      return;
    }
    sec.hidden = false;
    const list = $('preflightList');
    list.innerHTML = '';
    for (const aiId of state.participantIds) {
      const r = state.readiness[aiId] || {};
      const li = document.createElement('li');
      const dot = document.createElement('span');
      dot.className = 'dot ' + (r.ok ? 'ok' : 'bad');
      const name = document.createElement('span');
      name.textContent = adapterName(aiId);
      const detail = document.createElement('span');
      detail.className = 'check-detail';
      detail.textContent = r.ok
        ? t('main.readyOk')
        : t('main.readyNotOk', { error: I18N.errText({ error: r.error, errorParams: r.errorParams }, uiLang) || t('main.readyUnknown') });
      li.appendChild(dot);
      li.appendChild(name);
      li.appendChild(detail);
      list.appendChild(li);
    }
    const allOk = state.participantIds.every((id) => state.readiness[id] && state.readiness[id].ok);
    $('beginBtn').disabled = !allOk;
  }

  function renderMonitor() {
    const sec = $('monitorSection');
    if (!state || (state.status !== 'running' && state.status !== 'done' && state.status !== 'error' && state.status !== 'checking' && state.status !== 'ready')) {
      sec.hidden = true;
      return;
    }
    if (state.status === 'checking' || state.status === 'ready') { sec.hidden = true; return; }
    sec.hidden = false;
    const list = $('monitorList');
    list.innerHTML = '';
    const running = state.status === 'running';
    for (const aiId of state.participantIds) {
      const card = document.createElement('div');
      card.className = 'monitor-card';
      const head = document.createElement('div');
      head.className = 'monitor-head';
      const name = document.createElement('span');
      name.className = 'monitor-name';
      name.textContent = adapterName(aiId);
      const badge = document.createElement('span');
      const st = state.aiStatus[aiId] || 'waiting';
      badge.className = 'status-badge ' + (st === 'typing' ? 'typing' : st === 'done' ? 'done' : st === 'error' ? 'error' : '');
      badge.textContent = statusText(st);
      head.appendChild(name);
      head.appendChild(badge);
      card.appendChild(head);
      const snippet = document.createElement('div');
      snippet.className = 'monitor-snippet';
      const phaseAnswers = state.answers[state.currentPhase] || {};
      const a = phaseAnswers[aiId];
      const chars = state.aiChars && state.aiChars[aiId];
      if (a && a.text) snippet.textContent = a.text.slice(0, 220);
      else if (chars) snippet.textContent = t('main.typingChars', { chars: fmtN(chars) });
      else if (a && a.error) snippet.textContent = t('main.errorPrefix', { error: I18N.errText(a, uiLang) });
      else snippet.textContent = t('main.noSnippet');
      card.appendChild(snippet);
      if (running) {
        const btns = document.createElement('div');
        btns.className = 'mini-btns';
        const mkBtn = (labelKey, fn) => {
          const b = document.createElement('button');
          b.type = 'button';
          b.textContent = t(labelKey);
          b.addEventListener('click', fn);
          btns.appendChild(b);
        };
        mkBtn('main.retry', () => send({ type: 'council:retry', aiId }));
        mkBtn('main.skip', () => send({ type: 'council:skip', aiId }));
        mkBtn('main.forceDone', () => send({ type: 'council:forceDone', aiId }));
        card.appendChild(btns);
      }
      list.appendChild(card);
    }
    $('stopBtn').style.display = running ? '' : 'none';
  }

  function renderResult() {
    const sec = $('resultSection');
    const synth = state && state.synthesis;
    if (!state || state.status !== 'done') {
      if (state && state.status === 'error' && synth && synth.error) {
        sec.hidden = false;
        $('synthMeta').textContent = t('main.synthFailed', { error: I18N.errText(synth, uiLang) });
        $('synthText').textContent = '';
        $('retrySynthBtn').hidden = false;
        return;
      }
      sec.hidden = true;
      return;
    }
    sec.hidden = false;
    if (synth && synth.text) {
      $('synthMeta').textContent = t('main.synthBy', {
        name: adapterName(synth.by),
        mode: t(synth.mode === 'auto' ? 'main.synthModeAuto' : 'main.synthModeManual')
      });
      $('synthText').textContent = synth.text;
      $('retrySynthBtn').hidden = true;
    } else {
      $('synthMeta').textContent = t('main.synthMissing') + (synth && synth.error ? ': ' + I18N.errText(synth, uiLang) : '');
      $('synthText').textContent = '';
      $('retrySynthBtn').hidden = false;
    }
  }

  function renderLog() {
    const list = $('logList');
    if (!list) return;
    list.innerHTML = '';
    const log = (state && state.log) || [];
    for (const entry of log.slice(-200)) {
      const div = document.createElement('div');
      div.className = 'log-line' + (entry.kind === 'error' ? ' error' : '');
      const time = document.createElement('span');
      time.className = 'log-time';
      time.textContent = entry.time || '';
      const msg = document.createElement('span');
      msg.textContent = (entry.aiId ? adapterName(entry.aiId) + ': ' : '') + entry.message;
      div.appendChild(time);
      div.appendChild(msg);
      list.appendChild(div);
    }
  }

  function renderAll() {
    renderPreflight();
    renderMonitor();
    renderResult();
    renderLog();
    const busy = state && (state.status === 'running' || state.status === 'checking');
    $('startBtn').disabled = !!busy;
    $('startBtn').textContent = state && state.status === 'checking' ? t('main.checking') : state && state.status === 'running' ? t('main.running') : t('main.startCheck');
    // "New topic": disabled until a debate has started; active while a
    // debate runs or after it finished (including after a stop).
    $('resetBtn').disabled = !state || (state.status === 'idle' && !state.startedAt);
    const allReady = state && state.participantIds && state.participantIds.length > 0 &&
      state.participantIds.every((id) => state.readiness[id] && state.readiness[id].ok);
    const showReady = !!(state && state.resetForNewTopic && state.status === 'ready' && allReady);
    $('newTopicStatus').hidden = !showReady;
    if (showReady) $('newTopicStatus').textContent = t('main.newTopicReady');
  }

  /* ---------- downloads ---------- */

  function downloadBlob(blob, filename) {
    const url = URL.createObjectURL(blob);
    chrome.downloads.download({ url, filename, saveAs: true }, () => {
      setTimeout(() => URL.revokeObjectURL(url), 10000);
    });
  }

  async function downloadDocx() {
    if (!state) return;
    if (!window.docxLib) {
      alert(t('main.docxLibMissing'));
      return;
    }
    const scenario = scenarioById(state.scenarioId) || { name: state.scenarioId, traceKind: 'critique' };
    const debate = Object.assign({}, state, {
      participantNames: Object.fromEntries(state.participantIds.map((id) => [id, adapterName(id)])),
      scenarioName: scenarioName(scenario)
    });
    try {
      const blob = await window.CouncilExport.buildDebateDocx(debate, {
        docxLib: window.docxLib, settings, scenario, reportLang: resolveDebateLang()
      });
      const stamp = new Date().toISOString().slice(0, 10);
      downloadBlob(blob, 'gozaresh-monazere-' + stamp + '.docx');
    } catch (e) {
      alert(t('main.docxFailed', { error: (e && e.message) || '' }));
    }
  }

  function downloadLog() {
    if (!state) return;
    const lines = [t('main.logTitle'), t('main.logQuestion', { question: state.question || '' }), ''];
    for (const entry of state.log || []) {
      lines.push('[' + (entry.time || '') + '] ' + (entry.aiId ? adapterName(entry.aiId) + ' — ' : '') + entry.message);
    }
    const blob = new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8' });
    downloadBlob(blob, 'gozaresh-khata-monazere.txt');
  }

  /* ---------- modals ---------- */

  function openModal(id) {
    $(id).hidden = false;
  }
  function closeModal(id) {
    $(id).hidden = true;
  }
  document.querySelectorAll('.modal').forEach((m) => {
    m.addEventListener('click', (e) => { if (e.target === m) m.hidden = true; });
  });
  document.querySelectorAll('[data-close]').forEach((b) => {
    b.addEventListener('click', () => closeModal(b.getAttribute('data-close')));
  });
  document.querySelectorAll('[data-open]').forEach((b) => {
    b.addEventListener('click', () => {
      closeModal('menuModal');
      openModal(b.getAttribute('data-open'));
    });
  });

  /* ---------- output instructions ---------- */

  /* Working copy of the output instructions: the stored setting wins per
   * language (even an empty string); a missing language uses the default. */
  function resolvedOutputInstructions() {
    const stored = settings.outputInstructions;
    const out = {};
    for (const l of ['fa', 'en']) {
      out[l] = (stored && typeof stored[l] === 'string') ? stored[l] : DEFAULT_OUTPUT_INSTRUCTIONS[l];
    }
    return out;
  }
  function stashOutputInstrEdit() {
    if (!outputInstrEdit) outputInstrEdit = resolvedOutputInstructions();
    outputInstrEdit[scEditLang] = $('scOutputInstructions').value;
  }
  function fillOutputInstrEdit() {
    if (!outputInstrEdit) outputInstrEdit = resolvedOutputInstructions();
    $('scOutputInstructions').value = outputInstrEdit[scEditLang] || '';
  }

  /* ---------- scenario editor ---------- */

  /* The editor shows one language at a time (scEditLang); the other
   * language's texts are kept in the record's `en` sub-object. */
  function fillScenarioForm(s) {
    if (!s) return;
    $('scName').value = scenarioField(s, 'name', scEditLang);
    $('scDesc').value = scenarioField(s, 'description', scEditLang);
    $('scRounds').value = s.defaultRespondRounds || 1;
    $('scAnonymous').checked = !!s.anonymous;
    $('scOutput').value = scenarioField(s, 'outputFormat', scEditLang);
    $('scOpening').value = scenarioTemplate(s, 'openingTemplate', scEditLang);
    $('scRespondFirst').value = scenarioRespond(s, 'first', scEditLang);
    $('scRespondRest').value = scenarioRespond(s, 'rest', scEditLang);
    $('scSynthesis').value = scenarioTemplate(s, 'synthesisTemplate', scEditLang);
  }

  function readScenarioForm(id) {
    const prev = scenarioById(id) || {};
    const rec = {
      id,
      defaultRespondRounds: Math.max(1, Math.min(3, parseInt($('scRounds').value, 10) || 1)),
      anonymous: $('scAnonymous').checked,
      traceKind: prev.traceKind || 'critique',
      builtin: !!prev.builtin
    };
    const fields = {
      name: $('scName').value.trim(),
      description: $('scDesc').value.trim(),
      outputFormat: $('scOutput').value.trim(),
      openingTemplate: $('scOpening').value,
      respondTemplates: { first: $('scRespondFirst').value, rest: $('scRespondRest').value },
      synthesisTemplate: $('scSynthesis').value
    };
    if (scEditLang === 'en') {
      rec.name = prev.name || '';
      rec.description = prev.description || '';
      rec.outputFormat = prev.outputFormat || '';
      rec.openingTemplate = prev.openingTemplate || '';
      rec.respondTemplates = prev.respondTemplates || { first: '', rest: '' };
      rec.synthesisTemplate = prev.synthesisTemplate || '';
      rec.en = Object.assign({}, prev.en, fields);
    } else {
      Object.assign(rec, fields);
      if (prev.en) rec.en = prev.en;
    }
    return rec;
  }

  function renderScenarioEditSelect() {
    const sel = $('scenarioEditSelect');
    const prev = sel.value;
    sel.innerHTML = '';
    for (const s of scenarios) {
      const opt = document.createElement('option');
      opt.value = s.id;
      opt.textContent = scenarioName(s) + (s.builtin ? '' : t('main.customSuffix'));
      sel.appendChild(opt);
    }
    if (scenarios.length) {
      sel.value = scenarios.some((s) => s.id === prev) ? prev : scenarios[0].id;
      fillScenarioForm(scenarioById(sel.value));
    }
  }

  /* ---------- adapter editor ---------- */

  function renderAdapterSelect() {
    const sel = $('adapterSelect');
    const prev = sel.value;
    sel.innerHTML = '';
    for (const a of adapters) {
      const opt = document.createElement('option');
      opt.value = a.id;
      opt.textContent = a.name;
      sel.appendChild(opt);
    }
    if (adapters.length) {
      sel.value = adapters.some((a) => a.id === prev) ? prev : adapters[0].id;
      renderAdapterFields(sel.value);
    }
  }

  function effectiveAdapter(id) {
    const base = adapters.find((a) => a.id === id);
    if (!base) return null;
    const o = overrides[id] || {};
    const merged = JSON.parse(JSON.stringify(base));
    for (const f of ADAPTER_FIELDS) {
      if (Array.isArray(o[f.key]) && o[f.key].length) merged[f.key] = o[f.key];
    }
    return merged;
  }

  function renderAdapterFields(id) {
    const box = $('adapterFields');
    box.innerHTML = '';
    const a = effectiveAdapter(id);
    if (!a) return;
    for (const f of ADAPTER_FIELDS) {
      const wrap = document.createElement('div');
      wrap.className = 'selector-field';
      const label = document.createElement('label');
      label.textContent = t('adapter.field.' + f.key);
      wrap.appendChild(label);
      if (adapterAdvanced) {
        const ta = document.createElement('textarea');
        ta.dataset.field = f.key;
        ta.value = (a[f.key] || []).join('\n');
        wrap.appendChild(ta);
      } else {
        const p = document.createElement('p');
        p.className = 'muted small';
        p.textContent = t('adapter.selectorsCount', { n: fmtN((a[f.key] || []).length) });
        wrap.appendChild(p);
      }
      box.appendChild(wrap);
    }
    $('adapterTestResult').hidden = true;
  }

  /* ---------- wiring ---------- */

  $('menuBtn').addEventListener('click', () => openModal('menuModal'));
  $('langFaBtn').addEventListener('click', async () => {
    closeModal('menuModal');
    await setUiLang('fa');
  });
  $('langEnBtn').addEventListener('click', async () => {
    closeModal('menuModal');
    await setUiLang('en');
  });
  $('scenarioSelect').addEventListener('change', () => {
    pendingScenario = $('scenarioSelect').value;
    updateScenarioDesc();
  });
  $('synthSelect').addEventListener('change', () => {
    pendingSynth = $('synthSelect').value;
  });
  $('aiDropdownBtn').addEventListener('click', (e) => {
    e.stopPropagation();
    setDropdownOpen($('aiDropdownList').hidden);
  });
  document.addEventListener('click', (e) => {
    const dd = $('aiDropdown');
    if (dd && !dd.contains(e.target)) setDropdownOpen(false);
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') setDropdownOpen(false);
  });

  $('startBtn').addEventListener('click', async () => {
    $('formError').hidden = true;
    const question = $('questionInput').value.trim();
    if (!question) {
      $('formError').textContent = t('main.noQuestion');
      $('formError').hidden = false;
      return;
    }
    if (selectedAIs.length < 2) {
      $('formError').textContent = t('main.minAIs');
      $('formError').hidden = false;
      return;
    }
    const roundsVal = parseInt($('roundsInput').value, 10);
    const res = await send({
      type: 'council:start',
      payload: {
        question,
        scenarioId: $('scenarioSelect').value,
        participantIds: selectedAIs.slice(),
        synthesizer: $('synthSelect').value,
        roundsOverride: roundsVal >= 1 && roundsVal <= 3 ? roundsVal : null,
        debateLang: resolveDebateLang(),
        screen: { w: window.screen.availWidth, h: window.screen.availHeight }
      }
    });
    if (!res || !res.ok) {
      $('formError').textContent = errMsgRes(res, 'main.startFailed');
      $('formError').hidden = false;
      return;
    }
    state = res.state;
    // The sent values are now the stored ones; the pending picks are
    // no longer needed.
    pendingSynth = null;
    pendingScenario = null;
    pendingAIs = null;
    renderAll();
  });

  $('beginBtn').addEventListener('click', async () => {
    // After a reset the question lives only in the input box until the
    // user starts; the background takes it from here when state has none.
    // The current synthesiser/scenario picks go along: they may have
    // changed after the readiness check, and the start-time values are
    // stale by now.
    const res = await send({ type: 'council:begin', readyOnly: false, question: $('questionInput').value, synthesizer: $('synthSelect').value, scenarioId: $('scenarioSelect').value, participantIds: (pendingAIs || selectedAIs).slice() });
    if (res && !res.ok) alert(errMsgRes(res, 'main.beginFailed'));
  });
  $('beginReadyBtn').addEventListener('click', async () => {
    const res = await send({ type: 'council:begin', readyOnly: true, question: $('questionInput').value, synthesizer: $('synthSelect').value, scenarioId: $('scenarioSelect').value, participantIds: (pendingAIs || selectedAIs).slice() });
    if (res && !res.ok) alert(errMsgRes(res, 'main.beginFailed'));
  });
  // "New topic": the background refuses to clear a finished debate until
  // confirmed (err.resetNeedsConfirm) — then this confirm box is shown.
  async function doReset(confirmed) {
    $('resetConfirm').hidden = true;
    const res = await send({ type: 'council:reset', confirmed: !!confirmed });
    if (res && res.ok) {
      state = res.state;
      pendingSynth = null;
      pendingScenario = null;
      pendingAIs = null;
      $('questionInput').value = '';
      renderAll();
    } else if (res && res.error === 'err.resetNeedsConfirm') {
      $('resetConfirmText').textContent = t('main.resetConfirm');
      $('resetConfirmYes').textContent = t('main.resetConfirmYes');
      $('resetConfirmNo').textContent = t('main.resetConfirmNo');
      $('resetConfirm').hidden = false;
    } else if (res) {
      alert(errMsgRes(res, 'main.resetFailed'));
    }
  }
  $('resetBtn').addEventListener('click', () => doReset(false));
  $('resetConfirmYes').addEventListener('click', () => doReset(true));
  $('resetConfirmNo').addEventListener('click', () => { $('resetConfirm').hidden = true; });
  $('recheckBtn').addEventListener('click', async () => {
    const res = await send({ type: 'council:recheck' });
    if (res && res.ok) { state.readiness = res.readiness; renderAll(); }
    else if (res) alert(errMsgRes(res, 'main.recheckFailed'));
  });
  $('stopBtn').addEventListener('click', () => send({ type: 'council:stop' }));
  $('downloadDocxBtn').addEventListener('click', downloadDocx);
  $('printBtn').addEventListener('click', () => {
    chrome.tabs.create({ url: chrome.runtime.getURL('print.html') });
  });
  $('downloadLogBtn').addEventListener('click', downloadLog);
  $('logDownloadBtn').addEventListener('click', downloadLog);
  $('closeWindowsBtn').addEventListener('click', () => send({ type: 'council:closeWindows' }));

  /* Pop out into the floating window (menu item and the corner button
   * in the header do the same thing). Only one panel window may stay
   * open: once the floating window is open, this side panel closes
   * itself — window.close() closes the side panel. If closing fails,
   * the floating window is still open and the panel can be closed by
   * hand; the panel never opens a second floating window. */
  async function requestPopout() {
    closeModal('menuModal');
    const res = await send({ type: 'council:popout' });
    if (!res || !res.ok) { alert(errMsgRes(res, 'main.popoutFailed')); return; }
    try { window.close(); } catch (e) { /* panel stays; user can close it */ }
  }
  $('popoutBtn').addEventListener('click', requestPopout);
  $('popoutCornerBtn').addEventListener('click', requestPopout);
  $('retrySynthBtn').addEventListener('click', async () => {
    const res = await send({ type: 'council:retrySynthesis' });
    if (res && !res.ok) alert(errMsgRes(res, 'main.retryFailed'));
  });

  // Scenario editor wiring.
  $('scenarioEditSelect').addEventListener('change', () => {
    fillScenarioForm(scenarioById($('scenarioEditSelect').value));
  });
  $('scenarioLangBtn').addEventListener('click', () => {
    // Keep the edits made in the current language before switching.
    const id = $('scenarioEditSelect').value;
    const rec = readScenarioForm(id);
    const idx = scenarios.findIndex((x) => x.id === id);
    if (idx >= 0) scenarios[idx] = rec;
    stashOutputInstrEdit();
    scEditLang = scEditLang === 'fa' ? 'en' : 'fa';
    $('scenarioLangBtn').textContent = scEditLang === 'fa' ? 'فارسی' : 'English';
    fillScenarioForm(scenarios[idx]);
    fillOutputInstrEdit();
  });
  $('scenarioNewBtn').addEventListener('click', () => {
    const id = 'custom-' + Date.now().toString(36);
    const blankFa = getBlankTemplates('fa');
    const blankEn = getBlankTemplates('en');
    const blank = {
      id, name: 'سناریوی شخصی', description: '', defaultRespondRounds: 1,
      anonymous: false, outputFormat: '',
      openingTemplate: blankFa.openingTemplate,
      respondTemplates: blankFa.respondTemplates,
      synthesisTemplate: blankFa.synthesisTemplate,
      en: {
        name: 'Custom scenario', description: '', outputFormat: '',
        openingTemplate: blankEn.openingTemplate,
        respondTemplates: blankEn.respondTemplates,
        synthesisTemplate: blankEn.synthesisTemplate
      },
      traceKind: 'critique', builtin: false
    };
    scenarios.push(blank);
    renderScenarioEditSelect();
    $('scenarioEditSelect').value = id;
    fillScenarioForm(blank);
  });
  $('scenarioDupBtn').addEventListener('click', () => {
    const src = scenarioById($('scenarioEditSelect').value);
    if (!src) return;
    const copy = JSON.parse(JSON.stringify(src));
    copy.id = 'custom-' + Date.now().toString(36);
    copy.name = scenarioField(src, 'name', 'fa') + ' (کپی)';
    copy.en = Object.assign({}, src.en, { name: scenarioField(src, 'name', 'en') + ' (copy)' });
    copy.builtin = false;
    scenarios.push(copy);
    renderScenarioEditSelect();
    $('scenarioEditSelect').value = copy.id;
    fillScenarioForm(copy);
  });
  $('scenarioDeleteBtn').addEventListener('click', () => {
    const id = $('scenarioEditSelect').value;
    const s = scenarioById(id);
    if (!s) return;
    if (s.builtin) {
      $('scenarioMsg').textContent = t('scenario.deleteBuiltin');
      $('scenarioMsg').hidden = false;
      return;
    }
    scenarios = scenarios.filter((x) => x.id !== id);
    renderScenarioEditSelect();
    renderScenarioSelect();
  });
  $('scenarioSaveBtn').addEventListener('click', async () => {
    const id = $('scenarioEditSelect').value;
    const rec = readScenarioForm(id);
    const idx = scenarios.findIndex((x) => x.id === id);
    if (idx >= 0) scenarios[idx] = rec;
    const res = await send({ type: 'council:saveScenarios', scenarios });
    $('scenarioMsg').textContent = res && res.ok ? t('scenario.saved') : t('scenario.errorPrefix', { error: errMsgRes(res) });
    $('scenarioMsg').hidden = false;
    if (res && res.ok) renderScenarioSelect();
    // The output instructions live in settings, not in the scenario record.
    stashOutputInstrEdit();
    const res2 = await send({ type: 'council:saveSettings', settings: { outputInstructions: outputInstrEdit } });
    if (res2 && res2.ok) settings = res2.settings;
  });
  $('scenarioResetBtn').addEventListener('click', async () => {
    const res = await send({ type: 'council:resetScenarios' });
    if (res && res.ok) {
      scenarios = res.scenarios;
      renderScenarioEditSelect();
      renderScenarioSelect();
      $('scenarioMsg').textContent = t('scenario.resetDone');
      $('scenarioMsg').hidden = false;
    }
  });
  $('scenarioExportBtn').addEventListener('click', () => {
    const blob = new Blob([JSON.stringify(scenarios, null, 2)], { type: 'application/json;charset=utf-8' });
    downloadBlob(blob, 'scenarios.json');
  });
  $('outputInstrResetBtn').addEventListener('click', async () => {
    outputInstrEdit = JSON.parse(JSON.stringify(DEFAULT_OUTPUT_INSTRUCTIONS));
    fillOutputInstrEdit();
    const res = await send({ type: 'council:saveSettings', settings: { outputInstructions: outputInstrEdit } });
    if (res && res.ok) settings = res.settings;
    $('scenarioMsg').textContent = t('scenario.resetDone');
    $('scenarioMsg').hidden = false;
  });
  $('scenarioImportBtn').addEventListener('click', () => $('scenarioImportFile').click());
  $('scenarioImportFile').addEventListener('change', async (e) => {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    try {
      const list = JSON.parse(await file.text());
      if (!Array.isArray(list)) throw new Error(t('scenario.invalidFile'));
      const res = await send({ type: 'council:saveScenarios', scenarios: list });
      if (res && res.ok) {
        scenarios = list;
        renderScenarioEditSelect();
        renderScenarioSelect();
        $('scenarioMsg').textContent = t('scenario.imported');
      } else {
        $('scenarioMsg').textContent = t('scenario.errorPrefix', { error: errMsgRes(res) });
      }
    } catch (err) {
      $('scenarioMsg').textContent = t('scenario.readError', { error: (err && err.message) || '' });
    }
    $('scenarioMsg').hidden = false;
    e.target.value = '';
  });

  // Adapter editor wiring.
  $('adapterSelect').addEventListener('change', () => renderAdapterFields($('adapterSelect').value));
  $('adapterModeBtn').addEventListener('click', () => {
    adapterAdvanced = !adapterAdvanced;
    $('adapterModeBtn').textContent = t(adapterAdvanced ? 'adapter.simple' : 'adapter.advanced');
    renderAdapterFields($('adapterSelect').value);
  });
  $('adapterTestBtn').addEventListener('click', async () => {
    const aiId = $('adapterSelect').value;
    const res = await send({ type: 'council:testSelectors', aiId });
    const box = $('adapterTestResult');
    box.hidden = false;
    if (!res || !res.ok) {
      box.innerHTML = '';
      const p = document.createElement('p');
      p.className = 'bad-line';
      p.textContent = t('adapter.testFailed', { error: errMsgRes(res) });
      box.appendChild(p);
      return;
    }
    box.innerHTML = '';
    for (const f of ADAPTER_FIELDS) {
      const r = (res.fields && res.fields[f.key]) || {};
      const p = document.createElement('p');
      p.className = r.matched ? 'ok-line' : 'bad-line';
      p.textContent = t('adapter.field.' + f.key) + ': ' + (r.matched
        ? t('adapter.found', { selector: r.matched, count: fmtN(r.count) })
        : t('adapter.notFound'));
      box.appendChild(p);
    }
    const fb = res.fields && res.fields.inputFallback;
    if (fb) {
      const p = document.createElement('p');
      p.className = fb.matched ? 'ok-line' : 'bad-line';
      p.textContent = t('adapter.fallbackLabel', { result: fb.matched ? t('adapter.foundShort') : t('adapter.notFound') });
      box.appendChild(p);
    }
  });
  $('adapterResetBtn').addEventListener('click', async () => {
    await send({ type: 'council:resetAdapterOverrides' });
    overrides = {};
    renderAdapterFields($('adapterSelect').value);
    $('adapterMsg').textContent = t('adapter.resetDone');
    $('adapterMsg').hidden = false;
  });
  $('adapterSaveBtn').addEventListener('click', async () => {
    if (!adapterAdvanced) {
      $('adapterMsg').textContent = t('adapter.nothingToSave');
      $('adapterMsg').hidden = false;
      return;
    }
    const aiId = $('adapterSelect').value;
    const rec = {};
    document.querySelectorAll('#adapterFields textarea').forEach((ta) => {
      rec[ta.dataset.field] = ta.value.split('\n').map((s) => s.trim()).filter(Boolean);
    });
    overrides[aiId] = rec;
    const res = await send({ type: 'council:saveAdapterOverrides', overrides });
    $('adapterMsg').textContent = res && res.ok ? t('adapter.saved') : t('scenario.errorPrefix', { error: errMsgRes(res) });
    $('adapterMsg').hidden = false;
  });

  // Output settings wiring.
  $('outputSaveBtn').addEventListener('click', async () => {
    const next = {
      font: $('outFont').value.trim() || 'B Nazanin',
      defaultSynthesizer: $('outDefaultSynth').value,
      chunkChars: Math.max(1000, Math.min(8000, parseInt($('outChunk').value, 10) || 3000)),
      reportLang: $('outReportLang').value
    };
    const res = await send({ type: 'council:saveSettings', settings: next });
    if (res && res.ok) {
      settings = res.settings;
      $('outputMsg').textContent = t('output.saved');
      $('outputMsg').hidden = false;
    }
  });

  /* ---------- init ---------- */

  function fillOutputForm() {
    $('outFont').value = settings.font || 'B Nazanin';
    $('outChunk').value = settings.chunkChars || 3000;
    const sel = $('outDefaultSynth');
    sel.innerHTML = '';
    for (const a of adapters) {
      const opt = document.createElement('option');
      opt.value = a.id;
      opt.textContent = a.name;
      sel.appendChild(opt);
    }
    sel.value = settings.defaultSynthesizer || 'chatgpt';
    const rl = $('outReportLang');
    rl.innerHTML = '';
    for (const [value, key] of [['ui', 'output.debateLangUi'], ['fa', 'output.debateLangFa'], ['en', 'output.debateLangEn']]) {
      const opt = document.createElement('option');
      opt.value = value;
      opt.textContent = t(key);
      rl.appendChild(opt);
    }
    rl.value = settings.reportLang || 'ui';
  }

  async function init() {
    // Single panel window: in the floating window, mark the body so
    // the pop-out controls hide; in the side panel, close any floating
    // window left open so this panel is the only one.
    if (IS_FLOATING) {
      document.body.classList.add('floating-mode');
    } else {
      send({ type: 'council:closeFloating' }).catch(() => {});
    }

    try {
      port = chrome.runtime.connect({ name: 'council-panel' });
    } catch (e) { /* ignore */ }

    const res = await send({ type: 'council:getState' });
    if (res && res.ok) {
      state = res.state || null;
      settings = Object.assign(settings, res.settings || {});
      scenarios = (res.scenarios && res.scenarios.length) ? res.scenarios : (typeof cloneScenarios === 'function' ? cloneScenarios() : []);
    } else {
      scenarios = (typeof cloneScenarios === 'function') ? cloneScenarios() : [];
    }
    const ad = await send({ type: 'council:getAdapters' });
    if (ad && ad.ok) {
      adapters = ad.adapters || [];
      overrides = ad.overrides || {};
    } else if (typeof AI_ADAPTERS !== 'undefined') {
      adapters = AI_ADAPTERS;
    }

    uiLang = settings.uiLang === 'en' ? 'en' : 'fa';
    scEditLang = uiLang;
    outputInstrEdit = resolvedOutputInstructions();
    fillOutputInstrEdit();
    if (state) {
      if (state.question) $('questionInput').value = state.question;
      if (state.participantIds && state.participantIds.length) selectedAIs = state.participantIds.slice();
    }
    applyLang();
  }

  chrome.runtime.onMessage.addListener((msg) => {
    if (msg && msg.type === 'council:state' && msg.state) {
      state = msg.state;
      renderAll();
    }
  });

  init();
})();
