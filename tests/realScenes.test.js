// Film gibi 3B sahneler: model arşivi, sahne tarifi, dizilim, model seçimi. Ağ, Claude ve ekran kartı sahtedir.
const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), path = require('path'), os = require('os');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'sahne-test-')); Object.assign(process.env, { DATA_DIR: path.join(tmp, 'data') }); delete process.env.SKETCHFAB_API_TOKEN;
const A = require('../src/modelArchive');

const KEY = 'ab12'.repeat(8), UID = (n) => String(n).padStart(32, 'a'), reply = (b, o) => new Response(typeof b === 'string' || Buffer.isBuffer(b) ? b : JSON.stringify(b), o);
const POLY = { vintage_pocket_watch: { name: 'Vintage Pocket Watch', categories: ['props'], tags: ['vintage', 'watch', 'gold', 'antique', 'old-fashioned'], polycount: 4200 }, bronze_whale_statue: { name: 'Bronze Whale Statue', categories: ['decorative'], tags: ['sculpture', 'statue', 'whale', 'fish'], polycount: 3816 }, heavy_watch: { name: 'Heavy Watch', categories: ['props'], tags: ['watch'], polycount: 900_000 }, service_pistol: { name: 'Service Pistol', categories: ['firearms'], tags: ['watch'], polycount: 5000 } };
const sf = (n, o = {}, g = {}) => ({ uid: UID(n), name: `Pocket Watch ${n}`, tags: [{ name: 'watch' }], likeCount: 10, isDownloadable: true, isAgeRestricted: false, faceCount: 20_000, license: { label: 'CC Attribution' }, user: { displayName: 'Ada' }, viewerUrl: `https://sketchfab.com/3d-models/none-${UID(n)}`, categories: [], thumbnails: { images: [{ width: 1024, url: 'https://media.sketchfab.com/b.jpeg' }, { width: 256, url: 'https://media.sketchfab.com/a.jpeg' }] }, archives: { glb: { type: 'glb', size: 9e6, faceCount: 20_000, textureCount: 4, textureMaxResolution: 2048, ...g } }, ...o });
const net = (over = {}) => { const seen = []; const f = async (u, o = {}) => { const x = new URL(u); seen.push([x.hostname + x.pathname, o.headers?.Authorization]); for (const [k, v] of Object.entries(over)) if ((x.hostname + x.pathname).includes(k)) return v(x, o); if (x.hostname === 'api.polyhaven.com') return reply(POLY); return reply('', { status: 404 }); }; f.seen = seen; return f; };
const withKey = async (fn) => { process.env.SKETCHFAB_API_TOKEN = KEY; try { return await fn(); } finally { delete process.env.SKETCHFAB_API_TOKEN; } };

test('arşiv: lisansı, boyutu, yaşı ya da dokusu uymayan model elenir; anahtarsız Sketchfab\'e gidilmez', async () => {
  const results = [sf(1), sf(2, { license: { label: 'CC Attribution-NonCommercial' } }), sf(3, { isAgeRestricted: true }), sf(4, { faceCount: 500_000 }, { faceCount: 500_000 }), sf(5, {}, { size: 130 * 2 ** 20 }), sf(6, { archives: {} }), sf(7, {}, { textureCount: 0, textureMaxResolution: 0 }), sf(8, { license: { label: 'CC0 Public Domain' } }), sf(9, { categories: [{ name: 'characters-creatures' }] }), sf(10, { archives: { glb: [{ size: 9e6, faceCount: 1000, textureCount: 2, textureMaxResolution: 2048 }, { size: 2e6, faceCount: 1000, textureCount: 2, textureMaxResolution: 1024 }] } })];
  const f = net({ 'api.sketchfab.com': () => reply({ results }) }); let L = await A.find('pocket watch', { fetchImpl: f, want: 20 }); assert.deepStrictEqual(L.map((x) => x.model), ['vintage_pocket_watch']); assert.ok(!f.seen.some(([u]) => /sketchfab/.test(u)));
  L = await withKey(() => A.find('pocket watch', { fetchImpl: f, want: 20 })); assert.deepStrictEqual(L.map((x) => x.model).sort(), ['vintage_pocket_watch', `sf-${UID(1)}`, `sf-${UID(8)}`, `sf-${UID(10)}`].sort());
  const x = L.find((m) => m.model === `sf-${UID(1)}`); assert.deepStrictEqual([x.kaynak, x.kisi, x.lisans, x.yuz, x.kapak], ['Sketchfab', 'Ada', 'CC BY 4.0', 20_000, 'https://media.sketchfab.com/a.jpeg']); assert.strictEqual(L.find((m) => m.model === `sf-${UID(8)}`).lisans, 'CC0'); assert.ok(!JSON.stringify(L).includes(KEY));
  for (const status of [401, 429, 500]) assert.deepStrictEqual((await withKey(() => A.find('pocket watch', { fetchImpl: net({ 'api.sketchfab.com': () => reply('', { status }) }) }))).map((m) => m.model), ['vintage_pocket_watch'], String(status));
});

