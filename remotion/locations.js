// Sahne mekânları (scene.location): şema, kurallar ve render'da hangi mekânın nerede görüneceği.
// Saf fonksiyonlar (CommonJS): sunucu (senaryo doğrulama, videonun mekân klasörü), Remotion ve testler aynı kodu kullanır.
//
// location = { id, name, description, props[], lighting, time_of_day }
//   id          kısa kimlik, bir arka plan motifiyle başlar: "doga-nehir-kiyisi", "sinif-fen-dersi", "ic-mekan-mutfak"
//               (motif = çizimin temeli; aynı motiften farklı mekânlar ışık, saat, nesneler ve çizim tohumuyla ayrışır)
//   name        görünen ad ("Nehir kıyısı")
//   description konunun ve sahne anlatımının geçtiği yerin tek cümlelik tarifi (LLM yazar; notlu yeniden çizimde güncellenir)
//   props       el ve nesne katmanına giden nesneler; yalnızca catalog.js PROPS ile eşleşenler tutulur (çizilemeyen,
//               uydurma ya da konu dışı nesne mekâna girmez)
//   lighting    sıcak | soğuk | loş | parlak | doğal  → ışık noktalarının rengi ve yoğunluğu
//   time_of_day sabah | öğle | akşam | gece          → ışık ortamı (gün, altın saat, gece)
const { BACKGROUNDS, PROPS, matchBackground, matchProp } = require('./catalog');

const MIN_LOCATIONS = 3;
const MAX_LOCATIONS = 5;
const MAX_PROPS = 4;
const MAX_DESCRIPTION = 220;
const CANDIDATES = 2; // kullanıcıya mekân başına gösterilen aday sayısı
const MAX_REDRAWS = 3; // mekân başına yeniden çizim hakkı
const XFADE_SEC = 0.5; // mekân geçişi: sahne sınırında 0,5 sn çapraz geçiş (timeline.js ile aynı)

const LIGHTINGS = {
  sicak: { label: 'sıcak', words: ['sıcak', 'sicak', 'warm', 'ılık', 'turuncu', 'altın'] },
  soguk: { label: 'soğuk', words: ['soğuk', 'soguk', 'cool', 'cold', 'mavi', 'serin'] },
  los: { label: 'loş', words: ['loş', 'los', 'dim', 'karanlık', 'karanlik', 'dark', 'gölgeli', 'kasvetli'] },
  parlak: { label: 'parlak', words: ['parlak', 'bright', 'aydınlık', 'aydinlik', 'canlı', 'güneşli'] },
  dogal: { label: 'doğal', words: ['doğal', 'dogal', 'natural', 'normal', 'nötr', 'neutral', 'yumuşak', 'soft'] },
};
const TIMES = {
  sabah: { label: 'sabah', words: ['sabah', 'morning', 'şafak', 'gün doğumu', 'sunrise', 'dawn'] },
  ogle: { label: 'öğle', words: ['öğle', 'ogle', 'gündüz', 'gunduz', 'gün', 'gun', 'noon', 'day', 'daytime', 'midday', 'afternoon', 'öğleden sonra'] },
  aksam: { label: 'akşam', words: ['akşam', 'aksam', 'evening', 'gün batımı', 'sunset', 'dusk', 'alacakaranlık'] },
  gece: { label: 'gece', words: ['gece', 'night', 'midnight', 'gece yarısı'] },
};
const HOLDERS = new Set(['anne', 'baba', 'cocuk', 'dede', 'nine', 'ogretmen', 'bilimci', 'doktor', 'astronot', 'robot']);

const lower = (v) => String(v == null ? '' : v).toLocaleLowerCase('tr').trim();
const plain = (v) => lower(v).replace(/ı/g, 'i').replace(/ş/g, 's').replace(/ğ/g, 'g').replace(/ü/g, 'u').replace(/ö/g, 'o').replace(/ç/g, 'c');

