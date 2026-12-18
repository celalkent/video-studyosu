// Otomatik efektler: katalog, senaryodan kural tabanlı efekt çıkarma, yapay zekâ önerilerini doğrulama,
// yoğunluk sınırları ve kelimeye zamanlama. Saf fonksiyonlar (CommonJS): sunucu, Remotion ve testler aynı kodu kullanır.
//
// Efekt işareti (cue): { id, scene, effect, word?, text?, value?, icon?, source: 'rule'|'ai', sfx? }
//   effect  katalogdaki görsel efekt kimliği (EFFECTS) ya da "sfx:<etiket>" (yalnız ses)
//   word    sahne metninde efektin başlayacağı kelime (yoksa sahnenin konuşma başlangıcı)
//   sfx     görsel efektle birlikte çalacak ses (eşleme tablosundan; yoğunluk "az" ise yalnız olay sesleri)
// Zamanlama (resolveCues): kelimenin seslendirmedeki başlangıcı → kare; süre efektin türünden gelir.

// --- Katalog -------------------------------------------------------------------------------------
// kind: 'ambient' (sahne boyunca, kelimeden sahne sonuna) | 'event' (kısa, kelime anında)
// playful: yetişkin kitlede kullanılmaz (ciddi anlatımda dikkat dağıtır)
const EFFECTS = {
  rain: { kind: 'ambient', layer: 'particles', sfx: 'rain', desc: 'yağmur damlaları' },
  snow: { kind: 'ambient', layer: 'particles', sfx: 'wind', desc: 'kar taneleri' },
  leaves: { kind: 'ambient', layer: 'particles', sfx: 'wind', desc: 'uçuşan yapraklar' },
  stars: { kind: 'ambient', layer: 'particles', sfx: 'space', desc: 'parıldayan yıldızlar (uzay, gece)' },
  bubbles: { kind: 'ambient', layer: 'particles', sfx: 'bubbles', desc: 'yükselen kabarcıklar (su altı)' },
  embers: { kind: 'ambient', layer: 'particles', sfx: 'fire', desc: 'kıvılcımlar (ateş, yanardağ)' },
  dust: { kind: 'ambient', layer: 'particles', sfx: null, desc: 'havada süzülen toz (çöl, eski yerler)' },
  sparkles: { kind: 'event', layer: 'particles', sfx: 'sparkle', seconds: 1.6, playful: true, desc: 'büyülü pırıltı' },
  confetti: { kind: 'event', layer: 'particles', sfx: 'applause', seconds: 2.2, playful: true, desc: 'konfeti (kutlama, başarı)' },
  word_pop: { kind: 'event', layer: 'overlay', sfx: 'pop', seconds: 1.5, desc: 'önemli kelime ekranda büyükçe belirir (text: en çok 3 kelime)' },
  counter: { kind: 'event', layer: 'overlay', sfx: 'tick', seconds: 1.8, desc: 'sayı sıfırdan sayarak belirir (value: sayı)' },
  icon: { kind: 'event', layer: 'overlay', sfx: null, seconds: 1.5, desc: 'simge belirir (icon: check|cross|question|idea|heart|star|warning)' },
  zoom_punch: { kind: 'event', layer: 'camera', sfx: 'impact', seconds: 0.7, desc: 'vurgu anında hızlı yakınlaşma' },
  shake: { kind: 'event', layer: 'camera', sfx: 'impact', seconds: 0.6, desc: 'ekran sarsıntısı (patlama, deprem, çarpışma)' },
  flash: { kind: 'event', layer: 'overlay', sfx: 'shutter', seconds: 0.35, desc: 'beyaz parlama (şimşek, fotoğraf)' },
  light_burst: { kind: 'event', layer: 'overlay', sfx: 'sparkle', seconds: 1.3, desc: 'ışık patlaması (keşif, aydınlanma anı)' },
  swipe: { kind: 'event', layer: 'overlay', sfx: 'whoosh', seconds: 0.55, desc: 'sahne geçişinde hızlı perde (yalnız sahne başında)' },
};
const ICONS = { check: 'correct', cross: 'wrong', question: 'pop', idea: 'ding', heart: 'pop', star: 'sparkle', warning: 'ding' };

