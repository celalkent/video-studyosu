// Panel arayüz dili (TR/EN): sözlüklerin eksiksizliği, sihirbazın 7 adımı ve Ayarlar metinleri,
// dinamik anahtarlar, dil seçiminin kalıcılığı ve sayfa yenilenmeden değişmesi.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const ROOT = path.resolve(__dirname, '..');
const SRC = path.join(ROOT, 'web', 'src');
const tr = require(path.join(SRC, 'i18n', 'tr.json'));
const en = require(path.join(SRC, 'i18n', 'en.json'));
const get = (dict, key) => key.split('.').reduce((o, k) => (o && typeof o === 'object' ? o[k] : undefined), dict);

const STEPS = ['topic', 'audience', 'style', 'format', 'duration', 'voice', 'create'];

test('eksik çeviri yok (anahtar eşliği, kodda kullanılan her anahtar, boş değer)', async () => {
  const { checkI18n, formatReport } = await import(pathToFileURL(path.join(ROOT, 'web', 'scripts', 'i18n-check.mjs')).href);
  const r = checkI18n();
  assert.strictEqual(r.total, 0, formatReport(r));
  assert.ok(r.used > 500, `kodda yalnızca ${r.used} anahtar bulundu`);
});

test('sihirbazın 7 adımı iki dilde de tam', () => {
  assert.strictEqual(get(tr, 'step.topic'), 'Konu');
  assert.strictEqual(get(tr, 'step.voice'), 'Ses stüdyosu');
  for (const id of STEPS) {
    for (const [name, d] of [['tr', tr], ['en', en]]) {
      assert.ok(get(d, `step.${id}`), `${name}: step.${id}`);
      assert.ok(get(d, `stepNav.${id}`), `${name}: stepNav.${id}`);
    }
  }
  // "Format" iki dilde aynı yazılır; diğer adım başlıkları farklı olmalı
  for (const id of STEPS.filter((x) => x !== 'format')) assert.notStrictEqual(get(tr, `step.${id}`), get(en, `step.${id}`), `step.${id} çevrilmemiş görünüyor`);
  // her adımın kendi bölümü
  for (const ns of ['topic', 'audience', 'style', 'formatStep', 'durationStep', 'voiceStep', 'summary']) {
    assert.ok(Object.keys(tr[ns] || {}).length > 0 && Object.keys(en[ns] || {}).length > 0, ns);
  }
});

test('Ayarlar sayfası ve kartları iki dilde de tam', () => {
  for (const ns of ['settings', 'ai', 'blender']) {
    const flat = (o, p = '') => Object.entries(o).flatMap(([k, v]) => (v && typeof v === 'object' ? flat(v, `${p}${k}.`) : [`${p}${k}`]));
    const keys = flat(tr[ns]);
    assert.ok(keys.length > 10, ns);
    assert.deepStrictEqual(flat(en[ns]).sort(), keys.sort(), `${ns}: TR ve EN anahtarları farklı`);
    for (const k of keys) assert.ok(String(get(en, `${ns}.${k}`)).trim(), `${ns}.${k} boş`);
  }
  assert.ok(get(tr, 'settings.uiLanguage') && get(en, 'settings.uiLanguage'));
});

