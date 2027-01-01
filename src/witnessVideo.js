// Tarih Tanığı: konu ve tür → sorular → olay zinciri, senaryo taslağı ve mantık denetimi (witnessStory.js, witnessPlan.js, witnessTypes.js) → kullanıcının onayı → resim ve hareket (witnessMotion.js, ekran kartında, ücretsiz) → istenirse anlatım (witnessVoice.js) → ortam sesi ve istenirse müzik (witnessSound.js) → Remotion.
//   data/witness/<kullanıcı>/<tt-…>.json, <tt-…>.<dil>-<biçim>.mp4 ve .jpg, <tt-…>/ (resimler ve klipler; bütün diller ortak kullanır)
// v.taslak: onaylanmadı, hiçbir görüntü üretilmez. Üç turda düzelmeyen sahne (kotu) videoya girmez, kullanıcıya sorulur.
// Biten her sahne kaydedilir: durdurulan ya da hata veren iş "Devam et" ile kaldığı yerden sürer.
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const { studioPublish } = require('./studioPublish');
const GEN = require('./witnessGen'), MOTION = require('./witnessMotion'), { TYPE_IDS, typeOf, tempoOf, fixedOf } = require('./witnessTypes'), { SCENES, SURE, askQuestions, LANGS, PLACE_MAX, SUB_MAX, pickImages, checkClips, reviseScene, withTexts, framed, LINE_MAX, writeLines, shortenLine } = require('./witnessPlan'), { writeStory } = require('./witnessStory'), { makeSoundApart } = require('./witnessSound'), { speakLines, spoken } = require('./witnessVoice'), { VOICES, panelVoices } = require('./inkVoices'), { serve } = require('./brandVideo'), { makeScenes, stepper } = require('./sceneMaker'), LOCK = require('./gpuLock');

const ID_RE = /^tt-[a-f0-9]{16}$/, FORMATS = ['dikey', 'yatay'], MAX_TOPIC = 300, MAX_NOTE = 400, MAX_ANSWER = 200;
const KEEP_LINE = 'Şu anda bir Tarih Tanığı videosu hazırlanıyor. Lütfen bitmesini bekleyin.', AI_NOTE = { tr: 'Görüntüler yapay zekâ ile canlandırılmıştır.', en: 'Visuals are AI-generated reconstructions.' }, TOLD = { tr: 'Temsilî anlatım', en: 'Dramatised account' }, TOLD_NOTE = { tr: 'Anlatıcı temsilîdir; gerçek bir kişi değildir.', en: 'The narrator is a dramatised character, not a real person.' };
const noteOf = (v, d) => [AI_NOTE[d], typeOf(v.story)?.anlatim && TOLD_NOTE[d]].filter(Boolean).join(' '), told = (story, anlatim) => !!(typeOf(story)?.anlatim || anlatim);
// Kullanıcının karar vermesi gereken sahneler; eski videolarda sorulmaz
const pending = (v) => (v.story.tur ? [...new Set(Object.values(v.sahneler).flatMap((L) => L.flatMap((s, i) => (s.kotu ? [i] : []))))].sort((a, b) => a - b) : []);
// Kendiliğinden seçilen ses: anlatıcının cinsiyetine uyar ve hep ücretsizdir; ElevenLabs sesini yalnız kullanıcı seçer
const AUTO_VOICES = { kadin: { tr: 'emel', en: 'ava' }, erkek: { tr: 'ahmet', en: 'andrew' } }, autoVoices = (story) => AUTO_VOICES[story?.anlatici] || AUTO_VOICES.erkek, seedOf = (v) => parseInt(v.id.slice(3, 9), 16);
const voicesOf = (b, old, story) => ({ ...autoVoices(story), ...old, ...Object.fromEntries(LANGS.filter((d) => b?.[d]).map((d) => [d, b[d]])) }), badVoice = (b) => LANGS.some((d) => b?.[d] && !VOICES[d].some((x) => x.id === b[d])), BAD_VOICE = 'Seçilen ses bulunamadı. Sayfayı yenileyip tekrar seçin.';
// Bir dilin sesini belirleyen her şey: değişirse yalnız o dilin videosu yeniden birleştirilir
const soundKey = (story, d) => JSON.stringify([!!story.muzik, !!story.anlatim, ...(story.anlatim ? [voicesOf(null, story.sesler, story)[d], story.sahneler.map((s) => s.metin?.[d] ?? null)] : [])]);
const root = () => path.join(path.resolve(process.env.DATA_DIR || path.join(__dirname, '..', 'data')), 'witness');
const dirOf = (user) => path.join(root(), String(user).replace(/[^\w.-]/g, '_')), fileOf = (user, id, ext = 'json') => path.join(dirOf(user), `${id}.${ext}`), sceneDir = (user, id) => path.join(dirOf(user), id);
const rm = (p) => { try { fs.rmSync(p, { recursive: true, force: true }); } catch { /* kullanımda olabilir */ } };
function load(user, id) { if (!ID_RE.test(String(id))) return null; try { return JSON.parse(fs.readFileSync(fileOf(user, id), 'utf8')); } catch { return null; } }
function save(user, v) { const f = fileOf(user, v.id); fs.mkdirSync(dirOf(user), { recursive: true }); fs.writeFileSync(`${f}.tmp`, JSON.stringify(v, null, 1)); fs.renameSync(`${f}.tmp`, f); }
function list(user) { let files = []; try { files = fs.readdirSync(dirOf(user)).filter((f) => /^tt-[a-f0-9]{16}\.json$/.test(f)); } catch { /* henüz yok */ } return files.map((f) => load(user, f.slice(0, -5))).filter(Boolean).sort((a, b) => b.created_at.localeCompare(a.created_at)); }
const wanted = (v) => v.istenen.diller.flatMap((d) => v.istenen.formatlar.map((f) => `${d}-${f}`));

