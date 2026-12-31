const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), os = require('os'), path = require('path');
const dotenv = require('dotenv');
const { prepare } = require('../scripts/ilk-ayar');

const ROOT = path.join(__dirname, '..');
function folder() {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'ilk-ayar-'));
  fs.copyFileSync(path.join(ROOT, '.env.example'), path.join(d, '.env.example'));
  return d;
}
const env = (d) => dotenv.parse(fs.readFileSync(path.join(d, '.env'), 'utf8'));

test('ilk kurulum: giriş bilgisi üretilir ve kullanıcıya yazılır', () => {
  const d = folder();
  assert.equal(prepare(d).created, true);
  const e = env(d), note = fs.readFileSync(path.join(d, 'Giris-Bilgileri.txt'), 'utf8');
  assert.equal(e.ADMIN_USER, 'admin');
  assert.match(e.ADMIN_PASSWORD, /^[a-z2-9]{4}-[a-z2-9]{4}-[a-z2-9]{4}$/);
  assert.ok(note.includes(e.ADMIN_PASSWORD));
  assert.ok(e.SESSION_SECRET.length >= 64);
  assert.equal(e.HOST, '127.0.0.1');
  assert.equal(e.PYTHON_PATH, '');
});

test('güncelleme: şifre, anahtar ve ayarlar değişmez', () => {
  const d = folder();
  prepare(d);
  fs.appendFileSync(path.join(d, '.env'), 'NVIDIA_API_KEY=nvapi-deneme\n');
  const before = fs.readFileSync(path.join(d, '.env'), 'utf8');
  assert.deepEqual(prepare(d), { created: false, changed: [] });
  assert.equal(fs.readFileSync(path.join(d, '.env'), 'utf8'), before);
});

test('kayıtlı kullanıcı varsa yeni şifre uydurulmaz', () => {
  const d = folder();
  fs.mkdirSync(path.join(d, 'data'));
  fs.writeFileSync(path.join(d, 'data', 'users.json'), JSON.stringify({ users: [{ username: 'ayse' }] }));
  assert.equal(prepare(d).created, false);
  assert.equal(env(d).ADMIN_PASSWORD, '');
  assert.equal(fs.existsSync(path.join(d, 'Giris-Bilgileri.txt')), false);
});

test('klasördeki Python varsa ses ve ölçümler onu kullanır', () => {
  const d = folder(), py = path.join(d, 'araclar', 'python', 'python.exe');
  fs.mkdirSync(path.dirname(py), { recursive: true });
  fs.writeFileSync(py, '');
  prepare(d);
  assert.equal(env(d).PYTHON_PATH, py);
  assert.equal(env(d).SFX_PYTHON, py);
});

test('komut dosyaları Windows satır sonuyla ve BOM olmadan durur', () => {
  for (const f of ['VideoStudyosuKur.bat', 'Baslat.bat', 'EkOzellikler.bat']) {
    const s = fs.readFileSync(path.join(ROOT, f));
    assert.equal(s.subarray(0, 9).toString(), '@echo off', f);
    assert.ok(!/[^\r]\n/.test(s.toString('latin1')), f);
  }
});
