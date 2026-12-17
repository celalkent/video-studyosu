// Shared helpers for TTS providers.
// Every provider implements: synthesize({ text, voice, rate, outPath }) -> { path, durationSec, wordTimings }
//   rate: speaking-rate factor (1 = normal, 1.1 = 10% faster)
//   wordTimings: [{ text, start, end }] in seconds inside the produced file, or null when the service gives none
// Errors carry a plain Turkish userMessage (shown in the panel) and a code; technical detail stays in message (log).
// Codes: INVALID_VOICE | NOT_INSTALLED | NOT_CONFIGURED | AUTH (key) | QUOTA (quota/limit) | NETWORK | EMPTY_TEXT | FAILED

const NETWORK_MESSAGE = 'Seslendirme servisine ulaşılamadı, internet bağlantınızı kontrol edin.';

function userError(message, detail, code) {
  return Object.assign(new Error(detail || message), { userMessage: message, code });
}

function requireText(text) {
  if (!text || !String(text).trim()) throw userError('Seslendirilecek metin boş.', 'boş metin', 'EMPTY_TEXT');
}

const xmlEscape = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');

// rate factor -> "+10%" / "-5%" (Edge and Azure prosody style)
function ratePercent(rate) {
  if (typeof rate === 'string' && /^[+-]\d{1,3}%$/.test(rate)) return rate;
  const n = typeof rate === 'number' && Number.isFinite(rate) ? rate : 1;
  const pct = Math.round((n - 1) * 100);
  return `${pct >= 0 ? '+' : ''}${pct}%`;
}

// Character alignment (ElevenLabs) -> word timings: each run of non-space characters is a word
function wordsFromChars(alignment) {
  if (!alignment || !Array.isArray(alignment.characters)) return null;
  const { characters: ch, characterStartTimesSeconds: st, characterEndTimesSeconds: en } = alignment;
  const words = [];
  let cur = null;
  for (let i = 0; i < ch.length; i++) {
    if (/\s/.test(ch[i])) { if (cur) { words.push(cur); cur = null; } continue; }
    if (!cur) cur = { text: '', start: st[i], end: en[i] };
    cur.text += ch[i];
    cur.end = en[i];
  }
  if (cur) words.push(cur);
  return words.length ? words.map((w) => ({ text: w.text, start: Math.round(w.start * 1000) / 1000, end: Math.round(w.end * 1000) / 1000 })) : null;
}

module.exports = { NETWORK_MESSAGE, userError, requireText, xmlEscape, ratePercent, wordsFromChars };
