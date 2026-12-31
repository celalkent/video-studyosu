// Ayarlar > Yapay zekâ modeli: senaryo modeli, API anahtarı, adres, düşünme modu ve görsel model.
// GET maskeli değerleri döndürür (anahtarın kendisi asla gönderilmez).
// PUT yalnızca yönetici içindir: değerleri .env dosyasına yazar ve hemen geçerli olur.
// POST /test seçili (veya formdaki) model ve anahtarla çok kısa bir istek atar.
const users = require('./users');
const { updateEnv, maskSecret } = require('./envFile');

const { FREE_WRITER, FAST_WRITER } = require('./script');

const DEFAULT_MODEL = 'nvidia/nemotron-3.5-lightning-30b-a3b';
const DEFAULT_BASE = 'https://integrate.api.nvidia.com/v1';
const MODEL_RE = /^[\w.\-/:@]{1,160}$/;
const KEY_RE = /^[\x21-\x7e]{8,400}$/; // boşluksuz, yazdırılabilir ASCII

// Yönetici: .env'deki ADMIN_USER; tanımlı değilse ilk oluşturulan kullanıcı.
function isAdmin(user) {
  const name = String(user || '').toLowerCase();
  const admin = process.env.ADMIN_USER || users.load()[0]?.username || '';
  return Boolean(name) && name === String(admin).toLowerCase();
}

function snapshot(user) {
  const env = process.env;
  return {
    model: env.NVIDIA_MODEL || '',
    defaultModel: DEFAULT_MODEL,
    baseUrl: env.NVIDIA_BASE_URL || '',
    defaultBaseUrl: DEFAULT_BASE,
    thinking: env.NVIDIA_THINKING === 'true',
    visionModel: env.VISION_MODEL || '',
    writer: env.SCRIPT_WRITER_MODEL || '', // boş: Claude bağlıysa o, değilse en iyi ücretsiz model
    writers: { free: FREE_WRITER, fast: FAST_WRITER },
    hasKey: Boolean(env.NVIDIA_API_KEY),
    keyHint: maskSecret(env.NVIDIA_API_KEY),
    canEdit: isAdmin(user),
  };
}

function validBaseUrl(v) {
  if (v === '') return true;
  try {
    const u = new URL(v);
    return (u.protocol === 'https:' || u.protocol === 'http:') && !u.username && !u.password;
  } catch { return false; }
}
// build.nvidia.com bir web sitesidir (model kartları), API değildir: oraya giden istek HTML sayfası döndürür.
const isNvidiaWebPage = (v) => { try { return /(^|\.)build\.nvidia\.com$/i.test(new URL(v).hostname); } catch { return false; } };
const WEB_PAGE_ERROR = `Bu adres NVIDIA'nın model tanıtım sayfası, API adresi değil. Alanı boş bırakın ya da ${DEFAULT_BASE} yazın.`;

