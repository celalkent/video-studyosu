// 3D director: LLM shot plan validation, exact frame cutting on the narration timeline, render
// queue orchestration, compose inputs and subtitle chunking. Blender and Remotion are faked.
const test = require('node:test');
const assert = require('node:assert');
const { EventEmitter } = require('events');
const { planShots, renderFilm, sizeFor, presetFor } = require('../server/blender/director');
const { captionsFromWords } = require('../server/blender/compose');
const { requestJson } = require('../src/script');

const timing = {
  lead: 0.15,
  scenes: [{ startFrame: 0, endFrame: 104, seconds: 3.467 }, { startFrame: 104, endFrame: 234, seconds: 4.333 }],
  words: [
    { text: 'Piramitler', start: 0.15, end: 0.8, scene: 0 }, { text: 'taştan', start: 0.85, end: 1.2, scene: 0 }, { text: 'yapıldı.', start: 1.25, end: 1.9, scene: 0 },
    { text: 'İşçiler', start: 3.5, end: 4.0, scene: 1 }, { text: 'rampa', start: 4.05, end: 4.4, scene: 1 }, { text: 'kullandı', start: 4.45, end: 5.0, scene: 1 },
  ],
};
const script = { title: 'Piramitler', scenes: [{ text: 'Piramitler taştan yapıldı.', seconds: 3.5 }, { text: 'İşçiler rampa kullandı', seconds: 4.3 }] };
const shot = (extra = {}) => ({ environment: { preset: 'desert' }, landmarks: [{ type: 'pyramid', at: [10, 50] }], characters: [{ asset: 'mannequin_m', actions: [{ type: 'talk', seconds: 2 }] }], camera: { move: 'orbit' }, ...extra });

test('planShots: one validated shot per scene, cut to the exact scene length', async () => {
  const chat = async () => JSON.stringify({ shots: [shot(), shot({ camera: { move: 'reveal', reveal: 'landmark:0' } })] });
  const { shots } = await planShots({ topic: 't', script, timing }, { chat, requestJson });
  assert.deepStrictEqual(shots.map((s) => s.frames), [104, 130]);
  assert.strictEqual(shots[1].camera.reveal, 'landmark:0');
  assert.strictEqual(shots[0].characters[0].asset, 'mannequin_m');
});

test('planShots: wrong shot count or unknown asset is sent back to the LLM, then fails loudly', async () => {
  const replies = [JSON.stringify({ shots: [shot()] }), JSON.stringify({ shots: [shot(), shot({ characters: [{ asset: 'ghost' }] })] }), JSON.stringify({ shots: [shot(), shot()] })];
  const seen = [];
  const chat = async (msgs) => { seen.push(msgs[msgs.length - 1].content); return replies.shift(); };
  const { shots, attempts } = await planShots({ topic: 't', script, timing }, { chat, requestJson });
  assert.strictEqual(shots.length, 2);
  assert.strictEqual(attempts, 3);
  assert.match(seen[1], /2 sahne için 1 çekim/);
  assert.match(seen[2], /not in the asset library/);
  await assert.rejects(planShots({ topic: 't', script, timing }, { chat: async () => 'nope', requestJson }), (e) => /3B çekim planı/.test(e.userMessage));
});

test('planShots: an unknown prop type is dropped with a warning, no retry, no error', async () => {
  let calls = 0;
  const chat = async () => { calls++; return JSON.stringify({ shots: [shot({ props: [{ type: 'lamp' }, { type: 'umbrella' }] }), shot()] }); };
  const plain = { title: 'x', scenes: [{ text: 'Merhaba dünya.', seconds: 3.5 }, { text: 'Güle güle.', seconds: 4.3 }] }; // nothing for the fit check to ask about
  const plan = await planShots({ topic: 't', script: plain, timing }, { chat, requestJson });
  assert.strictEqual(calls, 1);
  assert.strictEqual(plan.shots.length, 2);
  assert.deepStrictEqual(plan.shots[0].props.map((p) => p.type), ['umbrella']);
  assert.ok(plan.warnings.some((w) => /Çekim 1/.test(w) && /lamp/.test(w)), JSON.stringify(plan.warnings));
});

test('format and quality map to Blender size and preset', () => {
  assert.deepStrictEqual(sizeFor({ format: 'dikey' }, 'STANDARD'), { width: 1080, height: 1920 });
  assert.deepStrictEqual(sizeFor({ format: 'yatay' }, 'STANDARD'), { width: 1920, height: 1080 });
  assert.deepStrictEqual(sizeFor({ format: 'kare' }, 'PREVIEW'), { width: 720, height: 720 });
  assert.strictEqual(presetFor({ quality: 'premium' }), 'CINEMATIC');
  assert.strictEqual(presetFor({ quality: 'auto' }), 'STANDARD');
});

class FakeQueue extends EventEmitter {
  constructor(fail = -1) { super(); this.jobs = []; this.fail = fail; }
  enqueue(spec) {
    const job = { id: `j${this.jobs.length}`, ...spec, status: 'queued', warnings: [], device: 'EEVEE · VULKAN · RTX', result: { renderSeconds: 2 } };
    this.jobs.push(job);
    return { job };
  }
  get(id) { return this.jobs.find((j) => j.id === id); }
  cancel() {}
  wait(id) {
    const j = this.get(id);
    j.status = this.jobs.indexOf(j) === this.fail ? 'failed' : 'done';
    if (j.status === 'failed') j.error = { code: 'GPU_OOM', message: 'oom' };
    j.framesDir = `/frames/${id}`;
    this.emit('update', j);
    return Promise.resolve(j);
  }
}

