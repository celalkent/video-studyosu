// Choices the backend understands, with panel labels. Values are sent to the API as-is; labels come from
// the i18n dictionaries (getters: read at render time, so they follow the selected UI language).
import { t, hasKey, fmtSec as i18nFmtSec, fmtDate as i18nFmtDate } from '../i18n';

// Object with translated fields: i18nItem({ value }, 'audience.kids', ['label', 'hint'])
// -> o.label === t('audience.kids.label'), evaluated whenever it is read.
function i18nItem(base, key, fields) {
  const o = { ...base };
  for (const f of fields) Object.defineProperty(o, f, { enumerable: true, get: () => t(`${key}.${f}`) });
  return o;
}
// Map whose values are translations: STAGES.render -> t('stage.render'); unknown keys -> undefined
const i18nMap = (prefix) => new Proxy({}, {
  get: (_, k) => (typeof k === 'string' && hasKey(`${prefix}.${k}`) ? t(`${prefix}.${k}`) : undefined),
  has: (_, k) => typeof k === 'string' && hasKey(`${prefix}.${k}`),
});

export const AUDIENCES = [
  i18nItem({ value: 'Çocuk', icon: 'Baby' }, 'audience.kids', ['label', 'hint']),
  i18nItem({ value: 'Genç', icon: 'Sparkles' }, 'audience.teens', ['label', 'hint']),
  i18nItem({ value: 'Yetişkin', icon: 'GraduationCap' }, 'audience.adults', ['label', 'hint']),
  i18nItem({ value: 'Herkes', icon: 'Users' }, 'audience.all', ['label', 'hint']),
];

// Focus, level and purpose are not separate backend fields: they are written into the brief the AI reads.
// "prompt" is an instruction to the script AI (server side, Turkish) and is not translated.
export const FOCUS = [
  i18nItem({ value: 'egitim', prompt: 'Ton: eğitim odaklı; bilgiyi net ve doğru aktar.' }, 'focus.edu', ['label', 'hint']),
  i18nItem({ value: 'eglence', prompt: 'Ton: eğlence odaklı; esprili, merak uyandıran ve akılda kalıcı anlat.' }, 'focus.fun', ['label', 'hint']),
];
export const LEVELS = [
  i18nItem({ value: 'baslangic', prompt: 'Anlatım seviyesi: başlangıç; hiçbir ön bilgi varsayma, terimleri açıkla.' }, 'level.beginner', ['label']),
  i18nItem({ value: 'orta', prompt: 'Anlatım seviyesi: orta; temel kavramları bilinen say.' }, 'level.intermediate', ['label']),
  i18nItem({ value: 'ileri', prompt: 'Anlatım seviyesi: ileri; daha teknik ve derin anlat.' }, 'level.advanced', ['label']),
];
export const PURPOSES = [
  i18nItem({ value: 'anlat', prompt: 'Video amacı: konuyu adım adım anlatmak.' }, 'purpose.explain', ['label']),
  i18nItem({ value: 'merak', prompt: 'Video amacı: izleyicide merak uyandırıp daha fazlasını öğrenmeye teşvik etmek.' }, 'purpose.curiosity', ['label']),
  i18nItem({ value: 'ozet', prompt: 'Video amacı: konunun kısa bir özetini ve tekrarını sunmak.' }, 'purpose.summary', ['label']),
  i18nItem({ value: 'nasil', prompt: 'Video amacı: bir şeyin nasıl yapıldığını sırayla göstermek.' }, 'purpose.howto', ['label']),
  i18nItem({ value: 'mizah', prompt: [
    'Video amacı: konuyu komik, kurgulu kısa bir hikâyeyle anlatmak. Senaryo bir olay örgüsü izlesin:',
    '1) Giriş: konuyla ilgili sevimli bir kahraman garip ya da şaşırtıcı bir durumdadır; ilk sahne esprili bir soruyla açılsın.',
    '2) Gelişme: kahraman bir sorunla uğraşır; yanlış anlamalar, abartı ve beklenmedik tepkilerle durum büyür. Bilgiler bu olayların içinden öğrenilsin.',
    '3) Çözüm: kahraman doğru bilgiyi öğrenip sorunu çözer.',
    '4) Kapanış: hikâyeyi bağlayan bir espri ve öğrenilen asıl bilgi.',
    'Her sahnede en az bir komik ayrıntı olsun; karakterlerin repliklerini tırnak içinde, tam cümle olarak ver.',
    'Mizah kibar ve herkese uygun olsun; kimseyle alay etme. Bilgiler yine doğru olsun.',
  ].join('\n') }, 'purpose.comedy', ['label']),
];

// Built-in styles of the video engine. Profiles from Style Studio are added at runtime.
export const STYLES = [
  i18nItem({ value: 'sade', preview: 'sade' }, 'style.minimal', ['label', 'sub', 'hint']),
  i18nItem({ value: 'sinematik', preview: 'sinematik', kidsOff: true }, 'style.cinematic', ['label', 'sub', 'hint']),
];

// Script and narration language (design.language): the language of the video, not of the panel.
// The language names are written in their own language.
export const LANGUAGES = [
  i18nItem({ value: 'tr', label: 'Türkçe' }, 'videoLanguage.tr', ['hint']),
  i18nItem({ value: 'en', label: 'English' }, 'videoLanguage.en', ['hint']),
];

