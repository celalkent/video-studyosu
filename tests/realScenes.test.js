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
  assert.strictEqual(cleanScene(null), null); const s = cleanScene(uc({ nesneler: [nes({ yer: 'sol', ara: ' Old  Book! ' }), nes(), nes({ yer: 'merkez', boy: 0.001 }), nes({ yer: 'uzay' })], plan: 'x', hareket: 'zıpla', ortam: 'ay', model: '../x' }));
  assert.deepStrictEqual([s.nesneler.map((n) => [n.ara, n.yer]), s.nesneler[2].boy, s.plan, s.hareket, s.ortam, s.model], [[['brass pocket watch', 'merkez'], ['old book', 'sol'], ['brass pocket watch', 'sag'], ['brass pocket watch', 'sag']], 0.01, 'genis', 'yorunge', 'studyo', undefined]);
  for (const [n, re] of [[[], /1-4 nesne/], [Array(5).fill(nes()), /1-4 nesne/], [[nes({ ara: '' })], /"ara"/], [[nes({ boy: 'büyük' })], /"boy"/], [[nes({ boy: 40 })], /en fazla 6 metre/], ['x', /1-4 nesne/]]) assert.throws(() => cleanScene(uc({ nesneler: n })), re); assert.throws(() => cleanScene({ plan: 'genis' }), /1-4 nesne/);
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

// --- dizilim ---
test('dizilim: nesneler gerçek boylarına göre durur, birbirine girmez, istenen yere gelir', () => {
  const { place } = require('../remotion/real3d/layout'), n = (yer, boy, boyut = [1, 1, 1]) => ({ yer, boy, boyut }), hit = (a, b) => Math.abs(a.x - b.x) < (a.w + b.w) / 2 - 1e-6 && Math.abs(a.z - b.z) < (a.d + b.d) / 2 - 1e-6;
  for (const dikey of [false, true]) for (const L of [[n('merkez', 1), n('sol', 0.5), n('sag', 0.8, [2, 1, 3]), n('arka', 2)], [n('merkez', 1, [1, 8, 1]), n('sag', 1), n('sag', 1), n('sag', 1)], [n('merkez', 1), n('on', 1), n('on', 1), n('arka', 9)]]) { const { ogeler } = place(L, { dikey }); assert.ok(Math.abs(Math.max(ogeler[0].w, ogeler[0].h, ogeler[0].d) - 1) < 1e-9); assert.deepStrictEqual([ogeler[0].x, ogeler[0].z], [0, 0]); ogeler.forEach((a, i) => ogeler.slice(i + 1).forEach((b) => assert.ok(!hit(a, b), JSON.stringify([a, b])))); }
  const { ogeler: [, sol, arka, on], hedef } = place([n('merkez', 1), n('sol', 0.5), n('arka', 1), n('on', 0.3)]); assert.ok(sol.x < 0 && arka.z < 0 && on.z > 0); assert.ok(Math.abs(sol.w - 0.5) < 1e-9); assert.ok(hedef.w >= 1 && hedef.h >= 1);
  const big = (o) => Math.max(o.w, o.h, o.d); assert.ok(Math.abs(big(place([n('merkez', 0.05), n('arka', 30)]).ogeler[1]) - 2.5) < 1e-9); assert.ok(Math.abs(big(place([n('merkez', 30), n('sol', 0.05)]).ogeler[1]) - 0.12) < 1e-9);
  assert.ok(place([n('merkez', 1), n('sag', 9)]).hedef.w <= 2.4, 'dev yan nesne kamerayı uzaklaştırmaz'); assert.throws(() => place([n('merkez', 1, [0, 0, 0])]), /boş model/);
});

// --- model seçimi ---
const { castScenes } = require('../src/realCast');
const aday = (id, o = {}) => ({ model: id, ad: `Ad ${id}`, kapak: 'https://media.sketchfab.com/a.jpeg', kaynak: 'Sketchfab', kisi: 'Ada', lisans: 'CC BY 4.0', sayfa: 'https://sketchfab.com/x', yuz: 1000, ...o });
// pick(tur, sahne satırları) → secimler; look(kaçıncı kare) → { karar, nesne }
async function cast(uclar, { pick, look = () => ({ karar: 'tamam' }), found = { default: ['a', 'b', 'c', 'd'] }, ...deps } = {}) {
  const story = { cekimler: uclar.map((u, i) => ({ metin: `söz ${i}`, tarif: 't', arama: ['x'], ...(u ? { uc: cleanScene(u) } : {}) })) }, log = { ara: [], pull: [], still: [], sheets: 0 }; let tur = 0, kare = 0; const dir = fs.mkdtempSync(path.join(tmp, 'cast-'));
  await castScenes(story, dir, { format: 'dikey', check: () => {}, find: async (q) => { log.ara.push(q); return (found[q] || found.default).map((x) => (typeof x === 'string' ? aday(x) : x)); }, pull: async (m) => { log.pull.push(m); return m; }, still: async (u, f) => { log.still.push(u.nesneler.map((n) => n.model)); fs.writeFileSync(f, 'kare'); }, sheets: async (rows) => { log.sheets++; return []; },
    chat: async (m) => { const s = m[0].content; if (/deneme karesi/i.test(s)) return JSON.stringify({ aciklama: 'x', ...look(kare++) }); const ids = [...m[1].content.matchAll(/^Satır (\d+)/gm)].map((x) => Number(x[1])); return JSON.stringify({ secimler: ids.map((satir) => ({ satir, secim: 0, arama: '', ...(pick ? pick(tur, satir) : {}) })).concat((tur++, [])) }); }, ...deps });
  assert.deepStrictEqual(fs.readdirSync(dir), [], 'geçici resimler silinir'); return { S: story.cekimler.map((c) => c.uc && c.uc.nesneler.map((n) => n.model)), log, story };
}

