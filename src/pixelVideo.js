// Piksel Stüdyo: konu → Claude sahne planı yazar → piksel motoru çizer, ses üretir → MP4.
//   data/pixel/<kullanıcı>/<px-…>.json (plan), .mp4 (video), .png (kapak)
// Çizim ve ses tamamen koddur (remotion/pixel): dış ses, stok görüntü ya da ücretli servis kullanılmaz.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { spawn } = require('child_process');
const S = require('../remotion/pixel/story');
const { requestJson, claudeCodeChat, claudeCodeAvailable, writerChat } = require('./script');
const { studioPublish } = require('./studioPublish'), { withWatch } = require('./hook');

const ID_RE = /^px-[a-f0-9]{16}$/;
const MAX_TOPIC = 300;
const RENDER_TIMEOUT_MS = 15 * 60_000;
const KEEP_LINE = 'Şu anda bir piksel video hazırlanıyor. Lütfen bitmesini bekleyin.';

const root = () => path.join(path.resolve(process.env.DATA_DIR || path.join(__dirname, '..', 'data')), 'pixel');
const safeUser = (u) => String(u).replace(/[^\w.-]/g, '_');
const fileOf = (user, id, ext = 'json') => path.join(root(), safeUser(user), `${id}.${ext}`);
const rm = (p) => { try { fs.rmSync(p, { force: true }); } catch { /* kullanımda olabilir */ } };

