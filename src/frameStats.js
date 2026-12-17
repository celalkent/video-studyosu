// Bir görüntü karesinin (jpeg/png) ortalama parlaklığı ve doygunluğu, 0-1 aralığında.
// Parlaklık: Rec.709 luma, gama kodlu sRGB değerlerinden (Y' = 0,2126 R' + 0,7152 G' + 0,0722 B').
// Doygunluk: HSV doygunluğu (max-min)/max ortalaması. Kare ffmpeg ile ham RGB'ye açılır (kabuk yok).
// Remotion'un ffmpeg'inde "rawvideo" kapsayıcısı yok: ham kare image2 kapsayıcısıyla geçici dosyaya yazılır.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const { ffmpegPath } = require('../server/audio/media');

function frameStats(file) {
  const tmp = path.join(os.tmpdir(), `frame-${process.pid}-${Date.now()}.rgb`);
  let raw;
  try {
    execFileSync(ffmpegPath(), ['-v', 'error', '-y', '-i', file, '-frames:v', '1', '-f', 'image2', '-update', '1', '-c:v', 'rawvideo', '-pix_fmt', 'rgb24', tmp], { stdio: ['ignore', 'ignore', 'pipe'] });
    raw = fs.readFileSync(tmp);
  } finally {
    fs.rmSync(tmp, { force: true });
  }
  const n = Math.floor(raw.length / 3);
  if (!n) throw new Error(`${file}: kare okunamadı`);
  let lum = 0;
  let sat = 0;
  for (let i = 0; i < n * 3; i += 3) {
    const r = raw[i], g = raw[i + 1], b = raw[i + 2];
    lum += 0.2126 * r + 0.7152 * g + 0.0722 * b;
    const mx = Math.max(r, g, b);
    sat += mx ? (mx - Math.min(r, g, b)) / mx : 0;
  }
  return { lum: lum / n / 255, sat: sat / n, pixels: n };
}

module.exports = { frameStats };
