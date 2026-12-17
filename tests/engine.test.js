// 2.5D engine: pure logic (projection, camera, presets, lighting). Rendering is covered by scripts/render-engine-samples.js.
const test = require('node:test');
const assert = require('node:assert');
const P = require('../remotion/engine/projection');
const C = require('../remotion/engine/camera');
const Q = require('../remotion/engine/quality');
const { buildRig } = require('../remotion/engine/lighting');
const theme = require('../remotion/theme');
const { silentTimeline } = require('../remotion/timeline');

const layout = { width: 1080, height: 1920, floor: 1420, castH: 700, castSpread: 0.62, u: 1, vertical: true };
const g = P.stageGeometry(layout);
const scenes = [
  { seconds: 4, text: 'Gökyüzü neden mavi?', motion: 'zoom-in', pose: 'talk' },
  { seconds: 4, text: 'Işık havada saçılır.', motion: 'pan-left', pose: 'gesture' },
  { seconds: 4, text: 'Bu yüzden mavi görünür.', motion: 'zoom-out', pose: 'talk' },
];
const timing = silentTimeline(scenes, 30);

test('Projeksiyon: kamera dururken her katman kendi çizildiği gibi görünür', () => {
  const rest = { x: 0, y: 0, z: 0 };
  for (const d of [1.3, 2.4, 6, 40]) assert.deepStrictEqual(P.layerTransform(d, rest), { s: 1, tx: -0, ty: -0 });
  assert.strictEqual(P.groundY(P.ZC, g), layout.floor);
});

test('Projeksiyon: zemin noktası ile aynı derinlikteki katman aynı yere düşer (kamera hareket halindeyken)', () => {
  const cam = { x: 37, y: -22, z: 0.18 };
  for (const d of [1.5, 2.4, 5.4, 12]) {
    const X = 300;
    const [gx, gy] = P.groundPoint(X, d, cam, g);
    const { s, tx, ty } = P.layerTransform(d, cam);
    const x0 = P.worldX(X, d, g);
    const y0 = P.groundY(d, g);
    assert.ok(Math.abs(g.cx + (x0 - g.cx) * s + tx - gx) < 1e-6);
    assert.ok(Math.abs(g.hy + (y0 - g.hy) * s + ty - gy) < 1e-6);
  }
});

test('Paralaks: yakın katman uzak katmandan daha çok kayar ve büyür', () => {
  const cam = { x: 50, y: 0, z: 0.2 };
  const near = P.layerTransform(1.3, cam);
  const far = P.layerTransform(20, cam);
  assert.ok(Math.abs(near.tx) > Math.abs(far.tx) * 5);
  assert.ok(near.s > far.s);
});

test('Kamera: her kare tekrarlanabilir (aynı kare → aynı poz) ve sahne geçişinde sıçrama yok', () => {
  const plan = C.planShots(scenes, timing, { cast: ['ogretmen', 'cocuk'], layout, preset: Q.PRESETS.premium });
  for (const f of [0, 50, 119, 120, 121, 300]) assert.deepStrictEqual(C.cameraAt(f, plan, 30), C.cameraAt(f, plan, 30));
  let maxStep = 0;
  for (let f = 1; f < timing.totalFrames; f++) {
    const a = C.cameraAt(f - 1, plan, 30);
    const b = C.cameraAt(f, plan, 30);
    maxStep = Math.max(maxStep, Math.abs(a.x - b.x), Math.abs(a.y - b.y), Math.abs(a.z - b.z) * 400);
  }
  assert.ok(maxStep < 12, `en büyük kare-kare kamera adımı ${maxStep.toFixed(2)} px`);
});