function matchWord(value, table) {
  const v = lower(value);
  if (!v) return null;
  if (table[plain(v)]) return plain(v);
  let best = null;
  let bestLen = 0;
  for (const [id, { words }] of Object.entries(table)) for (const w of words) if (v.includes(w) && w.length > bestLen) { best = id; bestLen = w.length; }
  return best;
}
const normalizeLighting = (v) => matchWord(v, LIGHTINGS);
const normalizeTime = (v) => matchWord(v, TIMES);

// "Doğa — Nehir Kıyısı!" → "doga-nehir-kiyisi"
function slug(v) {
  return plain(v).replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 48);
}

// Motif of a location: the id prefix (longest background id it starts with), else words of the name/id
const MOTIF_IDS = Object.keys(BACKGROUNDS).sort((a, b) => b.length - a.length);
function motifOf(loc, fallback = null) {
  if (!loc) return fallback;
  const id = String(loc.id || '');
  for (const m of MOTIF_IDS) if (id === m || id.startsWith(`${m}-`)) return m;
  return matchBackground(loc.name) || matchBackground(id.replace(/-/g, ' ')) || fallback;
}

// Ham (LLM / storyboard) mekân → temiz mekân. Geçersizse anlaşılır bir hata fırlatır.
// strict: LLM çıktısı (description zorunlu). Gevşek mod: eski kayıtlar/storyboard (description yoksa boş kalır).
function normalizeLocation(raw, where = 'sahne', { strict = false } = {}) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error(`${where}: "location" eksik`);
  const id = slug(raw.id);
  if (id.length < 3) throw new Error(`${where}: "location.id" eksik veya geçersiz`);
  const name = typeof raw.name === 'string' ? raw.name.trim().replace(/\s+/g, ' ').slice(0, 60) : '';
  if (!name) throw new Error(`${where}: "location.name" eksik`);
  const loc = { id, name };
  if (!motifOf(loc)) throw new Error(`${where}: "location.id" bir arka plan kimliğiyle başlamalı (${Object.keys(BACKGROUNDS).join(', ')}), ör. "doga-nehir-kiyisi"`);
  if (raw.props != null && !Array.isArray(raw.props)) throw new Error(`${where}: "location.props" bir liste olmalı`);
  const props = (raw.props || []).filter((x) => typeof x === 'string' && x.trim() && matchProp(x)).map((x) => x.trim().slice(0, 40)).slice(0, MAX_PROPS);
  const description = typeof raw.description === 'string' ? raw.description.trim().replace(/\s+/g, ' ').slice(0, MAX_DESCRIPTION) : '';
  if (strict && description.split(' ').filter(Boolean).length < 3) throw new Error(`${where}: "location.description" eksik; mekânı konuya ve sahnenin anlatımına göre tek cümleyle tarif et`);
  // Missing or not one of the known words (e.g. "öğleden önce") → the neutral default (doğal / öğle).
  // A whole script is not rejected for this: a revisited location takes these from its first scene anyway (canonicalize).
  const lighting = normalizeLighting(raw.lighting) || 'dogal';
  const time = normalizeTime(raw.time_of_day) || 'ogle';
  return { id, name, description, props, lighting: LIGHTINGS[lighting].label, time_of_day: TIMES[time].label };
}

// Aynı id'li mekân her sahnede aynı yer: ad, ışık ve saat ilk geçtiği sahneden alınır (nesneler sahneye özel kalır).
function canonicalize(scenes) {
  const first = new Map();
  return scenes.map((s) => {
    if (!s.location) return s;
    const f = first.get(s.location.id);
    if (!f) { first.set(s.location.id, s.location); return s; }
    return { ...s, location: { ...s.location, name: f.name, description: f.description || s.location.description, lighting: f.lighting, time_of_day: f.time_of_day } };
  });
}

const distinctLocations = (scenes) => [...new Set(scenes.map((s) => s.location && s.location.id).filter(Boolean))];

