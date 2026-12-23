// Ses katmanı: seslendirme (TTS) ve ses efektleri. Görüntüden bağımsızdır; render'a "audio" olarak eklenir.
// Anlatım sahne sahne seslendirilir (önbellekli), sonra boşluksuz tek dosyada birleştirilir; sahne sınırları
// kelime zamanlarından çıkar (remotion/timeline.js).
// Sağlayıcılar server/audio/ altında, hepsi aynı arayüzü kullanır:
//   synthesize({ text, voice, rate, outPath }) -> { path, durationSec, wordTimings }
// Sağlayıcı .env'deki TTS_PROVIDER ile ya da panelin "Ses sağlayıcısı" seçimiyle belirlenir.
const fs = require('fs');
const { NARRATOR } = require('../remotion/speaker');
const path = require('path');
const crypto = require('crypto');
const CFG = require('../remotion/audioConfig');
const tts = require('../server/audio');
const { mediaDuration, joinAudio, loudnessEnvelope } = require('../server/audio/media');
const { buildTimeline, silentTimeline } = require('../remotion/timeline');

const sfxLib = require('../server/audio/sfx');
const sfxLibrary = require('../server/audio/sfxLibrary');
const { sfxDir, listSfx, sfxFile } = sfxLib; // assets/sfx araması ve sentetik efektler: server/audio/sfx.js
const SFX_README = `Ses efektleri klasörü
=====================
Bu klasöre Pixabay Sound Effects (https://pixabay.com/sound-effects/) sitesinden kendiniz indirdiğiniz
ses dosyalarını koyun. Uygulama otomatik indirme yapmaz.

Dosya adı = efekt etiketi. Örnekler: rain.mp3, click.mp3, whoosh.mp3, birds.mp3
Yapay zekâ senaryodaki her sahne için "sfx" alanına bu etiketlerden birini yazar; eşleşmeyen etiket sessizce atlanır.
Buradaki dosya, aynı adlı sentetik efektin (whoosh, click, bell, heartbeat, rain) yerine kullanılır.
Desteklenen biçimler: mp3, wav, ogg, m4a. Ayrıntılar için README.md > "Ses efektleri nasıl eklenir".
`;

const providerName = () => tts.providerName();
const getProvider = (name) => tts.getProvider(name);

// Kitleye göre ses (.env'den; boşsa sağlayıcının varsayılanı).
// voiceProfile: panelde seçilen "Çocuk/Genç/Yetişkin/Herkes sesi" (boşsa kitlenin sesi)
// choice: düzeltme kutusundaki "kadın/erkek ses" komutu
// language "en": EN_VOICE_* from .env, else the provider's English defaults (defaultsEn); a multilingual provider
// (ElevenLabs) reads English with its usual voices.
const AUDIENCE_VOICE = { 'Çocuk': 'VOICE_CHILD', 'Genç': 'VOICE_TEEN', 'Yetişkin': 'VOICE_ADULT', 'Herkes': 'VOICE_ALL' };
function voiceKey(k, provider = getProvider(), language = 'tr') {
  const trPick = (x) => process.env[x] || provider.defaults[x] || '';
  const enPick = (x) => process.env[`EN_${x}`] || (provider.multilingual && process.env[x]) || (provider.defaultsEn || {})[x] || (provider.multilingual ? trPick(x) : '');
  return language === 'en' ? enPick(k) : trPick(k);
}

function voiceFor(audience, choice = 'otomatik', provider = getProvider(), voiceProfile = null, language = 'tr') {
  const trPick = (k) => process.env[k] || provider.defaults[k] || '';
  // Multilingual providers: a voice set by hand in VOICE_* (e.g. your own voice) also reads English,
  // ahead of the provider's built-in English defaults.
  const enPick = (k) => process.env[`EN_${k}`] || (provider.multilingual && process.env[k]) || (provider.defaultsEn || {})[k] || (provider.multilingual ? trPick(k) : '');
  const pick = language === 'en' ? enPick : trPick;
  const base = AUDIENCE_VOICE[voiceProfile] || AUDIENCE_VOICE[audience] || 'VOICE_ALL';
  if (choice === 'kadin') return pick('VOICE_FEMALE') || pick(base);
  if (choice === 'erkek') return pick('VOICE_MALE') || pick(base);
  return pick(base);
}

