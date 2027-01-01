// Senaryo üretimi: NVIDIA (OpenAI uyumlu) API, JSON doğrulama ve yeniden deneme (üretim 1, revizyon en fazla 2 kez).
// LLM önce konuya göre bir "tasarım planı" (duygu, renkler, karakterler, arka plan), sonra akıcı
// cümlelerle sahne anlatımlarını üretir.

const { availableSfxTags } = require('./audio');
const { normalizeDesign, DESIGN_KEYS, normHex, MOOD_PALETTES, moodKey } = require('../remotion/theme');
const { CHARACTERS, BACKGROUNDS, PROPS, matchCharacter, matchBackground } = require('../remotion/catalog');
const RIG = require('../remotion/engine/rig');
const LOC = require('../remotion/locations');
const SENTENCE = require('./sentenceCheck');
const { keepsKeyConcepts, keyConcepts } = require('./keyConcepts');
const { cleanSceneManken } = require('./characters');
const TPL = require('./templates');
const { requestPlan, withWatch } = require('./hook');

// Kitleye göre dil (panelden gelir, sistem talimatına eklenir)
const AUDIENCES = {
  'Çocuk': 'Kısa ve sade cümleler kur, zor kelime kullanma. Anlatım neşeli ve sıcak olsun.',
  'Genç': 'Günlük konuşma dili kullan; samimi ve merak uyandıran bir anlatım olsun.',
  'Yetişkin': 'Daha olgun, düzgün ve akıcı cümleler kur; konuya biraz daha derin gir.',
  'Herkes': 'Çocuklara da uygun ama akıcı bir dil kullan. Rahatsız edici, korkutucu veya kaba hiçbir içerik olmasın.',
};
const DEFAULT_AUDIENCE = 'Herkes';

// Stil: panelden gelir, sistem talimatına parametre olarak eklenir.
const STYLES = {
  sade: { tone: 'Canlı ve sıcak bir anlatım kullan.', plan: 'Görsel: düz renkler, az doku, net şekiller. Palette parlak ve birbirinden net ayrılan renkler seç.' },
  sinematik: { tone: 'Belgesel havasında, sakin ve merak uyandıran bir anlatım kullan.', plan: 'Görsel: koyu, az doygun tonlar, doku ve kenar karartma. Palette konunun renklerini seç; koyulaştırma otomatik yapılır.' },
};
const FORMAT_TEXT = { dikey: 'dikey (9:16)', yatay: 'yatay (16:9)', kare: 'kare (1:1)' };
const MOTIONS = ['zoom-in', 'zoom-out', 'pan-left', 'pan-right', 'static'];
const POSES = ['idle', 'talk', 'gesture'];
const MAX_NOTE_WORDS = 10;
const DURATIONS = [15, 30, 45, 60];
const MIN_SCENE = 3;
const MAX_SCENE = 10;
const WORDS_PER_SEC = { min: 2, max: 3 }; // konuşma hızı (Türkçe; İngilizce de bu aralıktadır)

// Senaryo ve anlatım dili (design.language). Talimatlar Türkçe kalır; yazılacak metnin dili değişir.
const LANGUAGES = { tr: 'Türkçe', en: 'İngilizce (English)' };
const langOf = (language) => (language === 'en' ? 'en' : 'tr');
const langName = (language) => LANGUAGES[langOf(language)];
// İngilizce videoda örnek cümleler de İngilizce verilir (model örnekteki dile kayabilir).
const EXAMPLES = {
  tr: { bad: 'Anne baba birleşir.', good: 'Bir çocuğun hayatı, annesi ve babası bir araya geldiğinde başlar.', links: '"Peki bu nasıl oluyor?", "İşte burada ilginç olan şey başlıyor."', number: '"8 gezegen var"' },
  en: { bad: 'Parents join.', good: 'A child\'s life begins when a mother and a father come together.', links: '"So how does this happen?", "Here is where it gets interesting."', number: '"There are 8 planets"' },
};
// Talimattaki hedef hız. İngilizce kelimeler kısa olduğu için model aynı süreye fazla kelime yazmaya eğilimli;
// İngilizce sesler (ör. Piper Bryce ~2 kelime/sn) de yavaş okur. Hedef 2-2.6, doğrulama sınırı yine WORDS_PER_SEC.max.
const PROMPT_WPS = { tr: WORDS_PER_SEC, en: { min: 2, max: 2.6 } };
function languageRule(language) {
  if (langOf(language) !== 'en') return null;
  return 'DİL: Bu video İNGİLİZCE. "title", her "narration" ve her "note" alanını YALNIZCA doğal, akıcı İngilizce (English) yaz; tek bir Türkçe kelime kullanma. Konu veya kapsam Türkçe verilmiş olabilir: anlamını İngilizceye aktar. "plan.characters" ve "plan.background" alanlarına listedeki kimlikleri aynen yaz; JSON alan adları değişmez.';
}
const MIN_SENTENCE_WORDS = 4; // kesin red sınırı (validateScene); istemdeki ve sentenceCheck'teki hedef 6-18 kelime

// Cümle yapısı kuralları (tüm dillerde): parçalı ifade yok; özne + çekimli yüklem (+ gerekirse zarf/tümleç).
// Her dilin kendi iyi/kötü örneği vardır; istemde yalnızca videonun dilindeki örnek verilir (model örnekteki dile kayabilir).
const SENTENCE_EXAMPLES = {
  en: { good: 'When two magnets face each other, opposite poles pull them together.', bad: 'Opposites attract. Strong pull.' },
  tr: { good: 'İki mıknatıs birbirine yaklaştığında zıt kutuplar onları birbirine çeker.', bad: 'Zıt kutuplar. Güçlü çekim.' },
};
function sentenceRules(language) {
  const order = [langOf(language)];
  return [
    'CÜMLE YAPISI ("narration" içindeki HER cümle için, videonun dili ne olursa olsun):',
    '- Her cümle tam bir cümle olsun: özne + çekimli yüklem, anlamın gerektirdiği yerde zarf veya tümleç (nasıl, nerede, ne zaman, neye, kime). Parçalı ifade, başlık gibi isim öbekleri ya da tek kelimelik cümle yazma.',
    '- Her cümle açık bir özne ile başlasın veya açık bir özne içersin; özneyi düşürme (yalnızca fiil ekinden anlaşılan özne yetmez).',
    '- Her cümlede çekimli bir yüklem bulunsun (Türkçede çekim eki ya da ek-fiil: "çeker", "atıyor", "önemlidir"; İngilizcede çekimli fiil: "pulls", "is", "erupted").',
    '- Her cümle 6-18 kelime arasında olsun. Soru cümleleri de bu kurallara uyar.',
    ...order.map((l) => `- ${l === 'en' ? 'İngilizce' : 'Türkçe'} iyi örnek: "${SENTENCE_EXAMPLES[l].good}" Kötü örnek (yazma): "${SENTENCE_EXAMPLES[l].bad}"`),
  ];
}
// Türkçe hedef kelime sayısı: süre × 2,5 kelime/sn × 0,9 pay (seslendirme seçilen süreyi aşmasın diye).
// İngilizcede mevcut aralık (PROMPT_WPS.en) kullanılır.
const TR_WPS = 2.5;
const TR_MARGIN = 0.9;
// pace: seslendirme sağlayıcısının tempo çarpanı (duygulu ElevenLabs modeli daha yavaş okur: 0,85)
function targetWords(duration, language = 'tr', pace = ttsPace()) {
  return langOf(language) === 'en' ? null : Math.round(duration * TR_WPS * TR_MARGIN * pace);
}
// Hedef, videonun kendi sesine göre hesaplanır: createScript seçilen sağlayıcıyı bu bağlama koyar (yoksa .env'deki)
const ttsContext = new (require('async_hooks').AsyncLocalStorage)();
function ttsPace(provider = ttsContext.getStore()) {
  if (process.env.SCRIPT_TTS_PACE === 'off') return 1;
  try { return require('../server/audio').paceFactor(provider || undefined); } catch { return 1; }
}

function normalizeAudience(a) {
  return Object.prototype.hasOwnProperty.call(AUDIENCES, a) ? a : DEFAULT_AUDIENCE;
}

// Sahne sayısı süreden hesaplanır (ortalama ~5 sn: bir tam cümle için yeterli süre).
function sceneCountFor(duration) {
  return Math.max(3, Math.round(duration / 5));
}

function wantsNotes(audience) {
  return audience !== 'Çocuk';
}

const wordCount = (s) => String(s || '').trim().split(/\s+/).filter(Boolean).length;

// characters: kullanıcının seçtiği mankenler (src/characters.promptCast); varsa her sahnede "manken" alanı istenir
function sceneSchema(audience, characters = null) {
  const manken = characters && characters.length ? `, "manken": [{ "id": "<karakter-kimliği>", "pose": "<poz-kimliği>" }]` : '';
  const note = wantsNotes(audience) ? ', "note": "..."' : '';
  const tags = availableSfxTags();
  const sfx = tags.length ? `, "sfx": "${tags.join('|')}" (yalnızca uyan sahnede; uymuyorsa bu alanı yazma)` : '';
  const lighting = Object.values(LOC.LIGHTINGS).map((l) => l.label).join('|');
  const times = Object.values(LOC.TIMES).map((l) => l.label).join('|');
  return `{ "seconds": <tam sayı>, "narration": "Tam ve akıcı bir cümle."${note}, "motion": "${MOTIONS.join('|')}", "character_pose": "${POSES.join('|')}", "hand_pose": "${RIG.HAND_POSE_IDS.join('|')}"${manken}${sfx}, "location": { "id": "<arka-plan-kimliği>-<kısa-ad>", "name": "...", "description": "Mekânın bu sahnedeki tek cümlelik tarifi.", "props": ["..."], "lighting": "${lighting}", "time_of_day": "${times}" } }`;
}

// Ses efekti kuralı: assets/sfx dosyaları + Python ile üretilebilen efektler listelenir; liste boşsa kural yok.
const SFX_MEANING = { whoosh: 'hızlı geçiş/hareket', click: 'tıklama/düğme', bell: 'zil/bildirim', heartbeat: 'kalp atışı/heyecan', rain: 'yağmur' };
function sfxRule() {
  const tags = availableSfxTags();
  if (!tags.length) return null;
  const list = tags.map((t) => (SFX_MEANING[t] ? `${t} (${SFX_MEANING[t]})` : t)).join(', ');
  return `- "sfx": sahnenin konusuna uyan bir ses efekti. Kullanılabilir efektler: ${list}. Sahnede bu seslerden biri anlatılıyor veya geçiyorsa (örn. yağmur sahnesinde rain) o sahneye mutlaka ekle. YALNIZCA bu listeden yaz; uyan yoksa alanı hiç yazma, yeni ad uydurma.`;
}

function schemaText(audience, characters = null) {
  return `{ "title": "...", "plan": { "mood": "...", "palette": ["#rrggbb", "#rrggbb", "#rrggbb"], "characters": ["..."], "background": "..." }, "scenes": [ ${sceneSchema(audience, characters)} ] }`;
}

// Kullanıcının Mankenler kütüphanesinden seçtiği karakterler (en fazla 2): adları ve pozları LLM'e verilir;
// sahnelerde yalnızca bu karakterler ve bu pozlar kullanılır.
function mankenRules(characters) {
  if (!characters || !characters.length) return [];
  const list = characters.map((c) => `- "${c.id}": ${c.name}${c.description ? ` (${c.description})` : ''}. Pozlar: ${c.poses.map((p) => `"${p.id}" (${p.name})`).join(', ')}`);
  return [
    '',
    'SEÇİLEN KARAKTERLER (kullanıcı seçti; videoda görünen karakterler yalnızca bunlardır):',
    ...list,
    '- Her sahneye "manken" alanı ekle: o sahnede görünen karakter(ler) ve pozları, ör. [{ "id": "<karakter-kimliği>", "pose": "<poz-kimliği>" }]. Bir sahnede 1 ya da (iki karakter seçildiyse) 2 karakter olabilir.',
    '- "id" ve "pose" değerlerini YALNIZCA yukarıdaki listeden aynen yaz; listede olmayan karakter ya da poz uydurma. Pozu sahnenin anlatımına göre seç (poz adına bak).',
    '- Karakterin adını anlatımda kullanmak zorunda değilsin; kullanırsan yukarıdaki adı aynen yaz. Karakterin görünüşünü (yüz, kıyafet) anlatımda tarif etme.',
  ];
}

// Kullanıcının sihirbazda yazdığı mekân öğeleri (katalog kimlikleri): her biri en az bir mekânın "props" listesinde olsun.
function wantedPropRules(wanted) {
  const ids = (wanted || []).filter((id) => PROPS[id]);
  if (!ids.length) return [];
  return [
    `- KULLANICININ İSTEDİĞİ ÖĞELER: ${ids.map((id) => `"${id}" (${PROPS[id].desc})`).join(', ')}. Bunların her birini konuya en uygun mekânın "props" listesine bu kimlikle yaz (her öğe en az bir mekânda; bir mekânda en fazla ${LOC.MAX_PROPS} nesne). Anlatımda bu öğelerden söz etmek zorunda değilsin.`,
  ];
}

const characterList = () => Object.entries(CHARACTERS).map(([id, c]) => `${id} (${c.desc})`).join(', ');
const backgroundList = () => Object.entries(BACKGROUNDS).map(([id, b]) => `${id} (${b.desc})`).join(', ');
const propList = () => Object.values(PROPS).map((p) => p.desc).join(', ');

// Mekân kuralları (her sahnenin "location" alanı). Mekânlar her videoda konuya göre sıfırdan tanımlanır.
function locationRules(minLoc = LOC.MIN_LOCATIONS) {
  return [
    '',
    'MEKÂNLAR (her sahnede ZORUNLU "location" alanı):',
    `- Video ${minLoc}-${LOC.MAX_LOCATIONS} farklı mekânda geçsin (en az ${minLoc} farklı mekân ZORUNLU). Mekânları konunun akışına göre sırala (anlatım bir yerden diğerine mantıklı ilerlesin).`,
    '- Mekân HER SAHNEDE DEĞİŞİR: aynı mekân ardışık iki sahnede OLMASIN (1. ve 2. sahne aynı yerde geçemez). Sahne sayısı mekân sayısından fazlaysa önceki bir mekâna geri dön, ama hemen bir önceki sahnenin mekânına değil.',
    '- Örnek sıralama (3 mekân, 7 sahne): A, B, A, C, B, C, A. YANLIŞ: A, A, B, B, C, C, C. Yazmadan önce her sahnenin "location.id" değerini bir öncekiyle karşılaştır.',
    `- "id": küçük harf, tireli kısa kimlik; mutlaka şu arka plan kimliklerinden biriyle başlasın: ${Object.keys(BACKGROUNDS).join(', ')}. Biçim: "<arka plan kimliği>-<bu konudaki yerin adı>". Yer adını BU VİDEONUN KONUSUNDAN türet: konunun geçtiği, anlatımda adı geçen yerler. Bir mekâna geri dönülünce aynı "id" (ve aynı "name", "lighting", "time_of_day") kullanılır.`,
    '- "name": mekânın kısa adı (2-4 kelime).',
    '- Her mekân KONUNUN DÜNYASINDAN olsun: konuyla bağı olmayan genel yerler (mutfak, nehir kıyısı, rastgele bir laboratuvar) yalnızca anlatım gerçekten orada geçiyorsa seçilir.',
    '- "description": mekânın tek cümlelik tarifi (8-30 kelime). Bu videonun konusunun ve o sahnenin anlatımının geçtiği yeri anlat (ör. fotosentez için "Güneş alan bir çayırda, yaprakları ışığa dönük genç bir fidan."). Yüz, insan ya da karakter tarif etme; yalnızca yer ve nesneler. Aynı mekâna dönülünce aynı tarif.',
    `- "props": o sahnede görünen 0-${LOC.MAX_PROPS} nesne, YALNIZCA şu listeden: ${propList()}. Yalnızca anlatımda geçen ya da konuyla doğrudan ilgili nesneleri yaz; konu dışı nesne ekleme, uygun nesne yoksa boş liste.`,
    `- "lighting": ${Object.values(LOC.LIGHTINGS).map((l) => l.label).join(', ')}. "time_of_day": ${Object.values(LOC.TIMES).map((l) => l.label).join(', ')}.`,
  ];
}

