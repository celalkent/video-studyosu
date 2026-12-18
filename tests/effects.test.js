// Otomatik efektler: kurallar, yapay zekâ doğrulaması, yoğunluk sınırları, kelimeye zamanlama.
const test = require('node:test');
const assert = require('node:assert');
const E = require('../remotion/effects');
const { SYNTH_TAGS } = require('../server/audio/sfx');

const S = (text, loc = 'doga-orman') => ({ text, location: { id: loc } });

test('efektler: ses kataloğu üretilebilen seslerle aynı', () => {
  assert.deepStrictEqual([...E.SFX_EVENTS, ...E.SFX_TEXTURES].sort(), [...SYNTH_TAGS].sort());
  for (const [k, d] of Object.entries(E.EFFECTS)) if (d.sfx) assert.ok(E.isSfx(d.sfx), `${k} → ${d.sfx}`);
  for (const s of Object.values(E.ICONS)) assert.ok(E.isSfx(s));
});

test('efektler: kurallar metinden efekt çıkarır (kelime dizini, sayı, soru, mekân geçişi)', () => {
  const scenes = [
    S('Yağmur yağınca topraktaki solucanlar neden yüzeye çıkar?'),
    S('Bir solucan günde 300 gram toprak işleyebilir.'),
    S('Uzayda yıldızlar milyarlarca yıl boyunca parlar.', 'uzay-istasyon'),
    S('Bu buluş 1969 yılında yapıldı.', 'uzay-istasyon'),
  ];
  const r = E.ruleCues(scenes);
  const at = (i, eff) => r.find((c) => c.scene === i && c.effect === eff);
  assert.strictEqual(at(0, 'rain').word, 0);
  assert.strictEqual(at(0, 'icon').icon, 'question');
  assert.deepStrictEqual([at(1, 'counter').value, at(1, 'counter').word], [300, 3]);
  assert.ok(at(2, 'stars'));
  assert.ok(at(2, 'swipe') && at(2, 'swipe').transition, 'mekân değişince geçiş');
  assert.ok(!at(3, 'swipe'), 'aynı mekânda geçiş yok');
  assert.ok(!at(3, 'counter'), 'yıl sayaç olmaz');
  assert.strictEqual(at(3, 'icon').icon, 'idea');
  assert.deepStrictEqual(E.findNumber('Nüfusun %70 kadarı'), { index: 1, value: 70, prefix: '%', suffix: '' });
  assert.strictEqual(E.findNumber('Yaklaşık 3 milyon kişi'), null, '10 altı sayılar atlanır');
  assert.strictEqual(E.findNumber('Yaklaşık 30 milyon kişi').suffix, 'milyon');
});

test('efektler: yapay zekâ önerileri doğrulanır', () => {
  const scenes = [S('Fotosentez bitkilerin besin üretmesidir.'), S('Klorofil ışığı yakalar.')];
  const c = E.cleanAiCues([
    { scene: 1, effect: 'word_pop', word: 'Fotosentez', text: 'Fotosentez' },
    { scene: 2, effect: 'icon', icon: 'idea', word: 'ışığı' },
    { scene: 2, effect: 'icon', icon: 'unicorn' },
    { scene: 3, effect: 'flash' },
    { scene: 1, effect: 'lazer' },
    { scene: 1, effect: 'swipe' },
    { scene: 1, effect: 'word_pop', text: 'çok uzun bir vurgu metni burada' },
    { scene: 2, effect: 'sfx:ding', word: 'yakalar' },
    { scene: 2, effect: 'sfx:yok' },
    { scene: 1, effect: 'rain', word: 'bitkilerin' },
    { scene: 1, effect: 'counter', value: 3 },
    { scene: 2, effect: 'word_pop', text: 'Uzay Gemisi' },
    { scene: 2, effect: 'word_pop', text: 'Klorofil' },
  ], scenes);
  // yalnız vurgu efektleri; hava, sayaç ve ses kurallara bırakılır; vurgu yazısı metinde geçmeli
  assert.deepStrictEqual(c.map((x) => [x.scene, x.effect, x.word]), [[0, 'word_pop', 0], [1, 'icon', 1], [1, 'word_pop', 0]]);
});

