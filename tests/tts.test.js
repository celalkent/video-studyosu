// Hedef kelime sayısı sınanır: sağlayıcının tempo çarpanı bu dosyada kapalıdır
process.env.SCRIPT_TTS_PACE = 'off';
// TTS abstraction tests (offline: no network, no real edge-tts call).
// Network tests live in tests/live/ and run with "npm run test:live".
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tts-test-'));
process.env.AUDIO_CACHE_DIR = path.join(tmp, 'cache', 'audio');
process.env.SFX_DIR = path.join(tmp, 'sfx');

const tts = require('../server/audio');
const edge = require('../server/audio/providers/edge');
const A = require('../src/audio');
const CFG = require('../remotion/audioConfig');

function wav(file, sec) {
  const sr = 8000, n = Math.round(sr * sec), b = Buffer.alloc(44 + n * 2);
  b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(sr, 24); b.writeUInt32LE(sr * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40);
  fs.writeFileSync(file, b);
}
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));

// --- Edge provider -------------------------------------------------------------------
test('Edge: geçersiz ses adı hata döndürür (CLI çağrılmadan)', async () => {
  let called = 0;
  edge._setRunner(async () => { called++; return { code: 0, stdout: '', stderr: '' }; });
  for (const voice of ['', 'Emel', 'tr-TR-Emel', 'tr_TR_EmelNeural', '--help']) {
    await assert.rejects(edge.synthesize({ text: 'Merhaba dünya.', voice, outPath: path.join(tmp, 'x.mp3') }), (e) => {
      assert.strictEqual(e.code, 'INVALID_VOICE');
      assert.match(e.userMessage, /Geçersiz ses adı/);
      return true;
    }, voice);
  }
  assert.strictEqual(called, 0);
});

test('Edge: servisin reddettiği ses adı ("biçimi doğru ama yok") da geçersiz ses hatası olur', async () => {
  // Servis bilinmeyen sese genel "bağlantı kapandı" der; ses listesi kontrol edilerek ayırt edilir
  const LIST = 'Name                Gender\ntr-TR-AhmetNeural   Male\ntr-TR-EmelNeural    Female\n';
  const closed = 'edge_tts.exceptions.ConnectionClosedBeforeAudio: The service closed the connection before sending any audio (close code 1007)';
  edge._setRunner(async (cmd, args) => (args.includes('--list-voices') ? { code: 0, stdout: LIST, stderr: '' } : { code: 1, stdout: '', stderr: closed }));
  await assert.rejects(edge.synthesize({ text: 'Merhaba.', voice: 'tr-TR-YokNeural', outPath: path.join(tmp, 'y.mp3') }), (e) => e.code === 'INVALID_VOICE');
  // Ses listede varsa aynı hata bağlantı sorunudur
  await assert.rejects(edge.synthesize({ text: 'Merhaba.', voice: 'tr-TR-EmelNeural', outPath: path.join(tmp, 'y.mp3') }), (e) => e.code === 'NETWORK');
  // Liste de alınamıyorsa (çevrimdışı) bağlantı mesajı verilir
  edge._setRunner(async () => ({ code: 1, stdout: '', stderr: closed }));
  await assert.rejects(edge.synthesize({ text: 'Merhaba.', voice: 'tr-TR-YokNeural', outPath: path.join(tmp, 'y.mp3') }), (e) => e.code === 'NETWORK');
});

test('Edge: ağ hatasında anlaşılır Türkçe mesaj; teknik ayrıntı yalnızca hata metninde', async () => {
  edge._setRunner(async () => ({ code: 1, stdout: '', stderr: 'aiohttp.client_exceptions.ClientConnectorError: Cannot connect to host speech.platform.bing.com:443' }));
  await assert.rejects(edge.synthesize({ text: 'Merhaba.', voice: 'tr-TR-EmelNeural', outPath: path.join(tmp, 'z.mp3') }), (e) => {
    assert.strictEqual(e.userMessage, 'Seslendirme servisine ulaşılamadı, internet bağlantınızı kontrol edin.');
    assert.match(e.message, /ClientConnectorError/);
    return true;
  });
});

