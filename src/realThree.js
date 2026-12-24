// Gerçekçi Video'nun 3B sahneleri: senaryodan çıkan nesneler (modelArchive.js) Three.js ile ışın izlenerek çizilir.
// Modeller ilk kullanımda indirilir ve data/3b-varlik içinde saklanır. WebGPU destekli bir ekran kartı gerekir.
const fs = require('fs'), path = require('path'), http = require('http'), crypto = require('crypto');
const { spawn } = require('child_process'), { ffmpegPath, mediaDuration } = require('../server/audio/media'), { frameStats } = require('./frameStats'), { API, CAR, store, get, keep, pull, credit } = require('./modelArchive');

const DIR = path.join(__dirname, '..', 'remotion', 'real3d'), DRACO = path.dirname(require.resolve('three/examples/jsm/libs/draco/gltf/draco_decoder.js')), FPS = 30, SAMPLES = 40;
const MOVES = { yorunge: 'nesnenin çevresinde ağır dönüş', yaklas: 'yavaşça yaklaşma', yuksel: 'alçaktan yükselme' };
// Ortam: [ışık haritası, yüzey dokusu, doku tekrarı, hedef parlaklık, haritanın yönü (arka planı ve ışığı gözle seçildi)]
const PLACES = { studyo: ['brown_photostudio_02', 'black_walnut_veneer_01', 5, 0.4, 4.19], ev: ['comfy_cafe', 'wood_table_001', 5, 0.42, 5.24], atolye: ['artist_workshop', 'wood_table_worn', 6, 0.4, 3.14], gunbatimi: ['belfast_sunset', 'asphalt_02', 7, 0.4, 3.14], orman: ['forest_slope', 'gravelly_sand', 7, 0.4, 3.14], gece: ['cobblestone_street_night', 'asphalt_04', 7, 0.27, 3.14] };
const PLACE_INFO = { studyo: 'fotoğraf stüdyosu', ev: 'sıcak bir oda, ahşap masa', atolye: 'atölye, eski ahşap', gunbatimi: 'açık hava, gün batımı', orman: 'orman, toprak', gece: 'gece sokağı' };
const rm = (p) => { try { fs.rmSync(p, { recursive: true, force: true }); } catch { /* kullanımda olabilir */ } };

// Sahnenin bütün dosyaları (bir kez iner): ışık, yüzey ve modeller. Yollar 3b-varlik içine göredir.
async function assets({ nesneler, ortam }) {
  const [isik, yuzey, tekrar, hedef] = PLACES[ortam], json = async (id) => { const rel = `liste/${id}.json`; await keep(`${API}/files/${id}`, rel); return JSON.parse(fs.readFileSync(path.join(store(), rel), 'utf8')); }, [h, z] = await Promise.all([json(isik), json(yuzey)]), jpg = (k) => (z[k]['2k'] || z[k]['1k']).jpg.url;
  const o = { isik: `isik/${isik}_2k.hdr`, arka: `isik/${isik}_1k.hdr`, zemin: { renk: `yuzey/${yuzey}_renk.jpg`, normal: `yuzey/${yuzey}_normal.jpg`, puruz: `yuzey/${yuzey}_puruz.jpg`, tekrar }, hedef };
  const [dosyalar] = await Promise.all([Promise.all(nesneler.map((n) => pull(n.model))), ...[[h.hdri['2k'].hdr.url, o.isik], [h.hdri['1k'].hdr.url, o.arka], [jpg('Diffuse'), o.zemin.renk], [jpg('nor_gl'), o.zemin.normal], [jpg('Rough'), o.zemin.puruz]].map(([u, f]) => keep(u, f))]); return { ...o, dosyalar };
}

