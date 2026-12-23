// TTS interface. Every provider (server/audio/providers/<id>.js) implements:
//   synthesize({ text, voice, rate, outPath }) -> Promise<{ path, durationSec, wordTimings }>
// The provider is chosen with TTS_PROVIDER ("edge" default; "elevenlabs", "azure", "google", "piper")
// or per request from the panel. Paid providers run only when chosen explicitly.
// Results are cached under cache/audio/ keyed by provider + voice + rate + text hash (word timings alongside).
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { mediaDuration } = require('./media');

const PROVIDERS = {
  edge: () => require('./providers/edge'),
  elevenlabs: () => require('./providers/elevenlabs'),
  azure: () => require('./providers/azure'),
  google: () => require('./providers/google'),
  piper: () => require('./providers/piper'),
};
const PROVIDER_IDS = Object.keys(PROVIDERS);

const cacheDir = () => path.resolve(process.env.AUDIO_CACHE_DIR || path.join(__dirname, '..', '..', 'cache', 'audio'));

function unknownProvider(name) {
  return Object.assign(new Error(`Bilinmeyen TTS_PROVIDER: "${name}"`), {
    userMessage: `Bilinmeyen ses sağlayıcısı: "${name}". .env dosyasındaki TTS_PROVIDER için geçerli değerler: ${PROVIDER_IDS.join(', ')}.`,
    code: 'UNKNOWN_PROVIDER',
  });
}

// Name from .env (empty -> "edge"); throws a clear error for unknown values
function providerName(raw = process.env.TTS_PROVIDER) {
  const n = String(raw == null ? '' : raw).toLowerCase().trim() || 'edge';
  if (!PROVIDERS[n]) throw unknownProvider(raw);
  return n;
}
function getProvider(name) {
  return PROVIDERS[providerName(name === undefined ? process.env.TTS_PROVIDER : name)]();
}

// Base speaking rate from .env (TTS_RATE, Edge style: "+0%", "+10%", "-5%") -> rate factor (1, 1.1, 0.95)
function baseRate(raw = process.env.TTS_RATE) {
  const m = /^\s*([+-]?\d{1,2})\s*%\s*$/.exec(String(raw || ''));
  if (!m) return 1;
  return Math.min(1.5, Math.max(0.5, 1 + Number(m[1]) / 100));
}

// Cache key: provider + voice + rate + sha256(text) (+ emotion, only when set: older cached files stay valid)
function cacheKey({ provider, voice, rate = 1, text, emotion = null, model = null }) {
  const textHash = crypto.createHash('sha256').update(String(text)).digest('hex');
  return crypto.createHash('sha256').update(`${provider}|${voice}|${Number(rate).toFixed(3)}|${textHash}${emotion ? `|e:${emotion}` : ''}${model ? `|m:${model}` : ''}`).digest('hex').slice(0, 40);
}
function cachePath(opts, provider) {
  return path.join(cacheDir(), `${cacheKey({ ...opts, provider: provider.name, model: provider.cacheTag || null })}.${provider.ext}`);
}
function isCached(opts, provider) {
  const f = cachePath(opts, provider);
  return fs.existsSync(f) && fs.statSync(f).size > 0;
}

// Word timings are cached next to the audio (<key>.<ext>.words.json); null when the provider gives none.
function readWords(file) {
  try {
    const j = JSON.parse(fs.readFileSync(`${file}.words.json`, 'utf8'));
    return Array.isArray(j.words) && j.words.length ? j.words : null;
  } catch {
    return null;
  }
}

