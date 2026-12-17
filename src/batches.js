// Toplu üretim: bir konu listesi aynı ayarlarla (sihirbazın isteği, konu hariç) sırayla videoya dönüşür.
//   data/batches/<kullanıcı>/<id>.json   { id, name, created_at, settings, items: [{ topic, status, jobId, projectId, error }] }
// - Tek sıra: aynı anda yalnızca bir toplu üretim konusu işlenir (render zaten tek sıradadır); sıradaki konu, önceki
//   iş bitince (başarılı ya da hatalı) başlar. Bir konunun hatası diğerlerini durdurmaz.
// - Mekânlar otomatik onaylanır (ilk aday): toplu üretimde kimse ekran başında beklemez.
// - Sunucu yeniden başlarsa: sürmekte olan konu "yarıda kaldı" olarak işaretlenir, bekleyenler kaldığı yerden sürer.
// - İptal: bekleyen konular iptal edilir; sürmekte olan iş, mevcut iptal yoluyla aşama arasında durur.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const MAX_TOPICS = 20;
const MAX_ACTIVE = 3; // kullanıcı başına bitmemiş toplu üretim
const USER_RE = /^[a-z0-9_.-]{1,64}$/i;
const ID_RE = /^[a-f0-9]{10}$/;
const FINAL = new Set(['done', 'error', 'cancelled']);

const root = () => path.resolve(process.env.BATCHES_DIR || path.join(process.env.DATA_DIR || path.join(__dirname, '..', 'data'), 'batches'));
const userDir = (user) => (USER_RE.test(String(user)) ? path.join(root(), user) : null);

