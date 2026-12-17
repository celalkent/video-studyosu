// Ses tepesi sınırı (plan işi 18): son karışım -1 dBTP üstüne çıkmasın.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const media = require('../server/audio/media');

function sineWav(file, { amp, seconds = 1, rate = 48000, freq = 997 }) {
  const n = rate * seconds;
  const data = Buffer.alloc(n * 2);
  for (let i = 0; i < n; i++) data.writeInt16LE(Math.round(amp * 32767 * Math.sin((2 * Math.PI * freq * i) / rate)), i * 2);
  const h = Buffer.alloc(44);
  h.write('RIFF', 0); h.writeUInt32LE(36 + data.length, 4); h.write('WAVE', 8);
  h.write('fmt ', 12); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22);
  h.writeUInt32LE(rate, 24); h.writeUInt32LE(rate * 2, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34);
  h.write('data', 36); h.writeUInt32LE(data.length, 40);
  fs.writeFileSync(file, Buffer.concat([h, data]));
}
function aacFrom(wav, out, gainDb) {
  execFileSync(media.ffmpegPath(), ['-v', 'error', '-y', '-i', wav, '-af', `volume=${gainDb}dB`, '-c:a', 'aac', '-b:a', '128k', '-f', 'mp4', out]);
}

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'peak-'));
test.after(() => fs.rmSync(dir, { recursive: true, force: true }));

test('pcmPeak: 16 bit örneklerin en büyük mutlak değeri', () => {
  const b = Buffer.alloc(6);
  b.writeInt16LE(1000, 0); b.writeInt16LE(-16384, 2); b.writeInt16LE(200, 4);
  assert.strictEqual(media.pcmPeak(b), 0.5);
});

test('0 dBFS üstüne taşan ses -1 dBTP altına kısılır (taşma kırpılmadan ölçülür)', () => {
  const wav = path.join(dir, 'hot.wav');
  const mp4 = path.join(dir, 'hot.mp4');
  sineWav(wav, { amp: 0.9 });
  aacFrom(wav, mp4, 4); // ≈ +3 dBFS
  const r = media.limitAudioPeak(mp4);
  assert.ok(r.before > 1, `taşma görünmeli, ölçülen ${r.before}`);
  assert.ok(r.after <= -1, `sonuç ${r.after} dB`);
  assert.ok(r.after > -3, `gereğinden fazla kısılmamalı: ${r.after} dB`);
  assert.ok(r.gainDb < 0);
  assert.ok(Math.abs(media.mediaDuration(mp4) - 1) < 0.1, 'süre korunur');
});

test('tepesi zaten düşük olan dosyaya dokunulmaz', () => {
  const wav = path.join(dir, 'quiet.wav');
  const mp4 = path.join(dir, 'quiet.mp4');
  sineWav(wav, { amp: 0.3 });
  aacFrom(wav, mp4, 0);
  const before = fs.readFileSync(mp4);
  const r = media.limitAudioPeak(mp4);
  assert.strictEqual(r.gainDb, 0);
  assert.ok(r.before < -6 && r.before > -14, `ölçülen ${r.before}`);
  assert.ok(before.equals(fs.readFileSync(mp4)), 'dosya değişmemeli');
});

test('render.limitPeak hata olursa videoyu bozmaz, null döner', () => {
  const { limitPeak } = require('../src/render');
  const warn = console.warn;
  console.warn = () => {};
  try {
    assert.strictEqual(limitPeak(path.join(dir, 'yok.mp4'), '128k'), null);
  } finally {
    console.warn = warn;
  }
});
