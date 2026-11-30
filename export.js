/* export.js — Word (.docx) export + print HTML for a finished debate.
 *
 * Uses the bundled `docx` library (vendor/docx.bundle.js, loaded before this
 * file in the side panel; window.docxLib). Fully offline, no server.
 *
 * Node-safe: buildDebateDocx(debate, opts) takes the docx library as
 * opts.docxLib, so the same code is tested in Node with require('docx').
 * Scenario trace extractors come from scenarios.js (global in the browser,
 * require() in Node).
 *
 * Persian RTL rules: every paragraph is bidirectional (RTL); Latin terms,
 * numbers and URLs are wrapped in Unicode bidi isolates (LRI U+2066 ...
 * PDI U+2069) as separate LTR runs; tables use visuallyRightToLeft.
 * Font defaults to B Nazanin (changeable in settings).
 */

(function () {
  'use strict';

  let SC = null;
  if (typeof require !== 'undefined' && typeof module !== 'undefined') {
    try { SC = require('./scenarios.js'); } catch (e) { SC = null; }
  } else if (typeof extractClaimRows !== 'undefined' && typeof extractAssumptionLines !== 'undefined') {
    SC = { extractClaimRows, extractAssumptionLines };
  }

  const LRI = '\u2066';
  const PDI = '\u2069';
  const LATIN_RUN = /[\(A-Za-z0-9][A-Za-z0-9\s\.\,\:\;\/\_\%\+\-\@\(\)]*[A-Za-z0-9\)]|[A-Za-z0-9]/g;

  function isolateLatin(text) {
    return String(text || '').replace(LATIN_RUN, (m) => LRI + m + PDI);
  }

  function faNum(n) {
    return String(n).replace(/[0-9]/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[+d]);
  }

  function faDateTime(ts) {
    try {
      return new Date(ts).toLocaleString('fa-IR', {
        year: 'numeric', month: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit'
      });
    } catch (e) {
      return new Date(ts).toISOString();
    }
  }

  function excerpt(text, n) {
    const t = String(text || '').replace(/\s+/g, ' ').trim();
    if (t.length <= n) return t;
    return t.slice(0, n) + '…';
  }

  function splitParagraphs(text) {
    return String(text || '').split('\n').map((s) => s.trim()).filter(Boolean);
  }

  function statusFa(status) {
    return { done: 'تمام شد', error: 'خطا', skipped: 'رد شد', dropped: 'کنار گذاشته شد', typing: 'در حال نوشتن', waiting: 'در انتظار' }[status] || status || '—';
  }

  /* Split synthesis text into "kept" vs "dropped" argument lists, when the
   * synthesiser wrote them under such headings. Best-effort; empty when
   * the synthesis does not contain those sections. */
  function splitKeptDropped(text) {
    const kept = [];
    const dropped = [];
    let section = null;
    for (const raw of String(text || '').split('\n')) {
      const line = raw.trim();
      if (!line) continue;
      if (/باقی‌مانده|استدلال‌های قوی|موارد توافق/.test(line)) { section = 'kept'; continue; }
      if (/رد شده|ردشده|حذف شده|استدلال‌های رد/.test(line)) { section = 'dropped'; continue; }
      if (/^#{1,3}\s/.test(line)) { section = null; continue; }
      const item = line.replace(/^[-•0-9۰-۹.)\s]+/, '').trim();
      if (!item) continue;
      if (section === 'kept') kept.push(item);
      else if (section === 'dropped') dropped.push(item);
    }
    return { kept, dropped };
  }

  function buildTraceData(debate, scenario) {
    const kind = (scenario && scenario.traceKind) || 'critique';
    const answers = debate.answers || {};
    const phases = debate.phases || [];
    const names = debate.participantNames || {};
    const nameOf = (id) => names[id] || id;

    if (kind === 'brainstorm') {
      const rows = [];
      for (const id of debate.participantIds || []) {
        const r1 = answers[0] && answers[0][id];
        const r2 = answers[1] && answers[1][id];
        rows.push([nameOf(id), r1 ? excerpt(r1.text, 200) : '—', r2 ? excerpt(r2.text, 200) : '—']);
      }
      return { kind, title: 'مسیر رسیدن به نتیجه — ترکیب ایده‌ها', table: { headers: ['مدل', 'ایده‌های دور اول (گزیده)', 'ترکیب در دور دوم (گزیده)'], rows } };
    }

    if (kind === 'factcheck') {
      const rows = [];
      for (let pi = 1; pi < phases.length; pi++) {
        const round = answers[pi] || {};
        for (const id of Object.keys(round)) {
          if (!SC) continue;
          for (const c of SC.extractClaimRows(round[id].text || '')) {
            rows.push([c.claim, c.status, c.source]);
          }
        }
      }
      if (rows.length) {
        return { kind, title: 'مسیر رسیدن به نتیجه — جدول راستی‌آزمایی ادعاها', table: { headers: ['ادعا', 'وضعیت', 'منبع'], rows } };
      }
      return { kind, title: 'مسیر رسیدن به نتیجه — راستی‌آزمایی', paragraphs: ['جدول ادعاها از جواب‌ها استخراج نشد؛ متن کامل دورهای راستی‌آزمایی در بخش دورها آمده است.'] };
    }

    if (kind === 'deep') {
      const rows = [];
      for (let pi = 1; pi < phases.length; pi++) {
        const round = answers[pi] || {};
        for (const id of Object.keys(round)) {
          if (!SC) continue;
          for (const a of SC.extractAssumptionLines(round[id].text || '')) {
            rows.push([nameOf(id), a]);
          }
        }
      }
      if (rows.length) {
        return { kind, title: 'مسیر رسیدن به نتیجه — فرض‌های به چالش کشیده‌شده', table: { headers: ['مدل', 'فرض به چالش کشیده‌شده'], rows } };
      }
      return { kind, title: 'مسیر رسیدن به نتیجه — فرض‌های به چالش کشیده‌شده', paragraphs: ['فرض مشخصی با قالب «فرض:» در جواب‌ها پیدا نشد؛ متن کامل دورها در بخش دورها آمده است.'] };
    }

    // critique (default)
    const synthText = (debate.synthesis && debate.synthesis.text) || '';
    const lists = splitKeptDropped(synthText);
    if (lists.kept.length || lists.dropped.length) {
      return {
        kind, title: 'مسیر رسیدن به نتیجه — استدلال‌ها',
        lists: [
          { heading: 'استدلال‌های باقی‌مانده', items: lists.kept },
          { heading: 'استدلال‌های ردشده', items: lists.dropped }
        ]
      };
    }
    const lastIndex = phases.length - 1;
    const rows = [];
    for (const id of debate.participantIds || []) {
      const a = answers[lastIndex] && answers[lastIndex][id];
      rows.push([nameOf(id), a ? excerpt(a.text, 300) : '—']);
    }
    return { kind, title: 'مسیر رسیدن به نتیجه — مواضع نهایی', table: { headers: ['مدل', 'گزیده موضع نهایی'], rows } };
  }

  /* ---------------- .docx generation ---------------- */

  async function buildDebateDocx(debate, opts) {
    const docx = opts.docxLib;
    const font = (opts.settings && opts.settings.font) || 'B Nazanin';
    const scenario = opts.scenario || { name: debate.scenarioName || '', traceKind: 'critique' };
    const names = debate.participantNames || {};
    const nameOf = (id) => names[id] || id;

    const { Document, Packer, Paragraph, TextRun, HeadingLevel, AlignmentType, Table, TableRow, TableCell, WidthType, BorderStyle } = docx;

    function runs(text, extra) {
      // Split into Persian and Latin segments; wrap Latin in bidi isolates.
      const parts = isolateLatin(text).split(/(\u2066[^\u2069]*\u2069)/g).filter(Boolean);
      return parts.map((p) => new TextRun(Object.assign({ text: p, font }, extra || {})));
    }

    function para(text, extra) {
      const o = Object.assign({ bidirectional: true, alignmentType: AlignmentType.RIGHT }, extra || {});
      o.children = runs(text, o.runOpts || {});
      delete o.runOpts;
      return new Paragraph(o);
    }

    function heading(text, level) {
      return new Paragraph({
        heading: level,
        bidirectional: true,
        alignmentType: AlignmentType.RIGHT,
        children: runs(text, { bold: true, size: level === HeadingLevel.HEADING_1 ? 32 : 26 })
      });
    }

    function cell(text, bold) {
      return new TableCell({
        children: [new Paragraph({
          bidirectional: true,
          alignmentType: AlignmentType.RIGHT,
          children: runs(text, { bold: !!bold, size: 22 })
        })]
      });
    }

    function table(headers, rows) {
      const headerRow = new TableRow({
        tableHeader: true,
        children: headers.map((h) => cell(h, true))
      });
      const bodyRows = rows.map((r) => new TableRow({
        children: r.map((c) => cell(c, false))
      }));
      return new Table({
        rows: [headerRow].concat(bodyRows),
        width: { size: 100, type: WidthType.PERCENTAGE },
        visuallyRightToLeft: true,
        borders: {
          top: { style: BorderStyle.SINGLE, size: 4 },
          left: { style: BorderStyle.SINGLE, size: 4 },
          bottom: { style: BorderStyle.SINGLE, size: 4 },
          right: { style: BorderStyle.SINGLE, size: 4 },
          insideHorizontal: { style: BorderStyle.SINGLE, size: 4 },
          insideVertical: { style: BorderStyle.SINGLE, size: 4 }
        }
      });
    }

    const children = [];
    children.push(heading('گزارش مناظره چند هوش مصنوعی', HeadingLevel.HEADING_1));
    children.push(para('سوال: ' + (debate.question || ''), { runOpts: { bold: true } }));
    children.push(para('تاریخ و ساعت: ' + faDateTime(debate.startedAt || Date.now())));
    children.push(para('سناریو: ' + (scenario.name || debate.scenarioId || '')));
    children.push(para('شرکت‌کننده‌ها: ' + (debate.participantIds || []).map(nameOf).join('، ')));
    children.push(para('تعداد دورها: ' + faNum((debate.phases || []).length)));

    // Round by round.
    (debate.phases || []).forEach((phase, pi) => {
      children.push(heading(phase.label || ('دور ' + (pi + 1)), HeadingLevel.HEADING_2));
      const round = (debate.answers || {})[pi] || {};
      for (const aiId of debate.participantIds || []) {
        const a = round[aiId];
        children.push(para(nameOf(aiId) + (a && a.status === 'error' ? ' — خطا: ' + (a.error || '') : ''), { runOpts: { bold: true } }));
        if (a && a.text) {
          for (const p of splitParagraphs(a.text)) {
            children.push(para(p));
          }
        } else {
          children.push(para('جوابی ثبت نشد.'));
        }
      }
    });

    // Trace section.
    const trace = buildTraceData(debate, scenario);
    children.push(heading(trace.title, HeadingLevel.HEADING_2));
    if (trace.table) children.push(table(trace.table.headers, trace.table.rows));
    if (trace.paragraphs) for (const p of trace.paragraphs) children.push(para(p));
    if (trace.lists) {
      for (const l of trace.lists) {
        children.push(para(l.heading + ':', { runOpts: { bold: true } }));
        for (const item of l.items) children.push(para('•  ' + item));
        if (!l.items.length) children.push(para('—'));
      }
    }
    // Phase summary table.
    const summaryRows = (debate.phases || []).map((phase, pi) => {
      const round = (debate.answers || {})[pi] || {};
      const ok = Object.values(round).filter((a) => a.status === 'done').length;
      const total = Object.values(round).reduce((s, a) => s + (a.durationMs || 0), 0);
      return [phase.label || ('دور ' + faNum(pi + 1)), faNum(ok) + ' از ' + faNum((debate.participantIds || []).length), faNum(Math.round(total / 1000)) + ' ثانیه'];
    });
    children.push(para('خلاصه دورها:', { runOpts: { bold: true } }));
    children.push(table(['دور', 'جواب‌های موفق', 'زمان تقریبی'], summaryRows));

    // Synthesis.
    children.push(heading('جمع‌بندی نهایی', HeadingLevel.HEADING_2));
    const synth = debate.synthesis || {};
    if (synth.text) {
      const modeFa = synth.mode === 'auto' ? 'خودکار' : 'دستی';
      children.push(para('نوشته شده توسط ' + nameOf(synth.by) + ' (' + modeFa + ')', { runOpts: { bold: true } }));
      for (const p of splitParagraphs(synth.text)) {
        children.push(para(p));
      }
    } else {
      children.push(para('جمع‌بندی نوشته نشد' + (synth.error ? ': ' + synth.error : '.')));
    }

    // Appendix.
    children.push(heading('پیوست — زمان و وضعیت هر مدل', HeadingLevel.HEADING_2));
    const appRows = [];
    (debate.phases || []).forEach((phase, pi) => {
      const round = (debate.answers || {})[pi] || {};
      for (const aiId of debate.participantIds || []) {
        const a = round[aiId];
        appRows.push([
          phase.label || ('دور ' + faNum(pi + 1)),
          nameOf(aiId),
          a ? statusFa(a.status) : '—',
          a ? faNum(a.chars) : '۰',
          a ? faNum(Math.round((a.durationMs || 0) / 1000)) + ' ثانیه' : '—'
        ]);
      }
    });
    children.push(table(['دور', 'مدل', 'وضعیت', 'نویسه', 'زمان'], appRows));

    const doc = new Document({
      sections: [{
        properties: { page: { margin: { top: 720, bottom: 720, left: 720, right: 720 } } },
        children
      }]
    });

    if (typeof docx.Packer.toBlob === 'function') {
      return docx.Packer.toBlob(doc);
    }
    return docx.Packer.toBuffer(doc);
  }

  /* ---------------- print HTML (same content, print CSS) ---------------- */

  function escHtml(s) {
    return String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }

  function buildPrintHtml(debate, opts) {
    const scenario = opts.scenario || { name: debate.scenarioName || '' };
    const names = debate.participantNames || {};
    const nameOf = (id) => names[id] || id;
    const trace = buildTraceData(debate, scenario);
    let h = '';
    h += '<h1>گزارش مناظره چند هوش مصنوعی</h1>';
    h += '<p><b>سوال:</b> ' + escHtml(debate.question || '') + '</p>';
    h += '<p><b>تاریخ و ساعت:</b> ' + escHtml(faDateTime(debate.startedAt || Date.now())) + '</p>';
    h += '<p><b>سناریو:</b> ' + escHtml(scenario.name || '') + '</p>';
    h += '<p><b>شرکت‌کننده‌ها:</b> ' + escHtml((debate.participantIds || []).map(nameOf).join('، ')) + '</p>';
    (debate.phases || []).forEach((phase, pi) => {
      h += '<h2>' + escHtml(phase.label || ('دور ' + (pi + 1))) + '</h2>';
      const round = (debate.answers || {})[pi] || {};
      for (const aiId of debate.participantIds || []) {
        const a = round[aiId];
        h += '<h3>' + escHtml(nameOf(aiId)) + '</h3>';
        if (a && a.text) {
          for (const p of splitParagraphs(a.text)) h += '<p>' + escHtml(p) + '</p>';
        } else {
          h += '<p>جوابی ثبت نشد.</p>';
        }
      }
    });
    h += '<h2>' + escHtml(trace.title) + '</h2>';
    if (trace.table) {
      h += '<table><tr>' + trace.table.headers.map((x) => '<th>' + escHtml(x) + '</th>').join('') + '</tr>';
      for (const r of trace.table.rows) {
        h += '<tr>' + r.map((c) => '<td>' + escHtml(c) + '</td>').join('') + '</tr>';
      }
      h += '</table>';
    }
    if (trace.paragraphs) for (const p of trace.paragraphs) h += '<p>' + escHtml(p) + '</p>';
    if (trace.lists) {
      for (const l of trace.lists) {
        h += '<p><b>' + escHtml(l.heading) + ':</b></p><ul>';
        for (const item of l.items) h += '<li>' + escHtml(item) + '</li>';
        h += '</ul>';
      }
    }
    const synth = debate.synthesis || {};
    h += '<h2>جمع‌بندی نهایی</h2>';
    if (synth.text) {
      h += '<p><b>نوشته شده توسط ' + escHtml(nameOf(synth.by)) + ' (' + (synth.mode === 'auto' ? 'خودکار' : 'دستی') + ')</b></p>';
      for (const p of splitParagraphs(synth.text)) h += '<p>' + escHtml(p) + '</p>';
    } else {
      h += '<p>جمع‌بندی نوشته نشد.</p>';
    }
    return h;
  }

  const api = { buildDebateDocx, buildPrintHtml, buildTraceData, faDateTime, isolateLatin, splitKeptDropped };
  if (typeof window !== 'undefined') window.CouncilExport = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
