// Mürekkep Stüdyo: her yaratık ve yaratıksız her konu her çekim tipinde geçerli sahne verir, plan denetlenir, sesler ve uçlar çalışır. Claude ve çizim sahtedir (ağ yok).
const { LOC } = require('./helpers/fixtures');
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ink-test-'));
process.env.USERS_FILE = path.join(tmp, 'users.json');
process.env.OUT_DIR = path.join(tmp, 'out');
process.env.DATA_DIR = path.join(tmp, 'data');
process.env.SESSION_SECRET = 'test-secret';

const users = require('../src/users');
const { createApp } = require('../server');
const { planMessages, planStory } = require('../src/inkVideo');
const { VOICES, castOf, palVoiceOf, sameSource } = require('../src/inkVoices');
const { mix } = require('../remotion/ink/sound');
const G = globalThis.InkGuide, { CREATURES, PROPS } = globalThis.InkModels;

const shot = (tip, over = {}) => ({ tip, metin: tip === 'ciglik' ? 'KAÇIN!' : 'Sakın ona arkanı dönme', konusan: 'anlatici', nesne: 'can', nesne2: 'beyin', nesne3: 'dna', kisi: 'kral', kisi_cins: 'kadin', duygu: 'anlatir', sonuc: 'devrilir', buyuk: 'sag', sayi: '%70', yazilar: tip === 'karsilastir' ? ['bir', 'iki'] : tip === 'sayi' ? ['oran'] : ['bir', 'iki', 'üç'], degerler: [1, 5, 2.5], birim: 'kg', yillar: ['1299'], etki: 'ses', tepki: 'kacar', hareket: tip === 'gokyuzu' ? 'iner' : 'don', kiyas: 'insan', kiyas_yazi: 'insan', olcu: '6 M', adet: 3, uyanir: 'evet', ...over });
const story = (over = {}) => ({ uygunluk: 'tam', baslik: 'Deneme', aciklama: 'Kısa. #deneme', mekan: 'kar', zaman: 'gunduz', yaratik: 'yeti', yardimci: 'penguen', kahraman: { kiyafet: 'dagci', cins: 'kadin' }, cekimler: ['acilis', 'kesit', 'goz', 'burun', 'ciglik', 'nesne', 'benzetme', 'kullan', 'firlat', 'uyku', 'bekle', 'surpriz'].map((t) => shot(t)), ...over });

test('mürekkep stüdyo: her yaratık, her çekim tipi, her anda geçerli ve sınırlar içinde çizim verisi verir', () => {
  const nums = (v, where) => { if (typeof v === 'number') assert.ok(Number.isFinite(v), where); else if (Array.isArray(v)) v.forEach((x) => nums(x, where)); };
  for (const [yaratik, c] of Object.entries(CREATURES)) {
    const mekan = c.yer === 'deniz' ? ['deniz'] : Object.keys(G.PLACES).filter((m) => !['deniz', 'oda', 'uzay'].includes(m));
    const tips = Object.keys(G.SHOTS).filter((t) => !(t === 'bin' && yaratik === 'kraken'));
    for (const [n, tip] of tips.entries()) {
      const s = { ...story(), yaratik, mekan: mekan[n % mekan.length], zaman: G.TIMES[n % 4], cekimler: [shot(tip)] }, k = G.make(s);
      for (const p of [0, 0.2, 0.45, 0.7, 0.99]) {
        const where = `${yaratik}/${tip}@${p}`, r = k.stage(0, { T: p * 3 + 5, t: p * 3, D: 3, p });
        nums(r.cam.P || r.cam.ro || [], where); for (const t of r.tents) { nums(t.P, where); nums([t.r0, t.r1], where); } r.puffs.forEach((q) => nums(q, where));
        assert.ok(r.M.prims.length <= 120, `${where}: ${r.M.prims.length} parça`); assert.ok(r.M.groups.length <= 14, where); assert.ok(r.tents.length <= 6, where);
        for (const q of r.M.prims) nums(Object.values(q).flat(3).filter((x) => typeof x === 'number'), where);
      }
    }
  }
});

// Yaratıksız konu: Claude'un kendi tasarladığı nesneyle
const ROKET = { ad: 'roket', parcalar: [{ b: 'silindir', yer: [0, 1.6, 0], olcu: [0.7, 2], renk: '#f2efe6', ad: 'govde' }, { b: 'koni', yer: [0, 2.95, 0], olcu: [0.7, 0.7, 0], renk: '#d8402c', doku: 'parlak' }, { b: 'ucgen', kose: [[0.3, 1.2, 0], [0.8, 0.4, 0], [0.3, 0.6, 0]], olcu: [0.08], renk: '#d8402c', ayna: true }, { b: 'cubuk', yer: [0, 0.25, 0], uc: [0, -0.3, 0], olcu: [0.36, 0.06], renk: '#ff9a2e', doku: 'isik' }, { b: 'halka', yer: [0, 1, 0], olcu: [0.8, 0.1], don: [90, 0, 0], renk: '#55606e' }] };
const free = (tips, over = {}) => story({ yaratik: 'yok', mekan: 'uzay', nesneler: { roket: ROKET }, cekimler: tips.map((t) => shot(t, { nesne: 'roket', etki: 'isik' })), ...over });
const TOPIC = ['dev', 'anlat', 'incele', 'karsilastir', 'surec', 'donusum', 'uygula', 'cogal', 'konus', 'sayi', 'grafik', 'kapanis'];

test('mürekkep stüdyo: yaratıksız her çekim, her mekânda, tasarlanan nesneyle geçerli ve sınırlar içinde', () => {
  const nums = (v, where) => { if (typeof v === 'number') assert.ok(Number.isFinite(v), where); else if (Array.isArray(v)) v.forEach((x) => nums(x, where)); };
  const full = { ad: 'dolu', parcalar: Array.from({ length: 26 }, (_, i) => ({ b: 'kutu', yer: [i, 0, 0], olcu: [1, 1, 1], renk: '#336699' })) };
  for (const mekan of Object.keys(G.PLACES)) for (const tip of Object.keys(G.SHOTS).filter((t) => !G.BEAST.includes(t) && !(t === 'kesit' && mekan === 'uzay'))) for (const nesne of ['roket', 'dolu', 'dunya']) {
    const k = G.make({ ...free([]), dil: 'tr', yaratik: null, mekan, nesneler: Object.fromEntries(Object.entries({ roket: ROKET, dolu: full }).map(([k, o]) => [k, globalThis.InkScenes.cleanObject(o, k)])), cekimler: [shot(tip, { nesne, nesne2: nesne, nesne3: nesne })] });
    for (const p of [0, 0.3, 0.6, 0.99]) {
      const where = `${mekan}/${tip}/${nesne}@${p}`, r = k.stage(0, { T: p * 3 + 5, t: p * 3, D: 3, p });
      nums(r.cam.P || r.cam.ro || [], where); assert.ok(r.M.prims.length <= 120, `${where}: ${r.M.prims.length} parça`); assert.ok(r.M.groups.length <= 14, `${where}: ${r.M.groups.length} grup`); assert.ok(r.puffs.length <= 40, where);
      for (const q of r.M.prims) nums(Object.values(q).flat(3).filter((x) => typeof x === 'number'), where);
    }
  }
});

test('mürekkep stüdyo: yaratıksız plan temizlenir ve çevrilir; bozuk nesne ve yaratık isteyen çekim reddedilir', () => {
  const s = G.cleanStory(free(TOPIC), { dil: 'tr', sure: 45 });
  assert.strictEqual(G.make(s).info(0).tr, null); // video geçiş bulanıklığıyla başlamaz
  assert.strictEqual(s.yaratik, null); assert.deepStrictEqual(Object.keys(s.nesneler), ['roket']); assert.deepStrictEqual(s.cekimler[4].yazilar, ['BİR', 'İKİ', 'ÜÇ']); assert.deepStrictEqual(s.cekimler[10].degerler, [1, 5, 2.5]);
  const bad = (over, re, tips = TOPIC) => assert.throws(() => G.cleanStory(free(tips, over), { dil: 'tr', sure: 45 }), re);
  bad({}, /yaratık ister/, TOPIC.map((t) => (t === 'uygula' ? 'kovala' : t))); bad({ nesneler: {} }, /"roket" nesnesi yok/); bad({}, /ilk çekim/, ['kapanis', ...TOPIC.slice(1)]);
  for (const [q, re] of [[{ b: 'prizma' }, /geçersiz/], [{ renk: 'mavi' }, /renk/], [{ doku: 'cam' }, /doku/]]) bad({ nesneler: { roket: { parcalar: [{ ...ROKET.parcalar[0], ...q }, ROKET.parcalar[1]] } } }, re);
  bad({ nesneler: { roket: { parcalar: Array(27).fill(ROKET.parcalar[0]) } } }, /en fazla 26/);
  bad({ yaratik: 'trex' }, /sığmaz/);
  const tr = s.cekimler.map((c) => ({ metin: 'One short line', ...(c.yazilar ? { yazilar: c.yazilar.map((_, i) => `thing ${i}`) } : {}), ...(c.sayi ? { sayi: '70%' } : {}) }));
  const en = G.translateStory(s, { baslik: 'T', aciklama: 'x', cekimler: tr }, 'en');
  assert.deepStrictEqual(en.cekimler[4].yazilar, ['THING 0', 'THING 1', 'THING 2']); assert.strictEqual(en.cekimler[9].sayi, '70%'); assert.deepStrictEqual(en.nesneler, s.nesneler);
  assert.throws(() => G.translateStory(s, { cekimler: tr.map((c) => ({ ...c, ...(c.yazilar ? { yazilar: ['x'] } : {}) })) }, 'en'), /öğe/);
});

