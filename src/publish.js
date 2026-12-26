// Yayın paketi: bir video sürümü için başlık, açıklama, etiketler ve platforma hazır metinler.
// Yapay zekâ yalnızca içerik önerir (title, description, hook, hashtags, tags); uzunluk sınırları ve
// platform metinleri kodla uygulanır, böylece kopyalanan metin platformun sınırını aşmaz.
const { requestJson } = require('./script');

// Platform sınırları (karakter): YouTube başlık 100, açıklama 5000, etiketler toplam 500;
// TikTok/Instagram açıklaması 2200, Instagram en fazla 30 hashtag. Biz daha temkinli sınırlar kullanırız.
const LIMITS = { title: 90, description: 900, hook: 150, hashtags: 8, tags: 15, tagsChars: 450, tagLen: 40, cover: 40, comment: 220, caption: 2200, youtube: 5000 };

// Emoji ve görünmez birleştiriciler atılır (model istemdeki "emoji yok" kuralına her zaman uymuyor)
const EMOJI = /[\p{Extended_Pictographic}\u{1F1E6}-\u{1F1FF}\u{FE0F}\u{200D}]/gu;
const clean = (s, max) => String(s || '').replace(EMOJI, '').replace(/\s+/g, ' ').trim().slice(0, max);
// Liste alanı dizi ya da tek metin ("#a #b", "a, b") gelebilir
const asList = (x, sep) => (Array.isArray(x) ? x : typeof x === 'string' ? x.split(sep) : []);
const words = (s) => String(s || '').trim().split(/\s+/).filter(Boolean).length;

// marka: { ad } verilirse o markanın adı serbesttir; full: stüdyo videosu (tarihî kişi ve yer adı da geçebilir)
function prompt(language, { marka, full } = {}) {
  const en = language === 'en';
  return [
    'Sen kısa eğitici videoları YouTube, YouTube Shorts, TikTok ve Instagram Reels için yayına hazırlayan bir editörsün.',
    `Videonun konusu, başlığı ve anlatım metni verilir; yayın metinlerini ${en ? 'YALNIZCA İngilizce (English)' : 'Türkçe'} yazarsın.`,
    '- "titles": üç ayrı başlık, en güçlüsü başta; en fazla 70 karakter. Her biri başka açıdan (soru, şaşırtan sonuç, izleyicinin kazancı). İzleyicinin aramada yazacağı ifade başlığın başına yakın geçsin. Doğru ve açık olsun; tamamı büyük harf yok, tık tuzağı (yanıltıcı vaat) yok.',
    '- "description": videoda anlatılanı özetleyen 2-4 cümle; ilk cümle izleyiciyi çeksin ve aranan ifadeyi doğal biçimde içersin. Anlatımda olmayan bilgi, sayı ya da vaat ekleme.',
    '- "hook": kısa video açıklamasının ilk satırı; tek kısa cümle, soru olabilir.',
    '- "hashtags": konuya özgü 5-8 hashtag (# ile, boşluksuz); genel olanlardan en fazla 2 tane (#eğitim gibi).',
    '- "tags": arama için 8-15 anahtar kelime veya kısa ifade (# olmadan); insanların gerçekten aradığı sözlerle.',
    '- "cover": kapak görseline yazılacak 2-5 kelime, en fazla 30 karakter; başlığı tekrarlamaz, merakı büyütür.',
    '- "comment": sabitlenecek ilk yorum; izleyicinin bir cümleyle cevaplayabileceği, konuyla ilgili tek soru.',
    marka ? `- Bu, "${marka.ad}" markasının kendi tanıtımıdır: marka adını başlıkların en az birinde ve açıklamada kullan. Başka marka adı, kanıtsız üstünlük iddiası ve emoji kullanma. Site adresini yazma; biz ekleriz.` : full ? '- Yaşayan gerçek kişi, marka veya telifli içerik adı kullanma; emoji kullanma.' : '- Gerçek kişi, marka veya telifli içerik adı kullanma; emoji kullanma.',
    'YALNIZCA şu şemada geçerli bir JSON döndür, başka hiçbir metin ekleme:',
    '{ "titles": ["...", "...", "..."], "description": "...", "hook": "...", "hashtags": ["#..."], "tags": ["..."], "cover": "...", "comment": "..." }',
  ].join('\n');
}

function userMessage({ topic, title, audience, narration, language }) {
  return [
    `Konu: ${topic}`,
    `Video başlığı: ${title}`,
    `İzleyici: ${audience || 'Herkes'}`,
    `Dil: ${language === 'en' ? 'İngilizce' : 'Türkçe'}`,
    `Anlatım metni:\n${String(narration || '').slice(0, 3000)}`,
  ].join('\n');
}

