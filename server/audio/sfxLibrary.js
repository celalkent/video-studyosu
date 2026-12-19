// Gerçekçi ses kütüphanesi (ElevenLabs Sound Effects): sentetik efektlerin (tools/sfx_gen.py) yerine bir kez üretilen
// gerçekçi kayıtlar + görünüm paketlerine göre arka plan müziği yatakları. Dosyalar cache/sfx-ai/ altında kalır;
// sonraki videolar ücretsiz kullanır. Üretim yalnız `npm run sfx:library` ile yapılır (video üretimi API çağırmaz).
// Öncelik (server/audio/sfx.js): assets/sfx (kullanıcının dosyası) → bu kütüphane → sentetik efekt.
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');
const libraryDir = () => process.env.SFX_AI_DIR || path.join(ROOT, 'cache', 'sfx-ai');

// loop: sahne boyunca döngüyle çalan dokular (yağmur, rüzgâr...); diğerleri tek seferlik olay sesi
const LIBRARY = {
  whoosh: { seconds: 1, prompt: 'fast cinematic whoosh swish transition, clean air movement' },
  click: { seconds: 0.5, prompt: 'single crisp mechanical click' },
  bell: { seconds: 1.5, prompt: 'small bright brass bell, single ring' },
  pop: { seconds: 0.5, prompt: 'soft round bubble pop, short' },
  ding: { seconds: 1, prompt: 'bright clear notification chime, single ding' },
  correct: { seconds: 1, prompt: 'positive success chime, two rising bell notes' },
  wrong: { seconds: 1, prompt: 'soft low error buzz, short negative tone' },
  sparkle: { seconds: 1.5, prompt: 'magical sparkle shimmer, glittering high chimes' },
  riser: { seconds: 2.5, prompt: 'cinematic tension riser building up to a hit, rising whoosh and strings' },
  impact: { seconds: 1.5, prompt: 'deep cinematic boom impact hit with sub bass and short tail' },
  shutter: { seconds: 0.5, prompt: 'vintage camera shutter click' },
  drumroll: { seconds: 2, prompt: 'snare drum roll building up' },
  splash: { seconds: 1, prompt: 'water splash, object falling into water' },
  typing: { seconds: 2, prompt: 'old mechanical typewriter typing, keys clacking' },
  thunder: { seconds: 3, prompt: 'distant rolling thunder rumble' },
  applause: { seconds: 3, prompt: 'small crowd applause, warm' },
  tick: { seconds: 4, loop: true, prompt: 'old clock ticking steadily, close, dry' },
  heartbeat: { seconds: 4, loop: true, prompt: 'slow deep heartbeat thumping, close' },
  rain: { seconds: 8, loop: true, prompt: 'steady rain falling ambience, soft, no thunder' },
  wind: { seconds: 8, loop: true, prompt: 'howling wind ambience, steady' },
  waves: { seconds: 8, loop: true, prompt: 'ocean waves rolling onto a beach, ambience' },
  bubbles: { seconds: 8, loop: true, prompt: 'underwater ambience with gentle rising bubbles' },
  fire: { seconds: 8, loop: true, prompt: 'crackling campfire ambience' },
  space: { seconds: 8, loop: true, prompt: 'deep space ambient drone, low cosmic hum' },
  birds: { seconds: 8, loop: true, prompt: 'birds chirping in a forest, morning ambience' },
};

// Arka plan müziği (görünüm paketine göre; paket yoksa klasik). Davulsuz, konuşmanın altında kalacak sakin yataklar.
const BEDS = {
  klasik: 'light curious documentary background music, soft plucked strings and gentle pads, no drums, calm',
  noir: 'dark mysterious noir documentary background music, low cello drone, soft muted piano, tense, slow, no drums',
  arsiv: 'warm historical documentary background music, low strings and soft piano, nostalgic, slow, no drums',
  kozmik: 'deep space ambient background music, slow evolving synth pads, sense of awe, no drums',
  laboratuvar: 'light curious science documentary background music, soft synth arpeggio and pads, no drums',
  doga: 'gentle nature documentary background music, soft acoustic guitar and warm pads, calm, no drums',
};
const BED_SECONDS = 20;

