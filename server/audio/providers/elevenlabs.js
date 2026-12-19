// ElevenLabs provider (optional, paid). Official SDK: @elevenlabs/elevenlabs-js (the old "elevenlabs" package
// is deprecated and points here). Used only when chosen explicitly (TTS_PROVIDER or the panel).
// The key lives only in .env (ELEVENLABS_API_KEY) and is never logged or sent to the browser.
// Word timings come from the "with timestamps" endpoint (character alignment -> words).
// Voice cloning is NOT implemented. VOICE_* may hold a voice ID you created from your own voice only.
const fs = require('fs');
const { mediaDuration, ffmpegPath } = require('../media');
const { execFileSync } = require('child_process');
const { NETWORK_MESSAGE, userError, requireText, wordsFromChars } = require('./common');

const key = () => process.env.ELEVENLABS_API_KEY || '';

// Default Turkish voices from the ElevenLabs Voice Library (VOICE_* is shared with the other providers,
// so ElevenLabs gets its own: ELEVENLABS_VOICE_* in .env overrides each one).
// Picked from the most used studio-quality ("high_quality") Turkish voices of the Voice Library.
const DEFAULT_VOICES = {
  VOICE_CHILD: 'oPC5I9GKjMReiaM29gjY', // Gökçe Deniz: young, energetic, clear storyteller (female)
  VOICE_TEEN: '7VqWGAWwo2HMrylfKrcm', // Fatih Yıldırım: young, dynamic, charismatic (male)
  VOICE_ADULT: 'IuRRIAcbQK5AQk1XevPj', // Doğa: deep, clear, professional (male)
  VOICE_ALL: 'uvU9jrgGLWNPeNA4NgNT', // İrem: premium broadcast-style narrator (female)
  VOICE_FEMALE: 'uvU9jrgGLWNPeNA4NgNT', // İrem
  VOICE_MALE: 'IuRRIAcbQK5AQk1XevPj', // Doğa
};
// Default English voices: ElevenLabs premade voices (usable over the API on the free plan too).
// ELEVENLABS_EN_VOICE_* in .env overrides each one; EN_VOICE_* (shared by all providers) comes first.
const DEFAULT_VOICES_EN = {
  VOICE_CHILD: 'hpp4J3VqNfWAUOO0d1Us', // Bella: bright, warm, professional (female, American)
  VOICE_TEEN: 'TX3LPaxmHKxFdv7VOQHJ', // Liam: energetic, warm young adult (male, American)
  VOICE_ADULT: 'onwK4e9ZLuTAKqWW03F9', // Daniel: steady broadcaster (male, British)
  VOICE_ALL: 'XrExE9yKIg1WjnnlVkGX', // Matilda: knowledgeable, professional (female, American)
  VOICE_FEMALE: 'Xb7hH8MSUJpSbSDYk0k2', // Alice: clear, engaging educator (female, British)
  VOICE_MALE: 'onwK4e9ZLuTAKqWW03F9', // Daniel
};
const withOverrides = (defs, prefix) => Object.fromEntries(Object.entries(defs).map(([k, v]) => [k, process.env[`${prefix}${k}`] || v]));
const voiceDefaults = () => withOverrides(DEFAULT_VOICES, 'ELEVENLABS_');
const voiceDefaultsEn = () => withOverrides(DEFAULT_VOICES_EN, 'ELEVENLABS_EN_');
const isFreePlan = () => String(process.env.ELEVENLABS_PLAN || 'free').toLowerCase() !== 'paid';

let clientFactory = (apiKey) => {
  const { ElevenLabsClient } = require('@elevenlabs/elevenlabs-js');
  return new ElevenLabsClient({ apiKey, timeoutInSeconds: 60, maxRetries: 0 });
};

function needKey() {
  if (!key()) throw userError('ElevenLabs seçili ama .env dosyasında ELEVENLABS_API_KEY boş.', 'ELEVENLABS_API_KEY tanımlı değil', 'NOT_CONFIGURED');
}

