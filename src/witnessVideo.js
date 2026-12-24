// Tarih Tanığı: konu → senaryo (witnessPlan.js) → resim ve hareket (witnessGen.js, ekran kartında, ücretsiz) → ortam sesi (witnessSound.js) → Remotion.
//   data/witness/<kullanıcı>/<tt-…>.json, <tt-…>.<dil>-<biçim>.mp4 ve .jpg, <tt-…>/ (resimler ve klipler; bütün diller ortak kullanır)
// Biten her sahne kaydedilir: durdurulan ya da hata veren iş "Devam et" ile kaldığı yerden sürer.
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const GEN = require('./witnessGen'), { SECONDS, LANGS, PLACE_MAX, SUB_MAX, planWitness, pickImages, checkClips, reviseScene, withTexts, framed } = require('./witnessPlan'), { makeSound } = require('./witnessSound'), { serve } = require('./brandVideo');

const ID_RE = /^tt-[a-f0-9]{16}$/, FORMATS = ['dikey', 'yatay'], MAX_TOPIC = 300, MAX_NOTE = 400, CANDIDATES = 2, ROUNDS = 3, BATCH = 4;
const KEEP_LINE = 'Şu anda bir Tarih Tanığı videosu hazırlanıyor. Lütfen bitmesini bekleyin.', AI_NOTE = { tr: 'Görüntüler yapay zekâ ile canlandırılmıştır.', en: 'Visuals are AI-generated reconstructions.' };
const root = () => path.join(path.resolve(process.env.DATA_DIR || path.join(__dirname, '..', 'data')), 'witness');
const dirOf = (user) => path.join(root(), String(user).replace(/[^\w.-]/g, '_')), fileOf = (user, id, ext = 'json') => path.join(dirOf(user), `${id}.${ext}`), sceneDir = (user, id) => path.join(dirOf(user), id);
const rm = (p) => { try { fs.rmSync(p, { recursive: true, force: true }); } catch { /* kullanımda olabilir */ } };
function load(user, id) { if (!ID_RE.test(String(id))) return null; try { return JSON.parse(fs.readFileSync(fileOf(user, id), 'utf8')); } catch { return null; } }
function save(user, v) { const f = fileOf(user, v.id); fs.mkdirSync(dirOf(user), { recursive: true }); fs.writeFileSync(`${f}.tmp`, JSON.stringify(v, null, 1)); fs.renameSync(`${f}.tmp`, f); }
function list(user) { let files = []; try { files = fs.readdirSync(dirOf(user)).filter((f) => /^tt-[a-f0-9]{16}\.json$/.test(f)); } catch { /* henüz yok */ } return files.map((f) => load(user, f.slice(0, -5))).filter(Boolean).sort((a, b) => b.created_at.localeCompare(a.created_at)); }
const newSeed = () => crypto.randomInt(1, 2 ** 31 - 1), wanted = (v) => v.istenen.diller.flatMap((d) => v.istenen.formatlar.map((f) => `${d}-${f}`));

async function drawWitness({ story, dil, format, klipler, dir, wav, tmp }, { onChild, onProgress, onVideo }) {
  const { renderComposition } = require('./render'), { makeCancelSignal } = require('@remotion/renderer'), web = await serve(dir, wav), out = `${tmp}.mp4`, jpg = `${tmp}.jpg`, { cancelSignal, cancel } = makeCancelSignal(); onChild?.({ kill: cancel });
  try {
    await renderComposition('WitnessVideo', { sahneler: story.sahneler.map((s, i) => ({ yer: s.yer[dil], alt: s.alt[dil], dosya: klipler[i].dosya, sure: klipler[i].sure, yaklas: { yakin: 0.1, genis: 0.05 }[s.kadraj] || 0, yakin: s.kadraj === 'yakin' })), dil, format, base: web.base, ses: `${web.base}/ses.wav` }, out, { cancelSignal, crf: 18, onProgress: (p) => onProgress(Math.round(p * 100)) });
    GEN.still(out, jpg, { at: 1.6, height: format === 'dikey' ? 1280 : 720 }); await onVideo(out, jpg);
  } finally { web.close(); rm(out); rm(jpg); }
}