// Ses etiketleri (tools/sfx_gen.py GENERATORS ile aynı): olay sesleri kısa, doku sesleri sahne boyunca
const SFX_EVENTS = ['whoosh', 'click', 'bell', 'pop', 'ding', 'correct', 'wrong', 'sparkle', 'riser', 'impact', 'shutter', 'drumroll', 'splash', 'typing'];
const SFX_TEXTURES = ['heartbeat', 'rain', 'tick', 'thunder', 'wind', 'waves', 'bubbles', 'fire', 'applause', 'space', 'birds'];
const SFX_SECONDS = { whoosh: 0.8, click: 0.2, bell: 1.5, pop: 0.3, ding: 1.2, correct: 0.8, wrong: 0.8, sparkle: 1.2, riser: 2.0, impact: 1.2, shutter: 0.3, drumroll: 1.8, splash: 1.0, typing: 1.5 };
const isSfx = (tag) => SFX_EVENTS.includes(tag) || SFX_TEXTURES.includes(tag);

// Yoğunluk: sahne başına görsel efekt, video başına toplam (sahne sayısına göre), eşleşen ses
const LEVELS = {
  off: { perScene: 0, perVideo: 0, pairSfx: false },
  az: { perScene: 1, perVideo: 0.6, pairSfx: 'events', swipes: 0 },
  normal: { perScene: 2, perVideo: 1.2, pairSfx: true, swipes: 3 },
  cok: { perScene: 3, perVideo: 2, pairSfx: true, swipes: 5 },
};
const LEVEL_IDS = Object.keys(LEVELS);
const DEFAULT_LEVEL = 'normal';
const normLevel = (l) => (LEVEL_IDS.includes(l) ? l : DEFAULT_LEVEL);

// --- Metin yardımcıları --------------------------------------------------------------------------
const lower = (s) => String(s || '').toLocaleLowerCase('tr');
const fold = (s) => lower(s).normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/ı/g, 'i');
const words = (text) => String(text || '').split(/\s+/).filter(Boolean);
const bare = (w) => fold(w).replace(/[^\p{L}\p{N}%]/gu, '');

// Sahne metninde kökü (ön ek) eşleşen ilk kelimenin dizini; yoksa -1
function findWord(text, stems) {
  const ws = words(text).map(bare);
  for (let i = 0; i < ws.length; i++) for (const st of stems) if (st.includes(' ') ? false : ws[i].startsWith(st)) return i;
  // iki kelimelik kökler ("gok gurultusu")
  for (const st of stems.filter((x) => x.includes(' '))) {
    const parts = st.split(' ');
    for (let i = 0; i + parts.length <= ws.length; i++) if (parts.every((p, k) => ws[i + k].startsWith(p))) return i;
  }
  return -1;
}