test('model seçimi: beğenilmeyen aday için yeniden aranır; ana nesne yoksa sahne, yan nesne yoksa yalnız o çıkar', async () => {
  let r = await cast([null, uc(), uc({ nesneler: [nes({ ara: 'old book' })] })]); assert.deepStrictEqual(r.S, [undefined, ['a'], ['a']]); assert.deepStrictEqual([r.story.cekimler[1].uc.nesneler[0].lisans, r.story.cekimler[1].uc.nesneler[0].ne], ['CC BY 4.0', 'cep saati']);
  r = await cast([uc()], { pick: (t) => (t ? {} : { secim: -1, arama: 'Gold Watch!' }), found: { default: ['a', 'b'], 'gold watch': ['z'] } }); assert.deepStrictEqual([r.S, r.log.ara], [[['z']], ['brass pocket watch', 'gold watch']]);
  r = await cast([uc()], { pick: () => ({ secim: -1, arama: 'gold watch' }) }); assert.deepStrictEqual(r.S, [undefined]); assert.ok(r.log.ara.length <= 3); assert.strictEqual((await cast([uc()], { found: { default: [] } })).S[0], undefined);
  const iki = uc({ nesneler: [nes(), nes({ ara: 'old book', yer: 'sol' })] }); assert.deepStrictEqual((await cast([iki], { found: { default: ['a'], 'old book': [] } })).S, [['a']]); assert.deepStrictEqual((await cast([iki], { found: { default: [], 'old book': ['k'] } })).S, [undefined]);
  r = await cast([uc({ nesneler: [nes(), nes({ yer: 'sol' }), nes({ yer: 'arka' })] })], { found: { default: [aday('a', { yuz: 390_000 })] } }); assert.deepStrictEqual(r.S, [['a', 'a']], 'toplam yüzey sınırını aşan yan nesne çıkar');
});
test('model seçimi: deneme karesi beğenilmezse sıradaki aday denenir, sonunda sahneden vazgeçilir', async () => {
  let r = await cast([uc()], { look: (n) => (n ? { karar: 'tamam' } : { karar: 'degistir', nesne: 1 }) }); assert.deepStrictEqual([r.S, r.log.still], [[['b']], [['a'], ['b']]]);
  r = await cast([uc()], { look: () => ({ karar: 'degistir', nesne: 1 }) }); assert.deepStrictEqual([r.S, r.log.still.length], [[undefined], 3]); r = await cast([uc(), uc()], { look: (n) => ({ karar: n ? 'tamam' : 'vazgec' }) }); assert.deepStrictEqual(r.S, [undefined, ['a']]);
  r = await cast([uc()], { pull: async (m) => { if (m === 'a') throw new Error('silinmiş'); } }); assert.deepStrictEqual(r.S, [['b']]); r = await cast([uc()], { still: async () => { throw new Error('ekran kartı'); } }); assert.deepStrictEqual(r.S, [undefined]);
  r = await cast([uc({ nesneler: [nes(), nes({ yer: 'sol' })] })], { found: { default: ['a'] }, look: (n) => (n ? { karar: 'tamam' } : { karar: 'degistir', nesne: 2 }) }); assert.deepStrictEqual(r.S, [['a']], 'yedeği olmayan yan nesne sahneden çıkar');
});
test('model seçimi: Claude yanıt vermezse denetlenmemiş model kullanılmaz; durdurma hatası dışarı çıkar', async () => {
  assert.deepStrictEqual((await cast([uc()], { chat: async () => { throw new Error('sınır doldu'); } })).S, [undefined]); assert.deepStrictEqual((await cast([uc()], { find: async () => { throw new Error('ağ'); } })).S, [undefined]);
  for (const at of [1, 4, 6]) { let n = 0; await assert.rejects(() => cast([uc(), uc()], { check: () => { if (++n >= at) throw new Error('durduruldu'); } }), /durduruldu/, String(at)); }
  let stop = false; await assert.rejects(() => cast([uc()], { check: () => { if (stop) throw new Error('durduruldu'); }, still: async () => { stop = true; throw new Error('sayfa kapandı'); } }), /durduruldu/);
});
test('model seçimi: ters duran nesne çevrilir, Claude\'un verdiği yedek sırası kullanılır', async () => {
  let r = await cast([uc()], { look: (n) => (n ? { karar: 'tamam' } : { karar: 'cevir', nesne: 1, derece: 180 }) }); assert.deepStrictEqual([r.S, r.story.cekimler[0].uc.nesneler[0].don], [[['a']], 180]);
  r = await cast([uc()], { pick: () => ({ secim: 1, yedek: [3, 9, 1] }), look: (n) => (n ? { karar: 'tamam' } : { karar: 'degistir', nesne: 1 }) }); assert.deepStrictEqual(r.log.still, [['b'], ['d']]);
});
