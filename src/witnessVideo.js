// Tarih Tanığı: konu → senaryo (witnessPlan.js) → resim ve hareket (witnessGen.js, ekran kartında, ücretsiz) → istenirse anlatım (witnessVoice.js) → ortam sesi ve istenirse müzik (witnessSound.js) → Remotion.
//   data/witness/<kullanıcı>/<tt-…>.json, <tt-…>.<dil>-<biçim>.mp4 ve .jpg, <tt-…>/ (resimler ve klipler; bütün diller ortak kullanır)
// Biten her sahne kaydedilir: durdurulan ya da hata veren iş "Devam et" ile kaldığı yerden sürer.
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const { studioPublish } = require('./studioPublish');
const GEN = require('./witnessGen'), { SECONDS, LANGS, PLACE_MAX, SUB_MAX, planWitness, pickImages, checkClips, reviseScene, withTexts, framed, LINE_MAX, writeLines, shortenLine } = require('./witnessPlan'), { makeSoundApart } = require('./witnessSound'), { speakLines, spoken } = require('./witnessVoice'), { VOICES, panelVoices } = require('./inkVoices'), { serve } = require('./brandVideo'), { makeScenes, stepper } = require('./sceneMaker'), LOCK = require('./gpuLock');

const ID_RE = /^tt-[a-f0-9]{16}$/, FORMATS = ['dikey', 'yatay'], MAX_TOPIC = 300, MAX_NOTE = 400;
const KEEP_LINE = 'Şu anda bir Tarih Tanığı videosu hazırlanıyor. Lütfen bitmesini bekleyin.', AI_NOTE = { tr: 'Görüntüler yapay zekâ ile canlandırılmıştır.', en: 'Visuals are AI-generated reconstructions.' };
const DEFAULT_VOICES = { tr: 'ahmet', en: 'andrew' }, seedOf = (v) => parseInt(v.id.slice(3, 9), 16);
const voicesOf = (b, old) => ({ ...DEFAULT_VOICES, ...old, ...Object.fromEntries(LANGS.filter((d) => b?.[d]).map((d) => [d, b[d]])) }), badVoice = (b) => LANGS.some((d) => b?.[d] && !VOICES[d].some((x) => x.id === b[d])), BAD_VOICE = 'Seçilen ses bulunamadı. Sayfayı yenileyip tekrar seçin.';
// Bir dilin sesini belirleyen her şey: değişirse yalnız o dilin videosu yeniden birleştirilir
const soundKey = (story, d) => JSON.stringify([!!story.muzik, !!story.anlatim, ...(story.anlatim ? [voicesOf(null, story.sesler)[d], story.sahneler.map((s) => s.metin?.[d] ?? null)] : [])]);
const root = () => path.join(path.resolve(process.env.DATA_DIR || path.join(__dirname, '..', 'data')), 'witness');
const dirOf = (user) => path.join(root(), String(user).replace(/[^\w.-]/g, '_')), fileOf = (user, id, ext = 'json') => path.join(dirOf(user), `${id}.${ext}`), sceneDir = (user, id) => path.join(dirOf(user), id);
const rm = (p) => { try { fs.rmSync(p, { recursive: true, force: true }); } catch { /* kullanımda olabilir */ } };
function load(user, id) { if (!ID_RE.test(String(id))) return null; try { return JSON.parse(fs.readFileSync(fileOf(user, id), 'utf8')); } catch { return null; } }
function save(user, v) { const f = fileOf(user, v.id); fs.mkdirSync(dirOf(user), { recursive: true }); fs.writeFileSync(`${f}.tmp`, JSON.stringify(v, null, 1)); fs.renameSync(`${f}.tmp`, f); }
function list(user) { let files = []; try { files = fs.readdirSync(dirOf(user)).filter((f) => /^tt-[a-f0-9]{16}\.json$/.test(f)); } catch { /* henüz yok */ } return files.map((f) => load(user, f.slice(0, -5))).filter(Boolean).sort((a, b) => b.created_at.localeCompare(a.created_at)); }
const wanted = (v) => v.istenen.diller.flatMap((d) => v.istenen.formatlar.map((f) => `${d}-${f}`));

