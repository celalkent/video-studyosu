// Paid TTS providers, offline: the SDK clients / fetch are replaced with fakes. No network, no billing.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'prov-test-'));
const eleven = require('../server/audio/providers/elevenlabs');
const azure = require('../server/audio/providers/azure');
const google = require('../server/audio/providers/google');
const { wordsFromChars } = require('../server/audio/providers/common');

function wavBytes(sec) {
  const sr = 8000, n = Math.round(sr * sec), b = Buffer.alloc(44 + n * 2);
  b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(sr, 24); b.writeUInt32LE(sr * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40);
  return b;
}
const env = (vars, fn) => async () => {
  const old = {};
  for (const k of Object.keys(vars)) { old[k] = process.env[k]; if (vars[k] == null) delete process.env[k]; else process.env[k] = vars[k]; }
  try { await fn(); } finally { for (const k of Object.keys(old)) { if (old[k] === undefined) delete process.env[k]; else process.env[k] = old[k]; } }
};
const out = (n) => path.join(tmp, n);
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));

test('Karakter hizalaması kelime zamanlarına çevrilir', () => {
  const text = 'Su  akar.';
  const chars = [...text];
  const w = wordsFromChars({ characters: chars, characterStartTimesSeconds: chars.map((_, i) => i * 0.1), characterEndTimesSeconds: chars.map((_, i) => i * 0.1 + 0.1) });
  assert.deepStrictEqual(w, [{ text: 'Su', start: 0, end: 0.2 }, { text: 'akar.', start: 0.4, end: 0.9 }]);
});

test('ElevenLabs (v2): resmî SDK ile zaman damgalı seslendirme; kelime zamanları döner', env({ ELEVENLABS_API_KEY: 'test-key', ELEVENLABS_MODEL: 'eleven_multilingual_v2' }, async () => {
  const seen = [];
  const chars = [...'Merhaba dünya'];
  eleven._setClientFactory((apiKey) => ({
    textToSpeech: { async convertWithTimestamps(voice, req) { seen.push({ apiKey, voice, req }); return { audioBase64: wavBytes(1.3).toString('base64'), alignment: { characters: chars, characterStartTimesSeconds: chars.map((_, i) => i * 0.1), characterEndTimesSeconds: chars.map((_, i) => i * 0.1 + 0.1) } }; } },
  }));
  const r = await eleven.synthesize({ text: 'Merhaba dünya', voice: 'voice123', rate: 1.5, outPath: out('e.mp3') });
  assert.strictEqual(seen[0].apiKey, 'test-key');
  assert.strictEqual(seen[0].voice, 'voice123');
  assert.strictEqual(seen[0].req.modelId, 'eleven_multilingual_v2');
  assert.strictEqual(seen[0].req.voiceSettings.speed, 1.2, 'hız 0,7-1,2 aralığına sıkıştırılır');
  assert.deepStrictEqual(r.wordTimings.map((x) => x.text), ['Merhaba', 'dünya']);
  assert.ok(Math.abs(r.durationSec - 1.3) < 0.05);
}));

