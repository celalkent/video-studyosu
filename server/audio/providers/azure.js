// Azure AI Speech provider (optional, paid; has a monthly free tier). REST API, no SDK.
// Key and region only in .env: AZURE_SPEECH_KEY, AZURE_SPEECH_REGION (e.g. westeurope).
// tr-TR voices are chosen with VOICE_* in .env (defaults: tr-TR-EmelNeural / tr-TR-AhmetNeural).
// The REST endpoint returns audio only (no word boundaries): timings are shared out per sentence.
const fs = require('fs');
const { mediaDuration } = require('../media');
const { NETWORK_MESSAGE, userError, requireText, xmlEscape, ratePercent } = require('./common');

const key = () => process.env.AZURE_SPEECH_KEY || '';
const region = () => String(process.env.AZURE_SPEECH_REGION || '').trim().toLowerCase();
const VOICE_RE = /^[a-z]{2,3}-[A-Z]{2}-[A-Za-z]+(Multilingual)?Neural$/;
let fetchImpl = (...a) => fetch(...a);

function ssml(text, voice, rate) {
  const lang = voice.slice(0, 5);
  return `<speak version="1.0" xmlns="http://www.w3.org/2001/10/synthesis" xml:lang="${lang}"><voice name="${voice}"><prosody rate="${ratePercent(rate)}">${xmlEscape(text)}</prosody></voice></speak>`;
}

async function synthesize({ text, voice, rate = 1, outPath }) {
  requireText(text);
  if (!key() || !region()) throw userError('Azure seçili ama .env dosyasında AZURE_SPEECH_KEY veya AZURE_SPEECH_REGION boş.', 'Azure anahtar/bölge yok', 'NOT_CONFIGURED');
  if (!/^[a-z0-9]+$/.test(region())) throw userError('AZURE_SPEECH_REGION geçersiz (ör. westeurope).', `geçersiz bölge: ${region()}`, 'NOT_CONFIGURED');
  if (!VOICE_RE.test(String(voice || ''))) throw userError(`Geçersiz Azure ses adı: "${voice}". Ör. tr-TR-EmelNeural.`, `geçersiz ses: ${voice}`, 'INVALID_VOICE');
  let res;
  try {
    res = await fetchImpl(`https://${region()}.tts.speech.microsoft.com/cognitiveservices/v1`, {
      method: 'POST',
      headers: {
        'Ocp-Apim-Subscription-Key': key(),
        'Content-Type': 'application/ssml+xml',
        'X-Microsoft-OutputFormat': 'audio-24khz-48kbitrate-mono-mp3',
        'User-Agent': 'egitici-video-paneli',
      },
      body: ssml(text, voice, rate),
      signal: AbortSignal.timeout(60_000),
    });
  } catch (e) {
    throw userError(NETWORK_MESSAGE, `Azure: ${e.message}`, 'NETWORK');
  }
  if (!res.ok) {
    const detail = `Azure ${res.status}: ${(await res.text().catch(() => '')).slice(0, 200)}`;
    if (res.status === 401 || res.status === 403) throw userError('Azure Speech anahtarı geçersiz ya da bölge yanlış. .env dosyasındaki AZURE_SPEECH_KEY ve AZURE_SPEECH_REGION değerlerini kontrol edin.', detail, 'AUTH');
    if (res.status === 429) throw userError('Azure Speech kotanız ya da istek sınırınız doldu. Video sessiz üretildi; biraz sonra tekrar deneyin veya Edge sağlayıcısını seçin.', detail, 'QUOTA');
    if (res.status === 400) throw userError(`Azure bu ses adını ya da metni kabul etmedi ("${voice}").`, detail, 'INVALID_VOICE');
    throw userError('Azure ses servisi hata verdi.', detail, 'FAILED');
  }
  fs.writeFileSync(outPath, Buffer.from(await res.arrayBuffer()));
  return { path: outPath, durationSec: mediaDuration(outPath), wordTimings: null };
}

async function available() {
  if (!key() || !region()) return { ok: false, reason: '.env dosyasında AZURE_SPEECH_KEY ve AZURE_SPEECH_REGION tanımlı değil.' };
  return { ok: true };
}

module.exports = {
  name: 'azure',
  label: 'Azure AI Speech (ücretli)',
  ext: 'mp3',
  paid: true,
  costNotice: 'Azure AI Speech ücretli bir servistir (aylık ücretsiz kotası vardır): kotayı aşan her karakter Azure hesabınıza faturalanır.',
  // Microsoft's Turkish neural voices: Emel (female), Ahmet (male)
  defaults: { VOICE_CHILD: 'tr-TR-EmelNeural', VOICE_TEEN: 'tr-TR-AhmetNeural', VOICE_ADULT: 'tr-TR-AhmetNeural', VOICE_ALL: 'tr-TR-EmelNeural', VOICE_FEMALE: 'tr-TR-EmelNeural', VOICE_MALE: 'tr-TR-AhmetNeural' },
  // English (design.language = "en"): Ana (child), Andrew (young male), Guy (male), Jenny (female)
  defaultsEn: { VOICE_CHILD: 'en-US-AnaNeural', VOICE_TEEN: 'en-US-AndrewNeural', VOICE_ADULT: 'en-US-GuyNeural', VOICE_ALL: 'en-US-JennyNeural', VOICE_FEMALE: 'en-US-JennyNeural', VOICE_MALE: 'en-US-GuyNeural' },
  synthesize,
  available,
  ssml,
  _setFetch: (fn) => { fetchImpl = fn; }, // tests only
};
