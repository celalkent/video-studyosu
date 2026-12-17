// Ayarlar > Yapay zekâ modeli: .env dosyasını yorumları koruyarak günceller, anahtarı maskeler,
// yalnızca yönetici değiştirebilir, bağlantı testi sahte fetch ile. Gerçek .env dosyasına dokunmaz.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'settings-test-'));
process.env.USERS_FILE = path.join(tmp, 'users.json');
process.env.OUT_DIR = path.join(tmp, 'out');
process.env.SESSION_SECRET = 'test-secret';
process.env.ADMIN_USER = 'yonetici';
const ENV = path.join(tmp, '.env');

const users = require('../src/users');
const { updateEnv, maskSecret, formatValue } = require('../src/envFile');
const { createApp } = require('../server');

const fetchCalls = [];
async function fakeFetch(url, opts) {
  const body = JSON.parse(opts.body);
  fetchCalls.push({ url, auth: opts.headers.Authorization, model: body.model });
  if (body.model === 'yok/model') return { ok: false, status: 404 };
  return { ok: true, status: 200, json: async () => ({ choices: [{ message: { content: 'OK' } }] }) };
}

let server, base, admin, other;
test.before(async () => {
  fs.writeFileSync(ENV, '# NVIDIA anahtarı\r\nNVIDIA_API_KEY=nvapi-eski-anahtar-1234\r\n# Model\r\nNVIDIA_MODEL=eski/model\r\nPORT=3100\r\n');
  process.env.NVIDIA_API_KEY = 'nvapi-eski-anahtar-1234';
  process.env.NVIDIA_MODEL = 'eski/model';
  server = createApp({ chat: async () => '{}', renderVideo: async () => {}, buildAudio: async (s) => ({ scenes: s.scenes, audio: null, warnings: [] }), settingsFetch: fakeFetch, envFile: ENV }).listen(0);
  await new Promise((r) => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
  users.addUser('yonetici', 'yonetici-sifre-1');
  users.addUser('misafir', 'misafir-sifre-12');
  admin = (await req('POST', '/api/login', { username: 'yonetici', password: 'yonetici-sifre-1' })).cookie;
  other = (await req('POST', '/api/login', { username: 'misafir', password: 'misafir-sifre-12' })).cookie;
});
test.after(() => { server.close(); fs.rmSync(tmp, { recursive: true, force: true }); });

async function req(method, url, body, c) {
  const res = await fetch(base + url, { method, headers: { 'Content-Type': 'application/json', ...(c ? { Cookie: c } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const sc = res.headers.get('set-cookie');
  return { status: res.status, data: await res.json().catch(() => ({})), cookie: sc && sc.split(';')[0] };
}

test('envFile: satırı yerinde değiştirir, yorumları ve CRLF satır sonunu korur, eksik anahtarı ekler', () => {
  const f = path.join(tmp, 'a.env');
  fs.writeFileSync(f, '# yorum\r\nA=1\r\n\r\nB=2\r\n');
  const env = {};
  updateEnv({ B: 'yeni değer', C: 'x' }, { file: f, env });
  assert.strictEqual(fs.readFileSync(f, 'utf8'), "# yorum\r\nA=1\r\n\r\nB='yeni değer'\r\nC=x\r\n");
  assert.deepStrictEqual(env, { B: 'yeni değer', C: 'x' });
  const parsed = require('dotenv').parse(fs.readFileSync(f));
  assert.strictEqual(parsed.B, 'yeni değer');
  assert.throws(() => formatValue('a\nb'));
  assert.throws(() => updateEnv({ 'kotu-ad': '1' }, { file: f, env }));
  assert.strictEqual(maskSecret('nvapi-abcdefgh1234'), '••••1234');
  assert.strictEqual(maskSecret(''), '');
});

test('GET anahtarın kendisini göndermez, yalnızca son 4 karakteri', async () => {
  const r = await req('GET', '/api/settings/ai', null, admin);
  assert.strictEqual(r.status, 200);
  assert.strictEqual(r.data.model, 'eski/model');
  assert.strictEqual(r.data.hasKey, true);
  assert.strictEqual(r.data.keyHint, '••••1234');
  assert.strictEqual(r.data.canEdit, true);
  assert.ok(!JSON.stringify(r.data).includes('nvapi-eski'));
  const g = await req('GET', '/api/settings/ai', null, other);
  assert.strictEqual(g.data.canEdit, false);
  assert.strictEqual((await req('GET', '/api/settings/ai')).status, 401);
});

test('Yönetici kaydedince .env güncellenir ve değerler hemen geçerli olur', async () => {
  delete process.env.NVIDIA_BASE_URL; // gerçek .env'den gelen değer testi etkilemesin
  const r = await req('PUT', '/api/settings/ai', { model: 'nvidia/nemotron-3.5-lightning-30b-a3b', apiKey: 'nvapi-yeni-anahtar-9876', thinking: true, visionModel: process.env.VISION_MODEL || '', baseUrl: '' }, admin);
  assert.strictEqual(r.status, 200, JSON.stringify(r.data));
  assert.strictEqual(r.data.keyHint, '••••9876');
  const text = fs.readFileSync(ENV, 'utf8');
  assert.match(text, /^# NVIDIA anahtarı\r\nNVIDIA_API_KEY=nvapi-yeni-anahtar-9876\r\n# Model\r\nNVIDIA_MODEL=nvidia\/nemotron-3\.5-lightning-30b-a3b\r\nPORT=3100\r\n/);
  assert.match(text, /NVIDIA_THINKING=true/);
  assert.doesNotMatch(text, /VISION_MODEL|NVIDIA_BASE_URL/); // değişmeyen alan yazılmaz
  assert.strictEqual(process.env.NVIDIA_MODEL, 'nvidia/nemotron-3.5-lightning-30b-a3b');
  assert.strictEqual(process.env.NVIDIA_API_KEY, 'nvapi-yeni-anahtar-9876');
  // Boş anahtar mevcut anahtarı silmez; değişiklik yoksa dosyaya dokunulmaz
  const unchanged = await req('PUT', '/api/settings/ai', { apiKey: '', model: 'nvidia/nemotron-3.5-lightning-30b-a3b' }, admin);
  assert.strictEqual(process.env.NVIDIA_API_KEY, 'nvapi-yeni-anahtar-9876');
  assert.deepStrictEqual(unchanged.data.changed, []);
  assert.strictEqual(fs.readFileSync(ENV, 'utf8'), text);
});

test('Geçersiz değerler ve yönetici olmayan kullanıcı reddedilir; .env değişmez', async () => {
  const before = fs.readFileSync(ENV, 'utf8');
  assert.strictEqual((await req('PUT', '/api/settings/ai', { model: 'x' }, other)).status, 403);
  assert.strictEqual((await req('PUT', '/api/settings/ai', { model: 'kötü model; rm -rf' }, admin)).status, 400);
  assert.strictEqual((await req('PUT', '/api/settings/ai', { apiKey: 'boşluklu anahtar 123' }, admin)).status, 400);
  assert.strictEqual((await req('PUT', '/api/settings/ai', { baseUrl: 'javascript:alert(1)' }, admin)).status, 400);
  // model tanıtım sayfası (build.nvidia.com) API adresi değildir: kaydedilmez, anlaşılır hata
  const page = await req('PUT', '/api/settings/ai', { baseUrl: 'https://build.nvidia.com/nvidia/nemotron-nano-12b-v2-vl' }, admin);
  assert.strictEqual(page.status, 400);
  assert.match(page.data.error, /tanıtım sayfası, API adresi değil/);
  assert.strictEqual((await req('POST', '/api/settings/ai/test', {}, other)).status, 403);
  assert.strictEqual(fs.readFileSync(ENV, 'utf8'), before);
});

test('Bağlantı testi formdaki değerleri kullanır ve hatayı anlaşılır bildirir', async () => {
  const ok = await req('POST', '/api/settings/ai/test', { model: 'deneme/model', apiKey: 'nvapi-formdaki-1111', baseUrl: 'https://ornek.test/v1/' }, admin);
  assert.strictEqual(ok.data.ok, true);
  assert.deepStrictEqual(fetchCalls.at(-1), { url: 'https://ornek.test/v1/chat/completions', auth: 'Bearer nvapi-formdaki-1111', model: 'deneme/model' });
  const saved = await req('POST', '/api/settings/ai/test', {}, admin);
  assert.strictEqual(saved.data.ok, true);
  assert.strictEqual(fetchCalls.at(-1).auth, 'Bearer nvapi-yeni-anahtar-9876');
  const bad = await req('POST', '/api/settings/ai/test', { model: 'yok/model' }, admin);
  assert.strictEqual(bad.data.ok, false);
  assert.match(bad.data.error, /Model bulunamadı/);
});

test('Anahtar silinebilir', async () => {
  const r = await req('PUT', '/api/settings/ai', { clearKey: true }, admin);
  assert.strictEqual(r.data.hasKey, false);
  assert.match(fs.readFileSync(ENV, 'utf8'), /\r\nNVIDIA_API_KEY=\r\n/);
});
