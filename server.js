require('./src/childConsole'); // ilk satır kalmalı: sonraki bütün modüllerin başlattığı programlar için
require('dotenv').config({ quiet: true });
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const express = require('express');
const session = require('express-session');

const users = require('./src/users');
const scriptLib = require('./src/script');
const publishLib = require('./src/publish');
const storage = require('./src/storage');
const render = require('./src/render');
const audioLib = require('./src/audio');
const styles = require('./src/styleStudio');
const chars = require('./src/characters');
const { createLocationStore } = require('./src/locations');
const { registerSettingsRoutes } = require('./src/settingsRoutes');
const { sceneCountForProfile } = require('./src/referenceProfiles');
const { fitNarration } = require('./src/narrationFit');
const effectsLib = require('./src/effects');
const templatesLib = require('./src/templates');
const refs = require('./src/referenceVideo');
const pixel = require('./src/pixelVideo');
const ink = require('./src/inkVideo');
const { copiedRuns } = require('./src/originality');
const { reviewNarration, preCheck } = require('./src/narrationReview');
const LOC = require('./remotion/locations');
const { toSrt, silentTimeline } = require('./remotion/timeline');

const OUT_DIR = path.resolve(process.env.OUT_DIR || path.join(__dirname, 'out'));
const RATE_LIMIT = 3; // kullanıcı başına dakikada en fazla istek (video üretimi/düzeltme)
const RATE_WINDOW_MS = 60_000;
const EXPAND_LIMIT = 6; // dakikada konu detaylandırma isteği
const MAX_BRIEF = 2000;
// Video başına en fazla değişiklik isteği (.env: REVISION_LIMIT, varsayılan 10). Sürüme dönüş sayılmaz.
const revisionLimit = () => Math.max(1, Number(process.env.REVISION_LIMIT) || 10);