// --- Diyalog sesleri ------------------------------------------------------------
// Her konuşan karaktere anlatıcıdan ve birbirinden farklı bir ses: önce karakterin doğasına uygun ses
// (çocuk/hayvan → genç ses, anne/nine → kadın, baba/dede → erkek), o ses alınmışsa havuzdaki sıradaki ses.
// Sağlayıcının yeterli sesi yoksa (Edge Türkçede 2 ses) sesler tekrar eder; bu bir uyarı olarak bildirilir.
// Cinsiyet, karakterin ekranda çizildiği hâline göre (remotion/engine/rig.js): çocuk at kuyruklu bir kız, öğretmen
// topuzlu bir kadın, bilim insanı ve doktor erkek. Hayvan/nesne karakterlerde cinsiyet yok (null).
const ROLE_VOICE = {
  cocuk: 'VOICE_CHILD', kedi: 'VOICE_CHILD', kopek: 'VOICE_TEEN', kus: 'VOICE_CHILD', ari: 'VOICE_CHILD', balik: 'VOICE_CHILD',
  kelebek: 'VOICE_CHILD', damla: 'VOICE_CHILD', gunes: 'VOICE_TEEN', agac: 'VOICE_ADULT', dunya: 'VOICE_FEMALE',
  anne: 'VOICE_FEMALE', nine: 'VOICE_FEMALE', baba: 'VOICE_MALE', dede: 'VOICE_ADULT', ogretmen: 'VOICE_FEMALE',
  bilimci: 'VOICE_MALE', doktor: 'VOICE_MALE', astronot: 'VOICE_TEEN', robot: 'VOICE_TEEN',
};
const ROLE_GENDER = { cocuk: 'f', anne: 'f', nine: 'f', ogretmen: 'f', dunya: 'f', baba: 'm', dede: 'm', bilimci: 'm', doktor: 'm', astronot: 'm' };
// Her ses anahtarının cinsiyeti; bütün sağlayıcıların varsayılanlarında aynı (server/audio/providers/*)
const KEY_GENDER = { VOICE_CHILD: 'f', VOICE_ALL: 'f', VOICE_FEMALE: 'f', VOICE_TEEN: 'm', VOICE_ADULT: 'm', VOICE_MALE: 'm' };
const POOL = ['VOICE_CHILD', 'VOICE_TEEN', 'VOICE_MALE', 'VOICE_FEMALE', 'VOICE_ADULT', 'VOICE_ALL'];
// Seçilen mankenlerin tarifinden tahmin (kimlik yerleşik değilse): { key, gender }
function roleFromText(t) {
  const s = String(t || '').toLocaleLowerCase('tr');
  const female = /kız|kadın|anne|nine|teyze|hanım|abla|hala|girl|woman|mother|female|lady|grandma/.test(s);
  const male = !female && /oğlan|erkek|adam|baba|dede|amca|dayı|abi|\bbey\b|boy|\bman\b|father|\bmale\b|grandpa/.test(s);
  const gender = female ? 'f' : male ? 'm' : null;
  if (/çocuk|kız|oğlan|bebek|yavru|minik|child|kid|girl|boy/.test(s)) return { key: gender === 'm' ? 'VOICE_TEEN' : 'VOICE_CHILD', gender };
  if (gender) return { key: gender === 'f' ? 'VOICE_FEMALE' : 'VOICE_MALE', gender };
  return null;
}

