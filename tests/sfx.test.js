// Sound effects: Node wrapper (server/audio/sfx.js), its use in buildAudio, and the Python generator
// (tools/sfx_gen.py). Node tests use a fake execFile and need no Python. Python tests run the real script
// and are skipped (with the reason) when Python, numpy or scipy is missing.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const childProcess = require('child_process');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'sfx-test-'));
process.env.SFX_DIR = path.join(tmp, 'assets');
process.env.SFX_CACHE_DIR = path.join(tmp, 'cache');
process.env.SFX_AI_DIR = path.join(tmp, 'sfx-ai'); // gerçek kütüphane (cache/sfx-ai) sentetik yolu gölgelemesin
process.env.OUT_DIR = path.join(tmp, 'out');
const USER_PYTHON = process.env.SFX_PYTHON; // Python tests use the configured command
delete process.env.SFX_PYTHON; // Node tests check the default

const S = require('../server/audio/sfx');
const A = require('../src/audio');
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const quiet = () => { const logs = []; return { logs, log: { error: (m) => logs.push(m), warn: (m) => logs.push(m) } }; };
// Fake Python: writes a small valid WAV to the --out argument
function fakeExec({ fail } = {}) {
  const calls = [];
  const fn = (cmd, args, opts, cb) => {
    calls.push({ cmd, args, opts });
    setImmediate(() => {
      if (fail) return cb(fail, '', '');
      fs.writeFileSync(args[args.indexOf('--out') + 1], wav(0.2));
      cb(null, '', '');
    });
  };
  fn.calls = calls;
  return fn;
}
function wav(seconds, sr = 44100) {
  const n = Math.round(seconds * sr);
  const b = Buffer.alloc(44 + n * 2);
  b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVE', 8); b.write('fmt ', 12);
  b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(sr, 24);
  b.writeUInt32LE(sr * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) b.writeInt16LE(Math.round(Math.sin(i / 10) * 20000), 44 + i * 2);
  return b;
}
function readWav(file) {
  const b = fs.readFileSync(file);
  assert.strictEqual(b.toString('ascii', 0, 4), 'RIFF');
  assert.strictEqual(b.toString('ascii', 8, 12), 'WAVE');
  let p = 12, fmt = null, data = null;
  while (p + 8 <= b.length) {
    const id = b.toString('ascii', p, p + 4), size = b.readUInt32LE(p + 4);
    if (id === 'fmt ') fmt = { format: b.readUInt16LE(p + 8), channels: b.readUInt16LE(p + 10), rate: b.readUInt32LE(p + 12), bits: b.readUInt16LE(p + 22) };
    if (id === 'data') data = b.subarray(p + 8, p + 8 + size);
    p += 8 + size + (size % 2);
  }
  let peak = 0;
  for (let i = 0; i + 1 < data.length; i += 2) peak = Math.max(peak, Math.abs(data.readInt16LE(i)));
  return { ...fmt, seconds: data.length / 2 / fmt.rate, peak: peak / 32767 };
}

// --- Node wrapper -----------------------------------------------------------------------
test('SFX etiket listesi Python GENERATORS ile aynı', () => {
  const py = fs.readFileSync(S.SCRIPT, 'utf8');
  const block = py.match(/GENERATORS = \{([\s\S]*?)\}/)[1];
  const keys = [...block.matchAll(/"(\w+)":/g)].map((m) => m[1]);
  assert.deepStrictEqual([...keys].sort(), [...S.SYNTH_TAGS].sort());
});

