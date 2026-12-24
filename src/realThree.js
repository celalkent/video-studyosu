// Gerçekçi Video'nun 3B sahneleri: senaryodan çıkan nesneler (modelArchive.js) Three.js ile ışın izlenerek çizilir.
// Modeller ilk kullanımda indirilir ve data/3b-varlik içinde saklanır. WebGPU destekli bir ekran kartı gerekir.
const fs = require('fs'), path = require('path'), http = require('http'), crypto = require('crypto');
const { spawn } = require('child_process'), { ffmpegPath, mediaDuration } = require('../server/audio/media'), { frameStats } = require('./frameStats'), { API, CAR, store, get, keep, pull, credit } = require('./modelArchive');

const DIR = path.join(__dirname, '..', 'remotion', 'real3d'), FPS = 30, SAMPLES = 40;
const MOVES = { yorunge: 'nesnenin çevresinde ağır dönüş', yaklas: 'yavaşça yaklaşma', yuksel: 'alçaktan yükselme' };
// Ortam: [ışık haritası, yüzey dokusu, doku tekrarı, hedef parlaklık]
const PLACES = { studyo: ['brown_photostudio_02', 'black_walnut_veneer_01', 5, 0.34], ev: ['comfy_cafe', 'wood_table_001', 5, 0.38], atolye: ['artist_workshop', 'wood_table_worn', 6, 0.36], gunbatimi: ['belfast_sunset', 'asphalt_02', 7, 0.36], orman: ['forest_slope', 'gravelly_sand', 7, 0.36], gece: ['cobblestone_street_night', 'asphalt_04', 7, 0.24] };
const PLACE_INFO = { studyo: 'fotoğraf stüdyosu', ev: 'sıcak bir oda, ahşap masa', atolye: 'atölye, eski ahşap', gunbatimi: 'açık hava, gün batımı', orman: 'orman, toprak', gece: 'gece sokağı' };
const rm = (p) => { try { fs.rmSync(p, { recursive: true, force: true }); } catch { /* kullanımda olabilir */ } };

async function assets({ model, ortam }) {
  const [isik, yuzey, tekrar, hedef] = PLACES[ortam], jobs = [], hd = (await (await get(`${API}/files/${isik}`)).json()).hdri, z = await (await get(`${API}/files/${yuzey}`)).json(), jpg = (k) => (z[k]['2k'] || z[k]['1k']).jpg.url;
  const o = { isik: `isik/${isik}_2k.hdr`, arka: `isik/${isik}_1k.hdr`, zemin: { renk: `yuzey/${yuzey}_renk.jpg`, normal: `yuzey/${yuzey}_normal.jpg`, puruz: `yuzey/${yuzey}_puruz.jpg`, tekrar }, hedef, araba: model === CAR.model };
  jobs.push([hd['2k'].hdr.url, o.isik], [hd['1k'].hdr.url, o.arka], [jpg('Diffuse'), o.zemin.renk], [jpg('nor_gl'), o.zemin.normal], [jpg('Rough'), o.zemin.puruz]);
  [o.model] = await Promise.all([pull(model), ...jobs.map(([u, f]) => keep(u, f))]); return o;
}

