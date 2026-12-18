// Sound effects for one scene tag. Order of preference:
//   1. a file in assets/sfx whose name is the tag (e.g. rain.mp3, a user's Pixabay download)
//   2. a synthetic effect from tools/sfx_gen.py (Python + numpy + scipy), cached in cache/sfx/
//   3. null: the scene simply has no effect
// Generation runs once per tag + duration; later calls return the cached WAV without starting Python.
// Failures (Python missing, timeout, bad output) are logged and give null; they never throw.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const childProcess = require('child_process');

const ROOT = path.join(__dirname, '..', '..');
const SCRIPT = path.join(ROOT, 'tools', 'sfx_gen.py');
const TIMEOUT_MS = 15000;
const MIN_SEC = 0.1;
const MAX_SEC = 10;

// Must match GENERATORS in tools/sfx_gen.py (tests/sfx.test.js checks this).
const SYNTH_TAGS = ['whoosh', 'click', 'bell', 'heartbeat', 'rain', 'pop', 'ding', 'correct', 'wrong', 'sparkle', 'riser', 'impact', 'shutter', 'drumroll', 'splash', 'typing', 'tick', 'thunder', 'wind', 'waves', 'bubbles', 'fire', 'applause', 'space', 'birds'];

// --- assets/sfx (user files) -------------------------------------------------------------
const SFX_DIR_DEFAULT = path.join(ROOT, 'assets', 'sfx');
const sfxDir = () => process.env.SFX_DIR || SFX_DIR_DEFAULT; // tests point this elsewhere
const SFX_EXT = /\.(mp3|wav|ogg|m4a)$/i;

const normTag = (tag) => String(tag || '').toLowerCase().trim().replace(SFX_EXT, '');

function listSfx() {
  try {
    return fs.readdirSync(sfxDir()).filter((f) => SFX_EXT.test(f)).map((f) => ({ tag: f.replace(SFX_EXT, '').toLowerCase(), file: path.join(sfxDir(), f) }));
  } catch {
    return [];
  }
}
// Unknown or empty tag: null (skipped silently)
function sfxFile(tag) {
  const t = normTag(tag);
  if (!t) return null;
  const hit = listSfx().find((x) => x.tag === t);
  return hit ? hit.file : null;
}

// Tags the AI may write: user files plus the synthetic ones
const availableTags = () => [...new Set([...listSfx().map((x) => x.tag), ...SYNTH_TAGS])];
const isKnownTag = (tag) => { const t = normTag(tag); return !!t && availableTags().includes(t); };

// --- synthetic effects -------------------------------------------------------------------
const pythonCmd = () => process.env.SFX_PYTHON || (process.platform === 'win32' ? 'py' : 'python3');
const cacheDir = () => process.env.SFX_CACHE_DIR || path.join(ROOT, 'cache', 'sfx');

// 0.1 s steps: scene lengths that differ by a few milliseconds share one file
function clampDuration(seconds) {
  const n = Number(seconds);
  const v = Number.isFinite(n) ? n : 1;
  return Math.round(Math.min(MAX_SEC, Math.max(MIN_SEC, v)) * 10) / 10;
}
const cacheKey = (tag, seconds) => crypto.createHash('sha1').update(`${tag}|${clampDuration(seconds).toFixed(1)}`).digest('hex').slice(0, 12);
const cachePath = (tag, seconds) => path.join(cacheDir(), `${tag}-${cacheKey(tag, seconds)}.wav`);

function run(execFile, cmd, args) {
  return new Promise((resolve, reject) => {
    // Arguments as an array, no shell: the tag and path are never parsed by a shell
    execFile(cmd, args, { timeout: TIMEOUT_MS, windowsHide: true, shell: false }, (err, stdout, stderr) => {
      if (err) {
        const why = err.killed || err.signal ? `zaman aşımı (${TIMEOUT_MS / 1000} sn)` : err.code === 'ENOENT' ? `"${cmd}" bulunamadı` : String(stderr || err.message).trim().split('\n').pop();
        return reject(Object.assign(new Error(why), { cause: err }));
      }
      resolve(stdout);
    });
  });
}

async function generateSfx(tag, duration, { log = console, execFile = childProcess.execFile } = {}) {
  const t = normTag(tag);
  if (!t) return null;
  const own = sfxFile(t);
  if (own) return own; // 1. the user's file wins
  const real = require('./sfxLibrary').libraryFile(t);
  if (real) return real; // 2. gerçekçi kütüphane kaydı (npm run sfx:library)
  if (!SYNTH_TAGS.includes(t)) return null; // unknown tag: silently skipped
  const out = cachePath(t, duration);
  if (fs.existsSync(out) && fs.statSync(out).size > 44) return out; // cached: Python is not started
  const tmp = `${out}.${process.pid}.${crypto.randomBytes(4).toString('hex')}.tmp.wav`;
  try {
    fs.mkdirSync(cacheDir(), { recursive: true });
    await run(execFile, pythonCmd(), [SCRIPT, '--type', t, '--duration', clampDuration(duration).toFixed(1), '--out', tmp]);
    if (!fs.existsSync(tmp) || fs.statSync(tmp).size <= 44) throw new Error('boş dosya üretildi');
    fs.renameSync(tmp, out);
    return out;
  } catch (e) {
    log.error?.(`[efekt] "${t}" üretilemedi (${pythonCmd()} ${path.relative(ROOT, SCRIPT)}): ${e.message}`);
    return null;
  } finally {
    fs.rmSync(tmp, { force: true });
  }
}

module.exports = { generateSfx, listSfx, sfxFile, sfxDir, availableTags, isKnownTag, normTag, cachePath, cacheKey, clampDuration, pythonCmd, SYNTH_TAGS, SFX_EXT, SCRIPT, TIMEOUT_MS };
