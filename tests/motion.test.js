// Character rig and environment motion: rig validation, smooth loops, silent mouths, parallax speeds.
const test = require('node:test');
const assert = require('node:assert');
const R = require('../remotion/engine/rig');
const M = require('../remotion/engine/motion');
const { silentTimeline } = require('../remotion/timeline');

// Largest change per step over [0, sec], sampled finely: a continuous curve has a small bound (no jump)
function maxStep(f, sec, h = 1 / 2000) {
  let worst = 0;
  let prev = f(0);
  for (let t = h; t <= sec; t += h) {
    const v = f(t);
    worst = Math.max(worst, Math.abs(v - prev));
    prev = v;
  }
  return worst;
}

test('Rig tanımı eksik parça kimliği içeriyorsa hata verir', () => {
  for (const type of [...Object.keys(R.HUMANS), 'robot']) assert.doesNotThrow(() => R.validateRig(R.rigFor(type)), type);
  for (const part of R.PARTS) {
    const rig = R.rigFor('ogretmen');
    const broken = { ...rig, pivot: { ...rig.pivot } };
    delete broken.pivot[part];
    assert.throws(() => R.validateRig(broken), new RegExp(`"${part}" parça kimliği eksik`), part);
    const noLimit = { ...rig, limits: { ...rig.limits } };
    delete noLimit.limits[part];
    assert.throws(() => R.validateRig(noLimit), new RegExp(`"${part}" parça kimliği eksik`), part);
  }
  const rig = R.rigFor('anne');
  assert.throws(() => R.validateRig({ ...rig, pivot: { ...rig.pivot, tail: [1, 2] } }), /bilinmeyen parça kimliği "tail"/);
  assert.throws(() => R.validateRig({ ...rig, limits: { ...rig.limits, head: [10, -10] } }), /"head" sınırı/);
  assert.throws(() => R.validateRig({ ...rig, pivot: { ...rig.pivot, head: [1] } }), /"head" pivotu/);
  // pivots come from the drawing geometry: shoulders at the top of the torso, wrist one arm length below
  const g = R.geometry('adult');
  assert.deepStrictEqual(rig.pivot.arm_right, [100 + g.torso[2] / 2 + 4, g.shoulder]);
  assert.deepStrictEqual(rig.pivot.hand_right, [100 + g.torso[2] / 2 + 4, g.shoulder + g.armLen]);
  assert.strictEqual(R.clampTo(rig, 'arm_right', -400), rig.limits.arm_right[0]);
});

test('Nefes: gövde ölçeği 1 ± 0,01, 4 sn döngü; sürekli, sıçrama yok', () => {
  const vals = Array.from({ length: 4001 }, (_, i) => M.breathScale(i / 1000));
  assert.ok(Math.abs(Math.max(...vals) - 1.01) < 1e-6 && Math.abs(Math.min(...vals) - 0.99) < 1e-6);
  assert.ok(Math.abs(M.breathScale(1.234) - M.breathScale(1.234 + 4)) < 1e-12, '4 sn periyot');
  // continuous: per-step change bounded by the largest slope (2π·0.01/4 per s)
  assert.ok(maxStep((t) => M.breathScale(t), 20) <= ((M.TAU * 0.01) / 4) / 2000 + 1e-12);
});

test('Göz kırpma: 3–6 sn rastgele aralık, kırpma eğrisi sürekli (sıçrama yok)', () => {
  const s = M.blinkSchedule(7, 120);
  const gaps = s.slice(1).map((t, i) => t - s[i]);
  assert.ok(gaps.length > 15);
  assert.ok(gaps.every((g) => g >= 3 - 1e-9 && g <= 6 + 1e-9), gaps.join(','));
  assert.ok(new Set(gaps.map((g) => g.toFixed(2))).size > 5, 'aralıklar sabit değil');
  assert.deepStrictEqual(M.blinkSchedule(7, 120), s, 'aynı karakter: aynı program (her kare aynı sonucu verir)');
  assert.notDeepStrictEqual(M.blinkSchedule(8, 120), s);
  // fully closes (0.1) and opens again
  const mid = s[0] + M.BLINK.dur / 2;
  assert.ok(Math.abs(M.blinkAt(mid, s) - M.BLINK.closed) < 1e-9);
  assert.strictEqual(M.blinkAt(s[0] - 0.01, s), 1);
  assert.strictEqual(M.blinkAt(s[0] + M.BLINK.dur + 0.001, s), 1);
  // continuity: raised cosine, slope at most π·0.9/0.18 per s → per 0.5 ms step < 0.008
  const bound = ((Math.PI * (1 - M.BLINK.closed)) / M.BLINK.dur) / 2000;
  assert.ok(maxStep((t) => M.blinkAt(t, s), 60) <= bound + 1e-9, 'kırpma eğrisi sürekli');
});

