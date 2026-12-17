// 3D "director": turns a finished, timed script into one Blender shot per scene and renders the
// final MP4 with the narration the 2D pipeline already produced.
//   planShots()  - the LLM writes a shot spec per scene (validated by shotSpec.normalizeShot)
//   renderFilm() - one Blender job per scene on the GPU queue, cut exactly at the narration's
//                  scene boundaries, then composed with Remotion (voice, subtitles, music)
const path = require('path');
const { faceCameraBeforeSpeech, normalizeShot, normalizeWeather, WEATHER, ENVIRONMENTS, INDOOR, OUTDOOR, TIMES, LANDMARKS, PROPS, OUTDOOR_PROPS, ON_TABLE, HOLDABLE, ACTIONS, MOVES, COSTUMES, MAX } = require('./shotSpec');
const assetLib = require('./assets');
const locationMap = require('./locationMap');

const FPS = 30;

// One line per environment preset for the prompt (a test checks every ENVIRONMENTS entry is described).
const ENV_DESCRIPTIONS = {
  desert: 'sand dunes (ancient Egypt, deserts)',
  grassland: 'green meadow (nature, parks, countryside)',
  studio: 'neutral seamless backdrop, best for abstract topics with no real place',
  room: 'living room / home interior with a window and wooden floor',
  classroom: 'school classroom with a blackboard',
  lab: 'science laboratory with a worktop along the back wall',
  beach: 'sandy beach with the sea behind the presenter',
  city: 'city street between buildings, street lamps',
  space: 'moon surface under a starry black sky with the Earth above the horizon (space, planets, astronauts)',
};
const ENV_HELP = ENVIRONMENTS.map((e) => `${e}: ${ENV_DESCRIPTIONS[e] || e}`).join('; ');

// One line per prop type for the prompt (a test checks every PROPS entry is described).
const PROP_DESCRIPTIONS = {
  umbrella: 'rain umbrella, "state":"open"|"closed"; scale 1 = hand umbrella, 2-2.5 = beach parasol',
  table: 'table (0.76 m high), a desk or worktop',
  book: 'stack of books',
  computer: 'laptop computer with a lit screen',
  flask: 'laboratory flask (Erlenmeyer) with coloured liquid',
  chair: 'chair',
  tree: 'leafy tree, about 5 m (outdoor only)',
  cloud: 'cloud in the sky (outdoor only)',
};
const PROP_HELP = PROPS.map((p) => `${p}: ${PROP_DESCRIPTIONS[p] || p}`).join('; ');

