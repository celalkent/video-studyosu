// Script location -> 3D environment table, prompt content and enforcement in planShots (fake chat only).
const test = require('node:test');
const assert = require('node:assert');
const lm = require('../server/blender/locationMap');
const { planShots, userPrompt } = require('../server/blender/director');
const { requestJson } = require('../src/script');
const { ENVIRONMENTS } = require('../server/blender/shotSpec');

const env = (id, name = '') => lm.environmentFor({ id, name }).env;

test('table (job 8): lab/classroom/room/space/beach/city, nature -> grassland, desert -> desert, unknown -> studio', () => {
  assert.strictEqual(env('laboratuvar-deney', 'Laboratuvar masası'), 'lab');
  assert.strictEqual(env('sinif-fen-dersi'), 'classroom');
  assert.strictEqual(env('ic-mekan-mutfak'), 'room');
  assert.strictEqual(env('gokyuzu-uzay', 'Uzay istasyonu'), 'space');
  assert.strictEqual(env('sehir-sokak', 'Kalabalık cadde'), 'city');
  assert.strictEqual(env('doga-tepe', 'Açık çayır'), 'grassland');
  assert.strictEqual(env('doga-park'), 'grassland');
  assert.strictEqual(env('antik-piramit'), 'desert');
  assert.strictEqual(env('xyz-col-yolu', 'Çöl yolu'), 'desert');
  assert.strictEqual(env('bilinmeyen-yer', 'Garip bir yer'), 'studio');
  assert.strictEqual(env('deniz-firtina', 'Deniz kıyısında fırtına'), 'beach');
  assert.strictEqual(env('doga-sahil', 'Sahil'), 'beach'); // keyword beats the "doga" prefix
  assert.strictEqual(env('gokyuzu-bulut', 'Bulutlar'), 'grassland');
  for (const k of Object.values(lm.BACKGROUND_ENV)) assert.ok(ENVIRONMENTS.includes(k.env), k.env);
});

test('every env value of the tables is a real shotSpec environment; each new environment is reachable', () => {
  const used = [...Object.values(lm.BACKGROUND_ENV).map((k) => k.env), ...lm.KEYWORD_ENV.map((g) => g.env), lm.DEFAULT_ENV];
  for (const e of used) assert.ok(ENVIRONMENTS.includes(e), `${e} not in ENVIRONMENTS`);
  for (const e of ['room', 'classroom', 'lab', 'beach', 'city', 'space']) assert.ok(used.includes(e), `${e} is never chosen`);
  for (const t of Object.values(lm.TIME_MAP)) assert.ok(require('../server/blender/shotSpec').TIMES.includes(t), t);
  assert.strictEqual(lm.timeOfDayFor({ time_of_day: 'gece' }), 'night');
});

test('no location -> null; time and sfx helpers; landmark counterparts', () => {
  assert.strictEqual(lm.environmentFor(null), null);
  assert.strictEqual(lm.timeOfDayFor({ time_of_day: 'akşam' }), 'sunset');
  assert.strictEqual(lm.timeOfDayFor({ time_of_day: 'sabah' }), 'morning');
  assert.strictEqual(lm.sfxInfo('rain').tr, 'yağmur');
  assert.deepStrictEqual(lm.landmarksFor(['kaya', 'kitap'], 'palmiyeler'), ['rocks', 'palm']);
});

const scenes = [
  { text: 'Yağmur yağıyor.', seconds: 3, sfx: 'rain', location: { id: 'deniz-firtina', name: 'Fırtınalı sahil', description: 'Dalgalı deniz', props: ['şemsiye', 'deney şişesi'], time_of_day: 'akşam' } },
  { text: 'Merhaba.', seconds: 2 },
];

test('userPrompt carries objects, sound and the fixed environment', () => {
  const p = userPrompt({ topic: 't', scenes, language: 'tr' });
  assert.match(p, /objects: şemsiye, deney şişesi/);
  assert.match(p, /sound: rain \(yağmur\)/);
  assert.match(p, /environment: beach \(fixed\)/);
  const line2 = p.split('\n').find((l) => l.startsWith('2.'));
  assert.ok(!/objects|sound|environment/.test(line2));
});

const timing = { lead: 0, scenes: [{ startFrame: 0, endFrame: 90, seconds: 3 }, { startFrame: 90, endFrame: 150, seconds: 2 }], words: [] };
const shot = (preset) => ({ environment: { preset, timeOfDay: 'noon' }, characters: [{ asset: 'mannequin_m', actions: [{ type: 'talk', seconds: 2 }] }], camera: { move: 'static' } });

