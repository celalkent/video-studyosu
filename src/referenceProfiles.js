// Ölçülmüş referans stil profilleri: style_profiles/*.json (V1, V2, V3; her biri ayrı dosya).
// - Her dosya kendi başına doğrulanır; bozuk bir dosya yalnızca kendisini devre dışı bırakır.
// - Profiller herkese açıktır, düzenlenemez ve silinemez (kullanıcı profilleri style_profiles/<kullanıcı>/ altında).
// - measured.motion_mean → kamera hareketinin hız katsayısı (0,02-0,06 aralığına sıkıştırılır).
// - measured.cuts_per_10s → sahne değişim sıklığı hedefi (sahne sayısı ≈ süre × cuts_per_10s / 10).
//   hard_cut_spikes yalnızca kayıt için durur, hesapta kullanılmaz.
// - palette_base → videonun en alt katmanındaki zemin rengi.
const fs = require('fs');
const path = require('path');

const SCHEMA = 'reference-style-profile/1';
const MOTION_MIN = 0.02;
const MOTION_MAX = 0.06;
const MOTION_NEUTRAL = 0.04; // katsayı 1 (eski videoların hızı)
const TOPIC_KINDS = ['bilim', 'saglik', 'hikaye'];
const STYLE_KEYS = ['art_style', 'mood', 'composition', 'character_style', 'motion_style'];
const HEX = /^#[0-9a-f]{6}$/i;

const profilesRoot = () => path.resolve(process.env.STYLE_PROFILES_DIR || path.join(__dirname, '..', 'style_profiles'));

const isNum = (v, min, max) => typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max;
const isText = (v, max = 200) => typeof v === 'string' && v.trim().length > 0 && v.length <= max;

// Bir profilin şemasını doğrular; hataların listesini döndürür (boş liste = geçerli).
function validateReferenceProfile(p) {
  const e = [];
  if (!p || typeof p !== 'object' || Array.isArray(p)) return ['profil bir JSON nesnesi değil'];
  if (p.schema !== SCHEMA) e.push(`"schema" "${SCHEMA}" olmalı`);
  if (!/^ref-v\d-[a-z0-9-]{3,40}$/.test(String(p.id))) e.push('"id" "ref-v<sayı>-<ad>" biçiminde olmalı');
  if (!/^V\d$/.test(String(p.code))) e.push('"code" V1, V2… biçiminde olmalı');
  if (p.id && p.code && !String(p.id).startsWith(`ref-${String(p.code).toLowerCase()}-`)) e.push('"id" ile "code" uyuşmuyor');
  if (!/^[a-z0-9-]{3,40}$/.test(String(p.slug))) e.push('"slug" küçük harf ve tire olmalı');
  if (!isText(p.name, 60)) e.push('"name" eksik');
  if (!['sade', 'sinematik'].includes(p.base)) e.push('"base" sade veya sinematik olmalı');
  if (!Array.isArray(p.topic_kinds) || !p.topic_kinds.length || !p.topic_kinds.every((k) => TOPIC_KINDS.includes(k))) e.push(`"topic_kinds" şunlardan oluşmalı: ${TOPIC_KINDS.join(', ')}`);
  const m = p.measured;
  if (!m || typeof m !== 'object') e.push('"measured" eksik');
  else {
    if (!isNum(m.lum_mean, 0, 1)) e.push('"measured.lum_mean" 0-1 arasında olmalı');
    if (!isNum(m.sat_mean, 0, 1)) e.push('"measured.sat_mean" 0-1 arasında olmalı');
    if (!isNum(m.motion_mean, 0, 1)) e.push('"measured.motion_mean" 0-1 arasında olmalı');
    if (!Number.isInteger(m.hard_cut_spikes) || m.hard_cut_spikes < 0 || m.hard_cut_spikes > 1000) e.push('"measured.hard_cut_spikes" 0 veya pozitif tam sayı olmalı');
    if (m.dark_pixel_share !== null && m.dark_pixel_share !== undefined && !isNum(m.dark_pixel_share, 0, 1)) e.push('"measured.dark_pixel_share" 0-1 arasında ya da null olmalı');
    if (!isNum(m.reference_seconds, 1, 3600)) e.push('"measured.reference_seconds" 1-3600 saniye olmalı (ölçülen videonun süresi)');
    if (!isNum(m.cuts_per_10s, 0, 100)) e.push('"measured.cuts_per_10s" 0-100 arasında olmalı (10 saniyedeki sahne değişimi)');
    // cuts_per_10s = hard_cut_spikes / reference_seconds × 10 (bir ondalığa yuvarlanmış); hard_cut_spikes yalnızca kayıt için durur
    else if (Number.isInteger(m.hard_cut_spikes) && isNum(m.reference_seconds, 1, 3600) && Math.abs(m.hard_cut_spikes / m.reference_seconds * 10 - m.cuts_per_10s) > 0.05) e.push(`"measured.cuts_per_10s" hard_cut_spikes / reference_seconds × 10 ile uyuşmuyor (${(m.hard_cut_spikes / m.reference_seconds * 10).toFixed(2)})`);
  }
  if (!HEX.test(String(p.palette_base))) e.push('"palette_base" #rrggbb renk olmalı (videonun en alttaki zemin rengi)');
  if (!Array.isArray(p.palette) || p.palette.length < 3 || p.palette.length > 5 || !p.palette.every((c) => HEX.test(c))) e.push('"palette" 3-5 adet #rrggbb renk olmalı');
  if (!Array.isArray(p.palette_notes) || p.palette_notes.length !== (p.palette || []).length || !p.palette_notes.every((x) => isText(x, 80))) e.push('"palette_notes" her renk için bir açıklama içermeli');
  if (!p.style || typeof p.style !== 'object' || !STYLE_KEYS.every((k) => isText(p.style[k]))) e.push(`"style" şu alanları içermeli: ${STYLE_KEYS.join(', ')}`);
  if (!isText(p.cutting)) e.push('"cutting" eksik');
  const t = p.texture;
  if (!t || !isNum(t.grain, 0, 1) || !isNum(t.vignette, 0, 1) || typeof t.pixel_or_halftone !== 'boolean' || typeof t.scanlines !== 'boolean') e.push('"texture" grain/vignette (0-1), pixel_or_halftone/scanlines (true/false) içermeli');
  return e;
}

