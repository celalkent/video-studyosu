// Piper provider (optional, offline). Several voice models can be installed side by side:
//   voice = a model name such as "en_US-bryce-medium", looked up as <PIPER_VOICES_DIR>/<name>.onnx
//           (default folder: models/piper), or a full path to an .onnx file.
//   voice = "" -> PIPER_MODEL from .env (the Turkish model, if one is installed).
// Program: PIPER_BIN from .env; if empty, the bundled tools/piper-bin/piper/piper(.exe), else "piper" on PATH.
// Licences differ per model: en_US-bryce-medium is public domain; most Turkish models are non-commercial
// (see README "Lisans uyarıları"). Piper gives no word timings: they are shared out per sentence.
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const { mediaDuration } = require('../media');
const { userError, requireText } = require('./common');

const ROOT = path.join(__dirname, '..', '..', '..');
const ENGLISH_VOICE = 'en_US-bryce-medium';
const MODEL_NAME_RE = /^[A-Za-z]{2,3}_[A-Za-z]{2}-[A-Za-z0-9_]+-(x_low|low|medium|high)$/;

const voicesDir = () => path.resolve(ROOT, process.env.PIPER_VOICES_DIR || path.join('models', 'piper'));

function piperBin() {
  if (process.env.PIPER_BIN) return process.env.PIPER_BIN;
  const bundled = path.join(ROOT, 'tools', 'piper-bin', 'piper', process.platform === 'win32' ? 'piper.exe' : 'piper');
  return fs.existsSync(bundled) ? bundled : 'piper';
}

// Installed models in the voices folder (a model needs both the .onnx file and its .onnx.json config)
function installedVoices() {
  try {
    return fs.readdirSync(voicesDir())
      .filter((f) => f.endsWith('.onnx') && fs.existsSync(path.join(voicesDir(), `${f}.json`)))
      .map((f) => f.slice(0, -5))
      .sort();
  } catch {
    return [];
  }
}

// Voice name -> .onnx path (null: not usable). Only plain model names or real .onnx paths are accepted.
function modelPath(voice) {
  const v = String(voice || '').trim();
  if (!v) return process.env.PIPER_MODEL || null;
  if (MODEL_NAME_RE.test(v)) return path.join(voicesDir(), `${v}.onnx`);
  if (/\.onnx$/i.test(v) && path.isAbsolute(v)) return v;
  return null;
}

function synthesize({ text, voice, rate = 1, outPath }) {
  try { requireText(text); } catch (e) { return Promise.reject(e); }
  const model = modelPath(voice);
  if (!model) {
    return Promise.reject(voice
      ? userError(`Geçersiz Piper sesi: "${voice}". Ör. ${ENGLISH_VOICE}.`, `geçersiz ses: ${voice}`, 'INVALID_VOICE')
      : userError('Piper seçili ama .env dosyasında PIPER_MODEL (Türkçe .onnx model dosyası) boş.', 'PIPER_MODEL tanımlı değil', 'NOT_CONFIGURED'));
  }
  if (!fs.existsSync(model)) {
    return Promise.reject(userError(`Piper ses modeli bulunamadı: ${path.basename(model)}. README'deki Piper kurulum adımlarına bakın.`, `model yok: ${model}`, 'NOT_INSTALLED'));
  }
  const n = typeof rate === 'number' && rate > 0 ? rate : 1;
  // Piper: length_scale > 1 is slower, so it is the inverse of the rate
  const args = ['--model', model, '--output_file', outPath, '--length_scale', String(Math.round((1 / n) * 100) / 100)];
  return new Promise((resolve, reject) => {
    const p = spawn(piperBin(), args, { stdio: ['pipe', 'ignore', 'pipe'], windowsHide: true });
    let err = '';
    p.stderr.on('data', (d) => (err += d));
    p.on('error', (e) => reject(userError('Piper programı bulunamadı. .env dosyasındaki PIPER_BIN yolunu kontrol edin.', `piper: ${e.message}`, 'NOT_INSTALLED')));
    p.on('close', (code) => {
      if (code !== 0 || !fs.existsSync(outPath)) return reject(userError('Piper sesi üretemedi. Model dosyasını kontrol edin.', `piper çıkış kodu ${code}: ${err.slice(-300)}`, 'FAILED'));
      try { resolve({ path: outPath, durationSec: mediaDuration(outPath), wordTimings: null }); } catch (e) { reject(e); }
    });
    p.stdin.end(text, 'utf8');
  });
}

// Usable when the program exists and at least one model (PIPER_MODEL or the voices folder) is installed
async function available() {
  const bin = piperBin();
  if (path.isAbsolute(bin) && !fs.existsSync(bin)) return { ok: false, reason: 'PIPER_BIN dosyası bulunamadı.' };
  const turkish = process.env.PIPER_MODEL && fs.existsSync(process.env.PIPER_MODEL);
  if (!turkish && !installedVoices().length) return { ok: false, reason: '.env dosyasında PIPER_MODEL boş ve models/piper klasöründe model yok.' };
  return { ok: true };
}

// Which languages have a voice installed (the panel shows Piper only for those)
function languages() {
  const out = [];
  if (process.env.PIPER_MODEL && fs.existsSync(process.env.PIPER_MODEL)) out.push('tr');
  if (installedVoices().some((v) => v.startsWith('en_'))) out.push('en');
  return out;
}

const englishVoice = () => (installedVoices().includes(ENGLISH_VOICE) ? ENGLISH_VOICE : installedVoices().find((v) => v.startsWith('en_')) || ENGLISH_VOICE);
const allVoices = (v) => ({ VOICE_CHILD: v, VOICE_TEEN: v, VOICE_ADULT: v, VOICE_ALL: v, VOICE_FEMALE: v, VOICE_MALE: v });

module.exports = {
  name: 'piper', label: 'Piper (çevrimdışı)', ext: 'wav', paid: false,
  defaults: {},
  // English: Bryce (US English, male, public domain). It is the only English model, so every profile uses it.
  get defaultsEn() { return allVoices(englishVoice()); },
  synthesize, available, languages, installedVoices, modelPath, piperBin, ENGLISH_VOICE,
};