test('planShots forces the table environment; scenes without location are left alone', async () => {
  const chat = async () => JSON.stringify({ shots: [shot('desert'), shot('grassland')] });
  const { shots, warnings } = await planShots({ topic: 't', script: { scenes }, timing }, { chat, requestJson });
  assert.strictEqual(shots[0].environment.preset, 'beach');
  assert.strictEqual(shots[0].environment.timeOfDay, 'sunset');
  assert.strictEqual(shots[1].environment.preset, 'grassland');
  assert.ok(warnings.some((w) => /Çekim 1/.test(w)));
});

test('planShots: repeated location.id stays consistent with the table (harmonize after enforce)', async () => {
  const two = [{ ...scenes[0] }, { ...scenes[0], text: 'Devam.' }];
  const chat = async () => JSON.stringify({ shots: [shot('desert'), shot('grassland')] });
  const { shots } = await planShots({ topic: 't', script: { scenes: two }, timing }, { chat, requestJson });
  assert.deepStrictEqual(shots.map((s) => s.environment.preset), ['beach', 'beach']);
});

test('keyword regressions: no false positives from look-alike words', () => {
  assert.strictEqual(env('doga-tarla', 'Mısır tarlası'), 'grassland'); // corn field, not Egypt
  assert.strictEqual(env('xyz-a', 'Parkur'), 'studio');               // not "park"
  assert.strictEqual(env('xyz-b', 'Tepegöz'), 'studio');              // not "tepe"
  assert.strictEqual(env('xyz-c', 'Dev kum saati'), 'studio');        // hourglass, not sand
  assert.strictEqual(env('xyz-d', 'Şehir parkı'), 'city');            // "sehir" group wins over park
  assert.strictEqual(env('xyz-e', 'Parkta yürüyüş'), 'grassland');
  assert.strictEqual(env('xyz-f', 'Tepede bir ev'), 'room');          // "ev" (indoor) group comes first
  assert.strictEqual(env('xyz-g', 'Tepede manzara'), 'grassland');
  assert.strictEqual(env('xyz-h', 'Kumsal'), 'beach');               // beach, not sand/desert
  assert.strictEqual(env('xyz-i', 'Kumda yürümek'), 'desert');
  assert.strictEqual(env('xyz-j', 'Kumullar'), 'desert');
  assert.strictEqual(env('antik-misir', 'Mısır piramidi'), 'desert');
  assert.strictEqual(env('xyz-k', 'Antik Mısır'), 'desert');
  assert.strictEqual(env('xyz-l', 'Mısır piramidi'), 'desert');
});

test('landmarksFor: Turkish suffixes, but no look-alikes', () => {
  assert.deepStrictEqual(lm.landmarksFor('Mısır piramidi çok eski'), ['pyramid']);
  assert.deepStrictEqual(lm.landmarksFor('Taşlar ve kayalar'), ['rocks']);
  assert.deepStrictEqual(lm.landmarksFor('Tasarım ve taşıma'), []);
});

// --- job 9: props and Turkish inflection ---
test('job 9: trWord handles plural, possessive, case endings and consonant softening', () => {
  const yes = { kitap: ['kitap', 'kitabı', 'kitabın', 'kitaplar', 'kitapları', 'kitapta', 'kitabından'], 'şemsiye': ['şemsiye', 'şemsiyesi', 'şemsiyeyi', 'şemsiyenin', 'şemsiyeler', 'şemsiyesiyle'],
    'şişe': ['şişe', 'şişesi', 'şişeler', 'şişede'], 'ağaç': ['ağaç', 'ağacı', 'ağaçlar', 'ağacın', 'ağaçta'], bulut: ['bulut', 'bulutlar', 'bulutu', 'bulutların'],
    'tapınak': ['tapınak', 'tapınağı', 'tapınaklar', 'tapınağın'], kum: ['kum', 'kumda', 'kumların', 'kumlar'], masa: ['masa', 'masada', 'masaya', 'masalar', 'masanın'] };
  const plainOf = (w) => w.toLocaleLowerCase('tr').replace(/ı/g, 'i').replace(/ş/g, 's').replace(/ğ/g, 'g').replace(/ç/g, 'c').replace(/ö/g, 'o').replace(/ü/g, 'u');
  for (const [stem, words] of Object.entries(yes)) {
    const re = lm.trWord(plainOf(stem));
    for (const w of words) assert.ok(re.test(plainOf(w)), `${stem} ~ ${w}`);
  }
  const no = { masa: ['masal', 'masaj', 'masala', 'masaustu'], kitap: ['kitapci', 'kitabevi'], sise: ['sis', 'sisman', 'sisli'], kum: ['kumsal', 'kumul'], park: ['parkur'], tepe: ['tepegoz'], bulut: ['bulutlu'] };
  for (const [stem, words] of Object.entries(no)) for (const w of words) assert.ok(!lm.trWord(stem).test(w), `${stem} !~ ${w}`);
});

