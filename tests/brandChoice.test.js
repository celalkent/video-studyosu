// Marka Stüdyosu: aynı sitenin videoları birbirine benzemesin diye yapılan seçimler.
const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), path = require('path');
const { TARZLAR, LOOKS, DUZEN, upper } = require('../remotion/brand/looks');
const { TURLER, usable, pickLook, pickOpening, withLayouts } = require('../src/brandChoice');

const site = (o = {}) => ({ sayfalar: ['ana', 's1', 's2'].map((id) => ({ id, bolumler: [{ baslik: 'A', parcalar: [{ baslik: 'Kart' }] }] })), mobil: { bolumler: [] }, ...o });
const story = (tarz, ...tips) => ({ ...(tarz ? { tarz } : {}), cekimler: tips.map((t) => (Array.isArray(t) ? { tip: t[0], duzen: t[1] } : { tip: t })) });

test('seçim: görünüm en uzun süredir kullanılmayandan seçilir; eski kayıt enerjik sayılır', () => {
  const ilk = pickLook('ornek.com', []); assert.ok(TARZLAR.includes(ilk)); assert.strictEqual(pickLook('ornek.com', []), ilk, 'aynı site için sabit');
  assert.ok(new Set(['a.com', 'b.com', 'cc.com', 'd1.com', 'kahve.net', 'usta.org', 'x.io', 'yz.com.tr'].map((h) => pickLook(h, []))).size > 1, 'yeni siteler hep aynı görünümle başlamaz');
  assert.notStrictEqual(pickLook('ornek.com', [story(null, 'kanca')]), 'enerjik');
  const g = [story('sade', 'kanca'), story(null, 'kanca')]; assert.ok(!['sade', 'enerjik'].includes(pickLook('ornek.com', g)));
  assert.strictEqual(pickLook('ornek.com', ['afis', 'sade', 'enerjik', 'sinematik', 'afis'].map((t) => story(t, 'kanca'))), 'sinematik');
});
test('seçim: açılış sahnesi değişir; sitede karşılığı olmayan sahne açılış olmaz', () => {
  for (const [k, T] of Object.entries(TURLER)) { assert.ok(T.ilk.length > 1, k); assert.ok(T.ilk.some((t) => usable(t, { sayfalar: [], mobil: null })), `${k} en yalın sitede de açılabilir`); }
  assert.strictEqual(pickOpening('tanitim', site(), []), TURLER.tanitim.ilk[0]); const two = pickOpening('tanitim', site(), [story(null, 'kanca')]); assert.notStrictEqual(two, 'kanca');
  assert.strictEqual(pickOpening('tanitim', site(), [story(null, two), story(null, 'kanca')]) === two, false);
  const bare = site({ mobil: null, sayfalar: [{ id: 'ana', bolumler: [{ baslik: 'A' }] }] }); for (const t of ['yakin', 'mobil', 'tur']) assert.strictEqual(usable(t, bare), false, t); assert.ok(usable('ekran', bare));
  for (let i = 0, g = []; i < 6; i++) { const t = pickOpening('nasil', bare, g); assert.ok(!['yakin', 'mobil', 'tur'].includes(t)); g = [story(null, t), ...g]; }
});
test('seçim: yerleşimler video içinde ve videodan videoya değişir', () => {
  const C = ['kanca', 'acilis', 'ekran', 'ozellikler', 'ekran', 'sayi', 'kapanis'].map((tip) => ({ tip, metin: tip })), a = withLayouts(C, 'ornek.com', []);
  assert.deepStrictEqual(a.map((c) => c.metin), C.map((c) => c.metin)); for (const c of a) assert.ok(c.duzen >= 0 && c.duzen < DUZEN[c.tip], c.tip); assert.notStrictEqual(a[2].duzen, a[4].duzen);
  const b = withLayouts(C, 'ornek.com', [{ cekimler: a }]); a.forEach((c, i) => { if (c.tip !== 'ekran') assert.notStrictEqual(b[i].duzen, c.duzen, c.tip); });
  assert.notStrictEqual(withLayouts([{ tip: 'kanca' }], 'ornek.com', [story(null, 'kanca')])[0].duzen, 0, 'eski videonun yerleşimi 0 sayılır');
});
test('seçim: her görünümün yazı tipi dosyası, müziği ve geçişi vardır', () => {
  for (const t of TARZLAR) { const L = LOOKS[t]; for (const f of [L.bas, L.govde]) assert.ok(fs.existsSync(path.join(__dirname, '../remotion/public/fonts', f.dosya)), f.dosya); assert.ok(L.muzik && L.gecis.length, t); }
  assert.strictEqual(new Set(TARZLAR.map((t) => LOOKS[t].bas.dosya)).size, 4); assert.strictEqual(new Set(TARZLAR.map((t) => LOOKS[t].muzik)).size, 4);
});

test('seçim: dört özellik tek tek gösterilmez, her birine okunacak süre kalmaz', () => {
  const dort = { tip: 'ozellikler', maddeler: [1, 2, 3, 4] }, uc = { tip: 'ozellikler', maddeler: [1, 2, 3] };
  const seen = (c) => new Set(Array.from({ length: 12 }, (_, i) => withLayouts([c], `site${i}.com`, [])[0].duzen));
  assert.deepStrictEqual([...seen(dort)].sort(), [0, 2]); assert.deepStrictEqual([...seen(uc)].sort(), [0, 1, 2]);
  const v = withLayouts([dort, dort], 'a.com', [{ cekimler: [{ ...dort, duzen: 0 }] }]).map((c) => c.duzen); assert.deepStrictEqual(v, [2, 0], 'atlanan yerleşimden sonra da tekrar etmez');
});

test('görünüm: büyük harf dile göre çevrilir', () => {
  assert.strictEqual(upper('istanbul ışık', 'tr'), 'İSTANBUL IŞIK'); assert.strictEqual(upper('in time', 'en'), 'IN TIME');
});
