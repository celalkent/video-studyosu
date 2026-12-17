// Cümle yapısı kontrolü (seslendirme metni): her cümlede en az 6 kelime, bir yüklem ve bir özne var mı?
//
// ÖNEMLİ: Bu kesin bir dilbilgisi çözümlemesi DEĞİLDİR. Sözlük ve ek kalıplarına dayanan sezgisel (heuristic)
// bir kontroldür; amacı "Zıt kutuplar. Güçlü çekim." / "Opposites attract. Strong pull." gibi parçalı ifadeleri
// yakalayıp yapay zekâdan düzeltme istemektir. Yanlış pozitif ve yanlış negatif sonuçlar olabilir:
//  - Türkçe: yüklem, cümlenin son (soru ekinden önceki) kelimesindeki çekim/ek-fiil eklerinden tahmin edilir;
//    "-lar/-ler" ile biten çoğul bir isim geniş zaman gibi görünebilir. Özne, zamir listesi ya da yüklemden önce
//    durum eki taşımayan bir isim adayıyla tahmin edilir.
//  - İngilizce: yüklem, yaygın fiiller listesi ya da -s / -ed / -ing biçimleriyle tahmin edilir; "-s" ile biten
//    çoğul isimler fiil sanılabilir. Özne, zamir/belirleyici listesi ya da ilk fiilden önce gelen bir isim adayıyla
//    tahmin edilir; emir cümleleri ("Imagine ...") öznesiz sayılır.
// Bu yüzden kontrol senaryoyu reddetmez: başarısız cümleler için düzeltme istenir, olmazsa yalnızca uyarı verilir.

const MIN_WORDS = 6;
const MAX_WORDS = 18; // istemdeki öneri; kontrolde yalnızca bilgi olarak raporlanır