const clampMotion = (v) => Math.min(MOTION_MAX, Math.max(MOTION_MIN, Number.isFinite(Number(v)) ? Number(v) : MOTION_NEUTRAL));
// Kamera hızı katsayısı: motion_mean / 0,04 → 0,5 (0,02) … 1,5 (0,06)
const motionFactor = (motionSpeed) => clampMotion(motionSpeed) / MOTION_NEUTRAL;
const motionLevel = (v) => (v < 0.03 ? 'low' : v < 0.045 ? 'medium' : 'high');

// Panelin ve üretim akışının kullandığı profil biçimi (kullanıcı profilleriyle aynı alanlar + ölçümler)
function toProfile(r) {
  const m = r.measured;
  const perMinute = Math.round(m.cuts_per_10s * 6 * 10) / 10;
  return {
    id: r.id, code: r.code, name: r.name, builtin: true, reference: true, base: r.base,
    source: { type: 'reference', label: 'Ölçülmüş referans profil', url: null, note: null },
    created_at: '2026-12-14T00:00:00.000Z',
    metrics: {
      avg_shot_seconds: m.cuts_per_10s > 0 ? Math.round((10 / m.cuts_per_10s) * 10) / 10 : null,
      cuts_per_minute: perMinute, brightness: m.lum_mean, saturation: m.sat_mean, motion_level: motionLevel(m.motion_mean),
      loudness_lufs: null, speech_ratio: null,
    },
    measured: { ...m },
    topic_kinds: [...r.topic_kinds],
    palette_base: r.palette_base, palette: [...r.palette], palette_notes: [...r.palette_notes],
    texture: { ...r.texture }, style: { ...r.style }, cutting: r.cutting,
    excluded: [], warnings: [], user_notes: '',
  };
}

// style_profiles/*.json dosyalarını okur. Döndürür: { profiles: [...], errors: [{ file, errors }] }
function loadReferenceProfiles(dir = profilesRoot()) {
  let files = [];
  try { files = fs.readdirSync(dir).filter((f) => /^v\d-[a-z0-9-]+\.json$/.test(f)).sort(); } catch { return { profiles: [], errors: [] }; }
  const profiles = [];
  const errors = [];
  for (const f of files) {
    let raw;
    try { raw = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')); } catch (e) { errors.push({ file: f, errors: [`JSON okunamadı: ${e.message}`] }); continue; }
    const errs = validateReferenceProfile(raw);
    if (!errs.length && `${raw.code.toLowerCase()}-${raw.slug}.json` !== f) errs.push(`dosya adı "${raw.code.toLowerCase()}-${raw.slug}.json" olmalı`);
    if (!errs.length && profiles.some((p) => p.id === raw.id)) errs.push(`"id" başka bir profilde de var: ${raw.id}`);
    if (errs.length) errors.push({ file: f, errors: errs });
    else profiles.push(toProfile(raw));
  }
  return { profiles, errors };
}

let cache = null;
function referenceProfiles() {
  const dir = profilesRoot();
  if (!cache || cache.dir !== dir) {
    const r = loadReferenceProfiles(dir);
    for (const x of r.errors) console.warn(`[stil] ${x.file} geçersiz, atlandı: ${x.errors.join('; ')}`);
    cache = { dir, ...r };
  }
  return cache.profiles;
}
const findReference = (id) => referenceProfiles().find((p) => p.id === id) || null;
const isReferenceId = (id) => /^ref-v\d-/.test(String(id));
const resetReferenceCache = () => { cache = null; };

// --- Konuya göre öneri ------------------------------------------------------------
const norm = (s) => String(s || '').toLocaleLowerCase('tr').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/ı/g, 'i');
const has = (text, words) => words.filter((w) => new RegExp(`(^|[^a-z])${w}`).test(text)).length;
const STORY = ['hikaye', 'masal', 'oyku', 'efsane', 'bir zamanlar', 'macera', 'diyalog', 'sohbet', 'konusma', 'karakter', 'kahraman', 'dostluk', 'arkadas', 'yolculuk',
  'story', 'tale', 'fable', 'legend', 'once upon', 'adventure', 'dialog', 'conversation', 'friendship', 'journey'];
