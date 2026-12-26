// İzletme kuralı: ilk cümle kısa olur, selamla ya da marka adıyla başlamaz.
const test = require('node:test');
const assert = require('node:assert');
const { checkHook, requestPlan, withWatch } = require('../src/hook');

test('ilk cümle: 9 kelimeyi geçen, selamla ya da marka adıyla başlayan geri çevrilir', () => {
  for (const s of ['Kahven sabah neden acı geliyor?', 'Bir iki üç dört beş altı yedi sekiz dokuz.', 'Kısa bir söz! Sonra gelen cümle istediği kadar uzun olabilir, ona kimse karışmaz burada.', 'Hiç uyumadan kaç gün dayanırsın?', 'Selamet yolu uzundur.']) assert.doesNotThrow(() => checkHook(s, { ad: 'Örnek Kahve' }), s);
  assert.throws(() => checkHook('Bir iki üç dört beş altı yedi sekiz dokuz on.'), /9 kelime/);
  for (const s of ['Merhaba, bugün kahveyi anlatacağız.', 'MERHABA arkadaşlar!', 'İyi günler dostlar.', 'Hello everyone, coffee time.', 'Bu videoda kahveyi göreceğiz.', 'In this video we brew.']) assert.throws(() => checkHook(s), /selam/, s);
  for (const s of ['Örnek Kahve ile tanışın.', "örnek kahve'nin sırrı ne?"]) assert.throws(() => checkHook(s, { ad: 'Örnek Kahve' }), /marka/, s);
  assert.doesNotThrow(() => checkHook('Örnek kahveler masada soğuyor.', { ad: 'Örnek Kahve' }), 'marka adı sözcük olarak aranır');
});

test('plan isteği: kötü açılış yeniden yazdırılır, hiç düzelmezse elde kalan sağlam plan kullanılır', async () => {
  const ask = (lines) => { const sent = []; return { sent, run: () => requestPlan([{ role: 'user', content: 'x' }], (o) => { if (!o.ok) throw new Error('bozuk plan'); return { story: o.ilk }; }, (r) => r.story, { chat: async (m) => { sent.push(m); const l = lines[sent.length - 1]; if (l instanceof Error) throw l; return JSON.stringify(l); }, log: {}, maxAttempts: 3 }) }; };
  const good = { ok: 1, ilk: 'Kahven neden acı?' }, bad = { ok: 1, ilk: 'Merhaba dostlar.' };
  const a = ask([bad, good]); assert.strictEqual((await a.run()).story, good.ilk); assert.match(a.sent[1].at(-1).content, /selam/);
  const b = ask([bad, { ok: 0 }, { ok: 0 }]); assert.strictEqual((await b.run()).story, bad.ilk, 'video açılış cümlesi yüzünden kaybedilmez');
  const c = ask([bad, new Error('sınır doldu')]); assert.strictEqual((await c.run()).story, bad.ilk);
  await assert.rejects(ask([{ ok: 0 }, { ok: 0 }, { ok: 0 }]).run(), /bozuk plan/);
  const d = ask([{ ok: 1 }]); assert.strictEqual((await d.run()).story, undefined, 'açılış cümlesi olmayan yanıt (uygun değil) geçer');
});

test('istem: izletme kuralları sistem mesajına eklenir, öteki mesajlar aynı kalır', () => {
  const m = [{ role: 'system', content: 'S' }, { role: 'user', content: 'U' }], w = withWatch(m, { marka: true });
  assert.match(w[0].content, /^S\n[\s\S]*en çok 9 kelime[\s\S]*marka adı[\s\S]*sona yakın/); assert.deepStrictEqual(w[1], m[1]); assert.strictEqual(m[0].content, 'S');
  assert.doesNotMatch(withWatch(m, { sessiz: true })[0].content, /9 kelime/); assert.match(withWatch(m, { sessiz: true })[0].content, /sona yakın/);
});