test('dinamik anahtarların hepsi tanımlı', () => {
  const dynamic = [
    ...['recent', 'oldest', 'title'].map((k) => `videos.sort_${k}`),
    ...[1, 2, 3, 4, 5, 6].map((i) => `revision.chip${i}`),
    ...['PREVIEW', 'STANDARD', 'CINEMATIC'].map((k) => `blender.preset.${k}`),
    ...['queued', 'running', 'done', 'failed', 'cancelled'].map((k) => `blender.status.${k}`),
    ...['upload', 'cuts', 'colors', 'describe'].map((k) => `styleStudio.stage.${k}`),
    ...['upload', 'link', 'manual'].map((k) => `styleStudio.source.${k}`),
    ...['low', 'medium', 'high'].map((k) => `styleStudio.motion.${k}`),
    ...['art_style', 'mood', 'composition', 'character_style', 'motion_style'].map((k) => `styleStudio.field.${k}`),
  ];
  for (const k of dynamic) {
    assert.strictEqual(typeof get(tr, k), 'string', `tr: ${k}`);
    assert.strictEqual(typeof get(en, k), 'string', `en: ${k}`);
  }
  // sunucunun gönderdiği her hata kodunun karşılığı var
  const codes = [...fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8').matchAll(/code: '([A-Z_]+)'/g)].map((m) => m[1]);
  assert.ok(codes.length >= 15, 'server.js hata kodları bulunamadı');
  for (const c of new Set(codes)) {
    assert.ok(get(tr, `apiError.${c}`) && get(en, `apiError.${c}`), `apiError.${c}`);
  }
});

// i18n modülünü gerçek haliyle (zustand + JSON) paketleyip tarayıcı benzeri ortamda çalıştırır.
async function loadI18n({ saved, browserLang }) {
  const esbuild = require('esbuild');
  const out = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'i18n-test-')), 'i18n.cjs');
  await esbuild.build({ entryPoints: [path.join(SRC, 'i18n', 'index.js')], bundle: true, format: 'cjs', platform: 'node', outfile: out, logLevel: 'silent' });
  const store = new Map(saved ? [['studio-lang', saved]] : []);
  global.localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)) };
  global.document = { documentElement: { lang: '' } };
  Object.defineProperty(global, 'navigator', { value: { language: browserLang, languages: [browserLang] }, configurable: true });
  delete require.cache[out];
  return { mod: require(out), store };
}

test('ilk açılış tarayıcı diline göre; seçim kalıcı; yenilemeden değişir', async () => {
  let { mod } = await loadI18n({ browserLang: 'tr-TR' });
  assert.strictEqual(mod.useLang.getState().lang, 'tr');
  assert.strictEqual(mod.t('step.topic'), 'Konu');

  ({ mod } = await loadI18n({ browserLang: 'de-DE' }));
  assert.strictEqual(mod.useLang.getState().lang, 'en');
  assert.strictEqual(mod.t('step.topic'), get(en, 'step.topic'));

  // dil değişince aynı modül (sayfa yenilenmeden) yeni metni verir, abonelere haber verilir ve seçim saklanır
  const r = await loadI18n({ browserLang: 'tr-TR' });
  let notified = 0;
  r.mod.useLang.subscribe(() => { notified++; });
  r.mod.useLang.getState().setLang('en');
  assert.strictEqual(notified, 1);
  assert.strictEqual(r.mod.t('step.topic'), get(en, 'step.topic'));
  assert.strictEqual(global.document.documentElement.lang, 'en');
  assert.strictEqual(r.store.get('studio-lang'), 'en');

  // "yenileme": tarayıcı Türkçe olsa da saklanan seçim kazanır
  ({ mod } = await loadI18n({ saved: r.store.get('studio-lang'), browserLang: 'tr-TR' }));
  assert.strictEqual(mod.useLang.getState().lang, 'en');

  // geçersiz dil yok sayılır; yer tutucular dolar; eksik anahtar anahtarın kendisine düşer
  mod.useLang.getState().setLang('fr');
  assert.strictEqual(mod.useLang.getState().lang, 'en');
  assert.strictEqual(mod.t('scene.nth', { n: 3 }), 'Scene 3');
  assert.strictEqual(mod.t('no.such.key'), 'no.such.key');
});

test('tarih, sayı ve süre Intl ile dile göre biçimlenir', async () => {
  const { mod } = await loadI18n({ saved: 'tr', browserLang: 'tr-TR' });
  const trPct = mod.fmtPercent(42);
  const trNum = mod.fmtNumber(1234.5);
  mod.useLang.getState().setLang('en');
  assert.strictEqual(mod.fmtNumber(1234.5), '1,234.5');
  assert.strictEqual(trNum, '1.234,5');
  assert.notStrictEqual(trPct, mod.fmtPercent(42));
  assert.match(mod.fmtDate('2026-03-05T10:00:00Z', { month: 'long' }), /March/);
});

test('klasik panel (/klasik/) çeviri sistemine bağlanmadı', () => {
  const dir = path.join(ROOT, 'public');
  const files = fs.existsSync(dir) ? fs.readdirSync(dir, { recursive: true }).map(String) : [];
  for (const f of files.filter((x) => /\.(html|js)$/.test(x))) {
    const text = fs.readFileSync(path.join(dir, f), 'utf8');
    assert.ok(!/studio-lang|i18n\/(tr|en)\.json/.test(text), `${f} çeviri sistemine bağlanmış`);
  }
});