class BatchError extends Error {
  constructor(status, message, code) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

// Konu listesi: satır başına bir konu; boş satır atılır, tekrar eden konu bir kez alınır
function cleanTopics(raw) {
  const list = Array.isArray(raw) ? raw : typeof raw === 'string' ? raw.split(/\r?\n/) : null;
  if (!list) throw new BatchError(400, 'Konu listesi geçersiz.', 'BATCH_INVALID');
  const seen = new Set();
  const out = [];
  for (const t of list) {
    const v = String(t == null ? '' : t).replace(/\s+/g, ' ').trim();
    if (!v || seen.has(v.toLocaleLowerCase('tr'))) continue;
    if (v.length < 3) throw new BatchError(400, `"${v}" çok kısa; her konu en az 3 karakter olmalı.`, 'TOPIC_TOO_SHORT');
    if (v.length > 300) throw new BatchError(400, `Bir konu en fazla 300 karakter olabilir: "${v.slice(0, 40)}…"`, 'TOPIC_TOO_LONG');
    seen.add(v.toLocaleLowerCase('tr'));
    out.push(v);
  }
  if (!out.length) throw new BatchError(400, 'En az bir konu yazın (her satıra bir konu).', 'TOPIC_REQUIRED');
  if (out.length > MAX_TOPICS) throw new BatchError(400, `Bir toplu üretimde en fazla ${MAX_TOPICS} konu olabilir (${out.length} yazıldı).`, 'BATCH_TOO_MANY');
  return out;
}

/**
 * startVideo(user, body) → { status, json } (POST /api/videos ile aynı yol)
 * jobState(jobId) → { status, error, projectId } | null
 * cancelJob(jobId)
 */
function createBatchRunner({ startVideo, jobState, cancelJob = () => {}, pollMs = 2000, log = console }) {
  const batches = new Map(); // id → batch (bellekte; her değişiklik dosyaya yazılır)
  let running = null; // { batch, item }
  let timer = null;

  function save(b) {
    const dir = userDir(b.user);
    fs.mkdirSync(dir, { recursive: true });
    const f = path.join(dir, `${b.id}.json`);
    fs.writeFileSync(`${f}.tmp`, JSON.stringify(b, null, 2));
    fs.renameSync(`${f}.tmp`, f);
  }
  const statusOf = (b) => {
    if (b.items.every((i) => FINAL.has(i.status))) return b.items.some((i) => i.status === 'done') ? 'done' : b.items.every((i) => i.status === 'cancelled') ? 'cancelled' : 'error';
    return b.items.some((i) => i.status === 'running') ? 'running' : 'pending';
  };
  const view = (b) => ({
    id: b.id, name: b.name, created_at: b.created_at, status: statusOf(b),
    total: b.items.length, done: b.items.filter((i) => i.status === 'done').length, failed: b.items.filter((i) => i.status === 'error').length,
    items: b.items.map((i) => ({ topic: i.topic, status: i.status, projectId: i.projectId || null, jobId: i.jobId || null, error: i.error || null, quality: i.quality || null })),
    settings: { duration: b.settings.duration, format: b.settings.format, engine: b.settings.engine || '2d', audience: b.settings.audience },
  });

  // Açılışta: diskteki toplu üretimler; yarıda kalan konu hata olur, bekleyenler sürer
  function loadAll() {
    let users = [];
    try { users = fs.readdirSync(root()).filter((u) => USER_RE.test(u)); } catch { return; }
    for (const u of users) {
      for (const f of fs.readdirSync(path.join(root(), u)).filter((x) => /^[a-f0-9]{10}\.json$/.test(x))) {
        try {
          const b = JSON.parse(fs.readFileSync(path.join(root(), u, f), 'utf8'));
          let changed = false;
          for (const i of b.items) if (i.status === 'running') { i.status = 'error'; i.error = 'Sunucu yeniden başladığı için bu konu yarıda kaldı.'; changed = true; }
          if (changed) save(b);
          batches.set(b.id, b);
        } catch (e) { log.error?.('[toplu]', f, e.message); }
      }
    }
  }

  function nextItem() {
    const queue = [...batches.values()].sort((a, b) => a.created_at.localeCompare(b.created_at));
    for (const b of queue) {
      const item = b.items.find((i) => i.status === 'pending');
      if (item) return { batch: b, item };
    }
    return null;
  }
  function finish(batch, item, status, error = null) {
    item.status = status;
    item.error = error;
    item.finished_at = new Date().toISOString();
    save(batch);
    running = null;
  }
  function tick() {
    try {
      if (running) {
        const st = jobState(running.item.jobId);
        if (!st) return finish(running.batch, running.item, 'error', 'İş bilgisi kayboldu.'), tick();
        if (!FINAL.has(st.status)) return undefined;
        if (st.quality) running.item.quality = st.quality;
        finish(running.batch, running.item, st.status, st.status === 'done' ? null : st.error || null);
      }
      const n = nextItem();
      if (!n) return undefined;
      const r = startVideo(n.batch.user, { ...n.batch.settings, topic: n.item.topic, autoApproveLocations: true });
      if (r.status !== 202) {
        finish(n.batch, n.item, 'error', (r.json && r.json.error) || 'Video başlatılamadı.');
        return tick();
      }
      n.item.status = 'running';
      n.item.jobId = r.json.jobId;
      n.item.projectId = r.json.projectId;
      n.item.started_at = new Date().toISOString();
      save(n.batch);
      running = n;
    } catch (e) {
      log.error?.('[toplu]', e.stack || e.message);
    }
    return undefined;
  }
  const ensureTimer = () => { if (!timer) { timer = setInterval(tick, pollMs); if (timer.unref) timer.unref(); } };
  // Yalnızca gerçek sunucu açılışında: diskteki toplu üretimler yüklenir ve bekleyenler sürer
  function start() {
    loadAll();
    ensureTimer();
    tick();
  }
  function stop() { clearInterval(timer); timer = null; }

  function create(user, { name, topics, settings }) {
    if (!userDir(user)) throw new BatchError(400, 'Kullanıcı geçersiz.', 'BATCH_INVALID');
    if (!settings || typeof settings !== 'object' || Array.isArray(settings)) throw new BatchError(400, 'Video ayarları eksik.', 'BATCH_INVALID');
    const list = cleanTopics(topics);
    // Ayarların temel alanları baştan denetlenir: hatalı ayarla 20 konu sıraya girip tek tek düşmesin
    if (![15, 30, 45, 60].includes(Number(settings.duration))) throw new BatchError(400, 'Süre 15, 30, 45 veya 60 saniye olmalı.', 'INVALID_DURATION');
    if (!settings.styleProfileId) throw new BatchError(400, 'Stil profili seçilmeli.', 'STYLE_PROFILE_REQUIRED');
    const active = [...batches.values()].filter((b) => b.user === user && !FINAL.has(statusOf(b))).length;
    if (active >= MAX_ACTIVE) throw new BatchError(429, `Aynı anda en fazla ${MAX_ACTIVE} toplu üretim sürebilir. Birinin bitmesini bekleyin ya da iptal edin.`, 'BATCH_ACTIVE_LIMIT');
    const { topic: _t, autoApproveLocations: _a, ...rest } = settings;
    const b = {
      id: crypto.randomBytes(5).toString('hex'), user,
      name: String(name || '').replace(/\s+/g, ' ').trim().slice(0, 60) || `${list.length} konu`,
      created_at: new Date().toISOString(), settings: rest,
      items: list.map((topic) => ({ topic, status: 'pending' })),
    };
    save(b);
    batches.set(b.id, b);
    ensureTimer();
    setImmediate(tick);
    return view(b);
  }
  const get = (user, id) => { const b = ID_RE.test(String(id)) && batches.get(id); return b && b.user === user ? b : null; };
  const list = (user) => [...batches.values()].filter((b) => b.user === user).sort((a, b) => b.created_at.localeCompare(a.created_at)).map(view);
  function cancel(user, id) {
    const b = get(user, id);
    if (!b) return null;
    for (const i of b.items) if (i.status === 'pending') i.status = 'cancelled';
    const r = b.items.find((i) => i.status === 'running');
    if (r) cancelJob(r.jobId); // iş aşama arasında durur; sonucu tick'te "cancelled" olarak yazılır
    save(b);
    return view(b);
  }
  // Bitmiş toplu üretim listeden kaldırılır (videolar silinmez)
  function remove(user, id) {
    const b = get(user, id);
    if (!b) return false;
    if (!FINAL.has(statusOf(b))) throw new BatchError(409, 'Süren toplu üretim silinemez; önce iptal edin.', 'BATCH_RUNNING');
    fs.rmSync(path.join(userDir(user), `${b.id}.json`), { force: true });
    batches.delete(b.id);
    return true;
  }

  return { start, stop, tick, create, list, get: (u, id) => { const b = get(u, id); return b ? view(b) : null; }, cancel, remove, MAX_TOPICS };
}

function registerBatchRoutes(app, runner) {
  const fail = (res, e) => {
    if (e instanceof BatchError) return res.status(e.status).json({ error: e.message, code: e.code });
    console.error('[toplu]', e.stack || e.message);
    return res.status(500).json({ error: 'Toplu üretim başlatılamadı.', code: 'BATCH_FAILED' });
  };
  app.get('/api/batches', (req, res) => res.json({ batches: runner.list(req.session.user), maxTopics: MAX_TOPICS }));
  app.get('/api/batches/:id', (req, res) => {
    const b = runner.get(req.session.user, req.params.id);
    if (!b) return res.status(404).json({ error: 'Toplu üretim bulunamadı.', code: 'BATCH_NOT_FOUND' });
    res.json(b);
  });
  app.post('/api/batches', (req, res) => {
    try { res.status(201).json(runner.create(req.session.user, req.body || {})); } catch (e) { fail(res, e); }
  });
  app.post('/api/batches/:id/cancel', (req, res) => {
    const b = runner.cancel(req.session.user, req.params.id);
    if (!b) return res.status(404).json({ error: 'Toplu üretim bulunamadı.', code: 'BATCH_NOT_FOUND' });
    res.json(b);
  });
  app.delete('/api/batches/:id', (req, res) => {
    try {
      if (!runner.remove(req.session.user, req.params.id)) return res.status(404).json({ error: 'Toplu üretim bulunamadı.', code: 'BATCH_NOT_FOUND' });
      res.json({ ok: true });
    } catch (e) { fail(res, e); }
  });
}

module.exports = { createBatchRunner, registerBatchRoutes, cleanTopics, BatchError, MAX_TOPICS, MAX_ACTIVE };
