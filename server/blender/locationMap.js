// Script location -> 3D shot vocabulary. Kept in code (not guessed by the LLM) and meant to be
// extended in ONE place: when new 3D environments / props arrive (stage 3), edit the tables below.
//
// Keys of BACKGROUND_ENV are the 2D background ids of remotion/catalog.js (BACKGROUNDS); a script
// location.id starts with one of them ("laboratuvar-deney").
//   env    : the 3D preset used (must be in shotSpec ENVIRONMENTS; a test checks every value)
//   ideal  : the place category (information only; where env is still an approximation, e.g. sky)
const { ENVIRONMENTS } = require('./shotSpec');

const DEFAULT_ENV = 'studio';

// Job 8 added room, classroom, lab, beach, city and space. "gokyuzu" (sky) stays on grassland: an open
// meadow under the sky is the closest place a presenter can stand in.
const BACKGROUND_ENV = {
  'ic-mekan': { env: 'room', ideal: 'indoor' },
  sinif: { env: 'classroom', ideal: 'classroom' },
  laboratuvar: { env: 'lab', ideal: 'lab' },
  sehir: { env: 'city', ideal: 'city' },
  doga: { env: 'grassland', ideal: 'nature' },
  deniz: { env: 'beach', ideal: 'beach' },
  gokyuzu: { env: 'grassland', ideal: 'sky' },
  uzay: { env: 'space', ideal: 'space' },
  antik: { env: 'desert', ideal: 'ancient' },
};

// Turkish inflection on plain-ASCII tokens (see plain(): ı->i, ü->u, ş->s, ğ->g, ç->c). Vowel harmony is not
// checked (both i/u and a/e are accepted), which costs nothing here and keeps the patterns short.
//   after a consonant : case/possessive endings that start with a vowel (kitab-ı, ağac-ı, tapınağ-ı, kitab-ın-da)
//   after a vowel     : buffer letters s/y/n (şişe-si, şemsiye-yi, masa-ya, şemsiye-nin, şişe-si-nde)
//   either            : -da/-ta, -dan/-tan, -daki, plural -lar/-ler (+ any of the above: kum-lar-ın, bulut-lar-ı)
const AFTER_CONSONANT = '(?:[iu]|[ae]|[iu]n|[iu]m|[iu]m[iu]z|[iu]n[iu]z|[iu]n[iu]n|[iu]n[iu]|[iu]n[ae]|[iu]nd[ae]n?|[iu]nd[ae]ki|l[ae])';
const AFTER_VOWEL = '(?:s[iu]|s[iu]yl[ae]|s[iu]n[iu]n?|s[iu]n[ae]|s[iu]nd[ae]n?|s[iu]nd[ae]ki|y[iu]|y[ae]|yl[ae]|n[iu]n|n[iu]|n[ae]|nd[ae]n?|nd[ae]ki|m|n|m[iu]z|n[iu]z)';
const EITHER = '(?:[dt][ae]|[dt][ae]n|[dt][ae]ki)';
const SOFT = { k: 'g', p: 'b', t: 'd', c: 'c' }; // ünsüz yumuşaması: kitap -> kitabı, tapınak -> tapınağı (ç -> c is c -> c in plain ASCII)
const isVowel = (ch) => 'aeiou'.includes(ch);

/**
 * A word that must be a WHOLE token, optionally with Turkish plural / possessive / case endings and consonant
 * softening: trWord('kitap') matches kitap, kitabı, kitaplar, kitapta, kitabın; not kitapçı. trWord('masa')
 * matches masa, masada, masaya, masalar; not masal, masaj. Returns a RegExp (tested against each token).
 */
function trWord(stem) {
  const last = stem[stem.length - 1];
  const plural = `l[ae]r(?:${AFTER_CONSONANT}|${EITHER})?`;
  const alts = [`${stem}(?:${plural}|${EITHER}|${isVowel(last) ? AFTER_VOWEL : AFTER_CONSONANT})?`];
  if (SOFT[last] && SOFT[last] !== last) alts.push(`${stem.slice(0, -1)}${SOFT[last]}${AFTER_CONSONANT}`);
  return new RegExp(`^(?:${alts.join('|')})$`);
}
// Kept name: KEYWORD_ENV used it before trWord existed ("park", "parkta" but not "parkur"; "kum", "kumların" but not "kumsal").
const suffixed = trWord;