function systemPrompt(characters) {
  return `You are the director of a short 3D explainer video rendered in Blender.
For EACH scene of the script you write one camera shot as JSON. Only this vocabulary exists:
- environment.preset: ${ENVIRONMENTS.join(' | ')}
  ${ENV_HELP}
  Indoor presets (${INDOOR.join(', ')}) have NO landmarks: leave "landmarks" empty there; landmarks only exist outdoors (${OUTDOOR.join(', ')}).
- environment.timeOfDay: ${TIMES.join(' | ')} (night: moon and stars outdoors, lamps on and a dark window indoors);  environment.haze: 0..1
- environment.weather {${WEATHER.join(', ')}} is fixed by the scene (the code sets it from the place, the narration and the sound; a scene line shows it as "weather: ... (fixed)"): do not set it, it is overwritten.
- landmarks (max 8): type ${LANDMARKS.join(' | ')}; at [x, y] in metres; scale 0.1..3; rotation degrees.
  The camera looks toward +y. Place big landmarks far away (pyramid y 40..150, temple y 25..60, obelisk y 10..30, palm y 6..40). Indoor scenes have no landmarks.
- props (max ${MAX.props}): small objects, indoors AND outdoors: type ${PROPS.join(' | ')}; at [x, y]; scale 0.3..3; rotation degrees.
  ${PROP_HELP}
  Put props where the camera sees them, next to the presenter: within 1.5 m beside it (|x - presenter x| <= 1.5) and from 0.5 m in front of it to 1.5 m behind it (y - presenter y -0.5..1.5), because the video is often portrait and the frame is narrow (a table at [1.2, 0.8] beside a presenter at [0, 0]); a parasol (umbrella scale 2+) 1.5-2 m to the side and 1 m behind; tree y 6..30, cloud y 25..80 (it floats high in the sky; a crane_up camera looks down and loses it).
  ${ON_TABLE.join(', ')} may stand on a table: {"type":"book","on":"prop:N"} where prop N is a table. ${OUTDOOR_PROPS.join(' and ')} are outdoor only (dropped in ${INDOOR.join(', ')}).
- characters (max 2): asset ${characters.map((c) => `"${c.id}" (${c.label || c.id})`).join(', ')}; at [x, y] near the origin (|x|,|y| < 6);
  facing degrees: 180 = facing the camera, 0 = back to the camera (toward +y), 90 = walking to the right (+x), -90 = to the left.
  optional "holds":"prop:N": the character holds prop N (${HOLDABLE.join(', ')}) in the right hand (an open umbrella is held over the head).
  optional costume: ${COSTUMES.map((c) => `"${c}"`).join(' | ')}. Omit it for the default, which is "casual". "egyptian" (linen kilt, gold belt, collar) ONLY when the topic or scene is about ancient Egypt; never for other topics. "casual" is a plain everyday look.
  actions (max 6, in order), each an object with a "type" key: ${ACTIONS.map((a) => `"${a}"`).join(', ')}.
  {"type":"walk","to":[x,y]} (about 1 m per second), {"type":"turn","face":"camera"|"landmark:N"|[x,y]}, {"type":"point","at":"landmark:N"},
  {"type":"wave","seconds":s}, {"type":"idle","seconds":s}, {"type":"talk","seconds":s}.
  The narrator character must face the camera and talk for most of each scene (at least 60% of its length): keep walks short (1-2 m at most) or omit them, and END every shot's actions with "turn camera" + "talk" (the code also enforces this). Never let a walk or a pointing arm take the scene.
- camera.move: ${MOVES.join(' | ')}; camera.subject: "character:N" or "landmark:N"; camera.reveal: "landmark:N" (only with move "reveal"); camera.lens 18..85 mm; camera.side "left" | "right".
Indexes N count from 0: the first landmark is "landmark:0", the first prop "prop:0", the first character "character:0".
Rules: each scene line may carry "environment: X (fixed)": use exactly that environment.preset. "objects" and "sound" describe the scene: show every object of the "objects" list and every object the narration names with the matching prop type (şemsiye -> umbrella, kitap -> book, bilgisayar -> computer, deney şişesi -> flask, masa -> table...) or landmark type (palm, rocks...); an object with no matching type is left out: do NOT invent one, and never use a prop or landmark that does not fit the scene. match each scene's narration and location; keep the same environment and character between scenes that share a place;
vary the camera move from scene to scene; a talking presenter (talk, facing the camera) suits explanations, point/reveal suits showing a landmark.
The actions should roughly fill the scene's length.
Example shot: {"environment":{"preset":"desert","timeOfDay":"afternoon","haze":0.4},"landmarks":[{"type":"pyramid","at":[14,46],"scale":1}],
"characters":[{"asset":"${characters[0] ? characters[0].id : 'procedural_guide'}","at":[-3,0],"facing":90,"costume":"egyptian","actions":[{"type":"walk","to":[-1.5,0]},{"type":"turn","face":"camera"},{"type":"talk","seconds":4}]}],
"camera":{"move":"reveal","subject":"character:0","reveal":"landmark:0","lens":26,"side":"right"}}
Never invent other types or fields. Answer ONLY with JSON: {"shots":[{...}, ...]} with exactly one shot per scene, in order.`;
}

function userPrompt({ topic, scenes, language }) {
  const weather = locationMap.weatherForScenes(scenes);
  const lines = scenes.map((s, i) => {
    const l = s.location;
    const parts = [];
    if (l) {
      parts.push(`place: ${l.name || ''}${l.description ? ` - ${l.description}` : ''}${l.time_of_day ? ` (${l.time_of_day})` : ''}`);
      const env = locationMap.environmentFor(l);
      if (env) parts.push(`environment: ${env.env} (fixed)`);
      const props = Array.isArray(l.props) ? l.props.filter(Boolean) : [];
      if (props.length) parts.push(`objects: ${props.join(', ')}`);
    }
    const snd = locationMap.sfxInfo(s.sfx);
    if (snd) parts.push(`sound: ${snd.tag}${snd.tr !== snd.tag ? ` (${snd.tr})` : ''}`);
    const env = l && locationMap.environmentFor(l);
    const w = locationMap.weatherText(normalizeWeather(weather[i], env ? env.env : null));
    if (w) parts.push(`weather: ${w} (fixed)`);
    return `${i + 1}. [${s.seconds.toFixed(1)} s] ${s.text}${parts.length ? ` | ${parts.join(' | ')}` : ''}`;
  });
  return `Topic: ${topic}\nNarration language: ${language}\nScenes (${scenes.length}):\n${lines.join('\n')}`;
}

