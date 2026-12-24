// Tarih Tanığı'nın sesi: konuşma ve müzik yok. Sahnenin ortam sesleri aynı düzeye getirilir, kesmede kısa geçiş yapar; olay anında tek bir vuruş duyulur.
const fs = require('fs'), { execFileSync } = require('child_process'), { SR } = require('../remotion/pixel/sound');
const FADE = 0.35, LEVEL = { ana: 0.085, ikinci: 0.05, taban: 0.022 };

async function pcm(tag, seconds) {
  const { generateSfx } = require('../server/audio/sfx'), { ffmpegPath } = require('../server/audio/media'), file = await generateSfx(tag, seconds); if (!file) { console.warn(`[tanık] "${tag}" sesi bulunamadı; sahne o ses olmadan hazırlanır`); return null; }
  const b = execFileSync(ffmpegPath(), ['-v', 'error', '-i', file, '-ac', '1', '-ar', String(SR), '-c:a', 'pcm_s16le', '-f', 'wav', '-'], { windowsHide: true, maxBuffer: 1 << 26 }), o = b.indexOf('data') + 8; // paketteki ffmpeg ham ses (s16le) yazamıyor
  if (o < 44 || b.length <= o) throw new Error(`ses okunamadı: ${file}`); const out = new Float32Array((b.length - o) >> 1); for (let i = 0; i < out.length; i++) out[i] = b.readInt16LE(o + i * 2) / 32768; return out;
}
const rms = (a) => { let s = 0; for (const v of a) s += v * v; return Math.sqrt(s / Math.max(1, a.length)); };
// scenes: [{ from, sure, ortam, olay, olaySn }] (sn); sample(tag) → Float32Array | null. Dönüş: [L, R]
function mixScenes(scenes, sample) {
  const last = scenes[scenes.length - 1], N = Math.round((last.from + last.sure) * SR), L = new Float32Array(N), R = new Float32Array(N);
  const loop = (tag, level, from, sure, pan) => {
    const a = sample(tag); if (!a || !a.length) return; const g = level / Math.max(0.004, rms(a)), i0 = Math.round((from - FADE / 2) * SR), n = Math.round((sure + FADE) * SR), x = Math.min(Math.round(0.4 * SR), a.length >> 2), len = a.length - x, f = FADE * SR; let p = Math.floor((from * 7919) % (len / SR)) * SR;
    for (let i = 0; i < n; i++, p++) { const t = i0 + i; if (t < 0 || t >= N) continue; const q = p % len, v = (q < x && p >= len ? a[q] * (q / x) + a[len + q] * (1 - q / x) : a[q]) * g * Math.min(1, i / f, (n - i) / f); L[t] += v * (1 - pan); R[t] += v * (1 + pan); }
  };
  loop('wind', LEVEL.taban, 0, N / SR, 0);
  scenes.forEach((s, k) => {
    (s.ortam.length ? s.ortam : ['wind']).forEach((tag, j) => loop(tag, j ? LEVEL.ikinci : LEVEL.ana, s.from, s.sure, j ? (k % 2 ? 0.25 : -0.25) : 0)); const a = s.olay && sample(s.olay); if (!a) return;
    let peak = 0; for (const v of a) peak = Math.max(peak, Math.abs(v)); const g = 0.5 / Math.max(0.05, peak), i0 = Math.round((s.from + s.olaySn) * SR), n = Math.min(a.length, Math.round((s.sure - s.olaySn + 0.3) * SR)); for (let i = 0; i < n && i0 + i < N; i++) { const v = a[i] * g * Math.min(1, (n - i) / (0.4 * SR)); L[i0 + i] += v; R[i0 + i] += v; }
  });
  const e = Math.round(0.6 * SR); for (const c of [L, R]) for (let i = 0; i < N; i++) c[i] = Math.tanh(c[i] * 1.5) * 0.72 * Math.min(1, i / e, (N - i) / e); return [L, R];
}
async function makeSound(scenes, out) {
  const tags = new Set(['wind', ...scenes.flatMap((s) => [...s.ortam, s.olay]).filter(Boolean)]), bank = new Map(); for (const t of tags) bank.set(t, await pcm(t, 8));
  fs.writeFileSync(out, require('../scripts/ink-render').wav(...mixScenes(scenes, (t) => bank.get(t)))); return out;
}
module.exports = { mixScenes, makeSound };