test('renderFilm: one job per shot, composed on the narration timeline', async () => {
  const shots = (await planShots({ topic: 't', script, timing }, { chat: async () => JSON.stringify({ shots: [shot(), shot()] }), requestJson })).shots;
  const queue = new FakeQueue();
  let composed;
  const stages = [];
  const r = await renderFilm({
    shots, timing, design: { format: 'yatay', quality: 'auto', narration: true }, title: 'T', output: '/x.mp4',
    audio: { rate: 1.05, narration: { file: '/n.mp3', seconds: 5 } }, onStatus: (s, p) => stages.push([s, p]),
  }, { queue, composeVideo: async (o) => { composed = o; return { output: o.output, width: 1920, height: 1080, seconds: 7.8 }; } });
  assert.strictEqual(queue.jobs.length, 2);
  assert.ok(queue.jobs.every((j) => j.scene === 'generic' && j.preset === 'STANDARD' && j.overrides.width === 1920));
  assert.deepStrictEqual(composed.shots.map((s) => s.frames), [104, 130]);
  assert.deepStrictEqual(composed.audioTrack, { file: '/n.mp3', seconds: 5, rate: 1.05, leadFrames: 5 });
  assert.strictEqual(composed.captions.length, 2);
  assert.ok(stages.some(([s]) => s === 'render3d'));
  assert.strictEqual(r.jobs.length, 2);
});

test('renderFilm: a failed Blender job stops the video with a clear message', async () => {
  const shots = (await planShots({ topic: 't', script, timing }, { chat: async () => JSON.stringify({ shots: [shot(), shot()] }), requestJson })).shots;
  await assert.rejects(
    renderFilm({ shots, timing, design: { format: 'dikey' }, output: '/x.mp4', audio: null }, { queue: new FakeQueue(1), composeVideo: async () => assert.fail('must not compose') }),
    (e) => /3B sahne 2 render edilemedi \(ekran kartı belleği yetmedi\)/.test(e.userMessage),
  );
});

test('captions follow word timings and never straddle a scene cut', () => {
  const c = captionsFromWords(timing.words, 30);
  assert.deepStrictEqual(c.map((x) => x.text), ['Piramitler taştan yapıldı.', 'İşçiler rampa kullandı']);
  assert.strictEqual(c[0].from, Math.round(0.15 * 30));
  assert.ok(c[0].to <= c[1].from);
});

test('director prompt lists the costumes and limits egyptian to ancient Egypt', async () => {
  const { systemPrompt } = require('../server/blender/director');
  const { COSTUMES } = require('../server/blender/shotSpec');
  const p = systemPrompt([{ id: 'mannequin_m' }]);
  for (const c of COSTUMES) assert.ok(p.includes(`"${c}"`), c);
  assert.match(p, /ONLY when the topic or scene is about ancient Egypt/);
  const chat = async () => JSON.stringify({ shots: [shot({ characters: [{ asset: 'mannequin_m', costume: 'egyptian' }] }), shot({ characters: [{ asset: 'mannequin_m', costume: 'toga' }] })] });
  const { shots } = await planShots({ topic: 't', script, timing }, { chat, requestJson });
  assert.strictEqual(shots[0].characters[0].costume, 'egyptian');
  assert.ok(!('costume' in shots[1].characters[0]));
});

// --- cross-shot consistency (harmonizeShots) ---
const timing3 = { lead: 0, words: [], scenes: [0, 1, 2].map((i) => ({ startFrame: i * 60, endFrame: i * 60 + 60, seconds: 2 })) };
const scenes3 = (ids) => ({ title: 'T', scenes: ids.map((id, i) => ({ text: `s${i}`, seconds: 2, ...(id === undefined ? {} : { location: { id, name: id } }) })) });
const withChar = (asset, extra = {}, landmarks) => shot({ characters: [{ asset, ...extra }], ...(landmarks ? { landmarks } : {}) });

test('planShots: a character that changes mid-video is put back to the first shot character with a warning', async () => {
  const warns = [];
  const orig = console.warn; console.warn = (m) => warns.push(String(m));
  let calls = 0;
  try {
    const chat = async () => { calls++; return JSON.stringify({ shots: [withChar('mannequin_m'), withChar('procedural_guide', { costume: 'egyptian' }), withChar('mannequin_m')] }); };
    const r = await planShots({ topic: 't', script: scenes3([undefined, undefined, undefined]), timing: timing3 }, { chat, requestJson });
    assert.deepStrictEqual(r.shots.map((s) => s.characters[0].asset), ['mannequin_m', 'mannequin_m', 'mannequin_m']);
    assert.strictEqual(r.shots[1].characters[0].costume, 'egyptian');
    const swapped = r.warnings.filter((w) => /ana karakter/.test(w)); // job 11 adds its own "konuşma eklendi" notes
    assert.strictEqual(swapped.length, 1);
    assert.match(swapped[0], /Çekim 2/);
    assert.ok(warns.some((w) => /Çekim 2/.test(w)));
    assert.strictEqual(calls, 1);
    assert.strictEqual(r.attempts, 1);
  } finally { console.warn = orig; }
});

