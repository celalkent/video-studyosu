// Network tests (real edge-tts): npm run test:live
// Requires internet and "pip install edge-tts". Not part of the default "npm test".
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tts-live-'));
process.env.AUDIO_CACHE_DIR = path.join(tmp, 'cache');
const edge = require('../../server/audio/providers/edge');
const tts = require('../../server/audio');
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));

test('Canlı: edge-tts Türkçe ses listesinde Emel ve Ahmet var', async () => {
  const voices = await edge.listVoices('tr-');
  const ids = voices.map((v) => v.id);
  console.log('Türkçe sesler:', voices.map((v) => `${v.id} (${v.gender})`).join(', '));
  assert.ok(ids.includes('tr-TR-EmelNeural'));
  assert.ok(ids.includes('tr-TR-AhmetNeural'));
});

test('Canlı: örnek sahne seslendirilir, süre ffprobe ile ölçülür, ikinci çağrı önbellekten gelir', async () => {
  const text = 'Gökyüzü gündüz mavi görünür, çünkü güneş ışığı havadaki küçük parçacıklara çarpar ve mavi renk her yöne saçılır.';
  const a = await tts.synthesize({ text, voice: 'tr-TR-EmelNeural', rate: 1 }, { provider: edge });
  console.log(`Örnek sahne: ${text.split(/\s+/).length} kelime → ${a.durationSec.toFixed(2)} sn (${path.basename(a.path)})`);
  assert.ok(a.durationSec > 3 && a.durationSec < 15);
  // WordBoundary: one timing per word, increasing, inside the audio
  assert.ok(a.wordTimings && a.wordTimings.length === text.split(/\s+/).length, `kelime zamanı: ${a.wordTimings && a.wordTimings.length}`);
  assert.ok(a.wordTimings.every((w, i) => i === 0 || w.start >= a.wordTimings[i - 1].start));
  assert.ok(a.wordTimings[a.wordTimings.length - 1].end <= a.durationSec + 0.05);
  console.log(`Kelime zamanları: ilk "${a.wordTimings[0].text}" ${a.wordTimings[0].start} sn, son ${a.wordTimings[a.wordTimings.length - 1].end} sn`);
  const b = await tts.synthesize({ text, voice: 'tr-TR-EmelNeural', rate: 1 }, { provider: edge });
  assert.strictEqual(b.cached, true);
  assert.deepStrictEqual(b.wordTimings, a.wordTimings);
  const fast = await tts.synthesize({ text, voice: 'tr-TR-EmelNeural', rate: 1.2 }, { provider: edge });
  console.log(`Aynı sahne %20 hızlı (rate=+20%): ${fast.durationSec.toFixed(2)} sn`);
  assert.ok(fast.durationSec < a.durationSec);
});

// Paid providers: only those with a key/credentials in .env are called (others are skipped, nothing is billed)
require('dotenv').config({ path: path.join(__dirname, '..', '..', '.env'), quiet: true });
const PAID = [
  { id: 'elevenlabs', has: () => !!process.env.ELEVENLABS_API_KEY && !!(process.env.VOICE_FEMALE || process.env.VOICE_ALL), voice: () => process.env.VOICE_FEMALE || process.env.VOICE_ALL },
  { id: 'azure', has: () => !!process.env.AZURE_SPEECH_KEY && !!process.env.AZURE_SPEECH_REGION, voice: () => 'tr-TR-EmelNeural' },
  { id: 'google', has: () => !!process.env.GOOGLE_APPLICATION_CREDENTIALS, voice: () => 'tr-TR:FEMALE' },
];
for (const p of PAID) {
  test(`Canlı: ${p.id} kısa bir cümleyi seslendirir`, { skip: p.has() ? false : `${p.id} anahtarı .env'de yok` }, async () => {
    const provider = tts.getProvider(p.id);
    const r = await tts.synthesize({ text: 'Merhaba, bu kısa bir denemedir.', voice: p.voice(), rate: 1 }, { provider });
    console.log(`${p.id}: ${r.durationSec.toFixed(2)} sn, kelime zamanı: ${r.wordTimings ? r.wordTimings.length : 'yok (orantılı dağıtılır)'}`);
    assert.ok(r.durationSec > 0.5);
  });
}

test('Canlı: biçimi doğru ama var olmayan ses adı hata döndürür', async () => {
  await assert.rejects(edge.synthesize({ text: 'Merhaba.', voice: 'tr-TR-OlmayanNeural', outPath: path.join(tmp, 'x.mp3') }), (e) => {
    console.log('Geçersiz ses hatası:', e.code, '-', e.userMessage);
    return e.code === 'INVALID_VOICE';
  });
});
