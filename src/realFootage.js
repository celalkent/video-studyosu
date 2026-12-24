// Gerçekçi Video görüntüleri: Pexels ve Pixabay araması, aday panosu, indirme ve kesilmiş klip. İki lisans da ücretsiz ticari kullanıma izin verir.
const fs = require('fs'), path = require('path'), { execFile } = require('child_process');
const { Readable } = require('stream'), { pipeline } = require('stream/promises');
const { ffmpegPath, mediaDuration } = require('../server/audio/media'), { frameStats } = require('./frameStats');

const API = 'https://api.pexels.com/videos/search', MAX_BYTES = 400 * 1024 * 1024, SIZE = { dikey: [1080, 1920], yatay: [1920, 1080] };
const HOSTS = /(^|\.)(pexels\.com|pixabay\.com|vimeo\.com|vimeocdn\.com)$/;
const safeUrl = (u) => { try { const x = new URL(u); return x.protocol === 'https:' && HOSTS.test(x.hostname) ? x.href : null; } catch { return null; } };
const fail = (m, userMessage, code) => Object.assign(new Error(m), { userMessage, code });
const NO_KEY = 'Görüntü anahtarı girilmemiş. Ayarlar sayfasına ücretsiz Pixabay ya da Pexels anahtarınızı ekleyin.';

