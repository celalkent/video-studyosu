// Edge TTS provider (default, free, no API key). Uses the Python package rany2/edge-tts (LGPL-3.0),
// run as a separate process: scripts/edge_tts_words.py streams the audio and collects WordBoundary events.
// Not an official Microsoft API: see README "Lisans uyarıları".
// Text goes through a UTF-8 file, never the command line; arguments are an array (no shell).
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const { mediaDuration } = require('../media');
const { NETWORK_MESSAGE, userError, requireText, ratePercent } = require('./common');

const TIMEOUT_MS = 45_000;
const SCRIPT = path.join(__dirname, '..', '..', '..', 'scripts', 'edge_tts_words.py');
const NOT_INSTALLED_MESSAGE = 'Seslendirme aracı (edge-tts) kurulu değil. Kurmak için: pip install edge-tts';
// Edge voice short names look like "tr-TR-EmelNeural" or "en-US-AvaMultilingualNeural"
const VOICE_RE = /^[a-z]{2,3}-[A-Z]{2}(-[A-Za-z]+)?-[A-Za-z]+Neural$/;

const python = () => process.env.PYTHON_PATH || (process.platform === 'win32' ? 'python' : 'python3');

// Runs a command; resolves { code, stdout, stderr }. Replaceable in tests.
let runner = (cmd, args, { timeout = TIMEOUT_MS } = {}) =>
  new Promise((resolve, reject) => {
    const p = spawn(cmd, args, { windowsHide: true });
    let stdout = '';
    let stderr = '';
    const timer = setTimeout(() => { p.kill(); reject(Object.assign(new Error('edge-tts zaman aşımı'), { code: 'ETIMEDOUT' })); }, timeout);
    p.stdout.on('data', (d) => (stdout += d));
    p.stderr.on('data', (d) => (stderr += d));
    p.on('error', (e) => { clearTimeout(timer); reject(e); });
    p.on('close', (code) => { clearTimeout(timer); resolve({ code, stdout, stderr }); });
  });

