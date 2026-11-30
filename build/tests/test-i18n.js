/* Unit tests for bilingual (fa/en) support.
 * Run: node tests/test-i18n.js  (from build/)
 * Also builds sample English + Persian .docx files with the real export
 * code and writes them to /tmp for python-docx verification.
 */
const assert = require('assert');
const fs = require('fs');
const docxLib = require('docx');
const I18N = require('../../i18n.js');
const S = require('../../scenarios.js');
const exp = require('../../export.js');

let n = 0;
function check(cond, label) {
  n++;
  assert.ok(cond, label);
  console.log('ok', n, '-', label);
}

/* 1. Dictionary parity: every fa key exists in en and vice versa. */
const faKeys = Object.keys(I18N.STRINGS.fa).sort();
const enKeys = Object.keys(I18N.STRINGS.en).sort();
const missingInEn = faKeys.filter((k) => !(k in I18N.STRINGS.en));
const missingInFa = enKeys.filter((k) => !(k in I18N.STRINGS.fa));
check(missingInEn.length === 0, 'no fa keys missing in en' + (missingInEn.length ? ': ' + missingInEn.join(', ') : ''));
check(missingInFa.length === 0, 'no en keys missing in fa' + (missingInFa.length ? ': ' + missingInFa.join(', ') : ''));
check(faKeys.length > 100, 'dictionary is complete (' + faKeys.length + ' keys per language)');

/* No empty translations. */
const emptyFa = faKeys.filter((k) => !String(I18N.STRINGS.fa[k]).trim());
const emptyEn = enKeys.filter((k) => !String(I18N.STRINGS.en[k]).trim());
check(emptyFa.length === 0, 'no empty fa strings');
check(emptyEn.length === 0, 'no empty en strings' + (emptyEn.length ? ': ' + emptyEn.join(', ') : ''));

/* 2. Language default is fa. */
check(I18N.DEFAULT_LANG === 'fa', 'default language is fa');
check(I18N.normLang() === 'fa', 'normLang() defaults to fa');
check(I18N.normLang('en') === 'en', 'normLang(en) is en');
check(I18N.t('fa', 'menu.language') === 'زبان', 'fa menu.language');
check(I18N.t('en', 'menu.language') === 'Language', 'en menu.language');

/* 3. Every scenario has round/synthesis prompt templates in both languages. */
for (const s of S.DEFAULT_SCENARIOS) {
  for (const lang of ['fa', 'en']) {
    const opening = S.scenarioTemplate(s, 'openingTemplate', lang);
    const first = S.scenarioRespond(s, 'first', lang);
    const rest = S.scenarioRespond(s, 'rest', lang);
    const synth = S.scenarioTemplate(s, 'synthesisTemplate', lang);
    check(opening.length > 20, s.id + ': ' + lang + ' opening template');
    check(first.length > 10, s.id + ': ' + lang + ' respond-first template');
    check(rest.length > 10, s.id + ': ' + lang + ' respond-rest template');
    check(synth.length > 20, s.id + ': ' + lang + ' synthesis template');
    check(opening.includes('{question}'), s.id + ': ' + lang + ' opening has {question}');
    check(synth.includes('{transcript}'), s.id + ': ' + lang + ' synthesis has {transcript}');
  }
  const openingEn = S.buildOpeningPrompt(s, 'QUESTION?', 'en');
  check(openingEn.includes('QUESTION?'), s.id + ': en opening prompt contains question');
  check(!/[\u0600-\u06FF]/.test(openingEn), s.id + ': en opening prompt has no Persian letters');
  const synthEn = S.buildSynthesisPrompt(s, 'QUESTION?', 'TRANSCRIPT', 'en');
  check(synthEn.includes('QUESTION?') && synthEn.includes('TRANSCRIPT'), s.id + ': en synthesis prompt built');
  const nameEn = S.scenarioField(s, 'name', 'en');
  check(nameEn && nameEn !== S.scenarioField(s, 'name', 'fa'), s.id + ': en name differs from fa name');
}

