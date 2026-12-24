// Gerçekçi Video görüntüleri: Pexels araması, aday panosu, indirme ve kesilmiş klip. Pexels lisansı ücretsiz ticari kullanıma izin verir.
const fs = require('fs'), path = require('path'), { execFile } = require('child_process');
const { Readable } = require('stream'), { pipeline } = require('stream/promises');
const { ffmpegPath, mediaDuration } = require('../server/audio/media'), { frameStats } = require('./frameStats');

const API = 'https://api.pexels.com/videos/search', MAX_BYTES = 400 * 1024 * 1024, SIZE = { dikey: [1080, 1920], yatay: [1920, 1080] };
const HOSTS = /(^|\.)(pexels\.com|vimeo\.com|vimeocdn\.com)$/;
const safeUrl = (u) => { try { const x = new URL(u); return x.protocol === 'https:' && HOSTS.test(x.hostname) ? x.href : null; } catch { return null; } };
const fail = (m, userMessage, code) => Object.assign(new Error(m), { userMessage, code });
const NO_KEY = 'Pexels anahtarı girilmemiş. Gerçekçi Video sayfasındaki kutuya ücretsiz anahtarınızı ekleyin.';

// En uygun dosya: kırpıldıktan sonra tam boyutu dolduran en küçük mp4; yoksa en büyüğü
function bestFile(files, format) {
  const [W, H] = SIZE[format], ok = files.filter((f) => f.file_type === 'video/mp4' && f.width && f.height && safeUrl(f.link)), k = (f) => Math.min(f.width / W, f.height / H);
  return ok.filter((f) => k(f) >= 1).sort((a, b) => k(a) - k(b) || (b.fps || 0) - (a.fps || 0))[0] || ok.sort((a, b) => k(b) - k(a))[0] || null;
}
const nameOf = (url) => { try { return decodeURIComponent(new URL(url).pathname).split('/').filter(Boolean).pop().replace(/-?\d+$/, '').replace(/-/g, ' ').slice(0, 110); } catch { return ''; } };
function toClip(v, format) {
  const f = bestFile(v.video_files || [], format), kapak = safeUrl(v.image); if (!f || !kapak || !(v.duration > 0) || Math.min(f.width / SIZE[format][0], f.height / SIZE[format][1]) < 0.6) return null;
  return { id: String(v.id), ad: nameOf(v.url), sure: v.duration, kapak, dosya: f.link, sayfa: safeUrl(v.url), kisi: String(v.user?.name || '').slice(0, 80) };
}
async function search(q, format, { fetchImpl = fetch, key = process.env.PEXELS_API_KEY, count = 15 } = {}) {
  if (!key) throw fail('PEXELS_API_KEY yok', NO_KEY, 'NO_KEY');
  let r; try { r = await fetchImpl(`${API}?${new URLSearchParams({ query: q, orientation: format === 'dikey' ? 'portrait' : 'landscape', per_page: String(count) })}`, { headers: { Authorization: key, 'User-Agent': 'video-tool/1.0' }, signal: AbortSignal.timeout(30_000) }); } catch (e) { throw fail(`Pexels: ${e.message}`, 'Pexels\'e ulaşılamadı. İnternet bağlantınızı kontrol edip tekrar deneyin.'); }
  if (r.status === 401 || r.status === 403) throw fail('Pexels anahtarı geçersiz', 'Pexels anahtarı geçersiz. Anahtarı kontrol edip yeniden girin.', 'BAD_KEY');
  if (r.status === 429) throw fail('Pexels sınırı doldu', 'Pexels\'in ücretsiz arama sınırı doldu. Yaklaşık bir saat sonra tekrar deneyin.', 'LIMIT');
  if (!r.ok) throw fail(`Pexels ${r.status}`, 'Pexels şu anda yanıt vermiyor. Biraz sonra tekrar deneyin.');
  return ((await r.json()).videos || []).map((v) => toClip(v, format)).filter(Boolean);
}
// Sahnenin adayları: aramalar sırayla denenir, yeterince uzun olanlar öne alınır
async function candidates(queries, format, need, { want = 6, ...o } = {}) {
  const seen = new Map(); for (const q of queries) { for (const c of await search(q, format, o)) if (!seen.has(c.id)) seen.set(c.id, c); if ([...seen.values()].filter((c) => c.sure >= need).length >= want) break; }
  const L = [...seen.values()]; return [...L.filter((c) => c.sure >= need), ...L.filter((c) => c.sure < need && c.sure >= need * 0.6)].slice(0, want);
}