function load(user, id) {
  if (!ID_RE.test(String(id))) return null;
  try { return JSON.parse(fs.readFileSync(fileOf(user, id), 'utf8')); } catch { return null; }
}
function save(user, v) {
  fs.mkdirSync(path.dirname(fileOf(user, v.id)), { recursive: true });
  const tmp = `${fileOf(user, v.id)}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(v, null, 2));
  fs.renameSync(tmp, fileOf(user, v.id));
}
function list(user) {
  let files = [];
  try { files = fs.readdirSync(path.join(root(), safeUser(user))).filter((f) => f.endsWith('.json')); } catch { /* henüz yok */ }
  return files.map((f) => load(user, f.slice(0, -5))).filter(Boolean).sort((a, b) => b.created_at.localeCompare(a.created_at));
}

// --- sahne planı istemi --------------------------------------------------------------------------------
const WORLD_RULES = {
  anatomi: 'Çizilebilen organlar: KALP ve damar (kalp_*, damar_tikanma), BEYİN ve sinir hücresi (beyin_*, noron, sinaps), GÖZ (goz_*), MİDE ve sindirim yolu (mide_*, sindirim), KOL: kırık, yara, mikroskop (diğer sahneler). Konunun organına ait sahneleri kullan; organı önce dıştan ya da çarpıcı anında göster, sonra kesite, en son mikroskop düzeyine in. Alakasız organ sahnesi koyma. Aynı kişinin gözü video boyunca aynı renkte kalsın (renk). Diş, kulak, akciğer, böbrek, deri dışı kemikler gibi çizimi olmayan bir organ şartsa uygunluk "yok" yaz. Sağ ve sol, organın sahibine göredir. Tıbbi öneri ve tedavi tavsiyesi verme, yaygın kabul gören bilgiyi yaz.',
  geometri: 'Her sahne bir ispat ya da ölçüm adımıdır. Aynı videoda en fazla iki farklı zemin kullan. Formüller ve sayılar doğru olmalı; ekranda gösterilen parametrelerle etiketteki sayı uyuşmalı (örneğin 3x3x3 küp için 27).',
  tarih: 'Yalnızca yaygın kabul gören tarihî bilgileri yaz; emin olmadığın sayı ve tarihi yazma, genel ifade kullan. Çizimler temsilîdir. Tarafları aşağılama, kan ve vahşet gösterme.',
  uzay: 'Yalnızca bilinen bilimsel bilgileri yaz; emin olmadığın sayıyı yazma. Çizimdeki uzaklıklar temsilîdir.',
};
function planMessages({ konu, dunya, sure, dil }) {
  const n = { 30: '8-10', 45: '11-14', 60: '14-18' }[sure];
  const system = `Dikey, çok hızlı tempolu piksel sanat videoları kurgulayan bir yönetmensin. Videoda dış ses YOKTUR: hikâyeyi yalnız görüntü, üstteki büyük başlık ve oklu iki satırlık etiket anlatır.
Hazır sahne tiplerinden bir sahne planı yaz. Yeni tip ya da parametre uydurma.

İZLEYİCİYİ TUTAN KURGU
1. İlk sahne en çarpıcı ANDIR (olayın kendisi, 1,5-2,5 sn). Ardından motor kendiliğinden geri sarar; sen TEKRAR sahnesi yazma.
2. 2. sahneden başlayarak aynı olayı yavaşlatıp içine gir: kesit, yakın plan, katman katman ilerleyiş.
3. Aynı sahneyi aynı parametrelerle iki kez üst üste kullanma; her 2-3 saniyede görünüm değişsin.
4. Ortada izleyicinin aklındaki soruyu sarı başlıkla sor. Sonraki sahne çözümü başlatır ("donus" = o sahnenin 0'dan başlayan sırası; müzik orada aydınlanır).
5. Zaman atlamalarında başlık ">> 3 GÜN", ağır çekimde "> YAVAŞ" biçiminde olsun.
6. Son sahne yeşil başlıklı sonuçtur ve ilk sahneye bağlanacak biçimde biter (video başa döner).

METİN
- baslik: en fazla 2 satır x 14 harf, tercihen 1-3 kelime. renk: beyaz | sari (soru, uyarı) | mavi (çözüm, işlem) | yesil (sonuç).
- etiket: [ne olduğu (en fazla 24 harf), kısa ve somut bilgi (en fazla 26 harf)]. İkisi birlikte okununca eksiksiz bir anlam taşımalı. Emoji, tırnak, noktalı virgül kullanma.
- hedef: okun göstereceği yer; sahne tipinin hedef listesinden seç ve etikette anlattığın şey gerçekten orada olsun.
- Etiket ekranda ÇİZİLENİ anlatır: çizilmeyen nesne, hayvan ya da kişiden söz etme; bir çizimi başka bir şeyin yerine kullanma.
- Metinlerin dili: ${dil === 'en' ? 'İngilizce' : 'Türkçe'}. "baslik" (video başlığı) ve "aciklama" da bu dilde.
- filtre (isteğe bağlı): rontgen | termal. Yalnız anlamlıysa en fazla bir sahnede kullan.

${WORLD_RULES[dunya]}

SAHNE TİPLERİ (${dunya})
${S.catalogue(dunya)}

Toplam ${sure} saniye, ${n} sahne. YALNIZCA şu JSON'u döndür:
{"uygunluk":"tam|kismi|yok","not":"konu bu çizimlerle tam anlatılamıyorsa kısa Türkçe açıklama, yoksa boş","baslik":"YouTube başlığı (en fazla 80 harf)","aciklama":"2 cümle ve 3-5 etiket (#)","donus":5,"sahneler":[{"sahne":"<sahne tipi>","sure":2.5,"baslik":"...","renk":"beyaz","etiket":["...","..."],"hedef":"...","filtre":null, "<parametre>":"<değer>"}]}`;
  return [{ role: 'system', content: system }, { role: 'user', content: `Konu: ${konu}` }];
}
async function planStory(req, { chat, onChild } = {}) {
  const ask = chat || ((m) => (claudeCodeAvailable() ? claudeCodeChat(m, { onChild }) : writerChat(m)));
  const r = await requestJson(withWatch(planMessages(req), { sessiz: true }), (o) => {
    if (o.uygunluk === 'yok') return { unfit: String(o.not || '').slice(0, 300) };
    return { story: S.cleanStory(o, req), note: o.uygunluk === 'kismi' ? String(o.not || '').slice(0, 300) : '' };
  }, { chat: ask });
  if (r.unfit !== undefined) throw Object.assign(new Error('konu uygun değil'), { userMessage: `Bu konu eldeki çizimlerle anlatılamıyor. ${r.unfit}`.trim() });
  return r;
}

const LANG_NAME = { tr: 'Türkçe', en: 'İngilizce' };
function translateMessages(story, dil) {
  const system = `Piksel kısa videoların ekran yazılarını ${LANG_NAME[story.dil]} dilinden ${LANG_NAME[dil]} diline çevirirsin. Kelime kelime değil, o dilde doğal ve çarpıcı yaz; anlam, sayılar ve bilgiler aynen kalsın.
- baslik: en fazla 2 satır x 14 harf (tek kelime 14 harfi geçemez), tercihen 1-3 kelime. Baştaki ">" ve ">>" işaretleri kalsın. "> YAVAŞ" ağır çekim demektir: İngilizcesi "> SLOW MOTION".
- etiket: [en fazla 24 harf, en fazla 26 harf]. Boşluklar da sayılır; sığmıyorsa anlamı bozmadan kısalt.
- metin (varsa): formül ya da sayı, en fazla 14 karakter. ${dil === 'en' ? 'Ondalık ayırıcı nokta olsun (3.14).' : 'Ondalık ayırıcı virgül olsun (3,14).'}
- Emoji, tırnak, noktalı virgül kullanma. Sahne sayısı ve sırası aynı kalsın.
- Video başlığı en fazla 80 harf; açıklama ve # etiketleri de çevrilsin.
YALNIZCA aynı yapıda JSON döndür.`;
  return [{ role: 'system', content: system }, { role: 'user', content: JSON.stringify(S.textsOf(story)) }];
}
async function translate(story, dil, { chat, onChild } = {}) {
  const ask = chat || ((m) => (claudeCodeAvailable() ? claudeCodeChat(m, { onChild }) : writerChat(m)));
  try {
    return (await requestJson(translateMessages(story, dil), (o) => ({ story: S.translateStory(story, o, dil) }), { chat: ask, maxAttempts: 3 })).story;
  } catch (e) { throw Object.assign(e, { userMessage: `${LANG_NAME[dil]} sürüm yazılamadı (Claude yanıt vermedi ya da kullanım sınırı doldu). Biraz sonra tekrar deneyin.` }); }
}

function renderStory(story, out, poster, { onChild, onProgress } = {}) {
  return new Promise((resolve, reject) => {
    const plan = `${out}.plan.json`;
    fs.writeFileSync(plan, JSON.stringify(story));
    const child = spawn(process.execPath, [path.join(__dirname, '..', 'scripts', 'pixel-render.js'), plan, out, poster], { windowsHide: true });
    onChild?.(child);
    let err = '';
    const timer = setTimeout(() => child.kill(), RENDER_TIMEOUT_MS);
    child.stdout.on('data', (d) => { const m = String(d).match(/PROGRESS (\d+)/g); if (m) onProgress?.(Number(m[m.length - 1].slice(9))); });
    child.stderr.on('data', (d) => { err = (err + d).slice(-1500); });
    child.on('error', (e) => { clearTimeout(timer); rm(plan); reject(e); });
    child.on('close', (code) => { clearTimeout(timer); rm(plan); if (code === 0) resolve(); else reject(new Error(err.trim() || `çıkış kodu ${code}`)); });
  });
}

// --- rotalar ----------------------------------------------------------------------------------------------
function registerPixelRoutes(app, deps = {}) {
  const render = deps.render || renderStory;
  const jobs = new Map(); // kullanıcı → son iş
  let running = null; (app.locals.isler ||= []).push(() => running);
  const err = (res, status, error) => res.status(status).json({ error });
  const jobView = (j) => (j ? { id: j.id, kind: j.kind, status: j.status, progress: j.progress, konu: j.konu, adim: j.adim, adimlar: j.adimlar, error: j.error || null, videoId: j.videoId || null, startedAt: j.startedAt } : null);
  const summary = (v) => ({ id: v.id, konu: v.konu, baslik: v.story.baslik, dunya: v.story.dunya, sure: v.story.sure, dil: v.story.dil, created_at: v.created_at, updated_at: v.updated_at || v.created_at });

  const yayin = studioPublish(app, '/api/pixel', { load, fileOf, chat: deps.publishChat || deps.chat, source: (v) => ({ topic: v.konu, title: v.story.baslik, narration: v.story.sahneler.map((s) => [s.baslik, ...(s.etiket || [])].filter(Boolean).join(', ')).join('. '), format: 'dikey' }) });

  // İki dilli üretimde adımlar sırayla işlenir; ikinci dil yarıda kalsa da biten video kayıtlı kalır
  async function run(job, steps) {
    for (const [i, s] of steps.entries()) { Object.assign(job, { videoTarget: s.id, adim: i + 1, status: s.status, progress: 0 }); if (!(await runStep(job, s))) break; }
    if (!job.stopped && job.status !== 'error') Object.assign(job, { status: 'done', progress: 100 });
    if (running === job) running = null;
  }
  async function runStep(job, { work, status }) {
    const id = job.videoTarget, dir = path.dirname(fileOf(job.user, id)), tmp = path.join(dir, `${id}.yeni.mp4`), png = path.join(dir, `${id}.yeni.png`);
    const onChild = (c) => { job.child = c; if (job.stopped) c.kill(); };
    const check = () => { if (job.stopped) throw new Error('durduruldu'); };
    try {
      fs.mkdirSync(dir, { recursive: true });
      const v = await work({ onChild });
      check();
      Object.assign(job, { status: 'render', progress: 0 });
      await render(v.story, tmp, png, { onChild, onProgress: (p) => { job.progress = p; } }).catch((e) => { throw Object.assign(e, { userMessage: 'Video çizilirken bir hata oluştu. Lütfen tekrar deneyin.' }); });
      check();
      fs.renameSync(tmp, fileOf(job.user, id, 'mp4'));
      if (fs.existsSync(png)) fs.renameSync(png, fileOf(job.user, id, 'png'));
      save(job.user, v);
      job.videoId = job.videoId || id;
      if (['plan', 'translate'].includes(status)) await yayin.pack(job, v); // yalnız yeni video; yeniden çizimde paket kalır
      return true;
    } catch (e) {
      if (!job.stopped) {
        console.error(`[piksel] ${id}: ${e.message}`);
        Object.assign(job, { status: 'error', error: e.userMessage || 'Sahne planı yazılamadı (Claude yanıt vermedi ya da kullanım sınırı doldu). Biraz sonra tekrar deneyin.' });
      }
    } finally {
      job.child = null;
      rm(tmp); rm(png);
    }
    return false;
  }
  const start = (req, kind, konu, steps) => {
    const job = { id: crypto.randomBytes(8).toString('hex'), user: req.session.user, kind, konu, videoTarget: steps[0].id, status: steps[0].status, adim: 1, adimlar: steps.length, progress: 0, startedAt: Date.now() };
    running = job;
    jobs.set(job.user, job);
    run(job, steps);
    return jobView(job);
  };
  const newId = () => `px-${crypto.randomBytes(8).toString('hex')}`;
  const translateStep = (user, sourceId, dil) => { const id = newId(); return { id, status: 'translate', work: async ({ onChild }) => {
    const v = load(user, sourceId), grup = v.grup || v.id;
    return { id, grup, konu: v.konu, note: v.note, created_at: new Date().toISOString(), story: await translate(v.story, dil, { chat: deps.chat, onChild }) };
  } }; };
  const siblings = (user, v) => list(user).filter((x) => x.id !== v.id && (x.grup || x.id) === (v.grup || v.id));

  app.get('/api/pixel', (req, res) => res.json({ videos: list(req.session.user).map(summary), worlds: Object.keys(S.WORLDS), seconds: S.SECONDS }));
  app.post('/api/pixel', (req, res) => {
    const b = req.body || {}, konu = String(b.konu || '').replace(/\s+/g, ' ').trim(), sure = Number(b.sure) || 30, both = b.dil === 'ikisi', dil = b.dil === 'en' ? 'en' : 'tr';
    if (!S.WORLDS[b.dunya]) return err(res, 400, 'Lütfen bir dünya seçin: anatomi, geometri, tarih ya da uzay.');
    if (konu.length < 3) return err(res, 400, 'Lütfen bir konu yazın.');
    if (konu.length > MAX_TOPIC) return err(res, 400, `Konu en fazla ${MAX_TOPIC} karakter olabilir.`);
    if (!S.SECONDS.includes(sure)) return err(res, 400, 'Süre 30, 45 ya da 60 saniye olmalı.');
    if (running) return err(res, 409, KEEP_LINE);
    const id = newId();
    const first = { id, status: 'plan', work: async ({ onChild }) => {
      const { story, note } = await planStory({ konu, dunya: b.dunya, sure, dil }, { chat: deps.chat, onChild });
      return { id, konu, note, created_at: new Date().toISOString(), story: { ...story, muzik: b.muzik !== false } };
    } };
    res.status(202).json({ job: start(req, 'create', konu, both ? [first, translateStep(req.session.user, id, 'en')] : [first]) });
  });
  app.get('/api/pixel/job', (req, res) => res.json({ job: jobView(jobs.get(req.session.user)) }));
  app.post('/api/pixel/job/cancel', (req, res) => {
    const j = jobs.get(req.session.user);
    if (!j || j !== running) return err(res, 409, 'Çalışan bir piksel video işi yok.');
    j.stopped = true; j.status = 'cancelled'; j.child?.kill();
    res.json({ ok: true });
  });
  // Aynı sahnelerle diğer dilde yeni video
  app.post('/api/pixel/:id/translate', (req, res) => {
    const v = load(req.session.user, req.params.id);
    if (!v) return err(res, 404, 'Video bulunamadı.');
    const dil = v.story.dil === 'en' ? 'tr' : 'en';
    if (siblings(req.session.user, v).some((x) => x.story.dil === dil)) return err(res, 409, `Bu videonun ${LANG_NAME[dil]} sürümü zaten var.`);
    if (running) return err(res, 409, KEEP_LINE);
    res.status(202).json({ job: start(req, 'translate', v.konu, [translateStep(req.session.user, v.id, dil)]) });
  });
  // Yazıları ya da müziği değiştirip yeniden çizer (yapay zekâ kullanılmaz; sahneler ve süreler aynı kalır)
  app.post('/api/pixel/:id/render', (req, res) => {
    const v = load(req.session.user, req.params.id), b = req.body || {};
    if (!v) return err(res, 404, 'Video bulunamadı.');
    if (running) return err(res, 409, KEEP_LINE);
    if (!Array.isArray(b.sahneler) || b.sahneler.length !== v.story.sahneler.length) return err(res, 400, 'Sahne listesi videoyla uyuşmuyor. Sayfayı yenileyip tekrar deneyin.');
    const story = { ...v.story, muzik: b.muzik !== false, sahneler: v.story.sahneler.map((s, i) => ({ ...s, ...S.cleanText({ renk: s.renk, ...(b.sahneler[i] || {}) }, v.story.dil) })) };
    res.status(202).json({ job: start(req, 'render', v.konu, [{ id: v.id, status: 'render', work: async () => ({ ...v, story, updated_at: new Date().toISOString() }) }]) });
  });
  app.get('/api/pixel/:id', (req, res) => { const v = load(req.session.user, req.params.id); return v ? res.json({ ...summary(v), diger: siblings(req.session.user, v).map((x) => ({ id: x.id, dil: x.story.dil })), note: v.note || '', aciklama: v.story.aciklama, muzik: v.story.muzik !== false, sahneler: v.story.sahneler.map(({ tip, kare, baslik, renk, etiket }) => ({ tip, saniye: Math.round((kare / S.FPS) * 10) / 10, baslik, renk, etiket })) }) : err(res, 404, 'Video bulunamadı.'); });
  const file = (ext, type) => (req, res) => {
    const v = load(req.session.user, req.params.id), f = v && fileOf(req.session.user, v.id, ext);
    if (!f || !fs.existsSync(f)) return err(res, 404, 'Dosya bulunamadı.');
    if (req.query.download) res.setHeader('Content-Disposition', `attachment; filename="${v.id}.${ext}"; filename*=UTF-8''${encodeURIComponent(`${v.story.baslik || v.id}.${ext}`)}`);
    res.type(type).sendFile(f, { headers: { 'Cache-Control': 'private, no-cache' } });
  };
  app.get('/api/pixel/:id/video', file('mp4', 'video/mp4'));
  app.get('/api/pixel/:id/poster', file('png', 'image/png'));
  app.delete('/api/pixel/:id', (req, res) => {
    const v = load(req.session.user, req.params.id);
    if (!v) return err(res, 404, 'Video bulunamadı.');
    if (running && running.videoTarget === v.id) return err(res, 409, 'Bu video şu anda çiziliyor; önce işi durdurun.');
    for (const e of ['json', 'mp4', 'png']) rm(fileOf(req.session.user, v.id, e));
    yayin.drop(req.session.user, v.id);
    res.json({ ok: true });
  });
}

module.exports = { registerPixelRoutes, planMessages, planStory, translate, renderStory, load, list, ID_RE };
