// Seriler: kullanıcının kaydettiği hazır video ayarları (konu hariç her şey: kitle, stil profili, karakterler,
// mekân öğeleri, format, motor, süre, ses...). Yeni videoda tek tıkla uygulanır.
//   data/series/<kullanıcı>.json   [{ id, name, settings, created_at, updated_at }]
// - Yalnızca bilinen alanlar ve beklenen türler saklanır; bilinmeyen alan atılır.
// - Seri, kaydedildiği andaki ayarları tutar. Sonradan silinen karakter ya da stil profili uygulanırken sihirbazda
//   düşer (karakter seçiminden çıkar, stil adımı yeniden seçim ister).
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const MAX_SERIES = 20;
const MAX_NAME = 40;
const USER_RE = /^[a-z0-9_.-]{1,64}$/i;
const ID_RE = /^[a-f0-9]{10}$/;

const root = () => path.resolve(process.env.SERIES_DIR || path.join(process.env.DATA_DIR || path.join(__dirname, '..', 'data'), 'series'));
const fileOf = (user) => (USER_RE.test(String(user)) ? path.join(root(), `${user}.json`) : null);

// alan → denetleyici (geçersiz değer atılır)
const str = (max, list) => (v) => (typeof v === 'string' && v.length <= max && (!list || list.includes(v)) ? v : undefined);
const bool = (v) => (typeof v === 'boolean' ? v : undefined);
const ids = (max, re) => (v) => (Array.isArray(v) ? [...new Set(v.filter((x) => typeof x === 'string' && re.test(x)))].slice(0, max) : undefined);
const FIELDS = {
  focus: str(30), level: str(30), purpose: str(30),
  audience: str(30),
  style: str(30), styleProfileId: (v) => (v === null ? null : str(80)(v)), styleProfileName: (v) => (v === null ? null : str(80)(v)),
  characterIds: ids(2, /^[a-f0-9]{12}$/),
  locationProps: ids(6, /^[a-z]{2,20}$/),
  autoLocations: bool,
  format: str(10, ['dikey', 'yatay', 'kare']),
  engine: str(10, ['2d', 'blender']),
  duration: (v) => ([15, 30, 45, 60].includes(v) ? v : undefined),
  secondLine: bool, uiDetails: bool,
  quality: str(20),
  language: str(4, ['tr', 'en']),
  narration: bool, sfx: bool,
  ttsProvider: (v) => (v === null ? null : str(30)(v)),
  voiceProfile: (v) => (v === null ? null : str(80)(v)),
  voice: str(120),
  speechRate: (v) => (typeof v === 'number' && v >= 0.5 && v <= 2 ? Math.round(v * 100) / 100 : undefined),
};

class SeriesError extends Error {
  constructor(status, message, code) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

function cleanSettings(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new SeriesError(400, 'Seri ayarları geçersiz.', 'SERIES_INVALID');
  const out = {};
  for (const [k, check] of Object.entries(FIELDS)) {
    if (!(k in raw)) continue;
    const v = check(raw[k]);
    if (v !== undefined) out[k] = v;
  }
  if (!Object.keys(out).length) throw new SeriesError(400, 'Seri ayarları boş.', 'SERIES_INVALID');
  return out;
}

function load(user) {
  const f = fileOf(user);
  if (!f) return [];
  try { const list = JSON.parse(fs.readFileSync(f, 'utf8')); return Array.isArray(list) ? list : []; } catch { return []; }
}
function save(user, list) {
  const f = fileOf(user);
  fs.mkdirSync(path.dirname(f), { recursive: true });
  const tmp = `${f}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(list, null, 2));
  fs.renameSync(tmp, f);
}

const cleanName = (v) => String(v == null ? '' : v).replace(/[<>{}[\]`\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, MAX_NAME);

// Aynı adla kayıt: mevcut seri güncellenir (ad büyük/küçük harf duyarsız)
function upsert(user, { name, settings }) {
  const n = cleanName(name);
  if (!n) throw new SeriesError(400, 'Seri adı zorunlu.', 'NAME_REQUIRED');
  const s = cleanSettings(settings);
  const list = load(user);
  const now = new Date().toISOString();
  const same = list.find((x) => x.name.toLocaleLowerCase('tr') === n.toLocaleLowerCase('tr'));
  if (same) {
    same.name = n;
    same.settings = s;
    same.updated_at = now;
    save(user, list);
    return { series: same, updated: true };
  }
  if (list.length >= MAX_SERIES) throw new SeriesError(400, `En fazla ${MAX_SERIES} seri kaydedilebilir. Kullanmadığınız bir seriyi silin.`, 'SERIES_TOO_MANY');
  const entry = { id: crypto.randomBytes(5).toString('hex'), name: n, settings: s, created_at: now, updated_at: now };
  list.unshift(entry);
  save(user, list);
  return { series: entry, updated: false };
}

function remove(user, id) {
  if (!ID_RE.test(String(id))) return false;
  const list = load(user);
  const next = list.filter((x) => x.id !== id);
  if (next.length === list.length) return false;
  save(user, next);
  return true;
}

function registerSeriesRoutes(app) {
  const fail = (res, e) => {
    if (e instanceof SeriesError) return res.status(e.status).json({ error: e.message, code: e.code });
    console.error('[seriler]', e.stack || e.message);
    return res.status(500).json({ error: 'Seri kaydedilemedi. Lütfen tekrar deneyin.', code: 'SERIES_SAVE_FAILED' });
  };
  app.get('/api/series', (req, res) => res.json({ series: load(req.session.user), max: MAX_SERIES }));
  app.post('/api/series', (req, res) => {
    try {
      const r = upsert(req.session.user, req.body || {});
      res.status(r.updated ? 200 : 201).json(r);
    } catch (e) { fail(res, e); }
  });
  app.delete('/api/series/:id', (req, res) => {
    if (!remove(req.session.user, req.params.id)) return res.status(404).json({ error: 'Seri bulunamadı.', code: 'SERIES_NOT_FOUND' });
    res.json({ ok: true });
  });
}

module.exports = { registerSeriesRoutes, cleanSettings, upsert, remove, load, MAX_SERIES, FIELDS, SeriesError };
