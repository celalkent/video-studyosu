// Güncelleme: eski sürümün dosyaları gider, kullanıcının hiçbir dosyasına dokunulmaz; düğme yalnız uygun durumda çalışır
const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), os = require('os'), path = require('path'), express = require('express');
const { yerlestir } = require('../scripts/yerlestir'), { registerUpdateRoutes, buyuk, ortam } = require('../src/guncelleme');

const dir = (t) => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'guncelle-')); t.after(() => fs.rmSync(d, { recursive: true, force: true })); return d; };
const put = (d, o) => { for (const [f, s] of Object.entries(o)) { fs.mkdirSync(path.dirname(path.join(d, f)), { recursive: true }); fs.writeFileSync(path.join(d, f), s); } return d; };
const has = (d, f) => fs.existsSync(path.join(d, f)), read = (d, f) => fs.readFileSync(path.join(d, f), 'utf8');
const V1 = { 'package.json': '1', 'server.js': '1', 'src/eski.js': '1', 'src/kalkan/a.js': '1', 'src/Ad.js': '1', 'style_profiles/v1-a.json': '1', 'assets/sfx/README.txt': '1' };
const V2 = { 'package.json': '2', 'server.js': '2', 'src/yeni.js': '2', 'src/ad.js': '2', 'style_profiles/v1-a.json': '2', 'assets/sfx/README.txt': '2' };
const MINE = { '.env': 'ADMIN_PASSWORD=x', 'Giris-Bilgileri.txt': 'x', 'data/users.json': 'x', 'data/ink/ayse/mk-1.mp4': 'x', 'out/admin/1/video_v1.mp4': 'x', 'cache/a': 'x', 'models/b.gguf': 'x', 'style_profiles/ayse/benim.json': 'x', 'assets/sfx/ses.mp3': 'x', 'src/kalkan/notum.txt': 'x', 'tools/piper-bin/p.exe': 'x', 'tatil.mp4': 'x' };

test('eski sürümün dosyaları silinir, videolar ve ayarlar dahil kullanıcının dosyaları aynen kalır', (t) => {
  const kok = dir(t); yerlestir(put(dir(t), V1), kok); put(kok, MINE);
  const r = yerlestir(put(dir(t), V2), kok);
  assert.deepEqual(r.silinen.sort(), ['src/eski.js', 'src/kalkan/a.js']); assert.ok(!has(kok, 'src/eski.js')); assert.equal(read(kok, 'src/ad.js'), '2', 'adı yalnız harf büyüklüğüyle değişen dosya silinmez');
  for (const [f, s] of Object.entries(V2)) assert.equal(read(kok, f), s, f); for (const [f, s] of Object.entries(MINE)) assert.equal(read(kok, f), s, f);
});

test('listesiz eski kurulumda hiçbir şey silinmez; bozuk ya da kötü niyetli liste korunan dosyalara uzanamaz', (t) => {
  const kok = put(dir(t), { ...V1, ...MINE }); assert.deepEqual(yerlestir(put(dir(t), V2), kok).silinen, []); assert.ok(has(kok, 'src/eski.js'));
  const dis = put(dir(t), { 'dis.txt': 'x' });
  put(kok, { 'araclar/dosyalar.json': JSON.stringify(['.env', 'data/users.json', 'DATA/ink/ayse/mk-1.mp4', 'out/admin/1/video_v1.mp4', `../${path.basename(dis)}/dis.txt`, path.join(dis, 'dis.txt'), 'src\\..\\..\\x', 5]) });
  assert.deepEqual(yerlestir(put(dir(t), V2), kok).silinen, []); assert.ok(has(dis, 'dis.txt')); for (const f of Object.keys(MINE)) assert.ok(has(kok, f), f);
});

test('yarıda kesilen güncelleme yinelenince eski dosyalar yine bulunur; eksik paket hiçbir şeyi değiştirmez', (t) => {
  const kok = dir(t); yerlestir(put(dir(t), V1), kok);
  assert.throws(() => yerlestir(put(dir(t), { 'server.js': '2' }), kok), /eksik/); assert.equal(read(kok, 'server.js'), '1');
  put(kok, { 'araclar/dosyalar.json': JSON.stringify([...new Set([...Object.keys(V1), ...Object.keys(V2)])]), 'src/yeni.js': '2' });
  yerlestir(put(dir(t), V2), kok); assert.ok(!has(kok, 'src/eski.js')); assert.deepEqual(JSON.parse(read(kok, 'araclar/dosyalar.json')).sort(), Object.keys(V2).sort());
});

test('sürüm karşılaştırması sayıyladır; kurulum .env değerlerini miras almaz', (t) => {
  assert.ok(buyuk('1.10.0', '1.9.9')); assert.ok(!buyuk('1.1.0', '1.1.0')); assert.ok(!buyuk('1.0.9', '1.1.0'));
  const d = put(dir(t), { '.env': 'NVIDIA_API_KEY=gizli\nPORT=3100\n' }), e = ortam(d, { PATH: 'p', NVIDIA_API_KEY: 'gizli', PORT: '3100' });
  assert.deepEqual(e, { PATH: 'p', VS_KLASOR: d, VS_GUNCELLE: '1' });
});