// Yeni klibin kamerası kendi yaklaşır; eski klibe hafif yaklaşma eklenir
const propsOf = ({ story, dil, format, klipler, base }) => ({ sahneler: story.sahneler.map((s, i) => ({ yer: s.yer[dil], alt: s.alt[dil], dosya: klipler[i].dosya, sure: klipler[i].sure, yaklas: klipler[i].model ? 0 : { yakin: 0.1, kalabalik: 0.1, genis: 0.05, dev: 0.05 }[s.kadraj] || 0, yakin: ['yakin', 'kalabalik'].includes(s.kadraj) })), dil, format, not: typeOf(story)?.anlatim ? TOLD[dil] : '', base, ses: `${base}/ses.wav` });
async function drawWitness({ story, dil, format, klipler, dir, wav, tmp }, { onChild, onProgress, onVideo }) {
  const { renderComposition } = require('./render'), { makeCancelSignal } = require('@remotion/renderer'), web = await serve(dir, wav), out = `${tmp}.mp4`, jpg = `${tmp}.jpg`, { cancelSignal, cancel } = makeCancelSignal(); onChild?.({ kill: cancel });
  try {
    await renderComposition('WitnessVideo', propsOf({ story, dil, format, klipler, base: web.base }), out, { cancelSignal, crf: 18, onProgress: (p) => onProgress(Math.round(p * 100)) });
    GEN.still(out, jpg, { at: 1.6, height: format === 'dikey' ? 1280 : 720 }); await onVideo(out, jpg);
  } finally { web.close(); rm(out); rm(jpg); }
}

