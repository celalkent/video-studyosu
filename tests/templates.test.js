// Anlatım şablonları (docs/belgesel-plani.md, Aşama 1)
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const T = require('../src/templates');
const S = require('../src/script');
const { normalizeDesign } = require('../remotion/theme');

const quiet = { info() {}, warn() {} };

test('şablon: dosya belgeseli yüklenir ve doğrulanır; klasik ayrılmış', () => {
  T.resetTemplateCache();
  const d = T.findTemplate('dosya');
  assert.ok(d, 'formats/dosya-belgeseli.json');
  assert.strictEqual(d.name, 'Dosya belgeseli');
  assert.strictEqual(T.findTemplate('klasik'), null);
  assert.strictEqual(T.normalizeTemplateId('yok'), 'klasik');
  assert.strictEqual(T.normalizeTemplateId('dosya'), 'dosya');
  assert.deepStrictEqual(T.templateList().map((t) => t.id), ['klasik', 'dosya']);
  assert.throws(() => T.validateTemplate({ ...d, id: 'klasik' }), /ayrılmış/);
  assert.throws(() => T.validateTemplate({ ...d, pacing: { shot_seconds: [8, 2] } }), /shot_seconds/);
});

test('şablon: bozuk dosya atlanır, diğerleri yüklenir', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sablon-'));
  fs.writeFileSync(path.join(dir, 'a.json'), fs.readFileSync(path.join(__dirname, '..', 'formats', 'dosya-belgeseli.json')));
  fs.writeFileSync(path.join(dir, 'b.json'), '{"schema": "narrative-template/1", "id": "x"}');
  const warns = [];
  const list = T.loadTemplates(dir, { warn: (m) => warns.push(m) });
  assert.strictEqual(list.length, 1);
  assert.strictEqual(warns.length, 1);
});

test('şablon: süreye göre dosya sayısı ve istem metni', () => {
  const d = T.findTemplate('dosya');
  assert.strictEqual(T.dossierCount(d, 30), 2);
  assert.strictEqual(T.dossierCount(d, 60), 3);
  assert.strictEqual(T.dossierCount(d, 300), 5);
  assert.strictEqual(T.dossierCount(d, 240), 4, 'en yakın süre');
  const p = T.templatePrompt(d, { duration: 60 });
  assert.match(p, /3 numaralı "dosya"/);
  assert.match(p, /kopyalama/);
  assert.match(p, /Mahkûm olmamış/);
});

test('şablon: senarist istemine eklenir; klasikte eklenmez, "gerçek kişi" yasağı şablon kuralına döner', async () => {
  const prompts = [];
  const story = { title: 'T', scenes: Array.from({ length: 8 }, (_, i) => ({ narration: `Bu ${i + 1}. dosyada bir banka kasası boşaltılır ve iz bırakılmaz, polis hâlâ arar.`, place: i % 2 ? 'Banka' : 'Sokak', visual: 'gece' })) };
  const chat = async (m) => { prompts.push(m[0].content); return /TEK TEK/.test(m[0].content) ? '{"fixes": []}' : JSON.stringify(story); };
  await S.writeStory({ topic: 'Soygunlar', audience: 'Herkes', duration: 60, language: 'tr', sceneCount: 8, template: 'dosya' }, { chat, log: quiet });
  assert.match(prompts[0], /ANLATIM ŞABLONU: "Dosya belgeseli"/);
  assert.doesNotMatch(prompts[0], /Gerçek kişi, marka/);
  prompts.length = 0;
  await S.writeStory({ topic: 'Soygunlar', audience: 'Herkes', duration: 60, language: 'tr', sceneCount: 8 }, { chat, log: quiet });
  assert.doesNotMatch(prompts[0], /ANLATIM ŞABLONU/);
  assert.match(prompts[0], /Gerçek kişi, marka/);
});

test('şablon: tasarımda saklanır, geçersiz değer klasik olur', () => {
  assert.strictEqual(normalizeDesign({}).template, 'klasik');
  assert.strictEqual(normalizeDesign({ template: 'dosya' }).template, 'dosya');
  assert.strictEqual(normalizeDesign({ template: '<x>' }).template, 'klasik');
});