const win = { skip: process.platform !== 'win32' && 'yalnız Windows' };
function panel(t, { yeni = '1.2.0', bat = '@echo off\r\n', kurulu = true, git = false } = {}) {
  const root = put(dir(t), { 'surum.json': JSON.stringify({ surum: '1.1.0' }), ...(kurulu ? { 'araclar/node/node.exe': '' } : {}), ...(git ? { '.git/HEAD': '' } : {}) }), app = express(), log = { start: [], exit: 0 }, state = { busy: false };
  const old = process.env.ADMIN_USER; process.env.ADMIN_USER = 'patron'; t.after(() => { if (old === undefined) delete process.env.ADMIN_USER; else process.env.ADMIN_USER = old; });
  app.locals.isler = [() => state.busy]; app.use((req, res, next) => { req.session = { user: req.get('x-user') || 'patron' }; next(); });
  registerUpdateRoutes(app, { root, start: (...a) => log.start.push(a), exit: () => { log.exit++; }, fetchImpl: async (u) => { if (!yeni) throw new Error('ağ yok'); return u.endsWith('.json') ? Response.json({ surum: yeni, yenilikler: { tr: ['a', 5], en: ['b'] } }) : new Response(bat); } });
  const server = app.listen(0); t.after(() => server.close());
  const call = async (method, user) => { const r = await fetch(`http://127.0.0.1:${server.address().port}/api/guncelleme`, { method, headers: user ? { 'x-user': user } : {} }); return { status: r.status, body: await r.json() }; };
  return { call, log, state, root };
}

test('yeni sürüm görünür; düğme kurulumu başlatıp paneli kapatır, ikinci basış yeni kurulum açmaz', win, async (t) => {
  const { call, log, root } = panel(t); assert.deepEqual((await call('GET')).body, { surum: '1.1.0', olur: true, yonetici: true, yeni: { surum: '1.2.0', yenilikler: { tr: ['a'], en: ['b'] } } });
  assert.equal((await call('POST')).status, 202); assert.equal((await call('POST')).status, 409); await new Promise((r) => setTimeout(r, 700));
  assert.equal(log.start.length, 1); assert.equal(log.start[0][1], root); assert.equal(read(path.dirname(log.start[0][0]), 'VideoStudyosuKur.bat'), '@echo off\r\n'); assert.equal(log.exit, 1);
  fs.rmSync(path.dirname(log.start[0][0]), { recursive: true });
});

test('güncelleme başlamaz: video hazırlanırken, yönetici olmayana, git deposunda, güncelken, indirme bozukken', win, async (t) => {
  const a = panel(t); a.state.busy = true; assert.equal((await a.call('POST')).status, 409); a.state.busy = false; assert.equal((await a.call('POST', 'ayse')).status, 403);
  const g = panel(t, { git: true }); assert.equal((await g.call('GET')).body.olur, false); assert.equal((await g.call('POST')).status, 400);
  const k = panel(t, { kurulu: false }); assert.equal((await k.call('POST')).status, 400);
  const s = panel(t, { yeni: '1.1.0' }); assert.equal((await s.call('GET')).body.yeni, null); assert.equal((await s.call('POST')).status, 409);
  const b = panel(t, { bat: '<html>404</html>' }); assert.equal((await b.call('POST')).status, 502); assert.equal((await b.call('POST')).status, 502, 'hata sonrası yeniden denenebilir');
  const n = panel(t, { yeni: null }); assert.deepEqual((await n.call('GET')).body, { surum: '1.1.0', olur: true, yonetici: true, yeni: null, ulasilamadi: true });
  for (const x of [a, g, k, s, b, n]) assert.deepEqual([x.log.start.length, x.log.exit], [0, 0]);
});

test('yayımlanan surum.json geçerli ve iki dilde', () => {
  const o = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'surum.json'), 'utf8')); assert.match(o.surum, /^\d+\.\d+\.\d+$/); assert.ok(o.yenilikler.tr.length); assert.equal(o.yenilikler.tr.length, o.yenilikler.en.length);
});

test('yama notları: en üstteki sürüm yayımlanan sürümdür, sıra yeniden eskiye, her not iki dilde', () => {
  const read = (f) => JSON.parse(fs.readFileSync(path.join(__dirname, '..', f), 'utf8')), N = read('yamalar.json'); assert.equal(N[0].surum, read('surum.json').surum);
  N.forEach((n, i) => {
    assert.match(n.tarih, /^\d{4}-\d\d-\d\d$/); if (i) assert.ok(buyuk(N[i - 1].surum, n.surum), n.surum);
    const K = ['yeni', 'iyilestirme', 'duzeltme'].filter((k) => n[k]); assert.ok(K.length); assert.deepEqual(Object.keys(n).sort(), ['surum', 'tarih', ...K].sort()); for (const k of K) { assert.ok(n[k].tr.length); assert.equal(n[k].tr.length, n[k].en.length, `${n.surum} ${k}`); }
  });
});
