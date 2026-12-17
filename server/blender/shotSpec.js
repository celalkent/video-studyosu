// Shot specification: a small JSON language that describes one 3D shot. Templates and the LLM
// produce it; scenes/generic.py builds it in Blender. Everything is validated and clamped here,
// so Blender only ever receives known element types and sane numbers (keeps scenes within the
// RTX 4050 / 6 GB budget too: bounded counts, no arbitrary file paths).
//
// {
//   seconds: 3..12,
//   environment: { preset: <ENVIRONMENTS>, timeOfDay: 'morning'|'noon'|'afternoon'|'sunset'|'night', haze: 0..1, dust: bool,
//                  weather: { rain: 0..1, wind: 0..1, fog: 0..1 } },
//     indoor presets (INDOOR) take no landmarks: they are dropped here.
//     weather (job 10) is always present (default 0, two decimals). It is set by CODE (locationMap.weatherFor, applied
//     in director.enforceEnvironments from the scene's place, narration and sfx), never by the LLM. Indoors (INDOOR)
//     and in space every value is 0: no rain, wind or fog in a room or on the moon. Blender bounds the rain streak
//     count by the rain value (python/builders/weather.py RAIN_MAX_STREAKS), so 1 is the VRAM-safe maximum.
//   landmarks: [{ type: 'pyramid'|'obelisk'|'temple'|'rocks'|'palm', at: [x, y], scale, rotation }],   ≤ 8
//   props: [{ type: <PROPS>, at: [x, y], scale, rotation, state?: 'open'|'closed' (umbrella), on?: 'prop:N' }],  ≤ 10
//     small objects drawn in code (builders/props.py); valid indoors too. tree and cloud are outdoor only
//     (dropped indoors). on: 'prop:N' puts a book/computer/flask on table N (its "at" becomes the table's).
//   characters: [{ asset: <registry id>, at: [x, y], facing: deg, costume?: 'casual'|'egyptian', holds?: 'prop:N', actions: [  ≤ 2
//       { type: 'walk', to: [x, y] } | { type: 'turn', face: 'camera'|'landmark:N'|[x, y] } |
//       { type: 'point', at: 'landmark:N'|[x, y, z] } | { type: 'wave' } | { type: 'idle', seconds } |
//       { type: 'talk', seconds } ] }],
//   camera: { move: 'static'|'dolly'|'push_in'|'orbit'|'crane_up'|'reveal', subject: 'character:N'|'landmark:N',
//             reveal: 'landmark:N', lens: 18..85, side: 'left'|'right' }
// }
// Coordinates in metres, Z up; the camera looks roughly toward +Y.

// THE list of 3D environments (scenes/generic.py builds each one; locationMap.js maps 2D places onto them).
const ENVIRONMENTS = ['desert', 'grassland', 'studio', 'room', 'classroom', 'lab', 'beach', 'city', 'space'];
// Closed sets: indoor rooms take no landmarks; landmarks (pyramid, rocks, palm...) only make sense outdoors.
const INDOOR = ['studio', 'room', 'classroom', 'lab'];
const OUTDOOR = ENVIRONMENTS.filter((e) => !INDOOR.includes(e));
// 'night': moonlight + starry sky outdoors, lamps on and a dark window indoors. space is always "night".
const TIMES = ['morning', 'noon', 'afternoon', 'sunset', 'night'];
const LANDMARKS = ['pyramid', 'obelisk', 'temple', 'rocks', 'palm'];
// Props (job 9): must match PROPS in python/builders/props.py (a test checks this). The 2D prop names of
// the script map onto them in locationMap.js PROP_3D.
const PROPS = ['umbrella', 'table', 'book', 'computer', 'flask', 'chair', 'tree', 'cloud'];
const OUTDOOR_PROPS = ['tree', 'cloud'];          // make no sense in a room: dropped indoors
const ON_TABLE = ['book', 'computer', 'flask'];   // may stand on a table ("on": "prop:N")
const HOLDABLE = ['umbrella', 'book', 'flask'];   // a character may hold them in the right hand
const UMBRELLA_STATES = ['open', 'closed'];
const ACTIONS = ['walk', 'turn', 'point', 'wave', 'idle', 'talk'];
const MOVES = ['static', 'dolly', 'push_in', 'orbit', 'crane_up', 'reveal'];
// Must match the @costume("...") registrations in python/builders/actors.py (a test checks this).
// No costume = 'casual' (default applied in actors.py); 'egyptian' is only for ancient Egypt topics.
const COSTUMES = ['casual', 'egyptian'];
const MAX = { landmarks: 8, props: 10, characters: 2, actions: 6 };
// Weather channels (job 10): must match WEATHER in python/builders/weather.py (a test checks this).
const WEATHER = ['rain', 'wind', 'fog'];
const NO_WEATHER = ['space', ...INDOOR];

