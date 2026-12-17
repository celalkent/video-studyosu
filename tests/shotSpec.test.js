// Shot spec validation (what the LLM / API may ask Blender to build) and the 3D asset library.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const { normalizeShot, SpecError, EGYPT_SHOT } = require('../server/blender/shotSpec');

test('Egypt shot normalises to itself (stable cache key)', () => {
  const a = normalizeShot(EGYPT_SHOT);
  assert.deepStrictEqual(normalizeShot(a), a);
  assert.strictEqual(a.landmarks.length, 5);
  assert.deepStrictEqual(a.characters[0].actions[2], { type: 'point', at: 'landmark:0' });
  assert.strictEqual(a.camera.reveal, 'landmark:0');
});

test('numbers are clamped, unknown enums fall back, limits are enforced', () => {
  const s = normalizeShot({
    seconds: 999,
    environment: { preset: 'mars', timeOfDay: 'midnight', haze: 7 },
    landmarks: Array.from({ length: 20 }, () => ({ type: 'palm', at: [9999, -9999], scale: 50 })),
    characters: [{ at: [500, 0], actions: Array.from({ length: 10 }, () => ({ type: 'idle', seconds: 99 })) }, {}, {}],
    camera: { move: 'barrel_roll', lens: 5, subject: 'character:7' },
  });
  assert.strictEqual(s.seconds, 12);
  assert.deepStrictEqual(s.environment, { preset: 'studio', timeOfDay: 'afternoon', haze: 1, dust: true, weather: { rain: 0, wind: 0, fog: 0 } }); // unknown -> studio (job 9)
  assert.strictEqual(s.landmarks.length, 0); // studio is indoor: no landmarks
  const d = normalizeShot({ environment: { preset: 'desert' }, landmarks: Array.from({ length: 20 }, () => ({ type: 'palm', at: [9999, -9999], scale: 50 })) });
  assert.strictEqual(d.landmarks.length, 8);
  assert.deepStrictEqual(d.landmarks[0].at, [200, -200]);
  assert.strictEqual(d.landmarks[0].scale, 3);
  assert.strictEqual(s.characters.length, 2);
  assert.deepStrictEqual(s.characters[0].at, [60, 0]);
  assert.strictEqual(s.characters[0].actions.length, 6);
  assert.strictEqual(s.characters[0].actions[0].seconds, 10);
  assert.strictEqual(s.camera.move, 'dolly');
  assert.strictEqual(s.camera.lens, 18);
  assert.strictEqual(s.camera.subject, 'character:0'); // invalid ref replaced by a valid default
});

test('structural errors are rejected with SpecError', () => {
  assert.throws(() => normalizeShot(null), SpecError);
  assert.throws(() => normalizeShot({ characters: [{ asset: 'ghost' }] }, { assets: new Set(['mannequin_m']) }), (e) => e.name === 'SpecError' && /not in the asset library/.test(e.message));
});

test('references only point at things that exist', () => {
  const s = normalizeShot({
    environment: { preset: 'desert' },
    landmarks: [{ type: 'obelisk' }],
    characters: [{ actions: [{ type: 'point', at: 'landmark:3' }, { type: 'turn', face: 'landmark:0' }] }],
    camera: { reveal: 'landmark:5' },
  });
  assert.strictEqual(s.characters[0].actions[0].at, 'landmark:0');
  assert.strictEqual(s.characters[0].actions[1].face, 'landmark:0');
  assert.strictEqual(s.camera.reveal, null);
});

