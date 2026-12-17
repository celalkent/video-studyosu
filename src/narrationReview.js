// Anlatım metni denetimi (İş 16). Senaryo üretildikten sonra, seslendirmeden ÖNCE bir kez çalışır (ses yeniden
// üretilmesin diye): ön denetim (çağrısız, kurallı) + en fazla 1 yapay zekâ çağrısı.
//   - yapay zekâ her sahnenin yazım / anlamsız kelime / anlam bütünlüğünü denetler, yalnızca sorunlu sahneleri döner
//   - düzeltme kabul ölçütleri: tam cümle, kelime sayısı orijinalin ±%20'si, aynı dil; aksi hâlde orijinal kalır + uyarı
//   - hata/zaman aşımında üretim durmaz (orijinal + uyarı)
const { isFullSentence, wordCount, requestJson: defaultRequestJson } = require('./script');
const { lostTopicWords } = require('./keyConcepts');

const REVIEW_TIMEOUT_MS = 60000;
const WORD_TOLERANCE = 0.2;

const VOWELS = /[aeıioöuüâîû]/i;
const ONE_LETTER_OK = { tr: new Set(['o']), en: new Set(['a', 'i']) };

// Çağrısız ön denetim: metin başına sorun listesi (boşsa sorun yok)
function preCheck(text, language = 'tr') {
  const problems = [];
  const t = String(text || '');
  if (/\uFFFD|[ÃÂ][\u0080-\u00BF]|Ä[±°]|Å[\u009f\u009e]/.test(t)) problems.push('karakter bozulması');
  const words = t.split(/\s+/).map((w) => w.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '')).filter(Boolean);
  const low = words.map((w) => w.toLowerCase());
  for (let i = 1; i < low.length; i++) {
    if (low[i] === low[i - 1] && /\p{L}{2,}/u.test(low[i])) { problems.push(`art arda tekrar: "${low[i]}"`); break; }
  }
  const okOne = ONE_LETTER_OK[language] || ONE_LETTER_OK.tr;
  for (const w of low) {
    if (/^\p{L}$/u.test(w) && !okOne.has(w)) { problems.push(`anlamsız tek harf: "${w}"`); break; }
  }
  for (const w of low) {
    if (/^\p{L}{2,}$/u.test(w) && w.length <= 4 && !VOWELS.test(w) && !/^(hm+|sh+|pst|tck)$/.test(w)) { problems.push(`sesli harfsiz kelime: "${w}"`); break; }
    if (/(\p{L})\1{2,}/u.test(w)) { problems.push(`üç kez tekrarlanan harf: "${w}"`); break; }
  }
  return problems;
}

const TR_MARK = new Set(['ve', 'bir', 'bu', 'icin', 'ile', 'mi', 'mı', 'de', 'da', 'her', 'gibi', 'daha', 'çok', 'olarak', 'ne', 'siz']);
const EN_MARK = new Set(['the', 'and', 'is', 'of', 'to', 'in', 'that', 'for', 'with', 'are', 'it', 'you', 'this', 'do', 'does', 'or', 'not', 'always', 'can', 'be', 'was', 'what', 'why', 'how', 'open', 'stay']);
function langOfText(text) {
  const w = String(text).toLowerCase().split(/[^\p{L}]+/u).filter(Boolean);
  const tr = w.filter((x) => TR_MARK.has(x)).length + (/[çğıöşü]/i.test(text) ? 1 : 0);
  const en = w.filter((x) => EN_MARK.has(x)).length;
  return en > tr ? 'en' : tr > en ? 'tr' : null;
}

function acceptFix(orig, fixed, language, topic = '') {
  if (typeof fixed !== 'string') return 'düzeltme metni yok';
  const text = fixed.trim().replace(/\s+/g, ' ');
  if (!isFullSentence(text)) return 'düzeltme tam cümle değil';
  const w = wordCount(orig);
  const lo = Math.floor(w * (1 - WORD_TOLERANCE));
  const hi = Math.ceil(w * (1 + WORD_TOLERANCE));
  if (wordCount(text) < lo || wordCount(text) > hi) return `düzeltme uzunluğu uygun değil (${wordCount(text)} kelime, ${lo}-${hi} beklenir)`;
  const a = langOfText(orig);
  const b = langOfText(text);
  if (a && b && a !== b) return 'düzeltme dili farklı';
  const lost = lostTopicWords(orig, text, topic);
  if (lost.length) return `düzeltme kullanıcının konusundaki kelimeyi değiştiriyor: ${lost.join(', ')}`;
  if (text === String(orig).trim()) return 'düzeltme metni değiştirmiyor';
  return null;
}