let bundled = null;
const bundle = () => { bundled = bundled || require('esbuild').build({ entryPoints: [path.join(DIR, 'scene.js')], bundle: true, format: 'esm', write: false, minify: true, logLevel: 'error' }).then((r) => Buffer.from(r.outputFiles[0].contents)).catch((e) => { bundled = null; throw e; }); return bundled; };
async function openPage(html, onChild) {
  const pp = require('puppeteer-core'), { chromePath } = require('./brandSite'), exe = chromePath() || (await require('@remotion/renderer').ensureBrowser()).path, js = html ? await bundle() : null, key = crypto.randomBytes(12).toString('hex');
  const srv = http.createServer((q, r) => {
    const u = decodeURIComponent(q.url.split('?')[0]); if (u === `/${key}/`) { r.setHeader('Content-Type', 'text/html'); return r.end(html ? '<body style="margin:0"><script type="module" src="paket.js"></script>' : '<body>'); } if (u === `/${key}/paket.js` && js) { r.setHeader('Content-Type', 'text/javascript'); return r.end(js); }
    const dr = u.startsWith(`/${key}/draco/`) && path.basename(u), base = u === `/${key}/agirlik.tza` ? path.join(DIR, 'rt_hdr_alb_nrm.tza') : /^draco_(wasm_wrapper\.js|decoder\.(js|wasm))$/.test(dr) ? path.join(DRACO, dr) : u.startsWith(`/${key}/v/`) ? path.resolve(store(), u.slice(key.length + 4)) : null; if (!base || (!base.startsWith(path.resolve(store()) + path.sep) && !base.startsWith(DIR) && !base.startsWith(DRACO)) || !fs.existsSync(base)) { r.statusCode = 404; return r.end(); } fs.createReadStream(base).pipe(r);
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
// Sahneyi sayfada kurar. Dönüş: { kare(u) → PNG, close }
async function stage(uc, { w, h, samples, poz, hook, halt }) {
  const S = asScene(uc), a = await assets(S); halt(); const p = await openPage(true, hook);
  try {
    halt(); const { page, base } = p, v = (f) => `${base}/v/${f}`; page.on('console', (m) => ['error', 'warn'].includes(m.type()) && console.warn('[3b]', m.text().slice(0, 300))); page.on('pageerror', (e) => console.error('[3b]', e.message)); await page.setViewport({ width: w, height: h }); await page.waitForFunction('window.hazir', { timeout: 60_000 });
    const nesneler = S.nesneler.map((n, i) => { const k = angleOf(n.model + i) - 0.5; return { dosya: v(a.dosyalar[i]), boy: n.boy, yer: n.yer, araba: n.model === CAR.model, aci: i ? k * 0.9 + ({ sol: 0.35, sag: -0.35 }[n.yer] || 0) : -0.5 + k * 0.3 }; }).map((n, i) => ({ ...n, aci: n.aci + ((S.nesneler[i].don || 0) * Math.PI) / 180 }));
    await page.evaluate((o) => window.kur(o), { w, h, nesneler, isik: v(a.isik), arka: v(a.arka), zemin: { ...a.zemin, renk: v(a.zemin.renk), normal: v(a.zemin.normal), puruz: v(a.zemin.puruz) }, agirlik: `${base}/agirlik.tza`, draco: `${base}/draco/`, hedef: a.hedef, plan: S.plan, hareket: S.hareket, don: PLACES[S.ortam][4] || 0, ornek: samples, poz });
    return { close: p.close, poz: () => page.evaluate(() => window.poz()), kare: async (u) => Buffer.from(await page.evaluate((x) => window.kare(x), u), 'base64') };
  } catch (e) { await p.close(); throw e; }
}
const watch = (onChild) => { const s = { stop: false }; s.hook = (c) => onChild?.({ kill: () => { s.stop = true; c.kill(); } }); s.halt = () => { if (s.stop) throw new Error('durduruldu'); }; s.hook({ kill() {} }); return s; };
// Deneme karesi: yarım boy, az örnek; Claude sahneyi bununla denetler
async function renderStill(uc, jpg, { format, onChild } = {}) {
  const W = watch(onChild), [w, h] = format === 'dikey' ? [540, 960] : [960, 540], png = `${jpg}.png`; let p;
  try { p = await stage(uc, { w, h, samples: 14, ...W }); W.halt(); fs.writeFileSync(png, await p.kare(0.5)); await p.close(); p = null; W.halt(); require('child_process').execFileSync(ffmpegPath(), ['-v', 'error', '-y', '-i', png, '-c:v', 'mjpeg', '-q:v', '3', '-f', 'image2', '-update', '1', jpg], { windowsHide: true }); } catch (e) { throw W.stop ? new Error('durduruldu') : e; } finally { await p?.close(); rm(png); }
}
// Sahneyi kare kare çizer. Çizilen kareler ve pozlama saklanır: yarıda kalan aynı sahne kaldığı kareden sürer. onProgress(yüzde, kalan saniye). Dönüş: { sure, lum, sat, tam }
async function renderScene(uc, out, { format, seconds, onChild, onProgress = () => {}, samples = SAMPLES } = {}) {
  const [w, h] = format === 'dikey' ? [1080, 1920] : [1920, 1080], N = Math.ceil(seconds * FPS), dir = `${out}.kareler`, W = watch(onChild), info = path.join(dir, 'bilgi.json'), imza = JSON.stringify([uc, N, w, h, samples]), png = (i) => path.join(dir, `${String(i).padStart(4, '0')}.png`); let p, ff, poz, tamam = false;
  try {
    try { const o = JSON.parse(fs.readFileSync(info, 'utf8')); if (o.imza === imza) poz = o.poz; } catch { /* ilk çizim */ } if (!poz) rm(dir); fs.mkdirSync(dir, { recursive: true });
    const todo = Array.from({ length: N }, (_, i) => i).filter((i) => !fs.existsSync(png(i)));
    if (todo.length) p = await stage(uc, { w, h, samples, poz, ...W });
    const t0 = Date.now(); for (const [k, i] of todo.entries()) { W.halt(); const b = await p.kare(i / Math.max(1, N - 1)); if (!poz) { poz = await p.poz(); fs.writeFileSync(info, JSON.stringify({ imza, poz })); } fs.writeFileSync(`${png(i)}.yarim`, b); fs.renameSync(`${png(i)}.yarim`, png(i)); onProgress(Math.round(((N - todo.length + k + 1) / N) * 100), Math.round(((Date.now() - t0) / 1000 / (k + 1)) * (todo.length - k - 1))); }
    await p?.close(); p = null; const tmp = `${out}.tmp.mp4`, run = (args) => new Promise((r, j) => { let e = ''; ff = spawn(ffmpegPath(), ['-v', 'error', '-y', ...args], { windowsHide: true }); W.hook(ff); ff.stderr.on('data', (d) => { e += d; }); ff.on('error', j); ff.on('close', (c) => (c === 0 ? r() : j(new Error(e.slice(-400))))); });
    await run(['-framerate', String(FPS), '-i', path.join(dir, '%04d.png'), '-c:v', 'libx264', '-preset', 'medium', '-crf', '15', '-g', '15', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', tmp]); W.halt(); const { lum, sat } = frameStats(png(N >> 1)); fs.renameSync(tmp, out); tamam = true; return { sure: Math.round(mediaDuration(out) * 100) / 100, lum, sat, tam: true };
  } catch (e) { throw W.stop ? new Error('durduruldu') : Object.assign(e, { userMessage: '3B sahne çizilemedi. Seçeneği kapatıp yalnız gerçek çekimle deneyebilirsiniz.' }); } finally { await p?.close(); if (tamam) rm(dir); rm(`${out}.tmp.mp4`); }
}
// Yayında yazılması gerekenler: CC BY modellerin adı, yapanı ve lisansı
const credits = (used) => [...new Set(used.flatMap((u) => asScene(u).nesneler.map(credit)).filter(Boolean))];

const PLANS = { genis: 'sahnenin tamamı', yakin: 'ana nesne kadrajı doldurur', detay: 'ana nesnenin bir ayrıntısı, çok yakın' }, SPOTS = { merkez: 'ana nesne', sol: 'solunda', sag: 'sağında', arka: 'arkasında', on: 'önünde, bulanık' };
const BIG = 6, one = (v, max) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max), pick = (set, v, or) => (Object.hasOwn(set, v) ? v : or);
// Claude'un sahne tarifini denetler. İlk nesne hep ana nesnedir (merkez).
function cleanScene(u) {
  if (!u || typeof u !== 'object') return null; const L = u.nesneler; if (!Array.isArray(L) || !L.length || L.length > 4) throw new Error('3B sahnede 1-4 nesne olmalı ("nesneler" listesi)');
  const nesneler = L.map((n) => {
    const ara = one(n?.ara, 200).normalize('NFKD').replace(/[^\w\s-]/g, '').replace(/\s+/g, ' ').trim().toLowerCase().slice(0, 60).trim(), boy = Number(n?.boy); if (ara.length < 3) throw new Error('3B nesnenin İngilizce "ara" alanı gerekli'); if (!(boy > 0)) throw new Error('3B nesnenin "boy" alanı metre cinsinden bir sayı olmalı'); if (boy > BIG) throw new Error(`3B nesne en fazla ${BIG} metre olabilir (daha büyüğü maket gibi durur); bu sahneyi gerçek çekimle anlat`);
    return { ara, ne: one(n.ne, 120) || ara, boy: Math.max(0.01, boy), yer: pick(SPOTS, n.yer, 'sag') };
  });
  const k = Math.max(0, nesneler.findIndex((n) => n.yer === 'merkez')), [ana] = nesneler.splice(k, 1); for (const n of nesneler) if (n.yer === 'merkez') n.yer = 'sag';
  return { nesneler: [{ ...ana, yer: 'merkez' }, ...nesneler], plan: pick(PLANS, u.plan, 'genis'), hareket: pick(MOVES, u.hareket, 'yorunge'), ortam: pick(PLACES, u.ortam, 'studyo') };
}
// Eski videolardaki tek nesneli sahne ({ model, ad, hareket, ortam }) yeni biçime çevrilir
const asScene = (u) => (u.nesneler ? u : { nesneler: [{ ara: u.ad, ne: u.ad, boy: 1, yer: 'merkez', model: u.model, ad: u.ad }], plan: 'genis', hareket: u.hareket, ortam: u.ortam });
module.exports = { MOVES, PLACES, PLACE_INFO, PLANS, SPOTS, status, renderStill, renderScene, credits, cleanScene, asScene };