// Keywords (plain ASCII: lowercase, accents removed) searched in the location id remainder and name.
// They win over the id prefix (e.g. "gokyuzu-uzay" = space station, "doga-sahil" = coast).
// Order matters: the first group that matches is used.
const KEYWORD_ENV = [
  { words: ['uzay', 'istasyon', 'gezegen', 'space', 'galaxy'], env: 'space', ideal: 'space' },
  { words: ['laboratuvar', 'laboratuar', 'lab', 'deney', 'laboratory'], env: 'lab', ideal: 'lab' },
  { words: ['sinif', 'okul', 'ders', 'classroom', 'school'], env: 'classroom', ideal: 'classroom' },
  { words: ['sahil', 'kumsal', 'kiyi', 'deniz', 'okyanus', 'liman', 'plaj', 'dalga', 'beach', 'sea', 'ocean', 'coast', 'harbor'], env: 'beach', ideal: 'beach' },
  { words: ['sehir', 'sokak', 'cadde', 'bina', 'city', 'street'], env: 'city', ideal: 'city' },
  { words: ['oda', 'mutfak', 'salon', 'ev', 'ofis', 'room', 'kitchen', 'office', 'indoor'], env: 'room', ideal: 'indoor' },
  // "misir" alone is NOT here (corn field!): ancient Egypt is caught by the "antik" id prefix or these phrases.
  { words: ['col', 'kumul', suffixed('kum'), 'piramit', 'piramid', 'antik misir', 'eski misir', 'misir piramit', 'desert', /^sands?$/, 'pyramid', 'egypt'], env: 'desert', ideal: 'desert' },
  { words: ['orman', suffixed('park'), 'tarla', 'cayir', 'kir', suffixed('tepe'), 'bahce', 'dag', 'nehir', 'gol', 'forest', 'meadow', 'garden', 'hill'], env: 'grassland', ideal: 'nature' },
];

// Phrases removed before matching: they contain a keyword but mean something else ("kum saati" = hourglass).
const IGNORE_PHRASES = ['kum saat', 'bulut bilisim', 'cloud computing', 'agac yapi', 'soy agac', 'tup bebek', 'tup gecit', 'gaz tup', 'mutfak tup', 'dis macunu tup'];

// Script time_of_day label -> shotSpec TIMES.
const TIME_MAP = { sabah: 'morning', ogle: 'noon', aksam: 'sunset', gece: 'night' };

// sfx tag -> { tr, en, weather? }. weather is information only; what the shot actually gets is computed by
// weatherFor() below (rain -> rain; wind -> wind; whoosh -> wind ONLY when the place/narration names wind or a
// storm, because whoosh is also a plain "fast swoosh" transition).
const SFX_INFO = {
  rain: { tr: 'yağmur', en: 'rain', weather: 'rain' },
  whoosh: { tr: 'rüzgâr / hızlı geçiş', en: 'wind / swoosh', weather: 'wind' },
  wind: { tr: 'rüzgâr', en: 'wind', weather: 'wind' },
  click: { tr: 'tık', en: 'click' },
  bell: { tr: 'çan', en: 'bell' },
  heartbeat: { tr: 'kalp atışı', en: 'heartbeat' },
};

// Note: bare "tup" is NOT a flask word (tüp bebek, tüp geçit, gaz tüpü, diş macunu tüpü); only lab phrases
// ("deney tüpü", "test tüpü", "laboratuvar tüpleri") count, and the IGNORE phrases above remove the other senses.
// "tas" (stone) must be a whole token with suffix: "tasarim" (design) / "tasima" are not stones.
const stoneWord = /^tas(lar|i|in|a|ta|tan|larin|lari|lara|lardan)?$/;

// 2D prop words (script location.props) that have a 3D landmark counterpart. Add entries as stage 3
// brings new props; each value must be a shotSpec LANDMARKS type (today: pyramid, obelisk, temple, rocks, palm).
const PROP_LANDMARK = [
  { words: ['kaya', stoneWord, 'fosil', 'kristal', 'rock', 'stone', 'fossil', 'crystal'], landmark: 'rocks' },
  { words: ['palmiye', 'hurma', 'palm'], landmark: 'palm' },
  { words: ['piramit', 'piramid', 'pyramid'], landmark: 'pyramid' },
  { words: ['obelisk', 'dikilitas'], landmark: 'obelisk' },
  { words: [trWord('tapinak'), 'temple', trWord('sutun'), 'column'], landmark: 'temple' },
];