// Job 23: a scene whose narration is (nearly) a brief point word for word. The points are AI-written too and their
// slips ("göte girme şemsiyeler", "Kapanık mekanizma") went straight into the video. Only brief lines of at least
// COPY_MIN_WORDS words count (headers such as "Anlatılacak noktalar:" never match); shared words / the shorter text.
const COPY_SHARE = 0.8;
const COPY_MIN_WORDS = 5;
const wordSet = (t) => new Set(String(t || '').toLocaleLowerCase('tr').replace(/[^\p{L}\p{N}\s]/gu, ' ').split(/\s+/).filter(Boolean));
function copiedFromBrief(text, brief) {
  const a = wordSet(text);
  if (!a.size || !brief) return false;
  return String(brief).split('\n').some((line) => {
    const b = wordSet(line.replace(/^\s*[-*•]\s*/, ''));
    if (b.size < COPY_MIN_WORDS) return false;
    let n = 0;
    for (const w of a) if (b.has(w)) n++;
    return n / Math.min(a.size, b.size) >= COPY_SHARE; // a few words added or dropped still count as a copy
  });
}

const REVIEW_PROMPT = (language) => [
  `Sen ${language === 'en' ? 'İngilizce' : 'Türkçe'} eğitici video anlatım metinlerinin yazım ve anlam denetçisisin.`,
  'Her sahnenin anlatım metnini yazım hatası, anlamsız/uydurma kelime ve anlam bütünlüğü (konuyla ilgisiz ya da boş cümle) bakımından denetle.',
  'YALNIZCA gerçekten sorunlu sahneleri döndür. Sorun yoksa boş liste döndür. Üslubu veya doğru cümleleri değiştirme.',
  'Video konusu ve başlığı KULLANICININ konusudur: içindeki kelimeler/ifadeler (argo, şaka, bilinçli garip ya da komik olanlar dahil) yazım hatası sayılmaz, olduğu gibi korunmalı; anlatımda geçiyorsa değiştirme, "düzeltme".',
  'Konu argo ya da şaka olsa bile metni "temizlemeye" çalışma; yalnızca yazım hatası, anlamsız kelime ve bozuk dil bilgisini düzelt, içeriği ve üslubu değiştirme.',
  'Düzeltme: aynı dilde, tam cümle, kelime sayısı orijinalin ±%20 aralığında, aynı anlam ve konu.',
  '[kopya] işaretli sahneler konu açıklamasındaki maddeyi kelimesi kelimesine tekrarlıyor: bunları hata olmasa da döndür ve aynı anlamı kendi cümlelerinle, doğal ve anlamlı biçimde yeniden yaz; maddedeki yazım ya da anlam hatasını taşıma (konunun kendi kelimeleri yine korunur).',
  'Yanıtın yalnızca şu JSON olsun: {"scenes": [{"index": <sahne numarası>, "problem": "kısa açıklama", "fixed": "düzeltilmiş metin"}]}',
].join('\n');

function reviewMessages(script, { topic, language, flagged, copied = new Set() }) {
  const user = [
    topic ? `Video konusu (kullanıcının yazdığı, olduğu gibi korunmalı): ${topic}` : `Video başlığı (olduğu gibi korunmalı): ${script.title || ''}`,
    'Sahneler:',
    ...script.scenes.map((s, i) => `${i + 1}. ${s.text}${flagged.has(i) ? `   [ön denetim şüphesi: ${flagged.get(i).join('; ')}]` : ''}${copied.has(i) ? '   [kopya: konu açıklamasından aynen alınmış, kendi cümlenle yeniden yaz]' : ''}`),
  ].join('\n');
  return [{ role: 'system', content: REVIEW_PROMPT(language) }, { role: 'user', content: user }];
}

const short = (t) => (String(t).length > 50 ? `${String(t).slice(0, 50)}…` : String(t));

