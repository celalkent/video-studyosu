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

test('uyarlama: grafik, bölüm ve altyazı temizlenir; bilinmeyen/eksik olan atılır', () => {
  assert.deepStrictEqual(T.cleanGraphic({ function: 'tutar', value: '20.000.000', unit: 'TL' }), { function: 'tutar', value: 20000000, unit: 'TL' });
  assert.strictEqual(T.cleanGraphic({ function: 'uydurma' }), null);
  assert.strictEqual(T.cleanGraphic({ function: 'kiyas', left: { label: 'A', value: '1' } }), null);
  assert.strictEqual(T.cleanGraphic({ function: 'kisiler', count: 40 }), null);
  const s = T.cleanSceneTemplate({ segment: 'dosya', dossier: 2, caption: { date: '1977', place: '' }, graphic: { function: 'zaman', label: '72 SANİYE' } });
  assert.deepStrictEqual(s, { segment: 'dosya', dossier: 2, graphic: { function: 'zaman', label: '72 SANİYE' }, caption: { date: '1977' } });
  assert.deepStrictEqual(T.cleanSceneTemplate({ segment: 'baska', dossier: 99 }), {});
  assert.strictEqual(T.cleanAdaptation({ theme: 'pembe' }), null);
  const a = T.cleanAdaptation({ theme: 'kozmik', host: { costume: 'önlük' }, dossiers: [{ title: 'Wow!' }, { nope: 1 }], lesson: 'sabır' });
  assert.deepStrictEqual(a, { theme: 'kozmik', host: { costume: 'önlük' }, dossiers: [{ no: 1, title: 'Wow!' }], lesson: 'SABIR' });
});

test('uyarlama: senaristten editör ve son okumadan geçip son sahnelere taşınır', async () => {
  const mk = (extra) => ({ title: 'Üç Dosya', adaptation: { theme: 'noir', host: { costume: 'trençkot', set: 'arşiv odası' }, dossiers: [{ title: 'Banka', date: '1992', place: 'İstanbul' }], lesson: 'güven' },
    scenes: Array.from({ length: 8 }, (_, i) => ({ narration: `Bu ${i + 1}. sahnede kasadaki paralar bir gece içinde iz bırakmadan kaybolur ve polis hâlâ arar.`, place: i % 2 ? 'Banka' : 'Sokak', visual: 'gece',
      segment: i === 0 ? 'kanca' : 'dosya', ...(i ? { dossier: 1 } : {}), ...(i === 1 ? { caption: { date: '1992', place: 'İstanbul' }, graphic: { function: 'tutar', value: 20000000, unit: 'TL' } } : {}), ...extra })) });
  const chat = async (m) => {
    const sys = m[0].content;
    if (/TEK TEK/.test(sys)) return '{"fixes": []}';
    if (/ANLATIM ŞABLONU/.test(sys)) { assert.match(sys, /"adaptation"/); return JSON.stringify(mk({})); }
    // editör: şablon alanlarını yazmaz
    const d = mk({}); d.adaptation = undefined; d.scenes.forEach((s) => { delete s.segment; delete s.dossier; delete s.caption; delete s.graphic; s.narration = s.narration.replace('paralar', 'altınlar'); });
    return JSON.stringify(d);
  };
  const st = await S.writeStory({ topic: 'Soygunlar', audience: 'Herkes', duration: 60, language: 'tr', sceneCount: 8, template: 'dosya' }, { chat, log: quiet });
  assert.strictEqual(st.adaptation.theme, 'noir');
  assert.strictEqual(st.adaptation.lesson, 'GÜVEN');
  assert.strictEqual(st.scenes[1].graphic.value, 20000000);
  assert.strictEqual(st.scenes[1].caption.date, '1992');
  assert.strictEqual(st.scenes[0].segment, 'kanca');
});

test('uyarlama: uzun metin kelime sınırında kısaltılır', () => {
  const c = T.cleanSceneTemplate({ caption: { place: 'Katerina Sarayı, Leningrad yakınlarındaki Puşkin' } });
  assert.strictEqual(c.caption.place, 'Katerina Sarayı, Leningrad');
});

test('görünüm paketi: tasarımda saklanır, paletin ve ışığın yerine geçer; paket yoksa eski davranış', () => {
  const { resolveDesign, PACK_IDS } = require('../remotion/theme');
  const plan = { palette: ['#ff0000', '#00ff00', '#0000ff'] };
  assert.deepStrictEqual(PACK_IDS, T.THEME_IDS, 'senaristin seçebileceği paketlerin hepsi çizilebilir');
  assert.strictEqual(normalizeDesign({ pack: 'pembe' }).pack, null);
  const old = resolveDesign({}, 'Herkes', plan);
  assert.strictEqual(old.texture, undefined);
  for (const id of PACK_IDS) {
    const d = resolveDesign({ pack: id }, 'Herkes', plan);
    assert.ok(d.texture, id);
    assert.notStrictEqual(d.theme.palette.bg, old.theme.palette.bg, `${id} kendi paletini kullanır`);
  }
  assert.ok(resolveDesign({ pack: 'noir' }, 'Herkes', plan).grain >= 0.5);
});