// SDK errors -> plain messages; key and quota problems get their own message
function mapError(e, voice) {
  const status = e.statusCode;
  const body = (() => { try { return JSON.stringify(e.body || '').slice(0, 200); } catch { return ''; } })();
  const detail = `ElevenLabs ${status || ''}: ${e.message} ${body}`;
  if (!status) return userError(NETWORK_MESSAGE, detail, 'NETWORK');
  // Checked before the auth branch: ElevenLabs answers an exhausted quota with 401 too.
  // ElevenLabs puts the reason in body.detail.status. Only a real quota problem stops narration for good:
  // 429 also means "too many concurrent requests" or "system busy", which pass in seconds and are retried.
  const reason = (e.body && e.body.detail && typeof e.body.detail === 'object' && e.body.detail.status) || '';
  if (/quota_exceeded|insufficient_credits|quota/i.test(reason || body)) return userError(`ElevenLabs karakter kotanız doldu (${reason || status}). Video sessiz üretildi; kota yenilenince tekrar deneyin veya Edge sağlayıcısını seçin.`, detail, 'QUOTA');
  // A valid key whose permissions were restricted when it was created (ElevenLabs > Developers > API Keys)
  const perm = /missing the permission (\w+)/.exec(body);
  if ((status === 401 || status === 403) && (perm || /missing_permissions/.test(body))) {
    const name = perm ? perm[1] : 'text_to_speech';
    return userError(`ElevenLabs API anahtarınız geçerli ama "${name}" izni kapalı. elevenlabs.io > Developers > API Keys sayfasında anahtarı düzenleyip Text to Speech, Voices ve User izinlerini açın.`, detail, 'AUTH');
  }
  if (status === 401 || status === 403) return userError('ElevenLabs API anahtarı geçersiz ya da bu işlem için yetkisi yok. .env dosyasındaki ELEVENLABS_API_KEY değerini kontrol edin.', detail, 'AUTH');
  if (status === 429) {
    const after = Number(e.rawResponse && e.rawResponse.headers && typeof e.rawResponse.headers.get === 'function' ? e.rawResponse.headers.get('retry-after') : NaN);
    return Object.assign(userError(`ElevenLabs şu an çok yoğun ya da aynı anda çok fazla istek aldı (${reason || '429'}). Birkaç kez beklenip denendi ama ses alınamadı.`, detail, 'RATE_LIMIT'), Number.isFinite(after) && after > 0 ? { retryAfterSec: after } : {});
  }
  if (status === 402) return userError(`ElevenLabs bu isteği ödeme ya da plan nedeniyle reddetti (${reason || '402'}). Seçili ses ücretli plan gerektiriyor olabilir veya hesabınızda ödeme sorunu vardır; elevenlabs.io > Subscription sayfasını kontrol edin.`, detail, 'PLAN');
  if (status === 404 || /voice_not_found/i.test(body)) return userError(`Geçersiz ElevenLabs ses kimliği: "${voice}".`, detail, 'INVALID_VOICE');
  return userError('ElevenLabs ses servisi hata verdi.', detail, 'FAILED');
}

// Remaining character quota; null if unknown
async function quota() {
  needKey();
  try {
    const s = await clientFactory(key()).user.subscription.get();
    if (typeof s.characterLimit !== 'number' || typeof s.characterCount !== 'number') return null;
    return { remaining: Math.max(0, s.characterLimit - s.characterCount), limit: s.characterLimit };
  } catch {
    return null;
  }
}