// Cached synthesis: the same input never reaches the provider twice.
// Returns { path, durationSec, wordTimings, cached }; wordTimings: [{ text, start, end }] or null.
const RATE_LIMIT_RETRIES = 4; // 429 "too many requests / busy": wait and retry (2, 4, 8, 16 s or the server's Retry-After)
const defaultSleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function synthesize({ text, voice, rate = 1, emotion: wanted = null }, { provider = getProvider(), retries = 1, log = console, sleep = defaultSleep } = {}) {
  fs.mkdirSync(cacheDir(), { recursive: true });
  // Emotion (reading tone) only reaches providers that can act on it; for the rest it is ignored
  const emotion = provider.emotions && wanted && process.env.TTS_EMOTION !== 'off' ? wanted : null;
  const file = cachePath({ text, voice, rate, emotion }, provider);
  if (fs.existsSync(file) && fs.statSync(file).size > 0) return { path: file, durationSec: mediaDuration(file), wordTimings: readWords(file), cached: true };
  const tmp = `${file}.${process.pid}.${Date.now()}.tmp.${provider.ext}`;
  let lastErr;
  let limit = retries;
  for (let attempt = 0; attempt <= limit; attempt++) {
    try {
      const r = await provider.synthesize({ text, voice, rate, emotion, outPath: tmp });
      const words = Array.isArray(r.wordTimings) && r.wordTimings.length ? r.wordTimings : null;
      if (words) fs.writeFileSync(`${file}.words.json`, JSON.stringify({ words }));
      else fs.rmSync(`${file}.words.json`, { force: true });
      fs.renameSync(r.path, file);
      return { path: file, durationSec: r.durationSec, wordTimings: words, cached: false };
    } catch (e) {
      lastErr = e;
      fs.rmSync(tmp, { force: true });
      log.warn?.(`[ses] ${provider.name} ${attempt + 1}. deneme başarısız: ${e.message}`);
      // Wrong voice or missing setup will not fix itself on retry
      if (['INVALID_VOICE', 'NOT_INSTALLED', 'NOT_CONFIGURED', 'AUTH', 'QUOTA', 'PLAN', 'EMPTY_TEXT'].includes(e.code)) break;
      if (e.code === 'RATE_LIMIT') {
        limit = Math.max(limit, RATE_LIMIT_RETRIES);
        if (attempt < limit) await sleep(Math.min(30, e.retryAfterSec || 2 ** (attempt + 1)) * 1000);
      } else if (/close code|ECONNRESET|socket hang up/i.test(e.message)) { // the service dropped the line: wait a little, it usually comes back
        limit = Math.max(limit, 3);
        if (attempt < limit) await sleep(1500 * (attempt + 1));
      }
    }
  }
  throw lastErr;
}

// Provider list for the panel: availability and notices (no keys).
// Availability is cached for a minute (checking edge-tts starts a process).
const availCache = new Map();
async function availability(id, p) {
  const hit = availCache.get(id);
  if (hit && Date.now() - hit.at < 60_000) return hit.value;
  const value = await p.available().catch((e) => ({ ok: false, reason: e.message }));
  availCache.set(id, { at: Date.now(), value });
  return value;
}
async function providerStatus() {
  const out = [];
  for (const id of PROVIDER_IDS) {
    const p = PROVIDERS[id]();
    const a = await availability(id, p);
    out.push({
      id, label: p.label, available: a.ok, reason: a.ok ? null : a.reason,
      paid: !!p.paid, costNotice: p.paid ? p.costNotice || null : null,
      notice: p.isFreePlan && p.isFreePlan() ? p.freePlanNotice : null,
    });
  }
  return out;
}

// Etkin sağlayıcının konuşma temposu çarpanı (senaryo kelime hedefi için); bilinmiyorsa 1
function paceFactor(name) {
  try { const p = getProvider(name); return (p && typeof p.paceFactor === 'number' && p.paceFactor > 0) ? p.paceFactor : 1; } catch { return 1; }
}
function maxRateBoost(name) {
  try { const p = getProvider(name); return (p && typeof p.maxRateBoost === 'number') ? p.maxRateBoost : null; } catch { return null; }
}

module.exports = { paceFactor, maxRateBoost, baseRate, PROVIDER_IDS, providerName, getProvider, synthesize, cacheKey, cachePath, isCached, cacheDir, providerStatus, mediaDuration };
