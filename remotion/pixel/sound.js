// Sound of the pixel videos: synthesised effects on the scenes' own cues plus a chiptune score that fills the video
// exactly (so it loops). No samples, no licence. Input: { frames, fps, cues: [[second, name]], turn: second, dunya, seed }.
const { hash } = require('./raster');

const SR = 44100, TAU = Math.PI * 2;
const MUSIC = 0.62, EFFECTS = 0.8; // balance of the two buses

// Chords per world (bass first): dark part and bright part. Same functions everywhere, own key and tempo feel.
const KEYS = { anatomi: 0, tarih: -2, uzay: 3, geometri: 2 };
const DARK = [[45, 57, 60, 64], [45, 57, 60, 64], [41, 57, 60, 65], [40, 56, 59, 64]], CALM = [[45, 57, 60, 64], [43, 55, 59, 62]];
const BRIGHT = [[48, 60, 64, 67], [43, 59, 62, 67], [45, 60, 64, 69], [41, 60, 65, 69]];
// Melodies as [step, note, length in steps]; every list belongs to the chord at the same position
const TUNES = {
  dark: [
    [[], [[0, 76, 3], [3, 75, 1], [4, 76, 4], [10, 72, 2], [12, 71, 4]], [], [[0, 76, 2], [2, 77, 2], [4, 76, 2], [6, 74, 2], [8, 71, 8]]],
    [[[0, 69, 4], [6, 72, 2], [8, 76, 6]], [], [[0, 77, 4], [6, 76, 2], [8, 72, 6]], [[0, 71, 6], [8, 68, 8]]],
  ],
  calm: [[[0, 69, 8], [8, 72, 8]], [[0, 71, 6], [6, 74, 2], [8, 79, 8]]],
  bright: [
    [[[0, 79, 3], [3, 76, 3], [6, 79, 2], [8, 84, 6], [14, 83, 2]], [[0, 83, 3], [3, 79, 3], [6, 81, 2], [8, 79, 4], [12, 74, 4]], [[0, 76, 3], [3, 81, 3], [6, 83, 2], [8, 84, 4], [12, 88, 4]], [[0, 86, 3], [3, 84, 3], [6, 81, 2], [8, 77, 4], [12, 81, 4]]],
    [[[0, 72, 2], [2, 76, 2], [4, 79, 4], [8, 84, 4], [12, 79, 4]], [[0, 74, 2], [2, 79, 2], [4, 83, 6], [12, 86, 4]], [[0, 88, 4], [4, 84, 4], [8, 81, 6], [14, 83, 2]], [[0, 84, 4], [6, 81, 2], [8, 77, 4], [12, 79, 4]]],
    [[[0, 88, 3], [3, 86, 3], [6, 84, 2], [8, 79, 8]], [[0, 86, 3], [3, 83, 3], [6, 79, 2], [8, 74, 4], [12, 79, 4]], [[0, 84, 4], [4, 81, 4], [8, 76, 4], [12, 81, 4]], [[0, 77, 2], [2, 81, 2], [4, 84, 4], [8, 86, 8]]],
  ],
};