test('ElevenLabs (v4, varsayılan): duygu etiketi, stil/hız yok; hız ffmpeg ile, kelime zamanları ölçeklenir, etiket ayıklanır', env({ ELEVENLABS_API_KEY: 'test-key', ELEVENLABS_MODEL: null }, async () => {
  const seen = [];
  const chars = [...'[excited] Merhaba dünya'];
  eleven._setClientFactory(() => ({
    textToSpeech: { async convertWithTimestamps(voice, req) { seen.push(req); return { audioBase64: wavBytes(1.5).toString('base64'), alignment: { characters: chars, characterStartTimesSeconds: chars.map((_, i) => i * 0.06), characterEndTimesSeconds: chars.map((_, i) => i * 0.06 + 0.06) } }; } },
  }));
  const r = await eleven.synthesize({ text: 'Merhaba dünya', voice: 'v', rate: 1.25, emotion: 'heyecan', outPath: out('v4.mp3') });
  assert.strictEqual(seen[0].modelId, 'eleven_v4');
  assert.strictEqual(seen[0].text, '[excited] Merhaba dünya');
  assert.strictEqual(seen[0].voiceSettings.speed, undefined);
  assert.strictEqual(seen[0].voiceSettings.style, undefined);
  assert.deepStrictEqual(r.wordTimings.map((x) => x.text), ['Merhaba', 'dünya']);
  // mp3 çerçeve dolgusu düşük örnekleme hızlı test sesinde ~0,17 sn ekler (44,1 kHz gerçek seste ~0,03 sn)
  assert.ok(r.durationSec < 1.45 && Math.abs(r.durationSec - 1.5 / 1.25) < 0.22, `süre ${r.durationSec}`);
  assert.ok(Math.abs(r.wordTimings[0].start - (10 * 0.06) / 1.25) < 0.002, 'kelime zamanı hızla ölçeklenir');
}));

test('ElevenLabs: anahtar ve kota hataları ayrı Türkçe mesajlar; anahtar yoksa servis çağrılmaz', env({ ELEVENLABS_API_KEY: 'gizli-anahtar-123' }, async () => {
  const fail = (statusCode, body) => eleven._setClientFactory(() => ({ textToSpeech: { async convertWithTimestamps() { throw Object.assign(new Error('Status code ' + statusCode), { statusCode, body }); } } }));
  fail(401, { detail: { status: 'invalid_api_key' } });
  await assert.rejects(eleven.synthesize({ text: 'a', voice: 'v', outPath: out('x.mp3') }), (e) => e.code === 'AUTH' && /anahtarı geçersiz/.test(e.userMessage) && !e.userMessage.includes('gizli-anahtar-123') && !e.message.includes('gizli-anahtar-123'));
  // valid key with restricted permissions: the message names the missing permission instead of "invalid key"
  fail(401, { detail: { status: 'missing_permissions', message: 'The API key you used is missing the permission text_to_speech to execute this operation.' } });
  await assert.rejects(eleven.synthesize({ text: 'a', voice: 'v', outPath: out('x.mp3') }), (e) => e.code === 'AUTH' && /"text_to_speech" izni kapalı/.test(e.userMessage) && !/geçersiz ya da/.test(e.userMessage));
  fail(429, { detail: { status: 'quota_exceeded' } });
  await assert.rejects(eleven.synthesize({ text: 'a', voice: 'v', outPath: out('x.mp3') }), (e) => e.code === 'QUOTA' && /kota/.test(e.userMessage));
  eleven._setClientFactory(() => ({ textToSpeech: { async convertWithTimestamps() { throw new Error('fetch failed'); } } }));
  await assert.rejects(eleven.synthesize({ text: 'a', voice: 'v', outPath: out('x.mp3') }), (e) => e.code === 'NETWORK');
  delete process.env.ELEVENLABS_API_KEY;
  let called = false;
  eleven._setClientFactory(() => { called = true; return {}; });
  await assert.rejects(eleven.synthesize({ text: 'a', voice: 'v', outPath: out('x.mp3') }), (e) => e.code === 'NOT_CONFIGURED');
  assert.strictEqual(called, false);
}));

