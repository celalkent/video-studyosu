// Diyalog: kim konuşur (video), hangi sesle (ses)
const test = require('node:test');
const assert = require('node:assert');
const { speakerIndex, focusIndex, isDialogue } = require('../remotion/speaker');
const A = require('../src/audio');

test('speakerIndex: eski videolarda sırayla; diyalogda adı geçen konuşur, anlatıcıda kimse', () => {
  const ids = ['cocuk', 'ogretmen'];
  assert.deepStrictEqual([0, 1, 2].map((i) => speakerIndex({}, i, ids)), [0, 1, 0]);
  assert.strictEqual(speakerIndex({ speaker: 'ogretmen' }, 0, ids), 1);
  assert.strictEqual(speakerIndex({ speaker: 'anlatici' }, 0, ids), -1);
  assert.strictEqual(speakerIndex({ speaker: 'kedi' }, 0, ids), -1, 'sahnede olmayan konuşan: ağız oynamaz');
  assert.strictEqual(focusIndex({ speaker: 'anlatici' }, 3, ids), 1, 'anlatıcı satırında kamera sırayla');
  assert.strictEqual(speakerIndex({}, 0, []), -1);
  assert.ok(isDialogue([{ speaker: 'anlatici' }, { speaker: 'cocuk' }]));
  assert.ok(!isDialogue([{ speaker: 'anlatici' }, {}]));
});

test('speakerVoices: her konuşana anlatıcıdan ve birbirinden farklı ses; ses yetmezse paylaşılır', () => {
  const provider = { name: 'x', defaults: { VOICE_CHILD: 'c', VOICE_TEEN: 't', VOICE_ADULT: 'a', VOICE_ALL: 'n', VOICE_FEMALE: 'n', VOICE_MALE: 'a' } };
  const scenes = [{ speaker: 'anlatici' }, { speaker: 'cocuk' }, { speaker: 'anne' }, { speaker: 'baba' }, {}];
  const saved = Object.fromEntries(Object.keys(provider.defaults).map((k) => [k, process.env[k]]));
  for (const k of Object.keys(saved)) delete process.env[k];
  try {
    const r = A.speakerVoices(scenes, 'n', { provider });
    assert.strictEqual(r.voices.cocuk, 'c');
    assert.strictEqual(r.voices.baba, 'a');
    assert.notStrictEqual(r.voices.anne, 'n', 'anlatıcının sesi kullanılmaz');
    assert.strictEqual(new Set(Object.values(r.voices)).size, 3);
    assert.strictEqual(r.shared, false);
    // seçilen manken: tariften kadın sesi
    const m = A.speakerVoices([{ speaker: 'm1' }], 'a', { provider, describe: { m1: 'Ayşe, genç bir kadın' } });
    assert.strictEqual(m.voices.m1, 'n');
    const two = { name: 'y', defaults: { VOICE_CHILD: 'e', VOICE_TEEN: 'h', VOICE_ADULT: 'h', VOICE_ALL: 'e', VOICE_FEMALE: 'e', VOICE_MALE: 'h' } };
    const s = A.speakerVoices(scenes, 'e', { provider: two });
    assert.strictEqual(s.shared, true);
    assert.ok(Object.values(s.voices).every((v) => v === 'h'));
    assert.deepStrictEqual(A.speakerVoices([{}, { speaker: 'anlatici' }], 'n', { provider }).voices, {});
  } finally {
    for (const [k, v] of Object.entries(saved)) if (v !== undefined) process.env[k] = v;
  }
});

test('duygu: ElevenLabs duyguya göre ses ayarı gönderir, önbellek anahtarı duyguyu içerir; desteklemeyen sağlayıcı yok sayar', async () => {
  const tts = require('../server/audio');
  const el = require('../server/audio/providers/elevenlabs');
  assert.ok(el.emotions && el.EMOTION_SETTINGS.heyecan.stability < el.EMOTION_SETTINGS.sakin.stability);
  const a = tts.cacheKey({ provider: 'elevenlabs', voice: 'v', text: 'Merhaba dünya.' });
  assert.strictEqual(a, tts.cacheKey({ provider: 'elevenlabs', voice: 'v', text: 'Merhaba dünya.', emotion: null }), 'duygusuz anahtar eskisiyle aynı');
  assert.notStrictEqual(a, tts.cacheKey({ provider: 'elevenlabs', voice: 'v', text: 'Merhaba dünya.', emotion: 'merak' }));
  const seen = [];
  const fake = { name: 'sahte', ext: 'mp3', synthesize: async (o) => { seen.push(o.emotion); require('fs').writeFileSync(o.outPath, 'x'); return { path: o.outPath, durationSec: 1, wordTimings: null }; } };
  const os = require('os');
  const prev = process.env.AUDIO_CACHE_DIR;
  process.env.AUDIO_CACHE_DIR = require('fs').mkdtempSync(require('path').join(os.tmpdir(), 'tts-'));
  try {
    await tts.synthesize({ text: `Duygusuz ${Date.now()}.`, voice: 'v', emotion: 'merak' }, { provider: fake, log: { warn() {} } });
    await tts.synthesize({ text: `Duygulu ${Date.now()}.`, voice: 'v', emotion: 'merak' }, { provider: { ...fake, emotions: true }, log: { warn() {} } });
    assert.deepStrictEqual(seen, [null, 'merak']);
  } finally {
    if (prev === undefined) delete process.env.AUDIO_CACHE_DIR; else process.env.AUDIO_CACHE_DIR = prev;
  }
});
