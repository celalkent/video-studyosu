// Ortak üretim döngüsü (Tarih Tanığı ve Gerçekçi Video) ile ekran kartı kilidi. Üretici sahtedir.
const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), path = require('path'), os = require('os');
const { makeScenes } = require('../src/sceneMaker'), { hold, line } = require('../src/gpuLock');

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
test('ekran kartı aynı anda tek işe verilir', () => {
  const r = hold('Tarih Tanığı'); assert.ok(r); assert.strictEqual(hold('Gerçekçi Video'), null); assert.match(line(), /Tarih Tanığı/); r(); const q = hold('Gerçekçi Video'); assert.ok(q); r(); assert.strictEqual(hold('x'), null, 'eski bırakma başkasının kilidini açmaz'); q();
});