test('Baş/gövde sallanması ve eklem yayları sürekli; yay ani başlamaz, ani durmaz', () => {
  assert.ok(maxStep((t) => M.sway(t, 0.7).head, 30) < 0.01);
  assert.ok(maxStep((t) => M.sway(t, 0.7).torso, 30) < 0.01);
  // spring: zero speed at the start, settles to 1, never overshoots
  const h = 1e-4;
  assert.ok(M.springStep(h) / h < 0.01, 'başlangıç hızı ~0');
  assert.ok(Math.abs(M.springStep(3) - 1) < 1e-6);
  for (let t = 0; t < 3; t += 0.01) assert.ok(M.springStep(t) <= 1 + 1e-12);
  // a gate that opens at frame 30 and closes at 90: continuous, back to 0 smoothly
  const gate = (f) => M.springGate(f, 30, [[30, 1], [90, 0]]);
  assert.strictEqual(gate(29), 0);
  assert.ok(maxStep((t) => gate(t * 30), 6, 1 / 300) < 0.02);
  assert.ok(gate(200) < 1e-3);
});

test('Sessiz sahnede ağız hareketi yok; ağız yalnızca anlatım varken sesin genliğiyle açılır', () => {
  const env = { fps: 100, values: Array.from({ length: 1000 }, (_, i) => (i > 200 && i < 600 ? 0.5 + 0.4 * Math.sin(i / 3) : 0.01)) };
  const at = (frame, extra = {}) => M.mouthOpen({ env, videoFrame: frame, fps: 30, leadFrames: 0, rate: 1, speaking: true, ...extra });
  // no narration at all, or not this character's speech: closed for every frame
  for (let f = 0; f < 300; f++) {
    assert.strictEqual(M.mouthOpen({ env: null, videoFrame: f, fps: 30, speaking: true }), 0);
    assert.strictEqual(at(f, { speaking: false }), 0);
  }
  // silent stretch of the narration (before 2 s): closed; loud stretch: open, following the loudness
  for (let f = 0; f < 55; f++) assert.strictEqual(at(f), 0, `kare ${f}`);
  const opens = Array.from({ length: 100 }, (_, k) => at(70 + k));
  assert.ok(opens.some((v) => v > 0.5) && new Set(opens.map((v) => v.toFixed(2))).size > 10, 'genliğe göre açılır');
  // after the narration: closed
  assert.strictEqual(at(400), 0);
  // the narration's lead and rate are respected
  assert.strictEqual(M.envelopeAt(env, 30, 30, 30, 1), env.values[0]);
});

test('Parallax katmanları doğru hızda: kare başına konum farkı 0,2x / 0,5x / 1x', () => {
  const scenes = [5, 7, 4].map((s) => ({ seconds: s, text: 'Kısa ama tam bir cümle.' }));
  const timing = silentTimeline(scenes, 30);
  const table = M.cycleTable(timing);
  assert.deepStrictEqual(['bg', 'mid', 'fg'].map((b) => M.bandOf({ d: { bg: 15, mid: 3.7, fg: 1.3 }[b] })), ['bg', 'mid', 'fg']);
  assert.strictEqual(M.bandOf({ d: 1.5, sky: true }), 'bg');
  let checked = 0;
  for (let f = 1; f < timing.scenes.at(-1).endFrame; f++) {
    const d = (b) => M.driftAt(f, table, b) - M.driftAt(f - 1, table, b);
    const fg = d('fg');
    if (Math.abs(fg) < 1e-6) continue;
    assert.ok(Math.abs(d('bg') / fg - 0.2) < 1e-9 && Math.abs(d('mid') / fg - 0.5) < 1e-9, `kare ${f}`);
    checked++;
  }
  assert.ok(checked > 300);
});

test('Ortam döngüleri sahne süresine göre: her sahnede tam döngü, sahne değişiminde sıfırlanma/sıçrama yok', () => {
  const scenes = [5, 7, 4].map((s) => ({ seconds: s, text: 'Kısa ama tam bir cümle.' }));
  const timing = silentTimeline(scenes, 30);
  const table = M.cycleTable(timing, 6);
  for (const r of table.rows) assert.ok(Math.abs(((r.end - r.start) / r.frames) % 1) < 1e-9, 'tam döngü sayısı');
  for (const s of timing.scenes.slice(1)) {
    const b = s.startFrame;
    assert.ok(Math.abs(M.driftAt(b, table, 'fg') - M.driftAt(b - 1, table, 'fg')) < 2, `sınır ${b}: sıçrama yok`);
    assert.ok(Math.abs(M.flickerAt(b, table, 'sıcak') - M.flickerAt(b - 1, table, 'sıcak')) < 0.05);
  }
  assert.strictEqual(M.cycleTable(timing, 6), table, 'tablo bir kez hesaplanır (önbellek)');
  // flicker only for warm / dim places, slow and gentle
  assert.strictEqual(M.flickerAt(40, table, 'soğuk'), 1);
  const fl = Array.from({ length: 300 }, (_, f) => M.flickerAt(f, table, 'loş'));
  assert.ok(Math.max(...fl) < 1.13 && Math.min(...fl) > 0.87 && Math.max(...fl) > 1.03);
});

