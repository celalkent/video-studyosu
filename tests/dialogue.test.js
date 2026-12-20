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
    // kadın sesleri (c, n) bitti: anne erkek sese (t) düşmez, kız çocukla aynı kadın sesi paylaşır
    assert.strictEqual(r.voices.anne, 'c', 'kadına erkek ses verilmez; anlatıcının sesi de son çare');
    assert.strictEqual(r.shared, true);
    // seçilen manken: tariften kadın sesi
    const m = A.speakerVoices([{ speaker: 'm1' }], 'a', { provider, describe: { m1: 'Ayşe, genç bir kadın' } });
    assert.strictEqual(m.voices.m1, 'n');
    assert.strictEqual(A.speakerVoices([{ speaker: 'm2' }], 'a', { provider, describe: { m2: 'Ali, erkek çocuk' } }).voices.m2, 't');
    const two = { name: 'y', defaults: { VOICE_CHILD: 'e', VOICE_TEEN: 'h', VOICE_ADULT: 'h', VOICE_ALL: 'e', VOICE_FEMALE: 'e', VOICE_MALE: 'h' } };
    const s = A.speakerVoices(scenes, 'e', { provider: two });
    assert.strictEqual(s.shared, true);
    assert.deepStrictEqual(s.voices, { cocuk: 'e', anne: 'e', baba: 'h' }, 'iki sesli sağlayıcıda da cinsiyet korunur');
    // son videodaki durum (ElevenLabs İngilizce, anlatıcı Daniel): bilim insanı erkek, kız çocuk kadın sesle konuşur
    const el = require('../server/audio/providers/elevenlabs');
    const g = A.speakerVoices([{ speaker: 'bilimci' }, { speaker: 'cocuk' }], el.defaultsEn.VOICE_ADULT, { provider: el, language: 'en' });
    assert.strictEqual(g.voices.bilimci, el.defaultsEn.VOICE_TEEN, 'bilim insanı: Liam (erkek)');
    assert.strictEqual(g.voices.cocuk, el.defaultsEn.VOICE_CHILD, 'kız çocuk: Bella (kadın)');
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

test('ElevenLabs v4: duygu ses etiketiyle gider, stil/hız gönderilmez, etiket kelime zamanlarına girmez; önbellek modele göre ayrılır', async () => {
  const el = require('../server/audio/providers/elevenlabs');
  const tts = require('../server/audio');
  const os = require('os');
  const path = require('path');
  const fs = require('fs');
  const old = { m: process.env.ELEVENLABS_MODEL, k: process.env.ELEVENLABS_API_KEY };
  process.env.ELEVENLABS_MODEL = 'eleven_v4';
  process.env.ELEVENLABS_API_KEY = process.env.ELEVENLABS_API_KEY || 'test-key';
  const sent = [];
  const chars = '[curious] Merhaba dünya.'.split('');
  el._setClientFactory(() => ({ textToSpeech: { convertWithTimestamps: async (voice, req) => { sent.push(req); return { audioBase64: Buffer.from('x').toString('base64'), alignment: { characters: chars, characterStartTimesSeconds: chars.map((_, i) => i * 0.05), characterEndTimesSeconds: chars.map((_, i) => i * 0.05 + 0.04) } }; } } }));
  const out = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'v4-')), 'a.mp3');
  const media = require('../server/audio/media');
  const md = media.mediaDuration;
  try {
    let r;
    try { r = await el.synthesize({ text: 'Merhaba dünya.', voice: 'v', emotion: 'merak', outPath: out }); } catch (e) { if (!/süresi okunamadı|ffprobe/.test(e.message)) throw e; /* sahte ses dosyası ölçülemez */ }
    assert.strictEqual(sent[0].text, '[curious] Merhaba dünya.');
    assert.strictEqual(sent[0].modelId, 'eleven_v4');
    assert.deepStrictEqual(Object.keys(sent[0].voiceSettings).sort(), ['similarityBoost', 'stability']);
    if (r) assert.deepStrictEqual(r.wordTimings.map((w) => w.text), ['Merhaba', 'dünya.']);
    assert.strictEqual(el.cacheTag, 'eleven_v4');
    const a = tts.cacheKey({ provider: 'elevenlabs', voice: 'v', text: 't' });
    assert.notStrictEqual(a, tts.cacheKey({ provider: 'elevenlabs', voice: 'v', text: 't', model: 'eleven_v4' }), 'v4 eski v2 önbelleğini kullanmaz');
    process.env.ELEVENLABS_MODEL = 'eleven_multilingual_v2';
    assert.strictEqual(el.cacheTag, null, 'v2 önbellek anahtarı değişmez');
  } finally {
    media.mediaDuration = md;
    if (old.m === undefined) delete process.env.ELEVENLABS_MODEL; else process.env.ELEVENLABS_MODEL = old.m;
    if (old.k === undefined) delete process.env.ELEVENLABS_API_KEY; else process.env.ELEVENLABS_API_KEY = old.k;
  }
});
