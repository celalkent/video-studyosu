// Gerçekçi Video: kendi üretimimiz + stok aynı filmde. Üretim, yedek, sürdürme, değiştirme, kilit ve eski kayıt. Claude, stok, üretici ve çizim sahtedir.
const { LOC } = require('./helpers/fixtures');
const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), path = require('path'), os = require('os');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'mix-test-'));
Object.assign(process.env, { USERS_FILE: path.join(tmp, 'users.json'), OUT_DIR: path.join(tmp, 'out'), DATA_DIR: path.join(tmp, 'data'), SESSION_SECRET: 'test-secret', ENV_FILE: path.join(tmp, '.env'), ADMIN_USER: 'ayse', PIXABAY_API_KEY: '', PEXELS_API_KEY: '' });
const users = require('../src/users'), { createApp } = require('../server'), LOCK = require('../src/gpuLock');
users.addUser('ayse', 'sifre123'); users.addUser('baska', 'sifre123');
const long = 'A hollowed pine log canoe rests on a misty river bank at dawn, wet moss, soft side light, natural wood grain.', NOTE = /yapay zekâ ile üretilmiştir/;
const clip = (id) => ({ id: String(id), ad: `klip ${id}`, sure: 12, kapak: 'https://images.pexels.com/1.jpg', dosya: `https://videos.pexels.com/${id}.mp4`, sayfa: 'https://www.pexels.com/x', kisi: `Kişi ${id}`, kaynak: 'Pexels' });