test('Parçacık sayısı sahne başına en fazla 60', () => {
  assert.deepStrictEqual(M.capParticles([20, 12]), [20, 12]);
  const capped = M.capParticles([40, 30, 20]);
  assert.ok(capped.reduce((a, b) => a + b, 0) <= 60);
  assert.ok(capped[0] > capped[2], 'oranlar korunur');
});

test('Karakter SVG\'si parçaları <g id> ile ayırır; pivotlar çizim sırasında rig tanımıyla aynı belirlenir', async () => {
  const esbuild = require('esbuild');
  const path = require('path');
  const fs = require('fs');
  const os = require('os');
  const out = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'rig-')), 'chars.cjs');
  // Remotion hooks outside a composition: a fixed frame is enough to draw one pose
  const stub = { name: 'remotion-stub', setup(b) { b.onResolve({ filter: /^remotion$/ }, () => ({ path: 'remotion', namespace: 'stub' })); b.onLoad({ filter: /.*/, namespace: 'stub' }, () => ({ contents: 'module.exports = { useCurrentFrame: () => 12, useVideoConfig: () => ({ fps: 30, width: 1080, height: 1920, durationInFrames: 300 }) };', loader: 'js' })); } };
  const entry = path.join(__dirname, '..', 'remotion', 'components', 'Characters.jsx');
  await esbuild.build({ stdin: { contents: `import React from 'react'; import { renderToStaticMarkup } from 'react-dom/server'; import { Character } from ${JSON.stringify(entry)}; import { buildTheme } from ${JSON.stringify(path.join(__dirname, '..', 'remotion', 'theme.js'))};
    export const draw = (type, anim) => renderToStaticMarkup(React.createElement(Character, { type, height: 400, palette: buildTheme({ mood: 'sakin', palette: ['#4a90c2', '#f2c14e', '#7bb661'] }, 'sade', 'Herkes'), anim }));`, resolveDir: __dirname, loader: 'jsx' },
  bundle: true, platform: 'node', format: 'cjs', outfile: out, plugins: [stub], loader: { '.js': 'jsx', '.jsx': 'jsx' }, logLevel: 'error' });
  const { draw } = require(out);
  const anim = { blink: 1, head: 4, torso: 1, breath: 1.01, left: 30, right: -100, wristL: 10, wristR: -10, pointer: true };
  for (const type of [...Object.keys(R.HUMANS), 'robot']) {
    const rig = R.rigFor(type);
    for (const svg of [draw(type), draw(type, anim)]) {
      for (const part of R.PARTS) {
        const m = new RegExp(`<g id="${part}" data-pivot="([-\\d.]+) ([-\\d.]+)"`).exec(svg);
        assert.ok(m, `${type}: <g id="${part}"> var`);
        assert.ok(Math.abs(+m[1] - rig.pivot[part][0]) < 0.11 && Math.abs(+m[2] - rig.pivot[part][1]) < 0.11, `${type} ${part}: pivot ${m[1]},${m[2]} ≠ ${rig.pivot[part]}`);
      }
    }
  }
  // the rig pose moves the parts: head turns at the neck, the right arm at the shoulder, the torso breathes
  const svg = draw('ogretmen', anim);
  const rig = R.rigFor('ogretmen');
  assert.match(svg, new RegExp(`<g id="head" [^>]*transform="[^"]*rotate\\(4 ${rig.pivot.head[0]} ${rig.pivot.head[1].toFixed(2).replace(/\.?0+$/, '')}`));
  assert.match(svg, new RegExp(`<g id="arm_right" [^>]*transform="rotate\\(-100 ${rig.pivot.arm_right[0]} ${rig.pivot.arm_right[1]}\\)"`));
  assert.match(svg, /<g id="torso" [^>]*transform="translate\(100 288\) scale\(1\.0100\)/);
  // without a pose (classic renderer) the groups carry no extra transform
  assert.doesNotMatch(draw('ogretmen'), /<g id="torso"[^>]*transform/);
  fs.rmSync(path.dirname(out), { recursive: true, force: true });
});

test('Ses genliği (RMS) zarfı: sessizlik 0, konuşma açık; 50 değer/sn', () => {
  const { rmsFromPcm } = require('../server/audio/media');
  const rate = 8000;
  const buf = Buffer.alloc(rate * 2 * 2); // 2 s mono 16-bit: 1 s silence, then 1 s of a 220 Hz tone
  for (let i = rate; i < rate * 2; i++) buf.writeInt16LE(Math.round(12000 * Math.sin((2 * Math.PI * 220 * i) / rate)), i * 2);
  const v = rmsFromPcm(buf, rate, 50);
  assert.strictEqual(v.length, 100);
  assert.ok(v.slice(0, 50).every((x) => x === 0), 'sessiz bölüm 0');
  assert.ok(v.slice(60).every((x) => x > 0.9), 'konuşma bölümü açık');
  const env = { fps: 50, values: v };
  assert.strictEqual(M.mouthOpen({ env, videoFrame: 15, fps: 30, speaking: true }), 0);
  assert.ok(M.mouthOpen({ env, videoFrame: 45, fps: 30, speaking: true }) > 0.9);
});