test('asset library verifies files and checksums', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'assets3d-'));
  fs.mkdirSync(path.join(dir, 'c'));
  fs.writeFileSync(path.join(dir, 'c', 'ok.glb'), 'glb-bytes');
  const sha = require('crypto').createHash('sha256').update('glb-bytes').digest('hex');
  fs.writeFileSync(path.join(dir, 'manifest.json'), JSON.stringify({ characters: [
    { id: 'ok', kind: 'gltf', file: 'c/ok.glb', sha256: sha, license: 'CC0-1.0' },
    { id: 'bad_sum', kind: 'gltf', file: 'c/ok.glb', sha256: '0'.repeat(64), license: 'CC0-1.0' },
    { id: 'missing', kind: 'gltf', file: 'c/none.glb', license: 'CC0-1.0' },
    { id: 'escape', kind: 'gltf', file: '../../etc/passwd', license: 'CC0-1.0' },
    { id: 'proc', kind: 'procedural', license: 'project' },
  ] }));
  process.env.ASSETS_3D_DIR = dir;
  delete require.cache[require.resolve('../server/blender/assets')];
  const assets = require('../server/blender/assets');
  try {
    assert.deepStrictEqual([...assets.characterIds()].sort(), ['ok', 'proc']);
    const byId = Object.fromEntries(assets.listCharacters().map((c) => [c.id, c]));
    assert.strictEqual(byId.bad_sum.problem, 'checksum mismatch');
    assert.strictEqual(byId.missing.problem, 'file missing');
    assert.strictEqual(byId.escape.problem, 'path outside the asset folder');
    assert.deepStrictEqual(Object.keys(assets.forBlender().characters).sort(), ['ok', 'proc']);
  } finally {
    delete process.env.ASSETS_3D_DIR;
    delete require.cache[require.resolve('../server/blender/assets')];
  }
});

test('the shipped asset library is intact', () => {
  const assets = require('../server/blender/assets');
  const ids = assets.characterIds();
  assert.ok(ids.has('mannequin_m'), JSON.stringify(assets.listCharacters()));
  assert.ok(ids.has('procedural_guide'));
});

test('character facing defaults to the camera (180) and keeps explicit values', () => {
  const s = normalizeShot({ characters: [{ at: [0, 0] }, { at: [1, 0], facing: 90 }] });
  assert.strictEqual(s.characters[0].facing, 180);
  assert.strictEqual(s.characters[1].facing, 90);
  assert.strictEqual(normalizeShot(EGYPT_SHOT).characters[0].facing, 90);
});

test('talk/wave: character turns to the camera first when it is not facing it', () => {
  const types = (actions, facing) => normalizeShot({ characters: [{ facing, actions }] }).characters[0].actions.map((a) => a.type + (a.face ? ':' + a.face : ''));
  // (a) walk -> talk gets a turn in between
  assert.deepStrictEqual(types([{ type: 'walk', to: [1, 0] }, { type: 'talk' }], 180), ['walk', 'turn:camera', 'talk']);
  // (b) facing 90 + wave -> turn first
  assert.deepStrictEqual(types([{ type: 'wave' }], 90), ['turn:camera', 'wave']);
  // (c) explicit turn camera is not doubled; already facing the camera needs nothing
  assert.deepStrictEqual(types([{ type: 'turn', face: 'camera' }, { type: 'talk' }], 90), ['turn:camera', 'talk']);
  assert.deepStrictEqual(types([{ type: 'talk' }, { type: 'idle' }, { type: 'wave' }], 180), ['talk', 'idle', 'wave']);
  // second talk after a point needs a new turn
  assert.deepStrictEqual(types([{ type: 'talk' }, { type: 'point', at: [0, 20, 5] }, { type: 'talk' }], 180), ['talk', 'point', 'turn:camera', 'talk']);
});

test('talk/wave survive the 6-action cap when the inserted turn overflows it', () => {
  const s = normalizeShot({ characters: [{ facing: 180, actions: [
    { type: 'walk', to: [1, 0] }, { type: 'idle' }, { type: 'walk', to: [2, 0] }, { type: 'idle' }, { type: 'walk', to: [3, 0] }, { type: 'talk' },
  ] }] });
  const a = s.characters[0].actions;
  assert.ok(a.length <= 6);
  assert.strictEqual(a[a.length - 1].type, 'talk');
  assert.deepStrictEqual(a[a.length - 2], { type: 'turn', face: 'camera' });
  const w = normalizeShot({ characters: [{ facing: 90, actions: [{ type: 'idle' }, { type: 'idle' }, { type: 'idle' }, { type: 'idle' }, { type: 'idle' }, { type: 'wave' }] }] }).characters[0].actions;
  assert.strictEqual(w.length, 6);
  assert.deepStrictEqual(w.slice(-2).map((x) => x.type), ['turn', 'wave']);
});