// En az mekân sayısı süreye göre: 15 sn → 2, 30 sn → 3, 45 sn → 4, 60 sn → 5 (süre yoksa 3).
// Sahne sayısından fazla olamaz (her sahnede tek mekân).
const MIN_LOCATIONS_BY_DURATION = { 15: 2, 30: 3, 45: 4, 60: 5 };
function minLocationsFor(duration, sceneCount = Infinity) {
  const d = Number(duration);
  const m = MIN_LOCATIONS_BY_DURATION[d] || (Number.isFinite(d) && d > 0 ? Math.min(MAX_LOCATIONS, Math.max(2, Math.round(d / 15) + 1)) : MIN_LOCATIONS);
  return Math.max(1, Math.min(m, sceneCount));
}

// Senaryo kuralları: en az `min` (süreye göre), en fazla 5 farklı mekân; aynı mekân ardışık iki sahnede yok.
function validateLocationPlan(scenes, { min = MIN_LOCATIONS } = {}) {
  for (let i = 1; i < scenes.length; i++) {
    const a = scenes[i - 1].location;
    const b = scenes[i].location;
    if (a && b && a.id === b.id) throw new Error(`${i}. ve ${i + 1}. sahne aynı mekânda ("${b.id}"); ardışık iki sahne farklı mekânda geçmeli`);
  }
  const n = distinctLocations(scenes).length;
  const lo = Math.min(min, scenes.length);
  if (n < lo || n > MAX_LOCATIONS) throw Object.assign(new Error(`Senaryoda ${n} farklı mekân var; ${lo}-${MAX_LOCATIONS} farklı mekân olmalı`), { locationCount: n });
  return scenes;
}

// --- Render ------------------------------------------------------------------------------------------
// approved: { [id]: { approved: true, seed, motif?, lighting?, time_of_day?, description? } } — yalnızca bu videoda
// kullanıcının onayladığı aday. Onaylı adayın çizim bilgisi (notlu yeniden çizimde değişmiş olabilir) sahnenin
// mekânına göre önceliklidir. Onaysız ya da mekânı olmayan sahne render'a girmez: videonun temel arka planında
// (plan.background) kalır; eski videolar aynen çizilir.
function resolveSceneLocations(scenes, approved, baseMotif) {
  const lib = approved && typeof approved === 'object' ? approved : {};
  return scenes.map((s) => {
    const loc = s && s.location;
    const entry = loc && lib[loc.id];
    if (!loc || !entry || entry.approved !== true) return { key: 'base', motif: baseMotif, location: null, seed: 0 };
    const location = { ...loc };
    for (const k of ['lighting', 'time_of_day', 'description']) if (typeof entry[k] === 'string' && entry[k]) location[k] = entry[k];
    // Kullanıcının mekân onayında yazdığı (ya da notla değişen) öğeler bu mekânın tüm sahnelerinde geçerlidir
    if (Array.isArray(entry.props)) location.props = entry.props.filter((p) => typeof p === 'string' && matchProp(p)).slice(0, MAX_PROPS);
    const motif = BACKGROUNDS[entry.motif] ? entry.motif : motifOf(loc, baseMotif);
    return { key: loc.id, motif, location, seed: Number(entry.seed) || 0 };
  });
}

// Drawing seed of a candidate: different for every video, every location, every redraw round and candidate, so a
// location is drawn from scratch for each video. Candidate 0 is even (light from the usual side), candidate 1 odd
// (mirrored, light from the other side): the two candidates always look different.
// Layout variation of a drawing seed (clouds, trees, rocks, books… of the place; particles and bokeh stay fixed).
// 0 = no variation: videos without locations are drawn exactly as before.
const variationOf = (seed) => (seed ? ((Math.floor(seed / 2) % 89) + 1) : 0);

function candidateSeed(videoId, locationId, round, k) {
  let h = 2166136261;
  for (const ch of `${videoId}|${locationId}|${round}`) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619) >>> 0; }
  return ((h % 1000003) * 2) + (k % 2);
}