// 2D prop names (script location.props, remotion/catalog.js PROPS words) and narration words -> shotSpec PROPS
// type (builders/props.py). words are matched in narration AND props; listOnly words only in location.props,
// because in running text they mostly mean something else ("sıra" = turn/order, "ekran" = any screen).
const PROP_3D = [
  { words: [trWord('semsiye'), 'umbrella', 'parasol'], prop: 'umbrella' },
  { words: [trWord('masa'), trWord('tezgah'), 'table', 'desk'], listOnly: [trWord('sira')], prop: 'table' },
  { words: [trWord('kitap'), trWord('defter'), trWord('ansiklopedi'), 'book', 'notebook'], prop: 'book' },
  { words: [trWord('bilgisayar'), trWord('laptop'), 'computer'], listOnly: [trWord('tablet'), trWord('ekran')], prop: 'computer' },
  { words: [trWord('sise'), 'deney tup', 'test tup', 'laboratuvar tup', trWord('beher'), 'erlen', 'flask', 'beaker', 'test tube'], prop: 'flask' },
  { words: [trWord('sandalye'), trWord('tabure'), 'chair', 'stool'], prop: 'chair' },
  { words: [trWord('agac'), trWord('orman'), 'tree', 'forest'], prop: 'tree' },
  { words: [trWord('bulut'), 'cloud'], prop: 'cloud' },
];

const plain = (v) => String(v == null ? '' : v)
  .toLocaleLowerCase('tr')
  .replace(/ı/g, 'i').replace(/ş/g, 's').replace(/ğ/g, 'g').replace(/ç/g, 'c').replace(/ö/g, 'o').replace(/ü/g, 'u').replace(/â/g, 'a').replace(/î/g, 'i').replace(/û/g, 'u');
const tokens = (v) => plain(v).split(/[^a-z0-9]+/).filter(Boolean);
const tokensIgnoring = (v) => tokens(IGNORE_PHRASES.reduce((t, p) => t.split(p).join(' '), plain(v).replace(/[^a-z0-9]+/g, ' ')));
// Short words (<=3 letters) must match a whole token; longer ones match as a token prefix (turkish suffixes).
// A RegExp word is tested against each token; a word with a space is a phrase (each part a token prefix).
function hasWord(toks, w, joined = toks.join(' ')) {
  if (w instanceof RegExp) return toks.some((t) => w.test(t));
  if (w.includes(' ')) return ` ${joined}`.includes(` ${w}`);
  return toks.some((t) => (w.length <= 3 ? t === w : t.startsWith(w)));
}

function backgroundOf(id) {
  const p = plain(id);
  return Object.keys(BACKGROUND_ENV).sort((a, b) => b.length - a.length).find((k) => p === k || p.startsWith(`${k}-`)) || null;
}

/**
 * Environment the 3D shot of a scene must use.
 * @returns {{ env: string, ideal: string|null, source: 'keyword'|'background'|'default' }|null}
 *   null when the scene has no location at all (the LLM's own choice is then left alone).
 */
function environmentFor(location) {
  if (!location || (!location.id && !location.name)) return null;
  const bg = backgroundOf(location.id);
  const rest = bg ? plain(location.id).slice(bg.length) : plain(location.id);
  const toks = [...tokensIgnoring(rest), ...tokensIgnoring(location.name)];
  const kw = KEYWORD_ENV.find((g) => g.words.some((w) => hasWord(toks, w)));
  let r;
  if (kw) r = { env: kw.env, ideal: kw.ideal, source: 'keyword' };
  else if (bg) r = { env: BACKGROUND_ENV[bg].env, ideal: BACKGROUND_ENV[bg].ideal, source: 'background' };
  else r = { env: DEFAULT_ENV, ideal: null, source: 'default' };
  if (!ENVIRONMENTS.includes(r.env)) r.env = DEFAULT_ENV;
  return r;
}