// Kitle, süre, stil ve format panelden gelir; burada sabit değer yoktur.
// styleProfile: Stil Stüdyosu profilinin özeti ({ name, style, palette, text }); yalnızca genel tarz yönü verir.
// sceneCount: ölçülmüş stil profilinin kesim sıklığından gelen sahne sayısı hedefi (yoksa süreye göre varsayılan)
function buildSystemPrompt({ audience, duration, style = 'sade', format = 'dikey', styleProfile = null, language = 'tr', sceneCount = null, characters = null, wantedProps = null }) {
  const n = sceneCount || sceneCountFor(duration);
  const tw = targetWords(duration, language);
  const ex = EXAMPLES[langOf(language)];
  const wps = PROMPT_WPS[langOf(language)];
  const st = STYLES[style] || STYLES.sade;
  const kid = audience === 'Çocuk';
  const lines = [
    `Sen ${FORMAT_TEXT[format] || FORMAT_TEXT.dikey} eğitici kısa videolar için senaryo yazan bir asistansın. Her sahnenin "narration" alanı anlatıcının söylediği metindir ve altyazı olarak görünür.`,
    languageRule(language),
    `Hedef kitle: ${audience}. ${AUDIENCES[audience]}`,
    `Stil: ${style}. ${st.tone}`,
    styleProfile && styleProfile.text ? `Stil profili ("${styleProfile.name}"): ${styleProfile.text}. Bu tarzı yalnızca genel bir yön olarak kullan; hiçbir videonun içeriğini, karakterlerini, metnini veya markasını kopyalama, içerik tamamen özgün olsun.` : null,
    '',
    'ÖNCE TASARIM PLANI ("plan"):',
    '- mood: konunun duygusu (örn. sıcak, merak uyandıran, sakin, hüzünlü, enerjik, gizemli).',
    '- palette: konuya ve duyguya uygun 3-5 renk (#rrggbb). Renkleri konudan seç: deniz için maviler, orman için yeşiller, güneş ve enerji için sarı-turuncu, aile için sıcak tonlar. Her videoda aynı renkleri kullanma; konuyla ilgisi yoksa yeşil veya kırmızı kullanma. İlk renk ana arka plan rengidir.',
    `- ${st.plan}`,
    styleProfile && styleProfile.palette ? `- Stil profili paleti: ${styleProfile.palette.join(', ')}. palette alanında bu renkleri bu sırayla kullan.` : null,
    kid ? '- Kitle çocuk: renkler sıcak ve yumuşak olsun, ama yine konuya göre seçilsin.' : null,
    `- characters: konunun gerektirdiği 1-4 karakter (sahne kalabalık olmasın, çoğu konu için 1-3 yeterli), yalnızca şu listeden: ${characterList()}. Konuyla ilgisi olmayan karakter ekleme (örn. aile için anne, baba, cocuk; uzay için astronot; arılar için ari).`,
    `- background: videonun genel (ilk sahnedeki) arka planı, yalnızca şu listeden: ${backgroundList()}.`,
    '',
    'SONRA SAHNELER ("scenes"):',
    `- Videonun toplam süresi tam olarak ${duration} saniye. "seconds" değerlerinin toplamı tam olarak ${duration} olmalı.`,
    tw
      ? `- "narration" alanını ${langName(language)}, akıcı ve tam cümlelerle yaz; anlatıcı bu metni sesli okuyacak. KELİME HEDEFİ: bütün videoda toplam yaklaşık ${tw} kelime (${duration} sn × 2,5 × 0,9). Bu bir hedeftir, tutturmak için cümle yapısını bozma; gerekirse daha az ama tam cümle yaz. Metin bu hedefin çok üstüne çıkarsa video seçilen süreye sığmaz.`
      : `- "narration" alanını ${langName(language)}, akıcı ve tam cümlelerle yaz; anlatıcı bu metni sesli okuyacak. KELİME HEDEFİ: bütün videoda toplam yaklaşık ${Math.round(wps.min * duration)}-${Math.round(wps.max * duration)} kelime. Bu bir hedeftir, tutturmak için cümle yapısını bozma; gerekirse daha az ama tam cümle yaz.`,
    sceneCount ? `- Tam olarak ${n} sahne yaz (stil profilinin kesim sıklığı). Her sahne ${MIN_SCENE}-${MAX_SCENE} saniye (tam sayı) ve her sahnede tek bir fikir olsun.` : `- Yaklaşık ${n} sahne yaz. Her sahne ${MIN_SCENE}-${MAX_SCENE} saniye (tam sayı) ve her sahnede tek bir fikir olsun.`,
    ...sentenceRules(language),
    tw
      ? `- "seconds" değeri S olan sahnede yaklaşık ${TR_WPS * TR_MARGIN}×S kelime hedefle (örn. 5 sn → yaklaşık ${Math.round(5 * TR_WPS * TR_MARGIN)} kelime). Sahnenin süresi tam bir cümleye yetmiyorsa süreyi artır, cümleyi kısaltıp bozma. Cümleleri yarıda kesme.`
      : `- Konuşma hızı saniyede ${wps.min}-${wps.max} kelimedir: ${'"seconds"'} değeri S olan sahnede yaklaşık ${wps.min}×S ile ${wps.max}×S kelime hedefle. Sahnenin süresi tam bir cümleye yetmiyorsa süreyi artır, cümleyi kısaltıp bozma. Cümleleri yarıda kesme.`,
    `- Cümleler arasında doğal bağlaçlar ve geçişler kullan (örn. ${ex.links}).`,
    '- İlk sahne merak uyandıran bir soru olsun. Son sahnelerden biri kısa bir özet, en son sahne bir kapanış cümlesi olsun.',
    `- "motion": kamera hareketi (${MOTIONS.join(', ')}). "character_pose": konuşan karakterin pozu (idle: durağan, talk: konuşan, gesture: eliyle anlatan).`,
    `- "hand_pose": konuşan karakterin el ve kol hareketi, anlatıma göre seç: ${RIG.HAND_POSE_IDS.map((k) => `${k} (${RIG.HAND_POSES[k].label})`).join(', ')}. Ör. bir şeyi gösteriyorsa point, soru soruyorsa think, sıralıyorsa count, selamlıyorsa wave.`,
    sfxRule(),
    ...locationRules(LOC.minLocationsFor(duration, n)),
    ...wantedPropRules(wantedProps),
    ...mankenRules(characters),
    '',
    wantsNotes(audience) ? `- Her sahneye "note" alanı ekle: anlatımı tamamlayan, en fazla ${MAX_NOTE_WORDS} kelimelik kısa bir açıklama.` : null,
    `- Bir sayı veya oran anlatıyorsan rakamla yaz (örn. ${ex.number}).`,
    '- Bilgiler doğru olsun: emin olmadığın bir ayrıntıyı yazma, genel ve doğruluğundan emin olduğun bilgileri seç.',
    '- Gerçek kişi, marka veya telifli içerik kullanma.',
    '',
    `YALNIZCA şu şemada geçerli bir JSON döndür, başka hiçbir metin, açıklama veya kod bloğu ekleme:\n${schemaText(audience, characters)}`,
  ];
  return lines.filter((l) => l !== null).join('\n');
}

// Kullanıcının onayladığı konu ayrıntısı varsa konuya eklenir.
function topicText(topic, brief) {
  // job 23: "sadık kal" made the model copy the points word for word, slips included ("göte girme şemsiyeler",
  // "Kapanık mekanizma"); the points say WHAT to cover, the narration is written fresh
  return brief
    ? `Konu: ${topic}\nAnlatılacak kapsam (kullanıcı onayladı; bu noktaların hepsini anlat ama anlatım metnini kendi cümlelerinle yaz, maddeleri kelimesi kelimesine kopyalama. Maddelerde yazım ya da anlam hatası varsa onu taşıma, doğru ve anlamlı biçimde yaz; konunun kendi kelimelerini değiştirme):\n${brief}`
    : `Konu: ${topic}`;
}

function buildCreateMessages({ topic, brief, audience, duration, style, format, styleProfile, language, sceneCount, characters, wantedProps, story = null, template = null }) {
  // Şablon yalnız senarist yokken (tek aşamalı yol) yapıyı belirler; senarist varsa metin zaten şablona göre yazıldı
  const tpl = !story ? TPL.findTemplate(template) : null;
  return [
    { role: 'system', content: buildSystemPrompt({ audience, duration, style, format, styleProfile, language, sceneCount: story ? story.scenes.length : sceneCount, characters, wantedProps }) + (tpl ? TPL.templatePrompt(tpl, { duration }) : '') + (story ? storyBlock(story) : '') },
    { role: 'user', content: topicText(topic, brief) },
  ];
}

// --- Konu detaylandırma -------------------------------------------------------
// Kısa (1-2 satırlık) konuyu, videoda anlatılacak ana noktalara açar. Kullanıcı onaylar veya düzenler.
const EXPAND_PROMPT = (language) => [
  'Sen kısa eğitici videolar için konu planlayan bir asistansın. Kullanıcı 1-2 satırlık bir konu yazar; sen bunu 15-60 saniyelik bir videoda anlatılabilecek bir kapsama açarsın.',
  `- "summary": videonun ana fikri, tek ve akıcı bir ${langName(language)} cümle.`,
  langOf(language) === 'en' ? '- "summary" ve "points" alanlarını YALNIZCA İngilizce (English) yaz.' : null,
  '- "points": videoda sırayla anlatılacak 3-5 ana nokta. Her biri kısa, somut ve tek cümle olsun; aynı şeyi tekrar etme.',
  '- Konunun dışına çıkma, kullanıcının sorduğu şeye odaklan. Bilgiler doğru olsun; emin olmadığın ayrıntıyı yazma.',
  '- Gerçek kişi, marka veya telifli içerik kullanma.',
  'YALNIZCA şu şemada geçerli bir JSON döndür, başka hiçbir metin ekleme:\n{ "summary": "...", "points": ["...", "...", "..."] }',
].filter(Boolean).join('\n');

function validateBrief(o) {
  if (!o || typeof o !== 'object' || Array.isArray(o)) throw new Error('JSON bir nesne değil');
  const summary = typeof o.summary === 'string' ? o.summary.trim().replace(/\s+/g, ' ') : '';
  if (wordCount(summary) < 4) throw new Error('"summary" tam bir cümle olmalı');
  const points = Array.isArray(o.points) ? o.points.filter((x) => typeof x === 'string' && x.trim()).map((x) => x.trim().replace(/\s+/g, ' ').slice(0, 200)) : [];
  if (points.length < 3) throw new Error('"points" en az 3 madde içermeli');
  return { brief: { summary: summary.slice(0, 300), points: points.slice(0, 5) } };
}

function expandTopic({ topic, language = 'tr' }, opts) {
  return requestJson([{ role: 'system', content: EXPAND_PROMPT(language) }, { role: 'user', content: `Konu: ${topic}` }], validateBrief, opts);
}

// Panelde gösterilen ve senaryoya giden düz metin
function briefText(brief) {
  return [brief.summary, ...brief.points.map((p) => `- ${p}`)].join('\n');
}

// Düzeltmede değiştirilebilen tasarım alanları (LLM'e açıklama olarak verilir)
const DESIGN_DOC = {
  style: '"sade" veya "sinematik" (görsel stil)',
  quality: '"auto" (stile göre), "standard" (sade derinlik), "cinematic" (sinematik 2.5D), "premium" (en yüksek 2.5D derinlik ve ışık) veya "classic" (eski düz 2D çizim)',
  format: '"dikey" (9:16), "yatay" (16:9) veya "kare" (1:1)',
  secondLine: 'true/false — altyazının altında kısa açıklama satırı',
  uiDetails: 'true/false — köşede REC işareti, zaman damgası, ince ilerleme çubuğu (yalnızca sinematik)',
  characters: 'true/false — karakterleri göster/gizle',
  subtitleScale: '0.7-1.6 arası sayı — altyazı boyutu (1 = normal)',
  darkness: '0-1 arası sayı — arka planın koyuluğu',
  grain: '0-1 arası sayı — film greni (0 = kapalı)',
  vignette: '0-1 arası sayı — kenar karartma (0 = kapalı)',
  pixel: '0-1 arası sayı — piksel/halftone deseni (0 = kapalı)',
};

// Mevcut senaryoyu LLM'e gönderilecek şemaya çevirir
function toLlmScript(current) {
  return {
    title: current.title,
    plan: current.plan || legacyPlan(current),
    scenes: current.scenes.map((sc) => {
      const o = { seconds: sc.seconds, narration: sc.text };
      if (sc.note) o.note = sc.note;
      o.motion = sc.motion || 'static';
      o.character_pose = sc.pose || 'talk';
      if (sc.hand_pose) o.hand_pose = sc.hand_pose;
      if (sc.manken) o.manken = sc.manken;
      if (sc.sfx) o.sfx = sc.sfx;
      if (sc.location) o.location = sc.location;
      return o;
    }),
  };
}

function buildReviseMessages({ topic, brief, audience, duration, current, design, request, characters = null }) {
  const docs = DESIGN_KEYS.map((k) => `- ${k}: ${DESIGN_DOC[k]}`).join('\n');
  const kidRule = audience === 'Çocuk' ? '\nKitle "Çocuk" olduğu için style her zaman "sade" kalır; secondLine ve uiDetails false kalır.' : '';
  return [
    {
      role: 'system',
      content:
        buildSystemPrompt({ audience, duration, style: design.style, format: design.format, language: design.language, characters }) +
        `\n\nŞimdi mevcut bir videoyu kullanıcının isteğine göre güncelleyeceksin. Önce isteğin türüne karar ver ve "scope" alanına yaz:
- İstek yalnızca görünümle ilgiliyse (renkler, arka plan, mekânlar, karakterler, koyuluk, altyazı boyutu, stil, format, efektler, kamera hareketi, açıklama satırı, REC/arayüz detayları) scope = "tasarim". Bu durumda sahnelerin "narration", "note" ve "seconds" alanlarını AYNEN koru; yalnızca "plan", "design", "motion", "character_pose", "hand_pose", "manken" ve "location" alanlarını değiştir.
- İstek metinle, bilgiyle veya sahne süreleriyle ilgiliyse scope = "icerik".
- İkisi birden istenmişse scope = "ikisi".
Renk isteklerinde "plan.palette" değiştir (örn. "mavi yap" → mavi tonlar). Karakter isteklerinde "plan.characters", arka plan motifi isteklerinde "plan.background" değiştir.
"plan" ve "design" içinde yalnızca istekte geçen alanları değiştir; istenmeyen tüm alanları mevcut değerleriyle AYNEN bırak (örn. format değişirken uiDetails değişmez).
"daha koyu", "daha büyük" gibi göreli isteklerde ilgili sayıyı mevcut değerden belirgin şekilde (en az 0.2) değiştir. Bir sahneyi uzatırsan diğerlerini kısaltarak toplamı ${duration} saniyede tut.
"design" alanları:
${docs}${kidRule}
YALNIZCA şu şemada geçerli bir JSON döndür:
{ "scope": "tasarim|icerik|ikisi", "title": "...", "plan": { ... }, "scenes": [ ${sceneSchema(audience, characters)} ], "design": { ... } }`,
    },
    {
      role: 'user',
      content: `${topicText(topic, brief)}\nMevcut video JSON:\n${JSON.stringify({ ...toLlmScript(current), design })}\n\nDeğişiklik isteği: ${request}`,
    },
  ];
}

// --- Doğrulama ---------------------------------------------------------------

function extractJson(raw) {
  if (typeof raw !== 'string') throw new Error('Boş yanıt');
  // Bazı modeller yanıttan önce <think>…</think> içinde düşünce metni yazar; onu atla.
  let s = raw.replace(/<think>[\s\S]*?<\/think>/gi, '').replace(/^[\s\S]*<\/think>/i, '');
  s = s.trim().replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '');
  const start = s.indexOf('{');
  const end = s.lastIndexOf('}');
  if (start === -1 || end <= start) throw new Error('Yanıtta JSON bulunamadı');
  const body = s.slice(start, end + 1);
  try {
    return JSON.parse(body);
  } catch (e) {
    // Modellerin sık yaptığı küçük biçim hataları: sondaki virgül ("a": 1,}) ve // yorum satırları. Onarılamazsa ilk hata kalır.
    try { return JSON.parse(repairJson(body)); } catch { throw e; }
  }
}

