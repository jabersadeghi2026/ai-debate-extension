/* scenarios.js — the 4 pre-built debate scenarios + custom-scenario support.
 *
 * Classic script (global `SCENARIOS` helpers). Node-safe: exports via
 * module.exports when available, so the prompt-building logic can be tested.
 *
 * A scenario record is pure data (JSON-serialisable) so the user can edit
 * every prompt in settings, save it to chrome.storage.local, and export or
 * import all scenarios as JSON. Placeholders in templates:
 *   {question}  the user's topic/question
 *   {own}       this AI's own previous answer
 *   {others}    the other AIs' answers, formatted with names (or anonymous
 *               labels when the scenario is anonymous)
 *   {transcript} the full debate text, for the synthesiser
 *
 * Round model: every debate starts with 1 opening round (independent
 * answers) and then N respond rounds. N defaults per scenario
 * (defaultRespondRounds) and can be overridden per run (1..3) without
 * changing the saved scenario. The first respond round uses
 * respondTemplates.first, later respond rounds use respondTemplates.rest.
 */

const DEFAULT_SCENARIOS = [
  {
    id: 'brainstorm',
    name: 'بارش افکار',
    description: 'ایده‌های متنوع بدون نقد، بعد ترکیب و گسترش ایده‌های یکدیگر',
    defaultRespondRounds: 1,
    anonymous: false,
    outputFormat: 'دسته‌بندی ایده‌ها، بهترین ایده‌ها با دلیل، ترکیب‌های پیشنهادی',
    openingTemplate:
      'برای این موضوع تا جایی که می‌توانی ایده‌های متنوع و خلاقانه بده؛ بدون نقد کردن و بدون محدود کردن خودت. هر ایده را در یک خط جدا بنویس.\nموضوع: {question}',
    respondTemplates: {
      first:
        'ایده‌های بقیه را بخوان. ایده‌های خودت را با آن‌ها ترکیب کن، ایده‌های جدید بساز و ایده‌های ضعیف را کنار بگذار.\nایده‌های خودت در دور قبل:\n{own}\n\nایده‌های بقیه:\n{others}',
      rest:
        'ایده‌های بقیه را بخوان. ایده‌های خودت را با آن‌ها ترکیب کن، ایده‌های جدید بساز و ایده‌های ضعیف را کنار بگذار.\nایده‌های خودت در دور قبل:\n{own}\n\nایده‌های بقیه:\n{others}'
    },
    synthesisTemplate:
      'تو جمع‌بندی‌کننده این بارش افکار هستی.\nموضوع: {question}\n\nمتن کامل گفت‌وگو:\n{transcript}\n\nیک جمع‌بندی نهایی بنویس: ایده‌ها را در چند دسته موضوعی مرتب کن، بهترین ایده‌ها را با دلیل انتخاب کن، و ترکیب‌های قوی ایده‌ها را پیشنهاد بده.',
    traceKind: 'brainstorm',
    builtin: true
  },
  {
    id: 'critique',
    name: 'نقد',
    description: 'مناظره کلاسیک: جواب مستقل، دو دور نقد و دفاع متقابل، جمع‌بندی',
    defaultRespondRounds: 2,
    anonymous: false,
    outputFormat: 'قوی‌ترین استدلال‌ها، موارد توافق، اختلاف‌های باقی‌مانده، نظر نهایی',
    openingTemplate:
      'به این سوال یا موضوع، پاسخ مستقل و مستدل بده و دلیل‌هایت را بگو.\nموضوع: {question}',
    respondTemplates: {
      first:
        'جواب‌های بقیه را نقد کن: نقاط ضعف، اشتباه‌ها و فرض‌های غلطشان را بگو و از جواب خودت دفاع کن.\nجواب خودت:\n{own}\n\nجواب بقیه:\n{others}',
      rest:
        'دوباره جواب‌های بقیه را نقد کن: به نقدهایی که به تو شد پاسخ بده، اشتباه‌های باقی‌مانده را بگو و جوابت را اصلاح کن.\nجواب خودت:\n{own}\n\nجواب بقیه:\n{others}'
    },
    synthesisTemplate:
      'تو جمع‌بندی‌کننده این مناظره هستی.\nموضوع: {question}\n\nمتن کامل مناظره:\n{transcript}\n\nیک جمع‌بندی نهایی بنویس شامل: قوی‌ترین استدلال‌ها، موارد توافق، موارد اختلاف باقی‌مانده، و نظر نهایی تو.',
    traceKind: 'critique',
    builtin: true
  },
  {
    id: 'deep',
    name: 'تحلیل عمیق',
    description: 'تحلیل مستقل با فرض‌ها و ریسک‌ها، بعد به چالش کشیدن فرض‌ها و اصلاح',
    defaultRespondRounds: 2,
    anonymous: false,
    outputFormat: 'گزارش ساخت‌یافته: خلاصه، یافته‌های کلیدی، فرض‌های به چالش کشیده‌شده، ریسک‌ها، توصیه‌ها',
    openingTemplate:
      'این موضوع را عمیق تحلیل کن: فرض‌های اصلی، مزایا و معایب، ریسک‌ها و نکات کلیدی را بگو.\nموضوع: {question}',
    respondTemplates: {
      first:
        'فرض‌های بقیه را به چالش بکش و نقاط کور تحلیلشان را پیدا کن. هر فرض به چالش کشیده‌شده را در یک خط جدا با شروع «فرض:» بنویس.\nتحلیل خودت:\n{own}\n\nتحلیل بقیه:\n{others}',
      rest:
        'با توجه به نقدهایی که به تحلیلت شد، تحلیل خودت را اصلاح و کامل کن.\nنقدها:\n{others}\n\nتحلیل خودت:\n{own}'
    },
    synthesisTemplate:
      'تو جمع‌بندی‌کننده این تحلیل عمیق هستی.\nموضوع: {question}\n\nمتن کامل گفت‌وگو:\n{transcript}\n\nیک گزارش ساخت‌یافته بنویس شامل: خلاصه، یافته‌های کلیدی، فرض‌های به چالش کشیده‌شده، ریسک‌ها و توصیه‌ها.',
    traceKind: 'deep',
    builtin: true
  },
  {
    id: 'factcheck',
    name: 'حقیقت‌یابی',
    description: 'جواب با ادعاها، راستی‌آزمایی ادعاها، اصلاح جواب‌ها، جدول ادعاها',
    defaultRespondRounds: 2,
    anonymous: false,
    outputFormat: 'پاسخ درست‌شده به سوال + جدول ادعا | درست / غلط / نامشخص | منبع',
    openingTemplate:
      'به این سوال پاسخ بده و ادعاهای مهم خودت را مشخص کن؛ هر ادعای مهم را در یک خط جدا بنویس.\nموضوع: {question}',
    respondTemplates: {
      first:
        'ادعاهای بقیه را بررسی کن و بگو کدام درست، کدام غلط و کدام نامشخص است. اگر به جستجو دسترسی داری، جستجو کن. نتیجه را به این صورت بنویس، هر ادعا در یک خط جدا:\nادعا | درست / غلط / نامشخص | منبع\n\nجواب خودت:\n{own}\n\nجواب بقیه:\n{others}',
      rest:
        'با توجه به نتیجه راستی‌آزمایی، جوابت را اصلاح کن و ادعاهای غلط را حذف یا درست کن.\nنتیجه راستی‌آزمایی:\n{others}\n\nجواب خودت:\n{own}'
    },
    synthesisTemplate:
      'تو جمع‌بندی‌کننده این راستی‌آزمایی هستی.\nموضوع: {question}\n\nمتن کامل گفت‌وگو:\n{transcript}\n\nیک جمع‌بندی نهایی بنویس شامل: پاسخ درست‌شده به سوال، و جدول ادعاها که در هر خط به این صورت باشد:\nادعا | درست / غلط / نامشخص | منبع',
    traceKind: 'factcheck',
    builtin: true
  }
];