// En uygun dosya: kırpıldıktan sonra tam boyutu dolduran en küçük mp4; yoksa en büyüğü
function bestFile(files, format) {
  const [W, H] = SIZE[format], ok = files.filter((f) => f.file_type === 'video/mp4' && f.width && f.height && safeUrl(f.link)), k = (f) => Math.min(f.width / W, f.height / H);
  return ok.filter((f) => k(f) >= 1).sort((a, b) => k(a) - k(b) || (b.fps || 0) - (a.fps || 0))[0] || ok.sort((a, b) => k(b) - k(a))[0] || null;
}
const nameOf = (url) => { try { return decodeURIComponent(new URL(url).pathname).split('/').filter(Boolean).pop().replace(/-?\d+$/, '').replace(/-/g, ' ').slice(0, 110); } catch { return ''; } };
function toClip(v, format) {
  const f = bestFile(v.video_files || [], format), kapak = safeUrl(v.image); if (!f || !kapak || !(v.duration > 0) || Math.min(f.width / SIZE[format][0], f.height / SIZE[format][1]) < 0.6) return null;
  return { id: String(v.id), ad: nameOf(v.url), sure: v.duration, kapak, dosya: f.link, sayfa: safeUrl(v.url), kisi: String(v.user?.name || '').slice(0, 80), kaynak: 'Pexels' };
}
// Pixabay'de yön süzgeci yoktur: dikey videoda önce dikey çekimler, sonra kırpınca net kalan büyük yatay çekimler gelir
function fromPixabay(v, format) {
  const files = Object.values(v.videos || {}).filter((f) => f?.url).map((f) => ({ file_type: 'video/mp4', width: f.width, height: f.height, link: f.url })), f = bestFile(files, format), kapak = safeUrl((v.videos?.medium || v.videos?.small || {}).thumbnail); if (!f || !kapak || !(v.duration > 0) || Math.min(f.width / SIZE[format][0], f.height / SIZE[format][1]) < 0.56) return null;
  return { id: `px${v.id}`, ad: String(v.tags || '').slice(0, 110), sure: v.duration, kapak, dosya: f.link, sayfa: safeUrl(v.pageURL), kisi: String(v.user || '').slice(0, 80), kaynak: 'Pixabay', dik: f.height > f.width };
}
// Görüntü kaynakları. Hangisinin anahtarı girildiyse o kullanılır; ikisi de varsa sonuçlar birleşir.
const SOURCES = {
  pexels: { ad: 'Pexels', env: 'PEXELS_API_KEY', re: /^[A-Za-z0-9]{30,100}$/, istek: (q, format, key, count) => [`${API}?${new URLSearchParams({ query: q, orientation: format === 'dikey' ? 'portrait' : 'landscape', per_page: String(count) })}`, { Authorization: key }],
    oku: (o, format) => (o.videos || []).map((v) => toClip(v, format)).filter(Boolean) },
  pixabay: { ad: 'Pixabay', env: 'PIXABAY_API_KEY', re: /^\d{3,12}-[a-f0-9]{20,60}$/, istek: (q, format, key) => [`https://pixabay.com/api/videos/?${new URLSearchParams({ key, q, video_type: 'film', safesearch: 'true', min_height: '1080', per_page: '60' })}`, {}],
    oku: (o, format) => (o.hits || []).map((v) => fromPixabay(v, format)).filter(Boolean).sort((a, b) => (format === 'dikey' ? b.dik - a.dik : a.dik - b.dik)).map(({ dik, ...c }) => c) },
};
const sourceOf = (key) => Object.keys(SOURCES).find((k) => SOURCES[k].re.test(key)) || null, active = () => Object.keys(SOURCES).filter((k) => process.env[SOURCES[k].env]);
async function ask(kaynak, q, format, { fetchImpl, key, count }) {
  const S = SOURCES[kaynak], [url, headers] = S.istek(q, format, key, count); let r;
  try { r = await fetchImpl(url, { headers: { ...headers, 'User-Agent': 'video-tool/1.0' }, signal: AbortSignal.timeout(30_000) }); } catch (e) { throw fail(`${S.ad}: ${String(e.message).replaceAll(key, '***')}`, `${S.ad} sitesine ulaşılamadı. İnternet bağlantınızı kontrol edip tekrar deneyin.`); }
  if ([400, 401, 403].includes(r.status)) throw fail(`${S.ad} anahtarı geçersiz`, `${S.ad} anahtarı geçersiz. Anahtarı kontrol edip yeniden girin.`, 'BAD_KEY');
  if (r.status === 429) throw fail(`${S.ad} sınırı doldu`, `${S.ad} ücretsiz arama sınırı doldu. Bir süre sonra tekrar deneyin.`, 'LIMIT');
  if (!r.ok) throw fail(`${S.ad} ${r.status}`, `${S.ad} şu anda yanıt vermiyor. Biraz sonra tekrar deneyin.`);
  return S.oku(await r.json(), format);
}
// Aynı arama 24 saat diskten yanıtlanır (Pixabay koşulu); anahtar dosyaya yazılmaz
const cacheFile = (...a) => path.join(process.env.DATA_DIR || path.join(__dirname, '..', 'data'), 'stok-arama', `${require('crypto').createHash('sha1').update(a.join('|')).digest('hex')}.json`), DAY = 864e5;
async function cached(kaynak, q, format, o) {
  const f = cacheFile(kaynak, q, format, o.count); try { if (Date.now() - fs.statSync(f).mtimeMs < DAY) return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { /* yok ya da bozuk */ }
  const L = await ask(kaynak, q, format, o); try { fs.mkdirSync(path.dirname(f), { recursive: true }); for (const x of fs.readdirSync(path.dirname(f))) { const y = path.join(path.dirname(f), x); if (Date.now() - fs.statSync(y).mtimeMs > DAY) fs.rmSync(y, { force: true }); } fs.writeFileSync(f, JSON.stringify(L)); } catch { /* önbellek şart değil */ } return L;
}
// key verilirse yalnız o anahtar denenir (kaydetmeden önceki sınama); yoksa kayıtlı kaynaklar aranır
async function search(q, format, { fetchImpl = fetch, key, count = 15 } = {}) {
  if (key !== undefined) { const k = sourceOf(key) || 'pexels'; if (!key) throw fail('anahtar yok', NO_KEY, 'NO_KEY'); return ask(k, q, format, { fetchImpl, key, count }); }
  const on = active(); if (!on.length) throw fail('anahtar yok', NO_KEY, 'NO_KEY');
  const R = await Promise.allSettled(on.map((k) => cached(k, q, format, { fetchImpl, key: process.env[SOURCES[k].env], count }))), L = R.filter((r) => r.status === 'fulfilled').map((r) => r.value); if (!L.length) throw R[0].reason;
  const out = []; for (let i = 0; i < Math.max(...L.map((x) => x.length)); i++) for (const x of L) if (x[i]) out.push(x[i]); return out;
}
// Aramanın kaçta kaçı klibin etiketlerinde geçiyor (0-1). Pixabay dar aramalara ilgisiz ama popüler klipler de ekler; onları bu ayıklar.
const SKIP = new Set('a an and at by in into of off on the through to turning with close closeup up slow motion dark night'.split(' ')), stem = (w) => w.replace(/(ing|ers?|ed|es|s)$/, '').replace(/(.)\1$/, '$1');
const stems = (s) => String(s).toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 2);
function relevance(q, ad) {
  const all = stems(q), key = all.filter((w) => !SKIP.has(w)), Q = [...new Set((key.length ? key : all).map(stem))], A = new Set(stems(ad).map(stem)); if (!Q.length) return 1;
  const hit = Q.filter((w) => [...A].some((a) => a === w || (w.length > 3 && a.startsWith(w)) || (a.length > 3 && w.startsWith(a)))).length, animal = (t) => /\b(animals?|wildlife|birds?|horses?|cats?|dogs?|pets?|mammals?|insects?|fish|livestock)\b/i.test(t);
  return hit / Q.length - (animal(ad) && !animal(q) ? 0.35 : 0); // insan aranırken hayvan çıkmasın
}
// Sahnenin adayları: her aramadan ilgili olanlar toplanır; en ilgili, yeterince uzun ve biçime uygun olan öne gelir
async function candidates(queries, format, need, { want = 6, ...o } = {}) {
  const seen = new Map(); let n = 0;
  for (const [k, q] of queries.entries()) {
    for (const c of await search(q, format, o)) { const puan = c.kaynak === 'Pixabay' ? relevance(q, c.ad) : 0.8, s = puan - k * 0.08 + (c.sure >= need ? 0 : -0.25), old = seen.get(c.id); if (puan < 0.5 || c.sure < need * 0.6) continue; if (!old || old.s < s) seen.set(c.id, { c, s, n: old?.n ?? n++ }); }
    if ([...seen.values()].filter((x) => x.s > 0.6).length >= want) break;
  }
  return [...seen.values()].sort((a, b) => b.s - a.s || a.n - b.n).slice(0, want).map((x) => x.c);
}