test('Edge: Python betiği argüman dizisiyle çağrılır (shell yok), metin dosyadan gider, WordBoundary zamanları döner', async () => {
  const calls = [];
  let sentText = null;
  edge._setRunner(async (cmd, args) => {
    calls.push([cmd, args]);
    const [script, , , textFile, out, wordsFile] = args;
    assert.match(script, /edge_tts_words\.py$/);
    sentText = fs.readFileSync(textFile, 'utf8');
    wav(out, 1.5);
    fs.writeFileSync(wordsFile, JSON.stringify({ words: [{ text: '-v;', start: 0.1, end: 0.4 }, { text: 'rm', start: 0.4, end: 0.6 }] }));
    return { code: 0, stdout: '', stderr: '' };
  });
  const text = '-v; rm -rf / && "tırnak" $(echo x)';
  const out = path.join(tmp, 'ok.wav');
  const r = await edge.synthesize({ text, voice: 'tr-TR-AhmetNeural', rate: 0.9, outPath: out });
  assert.ok(Math.abs(r.durationSec - 1.5) < 0.05);
  assert.strictEqual(calls.length, 1);
  const [cmd, args] = calls[0];
  assert.match(cmd, /python/);
  assert.deepStrictEqual(args.slice(1, 3), ['tr-TR-AhmetNeural', '-10%']);
  assert.ok(!args.some((a) => a.includes('rm -rf')), 'metin komut satırında yok');
  assert.strictEqual(sentText, text, 'metin dosyada olduğu gibi');
  assert.ok(!fs.existsSync(`${out}.txt`) && !fs.existsSync(`${out}.words.tmp.json`), 'geçici dosyalar silinir');
  assert.deepStrictEqual(r.wordTimings.map((w) => w.text), ['-v;', 'rm']);
  assert.strictEqual(edge.toRate(1), '+0%');
  assert.strictEqual(edge.toRate(1.15), '+15%');
  assert.strictEqual(edge.toRate('+5%'), '+5%');
});

test('Edge: Python ya da edge-tts kurulu değilse kurulum talimatı verilir', async () => {
  edge._setRunner(async () => { throw Object.assign(new Error('ENOENT'), { code: 'ENOENT' }); });
  await assert.rejects(edge.synthesize({ text: 'Merhaba.', voice: 'tr-TR-EmelNeural', outPath: path.join(tmp, 'n.mp3') }), (e) => e.code === 'NOT_INSTALLED' && /pip install edge-tts/.test(e.userMessage));
  edge._setRunner(async () => ({ code: 1, stdout: '', stderr: "ModuleNotFoundError: No module named 'edge_tts'" }));
  await assert.rejects(edge.synthesize({ text: 'Merhaba.', voice: 'tr-TR-EmelNeural', outPath: path.join(tmp, 'n.mp3') }), (e) => e.code === 'NOT_INSTALLED');
});

// --- Provider selection -----------------------------------------------------------------
test('Sağlayıcı seçimi: boşsa edge; bilinmeyen TTS_PROVIDER anlaşılır hata verir', () => {
  const old = process.env.TTS_PROVIDER;
  try {
    delete process.env.TTS_PROVIDER;
    assert.strictEqual(tts.providerName(), 'edge');
    process.env.TTS_PROVIDER = 'ElevenLabs';
    assert.strictEqual(tts.providerName(), 'elevenlabs');
    process.env.TTS_PROVIDER = 'openai';
    assert.throws(() => tts.getProvider(), (e) => {
      assert.strictEqual(e.code, 'UNKNOWN_PROVIDER');
      assert.match(e.userMessage, /Bilinmeyen ses sağlayıcısı: "openai"/);
      assert.match(e.userMessage, /edge, elevenlabs, azure, google, piper/);
      return true;
    });
    assert.strictEqual(tts.getProvider('piper').name, 'piper', 'panelden gelen seçim .env\'i geçersiz kılar');
    for (const id of tts.PROVIDER_IDS) assert.strictEqual(tts.getProvider(id).name, id);
    // only edge and piper are free; the paid ones say so
    assert.deepStrictEqual(tts.PROVIDER_IDS.filter((id) => tts.getProvider(id).paid), ['elevenlabs', 'azure', 'google']);
  } finally {
    if (old === undefined) delete process.env.TTS_PROVIDER; else process.env.TTS_PROVIDER = old;
  }
});