const SCENARIO_LIMITS = { minRespondRounds: 1, maxRespondRounds: 3, minParticipants: 2, maxParticipants: 4 };

function cloneScenarios(list) {
  return JSON.parse(JSON.stringify(list || DEFAULT_SCENARIOS));
}

function getDefaultScenario(id) {
  const found = DEFAULT_SCENARIOS.find((s) => s.id === id);
  return found ? JSON.parse(JSON.stringify(found)) : null;
}

function fillTemplate(tpl, data) {
  let out = String(tpl || '');
  for (const key of Object.keys(data || {})) {
    out = out.split('{' + key + '}').join(String(data[key] == null ? '' : data[key]));
  }
  return out;
}

/* Format other AIs' answers for a prompt. When anonymous, real names are
 * replaced with numbered labels so nobody knows who wrote what. */
function faDigit(n) {
  return String(n).replace(/[0-9]/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[+d]);
}

function formatOthers(answers, anonymous) {
  return (answers || [])
    .map((a, i) => {
      const label = anonymous ? 'هوش مصنوعی ' + faDigit(i + 1) : a.name;
      return '«' + label + '»:\n' + (a.text || '');
    })
    .join('\n\n');
}

function buildOpeningPrompt(scenario, question) {
  return fillTemplate(scenario.openingTemplate, { question });
}