test('mürekkep stüdyo: plan temizlenir; uydurma seçenek, yanlış mekân ve bozuk kurgu anlaşılır hatayla geri döner', () => {
  const s = G.cleanStory(story(), { dil: 'tr', sure: 45 });
  assert.strictEqual(s.cekimler[0].metin, 'Sakın ona arkanı dönme.'); assert.strictEqual(s.cekimler[2].kiyas_yazi, 'İNSAN'); assert.strictEqual(s.cekimler[2].olcu, '6 m'); assert.strictEqual(s.cekimler[4].konusan, 'yardimci');
  const bad = (over, re) => assert.throws(() => G.cleanStory(story(over), { dil: 'tr', sure: 45 }), re);
  bad({ yaratik: 'dinazor' }, /yaratik.*trex/); bad({ mekan: 'deniz' }, /karada/); bad({ yaratik: 'kraken' }, /deniz/); bad({ cekimler: story().cekimler.slice(1) }, /ilk çekim/); bad({ cekimler: story().cekimler.slice(0, 4) }, /çekim sayısı/);
  bad({ cekimler: story().cekimler.map((c) => (c.tip === 'nesne' ? { ...c, nesne: 'bazuka' } : c)) }, /nesne/);
  const en = G.translateStory(s, { baslik: 'Test', aciklama: 'x', cekimler: s.cekimler.map(() => ({ metin: 'Never turn your back', kiyas_yazi: 'giraffe' })) }, 'en');
  assert.deepStrictEqual(en.cekimler.map((c) => c.tip), s.cekimler.map((c) => c.tip)); assert.strictEqual(en.cekimler[2].kiyas_yazi, 'GIRAFFE'); assert.strictEqual(en.dil, 'en');
  assert.throws(() => G.translateStory(s, { cekimler: [] }, 'en'), /öğe/);
});

test('mürekkep stüdyo: her dilde ve her ses kaynağında 2 kadın + 2 erkek ses, örnek kaydı var; yardımcı anlatıcıdan farklı sesle konuşur', () => {
  for (const dil of ['tr', 'en']) {
    for (const kaynak of ['edge', 'elevenlabs']) assert.deepStrictEqual(VOICES[dil].filter((v) => v.kaynak === kaynak && !v.marka).map((v) => v.cins).sort(), ['erkek', 'erkek', 'kadin', 'kadin']);
    assert.strictEqual(VOICES[dil][0].kaynak, 'edge'); // seçim yapılmazsa kredi harcanmaz
    for (const v of VOICES[dil]) { assert.ok(fs.statSync(path.join(__dirname, '..', 'web/public/ink/ses', `${dil}-${v.id}.mp3`)).size > 20000); assert.notStrictEqual(palVoiceOf(dil, v.id).cins, v.cins); assert.strictEqual(palVoiceOf(dil, v.id).kaynak, v.kaynak); }
  }
  const s = { ...G.cleanStory(story(), { dil: 'tr', sure: 45 }), ses: 'derya' };
  assert.strictEqual(castOf(s, 0).kaynak, 'elevenlabs'); for (let i = 0; i < 5; i++) assert.strictEqual(castOf({ ...s, ses: 'emel' }, i).kaynak, 'edge');
  assert.strictEqual(castOf(s, 0).voice, VOICES.tr.find((v) => v.id === 'derya').voice); assert.strictEqual(castOf(s, 4).text, 'Kaçın!'); assert.ok(castOf(s, 4).pitch > 1);
});

test('mürekkep stüdyo: her mekânda ses videoyu doldurur, kırpılmaz', () => {
  for (const mekan of Object.keys(G.PLACES)) {
    const s = ['oda', 'uzay'].includes(mekan) ? free(TOPIC, { mekan }) : story({ mekan, yaratik: mekan === 'deniz' ? 'kopekbaligi' : 'trex' }), k = G.make({ ...G.cleanStory(s, { sure: 45 }) }), shots = s.cekimler.map((_, i) => ({ from: i * 1.5, to: i * 1.5 + 1.5, start: i * 1.5, samples: new Float32Array(100) })), [l, r] = mix({ shots, seconds: 18, cues: k.CUES, sound: k.sound });
    let top = 0, sum = 0; for (const c of [l, r]) for (const v of c) { top = Math.max(top, Math.abs(v)); sum += v * v; } assert.ok(top <= 1 && Number.isFinite(sum) && Math.sqrt(sum / l.length) > 0.01, `${mekan} ${top}`);
  }
});

