// Ses katmanı testleri (ağ kullanmaz): sahte sağlayıcı gerçek WAV dosyası yazar, süre ffprobe ile ölçülür.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ses-test-'));
process.env.OUT_DIR = path.join(tmp, 'out');
process.env.AUDIO_CACHE_DIR = path.join(tmp, 'cache', 'audio');
process.env.SFX_DIR = path.join(tmp, 'sfx');
fs.mkdirSync(process.env.SFX_DIR);
const A = require('../src/audio');
const CFG = require('../remotion/audioConfig');

function wav(file, sec) {
  const sr = 8000, n = Math.round(sr * sec), b = Buffer.alloc(44 + n * 2);
  b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(sr, 24); b.writeUInt32LE(sr * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) b.writeInt16LE(Math.round(Math.sin(i / 10) * 8000), 44 + i * 2);
  fs.writeFileSync(file, b);
}
wav(path.join(process.env.SFX_DIR, 'rain.wav'), 2);
wav(path.join(process.env.SFX_DIR, 'birds.wav'), 2);

// Sahte sağlayıcı: her kelime 0,4 sn konuşma
function fakeProvider() {
  const calls = [];
  return {
    calls, name: 'sahte', ext: 'wav', defaults: { VOICE_ALL: 'sahte-ses', VOICE_FEMALE: 'sahte-ses', VOICE_MALE: 'sahte-erkek' },
    async synthesize({ text, voice, rate, outPath }) { calls.push({ text, voice, rate }); const d = text.split(/\s+/).length * 0.4; wav(outPath, d); return { path: outPath, durationSec: d }; },
  };
}
const scenes = (n = 3, words = 9) => Array.from({ length: n }, (_, i) => ({ seconds: 5, text: `Bu ${i + 1}. sahnenin ${'uzun '.repeat(words - 4)}anlatım cümlesidir.`, motion: 'static', pose: 'talk' }));
const D = (o = {}) => ({ narration: true, sfx: true, voice: 'otomatik', ...o });

test('Türkçe metin temizliği: ğ ş ı ö ü ç korunur, anlam değişmez, işaretler okunur hale gelir', () => {
  const nfd = 'Işığın çöldeki gölgesi'.normalize('NFD');
  assert.strictEqual(A.cleanForSpeech(nfd), 'Işığın çöldeki gölgesi');
  assert.strictEqual(A.cleanForSpeech('Suyun %70’i — okyanuslarda 🌊'), "Suyun yüzde 70'i, okyanuslarda");
  assert.strictEqual(A.cleanForSpeech('Hava 25°C, örn. yazın'), 'Hava 25 santigrat derece, örneğin yazın');
  assert.strictEqual(A.cleanForSpeech('İğne, şeker, ılık, öğün, üzüm, çiçek.'), 'İğne, şeker, ılık, öğün, üzüm, çiçek.');
});

test('Test 1/7: sahneler ayrı seslendirilir, tek anlatım dosyasında birleşir; efekt yalnızca klasörde varsa eklenir', async () => {
  const p = fakeProvider();
  const sc = scenes();
  sc[0].sfx = 'rain';
  sc[1].sfx = 'uydurma-efekt';
  const r = await A.buildAudio({ scenes: sc }, D(), 'Herkes', 15, { provider: p, log: { warn() {} } });
  assert.strictEqual(p.calls.length, 3);
  assert.ok(r.audio.narration && fs.existsSync(r.audio.narration.file), 'tek anlatım dosyası');
  // birleşik dosya = parçalar + yalnızca süre ölçeğinin eklediği grup arası boşluklar (10 kelime x 0,4 sn)
  const parts = 3 * 10 * 0.4 + r.timing.scenes.reduce((a, s) => a + s.gapAfter, 0);
  assert.ok(Math.abs(r.audio.narration.seconds - parts) < 0.15, `${r.audio.narration.seconds} ~ ${parts}`);
  assert.deepStrictEqual(r.audio.sfx.map((x) => [x.scene, x.tag]), [[0, 'rain']]);
  assert.strictEqual(A.sfxFile('uydurma-efekt'), null);
  // efekt kapalıysa hiç efekt yok
  const r2 = await A.buildAudio({ scenes: sc }, D({ sfx: false }), 'Herkes', 15, { provider: p, log: { warn() {} } });
  assert.deepStrictEqual(r2.audio.sfx, []);
});

