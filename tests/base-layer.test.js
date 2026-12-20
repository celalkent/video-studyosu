// Madde 2: zemin rengi (sabit alt katman), katman sırası ve medikal-neon-piksel (V3) karesinin parlaklığı.
// Parlaklık testi gerçek Remotion render'ı yapar (çevrimdışı; gerçek V3 videosunun senaryosu ve onaylı mekânları).
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const REF = require('../src/referenceProfiles');
const styles = require('../src/styleStudio');
const { normalizeDesign } = require('../remotion/theme');

const src = (f) => fs.readFileSync(path.join(__dirname, '..', 'remotion', f), 'utf8');

test('profilin palette_base rengi tasarıma zemin rengi olarak gelir', () => {
  for (const p of REF.referenceProfiles()) {
    assert.match(p.palette_base, /^#[0-9a-f]{6}$/i, p.id);
    const d = normalizeDesign(styles.designFromProfile(p), 'Herkes');
    assert.strictEqual(d.baseColor, p.palette_base.toLowerCase(), p.id);
    assert.strictEqual(d.targetLum, p.measured.lum_mean, p.id);
  }
  // profilsiz/eski tasarım: zemin = tema arka planı, ton katmanı kapalı
  const old = normalizeDesign({ style: 'sade' }, 'Herkes');
  assert.strictEqual(old.baseColor, null);
  assert.strictEqual(old.exposure, 0);
  assert.strictEqual(normalizeDesign({ baseColor: 'kırmızı' }, 'Herkes').baseColor, null);
});

test('katman sırası: zemin → mekân → ton → vinyet → grain → altyazı', () => {
  const edu = src('EduVideo.jsx');
  const order = ['<BaseLayer', '<Stage25D', '<ToneLayer', '<Atmosphere', '<VideoSubtitle'].map((t) => edu.indexOf(t));
  assert.ok(order.every((i) => i > 0), 'katmanların hepsi EduVideo içinde');
  assert.deepStrictEqual([...order].sort((a, b) => a - b), order, 'EduVideo katman sırası');
  const atm = src('components/Atmosphere.jsx');
  const body = atm.slice(atm.indexOf('export const Atmosphere'));
  assert.ok(body.indexOf('<Vignette') < body.indexOf('<Grain '), 'vinyet grain\'in altında');
  // zemin katmanı mekân SVG'sini boyamaz: yalnızca kendi AbsoluteFill'i
  assert.match(atm, /BaseLayer = \(\{ color \}\) => <AbsoluteFill data-layer="base" style=\{\{ backgroundColor: color \}\} \/>/);
});

test('medikal-neon-piksel render: kare hedefe doğru kararır ama ton katmanı sınırı aşmaz (boğulmaz)', { timeout: 600000 }, async () => {
  const { calibrateExposure, renderSceneStill, MAX_EXPOSURE } = require('../src/render');
  const { frameStats } = require('../src/frameStats');
  const fx = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', 'v3-render.json'), 'utf8'));
  const prof = REF.findReference('ref-v3-medikal-neon-piksel');
  const target = prof.measured.lum_mean;
  const design = { ...styles.designFromProfile(prof), format: 'dikey', narration: false, sfx: false };
  const script = { ...fx.script, design, audience: 'Herkes', timing: fx.timing, locations: fx.locations };
  const cal = await calibrateExposure(script, { log: {} });
  assert.ok(cal.design.exposure > 0, 'açık mekânda ton katmanı devreye girer');
  // bağımsız ölçüm: kalibrasyonda kullanılmayan karelerde, tam tasarımla
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'v3-lum-'));
  const frames = [0.3, 0.7].map((f) => Math.round(fx.timing.totalFrames * f));
  const lums = [];
  for (const f of frames) {
    const file = path.join(dir, `f${f}.jpg`);
    await renderSceneStill({ ...script, design: cal.design }, f, file, { scale: 0.5 });
    lums.push(frameStats(file).lum);
  }
  const mean = lums.reduce((a, b) => a + b, 0) / lums.length;
  console.log(`[V3 parlaklık] ton katmanı yok: ${cal.steps[0].lum.toFixed(3)} | kalibre (ölçüm kareleri): ${cal.measured.toFixed(3)} | bağımsız kareler: ${lums.map((x) => x.toFixed(3)).join(', ')} → ortalama ${mean.toFixed(3)} | hedef ${target} | ton ${cal.design.exposure}`);
  assert.ok(cal.design.exposure <= MAX_EXPOSURE, `ton katmanı ${cal.design.exposure} ≤ ${MAX_EXPOSURE}`);
  // hedef koyu olsa da kare boğulmaz: ölçülen parlaklık hedefin altına inmez ve ton katmanı olmadan ölçülenden düşüktür
  assert.ok(cal.measured >= target - 0.05, `kalibrasyon kareleri ${cal.measured.toFixed(3)} hedefin (${target}) çok altında`);
  assert.ok(cal.measured < cal.steps[0].lum, 'ton katmanı kareyi biraz karartır');
  assert.ok(mean >= target - 0.05, `bağımsız kareler ${mean.toFixed(3)} hedefin (${target}) çok altında`);
  fs.rmSync(dir, { recursive: true, force: true });
});