class SpecError extends Error {
  constructor(message) { super(message); this.name = 'SpecError'; }
}

const num = (v, lo, hi, def) => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : def;
};
const xy = (v, def = [0, 0], lim = 200) => (Array.isArray(v) && v.length >= 2 ? [num(v[0], -lim, lim, def[0]), num(v[1], -lim, lim, def[1])] : def);
const xyz = (v) => (Array.isArray(v) && v.length >= 3 ? [num(v[0], -300, 300, 0), num(v[1], -300, 300, 0), num(v[2], -10, 200, 0)] : null);
const oneOf = (v, list, def) => (list.includes(v) ? v : def);

// counts.lmMap (optional): original landmark index -> kept index, set when unknown landmark types were dropped.
function ref(v, kind, counts) {
  if (typeof v !== 'string') return null;
  const m = /^(landmark|character):(\d)$/.exec(v);
  if (!m || (kind && m[1] !== kind)) return null;
  if (m[1] === 'landmark' && counts.lmMap) return counts.lmMap.has(Number(m[2])) ? `landmark:${counts.lmMap.get(Number(m[2]))}` : null;
  return Number(m[2]) < counts[m[1]] ? v : null;
}

/** { rain, wind, fog } in 0..1 (two decimals); all 0 for indoor presets and space. Idempotent. */
function normalizeWeather(w, preset) {
  const src = w && typeof w === 'object' ? w : {};
  const off = NO_WEATHER.includes(preset);
  return Object.fromEntries(WEATHER.map((k) => [k, off ? 0 : Math.round(num(src[k], 0, 1, 0) * 100) / 100]));
}

/**
 * A character must face the camera when it talks or waves. Walks the action list tracking whether the
 * character currently faces the camera (facing 180 = toward camera) and inserts {turn: camera} before
 * a talk/wave when it does not. walk/point change the heading; turn sets it; idle/talk/wave keep it.
 * The result never exceeds MAX.actions: when inserts overflow, other actions are dropped (last
 * droppable first) so talk/wave and the turn that precedes them survive.
 */
function faceCameraBeforeSpeech(actions, facing) {
  let facesCamera = Math.abs((((facing - 180) % 360) + 540) % 360 - 180) < 1;
  const out = [];
  for (const a of actions) {
    if (a.type === 'walk' || a.type === 'point') facesCamera = false;
    else if (a.type === 'turn') facesCamera = a.face === 'camera';
    else if ((a.type === 'talk' || a.type === 'wave') && !facesCamera) {
      out.push({ type: 'turn', face: 'camera' });
      facesCamera = true;
    }
    out.push(a);
  }
  const isSpeech = (a) => a.type === 'talk' || a.type === 'wave';
  const protectedAt = (i) => isSpeech(out[i]) || (out[i].type === 'turn' && out[i].face === 'camera' && out[i + 1] && isSpeech(out[i + 1]));
  while (out.length > MAX.actions) {
    let k = -1;
    for (let i = out.length - 1; i >= 0; i--) if (!protectedAt(i)) { k = i; break; }
    out.splice(k < 0 ? out.length - 1 : k, 1);
  }
  return out;
}

/**
 * Validates and normalises a spec. Throws SpecError for structural problems (spec not an object, character asset
 * missing from the library); clamps numbers. Unknown prop / landmark / action types are DROPPED instead (a retry
 * loop that fails 3 times would stop the whole video): references are re-pointed to the kept lists, and a Turkish
 * note is pushed to the optional `warnings` array (the returned spec stays clean, Blender never sees it).
 */
