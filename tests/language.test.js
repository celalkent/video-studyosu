// English videos (design.language = "en") and the multi-model Piper provider (en_US-bryce-medium).
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const theme = require('../remotion/theme');
const script = require('../src/script');
const audio = require('../src/audio');
const piper = require('../server/audio/providers/piper');

const withEnv = (vars, fn) => {
  const old = {};
  for (const k of Object.keys(vars)) { old[k] = process.env[k]; if (vars[k] === undefined) delete process.env[k]; else process.env[k] = vars[k]; }
  try { return fn(); } finally { for (const k of Object.keys(old)) { if (old[k] === undefined) delete process.env[k]; else process.env[k] = old[k]; } }
};
const CLEAR = { VOICE_ALL: undefined, VOICE_CHILD: undefined, VOICE_FEMALE: undefined, VOICE_MALE: undefined, EN_VOICE_ALL: undefined, EN_VOICE_CHILD: undefined, EN_VOICE_FEMALE: undefined, EN_VOICE_MALE: undefined };

test('Dil: eski videolar Türkçe kalır, "en" saklanır, bilinmeyen değer Türkçe olur', () => {
  assert.strictEqual(theme.normalizeDesign({}).language, 'tr');
  assert.strictEqual(theme.normalizeDesign({ language: 'en' }, 'Çocuk').language, 'en');
  assert.strictEqual(theme.normalizeDesign({ language: 'de' }).language, 'tr');
  assert.ok(!theme.DESIGN_KEYS.includes('language'), 'dil, yapay zekânın değiştirebildiği tasarım alanlarında değil');
});

test('Senaryo talimatı: İngilizce videoda metin İngilizce istenir, örnekler İngilizcedir', () => {
  const en = script.buildSystemPrompt({ audience: 'Herkes', duration: 30, language: 'en' });
  assert.match(en, /İNGİLİZCE/);
  assert.match(en, /"narration" alanını İngilizce \(English\)/);
  assert.match(en, /When two magnets face each other/); // cümle yapısı örneği videonun dilinde
  assert.doesNotMatch(en, /Zıt kutuplar/);
  assert.doesNotMatch(en, /Anne baba birleşir/);
  const tr = script.buildSystemPrompt({ audience: 'Herkes', duration: 30 });
  assert.doesNotMatch(tr, /İNGİLİZCE/);
  assert.match(tr, /"narration" alanını Türkçe/);
  const rev = script.buildReviseMessages({ topic: 'x', audience: 'Herkes', duration: 15, design: theme.normalizeDesign({ language: 'en' }), request: 'daha kısa', current: { title: 't', plan: { mood: 'sakin', palette: ['#112233', '#445566', '#778899'], characters: ['ogretmen'], background: 'sinif' }, scenes: [{ seconds: 5, text: 'This is a full sentence here.' }] } });
  assert.match(rev[0].content, /İNGİLİZCE/);
});

test('Düzeltme: yapay zekâ videonun dilini değiştiremez', () => {
  const design = theme.normalizeDesign({ language: 'en' });
  const current = { title: 'Rainbows', plan: { mood: 'sakin', palette: ['#112233', '#445566', '#778899'], characters: ['ogretmen'], background: 'gokyuzu' }, scenes: [{ seconds: 5, text: 'Rainbows appear after the rain.' }] };
  const r = script.applyRevision({ scope: 'tasarim', design: { language: 'tr', style: 'sade' } }, { current, design, audience: 'Herkes', duration: 5 });
  assert.strictEqual(r.design.language, 'en');
});

test('Konu önerisi, detaylandırma ve sahne önerisi dile uyar', async () => {
  const seen = [];
  const chat = (answer) => async (msgs) => { seen.push(msgs[0].content); return JSON.stringify(answer); };
  await script.suggestTopics({ seed: '', audience: 'Herkes', language: 'en' }, { chat: chat({ topics: ['Why is the sky blue?', 'How do bees make honey?', 'What are clouds made of?'] }), log: {} });
  await script.expandTopic({ topic: 'gökkuşağı', language: 'en' }, { chat: chat({ summary: 'Rainbows form when sunlight meets raindrops.', points: ['Light bends', 'Colors split', 'We see an arc'] }), log: {} });
  await script.suggestScene({ topic: 'x', audience: 'Herkes', scenes: [{ seconds: 5, text: 'Rainbows are beautiful arcs.' }], index: 0, language: 'en' }, { chat: chat({ narration: 'Sunlight bends inside each raindrop.', note: '' }), log: {} });
  assert.match(seen[0], /İngilizce \(English\) yazılmış/);
  assert.match(seen[1], /İngilizce \(English\) cümle/);
  assert.match(seen[2], /İngilizce \(English\) senaryo/);
  await script.expandTopic({ topic: 'gökkuşağı' }, { chat: chat({ summary: 'Gökkuşağı yağmurdan sonra oluşur.', points: ['a', 'b', 'c'] }), log: {} });
  assert.match(seen[3], /Türkçe cümle/);
});