// Consecutive scenes in the same resolved place form one segment (the layer stays, no transition)
function locationSegments(resolved) {
  const segs = [];
  resolved.forEach((r, i) => {
    const last = segs[segs.length - 1];
    if (last && last.key === r.key) last.to = i;
    else segs.push({ ...r, from: i, to: i });
  });
  return segs;
}

const transitionFrames = (timing) => Math.max(1, Math.round((timing.xfade || XFADE_SEC) * timing.fps));

// Opacity of each segment's location layer at a frame. The change happens at the scene boundary: the incoming
// location fades in over 0,5 s on top of the outgoing one, which stays fully drawn until the fade is over.
function segmentOpacities(frame, timing, segs) {
  const xf = transitionFrames(timing);
  return segs.map((s, k) => {
    const start = timing.scenes[s.from].startFrame;
    const end = timing.scenes[s.to].endFrame;
    if (frame < start) return 0;
    if (k < segs.length - 1 && frame >= end + xf) return 0;
    return k === 0 ? 1 : Math.max(0, Math.min(1, (frame - start) / xf));
  });
}

// Last resort when the LLM keeps a place over two consecutive scenes (or picks too many places): only the scene that repeats the previous
// place moves to another of the script's own places (not the previous one, not the next one), the one used
// nearest to it in the order, so the flow of places stays close to what the LLM chose. Text, timing and the
// set of places do not change; props stay with the scene. Returns null when it cannot be done (fewer than 3 places).
// More than 5 places: the 5 used most often stay (ties: the earlier one), scenes in the others first take the
// nearest kept place, then repeats are separated as above.
function separateRepeats(scenes, { min = MIN_LOCATIONS } = {}) {
  let places = [];
  for (const s of scenes) if (s.location && !places.some((p) => p.id === s.location.id)) places.push(s.location);
  if (places.length < Math.max(2, min)) return null;
  const out = scenes.map((s) => ({ ...s }));
  if (places.length > MAX_LOCATIONS) {
    const uses = (id) => out.filter((s) => s.location && s.location.id === id).length;
    const keep = [...places].sort((a, b) => uses(b.id) - uses(a.id) || places.indexOf(a) - places.indexOf(b)).slice(0, MAX_LOCATIONS);
    const kept = new Set(keep.map((p) => p.id));
    const near = (i) => keep.map((p) => ({ p, d: Math.min(...out.map((s, j) => (s.location && s.location.id === p.id ? Math.abs(j - i) : Infinity))) })).sort((a, b) => a.d - b.d);
    out.forEach((s, i) => {
      if (s.location && !kept.has(s.location.id)) out[i] = { ...s, location: { ...near(i)[0].p, props: s.location.props } };
    });
    places = keep;
  }
  for (let i = 1; i < out.length; i++) {
    const prev = out[i - 1].location && out[i - 1].location.id;
    if (!out[i].location || out[i].location.id !== prev) continue;
    const next = out[i + 1] && out[i + 1].location && out[i + 1].location.id;
    const dist = (id) => Math.min(...out.map((s, j) => (s.location && s.location.id === id ? Math.abs(j - i) : Infinity)));
    const pick = places.filter((p) => p.id !== prev && p.id !== next).sort((a, b) => dist(a.id) - dist(b.id))[0];
    if (!pick) return null;
    out[i].location = { ...pick, props: out[i].location.props };
  }
  return out;
}

