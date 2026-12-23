// Stil Stüdyosu: referans videodan ölçülebilir bir "stil profili" çıkarır. Kopyalama değil, ölçüm ve genel tarz tanımı.
// - Yüklenen video data/uploads/ altında rastgele adla geçici tutulur; analiz sonunda (hata/iptal dahil) silinir.
//   Kullanıcı "Videoyu sakla" derse dosya yalnızca kendi arşivine (style_profiles/<kullanıcı>/archive/) taşınır.
// - Kareler yalnızca analiz klasöründe durur, analiz bitince silinir. Profile görüntü/metin/kişi bilgisi girmez.
// - Link desteği yalnızca bilgi amaçlıdır: platformun herkese açık oEmbed ucundan başlık/kanal/kapak adresi alınır,
//   video indirilmez, kapak görseli sunucuya kaydedilmez.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { spawn, execFile } = require('child_process');
const REF = require('./referenceProfiles');

const BUILTIN = {
  'builtin-sade': {
    id: 'builtin-sade', builtin: true, name: 'Sade', base: 'sade',
    source: { type: 'manual', label: 'Yerleşik profil', url: null, note: null },
    created_at: '2026-12-01T00:00:00.000Z',
    metrics: { avg_shot_seconds: null, cuts_per_minute: null, brightness: null, saturation: null, motion_level: 'medium', loudness_lufs: null, speech_ratio: null },
    palette: ['#2a9d8f', '#e9c46a', '#f4a261', '#264653', '#fefae0'],
    texture: { grain: 0, vignette: 0, pixel_or_halftone: false, scanlines: false },
    style: { art_style: 'Düz, canlı renkli vektör çizim', mood: 'Sıcak ve merak uyandıran', composition: 'Ortalanmış karakterler, sade arka plan', character_style: 'Yuvarlak hatlı, basit çizgi karakterler', motion_style: 'Yumuşak yakınlaşma ve kaydırma' },
    excluded: [], warnings: [], user_notes: '',
  },
  'builtin-sinematik': {
    id: 'builtin-sinematik', builtin: true, name: 'Sinematik', base: 'sinematik',
    source: { type: 'manual', label: 'Yerleşik profil', url: null, note: null },
    created_at: '2026-12-01T00:00:00.000Z',
    metrics: { avg_shot_seconds: null, cuts_per_minute: null, brightness: null, saturation: null, motion_level: 'low', loudness_lufs: null, speech_ratio: null },
    palette: ['#1b1f24', '#3d4a52', '#8a7f72', '#c2b8a3', '#5e3b2e'],
    texture: { grain: 0.55, vignette: 0.7, pixel_or_halftone: false, scanlines: false },
    style: { art_style: 'Belgesel havasında, koyu ve az doygun', mood: 'Sakin, düşündürücü', composition: 'Geniş planlar, kenarlarda karartma', character_style: 'Sade siluetler', motion_style: 'Yavaş, ağır kamera hareketleri' },
    excluded: [], warnings: [], user_notes: '',
  },
};
const EXCLUDED = ['gerçek kişi', 'marka', 'logo', 'altyazı metni', 'sahne içeriği'];
const STYLE_KEYS = ['art_style', 'mood', 'composition', 'character_style', 'motion_style'];
const EXT = ['mp4', 'mov', 'webm'];
const ANALYSIS_TIMEOUT_MS = () => Number(process.env.STYLE_TIMEOUT_MS) || 5 * 60_000;
const MAX_BYTES = () => (Number(process.env.STYLE_MAX_MB) || 200) * 1024 * 1024;
const MAX_SECONDS = 180;
const ID_RE = /^[a-f0-9]{16}$/;

const dataDir = () => path.resolve(process.env.DATA_DIR || path.join(__dirname, '..', 'data'));
const uploadsDir = () => path.join(dataDir(), 'uploads');
const safeUser = (u) => String(u).replace(/[^\w.-]/g, '_');
// Profiles: style_profiles/<user>/<id>.json (one folder per user, so nobody can read another user's profiles)
const profilesRoot = () => path.resolve(process.env.STYLE_PROFILES_DIR || path.join(__dirname, '..', 'style_profiles'));
const stylesDir = (u) => path.join(profilesRoot(), safeUser(u));
const archiveDir = (u) => path.join(stylesDir(u), 'archive');
const newId = () => crypto.randomBytes(8).toString('hex');