const HEALTH = ['kalp', 'kalb', 'beyin', 'beyn', 'akciger', 'bobrek', 'karaciger', 'mide', 'kan ', 'kani ', 'kanin', 'kan dolas', 'damar', 'sinir sistem', 'hucre', 'bagisiklik', 'virus', 'bakteri', 'organ', 'anatomi', 'vucud', 'vucut', 'kas ', 'kaslar', 'iskelet', 'kemik', 'hastalik', 'saglik', 'ilac', 'asi', 'dna', 'nefes', 'sindirim',
  'heart', 'brain', 'lung', 'kidney', 'liver', 'stomach', 'blood', 'vein', 'nerve', 'cell', 'immune', 'virus', 'bacteria', 'organ', 'anatomy', 'body', 'muscle', 'bone', 'disease', 'health', 'medicine', 'vaccine', 'breath', 'digest'];
const SCIENCE = ['neden', 'nasil', 'bilim', 'fizik', 'kimya', 'biyoloji', 'deney', 'atom', 'molekul', 'enerji', 'isik', 'elektrik', 'miknatis', 'yercekimi', 'gezegen', 'yildiz', 'gunes', 'ay ', 'dunya', 'iklim', 'volkan', 'deprem', 'bitki', 'fotosentez', 'hayvan', 'bal ', 'ari ', 'arilar', 'su ', 'buz', 'renk', 'ses', 'makine', 'piramit', 'muhendislik', 'nasil calisir', 'nasil yapilir',
  'why', 'how', 'science', 'physics', 'chemistry', 'biology', 'experiment', 'atom', 'molecule', 'energy', 'light', 'electric', 'magnet', 'gravity', 'planet', 'star', 'sun', 'climate', 'volcano', 'earthquake', 'plant', 'photosynthesis', 'animal', 'engineering', 'pyramid', 'built', 'works'];

// Konu (ve isteğe bağlı ayrıntı) → { kind: 'bilim'|'saglik'|'hikaye'|'genel', profileId, reason }
function classifyTopic(topic, brief = '') {
  const text = ` ${norm(topic)} ${norm(brief)} `;
  const story = has(text, STORY);
  const health = has(text, HEALTH);
  const science = has(text, SCIENCE);
  if (story > 0 && story >= health + science) return 'hikaye';
  if (health > 0) return 'saglik';
  if (science > 0) return 'bilim';
  return 'genel';
}

const REASONS = {
  hikaye: 'Konu bir hikâye anlatıyor: karşılıklı çekimli, yakın planlı V2 önerilir.',
  saglik: 'Konu vücut ve sağlıkla ilgili: anatomik katmanlı, neon vurgulu V3 önerilir.',
  bilim: 'Konu bir bilim anlatımı: yakın plan kesitli, sakin hareketli V1 önerilir.',
  genel: 'Konu türü belirgin değil; anlatım için V1 önerilir.',
};

function recommendProfile(topic, brief = '', profiles = referenceProfiles()) {
  const kind = classifyTopic(topic, brief);
  const want = kind === 'hikaye' ? 'V2' : kind === 'saglik' ? 'V3' : 'V1';
  const p = profiles.find((x) => x.code === want) || profiles.find((x) => x.topic_kinds.includes(kind === 'genel' ? 'bilim' : kind)) || profiles[0] || null;
  return { kind, profileId: p ? p.id : null, code: p ? p.code : null, reason: REASONS[kind] };
}

// --- Sahne değişim sıklığı ---------------------------------------------------------
// Hedef: sahne sayısı ≈ süre / (10 / cuts_per_10s) = süre × cuts_per_10s / 10 (hard_cut_spikes kullanılmaz).
// Sahne başına 3-10 sn kuralı korunur: en az ceil(süre/10), en fazla floor(süre/3) sahne; ayrıca en az 3 sahne.
function sceneCountForProfile(duration, measured, { minScene = 3, maxScene = 10 } = {}) {
  const target = Math.round(duration / (10 / measured.cuts_per_10s));
  const lo = Math.max(3, Math.ceil(duration / maxScene));
  const hi = Math.max(lo, Math.floor(duration / minScene));
  return Math.min(hi, Math.max(lo, target));
}

module.exports = {
  SCHEMA, MOTION_MIN, MOTION_MAX, MOTION_NEUTRAL, TOPIC_KINDS,
  validateReferenceProfile, loadReferenceProfiles, referenceProfiles, findReference, isReferenceId, resetReferenceCache, toProfile,
  clampMotion, motionFactor, classifyTopic, recommendProfile, sceneCountForProfile,
};
