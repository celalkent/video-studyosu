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