let toolCache;
function tools() {
  if (toolCache) return toolCache;
  const exe = process.platform === 'win32' ? '.exe' : '';
  let ffmpeg = process.env.FFMPEG_PATH;
  let ffprobe = process.env.FFPROBE_PATH;
  if (!ffmpeg || !ffprobe) {
    const dir = path.join(__dirname, '..', 'node_modules', '@remotion');
    const d = fs.readdirSync(dir).find((x) => x.startsWith('compositor-'));
    ffmpeg = ffmpeg || path.join(dir, d, `ffmpeg${exe}`);
    ffprobe = ffprobe || path.join(dir, d, `ffprobe${exe}`);
  }
  toolCache = { ffmpeg, ffprobe, python: process.env.PYTHON_PATH || (process.platform === 'win32' ? 'python' : 'python3') };
  return toolCache;
}

// --- Metin temizleme: profile marka/kişi/altyazı benzeri ayrıntı girmesin ------
function cleanText(v, max = 200) {
  if (typeof v !== 'string') return '';
  return v
    .replace(/https?:\/\/\S+|www\.\S+/gi, '')
    .replace(/[@#][\p{L}\p{N}_.]+/gu, '')
    .replace(/["“”«»„][^"“”«»„]{0,200}["“”«»„]/g, '') // tırnak içi metin (altyazı/yazı alıntısı olabilir)
    .replace(/[™®©]/g, '')
    .replace(/[<>{}[\]`]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);
}
const num01 = (v, def = 0) => (typeof v === 'number' && Number.isFinite(v) ? Math.round(Math.min(1, Math.max(0, v)) * 100) / 100 : def);
const HEX = /^#[0-9a-f]{6}$/i;

function cleanStyle(s) {
  const o = s && typeof s === 'object' ? s : {};
  return Object.fromEntries(STYLE_KEYS.map((k) => [k, cleanText(o[k], 160)]));
}
function cleanTexture(t, prev = {}) {
  const o = t && typeof t === 'object' ? t : {};
  return {
    grain: num01(o.grain, num01(prev.grain, 0)),
    vignette: num01(o.vignette, num01(prev.vignette, 0)),
    pixel_or_halftone: typeof o.pixel_or_halftone === 'boolean' ? o.pixel_or_halftone : !!prev.pixel_or_halftone,
    scanlines: typeof o.scanlines === 'boolean' ? o.scanlines : !!prev.scanlines,
  };
}
function cleanPalette(p, fallback) {
  const list = Array.isArray(p) ? p.filter((c) => typeof c === 'string' && HEX.test(c)).map((c) => c.toLowerCase()) : [];
  return list.length >= 3 ? [...new Set(list)].slice(0, 5) : fallback || BUILTIN['builtin-sade'].palette;
}
const nullMetrics = () => ({ avg_shot_seconds: null, cuts_per_minute: null, brightness: null, saturation: null, motion_level: null, loudness_lufs: null, speech_ratio: null });

// Profilin temel görünümü: koyu, dokulu, kenarı kararan profiller sinematik motoru, diğerleri sade motoru kullanır.
function baseStyle(p) {
  if (p.base) return p.base;
  const t = p.texture || {};
  const b = p.metrics && p.metrics.brightness;
  return (t.grain >= 0.2 || t.vignette >= 0.35 || (typeof b === 'number' && b < 0.35)) ? 'sinematik' : 'sade';
}

// --- Depolama -----------------------------------------------------------------
function profilePath(user, id) { return path.join(stylesDir(user), `${id}.json`); }
function loadProfile(user, id) {
  if (BUILTIN[id]) return { ...BUILTIN[id] };
  if (REF.isReferenceId(id)) { const r = REF.findReference(String(id)); return r ? JSON.parse(JSON.stringify(r)) : null; }
  if (!ID_RE.test(String(id))) return null;
  try { return JSON.parse(fs.readFileSync(profilePath(user, id), 'utf8')); } catch { return null; }
}
function saveProfile(user, p) {
  fs.mkdirSync(stylesDir(user), { recursive: true });
  const tmp = profilePath(user, p.id) + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(p, null, 2));
  fs.renameSync(tmp, profilePath(user, p.id));
}
function deleteProfile(user, id) { if (ID_RE.test(String(id))) rm(profilePath(user, id)); }
function listProfiles(user) {
  let files = [];
  try { files = fs.readdirSync(stylesDir(user)).filter((f) => /^[a-f0-9]{16}\.json$/.test(f)); } catch {}
  const own = files.map((f) => loadProfile(user, f.slice(0, 16))).filter(Boolean).sort((a, b) => b.created_at.localeCompare(a.created_at));
  // Ölçülmüş referans profiller (V1-V3) en üstte, sonra yerleşik Sade/Sinematik, sonra kullanıcının profilleri
  return [...REF.referenceProfiles(), BUILTIN['builtin-sade'], BUILTIN['builtin-sinematik'], ...own];
}
function view(p) {
  const { archive_file, ...rest } = p;
  return { ...rest, base: baseStyle(p), archived: !!archive_file };
}

// Üretim akışı için: LLM'e gidecek kısa özet (yalnızca tarz ve renk; görüntü/kare gönderilmez)
function promptSummary(p) {
  const s = p.style || {};
  const parts = STYLE_KEYS.map((k) => s[k]).filter(Boolean);
  if (p.cutting) parts.push(`kesim: ${p.cutting}`);
  return { name: p.name, style: s, palette: p.palette, text: parts.join('; ') };
}
// Tasarım planı: profilin doku ve parlaklık değerleri; eksikler için motorun varsayılanı kullanılır.
function designFromProfile(p) {
  const t = p.texture || {};
  const b = p.metrics && typeof p.metrics.brightness === 'number' ? p.metrics.brightness : null;
  const d = { style: baseStyle(p) };
  if (typeof t.grain === 'number') d.grain = t.grain;
  if (typeof t.vignette === 'number') d.vignette = t.vignette;
  if (typeof t.pixel_or_halftone === 'boolean') d.pixel = t.pixel_or_halftone ? 0.45 : 0;
  if (b !== null) d.darkness = Math.round(Math.min(0.6, Math.max(0, 0.55 - b)) * 100) / 100;
  // Ölçülmüş profil: kamera hız katsayısı (0,02-0,06 aralığında)
  if (p.measured && typeof p.measured.motion_mean === 'number') d.motionSpeed = REF.clampMotion(p.measured.motion_mean);
  // Zemin rengi (en alt katman): profilin palette_base rengi
  if (typeof p.palette_base === 'string') d.baseColor = p.palette_base;
  // Parlaklık hedefi: render öncesi kare ölçülür, ton katmanı bu hedefe göre ayarlanır (src/render.js calibrateExposure)
  if (p.measured && typeof p.measured.lum_mean === 'number') d.targetLum = p.measured.lum_mean;
  return d;
}

// --- Dosya türü doğrulama -------------------------------------------------------
function sniff(buf) {
  if (buf.length >= 4 && buf.readUInt32BE(0) === 0x1a45dfa3) return 'webm';
  const box = buf.length >= 8 ? buf.toString('latin1', 4, 8) : '';
  if (box === 'ftyp') {
    const brand = buf.toString('latin1', 8, 12);
    return brand === 'qt  ' ? 'mov' : 'mp4';
  }
  if (['moov', 'mdat', 'wide', 'free', 'skip'].includes(box)) return 'mov';
  return null;
}
function compatible(ext, kind) {
  if (ext === 'webm') return kind === 'webm';
  return kind === 'mp4' || kind === 'mov'; // mp4 ve mov aynı kap ailesidir (ISO BMFF)
}
function probe(file) {
  return new Promise((resolve) => {
    execFile(tools().ffprobe, ['-v', 'error', '-show_entries', 'format=duration:stream=codec_type', '-of', 'json', file], { timeout: 30_000 }, (err, out) => {
      if (err) return resolve(null);
      try {
        const j = JSON.parse(out);
        const streams = j.streams || [];
        resolve({ duration: Number(j.format && j.format.duration) || 0, hasVideo: streams.some((s) => s.codec_type === 'video'), hasAudio: streams.some((s) => s.codec_type === 'audio') });
      } catch { resolve(null); }
    });
  });
}

const rm = (p) => { try { fs.rmSync(p, { recursive: true, force: true }); } catch {} };

// Ham video gövdesini akışla diske yazar ve doğrular (Stil Stüdyosu ve Videodan Üret ortak kullanır).
// Onay başlığı olmadan gövde okunmaz. Başarıda onDone({ id, file, ext, duration, hasAudio }) çağrılır.
function receiveVideo(req, res, { dir, maxBytes, maxSeconds, tooLong }, err, onDone) {
  if (req.get('x-consent') !== 'yes') return err(res, 400, 'Yüklemeden önce onay kutusunu işaretleyin.');
  const ext = String(req.get('x-file-ext') || '').toLowerCase().replace(/^\./, '');
  if (!EXT.includes(ext)) return err(res, 415, 'Desteklenmeyen dosya türü. Yalnızca mp4, mov ve webm kabul edilir.');
  const tooBig = `Dosya çok büyük. En fazla ${maxBytes / 1048576} MB yükleyebilirsiniz.`;
  if (Number(req.get('content-length')) > maxBytes) return err(res, 413, tooBig);
  const id = newId();
  const file = path.join(dir, `${id}.bin`);
  const out = fs.createWriteStream(file);
  let size = 0;
  let failed = false;
  const fail = (status, msg) => {
    if (failed) return;
    failed = true;
    out.destroy();
    rm(file);
    if (!res.headersSent) err(res, status, msg);
    req.resume();
  };
  req.on('data', (chunk) => {
    size += chunk.length;
    if (size > maxBytes) fail(413, tooBig);
  });
  req.on('aborted', () => fail(400, 'Yükleme yarıda kesildi.'));
  req.pipe(out);
  out.on('error', () => fail(500, 'Dosya kaydedilemedi.'));
  out.on('finish', async () => {
    if (failed) return;
    if (!size) return fail(400, 'Dosya boş.');
    const head = Buffer.alloc(16);
    const fd = fs.openSync(file, 'r');
    fs.readSync(fd, head, 0, 16, 0);
    fs.closeSync(fd);
    const kind = sniff(head);
    if (!kind || !compatible(ext, kind)) return fail(415, 'Dosyanın içeriği uzantısıyla uyuşmuyor ya da desteklenmeyen bir biçimde. Yalnızca gerçek mp4, mov ve webm videoları kabul edilir.');
    const info = await probe(file);
    if (!info || !info.hasVideo || !(info.duration > 0)) return fail(422, 'Video okunamadı: dosya bozuk ya da desteklenmeyen bir kodlamada.');
    if (info.duration > maxSeconds + 0.5) return fail(422, tooLong(Math.round(info.duration)));
    onDone({ id, file, ext, duration: info.duration, hasAudio: info.hasAudio });
  });
}

// --- Görsel model ------------------------------------------------------------------
const VISION_PROMPT = [
  'Bu görsel, bir videodan eşit aralıklarla alınmış 8 karenin 4x2 kontakt baskısıdır. Yalnızca videonun GENEL GÖRSEL TARZINI tarif et.',
  'Kurallar: gerçek kişileri tanımlama ve kimlik tahmini yapma; marka, logo, kanal veya ürün adı yazma; ekrandaki yazıları/altyazıları aktarma;',
  'sahne içeriğini kopyalamaya yönelik ayrıntı (olay, nesne listesi, diyalog) verme. Her alan en fazla 20 kelimelik genel bir tarif olsun. Türkçe yaz.',
  'YALNIZCA şu JSON nesnesini döndür, başka metin ekleme:',
  '{"art_style":"...","mood":"...","composition":"...","character_style":"genel karakter tarzı (kimlik değil)","texture_notes":"...","motion_style":"..."}',
].join('\n');
const VISION_KEYS = ['art_style', 'mood', 'composition', 'character_style', 'texture_notes', 'motion_style'];

async function nvidiaVision(messages) {
  const key = process.env.NVIDIA_API_KEY;
  const model = process.env.VISION_MODEL;
  if (!key || !model) throw Object.assign(new Error(!model ? 'VISION_MODEL tanımlı değil' : 'NVIDIA_API_KEY tanımlı değil'), { soft: true });
  const base = (process.env.NVIDIA_BASE_URL || 'https://integrate.api.nvidia.com/v1').replace(/\/$/, '');
  const res = await fetch(`${base}/chat/completions`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ model, messages, temperature: 0.2, max_tokens: 700, stream: false }),
    signal: AbortSignal.timeout(90_000),
  });
  if (!res.ok) throw new Error(`Görsel model hatası ${res.status}: ${(await res.text().catch(() => '')).slice(0, 200)}`);
  const j = await res.json();
  return j?.choices?.[0]?.message?.content ?? '';
}
function parseVision(raw) {
  const s = String(raw);
  const m = s.slice(s.indexOf('{'), s.lastIndexOf('}') + 1);
  const o = JSON.parse(m);
  for (const k of VISION_KEYS) if (typeof o[k] !== 'string' || !o[k].trim()) throw new Error(`"${k}" eksik`);
  return o;
}
async function describe(sheetFile, visionChat) {
  if (!sheetFile) return { style: null, textureNotes: null, warning: 'Görsel açıklama alınamadı: kare çıkarılamadı.' };
  const img = fs.readFileSync(sheetFile).toString('base64');
  const messages = [{ role: 'user', content: [{ type: 'text', text: VISION_PROMPT }, { type: 'image_url', image_url: { url: `data:image/jpeg;base64,${img}` } }] }];
  let last;
  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      const o = parseVision(await visionChat(attempt === 1 ? messages : [...messages, { role: 'user', content: 'Önceki yanıt geçerli JSON değildi. YALNIZCA istenen JSON nesnesini döndür.' }]));
      return { style: cleanStyle(o), textureNotes: cleanText(o.texture_notes, 160), warning: null };
    } catch (e) {
      last = e;
      if (e.soft) break;
    }
  }
  return { style: null, textureNotes: null, warning: 'Görsel açıklama alınamadı; profil yalnızca ölçümlerle oluşturuldu. Tarz alanlarını kendiniz doldurabilirsiniz.', detail: last && last.message };
}

// --- Link metadata (yalnızca bilgi) -----------------------------------------------
function allowedHosts() {
  return (process.env.STYLE_LINK_HOSTS || 'youtube.com,youtu.be,instagram.com').split(',').map((h) => h.trim().toLowerCase()).filter(Boolean);
}
function checkLink(raw) {
  let u;
  try { u = new URL(String(raw || '').trim()); } catch { return { error: 'Geçersiz bağlantı. Lütfen https:// ile başlayan tam adresi yapıştırın.' }; }
  if (!['https:', 'http:'].includes(u.protocol) || u.username || u.password) return { error: 'Geçersiz bağlantı. Yalnızca http(s) adresleri kabul edilir.' };
  const host = u.hostname.toLowerCase();
  const ok = allowedHosts().find((d) => host === d || host.endsWith(`.${d}`));
  if (!ok) return { error: `Bu alan adına izin verilmiyor (${host}). İzin verilenler: ${allowedHosts().join(', ')}.` };
  return { url: u.toString(), platform: ok };
}
async function linkMeta(url, platform, fetchFn = fetch) {
  let endpoint;
  if (platform === 'youtube.com' || platform === 'youtu.be') endpoint = `https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(url)}`;
  else if (platform === 'instagram.com') {
    const token = process.env.INSTAGRAM_OEMBED_TOKEN;
    if (!token) throw Object.assign(new Error('Instagram oEmbed için INSTAGRAM_OEMBED_TOKEN gerekli'), { userMessage: 'Instagram bilgileri için .env dosyasında INSTAGRAM_OEMBED_TOKEN gerekir. Başlığı elle yazarak kaydı yine de oluşturabilirsiniz.' });
    endpoint = `https://graph.facebook.com/v19.0/instagram_oembed?url=${encodeURIComponent(url)}&access_token=${encodeURIComponent(token)}`;
  } else throw Object.assign(new Error('desteklenmeyen platform'), { userMessage: 'Bu platform için bilgi alınamıyor. Başlığı elle yazabilirsiniz.' });
  const res = await fetchFn(endpoint, { signal: AbortSignal.timeout(10_000), redirect: 'error' });
  if (!res.ok) throw Object.assign(new Error(`oEmbed ${res.status}`), { userMessage: `Platform bilgileri alınamadı (HTTP ${res.status}). Video gizli ya da kaldırılmış olabilir. Başlığı elle yazarak kaydı yine de oluşturabilirsiniz.` });
  const j = await res.json();
  return {
    title: cleanText(j.title, 160) || null,
    author: cleanText(j.author_name, 120) || null,
    duration: typeof j.duration === 'number' ? j.duration : null, // oEmbed çoğu platformda süre vermez
    thumbnail_url: typeof j.thumbnail_url === 'string' && /^https:\/\//.test(j.thumbnail_url) ? j.thumbnail_url : null,
  };
}

// --- Rotalar -------------------------------------------------------------------------
function registerStyleRoutes(app, deps = {}) {
  const visionChat = deps.visionChat || nvidiaVision;
  const fetchFn = deps.fetch || fetch;
  const analyzerScript = path.join(__dirname, '..', 'scripts', 'style_analyze.py');
  const uploads = new Map(); // uploadId -> { user, file, ext, duration, hasAudio, at }
  const jobs = new Map();
  const drafts = new Map(); // profil kimliği -> { user, profile, keptFile, ext, at }
  let running = null;

  fs.mkdirSync(uploadsDir(), { recursive: true });
  // Açılışta yarım kalmış geçici dosyaları temizle (önceki çökme vb.)
  for (const f of fs.readdirSync(uploadsDir())) rm(path.join(uploadsDir(), f));
  // Bekleyen yüklemeler/taslaklar 30 dakika sonra silinir
  const sweep = setInterval(() => {
    const old = Date.now() - 30 * 60_000;
    for (const [k, u] of uploads) if (u.at < old && !u.busy) { rm(u.file); uploads.delete(k); }
    for (const [k, d] of drafts) if (d.at < old) { if (d.keptFile) rm(d.keptFile); drafts.delete(k); }
  }, 60_000);
  sweep.unref();

  // Technical details go to the server log only; the panel gets a short reference code to match log lines.
  const ref = () => crypto.randomBytes(3).toString('hex');
  const logDetail = (code, user, detail) => console.error(`[stil] ${code} ${user || '-'}: ${detail}`);
  const err = (res, status, error, detail) => {
    if (!detail) return res.status(status).json({ error });
    const code = ref();
    logDetail(code, res.req && res.req.session && res.req.session.user, detail);
    return res.status(status).json({ error, ref: code });
  };

  // 1) Yükleme: ham gövde akışla diske yazılır. Onay başlığı olmadan gövde okunmaz.
  app.post('/api/styles/upload', (req, res) => {
    receiveVideo(req, res, { dir: uploadsDir(), maxBytes: MAX_BYTES(), maxSeconds: MAX_SECONDS, tooLong: (n) => `Video çok uzun (${n} sn). En fazla 3 dakikalık video yükleyebilirsiniz.` }, err, (up) => {
      uploads.set(up.id, { user: req.session.user, file: up.file, ext: up.ext, duration: up.duration, hasAudio: up.hasAudio, at: Date.now() });
      res.json({ uploadId: up.id, duration: Math.round(up.duration * 10) / 10, hasAudio: up.hasAudio });
    });
  });

  // 2) Analiz işi: aynı anda yalnızca bir analiz; 5 dakika zaman aşımı; iptal edilebilir.
  app.post('/api/styles/analyze', (req, res) => {
    const b = req.body || {};
    if (b.consent !== true) return err(res, 400, 'Analiz için onay kutusunu işaretleyin.');
    const up = uploads.get(String(b.uploadId || ''));
    if (!up || up.user !== req.session.user) return err(res, 404, 'Yüklenen dosya bulunamadı. Lütfen videoyu yeniden yükleyin.');
    if (running) return err(res, 409, 'Şu an başka bir analiz çalışıyor. Lütfen bitmesini bekleyin.');
    const name = cleanText(b.name, 60) || 'Yeni stil profili';
    const job = { id: newId(), user: req.session.user, status: 'cuts', result: null, error: null, detail: null, createdAt: Date.now() };
    jobs.set(job.id, job);
    up.busy = true;
    const work = path.join(uploadsDir(), `${job.id}_work`);
    fs.mkdirSync(work, { recursive: true });
    const t = tools();
    const child = spawn(t.python, ['-P', analyzerScript, t.ffmpeg, t.ffprobe, up.file, work], { windowsHide: true });
    running = { job, child };
    let stdout = '';
    let stderr = '';
    let done = false;
    const finish = (status, extra = {}) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      const { detail, visionDetail, ...pub } = extra;
      if (detail || visionDetail) { pub.ref = ref(); logDetail(pub.ref, job.user, detail || visionDetail); }
      Object.assign(job, { status }, pub);
      rm(work);
      if (status === 'done' && b.keepVideo === true) {
        drafts.get(job.result.id).keptFile = up.file; // kaydedilince arşive taşınır, vazgeçilirse silinir
      } else {
        rm(up.file);
      }
      uploads.delete(String(b.uploadId));
      running = null;
    };
    const timer = setTimeout(() => {
      child.kill();
      finish('error', { error: 'Analiz 5 dakikayı aştı ve durduruldu. Geçici dosyalar silindi; daha kısa bir video deneyin.', detail: 'zaman aşımı' });
    }, ANALYSIS_TIMEOUT_MS());
    job.cancel = () => { child.kill(); finish('cancelled'); };
    child.stdout.on('data', (d) => (stdout += d));
    child.stderr.on('data', (d) => {
      stderr += d;
      const m = String(d).match(/STAGE (\w+)/g);
      if (m && !done) job.status = m[m.length - 1].split(' ')[1];
    });
    child.on('error', (e) => finish('error', { error: 'Analiz aracı başlatılamadı. Python kurulu mu? README\'deki "Stil Stüdyosu" bölümüne bakın.', detail: e.message }));
    child.on('close', async (code) => {
      if (done) return;
      let out = null;
      try { out = JSON.parse(stdout.trim().split('\n').pop()); } catch {}
      if (code !== 0 || !out || out.error) {
        return finish('error', { error: 'Video analiz edilemedi (ffmpeg ölçümü başarısız). Dosya bozuk olabilir; tekrar deneyin ya da başka bir video seçin.', detail: (out && out.error) || stderr.slice(-500) || `çıkış kodu ${code}` });
      }
      job.status = 'describe';
      const vis = await describe(out.vision_sheet ? path.join(work, out.vision_sheet) : null, visionChat).catch((e) => ({ style: null, warning: 'Görsel açıklama alınamadı.', detail: e.message }));
      if (done) return; // bu arada iptal edildiyse
      const warnings = [...(out.warnings || [])];
      if (vis.warning) warnings.push(vis.warning);
      const profile = {
        id: newId(),
        name,
        source: { type: 'upload', label: 'Yüklenen video', url: null, note: null },
        created_at: new Date().toISOString(),
        metrics: { ...nullMetrics(), ...pick(out.metrics, Object.keys(nullMetrics())) },
        palette: cleanPalette(out.palette),
        texture: cleanTexture(out.texture),
        style: vis.style || cleanStyle({}),
        texture_notes: vis.textureNotes || '',
        excluded: EXCLUDED,
        warnings,
        user_notes: '',
        duration_seconds: out.duration,
      };
      drafts.set(profile.id, { user: job.user, profile, keptFile: null, ext: up.ext, at: Date.now() });
      finish('done', { result: { ...view(profile), draft: true, kept: b.keepVideo === true }, visionDetail: vis.detail || null });
    });
    res.status(202).json({ jobId: job.id, status: job.status });
  });

  const jobView = (j) => ({ jobId: j.id, status: j.status, result: j.result, error: j.error, ref: j.ref || null });
  app.get('/api/styles/jobs/:id', (req, res) => {
    const j = jobs.get(req.params.id);
    if (!j || j.user !== req.session.user) return err(res, 404, 'Analiz bulunamadı.');
    res.json(jobView(j));
  });
  app.post('/api/styles/jobs/:id/cancel', (req, res) => {
    const j = jobs.get(req.params.id);
    if (!j || j.user !== req.session.user) return err(res, 404, 'Analiz bulunamadı.');
    if (['done', 'error', 'cancelled'].includes(j.status)) return err(res, 409, 'Bu analiz zaten bitti.');
    j.cancel();
    res.json({ ok: true });
  });

  // Taslaktan vazgeç: saklanmak üzere bekleyen video da silinir
  app.delete('/api/styles/drafts/:id', (req, res) => {
    const d = drafts.get(req.params.id);
    if (!d || d.user !== req.session.user) return err(res, 404, 'Taslak bulunamadı.');
    if (d.keptFile) rm(d.keptFile);
    drafts.delete(req.params.id);
    res.json({ ok: true });
  });

  // 3) Link: yalnızca metadata (oEmbed). Video indirilmez, kapak görseli kaydedilmez.
  app.post('/api/styles/link-meta', async (req, res) => {
    if (req.body?.consent !== true) return err(res, 400, 'Devam etmek için "indirmeyeceğim ve kullanım koşullarına uyacağım" onayını işaretleyin.');
    const c = checkLink(req.body?.url);
    if (c.error) return err(res, 400, c.error);
    try {
      res.json({ url: c.url, platform: c.platform, ...(await linkMeta(c.url, c.platform, fetchFn)) });
    } catch (e) {
      err(res, 502, e.userMessage || 'Platform bilgileri alınamadı. Başlığı elle yazarak kaydı yine de oluşturabilirsiniz.', e.message);
    }
  });

  // 4) Kütüphane
  app.get('/api/styles', (req, res) => res.json({ profiles: listProfiles(req.session.user).map(view) }));
  // Konuya göre öneri: bilim → V1, vücut/sağlık → V3, hikâye → V2 (yalnızca öneri; seçim kullanıcıda)
  app.get('/api/styles/recommend', (req, res) => res.json(REF.recommendProfile(String(req.query.topic || '').slice(0, 300), String(req.query.brief || '').slice(0, 1500))));
  app.get('/api/styles/:id', (req, res) => {
    const p = loadProfile(req.session.user, req.params.id);
    if (!p) return err(res, 404, 'Profil bulunamadı.');
    res.json(view(p));
  });

  // Kaydet: taslaktan (metrikler sunucudaki ölçümden gelir, istemci değiştiremez) ya da link/elle
  app.post('/api/styles', (req, res) => {
    const b = req.body || {};
    const user = req.session.user;
    let p;
    if (b.draftId) {
      const d = drafts.get(String(b.draftId));
      if (!d || d.user !== user) return err(res, 404, 'Taslak bulunamadı ya da süresi doldu. Analizi yeniden çalıştırın.');
      p = { ...d.profile };
      if (d.keptFile) {
        fs.mkdirSync(archiveDir(user), { recursive: true });
        const dest = path.join(archiveDir(user), `${p.id}.${d.ext}`);
        fs.renameSync(d.keptFile, dest);
        p.archive_file = path.basename(dest);
      }
      drafts.delete(String(b.draftId));
    } else {
      const type = b.source && b.source.type;
      if (type === 'link') {
        if (b.consent !== true) return err(res, 400, 'Link eklemek için onay kutusunu işaretleyin.');
        const c = checkLink(b.source.url);
        if (c.error) return err(res, 400, c.error);
        const title = cleanText(b.source.title, 160);
        if (!title) return err(res, 400, 'Link kaydı için bir başlık yazın.');
        p = { source: { type: 'link', label: title, url: c.url, note: 'Kaynak: link (yalnızca bilgi). Video indirilmedi, analiz edilmedi.', author: cleanText(b.source.author, 120) || null,
          thumbnail_url: typeof b.source.thumbnail_url === 'string' && /^https:\/\//.test(b.source.thumbnail_url) ? b.source.thumbnail_url : null, duration: typeof b.source.duration === 'number' ? b.source.duration : null } };
      } else if (type === 'manual') {
        p = { source: { type: 'manual', label: 'Elle yazıldı', url: null, note: null } };
      } else return err(res, 400, 'Geçersiz profil kaynağı.');
      Object.assign(p, { id: newId(), created_at: new Date().toISOString(), metrics: nullMetrics(), palette: cleanPalette(b.palette), texture: cleanTexture(b.texture), excluded: EXCLUDED, warnings: [], texture_notes: '' });
    }
    p.name = cleanText(b.name, 60) || p.name || 'Yeni stil profili';
    if (b.style) p.style = cleanStyle(b.style);
    else p.style = p.style || cleanStyle({});
    if (b.texture) p.texture = cleanTexture(b.texture, p.texture);
    p.user_notes = cleanText(b.user_notes, 500);
    saveProfile(user, p);
    res.status(201).json(view(p));
  });

  app.patch('/api/styles/:id', (req, res) => {
    const user = req.session.user;
    if (BUILTIN[req.params.id] || REF.isReferenceId(req.params.id)) return err(res, 403, 'Yerleşik profiller düzenlenemez. "Kopyala" ile kendi kopyanızı oluşturun.');
    const p = loadProfile(user, req.params.id);
    if (!p) return err(res, 404, 'Profil bulunamadı.');
    const b = req.body || {};
    if (b.name !== undefined) p.name = cleanText(b.name, 60) || p.name;
    if (b.user_notes !== undefined) p.user_notes = cleanText(b.user_notes, 500);
    if (b.style) p.style = cleanStyle({ ...p.style, ...b.style });
    if (b.texture) p.texture = cleanTexture(b.texture, p.texture);
    if (b.palette && p.source.type !== 'upload') p.palette = cleanPalette(b.palette, p.palette); // ölçülen palet salt okunur
    saveProfile(user, p);
    res.json(view(p));
  });

  app.post('/api/styles/:id/copy', (req, res) => {
    const src = loadProfile(req.session.user, req.params.id);
    if (!src) return err(res, 404, 'Profil bulunamadı.');
    const { builtin, archive_file, ...rest } = src;
    const p = { ...rest, id: newId(), name: `${src.name} (kopya)`.slice(0, 60), created_at: new Date().toISOString(), base: baseStyle(src) };
    if (builtin) p.source = { type: 'manual', label: `${src.name} profilinin kopyası`, url: null, note: null };
    saveProfile(req.session.user, p);
    res.status(201).json(view(p));
  });

  app.delete('/api/styles/:id', (req, res) => {
    const user = req.session.user;
    if (BUILTIN[req.params.id] || REF.isReferenceId(req.params.id)) return err(res, 403, 'Yerleşik profiller silinemez.');
    const p = loadProfile(user, req.params.id);
    if (!p) return err(res, 404, 'Profil bulunamadı.');
    if (p.archive_file) rm(path.join(archiveDir(user), path.basename(p.archive_file)));
    rm(profilePath(user, p.id));
    res.json({ ok: true });
  });

  return { isAnalyzing: () => !!running };
}

function pick(o, keys) {
  const src = o && typeof o === 'object' ? o : {};
  return Object.fromEntries(keys.filter((k) => k in src).map((k) => [k, src[k]]));
}

module.exports = { registerStyleRoutes, loadProfile, promptSummary, designFromProfile, baseStyle, saveProfile, deleteProfile, newId, tools, receiveVideo, cleanStyle, cleanTexture, cleanPalette, nullMetrics, cleanText, checkLink, sniff, BUILTIN, EXCLUDED, uploadsDir, stylesDir, profilesRoot, MAX_BYTES, MAX_SECONDS };