let bundled = null;
const bundle = () => { bundled = bundled || require('esbuild').build({ entryPoints: [path.join(DIR, 'scene.js')], bundle: true, format: 'esm', write: false, minify: true, logLevel: 'error' }).then((r) => Buffer.from(r.outputFiles[0].contents)).catch((e) => { bundled = null; throw e; }); return bundled; };
async function openPage(html, onChild) {
  const pp = require('puppeteer-core'), { chromePath } = require('./brandSite'), exe = chromePath() || (await require('@remotion/renderer').ensureBrowser()).path, js = html ? await bundle() : null, key = crypto.randomBytes(12).toString('hex');
  const srv = http.createServer((q, r) => {
    const u = decodeURIComponent(q.url.split('?')[0]); if (u === `/${key}/`) { r.setHeader('Content-Type', 'text/html'); return r.end(html ? '<body style="margin:0"><script type="module" src="paket.js"></script>' : '<body>'); } if (u === `/${key}/paket.js` && js) { r.setHeader('Content-Type', 'text/javascript'); return r.end(js); }
    const base = u === `/${key}/agirlik.tza` ? path.join(DIR, 'rt_hdr_alb_nrm.tza') : u.startsWith(`/${key}/v/`) ? path.resolve(store(), u.slice(key.length + 4)) : null; if (!base || (!base.startsWith(path.resolve(store()) + path.sep) && !base.startsWith(DIR)) || !fs.existsSync(base)) { r.statusCode = 404; return r.end(); } fs.createReadStream(base).pipe(r);
  });
  await new Promise((r, j) => { srv.on('error', j); srv.listen(0, '127.0.0.1', r); }); let b; const close = async () => { srv.close(); srv.closeAllConnections?.(); await b?.close().catch(() => {}); };
  try { b = await pp.launch({ executablePath: exe, headless: 'shell', protocolTimeout: 1_800_000, args: ['--force_high_performance_gpu', '--enable-gpu', '--ignore-gpu-blocklist', '--enable-unsafe-webgpu', '--enable-features=WebGPU', '--enable-dawn-features=allow_unsafe_apis'] }); onChild?.({ kill: () => { close(); } }); const page = await b.newPage(); await page.goto(`http://localhost:${srv.address().port}/${key}/`); return { page, close, base: `http://localhost:${srv.address().port}/${key}` }; } catch (e) { await close(); throw e; }
}

let known = null;
// Bu bilgisayar 3B sahne çizebilir mi? Yazılımla taklit edilen ekran kartı sayılmaz (kare başına dakikalar sürer).
function status() {
  known = known || (async () => { let o; try { o = await openPage(false); const g = await o.page.evaluate(async () => { const a = await navigator.gpu?.requestAdapter(); return a ? { ad: a.info?.description || a.info?.vendor || '', yazilim: !!(a.info?.isFallbackAdapter ?? a.isFallbackAdapter) } : null; }); return { hazir: !!g && !g.yazilim && !/swiftshader|llvmpipe|basic render/i.test(g.ad), kart: g?.ad || '' }; } catch (e) { console.warn(`[3b] ekran kartı denetimi: ${e.message}`); known = null; return { hazir: false, kart: '' }; } finally { await o?.close(); } })(); return known;
}