test('Azure: REST + SSML (metin kaçışlı, hız prosody), anahtar/kota hataları ayrı; kelime zamanı yok', env({ AZURE_SPEECH_KEY: 'az-key', AZURE_SPEECH_REGION: 'westeurope' }, async () => {
  const reqs = [];
  azure._setFetch(async (url, opts) => { reqs.push({ url, opts }); return new Response(wavBytes(0.8), { status: 200 }); });
  const r = await azure.synthesize({ text: 'A & B <c>', voice: 'tr-TR-EmelNeural', rate: 1.1, outPath: out('a.mp3') });
  assert.strictEqual(reqs[0].url, 'https://westeurope.tts.speech.microsoft.com/cognitiveservices/v1');
  assert.strictEqual(reqs[0].opts.headers['Ocp-Apim-Subscription-Key'], 'az-key');
  assert.match(reqs[0].opts.body, /<voice name="tr-TR-EmelNeural"><prosody rate="\+10%">A &amp; B &lt;c&gt;<\/prosody>/);
  assert.strictEqual(r.wordTimings, null);
  azure._setFetch(async () => new Response('unauthorized', { status: 401 }));
  await assert.rejects(azure.synthesize({ text: 'a', voice: 'tr-TR-EmelNeural', outPath: out('a.mp3') }), (e) => e.code === 'AUTH');
  azure._setFetch(async () => new Response('too many', { status: 429 }));
  await assert.rejects(azure.synthesize({ text: 'a', voice: 'tr-TR-EmelNeural', outPath: out('a.mp3') }), (e) => e.code === 'QUOTA');
  await assert.rejects(azure.synthesize({ text: 'a', voice: 'Emel; DROP', outPath: out('a.mp3') }), (e) => e.code === 'INVALID_VOICE');
  process.env.AZURE_SPEECH_REGION = 'west europe/../x';
  await assert.rejects(azure.synthesize({ text: 'a', voice: 'tr-TR-EmelNeural', outPath: out('a.mp3') }), (e) => e.code === 'NOT_CONFIGURED');
}));

test('Google: kimlik dosyası yolu .env\'den; SSML işaretleriyle kelime zamanları; ses adı veya dil:cinsiyet', env({ GOOGLE_APPLICATION_CREDENTIALS: null }, async () => {
  await assert.rejects(google.synthesize({ text: 'a', voice: 'tr-TR:FEMALE', outPath: out('g.mp3') }), (e) => e.code === 'NOT_CONFIGURED');
  const cred = out('cred.json');
  fs.writeFileSync(cred, '{}');
  process.env.GOOGLE_APPLICATION_CREDENTIALS = cred;
  const reqs = [];
  google._setClientFactory(() => ({
    async synthesizeSpeech(req) { reqs.push(req); return [{ audioContent: wavBytes(1.5), timepoints: [{ markName: 'w0', timeSeconds: 0.1 }, { markName: 'w1', timeSeconds: 0.7 }] }]; },
  }));
  const r = await google.synthesize({ text: 'Merhaba <dünya>', voice: 'tr-TR:FEMALE', rate: 0.9, outPath: out('g.mp3') });
  assert.deepStrictEqual(reqs[0].voice, { languageCode: 'tr-TR', ssmlGender: 'FEMALE' });
  assert.strictEqual(reqs[0].input.ssml, '<speak><mark name="w0"/>Merhaba <mark name="w1"/>&lt;dünya&gt;</speak>');
  assert.deepStrictEqual(reqs[0].enableTimePointing, ['SSML_MARK']);
  assert.strictEqual(reqs[0].audioConfig.speakingRate, 0.9);
  assert.deepStrictEqual(r.wordTimings.map((w) => [w.text, w.start]), [['Merhaba', 0.1], ['<dünya>', 0.7]]);
  assert.ok(Math.abs(r.wordTimings[1].end - 1.5) < 0.05, 'son kelime dosya sonuna kadar');
  assert.deepStrictEqual(google.voiceParams('tr-TR-Wavenet-A'), { languageCode: 'tr-TR', name: 'tr-TR-Wavenet-A' });
  google._setClientFactory(() => ({ async synthesizeSpeech() { throw Object.assign(new Error('16 UNAUTHENTICATED'), { code: 16 }); } }));
  await assert.rejects(google.synthesize({ text: 'a', voice: 'tr-TR:MALE', outPath: out('g.mp3') }), (e) => e.code === 'AUTH');
  google._setClientFactory(() => ({ async synthesizeSpeech() { throw Object.assign(new Error('8 RESOURCE_EXHAUSTED'), { code: 8 }); } }));
  await assert.rejects(google.synthesize({ text: 'a', voice: 'tr-TR:MALE', outPath: out('g.mp3') }), (e) => e.code === 'QUOTA');
  await assert.rejects(google.synthesize({ text: 'a', voice: '../etc', outPath: out('g.mp3') }), (e) => e.code === 'INVALID_VOICE');
}));

