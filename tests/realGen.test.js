// Gerçekçi Video'da kendi ürettiğimiz sahneler: senaryo alanları, istemler ve Claude denetimleri. Claude sahtedir.
const test = require('node:test'), assert = require('node:assert');
const { cleanPlan, planMessages, applyTexts, cleanMark, cleanEdit, URET_MAX } = require('../src/realPlan'), GEN = require('../src/realGen');
const long = 'A hollowed pine log canoe rests on a misty river bank at dawn, wet moss, soft side light, natural wood grain.', uret = { kadraj: 'genis', resim: long, hareket: `${long} The camera holds still, then slowly pushes in.` };
const plan = (n, patch = () => ({})) => ({ ton: 'umut', baslik: 'Gemi', aciklama: 'Kısa.', cekimler: Array.from({ length: n }, (_, i) => ({ metin: 'Sabahın ilk yudumu beynimizde bir kapıyı aralar', yazi: i ? '' : 'Gemiler', tarif: 'kayık', arama: ['wooden boat river'], ...patch(i) })) }), req = { sure: 45, dil: 'tr' };
const uc = { nesneler: [{ ara: 'brass compass', boy: 0.1 }], plan: 'yakin', hareket: 'yaklas', ortam: 'ev' };

test('üretim: görüntü kaynağına göre sahneler denetlenir', () => {
  const some = (n) => plan(10, (i) => (i < n ? { uret } : {})), clean = (p, goruntu, more = {}) => cleanPlan(p, { ...req, uc: false, goruntu, ...more });
  assert.ok(clean(some(4), 'stok').cekimler.every((c) => !c.uret)); assert.strictEqual(clean(some(6), 'karisik').cekimler.filter((c) => c.uret).length, 6); assert.throws(() => clean(some(7), 'karisik'), /en fazla 6/);
  assert.throws(() => clean(some(9), 'uretim'), /10\. sahne.*uret/); assert.strictEqual(clean(some(10), 'uretim').cekimler.length, 10); assert.ok(clean(plan(10, (i) => (i === 3 ? { uc } : { uret })), 'uretim', { uc: true }).cekimler[3].uc);
  assert.throws(() => clean(plan(10, (i) => (i === 2 ? { uret, uc } : {})), 'karisik', { uc: true }), /ya 3B ya/); assert.throws(() => clean(plan(10, (i) => (i ? {} : { uret: { ...uret, resim: 'short' } })), 'karisik'), /1\. sahne.*resim/); assert.throws(() => clean(plan(10, (i) => (i ? {} : { uret: { ...uret, kadraj: 'orta' } })), 'karisik'), /kadraj/);
});
test('üretim: işaret ve oynama temizlenir, bozuk işaret planı düşürmez', () => {
  assert.deepStrictEqual(cleanMark({ tur: 'olcu', metre: 399.9 }), { tur: 'olcu', metre: 399.9 }); for (const bad of [{ tur: 'olcu', metre: -3 }, { tur: 'olcu', metre: 'x' }, { tur: 'olcu', metre: 5000 }, { tur: 'yıldız', ne: 'gemi' }, { tur: 'ok' }, 'ok', null]) assert.strictEqual(cleanMark(bad), null, JSON.stringify(bad));
  assert.deepStrictEqual(cleanMark({ tur: 'ok', ne: ` geminin   burnu ${'x'.repeat(200)}` }).ne.length, 80);
  assert.deepStrictEqual(cleanEdit({ renk: 'mor', yakin: 9, x: -1, y: 2, hiz: 0 }), { renk: 'dogal', yakin: 1.6, x: 0, y: 1, hiz: 0.4 }); assert.strictEqual(cleanEdit({ renk: 'dogal', yakin: 1, x: 0.5, y: 0.5, hiz: 1 }), null); assert.strictEqual(cleanEdit(undefined), null); assert.strictEqual(cleanEdit({ yakin: 'abc' }), null);
  const s = cleanPlan(plan(10, (i) => (i === 1 ? { isaret: { tur: 'olcu', metre: -3 } } : {})), { ...req, uc: false, goruntu: 'stok' }); assert.strictEqual(s.cekimler[1].isaret, undefined);
});
test('üretim: çeviri ve düzenleme üretim, işaret ve oynama alanlarını korur; eski kayıt değişmez', () => {
  const s = cleanPlan(plan(10, (i) => (i === 2 ? { uret, isaret: { tur: 'olcu', metre: 43 }, oynama: { renk: 'eski', yakin: 1.2, x: 0.3, y: 0.5, hiz: 0.8 } } : {})), { ...req, uc: false, goruntu: 'karisik' }), t = applyTexts(s, { cekimler: s.cekimler.map(() => ({ metin: 'The first morning sip quietly opens a door in our brain', yazi: 'Ships' })), baslik: 'Ships', aciklama: '' }, 'en');
  for (const k of ['uret', 'isaret', 'oynama']) assert.deepStrictEqual(t.cekimler[2][k], s.cekimler[2][k], k); const old = cleanPlan(plan(10), req); assert.ok(old.cekimler.every((c) => !('uret' in c) && !('isaret' in c) && !('oynama' in c)));
});
test('üretim: istem kaynağa göre değişir', () => {
  const sys = (goruntu) => planMessages({ konu: 'gemi', sure: 45, dil: 'tr', goruntu })[0].content; assert.match(sys('karisik'), /KENDİ ÜRETİMİMİZ/); assert.ok(sys('karisik').includes(`en fazla ${URET_MAX[45]} sahne`)); assert.doesNotMatch(sys('stok'), /KENDİ ÜRETİMİMİZ/); assert.match(sys('uretim'), /bütün sahneler/i); for (const g of ['stok', 'karisik']) assert.match(sys(g), /"isaret"/);
});
test('üretim: Claude yalnız var olan adayı seçer; stoktan fikir tarifi bozamaz', async () => {
  const story = cleanPlan(plan(10, (i) => (i < 2 ? { uret } : {})), { ...req, uc: false, goruntu: 'karisik' }), say = (...a) => { let n = 0; const seen = []; return { seen, chat: async (m) => { seen.push(m); return JSON.stringify(a[Math.min(n++, a.length - 1)]); } }; };
  assert.deepStrictEqual(await GEN.pickImages(story, [{ i: 0, n: 2 }], say({ secimler: [{ sahne: 1, secim: 5 }] }, { secimler: [{ sahne: 1, secim: 1 }] })), [{ i: 0, k: 1, resim: '' }]); await assert.rejects(() => GEN.pickImages(story, [{ i: 0, n: 2 }], say({ secimler: [{ sahne: 1, secim: -1, resim: 'kısa' }] })));
  assert.deepStrictEqual(await GEN.checkClips(story, [1], say({ sonuc: [{ sahne: 2, uygun: false, neden: 'eridi', hareket: long }] })), [{ i: 1, ok: false, neden: 'eridi', hareket: long }]);
  const a = say({ tarifler: [{ sahne: 1, resim: `${long} Golden haze.` }, { sahne: 2, resim: 'kısa' }] }), rows = [0, 1].map((i) => ({ i, list: [{ ad: 'boat' }] })); assert.deepStrictEqual(await GEN.enrich(story, rows, a), [{ i: 0, resim: `${long} Golden haze.` }]); assert.match(a.seen[0][0].content, /kopyalama/i);
  assert.deepStrictEqual(await GEN.recipe(story, 5, 'gece olsun', say({ kadraj: 'nesne', resim: long, hareket: long })), { kadraj: 'nesne', resim: long, hareket: long }); assert.match(GEN.framed(uret, 'resim'), /no face is visible/i); assert.match(GEN.framed({ ...uret, kadraj: 'nesne' }, 'resim'), /no people/i);
});