// Dizgelerin dışındaki küçük biçim hatalarını onarır (dizge içeriğine dokunmaz):
// sondaki virgül, // yorumları ve unutulmuş kapanış parantezleri. Sık görülen örnek: sahnenin "location"
// nesnesi kapanıp sahne kapanmadan sonraki sahneye geçilmesi: ... "time_of_day": "öğle" }, { "seconds": ...
function repairJson(text) {
  let out = '';
  let inStr = false;
  const stack = [];
  const next = (i) => { let j = i; while (/\s/.test(text[j] || '')) j++; return text[j]; };
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inStr) {
      out += c;
      if (c === '\\') { out += text[++i] ?? ''; continue; }
      if (c === '"') inStr = false;
      continue;
    }
    if (c === '"') { inStr = true; out += c; continue; }
    if (c === '/' && text[i + 1] === '/') { while (i < text.length && text[i] !== '\n') i++; continue; }
    if (c === '{' || c === '[') { stack.push(c); out += c; continue; }
    if (c === '}') {
      if (stack.at(-1) === '[') { out += ']'; stack.pop(); }
      stack.pop(); out += c;
      if (!stack.length) break; // kök nesne kapandı: sonrasındaki fazladan "] }" atılır
      continue;
    }
    if (c === ']') {
      while (stack.at(-1) === '{' && stack.length > 1) { out += '}'; stack.pop(); }
      if (stack.at(-1) === '[') { stack.pop(); out += c; }
      continue; // açık dizi yokken gelen "]" fazladır
    }
    if (c === ',') {
      const n = next(i + 1);
      if (n === '}' || n === ']') continue; // sondaki virgül
      // Nesnenin içinde virgülden sonra anahtar yerine yeni bir nesne: önceki nesne kapanmamış
      if (n === '{' && stack.at(-1) === '{') { out += '}'; stack.pop(); }
    }
    out += c;
  }
  while (stack.length) out += stack.pop() === '{' ? '}' : ']';
  return out;
}

// Sahne sürelerini [alt sınır, MAX_SCENE] aralığında tutup toplamı hedefe eşitler.
// mins: her sahnenin metnine yetecek en kısa süre.
function fitDurations(secs, target, mins = secs.map(() => MIN_SCENE)) {
  const lo = mins.map((m) => Math.max(MIN_SCENE, m));
  const out = secs.map((s, i) => Math.min(MAX_SCENE, Math.max(lo[i], Math.round(s))));
  let sum = out.reduce((a, b) => a + b, 0);
  while (sum > target) {
    let idx = -1;
    for (let i = 0; i < out.length; i++) if (out[i] > lo[i] && (idx === -1 || out[i] - lo[i] > out[idx] - lo[idx])) idx = i;
    if (idx === -1) break;
    out[idx]--; sum--;
  }
  while (sum < target) {
    let idx = -1;
    for (let i = 0; i < out.length; i++) if (out[i] < MAX_SCENE && (idx === -1 || out[i] < out[idx])) idx = i;
    if (idx === -1) break;
    out[idx]++; sum++;
  }
  return sum === target ? out : null;
}

const SENTENCE_END = /[.!?…]["”'»)]*$/;

// Tam cümle kontrolü: en az birkaç kelime ve noktalama ile biten
function isFullSentence(text) {
  return wordCount(text) >= MIN_SENTENCE_WORDS && SENTENCE_END.test(String(text).trim());
}

// Tasarım planı. strict: eksikse hata (yeni senaryo); değilse eksik alanlar fallback'ten alınır (düzeltme).
function validatePlan(plan, { strict = true, fallback = null } = {}) {
  const fb = fallback || {};
  if (!plan || typeof plan !== 'object' || Array.isArray(plan)) {
    if (strict) throw new Error('"plan" eksik');
    return fb;
  }
  const mood = typeof plan.mood === 'string' && plan.mood.trim() ? plan.mood.trim().slice(0, 40) : fb.mood;
  let palette = Array.isArray(plan.palette) ? [...new Set(plan.palette.map(normHex).filter(Boolean))].slice(0, 5) : [];
  if (palette.length < 3) {
    if (strict) throw new Error('"plan.palette" 3-5 geçerli #rrggbb renk içermeli');
    palette = fb.palette;
  }
  let characters = Array.isArray(plan.characters) ? [...new Set(plan.characters.map(matchCharacter).filter(Boolean))].slice(0, 4) : [];
  if (!characters.length) {
    if (strict) throw new Error(`"plan.characters" listeden en az bir karakter içermeli (${Object.keys(CHARACTERS).join(', ')})`);
    characters = fb.characters;
  }
  let background = matchBackground(plan.background);
  if (!background) {
    if (strict) throw new Error(`"plan.background" şunlardan biri olmalı: ${Object.keys(BACKGROUNDS).join(', ')}`);
    background = fb.background;
  }
  return { mood: mood || 'merak uyandıran', palette, characters, background };
}

// Eski (plansız) senaryolar için yaklaşık plan: sahne renklerinden
function legacyPlan(script) {
  const cols = [...new Set((script.scenes || []).flatMap((s) => [s.background, s.color]).map(normHex).filter(Boolean))].slice(0, 5);
  return {
    mood: 'merak uyandıran',
    palette: cols.length >= 3 ? cols : MOOD_PALETTES[moodKey('merak')],
    characters: ['ogretmen'],
    background: 'gokyuzu',
  };
}

// requireLocation: LLM çıktısında "location" zorunludur; storyboard'da (eski videolar) varsa ve geçerliyse taşınır.
function validateScene(sc, i, audience, { requireLocation = false } = {}) {
  const where = `${i + 1}. sahne`;
  if (!sc || typeof sc !== 'object') throw new Error(`${where} geçersiz`);
  // Eksik/geçersiz süre senaryoyu düşürmez: süreler zaten metne göre fitScenesToDuration'da yeniden dağıtılır.
  const n = Number(sc.seconds);
  const seconds = Number.isFinite(n) && n > 0 ? n : 5;
  const raw = typeof sc.narration === 'string' && sc.narration.trim() ? sc.narration : sc.text;
  if (typeof raw !== 'string' || !raw.trim()) throw new Error(`${where}: "narration" eksik`);
  const text = raw.trim().replace(/\s+/g, ' ');
  // Senaristin metni bilerek kısa vurgu cümleleri içerebilir ("Uzayda ses yoktur."): en az kelime kuralı ona uygulanmaz
  if (!sc._story && !isFullSentence(text)) throw new Error(`${where}: "narration" tam bir cümle değil ("${text.slice(0, 60)}"); en az ${MIN_SENTENCE_WORDS} kelimelik, noktalama ile biten bir cümle yaz`);
  const out = {
    seconds,
    text,
    motion: MOTIONS.includes(sc.motion) ? sc.motion : MOTIONS[i % 3],
    pose: POSES.includes(sc.character_pose) ? sc.character_pose : POSES.includes(sc.pose) ? sc.pose : 'talk',
  };
  // El/kol hareketi (2.5D rig): yalnızca bilinen değerler; yoksa çizimde pozdan türetilir
  if (RIG.HAND_POSE_IDS.includes(sc.hand_pose)) out.hand_pose = sc.hand_pose;
  // Anlatım şablonu alanları (bölüm, dosya, grafik, tarih/yer altyazısı): yalnız geçerli olanlar
  Object.assign(out, TPL.cleanSceneTemplate(sc));
  // Diyalog: konuşan (anlatıcı ya da karakter kimliği); kimlik senarist aşamasında doğrulanır
  if (typeof sc.speaker === 'string' && /^[\w-]{1,40}$/.test(sc.speaker)) out.speaker = sc.speaker;
  const emotion = normEmotion(sc.emotion);
  if (emotion) out.emotion = emotion;
  // Seçilen mankenler: yalnızca biçim temizlenir; kimlik ve pozlar sunucuda seçilen karakterlere göre denetlenir
  const manken = cleanSceneManken(sc.manken);
  if (manken.length) out.manken = manken;
  // Ses efekti: yalnızca assets/sfx dosyası ya da üretilebilen bir efekt adı kabul edilir; uydurma etiket atılır.
  if (typeof sc.sfx === 'string' && sc.sfx.trim()) {
    const tag = sc.sfx.trim().toLowerCase().replace(/\.(mp3|wav|ogg|m4a)$/, '');
    if (availableSfxTags().includes(tag)) out.sfx = tag;
  }
  if (wantsNotes(audience) && typeof sc.note === 'string' && sc.note.trim()) out.note = sc.note.trim().split(/\s+/).slice(0, MAX_NOTE_WORDS).join(' ');
  if (requireLocation) out.location = LOC.normalizeLocation(sc.location, where, { strict: true });
  else if (sc.location) {
    try { out.location = LOC.normalizeLocation(sc.location, where); } catch { /* geçersiz mekân atlanır: sahne temel arka planda kalır */ }
  }
  return out;
}

// Mekânlı sahne listesi: aynı mekânın adı/ışığı tek, 3-5 farklı mekân, ardışık tekrar yok
// min: süreye göre en az mekân sayısı (LOC.minLocationsFor: 15→2, 30→3, 45→4, 60→5); verilmezse genel alt sınır
const withLocationRules = (scenes, min) => LOC.validateLocationPlan(LOC.canonicalize(scenes), min ? { min } : undefined);
const minLocations = (duration, scenes) => LOC.minLocationsFor(duration, scenes ? scenes.length : Infinity);

// Süreleri metne göre ayarlar: her sahne en az kelime/3 saniye sürer, toplam seçilen süreye eşittir.
function fitScenesToDuration(scenes, duration) {
  let mins = scenes.map((s) => Math.ceil(wordCount(s.text) / WORDS_PER_SEC.max));
  const tooLong = mins.findIndex((m) => m > MAX_SCENE);
  if (tooLong !== -1) throw new Error(`${tooLong + 1}. sahnenin metni tek sahneye sığmıyor (${wordCount(scenes[tooLong].text)} kelime; bir sahneye en fazla ${MAX_SCENE * WORDS_PER_SEC.max} kelime sığar). Metni kısalt veya iki sahneye böl`);
  const total = (m) => m.reduce((a, b) => a + Math.max(MIN_SCENE, b), 0);
  const words = scenes.reduce((a, s) => a + wordCount(s.text), 0);
  // Toplam metin süreye sığıyorsa sahne başına yukarı yuvarlama yüzünden reddetme (ör. 43 kelime / 15 sn):
  // alt sınırlar en yakın tam sayıya yuvarlanır; gerçek zamanlama zaten sesin uzunluğuna göre yapılır.
  if (total(mins) > duration && words <= duration * WORDS_PER_SEC.max) mins = scenes.map((s) => Math.round(wordCount(s.text) / WORDS_PER_SEC.max));
  if (total(mins) > duration) {
    throw new Error(`Metin süreye sığmıyor: toplam ${words} kelime var, ${duration} saniyeye en fazla ${duration * WORDS_PER_SEC.max} kelime sığar. Cümleleri kısalt`);
  }
  const fitted = fitDurations(scenes.map((s) => s.seconds), duration, mins);
  if (!fitted) throw new Error(`${scenes.length} sahne ile toplam ${duration} saniye, sahne başına ${MIN_SCENE}-${MAX_SCENE} sn kuralıyla sağlanamıyor`);
  scenes.forEach((s, i) => (s.seconds = fitted[i]));
  return scenes;
}

// Geçerliyse temizlenmiş senaryoyu döndürür, değilse hata fırlatır.
// sceneCount: stil profilinin hedefi; yalnızca istemde istenir, senaryo bu yüzden reddedilmez (model tam sayıyı
// çoğu zaman tutturamaz; sahne başına 3-10 sn kuralı yine geçerlidir).
// Metin süreye sığmazsa hata e.textPlan taşır: senaryonun geri kalanı geçerlidir, createScript metni kısaltır.
function validateScript(data, duration, audience = DEFAULT_AUDIENCE, { sceneCount = null } = {}) {
  void sceneCount;
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('JSON bir nesne değil');
  if (typeof data.title !== 'string' || !data.title.trim()) throw new Error('"title" eksik');
  const plan = validatePlan(data.plan);
  if (!Array.isArray(data.scenes) || data.scenes.length === 0) throw new Error('"scenes" listesi eksik');
  const title = data.title.trim().slice(0, 120);
  const valid = data.scenes.map((sc, i) => validateScene(sc, i, audience, { requireLocation: true }));
  let fitted;
  try {
    fitted = fitScenesToDuration(valid.map((s) => ({ ...s })), duration);
  } catch (e) {
    if (/sığmıyor/.test(e.message)) e.textPlan = { title, plan, scenes: valid, duration };
    throw e;
  }
  try {
    return { title, plan, scenes: withLocationRules(fitted, minLocations(duration, fitted)) };
  } catch (e) {
    // only the order / count of places is wrong: the rest of the script is valid and can be kept (repairLocations)
    e.locationPlan = { title, plan, scenes: fitted, duration };
    throw e;
  }
}

// The script is valid except for its locations (same place in two consecutive scenes, or not 3-5 places):
// the LLM gets the scenes (text unchanged) and returns only a new location for each scene. Narration, timing
// and design are not touched, so a correct script is not thrown away for this one rule.
const REPAIR_ATTEMPTS = 3;
async function repairLocations(draft, reason, { chat = nvidiaChat, log = console } = {}) {
  const list = draft.scenes.map((s, i) => `${i + 1}. "${s.text}" → ${JSON.stringify(s.location)}`).join('\n');
  const n = draft.scenes.length;
  const min = draft.duration ? minLocations(draft.duration, draft.scenes) : LOC.MIN_LOCATIONS;
  const messages = [
    { role: 'system', content: ['Eğitici bir videonun sahne mekânlarını düzelten bir asistansın. Yalnızca JSON döndür.', ...locationRules(min)].join('\n') },
    { role: 'user', content: [
      `Sahneler ve şu anki mekânları:\n${list}`,
      '',
      `Sorun: ${reason}.`,
      `Anlatıma dokunmadan mekânları kurallara göre yeniden dağıt: TAM OLARAK ${n} öğe (her sahneye bir mekân, sırayla), en az ${min} en fazla ${LOC.MAX_LOCATIONS} farklı "id", art arda iki öğe asla aynı "id" değil. Gerekirse konuya uyan yeni bir mekân ekle.`,
      `Yalnızca şunu döndür: { "locations": [ ${Array.from({ length: n }, (_, i) => `<${i + 1}. sahnenin mekânı>`).join(', ')} ] }; her mekân { "id", "name", "props", "lighting", "time_of_day" }.`,
    ].join('\n') },
  ];
  const r = await requestJson(messages, (o) => {
    if (!o || !Array.isArray(o.locations) || o.locations.length !== draft.scenes.length) throw new Error(`"locations" listesi ${draft.scenes.length} öğe olmalı`);
    const scenes = draft.scenes.map((s, i) => ({ ...s, location: LOC.normalizeLocation({ description: s.location.description, ...o.locations[i] }, `${i + 1}. sahne`, { strict: true }) }));
    return { script: { ...draft, scenes: withLocationRules(scenes, min) } };
  }, { chat, log, maxAttempts: REPAIR_ATTEMPTS });
  log.warn?.('[senaryo] mekânlar ayrıca düzeltildi');
  return r;
}

// --- API çağrısı -------------------------------------------------------------

async function nvidiaChat(messages, { model: modelOpt, maxTokens = 3072, temperature = 0.6, timeoutMs = 90_000 } = {}) {
  const key = process.env.NVIDIA_API_KEY;
  if (!key) throw Object.assign(new Error('NVIDIA_API_KEY .env dosyasında tanımlı değil.'), { userMessage: 'API anahtarı girilmemiş. Ayarlar > Yapay zekâ modeli bölümünden anahtarı girin.' });
  const base = (process.env.NVIDIA_BASE_URL || 'https://integrate.api.nvidia.com/v1').replace(/\/$/, '');
  const model = modelOpt || process.env.NVIDIA_MODEL || 'nvidia/nemotron-3.5-lightning-30b-a3b';
  const res = await fetch(`${base}/chat/completions`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({
      model, messages, temperature, top_p: 0.9, max_tokens: maxTokens, stream: false,
      // "Düşünme" modunu kapatır: daha hızlı ve doğrudan JSON yanıt (.env'de NVIDIA_THINKING=true ile açılır)
      ...(process.env.NVIDIA_THINKING === 'true' ? {} : { chat_template_kwargs: { enable_thinking: false } }),
    }),
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!res.ok) {
    const body = await res.text().catch(() => '');
    const err = new Error(`NVIDIA API hatası ${res.status}: ${body.slice(0, 300)}`);
    err.userMessage =
      res.status === 401 || res.status === 403
        ? 'API anahtarı geçersiz görünüyor. Ayarlar > Yapay zekâ modeli bölümünden anahtarı kontrol edin.'
        : res.status === 404
          ? 'Seçili model bulunamadı. Ayarlar > Yapay zekâ modeli bölümünden model adını kontrol edin.'
          : res.status === 429
            ? 'Senaryo servisi şu an yoğun (istek sınırı). Lütfen bir dakika sonra tekrar deneyin.'
            : 'Senaryo servisine ulaşılamadı. Lütfen biraz sonra tekrar deneyin.';
    throw err;
  }
  const text = await res.text();
  let json;
  try {
    json = JSON.parse(text);
  } catch {
    // ör. API adresi yerine bir web sayfası (build.nvidia.com) girilmiş: HTML döner
    throw Object.assign(new Error(`NVIDIA API JSON yerine başka bir yanıt döndürdü (${base}): ${text.slice(0, 80)}`), {
      userMessage: 'Senaryo servisi beklenmeyen bir yanıt verdi (JSON yerine web sayfası). Ayarlar > Yapay zekâ modeli > Gelişmiş bölümündeki API adresini kontrol edin; boş bırakırsanız varsayılan adres kullanılır.',
    });
  }
  return json?.choices?.[0]?.message?.content ?? '';
}

// Planlayıcı (teknik plan, efekt, mekân, kısaltma...): önce hızlı NVIDIA modeli. NVIDIA yanıt vermezse ya da
// sunucu hatası verirse aynı istek Claude Code'a (abonelik, ek ücret yok) gider; NVIDIA 10 dk boyunca atlanır ki
// her istek 90 sn beklemesin. PLANNER_CLAUDE_CODE=off yedeği kapatır.
const PLANNER_COOLDOWN_MS = 10 * 60_000;
let nvidiaDownUntil = 0;
const isServiceDown = (e) => !!e && (e.name === 'TimeoutError' || e.name === 'AbortError' || /fetch failed|ECONNRESET|ETIMEDOUT|socket hang up|NVIDIA API hatası (5\d\d|429)/i.test(String(e.message)));
async function plannerChat(messages, opts = {}, { nvidia = nvidiaChat, claudeCode = claudeCodeChat, available = claudeCodeAvailable, now = Date.now, log = console } = {}) {
  const fallback = process.env.PLANNER_CLAUDE_CODE !== 'off' && available();
  const viaClaude = () => claudeCode(messages, { model: process.env.PLANNER_CLAUDE_CODE_MODEL || 'sonnet', effort: 'medium', timeoutMs: 240_000 });
  const spare = () => nvidia(messages, { ...opts, model: FAST_WRITER });
  if (now() < nvidiaDownUntil) { if (fallback) return viaClaude(); if (!opts.model) return spare(); }
  try {
    return await nvidia(messages, opts);
  } catch (e) {
    if (!isServiceDown(e)) throw e;
    if (!fallback) {
      // Claude yoksa: ücretsiz modeller tek tek susabiliyor, aynı istek öteki ücretsiz modele gider
      if (opts.model) throw e;
      nvidiaDownUntil = now() + PLANNER_COOLDOWN_MS;
      log.warn?.(`[senaryo] planlama modeli yanıt vermedi (${e.name === 'Error' ? e.message.slice(0, 60) : e.name}); 10 dk ${FAST_WRITER} kullanılacak`);
      return spare().catch(() => { throw e; });
    }
    nvidiaDownUntil = now() + PLANNER_COOLDOWN_MS;
    log.warn?.(`[senaryo] NVIDIA yanıt vermedi (${e.name === 'Error' ? e.message.slice(0, 60) : e.name}); planlama 10 dk Claude Code ile yapılacak`);
    return viaClaude();
  }
}
const resetPlannerCooldown = () => { nvidiaDownUntil = 0; };

// LLM'den yanıt ister; doğrulanamazsa hatayı söyleyerek bir kez daha ister.
// maxAttempts: first request + retries (creation: 2; revision: 3 = at most 2 re-asks)
const ATTEMPT_WORDS = { 2: 'iki', 3: 'üç' };
// stopOnLocations: a reply whose only problem is its locations (e.locationPlan) ends the loop at once, so the
// caller can ask for the locations alone (createScript: 1 script request + at most 3 location requests).
async function requestJson(messages, validate, { chat = plannerChat, log = console, maxAttempts = 2, stopOnLocations = false } = {}) {
  let lastError;
  let msgs = messages;
  let used = 0;
  let netRetried = false;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    let raw;
    try {
      raw = await chat(msgs);
    } catch (e) {
      // Zaman aşımı / bağlantı kopması: aynı istek bir kez daha denenir (deneme hakkından sayılmaz)
      const net = e && (e.name === 'TimeoutError' || e.name === 'AbortError' || /fetch failed|ECONNRESET|ETIMEDOUT|socket hang up/i.test(String(e.message)));
      if (!net) throw e;
      if (!netRetried) { netRetried = true; log.warn?.(`[senaryo] yapay zekâ isteği yanıt vermedi (${e.name || e.message}); bir kez daha deneniyor`); attempt--; continue; }
      throw Object.assign(new Error(`yapay zekâ isteği yanıt vermedi: ${e.message}`), { cause: e, userMessage: 'Senaryo servisi zamanında yanıt vermedi. Lütfen biraz sonra tekrar deneyin.' });
    }
    used = attempt;
    try {
      return { ...validate(extractJson(raw)), attempts: attempt };
    } catch (e) {
      lastError = e;
      log.warn?.(`[senaryo] ${attempt}. deneme geçersiz: ${e.message}`);
      if (stopOnLocations && (e.locationPlan || e.textPlan)) break;
      msgs = [
        ...messages,
        { role: 'assistant', content: String(raw).slice(0, 6000) },
        { role: 'user', content: `Bu yanıt geçersiz: ${e.message}. Lütfen YALNIZCA şemaya uyan geçerli JSON döndür.` },
      ];
    }
  }
  const err = new Error(`Geçersiz JSON (${maxAttempts} deneme): ${lastError?.message}`);
  err.lastError = lastError;
  err.attempts = used;
  err.userMessage = `Senaryo oluşturulamadı: yapay zekâ ${ATTEMPT_WORDS[maxAttempts] || maxAttempts} denemede de geçerli bir yanıt vermedi. Lütfen konuyu biraz farklı yazıp tekrar deneyin.`;
  throw err;
}

