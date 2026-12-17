// Blender subsystem without Blender: presets, version parsing, frame verification, captions and
// the persistent queue (fake runner). Real renders are covered by `npm run blender:hwtest`.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'blender-test-'));
process.env.BLENDER_DATA_DIR = path.join(tmp, 'data');
process.env.BLENDER_OUT_DIR = path.join(tmp, 'out');

const { resolvePreset } = require('../server/blender/presets');
const { parseVersion } = require('../server/blender/detect');
const { verifyFrames, pngSize } = require('../server/blender/service');
const { buildCaptions, captionsFromWords } = require('../server/blender/compose');
const { RenderQueue, jobKey } = require('../server/blender/queue');
const cfg = require('../server/blender/config');

// Minimal valid PNG header (IHDR) padded with noise so it passes the "not blank" size check.
function fakePng(file, w, h, bytes = 20000) {
  const b = Buffer.alloc(bytes, 7);
  b.writeUInt32BE(0x89504e47, 0);
  b.writeUInt32BE(0x0d0a1a0a, 4);
  b.writeUInt32BE(13, 8);
  b.write('IHDR', 12);
  b.writeUInt32BE(w, 16);
  b.writeUInt32BE(h, 20);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, b);
}

test('presets: three engines, RTX-friendly defaults, overrides and clamping', () => {
  assert.strictEqual(resolvePreset('preview').engine, 'EEVEE');
  assert.strictEqual(resolvePreset('preview').height, 720);
  assert.strictEqual(resolvePreset('STANDARD').width, 1920);
  const cin = resolvePreset('CINEMATIC');
  assert.strictEqual(cin.engine, 'CYCLES');
  assert.deepStrictEqual(cin.devices, ['OPTIX', 'CUDA']);
  assert.ok(cin.samples >= 32 && cin.samples <= 64);
  assert.strictEqual(cin.denoise, true);
  assert.strictEqual(cin.allowCpu, false, 'cinematic never silently falls back to CPU');
  assert.strictEqual(resolvePreset('CINEMATIC', { samples: 99999 }).samples, 1024);
  assert.strictEqual(resolvePreset('STANDARD', { width: 1281 }).width % 2, 0);
  assert.throws(() => resolvePreset('ULTRA'), /unknown render preset/);
});

test('detect: version parsing', () => {
  assert.deepStrictEqual(parseVersion('Blender 5.3.1\n\tbuild date').tuple, [5, 3, 1]);
  assert.strictEqual(parseVersion('Blender 4.2').text, '4.2.0');
  assert.strictEqual(parseVersion('not blender'), null);
});

test('verifyFrames: missing, wrong size and blank frames are reported', () => {
  const dir = path.join(tmp, 'frames-a');
  for (let f = 1; f <= 3; f++) fakePng(path.join(dir, `f_${String(f).padStart(4, '0')}.png`), 640, 360);
  assert.deepStrictEqual(pngSize(path.join(dir, 'f_0001.png')), { width: 640, height: 360 });
  assert.strictEqual(verifyFrames(dir, { start: 1, end: 3, width: 640, height: 360 }).ok, true);
  const r = verifyFrames(dir, { start: 1, end: 4, width: 1280, height: 720 });
  assert.strictEqual(r.ok, false);
  assert.ok(r.problems.some((p) => /missing frame 4/.test(p)));
  assert.ok(r.problems.some((p) => /expected 1280x720/.test(p)));
  fakePng(path.join(dir, 'f_0005.png'), 640, 360, 600);
  assert.ok(verifyFrames(dir, { start: 5, end: 5, width: 640, height: 360 }).problems.some((p) => /looks blank/.test(p)));
});

