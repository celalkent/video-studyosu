// Ses-görüntü senkron ölçümü: MP4'ün sesini çıkarır, her sahne başından sonra konuşmanın başladığı anı bulur.
// Kullanım: node scripts/audio-sync.js video.mp4 "5.27,4.8,4.93"  (sahne süreleri, sn)
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

function ffmpegPath() {
  const dir = path.join(__dirname, '..', 'node_modules', '@remotion');
  const d = fs.readdirSync(dir).find((x) => x.startsWith('compositor-'));
  return path.join(dir, d, 'ffmpeg' + (process.platform === 'win32' ? '.exe' : ''));
}

// 10 ms pencerelerle ses enerjisi (dBFS)
function envelope(mp4) {
  const wav = path.join(os.tmpdir(), `sync-${process.pid}.wav`);
  execFileSync(ffmpegPath(), ['-v', 'error', '-y', '-i', mp4, '-vn', '-ac', '1', '-ar', '16000', '-c:a', 'pcm_s16le', wav]);
  const b = fs.readFileSync(wav);
  fs.rmSync(wav, { force: true });
  let off = 12;
  while (b.toString('ascii', off, off + 4) !== 'data') off += 8 + b.readUInt32LE(off + 4);
  const start = off + 8, n = (b.length - start) >> 1, win = 160, out = [];
  for (let i = 0; i + win <= n; i += win) {
    let s = 0;
    for (let j = 0; j < win; j++) { const v = b.readInt16LE(start + (i + j) * 2) / 32768; s += v * v; }
    out.push(10 * Math.log10(s / win + 1e-12));
  }
  return out; // her eleman 10 ms
}

function measure(mp4, sceneSecs, thresholdDb = -35) {
  const env = envelope(mp4);
  let t = 0;
  return sceneSecs.map((sec) => {
    const from = Math.round(t * 100), to = Math.round((t + sec) * 100);
    let onset = null, lastLoud = null;
    for (let k = from; k < Math.min(to, env.length); k++) {
      if (env[k] > thresholdDb) { if (onset === null) onset = (k - from) / 100; lastLoud = (k - from) / 100; }
    }
    t += sec;
    return { start: Math.round((t - sec) * 100) / 100, onset, end: lastLoud };
  });
}

module.exports = { measure, envelope };
if (require.main === module) {
  const [file, secs] = process.argv.slice(2);
  console.log(JSON.stringify(measure(file, secs.split(',').map(Number)), null, 1));
}
