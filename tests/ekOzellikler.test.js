const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), os = require('os'), path = require('path'), express = require('express'), { spawn } = require('child_process');
const { registerExtrasRoutes } = require('../src/ekOzellikler');

const bekle = async (f, ms = 15_000) => { const t = Date.now(); for (;;) { const x = await f(); if (x) return x; if (Date.now() - t > ms) throw new Error('zaman aşımı'); await new Promise((r) => setTimeout(r, 40)); } };
// whisper: sahte kurulum betiği; giris: sahte `claude auth login`
function kur(t, { whisper = '', kart = { ad: 'RTX 4060', mb: 8188 }, bos = 900e9, eleven = () => new Response('{}'), giris = '' } = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ek-')); fs.mkdirSync(path.join(root, 'scripts')); fs.writeFileSync(path.join(root, 'scripts', 'setup-whisper.js'), whisper); fs.writeFileSync(path.join(root, 'giris.js'), giris); fs.writeFileSync(path.join(root, '.env'), 'PORT=3100\n');
  const eski = { A: process.env.ADMIN_USER, E: process.env.ELEVENLABS_API_KEY, P: process.env.PATH }; process.env.ADMIN_USER = 'patron'; delete process.env.ELEVENLABS_API_KEY;
  const app = express(); app.use(express.json()); app.use((q, r, n) => { q.session = { user: q.get('x-user') || 'patron' }; n(); });
  const var_ = (f) => fs.existsSync(path.join(root, f));
  registerExtrasRoutes(app, { root, kart: async () => kart, bosYer: () => bos, envFile: path.join(root, '.env'), claude: () => path.join(root, 'claude'), calis: async () => ({ ok: true, out: JSON.stringify({ loggedIn: var_('girdi') }) }),
    hazir: { konusma: () => var_('hazir'), goruntu: () => false }, fetchImpl: async (u) => eleven(u), start: (exe, args, o) => (path.basename(exe) === 'claude' ? spawn(process.execPath, [path.join(root, 'giris.js')], o) : spawn(exe, args, o)) });
  const s = app.listen(0, '127.0.0.1'), hazirSunucu = new Promise((r) => { s.once('listening', r); });
  t.after(async () => { await call('DELETE', '/is').catch(() => {}); s.closeAllConnections(); s.close(); for (const [k, v] of [['ADMIN_USER', eski.A], ['ELEVENLABS_API_KEY', eski.E], ['PATH', eski.P]]) if (v === undefined) delete process.env[k]; else process.env[k] = v; fs.rmSync(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); });
  const call = async (method, yol = '', body, user) => { await hazirSunucu; const r = await fetch(`http://127.0.0.1:${s.address().port}/api/ozellikler${yol}`, { method, headers: { 'Content-Type': 'application/json', ...(user ? { 'x-user': user } : {}) }, body: body && JSON.stringify(body) }); return { status: r.status, body: await r.json() }; };
  return { root, call, app, is: async () => (await call('GET')).body.is };
}

