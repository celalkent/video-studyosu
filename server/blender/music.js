// Procedural background music: a slow ambient pad (drone + Phrygian-dominant chord tones with
// soft attack, slow tremolo and a gentle filtered pluck), written as a 16-bit stereo WAV.
// Deterministic for the same options, so the file is cached by its parameters.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const NOTE = { C: 0, 'C#': 1, D: 2, 'D#': 3, E: 4, F: 5, 'F#': 6, G: 7, 'G#': 8, A: 9, 'A#': 10, B: 11 };
const freq = (semitonesFromA4) => 440 * 2 ** (semitonesFromA4 / 12);

function writeWav(file, left, right, rate) {
  const n = left.length;
  const buf = Buffer.alloc(44 + n * 4);
  buf.write('RIFF', 0); buf.writeUInt32LE(36 + n * 4, 4); buf.write('WAVE', 8);
  buf.write('fmt ', 12); buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(2, 22);
  buf.writeUInt32LE(rate, 24); buf.writeUInt32LE(rate * 4, 28); buf.writeUInt16LE(4, 32); buf.writeUInt16LE(16, 34);
  buf.write('data', 36); buf.writeUInt32LE(n * 4, 40);
  for (let i = 0; i < n; i++) {
    buf.writeInt16LE(Math.max(-32767, Math.min(32767, Math.round(left[i] * 32767))), 44 + i * 4);
    buf.writeInt16LE(Math.max(-32767, Math.min(32767, Math.round(right[i] * 32767))), 46 + i * 4);
  }
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, buf);
}

/** Returns the WAV path (cached in dir). */
function ambientPad({ seconds = 8, root = 'D', rate = 44100, dir }) {
  const key = crypto.createHash('sha1').update(JSON.stringify({ v: 2, seconds, root, rate })).digest('hex').slice(0, 12);
  const file = path.join(dir, `ambient-${key}.wav`);
  if (fs.existsSync(file) && fs.statSync(file).size > 1000) return file;
  const n = Math.round(seconds * rate);
  const L = new Float32Array(n);
  const R = new Float32Array(n);
  const r = NOTE[root] - 9 - 24; // root two octaves below A4's octave
  // Phrygian dominant colour: root, minor 2nd, major 3rd, 5th
  const pad = [0, 7, 12, 16, 19].map((s) => freq(r + s));
  const pluckNotes = [12, 13, 16, 19, 20, 24, 19, 16].map((s) => freq(r + 12 + s));
  const pluckEvery = 1.1;
  for (let i = 0; i < n; i++) {
    const t = i / rate;
    let l = 0;
    let rr = 0;
    // drone + pad, slightly detuned per channel for width
    pad.forEach((f, k) => {
      const amp = (k === 0 ? 0.22 : 0.09) * (0.75 + 0.25 * Math.sin(t * 0.7 + k));
      l += amp * Math.sin(2 * Math.PI * f * 0.999 * t + k);
      rr += amp * Math.sin(2 * Math.PI * f * 1.001 * t + k * 1.3);
    });
    // soft plucks (oud-like: decaying tone with a little 2nd harmonic)
    const idx = Math.floor(t / pluckEvery);
    const tp = t - idx * pluckEvery;
    const pf = pluckNotes[idx % pluckNotes.length];
    const env = Math.exp(-tp * 3.2) * Math.min(1, tp * 60);
    const pluck = env * (0.16 * Math.sin(2 * Math.PI * pf * tp) + 0.05 * Math.sin(4 * Math.PI * pf * tp));
    const pan = idx % 2 ? 0.65 : 0.35;
    l += pluck * (1 - pan);
    rr += pluck * pan;
    const fade = Math.min(1, t / 1.5, (seconds - t) / 1.5);
    L[i] = l * 0.55 * fade;
    R[i] = rr * 0.55 * fade;
  }
  writeWav(file, L, R, rate);
  return file;
}

module.exports = { ambientPad, writeWav };
