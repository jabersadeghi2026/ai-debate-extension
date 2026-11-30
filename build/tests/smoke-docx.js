/* Smoke test: generate a sample debate .docx with the real export code
 * and the real docx library, then hand it to python-docx for verification.
 * Run: node tests/smoke-docx.js  (from build/)
 * Writes /tmp/smoke-critique.docx and /tmp/smoke-factcheck.docx
 */
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const docxLib = require('docx');
const exp = require('../../export.js');
const { getDefaultScenario } = require('../../scenarios.js');

/* Minimal zip reader (local file headers only, no dependency): returns
 * the uncompressed text of `name` inside the .docx buffer, or null. */
function zipEntry(buf, name) {
  let off = 0;
  while (off + 30 <= buf.length && buf.readUInt32LE(off) === 0x04034b50) {
    const method = buf.readUInt16LE(off + 8);
    const cSize = buf.readUInt32LE(off + 18);
    const nLen = buf.readUInt16LE(off + 26);
    const xLen = buf.readUInt16LE(off + 28);
    const fname = buf.toString('utf8', off + 30, off + 30 + nLen);
    const dataOff = off + 30 + nLen + xLen;
    if (fname === name) {
      const raw = buf.subarray(dataOff, dataOff + cSize);
      return method === 8 ? zlib.inflateRawSync(raw).toString('utf8') : raw.toString('utf8');
    }
    off = dataOff + cSize;
  }
  return null;
}

const SAMPLE_Q = 'برای کاهش هزینه انرژی در یک کارخانه فولاد، کدام راه بهتر است: بهینه‌سازی کوره یا نصب پنل خورشیدی؟';

function sampleDebate(scenarioId, synthText) {
  return {
    question: SAMPLE_Q,
    scenarioId,
    scenarioName: getDefaultScenario(scenarioId).name,
    participantIds: ['chatgpt', 'claude', 'gemini'],
    participantNames: { chatgpt: 'ChatGPT', claude: 'Claude', gemini: 'Gemini' },
    startedAt: Date.now(),
    phases: [
      { id: 'opening', kind: 'opening', label: 'دور ۱ — جواب مستقل' },
      { id: 'respond0', kind: 'respond', respondIndex: 0, label: 'دور ۲ — پاسخ و نقد' }
    ],
    answers: {
      0: {
        chatgpt: { text: 'بهینه‌سازی کوره بهتر است چون بازگشت سرمایه آن ۲ ساله است و مصرف گاز را ۱۵ درصد کم می‌کند. پنل خورشیدی برای برق مصرفی مفید است ولی کوره بیشترین سهم مصرف را دارد.', chars: 150, durationMs: 12000, status: 'done' },
        claude: { text: 'نصب پنل خورشیدی در بلندمدت بهتر است؛ هزینه برق را صفر می‌کند و با Net Metering درآمد هم دارد. البته سرمایه اولیه بالاست.', chars: 130, durationMs: 15000, status: 'done' },
        gemini: { text: 'ترکیب هر دو بهترین است: اول بهینه‌سازی کوره برای کاهش فوری مصرف، بعد پنل خورشیدی برای برق. ادعای کاهش ۱۵ درصدی مصرف با بهینه‌سازی کوره نیاز به بررسی دارد.', chars: 170, durationMs: 9000, status: 'done' }
      },
      1: {
        chatgpt: { text: 'فرض: پنل خورشیدی برق کوره را تامین می‌کند — این فرض غلط است؛ کوره با گاز کار می‌کند نه برق. پس اولویت با کوره است.', chars: 110, durationMs: 11000, status: 'done' },
        claude: { text: 'پنل خورشیدی هزینه برق را صفر می‌کند | درست | قبض برق کارخانه\nبازگشت سرمایه کوره ۲ ساله است | نامشخص | نیاز به بررسی', chars: 120, durationMs: 13000, status: 'done' },
        gemini: { text: 'با نقدها موافقم؛ اولویت اول بهینه‌سازی کوره است و پنل خورشیدی در مرحله دوم.', chars: 80, durationMs: 8000, status: 'done' }
      }
    },
    synthesis: { by: 'claude', mode: 'auto', text: synthText, status: 'done' }
  };
}

async function main() {
  const critiqueSynth = 'استدلال‌های باقی‌مانده:\n- بهینه‌سازی کوره بازگشت سرمایه سریع دارد.\n- کوره بیشترین سهم مصرف انرژی را دارد.\nاستدلال‌های ردشده:\n- پنل خورشیدی برق کوره را تامین می‌کند.\n\nنظر نهایی: اول کوره، بعد پنل خورشیدی.';
  const factSynth = 'پاسخ درست‌شده: اول بهینه‌سازی کوره.\nبهینه‌سازی کوره مصرف گاز را ۱۵ درصد کم می‌کند | نامشخص | نیاز به بررسی\nپنل خورشیدی هزینه برق را صفر می‌کند | درست | قبض برق';

  for (const [scenarioId, synthText, out] of [
    ['critique', critiqueSynth, '/tmp/smoke-critique.docx'],
    ['factcheck', factSynth, '/tmp/smoke-factcheck.docx']
  ]) {
    const debate = sampleDebate(scenarioId, synthText);
    const scenario = getDefaultScenario(scenarioId);
    const blob = await exp.buildDebateDocx(debate, {
      docxLib,
      settings: { font: 'B Nazanin' },
      scenario
    });
    const buf = Buffer.from(await blob.arrayBuffer());
    fs.writeFileSync(out, buf);
    console.log('wrote', out, buf.length, 'bytes, zip magic:', buf.slice(0, 2).toString());
    // v0.2.4: every run carries a proofing language and no raw bidi
    // isolates (U+2066/U+2069) ever reach the document text.
    const xml = zipEntry(buf, 'word/document.xml');
    if (!xml) throw new Error(out + ': word/document.xml missing from the .docx');
    if (xml.indexOf('w:lang') === -1) throw new Error(out + ': no w:lang in document.xml');
    if (!/w:lang[^>]*w:val="fa-IR"/.test(xml)) throw new Error(out + ': no fa-IR run language');
    if (!/w:lang[^>]*w:val="en-US"/.test(xml)) throw new Error(out + ': no en-US run language');
    if (xml.indexOf(String.fromCharCode(0x2066)) !== -1 || xml.indexOf(String.fromCharCode(0x2069)) !== -1) throw new Error(out + ": raw bidi isolate found in document.xml");
    if (xml.indexOf('[LRI]') !== -1 || xml.indexOf('[PDI]') !== -1) throw new Error(out + ': literal [LRI]/[PDI] text found');
    console.log('checked', out, ': w:lang fa-IR + en-US present, no isolates');
  }
  console.log('SMOKE OK');
}

main().catch((e) => { console.error('SMOKE FAILED:', e); process.exit(1); });
