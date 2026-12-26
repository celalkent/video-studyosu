// Ortak üretim döngüsü (Tarih Tanığı ve Gerçekçi Video) ile ekran kartı kilidi. Üretici sahtedir.
const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), path = require('path'), os = require('os');
const { makeScenes, stepper } = require('../src/sceneMaker'), { hold, line } = require('../src/gpuLock');

function setup({ fail = () => false, look = () => ({ ok: true }) } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'scene-test-')), drew = [], moved = [];
  const G = { drawImage: async ({ prompt, out }) => { drew.push(prompt); if (fail('resim', prompt, drew.length)) throw new Error('çizilemedi'); fs.writeFileSync(out, 'png'); }, animate: async ({ prompt, out }) => { moved.push(prompt); if (fail('hareket', prompt, moved.length)) throw new Error('üretilemedi'); fs.writeFileSync(out, 'klip'); return { sure: 5.92 }; }, still: (s, o) => { fs.writeFileSync(o, 'jpg'); return o; }, clipStills: () => [], board: async (f, o) => { fs.writeFileSync(o, 'pano'); return o; } };
  const run = (scenes, st, more = {}) => makeScenes({ scenes, st, dir, format: 'dikey', G, prompt: (i, k) => `${i} ${scenes[i][k]}`, pick: async (rows) => rows.map(({ i }) => ({ i, k: 0, resim: '' })), inspect: async (ids) => ids.map((i) => ({ i, neden: '', hareket: '', ...look(i, moved) })), keep: () => {}, check: () => {}, child: () => {}, stage: () => {}, each: async (_s, items, _n, work) => { for (const it of items) await work(it); }, browser: {}, tag: 'deneme', ...more });
  return { dir, drew, moved, run };
}
const A = { resim: 'kayık', hareket: 'dalga' }, B = { resim: 'gemi', hareket: 'duman' };