test('SFX önbellek: ilk çağrı Python çalıştırır, ikinci çağrı önbellekten gelir (Python çalışmaz)', async () => {
  const exec = fakeExec();
  const { log } = quiet();
  const a = await S.generateSfx('whoosh', 1.2, { execFile: exec, log });
  assert.ok(a && fs.existsSync(a), 'dosya üretildi');
  assert.strictEqual(path.dirname(a), process.env.SFX_CACHE_DIR);
  assert.strictEqual(exec.calls.length, 1);
  const b = await S.generateSfx('WHOOSH ', 1.21, { execFile: exec, log }); // aynı etiket, 0,1 sn adımında aynı süre
  assert.strictEqual(b, a);
  assert.strictEqual(exec.calls.length, 1, 'ikinci çağrıda Python çalışmadı');
  await S.generateSfx('whoosh', 2, { execFile: exec, log });
  assert.strictEqual(exec.calls.length, 2, 'farklı süre ayrı dosya');
  assert.match(path.basename(a), /^whoosh-[0-9a-f]{12}\.wav$/, 'anahtar: sha1, 12 karakter');
  assert.ok(!fs.readdirSync(process.env.SFX_CACHE_DIR).some((f) => f.includes('.tmp')), 'geçici dosya kalmadı');
});

test('SFX: Python argüman dizisiyle, kabuksuz, 15 sn zaman aşımıyla çağrılır; komut SFX_PYTHON', async () => {
  const exec = fakeExec();
  process.env.SFX_PYTHON = 'benim-python';
  try {
    await S.generateSfx('bell', 0.01, { execFile: exec, log: quiet().log });
  } finally {
    delete process.env.SFX_PYTHON;
  }
  const c = exec.calls[0];
  assert.strictEqual(c.cmd, 'benim-python');
  assert.ok(Array.isArray(c.args));
  assert.deepStrictEqual(c.args.slice(0, 5), [S.SCRIPT, '--type', 'bell', '--duration', '0.1'], 'süre 0,1 sn alt sınırına çekilir');
  assert.strictEqual(c.opts.shell, false);
  assert.strictEqual(c.opts.timeout, 15000);
  assert.strictEqual(S.pythonCmd(), process.platform === 'win32' ? 'py' : 'python3', 'varsayılan komut');
});

test('SFX: bilinmeyen ya da boş etiket null döner, Python çağrılmaz, günlüğe bir şey yazılmaz', async () => {
  const exec = fakeExec();
  const { log, logs } = quiet();
  assert.strictEqual(await S.generateSfx('kapı-gıcırtısı', 1, { execFile: exec, log }), null);
  assert.strictEqual(await S.generateSfx('', 1, { execFile: exec, log }), null);
  assert.strictEqual(await S.generateSfx(null, 1, { execFile: exec, log }), null);
  assert.strictEqual(exec.calls.length, 0);
  assert.deepStrictEqual(logs, []);
});

test('SFX: Python yoksa ya da zaman aşımı olursa null döner, günlüğe yazılır, süreç çökmez', async () => {
  const missing = Object.assign(new Error('spawn py ENOENT'), { code: 'ENOENT' });
  const timeout = Object.assign(new Error('killed'), { killed: true, signal: 'SIGTERM', code: null });
  for (const [err, why] of [[missing, /bulunamadı/], [timeout, /zaman aşımı/]]) {
    const { log, logs } = quiet();
    assert.strictEqual(await S.generateSfx('rain', 3, { execFile: fakeExec({ fail: err }), log }), null);
    assert.match(logs.join('\n'), why);
  }
  // gerçek execFile ile var olmayan bir Python
  process.env.SFX_PYTHON = path.join(tmp, 'yok', 'python.exe');
  try {
    const { log, logs } = quiet();
    assert.strictEqual(await S.generateSfx('heartbeat', 2.5, { log }), null);
    assert.match(logs.join('\n'), /bulunamadı/);
  } finally {
    delete process.env.SFX_PYTHON;
  }
  // Python "başarılı" deyip dosya yazmazsa
  const noFile = (cmd, args, opts, cb) => setImmediate(() => cb(null, '', ''));
  assert.strictEqual(await S.generateSfx('click', 4, { execFile: noFile, log: quiet().log }), null);
});