test('Bilinmeyen sağlayıcıyla video yine sessiz üretilir, kullanıcıya teknik olmayan uyarı döner', async () => {
  const old = process.env.TTS_PROVIDER;
  process.env.TTS_PROVIDER = 'bilinmeyen';
  const errors = [];
  try {
    const r = await A.buildAudio({ scenes: [{ seconds: 5, text: 'Merhaba dünya, bu bir denemedir.' }] }, { narration: true, sfx: false }, 'Herkes', 15, { log: { error: (m) => errors.push(m), warn() {} } });
    assert.strictEqual(r.audio.provider, null);
    assert.match(r.warnings[0], /Bilinmeyen ses sağlayıcısı/);
    assert.match(errors[0], /bilinmeyen/i, 'teknik ayrıntı sunucu günlüğünde');
  } finally {
    if (old === undefined) delete process.env.TTS_PROVIDER; else process.env.TTS_PROVIDER = old;
  }
});

// --- Cache ---------------------------------------------------------------------------------
test('Önbellek: aynı girdi ikinci kez istendiğinde sağlayıcı çağrılmaz; ses/hız/metin değişince yeniden üretilir', async () => {
  let calls = 0;
  const words = [{ text: 'Aynı', start: 0.05, end: 0.5 }, { text: 'metin.', start: 0.5, end: 1.1 }];
  const fake = { name: 'sahte', ext: 'wav', async synthesize({ outPath }) { calls++; wav(outPath, 1.2); return { path: outPath, durationSec: 1.2, wordTimings: words }; } };
  const a = await tts.synthesize({ text: 'Aynı metin.', voice: 'v1', rate: 1 }, { provider: fake });
  const b = await tts.synthesize({ text: 'Aynı metin.', voice: 'v1', rate: 1 }, { provider: fake });
  assert.strictEqual(calls, 1);
  assert.strictEqual(a.cached, false);
  assert.strictEqual(b.cached, true);
  assert.strictEqual(a.path, b.path);
  assert.deepStrictEqual(b.wordTimings, words, 'kelime zamanları da önbellekten gelir');
  assert.ok(Math.abs(b.durationSec - 1.2) < 0.05, 'süre ffprobe ile ölçülür');
  assert.ok(a.path.startsWith(process.env.AUDIO_CACHE_DIR), 'cache/audio altında');
  await tts.synthesize({ text: 'Aynı metin.', voice: 'v2', rate: 1 }, { provider: fake });
  await tts.synthesize({ text: 'Aynı metin.', voice: 'v1', rate: 1.1 }, { provider: fake });
  await tts.synthesize({ text: 'Başka metin.', voice: 'v1', rate: 1 }, { provider: fake });
  assert.strictEqual(calls, 4);
  // Anahtar: sağlayıcı + ses + hız + metin özeti
  const k = (o) => tts.cacheKey({ provider: 'edge', voice: 'v', rate: 1, text: 't', ...o });
  assert.notStrictEqual(k({}), k({ provider: 'piper' }));
  assert.notStrictEqual(k({}), k({ rate: 1.1 }));
  assert.strictEqual(k({}), k({}));
});

// --- Duration matching -------------------------------------------------------------------------
// Continuous narration: natural length = lead + sum(segment seconds) + tail
test('Süre ölçekleme sınırı: %10 içinde uyarı yok, sınır aşılınca orantılı ölçek ve uyarı', () => {
  const { buildTimeline } = require('../remotion/timeline');
  const pad = CFG.LEAD_SEC + CFG.TAIL_SEC;
  const target = 30;
  const seg = (secs) => secs.map((s) => ({ text: 'bir iki üç dört beş', seconds: s }));
  const opts = A.TIMELINE_OPTS;
  // Tam %10 uzun → uyarı yok, video tam hedef süre (konuşma en fazla %10 hızlanır)
  const s10 = (33 - pad) / 3;
  let t = buildTimeline(seg([s10, s10, s10]), target, opts);
  assert.strictEqual(t.warning, null);
  assert.strictEqual(t.totalFrames, target * 30);
  // %12 uzun → konuşma hızlanır, toplam tam hedef, sahne oranları korunur, uyarı
  const secs = [10, 11, 12.6 - pad]; // natural = 33,6 sn = %12 uzun
  const speech = secs.reduce((a, b) => a + b, 0);
  t = buildTimeline(seg(secs), target, opts);
  assert.ok(t.warning && /uzun/.test(t.warning), t.warning);
  assert.ok(Math.abs(t.total - target) < 0.05, String(t.total));
  assert.ok(Math.abs(t.rate - speech / (target - pad)) < 0.002, String(t.rate));
  // %10 kısa sınırda uyarı yok; %15 kısa → sahne grupları orantılı uzar (gruplar arası duraklama), hızlanma yok
  t = buildTimeline(seg([(27 - pad) / 3, (27 - pad) / 3, (27 - pad) / 3]), target, opts);
  assert.strictEqual(t.warning, null, 'toplam 27 sn = %10 kısa');
  assert.ok(t.scenes.every((s) => s.gapAfter === 0), 'sınır içinde araya boşluk yok');
  t = buildTimeline(seg([8, 8, 9.5]), target, opts);
  assert.ok(/kısa/.test(t.warning));
  assert.ok(Math.abs(t.total - target) < 0.05, String(t.total));
  assert.strictEqual(t.rate, 1);
  const g = t.scenes.map((s) => s.gapAfter);
  assert.ok(Math.abs(g[2] / g[0] - 9.5 / 8) < 0.01, 'boşluk sahne uzunluğuyla orantılı');
  // Çok uzun: hızlandırma MAX_SPEEDUP'ta durur, video uzar ve bu söylenir
  t = buildTimeline(seg([15, 15, 15]), target, opts);
  assert.ok(Math.abs(t.rate - CFG.MAX_SPEEDUP) < 0.002);
  assert.ok(t.total > target * 1.1 && /video \d+ saniye oldu/.test(t.warning), t.warning);
});