// --- Kurallar (kesin eşleşmeler) -----------------------------------------------------------------
// stems: katlanmış (aksansız, küçük harf) kök listesi, TR + EN
const RULES = [
  { stems: ['yagmur', 'yagis', 'rain'], effect: 'rain' },
  { stems: ['kar ', 'kar,', 'kartane', 'kar yag', 'snow'], effect: 'snow' },
  { stems: ['sonbahar', 'yaprak', 'autumn', 'leaves', 'leaf'], effect: 'leaves' },
  { stems: ['uzay', 'galaksi', 'gezegen', 'yildiz', 'astronot', 'space', 'galaxy', 'planet', 'star', 'astronaut'], effect: 'stars' },
  { stems: ['su alti', 'kabarcik', 'denizalti', 'underwater', 'bubble'], effect: 'bubbles' },
  { stems: ['atesi', 'ates ', 'alev', 'yanardag', 'volkan', 'lav', 'fire', 'flame', 'volcano', 'lava'], effect: 'embers' },
  { stems: ['col', 'kum firtina', 'piramit', 'desert', 'pyramid'], effect: 'dust' },
  { stems: ['simsek', 'yildirim', 'gok gurult', 'lightning', 'thunder'], effect: 'flash', sfx: 'thunder' },
  { stems: ['fotograf', 'kamera', 'photo', 'camera'], effect: 'flash' },
  { stems: ['patla', 'deprem', 'carpis', 'carpt', 'explo', 'earthquake', 'crash'], effect: 'shake' },
  { stems: ['tebrik', 'kutla', 'basardi', 'basari', 'congrat', 'celebrat'], effect: 'confetti' },
  { stems: ['sihir', 'buyu', 'mucize', 'magic', 'miracle'], effect: 'sparkles' },
  { stems: ['fikir', 'bulus', 'icat', 'kesfet', 'idea', 'invent', 'discover'], effect: 'icon', icon: 'idea' },
  { stems: ['yanlis', 'hata', 'wrong', 'mistake'], effect: 'icon', icon: 'cross' },
  { stems: ['dikkat', 'tehlike', 'uyari', 'warning', 'danger'], effect: 'icon', icon: 'warning' },
  // yalnız ses
  { stems: ['dalga', 'okyanus', 'deniz', 'sahil', 'wave', 'ocean', 'sea', 'beach'], effect: 'sfx:waves' },
  { stems: ['ruzgar', 'firtina', 'wind', 'storm'], effect: 'sfx:wind' },
  { stems: ['kus', 'orman', 'bird', 'forest'], effect: 'sfx:birds' },
  { stems: ['kalp at', 'nabiz', 'heartbeat', 'pulse'], effect: 'sfx:heartbeat' },
  { stems: ['saat', 'zaman', 'dakika', 'clock', 'minute'], effect: 'sfx:tick' },
  { stems: ['klavye', 'bilgisayar', 'keyboard', 'computer'], effect: 'sfx:typing' },
  { stems: ['sicra', 'dalis', 'splash', 'dive'], effect: 'sfx:splash' },
];

// Sayı: rakamla yazılmış, 10 ve üstü (yüzde dahil); yıl gibi duran 1000-2100 arası birimsiz sayılar atlanır
// Sayının ardından gelen birim (ekli hâli de: "metreye", "kilometrelerce"): sayaçta sayının yanında yazılır.
// Uzundan kısaya sıralı (kilometre, metreden önce denenir). [katlanmış kök, gösterilen]
const UNITS = [
  ['kilometre', 'km'], ['santimetre', 'cm'], ['milimetre', 'mm'], ['metre', 'metre'], ['km', 'km'],
  ['kilogram', 'kg'], ['kg', 'kg'], ['gram', 'gram'], ['ton', 'ton'], ['litre', 'litre'],
  ['derece', 'derece'], ['isik yil', 'ışık yılı'], ['saniye', 'saniye'], ['dakika', 'dakika'], ['saat', 'saat'],
  ['gun', 'gün'], ['hafta', 'hafta'], ['yil', 'yıl'], ['kat', 'kat'], ['kez', 'kez'], ['kere', 'kez'], ['tur', 'tür'],
  ['kalori', 'kalori'], ['volt', 'volt'], ['watt', 'watt'], ['hertz', 'hertz'], ['desibel', 'desibel'],
  ['kilometers', 'km'], ['kilometer', 'km'], ['meters', 'meters'], ['meter', 'meters'], ['miles', 'miles'], ['kilograms', 'kg'],
  ['liters', 'liters'], ['degrees', 'degrees'], ['seconds', 'seconds'], ['minutes', 'minutes'], ['hours', 'hours'],
  ['days', 'days'], ['years', 'years'], ['light year', 'light years'], ['times', 'times'], ['species', 'species'],
];
function unitAfter(ws, i) {
  const a = bare(ws[i + 1] || '');
  const ab = `${a} ${bare(ws[i + 2] || '')}`;
  for (const [st, show] of UNITS) {
    if (st.includes(' ') ? ab.startsWith(st) : a.startsWith(st) && (st.length >= 3 || a === st)) {
      // "kat" "katı" (sıfat) ile, "tur" "turuncu" ile karışmasın: kısa köklerde kelime kısa olmalı
      if (st.length <= 4 && a.length > st.length + 3) continue;
      return show;
    }
  }
  return '';
}

