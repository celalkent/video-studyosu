// Motion curves of the 2.5D engine: characters (breath, blink, sway, joints, mouth) and environment (parallax
// drift, light flicker, particles). Pure functions of time (CommonJS): no state between frames, so any frame can be
// rendered alone (Remotion renders frames in parallel and out of order). Tables that would otherwise be rebuilt
// every frame (blink schedules, scene cycles) are built once per render and cached.
//
// Smoothness: every curve is continuous with a continuous first derivative: sines, raised-cosine blinks and
// critically damped springs (they start with zero speed and settle without overshoot: no sudden start or stop).

const TAU = Math.PI * 2;

// --- Seeded random (deterministic per character) ------------------------------------------------------
function rng(seed) {
  let s = (Math.floor(Math.abs(seed)) * 2654435761 + 1013904223) >>> 0;
  return () => {
    s = (Math.imul(s ^ (s >>> 15), 2246822507) + 0x9e3779b9) >>> 0;
    s = Math.imul(s ^ (s >>> 13), 3266489909) >>> 0;
    return ((s ^ (s >>> 16)) >>> 0) / 4294967296;
  };
}

// --- Breath: torso scale 1 ± 0.01, 4 s sine ------------------------------------------------------------
const BREATH = { amp: 0.01, period: 4 };
const breathScale = (t, phase = 0) => 1 + BREATH.amp * Math.sin((TAU * t) / BREATH.period + phase);

// --- Blink: random gaps of 3-6 s (seeded), each blink a 0.18 s raised cosine (open 1 → 0.1 → 1) ---------
const BLINK = { min: 3, max: 6, dur: 0.18, closed: 0.1 };
const blinkCache = new Map();
function blinkSchedule(seed, totalSec) {
  const key = `${seed}|${Math.ceil(totalSec)}`;
  if (blinkCache.has(key)) return blinkCache.get(key);
  const r = rng(seed + 17);
  const out = [];
  let t = 0.6 + r() * 2.4; // first blink somewhere in the first 3 s
  while (t < totalSec + BLINK.max) {
    out.push(t);
    t += BLINK.min + r() * (BLINK.max - BLINK.min);
  }
  if (blinkCache.size > 200) blinkCache.clear();
  blinkCache.set(key, out);
  return out;
}
// Eye openness at t (1 = open). Binary search: the schedule is sorted.
function blinkAt(t, schedule) {
  let lo = 0, hi = schedule.length - 1, k = -1;
  while (lo <= hi) {
    const m = (lo + hi) >> 1;
    if (schedule[m] <= t) { k = m; lo = m + 1; } else hi = m - 1;
  }
  if (k < 0) return 1;
  const u = (t - schedule[k]) / BLINK.dur;
  if (u >= 1) return 1;
  return 1 - (1 - BLINK.closed) * (0.5 - 0.5 * Math.cos(TAU * u));
}

// --- Head and body sway (degrees): two slow sines of unrelated periods, so the motion never visibly repeats ----
const sway = (t, phase = 0) => ({
  head: 1.4 * Math.sin((TAU * t) / 5.3 + phase) + 0.6 * Math.sin((TAU * t) / 3.1 + phase * 1.7),
  torso: 0.7 * Math.sin((TAU * t) / 6.7 + phase * 0.6),
});

// --- Critically damped spring step: 0 → 1 with zero start speed and no overshoot ---------------------------
const SPRING_OMEGA = 9; // rad/s: ~0.5 s to settle
const springStep = (sec, omega = SPRING_OMEGA) => (sec <= 0 ? 0 : 1 - (1 + omega * sec) * Math.exp(-omega * sec));
// A gate that moves between 0 and 1 at the given frames ([frame, target], …), each change sprung.
function springGate(frame, fps, changes, initial = 0) {
  let v = initial;
  let prevTarget = initial;
  for (const [f, target] of changes) {
    v += (target - prevTarget) * springStep((frame - f) / fps);
    prevTarget = target;
  }
  return v;
}