function registerWitnessRoutes(app, deps = {}) {
  const G = { ...GEN, ...deps.gen }, sound = deps.sound || makeSound, draw = deps.draw || drawWitness, jobs = new Map(); let running = null;
  const err = (res, status, error) => res.status(status).json({ error });
  const jobView = (j) => (j ? { id: j.id, status: j.status, progress: j.progress, konu: j.konu, sahne: j.sahne || null, sahneler: j.sahneler || null, kalan: j.kalan ?? null, error: j.error || null, videoId: j.videoId || null, startedAt: j.startedAt } : null);
  const summary = (v) => ({ id: v.id, konu: v.konu, baslik: v.story.baslik, sure: v.story.sure, videolar: v.videolar, yarim: wanted(v).some((k) => !v.videolar.includes(k)), created_at: v.created_at, updated_at: v.updated_at || v.created_at });
  const child = (job) => (c) => { job.child = c; if (job.stopped) c.kill(); }, check = (job) => { if (job.stopped) throw new Error('durduruldu'); }, ai = (job, more) => ({ chat: deps.chat, onChild: child(job), ...more });
  const stage = (job, status, progress = 0, more = {}) => { if (!job.stopped) Object.assign(job, { status, progress, kalan: null, sahne: null }, more); };
  const browser = (job) => ({ onBrowser: (b) => child(job)({ kill: () => b.close().catch(() => {}) }) });
  // Bir adımı sahne sahne yürütür; ölçülen süreden kalan süreyi tahmin eder
  async function each(job, status, items, total, work) { const t = Date.now(); for (const [k, it] of items.entries()) { check(job); stage(job, status, Math.round((k / items.length) * 100), { sahne: it.i + 1, sahneler: total, kalan: k ? Math.round(((Date.now() - t) / k) * (items.length - k) / 1000) : null }); await work(it); check(job); } }

  // Bir biçimin eksik sahnelerini tamamlar. v.sahneler[biçim][i] = { resim, klip, sure, uyari }
  async function makeScenes(job, v, f) {
    const user = job.user, dir = sceneDir(user, v.id), S = v.story.sahneler, st = (v.sahneler[f] ||= S.map(() => ({}))), yatay = f === 'yatay', p = (n) => path.join(dir, n), keep = () => { v.updated_at = new Date().toISOString(); save(user, v); }; fs.mkdirSync(dir, { recursive: true });
    // 1) resim: sahne başına iki aday, Claude seçer; hiçbiri olmazsa düzeltilmiş tarifle yeniden
    let todo = S.map((_, i) => i).filter((i) => !(st[i].resim && fs.existsSync(p(st[i].resim))));
    for (let tur = 0; todo.length; tur++) {
      const cand = new Map(todo.map((i) => [i, []])), key = crypto.randomBytes(3).toString('hex');
      await each(job, 'resim', todo.flatMap((i) => Array.from({ length: CANDIDATES }, (_, k) => ({ i, k }))), S.length, async ({ i, k }) => { const n = `r${i}-${f}-${key}${k}.png`; await G.drawImage({ prompt: framed(S[i], 'resim'), format: f, seed: newSeed(), out: p(n) }, { onChild: child(job) }); cand.get(i).push(n); });
      stage(job, 'secim'); const next = [], tmp = [];
      try {
        for (let b = 0; b < todo.length; b += BATCH) {
          const ids = todo.slice(b, b + BATCH), images = []; for (const i of ids) { const J = cand.get(i).map((n) => { const j = p(`${n}.jpg`); tmp.push(j); return G.still(p(n), j); }), pano = p(`pano-${i}.jpg`); tmp.push(pano); images.push(await G.board(J, pano, { yatay, ...browser(job) })); check(job); }
          let picks; try { picks = await pickImages(v.story, ids.map((i) => ({ i, n: cand.get(i).length })), ai(job, { images })); } catch (e) { check(job); console.warn(`[tanık] resim seçimi: ${e.message}`); picks = ids.map((i) => ({ i, k: 0, uyari: 'Resim denetlenemedi' })); } check(job);
          for (const x of picks) { if (x.k < 0 && tur < ROUNDS - 1) { S[x.i].resim = x.resim; next.push(x.i); } else { const k = Math.max(0, x.k); st[x.i] = { resim: cand.get(x.i)[k], ...(x.uyari || x.k < 0 ? { uyari: x.uyari || 'Resimde döneme uymayan bir ayrıntı kalmış olabilir' } : {}) }; } }
          keep(); job.progress = Math.round(((b + ids.length) / todo.length) * 100);
        }
      } finally { tmp.forEach(rm); for (const [i, L] of cand) for (const n of L) if (st[i].resim !== n) rm(p(n)); } todo = next;
    }
    // 2) hareket: klip bozulmuşsa Claude'un düzelttiği tarifle yeniden; son denemede de düzelmezse sahne işaretlenir
    todo = S.map((_, i) => i).filter((i) => !(st[i].klip && fs.existsSync(p(st[i].klip))) || !st[i].bakildi);
    while (todo.length) { // deneme sayısı kayıttadır: durdurulup sürdürülen iş baştan saymaz
      await each(job, 'hareket', todo.filter((i) => !(st[i].klip && fs.existsSync(p(st[i].klip)))).map((i) => ({ i })), S.length, async ({ i }) => { const n = `k${i}-${f}-${crypto.randomBytes(3).toString('hex')}.mp4`, r = await G.animate({ image: p(st[i].resim), prompt: framed(S[i], 'hareket'), format: f, seed: newSeed(), out: p(n) }, { onChild: child(job) }); Object.assign(st[i], { klip: n, sure: r.sure, bakildi: false }); keep(); });
      stage(job, 'kontrol'); const next = [], tmp = [];
      try {
        for (let b = 0; b < todo.length; b += BATCH) {
          const ids = todo.slice(b, b + BATCH), images = []; for (const i of ids) { const first = p(`ilk-${i}.jpg`), pano = p(`pano-${i}.jpg`), L = [G.still(p(st[i].resim), first), ...G.clipStills(p(st[i].klip), st[i].sure, p(`kare-${i}`))]; tmp.push(...L, pano); images.push(await G.board(L, pano, { yatay, ...browser(job) })); check(job); }
          let R; try { R = await checkClips(v.story, ids, ai(job, { images })); } catch (e) { check(job); console.warn(`[tanık] klip denetimi: ${e.message}`); R = ids.map((i) => ({ i, ok: false, neden: 'Klip denetlenemedi', son: true })); } check(job);
          for (const x of R) { const s = st[x.i]; if (x.ok) s.bakildi = true; else if (!x.son && (s.deneme || 0) < ROUNDS - 1) { console.log(`[tanık] ${x.i + 1}. sahnenin klibi yenileniyor: ${x.neden}`); s.deneme = (s.deneme || 0) + 1; rm(p(s.klip)); delete s.klip; S[x.i].hareket = x.hareket; next.push(x.i); } else { s.bakildi = true; s.uyari = x.neden || 'Hareket sırasında bozulma olabilir'; } }
          keep(); job.progress = Math.round(((b + ids.length) / todo.length) * 100);
        }
      } finally { tmp.forEach(rm); } todo = next;
    }
    return st;
  }
  // İstenen bütün videolar: önce biçimin sahneleri, sonra her dilin birleştirilmesi
  async function produce(job, v) {
    const dir = sceneDir(job.user, v.id); job.videoId = v.id;
    for (const f of v.istenen.formatlar) {
      const keys = v.istenen.diller.map((d) => [d, `${d}-${f}`]).filter(([, k]) => !v.videolar.includes(k)); if (!keys.length) continue;
      const st = await makeScenes(job, v, f), wav = path.join(dir, 'ses.wav'); let at = 0; stage(job, 'render');
      try {
        await sound(v.story.sahneler.map((s, i) => { const from = at; at += st[i].sure; return { from, sure: st[i].sure, ortam: s.ortam, olay: s.olay, olaySn: s.olaySn }; }), wav); check(job);
        for (const [n, [dil, key]] of keys.entries()) await draw({ story: v.story, dil, format: f, klipler: st.map((s) => ({ dosya: s.klip, sure: s.sure })), dir, wav, tmp: path.join(dirOf(job.user), `${v.id}.yeni`) }, { onChild: child(job), onProgress: (p) => { if (!job.stopped) job.progress = Math.round((n * 100 + p) / keys.length); }, onVideo: (mp4, jpg) => { check(job); fs.renameSync(mp4, fileOf(job.user, v.id, `${key}.mp4`)); fs.renameSync(jpg, fileOf(job.user, v.id, `${key}.jpg`)); v.videolar = [...new Set([...v.videolar, key])]; v.updated_at = new Date().toISOString(); save(job.user, v); } });
      } catch (e) { throw Object.assign(e, { userMessage: e.userMessage || 'Video birleştirilirken bir hata oluştu. "Devam et" düğmesiyle tekrar deneyin.' }); } finally { rm(wav); }
    }
  }
  function start(req, konu, status, work, videoId = null) {
    const job = { id: crypto.randomBytes(8).toString('hex'), user: req.session.user, konu, status, progress: 0, videoId, startedAt: Date.now() }; running = job; jobs.set(job.user, job);
    work(job).then(() => { if (!job.stopped) Object.assign(job, { status: 'done', progress: 100 }); }).catch((e) => { if (job.stopped) return; console.error(`[tanık] ${konu}: ${e.message}`); Object.assign(job, { status: 'error', error: e.userMessage || (job.status === 'plan' ? 'Senaryo yazılamadı (Claude yanıt vermedi ya da kullanım sınırı doldu). Biraz sonra tekrar deneyin.' : 'Video hazırlanırken bir hata oluştu. "Devam et" düğmesiyle kaldığı yerden sürdürebilirsiniz.') }); }).finally(() => { job.child = null; if (running === job) running = null; });
    return jobView(job);
  }
  const NOT_READY = 'Görüntü üretimi bu bilgisayarda kurulu değil. Windows ve NVIDIA ekran kartı gerekir; "npm run resim:setup" komutuyla kurulur (yaklaşık 18 GB).';

  app.get('/api/witness', (req, res) => res.json({ videos: list(req.session.user).map(summary), seconds: SECONDS, ...G.status() }));
  app.post('/api/witness', (req, res) => {
    const b = req.body || {}, one = (x) => String(x || '').replace(/\s+/g, ' ').trim(), konu = one(b.konu), not = one(b.not), sure = Number(b.sure) || 42, diller = b.dil === 'ikisi' ? LANGS : [b.dil || 'tr'], formatlar = b.format === 'ikisi' ? FORMATS : [b.format || 'dikey'];
    if (konu.length < 3 || konu.length > MAX_TOPIC) return err(res, 400, `Konu 3-${MAX_TOPIC} karakter olmalı.`); if (not.length > MAX_NOTE) return err(res, 400, `Not en fazla ${MAX_NOTE} karakter olabilir.`); if (!SECONDS.includes(sure)) return err(res, 400, 'Süre 30, 42 ya da 60 saniye olmalı.');
    if (!formatlar.every((f) => FORMATS.includes(f)) || !diller.every((d) => LANGS.includes(d))) return err(res, 400, 'Seçilen video biçimi ya da dili bulunamadı.'); if (!G.status().hazir) return err(res, 400, NOT_READY); if (running) return err(res, 409, KEEP_LINE);
    res.status(202).json({ job: start(req, konu, 'plan', async (job) => {
      const story = await planWitness({ konu, not, sure }, ai(job)); check(job); const v = { id: `tt-${crypto.randomBytes(8).toString('hex')}`, konu, not, istenen: { diller, formatlar }, videolar: [], sahneler: {}, created_at: new Date().toISOString(), story }; save(job.user, v); await produce(job, v);
    }) });
  });
  app.get('/api/witness/job', (req, res) => res.json({ job: jobView(jobs.get(req.session.user)) }));
  app.post('/api/witness/job/cancel', (req, res) => { const j = jobs.get(req.session.user); if (!j || j !== running) return err(res, 409, 'Çalışan bir Tarih Tanığı işi yok.'); j.stopped = true; j.status = 'cancelled'; j.child?.kill(); res.json({ ok: true }); });

  const own = (req, res) => { const v = load(req.session.user, req.params.id); if (!v) err(res, 404, 'Video bulunamadı.'); return v; };
  // Devam et, yazı değiştir, sahne yenile, yeni dil ya da biçim ekle: hepsi aynı uçtan; yalnız değişen parça yeniden üretilir
  app.post('/api/witness/:id/render', (req, res) => {
    const v = own(req, res); if (!v) return; const b = req.body || {}, n = v.story.sahneler.length, yenile = Array.isArray(b.yenile) ? b.yenile : []; if (running) return err(res, 409, KEEP_LINE); if (!G.status().hazir) return err(res, 400, NOT_READY);
    if (b.dil !== undefined && !LANGS.includes(b.dil)) return err(res, 400, 'Seçilen dil bulunamadı.'); if (b.format !== undefined && !FORMATS.includes(b.format)) return err(res, 400, 'Seçilen video biçimi bulunamadı.');
    for (const y of yenile) { if (!Number.isInteger(y?.sahne) || y.sahne < 0 || y.sahne >= n) return err(res, 400, 'Yenilenecek sahne bulunamadı.'); if (String(y.istek || '').length > MAX_NOTE) return err(res, 400, `Not en fazla ${MAX_NOTE} karakter olabilir.`); }
    let story = v.story; if (b.sahneler !== undefined) { if (!Array.isArray(b.sahneler) || b.sahneler.length !== n) return err(res, 400, 'Sahne listesi videoyla uyuşmuyor. Sayfayı yenileyip tekrar deneyin.'); try { story = withTexts(v.story, b.sahneler); } catch (e) { return err(res, 400, `${e.message}.`); } }
    const texts = (d) => JSON.stringify(story.sahneler.map((s) => [s.yer[d], s.alt[d]])) !== JSON.stringify(v.story.sahneler.map((s) => [s.yer[d], s.alt[d]])), stale = v.videolar.filter((k) => yenile.length || texts(k.slice(0, 2)));
    v.story = story; v.videolar = v.videolar.filter((k) => !stale.includes(k)); if (b.dil && !v.istenen.diller.includes(b.dil)) v.istenen.diller.push(b.dil); if (b.format && !v.istenen.formatlar.includes(b.format)) v.istenen.formatlar.push(b.format);
    const user = req.session.user; res.status(202).json({ job: start(req, v.konu, yenile.length ? 'plan' : 'hareket', async (job) => {
      for (const y of yenile) { const istek = String(y.istek || '').trim(); if (istek) { Object.assign(v.story.sahneler[y.sahne], await reviseScene(v.story, y.sahne, istek, ai(job))); check(job); } }
      for (const y of yenile) for (const f of Object.keys(v.sahneler)) { const s = v.sahneler[f][y.sahne]; for (const k of ['resim', 'klip']) if (s[k]) rm(path.join(sceneDir(user, v.id), s[k])); v.sahneler[f][y.sahne] = {}; }
      save(user, v); await produce(job, v);
    }, v.id) });
  });
  app.get('/api/witness/:id', (req, res) => {
    const v = own(req, res); if (!v) return; const note = (d) => [v.story.aciklama[d], AI_NOTE[d]].filter(Boolean).join('\n\n');
    res.json({ ...summary(v), not: v.not, istenen: v.istenen, sinir: { yer: PLACE_MAX, alt: SUB_MAX }, aciklama: { tr: note('tr'), en: note('en') }, sahneler: v.story.sahneler.map((s, i) => ({ yer: s.yer, alt: s.alt, durum: Object.fromEntries(Object.entries(v.sahneler).map(([f, L]) => [f, { resim: L[i].resim || null, klip: !!L[i].klip, uyari: L[i].uyari || '' }])) })) });
  });
  app.get('/api/witness/:id/scene/:n', (req, res) => { const v = own(req, res); if (!v) return; const s = v.sahneler[req.query.f === 'yatay' ? 'yatay' : 'dikey']?.[Number(req.params.n)], p = s?.resim && path.join(sceneDir(req.session.user, v.id), path.basename(s.resim)); if (!p || !fs.existsSync(p)) return err(res, 404, 'Resim bulunamadı.'); res.type('image/png').sendFile(p, { headers: { 'Cache-Control': 'private, max-age=86400' } }); });
  const file = (ext, type) => (req, res) => {
    const v = own(req, res); if (!v) return; const k = v.videolar.includes(req.query.f) ? req.query.f : v.videolar[0], p = k && fileOf(req.session.user, v.id, `${k}.${ext}`); if (!p || !fs.existsSync(p)) return err(res, 404, 'Dosya bulunamadı.');
    if (req.query.download) res.setHeader('Content-Disposition', `attachment; filename="${v.id}-${k}.${ext}"; filename*=UTF-8''${encodeURIComponent(`${v.story.baslik[k.slice(0, 2)]} (${k}).${ext}`)}`); res.type(type).sendFile(p, { headers: { 'Cache-Control': 'private, no-cache' } });
  };
  app.get('/api/witness/:id/video', file('mp4', 'video/mp4')); app.get('/api/witness/:id/poster', file('jpg', 'image/jpeg'));
  app.delete('/api/witness/:id', (req, res) => {
    const v = own(req, res), user = req.session.user; if (!v) return; if (running && running.user === user) return err(res, 409, 'Şu anda bir video hazırlanıyor; önce işi durdurun ya da bitmesini bekleyin.');
    rm(fileOf(user, v.id)); for (const d of LANGS) for (const f of FORMATS) for (const e of ['mp4', 'jpg']) rm(fileOf(user, v.id, `${d}-${f}.${e}`)); rm(sceneDir(user, v.id)); res.json({ ok: true });
  });
}
module.exports = { registerWitnessRoutes, drawWitness, load, list };