test('job 9: propsFor maps 2D object names and narration onto props types; no look-alikes', () => {
  assert.deepStrictEqual(lm.propsFor('Kitabı aç ve şemsiyesi kırıldı'), ['umbrella', 'book']);
  assert.deepStrictEqual(lm.propsFor('Deney şişesi masada, bilgisayar açık'), ['table', 'computer', 'flask']);
  assert.deepStrictEqual(lm.propsFor('Ağacın altında, bulutlar geçerken sandalyeye oturdu'), ['chair', 'tree', 'cloud']);
  assert.deepStrictEqual(lm.propsFor('', ['bilgisayar', 'deney şişesi']), ['computer', 'flask']);
  assert.deepStrictEqual(lm.propsFor('', ['kitap']), ['book']);
  assert.deepStrictEqual(lm.propsFor('Göte giren şemsiyeler her zaman açık mı kalır?'), ['umbrella']);
  assert.deepStrictEqual(lm.propsFor('Erlenmeyer ve test tüpü'), ['flask']);
  // listOnly words count in location.props only ("sıra" = turn, "ekran" = any screen in running text)
  assert.deepStrictEqual(lm.propsFor('Bu sırada ekranda bir şey çıktı'), []);
  assert.deepStrictEqual(lm.propsFor('', ['sıra', 'tablet']), ['table', 'computer']);
  for (const t of ['Masal anlattı', 'Masaj yaptı', 'Kitapçıya gitti', 'Sisli bir sabah', 'Şişman kedi', 'Bulutlu hava', 'Bulut bilişim', 'Soy ağacı', 'Tasarım']) {
    assert.deepStrictEqual(lm.propsFor(t), [], t);
  }
  for (const p of lm.PROP_3D) assert.ok(require('../server/blender/shotSpec').PROPS.includes(p.prop), p.prop);
  for (const p of require('../server/blender/shotSpec').PROPS) assert.ok(lm.PROP_3D.some((x) => x.prop === p), `PROP_3D maps onto ${p}`);
});

test('job 9: landmark and environment words with Turkish endings (tapınağı, kumların) and no "sand" in "sandalye"', () => {
  assert.deepStrictEqual(lm.landmarksFor('Tapınağı gördük'), ['temple']);
  assert.deepStrictEqual(lm.landmarksFor('Tapınakların sütunları'), ['temple']);
  assert.strictEqual(env('xyz-m', 'Kumların üstünde'), 'desert');
  assert.strictEqual(env('xyz-n', 'Sandalyeler'), 'studio');
  assert.strictEqual(env('xyz-o', 'Sand dunes'), 'desert');
  assert.strictEqual(env('xyz-a', 'Parkur'), 'studio');
});