/* Phase labels in both languages. */
const phasesFa = S.buildPhaseList(S.getDefaultScenario('critique'), 2, 'fa');
const phasesEn = S.buildPhaseList(S.getDefaultScenario('critique'), 2, 'en');
check(phasesFa[0].label.indexOf('دور ۱') === 0, 'fa phase label');
check(phasesEn[0].label === 'Round 1 — Independent answers', 'en phase label');
check(phasesEn.length === 3, 'en phase count matches');

/* Anonymous labels in English. */
const anonEn = S.formatOthers([{ aiId: 'a', name: 'ChatGPT', text: 'x' }], true, 'en');
check(anonEn.includes('AI 1') && !anonEn.includes('ChatGPT'), 'en anonymous hides names');

/* English claim/assumption extraction. */
const claimsEn = S.extractClaimRows('Solar panels cut the bill to zero | True | Utility bill\nFurnace payback is 2 years | Unclear | Needs checking');
check(claimsEn.length === 2 && claimsEn[0].status === 'True', 'en claim rows extracted');
const asmEn = S.extractAssumptionLines('Normal text\nAssumption: the furnace runs on gas\nAssumption: power is cheap');
check(asmEn.length === 2, 'en assumption lines extracted');

/* 4. errText translates stored Persian errors into English. */
check(I18N.errText({ error: 'دکمه ارسال پیدا نشد' }, 'en') === 'Message box not found', 'errText translates no-input to en');
check(I18N.errText({ error: 'دکمه ارسال پیدا نشد' }, 'fa') === 'کادر پیام پیدا نشد', 'errText keeps fa text in fa');
check(I18N.errText({ errorKey: 'timeout' }, 'en') === 'No reply received (timed out)', 'errText resolves errorKey');
check(I18N.errText({ errorKey: 'send-failed' }, 'en') === 'Message could not be sent', 'errText resolves send-failed');
check(I18N.errText({ errorKey: 'send-failed' }, 'fa') === 'پیام ارسال نشد', 'errText resolves send-failed in fa');
check(I18N.errText({ error: 'err.wrong-tab', errorParams: { url: 'https://example.com/login' } }, 'en').indexOf('https://example.com/login') !== -1, 'errText fills wrong-tab url');
check(I18N.errText({ error: 'err.notReady', errorParams: { names: 'ChatGPT, Claude' } }, 'en').indexOf('ChatGPT') !== -1, 'errText fills errorParams');
check(I18N.errText({ error: 'خطای داخلی: boom' }, 'en') === 'Internal error: boom', 'errText maps internal-error prefix');

/* 5. Blank templates exist in both languages. */
for (const lang of ['fa', 'en']) {
  const b = S.getBlankTemplates(lang);
  check(b.openingTemplate.includes('{question}'), 'blank ' + lang + ' opening has {question}');
  check(b.synthesisTemplate.includes('{transcript}'), 'blank ' + lang + ' synthesis has {transcript}');
}