// → { script, changed: [1 tabanlı sahne no], warnings: [], called: bool, copied, rewriteCalled }
// En fazla 2 yapay zekâ çağrısı: denetim + (kopya kaldıysa) yeniden yazım.
async function reviewNarration(script, { chat, requestJson = defaultRequestJson, language = 'tr', topic = '', brief = '', log = console, timeoutMs = REVIEW_TIMEOUT_MS } = {}) {
  const warnings = [];
  const flagged = new Map();
  script.scenes.forEach((s, i) => { const p = preCheck(s.text, language); if (p.length) flagged.set(i, p); });
  const copied = new Set(script.scenes.map((s, i) => (copiedFromBrief(s.text, brief) ? i : -1)).filter((i) => i >= 0));
  const out = { script, changed: [], warnings, called: false, copied: [...copied].map((i) => i + 1) };
  const msgs = reviewMessages(script, { topic, language, flagged, copied });
  let list;
  try {
    out.called = true;
    let timer;
    const timeout = new Promise((_, rej) => { timer = setTimeout(() => rej(new Error('zaman aşımı')), timeoutMs); if (timer.unref) timer.unref(); });
    // maxAttempts: 1 → en fazla 1 yapay zekâ çağrısı
    const r = await Promise.race([
      requestJson(msgs, (o) => ({ list: Array.isArray(o && o.scenes) ? o.scenes : [] }), { chat, log, maxAttempts: 1 }),
      timeout,
    ]).finally(() => clearTimeout(timer));
    list = r.list;
  } catch (e) {
    log.warn?.(`[denetim] anlatım denetimi yapılamadı: ${e.message}`);
    warnings.push(`Metin denetimi yapılamadı (${e.message}); metin olduğu gibi kullanıldı.`);
    for (const [i, p] of flagged) warnings.push(`${i + 1}. sahne metni şüpheli (${p.join('; ')}): "${short(script.scenes[i].text)}"`);
    return out;
  }
  const byIndex = new Map();
  for (const x of list) { const i = Number(x && x.index) - 1; if (Number.isInteger(i) && i >= 0 && i < script.scenes.length && !byIndex.has(i)) byIndex.set(i, x); }
  const scenes = script.scenes.map((s, i) => {
    const x = byIndex.get(i);
    if (!x) return s;
    const why = acceptFix(s.text, x.fixed, language, [topic, script.title].filter(Boolean).join(' '));
    if (why === 'düzeltme metni değiştirmiyor') return s; // model echoed a fine sentence back: not a problem
    if (why) {
      warnings.push(`${i + 1}. sahne metni sorunlu görünüyor (${String(x.problem || 'sorun').slice(0, 80)}) ama otomatik düzeltme kabul edilmedi (${why}): "${short(s.text)}"`);
      return s;
    }
    out.changed.push(i + 1);
    warnings.push(`${i + 1}. sahne metni düzeltildi (${String(x.problem || 'yazım/anlam').slice(0, 80)}): "${short(s.text)}" → "${short(x.fixed)}"`);
    return { ...s, text: String(x.fixed).trim().replace(/\s+/g, ' ') };
  });
  // Yapay zekâ yakalamadığı ama ön denetimin işaretlediği sahneler yalnızca uyarı olur
  for (const [i, p] of flagged) if (!byIndex.has(i)) warnings.push(`${i + 1}. sahne metni şüpheli (${p.join('; ')}): "${short(script.scenes[i].text)}"`);
  out.script = { ...script, scenes };
  await rewriteCopies(out, { chat, requestJson, language, topic, brief, log, timeoutMs });
  return out;
}

// Job 23b: the review model leaves correct-but-copied sentences alone, so scenes still copied after the review get
// one dedicated rewrite call (only those scenes). A rewrite is kept only if acceptFix passes AND it is no longer a copy.
const REWRITE_PROMPT = (language) => [
  `Sen ${language === 'en' ? 'İngilizce' : 'Türkçe'} eğitici video anlatım metni yazarısın.`,
  'Aşağıdaki sahne cümleleri konu açıklamasındaki maddelerle neredeyse aynı. Her birini AYNI ANLAMDA ama farklı kelimeler ve farklı cümle yapısıyla yeniden yaz.',
  'ANLAM AYNEN KORUNMALI: olumlu cümleyi olumsuz, "önlemek" gibi bir amacı tersine çevirme; yeni bilgi ekleme, bilgi çıkarma.',
  'Kelimeleri yalnızca sıralamasını değiştirerek tekrar etme; eş anlamlı kelimeler ve izleyiciye hitap eden doğal konuşma dili kullan (ör. "Kapanık mekanizma şemsiyeyi çökmekten korur." → "Şemsiyenin çökmesini engelleyen özel bir kilit düzeneği var.").',
  'Uydurma ya da yanlış terim varsa (ör. "kapanık mekanizma") doğru, anlaşılır karşılığını kullan.',
  'Video konusundaki kelimeler kullanıcınındır: geçiyorsa aynen koru.',
  'Her sahne için 2 farklı seçenek yaz. Her seçenek tam cümle, orijinale yakın uzunlukta (en fazla 2-3 kelime fark) ve aynı dilde olsun.',
  'Yanıtın yalnızca şu JSON olsun: {"scenes": [{"index": <sahne numarası>, "options": ["seçenek 1", "seçenek 2"]}]}',
].join('\n');