const noModule = (s) => /No module named ['"]?edge_tts/i.test(String(s || ''));

// Voice list: "edge-tts --list-voices" (or the Python module). Table output -> [{ id, gender }]
async function cli(args, opts) {
  const list = [];
  if (process.env.EDGE_TTS_BIN) list.push([process.env.EDGE_TTS_BIN, []]);
  list.push(['edge-tts', []], [python(), ['-m', 'edge_tts']]);
  let lastErr;
  for (const [cmd, pre] of list) {
    try {
      const r = await runner(cmd, [...pre, ...args], opts);
      if (r.code !== 0 && noModule(r.stderr)) { lastErr = Object.assign(new Error('edge_tts modülü yok'), { code: 'ENOENT' }); continue; }
      return r;
    } catch (e) {
      lastErr = e;
      if (e.code !== 'ENOENT') throw e;
    }
  }
  throw lastErr;
}
async function listVoices(prefix = 'tr-') {
  let r;
  try { r = await cli(['--list-voices']); } catch (e) {
    if (e.code === 'ENOENT') throw userError(NOT_INSTALLED_MESSAGE, e.message, 'NOT_INSTALLED');
    throw userError(NETWORK_MESSAGE, e.message, 'NETWORK');
  }
  if (r.code !== 0) throw userError(NETWORK_MESSAGE, r.stderr.slice(-300), 'NETWORK');
  return r.stdout.split(/\r?\n/)
    .map((l) => l.trim().split(/\s+/))
    .filter((p) => p[0] && p[0].toLowerCase().startsWith(prefix.toLowerCase()) && VOICE_RE.test(p[0]))
    .map((p) => ({ id: p[0], gender: p[1] || null }));
}

// The service answers an unknown voice with a generic "connection closed before audio" (close code 1007),
// so when no audio arrives the voice list is checked: voice missing from the list -> INVALID_VOICE.
let voiceIds = null;
async function knownVoice(voice) {
  try {
    if (!voiceIds) voiceIds = new Set((await listVoices('')).map((v) => v.id));
    return voiceIds.has(voice);
  } catch {
    return null; // list unavailable (offline): unknown
  }
}
async function classify(stderr, voice) {
  const s = String(stderr || '');
  const invalid = () => userError(`Geçersiz ses adı: "${voice}". Türkçe sesleri görmek için "npm run voices" komutunu çalıştırın.`, `edge-tts: ${s.slice(-300)}`, 'INVALID_VOICE');
  if (noModule(s)) return userError(NOT_INSTALLED_MESSAGE, `edge-tts: ${s.slice(-300)}`, 'NOT_INSTALLED');
  if (/Invalid voice|voice .* not found/i.test(s)) return invalid();
  if (/NoAudioReceived|No audio was received|ConnectionClosedBeforeAudio/i.test(s) && (await knownVoice(voice)) === false) return invalid();
  return userError(NETWORK_MESSAGE, `edge-tts: ${s.slice(-300)}`, 'NETWORK');
}

async function synthesize({ text, voice, rate = 1, outPath }) {
  requireText(text);
  if (!VOICE_RE.test(String(voice || ''))) {
    throw userError(`Geçersiz ses adı: "${voice}". Türkçe sesleri görmek için "npm run voices" komutunu çalıştırın.`, `geçersiz ses biçimi: ${voice}`, 'INVALID_VOICE');
  }
  const textFile = `${outPath}.txt`;
  const wordsFile = `${outPath}.words.tmp.json`;
  fs.writeFileSync(textFile, String(text), 'utf8');
  let r;
  try {
    r = await runner(python(), [SCRIPT, voice, ratePercent(rate), textFile, outPath, wordsFile]);
  } catch (e) {
    if (e.code === 'ENOENT') throw userError(NOT_INSTALLED_MESSAGE, `python bulunamadı: ${e.message}`, 'NOT_INSTALLED');
    throw userError(NETWORK_MESSAGE, `edge-tts: ${e.message}`, 'NETWORK');
  } finally {
    fs.rmSync(textFile, { force: true });
  }
  let words = null;
  try { words = JSON.parse(fs.readFileSync(wordsFile, 'utf8')).words; } catch {}
  fs.rmSync(wordsFile, { force: true });
  if (r.code !== 0) { fs.rmSync(outPath, { force: true }); throw await classify(r.stderr, voice); }
  if (!fs.existsSync(outPath) || fs.statSync(outPath).size < 500) { fs.rmSync(outPath, { force: true }); throw await classify(r.stderr || 'NoAudioReceived', voice); }
  return { path: outPath, durationSec: mediaDuration(outPath), wordTimings: Array.isArray(words) && words.length ? words : null };
}

// Usable when Python can import edge_tts (for the panel's provider list)
async function available() {
  try {
    const r = await runner(python(), ['-c', 'import edge_tts'], { timeout: 8000 });
    return r.code === 0 ? { ok: true } : { ok: false, reason: NOT_INSTALLED_MESSAGE };
  } catch {
    return { ok: false, reason: NOT_INSTALLED_MESSAGE };
  }
}

module.exports = {
  name: 'edge',
  label: 'Edge (ücretsiz)',
  ext: 'mp3',
  paid: false,
  // Cümle içinde ~2,6 kelime/sn okur ama cümleler arasında ~1,1 sn susar (planlama hedefi 2,5): fazla yazılan metin
  // sonradan kısaltılıp telgraf diline dönüyordu
  paceFactor: 0.8,
  // Only two Turkish Edge voices exist (verified with "edge-tts --list-voices"): Emel (female), Ahmet (male)
  defaults: { VOICE_CHILD: 'tr-TR-EmelNeural', VOICE_TEEN: 'tr-TR-AhmetNeural', VOICE_ADULT: 'tr-TR-AhmetNeural', VOICE_ALL: 'tr-TR-EmelNeural', VOICE_FEMALE: 'tr-TR-EmelNeural', VOICE_MALE: 'tr-TR-AhmetNeural' },
  // English (design.language = "en"): Ana (child), Andrew (young male), Guy (male), Jenny (female)
  defaultsEn: { VOICE_CHILD: 'en-US-AnaNeural', VOICE_TEEN: 'en-US-AndrewNeural', VOICE_ADULT: 'en-US-GuyNeural', VOICE_ALL: 'en-US-JennyNeural', VOICE_FEMALE: 'en-US-JennyNeural', VOICE_MALE: 'en-US-GuyNeural' },
  synthesize,
  listVoices,
  available,
  toRate: ratePercent,
  VOICE_RE,
  NETWORK_MESSAGE,
  _setRunner: (fn) => { runner = fn; voiceIds = null; }, // tests only
};
