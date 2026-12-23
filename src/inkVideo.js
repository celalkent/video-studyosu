// Mürekkep Stüdyo: konu → Claude senaryo ve çekim planı yazar → ElevenLabs seslendirir → WebGL dünya çizilir → MP4.
//   data/ink/<kullanıcı>/<mk-…>.json (plan), .mp4 (video), .png (kapak)
// Çizim, müzik ve efektler koddur (remotion/ink). Yalnız anlatım ElevenLabs kotası harcar; değişmeyen satır önbellekten gelir.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { spawn } = require('child_process');
for (const f of ['kraken', 'models', 'guide']) require(`../remotion/ink/${f}`);
const G = globalThis.InkGuide, { CREATURES, PROPS } = globalThis.InkModels;
const { VOICES, voiceOf, castOf } = require('./inkVoices');
const { getProvider, isCached } = require('./audio');
const { requestJson, claudeCodeChat, claudeCodeAvailable, writerChat } = require('./script');

const ID_RE = /^mk-[a-f0-9]{16}$/;
const MAX_TOPIC = 300;
const RENDER_TIMEOUT_MS = 25 * 60_000;
const KEEP_LINE = 'Şu anda bir mürekkep video hazırlanıyor. Lütfen bitmesini bekleyin.';
const LANG_NAME = { tr: 'Türkçe', en: 'İngilizce' };

const root = () => path.join(path.resolve(process.env.DATA_DIR || path.join(__dirname, '..', 'data')), 'ink');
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