// Yazıyla sayı ("on iki milyon", "yirmi bin", "üç yüz kırk"): senarist seslendirme için sayıları yazıyla yazar.
const NUM_WORDS = {
  bir: 1, iki: 2, 'üç': 3, 'dört': 4, 'beş': 5, 'altı': 6, yedi: 7, sekiz: 8, dokuz: 9,
  on: 10, yirmi: 20, otuz: 30, 'kırk': 40, elli: 50, 'altmış': 60, 'yetmiş': 70, seksen: 80, doksan: 90,
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, twelve: 12, twenty: 20, thirty: 30, forty: 40, fifty: 50, hundred: 0,
};
const NUM_SCALES = { 'yüz': 100, bin: 1e3, milyon: 1e6, milyar: 1e9, hundred: 100, thousand: 1e3, million: 1e6, billion: 1e9 };
const lowerWord = (w) => String(w || '').toLocaleLowerCase('tr').replace(/[^\p{L}]/gu, '');
// "on", "yüz", "bin" tek başına başka anlam taşır (ön, yüz/yüzmek, binmek): yalnızken ardından birim gelmeli
const AMBIGUOUS = new Set(['on', 'yüz', 'bin', 'one']);
function wordNumber(ws, i) {
  // "milyon"/"milyar" sayı başlatamaz ("3 milyon" rakam yolunda ele alınır)
  if (['milyon', 'milyar', 'million', 'billion'].includes(lowerWord(ws[i]))) return null;
  let total = 0;
  let cur = 0;
  let n = 0;
  for (let j = i; j < ws.length; j++) {
    const w = lowerWord(ws[j]);
    if (w in NUM_SCALES) {
      const sc = NUM_SCALES[w];
      if (sc === 100) cur = (cur || 1) * 100;
      else { total += (cur || 1) * sc; cur = 0; }
    } else if (w in NUM_WORDS && w !== 'hundred') {
      cur += NUM_WORDS[w];
    } else break;
    n++;
    if (/[,.;:!?]$/.test(ws[j])) break; // noktalama sayının sonu
  }
  if (!n) return null;
  return { value: total + cur, len: n, word: lowerWord(ws[i]) };
}

const MONTHS = /^(ocak|subat|mart|nisan|mayis|haziran|temmuz|agustos|eylul|ekim|kasim|aralik|january|february|march|april|may|june|july|august|september|october|november|december)/;

function findNumber(text) {
  const ws = words(text);
  for (let i = 0; i < ws.length; i++) {
    const wn = /\d/.test(ws[i]) ? null : wordNumber(ws, i);
    if (wn) {
      const last = i + wn.len - 1;
      const scale = lowerWord(ws[last]);
      const big = ['milyon', 'milyar', 'million', 'billion'].includes(scale);
      const measure = /[,.;:!?]$/.test(ws[last]) ? '' : unitAfter(ws, last);
      const ok = wn.value >= 10 && wn.value <= 1e12 && !(wn.len === 1 && AMBIGUOUS.has(wn.word) && !measure);
      // yıl: birimsiz ya da "yılında" ile gelen 1000-2100 arası sayı
      const year = wn.value >= 1000 && wn.value <= 2100 && !big && (!measure || measure === 'yıl' || measure === 'years');
      if (ok && !year) {
        // "on iki milyon" sayaçta 12 milyon olarak sayılır (12.000.000 yerine), ölçek birimin önüne yazılır
        if (big) {
          const sc = NUM_SCALES[scale];
          return { index: i, value: Math.round(wn.value / sc), prefix: '', suffix: [scale, measure].filter(Boolean).join(' ') };
        }
        return { index: i, value: wn.value, prefix: '', suffix: measure };
      }
      i = last;
      continue;
    }
    const m = ws[i].match(/^%?(\d{1,3}(?:[.,]\d{3})+|\d+)(?:[.,](\d+))?%?/);
    if (!m) continue;
    const n = Number(m[1].replace(/[.,]/g, ''));
    const pct = ws[i].includes('%');
    if (!Number.isFinite(n) || n < 10 || n > 1e9) continue;
    const next = bare(ws[i + 1] || '');
    const unit = /^(bin|milyon|milyar|thousand|million|billion)/.test(next) ? next.replace(/[^a-z]/g, '') : '';
    // Tarih: "15 Ağustos", "3 March" gibi gün + ay adı sayaç değildir
    if (MONTHS.test(bare(ws[i + 1] || ''))) continue;
    const measure = unit ? '' : unitAfter(ws, i);
    // yıl: "1923 yılında" gibi; birimli ölçü ("1500 metre") yıl sayılmaz
    if (!pct && !unit && (!measure || measure === 'yıl' || measure === 'years') && n >= 1000 && n <= 2100) continue;
    const suffix = pct && !ws[i].startsWith('%') ? '%' : unit ? words(text)[i + 1].replace(/[^\p{L}]/gu, '') : measure;
    return { index: i, value: n, prefix: pct && ws[i].startsWith('%') ? '%' : '', suffix };
  }
  return null;
}