// Düzeltme yanıtını uygular. Tasarım isteğinde anlatım metni, açıklamalar ve süreler korunur.
function applyRevision(resp, { current, design, audience, duration }) {
  if (!resp || typeof resp !== 'object' || Array.isArray(resp)) throw new Error('JSON bir nesne değil');
  const respDesign = resp.design && typeof resp.design === 'object' ? { ...resp.design } : {};
  // Ses ayarlarını yalnızca açık ses komutları değiştirir (sunucu tarafında), yapay zekâ değil.
  // Dil de değişmez: videonun dili oluşturulurken seçilir.
  for (const k of ['narration', 'sfx', 'voice', 'language', 'engine']) delete respDesign[k];
  // Stil değişiyorsa koyuluk ve efektler yeni stilin varsayılanlarından başlar (açıkça istenmedikçe).
  const base = { ...design };
  if (respDesign.style && respDesign.style !== design.style) {
    for (const k of ['darkness', 'grain', 'vignette', 'pixel', 'characters']) delete base[k];
  }
  const newDesign = normalizeDesign({ ...base, ...respDesign }, audience);
  const curPlan = current.plan || legacyPlan(current);
  // Plan alanları ayrı ayrı: geçerli gelen alan değişir, gelmeyen veya bozuk olan korunur.
  const plan = validatePlan(resp.plan, { strict: false, fallback: curPlan });

  const scope = ['tasarim', 'icerik', 'ikisi'].includes(resp.scope) ? resp.scope : Array.isArray(resp.scenes) ? 'ikisi' : 'tasarim';
  let script;
  if (scope === 'tasarim') {
    const rs = Array.isArray(resp.scenes) ? resp.scenes : [];
    script = {
      title: current.title,
      plan,
      scenes: current.scenes.map((sc, i) => {
        const r = rs[i] && typeof rs[i] === 'object' ? rs[i] : {};
        const out = { ...sc }; // text, note, seconds aynen kalır
        if (MOTIONS.includes(r.motion)) out.motion = r.motion;
        if (POSES.includes(r.character_pose)) out.pose = r.character_pose;
        if (RIG.HAND_POSE_IDS.includes(r.hand_pose)) out.hand_pose = r.hand_pose;
        if (cleanSceneManken(r.manken).length) out.manken = cleanSceneManken(r.manken);
        if (r.location) {
          try { out.location = LOC.normalizeLocation(r.location, `${i + 1}. sahne`); } catch { /* geçersiz: mevcut mekân kalır */ }
        }
        return out;
      }),
    };
    // Mekân isteği kuralları bozuyorsa (ardışık aynı mekân, 3-5 dışı) mekânlar eski hâlinde kalır
    if (script.scenes.some((s, i) => s.location !== current.scenes[i].location)) {
      try { script.scenes = withLocationRules(script.scenes); } catch { script.scenes = script.scenes.map((s, i) => ({ ...s, location: current.scenes[i].location })); }
    }
  } else {
    if (!Array.isArray(resp.scenes) || !resp.scenes.length) throw new Error('"scenes" listesi eksik');
    const title = typeof resp.title === 'string' && resp.title.trim() ? resp.title.trim().slice(0, 120) : current.title;
    script = { title, plan, scenes: withLocationRules(fitScenesToDuration(resp.scenes.map((sc, i) => validateScene(sc, i, audience, { requireLocation: true })), duration)) };
  }
  // Şablon uyarlaması revizyonda değişmez (model onu görmez ve yazmaz)
  if (current.adaptation) script.adaptation = current.adaptation;
  return { script, design: newDesign, scope };
}

// "Yeniden çiz" with a note: the LLM rewrites one place of this video from the user's note (the id stays).
// Returns { description, props, lighting, time_of_day, motif }; validated like a scene location.
async function reviseLocation({ location, motif, note, topic, texts = [] }, opts = {}) {
  const messages = [
    { role: 'system', content: [
      'Eğitici bir videonun tek bir mekânını kullanıcının notuna göre yeniden tanımlayan bir asistansın. Yalnızca JSON döndür.',
      `- "background": çizimin temeli, yalnızca şu listeden: ${backgroundList()}.`,
      '- "description": mekânın tek cümlelik tarifi (8-30 kelime); videonun konusunu ve sahnelerin anlatımını yansıtsın. Yüz, insan ya da karakter yok.',
      `- "props": 0-${LOC.MAX_PROPS} nesne, YALNIZCA şu listeden: ${propList()}. Konu dışı nesne ekleme.`,
      `- "lighting": ${Object.values(LOC.LIGHTINGS).map((l) => l.label).join(', ')}. "time_of_day": ${Object.values(LOC.TIMES).map((l) => l.label).join(', ')}.`,
      'Notta istenmeyen alanları olduğu gibi bırak.',
    ].join('\n') },
    { role: 'user', content: [
      `Videonun konusu: ${topic || '-'}`,
      texts.length ? `Bu mekândaki sahnelerin anlatımı: ${texts.map((t) => `"${t}"`).join(' ')}` : null,
      `Mekânın şu anki tanımı: ${JSON.stringify({ background: motif, ...location })}`,
      `Kullanıcının notu: ${note}`,
      'Döndür: { "background": "...", "description": "...", "props": ["..."], "lighting": "...", "time_of_day": "..." }',
    ].filter(Boolean).join('\n') },
  ];
  const r = await requestJson(messages, (o) => {
    if (!o || typeof o !== 'object') throw new Error('JSON bir nesne değil');
    const loc = LOC.normalizeLocation({ ...location, ...o, id: location.id, name: location.name }, 'mekân', { strict: true });
    return { location: { description: loc.description, props: loc.props, lighting: loc.lighting, time_of_day: loc.time_of_day, motif: BACKGROUNDS[o.background] ? o.background : motif } };
  }, { ...opts, maxAttempts: 2 });
  return r.location;
}