function registerSettingsRoutes(app, { fetchImpl = (...a) => fetch(...a), envFile } = {}) {
  app.get('/api/settings/ai', (req, res) => res.json(snapshot(req.session.user)));

  app.put('/api/settings/ai', (req, res) => {
    if (!isAdmin(req.session.user)) return res.status(403).json({ error: 'Bu ayarları yalnızca yönetici değiştirebilir.' });
    const b = req.body || {};
    const changes = {};
    if (b.model !== undefined) {
      const m = String(b.model).trim();
      if (m && !MODEL_RE.test(m)) return res.status(400).json({ error: 'Model adı geçersiz. Örnek: nvidia/nemotron-3.5-lightning-30b-a3b' });
      changes.NVIDIA_MODEL = m;
    }
    if (b.visionModel !== undefined) {
      const m = String(b.visionModel).trim();
      if (m && !MODEL_RE.test(m)) return res.status(400).json({ error: 'Görsel model adı geçersiz. Örnek: meta/llama-3.2-11b-vision-instruct' });
      changes.VISION_MODEL = m;
    }
    if (b.writer !== undefined && b.writer !== (process.env.SCRIPT_WRITER_MODEL || '')) {
      if (!['', FREE_WRITER, FAST_WRITER].includes(b.writer)) return res.status(400).json({ error: 'Senarist seçimi geçersiz.' });
      changes.SCRIPT_WRITER_MODEL = b.writer;
    }
    if (b.baseUrl !== undefined) {
      const u = String(b.baseUrl).trim().replace(/\/+$/, '');
      if (!validBaseUrl(u)) return res.status(400).json({ error: 'API adresi http:// veya https:// ile başlayan geçerli bir adres olmalı.' });
      if (isNvidiaWebPage(u)) return res.status(400).json({ error: WEB_PAGE_ERROR });
      changes.NVIDIA_BASE_URL = u;
    }
    if (b.thinking !== undefined) changes.NVIDIA_THINKING = b.thinking ? 'true' : 'false';
    if (b.clearKey === true) changes.NVIDIA_API_KEY = '';
    else if (b.apiKey !== undefined && String(b.apiKey).trim() !== '') {
      const k = String(b.apiKey).trim();
      if (!KEY_RE.test(k)) return res.status(400).json({ error: 'API anahtarı geçersiz görünüyor (boşluk içermemeli, en az 8 karakter olmalı).' });
      changes.NVIDIA_API_KEY = k;
    }
    // Değeri zaten aynı olanlar yazılmaz (.env'e gereksiz satır eklenmez)
    const same = (k, v) => (k === 'NVIDIA_THINKING' ? (process.env[k] === 'true') === (v === 'true') : (process.env[k] || '') === v);
    for (const k of Object.keys(changes)) if (same(k, changes[k])) delete changes[k];
    if (!Object.keys(changes).length) return res.json({ ...snapshot(req.session.user), changed: [] });
    try {
      updateEnv(changes, envFile ? { file: envFile } : undefined);
    } catch (e) {
      console.error(`[ayarlar] .env yazılamadı: ${e.code || ''} ${e.message}`);
      return res.status(500).json({ error: '.env dosyası güncellenemedi. Dosya başka bir programda açık ya da salt okunur olabilir.' });
    }
    console.log(`[ayarlar] ${req.session.user} güncelledi: ${Object.keys(changes).join(', ')}`);
    res.json({ ...snapshot(req.session.user), changed: Object.keys(changes) });
  });

  // Bağlantı testi: kısa bir sohbet isteği. Formdaki değerler henüz kaydedilmemişse onlar kullanılır.
  const testTimes = new Map();
  app.post('/api/settings/ai/test', async (req, res) => {
    if (!isAdmin(req.session.user)) return res.status(403).json({ error: 'Bağlantı testini yalnızca yönetici yapabilir.' });
    const now = Date.now();
    const recent = (testTimes.get(req.session.user) || []).filter((t) => now - t < 60_000);
    if (recent.length >= 6) return res.status(429).json({ error: 'Çok sık deneme yapıldı. Bir dakika sonra tekrar deneyin.' });
    recent.push(now);
    testTimes.set(req.session.user, recent);

    const b = req.body || {};
    const model = String(b.model || '').trim() || process.env.NVIDIA_MODEL || DEFAULT_MODEL;
    const key = String(b.apiKey || '').trim() || process.env.NVIDIA_API_KEY || '';
    const baseRaw = b.baseUrl !== undefined ? String(b.baseUrl).trim() : process.env.NVIDIA_BASE_URL || '';
    if (!MODEL_RE.test(model)) return res.status(400).json({ error: 'Model adı geçersiz.' });
    if (!key) return res.status(400).json({ error: 'Önce bir API anahtarı girin.' });
    if (!validBaseUrl(baseRaw.replace(/\/+$/, ''))) return res.status(400).json({ error: 'API adresi geçersiz.' });
    if (isNvidiaWebPage(baseRaw)) return res.json({ ok: false, error: WEB_PAGE_ERROR });
    const base = (baseRaw || DEFAULT_BASE).replace(/\/+$/, '');
    const started = Date.now();
    try {
      const r = await fetchImpl(`${base}/chat/completions`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ model, messages: [{ role: 'user', content: 'Reply with: OK' }], max_tokens: 8, temperature: 0, stream: false }),
        signal: AbortSignal.timeout(30_000),
      });
      const ms = Date.now() - started;
      if (r.ok) {
        // 200 ama JSON değil (ör. bir web sayfası): bağlantı başarılı sayılmaz
        const data = await r.json().catch(() => null);
        if (!data || !Array.isArray(data.choices)) return res.json({ ok: false, error: 'Adres yanıt verdi ama bu bir yapay zekâ API\'si değil (JSON yerine web sayfası döndü). API adresini kontrol edin.', ms });
        return res.json({ ok: true, model, ms });
      }
      const msg = r.status === 401 || r.status === 403 ? 'API anahtarı geçersiz ya da bu modele erişimi yok.'
        : r.status === 404 ? 'Model bulunamadı. Model adını kontrol edin.'
          : r.status === 429 ? 'Servis şu an yoğun (istek sınırı). Biraz sonra tekrar deneyin.'
            : `Servis hata döndürdü (HTTP ${r.status}).`;
      return res.json({ ok: false, status: r.status, error: msg, ms });
    } catch (e) {
      const timeout = e.name === 'TimeoutError' || e.name === 'AbortError';
      return res.json({ ok: false, error: timeout ? 'Model 30 saniyede yanıt vermedi. Model yoğun olabilir; başka bir model deneyin.' : 'Servise ulaşılamadı. Adresi ve internet bağlantısını kontrol edin.' });
    }
  });
}

module.exports = { registerSettingsRoutes, isAdmin };