async function studio(o = {}) {
  const s = { drew: [], moved: [], downloads: [], drawn: [], chats: [], own: [1, 3], ready: true, onDraw: () => {}, onMove: () => {}, look: () => true, ...o }, sent = (m) => m[0].content, ids = (m) => [...m[1].content.matchAll(/^Sahne (\d+):/gm)].map((x) => Number(x[1]));
  const app = createApp({ real: {
    bekle: 1, three: { status: async () => ({ hazir: true }) },
    gen: { status: () => ({ hazir: s.ready, eksik: 0 }), drawImage: async ({ prompt, format, out }, { onChild }) => { s.drew.push([prompt, format]); await s.onDraw(s.drew.length, prompt, onChild); fs.writeFileSync(out, 'png'); }, animate: async ({ image, prompt, out }, { onChild }) => { assert.ok(fs.existsSync(image)); s.moved.push(prompt); await s.onMove(s.moved.length, onChild); fs.writeFileSync(out, 'klip'); return { sure: 5.92 }; }, still: (a, b) => { fs.writeFileSync(b, 'jpg'); return b; }, clipStills: () => [], board: async (f, b) => { fs.writeFileSync(b, 'pano'); return b; } },
    ...(s.noStock ? {} : { footage: { search: async () => [], sheets: async () => [], candidates: async ([q]) => (q === 'latte art' ? [clip(90)] : Array.from({ length: 14 }, (_, i) => clip(i + 1))), download: async (url, file) => { s.downloads.push(url); fs.writeFileSync(file, 'ham'); }, prepare: async (src, out, f, need) => { assert.ok(fs.existsSync(src)); fs.writeFileSync(out, 'kesik'); return { sure: need, lum: 0.4, sat: 0.3 }; } } }),
    chat: async (m) => {
      const q = sent(m), kind = /işaretlerin yerini/.test(q) ? 'isaret' : /kurgucususun/.test(q) ? 'klip' : /iyileştiriyorsun/.test(q) ? 'fikir' : /Her sahnenin adayları/.test(q) ? 'resim' : /denetliyorsun/.test(q) ? 'denetim' : /sıfırdan üretmek için/.test(q) ? 'tarif' : /uyarlarsın/.test(q) ? 'ceviri' : 'plan'; s.chats.push(kind);
      if (kind === 'isaret') return JSON.stringify({ yerler: ids(m).map((n) => ({ sahne: n, var: true, bas: [0.2, 0.3], son: [0.3, 0.3] })) }); if (kind === 'klip') return JSON.stringify({ secimler: ids(m).map((n) => ({ sahne: n, secim: 0 })) }); if (kind === 'fikir') return JSON.stringify({ tarifler: ids(m).map((n) => ({ sahne: n, resim: `${long} FİKİR` })) }); if (kind === 'resim') return JSON.stringify({ secimler: ids(m).map((n) => ({ sahne: n, secim: 0 })) });
      if (kind === 'denetim') return JSON.stringify({ sonuc: ids(m).map((n) => (s.look(n) ? { sahne: n, uygun: true } : { sahne: n, uygun: false, neden: 'gemi eridi', hareket: long })) }); if (kind === 'tarif') return JSON.stringify({ kadraj: 'genis', resim: `${long} YENİ`, hareket: `${long} YENİ` });
      if (kind === 'ceviri') { const p = JSON.parse(m[1].content); p.cekimler.forEach((c) => { c.metin = 'The first morning sip quietly opens a door in our brain'; }); return JSON.stringify(p); }
      return JSON.stringify({ uygunluk: 'tam', ton: 'umut', baslik: 'Gemi', aciklama: 'Kısa.', cekimler: Array.from({ length: 10 }, (_, i) => ({ metin: 'Sabahın ilk yudumu beynimizde bir kapıyı aralar', yazi: i ? '' : 'Gemiler', tarif: 'kayık', arama: ['wooden boat'], ...(s.marks?.[i] ? { isaret: s.marks[i] } : {}), ...(/KENDİ ÜRETİMİMİZ/.test(q) && (/stok görüntü yok/.test(q) || s.own.includes(i)) ? { uret: { kadraj: 'genis', resim: long, hareket: long } } : {}) })) });
    },
    sound: async (story, out) => { fs.writeFileSync(out, 'ses'); return { frames: 300, shots: story.cekimler.map((_, i) => ({ from: i * 3, to: i * 3 + 3, words: [] })) }; },
    draw: async ({ story, tmp: t, format, klipler, dir, isaretler }, { onVideo }) => { for (const k of klipler) assert.ok(fs.existsSync(path.join(dir, k.dosya))); s.drawn.push({ dil: story.dil, format, cekimler: story.cekimler, klipler, isaretler }); for (const x of ['mp4', 'jpg']) fs.writeFileSync(`${t}.${x}`, x); await onVideo(format, `${t}.mp4`, `${t}.jpg`); },
  } });
  const server = app.listen(0); await new Promise((r) => server.once('listening', r)); const base = `http://127.0.0.1:${server.address().port}`;
  s.call = async (method, url, body, cookie = s.a) => { const r = await fetch(base + url, { method, headers: { ...LOC, ...(cookie ? { cookie } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined }), text = await r.text(); let data = text; try { data = JSON.parse(text); } catch { /* dosya */ } return { status: r.status, data, headers: r.headers }; };
  const login = async (username) => (await s.call('POST', '/api/login', { username, password: 'sifre123' }, null)).headers.get('set-cookie').split(';')[0]; s.a = await login('ayse'); s.b = await login('baska');
  s.wait = async () => { for (let i = 0; i < 400; i++) { const { job } = (await s.call('GET', '/api/real/job')).data; if (['done', 'error', 'cancelled'].includes(job.status)) return job; await new Promise((r) => setTimeout(r, 15)); } throw new Error('iş bitmedi'); };
  s.make = async (more = {}) => { const r = await s.call('POST', '/api/real', { konu: 'gemi', goruntu: 'karisik', ...more }); assert.strictEqual(r.status, 202, JSON.stringify(r.data)); return s.wait(); }; s.get = async (id) => (await s.call('GET', `/api/real/${id}`)).data; s.texts = (v) => v.cekimler.map(({ metin, yazi }) => ({ metin, yazi }));
  s.close = async () => { for (const v of (await s.call('GET', '/api/real')).data.videos) await s.call('DELETE', `/api/real/${v.id}`); for (const v of (await s.call('GET', '/api/real')).data.yarim) await s.call('DELETE', `/api/real/yarim/${v.id}`); server.close(); }; return s;
}

test('karışık: üretilen sahneler iki dilde bir kez üretilir, açıklamaya yapay zekâ notu yazılır', async () => {
  const s = await studio(); try {
    const u = (await s.call('GET', '/api/real')).data.uretim; assert.deepStrictEqual([u.hazir, u.sinir[60]], [true, 8]); const job = await s.make({ dil: 'ikisi' }); assert.strictEqual(job.status, 'done', job.error); assert.deepStrictEqual([s.moved.length, s.downloads.length], [2, 8]); assert.ok(s.drew.every(([p]) => /FİKİR/.test(p)), 'stoktan alınan fikir tarife girer');
    const v = await s.get(job.videoId); assert.deepStrictEqual([v.cekimler[1].klip.dikey, v.cekimler[1].uret.dikey, v.cekimler[0].uret], [null, { var: true, uyari: '' }, null]); assert.match(v.aciklama, NOTE); assert.match((await s.get(v.diger[0].id)).aciklama, /AI-generated/); assert.match(s.drawn[0].klipler[1].dosya, /^ur-k1-dikey-/); assert.ok(s.drawn[0].klipler[1].uretim);
    assert.strictEqual((await s.call('GET', `/api/real/${job.videoId}/scene/1?f=dikey`)).data, 'png'); assert.strictEqual((await s.call('GET', `/api/real/${job.videoId}/scene/0`)).status, 404); assert.strictEqual((await s.call('GET', `/api/real/${job.videoId}/scene/1`, null, s.b)).status, 404); assert.ok(!LOCK.busy(), 'kilit bırakılır');
  } finally { await s.close(); }
});
test('üretim ortasında durdurulan video kaldığı yerden sürer', async () => {
  const s = await studio(); try {
    s.onMove = (n, onChild) => n === 2 && new Promise((_, j) => onChild({ kill: () => j(new Error('kapandı')) })); await s.call('POST', '/api/real', { konu: 'gemi', goruntu: 'karisik' }); for (let i = 0; i < 300 && s.moved.length < 2; i++) await new Promise((r) => setTimeout(r, 10)); const mid = (await s.call('GET', '/api/real/job')).data.job; assert.deepStrictEqual([mid.status, mid.sahne], ['hareket', 4]); await s.call('POST', '/api/real/job/cancel', {}); await new Promise((r) => setTimeout(r, 80)); assert.ok(!LOCK.busy());
    const half = (await s.call('GET', '/api/real')).data.yarim; assert.strictEqual(half.length, 1); const drew = s.drew.length, plans = s.chats.filter((x) => x === 'plan').length; s.onMove = () => {}; assert.strictEqual((await s.call('POST', `/api/real/yarim/${half[0].id}`)).status, 202); const job = await s.wait(); assert.strictEqual(job.status, 'done', job.error);
    assert.deepStrictEqual([s.moved.length, s.drew.length, s.chats.filter((x) => x === 'plan').length], [3, drew, plans], 'biten sahne ve resimler yeniden üretilmez');
  } finally { await s.close(); }
});
test('üretilemeyen ya da denetimden geçemeyen sahne stokla dolar; bellek hatası işi durdurur', async () => {
  let s = await studio({ look: (n) => n !== 2 }); try { const job = await s.make(), v = await s.get(job.videoId); assert.strictEqual(job.status, 'done', job.error); assert.ok(v.cekimler[1].klip.dikey); assert.strictEqual(v.cekimler[3].klip.dikey, null); assert.match(v.cekimler[1].uret.dikey.uyari, /eridi/); assert.strictEqual(new Set(v.cekimler.map((c) => c.klip.dikey?.id).filter(Boolean)).size, 9); } finally { await s.close(); }
  s = await studio({ onDraw: (n) => { if (n <= 2) throw new Error('sd-cli 1'); } }); try { const job = await s.make(), v = await s.get(job.videoId); assert.strictEqual(job.status, 'done', job.error); assert.ok(v.cekimler[1].klip.dikey, 'iki kez çizilemeyen sahne stoğa döner'); assert.strictEqual(v.cekimler[3].klip.dikey, null); } finally { await s.close(); }
  s = await studio({ onDraw: () => { throw Object.assign(new Error('bellek'), { code: 'BELLEK', userMessage: 'Bilgisayarın belleği azaldı.' }); } }); try { const job = await s.make(); assert.deepStrictEqual([job.status, job.error], ['error', 'Bilgisayarın belleği azaldı.']); assert.strictEqual(s.drew.length, 1); assert.strictEqual((await s.call('GET', '/api/real')).data.yarim.length, 1); } finally { await s.close(); }
});
test('yalnız kendi üretimimiz: stok anahtarı istemez, stok indirmez; kurulu değilse ve bilinmeyen kaynakta 400', async () => {
  const s = await studio(); try {
    const job = await s.make({ goruntu: 'uretim' }); assert.strictEqual(job.status, 'done', job.error); assert.deepStrictEqual([s.moved.length, s.downloads.length], [10, 0]); assert.strictEqual((await s.call('POST', '/api/real', { konu: 'gemi', goruntu: 'hepsi' })).status, 400); s.ready = false; for (const goruntu of ['uretim', 'karisik']) assert.match((await s.call('POST', '/api/real', { konu: 'gemi', goruntu })).data.error, /resim:setup/); assert.strictEqual((await s.call('GET', '/api/real')).data.uretim.hazir, false);
  } finally { await s.close(); }
  const n = await studio({ noStock: true }); try { assert.strictEqual((await n.call('POST', '/api/real', { konu: 'gemi', goruntu: 'karisik' })).status, 400); const r = await n.call('POST', '/api/real', { konu: 'gemi', goruntu: 'uretim' }); assert.strictEqual(r.status, 202, 'anahtarsız başlar'); await n.wait(); } finally { await n.close(); }
});
test('üretilen sahne stokla değişir, geri döner, yenilenir; stok sahne üretime çevrilir', async () => {
  const s = await studio({ own: [1] }); try {
    const job = await s.make({ dil: 'ikisi' }), url = `/api/real/${job.videoId}`; let v = await s.get(job.videoId); const cekimler = s.texts(v), render = async (b, code = 202) => { const r = await s.call('POST', `${url}/render`, { cekimler, ...b }); assert.strictEqual(r.status, code, JSON.stringify(r.data)); if (code === 202) assert.strictEqual((await s.wait()).status, 'done'); return s.get(job.videoId); };
    await s.call('POST', `${url}/search`, { sahne: 1, format: 'dikey', arama: 'latte art' }); v = await render({ secim: [{ sahne: 1, format: 'dikey', klip: '90' }] }); assert.strictEqual(v.cekimler[1].klip.dikey.id, '90'); assert.doesNotMatch(v.aciklama, NOTE); v = await render({}); assert.strictEqual(v.cekimler[1].klip.dikey.id, '90', 'seçim korunur');
    v = await render({ secim: [{ sahne: 1, format: 'dikey', klip: null }] }); assert.strictEqual(v.cekimler[1].klip.dikey, null); assert.strictEqual(s.moved.length, 1); assert.match(v.aciklama, NOTE);
    v = await render({ yenile: [{ sahne: 1, istek: 'gece olsun' }] }); assert.strictEqual(s.moved.length, 2); assert.match(s.drew.at(-1)[0], /YENİ/); const tarif = s.chats.filter((x) => x === 'tarif').length; await render({ yenile: [{ sahne: 1 }] }); assert.deepStrictEqual([s.moved.length, s.chats.filter((x) => x === 'tarif').length], [3, tarif], 'isteksiz yenileme tarifi değiştirmez');
    v = await render({ yenile: [{ sahne: 5 }] }); assert.strictEqual(v.cekimler[5].klip.dikey, null); assert.ok(v.cekimler[5].uret.dikey.var); const en = v.diger[0].id, moved = s.moved.length; await s.call('POST', `/api/real/${en}/render`, { cekimler: s.texts(await s.get(en)) }); assert.strictEqual((await s.wait()).status, 'done'); assert.strictEqual((await s.get(en)).cekimler[5].klip.dikey, null, 'öteki dil de üretilen sahneyi kullanır'); assert.strictEqual(s.moved.length, moved);
    for (const yenile of [[{ sahne: 99 }], [{ sahne: 1, istek: 'x'.repeat(401) }]]) await render({ yenile }, 400); s.ready = false; await render({ yenile: [{ sahne: 1 }] }, 400);
  } finally { await s.close(); }
});
test('ekran kartı doluyken üretimli video başlamaz, stok video başlar; eski kayıt yeniden çizilir', async () => {
  const s = await studio(), free = LOCK.hold('Tarih Tanığı'); try {
    const r = await s.call('POST', '/api/real', { konu: 'gemi', goruntu: 'karisik' }); assert.strictEqual(r.status, 409); assert.match(r.data.error, /Tarih Tanığı/); const job = await s.make({ goruntu: undefined }); assert.strictEqual(job.status, 'done', job.error); assert.strictEqual(s.moved.length, 0); const v = await s.get(job.videoId); assert.ok(v.cekimler.every((c) => c.uret === null)); assert.doesNotMatch(v.aciklama, NOTE);
    const f = path.join(tmp, 'data', 'real', 'ayse', `${job.videoId}.json`), o = JSON.parse(fs.readFileSync(f, 'utf8')); delete o.goruntu; fs.writeFileSync(f, JSON.stringify(o)); assert.strictEqual((await s.call('POST', `/api/real/${job.videoId}/render`, { cekimler: s.texts(v).map((c, i) => (i === 2 ? { ...c, oynama: { renk: 'eski', yakin: 3 } } : c)) })).status, 202); assert.strictEqual((await s.wait()).status, 'done'); assert.deepStrictEqual((await s.get(job.videoId)).cekimler[2].oynama, { renk: 'eski', yakin: 1.6, x: 0.5, y: 0.5, hiz: 1 });
  } finally { free(); await s.close(); }
});
test('işaretin yeri klibe bakılarak bulunur, aynı klipte yeniden sorulmaz; klip değişince yeniden sorulur', async () => {
  const s = await studio({ marks: { 0: { tur: 'olcu', metre: 400 }, 2: { tur: 'ok', ne: 'geminin burnu' } } }); try {
    const job = await s.make({ goruntu: 'stok' }), n = () => s.chats.filter((x) => x === 'isaret').length; assert.strictEqual(job.status, 'done', job.error); assert.deepStrictEqual(s.drawn[0].isaretler.slice(0, 3), [{ tur: 'olcu', metre: 400 }, null, { tur: 'ok', bas: [0.2, 0.3], son: [0.3, 0.3] }]); assert.strictEqual(n(), 1);
    const url = `/api/real/${job.videoId}`, cekimler = s.texts(await s.get(job.videoId)); await s.call('POST', `${url}/render`, { cekimler }); await s.wait(); assert.strictEqual(n(), 1); assert.ok(s.drawn.at(-1).isaretler[2]); await s.call('POST', `${url}/search`, { sahne: 2, format: 'dikey', arama: 'latte art' }); await s.call('POST', `${url}/render`, { cekimler, secim: [{ sahne: 2, format: 'dikey', klip: '90' }] }); await s.wait(); assert.strictEqual(n(), 2);
  } finally { await s.close(); }
});