function createApp(deps = {}) {
  const chat = deps.chat || scriptLib.plannerChat; // testlerde sahte LLM verilebilir; yoksa NVIDIA (yanıt vermezse Claude Code)
  // Süreye sığdırma metni yeniden yazmaktır: senaryoyu yazan model yapar. Küçük planlama modeli cümleleri telgraf diline
  // çeviriyordu ("Sustu, selam, batmayı reddetti."); senarist yanıt vermezse yine ona dönülür
  const rewriteChat = deps.chat || (async (messages) => {
    if (!scriptLib.writerEnabled()) return chat(messages);
    try { return await scriptLib.writerChat(messages); } catch { return chat(messages); }
  });
  // Senarist (güçlü model, 1. aşama): testlerde yalnızca açıkça verilirse; gerçekte .env SCRIPT_WRITER=off ile kapanır
  const writerChatFor = () => (deps.writerChat !== undefined ? deps.writerChat : deps.chat ? null : scriptLib.writerEnabled() ? scriptLib.writerChat : null);
  const renderVideo = deps.renderVideo || render.renderVideo;
  const buildAudio = deps.buildAudio || audioLib.buildAudio; // testlerde sahte ses verilebilir
  const renderStill = deps.renderStill || render.renderSceneStill; // storyboard küçük resimleri
  // Profilin parlaklık hedefi (lum_mean) için render öncesi ölçüm; testlerde sahte render kullanıldığı için atlanır
  const calibrateExposure = deps.calibrateExposure || (deps.renderVideo ? null : render.calibrateExposure);
  const narrate = deps.narrate || audioLib.narrate; // ses örneği
  // Mekânlar: her videonun kendi klasöründe (out/<kullanıcı>/<video>/locations), her videoda sıfırdan çizilir
  const locStore = createLocationStore({
    projectDir: (u, id) => projectDir(u, id),
    renderSvg: deps.renderLocationSvg,
    reviseLocation: (args) => scriptLib.reviseLocation(args, { chat }),
  });
  const REVIEW_TIMEOUT_MS = Number(process.env.LOCATION_REVIEW_TIMEOUT_MS) || 2 * 60 * 60_000; // onaysız bekleme sınırı
  audioLib.ensureSfxDir(); // assets/sfx yoksa README.txt ile oluşturulur
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', false);

  let secret = process.env.SESSION_SECRET;
  if (!secret) {
    secret = crypto.randomBytes(32).toString('hex');
    console.warn('[uyarı] SESSION_SECRET tanımlı değil; geçici bir anahtar üretildi (sunucu yeniden başlayınca oturumlar kapanır).');
  }
  // Saatin yanındaki simge (scripts/tepsi) buradan bakar: iş sürüyor mu, açık bir sayfa var mı. Anahtarı programı başlatırken o verir.
  const tepsi = process.env.VS_TEPSI;
  if (tepsi) {
    let son = 0;
    app.use((req, res, next) => {
      if (req.path !== '/tepsi' || req.get('x-tepsi') !== tepsi) { son = Date.now(); return next(); }
      res.json({ is: (app.locals.isler || []).some((is) => !!is()), sayfa: Date.now() - son < 30_000 });
    });
  }
  app.use(express.json({ limit: '50kb' }));
  app.use(
    session({
      name: 'panel.sid',
      secret,
      resave: false,
      saveUninitialized: false,
      cookie: { httpOnly: true, sameSite: 'lax', secure: process.env.COOKIE_SECURE === 'true', maxAge: 8 * 60 * 60 * 1000 },
    }),
  );
  app.use((req, res, next) => {
    res.set('X-Content-Type-Options', 'nosniff');
    res.set('X-Frame-Options', 'DENY');
    res.set('Referrer-Policy', 'same-origin');
    next();
  });
  // Yeni stüdyo arayüzü (React, `npm run build` ile web/dist'e derlenir). Derlenmemişse eski panel açılır.
  // Eski panel her durumda /klasik/ adresinde durur.
  const WEB_DIST = path.join(__dirname, 'web', 'dist');
  const hasStudio = () => fs.existsSync(path.join(WEB_DIST, 'index.html'));
  app.use('/klasik', express.static(path.join(__dirname, 'public'), { index: 'index.html' }));
  const studioStatic = express.static(WEB_DIST, { index: 'index.html' });
  app.use((req, res, next) => (hasStudio() ? studioStatic(req, res, next) : next()));
  app.use(express.static(path.join(__dirname, 'public'), { index: 'index.html' }));
  // Panel, videolardaki altyazıyla aynı yazı tipini (Rubik, OFL) kullanır.
  app.use('/fonts', express.static(path.join(__dirname, 'remotion', 'public', 'fonts'), { maxAge: '7d' }));

  // --- Giriş ---------------------------------------------------------------
  const loginAttempts = new Map(); // ip -> zaman damgaları (kaba kuvvet denemelerine karşı)
  app.post('/api/login', async (req, res) => {
    const ip = req.ip;
    const now = Date.now();
    const recent = (loginAttempts.get(ip) || []).filter((t) => now - t < 15 * 60_000);
    if (recent.length >= 10) return res.status(429).json({ error: 'Çok fazla hatalı giriş denemesi. Lütfen 15 dakika sonra tekrar deneyin.', code: 'TOO_MANY_LOGINS' });
    const { username, password } = req.body || {};
    const user = await users.verify(username, password);
    if (!user) {
      recent.push(now);
      loginAttempts.set(ip, recent);
      return res.status(401).json({ error: 'Kullanıcı adı veya şifre hatalı.', code: 'INVALID_CREDENTIALS' });
    }
    loginAttempts.delete(ip);
    req.session.regenerate((err) => {
      if (err) return res.status(500).json({ error: 'Oturum açılamadı.', code: 'SESSION_FAILED' });
      req.session.user = user;
      res.json({ user, areas: users.access(user).areas });
    });
  });

  app.post('/api/logout', (req, res) => {
    req.session.destroy(() => {
      res.clearCookie('panel.sid');
      res.json({ ok: true });
    });
  });

  // Bundan sonraki tüm /api uçları oturum ister.
  app.use('/api', (req, res, next) => {
    const access = req.session?.user && users.access(req.session.user);
    if (!access) return res.status(401).json({ error: 'Lütfen önce giriş yapın.', code: 'LOGIN_REQUIRED' });
    req.areas = access.areas;
    next();
  });

  app.get('/api/me', (req, res) => res.json({ user: req.session.user, areas: req.areas }));

  // Kısıtlı kullanıcı (users.json: areas) yalnızca kendi bölümlerinin uçlarını kullanabilir; yeni eklenen uçlar da ona kapalıdır.
  app.use('/api', (req, res, next) => {
    if (req.areas && !req.areas.includes(req.path.split('/')[1])) return res.status(403).json({ error: 'Bu bölüm hesabınıza açık değil.', code: 'AREA_FORBIDDEN' });
    next();
  });

  app.locals.isler = []; // () => süren iş; güncelleme bunlar bitmeden başlamaz (src/guncelleme.js)
  app.locals.yayin = new Map(); // stüdyolar videolarını Otomatik Yayın'a buradan bildirir (src/social)
  // Stil Stüdyosu uçları (/api/styles/*): yükleme, analiz, link bilgisi, profil kütüphanesi
  styles.registerStyleRoutes(app, { visionChat: deps.visionChat, fetch: deps.linkFetch });
  // Videodan Üret (/api/references/*): izleyiciyi tutan nedenlerin analizi + aynı tarzda yeni video şablonu
  refs.registerReferenceRoutes(app, { interpret: deps.interpretReference, transcribe: deps.transcribe });
  pixel.registerPixelRoutes(app, { publishChat: deps.publishChat, chat: deps.pixelChat, render: deps.pixelRender });
  ink.registerInkRoutes(app, { publishChat: deps.publishChat, chat: deps.inkChat, render: deps.inkRender });
  // Marka Stüdyosu (/api/brand/*): bir siteyi gezip tanıtım videosunu üretir
  require('./src/brandVideo').registerBrandRoutes(app, { publishChat: deps.publishChat, chat: deps.brandChat, collect: deps.brandCollect, render: deps.brandRender });
  // Tarih Tanığı (/api/witness/*): ekran kartında üretilen resim ve hareketle konuşmasız tarih sahneleri
  require('./src/witnessVideo').registerWitnessRoutes(app, { publishChat: deps.publishChat, ...deps.witness });
  // Gerçekçi Video (/api/real/*): gerçek çekimler ve 3B sahnelerle her konuda video
  require('./src/realVideo').registerRealRoutes(app, { publishChat: deps.publishChat, ...deps.real, isAdmin: require('./src/settingsRoutes').isAdmin, envFile: deps.envFile });
  // Ayarlar > Yapay zekâ modeli (.env'e yazar, hemen geçerli olur)
  registerSettingsRoutes(app, { fetchImpl: deps.settingsFetch, envFile: deps.envFile });
  // Mankenler (/api/characters/*): karakter kütüphanesi (yükleme, kayıt, liste, silme)
  require('./src/series').registerSeriesRoutes(app); // kaydedilmiş video ayarları (konu hariç)
  chars.registerCharacterRoutes(app, { processImage: deps.processCharacterImage, isAdmin: require('./src/settingsRoutes').isAdmin });
  // Ayarlar > Blender Durumu: algılama, donanım testi, 3D render kuyruğu (server/blender)
  require('./server/blender/routes').registerBlenderRoutes(app, { isAdmin: require('./src/settingsRoutes').isAdmin });

  // Kullanıcı başına dakikalık sınır. Yalnızca kabul edilen istekler sayılır (hatalı/meşgul yanıtlar hakkı tüketmez).
  function makeLimiter(limit, what) {
    const hits = new Map(); // kullanıcı -> zaman damgaları
    return (req, res, next) => {
      const now = Date.now();
      const list = (hits.get(req.session.user) || []).filter((t) => now - t < RATE_WINDOW_MS);
      if (list.length >= limit) {
        const wait = Math.ceil((RATE_WINDOW_MS - (now - list[0])) / 1000);
        res.set('Retry-After', String(wait));
        return res.status(429).json({ error: `Dakikada en fazla ${limit} ${what} gönderebilirsiniz. Lütfen ${wait} saniye bekleyin.` });
      }
      hits.set(req.session.user, list);
      res.on('finish', () => {
        if (res.statusCode < 400) list.push(Date.now());
      });
      next();
    };
  }
  const rateLimit = makeLimiter(deps.rateLimitPerMin || RATE_LIMIT, 'istek'); // testler daha yüksek sınır verebilir
  // Konu detaylandırma ayrı sayılır; video hakkını tüketmez.
  const expandLimit = makeLimiter(EXPAND_LIMIT, 'detaylandırma isteği');
  // Sahne önerisi ve ses örneği: video hakkından ayrı, dakikada 10
  const suggestLimit = makeLimiter(10, 'sahne önerisi');
  const sampleLimit = makeLimiter(10, 'ses örneği');
  const rateLimitLoc = makeLimiter(20, 'mekân yeniden çizimi'); // çizim + notlu istekte LLM çağrısı

  // --- Projeler diskte: out/<kullanıcı>/<proje>/project.json ----------------
  const ID_RE = /^[a-f0-9]{12}$/;
  function userDir(user) {
    return path.join(OUT_DIR, user.replace(/[^\w.-]/g, '_'));
  }
  function projectDir(user, id) {
    return path.join(userDir(user), id);
  }
  function loadProject(user, id) {
    if (!ID_RE.test(String(id))) return null;
    try {
      return JSON.parse(fs.readFileSync(path.join(projectDir(user, id), 'project.json'), 'utf8'));
    } catch {
      return null;
    }
  }
  function saveProject(user, id, p) {
    const dir = projectDir(user, id);
    fs.mkdirSync(dir, { recursive: true });
    const tmpFile = path.join(dir, 'project.json.tmp');
    fs.writeFileSync(tmpFile, JSON.stringify(p, null, 2));
    fs.renameSync(tmpFile, path.join(dir, 'project.json'));
  }
  function listProjects(user) {
    let ids = [];
    try {
      ids = fs.readdirSync(userDir(user)).filter((d) => ID_RE.test(d));
    } catch {}
    return ids
      .map((id) => ({ id, p: loadProject(user, id) }))
      .filter((x) => x.p && x.p.versions.length > 0)
      .sort((a, b) => a.p.createdAt.localeCompare(b.p.createdAt));
  }

  // Arayüze giden ses özeti (dosya yolları ve anahtarlar gönderilmez)
  function audioView(v) {
    const a = v.audio;
    if (!a) return null;
    // sfx: one tag (or null) per scene. Older versions stored per-scene "tracks".
    const sfx = Array.isArray(a.tracks)
      ? a.tracks.map((t) => (t.sfx ? t.sfx.tag : null))
      : v.script.scenes.map((_, i) => ((a.sfx || []).find((x) => x.scene === i) || {}).tag || null);
    return {
      narration: !!a.provider,
      provider: a.provider || null,
      voice: a.voice || null,
      sfx,
      credit: a.credit || null,
    };
  }

  function versionView(projectId, p, v) {
    return {
      projectId,
      version: v.n,
      title: v.script.title,
      script: v.script,
      topic: p.topic,
      audience: p.audience,
      duration: p.duration,
      request: v.request || null,
      design: v.design,
      styleProfile: v.styleProfile || p.styleProfile || null,
      characters: (p.characters || []).map((c) => ({ id: c.id, name: c.name })),
      scope: v.scope || null,
      narration: v.narration,
      audio: audioView(v),
      warnings: v.warnings || [],
      quality: v.quality || null,
      publish: v.publish || null,
      pruned: v.pruned ? { at: v.pruned.at, bytes: v.pruned.bytes } : null,
      locationInfo: v.locationInfo || null,
      changes: v.changes || null,
      timing: v.timing || null,
      restoredFrom: v.restoredFrom || null,
      createdAt: v.createdAt,
      fileName: `video_v${v.n}.mp4`,
      videoUrl: `/api/videos/${projectId}/v/${v.n}`,
      downloadUrl: `/api/videos/${projectId}/v/${v.n}?download=1`,
      attempts: v.attempts,
    };
  }
  function projectView(id, p) {
    const last = p.versions[p.versions.length - 1];
    return {
      projectId: id, topic: p.topic, brief: p.brief || null, audience: p.audience, duration: p.duration,
      createdAt: p.createdAt, updatedAt: (last && last.createdAt) || p.createdAt,
      versions: p.versions.map((v) => versionView(id, p, v)),
    };
  }

  // Konu ayrıntısı: boşsa null, çok uzunsa false
  function cleanBrief(v) {
    if (typeof v !== 'string' || !v.trim()) return null;
    const t = v.trim().replace(/\r\n?/g, '\n');
    return t.length > MAX_BRIEF ? false : t;
  }

  function sendError(res, e) {
    console.error(`[hata] ${new Date().toISOString()}`, e.stack || e.message);
    res.status(e.status || 500).json({ error: e.userMessage || 'Video oluşturulurken beklenmeyen bir hata oluştu. Lütfen tekrar deneyin.' });
  }

  // --- İşler: video üretimi arka planda yürür, panel durumunu sorar ----------
  // status: script (metin hazırlanıyor) | narration (seslendiriliyor) | sfx (efektler ekleniyor) | queued (sırada)
  //         | render (video render ediliyor) | done | error | cancelled (iptal)
  const jobs = new Map();
  const busyProjects = new Set();
  app.locals.isler.push(() => busyProjects.size);
  function newJob(user, projectId) {
    const id = crypto.randomBytes(8).toString('hex');
    // stages: the steps this job will run, in order (the panel shows exactly these)
    const job = { id, user, projectId, status: 'script', stages: ['script', 'narration', 'sfx', 'render'], progress: 0, result: null, error: null, createdAt: Date.now() };
    jobs.set(id, job);
    for (const [k, j] of jobs) if (Date.now() - j.createdAt > 6 * 60 * 60_000) jobs.delete(k); // eski işleri temizle
    return job;
  }
  function jobView(j) {
    const out = { jobId: j.id, projectId: j.projectId, status: j.status, stages: j.stages, progress: Math.round(j.progress * 100), result: j.result, error: j.error };
    if (j.locationIds) {
      // current state from the video's folder (approve / redraw happen while the job waits)
      const byId = Object.fromEntries(locStore.list(j.user, j.projectId, j.locationIds).map((e) => [e.id, e]));
      out.locations = j.locationIds.map((id) => byId[id]).filter(Boolean);
      out.awaitingLocations = !!j.awaitingLocations;
      if (j.adaptation) out.adaptation = j.adaptation;
    }
    return out;
  }

  // İptal: panel "İptal"e basınca iş aşama aralarında durur; o işin yazdığı yarım dosyalar silinir.
  // (Başlamış bir render sonuna kadar sürer ama sonucu kaydedilmez; sıradaki render hiç başlamaz.)
  const CANCELLED = 'iptal edildi';
  function checkCancel(job) {
    if (job.cancelRequested) throw Object.assign(new Error(CANCELLED), { cancelled: true });
  }
  function cleanupCancelled(job, project, n) {
    const dir = projectDir(job.user, job.projectId);
    for (const f of [`video_v${n}.json`, `video_v${n}.mp4`, `video_v${n}.srt`]) fs.rmSync(path.join(dir, f), { force: true });
    // scenes-timing.json must describe the latest kept version again
    const prev = project.versions[project.versions.length - 1];
    if (prev && prev.timing) fs.writeFileSync(path.join(dir, 'scenes-timing.json'), JSON.stringify({ version: prev.n, ...prev.timing }, null, 2));
    else fs.rmSync(path.join(dir, 'scenes-timing.json'), { force: true });
    if (!project.versions.length) fs.rmSync(dir, { recursive: true, force: true });
  }

  async function runJob(job, makeScript, project) {
    busyProjects.add(job.projectId);
    const n = project.versions.length + 1;
    try {
      const made = await makeScript();
      const { design: newDesign, scope, attempts, locationFix, sentenceCheck } = made;
      let rawScript = made.script;
      checkCancel(job);
      // Şablon uyarlaması görünüm paketini seçtiyse tasarıma işlenir (kullanıcı başka paket seçtiyse o kalır)
      const design0 = newDesign || project.design;
      const design = rawScript.adaptation && rawScript.adaptation.theme && !(design0 && design0.pack) ? { ...design0, pack: rawScript.adaptation.theme } : design0;
      // Yazım/anlam denetimi (İş 16): seslendirmeden önce en fazla 1 yapay zekâ çağrısı; hata üretimi durdurmaz.
      let reviewWarnings = [];
      const propWarnings = [];
      // Senaristin metni kendi editöründen geçti: bu denetim onun üslubunu düzleştiriyordu, uygulanmaz
      if (!scope && !made.story) { // yalnızca yeni senaryo; düzeltme/storyboard/ses işlerinde metin zaten kullanıcıdan ya da önceki denetimden geçmiştir
        try {
          const rv = await reviewNarration(rawScript, { chat, language: design.language, topic: project.topic, brief: project.brief });
          rawScript = rv.script; reviewWarnings = rv.warnings;
        } catch (e) { console.error('[denetim]', e.message); }
        checkCancel(job);
      }
      // Kullanıcının istediği mekân öğeleri: yapay zekâ bir öğeyi hiçbir mekâna koymadıysa kod en boş mekâna ekler
      if (project.locationProps && project.locationProps.length && Array.isArray(rawScript.scenes)) {
        const w = LOC.ensureWantedProps(rawScript.scenes, project.locationProps);
        rawScript = { ...rawScript, scenes: w.scenes };
        if (w.missing.length) propWarnings.push(`İstenen öğeler mekânlara sığmadı (mekân başına en fazla ${LOC.MAX_PROPS}): ${w.missing.join(', ')}`);
      }
      // Mekânlar: bu video için her mekânın 2 adayı sıfırdan çizilir (videonun klasörüne). Kullanıcı her mekân için
      // bir adayı onaylayana (ya da yeniden çizdirene) kadar iş bekler: tüm mekânlar onaylanmadan render başlamaz.
      let locations = null;
      // 3B (Blender) videolarda mekânlar 2B çizim değil, sahne tarifinden kurulur: mekân onayı adımı yoktur.
      const is3d = design.engine === 'blender';
      if (is3d && !job.stages.includes('render3d')) job.stages = job.stages.flatMap((s) => (s === 'render' ? ['plan3d', 'render3d', 'render'] : [s]));
      const places = !is3d && scriptLib.locationIdsOf ? scriptLib.locationIdsOf(rawScript) : [];
      if (places.length) {
        if (!job.stages.includes('locations')) job.stages = [job.stages[0], 'locations', ...job.stages.slice(1)];
        job.status = 'locations';
        locStore.prepare(job.user, job.projectId, rawScript, { design, audience: project.audience, plan: rawScript.plan, topic: project.topic });
        job.locationIds = places;
        // Şablon uyarlaması (görünüm paketi, sunucu, dosyalar) mekân onayında gösterilir
        if (rawScript.adaptation) job.adaptation = rawScript.adaptation;
        // Otomatik onay (sihirbazda seçildiyse): her mekânın ilk adayı onaylanır, iş beklemeden sürer
        if (project.autoLocations) {
          for (const l of locStore.list(job.user, job.projectId, places)) if (l.status !== 'approved') locStore.approve(job.user, job.projectId, l.id, l.candidates[0].k);
        }
        if (!locStore.allApproved(job.user, job.projectId, places)) {
          job.awaitingLocations = true;
          const approved = await new Promise((resolve) => {
            const t = setTimeout(() => resolve(false), REVIEW_TIMEOUT_MS);
            if (t.unref) t.unref();
            job.reviewResolve = () => { clearTimeout(t); resolve(true); };
          });
          job.awaitingLocations = false;
          job.reviewResolve = null;
          checkCancel(job);
          if (!approved || !locStore.allApproved(job.user, job.projectId, places)) {
            throw Object.assign(new Error('mekân onayı zaman aşımı'), { userMessage: 'Mekânlar onaylanmadığı için video oluşturulmadı. Tüm mekânları onaylayıp yeniden deneyin.' });
          }
        }
        checkCancel(job);
        locations = locStore.approvedMap(job.user, job.projectId, places);
      }
      // Ses: sahne süreleri gerçek konuşma süresine göre ayarlanır. Ses hatası videoyu durdurmaz (sessiz + uyarı).
      // İlerleme: metin (script) -> seslendiriliyor (narration) -> efektler (sfx) -> render
      job.status = 'narration';
      // Süre denetimi (src/narrationFit.js): ≤%10 devam, %10-15 hız +%15'e kadar, sonra metin en fazla 2 kez
      // kısaltılır; yine sığmazsa iş durur. Seçilen süre hiçbir durumda değişmez.
      const fit = await fitNarration({
        script: rawScript, design, audience: project.audience, duration: project.duration, buildAudio,
        targetWords: (d) => scriptLib.targetWords(d, design.language, scriptLib.ttsPace(design.ttsProvider)),
        // Gerçek sağlayıcının hız sınırı (sahte ses verilen testlerde varsayılan sınır)
        maxRateBoost: deps.buildAudio ? undefined : require('./server/audio').maxRateBoost(design.ttsProvider || undefined) || undefined,
        shorten: (s, o) => { checkCancel(job); return scriptLib.shortenNarration(s, { ...o, language: design.language, audience: project.audience, topic: project.topic }, { chat: rewriteChat }); },
        // Diyalog: seçilen mankenlerin sesi tarifinden seçilir (kadın/erkek/çocuk)
        audioOpts: { onStage: (s) => { if (!job.cancelRequested) job.status = s; }, describe: Object.fromEntries((project.characters || []).map((c) => [c.id, `${c.name || ''} ${c.description || ''}`.trim()])) },
      });
      const built = fit.built;
      if (fit.steps.length > 1) console.log(`[ses] süre denetimi: ${JSON.stringify(fit.steps)}`);
      const { scenes, warnings } = built;
      let { audio } = built;
      // Cümle yapısı denetimi (sezgisel): düzeltme turlarından sonra hâlâ şüpheli cümle varsa kullanıcı uyarılır
      if (sentenceCheck && sentenceCheck.warning) warnings.push(`Metin: ${sentenceCheck.warning}`);
      for (const w of reviewWarnings) warnings.push(`Metin: ${w}`);
      for (const w of propWarnings) warnings.push(`Mekân: ${w}`);
      // Kısaltmadan sonra yeni şüpheli metin çıktıysa (çağrısız ön denetim) kullanıcı uyarılır
      if (fit.notes.length) fit.script.scenes.forEach((sc, i) => {
        const p = preCheck(sc.text, design.language);
        if (p.length) warnings.push(`Metin: ${i + 1}. sahne metni şüpheli (${p.join('; ')}).`);
      });
      const timing = built.timing || silentTimeline(scenes); // no audio step result: script lengths
      checkCancel(job);
      // Güvence: video seçilen süreden uzun olamaz (zaman çizelgesi en fazla %10 sıkıştırır, uzatmaz)
      if (timing.total > project.duration + 0.05) {
        throw Object.assign(new Error(`zaman çizelgesi ${timing.total} sn > ${project.duration} sn`), { userMessage: `Metin kısaltılmalı, seçilen süre (${project.duration} sn) aşıldı.` });
      }
      let script = { ...fit.script, scenes };
      // Seçilen mankenler (Mankenler kütüphanesi): character_ids + her sahnenin karakter/poz listesi. Ara adımlarda
      // (süre denetimi, kısaltma) kaybolan sahne alanı LLM'in ilk yanıtından, o da yoksa önceki sürümden gelir.
      if (project.characters && project.characters.length) {
        const lastScript = project.versions.length ? project.versions[project.versions.length - 1].script : null;
        script = chars.applyToScript(script, project.characters, [rawScript, made.script, lastScript]);
      }
      const mankens = chars.renderProps(projectDir(job.user, job.projectId), script);
      // Otomatik efektler (src/effects.js): kurallar + hızlı model; metin ve düzey aynıysa önceki sürümünkü kullanılır.
      // Efekt sesleri varsa sahne başına eski tek efekt sesi kullanılmaz (üst üste binmesin). Hata videoyu durdurmaz.
      let effects = null;
      if (!is3d && design.effects && design.effects !== 'off') {
        try {
          const prevV = project.versions[project.versions.length - 1];
          effects = await effectsLib.directEffects(script, { level: design.effects, audience: project.audience, language: design.language, chat, requestJson: scriptLib.requestJson, previous: prevV && prevV.effects });
          checkCancel(job);
          if (design.sfx !== false && effects.cues.some((c) => c.sfx)) {
            const fx = await effectsLib.buildEffectSounds(effects.cues, timing, { fps: timing.fps || 30, generateSfx: deps.generateSfx || require('./server/audio/sfx').generateSfx });
            audio = { ...audio, sfx: [], fx: fx.sounds };
            if (fx.failed) warnings.push(audioLib.SFX_FAILED_WARNING);
          }
        } catch (e) {
          if (e.cancelled) throw e;
          console.error('[efekt]', e.message);
          warnings.push('Efektler eklenemedi; video efektsiz hazırlandı.');
          effects = null;
        }
      }
      // Parlaklık: profilin lum_mean hedefi varsa birkaç kare ölçülür, ton katmanı oranı bulunur (mekân SVG'si değişmez)
      let finalDesign = design;
      if (!is3d && calibrateExposure && typeof design.targetLum === 'number') {
        job.status = 'render';
        try {
          finalDesign = (await calibrateExposure({ ...script, design, audience: project.audience, timing, locations, mankens })).design;
        } catch (e) {
          console.error('[render] parlaklık kalibrasyonu yapılamadı:', e.message);
        }
        checkCancel(job);
      }
      const narration = scriptLib.buildNarration(script);
      const dir = projectDir(job.user, job.projectId);
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(path.join(dir, `video_v${n}.json`), JSON.stringify({ script, design: finalDesign, narration, audio, timing, warnings, locations, effects, styleProfile: project.styleProfile || null }, null, 2));
      // Scene boundaries and word timings of this version (the video is drawn from this file's data)
      fs.writeFileSync(path.join(dir, 'scenes-timing.json'), JSON.stringify({ version: n, ...timing }, null, 2));
      // Subtitles for publishing (matches the MP4's timing)
      fs.writeFileSync(path.join(dir, `video_v${n}.srt`), toSrt(timing));
      job.status = 'queued';
      let film3d = null;
      if (is3d) {
        // 3B: yapay zekâ her sahne için çekim tarifi yazar, her sahne Blender'da GPU ile render edilir,
        // sonra mevcut seslendirme ve kelime zamanlamasıyla birleştirilir.
        const director = deps.director || require('./server/blender/director');
        job.status = 'plan3d';
        // Seçilen mankenler 3B'de yalnızca kameraya dönük düz düzlem olarak yerleşir (ağız/el animasyonu yok)
        const extraAssets = chars.blenderAssets(dir, script);
        const hasMankens = Object.keys(extraAssets).length > 0;
        const plan = await director.planShots({ topic: project.topic, script, timing, language: design.language, extraAssets }, { chat, requestJson: scriptLib.requestJson });
        checkCancel(job);
        fs.writeFileSync(path.join(dir, `video_v${n}.shots.json`), JSON.stringify(plan.shots, null, 2));
        try {
          film3d = await director.renderFilm({
            shots: plan.shots, timing, audio, design: finalDesign, title: script.title, output: path.join(dir, `video_v${n}.mp4`), extraAssets,
            isCancelled: () => job.cancelRequested,
            onStatus: (stage, p) => { if (!job.cancelRequested) { job.status = stage; job.progress = p; } },
          });
        } catch (e) {
          if (e.cancelled || job.cancelRequested) { checkCancel(job); throw e; }
          e.userMessage = e.userMessage || 'Senaryo hazırlandı ama 3B video oluşturulamadı. Ayarlar > Blender bölümünden durumu kontrol edip tekrar deneyin.';
          throw e;
        }
        for (const j of film3d.jobs) for (const w of j.warnings) warnings.push(`3B render: ${w}`);
        if (hasMankens) warnings.push('3B render: seçilen karakterler düz görsel (düzlem) olarak yerleştirildi; 3B modda ağız ve el hareketi yok.');
      }
      if (!is3d) try {
        await renderVideo({ ...script, design: finalDesign, audience: project.audience, audio: audioLib.audioProps(audio), timing, locations, mankens, effects: effects && effects.cues.length ? { cues: effects.cues } : null }, path.join(dir, `video_v${n}.mp4`), {
          onStart: () => { checkCancel(job); job.status = 'render'; },
          onProgress: (p) => { if (!job.cancelRequested) { job.status = 'render'; job.progress = p; } },
        });
      } catch (e) {
        if (e.cancelled) throw e;
        e.userMessage = 'Senaryo hazırlandı ama video oluşturulamadı. Lütfen tekrar deneyin; sorun sürerse README\'deki "Sık hatalar" bölümüne bakın.';
        throw e;
      }
      checkCancel(job);
      // Revision: which scenes changed (unchanged ones reused their cached narration) and whether the cast changed
      const prev = project.versions[project.versions.length - 1];
      const changes = prev ? scriptLib.changedScenes(prev.script, script) : undefined;
      if (changes && changes.charactersChanged) warnings.push('Karakterler değişti: yeni karakterleri videoda kontrol edin.');
      // Mekân bilgisi (kullanıcıya gösterilir): kullanılan farklı mekân sayısı; kodla tamamlandıysa kaç tanesi
      const locationInfo = places.length ? { count: places.length, min: LOC.minLocationsFor(project.duration, script.scenes.length), added: locationFix ? locationFix.added : 0 } : undefined;
      const render3d = film3d ? { preset: film3d.preset, width: film3d.size.width, height: film3d.size.height, devices: [...new Set(film3d.jobs.map((j) => (typeof j.device === 'string' ? j.device : j.device ? `${j.device.backend} ${(j.device.devices || []).join(', ')}` : null)).filter(Boolean))], renderSeconds: Math.round(film3d.jobs.reduce((a, j) => a + (j.seconds || 0), 0)) } : undefined;
      // Otomatik kalite raporu: dosya, süre, ses, sahne kareleri, altyazı hızı (videoyu durdurmaz, değiştirmez)
      const quality = (deps.qualityReport || require('./src/quality').qualityReport)(path.join(dir, `video_v${n}.mp4`), {
        duration: project.duration, narration: finalDesign.narration !== false, language: finalDesign.language, scenes: script.scenes, timing, warnings,
      });
      const v = { n, script, design: finalDesign, narration, audio, timing, warnings, quality, effects: effects || undefined, locations: locations || undefined, locationInfo, render3d, scope, attempts, changes, request: job.request || undefined, styleProfile: project.styleProfile || undefined, createdAt: new Date().toISOString() };
      project.versions.push(v);
      saveProject(job.user, job.projectId, project);
      job.progress = 1;
      job.result = versionView(job.projectId, project, v);
      job.status = 'done';
    } catch (e) {
      if (e.cancelled) {
        try { cleanupCancelled(job, project, n); } catch (err) { console.error('[iptal temizliği]', err.message); }
        job.status = 'cancelled';
        return;
      }
      console.error(`[hata] ${new Date().toISOString()}`, e.stack || e.message);
      job.status = 'error';
      job.error = e.userMessage || 'Video oluşturulurken beklenmeyen bir hata oluştu. Lütfen tekrar deneyin.';
    } finally {
      busyProjects.delete(job.projectId);
    }
  }

  // 1-4. Yeni video
  // Yeni video: sihirbaz isteği (POST /api/videos) ve toplu üretim aynı yolu kullanır. Döner: { status, json }
  const reply = (status, json) => ({ status, json });
  function startVideo(user, body) {
    const topic = String(body?.topic || '').trim();
    const duration = Number(body?.duration);
    const audience = scriptLib.normalizeAudience(body?.audience); // seçilmezse "Herkes"
    if (!topic) return reply(400, { error: 'Lütfen bir konu yazın.', code: 'TOPIC_REQUIRED' });
    if (topic.length > 300) return reply(400, { error: 'Konu en fazla 300 karakter olabilir.', code: 'TOPIC_TOO_LONG' });
    if (!scriptLib.DURATIONS.includes(duration)) return reply(400, { error: 'Süre 15, 30, 45 veya 60 saniye olmalı.', code: 'INVALID_DURATION' });
    // Stil profili (zorunlu): yerleşik "Sade/Sinematik" yalnızca stili seçer; ölçülmüş referans profiller (V1-V3) ve
    // kullanıcı profillerinde doku ve parlaklık tasarıma, tarz özeti ve palet senaryo talimatına gider. Referans
    // profilin motion_mean değeri kamera hız katsayısı, hard_cut_spikes değeri sahne sayısı hedefi olur.
    // Görüntü veya kare gönderilmez.
    if (!body?.styleProfileId) return reply(400, { error: 'Lütfen Stil adımında bir stil profili seçin. Profil seçilmeden video oluşturulamaz.', code: 'STYLE_PROFILE_REQUIRED' });
    const profile = styles.loadProfile(user, String(body.styleProfileId));
    if (!profile) return reply(400, { error: 'Seçilen stil profili bulunamadı. Stil adımında başka bir seçenek seçin.', code: 'STYLE_PROFILE_NOT_FOUND' });
    const custom = !profile.builtin || profile.reference === true;
    const sceneCount = profile.measured ? sceneCountForProfile(duration, profile.measured, { minScene: scriptLib.MIN_SCENE, maxScene: scriptLib.MAX_SCENE }) : undefined;
    const fromProfile = profile ? styles.designFromProfile(profile) : {};
    // Referans videodan çıkarılan şablon: yalnız sahibi kullanabilir
    let reference = null;
    if (refs.ID_RE.test(String(body?.template))) {
      reference = refs.loadReference(user, body.template);
      if (!reference) return reply(400, { error: 'Seçilen video analizi bulunamadı. "Videodan Üret" ekranından yeniden seçin.', code: 'REFERENCE_NOT_FOUND' });
    }
    // Tasarım seçenekleri panelden gelir; "Çocuk" kitlesinde sinematik stil, açıklama satırı ve arayüz detayları kapanır.
    const design = scriptLib.normalizeDesign(
      { ...(custom ? fromProfile : {}), style: profile ? fromProfile.style : body?.style, quality: body?.quality, language: body?.language, format: body?.format, secondLine: body?.secondLine === true, uiDetails: body?.uiDetails === true,
        narration: body?.narration !== false, sfx: body?.sfx !== false, dialogue: body?.dialogue === true, template: templatesLib.normalizeTemplateId(body?.template), effects: body?.effects, voiceProfile: body?.voiceProfile, voice: body?.voice, ttsProvider: body?.ttsProvider, speechRate: body?.speechRate,
        engine: body?.engine },
      audience,
    );
    if (design.engine === 'blender' && !deps.director) {
      const bc = require('./server/blender/config').loadConfig();
      if (!bc.detected) return reply(400, { error: '3B video için Blender bulunamadı. Ayarlar > Blender bölümünden kurulumu algılatın ya da 2B motoru seçin.', code: 'BLENDER_NOT_FOUND' });
      if (bc.gpuVerified === false) return reply(400, { error: '3B video için ekran kartı doğrulanamadı. Ayarlar > Blender bölümünden "Test render" çalıştırın.', code: 'BLENDER_GPU_UNVERIFIED' });
    }
    const projectId = crypto.randomBytes(6).toString('hex');
    const brief = cleanBrief(body?.brief);
    if (brief === false) return reply(400, { error: `Konu ayrıntısı en fazla ${MAX_BRIEF} karakter olabilir.` });
    // Mankenler: en fazla 2 karakter; seçilmezse eski davranış aynen sürer. Seçilenlerin render kopyaları videonun
    // klasörüne alınır (kütüphaneden silinmeleri bu videoyu etkilemez).
    let cast = [];
    if (body?.characterIds != null && !(Array.isArray(body.characterIds) && !body.characterIds.length)) {
      try {
        cast = chars.snapshotForProject(body.characterIds, projectDir(user, projectId));
      } catch (e) {
        fs.rmSync(projectDir(user, projectId), { recursive: true, force: true });
        return reply(e.status || 400, { error: e.message, code: e.code });
      }
    }
    // Mekân öğeleri (isteğe bağlı): kullanıcının yazdığı, mekânlarda bulunması istenen nesneler; yalnızca çizilebilenler
    let wantedProps = [];
    if (body?.locationProps != null) {
      const r = Array.isArray(body.locationProps) ? LOC.cleanPropList(body.locationProps, LOC.MAX_WANTED_PROPS) : null;
      if (!r) return reply(400, { error: 'Mekân öğeleri bir liste olmalı.', code: 'PROPS_INVALID' });
      if (r.unknown.length) return reply(422, { error: `Şu öğeler çizilemiyor: ${r.unknown.join(', ')}. Listedeki öğelerden seçin.`, code: 'PROPS_UNKNOWN' });
      if (r.tooMany) return reply(400, { error: `En fazla ${LOC.MAX_WANTED_PROPS} mekân öğesi seçilebilir.`, code: 'PROPS_TOO_MANY' });
      wantedProps = r.ids;
    }
    const project = { topic, brief: brief || undefined, audience, duration, design, styleProfile: { id: profile.id, name: profile.name, ...(sceneCount ? { sceneCount } : {}) }, ...(cast.length ? { characters: cast } : {}), ...(wantedProps.length ? { locationProps: wantedProps } : {}), ...(reference ? { reference: { id: reference.id, name: reference.name } } : {}), ...(body?.autoApproveLocations === true ? { autoLocations: true } : {}), createdAt: new Date().toISOString(), versions: [] };
    const job = newJob(user, projectId);
    const summary = custom ? styles.promptSummary(profile) : null;
    runJob(job, async () => {
      const write = (extra = '') => scriptLib.createScript({ topic, brief: [brief, extra].filter(Boolean).join('\n') || brief, audience, duration, style: design.style, format: design.format, styleProfile: summary, language: design.language, ttsProvider: design.ttsProvider, dialogue: design.dialogue, template: design.template, sceneCount, characters: cast.length ? chars.promptCast(cast) : null, wantedProps: wantedProps.length ? wantedProps : null }, { chat, writerChat: writerChatFor(), log: console });
      let r = await write();
      // Kopya denetimi: referansın konuşmasıyla 6+ kelime birebir örtüşen metin kabul edilmez; bir kez yeniden yazılır
      if (reference) {
        const copied = () => copiedRuns(r.script.scenes.map((s) => s.text), reference.fingerprint);
        let runs = copied();
        if (runs.length) {
          console.warn(`[videodan üret] ${runs.length} bölüm referansla örtüştü, senaryo yeniden yazılıyor`);
          r = await write(`ÖNEMLİ: şu ifadeleri ve anlattıkları olayları kullanma, bambaşka örnekler seç: ${runs.slice(0, 6).map((x) => `"${x.text}"`).join('; ')}`);
          runs = copied();
          if (runs.length) throw Object.assign(new Error('senaryo referansla örtüşüyor'), { userMessage: 'Yeni senaryo referans videodaki cümleleri tekrarladı, bu yüzden video üretilmedi. Referanstan farklı bir konu seçip tekrar deneyin.' });
        }
      }
      if (summary) r.script.plan = { ...r.script.plan, palette: summary.palette.slice(0, 5) }; // tasarım planı profilin paletinden
      return r;
    }, project);
    return reply(202, { ...jobView(job), audience, duration, design });
  }
  app.post('/api/videos', rateLimit, (req, res) => {
    const r = startVideo(req.session.user, req.body);
    res.status(r.status).json(r.json);
  });

  // 5. Değişiklik isteği: son sürümün üzerine uygulanır, yeni dosya olarak kaydedilir.
  app.post('/api/videos/:id/revisions', rateLimit, (req, res) => {
    const project = loadProject(req.session.user, req.params.id);
    if (!project || !project.versions.length) return res.status(404).json({ error: 'Bu video bulunamadı. Lütfen yeni bir video oluşturun.', code: 'VIDEO_NOT_FOUND' });
    if (busyProjects.has(req.params.id)) return res.status(409).json({ error: 'Bu video için zaten bir değişiklik hazırlanıyor. Lütfen bitmesini bekleyin.', code: 'VIDEO_BUSY' });
    const request = String(req.body?.request || '').trim();
    if (!request) return res.status(400).json({ error: 'Lütfen ne değişsin yazın.', code: 'REQUEST_REQUIRED' });
    if (request.length > 500) return res.status(400).json({ error: 'Değişiklik isteği en fazla 500 karakter olabilir.', code: 'REQUEST_TOO_LONG' });
    const used = project.versions.filter((v) => v.request).length;
    if (used >= revisionLimit()) return res.status(403).json({ error: `Bu video için en fazla ${revisionLimit()} değişiklik isteyebilirsiniz. Daha fazla değişiklik için yeni bir video oluşturun.` });
    const last = project.versions[project.versions.length - 1];
    const current = last.script;
    const design = scriptLib.normalizeDesign(last.design || project.design, project.audience);
    const job = newJob(req.session.user, req.params.id);
    job.request = request;
    // Ses komutları ("sesi kapat", "efektleri kaldır", "anlatıcıyı değiştir") yalnızca ses ayarlarını değiştirir.
    // İstek sadece bunlardan oluşuyorsa yapay zekâya gidilmez: senaryo ve görüntü birebir aynı kalır.
    const audioReq = audioLib.parseAudioRequest(request, design, project.audience);
    const withAudio = (d) => (audioReq ? scriptLib.normalizeDesign({ ...d, ...audioReq.changes }, project.audience) : d);
    if (audioReq && audioReq.only) {
      runJob(job, async () => ({ script: current, design: withAudio(design), scope: 'ses', attempts: 0 }), project);
    } else {
      runJob(job, async () => {
        const r = await scriptLib.reviseScript({ topic: project.topic, brief: project.brief, audience: project.audience, duration: project.duration, current, design, request, characters: project.characters && project.characters.length ? chars.promptCast(project.characters) : null }, { chat });
        return { ...r, design: withAudio(r.design || design) };
      }, project);
    }
    res.status(202).json(jobView(job));
  });

  // Storyboard: kullanıcının düzenlediği sahneler (metin, açıklama, hareket, poz, sıra) yeni sürüm olarak üretilir.
  // Yapay zekâya gidilmez; değişmeyen sahnelerin sesi önbellekten gelir. Değişiklik hakkından düşer.
  app.post('/api/videos/:id/storyboard', rateLimit, (req, res) => {
    const project = loadProject(req.session.user, req.params.id);
    if (!project || !project.versions.length) return res.status(404).json({ error: 'Bu video bulunamadı.', code: 'VIDEO_NOT_FOUND' });
    if (busyProjects.has(req.params.id)) return res.status(409).json({ error: 'Bu video şu an hazırlanıyor. Bitince tekrar deneyin.', code: 'VIDEO_BUSY' });
    const used = project.versions.filter((v) => v.request).length;
    if (used >= revisionLimit()) return res.status(403).json({ error: `Bu video için en fazla ${revisionLimit()} değişiklik isteyebilirsiniz. Daha fazla değişiklik için yeni bir video oluşturun.` });
    const last = project.versions[project.versions.length - 1];
    let script;
    try {
      script = scriptLib.storyboardScript(last.script, req.body?.scenes, { audience: project.audience, duration: project.duration });
    } catch (e) {
      return res.status(400).json({ error: e.userMessage || 'Sahneler geçersiz.' });
    }
    if (JSON.stringify(script.scenes.map((s) => [s.text, s.note || '', s.motion, s.pose])) === JSON.stringify(last.script.scenes.map((s) => [s.text, s.note || '', s.motion, s.pose]))) {
      return res.status(400).json({ error: 'Storyboard\'da değişiklik yok.' });
    }
    const design = scriptLib.normalizeDesign(last.design || project.design, project.audience);
    const job = newJob(req.session.user, req.params.id);
    job.request = 'Storyboard düzenlendi';
    runJob(job, async () => ({ script, design, scope: 'icerik', attempts: 0 }), project);
    res.status(202).json(jobView(job));
  });

  // Tek sahne için yapay zekâ önerisi (yalnızca metin; render yok, video hakkından düşmez)
  app.post('/api/videos/:id/scenes/:i/suggest', suggestLimit, async (req, res) => {
    const project = loadProject(req.session.user, req.params.id);
    if (!project || !project.versions.length) return res.status(404).json({ error: 'Bu video bulunamadı.', code: 'VIDEO_NOT_FOUND' });
    const scenes = Array.isArray(req.body?.scenes) && req.body.scenes.length
      ? req.body.scenes.slice(0, 15).map((s) => ({ text: String((s && s.text) || '').slice(0, 400), seconds: Math.min(12, Math.max(2, Number(s && s.seconds) || 5)) }))
      : project.versions[project.versions.length - 1].script.scenes;
    const i = Number(req.params.i);
    if (!Number.isInteger(i) || i < 0 || i >= scenes.length) return res.status(400).json({ error: 'Sahne bulunamadı.' });
    const hint = String(req.body?.hint || '').trim().slice(0, 300);
    try {
      const r = await scriptLib.suggestScene({ topic: project.topic, audience: project.audience, scenes, index: i, hint, language: scriptLib.normalizeDesign(project.design, project.audience).language }, { chat });
      res.json({ text: r.text, note: r.note, attempts: r.attempts });
    } catch (e) {
      sendError(res, e);
    }
  });

  // Storyboard küçük resmi: sürümün o sahnesinin ortasındaki kare (JPEG, diskte önbellekli)
  app.get('/api/videos/:id/v/:n/scenes/:i/thumb', async (req, res) => {
    const p = loadProject(req.session.user, req.params.id);
    const n = Number(req.params.n);
    const i = Number(req.params.i);
    const v = p && p.versions.find((x) => x.n === n);
    if (!v || !Number.isInteger(i) || i < 0 || i >= v.script.scenes.length) return res.status(404).json({ error: 'Bulunamadı.', code: 'NOT_FOUND' });
    const dir = path.join(projectDir(req.session.user, req.params.id), 'thumbs');
    const file = path.join(dir, `v${n}_s${i}.jpg`);
    if (!fs.existsSync(file)) {
      const timing = v.timing || silentTimeline(v.script.scenes);
      const sc = timing.scenes[i];
      const frame = sc ? (sc.startFrame + sc.endFrame) / 2 : 0;
      try {
        fs.mkdirSync(dir, { recursive: true });
        await renderStill({ ...v.script, design: v.design, audience: p.audience, timing, locations: v.locations || null, mankens: chars.renderProps(projectDir(req.session.user, req.params.id), v.script) }, frame, file);
      } catch (e) {
        console.error('[küçük resim]', e.message);
        fs.rmSync(file, { force: true });
        return res.status(500).json({ error: 'Sahne görseli hazırlanamadı.' });
      }
    }
    res.set('Cache-Control', 'private, max-age=86400');
    res.sendFile(file);
  });

  // Ses örneği: seçilen sağlayıcı, kitle sesi ve hızla kısa bir cümle okutur (önbellekli). Ücretli sağlayıcı
  // yalnızca kullanıcı onu seçtiyse çağrılır.
  app.post('/api/audio/sample', sampleLimit, async (req, res) => {
    const audience = scriptLib.normalizeAudience(req.body?.audience);
    const design = scriptLib.normalizeDesign({ ttsProvider: req.body?.ttsProvider, voiceProfile: req.body?.voiceProfile, voice: req.body?.voice, speechRate: req.body?.speechRate, language: req.body?.language }, audience);
    try {
      const tts = require('./server/audio');
      const provider = audioLib.getProvider(design.ttsProvider || undefined);
      const st = (await tts.providerStatus()).find((p) => p.id === provider.name);
      if (st && !st.available) return res.status(400).json({ error: `${st.label} kullanılamıyor: ${st.reason}` });
      const en = design.language === 'en';
      const voice = audioLib.voiceFor(audience, design.voice, provider, design.voiceProfile, design.language);
      if (!voice) return res.status(400).json({ error: `${st ? st.label : provider.name} için ${en ? 'İngilizce' : 'Türkçe'} ses tanımlı değil.` });
      const rate = Math.round(tts.baseRate() * design.speechRate * 100) / 100;
      const line = en ? 'Hello! I will narrate your video with this voice, at this speed.' : 'Merhaba! Videonuzu bu sesle, bu hızda anlatacağım.';
      const r = await narrate(line, voice, { provider, rate, language: design.language });
      res.set('Cache-Control', 'private, max-age=3600');
      res.sendFile(path.resolve(r.file));
    } catch (e) {
      console.error('[ses örneği]', e.message);
      res.status(e.code === 'QUOTA' ? 402 : 503).json({ error: e.userMessage || 'Ses örneği şu an üretilemedi.' });
    }
  });

  // Önceki sürüme dönüş: seçilen sürüm yeni bir sürüm olarak (vN+1) eklenir; hiçbir dosya silinmez, yeniden render yok.
  app.post('/api/videos/:id/versions/:n/restore', rateLimit, (req, res) => {
    const project = loadProject(req.session.user, req.params.id);
    const n = Number(req.params.n);
    const src = project && project.versions.find((v) => v.n === n);
    if (!src) return res.status(404).json({ error: 'Bu sürüm bulunamadı.' });
    if (busyProjects.has(req.params.id)) return res.status(409).json({ error: 'Bu video şu an hazırlanıyor. Bitince tekrar deneyin.', code: 'VIDEO_BUSY' });
    const last = project.versions[project.versions.length - 1];
    if (last.n === n) return res.status(400).json({ error: 'Bu zaten en son sürüm.', code: 'ALREADY_LATEST' });
    const dir = projectDir(req.session.user, req.params.id);
    const from = path.join(dir, `video_v${n}.mp4`);
    if (src.pruned) return res.status(410).json({ error: 'Bu sürümün video dosyası depolama temizliğinde silindi; geri dönülemez.', code: 'VERSION_PRUNED' });
    if (!fs.existsSync(from)) return res.status(404).json({ error: 'Bu sürümün video dosyası bulunamadı.' });
    const m = last.n + 1;
    try {
      fs.copyFileSync(from, path.join(dir, `video_v${m}.mp4`));
      if (fs.existsSync(path.join(dir, `video_v${n}.srt`))) fs.copyFileSync(path.join(dir, `video_v${n}.srt`), path.join(dir, `video_v${m}.srt`));
      const v = { ...src, n: m, request: undefined, changes: undefined, restoredFrom: n, createdAt: new Date().toISOString() };
      fs.writeFileSync(path.join(dir, `video_v${m}.json`), JSON.stringify({ script: v.script, design: v.design, narration: v.narration, audio: v.audio, timing: v.timing, warnings: v.warnings, restoredFrom: n }, null, 2));
      if (v.timing) fs.writeFileSync(path.join(dir, 'scenes-timing.json'), JSON.stringify({ version: m, ...v.timing }, null, 2));
      project.versions.push(v);
      saveProject(req.session.user, req.params.id, project);
      res.json(versionView(req.params.id, project, v));
    } catch (e) {
      fs.rmSync(path.join(dir, `video_v${m}.mp4`), { force: true });
      sendError(res, Object.assign(e, { userMessage: 'Önceki sürüme dönülemedi. Lütfen tekrar deneyin.' }));
    }
  });

  // Ses adımı bilgisi (anahtar gönderilmez): sağlayıcı adı, mevcut efektler, ElevenLabs'te kalan kota
  app.get('/api/audio/status', async (req, res) => {
    try {
      res.json(await audioLib.status());
    } catch (e) {
      sendError(res, e);
    }
  });

  // Kısa konuyu yapay zekâyla detaylandırır (anlatılacak ana noktalar). Video üretmez.
  // Yapay zekâ konu önerileri (isteğe bağlı bir başlangıç fikri ve kitleye göre 6 konu)
  app.post('/api/topics/suggest', expandLimit, async (req, res) => {
    const seed = String(req.body?.seed || '').trim().slice(0, 300);
    const audience = scriptLib.normalizeAudience(req.body?.audience);
    try {
      const r = await scriptLib.suggestTopics({ seed, audience, language: req.body?.language === 'en' ? 'en' : 'tr' }, { chat });
      res.json({ topics: r.topics });
    } catch (e) {
      sendError(res, e);
    }
  });

  app.post('/api/topics/expand', expandLimit, async (req, res) => {
    const topic = String(req.body?.topic || '').trim();
    if (!topic) return res.status(400).json({ error: 'Lütfen bir konu yazın.', code: 'TOPIC_REQUIRED' });
    if (topic.length > 300) return res.status(400).json({ error: 'Konu en fazla 300 karakter olabilir.', code: 'TOPIC_TOO_LONG' });
    try {
      const r = await scriptLib.expandTopic({ topic, language: req.body?.language === 'en' ? 'en' : 'tr' }, { chat });
      res.json({ brief: r.brief, text: scriptLib.briefText(r.brief) });
    } catch (e) {
      sendError(res, e);
    }
  });

  // Bir videoyu ve tüm sürümlerini siler (yalnızca sahibi; hazırlanırken silinemez).
  app.delete('/api/videos/:id', (req, res) => {
    const project = loadProject(req.session.user, req.params.id);
    if (!project) return res.status(404).json({ error: 'Bu video bulunamadı.', code: 'VIDEO_NOT_FOUND' });
    if (busyProjects.has(req.params.id)) return res.status(409).json({ error: 'Bu video şu an hazırlanıyor. Bitince silebilirsiniz.', code: 'VIDEO_BUSY' });
    try {
      fs.rmSync(projectDir(req.session.user, req.params.id), { recursive: true, force: true });
    } catch (e) {
      return sendError(res, Object.assign(e, { userMessage: 'Video silinemedi. Dosya açık olabilir; videoyu kapatıp tekrar deneyin.' }));
    }
    res.json({ ok: true });
  });

  app.get('/api/jobs/:id', (req, res) => {
    const job = jobs.get(req.params.id);
    if (!job || job.user !== req.session.user) return res.status(404).json({ error: 'İş bulunamadı. Sunucu yeniden başlatılmış olabilir; lütfen tekrar deneyin.', code: 'JOB_NOT_FOUND' });
    res.json(jobView(job));
  });

  // İşi iptal eder (ek uç; diğer uçların sözleşmesi değişmez). Yanıt: { ok: true } ve iş durumu "cancelled" olur.
  // Toplu üretim: konu listesi aynı ayarlarla sırayla (startVideo ile, mekânlar otomatik onaylı)
  const batchLib = require('./src/batches');
  const batches = batchLib.createBatchRunner({
    startVideo,
    jobState: (id) => { const j = jobs.get(id); return j ? { status: j.status, error: j.error, projectId: j.projectId, quality: j.result && j.result.quality ? j.result.quality.status : null } : null; },
    cancelJob: (id) => { const j = jobs.get(id); if (j && !['done', 'error', 'cancelled'].includes(j.status)) { j.cancelRequested = true; j.status = 'cancelled'; if (j.reviewResolve) j.reviewResolve(); } },
    pollMs: deps.batchPollMs || 2000,
  });
  app.locals.batches = batches;
  batchLib.registerBatchRoutes(app, batches);

  app.post('/api/jobs/:id/cancel', (req, res) => {
    const job = jobs.get(req.params.id);
    if (!job || job.user !== req.session.user) return res.status(404).json({ error: 'İş bulunamadı.', code: 'JOB_NOT_FOUND' });
    if (['done', 'error', 'cancelled'].includes(job.status)) return res.status(409).json({ error: 'Bu iş zaten bitti; iptal edilemez.', code: 'JOB_FINISHED' });
    job.cancelRequested = true;
    job.status = 'cancelled';
    if (job.reviewResolve) job.reviewResolve(); // a job waiting for location approval stops too
    res.json({ ok: true });
  });

  // --- Mekânlar (yalnızca bu videonun: out/<kullanıcı>/<video>/locations/) ----------------------------
  // Paths are scoped to the signed-in user's folder: another user's video id leads nowhere.
  const videoIdOk = (id) => ID_RE.test(String(id));
  // A job waiting for this video's approval continues once every location is approved
  function wakeWaitingJob(user, videoId) {
    for (const j of jobs.values()) {
      if (j.user === user && j.projectId === videoId && j.awaitingLocations && j.reviewResolve && locStore.allApproved(user, videoId, j.locationIds)) j.reviewResolve();
    }
  }
  app.get('/api/videos/:id/locations', (req, res) => {
    if (!videoIdOk(req.params.id)) return res.status(404).json({ error: 'Video bulunamadı.', code: 'VIDEO_NOT_FOUND' });
    res.json({ locations: locStore.list(req.session.user, req.params.id) });
  });
  // Bir mekân adayının ya da onaylı mekânın SVG'si (temizlenmiş; yine de betik çalışmasın diye sandbox ve nosniff)
  app.get('/api/videos/:id/locations/:file', (req, res) => {
    const file = videoIdOk(req.params.id) && locStore.fileOf(req.session.user, req.params.id, req.params.file);
    if (!file || !fs.existsSync(file)) return res.status(404).json({ error: 'Mekân bulunamadı.' });
    res.set({ 'Content-Type': 'image/svg+xml', 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; sandbox", 'Cache-Control': 'private, max-age=3600' });
    res.send(fs.readFileSync(file));
  });
  // Onayla: body { candidate: 0 | 1 } (gösterilen iki adaydan biri)
  app.post('/api/videos/:id/locations/:loc/approve', (req, res) => {
    if (!videoIdOk(req.params.id)) return res.status(404).json({ error: 'Video bulunamadı.', code: 'VIDEO_NOT_FOUND' });
    try {
      const e = locStore.approve(req.session.user, req.params.id, String(req.params.loc), Number(req.body?.candidate) || 0);
      wakeWaitingJob(req.session.user, req.params.id);
      res.json(e);
    } catch (e) {
      if (e.status) return res.status(e.status).json({ error: e.userMessage, code: e.code });
      sendError(res, e);
    }
  });
  // Yeniden çiz: body { note?: string } — notlu ya da notsuz; mekân başına en fazla 3 kez (aşılınca 409 + açıklama)
  app.post('/api/videos/:id/locations/:loc/redraw', rateLimitLoc, async (req, res) => {
    if (!videoIdOk(req.params.id)) return res.status(404).json({ error: 'Video bulunamadı.', code: 'VIDEO_NOT_FOUND' });
    try {
      res.json(await locStore.redraw(req.session.user, req.params.id, String(req.params.loc), { note: req.body?.note }));
    } catch (e) {
      if (e.status) return res.status(e.status).json({ error: e.userMessage, code: e.code });
      sendError(res, Object.assign(e, { userMessage: 'Mekân yeniden çizilemedi. Lütfen tekrar deneyin.' }));
    }
  });

  // Mekân öğeleri: body { props: ["kitap", "mikroskop", ...] } — kullanıcı yazar; yalnızca çizilebilen öğeler, en fazla 4.
  // Mekân 2 yeni adayla yeniden çizilir (yeniden çizim hakkından düşmez); onaylandığında öğeler videoya geçer.
  app.post('/api/videos/:id/locations/:loc/props', rateLimitLoc, (req, res) => {
    if (!videoIdOk(req.params.id)) return res.status(404).json({ error: 'Video bulunamadı.', code: 'VIDEO_NOT_FOUND' });
    try {
      res.json(locStore.setProps(req.session.user, req.params.id, String(req.params.loc), req.body?.props));
    } catch (e) {
      if (e.status) return res.status(e.status).json({ error: e.userMessage, code: e.code });
      sendError(res, e);
    }
  });
  // Çizilebilen öğeler listesi ve yazılan öğenin listeye eşlenmesi (sihirbaz ve mekân onayı aynı listeyi kullanır)
  app.get('/api/location-props', (req, res) => {
    res.json({ props: LOC.propCatalog(), maxPerPlace: LOC.MAX_PROPS, maxWanted: LOC.MAX_WANTED_PROPS });
  });
  app.post('/api/location-props/match', (req, res) => {
    const text = typeof req.body?.text === 'string' ? req.body.text : '';
    const r = LOC.cleanPropList(text.split(/[,;\n]+/), 50);
    res.json({ ids: r.ids, unknown: r.unknown });
  });

  // Geçmiş: kullanıcının tüm projeleri ve sürümleri (eskiden yeniye)
  app.get('/api/videos', (req, res) => {
    res.json({ projects: listProjects(req.session.user).map(({ id, p }) => projectView(id, p)) });
  });

  app.get('/api/videos/:id', (req, res) => {
    const p = loadProject(req.session.user, req.params.id);
    if (!p) return res.status(404).json({ error: 'Bulunamadı.', code: 'NOT_FOUND' });
    res.json(projectView(req.params.id, p));
  });

  // Video oynatma / indirme (yalnızca sahibi erişebilir)
  app.get('/api/videos/:id/v/:n', (req, res) => {
    const p = loadProject(req.session.user, req.params.id);
    const n = Number(req.params.n);
    if (!p || !p.versions.some((v) => v.n === n)) return res.status(404).json({ error: 'Bulunamadı.', code: 'NOT_FOUND' });
    const file = path.join(projectDir(req.session.user, req.params.id), `video_v${n}.mp4`);
    if (!fs.existsSync(file)) return res.status(404).json({ error: 'Video dosyası bulunamadı.' });
    if (req.query.download) return res.download(file, `video_v${n}.mp4`);
    res.sendFile(file);
  });
  // Kalite raporu (yeniden) ölçülür: raporu olmayan eski sürümler ya da elle denetim için; birkaç saniye sürer
  const rateLimitQuality = makeLimiter(20, 'kalite denetimi');
  app.post('/api/videos/:id/v/:n/quality', rateLimitQuality, (req, res) => {
    const p = loadProject(req.session.user, req.params.id);
    const n = Number(req.params.n);
    const v = p && p.versions.find((x) => x.n === n);
    if (!v) return res.status(404).json({ error: 'Bulunamadı.', code: 'NOT_FOUND' });
    if (busyProjects.has(req.params.id)) return res.status(409).json({ error: 'Bu video şu an hazırlanıyor. Bitince tekrar deneyin.', code: 'VIDEO_BUSY' });
    const d = v.design || {};
    v.quality = (deps.qualityReport || require('./src/quality').qualityReport)(path.join(projectDir(req.session.user, req.params.id), `video_v${n}.mp4`), {
      duration: p.duration, narration: d.narration !== false, language: d.language, scenes: v.script.scenes, timing: v.timing, warnings: v.warnings || [],
    });
    saveProject(req.session.user, req.params.id, p);
    res.json({ quality: v.quality });
  });
  // Yayın paketi: başlık, açıklama, hashtag, etiket ve platforma hazır metinler (yapay zekâ önerir, sınırlar kodla).
  // POST üretir/yeniler (sürüme kaydedilir); GET ?format=txt tek dosya olarak indirir.
  const rateLimitPublish = makeLimiter(10, 'yayın paketi');
  app.post('/api/videos/:id/v/:n/publish', rateLimitPublish, async (req, res) => {
    const p = loadProject(req.session.user, req.params.id);
    const n = Number(req.params.n);
    const v = p && p.versions.find((x) => x.n === n);
    if (!v) return res.status(404).json({ error: 'Bulunamadı.', code: 'NOT_FOUND' });
    if (busyProjects.has(req.params.id)) return res.status(409).json({ error: 'Bu video şu an hazırlanıyor. Bitince tekrar deneyin.', code: 'VIDEO_BUSY' });
    const d = v.design || {};
    try {
      const pkg = await publishLib.createPackage({
        topic: p.topic, title: v.script.title, audience: p.audience, language: d.language, format: d.format,
        narration: (v.script.scenes || []).map((s) => s.text).filter(Boolean).join(' '),
      }, { chat });
      const fresh = loadProject(req.session.user, req.params.id); // yapay zekâ beklenirken başka değişiklik olmuş olabilir
      const fv = fresh && fresh.versions.find((x) => x.n === n);
      if (!fv) return res.status(404).json({ error: 'Bulunamadı.', code: 'NOT_FOUND' });
      fv.publish = pkg;
      saveProject(req.session.user, req.params.id, fresh);
      res.json({ publish: pkg });
    } catch (e) {
      sendError(res, e);
    }
  });
  app.get('/api/videos/:id/v/:n/publish', (req, res) => {
    const p = loadProject(req.session.user, req.params.id);
    const v = p && p.versions.find((x) => x.n === Number(req.params.n));
    if (!v || !v.publish) return res.status(404).json({ error: 'Bu sürümün yayın paketi yok.', code: 'NOT_FOUND' });
    if (req.query.format !== 'txt') return res.json({ publish: v.publish });
    res.set('Content-Type', 'text/plain; charset=utf-8');
    res.set('Content-Disposition', `attachment; filename="yayin_paketi_v${v.n}.txt"`);
    res.send('\ufeff' + publishLib.packageText(v.publish));
  });
  // Otomatik Yayın (/api/social/*): biten videoları YouTube ve Instagram'a gönderir
  const lastVersion = (p) => p.versions[p.versions.length - 1];
  const projectForSocial = (user, id, p) => {
    const v = lastVersion(p), dosya = path.join(projectDir(user, id), `video_v${v.n}.mp4`), d = v.design || {};
    const klipler = fs.existsSync(dosya) ? [{ dil: d.language === 'en' ? 'en' : 'tr', format: d.format || 'dikey', baslik: v.script.title, dosya, adres: `/api/videos/${id}/v/${v.n}`, kapak: `/api/videos/${id}/v/${v.n}/scenes/0/thumb` }] : [];
    return { id, konu: p.topic, sure: p.duration, baslik: v.script.title, klipler, bitti: klipler.length ? fs.statSync(dosya).mtime.toISOString() : '' };
  };
  app.locals.yayin.set('videos', {
    get: (user, id) => { const p = loadProject(user, id); return p && p.versions.length ? projectForSocial(user, id, p) : null; },
    list: (user) => listProjects(user).map(({ id, p }) => projectForSocial(user, id, p)).filter((v) => v.klipler.length),
    async meta(user, id) {
      const p = loadProject(user, id), v = lastVersion(p), d = v.design || {};
      if (!v.publish) {
        const pkg = await publishLib.createPackage({ topic: p.topic, title: v.script.title, audience: p.audience, language: d.language, format: d.format, narration: (v.script.scenes || []).map((s) => s.text).filter(Boolean).join(' ') }, { chat });
        const fresh = loadProject(user, id), fv = fresh && fresh.versions.find((x) => x.n === v.n); if (fv) { fv.publish = pkg; saveProject(user, id, fresh); }
        return { platforms: pkg.platforms, yapay: false };
      }
      return { platforms: v.publish.platforms, yapay: false };
    },
  });
  app.locals.social = require('./src/social').registerSocialRoutes(app, deps.social);
  require('./src/ekOzellikler').registerExtrasRoutes(app, deps.ekOzellikler); // Claude, konuşma tanıma, görüntü üretimi, ElevenLabs kurulumu
  require('./src/guncelleme').registerUpdateRoutes(app, deps.guncelleme); // yeni sürüm denetimi ve tek düğmeyle güncelleme
  require('./src/library').registerLibraryRoutes(app); // Projeler sayfası: her tarzın videoları

  // --- Depolama ve kullanım ---------------------------------------------------
  // Eski sürümlerin video dosyaları silinir (kayıt ve numaralar kalır); en son `keep` sürüm (varsayılan 1) dokunulmaz.
  app.post('/api/videos/:id/prune', (req, res) => {
    const p = loadProject(req.session.user, req.params.id);
    if (!p) return res.status(404).json({ error: 'Bu video bulunamadı.', code: 'VIDEO_NOT_FOUND' });
    if (busyProjects.has(req.params.id)) return res.status(409).json({ error: 'Bu video şu an hazırlanıyor. Bitince tekrar deneyin.', code: 'VIDEO_BUSY' });
    const r = storage.pruneProject(projectDir(req.session.user, req.params.id), p, storage.clampKeep(req.body?.keep));
    if (r.count) saveProject(req.session.user, req.params.id, p);
    res.json(r);
  });
  // Kullanım özeti: disk, temizlenebilir alan, üretim sayıları, 3B render süresi, kalite ve yayın paketleri
  app.get('/api/usage', (req, res) => {
    const user = req.session.user;
    const list = listProjects(user);
    const out = { projects: list.length, versions: 0, videoSeconds: 0, diskBytes: storage.dirBytes(userDir(user)), reclaimableBytes: 0, prunableVersions: 0, prunedVersions: 0,
      render3dSeconds: 0, aiAttempts: 0, quality: { ok: 0, warn: 0, fail: 0, none: 0 }, publishPackages: 0, withNarration: 0 };
    for (const { id, p } of list) {
      for (const v of p.versions) {
        out.versions++;
        out.videoSeconds += (v.timing && v.timing.total) || p.duration || 0;
        if (v.render3d) out.render3dSeconds += v.render3d.renderSeconds || 0;
        out.aiAttempts += Number(v.attempts) || 0;
        if (v.pruned) out.prunedVersions++;
        if (v.publish) out.publishPackages++;
        if (v.audio && v.audio.narration) out.withNarration++;
      }
      const last = p.versions[p.versions.length - 1];
      out.quality[last.quality ? last.quality.status : 'none']++;
      for (const x of storage.prunable(projectDir(user, id), p, 1)) { out.reclaimableBytes += x.bytes; out.prunableVersions++; }
    }
    out.videoSeconds = Math.round(out.videoSeconds);
    res.json(out);
  });
  // Tüm videolarda eski sürümleri temizle (hazırlanan videolar atlanır)
  app.post('/api/usage/prune', (req, res) => {
    const user = req.session.user;
    const keep = storage.clampKeep(req.body?.keep);
    let freed = 0;
    let count = 0;
    let skipped = 0;
    for (const { id, p } of listProjects(user)) {
      if (busyProjects.has(id)) { skipped++; continue; }
      const r = storage.pruneProject(projectDir(user, id), p, keep);
      if (r.count) saveProject(user, id, p);
      freed += r.freed;
      count += r.count;
    }
    res.json({ freed, count, skipped });
  });
  // Altyazı dosyası (SRT) indirme
  app.get('/api/videos/:id/v/:n/srt', (req, res) => {
    const p = loadProject(req.session.user, req.params.id);
    const n = Number(req.params.n);
    if (!p || !p.versions.some((v) => v.n === n)) return res.status(404).json({ error: 'Bulunamadı.', code: 'NOT_FOUND' });
    const file = path.join(projectDir(req.session.user, req.params.id), `video_v${n}.srt`);
    if (!fs.existsSync(file)) return res.status(404).json({ error: 'Bu sürümün altyazı dosyası yok.' });
    res.download(file, `video_v${n}.srt`);
  });

  app.use((err, req, res, next) => {
    if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'Geçersiz istek.', code: 'BAD_REQUEST' });
    sendError(res, err);
  });
  return app;
}