// Reading tone per emotion (eleven_multilingual_v2 voice settings): lower stability = livelier intonation,
// higher style = stronger delivery; speed nudges the tempo (suspense slower, excitement faster).
const EMOTION_SETTINGS = {
  sakin: { stability: 0.6, style: 0.2, speed: 0.97 },
  merak: { stability: 0.4, style: 0.45, speed: 1 },
  heyecan: { stability: 0.28, style: 0.65, speed: 1.06 },
  saskinlik: { stability: 0.3, style: 0.6, speed: 1.02 },
  gizem: { stability: 0.45, style: 0.5, speed: 0.93 },
  ciddi: { stability: 0.62, style: 0.3, speed: 0.97 },
  neseli: { stability: 0.33, style: 0.6, speed: 1.04 },
  huzun: { stability: 0.55, style: 0.4, speed: 0.92 },
};

// Duygusal modeller (eleven_v4, eleven_v3): duygu metnin başındaki ses etiketiyle verilir (okunmaz, yalnız tonu belirler).
// Bu modeller style/speed ayarı almaz: stabilite düşük tutulur (canlı tonlama), hız ise üretimden sonra ffmpeg atempo ile.
const EMOTION_TAGS = {
  sakin: '[calm]', merak: '[curious]', heyecan: '[excited]', saskinlik: '[surprised]',
  gizem: '[mysterious]', ciddi: '[serious]', neseli: '[cheerful]', huzun: '[sad]',
};
const EXPRESSIVE_STABILITY = { sakin: 0.5, ciddi: 0.5, huzun: 0.4, gizem: 0.35, merak: 0.3, saskinlik: 0.25, heyecan: 0.25, neseli: 0.3 };
const modelId = () => process.env.ELEVENLABS_MODEL || 'eleven_v4';
const isExpressive = (m = modelId()) => /^eleven_v[34]/.test(m);
const TAG_WORD = /^\[[^\]]*\]$/;

// Hız değişimi (atempo, perde korunur): dosya yerinde değişir, kelime zamanları aynı oranda ölçeklenir
function retime(file, rate, words) {
  const tmp = `${file}.tempo.mp3`;
  execFileSync(ffmpegPath(), ['-v', 'error', '-y', '-i', file, '-filter:a', `atempo=${rate.toFixed(4)}`, '-c:a', 'libmp3lame', '-b:a', '128k', tmp], { stdio: ['ignore', 'ignore', 'pipe'] });
  fs.renameSync(tmp, file);
  return words ? words.map((w) => ({ text: w.text, start: Math.round((w.start / rate) * 1000) / 1000, end: Math.round((w.end / rate) * 1000) / 1000 })) : words;
}

async function synthesize({ text, voice, rate = 1, emotion = null, outPath }) {
  requireText(text);
  needKey();
  if (!voice) throw userError('ElevenLabs için .env dosyasında VOICE_… ses kimliklerini doldurun.', 'ElevenLabs ses kimliği yok', 'INVALID_VOICE');
  const model = modelId();
  if (isExpressive(model)) return synthesizeExpressive({ text, voice, rate, emotion, outPath, model });
  const request = { text, modelId: model, outputFormat: process.env.ELEVENLABS_OUTPUT_FORMAT || 'mp3_44100_128' }; // 64 kbps sounded muffled
  // ElevenLabs accepts speed between 0.7 and 1.2
  if (typeof rate === 'number' && rate !== 1) request.voiceSettings = { speed: Math.min(1.2, Math.max(0.7, rate)) };
  const tone = emotion && EMOTION_SETTINGS[emotion];
  if (tone) {
    const speed = Math.min(1.2, Math.max(0.7, (typeof rate === 'number' ? rate : 1) * tone.speed));
    request.voiceSettings = { stability: tone.stability, similarityBoost: 0.8, style: tone.style, useSpeakerBoost: true, speed };
  }
  let r;
  try {
    r = await clientFactory(key()).textToSpeech.convertWithTimestamps(voice, request);
  } catch (e) {
    throw mapError(e, voice);
  }
  if (!r || !r.audioBase64) throw userError('ElevenLabs ses servisi boş yanıt verdi.', 'ElevenLabs: audioBase64 yok', 'FAILED');
  fs.writeFileSync(outPath, Buffer.from(r.audioBase64, 'base64'));
  return { path: outPath, durationSec: mediaDuration(outPath), wordTimings: wordsFromChars(r.alignment || r.normalizedAlignment) };
}