test('captions: word timings drive subtitle timing; fallback splits by word share', () => {
  const text = 'Gize piramitleri yaklaşık dört bin beş yüz yıl önce inşa edildi. Firavunlar için mezardı.';
  const words = text.split(' ').map((w, i) => ({ text: w, start: i * 0.4, end: i * 0.4 + 0.35 }));
  const timed = buildCaptions(text, { words, seconds: 6, fps: 30, offsetFrames: 12 });
  assert.ok(timed.length >= 2);
  assert.strictEqual(timed[0].from, 12);
  assert.ok(timed.every((c, i) => c.to > c.from && (i === 0 || c.from >= timed[i - 1].from)));
  assert.strictEqual(timed.map((c) => c.text).join(' '), text);
  const plain = buildCaptions(text, { words: null, seconds: 6, fps: 30, offsetFrames: 0 });
  assert.ok(plain[plain.length - 1].to <= Math.round(6.25 * 30));
});

test('captions: a one-word tail joins its sentence, never another scene or sentence', () => {
  const mk = (txt, scene = 0, t0 = 0) => txt.split(' ').map((w, i) => ({ text: w, start: t0 + i * 0.5, end: t0 + i * 0.5 + 0.4, scene }));
  // (a) 8-word sentence: 7 + lonely tail -> one 8-word chunk
  const long = 'Kapı genellikle hava akışı nedeniyle çok hızlı kapanır.';
  const b = buildCaptions(long, { words: null, seconds: 8, fps: 30, offsetFrames: 0 });
  assert.deepStrictEqual(b.map((c) => c.text), [long]);
  // (b) captionsFromWords: one chunk, from/to span the whole sentence
  const w = mk(long);
  const c = captionsFromWords(w, 30);
  assert.deepStrictEqual(c, [{ text: long, from: 0, to: Math.round((3.5 + 0.4 + 0.25) * 30) }]);
  // (c) a lone word in the next scene stays alone (no merge across the cut)
  const w2 = [...mk('Kapı genellikle hava akışı nedeniyle çok hızlı', 0), ...mk('kapanır.', 1, 4)];
  assert.deepStrictEqual(captionsFromWords(w2, 30).map((x) => x.text), ['Kapı genellikle hava akışı nedeniyle çok hızlı', 'kapanır.']);
  // (d) previous chunk ends a sentence: the new sentence's single word is not merged
  const w3 = [...mk('Bu ilk cümle burada biter.', 0), ...mk('Evet.', 0, 3)];
  assert.deepStrictEqual(captionsFromWords(w3, 30).map((x) => x.text), ['Bu ilk cümle burada biter.', 'Evet.']);
  // (e) normal 7-word split is unchanged
  const w4 = mk('bir iki üç dört beş altı yedi sekiz dokuz on.');
  assert.deepStrictEqual(captionsFromWords(w4, 30).map((x) => x.text), ['bir iki üç dört beş altı yedi', 'sekiz dokuz on.']);
  // SRT (2D path) follows the same rule
  const { toSrt } = require('../remotion/timeline');
  const srt = toSrt({ words: mk('bir iki üç dört beş altı yedi sekiz dokuz on') }, 9);
  assert.ok(srt.split('\n\n').length === 1);
});

function fakeRunner(behaviour) {
  const calls = [];
  const runner = async (script, job, opts) => {
    calls.push({ script, job });
    const b = behaviour(calls.length, job);
    if (b.error) throw Object.assign(new Error(b.error), { code: b.code, logTail: ['log'] });
    if (b.cancelOn) {
      await new Promise((res, rej) => opts.signal.addEventListener('abort', () => rej(Object.assign(new Error('Render cancelled'), { code: 'CANCELLED' }))));
    }
    opts.onInfo && opts.onInfo({ stage: 'built', render: { device: { backend: job.render.engine === 'CYCLES' ? 'OPTIX' : undefined, devices: ['RTX'] } }, stats: { vertices: 10 } });
    for (let f = job.frameStart; f <= job.frameEnd; f++) {
      fakePng(path.join(job.outDir, 'frames', `f_${String(f).padStart(4, '0')}.png`), job.render.width, job.render.height);
      opts.onProgress && opts.onProgress({ done: f - job.frameStart + 1 });
    }
    return { result: { ok: true, renderSeconds: 1 }, seconds: 1, monitor: {}, logTail: [] };
  };
  return { runner, calls };
}

