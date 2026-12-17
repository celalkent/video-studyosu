// Sahnenin anahtar kavramları: kısaltma ve yazım denetimi anlamı koruyup korumadığını bu kavramlarla ölçer.
// Basit sezgi (yapay zekâ çağrısı yok):
//   1) orijinal anlatımda geçen location.props adları ("şemsiye", "deney şişesi")
//   2) konu/başlıktaki kelimelerden orijinal anlatımda geçenler (ör. konu "şemsiye açılır mı" → "şemsiye")
//   3) 1-2 yoksa: orijinaldeki en uzun 1-2 kelime (yedek; zayıf ölçüt, ret yerine içerik paylaşımı aranır)
// Türkçe ek toleransı: server/blender/locationMap.js trWord (kitap → kitabı, kitaplar) ve uzun kelimelerde gövde eşleşmesi.
const { trWord } = require('../server/blender/locationMap');

const FOLD = { 'ç': 'c', 'ğ': 'g', 'ı': 'i', 'İ': 'i', 'ö': 'o', 'ş': 's', 'ü': 'u', 'â': 'a', 'î': 'i', 'û': 'u' };
const fold = (s) => String(s || '').toLowerCase().replace(/[çğıİöşüâîû]/g, (c) => FOLD[c] || c);
const tokens = (s) => fold(s).split(/[^a-z0-9]+/).filter(Boolean);

// Fiil/fiilimsi sonekleri: en uzun kelime sezgisi isim seçsin (tasarlanmıştır, çökertmeyi, değişir...)
const VERBISH = /(?:mis|mus|mistir|mustur|mektir|maktir|mek|mak|mey[iu]|ma[yi]|yor|iyor|ecek|acak|dir|tir|dur|tur|ir|ar|ur|er|ler|lar)$/;
const STOP = new Set(['ve', 'bir', 'bu', 'su', 'icin', 'ile', 'gibi', 'daha', 'ama', 'fakat', 'cunku', 'ozetle', 'simdi', 'siz', 'sizce', 'genellikle',
  'her', 'zaman', 'ozellikle', 'sadece', 'the', 'and', 'for', 'with', 'that', 'this', 'from', 'into', 'about', 'ne', 'mi', 'mu', 'de', 'da', 'ki']);

// Tek kelimelik anahtar için ek toleranslı eşleşme (token = katlanmış)
function matchesWord(word, token) {
  if (word.length >= 6 && token.startsWith(word.slice(0, -1))) return true;
  if (word.length >= 3 && trWord(word).test(token)) return true;
  return token === word;
}
// Anahtar (çok kelimeli olabilir): kelimelerinden biri eşleşmeli
const keyMatches = (key, toks) => key.words.some((w) => toks.some((t) => matchesWord(w, t)));

function propNames(scene) {
  const p = scene && scene.location && scene.location.props;
  return Array.isArray(p) ? p.map((x) => (typeof x === 'string' ? x : x && (x.name || x.type || x.id))).filter(Boolean) : [];
}

// Orijinal metindeki yüzey kelimeler (Türkçe karakterli, büyük/küçük harf korunmuş); istemde etiket olarak bunlar gider.
const surfaceTokens = (s) => String(s || '').split(/[^\p{L}\p{N}]+/u).filter(Boolean);
const TR_CHARS = /[çğıİöşüÇĞÖŞÜâîû]/;

// scene: { text, location? }; topic: konu/başlık metinleri (string veya dizi).
// → [{ label, words, primary, initial }]
//   label: orijinal metindeki yüzey kelime (ASCII'ye katlanmış hâli ASLA etiket olmaz: yapay zekâ onu kopyalayıp yazım hatası üretmesin)
//   primary: props + (orijinal metinde GEÇEN) konu kelimeleri; false = en uzun kelime yedeği
//   initial: anahtar cümlenin ilk kelimesi (özne; önceki sahneler taşıdığı için kısaltmada düşebilir)
function keyConcepts(scene, topic = '') {
  const toks = tokens(scene && scene.text);
  const surf = surfaceTokens(scene && scene.text);
  const surfaceOf = (word) => surf.find((t) => matchesWord(word, fold(t))) || null;
  const keys = [];
  const add = (label, words, primary) => {
    if (!words.length || keys.some((k) => k.label === label)) return;
    keys.push({ label, words, primary, initial: !!toks.length && words.some((w) => matchesWord(w, toks[0])) });
  };
  for (const name of propNames(scene)) {
    const words = tokens(name).filter((w) => w.length >= 3 && !STOP.has(w));
    const k = { label: String(name), words };
    if (words.length && keyMatches(k, toks)) add(k.label, words, true);
  }
  const topicToks = [...new Set(tokens([].concat(topic || []).join(' ')).filter((w) => w.length >= 4 && !STOP.has(w)))];
  for (const w of topicToks) {
    const label = surfaceOf(w); // yalnızca bu sahnenin orijinal metninde geçen konu kelimeleri
    if (label && keyMatches({ words: [w] }, toks)) add(label, [w], true);
  }
  if (!keys.length) {
    const longest = [...new Set(toks.filter((w) => w.length >= 6 && !STOP.has(w) && !/^\d/.test(w) && !VERBISH.test(w)))]
      .map((w, i) => ({ w, i })).sort((a, b) => b.w.length - a.w.length || a.i - b.i).slice(0, 2);
    for (const { w } of longest) add(surfaceOf(w) || w, [w], false);
  }
  return keys;
}

