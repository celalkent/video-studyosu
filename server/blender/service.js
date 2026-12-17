// BlenderService: runs Blender in background mode with child_process.spawn (never blocks the
// event loop), passes the job through a JSON file, streams progress, detects crashes and GPU
// errors, supports cancellation (AbortSignal) and verifies the files it was supposed to write.
const fs = require('fs');
const path = require('path');
const { spawn, execFile } = require('child_process');
const cfg = require('./config');
const { startMonitor } = require('./monitor');

const PY_DIR = path.join(__dirname, 'python');
const SCRIPTS = { probe: 'probe.py', gpuTest: 'gpu_test.py', scene: 'render_scene.py' };

class BlenderError extends Error {
  constructor(message, { code = 'BLENDER_FAILED', logTail = [], result = null } = {}) {
    super(message);
    this.code = code;
    this.logTail = logTail;
    this.result = result;
  }
}

// Classifies log lines that mean the GPU failed (so the queue can retry/degrade, never hide it).
const GPU_OOM = /out of (gpu |device )?memory|CUDA_ERROR_OUT_OF_MEMORY|OPTIX_ERROR_.*MEMORY|failed to allocate/i;
const GPU_ERR = /(CUDA|OptiX|OPTIX)[^\n]*(error|failed)|Failed to create (CUDA|OptiX)|GPU (render|device) failed/i;

function killTree(child) {
  if (!child || child.exitCode !== null) return;
  if (process.platform === 'win32') {
    execFile('taskkill', ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true }, () => {});
  } else {
    try { process.kill(-child.pid, 'SIGKILL'); } catch { child.kill('SIGKILL'); }
  }
}

function executable() {
  const exe = process.env.BLENDER_PATH || cfg.loadConfig().executable;
  if (!exe || !fs.existsSync(exe)) throw new BlenderError('Blender is not configured. Run detection in Settings → Blender.', { code: 'NOT_CONFIGURED' });
  return exe;
}

/**
 * Runs one Blender process.
 * @param {'probe'|'gpuTest'|'scene'} script
 * @param {object} jobConfig written to <workDir>/job.json and passed with --config
 * @param {{workDir:string, signal?:AbortSignal, timeoutMs?:number, onProgress?:Function, onInfo?:Function,
 *          onLog?:Function, minFreeRamMB?:number}} opts
 * @returns {Promise<{result, infos, monitor, seconds, logTail}>}
 */
