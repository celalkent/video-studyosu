// Anlatım şablonları (docs/belgesel-plani.md, Aşama 1): bir referans videonun anlatım TARZI (yapı, tempo, grafik
// dili, sunucu kullanımı). Görünüşten bağımsızdır; her konuda yeniden kurulur. "klasik" = şablonsuz eski yol.
// Şablonlar formats/*.json dosyalarındadır (schema: narrative-template/1).
const fs = require('fs');
const path = require('path');

const SCHEMA = 'narrative-template/1';
const DEFAULT_TEMPLATE = 'klasik';
const ID = /^[a-z][a-z0-9-]{1,30}$/;
const isText = (v, max = 400) => typeof v === 'string' && v.trim().length > 0 && v.length <= max;

const templatesRoot = () => path.resolve(process.env.FORMATS_DIR || path.join(__dirname, '..', 'formats'));

// Geçersiz şablon açık bir hatayla reddedilir (yükleyici onu atlar ve uyarır)
function validateTemplate(t) {
  if (!t || typeof t !== 'object') throw new Error('şablon bir nesne olmalı');
  if (t.schema !== SCHEMA) throw new Error(`schema "${SCHEMA}" olmalı`);
  if (!ID.test(String(t.id)) || t.id === DEFAULT_TEMPLATE) throw new Error('"id" geçersiz (küçük harf, tire; "klasik" ayrılmış)');
  if (!isText(t.name, 60)) throw new Error('"name" eksik');
  if (!isText(t.description)) throw new Error('"description" eksik');
  if (!Array.isArray(t.structure) || t.structure.length < 2) throw new Error('"structure" en az 2 adım olmalı');
  for (const s of t.structure) if (!s || !ID.test(String(s.step).replace(/_/g, '-')) || !isText(s.purpose)) throw new Error('"structure" adımı geçersiz (step + purpose)');
  // "dossiers" yoksa anlatım tek parça akar (referans videodan çıkarılan, listeye dayanmayan şablonlar)
  if (t.dossiers == null && t.reference !== true) throw new Error('"dossiers" (süre → dosya sayısı) eksik');
  if (t.dossiers != null && typeof t.dossiers !== 'object') throw new Error('"dossiers" (süre → dosya sayısı) eksik');
  for (const [d, n] of Object.entries(t.dossiers || {})) if (!(Number(d) > 0) || !(Number.isInteger(n) && n >= 1 && n <= 8)) throw new Error('"dossiers" değerleri geçersiz');
  const sh = t.pacing && t.pacing.shot_seconds;
  if (!Array.isArray(sh) || sh.length !== 2 || !(sh[0] > 0 && sh[1] >= sh[0] && sh[1] <= 30)) throw new Error('"pacing.shot_seconds" [en az, en çok] olmalı');
  if (!Array.isArray(t.graphics)) throw new Error('"graphics" bir liste olmalı');
  for (const g of t.graphics) if (!g || !isText(g.function, 40) || !isText(g.use)) throw new Error('"graphics" ögesi geçersiz (function + use)');
  if (t.rules != null && (!Array.isArray(t.rules) || !t.rules.every((r) => isText(r)))) throw new Error('"rules" metin listesi olmalı');
  return t;
}