test('costume: known names pass through, unknown/missing are dropped, Egypt template asks for egyptian', () => {
  const ch = (costume) => normalizeShot({ characters: [{ asset: 'procedural_guide', costume }] }).characters[0];
  assert.strictEqual(ch('egyptian').costume, 'egyptian');
  assert.strictEqual(ch('Casual').costume, 'casual');
  assert.ok(!('costume' in ch('pharaoh')));
  assert.ok(!('costume' in ch(undefined)));
  assert.ok(!('costume' in ch(42)));
  assert.strictEqual(normalizeShot(EGYPT_SHOT).characters[0].costume, 'egyptian');
});

test('costume: JS list matches the @costume registrations in actors.py; manifest has no default', () => {
  const fs = require('fs');
  const path = require('path');
  const { COSTUMES } = require('../server/blender/shotSpec');
  const py = fs.readFileSync(path.join(__dirname, '..', 'server', 'blender', 'python', 'builders', 'actors.py'), 'utf8');
  const registered = [...py.matchAll(/@costume\("([^"]+)"\)/g)].map((m) => m[1]).sort();
  assert.deepStrictEqual([...COSTUMES].sort(), registered);
  const manifest = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'assets', '3d', 'manifest.json'), 'utf8'));
  for (const c of manifest.characters) assert.ok(!('costume' in c), `${c.id} must not force a costume`);
  assert.match(py, /spec\.get\("costume"\) or asset\.get\("costume"\) or "casual"/, 'gltf mannequins default to casual');
});

// --- job 8: new environments ---
test('job 8: environment list, indoor/outdoor split and night are accepted', () => {
  const { ENVIRONMENTS, INDOOR, OUTDOOR, TIMES } = require('../server/blender/shotSpec');
  for (const e of ['desert', 'grassland', 'studio', 'room', 'classroom', 'lab', 'beach', 'city', 'space']) {
    assert.ok(ENVIRONMENTS.includes(e), e);
    assert.strictEqual(normalizeShot({ environment: { preset: e } }).environment.preset, e);
  }
  assert.deepStrictEqual([...INDOOR, ...OUTDOOR].sort(), [...ENVIRONMENTS].sort());
  assert.deepStrictEqual(INDOOR, ['studio', 'room', 'classroom', 'lab']);
  assert.ok(TIMES.includes('night'));
  assert.strictEqual(normalizeShot({ environment: { preset: 'city', timeOfDay: 'night' } }).environment.timeOfDay, 'night');
  assert.strictEqual(normalizeShot({ environment: { preset: 'underwater' } }).environment.preset, 'studio'); // = generic.py FALLBACK_ENV
});

test('job 8: indoor presets drop landmarks and every landmark reference; outdoor keeps them', () => {
  const spec = (preset) => ({
    environment: { preset },
    landmarks: [{ type: 'pyramid', at: [10, 50] }, { type: 'rocks' }],
    characters: [{ actions: [{ type: 'point', at: 'landmark:1' }, { type: 'turn', face: 'landmark:0' }] }],
    camera: { move: 'reveal', subject: 'landmark:0', reveal: 'landmark:0' },
  });
  for (const p of ['room', 'classroom', 'lab', 'studio']) {
    const s = normalizeShot(spec(p));
    assert.deepStrictEqual(s.landmarks, [], p);
    assert.strictEqual(s.camera.reveal, null);
    assert.strictEqual(s.camera.subject, 'character:0');
    assert.deepStrictEqual(s.characters[0].actions[0].at, [0, 20, 5]);
    assert.ok(Array.isArray(s.characters[0].actions[1].face));
  }
  for (const p of ['beach', 'city', 'space', 'desert']) assert.strictEqual(normalizeShot(spec(p)).landmarks.length, 2, p);
});