test('arşiv: Poly Haven listesi ada ve etikete göre aranır; heykel ancak istenince öne gelir', async () => {
  const f = net(), ids = async (q, o) => (await A.find(q, { fetchImpl: f, ...o })).map((x) => x.model); assert.strictEqual((await ids('old pocket watch'))[0], 'vintage_pocket_watch'); assert.deepStrictEqual(await ids('coffee grinder'), []); assert.deepStrictEqual(await ids('red sports car'), ['araba']);
  const whale = net({ 'api.sketchfab.com': () => reply({ results: [sf(1, { name: 'Blue Whale', tags: [{ name: 'whale' }], likeCount: 0 })] }) }); await withKey(async () => { assert.deepStrictEqual((await A.find('whale', { fetchImpl: whale })).map((x) => x.model), [`sf-${UID(1)}`, 'bronze_whale_statue']); assert.strictEqual((await A.find('whale statue', { fetchImpl: whale }))[0].model, 'bronze_whale_statue'); });
});

test('arşiv: indirilen dosya denetlenir; bozuk, yabancı ya da yol dışına çıkan reddedilir; anahtar sızmaz', async () => {
  const id = `sf-${UID(1)}`, glb = Buffer.concat([Buffer.from('glTF'), Buffer.alloc(40)]), s3 = 'https://sketchfab-prod-media.s3.amazonaws.com/x.glb?imza=1', files = () => (fs.existsSync(A.store()) ? fs.readdirSync(A.store(), { recursive: true }).filter((f) => /glb/.test(f)) : []);
  const via = (url, body, o) => net({ '/download': () => reply({ glb: { url, size: 44 } }), 'amazonaws.com': () => reply(body, o) }), bad = (f, re, m = id) => withKey(() => assert.rejects(() => A.pull(m, { fetchImpl: f }), (e) => { assert.ok(!`${e.message}${e.userMessage || ''}`.includes(KEY)); return re.test(e.message); }));
  await bad(via(s3, '<html>giriş</html>'), /glTF/); await bad(via('https://kotu.example/x.glb', glb), /izin verilmeyen/); await bad(net({ '/download': () => { throw new Error(`ağ ${KEY}`); } }), /./); await bad(net({ '/download': () => reply('', { status: 401 }) }), /401/); await bad(via(s3, glb, { headers: { 'content-length': String(200 * 2 ** 20) } }), /büyük/); for (const m of ['sf-../x', '../x', 'a/b', 'sf-123', '__proto__']) await bad(via(s3, glb), /geçersiz model/, m); assert.deepStrictEqual(files(), []);
  const f = via(s3, glb), rel = await withKey(() => A.pull(id, { fetchImpl: f })); assert.ok(fs.readFileSync(path.join(A.store(), rel)).equals(glb)); assert.deepStrictEqual(f.seen.map(([u, k]) => [/amazonaws/.test(u), k]), [[false, `Token ${KEY}`], [true, undefined]], 'anahtar yalnız Sketchfab\'e gider'); assert.strictEqual(await A.pull(id, { fetchImpl: net() }), rel, 'saklanan dosya anahtarsız da kullanılır');
});

test('arşiv: CC BY atfı tam yazılır, CC0 atıf istemez; anahtar kaydedilmeden denenir', async () => {
  assert.strictEqual(A.credit({ ad: 'x', lisans: 'CC0' }), null); assert.strictEqual(A.credit({ ad: 'Old Watch', kisi: 'Ada', lisans: 'CC BY 4.0', sayfa: 'https://sketchfab.com/3d-models/none-1' }), '3D: "Old Watch", Ada, CC BY 4.0, https://sketchfab.com/3d-models/none-1'); assert.match(A.credit({ model: 'araba', ad: 'car' }), /Khronos.*CC BY 4\.0/);
  assert.ok(A.SKETCHFAB.re.test(KEY)); const f = net({ '/v3/me': () => reply({ uid: 'x' }) }); await A.checkKey(KEY, { fetchImpl: f }); assert.strictEqual(f.seen[0][1], `Token ${KEY}`); await assert.rejects(() => A.checkKey(KEY, { fetchImpl: net({ '/v3/me': () => reply('', { status: 401 }) }) }), (e) => /geçersiz/.test(e.userMessage) && !e.message.includes(KEY));
});