// Visual quality presets of the 2.5D engine (remotion/engine/quality.js). Same scene data, different depth.
export const QUALITIES = ['auto', 'standard', 'cinematic', 'premium', 'classic'].map((value) => i18nItem({ value }, `quality.${value}`, ['label', 'hint']));

export const FORMATS = [
  i18nItem({ value: 'dikey', size: '1080 × 1920', ratio: 9 / 16 }, 'format.vertical', ['label', 'hint']),
  i18nItem({ value: 'yatay', size: '1920 × 1080', ratio: 16 / 9 }, 'format.horizontal', ['label', 'hint']),
  i18nItem({ value: 'kare', size: '1080 × 1080', ratio: 1 }, 'format.square', ['label', 'hint']),
];

export const DURATIONS = [15, 30, 45, 60];
// Same rule as src/script.js sceneCountFor; speech rate 2-3 words per second.
export const sceneCount = (d) => Math.max(3, Math.round(d / 5));
export const wordRange = (d) => [d * 2, d * 3];
export const density = (d) => t(d <= 15 ? 'duration.density15' : d <= 30 ? 'duration.density30' : d <= 45 ? 'duration.density45' : 'duration.density60');

// Provider names are product names (not translated); the note is.
export const PROVIDERS = {
  edge: i18nItem({ label: 'Microsoft Edge' }, 'provider.edge', ['note']),
  elevenlabs: i18nItem({ label: 'ElevenLabs' }, 'provider.elevenlabs', ['note']),
  azure: i18nItem({ label: 'Azure AI Speech' }, 'provider.azure', ['note']),
  google: i18nItem({ label: 'Google Cloud TTS' }, 'provider.google', ['note']),
  piper: i18nItem({ label: 'Piper' }, 'provider.piper', ['note']),
};

// Voice character = which audience's voice is used (names come from the server's voice list).
export const VOICE_PROFILES = [
  i18nItem({ value: 'Çocuk' }, 'voiceProfile.kids', ['label', 'hint']),
  i18nItem({ value: 'Genç' }, 'voiceProfile.teens', ['label', 'hint']),
  i18nItem({ value: 'Yetişkin' }, 'voiceProfile.adults', ['label', 'hint']),
  i18nItem({ value: 'Herkes' }, 'voiceProfile.all', ['label', 'hint']),
];
export const GENDERS = [
  i18nItem({ value: 'otomatik' }, 'gender.auto', ['label']),
  i18nItem({ value: 'kadin' }, 'gender.female', ['label']),
  i18nItem({ value: 'erkek' }, 'gender.male', ['label']),
];

export const voiceLabel = (name) => {
  if (!name) return t('voice.undefined');
  const m = /^[a-z]{2}-[A-Z]{2}-(\w+?)Neural$/.exec(name);
  if (m) return m[1];
  const piper = /^[a-z]{2,3}_[A-Z]{2}-([a-z0-9_]+)-(?:x_low|low|medium|high)$/i.exec(name); // Piper model, e.g. en_US-bryce-medium
  if (piper) return piper[1].charAt(0).toUpperCase() + piper[1].slice(1);
  if (/:FEMALE$/.test(name)) return t('voice.femaleVoice');
  if (/:MALE$/.test(name)) return t('voice.maleVoice');
  return name.length > 18 ? `${name.slice(0, 16)}…` : name;
};
export const voiceGender = (name) => (/Emel|Jenny|Ana|Ava|Emma|Aria|FEMALE|Wavenet-[ACE]\b/i.test(name || '') ? t('gender.female.label') : /Ahmet|Guy|Andrew|Brian|bryce|MALE|Wavenet-[BD]\b/i.test(name || '') ? t('gender.male.label') : null);

export const MOTIONS = ['zoom-in', 'zoom-out', 'pan-left', 'pan-right', 'static'].map((value) => i18nItem({ value }, `motion.${value}`, ['label']));
export const POSES = ['talk', 'gesture', 'idle'].map((value) => i18nItem({ value }, `pose.${value}`, ['label']));

// Job stages reported by the server (job.stages / job.status)
export const STAGES = i18nMap('stage');

export const TOPIC_EXAMPLES = [
  { emoji: '🌌', key: 'sky' }, { emoji: '🐝', key: 'bees' }, { emoji: '🧲', key: 'magnets' },
  { emoji: '🌋', key: 'volcanoes' }, { emoji: '💧', key: 'water' }, { emoji: '🏛️', key: 'pyramids' },
].map((x) => i18nItem(x, `topicExample.${x.key}`, ['title', 'cat']));
export const PROMPT_TIPS = { get length() { return 3; }, map: (fn) => [1, 2, 3].map((i, k) => fn(t(`topic.tip${i}`), k)) };

export const fmtSec = (s) => i18nFmtSec(s);
export const fmtClock = (s) => {
  const v = Math.max(0, Math.floor(s));
  return `${Math.floor(v / 60)}:${String(v % 60).padStart(2, '0')}`;
};
export const fmtDate = (iso) => i18nFmtDate(iso);

// Display names of the engine's drawable characters and backgrounds (keys from remotion/catalog.js)
export const CHARACTER_NAMES = i18nMap('character');
export const BACKGROUND_NAMES = i18nMap('background');