const angleOf = (s) => ([...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7) % 100) / 100;
// Sahneyi kare kare çizer. onProgress(yüzde, kalan saniye). Dönüş: { sure, lum, sat, tam }
async function renderScene(uc, out, { format, seconds, onChild, onProgress = () => {}, samples = SAMPLES } = {}) {
  const [w, h] = format === 'dikey' ? [1080, 1920] : [1920, 1080], N = Math.ceil(seconds * FPS), dir = `${out}.kareler`; let p, stop = false, ff;
  const hook = (c) => onChild?.({ kill: () => { stop = true; c.kill(); } }); hook({ kill() {} }); const halt = () => { if (stop) throw new Error('durduruldu'); };
  try {
    const a = await assets(uc); halt(); p = await openPage(true, hook); halt(); const { page, base } = p, v = (f) => `${base}/v/${f}`; page.on('console', (m) => ['error', 'warn'].includes(m.type()) && console.warn('[3b]', m.text().slice(0, 300))); page.on('pageerror', (e) => console.error('[3b]', e.message));
    await page.setViewport({ width: w, height: h }); await page.waitForFunction('window.hazir', { timeout: 60_000 }); fs.mkdirSync(dir, { recursive: true }); const k = angleOf(uc.model + uc.hareket);
    await page.evaluate((o) => window.kur(o), { w, h, ...a, model: v(a.model), isik: v(a.isik), arka: v(a.arka), zemin: { ...a.zemin, renk: v(a.zemin.renk), normal: v(a.zemin.normal), puruz: v(a.zemin.puruz) }, agirlik: `${base}/agirlik.tza`, hareket: uc.hareket, aci: 0.55 + (k - 0.5) * 0.3, don: k * 6.28, ornek: samples });
    const t0 = Date.now(); for (let i = 0; i < N; i++) { halt(); fs.writeFileSync(path.join(dir, `${String(i).padStart(4, '0')}.png`), Buffer.from(await page.evaluate((u) => window.kare(u), i / Math.max(1, N - 1)), 'base64')); onProgress(Math.round(((i + 1) / N) * 100), Math.round(((Date.now() - t0) / 1000 / (i + 1)) * (N - i - 1))); }
    await p.close(); p = null; const tmp = `${out}.tmp.mp4`, run = (args) => new Promise((r, j) => { let e = ''; ff = spawn(ffmpegPath(), ['-v', 'error', '-y', ...args], { windowsHide: true }); hook(ff); ff.stderr.on('data', (d) => { e += d; }); ff.on('error', j); ff.on('close', (c) => (c === 0 ? r() : j(new Error(e.slice(-400))))); });
    await run(['-framerate', String(FPS), '-i', path.join(dir, '%04d.png'), '-c:v', 'libx264', '-preset', 'medium', '-crf', '15', '-g', '15', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', tmp]); halt(); const { lum, sat } = frameStats(path.join(dir, `${String(N >> 1).padStart(4, '0')}.png`)); fs.renameSync(tmp, out); return { sure: Math.round(mediaDuration(out) * 100) / 100, lum, sat, tam: true };
  } catch (e) { throw stop ? new Error('durduruldu') : Object.assign(e, { userMessage: '3B sahne çizilemedi. Seçeneği kapatıp yalnız gerçek çekimle deneyebilirsiniz.' }); } finally { await p?.close(); rm(dir); rm(`${out}.tmp.mp4`); }
}
// Yayında yazılması gerekenler: CC BY modellerin adı, yapanı ve lisansı
const credits = (used) => [...new Set(used.flatMap((u) => asScene(u).nesneler.map(credit)).filter(Boolean))];

const PLANS = { genis: 'sahnenin tamamı', yakin: 'ana nesne kadrajı doldurur', detay: 'ana nesnenin bir ayrıntısı, çok yakın' }, SPOTS = { merkez: 'ana nesne', sol: 'solunda', sag: 'sağında', arka: 'arkasında', on: 'önünde, bulanık' };
const one = (v, max) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max), pick = (set, v, or) => (Object.hasOwn(set, v) ? v : or);
// Claude'un sahne tarifini denetler. İlk nesne hep ana nesnedir (merkez).
function cleanScene(u) {
  if (!u || typeof u !== 'object') return null; const L = u.nesneler; if (!Array.isArray(L) || !L.length || L.length > 4) throw new Error('3B sahnede 1-4 nesne olmalı ("nesneler" listesi)');
  const nesneler = L.map((n) => {
    const ara = one(n?.ara, 200).normalize('NFKD').replace(/[^\w\s-]/g, '').replace(/\s+/g, ' ').trim().toLowerCase().slice(0, 60).trim(), boy = Number(n?.boy); if (ara.length < 3) throw new Error('3B nesnenin İngilizce "ara" alanı gerekli'); if (!(boy > 0)) throw new Error('3B nesnenin "boy" alanı metre cinsinden bir sayı olmalı');
    return { ara, ne: one(n.ne, 120) || ara, boy: Math.min(80, Math.max(0.01, boy)), yer: pick(SPOTS, n.yer, 'sag') };
  });
  const k = Math.max(0, nesneler.findIndex((n) => n.yer === 'merkez')), [ana] = nesneler.splice(k, 1); for (const n of nesneler) if (n.yer === 'merkez') n.yer = 'sag';
  return { nesneler: [{ ...ana, yer: 'merkez' }, ...nesneler], plan: pick(PLANS, u.plan, 'genis'), hareket: pick(MOVES, u.hareket, 'yorunge'), ortam: pick(PLACES, u.ortam, 'studyo') };
}
// Eski videolardaki tek nesneli sahne ({ model, ad, hareket, ortam }) yeni biçime çevrilir
const asScene = (u) => (u.nesneler ? u : { nesneler: [{ ara: u.ad, ne: u.ad, boy: 1, yer: 'merkez', model: u.model, ad: u.ad }], plan: 'genis', hareket: u.hareket, ortam: u.ortam });
module.exports = { MOVES, PLACES, PLACE_INFO, PLANS, SPOTS, status, renderScene, credits, cleanScene, asScene };