function normalizeShot(input, { assets = null, warnings = null } = {}) {
  const warn = (m) => { if (warnings) warnings.push(m); };
  if (!input || typeof input !== 'object') throw new SpecError('shot spec must be an object');
  const env = input.environment || {};
  const preset = oneOf(env.preset, ENVIRONMENTS, 'studio'); // same fallback as generic.py FALLBACK_ENV
  const rawLandmarks = INDOOR.includes(preset) ? [] : (Array.isArray(input.landmarks) ? input.landmarks : []);
  const lmMap = new Map();
  const landmarks = [];
  rawLandmarks.slice(0, MAX.landmarks).forEach((l, i) => {
    if (!LANDMARKS.includes(l && l.type)) { warn(`bilinmeyen manzara türü "${l && l.type}" atlandı`); return; }
    lmMap.set(i, landmarks.length);
    landmarks.push({ type: l.type, at: xy(l.at, [0, 40]), scale: num(l.scale, 0.1, 3, 1), rotation: num(l.rotation, -360, 360, 0) });
  });
  const { props, remap } = normalizeProps(input.props, preset, warn);
  const counts = { landmark: landmarks.length, character: 0, lmMap };
  const rawChars = (Array.isArray(input.characters) ? input.characters : []).slice(0, MAX.characters);
  counts.character = rawChars.length;
  const held = new Set();
  const characters = rawChars.map((c, i) => {
    const asset = typeof c.asset === 'string' ? c.asset : 'procedural_guide';
    if (assets && !assets.has(asset)) throw new SpecError(`characters[${i}].asset "${asset}" is not in the asset library`);
    // LLMs write {"action":"walk"} or "talk" as often as {"type":"walk"}: accept those spellings
    const rawActions = (Array.isArray(c.actions) ? c.actions : []).map((a) => {
      if (typeof a === 'string') return { type: a.toLowerCase() };
      if (a && typeof a === 'object' && !a.type && typeof (a.action || a.name) === 'string') return { ...a, type: (a.action || a.name).toLowerCase() };
      return a && typeof a.type === 'string' ? { ...a, type: a.type.toLowerCase() } : a;
    });
    // an action of unknown type does nothing anyway: dropped, the rest of the character's actions stay
    const knownActions = rawActions.slice(0, MAX.actions).filter((a) => {
      if (ACTIONS.includes(a && a.type)) return true;
      warn(`bilinmeyen eylem türü "${a && a.type}" atlandı`);
      return false;
    });
    const actions = knownActions.map((a) => {
      const out = { type: a.type };
      if (a.type === 'walk') out.to = xy(a.to, [0, 0], 60);
      if (a.type === 'turn') out.face = a.face === 'camera' ? 'camera' : ref(a.face, 'landmark', counts) || xy(a.face, [0, -10]);
      if (a.type === 'point') out.at = ref(a.at, 'landmark', counts) || xyz(a.at) || (landmarks.length ? 'landmark:0' : [0, 20, 5]);
      if (['idle', 'talk', 'wave'].includes(a.type)) out.seconds = num(a.seconds, 0.3, 10, a.type === 'wave' ? 1.6 : 1);
      return out;
    });
    const facing = num(c.facing, -360, 360, 180);
    // unknown/missing costume: omitted, so the asset's plain default look is used
    const costume = typeof c.costume === 'string' && COSTUMES.includes(c.costume.toLowerCase()) ? c.costume.toLowerCase() : null;
    // holds: one holdable prop per character, each prop held by one character only; a held prop leaves its table
    const h = typeof c.holds === 'string' ? /^prop:(\d+)$/.exec(c.holds) : null;
    const k = h && remap.has(Number(h[1])) ? remap.get(Number(h[1])) : -1; // original index -> kept list
    const holds = k >= 0 && k < props.length && HOLDABLE.includes(props[k].type) && !held.has(k) ? `prop:${k}` : null;
    if (holds) { held.add(k); delete props[k].on; }
    return { asset, at: xy(c.at, [0, 0], 60), facing, ...(costume ? { costume } : {}), ...(holds ? { holds } : {}), actions: faceCameraBeforeSpeech(actions, facing) };
  });
  const cam = input.camera || {};
  const camera = {
    move: oneOf(cam.move, MOVES, 'dolly'),
    subject: ref(cam.subject, null, counts) || (characters.length ? 'character:0' : landmarks.length ? 'landmark:0' : null),
    reveal: ref(cam.reveal, 'landmark', counts),
    lens: num(cam.lens, 18, 85, 26),
    side: cam.side === 'left' ? 'left' : 'right',
  };
  // Büyük nesne yakındaysa yörünge (orbit) kamera kullanılmaz: dikey kadraj ~3 m genişlik görür, dönen kamera
  // 2 m'lik bir şemsiyeyi ya da büyük masayı kenardan keser (plan iş 19). Nesne küçültülmez; kamera, kadrajı
  // sabit tutan yavaş yaklaşmaya (push_in) çevrilir.
  if (camera.move === 'orbit' && bigPropNear(props, characters)) {
    camera.move = 'push_in';
    warn('büyük nesne kadraja sığsın diye yörünge kamera yavaş yaklaşmaya çevrildi');
  }
  const frames = input.frames == null ? null : Math.round(num(input.frames, 30, 600, 150));
  return {
    seconds: frames ? Math.round((frames / 30) * 1000) / 1000 : num(input.seconds, 3, 12, 5),
    ...(frames ? { frames } : {}),
    environment: {
      preset,
      timeOfDay: oneOf(env.timeOfDay, TIMES, 'afternoon'),
      haze: num(env.haze, 0, 1, 0.4),
      dust: env.dust !== false,
      weather: normalizeWeather(env.weather, preset),
    },
    landmarks,
    props,
    characters,
    camera,
  };
}