// --- Mouth from loudness ------------------------------------------------------------------------------
// env: { fps, values } RMS envelope of the narration file (0-1, see src/audio.js). The narration starts after
// leadFrames and plays at `rate`. Silent stretches (below the floor) and frames outside the speaker's speech
// window give a closed mouth; with no narration at all the mouth stays closed.
const MOUTH_FLOOR = 0.06;
function envelopeAt(env, videoFrame, fps, leadFrames = 0, rate = 1) {
  if (!env || !env.values || !env.values.length) return 0;
  const sec = ((videoFrame - leadFrames) / fps) * (rate || 1);
  if (sec < 0) return 0;
  const x = sec * env.fps;
  const i = Math.floor(x);
  if (i >= env.values.length - 1) return i === env.values.length - 1 ? env.values[i] : 0;
  const f = x - i;
  return env.values[i] * (1 - f) + env.values[i + 1] * f;
}
function mouthOpen({ env, videoFrame, fps, leadFrames, rate, speaking }) {
  if (!speaking) return 0;
  const v = envelopeAt(env, videoFrame, fps, leadFrames, rate);
  return v <= MOUTH_FLOOR ? 0 : Math.min(1, (v - MOUTH_FLOOR) / (1 - MOUTH_FLOOR) * 1.25);
}

// --- Scene cycles: environment loops are whole cycles inside every scene -----------------------------------
// Every scene gets a whole number of cycles of about `periodSec`, so a loop ends exactly where the next scene
// starts: the motion is cyclic within the scene and continuous across the boundary (it never resets).
const cycleCache = new Map();
function cycleTable(timing, periodSec = 6) {
  const key = `${periodSec}|${timing.fps}|${timing.scenes.map((s) => `${s.startFrame}-${s.endFrame}`).join(',')}`;
  if (cycleCache.has(key)) return cycleCache.get(key);
  const P = periodSec * timing.fps;
  const rows = timing.scenes.map((s, i) => {
    const end = i < timing.scenes.length - 1 ? timing.scenes[i + 1].startFrame : s.endFrame;
    const len = Math.max(1, end - s.startFrame);
    const cycles = Math.max(1, Math.round(len / P));
    return { start: s.startFrame, end, frames: len / cycles };
  });
  if (cycleCache.size > 50) cycleCache.clear();
  const table = { rows, fps: timing.fps };
  cycleCache.set(key, table);
  return table;
}
// Phase (0-1, wrapping) at a frame
function cyclePhase(frame, table) {
  const rows = table.rows;
  let r = rows[0];
  for (const x of rows) if (frame >= x.start) r = x;
  const u = (frame - r.start) / r.frames;
  return u - Math.floor(u);
}

// --- Parallax drift: background 0.2x, middle 0.5x, foreground 1x -------------------------------------------
const PARALLAX = { bg: 0.2, mid: 0.5, fg: 1 };
const DRIFT_PX = 18; // foreground amplitude at 1080 px width (scaled by the stage unit)
function bandOf(layer, zc = 2.4) {
  if (layer.sky || layer.d >= 8) return 'bg';
  if (layer.d > zc) return 'mid';
  return 'fg';
}
const driftAt = (frame, table, band, unit = 1) => PARALLAX[band] * DRIFT_PX * unit * Math.sin(TAU * cyclePhase(frame, table));

// --- Light flicker: candles / lamps of warm or dim places flicker slowly ------------------------------------
// Integer harmonics of the scene cycle: cyclic in the scene, continuous across scenes.
const FLICKER_LIGHTING = new Set(['sıcak', 'loş']);
function flickerAt(frame, table, lighting) {
  if (!FLICKER_LIGHTING.has(lighting)) return 1;
  const ph = TAU * cyclePhase(frame, table);
  return 1 + 0.07 * Math.sin(ph * 3) + 0.035 * Math.sin(ph * 7 + 1.3) + 0.02 * Math.sin(ph * 11 + 0.4);
}

// --- Particles: at most 60 per scene ----------------------------------------------------------------------
const MAX_PARTICLES = 60;
// counts of the particle layers of a scene → counts scaled down so their sum is at most MAX_PARTICLES
function capParticles(counts, max = MAX_PARTICLES) {
  const total = counts.reduce((a, b) => a + b, 0);
  if (total <= max) return counts.slice();
  const k = max / total;
  const out = counts.map((c) => Math.floor(c * k));
  return out;
}

module.exports = {
  TAU, rng, BREATH, breathScale, BLINK, blinkSchedule, blinkAt, sway, SPRING_OMEGA, springStep, springGate,
  MOUTH_FLOOR, envelopeAt, mouthOpen, cycleTable, cyclePhase, PARALLAX, DRIFT_PX, bandOf, driftAt,
  FLICKER_LIGHTING, flickerAt, MAX_PARTICLES, capParticles,
};
