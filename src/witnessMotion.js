// Tarih Tanığı'nın hareket modeli (ücretsiz, bu bilgisayarın ekran kartında): resim → Wan2.2 A14B ile iki parça hareket → büyütme → ara kare.
// witnessGen.js ile aynı imzalar; Gerçekçi Video eski modelle sürer. Program ve modeller: npm run resim:setup.
// Ölçülen (RTX 4050, 6 GB): parça 5-6 dk, büyütme ve ara kare 4,5 dk; sahne başına yaklaşık 15 dakika.
const fs = require('fs'), path = require('path'), { spawn } = require('child_process');
const GEN = require('./witnessGen'), { run, M, EXE } = GEN, SD_DIR = path.join(__dirname, '..', 'tools', 'sd-bin');
const TOOLS = { esr: path.join(SD_DIR, 'esr', 'realesrgan-ncnn-vulkan.exe'), rife: path.join(SD_DIR, 'rife', 'rife-ncnn-vulkan.exe') };
const HIGH = 'wan2.2_i2v_A14b_high_noise_lightx2v_4step_720p_260412-Q4_K_S.gguf', LOW = 'wan2.2_i2v_A14b_low_noise_lightx2v_4step_720p_260412-Q4_K_S.gguf', VAE = 'wan_2.1_vae.safetensors', { resim, dil, vae, metin } = GEN.MODELS;
const NEEDS = [resim, dil, vae, metin, HIGH, LOW, VAE];
const SIZE = { dikey: [480, 832], yatay: [832, 480] }, FULL = { dikey: [1080, 1872], yatay: [1872, 1080] };
const PART = 41, TOTAL = 2 * PART - 1, SRC_FPS = 16, FPS = GEN.FPS, TEMPO = 0.75, PART_MS = 20 * 60_000, TOOL_MS = 20 * 60_000; // 41'den çok kare 6 GB'a sığmıyor; %75 hızı kullanıcı seçti
const FILM = 'Film still from a big-budget historical drama, shot on 35mm Kodak Vision3 film with anamorphic lens, fine film grain, natural motivated light, muted warm earthy palette, rich micro detail.';

const status = () => { const eksik = [EXE, ...Object.values(TOOLS), ...NEEDS.map(M)].filter((f) => !fs.existsSync(f)).length; return { hazir: process.platform === 'win32' && !eksik, eksik }; };
const frameCount = (n, tempo) => Math.round(Math.round((n * FPS) / SRC_FPS) / tempo);
const partArgs = ({ image, prompt, format, seed }) => { const [W, H] = SIZE[format]; return ['-M', 'vid_gen', '--diffusion-model', M(LOW), '--high-noise-diffusion-model', M(HIGH), '--t5xxl', M(metin), '--vae', M(VAE), '--cfg-scale', '1.0', '--steps', '4', '--sigmas', '1.0,0.9375,0.8333,0.625,0.0', '--moe-boundary', '0.9', '--sampling-method', 'euler', '--vae-tiling', '--disable-prefetch', '--max-vram', '5', '--video-frames', `${PART}`, '--fps', `${SRC_FPS}`, '-W', `${W}`, '-H', `${H}`, '-s', `${seed}`, '-i', image, '-p', `Cinematic film footage. ${prompt} Natural skin, calm slow realistic motion, realistic weight and physics.`]; }; // --disable-prefetch ve --max-vram olmadan program çöküyor
const fail = (m) => Object.assign(new Error(m), { userMessage: 'Sahnenin görüntüsü büyütülürken bir hata oluştu. "Devam et" düğmesiyle kaldığı yerden sürdürebilirsiniz.' });

function exec(exe, args, onChild) {
  return new Promise((res, rej) => {
    let log = '', late = false; const c = spawn(exe, args, { windowsHide: true, stdio: ['ignore', 'ignore', 'pipe'] }), timer = setTimeout(() => { late = true; c.kill(); }, TOOL_MS); onChild?.(c);
    c.stderr.on('data', (d) => { log = (log + d).slice(-1500); }); c.on('error', (e) => { clearTimeout(timer); rej(fail(e.message)); });
    c.on('close', (code) => { clearTimeout(timer); if (code === 0 && !late) res(); else rej(fail(`${path.basename(exe)} ${late ? 'süre aşıldı' : code}: ${log.slice(-300)}`)); });
  });
}
const frames = (d) => fs.readdirSync(d).filter((f) => /\.(png|jpg)$/.test(f) && fs.statSync(path.join(d, f)).size > 0).sort();
const expect = (d, n, what) => { const k = frames(d).length; if (k !== n) throw fail(`${what}: ${n} kare beklenirken ${k} çıktı`); };

