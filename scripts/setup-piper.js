// Installs offline Piper TTS for the English voice: npm run piper:setup
//   1. the Piper program (rhasspy/piper release 2023.11.14-2) -> tools/piper-bin/piper/
//   2. the voice model en_US-bryce-medium (.onnx + .onnx.json + model card) -> models/piper/
// Files that already exist are skipped. Extra voices: node scripts/setup-piper.js en/en_US/lessac/medium
// (the path of the voice on https://huggingface.co/rhasspy/piper-voices/tree/main).
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

const ROOT = path.join(__dirname, '..');
const BIN_DIR = path.join(ROOT, 'tools', 'piper-bin');
const VOICES_DIR = path.join(ROOT, 'models', 'piper');
const RELEASE = 'https://github.com/rhasspy/piper/releases/download/2023.11.14-2';
const ARCHIVES = { win32: 'piper_windows_amd64.zip', linux: 'piper_linux_x86_64.tar.gz', darwin: 'piper_macos_x64.tar.gz' };
const VOICES = 'https://huggingface.co/rhasspy/piper-voices/resolve/main';

async function download(url, out) {
  const res = await fetch(url, { redirect: 'follow' });
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  const tmp = `${out}.part`;
  fs.writeFileSync(tmp, Buffer.from(await res.arrayBuffer()));
  fs.renameSync(tmp, out);
  console.log(`  ✓ ${path.relative(ROOT, out)} (${(fs.statSync(out).size / 1e6).toFixed(1)} MB)`);
}

async function installProgram() {
  const exe = path.join(BIN_DIR, 'piper', process.platform === 'win32' ? 'piper.exe' : 'piper');
  if (fs.existsSync(exe)) return console.log(`  - Piper programı zaten kurulu: ${path.relative(ROOT, exe)}`);
  const name = ARCHIVES[process.platform];
  if (!name) throw new Error(`Bu işletim sistemi için hazır Piper paketi yok (${process.platform}). PIPER_BIN ile kendi kurulumunuzu gösterin.`);
  fs.mkdirSync(BIN_DIR, { recursive: true });
  const archive = path.join(os.tmpdir(), name);
  await download(`${RELEASE}/${name}`, archive);
  if (name.endsWith('.zip')) {
    execFileSync('powershell.exe', ['-NoProfile', '-Command', 'Expand-Archive', '-Force', '-Path', archive, '-DestinationPath', BIN_DIR], { stdio: 'inherit' });
  } else {
    execFileSync('tar', ['-xzf', archive, '-C', BIN_DIR], { stdio: 'inherit' });
  }
  fs.rmSync(archive, { force: true });
  if (!fs.existsSync(exe)) throw new Error('Piper arşivi açıldı ama program bulunamadı.');
}

async function installVoice(voicePath) {
  const parts = voicePath.split('/'); // en/en_US/bryce/medium
  if (parts.length !== 4 || parts.some((p) => !/^[A-Za-z0-9_]+$/.test(p))) throw new Error(`Geçersiz ses yolu: ${voicePath} (ör. en/en_US/bryce/medium)`);
  const [, locale, speaker, quality] = parts;
  const base = `${locale}-${speaker}-${quality}`;
  fs.mkdirSync(VOICES_DIR, { recursive: true });
  for (const [remote, local] of [[`${base}.onnx.json`, `${base}.onnx.json`], ['MODEL_CARD', `MODEL_CARD-${base}.txt`], [`${base}.onnx`, `${base}.onnx`]]) {
    const out = path.join(VOICES_DIR, local);
    if (fs.existsSync(out) && fs.statSync(out).size > 0) { console.log(`  - zaten var: ${path.relative(ROOT, out)}`); continue; }
    await download(`${VOICES}/${voicePath}/${remote}`, out);
  }
  const card = path.join(VOICES_DIR, `MODEL_CARD-${base}.txt`);
  const license = fs.existsSync(card) ? (/License:\s*(.+)/i.exec(fs.readFileSync(card, 'utf8')) || [])[1] : null;
  console.log(`  Lisans (${base}): ${license || 'model kartına bakın'}`);
}

(async () => {
  console.log('Piper programı:');
  await installProgram();
  console.log('Ses modelleri:');
  const voices = process.argv.slice(2);
  for (const v of voices.length ? voices : ['en/en_US/bryce/medium']) await installVoice(v);
  console.log('\nHazır. Panelde dili "English", ses sağlayıcısını "Piper" seçin.');
})().catch((e) => { console.error(`Kurulum başarısız: ${e.message}`); process.exit(1); });