// --- senaryo istemi ---------------------------------------------------------------------------------------
const WORDS = { tr: { 30: '60-70', 45: '92-106', 60: '126-142' }, en: { 30: '66-78', 45: '102-118', 60: '140-158' } };
const opts = (o) => Object.entries(o).map(([k, d]) => `${k} (${d})`).join(', ');
const SAMPLE = globalThis.InkStory.LINES;
function planMessages({ konu, sure, dil }) {
  const [mn, mx] = G.LIMIT[sure];
  const system = `"Absürt ama ciddi ciddi anlatılan rehber" tarzında dikey kısa videolar yazan bir senarist ve yönetmensin. Mürekkep çizgili bir dünyada minicik bir kahraman, dev bir yaratıkla karşılaşır; anlatıcı bir uzman ciddiyetiyle adım adım ne yapılacağını anlatır. Mizah, saçma durumun soğukkanlı anlatımından gelir.

SENARYO
1. İlk cümle kanca: "X istiyorsan, önce Y" gibi beklenmedik bir ilk adım. Giriş, selam, tanıtım yok.
2. Hemen nedenini söyle; sonra tehlikeyi büyüt; ortada püf noktasını ver ve gündelik bir benzetmeyle açıkla; sonra uygula; sakinleş; son cümlede şakayla bitir. Son cümle ilk cümleye bağlanınca video başa dönmüş gibi olsun.
3. Her çekim TEK kısa cümle ya da iki çok kısa cümle (3-12 kelime). Konuşma dili, emir kipi, somut fiiller. Bağlaçlarla akıt: "Çünkü", "Ama", "Sonra", "Şimdi püf noktası".
4. Cümle, o çekimde GÖRÜNENİ anlatmalı. Çizilmeyen nesne, yer ya da hayvandan söz etme. Aynı nesne video boyunca aynı kalsın: önce "nesne" ile göster, sonra "kullan" ya da "firlat" ile kullan.
5. Yardımcı hayvan yalnız bir kez, "ciglik" çekiminde bağırır.
6. Yaratık gerçek bir hayvansa ya da konu gerçek bilgi içeriyorsa bilgiler doğru olsun; emin olmadığın sayıyı yazma. Efsane yaratıklarında halk anlatılarına ve kendi iç mantığına sadık kal.
7. Bilinen film, oyun, çizgi roman karakteri ya da marka adı kullanma. Kan, vahşet, gerçek kişiye hakaret yok. Gerçek hayatta uygulanınca birine zarar verecek tarif yazma.
8. Sayıları yazıyla yaz ("on iki metre"); emoji, tırnak, uzun tire kullanma (T-rex gibi adlardaki kısa çizgi kalır).
Örnek anlatım (yalnız TONU örnek al, konusunu ve cümlelerini kullanma): ${SAMPLE[dil].join(' ')}

DÜNYA (yalnız bunlar çizilebilir)
- mekan: ${opts(G.PLACES)}
- zaman: ${G.TIMES.join(', ')}. Bir çekime isteğe bağlı "zaman" yazılarak vakit değiştirilebilir (ör. sonda "safak").
- kahraman.kiyafet: ${opts(G.KITS)}; kahraman.cins: kadin | erkek
- yardimci: ${opts(G.PALS)}
- yaratik: ${Object.entries(CREATURES).map(([k, c]) => `${k} (${c.d}; ${c.yer === 'deniz' ? 'yalnız deniz' : 'deniz dışında her yer'}; boyu yaklaşık ${c.boy} m)`).join(', ')}
- NESNE listesi: ${Object.entries(PROPS).map(([k, p]) => `${k} (${p[0]})`).join(', ')}
Konudaki yaratık listede yoksa ona çok benzeyenini seç ve metinde listedeki yaratığın adını kullan; bu durumda uygunluk "kismi". Konu dev bir yaratıkla karşılaşma olarak hiç anlatılamıyorsa uygunluk "yok" yaz.

ÇEKİM TİPLERİ
${G.catalogue()}

KURGU
- İlk çekim "acilis", son çekim "surpriz". Aynı tip art arda gelmez; "acilis", "surpriz", "goz", "boy", "ciglik" en fazla bir kez, diğerleri en fazla iki kez.
- "kesit" ya da "goz" ilk dört çekim içinde olsun. "nesne" çekimi, o nesnenin kullanıldığı çekimden önce gelsin.
- kiyas_yazi ve olcu ekranda görünür; metnin diliyle yaz ve anlatımla çelişmesin.
- ${LANG_NAME[dil]} yaz: "metin", "kiyas_yazi", "baslik", "aciklama" ${LANG_NAME[dil]} olacak. Seçenek adları (tip, nesne vb.) aynen yukarıdaki gibi kalır.

${sure} saniye: ${mn}-${mx} çekim, toplam ${WORDS[dil][sure]} kelime. YALNIZCA şu JSON'u döndür:
{"uygunluk":"tam|kismi|yok","not":"kısmi ya da yok ise kısa Türkçe açıklama, yoksa boş","baslik":"YouTube başlığı (en fazla 80 harf)","aciklama":"2 cümle ve 3-5 etiket (#)","mekan":"...","zaman":"...","kahraman":{"kiyafet":"...","cins":"..."},"yardimci":"...","yaratik":"...","cekimler":[{"tip":"acilis","metin":"...","konusan":"anlatici","<parametre>":"<değer>"}]}`;
  return [{ role: 'system', content: system }, { role: 'user', content: `Konu: ${konu}` }];
}
const asker = (chat, onChild) => chat || ((m) => (claudeCodeAvailable() ? claudeCodeChat(m, { onChild }) : writerChat(m)));
const wordCount = (s) => s.cekimler.reduce((n, c) => n + c.metin.split(/\s+/).length, 0);
// Süreyi sözcük sayısı belirler; biraz taşma olağan, fazlası Claude'a geri gönderilir
const fits = (dil, sure) => (story) => { const max = Number(WORDS[dil][sure].split('-')[1]), n = wordCount(story); if (n > max * 1.1) throw new Error(`metin çok uzun: toplam ${n} kelime, en fazla ${max} olmalı; cümleleri kısalt`); return story; };
async function planStory(req, { chat, onChild } = {}) {
  const fit = fits(req.dil, req.sure);
  const r = await requestJson(planMessages(req), (o) => {
    if (o.uygunluk === 'yok') return { unfit: String(o.not || '').slice(0, 300) };
    const story = G.cleanStory(o, req);
    return { story: fit(story), note: o.uygunluk === 'kismi' ? String(o.not || '').slice(0, 300) : '' };
  }, { chat: asker(chat, onChild), maxAttempts: 3 });
  if (r.unfit !== undefined) throw Object.assign(new Error('konu uygun değil'), { userMessage: `Bu konu eldeki çizimlerle anlatılamıyor. ${r.unfit}`.trim() });
  return r;
}

