// Blender subsystem: one render queue per server process, the hardware test runner and the
// status snapshot the settings page shows. Nothing starts Blender until it is asked to.
const fs = require('fs');
const path = require('path');
const cfg = require('./config');
const { RenderQueue } = require('./queue');
const { gpuStatus, memStatus } = require('./monitor');
const { BASE, NAMES } = require('./presets');

let queue = null;
const getQueue = () => (queue || (queue = new RenderQueue()));

// Hardware test state (one at a time); the report itself is persisted by hwtest.js
const hw = { running: false, steps: [], startedAt: null, error: null };

function startHardwareTest() {
  if (hw.running) return false;
  if (getQueue().current()) throw Object.assign(new Error('A render is running; try the test when it finishes.'), { status: 409 });
  Object.assign(hw, { running: true, steps: [], startedAt: new Date().toISOString(), error: null });
  require('./hwtest').runHardwareTest({ onStep: (s) => hw.steps.push(s) })
    .catch((e) => { hw.error = String(e.message || e); })
    .finally(() => { hw.running = false; });
  return true;
}

const publicJob = (j) => j && ({
  id: j.id, label: j.label, scene: j.scene, preset: j.preset, status: j.status, progress: j.progress, attempts: j.attempts,
  device: j.device || null, warnings: j.warnings || [], error: j.error ? { code: j.error.code, message: j.error.message } : null,
  createdAt: j.createdAt, startedAt: j.startedAt || null, finishedAt: j.finishedAt || null,
  renderSeconds: j.result ? j.result.renderSeconds : null, monitor: j.result ? j.result.monitor : null,
});

async function status() {
  const c = cfg.loadConfig();
  const q = getQueue();
  const diag = cfg.readJson('diagnostic.json', null);
  const [gpu] = await gpuStatus();
  const jobs = q.list();
  const lastError = jobs.find((j) => j.status === 'failed');
  const defaultPreset = c.defaultPreset || 'STANDARD';
  return {
    installed: Boolean(c.detected),
    executable: c.executable || null,
    version: c.version || null,
    python: c.python || null,
    manualPath: Boolean(c.manual),
    detectionError: c.detected ? null : c.lastError || null,
    gpu: gpu || null,
    cyclesDevices: c.cyclesDevices || {},
    gpuVerified: c.gpuVerified ?? null,
    cyclesBackend: c.cyclesBackend || null,
    eeveeAdapter: c.eeveeAdapter || null,
    memory: memStatus(),
    defaultPreset,
    engine: BASE[defaultPreset] ? BASE[defaultPreset].engine : null,
    presets: NAMES.map((n) => ({ name: n, engine: BASE[n].engine, width: BASE[n].width, height: BASE[n].height, samples: BASE[n].samples, description: BASE[n].description })),
    currentJob: publicJob(q.current()),
    queued: jobs.filter((j) => j.status === 'queued').length,
    jobs: jobs.slice(0, 8).map(publicJob),
    lastError: lastError ? { jobId: lastError.id, at: lastError.finishedAt, ...lastError.error } : null,
    diagnostic: diag && { createdAt: diag.createdAt, ok: diag.ok, seconds: diag.seconds, steps: diag.steps.map((s) => ({ id: s.id, label: s.label, ok: s.ok, seconds: s.seconds ?? null, speedupVsCpu: s.speedupVsCpu ?? null, warning: s.warning || null, error: s.error || null })) },
    hwtest: { running: hw.running, startedAt: hw.startedAt, steps: hw.steps.map((s) => ({ id: s.id, label: s.label, ok: s.ok })), error: hw.error },
  };
}

// Test images from the last diagnostic, for the settings page preview.
const TEST_IMAGES = new Set(['test_eevee.png', 'test_optix.png', 'test_cuda.png', 'test_cpu.png']);
function testImagePath(name) {
  if (!TEST_IMAGES.has(name)) return null;
  const p = path.join(cfg.dataDir(), 'hwtest', name);
  return fs.existsSync(p) ? p : null;
}

module.exports = { getQueue, status, startHardwareTest, testImagePath, publicJob };