function buildRespondPrompt(scenario, respondIndex, data) {
  const tpl = respondIndex === 0
    ? scenario.respondTemplates.first
    : scenario.respondTemplates.rest;
  return fillTemplate(tpl, {
    question: data.question,
    own: data.own,
    others: formatOthers(data.others, !!scenario.anonymous)
  });
}

function buildSynthesisPrompt(scenario, question, transcript) {
  return fillTemplate(scenario.synthesisTemplate, { question, transcript });
}

/* Build the full debate transcript (for the synthesiser and for export).
 * transcript format: [دور ۱ — جواب مستقل] «نام»: متن ... */
function buildTranscript(debate) {
  const lines = [];
  const phases = debate.phases || [];
  const answers = debate.answers || {};
  phases.forEach((phase, pi) => {
    lines.push('[' + phase.label + ']');
    const round = answers[pi] || {};
    for (const aiId of debate.participantIds || []) {
      const a = round[aiId];
      if (!a || !a.text) continue;
      const name = (debate.participantNames && debate.participantNames[aiId]) || aiId;
      lines.push('«' + name + '»:\n' + a.text);
    }
    lines.push('');
  });
  return lines.join('\n');
}

/* Phase labels for a run, given the scenario and the respond-round count. */
function buildPhaseList(scenario, respondRounds) {
  const phases = [{ id: 'opening', kind: 'opening', label: 'دور ۱ — جواب مستقل' }];
  const n = Math.max(SCENARIO_LIMITS.minRespondRounds,
    Math.min(SCENARIO_LIMITS.maxRespondRounds, respondRounds || scenario.defaultRespondRounds));
  for (let i = 0; i < n; i++) {
    phases.push({ id: 'respond' + i, kind: 'respond', respondIndex: i, label: 'دور ' + (i + 2) + ' — پاسخ و نقد' });
  }
  return phases;
}

/* --- Trace extraction helpers (used by the Word export) --- */

/* Lines of the form: claim | درست/غلط/نامشخص | source.
 * Header rows (claim literally «ادعا») and lines whose middle field is not
 * a verdict are skipped. */
function extractClaimRows(text) {
  const rows = [];
  for (const raw of String(text || '').split('\n')) {
    const line = raw.trim().replace(/^[-•\s]+/, '');
    if (!line.includes('|')) continue;
    const parts = line.split('|').map((s) => s.trim()).filter(Boolean);
    if (parts.length < 3) continue;
    if (parts[0] === 'ادعا') continue;
    if (!/درست|غلط|نامشخص/.test(parts[1])) continue;
    rows.push({ claim: parts[0], status: parts[1], source: parts.slice(2).join(' | ') });
  }
  return rows;
}

/* Lines starting with «فرض:» (deep-analysis challenge round). */
function extractAssumptionLines(text) {
  const out = [];
  for (const raw of String(text || '').split('\n')) {
    const line = raw.trim();
    if (line.startsWith('فرض:') || line.startsWith('فرض :')) out.push(line);
  }
  return out;
}

function validateScenario(s) {
  if (!s || typeof s !== 'object') return 'سناریو معتبر نیست';
  if (!s.id || !s.name) return 'نام و شناسه سناریو لازم است';
  if (!s.openingTemplate) return 'متن دستور دور اول لازم است';
  if (!s.respondTemplates || !s.respondTemplates.first || !s.respondTemplates.rest) return 'متن دستور دورهای پاسخ لازم است';
  if (!s.synthesisTemplate) return 'متن دستور جمع‌بندی لازم است';
  if (!(s.defaultRespondRounds >= 1 && s.defaultRespondRounds <= 3)) return 'تعداد دورها باید بین ۱ تا ۳ باشد';
  return null;
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    DEFAULT_SCENARIOS,
    SCENARIO_LIMITS,
    cloneScenarios,
    getDefaultScenario,
    fillTemplate,
    formatOthers,
    buildOpeningPrompt,
    buildRespondPrompt,
    buildSynthesisPrompt,
    buildTranscript,
    buildPhaseList,
    extractClaimRows,
    extractAssumptionLines,
    validateScenario
  };
}