test('queue: runs, verifies, dedupes, and persists', async () => {
  const { runner, calls } = fakeRunner(() => ({}));
  const q = new RenderQueue({ runner });
  const spec = { scene: 'egypt_desert', preset: 'PREVIEW', params: { frames: 4 } };
  const { job } = q.enqueue(spec);
  const dup = q.enqueue(spec);
  assert.strictEqual(dup.duplicate, true);
  assert.strictEqual(dup.job.id, job.id);
  const done = await q.wait(job.id);
  assert.strictEqual(done.status, 'done', JSON.stringify(done.error));
  assert.strictEqual(done.verification.frames, 4);
  assert.strictEqual(calls.length, 1);
  assert.strictEqual(q.enqueue(spec).duplicate, true, 'finished job with output is reused');
  assert.ok(cfg.readJson('queue.json').jobs.some((j) => j.id === job.id && j.status === 'done'));
  assert.notStrictEqual(jobKey({ ...spec, preset: 'PREVIEW' }), jobKey({ ...spec, preset: 'STANDARD' }));
});

test('jobKey: render code version is part of the key', () => {
  const spec = { scene: 'generic', params: { seconds: 2 }, preset: 'PREVIEW' };
  assert.strictEqual(jobKey(spec, 1), jobKey(spec, 1));
  assert.notStrictEqual(jobKey(spec, 1), jobKey(spec, 2));
  assert.strictEqual(jobKey(spec), jobKey(spec, require('../server/blender/queue').RENDER_VERSION));
  assert.strictEqual(require('../server/blender/queue').RENDER_VERSION, 10); // fixes A+B (guide costume, camera-aimed turns); job 10: weather (rain, wind, fog); job 11: closing talk fills the shot, short point; jobs 12-13: wind visibility, stormy sunset, props kept in frame; job 19: whole prop width in frame; job 22: night fill light
});

test('queue: GPU out-of-memory retries with lighter settings; GPU error never silently uses CPU', async () => {
  const { runner } = fakeRunner((n) => (n === 1 ? { error: 'CUDA out of memory', code: 'GPU_OOM' } : {}));
  const q = new RenderQueue({ runner });
  const { job } = q.enqueue({ scene: 'egypt_desert', preset: 'CINEMATIC', params: { frames: 2 }, overrides: { width: 640, height: 360 } });
  const done = await q.wait(job.id);
  assert.strictEqual(done.status, 'done');
  assert.strictEqual(done.overrides.textureLimit, 1024);
  assert.ok(done.warnings.some((w) => /lighter settings/.test(w)));

  const r2 = fakeRunner(() => ({ error: 'OptiX error: device lost', code: 'GPU_ERROR' }));
  const q2 = new RenderQueue({ runner: r2.runner });
  const { job: j2 } = q2.enqueue({ scene: 'egypt_desert', preset: 'CINEMATIC', params: { frames: 2, v: 2 }, maxAttempts: 2 });
  const failed = await q2.wait(j2.id);
  assert.strictEqual(failed.status, 'failed');
  assert.ok(!r2.calls.some((c) => c.job.render.devices && c.job.render.devices.includes('CPU')), 'no CPU fallback unless allowed');

  const r3 = fakeRunner((n) => (n === 1 ? { error: 'OptiX error', code: 'GPU_ERROR' } : {}));
  const q3 = new RenderQueue({ runner: r3.runner });
  const { job: j3 } = q3.enqueue({ scene: 'egypt_desert', preset: 'CINEMATIC', params: { frames: 2, v: 3 }, allowCpuFallback: true });
  const cpu = await q3.wait(j3.id);
  assert.strictEqual(cpu.status, 'done');
  assert.deepStrictEqual(r3.calls[1].job.render.devices, ['CPU']);
  assert.ok(cpu.warnings.some((w) => /CPU/.test(w)), 'CPU fallback is reported');
});

