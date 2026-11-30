/* print.js — renders the last debate as a print-friendly page.
 * Follows the same language settings as the side panel: the report
 * language (settings.reportLang, 'ui' = same as the UI language). */
(function () {
  'use strict';

  function render(debate, lang) {
    const content = document.getElementById('content');
    if (!debate || !debate.question) {
      content.innerHTML = '<p>' + I18N.t(lang, 'print.noDebate') + '</p>';
      return;
    }
    let scenario = null;
    try {
      const list = (typeof cloneScenarios === 'function') ? cloneScenarios() : [];
      scenario = list.find((s) => s.id === debate.scenarioId) || null;
    } catch (e) { scenario = null; }
    // Prefer the stored scenario name when available.
    const scenarioForHtml = scenario || { name: debate.scenarioName || debate.scenarioId || '', traceKind: 'critique' };
    content.innerHTML = window.CouncilExport.buildPrintHtml(debate, { scenario: scenarioForHtml, reportLang: lang });
    document.title = I18N.t(lang, 'print.title') + ' — ' + (debate.question || '').slice(0, 40);
  }

  document.getElementById('printBtn').addEventListener('click', () => window.print());

  chrome.storage.local.get(['lastDebate', 'councilSettings'], (res) => {
    const settings = (res && res.councilSettings) || {};
    const uiLang = settings.uiLang === 'en' ? 'en' : 'fa';
    const lang = (settings.reportLang === 'fa' || settings.reportLang === 'en') ? settings.reportLang : uiLang;
    I18N.applyDocLang(lang);
    document.getElementById('printBtn').textContent = I18N.t(lang, 'print.printBtn');
    document.body.style.fontFamily = lang === 'fa'
      ? 'Tahoma, "B Nazanin", sans-serif'
      : 'Calibri, Tahoma, sans-serif';
    render(res && res.lastDebate, lang);
  });
})();