test('efektler: yoğunluk sınırları, eşleşen ses, yetişkinde oyunbaz efekt yok', () => {
  const scenes = [S('Yağmur yağdı ve gök gürültüsü duyuldu, tebrikler!'), S('Sihir gibi bir fikir.', 'sinif-x')];
  const rules = E.ruleCues(scenes);
  assert.deepStrictEqual(E.mergeCues(rules, [], { level: 'off', sceneCount: 2 }), []);
  const az = E.mergeCues(rules, [], { level: 'az', sceneCount: 2 });
  assert.ok(az.filter((c) => c.scene === 0).length <= 1, 'az: sahne başına 1');
  assert.ok(!az.some((c) => c.effect === 'swipe'), 'az: geçiş perdesi yok');
  assert.ok(az.every((c) => !c.sfx || E.SFX_EVENTS.includes(c.sfx)), 'az: yalnız olay sesleri');
  const normal = E.mergeCues(rules, [], { level: 'normal', sceneCount: 2 });
  const rain = normal.find((c) => c.effect === 'rain');
  assert.strictEqual(rain.sfx, 'rain');
  assert.ok(normal.find((c) => c.effect === 'swipe').sfx === 'whoosh');
  assert.ok(normal.every((c, i) => c.id === `e${i + 1}`));
  const adult = E.mergeCues(rules, [], { level: 'cok', audience: 'Yetişkin', sceneCount: 2 });
  assert.ok(!adult.some((c) => E.EFFECTS[c.effect] && E.EFFECTS[c.effect].playful), 'yetişkin: konfeti/pırıltı yok');
  const cok = E.mergeCues(rules, [], { level: 'cok', sceneCount: 2 });
  assert.ok(cok.length >= normal.length);
  const ambient = cok.filter((c) => c.scene === 0 && E.EFFECTS[c.effect] && E.EFFECTS[c.effect].kind === 'ambient');
  assert.ok(ambient.length <= 1, 'sahne başına tek sürekli parçacık');
});

test('efektler: kelime anına zamanlama', () => {
  const timing = {
    scenes: [{ startFrame: 0, endFrame: 150, speechStart: 0.2 }, { startFrame: 150, endFrame: 300, speechStart: 5.2 }],
    words: [{ text: 'Yağmur', start: 0.2, end: 0.6, scene: 0 }, { text: 'yağınca', start: 0.7, end: 1.2, scene: 0 }, { text: 'Bir', start: 5.2, end: 5.4, scene: 1 }, { text: '300', start: 6, end: 6.5, scene: 1 }],
  };
  const r = E.resolveCues([
    { id: 'e1', scene: 0, effect: 'rain', word: 0, sfx: 'rain' },
    { id: 'e2', scene: 1, effect: 'counter', word: 1, value: 300, sfx: 'tick' },
    { id: 'e3', scene: 1, effect: 'swipe', word: 0, sfx: 'whoosh' },
    { id: 'e4', scene: 1, effect: 'sfx:ding', word: 1, sfx: 'ding' },
  ], timing, 30);
  assert.deepStrictEqual([r[0].from, r[0].dur, r[0].sfxDur], [6, 144, 144], 'sürekli: kelimeden sahne sonuna');
  assert.deepStrictEqual([r[1].from, r[1].dur], [180, 54], 'olay: kelime anında, kendi süresi');
  assert.strictEqual(r[2].from, 150, 'geçiş sahne başında');
  assert.ok(r[2].sfxFrom < 150, 'geçiş sesi biraz önce başlar');
  assert.deepStrictEqual([r[3].from, r[3].sfxDur], [180, 36]);
});