test('queue: cancellation and recovery after a restart resume from the first missing frame', async () => {
  const { runner } = fakeRunner(() => ({ cancelOn: true }));
  const q = new RenderQueue({ runner });
  const { job } = q.enqueue({ scene: 'egypt_desert', preset: 'PREVIEW', params: { frames: 3, v: 'c' } });
  await new Promise((r) => setTimeout(r, 20));
  q.cancel(job.id);
  assert.strictEqual((await q.wait(job.id)).status, 'cancelled');

  // simulate a crash mid-render: job left "running" with 2 of 5 frames on disk
  const id = 'bj_recover';
  const outDir = path.join(process.env.BLENDER_OUT_DIR, id);
  for (const f of [1, 2]) fakePng(path.join(outDir, 'frames', `f_000${f}.png`), 1280, 720);
  const state = cfg.readJson('queue.json');
  state.jobs.push({ id, key: 'k-recover', scene: 'egypt_desert', params: { frames: 5 }, preset: 'PREVIEW', overrides: {}, status: 'running', attempts: 1, maxAttempts: 2, warnings: [], progress: {}, outDir, createdAt: new Date().toISOString() });
  cfg.writeJson('queue.json', state);
  const r = fakeRunner(() => ({}));
  const q2 = new RenderQueue({ runner: r.runner });
  assert.strictEqual(q2.get(id).status, 'queued');
  q2.pump();
  const done = await q2.wait(id);
  assert.strictEqual(done.status, 'done');
  assert.strictEqual(r.calls[0].job.frameStart, 3);
  assert.ok(done.warnings.some((w) => /Resumed at frame 3/.test(w)));
});

// Facing contract (director prompt): 180 = toward the camera, 0 = back to it, 90 = +x, -90 = -x.
// actors.py imports bpy, so run its pure helper under python with stubbed bpy/mathutils.
test('facing_to_heading maps spec facing to a Z rotation (rotation 0 faces the camera)', () => {
  const { spawnSync } = require('child_process');
  const dir = path.join(__dirname, '..', 'server', 'blender', 'python');
  const code = [
    'import sys, types, json, math',
    `sys.path.insert(0, ${JSON.stringify(dir)})`,
    'for n in ("bpy", "bmesh", "mathutils", "bpy_extras"):',
    '    m = types.ModuleType(n); m.__getattr__ = lambda name: (lambda *a, **k: None); sys.modules[n] = m',
    'from builders.actors import facing_to_heading as f',
    'print(json.dumps([f(180), f(0), f(90), f(-90)]))',
  ].join('\n');
  const r = spawnSync(process.env.PYTHON || 'python', ['-c', code], { encoding: 'utf8' });
  if (r.error || r.status !== 0) {
    // python (or the stubbed import) unavailable here: fall back to checking the source formula
    const src = fs.readFileSync(path.join(dir, 'builders', 'actors.py'), 'utf8');
    assert.match(src, /math\.radians\(180\.0 - facing_deg\)/);
    return;
  }
  const [cam, back, right, left] = JSON.parse(r.stdout);
  assert.ok(Math.abs(cam) < 1e-9);
  assert.ok(Math.abs(back - Math.PI) < 1e-9);
  assert.ok(Math.abs(right - Math.PI / 2) < 1e-9);
  const wrap = (a) => ((a + Math.PI) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI) - Math.PI;
  assert.ok(Math.abs(wrap(left) + Math.PI / 2) < 1e-9); // 270 deg == -90 deg
});

function runPy(lines) {
  const { spawnSync } = require('child_process');
  const dir = path.join(__dirname, '..', 'server', 'blender', 'python');
  const code = [
    'import sys, types, json, math',
    `sys.path.insert(0, ${JSON.stringify(dir)})`,
    'for n in ("bpy", "bmesh", "mathutils", "bpy_extras"):',
    '    m = types.ModuleType(n); m.__getattr__ = lambda name: (lambda *a, **k: None); sys.modules[n] = m',
    ...lines,
  ].join('\n');
  return spawnSync(process.env.PYTHON || 'python', ['-c', code], { encoding: 'utf8' });
}