function translateMessages(story, dil) {
  const system = `Absürt rehber videolarının anlatımını ${LANG_NAME[story.dil]} dilinden ${LANG_NAME[dil]} diline uyarlarsın. Kelime kelime çevirme: o dilde bir anlatıcının söyleyeceği kadar doğal, kısa ve komik yaz; anlam, nesneler ve bilgiler aynen kalsın.
- metin: her çekimde tek kısa cümle ya da iki çok kısa cümle, en fazla ${G.LINE_MAX} harf. Bütün çekimlerin toplamı ${WORDS[dil][story.sure]} kelime olsun. Çekim sayısı ve sırası aynı kalsın. Tamamı büyük harfle yazılmış bağırma cümlesi yine büyük harfle ve en fazla 4 kelime olsun.
- kiyas_yazi en fazla 16 harf, olcu en fazla 12 harf (varsa).
- Sayıları yazıyla yaz; emoji, tırnak, uzun tire kullanma (T-rex gibi adlardaki kısa çizgi kalır).
- Video başlığı en fazla 80 harf; açıklama ve # etiketleri de uyarlansın.
Ton örneği: ${SAMPLE[dil].slice(0, 6).join(' ')}
YALNIZCA aynı yapıda JSON döndür.`;
  return [{ role: 'system', content: system }, { role: 'user', content: JSON.stringify(G.textsOf(story)) }];
}
async function translate(story, dil, { chat, onChild } = {}) {
  try {
    return (await requestJson(translateMessages(story, dil), (o) => ({ story: fits(dil, story.sure)(G.translateStory(story, o, dil)) }), { chat: asker(chat, onChild), maxAttempts: 3 })).story;
  } catch (e) { throw Object.assign(e, { userMessage: `${LANG_NAME[dil]} sürüm yazılamadı (Claude yanıt vermedi ya da kullanım sınırı doldu). Biraz sonra tekrar deneyin.` }); }
}

// Seslendirme başlamadan önce kota yeterli mi: yarım kalmış ses boşuna karakter harcamasın
async function checkVoice(story) {
  const p = getProvider('elevenlabs'), ready = await p.available();
  if (!ready.ok) throw Object.assign(new Error('ElevenLabs kullanılamıyor'), { userMessage: 'Bu stüdyo ElevenLabs sesiyle anlatır ama ElevenLabs bağlantısı hazır değil. Ayarlar sayfasından API anahtarını kontrol edin.' });
  const need = story.cekimler.map((_, i) => castOf(story, i)).filter((c) => !isCached(c.text, c.voice, p, c.rate, story.dil, c.emotion)).reduce((n, c) => n + c.text.length, 0);
  const q = need ? await p.quota().catch(() => null) : null;
  if (q && q.remaining < need) throw Object.assign(new Error('kota yetersiz'), { userMessage: `ElevenLabs karakter hakkınız bu videoya yetmiyor (kalan ${q.remaining}, gereken ${need}). Hakkınız yenilenince tekrar deneyin.` });
}

function renderStory(story, out, poster, { onChild, onProgress } = {}) {
  return new Promise((resolve, reject) => {
    const plan = `${out}.plan.json`;
    fs.writeFileSync(plan, JSON.stringify(story));
    const child = spawn(process.execPath, [path.join(__dirname, '..', 'scripts', 'ink-render.js'), plan, out, '--kapak', poster], { windowsHide: true });
    onChild?.(child);
    let err = '';
    const timer = setTimeout(() => child.kill(), RENDER_TIMEOUT_MS);
    child.stdout.on('data', (d) => { const m = String(d).match(/(SES|PROGRESS) (\d+)/g); if (m) { const [k, n] = m[m.length - 1].split(' '); onProgress?.(k === 'SES' ? 'voice' : 'render', Number(n)); } });
    child.stderr.on('data', (d) => { err = (err + d).slice(-1500); });
    child.on('error', (e) => { clearTimeout(timer); rm(plan); reject(e); });
    child.on('close', (code) => {
      clearTimeout(timer); rm(plan);
      if (code === 0) return resolve();
      const known = err.match(/KULLANICI (.+)/);
      reject(Object.assign(new Error(err.trim() || `çıkış kodu ${code}`), known ? { userMessage: known[1].trim() } : {}));
    });
  });
}

