// Marka Stüdyosu: site adresi → site gezilir (brandSite.js) → Claude senaryoyu yazar (brandPlan.js) → ses → Remotion videosu.
//   data/brand/<kullanıcı>/<mr-…>.json (senaryo), <mr-…>.<dikey|yatay>.mp4 ve .jpg, site-<grup>/ (ekran görüntüleri; iki dil ortak kullanır)
const fs = require('fs');
const path = require('path');
const http = require('http');
const crypto = require('crypto');
const { spawn, execFileSync } = require('child_process');
const { KEY_HEADER, collect, parseUrl, showHost } = require('./brandSite'), { studioPublish } = require('./studioPublish');
const { SECONDS, planBrand, translateBrand, cleanPlan } = require('./brandPlan');
const { VOICES, panelVoices, voiceOf, sameSource } = require('./inkVoices');
const { checkVoice } = require('./inkVideo');
const { TURLER, TARZLAR, pickLook, pickOpening, withLayouts } = require('./brandChoice');
const { access } = require('./users');

const ID_RE = /^mr-[a-f0-9]{16}$/, FORMATS = ['dikey', 'yatay'], MAX_NOTE = 400, MAX_TOPIC = 120, MAX_FEATURE = 600, SOUND_TIMEOUT_MS = 10 * 60_000;
const LANG_NAME = { tr: 'Türkçe', en: 'İngilizce' }, KEEP_LINE = 'Şu anda bir marka videosu hazırlanıyor. Lütfen bitmesini bekleyin.';
const root = () => path.join(path.resolve(process.env.DATA_DIR || path.join(__dirname, '..', 'data')), 'brand');
const dirOf = (user) => path.join(root(), String(user).replace(/[^\w.-]/g, '_'));
const fileOf = (user, id, ext = 'json') => path.join(dirOf(user), `${id}.${ext}`), siteDir = (user, grup) => path.join(dirOf(user), `site-${grup}`);
const rm = (p) => { try { fs.rmSync(p, { recursive: true, force: true }); } catch { /* kullanımda olabilir */ } };
const newId = () => `mr-${crypto.randomBytes(8).toString('hex')}`;

function load(user, id) { if (!ID_RE.test(String(id))) return null; try { return JSON.parse(fs.readFileSync(fileOf(user, id), 'utf8')); } catch { return null; } }
function save(user, v) { fs.mkdirSync(dirOf(user), { recursive: true }); const f = fileOf(user, v.id); fs.writeFileSync(`${f}.tmp`, JSON.stringify(v, null, 2)); fs.renameSync(`${f}.tmp`, f); }
function list(user) { let files = []; try { files = fs.readdirSync(dirOf(user)).filter((f) => /^mr-[a-f0-9]{16}\.json$/.test(f)); } catch { /* henüz yok */ } return files.map((f) => load(user, f.slice(0, -5))).filter(Boolean).sort((a, b) => b.created_at.localeCompare(a.created_at)); }
// Aynı sitenin önceki hikâyeleri, yeniden eskiye; bir videonun iki dili tek sayılır
const pastStories = (user, url) => { const seen = new Set(); return list(user).filter((v) => v.url && hostOf(v.url) === hostOf(url) && !seen.has(v.grup) && seen.add(v.grup)).map((v) => v.story); };
const openingOf = (s) => [s.cekimler[0], s].map((x) => String(x.baslik || x.soru || x.once || '').replace(/\*/g, '')).filter(Boolean).join(' / ');
const loadSite = (user, grup) => JSON.parse(fs.readFileSync(path.join(siteDir(user, grup), 'site.json'), 'utf8'));

