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
 * Bilingual: the flat fields (name, description, outputFormat,
 * openingTemplate, respondTemplates, synthesisTemplate) are the Persian
 * text. The optional `en` sub-object holds the same fields in English.
 * All builders take a `lang` argument ('fa' default, 'en' for English);
 * when a record has no English text, the Persian text is used (fallback).
 *
 * Round model: every debate starts with 1 opening round (independent
 * answers) and then N respond rounds. N defaults per scenario
 * (defaultRespondRounds) and can be overridden per run (1..3) without
 * changing the saved scenario. The first respond round uses
 * respondTemplates.first, later respond rounds use respondTemplates.rest.
 */

/* Default "output instructions" appended to every content prompt sent to
 * the models (opening, respond, synthesis — never the vote). They tell the
 * model to keep Persian readable when English words appear inside Persian
 * sentences, and to answer briefly in plain text (no tables, special
 * formatting or files) so the answer can be copied into another model.
 * Stored per language in settings.outputInstructions; when the setting is
 * absent the defaults below apply, when the user empties a text nothing is
 * appended for that language. */
const DEFAULT_OUTPUT_INSTRUCTIONS = {
  fa: 'اگر جوابت فارسی است و کلمه یا عبارت انگلیسی داخل جمله فارسی می‌آید، آن را طوری بنویس که خوانایی متن به‌هم نریزد: کلمه انگلیسی را با فاصله از کلمات فارسی جدا کن و داخل گیومه «» بگذار؛ عدد و تاریخ را هم یکدست بنویس. جواب را کوتاه و فقط مرتبط با سوال بنویس؛ جدول، قالب‌بندی خاص، تیتر و بخش‌بندی اضافه و فایل تولید نکن؛ متن ساده بنویس تا وقتی در مدل دیگری کپی می‌شود، قابل‌استفاده باشد.',
  en: 'If your answer is in Persian and contains English words inside Persian sentences, keep the text readable: separate each English word from the Persian words with spaces and put it in «» quotes; write numbers and dates consistently. Answer briefly and only what is relevant; no tables, no special formatting, no headings or extra sections, and no files — plain text only, so it can be copied into another model.'
};

/* Resolve the output instruction for a debate language from the stored
 * setting ({fa, en}). A stored string wins — even an empty one (the user
 * emptied it: append nothing). A missing language falls back to default. */
function outputInstructionFor(lang, stored) {
  const l = lang === 'en' ? 'en' : 'fa';
  if (stored && typeof stored[l] === 'string') return stored[l];
  return DEFAULT_OUTPUT_INSTRUCTIONS[l] || '';
}

/* Append an output instruction to a built prompt; empty/blank adds nothing. */
function appendOutputInstruction(prompt, instruction) {
  const instr = String(instruction || '').trim();
  if (!instr) return prompt;
  return prompt + '\n\n' + instr;
}

/* Answer-length instructions (v1.0.0): appended after the output
 * instruction when the user picks short/long in the output settings.
 * 'medium' (the default) adds nothing, so earlier behaviour is unchanged. */
const LENGTH_INSTRUCTIONS = {
  short: {
    fa: 'جواب را خیلی کوتاه و خلاصه بده (حدود ۱۰۰ تا ۱۵۰ کلمه).',
    en: 'Answer very briefly and concisely (about 100 to 150 words).'
  },
  long: {
    fa: 'جواب را کامل و مفصل بده و همه جوانب مهم را پوشش بده.',
    en: 'Answer fully and in detail, covering all the important aspects.'
  }
};

/* Typical answer size (chars) assumed by the pre-start estimate, per
 * length setting. Only used for the estimate — never sent to a model. */
const LENGTH_ANSWER_CHARS = { short: 500, medium: 1500, long: 3500 };

function lengthInstructionFor(lang, length) {
  const l = lang === 'en' ? 'en' : 'fa';
  if (length === 'short') return LENGTH_INSTRUCTIONS.short[l];
  if (length === 'long') return LENGTH_INSTRUCTIONS.long[l];
  return '';
}

/* Pre-start usage estimate (v1.0.0): how much text a debate will send,
 * before it starts. Prompt templates are measured for real (with the
 * question substituted); answers that do not exist yet are estimated
 * from the length setting, and the synthesis transcript from those
 * estimates. Returns { chars, messages, perModel, synthChars,
 * synthMessages }. It is an estimate, not a promise. */