// Rewrites may differ in length a little more than review fixes: short sentences cannot be re-phrased within ±20%.
function acceptRewrite(orig, text, language, topic, brief) {
  if (typeof text !== 'string') return 'metin yok';
  const why = acceptFix(orig, text, language, topic);
  if (why && !/uzunluğu/.test(why)) return why;
  if (why) {
    const w = wordCount(orig); const n = wordCount(text);
    if (Math.abs(n - w) > Math.max(2, Math.ceil(w * WORD_TOLERANCE))) return why;
  }
  if (copiedFromBrief(text, brief)) return 'yeni metin hâlâ kopya';
  return null;
}

async function rewriteCopies(out, { chat, requestJson, language, topic, brief, log, timeoutMs }) {
  if (!brief) return;
  const scenes = out.script.scenes;
  const still = scenes.map((s, i) => (copiedFromBrief(s.text, brief) ? i : -1)).filter((i) => i >= 0);
  if (!still.length) return;
  const user = [
    topic ? `Video konusu (olduğu gibi korunmalı): ${topic}` : `Video başlığı: ${out.script.title || ''}`,
    'Yeniden yazılacak sahneler:',
    ...still.map((i) => `${i + 1}. ${scenes[i].text}`),
  ].join('\n');
  let list;
  try {
    let timer;
    const timeout = new Promise((_, rej) => { timer = setTimeout(() => rej(new Error('zaman aşımı')), timeoutMs); if (timer.unref) timer.unref(); });
    const r = await Promise.race([
      requestJson([{ role: 'system', content: REWRITE_PROMPT(language) }, { role: 'user', content: user }],
        (o) => ({ list: Array.isArray(o && o.scenes) ? o.scenes : [] }), { chat, log, maxAttempts: 1 }),
      timeout,
    ]).finally(() => clearTimeout(timer));
    list = r.list;
  } catch (e) {
    log.warn?.(`[denetim] kopya yeniden yazımı yapılamadı: ${e.message}`);
    out.warnings.push(`Konu açıklamasından kopya ${still.length} sahne yeniden yazılamadı (${e.message}).`);
    return;
  }
  out.rewriteCalled = true;
  const byIndex = new Map();
  for (const x of list) { const i = Number(x && x.index) - 1; if (still.includes(i) && !byIndex.has(i)) byIndex.set(i, x); }
  const next = scenes.map((s, i) => {
    if (!still.includes(i)) return s;
    const x = byIndex.get(i);
    const opts = !x ? [] : [...(Array.isArray(x.options) ? x.options : []), x.fixed].filter((o) => typeof o === 'string');
    const tpc = [topic, out.script.title].filter(Boolean).join(' ');
    let why = opts.length ? null : 'yanıt yok';
    let text = null;
    for (const o of opts) {
      const w = acceptRewrite(s.text, o.trim().replace(/\s+/g, ' '), language, tpc, brief);
      if (!w) { text = o.trim().replace(/\s+/g, ' '); break; }
      why = why || w;
    }
    if (!text) { out.warnings.push(`${i + 1}. sahne konu açıklamasından kopya kaldı (${why}): "${short(s.text)}"`); return s; }
    if (!out.changed.includes(i + 1)) out.changed.push(i + 1);
    out.warnings.push(`${i + 1}. sahne kendi cümleleriyle yeniden yazıldı: "${short(s.text)}" → "${short(text)}"`);
    return { ...s, text };
  });
  out.changed.sort((a, b) => a - b);
  out.script = { ...out.script, scenes: next };
}

module.exports = { reviewNarration, preCheck, acceptFix, copiedFromBrief, REVIEW_TIMEOUT_MS };
