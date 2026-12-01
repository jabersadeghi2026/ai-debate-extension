/* export.js — Word (.docx) export + print HTML for a finished debate.
 *
 * Uses the bundled `docx` library (vendor/docx.bundle.js, loaded before this
 * file in the side panel; window.docxLib). Fully offline, no server.
 *
 * Node-safe: buildDebateDocx(debate, opts) takes the docx library as
 * opts.docxLib, so the same code is tested in Node with require('docx').
 * Scenario trace extractors come from scenarios.js (global in the browser,
 * require() in Node). UI/report strings come from i18n.js the same way.
 *
 * Bilingual reports: opts.reportLang is 'fa' (default) or 'en'.
 *  - Persian report: RTL paragraphs/tables, B Nazanin font (changeable in
 *    settings). Latin terms become separate LTR runs with their own
 *    proofing language (en-US); Persian runs are fa-IR — so Word
 *    spell-checks each run in the right language and no raw bidi
 *    control characters (U+2066/U+2069) ever reach the text.
 *  - English report: LTR paragraphs/tables, Calibri font, en-US runs.
 */

(function () {
  'use strict';

  let SC = null;
  let I18N = null;
  if (typeof require !== 'undefined' && typeof module !== 'undefined') {
    try { SC = require('./scenarios.js'); } catch (e) { SC = null; }
    try { I18N = require('./i18n.js'); } catch (e) { I18N = null; }
  } else {
    if (typeof extractClaimRows !== 'undefined' && typeof extractAssumptionLines !== 'undefined') {
      SC = { extractClaimRows, extractAssumptionLines };
    }
    if (typeof window !== 'undefined' && window.I18N) I18N = window.I18N;
    else if (typeof self !== 'undefined' && self.I18N) I18N = self.I18N;
  }

  const LRI = '\u2066';
  const PDI = '\u2069';
  const LATIN_RUN = /[\(A-Za-z0-9][A-Za-z0-9\s\.\,\:\;\/\_\%\+\-\@\(\)]*[A-Za-z0-9\)]|[A-Za-z0-9]/g;

  function isolateLatin(text) {
    // Kept for compatibility; the .docx builder no longer uses raw
    // isolates (see runs() below) — they showed up as visible marks
    // in Word because B Nazanin has no glyphs for them.
    return String(text || '').replace(LATIN_RUN, (m) => LRI + m + PDI);
  }

  /* Split text into Persian / Latin segments. Latin runs become their
   * own runs so Word can give each run its own proofing language and
   * direction — no raw U+2066/U+2069 isolates in the text. */
  function splitSegments(text) {
    const src = String(text || '');
    const out = [];
    let last = 0;
    for (const m of src.matchAll(LATIN_RUN)) {
      const idx = m.index;
      if (idx > last) out.push({ text: src.slice(last, idx), latin: false });
      out.push({ text: m[0], latin: true });
      last = idx + m[0].length;
    }
    if (last < src.length) out.push({ text: src.slice(last), latin: false });
    return out.filter((s) => s.text);
  }

  /* Translate a report/UI key in the report language. Falls back to the
   * Persian text when i18n is unavailable (should not happen in practice). */
  function R(lang, key, vars) {
    if (I18N) return I18N.t(lang, key, vars);
    return key;
  }

  function numFmt(n, lang) {
    if (I18N) return I18N.fmtNum(n, lang);
    return String(n).replace(/[0-9]/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[+d]);
  }

  function dateFmt(ts, lang) {
    if (I18N) return I18N.fmtDateTime(ts, lang);
    try {
      return new Date(ts).toLocaleString('fa-IR', {
        year: 'numeric', month: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit'
      });
    } catch (e) {
      return new Date(ts).toISOString();
    }
  }

  function faNum(n) {
    return numFmt(n, 'fa');
  }

  function faDateTime(ts) {
    return dateFmt(ts, 'fa');
  }

  function excerpt(text, n) {
    const t = String(text || '').replace(/\s+/g, ' ').trim();
    if (t.length <= n) return t;
    return t.slice(0, n) + '…';
  }

  function splitParagraphs(text) {
    return String(text || '').split('\n').map((s) => s.trim()).filter(Boolean);
  }

  /* Per-answer stats (v1.1.0): duration + character count, shown in the
   * monitor, the transcript, Markdown, HTML and Word reports. */
  function answerStatsLine(a, lang) {
    if (!a || !a.text) return '';
    return R(lang, 'report.answerStats', {
      chars: numFmt(a.chars || (a.text || '').length, lang),
      secs: numFmt(Math.round((a.durationMs || 0) / 1000), lang)
    });
  }

  /* Models the user excluded from the synthesis (v1.1.0): the reports
   * keep their answers (full record) but note the exclusion. */
  function excludedNames(debate, lang) {
    const ex = debate.excludedFromSynthesis || {};
    const ids = Object.keys(ex).filter((id) => ex[id]);
    if (!ids.length) return '';
    const names = debate.participantNames || {};
    return R(lang, 'report.excludedFromSynthesis', {
      names: ids.map((id) => names[id] || id).join(lang === 'fa' ? '، ' : ', ')
    });
  }

  function statusText(status, lang) {
    const map = {
      done: 'status.done', error: 'status.error', skipped: 'status.skipped',
      dropped: 'status.dropped', typing: 'status.typing', waiting: 'status.waiting'
    };
    const key = map[status];
    if (key) return R(lang, key);
    return status || R(lang, 'main.readyUnknown');
  }

  function statusFa(status) {
    return statusText(status, 'fa');
  }

  /* Split synthesis text into "kept" vs "dropped" argument lists, when the
   * synthesiser wrote them under such headings. Best-effort; empty when
   * the synthesis does not contain those sections. Language-aware: the
   * heading patterns match the synthesis language. */
  function splitKeptDropped(text, lang) {
    const l = lang === 'en' ? 'en' : 'fa';
    const keptRe = l === 'en'
      ? /remaining|strongest arguments|agreements/i
      : /باقی‌مانده|استدلال‌های قوی|موارد توافق/;
    const dropRe = l === 'en'
      ? /rejected|dropped|removed/i
      : /رد شده|ردشده|حذف شده|استدلال‌های رد/;
    const kept = [];
    const dropped = [];
    let section = null;
    for (const raw of String(text || '').split('\n')) {
      const line = raw.trim();
      if (!line) continue;
      if (keptRe.test(line)) { section = 'kept'; continue; }
      if (dropRe.test(line)) { section = 'dropped'; continue; }
      if (/^#{1,3}\s/.test(line)) { section = null; continue; }
      const item = line.replace(/^[-•0-9۰-۹.)\s]+/, '').trim();
      if (!item) continue;
      if (section === 'kept') kept.push(item);
      else if (section === 'dropped') dropped.push(item);
    }
    return { kept, dropped };
  }

  /* Translate a stored answer error for the report language. Prefers the
   * machine key (errorKey) when present; falls back to the stored string. */
  function errorText(a, lang) {
    if (!a) return '';
    if (I18N) return I18N.errText(a, lang);
    return a.error || '';
  }

  function buildTraceData(debate, scenario, lang) {
    const l = lang === 'en' ? 'en' : 'fa';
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
      return {
        kind,
        title: R(l, 'report.traceBrainstorm'),
        table: {
          headers: [R(l, 'report.headersBrainstorm.0'), R(l, 'report.headersBrainstorm.1'), R(l, 'report.headersBrainstorm.2')],
          rows
        }
      };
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
        return {
          kind,
          title: R(l, 'report.traceFactcheck'),
          table: {
            headers: [R(l, 'report.headersFactcheck.0'), R(l, 'report.headersFactcheck.1'), R(l, 'report.headersFactcheck.2')],
            rows
          }
        };
      }
      return { kind, title: R(l, 'report.traceFactcheckEmpty'), paragraphs: [R(l, 'report.traceFactcheckEmptyText')] };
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
        return {
          kind,
          title: R(l, 'report.traceDeep'),
          table: {
            headers: [R(l, 'report.headersDeep.0'), R(l, 'report.headersDeep.1')],
            rows
          }
        };
      }
      return { kind, title: R(l, 'report.traceDeep'), paragraphs: [R(l, 'report.traceDeepEmptyText')] };
    }

    // critique (default)
    const synthText = (debate.synthesis && debate.synthesis.text) || '';
    const lists = splitKeptDropped(synthText, l);
    if (lists.kept.length || lists.dropped.length) {
      return {
        kind, title: R(l, 'report.traceCritique'),
        lists: [
          { heading: R(l, 'report.keptHeading'), items: lists.kept },
          { heading: R(l, 'report.droppedHeading'), items: lists.dropped }
        ]
      };
    }
    const lastIndex = phases.length - 1;
    const rows = [];
    for (const id of debate.participantIds || []) {
      const a = answers[lastIndex] && answers[lastIndex][id];
      rows.push([nameOf(id), a ? excerpt(a.text, 300) : '—']);
    }
    return {
      kind, title: R(l, 'report.traceCritiqueFallback'),
      table: {
        headers: [R(l, 'report.headersCritiqueFallback.0'), R(l, 'report.headersCritiqueFallback.1')],
        rows
      }
    };
  }

  /* ---------------- .docx generation ---------------- */

  async function buildDebateDocx(debate, opts) {
    const docx = opts.docxLib;
    const lang = opts.reportLang === 'en' ? 'en' : 'fa';
    const isFa = lang === 'fa';
    const font = isFa ? ((opts.settings && opts.settings.font) || 'B Nazanin') : 'Calibri';
    const scenario = opts.scenario || { name: debate.scenarioName || '', traceKind: 'critique' };
    const scenarioName = (SC && SC.scenarioField)
      ? SC.scenarioField(scenario, 'name', lang)
      : (scenario.name || debate.scenarioName || '');
    const names = debate.participantNames || {};
    const nameOf = (id) => names[id] || id;

    const { Document, Packer, Paragraph, TextRun, HeadingLevel, AlignmentType, Table, TableRow, TableCell, WidthType, BorderStyle } = docx;

    function runs(text, extra) {
      // Persian report: split into Persian and Latin segments; each
      // segment is its own run with the matching proofing language
      // (fa-IR / en-US) and direction, so Word spell-checks Persian
      // as Persian and never shows isolate marks. English report:
      // plain en-US runs, no splitting.
      const base = Object.assign({}, extra || {});
      if (!isFa) {
        return [new TextRun(Object.assign(
          { text: String(text || ''), font, language: { value: 'en-US' } }, base))];
      }
      return splitSegments(text).map((seg) => new TextRun(Object.assign({
        text: seg.text,
        font,
        language: seg.latin ? { value: 'en-US' } : { value: 'fa-IR', bidirectional: 'fa-IR' },
        rightToLeft: !seg.latin
      }, base)));
    }

    function para(text, extra) {
      // Persian: bidi alone — Word/LibreOffice right-align an RTL paragraph
      // by default. (docx 9 flips an explicit RIGHT to jc="left" when bidi
      // is set, so do not pass alignment at all for fa.)
      const o = Object.assign(
        isFa ? {} : { alignment: AlignmentType.LEFT },
        extra || {}
      );
      if (isFa) o.bidirectional = true;
      o.children = runs(text, o.runOpts || {});
      delete o.runOpts;
      return new Paragraph(o);
    }

    function heading(text, level) {
      const o = {
        heading: level,
        children: runs(text, { bold: true, size: level === HeadingLevel.HEADING_1 ? 32 : 26 })
      };
      if (isFa) o.bidirectional = true;
      else o.alignment = AlignmentType.LEFT;
      return new Paragraph(o);
    }

    function cell(text, bold) {
      const pOpts = { children: runs(text, { bold: !!bold, size: 22 }) };
      if (isFa) pOpts.bidirectional = true;
      else pOpts.alignment = AlignmentType.LEFT;
      return new TableCell({ children: [new Paragraph(pOpts)] });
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
        visuallyRightToLeft: isFa,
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
    children.push(heading(R(lang, 'report.title'), HeadingLevel.HEADING_1));
    children.push(para(R(lang, 'report.question', { text: debate.question || '' }), { runOpts: { bold: true } }));
    children.push(para(R(lang, 'report.datetime', { text: dateFmt(debate.startedAt || Date.now(), lang) })));
    children.push(para(R(lang, 'report.scenario', { text: scenarioName || debate.scenarioId || '' })));
    children.push(para(R(lang, 'report.participants', { text: (debate.participantIds || []).map(nameOf).join(isFa ? '، ' : ', ') })));
    children.push(para(R(lang, 'report.rounds', { n: numFmt((debate.phases || []).length, lang) })));

    // Round by round.
    (debate.phases || []).forEach((phase, pi) => {
      children.push(heading(phase.label || R(lang, 'report.roundFallback', { n: numFmt(pi + 1, lang) }), HeadingLevel.HEADING_2));
      const round = (debate.answers || {})[pi] || {};
      for (const aiId of debate.participantIds || []) {
        const a = round[aiId];
        children.push(para(nameOf(aiId) + (a && a.status === 'error' ? R(lang, 'report.errorSuffix', { error: errorText(a, lang) }) : '') + (a && a.edited ? R(lang, 'report.editedSuffix') : ''), { runOpts: { bold: true } }));
        if (a && a.text) {
          for (const p of splitParagraphs(a.text)) {
            children.push(para(p));
          }
          const stats = answerStatsLine(a, lang);
          if (stats) children.push(para(stats, { runOpts: { italic: true, size: 20 } }));
        } else {
          children.push(para(R(lang, 'report.noAnswer')));
        }
      }
    });

    // Trace section.
    const trace = buildTraceData(debate, scenario, lang);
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
      return [
        phase.label || R(lang, 'report.roundFallback', { n: numFmt(pi + 1, lang) }),
        R(lang, 'report.of', { a: numFmt(ok, lang), b: numFmt((debate.participantIds || []).length, lang) }),
        R(lang, 'report.seconds', { n: numFmt(Math.round(total / 1000), lang) })
      ];
    });
    children.push(para(R(lang, 'report.roundSummary'), { runOpts: { bold: true } }));
    children.push(table(
      [R(lang, 'report.summaryHeader.0'), R(lang, 'report.summaryHeader.1'), R(lang, 'report.summaryHeader.2')],
      summaryRows));

    // Synthesis.
    children.push(heading(R(lang, 'report.synthTitle'), HeadingLevel.HEADING_2));
    const excludedNote = excludedNames(debate, lang);
    if (excludedNote) children.push(para(excludedNote, { runOpts: { italic: true } }));
    const synth = debate.synthesis || {};
    if (synth.text) {
      const modeText = R(lang, synth.mode === 'auto' ? 'main.synthModeAuto' : 'main.synthModeManual');
      children.push(para(R(lang, 'report.synthBy', { name: nameOf(synth.by), mode: modeText }), { runOpts: { bold: true } }));
      for (const p of splitParagraphs(synth.text)) {
        children.push(para(p));
      }
    } else {
      children.push(para(R(lang, 'report.synthMissing') + (synth.error ? ': ' + errorText(synth, lang) : '.')));
    }

    // Appendix.
    children.push(heading(R(lang, 'report.appendixTitle'), HeadingLevel.HEADING_2));
    const appRows = [];
    (debate.phases || []).forEach((phase, pi) => {
      const round = (debate.answers || {})[pi] || {};
      for (const aiId of debate.participantIds || []) {
        const a = round[aiId];
        appRows.push([
          phase.label || R(lang, 'report.roundFallback', { n: numFmt(pi + 1, lang) }),
          nameOf(aiId),
          a ? statusText(a.status, lang) : '—',
          a ? numFmt(a.chars, lang) : numFmt(0, lang),
          a ? R(lang, 'report.seconds', { n: numFmt(Math.round((a.durationMs || 0) / 1000), lang) }) : '—'
        ]);
      }
    });
    children.push(table(
      [R(lang, 'report.appendixHeader.0'), R(lang, 'report.appendixHeader.1'), R(lang, 'report.appendixHeader.2'), R(lang, 'report.appendixHeader.3'), R(lang, 'report.appendixHeader.4')],
      appRows));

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
    const lang = opts.reportLang === 'en' ? 'en' : 'fa';
    const scenario = opts.scenario || { name: debate.scenarioName || '' };
    const scenarioName = (SC && SC.scenarioField)
      ? SC.scenarioField(scenario, 'name', lang)
      : (scenario.name || debate.scenarioName || '');
    const names = debate.participantNames || {};
    const nameOf = (id) => names[id] || id;
    const trace = buildTraceData(debate, scenario, lang);
    let h = '';
    h += '<h1>' + escHtml(R(lang, 'report.title')) + '</h1>';
    h += '<p><b>' + escHtml(R(lang, 'report.question', { text: debate.question || '' })) + '</b></p>';
    h += '<p><b>' + escHtml(R(lang, 'report.datetime', { text: dateFmt(debate.startedAt || Date.now(), lang) })) + '</b></p>';
    h += '<p><b>' + escHtml(R(lang, 'report.scenario', { text: scenarioName })) + '</b></p>';
    h += '<p><b>' + escHtml(R(lang, 'report.participants', { text: (debate.participantIds || []).map(nameOf).join(lang === 'fa' ? '، ' : ', ') })) + '</b></p>';
    (debate.phases || []).forEach((phase, pi) => {
      h += '<h2>' + escHtml(phase.label || R(lang, 'report.roundFallback', { n: numFmt(pi + 1, lang) })) + '</h2>';
      const round = (debate.answers || {})[pi] || {};
      for (const aiId of debate.participantIds || []) {
        const a = round[aiId];
        h += '<h3>' + escHtml(nameOf(aiId)) + '</h3>';
        if (a && a.text) {
          for (const p of splitParagraphs(a.text)) h += '<p>' + escHtml(p) + '</p>';
          const stats = answerStatsLine(a, lang);
          if (stats) h += '<p class="answer-stats">' + escHtml(stats) + '</p>';
        } else {
          h += '<p>' + escHtml(R(lang, 'report.noAnswer')) + '</p>';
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
    h += '<h2>' + escHtml(R(lang, 'report.synthTitle')) + '</h2>';
    if (synth.text) {
      const modeText = R(lang, synth.mode === 'auto' ? 'main.synthModeAuto' : 'main.synthModeManual');
      h += '<p><b>' + escHtml(R(lang, 'report.synthBy', { name: nameOf(synth.by), mode: modeText })) + '</b></p>';
      for (const p of splitParagraphs(synth.text)) h += '<p>' + escHtml(p) + '</p>';
    } else {
      h += '<p>' + escHtml(R(lang, 'report.synthMissing')) + '</p>';
    }
    return h;
  }

  /* Standalone HTML report (v1.1.0): one self-contained file — same
   * content as the Word/print report — for sharing with colleagues who
   * do not have Word. No external references; opens in any browser. */
  function buildHtmlReport(debate, opts) {
    const o = opts || {};
    const lang = o.reportLang === 'en' ? 'en' : 'fa';
    const isFa = lang === 'fa';
    const scenario = o.scenario || { name: debate.scenarioName || '' };
    const scenarioName = (SC && SC.scenarioField)
      ? SC.scenarioField(scenario, 'name', lang)
      : (scenario.name || debate.scenarioName || '');
    const names = debate.participantNames || {};
    const nameOf = (id) => names[id] || id;
    const trace = buildTraceData(debate, scenario, lang);
    const dir = isFa ? 'rtl' : 'ltr';
    const font = isFa ? 'Tahoma, "B Nazanin", sans-serif' : 'Calibri, Tahoma, sans-serif';
    let h = '';
    h += '<!DOCTYPE html><html lang="' + lang + '" dir="' + dir + '"><head><meta charset="utf-8">';
    h += '<meta name="viewport" content="width=device-width, initial-scale=1">';
    h += '<title>' + escHtml(R(lang, 'report.title')) + ' — ' + escHtml((debate.question || '').slice(0, 60)) + '</title>';
    h += '<style>body{font-family:' + font + ';max-width:820px;margin:0 auto;padding:24px;line-height:1.8;color:#1a1a1a;background:#fff}'
      + 'h1{font-size:24px;border-bottom:2px solid #333;padding-bottom:8px}'
      + 'h2{font-size:19px;margin-top:32px;border-bottom:1px solid #ccc;padding-bottom:4px}'
      + 'h3{font-size:16px;margin-top:20px}'
      + '.answer-stats{color:#666;font-size:13px}'
      + 'table{border-collapse:collapse;width:100%;margin:12px 0}th,td{border:1px solid #999;padding:6px 10px;text-align:' + (isFa ? 'right' : 'left') + '}'
      + 'th{background:#f0f0f0}.muted{color:#666;font-size:13px}footer{margin-top:40px;border-top:1px solid #ccc;padding-top:8px}</style>';
    h += '</head><body>';
    h += '<h1>' + escHtml(R(lang, 'report.title')) + '</h1>';
    h += '<p><b>' + escHtml(R(lang, 'report.question', { text: debate.question || '' })) + '</b></p>';
    h += '<p>' + escHtml(R(lang, 'report.datetime', { text: dateFmt(debate.startedAt || Date.now(), lang) })) + '</p>';
    h += '<p>' + escHtml(R(lang, 'report.scenario', { text: scenarioName })) + '</p>';
    h += '<p>' + escHtml(R(lang, 'report.participants', { text: (debate.participantIds || []).map(nameOf).join(isFa ? '، ' : ', ') })) + '</p>';
    (debate.phases || []).forEach((phase, pi) => {
      h += '<h2>' + escHtml(phase.label || R(lang, 'report.roundFallback', { n: numFmt(pi + 1, lang) })) + '</h2>';
      const round = (debate.answers || {})[pi] || {};
      for (const aiId of debate.participantIds || []) {
        const a = round[aiId];
        h += '<h3>' + escHtml(nameOf(aiId)) + (a && a.edited ? ' ' + escHtml(R(lang, 'report.editedSuffix')) : '') + '</h3>';
        if (a && a.text) {
          for (const p of splitParagraphs(a.text)) h += '<p>' + escHtml(p) + '</p>';
          const stats = answerStatsLine(a, lang);
          if (stats) h += '<p class="answer-stats">' + escHtml(stats) + '</p>';
        } else {
          h += '<p>' + escHtml(R(lang, 'report.noAnswer')) + '</p>';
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
    h += '<h2>' + escHtml(R(lang, 'report.synthTitle')) + '</h2>';
    const excludedNote = excludedNames(debate, lang);
    if (excludedNote) h += '<p class="muted"><i>' + escHtml(excludedNote) + '</i></p>';
    if (synth.text) {
      const modeText = R(lang, synth.mode === 'auto' ? 'main.synthModeAuto' : 'main.synthModeManual');
      h += '<p><b>' + escHtml(R(lang, 'report.synthBy', { name: nameOf(synth.by), mode: modeText })) + '</b></p>';
      for (const p of splitParagraphs(synth.text)) h += '<p>' + escHtml(p) + '</p>';
    } else {
      h += '<p>' + escHtml(R(lang, 'report.synthMissing')) + '</p>';
    }
    h += '<footer><p class="muted">' + escHtml(R(lang, 'report.htmlFooter')) + '</p></footer>';
    h += '</body></html>';
    return h;
  }

  /* Markdown report (v1.0.0): the same content as the transcript, in
   * Markdown — ready to paste into GitHub, Notion or a doc. */
  function buildMarkdown(debate, opts) {
    const o = opts || {};
    const lang = o.reportLang === 'en' ? 'en' : 'fa';
    const scenario = o.scenario || { name: debate.scenarioName || '' };
    const scenarioName = (SC && SC.scenarioField)
      ? SC.scenarioField(scenario, 'name', lang)
      : (scenario.name || debate.scenarioName || '');
    const names = debate.participantNames || {};
    const nameOf = (id) => names[id] || id;
    const trace = buildTraceData(debate, scenario, lang);
    const lines = [];
    lines.push('# ' + R(lang, 'report.title'));
    lines.push('');
    lines.push('**' + R(lang, 'report.question', { text: debate.question || '' }) + '**');
    lines.push(R(lang, 'report.datetime', { text: dateFmt(debate.startedAt || Date.now(), lang) }));
    lines.push(R(lang, 'report.scenario', { text: scenarioName }));
    lines.push(R(lang, 'report.participants', { text: (debate.participantIds || []).map(nameOf).join(lang === 'fa' ? '، ' : ', ') }));
    lines.push('');
    (debate.phases || []).forEach((phase, pi) => {
      lines.push('## ' + (phase.label || R(lang, 'report.roundFallback', { n: numFmt(pi + 1, lang) })));
      lines.push('');
      const round = (debate.answers || {})[pi] || {};
      for (const aiId of debate.participantIds || []) {
        const a = round[aiId];
        lines.push('### ' + nameOf(aiId));
        lines.push('');
        lines.push(a && a.text ? a.text : R(lang, 'report.noAnswer'));
        const stats = answerStatsLine(a, lang);
        if (stats) lines.push('*' + stats + '*');
        lines.push('');
      }
    });
    lines.push('## ' + trace.title);
    lines.push('');
    if (trace.table) {
      lines.push('| ' + trace.table.headers.join(' | ') + ' |');
      lines.push('| ' + trace.table.headers.map(() => '---').join(' | ') + ' |');
      for (const r of trace.table.rows) lines.push('| ' + r.join(' | ') + ' |');
      lines.push('');
    }
    if (trace.paragraphs) for (const p of trace.paragraphs) lines.push(p);
    if (trace.lists) {
      for (const l of trace.lists) {
        lines.push('**' + l.heading + ':**');
        lines.push('');
        for (const item of l.items) lines.push('- ' + item);
        lines.push('');
      }
    }
    const synth = debate.synthesis || {};
    lines.push('## ' + R(lang, 'report.synthTitle'));
    lines.push('');
    const excludedNote = excludedNames(debate, lang);
    if (excludedNote) { lines.push('*' + excludedNote + '*'); lines.push(''); }
    if (synth.text) {
      const modeText = R(lang, synth.mode === 'auto' ? 'main.synthModeAuto' : 'main.synthModeManual');
      lines.push('**' + R(lang, 'report.synthBy', { name: nameOf(synth.by), mode: modeText }) + '**');
      lines.push('');
      lines.push(synth.text);
    } else {
      lines.push(R(lang, 'report.synthMissing'));
    }
    return lines.join('\n');
  }

  /* Plain-text transcript of a finished debate (copy to clipboard).
   * Same content as the Word/print report, without formatting. */
  function buildTranscriptText(debate, opts) {
    const o = opts || {};
    const lang = o.reportLang === 'en' ? 'en' : 'fa';
    const scenario = o.scenario || { name: debate.scenarioName || '' };
    const scenarioName = (SC && SC.scenarioField)
      ? SC.scenarioField(scenario, 'name', lang)
      : (scenario.name || debate.scenarioName || '');
    const names = debate.participantNames || {};
    const nameOf = (id) => names[id] || id;
    const trace = buildTraceData(debate, scenario, lang);
    const lines = [];
    lines.push(R(lang, 'report.title'));
    lines.push(R(lang, 'report.question', { text: debate.question || '' }));
    lines.push(R(lang, 'report.datetime', { text: dateFmt(debate.startedAt || Date.now(), lang) }));
    lines.push(R(lang, 'report.scenario', { text: scenarioName }));
    lines.push(R(lang, 'report.participants', { text: (debate.participantIds || []).map(nameOf).join(lang === 'fa' ? '، ' : ', ') }));
    lines.push('');
    (debate.phases || []).forEach((phase, pi) => {
      lines.push('## ' + (phase.label || R(lang, 'report.roundFallback', { n: numFmt(pi + 1, lang) })));
      const round = (debate.answers || {})[pi] || {};
      for (const aiId of debate.participantIds || []) {
        const a = round[aiId];
        lines.push('### ' + nameOf(aiId));
        lines.push(a && a.text ? a.text : R(lang, 'report.noAnswer'));
        const stats = answerStatsLine(a, lang);
        if (stats) lines.push(stats);
        lines.push('');
      }
    });
    lines.push('## ' + trace.title);
    if (trace.table) {
      lines.push(trace.table.headers.join(' | '));
      for (const r of trace.table.rows) lines.push(r.join(' | '));
    }
    if (trace.paragraphs) for (const p of trace.paragraphs) lines.push(p);
    if (trace.lists) {
      for (const l of trace.lists) {
        lines.push(l.heading + ':');
        for (const item of l.items) lines.push('- ' + item);
      }
    }
    lines.push('');
    const synth = debate.synthesis || {};
    lines.push('## ' + R(lang, 'report.synthTitle'));
    const excludedNote = excludedNames(debate, lang);
    if (excludedNote) lines.push(excludedNote);
    if (synth.text) {
      const modeText = R(lang, synth.mode === 'auto' ? 'main.synthModeAuto' : 'main.synthModeManual');
      lines.push(R(lang, 'report.synthBy', { name: nameOf(synth.by), mode: modeText }));
      lines.push(synth.text);
    } else {
      lines.push(R(lang, 'report.synthMissing'));
    }
    return lines.join('\n');
  }

  /* A debate without the volatile tab/window/job references, for the
   * JSON download. */
  function trimDebateForDownload(debate) {
    if (!debate) return null;
    const out = Object.assign({}, debate);
    delete out.tabs;
    delete out.windows;
    delete out.pendingJobs;
    delete out.resetForNewTopic;
    return out;
  }

  const api = { buildDebateDocx, buildPrintHtml, buildHtmlReport, buildTraceData, buildTranscriptText, buildMarkdown, trimDebateForDownload, faDateTime, isolateLatin, splitKeptDropped };
  if (typeof window !== 'undefined') window.CouncilExport = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
