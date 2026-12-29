// Tarih Tanığı'nın hareket modeli: tek parça, büyütme, ara kare. Ekran kartı programları sahtedir; ffmpeg gerçektir.
const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), path = require('path'), os = require('os'), { execFileSync } = require('child_process');
const M = require('../src/witnessMotion'), { ffmpegPath, ffprobePath } = require('../server/audio/media');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tanik-hareket-')), ff = (...a) => execFileSync(ffmpegPath(), ['-v', 'error', '-y', ...a]);
const img = path.join(__dirname, '..', 'web', 'public', 'ink', 'annem.jpg'), pngs = (d) => fs.readdirSync(d).filter((f) => /\.(png|jpg)$/.test(f)).sort();

test('hareket: kare sayısı tempoya göre; ayarlar denemede ölçülenlerle aynı', () => {
  assert.deepStrictEqual([M.frameCount(81, 0.75), M.frameCount(81, 0.9), M.frameCount(81, 1)], [163, 136, 122]);
  const a = M.moveArgs({ image: 'a.png', prompt: 'x', format: 'dikey', seed: 7 }), of = (k) => a[a.indexOf(k) + 1];
  assert.deepStrictEqual(['--video-frames', '--fps', '-W', '-H', '--cfg-scale', '--steps', '--sigmas', '--moe-boundary', '--sampling-method', '--max-vram', '-i'].map(of), ['81', '16', '352', '608', '1.0', '4', '1.0,0.9375,0.8333,0.625,0.0', '0.9', 'euler', '5', 'a.png']);
  assert.ok(a.includes('--disable-prefetch') && a.includes('--vae-tiling')); assert.match(of('--diffusion-model'), /low_noise/); assert.match(of('--high-noise-diffusion-model'), /high_noise/);
  const w = M.moveArgs({ image: 'a.png', prompt: 'x', format: 'yatay', seed: 7 }); assert.deepStrictEqual([w[w.indexOf('-W') + 1], w[w.indexOf('-H') + 1]], ['608', '352']);
});

// sd: 81 karelik küçük klip; büyütme: aynı kareler; ara kare: istenen sayıda kare
function fakes({ kayip = 0 } = {}) {
  const calls = [];
  return { calls,
    sd: async (args, out) => { calls.push(['sd', args[args.indexOf('-i') + 1], args[args.indexOf('-p') + 1], fs.existsSync(args[args.indexOf('-i') + 1])]); ff('-loop', '1', '-framerate', '16', '-t', '6', '-i', img, '-vf', 'scale=96:166', '-frames:v', '81', '-c:v', 'mjpeg', '-pix_fmt', 'yuvj420p', '-r', '16', out); },
    tool: async (exe, args) => { const from = args[args.indexOf('-i') + 1], to = args[args.indexOf('-o') + 1], L = pngs(from), rife = /rife/.test(exe), n = (rife ? Number(args[args.indexOf('-n') + 1]) : L.length) - (rife ? kayip : 0), ext = args[args.indexOf('-f') + 1].split('.').pop(); calls.push([rife ? 'rife' : 'esr', L.length, args]);
      ff('-i', path.join(from, L[0]), path.join(to, `ilk.${ext}`)); for (let i = 1; i <= n; i++) fs.copyFileSync(path.join(to, `ilk.${ext}`), path.join(to, `${String(i).padStart(8, '0')}.${ext}`)); fs.rmSync(path.join(to, `ilk.${ext}`)); } };
}
test('hareket: sahne tek parçada üretilir, ortasında ek yeri olmaz; olay aynı tarifin sonunda anlatılır; önce büyütülür, sonra ara kare', async () => {
  const f = fakes(), out = path.join(dir, 'k.mp4'), parts = []; fs.mkdirSync(path.join(dir, 'eski.mp4.is'));
  const r = await M.animate({ image: img, prompt: 'first', devam: 'second', format: 'dikey', seed: 3, out }, { sd: f.sd, tool: f.tool, onPart: (u) => parts.push(u) });
  assert.deepStrictEqual(r, { sure: 6.79, model: 'a14b' }); assert.strictEqual(f.calls.filter((c) => c[0] === 'sd').length, 1); const [a, e, i] = f.calls; assert.strictEqual(a[1], img); assert.match(a[2], /first Then, second/);
  assert.deepStrictEqual([e[0], e[1], i[0], i[1], i[2][i[2].indexOf('-n') + 1]], ['esr', 81, 'rife', 81, '163']); assert.ok(!i[2].includes('-g'), 'işlemci kipi görüntüyü bozar'); assert.strictEqual(execFileSync(ffprobePath(), ['-v', 'error', '-count_frames', '-select_streams', 'v', '-show_entries', 'stream=width,height,r_frame_rate,nb_read_frames', '-of', 'csv=p=0', out]).toString().trim(), '1080,1872,24/1,163');
  assert.ok(parts.every((u, k) => u > 0 && u <= 1 && (!k || u > parts[k - 1]))); assert.deepStrictEqual(fs.readdirSync(dir).filter((x) => x.endsWith('.is')), [], 'ara dosyalar ve eski artıklar silinir');
});
test('hareket: devam tarifi olmayan sahne kendi tarifiyle üretilir; doruk sahnesi daha hızlıdır', async () => {
  const f = fakes(), r = await M.animate({ image: img, prompt: 'only', tempo: 0.9, format: 'dikey', seed: 3, out: path.join(dir, 'd.mp4') }, f); assert.match(f.calls[0][2], /only/); assert.doesNotMatch(f.calls[0][2], /Then|undefined/); assert.strictEqual(r.sure, 5.67);
});
test('hareket: eksik kare üreten araç hata verir, bozuk klip yazılmaz', async () => {
  const out = path.join(dir, 'b.mp4'); await assert.rejects(() => M.animate({ image: img, prompt: 'x', format: 'dikey', seed: 3, out }, fakes({ kayip: 5 })), (e) => /158/.test(e.message) && /Devam et/.test(e.userMessage)); assert.ok(!fs.existsSync(out)); assert.ok(!fs.existsSync(`${out}.is`));
});
test('hareket: gereken her dosya kurulum listesindedir', () => {
  const { FILES, ZIPS } = require('../scripts/setup-resim'), names = FILES.map(([f]) => path.basename(f)); for (const n of M.NEEDS) assert.ok(names.includes(n), n); for (const t of Object.values(M.TOOLS)) assert.ok(ZIPS.some(([, to]) => path.resolve(t).startsWith(path.resolve(__dirname, '..', to))), t); for (const [, url, sha] of FILES) { assert.match(url, /^https:/); assert.match(sha, /^[0-9a-f]{64}$/); }
});