/**
 * The script's place decides the 3D environment (code, not the LLM). Scenes without a location keep
 * the LLM's choice. Runs BEFORE harmonizeShots: same location.id always maps to the same preset and
 * time of day, so harmonizeShots (which copies the first shot's environment for a repeated id) never
 * undoes or contradicts it.
 * Job 10: environment.weather is always the code's (locationMap.weatherForScenes over `all`, the whole
 * script, so a place keeps one weather even when only some of its scenes are re-planned); the LLM's value is
 * overwritten. Indoor presets and space get no weather (shotSpec.normalizeWeather).
 * @returns {{ shots: object[], warnings: string[] }}
 */
function enforceEnvironments(shots, scenes = [], all = scenes) {
  const warnings = [];
  const allWeather = locationMap.weatherForScenes(all);
  const weatherAt = (sc) => {
    const k = all.indexOf(sc);
    return k >= 0 ? allWeather[k] : locationMap.weatherFor(sc);
  };
  const out = shots.map((shot, i) => {
    const sc = scenes[i];
    const loc = sc && sc.location;
    const env = locationMap.environmentFor(loc);
    let next = shot;
    if (env) {
      const time = locationMap.timeOfDayFor(loc);
      const cur = shot.environment || {};
      if (cur.preset !== env.env || (time && cur.timeOfDay !== time)) {
        if (cur.preset !== env.env) warnings.push(`Çekim ${i + 1}: ortam "${cur.preset}" yerine mekâna uygun "${env.env}" yapıldı`);
        next = { ...shot, environment: { ...cur, preset: env.env, ...(time ? { timeOfDay: time } : {}) } };
        // moved indoors: landmarks go, and normalizeShot re-points any landmark reference (camera, point)
        const outdoorOnly = (shot.props || []).some((p) => OUTDOOR_PROPS.includes(p.type));
        if (INDOOR.includes(env.env) && ((shot.landmarks || []).length || outdoorOnly)) next = normalizeShot(next);
      }
    }
    if (sc && next.environment) {
      const cur = next.environment;
      const w = normalizeWeather(weatherAt(sc), cur.preset);
      const calm = WEATHER.every((k) => !w[k]);
      if (cur.weather === undefined ? !calm : JSON.stringify(cur.weather) !== JSON.stringify(w)) {
        next = { ...next, environment: { ...cur, weather: w } };
      }
    }
    return next;
  });
  return { shots: out, warnings };
}

/**
 * Cross-shot consistency (pure; the input is not mutated). Wrong shots are fixed, never rejected:
 *  (a) the main character (characters[0]) is the asset of the first shot that has a character;
 *      the costume and everything else of the shot is kept. Extra characters are left alone
 *      (removing them would shift "character:N" references in the camera/actions).
 *  (b) scenes sharing a script location.id get the environment of the first shot seen for that id.
 *      Scenes without location.id are untouched.
 * @returns {{ shots: object[], warnings: string[] }}
 */
function harmonizeShots(shots, scenes = []) {
  const warnings = [];
  let main = null;
  const envByLocation = new Map();
  const out = shots.map((shot, i) => {
    let s = shot;
    const lead = s.characters && s.characters[0];
    if (lead) {
      if (!main) main = lead.asset;
      else if (lead.asset !== main) {
        warnings.push(`Çekim ${i + 1}: ana karakter "${lead.asset}" yerine "${main}" yapıldı`);
        s = { ...s, characters: s.characters.map((c, k) => (k === 0 ? { ...c, asset: main } : c)) };
      }
    }
    const locId = scenes[i] && scenes[i].location && scenes[i].location.id;
    if (locId !== undefined && locId !== null && locId !== '') {
      if (!envByLocation.has(locId)) envByLocation.set(locId, { index: i, env: s.environment });
      else {
        const first = envByLocation.get(locId);
        if (JSON.stringify(first.env) !== JSON.stringify(s.environment)) {
          warnings.push(`Çekim ${i + 1}: "${locId}" mekânı için ortam, çekim ${first.index + 1} ile aynı yapıldı`);
          s = { ...s, environment: { ...first.env } };
        }
      }
    }
    return s;
  });
  return { shots: out, warnings };
}

