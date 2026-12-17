// Centralized lighting configuration of the 2.5D engine. One "rig" per video, built from the background motif,
// the style and the plan palette. Everything that is lit reads it: sky, environment colours (grade / aerial
// perspective), form-shading gradients of characters and props (light direction), shadows, rim light and the
// cinematic grade. So the light direction and colour temperature are the same on every element of a scene.
//
//   Sade      → daylight moods (bright, clean, soft shadows)
//   Sinematik → golden hour / warm lamp light (contrast and long shadows, but never murky: exposure stays up)
// CommonJS: pure functions, testable in node.
const { mix, hexToHsl, hslToHex } = require('../theme');
const { ZC } = require('./projection');

// Where the key light comes from, per motif (share of the screen; y < 0 = above the frame)
const MOTIF_LIGHT = {
  doga: { env: 'outdoor', sun: [0.76, 0.14] },
  gokyuzu: { env: 'outdoor', sun: [0.72, 0.12] },
  sehir: { env: 'outdoor', sun: [0.3, 0.13] },
  antik: { env: 'outdoor', sun: [0.26, 0.15] },
  deniz: { env: 'underwater', sun: [0.36, -0.05] },
  uzay: { env: 'space', sun: [0.8, 0.2] },
  sinif: { env: 'indoor', sun: [0.9, 0.24] },
  'ic-mekan': { env: 'indoor', sun: [0.14, 0.22] },
  laboratuvar: { env: 'lab', sun: [0.66, 0.02] },
};

// Light moods. key: direct light, ambient: sky/fill light, shadow: tint of shaded sides (never pure black),
// rim: back light on silhouettes, haze: atmospheric perspective colour, sky*: background gradient.
const MOODS = {
  day: {
    key: '#fff4dc', ambient: '#d9e7fb', shadow: '#34416f', rim: '#ffffff', haze: '#dce9f4',
    skyTop: '#5b98dc', skyMid: '#9dc7ec', skyBottom: '#e6f1f6', hazeStrength: 0.7, shadowAlpha: 0.3, castLen: 0.9, rimStrength: 0.55, bloom: 0.55,
  },
  golden: {
    key: '#ffc47e', ambient: '#c4bcc8', shadow: '#40333f', rim: '#ffd39b', haze: '#f3c7a0',
    skyTop: '#3f5891', skyMid: '#c98d88', skyBottom: '#ffd79e', hazeStrength: 0.78, shadowAlpha: 0.38, castLen: 2.1, rimStrength: 1, bloom: 1, low: true,
  },
  indoorDay: {
    key: '#fff2da', ambient: '#f1e8da', shadow: '#3e3343', rim: '#fff4de', haze: '#f2e7d7',
    skyTop: '#8fc3ec', skyMid: '#b9dcf3', skyBottom: '#eef6f8', hazeStrength: 0.25, shadowAlpha: 0.28, castLen: 1, rimStrength: 0.5, bloom: 0.6,
  },
  indoorWarm: {
    key: '#ffc888', ambient: '#a1909a', shadow: '#2e2434', rim: '#ffc07c', haze: '#dcb995',
    skyTop: '#47578f', skyMid: '#d08f78', skyBottom: '#ffcf93', hazeStrength: 0.3, shadowAlpha: 0.36, castLen: 1.5, rimStrength: 0.9, bloom: 0.9, low: true,
  },
  lab: {
    key: '#eef8ff', ambient: '#dceaf3', shadow: '#23374d', rim: '#a3e5ff', haze: '#e4eff5',
    skyTop: '#b8dcf0', skyMid: '#d7ecf6', skyBottom: '#f2f8fb', hazeStrength: 0.25, shadowAlpha: 0.26, castLen: 0.6, rimStrength: 0.6, bloom: 0.5,
  },
  labNight: {
    key: '#c6ecff', ambient: '#7088a2', shadow: '#16263a', rim: '#73d9ff', haze: '#9bb7cc',
    skyTop: '#1e3050', skyMid: '#2e4a6e', skyBottom: '#4d6e90', hazeStrength: 0.3, shadowAlpha: 0.34, castLen: 0.7, rimStrength: 1, bloom: 0.9,
  },
  underwater: {
    key: '#c9f6ff', ambient: '#3a90b6', shadow: '#0d2f4c', rim: '#8be7ff', haze: '#3a8fb6',
    skyTop: '#86d7ec', skyMid: '#2f8cb5', skyBottom: '#145a85', hazeStrength: 0.85, shadowAlpha: 0.26, castLen: 0, rimStrength: 0.85, bloom: 0.9,
  },
  underwaterDeep: {
    key: '#aeeeff', ambient: '#2a7099', shadow: '#08223a', rim: '#7fe2ff', haze: '#2a7099',
    skyTop: '#5cbcd9', skyMid: '#1f6f98', skyBottom: '#0c3e63', hazeStrength: 0.9, shadowAlpha: 0.3, castLen: 0, rimStrength: 1, bloom: 1,
  },
  space: {
    key: '#fff0d4', ambient: '#4a5290', shadow: '#0a0b1c', rim: '#a8b8ff', haze: '#3d2f73',
    skyTop: '#05060f', skyMid: '#0d1131', skyBottom: '#211b47', hazeStrength: 0.3, shadowAlpha: 0.45, castLen: 1.6, rimStrength: 1, bloom: 1,
  },
};

