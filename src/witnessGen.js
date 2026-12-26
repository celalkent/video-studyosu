// Tarih Tanığı görüntüleri, bu bilgisayarın ekran kartında ve ücretsiz: resim (Z-Image Turbo) → 6 saniyelik hareket (FastWan 2.2) → renk eşitleme.
// Program ve modeller: npm run resim:setup. Ölçülen (RTX 4050, 6 GB): resim 26 sn, klip yaklaşık 100 sn.
const fs = require('fs'), os = require('os'), path = require('path'), { spawn, execFileSync } = require('child_process');
const ROOT = path.join(__dirname, '..'), EXE = path.join(ROOT, 'tools', 'sd-bin', 'app', 'sd-cli.exe'), M = (f) => path.join(ROOT, 'models', 'resim', f);
const MODELS = { resim: 'z_image_turbo-Q4_K.gguf', dil: 'Qwen3-4B-Q4_K_M.gguf', vae: 'ae.safetensors', hareket: 'FastWan2.2-TI2V-5B-q6_k.gguf', metin: 'umt5-xxl-encoder-Q4_K_M.gguf', vvae: 'wan2.2_vae.safetensors', tae: 'taew2_2.safetensors' };
const IMAGE = { dikey: [720, 1280], yatay: [1280, 720] }, CLIP = { dikey: [576, 1024], yatay: [1024, 576] }, FPS = 24, FRAMES = 145, SKIP = 3; // ilk üç karede renk oturur, atılır
const MIN_FREE = 0.8 * 2 ** 30, IMAGE_MS = 4 * 60_000, CLIP_MS = 10 * 60_000;
// code BELLEK: yeniden denemek ya da başka sahneye geçmek işe yaramaz, iş durmalı
const fail = (m, userMessage, code) => Object.assign(new Error(m), { userMessage, ...(code ? { code } : {}) }), ff = () => require('../server/audio/media').ffmpegPath();

function status() { const eksik = [EXE, ...Object.values(MODELS).map(M)].filter((f) => !fs.existsSync(f)).length; return { hazir: process.platform === 'win32' && !eksik, eksik }; }

// Tek çalıştırma. Bellek tehlikeli azalırsa bilgisayar kilitlenmeden durur.
function run(args, out, ms, onChild) {
  return new Promise((res, rej) => {
    let log = '', why = null; const c = spawn(EXE, [...args, '--params-backend', 'disk', '--attn-type', 'flash', '--disable-image-metadata', '-o', out], { cwd: ROOT, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] }), stop = (e) => { why = why || e; c.kill(); }; onChild?.(c);
    for (const s of [c.stdout, c.stderr]) s.on('data', (d) => { log = (log + d).slice(-6000); });
    const guard = setInterval(() => { if (os.freemem() < MIN_FREE) stop(fail('bellek azaldı', 'Bilgisayarın belleği azaldığı için çizim durduruldu. Büyük programları kapatıp "Devam et" düğmesine basın; hazır sahneler korunur.', 'BELLEK')); }, 500), timer = setTimeout(() => stop(fail('süre aşıldı', 'Görüntü üretimi çok uzun sürdü. Ekran kartını kullanan başka program varsa kapatıp "Devam et" düğmesine basın.')), ms);
    const end = () => { clearInterval(guard); clearTimeout(timer); };
    c.on('error', (e) => { end(); rej(fail(e.message, 'Görüntü üretim programı açılamadı. "npm run resim:setup" komutunu çalıştırın.')); });
    c.on('close', (code) => { end(); if (why) return rej(why); if (code === 0 && fs.existsSync(out)) return res(); rej(/out of memory|cudaMalloc|alloc/i.test(log) ? fail('ekran kartı belleği yetmedi', 'Ekran kartının belleği yetmedi. Oyun, 3B ya da video programlarını kapatıp "Devam et" düğmesine basın.', 'BELLEK') : fail(`sd-cli ${code}: ${log.slice(-400)}`, 'Sahne üretilemedi. "Devam et" düğmesiyle kaldığı yerden sürdürebilirsiniz.')); });
  });
}
const drawImage = ({ prompt, format, seed, out }, { onChild } = {}) => { const [W, H] = IMAGE[format]; return run(['--diffusion-model', M(MODELS.resim), '--llm', M(MODELS.dil), '--vae', M(MODELS.vae), '--cfg-scale', '1.0', '--steps', '8', '-W', `${W}`, '-H', `${H}`, '-s', `${seed}`, '-p', `${prompt} Real photograph, natural textures, historically accurate, no text.`], out, IMAGE_MS, onChild); };