// --- rotalar ----------------------------------------------------------------------------------------------
function registerInkRoutes(app, deps = {}) {
  const render = deps.render || renderStory, voiceCheck = deps.render ? async () => {} : checkVoice;
  const jobs = new Map(); // kullanıcı → son iş
  let running = null;
  const err = (res, status, error) => res.status(status).json({ error });
  const jobView = (j) => (j ? { id: j.id, kind: j.kind, status: j.status, progress: j.progress, konu: j.konu, adim: j.adim, adimlar: j.adimlar, error: j.error || null, videoId: j.videoId || null, startedAt: j.startedAt } : null);
  const summary = (v) => ({ id: v.id, konu: v.konu, baslik: v.story.baslik, yaratik: v.story.yaratik, mekan: v.story.mekan, sure: v.story.sure, dil: v.story.dil, created_at: v.created_at, updated_at: v.updated_at || v.created_at });
  const newId = () => `mk-${crypto.randomBytes(8).toString('hex')}`;
  const voices = Object.fromEntries(Object.entries(VOICES).map(([dil, l]) => [dil, l.map(({ id, ad, cins }) => ({ id, ad, cins }))]));
  const pickVoices = (b, old = {}) => ({ tr: voiceOf('tr', b?.tr || old.tr).id, en: voiceOf('en', b?.en || old.en).id });
  const siblings = (user, v) => list(user).filter((x) => x.id !== v.id && (x.grup || x.id) === (v.grup || v.id));

  // İki dilli üretimde adımlar sırayla işlenir; ikinci dil yarıda kalsa da biten video kayıtlı kalır
  async function run(job, steps) {
    for (const [i, s] of steps.entries()) { Object.assign(job, { videoTarget: s.id, adim: i + 1, status: s.status, progress: 0 }); if (!(await runStep(job, s.work))) break; }
    if (!job.stopped && job.status !== 'error') Object.assign(job, { status: 'done', progress: 100 });
    if (running === job) running = null;
  }
  async function runStep(job, work) {
    const id = job.videoTarget, dir = path.dirname(fileOf(job.user, id)), tmp = path.join(dir, `${id}.yeni.mp4`), png = path.join(dir, `${id}.yeni.png`);
    const onChild = (c) => { job.child = c; if (job.stopped) c.kill(); };
    const check = () => { if (job.stopped) throw new Error('durduruldu'); };
    try {
      fs.mkdirSync(dir, { recursive: true });
      const v = await work({ onChild });
      check();
      Object.assign(job, { status: 'voice', progress: 0 });
      await voiceCheck(v.story);
      check();
      await render(v.story, tmp, png, { onChild, onProgress: (status, progress) => { if (!job.stopped) Object.assign(job, { status, progress }); } }).catch((e) => { throw Object.assign(e, { userMessage: e.userMessage || 'Video çizilirken bir hata oluştu. Lütfen tekrar deneyin.' }); });
      check();
      fs.renameSync(tmp, fileOf(job.user, id, 'mp4'));
      if (fs.existsSync(png)) fs.renameSync(png, fileOf(job.user, id, 'png'));
      save(job.user, v);
      job.videoId = job.videoId || id;
      return true;
    } catch (e) {
      if (!job.stopped) {
        console.error(`[mürekkep] ${id}: ${e.message}`);
        Object.assign(job, { status: 'error', error: e.userMessage || 'Senaryo yazılamadı (Claude yanıt vermedi ya da kullanım sınırı doldu). Biraz sonra tekrar deneyin.' });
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
  const translateStep = (user, sourceId, dil) => { const id = newId(); return { id, status: 'translate', work: async ({ onChild }) => {
    const v = load(user, sourceId), sesler = pickVoices(v.story.sesler);
    return { id, grup: v.grup || v.id, konu: v.konu, note: v.note, created_at: new Date().toISOString(), story: { ...(await translate(v.story, dil, { chat: deps.chat, onChild })), sesler, ses: sesler[dil], muzik: v.story.muzik } };
  } }; };

  app.get('/api/ink', (req, res) => res.json({ videos: list(req.session.user).map(summary), voices, seconds: G.SECONDS }));
  app.post('/api/ink', (req, res) => {
    const b = req.body || {}, konu = String(b.konu || '').replace(/\s+/g, ' ').trim(), sure = Number(b.sure) || 45, both = b.dil === 'ikisi', dil = b.dil === 'en' ? 'en' : 'tr';
    if (konu.length < 3) return err(res, 400, 'Lütfen bir konu yazın.');
    if (konu.length > MAX_TOPIC) return err(res, 400, `Konu en fazla ${MAX_TOPIC} karakter olabilir.`);
    if (!G.SECONDS.includes(sure)) return err(res, 400, 'Süre 30, 45 ya da 60 saniye olmalı.');
    for (const d of ['tr', 'en']) if (b.sesler?.[d] && !VOICES[d].some((v) => v.id === b.sesler[d])) return err(res, 400, 'Seçilen ses bulunamadı. Sayfayı yenileyip tekrar seçin.');
    if (running) return err(res, 409, KEEP_LINE);
    const id = newId(), sesler = pickVoices(b.sesler);
    const first = { id, status: 'plan', work: async ({ onChild }) => {
      const { story, note } = await planStory({ konu, sure, dil }, { chat: deps.chat, onChild });
      return { id, konu, note, created_at: new Date().toISOString(), story: { ...story, sesler, ses: sesler[dil], muzik: b.muzik !== false } };
    } };
    res.status(202).json({ job: start(req, 'create', konu, both ? [first, translateStep(req.session.user, id, 'en')] : [first]) });
  });
  app.get('/api/ink/job', (req, res) => res.json({ job: jobView(jobs.get(req.session.user)) }));
  app.post('/api/ink/job/cancel', (req, res) => {
    const j = jobs.get(req.session.user);
    if (!j || j !== running) return err(res, 409, 'Çalışan bir mürekkep video işi yok.');
    j.stopped = true; j.status = 'cancelled'; j.child?.kill();
    res.json({ ok: true });
  });
  // Aynı sahnelerle diğer dilde yeni video
  app.post('/api/ink/:id/translate', (req, res) => {
    const v = load(req.session.user, req.params.id);
    if (!v) return err(res, 404, 'Video bulunamadı.');
    const dil = v.story.dil === 'en' ? 'tr' : 'en';
    if (siblings(req.session.user, v).some((x) => x.story.dil === dil)) return err(res, 409, `Bu videonun ${LANG_NAME[dil]} sürümü zaten var.`);
    if (running) return err(res, 409, KEEP_LINE);
    res.status(202).json({ job: start(req, 'translate', v.konu, [translateStep(req.session.user, v.id, dil)]) });
  });
  // Cümleleri, sesi ya da müziği değiştirip yeniden çizer (Claude kullanılmaz; yalnız değişen cümleler yeniden seslendirilir)
  app.post('/api/ink/:id/render', (req, res) => {
    const v = load(req.session.user, req.params.id), b = req.body || {};
    if (!v) return err(res, 404, 'Video bulunamadı.');
    if (running) return err(res, 409, KEEP_LINE);
    if (!Array.isArray(b.metinler) || b.metinler.length !== v.story.cekimler.length) return err(res, 400, 'Cümle listesi videoyla uyuşmuyor. Sayfayı yenileyip tekrar deneyin.');
    if (b.ses && !VOICES[v.story.dil].some((x) => x.id === b.ses)) return err(res, 400, 'Seçilen ses bulunamadı. Sayfayı yenileyip tekrar seçin.');
    let story;
    try { story = G.cleanStory({ ...v.story, cekimler: v.story.cekimler.map((c, i) => ({ ...c, metin: b.metinler[i] })) }, v.story); } catch (e) { return err(res, 400, `${e.message}.`); }
    const ses = b.ses || v.story.ses, sesler = { ...v.story.sesler, [v.story.dil]: ses };
    res.status(202).json({ job: start(req, 'render', v.konu, [{ id: v.id, status: 'voice', work: async () => ({ ...v, story: { ...story, ses, sesler, muzik: b.muzik !== false }, updated_at: new Date().toISOString() }) }]) });
  });
  app.get('/api/ink/:id', (req, res) => { const v = load(req.session.user, req.params.id); return v ? res.json({ ...summary(v), voices: voices[v.story.dil], ses: v.story.ses, diger: siblings(req.session.user, v).map((x) => ({ id: x.id, dil: x.story.dil })), note: v.note || '', aciklama: v.story.aciklama, muzik: v.story.muzik !== false, cekimler: v.story.cekimler.map(({ tip, metin, konusan }) => ({ tip, metin, konusan })) }) : err(res, 404, 'Video bulunamadı.'); });
  const file = (ext, type) => (req, res) => {
    const v = load(req.session.user, req.params.id), f = v && fileOf(req.session.user, v.id, ext);
    if (!f || !fs.existsSync(f)) return err(res, 404, 'Dosya bulunamadı.');
    if (req.query.download) res.setHeader('Content-Disposition', `attachment; filename="${v.id}.${ext}"; filename*=UTF-8''${encodeURIComponent(`${v.story.baslik || v.id}.${ext}`)}`);
    res.type(type).sendFile(f, { headers: { 'Cache-Control': 'private, no-cache' } });
  };
  app.get('/api/ink/:id/video', file('mp4', 'video/mp4'));
  app.get('/api/ink/:id/poster', file('png', 'image/png'));
  app.delete('/api/ink/:id', (req, res) => {
    const v = load(req.session.user, req.params.id);
    if (!v) return err(res, 404, 'Video bulunamadı.');
    if (running && running.videoTarget === v.id) return err(res, 409, 'Bu video şu anda çiziliyor; önce işi durdurun.');
    for (const e of ['json', 'mp4', 'png']) rm(fileOf(req.session.user, v.id, e));
    res.json({ ok: true });
  });
}

module.exports = { registerInkRoutes, planMessages, planStory, translate, checkVoice, renderStory, load, list, ID_RE };