// Extra moods for a scene location's time of day (remotion/locations.js)
Object.assign(MOODS, {
  morning: {
    key: '#ffe6c2', ambient: '#d6e2f2', shadow: '#3a4466', rim: '#fff0d8', haze: '#e9e4ec',
    skyTop: '#6f9fd6', skyMid: '#c3d6ea', skyBottom: '#f6e3cc', hazeStrength: 0.75, shadowAlpha: 0.3, castLen: 1.5, rimStrength: 0.75, bloom: 0.75, low: true,
  },
  night: {
    key: '#cfdcff', ambient: '#5d6b96', shadow: '#141a33', rim: '#a9c2ff', haze: '#4a5683',
    skyTop: '#0d1530', skyMid: '#22305a', skyBottom: '#4a5683', hazeStrength: 0.55, shadowAlpha: 0.4, castLen: 1.2, rimStrength: 1, bloom: 0.85,
  },
  indoorNight: {
    key: '#ffc27a', ambient: '#7f7286', shadow: '#241b2c', rim: '#ffb870', haze: '#b99a82',
    skyTop: '#121a36', skyMid: '#263561', skyBottom: '#40507e', hazeStrength: 0.3, shadowAlpha: 0.4, castLen: 1.3, rimStrength: 1, bloom: 1,
  },
});

// time_of_day (sabah | öğle | akşam | gece) → mood per environment
const TIME_MOOD = {
  outdoor: { sabah: 'morning', 'öğle': 'day', 'akşam': 'golden', gece: 'night' },
  indoor: { sabah: 'indoorDay', 'öğle': 'indoorDay', 'akşam': 'indoorWarm', gece: 'indoorNight' },
  lab: { sabah: 'lab', 'öğle': 'lab', 'akşam': 'lab', gece: 'labNight' },
  underwater: { sabah: 'underwater', 'öğle': 'underwater', 'akşam': 'underwaterDeep', gece: 'underwaterDeep' },
  space: { sabah: 'space', 'öğle': 'space', 'akşam': 'space', gece: 'space' },
};

// lighting (sıcak | soğuk | loş | parlak | doğal) → colour and intensity of the light points (key light, sun and
// lamp glows, bloom), plus the fill/shadow temperature that goes with it
const LIGHTING_MODS = {
  'sıcak': { key: ['#ffb066', 0.38], rim: ['#ffc47e', 0.3], ambient: ['#f3d6b8', 0.12], bloom: 1.15 },
  'soğuk': { key: ['#a8c8ff', 0.45], rim: ['#bfe0ff', 0.4], ambient: ['#b9cff0', 0.25], shadow: ['#1d3a66', 0.3], bloom: 0.9 },
  'loş': { key: ['#8a7f99', 0.2], bloom: 0.55, darkness: 0.22, shadowAlpha: 1.15 },
  'parlak': { ambient: ['#ffffff', 0.15], bloom: 1.3, darkness: -0.15, shadowAlpha: 0.85 },
  'doğal': {},
};