test('Test 6: önbellek — aynı metin + ses + sağlayıcı için servis ikinci kez çağrılmaz', async () => {
  const p = fakeProvider();
  const sc = scenes(3, 8);
  await A.buildAudio({ scenes: sc }, D(), 'Herkes', 15, { provider: p, log: { warn() {} } });
  const first = p.calls.length;
  await A.buildAudio({ scenes: sc }, D(), 'Herkes', 15, { provider: p, log: { warn() {} } });
  assert.strictEqual(first, 3);
  assert.strictEqual(p.calls.length, 3, 'ikinci üretimde çağrı olmamalı');
  await A.buildAudio({ scenes: sc }, D({ voice: 'erkek' }), 'Herkes', 15, { provider: p, log: { warn() {} } });
  assert.strictEqual(p.calls.length, 6, 'farklı ses yeni dosya ister');
});

test('Test 2: seslendirme kapalı → sessiz, hata yok, süreler aynen', async () => {
  const p = fakeProvider();
  const sc = scenes();
  const r = await A.buildAudio({ scenes: sc }, D({ narration: false, sfx: false }), 'Herkes', 15, { provider: p });
  assert.strictEqual(p.calls.length, 0);
  assert.deepStrictEqual(r.warnings, []);
  assert.deepStrictEqual(r.scenes.map((s) => s.seconds), [5, 5, 5]);
  assert.strictEqual(r.audio.narration, null);
  assert.deepStrictEqual(r.audio.sfx, []);
  assert.strictEqual(r.audio.provider, null);
  assert.strictEqual(r.timing.totalFrames, 450);
});

test('Test 3: ses servisi erişilemez → video sessiz, kullanıcıya açık uyarı', async () => {
  const p = { ...fakeProvider(), name: 'kopuk', async synthesize() { throw new Error('getaddrinfo ENOTFOUND speech.platform.bing.com'); } };
  const sc = scenes();
  sc[0].sfx = 'rain';
  const r = await A.buildAudio({ scenes: sc }, D(), 'Herkes', 15, { provider: p, log: { warn() {} } });
  assert.strictEqual(r.audio.narration, null);
  assert.strictEqual(r.audio.sfx[0].tag, 'rain', 'efektler yine çalar');
  assert.strictEqual(r.warnings.length, 1);
  assert.match(r.warnings[0], /sessiz/);
  assert.doesNotMatch(r.warnings[0], /ENOTFOUND/);
});

test('Test 5: süre — %10 içinde video tam seçilen süre; aşılırsa orantılı ölçek ve uyarı', () => {
  const { buildTimeline } = require('../remotion/timeline');
  const seg = (secs) => secs.map((s, i) => ({ text: `Sahne ${i + 1} metni burada.`, seconds: s }));
  // Rahat (%10 içinde kısa): son kare biraz uzar, toplam tam 15, uyarı yok, araya boşluk yok
  let t = buildTimeline(seg([4.4, 4.4, 4.4]), 15, A.TIMELINE_OPTS);
  assert.strictEqual(t.totalFrames, 450);
  assert.strictEqual(t.warning, null);
  assert.ok(t.scenes.every((s) => s.gapAfter === 0));
  // Çok uzun: konuşma hızlanır (en fazla MAX_SPEEDUP), uyarı
  t = buildTimeline(seg([8, 8, 8]), 15, A.TIMELINE_OPTS);
  assert.ok(t.warning, 'uyarı beklenir');
  assert.ok(t.rate > 1 && t.rate <= CFG.MAX_SPEEDUP + 1e-9);
});

test('Ses komutları: sesi kapat / efektleri kaldır / anlatıcıyı değiştir', () => {
  const d = D();
  assert.deepStrictEqual(A.parseAudioRequest('Sesi kapat', d, 'Herkes'), { changes: { narration: false }, only: true, summary: 'seslendirme kapatıldı' });
  assert.deepStrictEqual(A.parseAudioRequest('efektleri kaldır', d, 'Herkes').changes, { sfx: false });
  const v = A.parseAudioRequest('anlatıcıyı değiştir', d, 'Herkes');
  assert.ok(v.only && ['kadin', 'erkek'].includes(v.changes.voice));
  assert.strictEqual(A.parseAudioRequest('anlatıcıyı değiştir', { ...d, voice: 'erkek' }, 'Herkes').changes.voice, 'kadin');
  assert.strictEqual(A.parseAudioRequest('arka planı mavi yap, sesi kapat', d, 'Herkes').only, false);
  assert.strictEqual(A.parseAudioRequest('arka planı mavi yap', d, 'Herkes'), null);
});

test('Ses seviyeleri tek dosyada: anlatım 0 dB, efekt yaklaşık -18 dB', () => {
  assert.strictEqual(CFG.NARRATION_DB, 0);
  assert.strictEqual(CFG.SFX_DB, -18);
  assert.ok(Math.abs(CFG.dbToGain(-18) - 0.126) < 0.001);
});

test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