// Son çare (LLM 4 denemede yeterli mekân veremediyse): eksik sayıda mekân koddan eklenir, video düşmez.
// Yeni mekân, en çok kullanılan mekânın aynı motifli bir varyantıdır (konu dışı yer uydurulmaz): farklı id,
// "· 2" ekli ad, farklı ışık. Sahneler sırayla dolaşılır: önce bir öncekiyle aynı mekânda geçen sahneler, sonra
// mekânı birden çok sahnede olan sahneler yeni mekânı alır (mevcut hiçbir mekân kaybolmaz). En sonda ardışık
// tekrarlar ayrılır. Metin, süre ve nesneler (props) değişmez. Döner: { scenes, added } ya da sahne/mekân yoksa null.
const LIGHT_ORDER = ['doğal', 'sıcak', 'soğuk', 'loş', 'parlak'];
function variantLocation(base, taken) {
  for (let j = 2; j < 50; j++) {
    const id = `${base.id.slice(0, 42)}-ek${j}`;
    if (taken.has(id)) continue;
    const light = LIGHT_ORDER[(LIGHT_ORDER.indexOf(base.lighting) + j - 1) % LIGHT_ORDER.length];
    return { ...base, id, name: `${base.name.slice(0, 54)} · ${j}`, lighting: light, props: [] };
  }
  return null;
}
function distributeLocations(scenes, { min = MIN_LOCATIONS } = {}) {
  const out = scenes.map((s) => ({ ...s }));
  const n = out.length;
  if (!n || out.some((s) => !s.location)) return null;
  const target = Math.min(Math.max(1, min), MAX_LOCATIONS, n);
  const places = [];
  for (const s of out) if (!places.some((p) => p.id === s.location.id)) places.push(s.location);
  const taken = new Set(places.map((p) => p.id));
  const uses = (id) => out.filter((s) => s.location.id === id).length;
  const added = [];
  const addAt = (i) => {
    const base = [...places].sort((a, b) => uses(b.id) - uses(a.id))[0];
    const loc = variantLocation(out[i].location.id === base.id ? out[i].location : base, taken);
    if (!loc) return false;
    taken.add(loc.id); places.push(loc); added.push(loc.id);
    out[i] = { ...out[i], location: { ...loc, props: out[i].location.props || [] } };
    return true;
  };
  let cursor = 0;
  while (places.length < target) {
    // önce önceki sahneyle aynı mekânda olan sahne, yoksa sıradaki (imleçten itibaren) çok kullanılan mekânlı sahne
    let i = out.findIndex((s, k) => k > 0 && s.location.id === out[k - 1].location.id);
    if (i === -1) {
      for (let step = 0; step < n && i === -1; step++) {
        const k = (cursor + step) % n;
        if (uses(out[k].location.id) > 1) i = k;
      }
    }
    if (i === -1 || !addAt(i)) break;
    cursor = i + 2;
  }
  // ardışık tekrarları ayır: önceki ve sonraki sahnenin mekânı dışında, en az kullanılan mekân
  for (let i = 1; i < n; i++) {
    const prev = out[i - 1].location.id;
    if (out[i].location.id !== prev) continue;
    const next = out[i + 1] && out[i + 1].location.id;
    const pick = places.filter((p) => p.id !== prev && p.id !== next).sort((a, b) => uses(a.id) - uses(b.id))[0];
    if (pick) out[i] = { ...out[i], location: { ...pick, props: out[i].location.props || [] } };
    else if (places.length >= MAX_LOCATIONS || !addAt(i)) return null;
  }
  return { scenes: canonicalize(out), added };
}

// Props of a scene → placement in the hand-and-object layer.
//   hold: the first holdable prop goes to the speaking character's hand (only characters with hands)
//   ground: the rest stand on the ground at free slots beside the cast (never on top of a character)
function propPlacement(props, cast, castXs, speaker) {
  const kinds = [];
  for (const p of props || []) {
    const k = matchProp(p);
    if (k && !kinds.includes(k)) kinds.push(k);
  }
  const out = [];
  const canHold = cast.length > 0 && HOLDERS.has(cast[speaker]);
  const holdIdx = canHold ? kinds.findIndex((k) => PROPS[k].hold) : -1;
  if (holdIdx >= 0) out.push({ kind: kinds[holdIdx], hold: true, x: castXs[speaker], side: castXs[speaker] > 0.5 ? -1 : 1 });
  const free = [0.12, 0.88, 0.3, 0.7, 0.5].filter((x) => castXs.every((c) => Math.abs(c - x) > 0.13));
  kinds.forEach((k, i) => {
    if (i === holdIdx || !free.length) return;
    out.push({ kind: k, hold: false, x: free.shift() });
  });
  return out;
}