// --- weather (job 10) -------------------------------------------------------------------------------
// Weather words are matched on tokens that keep "ş" apart (ş -> "sh"): with plain() "sis" (fog) would also be
// "şiş" and "sise" (into the fog) would be "şişe" (bottle). Every rule sets channel values (0..1, shotSpec WEATHER);
// a scene gets the maximum over its rules. Order does not matter, except that phrases of a rule are REMOVED from the
// text once matched ("kum fırtınası" = sandstorm is wind + dust, never rain, so the storm rule must not see it).
const WEATHER_IGNORE = [
  'beyin firtina', 'fikir firtina', 'brain storm',                 // brainstorming
  'meteor yagmur', 'yildiz yagmur', 'soru yagmur', 'yagmur orman', // meteor shower, rainforest (a topic, not weather)
  'ruzgar gulu',                                                   // compass rose
];
const WEATHER_RULES = [
  { id: 'sandstorm', phrases: ['kum firtina', 'toz firtina', 'sand storm', 'dust storm'], words: [/^(sandstorms?|duststorms?)$/], set: { wind: 0.85, fog: 0.3 } },
  { id: 'storm', words: [trWord('firtina'), /^firtinal[iu]$/, trWord('kasirga'), trWord('tayfun'), /^(storms?|stormy|thunderstorms?|hurricanes?|typhoons?|tornado(es)?)$/], set: { rain: 0.85, wind: 0.8 } },
  { id: 'rain', words: [trWord('yagmur'), /^yagmurl[iu]$/, /^yagish(l[iu])?$/, /^cisel/, /^(rain|rainy|raining|rains|rainfall|drizzle)$/], set: { rain: 0.7 } },
  { id: 'downpour', words: [trWord('saganak'), /^downpours?$/], set: { rain: 0.9 } },
  { id: 'wind', words: [trWord('ruzgar'), /^ruzgarl[iu]$/, /^(wind|windy|winds|gale|gales|gusts?|gusty)$/], set: { wind: 0.65 } },
  { id: 'breeze', words: [trWord('esinti'), /^meltem/, /^(breeze|breezy)$/], set: { wind: 0.35 } },
  { id: 'fog', words: [trWord('sis'), /^sisl[iu]$/, /^pus$/, /^puslu$/, /^(fog|foggy|mist|misty)$/], set: { fog: 0.6 } },
];
const WINDY = ['sandstorm', 'storm', 'wind', 'breeze'];
// intensity words in the same text: heavy +0.15, light -0.25 (never below 0.2); "ş" is "sh" here (şiddetli)
const HEAVY = [/^yogun/, /^shiddetli/, /^kuvvetli/, /^(heavy|strong|dense|thick|violent)$/];
const LIGHT = [/^hafif/, /^(light|gentle|slight)$/];
const NARRATION_WEIGHT = 0.8; // the narration only talks about the weather; the place shows it
const SFX_WEATHER = { rain: { rain: 0.6 }, wind: { wind: 0.5 } };

const wtext = (v) => {
  let t = ` ${String(v == null ? '' : v).toLocaleLowerCase('tr').replace(/ş/g, 'sh').replace(/ı/g, 'i').replace(/ğ/g, 'g').replace(/ç/g, 'c')
    .replace(/ö/g, 'o').replace(/ü/g, 'u').replace(/â/g, 'a').replace(/î/g, 'i').replace(/û/g, 'u').replace(/[^a-z0-9]+/g, ' ')} `;
  for (const p of WEATHER_IGNORE) t = t.replace(new RegExp(` ${p}[a-z]*`, 'g'), ' ');
  return t;
};

/** { values: {rain, wind, fog}, rules: [ids] } of one text. */
function weatherOfText(text, weight = 1) {
  let t = wtext(text);
  const values = { rain: 0, wind: 0, fog: 0 };
  const rules = [];
  const toks = () => t.split(' ').filter(Boolean);
  const heavy = HEAVY.some((w) => toks().some((x) => w.test(x)));
  const light = LIGHT.some((w) => toks().some((x) => w.test(x)));
  for (const r of WEATHER_RULES) {
    let hit = false;
    for (const p of r.phrases || []) {
      const re = new RegExp(` ${p}[a-z]*`, 'g');
      if (re.test(t)) { hit = true; t = t.replace(re, ' '); }
    }
    if (!hit && !r.words.some((w) => toks().some((x) => w.test(x)))) continue;
    rules.push(r.id);
    for (const [k, v] of Object.entries(r.set)) {
      const adj = Math.max(0.2, Math.min(1, v + (heavy ? 0.15 : 0) - (light ? 0.25 : 0))) * weight;
      values[k] = Math.max(values[k], adj);
    }
  }
  return { values, rules };
}

