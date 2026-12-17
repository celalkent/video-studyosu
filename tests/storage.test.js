// Depolama: kullanım özeti ve eski sürüm temizliği (kayıt ve numaralar korunur, en son sürüme dokunulmaz).
const { LOC } = require('./helpers/fixtures');
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'depo-'));
process.env.USERS_FILE = path.join(tmp, 'users.json');
process.env.OUT_DIR = path.join(tmp, 'out');
process.env.CHARACTERS_DIR = path.join(tmp, 'characters');
process.env.BATCHES_DIR = path.join(tmp, 'batches');
process.env.SESSION_SECRET = 'test-secret';

const users = require('../src/users');
const { createApp } = require('../server');
users.addUser('depocu', 'dogru-sifre-123');

function fakeChat(msgs) {
  const sys = msgs[0].content;
  if (sys.startsWith('Sen eğitici video senaryolarının seslendirme metnini düzelten')) return Promise.resolve('{"fixes": []}');
  if (sys.includes('yazım ve anlam denetçisisin')) return Promise.resolve('{"scenes": []}');
  return Promise.resolve(JSON.stringify({
    title: 'Kalp',
    plan: { mood: 'sıcak', palette: ['#f4a261', '#e9c46a', '#fff1e0'], characters: ['ogretmen'], background: 'ic-mekan' },
    scenes: [0, 1, 2].map((i) => ({ seconds: 5, location: LOC(i), narration: `Kalp kanı vücuda pompalar, bu ${i + 1}. sahnedir.`, motion: 'zoom-in', character_pose: 'talk' })),
  }));
}
const MB = 1024 * 1024;
const app = createApp({ chat: fakeChat, renderVideo: async (s, file, h = {}) => { h.onStart?.(); fs.writeFileSync(file, Buffer.alloc(MB)); }, buildAudio: async (s) => ({ scenes: s.scenes, audio: null, warnings: [] }), qualityReport: () => ({ status: 'ok', checks: [] }), rateLimitPerMin: 20 });
let server;
let base;
test.before(async () => {
  server = app.listen(0);
  await new Promise((r) => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
});
test.after(() => { app.locals.batches.stop(); server.close(); fs.rmSync(tmp, { recursive: true, force: true }); });
async function login(u) {
  const r = await fetch(`${base}/api/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: u, password: 'dogru-sifre-123' }) });
  return r.headers.get('set-cookie').split(';')[0];
}
async function req(method, url, body, cookie) {
  const r = await fetch(base + url, { method, headers: { 'Content-Type': 'application/json', Cookie: cookie }, body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, data: await r.json().catch(() => null) };
}
async function waitJob(id, cookie) {
  for (let i = 0; i < 300; i++) {
    const j = (await req('GET', `/api/jobs/${id}`, null, cookie)).data;
    if (['done', 'error'].includes(j.status)) return j;
    await new Promise((x) => setTimeout(x, 30));
  }
  throw new Error('iş bitmedi');
}

test('Depolama: kullanım özeti, eski sürüm temizliği, temizlenen sürüme geri dönülemez, numaralar korunur', async () => {
  const cookie = await login('depocu');
  const r = await req('POST', '/api/videos', { topic: 'Kalbimiz nasıl çalışır', duration: 15, audience: 'Herkes', styleProfileId: 'builtin-sade', narration: false, format: 'dikey', autoApproveLocations: true }, cookie);
  assert.strictEqual(r.status, 202, JSON.stringify(r.data));
  assert.strictEqual((await waitJob(r.data.jobId, cookie)).status, 'done');
  const id = r.data.projectId;
  for (const request of ['Daha kısa cümleler kullan', 'Daha neşeli olsun']) {
    const rv = await req('POST', `/api/videos/${id}/revisions`, { request }, cookie);
    assert.strictEqual(rv.status, 202, JSON.stringify(rv.data));
    assert.strictEqual((await waitJob(rv.data.jobId, cookie)).status, 'done');
  }

  let u = (await req('GET', '/api/usage', null, cookie)).data;
  assert.strictEqual(u.projects, 1);
  assert.strictEqual(u.versions, 3);
  assert.strictEqual(u.prunableVersions, 2);
  assert.strictEqual(u.reclaimableBytes, 2 * MB);
  assert.ok(u.diskBytes >= 3 * MB);
  assert.strictEqual(u.quality.ok, 1);

  const p = await req('POST', `/api/videos/${id}/prune`, {}, cookie);
  assert.deepStrictEqual(p.data, { freed: 2 * MB, count: 2 });
  const dir = path.join(tmp, 'out', 'depocu', id);
  assert.ok(!fs.existsSync(path.join(dir, 'video_v1.mp4')) && !fs.existsSync(path.join(dir, 'video_v2.mp4')));
  assert.ok(fs.existsSync(path.join(dir, 'video_v3.mp4')), 'en son sürüm korunur');
  const versions = (await req('GET', `/api/videos/${id}`, null, cookie)).data.versions;
  assert.deepStrictEqual(versions.map((v) => v.version), [1, 2, 3], 'sürüm kayıtları ve numaraları korunur');
  assert.ok(versions[0].pruned && versions[0].pruned.bytes === MB);
  assert.strictEqual(versions[2].pruned, null);
  assert.ok(versions[0].script.scenes.length, 'senaryo kalır');

  const back = await req('POST', `/api/videos/${id}/versions/1/restore`, {}, cookie);
  assert.strictEqual(back.status, 410);
  assert.strictEqual(back.data.code, 'VERSION_PRUNED');
  assert.deepStrictEqual((await req('POST', `/api/videos/${id}/prune`, {}, cookie)).data, { freed: 0, count: 0 }, 'ikinci temizlik boş geçer');

  // yeni düzeltme v4 olur (numara çakışmaz); toplu temizlik v3'ü temizler
  const rv = await req('POST', `/api/videos/${id}/revisions`, { request: 'Sonu daha net olsun' }, cookie);
  const j = await waitJob(rv.data.jobId, cookie);
  assert.strictEqual(j.result.version, 4);
  u = (await req('GET', '/api/usage', null, cookie)).data;
  assert.strictEqual(u.prunedVersions, 2);
  assert.strictEqual(u.prunableVersions, 1);
  assert.deepStrictEqual((await req('POST', '/api/usage/prune', { keep: 1 }, cookie)).data, { freed: MB, count: 1, skipped: 0 });
  assert.strictEqual((await req('GET', '/api/usage', null, cookie)).data.reclaimableBytes, 0);
  assert.strictEqual((await req('POST', '/api/videos/ffffffffffff/prune', {}, cookie)).status, 404);
});
