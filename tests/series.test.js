// Seriler: konu hariç kaydedilmiş video ayarları (kullanıcı başına, sunucuda)
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'series-test-'));
process.env.USERS_FILE = path.join(tmp, 'users.json');
process.env.OUT_DIR = path.join(tmp, 'out');
process.env.CHARACTERS_DIR = path.join(tmp, 'characters');
process.env.SERIES_DIR = path.join(tmp, 'series');
process.env.SESSION_SECRET = 'test-secret';

const users = require('../src/users');
const { createApp } = require('../server');
const series = require('../src/series');

users.addUser('seri', 'dogru-sifre-123');
users.addUser('baskasi', 'dogru-sifre-123');
const app = createApp({ chat: async () => '{}', renderVideo: async () => {}, buildAudio: async (s) => ({ scenes: s.scenes, audio: null, warnings: [] }) });
let server;
let base;
test.before(async () => {
  server = app.listen(0);
  await new Promise((r) => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
});
test.after(() => { server.close(); fs.rmSync(tmp, { recursive: true, force: true }); });
async function login(u) {
  const r = await fetch(`${base}/api/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: u, password: 'dogru-sifre-123' }) });
  return r.headers.get('set-cookie').split(';')[0];
}
async function req(method, url, body, cookie) {
  const r = await fetch(base + url, { method, headers: { 'Content-Type': 'application/json', Cookie: cookie }, body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, data: await r.json().catch(() => null) };
}
const SETTINGS = { audience: 'Çocuk', style: 'sade', styleProfileId: 'builtin-sade', styleProfileName: 'Sade', characterIds: ['aaaaaaaaaaaa', 'bad', 'bbbbbbbbbbbb', 'cccccccccccc'], locationProps: ['mikroskop'], autoLocations: true, format: 'yatay', engine: '2d', duration: 45, narration: true, voice: 'tr-TR-EmelNeural', speechRate: 1.1, topic: 'konu saklanmaz', evil: '<script>' };

test('cleanSettings: yalnızca bilinen alanlar ve geçerli değerler; konu saklanmaz', () => {
  const s = series.cleanSettings(SETTINGS);
  assert.strictEqual(s.topic, undefined);
  assert.strictEqual(s.evil, undefined);
  assert.deepStrictEqual(s.characterIds, ['aaaaaaaaaaaa', 'bbbbbbbbbbbb'], 'geçersiz atılır, en fazla 2');
  assert.strictEqual(s.duration, 45);
  assert.strictEqual(series.cleanSettings({ duration: 37, format: 'dikey' }).duration, undefined);
  assert.throws(() => series.cleanSettings({ foo: 1 }), (e) => e.code === 'SERIES_INVALID');
  assert.throws(() => series.cleanSettings(null), (e) => e.code === 'SERIES_INVALID');
});

test('API: kaydet, aynı adla güncelle, listele, sil; başka kullanıcı göremez', async () => {
  const cookie = await login('seri');
  assert.strictEqual((await req('POST', '/api/series', { name: '  ', settings: SETTINGS }, cookie)).data.code, 'NAME_REQUIRED');
  const a = await req('POST', '/api/series', { name: 'Haftalık bilim', settings: SETTINGS }, cookie);
  assert.strictEqual(a.status, 201, JSON.stringify(a.data));
  assert.strictEqual(a.data.series.settings.topic, undefined);
  const b = await req('POST', '/api/series', { name: 'haftalık BİLİM', settings: { ...SETTINGS, duration: 60 } }, cookie);
  assert.strictEqual(b.status, 200);
  assert.strictEqual(b.data.updated, true);
  assert.strictEqual(b.data.series.id, a.data.series.id);
  const list = await req('GET', '/api/series', null, cookie);
  assert.strictEqual(list.data.series.length, 1);
  assert.strictEqual(list.data.series[0].settings.duration, 60);
  const other = await login('baskasi');
  assert.strictEqual((await req('GET', '/api/series', null, other)).data.series.length, 0);
  assert.strictEqual((await req('DELETE', `/api/series/${a.data.series.id}`, null, other)).status, 404);
  assert.strictEqual((await req('DELETE', `/api/series/${a.data.series.id}`, null, cookie)).status, 200);
  assert.strictEqual((await req('GET', '/api/series', null, cookie)).data.series.length, 0);
  assert.strictEqual((await req('DELETE', '/api/series/../../x', null, cookie)).status, 404);
});

test('Sınır: kullanıcı başına en fazla 20 seri', () => {
  for (let i = 0; i < series.MAX_SERIES; i++) series.upsert('sinir', { name: `S${i}`, settings: { duration: 30 } });
  assert.throws(() => series.upsert('sinir', { name: 'fazla', settings: { duration: 30 } }), (e) => e.code === 'SERIES_TOO_MANY');
  assert.strictEqual(series.upsert('sinir', { name: 's0', settings: { duration: 15 } }).updated, true, 'aynı ad sınırı aşmaz');
});