// Önce karakterin kendi sesi, sonra aynı cinsiyetten boştaki ses; aynı cinsiyetten boş ses kalmadıysa aynı cinsiyetten
// bir ses paylaşılır (anlatıcınınki dahil). Kadın karaktere asla erkek ses verilmez, erkeğe de kadın ses.
function speakerVoices(scenes, narratorVoice, { provider = getProvider(), language = 'tr', describe = {} } = {}) {
  const pick = (k) => voiceKey(k, provider, language);
  const ids = [...new Set((scenes || []).map((s) => s && s.speaker).filter((x) => x && x !== NARRATOR))];
  const used = new Set([narratorVoice]);
  const out = {};
  let shared = false;
  for (const id of ids) {
    const guess = ROLE_VOICE[id] ? null : roleFromText(describe[id]);
    const want = ROLE_VOICE[id] || (guess && guess.key) || POOL[ids.indexOf(id) % POOL.length];
    const gender = ROLE_VOICE[id] ? ROLE_GENDER[id] || null : (guess && guess.gender) || null;
    const keys = [want, ...POOL.filter((k) => k !== want)];
    const same = (gender ? keys.filter((k) => KEY_GENDER[k] === gender) : keys).map(pick).filter(Boolean);
    const any = keys.map(pick).filter(Boolean);
    let v = same.find((x) => !used.has(x)) || (!gender && any.find((x) => !used.has(x)));
    if (!v) { v = same.find((x) => x !== narratorVoice) || same[0] || any.find((x) => x !== narratorVoice) || any[0] || narratorVoice; shared = true; }
    out[id] = v;
    used.add(v);
  }
  return { voices: out, shared };
}