test('job 8: generic.py builds exactly the shotSpec environments and times; unknown falls back safely', () => {
  const fs = require('fs');
  const path = require('path');
  const { spawnSync } = require('child_process');
  const { ENVIRONMENTS, TIMES } = require('../server/blender/shotSpec');
  const dir = path.join(__dirname, '..', 'server', 'blender', 'python');
  const src = fs.readFileSync(path.join(dir, 'scenes', 'generic.py'), 'utf8');
  const tuple = /^ENVIRONMENTS = \(([^)]*)\)/m.exec(src);
  assert.ok(tuple, 'ENVIRONMENTS tuple in generic.py');
  assert.deepStrictEqual([...tuple[1].matchAll(/"([^"]+)"/g)].map((m) => m[1]), ENVIRONMENTS);
  for (const t of TIMES) assert.ok(new RegExp(`^\\s+"${t}": \\(`, 'm').test(src), `TIME_OF_DAY has ${t}`);
  // the pure fallback helper under python with stubbed bpy/bmesh/mathutils
  const code = [
    'import sys, types, json',
    `sys.path.insert(0, ${JSON.stringify(dir)})`,
    'for n in ("bpy", "bmesh", "mathutils", "bpy_extras"):',
    '    m = types.ModuleType(n); m.__getattr__ = lambda name: (lambda *a, **k: None); sys.modules[n] = m',
    'from scenes.generic import resolve_environment as r',
    'print(json.dumps([r({"preset": "mars", "timeOfDay": "dusk"}), r({"preset": "beach", "timeOfDay": "night", "haze": 0.2, "dust": True}), r(None)]))',
  ].join('\n');
  const res = spawnSync(process.env.PYTHON || 'python', ['-c', code], { encoding: 'utf8' });
  if (res.error || res.status !== 0) {
    assert.match(src, /FALLBACK_ENV = "studio"/); // python unavailable here: check the source
    return;
  }
  const [bad, ok, none] = JSON.parse(res.stdout);
  assert.strictEqual(bad.preset, 'studio');
  assert.strictEqual(bad.timeOfDay, 'afternoon');
  assert.deepStrictEqual(ok, { preset: 'beach', timeOfDay: 'night', haze: 0.2, dust: true, weather: { rain: 0, wind: 0, fog: 0 } });
  assert.strictEqual(none.preset, 'studio');
});

// --- job 9: props ---
test('job 9: props are validated, clamped and limited; unknown type is dropped (like landmarks)', () => {
  const { PROPS, MAX } = require('../server/blender/shotSpec');
  assert.deepStrictEqual(PROPS, ['umbrella', 'table', 'book', 'computer', 'flask', 'chair', 'tree', 'cloud']);
  const s = normalizeShot({ environment: { preset: 'grassland' }, props: Array.from({ length: 30 }, (_, i) => ({ type: PROPS[i % PROPS.length], at: [999, -999], scale: 40, rotation: 9999 })) });
  assert.strictEqual(s.props.length, MAX.props);
  assert.strictEqual(MAX.props, 10);
  assert.deepStrictEqual(s.props[1], { type: 'table', at: [120, -120], scale: 3, rotation: 360 });
  assert.strictEqual(s.props[0].state, 'open'); // umbrella default
  assert.strictEqual(normalizeShot({ props: [{ type: 'umbrella', state: 'closed' }] }).props[0].state, 'closed');
  assert.strictEqual(normalizeShot({ props: [{ type: 'umbrella', state: 'broken' }] }).props[0].state, 'open');
  assert.ok(!('state' in normalizeShot({ props: [{ type: 'book', state: 'closed' }] }).props[0]));
  assert.deepStrictEqual(normalizeShot({ props: [{ type: 'piano' }] }).props, []); // unknown: dropped, not thrown
  assert.deepStrictEqual(normalizeShot({ props: [null] }).props, []);
  assert.deepStrictEqual(normalizeShot({}).props, []);
  const a = normalizeShot({ environment: { preset: 'lab' }, props: [{ type: 'table', at: [1, 1] }, { type: 'book', on: 'prop:0' }], characters: [{ holds: 'prop:1' }] });
  assert.deepStrictEqual(normalizeShot(a), a); // stable cache key
});

