/* sidepanel.js — side panel UI for شورای هوش مصنوعی.
 * Talks to background.js via chrome.runtime.sendMessage; receives live
 * state broadcasts ({ type: 'council:state' }). Keeps a long-lived Port
 * open so the service worker stays alive while the panel is open.
 */
(function () {
  'use strict';

  const $ = (id) => document.getElementById(id);
  const ADAPTER_FIELDS = [
    { key: 'input', label: 'کادر پیام' },
    { key: 'sendButton', label: 'دکمه ارسال' },
    { key: 'stopButton', label: 'دکمه توقف' },
    { key: 'answerItem', label: 'پیام‌های جواب' },
    { key: 'answerContainer', label: 'ظرف گفت‌وگو' },
    { key: 'loginOut', label: 'نشانه خروج از حساب' },
    { key: 'loginText', label: 'متن‌های دکمه ورود' },
    { key: 'errorTexts', label: 'متن‌های خطا' }
  ];

  let state = null;
  let settings = { font: 'B Nazanin', defaultSynthesizer: 'chatgpt', chunkChars: 3000 };
  let scenarios = [];
  let adapters = [];
  let overrides = {};
  let selectedAIs = ['chatgpt', 'claude', 'gemini'];
  let adapterAdvanced = false;
  let port = null;

  function send(msg) {
    return new Promise((resolve) => {
      try {
        chrome.runtime.sendMessage(msg, (res) => resolve(res || { ok: false, error: 'پاسخی نرسید' }));
      } catch (e) {
        resolve({ ok: false, error: String(e && e.message || e) });
      }
    });
  }

  function faNum(n) {
    try { return Number(n).toLocaleString('fa-IR'); } catch (e) { return String(n); }
  }

  function adapterName(id) {
    const a = adapters.find((x) => x.id === id);
    return a ? a.name : id;
  }

  function scenarioById(id) {
    return scenarios.find((s) => s.id === id) || scenarios[0] || null;
  }

  function statusFa(status) {
    return { waiting: 'در انتظار', typing: 'در حال نوشتن', done: 'تمام شد', error: 'خطا', skipped: 'رد شد', dropped: 'کنار گذاشته شد' }[status] || status || '';
  }

  /* ---------- rendering ---------- */

  function renderAIPicker() {
    const box = $('aiPicker');
    box.innerHTML = '';
    for (const a of adapters) {
      const label = document.createElement('label');
      label.className = 'ai-check';
      const cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.checked = selectedAIs.includes(a.id);
      cb.disabled = !cb.checked && selectedAIs.length >= 4;
      cb.addEventListener('change', () => {
        if (cb.checked) {
          if (selectedAIs.length < 4) selectedAIs.push(a.id);
          else cb.checked = false;
        } else {
          selectedAIs = selectedAIs.filter((x) => x !== a.id);
        }
        renderAIPicker();
      });
      label.appendChild(cb);
      label.appendChild(document.createTextNode(a.name));
      box.appendChild(label);
    }
    $('aiCounter').textContent = faNum(selectedAIs.length) + ' انتخاب شده';
  }

  function renderScenarioSelect() {
    const sel = $('scenarioSelect');
    sel.innerHTML = '';
    for (const s of scenarios) {
      const opt = document.createElement('option');
      opt.value = s.id;
      opt.textContent = s.name;
      sel.appendChild(opt);
    }
    if (state && state.scenarioId) sel.value = state.scenarioId;
    updateScenarioDesc();
  }

  function updateScenarioDesc() {
    const s = scenarioById($('scenarioSelect').value);
    $('scenarioDesc').textContent = s ? (s.description + ' — دورهای پاسخ پیش‌فرض: ' + faNum(s.defaultRespondRounds)) : '';
  }

  function renderSynthSelect() {
    const sel = $('synthSelect');
    sel.innerHTML = '';
    const auto = document.createElement('option');
    auto.value = 'auto';
    auto.textContent = 'خودکار (رأی‌گیری بین شرکت‌کننده‌ها)';
    sel.appendChild(auto);
    for (const a of adapters) {
      const opt = document.createElement('option');
      opt.value = a.id;
      opt.textContent = a.name;
      sel.appendChild(opt);
    }
    if (state && state.synthesizer) sel.value = state.synthesizer;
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
      detail.textContent = r.ok ? 'آماده است' : ('آماده نیست: ' + (r.error || 'نامشخص'));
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
      badge.textContent = statusFa(st);
      head.appendChild(name);
      head.appendChild(badge);
      card.appendChild(head);
      const snippet = document.createElement('div');
      snippet.className = 'monitor-snippet';
      const phaseAnswers = state.answers[state.currentPhase] || {};
      const a = phaseAnswers[aiId];
      const chars = state.aiChars && state.aiChars[aiId];
      if (a && a.text) snippet.textContent = a.text.slice(0, 220);
      else if (chars) snippet.textContent = 'در حال نوشتن… (' + faNum(chars) + ' نویسه)';
      else if (a && a.error) snippet.textContent = 'خطا: ' + a.error;
      else snippet.textContent = '—';
      card.appendChild(snippet);
      if (running) {
        const btns = document.createElement('div');
        btns.className = 'mini-btns';
        const mkBtn = (label, fn) => {
          const b = document.createElement('button');
          b.type = 'button';
          b.textContent = label;
          b.addEventListener('click', fn);
          btns.appendChild(b);
        };
        mkBtn('دوباره تلاش کن', () => send({ type: 'council:retry', aiId }));
        mkBtn('رد شو', () => send({ type: 'council:skip', aiId }));
        mkBtn('اجباری تمام‌شده اعلام کن', () => send({ type: 'council:forceDone', aiId }));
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
        $('synthMeta').textContent = 'جمع‌بندی ناموفق: ' + synth.error;
        $('synthText').textContent = '';
        $('retrySynthBtn').hidden = false;
        return;
      }
      sec.hidden = true;
      return;
    }
    sec.hidden = false;
    if (synth && synth.text) {
      $('synthMeta').textContent = 'نوشته شده توسط ' + adapterName(synth.by) + ' (' + (synth.mode === 'auto' ? 'خودکار' : 'دستی') + ')';
      $('synthText').textContent = synth.text;
      $('retrySynthBtn').hidden = true;
    } else {
      $('synthMeta').textContent = 'جمع‌بندی نوشته نشد' + (synth && synth.error ? ': ' + synth.error : '');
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
    $('startBtn').textContent = state && state.status === 'checking' ? 'در حال بررسی…' : state && state.status === 'running' ? 'مناظره در حال اجراست…' : 'شروع بررسی آماده‌بودن';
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
      alert('کتابخانه Word بارگذاری نشده است؛ صفحه را ببندید و دوباره باز کنید.');
      return;
    }
    const scenario = scenarioById(state.scenarioId) || { name: state.scenarioId, traceKind: 'critique' };
    const debate = Object.assign({}, state, {
      participantNames: Object.fromEntries(state.participantIds.map((id) => [id, adapterName(id)])),
      scenarioName: scenario.name
    });
    try {
      const blob = await window.CouncilExport.buildDebateDocx(debate, { docxLib: window.docxLib, settings, scenario });
      const stamp = new Date().toISOString().slice(0, 10);
      downloadBlob(blob, 'gozaresh-monazere-' + stamp + '.docx');
    } catch (e) {
      alert('ساخت فایل Word ناموفق بود: ' + (e && e.message));
    }
  }

  function downloadLog() {
    if (!state) return;
    const lines = ['گزارش مناظره — شورای هوش مصنوعی', 'سوال: ' + (state.question || ''), ''];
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

  /* ---------- scenario editor ---------- */

  function fillScenarioForm(s) {
    $('scName').value = s.name || '';
    $('scDesc').value = s.description || '';
    $('scRounds').value = s.defaultRespondRounds || 1;
    $('scAnonymous').checked = !!s.anonymous;
    $('scOutput').value = s.outputFormat || '';
    $('scOpening').value = s.openingTemplate || '';
    $('scRespondFirst').value = (s.respondTemplates && s.respondTemplates.first) || '';
    $('scRespondRest').value = (s.respondTemplates && s.respondTemplates.rest) || '';
    $('scSynthesis').value = s.synthesisTemplate || '';
  }

  function readScenarioForm(id) {
    return {
      id,
      name: $('scName').value.trim(),
      description: $('scDesc').value.trim(),
      defaultRespondRounds: Math.max(1, Math.min(3, parseInt($('scRounds').value, 10) || 1)),
      anonymous: $('scAnonymous').checked,
      outputFormat: $('scOutput').value.trim(),
      openingTemplate: $('scOpening').value,
      respondTemplates: { first: $('scRespondFirst').value, rest: $('scRespondRest').value },
      synthesisTemplate: $('scSynthesis').value,
      traceKind: (scenarioById(id) && scenarioById(id).traceKind) || 'critique',
      builtin: !!(scenarioById(id) && scenarioById(id).builtin)
    };
  }

  function renderScenarioEditSelect() {
    const sel = $('scenarioEditSelect');
    sel.innerHTML = '';
    for (const s of scenarios) {
      const opt = document.createElement('option');
      opt.value = s.id;
      opt.textContent = s.name + (s.builtin ? '' : ' (شخصی)');
      sel.appendChild(opt);
    }
    if (scenarios.length) {
      sel.value = scenarios[0].id;
      fillScenarioForm(scenarios[0]);
    }
  }

  /* ---------- adapter editor ---------- */

  function renderAdapterSelect() {
    const sel = $('adapterSelect');
    sel.innerHTML = '';
    for (const a of adapters) {
      const opt = document.createElement('option');
      opt.value = a.id;
      opt.textContent = a.name;
      sel.appendChild(opt);
    }
    if (adapters.length) renderAdapterFields(adapters[0].id);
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
      label.textContent = f.label;
      wrap.appendChild(label);
      if (adapterAdvanced) {
        const ta = document.createElement('textarea');
        ta.dataset.field = f.key;
        ta.value = (a[f.key] || []).join('\n');
        wrap.appendChild(ta);
      } else {
        const p = document.createElement('p');
        p.className = 'muted small';
        p.textContent = (a[f.key] || []).length + ' نشانه';
        wrap.appendChild(p);
      }
      box.appendChild(wrap);
    }
    $('adapterTestResult').hidden = true;
  }

  /* ---------- wiring ---------- */

  $('menuBtn').addEventListener('click', () => openModal('menuModal'));
  $('scenarioSelect').addEventListener('change', updateScenarioDesc);

  $('startBtn').addEventListener('click', async () => {
    $('formError').hidden = true;
    const question = $('questionInput').value.trim();
    if (!question) {
      $('formError').textContent = 'سوال را بنویسید.';
      $('formError').hidden = false;
      return;
    }
    if (selectedAIs.length < 2) {
      $('formError').textContent = 'حداقل ۲ هوش مصنوعی انتخاب کنید.';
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
        screen: { w: window.screen.availWidth, h: window.screen.availHeight }
      }
    });
    if (!res || !res.ok) {
      $('formError').textContent = (res && res.error) || 'شروع ناموفق بود.';
      $('formError').hidden = false;
      return;
    }
    state = res.state;
    renderAll();
  });

  $('beginBtn').addEventListener('click', async () => {
    const res = await send({ type: 'council:begin', readyOnly: false });
    if (res && !res.ok) alert(res.error || 'شروع مناظره ناموفق بود.');
  });
  $('beginReadyBtn').addEventListener('click', async () => {
    const res = await send({ type: 'council:begin', readyOnly: true });
    if (res && !res.ok) alert(res.error || 'شروع مناظره ناموفق بود.');
  });
  $('recheckBtn').addEventListener('click', async () => {
    const res = await send({ type: 'council:recheck' });
    if (res && res.ok) { state.readiness = res.readiness; renderAll(); }
    else if (res) alert(res.error || 'بررسی دوباره ناموفق بود.');
  });
  $('stopBtn').addEventListener('click', () => send({ type: 'council:stop' }));
  $('downloadDocxBtn').addEventListener('click', downloadDocx);
  $('printBtn').addEventListener('click', () => {
    chrome.tabs.create({ url: chrome.runtime.getURL('print.html') });
  });
  $('downloadLogBtn').addEventListener('click', downloadLog);
  $('logDownloadBtn').addEventListener('click', downloadLog);
  $('closeWindowsBtn').addEventListener('click', () => send({ type: 'council:closeWindows' }));
  $('retrySynthBtn').addEventListener('click', async () => {
    const res = await send({ type: 'council:retrySynthesis' });
    if (res && !res.ok) alert(res.error || 'تلاش دوباره ناموفق بود.');
  });

  // Scenario editor wiring.
  $('scenarioEditSelect').addEventListener('change', () => {
    fillScenarioForm(scenarioById($('scenarioEditSelect').value));
  });
  $('scenarioNewBtn').addEventListener('click', () => {
    const id = 'custom-' + Date.now().toString(36);
    const blank = {
      id, name: 'سناریوی شخصی', description: '', defaultRespondRounds: 1,
      anonymous: false, outputFormat: '', openingTemplate: 'به این سوال پاسخ مستقل بده.\nموضوع: {question}',
      respondTemplates: { first: 'جواب‌های بقیه را نقد کن.\nجواب خودت:\n{own}\n\nجواب بقیه:\n{others}', rest: 'دوباره جواب‌های بقیه را نقد کن.\nجواب خودت:\n{own}\n\nجواب بقیه:\n{others}' },
      synthesisTemplate: 'تو جمع‌بندی‌کننده هستی.\nموضوع: {question}\n\nمتن کامل گفت‌وگو:\n{transcript}\n\nیک جمع‌بندی نهایی بنویس.',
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
    copy.name = src.name + ' (کپی)';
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
      $('scenarioMsg').textContent = 'سناریوی پیش‌فرض را نمی‌توان حذف کرد؛ با «بازگشت به پیش‌فرض» برمی‌گردد.';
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
    $('scenarioMsg').textContent = res && res.ok ? 'ذخیره شد.' : ('خطا: ' + ((res && res.error) || 'نامشخص'));
    $('scenarioMsg').hidden = false;
    if (res && res.ok) renderScenarioSelect();
  });
  $('scenarioResetBtn').addEventListener('click', async () => {
    const res = await send({ type: 'council:resetScenarios' });
    if (res && res.ok) {
      scenarios = res.scenarios;
      renderScenarioEditSelect();
      renderScenarioSelect();
      $('scenarioMsg').textContent = 'به پیش‌فرض برگشت.';
      $('scenarioMsg').hidden = false;
    }
  });
  $('scenarioExportBtn').addEventListener('click', () => {
    const blob = new Blob([JSON.stringify(scenarios, null, 2)], { type: 'application/json;charset=utf-8' });
    downloadBlob(blob, 'scenarios.json');
  });
  $('scenarioImportBtn').addEventListener('click', () => $('scenarioImportFile').click());
  $('scenarioImportFile').addEventListener('change', async (e) => {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    try {
      const list = JSON.parse(await file.text());
      if (!Array.isArray(list)) throw new Error('فایل معتبر نیست');
      const res = await send({ type: 'council:saveScenarios', scenarios: list });
      if (res && res.ok) {
        scenarios = list;
        renderScenarioEditSelect();
        renderScenarioSelect();
        $('scenarioMsg').textContent = 'وارد شد.';
      } else {
        $('scenarioMsg').textContent = 'خطا: ' + ((res && res.error) || 'نامشخص');
      }
    } catch (err) {
      $('scenarioMsg').textContent = 'خطا در خواندن فایل: ' + (err && err.message);
    }
    $('scenarioMsg').hidden = false;
    e.target.value = '';
  });

  // Adapter editor wiring.
  $('adapterSelect').addEventListener('change', () => renderAdapterFields($('adapterSelect').value));
  $('adapterModeBtn').addEventListener('click', () => {
    adapterAdvanced = !adapterAdvanced;
    $('adapterModeBtn').textContent = adapterAdvanced ? 'حالت ساده' : 'حالت پیشرفته';
    renderAdapterFields($('adapterSelect').value);
  });
  $('adapterTestBtn').addEventListener('click', async () => {
    const aiId = $('adapterSelect').value;
    const res = await send({ type: 'council:testSelectors', aiId });
    const box = $('adapterTestResult');
    box.hidden = false;
    if (!res || !res.ok) {
      box.innerHTML = '<p class="bad-line">تست ناموفق: ' + ((res && res.error) || 'نامشخص') + '</p>';
      return;
    }
    box.innerHTML = '';
    for (const f of ADAPTER_FIELDS) {
      const r = (res.fields && res.fields[f.key]) || {};
      const p = document.createElement('p');
      p.className = r.matched ? 'ok-line' : 'bad-line';
      p.textContent = f.label + ': ' + (r.matched ? ('پیدا شد — ' + r.matched + ' (' + r.count + ')') : 'پیدا نشد');
      box.appendChild(p);
    }
    const fb = res.fields && res.fields.inputFallback;
    if (fb) {
      const p = document.createElement('p');
      p.className = fb.matched ? 'ok-line' : 'bad-line';
      p.textContent = 'جایگزین عمومی کادر پیام: ' + (fb.matched ? 'پیدا شد' : 'پیدا نشد');
      box.appendChild(p);
    }
  });
  $('adapterResetBtn').addEventListener('click', async () => {
    await send({ type: 'council:resetAdapterOverrides' });
    overrides = {};
    renderAdapterFields($('adapterSelect').value);
    $('adapterMsg').textContent = 'نشانه‌ها به پیش‌فرض برگشت.';
    $('adapterMsg').hidden = false;
  });
  $('adapterSaveBtn').addEventListener('click', async () => {
    if (!adapterAdvanced) {
      $('adapterMsg').textContent = 'در حالت ساده چیزی برای ذخیره نیست؛ برای ویرایش به حالت پیشرفته بروید.';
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
    $('adapterMsg').textContent = res && res.ok ? 'ذخیره شد. تغییرها از مناظره بعدی اعمال می‌شود.' : ('خطا: ' + ((res && res.error) || 'نامشخص'));
    $('adapterMsg').hidden = false;
  });

  // Output settings wiring.
  $('outputSaveBtn').addEventListener('click', async () => {
    const next = {
      font: $('outFont').value.trim() || 'B Nazanin',
      defaultSynthesizer: $('outDefaultSynth').value,
      chunkChars: Math.max(1000, Math.min(8000, parseInt($('outChunk').value, 10) || 3000))
    };
    const res = await send({ type: 'council:saveSettings', settings: next });
    if (res && res.ok) {
      settings = res.settings;
      $('outputMsg').textContent = 'ذخیره شد.';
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
  }

  async function init() {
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

    renderAIPicker();
    renderScenarioSelect();
    renderSynthSelect();
    renderScenarioEditSelect();
    renderAdapterSelect();
    fillOutputForm();
    if (state) {
      if (state.question) $('questionInput').value = state.question;
      if (state.participantIds && state.participantIds.length) selectedAIs = state.participantIds.slice();
      renderAIPicker();
      renderAll();
    }
  }

  chrome.runtime.onMessage.addListener((msg) => {
    if (msg && msg.type === 'council:state' && msg.state) {
      state = msg.state;
      renderAll();
    }
  });

  init();
})();