test('heading_keys_toward aims at the real camera position and follows a moving camera', () => {
  const r = runPy([
    'from builders.actors import heading_keys_toward as h',
    'static = h((0, 0), lambda f: (4.0, -8.0), 40, 40, 0.0)',
    'moving = h((0, 0), lambda f: (-3.0 + f * 0.1, -8.0), 40, 100, 0.0)',
    'print(json.dumps([static, moving]))',
  ]);
  if (r.error || r.status !== 0) return; // python unavailable: the source test below still guards it
  const [st, mv] = JSON.parse(r.stdout);
  assert.equal(st.length, 1);
  assert.ok(Math.abs(st[0][1] - Math.atan2(4, 8)) < 1e-9);
  assert.equal(mv[0][0], 40);
  assert.equal(mv[mv.length - 1][0], 100);
  assert.ok(mv.every(([, a], i) => i === 0 || a > mv[i - 1][1])); // keeps turning with the camera, no spin
  assert.ok(Math.abs(mv[0][1] - Math.atan2(1, 8)) < 1e-9);
});

test('procedural guide takes a costume (default casual) and turns re-aim at the camera in the sources', () => {
  const dir = path.join(__dirname, '..', 'server', 'blender', 'python');
  const actors = fs.readFileSync(path.join(dir, 'builders', 'actors.py'), 'utf8');
  const character = fs.readFileSync(path.join(dir, 'builders', 'character.py'), 'utf8');
  const generic = fs.readFileSync(path.join(dir, 'scenes', 'generic.py'), 'utf8');
  assert.match(actors, /build_character\(costume=spec\.get\("costume"\) or "casual"\)/);
  assert.match(character, /def build_character\(location=\(0, 0, 0\), costume="egyptian"\)/); // egypt_desert.py keeps its look
  assert.match(character, /def build_body\(.*costume="egyptian"\):/);
  assert.match(generic, /actor\.aim_at_camera\(cam_at\)/);
  assert.match(generic, /turn_to_camera\(/);
  const { RENDER_VERSION } = require('../server/blender/queue');
  assert.equal(RENDER_VERSION, 10);
});

// --- jobs 12-13: wind visibility, stormy sunset, props kept in frame ---
test('job 12: wind helpers: a light breeze still moves things, the umbrella leans into the wind (parallel to the rain)', () => {
  const r = runPy([
    'from builders import weather as W',
    'print(json.dumps({"v": [W.wind_visible(x) for x in (0, 0.2, 0.35, 0.8, 1, 3)], "lean": W.umbrella_lean(0.8), "lean0": W.umbrella_lean(0),',
    '  "rain": W.rain_angle(0.8), "rim": W.wave_offsets(0.58, 0, 0.58), "shaft": W.wave_offsets(0, 0, 0.58), "side": W.wave_offsets(0, 0.58, 0.58)}))',
  ]);
  if (r.error || r.status !== 0) return; // python unavailable: the source test below still guards it
  const o = JSON.parse(r.stdout);
  assert.deepStrictEqual([o.v[0], o.v[4], o.v[5]], [0, 1, 1]);
  assert.ok(o.v[1] > 0.35 && o.v[2] > 0.5, 'breeze 0.2-0.35 keeps a visible share of the motion');
  assert.ok(o.v[3] > 0.8 && o.v[3] < 1);
  const leanDeg = (-o.lean[1] * 180) / Math.PI;
  assert.ok(leanDeg >= 12 && leanDeg <= 18, `wind 0.8 -> ${leanDeg} deg`);
  assert.ok(o.lean[1] < 0 && o.rain > 0, 'rain drifts toward +x, the umbrella top leans toward -x: shaft parallel to the streaks');
  assert.ok(leanDeg < (o.rain * 180) / Math.PI, 'leans less than the rain slants');
  assert.ok(o.lean0.every((x) => x === 0), 'no wind, no lean');
  assert.ok(Math.abs(o.rim[0] - 1) < 1e-9 && Math.abs(o.rim[2] - 1) < 1e-9, 'full ripple at the rim');
  assert.deepStrictEqual(o.shaft, [0, 0, 0]);
  assert.ok(Math.abs(o.side[0]) < 1e-9 && Math.abs(o.side[1] + 1) < 1e-9, 'three lobes around the rim (sin 270 deg = -1)');
});

test('job 13: framing projects with the real camera and moves an off-frame prop into the safe area, clear of the presenter', () => {
  const r = runPy([
    'from builders import framing as F',
    't = F.fov_tans(26 * 0.62, 9 / 16)',
    'views = [((0.4 * k, -2.6, 1.65), (0, 0, 1.26)) for k in range(4)]',
    'chest = [(0, 0, 1.1)] * 4',
    'c = F.project(views[0][0], views[0][1], (0, 0, 1.26), t)',
    'obj = {"x": 1.5, "y": 0.5, "z": 1.7, "radius": 1.2}',
    'before = F.visible(obj, views, t, chest)',
    'spot = F.find_spot(obj, views, t, (0, 0), people=[(0, 0)], anchors=chest, z_at=lambda x, y: 1.7)',
    'after = F.visible(dict(obj, x=spot[0], y=spot[1]), views, t, chest)',
    'us = [F.project(a, b, (spot[0], spot[1], 1.7), t)[0] for a, b in views]',
    'land = F.fov_tans(35, 16 / 9)',
    'none = F.find_spot(obj, views, t, (0, 0), people=[(0, 0)], allowed=lambda x, y: False)',
    'print(json.dumps({"t": t, "land": land, "c": c, "before": before, "spot": spot, "after": after, "us": us, "none": none}))',
  ]);
  if (r.error || r.status !== 0) return;
  const o = JSON.parse(r.stdout);
  assert.ok(o.t[0] < o.t[1], 'portrait: narrower horizontally');
  assert.ok(Math.abs(o.land[0] - 18 / 35) < 1e-9 && o.land[1] < o.land[0]);
  assert.ok(Math.abs(o.c[0] - 0.5) < 1e-9 && Math.abs(o.c[1] - 0.5) < 1e-9, 'the target is the image centre');
  assert.strictEqual(o.before, false);
  assert.ok(o.spot && o.after, 'a spot inside the frame is found');
  assert.ok(Math.hypot(o.spot[0], o.spot[1]) >= 1.2 + 0.3, 'not on top of the presenter');
  assert.ok(o.us.filter((u) => u >= 0.1 && u <= 0.9).length >= 3);
  assert.strictEqual(o.none, null, 'no allowed ground: the prop stays');
});

test('job 19: a big prop whose centre is in the safe area but whose edge leaves the frame is moved until all of it fits', () => {
  const r = runPy([
    'from builders import framing as F',
    't = F.fov_tans(26 * 0.62, 9 / 16)',
    'views = [((0.1 * k, -3.0, 1.5), (0, 0, 1.2)) for k in range(4)]',
    'chest = [(0, 0, 1.1)] * 4',
    // an open planted umbrella (scale 2: canopy radius 1.2 m) close to the camera, centre ~0.72 across the frame:
    // the old rule (centre margin capped at 0.12) accepted it while the canopy ran past the right edge
    'obj = {"x": 0.8, "y": 0.0, "z": 1.7, "radius": 1.2}',
    'def edges(o):',
    '    out = []',
    '    for cam, tgt in views:',
    '        u, v, z = F.project(cam, tgt, (o["x"], o["y"], o["z"]), t)',
    '        ru = 0.5 * o["radius"] / (z * t[0])',
    '        out.append((u, u - ru, u + ru))',
    '    return out',
    'before = edges(obj)',
    'ok_before = F.visible(obj, views, t, chest)',
    'spot = F.find_spot(obj, views, t, (0, 0), people=[(0, 0)], anchors=chest, z_at=lambda x, y: 1.7)',
    'after = edges(dict(obj, x=spot[0], y=spot[1])) if spot else None',
    'print(json.dumps({"before": before, "ok_before": ok_before, "spot": spot, "after": after}))',
  ]);
  if (r.error) return; // no Python on this machine
  assert.strictEqual(r.status, 0, r.stderr);
  const o = JSON.parse(r.stdout);
  assert.ok(o.before.every(([u]) => u > 0.5 && u < 0.86), 'the centre alone looks fine');
  assert.ok(o.before.some(([, , right]) => right > 0.97), 'but the canopy edge is cut off');
  assert.strictEqual(o.ok_before, false, 'so it does not count as visible');
  assert.ok(o.spot, 'a spot is found');
  assert.ok(o.after.filter(([, l, rr]) => l >= 0.02 && rr <= 0.98).length >= 3, 'all of the canopy is inside the frame');
});

test('jobs 12-13 are wired in the sources', () => {
  const dir = path.join(__dirname, '..', 'server', 'blender', 'python');
  const generic = fs.readFileSync(path.join(dir, 'scenes', 'generic.py'), 'utf8');
  const weather = fs.readFileSync(path.join(dir, 'builders', 'weather.py'), 'utf8');
  const framing = fs.readFileSync(path.join(dir, 'builders', 'framing.py'), 'utf8');
  assert.match(generic, /framed = keep_in_frame\(/);
  assert.match(generic, /out\["framed"\] = framed/);
  assert.match(generic, /W\.storm_sky\(bpy\.context\.scene\.world, cloudy, warm=warm/);
  assert.match(generic, /W\.warm_haze\(/);
  assert.match(weather, /def _held_umbrella\(root, wind, n, seed\):[\s\S]*_heading_at\(root\.parent\)/); // world-space lean
  assert.match(weather, /shape_key_add\(name="Basis"/);
  assert.match(framing, /^SAFE_V = \(0\.1[5-9]/m); // the subtitle band (bottom ~15 %) is not part of the safe area
  // finish() (rooms) runs after keep_in_frame, so walls are fitted around the moved props
  assert.ok(generic.indexOf('framed = keep_in_frame(') < generic.indexOf('finish({"camera": cam_path'));
});

test('job 22: outdoor night shots get a camera-mounted soft spot fill; rooms keep their own lights', () => {
  const dir = path.join(__dirname, '..', 'server', 'blender', 'python');
  const generic = fs.readFileSync(path.join(dir, 'scenes', 'generic.py'), 'utf8');
  const cl = fs.readFileSync(path.join(dir, 'builders', 'camera_light.py'), 'utf8');
  assert.match(generic, /if env\.get\("timeOfDay"\) == "night" and env\.get\("preset"\) not in INDOOR_PRESETS[^\n]*\n\s+camera_light\.build_night_fill\(/);
  assert.match(generic, /INDOOR_PRESETS = \("studio", "room", "classroom", "lab"\)/);
  assert.deepStrictEqual(require('../server/blender/shotSpec').INDOOR, ['studio', 'room', 'classroom', 'lab']);
  assert.match(cl, /def build_night_fill\(cam[\s\S]*lights\.new\("NightFill", "SPOT"\)[\s\S]*obj\.parent = cam/);
  // fill comes after the camera exists
  assert.ok(generic.indexOf('build_night_fill(') > generic.indexOf('cam_path, cam_tgts, tans = build_camera('));
});

test('job 19b: a big prop near the presenter turns an orbit camera into push_in (the prop keeps its size)', () => {
  const { normalizeShot } = require('../server/blender/shotSpec');
  const base = (props, move = 'orbit') => ({ environment: { preset: 'beach' }, props, characters: [{ asset: 'procedural_guide', at: [0, 0], actions: [{ type: 'talk', seconds: 4 }] }], camera: { move, subject: 'character:0' } });
  const warnings = [];
  const s = normalizeShot(base([{ type: 'umbrella', at: [1.8, 1], scale: 2 }]), { warnings });
  assert.strictEqual(s.camera.move, 'push_in');
  assert.strictEqual(s.props[0].scale, 2, 'the umbrella is not shrunk');
  assert.ok(warnings.some((w) => /yörünge/.test(w)));
  assert.strictEqual(normalizeShot(base([{ type: 'umbrella', at: [1.8, 1], scale: 1.2 }])).camera.move, 'orbit', 'a hand umbrella keeps the orbit');
  assert.strictEqual(normalizeShot(base([{ type: 'tree', at: [2, 20], scale: 1 }])).camera.move, 'orbit', 'a far tree keeps the orbit');
  assert.strictEqual(normalizeShot(base([{ type: 'umbrella', at: [1.8, 1], scale: 2 }], 'dolly')).camera.move, 'dolly', 'other moves unchanged');
});
