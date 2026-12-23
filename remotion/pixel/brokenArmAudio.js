// Sound for brokenArm.js: synthesised effects on the storyboard's own frames plus a soft chiptune bed. No samples, no licence.
const fs = require('fs');
const { SHOTS, TOTAL, FPS, HIT, BREAK } = require('./brokenArm');
const { hash } = require('./raster');

const SR = 44100, N = Math.round((TOTAL / FPS) * SR), at = Object.fromEntries(SHOTS.map(([n, f]) => [n, f / FPS]));
const TAU = Math.PI * 2;
const MUSIC = 0.62, EFFECTS = 0.8; // balance of the two buses

function mixAudio() {
  const L = new Float32Array(N), Rr = new Float32Array(N), mL = new Float32Array(N), mR = new Float32Array(N);
  let bus = [L, Rr]; // effects first, then the music bus
  let seed = 7;
  const rnd = () => { seed = (Math.imul(seed, 1664525) + 1013904223) | 0; return (seed >>> 0) / 2147483648 - 1; };
  // fn(t, p): t seconds from the start, p 0..1; pan -1..1
  const add = (start, dur, gain, fn, pan = 0) => {
    const s = Math.round(start * SR), n = Math.round(dur * SR);
    for (let i = 0; i < n && s + i < N; i++) { if (s + i < 0) continue; const v = fn(i / SR, i / n) * gain * Math.min(1, i / 90, (n - i) / 200); bus[0][s + i] += v * (1 - Math.max(0, pan)); bus[1][s + i] += v * (1 + Math.min(0, pan)); }
  };
  const sweep = (f0, f1, shape = Math.sin) => { let ph = 0; return (p) => { ph += (TAU * f0 * (f1 / f0) ** p) / SR; return shape(ph); }; };
  const square = (x) => (Math.sin(x) > 0 ? 1 : -1) * 0.5, tri = (x) => Math.asin(Math.sin(x)) * 0.6366;
  const lp = (k) => { let y = 0; return (x, kk = k) => (y += kk * (x - y)); };

  const whoosh = (t, d, g, pan) => { const f = lp(0.1); add(t, d, g, (_, p) => f(rnd(), 0.02 + 0.25 * p) * Math.sin(p * Math.PI) ** 1.5, pan); };
  const thud = (t, g) => { const s = sweep(150, 38), f = lp(0.2); add(t, 0.5, g, (x, p) => s(p) * Math.exp(-x * 9) + f(rnd()) * 0.9 * Math.exp(-x * 28)); };
  const crack = (t, g, pan) => add(t, 0.09, g, (x) => rnd() * Math.exp(-x * 75) + Math.sin(TAU * 1900 * x) * 0.35 * Math.exp(-x * 110), pan);
  const beep = (t, hz, d, g, sh = square) => add(t, d, g, (x) => sh(TAU * hz * x) * Math.exp((-x * 4) / d));
  const rewind = (t, d) => { const a = sweep(300, 2600, square), f = lp(0.35); add(t, d, 0.2, (x, p) => a(p + 0.12 * Math.sin(x * 70)) * 0.55 + f(rnd()) * (Math.sin(x * 95) > 0 ? 0.9 : 0.25)); };
  const beat = (t, g) => [0, 0.17].forEach((o, i) => { const s = sweep(78, 40); add(t + o, 0.2, g * (i ? 0.65 : 1), (x, p) => s(p) * Math.exp(-x * 14)); });
  const skip = (t) => { [0, 0.07, 0.14].forEach((o, i) => beep(t + o, 620 * 1.26 ** i, 0.09, 0.13)); whoosh(t - 0.12, 0.4, 0.3); };

  // Fall, hit, rewind
  whoosh(0, HIT / FPS, 1.1);
  thud(HIT / FPS, 1); crack(HIT / FPS + 0.01, 0.9); crack(HIT / FPS + 0.05, 0.6, 0.4);
  for (let i = 0; i < 6; i++) beep(0.8 + i * 0.09, 300 - i * 18, 0.04, 0.05, tri);
  rewind(at.replay, 0.6);
  // Slow motion: drone, heart, rising shock wave
  const d1 = lp(0.03); add(at.slow, at.xray - at.slow, 0.14, (x, p) => Math.sin(TAU * 46 * x) * 0.6 + Math.sin(TAU * 69.4 * x) * 0.25 + d1(rnd()) * 2 * (0.5 + 0.5 * Math.sin(x * 2)));
  for (let t = at.slow + 0.1; t < at.xray - 0.3; t += t < at.section + 3 ? 0.78 : 0.6) beat(t, 0.45);
  whoosh(at.section - 0.45, 0.55, 0.7);
  { const s = sweep(55, 320, tri), f = lp(0.12); add(at.section + 0.1, 1.4, 0.26, (x, p) => (s(p) * 0.6 + f(rnd()) * 0.8) * p); }
  for (let i = 0; i < 24; i++) crack(at.section + 1.4 + 1.5 * (i / 24) ** 0.7 + hash(i, 1) * 0.05, 0.18 + 0.4 * (i / 24) * hash(i, 2), hash(i, 3) * 1.4 - 0.7);
  const br = at.section + BREAK / FPS;
  { const s = sweep(120, 900); add(br - 0.5, 0.48, 0.22, (x, p) => s(p) * p * p); }
  thud(br, 1.15); [0, 0.018, 0.045, 0.09].forEach((o, i) => crack(br + o, 1.1 - i * 0.2, i % 2 ? 0.4 : -0.4));
  for (let i = 0; i < 16; i++) { const s = sweep(280 + hash(i, 5) * 240, 760, Math.sin); add(br + 0.7 + i * 0.125 + hash(i, 6) * 0.06, 0.07, 0.16, (x, p) => s(p) * (1 - p), hash(i, 7) - 0.5); }
  // X-ray
  { const s = sweep(240, 1500); add(at.xray, 0.55, 0.16, (x, p) => s(p) * (0.6 + 0.4 * Math.sin(x * 260))); }
  add(at.xray + 0.4, 2.5, 0.07, (x) => square(TAU * 100 * x) * 0.4 + Math.sin(TAU * 50 * x));
  for (let i = 0; i < 3; i++) beep(at.xray + 0.6 + i * 0.4, 1180, 0.08, 0.1, Math.sin);
  whoosh(at.xray + 1.35, 0.55, 0.6); [392, 370, 349].forEach((n, i) => beep(at.xray + 1.7 + i * 0.16, n, i === 2 ? 0.6 : 0.15, 0.17));
  // Bone set back, plaster
  { const s = sweep(90, 190, tri), f = lp(0.25); add(at.reduce + 0.5, 1, 0.3, (x, p) => s(p) * 0.5 + f(rnd()) * (Math.sin(x * 60) > 0.4 ? 0.8 : 0.05)); }
  thud(at.reduce + 46 / FPS, 0.7); crack(at.reduce + 46 / FPS, 0.7); beep(at.reduce + 1.75, 784, 0.25, 0.14, tri);
  for (let i = 0; i < 6; i++) whoosh(at.cast + 0.2 + i * 0.22, 0.24, 0.55, i % 2 ? 0.5 : -0.5);
  beep(at.cast + 1.62, 659, 0.14, 0.16, tri); beep(at.cast + 1.74, 988, 0.3, 0.16, tri);
  // Time jumps, cells, plaster off
  ['day3', 'week3', 'week6', 'year1'].forEach((n, k) => { skip(at[n]); for (let i = 0; i < 13; i++) { const s = sweep(420 + 90 * k + hash(i, k) * 260, 900 + 120 * k); add(at[n] + 0.4 + i * 0.13, 0.06, 0.09, (x, p) => s(p) * (1 - p), hash(i, k, 2) * 1.2 - 0.6); } });
  crack(at.week6 + 34 / FPS, 0.9); whoosh(at.week6 + 1.1, 0.35, 0.7);
  // Recovery jingle, rewind into the first frame
  [523, 659, 784, 1047].forEach((n, i) => beep(at.healed + i * 0.1, n, i === 3 ? 0.8 : 0.16, 0.2)); beep(at.healed + 0.3, 523, 0.8, 0.12, tri);
  rewind(at.loop, (TOTAL / FPS) - at.loop);

  // Music: 12 bars of 2.5 s fill the 30 s exactly, so the video loops without a seam.
  // Bars 0-3 tense minor (fall, break), 4-5 half time (X-ray, setting), 6-11 bright major (plaster at 15 s = bar 6).
  bus = [mL, mR];
  const midi = (n) => 440 * 2 ** ((n - 69) / 12), BAR = 2.5, S = BAR / 16;
  const pulse = (duty) => (x) => ((x / TAU) % 1 < duty ? 0.5 : -0.5);
  const note = (t, n, d, g, { duty = 0.25, cut = 0.35, pan = 0, vib = 0, decay = 2.2 } = {}) => {
    const w = pulse(duty), f = lp(cut), hz = midi(n);
    const voice = (x) => f(w(TAU * hz * x + vib * Math.sin(x * 34) * Math.min(1, x * 5)) + 0.6 * w(TAU * hz * 1.004 * x)) * Math.exp((-x * decay) / d);
    add(t, d, g, voice, pan);
  };
  const lead = (t, n, d, g) => { note(t, n, d, g, { duty: 0.5, cut: 0.3, vib: 0.5, decay: 1.3 }); note(t + S * 3, n, d, g * 0.32, { duty: 0.5, cut: 0.16, pan: 0.6, decay: 1.6 }); }; // with echo
  const bass = (t, n, d, g) => { const f = lp(0.12), hz = midi(n); add(t, d, g, (x) => (tri(TAU * hz * x) + 0.5 * f(square(TAU * hz * x))) * Math.exp((-x * 1.4) / d)); };
  const pad = (t, notes, d, g) => notes.forEach((n, i) => { const f = lp(0.05), hz = midi(n); add(t, d, g, (x, p) => f(square(TAU * hz * x) + square(TAU * hz * 1.006 * x)) * Math.min(1, x * 3, (1 - p) * 5), i - 1 ? (i - 1) * 0.5 : 0); });
  const kick = (t, g = 0.75) => { const k = sweep(170, 42); add(t, 0.24, g, (x, p) => k(p ** 0.5) * Math.exp(-x * 13)); };
  const snare = (t, g = 0.3) => { const f = lp(0.55); add(t, 0.17, g, (x) => f(rnd()) * Math.exp(-x * 22) + Math.sin(TAU * 190 * x) * 0.5 * Math.exp(-x * 30)); };
  const hat = (t, g = 0.09, d = 0.045) => { let last = 0; add(t, d, g, (x) => { const v = rnd(), o = v - last; last = v; return o * Math.exp((-x * 4) / d); }, 0.25); };

  const CH = [[45, 57, 60, 64], [45, 57, 60, 64], [41, 57, 60, 65], [40, 56, 59, 64], [45, 57, 60, 64], [43, 55, 59, 62],
    [48, 60, 64, 67], [43, 59, 62, 67], [45, 60, 64, 69], [41, 60, 65, 69], [48, 60, 64, 67], [43, 59, 62, 67]];
  // [step, note, length in steps]
  const TUNE = {
    1: [[0, 76, 3], [3, 75, 1], [4, 76, 4], [10, 72, 2], [12, 71, 4]], 3: [[0, 76, 2], [2, 77, 2], [4, 76, 2], [6, 74, 2], [8, 71, 8]],
    4: [[0, 69, 8], [8, 72, 8]], 5: [[0, 71, 6], [6, 74, 2], [8, 79, 8]],
    6: [[0, 79, 3], [3, 76, 3], [6, 79, 2], [8, 84, 6], [14, 83, 2]], 7: [[0, 83, 3], [3, 79, 3], [6, 81, 2], [8, 79, 4], [12, 74, 4]],
    8: [[0, 76, 3], [3, 81, 3], [6, 83, 2], [8, 84, 4], [12, 88, 4]], 9: [[0, 86, 3], [3, 84, 3], [6, 81, 2], [8, 77, 4], [12, 81, 4]],
    10: [[0, 79, 2], [2, 84, 2], [4, 88, 4], [8, 91, 6], [14, 88, 2]], 11: [[0, 86, 3], [3, 83, 3], [6, 79, 2], [8, 83, 2], [10, 79, 2], [12, 76, 4]],
  };
  CH.forEach((c, b) => {
    const t0 = b * BAR, tense = b < 4, calm = b === 4 || b === 5;
    pad(t0, c.slice(1), BAR, calm ? 0.2 : 0.13);
    for (let i = 0; i < 16; i++) {
      const t = t0 + i * S;
      if (tense ? i % 2 === 0 : calm ? i % 8 === 0 : [0, 3, 6, 8, 11, 14].includes(i)) bass(t, c[0] - (tense ? 0 : i === 14 ? -12 : 0), S * (calm ? 7 : tense ? 1.7 : 2.4), 0.5);
      const up = [1, 2, 3, 2][i % 4], oct = i % 8 > 3 ? 12 : 0;
      if (!tense || i % 2) note(t, c[up] + 12 + (calm ? 0 : oct), S * 1.6, calm ? 0.11 : 0.09, { duty: 0.125, pan: i % 2 ? 0.5 : -0.5 });
      if (calm ? i === 0 || i === 10 : tense ? i % 8 === 0 || i === 6 : i % 4 === 0) kick(t);
      if (calm ? i === 8 : i % 8 === 4) snare(t);
      if (!calm || i % 4 === 2) hat(t, i % 4 === 2 ? 0.14 : 0.07, i % 4 === 2 ? 0.08 : 0.04);
    }
    if (b === 5 || b === 11) [12, 13, 14, 15].forEach((i, k) => snare(t0 + i * S, 0.18 + k * 0.05)); // fill into the next part
    (TUNE[b] || []).forEach(([i, n, d]) => lead(t0 + i * S, n, d * S * 1.05, calm ? 0.15 : 0.19));
  });
  // The music steps back while an effect is loud
  let env = 0;
  for (let i = 0; i < N; i++) {
    env = Math.max(Math.abs(L[i]) + Math.abs(Rr[i]), env * 0.99985);
    const g = MUSIC / (1 + 0.9 * Math.min(2, env));
    L[i] = L[i] * EFFECTS + mL[i] * g; Rr[i] = Rr[i] * EFFECTS + mR[i] * g;
  }
  return [L, Rr, mL, mR];
}

// 16-bit stereo WAV, normalised to -1.5 dB with a soft knee
function writeAudio(file) {
  const [L, Rr] = mixAudio(), buf = Buffer.alloc(44 + N * 4);
  let peak = 0;
  for (const ch of [L, Rr]) for (let i = 0; i < N; i++) { ch[i] = Math.tanh(ch[i] * 1.5); peak = Math.max(peak, Math.abs(ch[i])); }
  buf.write('RIFF', 0); buf.writeUInt32LE(36 + N * 4, 4); buf.write('WAVEfmt ', 8); buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(2, 22);
  buf.writeUInt32LE(SR, 24); buf.writeUInt32LE(SR * 4, 28); buf.writeUInt16LE(4, 32); buf.writeUInt16LE(16, 34); buf.write('data', 36); buf.writeUInt32LE(N * 4, 40);
  const k = (0.84 * 32767) / (peak || 1);
  for (let i = 0; i < N; i++) { buf.writeInt16LE(Math.round(L[i] * k), 44 + i * 4); buf.writeInt16LE(Math.round(Rr[i] * k), 46 + i * 4); }
  fs.writeFileSync(file, buf);
  return file;
}

module.exports = { mixAudio, writeAudio, SR };