test('sayaç birimi: ölçü birimi ekli hâlinden de bulunur, yıl ve benzer kelimeler karışmaz', () => {
  const u = (s) => { const r = E.findNumber(s); return r && `${r.value} ${r.suffix}`.trim(); };
  assert.strictEqual(u('ses saniyede 340 metre yol alır'), '340 metre');
  assert.strictEqual(u('ses hızı 5000 metreye çıkar'), '5000 metre');
  assert.strictEqual(u('tam 1500 metre derinde'), '1500 metre');
  assert.strictEqual(u('12 kilometrelerce uzanır'), '12 km');
  assert.strictEqual(u('ağaç 400 litre su'), '400 litre');
  assert.strictEqual(u('1923 yılında kuruldu'), null);
  assert.strictEqual(u('50 turuncu balık'), '50');
});

test('sayaç: yazıyla yazılmış sayılar tanınır, belirsiz tek kelimeler ve yıllar sayılmaz', () => {
  const u = (s) => { const r = E.findNumber(s); return r && `${r.value} ${r.suffix}`.trim(); };
  assert.strictEqual(u('Hesap şaşırtıcı: yaklaşık on iki milyon çiçek ziyareti.'), '12 milyon');
  assert.strictEqual(u('yirmi bin kilometre üzeri'), '20000 km');
  assert.strictEqual(u('üç yüz kırk metre yol alır'), '340 metre');
  assert.strictEqual(u('on dakika sonra'), '10 dakika');
  assert.strictEqual(u('yüz yüze konuştular'), null);
  assert.strictEqual(u('evin ön tarafında'), null);
  assert.strictEqual(u('Günde binlerce uçuş'), null);
  assert.strictEqual(u('bin dokuz yüz yirmi üç yılında'), null);
  assert.strictEqual(u('sadece bir arı'), null);
});

test('sayaç: aynı sayı (diyalogda tekrar) yalnız ilk geçtiği yerde sayılır; kovan/Ay yüzeyi doğru arka plan', () => {
  const sc = ['Bir kavanoz bal, on iki arının ömrü.', 'On iki mi?', 'Hayır, on iki arı ömrü boyunca.', 'Beş milyon çiçek ziyareti.'].map((text) => ({ text }));
  assert.deepStrictEqual(E.ruleCues(sc).filter((c) => c.effect === 'counter').map((c) => c.scene), [0, 3]);
  const { matchBackground } = require('../remotion/catalog');
  assert.strictEqual(matchBackground('Kovan girişi'), 'doga');
  assert.strictEqual(matchBackground('Ay yüzeyi'), 'uzay');
  assert.strictEqual(matchBackground('Mercan resifi'), 'deniz');
});

test('sayaç: tarihteki gün (15 Ağustos) sayaç değildir; ardındaki gerçek sayı bulunur', () => {
  const r = E.findNumber('Dosya bir: 15 Ağustos 1977. Sinyal 72 saniye kaydedilir.');
  assert.strictEqual(r && `${r.value} ${r.suffix}`, '72 saniye');
});

test('şablon vuruşları: kancada riser, dosya açılışında daktilo, belge damgasında impact', () => {
  const sc = [
    { text: 'Bir kralın tacı kayıp.', segment: 'kanca' },
    { text: 'Dosya bir: Ekim 1216, Wash Körfezi.', segment: 'dosya', caption: { date: 'Ekim 1216' } },
    { text: 'Mahkeme kararı açıklandı.', segment: 'dosya', graphic: { function: 'belge', title: 'Karar', stamp: 'KAPANDI' } },
    { text: 'Düz bir sahne.' },
  ];
  const c = E.ruleCues(sc).filter((x) => x.source === 'template').map((x) => `${x.scene}:${x.effect}`);
  assert.deepStrictEqual(c, ['0:sfx:riser', '1:sfx:typing', '2:sfx:impact']);
});
