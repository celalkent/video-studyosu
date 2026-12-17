// Mankenler: kullanıcının yüklediği çizilmiş/üretilmiş karakterlerin kütüphanesi.
//   data/characters/<id>/
//     meta.json              ad, etiketler, açıklama, poz listesi, oluşturma tarihi, onay
//     pose-N.<png|jpg|webp>  yüklenen görsel, HİÇ değiştirilmeden saklanır
//     pose-N.render.png      render kopyası: kullanıcının kırpması uygulanmış, en uzun kenarı en fazla 1024 px
//     pose-N.thumb.png       küçük poz önizlemesi
//     pose-N.talk.<ext>      isteğe bağlı "ağzı açık" hâli (aynı boyutta ikinci görsel, değiştirilmeden saklanır)
//     pose-N.talk.render.png aynı kırpmayla render kopyası; konuşurken iki görsel sesin şiddetine göre yer değiştirir
//     preview.png            karakterin kart önizlemesi (ilk poz)
// - Yükleme iki adımda: (1) her görsel ham gövdeyle /api/characters/uploads'a gider, denetlenir, geçici tutulur;
//   (2) form /api/characters ile kaydedilir. Onay kutusu ("gerçek bir insanın fotoğrafı değildir") iki adımda da
//   zorunludur; onaysız yükleme gövdesi okunmadan reddedilir.
// - Yüz tanıma, gerçek kişi tespiti ve otomatik arka plan silme YAPILMAZ. Saydam olmayan görselde yalnızca uyarı
//   verilir; kullanıcı kırpabilir (kırpma yalnızca render kopyasına uygulanır, yüklenen dosya aynen kalır).
// - Video oluşturulurken seçilen karakterlerin render kopyaları videonun klasörüne (characters/<id>/) kopyalanır.
//   Bu yüzden kütüphaneden silinen karakter, onu kullanan videoları ve onların düzeltmelerini etkilemez.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { inspectImage, ImageError } = require('./imageCheck');

const MAX_BYTES = () => (Number(process.env.CHARACTER_MAX_MB) || 10) * 1024 * 1024;
const MIN_SIDE = 512;
const MIN_CROP_SIDE = 256;
const MAX_POSES = 4;
const MAX_PER_VIDEO = 2;
const RENDER_MAX = 1024;
const THUMB_MAX = 320;
const EXT = { png: 'png', jpeg: 'jpg', webp: 'webp' };
const ALLOWED_EXT = ['png', 'jpg', 'jpeg', 'webp'];
const ID_RE = /^[a-f0-9]{12}$/;
const UPLOAD_RE = /^[a-f0-9]{16}$/;
const POSE_RE = /^p[1-4]$/;
// Etiket önerileri (arayüz bunları hazır düğme olarak gösterir; serbest etiket de yazılabilir)
const TAG_SUGGESTIONS = ['kadın', 'erkek', 'çocuk', 'yaşlı', 'doktor', 'öğrenci', 'öğretmen', 'kıyafet'];

const root = () => path.resolve(process.env.CHARACTERS_DIR || path.join(process.env.DATA_DIR || path.join(__dirname, '..', 'data'), 'characters'));
const uploadsDir = () => path.join(root(), '_uploads');
const charDir = (id) => path.join(root(), id);
const newId = (bytes) => crypto.randomBytes(bytes).toString('hex');

// Görsel hatalarının HTTP durumları: desteklenmeyen tür 415, çok büyük 413, bozuk/küçük 422
const IMAGE_STATUS = { IMAGE_UNSUPPORTED: 415, IMAGE_TOO_LARGE: 413 };