// Job 11: the presenter talks to the camera for most of every narrated scene.
// Walking speeds (m/s) as the Blender side builds them: python/builders/actors.py measures the mannequin's walk clip
// (~0.96) and fixes procedural_guide at 1.03 (a test checks that number); unknown assets use the slower value.
const WALK_SPEED = 0.95;
const WALK_SPEEDS = { procedural_guide: 1.03 };
const SPEAK = {
  walkShare: 0.3,   // walking may take at most 30% of the scene
  talkShare: 0.6,   // facing the camera and talking: at least 60%
  minWalk: 0.4,     // m; a shorter walk is not worth a gait cycle and is removed
  turnSec: 0.6,     // estimated time of one turn
  walkExtra: 0.3,   // turn-before-walk allowance
  pointSec: 1.5,    // a pointing arm that is followed by other actions (python run_actions)
  waveMax: 1.6,     // a greeting wave is capped to this
  gestureMinScene: 4, // point/wave only in scenes at least this long (s)
  maxTalk: 10,      // shotSpec limit for one talk action (python fills the rest of the shot with talk)
};

/**
 * Narrated shots: the main character (characters[0]) faces the camera and talks for most of the scene (pure; the
 * input is not mutated). Per shot: walks are shortened (direction kept) or removed so they take <= 30% of the
 * scene (none under 3 s); idle and old talk actions are replaced by ONE closing talk that fills the remaining time
 * (a "turn camera" is inserted before it by shotSpec.faceCameraBeforeSpeech); long waves are capped; if the talk
 * would still be under 60%, point, then wave, then walk are dropped in that order. Shots without a character or
 * a narration text are untouched. Idempotent.
 * @returns {{ shots: object[], warnings: string[] }}
 */
function ensureSpeaking(shots, scenes = []) {
  const warnings = [];
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  const out = shots.map((shot, i) => {
    const lead = shot.characters && shot.characters[0];
    const sc = scenes[i];
    if (!lead || !sc || !String(sc.text || '').trim()) return shot;
    const total = shot.frames ? shot.frames / FPS : shot.seconds;
    const speed = WALK_SPEEDS[lead.asset] || WALK_SPEED;
    const attempt = (level) => {
      let pos = lead.at;
      let walkLeft = total < 3 || level >= 3 ? 0 : Math.max(0, (total * SPEAK.walkShare - SPEAK.walkExtra) * speed);
      let pointed = false;
      let waved = false;
      const acts = [];
      for (const a of lead.actions) {
        if (a.type === 'talk' || a.type === 'idle') continue;
        if (a.type === 'walk') {
          const d = dist(pos, a.to);
          const allow = d <= walkLeft + 0.01 ? d : walkLeft;
          if (allow < SPEAK.minWalk) continue;
          const to = allow >= d ? a.to : [0, 1].map((k) => Math.round((pos[k] + (a.to[k] - pos[k]) * (allow / d)) * 1000) / 1000);
          acts.push({ ...a, to });
          walkLeft -= Math.min(allow, d);
          pos = to;
        } else if (a.type === 'point') {
          if (level >= 1 || pointed || total < SPEAK.gestureMinScene) continue;
          pointed = true;
          acts.push(a);
        } else if (a.type === 'wave') {
          if (level >= 2 || waved || total < SPEAK.gestureMinScene) continue;
          waved = true;
          acts.push({ ...a, seconds: Math.min(a.seconds, SPEAK.waveMax) });
        } else if (a.type === 'turn' && a.face === 'camera' && acts.length && acts[acts.length - 1].type === 'turn' && acts[acts.length - 1].face === 'camera') {
          continue;
        } else acts.push(a);
      }
      acts.push({ type: 'talk', seconds: 1 });
      const list = faceCameraBeforeSpeech(acts, lead.facing);
      let p = lead.at;
      let fixed = 0;
      for (const a of list) {
        if (a.type === 'walk') { fixed += dist(p, a.to) / speed + SPEAK.walkExtra; p = a.to; }
        else if (a.type === 'turn') fixed += SPEAK.turnSec;
        else if (a.type === 'point') fixed += SPEAK.pointSec;
        else if (a.type === 'wave') fixed += a.seconds;
      }
      const rest = total - fixed;
      const talk = Math.min(SPEAK.maxTalk, Math.max(1, Math.floor(rest * 10) / 10));
      list[list.length - 1] = { type: 'talk', seconds: talk };
      return { list, share: rest / total };
    };
    let best = attempt(0);
    for (let level = 1; level <= 3 && best.share < SPEAK.talkShare; level++) best = attempt(level);
    const actions = best.list;
    if (JSON.stringify(actions) === JSON.stringify(lead.actions)) return shot;
    const walkM = (acts) => acts.filter((a) => a.type === 'walk').reduce((m, a) => m + a.to[0] * 1000 + a.to[1], 0);
    const hadWalk = lead.actions.some((a) => a.type === 'walk');
    const hasWalk = actions.some((a) => a.type === 'walk');
    const notes = [];
    if (hadWalk && !hasWalk) notes.push('yürüyüş kaldırıldı');
    else if (hadWalk && walkM(lead.actions) !== walkM(actions)) notes.push('yürüyüş kısaltıldı');
    const oldTalk = lead.actions.filter((a) => a.type === 'talk');
    if (!oldTalk.length) notes.push('konuşma eklendi');
    else if (oldTalk.length !== 1 || oldTalk[0].seconds !== actions[actions.length - 1].seconds) notes.push('konuşma süresi sahneye göre ayarlandı');
    const types = (acts) => acts.filter((a) => a.type === 'point' || a.type === 'wave' || a.type === 'idle').map((a) => a.type).join();
    if (types(lead.actions) !== types(actions)) notes.push('işaret/el sallama/bekleme eylemleri sadeleştirildi');
    if (shot.camera && typeof shot.camera.subject === 'string' && shot.camera.subject.startsWith('landmark')) notes.push('kamera manzaraya bakıyor, karakter yine de kameraya döndürüldü');
    warnings.push(`Çekim ${i + 1}: ${notes.length ? notes.join(', ') : 'karakterin eylemleri kameraya dönük konuşacak şekilde düzenlendi'}`);
    return { ...shot, characters: shot.characters.map((c, k) => (k === 0 ? { ...c, actions } : c)) };
  });
  return { shots: out, warnings };
}