/** Kural tabanlı efektler: her sahnede eşleşen kurallar (sırayla), sayı → sayaç, soru → soru simgesi,
 *  mekân değişimi → geçiş perdesi. Sonuç sınırlanmamış adaylardır (mergeCues sınırlar). */
function ruleCues(scenes) {
  const out = [];
  let questions = 0;
  const counted = new Set();
  (scenes || []).forEach((s, i) => {
    const text = s.text || s.narration || '';
    // Anlatım şablonu vuruşları (src/templates.js alanları): açılış kancasında yükselen gerilim, dosya açılışında
    // tarih/yer yazılırken daktilo, belge damgasında vuruş. Az ama yerinde: her kesmeye ses konmaz.
    if (s.segment === 'kanca' && i === 0) out.push({ scene: i, effect: 'sfx:riser', word: 0, source: 'template' });
    if (s.caption) out.push({ scene: i, effect: 'sfx:typing', word: 0, source: 'template' });
    if (s.graphic && s.graphic.function === 'belge') out.push({ scene: i, effect: 'sfx:impact', word: Math.max(0, words(text).length - 1), source: 'template' });
    for (const r of RULES) {
      const w = findWord(text, r.stems);
      if (w < 0) continue;
      const cue = { scene: i, effect: r.effect, word: w, source: 'rule' };
      if (r.icon) cue.icon = r.icon;
      if (r.sfx) cue.sfx = r.sfx;
      out.push(cue);
    }
    const num = findNumber(text);
    // Aynı sayı (ör. diyalogda tekrarlanan "on iki") ikinci kez sayılmaz
    const numKey = num && `${num.prefix}${num.value}${num.suffix}`;
    if (num && !counted.has(numKey)) {
      counted.add(numKey);
      out.push({ scene: i, effect: 'counter', word: num.index, value: num.value, prefix: num.prefix, suffix: num.suffix, source: 'rule' });
    }
    if (/\?\s*$/.test(text.trim()) && questions < 1) { // ilk soru (genelde açılış merakı)
      questions++;
      out.push({ scene: i, effect: 'icon', icon: 'question', word: words(text).length - 1, source: 'rule' });
    }
    const prev = i > 0 ? scenes[i - 1] : null;
    const locId = (x) => (x && x.location && x.location.id) || null;
    if (prev && locId(s) && locId(prev) && locId(s) !== locId(prev)) out.push({ scene: i, effect: 'swipe', word: 0, source: 'rule', transition: true });
  });
  return out;
}