/**
 * Weather of one scene, decided in code (job 10): place (location id, name, description) at full strength,
 * narration at NARRATION_WEIGHT, then the sfx tag: rain -> rain >= 0.6, wind -> wind >= 0.5, whoosh -> wind >= 0.6
 * only if a wind/storm word was found (alone it is a swoosh transition). Indoor/space zeroing is shotSpec's job.
 * @returns {{ rain: number, wind: number, fog: number }} two decimals
 */
function weatherFor(scene) {
  const s = scene || {};
  const l = s.location || {};
  const parts = [weatherOfText([l.id, l.name, l.description].filter(Boolean).join(' ')), weatherOfText(s.text, NARRATION_WEIGHT)];
  const out = { rain: 0, wind: 0, fog: 0 };
  for (const p of parts) for (const k of Object.keys(out)) out[k] = Math.max(out[k], p.values[k]);
  const tag = s.sfx ? String(s.sfx).toLowerCase().trim() : '';
  for (const [k, v] of Object.entries(SFX_WEATHER[tag] || {})) out[k] = Math.max(out[k], v);
  if (tag === 'whoosh' && parts.some((p) => p.rules.some((r) => WINDY.includes(r)))) out.wind = Math.max(out.wind, 0.6);
  for (const k of Object.keys(out)) out[k] = Math.round(out[k] * 100) / 100;
  return out;
}

/**
 * Weather for every scene of a script: scenes sharing a location.id get the per-channel maximum of the place
 * (the same place keeps one weather, so harmonizeShots never has to fight it). Returns weather per index.
 */
function weatherForScenes(scenes = []) {
  const own = scenes.map((s) => weatherFor(s));
  const byId = new Map();
  scenes.forEach((s, i) => {
    const id = s && s.location && s.location.id;
    if (!id) return;
    const cur = byId.get(id) || { rain: 0, wind: 0, fog: 0 };
    for (const k of Object.keys(cur)) cur[k] = Math.max(cur[k], own[i][k]);
    byId.set(id, cur);
  });
  return scenes.map((s, i) => {
    const id = s && s.location && s.location.id;
    return id ? { ...byId.get(id) } : own[i];
  });
}

/** Short prompt text of a weather value, or '' when calm: "rain 0.85, wind 0.8". */
function weatherText(w) {
  return w ? ['rain', 'wind', 'fog'].filter((k) => w[k] > 0).map((k) => `${k} ${w[k]}`).join(', ') : '';
}

/** shotSpec time of day for a script time_of_day label, or null. */
function timeOfDayFor(location) {
  const t = location && plain(location.time_of_day).trim();
  return (t && TIME_MAP[t]) || null;
}

/** Sound info for an sfx tag: { tag, tr, en, weather|undefined }; unknown tags are passed through. */
function sfxInfo(tag) {
  if (!tag) return null;
  const t = String(tag).toLowerCase().trim();
  return { tag: t, ...(SFX_INFO[t] || { tr: t, en: t }) };
}

/** 3D landmark types that the given 2D prop names / narration text correspond to (deduplicated). */
function landmarksFor(...texts) {
  const toks = tokensIgnoring(texts.flat().filter(Boolean).join(' '));
  return [...new Set(PROP_LANDMARK.filter((p) => p.words.some((w) => hasWord(toks, w))).map((p) => p.landmark))];
}

/**
 * shotSpec PROPS types for a scene: narration text and location.props (listOnly words only count in props).
 * Deduplicated, in PROP_3D order.
 */
function propsFor(text, props = []) {
  const all = tokensIgnoring([text, ...props].filter(Boolean).join(' '));
  const listed = tokensIgnoring(props.filter(Boolean).join(' '));
  return PROP_3D.filter((p) => p.words.some((w) => hasWord(all, w)) || (p.listOnly || []).some((w) => hasWord(listed, w))).map((p) => p.prop);
}

module.exports = { environmentFor, timeOfDayFor, sfxInfo, weatherFor, weatherForScenes, weatherText, WEATHER_RULES, WEATHER_IGNORE, landmarksFor, propsFor, trWord, backgroundOf, BACKGROUND_ENV, KEYWORD_ENV, TIME_MAP, SFX_INFO, PROP_LANDMARK, PROP_3D, DEFAULT_ENV };