async function download(url, file, { fetchImpl = fetch, signal } = {}) {
  let u = safeUrl(url), r; for (let hop = 0; ; hop++) { if (!u || hop > 4) throw fail('izin verilmeyen adres', 'Klip indirilemedi. Başka bir klip seçip tekrar deneyin.'); r = await fetchImpl(u, { redirect: 'manual', signal, headers: { 'User-Agent': 'video-tool/1.0' } }); if (r.status < 300 || r.status > 399) break; u = safeUrl(new URL(r.headers.get('location') || '', u).href); }
  if (!r.ok || Number(r.headers.get('content-length')) > MAX_BYTES) throw fail(`klip indirilemedi (${r.status})`, 'Klip indirilemedi. İnternet bağlantınızı kontrol edip tekrar deneyin.');
  let n = 0; const tmp = `${file}.indir`;
  try { await pipeline(Readable.fromWeb(r.body), async function* limit(src) { for await (const d of src) { n += d.length; if (n > MAX_BYTES) throw fail('klip çok büyük', 'Seçilen klip çok büyük. Başka bir klip seçin.'); yield d; } }, fs.createWriteStream(tmp)); fs.renameSync(tmp, file); } finally { fs.rmSync(tmp, { force: true }); }
}
const run = (args, onChild) => new Promise((res, rej) => { const c = execFile(ffmpegPath(), ['-v', 'error', '-y', ...args], { windowsHide: true, maxBuffer: 1 << 24 }, (e, _o, err) => (e ? rej(new Error(String(err || e.message).slice(-400))) : res())); onChild?.(c); });
// Çekimin kendi sesinin ortalama düzeyi (0 = ses yok ya da sessiz)
async function clipLevel(file, tmp, onChild) {
  try { await run(['-i', file, '-map', '0:a:0', '-ac', '1', '-ar', '16000', '-c:a', 'pcm_s16le', tmp], onChild); const b = fs.readFileSync(tmp), o = b.indexOf('data') + 8, n = (b.length - o) >> 1; let s = 0; for (let i = 0; i < n; i++) s += (b.readInt16LE(o + i * 2) / 32768) ** 2; const r = n ? Math.sqrt(s / n) : 0; return r < 0.0008 ? 0 : Math.round(r * 10000) / 10000; } catch { return 0; } finally { fs.rmSync(tmp, { force: true }); }
}
// Kaynağı tam boyuta kırpar, 30 kareye çevirir. Kısa klipte olduğu kadarı alınır; çizim yavaşlatarak tamamlar. Dönüş: { sure, lum, sat }
async function prepare(src, out, format, need, { onChild } = {}) {
  const [W, H] = SIZE[format], D = mediaDuration(src), len = Math.min(need + 0.4, D), start = Math.max(0, Math.min((D - len) * 0.35, 6)), tmp = `${out}.tmp.mp4`, jpg = `${out}.jpg`;
  try {
    await run(['-ss', start.toFixed(2), '-t', len.toFixed(2), '-i', src, '-sn', '-dn', '-map', '0:v:0', '-map', '0:a:0?', '-c:a', 'aac', '-ar', '48000', '-ac', '2', '-vf', `scale=${W}:${H}:force_original_aspect_ratio=increase:flags=lanczos,crop=${W}:${H},format=yuv420p`, '-r', '30', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '17', '-g', '15', '-movflags', '+faststart', tmp], onChild);
    await run(['-ss', (len / 2).toFixed(2), '-i', tmp, '-frames:v', '1', '-vf', 'scale=160:-2', '-c:v', 'mjpeg', '-f', 'image2', '-update', '1', jpg], onChild);
    const { lum, sat } = frameStats(jpg), sure = mediaDuration(tmp), ses = await clipLevel(tmp, `${out}.wav`, onChild); fs.renameSync(tmp, out); return { sure: Math.round(sure * 100) / 100, lum: Math.round(lum * 1000) / 1000, sat: Math.round(sat * 1000) / 1000, ses };
  } finally { for (const f of [tmp, jpg]) fs.rmSync(f, { force: true }); }
}

