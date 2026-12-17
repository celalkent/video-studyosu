// Renders the sample scenes of the 2.5D engine (nature, classroom, ancient) as stills and, optionally, as MP4.
// Used to compare visual quality presets and to check that export works at full resolution.
//   node scripts/render-engine-samples.js --out out/engine-samples/new --quality premium [--style sinematik]
//        [--format dikey] [--frames 20,75,140] [--mp4] [--scale 0.5] [--only doga]
// --quality: classic | standard | cinematic | premium (omitted = the design's own default, "auto")
const path = require('path');
const fs = require('fs');
const { renderSceneStill, renderVideo } = require('../src/render');
const { silentTimeline } = require('../remotion/timeline');

const arg = (name, def) => {
  const i = process.argv.indexOf(`--${name}`);
  if (i < 0) return def;
  const v = process.argv[i + 1];
  return v === undefined || v.startsWith('--') ? true : v;
};

const SAMPLES = {
  doga: {
    title: 'Fotosentez',
    audience: 'Herkes',
    plan: { mood: 'sakin ve merak uyandıran', palette: ['#4a90c2', '#f2c14e', '#7bb661', '#2f5d3a'], characters: ['ağaç', 'çocuk', 'kuş'], background: 'doğa' },
    scenes: [
      { seconds: 4, text: 'Bir yaprak güneş ışığını nasıl besine çevirir?', motion: 'zoom-in', pose: 'talk' },
      { seconds: 4, text: 'Yapraklar ışığı, suyu ve havadaki karbondioksiti kullanır.', motion: 'pan-left', pose: 'gesture' },
      { seconds: 4, text: 'Sonuçta şeker ve soluduğumuz oksijen ortaya çıkar.', motion: 'zoom-out', pose: 'talk' },
    ],
  },
  sinif: {
    title: 'Kesirler',
    audience: 'Herkes',
    plan: { mood: 'sıcak ve samimi', palette: ['#e9a15a', '#3d6fa8', '#f6ead2', '#4a3b2f'], characters: ['öğretmen', 'öğrenci'], background: 'sınıf' },
    scenes: [
      { seconds: 4, text: 'Bir pizzayı dört eşit parçaya bölersek ne olur?', motion: 'zoom-in', pose: 'gesture' },
      { seconds: 4, text: 'Her parça bütünün dörtte biri, yani bir bölü dört olur.', motion: 'pan-right', pose: 'talk' },
      { seconds: 4, text: 'İki parçayı alırsan pizzanın yarısını yemiş olursun!', motion: 'static', pose: 'gesture' },
    ],
  },
  antik: {
    title: 'Antik Roma',
    audience: 'Herkes',
    plan: { mood: 'gizemli ve merak uyandıran', palette: ['#c98f4a', '#7a4e2d', '#f1e3c6', '#3a2a1e'], characters: ['tarihçi', 'dede'], background: 'antik tapınak' },
    scenes: [
      { seconds: 4, text: 'İki bin yıl önce Roma, dünyanın en büyük şehriydi.', motion: 'zoom-out', pose: 'gesture' },
      { seconds: 4, text: 'Tapınaklar dev mermer sütunlar üzerine kurulurdu.', motion: 'pan-left', pose: 'talk' },
      { seconds: 4, text: 'Bu sütunların bazıları bugün hâlâ ayakta duruyor.', motion: 'zoom-in', pose: 'gesture' },
    ],
  },
};

(async () => {
  const out = path.resolve(arg('out', 'out/engine-samples'));
  const quality = arg('quality', null);
  const style = arg('style', 'sinematik');
  const format = arg('format', 'dikey');
  const scale = Number(arg('scale', format === 'yatay' ? 0.5 : 0.5));
  const frames = String(arg('frames', '20,75,140,250')).split(',').map(Number);
  const only = arg('only', null);
  fs.mkdirSync(out, { recursive: true });
  for (const [key, sample] of Object.entries(SAMPLES)) {
    if (only && only !== key) continue;
    const design = { style, format, characters: true, ...(quality && quality !== true ? { quality } : {}) };
    const script = { ...sample, design, timing: silentTimeline(sample.scenes) };
    for (const f of frames) {
      const file = path.join(out, `${key}-${format}-f${f}.jpg`);
      const t0 = Date.now();
      await renderSceneStill(script, f, file, { scale });
      console.log(`✓ ${path.relative(process.cwd(), file)} (${Date.now() - t0} ms)`);
    }
    if (arg('mp4', false)) {
      const file = path.join(out, `${key}-${format}.mp4`);
      const t0 = Date.now();
      const r = await renderVideo(script, file, {});
      const secs = (Date.now() - t0) / 1000;
      console.log(`✓ ${path.relative(process.cwd(), file)}: ${r.durationInFrames} frames in ${secs.toFixed(1)} s (${(r.durationInFrames / secs).toFixed(1)} fps)`);
    }
  }
})().catch((e) => { console.error(e); process.exit(1); });