// Kayıtlı siteler: siteler.json. Video üretilen site kendiliğinden eklenir; dosya henüz yoksa eski videoların siteleri listelenir
const MAX_SITES = 60, sitesFile = (user) => path.join(dirOf(user), 'siteler.json');
const siteKey = (u) => { const x = new URL(u); return crypto.createHash('sha1').update(`${x.hostname.replace(/^www\./, '')}${x.port}${x.pathname.replace(/\/$/, '')}${x.search}`).digest('hex').slice(0, 12); };
const siteRow = (url, o = {}) => ({ id: siteKey(url), url, host: showHost(new URL(url).hostname), ad: o.ad || '', renk: o.renk || '' });
function loadSites(user) {
  try { const l = JSON.parse(fs.readFileSync(sitesFile(user), 'utf8')); if (Array.isArray(l)) return l; } catch (e) { if (e.code !== 'ENOENT') console.warn(`[marka] kayıtlı siteler okunamadı: ${e.message}`); }
  const seen = new Set(); return list(user).filter((v) => v.url).map((v) => siteRow(v.url, { ad: v.marka, renk: v.renk })).filter((s) => !seen.has(s.id) && seen.add(s.id));
}
const publicSites = (l) => l.map(({ anahtar, ...s }) => ({ ...s, anahtarli: !!anahtar })), hostOf = (u) => new URL(u).hostname.replace(/^www\./, ''); // anahtarın kendisi listede gönderilmez
const keyFor = (user, url) => loadSites(user).find((s) => s.anahtar && hostOf(s.url) === hostOf(url))?.anahtar || null;
function saveSites(user, l) { fs.mkdirSync(dirOf(user), { recursive: true }); const f = sitesFile(user); fs.writeFileSync(`${f}.tmp`, JSON.stringify(l, null, 1)); fs.renameSync(`${f}.tmp`, f); return l; }
function addSite(user, url, o) { const row = siteRow(url, o), l = loadSites(user), old = l.find((s) => s.id === row.id); return saveSites(user, [{ ...row, ad: row.ad || old?.ad || '', renk: row.renk || old?.renk || '', ...(old?.anahtar ? { anahtar: old.anahtar } : {}) }, ...l.filter((s) => s.id !== row.id)].slice(0, MAX_SITES)); }