test('planShots: scenes sharing a location.id get the first environment; other ids or none are untouched', async () => {
  const orig = console.warn; console.warn = () => {};
  try {
    const env = (preset, timeOfDay) => shot({ environment: { preset, timeOfDay, haze: 0.2 } });
    const chat = async () => JSON.stringify({ shots: [env('desert', 'noon'), env('studio', 'sunset'), env('grassland', 'morning')] });
    const r = await planShots({ topic: 't', script: scenes3(['antik-a', 'antik-a', 'doga-b']), timing: timing3 }, { chat, requestJson });
    assert.deepStrictEqual(r.shots[1].environment, r.shots[0].environment);
    assert.strictEqual(r.shots[1].environment.preset, 'desert');
    assert.strictEqual(r.shots[2].environment.preset, 'grassland');
    assert.strictEqual(r.warnings.length, 2); // table forced shot 2 to desert + harmonize aligned its time of day
    const none = await planShots({ topic: 't', script: scenes3([undefined, undefined, undefined]), timing: timing3 }, { chat, requestJson });
    assert.deepStrictEqual(none.shots.map((s) => s.environment.preset), ['desert', 'studio', 'grassland']);
    assert.strictEqual(none.warnings.length, 0);
  } finally { console.warn = orig; }
});

test('harmonizeShots: a consistent plan passes unchanged without warnings and input is not mutated', () => {
  const { harmonizeShots } = require('../server/blender/director');
  const { normalizeShot } = require('../server/blender/shotSpec');
  const shots = [1, 2].map(() => normalizeShot({ ...withChar('mannequin_m'), frames: 30 }, {}));
  const copy = JSON.stringify(shots);
  const r = harmonizeShots(shots, [{ location: { id: 'x' } }, { location: { id: 'x' } }]);
  assert.deepStrictEqual(r.warnings, []);
  assert.strictEqual(JSON.stringify(r.shots), copy);
  const noChar = normalizeShot({ ...shot({ characters: [] }), frames: 30 }, {});
  const r2 = harmonizeShots([noChar, shots[0], { ...shots[1], characters: [{ ...shots[1].characters[0], asset: 'procedural_guide' }] }], []);
  assert.strictEqual(r2.shots[2].characters[0].asset, 'mannequin_m');
  assert.strictEqual(JSON.stringify(shots), copy);
});

test('harmonizeShots (isolated): same location.id with different presets is aligned to the first shot', () => {
  const { harmonizeShots } = require('../server/blender/director');
  const mk = (preset) => ({ environment: { preset, timeOfDay: 'noon' }, characters: [], camera: {} });
  const r = harmonizeShots([mk('desert'), mk('studio'), mk('grassland')], [{ location: { id: 'a' } }, { location: { id: 'a' } }, { location: { id: 'b' } }]);
  assert.strictEqual(r.shots[1].environment.preset, 'desert');
  assert.strictEqual(r.shots[2].environment.preset, 'grassland');
  assert.strictEqual(r.warnings.length, 1);
});

// --- job 7: narration <-> shot fit (fake chat only) ---
const fit = (() => {
  const sc = (text, extra = {}) => ({ text, seconds: 2, ...extra });
  const script3 = { title: 'T', scenes: [sc('Giriş.'), sc('Piramit çok büyük.'), sc('Son.')] };
  const lmShot = (...types) => shot({ environment: { preset: 'desert' }, landmarks: types.map((t) => ({ type: t, at: [5, 30] })) });
  const quiet = async (fn) => { const o = console.warn; console.warn = () => {}; try { return await fn(); } finally { console.warn = o; } };
  return { script3, lmShot, quiet };
})();

test('job 7 (a): nothing missing -> exactly one chat call', async () => {
  let calls = 0;
  const chat = async () => { calls++; return JSON.stringify({ shots: [fit.lmShot(), fit.lmShot('pyramid'), fit.lmShot()] }); };
  const r = await fit.quiet(() => planShots({ topic: 't', script: fit.script3, timing: timing3 }, { chat, requestJson }));
  assert.strictEqual(calls, 1);
  assert.strictEqual(r.shots.length, 3);
});

test('job 7 (b): scene 2 mentions a pyramid, shot has none -> second request for scene 2 only, replacement used', async () => {
  const reqs = [];
  const chat = async (msgs) => {
    reqs.push(msgs);
    if (reqs.length === 1) return JSON.stringify({ shots: [fit.lmShot(), fit.lmShot('rocks'), fit.lmShot()] });
    return JSON.stringify({ shots: [fit.lmShot('pyramid')] });
  };
  const r = await fit.quiet(() => planShots({ topic: 't', script: fit.script3, timing: timing3 }, { chat, requestJson }));
  assert.strictEqual(reqs.length, 2);
  const last = reqs[1][reqs[1].length - 1].content;
  assert.match(last, /scene 2 must include: pyramid/);
  assert.ok(!/scene 1 must|scene 3 must/.test(last));
  assert.match(last, /exactly 1 shot/);
  assert.deepStrictEqual(r.shots.map((s) => s.landmarks.map((l) => l.type)), [[], ['pyramid'], []]);
  assert.strictEqual(r.shots[1].frames, 60);
  assert.ok(!r.warnings.some((w) => /eksik/.test(w)));
});

test('job 7 (c)+(e): second round still misses -> kept with a warning, no error, never a third call', async () => {
  let calls = 0;
  const chat = async () => { calls++; return JSON.stringify({ shots: calls === 1 ? [fit.lmShot(), fit.lmShot(), fit.lmShot()] : [fit.lmShot('rocks')] }); };
  const r = await fit.quiet(() => planShots({ topic: 't', script: fit.script3, timing: timing3 }, { chat, requestJson }));
  assert.strictEqual(calls, 2);
  assert.strictEqual(r.shots.length, 3);
  assert.ok(r.warnings.some((w) => /Çekim 2/.test(w) && /pyramid/.test(w)));
});