// Aday panosu: satır başına bir sahne, en çok 6 önizleme. Kapakları stüdyo indirir; sayfa internete çıkmaz.
async function sheets(rows, dir, { fetchImpl = fetch, perSheet = 4, onBrowser } = {}) {
  const pp = require('puppeteer-core'), { chromePath } = require('./brandSite'), exe = chromePath() || (await require('@remotion/renderer').ensureBrowser()).path, get = async (u) => { try { const r = await fetchImpl(/pexels\.com/.test(u) ? `${u.split('?')[0]}?auto=compress&cs=tinysrgb&w=420` : u, { signal: AbortSignal.timeout(20_000) }), type = r.headers.get('content-type') || ''; if (!r.ok || !/^image\/(jpeg|png|webp)/.test(type)) return ''; return `data:${type.split(';')[0]};base64,${Buffer.from(await r.arrayBuffer()).toString('base64')}`; } catch { return ''; } };
  const b = await pp.launch({ executablePath: exe, headless: 'shell' }), out = []; onBrowser?.(b);
  try {
    const page = await b.newPage(); for (let s = 0; s < rows.length; s += perSheet) {
      const part = rows.slice(s, s + perSheet), html = (await Promise.all(part.map(async ({ i, list, ad }) => `<section><h2>${ad || `Sahne ${i + 1}`}</h2>${(await Promise.all(list.map((c) => get(c.kapak)))).map((d, k) => `<figure>${d ? `<img src="${d}">` : ''}<b>${k}</b></figure>`).join('')}</section>`))).join('');
      await page.setViewport({ width: 1320, height: 300 }); await page.setContent(`<style>*{margin:0;box-sizing:border-box}body{background:#111;font:700 20px sans-serif;color:#fff;padding:8px}section{display:flex;gap:8px;align-items:center;margin-bottom:8px}h2{width:92px;font-size:18px}figure{position:relative;width:196px;height:200px;background:#333}img{width:100%;height:100%;object-fit:cover}b{position:absolute;left:0;top:0;background:#000;padding:3px 10px}</style>${html}`, { waitUntil: 'load' });
      const f = path.join(dir, `pano-${s}.jpg`); await page.screenshot({ path: f, type: 'jpeg', quality: 80, fullPage: true }); out.push(f);
    }
  } finally { await b.close().catch(() => {}); } return out;
}
module.exports = { SIZE, SOURCES, sourceOf, active, safeUrl, bestFile, toClip, search, relevance, candidates, download, prepare, sheets };