// Görüntüler ve ses, çizim süresince yalnız bu bilgisayara açık, adresi tahmin edilemeyen küçük bir sunucudan verilir
const MIME = { jpg: 'image/jpeg', png: 'image/png', svg: 'image/svg+xml', webp: 'image/webp', gif: 'image/gif', ico: 'image/x-icon', wav: 'audio/wav', mp4: 'video/mp4' };
function serve(dir, wavFile) {
  const key = crypto.randomBytes(12).toString('hex');
  const srv = http.createServer((req, res) => {
    const m = req.url.match(/^\/([a-f0-9]+)\/([\w-]+\.(\w+))(?:\?.*)?$/), f = m && m[1] === key && MIME[m[3]] ? (m[2] === 'ses.wav' ? wavFile : path.join(dir, m[2])) : null;
    if (!f || !fs.existsSync(f)) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { 'Content-Type': MIME[m[3]], 'Content-Length': fs.statSync(f).size, 'Access-Control-Allow-Origin': '*' }); if (req.method === 'HEAD') return res.end(); fs.createReadStream(f).pipe(res);
  });
  return new Promise((r, j) => { srv.on('error', j); srv.listen(0, '127.0.0.1', () => r({ base: `http://127.0.0.1:${srv.address().port}/${key}`, close: () => { srv.close(); srv.closeAllConnections?.(); } })); });
}
function makeSound(story, out, { onChild, onProgress } = {}) {
  return new Promise((resolve, reject) => {
    const src = `${out}.hikaye.json`; fs.writeFileSync(src, JSON.stringify(story));
    const child = spawn(process.execPath, [path.join(__dirname, '..', 'scripts', 'brand-sound.js'), src, out], { windowsHide: true }); onChild?.(child);
    let err = ''; const timer = setTimeout(() => child.kill(), SOUND_TIMEOUT_MS), end = (f, x) => { clearTimeout(timer); rm(src); f(x); };
    child.stdout.on('data', (d) => { const m = String(d).match(/SES (\d+)/g); if (m) onProgress?.(Number(m[m.length - 1].slice(4))); });
    child.stderr.on('data', (d) => { err = (err + d).slice(-1500); }); child.on('error', (e) => end(reject, e));
    child.on('close', (code) => { if (code === 0) return end(resolve, JSON.parse(fs.readFileSync(`${out}.json`, 'utf8'))); const k = err.match(/KULLANICI (.+)/); end(reject, Object.assign(new Error(err.trim() || `çıkış kodu ${code}`), { userMessage: k ? k[1].trim() : 'Seslendirme yapılamadı. İnternet bağlantınızı kontrol edip tekrar deneyin.' })); });
  });
}
// Bir dilin bütün biçimleri: ses bir kez üretilir, her biçim ayrı çizilir. onVideo(biçim, mp4, jpg) biten her video için çağrılır.
async function renderBrand({ story, site, dir, tmp, formats }, { onChild, onStage = () => {}, onVideo, stopped = () => false }) {
  const { renderComposition } = require('./render'), { makeCancelSignal } = require('@remotion/renderer'), { ffmpegPath } = require('../server/audio/media');
  const snd = `${tmp}.wav`; onStage('voice', 0); let web;
  try {
    const { frames, shots } = await makeSound(story, snd, { onChild, onProgress: (p) => onStage('voice', p) }); web = await serve(dir, snd);
    const { metin, ...slim } = { ...site, host: showHost(site.host) };
    for (const [i, format] of formats.entries()) {
      if (stopped()) throw new Error('durduruldu');
      const out = `${tmp}.${format}.mp4`, jpg = `${tmp}.${format}.jpg`, { cancelSignal, cancel } = makeCancelSignal(); onStage('render', 0, i); onChild?.({ kill: cancel });
      try {
        await renderComposition('BrandVideo', { site: slim, cekimler: story.cekimler, shots, tarz: story.tarz || 'enerjik', dil: story.dil, base: web.base, ses: `${web.base}/ses.wav`, altyazi: story.altyazi !== false, format, frames }, out, { cancelSignal, crf: 19, onProgress: (p) => onStage('render', Math.round(p * 100), i) });
        const k = Math.max(0, story.cekimler.findIndex((c) => c.tip === 'acilis')), t = shots[k].from + Math.min(2.2, (shots[k].to - shots[k].from) * 0.8);
        execFileSync(ffmpegPath(), ['-v', 'error', '-y', '-ss', t.toFixed(2), '-i', out, '-frames:v', '1', '-c:v', 'mjpeg', '-q:v', '3', '-f', 'image2pipe', jpg], { windowsHide: true }); await onVideo(format, out, jpg);
      } finally { rm(out); rm(jpg); }
    }
  } finally { web?.close(); rm(snd); rm(`${snd}.json`); }
}