test('job 7 (d): second round throws or returns garbage -> first plan stays, warning, no error', async () => {
  for (const [second, want] of [[async () => { throw new Error('ağ'); }, 2], [async () => 'not json', 3], [async () => JSON.stringify({ shots: [] }), 3]]) {
    let calls = 0;
    const chat = async () => { calls++; if (calls === 1) return JSON.stringify({ shots: [fit.lmShot(), fit.lmShot(), fit.lmShot()] }); return second(); };
    const r = await fit.quiet(() => planShots({ topic: 't', script: fit.script3, timing: timing3 }, { chat, requestJson }));
    assert.strictEqual(calls, want); // job 21: an invalid reply gets 1 more try (2 in all); a network error none
    assert.strictEqual(r.shots.length, 3);
    assert.deepStrictEqual(r.shots[1].landmarks, []); // landmarks are never added by the code
    assert.ok(r.warnings.some((w) => /yeniden plan alınamadı/.test(w)));
  }
});

test('job 7 (f): harmonizeShots is applied again after the second round', async () => {
  const sc = (text, loc) => ({ text, seconds: 2, location: { id: loc, name: loc } });
  const script = { title: 'T', scenes: [sc('Giriş.', 'antik-a'), sc('Piramit.', 'antik-a'), sc('Son.', 'antik-a')] };
  let calls = 0;
  const chat = async () => {
    calls++;
    if (calls === 1) return JSON.stringify({ shots: [0, 1, 2].map(() => withChar('mannequin_m', {}, [])) });
    // replacement brings another character and another time of day
    return JSON.stringify({ shots: [shot({ environment: { preset: 'desert', timeOfDay: 'sunset' }, characters: [{ asset: 'procedural_guide' }], landmarks: [{ type: 'pyramid', at: [5, 40] }] })] });
  };
  const r = await fit.quiet(() => planShots({ topic: 't', script, timing: timing3 }, { chat, requestJson }));
  assert.strictEqual(calls, 2);
  assert.strictEqual(r.shots[1].characters[0].asset, 'mannequin_m');
  assert.deepStrictEqual(r.shots[1].environment, r.shots[0].environment);
  assert.strictEqual(r.shots[1].landmarks[0].type, 'pyramid');
});

test('job 7: studio shots are not checked; objects count too', () => {
  const { findMissing } = require('../server/blender/director');
  const studio = fit.lmShot(); studio.environment = { preset: 'studio' };
  assert.deepStrictEqual(findMissing([studio], [{ text: 'Piramit.' }]), []);
  assert.deepStrictEqual(findMissing([fit.lmShot()], [{ text: 'Merhaba', location: { props: ['palmiye'] } }]), [{ index: 0, missing: ['palm'] }]);
});

// --- job 8: new environments in the prompt, findMissing and enforcement ---
test('job 8: prompt describes every environment, night, and keeps landmarks out of indoor scenes', () => {
  const { systemPrompt, ENV_DESCRIPTIONS } = require('../server/blender/director');
  const { ENVIRONMENTS, INDOOR, TIMES } = require('../server/blender/shotSpec');
  const p = systemPrompt([{ id: 'mannequin_m' }]);
  for (const e of ENVIRONMENTS) {
    assert.ok(ENV_DESCRIPTIONS[e], `description for ${e}`);
    assert.ok(p.includes(`${e}: ${ENV_DESCRIPTIONS[e]}`), e);
  }
  for (const t of TIMES) assert.ok(p.includes(t), t);
  assert.ok(p.includes(`Indoor presets (${INDOOR.join(', ')}) have NO landmarks`));
});

test('job 8: findMissing skips every indoor preset and checks outdoor ones (beach, city, space)', () => {
  const { findMissing } = require('../server/blender/director');
  const sc = [{ text: 'Kayalar ve palmiyeler.' }];
  for (const p of ['studio', 'room', 'classroom', 'lab']) {
    const s = fit.lmShot(); s.environment = { preset: p };
    assert.deepStrictEqual(findMissing([s], sc), [], p);
  }
  for (const p of ['beach', 'city', 'space']) {
    const s = fit.lmShot(); s.environment = { preset: p };
    assert.deepStrictEqual(findMissing([s], sc), [{ index: 0, missing: ['rocks', 'palm'] }], p);
  }
});

test('job 8: forcing an indoor environment removes landmarks and their references', () => {
  const { enforceEnvironments } = require('../server/blender/director');
  const { normalizeShot } = require('../server/blender/shotSpec');
  const s = normalizeShot({ environment: { preset: 'desert' }, landmarks: [{ type: 'pyramid', at: [10, 50] }], characters: [{ asset: 'mannequin_m', actions: [{ type: 'point', at: 'landmark:0' }] }], camera: { move: 'reveal', reveal: 'landmark:0' }, frames: 90 });
  const r = enforceEnvironments([s], [{ location: { id: 'laboratuvar-deney' } }]);
  const out = r.shots[0];
  assert.strictEqual(out.environment.preset, 'lab');
  assert.deepStrictEqual(out.landmarks, []);
  assert.strictEqual(out.camera.reveal, null);
  assert.strictEqual(out.frames, 90);
  const night = enforceEnvironments([s], [{ location: { id: 'sehir-sokak', time_of_day: 'gece' } }]).shots[0];
  assert.deepStrictEqual([night.environment.preset, night.environment.timeOfDay, night.landmarks.length], ['city', 'night', 1]);
});