function estimateDebate(opts) {
  const o = opts || {};
  const scenario = o.scenario;
  const question = o.question || '';
  const lang = o.lang === 'en' ? 'en' : 'fa';
  const ids = Array.isArray(o.participantIds) ? o.participantIds : [];
  const length = (o.length === 'short' || o.length === 'long') ? o.length : 'medium';
  const avgAnswer = LENGTH_ANSWER_CHARS[length];
  const combined = appendOutputInstruction(o.outputInstruction || '', o.lengthInstruction || '');
  const rounds = Math.max(0, Math.min(3, o.respondRounds == null ? ((scenario && scenario.defaultRespondRounds) || 1) : o.respondRounds));
  const perModel = {};
  let chars = 0;
  for (const id of ids) {
    let modelChars = 0;
    modelChars += buildOpeningPrompt(scenario, question, lang, combined).length;
    const others = ids.filter((x) => x !== id).map((x) => ({ aiId: x, name: x, text: 'x'.repeat(avgAnswer) }));
    for (let r = 0; r < rounds; r++) {
      modelChars += buildRespondPrompt(scenario, r, { question, own: 'x'.repeat(avgAnswer), others }, lang, combined).length;
    }
    perModel[id] = modelChars;
    chars += modelChars;
  }
  let messages = ids.length * (1 + rounds);
  let synthChars = 0;
  let synthMessages = 0;
  if (ids.length) {
    const transcriptChars = ids.length * (1 + rounds) * avgAnswer;
    const synthPrompt = buildSynthesisPrompt(scenario, question, 'x'.repeat(transcriptChars), lang, combined);
    synthChars = synthPrompt.length;
    const chunkChars = Math.max(1000, o.chunkChars || 3000);
    synthMessages = Math.max(1, Math.ceil(transcriptChars / chunkChars)) + 1;
    if (o.synthesizer === 'auto' && ids.length >= 2) {
      // Peer vote: each participant reads the last round (truncated
      // to 1500 chars per answer, as the vote prompt does) and votes.
      chars += ids.length * (200 + ids.length * 1500);
      messages += ids.length;
    }
    chars += synthChars;
    messages += synthMessages;
  }
  return { chars, messages, perModel, synthChars, synthMessages };
}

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
    builtin: true,
    en: {
      name: 'Brainstorming',
      description: 'Diverse ideas without criticism, then combining and expanding each other’s ideas',
      outputFormat: 'Ideas grouped into themes, best ideas with reasons, suggested combinations',
      openingTemplate:
        'Give as many diverse and creative ideas as you can for this topic; do not criticise and do not hold back. Write each idea on its own line.\nTopic: {question}',
      respondTemplates: {
        first:
          'Read the others’ ideas. Combine your ideas with theirs, create new ideas, and drop the weak ones.\nYour ideas from the previous round:\n{own}\n\nThe others’ ideas:\n{others}',
        rest:
          'Read the others’ ideas. Combine your ideas with theirs, create new ideas, and drop the weak ones.\nYour ideas from the previous round:\n{own}\n\nThe others’ ideas:\n{others}'
      },
      synthesisTemplate:
        'You are the synthesiser of this brainstorming session.\nTopic: {question}\n\nFull conversation:\n{transcript}\n\nWrite a final synthesis: group the ideas into a few themes, choose the best ideas with reasons, and suggest strong combinations of ideas.'
    }
  },
  {
    id: 'critique',
    name: 'نقد',
    description: 'مناظره کلاسیک: جواب مستقل، یک دور نقد و دفاع متقابل، جمع‌بندی',
    defaultRespondRounds: 1,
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
    builtin: true,
    en: {
      name: 'Critique',
      description: 'Classic debate: independent answers, one round of critique and defence, synthesis',
      outputFormat: 'Strongest arguments, points of agreement, remaining disagreements, final opinion',
      openingTemplate:
        'Give an independent, well-reasoned answer to this question or topic, and explain your reasons.\nTopic: {question}',
      respondTemplates: {
        first:
          'Critique the others’ answers: point out their weaknesses, mistakes and wrong assumptions, and defend your own answer.\nYour answer:\n{own}\n\nThe others’ answers:\n{others}',
        rest:
          'Critique the others’ answers again: reply to the criticism aimed at you, point out the remaining mistakes, and revise your answer.\nYour answer:\n{own}\n\nThe others’ answers:\n{others}'
      },
      synthesisTemplate:
        'You are the synthesiser of this debate.\nTopic: {question}\n\nFull debate:\n{transcript}\n\nWrite a final synthesis covering: the strongest arguments, points of agreement, remaining disagreements, and your final opinion.'
    }
  },
  {
    id: 'deep',
    name: 'تحلیل عمیق',
    description: 'تحلیل مستقل با فرض‌ها و ریسک‌ها، بعد به چالش کشیدن فرض‌ها و اصلاح',
    defaultRespondRounds: 1,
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
    builtin: true,
    en: {
      name: 'Deep analysis',
      description: 'Independent analysis with assumptions and risks, then challenging assumptions and revising',
      outputFormat: 'Structured report: summary, key findings, challenged assumptions, risks, recommendations',
      openingTemplate:
        'Analyse this topic in depth: state the main assumptions, advantages and disadvantages, risks and key points.\nTopic: {question}',
      respondTemplates: {
        first:
          'Challenge the others’ assumptions and find the blind spots in their analysis. Write each challenged assumption on its own line starting with "Assumption:".\nYour analysis:\n{own}\n\nThe others’ analysis:\n{others}',
        rest:
          'Given the criticism of your analysis, revise and complete your analysis.\nCriticism:\n{others}\n\nYour analysis:\n{own}'
      },
      synthesisTemplate:
        'You are the synthesiser of this deep analysis.\nTopic: {question}\n\nFull conversation:\n{transcript}\n\nWrite a structured report covering: summary, key findings, challenged assumptions, risks and recommendations.'
    }
  },
  {
    id: 'factcheck',
    name: 'حقیقت‌یابی',
    description: 'جواب با ادعاها، راستی‌آزمایی ادعاها، اصلاح جواب‌ها، جدول ادعاها',
    defaultRespondRounds: 1,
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
    builtin: true,
    en: {
      name: 'Fact-checking',
      description: 'Answers with claims, verifying the claims, revising answers, claim table',
      outputFormat: 'Corrected answer to the question + claim table: claim | true / false / unclear | source',
      openingTemplate:
        'Answer this question and mark your important claims; write each important claim on its own line.\nTopic: {question}',
      respondTemplates: {
        first:
          'Check the others’ claims and say which are true, which are false and which are unclear. If you have access to search, search. Write the result in this format, one claim per line:\nClaim | True / False / Unclear | Source\n\nYour answer:\n{own}\n\nThe others’ answers:\n{others}',
        rest:
          'Given the verification result, revise your answer and remove or correct the false claims.\nVerification result:\n{others}\n\nYour answer:\n{own}'
      },
      synthesisTemplate:
        'You are the synthesiser of this fact-check.\nTopic: {question}\n\nFull conversation:\n{transcript}\n\nWrite a final synthesis covering: the corrected answer to the question, and a claim table with one line per claim in this format:\nClaim | True / False / Unclear | Source'
    }
  }
];