/**
 * Narration/props <-> shot fit. For each scene, the 3D types that its narration text or location.props
 * mention but the shot lacks:
 *  - landmark types (locationMap.landmarksFor, PROP_LANDMARK): outdoor shots only; indoor shots (shotSpec
 *    INDOOR) take no landmarks, so nothing could satisfy the scene there;
 *  - prop types (locationMap.propsFor, PROP_3D): every shot, indoors too, except the outdoor-only props
 *    (tree, cloud) in an indoor shot.
 * @returns {{ index: number, missing: string[] }[]} landmark types first, then prop types
 */
function findMissing(shots, scenes = []) {
  const out = [];
  shots.forEach((shot, i) => {
    const sc = scenes[i];
    if (!sc) return;
    const indoor = Boolean(shot.environment && INDOOR.includes(shot.environment.preset));
    const props = sc.location && Array.isArray(sc.location.props) ? sc.location.props : [];
    const haveLm = new Set((shot.landmarks || []).map((l) => l.type));
    const haveProp = new Set((shot.props || []).map((p) => p.type));
    const missing = [
      ...(indoor ? [] : locationMap.landmarksFor(sc.text, props).filter((t) => !haveLm.has(t))),
      ...locationMap.propsFor(sc.text, props).filter((t) => !haveProp.has(t) && !(indoor && OUTDOOR_PROPS.includes(t))),
    ];
    if (missing.length) out.push({ index: i, missing });
  });
  return out;
}

/**
 * Job 21: the props a scene names that the director still left out (its re-plan failed or missed them again) are
 * added by the code, next to where the main character ends up; builders/framing.py then fits them into the frame.
 * Desk props (book, computer, flask) stand on a table (an existing one, or a new one). An open umbrella is kept
 * small (scale 1) so all of it fits a portrait frame (job 19). Landmarks are not added. Never past MAX.props.
 * @returns {{ shots: object[], warnings: string[] }} new shot objects; the input is not changed
 */