// --- job 9: props in the prompt, findMissing (indoors too) and the refit round ---
test('job 9: prompt lists every prop type with its description, "on", "holds" and the objects rule', () => {
  const { systemPrompt, PROP_DESCRIPTIONS } = require('../server/blender/director');
  const { PROPS, HOLDABLE, OUTDOOR_PROPS } = require('../server/blender/shotSpec');
  const p = systemPrompt([{ id: 'mannequin_m' }]);
  assert.ok(p.includes(`type ${PROPS.join(' | ')}`));
  for (const t of PROPS) {
    assert.ok(PROP_DESCRIPTIONS[t], `description for ${t}`);
    assert.ok(p.includes(`${t}: ${PROP_DESCRIPTIONS[t]}`), t);
  }
  assert.match(p, /"on":"prop:N"/);
  assert.ok(p.includes(`"holds":"prop:N"`) && p.includes(HOLDABLE.join(', ')));
  assert.ok(p.includes(`${OUTDOOR_PROPS.join(' and ')} are outdoor only`));
  assert.match(p, /"state":"open"\|"closed"/);
  assert.match(p, /show every object of the "objects" list/);
});

test('job 9: findMissing checks props indoors too, but never asks for tree/cloud inside', () => {
  const { findMissing } = require('../server/blender/director');
  const lab = (props = []) => ({ environment: { preset: 'lab' }, landmarks: [], props, characters: [] });
  const sc = [{ text: 'Kitabı açalım.', location: { props: ['bilgisayar', 'deney şişesi'] } }];
  assert.deepStrictEqual(findMissing([lab()], sc), [{ index: 0, missing: ['book', 'computer', 'flask'] }]);
  assert.deepStrictEqual(findMissing([lab([{ type: 'book' }, { type: 'computer' }, { type: 'flask' }])], sc), []);
  assert.deepStrictEqual(findMissing([lab()], [{ text: 'Ağaçlar ve bulutlar, palmiyeler.' }]), []); // indoor: no tree, cloud or landmark
  const meadow = { environment: { preset: 'grassland' }, landmarks: [], props: [], characters: [] };
  assert.deepStrictEqual(findMissing([meadow], [{ text: 'Ağaçlar ve bulutlar, palmiyeler.' }]), [{ index: 0, missing: ['palm', 'tree', 'cloud'] }]);
});

test('job 9: a lab scene that names a book without one in the shot gets one refit round with props wording', async () => {
  const sc = (text, props = []) => ({ text, seconds: 2, location: { id: 'laboratuvar-deney', name: 'Laboratuvar', props } });
  const script = { title: 'T', scenes: [sc('Giriş.'), sc('Kitabı açalım.', ['kitap']), sc('Son.')] };
  const labShot = (props = []) => ({ environment: { preset: 'lab' }, props, characters: [{ asset: 'mannequin_m', actions: [{ type: 'talk', seconds: 1 }] }], camera: { move: 'static' } });
  const reqs = [];
  const chat = async (msgs) => {
    reqs.push(msgs);
    if (reqs.length === 1) return JSON.stringify({ shots: [labShot(), labShot(), labShot()] });
    return JSON.stringify({ shots: [labShot([{ type: 'table', at: [1.4, 0.6] }, { type: 'book', on: 'prop:0' }])] });
  };
  const r = await fit.quiet(() => planShots({ topic: 't', script, timing: timing3 }, { chat, requestJson }));
  assert.strictEqual(reqs.length, 2);
  assert.match(reqs[1][reqs[1].length - 1].content, /scene 2 must include: book \(props type\)/);
  assert.deepStrictEqual(r.shots[1].props.map((p) => [p.type, p.on || null]), [['table', null], ['book', 'prop:0']]);
  assert.ok(!r.warnings.some((w) => /eksik/.test(w)));
});

test('job 9: forcing an indoor environment drops outdoor-only props', () => {
  const { enforceEnvironments } = require('../server/blender/director');
  const { normalizeShot } = require('../server/blender/shotSpec');
  const s = normalizeShot({ environment: { preset: 'grassland' }, props: [{ type: 'tree', at: [3, 8] }, { type: 'book' }], characters: [{ asset: 'mannequin_m', holds: 'prop:1' }], frames: 60 });
  const out = enforceEnvironments([s], [{ location: { id: 'sinif-ders' } }]).shots[0];
  assert.strictEqual(out.environment.preset, 'classroom');
  assert.deepStrictEqual(out.props.map((p) => p.type), ['book']);
  assert.strictEqual(out.characters[0].holds, 'prop:0');
});

// --- job 10: weather is decided by the code ---
test('job 10: prompt says weather is fixed by the scene', () => {
  const { systemPrompt } = require('../server/blender/director');
  const p = systemPrompt([{ id: 'mannequin_m', label: 'M' }]);
  assert.match(p, /environment\.weather \{rain, wind, fog\} is fixed by the scene/);
  assert.match(p, /do not set it/);
});