async function download(url, file, { fetchImpl = fetch, signal } = {}) {
  let u = safeUrl(url), r; for (let hop = 0; ; hop++) { if (!u || hop > 4) throw fail('izin verilmeyen adres', 'Klip indirilemedi. Başka bir klip seçip tekrar deneyin.'); r = await fetchImpl(u, { redirect: 'manual', signal, headers: { 'User-Agent': 'video-tool/1.0' } }); if (r.status < 300 || r.status > 399) break; u = safeUrl(new URL(r.headers.get('location') || '', u).href); }
  if (!r.ok || Number(r.headers.get('content-length')) > MAX_BYTES) throw fail(`klip indirilemedi (${r.status})`, 'Klip indirilemedi. İnternet bağlantınızı kontrol edip tekrar deneyin.');
  let n = 0; const tmp = `${file}.indir`;
  try { await pipeline(Readable.fromWeb(r.body), async function* limit(src) { for await (const d of src) { n += d.length; if (n > MAX_BYTES) throw fail('klip çok büyük', 'Seçilen klip çok büyük. Başka bir klip seçin.'); yield d; } }, fs.createWriteStream(tmp)); fs.renameSync(tmp, file); } finally { fs.rmSync(tmp, { force: true }); }
}
const run = (args, onChild) => new Promise((res, rej) => { const c = execFile(ffmpegPath(), ['-v', 'error', '-y', ...args], { windowsHide: true, maxBuffer: 1 << 24 }, (e, _o, err) => (e ? rej(new Error(String(err || e.message).slice(-400))) : res())); onChild?.(c); });
// Kaynağı tam boyuta kırpar, 30 kareye çevirir. Kısa klipte olduğu kadarı alınır; çizim yavaşlatarak tamamlar. Dönüş: { sure, lum, sat }
async function prepare(src, out, format, need, { onChild } = {}) {
  const [W, H] = SIZE[format], D = mediaDuration(src), len = Math.min(need + 0.4, D), start = Math.max(0, Math.min((D - len) * 0.35, 6)), tmp = `${out}.tmp.mp4`, jpg = `${out}.jpg`;
  try {
    await run(['-ss', start.toFixed(2), '-t', len.toFixed(2), '-i', src, '-an', '-sn', '-dn', '-map', '0:v:0', '-vf', `scale=${W}:${H}:force_original_aspect_ratio=increase:flags=lanczos,crop=${W}:${H},format=yuv420p`, '-r', '30', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '17', '-g', '15', '-movflags', '+faststart', tmp], onChild);
    await run(['-ss', (len / 2).toFixed(2), '-i', tmp, '-frames:v', '1', '-vf', 'scale=160:-2', '-c:v', 'mjpeg', '-f', 'image2', '-update', '1', jpg], onChild);
    const { lum, sat } = frameStats(jpg), sure = mediaDuration(tmp); fs.renameSync(tmp, out); return { sure: Math.round(sure * 100) / 100, lum: Math.round(lum * 1000) / 1000, sat: Math.round(sat * 1000) / 1000 };
  } finally { for (const f of [tmp, jpg]) fs.rmSync(f, { force: true }); }
}

// Aday panosu: satır başına bir sahne, en çok 6 önizleme. Kapakları stüdyo indirir; sayfa internete çıkmaz.
async function sheets(rows, dir, { fetchImpl = fetch, perSheet = 4, onBrowser } = {}) {
  const pp = require('puppeteer-core'), { chromePath } = require('./brandSite'), exe = chromePath() || (await require('@remotion/renderer').ensureBrowser()).path, get = async (u) => { try { const r = await fetchImpl(`${u.split('?')[0]}?auto=compress&cs=tinysrgb&w=420`, { signal: AbortSignal.timeout(20_000) }), type = r.headers.get('content-type') || ''; if (!r.ok || !/^image\/(jpeg|png|webp)/.test(type)) return ''; return `data:${type.split(';')[0]};base64,${Buffer.from(await r.arrayBuffer()).toString('base64')}`; } catch { return ''; } };
  const b = await pp.launch({ executablePath: exe, headless: 'shell' }), out = []; onBrowser?.(b);
  try {
    const page = await b.newPage(); for (let s = 0; s < rows.length; s += perSheet) {
      const part = rows.slice(s, s + perSheet), html = (await Promise.all(part.map(async ({ i, list }) => `<section><h2>Sahne ${i + 1}</h2>${(await Promise.all(list.map((c) => get(c.kapak)))).map((d, k) => `<figure>${d ? `<img src="${d}">` : ''}<b>${k}</b></figure>`).join('')}</section>`))).join('');
      await page.setViewport({ width: 1320, height: 300 }); await page.setContent(`<style>*{margin:0;box-sizing:border-box}body{background:#111;font:700 20px sans-serif;color:#fff;padding:8px}section{display:flex;gap:8px;align-items:center;margin-bottom:8px}h2{width:92px;font-size:18px}figure{position:relative;width:196px;height:200px;background:#333}img{width:100%;height:100%;object-fit:cover}b{position:absolute;left:0;top:0;background:#000;padding:3px 10px}</style>${html}`, { waitUntil: 'load' });
      const f = path.join(dir, `pano-${s}.jpg`); await page.screenshot({ path: f, type: 'jpeg', quality: 80, fullPage: true }); out.push(f);
    }
  } finally { await b.close().catch(() => {}); } return out;
}
module.exports = { SIZE, safeUrl, bestFile, toClip, search, candidates, download, prepare, sheets };
