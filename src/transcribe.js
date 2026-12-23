// Yerel konuşma tanıma: whisper.cpp (npm run whisper:setup). Video bilgisayardan çıkmaz, ücret yoktur.
// Kurulu değilse available() false döner; çağıran taraf konuşma metni olmadan devam eder ve bunu kullanıcıya söyler.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');

const ROOT = path.join(__dirname, '..');
const EXE = process.platform === 'win32' ? 'whisper-cli.exe' : 'whisper-cli';

function findWhisper() {
  const dir = path.join(ROOT, 'tools', 'whisper-bin');
  const bin = [process.env.WHISPER_BIN, path.join(dir, 'Release', EXE), path.join(dir, EXE)].find((p) => p && fs.existsSync(p)) || null;
  let model = process.env.WHISPER_MODEL || null;
  if (!model) {
    const mdir = path.join(ROOT, 'models', 'whisper');
    try { const f = fs.readdirSync(mdir).find((x) => x.endsWith('.bin')); if (f) model = path.join(mdir, f); } catch { /* model yok */ }
  }
  return { bin, model: model && fs.existsSync(model) ? model : null };
}
const available = () => { const w = findWhisper(); return !!(w.bin && w.model); };

// whisper.cpp JSON çıktısı → [{ from, to, text }] (saniye). Sessizlikte uydurulan tekrarlar ve [Müzik] etiketleri atılır.
function parseSegments(json) {
  const out = [];
  for (const s of (json && json.transcription) || []) {
    const text = String(s.text || '').replace(/\s+/g, ' ').trim();
    if (!text || /^[[(♪*].*[\])♪*]$/.test(text)) continue;
    if (out.length && out[out.length - 1].text === text) { out[out.length - 1].to = s.offsets.to / 1000; continue; }
    out.push({ from: s.offsets.from / 1000, to: s.offsets.to / 1000, text });
  }
  return out;
}

// wav: 16 kHz tek kanal PCM. Döner: { language, segments }. onChild: çağıran iptal edebilsin diye süreç verilir.
function transcribe(wav, { timeoutMs = 30 * 60_000, onChild } = {}) {
  const { bin, model } = findWhisper();
  if (!bin || !model) return Promise.reject(new Error('Whisper kurulu değil (npm run whisper:setup)'));
  const out = wav.replace(/\.wav$/i, '') + '_metin';
  const threads = String(Math.max(2, Math.min(8, Math.floor(os.cpus().length / 2))));
  return new Promise((resolve, reject) => {
    const child = spawn(bin, ['-m', model, '-f', wav, '-l', 'auto', '-t', threads, '-oj', '-of', out, '-np'], { windowsHide: true });
    onChild?.(child);
    let err = '';
    const timer = setTimeout(() => { child.kill(); reject(new Error('konuşma tanıma zaman aşımı')); }, timeoutMs);
    child.stdout.resume();
    child.stderr.on('data', (d) => { err = (err + d).slice(-1000); });
    child.on('error', (e) => { clearTimeout(timer); reject(e); });
    child.on('close', (code) => {
      clearTimeout(timer);
      try {
        const j = JSON.parse(fs.readFileSync(`${out}.json`, 'utf8'));
        resolve({ language: (j.result && j.result.language) || null, segments: parseSegments(j) });
      } catch (e) { reject(new Error(`konuşma tanıma başarısız (çıkış ${code}): ${err.slice(-300) || e.message}`)); }
    });
  });
}

module.exports = { findWhisper, available, transcribe, parseSegments };