function applyLighting(mood, lighting) {
  const m = LIGHTING_MODS[lighting];
  if (!m) return mood;
  const out = { ...mood };
  for (const k of ['key', 'rim', 'ambient', 'shadow']) if (m[k]) out[k] = mix(mood[k], m[k][0], m[k][1]);
  if (m.bloom) out.bloom = mood.bloom * m.bloom;
  if (m.shadowAlpha) out.shadowAlpha = mood.shadowAlpha * m.shadowAlpha;
  return out;
}

const MOOD_FOR = {
  outdoor: ['day', 'golden'], indoor: ['indoorDay', 'indoorWarm'], lab: ['lab', 'labNight'],
  underwater: ['underwater', 'underwaterDeep'], space: ['space', 'space'],
};

function saturate(hex, k, l = 1) {
  const [h, s, li] = hexToHsl(hex);
  return hslToHex([h, Math.min(1, s * k), Math.min(1, li * l)]);
}

// palette: the video palette (theme.js buildTheme), design: normalized design, preset: quality preset
// loc (optional): the scene location { time_of_day, lighting } and its drawing seed. Without it the rig is the
// classic one (mood from the style), so videos without locations look exactly as before.
//   seed: "Yeniden çiz" variation — odd seeds mirror the place (light from the other side), the sun shifts a little
function buildRig(motif, design, palette, preset, loc = null, seed = 0) {
  const spec = MOTIF_LIGHT[motif] || MOTIF_LIGHT.gokyuzu;
  const cine = design.style === 'sinematik';
  const moodKey = loc && TIME_MOOD[spec.env][loc.time_of_day] ? TIME_MOOD[spec.env][loc.time_of_day] : MOOD_FOR[spec.env][cine ? 1 : 0];
  const mood = loc ? applyLighting(MOODS[moodKey], loc.lighting) : MOODS[moodKey];
  const accent = palette.accent;
  const base = (palette.palette && palette.palette[0]) || accent;
  const fog = preset ? preset.fog : 0.5;
  const lmod = (loc && LIGHTING_MODS[loc.lighting]) || {};
  const darkness = Math.max(0, Math.min(1, (design.darkness || 0) + (lmod.darkness || 0)));

  // Sun position: low and raking at golden hour; mirrored and nudged by the redraw seed
  const flip = seed % 2 === 1;
  const jitter = seed ? (((seed * 0.6180339) % 1) - 0.5) * 0.08 : 0;
  const sx = Math.max(0.06, Math.min(0.94, (flip ? 1 - spec.sun[0] : spec.sun[0]) + jitter));
  const sy0 = spec.sun[1];
  // Drawing variation of a seed (each candidate / video): a little warmer or cooler key light, more or less haze,
  // sun a bit higher or lower. The lighting value and time of day stay what the location says. seed 0: none.
  const frac = (k) => (seed ? (((seed * k) % 1) + 1) % 1 : 0.5);
  const warmth = (frac(0.5698403) - 0.5) * 2; // -1 cool … +1 warm
  const hazeK = seed ? 0.8 + frac(0.7548777) * 0.45 : 1;
  const sy = (mood.low && spec.env === 'outdoor' ? sy0 + 0.1 : sy0) + (seed ? (frac(0.3819660) - 0.5) * 0.08 : 0);
  let lx = Math.max(-0.92, Math.min(0.92, (sx - 0.5) * (mood.low ? 2.6 : 1.9)));
  if (spec.env === 'underwater') lx *= 0.4;
  const ly = -Math.sqrt(1 - lx * lx);

  const tint = (c, k) => mix(c, base, k);
  const rig = {
    env: spec.env, mood: moodKey, cine, flip,
    sun: { x: sx, y: sy }, lx, ly,
    key: seed ? mix(mood.key, warmth > 0 ? '#ffb46e' : '#9ec5ff', Math.abs(warmth) * 0.22) : mood.key,
    ambient: seed ? mix(mood.ambient, warmth > 0 ? '#ffd9a8' : '#bcd4ff', Math.abs(warmth) * 0.18) : mood.ambient,
    shadow: mood.shadow,
    rim: mix(mood.rim, accent, 0.18), rimStrength: mood.rimStrength,
    haze: tint(mood.haze, 0.1), hazeStrength: mood.hazeStrength * fog * 0.72 * hazeK,
    sky: [tint(mood.skyTop, 0.1), tint(mood.skyMid, 0.08), tint(mood.skyBottom, 0.06)],
    shadowAlpha: mood.shadowAlpha, castLen: mood.castLen, bloom: mood.bloom,
    accent, base,
  };
  // Light points of the place (sun, lamps, glows): colour and intensity come from the key light and bloom
  rig.points = { color: rig.key, intensity: mood.bloom };

  // grade: environment colour under this light (ambient fill, key temperature, style, darkness setting)
  const cache = new Map();
  rig.grade = (hex) => {
    if (cache.has(hex)) return cache.get(hex);
    let c = mix(hex, mood.ambient, 0.08);
    if (mood.low) c = mix(c, rig.key, 0.13);
    if (spec.env === 'underwater') c = mix(c, mood.haze, 0.28);
    if (spec.env === 'space') c = mix(c, mood.ambient, 0.16);
    if (cine) c = saturate(c, 0.9, 0.95);
    if (darkness > 0) c = mix(c, mood.shadow, darkness * 0.45);
    cache.set(hex, c);
    return c;
  };
  // Aerial perspective: farther = closer to the haze colour (and lighter, lower contrast)
  rig.air = (hex, d) => {
    const t = Math.max(0, Math.min(0.62, rig.hazeStrength * (1 - ZC / d)));
    return t > 0 ? mix(rig.grade(hex), rig.haze, t) : rig.grade(hex);
  };
  rig.lit = (hex, a = 0.22) => mix(hex, mix(rig.key, '#ffffff', 0.35), a);
  rig.shade = (hex, a = 0.3) => mix(hex, mood.shadow, a);
  return rig;
}