function runBlender(script, jobConfig, opts) {
  const { workDir, signal, timeoutMs = 60 * 60_000, onProgress, onInfo, onLog, minFreeRamMB = 700 } = opts;
  return new Promise((resolve, reject) => {
    let exe;
    try { exe = executable(); } catch (e) { reject(e); return; }
    fs.mkdirSync(workDir, { recursive: true });
    const jobFile = path.join(workDir, 'job.json');
    fs.writeFileSync(jobFile, JSON.stringify(jobConfig, null, 2));
    const args = ['-b', '--factory-startup', '--python-exit-code', '1', '--python', path.join(PY_DIR, SCRIPTS[script]), '--', '--config', jobFile];
    const t0 = Date.now();
    const child = spawn(exe, args, { cwd: workDir, windowsHide: true, detached: process.platform !== 'win32', stdio: ['ignore', 'pipe', 'pipe'] });
    const tail = [];
    const infos = [];
    let result = null;
    let gpuProblem = null;
    let aborted = null;
    const pushTail = (line) => {
      tail.push(line);
      if (tail.length > 60) tail.shift();
    };
    const monitor = startMonitor({
      onSample: ({ mem }) => {
        if (mem.freeMB < minFreeRamMB && !aborted) {
          aborted = { code: 'LOW_MEMORY', message: `System RAM nearly exhausted (${mem.freeMB} MB free); render stopped to keep the computer responsive.` };
          killTree(child);
        }
      },
    });
    const handleLine = (line) => {
      if (!line) return;
      if (line.startsWith('VS_PROGRESS ')) {
        try { onProgress && onProgress(JSON.parse(line.slice(12))); } catch { /* malformed line */ }
        return;
      }
      if (line.startsWith('VS_INFO ')) {
        try { const d = JSON.parse(line.slice(8)); infos.push(d); onInfo && onInfo(d); } catch { /* ignore */ }
        return;
      }
      if (line.startsWith('VS_RESULT ')) {
        try { result = JSON.parse(line.slice(10)); } catch { /* ignore */ }
        return;
      }
      pushTail(line);
      if (!gpuProblem && GPU_OOM.test(line)) gpuProblem = { code: 'GPU_OOM', line };
      else if (!gpuProblem && GPU_ERR.test(line)) gpuProblem = { code: 'GPU_ERROR', line };
      onLog && onLog(line);
    };
    const lineReader = (stream) => {
      let buf = '';
      stream.setEncoding('utf8');
      stream.on('data', (chunk) => {
        buf += chunk;
        let i;
        while ((i = buf.indexOf('\n')) >= 0) {
          handleLine(buf.slice(0, i).replace(/\r$/, ''));
          buf = buf.slice(i + 1);
        }
      });
      stream.on('end', () => handleLine(buf.trim()));
    };
    lineReader(child.stdout);
    lineReader(child.stderr);
    const timer = setTimeout(() => {
      aborted = { code: 'TIMEOUT', message: `Blender did not finish within ${Math.round(timeoutMs / 60000)} min` };
      killTree(child);
    }, timeoutMs);
    const onAbort = () => {
      aborted = { code: 'CANCELLED', message: 'Render cancelled' };
      killTree(child);
    };
    if (signal) {
      if (signal.aborted) onAbort();
      else signal.addEventListener('abort', onAbort, { once: true });
    }
    child.on('error', (e) => {
      clearTimeout(timer);
      monitor.stop();
      reject(new BlenderError(`Blender could not be started: ${e.message}`, { code: 'SPAWN_FAILED' }));
    });
    child.on('close', (code, sig) => {
      clearTimeout(timer);
      if (signal) signal.removeEventListener('abort', onAbort);
      const mon = monitor.stop();
      const seconds = Math.round((Date.now() - t0) / 100) / 10;
      if (aborted) {
        reject(new BlenderError(aborted.message, { code: aborted.code, logTail: tail }));
        return;
      }
      if (code === 0 && result && result.ok !== false) {
        resolve({ result, infos, monitor: mon, seconds, logTail: tail.slice(-15), gpuWarning: gpuProblem });
        return;
      }
      const why = (result && result.error) || (gpuProblem && gpuProblem.line) || tail.slice(-3).join(' | ') || `exit code ${code}${sig ? ` (${sig})` : ''}`;
      const crash = code !== 0 && code !== 1 ? 'CRASHED' : null; // 1 = Python error (--python-exit-code 1)
      reject(new BlenderError(why, { code: (gpuProblem && gpuProblem.code) || crash || 'BLENDER_FAILED', logTail: tail, result }));
    });
  });
}

// --- Output verification ---------------------------------------------------------------------

/** PNG width/height from the IHDR chunk (first 24 bytes); null if not a PNG. */
function pngSize(file) {
  const fd = fs.openSync(file, 'r');
  try {
    const b = Buffer.alloc(24);
    fs.readSync(fd, b, 0, 24, 0);
    if (b.readUInt32BE(0) !== 0x89504e47) return null;
    return { width: b.readUInt32BE(16), height: b.readUInt32BE(20) };
  } finally {
    fs.closeSync(fd);
  }
}

/**
 * Checks every expected frame: exists, is a PNG of the right size, and is not a flat image
 * (a uniform 1080p PNG compresses to a few KB; a rendered scene is far larger).
 */
function verifyFrames(dir, { start, end, width, height, prefix = 'f_' }) {
  const problems = [];
  let bytes = 0;
  let minBytes = Infinity;
  const minExpected = Math.max(4000, Math.round((width * height) / 120));
  for (let f = start; f <= end; f++) {
    const file = path.join(dir, `${prefix}${String(f).padStart(4, '0')}.png`);
    if (!fs.existsSync(file)) { problems.push(`missing frame ${f}`); continue; }
    const size = fs.statSync(file).size;
    bytes += size;
    minBytes = Math.min(minBytes, size);
    const dim = pngSize(file);
    if (!dim) problems.push(`frame ${f} is not a PNG`);
    else if (dim.width !== width || dim.height !== height) problems.push(`frame ${f} is ${dim.width}x${dim.height}, expected ${width}x${height}`);
    if (size < minExpected) problems.push(`frame ${f} looks blank (${size} bytes)`);
  }
  return { ok: problems.length === 0, frames: end - start + 1, bytes, minBytes: Number.isFinite(minBytes) ? minBytes : 0, problems: problems.slice(0, 10) };
}

module.exports = { runBlender, verifyFrames, pngSize, BlenderError, killTree, executable };
