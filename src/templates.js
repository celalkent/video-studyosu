// Anlatım şablonları (docs/belgesel-plani.md, Aşama 1): bir referans videonun anlatım TARZI (yapı, tempo, grafik
// dili, sunucu kullanımı). Görünüşten bağımsızdır; her konuda yeniden kurulur. "klasik" = şablonsuz eski yol.
// Şablonlar formats/*.json dosyalarındadır (schema: narrative-template/1).
const fs = require('fs');
const path = require('path');

const SCHEMA = 'narrative-template/1';
const DEFAULT_TEMPLATE = 'klasik';
const ID = /^[a-z][a-z0-9-]{1,30}$/;
const isText = (v, max = 400) => typeof v === 'string' && v.trim().length > 0 && v.length <= max;

const templatesRoot = () => path.resolve(process.env.FORMATS_DIR || path.join(__dirname, '..', 'formats'));

// Geçersiz şablon açık bir hatayla reddedilir (yükleyici onu atlar ve uyarır)
function validateTemplate(t) {
  if (!t || typeof t !== 'object') throw new Error('şablon bir nesne olmalı');
  if (t.schema !== SCHEMA) throw new Error(`schema "${SCHEMA}" olmalı`);
  if (!ID.test(String(t.id)) || t.id === DEFAULT_TEMPLATE) throw new Error('"id" geçersiz (küçük harf, tire; "klasik" ayrılmış)');
  if (!isText(t.name, 60)) throw new Error('"name" eksik');
  if (!isText(t.description)) throw new Error('"description" eksik');
  if (!Array.isArray(t.structure) || t.structure.length < 2) throw new Error('"structure" en az 2 adım olmalı');
  for (const s of t.structure) if (!s || !ID.test(String(s.step).replace(/_/g, '-')) || !isText(s.purpose)) throw new Error('"structure" adımı geçersiz (step + purpose)');
  if (!t.dossiers || typeof t.dossiers !== 'object') throw new Error('"dossiers" (süre → dosya sayısı) eksik');
  for (const [d, n] of Object.entries(t.dossiers)) if (!(Number(d) > 0) || !(Number.isInteger(n) && n >= 1 && n <= 8)) throw new Error('"dossiers" değerleri geçersiz');
  const sh = t.pacing && t.pacing.shot_seconds;
  if (!Array.isArray(sh) || sh.length !== 2 || !(sh[0] > 0 && sh[1] >= sh[0] && sh[1] <= 30)) throw new Error('"pacing.shot_seconds" [en az, en çok] olmalı');
  if (!Array.isArray(t.graphics)) throw new Error('"graphics" bir liste olmalı');
  for (const g of t.graphics) if (!g || !isText(g.function, 40) || !isText(g.use)) throw new Error('"graphics" ögesi geçersiz (function + use)');
  if (t.rules != null && (!Array.isArray(t.rules) || !t.rules.every((r) => isText(r)))) throw new Error('"rules" metin listesi olmalı');
  return t;
}

let cache = null;
function loadTemplates(dir = templatesRoot(), log = console) {
  const out = [];
  let files = [];
  try { files = fs.readdirSync(dir).filter((f) => f.endsWith('.json')).sort(); } catch { return out; }
  for (const f of files) {
    try {
      out.push(validateTemplate(JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'))));
    } catch (e) {
      log.warn?.(`[şablon] ${f} atlandı: ${e.message}`);
    }
  }
  return out;
}
const templates = () => (cache || (cache = loadTemplates()));
const resetTemplateCache = () => { cache = null; };
const findTemplate = (id) => (id && id !== DEFAULT_TEMPLATE ? templates().find((t) => t.id === id) || null : null);
const normalizeTemplateId = (id) => (findTemplate(id) ? id : DEFAULT_TEMPLATE);

// Süreye göre dosya sayısı: tam eşleşme yoksa en yakın süre
function dossierCount(t, duration) {
  const entries = Object.entries(t.dossiers).map(([d, n]) => [Number(d), n]).sort((a, b) => a[0] - b[0]);
  let best = entries[0];
  for (const e of entries) if (Math.abs(e[0] - duration) < Math.abs(best[0] - duration)) best = e;
  return best[1];
}

// Senarist istemine eklenen bölüm: yapı, dosya sayısı, tempo, grafik işlevleri ve içerik kuralları.
// Görünüm (renk, mekân, sunucunun kıyafeti) burada belirlenmez: konuya göre seçilir (Aşama 2-3).
function templatePrompt(t, { duration } = {}) {
  if (!t) return null;
  const n = dossierCount(t, duration);
  const step = (s) => `- ${s.step.replace(/_/g, ' ')}${s.repeat ? ` (×${n})` : ''}${s.between ? ` (her ${s.between.replace(/_/g, ' ')} arasında)` : ''}: ${s.purpose}`;
  return [
    '',
    `ANLATIM ŞABLONU: "${t.name}". ${t.description}`,
    'Bu şablonun TARZINI kullan, konuyu bu yapıya göre yeniden kur (şablon bir referans videodan alındı; o videonun konusunu ya da cümlelerini kopyalama).',
    `- Konuyu ${n} numaralı "dosya"ya böl: konunun ${n} ayrı olayı, örneği ya da gizemi. Dosyalar konuya göre seçilir (soygunsa soygunlar, uzaysa uzay gizemleri, icatsa icatlar).`,
    'YAPI (bu sırayla):',
    ...t.structure.map(step),
    `- Tempo: her sahne yaklaşık ${t.pacing.shot_seconds[0]}-${t.pacing.shot_seconds[1]} saniyelik bir çekim${t.pacing.opening_faster ? '; açılış daha hızlı' : ''}.`,
    t.host && t.host.use ? `- Sunucu (ekranda görünen sabit anlatıcı) şu anlarda konuşur: ${t.host.moments.map((m) => m.replace(/_/g, ' ')).join(', ')}. Diğer sahnelerde anlatıcı görünmez, olay anlatılır.` : null,
    t.captions && t.captions.date_place ? '- Her dosyanın ilk sahnesinde tarih ve yer net söylensin (ekrana altyazı olarak yazılacak).' : null,
    'Grafik dili (uygun sahnede anlatım bu işlevlerden birini destekleyecek bir bilgi versin):',
    ...t.graphics.map((g) => `- ${g.function.replace(/_/g, ' ')}: ${g.use}`),
    ...(t.rules && t.rules.length ? ['İÇERİK KURALLARI:', ...t.rules.map((r) => `- ${r}`)] : []),
  ].filter((l) => l !== null).join('\n');
}

// Panel için kısa liste (klasik her zaman ilk)
const templateList = () => [{ id: DEFAULT_TEMPLATE, name: 'Klasik eğitici', description: 'Tek konulu, akıcı eğitici anlatım (şablonsuz).' },
  ...templates().map((t) => ({ id: t.id, name: t.name, description: t.description }))];

module.exports = { SCHEMA, DEFAULT_TEMPLATE, validateTemplate, loadTemplates, templates, findTemplate, normalizeTemplateId, dossierCount, templatePrompt, templateList, resetTemplateCache };
