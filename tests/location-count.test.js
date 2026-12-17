// Madde 4: mekân sayısı. Süreye göre en az mekân (15 sn → 2 … 60 sn → 5); LLM az mekân verirse en fazla 3 kez
// yeniden istenir (toplam 4 deneme); yine eksikse kod eksik mekânları sahnelere sırayla dağıtır, video düşmez.
// Ardışık iki sahnede aynı mekân yok. Ağ kullanmaz.
const test = require('node:test');
const assert = require('node:assert');

const S = require('../src/script');
const L = require('../remotion/locations');

const plan = { mood: 'merak', palette: ['#2b4c7e', '#6fb1fc', '#f2c14e'], characters: ['ogretmen'], background: 'doga' };
const place = (id) => ({ id, name: id, description: `${id} mekânının konuya uygun kısa tarifi.`, props: [], lighting: 'doğal', time_of_day: 'öğle' });
const scriptWith = (ids) => ({ title: 'Mekân', plan, scenes: ids.map((id, i) => ({ seconds: 5, narration: `Bu cümle videonun ${i + 1}. sahnesini anlatıyor.`, motion: 'static', character_pose: 'talk', location: place(id) })) });
const noRepeats = (scenes) => scenes.every((s, i) => i === 0 || s.location.id !== scenes[i - 1].location.id);
const quiet = { warn() {}, log() {}, error() {} };

test('En az mekân sayısı kodda süreden hesaplanır: 15 → 2, 30 → 3, 45 → 4, 60 → 5', () => {
  assert.deepStrictEqual([15, 30, 45, 60].map((d) => L.minLocationsFor(d)), [2, 3, 4, 5]);
  assert.strictEqual(L.minLocationsFor(60, 3), 3, 'sahne sayısından fazla olamaz');
});

test('15 sn videoda 2 mekân yeterli (yeniden istenmez)', async () => {
  let calls = 0;
  const chat = async () => { calls++; return JSON.stringify(scriptWith(['doga-orman', 'sinif-fen', 'doga-orman'])); };
  const r = await S.createScript({ topic: 'x', audience: 'Herkes', duration: 15 }, { chat, log: quiet });
  assert.strictEqual(calls, 1);
  assert.strictEqual(L.distinctLocations(r.script.scenes).length, 2);
  assert.strictEqual(r.locationFix, undefined);
});

test('LLM az mekân verirse en fazla 3 kez yeniden istenir; ikinci denemede tutturursa onun mekânları kullanılır', async () => {
  const asked = [];
  const ids = ['doga-a', 'sinif-b', 'doga-a', 'sinif-b', 'doga-a', 'sinif-b'];
  const chat = async (msgs) => {
    const last = msgs[msgs.length - 1].content;
    asked.push(last);
    if (/mekânlarını düzelten/.test(msgs[0].content)) {
      const n = asked.length - 1;
      // 1. mekân isteği yine 2 mekân, 2. mekân isteği 3 mekân
      const list = n === 1 ? ids : ['doga-a', 'sinif-b', 'antik-c', 'doga-a', 'sinif-b', 'antik-c'];
      return JSON.stringify({ locations: list.map(place) });
    }
    return JSON.stringify(scriptWith(ids));
  };
  const r = await S.createScript({ topic: 'x', audience: 'Herkes', duration: 30 }, { chat, log: quiet });
  assert.strictEqual(asked.length, 3, '1 senaryo + 2 mekân isteği');
  assert.match(asked[1], /en az 3 en fazla 5 farklı "id"/);
  assert.deepStrictEqual(r.script.scenes.map((s) => s.location.id), ['doga-a', 'sinif-b', 'antik-c', 'doga-a', 'sinif-b', 'antik-c']);
  assert.strictEqual(r.locationFix, undefined);
});

test('4 denemede tutturulamazsa kod dağıtımı devreye girer, video üretilir; ardışık iki sahnede aynı mekân yok', async () => {
  for (const [duration, n, min] of [[30, 6, 3], [45, 9, 4], [60, 12, 5]]) {
    let calls = 0;
    const ids = Array.from({ length: n }, (_, i) => (i % 2 ? 'sinif-b' : 'doga-a'));
    const chat = async (msgs) => {
      calls++;
      const last = msgs[msgs.length - 1].content;
      if (/mekânlarını düzelten/.test(msgs[0].content)) return JSON.stringify({ locations: ids.map(place) }); // hep 2 mekân
      return JSON.stringify(scriptWith(ids));
    };
    const r = await S.createScript({ topic: 'x', audience: 'Herkes', duration }, { chat, log: quiet });
    assert.strictEqual(calls, 4, `${duration} sn: 1 senaryo + 3 mekân isteği`);
    const got = L.distinctLocations(r.script.scenes);
    assert.strictEqual(got.length, min, `${duration} sn: ${got}`);
    assert.ok(noRepeats(r.script.scenes), r.script.scenes.map((s) => s.location.id).join(','));
    assert.deepStrictEqual(r.locationFix, { min, added: min - 2, count: min });
    // anlatım ve süreler değişmez; eski mekânlar kaybolmaz; yeni mekân aynı motiften
    assert.deepStrictEqual(r.script.scenes.map((s) => s.text), scriptWith(ids).scenes.map((s) => s.narration));
    assert.strictEqual(r.script.scenes.reduce((a, s) => a + s.seconds, 0), duration);
    assert.ok(['doga-a', 'sinif-b'].every((id) => got.includes(id)));
    for (const id of got) assert.ok(L.motifOf({ id }), id);
  }
});

test('Dağıtım her durumda ardışık tekrar bırakmaz (tek mekân, gruplu sıralar)', () => {
  const cases = [
    ['doga-a', 'doga-a', 'doga-a', 'doga-a', 'doga-a'],
    ['doga-a', 'doga-a', 'sinif-b', 'sinif-b', 'sinif-b', 'sinif-b'],
    ['doga-a', 'sinif-b', 'sinif-b', 'doga-a'],
    ['doga-a', 'doga-a', 'sinif-b'],
  ];
  for (const ids of cases) {
    for (const min of [2, 3, 4, 5]) {
      const r = L.distributeLocations(ids.map((id) => ({ location: place(id) })), { min });
      assert.ok(r, `${ids} / ${min}`);
      const got = r.scenes.map((s) => s.location.id);
      assert.ok(noRepeats(r.scenes), `${ids} / ${min} → ${got}`);
      assert.ok(new Set(got).size >= Math.min(min, ids.length), `${ids} / ${min} → ${got}`);
      assert.ok(new Set(got).size <= L.MAX_LOCATIONS);
    }
  }
});

test('Kullanılan mekân sayısı panelde gösterilir', () => {
  const fs = require('fs');
  const path = require('path');
  const ui = fs.readFileSync(path.join(__dirname, '..', 'web', 'src', 'features', 'video', 'VersionPanels.jsx'), 'utf8');
  // Metinler artık sözlükte (web/src/i18n/*.json); bileşen sayıyı anahtara geçirir.
  assert.match(ui, /t\('versions\.locationInfo', \{ n: version\.locationInfo\.count/);
  assert.match(ui, /t\('versions\.locations', \{ n: version\.locationInfo\.count \}\)/);
  const tr = require('../web/src/i18n/tr.json');
  const en = require('../web/src/i18n/en.json');
  assert.match(tr.versions.locationInfo, /\{n\} farklı mekân kullanıldı/);
  assert.strictEqual(tr.versions.locations, '{n} mekân');
  assert.match(en.versions.locationInfo, /\{n\} different locations/);
});