class CharacterError extends Error {
  constructor(status, message, code) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

// --- Metin alanları --------------------------------------------------------------------------------
const clean = (v, max) => String(v == null ? '' : v).replace(/[<>{}[\]`\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
function cleanTags(v) {
  const list = Array.isArray(v) ? v : typeof v === 'string' ? v.split(',') : [];
  const out = [];
  for (const t of list) {
    const tag = clean(t, 24).toLocaleLowerCase('tr');
    if (tag && !out.includes(tag)) out.push(tag);
  }
  return out.slice(0, 8);
}

// --- Görsel işleme ---------------------------------------------------------------------------------
// resvg (projede zaten var) PNG ve JPEG'i çözer, kırpar ve küçültür. WEBP'i çözemez: WEBP önce Remotion'un
// başsız tarayıcısıyla kayıpsız PNG'ye çevrilir (yalnızca işleme için; yüklenen WEBP dosyası aynen saklanır).
async function decodeWebpWithBrowser(buf) {
  let puppeteer;
  try {
    puppeteer = require('puppeteer-core');
  } catch {
    throw new ImageError('WEBP görselleri bu sunucuda işlenemiyor (tarayıcı bileşeni yok). Görseli PNG olarak yükleyin.', 'IMAGE_UNSUPPORTED');
  }
  const { ensureBrowser } = require('@remotion/renderer');
  const st = await ensureBrowser();
  const browser = await puppeteer.launch({ executablePath: st.path, headless: true, args: ['--no-sandbox'] });
  try {
    const page = await browser.newPage();
    const dataUrl = await page.evaluate(async (b64) => {
      const img = new Image();
      img.src = `data:image/webp;base64,${b64}`;
      try { await img.decode(); } catch { return null; }
      const c = document.createElement('canvas');
      c.width = img.naturalWidth;
      c.height = img.naturalHeight;
      c.getContext('2d').drawImage(img, 0, 0);
      return c.toDataURL('image/png');
    }, buf.toString('base64'));
    if (!dataUrl) throw new ImageError('WEBP görseli çözülemedi (dosya bozuk).');
    return Buffer.from(dataUrl.split(',')[1], 'base64');
  } finally {
    await browser.close().catch(() => {});
  }
}

// Kaynağın bir bölgesini (crop) en uzun kenarı `max` olacak biçimde PNG'ye çizer; büyütme yapılmaz.
function renderRegion(src, mime, info, crop, max) {
  const { Resvg } = require('@resvg/resvg-js');
  const c = crop || { x: 0, y: 0, w: info.width, h: info.height };
  const k = Math.min(1, max / Math.max(c.w, c.h));
  const width = Math.max(1, Math.round(c.w * k));
  const height = Math.max(1, Math.round(c.h * k));
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="${c.x} ${c.y} ${c.w} ${c.h}">`
    + `<image x="0" y="0" width="${info.width}" height="${info.height}" preserveAspectRatio="none" href="data:${mime};base64,${src.toString('base64')}"/></svg>`;
  const out = new Resvg(svg, { imageRendering: 0 }).render();
  return { png: out.asPng(), pixels: out.pixels, width: out.width, height: out.height };
}

// Saydamlık: çizilen piksellerin %1'inden fazlası yarı saydamsa görsel "saydam arka planlı" sayılır.
// Hiç piksel çizilmemişse görsel çözülememiştir (bozuk) ya da tamamen saydamdır: ikisi de reddedilir.
function alphaStats(pixels) {
  let low = 0;
  let drawn = 0;
  const n = pixels.length / 4;
  for (let i = 3; i < pixels.length; i += 4) {
    if (pixels[i] < 250) low += 1;
    if (pixels[i] > 8) drawn += 1;
  }
  return { transparent: low / n > 0.01, empty: drawn === 0 };
}

async function defaultProcess(buf, info, crop, { decodeWebp = decodeWebpWithBrowser } = {}) {
  let src = buf;
  let mime = info.mime;
  if (info.format === 'webp') {
    src = await decodeWebp(buf);
    mime = 'image/png';
  }
  const render = renderRegion(src, mime, info, crop, RENDER_MAX);
  const stats = alphaStats(render.pixels);
  if (stats.empty) throw new ImageError('Görsel çözülemedi (dosya bozuk) ya da tamamen saydam.');
  const thumb = renderRegion(src, mime, info, crop, THUMB_MAX);
  return { render: render.png, renderWidth: render.width, renderHeight: render.height, thumb: thumb.png, transparent: stats.transparent };
}

function cleanCrop(c, info) {
  if (!c || typeof c !== 'object') return null;
  const n = (v) => Math.round(Number(v));
  const crop = { x: n(c.x), y: n(c.y), w: n(c.w), h: n(c.h) };
  if (!Object.values(crop).every(Number.isFinite)) throw new CharacterError(400, 'Kırpma alanı geçersiz.', 'CROP_INVALID');
  if (crop.x < 0 || crop.y < 0 || crop.x + crop.w > info.width || crop.y + crop.h > info.height) throw new CharacterError(400, 'Kırpma alanı görselin dışına taşıyor.', 'CROP_INVALID');
  if (Math.min(crop.w, crop.h) < MIN_CROP_SIDE) throw new CharacterError(400, `Kırpılan alan çok küçük. En küçük kenar en az ${MIN_CROP_SIDE} px olmalı.`, 'CROP_TOO_SMALL');
  if (crop.x === 0 && crop.y === 0 && crop.w === info.width && crop.h === info.height) return null;
  return crop;
}

// --- Kütüphane -------------------------------------------------------------------------------------
function readMeta(id) {
  if (!ID_RE.test(String(id))) return null;
  try {
    return JSON.parse(fs.readFileSync(path.join(charDir(id), 'meta.json'), 'utf8'));
  } catch {
    return null;
  }
}
function listCharacters() {
  let ids = [];
  try { ids = fs.readdirSync(root()).filter((d) => ID_RE.test(d)); } catch { /* klasör yok: boş kütüphane */ }
  return ids.map(readMeta).filter(Boolean).sort((a, b) => b.created_at.localeCompare(a.created_at));
}
function publicView(m) {
  return {
    id: m.id, name: m.name, tags: m.tags, description: m.description, created_at: m.created_at, created_by: m.created_by || null,
    poseCount: m.poses.length,
    previewUrl: `/api/characters/${m.id}/preview`,
    poses: m.poses.map((p) => ({ id: p.id, name: p.name, width: p.width, height: p.height, format: p.format, transparent: p.transparent, cropped: !!p.crop, talk: !!p.talk, thumbUrl: `/api/characters/${m.id}/poses/${p.id}/thumb` })),
  };
}

function writeAtomic(file, data) {
  const tmp = `${file}.tmp`;
  fs.writeFileSync(tmp, data);
  fs.renameSync(tmp, file);
}

function deleteCharacter(id) {
  if (!ID_RE.test(String(id))) return false;
  const dir = charDir(id);
  if (!fs.existsSync(path.join(dir, 'meta.json'))) return false;
  fs.rmSync(dir, { recursive: true, force: true });
  return true;
}

// --- Video ile bağlantı ----------------------------------------------------------------------------
/**
 * Seçilen karakterleri doğrular ve render kopyalarını videonun klasörüne kopyalar.
 * @returns {object[]} cast: [{ id, name, description, tags, poses: [{ id, name, width, height }] }]
 */
function snapshotForProject(ids, projectDir) {
  if (ids == null) return [];
  if (!Array.isArray(ids)) throw new CharacterError(400, 'Karakter listesi geçersiz.', 'CHARACTERS_INVALID');
  const unique = [...new Set(ids.map(String))];
  if (unique.length > MAX_PER_VIDEO) throw new CharacterError(400, `Bir videoda en fazla ${MAX_PER_VIDEO} karakter seçilebilir.`, 'CHARACTERS_TOO_MANY');
  const metas = unique.map((id) => {
    const m = readMeta(id);
    if (!m) throw new CharacterError(400, 'Seçilen karakterlerden biri bulunamadı (silinmiş olabilir). Karakter seçimini yenileyin.', 'CHARACTER_NOT_FOUND');
    return m;
  });
  const cast = [];
  for (const m of metas) {
    const dest = path.join(projectDir, 'characters', m.id);
    fs.mkdirSync(dest, { recursive: true });
    for (const p of m.poses) {
      fs.copyFileSync(path.join(charDir(m.id), p.render), path.join(dest, `${p.id}.png`));
      if (p.talk) fs.copyFileSync(path.join(charDir(m.id), p.talk.render), path.join(dest, `${p.id}.talk.png`));
    }
    const entry = {
      id: m.id, name: m.name, description: m.description, tags: m.tags,
      poses: m.poses.map((p) => ({ id: p.id, name: p.name, width: p.renderWidth, height: p.renderHeight, ...(p.talk ? { talk: true } : {}) })),
    };
    writeAtomic(path.join(dest, 'cast.json'), JSON.stringify(entry, null, 2));
    cast.push(entry);
  }
  return cast;
}

// Senaryo istemi için: karakterlerin adları, açıklamaları ve poz kimlikleri
function promptCast(cast) {
  return (cast || []).map((c) => ({ id: c.id, name: c.name, description: c.description, poses: c.poses.map((p) => ({ id: p.id, name: p.name })) }));
}

function cleanSceneManken(v) {
  const list = Array.isArray(v) ? v : v && typeof v === 'object' ? [v] : [];
  return list.filter((m) => m && typeof m === 'object').slice(0, MAX_PER_VIDEO)
    .map((m) => ({ id: String(m.id == null ? '' : m.id).trim().slice(0, 40), pose: String(m.pose == null ? '' : m.pose).trim().slice(0, 40) }))
    .filter((m) => m.id && m.pose);
}

/**
 * Senaryoya seçilen karakterleri yazar: script.character_ids ve her sahnenin "manken" listesi
 * ([{ id, pose }]: o sahnede görünen karakter(ler) ve pozları). LLM'in yazdığı geçerli değer kalır; geçersiz ya da
 * eksikse sırayla yedeklerden (aynı sıradaki sahne) alınır, o da yoksa her karakter ilk pozuyla görünür.
 * Pozlar yalnızca karakterin kendi pozlarından olabilir. Karakter seçilmemişse senaryo aynen döner.
 */
function applyToScript(script, cast, fallbacks = []) {
  if (!cast || !cast.length) return script;
  const byId = new Map(cast.map((c) => [c.id, c]));
  const valid = (list) => {
    const seen = new Set();
    const out = [];
    for (const m of cleanSceneManken(list)) {
      const c = byId.get(m.id);
      if (!c || seen.has(m.id)) continue;
      const pose = c.poses.find((p) => p.id === m.pose) || c.poses.find((p) => p.name.toLocaleLowerCase('tr') === m.pose.toLocaleLowerCase('tr'));
      if (!pose) continue;
      seen.add(m.id);
      out.push({ id: c.id, pose: pose.id });
    }
    return out;
  };
  const scenes = script.scenes.map((sc, i) => {
    let m = valid(sc.manken);
    for (const fb of fallbacks) {
      if (m.length) break;
      const other = fb && fb.scenes && fb.scenes[i];
      if (other) m = valid(other.manken);
    }
    if (!m.length) m = cast.map((c) => ({ id: c.id, pose: c.poses[0].id }));
    return { ...sc, manken: m };
  });
  return { ...script, character_ids: cast.map((c) => c.id), scenes };
}

function readProjectCast(projectDir, ids) {
  const out = [];
  for (const id of ids || []) {
    if (!ID_RE.test(String(id))) continue;
    try {
      out.push(JSON.parse(fs.readFileSync(path.join(projectDir, 'characters', id, 'cast.json'), 'utf8')));
    } catch { /* kopya yoksa karakter çizilmez */ }
  }
  return out;
}

/**
 * Remotion'a giden karakter bilgisi: yalnızca senaryoda kullanılan pozlar, videonun klasöründeki kopyalardan
 * PNG veri adresi olarak. { order: [id], byId: { [id]: { name, poses: { [poseId]: { src, width, height } } } } }
 */
function renderProps(projectDir, script) {
  const ids = (script && script.character_ids) || [];
  if (!ids.length) return null;
  const cast = readProjectCast(projectDir, ids);
  if (!cast.length) return null;
  const used = new Set();
  for (const sc of script.scenes || []) for (const m of sc.manken || []) used.add(`${m.id}/${m.pose}`);
  const byId = {};
  for (const c of cast) {
    const poses = {};
    for (const p of c.poses) {
      if (!used.has(`${c.id}/${p.id}`)) continue;
      const file = path.join(projectDir, 'characters', c.id, `${p.id}.png`);
      if (!fs.existsSync(file)) continue;
      poses[p.id] = { src: `data:image/png;base64,${fs.readFileSync(file).toString('base64')}`, width: p.width, height: p.height };
      // ağzı açık hâli (varsa): konuşurken bu görselle yer değiştirir
      const talk = path.join(projectDir, 'characters', c.id, `${p.id}.talk.png`);
      if (p.talk && fs.existsSync(talk)) poses[p.id].talkSrc = `data:image/png;base64,${fs.readFileSync(talk).toString('base64')}`;
    }
    byId[c.id] = { name: c.name, poses };
  }
  return { order: cast.map((c) => c.id), byId };
}

/**
 * 3B (Blender) için: karakter görselleri yalnızca kameraya dönük DÜZ DÜZLEM olarak yerleşir (ağız ve el
 * animasyonu yok). Asset kimliği "manken-<id>", dosya videonun klasöründeki kopya.
 */
function blenderAssets(projectDir, script) {
  const ids = (script && script.character_ids) || [];
  const cast = readProjectCast(projectDir, ids);
  const out = {};
  for (const c of cast) {
    const pose = c.poses[0];
    const file = path.join(projectDir, 'characters', c.id, `${pose.id}.png`);
    if (!fs.existsSync(file)) continue;
    out[`manken-${c.id}`] = { id: `manken-${c.id}`, label: c.name, kind: 'plane', file, aspect: pose.width / pose.height, height: 1.75, poses: Object.fromEntries(c.poses.map((p) => [p.id, { file: path.join(projectDir, 'characters', c.id, `${p.id}.png`), aspect: p.width / p.height }])) };
  }
  return out;
}

// --- Uçlar -----------------------------------------------------------------------------------------
function registerCharacterRoutes(app, deps = {}) {
  const processImage = deps.processImage || defaultProcess;
  const isAdmin = deps.isAdmin || (() => false);
  const uploads = new Map(); // yükleme kimliği -> { user, file, info, at }
  const rm = (f) => fs.rmSync(f, { force: true });
  fs.mkdirSync(uploadsDir(), { recursive: true });
  for (const f of fs.readdirSync(uploadsDir())) rm(path.join(uploadsDir(), f)); // önceki çalışmadan kalan yarım yüklemeler
  const sweep = setInterval(() => {
    const old = Date.now() - 30 * 60_000;
    for (const [k, u] of uploads) if (u.at < old) { rm(u.file); uploads.delete(k); }
  }, 60_000);
  sweep.unref();

  const fail = (res, e) => {
    if (e instanceof CharacterError) return res.status(e.status || 400).json({ error: e.message, code: e.code });
    if (e instanceof ImageError) return res.status(IMAGE_STATUS[e.code] || 422).json({ error: e.message, code: e.code });
    console.error('[mankenler]', e.stack || e.message);
    return res.status(500).json({ error: 'Karakter kaydedilemedi. Lütfen tekrar deneyin.', code: 'CHARACTER_SAVE_FAILED' });
  };

  // 1) Poz görseli: ham gövde. Onay başlığı olmadan gövde okunmaz.
  app.post('/api/characters/uploads', (req, res) => {
    if (req.get('x-consent') !== 'yes') return res.status(400).json({ error: 'Yüklemeden önce onay kutusunu işaretleyin: görsel çizilmiş ya da üretilmiş bir karakter olmalı, gerçek bir insanın fotoğrafı değil.', code: 'CONSENT_REQUIRED' });
    const ext = String(req.get('x-file-ext') || '').toLowerCase().replace(/^\./, '');
    if (!ALLOWED_EXT.includes(ext)) return res.status(415).json({ error: 'Desteklenmeyen dosya türü. Yalnızca PNG, JPG ve WEBP kabul edilir.', code: 'IMAGE_UNSUPPORTED' });
    const limit = MAX_BYTES();
    const tooBig = { error: `Dosya çok büyük. En fazla ${limit / 1048576} MB yükleyebilirsiniz.`, code: 'IMAGE_TOO_LARGE' };
    // Çok büyük gövde: yanıt hemen verilir, gövde okunmadan atılır (bağlantı kesilmez; istemci yanıtı okuyabilsin)
    if (Number(req.get('content-length')) > limit) {
      req.resume();
      return res.status(413).json(tooBig);
    }
    const chunks = [];
    let size = 0;
    let done = false;
    req.on('data', (c) => {
      if (done) return;
      size += c.length;
      if (size > limit) {
        done = true;
        chunks.length = 0;
        res.status(413).json(tooBig);
        return;
      }
      chunks.push(c);
    });
    req.on('aborted', () => { done = true; });
    req.on('end', () => {
      if (done) return;
      done = true;
      const buf = Buffer.concat(chunks);
      let info;
      try {
        info = inspectImage(buf, { ext, minSide: MIN_SIDE });
      } catch (e) {
        return fail(res, e);
      }
      // İşleme denemesi: resvg / tarayıcı da çözemiyorsa dosya bozuk sayılır, kayıt yapılmaz
      Promise.resolve(processImage(buf, info, null)).then((p) => {
        const id = newId(8);
        const file = path.join(uploadsDir(), `${id}.${EXT[info.format]}`);
        fs.writeFileSync(file, buf);
        uploads.set(id, { user: req.session.user, file, info: { ...info, bytes: buf.length, transparent: p.transparent }, at: Date.now() });
        res.json({ uploadId: id, format: info.format, width: info.width, height: info.height, bytes: buf.length, transparent: p.transparent, warning: p.transparent ? null : 'Görselin arka planı saydam değil. Karakteri kırparak arka planı azaltabilirsiniz; arka plan otomatik silinmez.' });
      }).catch((e) => fail(res, e));
    });
  });

  // 2) Kayıt: ad (zorunlu), etiketler, açıklama, 1-4 poz (yükleme kimliği + isteğe bağlı ad ve kırpma), onay (zorunlu)
  app.post('/api/characters', async (req, res) => {
    const b = req.body || {};
    try {
      if (b.consent !== true) throw new CharacterError(400, 'Kaydetmek için onay kutusunu işaretleyin: görsel çizilmiş ya da üretilmiş bir karakter olmalı, gerçek bir insanın fotoğrafı değil.', 'CONSENT_REQUIRED');
      const name = clean(b.name, 40);
      if (!name) throw new CharacterError(400, 'Karakter adı zorunlu.', 'NAME_REQUIRED');
      const poses = Array.isArray(b.poses) ? b.poses : [];
      if (!poses.length) throw new CharacterError(400, 'En az bir poz görseli ekleyin.', 'POSE_REQUIRED');
      if (poses.length > MAX_POSES) throw new CharacterError(400, `En fazla ${MAX_POSES} poz görseli ekleyebilirsiniz.`, 'POSES_TOO_MANY');
      const picked = poses.map((p, i) => {
        const up = p && UPLOAD_RE.test(String(p.uploadId)) ? uploads.get(String(p.uploadId)) : null;
        if (!up || up.user !== req.session.user || !fs.existsSync(up.file)) throw new CharacterError(400, `${i + 1}. poz görseli bulunamadı ya da süresi doldu. Görseli yeniden yükleyin.`, 'UPLOAD_NOT_FOUND');
        let talk = null;
        if (p.talkUploadId != null && p.talkUploadId !== '') {
          talk = UPLOAD_RE.test(String(p.talkUploadId)) ? uploads.get(String(p.talkUploadId)) : null;
          if (!talk || talk.user !== req.session.user || !fs.existsSync(talk.file)) throw new CharacterError(400, `${i + 1}. pozun ağzı açık görseli bulunamadı ya da süresi doldu. Görseli yeniden yükleyin.`, 'UPLOAD_NOT_FOUND');
          // Aynı boyut zorunlu: iki görsel üst üste konur, ağız dışında her şey aynı yerde kalmalı
          if (talk.info.width !== up.info.width || talk.info.height !== up.info.height) {
            throw new CharacterError(422, `${i + 1}. pozun ağzı açık görseli poz görseliyle aynı boyutta olmalı (${up.info.width}×${up.info.height} px; yüklenen ${talk.info.width}×${talk.info.height} px).`, 'TALK_SIZE_MISMATCH');
          }
        }
        return { up, talk, name: clean(p.name, 30) || `Poz ${i + 1}`, crop: cleanCrop(p.crop, up.info) };
      });
      const allIds = poses.flatMap((p) => [String(p.uploadId), ...(p.talkUploadId ? [String(p.talkUploadId)] : [])]);
      if (new Set(allIds).size !== allIds.length) throw new CharacterError(400, 'Aynı görsel iki kez eklenmiş.', 'POSE_DUPLICATE');
      const id = newId(6);
      const dir = charDir(id);
      fs.mkdirSync(dir, { recursive: true });
      try {
        const metaPoses = [];
        for (const [i, p] of picked.entries()) {
          const pid = `p${i + 1}`;
          const buf = fs.readFileSync(p.up.file);
          const out = await processImage(buf, p.up.info, p.crop);
          const file = `pose-${i + 1}.${EXT[p.up.info.format]}`;
          fs.copyFileSync(p.up.file, path.join(dir, file)); // yüklenen dosya bayt bayt aynı
          fs.writeFileSync(path.join(dir, `pose-${i + 1}.render.png`), out.render);
          fs.writeFileSync(path.join(dir, `pose-${i + 1}.thumb.png`), out.thumb);
          metaPoses.push({
            id: pid, name: p.name, file, format: p.up.info.format, width: p.up.info.width, height: p.up.info.height, bytes: p.up.info.bytes,
            sha256: crypto.createHash('sha256').update(buf).digest('hex'), transparent: out.transparent, crop: p.crop,
            render: `pose-${i + 1}.render.png`, renderWidth: out.renderWidth, renderHeight: out.renderHeight, thumb: `pose-${i + 1}.thumb.png`,
          });
          if (p.talk) {
            const tbuf = fs.readFileSync(p.talk.file);
            const tout = await processImage(tbuf, p.talk.info, p.crop); // aynı kırpma: iki görsel tam üst üste gelir
            const tfile = `pose-${i + 1}.talk.${EXT[p.talk.info.format]}`;
            fs.copyFileSync(p.talk.file, path.join(dir, tfile));
            fs.writeFileSync(path.join(dir, `pose-${i + 1}.talk.render.png`), tout.render);
            metaPoses[metaPoses.length - 1].talk = {
              file: tfile, format: p.talk.info.format, width: p.talk.info.width, height: p.talk.info.height, bytes: p.talk.info.bytes,
              sha256: crypto.createHash('sha256').update(tbuf).digest('hex'), render: `pose-${i + 1}.talk.render.png`,
            };
          }
        }
        fs.copyFileSync(path.join(dir, metaPoses[0].thumb), path.join(dir, 'preview.png'));
        const meta = {
          id, name, tags: cleanTags(b.tags), description: clean(b.description, 300), poses: metaPoses,
          created_at: new Date().toISOString(), created_by: req.session.user,
          consent: { confirmed: true, text: 'Bu görsel çizilmiş ya da üretilmiş bir karakterdir, gerçek bir insanın fotoğrafı değildir.', at: new Date().toISOString() },
        };
        writeAtomic(path.join(dir, 'meta.json'), JSON.stringify(meta, null, 2));
        for (const p of picked) { rm(p.up.file); if (p.talk) rm(p.talk.file); }
        for (const id of allIds) uploads.delete(id);
        res.status(201).json({ character: publicView(meta) });
      } catch (e) {
        fs.rmSync(dir, { recursive: true, force: true }); // yarım kayıt bırakılmaz
        throw e;
      }
    } catch (e) {
      fail(res, e);
    }
  });

  app.get('/api/characters', (req, res) => res.json({ characters: listCharacters().map(publicView), tagSuggestions: TAG_SUGGESTIONS, limits: { maxPoses: MAX_POSES, maxMb: MAX_BYTES() / 1048576, minSide: MIN_SIDE, perVideo: MAX_PER_VIDEO } }));

  app.get('/api/characters/:id', (req, res) => {
    const m = readMeta(req.params.id);
    if (!m) return res.status(404).json({ error: 'Karakter bulunamadı.', code: 'CHARACTER_NOT_FOUND' });
    res.json({ character: publicView(m) });
  });

  const sendPng = (res, file) => {
    if (!fs.existsSync(file)) return res.status(404).json({ error: 'Bulunamadı.', code: 'NOT_FOUND' });
    res.set('Cache-Control', 'private, max-age=3600');
    res.type('png').sendFile(file);
  };
  app.get('/api/characters/:id/preview', (req, res) => {
    const m = readMeta(req.params.id);
    if (!m) return res.status(404).json({ error: 'Karakter bulunamadı.', code: 'CHARACTER_NOT_FOUND' });
    sendPng(res, path.join(charDir(m.id), 'preview.png'));
  });
  app.get('/api/characters/:id/poses/:pose/thumb', (req, res) => {
    const m = readMeta(req.params.id);
    const p = m && POSE_RE.test(req.params.pose) ? m.poses.find((x) => x.id === req.params.pose) : null;
    if (!p) return res.status(404).json({ error: 'Poz bulunamadı.', code: 'NOT_FOUND' });
    sendPng(res, path.join(charDir(m.id), p.thumb));
  });

  // Silme: karakter kütüphaneden kalkar; onu kullanan videolar kendi kopyalarıyla aynen kalır.
  app.delete('/api/characters/:id', (req, res) => {
    const m = readMeta(req.params.id);
    if (!m) return res.status(404).json({ error: 'Karakter bulunamadı.', code: 'CHARACTER_NOT_FOUND' });
    if (m.created_by && m.created_by !== req.session.user && !isAdmin(req.session.user)) {
      return res.status(403).json({ error: 'Bu karakteri yalnızca ekleyen kişi ya da yönetici silebilir.', code: 'CHARACTER_FORBIDDEN' });
    }
    deleteCharacter(m.id);
    res.json({ ok: true });
  });
}

module.exports = {
  registerCharacterRoutes, listCharacters, readMeta, deleteCharacter, snapshotForProject, promptCast, applyToScript, cleanSceneManken,
  renderProps, blenderAssets, readProjectCast, defaultProcess, renderRegion, alphaStats, CharacterError,
  root, MAX_POSES, MAX_PER_VIDEO, MIN_SIDE, TAG_SUGGESTIONS,
};