// Orijinalde geçen anlamlı (>=5 harf) kelimelerden en az biri yeni metinde de var mı? (anahtarı düşen ama anlamı süren kısaltma)
function sharesContent(origText, newToks) {
  return tokens(origText).filter((w) => w.length >= 5 && !STOP.has(w) && !/^\d/.test(w)).some((w) => newToks.some((t) => matchesWord(w, t)));
}

// Türkçe karakteri kaybolmuş kelime: orijinalde "şemsiyeler" varken yeni metinde "semsiyeler"/"semsiye" geçiyorsa (yazım hatası) → ad listesi
function asciiRegressions(origText, newText) {
  const origRaw = new Set(String(origText || '').toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean));
  const trWords = [...origRaw].filter((w) => TR_CHARS.test(w)).map(fold);
  const bad = [];
  for (const t of String(newText || '').toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean)) {
    if (TR_CHARS.test(t) || origRaw.has(t) || fold(t) !== t) continue; // yalnız saf ASCII ve orijinalde olmayan kelimeler
    if (trWords.some((f) => f === t || (t.length >= 6 && f.startsWith(t) && f.length <= t.length + 4))) bad.push(t);
  }
  return bad;
}

// Kısaltılmış metin anlamı koruyor mu? Anahtar yoksa denetim yapılmaz (true).
//  - birincil anahtarlardan (props + konu kelimeleri) en az biri korunmalı; hepsi düşmüşse yalnızca "sahne öznesi" (cümle başı)
//    olan anahtarlar için, orijinalin anlamlı bir kelimesi sürüyorsa kabul (özne önceki sahnelerden bilinir)
//  - yalnızca yedek (en uzun kelime) anahtar varsa: ek almış genel kelimeler yanıltıcı olabileceğinden ret yok; yeni metin
//    orijinalle en az bir anlamlı kelime paylaşmalı ("Bu çok önemlidir." reddedilir). opts.primaryOnly: yedek anahtarlar devre dışı.
//  - Türkçe karakteri kaybolmuş kelime (ASCII katlanmış) her durumda ret.
function keepsKeyConcepts(originalScene, newText, topic = '', opts = {}) {
  const keys = keyConcepts(originalScene, topic);
  const ascii = asciiRegressions(originalScene && originalScene.text, newText);
  const labels = keys.map((k) => k.label);
  if (ascii.length) return { ok: false, keys: labels, lost: [], ascii };
  if (!keys.length) return { ok: true, keys: [], lost: [] };
  const toks = tokens(newText);
  const lostOf = (list) => list.filter((k) => !keyMatches(k, toks)).map((k) => k.label);
  const primary = keys.filter((k) => k.primary);
  const lost = lostOf(keys);
  if (primary.length) {
    const lostP = primary.filter((k) => !keyMatches(k, toks));
    if (lostP.length < primary.length) return { ok: true, keys: labels, lost };
    const ok = lostP.every((k) => k.initial) && sharesContent(originalScene.text, toks);
    return { ok, keys: labels, lost };
  }
  if (opts.primaryOnly) return { ok: true, keys: labels, lost };
  const ok = lost.length < keys.length || sharesContent(originalScene.text, toks);
  return { ok, keys: labels, lost, weak: true };
}

// Konu/başlık kelimelerinden orijinal metinde geçip yeni metinde kaybolanlar (kullanıcının konusu korunmalı; İş 16)
function lostTopicWords(origText, newText, topic = '') {
  const o = tokens(origText);
  const n = tokens(newText);
  const words = [...new Set(tokens([].concat(topic || []).join(' ')).filter((w) => w.length >= 4 && !STOP.has(w)))];
  return words.filter((w) => o.some((t) => matchesWord(w, t)) && !n.some((t) => matchesWord(w, t)));
}

module.exports = { keyConcepts, keepsKeyConcepts, lostTopicWords, asciiRegressions, fold, tokens };