// --- Yapay zekâ önerilerini doğrulama -----------------------------------------------------------
// Yapay zekâ yalnızca vurgu efektleri önerir. Hava/ortam (yağmur, kar...), sarsıntı, parlama, konfeti ve sayaç
// metindeki kesin kelimelere bağlıdır (kurallar): küçük modeller bunları anlamsız yerlere koyuyordu.
const AI_EFFECTS = ['word_pop', 'icon', 'light_burst', 'zoom_punch', 'sparkles'];
/** raw: [{ scene (1'den), effect, word?, text?, value?, icon? }] → geçerli işaretler; geçersizler atılır */
function cleanAiCues(raw, scenes) {
  const out = [];
  for (const r of Array.isArray(raw) ? raw : []) {
    if (!r || typeof r !== 'object') continue;
    const i = Number(r.scene) - 1;
    if (!Number.isInteger(i) || !scenes[i]) continue;
    const effect = String(r.effect || '').trim().toLowerCase();
    if (!AI_EFFECTS.includes(effect)) continue;
    const text = scenes[i].text || scenes[i].narration || '';
    let word = -1;
    if (r.word) { const w = bare(r.word); word = w ? words(text).findIndex((x) => bare(x).startsWith(w.slice(0, Math.max(3, w.length - 2)))) : -1; }
    const cue = { scene: i, effect, word: word >= 0 ? word : 0, source: 'ai' };
    if (effect === 'word_pop') {
      const t = String(r.text || r.word || '').replace(/[^\p{L}\p{N}%' -]/gu, '').trim();
      if (!t || words(t).length > 3 || t.length > 28) continue;
      // vurgu yazısı metinde geçen kelimelerden oluşmalı (uydurma başlık değil)
      const have = words(text).map(bare);
      if (!words(t).every((x) => { const b = bare(x); return b.length >= 2 && have.some((h) => h.startsWith(b.slice(0, Math.max(3, b.length - 3))) || b.startsWith(h.slice(0, Math.max(3, h.length - 3)))); })) continue;
      cue.text = t;
    }
    if (effect === 'icon') {
      if (!ICONS[r.icon]) continue;
      cue.icon = r.icon;
    }
    out.push(cue);
  }
  return out;
}

// --- Birleştirme ve sınırlar --------------------------------------------------------------------
const visualOf = (c) => !c.effect.startsWith('sfx:');
const keyOf = (c) => `${c.scene}|${c.effect}|${c.icon || ''}`;

/**
 * Kural + yapay zekâ adaylarını birleştirir ve yoğunluğa göre sınırlar.
 *  - aynı sahnede aynı efekt bir kez; sahne başına en çok bir sürekli (ambient) parçacık
 *  - yetişkin kitlede "playful" efektler atılır
 *  - kurallar önce gelir (kesin), sonra yapay zekâ; geçişler sınıra sayılmaz
 *  - pairSfx: görsel efektin eşleşen sesi eklenir ("events": yalnız olay sesleri)
 *  - yalnız-ses işaretleri: sahne başına en çok bir doku sesi; olay sesi sınırı görsel sınırla ortak
 */
function mergeCues(ruleList, aiList, { level = DEFAULT_LEVEL, audience = 'Herkes', sceneCount = 1 } = {}) {
  const L = LEVELS[normLevel(level)];
  if (!L.perScene) return [];
  const seen = new Set();
  const perScene = new Map();
  const texture = new Set();
  const ambient = new Set();
  let total = 0;
  let swipes = 0;
  const maxTotal = Math.max(1, Math.ceil(sceneCount * L.perVideo));
  const out = [];
  for (const c of [...ruleList, ...aiList]) {
    const k = keyOf(c);
    if (seen.has(k)) continue;
    const isTransition = c.effect === 'swipe';
    if (visualOf(c)) {
      const def = EFFECTS[c.effect];
      if (def.playful && audience === 'Yetişkin') continue;
      if (def.kind === 'ambient' && ambient.has(c.scene)) continue;
      if (!isTransition) {
        if ((perScene.get(c.scene) || 0) >= L.perScene || total >= maxTotal) continue;
        perScene.set(c.scene, (perScene.get(c.scene) || 0) + 1);
        total++;
      } else if (swipes >= (L.swipes || 0)) continue; // geçiş perdesi sınırlı (az: hiç)
      else swipes++;
      if (def.kind === 'ambient') ambient.add(c.scene);
      const cue = { ...c };
      let sfx = c.sfx || (c.effect === 'icon' ? ICONS[c.icon] : def.sfx);
      if (!L.pairSfx || !sfx || (L.pairSfx === 'events' && !SFX_EVENTS.includes(sfx))) sfx = null;
      if (sfx && SFX_TEXTURES.includes(sfx)) { if (texture.has(c.scene)) sfx = null; else texture.add(c.scene); }
      if (sfx) cue.sfx = sfx; else delete cue.sfx;
      out.push(cue);
    } else {
      const tag = c.effect.slice(4);
      if (SFX_TEXTURES.includes(tag)) {
        if (L.pairSfx !== true || texture.has(c.scene)) continue;
        texture.add(c.scene);
      } else if ((perScene.get(c.scene) || 0) >= L.perScene || total >= maxTotal) continue;
      else { perScene.set(c.scene, (perScene.get(c.scene) || 0) + 1); total++; }
      out.push({ ...c, sfx: tag });
    }
    seen.add(k);
  }
  out.sort((a, b) => a.scene - b.scene || (a.word || 0) - (b.word || 0));
  return out.map((c, n) => ({ ...c, id: `e${n + 1}` }));
}

// --- Zamanlama -----------------------------------------------------------------------------------
/**
 * İşaretleri karelere çevirir. timing: remotion/timeline çıktısı (scenes[], words[] video saniyesi).
 * Sürekli efekt: kelimeden sahne sonuna; olay: kelime anından kendi süresi kadar (sahne sonunu aşmaz,
 * en az 0,3 sn). Ses: doku sesi görselle aynı aralıkta; olay sesi kelime anında kendi süresinde.
 */
function resolveCues(cues, timing, fps = 30) {
  if (!timing || !timing.scenes) return [];
  const out = [];
  for (const c of cues || []) {
    const sc = timing.scenes[c.scene];
    if (!sc) continue;
    const sceneWords = (timing.words || []).filter((w) => w.scene === c.scene);
    const w = sceneWords[Math.min(Math.max(0, c.word || 0), Math.max(0, sceneWords.length - 1))];
    const start = c.effect === 'swipe' ? sc.startFrame : Math.max(sc.startFrame, Math.round(((w ? w.start : sc.speechStart) || 0) * fps));
    const end = sc.endFrame;
    const def = EFFECTS[c.effect];
    const isAmbient = def ? def.kind === 'ambient' : SFX_TEXTURES.includes(c.sfx);
    const seconds = def && def.seconds ? def.seconds : SFX_SECONDS[c.sfx] || 1;
    const from = Math.min(start, Math.max(sc.startFrame, end - Math.round(0.3 * fps)));
    const dur = isAmbient ? Math.max(1, end - from) : Math.max(Math.round(0.3 * fps), Math.min(Math.round(seconds * fps), end - from));
    const r = { ...c, from, dur };
    if (c.sfx) {
      const tex = SFX_TEXTURES.includes(c.sfx);
      r.sfxFrom = c.effect === 'swipe' ? Math.max(0, from - Math.round(0.15 * fps)) : from;
      r.sfxDur = tex ? Math.max(1, end - from) : Math.round((SFX_SECONDS[c.sfx] || 1) * fps);
    }
    out.push(r);
  }
  return out;
}

// Yapay zekâya verilen katalog metni (istem için)
function catalogText() {
  const vis = AI_EFFECTS.map((k) => `${k} (${EFFECTS[k].desc})`).join('; ');
  return { visuals: vis };
}

module.exports = {
  EFFECTS, ICONS, SFX_EVENTS, SFX_TEXTURES, SFX_SECONDS, LEVELS, LEVEL_IDS, DEFAULT_LEVEL,
  AI_EFFECTS, normLevel, isSfx, ruleCues, cleanAiCues, mergeCues, resolveCues, catalogText, findNumber, findWord,
};