const SCENARIO_LIMITS = { minRespondRounds: 1, maxRespondRounds: 3, minParticipants: 2, maxParticipants: 4 };

/* Blank templates for a user-created custom scenario, in both languages. */
const BLANK_TEMPLATES = {
  fa: {
    openingTemplate: 'به این سوال پاسخ مستقل بده.\nموضوع: {question}',
    respondTemplates: {
      first: 'جواب‌های بقیه را نقد کن.\nجواب خودت:\n{own}\n\nجواب بقیه:\n{others}',
      rest: 'دوباره جواب‌های بقیه را نقد کن.\nجواب خودت:\n{own}\n\nجواب بقیه:\n{others}'
    },
    synthesisTemplate: 'تو جمع‌بندی‌کننده هستی.\nموضوع: {question}\n\nمتن کامل گفت‌وگو:\n{transcript}\n\nیک جمع‌بندی نهایی بنویس.'
  },
  en: {
    openingTemplate: 'Give an independent answer to this question.\nTopic: {question}',
    respondTemplates: {
      first: 'Critique the others’ answers.\nYour answer:\n{own}\n\nThe others’ answers:\n{others}',
      rest: 'Critique the others’ answers again.\nYour answer:\n{own}\n\nThe others’ answers:\n{others}'
    },
    synthesisTemplate: 'You are the synthesiser.\nTopic: {question}\n\nFull conversation:\n{transcript}\n\nWrite a final synthesis.'
  }
};