test('Kamera: sahnenin hareketi (motion) ve içeriği çekimi belirler', () => {
  assert.strictEqual(C.chooseShot(scenes[0], 0, 3).type, 'reveal');
  assert.strictEqual(C.chooseShot({ text: 'Neden?', motion: 'zoom-in' }, 1, 3).type, 'focus');
  assert.strictEqual(C.chooseShot({ text: 'Böyle olur.', motion: 'zoom-in' }, 1, 3).type, 'push');
  assert.strictEqual(C.chooseShot({ text: 'x', motion: 'zoom-out' }, 1, 3).type, 'pull');
  assert.deepStrictEqual(C.chooseShot({ text: 'x', motion: 'pan-right' }, 1, 3), { type: 'truck', dir: -1 });
  assert.strictEqual(C.chooseShot({ text: 'x', motion: 'static' }, 1, 3).type, 'drift');
  for (const t of C.SHOT_TYPES) {
    const pose = C.shotPose({ type: t, len: 90, amp: 1.2, roll: 1, dir: 1, target: 200 }, 45, 30);
    assert.ok(pose.z >= 0 && pose.z <= 0.34, `${t} z=${pose.z}`);
    assert.ok(Math.abs(pose.roll) <= 1.2, `${t} roll=${pose.roll}`);
  }
});

test('Derinlik sahnelemesi: konuşan öne çıkar, çapraz geçişte konumlar süreklidir', () => {
  const at = (f) => C.stagingAt(f, timing, 2, 30);
  const s0 = at(60);
  assert.ok(s0[0] < s0[1], 'sahne 0: konuşan (0) önde');
  const s1 = at(timing.scenes[1].startFrame + 40);
  assert.ok(s1[1] < s1[0], 'sahne 1: konuşan (1) önde');
  const b = timing.scenes[1].startFrame;
  assert.ok(Math.abs(at(b)[0] - at(b - 1)[0]) < 0.05);
  assert.deepStrictEqual(C.stagingAt(10, timing, 1, 30), [P.ZC]);
});

test('Kalite ön ayarları: aynı sahne verisi, stil ve açık değer ile seçim; eski videolar "auto" alır', () => {
  assert.strictEqual(Q.resolveQuality({ style: 'sade' }), 'standard');
  assert.strictEqual(Q.resolveQuality({ style: 'sinematik' }), 'cinematic');
  assert.strictEqual(Q.resolveQuality({ style: 'sade', quality: 'premium' }), 'premium');
  assert.strictEqual(Q.presetFor({ quality: 'classic' }), null);
  assert.strictEqual(theme.normalizeDesign({}).quality, 'auto');
  assert.strictEqual(theme.normalizeDesign({ quality: 'premium' }, 'Çocuk').quality, 'premium');
  assert.strictEqual(theme.normalizeDesign({ quality: 'ultra' }).quality, 'auto');
  const { standard: s, cinematic: c, premium: p } = Q.PRESETS;
  assert.ok(s.separation < c.separation && c.separation <= p.separation);
  assert.ok(s.level < c.level && c.level < p.level);
});

test('Işık: tek yön, gölgeler saf siyah değil, Sinematik karanlığa boğulmaz', () => {
  const plan = { mood: 'sakin', palette: ['#4a90c2', '#f2c14e', '#7bb661', '#2f5d3a'] };
  for (const style of ['sade', 'sinematik']) {
    const design = theme.resolveDesign({ style }, 'Herkes', plan);
    for (const motif of ['doga', 'sinif', 'antik', 'uzay', 'deniz']) {
      const rig = buildRig(motif, design, design.theme.palette, Q.PRESETS.premium);
      assert.ok(Math.abs(Math.hypot(rig.lx, rig.ly) - 1) < 1e-9 && rig.ly < 0, 'ışık yukarıdan, birim vektör');
      assert.notStrictEqual(rig.shadow.toLowerCase(), '#000000');
      if (motif !== 'uzay') assert.ok(theme.luminance(rig.grade('#7bb661')) > 0.12, `${style}/${motif} çimen çok koyu`);
      assert.strictEqual(rig.grade('#7bb661'), rig.grade('#7bb661'));
    }
  }
});