test('Kod içinde anahtar yok: sağlayıcılar anahtarı yalnızca ortamdan okur', () => {
  const dir = path.join(__dirname, '..', 'server', 'audio', 'providers');
  for (const f of fs.readdirSync(dir)) {
    const src = fs.readFileSync(path.join(dir, f), 'utf8');
    assert.doesNotMatch(src, /(sk_[a-z0-9]{20,}|AIza[0-9A-Za-z_-]{20,}|nvapi-)/, f);
  }
});

test('ElevenLabs: 429 "çok istek/meşgul" kota sayılmaz, bekleyip yeniden denenir; 402 plan hatası ayrı mesaj', env({ ELEVENLABS_API_KEY: 'k', AUDIO_CACHE_DIR: path.join(tmp, 'cache429') }, async () => {
  const tts = require('../server/audio');
  const fail = (statusCode, body) => Object.assign(new Error('Status code ' + statusCode), { statusCode, body });
  // ilk iki istek 429 (aynı anda çok istek / sistem meşgul), üçüncüsü başarılı
  let calls = 0;
  const waits = [];
  eleven._setClientFactory(() => ({ textToSpeech: { async convertWithTimestamps() {
    calls += 1;
    if (calls === 1) throw fail(429, { detail: { status: 'too_many_concurrent_requests', message: 'busy' } });
    if (calls === 2) throw fail(429, { detail: { status: 'system_busy' } });
    return { audioBase64: wavBytes(0.5).toString('base64'), alignment: null };
  } } }));
  const r = await tts.synthesize({ text: 'Merhaba', voice: 'v' }, { provider: eleven, log: {}, sleep: async (ms) => { waits.push(ms); } });
  assert.strictEqual(calls, 3);
  assert.deepStrictEqual(waits, [2000, 4000]);
  assert.ok(fs.existsSync(r.path));
  // hiç geçmeyen 429: sınırlı sayıda denenir, mesaj kota demez
  calls = 0;
  eleven._setClientFactory(() => ({ textToSpeech: { async convertWithTimestamps() { calls += 1; throw fail(429, { detail: { status: 'system_busy' } }); } } }));
  await assert.rejects(tts.synthesize({ text: 'Başka metin', voice: 'v' }, { provider: eleven, log: {}, sleep: async () => {} }), (e) => e.code === 'RATE_LIMIT' && !/kota/.test(e.userMessage) && /system_busy/.test(e.userMessage));
  assert.strictEqual(calls, 5);
  // gerçek kota bitişi: tekrar denenmez
  calls = 0;
  eleven._setClientFactory(() => ({ textToSpeech: { async convertWithTimestamps() { calls += 1; throw fail(401, { detail: { status: 'quota_exceeded' } }); } } }));
  await assert.rejects(tts.synthesize({ text: 'Üçüncü', voice: 'v' }, { provider: eleven, log: {}, sleep: async () => {} }), (e) => e.code === 'QUOTA' && /kota/.test(e.userMessage));
  assert.strictEqual(calls, 1);
  // 402 ödeme/plan: kota mesajı değil, tekrar denenmez
  calls = 0;
  eleven._setClientFactory(() => ({ textToSpeech: { async convertWithTimestamps() { calls += 1; throw fail(402, { detail: { status: 'paid_plan_required' } }); } } }));
  await assert.rejects(tts.synthesize({ text: 'Dördüncü', voice: 'v' }, { provider: eleven, log: {}, sleep: async () => {} }), (e) => e.code === 'PLAN' && /paid_plan_required/.test(e.userMessage) && !/kota/.test(e.userMessage));
  assert.strictEqual(calls, 1);
}));