function getBlankTemplates(lang) {
  return JSON.parse(JSON.stringify(BLANK_TEMPLATES[lang === 'en' ? 'en' : 'fa']));
}

function cloneScenarios(list) {
  return JSON.parse(JSON.stringify(list || DEFAULT_SCENARIOS));
}

function getDefaultScenario(id) {
  const found = DEFAULT_SCENARIOS.find((s) => s.id === id);
  return found ? JSON.parse(JSON.stringify(found)) : null;
}

/* --- Bilingual field access (fa fields are the flat record; en lives in
 * the optional `en` sub-object; missing English falls back to Persian). --- */

function scenarioField(s, field, lang) {
  if (!s) return '';
  if (lang === 'en' && s.en && s.en[field] !== undefined && s.en[field] !== '') return s.en[field];
  return s[field] || '';
}

function scenarioTemplate(s, field, lang) {
  return scenarioField(s, field, lang);
}

function scenarioRespond(s, which, lang) {
  if (lang === 'en' && s && s.en && s.en.respondTemplates && s.en.respondTemplates[which]) {
    return s.en.respondTemplates[which];
  }
  return (s && s.respondTemplates && s.respondTemplates[which]) || '';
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

function localDigit(n, lang) {
  return lang === 'en' ? String(n) : faDigit(n);
}

function formatOthers(answers, anonymous, lang) {
  const l = lang === 'en' ? 'en' : 'fa';
  return (answers || [])
    .map((a, i) => {
      const label = anonymous
        ? (l === 'en' ? 'AI ' + (i + 1) : 'هوش مصنوعی ' + faDigit(i + 1))
        : a.name;
      return '«' + label + '»:\n' + (a.text || '');
    })
    .join('\n\n');
}

function buildOpeningPrompt(scenario, question, lang, outputInstruction) {
  return appendOutputInstruction(
    fillTemplate(scenarioTemplate(scenario, 'openingTemplate', lang), { question }),
    outputInstruction);
}

function buildRespondPrompt(scenario, respondIndex, data, lang, outputInstruction) {
  const l = lang === 'en' ? 'en' : 'fa';
  const tpl = respondIndex === 0
    ? scenarioRespond(scenario, 'first', l)
    : scenarioRespond(scenario, 'rest', l);
  return appendOutputInstruction(fillTemplate(tpl, {
    question: data.question,
    own: data.own,
    others: formatOthers(data.others, !!scenario.anonymous, l)
  }), outputInstruction);
}

/* Comparison table in the synthesis (v1.1.0): when enabled, the
 * synthesiser is asked to close with a table of the models' positions.
 * Appended only to the synthesis prompt, never to the round prompts. */
const COMPARISON_TABLE_INSTRUCTION = {
  fa: 'در پایان جمع‌بندی، یک جدول مقایسه اضافه کن با این ستون‌ها: مدل | موضع | دلیل اصلی. برای هر مدل شرکت‌کننده یک سطر بنویس.',
  en: 'At the end of the synthesis, add a comparison table with these columns: Model | Position | Main reason. One row per participating model.'
};

function comparisonInstructionFor(lang) {
  return COMPARISON_TABLE_INSTRUCTION[lang === 'en' ? 'en' : 'fa'];
}

function buildSynthesisPrompt(scenario, question, transcript, lang, outputInstruction) {
  return appendOutputInstruction(
    fillTemplate(scenarioTemplate(scenario, 'synthesisTemplate', lang), { question, transcript }),
    outputInstruction);
}

/* Build the full debate transcript (for the synthesiser and for export).
 * transcript format: [phase label] «name»: text ... */
function buildTranscript(debate, opts) {
  const lines = [];
  const phases = debate.phases || [];
  const answers = debate.answers || {};
  const excluded = (opts && opts.excluded) || {};
  phases.forEach((phase, pi) => {
    lines.push('[' + phase.label + ']');
    const round = answers[pi] || {};
    for (const aiId of debate.participantIds || []) {
      if (excluded[aiId]) continue;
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
function buildPhaseList(scenario, respondRounds, lang) {
  const l = lang === 'en' ? 'en' : 'fa';
  const opening = l === 'en' ? 'Round 1 — Independent answers' : 'دور ۱ — جواب مستقل';
  const phases = [{ id: 'opening', kind: 'opening', label: opening }];
  // respondRounds 0 = one-shot: opening answers only, then the synthesis.
  // (0 is falsy, so it must be tested with == null, not ||.)
  const n = Math.max(0,
    Math.min(SCENARIO_LIMITS.maxRespondRounds,
      respondRounds == null ? scenario.defaultRespondRounds : respondRounds));
  for (let i = 0; i < n; i++) {
    const label = l === 'en'
      ? 'Round ' + (i + 2) + ' — Response and critique'
      : 'دور ' + faDigit(i + 2) + ' — پاسخ و نقد';
    phases.push({ id: 'respond' + i, kind: 'respond', respondIndex: i, label });
  }
  return phases;
}

/* --- Trace extraction helpers (used by the Word export) --- */

/* Lines of the form: claim | verdict | source, in Persian
 * (ادعا | درست/غلط/نامشخص | منبع) or English
 * (Claim | True/False/Unclear | Source).
 * Header rows (claim literally «ادعا» or 'Claim') and lines whose middle
 * field is not a verdict are skipped. */
function extractClaimRows(text) {
  const rows = [];
  for (const raw of String(text || '').split('\n')) {
    const line = raw.trim().replace(/^[-•\s]+/, '');
    if (!line.includes('|')) continue;
    const parts = line.split('|').map((s) => s.trim()).filter(Boolean);
    if (parts.length < 3) continue;
    if (parts[0] === 'ادعا' || parts[0].toLowerCase() === 'claim') continue;
    if (!/درست|غلط|نامشخص|true|false|unclear/i.test(parts[1])) continue;
    rows.push({ claim: parts[0], status: parts[1], source: parts.slice(2).join(' | ') });
  }
  return rows;
}

/* Lines starting with «فرض:» (Persian) or 'Assumption:' (English). */
function extractAssumptionLines(text) {
  const out = [];
  for (const raw of String(text || '').split('\n')) {
    const line = raw.trim();
    if (line.startsWith('فرض:') || line.startsWith('فرض :') ||
        /^assumption\s*:/i.test(line)) out.push(line);
  }
  return out;
}

/* Returns an error KEY (see i18n.js 'err.scenario.*') or null when valid. */
function validateScenario(s) {
  if (!s || typeof s !== 'object') return 'err.scenario.invalid';
  if (!s.id || !s.name) return 'err.scenario.name';
  if (!s.openingTemplate) return 'err.scenario.opening';
  if (!s.respondTemplates || !s.respondTemplates.first || !s.respondTemplates.rest) return 'err.scenario.respond';
  if (!s.synthesisTemplate) return 'err.scenario.synthesis';
  if (!(s.defaultRespondRounds >= 1 && s.defaultRespondRounds <= 3)) return 'err.scenario.rounds';
  return null;
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    DEFAULT_SCENARIOS,
    DEFAULT_OUTPUT_INSTRUCTIONS,
    LENGTH_INSTRUCTIONS,
    LENGTH_ANSWER_CHARS,
    lengthInstructionFor,
    estimateDebate,
    outputInstructionFor,
    appendOutputInstruction,
    SCENARIO_LIMITS,
    BLANK_TEMPLATES,
    getBlankTemplates,
    cloneScenarios,
    getDefaultScenario,
    scenarioField,
    scenarioTemplate,
    scenarioRespond,
    fillTemplate,
    formatOthers,
    buildOpeningPrompt,
    buildRespondPrompt,
    buildSynthesisPrompt,
    buildTranscript,
    COMPARISON_TABLE_INSTRUCTION,
    comparisonInstructionFor,
    buildPhaseList,
    extractClaimRows,
    extractAssumptionLines,
    validateScenario
  };
}