let cache = null;
function loadTemplates(dir = templatesRoot(), log = console) {
  const out = [];
  let files = [];
  try { files = fs.readdirSync(dir).filter((f) => f.endsWith('.json')).sort(); } catch { return out; }
  for (const f of files) {
    try {
      out.push(validateTemplate(JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'))));
    } catch (e) {
      log.warn?.(`[şablon] ${f} atlandı: ${e.message}`);
    }
  }
  return out;
}
const templates = () => (cache || (cache = loadTemplates()));
const resetTemplateCache = () => { cache = null; };
// Kullanıcının referans videolarından çıkarılan şablonlar (src/referenceVideo.js) kendi kaynağını kaydeder
const sources = [];
const addTemplateSource = (fn) => { if (!sources.includes(fn)) sources.push(fn); };
const findTemplate = (id) => {
  if (!id || id === DEFAULT_TEMPLATE) return null;
  const own = templates().find((t) => t.id === id);
  if (own) return own;
  for (const f of sources) { const t = f(id); if (t) return t; }
  return null;
};
const normalizeTemplateId = (id) => (findTemplate(id) ? id : DEFAULT_TEMPLATE);

// Süreye göre dosya sayısı: tam eşleşme yoksa en yakın süre
function dossierCount(t, duration) {
  if (!t.dossiers || !Object.keys(t.dossiers).length) return 0;
  const entries = Object.entries(t.dossiers).map(([d, n]) => [Number(d), n]).sort((a, b) => a[0] - b[0]);
  let best = entries[0];
  for (const e of entries) if (Math.abs(e[0] - duration) < Math.abs(best[0] - duration)) best = e;
  return best[1];
}

// Senarist istemine eklenen bölüm: yapı, dosya sayısı, tempo, grafik işlevleri ve içerik kuralları.
// Görünüm (renk, mekân, sunucunun kıyafeti) burada belirlenmez: konuya göre seçilir (Aşama 2-3).
function templatePrompt(t, { duration } = {}) {
  if (!t) return null;
  const n = dossierCount(t, duration);
  const unit = t.unit || 'dosya';
  const step = (s) => `- ${s.step.replace(/_/g, ' ')}${s.repeat && n ? ` (×${n})` : ''}${s.between ? ` (her ${s.between.replace(/_/g, ' ')} arasında)` : ''}: ${s.purpose}`;
  return [
    '',
    `ANLATIM ŞABLONU: "${t.name}". ${t.description}`,
    'Bu şablonun TARZINI kullan, konuyu bu yapıya göre yeniden kur (şablon bir referans videodan alındı; o videonun konusunu ya da cümlelerini kopyalama).',
    n ? `- Konuyu ${n} numaralı "${unit}"${unit === 'dosya' ? 'ya' : ' bölümüne'} böl: konunun ${n} ayrı olayı, örneği ya da gizemi. ${unit === 'dosya' ? 'Dosyalar' : 'Bölümler'} konuya göre seçilir (soygunsa soygunlar, uzaysa uzay gizemleri, icatsa icatlar).` : '- Konuyu tek bir hikâye olarak kesintisiz anlat; numaralı bölümlere ayırma.',
    'YAPI (bu sırayla):',
    ...t.structure.map(step),
    t.reference ? '- CÜMLELER: her sahne 1, en fazla 2 TAM cümle olsun (özne + çekimli yüklem, 7-14 kelime) ve yüksek sesle okununca akıcı bir hikâye gibi aksın. "1969, Alaska. Buzda bir gemi." gibi kopuk parçalar YAZMA; tarih ve yeri cümlenin içine kat ("1969 yılında, Alaska açıklarında..."). Sığmıyorsa ayrıntı at, cümleyi bozma.' : null,
    `- Tempo: her sahne yaklaşık ${t.pacing.shot_seconds[0]}-${t.pacing.shot_seconds[1]} saniyelik bir çekim${t.pacing.opening_faster ? '; açılış daha hızlı' : ''}.`,
    t.host && t.host.use ? `- Sunucu (ekranda görünen sabit anlatıcı) şu anlarda konuşur: ${t.host.moments.map((m) => m.replace(/_/g, ' ')).join(', ')}. Diğer sahnelerde anlatıcı görünmez, olay anlatılır.` : null,
    t.captions && t.captions.date_place ? '- Her dosyanın ilk sahnesinde tarih ve yer net söylensin (ekrana altyazı olarak yazılacak).' : null,
    ...(t.retention && t.retention.length ? ['İZLEYİCİYİ TUTAN TEKNİKLER (referans videonun incelemesinden; hepsini bu konuya kendi buluşunla uygula, referanstaki örneği kullanma):', ...t.retention.map((r) => `- ${r}`)] : []),
    ...(t.avoid && t.avoid.length ? ['REFERANSA ÖZGÜ ÖGELER (YASAK: bunların hiçbirini, benzerini ya da yeniden yazılmış hâlini kullanma):', ...t.avoid.map((r) => `- ${r}`)] : []),
    t.graphics.length ? 'Grafik dili (uygun sahnede anlatım bu işlevlerden birini destekleyecek bir bilgi versin):' : null,
    ...t.graphics.map((g) => `- ${g.function.replace(/_/g, ' ')}: ${g.use}`),
    ...(t.rules && t.rules.length ? ['İÇERİK KURALLARI:', ...t.rules.map((r) => `- ${r}`)] : []),
  ].filter((l) => l !== null).join('\n');
}

// --- Aşama 2: konuya göre uyarlama --------------------------------------------------------------------
// Görünüm paketleri (çizimi Aşama 3): senarist konuya göre birini seçer.
const THEMES = {
  noir: 'sepya ve koyu tonlar, lamba ışığı, daktilo yazısı (suç, soygun, casusluk, kayıp, sır)',
  arsiv: 'parşömen, mürekkep, eski harita (tarih, imparatorluklar, icatlar, keşifler)',
  kozmik: 'lacivert ve mor, yıldızlar, ışıltı (uzay, gökbilim, evren)',
  laboratuvar: 'açık renkler, teknik çizim, ızgara (bilim, teknoloji, tıp, deney)',
  doga: 'yeşil ve toprak tonları, doğal ışık (hayvanlar, doğa, iklim, okyanus)',
};
const THEME_IDS = Object.keys(THEMES);
// Grafik işlevleri ve alanları (çizimi Aşama 4). Alanlar kısa metin; sayılar sayı.
const GRAPHIC_FIELDS = {
  yer_rota: ['places'],
  kiyas: ['left', 'right'],
  zaman: ['label'],
  belge: ['title', 'stamp'],
  kisiler: ['count', 'label'],
  kayit: ['label'],
  tutar: ['value', 'unit'],
  dosya_kartlari: [],
};
const SEGMENTS = ['kanca', 'sunucu_acilis', 'dosya', 'gecis', 'kapanis'];
// Uzun metin kelime sınırında kısaltılır ("Leningrad yak" gibi yarım kelime kalmaz)
const short = (v, max = 40) => {
  if (typeof v !== 'string' || !v.trim()) return null;
  const t = v.trim().replace(/\s+/g, ' ');
  if (t.length <= max) return t;
  const cut = t.slice(0, max + 1).replace(/\s+\S*$/, '').replace(/[\s,;:.-]+$/, '');
  return cut || t.slice(0, max);
};
const pair = (v) => (v && typeof v === 'object' && short(v.label, 30) && (short(v.value, 30) || Number.isFinite(v.value)) ? { label: short(v.label, 30), value: String(v.value).slice(0, 30) } : null);

// Sahnenin grafiği: bilinmeyen işlev ya da eksik zorunlu alan → grafik yok (sahne düşmez)
function cleanGraphic(g) {
  if (!g || typeof g !== 'object') return null;
  const fn = String(g.function || '').trim();
  if (!(fn in GRAPHIC_FIELDS)) return null;
  const out = { function: fn };
  if (fn === 'yer_rota') {
    const places = (Array.isArray(g.places) ? g.places : []).map((p) => short(p, 30)).filter(Boolean).slice(0, 4);
    if (!places.length) return null;
    out.places = places;
  } else if (fn === 'kiyas') {
    const left = pair(g.left);
    const right = pair(g.right);
    if (!left || !right) return null;
    Object.assign(out, { left, right });
  } else if (fn === 'kisiler') {
    const count = Math.round(Number(g.count));
    if (!(count >= 1 && count <= 12)) return null;
    out.count = count;
    out.label = short(g.label, 30) || '';
  } else if (fn === 'tutar') {
    const value = Number(String(g.value).replace(/[.\s]/g, '').replace(',', '.'));
    if (!Number.isFinite(value) || value <= 0) return null;
    out.value = value;
    out.unit = short(g.unit, 20) || '';
  } else {
    for (const k of GRAPHIC_FIELDS[fn]) {
      const v = short(g[k], k === 'title' ? 50 : 30);
      if (!v) return null;
      out[k] = v;
    }
  }
  return out;
}

// Sahneye özel şablon alanları: bölüm, dosya no, grafik, tarih/yer altyazısı. Yalnız geçerli olanlar eklenir.
function cleanSceneTemplate(sc) {
  const out = {};
  if (!sc || typeof sc !== 'object') return out;
  if (SEGMENTS.includes(sc.segment)) out.segment = sc.segment;
  const d = Math.round(Number(sc.dossier));
  if (d >= 1 && d <= 8) out.dossier = d;
  const g = cleanGraphic(sc.graphic);
  if (g) out.graphic = g;
  const c = sc.caption && typeof sc.caption === 'object' ? { date: short(sc.caption.date, 30), place: short(sc.caption.place, 30) } : null;
  if (c && (c.date || c.place)) out.caption = Object.fromEntries(Object.entries(c).filter(([, v]) => v));
  return out;
}

// Videonun uyarlaması: görünüm paketi, sunucu (kıyafet + set), dosyalar, ortak ders
function cleanAdaptation(a) {
  if (!a || typeof a !== 'object') return null;
  const theme = THEME_IDS.includes(a.theme) ? a.theme : null;
  if (!theme) return null;
  const host = a.host && typeof a.host === 'object' ? { costume: short(a.host.costume, 50), set: short(a.host.set, 50) } : {};
  const dossiers = (Array.isArray(a.dossiers) ? a.dossiers : []).slice(0, 8).map((x, i) => (x && typeof x === 'object' && short(x.title, 60) ? {
    no: i + 1, title: short(x.title, 60), ...(short(x.date, 30) ? { date: short(x.date, 30) } : {}), ...(short(x.place, 30) ? { place: short(x.place, 30) } : {}), ...(short(x.icon, 30) ? { icon: short(x.icon, 30) } : {}),
  } : null)).filter(Boolean);
  return { theme, host: Object.fromEntries(Object.entries(host).filter(([, v]) => v)), dossiers, ...(short(a.lesson, 24) ? { lesson: short(a.lesson, 24).toLocaleUpperCase('tr') } : {}) };
}

// Senaristten istenen JSON alanları (şablon varken)
function adaptationPrompt(t, { duration } = {}) {
  if (!t) return null;
  const n = dossierCount(t, duration);
  return [
    '',
    'UYARLAMA (JSON\'a ek alanlar; görünüm konuya göre seçilir, referans videonun görünümü kopyalanmaz):',
    `- Üst düzeyde "adaptation": { "theme": ${THEME_IDS.map((x) => `"${x}"`).join(' | ')}, "host": { "costume": "sunucunun kıyafeti (konuya uygun)", "set": "sunucunun durduğu yer (konuya uygun)" }, ${n ? `"dossiers": [ ${n} öge: { "title": "kısa başlık", "date": "tarih", "place": "yer", "icon": "tek nesne simgesi" } ], ` : ''}"lesson": "TEK KELİMELİK ORTAK DERS" }.`,
    `- Görünüm paketleri: ${THEME_IDS.map((x) => `${x} = ${THEMES[x]}`).join('; ')}.`,
    `- Her sahneye "segment": ${(n ? SEGMENTS : SEGMENTS.filter((x) => x === 'kanca' || x === 'kapanis')).map((x) => `"${x}"`).join(' | ')}${n ? '; dosya sahnelerine "dossier": dosya numarası.' : ' (yalnız açılış ve kapanış sahnesinde; diğerlerinde bu alanı yazma).'}`,
    n ? '- Her dosyanın ilk sahnesine "caption": { "date": "...", "place": "..." } (ekrana yazılacak tarih ve yer).' : '- Belirli bir tarih ya da yerde geçen sahneye "caption": { "date": "...", "place": "..." } (ekrana yazılır; gerekmiyorsa ekleme).',
    '- Bir sahnenin anlatımı bir bilgi grafiğiyle desteklenecekse "graphic" ekle (sahnelerin en fazla yarısında):',
    '  yer_rota { "function": "yer_rota", "places": ["yer 1", "yer 2"] } · kiyas { "function": "kiyas", "left": { "label": "...", "value": "..." }, "right": { "label": "...", "value": "..." } }',
    '  zaman { "function": "zaman", "label": "65 YIL" } · belge { "function": "belge", "title": "belge adı", "stamp": "RET|ONAYLANDI|ARANIYOR|KAPANDI|..." }',
    '  kisiler { "function": "kisiler", "count": 8, "label": "GÖZALTI" } · kayit { "function": "kayit", "label": "kayıt adı" } · tutar { "function": "tutar", "value": 20000000, "unit": "TL" }',
    n ? '  dosya_kartlari { "function": "dosya_kartlari" } (sunucu açılışında ve kapanışta).' : null,
    '- Grafikteki her değer anlatımda geçen bilgiyle aynı olsun; uydurma sayı yazma.',
  ].filter((l) => l !== null).join('\n');
}

// Panel için kısa liste (klasik her zaman ilk)
const templateList = () => [{ id: DEFAULT_TEMPLATE, name: 'Klasik eğitici', description: 'Tek konulu, akıcı eğitici anlatım (şablonsuz).' },
  ...templates().map((t) => ({ id: t.id, name: t.name, description: t.description }))];

module.exports = { THEMES, THEME_IDS, GRAPHIC_FIELDS, SEGMENTS, cleanGraphic, cleanSceneTemplate, cleanAdaptation, adaptationPrompt, SCHEMA, DEFAULT_TEMPLATE, validateTemplate, loadTemplates, templates, addTemplateSource, findTemplate, normalizeTemplateId, dossierCount, templatePrompt, templateList, resetTemplateCache };
