// Otomatik kalite raporu: saf değerlendirme kuralları ve gerçek bir küçük video üzerinde ölçüm.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const { evaluate, measure, qualityReport } = require('../src/quality');
const { ffmpegPath } = require('../server/audio/media');

const good = { exists: true, bytes: 2e6, seconds: 30.2, peakDb: -3, frames: [{ scene: 0, lum: 0.5, lumStd: 0.2 }, { scene: 1, lum: 0.45, lumStd: 0.15 }] };
const ctx = { duration: 30, narration: true, scenes: [{ text: 'Kalp kanı pompalar.' }, { text: 'Damarlar kanı taşır.' }], timing: { scenes: [{ speechStart: 0, speechEnd: 3 }, { speechStart: 3.2, speechEnd: 6 }] }, warnings: [] };
const byId = (r, id) => r.checks.find((c) => c.id === id);

// küçük yardımcılar: RGB → PNG, PCM → WAV (ffmpeg'de lavfi/rawvideo yok)
function crc32(buf) {
  let c = ~0;
  for (const b of buf) { c ^= b; for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1)); }
  return ~c >>> 0;
}
function png(w, h, rgb) {
  const chunk = (type, data) => { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const td = Buffer.concat([Buffer.from(type), data]); const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td)); return Buffer.concat([len, td, crc]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  const rows = []; for (let y = 0; y < h; y++) rows.push(Buffer.from([0]), rgb.subarray(y * w * 3, (y + 1) * w * 3));
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', require('zlib').deflateSync(Buffer.concat(rows))), chunk('IEND', Buffer.alloc(0))]);
}
function wav(pcm, rate) {
  const h = Buffer.alloc(44);
  h.write('RIFF', 0); h.writeUInt32LE(36 + pcm.length, 4); h.write('WAVEfmt ', 8); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22);
  h.writeUInt32LE(rate, 24); h.writeUInt32LE(rate * 2, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34); h.write('data', 36); h.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([h, pcm]);
}

test('kalite: sorunsuz video "ok"', () => {
  const r = evaluate(good, ctx);
  assert.strictEqual(r.status, 'ok');
  assert.deepStrictEqual(r.checks.map((c) => c.id), ['file', 'duration', 'audio', 'frames', 'subtitles', 'warnings']);
});

test('kalite: bozuk dosya "fail", başka denetim yapılmaz', () => {
  const r = evaluate({ exists: true, bytes: 10, seconds: 0 }, ctx);
  assert.strictEqual(r.status, 'fail');
  assert.strictEqual(r.checks.length, 1);
});

test('kalite: süre sapması, ses, kareler, altyazı hızı ve uyarılar', () => {
  assert.strictEqual(byId(evaluate({ ...good, seconds: 34 }, ctx), 'duration').status, 'warn');
  assert.strictEqual(byId(evaluate({ ...good, seconds: 40 }, ctx), 'duration').status, 'fail');
  assert.strictEqual(byId(evaluate({ ...good, peakDb: null }, ctx), 'audio').status, 'fail');
  assert.strictEqual(byId(evaluate({ ...good, peakDb: 0 }, ctx), 'audio').status, 'warn');
  assert.strictEqual(byId(evaluate({ ...good, peakDb: -30 }, ctx), 'audio').status, 'warn');
  assert.strictEqual(byId(evaluate({ ...good, peakDb: null }, { ...ctx, narration: false }), 'audio'), undefined, 'sessiz videoda ses denetlenmez');
  const dark = byId(evaluate({ ...good, frames: [{ scene: 0, lum: 0.03, lumStd: 0.05 }, { scene: 1, lum: 0.5, lumStd: 0.01 }] }, ctx), 'frames');
  assert.strictEqual(dark.status, 'fail', 'tek renk kare sorunlu');
  assert.deepStrictEqual(dark.scenes, [0, 1]);
  assert.match(dark.message, /karanlık: sahne 1;/);
  assert.strictEqual(byId(evaluate({ ...good, frames: [{ scene: 0, lum: 0.03, lumStd: 0.05 }, { scene: 1, lum: 0.5, lumStd: 0.2 }] }, ctx), 'frames').status, 'warn', 'yalnızca karanlık: uyarı');
  assert.match(dark.message, /tek renk\): sahne 2/);
  const fast = byId(evaluate(good, { ...ctx, scenes: [{ text: 'bir iki üç dört beş altı yedi sekiz dokuz on on bir on iki' }, ctx.scenes[1]] }), 'subtitles');
  assert.strictEqual(fast.status, 'warn');
  assert.deepStrictEqual(fast.scenes, [0]);
  const noted = evaluate(good, { ...ctx, warnings: ['x'] });
  assert.strictEqual(byId(noted, 'warnings').status, 'info');
  assert.strictEqual(noted.status, 'ok', 'üretim notu genel sonucu düşürmez');
});

test('kalite: gerçek video ölçümü (süre, ses tepesi, karanlık kare)', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kalite-'));
  const file = path.join(dir, 'v.mp4');
  try {
    // 2 sn (10 fps) PNG kareler: ilk saniye siyah, ikinci saniye desenli; ses: yarım genlikte 440 Hz sinüs (WAV)
    const W = 64, H = 48;
    for (let k = 0; k < 20; k++) {
      const px = Buffer.alloc(W * H * 3);
      if (k >= 10) for (let i = 0; i < W * H; i++) { const v = ((i % W) * 4 + Math.floor(i / W) * 3) % 256; px[i * 3] = v; px[i * 3 + 1] = 255 - v; px[i * 3 + 2] = 128; }
      fs.writeFileSync(path.join(dir, `f${String(k).padStart(3, '0')}.png`), png(W, H, px));
    }
    const pcm = Buffer.alloc(32000 * 2);
    for (let i = 0; i < 32000; i++) pcm.writeInt16LE(Math.round(Math.sin((2 * Math.PI * 440 * i) / 16000) * 16383), i * 2);
    fs.writeFileSync(path.join(dir, 'a.wav'), wav(pcm, 16000));
    execFileSync(ffmpegPath(), ['-v', 'error', '-y', '-framerate', '10', '-i', path.join(dir, 'f%03d.png'), '-i', path.join(dir, 'a.wav'), '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', file]);
    const timing = { scenes: [{ start: 0, end: 1, speechStart: 0, speechEnd: 1 }, { start: 1, end: 2, speechStart: 1, speechEnd: 2 }] };
    const m = measure(file, { timing });
    assert.ok(Math.abs(m.seconds - 2) < 0.2, `süre ${m.seconds}`);
    assert.ok(m.peakDb < -3 && m.peakDb > -12, `tepe ${m.peakDb}`);
    assert.ok(m.frames[0].lum < 0.06, 'ilk sahne siyah');
    assert.ok(m.frames[1].lum > 0.2 && m.frames[1].lumStd > 0.05, 'ikinci sahne desenli');
    const r = qualityReport(file, { duration: 2, narration: true, scenes: [{ text: 'bir' }, { text: 'iki' }], timing, warnings: [] });
    assert.strictEqual(byId(r, 'frames').status, 'fail');
    assert.deepStrictEqual(byId(r, 'frames').scenes, [0]);
    assert.strictEqual(byId(r, 'audio').status, 'ok');
    assert.strictEqual(byId(r, 'duration').status, 'ok');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('kalite: olmayan dosya raporu bozmaz', () => {
  const r = qualityReport(path.join(os.tmpdir(), 'yok-boyle-bir-video.mp4'), ctx);
  assert.strictEqual(r.status, 'fail');
});