// devam: hareketin ikinci yarısının tarifi (yoksa aynı tarif sürer); tempo: 1 = çekildiği hız. onPart(0-1): sahnenin ne kadarı bitti
async function animate({ image, prompt, devam, tempo = TEMPO, format, seed, out }, { onChild, onPart, sd, tool } = {}) {
  const home = path.dirname(out), work = `${out}.is`, sub = (n) => { const d = path.join(work, n); fs.mkdirSync(d, { recursive: true }); return d; }, ff = (args) => exec(require('../server/audio/media').ffmpegPath(), ['-v', 'error', '-y', ...args], onChild), use = tool || ((exe, args) => exec(exe, args, onChild)), draw = sd || ((args, to) => run(args, to, PART_MS, onChild));
  for (const f of fs.readdirSync(home)) if (f.endsWith('.is')) fs.rmSync(path.join(home, f), { recursive: true, force: true }); // yarıda kapanan sunucudan kalan (ekran kartında tek iş vardır)
  try {
    const all = sub('ham'); let from = image, k = 0;
    for (const [i, text] of [prompt, devam || prompt].entries()) {
      const avi = path.join(work, `${i}.avi`), d = sub(`p${i}`); await draw(partArgs({ image: from, prompt: text, format, seed }), avi); await ff(['-i', avi, path.join(d, '%04d.png')]); expect(d, PART, `${i + 1}. parça`);
      const L = frames(d); for (const f of i ? L.slice(1) : L) fs.renameSync(path.join(d, f), path.join(all, `${String(++k).padStart(8, '0')}.png`)); from = path.join(all, `${String(k).padStart(8, '0')}.png`); onPart?.([0.36, 0.72][i]); // ikinci parçanın ilk karesi, birincinin son karesidir
    }
    const big = sub('buyuk'), fit = sub('boy'), smooth = sub('son'), N = frameCount(TOTAL, tempo), [W, H] = FULL[format];
    await use(TOOLS.esr, ['-i', all, '-o', big, '-n', 'realesrgan-x4plus', '-s', '4', '-m', path.join(path.dirname(TOOLS.esr), 'models'), '-f', 'jpg', '-t', '200']); expect(big, TOTAL, 'büyütme'); onPart?.(0.92);
    await ff(['-i', path.join(big, '%08d.jpg'), '-vf', `scale=${W}:${H}:flags=lanczos`, path.join(fit, '%08d.png')]); expect(fit, TOTAL, 'boyutlama');
    await use(TOOLS.rife, ['-i', fit, '-o', smooth, '-n', `${N}`, '-m', path.join(path.dirname(TOOLS.rife), 'rife-v4.6'), '-f', '%08d.png']); expect(smooth, N, 'ara kare'); onPart?.(0.98); // yalnız ekran kartında: işlemci kipi (-g -1) görüntüyü bozar
    const mp4 = path.join(work, 'klip.mp4'); await ff(['-framerate', `${FPS}`, '-i', path.join(smooth, '%08d.png'), '-r', `${FPS}`, '-c:v', 'libx264', '-crf', '15', '-pix_fmt', 'yuv420p', '-g', '12', '-movflags', '+faststart', mp4]); fs.renameSync(mp4, out); onPart?.(1);
    return { sure: Math.round((N / FPS) * 100) / 100, model: 'a14b' };
  } finally { fs.rmSync(work, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); }
}
const drawImage = (o, more) => GEN.drawImage({ ...o, prompt: `${FILM} ${o.prompt}` }, more);
// Yüz klibin tamamında denetlenir: 8 kare, iki sıra
const clipStills = (clip, sure, base) => Array.from({ length: 8 }, (_, k) => GEN.still(clip, `${base}-${k}.jpg`, { at: Math.max(0.05, (0.02 + (0.95 * k) / 7) * sure) }));
const board = (files, out, o = {}) => GEN.board(files, out, { ...o, cols: Math.min(files.length, o.yatay ? 3 : 5), ...(files.length < 3 ? { w: o.yatay ? 900 : 700 } : {}) }); // resim adayları büyük gösterilir: çağ hatası küçük ayrıntıda saklanır
const still = (src, out, o = {}) => GEN.still(src, out, { height: 1240, ...o });
module.exports = { TOOLS, NEEDS, TEMPO, status, frameCount, partArgs, animate, drawImage, still, clipStills, board };