function registerWitnessRoutes(app, deps = {}) {
  const G = { ...GEN, ...MOTION, ...deps.gen }, sound = deps.sound || makeSoundApart, speak = deps.speak || speakLines, voiceCheck = deps.voiceCheck || require('./inkVideo').checkVoice, voices = panelVoices(), draw = deps.draw || drawWitness, jobs = new Map(); let running = null; (app.locals.isler ||= []).push(() => running);
  const err = (res, status, error) => res.status(status).json({ error });
  const jobView = (j) => (j ? { id: j.id, status: j.status, progress: j.progress, konu: j.konu, sahne: j.sahne || null, sahneler: j.sahneler || null, kalan: j.kalan ?? null, error: j.error || null, videoId: j.videoId || null, startedAt: j.startedAt, hazir: j.hazir || null } : null);
  const summary = (v) => ({ id: v.id, konu: v.konu, baslik: v.story.baslik, tur: v.story.tur || null, taslak: !!v.taslak, karar: pending(v), sure: v.sure ?? v.story.sure, videolar: v.videolar, yarim: !v.taslak && wanted(v).some((k) => !v.videolar.includes(k)), created_at: v.created_at, updated_at: v.updated_at || v.created_at });
  const child = (job) => (c) => { job.child = c; if (job.stopped) c.kill(); }, check = (job) => { if (job.stopped) throw new Error('durduruldu'); }, ai = (job, more) => ({ chat: deps.chat, onChild: child(job), ...more });
  const stage = (job, status, progress = 0, more = {}) => { if (!job.stopped) Object.assign(job, { status, progress, kalan: null, sahne: null }, more); };
  const browser = (job) => ({ onBrowser: (b) => child(job)({ kill: () => b.close().catch(() => {}) }) });

  const yayin = studioPublish(app, '/api/witness', { load, fileOf, chat: deps.publishChat || deps.chat, langs: (v) => LANGS.filter((d) => v.videolar.some((k) => k.startsWith(d))), source: (v, dil) => ({ topic: v.konu, title: v.story.baslik[dil], narration: v.story.sahneler.map((s) => [s.yer[dil], s.alt[dil], v.story.anlatim && s.metin?.[dil]].filter(Boolean).join(', ')).join('. '), format: v.videolar.find((k) => k.startsWith(dil))?.slice(3), ek: noteOf(v, dil) }) });
  // Bir biçimin eksik sahnelerini tamamlar. v.sahneler[biçim][i] = { resim, klip, sure, uyari }
  async function scenesOf(job, v, f) {
    const S = v.story.sahneler, st = (v.sahneler[f] ||= S.map(() => ({})));
    return makeScenes({ scenes: S, st, dir: sceneDir(job.user, v.id), format: f, G, tag: 'tanık', ask: !!v.story.tur, more: (i) => ({ devam: S[i].devam && framed(S[i], 'devam', fixedOf(v.story, i)), tempo: tempoOf(v.story, i) }), prompt: (i, key) => framed(S[i], key, fixedOf(v.story, i)), pick: (rows, images) => pickImages(v.story, rows, ai(job, { images })), inspect: (ids, images) => checkClips(v.story, ids, ai(job, { images })), keep: () => { v.updated_at = new Date().toISOString(); save(job.user, v); }, check: () => check(job), child: child(job), stage: (...a) => stage(job, ...a), each: stepper((...a) => stage(job, ...a), () => check(job)), browser: browser(job) });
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
      const st = await scenesOf(job, v, f); if (pending(v).length) continue; const wav = path.join(dir, 'ses.wav'); let at = 0; const sureler = st.map((s) => s.sure); v.sure = Math.round(sureler.reduce((a, b) => a + b, 0)); const sc = v.story.sahneler.map((s, i) => { const from = at; at += st[i].sure; return { from, sure: st[i].sure, ortam: s.ortam, olay: s.olay, olaySn: s.olaySn }; });
      try {
        for (const [n, [dil, key]] of keys.entries()) {
          if (!n || v.story.anlatim) { // anlatım yoksa bütün diller aynı karışımı kullanır
            let lines = null; if (v.story.anlatim) {
              stage(job, 'ses'); lines = await speak(v.story, dil, sureler, { check: () => check(job), shorten: (i, max) => shortenLine(v.story, i, dil, max, ai(job)), onScene: (i) => { if (!job.stopped) Object.assign(job, { sahne: i + 1, sahneler: sureler.length }); } }).catch((e) => { throw Object.assign(e, { userMessage: e.userMessage || 'Seslendirme yapılamadı. İnternet bağlantınızı kontrol edip "Devam et" düğmesine basın.' }); }); check(job); save(job.user, v);
            }
            stage(job, 'render', Math.round((n * 100) / keys.length)); await sound(sc, wav, { lines, seed: v.story.muzik ? seedOf(v) : null, onChild: child(job) }); check(job);
          }
          await draw({ story: v.story, dil, format: f, klipler: st.map((s) => ({ dosya: s.klip, sure: s.sure, model: s.model })), dir, wav, tmp: path.join(dirOf(job.user), `${v.id}.yeni`) }, { onChild: child(job), onProgress: (p) => { if (!job.stopped) job.progress = Math.round((n * 100 + p) / keys.length); }, onVideo: (mp4, jpg) => { check(job); fs.renameSync(mp4, fileOf(job.user, v.id, `${key}.mp4`)); fs.renameSync(jpg, fileOf(job.user, v.id, `${key}.jpg`)); v.videolar = [...new Set([...v.videolar, key])]; v.updated_at = new Date().toISOString(); save(job.user, v); } });
        }
      } catch (e) { throw Object.assign(e, { userMessage: e.userMessage || 'Video birleştirilirken bir hata oluştu. "Devam et" düğmesiyle tekrar deneyin.' }); } finally { rm(wav); }
    }
    if (pending(v).length) job.hazir = 'askReady'; if (v.videolar.length) await yayin.pack(job, v);
  }
  function start(req, konu, status, work, videoId = null) {
    const job = { id: crypto.randomBytes(8).toString('hex'), user: req.session.user, konu, status, progress: 0, videoId, startedAt: Date.now() }; const free = LOCK.hold('Tarih Tanığı'); running = job; jobs.set(job.user, job);
    work(job).then(() => { if (!job.stopped) Object.assign(job, { status: 'done', progress: 100 }); }).catch((e) => { if (job.stopped) return; console.error(`[tanık] ${konu}: ${e.message}`); Object.assign(job, { status: 'error', error: e.userMessage || (['arastirma', 'plan', 'mantik'].includes(job.status) ? 'Senaryo yazılamadı (Claude yanıt vermedi ya da kullanım sınırı doldu). Biraz sonra tekrar deneyin.' : 'Video hazırlanırken bir hata oluştu. "Devam et" düğmesiyle kaldığı yerden sürdürebilirsiniz.') }); }).finally(() => { job.child = null; free?.(); if (running === job) running = null; });
    return jobView(job);
  }
  const NOT_READY = 'Görüntü üretimi bu bilgisayarda kurulu değil. Windows ve NVIDIA ekran kartı gerekir; "npm run resim:setup" komutuyla kurulur (yaklaşık 37 GB).';
  const DRAFT = 'Bu video henüz taslak. Önce taslağı onaylayın.', NOT_DRAFT = 'Bu taslak zaten onaylandı. Sayfayı yenileyin.', busy = (res) => (running ? err(res, 409, KEEP_LINE) : LOCK.busy() ? err(res, 409, LOCK.line()) : !G.status().hazir ? err(res, 400, NOT_READY) : null), one = (x) => String(x || '').replace(/\s+/g, ' ').trim();
  // Konu, not, süre ve tür: sorular ile taslak aynı denetimi kullanır. Dönüş: { hata } ya da temiz değerler
  const asked = (b) => { const konu = one(b.konu), not = one(b.not), sure = b.sure === undefined ? SURE : Number(b.sure), tur = b.tur === undefined ? 'gizli' : b.tur; if (konu.length < 3 || konu.length > MAX_TOPIC) return { hata: `Konu 3-${MAX_TOPIC} karakter olmalı.` }; if (not.length > MAX_NOTE) return { hata: `Not en fazla ${MAX_NOTE} karakter olabilir.` }; if (sure !== SURE) return { hata: `Tarih Tanığı videoları ${SURE} saniyedir.` }; if (!TYPE_IDS.includes(tur)) return { hata: 'Seçilen video türü bulunamadı.' }; return { konu, not, sure, tur }; };
  // Panelden gelen ses ayarları ve yazılar işlenmiş hikâye; geçersizse kullanıcıya gösterilecek hata fırlatır
  function edited(v, b) {
    if (badVoice(b.sesler)) throw new Error(BAD_VOICE); const story = { ...v.story, anlatim: told(v.story, b.anlatim === undefined ? v.story.anlatim : b.anlatim === true), muzik: b.muzik === undefined ? !!v.story.muzik : b.muzik === true, sesler: voicesOf(b.sesler, v.story.sesler, v.story) }; if (b.sahneler === undefined) return story;
    if (!Array.isArray(b.sahneler) || b.sahneler.length !== v.story.sahneler.length) throw new Error('Sahne listesi videoyla uyuşmuyor. Sayfayı yenileyip tekrar deneyin.'); try { return withTexts(story, b.sahneler); } catch (e) { throw new Error(`${e.message}.`); }
  }

  // Senaryonun tamamı; anlatım açıksa cümleler de yazılır ve denetlenir
  const write = (job, req, anlatim) => writeStory(req, ai(job, { anlatim, stage: (s) => stage(job, s), check: () => check(job) }));
  app.get('/api/witness', (req, res) => res.json({ videos: list(req.session.user).map(summary), sure: SURE, sahne: SCENES[SURE], turler: TYPE_IDS, voices, ...G.status() }));
  app.post('/api/witness/sorular', async (req, res) => {
    const b = req.body || {}, q = asked(b); if (q.hata) return err(res, 400, q.hata);
    try { res.json({ sorular: await askQuestions({ ...q, dil: b.dil === 'en' ? 'en' : 'tr' }, { chat: deps.chat }) }); } catch (e) { console.error(`[tanık] sorular: ${e.message}`); err(res, 502, 'Sorular hazırlanamadı (Claude yanıt vermedi ya da kullanım sınırı doldu). Tekrar deneyin ya da soruları atlayın.'); }
  });
  app.post('/api/witness', (req, res) => {
    const b = req.body || {}, q = asked(b), diller = b.dil === 'ikisi' ? LANGS : [b.dil || 'tr'], formatlar = b.format === 'ikisi' ? FORMATS : [b.format || 'dikey'];
    if (q.hata) return err(res, 400, q.hata); const { konu, not, sure, tur } = q, L = b.cevaplar === undefined ? [] : b.cevaplar; if (!Array.isArray(L) || L.length > 5 || L.some((c) => !one(c?.soru) || one(c.soru).length > MAX_ANSWER || one(c.cevap).length > MAX_ANSWER)) return err(res, 400, `Cevaplar en fazla ${MAX_ANSWER} karakter olabilir.`); const cevaplar = L.map((c) => ({ soru: one(c.soru), cevap: one(c.cevap) }));
    if (!formatlar.every((f) => FORMATS.includes(f)) || !diller.every((d) => LANGS.includes(d))) return err(res, 400, 'Seçilen video biçimi ya da dili bulunamadı.'); if (badVoice(b.sesler)) return err(res, 400, BAD_VOICE); if (busy(res)) return;
    res.status(202).json({ job: start(req, konu, 'arastirma', async (job) => {
      const anlatim = told({ tur }, b.anlatim === true), story = await write(job, { konu, not, sure, tur, cevaplar }, anlatim); check(job); Object.assign(story, { anlatim, muzik: b.muzik === true, sesler: voicesOf(b.sesler, null, story) }); const v = { id: `tt-${crypto.randomBytes(8).toString('hex')}`, konu, not, cevaplar, taslak: true, istenen: { diller, formatlar }, videolar: [], sahneler: {}, created_at: new Date().toISOString(), story }; save(job.user, v); job.videoId = v.id; await prepare(job, story, diller); save(job.user, v); job.hazir = 'draftReady';
    }) });
  });
  app.get('/api/witness/job', (req, res) => res.json({ job: jobView(jobs.get(req.session.user)) }));
  app.post('/api/witness/job/cancel', (req, res) => { const j = jobs.get(req.session.user); if (!j || j !== running) return err(res, 409, 'Çalışan bir Tarih Tanığı işi yok.'); j.stopped = true; j.status = 'cancelled'; j.child?.kill(); res.json({ ok: true }); });

  const own = (req, res) => { const v = load(req.session.user, req.params.id); if (!v) err(res, 404, 'Video bulunamadı.'); return v; };
  // Taslağı kullanıcının isteğiyle baştan yazar
  app.post('/api/witness/:id/taslak', (req, res) => {
    const v = own(req, res); if (!v) return; const istek = one(req.body?.istek); if (!v.taslak) return err(res, 409, NOT_DRAFT); if (istek.length < 3 || istek.length > MAX_NOTE) return err(res, 400, `İstek 3-${MAX_NOTE} karakter olmalı.`); let onceki; try { onceki = edited(v, req.body); } catch (e) { return err(res, 400, e.message); } if (busy(res)) return;
    res.status(202).json({ job: start(req, v.konu, 'plan', async (job) => {
      const { konu, not, cevaplar } = v, { tur, sure, anlatim, muzik, sesler } = onceki, yeni = await write(job, { konu, not, cevaplar, tur, sure, onceki, istek, zincir: v.story.zincir }, anlatim), eski = autoVoices(v.story), auto = autoVoices(yeni), story = Object.assign(yeni, { anlatim, muzik, sesler: Object.fromEntries(LANGS.map((d) => [d, sesler[d] === eski[d] ? auto[d] : sesler[d]])) }); check(job); await prepare(job, story, v.istenen.diller); v.story = story; v.updated_at = new Date().toISOString(); save(job.user, v); job.hazir = 'draftReady';
    }, v.id) });
  });
  app.post('/api/witness/:id/onay', (req, res) => {
    const v = own(req, res); if (!v) return; if (!v.taslak) return err(res, 409, NOT_DRAFT); let story; try { story = edited(v, req.body || {}); } catch (e) { return err(res, 400, e.message); } if (busy(res)) return;
    res.status(202).json({ job: start(req, v.konu, story.anlatim ? 'ses' : 'resim', async (job) => { await prepare(job, story, v.istenen.diller); v.story = story; v.taslak = false; save(job.user, v); await produce(job, v); }, v.id) });
  });
  // Devam et, yazı değiştir, sahne yenile, sorulan sahneyi kabul et, yeni dil ya da biçim ekle: hepsi aynı uçtan; yalnız değişen parça yeniden üretilir
  app.post('/api/witness/:id/render', (req, res) => {
    const v = own(req, res); if (!v) return; const b = req.body || {}, n = v.story.sahneler.length, yenile = Array.isArray(b.yenile) ? b.yenile : [], kabul = Array.isArray(b.kabul) ? b.kabul : []; if (v.taslak) return err(res, 409, DRAFT); if (busy(res)) return; if (kabul.some((i) => !Number.isInteger(i) || i < 0 || i >= n)) return err(res, 400, 'Onaylanacak sahne bulunamadı.');
    if (b.dil !== undefined && !LANGS.includes(b.dil)) return err(res, 400, 'Seçilen dil bulunamadı.'); if (b.format !== undefined && !FORMATS.includes(b.format)) return err(res, 400, 'Seçilen video biçimi bulunamadı.');
    for (const y of yenile) { if (!Number.isInteger(y?.sahne) || y.sahne < 0 || y.sahne >= n) return err(res, 400, 'Yenilenecek sahne bulunamadı.'); if (String(y.istek || '').length > MAX_NOTE) return err(res, 400, `Not en fazla ${MAX_NOTE} karakter olabilir.`); }
    let story; try { story = edited(v, b); } catch (e) { return err(res, 400, e.message); }
    const texts = (d) => JSON.stringify(story.sahneler.map((s) => [s.yer[d], s.alt[d]])) !== JSON.stringify(v.story.sahneler.map((s) => [s.yer[d], s.alt[d]])), stale = v.videolar.filter((k) => yenile.length || texts(k.slice(0, 2)) || soundKey(story, k.slice(0, 2)) !== soundKey(v.story, k.slice(0, 2)));
    const next = { ...v, videolar: v.videolar.filter((k) => !stale.includes(k)), istenen: { diller: [...new Set([...v.istenen.diller, ...(b.dil ? [b.dil] : [])])], formatlar: [...new Set([...v.istenen.formatlar, ...(b.format ? [b.format] : [])])] } }, open = [...new Set(wanted(next).filter((k) => !next.videolar.includes(k)).map((k) => k.slice(0, 2)))];
    const user = req.session.user; res.status(202).json({ job: start(req, v.konu, yenile.length ? 'plan' : story.anlatim ? 'ses' : 'hareket', async (job) => {
      await prepare(job, story, open); Object.assign(v, next, { story }); if (yenile.length) stage(job, 'plan'); // cümle ya da ses hakkı sorunu çıkarsa hazır videolar olduğu gibi kalır
      for (const y of yenile) { const istek = String(y.istek || '').trim(); if (istek) { Object.assign(v.story.sahneler[y.sahne], await reviseScene(v.story, y.sahne, istek, ai(job))); check(job); } }
      for (const y of yenile) for (const f of Object.keys(v.sahneler)) { const s = v.sahneler[f][y.sahne]; for (const k of ['resim', 'klip']) if (s[k]) rm(path.join(sceneDir(user, v.id), s[k])); v.sahneler[f][y.sahne] = {}; }
      for (const i of kabul) for (const L of Object.values(v.sahneler)) delete L[i].kotu;
      save(user, v); await produce(job, v);
    }, v.id) });
  });
  app.get('/api/witness/:id', (req, res) => {
    const v = own(req, res); if (!v) return; const note = (d) => [v.story.aciklama[d], noteOf(v, d)].filter(Boolean).join('\n\n');
    res.json({ ...summary(v), not: v.not, istenen: v.istenen, sinir: { yer: PLACE_MAX, alt: SUB_MAX, metin: LINE_MAX }, anlatim: !!v.story.anlatim, muzik: !!v.story.muzik, sesler: voicesOf(null, v.story.sesler, v.story), voices, zincir: v.story.zincir || null, eksik: v.story.eksik || [], denetlendi: v.story.denetlendi ?? null, aciklama: { tr: note('tr'), en: note('en') }, sahneler: v.story.sahneler.map((s, i) => ({ yer: s.yer, alt: s.alt, metin: s.metin || null, goster: s.goster || null, neden: s.neden || null, halka: s.halka || 0, doruk: !!s.doruk, durum: Object.fromEntries(Object.entries(v.sahneler).map(([f, L]) => [f, { resim: L[i].resim || null, klip: L[i].klip || null, kotu: !!v.story.tur && !!L[i].kotu, uyari: L[i].uyari || '' }])) })) });
  });
  app.get('/api/witness/:id/scene/:n', (req, res) => { const v = own(req, res); if (!v) return; const s = v.sahneler[req.query.f === 'yatay' ? 'yatay' : 'dikey']?.[Number(req.params.n)], p = s?.resim && path.join(sceneDir(req.session.user, v.id), path.basename(s.resim)); if (!p || !fs.existsSync(p)) return err(res, 404, 'Resim bulunamadı.'); res.type('image/png').sendFile(p, { headers: { 'Cache-Control': 'private, max-age=86400' } }); });
  app.get('/api/witness/:id/clip/:n', (req, res) => { const v = own(req, res); if (!v) return; const s = v.sahneler[req.query.f === 'yatay' ? 'yatay' : 'dikey']?.[Number(req.params.n)], p = s?.klip && path.join(sceneDir(req.session.user, v.id), path.basename(s.klip)); if (!p || !fs.existsSync(p)) return err(res, 404, 'Sahne bulunamadı.'); res.type('video/mp4').sendFile(p, { headers: { 'Cache-Control': 'private, no-cache' } }); });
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
module.exports = { registerWitnessRoutes, drawWitness, propsOf, load, list };
