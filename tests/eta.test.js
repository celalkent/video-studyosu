const test = require('node:test');
const assert = require('node:assert');

test('Kalan süre: ilerleme sabitken artmaz, geri sayar; geri giden ilerleme ölçümü sıfırlar', async () => {
  const { etaUpdate, etaRemaining } = await import('../web/src/lib/eta.js');
  let s = etaUpdate(null, 0.10, 0); // sayfa render ortasında açıldı: ölçüm buradan başlar
  assert.strictEqual(etaRemaining(s, 0), null);
  s = etaUpdate(s, 0.20, 10_000); // 10 sn'de %10 → kalan %80 için ~80 sn
  const first = etaRemaining(s, 10_000);
  assert.ok(Math.abs(first - 80) < 0.01, `ilk tahmin ${first}`);
  // ilerleme gelmeden saniyeler geçer: tahmin her saniye azalır, asla artmaz
  let prev = first;
  for (let t = 11_000; t <= 20_000; t += 1000) {
    s = etaUpdate(s, 0.20, t);
    const r = etaRemaining(s, t);
    assert.ok(r < prev, `${t} ms: ${r} >= ${prev}`);
    prev = r;
  }
  // render yeniden denendi (ilerleme 0'a döndü): eski ölçüm atılır
  s = etaUpdate(s, 0, 21_000);
  assert.strictEqual(etaRemaining(s, 21_000), null);
  // sıfırın altına inmez
  s = etaUpdate(etaUpdate(null, 0, 0), 0.5, 5000);
  assert.strictEqual(etaRemaining(s, 999_000), 0);
});