// Süreye sığmayan metni sığdırır; sahnelerin mekânı, hareketi ve sırası korunur. Sırayla:
//   1) yapay zekâ: "şu sahneleri kısalt, hedef X kelime" (shortenNarration, en fazla 2 deneme)
//   2) kod: uzun sahnelerin son cümleleri çıkarılır (her sahnede en az bir tam cümle kalır)
//   3) kod: hâlâ uzun sahneler kelime sınırında kesilip noktayla bitirilir (son çare)
// Hedef: Türkçe süre × 2,5 × 0,9 kelime (İngilizce süre × 2,5); her sahne en fazla 3 kelime/sn × 10 sn.
const sentencesOf = (t) => String(t).match(/[^.!?…]+[.!?…]+["'”»)]*|\S[^.!?…]*$/g)?.map((x) => x.trim()).filter(Boolean) || [String(t)];
function trimToWords(scenes, total) {
  const out = scenes.map((s) => ({ ...s, parts: sentencesOf(s.text) }));
  const count = () => out.reduce((a, s) => a + wordCount(s.parts.join(' ')), 0);
  const perScene = MAX_SCENE * WORDS_PER_SEC.max;
  // 1) son cümleleri çıkar: en uzun (birden çok cümleli) sahneden başla
  for (;;) {
    const over = count() > total || out.some((s) => wordCount(s.parts.join(' ')) > perScene);
    if (!over) break;
    const cand = out.filter((s) => s.parts.length > 1).sort((a, b) => wordCount(b.parts.join(' ')) - wordCount(a.parts.join(' ')))[0];
    if (!cand) break;
    cand.parts.pop();
  }
  // 2) hâlâ uzunsa: en uzun sahneyi kelime sınırında kısalt (en az MIN_SENTENCE_WORDS kelime)
  let guard = 500;
  while ((count() > total || out.some((s) => wordCount(s.parts.join(' ')) > perScene)) && guard-- > 0) {
    const s = [...out].sort((a, b) => wordCount(b.parts.join(' ')) - wordCount(a.parts.join(' ')))[0];
    const w = s.parts.join(' ').split(/\s+/);
    if (w.length <= MIN_SENTENCE_WORDS) break;
    s.parts = [`${w.slice(0, w.length - 1).join(' ').replace(/[,;:–-]+$/, '')}.`];
  }
  return out.map(({ parts, ...s }) => ({ ...s, text: parts.join(' ') }));
}
async function fitTextToDuration(scenes, duration, opts = {}) {
  const total = targetWords(duration, opts.language) || Math.round(duration * TR_WPS);
  try {
    const r = await shortenNarration({ scenes }, { duration, targetWords: total, language: opts.language || 'tr' }, { chat: opts.chat, log: opts.log || console });
    opts.log?.warn?.('[senaryo] metin süreye sığmadığı için yapay zekâya kısaltıldı');
    return r.script.scenes;
  } catch (err) {
    opts.log?.warn?.(`[senaryo] yapay zekâ metni kısaltamadı (${err.message}); fazla cümleler kodla çıkarılıyor`);
  }
  const trimmed = trimToWords(scenes, total);
  return fitScenesToDuration(trimmed.map((s) => ({ ...s })), duration);
}

// --- Cümle yapısı düzeltmesi -------------------------------------------------------------------------
// Senaryo geçerli olduktan sonra her cümle src/sentenceCheck.js ile (sezgisel) denetlenir. Başarısız cümlesi
// olan sahneler için yapay zekâdan yalnızca o sahnelerin metni yeniden istenir (en fazla SENTENCE_FIX_ROUNDS tur).
// Yeni metin süre kuralını (fitScenesToDuration) bozuyorsa o tur kabul edilmez. Hâlâ başarısız cümle varsa senaryo
// reddedilmez; sonuç "sentenceCheck.warning" olarak döner (sunucu bunu videonun uyarılarına ekler).
const SENTENCE_FIX_ROUNDS = 2;

function sentenceFixMessages({ topic, language, scenes, failed, check }) {
  const lang = langOf(language);
  const list = failed.map((i) => {
    const bad = check.results[i].sentences.filter((c) => !c.ok).map((c) => `"${c.text}" (${c.problems.join(', ')})`).join('; ');
    return `- sahne ${i + 1} (yaklaşık ${wordCount(scenes[i].text)} kelime, ${scenes[i].seconds} sn): "${scenes[i].text}" → sorunlu: ${bad}`;
  });
  return [
    {
      role: 'system',
      content: [
        `Sen eğitici video senaryolarının seslendirme metnini düzelten bir editörsün. Metinler ${langName(language)}.`,
        ...sentenceRules(language),
        '- Anlamı ve bilgiyi koru, yeni bilgi ekleme. Her sahnenin kelime sayısı yaklaşık aynı kalsın (en fazla 3 kelime fazla); süre değişmez.',
        lang === 'en' ? '- Write ONLY in English.' : '- YALNIZCA Türkçe yaz; İngilizce kelime kullanma.',
        'Yanıtın yalnızca şu JSON olsun: {"fixes": [{"scene": <sahne numarası>, "narration": "düzeltilmiş metin"}]}',
      ].join('\n'),
    },
    { role: 'user', content: `Konu: ${topic}\nTüm metin (bağlam):\n${scenes.map((s, i) => `${i + 1}. ${s.text}`).join('\n')}\n\nDüzeltilecek sahneler:\n${list.join('\n')}` },
  ];
}

// --- Senarist (1. aşama) -------------------------------------------------------
// Güçlü bir model yalnızca anlatımı yazar: hikâye yapısı, somut ayrıntı, akıcı ve değişken cümleler.
// Teknik alanlar (plan, mekân, poz, efekt) 2. aşamada hızlı modele bırakılır; böylece model dikkatini yazıya verir.
// Model zinciri: ilki en iyisi; yanıt vermezse (zaman aşımı / sunucu hatası) sıradakine geçilir. Düşen model
// 10 dakika atlanır (her videoda aynı zaman aşımı beklenmesin). SCRIPT_WRITER_MODEL virgülle ayrılmış liste olabilir.
// Ücretsiz modeller uygulamanın kendi istemiyle yarıştırıldı (1.1.2027; 3 Türkçe + 1 İngilizce konu, kör puanlama, 10 üzerinden dil/hikâye/doğruluk):
//   Inkling 2 Small 8,0/8,4/8,1 (33-104 sn) · Nemotron Ultra 5,6/5,8/4,3 (2-10 sn) · Qwen4 35B 5,6/5,4/3,8 · Nemotron Super 5,3/6,0/6,3 (4 konunun 2'si)
//   Kimi K3.1 Pro, GLM 5.3 Flash, MiniMax M3.1 ve Step 5 ücretsiz uçta kısa bir soruya bile 100 sn'de yanıt vermedi.
const FREE_WRITER = 'thinkingmachines/inkling-2-small';
const FAST_WRITER = 'nvidia/nemotron-3-ultra-550b-a55b';
const WRITER_MODEL_DEFAULT = `${FREE_WRITER},${FAST_WRITER},nvidia/nemotron-3.5-super-vl-120b-a12b`;
const CLAUDE_WRITER_MODEL = 'claude-opus-5-5';
// Claude kimlik bilgisi: .env'de ANTHROPIC_API_KEY / ANTHROPIC_AUTH_TOKEN ya da `ant auth login` profili (yalnızca
// varlığına bakılır, içeriği okunmaz). SCRIPT_WRITER_CLAUDE=off Claude'u zincirden çıkarır.
function claudeAvailable() {
  if (process.env.SCRIPT_WRITER_CLAUDE === 'off') return false;
  if (process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN) return true;
  const home = process.env.HOME || process.env.USERPROFILE || '';
  try { return !!home && require('fs').existsSync(require('path').join(home, '.config', 'anthropic', 'credentials')); } catch { return false; }
}
// Claude Code (bilgisayardaki `claude` komutu): kullanıcının Claude aboneliğiyle çalışır, ayrı API ücreti yoktur.
// SCRIPT_WRITER_CLAUDE=off ya da SCRIPT_WRITER_CLAUDE_CODE=off kapatır. Komut yolu CLAUDE_CODE_BIN ile verilebilir.
const CLAUDE_CODE = 'claude-code';
let claudeCodeFound = null;
const claudeYenile = () => { claudeCodeFound = null; }; // panelden bağlanınca yeniden bakılır (src/ekOzellikler.js)
function claudeCodeAvailable() {
  if (process.env.SCRIPT_WRITER_CLAUDE === 'off' || process.env.SCRIPT_WRITER_CLAUDE_CODE === 'off') return false;
  if (claudeCodeFound === null) {
    try {
      const r = require('child_process').spawnSync(process.env.CLAUDE_CODE_BIN || 'claude', ['--version'], { timeout: 15_000, encoding: 'utf8', windowsHide: true });
      claudeCodeFound = r.status === 0 && /Claude Code/.test(r.stdout || '');
    } catch { claudeCodeFound = false; }
  }
  return claudeCodeFound;
}
// Senarist zinciri: SCRIPT_WRITER_MODEL verilmişse o; yoksa Claude API (anahtar varsa) ya da Claude Code (abonelik),
// ardından NVIDIA modelleri yedek
const writerModels = () => {
  const first = claudeAvailable() ? CLAUDE_WRITER_MODEL : claudeCodeAvailable() ? CLAUDE_CODE : null;
  const chosen = process.env.SCRIPT_WRITER_MODEL;
  // Panelde tek ücretsiz model seçilmişse ötekiler yine yedekte bekler
  if (chosen === FREE_WRITER || chosen === FAST_WRITER) return [chosen, ...WRITER_MODEL_DEFAULT.split(',').filter((m) => m !== chosen)];
  const list = chosen || (first ? `${first},${WRITER_MODEL_DEFAULT}` : WRITER_MODEL_DEFAULT);
  return String(list).split(',').map((s) => s.trim()).filter(Boolean);
};
const isClaudeModel = (m) => /^claude-/.test(String(m || ''));

// Claude (resmî Anthropic SDK). Mesajlar OpenAI biçiminde gelir: "system" rolü üst düzey system alanına taşınır.
// Düşünme Claude Opus 5.5'te hep açıktır (uyarlanır); derinlik effort ile. Güvenlik reddinde sunucu tarafı yedek model
// devreye girer (fallbacks: "default"); yine reddedilirse hata fırlatılır ve zincir NVIDIA'ya geçer.
// Claude Code ile yazım: `claude -p` (araçsız, oturum kaydetmeden, kullanıcının ayarları ve MCP sunucuları yüklenmeden).
// Sistem istemi geçici dosyadan, kullanıcı mesajı standart girdiden verilir; yanıt JSON çıktısının "result" alanıdır.
// tools: virgülle ayrılmış araç adları; boşsa hiçbiri açılmaz (yalnız Tarih Tanığı'nın araştırması web aramasını açar)
function claudeCodeArgs({ model = process.env.SCRIPT_WRITER_CLAUDE_CODE_MODEL || 'opus', effort = process.env.SCRIPT_WRITER_EFFORT || 'high', images = [], tools = '', sysFile }) {
  // Görsel varsa mesaj "stream-json" biçiminde verilir (metin + base64 görseller)
  const io = images.length ? ['--input-format', 'stream-json', '--output-format', 'stream-json', '--verbose'] : ['--output-format', 'json'];
  return ['-p', ...io, '--model', model, '--tools', tools, ...(tools ? ['--allowedTools', tools] : []), '--no-session-persistence', '--strict-mcp-config', '--setting-sources', '', '--system-prompt-file', sysFile, '--effort', effort];
}
function claudeCodeChat(messages, { model, timeoutMs = 300_000, effort, images = [], tools, onChild } = {}) {
  const fs = require('fs');
  const os = require('os');
  const path = require('path');
  const system = messages.filter((m) => m.role === 'system').map((m) => m.content).join('\n\n');
  const user = messages.filter((m) => m.role !== 'system').map((m) => String(m.content)).join('\n\n');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'senarist-'));
  const sysFile = path.join(dir, 'system.txt');
  fs.writeFileSync(sysFile, system || 'Yalnızca istenen JSON çıktısını ver.', 'utf8');
  const args = claudeCodeArgs({ model, effort, images, tools, sysFile });
  return new Promise((resolve, reject) => {
    const env = { ...process.env };
    for (const k of ['ANTHROPIC_API_KEY', 'ANTHROPIC_AUTH_TOKEN']) if (!env[k]) delete env[k]; // boş değer aboneliği gölgelemesin
    const child = require('child_process').spawn(process.env.CLAUDE_CODE_BIN || 'claude', args, { env, windowsHide: true });
    onChild?.(child);
    let out = '';
    let err = '';
    const timer = setTimeout(() => { child.kill(); reject(new Error(`Claude Code ${Math.round(timeoutMs / 1000)} sn içinde yanıt vermedi`)); }, timeoutMs);
    child.stdout.on('data', (d) => { out += d; });
    child.stderr.on('data', (d) => { err += d; });
    child.on('error', (e) => { clearTimeout(timer); reject(e); });
    child.on('close', (code) => {
      clearTimeout(timer);
      fs.rmSync(dir, { recursive: true, force: true });
      let o;
      try {
        o = images.length ? out.trim().split('\n').map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter((x) => x && x.type === 'result').pop() : JSON.parse(out);
        if (!o) throw new Error('sonuç yok');
      } catch { return reject(new Error(`Claude Code yanıtı okunamadı (çıkış ${code}): ${(err || out).slice(0, 200)}`)); }
      if (o.is_error || typeof o.result !== 'string' || !o.result.trim()) return reject(new Error(`Claude Code hatası: ${String(o.result || o.subtype || code).slice(0, 200)}`));
      resolve(o.result);
    });
    child.stdin.on('error', () => {}); // süreç erken kapanırsa asıl hata "close" olayında bildirilir
    if (!images.length) return child.stdin.end(user, 'utf8');
    const content = [{ type: 'text', text: user }, ...images.map((f) => ({ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: fs.readFileSync(f).toString('base64') } }))];
    child.stdin.end(`${JSON.stringify({ type: 'user', message: { role: 'user', content } })}\n`, 'utf8');
  });
}

let anthropicClient = null;
async function claudeChat(messages, { model = CLAUDE_WRITER_MODEL, maxTokens = 16000, timeoutMs = 180_000 } = {}) {
  if (!anthropicClient) {
    const Anthropic = require('@anthropic-ai/sdk').default;
    anthropicClient = new Anthropic({ maxRetries: 1 });
  }
  const system = messages.filter((m) => m.role === 'system').map((m) => m.content).join('\n\n');
  const rest = messages.filter((m) => m.role !== 'system').map((m) => ({ role: m.role === 'assistant' ? 'assistant' : 'user', content: String(m.content) }));
  const stream = anthropicClient.beta.messages.stream({
    model,
    max_tokens: maxTokens,
    ...(system ? { system } : {}),
    messages: rest,
    output_config: { effort: process.env.SCRIPT_WRITER_EFFORT || 'high' },
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
  }, { timeout: timeoutMs });
  const msg = await stream.finalMessage();
  if (msg.stop_reason === 'refusal') throw new Error(`Claude isteği reddetti (${(msg.stop_details && msg.stop_details.category) || 'kategori yok'})`);
  const text = msg.content.filter((b) => b.type === 'text').map((b) => b.text).join('');
  if (!text.trim()) throw new Error(`Claude boş yanıt döndürdü (${msg.stop_reason})`);
  return text;
}
const writerModel = () => writerModels()[0];
const writerEnabled = () => process.env.SCRIPT_WRITER !== 'off';
const writerDown = new Map(); // model -> zamanı (ms)
const WRITER_COOLDOWN_MS = 10 * 60_000;
async function writerChat(messages, { log = console, now = Date.now, chat = nvidiaChat, claude = claudeChat, claudeCode = claudeCodeChat } = {}) {
  const models = writerModels();
  const live = models.filter((m) => !(writerDown.get(m) > now() - WRITER_COOLDOWN_MS));
  const order = live.length ? live : models;
  let lastErr;
  for (const [i, model] of order.entries()) {
    try {
      if (model === CLAUDE_CODE) return await claudeCode(messages);
      if (isClaudeModel(model)) return await claude(messages, { model });
      return await chat(messages, { model, maxTokens: 8000, temperature: 0.8, timeoutMs: model === FREE_WRITER ? 180_000 : i < order.length - 1 ? 75_000 : 120_000 });
    } catch (e) {
      lastErr = e;
      if (e.userMessage && /API anahtarı/.test(e.userMessage)) throw e;
      writerDown.set(model, now());
      log.warn?.(`[senaryo] senarist modeli yanıt vermedi (${model}: ${e.message})${i < order.length - 1 ? ', sıradaki modele geçiliyor' : ''}`);
    }
  }
  throw lastErr;
}

const WRITER_TONE = {
  'Çocuk': 'Sıcak, oyunbaz ve hayal gücüne seslenen bir anlatıcı; basit ama canlı kelimeler, küçük sürprizler. Çocuğu küçümseme, ona bir maceraya eşlik eder gibi anlat.',
  'Genç': 'Enerjik, samimi ve merak uyandıran bir anlatıcı; günlük dil, esprili dokunuşlar, "bunu bilmiyordun" şaşkınlığı.',
  'Yetişkin': 'Belgesel anlatıcısı ağırbaşlılığında, zarif ve derinlikli; neden-sonuç ilişkisi, isimler, mekanizmalar ve bağlam.',
  'Herkes': 'Herkesin keyifle izleyeceği belgesel tadında bir anlatıcı; akıcı, sıcak, ne çocukça ne ağır.',
};

// Diyalog modunda sahne sayısı: replikler kısa olduğu için daha fazla sahne (en az 3,5 sn/sahne)
const dialogueSceneCount = (duration) => Math.max(3, Math.min(Math.floor(duration / 3.5), Math.round(sceneCountFor(duration) * 1.4)));
const NARRATOR = 'anlatici';
// Seslendirme duygusu (sahne başına): ses sağlayıcısı bunu okuma tonuna çevirir (src/audio.js, ElevenLabs ses ayarları)
const EMOTIONS = ['sakin', 'merak', 'heyecan', 'saskinlik', 'gizem', 'ciddi', 'neseli', 'huzun'];
const normEmotion = (e) => { const x = String(e || '').trim().toLocaleLowerCase('tr').replace(/ş/g, 's').replace(/ı/g, 'i').replace(/ç/g, 'c').replace(/ğ/g, 'g').replace(/ü/g, 'u').replace(/ö/g, 'o'); return EMOTIONS.includes(x) ? x : null; };
// Konuşabilecekler: seçilen mankenler (id → ad) ya da yerleşik karakterler (senarist seçer)
function speakerOptions(characters) {
  if (characters && characters.length) return characters.map((c) => ({ id: c.id, name: c.name || c.id, desc: c.description || '' }));
  return Object.entries(CHARACTERS).map(([id, c]) => ({ id, name: id, desc: c.desc }));
}