test('ek özellik: indirme gizli çalışır, ilerlemesi görünür, bitince kurulu olur; ikinci iş ve güncelleme bekler', async (t) => {
  const k = kur(t, { whisper: "process.send({n:5,toplam:10,adim:'iniyor'});const fs=require('fs');const i=setInterval(()=>{if(fs.existsSync('devam')){clearInterval(i);fs.writeFileSync('hazir','');process.exit(0)}},30);" });
  assert.equal((await k.call('POST', '/konusma')).status, 202); const a = await bekle(async () => { const x = await k.is(); return x.n === 5 && x; }); assert.deepEqual([a.tur, a.durum, a.toplam, a.adim], ['konusma', 'suruyor', 10, 'iniyor']);
  assert.ok(k.app.locals.isler.some((f) => f())); assert.equal((await k.call('POST', '/claude')).status, 409);
  fs.writeFileSync(path.join(k.root, 'devam'), ''); await bekle(async () => (await k.is()).durum === 'bitti'); assert.equal((await k.call('GET')).body.konusma.hazir, true); assert.ok(!k.app.locals.isler.some((f) => f()));
});
test('ek özellik: hata nedeni görünür, durdurulan iş hata sayılmaz ve yeniden başlar', async (t) => {
  const k = kur(t, { whisper: "if(require('fs').existsSync('dur')){setInterval(()=>{},1e3)}else{console.error('Kurulum başarısız: huggingface.co sitesine bağlanılamadı');process.exit(1)}" });
  await k.call('POST', '/konusma'); const h = await bekle(async () => { const x = await k.is(); return x.durum === 'hata' && x; }); assert.equal(h.hata, 'huggingface.co sitesine bağlanılamadı');
  fs.writeFileSync(path.join(k.root, 'dur'), ''); await k.call('POST', '/konusma'); await new Promise((r) => setTimeout(r, 300)); assert.equal((await k.call('DELETE', '/is')).body.is.durum, 'durdu'); await new Promise((r) => setTimeout(r, 900)); assert.equal((await k.is()).durum, 'durdu');
});
test('ek özellik: Claude girişi bağlantıyı verir, kodu iletir, yanlış kodu söyler', async (t) => {
  const k = kur(t, { giris: "console.log('visit:\\nhttps://claude.ai/oauth/authorize?a=1&b=2\\n');process.stdin.on('data',d=>{if(String(d).includes('#')){require('fs').writeFileSync('girdi','');process.exit(0)}process.stdout.write(\"That doesn't look like the full code.\\n\")});" });
  assert.equal((await k.call('GET')).body.claude.hazir, false); await k.call('POST', '/claude'); const a = await bekle(async () => { const x = await k.is(); return x.baglanti && x; }); assert.equal(a.baglanti, 'https://claude.ai/oauth/authorize?a=1&b=2');
  assert.equal((await k.call('POST', '/kod', { kod: 'a b' })).status, 400); await k.call('POST', '/kod', { kod: 'eksikkodeksik' }); await bekle(async () => (await k.is()).hata === 'kod');
  await k.call('POST', '/kod', { kod: 'tamkod123#durum' }); const b = await bekle(async () => { const x = await k.is(); return x.durum !== 'suruyor' && x; }); assert.deepEqual([b.durum, b.baglanti, b.hata], ['bitti', null, '']); assert.equal((await k.call('GET')).body.claude.hazir, true);
  assert.equal((await k.call('POST', '/kod', { kod: 'tamkod123#durum' })).status, 409);
});
test('ek özellik: uygun olmayan bilgisayarda 35 GB inmez; yalnız yönetici kurar', { skip: process.platform !== 'win32' && 'yalnız Windows' }, async (t) => {
  for (const [o, m] of [[{ kart: null }, /ekran kartı/], [{ kart: { ad: 'GTX', mb: 4096 } }, /6 GB/], [{ bos: 20e9 }, /44 GB gerekiyor, 20 GB boş/]]) { const r = await kur(t, o).call('POST', '/goruntu'); assert.equal(r.status, 400); assert.match(r.body.error, m); }
  const k = kur(t); for (const [m, y] of [['POST', '/konusma'], ['PUT', '/elevenlabs'], ['DELETE', '/is'], ['POST', '/kod']]) assert.equal((await k.call(m, y, {}, 'ayse')).status, 403, y); assert.equal((await k.call('POST', '/baska')).status, 404);
});
test('ek özellik: ElevenLabs anahtarı denenir, kaydedilir, tam hali geri dönmez', async (t) => {
  let yanit = () => new Response('{"detail":{"status":"invalid_api_key"}}', { status: 401 }); const k = kur(t, { eleven: () => yanit() }), A = 'sk_deneme_anahtari_0123456789';
  assert.equal((await k.call('PUT', '/elevenlabs', { anahtar: 'kısa' })).status, 400); assert.match((await k.call('PUT', '/elevenlabs', { anahtar: A })).body.error, /tanımadı/);
  yanit = () => new Response('{"detail":{"status":"missing_permissions"}}', { status: 401 }); const r = await k.call('PUT', '/elevenlabs', { anahtar: A }); assert.equal(r.body.elevenlabs.hazir, true); assert.ok(!JSON.stringify(r.body).includes(A)); assert.match(fs.readFileSync(path.join(k.root, '.env'), 'utf8'), new RegExp(`ELEVENLABS_API_KEY=${A}`));
  assert.equal((await k.call('PUT', '/elevenlabs', { anahtar: '' })).body.elevenlabs.hazir, false);
});