test('job 10: enforceEnvironments writes the code weather over the LLM one; indoors and space stay calm', () => {
  const { enforceEnvironments } = require('../server/blender/director');
  const { normalizeShot } = require('../server/blender/shotSpec');
  const mk = (preset, weather) => normalizeShot({ environment: { preset, weather }, characters: [], frames: 30 });
  const scenes = [
    { text: 'Fırtına geliyor.', sfx: 'whoosh', location: { id: 'deniz-firtina', name: 'Deniz kıyısında fırtına' } },
    { text: 'Güneşli bir gün.', location: { id: 'doga-a', name: 'Çayır' } },
    { text: 'Dışarıda yağmur var.', sfx: 'rain', location: { id: 'laboratuvar-a', name: 'Laboratuvar' } },
    { text: 'Uzayda rüzgâr yok.', location: { id: 'uzay-a', name: 'Ay yüzeyi' } },
    { text: 'Sisli bir sabah.' },
  ];
  const r = enforceEnvironments([mk('beach'), mk('grassland', { rain: 1, fog: 1 }), mk('lab'), mk('space'), mk('city')], scenes);
  assert.deepStrictEqual(r.shots[0].environment.weather, { rain: 0.85, wind: 0.8, fog: 0 });
  assert.deepStrictEqual(r.shots[1].environment.weather, { rain: 0, wind: 0, fog: 0 }); // LLM storm removed
  assert.deepStrictEqual(r.shots[2].environment.weather, { rain: 0, wind: 0, fog: 0 }); // indoor
  assert.deepStrictEqual(r.shots[3].environment.weather, { rain: 0, wind: 0, fog: 0 }); // space
  assert.ok(r.shots[4].environment.weather.fog > 0); // no location: narration still counts
  const again = enforceEnvironments(r.shots, scenes);
  assert.deepStrictEqual(again.shots, r.shots); // idempotent
});

test('job 10: planShots keeps one weather per location.id and harmonizeShots aligns weather', async () => {
  const { harmonizeShots } = require('../server/blender/director');
  const orig = console.warn; console.warn = () => {};
  try {
    const sc = (text) => ({ text, seconds: 2, location: { id: 'doga-tepe', name: 'Tepe' } });
    const s3 = { title: 'T', scenes: [sc('Rüzgâr çok sert esiyor.'), sc('Sakin.'), { text: 'Son.', seconds: 2 }] };
    const t3 = { lead: 0, scenes: [0, 1, 2].map((i) => ({ startFrame: i * 60, endFrame: i * 60 + 60, seconds: 2 })), words: [] };
    const chat = async () => JSON.stringify({ shots: [shot({ environment: { preset: 'grassland' } }), shot({ environment: { preset: 'grassland', weather: { rain: 1 } } }), shot({ environment: { preset: 'desert' } })] });
    const r = await planShots({ topic: 't', script: s3, timing: t3 }, { chat, requestJson });
    assert.ok(r.shots[0].environment.weather.wind > 0);
    assert.deepStrictEqual(r.shots[1].environment, r.shots[0].environment);
    assert.ok(!r.warnings.some((w) => /mekânı için ortam/.test(w)), 'weather already equal: harmonize has nothing to fix');
    // harmonize alone: a different weather on the same id is aligned to the first shot
    const a = { environment: { preset: 'beach', timeOfDay: 'noon', weather: { rain: 0.8, wind: 0.7, fog: 0 } }, characters: [], camera: {} };
    const b = { environment: { preset: 'beach', timeOfDay: 'noon', weather: { rain: 0, wind: 0, fog: 0 } }, characters: [], camera: {} };
    const h = harmonizeShots([a, b], [{ location: { id: 'x' } }, { location: { id: 'x' } }]);
    assert.deepStrictEqual(h.shots[1].environment.weather, a.environment.weather);
    assert.strictEqual(h.warnings.length, 1);
  } finally { console.warn = orig; }
});

// ---- job 11: the narrator faces the camera and talks for most of each narrated scene ----
const fs = require('fs');
const pathMod = require('path');
const { ensureSpeaking, SPEAK, WALK_SPEEDS, WALK_SPEED } = require('../server/blender/director');
const { normalizeShot: norm, MAX: MAXSPEC } = require('../server/blender/shotSpec');

// real video_v2 shots (scene 1 lab 3.9 s: walk+point+turn+talk; 4 beach 6.5 s: walk+point; 8 lab 2.2 s: walk+idle; 2 grassland: walk+wave)
const v2 = (frames, preset, actions, at = [-2, 0]) => norm({ frames, environment: { preset }, characters: [{ asset: 'mannequin_m', at, facing: 90, actions }], camera: { move: 'dolly' } });
const V2 = {
  s1: v2(118, 'lab', [{ type: 'walk', to: [0, 0] }, { type: 'point', at: [0, 20, 5] }, { type: 'turn', face: 'camera' }, { type: 'talk', seconds: 3.9 }]),
  s2: v2(193, 'grassland', [{ type: 'walk', to: [0, 0] }, { type: 'turn', face: 'camera' }, { type: 'wave', seconds: 6.4 }], [-3, 0]),
  s4: v2(194, 'beach', [{ type: 'walk', to: [0, 0] }, { type: 'point', at: [0, 20, 5] }], [-3, 0]),
  s8: v2(66, 'lab', [{ type: 'walk', to: [0, 0] }, { type: 'idle', seconds: 2.2 }]),
};
const talkText = [{ text: 'Anlatım var.' }];
const walkSec = (c, speed = WALK_SPEED) => {
  let p = c.at; let t = 0;
  for (const a of c.actions) if (a.type === 'walk') { t += Math.hypot(a.to[0] - p[0], a.to[1] - p[1]) / speed; p = a.to; }
  return t;
};

