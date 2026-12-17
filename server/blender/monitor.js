// Resource monitor for render jobs: GPU memory/utilisation through nvidia-smi and system RAM.
// Polls asynchronously (never blocks the event loop) and keeps peaks for the job report.
const os = require('os');
const { execFile } = require('child_process');

function nvidiaSmi(args, timeout = 4000) {
  return new Promise((resolve) => {
    execFile('nvidia-smi', args, { timeout, windowsHide: true }, (err, stdout) => resolve(err ? null : stdout));
  });
}

/** [{ name, driver, memoryTotalMB, memoryUsedMB, utilization }] or [] when no NVIDIA driver. */
async function gpuStatus() {
  const out = await nvidiaSmi(['--query-gpu=name,driver_version,memory.total,memory.used,utilization.gpu', '--format=csv,noheader,nounits']);
  if (!out) return [];
  return out.trim().split(/\r?\n/).filter(Boolean).map((line) => {
    const [name, driver, total, used, util] = line.split(',').map((s) => s.trim());
    return { name, driver, memoryTotalMB: Number(total), memoryUsedMB: Number(used), utilization: Number(util) };
  });
}

function memStatus() {
  return { totalMB: Math.round(os.totalmem() / 1048576), freeMB: Math.round(os.freemem() / 1048576) };
}

/** Starts polling; stop() returns { peakVramMB, peakGpuUtil, minFreeRamMB, samples }. */
function startMonitor({ intervalMs = 2000, onSample } = {}) {
  const peaks = { peakVramMB: 0, peakGpuUtil: 0, minFreeRamMB: Infinity, baselineVramMB: null, samples: 0 };
  let stopped = false;
  let timer = null;
  const tick = async () => {
    if (stopped) return;
    const [gpu] = await gpuStatus();
    const mem = memStatus();
    if (stopped) return;
    peaks.samples++;
    if (gpu) {
      if (peaks.baselineVramMB === null) peaks.baselineVramMB = gpu.memoryUsedMB;
      peaks.peakVramMB = Math.max(peaks.peakVramMB, gpu.memoryUsedMB);
      peaks.peakGpuUtil = Math.max(peaks.peakGpuUtil, gpu.utilization);
    }
    peaks.minFreeRamMB = Math.min(peaks.minFreeRamMB, mem.freeMB);
    if (onSample) onSample({ gpu, mem });
    timer = setTimeout(tick, intervalMs);
  };
  tick();
  return {
    stop() {
      stopped = true;
      clearTimeout(timer);
      return { ...peaks, minFreeRamMB: Number.isFinite(peaks.minFreeRamMB) ? peaks.minFreeRamMB : null };
    },
  };
}

module.exports = { gpuStatus, memStatus, startMonitor };
