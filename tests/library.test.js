// Projeler sayfası: her tarzın videosu tek listede, yayın durumuyla
const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), os = require('os'), path = require('path');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'kitaplik-')), DATA = path.join(tmp, 'data');
Object.assign(process.env, { USERS_FILE: path.join(tmp, 'users.json'), DATA_DIR: DATA, OUT_DIR: path.join(tmp, 'out'), CHARACTERS_DIR: path.join(tmp, 'characters'), BATCHES_DIR: path.join(tmp, 'batches'), SOCIAL_DIR: path.join(tmp, 'social'), SESSION_SECRET: 'test-secret' });
const express = require('express'), { studioPublish } = require('../src/studioPublish'), { registerLibraryRoutes } = require('../src/library'), social = require('../src/social');
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));

function setup(t) {
  const app = express(); app.locals.yayin = new Map(); app.use(express.json()); app.use((req, res, next) => { req.session = { user: req.get('x-user') || 'ayse' }; next(); });
  const studio = (name) => {
    const fileOf = (user, id, ext = 'json') => path.join(DATA, name, user, `${id}.${ext}`), load = (user, id) => { try { return JSON.parse(fs.readFileSync(fileOf(user, id), 'utf8')); } catch { return null; } };
    studioPublish(app, `/api/${name}`, { load, fileOf, source: () => ({}) });
    return (user, v, files, at) => { fs.mkdirSync(path.dirname(fileOf(user, 'x')), { recursive: true }); fs.writeFileSync(fileOf(user, v.id), JSON.stringify(v)); for (const f of files) { fs.writeFileSync(fileOf(user, v.id, f), 'x'); fs.utimesSync(fileOf(user, v.id, f), new Date(at), new Date(at)); } };
  };
  const put = { ink: studio('ink'), pixel: studio('pixel'), witness: studio('witness') };
  registerLibraryRoutes(app);
  const server = app.listen(0); t.after(() => { server.close(); fs.rmSync(DATA, { recursive: true, force: true }); fs.rmSync(process.env.SOCIAL_DIR, { recursive: true, force: true }); });
  const call = async (method, url, body, user = 'ayse') => { const r = await fetch(`http://127.0.0.1:${server.address().port}${url}`, { method, headers: { 'Content-Type': 'application/json', 'x-user': user }, body: body && JSON.stringify(body) }); return { status: r.status, body: await r.json() }; };
  return { put, call };
}
const story = (baslik, more) => ({ baslik, dil: 'tr', sure: 45, ...more });

test('her tarzın videosu en yeniden eskiye tek listede; tarz kendi sayfasını gösterir', async (t) => {
  const { put, call } = setup(t);
  put.pixel('ayse', { id: 'px-1', konu: 'kalp', story: story('Kalp') }, ['mp4'], '2027-01-01T10:00:00Z');
  put.ink('ayse', { id: 'mk-1', konu: 'gece', story: story('Gece', { gorunum: 'fener' }) }, ['mp4'], '2027-01-03T10:00:00Z');
  put.ink('ayse', { id: 'mk-2', konu: 'kraken', story: story('Kraken') }, ['mp4'], '2027-01-02T10:00:00Z');
  put.witness('ayse', { id: 'tt-1', konu: 'fetih', videolar: ['tr-dikey', 'en-dikey'], story: { baslik: { tr: 'Fetih', en: 'Conquest' } }, sure: 60 }, ['tr-dikey.mp4', 'en-dikey.mp4'], '2026-12-30T10:00:00Z');
  put.ink('ayse', { id: 'mk-3', konu: 'yarım', story: story('Yarım') }, [], 0); // dosyası olmayan video listeye girmez
  put.ink('baska', { id: 'mk-9', konu: 'x', story: story('Başkasının') }, ['mp4'], '2027-01-04T10:00:00Z');
  const { body: { videos } } = await call('GET', '/api/library');
  assert.deepEqual(videos.map((v) => [v.kaynak, v.sayfa, v.id, v.durum]), [['ink', 'fener', 'mk-1', 'yok'], ['ink', 'ink', 'mk-2', 'yok'], ['pixel', 'pixel', 'px-1', 'yok'], ['witness', 'witness', 'tt-1', 'yok']]);
  const w = videos[3]; assert.deepEqual(w.klipler.map((k) => k.dil), ['tr', 'en']); assert.match(w.klipler[1].adres, /^\/api\/witness\/tt-1\/video\?f=en-dikey&v=\d+$/); assert.match(w.kapak, /^\/api\/witness\/tt-1\/poster\?f=tr-dikey&v=\d+$/);
  assert.equal(videos[0].sure, 45); assert.ok(!JSON.stringify(videos).includes('kitaplik-'), 'dosya yolu panele gitmez');
});

test('yayın durumu sıradan okunur; elle yüklenen video işaretlenir, işaret geri alınır', async (t) => {
  const { put, call } = setup(t); for (const id of ['a', 'b', 'c', 'd']) put.ink('ayse', { id, konu: id, story: story(id) }, ['mp4'], '2027-01-01T10:00:00Z');
  const q = (video, durum, more) => ({ id: `${video}${durum}`, kaynak: 'ink', video, platform: 'youtube', durum, ...more });
  social.save({ ...social.load('ayse'), sira: [q('a', 'yayinda', { url: 'https://youtu.be/1' }), q('a', 'hata'), q('b', 'onay'), q('c', 'hata')] });
  const state = async () => Object.fromEntries((await call('GET', '/api/library')).body.videos.map((v) => [v.id, v.durum]));
  assert.deepEqual(await state(), { a: 'yayinda', b: 'sirada', c: 'hata', d: 'yok' });
  assert.deepEqual((await call('GET', '/api/library')).body.videos.find((v) => v.id === 'a').yayinlar, [{ platform: 'youtube', url: 'https://youtu.be/1' }]);
  assert.equal((await call('POST', '/api/library/ink/d/yayinda', { acik: true })).status, 200); assert.equal((await state()).d, 'yayinda');
  assert.equal(social.load('ayse').sira.length, 4, 'yayın sırası bozulmaz');
  await call('POST', '/api/library/ink/d/yayinda', { acik: false }); assert.equal((await state()).d, 'yok');
  assert.equal((await call('POST', '/api/library/ink/yok/yayinda', { acik: true })).status, 404);
  assert.equal((await call('POST', '/api/library/ink/d/yayinda', { acik: true }, 'baska')).status, 404);
});