test('job 11: real v2 shots - walk <= 30%, closing talk fills the rest, turn camera before it', () => {
  for (const [name, s] of Object.entries(V2)) {
    const r = ensureSpeaking([s], talkText);
    const c = r.shots[0].characters[0];
    const total = s.frames / 30;
    const last = c.actions[c.actions.length - 1];
    assert.strictEqual(last.type, 'talk', name);
    assert.ok(walkSec(c) <= total * SPEAK.walkShare + 0.05, `${name} walk ${walkSec(c)} of ${total}`);
    assert.ok(last.seconds >= total * SPEAK.talkShare - 0.1, `${name} talk ${last.seconds} of ${total}`);
    assert.ok(last.seconds <= total, name);
    const ti = c.actions.length - 1;
    assert.deepStrictEqual(c.actions[ti - 1], { type: 'turn', face: 'camera' }, name); // facing 90: it must turn
    assert.ok(c.actions.length <= MAXSPEC.actions, name);
    assert.ok(r.warnings.length === 1 && new RegExp(`^Çekim 1:`).test(r.warnings[0]), name);
  }
  const s8 = ensureSpeaking([V2.s8], talkText).shots[0].characters[0].actions;
  assert.ok(!s8.some((a) => a.type === 'walk' || a.type === 'idle')); // 2.2 s scene: no walking at all
  const s2 = ensureSpeaking([V2.s2], talkText).shots[0].characters[0].actions;
  assert.ok(s2[0].type === 'walk' && s2[0].to[0] < 0, 'long scene keeps a short walk toward the original target (direction kept)');
  assert.ok(ensureSpeaking([V2.s4], talkText).warnings[0].includes('konuşma eklendi'));
});

test('job 11: idempotent, input not mutated, no character or no narration -> untouched', () => {
  const input = JSON.stringify(Object.values(V2));
  const once = ensureSpeaking(Object.values(V2), Object.values(V2).map(() => talkText[0]));
  assert.strictEqual(JSON.stringify(Object.values(V2)), input);
  const twice = ensureSpeaking(once.shots, once.shots.map(() => talkText[0]));
  assert.deepStrictEqual(twice.shots, once.shots);
  assert.deepStrictEqual(twice.warnings, []);
  const noChar = norm({ frames: 90, environment: { preset: 'space' } });
  const silent = ensureSpeaking([noChar, V2.s1], [talkText[0], { text: '  ' }]);
  assert.strictEqual(silent.shots[0], noChar);
  assert.strictEqual(silent.shots[1], V2.s1);
  assert.deepStrictEqual(silent.warnings, []);
  assert.strictEqual(ensureSpeaking([V2.s1], []).shots[0], V2.s1); // no scene text known
});

test('job 11: a second character and a landmark camera subject; action cap holds', () => {
  const two = norm({ frames: 150, environment: { preset: 'beach' }, landmarks: [{ type: 'palm', at: [4, 20] }],
    characters: [
      { asset: 'mannequin_m', at: [-3, 0], facing: 90, actions: [{ type: 'walk', to: [0, 0] }, { type: 'point', at: 'landmark:0' }, { type: 'wave' }, { type: 'idle' }, { type: 'walk', to: [2, 0] }, { type: 'talk' }] },
      { asset: 'procedural_guide', at: [2, 0], facing: 180, actions: [{ type: 'idle', seconds: 3 }] },
    ], camera: { subject: 'landmark:0' } });
  const r = ensureSpeaking([two], talkText);
  assert.deepStrictEqual(r.shots[0].characters[1], two.characters[1]);
  const acts = r.shots[0].characters[0].actions;
  assert.ok(acts.length <= MAXSPEC.actions);
  assert.strictEqual(acts[acts.length - 1].type, 'talk');
  assert.match(r.warnings[0], /kamera manzaraya bakıyor/);
});

test('job 11: planShots applies it; walk speeds match actors.py', async () => {
  const orig = console.warn; console.warn = () => {};
  try {
    const walky = () => shot({ characters: [{ asset: 'mannequin_m', at: [-3, 0], facing: 90, actions: [{ type: 'walk', to: [0, 0] }, { type: 'idle', seconds: 1.5 }] }] });
    const chat = async () => JSON.stringify({ shots: [walky(), walky(), walky()] });
    const r = await planShots({ topic: 't', script: scenes3([undefined, undefined, undefined]), timing: timing3 }, { chat, requestJson });
    for (const s of r.shots) assert.strictEqual(s.characters[0].actions[s.characters[0].actions.length - 1].type, 'talk');
    assert.ok(r.warnings.some((w) => /Çekim 1: .*yürüyüş kaldırıldı/.test(w)));
  } finally { console.warn = orig; }
  const py = fs.readFileSync(pathMod.join(__dirname, '..', 'server', 'blender', 'python', 'builders', 'actors.py'), 'utf8');
  assert.ok(py.includes(`self.walk_speed = ${WALK_SPEEDS.procedural_guide}`));
  assert.ok(WALK_SPEED <= 0.96); // the measured mannequin speed is ~0.96 m/s; the slower value keeps the estimate safe
  const generic = fs.readFileSync(pathMod.join(__dirname, '..', 'server', 'blender', 'python', 'scenes', 'generic.py'), 'utf8');
  assert.match(generic, /closing talk lasts to the end of the shot/);
});