// --- sahne tarifi ---
const { cleanPlan, planMessages, UC_MAX, planReal } = require('../src/realPlan'), { cleanScene, asScene } = require('../src/realThree');
const talk = 'Sabahın ilk yudumu beynimizde bir kapıyı aralar', nes = (o = {}) => ({ ara: 'brass pocket watch', ne: 'cep saati', boy: 0.06, yer: 'merkez', ...o }), uc = (o = {}) => ({ nesneler: [nes()], plan: 'yakin', hareket: 'yaklas', ortam: 'ev', ...o });
const film = (uclar = {}, o = {}) => ({ ton: 'umut', baslik: 'Saat', aciklama: 'Kısa.', cekimler: Array.from({ length: 10 }, (_, i) => ({ metin: talk, yazi: i ? '' : 'Zamanın sırrı', tarif: 'saat', arama: ['old clock'], ...(uclar[i] ? { uc: uclar[i] } : {}) })), ...o }), REQ = { sure: 45, dil: 'tr', uc: true };

test('sahne tarifi: nesneler temizlenir; fazlası, araması ya da boyu olmayan, çok ortamlı film geri çevrilir', () => {
  assert.strictEqual(cleanScene(null), null); const s = cleanScene(uc({ nesneler: [nes({ yer: 'sol', ara: ' Old  Book! ' }), nes(), nes({ yer: 'merkez', boy: 500 }), nes({ yer: 'uzay' })], plan: 'x', hareket: 'zıpla', ortam: 'ay', model: '../x' }));
  assert.deepStrictEqual([s.nesneler.map((n) => [n.ara, n.yer]), s.nesneler[2].boy, s.plan, s.hareket, s.ortam, s.model], [[['brass pocket watch', 'merkez'], ['old book', 'sol'], ['brass pocket watch', 'sag'], ['brass pocket watch', 'sag']], 80, 'genis', 'yorunge', 'studyo', undefined]);
  for (const [n, re] of [[[], /1-4 nesne/], [Array(5).fill(nes()), /1-4 nesne/], [[nes({ ara: '' })], /"ara"/], [[nes({ boy: 'büyük' })], /"boy"/], ['x', /1-4 nesne/]]) assert.throws(() => cleanScene(uc({ nesneler: n })), re); assert.throws(() => cleanScene({ plan: 'genis' }), /1-4 nesne/);
  const p = cleanPlan(film({ 2: uc(), 5: uc({ ortam: 'gece' }) }), REQ); assert.strictEqual(p.cekimler.filter((c) => c.uc).length, 2); assert.throws(() => cleanPlan(film({ 1: uc(), 3: uc({ ortam: 'gece' }), 5: uc({ ortam: 'orman' }) }), REQ), /ortam/); assert.throws(() => cleanPlan(film(Object.fromEntries(Array.from({ length: UC_MAX[45] + 1 }, (_, i) => [i + 1, uc()]))), REQ), /en fazla/);
  assert.ok(cleanPlan(film({ 2: uc() }), { ...REQ, uc: false }).cekimler.every((c) => !c.uc), 'istenmeden gelen 3B sahne alınmaz'); assert.deepStrictEqual(cleanPlan(p, p, { strict: false }).cekimler[2].uc, p.cekimler[2].uc, 'düzenlemede sahne korunur');
});
test('sahne tarifi: eski tek nesneli kayıt yeni biçime çevrilir', () => {
  assert.deepStrictEqual(asScene({ model: 'araba', ad: 'car', hareket: 'yaklas', ortam: 'gece' }), { nesneler: [{ ara: 'car', ne: 'car', boy: 1, yer: 'merkez', model: 'araba', ad: 'car' }], plan: 'genis', hareket: 'yaklas', ortam: 'gece' }); const s = cleanScene(uc()); assert.strictEqual(asScene(s), s);
});
test('sahne tarifi: 3B kuralları isteme yalnız seçenek açıkken yazılır', async () => {
  const text = (o) => planMessages({ konu: 'saat', sure: 45, dil: 'tr', ...o })[0].content, t = text({ uc: true }); assert.doesNotMatch(text({}), /3B SAHNELER|"uc"/); for (const re of [/3B SAHNELER/, /"ara"/, /"boy"/, /"plan"/, /insan, hayvan/, new RegExp(`en fazla ${UC_MAX[45]} sahne`)]) assert.match(t, re);
  const s = await planReal({ konu: 'saat', ...REQ }, { chat: async () => JSON.stringify({ uygunluk: 'tam', ...film({ 2: uc() }) }) }); assert.strictEqual(s.cekimler[2].uc.nesneler[0].ara, 'brass pocket watch');
});