test('üretim döngüsü: üretilmeyecek sahne atlanır, bitmiş sahne yeniden üretilmez', async () => {
  const s = setup(); for (const f of ['r.png', 'k.mp4']) fs.writeFileSync(path.join(s.dir, f), 'x');
  const st = await s.run([A, null, B], [{ resim: 'r.png', klip: 'k.mp4', sure: 5.92, bakildi: true }, {}, {}]);
  assert.deepStrictEqual(s.drew, ['2 gemi', '2 gemi']); assert.deepStrictEqual(s.moved, ['2 duman']); assert.deepStrictEqual(st[1], {}); assert.ok(st[2].bakildi && fs.existsSync(path.join(s.dir, st[2].klip)));
  assert.strictEqual(fs.readdirSync(s.dir).filter((f) => /^(pano|ilk|kare)|\.png\.jpg$/.test(f)).length, 0, 'geçici dosya kalmaz');
});
test('üretim döngüsü: bir sahnenin hatası onFail ile atlanır, onFail yoksa iş durur', async () => {
  const bad = { fail: (k, p) => k === 'hareket' && p.startsWith('0') }, s = setup(bad), seen = [], st = await s.run([A, null, B], [{}, {}, {}], { onFail: (i, e) => { seen.push([i, e.message]); return true; } });
  assert.deepStrictEqual([st[0].vazgec, seen], [true, [[0, 'üretilemedi']]]); assert.ok(st[2].klip);
  const again = await s.run([A, null, B], st, { onFail: () => true }); assert.ok(again[0].vazgec); assert.strictEqual(s.moved.length, 2, 'vazgeçilen sahne yeniden denenmez'); await assert.rejects(() => setup(bad).run([A], [{}]), /üretilemedi/);
  const r = setup({ fail: (k, p) => k === 'resim' && p.startsWith('0') }), q = await r.run([A, B], [{}, {}], { onFail: () => true }); assert.ok(q[0].vazgec && q[1].klip);
});
test('üretim döngüsü: durdurma onFail ile yutulmaz', async () => {
  let stop = false; const s = setup({ fail: () => { stop = true; return true; } }); await assert.rejects(() => s.run([A, B], [{}, {}], { check: () => { if (stop) throw new Error('durduruldu'); }, onFail: () => true }), /durduruldu/);
});
test('üretim döngüsü: bozuk klip düzeltilmiş tarifle yenilenir, üç turda düzelmezse uyarı kalır', async () => {
  const scenes = [{ ...A }], s = setup({ look: () => ({ ok: false, neden: 'eridi', hareket: 'daha sakin' }) }), st = await s.run(scenes, [{}]); assert.deepStrictEqual(s.moved, ['0 dalga', '0 daha sakin', '0 daha sakin']); assert.strictEqual(st[0].uyari, 'eridi'); assert.ok(st[0].bakildi);
});
test('sorarak üretim: üç turda düzelmeyen resim hareketlendirilmez, onaylanınca sürer', async () => {
  const s = setup(), scenes = [{ ...A }, { ...B }], pick = async (rows) => rows.map(({ i }) => (i ? { i, k: 0, resim: '' } : { i, k: -1, resim: 'yeni tarif' })), st = await s.run(scenes, [{}, {}], { ask: true, pick });
  assert.ok(st[0].kotu && st[0].uyari && !st[0].klip); assert.deepStrictEqual(s.moved, ['1 duman']); delete st[0].kotu; await s.run(scenes, st, { ask: true, pick }); assert.ok(st[0].klip && !st[0].kotu); assert.strictEqual(s.drew.length, 8, 'resim yeniden çizilmez');
});
test('sorarak üretim: denetim yapılamazsa iş durur, klip korunur ve yalnız denetim yinelenir', async () => {
  const s = setup(), st = [{}], no = async () => { throw new Error('Claude yok'); }; await assert.rejects(() => s.run([{ ...A }], st, { ask: true, inspect: no }), (e) => /Devam et/.test(e.userMessage)); assert.ok(st[0].klip && !st[0].bakildi);
  await s.run([{ ...A }], st, { ask: true }); assert.ok(st[0].bakildi && !st[0].uyari); assert.strictEqual(s.moved.length, 1); await assert.rejects(() => s.run([{ ...A }], [{}], { ask: true, pick: no }), (e) => /Devam et/.test(e.userMessage)); assert.strictEqual(s.moved.length, 1);
});
test('üretim döngüsü: ek alanlar harekete gider, düzeltilen ikinci bölüm kullanılır, ilerleme bildirilir', async () => {
  const seen = [], parts = [], s = setup(), scenes = [{ ...A, devam: 'ilk' }], G = { drawImage: async ({ out }) => fs.writeFileSync(out, 'png'), animate: async (x, o) => { seen.push([x.devam, x.tempo]); o.onPart?.(0.5); fs.writeFileSync(x.out, 'k'); return { sure: 6.79, model: 'a14b' }; }, still: (a, o) => { fs.writeFileSync(o, 'j'); return o; }, clipStills: () => [], board: async (f, o) => { fs.writeFileSync(o, 'p'); return o; } };
  const st = await s.run(scenes, [{}], { G, ask: true, more: (i) => ({ devam: scenes[i].devam, tempo: 0.9 }), inspect: async (ids) => ids.map((i) => (seen.length < 2 ? { i, ok: false, neden: 'x', hareket: 'h', devam: 'düzeltildi' } : { i, ok: true })), each: async (_s, items, _n, work) => { for (const it of items) await work(it, (u) => parts.push(u)); } });
  assert.deepStrictEqual([seen, parts, st[0].model], [[['ilk', 0.9], ['düzeltildi', 0.9]], [0.5, 0.5], 'a14b']);
  const log = [], real = stepper((status, p, m) => log.push([p, m.kalan]), () => {}); await real('hareket', [{ i: 0 }, { i: 1 }], 2, async (_it, part) => part(0.5)); assert.deepStrictEqual(log.map(([p]) => p), [0, 25, 50, 75]); assert.strictEqual(log[0][1], null); assert.strictEqual(typeof log[1][1], 'number');
});
test('ekran kartı aynı anda tek işe verilir', () => {
  const r = hold('Tarih Tanığı'); assert.ok(r); assert.strictEqual(hold('Gerçekçi Video'), null); assert.match(line(), /Tarih Tanığı/); r(); const q = hold('Gerçekçi Video'); assert.ok(q); r(); assert.strictEqual(hold('x'), null, 'eski bırakma başkasının kilidini açmaz'); q();
});