function mixAudio({ frames, fps = 30, cues = [], turn = null, dunya = 'anatomi', seed = 1, music = true, effects = true }) {
  const N = Math.round((frames / fps) * SR), L = new Float32Array(N), Rr = new Float32Array(N), mL = new Float32Array(N), mR = new Float32Array(N);
  let bus = [L, Rr], r0 = 7;
  const rnd = () => { r0 = (Math.imul(r0, 1664525) + 1013904223) | 0; return (r0 >>> 0) / 2147483648 - 1; };
  // fn(t, p): t seconds from the start, p 0..1; pan -1..1
  const add = (start, dur, gain, fn, pan = 0) => {
    const s = Math.round(start * SR), n = Math.round(dur * SR);
    for (let i = 0; i < n && s + i < N; i++) { if (s + i < 0) continue; const v = fn(i / SR, i / n) * gain * Math.min(1, i / 90, (n - i) / 200); bus[0][s + i] += v * (1 - Math.max(0, pan)); bus[1][s + i] += v * (1 + Math.min(0, pan)); }
  };
  const sweep = (f0, f1, shape = Math.sin) => { let ph = 0; return (p) => { ph += (TAU * f0 * (f1 / f0) ** p) / SR; return shape(ph); }; };
  const square = (x) => (Math.sin(x) > 0 ? 0.5 : -0.5), tri = (x) => Math.asin(Math.sin(x)) * 0.6366;
  const lp = (k) => { let y = 0; return (x, kk = k) => (y += kk * (x - y)); };
  const whoosh = (t, d, g, pan = 0) => { const f = lp(0.1); add(t, d, g, (_, p) => f(rnd(), 0.02 + 0.25 * p) * Math.sin(p * Math.PI) ** 1.5, pan); };
  const thud = (t, g) => { const s = sweep(150, 38), f = lp(0.2); add(t, 0.5, g, (x, p) => s(p) * Math.exp(-x * 9) + f(rnd()) * 0.9 * Math.exp(-x * 28)); };
  const crack = (t, g, pan = 0) => add(t, 0.09, g, (x) => rnd() * Math.exp(-x * 75) + Math.sin(TAU * 1900 * x) * 0.35 * Math.exp(-x * 110), pan);
  const beep = (t, hz, d, g, sh = square) => add(t, d, g, (x) => sh(TAU * hz * x) * Math.exp((-x * 4) / d));
  const boom = (t, g) => { const s = sweep(110, 26), f = lp(0.09); add(t, 1.4, g, (x, p) => s(p) * Math.exp(-x * 3.2) + f(rnd()) * 1.8 * Math.exp(-x * 4)); crack(t, g * 0.7); };
  const rumble = (t, d, g) => { const f = lp(0.02); add(t, d, g, (x, p) => f(rnd()) * 5 * Math.sin(p * Math.PI) ** 0.7); };
  const chime = (t, notes, g, gap = 0.08) => notes.forEach((n, i) => beep(t + i * gap, n, i === notes.length - 1 ? 0.6 : 0.2, g, tri));

  const FX = {
    gecis: (t) => whoosh(t, 0.42, 0.75), gum: (t) => thud(t, 1), catirti: (t) => { [0, 0.025, 0.06, 0.1].forEach((o, k) => crack(t + o, 0.75 - k * 0.14, k % 2 ? 0.4 : -0.4)); }, vurus: (t) => { thud(t, 0.7); beep(t, 784, 0.2, 0.12, tri); },
    patlama: (t) => boom(t, 1.1), gurultu: (t) => rumble(t, 1.5, 0.8), top: (t) => { boom(t, 0.95); whoosh(t + 0.08, 0.35, 0.5); }, tas: (t) => { thud(t, 0.45); crack(t + 0.02, 0.35); }, kazma: (t) => { crack(t, 0.5); thud(t + 0.02, 0.35); },
    yukselen: (t) => { const s = sweep(70, 420, tri), f = lp(0.12); add(t, 1.1, 0.26, (x, p) => (s(p) * 0.6 + f(rnd()) * 0.8) * p * p); }, tik: (t) => beep(t, 1250, 0.05, 0.16, tri), bip: (t) => beep(t, 1180, 0.09, 0.11, Math.sin), daktilo: (t) => { for (let i = 0; i < 7; i++) crack(t + i * 0.055, 0.2); },
    parilti: (t) => chime(t, [1047, 1319, 1568, 2093], 0.1, 0.06), zafer: (t) => chime(t, [523, 659, 784, 1047], 0.2, 0.1), uyari: (t) => { beep(t, 660, 0.14, 0.16); beep(t + 0.18, 520, 0.2, 0.16); }, nabiz: (t) => [0, 0.17].forEach((o, i) => { const s = sweep(78, 40); add(t + o, 0.2, i ? 0.4 : 0.6, (x, p) => s(p) * Math.exp(-x * 14)); }),
    damla: (t, i) => { const s = sweep(280 + hash(i, 5) * 200, 760); add(t, 0.08, 0.2, (x, p) => s(p) * (1 - p)); }, hucre: (t, i) => { for (let k = 0; k < 3; k++) { const s = sweep(460 + hash(i, k) * 260, 980); add(t + k * 0.09, 0.06, 0.12, (x, p) => s(p) * (1 - p), hash(i, k, 2) - 0.5); } }, tarama: (t) => { const s = sweep(240, 1500); add(t, 0.55, 0.16, (x, p) => s(p) * (0.6 + 0.4 * Math.sin(x * 260))); },
    atlama: (t) => { [0, 0.07, 0.14].forEach((o, i) => beep(t + o, 620 * 1.26 ** i, 0.09, 0.13)); whoosh(t - 0.1, 0.4, 0.35); }, acilma: (t) => { const f = lp(0.25); add(t, 0.7, 0.3, (x) => f(rnd()) * (Math.sin(x * 70) > 0.2 ? 0.9 : 0.1)); }, derin: (t) => add(t, 2.2, 0.3, (x, p) => (Math.sin(TAU * 46 * x) + 0.5 * Math.sin(TAU * 69.4 * x)) * Math.sin(p * Math.PI)),
    ruzgar: (t) => { const f = lp(0.05); add(t, 1.6, 0.9, (x, p) => f(rnd(), 0.03 + 0.05 * (1 + Math.sin(x * 4))) * Math.sin(p * Math.PI)); }, dalga: (t) => { const f = lp(0.05); add(t, 1.5, 0.8, (x, p) => f(rnd(), 0.015 + 0.08 * p) * Math.sin(p * Math.PI) ** 2); }, ates: (t) => { const f = lp(0.12); add(t, 1.3, 0.4, (x, p) => (f(rnd()) + (hash(Math.floor(x * 90), 4) > 0.9 ? rnd() * 0.7 : 0)) * Math.sin(p * Math.PI) ** 0.4); },
    kilic: (t, i) => { add(t, 0.22, 0.16, (x) => (Math.sin(TAU * (2300 + 300 * hash(i, 1)) * x) + Math.sin(TAU * 3170 * x) * 0.6) * Math.exp(-x * 20)); crack(t, 0.3); }, adim: (t) => { thud(t, 0.3); thud(t + 0.25, 0.22); }, vizilti: (t) => { const s = sweep(210, 250, square); add(t, 0.8, 0.16, (x, p) => s(p) * (0.7 + 0.3 * Math.sin(x * 180)) * Math.sin(p * Math.PI)); },
    // Organs: heart sounds (lub-dub), monitor flat line, defibrillator, nerve signal, gurgle, swallow, sizzle, hungry growl
    kalp: (t) => [[0, 88, 40, 0.75, 0.2], [0.26, 112, 58, 0.5, 0.14]].forEach(([o, a, z, g, d]) => { const s = sweep(a, z), f = lp(0.05); add(t + o, d, g, (x, p) => (s(p) + f(rnd()) * 0.8) * Math.exp(-x * 14)); }),
    duz_cizgi: (t) => add(t, 2.6, 0.09, (x) => Math.sin(TAU * 940 * x)), sok: (t) => { const f = lp(0.5); thud(t, 1); add(t, 0.45, 0.5, (x) => f(rnd()) * (Math.sin(x * 380) > 0 ? 1 : 0.1) * Math.exp(-x * 7)); },
    elektrik: (t, i) => { const s = sweep(1500 + hash(i, 3) * 500, 420, square); add(t, 0.16, 0.13, (x, p) => s(p) * (Math.sin(x * 700) > -0.2 ? 1 : 0.2) * (1 - p), hash(i, 4) - 0.5); beep(t + 0.05, 1760, 0.12, 0.06, tri); },
    fokurtu: (t, i) => { for (let k = 0; k < 7; k++) { const s = sweep(120 + hash(i, k, 6) * 150, 330 + hash(k, i, 7) * 200); add(t + k * 0.1 + hash(i, k, 8) * 0.06, 0.09, 0.24, (x, p) => s(p) * Math.sin(p * Math.PI), hash(k, i, 9) - 0.5); } },
    yutma: (t) => { const s = sweep(240, 90), u = sweep(130, 300); add(t, 0.16, 0.45, (x, p) => s(p) * Math.sin(p * Math.PI)); add(t + 0.17, 0.12, 0.35, (x, p) => u(p) * Math.sin(p * Math.PI)); },
    cizirti: (t) => { let last = 0; add(t, 0.9, 0.3, (x, p) => { const v = rnd(), o = v - last; last = v; return o * (0.5 + 0.5 * Math.sin(x * 61)) * Math.sin(p * Math.PI); }); },
    gurultu_mide: (t) => { const s = sweep(95, 58, tri), f = lp(0.08); add(t, 1.1, 0.6, (x, p) => (s(p) * (0.55 + 0.45 * Math.sin(x * 52 + 3 * Math.sin(x * 9))) + f(rnd()) * 0.5) * Math.sin(p * Math.PI)); },
    geri: (t) => { const a = sweep(300, 2600, square), f = lp(0.35); add(t, 0.6, 0.2, (x, p) => a(p) * 0.55 + f(rnd()) * (Math.sin(x * 95) > 0 ? 0.9 : 0.25)); }, geri_uzun: (t) => { const a = sweep(240, 2800, square), f = lp(0.35); add(t, 1.2, 0.2, (x, p) => a(p) * 0.55 + f(rnd()) * (Math.sin(x * 95) > 0 ? 0.9 : 0.25)); },
  };
  if (effects) cues.forEach(([t, name], i) => FX[name]?.(t, i));

  if (music) {
    bus = [mL, mR];
    const total = frames / fps, bars = Math.max(2, Math.round(total / 2.5)), BAR = total / bars, S = BAR / 16, key = (KEYS[dunya] || 0) + (seed % 3) - 1;
    const bright = Math.min(bars, Math.max(1, Math.round((turn ?? total / 2) / BAR))), calmFrom = Math.max(1, bright - 2);
    const midi = (n) => 440 * 2 ** ((n + key - 69) / 12);
    const pulse = (duty) => (x) => ((((x / TAU) % 1) + 1) % 1 < duty ? 0.5 : -0.5);
    const note = (t, n, d, g, { duty = 0.25, cut = 0.35, pan = 0, vib = 0, decay = 2.2 } = {}) => { const w = pulse(duty), f = lp(cut), hz = midi(n); add(t, d, g, (x) => f(w(TAU * hz * x + vib * Math.sin(x * 34) * Math.min(1, x * 5)) + 0.6 * w(TAU * hz * 1.004 * x)) * Math.exp((-x * decay) / d), pan); };
    const lead = (t, n, d, g) => { note(t, n, d, g, { duty: 0.5, cut: 0.3, vib: 0.5, decay: 1.3 }); note(t + S * 3, n, d, g * 0.32, { duty: 0.5, cut: 0.16, pan: 0.6, decay: 1.6 }); }; // with echo
    const bass = (t, n, d, g) => { const f = lp(0.12), hz = midi(n); add(t, d, g, (x) => (tri(TAU * hz * x) + 0.5 * f(square(TAU * hz * x))) * Math.exp((-x * 1.4) / d)); };
    const pad = (t, notes, d, g) => notes.forEach((n, i) => { const f = lp(0.05), hz = midi(n); add(t, d, g, (x, p) => f(square(TAU * hz * x) + square(TAU * hz * 1.006 * x)) * Math.min(1, x * 3, (1 - p) * 5), i - 1 ? (i - 1) * 0.5 : 0); });
    const kick = (t, g = 0.75) => { const k = sweep(170, 42); add(t, 0.24, g, (x, p) => k(p ** 0.5) * Math.exp(-x * 13)); };
    const snare = (t, g = 0.3) => { const f = lp(0.55); add(t, 0.17, g, (x) => f(rnd()) * Math.exp(-x * 22) + Math.sin(TAU * 190 * x) * 0.5 * Math.exp(-x * 30)); };
    const hat = (t, g = 0.09, d = 0.045) => { let last = 0; add(t, d, g, (x) => { const v = rnd(), o = v - last; last = v; return o * Math.exp((-x * 4) / d); }, 0.25); };
    const tuneD = TUNES.dark[seed % 2], airy = dunya === 'uzay';
    for (let b = 0; b < bars; b++) {
      const t0 = b * BAR, part = b >= bright ? 'bright' : b >= calmFrom ? 'calm' : 'dark', i0 = part === 'bright' ? b - bright : part === 'calm' ? b - calmFrom : b;
      const c = (part === 'bright' ? BRIGHT : part === 'calm' ? CALM : DARK)[i0 % (part === 'calm' ? 2 : 4)], tense = part === 'dark', calm = part === 'calm';
      const tune = part === 'bright' ? TUNES.bright[(seed + (i0 >> 2)) % 3][i0 % 4] : calm ? TUNES.calm[i0 % 2] : tuneD[i0 % 4];
      pad(t0, c.slice(1), BAR, (calm ? 0.2 : 0.13) * (airy ? 1.4 : 1));
      for (let i = 0; i < 16; i++) {
        const t = t0 + i * S;
        if (tense ? i % 2 === 0 : calm ? i % 8 === 0 : [0, 3, 6, 8, 11, 14].includes(i)) bass(t, c[0] + (!tense && !calm && i === 14 ? 12 : 0), S * (calm ? 7 : tense ? 1.7 : 2.4), 0.5);
        const up = [1, 2, 3, 2][i % 4], oct = i % 8 > 3 ? 12 : 0;
        if (!tense || i % 2) note(t, c[up] + 12 + (calm ? 0 : oct), S * (airy ? 2.6 : 1.6), calm ? 0.11 : 0.09, { duty: 0.125, pan: i % 2 ? 0.5 : -0.5 });
        if (calm ? i === 0 || i === 10 : tense ? i % 8 === 0 || i === 6 : dunya === 'tarih' ? [0, 6, 8, 14].includes(i) : i % 4 === 0) kick(t);
        if (calm ? i === 8 : i % 8 === 4) snare(t);
        if (!calm || i % 4 === 2) hat(t, i % 4 === 2 ? 0.14 : 0.07, i % 4 === 2 ? 0.08 : 0.04);
      }
      if (b === bright - 1 || b === bars - 1) [12, 13, 14, 15].forEach((i, k) => snare(t0 + i * S, 0.18 + k * 0.05)); // fill into the next part
      tune.forEach(([i, n, d]) => lead(t0 + i * S, n, d * S * 1.05, calm ? 0.15 : 0.19));
    }
  }
  // The music steps back while an effect is loud
  let env = 0, peak = 0;
  for (let i = 0; i < N; i++) {
    env = Math.max(Math.abs(L[i]) + Math.abs(Rr[i]), env * 0.99985);
    const g = MUSIC / (1 + 0.9 * Math.min(2, env));
    L[i] = Math.tanh((L[i] * EFFECTS + mL[i] * g) * 1.5); Rr[i] = Math.tanh((Rr[i] * EFFECTS + mR[i] * g) * 1.5);
    peak = Math.max(peak, Math.abs(L[i]), Math.abs(Rr[i]));
  }
  return { L, R: Rr, peak };
}

