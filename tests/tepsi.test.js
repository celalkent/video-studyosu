const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), os = require('os'), path = require('path'), { spawnSync } = require('child_process');
const ROOT = path.join(__dirname, '..'), KAYNAK = path.join(ROOT, 'scripts', 'tepsi'), CSC = path.join(process.env.SystemRoot || 'C:/Windows', 'Microsoft.NET', 'Framework64', 'v4.0.30319', 'csc.exe');

test('saat yanı programı Windows\'un hazır derleyicisiyle derlenir ve çalışır', { skip: !fs.existsSync(CSC) && 'csc yok' }, (t) => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'tepsi-')), exe = path.join(d, 'a.exe'), ico = path.join(KAYNAK, 'simge.ico'); t.after(() => fs.rmSync(d, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }));
  const r = spawnSync(CSC, ['/nologo', '/codepage:65001', '/target:winexe', `/win32icon:${ico}`, `/resource:${ico},simge.ico`, `/out:${exe}`, path.join(KAYNAK, 'VideoStudyosu.cs')], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stdout); assert.equal(spawnSync(exe, ['--dene'], { timeout: 20_000 }).status, 0);
});
test('simge sorusu yalnız anahtarla yanıtlanır, iş ve açık sayfa görünür', async (t) => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'tepsi-')), eski = process.env.VS_TEPSI; Object.assign(process.env, { VS_TEPSI: 'gizli', DATA_DIR: path.join(d, 'data'), USERS_FILE: path.join(d, 'users.json') });
  const app = require('../server').createApp(); if (eski === undefined) delete process.env.VS_TEPSI; else process.env.VS_TEPSI = eski;
  const s = await new Promise((ok) => { const x = app.listen(0, '127.0.0.1', () => ok(x)); }), u = `http://127.0.0.1:${s.address().port}`; t.after(() => { s.closeAllConnections(); s.close(); });
  const sor = async () => (await fetch(`${u}/tepsi`, { headers: { 'X-Tepsi': 'gizli' } })).json();
  assert.deepEqual(await sor(), { is: false, sayfa: false });
  const r = await fetch(`${u}/tepsi`); assert.ok(!/"is"/.test(await r.text())); assert.equal((await sor()).sayfa, true);
  let n = 1; app.locals.isler.push(() => n); assert.equal((await sor()).is, true); n = 0; assert.equal((await sor()).is, false);
});
test('kurulum penceresi: .bat penceresiz kipte yalnız kendi işaretlerini yazar, site iki kaynağı da yayımlar', () => {
  const b = fs.readFileSync(path.join(ROOT, 'VideoStudyosuKur.bat'), 'utf8'), y = fs.readFileSync(path.join(ROOT, '.github', 'workflows', 'sayfa.yml'), 'utf8');
  assert.match(b, /if defined VS_PENCERE echo @@KLASOR %KOK%/); assert.match(b, /echo @@HATA %HATA%\r\nexit \/b 1/); assert.equal((b.match(/^echo\s+\[[1-6]\/6\]/gm) || []).length, 6);
  assert.ok(b.indexOf('if defined VS_PENCERE exit /b 0') < b.indexOf('echo   Uygulama şimdi açılıyor'), 'pencere kipinde pause beklenmez'); assert.ok(!/[^\r]\n/.test(b));
  for (const f of ['VideoStudyosu.cs', 'simge.ico']) { assert.ok(b.includes(`%VS_PENCERE_KAYNAK%/${f}`)); assert.ok(y.includes(`scripts/tepsi/${f}`)); } assert.match(y, /paths:.*scripts\/tepsi\/\*\*/);
});
test('kurulum penceresi: tek kopya kilidi yalnız iş sürerken tutulur (açık kalan bitmiş pencere güncellemeyi engellemesin)', () => {
  const s = fs.readFileSync(path.join(ROOT, 'scripts', 'tepsi', 'VideoStudyosu.cs'), 'utf8');
  assert.equal(s.match(/"VideoStudyosu-kurulum"/g).length, 1); assert.match(s, /void Basla\(\)\s*\{\s*bool ilk; tek = new Mutex\(/); assert.match(s, /void Bitti\(int kod\)\s*\{\s*suruyor = false; tek\.Dispose\(\);/);
});
