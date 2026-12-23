// Yerel konuşma tanıma (whisper.cpp) kurulumu: npm run whisper:setup
// "Videodan Üret" ekranı referans videoda ne söylendiğini bununla yazıya döker. Ücretsizdir, video bilgisayardan çıkmaz.
//   1. program (ggml-org/whisper.cpp) -> tools/whisper-bin/
//   2. model  (large-v3-turbo, q5)    -> models/whisper/
// Var olan dosyalar atlanır; indirilenlerin sha256 özeti denetlenir. --cpu: ekran kartı sürümü yerine küçük işlemci sürümü.
// Mac/Linux: whisper.cpp'yi kendiniz kurup .env'de WHISPER_BIN ile yolunu verin (model yine buradan iner).
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { Readable } = require('stream');
const { pipeline } = require('stream/promises');
const { execFileSync } = require('child_process');

const ROOT = path.join(__dirname, '..');
const BIN_DIR = path.join(ROOT, 'tools', 'whisper-bin');
const MODEL_DIR = path.join(ROOT, 'models', 'whisper');
const RELEASE = 'https://github.com/ggml-org/whisper.cpp/releases/download/b5907';
// NVIDIA ekran kartı varsa CUDA sürümü (736 MB): 13 dakikalık konuşma RTX 4050'de yarım dakikada çözülür; işlemcide 12 dakikadan uzun sürer
const PROGRAMS = {
  cuda: { label: 'NVIDIA ekran kartı sürümü', url: `${RELEASE}/whisper-bin-win-cuda-12.4.0-x64.zip`, sha256: '34f872ce724ca1ff0a4afca481853e5ee74250f8cb22153e499f953562846039' },
  cpu: { label: 'işlemci sürümü', url: `${RELEASE}/whisper-bin-x64.zip`, sha256: 'ecca07b277d943e9b9f4712856a144b857271a6b333104e511e1988e80db582b' },
};
const hasNvidia = () => { try { execFileSync('nvidia-smi', ['-L'], { stdio: 'ignore', timeout: 15_000 }); return true; } catch { return false; } };
const MODEL = {
  file: 'ggml-large-v3-turbo-q5_0.bin',
  url: 'https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-large-v3-turbo-q5_0.bin',
  sha256: '394221709cd5ad1f40c46e6031ca61bce88931e6e088c188294c6d5a55ffa7e2',
};

async function download({ url, sha256 }, out) {
  const res = await fetch(url, { redirect: 'follow' });
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  const tmp = `${out}.part`;
  const hash = crypto.createHash('sha256');
  await pipeline(Readable.fromWeb(res.body), async function* tee(src) { for await (const c of src) { hash.update(c); yield c; } }, fs.createWriteStream(tmp));
  if (hash.digest('hex') !== sha256) { fs.rmSync(tmp, { force: true }); throw new Error(`${path.basename(out)}: indirilen dosyanın özeti beklenenle uyuşmuyor, silindi.`); }
  fs.renameSync(tmp, out);
  console.log(`  ✓ ${path.relative(ROOT, out)} (${(fs.statSync(out).size / 1e6).toFixed(1)} MB)`);
}

(async () => {
  const { findWhisper } = require('../src/transcribe');
  console.log('Whisper programı:');
  if (findWhisper().bin) console.log(`  - zaten kurulu: ${findWhisper().bin}`);
  else if (process.platform !== 'win32') console.log('  - Bu işletim sistemi için hazır paket kurulmuyor; whisper.cpp kurup WHISPER_BIN ile yolunu verin.');
  else {
    fs.mkdirSync(BIN_DIR, { recursive: true });
    const zip = path.join(BIN_DIR, 'whisper.zip');
    const program = PROGRAMS[process.argv.includes('--cpu') || !hasNvidia() ? 'cpu' : 'cuda'];
    console.log(`  indiriliyor: ${program.label}`);
    await download(program, zip);
    execFileSync('powershell.exe', ['-NoProfile', '-Command', 'Expand-Archive -Force -LiteralPath $env:WZIP -DestinationPath $env:WDEST'], { stdio: 'inherit', env: { ...process.env, WZIP: zip, WDEST: BIN_DIR } });
    fs.rmSync(zip, { force: true });
    if (!findWhisper().bin) throw new Error('Arşiv açıldı ama whisper-cli bulunamadı.');
  }
  console.log('Model:');
  const model = path.join(MODEL_DIR, MODEL.file);
  if (fs.existsSync(model)) console.log(`  - zaten var: ${path.relative(ROOT, model)}`);
  else { fs.mkdirSync(MODEL_DIR, { recursive: true }); await download(MODEL, model); }
  console.log('\nHazır. "Videodan Üret" ekranı artık videodaki konuşmayı da çözümler.');
})().catch((e) => { console.error(`Kurulum başarısız: ${e.message}`); process.exit(1); });