// Hashtag: # ile başlar, harf/rakam/alt çizgi dışı karakterler atılır (Türkçe harfler korunur)
function cleanHashtag(h) {
  const body = String(h || '').replace(/^#+/, '').normalize('NFC').replace(/[^\p{L}\p{N}_]/gu, '');
  return body.length >= 2 && body.length <= 30 ? `#${body}` : null;
}

function uniq(list, key = (x) => x.toLocaleLowerCase('tr')) {
  const seen = new Set();
  return list.filter((x) => x && !seen.has(key(x)) && seen.add(key(x)));
}

// full: üç başlık, kapak yazısı ve ilk yorum zorunlu. Değilse eksikleri boş kalır (title tek başına da olur)
function validatePackage(o, { full = false } = {}) {
  if (!o || typeof o !== 'object' || Array.isArray(o)) throw new Error('JSON bir nesne değil');
  const titles = uniq([o.title, ...asList(o.titles, /\n/)].map((x) => clean(x, LIMITS.title))).slice(0, 3), title = titles[0];
  if (!title || titles.some((x) => words(x) < 2)) throw new Error('"title" en az iki kelime olmalı');
  if (titles.some((x) => x.length > 12 && x === x.toLocaleUpperCase('tr'))) throw new Error('"title" tamamı büyük harf olmamalı');
  if (full && titles.length < 3) throw new Error('"titles" birbirinden farklı üç başlık içermeli');
  const cover = clean(o.cover, LIMITS.cover), comment = clean(o.comment, LIMITS.comment);
  if (full && !cover) throw new Error('"cover" boş olmamalı');
  if (full && !comment) throw new Error('"comment" boş olmamalı');
  const description = clean(o.description, LIMITS.description);
  if (words(description) < 8) throw new Error('"description" en az bir iki cümle olmalı');
  const hook = clean(o.hook, LIMITS.hook) || description.split(/(?<=[.!?])\s/)[0].slice(0, LIMITS.hook);
  const hashtags = uniq(asList(o.hashtags, /[\s,]+(?=#)|,/).map(cleanHashtag)).slice(0, LIMITS.hashtags);
  if (hashtags.length < 3) throw new Error('"hashtags" en az 3 geçerli hashtag içermeli');
  let tags = uniq(asList(o.tags, /,/).map((x) => clean(String(x || '').replace(/^#+/, '').replace(/,/g, ' '), LIMITS.tagLen))).slice(0, LIMITS.tags);
  // YouTube etiket alanı toplam karakter sınırı: virgüllerle birlikte sığdır
  while (tags.length && tags.join(',').length > LIMITS.tagsChars) tags = tags.slice(0, -1);
  if (tags.length < 3) throw new Error('"tags" en az 3 anahtar kelime içermeli');
  return { pkg: { title, titles, description, hook, hashtags, tags, cover, comment } };
}

// Platforma hazır metinler (kodla kurulur). ek: site adresi, görüntü kaynağı, yapay zekâ notu; sınır aşılırsa ek değil metin kısalır
function platformTexts(pkg, { vertical = true, ek = '' } = {}) {
  const tagLine = pkg.hashtags.join(' ');
  const shorts = (x) => (vertical && !/#shorts\b/i.test(x) && x.length + 8 <= 100 ? `${x} #Shorts` : x);
  const join = (body, max) => { const tail = [ek, tagLine].filter(Boolean).join('\n\n'); return `${body.slice(0, Math.max(0, max - tail.length - 2)).trim()}\n\n${tail}`.trim().slice(0, max); };
  return {
    youtube: { title: shorts(pkg.title), titles: (pkg.titles || [pkg.title]).map(shorts), description: join(pkg.description, LIMITS.youtube), tags: pkg.tags.join(', ') },
    tiktok: { caption: join(pkg.hook, LIMITS.caption) },
    instagram: { caption: join(`${pkg.hook}\n\n${pkg.description}`, LIMITS.caption) },
  };
}

async function createPackage({ topic, title, audience, narration, language = 'tr', format = 'dikey', marka = null, full = false }, opts = {}) {
  let r;
  try {
    r = await requestJson([{ role: 'system', content: prompt(language, { marka, full }) }, { role: 'user', content: userMessage({ topic, title, audience, narration, language }) }], (o) => validatePackage(o, { full }), opts);
  } catch (e) {
    e.userMessage = 'Yayın paketi hazırlanamadı: yapay zekâ geçerli bir yanıt vermedi. Lütfen tekrar deneyin.';
    throw e;
  }
  return { ...r.pkg, platforms: platformTexts(r.pkg, { vertical: format !== 'yatay' }), language: language === 'en' ? 'en' : 'tr', createdAt: new Date().toISOString() };
}

// İndirilebilir düz metin (tüm platformlar tek dosyada)
function packageText(p) {
  const y = p.platforms.youtube, more = (y.titles || []).slice(1);
  return [
    '=== YouTube ===', `Başlık: ${y.title}`, ...more.map((x) => `Başka başlık: ${x}`), '', 'Açıklama:', y.description, '', `Etiketler: ${y.tags}`, '',
    '=== TikTok ===', p.platforms.tiktok.caption, '',
    '=== Instagram Reels ===', p.platforms.instagram.caption, '',
    ...(p.cover ? ['=== Kapak yazısı ===', p.cover, ''] : []), ...(p.comment ? ['=== Sabitlenecek ilk yorum ===', p.comment, ''] : []),
  ].join('\n');
}

module.exports = { createPackage, validatePackage, platformTexts, packageText, cleanHashtag, LIMITS };
