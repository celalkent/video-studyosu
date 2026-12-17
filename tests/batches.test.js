// Toplu üretim: konu listesi aynı ayarlarla sırayla videoya dönüşür; mekânlar otomatik onaylanır, bir konunun
// hatası diğerlerini durdurmaz, sunucu yeniden başlarsa bekleyenler sürer.
const { LOC } = require('./helpers/fixtures');
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'batch-test-'));
process.env.USERS_FILE = path.join(tmp, 'users.json');
process.env.OUT_DIR = path.join(tmp, 'out');
process.env.CHARACTERS_DIR = path.join(tmp, 'characters');
process.env.BATCHES_DIR = path.join(tmp, 'batches');
process.env.SESSION_SECRET = 'test-secret';

const users = require('../src/users');
const { createApp } = require('../server');
const { createBatchRunner, cleanTopics } = require('../src/batches');

for (const u of ['toplu', 'iptal', 'sinir']) users.addUser(u, 'dogru-sifre-123');

const topicsSeen = [];
function fakeChat(msgs) {
  if (msgs[0].content.startsWith('Sen eğitici video senaryolarının seslendirme metnini düzelten')) return Promise.resolve('{"fixes": []}');
  if (msgs[0].content.includes('yazım ve anlam denetçisisin')) return Promise.resolve('{"scenes": []}');
  const user = (msgs[1] && msgs[1].content) || '';
  const topic = (user.match(/Konu: (.*)/) || [])[1] || '';
  topicsSeen.push(topic);
  const delay = topic.startsWith('Yavaş') ? 600 : 0; // iptal ve sınır testleri için süren iş
  if (topic.includes('HATA')) return Promise.reject(Object.assign(new Error('yapay zekâ yanıt vermedi'), { userMessage: 'Senaryo yazılamadı.' }));
  const dur = Number(msgs[0].content.match(/tam olarak (\d+) saniye/)[1]);
  return new Promise((r) => setTimeout(r, delay)).then(() => JSON.stringify({
    title: topic,
    plan: { mood: 'sıcak', palette: ['#f4a261', '#e9c46a', '#fff1e0'], characters: ['ogretmen'], background: 'ic-mekan' },
    scenes: Array.from({ length: Math.round(dur / 5) }, (_, i) => ({ seconds: 5, location: LOC(i), narration: `Bu, videonun ${i + 1}. sahnesidir.`, motion: 'zoom-in', character_pose: 'talk' })),
  }));
}
const app = createApp({ chat: fakeChat, renderVideo: async (s, file, h = {}) => { h.onStart?.(); fs.writeFileSync(file, 'mp4'); }, buildAudio: async (s) => ({ scenes: s.scenes, audio: null, warnings: [] }), batchPollMs: 40 });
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
const SETTINGS = { duration: 15, audience: 'Herkes', styleProfileId: 'builtin-sade', narration: false, format: 'dikey' };
async function waitBatch(id, cookie, until = (b) => ['done', 'error', 'cancelled'].includes(b.status)) {
  for (let i = 0; i < 400; i++) {
    const b = (await req('GET', `/api/batches/${id}`, null, cookie)).data;
    if (until(b)) return b;
    await new Promise((r) => setTimeout(r, 40));
  }
  throw new Error('toplu üretim bitmedi');
}

test('cleanTopics: satır başına bir konu; boş ve tekrar eden satır atılır; sınırlar', () => {
  assert.deepStrictEqual(cleanTopics('Kalp nasıl çalışır\n\n  Fotosentez  \nkalp NASIL çalışır\n'), ['Kalp nasıl çalışır', 'Fotosentez']);
  assert.throws(() => cleanTopics(''), (e) => e.code === 'TOPIC_REQUIRED');
  assert.throws(() => cleanTopics(['ab']), (e) => e.code === 'TOPIC_TOO_SHORT');
  assert.throws(() => cleanTopics(Array.from({ length: 21 }, (_, i) => `Konu ${i}`)), (e) => e.code === 'BATCH_TOO_MANY');
  assert.throws(() => cleanTopics(42), (e) => e.code === 'BATCH_INVALID');
});

