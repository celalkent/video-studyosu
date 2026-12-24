// Görüntünün üstüne çizilenler (ok, daire, rota, ölçü çizgisi) ve kullanıcının oynamaları (renk, kadraj, hız)
const test = require('node:test'), assert = require('node:assert');
const { editLook, frameOf, rateOf, ruler, metres } = require('../remotion/real/look'), { placeMarks, cleanSpot } = require('../src/realMarks');
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-6, `${a} ≠ ${b}`), M = (metre) => ({ isaret: { tur: 'olcu', metre } });

test('ölçü çizgisi filmdeki en büyük ölçüye göre orantılıdır', () => {
  const C = [M(3), {}, M(43), M(400)], r = ruler(C, 3); near(r.oran, 1); near(r.onceki[0].oran, 0.0075); near(r.onceki[1].oran, 0.1075); assert.strictEqual(ruler(C, 1), null); near(ruler(C, 0).oran, 0.0075); assert.deepStrictEqual(ruler(C, 0).onceki, []); assert.deepStrictEqual(ruler([M(3), M(43), M(37), M(24), M(98), M(120), M(400)], 6).onceki.map((o) => o.metre), [3, 37, 43, 98, 120], 'küçükten büyüğe; en küçük ölçü hep kalır'); assert.strictEqual(metres(43.4, 'tr'), '43,4 m'); assert.strictEqual(metres(43.4, 'en'), '43.4 m'); assert.strictEqual(ruler([{ isaret: { tur: 'ok', bas: [0, 0], son: [0, 0] } }], 0), null);
});
test('oynama: hız kısa klibi donduramaz, kadraj görüntünün dışına taşmaz, renk güvenli listeden gelir', () => {
  near(rateOf(6, 10, 1), 0.588); near(rateOf(12, 5, 0.5), 0.5); near(rateOf(12, 5), 1); near(rateOf(1, 20, 1), 0.4); assert.strictEqual(frameOf(null, 1.05).scale, 1.05); const f = frameOf({ yakin: 1.5, x: 0.2, y: 0.9 }, 1); assert.deepStrictEqual([f.scale, f.ox, f.oy], [1.5, 0.2, 0.9]); assert.strictEqual(editLook(undefined).filter, ''); assert.match(editLook('siyahbeyaz').filter, /grayscale/); assert.strictEqual(editLook('__proto__').filter, '');
});
test('işaret yeri: kadraj dışı, sayı olmayan ya da çok kayan yer çizilmez; hata videoyu durdurmaz', async () => {
  const ok = { var: true, bas: [0.2, 0.3], son: [0.25, 0.3], r: 9 }; assert.deepStrictEqual(cleanSpot('daire', ok), { bas: [0.2, 0.3], son: [0.25, 0.3], r: 0.35 }); assert.deepStrictEqual(cleanSpot('ok', { ...ok, son: undefined }), { bas: [0.2, 0.3], son: [0.2, 0.3] });
  for (const bad of [{ ...ok, bas: [1.4, 0.2] }, { ...ok, bas: [NaN, 0.2] }, { ...ok, bas: ['a', 1] }, { ...ok, son: [0.9, 0.9] }, { ...ok, var: false }, 'yok', null]) assert.strictEqual(cleanSpot('ok', bad), null, JSON.stringify(bad)); assert.strictEqual(cleanSpot('rota', { var: true, yol: [[0.1, 0.1]] }), null); assert.strictEqual(cleanSpot('rota', { var: true, yol: [[0.1, 0.1], [0.5, 1.2]] }), null); assert.deepStrictEqual(cleanSpot('rota', { var: true, yol: [[0.1, 0.1], [0.5, 0.2]] }), { yol: [[0.1, 0.1], [0.5, 0.2]] });
  const story = { cekimler: [{ metin: 'a', isaret: { tur: 'ok', ne: 'burun' } }, { metin: 'b', isaret: { tur: 'daire', ne: 'dümen' } }] }; assert.deepStrictEqual(await placeMarks(story, [0, 1], { chat: async () => JSON.stringify({ yerler: [{ sahne: 1, ...ok }] }) }), [{ i: 0, yer: { bas: [0.2, 0.3], son: [0.25, 0.3] } }, { i: 1, yer: null }]);
  assert.deepStrictEqual(await placeMarks(story, [0], { chat: async () => { throw new Error('yanıt yok'); } }), [{ i: 0, yer: null, hata: true }]);
});