function writerPrompt({ audience, duration, language = 'tr', sceneCount, characters, style = 'sade', dialogue = false, template = null }) {
  const tpl = TPL.findTemplate(template);
  const tw = targetWords(duration, language);
  const wps = PROMPT_WPS[langOf(language)];
  const words = tw || Math.round(((wps.min + wps.max) / 2) * duration * 0.9);
  const n = sceneCount || (dialogue ? dialogueSceneCount(duration) : sceneCountFor(duration));
  const cast = characters && characters.length ? characters.map((c) => c.name || c.id).filter(Boolean).join(', ') : null;
  const speakers = dialogue ? speakerOptions(characters) : null;
  return [
    `Sen ödüllü bir belgesel ve kısa film senaristisin. ${duration} saniyelik, ${langName(language)} eğitici bir kısa film için ANLATICI METNİNİ yazıyorsun.`,
    langOf(language) === 'en' ? 'Metni YALNIZCA İngilizce (English) yaz.' : 'Metni doğal, akıcı ve doğru Türkçeyle yaz; çeviri kokan ya da uydurma kelime kullanma.',
    `Hedef kitle: ${audience}. Ses tonu: ${WRITER_TONE[audience] || WRITER_TONE.Herkes}`,
    style === 'sinematik' ? 'Stil sinematik: görsel imgeler, gerilim ve atmosfer ön planda.' : null,
    '',
    'HİKÂYE YAPISI:',
    '- Açılış: ilk cümle izleyiciyi yakalasın: şaşırtıcı bir gerçek, canlı bir sahne ya da güçlü bir soru. "Merhaba", "bu videoda" gibi girişler yazma.',
    '- Gelişme: konuyu bir hikâye gibi aç; her sahne bir öncekinden doğsun, bağlaçlar ve geçişlerle (ama, oysa, işte tam bu sırada, peki ya…) birbirine bağlansın.',
    '- Ayrıntı: genel laflar yerine somut ve doğru ayrıntılar ver: sayılar, ölçüler, adlar, mekanizmalar, duyulara seslenen imgeler (ses, ışık, doku, hareket).',
    '- Dönüm noktası: ortalarda izleyicinin beklemediği bir "aslında…" anı olsun.',
    '- Kapanış: akılda kalan, konuyu bağlayan bir son cümle; "umarım beğenmişsinizdir", "videoyu beğenin" gibi kalıplar yazma.',
    '',
    'ÜSLUP:',
    '- Cümle uzunluklarını değiştir: kısa vurgulu cümleler (3-5 kelime) ile uzun akıcı cümleleri karıştır.',
    '- Aynı kelimeyle cümle başlatma, aynı özneyi her cümlede tekrarlama; zamir ve eş anlamlı kullan.',
    '- Anlatım ders kitabı gibi değil, bir film anlatıcısı gibi olsun; ama bilgiler doğru kalsın, emin olmadığın ayrıntıyı yazma.',
    cast ? `- Videoda görünen karakterler: ${cast}. Anlatımda adlarıyla ya da rolleriyle onlardan söz edebilirsin.` : null,
    tpl && tpl.rules && tpl.rules.length
      ? '- Marka veya telifli içerik kullanma; gerçek olaylar ve kişiler için aşağıdaki şablon kurallarına uy. Markdown, yıldız, başlık, not, "P.S." yazma.'
      : '- Gerçek kişi, marka veya telifli içerik kullanma. Markdown, yıldız, başlık, not, "P.S." yazma.',
    tpl ? TPL.templatePrompt(tpl, { duration }) : null,
    tpl ? TPL.adaptationPrompt(tpl, { duration }) : null,
    ...(dialogue ? [
      '',
      'DİYALOG MODU (karakterler kendi sesleriyle konuşur):',
      `- Her sahnede TEK bir konuşan var: "speaker" alanına "${NARRATOR}" (ekranda görünmeyen anlatıcı) ya da bir karakterin kimliğini yaz.`,
      `- Konuşabilecek karakterler (kimlik: tarif): ${speakers.map((s) => `${s.id}: ${s.name !== s.id ? `${s.name}, ` : ''}${s.desc}`).join('; ')}.`,
      characters && characters.length ? '- Bu karakterlerin hepsini konuştur.' : '- Konuya en uygun 2 karakteri seç (ör. meraklı bir cocuk ve bilgili bir ogretmen ya da bilimci); daha fazla karakter kullanma.',
      '- Karakterler birbirine soru sorsun, cevap versin, şaşırsın, itiraz etsin; bilgi bu konuşmanın içinde keşfedilsin. Her karakterin kendine özgü bir kişiliği ve konuşma tarzı olsun.',
      '- Replikler gerçek insanlar gibi konuşsun: doğal konuşma dili, kısa ve canlı; ders anlatır gibi değil. Repliğe tırnak, "dedi", konuşanın adı ya da sahne yönergesi yazma; yalnızca söylenen söz.',
      `- Anlatıcı ("${NARRATOR}") sahneyi kurar, geçişleri bağlar ve gerekirse sonu toplar; sahnelerin yaklaşık üçte biri anlatıcı, gerisi replik olsun.`,
    ] : []),
    '',
    'BİÇİM:',
    `- Metni tam olarak ${n} sahneye böl. Her sahne 1-3 cümle, tek bir görüntüye karşılık gelsin.`,
    `- UZUNLUK ÇOK ÖNEMLİ: toplam ${Math.round(words * 0.9)}-${Math.round(words * 1.1)} kelime (anlatıcı ${duration} saniye konuşacak; kısa kalırsa video boş kalır, uzun olursa sığmaz). Sahne başına ortalama ${Math.round(words / n)} kelime; en fazla ${MAX_SCENE * 2}.`,
    '- Her sahneye "visual": o sahnede ekranda ne görüneceğinin kısa tarifi, en fazla 15 kelime.',
    '- Her sahneye "place": sahnenin geçtiği YER, 1-4 kelime (ör. "Kovan girişi", "Çiçek bahçesi", "Ay yüzeyi"). Yerler konunun dünyasından olsun; konu dışı genel yer (mutfak, nehir kıyısı) yalnızca anlatım gerçekten oradaysa. Video 4-5 farklı yerde geçsin; arka arkaya iki sahne AYNI yerde olmasın; bir yere dönerken aynı adı aynen yaz.',
    `- Her sahneye "emotion": anlatıcının o cümleyi hangi duyguyla söyleyeceği: ${EMOTIONS.join(', ')} (saskinlik = şaşkınlık, neseli = neşeli, huzun = hüzün). Duygu metnin anına uysun ve video boyunca değişsin: merakla açıl, keşif anında heyecan ya da şaşkınlık, kapanışta sıcak bir ton. Hepsine aynı duyguyu yazma.`,
    'YALNIZCA şu şemada geçerli bir JSON döndür, başka hiçbir metin ekleme:',
    dialogue ? `{ "title": "videonun başlığı", "scenes": [ { "speaker": "${NARRATOR}|<karakter kimliği>", "narration": "...", "place": "...", "visual": "...", "emotion": "merak" } ] }` : '{ "title": "videonun başlığı", "scenes": [ { "narration": "...", "place": "...", "visual": "...", "emotion": "merak" } ] }',
  ].filter((l) => l !== null).join('\n');
}