async function drawWitness({ story, dil, format, klipler, dir, wav, tmp }, { onChild, onProgress, onVideo }) {
  const { renderComposition } = require('./render'), { makeCancelSignal } = require('@remotion/renderer'), web = await serve(dir, wav), out = `${tmp}.mp4`, jpg = `${tmp}.jpg`, { cancelSignal, cancel } = makeCancelSignal(); onChild?.({ kill: cancel });
  try {
    await renderComposition('WitnessVideo', { sahneler: story.sahneler.map((s, i) => ({ yer: s.yer[dil], alt: s.alt[dil], dosya: klipler[i].dosya, sure: klipler[i].sure, yaklas: { yakin: 0.1, genis: 0.05 }[s.kadraj] || 0, yakin: s.kadraj === 'yakin' })), dil, format, base: web.base, ses: `${web.base}/ses.wav` }, out, { cancelSignal, crf: 18, onProgress: (p) => onProgress(Math.round(p * 100)) });
    GEN.still(out, jpg, { at: 1.6, height: format === 'dikey' ? 1280 : 720 }); await onVideo(out, jpg);
  } finally { web.close(); rm(out); rm(jpg); }
}

function registerWitnessRoutes(app, deps = {}) {
  const G = { ...GEN, ...deps.gen }, sound = deps.sound || makeSoundApart, speak = deps.speak || speakLines, voiceCheck = deps.voiceCheck || require('./inkVideo').checkVoice, voices = panelVoices(), draw = deps.draw || drawWitness, jobs = new Map(); let running = null;
  const err = (res, status, error) => res.status(status).json({ error });
  const jobView = (j) => (j ? { id: j.id, status: j.status, progress: j.progress, konu: j.konu, sahne: j.sahne || null, sahneler: j.sahneler || null, kalan: j.kalan ?? null, error: j.error || null, videoId: j.videoId || null, startedAt: j.startedAt } : null);
  const summary = (v) => ({ id: v.id, konu: v.konu, baslik: v.story.baslik, sure: v.story.sure, videolar: v.videolar, yarim: wanted(v).some((k) => !v.videolar.includes(k)), created_at: v.created_at, updated_at: v.updated_at || v.created_at });
  const child = (job) => (c) => { job.child = c; if (job.stopped) c.kill(); }, check = (job) => { if (job.stopped) throw new Error('durduruldu'); }, ai = (job, more) => ({ chat: deps.chat, onChild: child(job), ...more });
  const stage = (job, status, progress = 0, more = {}) => { if (!job.stopped) Object.assign(job, { status, progress, kalan: null, sahne: null }, more); };
  const browser = (job) => ({ onBrowser: (b) => child(job)({ kill: () => b.close().catch(() => {}) }) });

  const yayin = studioPublish(app, '/api/witness', { load, fileOf, chat: deps.publishChat || deps.chat, langs: (v) => LANGS.filter((d) => v.videolar.some((k) => k.startsWith(d))), source: (v, dil) => ({ topic: v.konu, title: v.story.baslik[dil], narration: v.story.sahneler.map((s) => [s.yer[dil], s.alt[dil], v.story.anlatim && s.metin?.[dil]].filter(Boolean).join(', ')).join('. '), format: v.videolar.find((k) => k.startsWith(dil))?.slice(3), ek: AI_NOTE[dil] }) });
  // Bir biçimin eksik sahnelerini tamamlar. v.sahneler[biçim][i] = { resim, klip, sure, uyari }
  async function scenesOf(job, v, f) {
    const S = v.story.sahneler, st = (v.sahneler[f] ||= S.map(() => ({})));
    return makeScenes({ scenes: S, st, dir: sceneDir(job.user, v.id), format: f, G, tag: 'tanık', prompt: (i, key) => framed(S[i], key), pick: (rows, images) => pickImages(v.story, rows, ai(job, { images })), inspect: (ids, images) => checkClips(v.story, ids, ai(job, { images })), keep: () => { v.updated_at = new Date().toISOString(); save(job.user, v); }, check: () => check(job), child: child(job), stage: (...a) => stage(job, ...a), each: stepper((...a) => stage(job, ...a), () => check(job)), browser: browser(job) });
  }
  // Anlatım açıksa: eksik cümleler yazılır ve ses hakkı denetlenir. Uzun ya da ücretli işlerden ve hazır videolara dokunmadan önce çağrılır
  async function prepare(job, story, diller) {
    if (!story.anlatim || !diller.length) return; stage(job, 'ses');
    if (story.sahneler.some((s) => !s.metin)) { const L = await writeLines(story, ai(job)); check(job); story.sahneler = story.sahneler.map((s, i) => (s.metin ? s : { ...s, metin: L[i] })); }
    for (const d of diller) { await voiceCheck(spoken(story, d)); check(job); }
  }
  // İstenen bütün videolar: önce biçimin sahneleri, sonra her dilin birleştirilmesi
  async function produce(job, v) {
    const dir = sceneDir(job.user, v.id); job.videoId = v.id;
    for (const f of v.istenen.formatlar) {
      const keys = v.istenen.diller.map((d) => [d, `${d}-${f}`]).filter(([, k]) => !v.videolar.includes(k)); if (!keys.length) continue;
      const st = await scenesOf(job, v, f), wav = path.join(dir, 'ses.wav'); let at = 0; const sureler = st.map((s) => s.sure), sc = v.story.sahneler.map((s, i) => { const from = at; at += st[i].sure; return { from, sure: st[i].sure, ortam: s.ortam, olay: s.olay, olaySn: s.olaySn }; });
      try {
        for (const [n, [dil, key]] of keys.entries()) {
          if (!n || v.story.anlatim) { // anlatım yoksa bütün diller aynı karışımı kullanır
            let lines = null; if (v.story.anlatim) {
              stage(job, 'ses'); lines = await speak(v.story, dil, sureler, { check: () => check(job), shorten: (i, max) => shortenLine(v.story, i, dil, max, ai(job)), onScene: (i) => { if (!job.stopped) Object.assign(job, { sahne: i + 1, sahneler: sureler.length }); } }).catch((e) => { throw Object.assign(e, { userMessage: e.userMessage || 'Seslendirme yapılamadı. İnternet bağlantınızı kontrol edip "Devam et" düğmesine basın.' }); }); check(job); save(job.user, v);
            }
            stage(job, 'render', Math.round((n * 100) / keys.length)); await sound(sc, wav, { lines, seed: v.story.muzik ? seedOf(v) : null, onChild: child(job) }); check(job);
          }
          await draw({ story: v.story, dil, format: f, klipler: st.map((s) => ({ dosya: s.klip, sure: s.sure })), dir, wav, tmp: path.join(dirOf(job.user), `${v.id}.yeni`) }, { onChild: child(job), onProgress: (p) => { if (!job.stopped) job.progress = Math.round((n * 100 + p) / keys.length); }, onVideo: (mp4, jpg) => { check(job); fs.renameSync(mp4, fileOf(job.user, v.id, `${key}.mp4`)); fs.renameSync(jpg, fileOf(job.user, v.id, `${key}.jpg`)); v.videolar = [...new Set([...v.videolar, key])]; v.updated_at = new Date().toISOString(); save(job.user, v); } });
        }
      } catch (e) { throw Object.assign(e, { userMessage: e.userMessage || 'Video birleştirilirken bir hata oluştu. "Devam et" düğmesiyle tekrar deneyin.' }); } finally { rm(wav); }
    }
  }
  function start(req, konu, status, work, videoId = null) {
    const job = { id: crypto.randomBytes(8).toString('hex'), user: req.session.user, konu, status, progress: 0, videoId, startedAt: Date.now() }; const free = LOCK.hold('Tarih Tanığı'); running = job; jobs.set(job.user, job);
    work(job).then(() => { if (!job.stopped) Object.assign(job, { status: 'done', progress: 100 }); }).catch((e) => { if (job.stopped) return; console.error(`[tanık] ${konu}: ${e.message}`); Object.assign(job, { status: 'error', error: e.userMessage || (job.status === 'plan' ? 'Senaryo yazılamadı (Claude yanıt vermedi ya da kullanım sınırı doldu). Biraz sonra tekrar deneyin.' : 'Video hazırlanırken bir hata oluştu. "Devam et" düğmesiyle kaldığı yerden sürdürebilirsiniz.') }); }).finally(() => { job.child = null; free?.(); if (running === job) running = null; });
    return jobView(job);
  }
  const NOT_READY = 'Görüntü üretimi bu bilgisayarda kurulu değil. Windows ve NVIDIA ekran kartı gerekir; "npm run resim:setup" komutuyla kurulur (yaklaşık 18 GB).';

  app.get('/api/witness', (req, res) => res.json({ videos: list(req.session.user).map(summary), seconds: SECONDS, voices, ...G.status() }));
  app.post('/api/witness', (req, res) => {
    const b = req.body || {}, one = (x) => String(x || '').replace(/\s+/g, ' ').trim(), konu = one(b.konu), not = one(b.not), sure = Number(b.sure) || 42, diller = b.dil === 'ikisi' ? LANGS : [b.dil || 'tr'], formatlar = b.format === 'ikisi' ? FORMATS : [b.format || 'dikey'];
    if (konu.length < 3 || konu.length > MAX_TOPIC) return err(res, 400, `Konu 3-${MAX_TOPIC} karakter olmalı.`); if (not.length > MAX_NOTE) return err(res, 400, `Not en fazla ${MAX_NOTE} karakter olabilir.`); if (!SECONDS.includes(sure)) return err(res, 400, 'Süre 30, 42 ya da 60 saniye olmalı.');
    if (!formatlar.every((f) => FORMATS.includes(f)) || !diller.every((d) => LANGS.includes(d))) return err(res, 400, 'Seçilen video biçimi ya da dili bulunamadı.'); if (badVoice(b.sesler)) return err(res, 400, BAD_VOICE); if (!G.status().hazir) return err(res, 400, NOT_READY); if (running) return err(res, 409, KEEP_LINE); if (LOCK.busy()) return err(res, 409, LOCK.line());
    res.status(202).json({ job: start(req, konu, 'plan', async (job) => {
      const story = await planWitness({ konu, not, sure }, ai(job)); check(job); Object.assign(story, { anlatim: b.anlatim === true, muzik: b.muzik === true, sesler: voicesOf(b.sesler) }); const v = { id: `tt-${crypto.randomBytes(8).toString('hex')}`, konu, not, istenen: { diller, formatlar }, videolar: [], sahneler: {}, created_at: new Date().toISOString(), story }; save(job.user, v); job.videoId = v.id; await prepare(job, story, diller); save(job.user, v); await produce(job, v); await yayin.pack(job, v);
    }) });
  });
  app.get('/api/witness/job', (req, res) => res.json({ job: jobView(jobs.get(req.session.user)) }));
  app.post('/api/witness/job/cancel', (req, res) => { const j = jobs.get(req.session.user); if (!j || j !== running) return err(res, 409, 'Çalışan bir Tarih Tanığı işi yok.'); j.stopped = true; j.status = 'cancelled'; j.child?.kill(); res.json({ ok: true }); });

  const own = (req, res) => { const v = load(req.session.user, req.params.id); if (!v) err(res, 404, 'Video bulunamadı.'); return v; };
  // Devam et, yazı değiştir, sahne yenile, yeni dil ya da biçim ekle: hepsi aynı uçtan; yalnız değişen parça yeniden üretilir
  app.post('/api/witness/:id/render', (req, res) => {
    const v = own(req, res); if (!v) return; const b = req.body || {}, n = v.story.sahneler.length, yenile = Array.isArray(b.yenile) ? b.yenile : []; if (running) return err(res, 409, KEEP_LINE); if (LOCK.busy()) return err(res, 409, LOCK.line()); if (!G.status().hazir) return err(res, 400, NOT_READY);
    if (b.dil !== undefined && !LANGS.includes(b.dil)) return err(res, 400, 'Seçilen dil bulunamadı.'); if (b.format !== undefined && !FORMATS.includes(b.format)) return err(res, 400, 'Seçilen video biçimi bulunamadı.');
    for (const y of yenile) { if (!Number.isInteger(y?.sahne) || y.sahne < 0 || y.sahne >= n) return err(res, 400, 'Yenilenecek sahne bulunamadı.'); if (String(y.istek || '').length > MAX_NOTE) return err(res, 400, `Not en fazla ${MAX_NOTE} karakter olabilir.`); }
    if (badVoice(b.sesler)) return err(res, 400, BAD_VOICE);
    let story = { ...v.story, anlatim: b.anlatim === undefined ? !!v.story.anlatim : b.anlatim === true, muzik: b.muzik === undefined ? !!v.story.muzik : b.muzik === true, sesler: voicesOf(b.sesler, v.story.sesler) }; if (b.sahneler !== undefined) { if (!Array.isArray(b.sahneler) || b.sahneler.length !== n) return err(res, 400, 'Sahne listesi videoyla uyuşmuyor. Sayfayı yenileyip tekrar deneyin.'); try { story = withTexts(story, b.sahneler); } catch (e) { return err(res, 400, `${e.message}.`); } }
    const texts = (d) => JSON.stringify(story.sahneler.map((s) => [s.yer[d], s.alt[d]])) !== JSON.stringify(v.story.sahneler.map((s) => [s.yer[d], s.alt[d]])), stale = v.videolar.filter((k) => yenile.length || texts(k.slice(0, 2)) || soundKey(story, k.slice(0, 2)) !== soundKey(v.story, k.slice(0, 2)));
    const next = { ...v, videolar: v.videolar.filter((k) => !stale.includes(k)), istenen: { diller: [...new Set([...v.istenen.diller, ...(b.dil ? [b.dil] : [])])], formatlar: [...new Set([...v.istenen.formatlar, ...(b.format ? [b.format] : [])])] } }, open = [...new Set(wanted(next).filter((k) => !next.videolar.includes(k)).map((k) => k.slice(0, 2)))];
    const user = req.session.user; res.status(202).json({ job: start(req, v.konu, yenile.length ? 'plan' : story.anlatim ? 'ses' : 'hareket', async (job) => {
      await prepare(job, story, open); Object.assign(v, next, { story }); if (yenile.length) stage(job, 'plan'); // cümle ya da ses hakkı sorunu çıkarsa hazır videolar olduğu gibi kalır
      for (const y of yenile) { const istek = String(y.istek || '').trim(); if (istek) { Object.assign(v.story.sahneler[y.sahne], await reviseScene(v.story, y.sahne, istek, ai(job))); check(job); } }
      for (const y of yenile) for (const f of Object.keys(v.sahneler)) { const s = v.sahneler[f][y.sahne]; for (const k of ['resim', 'klip']) if (s[k]) rm(path.join(sceneDir(user, v.id), s[k])); v.sahneler[f][y.sahne] = {}; }
      save(user, v); await produce(job, v); await yayin.pack(job, v);
    }, v.id) });
  });
  app.get('/api/witness/:id', (req, res) => {
    const v = own(req, res); if (!v) return; const note = (d) => [v.story.aciklama[d], AI_NOTE[d]].filter(Boolean).join('\n\n');
    res.json({ ...summary(v), not: v.not, istenen: v.istenen, sinir: { yer: PLACE_MAX, alt: SUB_MAX, metin: LINE_MAX }, anlatim: !!v.story.anlatim, muzik: !!v.story.muzik, sesler: voicesOf(null, v.story.sesler), voices, aciklama: { tr: note('tr'), en: note('en') }, sahneler: v.story.sahneler.map((s, i) => ({ yer: s.yer, alt: s.alt, metin: s.metin || null, durum: Object.fromEntries(Object.entries(v.sahneler).map(([f, L]) => [f, { resim: L[i].resim || null, klip: !!L[i].klip, uyari: L[i].uyari || '' }])) })) });
  });
  app.get('/api/witness/:id/scene/:n', (req, res) => { const v = own(req, res); if (!v) return; const s = v.sahneler[req.query.f === 'yatay' ? 'yatay' : 'dikey']?.[Number(req.params.n)], p = s?.resim && path.join(sceneDir(req.session.user, v.id), path.basename(s.resim)); if (!p || !fs.existsSync(p)) return err(res, 404, 'Resim bulunamadı.'); res.type('image/png').sendFile(p, { headers: { 'Cache-Control': 'private, max-age=86400' } }); });
  const file = (ext, type) => (req, res) => {
    const v = own(req, res); if (!v) return; const k = v.videolar.includes(req.query.f) ? req.query.f : v.videolar[0], p = k && fileOf(req.session.user, v.id, `${k}.${ext}`); if (!p || !fs.existsSync(p)) return err(res, 404, 'Dosya bulunamadı.');
    if (req.query.download) res.setHeader('Content-Disposition', `attachment; filename="${v.id}-${k}.${ext}"; filename*=UTF-8''${encodeURIComponent(`${v.story.baslik[k.slice(0, 2)]} (${k}).${ext}`)}`); res.type(type).sendFile(p, { headers: { 'Cache-Control': 'private, no-cache' } });
  };
  app.get('/api/witness/:id/video', file('mp4', 'video/mp4')); app.get('/api/witness/:id/poster', file('jpg', 'image/jpeg'));
  app.delete('/api/witness/:id', (req, res) => {
    const v = own(req, res), user = req.session.user; if (!v) return; if (running && running.user === user) return err(res, 409, 'Şu anda bir video hazırlanıyor; önce işi durdurun ya da bitmesini bekleyin.');
    rm(fileOf(user, v.id)); yayin.drop(user, v.id); for (const d of LANGS) for (const f of FORMATS) for (const e of ['mp4', 'jpg']) rm(fileOf(user, v.id, `${d}-${f}.${e}`)); rm(sceneDir(user, v.id)); res.json({ ok: true });
  });
}
module.exports = { registerWitnessRoutes, drawWitness, load, list };