// Ekrandaki genişliği ≥ 2 m olan (yarıçap × ölçek ≥ 1 m) ve sunucunun yakınındaki nesne. Yarıçaplar
// python/builders/props.py RADIUS ile aynı (bulut gökyüzünde, uzak ağaçlar kadrajın derinindedir).
const BIG_RADIUS = { umbrella: 0.6, table: 0.8, chair: 0.35, tree: 1.6 };
function bigPropNear(props, characters) {
  const c = characters[0] ? characters[0].at : [0, 0];
  return props.some((p) => !p.on && (BIG_RADIUS[p.type] || 0) * p.scale >= 1 && Math.abs(p.at[0] - c[0]) <= 3.5 && p.at[1] - c[1] <= 4);
}

/**
 * props: unknown type -> dropped with a warning (like landmarks); outdoor-only types are dropped indoors and every
 * "on": "prop:N" is re-pointed to the kept list (an "on" that does not name an earlier-or-later table is removed).
 */
function normalizeProps(raw, preset, warn = () => {}) {
  const list = (Array.isArray(raw) ? raw : []).slice(0, MAX.props);
  const indoor = INDOOR.includes(preset);
  const kept = [];
  const newIndex = new Map();
  list.forEach((p, i) => {
    if (!PROPS.includes(p && p.type)) { warn(`bilinmeyen nesne türü "${p && p.type}" atlandı`); return; }
    if (indoor && OUTDOOR_PROPS.includes(p.type)) return;
    newIndex.set(i, kept.length);
    kept.push({ src: p, i });
  });
  const out = kept.map(({ src: p }) => {
    const o = { type: p.type, at: xy(p.at, [1.5, 0.5], 120), scale: num(p.scale, 0.3, 3, 1), rotation: num(p.rotation, -360, 360, 0) };
    if (p.type === 'umbrella') o.state = UMBRELLA_STATES.includes(p.state) ? p.state : 'open';
    return o;
  });
  kept.forEach(({ src: p }, k) => {
    const m = typeof p.on === 'string' ? /^prop:(\d+)$/.exec(p.on) : null;
    if (!m || !ON_TABLE.includes(p.type)) return;
    const t = newIndex.get(Number(m[1]));
    if (t === undefined || t === k || out[t].type !== 'table') return;
    out[k].on = `prop:${t}`;
    out[k].at = out[t].at.slice();
  });
  return { props: out, remap: newIndex };
}

// The first deliverable, now as data.
const EGYPT_SHOT = {
  seconds: 5,
  environment: { preset: 'desert', timeOfDay: 'afternoon', haze: 0.4, dust: true },
  landmarks: [
    { type: 'pyramid', at: [14, 46], scale: 1 },
    { type: 'pyramid', at: [-36, 108], scale: 0.85, rotation: 17 },
    { type: 'pyramid', at: [40, 150], scale: 0.62, rotation: -11 },
    { type: 'obelisk', at: [-13, 12], scale: 1 },
    { type: 'rocks', at: [0, 20], scale: 1 },
  ],
  characters: [{
    asset: 'procedural_guide', at: [-3.6, 0], facing: 90, costume: 'egyptian',
    actions: [{ type: 'walk', to: [-0.2, 0] }, { type: 'turn', face: 'camera' }, { type: 'point', at: 'landmark:0' }],
  }],
  camera: { move: 'reveal', subject: 'character:0', reveal: 'landmark:0', lens: 26, side: 'right' },
};

module.exports = { bigPropNear, faceCameraBeforeSpeech, normalizeShot, normalizeWeather, WEATHER, NO_WEATHER, SpecError, EGYPT_SHOT, ENVIRONMENTS, INDOOR, OUTDOOR, TIMES, LANDMARKS, PROPS, OUTDOOR_PROPS, ON_TABLE, HOLDABLE, ACTIONS, MOVES, COSTUMES, MAX };