test('job 13: the prompt keeps props close to the presenter for the narrow portrait frame', () => {
  const { systemPrompt } = require('../server/blender/director');
  const p = systemPrompt([{ id: 'mannequin_m' }]);
  assert.match(p, /within 1\.5 m beside it \(\|x - presenter x\| <= 1\.5\)/);
  assert.match(p, /portrait and the frame is narrow/);
  assert.match(p, /parasol \(umbrella scale 2\+\)/);
});

// --- job 21: props the director still leaves out are added by the code ---
test('job 21: re-plan fails twice -> missing props are added by the code (umbrella beside the presenter, flask on a table)', async () => {
  const sc = (text, props = [], id = 'sahil-a') => ({ text, seconds: 2, location: { id, name: id, props } });
  const script = { title: 'T', scenes: [sc('Şemsiye rüzgârda kapanır.'), sc('Deney şişesi masada durur.', ['deney şişesi'], 'laboratuvar-a'), sc('Son.')] };
  const beach = () => ({ environment: { preset: 'beach' }, characters: [{ asset: 'mannequin_m', at: [-1, 0], actions: [{ type: 'walk', to: [0.5, 0.2] }, { type: 'talk', seconds: 1 }] }], camera: { move: 'orbit' } });
  const lab = () => ({ environment: { preset: 'lab' }, characters: [{ asset: 'mannequin_m', actions: [{ type: 'talk', seconds: 1 }] }], camera: { move: 'static' } });
  let calls = 0;
  const chat = async () => { calls++; return calls === 1 ? JSON.stringify({ shots: [beach(), lab(), beach()] }) : 'bozuk {json'; };
  const r = await fit.quiet(() => planShots({ topic: 't', script, timing: timing3 }, { chat, requestJson }));
  assert.strictEqual(calls, 3, 'first plan + 2 tries of the re-plan');
  const u = r.shots[0].props.find((p) => p.type === 'umbrella');
  assert.ok(u, 'umbrella added');
  assert.strictEqual(u.state, 'open');
  assert.ok(u.scale <= 1.2, 'small enough for a portrait frame');
  // where the presenter ends up after the plan's own fixes (job 11 may shorten the walk)
  const c = r.shots[0].characters[0];
  let end = c.at;
  for (const a of c.actions) if (a.type === 'walk') end = a.to;
  const d = Math.hypot(u.at[0] - end[0], u.at[1] - end[1]);
  assert.ok(d > 0.8 && d < 2.5, `beside where the presenter ends up (${d.toFixed(2)} m)`);
  assert.deepStrictEqual(r.shots[1].props.map((p) => [p.type, p.on || null]), [['table', null], ['flask', 'prop:0']]);
  assert.deepStrictEqual(r.shots[2].props, [], 'nothing asked, nothing added');
  assert.ok(r.warnings.some((w) => /Çekim 1/.test(w) && /kodla eklendi/.test(w) && /umbrella/.test(w)));
  const { findMissing } = require('../server/blender/director');
  assert.deepStrictEqual(findMissing(r.shots, script.scenes), []);
});

test('job 21: a re-plan that still misses a prop gets it from the code; an existing table is reused; outdoor-only props stay out of rooms', () => {
  const { addMissingProps } = require('../server/blender/director');
  const { normalizeShot } = require('../server/blender/shotSpec');
  const room = normalizeShot({ environment: { preset: 'classroom' }, props: [{ type: 'table', at: [1.2, 0.5] }], characters: [{ asset: 'mannequin_m' }], frames: 60 });
  const out = addMissingProps([room], [{ index: 0, missing: ['computer', 'book', 'tree'] }]);
  assert.deepStrictEqual(out.shots[0].props.map((p) => [p.type, p.on || null]), [['table', null], ['computer', 'prop:0'], ['book', 'prop:0']]);
  assert.strictEqual(room.props.length, 1, 'input not mutated');
  const full = normalizeShot({ environment: { preset: 'grassland' }, props: Array.from({ length: 10 }, (_, i) => ({ type: 'cloud', at: [i, 20] })), characters: [{ asset: 'mannequin_m' }], frames: 60 });
  assert.strictEqual(addMissingProps([full], [{ index: 0, missing: ['umbrella'] }]).shots[0].props.length, 10, 'never past MAX.props');
});

test('job 21: added props do not overlap each other or the props already there', () => {
  const { addMissingProps } = require('../server/blender/director');
  const { normalizeShot } = require('../server/blender/shotSpec');
  const R = { umbrella: 0.6, table: 0.8, chair: 0.35, tree: 1.6 };
  const lab = normalizeShot({ environment: { preset: 'lab' }, props: [{ type: 'chair', at: [-1.2, 0.4] }], characters: [{ asset: 'mannequin_m' }], frames: 60 });
  const ps = addMissingProps([lab], [{ index: 0, missing: ['umbrella', 'flask', 'chair'] }]).shots[0].props.filter((p) => !p.on);
  assert.deepStrictEqual(ps.map((p) => p.type).sort(), ['chair', 'table', 'umbrella']);
  for (let i = 0; i < ps.length; i++) {
    for (let j = i + 1; j < ps.length; j++) {
      const d = Math.hypot(ps[i].at[0] - ps[j].at[0], ps[i].at[1] - ps[j].at[1]);
      assert.ok(d >= R[ps[i].type] + R[ps[j].type], `${ps[i].type}/${ps[j].type} ${d.toFixed(2)} m`);
    }
    assert.ok(Math.hypot(ps[i].at[0], ps[i].at[1]) >= R[ps[i].type] + 0.3, `${ps[i].type} clear of the presenter`);
  }
});
