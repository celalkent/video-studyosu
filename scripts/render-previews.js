// Renders the style/format preview images of the studio panel (web/public/previews/<style>-<format>.jpg)
// with the real video engine, so the cards show what the engine draws. Run again after visual changes:
//   npm run previews
const path = require('path');
const fs = require('fs');
const { renderSceneStill } = require('../src/render');
const { silentTimeline } = require('../remotion/timeline');

const OUT = path.join(__dirname, '..', 'web', 'public', 'previews');
const sample = {
  title: 'Önizleme',
  audience: 'Herkes',
  plan: { mood: 'merak uyandıran', palette: ['#5b8fd6', '#ffd166', '#f4f1ff', '#2c3e70'], characters: ['öğretmen', 'çocuk'], background: 'gokyuzu' },
  scenes: [{ seconds: 6, text: 'Gökyüzü neden mavi görünür?', motion: 'static', pose: 'gesture' }],
};

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  for (const style of ['sade', 'sinematik']) {
    for (const format of ['dikey', 'yatay', 'kare']) {
      const file = path.join(OUT, `${style}-${format}.jpg`);
      const script = { ...sample, design: { style, format, characters: true }, timing: silentTimeline(sample.scenes) };
      await renderSceneStill(script, 75, file, { scale: format === 'yatay' ? 0.3 : 0.4 });
      console.log('✓', path.relative(process.cwd(), file));
    }
  }
})().catch((e) => { console.error(e); process.exit(1); });