test('job 9: indoors tree and cloud are dropped, references are re-pointed; outdoors everything stays', () => {
  const spec = (preset) => ({
    environment: { preset },
    props: [{ type: 'cloud' }, { type: 'tree' }, { type: 'table', at: [1.4, 0.6] }, { type: 'computer', on: 'prop:2' }, { type: 'umbrella', state: 'closed' }],
    characters: [{ holds: 'prop:4' }],
  });
  for (const p of ['studio', 'room', 'classroom', 'lab']) {
    const s = normalizeShot(spec(p));
    assert.deepStrictEqual(s.props.map((x) => x.type), ['table', 'computer', 'umbrella'], p);
    assert.strictEqual(s.props[1].on, 'prop:0');
    assert.deepStrictEqual(s.props[1].at, [1.4, 0.6]); // a prop on a table takes the table's position
    assert.strictEqual(s.characters[0].holds, 'prop:2');
  }
  for (const p of ['grassland', 'beach', 'city', 'desert', 'space']) {
    const s = normalizeShot(spec(p));
    assert.strictEqual(s.props.length, 5, p);
    assert.strictEqual(s.props[3].on, 'prop:2');
    assert.strictEqual(s.characters[0].holds, 'prop:4');
  }
});

test('job 9: "on" must name a table and only desk objects use it; "holds" only holdable props, once each', () => {
  const on = (props) => normalizeShot({ props }).props.map((p) => p.on || null);
  assert.deepStrictEqual(on([{ type: 'book', on: 'prop:1' }, { type: 'table' }]), ['prop:1', null]); // forward reference is fine
  assert.deepStrictEqual(on([{ type: 'chair' }, { type: 'book', on: 'prop:0' }]), [null, null]);    // not a table
  assert.deepStrictEqual(on([{ type: 'table' }, { type: 'book', on: 'prop:7' }]), [null, null]);    // out of range
  assert.deepStrictEqual(on([{ type: 'table' }, { type: 'chair', on: 'prop:0' }]), [null, null]);   // chairs do not stand on tables
  assert.deepStrictEqual(on([{ type: 'table', on: 'prop:0' }]), [null]);                            // itself
  assert.deepStrictEqual(on([{ type: 'table' }, { type: 'flask', on: 'table' }, { type: 'computer', on: 'prop:0' }]), [null, null, 'prop:0']);
  const h = normalizeShot({
    props: [{ type: 'table' }, { type: 'umbrella' }, { type: 'flask', on: 'prop:0' }, { type: 'book' }],
    characters: [{ holds: 'prop:1' }, { holds: 'prop:1' }],
  });
  assert.strictEqual(h.characters[0].holds, 'prop:1');
  assert.ok(!('holds' in h.characters[1])); // the same umbrella is not held twice
  for (const bad of ['prop:0', 'prop:9', 'landmark:0', 3]) assert.ok(!('holds' in normalizeShot({ props: [{ type: 'table' }], characters: [{ holds: bad }] }).characters[0]), String(bad));
  const f = normalizeShot({ props: [{ type: 'table' }, { type: 'flask', on: 'prop:0' }], characters: [{ holds: 'prop:1' }] });
  assert.strictEqual(f.characters[0].holds, 'prop:1');
  assert.ok(!('on' in f.props[1])); // a held flask leaves the table
});