const ADD_AT = { umbrella: [1.1, 0.7], table: [1.3, 0.5], chair: [-1.2, 0.4], tree: [-2.6, 3.5], cloud: [2, 15] };
// footprint radius at scale 1: same values as RADIUS in python/builders/props.py
const PROP_RADIUS = { umbrella: 0.6, table: 0.8, book: 0.2, computer: 0.25, flask: 0.15, chair: 0.35, tree: 1.6, cloud: 0 };
const CHAR_CLEAR = 0.3 + 0.15; // presenter footprint + gap (as in framing.py)
const PROP_GAP = 0.15;
function endOf(c) {
  let at = Array.isArray(c && c.at) ? c.at : [0, 0];
  for (const a of (c && c.actions) || []) if (a.type === 'walk' && Array.isArray(a.to)) at = a.to;
  return at;
}
function addMissingProps(shots, missing) {
  const warnings = [];
  const out = shots.slice();
  for (const m of missing) {
    const shot = out[m.index];
    if (!shot) continue;
    const indoor = Boolean(shot.environment && INDOOR.includes(shot.environment.preset));
    const props = (shot.props || []).map((p) => ({ ...p, at: p.at.slice() }));
    const [ex, ey] = endOf((shot.characters || [])[0]);
    // first free spot among: the type's usual side, the mirrored side, then further out on both sides and back
    const near = (t) => {
      const [dx, dy] = ADD_AT[t] || [1.2, 0.5];
      const r = PROP_RADIUS[t] || 0.5;
      const cands = [[dx, dy], [-dx, dy]];
      for (let k = 1; k <= 6; k++) cands.push([dx + 0.6 * k * Math.sign(dx || 1), dy + 0.3 * k], [-dx - 0.6 * k * Math.sign(dx || 1), dy + 0.3 * k]);
      const free = ([x, y]) => Math.hypot(x - ex, y - ey) >= r + CHAR_CLEAR
        && props.every((p) => p.on || Math.hypot(x - p.at[0], y - p.at[1]) >= r + (PROP_RADIUS[p.type] || 0.5) * p.scale + PROP_GAP);
      const pick = cands.map(([a, b]) => [ex + a, ey + b]).find(free) || [ex + cands[cands.length - 1][0], ey + cands[cands.length - 1][1]];
      return pick.map((v) => Math.round(v * 100) / 100);
    };
    const added = [];
    for (const t of m.missing) {
      if (!PROPS.includes(t) || (indoor && OUTDOOR_PROPS.includes(t)) || props.some((p) => p.type === t)) continue;
      if (ON_TABLE.includes(t)) {
        let ti = props.findIndex((p) => p.type === 'table');
        if (ti < 0) {
          if (props.length + 2 > MAX.props) continue;
          props.push({ type: 'table', at: near('table'), scale: 1, rotation: 0 });
          ti = props.length - 1;
        } else if (props.length + 1 > MAX.props) continue;
        props.push({ type: t, at: props[ti].at.slice(), scale: 1, rotation: 0, on: `prop:${ti}` });
      } else {
        if (props.length + 1 > MAX.props) continue;
        props.push({ type: t, at: near(t), scale: 1, rotation: 0, ...(t === 'umbrella' ? { state: 'open' } : {}) });
      }
      added.push(t);
    }
    if (!added.length) continue;
    out[m.index] = { ...shot, props };
    warnings.push(`Çekim ${m.index + 1}: sahnede geçen nesne kodla eklendi (${added.join(', ')})`);
  }
  return { shots: out, warnings };
}

const kindOf = (t) => (PROPS.includes(t) ? `${t} (props type)` : `${t} (landmark type)`);

/**
 * @returns {Promise<{ shots: object[], attempts: number, warnings: string[] }>} normalized specs with exact frame counts
 */
// extraAssets: the video's chosen Mankenler characters (src/characters.blenderAssets). When present they are the
// only characters the director may use; they stand as flat image planes, so they never hold props.
async function planShots({ topic, script, timing, language = 'tr', extraAssets = null }, { chat, requestJson }) {
  const extra = extraAssets && Object.keys(extraAssets).length ? Object.values(extraAssets) : null;
  const characters = extra ? extra.map((a) => ({ id: a.id, label: `${a.label} (flat character image)` })) : assetLib.listCharacters().filter((c) => c.available);
  const ids = extra ? new Set(extra.map((a) => a.id)) : assetLib.characterIds();
  // before normalizeShot: a held prop would otherwise leave its table
  const flat = (shot) => (extra && shot && Array.isArray(shot.characters) ? { ...shot, characters: shot.characters.map((c) => { if (!c || typeof c !== 'object') return c; const { holds, costume, ...rest } = c; return rest; }) } : shot);
  const scenes = script.scenes.map((s, i) => ({ ...s, seconds: timing.scenes[i] ? timing.scenes[i].seconds : s.seconds }));
  // dropped unknown types are reported through `warnings` (pushed to; Çekim N prefix added here)
  const normalizeAll = (raw, idx = raw.map((_, i) => i), warnings = []) => raw.map((s, k) => {
    const i = idx[k];
    const t = timing.scenes[i];
    const frames = Math.max(1, t.endFrame - t.startFrame);
    try {
      const w = [];
      const shot = normalizeShot(flat({ ...s, frames }), { assets: ids, warnings: w });
      w.forEach((m) => warnings.push(`Çekim ${i + 1}: ${m}`));
      return shot;
    } catch (e) {
      throw new Error(`shots[${i}]: ${e.message}`);
    }
  });
  const validate = (json) => {
    const raw = json && Array.isArray(json.shots) ? json.shots : null;
    if (!raw) throw new Error('"shots" dizisi yok');
    if (raw.length !== scenes.length) throw new Error(`${scenes.length} sahne için ${raw.length} çekim verildi; her sahneye tam bir çekim gerekli`);
    const dropped = [];
    const shots = normalizeAll(raw, undefined, dropped);
    // Consistency fixes never throw (a retry would not help); they are logged and returned.
    const forced = enforceEnvironments(shots, scenes);
    const fixed = harmonizeShots(forced.shots, scenes);
    const spoken = ensureSpeaking(fixed.shots, scenes);
    fixed.shots = spoken.shots;
    fixed.warnings = [...dropped, ...forced.warnings, ...fixed.warnings, ...spoken.warnings];
    fixed.warnings.forEach((w) => console.warn(`[3b çekim planı] ${w}`));
    return fixed;
  };
  const messages = [
    { role: 'system', content: systemPrompt(characters) },
    { role: 'user', content: userPrompt({ topic, scenes, language }) },
  ];
  let plan;
  try {
    plan = await requestJson(messages, validate, { chat, maxAttempts: 3 });
  } catch (e) {
    e.userMessage = 'Senaryo hazırlandı ama 3B çekim planı oluşturulamadı (yapay zekâ geçerli bir çekim tarifi vermedi). Lütfen tekrar deneyin.';
    throw e;
  }
  return refitPlan(plan, { scenes, messages, chat, requestJson, normalizeAll });
}