// --- renk: hareket modeli kontrastı ve doygunluğu artırır. Parlaklık ve renk ayrı ayrı ilk resmin ortalama ve yayılımına çekilir ---
const luma = (r, g, b) => 0.299 * r + 0.587 * g + 0.114 * b, clamp = (v, a, b) => Math.min(b, Math.max(a, v));
function stats(b) {
  let n = 0, y1 = 0, y2 = 0, c2 = 0; const m = [0, 0, 0];
  for (let i = 0; i + 2 < b.length; i += 21) { const y = luma(b[i], b[i + 1], b[i + 2]); n++; y1 += y; y2 += y * y; for (let k = 0; k < 3; k++) { const d = b[i + k] - y; m[k] += d; c2 += d * d; } }
  const my = y1 / n; return { y: my, sy: Math.sqrt(Math.max(1, y2 / n - my * my)), c: m.map((v) => v / n), sc: Math.sqrt(Math.max(1, c2 / n)) };
}
// src: klibin kareleri, ref: ilk resim → [r, g, b] = A·[r, g, b] + t (ortalama parlaklık korunur; siyah en çok 14 basamak açılır ki gölgeler griye dönmesin)
function gradeOf(src, ref) {
  const gy = clamp(Math.max(ref.sy / src.sy, (ref.y - 14) / Math.max(1, src.y)), 0.8, 1.05), gc = clamp(ref.sc / src.sc, 0.62, 1.05), t = [0, 1, 2].map((k) => clamp(ref.y - gy * src.y, -14, 14) + clamp(ref.c[k] - gc * src.c[k], -8, 8)), w = [0.299, 0.587, 0.114];
  return { A: [0, 1, 2].map((k) => w.map((v, j) => (gy - gc) * v + (j === k ? gc : 0))), t };
}
function applyGrade(b, { A, t }) {
  const [[a, c, d], [e, f, g], [h, i, j]] = A;
  for (let p = 0; p + 2 < b.length; p += 3) { const R = b[p], G = b[p + 1], B = b[p + 2], x = a * R + c * G + d * B + t[0], y = e * R + f * G + g * B + t[1], z = h * R + i * G + j * B + t[2]; b[p] = x < 0 ? 0 : x > 255 ? 255 : x; b[p + 1] = y < 0 ? 0 : y > 255 ? 255 : y; b[p + 2] = z < 0 ? 0 : z > 255 ? 255 : z; } return b;
}
// Remotion'un ffmpeg'i ham kare okuyamaz ama AVI okur: kareler sıkıştırmasız AVI olarak akıtılır (BGR, alttan üste)
function aviHead(W, H, fps, n) {
  const chunk = (id, ...p) => { const b = Buffer.concat(p), h = Buffer.alloc(8); h.write(id, 0, 'latin1'); h.writeUInt32LE(b.length, 4); return Buffer.concat([h, b]); }, u32 = (...v) => { const b = Buffer.alloc(v.length * 4); v.forEach((x, i) => b.writeUInt32LE(x, i * 4)); return b; }, size = W * H * 3;
  const strh = Buffer.concat([Buffer.from('vids\0\0\0\0', 'latin1'), u32(0, 0, 0, 1, fps, 0, n, size, 0xffffffff, 0, 0, 0)]), strf = Buffer.concat([u32(40, W, H, 1 | (24 << 16), 0, size, 0, 0, 0, 0)]);
  const hdrl = chunk('LIST', Buffer.from('hdrl'), chunk('avih', u32(Math.round(1e6 / fps), size * fps, 0, 0, n, 0, 1, size, W, H, 0, 0, 0, 0)), chunk('LIST', Buffer.from('strl'), chunk('strh', strh), chunk('strf', strf))), movi = 4 + n * (size + 8), h = Buffer.alloc(12), m = Buffer.alloc(12);
  h.write('RIFF', 0); h.writeUInt32LE(4 + hdrl.length + 8 + movi, 4); h.write('AVI ', 8); m.write('LIST', 0); m.writeUInt32LE(movi, 4); m.write('movi', 8); return Buffer.concat([h, hdrl, m]);
}
function aviFrame(rgb, W, H) {
  const row = W * 3, b = Buffer.allocUnsafe(8 + rgb.length); b.write('00db', 0, 'latin1'); b.writeUInt32LE(rgb.length, 4);
  for (let y = 0; y < H; y++) for (let x = 0, p = (H - 1 - y) * row, q = 8 + y * row; x < W; x++, p += 3, q += 3) { b[q] = rgb[p + 2]; b[q + 1] = rgb[p + 1]; b[q + 2] = rgb[p]; } return b;
}
// Ham klip → ilk kareler atılır, renk düzeltilir → mp4. Dönüş: { sure }
async function finish(raw, out, [W, H], { onChild } = {}) {
  const size = W * H * 3, tmp = `${out}.tmp.mp4`, dec = spawn(ff(), ['-v', 'error', '-i', raw, '-c:v', 'rawvideo', '-pix_fmt', 'rgb24', '-f', 'image2pipe', '-'], { windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] }); onChild?.(dec);
  const enc = spawn(ff(), ['-v', 'error', '-y', '-f', 'avi', '-i', '-', '-r', `${FPS}`, '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '14', '-pix_fmt', 'yuv420p', '-g', '12', '-movflags', '+faststart', tmp], { windowsHide: true, stdio: ['pipe', 'ignore', 'pipe'] }); let err = ''; enc.stderr.on('data', (d) => { err += d; }); enc.stdin.on('error', () => { /* kapanışta bildirilir */ });
  const done = new Promise((res, rej) => { enc.on('error', rej); enc.on('close', (c) => (c === 0 ? res() : rej(new Error(`klip yazılamadı: ${err.slice(-300)}`)))); }); done.catch(() => {});
  try {
    enc.stdin.write(aviHead(W, H, FPS, FRAMES - SKIP)); const cur = Buffer.alloc(size); let n = 0, k = 0, ref = null, G = null;
    for await (const d of dec.stdout) for (let o = 0; o < d.length;) {
      const m = Math.min(size - n, d.length - o); d.copy(cur, n, o, o + m); n += m; o += m; if (n < size) continue; n = 0;
      if (k === 0) ref = stats(cur);
      if (k >= SKIP) { G = G || gradeOf(stats(cur), ref); if (!enc.stdin.write(aviFrame(applyGrade(cur, G), W, H))) await Promise.race([new Promise((r) => enc.stdin.once('drain', r)), done]); } k++;
    }
    enc.stdin.end(); await done; if (k < SKIP + FPS) throw new Error(`klip kısa: ${k} kare`); fs.renameSync(tmp, out); return { sure: Math.round(((k - SKIP) / FPS) * 100) / 100 };
  } finally { dec.kill(); enc.stdin.destroy(); fs.rmSync(tmp, { force: true }); }
}
async function animate({ image, prompt, format, seed, out }, o = {}) {
  const [W, H] = CLIP[format], raw = `${out}.ham.avi`;
  try {
    await run(['-M', 'vid_gen', '--diffusion-model', M(MODELS.hareket), '--t5xxl', M(MODELS.metin), '--vae', M(MODELS.vvae), '--tae', M(MODELS.tae), '--cfg-scale', '1.0', '--steps', '3', '--sigmas', '1.0,0.757,0.522,0.0', '--sampling-method', 'lcm', '--vae-tiling', '--vae-tile-size', '256x256', '--video-frames', `${FRAMES}`, '--fps', `${FPS}`, '-W', `${W}`, '-H', `${H}`, '-s', `${seed}`, '-i', image, '-p', `Muted natural colors, documentary film footage. ${prompt}`], raw, CLIP_MS, o.onChild);
    return await finish(raw, out, [W, H], o);
  } finally { fs.rmSync(raw, { force: true }); }
}

// --- Claude'un bakacağı panolar: yan yana, soldan sağa numaralı ---
const still = (src, out, { at = 0, height = 720 } = {}) => { execFileSync(ff(), ['-v', 'error', '-y', ...(at ? ['-ss', at.toFixed(2)] : []), '-i', src, '-frames:v', '1', '-vf', `scale=-2:${height}`, '-c:v', 'mjpeg', '-q:v', '3', '-f', 'image2', '-update', '1', out], { windowsHide: true }); return out; };
const clipStills = (clip, sure, base) => [0.05, 0.27, 0.5, 0.73, 0.95].map((u, k) => still(clip, `${base}-${k}.jpg`, { at: u * sure }));
async function board(files, out, { yatay = false, onBrowser, cols = yatay ? Math.min(3, files.length) : files.length } = {}) {
  const pp = require('puppeteer-core'), { chromePath } = require('./brandSite'), exe = chromePath() || (await require('@remotion/renderer').ensureBrowser()).path, b = await pp.launch({ executablePath: exe, headless: 'shell' }), w = yatay ? 620 : 380; onBrowser?.(b);
  try {
    const page = await b.newPage(), html = files.map((f, k) => `<figure><img src="data:image/jpeg;base64,${fs.readFileSync(f).toString('base64')}"><b>${k}</b></figure>`).join('');
    await page.setViewport({ width: cols * w + 8, height: 300 }); await page.setContent(`<style>*{margin:0;box-sizing:border-box}body{background:#111;padding:4px;font:700 22px sans-serif;color:#fff;display:flex;flex-wrap:wrap}figure{position:relative;width:${w}px;padding:4px}img{width:100%;display:block}b{position:absolute;left:4px;top:4px;background:#000;padding:3px 10px}</style>${html}`, { waitUntil: 'load' });
    await page.screenshot({ path: out, type: 'jpeg', quality: 84, fullPage: true }); return out;
  } finally { await b.close().catch(() => {}); }
}
module.exports = { EXE, M, run, FPS, IMAGE, CLIP, MODELS, status, drawImage, animate, finish, stats, gradeOf, applyGrade, still, clipStills, board };