// Crossfade between two places: every colour and amount moves from rig a to rig b (t = 0..1), so the light of
// the shared defs (character shading, glows, shadows) changes over the same 0,5 s as the location layer.
function blendRig(a, b, t) {
  if (t <= 0) return a;
  if (t >= 1) return b;
  const n = (x, y) => x + (y - x) * t;
  let lx = n(a.lx, b.lx);
  let ly = n(a.ly, b.ly);
  const len = Math.hypot(lx, ly) || 1;
  lx /= len; ly /= len;
  const pick = t < 0.5 ? a : b;
  const cache = new Map();
  const rig = {
    env: pick.env, mood: pick.mood, cine: pick.cine, flip: pick.flip,
    sun: { x: n(a.sun.x, b.sun.x), y: n(a.sun.y, b.sun.y) }, lx, ly,
    key: mix(a.key, b.key, t), ambient: mix(a.ambient, b.ambient, t), shadow: mix(a.shadow, b.shadow, t),
    rim: mix(a.rim, b.rim, t), rimStrength: n(a.rimStrength, b.rimStrength),
    haze: mix(a.haze, b.haze, t), hazeStrength: n(a.hazeStrength, b.hazeStrength),
    sky: a.sky.map((c, i) => mix(c, b.sky[i], t)),
    shadowAlpha: n(a.shadowAlpha, b.shadowAlpha), castLen: n(a.castLen, b.castLen), bloom: n(a.bloom, b.bloom),
    accent: mix(a.accent, b.accent, t), base: mix(a.base, b.base, t),
  };
  rig.points = { color: rig.key, intensity: rig.bloom };
  rig.grade = (hex) => { if (!cache.has(hex)) cache.set(hex, mix(a.grade(hex), b.grade(hex), t)); return cache.get(hex); };
  rig.air = (hex, d) => mix(a.air(hex, d), b.air(hex, d), t);
  rig.lit = (hex, k) => mix(a.lit(hex, k), b.lit(hex, k), t);
  rig.shade = (hex, k) => mix(a.shade(hex, k), b.shade(hex, k), t);
  return rig;
}

module.exports = { MOTIF_LIGHT, MOODS, TIME_MOOD, LIGHTING_MODS, buildRig, blendRig };