test('Ses seçimi: İngilizce videoda her sağlayıcı İngilizce ses kullanır; .env EN_VOICE_* öncelikli', () => withEnv(CLEAR, () => {
  const edge = audio.getProvider('edge');
  assert.strictEqual(audio.voiceFor('Herkes', 'otomatik', edge, null, 'en'), 'en-US-JennyNeural');
  assert.strictEqual(audio.voiceFor('Çocuk', 'otomatik', edge, null, 'en'), 'en-US-AnaNeural');
  assert.strictEqual(audio.voiceFor('Herkes', 'erkek', edge, null, 'en'), 'en-US-GuyNeural');
  assert.strictEqual(audio.voiceFor('Herkes', 'otomatik', edge), 'tr-TR-EmelNeural', 'Türkçe değişmedi');
  assert.strictEqual(audio.voiceFor('Herkes', 'kadin', audio.getProvider('google'), null, 'en'), 'en-US:FEMALE');
  assert.strictEqual(audio.voiceFor('Yetişkin', 'otomatik', audio.getProvider('piper'), null, 'en'), 'en_US-bryce-medium');
  withEnv({ EN_VOICE_ALL: 'en-GB-SoniaNeural' }, () => assert.strictEqual(audio.voiceFor('Herkes', 'otomatik', edge, null, 'en'), 'en-GB-SoniaNeural'));
  // ElevenLabs is multilingual: without EN_VOICE_* English reuses the configured voice ids
  withEnv({ VOICE_ALL: 'voice-tr-id' }, () => assert.strictEqual(audio.voiceFor('Herkes', 'otomatik', audio.getProvider('elevenlabs'), null, 'en'), 'voice-tr-id'));
  // Nothing set: ElevenLabs uses its own English voices, not the Turkish ones
  const el = audio.getProvider('elevenlabs');
  assert.notStrictEqual(audio.voiceFor('Herkes', 'otomatik', el, null, 'en'), audio.voiceFor('Herkes', 'otomatik', el));
  withEnv({ ELEVENLABS_EN_VOICE_ALL: 'voice-en-id' }, () => assert.strictEqual(audio.voiceFor('Herkes', 'otomatik', el, null, 'en'), 'voice-en-id'));
}));

test('Metin temizliği İngilizce okunuşu kullanır; Türkçe aynı kalır', () => {
  assert.strictEqual(audio.cleanForSpeech('About 70% of it — water & ice, e.g. 15°C.', 'en'), 'About 70 percent of it, water and ice, for example 15 degrees Celsius.');
  assert.strictEqual(audio.cleanForSpeech('%70 su & buz, örn. 15°C.'), 'yüzde 70 su ve buz, örneğin 15 santigrat derece.');
});

test('Piper: ses adı models/piper içindeki modele çözülür; geçersiz ad ve yol kabul edilmez', () => withEnv({ PIPER_VOICES_DIR: undefined, PIPER_MODEL: undefined }, () => {
  assert.strictEqual(piper.modelPath('en_US-bryce-medium'), path.join(__dirname, '..', 'models', 'piper', 'en_US-bryce-medium.onnx'));
  assert.strictEqual(piper.modelPath('../../secret'), null);
  assert.strictEqual(piper.modelPath('en_US-bryce-medium; rm -rf'), null);
  assert.strictEqual(piper.modelPath('relative/model.onnx'), null);
  assert.strictEqual(piper.modelPath(''), null, 'boş ses + PIPER_MODEL yok');
  withEnv({ PIPER_MODEL: 'C:\\piper\\tr_TR-dfki-medium.onnx' }, () => assert.strictEqual(piper.modelPath(''), 'C:\\piper\\tr_TR-dfki-medium.onnx'));
}));

test('Piper: geçersiz ses adında kullanıcıya sade hata, program çalışmaz', async () => {
  await assert.rejects(piper.synthesize({ text: 'Hello there.', voice: 'bad voice', outPath: path.join(os.tmpdir(), 'x.wav') }), (e) => e.code === 'INVALID_VOICE' && /en_US-bryce-medium/.test(e.userMessage));
});

const bryce = piper.modelPath('en_US-bryce-medium');
test('Piper + Bryce: gerçek İngilizce seslendirme (model kuruluysa)', { skip: !fs.existsSync(bryce) && 'npm run piper:setup ile kurulur' }, async () => {
  assert.deepStrictEqual(piper.languages().includes('en'), true);
  assert.strictEqual((await piper.available()).ok, true);
  const out = path.join(os.tmpdir(), `bryce-test-${process.pid}.wav`);
  try {
    const r = await piper.synthesize({ text: 'Plants turn sunlight into food.', voice: 'en_US-bryce-medium', outPath: out, rate: 1 });
    assert.ok(r.durationSec > 1 && r.durationSec < 6, `süre ${r.durationSec}`);
    assert.strictEqual(r.wordTimings, null);
  } finally {
    fs.rmSync(out, { force: true });
  }
});

test('English video: built-in speaker names in the subtitle tag are English, Turkish stays Turkish', () => {
  const { speakerName } = require('../remotion/speaker');
  const { CHARACTERS } = require('../remotion/catalog');
  assert.strictEqual(speakerName('bilimci', { characters: CHARACTERS, language: 'en' }), 'Scientist');
  assert.strictEqual(speakerName('cocuk', { characters: CHARACTERS, language: 'en' }), 'Kid');
  assert.strictEqual(speakerName('bilimci', { characters: CHARACTERS, language: 'tr' }), 'Bilim insanı');
  for (const id of Object.keys(CHARACTERS)) assert.ok(speakerName(id, { characters: CHARACTERS, language: 'en' }), `${id} has an English name`);
  // a chosen manken keeps the name the user gave it
  assert.strictEqual(speakerName('m1', { mankens: { byId: { m1: { name: 'Ayşe' } } }, language: 'en' }), 'Ayşe');
});