test('mürekkep stüdyo: istem bütün yaratık, nesne ve çekimleri taşır; her konu kabul edilir, zararlı konu nedeniyle birlikte reddedilir', async () => {
  const [sys] = planMessages({ konu: 'x', sure: 45, dil: 'tr' });
  for (const k of [...Object.keys(CREATURES), ...Object.keys(PROPS), ...Object.keys(G.SHOTS), ...Object.keys(G.KITS), ...Object.keys(G.PALS), ...Object.keys(G.PLACES)]) assert.ok(sys.content.includes(k), k);
  assert.ok(!/undefined|\[object/.test(sys.content));
  const r = await planStory({ konu: 'Vergi', sure: 45, dil: 'tr' }, { chat: async () => JSON.stringify(free(TOPIC, { mekan: 'oda' })) }); assert.strictEqual(r.story.yaratik, null);
  await assert.rejects(planStory({ konu: 'x', sure: 45, dil: 'tr' }, { chat: async () => JSON.stringify({ uygunluk: 'yok', not: 'Zararlı tarif.' }) }), (e) => /Zararlı tarif/.test(e.userMessage));
});

// --- fener kuklalar ---
const F = globalThis.InkLantern;
const KISI = { ad: 'kişi', baslik: 'kasket', renk: '#7a3524', ek: 'atki' };
const fshot = (tip, over = {}) => { const d = F.SHOTS[tip]; return { tip, metin: 'Işık hâlâ yanıyor', kisi: 'a', kisi2: 'b', kisi3: 'c', nesne: 'roket', buhar: 'evet', durum: 'soner', duygu: 'mutlu', ...(d.set ? {} : { mekan: d.ic ? 'atolye' : 'tepe' }), ...over }; };
const FT = ['uyku', 'koy', 'tezgah', 'yuru', 'nobet', 'karsi', 'elden_ele', 'nesne', 'tekne', 'fener', 'safak', 'grup'];
const lantern = (over = {}) => ({ gorunum: 'fener', uygunluk: 'tam', baslik: 'Deneme', aciklama: 'x', mevsim: 'kar', kisiler: { a: KISI, b: { ...KISI, baslik: 'hemsire' }, c: { ...KISI, baslik: 'balikci', boy: 'kucuk' } }, nesneler: { roket: ROKET }, cekimler: FT.map((t) => fshot(t)), ...over });

test('fener kuklalar: her çekim, uygun her mekânda, her başlık ve ekle sınırlar içinde geçerli çizim verisi verir', () => {
  const nums = (v, where) => { if (typeof v === 'number') assert.ok(Number.isFinite(v), where); else if (Array.isArray(v)) v.forEach((x) => nums(x, where)); };
  const dolu = globalThis.InkScenes.cleanObject({ ad: 'dolu', parcalar: Array.from({ length: 26 }, (_, i) => ({ b: 'kutu', yer: [i, 0, 0], olcu: [1, 1, 1], renk: '#336699' })) }, 'dolu'), hats = Object.keys(F.HATS), extras = Object.keys(F.EXTRAS); let n = 0;
  for (const tip of Object.keys(F.SHOTS)) for (const mekan of Object.keys(F.PLACES)) {
    let s; const kisiler = Object.fromEntries([...'abcdef'].map((id) => [id, { ...KISI, baslik: hats[n % hats.length], ek: extras[n++ % extras.length], boy: n % 5 ? 'normal' : 'kucuk' }])), first = tip === 'uyku' ? 'koy' : 'uyku', shots = [first, tip, 'safak', 'yuru', 'fener', 'nobet', 'karsi', 'grup'];
    try { s = G.cleanStory(lantern({ kisiler, mevsim: Object.keys(F.SEASONS)[n % 3], cekimler: shots.map((t, i) => fshot(t, i === 1 && !F.SHOTS[tip].set ? { mekan } : {})) }), { dil: 'tr', sure: 30 }); } catch (e) { assert.match(e.message, /mekânında olmaz|birbirinin aynısı/); continue; }
    s.nesneler.roket = dolu; const k = G.make(s);
    for (const p of [0, 0.3, 0.6, 0.99]) { const where = `${tip}/${mekan}@${p}`, r = k.stage(1, { T: p * 3 + 5, t: p * 3, D: 3, p }); nums(r.cam.pos, where); assert.ok(r.M.prims.length <= 120, `${where}: ${r.M.prims.length} parça`); assert.ok(r.M.groups.length <= 14, `${where}: ${r.M.groups.length} grup`); assert.ok(r.lights.length > 0 || ['safak', 'fener'].includes(tip), where); assert.ok(r.lights.length <= 8, where); nums(r.lights.flat(3), where); for (const q of r.M.prims) nums(Object.values(q).flat(3).filter((x) => typeof x === 'number'), where); nums(Object.values(r.look).flat(2).filter((x) => typeof x === 'number'), where); }
  }
});

test('fener kuklalar: plan temizlenir, çevrilir; bozuk kişi, mekân ve kurgu anlaşılır hatayla döner', async () => {
  const s = G.cleanStory(lantern(), { dil: 'tr', sure: 45 }), bad = (over, re) => assert.throws(() => G.cleanStory(lantern(over), { dil: 'tr', sure: 45 }), re), swap = (tip, o) => ({ cekimler: FT.map((t) => fshot(t, t === tip ? o : {})) });
  assert.strictEqual(s.gorunum, 'fener'); assert.strictEqual(s.cekimler[0].metin, 'Işık hâlâ yanıyor.'); assert.strictEqual(G.make(s).info(0).tr, null);
  bad({ kisiler: {} }, /kisiler/); bad({ kisiler: { a: { ...KISI, baslik: 'silindir' } } }, /baslik.*kasket/); bad(swap('tezgah', { mekan: 'deniz' }), /olmaz.*firin/); bad(swap('tezgah', { kisi: 'x' }), /kisiler/); bad(swap('nesne', { nesne: 'yok_boyle' }), /nesnesi yok/); bad(swap('karsi', { kisi2: 'a' }), /iki farklı/); bad({ cekimler: ['tekne', ...FT.slice(1)].map((t) => fshot(t)) }, /ilk çekim/);
  const en = G.translateStory(s, { baslik: 'T', aciklama: 'x', cekimler: FT.map(() => ({ metin: 'The light is still on' })) }, 'en'); assert.strictEqual(en.dil, 'en'); assert.deepStrictEqual(en.kisiler, s.kisiler); assert.throws(() => G.translateStory(s, { cekimler: [] }, 'en'), /öğe/);
  const [sys] = planMessages({ konu: 'x', sure: 45, dil: 'en', gorunum: 'fener' }); for (const k of [...Object.keys(F.SHOTS), ...Object.keys(F.HATS), ...Object.keys(F.PLACES), ...Object.keys(F.LIGHTS), ...Object.keys(PROPS)]) assert.ok(sys.content.includes(k), k); assert.ok(!/undefined|\[object|NaN/.test(sys.content));
  assert.strictEqual((await planStory({ konu: 'Gece', sure: 45, dil: 'tr', gorunum: 'fener' }, { chat: async () => JSON.stringify({ ...lantern(), gorunum: undefined }) })).story.gorunum, 'fener');
  assert.ok(castOf({ ...s, ses: 'ahmet' }, 0).rate < 1.12);
  const shots = s.cekimler.map((_, i) => ({ from: i * 1.5, to: i * 1.5 + 1.5, start: i * 1.5, samples: new Float32Array(100) })), k = G.make(s), [l] = mix({ shots, seconds: 18, cues: k.CUES, sound: k.sound }); let sum = 0; for (const v of l) { assert.ok(Math.abs(v) <= 1); sum += v * v; } assert.ok(Math.sqrt(sum / l.length) > 0.01);
});

test('mürekkep stüdyo: diğer dilin sesi, videonun ses kaynağında kalır; ücretsiz videodan kredi harcanmaz', () => {
  assert.strictEqual(sameSource({ dil: 'tr', ses: 'emel', sesler: { tr: 'emel', en: 'liam' } }, 'en'), 'ava'); assert.strictEqual(sameSource({ dil: 'tr', ses: 'cem', sesler: { tr: 'cem', en: 'caty' } }, 'en'), 'caty'); assert.strictEqual(sameSource({ dil: 'en', ses: 'michael', sesler: {} }, 'tr'), 'doga');
});

test('mürekkep uçları: iki dilde üret → cümleyi ve sesi değiştir → sil; başka kullanıcı göremez', async () => {
  users.addUser('ayse', 'sifre123'); users.addUser('baska', 'sifre123');
  let drawn = [], fail = false, hold = null;
  const app = createApp({
    inkChat: async ([sys]) => JSON.stringify(/uyarlarsın/.test(sys.content) ? { baslik: 'Test', aciklama: 'x', cekimler: story().cekimler.map(() => ({ metin: 'Never turn around' })) } : story()),
    inkRender: async (s, out, poster) => { drawn.push(s); if (hold) await hold; if (fail) throw Object.assign(new Error('x'), { userMessage: 'Kota bitti.' }); fs.writeFileSync(out, 'mp4'); fs.writeFileSync(poster, 'png'); },
  });
  const server = app.listen(0); await new Promise((r) => server.once('listening', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const call = async (method, url, body, cookie) => { const r = await fetch(base + url, { method, headers: { ...LOC, ...(cookie ? { cookie } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined }); const text = await r.text(); let data = text; try { data = JSON.parse(text); } catch { /* dosya */ } return { status: r.status, data, headers: r.headers }; };
  const login = async (username) => (await call('POST', '/api/login', { username, password: 'sifre123' })).headers.get('set-cookie').split(';')[0];
  const wait = async (c) => { for (let i = 0; i < 200; i++) { const { job } = (await call('GET', '/api/ink/job', null, c)).data; if (!['plan', 'translate', 'voice', 'render'].includes(job.status)) return job; await new Promise((r) => setTimeout(r, 20)); } throw new Error('iş bitmedi'); };
  try {
    assert.strictEqual((await call('GET', '/api/ink')).status, 401);
    const a = await login('ayse'), b = await login('baska');
    assert.strictEqual((await call('POST', '/api/ink', { konu: 'x' }, a)).status, 400);
    assert.strictEqual((await call('POST', '/api/ink', { konu: 'Yeti', sure: 31 }, a)).status, 400);
    assert.strictEqual((await call('POST', '/api/ink', { konu: 'Yeti', gorunum: 'yok' }, a)).status, 400);
    assert.strictEqual((await call('POST', '/api/ink', { konu: 'Yeti', sesler: { tr: 'yok' } }, a)).status, 400);
    assert.strictEqual((await call('POST', '/api/ink', { konu: 'Yeti', sure: 45, dil: 'ikisi', sesler: { tr: 'cem', en: 'caty' }, muzik: false }, a)).status, 202);
    const job = await wait(a);
    assert.deepStrictEqual([job.status, job.adim, job.adimlar], ['done', 2, 2], job.error);
    assert.deepStrictEqual(drawn.map((s) => [s.dil, s.ses, s.muzik]), [['tr', 'cem', false], ['en', 'caty', false]]);
    const url = `/api/ink/${job.videoId}`, v = (await call('GET', url, null, a)).data;
    assert.strictEqual(v.ses, 'cem'); assert.deepStrictEqual([...new Set(v.voices.map((x) => x.kaynak))], ['edge', 'elevenlabs']); assert.strictEqual(v.diger[0].dil, 'en');
    assert.strictEqual((await call('GET', `${url}/video`, null, a)).data, 'mp4');
    for (const u of [url, `${url}/video`, `${url}/poster`]) assert.strictEqual((await call('GET', u, null, b)).status, 404);
    assert.strictEqual((await call('DELETE', url, null, b)).status, 404);
    assert.strictEqual((await call('POST', `${url}/translate`, {}, a)).status, 409);

    const metinler = v.cekimler.map((c) => c.metin); metinler[1] = 'Yepyeni bir cümle';
    assert.strictEqual((await call('POST', `${url}/render`, { metinler: [] }, a)).status, 400);
    assert.strictEqual((await call('POST', `${url}/render`, { metinler: metinler.map(() => '') }, a)).status, 400);
    drawn = [];
    assert.strictEqual((await call('POST', `${url}/render`, { metinler, ses: 'deniz', muzik: true }, a)).status, 202);
    assert.strictEqual((await wait(a)).status, 'done');
    assert.deepStrictEqual([drawn[0].cekimler[1].metin, drawn[0].ses, drawn[0].sesler.en, drawn[0].muzik], ['Yepyeni bir cümle.', 'deniz', 'caty', true]);

    // Hata kullanıcıya olduğu gibi söylenir ve eski video bozulmaz
    fail = true; await call('POST', `${url}/render`, { metinler, ses: 'cem' }, a);
    assert.strictEqual((await wait(a)).error, 'Kota bitti.'); fail = false;
    assert.strictEqual((await call('GET', url, null, a)).data.ses, 'deniz');

    let go; hold = new Promise((r) => { go = r; });
    await call('POST', `${url}/render`, { metinler }, a);
    assert.strictEqual((await call('POST', '/api/ink', { konu: 'Başka' }, b)).status, 409);
    assert.strictEqual((await call('DELETE', url, null, a)).status, 409);
    assert.strictEqual((await call('POST', '/api/ink/job/cancel', {}, a)).status, 200); go(); hold = null;
    await new Promise((r) => setTimeout(r, 50));
    assert.strictEqual((await call('DELETE', url, null, a)).status, 200);
    assert.strictEqual((await call('GET', url, null, a)).status, 404);
  } finally { server.close(); }
});

// --- kil arkadaş ---
const C = globalThis.InkClay;
const KT = ['uzak', 'yakin', 'yuz', 'orta', 'yuz', 'alttan', 'yandan', 'tepeden', 'yakin', 'diz'];
const clay = (over = {}) => ({ gorunum: 'kil', uygunluk: 'tam', baslik: 'Deneme', aciklama: 'x', mekan: 'esik', karakter: { ad: 'oyuncak', govde: 'damla', renk: '#5f9a8c', ustunde: 'filiz', ses: 'ince' }, ten: 'esmer', kol: '#223344', esya: 'yok', nesneler: {}, cekimler: KT.map((tip, i) => ({ tip, konusan: i % 2 ? 'karakter' : 'ziyaretci', metin: 'Hâlâ burada mısın', duygu: 'sakin', el: 'yok' })), ...over });
const kshot = (over) => ({ cekimler: clay().cekimler.map((c, i) => (i === 4 ? { ...c, ...over } : c)) });

test('kil arkadaş: her gövde, baş üstü, mekân, ışık, duygu, el ve duruş sınırlar içinde geçerli çizim verisi verir', () => {
  const nums = (v, where) => { if (typeof v === 'number') assert.ok(Number.isFinite(v), where); else if (Array.isArray(v)) v.forEach((x) => nums(x, where)); };
  const big = { parcalar: Array.from({ length: 26 }, (_, i) => ({ b: 'kutu', yer: [(i % 5) * 0.2, i * 0.1, 0], olcu: [1, 0.3, 0.4], renk: '#336699' })) }, bodies = Object.keys(C.BODIES), tops = Object.keys(C.TOPS), places = Object.keys(C.PLACES), lights = Object.keys(C.LIGHTS), feels = Object.keys(C.FEEL), hands = Object.keys(C.HANDS), tips = Object.keys(C.SHOTS).filter((x) => !['uzak', 'uzaklas', 'diz'].includes(x));
  const n = Math.max(bodies.length * places.length, tops.length * lights.length);
  for (let i = 0; i < n; i++) {
    const govde = bodies[i % bodies.length], s = G.cleanStory(clay({ mekan: places[Math.floor(i / bodies.length) % places.length], isik: lights[i % lights.length], esya: i % 3 ? 'yok' : 'kitap', karakter: { ad: 'x', govde, renk: '#aa5522', ustunde: tops[i % tops.length], ...(govde === 'ozel' ? big : {}) }, nesneler: {}, ...kshot({ tip: tips[i % tips.length], duygu: feels[i % feels.length], el: hands[i % hands.length], nesne: 'kalp' }) }), { dil: 'tr', sure: 45 }), k = G.make(s), B = C.bodyOf(s);
    nums([B.top, B.y, B.w, B.r], govde); assert.ok(B.y > 0.15 && B.y < B.top, `${govde}: yüz gövdenin dışında`);
    for (const [q, t] of [[4, 0.1], [4, 2.5], [9, 2.9]]) { const where = `${govde}/${s.mekan}/${s.isik}/${s.cekimler[q].tip}/${s.cekimler[q].duygu}/${s.cekimler[q].el}@${t}`, r = k.stage(q, { T: q * 3 + t, t, D: 3, p: t / 3 }); nums(r.cam.pos, where); assert.ok(r.M.prims.length <= 120, `${where}: ${r.M.prims.length} parça`); assert.ok(r.M.groups.length <= 14, `${where}: ${r.M.groups.length} grup`); assert.ok(r.lights.length > 0 && r.lights.length <= 8, where); nums(r.lights.flat(3), where); for (const p of r.M.prims) nums(Object.values(p).flat(3).filter((x) => typeof x === 'number'), where); nums(Object.values(r.look).flat(2).filter((x) => typeof x === 'number'), where); }
  }
});

test('kil arkadaş: tek plan çekimde kamera ve yüz çekimler arasında sıçramaz, ağız sesle açılır', () => {
  const s = G.cleanStory(clay(), { dil: 'tr', sure: 45 }), k = G.make(s), env = Array.from({ length: 90 }, () => 1), shots = s.cekimler.map((_, i) => ({ from: i * 3, to: i * 3 + 3, env })), at = (i, t) => k.stage(i, { T: i * 3 + t, t, D: 3, p: t / 3, shots });
  for (let i = 1; i < KT.length; i++) { const a = at(i - 1, 2.999).cam.pos, b = at(i, 0).cam.pos; assert.ok(Math.hypot(...a.map((v, j) => v - b[j])) < 0.05, `${KT[i - 1]} → ${KT[i]} sıçradı`); }
  const mute = shots.map((q) => ({ ...q, env: env.map(() => 0) })), n = (sh) => k.stage(1, { T: 4.5, t: 1.5, D: 3, p: 0.5, shots: sh }).M.prims.length; assert.notStrictEqual(n(shots), n(mute));
});

test('kil arkadaş: plan temizlenir, çevrilir, iki ses konuşur; bozuk plan anlaşılır hatayla döner', async () => {
  const s = G.cleanStory(clay(), { dil: 'tr', sure: 45 }), bad = (over, re) => assert.throws(() => G.cleanStory(clay(over), { dil: 'tr', sure: 45 }), re);
  assert.strictEqual(s.isik, 'aksam'); assert.strictEqual(s.cekimler[0].metin, 'Hâlâ burada mısın.');
  bad({ karakter: { ad: 'x', govde: 'ejderha' } }, /govde/); bad({ karakter: { ad: 'x', govde: 'ozel', renk: '#aa5522' } }, /parça/); bad(kshot({ el: 'verir', nesne: 'yok' }), /verir/); bad(kshot({ tip: 'uzak' }), /ilk çekim/); bad(kshot({ metin: 'a'.repeat(120) }), /uzun/); bad({ esya: 'yok_boyle' }, /nesnesi yok/); bad({ cekimler: [] }, /çekim sayısı/); bad({ cekimler: clay().cekimler.map((c) => ({ ...c, konusan: 'ziyaretci' })) }, /konuşmalı/);
  const en = G.translateStory(s, { baslik: 'T', aciklama: 'x', cekimler: KT.map(() => ({ metin: 'You are still here' })) }, 'en'); assert.strictEqual(en.dil, 'en'); assert.deepStrictEqual(en.karakter, s.karakter); assert.throws(() => G.translateStory(s, { cekimler: [] }, 'en'), /öğe/);
  const [sys] = planMessages({ konu: 'x', sure: 45, dil: 'en', gorunum: 'kil' }); for (const k of [C.SHOTS, C.BODIES, C.TOPS, C.PLACES, C.LIGHTS, C.FEEL, C.HANDS, C.SKIN, PROPS].flatMap(Object.keys)) assert.ok(sys.content.includes(k), k); assert.ok(!/undefined|\[object|NaN/.test(sys.content));
  assert.strictEqual((await planStory({ konu: 'Oyuncak', sure: 45, dil: 'tr', gorunum: 'kil' }, { chat: async () => JSON.stringify({ ...clay(), gorunum: undefined }) })).story.gorunum, 'kil');
  for (const ses of ['ahmet', 'emel']) { const v = castOf({ ...s, ses }, 0), k = castOf({ ...s, ses }, 1); assert.notStrictEqual(v.voice, k.voice); assert.strictEqual(v.kaynak, k.kaynak); }
});

// --- anime düello ---
const U = globalThis.InkDuel;
const DT = [['ova'], ['tanit', 'a'], ['tanit', 'b'], ['goz', 'a'], ['kosu'], ['carpisma'], ['kilit'], ['savrulma'], ['hilal', 'a'], ['savunma', 'b'], ['hava'], ['daire'], ['siluet', 'a'], ['don'], ['gercek'], ['gercek_yakin', 'b'], ['son']];
const rivalOf = (ad, over = {}) => ({ ad, govde: 'samuray', baslik: 'samuray', silah: 'katana', sirt: 'pelerin', renk: '#7a1420', renk2: '#22305a', ten: '#d9a07a', ...over });
const duel = (over = {}) => ({ gorunum: 'duello', uygunluk: 'tam', baslik: 'Deneme', aciklama: 'x', mekan: 'ova', hava: 'firtina', a: rivalOf('Kahve'), b: rivalOf('Uyku', { govde: 'sovalye', baslik: 'sovalye', silah: 'kilic', kalkan: true }), gercek: { yer: 'sokak', yas: 'cocuk', a: rivalOf('', { govde: 'gunluk', baslik: 'tencere', silah: 'sopa' }), b: rivalOf('', { govde: 'gunluk', baslik: 'karton', silah: 'oklava', kalkan: true }) }, nesneler: {}, cekimler: DT.map(([tip, kisi]) => ({ tip, kisi, metin: 'İkisi birden koştu' })), ...over });

test('anime düello: her gövde, başlık, silah, mekân, gök ve gerçek yer sınırlar içinde geçerli çizim verisi verir', () => {
  const nums = (v, where) => { if (typeof v === 'number') assert.ok(Number.isFinite(v), where); else if (Array.isArray(v)) v.forEach((x) => nums(x, where)); };
  const K = Object.keys, bodies = K(U.BODIES), heads = K(U.HEADS), arms = K(U.ARMS), backs = K(U.BACKS), places = K(U.PLACES), skies = K(U.SKIES), reals = K(U.REAL), big = { govde: { ad: 'kule', parcalar: Array.from({ length: 26 }, (_, i) => ({ b: 'kutu', yer: [(i % 5) * 0.2, i * 0.1, 0], olcu: [1, 0.3, 0.4], renk: '#336699' })) } };
  for (let i = 0; i < heads.length * 2; i++) {
    const F = (j, o) => rivalOf(`R${j % 2}`, { govde: bodies[j % bodies.length], baslik: heads[j % heads.length], silah: arms[j % arms.length], sirt: backs[j % backs.length], kalkan: j % 3 === 0, kafa: 'kule_x', silah_nesne: 'kitap', ...o });
    const s = G.cleanStory(duel({ mekan: places[i % places.length], hava: skies[i % skies.length], nesneler: { kule_x: big.govde }, a: F(i), b: F(i * 5 + 1), gercek: { yer: reals[i % reals.length], yas: i % 3 ? 'cocuk' : 'yetiskin', a: F(i + 11, { govde: 'gunluk' }), b: F(i * 7 + 12, { govde: 'gunluk' }) } }), { dil: 'tr', sure: 45 }), k = G.make(s);
    DT.forEach(([tip], q) => { for (const t of [0.05, 1.1, 2.9]) { const r = k.stage(q, { T: q * 3 + t, t, D: 3 }), where = `${s.a.govde}/${s.a.baslik}/${s.a.silah}+${s.b.govde}/${s.b.baslik}/${s.b.silah} ${tip}@${t}`; nums(r.cam.pos, where); assert.ok(r.rich <= 120, `${where}: rakipler ${r.rich} parça`); assert.ok(r.M.prims.length <= 120 && r.M.groups.length <= 14, where); for (const p of r.M.prims) { nums([...p.pos, ...p.q, ...p.s, ...p.c, p.k, p.u || 0], where); assert.ok((p.u || 0) < 85, `${where}: parça kimliği ${p.u}`); } } });
  }
});

test('anime düello: plan temizlenir, çevrilir, her çekimin sesi vardır; bozuk plan anlaşılır hatayla döner', async () => {
  const s = G.cleanStory(duel(), { dil: 'tr', sure: 45 }), bad = (over, re) => assert.throws(() => G.cleanStory(duel(over), { dil: 'tr', sure: 45 }), re), shots = (f) => ({ cekimler: duel().cekimler.flatMap(f) });
  bad({ a: rivalOf('Uyku') }, /farklı/); bad({ a: rivalOf('x', { baslik: 'nesne', kafa: 'yok_boyle' }) }, /nesnesi yok/); bad({ hava: 'dolu' }, /hava/); bad(shots((c, i) => (i ? [c] : [{ ...c, tip: 'kilit' }])), /ilk çekim/); bad(shots((c) => (c.tip === 'gercek' ? [] : [c])), /gercek/); bad(shots((c) => (c.tip === 'gercek_yakin' ? [{ ...c, tip: 'kilit' }] : [c])), /yeniden dövüş/); bad(shots((c) => (c.tip === 'kosu' ? [c, c] : [c])), /art arda/);
  const en = G.translateStory(s, { baslik: 'T', aciklama: 'x', adlar: ['Coffee', 'Sleep'], cekimler: DT.map(() => ({ metin: 'They both ran' })) }, 'en'); assert.strictEqual(en.dil, 'en'); assert.strictEqual(en.b.ad, 'Sleep'); assert.deepStrictEqual(en.gercek, s.gercek); assert.throws(() => G.translateStory(s, { cekimler: s.cekimler }, 'en'), /adlar/);
  const [sys] = planMessages({ konu: 'x', sure: 45, dil: 'en', gorunum: 'duello' }); for (const k of [U.SHOTS, U.BODIES, U.HEADS, U.ARMS, U.BACKS, U.PLACES, U.SKIES, U.REAL, U.AGES, PROPS].flatMap(Object.keys)) assert.ok(sys.content.includes(k), k); assert.ok(!/undefined|\[object|NaN/.test(sys.content));
  assert.strictEqual((await planStory({ konu: 'Kahve ile uyku', sure: 45, dil: 'tr', gorunum: 'duello' }, { chat: async () => JSON.stringify({ ...duel(), gorunum: undefined }) })).story.gorunum, 'duello');
  const k = G.make(s), sh = DT.map((_, i) => ({ from: i * 2, to: i * 2 + 2, start: i * 2 + 0.2, end: i * 2 + 1.5, words: [], samples: new Float32Array(1000).fill(0.1) })), [L] = require('../remotion/ink/sound').mix({ shots: sh, seconds: 34, cues: k.CUES, sound: k.sound }); assert.ok(L.every(Number.isFinite)); assert.ok(L.some((v) => Math.abs(v) > 0.1));
});

// --- aksiyon kartı ---
const V = globalThis.InkAction;
const AT = Object.keys(V.SHOTS);
const act = (over = {}) => ({ gorunum: 'aksiyon', uygunluk: 'tam', baslik: 'Deneme', aciklama: 'x', mekan: 'market', isik: 'floresan', kart: { baslik: 'Pazartesi bir canavar olsaydı ne yapardın?', cagri: 'Onu yenmenin yolu' }, kahraman: rivalOf('Deniz', { govde: 'gunluk', baslik: 'sac', silah: 'supurge', sirt: 'yok' }), canavar: { ad: 'Pazartesi', beden: 'ayi', yuz: 'kurukafa' }, esya: 'calar_saat', nesneler: {}, cekimler: AT.map((tip) => ({ tip, metin: 'O gece geldi' })), ...over });

test('aksiyon kartı: her canavar, yer, ışık ve çekim sınırlar içinde geçerli çizim verisi verir', () => {
  const nums = (v, where) => { if (typeof v === 'number') assert.ok(Number.isFinite(v), where); else if (Array.isArray(v)) v.forEach((x) => nums(x, where)); }, K = Object.keys, big = { ad: 'kule', parcalar: Array.from({ length: 26 }, (_, i) => ({ b: 'kutu', yer: [(i % 5) * 0.2, i * 0.1, 0], olcu: [1, 0.3, 0.4], renk: '#336699' })) };
  const heads = K(U.HEADS), arms = K(U.ARMS), bodies = K(U.BODIES);
  for (let i = 0; i < 20; i++) {
    const s = G.cleanStory(act({ mekan: K(V.PLACES)[i % 5], isik: K(V.LIGHTS)[i % 4], nesneler: { kule_x: big }, esya: i % 2 ? 'kule_x' : 'kitap', canavar: { ad: 'X', beden: K(V.BODIES)[(i + (i >> 2)) % 4], yuz: i % 3 ? 'nesne' : 'kurukafa', kafa: 'kule_x' }, kahraman: rivalOf('D', { govde: bodies[i % bodies.length], baslik: heads[i % heads.length], silah: arms[i % arms.length], kafa: 'kule_x', silah_nesne: 'kitap' }) }), { dil: 'tr', sure: 45 }), k = G.make(s);
    AT.forEach((tip, q) => { for (const t of [0.02, 0.9, 1.7, 2.95]) { const r = k.stage(q, { T: q * 3 + t, t, D: 3 }), where = `${s.canavar.beden}/${s.kahraman.baslik}/${s.kahraman.silah} ${tip}@${t}`; nums(r.cam.pos, where); assert.ok(r.M.prims.length <= 120 && r.M.groups.length <= 14, `${where}: ${r.M.prims.length}/${r.M.groups.length}`); for (const p of r.M.prims) { nums([...p.pos, ...p.q, ...p.s, ...p.c, p.k, p.u || 0], where); assert.ok((p.u || 0) < 85, `${where}: parça kimliği ${p.u}`); } } });
  }
});

test('aksiyon kartı: plan temizlenir, çevrilir, sesi vardır; bozuk plan anlaşılır hatayla döner', async () => {
  const s = G.cleanStory(act(), { dil: 'tr', sure: 45 }), bad = (over, re) => assert.throws(() => G.cleanStory(act(over), { dil: 'tr', sure: 45 }), re);
  bad({ kart: { baslik: 'x' } }, /kart/); bad({ kart: { baslik: 'Yeterince uzun başlık' } }, /cagri/); bad({ canavar: { beden: 'ayi' } }, /canavar.ad/); bad({ canavar: { ad: 'x', beden: 'yilan' } }, /beden/); bad({ esya: 'yok_boyle' }, /nesnesi yok/); bad({ cekimler: act().cekimler.reverse() }, /ilk çekim/); bad({ cekimler: [] }, /çekim sayısı/);
  const en = G.translateStory(s, { baslik: 'T', aciklama: 'x', canavar_adi: 'Monday', kart: { baslik: 'If Monday were a monster', cagri: 'How to beat it' }, cekimler: AT.map(() => ({ metin: 'It came at night' })) }, 'en'); assert.strictEqual(en.dil, 'en'); assert.strictEqual(en.canavar.ad, 'Monday'); assert.strictEqual(en.canavar.beden, 'ayi'); assert.throws(() => G.translateStory(s, { cekimler: [] }, 'en'), /öğe/);
  const [sys] = planMessages({ konu: 'x', sure: 45, dil: 'en', gorunum: 'aksiyon' }); for (const k of [V.SHOTS, V.BODIES, V.FACES, V.PLACES, V.LIGHTS, U.HEADS, U.ARMS, PROPS].flatMap(Object.keys)) assert.ok(sys.content.includes(k), k); assert.ok(!/undefined|\[object|NaN/.test(sys.content));
  assert.strictEqual((await planStory({ konu: 'Pazartesi', sure: 45, dil: 'tr', gorunum: 'aksiyon' }, { chat: async () => JSON.stringify({ ...act(), gorunum: undefined }) })).story.gorunum, 'aksiyon');
  const k = G.make(s), sh = AT.map((_, i) => ({ from: i * 2, to: i * 2 + 2, start: i * 2 + 0.2, end: i * 2 + 1.5, words: [], samples: new Float32Array(1000).fill(0.1) })), [L] = require('../remotion/ink/sound').mix({ shots: sh, seconds: AT.length * 2, cues: k.CUES, sound: k.sound }); assert.ok(L.every(Number.isFinite)); assert.ok(L.some((v) => Math.abs(v) > 0.1));
});

// --- sinema motorunu paylaşan görünümler (real.glsl.js, kit.js) ---
const numsOk = (v, where) => { if (typeof v === 'number') assert.ok(Number.isFinite(v), where); else if (Array.isArray(v)) v.forEach((x) => numsOk(x, where)); };
// Sahne sözleşmesi: sayılar geçerli, parça ve grup sayısı real.glsl.js sınırlarında, ışık en fazla 8
const stageOk = (r, where) => { numsOk([r.cam.pos, r.cam.focal, r.focus, r.dof, r.lights, r.puffs], where); assert.ok(r.M.prims.length <= 384 && r.M.groups.length <= 64, `${where}: ${r.M.prims.length}/${r.M.groups.length}`); assert.ok(r.lights.length <= 8 && r.puffs.length <= 64, `${where}: ışık ${r.lights.length}, duman ${r.puffs.length}`); for (const p of r.M.prims) numsOk([...p.pos, ...p.q, ...p.s, ...p.c, p.k], where); };
const speaks = (s) => { const k = G.make(s), n = s.cekimler.length, sh = s.cekimler.map((_, i) => ({ from: i * 2, to: i * 2 + 2, start: i * 2 + 0.2, end: i * 2 + 1.5, words: [], samples: new Float32Array(1000).fill(0.1) })), [L] = require('../remotion/ink/sound').mix({ shots: sh, seconds: n * 2, cues: k.CUES, sound: k.sound }); assert.ok(L.every(Number.isFinite)); assert.ok(L.some((v) => Math.abs(v) > 0.1)); };
const promptHas = (gorunum, lists) => { const [sys] = planMessages({ konu: 'x', sure: 45, dil: 'en', gorunum }); for (const k of lists.flatMap(Object.keys)) assert.ok(sys.content.includes(k), k); assert.ok(!/undefined|\[object|NaN/.test(sys.content)); };
const TOWER = { ad: 'kule', parcalar: Array.from({ length: 26 }, (_, i) => ({ b: 'kutu', yer: [(i % 5) * 0.2, i * 0.1, 0], olcu: [1, 0.3, 0.4], renk: '#336699' })) };

const Y = globalThis.InkDream, KIT = globalThis.InkKit;
const YT = [['vinn'], ['bakis'], ['yan', 'oda'], ['yan', 'ruya'], ['on'], ['takip', 'oda'], ['takip', 'ruya'], ['tepe', 'oda'], ['tepe', 'ruya'], ['ziplama', 'oda'], ['ziplama', 'ruya'], ['surucu'], ['genis'], ['duman'], ['gulumse']];
const dream = (over = {}) => ({ gorunum: 'ruya', uygunluk: 'tam', baslik: 'Deneme', aciklama: 'x', cocuk: { ad: 'Can', sac: 'dagin' }, oyuncak: { tur: 'araba', renk: '#1c4fa8' }, dunya: 'neon', engel: 'trex', nesneler: {}, cekimler: YT.map(([tip, yer]) => ({ tip, yer, metin: 'Motor sesi hazır' })), ...over });

test('oyuncak rüya: her oyuncak, dünya, saç ve çekim sınırlar içinde geçerli çizim verisi verir', () => {
  const K = Object.keys, toys = K(Y.TOYS), worlds = K(Y.WORLDS), hairs = K(KIT.HAIRS), foes = [...K(Y.CREATURES), 'kitap', 'kule_x'];
  for (let i = 0; i < 21; i++) {
    const tur = toys[i % toys.length], s = G.cleanStory(dream({ dunya: worlds[(i + (i / 7 | 0)) % worlds.length], engel: foes[i % foes.length], cocuk: { ad: 'A', sac: hairs[i % hairs.length] }, oyuncak: { tur, nesne: tur === 'nesne' ? 'kule_x' : undefined, renk: '#aa3322' }, nesneler: { kule_x: TOWER } }), { dil: 'tr', sure: 45 }), k = G.make(s);
    YT.forEach(([tip, yer], q) => { for (const t of [0.02, 1.3, 2.95]) stageOk(k.stage(q, { T: q * 3 + t, t, D: 3 }), `${tur}/${s.dunya} ${tip}-${yer}@${t}`); });
  }
});

test('oyuncak rüya: plan temizlenir, çevrilir, sesi vardır; bozuk plan anlaşılır hatayla döner', async () => {
  const s = G.cleanStory(dream(), { dil: 'tr', sure: 45 }), bad = (over, re) => assert.throws(() => G.cleanStory(dream(over), { dil: 'tr', sure: 45 }), re);
  assert.strictEqual(s.cocuk.yuz, 'cocuk'); assert.strictEqual(s.cekimler[4].yer, 'ruya');
  bad({ dunya: 'cehennem' }, /dunya/); bad({ oyuncak: { tur: 'tank' } }, /oyuncak.tur/); bad({ oyuncak: { tur: 'nesne' } }, /nesne/); bad({ engel: 'yok_boyle' }, /nesnesi yok/); bad({ cekimler: dream().cekimler.reverse() }, /ilk çekim/); bad({ cekimler: [] }, /çekim sayısı/);
  const en = G.translateStory(s, { baslik: 'T', aciklama: 'x', cekimler: YT.map(() => ({ metin: 'The engine is ready' })) }, 'en'); assert.strictEqual(en.dil, 'en'); assert.deepStrictEqual(en.oyuncak, s.oyuncak); assert.throws(() => G.translateStory(s, { cekimler: [] }, 'en'), /öğe/);
  promptHas('ruya', [Y.SHOTS, Y.WORLDS, Y.TOYS, Y.WHERE, KIT.HAIRS, Y.CREATURES, PROPS]); speaks(s);
  assert.strictEqual((await planStory({ konu: 'Yarış', sure: 45, dil: 'tr', gorunum: 'ruya' }, { chat: async () => JSON.stringify({ ...dream(), gorunum: undefined }) })).story.gorunum, 'ruya');
});

const Q = globalThis.InkTime;
const human = (o = {}) => ({ ad: 'Ada', yuz: 'uzun', sac: 'kisa', kiyafet: 'kaftan', renk: '#224466', ...o });
const TZ = Object.keys(Q.SHOTS);
const age = (over = {}) => ({ gorunum: 'zaman', uygunluk: 'tam', baslik: 'Deneme', aciklama: 'x', kisiler: { a: human(), b: human({ kiyafet: 'zirh' }), c: human({ kiyafet: 'elbise' }) }, nesneler: { kule_x: TOWER }, cekimler: TZ.slice(0, 8).map((tip, i) => ({ tip, yer: Object.keys(Q.PLACES)[i], isik: 'gunduz', saklan: 'kaya', olay: 'yok', kisi: ['a', 'b', 'c'], nesne: 'kitap', olcek: 'el', etiket: 'İlk kitap', tarih: '1450', metin: 'Kapı aralık. İlk sayfa basılıyor' })), ...over });

test('zaman yolcusu: her çekim, yer, ışık, saklanma, olay ve ölçek sınırlar içinde geçerli çizim verisi verir', () => {
  const K = Object.keys, P = K(Q.PLACES), L = K(Q.LIGHTS), H = K(Q.HIDES), E = K(Q.EVENTS), Z = K(Q.SCALES), hats = K(KIT.HATS), wear = K(KIT.CLOTHES), hair = K(KIT.HAIRS), beard = K(KIT.BEARDS), face = K(KIT.FACES); let n = 0;
  const base = G.cleanStory(age(), { dil: 'tr', sure: 45 });
  for (const tip of TZ) for (const yer of P) { n++; const kisiler = Object.fromEntries(['a', 'b', 'c'].map((id, i) => [id, KIT.people(human({ yuz: face[(n + i) % face.length], sac: hair[(n * 3 + i) % hair.length], sakal: beard[(n + i) % 4], baslik: hats[(n + i * 5) % hats.length], kiyafet: wear[(n + i * 3) % wear.length] }), id)])), s = { ...base, nesneler: { kule_x: base.nesneler.kule_x || G.cleanStory(age({ cekimler: age().cekimler.map((c) => ({ ...c, nesne: 'kule_x' })) }), { dil: 'tr', sure: 45 }).nesneler.kule_x }, kisiler, cekimler: [{ tip, yer, isik: L[n % L.length], saklan: H[n % H.length], olay: E[n % E.length], kisi: tip === 'sahne' ? [] : ['a', 'b', 'c'], nesne: n % 2 ? 'kule_x' : 'kitap', olcek: Z[(n >> 1) % 4], fark: n % 3 === 0, etiket: 'x', tarih: 'y', metin: 'x' }] }, k = G.make(s); for (const t of [0.02, 2.4, 3.1, 5.7]) stageOk(k.stage(0, { T: t, t, D: 6 }), `${tip}/${yer}/${s.cekimler[0].olay}@${t}`); }
});

test('zaman yolcusu: plan temizlenir, çevrilir, sesi vardır; bozuk plan anlaşılır hatayla döner', async () => {
  const s = G.cleanStory(age(), { dil: 'tr', sure: 45 }), one = (over) => ({ cekimler: age().cekimler.map((c, i) => (i ? c : { ...c, ...over })) }), bad = (over, re) => assert.throws(() => G.cleanStory(age(over), { dil: 'tr', sure: 45 }), re);
  assert.ok(!s.nesneler.kule_x); bad(one({ yer: 'mars' }), /yer/); bad(one({ kisi: ['z'] }), /kisiler içinde yok/); bad(one({ tip: 'tartis', kisi: ['a'] }), /en az 2/); bad(one({ nesne: 'yok' }), /nesne ister/); bad(one({ tarih: '' }), /tarih/); bad({ cekimler: [] }, /çekim sayısı/);
  const en = G.translateStory(s, { baslik: 'T', aciklama: 'x', cekimler: s.cekimler.map(() => ({ etiket: 'First book', tarih: '1450 AD', metin: 'The door is open' })) }, 'en'); assert.strictEqual(en.cekimler[0].etiket, 'First book'); assert.deepStrictEqual(en.kisiler, s.kisiler); assert.throws(() => G.translateStory(s, { cekimler: [] }, 'en'), /öğe/);
  promptHas('zaman', [Q.SHOTS, Q.PLACES, Q.LIGHTS, Q.HIDES, Q.EVENTS, Q.SCALES, KIT.FACES, KIT.HAIRS, KIT.HATS, KIT.CLOTHES, KIT.BEARDS, PROPS]); speaks(s);
  assert.strictEqual((await planStory({ konu: 'Kitap', sure: 45, dil: 'tr', gorunum: 'zaman' }, { chat: async () => JSON.stringify({ ...age(), gorunum: undefined }) })).story.gorunum, 'zaman');
});

const W = globalThis.InkPaint;
const canvasOf = (n = 2, over = {}) => ({ gorunum: 'tablo', uygunluk: 'tam', baslik: 'Deneme', aciklama: 'x', nesneler: { kule_x: TOWER }, tablolar: Array.from({ length: n }, (_, i) => ({ yer: Object.keys(W.PLACES)[i], isik: 'altin', veren: human({ durus: 'ucan', kiyafet: 'toga' }), alan: human({ durus: 'uzanan' }), nesne: 'kitap' })), cekimler: Array.from({ length: n * W.NSHOT }, (_, i) => ({ tip: Object.keys(W.SHOTS)[i % W.NSHOT], metin: 'Biri veriyor, biri bekliyor' })), ...over });

test('tablonun içine: her yer, ışık ve duruşta uçuş kesintisizdir ve çizim verisi geçerlidir', () => {
  const K = Object.keys, wear = K(KIT.CLOTHES), hair = K(KIT.HAIRS), face = K(KIT.FACES), shots = Array.from({ length: W.NSHOT }, (_, i) => ({ from: i * 4, to: i * 4 + 4 })); let n = 0;
  for (const yer of K(W.PLACES)) for (const durus of K(W.GIVE)) for (const alan of K(W.TAKE)) { n++; const s = { gorunum: 'tablo', dil: 'tr', baslik: 'x', nesneler: G.cleanStory(canvasOf(1, { tablolar: [{ ...canvasOf(1).tablolar[0], nesne: 'kule_x' }] }), { dil: 'tr', sure: 30 }).nesneler, cekimler: canvasOf(1).cekimler, tablolar: [{ yer, isik: K(W.LIGHTS)[n % 4], veren: { ...KIT.people(human({ kiyafet: wear[n % wear.length], sac: hair[n % hair.length] }), 'v'), durus }, alan: { ...KIT.people(human({ yuz: face[n % face.length], kiyafet: wear[(n * 5) % wear.length] }), 'a'), durus: alan }, nesne: n % 2 ? 'kule_x' : 'kitap' }] }, k = G.make(s); let last = null;
    for (let t = 0; t < 19.9; t += n % 9 ? 1.9 : 0.1) { const i = Math.min(4, Math.floor(t / 4)), q = k.stage(i, { T: t, t: t - i * 4, D: 4, shots }); stageOk(q, `${yer}/${durus}/${alan}@${t.toFixed(1)}`); if (last && n % 9 === 0) assert.ok(Math.hypot(...q.cam.pos.map((v, j) => v - last[j])) < 0.75, `${yer} kamera sıçradı @${t.toFixed(1)}`); last = q.cam.pos; } }
});

test('tablonun içine: tablo ve çekim düzeni denetlenir, çevrilir, sesi vardır', async () => {
  const s = G.cleanStory(canvasOf(), { dil: 'tr', sure: 45 }), bad = (over, re) => assert.throws(() => G.cleanStory(canvasOf(2, over), { dil: 'tr', sure: 45 }), re);
  assert.ok(!s.nesneler.kule_x); assert.strictEqual(s.tablolar[0].veren.durus, 'ucan'); bad({ tablolar: [] }, /tam 2 tablo/); bad({ cekimler: canvasOf().cekimler.slice(1) }, /tam 10/); bad({ cekimler: canvasOf().cekimler.map((c, i) => (i ? c : { ...c, tip: 'goz' })) }, /olmalı/); bad({ tablolar: canvasOf().tablolar.map((q) => ({ ...q, yer: 'mars' })) }, /yer/);
  const en = G.translateStory(s, { baslik: 'T', aciklama: 'x', cekimler: s.cekimler.map(() => ({ metin: 'One gives' })) }, 'en'); assert.deepStrictEqual(en.tablolar, s.tablolar); assert.throws(() => G.translateStory(s, { cekimler: [] }, 'en'), /öğe/);
  promptHas('tablo', [W.PLACES, W.LIGHTS, W.GIVE, W.TAKE, W.SHOTS, KIT.FACES, KIT.HAIRS, KIT.CLOTHES, PROPS]); speaks(s);
  assert.strictEqual((await planStory({ konu: 'Ateş', sure: 45, dil: 'tr', gorunum: 'tablo' }, { chat: async () => JSON.stringify({ ...canvasOf(), gorunum: undefined }) })).story.gorunum, 'tablo');
});

const ESN = globalThis.InkSitcom;
const skit = (over = {}) => ({ gorunum: 'esnaf', uygunluk: 'tam', baslik: 'Deneme', aciklama: 'x', dukkan: { tur: 'tamirhane', tabela: 'Usta İşi', alt: 'Tamir' }, musteri: human({ ses: 'kadin', yapi: 'ince', kiyafet: 'elbise' }), nesneler: { kule_x: TOWER }, cekimler: Array.from({ length: 12 }, (_, i) => ({ tip: Object.keys(ESN.SHOTS)[i % 9], kisi: ESN.WHO[i % 3], kime: ESN.WHO[(i + 1) % 3], duygu: 'mutlu', jest: 'anlat', nesne: 'kitap', vurgu: ['Usta', 'olmayan'], metin: 'Usta, bu nasıl iş?' })), ...over });

test('esnaf komedisi: her dükkân, çekim, konuşan, duygu ve jest sınırlar içinde geçerli çizim verisi verir', () => {
  const K = Object.keys, wear = K(KIT.CLOTHES), hair = K(KIT.HAIRS), face = K(KIT.FACES), hats = K(KIT.HATS), S0 = G.cleanStory(skit({ cekimler: skit().cekimler.map((c) => ({ ...c, nesne: 'kule_x' })) }), { dil: 'tr', sure: 45 }); let n = 0;
  for (const tur of K(ESN.SHOPS)) for (const tip of K(ESN.SHOTS)) for (const kisi of ESN.WHO) { n++; const kime = ESN.WHO.filter((w) => w !== kisi)[n % 2], who = Object.fromEntries(ESN.WHO.map((w, i) => [w, { ...KIT.people(human({ yuz: face[(n + i) % face.length], sac: hair[(n + i * 2) % hair.length], sakal: K(KIT.BEARDS)[(n + i) % 4], baslik: hats[(n + i * 5) % hats.length], kiyafet: wear[(n + i * 4) % wear.length] }), w), yapi: K(ESN.BUILD)[(n + i) % 4], ses: 'erkek' }])), k = G.make({ ...S0, ...who, dukkan: { ...S0.dukkan, tur }, cekimler: [{ tip, kisi, kime, duygu: K(ESN.MOOD)[n % 8], jest: K(ESN.GEST)[n % 6], nesne: n % 2 ? 'kule_x' : 'kitap', vurgu: [], metin: 'x' }] }); for (const t of [0.03, 1.4, 2.9]) stageOk(k.stage(0, { T: t + n, t, D: 3 }), `${tur}/${tip}/${kisi}@${t}`); }
});

test('esnaf komedisi: plan temizlenir, vurgu metinden seçilir, üç rol ayrı seslenir', async () => {
  const s = G.cleanStory(skit(), { dil: 'tr', sure: 45 }), bad = (over, re) => assert.throws(() => G.cleanStory(skit(over), { dil: 'tr', sure: 45 }), re), first = (over) => ({ cekimler: skit().cekimler.map((c, i) => (i ? c : { ...c, ...over })) });
  assert.deepStrictEqual(s.cekimler[0].vurgu, ['usta']); assert.strictEqual(s.usta.yapi, 'tombul'); assert.ok(!s.nesneler.kule_x); bad({ dukkan: { tur: 'uzay', tabela: 'x' } }, /dukkan.tur/); bad(first({ kisi: 'patron' }), /kisi/); bad(first({ tip: 'yakin' }), /ilk çekim/); bad({ cekimler: skit().cekimler.map((c, i) => ({ ...c, tip: i % 2 ? 'omuz' : 'genis', kisi: 'usta' })) }, /iki kişi/);
  const { castOf } = require('../src/inkVoices'), v = [0, 1, 2].map((i) => castOf({ ...s, ses: 'ahmet' }, i)); assert.strictEqual(new Set(v.map((q) => `${q.voice}/${q.pitch}`)).size, 3); assert.match(v[ESN.WHO.indexOf('musteri')].voice, /Emel/); assert.ok(v.every((q) => q.kaynak === 'edge'));
  const en = G.translateStory(s, { baslik: 'T', aciklama: 'x', tabela: 'Fix It', alt: 'Repairs', cekimler: s.cekimler.map(() => ({ metin: 'Boss, what is this?', vurgu: ['Boss'] })) }, 'en'); assert.strictEqual(en.dukkan.tabela, 'Fix It'); assert.deepStrictEqual(en.cekimler[0].vurgu, ['boss']); assert.throws(() => G.translateStory(s, { cekimler: [] }, 'en'), /öğe/);
  promptHas('esnaf', [ESN.SHOPS, ESN.BUILD, ESN.VOICE, ESN.MOOD, ESN.GEST, ESN.SHOTS, KIT.FACES, KIT.HAIRS, KIT.CLOTHES, PROPS]); speaks(s);
  assert.strictEqual((await planStory({ konu: 'Yapay zekâ', sure: 45, dil: 'tr', gorunum: 'esnaf' }, { chat: async () => JSON.stringify({ ...skit(), gorunum: undefined }) })).story.gorunum, 'esnaf');
});

const GI = globalThis.InkGiant, BEATS = ['yuruyus', 'minik', 'bakis', 'kamci', 'dusus', 'yakala', 'tasi', 'alkis', 'indir'];
const rescue = (over = {}) => ({ gorunum: 'dev', uygunluk: 'tam', baslik: 'Deneme', aciklama: 'x', yer: 'cadde', hava: 'yagmur', kahraman: {}, tehlike: 'depo', sizinti: 'su', minik: 'kedi', adet: 2, nesneler: { kule_x: TOWER }, cekimler: BEATS.map((tip) => ({ tip, metin: 'Yukarı bak, depo kopuyor' })), ...over });

test('dev kahraman: her yer, hava, sızıntı, minik ve çekim sınırlar içinde geçerli çizim verisi verir', () => {
  const K = Object.keys, wear = K(KIT.CLOTHES), hair = K(KIT.HAIRS), hats = K(KIT.HATS), tiny = [...K(GI.TINY), 'kule_x', 'kitap'], S0 = G.cleanStory(rescue({ minik: 'kule_x' }), { dil: 'tr', sure: 45 }); let n = 0;
  for (const yer of K(GI.PLACES)) for (const hava of K(GI.SKIES)) for (const tip of K(GI.SHOTS)) { n++; const m = n + Math.floor(n / 12), s = { ...S0, yer, hava, kahraman: KIT.people(human({ yuz: 'guclu', sac: hair[n % hair.length], baslik: hats[n % hats.length], kiyafet: wear[n % wear.length] }), 'k'), sizinti: K(GI.SPILL)[m % 6], tehlike: ['depo', 'kule_x', 'dunya'][m % 3], minik: tiny[m % tiny.length], adet: 1 + (m % 3), cekimler: [{ tip, metin: 'x' }] }, k = G.make(s); for (const t of [0.02, 1.2, 2.2, 3.9]) stageOk(k.stage(0, { T: t + n, t, D: 4 }), `${yer}/${hava}/${tip}@${t}`); }
});

test('dev kahraman: olay sırası denetlenir, plan çevrilir, sesi vardır', async () => {
  const s = G.cleanStory(rescue(), { dil: 'tr', sure: 45 }), bad = (over, re) => assert.throws(() => G.cleanStory(rescue(over), { dil: 'tr', sure: 45 }), re), order = (L) => ({ cekimler: L.map((tip) => ({ tip, metin: 'Bak şuna' })) });
  assert.strictEqual(s.kahraman.kiyafet, 'atlet'); assert.ok(!s.nesneler.kule_x); assert.strictEqual(s.tehlike, 'depo');
  bad(order(['yuruyus', 'minik', 'yakala', 'kamci', 'dusus', 'tasi', 'yuz', 'alkis']), /burada olamaz/); bad(order(['yuruyus', 'minik', 'bakis', 'kamci', 'dusus', 'tasi', 'yuz', 'alkis']), /yakala/); bad(order(['yuruyus', 'minik', 'bakis', 'kosu', 'yakala', 'tasi', 'yuz', 'alkis']), /kamci/); bad({ minik: 'yok' }, /minik/); bad({ minik: 'ejder_x' }, /minik/); bad({ yer: 'mars' }, /yer/);
  const en = G.translateStory(s, { baslik: 'T', aciklama: 'x', cekimler: s.cekimler.map(() => ({ metin: 'Look up' })) }, 'en'); assert.deepStrictEqual(en.kahraman, s.kahraman); assert.strictEqual(en.minik, 'kedi'); assert.throws(() => G.translateStory(s, { cekimler: [] }, 'en'), /öğe/);
  promptHas('dev', [GI.PLACES, GI.SKIES, GI.SPILL, GI.TINY, GI.SHOTS, KIT.FACES, KIT.HAIRS, KIT.CLOTHES, PROPS]); speaks(s);
  assert.strictEqual((await planStory({ konu: 'Ozon', sure: 45, dil: 'tr', gorunum: 'dev' }, { chat: async () => JSON.stringify({ ...rescue(), gorunum: undefined }) })).story.gorunum, 'dev');
});
