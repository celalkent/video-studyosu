// Sound for brokenArm.js: synthesised effects on the storyboard's own frames plus a soft chiptune bed. No samples, no licence.
const fs = require('fs');
const { SHOTS, TOTAL, FPS, HIT, BREAK } = require('./brokenArm');
const { hash } = require('./raster');

const SR = 44100, N = Math.round((TOTAL / FPS) * SR), at = Object.fromEntries(SHOTS.map(([n, f]) => [n, f / FPS]));
const TAU = Math.PI * 2;

function mixAudio() {
  const L = new Float32Array(N), Rr = new Float32Array(N);
  let seed = 7;
  const rnd = () => { seed = (Math.imul(seed, 1664525) + 1013904223) | 0; return (seed >>> 0) / 2147483648 - 1; };
  // fn(t, p): t seconds from the start, p 0..1; pan -1..1
  const add = (start, dur, gain, fn, pan = 0) => {
    const s = Math.round(start * SR), n = Math.round(dur * SR);
    for (let i = 0; i < n && s + i < N; i++) { if (s + i < 0) continue; const v = fn(i / SR, i / n) * gain * Math.min(1, i / 90, (n - i) / 200); L[s + i] += v * (1 - Math.max(0, pan)); Rr[s + i] += v * (1 + Math.min(0, pan)); }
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

  // Music bed: minor while broken, major once the plaster is on
  const midi = (n) => 440 * 2 ** ((n - 69) / 12), step = 0.15;
  const minor = [[45, 60, 64, 69], [41, 60, 65, 69], [38, 57, 62, 65], [40, 59, 64, 68]], major = [[48, 64, 67, 72], [43, 62, 67, 71], [45, 60, 64, 69], [41, 60, 65, 69]];
  for (let i = 0; ; i++) {
    const t = at.xray + i * step; if (t > at.loop - 0.1) break;
    const heals = t >= at.cast, c = (heals ? major : minor)[(i >> 3) % 4], g = heals ? 0.17 : 0.12;
    beep(t, midi(c[1 + (i % 3)] + (i % 8 === 7 ? 12 : 0)), step * 1.5, g);
    if (i % 4 === 0) beep(t, midi(c[0]), step * 3.4, 0.4, tri);
    if (heals && i % 4 === 2) add(t, 0.05, 0.1, (x) => rnd() * Math.exp(-x * 90));
  }
  return [L, Rr];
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
