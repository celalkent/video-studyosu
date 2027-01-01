const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), os = require('os'), path = require('path'), http = require('http'), crypto = require('crypto');
const { indir, neden } = require('../scripts/indir');

const VERI = crypto.randomBytes(400_000), OZET = crypto.createHash('sha256').update(VERI).digest('hex');
const sunucu = (t, f) => new Promise((ok) => { let n = 0; const s = http.createServer((q, r) => f(q, r, ++n)).listen(0, '127.0.0.1', () => ok(`http://127.0.0.1:${s.address().port}/m.bin`)); t.after(() => { s.closeAllConnections(); s.close(); }); });
const hedef = (t) => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'indir-')); t.after(() => fs.rmSync(d, { recursive: true, force: true })); return path.join(d, 'alt', 'm.bin'); };
const AYAR = { araMs: 5, log: () => {}, yedek: () => false };
const ver = (q, r) => { const m = /bytes=(\d+)-/.exec(q.headers.range || ''), b = m ? VERI.subarray(+m[1]) : VERI; r.writeHead(m ? 206 : 200, { 'Content-Length': b.length }); return b; };

test('indirme: bağlantı kopunca vazgeçmez, kaldığı yerden sürer', async (t) => {
  const istek = [], url = await sunucu(t, (q, r, n) => { istek.push(q.headers.range || ''); if (n === 1) return q.socket.destroy(); const b = ver(q, r); if (n === 2) r.write(b.subarray(0, 150_000), () => setTimeout(() => r.destroy(), 30)); else r.end(b); }), out = hedef(t);
  await indir(url, out, OZET, AYAR);
  assert.ok(fs.readFileSync(out).equals(VERI)); assert.equal(istek.length, 3); assert.match(istek[2], /^bytes=[1-9]\d*-$/); assert.equal(fs.existsSync(`${out}.part`), false);
});
test('indirme: yanıt donarsa yeniden bağlanır', async (t) => {
  const url = await sunucu(t, (q, r, n) => { const b = ver(q, r); if (n === 1) r.write(b.subarray(0, 1000)); else r.end(b); }), out = hedef(t);
  await indir(url, out, OZET, { ...AYAR, sessizMs: 150 }); assert.ok(fs.readFileSync(out).equals(VERI));
});
test('indirme: Node bağlanamazsa Windows indiricisi denenir', async (t) => {
  const url = await sunucu(t, (q) => q.socket.destroy()), out = hedef(t); let c = 0;
  await indir(url, out, OZET, { ...AYAR, yedek: (u, part) => { c++; fs.writeFileSync(part, VERI); return true; } }); assert.equal(c, 1); assert.ok(fs.existsSync(out));
});
test('indirme: hiç bağlanamazsa nedeni ve ne yapılacağı yazılır', async (t) => {
  const url = await sunucu(t, (q) => q.socket.destroy());
  await assert.rejects(indir(url, hedef(t), OZET, { ...AYAR, deneme: 4 }), /127\.0\.0\.1 sitesine bağlanılamadı.*başka bir ağla deneyin/);
  assert.match(neden(Object.assign(new TypeError('fetch failed'), { cause: { code: 'ENOTFOUND' } }), 'https://huggingface.co/x'), /huggingface\.co.*ENOTFOUND/);
});
test('indirme: bozuk dosya kullanılmaz, olmayan adres hemen söylenir', async (t) => {
  const bozuk = await sunucu(t, (q, r) => r.end('bozuk')), out = hedef(t); await assert.rejects(indir(bozuk, out, OZET, AYAR), /bozuk/); assert.equal(fs.existsSync(out), false); assert.equal(fs.existsSync(`${out}.part`), false);
  let n = 0; const yok = await sunucu(t, (q, r) => { n++; r.writeHead(404).end(); }); await assert.rejects(indir(yok, hedef(t), OZET, AYAR), /HTTP 404/); assert.equal(n, 1);
});