test('Toplu üretim: konular sırayla videoya dönüşür, mekânlar otomatik onaylanır; hatalı konu diğerlerini durdurmaz', async () => {
  const cookie = await login('toplu');
  assert.strictEqual((await req('POST', '/api/batches', { topics: 'Kalp', settings: { ...SETTINGS, duration: 37 } }, cookie)).data.code, 'INVALID_DURATION');
  assert.strictEqual((await req('POST', '/api/batches', { topics: 'Kalp', settings: { ...SETTINGS, styleProfileId: '' } }, cookie)).data.code, 'STYLE_PROFILE_REQUIRED');
  topicsSeen.length = 0;
  const r = await req('POST', '/api/batches', { name: 'Biyoloji haftası', topics: 'Kalp nasıl çalışır\nHATA veren konu\nFotosentez nedir\nKalp nasıl çalışır', settings: SETTINGS }, cookie);
  assert.strictEqual(r.status, 201, JSON.stringify(r.data));
  assert.strictEqual(r.data.total, 3);
  const b = await waitBatch(r.data.id, cookie);
  assert.deepStrictEqual(b.items.map((i) => i.status), ['done', 'error', 'done']);
  assert.strictEqual(b.status, 'done');
  assert.strictEqual(b.done, 2);
  assert.strictEqual(b.failed, 1);
  assert.match(b.items[1].error, /Senaryo yazılamadı/);
  assert.deepStrictEqual([...new Set(topicsSeen)], ['Kalp nasıl çalışır', 'HATA veren konu', 'Fotosentez nedir'], 'sırayla, birer kez');
  for (const i of [b.items[0], b.items[2]]) {
    const v = (await req('GET', `/api/videos/${i.projectId}`, null, cookie)).data;
    assert.strictEqual(v.topic, i.topic);
    assert.strictEqual(v.versions.length, 1);
    // kalite raporu sürüme yazılır, özeti toplu üretim satırına taşınır (sahte render 3 baytlık dosya yazar: "fail")
    assert.strictEqual(v.versions[0].quality.status, 'fail');
    assert.strictEqual(v.versions[0].quality.checks[0].id, 'file');
    assert.strictEqual(i.quality, 'fail');
    const again = await req('POST', `/api/videos/${i.projectId}/v/1/quality`, null, cookie);
    assert.strictEqual(again.status, 200);
    assert.strictEqual(again.data.quality.status, 'fail');
    assert.strictEqual((await req('POST', `/api/videos/${i.projectId}/v/9/quality`, null, cookie)).status, 404);
    const locs = (await req('GET', `/api/videos/${i.projectId}/locations`, null, cookie)).data.locations;
    assert.ok(locs.length && locs.every((l) => l.status === 'approved'), 'mekânlar otomatik onaylı');
  }
  const list = (await req('GET', '/api/batches', null, cookie)).data;
  assert.strictEqual(list.batches[0].name, 'Biyoloji haftası');
  assert.strictEqual(list.maxTopics, 20);
  // başka kullanıcı göremez; bitmiş toplu üretim listeden silinir, videolar kalır
  const other = await login('iptal');
  assert.strictEqual((await req('GET', `/api/batches/${r.data.id}`, null, other)).status, 404);
  assert.strictEqual((await req('DELETE', `/api/batches/${r.data.id}`, null, cookie)).status, 200);
  assert.strictEqual((await req('GET', `/api/videos/${b.items[0].projectId}`, null, cookie)).status, 200);
});

test('İptal: bekleyen konular iptal olur; süren toplu üretim silinemez', async () => {
  const cookie = await login('iptal');
  const r = await req('POST', '/api/batches', { topics: 'Yavaş birinci konu\nYavaş ikinci konu\nYavaş üçüncü konu', settings: SETTINGS }, cookie);
  assert.strictEqual(r.status, 201);
  await waitBatch(r.data.id, cookie, (b) => b.items[0].status === 'running');
  assert.strictEqual((await req('DELETE', `/api/batches/${r.data.id}`, null, cookie)).data.code, 'BATCH_RUNNING');
  const c = await req('POST', `/api/batches/${r.data.id}/cancel`, null, cookie);
  assert.strictEqual(c.status, 200);
  const b = await waitBatch(r.data.id, cookie);
  assert.ok(b.items.slice(1).every((i) => i.status === 'cancelled'), JSON.stringify(b.items.map((i) => i.status)));
  assert.ok(['done', 'cancelled'].includes(b.items[0].status));
});

test('Sınır: aynı anda en fazla 3 bitmemiş toplu üretim', async () => {
  const cookie = await login('sinir');
  const ids = [];
  for (let k = 0; k < 3; k++) ids.push((await req('POST', '/api/batches', { topics: `Yavaş sınır konusu ${k}\nYavaş sınır ek ${k}`, settings: SETTINGS }, cookie)).data.id);
  const fourth = await req('POST', '/api/batches', { topics: 'Dördüncü konu', settings: SETTINGS }, cookie);
  assert.strictEqual(fourth.status, 429);
  assert.strictEqual(fourth.data.code, 'BATCH_ACTIVE_LIMIT');
  for (const id of ids) await req('POST', `/api/batches/${id}/cancel`, null, cookie);
  for (const id of ids) await waitBatch(id, cookie);
});

test('Yeniden başlatma: yarıda kalan konu hata olur, bekleyenler kaldığı yerden sürer', async () => {
  const dir = path.join(process.env.BATCHES_DIR, 'kurtarma');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'abcdef0123.json'), JSON.stringify({
    id: 'abcdef0123', user: 'kurtarma', name: 'Eski', created_at: '2026-01-01T00:00:00.000Z', settings: SETTINGS,
    items: [{ topic: 'Bitti', status: 'done', projectId: 'p1' }, { topic: 'Yarıda', status: 'running', jobId: 'eski' }, { topic: 'Bekleyen', status: 'pending' }],
  }));
  const started = [];
  const runner = createBatchRunner({
    startVideo: (user, body) => { started.push([user, body.topic, body.autoApproveLocations]); return { status: 202, json: { jobId: 'j1', projectId: 'p3' } }; },
    jobState: () => ({ status: 'done' }),
    pollMs: 20,
    log: { error() {} },
  });
  runner.start();
  for (let i = 0; i < 50 && runner.get('kurtarma', 'abcdef0123').status !== 'done'; i++) await new Promise((r) => setTimeout(r, 20));
  runner.stop();
  const b = runner.get('kurtarma', 'abcdef0123');
  assert.deepStrictEqual(b.items.map((i) => i.status), ['done', 'error', 'done']);
  assert.match(b.items[1].error, /yeniden başladığı/);
  assert.deepStrictEqual(started, [['kurtarma', 'Bekleyen', true]], 'yalnızca bekleyen konu, otomatik mekân onayıyla');
  const disk = JSON.parse(fs.readFileSync(path.join(dir, 'abcdef0123.json'), 'utf8'));
  assert.strictEqual(disk.items[2].projectId, 'p3');
});
