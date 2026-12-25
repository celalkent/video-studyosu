// Bölüm kısıtlaması: yalnızca belirli bölümleri görebilen kullanıcı (ör. sadece Marka Stüdyosu).
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'access-test-'));
process.env.USERS_FILE = path.join(tmp, 'users.json');
process.env.OUT_DIR = path.join(tmp, 'out');
process.env.SESSION_SECRET = 'test-secret';

const users = require('../src/users');
const { createApp } = require('../server');

users.addUser('tam', 'dogru-sifre-123');
users.addUser('kisitli', 'dogru-sifre-123', ['brand']);

let server, base;
test.before(async () => {
  server = createApp({ chat: async () => '{}', renderVideo: async () => {} }).listen(0);
  await new Promise((r) => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
});
test.after(() => { server.close(); fs.rmSync(tmp, { recursive: true, force: true }); });

async function req(method, url, body, cookie) {
  const res = await fetch(base + url, { method, headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}) }, body: body ? JSON.stringify(body) : undefined });
  return { status: res.status, data: await res.json().catch(() => null), cookie: res.headers.get('set-cookie')?.split(';')[0] };
}
const login = (username) => req('POST', '/api/login', { username, password: 'dogru-sifre-123' });

test('kısıtlı kullanıcının bölümleri girişte ve /api/me yanıtında bildirilir', async () => {
  const r = await login('kisitli');
  assert.deepStrictEqual(r.data, { user: 'kisitli', areas: ['brand'] });
  assert.deepStrictEqual((await req('GET', '/api/me', null, r.cookie)).data, { user: 'kisitli', areas: ['brand'] });
});

test('kısıtlı kullanıcı Marka Stüdyosu uçlarını kullanabilir', async () => {
  const { cookie } = await login('kisitli');
  assert.strictEqual((await req('GET', '/api/brand', null, cookie)).status, 200);
  assert.strictEqual((await req('GET', '/api/brand/job', null, cookie)).status, 200);
});

test('kısıtlı kullanıcı diğer bölümlerin uçlarına adresle de ulaşamaz', async () => {
  const { cookie } = await login('kisitli');
  for (const [m, u] of [['GET', '/api/videos'], ['POST', '/api/videos'], ['GET', '/api/ink'], ['GET', '/api/real'], ['GET', '/api/witness'], ['GET', '/api/settings/ai'], ['GET', '/api/characters'], ['GET', '/API/Videos'], ['GET', '/api/brandx']]) {
    const r = await req(m, u, m === 'POST' ? {} : null, cookie);
    assert.strictEqual(r.status, 403, `${m} ${u}`);
    assert.strictEqual(r.data.code, 'AREA_FORBIDDEN');
  }
});

test('kısıtlı kullanıcı çıkış yapabilir', async () => {
  const { cookie } = await login('kisitli');
  assert.strictEqual((await req('POST', '/api/logout', {}, cookie)).status, 200);
  assert.strictEqual((await req('GET', '/api/me', null, cookie)).status, 401);
});

test('kısıtsız kullanıcı her bölümü görmeye devam eder', async () => {
  const r = await login('tam');
  assert.deepStrictEqual(r.data, { user: 'tam', areas: null });
  for (const u of ['/api/videos', '/api/brand', '/api/characters']) assert.strictEqual((await req('GET', u, null, r.cookie)).status, 200, u);
});

test('hesabı silinen kullanıcının açık oturumu bölüm kısıtını aşamaz', async () => {
  users.addUser('silinecek', 'dogru-sifre-123', ['brand']);
  const { cookie } = await login('silinecek');
  const file = process.env.USERS_FILE, data = JSON.parse(fs.readFileSync(file, 'utf8'));
  fs.writeFileSync(file, JSON.stringify({ users: data.users.filter((u) => u.username !== 'silinecek') }));
  assert.strictEqual((await req('GET', '/api/videos', null, cookie)).status, 401);
});

test('bilinmeyen bölüm adıyla kullanıcı eklenmez', () => {
  assert.throws(() => users.addUser('yanlis', 'dogru-sifre-123', ['marka']), /Bilinmeyen bölüm: marka/);
  assert.strictEqual(users.load().some((u) => u.username === 'yanlis'), false);
});

test('panel: kısıtlı kullanıcı her adreste kendi bölümüne düşer', async () => {
  const { canSee, allowedRoute } = await import('../web/src/lib/access.js');
  assert.strictEqual(canSee(['brand'], 'brand'), true);
  assert.strictEqual(canSee(['brand'], 'new'), false);
  assert.strictEqual(canSee(null, 'new'), true);
  assert.deepStrictEqual(allowedRoute({ page: 'videos', id: 'x1' }, ['brand']), { page: 'brand', id: null });
  assert.deepStrictEqual(allowedRoute({ page: 'brand', id: 'x1' }, ['brand']), { page: 'brand', id: 'x1' });
  assert.deepStrictEqual(allowedRoute({ page: 'videos', id: 'x1' }, null), { page: 'videos', id: 'x1' });
});