async function synthesizeExpressive({ text, voice, rate, emotion, outPath, model }) {
  const tag = emotion && EMOTION_TAGS[emotion];
  const request = {
    text: tag ? `${tag} ${text}` : text, modelId: model, outputFormat: process.env.ELEVENLABS_OUTPUT_FORMAT || 'mp3_44100_128',
    voiceSettings: { stability: (emotion && EXPRESSIVE_STABILITY[emotion]) || 0.4, similarityBoost: 0.8 },
  };
  if (process.env.ELEVENLABS_LANGUAGE) request.languageCode = process.env.ELEVENLABS_LANGUAGE;
  let r;
  try {
    r = await clientFactory(key()).textToSpeech.convertWithTimestamps(voice, request);
  } catch (e) {
    throw mapError(e, voice);
  }
  if (!r || !r.audioBase64) throw userError('ElevenLabs ses servisi boş yanıt verdi.', 'ElevenLabs: audioBase64 yok', 'FAILED');
  fs.writeFileSync(outPath, Buffer.from(r.audioBase64, 'base64'));
  // Etiket okunmaz ama hizalamada görünebilir: altyazı ve efekt zamanlamasına girmesin
  let words = wordsFromChars(r.alignment || r.normalizedAlignment);
  if (words) words = words.filter((w) => !TAG_WORD.test(w.text));
  const k = typeof rate === 'number' ? Math.min(1.5, Math.max(0.7, rate)) : 1;
  if (Math.abs(k - 1) > 0.005) words = retime(outPath, k, words);
  return { path: outPath, durationSec: mediaDuration(outPath), wordTimings: words && words.length ? words : null };
}

async function available() {
  return key() ? { ok: true } : { ok: false, reason: 'ElevenLabs API anahtarı .env dosyasında tanımlı değil.' };
}

module.exports = {
  name: 'elevenlabs',
  emotions: true, // reads scene.emotion (EMOTION_SETTINGS; duygusal modellerde EMOTION_TAGS)
  EMOTION_SETTINGS,
  EMOTION_TAGS,
  // Önbellek anahtarına model eklenir (yalnız duygusal modellerde: eski v2 önbelleği geçerli kalır)
  get cacheTag() { return isExpressive() ? modelId() : null; },
  // Duygulu modeller duraklamalarla daha yavaş okur (ölçülen ~1,9 kelime/sn): senaryo hedefi buna göre küçülür;
  // hız perdeyi koruyan atempo ile ayarlandığından %25'e kadar hızlandırma doğal kalır
  get paceFactor() { return isExpressive() ? 0.85 : 1; },
  get maxRateBoost() { return isExpressive() ? 0.25 : null; },
  label: 'ElevenLabs (ücretli)',
  ext: 'mp3',
  paid: true,
  costNotice: 'ElevenLabs ücretli bir servistir: her seslendirme hesabınızdaki karakter kotasından düşer.',
  get defaults() { return voiceDefaults(); },
  get defaultsEn() { return voiceDefaultsEn(); },
  // eleven_multilingual_v2 can read English with the Turkish voices too (fallback when no English voice is set)
  multilingual: true,
  synthesize,
  quota,
  available,
  isFreePlan,
  // Free plan: published content must credit ElevenLabs in its title
  credit: () => (isFreePlan() ? 'Ses: elevenlabs.io' : null),
  freePlanNotice: 'ElevenLabs ücretsiz planı: ticari yayın yapılamaz ve yayınlanan içeriğin başlığında "elevenlabs.io" veya "11.ai" yer almalıdır.',
  _setClientFactory: (fn) => { clientFactory = fn; }, // tests only
};
