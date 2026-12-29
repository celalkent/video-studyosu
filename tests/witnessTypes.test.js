// Tarih Tanığı türleri: senaryo kuralları, sorular ve taslağın yeniden yazılması. Claude sahtedir.
const test = require('node:test'), assert = require('node:assert');
const P = require('../src/witnessPlan'), T = require('../src/witnessTypes'), { witnessPlan: plan, longText: long } = require('./helpers/fixtures');
const clean = (p, tur = 'gizli', sure = 30) => P.cleanPlan(p, { sure, tur }), edit = (f, n = 5) => { const p = plan(n); f(p); return p; };

test('türler: her türün kuralı isteme girer, ötekilerinki girmez', () => {
  assert.deepStrictEqual(T.TYPE_IDS, ['gizli', 'halk', 'olay', 'gun', 'yer']);
  for (const tur of T.TYPE_IDS) { const s = P.planMessages({ konu: 'Fetih', sure: 42, tur })[0].content; assert.ok(s.includes(T.TYPES[tur].kural), tur); for (const x of T.TYPE_IDS) if (x !== tur) assert.ok(!s.includes(T.TYPES[x].kural), `${tur}/${x}`); assert.match(s, /Tam 6 sahne/); }
});
test('türler: olayda tam bir doruk vardır ve yalnız o hızlanır', () => {
  assert.throws(() => clean(plan(), 'olay'), /doruk/); assert.throws(() => clean(edit((p) => { p.sahneler[1].doruk = p.sahneler[2].doruk = true; }), 'olay'), /doruk/);
  const s = clean(edit((p) => { p.sahneler[3].doruk = true; }), 'olay'); assert.deepStrictEqual(s.sahneler.map((_, i) => T.tempoOf(s, i)), [0.75, 0.75, 0.75, 0.9, 0.75]);
  const g = clean(edit((p) => { p.sahneler[3].doruk = true; })); assert.strictEqual(T.tempoOf(g, 3), 0.75, 'gizli çekim hızlanmaz'); assert.strictEqual(T.tempoOf({ sahneler: [{}] }, 0), 0.75);
});
test('türler: sabit kişi ya da yer tarife girer; aynı yerde yıllar farklıdır', () => {
  assert.throws(() => clean(edit((p) => { p.sabit = ''; }), 'gun'), /sabit/); assert.throws(() => clean(plan(), 'yer'), /yıl/);
  const y = clean(edit((p) => p.sahneler.forEach((s, i) => { s.alt = { tr: `${500 + i * 300}`, en: `${500 + i * 300}` }; })), 'yer'); assert.ok(y.sahneler.every((s) => s.sabit)); assert.ok(P.framed(y.sahneler[0], 'resim', T.fixedOf(y, 0)).includes(y.sabit));
  assert.throws(() => clean(plan(), 'halk'), /sabit/); const h = clean(edit((p) => { p.sahneler[0].sabit = p.sahneler[4].sabit = true; }), 'halk'); assert.deepStrictEqual(h.sahneler.map((_, i) => !!T.fixedOf(h, i)), [true, false, false, false, true]); assert.strictEqual(T.fixedOf(clean(plan()), 0), '');
});
test('türler: sahneler hep kameraya bakarak bitmez; gülle ve patlama tarif edilemez', () => {
  assert.throws(() => clean(edit((p) => { p.sahneler[0].bitis = p.sahneler[2].bitis = 'kameraya'; })), /kameraya/); assert.strictEqual(clean(edit((p) => { p.sahneler[2].bitis = 'kameraya'; })).sahneler[2].bitis, 'kameraya');
  for (const w of ['A cannonball hits the wall.', 'Huge explosion.', 'The tower explodes.', 'Bombs fall.']) for (const k of ['resim', 'hareket', 'devam']) assert.throws(() => clean(edit((p) => { p.sahneler[1][k] = `${long} ${w}`; })), /2\. sahne.*yazılamaz/, `${k}: ${w}`);
  for (const k of ['devam', 'neden', 'goster']) assert.throws(() => clean(edit((p) => { delete p.sahneler[1][k]; })), /2\. sahne/, k);
});
test('taslak: yeniden yazarken eski taslak, istek ve verilen cevaplar gider', async () => {
  const onceki = clean(plan()); let seen = ''; const s = await P.planWitness({ konu: 'Fetih', sure: 30, tur: 'gizli', cevaplar: [{ soru: 'Nereden bakalım?', cevap: 'Haliçten' }, { soru: 'Kim olsun?', cevap: '' }], onceki, istek: 'kadın da olsun' }, { chat: async (m) => { seen = m[1].content; return JSON.stringify(plan()); } });
  assert.strictEqual(s.tur, 'gizli'); assert.match(seen, /Nereden bakalım\? → Haliçten/); assert.match(seen, /Kim olsun\? → sen karar ver/); assert.match(seen, /kadın da olsun/); assert.ok(seen.includes(onceki.sahneler[4].yer.tr));
});
test('sorular: konuya özel 3-5 soru, her birinde 2-4 seçenek; bozuk yanıt yeniden sorulur', async () => {
  const q = (n, m = 3) => ({ sorular: Array.from({ length: n }, (_, i) => ({ soru: `Soru ${i + 1}?`, secenekler: Array.from({ length: m }, (_, k) => `Seçenek ${k + 1}`) })) }), A = [q(2), q(4, 1), q(4)]; let n = 0, sys = '';
  const out = await P.askQuestions({ konu: 'Fetih', sure: 42, tur: 'halk', dil: 'en' }, { chat: async (m) => { sys = m[0].content; return JSON.stringify(A[n++]); } }); assert.strictEqual(n, 3); assert.deepStrictEqual([out.length, out[3]], [4, { soru: 'Soru 4?', secenekler: ['Seçenek 1', 'Seçenek 2', 'Seçenek 3'] }]); assert.match(sys, /İngilizce/); assert.ok(sys.includes(T.TYPES.halk.kural));
});
test('resim denetimi: ağır kusurlu aday seçilemez; anlatılan şey ve cümle denetime gider', async () => {
  const s = clean(plan()); s.sahneler[1].metin = { tr: 'Gemiler karadan geldi.', en: 'x' }; const A = [{ sahne: 2, kusurlar: 'mavi duman', agir: true, secim: 0 }, { sahne: 2, kusurlar: 'mavi duman', agir: true, secim: -1, resim: long }]; let n = 0, m0 = null;
  assert.deepStrictEqual(await P.pickImages(s, [{ i: 1, n: 2 }], { chat: async (m) => { m0 = m; return JSON.stringify({ secimler: [A[n++]] }); } }), [{ i: 1, k: -1, resim: long }]); assert.strictEqual(n, 2); assert.match(m0[1].content, /Taş 2 kalkıyor/); assert.match(m0[1].content, /Gemiler karadan geldi/);
});
test('yakın çekimin ikinci yarısı: kamera yüzde kalır; bel, ayak ve geri çekilme tarif edilemez', async () => {
  const s = clean(plan()), a = s.sahneler[0], b = s.sahneler[1]; a.sabit = true; const d = P.framed(a, 'devam', 'A woman with a rope belt.');
  assert.match(d, /^Tight close-up/); assert.ok(d.endsWith(a.devam)); assert.doesNotMatch(d, /belt|quarter of the picture/); assert.match(P.framed(b, 'devam', 'A stone wall.'), /^Wide shot.*A stone wall\./);
  for (const w of ['The camera never pulls back.', 'Her rope belt is visible.', 'Her waist is hidden.']) { assert.throws(() => clean(edit((p) => { p.sahneler[0].devam += ` ${w}`; })), /1\. sahne devam/); clean(edit((p) => { p.sahneler[1].devam += ` ${w}`; })); }
  let n = 0; const r = await P.checkClips(s, [0], { chat: async () => JSON.stringify({ sonuc: [{ sahne: 1, uygun: false, neden: 'x', hareket: long, devam: n++ ? long : `${long} The camera does not pull back.` }] }) }); assert.strictEqual(n, 2); assert.strictEqual(r[0].devam, long);
});
test('anlatım: cümleler türün ağzıyla istenir; eski videoda ek kural yoktur', async () => {
  const s = clean(edit((p) => { p.sahneler[0].sabit = p.sahneler[1].sabit = true; }), 'halk'), ask = async (story) => { let sys = ''; await P.writeLines(story, { chat: async (m) => { sys = m[0].content; return JSON.stringify({ cumleler: story.sahneler.map((_, i) => ({ sahne: i + 1, tr: `Cümle ${i}.`, en: `Line ${i}.` })) }); } }); return sys; };
  assert.ok((await ask(s)).includes(T.TYPES.halk.soz)); const { tur, ...old } = s; assert.ok(!(await ask(old)).includes('AĞIZ')); assert.ok(tur);
});
test('kalabalık: dev özne ve kalabalığın içinden kendi çerçevesiyle tarif edilir; denetimler dört kadrajı da tanır', async () => {
  const s = clean(edit((p) => { p.sahneler[1].kadraj = 'dev'; p.sahneler[2].kadraj = 'kalabalik'; })); assert.match(P.framed(s.sahneler[1], 'resim'), /^Epic wide shot.*colossal subject.*tiny.*Prehistoric/); assert.match(P.framed(s.sahneler[2], 'devam'), /^Shot from inside a dense crowd.*face is large.*Prehistoric/);
  const { propsOf } = require('../src/witnessVideo'), x = propsOf({ story: s, dil: 'tr', format: 'dikey', klipler: s.sahneler.map(() => ({ dosya: 'k', sure: 6.79, model: 'a14b' })), base: '' }); assert.deepStrictEqual(x.sahneler.map((y) => y.yakin), [true, false, true, false, true], 'yazı öndeki yüzü örtmez');
  const seen = []; await P.pickImages(s, [{ i: 1, n: 1 }], { chat: async (m) => { seen.push(m[0].content); return JSON.stringify({ secimler: [{ sahne: 2, secim: 0 }] }); } }); await P.checkClips(s, [1], { chat: async (m) => { seen.push(m[0].content); return JSON.stringify({ sonuc: [{ sahne: 2, uygun: true }] }); } }); for (const sys of seen) for (const k of ['yakin', 'dev', 'kalabalik']) assert.ok(sys.includes(`"${k}"`), k);
  assert.match(P.planMessages({ konu: 'Fetih', sure: 60 })[0].content, /"dev"[^]*"kalabalik"/);
});
test('kalabalık: geniş çekim bir videoda en çok üçte birdir; aynı yer farklı çağ türünde sınır yoktur', () => {
  const wide = (p, k = 4) => p.sahneler.forEach((s, i) => { s.kadraj = i < k ? 'genis' : 'yakin'; }), nine = edit((p) => wide(p), 9); assert.throws(() => clean(nine, 'gizli', 60), /en fazla 3 sahne "genis"/); clean(edit((p) => wide(p, 3), 9), 'gizli', 60);
  clean(edit((p) => { wide(p); p.sahneler.forEach((s, i) => { s.alt = { tr: `${500 + i}`, en: `${500 + i}` }; }); }, 9), 'yer', 60);
});