test('SFX: assets/sfx içinde aynı adlı dosya varsa o kullanılır, Python çağrılmaz', async () => {
  fs.mkdirSync(process.env.SFX_DIR, { recursive: true });
  const own = path.join(process.env.SFX_DIR, 'Rain.mp3');
  fs.writeFileSync(own, 'ID3');
  try {
    const exec = fakeExec();
    assert.strictEqual(await S.generateSfx('rain', 3, { execFile: exec, log: quiet().log }), own);
    assert.strictEqual(exec.calls.length, 0);
    // kullanıcının kendi etiketi de (sentetik listede olmasa bile) kullanılabilir
    const birds = path.join(process.env.SFX_DIR, 'birds.wav');
    fs.writeFileSync(birds, wav(0.1));
    assert.strictEqual(await S.generateSfx('birds', 3, { execFile: exec, log: quiet().log }), birds);
    assert.ok(A.availableSfxTags().includes('birds') && A.availableSfxTags().includes('whoosh'));
  } finally {
    fs.rmSync(process.env.SFX_DIR, { recursive: true, force: true });
  }
});

test('SFX video akışı: her sahneye kendi süresi verilir; eklenemeyen efekt için tek sade uyarı', async () => {
  const scenes = [
    { seconds: 4, text: 'Bir.', sfx: 'whoosh' },
    { seconds: 5, text: 'İki.', sfx: 'rain' },
    { seconds: 6, text: 'Üç.', sfx: 'uydurma' },
    { seconds: 5, text: 'Dört.' },
  ];
  const seen = [];
  const gen = async (tag, sec) => { seen.push([tag, sec]); return tag === 'rain' ? null : path.join(tmp, `${tag}.wav`); };
  const stages = [];
  const r = await A.buildAudio({ scenes }, { narration: false, sfx: true }, 'Herkes', 20, { generateSfx: gen, onStage: (s) => stages.push(s), log: quiet().log });
  assert.deepStrictEqual(stages, ['sfx'], '"Efektler ekleniyor" adımında');
  assert.deepStrictEqual(seen.map((x) => x[0]), ['whoosh', 'rain'], 'bilinmeyen etiket hiç denenmez');
  assert.deepStrictEqual(seen.map((x) => x[1]), [r.timing.scenes[0].seconds, r.timing.scenes[1].seconds], 'sahne süresi verilir');
  assert.deepStrictEqual(r.audio.sfx.map((x) => [x.scene, x.tag]), [[0, 'whoosh']]);
  assert.deepStrictEqual(r.warnings, [A.SFX_FAILED_WARNING]);
  assert.strictEqual(A.SFX_FAILED_WARNING, 'Bazı efektler eklenemedi, video bu sahnelerde sessiz efektlerle devam etti.');
  // hepsi eklenirse uyarı yok; efekt kapalıysa hiç denenmez
  const ok = await A.buildAudio({ scenes }, { narration: false, sfx: true }, 'Herkes', 20, { generateSfx: async (t) => path.join(tmp, `${t}.wav`), log: quiet().log });
  assert.deepStrictEqual(ok.warnings, []);
  seen.length = 0;
  await A.buildAudio({ scenes }, { narration: false, sfx: false }, 'Herkes', 20, { generateSfx: gen });
  assert.strictEqual(seen.length, 0);
});

test('SFX render: üretilen WAV inputProps içinde sahnesiyle birlikte gider', async () => {
  const f = path.join(tmp, 'w.wav');
  fs.writeFileSync(f, wav(0.1));
  const props = A.audioProps({ rate: 1, narration: null, sfx: [{ scene: 2, file: f, tag: 'whoosh' }] });
  assert.deepStrictEqual(props.sfx.map((x) => x.scene), [2]);
  assert.match(props.sfx[0].src, /^data:audio\/wav;base64,/);
});