const tagFile = (tag) => path.join(libraryDir(), `${tag}.mp3`);
const bedPath = (pack) => path.join(libraryDir(), `bed-${pack}.mp3`);
const exists = (f) => { try { return fs.statSync(f).size > 1000; } catch { return false; } };

// Kütüphanede varsa dosya yolu; yoksa null
const libraryFile = (tag) => (LIBRARY[tag] && exists(tagFile(tag)) ? tagFile(tag) : null);
const isLoop = (tag) => !!(LIBRARY[tag] && LIBRARY[tag].loop);
const bedFile = (pack) => {
  const p = BEDS[pack] ? pack : 'klasik';
  return exists(bedPath(p)) ? bedPath(p) : exists(bedPath('klasik')) ? bedPath('klasik') : null;
};

// Eksik dosyaların listesi ve tahmini kredi (ElevenLabs: süre verilince saniye başına 40 kredi)
function missing() {
  const tags = Object.keys(LIBRARY).filter((t) => !exists(tagFile(t)));
  const beds = Object.keys(BEDS).filter((b) => !exists(bedPath(b)));
  const seconds = tags.reduce((a, t) => a + LIBRARY[t].seconds, 0) + beds.length * BED_SECONDS;
  return { tags, beds, seconds, credits: Math.ceil(seconds * 40) };
}

async function streamToBuffer(s) {
  if (Buffer.isBuffer(s)) return s;
  const chunks = [];
  for await (const c of s) chunks.push(Buffer.from(c));
  return Buffer.concat(chunks);
}

// Tek ses: önce v3; döngü v3'te reddedilirse v2 ile denenir
async function generate(client, { prompt, seconds, loop = false }, out) {
  const req = { text: prompt, durationSeconds: Math.max(0.5, Math.min(30, seconds)), promptInfluence: 0.5, outputFormat: 'mp3_44100_128', ...(loop ? { loop: true } : {}) };
  let buf;
  try {
    buf = await streamToBuffer(await client.textToSoundEffects.convert({ ...req, modelId: 'eleven_text_to_sound_v3' }));
  } catch (e) {
    if (!loop) throw e;
    buf = await streamToBuffer(await client.textToSoundEffects.convert({ ...req, modelId: 'eleven_text_to_sound_v2' }));
  }
  if (!buf || buf.length < 1000) throw new Error('boş ses döndü');
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(`${out}.tmp`, buf);
  fs.renameSync(`${out}.tmp`, out);
}

// Eksikleri üretir; biri başarısız olursa diğerleri sürer. client: ElevenLabs SDK istemcisi (testte sahte).
async function buildLibrary({ client, log = console, only = null } = {}) {
  const m = missing();
  const jobs = [
    ...m.tags.map((t) => ({ name: t, spec: LIBRARY[t], out: tagFile(t) })),
    ...m.beds.map((b) => ({ name: `müzik:${b}`, spec: { prompt: BEDS[b], seconds: BED_SECONDS, loop: true }, out: bedPath(b) })),
  ].filter((j) => !only || only.includes(j.name));
  const done = [];
  const failed = [];
  for (const j of jobs) {
    try {
      await generate(client, j.spec, j.out);
      done.push(j.name);
      log.info?.(`[ses kütüphanesi] ${j.name} hazır`);
    } catch (e) {
      // Anahtar izni yoksa (401) diğerlerini denemenin anlamı yok: hemen durulur
      if (e && (e.statusCode === 401 || /Status code: 401|missing the permission/i.test(String(e.message)))) {
        const err = new Error('ElevenLabs API anahtarında "Sound Effects" (ses efekti) izni yok. elevenlabs.io > Developers > API Keys bölümünde anahtarı düzenleyip Sound Effects iznini açın, sonra tekrar çalıştırın.');
        err.code = 'NO_PERMISSION';
        throw err;
      }
      failed.push({ name: j.name, error: e.message });
      log.warn?.(`[ses kütüphanesi] ${j.name} üretilemedi: ${String(e.message).slice(0, 160)}`);
    }
  }
  return { done, failed };
}

module.exports = { LIBRARY, BEDS, BED_SECONDS, libraryDir, libraryFile, isLoop, bedFile, missing, buildLibrary, tagFile, bedPath };