/**
 * Job 7: ONE extra director round (2 tries since job 21) for the scenes whose narration/objects name something with
 * a 3D counterpart that the shot lacks. Any failure keeps the first plan; video production never stops here.
 */
async function refitPlan(plan, { scenes, messages, chat, requestJson, normalizeAll }) {
  const missing = findMissing(plan.shots, scenes);
  if (!missing.length) return plan;
  const idx = missing.map((m) => m.index);
  const warn = (w) => { console.warn(`[3b çekim planı] ${w}`); return w; };
  const keep = (extra) => ({ ...plan, warnings: [...(plan.warnings || []), ...extra] });
  const ask = [
    ...messages,
    { role: 'assistant', content: JSON.stringify({ shots: plan.shots }).slice(0, 12000) },
    {
      role: 'user',
      content: `Some shots miss things their scene mentions. Re-plan ONLY these scenes:\n${missing.map((m) => `scene ${m.index + 1} must include: ${m.missing.map(kindOf).join(', ')}`).join('\n')}\n`
        + `Scene lines:\n${missing.map((m) => userPrompt({ topic: '', scenes: [scenes[m.index]], language: '' }).split('\n').pop().replace(/^1\./, `${m.index + 1}.`)).join('\n')}\n`
        + `Answer ONLY with JSON: {"shots":[...]} with exactly ${idx.length} shot(s), for scene(s) ${idx.map((i) => i + 1).join(', ')} in this order. Keep each scene's environment.`,
    },
  ];
  const validate = (json) => {
    const raw = json && Array.isArray(json.shots) ? json.shots : null;
    if (!raw || raw.length !== idx.length) throw new Error(`${idx.length} çekim gerekli`);
    const dropped = [];
    const fresh = normalizeAll(raw, idx, dropped);
    const forced = enforceEnvironments(fresh, idx.map((i) => scenes[i]), scenes);
    return { shots: forced.shots, warnings: [...dropped, ...forced.warnings] };
  };
  let second;
  try {
    second = await requestJson(ask, validate, { chat, maxAttempts: 2 }); // job 21: one more try on broken JSON
  } catch (e) {
    const w = warn(`Sahne uygunluk kontrolü: yeniden plan alınamadı (${e.message}); ilk çekimler kaldı`);
    const added = addMissingProps(plan.shots, missing);
    added.warnings.forEach((x) => warn(x));
    return { ...plan, shots: added.shots, warnings: [...(plan.warnings || []), w, ...added.warnings] };
  }
  // Replace only the shots that now fit better; a second miss keeps the replacement (it is no worse) with a warning.
  const merged = plan.shots.slice();
  idx.forEach((i, k) => { merged[i] = second.shots[k]; });
  const harmonized = harmonizeShots(merged, scenes);
  const spoken = ensureSpeaking(harmonized.shots, scenes);
  const fixed = { shots: spoken.shots, warnings: [...harmonized.warnings, ...spoken.warnings] };
  const added = addMissingProps(fixed.shots, findMissing(fixed.shots, scenes));
  const still = findMissing(added.shots, scenes);
  const warnings = [...(plan.warnings || []), ...second.warnings, ...fixed.warnings, ...added.warnings];
  fixed.warnings.forEach((w) => warn(w));
  added.warnings.forEach((w) => warn(w));
  still.forEach((m) => warnings.push(warn(`Çekim ${m.index + 1}: sahnede geçen şey çekimde yok (${m.missing.join(', ')}); yeniden plana rağmen eksik kaldı`)));
  return { ...plan, shots: added.shots, warnings };
}