// 16-bit stereo WAV, highest sample at -1.5 dB
function wav(opts) {
  const { L, R, peak } = mixAudio(opts), N = L.length, buf = Buffer.alloc(44 + N * 4), k = peak > 0.02 ? (0.84 * 32767) / peak : 0;
  buf.write('RIFF', 0); buf.writeUInt32LE(36 + N * 4, 4); buf.write('WAVEfmt ', 8); buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(2, 22);
  buf.writeUInt32LE(SR, 24); buf.writeUInt32LE(SR * 4, 28); buf.writeUInt16LE(4, 32); buf.writeUInt16LE(16, 34); buf.write('data', 36); buf.writeUInt32LE(N * 4, 40);
  for (let i = 0; i < N; i++) { buf.writeInt16LE(Math.round(L[i] * k), 44 + i * 4); buf.writeInt16LE(Math.round(R[i] * k), 46 + i * 4); }
  return buf;
}
const CUES = ['gecis', 'gum', 'catirti', 'vurus', 'patlama', 'gurultu', 'top', 'tas', 'kazma', 'yukselen', 'tik', 'bip', 'daktilo', 'parilti', 'zafer', 'uyari', 'nabiz', 'damla', 'hucre', 'tarama', 'atlama', 'acilma', 'derin', 'ruzgar', 'dalga', 'ates', 'kilic', 'adim', 'vizilti', 'kalp', 'duz_cizgi', 'sok', 'elektrik', 'fokurtu', 'yutma', 'cizirti', 'gurultu_mide', 'geri', 'geri_uzun'];

module.exports = { mixAudio, wav, SR, CUES };