// Kullanıcının yazdığı mekân öğeleri (sihirbaz ya da mekân onayı): her yazı çizilebilen bir PROPS kimliğine eşlenir.
// Eşlenmeyen yazı (katalogda olmayan nesne) çizilemez: ayrıca döner ki kullanıcıya söylensin. Sonuç: tekrarsız kimlikler.
const MAX_WANTED_PROPS = 6;
function cleanPropList(list, max = MAX_PROPS) {
  const ids = [];
  const unknown = [];
  for (const raw of Array.isArray(list) ? list : []) {
    if (typeof raw !== 'string' || !raw.trim()) continue;
    const id = matchProp(raw.trim().slice(0, 40));
    if (!id) { if (!unknown.includes(raw.trim())) unknown.push(raw.trim().slice(0, 40)); continue; }
    if (!ids.includes(id)) ids.push(id);
  }
  return { ids: ids.slice(0, max), unknown, tooMany: ids.length > max };
}
const propCatalog = () => Object.entries(PROPS).map(([id, p]) => ({ id, label: p.desc }));

// Sihirbazda istenen öğeler senaryoda en az bir mekânda bulunsun: yapay zekâ koymadıysa, öğe en az nesnesi olan
// mekâna (o mekânın tüm sahnelerine) eklenir. Mekân doluysa (MAX_PROPS) sıradakine geçilir; hiçbir yere sığmayan
// öğe "missing" içinde döner. Senaryoyu değiştirmez, yeni sahneler döndürür.
function ensureWantedProps(scenes, wanted) {
  const list = (scenes || []).map((s) => (s && s.location ? { ...s, location: { ...s.location, props: [...(s.location.props || [])] } } : s));
  const has = (id) => list.some((s) => s && s.location && s.location.props.some((p) => matchProp(p) === id));
  const missing = [];
  for (const id of wanted || []) {
    if (!PROPS[id] || has(id)) continue;
    const places = distinctLocations(list).map((lid) => ({ lid, n: list.find((s) => s.location && s.location.id === lid).location.props.length }));
    const room = places.filter((p) => p.n < MAX_PROPS).sort((a, b) => a.n - b.n)[0];
    if (!room) { missing.push(id); continue; }
    for (const s of list) if (s && s.location && s.location.id === room.lid) s.location.props.push(id);
  }
  return { scenes: list, missing };
}

// Onaylı mekânın öğeleri (kullanıcı yazdıysa ya da notla değiştiyse entry.props) o mekândaki her sahnenin nesne
// katmanına geçer. Öğe listesi verilmemiş mekânlarda sahneler aynen kalır (eski videolar değişmez).
function withPlaceProps(scenes, approved) {
  const lib = approved && typeof approved === 'object' ? approved : {};
  if (!Object.values(lib).some((e) => e && Array.isArray(e.props))) return scenes;
  return scenes.map((s) => {
    const e = s && s.location && lib[s.location.id];
    if (!e || e.approved !== true || !Array.isArray(e.props)) return s;
    return { ...s, location: { ...s.location, props: e.props.filter((p) => typeof p === 'string' && matchProp(p)).slice(0, MAX_PROPS) } };
  });
}

module.exports = {
  MIN_LOCATIONS, MAX_LOCATIONS, MAX_PROPS, MAX_DESCRIPTION, CANDIDATES, MAX_REDRAWS, XFADE_SEC, LIGHTINGS, TIMES, HOLDERS, candidateSeed, variationOf,
  slug, motifOf, normalizeLighting, normalizeTime, normalizeLocation, canonicalize, distinctLocations, validateLocationPlan,
  resolveSceneLocations, locationSegments, segmentOpacities, transitionFrames, propPlacement, separateRepeats,
  minLocationsFor, MIN_LOCATIONS_BY_DURATION, distributeLocations, MAX_WANTED_PROPS, cleanPropList, propCatalog, ensureWantedProps, withPlaceProps,
};
