// Renders a pixel story (180x320 drawing → 1080x1920 MP4, plus a poster PNG) without a browser. Runs as its own
// process so the panel stays responsive. Progress goes to stdout as "PROGRESS <0-100>".
// Usage: node scripts/pixel-render.js <story.json> <output.mp4> [poster.png]
const fs = require('fs');
const os = require('os');
const path = require('path');
const zlib = require('zlib');
const { spawn } = require('child_process');
const { once } = require('events');
const { ffmpegPath } = require('../server/audio/media');
const { FPS, timeline, soundOf, renderFrame } = require('../remotion/pixel/story');
const { wav } = require('../remotion/pixel/sound');
const { W, H } = require('../remotion/pixel/raster');

const K = 6; // whole-number scale keeps every pixel square

const chunk = (type, data) => {
  const body = Buffer.concat([Buffer.from(type), data]), o = Buffer.alloc(body.length + 8);
  o.writeUInt32BE(data.length, 0); body.copy(o, 4); o.writeUInt32BE(zlib.crc32(body), body.length + 4);
  return o;
};
const png = (b, k = 1) => {
  const w = b.w * k, h = b.h * k, raw = Buffer.alloc((w * 3 + 1) * h), ihdr = Buffer.from([0, 0, 0, 0, 0, 0, 0, 0, 8, 2, 0, 0, 0]);
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) raw.writeUIntBE(b.d[Math.floor(y / k) * b.w + Math.floor(x / k)], y * (w * 3 + 1) + 1 + x * 3, 3);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw, { level: k > 1 ? 9 : 1 })), chunk('IEND', Buffer.alloc(0))]);
};

async function main([storyFile, outArg, poster]) {
  if (!storyFile || !outArg) throw new Error('Kullanım: node scripts/pixel-render.js <hikaye.json> <cikti.mp4> [kapak.png]');
  const story = JSON.parse(fs.readFileSync(storyFile, 'utf8')), tl = timeline(story), out = path.resolve(outArg);
  fs.mkdirSync(path.dirname(out), { recursive: true });
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pixel-')), sound = path.join(tmp, 'ses.wav');
  try {
    fs.writeFileSync(sound, wav(soundOf(story)));
    if (poster) fs.writeFileSync(poster, png(renderFrame(story, Math.round(story.sahneler[0].kare * 0.7), tl), 2));
    // PNG frames on stdin (the bundled ffmpeg has no PPM or raw video input), enlarged without smoothing
    const ff = spawn(ffmpegPath(), ['-v', 'error', '-y', '-f', 'image2pipe', '-framerate', String(FPS), '-c:v', 'png', '-i', '-', '-i', sound,
      '-vf', `scale=${W * K}:${H * K}:flags=neighbor:out_color_matrix=bt709,format=yuv420p`, '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709',
      '-c:v', 'libx264', '-preset', 'medium', '-crf', '17', '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', out], { stdio: ['pipe', 'inherit', 'inherit'] });
    const done = once(ff, 'close');
    ff.stdin.on('error', () => {}); // reported through the exit code
    for (let f = 0, last = -1; f < tl.frames && ff.exitCode === null; f++) {
      if (!ff.stdin.write(png(renderFrame(story, f, tl)))) await Promise.race([once(ff.stdin, 'drain'), done]);
      const p = Math.floor((f / tl.frames) * 100); if (p !== last) { last = p; console.log(`PROGRESS ${p}`); }
    }
    ff.stdin.end();
    const [code] = await done;
    if (code !== 0) throw new Error(`ffmpeg ${code} koduyla bitti`);
    console.log('PROGRESS 100');
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
}
if (require.main === module) main(process.argv.slice(2)).catch((e) => { console.error(e.message); process.exit(1); });

module.exports = { png };