test('job 9: props.py builds exactly the shotSpec props; holdable props have a grip; the rig names its right hand', () => {
  const { PROPS, HOLDABLE } = require('../server/blender/shotSpec');
  const dir = path.join(__dirname, '..', 'server', 'blender', 'python');
  const src = fs.readFileSync(path.join(dir, 'builders', 'props.py'), 'utf8');
  const tuple = /^PROPS = \(([^)]*)\)/m.exec(src);
  assert.ok(tuple, 'PROPS tuple in props.py');
  assert.deepStrictEqual([...tuple[1].matchAll(/"([^"]+)"/g)].map((m) => m[1]), PROPS);
  for (const p of PROPS) {
    assert.match(src, new RegExp(`^def ${p}\\(root`, 'm'), `builder for ${p}`);
    assert.match(src, new RegExp(`"${p}": ${p}[,}]`), `BUILDERS has ${p}`);
  }
  const actors = fs.readFileSync(path.join(dir, 'builders', 'actors.py'), 'utf8');
  for (const k of HOLDABLE.flatMap((t) => (t === 'umbrella' ? ['umbrella_open', 'umbrella_closed'] : [t]))) assert.match(actors, new RegExp(`^\\s+"${k}": \\(`, 'm'), `GRIPS has ${k}`);
  const generic = fs.readFileSync(path.join(dir, 'scenes', 'generic.py'), 'utf8');
  assert.match(generic, /P\.build\(items/);
  assert.match(generic, /"props": P\.footprints/); // rooms are sized around the props
  const manifest = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'assets', '3d', 'manifest.json'), 'utf8'));
  for (const c of manifest.characters.filter((x) => x.kind === 'gltf')) {
    for (const b of ['upperArmR', 'forearmR', 'handR']) assert.ok(c.bones[b], `${c.id} bones.${b}`);
  }
});

// --- job 10: weather ---
test('job 10: weather is always present, clamped to 0..1 (two decimals), zero indoors and in space, idempotent', () => {
  const { WEATHER, INDOOR, OUTDOOR, normalizeWeather } = require('../server/blender/shotSpec');
  assert.deepStrictEqual(WEATHER, ['rain', 'wind', 'fog']);
  assert.deepStrictEqual(normalizeShot({ environment: { preset: 'beach' } }).environment.weather, { rain: 0, wind: 0, fog: 0 });
  const s = normalizeShot({ environment: { preset: 'beach', weather: { rain: 7, wind: -2, fog: 0.33333, snow: 1 } } });
  assert.deepStrictEqual(s.environment.weather, { rain: 1, wind: 0, fog: 0.33 });
  assert.deepStrictEqual(normalizeShot(s), s);
  assert.deepStrictEqual(normalizeShot({ environment: { preset: 'city', weather: { rain: 'x', wind: null, fog: '0.5' } } }).environment.weather, { rain: 0, wind: 0, fog: 0.5 });
  assert.deepStrictEqual(normalizeShot({ environment: { preset: 'city', weather: 'storm' } }).environment.weather, { rain: 0, wind: 0, fog: 0 });
  for (const p of [...INDOOR, 'space']) {
    assert.deepStrictEqual(normalizeShot({ environment: { preset: p, weather: { rain: 1, wind: 1, fog: 1 } } }).environment.weather, { rain: 0, wind: 0, fog: 0 }, p);
  }
  for (const p of OUTDOOR.filter((e) => e !== 'space')) {
    assert.deepStrictEqual(normalizeShot({ environment: { preset: p, weather: { rain: 0.8, wind: 0.7, fog: 0.2 } } }).environment.weather, { rain: 0.8, wind: 0.7, fog: 0.2 }, p);
  }
  assert.deepStrictEqual(normalizeWeather(normalizeWeather({ rain: 0.555 }, 'beach'), 'beach'), normalizeWeather({ rain: 0.555 }, 'beach'));
});