// --- Python generator ---------------------------------------------------------------------
const PY = USER_PYTHON || S.pythonCmd();
const pyCheck = childProcess.spawnSync(PY, ['-c', 'import numpy, scipy'], { encoding: 'utf8', windowsHide: true });
const pySkip = pyCheck.error ? `"${PY}" bulunamadı (${pyCheck.error.code})` : pyCheck.status !== 0 ? `numpy/scipy eksik: ${PY} -m pip install numpy scipy` : false;
const py = (args) => childProcess.spawnSync(PY, [S.SCRIPT, ...args], { encoding: 'utf8', windowsHide: true, timeout: 30000 });
const pyOut = path.join(tmp, 'py');
fs.mkdirSync(pyOut, { recursive: true });

test('Python: her etiket 44,1 kHz mono 16-bit WAV üretir; süre doğru, tepe ~0,7, aynı girdi aynı ses', { skip: pySkip }, () => {
  for (const tag of S.SYNTH_TAGS) {
    const out = path.join(pyOut, `${tag}.wav`);
    const r = py(['--type', tag, '--duration', '1.2', '--out', out]);
    assert.strictEqual(r.status, 0, r.stderr);
    const w = readWav(out);
    assert.deepStrictEqual([w.format, w.channels, w.rate, w.bits], [1, 1, 44100, 16], tag);
    assert.ok(Math.abs(w.seconds - 1.2) < 1e-6, `${tag}: ${w.seconds} sn`);
    assert.ok(Math.abs(w.peak - 0.7) < 0.005, `${tag}: tepe ${w.peak}`);
  }
  const again = path.join(pyOut, 'whoosh-2.wav');
  py(['--type', 'whoosh', '--duration', '1.2', '--out', again]);
  assert.ok(fs.readFileSync(again).equals(fs.readFileSync(path.join(pyOut, 'whoosh.wav'))), 'sabit tohum: aynı dosya');
});

test('Python: bilinmeyen etiket hata verir; süre 0,1–10 sn arasına çekilir; NaN reddedilir', { skip: pySkip }, () => {
  const bad = py(['--type', 'kapi', '--duration', '1', '--out', path.join(pyOut, 'x.wav')]);
  assert.strictEqual(bad.status, 2);
  assert.match(bad.stderr, /invalid choice/);
  assert.ok(!fs.existsSync(path.join(pyOut, 'x.wav')));
  py(['--type', 'click', '--duration', '0.01', '--out', path.join(pyOut, 'short.wav')]);
  assert.ok(Math.abs(readWav(path.join(pyOut, 'short.wav')).seconds - 0.1) < 1e-6, '0,01 sn -> 0,1 sn');
  py(['--type', 'rain', '--duration', '50', '--out', path.join(pyOut, 'long.wav')]);
  assert.ok(Math.abs(readWav(path.join(pyOut, 'long.wav')).seconds - 10) < 1e-6, '50 sn -> 10 sn');
  assert.notStrictEqual(py(['--type', 'rain', '--duration', 'nan', '--out', path.join(pyOut, 'n.wav')]).status, 0);
  const nan = childProcess.spawnSync(PY, ['-c', 'import sys; sys.path.insert(0, sys.argv[1]); import numpy as np, sfx_gen; sfx_gen.finalize(np.array([0.1, np.nan]))', path.dirname(S.SCRIPT)], { encoding: 'utf8', windowsHide: true });
  assert.notStrictEqual(nan.status, 0);
  assert.match(nan.stderr, /NaN/);
});

test('Python + Node: gerçek üretim önbelleğe yazılır, ikinci çağrıda Python başlatılmaz', { skip: pySkip }, async () => {
  if (USER_PYTHON) process.env.SFX_PYTHON = USER_PYTHON;
  let runs = 0;
  const spy = (...a) => { runs++; return childProcess.execFile(...a); };
  const { log, logs } = quiet();
  const f = await S.generateSfx('heartbeat', 2.4, { execFile: spy, log });
  assert.ok(f, logs.join('\n'));
  assert.ok(Math.abs(readWav(f).seconds - 2.4) < 1e-6);
  assert.strictEqual(await S.generateSfx('heartbeat', 2.4, { execFile: spy, log }), f);
  assert.strictEqual(runs, 1);
  delete process.env.SFX_PYTHON;
});