// Wizard quality → Blender preset; "premium" means path-traced (Cycles, OptiX) and is much slower.
const presetFor = (design) => (design.quality === 'premium' ? 'CINEMATIC' : 'STANDARD');
const sizeFor = (design, preset) => {
  const long = preset === 'PREVIEW' ? 1280 : 1920;
  const short = preset === 'PREVIEW' ? 720 : 1080;
  if (design.format === 'yatay') return { width: long, height: short };
  if (design.format === 'kare') return { width: short, height: short };
  return { width: short, height: long };
};

/**
 * Renders every shot on the Blender queue, then composes the MP4.
 * o: { shots, timing, audio (from buildAudio), design, title, output, isCancelled(), onStatus(stage, progress) }
 */
async function renderFilm(o, deps = {}) {
  const queue = deps.queue || require('./index').getQueue();
  const compose = deps.composeVideo || require('./compose').composeVideo;
  const { captionsFromWords } = require('./compose');
  const preset = o.preset || presetFor(o.design);
  const size = sizeFor(o.design, preset);
  const extraAssets = o.extraAssets && Object.keys(o.extraAssets).length ? o.extraAssets : undefined;
  const jobs = o.shots.map((params, i) => queue.enqueue({ scene: 'generic', params, preset, overrides: size, label: `${o.title || 'video'} · sahne ${i + 1}`, extraAssets }).job);
  const totalFrames = jobs.reduce((a, j) => a + (j.params.frames || 0), 0) || 1;
  const report = () => {
    const done = jobs.reduce((a, j) => {
      const live = queue.get(j.id) || j;
      return a + (live.status === 'done' ? live.params.frames : (live.progress && live.progress.done) || 0);
    }, 0);
    o.onStatus && o.onStatus('render3d', Math.min(0.9, (done / totalFrames) * 0.9));
  };
  const onUpdate = (j) => {
    if (!jobs.some((x) => x.id === j.id)) return;
    if (o.isCancelled && o.isCancelled()) jobs.forEach((x) => queue.cancel(x.id));
    report();
  };
  queue.on('update', onUpdate);
  let finished;
  try {
    finished = [];
    for (const j of jobs) {
      const r = await queue.wait(j.id);
      if (o.isCancelled && o.isCancelled()) throw Object.assign(new Error('cancelled'), { cancelled: true });
      if (!r || r.status !== 'done') {
        throw Object.assign(new Error(`Blender job ${j.id} ${r ? r.status : 'missing'}: ${r && r.error ? r.error.message || r.error : ''}`), {
          userMessage: `3B sahne ${finished.length + 1} render edilemedi${r && r.error && r.error.code === 'GPU_OOM' ? ' (ekran kartı belleği yetmedi)' : ''}. Ayarlar > Blender bölümünden durumu kontrol edip tekrar deneyin.`,
        });
      }
      finished.push(r);
    }
  } finally {
    queue.off('update', onUpdate);
  }
  o.onStatus && o.onStatus('render', 0.9);
  const narration = o.audio && o.audio.narration;
  const result = await compose({
    shots: finished.map((r) => ({ framesDir: r.framesDir, frames: r.params.frames, width: size.width, height: size.height, fps: FPS })),
    output: o.output,
    audioTrack: narration ? { file: narration.file, seconds: narration.seconds, rate: (o.audio && o.audio.rate) || 1, leadFrames: Math.round((o.timing.lead || 0) * FPS) } : null,
    captions: o.design.narration === false ? [] : captionsFromWords(o.timing.words, FPS),
    music: { volume: narration ? 0.1 : 0.28 },
    onProgress: (p) => o.onStatus && o.onStatus('render', 0.9 + 0.1 * p),
  });
  return { ...result, preset, size, jobs: finished.map((r) => ({ id: r.id, device: r.device, seconds: r.result ? r.result.renderSeconds : null, warnings: r.warnings || [] })) };
}

module.exports = { ENV_DESCRIPTIONS, PROP_DESCRIPTIONS, planShots, findMissing, addMissingProps, harmonizeShots, ensureSpeaking, SPEAK, WALK_SPEED, WALK_SPEEDS, enforceEnvironments, userPrompt, renderFilm, presetFor, sizeFor, systemPrompt, FPS };
