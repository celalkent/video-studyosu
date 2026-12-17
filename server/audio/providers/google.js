// Google Cloud Text-to-Speech provider (optional, paid; has a monthly free tier).
// Official client: @google-cloud/text-to-speech (v1beta1 for word time points).
// Credentials: GOOGLE_APPLICATION_CREDENTIALS = path to a service-account JSON file. No key is written in code.
// Voice (VOICE_* in .env): a full voice name such as "tr-TR-Wavenet-A", or "tr-TR:FEMALE" / "tr-TR:MALE"
// to let Google pick a Turkish voice of that gender (the default, so no voice name is guessed here).
// Word timings: an SSML <mark/> before each word; the service returns the time of every mark.
const fs = require('fs');
const { mediaDuration } = require('../media');
const { NETWORK_MESSAGE, userError, requireText, xmlEscape } = require('./common');

const credPath = () => process.env.GOOGLE_APPLICATION_CREDENTIALS || '';
let clientFactory = () => {
  const { v1beta1 } = require('@google-cloud/text-to-speech');
  return new v1beta1.TextToSpeechClient();
};

const GENDER_RE = /^([a-z]{2,3}-[A-Z]{2}):(FEMALE|MALE|NEUTRAL)$/;
const NAME_RE = /^([a-z]{2,3}-[A-Z]{2})-[A-Za-z0-9]+(-[A-Za-z0-9]+)*$/;
function voiceParams(voice) {
  const v = String(voice || '');
  let m = GENDER_RE.exec(v);
  if (m) return { languageCode: m[1], ssmlGender: m[2] };
  m = NAME_RE.exec(v);
  if (m) return { languageCode: m[1], name: v };
  throw userError(`Geçersiz Google ses adı: "${voice}". Ör. tr-TR-Wavenet-A ya da tr-TR:FEMALE.`, `geçersiz ses: ${voice}`, 'INVALID_VOICE');
}

function markedSsml(text) {
  const words = String(text).split(/\s+/).filter(Boolean);
  return { words, ssml: `<speak>${words.map((w, i) => `<mark name="w${i}"/>${xmlEscape(w)}`).join(' ')}</speak>` };
}

// gRPC status codes -> plain messages; key/permission and quota get their own message
function mapError(e, voice) {
  const detail = `Google ${e.code || ''}: ${e.details || e.message}`;
  if (e.code === 16 || e.code === 7) return userError('Google Cloud kimlik bilgisi geçersiz ya da Text-to-Speech API için yetkisi yok. GOOGLE_APPLICATION_CREDENTIALS dosyasını ve projede API\'nin açık olduğunu kontrol edin.', detail, 'AUTH');
  if (e.code === 8) return userError('Google Text-to-Speech kotanız ya da istek sınırınız doldu. Video sessiz üretildi; biraz sonra tekrar deneyin veya Edge sağlayıcısını seçin.', detail, 'QUOTA');
  if (e.code === 3) return userError(`Google bu ses adını ya da metni kabul etmedi ("${voice}").`, detail, 'INVALID_VOICE');
  if (e.code === 14 || e.code === 4 || !e.code) return userError(NETWORK_MESSAGE, detail, 'NETWORK');
  return userError('Google ses servisi hata verdi.', detail, 'FAILED');
}

async function synthesize({ text, voice, rate = 1, outPath }) {
  requireText(text);
  if (!credPath()) throw userError('Google seçili ama .env dosyasında GOOGLE_APPLICATION_CREDENTIALS (hizmet hesabı JSON dosyasının yolu) boş.', 'GOOGLE_APPLICATION_CREDENTIALS yok', 'NOT_CONFIGURED');
  if (!fs.existsSync(credPath())) throw userError('GOOGLE_APPLICATION_CREDENTIALS dosyası bulunamadı. .env dosyasındaki yolu kontrol edin.', 'kimlik dosyası yok', 'NOT_CONFIGURED');
  const params = voiceParams(voice);
  const { words, ssml } = markedSsml(text);
  let resp;
  try {
    [resp] = await clientFactory().synthesizeSpeech({
      input: { ssml },
      voice: params,
      audioConfig: { audioEncoding: 'MP3', speakingRate: typeof rate === 'number' ? Math.min(4, Math.max(0.25, rate)) : 1 },
      enableTimePointing: ['SSML_MARK'],
    });
  } catch (e) {
    throw mapError(e, voice);
  }
  if (!resp || !resp.audioContent || !resp.audioContent.length) throw userError('Google ses servisi boş yanıt verdi.', 'Google: audioContent yok', 'FAILED');
  fs.writeFileSync(outPath, Buffer.from(resp.audioContent));
  const durationSec = mediaDuration(outPath);
  const at = new Map((resp.timepoints || []).map((t) => [t.markName, Number(t.timeSeconds)]));
  let wordTimings = null;
  if (words.length && words.every((_, i) => at.has(`w${i}`))) {
    wordTimings = words.map((w, i) => {
      const start = at.get(`w${i}`);
      const end = i + 1 < words.length ? at.get(`w${i + 1}`) : durationSec;
      return { text: w, start: Math.round(start * 1000) / 1000, end: Math.round(Math.max(start, end) * 1000) / 1000 };
    });
  }
  return { path: outPath, durationSec, wordTimings };
}

async function available() {
  if (!credPath()) return { ok: false, reason: '.env dosyasında GOOGLE_APPLICATION_CREDENTIALS tanımlı değil.' };
  if (!fs.existsSync(credPath())) return { ok: false, reason: 'GOOGLE_APPLICATION_CREDENTIALS dosyası bulunamadı.' };
  return { ok: true };
}

module.exports = {
  name: 'google',
  label: 'Google Cloud TTS (ücretli)',
  ext: 'mp3',
  paid: true,
  costNotice: 'Google Cloud Text-to-Speech ücretli bir servistir (aylık ücretsiz kotası vardır): kotayı aşan her karakter Google Cloud hesabınıza faturalanır.',
  defaults: { VOICE_CHILD: 'tr-TR:FEMALE', VOICE_TEEN: 'tr-TR:MALE', VOICE_ADULT: 'tr-TR:MALE', VOICE_ALL: 'tr-TR:FEMALE', VOICE_FEMALE: 'tr-TR:FEMALE', VOICE_MALE: 'tr-TR:MALE' },
  defaultsEn: { VOICE_CHILD: 'en-US:FEMALE', VOICE_TEEN: 'en-US:MALE', VOICE_ADULT: 'en-US:MALE', VOICE_ALL: 'en-US:FEMALE', VOICE_FEMALE: 'en-US:FEMALE', VOICE_MALE: 'en-US:MALE' },
  synthesize,
  available,
  voiceParams,
  markedSsml,
  _setClientFactory: (fn) => { clientFactory = fn; }, // tests only
};
