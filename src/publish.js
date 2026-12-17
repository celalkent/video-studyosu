// Yayın paketi: bir video sürümü için başlık, açıklama, etiketler ve platforma hazır metinler.
// Yapay zekâ yalnızca içerik önerir (title, description, hook, hashtags, tags); uzunluk sınırları ve
// platform metinleri kodla uygulanır, böylece kopyalanan metin platformun sınırını aşmaz.
const { requestJson } = require('./script');

// Platform sınırları (karakter): YouTube başlık 100, açıklama 5000, etiketler toplam 500;
// TikTok/Instagram açıklaması 2200, Instagram en fazla 30 hashtag. Biz daha temkinli sınırlar kullanırız.
const LIMITS = { title: 90, description: 900, hook: 150, hashtags: 8, tags: 15, tagsChars: 450, tagLen: 40 };

// Emoji ve görünmez birleştiriciler atılır (model istemdeki "emoji yok" kuralına her zaman uymuyor)
const EMOJI = /[\p{Extended_Pictographic}\u{1F1E6}-\u{1F1FF}\u{FE0F}\u{200D}]/gu;
const clean = (s, max) => String(s || '').replace(EMOJI, '').replace(/\s+/g, ' ').trim().slice(0, max);
// Liste alanı dizi ya da tek metin ("#a #b", "a, b") gelebilir
const asList = (x, sep) => (Array.isArray(x) ? x : typeof x === 'string' ? x.split(sep) : []);
const words = (s) => String(s || '').trim().split(/\s+/).filter(Boolean).length;

function prompt(language) {
  const en = language === 'en';
  return [
    'Sen kısa eğitici videoları YouTube, YouTube Shorts, TikTok ve Instagram Reels için yayına hazırlayan bir editörsün.',
    `Videonun konusu, başlığı ve anlatım metni verilir; yayın metinlerini ${en ? 'YALNIZCA İngilizce (English)' : 'Türkçe'} yazarsın.`,
    '- "title": merak uyandıran, doğru ve açık bir başlık; en fazla 70 karakter; tamamı büyük harf yok, tık tuzağı (yanıltıcı vaat) yok.',
    '- "description": videoda anlatılanı özetleyen 2-4 cümle; ilk cümle izleyiciyi çeksin. Anlatımda olmayan bilgi ekleme.',
    '- "hook": kısa video açıklamasının ilk satırı; tek kısa cümle, soru olabilir.',
    '- "hashtags": konuya özgü 5-8 hashtag (# ile, boşluksuz); genel olanlardan en fazla 2 tane (#eğitim gibi).',
    '- "tags": arama için 8-15 anahtar kelime veya kısa ifade (# olmadan).',
    '- Gerçek kişi, marka veya telifli içerik adı kullanma; emoji kullanma.',
    'YALNIZCA şu şemada geçerli bir JSON döndür, başka hiçbir metin ekleme:',
    '{ "title": "...", "description": "...", "hook": "...", "hashtags": ["#..."], "tags": ["..."] }',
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

function validatePackage(o) {
  if (!o || typeof o !== 'object' || Array.isArray(o)) throw new Error('JSON bir nesne değil');
  const title = clean(o.title, LIMITS.title);
  if (words(title) < 2) throw new Error('"title" en az iki kelime olmalı');
  if (title.length > 12 && title === title.toLocaleUpperCase('tr')) throw new Error('"title" tamamı büyük harf olmamalı');
  const description = clean(o.description, LIMITS.description);
  if (words(description) < 8) throw new Error('"description" en az bir iki cümle olmalı');
  const hook = clean(o.hook, LIMITS.hook) || description.split(/(?<=[.!?])\s/)[0].slice(0, LIMITS.hook);
  const hashtags = uniq(asList(o.hashtags, /[\s,]+(?=#)|,/).map(cleanHashtag)).slice(0, LIMITS.hashtags);
  if (hashtags.length < 3) throw new Error('"hashtags" en az 3 geçerli hashtag içermeli');
  let tags = uniq(asList(o.tags, /,/).map((x) => clean(String(x || '').replace(/^#+/, '').replace(/,/g, ' '), LIMITS.tagLen))).slice(0, LIMITS.tags);
  // YouTube etiket alanı toplam karakter sınırı: virgüllerle birlikte sığdır
  while (tags.length && tags.join(',').length > LIMITS.tagsChars) tags = tags.slice(0, -1);
  if (tags.length < 3) throw new Error('"tags" en az 3 anahtar kelime içermeli');
  return { pkg: { title, description, hook, hashtags, tags } };
}

// Platforma hazır metinler (kodla kurulur)
function platformTexts(pkg, { vertical = true } = {}) {
  const tagLine = pkg.hashtags.join(' ');
  const shortsTitle = vertical && !/#shorts\b/i.test(pkg.title) && pkg.title.length + 8 <= 100 ? `${pkg.title} #Shorts` : pkg.title;
  return {
    youtube: { title: vertical ? shortsTitle : pkg.title, description: `${pkg.description}\n\n${tagLine}`, tags: pkg.tags.join(', ') },
    tiktok: { caption: `${pkg.hook}\n\n${tagLine}`.slice(0, 2200) },
    instagram: { caption: `${pkg.hook}\n\n${pkg.description}\n\n${tagLine}`.slice(0, 2200) },
  };
}

async function createPackage({ topic, title, audience, narration, language = 'tr', format = 'dikey' }, opts = {}) {
  let r;
  try {
    r = await requestJson([{ role: 'system', content: prompt(language) }, { role: 'user', content: userMessage({ topic, title, audience, narration, language }) }], validatePackage, opts);
  } catch (e) {
    e.userMessage = 'Yayın paketi hazırlanamadı: yapay zekâ geçerli bir yanıt vermedi. Lütfen tekrar deneyin.';
    throw e;
  }
  return { ...r.pkg, platforms: platformTexts(r.pkg, { vertical: format !== 'yatay' }), language: language === 'en' ? 'en' : 'tr', createdAt: new Date().toISOString() };
}

// İndirilebilir düz metin (tüm platformlar tek dosyada)
function packageText(p) {
  const y = p.platforms.youtube;
  return [
    '=== YouTube ===', `Başlık: ${y.title}`, '', 'Açıklama:', y.description, '', `Etiketler: ${y.tags}`, '',
    '=== TikTok ===', p.platforms.tiktok.caption, '',
    '=== Instagram Reels ===', p.platforms.instagram.caption, '',
  ].join('\n');
}

module.exports = { createPackage, validatePackage, platformTexts, packageText, cleanHashtag, LIMITS };