// Cümle sınırı: noktalama + boşluk + büyük harf/rakam/tırnak. "1. sahne", "3.5 metre" gibi sayılar bölünmez.
const sentencesOf = (t) => String(t || '').trim().split(/(?<=[.!?…]["'”»)]*)\s+(?=[\p{Lu}"'“«(¿¡])/u).map((x) => x.trim()).filter(Boolean);

// --- Türkçe ---------------------------------------------------------------------------------------
const TR_PRONOUNS = new Set(['ben', 'sen', 'o', 'biz', 'siz', 'onlar', 'bu', 'şu', 'bunlar', 'şunlar', 'kim', 'kimler', 'ne', 'neler', 'herkes', 'biri', 'birisi', 'kimse', 'hepimiz', 'hepsi', 'her', 'hangisi', 'bunların', 'insanlar', 'insan']);
const TR_COPULA_WORDS = new Set(['var', 'yok', 'değil', 'vardır', 'yoktur', 'değildir', 'vardı', 'yoktu', 'değildi', 'olur', 'olmaz', 'oldu', 'olacak', 'olabilir', 'olmalı', 'gerekir', 'gerekiyor', 'lazım']);
const TR_QUESTION = /^m[ıiuü](d[ıiuü]r|yd[ıiuü]|s[ıiuü]n|y[ıiuü]z|s[ıiuü]n[ıiuü]z)?$/;
const TR_FINITE = [
  /[ıiuü]?yor(um|sun|uz|sunuz|lar|du|muş|sa)?$/, // şimdiki zaman: geliyor, çekiyorlar
  /[dt][ıiuü](m|n|k|n[ıiuü]z|lar|ler)?$/, // görülen geçmiş: çekti, oldular (isimlerde yanlış pozitif olabilir)
  /m[ıiuü]ş(t[ıiuü]r|d[ıiuü]r|lar|ler|[ıiuü]m|[ıiuü]z|s[ıiuü]n|t[ıiuü])?$/, // öğrenilen geçmiş
  /y?[ae]c[ae][kğ]([ıi]m|[ıi]z|s[ıi]n|lar|ler|t[ıi]r|t[ıi])?$/, // gelecek zaman
  /([aeıiuü])r(lar|ler|[ıiuü]m|[ıiuü]z|s[ıiuü]n|s[ıiuü]n[ıiuü]z|d[ıiuü])?$/, // geniş zaman (çoğul isimler de uyabilir)
  /m[ae]z(lar|ler|d[ıi])?$/, // olumsuz geniş zaman
  /m[ae]l[ıi](d[ıi]r|y[ıi]z|s[ıi]n|yd[ıi])?$/, // gereklilik
  /[dt][ıiuü]r(lar|ler)?$/, // ek-fiil: önemlidir, kaynaktır
  /y?[dt][ıiuü]$/, // ek-fiil geçmiş: güzeldi, büyüktü
  /[ae]l[ıi]m$/, // istek (1. çoğul): bakalım
  /s[ıiuü]n(lar|ler)?$/, // emir / istek 3. kişi
];
// İsmin hâl ekleri: bu eklerle biten kelime özne olamaz (sezgisel)
const TR_CASE = /([dt][ae]n|[dt][ae]|n?[ıiuü]n|y?l[ae]|y?[ıiuü]|y[ae]|n[ae]|n[ıiuü])$/;
const TR_FILLER = new Set(['ve', 'ama', 'fakat', 'çünkü', 'peki', 'şimdi', 'bugün', 'çok', 'daha', 'en', 'gibi', 'için', 'ile', 'kadar', 'sonra', 'önce', 'bile', 'de', 'da', 'ki', 'hem', 'ya', 'veya', 'yani', 'işte', 'aslında', 'böylece', 'ayrıca', 'nasıl', 'neden', 'niçin', 'hiç', 'hep', 'artık', 'hâlâ', 'halen', 'birlikte', 'bir', 'iki', 'üç', 'tüm', 'bütün', 'her', 'bazı', 'birbirine', 'birbirini']);

const trWords = (s) => s.toLocaleLowerCase('tr').replace(/[^\p{L}\p{N}'’\s-]/gu, ' ').split(/\s+/).map((w) => w.replace(/['’].*$/, '')).filter(Boolean);

function checkTr(sentence) {
  const w = trWords(sentence);
  let p = w.length - 1;
  while (p > 0 && TR_QUESTION.test(w[p])) p -= 1; // "... çeker mi?" → yüklem "çeker"
  const last = w[p] || '';
  const hasVerb = TR_COPULA_WORDS.has(last) || TR_FINITE.some((re) => re.test(last));
  const before = w.slice(0, p);
  const hasSubject = w.some((x) => TR_PRONOUNS.has(x))
    || before.some((x) => !TR_FILLER.has(x) && x.length > 1 && (/(lar|ler)$/.test(x) || !TR_CASE.test(x)));
  return { words: w.length, hasVerb, hasSubject, predicate: hasVerb ? last : null };
}

// --- İngilizce ------------------------------------------------------------------------------------
const EN_PRONOUNS = new Set(['i', 'you', 'he', 'she', 'it', 'we', 'they', 'this', 'that', 'these', 'those', 'there', 'who', 'what', 'which', 'everyone', 'someone', 'nobody', 'everything', 'something', 'nothing', 'people', 'scientists']);
const EN_DETERMINERS = new Set(['the', 'a', 'an', 'each', 'every', 'some', 'many', 'most', 'all', 'both', 'our', 'your', 'their', 'its', 'his', 'her', 'my', 'two', 'three', 'one', 'several', 'no', 'any', 'such', 'another', 'other']);
const EN_VERBS = new Set(`is are was were be been being am has have had do does did can could will would shall should may might must
make makes made take takes took give gives gave get gets got go goes went come comes came see sees saw show shows showed shown
pull pulls pulled push pushes pushed move moves moved help helps helped use uses used need needs keep keeps kept turn turns turned
become becomes became begin begins began start starts started flow flows flowed pump pumps pumped beat beats form forms formed
build builds built carry carries carried cause causes caused create creates created contain contains depend depends find finds found
look looks looked mean means meant call calls called let lets seem seems seemed stay stays stayed work works worked happen happens happened
live lives lived grow grows grew change changes changed hold holds held bring brings brought attract attracts attracted repel repels repelled
erupt erupts erupted melt melts melted rise rises rose reach reaches reached travel travels traveled send sends sent spread spreads
explode explodes exploded release releases released produce produces produced allow allows allowed connect connects connected
stick sticks stuck point points pointed face faces faced meet meets met join joins joined lift lifts lifted drop drops dropped
fill fills filled leave leaves left enter enters entered open opens opened close closes closed squeeze squeezes squeezed
breathe breathes breathed feel feels felt know knows knew think thinks thought learn learns learned discover discovers discovered
explain explains explained tell tells told say says said ask asks asked answer answers answered try tries tried want wants wanted
lie lies lay sit sits sat stand stands stood run runs ran fall falls fell sink sinks sank float floats floated burn burns burned
cool cools cooled heat heats heated harden hardens hardened shape shapes shaped protect protects protected deliver delivers delivered
receive receives received return returns returned control controls controlled power powers powered measure measures measured
imagine imagines imagined picture pictures pictured notice notices noticed watch watches watched listen listens listened
remember remembers remembered consider considers considered`.split(/\s+/));
const EN_FUNCTION = new Set(['when', 'if', 'because', 'while', 'as', 'so', 'then', 'now', 'here', 'first', 'next', 'finally', 'and', 'but', 'or',
  'in', 'on', 'at', 'of', 'for', 'with', 'from', 'to', 'by', 'into', 'onto', 'inside', 'under', 'over', 'after', 'before', 'during', 'how', 'why', 'where',
  'very', 'also', 'just', 'even', 'still', 'only', 'today', 'together', 'strong', 'weak', 'deep', 'hot', 'cold', 'big', 'small', 'new', 'old']);

const enWords = (s) => s.toLowerCase().replace(/[^a-z0-9'\s-]/g, ' ').split(/\s+/).map((w) => w.replace(/'(s|re|ve|ll|d|m|t)$/, '')).filter(Boolean);
const EN_AUX = new Set(['is', 'are', 'was', 'were', 'be', 'been', 'am', 'has', 'have', 'had', 'do', 'does', 'did', 'can', 'could', 'will', 'would', 'shall', 'should', 'may', 'might', 'must']);
// -ing tek başına çekimli yüklem değildir ("magma slowly rising"): yalnızca önünde be/have yardımcı fiili varsa sayılır
const looksVerb = (w, i, all) => EN_VERBS.has(w)
  || /^[a-z]{3,}ed$/.test(w)
  || (/^[a-z]{3,}ing$/.test(w) && all.slice(0, i).some((x) => EN_AUX.has(x)))
  || (/^[a-z]{3,}s$/.test(w) && !/(ss|us|is|ous|ics)$/.test(w));

function checkEn(sentence) {
  const raw = String(sentence).toLowerCase();
  const w = enWords(sentence);
  const contraction = /\b(it|that|there|he|she|what|who)'s\b|\b(we|they|you)'re\b|n't\b/.test(raw);
  // Ana fiil: önce sözlükteki fiil; yoksa -s/-ed/(yardımcı fiilli) -ing biçimi. İlk kelime genelde öznedir.
  let vi = w.findIndex((x) => EN_VERBS.has(x));
  if (vi === -1) vi = w.findIndex((x, i) => i > 0 && looksVerb(x, i, w));
  const hasVerb = vi !== -1 || contraction;
  // Emir cümlesi ("Imagine holding ...", "Look at ..."): yalın fiille başlar ve öznesizdir
  const imperative = w.length > 0 && EN_VERBS.has(w[0]) && !EN_AUX.has(w[0]) && !/(s|ed)$/.test(w[0]);
  const before = vi === -1 ? w : w.slice(0, vi);
  const hasSubject = contraction || w.some((x) => EN_PRONOUNS.has(x))
    || (!imperative && (before.some((x) => EN_DETERMINERS.has(x)) || before.some((x) => !EN_FUNCTION.has(x) && !EN_VERBS.has(x) && x.length > 1)));
  return { words: w.length, hasVerb, hasSubject, predicate: vi !== -1 ? w[vi] : null };
}

/** Tek cümle: { text, words, hasVerb, hasSubject, ok, problems[] } */
function checkSentence(text, language = 'tr') {
  const r = language === 'en' ? checkEn(text) : checkTr(text);
  const problems = [];
  if (r.words < MIN_WORDS) problems.push(`${r.words} kelime (en az ${MIN_WORDS})`);
  if (!r.hasVerb) problems.push('yüklem bulunamadı');
  if (!r.hasSubject) problems.push('özne bulunamadı');
  return { text, ...r, long: r.words > MAX_WORDS, ok: problems.length === 0, problems };
}

/** Sahne listesi: her sahnenin cümleleri ve başarısız sahne indeksleri */
function checkScenes(scenes, language = 'tr') {
  const results = scenes.map((s, i) => ({ scene: i, sentences: sentencesOf(s.text).map((t) => checkSentence(t, language)) }));
  const failed = results.filter((r) => r.sentences.some((c) => !c.ok)).map((r) => r.scene);
  const failedSentences = results.reduce((a, r) => a + r.sentences.filter((c) => !c.ok).length, 0);
  return { results, failed, failedSentences, total: results.reduce((a, r) => a + r.sentences.length, 0) };
}

module.exports = { checkSentence, checkScenes, sentencesOf, MIN_WORDS, MAX_WORDS };