// --- Metin temizliği (anlam değişmez) ------------------------------------------
// Türkçe harfler (ğ, ş, ı, İ, ö, ü, ç) tek karakter biçimine getirilir (NFC); sesin yanlış okuyacağı
// işaretler okunuşuyla değiştirilir; emoji ve görünmez karakterler atılır. language "en": İngilizce okunuşlar.
function cleanForSpeech(text, language = 'tr') {
  if (language === 'en') return cleanEnglish(text);
  let t = String(text || '').normalize('NFC');
  t = t.replace(/[​-‍﻿­]/g, ''); // görünmez karakterler
  t = t.replace(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}]/gu, ''); // emoji
  t = t.replace(/[“”„«»]/g, '"').replace(/[‘’‚]/g, "'").replace(/\s*[–—]\s*/g, ', ').replace(/…/g, '...');
  t = t.replace(/%\s?(\d+(?:[.,]\d+)?)/g, 'yüzde $1').replace(/(\d+(?:[.,]\d+)?)\s?%/g, 'yüzde $1');
  t = t.replace(/\s&\s/g, ' ve ').replace(/°C\b/g, ' santigrat derece').replace(/(\d)\s?°/g, '$1 derece');
  t = t.replace(/(?<![\p{L}])vb\./giu, 've benzeri').replace(/(?<![\p{L}])vs\./giu, 've saire').replace(/(?<![\p{L}])örn\./giu, 'örneğin');
  t = t.replace(/[*_#~`|<>\[\]{}]/g, ' ');
  return t.replace(/\s+/g, ' ').trim();
}

function cleanEnglish(text) {
  let t = String(text || '').normalize('NFC');
  t = t.replace(/[​-‍﻿­]/g, '');
  t = t.replace(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}]/gu, '');
  t = t.replace(/[“”„«»]/g, '"').replace(/[‘’‚]/g, "'").replace(/\s*[–—]\s*/g, ', ').replace(/…/g, '...');
  t = t.replace(/(\d+(?:[.,]\d+)?)\s?%/g, '$1 percent');
  t = t.replace(/\s&\s/g, ' and ').replace(/°C\b/g, ' degrees Celsius').replace(/°F\b/g, ' degrees Fahrenheit').replace(/(\d)\s?°/g, '$1 degrees');
  t = t.replace(/(?<![\p{L}])e\.g\./giu, 'for example').replace(/(?<![\p{L}])i\.e\./giu, 'that is').replace(/(?<![\p{L}])etc\./giu, 'et cetera');
  t = t.replace(/[*_#~`|<>\[\]{}]/g, ' ');
  return t.replace(/\s+/g, ' ').trim();
}

// --- Seslendirme (önbellekli: cache/audio/) -------------------------------------------
// rate: TTS_RATE from .env (default "+0%" = 1). Fitting to the chosen duration is done later in Remotion (playbackRate).
const isCached = (text, voice, provider, rate = tts.baseRate(), language = 'tr', emotion = null) => tts.isCached({ text: cleanForSpeech(text, language), voice, rate, emotion: provider.emotions && process.env.TTS_EMOTION !== 'off' ? emotion : null }, provider);
async function narrate(text, voice, { provider = getProvider(), rate = tts.baseRate(), log = console, language = 'tr', emotion = null } = {}) {
  const r = await tts.synthesize({ text: cleanForSpeech(text, language), voice, rate, emotion }, { provider, log });
  return { file: r.path, cached: r.cached, seconds: r.durationSec, words: r.wordTimings || null };
}

// --- Ses efektleri ----------------------------------------------------------------
// assets/sfx içindeki dosyalar; etiket = dosya adı (uzantısız). Klasör yoksa README.txt ile oluşturulur.
// Dosya yoksa desteklenen etiketler Python ile üretilir (server/audio/sfx.js, tools/sfx_gen.py).
function ensureSfxDir() {
  try {
    fs.mkdirSync(sfxDir(), { recursive: true });
    const readme = path.join(sfxDir(), 'README.txt');
    if (!fs.existsSync(readme)) fs.writeFileSync(readme, SFX_README);
  } catch {}
}
// Yapay zekânın yazabileceği etiketler: assets/sfx dosyaları + sentetik efektler
const availableSfxTags = () => sfxLib.availableTags();
const SFX_FAILED_WARNING = 'Bazı efektler eklenemedi, video bu sahnelerde sessiz efektlerle devam etti.';

// --- Tek parça anlatım ----------------------------------------------------------------
// Sahne parçaları önbellekten gelir (değişmeyen sahne yeniden seslendirilmez), sonra aralarında boşluk
// olmadan tek dosyada birleştirilir. Birleşik dosya da önbellektedir (girdi dosyaları + boşluklar özeti).
function joinNarration(files, gaps, seconds = []) {
  const cuts = seconds.some(Boolean) ? { cuts: seconds.map((x) => (x ? x.toFixed(3) : 0)) } : {};
  const key = crypto.createHash('sha256').update(JSON.stringify({ files: files.map((f) => path.basename(f)), gaps: gaps.map((g) => g.toFixed(3)), ...cuts })).digest('hex').slice(0, 40);
  const out = path.join(tts.cacheDir(), `narration-${key}.m4a`);
  if (fs.existsSync(out) && fs.statSync(out).size > 0) return out;
  const tmp = `${out}.${process.pid}.tmp.m4a`;
  try {
    joinAudio(files, gaps, tmp, seconds);
    fs.renameSync(tmp, out);
  } finally {
    fs.rmSync(tmp, { force: true });
  }
  return out;
}

// Edge her parçanın sonuna ~1,2 sn sessizlik koyar: 12 sahnede ~10 sn boşa gider, metin gereksiz yere kısaltılırdı.
// Son kelimeden sonra kısa bir nefes payı bırakılır; kelime zamanı vermeyen sağlayıcıda dokunulmaz.
const TAIL_KEEP_SEC = 0.35;
function trimTail(p) {
  const last = p.words && p.words.length ? Number(p.words[p.words.length - 1].end) : NaN;
  const cut = Math.round((last + TAIL_KEEP_SEC) * 1000) / 1000;
  return last > 0 && cut < p.seconds - 0.2 ? { ...p, seconds: cut, cut } : p;
}

const TIMELINE_OPTS = { fps: 30, lead: CFG.LEAD_SEC, tail: CFG.TAIL_SEC, maxSpeedup: CFG.MAX_SPEEDUP, maxDeviation: CFG.MAX_DEVIATION };

// Senaryo + tasarım -> render için ses planı, zaman çizelgesi (scenes-timing.json) ve güncel sahne süreleri.
// Seslendirme hatası videoyu durdurmaz: sessiz üretilir, kullanıcıya teknik olmayan uyarı gösterilir,
// teknik ayrıntı sunucu günlüğüne yazılır. onStage('narration' | 'sfx') ilerleme göstergesi içindir.
async function buildAudio(script, design, audience, duration, { log = console, provider: forced, onStage, generateSfx = sfxLib.generateSfx, describe = {} } = {}) {
  const warnings = [];
  let provider = null;
  let voice = null;
  let voices = null; // diyalog: { karakterId: ses }
  let parts = null; // sahne başına: { file, seconds, words }
  let credit = null;
  const language = design.language === 'en' ? 'en' : 'tr';

  if (design.narration) {
    onStage && onStage('narration');
    try {
      provider = forced || getProvider(design.ttsProvider || undefined);
      voice = voiceFor(audience, design.voice, provider, design.voiceProfile, language);
      if (!voice && language === 'en') throw Object.assign(new Error(`${provider.name}: İngilizce ses yok`), { userMessage: 'Seçili ses sağlayıcısında İngilizce ses tanımlı değil.', code: 'INVALID_VOICE' });
      if (provider.quota) {
        const q = await provider.quota().catch(() => null);
        // Yalnızca önbellekte olmayan sahneler kotadan düşer
        const qRate = Math.round(tts.baseRate() * (Number(design.speechRate) || 1) * 100) / 100;
        const dv = speakerVoices(script.scenes, voice, { provider, language, describe }).voices;
        const chars = script.scenes.filter((s) => !isCached(s.text, (s.speaker && dv[s.speaker]) || voice, provider, qRate, language, s.emotion || null)).reduce((a, s) => a + cleanForSpeech(s.text, language).length, 0);
        if (q && q.remaining < chars) throw Object.assign(new Error(`kota yetersiz: kalan ${q.remaining}, gereken ${chars}`), { userMessage: `Seslendirme kotası yetersiz (kalan ${q.remaining}, gereken ${chars} karakter). Video sessiz üretildi.`, code: 'QUOTA' });
      }
      // Panel speech rate (0.8-1.2) multiplies the .env base rate; part of the cache key, so changes re-narrate
      const rate = Math.round(tts.baseRate() * (Number(design.speechRate) || 1) * 100) / 100;
      // Diyalog: her sahne kendi konuşanının sesiyle (anlatıcı satırları anlatıcı sesiyle)
      const dialog = speakerVoices(script.scenes, voice, { provider, language, describe });
      voices = Object.keys(dialog.voices).length ? dialog.voices : null;
      if (voices && dialog.shared) warnings.push('Seçili ses sağlayıcısında her karakter için ayrı ses yok; bazı karakterler aynı sesle konuşuyor.');
      parts = [];
      // Duygu (senaristin yazdığı): destekleyen sağlayıcıda her cümle kendi tonuyla okunur
      for (const s of script.scenes) parts.push(await narrate(s.text, (s.speaker && dialog.voices[s.speaker]) || voice, { provider, rate, log, language, emotion: s.emotion || null }));
      credit = (provider.credit && provider.credit()) || null;
    } catch (e) {
      log.error?.(`[ses] seslendirme yapılamadı (${provider ? provider.name : design.ttsProvider || process.env.TTS_PROVIDER || 'edge'}): ${e.message}`);
      const msg = e.userMessage || 'Seslendirme şu an üretilemedi.';
      warnings.push(/sessiz/.test(msg) ? msg : `${msg} Video sessiz hazırlandı; düzelince "sesi tekrar dene" yazarak sesli sürüm isteyebilirsiniz.`);
      parts = null;
    }
  }

  let timing;
  let narration = null;
  if (parts) {
    parts = parts.map(trimTail);
    timing = buildTimeline(script.scenes.map((s, i) => ({ text: cleanForSpeech(s.text, language), seconds: parts[i].seconds, words: parts[i].words })), duration, TIMELINE_OPTS);
    try {
      const file = joinNarration(parts.map((p) => p.file), timing.scenes.map((s) => s.gapAfter), parts.map((p) => p.cut));
      narration = { file, seconds: Math.round(mediaDuration(file) * 100) / 100 };
      // loudness envelope for the speakers' mouths (once per narration; without it the mouths follow the text)
      try { narration.rms = loudnessEnvelope(file); } catch (e) { log.warn?.(`[ses] ses genliği ölçülemedi: ${e.message}`); }
    } catch (e) {
      log.error?.(`[ses] anlatım birleştirilemedi: ${e.message}`);
      warnings.push('Seslendirme birleştirilemedi. Video sessiz hazırlandı; "sesi tekrar dene" yazarak sesli sürüm isteyebilirsiniz.');
      timing = null;
    }
    if (timing && timing.warning) warnings.push(timing.warning);
    if (timing && timing.estimated) warnings.push('Bu ses sağlayıcısı kelime zamanı vermediği için altyazı ve sahne geçişleri cümle uzunluğuna göre tahmini yerleştirildi.');
  }
  if (!timing) {
    narration = null;
    timing = silentTimeline(script.scenes, TIMELINE_OPTS.fps);
  }

  // Efektler ("Efektler ekleniyor" adımı): her sahneye kendi süresinde bir efekt. Önce assets/sfx dosyası,
  // yoksa Python ile üretilen (önbellekli) efekt. Bilinmeyen etiket sessizce atlanır; bilinen bir efekt
  // üretilemezse video durmaz, kullanıcıya tek bir sade uyarı gösterilir, ayrıntı günlükte kalır.
  const sfx = [];
  if (design.sfx) {
    onStage && onStage('sfx');
    let failed = 0;
    for (let i = 0; i < script.scenes.length; i++) {
      const tag = sfxLib.normTag(script.scenes[i].sfx);
      if (!tag || !sfxLib.isKnownTag(tag)) continue;
      const file = await generateSfx(tag, timing.scenes[i].seconds, { log });
      if (file) sfx.push({ scene: i, file, tag, ...(sfxLibrary.isLoop(tag) ? { loop: true } : {}) });
      else failed++;
    }
    if (failed) warnings.push(SFX_FAILED_WARNING);
  }

  const scenes = script.scenes.map((s, i) => ({ ...s, seconds: timing.scenes[i].seconds }));
  const audio = {
    provider: narration ? provider.name : null,
    voice: narration ? voice : null,
    ...(narration && voices ? { voices } : {}),
    rate: timing.rate,
    narration,
    sfx,
    // Arka plan müziği: görünüm paketinin yatağı (kütüphanede varsa); konuşma sırasında videoda otomatik kısılır
    music: design.music !== false && sfxLibrary.bedFile(design.pack || 'klasik') ? { file: sfxLibrary.bedFile(design.pack || 'klasik') } : null,
    credit: narration ? credit : null,
  };
  return { scenes, audio, timing, warnings, total: timing.total };
}

// Render'a giden ses bilgisi: dosyalar data URL olarak gömülür (sonradan eklenen dosyalar da çalışır).
// Anlatım tek <Audio>, efektler ayrı <Audio>'lar.
function audioProps(audio) {
  if (!audio) return null;
  const mime = (f) => (/\.wav$/i.test(f) ? 'audio/wav' : /\.ogg$/i.test(f) ? 'audio/ogg' : /\.m4a$/i.test(f) ? 'audio/mp4' : 'audio/mpeg');
  const cache = new Map();
  const url = (f) => {
    if (!cache.has(f)) cache.set(f, `data:${mime(f)};base64,${fs.readFileSync(f).toString('base64')}`);
    return cache.get(f);
  };
  return {
    rate: audio.rate || 1,
    narration: audio.narration && fs.existsSync(audio.narration.file) ? { src: url(audio.narration.file), seconds: audio.narration.seconds, rms: audio.narration.rms || null } : null,
    sfx: (audio.sfx || []).filter((x) => fs.existsSync(x.file)).map((x) => ({ scene: x.scene, src: url(x.file), loop: !!x.loop })),
    music: audio.music && fs.existsSync(audio.music.file) ? { src: url(audio.music.file) } : null,
    // Otomatik efektlerin sesleri (src/effects.js): kare tabanlı başlangıç ve süre
    fx: (audio.fx || []).filter((x) => fs.existsSync(x.file)).map((x) => ({ id: x.id, from: x.from, dur: x.dur, texture: !!x.texture, src: url(x.file) })),
  };
}

// --- Ses komutları (düzeltme kutusu) ----------------------------------------------
// "sesi kapat", "efektleri kaldır", "anlatıcıyı değiştir" gibi istekler yalnızca ses ayarlarını değiştirir;
// senaryo ve görüntü aynen kalır. İstek yalnızca ses komutlarından oluşuyorsa yapay zekâya gidilmez.
const AUDIO_RULES = [
  { re: /kadın\s+(ses\p{L}*|anlatıcı\p{L}*|seslendirme\p{L}*)(\s+(olsun|yap\p{L}*|kullan\p{L}*))?/gu, set: { narration: true, voice: 'kadin' } },
  { re: /erkek\s+(ses\p{L}*|anlatıcı\p{L}*|seslendirme\p{L}*)(\s+(olsun|yap\p{L}*|kullan\p{L}*))?/gu, set: { narration: true, voice: 'erkek' } },
  { re: /(anlatıcı\p{L}*|ses\p{L}*|seslendirme\p{L}*)\s+değiş\p{L}*|başka\s+(bir\s+)?(ses|anlatıcı)\p{L}*(\s+(olsun|kullan\p{L}*))?/gu, set: { narration: true, voice: 'degistir' } },
  { re: /(ses(?:in)?\s+efekt\p{L}*|efekt\p{L}*)\s+(kapat\p{L}*|kaldır\p{L}*|sil\p{L}*|olmasın|istemiyorum)/gu, set: { sfx: false } },
  { re: /(ses(?:in)?\s+efekt\p{L}*|efekt\p{L}*)\s+(aç\p{L}*|ekle\p{L}*|geri\s+\p{L}+|olsun)/gu, set: { sfx: true } },
  { re: /(seslendirme\p{L}*|anlatıcı\p{L}*|anlatım\s+ses\p{L}*|ses\p{L}*)\s+(kapat\p{L}*|kaldır\p{L}*|sustur\p{L}*|olmasın|istemiyorum)|sessiz\s+(olsun|yap\p{L}*)/gu, set: { narration: false } },
  { re: /(seslendirme\p{L}*|ses\p{L}*)\s+(aç\p{L}*|ekle\p{L}*|geri\s+\p{L}+|tekrar\s+dene\p{L}*|olsun)|sesli\s+(olsun|yap\p{L}*)/gu, set: { narration: true } },
];
const FILLER = /(^|\s)(lütfen|ve|da|de|bir|biraz|olsun|yap|artık|tamamen|şimdi|sonra|ayrıca|ama|bu|videoda|videonun|videodaki)(?=\s|$)/gu;

// Kadın/erkek ses kimliğinin cinsiyeti (varsayılan seslerden); bilinmiyorsa null
function voiceGender(audience, choice, provider, voiceProfile = null, language = 'tr') {
  if (choice === 'kadin' || choice === 'erkek') return choice;
  const v = voiceFor(audience, 'otomatik', provider, voiceProfile, language);
  if (v && v === voiceFor(audience, 'kadin', provider, null, language)) return 'kadin';
  if (v && v === voiceFor(audience, 'erkek', provider, null, language)) return 'erkek';
  return null;
}

// Dönüş: null (ses komutu yok) | { changes, only, summary }
function parseAudioRequest(request, design, audience) {
  let text = String(request || '').toLocaleLowerCase('tr');
  const changes = {};
  for (const r of AUDIO_RULES) {
    if (r.re.test(text)) {
      r.re.lastIndex = 0;
      text = text.replace(r.re, ' ');
      Object.assign(changes, r.set);
    }
    r.re.lastIndex = 0;
  }
  if (!Object.keys(changes).length) return null;
  if (changes.voice === 'degistir') {
    let prov;
    try { prov = getProvider(design.ttsProvider || undefined); } catch { prov = getProvider('edge'); }
    const g = voiceGender(audience, design.voice, prov, design.voiceProfile, design.language);
    changes.voice = g === 'kadin' ? 'erkek' : 'kadin';
  }
  const rest = text.replace(/[.,;:!?…"'()\-]/g, ' ').replace(FILLER, ' ').trim();
  const parts = [];
  if (changes.narration === false) parts.push('seslendirme kapatıldı');
  if (changes.narration === true && !changes.voice) parts.push('seslendirme açıldı');
  if (changes.voice) parts.push(`anlatıcı: ${changes.voice === 'kadin' ? 'kadın' : 'erkek'} ses`);
  if (changes.sfx === false) parts.push('efektler kaldırıldı');
  if (changes.sfx === true) parts.push('efektler açıldı');
  return { changes, only: rest.length === 0, summary: parts.join(', ') };
}

// Panelde ses adımında gösterilen bilgi: sağlayıcılar (kullanılabilir mi, uyarı), varsayılan, efektler, kota
async function status() {
  let def = null;
  let error = null;
  try { def = providerName(); } catch (e) { error = e.userMessage; }
  const providers = await tts.providerStatus();
  let quota = null;
  let credit = null;
  if (def) {
    const p = getProvider(def);
    if (p.quota && (await p.available()).ok) quota = await p.quota().catch(() => null);
    credit = p.credit ? p.credit() : null;
  }
  // Voice names per provider (for the panel's voice cards): audience voices and the female/male voices
  const voices = {};
  for (const p of providers) {
    try {
      const inst = getProvider(p.id);
      const set = (lang) => ({
        profiles: Object.fromEntries(Object.keys(AUDIENCE_VOICE).map((k) => [k, voiceFor(k, 'otomatik', inst, null, lang)])),
        female: voiceFor('Herkes', 'kadin', inst, null, lang), male: voiceFor('Herkes', 'erkek', inst, null, lang),
      });
      // Turkish voices stay at the top level (older panels read them there); English ones under "en".
      // languages: which languages the provider can speak (Piper: only those with an installed model)
      voices[p.id] = { ...set('tr'), en: set('en'), languages: inst.languages ? inst.languages() : ['tr', 'en'] };
    } catch { voices[p.id] = null; }
  }
  return { provider: def, providers, error, sfx: listSfx().map((x) => x.tag), quota, credit, voices };
}

module.exports = {
  speakerVoices, voiceKey, status, isCached, parseAudioRequest, providerName, getProvider, voiceFor, cleanForSpeech, narrate, ensureSfxDir, listSfx, sfxFile, availableSfxTags, SFX_FAILED_WARNING, joinNarration, trimTail, buildAudio, audioProps, mediaDuration, AUDIENCE_VOICE, TIMELINE_OPTS };