/* 6. Build sample .docx files in both languages with the real export code. */
function sampleDebate(lang, scenarioId, synthText) {
  const fa = lang === 'fa';
  return {
    question: fa
      ? 'برای کاهش هزینه انرژی در یک کارخانه فولاد، کدام راه بهتر است: بهینه‌سازی کوره یا نصب پنل خورشیدی؟'
      : 'To cut energy costs at a steel plant, which is better: optimising the furnace or installing solar panels?',
    scenarioId,
    scenarioName: S.scenarioField(S.getDefaultScenario(scenarioId), 'name', lang),
    participantIds: ['chatgpt', 'claude', 'gemini'],
    participantNames: { chatgpt: 'ChatGPT', claude: 'Claude', gemini: 'Gemini' },
    startedAt: Date.now(),
    phases: S.buildPhaseList(S.getDefaultScenario(scenarioId), 2, lang),
    answers: {
      0: {
        chatgpt: {
          text: fa
            ? 'بهینه‌سازی کوره بهتر است چون بازگشت سرمایه آن ۲ ساله است و مصرف گاز را ۱۵ درصد کم می‌کند. پنل خورشیدی برای برق مفید است ولی کوره بیشترین سهم مصرف را دارد.'
            : 'Optimising the furnace is better: payback is 2 years and it cuts gas use by 15%. Solar panels help with electricity, but the furnace is the biggest energy user.',
          chars: 150, durationMs: 12000, status: 'done'
        },
        claude: {
          text: fa
            ? 'نصب پنل خورشیدی در بلندمدت بهتر است؛ هزینه برق را صفر می‌کند و با Net Metering درآمد هم دارد.'
            : 'Installing solar panels is better in the long run; it brings the electricity bill to zero and earns money with Net Metering.',
          chars: 130, durationMs: 15000, status: 'done'
        },
        gemini: {
          text: fa
            ? 'ترکیب هر دو بهترین است: اول بهینه‌سازی کوره، بعد پنل خورشیدی.'
            : 'A combination is best: optimise the furnace first, then add solar panels.',
          chars: 90, durationMs: 9000, status: 'done'
        }
      },
      1: {
        chatgpt: {
          text: fa
            ? 'فرض: پنل خورشیدی برق کوره را تامین می‌کند — این فرض غلط است؛ کوره با گاز کار می‌کند.'
            : 'Assumption: solar panels power the furnace — this is wrong; the furnace runs on gas.',
          chars: 110, durationMs: 11000, status: 'done'
        },
        claude: {
          text: fa
            ? 'پنل خورشیدی هزینه برق را صفر می‌کند | درست | قبض برق کارخانه'
            : 'Solar panels bring the electricity bill to zero | True | Plant electricity bill',
          chars: 120, durationMs: 13000, status: 'done'
        },
        gemini: {
          text: fa ? 'با نقدها موافقم؛ اولویت اول کوره است.' : 'I agree with the critique; the furnace comes first.',
          chars: 80, durationMs: 8000, status: 'done'
        }
      }
    },
    synthesis: { by: 'claude', mode: 'auto', text: synthText, status: 'done' }
  };
}

async function main() {
  const jobs = [
    ['en', 'critique',
      'Strongest arguments:\n- Optimising the furnace pays back fast.\n- The furnace is the biggest energy user.\nRejected arguments:\n- Solar panels power the furnace.\n\nFinal opinion: furnace first, then solar panels.',
      '/tmp/i18n-english-critique.docx'],
    ['en', 'factcheck',
      'Corrected answer: optimise the furnace first.\nSolar panels bring the electricity bill to zero | True | Plant electricity bill\nFurnace payback is 2 years | Unclear | Needs checking',
      '/tmp/i18n-english-factcheck.docx'],
    ['fa', 'critique',
      'استدلال‌های باقی‌مانده:\n- بهینه‌سازی کوره بازگشت سرمایه سریع دارد.\nاستدلال‌های ردشده:\n- پنل خورشیدی برق کوره را تامین می‌کند.\n\nنظر نهایی: اول کوره، بعد پنل خورشیدی.',
      '/tmp/i18n-persian-critique.docx']
  ];
  for (const [lang, scenarioId, synthText, out] of jobs) {
    const debate = sampleDebate(lang, scenarioId, synthText);
    const scenario = S.getDefaultScenario(scenarioId);
    const blob = await exp.buildDebateDocx(debate, {
      docxLib,
      settings: { font: 'B Nazanin' },
      scenario,
      reportLang: lang
    });
    const buf = Buffer.from(await blob.arrayBuffer());
    fs.writeFileSync(out, buf);
    console.log('wrote', out, buf.length, 'bytes');
    check(buf.slice(0, 2).toString() === 'PK', out + ' is a zip/docx');
  }
  console.log('I18N OK —', n, 'checks');
}

main().catch((e) => { console.error('I18N FAILED:', e); process.exit(1); });
