// Persistent render queue (data/blender/queue.json). One Blender job at a time by default
// (6 GB VRAM / 16 GB RAM: two Blender processes would fight for memory).
// - duplicate prevention: same scene + params + preset → the existing job is returned
// - recovery: jobs that were running when the server stopped are queued again and resume
//   from the first missing frame
// - retry: GPU out-of-memory retries with lighter settings; a GPU failure falls back to CPU
//   only when the job allows it, and the job then carries a visible warning
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { EventEmitter } = require('events');
const cfg = require('./config');
const { resolvePreset } = require('./presets');
const { runBlender, verifyFrames } = require('./service');
const { normalizeShot } = require('./shotSpec');
const assetLib = require('./assets');
// The library's assets plus a job's own (Mankenler planes; their file is an absolute path in the video's folder)
const withExtra = (lib, extra) => (extra ? { ...lib, characters: { ...lib.characters, ...extra } } : lib);

const totalFrames = (job) => (job.scene === 'generic' ? job.params.frames || Math.round(job.params.seconds * 30) : Number(job.params.frames) || 150);

const ACTIVE = new Set(['queued', 'running']);
const KEEP_FINISHED = 50;

const outRoot = () => path.resolve(process.env.BLENDER_OUT_DIR || path.join(__dirname, '..', '..', 'out', 'blender'));
const stable = (v) => (v && typeof v === 'object' && !Array.isArray(v)
  ? `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${stable(v[k])}`).join(',')}}`
  : JSON.stringify(v));
// Bump whenever the Blender python behaviour changes (facing, costumes, animation...), so
// finished jobs rendered by older code are not returned for an identical spec.
// A manual constant (not a hash of python/) keeps keys stable across formatting-only edits and tests.
const RENDER_VERSION = 10;
const jobKey = (spec, version = RENDER_VERSION) => crypto.createHash('sha256').update(stable({
  scene: spec.scene, params: spec.params || {}, preset: spec.preset, overrides: spec.overrides || {}, renderVersion: version,
})).digest('hex').slice(0, 20);

function degrade(job, error) {
  const o = { ...(job.overrides || {}) };
  if (error.code === 'GPU_OOM' || error.code === 'LOW_MEMORY') {
    const p = resolvePreset(job.preset, o);
    o.samples = Math.max(8, Math.round(p.samples * 0.7));
    o.textureLimit = 1024;
    o.shadowResolution = 0.25;
    o.maxSubdivision = 0;
    return { overrides: o, note: 'Retried with lighter settings after running out of memory' };
  }
  if (error.code === 'GPU_ERROR' && job.allowCpuFallback && resolvePreset(job.preset, o).engine === 'CYCLES') {
    o.devices = ['CPU'];
    o.allowCpu = true;
    return { overrides: o, note: 'GPU rendering failed; retried on the CPU (much slower)', cpuFallback: true };
  }
  return { overrides: o, note: null };
}

class RenderQueue extends EventEmitter {
  constructor({ concurrency, runner = runBlender } = {}) {
    super();
    this.runner = runner;
    this.concurrency = Math.max(1, Number(concurrency || cfg.loadConfig().maxConcurrentJobs || process.env.BLENDER_MAX_JOBS || 1));
    this.running = new Map(); // id → AbortController
    this.jobs = cfg.readJson('queue.json', { jobs: [] }).jobs || [];
    let recovered = 0;
    for (const j of this.jobs) {
      if (j.status === 'running') {
        j.status = 'queued';
        j.recovered = (j.recovered || 0) + 1;
        recovered++;
      }
    }
    if (recovered) this.save();
    this.lastSave = 0;
  }

  save() {
    const finished = this.jobs.filter((j) => !ACTIVE.has(j.status));
    if (finished.length > KEEP_FINISHED) {
      const drop = new Set(finished.slice(0, finished.length - KEEP_FINISHED).map((j) => j.id));
      this.jobs = this.jobs.filter((j) => !drop.has(j.id));
    }
    cfg.writeJson('queue.json', { jobs: this.jobs });
    this.lastSave = Date.now();
  }

  list() { return this.jobs.slice().reverse(); }
  get(id) { return this.jobs.find((j) => j.id === id) || null; }
  current() { return this.jobs.find((j) => j.status === 'running') || null; }

  /** spec: { scene, params, preset, overrides, allowCpuFallback, maxAttempts, force, extraAssets }
   *  extraAssets: per-video characters outside the asset library (Mankenler: kind "plane"), keyed by asset id */
  enqueue(spec) {
    const extra = spec.extraAssets && typeof spec.extraAssets === 'object' ? spec.extraAssets : null;
    if (spec.scene === 'generic') {
      // validated, clamped shot spec; unknown characters are rejected here, not inside Blender
      const ids = new Set([...assetLib.characterIds(), ...Object.keys(extra || {})]);
      spec = { ...spec, params: normalizeShot(spec.params, { assets: ids }) };
    }
    const preset = resolvePreset(spec.preset || 'STANDARD', spec.overrides).preset;
    const key = jobKey({ ...spec, preset });
    if (!spec.force) {
      const same = this.jobs.find((j) => j.key === key && (ACTIVE.has(j.status) || (j.status === 'done' && j.outDir && fs.existsSync(j.outDir))));
      if (same) return { job: same, duplicate: true };
    }
    const id = `bj_${Date.now().toString(36)}${crypto.randomBytes(3).toString('hex')}`;
    const job = {
      id, key, kind: 'scene', scene: spec.scene, params: spec.params || {}, preset, overrides: spec.overrides || {},
      allowCpuFallback: Boolean(spec.allowCpuFallback), maxAttempts: Math.min(4, Math.max(1, spec.maxAttempts || 2)),
      status: 'queued', attempts: 0, progress: { done: 0, total: 0, percent: 0 }, warnings: [],
      createdAt: new Date().toISOString(), outDir: path.join(outRoot(), id), label: spec.label || null,
      ...(extra ? { extraAssets: extra } : {}),
    };
    this.jobs.push(job);
    this.save();
    this.emit('update', job);
    this.pump();
    return { job, duplicate: false };
  }

  cancel(id) {
    const job = this.get(id);
    if (!job || !ACTIVE.has(job.status)) return job;
    const ctl = this.running.get(id);
    if (ctl) ctl.abort();
    else {
      job.status = 'cancelled';
      job.finishedAt = new Date().toISOString();
      this.save();
      this.emit('update', job);
    }
    return job;
  }

  retry(id) {
    const job = this.get(id);
    if (!job || ACTIVE.has(job.status)) return job;
    Object.assign(job, { status: 'queued', error: null, attempts: 0, finishedAt: null });
    this.save();
    this.emit('update', job);
    this.pump();
    return job;
  }

  /** Resolves when the job reaches done/failed/cancelled. */
  wait(id) {
    return new Promise((resolve) => {
      const check = (j) => {
        if (j.id === id && !ACTIVE.has(j.status)) {
          this.off('update', check);
          resolve(j);
        }
      };
      this.on('update', check);
      const now = this.get(id);
      if (now) check(now);
    });
  }

  pump() {
    while (this.running.size < this.concurrency) {
      const next = this.jobs.find((j) => j.status === 'queued' && !this.running.has(j.id));
      if (!next) return;
      this.runJob(next);
    }
  }

  // First frame without a file: a recovered or retried animation continues from there.
  resumeFrame(job, total) {
    const dir = path.join(job.outDir, 'frames');
    for (let f = 1; f <= total; f++) {
      if (!fs.existsSync(path.join(dir, `f_${String(f).padStart(4, '0')}.png`))) return f;
    }
    return total + 1;
  }

  async runJob(job) {
    const ctl = new AbortController();
    this.running.set(job.id, ctl);
    job.status = 'running';
    job.startedAt = job.startedAt || new Date().toISOString();
    job.attempts += 1;
    this.save();
    this.emit('update', job);
    const render = resolvePreset(job.preset, job.overrides);
    const total = totalFrames(job);
    const start = this.resumeFrame(job, total);
    if (start > 1) job.warnings.push(`Resumed at frame ${start}`);
    try {
      if (start <= total) {
        const out = await this.runner('scene', {
          scene: job.scene, params: job.params, render, outDir: job.outDir, mode: 'animation', frameStart: start, frameEnd: total,
          ...(job.scene === 'generic' ? { assets: withExtra(assetLib.forBlender(), job.extraAssets) } : {}),
        }, {
          workDir: job.outDir,
          signal: ctl.signal,
          onInfo: (d) => {
            if (d.stage === 'built') {
              job.device = d.render.device || (d.render.gpu && d.render.gpu.renderer) || null;
              job.stats = d.stats;
              if (d.render.device && d.render.device.backend === 'CPU') job.warnings.push('Rendered on the CPU, not the GPU');
              this.emit('update', job);
            }
            if (d.stage === 'device' && d.gpu && d.gpu.renderer) {
              job.device = `EEVEE · ${d.gpu.backend} · ${d.gpu.renderer}`;
              if (!/nvidia/i.test(`${d.gpu.vendor} ${d.gpu.renderer}`)) job.warnings.push(`EEVEE is rendering on ${d.gpu.renderer}, not the NVIDIA GPU`);
              this.emit('update', job);
            }
          },
          onProgress: (p) => {
            const done = start - 1 + (p.done || 0);
            job.progress = { done, total, percent: Math.round((done / total) * 100), lastFrameSeconds: p.elapsed && p.done ? Math.round((p.elapsed / p.done) * 100) / 100 : null };
            if (Date.now() - this.lastSave > 2000) this.save();
            this.emit('update', job);
          },
        });
        job.result = { renderSeconds: out.result.renderSeconds, seconds: out.seconds, monitor: out.monitor, render: out.result.render, scene: out.result.scene };
        if (out.gpuWarning) job.warnings.push(`GPU warning in log: ${out.gpuWarning.line.slice(0, 160)}`);
      }
      const check = verifyFrames(path.join(job.outDir, 'frames'), { start: 1, end: total, width: render.width, height: render.height });
      job.verification = check;
      if (!check.ok) throw Object.assign(new Error(`Output check failed: ${check.problems.join('; ')}`), { code: 'BAD_OUTPUT' });
      try { fs.rmSync(path.join(job.outDir, 'job.json'), { force: true }); } catch { /* temp file only */ }
      job.status = 'done';
      job.progress = { done: total, total, percent: 100 };
      job.framesDir = path.join(job.outDir, 'frames');
      job.render = { width: render.width, height: render.height, fps: render.fps, engine: render.engine, frames: total };
      job.error = null;
    } catch (e) {
      const err = { code: e.code || 'FAILED', message: String(e.message || e).slice(0, 600), logTail: (e.logTail || []).slice(-12) };
      if (err.code === 'CANCELLED') {
        job.status = 'cancelled';
      } else if (job.attempts < job.maxAttempts) {
        const d = degrade(job, err);
        job.overrides = d.overrides;
        if (d.note) job.warnings.push(d.note);
        job.lastError = err;
        job.status = 'queued';
      } else {
        job.status = 'failed';
      }
      job.error = job.status === 'queued' ? null : err;
    } finally {
      this.running.delete(job.id);
      if (job.status !== 'queued') job.finishedAt = new Date().toISOString();
      this.save();
      this.emit('update', job);
      this.pump();
    }
  }
}

module.exports = { RenderQueue, jobKey, outRoot, RENDER_VERSION };
