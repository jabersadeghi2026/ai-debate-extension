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
  let viewingHistory = false; // the panel shows a past debate read-only
  // Inline answer edit in progress (v1.1.0): { aiId, phaseIndex, draft }.
  let editingAnswer = null;
  let liveState = null; // the live debate state, kept while viewing history
  let healthResults = {}; // aiId -> last health-check result
  let healthRunning = false;
  let lastStateAt = 0; // when the last live state broadcast arrived
  let confirmAction = 'reset'; // what the reset-confirm box confirms: 'reset' or 'rerun'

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
        updateEstimate();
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
      // Inline answer editor (v1.1.0): survives re-renders via the
      // editingAnswer draft, so a state broadcast never eats the edit.
      const editing = editingAnswer && editingAnswer.aiId === aiId &&
        editingAnswer.phaseIndex === state.currentPhase;
      if (editing) {
        const ta = document.createElement('textarea');
        ta.rows = 6;
        ta.value = editingAnswer.draft;
        ta.addEventListener('input', () => { editingAnswer.draft = ta.value; });
        snippet.appendChild(ta);
        const editBtns = document.createElement('div');
        editBtns.className = 'mini-btns';
        const saveBtn = document.createElement('button');
        saveBtn.type = 'button';
        saveBtn.textContent = t('main.saveEdit');
        saveBtn.addEventListener('click', async () => {
          const res = await send({ type: 'council:editAnswer', phaseIndex: state.currentPhase, aiId, text: editingAnswer.draft });
          if (res && res.ok) editingAnswer = null;
        });
        editBtns.appendChild(saveBtn);
        const cancelBtn = document.createElement('button');
        cancelBtn.type = 'button';
        cancelBtn.textContent = t('main.cancelEdit');
        cancelBtn.addEventListener('click', () => { editingAnswer = null; renderAll(); });
        editBtns.appendChild(cancelBtn);
        snippet.appendChild(editBtns);
      } else if (a && a.text) snippet.textContent = a.text.slice(0, 220);
      else if (chars) snippet.textContent = t('main.typingChars', { chars: fmtN(chars) });
      else if (a && a.error) snippet.textContent = t('main.errorPrefix', { error: I18N.errText(a, uiLang) });
      else snippet.textContent = t('main.noSnippet');
      card.appendChild(snippet);
      // Per-answer stats (v1.1.0): duration + character count.
      if (a && a.text) {
        const stats = document.createElement('div');
        stats.className = 'muted small';
        stats.textContent = t('report.answerStats', {
          secs: fmtN(Math.round((a.durationMs || 0) / 1000)),
          chars: fmtN(a.chars || a.text.length)
        });
        card.appendChild(stats);
      }
      // Excluded-from-synthesis badge (v1.1.0).
      const excluded = state.excludedFromSynthesis && state.excludedFromSynthesis[aiId];
      if (excluded) {
        const badgeEl = document.createElement('div');
        badgeEl.className = 'muted small';
        badgeEl.textContent = t('main.excludedNote');
        card.appendChild(badgeEl);
      }
      const btns = document.createElement('div');
      btns.className = 'mini-btns';
      const mkBtn = (labelKey, fn) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.textContent = t(labelKey);
        b.addEventListener('click', fn);
        btns.appendChild(b);
      };
      if (running) {
        mkBtn('main.retry', () => send({ type: 'council:retry', aiId }));
        mkBtn('main.skip', () => send({ type: 'council:skip', aiId }));
        mkBtn('main.forceDone', () => send({ type: 'council:forceDone', aiId }));
      }
      if (!viewingHistory) {
        // Edit the displayed (current-phase) answer by hand, and
        // exclude/include the model in the synthesis transcript.
        if (a && a.text && !editing) {
          mkBtn('main.editAnswer', () => {
            editingAnswer = { aiId, phaseIndex: state.currentPhase, draft: a.text };
            renderAll();
          });
        }
        mkBtn(excluded ? 'main.includeInSynthesis' : 'main.excludeFromSynthesis',
          () => send({ type: 'council:excludeFromSynthesis', aiId, excluded: !excluded }));
      }
      if (btns.childNodes.length) card.appendChild(btns);
      list.appendChild(card);
    }
    $('stopBtn').style.display = running ? '' : 'none';
    // Manual pause: one button toggles pause/resume while running.
    const pauseBtn = $('pauseBtn');
    pauseBtn.style.display = running ? '' : 'none';
    if (running) {
      pauseBtn.textContent = state.paused ? t('main.resumeDebate') : t('main.pause');
    }
    $('pausedNote').hidden = !(running && state.paused);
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
    // A past debate is read-only: no synthesis retry.
    if (viewingHistory) $('retrySynthBtn').hidden = true;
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
    // History view: the result section shows the past debate; the live
    // controls stay disabled until the user goes back. Print needs the
    // live lastDebate, so it is hidden while viewing history.
    $('historyBanner').hidden = !viewingHistory;
    $('startBtn').disabled = !!busy || viewingHistory;
    $('startBtn').textContent = state && state.status === 'checking' ? t('main.checking') : state && state.status === 'running' ? t('main.running') : t('main.startCheck');
    // "New topic": disabled until a debate has started; active while a
    // debate runs or after it finished (including after a stop).
    $('resetBtn').disabled = viewingHistory || !state || (state.status === 'idle' && !state.startedAt);
    $('printBtn').style.display = viewingHistory ? 'none' : '';
    const allReady = state && state.participantIds && state.participantIds.length > 0 &&
      state.participantIds.every((id) => state.readiness[id] && state.readiness[id].ok);
    const showReady = !!(state && state.resetForNewTopic && state.status === 'ready' && allReady);
    $('newTopicStatus').hidden = !showReady;
    if (showReady) $('newTopicStatus').textContent = t('main.newTopicReady');
    // Resume: a debate that stopped mid-run (worker restart, Chrome
    // closed) offers to continue — but only once its live broadcasts
    // have gone quiet, so a debate that is actually running never
    // offers it.
    const resumable = !viewingHistory && state && (state.status === 'running' || state.status === 'error') &&
      state.startedAt && state.phases && state.phases.length > 0;
    const quiet = Date.now() - lastStateAt > 60000;
    $('resumeBanner').hidden = !(resumable && quiet);
    if (resumable && quiet) {
      $('resumeBannerText').textContent = t('main.resumeBanner', { question: state.question || '' });
    }
    updateEstimate();
  }

  /* Pre-start usage estimate (v1.0.0): shown on the setup form while the
   * debate has not started yet. Uses the same prompt builders as the
   * background, with the current form values. */
  function updateEstimate() {
    const box = $('estimateBox');
    if (!box) return;
    const busy = state && (state.status === 'running' || state.status === 'checking' || state.status === 'done');
    const question = $('questionInput').value.trim();
    const scenario = scenarioById($('scenarioSelect').value);
    if (busy || viewingHistory || !question || selectedAIs.length < 2 || !scenario ||
        typeof estimateDebate !== 'function' || typeof outputInstructionFor !== 'function') {
      box.hidden = true;
      return;
    }
    const roundsVal = parseInt($('roundsInput').value, 10);
    const lang = resolveDebateLang();
    const est = estimateDebate({
      scenario,
      question,
      participantIds: selectedAIs.slice(),
      respondRounds: roundsVal >= 0 && roundsVal <= 3 ? roundsVal : scenario.defaultRespondRounds,
      synthesizer: $('synthSelect').value,
      lang,
      outputInstruction: outputInstructionFor(lang, settings.outputInstructions),
      lengthInstruction: (typeof lengthInstructionFor === 'function')
        ? lengthInstructionFor(lang, settings.answerLength || 'medium') : '',
      chunkChars: settings.chunkChars || 3000
    });
    box.textContent = t('main.estimate', { chars: fmtN(est.chars), messages: fmtN(est.messages) });
    box.hidden = false;
  }

  /* ---------- downloads ---------- */

  function downloadBlob(blob, filename) {
    const url = URL.createObjectURL(blob);
    chrome.downloads.download({ url, filename, saveAs: true }, () => {
      setTimeout(() => URL.revokeObjectURL(url), 10000);
    });
  }

  /* A debate ready for export (Word / transcript / JSON): participant
   * names and the scenario name filled in. `debate` defaults to the
   * live state, which is the viewed history entry while viewing one. */
  function debateForExport(debate) {
    const d = debate || state;
    if (!d) return null;
    const scenario = scenarioById(d.scenarioId) || { name: d.scenarioId, traceKind: 'critique' };
    return {
      debate: Object.assign({}, d, {
        participantNames: Object.fromEntries((d.participantIds || []).map((id) => [id, adapterName(id)])),
        scenarioName: scenarioName(scenario)
      }),
      scenario
    };
  }

  async function downloadDocx(debate) {
    const exp = debateForExport(debate);
    if (!exp) return;
    if (!window.docxLib) {
      alert(t('main.docxLibMissing'));
      return;
    }
    try {
      const blob = await window.CouncilExport.buildDebateDocx(exp.debate, {
        docxLib: window.docxLib, settings, scenario: exp.scenario, reportLang: resolveDebateLang()
      });
      const stamp = new Date().toISOString().slice(0, 10);
      downloadBlob(blob, 'gozaresh-monazere-' + stamp + '.docx');
    } catch (e) {
      alert(t('main.docxFailed', { error: (e && e.message) || '' }));
    }
  }

  async function copyTranscript() {
    const exp = debateForExport();
    if (!exp || !window.CouncilExport) return;
    const text = window.CouncilExport.buildTranscriptText(exp.debate, {
      scenario: exp.scenario, reportLang: resolveDebateLang()
    });
    const done = () => { $('synthMeta').textContent = t('main.copied'); };
    try {
      await navigator.clipboard.writeText(text);
      done();
    } catch (e) {
      // Fallback for contexts where the clipboard API is unavailable.
      const ta = document.createElement('textarea');
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      try { document.execCommand('copy'); done(); } catch (e2) { alert(t('main.copyFailed')); }
      ta.remove();
    }
  }

  function downloadJson() {
    const exp = debateForExport();
    if (!exp || !window.CouncilExport) return;
    const trimmed = window.CouncilExport.trimDebateForDownload(exp.debate);
    const blob = new Blob([JSON.stringify(trimmed, null, 2)], { type: 'application/json' });
    const stamp = new Date().toISOString().slice(0, 10);
    downloadBlob(blob, 'monazere-' + stamp + '.json');
  }

  function downloadLog(debate) {
    const d = debate || state;
    if (!d) return;
    const lines = [t('main.logTitle'), t('main.logQuestion', { question: d.question || '' }), ''];
    for (const entry of d.log || []) {
      lines.push('[' + (entry.time || '') + '] ' + (entry.aiId ? adapterName(entry.aiId) + ' — ' : '') + entry.message);
    }
    const blob = new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8' });
    downloadBlob(blob, 'gozaresh-khata-monazere.txt');
  }

  function downloadMarkdown() {
    const exp = debateForExport();
    if (!exp || !window.CouncilExport || !window.CouncilExport.buildMarkdown) return;
    const md = window.CouncilExport.buildMarkdown(exp.debate, {
      scenario: exp.scenario, reportLang: resolveDebateLang()
    });
    const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
    const stamp = new Date().toISOString().slice(0, 10);
    downloadBlob(blob, 'monazere-' + stamp + '.md');
  }

  /* Standalone HTML report (v1.1.0): one self-contained file for
   * sharing with colleagues who do not have Word. */
  function downloadHtml(debate) {
    const exp = debateForExport(debate);
    if (!exp || !window.CouncilExport || !window.CouncilExport.buildHtmlReport) return;
    const html = window.CouncilExport.buildHtmlReport(exp.debate, {
      scenario: exp.scenario, reportLang: resolveDebateLang()
    });
    const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    const stamp = new Date().toISOString().slice(0, 10);
    downloadBlob(blob, 'monazere-' + stamp + '.html');
  }

  /* ---------- quick presets (v1.0.0) ---------- */

  async function refreshPresetsList() {
    const list = $('presetsList');
    if (!list) return;
    const res = await send({ type: 'council:getPresets' });
    list.innerHTML = '';
    const presets = (res && res.ok && res.presets) || [];
    const builtins = new Set((res && res.builtins) || []);
    for (const p of presets) {
      const row = document.createElement('div');
      row.className = 'preset-row';
      const info = document.createElement('div');
      const name = document.createElement('b');
      name.textContent = (uiLang === 'en' && p.nameEn) ? p.nameEn : p.name;
      info.appendChild(name);
      const meta = document.createElement('div');
      meta.className = 'muted small';
      const sc = scenarioById(p.scenarioId);
      meta.textContent = (sc ? scenarioName(sc) : p.scenarioId) + ' — ' +
        p.participantIds.map(adapterName).join(', ') + ' — ' +
        (builtins.has(p.id) ? t('preset.builtin') : t('preset.custom'));
      info.appendChild(meta);
      row.appendChild(info);
      const btns = document.createElement('div');
      btns.className = 'btn-row';
      const apply = document.createElement('button');
      apply.type = 'button';
      apply.className = 'secondary-btn';
      apply.textContent = t('preset.apply');
      apply.addEventListener('click', () => applyPreset(p));
      btns.appendChild(apply);
      if (!builtins.has(p.id)) {
        const del = document.createElement('button');
        del.type = 'button';
        del.className = 'danger-btn';
        del.textContent = t('preset.delete');
        del.addEventListener('click', async () => {
          const r = await send({ type: 'council:deletePreset', id: p.id });
          if (r && r.ok) {
            $('presetMsg').textContent = t('preset.deleted');
            $('presetMsg').hidden = false;
            refreshPresetsList();
          }
        });
        btns.appendChild(del);
      }
      row.appendChild(btns);
      list.appendChild(row);
    }
  }

  function applyPreset(p) {
    if (!p) return;
    $('scenarioSelect').value = p.scenarioId;
    pendingScenario = p.scenarioId;
    updateScenarioDesc();
    selectedAIs = p.participantIds.slice();
    pendingAIs = selectedAIs.slice();
    renderAIPicker();
    $('synthSelect').value = p.synthesizer;
    pendingSynth = p.synthesizer;
    $('roundsInput').value = (p.roundsOverride === null || p.roundsOverride === undefined) ? '' : String(p.roundsOverride);
    closeModal('presetsModal');
    updateEstimate();
  }

  /* "Re-run with other models" (v1.0.0): the background keeps the
   * question and the form picks; the panel only refreshes the form. */
  async function doRerun(confirmed) {
    $('resetConfirm').hidden = true;
    const res = await send({ type: 'council:rerun', confirmed: !!confirmed });
    if (res && res.ok) {
      state = res.state;
      pendingSynth = null;
      pendingScenario = null;
      pendingAIs = null;
      $('questionInput').value = state.question || '';
      selectedAIs = (state.participantIds || []).slice();
      renderAIPicker();
      renderScenarioSelect();
      renderSynthSelect();
      updateScenarioDesc();
      updateEstimate();
      renderAll();
    } else if (res && res.error === 'err.resetNeedsConfirm') {
      confirmAction = 'rerun';
      $('resetConfirmText').textContent = t('main.resetConfirm');
      $('resetConfirmYes').textContent = t('main.resetConfirmYes');
      $('resetConfirmNo').textContent = t('main.resetConfirmNo');
      $('resetConfirm').hidden = false;
    } else if (res) {
      alert(errMsgRes(res, 'main.rerunFailed'));
    }
  }

  /* ---------- backup and restore (v1.0.0) ---------- */

  async function exportBackup() {
    const res = await send({ type: 'council:exportBackup' });
    if (!res || !res.ok || !res.backup) return;
    const blob = new Blob([JSON.stringify(res.backup, null, 2)], { type: 'application/json' });
    const stamp = new Date().toISOString().slice(0, 10);
    downloadBlob(blob, 'ai-council-backup-' + stamp + '.json');
    $('backupMsg').textContent = t('backup.exported');
    $('backupMsg').hidden = false;
  }

  async function importBackupFile(file) {
    if (!file) return;
    let parsed = null;
    try {
      parsed = JSON.parse(await file.text());
    } catch (e) {
      $('backupMsg').textContent = t('backup.invalid');
      $('backupMsg').hidden = false;
      return;
    }
    const res = await send({ type: 'council:importBackup', backup: parsed });
    if (res && res.ok) {
      settings = Object.assign(settings, res.settings || {});
      const st = await send({ type: 'council:getState' });
      if (st && st.ok) {
        state = st.state || state;
        scenarios = (st.scenarios && st.scenarios.length) ? st.scenarios : scenarios;
      }
      const ad = await send({ type: 'council:getAdapters' });
      if (ad && ad.ok) { adapters = ad.adapters || adapters; overrides = ad.overrides || {}; }
      fillOutputForm();
      renderScenarioSelect();
      renderSynthSelect();
      renderAIPicker();
      updateScenarioDesc();
      renderAll();
      $('backupMsg').textContent = t('backup.imported');
      $('backupMsg').hidden = false;
    } else {
      $('backupMsg').textContent = errMsgRes(res, 'backup.failed');
      $('backupMsg').hidden = false;
    }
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

  /* ---------- debate history ---------- */

  function fmtDateTime(ts) {
    if (!ts) return '';
    try {
      return new Date(ts).toLocaleString(uiLang === 'fa' ? 'fa-IR' : 'en-US');
    } catch (e) { return String(ts); }
  }

  function viewHistoryEntry(entry) {
    if (!viewingHistory) liveState = state;
    viewingHistory = true;
    state = entry.debate;
    closeModal('historyModal');
    $('historyBannerText').textContent = t('history.viewing', { question: (entry.debate && entry.debate.question) || '' });
    renderAll();
  }

  /* Re-ask a past question (v1.1.0): load the history entry's question
   * and setup into the form, ready to start again. */
  function reaskFromHistory(d) {
    if (!d) return;
    closeModal('historyModal');
    if (d.question) $('questionInput').value = d.question;
    if (d.scenarioId) {
      $('scenarioSelect').value = d.scenarioId;
      pendingScenario = d.scenarioId;
      updateScenarioDesc();
    }
    if (Array.isArray(d.participantIds) && d.participantIds.length) {
      selectedAIs = d.participantIds.slice();
      pendingAIs = selectedAIs.slice();
      renderAIPicker();
    }
    if (d.synthesizer) {
      $('synthSelect').value = d.synthesizer;
      pendingSynth = d.synthesizer;
    }
    $('roundsInput').value = (d.roundsOverride === null || d.roundsOverride === undefined) ? '' : String(d.roundsOverride);
    window.scrollTo(0, 0);
    updateEstimate();
  }

  async function backToLive() {
    viewingHistory = false;
    const res = await send({ type: 'council:getState' });
    state = (res && res.ok && res.state) || liveState;
    liveState = null;
    renderAll();
  }

  async function refreshHistoryList() {
    const list = $('historyList');
    list.innerHTML = '';
    const res = await send({ type: 'council:getHistory' });
    const history = (res && res.ok && res.history) || [];
    if (!history.length) {
      const p = document.createElement('p');
      p.className = 'muted';
      p.textContent = t('history.empty');
      list.appendChild(p);
      return;
    }
    for (const entry of history) {
      const d = entry.debate || {};
      const card = document.createElement('div');
      card.className = 'history-card';
      const title = document.createElement('p');
      title.className = 'history-q';
      title.textContent = d.question || t('main.noSnippet');
      card.appendChild(title);
      const meta = document.createElement('p');
      meta.className = 'muted small';
      meta.textContent = fmtDateTime(d.startedAt || entry.savedAt) + ' — ' +
        (d.participantIds || []).map(adapterName).join('، ') + ' — ' +
        t(d.status === 'done' ? 'history.statusDone' : 'history.statusError');
      card.appendChild(meta);
      const btns = document.createElement('div');
      btns.className = 'mini-btns';
      const mk = (labelKey, fn) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.textContent = t(labelKey);
        b.addEventListener('click', fn);
        btns.appendChild(b);
      };
      mk('history.view', () => viewHistoryEntry(entry));
      mk('history.downloadWord', () => downloadDocx(entry.debate));
      mk('history.downloadHtml', () => downloadHtml(entry.debate));
      mk('history.reask', () => reaskFromHistory(entry.debate));
      mk('history.delete', async () => {
        const r = await send({ type: 'council:deleteHistory', id: entry.id });
        if (r && r.ok) refreshHistoryList();
      });
      card.appendChild(btns);
      list.appendChild(card);
    }
  }

  /* ---------- model health check ---------- */

  function renderHealthList(results) {
    const list = $('healthList');
    list.innerHTML = '';
    for (const a of adapters) {
      const r = results[a.id];
      const row = document.createElement('div');
      row.className = 'health-row';
      const name = document.createElement('span');
      name.textContent = a.name;
      row.appendChild(name);
      const status = document.createElement('span');
      status.className = 'muted small';
      if (!r) status.textContent = t('health.notTested');
      else if (r.ok) status.textContent = t('health.ok');
      else status.textContent = t('health.failed', { error: errMsgRes({ error: r.error, errorParams: r.errorParams }, 'health.failedGeneric') });
      row.appendChild(status);
      if (r && !r.ok) {
        const fix = document.createElement('button');
        fix.type = 'button';
        fix.className = 'secondary-btn';
        fix.textContent = t('adapter.autoFix');
        fix.addEventListener('click', async () => {
          const res = await runAutoFix(a.id, $('healthResult'));
          if (res && res.ok && res.verified) {
            healthResults[a.id] = { ok: true };
            renderHealthList(healthResults);
          }
        });
        row.appendChild(fix);
      }
      list.appendChild(row);
    }
  }

  async function runHealthCheck() {
    if (healthRunning) return;
    healthRunning = true;
    healthResults = {};
    renderHealthList(healthResults);
    $('healthMsg').textContent = t('health.testing');
    $('healthMsg').hidden = false;
    const res = await send({ type: 'council:testAllAdapters' });
    healthRunning = false;
    if (res && res.ok) {
      healthResults = res.results || {};
      renderHealthList(healthResults);
      $('healthMsg').hidden = true;
    } else {
      $('healthMsg').textContent = errMsgRes(res, 'health.failedGeneric');
      $('healthMsg').hidden = false;
    }
  }

  /* ---------- automatic selector fix ---------- */

  /* Runs the trial-and-error discovery for one model and reports the
   * result into `reportEl` (the adapters modal test box or the health
   * modal result box). Returns the background result. */
  async function runAutoFix(aiId, reportEl) {
    if (reportEl) {
      reportEl.hidden = false;
      reportEl.innerHTML = '';
      const p = document.createElement('p');
      p.textContent = t('adapter.autoFixing');
      reportEl.appendChild(p);
    }
    const res = await send({ type: 'council:autoFixAdapter', aiId });
    if (reportEl) reportEl.innerHTML = '';
    if (!res || !res.ok) {
      const msg = t('adapter.autoFixFailed', { error: errMsgRes(res) });
      if (reportEl) {
        const p = document.createElement('p');
        p.className = 'bad-line';
        p.textContent = msg;
        reportEl.appendChild(p);
      } else {
        alert(msg);
      }
      return res;
    }
    if (reportEl) {
      const fixed = Object.keys(res.applied || {});
      const p = document.createElement('p');
      p.className = 'ok-line';
      p.textContent = t(res.verified ? 'adapter.autoFixDone' : 'adapter.autoFixUnverified',
        { fields: fixed.map((f) => t('adapter.field.' + f)).join('، ') });
      reportEl.appendChild(p);
      if (res.test && res.test.fields) {
        for (const f of ADAPTER_FIELDS) {
          const r = res.test.fields[f.key] || {};
          const line = document.createElement('p');
          line.className = r.matched ? 'ok-line' : 'bad-line';
          line.textContent = t('adapter.field.' + f.key) + ': ' + (r.matched
            ? t('adapter.found', { selector: r.matched, count: fmtN(r.count) })
            : t('adapter.notFound'));
          reportEl.appendChild(line);
        }
      }
    }
    // The background saved new overrides; refresh the local copy and
    // the field editors so the fixed selectors are visible.
    const ad = await send({ type: 'council:getAdapters' });
    if (ad && ad.ok) {
      overrides = ad.overrides || {};
      renderAdapterFields($('adapterSelect').value);
    }
    return res;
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
    updateEstimate();
  });
  $('synthSelect').addEventListener('change', () => {
    pendingSynth = $('synthSelect').value;
    updateEstimate();
  });
  $('questionInput').addEventListener('input', updateEstimate);
  $('roundsInput').addEventListener('input', updateEstimate);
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
        roundsOverride: roundsVal >= 0 && roundsVal <= 3 ? roundsVal : null,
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
      confirmAction = 'reset';
      $('resetConfirmText').textContent = t('main.resetConfirm');
      $('resetConfirmYes').textContent = t('main.resetConfirmYes');
      $('resetConfirmNo').textContent = t('main.resetConfirmNo');
      $('resetConfirm').hidden = false;
    } else if (res) {
      alert(errMsgRes(res, 'main.resetFailed'));
    }
  }
  $('resetBtn').addEventListener('click', () => doReset(false));
  $('resetConfirmYes').addEventListener('click', () => {
    if (confirmAction === 'rerun') doRerun(true); else doReset(true);
  });
  $('resetConfirmNo').addEventListener('click', () => { $('resetConfirm').hidden = true; });
  $('recheckBtn').addEventListener('click', async () => {
    const res = await send({ type: 'council:recheck' });
    if (res && res.ok) { state.readiness = res.readiness; renderAll(); }
    else if (res) alert(errMsgRes(res, 'main.recheckFailed'));
  });
  $('stopBtn').addEventListener('click', () => send({ type: 'council:stop' }));
  $('pauseBtn').addEventListener('click', () => {
    if (!state) return;
    send({ type: state.paused ? 'council:resumeDebate' : 'council:pauseDebate' });
  });
  $('downloadDocxBtn').addEventListener('click', () => downloadDocx());
  $('copyTranscriptBtn').addEventListener('click', copyTranscript);
  $('downloadJsonBtn').addEventListener('click', downloadJson);
  $('downloadMdBtn').addEventListener('click', downloadMarkdown);
  $('downloadHtmlBtn').addEventListener('click', () => downloadHtml());
  $('rerunBtn').addEventListener('click', () => doRerun(false));
  $('printBtn').addEventListener('click', () => {
    chrome.tabs.create({ url: chrome.runtime.getURL('print.html') });
  });
  $('downloadLogBtn').addEventListener('click', () => downloadLog());
  $('logDownloadBtn').addEventListener('click', () => downloadLog());
  $('closeWindowsBtn').addEventListener('click', () => send({ type: 'council:closeWindows' }));
  $('historyBackBtn').addEventListener('click', backToLive);
  $('resumeBtn').addEventListener('click', async () => {
    const res = await send({ type: 'council:resume' });
    if (res && !res.ok) alert(errMsgRes(res, 'main.resumeFailed'));
  });
  $('resumeDiscardBtn').addEventListener('click', () => doReset(false));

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
  $('adapterAutoFixBtn').addEventListener('click', async () => {
    await runAutoFix($('adapterSelect').value, $('adapterTestResult'));
  });
  $('historyMenuBtn').addEventListener('click', () => {
    refreshHistoryList();
  });
  $('historyClearBtn').addEventListener('click', async () => {
    if (!confirm(t('history.clearConfirm'))) return;
    const r = await send({ type: 'council:deleteHistory' });
    if (r && r.ok) refreshHistoryList();
  });
  $('presetsMenuBtn').addEventListener('click', () => refreshPresetsList());
  $('presetSaveBtn').addEventListener('click', async () => {
    const name = $('presetNameInput').value.trim();
    if (!name) {
      $('presetMsg').textContent = t('preset.needName');
      $('presetMsg').hidden = false;
      return;
    }
    const roundsVal = parseInt($('roundsInput').value, 10);
    const res = await send({
      type: 'council:savePreset',
      preset: {
        id: 'preset-' + Date.now().toString(36),
        name,
        scenarioId: $('scenarioSelect').value,
        participantIds: selectedAIs.slice(),
        synthesizer: $('synthSelect').value,
        roundsOverride: roundsVal >= 0 && roundsVal <= 3 ? roundsVal : null
      }
    });
    if (res && res.ok) {
      $('presetMsg').textContent = t('preset.saved');
      $('presetMsg').hidden = false;
      $('presetNameInput').value = '';
      refreshPresetsList();
    } else {
      $('presetMsg').textContent = errMsgRes(res, 'preset.saveFailed');
      $('presetMsg').hidden = false;
    }
  });
  $('backupMenuBtn').addEventListener('click', () => { $('backupMsg').hidden = true; });
  $('backupExportBtn').addEventListener('click', exportBackup);
  $('backupImportBtn').addEventListener('click', () => $('backupImportFile').click());
  $('backupImportFile').addEventListener('change', (e) => {
    const f = e.target.files && e.target.files[0];
    e.target.value = '';
    importBackupFile(f);
  });
  $('healthTestAllBtn').addEventListener('click', runHealthCheck);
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
      reportLang: $('outReportLang').value,
      answerLength: $('outAnswerLength').value,
      comparisonTable: $('outComparisonTable').checked,
      autoRetry: $('outAutoRetry').checked,
      minAnswerChars: Math.max(0, Math.min(200, parseInt($('outMinAnswerChars').value, 10) || 30)),
      notifyOnDone: $('outNotify').checked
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
    $('outNotify').checked = settings.notifyOnDone !== false;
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
    const al = $('outAnswerLength');
    al.innerHTML = '';
    for (const [value, key] of [['short', 'output.answerLengthShort'], ['medium', 'output.answerLengthMedium'], ['long', 'output.answerLengthLong']]) {
      const opt = document.createElement('option');
      opt.value = value;
      opt.textContent = t(key);
      al.appendChild(opt);
    }
    al.value = settings.answerLength || 'medium';
    $('outComparisonTable').checked = settings.comparisonTable !== false;
    $('outAutoRetry').checked = settings.autoRetry === true;
    $('outMinAnswerChars').value = (settings.minAnswerChars === undefined || settings.minAnswerChars === null) ? 30 : settings.minAnswerChars;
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
    updateEstimate();
  }

  chrome.runtime.onMessage.addListener((msg) => {
    if (msg && msg.type === 'council:healthProgress' && msg.aiId) {
      healthResults[msg.aiId] = msg.result;
      if (!$('healthModal').hidden) renderHealthList(healthResults);
      return;
    }
    if (msg && msg.type === 'council:state' && msg.state) {
      lastStateAt = Date.now();
      if (viewingHistory) {
        // Keep the live state fresh in the background, but do not
        // clobber the past debate on screen.
        liveState = msg.state;
        return;
      }
      state = msg.state;
      renderAll();
    }
  });

  // Re-evaluate the resume banner over time: if the worker dies
  // mid-run while the panel stays open, the banner appears once the
  // live broadcasts have gone quiet.
  const resumeTimer = setInterval(() => { if (state) renderAll(); }, 30000);
  if (resumeTimer && typeof resumeTimer.unref === 'function') resumeTimer.unref();

  init();
})();
