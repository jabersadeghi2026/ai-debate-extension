/* print.js — renders the last debate as a print-friendly page. */
(function () {
  'use strict';

  function render(debate) {
    const content = document.getElementById('content');
    if (!debate || !debate.question) {
      content.innerHTML = '<p>مناظره‌ای برای نمایش نیست.</p>';
      return;
    }
    let scenario = null;
    try {
      const list = (typeof cloneScenarios === 'function') ? cloneScenarios() : [];
      scenario = list.find((s) => s.id === debate.scenarioId) || null;
    } catch (e) { scenario = null; }
    // Prefer the stored scenario name when available.
    const scenarioForHtml = scenario || { name: debate.scenarioName || debate.scenarioId || '', traceKind: 'critique' };
    content.innerHTML = window.CouncilExport.buildPrintHtml(debate, { scenario: scenarioForHtml });
    document.title = 'گزارش مناظره — ' + (debate.question || '').slice(0, 40);
  }

  document.getElementById('printBtn').addEventListener('click', () => window.print());

  chrome.storage.local.get(['lastDebate'], (res) => {
    render(res && res.lastDebate);
  });
})();
