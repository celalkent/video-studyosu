// Automated hardware diagnostic. Every step is a real check (real renders, real files), and the
// report is saved to data/blender/diagnostic.json.
//  1 executable  2 python  3 nvidia gpu  4 optix  5 cuda fallback  6 eevee render
//  7 cycles gpu render  8 output files  9 remotion integration
const fs = require('fs');
const path = require('path');
const cfg = require('./config');
const { detect } = require('./detect');
const { gpuStatus, memStatus } = require('./monitor');
const { runBlender, pngSize } = require('./service');

async function runHardwareTest({ onStep, composeVideo, skipRemotion = false } = {}) {
  const steps = [];
  const t0 = Date.now();
  const work = path.join(cfg.dataDir(), 'hwtest');
  fs.rmSync(work, { recursive: true, force: true });
  fs.mkdirSync(work, { recursive: true });
  const step = (id, label, ok, detail = {}) => {
    const s = { id, label, ok: ok === null ? null : Boolean(ok), ...detail };
    steps.push(s);
    if (onStep) onStep(s);
    return s;
  };

  const det = await detect();
  step('executable', 'Blender executable', det.ok || Boolean(det.executable), { executable: det.executable || null, version: det.version || null, error: det.ok ? undefined : det.error });
  step('python', 'Blender Python execution', det.ok, { python: det.probe ? det.probe.python : null, error: det.ok ? undefined : det.error });
  const gpus = await gpuStatus();
  const nvidia = gpus.find((g) => /nvidia|geforce|rtx/i.test(g.name));
  const cyc = (det.probe && det.probe.cyclesDevices) || {};
  step('gpu', 'NVIDIA GPU detection', Boolean(nvidia), { gpus, cyclesDevices: cyc });
  step('optix', 'OptiX availability', Boolean(cyc.OPTIX && cyc.OPTIX.length), { devices: cyc.OPTIX || [] });

  let renders = null;
  if (det.ok) {
    try {
      const out = await runBlender('gpuTest', { outDir: work, tests: ['EEVEE', 'OPTIX', 'CUDA', 'CPU'] }, { workDir: work, timeoutMs: 15 * 60_000 });
      renders = out.result;
    } catch (e) {
      renders = { error: e.message, tests: [] };
    }
  }
  const t = (name) => ((renders && renders.tests) || []).find((x) => x.test === name) || { ok: false, error: renders ? renders.error : 'Blender not available' };
  const cuda = t('CUDA');
  step('cuda', 'CUDA fallback render', cuda.ok, { seconds: cuda.seconds, firstSeconds: cuda.firstSeconds, error: cuda.error });
  const eevee = t('EEVEE');
  const eeveeGpu = renders && renders.eeveeGpu;
  const eeveeOnNvidia = Boolean(eeveeGpu && /nvidia/i.test(`${eeveeGpu.vendor} ${eeveeGpu.renderer}`));
  step('eevee', 'EEVEE render', eevee.ok, { seconds: eevee.seconds, adapter: eeveeGpu || null, onNvidia: eeveeOnNvidia,
    warning: eevee.ok && !eeveeOnNvidia ? 'EEVEE is not running on the NVIDIA GPU' : undefined, error: eevee.error });
  const optix = t('OPTIX');
  const cpu = t('CPU');
  const speedup = optix.ok && cpu.ok && optix.seconds ? Math.round((cpu.seconds / optix.seconds) * 10) / 10 : null;
  step('cycles_gpu', 'Cycles GPU render (OptiX)', optix.ok, { seconds: optix.seconds, firstSeconds: optix.firstSeconds, cpuSeconds: cpu.seconds, speedupVsCpu: speedup,
    denoiser: optix.applied && optix.applied.denoiser, error: optix.error });

  const files = ((renders && renders.tests) || []).filter((x) => x.ok && x.output).map((x) => {
    const exists = fs.existsSync(x.output);
    return { test: x.test, file: path.basename(x.output), bytes: exists ? fs.statSync(x.output).size : 0, size: exists ? pngSize(x.output) : null };
  });
  step('output', 'Output file generation', files.length > 0 && files.every((f) => f.size && f.size.width === 960 && f.bytes > 5000), { files });

  if (skipRemotion || !optix.ok || !eevee.ok) {
    step('remotion', 'Remotion integration', null, { skipped: true, reason: skipRemotion ? 'skipped by request' : 'needs EEVEE and OptiX test frames' });
  } else {
    try {
      // a 1-second sequence made of the real test renders, composed into an MP4 by Remotion
      const seq = path.join(work, 'seq');
      fs.mkdirSync(seq, { recursive: true });
      for (let f = 1; f <= 30; f++) fs.copyFileSync(f <= 15 ? eevee.output : optix.output, path.join(seq, `f_${String(f).padStart(4, '0')}.png`));
      const compose = composeVideo || require('./compose').composeVideo;
      const mp4 = path.join(work, 'remotion-test.mp4');
      const r = await compose({ shots: [{ framesDir: seq, frames: 30, width: 960, height: 540, fps: 30 }], output: mp4, music: true });
      const ok = fs.existsSync(mp4) && fs.statSync(mp4).size > 10000;
      step('remotion', 'Remotion integration', ok, { output: mp4, bytes: ok ? fs.statSync(mp4).size : 0, durationInFrames: r.durationInFrames });
    } catch (e) {
      step('remotion', 'Remotion integration', false, { error: String(e.message || e).slice(0, 400) });
    }
  }

  const required = steps.filter((s) => s.ok !== null);
  const report = {
    createdAt: new Date().toISOString(),
    seconds: Math.round((Date.now() - t0) / 1000),
    ok: required.every((s) => s.ok),
    blender: { executable: det.executable || null, version: det.version || null, python: det.probe ? det.probe.python : null },
    gpu: nvidia || null,
    memory: memStatus(),
    recommended: {
      preview: 'EEVEE', standard: 'EEVEE',
      cinematic: optix.ok ? 'CYCLES/OPTIX' : cuda.ok ? 'CYCLES/CUDA' : 'CYCLES/CPU (slow)',
      cyclesBackend: optix.ok ? 'OPTIX' : cuda.ok ? 'CUDA' : 'CPU',
    },
    steps,
  };
  cfg.writeJson('diagnostic.json', report);
  cfg.saveConfig({ gpuVerified: optix.ok || cuda.ok, cyclesBackend: report.recommended.cyclesBackend, eeveeAdapter: eeveeGpu || null, lastDiagnosticAt: report.createdAt });
  return report;
}

module.exports = { runHardwareTest };
