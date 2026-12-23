// Renders the pixel-art sample video (180x320 drawing → 1080x1920 MP4) without a browser.
// Usage: node scripts/pixel-sample.js [output.mp4]
const fs = require('fs');
const os = require('os');
const path = require('path');
const zlib = require('zlib');
const { spawn } = require('child_process');
const { once } = require('events');
const { ffmpegPath } = require('../server/audio/media');
const { FPS, TOTAL, renderFrame } = require('../remotion/pixel/brokenArm');
const { writeAudio } = require('../remotion/pixel/brokenArmAudio');
const { W, H } = require('../remotion/pixel/raster');

const K = 6; // whole-number scale keeps every pixel square

const chunk = (type, data) => {
  const body = Buffer.concat([Buffer.from(type), data]), o = Buffer.alloc(body.length + 8);
  o.writeUInt32BE(data.length, 0); body.copy(o, 4); o.writeUInt32BE(zlib.crc32(body), body.length + 4);
  return o;
};
const png = (b) => {
  const raw = Buffer.alloc((b.w * 3 + 1) * b.h), ihdr = Buffer.from([0, 0, 0, 0, 0, 0, 0, 0, 8, 2, 0, 0, 0]);
  ihdr.writeUInt32BE(b.w, 0); ihdr.writeUInt32BE(b.h, 4);
  for (let y = 0; y < b.h; y++) for (let x = 0; x < b.w; x++) raw.writeUIntBE(b.d[y * b.w + x], y * (b.w * 3 + 1) + 1 + x * 3, 3);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw, { level: 1 })), chunk('IEND', Buffer.alloc(0))]);
};

async function main() {
  const out = path.resolve(process.argv[2] || path.join(__dirname, '..', 'out', 'piksel-ornek', 'kirik-kol.mp4'));
  fs.mkdirSync(path.dirname(out), { recursive: true });
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pixel-')), wav = writeAudio(path.join(tmp, 'ses.wav'));
  try {
    // PNG frames on stdin (the bundled ffmpeg has no PPM or raw video input), enlarged without smoothing
    const ff = spawn(ffmpegPath(), ['-v', 'error', '-y', '-f', 'image2pipe', '-framerate', String(FPS), '-c:v', 'png', '-i', '-', '-i', wav,
      '-vf', `scale=${W * K}:${H * K}:flags=neighbor:out_color_matrix=bt709,format=yuv420p`, '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709',
      '-c:v', 'libx264', '-preset', 'medium', '-crf', '16', '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', out], { stdio: ['pipe', 'inherit', 'inherit'] });
    const done = once(ff, 'close');
    ff.stdin.on('error', () => {}); // reported through the exit code
    for (let f = 0; f < TOTAL && ff.exitCode === null; f++) {
      if (!ff.stdin.write(png(renderFrame(f)))) await Promise.race([once(ff.stdin, 'drain'), done]);
    }
    ff.stdin.end();
    const [code] = await done;
    if (code !== 0) throw new Error(`ffmpeg ${code} koduyla bitti`);
    console.log(out);
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
}
main().catch((e) => { console.error(e.message); process.exit(1); });
