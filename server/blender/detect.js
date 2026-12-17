// Finds Blender without assuming an install folder, reads its version and checks that it really
// runs Python in background mode. Order: manual path (BLENDER_PATH or saved config) → PATH →
// standard install folders (any version) → Windows registry (.blend file association) → Steam.
// Every candidate is verified by running it; the newest working one wins unless one is pinned.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFile } = require('child_process');
const { promisify } = require('util');
const cfg = require('./config');

const run = promisify(execFile);
const PY_DIR = path.join(__dirname, 'python');
const EXE = process.platform === 'win32' ? 'blender.exe' : 'blender';

function listDirs(dir) {
  try {
    return fs.readdirSync(dir, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => path.join(dir, d.name));
  } catch {
    return [];
  }
}

async function fromPath() {
  try {
    const { stdout } = await run(process.platform === 'win32' ? 'where' : 'which', ['blender'], { timeout: 5000, windowsHide: true });
    return stdout.split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
  } catch {
    return [];
  }
}

// Windows: HKCR\blendfile\shell\open\command points at blender-launcher.exe / blender.exe
async function fromRegistry() {
  if (process.platform !== 'win32') return [];
  const keys = ['HKCR\\blendfile\\shell\\open\\command', 'HKLM\\SOFTWARE\\BlenderFoundation'];
  const out = [];
  for (const key of keys) {
    try {
      const { stdout } = await run('reg', ['query', key, '/s'], { timeout: 5000, windowsHide: true });
      for (const m of stdout.matchAll(/([A-Z]:\\[^"\r\n]*?\\)(?:blender-launcher|blender)\.exe/gi)) out.push(path.join(m[1], 'blender.exe'));
      for (const m of stdout.matchAll(/Install_Dir\s+REG_SZ\s+(.+)/gi)) out.push(path.join(m[1].trim(), 'blender.exe'));
    } catch { /* key absent */ }
  }
  return out;
}

function standardLocations() {
  const env = process.env;
  if (process.platform === 'win32') {
    const roots = [env.ProgramFiles, env['ProgramFiles(x86)'], env.ProgramW6432, env.LOCALAPPDATA && path.join(env.LOCALAPPDATA, 'Programs')]
      .filter(Boolean).map((r) => path.join(r, 'Blender Foundation'));
    const steam = [env['ProgramFiles(x86)'], env.ProgramFiles].filter(Boolean).map((r) => path.join(r, 'Steam', 'steamapps', 'common', 'Blender'));
    return [...roots.flatMap((r) => listDirs(r).map((d) => path.join(d, EXE))), ...steam.map((d) => path.join(d, EXE))];
  }
  if (process.platform === 'darwin') return ['/Applications/Blender.app/Contents/MacOS/Blender', path.join(os.homedir(), 'Applications/Blender.app/Contents/MacOS/Blender')];
  return ['/usr/bin/blender', '/usr/local/bin/blender', '/snap/bin/blender', '/opt/blender/blender', ...listDirs('/opt').map((d) => path.join(d, 'blender'))];
}

const parseVersion = (text) => {
  const m = /Blender\s+(\d+)\.(\d+)(?:\.(\d+))?/.exec(text || '');
  return m ? { text: `${m[1]}.${m[2]}.${m[3] || 0}`, tuple: [Number(m[1]), Number(m[2]), Number(m[3] || 0)] } : null;
};
const cmpVersion = (a, b) => a.tuple[0] - b.tuple[0] || a.tuple[1] - b.tuple[1] || a.tuple[2] - b.tuple[2];

async function readVersion(exe) {
  const { stdout } = await run(exe, ['-b', '--factory-startup', '--version'], { timeout: 60000, windowsHide: true, maxBuffer: 1 << 20 });
  return parseVersion(stdout);
}

// Runs probe.py: proves Python executes, and lists Cycles backends/devices.
async function probe(exe) {
  const { stdout } = await run(exe, ['-b', '--factory-startup', '--python-exit-code', '1', '--python', path.join(PY_DIR, 'probe.py')],
    { timeout: 120000, windowsHide: true, maxBuffer: 8 << 20 });
  const line = stdout.split(/\r?\n/).find((l) => l.startsWith('VS_RESULT '));
  if (!line) throw new Error('Blender ran but the Python probe printed no result');
  return JSON.parse(line.slice('VS_RESULT '.length));
}

async function candidates(manualPath) {
  const list = [manualPath, process.env.BLENDER_PATH, cfg.loadConfig().executable, ...(await fromPath()), ...standardLocations(), ...(await fromRegistry())]
    .filter(Boolean).map((p) => path.resolve(p));
  const seen = new Set();
  return list.filter((p) => {
    const k = p.toLowerCase();
    if (seen.has(k) || !fs.existsSync(p)) return false;
    seen.add(k);
    return true;
  });
}

/**
 * Finds and verifies Blender. manualPath (or BLENDER_PATH) is pinned: used if it works, error if not.
 * Saves the result to data/blender/config.json. Returns { ok, executable, version, probe, tried }.
 */
async function detect({ manualPath } = {}) {
  const pinned = manualPath || process.env.BLENDER_PATH;
  const tried = [];
  const found = [];
  for (const exe of await candidates(manualPath)) {
    try {
      const version = await readVersion(exe);
      if (!version) throw new Error('not a Blender executable (no version)');
      found.push({ exe, version });
      tried.push({ exe, ok: true, version: version.text });
    } catch (e) {
      tried.push({ exe, ok: false, error: String(e.message || e).slice(0, 200) });
    }
  }
  let pick = null;
  if (pinned) {
    pick = found.find((f) => f.exe.toLowerCase() === path.resolve(pinned).toLowerCase());
    if (!pick) {
      const result = { ok: false, error: `Blender could not be run from the configured path: ${pinned}`, tried };
      cfg.saveConfig({ detected: false, lastError: result.error });
      return result;
    }
  } else {
    pick = found.sort((a, b) => cmpVersion(b.version, a.version))[0];
  }
  if (!pick) {
    const result = { ok: false, error: 'Blender was not found. Install it from blender.org or set its path in Settings.', tried };
    cfg.saveConfig({ detected: false, lastError: result.error });
    return result;
  }
  let info;
  try {
    info = await probe(pick.exe);
  } catch (e) {
    const result = { ok: false, executable: pick.exe, version: pick.version.text, error: `Blender cannot run Python scripts: ${e.message}`, tried };
    cfg.saveConfig({ detected: false, executable: pick.exe, lastError: result.error });
    return result;
  }
  const saved = cfg.saveConfig({
    detected: true,
    executable: pick.exe,
    manual: Boolean(manualPath),
    version: pick.version.text,
    python: info.python,
    computeBackends: info.computeBackends,
    cyclesDevices: info.cyclesDevices,
    eeveeEngine: info.eeveeEngine,
    lastError: null,
    detectedAt: new Date().toISOString(),
  });
  return { ok: true, executable: pick.exe, version: pick.version.text, probe: info, tried, config: saved };
}

module.exports = { detect, candidates, parseVersion, readVersion, probe, PY_DIR };