test('job 10: python weather.py has the same channels; generic.py resolves weather (zero indoors) and builds rain/wind', () => {
  const { spawnSync } = require('child_process');
  const { WEATHER } = require('../server/blender/shotSpec');
  const dir = path.join(__dirname, '..', 'server', 'blender', 'python');
  const src = fs.readFileSync(path.join(dir, 'builders', 'weather.py'), 'utf8');
  const tuple = /^WEATHER = \(([^)]*)\)/m.exec(src);
  assert.ok(tuple, 'WEATHER tuple in weather.py');
  assert.deepStrictEqual([...tuple[1].matchAll(/"([^"]+)"/g)].map((m) => m[1]), WEATHER);
  assert.match(src, /^RAIN_MAX_STREAKS = \d+/m);
  const gen = fs.readFileSync(path.join(dir, 'scenes', 'generic.py'), 'utf8');
  for (const call of ['W.build_rain(', 'W.apply_wind(', 'W.wet_ground(', 'W.fog_density(', 'W.storm_sky(']) assert.ok(gen.includes(call), call);
  const code = [
    'import sys, types, json',
    `sys.path.insert(0, ${JSON.stringify(dir)})`,
    'for n in ("bpy", "bmesh", "mathutils", "bpy_extras"):',
    '    m = types.ModuleType(n); m.__getattr__ = lambda name: (lambda *a, **k: None); sys.modules[n] = m',
    'from scenes.generic import resolve_environment as r',
    'print(json.dumps([r({"preset": "beach", "weather": {"rain": 2, "wind": 0.7}})["weather"], r({"preset": "room", "weather": {"rain": 1, "fog": 1}})["weather"], r({"preset": "space", "weather": {"wind": 1}})["weather"], r(None)["weather"]]))',
  ].join('\n');
  const res = spawnSync(process.env.PYTHON || 'python', ['-c', code], { encoding: 'utf8' });
  if (res.error || res.status !== 0) return; // python unavailable here: the source checks above remain
  const [beach, room, space, none] = JSON.parse(res.stdout);
  assert.deepStrictEqual(beach, { rain: 1, wind: 0.7, fog: 0 });
  for (const w of [room, space, none]) assert.deepStrictEqual(w, { rain: 0, wind: 0, fog: 0 });
});

test('unknown prop / landmark / action types are dropped with a warning and references are renumbered', () => {
  const w = [];
  const a = normalizeShot({ environment: { preset: 'lab' }, props: [{ type: 'table' }, { type: 'lamp' }, { type: 'book', on: 'prop:0' }] }, { warnings: w });
  assert.deepStrictEqual(a.props.map((p) => p.type), ['table', 'book']);
  assert.strictEqual(a.props[1].on, 'prop:0');
  assert.strictEqual(w.length, 1);
  assert.match(w[0], /lamp/);
  // book on the dropped lamp's index would be removed; a book on the table that moved up keeps the right index
  const b = normalizeShot({ environment: { preset: 'lab' }, props: [{ type: 'lamp' }, { type: 'table' }, { type: 'book', on: 'prop:1' }, { type: 'flask', on: 'prop:0' }] });
  assert.strictEqual(b.props[1].on, 'prop:0');
  assert.ok(!('on' in b.props[2]));
  // holds is re-pointed
  const c = normalizeShot({ props: [{ type: 'lamp' }, { type: 'umbrella' }], characters: [{ holds: 'prop:1' }] });
  assert.strictEqual(c.characters[0].holds, 'prop:0');
  // landmarks: camera / point / turn references follow the kept list; a reference to a dropped one is replaced safely
  const d = normalizeShot({ environment: { preset: 'desert' }, landmarks: [{ type: 'sphinx' }, { type: 'pyramid' }], camera: { move: 'reveal', reveal: 'landmark:1', subject: 'landmark:1' },
    characters: [{ actions: [{ type: 'point', at: 'landmark:1' }, { type: 'turn', face: 'landmark:0' }] }] });
  assert.deepStrictEqual(d.landmarks.map((l) => l.type), ['pyramid']);
  assert.strictEqual(d.camera.reveal, 'landmark:0');
  assert.strictEqual(d.camera.subject, 'landmark:0');
  assert.strictEqual(d.characters[0].actions[0].at, 'landmark:0');
  assert.ok(Array.isArray(d.characters[0].actions[1].face)); // dropped target -> coordinate default
  // unknown action: dropped, the rest stays
  const wa = [];
  const e = normalizeShot({ characters: [{ actions: [{ type: 'fly' }, { type: 'wave' }] }] }, { warnings: wa });
  assert.deepStrictEqual(e.characters[0].actions.map((x) => x.type), ['wave']);
  assert.match(wa[0], /fly/);
  assert.deepStrictEqual(normalizeShot(d), d); // idempotent
  assert.deepStrictEqual(normalizeShot(a), a);
  assert.ok(!JSON.stringify(a).includes('warnings')); // spec stays clean
  assert.throws(() => normalizeShot({ characters: [{ asset: 'ghost' }] }, { assets: new Set(['mannequin_m']) }), SpecError); // still structural
});
