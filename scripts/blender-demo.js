#!/usr/bin/env node
// First 3D deliverable: renders the 5-second "Ancient Egyptian desert" scene with Blender on the
// GPU through the render queue, then composes the final MP4 with Remotion (narration, subtitles,
// music, fades).
//   npm run blender:demo [-- --preset STANDARD|CINEMATIC|PREVIEW] [--voice edge|elevenlabs|...] [--no-voice]
//                         [--character mannequin_m|procedural_guide]
// Output: out/blender-demo/egypt-<preset>.mp4
require('dotenv').config({ quiet: true });
const path = require('path');
const cfg = require('../server/blender/config');
const { detect } = require('../server/blender/detect');
const { RenderQueue } = require('../server/blender/queue');
const { composeVideo } = require('../server/blender/compose');
const { EGYPT_SHOT } = require('../server/blender/shotSpec');

const arg = (name, def) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 && process.argv[i + 1] ? process.argv[i + 1] : def;
};
const preset = arg('preset', 'STANDARD').toUpperCase();
const voice = process.argv.includes('--no-voice') ? null : arg('voice', 'edge'); // edge: free, no credits
const character = arg('character', 'mannequin_m'); // asset id from assets/3d/manifest.json

const NARRATION = 'Gize piramitleri, firavunlar için dev mezarlar olarak inşa edildi.';

(async () => {
  if (!cfg.loadConfig().detected) {
    const d = await detect();
    if (!d.ok) throw new Error(d.error);
    console.log(`Blender ${d.version}: ${d.executable}`);
  }
  const queue = new RenderQueue();
  const { job, duplicate } = queue.enqueue({
    scene: 'generic', preset, label: 'Egypt demo', force: process.argv.includes('--force'),
    params: { ...EGYPT_SHOT, characters: EGYPT_SHOT.characters.map((c) => ({ ...c, asset: character })) },
  });
  console.log(`${duplicate ? 'Reusing' : 'Queued'} ${job.id} (${preset})`);
  let lastPct = -1;
  queue.on('update', (j) => {
    if (j.id !== job.id) return;
    const pct = j.progress ? j.progress.percent : 0;
    if (pct !== lastPct && pct % 10 === 0) {
      lastPct = pct;
      console.log(`  ${j.status} ${pct}% ${j.progress.done}/${j.progress.total}${j.progress.lastFrameSeconds ? ` · ${j.progress.lastFrameSeconds}s/frame` : ''}${j.device ? ` · ${typeof j.device === 'string' ? j.device : `${j.device.backend} ${j.device.devices.join(', ')}`}` : ''}`);
    }
  });
  const done = await queue.wait(job.id);
  if (done.status !== 'done') throw new Error(`render ${done.status}: ${done.error ? done.error.message : ''}`);
  const r = done.result || {};
  console.log(`Blender done: ${done.render.frames} frames ${done.render.width}x${done.render.height} (${done.render.engine})`
    + `${r.renderSeconds ? ` in ${r.renderSeconds}s` : ''}`
    + `${r.monitor ? ` · peak VRAM ${r.monitor.peakVramMB} MB (baseline ${r.monitor.baselineVramMB}) · peak GPU ${r.monitor.peakGpuUtil}% · min free RAM ${r.monitor.minFreeRamMB} MB` : ''}`);
  if (done.stats) console.log(`Scene: ${done.stats.vertices} vertices, ${done.stats.triangles} triangles, ${done.stats.objects} objects (${done.stats.uniqueMeshData} unique meshes), ${done.stats.armatures} armature`);
  if (done.warnings.length) console.log(`Warnings: ${done.warnings.join(' | ')}`);
  const output = path.join(__dirname, '..', 'out', 'blender-demo', `egypt-${preset.toLowerCase()}.mp4`);
  console.log('Composing with Remotion...');
  const c = await composeVideo({
    shots: [{ framesDir: done.framesDir, frames: done.render.frames, width: done.render.width, height: done.render.height, fps: done.render.fps }],
    output,
    title: { text: 'Gize Piramitleri', subtitle: 'Antik Mısır' },
    narration: voice ? { text: NARRATION, provider: voice, language: 'tr' } : null,
    music: true,
    onProgress: (p) => { if (Math.round(p * 100) % 25 === 0) process.stdout.write(`  ${Math.round(p * 100)}%`); },
  });
  console.log(`\nMP4: ${c.output} · ${c.width}x${c.height} · ${c.seconds.toFixed(2)}s · captions ${c.captions} · narration ${c.narration ? `${c.narration.seconds.toFixed(2)}s` : 'none'} · music ${c.music}`);
})().catch((e) => {
  console.error('FAILED:', e.message);
  process.exit(1);
});