// --- rotalar ----------------------------------------------------------------------------------------------
function registerBrandRoutes(app, deps = {}) {
  const gather = deps.collect || collect, render = deps.render || renderBrand, voiceCheck = deps.render ? async () => {} : checkVoice, jobs = new Map(); let running = null; (app.locals.isler ||= []).push(() => running);
  const err = (res, status, error) => res.status(status).json({ error });
  const jobView = (j) => (j ? { id: j.id, kind: j.kind, status: j.status, progress: j.progress, konu: j.konu, adim: j.adim, adimlar: j.adimlar, error: j.error || null, videoId: j.videoId || null, startedAt: j.startedAt } : null);
  const summary = (v) => ({ id: v.id, host: showHost(v.host), marka: v.marka, renk: v.renk, baslik: v.story.baslik, sure: v.story.sure, dil: v.story.dil, tur: v.story.tur || (v.ozellik ? 'ozellik' : 'tanitim'), tarz: v.story.tarz || 'enerjik', formatlar: v.formatlar, created_at: v.created_at, updated_at: v.updated_at || v.created_at });
  const voices = panelVoices(true), voicesFor = (v) => { const L = voices[v.story.dil], me = voiceOf(v.story.dil, v.story.ses); return L.some((x) => x.id === me.id) ? L : [...L, { id: me.id, ad: me.ad, cins: me.cins, kaynak: me.kaynak }]; }; // eski videonun kendi sesi listede kalır
  const siblings = (user, v) => list(user).filter((x) => x.id !== v.id && x.grup === v.grup);
  const options = (b, old = {}) => ({ muzik: b.muzik === undefined ? old.muzik !== false : b.muzik !== false, altyazi: b.altyazi === undefined ? old.altyazi !== false : b.altyazi !== false, anlatim: b.anlatim === undefined ? old.anlatim !== false : b.anlatim !== false });

  const address = (v) => { try { const u = new URL(v.url); return `${u.protocol}//${showHost(u.hostname)}${u.pathname.replace(/\/$/, '')}`; } catch { return `https://${showHost(v.host)}`; } };
  const yayin = studioPublish(app, '/api/brand', { load, fileOf, chat: deps.publishChat || deps.chat, source: (v) => ({ topic: v.konu || v.ozellik || `${v.marka} tanıtımı`, title: v.story.baslik, narration: v.story.cekimler.map((c) => c.metin).join(' '), format: v.formatlar[0], ek: address(v), marka: { ad: v.marka } }) });
  // Bir dilin videolarını çizer; biten her biçim hemen kaydedilir, iş yarıda kalsa da kaybolmaz
  async function produce(job, v, formats, first) {
    await voiceCheck(v.story); if (job.stopped) return;
    const site = loadSite(job.user, v.grup), tmp = path.join(dirOf(job.user), `${v.id}.yeni`);
    await render({ story: v.story, site, dir: siteDir(job.user, v.grup), tmp, formats }, {
      stopped: () => job.stopped, onChild: (c) => { job.child = c; if (job.stopped) c.kill(); },
      onStage: (status, progress, i = 0) => { if (!job.stopped) Object.assign(job, { status, progress, adim: first + i }); },
      onVideo: (f, mp4, jpg) => { if (job.stopped) throw new Error('durduruldu'); fs.renameSync(mp4, fileOf(job.user, v.id, `${f}.mp4`)); fs.renameSync(jpg, fileOf(job.user, v.id, `${f}.jpg`)); v.formatlar = FORMATS.filter((x) => x === f || v.formatlar.includes(x)); v.updated_at = new Date().toISOString(); save(job.user, v); job.videoId = job.videoId || v.id; },
    }).catch((e) => { throw Object.assign(e, { userMessage: e.userMessage || 'Video çizilirken bir hata oluştu. Lütfen tekrar deneyin.' }); });
  }
  function start(req, kind, konu, status, count, work) {
    const job = { id: crypto.randomBytes(8).toString('hex'), user: req.session.user, kind, konu, status, progress: 0, adim: 1, adimlar: count, startedAt: Date.now() }; running = job; jobs.set(job.user, job);
    work(job).then(() => { if (!job.stopped) Object.assign(job, { status: 'done', progress: 100 }); }).catch((e) => { if (job.stopped) return; console.error(`[marka] ${konu}: ${e.message}`); Object.assign(job, { status: 'error', error: e.userMessage || 'Senaryo yazılamadı (Claude yanıt vermedi ya da kullanım sınırı doldu). Biraz sonra tekrar deneyin.' }); }).finally(() => { job.child = null; if (running === job) running = null; });
    return jobView(job);
  }
  const ai = (job) => ({ chat: deps.chat, onChild: (c) => { job.child = c; if (job.stopped) c.kill(); } });
  async function translated(job, v, dil, formats, first) {
    Object.assign(job, { status: 'translate', progress: 0, adim: first }); const site = loadSite(job.user, v.grup), sesler = { ...v.story.sesler, [dil]: sameSource(v.story, dil) }, story = await translateBrand(v.story, site, dil, { ...ai(job), not: [v.not, v.konu, v.ozellik].filter(Boolean).join(' ') }); if (job.stopped) return;
    const next = { ...v, id: newId(), formatlar: [], created_at: new Date().toISOString(), updated_at: undefined, story: { ...story, sesler, ses: sesler[dil], muzik: v.story.muzik, altyazi: v.story.altyazi, anlatim: v.story.anlatim } };
    await produce(job, next, formats, first); await yayin.pack(job, next);
  }

  app.get('/api/brand', (req, res) => res.json({ videos: list(req.session.user).map(summary), voices, seconds: SECONDS, turler: Object.keys(TURLER), tarzlar: TARZLAR, sites: publicSites(loadSites(req.session.user)), konuSekmesi: !!access(req.session.user)?.ekler.includes('marka-konu') }));
  app.post('/api/brand/sites', (req, res) => { let url; try { url = parseUrl(req.body?.url); } catch (e) { return err(res, 400, e.userMessage); } res.json({ sites: publicSites(addSite(req.session.user, url.href)) }); });
  app.delete('/api/brand/sites/:site', (req, res) => res.json({ sites: publicSites(saveSites(req.session.user, loadSites(req.session.user).filter((s) => s.id !== req.params.site))) }));
  // Ziyaret anahtarı: kendi sitesinin bot kalkanı stüdyoyu tanısın diye. GET gösterir, POST üretir ya da yeniler, DELETE kaldırır
  const keyRoute = (change) => (req, res) => {
    const user = req.session.user, l = loadSites(user), s = l.find((x) => x.id === req.params.site); if (!s) return err(res, 404, 'Kayıtlı site bulunamadı.');
    if (change) { change(s); saveSites(user, l); } res.set('Cache-Control', 'no-store').json({ baslik: KEY_HEADER, anahtar: s.anahtar || null, sites: publicSites(l) });
  };
  app.get('/api/brand/sites/:site/key', keyRoute()); app.post('/api/brand/sites/:site/key', keyRoute((s) => { s.anahtar = crypto.randomBytes(24).toString('hex'); })); app.delete('/api/brand/sites/:site/key', keyRoute((s) => { delete s.anahtar; }));
  app.post('/api/brand', (req, res) => {
    const b = req.body || {}, line = (x) => String(x || '').replace(/\s+/g, ' ').trim(), not = line(b.not), konu = line(b.konu), ozellik = line(b.ozellik), sure = Number(b.sure) || 45, dil = b.dil === 'en' ? 'en' : 'tr', both = b.dil === 'ikisi', formats = b.format === 'ikisi' ? FORMATS : [b.format || 'dikey'], tur = b.tur || (ozellik ? 'ozellik' : 'tanitim'), look = b.tarz || 'otomatik'; let url;
    try { url = parseUrl(b.url); } catch (e) { return err(res, 400, e.userMessage); }
    if (not.length > MAX_NOTE) return err(res, 400, `Not en fazla ${MAX_NOTE} karakter olabilir.`);
    if (konu.length > MAX_TOPIC) return err(res, 400, `Konu en fazla ${MAX_TOPIC} karakter olabilir.`);
    if (ozellik.length > MAX_FEATURE) return err(res, 400, `Anlatılacak özellik en fazla ${MAX_FEATURE} karakter olabilir.`);
    if (konu && !ozellik) return err(res, 400, 'Anlatılacak özelliği de yazın.');
    if (!Object.hasOwn(TURLER, tur)) return err(res, 400, 'Seçilen video türü bulunamadı.');
    if (tur === 'ozellik' && !ozellik) return err(res, 400, 'Anlatılacak özelliği yazın.');
    if (look !== 'otomatik' && !TARZLAR.includes(look)) return err(res, 400, 'Seçilen görünüm bulunamadı.');
    if (!SECONDS.includes(sure)) return err(res, 400, 'Süre 30, 45, 60 ya da 90 saniye olmalı.');
    if (!formats.every((f) => FORMATS.includes(f))) return err(res, 400, 'Seçilen video biçimi bulunamadı.');
    for (const d of ['tr', 'en']) if (b.sesler?.[d] && !VOICES[d].some((v) => v.id === b.sesler[d])) return err(res, 400, 'Seçilen ses bulunamadı. Sayfayı yenileyip tekrar seçin.');
    if (running) return err(res, 409, KEEP_LINE);
    const id = newId(), grup = id.slice(3), user = req.session.user, sesler = { tr: voiceOf('tr', b.sesler?.tr).id, en: voiceOf('en', b.sesler?.en).id };
    res.status(202).json({ job: start(req, 'create', showHost(url.hostname), 'site', formats.length * (both ? 2 : 1), async (job) => {
      try {
        const dir = siteDir(user, grup), site = await gather(url.href, dir, { anahtar: keyFor(user, url.href), onProgress: (p) => { if (!job.stopped) job.progress = Math.round(p); }, onBrowser: (br) => { job.child = { kill: () => br.close().catch(() => {}) }; if (job.stopped) job.child.kill(); } }); if (job.stopped) return;
        fs.writeFileSync(path.join(dir, 'site.json'), JSON.stringify(site, null, 1)); addSite(user, url.href, { ad: site.ad, renk: site.renk.ana }); Object.assign(job, { status: 'plan', progress: 0 });
        const past = pastStories(user, url.href), tarz = look === 'otomatik' ? pickLook(hostOf(url.href), past) : look, ilk = pickOpening(tur, site, past);
        const story = await planBrand(site, { sure, dil, not, konu, ozellik, tur, tarz, ilk, eskiler: past.slice(0, 8).map(openingOf) }, ai(job)); if (job.stopped) return; story.cekimler = withLayouts(story.cekimler, hostOf(url.href), past);
        const v = { id, grup, url: site.url, host: site.host, marka: site.ad, renk: site.renk.ana, atlanan: site.atlanan || [], not, konu, ozellik, formatlar: [], created_at: new Date().toISOString(), story: { ...story, sesler, ses: sesler[dil], ...options(b) } };
        await produce(job, v, formats, 1); await yayin.pack(job, v); if (both && !job.stopped) await translated(job, v, 'en', formats, formats.length + 1);
      } finally { if (!list(user).some((x) => x.grup === grup)) rm(siteDir(user, grup)); }
    }) });
  });
  app.get('/api/brand/job', (req, res) => res.json({ job: jobView(jobs.get(req.session.user)) }));
  app.post('/api/brand/job/cancel', (req, res) => { const j = jobs.get(req.session.user); if (!j || j !== running) return err(res, 409, 'Çalışan bir marka videosu işi yok.'); j.stopped = true; j.status = 'cancelled'; j.child?.kill(); res.json({ ok: true }); });

  const own = (req, res) => { const v = load(req.session.user, req.params.id); if (!v) err(res, 404, 'Video bulunamadı.'); return v; };
  app.post('/api/brand/:id/translate', (req, res) => {
    const v = own(req, res); if (!v) return; const dil = v.story.dil === 'en' ? 'tr' : 'en'; if (siblings(req.session.user, v).some((x) => x.story.dil === dil)) return err(res, 409, `Bu videonun ${LANG_NAME[dil]} sürümü zaten var.`); if (running) return err(res, 409, KEEP_LINE);
    res.status(202).json({ job: start(req, 'translate', v.host, 'translate', v.formatlar.length, (job) => translated(job, v, dil, v.formatlar, 1)) });
  });
  // Diğer biçim (dikey ↔ yatay): senaryo ve ses aynı kalır
  app.post('/api/brand/:id/format', (req, res) => {
    const v = own(req, res); if (!v) return; const f = req.body?.format; if (!FORMATS.includes(f)) return err(res, 400, 'Seçilen video biçimi bulunamadı.'); if (v.formatlar.includes(f)) return err(res, 409, 'Bu biçim zaten var.'); if (running) return err(res, 409, KEEP_LINE);
    res.status(202).json({ job: start(req, 'format', v.host, 'voice', 1, (job) => produce(job, v, [f], 1)) });
  });
  // Yazıları, sesi, müziği ya da altyazıyı değiştirip yeniden çizer (Claude kullanılmaz)
  app.post('/api/brand/:id/render', (req, res) => {
    const v = own(req, res); if (!v) return; const b = req.body || {}, C = v.story.cekimler; if (running) return err(res, 409, KEEP_LINE);
    if (!Array.isArray(b.cekimler) || b.cekimler.length !== C.length) return err(res, 400, 'Sahne listesi videoyla uyuşmuyor. Sayfayı yenileyip tekrar deneyin.');
    if (b.ses && !VOICES[v.story.dil].some((x) => x.id === b.ses)) return err(res, 400, 'Seçilen ses bulunamadı. Sayfayı yenileyip tekrar seçin.');
    if (b.tarz && !TARZLAR.includes(b.tarz)) return err(res, 400, 'Seçilen görünüm bulunamadı.');
    let story; try { story = cleanPlan({ ...v.story, cekimler: C.map((c, i) => ({ ...c, metin: b.cekimler[i]?.metin, ...(c.baslik ? { baslik: b.cekimler[i]?.baslik } : {}) })) }, loadSite(req.session.user, v.grup), { ...v.story, tarz: b.tarz || v.story.tarz }, { strict: false }); } catch (e) { return err(res, 400, `${e.message}.`); }
    const ses = b.ses || v.story.ses; res.status(202).json({ job: start(req, 'render', v.host, 'voice', v.formatlar.length, (job) => produce(job, { ...v, story: { ...story, ses, sesler: { ...v.story.sesler, [v.story.dil]: ses }, ...options(b, v.story) } }, v.formatlar, 1)) });
  });
  app.get('/api/brand/:id', (req, res) => { const v = own(req, res); if (v) res.json({ ...summary(v), url: v.url, not: v.not, konu: v.konu || '', ozellik: v.ozellik || '', voices: voicesFor(v), ses: v.story.ses, muzik: v.story.muzik !== false, altyazi: v.story.altyazi !== false, anlatim: v.story.anlatim !== false, aciklama: v.story.aciklama, atlanan: v.atlanan || [], diger: siblings(req.session.user, v).map((x) => ({ id: x.id, dil: x.story.dil })), cekimler: v.story.cekimler.map(({ tip, metin, baslik, alinti }) => ({ tip, metin, baslik: baslik || '', alinti })) }); });
  const file = (ext, type) => (req, res) => {
    const v = own(req, res); if (!v) return; const f = v.formatlar.includes(req.query.f) ? req.query.f : v.formatlar[0], p = fileOf(req.session.user, v.id, `${f}.${ext}`); if (!fs.existsSync(p)) return err(res, 404, 'Dosya bulunamadı.');
    if (req.query.download) res.setHeader('Content-Disposition', `attachment; filename="${v.id}-${f}.${ext}"; filename*=UTF-8''${encodeURIComponent(`${v.story.baslik} (${f}).${ext}`)}`);
    res.type(type).sendFile(p, { headers: { 'Cache-Control': 'private, no-cache' } });
  };
  app.get('/api/brand/:id/video', file('mp4', 'video/mp4')); app.get('/api/brand/:id/poster', file('jpg', 'image/jpeg'));
  app.delete('/api/brand/:id', (req, res) => {
    const v = own(req, res), user = req.session.user; if (!v) return; if (running && running.user === user) return err(res, 409, 'Şu anda bir video çiziliyor; önce işi durdurun ya da bitmesini bekleyin.');
    rm(fileOf(user, v.id)); yayin.drop(user, v.id); for (const f of FORMATS) for (const e of ['mp4', 'jpg']) rm(fileOf(user, v.id, `${f}.${e}`)); if (!siblings(user, v).length) rm(siteDir(user, v.grup)); res.json({ ok: true });
  });
}
module.exports = { serve, makeSound, registerBrandRoutes, renderBrand, load, list };