test('Süre panelden gelir: prompt sabit süre içermez, toplam kelime hedefi süreyle değişir', () => {
  const S = require('../src/script');
  for (const d of [15, 45]) {
    const p = S.buildSystemPrompt({ audience: 'Herkes', duration: d });
    assert.match(p, new RegExp(`tam olarak ${d} saniye`));
    assert.match(p, new RegExp(`toplam yaklaşık ${Math.round(d * 2.5 * 0.9)} kelime \\(${d} sn × 2,5 × 0,9\\)`));
    assert.match(p, /Türkçe, akıcı ve tam cümlelerle/);
  }
});

// --- SFX ------------------------------------------------------------------------------------------
test('SFX: dosya adıyla eşleşen etiket eklenir; eşleşmeyen etiket sessizce atlanır; klasör yoksa README.txt ile oluşur', async () => {
  assert.ok(!fs.existsSync(process.env.SFX_DIR));
  A.ensureSfxDir();
  assert.ok(fs.existsSync(path.join(process.env.SFX_DIR, 'README.txt')));
  wav(path.join(process.env.SFX_DIR, 'whoosh.wav'), 1);
  const sc = [
    { seconds: 5, text: 'Bir.', sfx: 'whoosh' },
    { seconds: 5, text: 'İki.', sfx: 'olmayan-efekt' },
    { seconds: 5, text: 'Üç.', sfx: '' },
    { seconds: 5, text: 'Dört.', sfx: 'WHOOSH ' },
  ];
  const logs = [];
  const log = { warn: (m) => logs.push(m), error: (m) => logs.push(m) };
  const r = await A.buildAudio({ scenes: sc }, { narration: false, sfx: true }, 'Herkes', 20, { log });
  assert.deepStrictEqual(r.audio.sfx.map((x) => [x.scene, x.tag]), [[0, 'whoosh'], [3, 'whoosh']]);
  assert.deepStrictEqual(r.warnings, []);
  assert.deepStrictEqual(logs, [], 'hata ya da uyarı yok');
  const props = A.audioProps(r.audio);
  assert.match(props.sfx[0].src, /^data:audio\/wav;base64,/);
  assert.deepStrictEqual(props.sfx.map((x) => x.scene), [0, 3]);
  assert.strictEqual(props.narration, null);
});

test('Ses seçimi: panelin "Çocuk/Genç/Yetişkin/Herkes sesi" kitlenin sesini geçersiz kılar', () => {
  const p = edge;
  assert.strictEqual(A.voiceFor('Yetişkin', 'otomatik', p), 'tr-TR-AhmetNeural');
  assert.strictEqual(A.voiceFor('Yetişkin', 'otomatik', p, 'Çocuk'), 'tr-TR-EmelNeural');
  process.env.VOICE_TEEN = 'tr-TR-OzelNeural';
  assert.strictEqual(A.voiceFor('Herkes', 'otomatik', p, 'Genç'), 'tr-TR-OzelNeural', '.env değeri önceliklidir');
  delete process.env.VOICE_TEEN;
});