const cleanProse = (s) => String(s || '').replace(/\*\*?|__|#+\s/g, '').replace(/\s+/g, ' ').trim();
function validateStory(o, { duration, language = 'tr', sceneCount, speakers = null, minRatio = 0.7, maxRatio = 1.35 } = {}) {
  if (!o || typeof o !== 'object' || !Array.isArray(o.scenes)) throw new Error('"scenes" listesi yok');
  const n = sceneCount || (speakers ? dialogueSceneCount(duration) : sceneCountFor(duration));
  // Diyalog: konuşan yalnızca anlatıcı ya da izinli bir karakter; replik başındaki "Ad:" ve tırnaklar atılır
  const who = (s) => {
    if (!speakers) return null;
    const id = String((s && s.speaker) || '').trim().toLowerCase();
    return speakers.includes(id) ? id : NARRATOR;
  };
  const line = (t) => cleanProse(t).replace(/^[\p{L} ]{1,20}:\s+/u, '').replace(/^["“'«]+|["”'»]+$/g, '').trim();
  const scenes = o.scenes.map((s) => {
    const sp = who(s);
    const emotion = normEmotion(s && s.emotion);
    return { narration: sp ? line(s && (s.narration || s.text)) : cleanProse(s && (s.narration || s.text)), visual: cleanProse(s && s.visual).slice(0, 160), ...(placeName(s && s.place) ? { place: placeName(s.place) } : {}), ...(sp ? { speaker: sp } : {}), ...(emotion ? { emotion } : {}), ...TPL.cleanSceneTemplate(s) };
  }).filter((s) => s.narration);
  if (speakers && !scenes.some((s) => s.speaker !== NARRATOR)) throw new Error('diyalog modunda karakter repliği yok');
  if (scenes.length < Math.max(3, n - 2) || scenes.length > n + 2) throw new Error(`sahne sayısı ${scenes.length}; yaklaşık ${n} olmalı`);
  for (const [i, s] of scenes.entries()) {
    if (wordCount(s.narration) < 3) throw new Error(`${i + 1}. sahne çok kısa`);
    if (!SENTENCE_END.test(s.narration)) s.narration += '.';
  }
  const total = scenes.reduce((a, s) => a + wordCount(s.narration), 0);
  const tw = targetWords(duration, language) || Math.round(2.3 * duration * 0.9);
  if (total > tw * maxRatio) throw new Error(`metin çok uzun: ${total} kelime, hedef yaklaşık ${tw}; sahneleri kısalt`);
  if (total < tw * minRatio) throw new Error(`metin çok kısa: ${total} kelime, hedef yaklaşık ${tw}; sahneleri ayrıntı ve örnekle genişlet`);
  // Şablon uyarlaması (görünüm paketi, sunucu, dosyalar): yalnız geçerliyse saklanır
  const adaptation = TPL.cleanAdaptation(o.adaptation);
  return { story: { title: cleanProse(o.title).slice(0, 120) || null, scenes, ...(adaptation ? { adaptation } : {}) } };
}

async function writeStory({ topic, brief, audience, duration, language, sceneCount, characters, style, dialogue = false, template = null }, opts = {}) {
  const msgs = [{ role: 'system', content: writerPrompt({ audience, duration, language, sceneCount, characters, style, dialogue, template }) }, { role: 'user', content: topicText(topic, brief) }];
  const speakers = dialogue ? speakerOptions(characters).map((s) => s.id) : null;
  // Kısa kalan ama geçerli metin saklanır: uzatma denemeleri de kısa kalırsa zayıf modele dönmek yerine o kullanılır
  // (süre denetimi sahneleri uzatır); iyi bir kısa metin, zayıf modelin metninden iyidir.
  let short = null;
  let r;
  try {
    r = await requestPlan(withWatch(msgs), (o) => {
      try { return validateStory(o, { duration, language, sceneCount, speakers }); } catch (e) {
        if (/çok kısa/.test(e.message)) { try { short = validateStory(o, { duration, language, sceneCount, speakers, minRatio: 0.4 }); } catch { /* başka sorun */ } }
        throw e;
      }
    }, (x) => x.story.scenes[0].narration, { ...opts, maxAttempts: 2 });
  } catch (e) {
    if (!short) throw e;
    opts.log?.warn?.(`[senaryo] senarist metni hedeften kısa kaldı (${short.story.scenes.reduce((a, s) => a + wordCount(s.narration), 0)} kelime), yine de kullanılıyor`);
    r = short;
  }
  opts.log?.info?.(`[senaryo] senarist: ${r.story.scenes.length} sahne, ${r.story.scenes.reduce((a, s) => a + wordCount(s.narration), 0)} kelime`);
  // Editör: aynı model taslağı okur; bilgi hatası, dil pürüzü ve kopukluk düzeltilir. Olmazsa taslak kalır.
  // Taslak kısaysa editör genişletir; hâlâ kısa kalırsa bir tur daha (en fazla 2 tur).
  let cur = r.story;
  for (let round = 0; round < 2; round++) {
    const next = await editStory(cur, { topic, language, audience, duration, speakers }, opts);
    if (!next) break;
    cur = next;
    const tw = targetWords(duration, language) || Math.round(2.3 * duration * 0.9);
    const words = cur.scenes.reduce((a, s) => a + wordCount(s.narration), 0);
    if (words >= tw * 0.8 && words <= tw * 1.1) break;
  }
  return proofStory(cur, { topic, language }, opts);
}

// Son okuma: genel düzeltme yerine her cümle tek tek denetlenir (yazım/yabancı kelime, dil bilgisi, bilgi hatası).
// Yalnız sorunlu sahneler döner; düzeltme uzunluğu ve noktalaması makulse uygulanır. Hata akışı durdurmaz.
function proofMessages(story, { topic, language = 'tr' }) {
  const en = langOf(language) === 'en';
  const sys = [
    `Sen titiz bir ${en ? 'İngilizce' : 'Türkçe'} düzeltmeni ve bilim editörüsün. Aşağıdaki kısa film anlatımını YAYINDAN ÖNCE son kez okuyorsun.`,
    'Her cümleyi TEK TEK, kelime kelime kontrol et ve yalnızca gerçekten sorunlu olanları bildir:',
    en ? '1. SPELLING/WORDS: misspelled or non-existent words.' : '1. YAZIM/KELİME: Türkçede olmayan, yanlış yazılmış ya da yabancı kelime (ör. "helme" yerine "kask", "instinkt" yerine "içgüdü").',
    en ? '2. GRAMMAR: broken or ungrammatical sentences.' : '2. DİL BİLGİSİ: ek uyumsuzluğu, eksik ek, bozuk cümle (ör. "suya bile hava göre" yerine "suda bile havaya göre").',
    '3. BİLGİ: bilimsel olarak yanlış, abartılı ya da şüpheli iddia, yanlış sayı. Emin olmadığın ayrıntıyı doğru ama genel bir ifadeyle değiştir.',
    'Düzeltmede cümlenin üslubunu, uzunluğunu ve anlamını koru; sorunsuz cümleye dokunma.',
    'YALNIZCA şu JSON: { "fixes": [ { "scene": 1, "problem": "kısa açıklama", "narration": "düzeltilmiş cümlenin tamamı" } ] } (sorun yoksa boş liste).',
  ].join('\n');
  return [{ role: 'system', content: sys }, { role: 'user', content: `Konu: ${topic}\n\n${story.scenes.map((s, i) => `${i + 1}. ${s.narration}`).join('\n')}` }];
}

async function proofStory(story, { topic, language }, opts = {}) {
  try {
    const r = await requestJson(proofMessages(story, { topic, language }), (o) => {
      if (!o || !Array.isArray(o.fixes)) throw new Error('"fixes" listesi yok');
      return { fixes: o.fixes };
    }, { ...opts, maxAttempts: 1 });
    const scenes = story.scenes.map((s) => ({ ...s }));
    const applied = [];
    for (const f of r.fixes) {
      const i = Number(f && f.scene) - 1;
      const text = cleanProse(f && f.narration);
      if (!scenes[i] || !text || text === scenes[i].narration) continue;
      const a = wordCount(scenes[i].narration);
      const b = wordCount(text);
      if (b < Math.max(3, a * 0.6) || b > a * 1.3 + 2) continue; // cümleyi kısaltıp atma ya da şişirme kabul edilmez
      scenes[i].narration = SENTENCE_END.test(text) ? text : `${text}.`;
      applied.push(`${i + 1}. sahne: ${String((f && f.problem) || '').slice(0, 60)}`);
    }
    opts.log?.info?.(`[senaryo] son okuma: ${applied.length ? applied.join('; ') : 'sorun bulunmadı'}`);
    return applied.length ? { ...story, scenes, proofed: applied } : story;
  } catch (e) {
    opts.log?.warn?.(`[senaryo] son okuma atlandı: ${e.lastError ? e.lastError.message : e.message}`);
    return story;
  }
}

// Senaristin görsel notundaki yer ("Çiçek bahçesi: arı konar") mekânı belirler: küçük plan modeli konu dışı
// genel yerler (mutfak, nehir kıyısı) seçebiliyor. Yer → arka plan türü kelime eşlemesiyle, eşleşmezse plan modelinin
// o sahne için seçtiği türle. Yer dizisi mekân kurallarına (ardışık tekrar yok, mekân sayısı) uymuyorsa plan aynen kalır.
function placeName(p) {
  if (typeof p !== 'string') return null;
  const t = p.trim().replace(/\s+/g, ' ').replace(/[.:;,]+$/, '');
  const n = t.split(' ').filter(Boolean).length;
  return t && n <= 5 && t.length <= 40 ? t : null;
}
function placeOf(visual) {
  const m = String(visual || '').match(/^\s*([^:.;,]{2,40}):/);
  if (!m) return null;
  const p = m[1].trim().replace(/\s+/g, ' ');
  const n = p.split(' ').length;
  return n >= 1 && n <= 5 ? p : null;
}
function storyPlaces(scenes, storyScenes, { min, log } = {}) {
  const places = storyScenes.map((s) => s.place || placeOf(s.visual));
  if (places.filter(Boolean).length < Math.ceil(scenes.length * 0.75)) return scenes;
  const key = (p) => LOC.slug(p);
  const byKey = new Map();
  const out = scenes.map((sc, i) => {
    const p = places[i];
    if (!p || !sc.location || typeof sc.location !== 'object') return sc;
    const k = key(p);
    if (!k) return sc;
    let loc = byKey.get(k);
    if (!loc) {
      const base = matchBackground(p) || LOC.motifOf(sc.location) || 'doga';
      const v = String(storyScenes[i].visual || '');
      const rest = (storyScenes[i].place ? v : v.slice(v.indexOf(':') + 1)).trim();
      const desc = `${p}: ${rest}`.replace(/\s+/g, ' ');
      loc = {
        ...sc.location,
        id: `${base}-${k}`.slice(0, 60),
        name: p.charAt(0).toLocaleUpperCase('tr') + p.slice(1),
        description: desc.split(' ').length >= 8 ? desc : `${desc} Videonun konusunun geçtiği yer.`,
      };
      byKey.set(k, loc);
    }
    return { ...sc, location: { ...loc, props: sc.location.props || [] } };
  });
  const opt = min ? { min } : undefined;
  try {
    LOC.validateLocationPlan(out, opt);
  } catch (e) {
    // Ardışık aynı yer: yerler korunur, yalnız tekrarlayan sahneler başka bir yere kaydırılır
    const moved = LOC.separateRepeats(out, { min });
    try {
      if (!moved) throw e;
      LOC.validateLocationPlan(moved, opt);
      log?.info?.(`[senaryo] mekânlar senaristin yerlerinden (ardışık tekrar kaydırıldı): ${[...byKey.values()].map((l) => l.name).join(', ')}`);
      return moved;
    } catch (e2) {
      log?.warn?.(`[senaryo] senaristin yerleri mekân kuralına uymadı (${e2.message}); plan modelinin mekânları kullanılıyor`);
      return scenes;
    }
  }
  log?.info?.(`[senaryo] mekânlar senaristin yerlerinden: ${[...byKey.values()].map((l) => l.name).join(', ')}`);
  return out;
}

async function editStory(draft, { topic, language, audience, duration, speakers }, opts) {
  const r = { story: draft };
  try {
    const tw = targetWords(duration, language) || Math.round(2.3 * duration * 0.9);
    const draftWords = r.story.scenes.reduce((a, s) => a + wordCount(s.narration), 0);
    // Kısa taslak genişletilir; uzun taslak (duygulu okuma yavaşlar, %8 fazlası bile süreyi aşar) hedefe kısaltılır
    const resize = draftWords < tw * 0.85 ? 'grow' : draftWords > tw * 1.08 ? 'shrink' : null;
    const ed = await requestJson(editorMessages(r.story, { topic, language, audience, targetWords: resize ? tw : null, resize }), (o) => {
      // Editör taslaktan kısa yazamaz; taslak kısaysa onu genişletmesi istenir (alt sınır taslağın uzunluğu)
      if (!o || !Array.isArray(o.scenes) || o.scenes.length !== r.story.scenes.length) throw new Error(`sahne sayısı değişmemeli (${r.story.scenes.length})`);
      // Editör konuşanları değiştiremez: doğrulamadan ÖNCE taslaktan kopyalanır (editör "speaker" yazmasa da diyalog korunur)
      o.scenes.forEach((s, i) => { if (s && typeof s === 'object') { if (r.story.scenes[i].speaker) s.speaker = r.story.scenes[i].speaker; if (!s.emotion && r.story.scenes[i].emotion) s.emotion = r.story.scenes[i].emotion; if (!s.visual && r.story.scenes[i].visual) s.visual = r.story.scenes[i].visual; if (r.story.scenes[i].place) s.place = r.story.scenes[i].place; } });
      const v = validateStory(o, { duration, language, sceneCount: r.story.scenes.length, speakers, minRatio: Math.min(0.7, (draftWords / tw) * 0.95), maxRatio: resize === 'shrink' ? Math.max(1.1, Math.min(1.35, (draftWords / tw) * 0.97)) : 1.35 });
      return v;
    }, { ...opts, maxAttempts: 1 });
    const changed = ed.story.scenes.filter((s, i) => s.narration !== r.story.scenes[i].narration).length;
    opts.log?.info?.(`[senaryo] editör: ${changed} sahne düzeltildi, ${ed.story.scenes.reduce((a, s) => a + wordCount(s.narration), 0)} kelime`);
    // Editör yalnız metni düzeltir: şablon alanları (bölüm, grafik, altyazı) ve uyarlama taslaktan korunur
    const scenes = ed.story.scenes.map((s, i) => ({ ...s, ...TPL.cleanSceneTemplate(r.story.scenes[i]) }));
    return { ...ed.story, scenes, title: ed.story.title || r.story.title, ...(r.story.adaptation ? { adaptation: r.story.adaptation } : {}), edited: changed };
  } catch (e) {
    opts.log?.warn?.(`[senaryo] editör aşaması atlandı: ${e.lastError ? e.lastError.message : e.message}`);
    return null;
  }
}

function editorMessages(story, { topic, language = 'tr', audience, targetWords: grow = null, resize = 'grow' }) {
  const sys = [
    `Sen titiz bir belgesel editörüsün. Aşağıdaki ${langName(language)} kısa film anlatım taslağını yayına hazırlıyorsun. Hedef kitle: ${audience}.`,
    '- BİLGİ: her sayıyı, ölçüyü, adı ve iddiayı kontrol et; yanlışsa doğrusunu yaz, emin değilsen o ayrıntıyı genel ama doğru bir ifadeyle değiştir.',
    '- DİL: yazım, ek ve kesme işareti hatalarını, anlamsız ya da çeviri kokan ifadeleri düzelt; doğal ve akıcı yap. Yabancı ya da yarı çevrilmiş kelimeleri (ör. "instinkt", "simülasyon" yerine uygunsa "içgüdü", "prova") Türkçe karşılığıyla değiştir; her kelimeyi tek tek kontrol et.',
    '- MANTIK: sahneler birbirine bağlansın; çelişki ve kopukluk kalmasın.',
    '- AÇILIŞ: ilk cümle izleyiciyi yakalar; en çok 9 kelime kalsın, selamlama ekleme.',
    grow && resize === 'shrink'
      ? `- UZUNLUK: taslak uzun; anlatım videonun süresine sığmıyor. Sahne sayısını, sırasını ve konuşanları koruyarak gereksiz kelimeleri at, cümleleri sıkılaştır: toplam en fazla ${grow} kelime olsun (sahne başına ortalama ${Math.round(grow / story.scenes.length)}). En önemli bilgileri ve hikâyeyi koru.`
      : grow
      ? `- UZUNLUK: taslak kısa kaldı; anlatıcı bu metni okurken video boş kalıyor. Sahne sayısını ve sırasını koruyarak her sahneyi doğru, somut ayrıntılarla genişlet: toplam yaklaşık ${grow} kelime olsun (sahne başına ortalama ${Math.round(grow / story.scenes.length)}). Üslubu ve hikâyeyi koru.`
      : '- KORU: hikâye yapısını, üslubu, sahne sayısını, sahne sırasını ve yaklaşık uzunluğu koru. Gereksiz yere yeniden yazma; iyi cümleye dokunma.',
    '- Markdown, açıklama, not yazma.',
    '- Diyalog varsa ("speaker" alanı): konuşanları değiştirme; replikler doğal konuşma dilinde kalsın.',
    'YALNIZCA aynı şemada geçerli bir JSON döndür (varsa "speaker" ve "emotion" alanlarıyla birlikte): { "title": "...", "scenes": [ { "speaker": "...", "narration": "...", "visual": "...", "emotion": "..." } ] }',
  ].join('\n');
  return [{ role: 'system', content: sys }, { role: 'user', content: `Konu: ${topic}\n\nTaslak:\n${JSON.stringify({ title: story.title, scenes: story.scenes }, null, 1)}` }];
}

// 2. aşamaya eklenen blok: hazır anlatım + görsel notlar
function storyBlock(story) {
  return [
    '',
    '',
    `HAZIR ANLATIM (senarist yazdı): Tam olarak ${story.scenes.length} sahne yaz. Anlatım hazır olduğu için "narration" alanına yalnızca "-" yaz (kod metni kendisi yerleştirir); cümle YAZMA. Senin işin yalnızca plan, mekân, poz, hareket ve diğer alanları aşağıdaki metne ve görsel notuna uygun doldurmak. "scenes" listesi "plan" nesnesinin DIŞINDA, en üst düzeyde olsun.`,
    ...story.scenes.map((s, i) => `${i + 1}.${s.speaker ? ` konuşan: ${s.speaker} |` : ''} narration: "${s.narration}"${s.place ? ` | yer: ${s.place}` : ''}${s.visual ? ` | görsel: ${s.visual}` : ''}`),
    'MEKÂN: her sahnenin mekânını o sahnenin görsel notundaki YERE göre seç; notta yer yoksa konuya en uygun yeri seç. Konuyla ilgisiz mekân (ör. uzay konusunda nehir kıyısı ya da şehir) SEÇME: mekân çeşitliliğini konunun dünyasındaki farklı yerlerle sağla.',
    story.scenes.some((s) => s.speaker && s.speaker !== NARRATOR) ? `Konuşan karakterler sahnede görünmeli: plan.characters listesine ${[...new Set(story.scenes.map((s) => s.speaker).filter((x) => x && x !== NARRATOR))].join(', ')} kimliklerini mutlaka ekle.` : null,
  ].join('\n');
}

async function repairSentences(script, { topic, duration, language = 'tr' }, opts = {}) {
  const lang = langOf(language);
  let scenes = script.scenes;
  let check = SENTENCE.checkScenes(scenes, lang);
  const initialFailed = check.failedSentences;
  let rounds = 0;
  while (check.failed.length && rounds < SENTENCE_FIX_ROUNDS) {
    rounds += 1;
    const failed = check.failed;
    try {
      const { fixes } = await requestJson(sentenceFixMessages({ topic, language, scenes, failed, check }), (o) => {
        if (!o || !Array.isArray(o.fixes)) throw new Error('"fixes" listesi yok');
        const map = new Map();
        for (const f of o.fixes) {
          const i = Number(f && f.scene) - 1;
          if (!failed.includes(i) || typeof f.narration !== 'string') continue;
          const text = f.narration.trim().replace(/\s+/g, ' ');
          if (!isFullSentence(text)) throw new Error(`${i + 1}. sahne: tam bir cümle değil`);
          map.set(i, text);
        }
        if (!map.size) throw new Error('düzeltilen sahne yok');
        const next = scenes.map((s, i) => (map.has(i) ? { ...s, text: map.get(i) } : s));
        fitScenesToDuration(next.map((s) => ({ ...s })), duration); // süre kuralı aynen geçerli
        return { fixes: next };
      }, { ...opts, maxAttempts: 1 });
      const fitted = fitScenesToDuration(fixes.map((s) => ({ ...s })), duration);
      scenes = scenes.map((s, i) => ({ ...s, text: fitted[i].text, seconds: fitted[i].seconds }));
    } catch (e) {
      opts.log?.warn?.(`[senaryo] cümle düzeltmesi ${rounds}. tur kabul edilmedi: ${e.lastError ? e.lastError.message : e.message}`);
    }
    check = SENTENCE.checkScenes(scenes, lang);
  }
  const failedSentences = check.results.flatMap((r) => r.sentences.filter((c) => !c.ok).map((c) => ({ scene: r.scene + 1, text: c.text, problems: c.problems })));
  const report = {
    total: check.total, initialFailed, failed: failedSentences.length, rounds,
    sentences: check.results.flatMap((r) => r.sentences.map((c) => ({ scene: r.scene + 1, text: c.text, words: c.words, hasVerb: c.hasVerb, hasSubject: c.hasSubject, ok: c.ok }))),
    warning: failedSentences.length ? `${failedSentences.length} cümle tam cümle kuralına uymuyor olabilir (${failedSentences.map((f) => `sahne ${f.scene}: ${f.problems.join(', ')}`).join('; ')}).` : null,
  };
  if (report.warning) opts.log?.warn?.(`[senaryo] ${report.warning}`);
  return { script: { ...script, scenes }, sentenceCheck: report };
}

function createScript(params, opts = {}) {
  return ttsContext.run(params.ttsProvider || null, () => createCheckedScript(params, opts));
}
async function createCheckedScript(params, opts = {}) {
  const r = await createScriptDraft(params, opts);
  // Senaristin metni bilerek kısa vurgu cümleleri ve özne düşürme içerebilir: sezgisel cümle onarımı uygulanmaz
  if (r.story) return { ...r, sentenceCheck: SENTENCE.checkScenes(r.script.scenes, langOf(params.language)) };
  const fixed = await repairSentences(r.script, params, opts);
  return { ...r, script: fixed.script, sentenceCheck: fixed.sentenceCheck };
}

async function createScriptDraft(params, opts = {}) {
  const audience = normalizeAudience(params.audience);
  // 1. aşama (senarist): güçlü model yalnızca hikâyeyi yazar. Başarısızsa tek aşamalı eski yola dönülür.
  let story = null;
  if (opts.writerChat) {
    try {
      story = await writeStory({ ...params, audience }, { ...opts, chat: opts.writerChat });
    } catch (e) {
      opts.log?.warn?.(`[senaryo] senarist aşaması kullanılamadı, tek aşamalı yazıma dönülüyor: ${e.lastError ? e.lastError.message : e.message}`);
    }
  }
  // 2. aşama (teknik plan): senaristin metni sahnelere AYNEN konur; model yalnız görsel alanları doldurur
  const withStory = (o) => {
    if (!story) return o;
    // Küçük modeller "scenes" listesini bazen "plan" içine yazıyor (kapanış parantezi eksik): tanınır
    if (o && !Array.isArray(o.scenes) && o.plan && Array.isArray(o.plan.scenes)) { const { scenes, ...plan } = o.plan; o = { ...o, plan, scenes }; }
    if (!o || !Array.isArray(o.scenes) || !o.scenes.length) throw new Error('"scenes" listesi eksik');
    // Sahne sayısı tutmazsa görsel alanlar orantılı eşlenir (anlatım hiçbir zaman kaybolmaz); ardışık aynı mekân
    // olursa mevcut mekân onarımı devreye girer.
    const n = story.scenes.length;
    const m = o.scenes.length;
    if (m !== n) opts.log?.warn?.(`[senaryo] teknik plan ${m} sahne döndürdü, anlatım ${n} sahne: görsel alanlar orantılı eşlendi`);
    const scenes = story.scenes.map((st, i) => ({ ...(o.scenes[Math.min(m - 1, Math.floor((i * m) / n))] || {}), narration: st.narration, _story: true, ...TPL.cleanSceneTemplate(st), ...(st.speaker ? { speaker: st.speaker } : {}), emotion: st.emotion || undefined }));
    // Konuşan yerleşik karakterler planda olmalı (seçilen mankenler zaten görünür)
    const talkers = [...new Set(story.scenes.map((s) => s.speaker).filter((x) => x && x !== NARRATOR && CHARACTERS[x]))];
    // Diyalogda ekranda yalnızca konuşanlar durur (konuşmayan figür kalabalık yapar)
    const plan = o.plan && talkers.length ? { ...o.plan, characters: talkers.slice(0, 4) } : o.plan;
    return { ...o, plan, title: story.title || o.title, scenes: storyPlaces(scenes, story.scenes, { min: minLocations(params.duration, scenes), log: opts.log }) };
  };
  // Mekân/süre onarım yolları da senarist metnini korur; işaret tüm yollarda sonuca eklenir
  const res = await (async () => {
  try {
    return await requestJson(buildCreateMessages({ ...params, audience, story }), (o) => ({ script: validateScript(withStory(o), params.duration, audience, { sceneCount: params.sceneCount }) }), { maxAttempts: 3, ...opts, stopOnLocations: true });
  } catch (e) {
    let draft = e.lastError && (e.lastError.locationPlan || e.lastError.textPlan);
    if (!draft) throw e;
    let used = e.attempts || 1;
    let reason = e.lastError.message;
    if (e.lastError.textPlan) {
      // Metin seçilen süreye sığmıyor: senaryo atılmaz, metin kısaltılır (önce yapay zekâ, olmazsa kod)
      const scenes = await fitTextToDuration(draft.scenes, params.duration, { ...opts, language: params.language });
      used += 1;
      const min = minLocations(params.duration, scenes);
      try {
        return { script: { title: draft.title, plan: draft.plan, scenes: withLocationRules(scenes, min) }, attempts: used };
      } catch (le) {
        draft = { title: draft.title, plan: draft.plan, scenes, duration: params.duration };
        reason = le.message;
      }
    }
    // Mekânlar eksik/ardışık: senaryonun geri kalanı geçerli; yalnızca mekânlar en fazla 3 kez yeniden istenir
    try {
      const fixed = await repairLocations(draft, reason, opts);
      const { duration: _d, ...script } = fixed.script;
      return { ...fixed, script, attempts: used + fixed.attempts };
    } catch { /* the LLM could not reorder the places either */ }
    const min = minLocations(params.duration, draft.scenes);
    const attempts = used + REPAIR_ATTEMPTS;
    const { duration: _d, ...plain } = draft;
    // keep the LLM's places, move only the scenes that repeat the previous place
    const moved = LOC.separateRepeats(draft.scenes, { min });
    if (moved) {
      try {
        const script = { ...plain, scenes: withLocationRules(moved, min) };
        opts.log?.warn?.('[senaryo] mekânlar LLM mekânlarıyla, sahne sırası korunarak düzeltildi');
        return { script, attempts };
      } catch { /* too few places: distribute below */ }
    }
    // last resort: too few places after 4 tries → the code adds the missing ones; the video does not fail
    const dist = LOC.distributeLocations(draft.scenes, { min });
    if (!dist) throw e;
    try {
      const script = { ...plain, scenes: withLocationRules(dist.scenes, min) };
      opts.log?.warn?.(`[senaryo] mekân sayısı tutturulamadı; ${dist.added.length} mekân kodla dağıtıldı (en az ${min})`);
      return { script, attempts, locationFix: { min, added: dist.added.length, count: LOC.distinctLocations(script.scenes).length } };
    } catch {
      throw e;
    }
  }
  })();
  if (story && story.adaptation && res && res.script) res.script.adaptation = story.adaptation;
  return story ? { ...res, story: true } : res;
}

// params: { topic, audience, duration, current (senaryo), design (mevcut tasarım), request }
// The LLM gets the current script JSON and the request and must return only the updated JSON.
// If the answer breaks the schema it is asked again at most twice (3 attempts in total).
const REVISE_ATTEMPTS = 3;
function reviseScript(params, opts = {}) {
  return requestJson(buildReviseMessages(params), (o) => applyRevision(o, params), { ...opts, maxAttempts: REVISE_ATTEMPTS });
}

// Which scenes a revision touched: index list of scenes whose text, note, pose, motion or effect changed
// (added scenes count as changed). Unchanged scenes keep their cached narration and are not redrawn from new data.
// charactersChanged: the plan's cast changed (a character approval step must be passed again).
function changedScenes(prev, next) {
  const key = (s) => (s ? JSON.stringify([s.text, s.note || '', s.pose || '', s.hand_pose || '', s.motion || '', s.sfx || '', s.location ? JSON.stringify(s.location) : '']) : null);
  const scenes = next.scenes.map((s, i) => (key(s) !== key(prev.scenes[i]) ? i : -1)).filter((i) => i >= 0);
  const cast = (p) => JSON.stringify(((p && p.plan && p.plan.characters) || []).map((c) => String(c).toLocaleLowerCase('tr')).sort());
  return { scenes, removed: Math.max(0, prev.scenes.length - next.scenes.length), charactersChanged: cast(prev) !== cast(next) };
}

// --- Storyboard ------------------------------------------------------------------------------------
// The user edits scenes in the panel (text, note, motion, pose, order). Edited scenes are validated with the
// same rules as LLM output and fitted to the chosen duration; errors carry a plain Turkish userMessage.
function storyboardScript(current, edited, { audience, duration }) {
  if (!Array.isArray(edited) || !edited.length) throw Object.assign(new Error('scenes missing'), { userMessage: 'En az bir sahne olmalı.' });
  if (edited.length > 15) throw Object.assign(new Error('too many scenes'), { userMessage: 'En fazla 15 sahne olabilir.' });
  try {
    const scenes = edited.map((s, i) => validateScene({
      seconds: Number(s && s.seconds) || 5,
      narration: String((s && s.text) || '').slice(0, 400),
      note: s && s.note,
      motion: s && s.motion,
      character_pose: s && s.pose,
      hand_pose: s && s.hand_pose,
      manken: s && s.manken,
      sfx: s && s.sfx,
      location: s && s.location,
    }, i, audience));
    return { title: current.title, plan: current.plan, scenes: fitScenesToDuration(scenes, duration) };
  } catch (e) {
    throw Object.assign(e, { userMessage: `Storyboard kaydedilemedi: ${e.message}.` });
  }
}

// Topic ideas for the panel's first step: 6 short, concrete educational topics.
const TOPICS_PROMPT = (language) => [
  'Sen eğitici kısa videolar için konu öneren bir asistansın.',
  `Verilen kitleye uygun, 15-60 saniyede anlatılabilecek, somut ve merak uyandıran 6 ${langOf(language) === 'en' ? 'İngilizce (English) yazılmış' : 'Türkçe'} konu öner.`,
  'Başlangıç fikri verilmişse konular onunla ilgili olsun. Her konu en fazla 12 kelime olsun, soru biçiminde olabilir.',
  'Yanıtın yalnızca şu JSON olsun: {"topics": ["...", "...", "...", "...", "...", "..."]}',
].join('\n');
function suggestTopics({ seed, audience, language = 'tr' }, opts) {
  const validate = (o) => {
    const list = Array.isArray(o && o.topics) ? o.topics.filter((t) => typeof t === 'string').map((t) => t.trim().replace(/\s+/g, ' ')).filter((t) => t.length >= 6 && t.length <= 120) : [];
    const uniq = [...new Set(list)];
    if (uniq.length < 3) throw new Error('"topics" en az 3 konu içermeli');
    return { topics: uniq.slice(0, 6) };
  };
  const user = `Kitle: ${audience}\n${seed ? `Başlangıç fikri: ${seed}` : 'Başlangıç fikri yok; farklı alanlardan (bilim, doğa, tarih, günlük hayat) seç.'}`;
  return requestJson([{ role: 'system', content: TOPICS_PROMPT(language) }, { role: 'user', content: user }], validate, opts);
}

// Rewrites one scene's narration with the LLM (a suggestion only; nothing is rendered).
const SCENE_PROMPT = (language) => [
  `Sen eğitici kısa videolar için ${langName(language)} senaryo yazan bir asistansın.`,
  langOf(language) === 'en' ? 'Anlatımı ve açıklamayı YALNIZCA İngilizce (English) yaz.' : null,
  'Sana videonun konusu, bütün sahnelerin metni ve yeniden yazılacak sahnenin numarası verilecek.',
  'Yalnızca o sahne için yeni bir anlatım yaz: önceki ve sonraki sahneyle akıcı bağlansın, aynı bilgiyi tekrarlamasın.',
  'Yanıtın yalnızca şu JSON olsun: {"narration": "tam ve noktalama ile biten cümle(ler)", "note": "en fazla 10 kelimelik kısa açıklama veya boş"}',
].filter(Boolean).join('\n');
function suggestScene({ topic, audience, scenes, index, hint, language = 'tr' }, opts) {
  const sc = scenes[index];
  const maxWords = Math.max(MIN_SENTENCE_WORDS + 2, Math.round(sc.seconds * WORDS_PER_SEC.max));
  const minWords = Math.min(maxWords, Math.max(MIN_SENTENCE_WORDS, Math.round(sc.seconds * WORDS_PER_SEC.min)));
  const user = [
    `Konu: ${topic}`, `Kitle: ${audience}`,
    'Sahneler:', ...scenes.map((s, i) => `${i + 1}. ${s.text}`),
    `Yeniden yazılacak sahne: ${index + 1} (${sc.seconds} sn, ${minWords}-${maxWords} kelime)`,
    hint ? `Kullanıcının isteği: ${hint}` : 'Kullanıcının özel bir isteği yok; daha açık ve ilgi çekici yaz.',
  ].join('\n');
  const validate = (o) => {
    if (!o || typeof o !== 'object') throw new Error('JSON bir nesne değil');
    const text = typeof o.narration === 'string' ? o.narration.trim().replace(/\s+/g, ' ') : '';
    if (!isFullSentence(text)) throw new Error('"narration" tam bir cümle değil');
    if (wordCount(text) > maxWords + 3) throw new Error(`"narration" çok uzun (${wordCount(text)} kelime, en fazla ${maxWords})`);
    const note = typeof o.note === 'string' ? o.note.trim().split(/\s+/).slice(0, MAX_NOTE_WORDS).join(' ') : '';
    return { text, note };
  };
  return requestJson([{ role: 'system', content: SCENE_PROMPT(language) }, { role: 'user', content: user }], validate, opts);
}

// Seslendirme seçilen süreye sığmadığında: şu sahnelerin metnini kısalt, toplam hedef kelime sayısı X.
// Sahne başına hedef, sahnenin mevcut kelime payına göre dağıtılır; yalnızca hedefi aşan sahneler istenir.
// Diğer sahneler (ve tüm sahnelerin mekânı, hareketi, notu) aynen kalır; süreler yeniden dağıtılır.
const SHORTEN_PROMPT = (language) => [
  `Sen eğitici kısa videoların ${langName(language)} anlatım metnini kısaltan bir asistansın.`,
  'Seslendirme seçilen süreye sığmadı. Sana verilen sahnelerin metnini, anlamı ve akışı koruyarak, verilen kelime sınırına kısalt.',
  'Her metin tam ve akıcı cümle(ler) olsun, nokta/soru işareti/ünlemle bitsin. Yeni bilgi ekleme.',
  'Telgraf dili YASAK: ekleri ve bağlaçları atıp kelimeleri virgülle yan yana dizme. Sınıra sığmıyorsa bir ayrıntıyı tümüyle çıkar, kalan cümle yüksek sesle okunduğunda doğal kalsın.',
  'ANLAMI KORU: sahnenin anahtar kavramlarını (konu kelimesi, sahnenin nesnesi/konusu; "Anahtar kavramlar" satırında verilir) mutlaka metinde tut; yalnızca dolgu kelimelerini (zarflar, tekrarlar, giriş kalıpları) at. Anlamı boşaltan, konusunu kaybeden kısaltma kabul edilmez.',
  'Yanıtın yalnızca şu JSON olsun: {"scenes": [{"index": <sahne numarası>, "narration": "kısaltılmış metin"}]}',
].join('\n');
// Kısa sahneler (≤ SHORTEN_KEEP_WORDS kelime) kısaltma isteğine hiç girmez: bütçe tabanı (MIN_SENTENCE_WORDS) zaten
// kendi uzunluklarına yakın olduğundan yapay zekâ onları 3 kelimeye indirip "tam cümle değil" hatası doğuruyordu.
// Hedef kelime sayısı yalnızca kısaltılabilir sahnelere kalan paydan dağıtılır.
// Doğrulama sahne başınadır: bozuk/çok uzun dönen sahne ORİJİNAL metniyle kalır, diğerlerinin kısaltması kabul edilir;
// hiçbir sahne düzelmediyse tur reddedilir (requestJson yeniden dener).
const SHORTEN_KEEP_WORDS = 5;
function shortenNarration(script, { duration, language = 'tr', targetWords: total, audience = DEFAULT_AUDIENCE, topic = '' }, opts = {}) {
  const topics = [topic, script.title].filter(Boolean);
  const words = script.scenes.map((s) => wordCount(s.text));
  const cand = script.scenes.map((s, i) => i).filter((i) => words[i] > SHORTEN_KEEP_WORDS);
  const keptWords = words.reduce((a, w, i) => a + (cand.includes(i) ? 0 : w), 0);
  const candSum = cand.reduce((a, i) => a + words[i], 0) || 1;
  const pool = Math.max(0, total - keptWords);
  // Bir turda sahne başına en fazla %30 kısaltma: daha sıkı bütçe modeli telgraf diline itiyordu
  // ("Almanlar Königsberg taşır bırakmadan."); kalan fark hız ayarı ya da ikinci turla kapanır
  const budget = words.map((w, i) => (cand.includes(i) ? Math.max(MIN_SENTENCE_WORDS + 2, Math.floor((w * pool) / candSum), Math.ceil(w * 0.7)) : w));
  const targets = cand.filter((i) => words[i] > budget[i]);
  if (!targets.length) throw Object.assign(new Error('kısaltılacak sahne yok'), { noTargets: true });
  const user = [
    `Toplam hedef kelime sayısı: ${total}. Videonun süresi: ${duration} sn.`,
    'Bütün sahneler (bağlam için):', ...script.scenes.map((s, i) => `${i + 1}. ${s.text}`),
    'Kısaltılacak sahneler:', ...targets.map((i) => {
      const keys = keyConcepts(script.scenes[i], topics).map((k) => k.label);
      return `${i + 1}. sahne: en fazla ${budget[i]} kelime (şu an ${words[i]})${keys.length ? `; Anahtar kavramlar (korunmalı): ${keys.join(', ')}` : ''}`;
    }),
  ].join('\n');
  // Kavram ölçütü yüzünden TÜM sahneler reddedilen tur sonrası ikinci turda yedek (en uzun kelime) anahtarlar devre dışı kalır:
  // kısaltma tıkanıp DURATION_EXCEEDED'e dönmesin (İş 14 regresyonu).
  let primaryOnly = false;
  const validate = (o) => {
    let conceptRejects = 0;
    const list = Array.isArray(o && o.scenes) ? o.scenes : [];
    const byIndex = new Map(list.map((x) => [Number(x && x.index) - 1, x]));
    const problems = [];
    let accepted = 0;
    const scenes = script.scenes.map((s, i) => {
      if (!targets.includes(i)) return { ...s };
      const x = byIndex.get(i);
      const text = x && typeof x.narration === 'string' ? x.narration.trim().replace(/\s+/g, ' ') : '';
      if (!isFullSentence(text)) { problems.push(`${i + 1}. sahne: "narration" tam bir cümle değil`); return { ...s }; }
      if (wordCount(text) > budget[i] + 1 || wordCount(text) >= words[i]) { problems.push(`${i + 1}. sahne çok uzun (${wordCount(text)} kelime, en fazla ${budget[i]})`); return { ...s }; }
      const kc = keepsKeyConcepts(s, text, topics, { primaryOnly });
      if (!kc.ok) {
        conceptRejects++;
        problems.push(kc.ascii ? `${i + 1}. sahne: Türkçe karakterler kaybolmuş (${kc.ascii.join(', ')}); orijinal korundu` : `${i + 1}. sahne: anahtar kavram düştü (${kc.keys.join(', ')}); orijinal korundu`);
        return { ...s };
      }
      accepted++;
      return { ...s, text };
    });
    if (!accepted) {
      if (conceptRejects) primaryOnly = true;
      throw new Error(problems[0] || 'kısaltılan sahne yok');
    }
    return { script: { ...script, scenes: fitScenesToDuration(scenes, duration) }, shortened: targets.map((i) => i + 1), rejected: problems };
  };
  return requestJson([{ role: 'system', content: SHORTEN_PROMPT(language) }, { role: 'user', content: user }], validate, { maxAttempts: 2, ...opts });
}

// Seslendirme için ayrılan alan: her sahnenin metni, başlangıcı ve süresi ayrı tutulur.
function buildNarration(script) {
  let start = 0;
  return {
    segments: script.scenes.map((sc, index) => {
      const seg = { index, start, seconds: sc.seconds, text: sc.text, note: sc.note || null, audioFile: null };
      start += sc.seconds;
      return seg;
    }),
    totalSeconds: start,
  };
}

module.exports = {
  claudeYenile,
  plannerChat, resetPlannerCooldown,
  AUDIENCES, DEFAULT_AUDIENCE, DURATIONS, LANGUAGES, STYLES, MOTIONS, POSES, WORDS_PER_SEC, MIN_SCENE, MAX_SCENE,
  normalizeAudience, sceneCountFor, buildSystemPrompt, buildReviseMessages, validateScript, validatePlan,
  extractJson, fitDurations, isFullSentence, wordCount, applyRevision, createScript, reviseScript, changedScenes, REVISE_ATTEMPTS,
  storyboardScript, suggestScene, suggestTopics, shortenNarration, targetWords, ttsPace,
  buildNarration, nvidiaChat, writerChat, writerEnabled, writerModel, FREE_WRITER, FAST_WRITER, writeStory, validateStory, writerPrompt, NARRATOR, dialogueSceneCount, EMOTIONS, normEmotion, writerModels, claudeChat, claudeAvailable, claudeCodeChat, claudeCodeArgs, claudeCodeAvailable, proofStory, proofMessages, reviseLocation, requestJson, locationIdsOf: (script) => LOC.distinctLocations((script && script.scenes) || []), normalizeDesign, expandTopic, briefText, validateBrief,
};
