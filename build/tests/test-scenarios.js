/* Unit tests for scenario prompt-building logic.
 * Run: node tests/test-scenarios.js  (from build/)
 */
const assert = require('assert');
const S = require('../../scenarios.js');

const Q = 'سوال نمونه برای تست؟';
let n = 0;
function check(cond, label) {
  n++;
  assert.ok(cond, label);
  console.log('ok', n, '-', label);
}

// Every default scenario builds prompts that contain the question.
for (const s of S.DEFAULT_SCENARIOS) {
  const opening = S.buildOpeningPrompt(s, Q);
  check(opening.includes(Q), s.id + ': opening contains question');
  check(opening.length > 20, s.id + ': opening is non-trivial');

  const respond0 = S.buildRespondPrompt(s, 0, {
    question: Q, own: 'جواب خودم', others: [{ aiId: 'x', name: 'مدل ایکس', text: 'جواب بقیه' }]
  });
  check(respond0.includes('جواب خودم'), s.id + ': respond-0 contains own answer');
  check(respond0.includes('جواب بقیه'), s.id + ': respond-0 contains others');
  check(respond0.includes('مدل ایکس'), s.id + ': respond-0 names the other model');

  const respond1 = S.buildRespondPrompt(s, 1, {
    question: Q, own: 'جواب خودم', others: [{ aiId: 'x', name: 'مدل ایکس', text: 'جواب بقیه' }]
  });
  check(respond1.length > 20, s.id + ': respond-1 built');

  const synth = S.buildSynthesisPrompt(s, Q, 'متن مناظره');
  check(synth.includes(Q), s.id + ': synthesis contains question');
  check(synth.includes('متن مناظره'), s.id + ': synthesis contains transcript');

  const err = S.validateScenario(s);
  check(err === null, s.id + ': default scenario validates');

  const phases = S.buildPhaseList(s, s.defaultRespondRounds);
  check(phases.length === 1 + s.defaultRespondRounds, s.id + ': phase count matches default rounds');
  check(phases[0].kind === 'opening', s.id + ': first phase is opening');
}

// Per-run round override does not change the saved scenario.
const crit = S.getDefaultScenario('critique');
const phases2 = S.buildPhaseList(crit, 1);
check(phases2.length === 2, 'override rounds=1 gives 2 phases');
check(crit.defaultRespondRounds === 2, 'saved scenario default unchanged');
const phases3 = S.buildPhaseList(crit, 3);
check(phases3.length === 4, 'override rounds=3 gives 4 phases');
const phasesClamped = S.buildPhaseList(crit, 9);
check(phasesClamped.length === 4, 'rounds clamp to max 3');

// Anonymous formatting hides real names.
const anon = S.formatOthers([{ aiId: 'a', name: 'ChatGPT', text: 'x' }], true);
check(!anon.includes('ChatGPT') && anon.includes('هوش مصنوعی ۱'), 'anonymous hides names');
const named = S.formatOthers([{ aiId: 'a', name: 'ChatGPT', text: 'x' }], false);
check(named.includes('ChatGPT'), 'named keeps names');

// Transcript builder.
const debate = {
  phases: [{ label: 'دور ۱' }, { label: 'دور ۲' }],
  answers: {
    0: { chatgpt: { text: 'الف' }, claude: { text: 'ب' } },
    1: { chatgpt: { text: 'ج' } }
  },
  participantIds: ['chatgpt', 'claude'],
  participantNames: { chatgpt: 'ChatGPT', claude: 'Claude' }
};
const tr = S.buildTranscript(debate);
check(tr.includes('الف') && tr.includes('ب') && tr.includes('ج'), 'transcript includes all answers');
check(tr.includes('ChatGPT'), 'transcript names authors');

// Claim extraction (fact-check).
const claims = S.extractClaimRows('پنل خورشیدی برق را صفر می‌کند | درست | منبع الف\nچیز دیگری\nبازگشت سرمایه ۲ ساله است | غلط | منبع ب | اضافه');
check(claims.length === 2, 'claim rows extracted');
check(claims[0].status === 'درست', 'claim status parsed');
const claimsHdr = S.extractClaimRows('ادعا | وضعیت | منبع\nواقعی | درست | منبع');
check(claimsHdr.length === 1 && claimsHdr[0].claim === 'واقعی', 'claim header row skipped');

// Assumption extraction (deep analysis).
const asm = S.extractAssumptionLines('متن عادی\nفرض: کوره با گاز کار می‌کند\nفرض: برق ارزان است');
check(asm.length === 2, 'assumption lines extracted');

// Validation catches bad records.
check(S.validateScenario({}) !== null, 'empty scenario rejected');
check(S.validateScenario({ id: 'x', name: 'y' }) !== null, 'incomplete scenario rejected');

console.log('SCENARIOS OK —', n, 'checks');