// Beklenmeyen hata programı kapatır: nedeni data/son-hata.txt'de kalır, Baslat.bat yeniden açar (76: yeniden açmak çözmez)
function onCrash(e) {
  const busy = e?.code === 'EADDRINUSE', text = busy ? `Bu adresi (port ${e.port}) başka bir program kullanıyor. Bilgisayarı yeniden başlatıp tekrar deneyin.` : e?.stack || String(e);
  console.error(`[hata] ${text}`);
  try { const dir = path.resolve(process.env.DATA_DIR || path.join(__dirname, 'data')); fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(path.join(dir, 'son-hata.txt'), `${new Date().toLocaleString('tr-TR')}\r\n${text}\r\n`); } catch { /* yazılamadı; pencerede görünür */ }
  process.exit(busy ? 76 : 1);
}

if (require.main === module) {
  process.on('uncaughtException', onCrash);
  const status = users.ensureAdmin();
  if (status === 'created') console.log(`İlk kullanıcı oluşturuldu: ${process.env.ADMIN_USER}`);
  if (status === 'missing') console.warn('[uyarı] Hiç kullanıcı yok. .env dosyasına ADMIN_USER ve ADMIN_PASSWORD yazıp sunucuyu yeniden başlatın.');
  if (!process.env.NVIDIA_API_KEY) console.warn('[uyarı] NVIDIA_API_KEY tanımlı değil; video üretilemez.');
  const port = Number(process.env.PORT) || 3100;
  const app = createApp();
  app.locals.batches.start(); // yarım kalan toplu üretimler kaldığı yerden sürer
  app.locals.social.start(); // zamanı gelen yayınlar gönderilir
  // HOST boşsa ağdaki bütün adresler dinlenir; 127.0.0.1 yalnız bu bilgisayar demektir (VideoStudyosuKur.bat böyle kurar)
  const server = app.listen(port, process.env.HOST || undefined, (e) => {
    if (e) return onCrash(e); // Express 5 dinleme hatasını buraya verir (ör. port dolu)
    console.log(`Panel hazır: http://localhost:${port}`);
    // Video motorunu arka planda ısıt (ilk videoyu hızlandırır)
    render.getBundle().then(() => console.log('Video motoru hazır.')).catch((e) => console.error('[hata] Video motoru hazırlanamadı:', e.message));
    // Sunucu kapanırken yarım kalan Blender işleri kaldığı kareden devam eder
    const bq = require('./server/blender').getQueue();
    const pending = bq.list().filter((j) => j.status === 'queued').length;
    if (pending) {
      console.log(`Blender kuyruğunda ${pending} iş var, devam ediliyor.`);
      bq.pump();
    }
  });
  server.requestTimeout = 15 * 60_000; // render uzun sürebilir
  server.headersTimeout = 15 * 60_000 + 1000;
}

module.exports = { createApp };