// --- job 10: weather from the place, the narration and the sound ---
test('job 10: weatherFor maps storm / rain / wind / fog words and sfx; no look-alikes', () => {
  const w = (name, extra = {}) => lm.weatherFor({ location: { name }, ...extra });
  const calm = { rain: 0, wind: 0, fog: 0 };
  assert.deepStrictEqual(w('Deniz kıyısında fırtına'), { rain: 0.85, wind: 0.8, fog: 0 });
  assert.ok(w('Fırtına').rain > 0 && w('Fırtına').wind > 0);
  assert.ok(w('Fırtınalı sahil').rain > 0);
  assert.deepStrictEqual(w('Sisli sabah'), { rain: 0, wind: 0, fog: 0.6 });
  assert.ok(w('Sisin içinde bir köprü').fog > 0);
  assert.ok(w('Rüzgârlı tepe').wind >= 0.6 && w('Rüzgârlı tepe').rain === 0);
  assert.ok(w('Yağmurlu bir gün').rain >= 0.6);
  assert.ok(w('Sağanak yağış').rain >= 0.85);
  assert.ok(w('Hafif yağmur').rain < w('Yağmur').rain && w('Şiddetli yağmur').rain > w('Yağmur').rain);
  assert.deepStrictEqual(w('Kum fırtınası'), { rain: 0, wind: 0.85, fog: 0.3 }); // sandstorm: never rain
  // sfx: rain alone -> rain >= 0.6; whoosh alone is a swoosh, not wind
  assert.deepStrictEqual(lm.weatherFor({ sfx: 'rain' }), { rain: 0.6, wind: 0, fog: 0 });
  assert.deepStrictEqual(lm.weatherFor({ sfx: 'whoosh', location: { name: 'Laboratuvar' }, text: 'Hızla geçelim.' }), calm);
  assert.strictEqual(lm.weatherFor({ sfx: 'whoosh', text: 'Rüzgâr esiyor.' }).wind, 0.6);
  assert.ok(lm.weatherFor({ sfx: 'rain', location: { name: 'Sahil' } }).rain >= 0.6);
  // look-alikes
  for (const n of ['Beyin fırtınası', 'Fikir fırtınası yaptık', 'Yağmurluk giydi', 'Rüzgârgülü', 'Sistem odası', 'Deney şişesi', 'Şişli',
    'Meteor yağmuru', 'Yağmur ormanları', 'Pusu kurdular', 'Mistik bir mağara', 'Brainstorm']) {
    assert.deepStrictEqual(w(n), calm, n);
  }
  // the narration counts too, a bit weaker than the place
  const told = lm.weatherFor({ text: 'Yağmur yağınca şemsiye açılır.' }).rain;
  assert.ok(told > 0 && told < w('Yağmur').rain);
});

test('job 10: weatherForScenes gives one weather per location.id (maximum of its scenes)', () => {
  const sc = [
    { text: 'Yağmur başladı.', location: { id: 'doga-a', name: 'Park' } },
    { text: 'Devam.', location: { id: 'doga-a', name: 'Park' } },
    { text: 'Burası sakin.', location: { id: 'doga-b', name: 'Park' } },
    { text: 'Rüzgâr var.' },
  ];
  const r = lm.weatherForScenes(sc);
  assert.deepStrictEqual(r[0], r[1]);
  assert.ok(r[1].rain > 0);
  assert.deepStrictEqual(r[2], { rain: 0, wind: 0, fog: 0 });
  assert.ok(r[3].wind > 0);
  assert.strictEqual(lm.weatherText(r[0]), `rain ${r[0].rain}`);
  assert.strictEqual(lm.weatherText(r[2]), '');
});

test('job 10: userPrompt shows the fixed weather; the umbrella storm scene gets rain + wind', () => {
  const storm = {
    text: 'Yoğun yağmur veya rüzgar şemsiyenin açılıp kalmasını engelleyebilir.', seconds: 3, sfx: 'whoosh',
    location: { id: 'deniz-firtina', name: 'Deniz kıyısında fırtına', description: 'Dalga ve rüzgarla dolu deniz kıyısında, şemsiye rüzgara karşı mücadele ediyor.', props: [], time_of_day: 'akşam' },
  };
  const w = lm.weatherFor(storm);
  assert.ok(w.rain >= 0.8 && w.wind >= 0.8 && w.fog === 0, JSON.stringify(w));
  const p = userPrompt({ topic: 't', scenes: [storm, { text: 'Laboratuvarda yağmur deneyi.', seconds: 2, location: { id: 'laboratuvar-a', name: 'Laboratuvar' } }], language: 'tr' });
  assert.match(p.split('\n').find((l) => l.startsWith('1.')), /environment: beach \(fixed\) \| sound: whoosh .* \| weather: rain 0\.85, wind 0\.8 \(fixed\)/);
  assert.ok(!/weather/.test(p.split('\n').find((l) => l.startsWith('2.'))), 'no weather line indoors');
});

test('"tüp" alone is not a flask: tüp bebek, tüp geçit, gaz tüpü; lab tubes still are', () => {
  for (const t of ['Tüp bebek', 'Tüp geçit', 'Gaz tüpü', 'Diş macunu tüpü', 'Mutfak tüpü']) assert.deepStrictEqual(lm.propsFor(t), [], t);
  for (const t of ['Deney tüpü', 'Deney tüpleri', 'Test tüpü']) assert.deepStrictEqual(lm.propsFor(t), ['flask'], t);
});
