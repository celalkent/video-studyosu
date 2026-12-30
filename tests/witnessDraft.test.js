// Tarih Tanığı: sorular → taslak → onay → üretim → sorulan sahne. Claude, ekran kartı, ses ve çizim sahtedir.
const { LOC, longText: long, witnessPlan: plan, witnessReply: reply } = require('./helpers/fixtures');
const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), path = require('path'), os = require('os');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tanik-taslak-'));
Object.assign(process.env, { USERS_FILE: path.join(tmp, 'users.json'), OUT_DIR: path.join(tmp, 'out'), DATA_DIR: path.join(tmp, 'data'), SESSION_SECRET: 'test-secret', ENV_FILE: path.join(tmp, '.env') });
const users = require('../src/users'), { createApp } = require('../server');

async function panel(user, { badImage = () => false, quota = () => '', anlatici = () => 'kadin' } = {}) {
  users.addUser(user, 'sifre123'); const log = { drew: 0, moved: [], drawn: [], plans: [], draw: [] };
  const app = createApp({ witness: {
    gen: { status: () => ({ hazir: true, eksik: 0 }), drawImage: async ({ out }) => { log.drew++; fs.writeFileSync(out, 'png'); }, still: (s, o) => { fs.writeFileSync(o, 'jpg'); return o; }, clipStills: () => [], board: async (f, o) => { fs.writeFileSync(o, 'pano'); return o; }, animate: async ({ out, devam, tempo }) => { log.moved.push([devam, tempo]); fs.writeFileSync(out, 'klip'); return { sure: tempo === 0.9 ? 5.67 : 6.79, model: 'a14b' }; } },
    chat: async (m) => {
      const s = m[0].content, ids = [...m[1].content.matchAll(/^Sahne (\d+):/gm)].map((x) => Number(x[1]));
      if (/kısa sorular/.test(s)) return JSON.stringify({ sorular: [1, 2, 3].map((n) => ({ soru: `Soru ${n}?`, secenekler: ['A', 'B'] })) });
      if (/metin yazarısın/.test(s)) return JSON.stringify({ cumleler: ids.map((n) => ({ sahne: n, tr: `Cümle ${n}.`, en: `Line ${n}.` })) });
      if (/Tarih danışmanı/.test(s)) return JSON.stringify({ secimler: ids.map((n) => (badImage(n) ? { sahne: n, secim: -1, resim: long } : { sahne: n, secim: 0 })) });
      if (/denetliyorsun/.test(s)) return JSON.stringify({ sonuc: ids.map((n) => ({ sahne: n, uygun: true })) });
      const p = reply(s); if (!p.sahneler) return JSON.stringify(p); log.plans.push(m); p.anlatici = anlatici(); p.sahneler[0].sabit = true; if (/OLAYA TANIKLIK/.test(s)) p.sahneler[3].doruk = true; return JSON.stringify(p);
    },
    sound: async (sc, out) => { log.sc = sc; fs.writeFileSync(out, 'ses'); }, voiceCheck: async () => { if (quota()) throw Object.assign(new Error('kota'), { userMessage: quota() }); }, speak: async (s, d, sures) => sures.map(() => new Float32Array(10)),
    draw: async ({ story, dil, format, klipler, tmp: t }, { onVideo }) => { log.drawn.push(`${dil}-${format}`); log.draw.push({ story, klipler }); fs.writeFileSync(`${t}.mp4`, 'mp4'); fs.writeFileSync(`${t}.jpg`, 'jpg'); await onVideo(`${t}.mp4`, `${t}.jpg`); },
  } });
  const server = app.listen(0); await new Promise((r) => server.once('listening', r)); const base = `http://127.0.0.1:${server.address().port}`; let cookie = '';
  const call = async (method, url, body) => { const r = await fetch(base + url, { method, headers: { ...LOC, ...(cookie ? { cookie } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined }), text = await r.text(); let data = text; try { data = JSON.parse(text); } catch { /* dosya */ } return { status: r.status, data, headers: r.headers }; };
  const wait = async () => { for (let i = 0; i < 300; i++) { const { job } = (await call('GET', '/api/witness/job')).data; if (['done', 'error', 'cancelled'].includes(job.status)) return job; await new Promise((r) => setTimeout(r, 15)); } throw new Error('iş bitmedi'); };
  cookie = (await call('POST', '/api/login', { username: user, password: 'sifre123' })).headers.get('set-cookie').split(';')[0];
  return { log, call, wait, close: () => server.close() };
}

test('taslak: onaylanmadan hiçbir görüntü üretilmez; onaylanınca üretilir', async () => {
  const p = await panel('ayse'), { call, wait, log } = p;
  try {
    const q = await call('POST', '/api/witness/sorular', { konu: 'Fetih', tur: 'olay', dil: 'tr' }); assert.deepStrictEqual([q.status, q.data.sorular.length], [200, 3]); for (const bad of [{ konu: 'x', tur: 'olay' }, { konu: 'Fetih', tur: 'yok' }]) assert.strictEqual((await call('POST', '/api/witness/sorular', bad)).status, 400);
    for (const bad of [{ tur: 'yok' }, { tur: 'olay', cevaplar: 'x' }, { tur: 'olay', cevaplar: [{ soru: 's', cevap: 'x'.repeat(201) }] }]) assert.strictEqual((await call('POST', '/api/witness', { konu: 'Fetih', ...bad })).status, 400, JSON.stringify(bad).slice(0, 50));
    assert.strictEqual((await call('POST', '/api/witness', { konu: 'Fetih', tur: 'olay', dil: 'tr', cevaplar: [{ soru: 'Kim?', cevap: 'Bir kadın' }] })).status, 202); let j = await wait(); assert.deepStrictEqual([j.status, j.hazir, log.drew], ['done', 'draftReady', 0]); assert.match(log.plans[0][1].content, /Kim\? → Bir kadın/);
    const L = (await call('GET', '/api/witness')).data, url = `/api/witness/${L.videos[0].id}`; assert.deepStrictEqual([L.videos[0].taslak, L.videos[0].yarim, L.sahne], [true, false, 9]); let v = (await call('GET', url)).data; assert.deepStrictEqual([v.taslak, v.tur, v.sahneler[0].neden.tr, v.sahneler[0].goster.en], [true, 'olay', 'Taş devrilecek mi?', 'Stone 1 rises.']);
    const r = await call('POST', `${url}/render`, {}); assert.strictEqual(r.status, 409); assert.match(r.data.error, /onayla/); assert.strictEqual(log.drew, 0);
    assert.strictEqual((await call('POST', `${url}/taslak`, { istek: '' })).status, 400); await call('POST', `${url}/taslak`, { istek: 'gece geçsin' }); assert.strictEqual((await wait()).hazir, 'draftReady'); assert.match(log.plans[1][1].content, /gece geçsin/); assert.strictEqual((await call('GET', '/api/witness')).data.videos.length, 1);
    const texts = v.sahneler.map(({ yer, alt }) => ({ yer, alt })); texts[0] = { ...texts[0], yer: { tr: 'Haliç', en: 'Golden Horn' } }; assert.strictEqual((await call('POST', `${url}/onay`, { sahneler: texts })).status, 202); j = await wait(); assert.deepStrictEqual([j.status, j.hazir], ['done', null]);
    v = (await call('GET', url)).data; assert.deepStrictEqual([v.taslak, v.videolar, v.sahneler[0].yer.tr, v.sure], [false, ['tr-dikey'], 'Haliç', 60]); assert.deepStrictEqual(log.moved.map(([, t]) => t), [0.75, 0.75, 0.75, 0.9, 0.75, 0.75, 0.75, 0.75, 0.75]); assert.match(log.moved[0][0], /settles/); assert.strictEqual((await call('POST', `${url}/onay`, {})).status, 409); assert.strictEqual((await call('POST', `${url}/taslak`, { istek: 'yeni bir şey' })).status, 409);
    assert.strictEqual((await call('GET', `${url}/clip/0?f=dikey`)).data, 'klip'); assert.strictEqual((await call('GET', `${url}/clip/9?f=dikey`)).status, 404);
  } finally { p.close(); }
});
test('üç turda düzelmeyen sahne videoya sessizce girmez; kullanıcı onaylayınca birleşir', async () => {
  const p = await panel('berk', { badImage: (n) => n === 2 }), { call, wait, log } = p;
  try {
    await call('POST', '/api/witness', { konu: 'Fetih', tur: 'gizli', dil: 'tr' }); await wait(); const url = `/api/witness/${(await call('GET', '/api/witness')).data.videos[0].id}`; await call('POST', `${url}/onay`, {}); const j = await wait(); assert.deepStrictEqual([j.status, j.hazir, log.drawn, log.moved.length], ['done', 'askReady', [], 8]);
    const v = (await call('GET', url)).data; assert.deepStrictEqual([v.karar, v.sahneler[1].durum.dikey.kotu, v.sahneler[0].durum.dikey.kotu], [[1], true, false]); assert.strictEqual((await call('POST', `${url}/render`, { kabul: [9] })).status, 400);
    await call('POST', `${url}/render`, {}); assert.strictEqual((await wait()).hazir, 'askReady', 'karar verilmeden birleşmez'); await call('POST', `${url}/render`, { kabul: [1] }); assert.strictEqual((await wait()).hazir, null); assert.deepStrictEqual([(await call('GET', url)).data.karar, log.drawn, log.moved.length], [[], ['tr-dikey'], 9]);
  } finally { p.close(); }
});
test('halkın gözünden: anlatım kapatılamaz, taslakta cümleler görünür ve "temsilî" notu vardır', async () => {
  let quota = ''; const p = await panel('cem', { quota: () => quota }), { call, wait, log } = p;
  try {
    await call('POST', '/api/witness', { konu: 'Fetih', tur: 'halk', dil: 'tr', anlatim: false }); await wait(); const url = `/api/witness/${(await call('GET', '/api/witness')).data.videos[0].id}`; let v = (await call('GET', url)).data; assert.deepStrictEqual([v.anlatim, v.sahneler[2].metin.tr], [true, 'Cümle 3.']); assert.match(v.aciklama.tr, /temsilî/i);
    quota = 'Hak yok.'; await call('POST', `${url}/onay`, {}); assert.strictEqual((await wait()).error, 'Hak yok.'); assert.deepStrictEqual([(await call('GET', url)).data.taslak, log.drew], [true, 0], 'ses hakkı yetmezse taslak kalır'); quota = '';
    await call('POST', `${url}/onay`, { anlatim: false }); await wait(); v = (await call('GET', url)).data; assert.ok(v.anlatim && v.videolar.length); const { propsOf } = require('../src/witnessVideo'), d = log.draw[0], x = propsOf({ story: d.story, dil: 'tr', format: 'dikey', klipler: d.klipler, base: '' }); assert.strictEqual(x.not, 'Temsilî anlatım'); assert.ok(x.sahneler.every((s) => s.yaklas === 0), 'yeni klip yapay olarak yaklaştırılmaz');
  } finally { p.close(); }
});
test('eski kayıt: türü ve taslağı olmayan video açılır, sahnesi sorulmadan yenilenir', async () => {
  const p = await panel('derya', { badImage: (n) => n === 1 }), { call, wait, log } = p, id = 'tt-0123456789abcdef', dir = path.join(tmp, 'data', 'witness', 'derya');
  try {
    const s = plan().sahneler.map(({ goster, neden, devam, bitis, ...x }) => ({ ...x, ortam: ['wind'], olaySn: 3 })), st = s.map((_, i) => ({ resim: `r${i}.png`, klip: `k${i}.mp4`, sure: 5.92, bakildi: true, ...(i === 3 ? { kotu: true, uyari: 'eski' } : {}) })); fs.mkdirSync(path.join(dir, id), { recursive: true }); for (const x of st) for (const f of [x.resim, x.klip]) fs.writeFileSync(path.join(dir, id, f), 'x');
    fs.writeFileSync(path.join(dir, `${id}.json`), JSON.stringify({ id, konu: 'Eski', not: '', istenen: { diller: ['tr'], formatlar: ['dikey'] }, videolar: ['tr-dikey'], sahneler: { dikey: st }, created_at: '2026-12-25T00:00:00.000Z', story: { gorunum: 'tanik', sure: 30, baslik: { tr: 'Eski', en: 'Old' }, aciklama: { tr: '', en: '' }, sahneler: s } }));
    const url = `/api/witness/${id}`, v = (await call('GET', url)).data; assert.deepStrictEqual([v.taslak, v.karar, v.tur, v.sure], [false, [], null, 30]); await call('POST', `${url}/render`, { yenile: [{ sahne: 0 }] }); const j = await wait(); assert.deepStrictEqual([j.status, j.hazir, log.drawn, log.moved], ['done', null, ['tr-dikey'], [[undefined, 0.75]]], j.error);
    const { propsOf } = require('../src/witnessVideo'), x = propsOf({ ...log.draw[0], dil: 'tr', format: 'dikey', base: '' }); assert.deepStrictEqual([x.sahneler[0].yaklas, x.sahneler[1].yaklas, x.not], [0, 0.05, '']);
  } finally { p.close(); }
});
test('hikâye taslakta görünür: zincir, sahnenin halkası ve kapanmayan boşluk', async () => {
  const p = await panel('elif'), { call, wait } = p;
  try {
    for (const sure of [30, 42]) assert.match((await call('POST', '/api/witness', { konu: 'Fetih', sure })).data.error, /60 saniye/);
    await call('POST', '/api/witness', { konu: 'Fetih', dil: 'tr', anlatim: true }); assert.strictEqual((await wait()).hazir, 'draftReady'); const v = (await call('GET', `/api/witness/${(await call('GET', '/api/witness')).data.videos[0].id}`)).data;
    assert.deepStrictEqual([v.sahneler.length, v.sahneler[1].halka, v.zincir.halkalar[1].neden.tr, v.zincir.arastirildi, v.eksik, v.denetlendi], [9, 2, 'Neden 2', true, [], true]); assert.strictEqual(v.sahneler[8].metin.tr, 'Cümle 9.');
  } finally { p.close(); }
});
test('ses: seçilmeyen ses anlatıcıya uyar ve ücretsizdir; elle seçilen ses taslak yeniden yazılınca da kalır', async () => {
  let who = 'kadin'; const p = await panel('fatma', { anlatici: () => who }), { call, wait } = p, { VOICES } = require('../src/inkVoices'), last = async () => (await call('GET', `/api/witness/${(await call('GET', '/api/witness')).data.videos[0].id}`)).data;
  try {
    await call('POST', '/api/witness', { konu: 'Fetih', tur: 'halk', dil: 'tr' }); await wait(); let v = await last(); assert.deepStrictEqual(v.sesler, { tr: 'emel', en: 'ava' }); for (const d of ['tr', 'en']) assert.strictEqual(VOICES[d].find((x) => x.id === v.sesler[d]).kaynak, 'edge');
    who = 'erkek'; await call('POST', `/api/witness/${v.id}/taslak`, { istek: 'erkek anlatsın', sesler: v.sesler }); await wait(); v = await last(); assert.deepStrictEqual(v.sesler, { tr: 'ahmet', en: 'andrew' });
    who = 'kadin'; await call('POST', `/api/witness/${v.id}/taslak`, { istek: 'kadın anlatsın', sesler: { tr: 'doga' } }); await wait(); v = await last(); assert.deepStrictEqual(v.sesler, { tr: 'doga', en: 'ava' }, 'ElevenLabs seçimi korunur');
  } finally { p.close(); }
});
test('eski taslak: zinciri olmayan 30 saniyelik taslak kendi süresiyle yeniden yazılır', async () => {
  const p = await panel('gul'), { call, wait } = p, id = 'tt-00000000000000aa', dir = path.join(tmp, 'data', 'witness', 'gul');
  try {
    const story = { ...require('../src/witnessPlan').cleanPlan(plan(5), { sure: 30 }), anlatim: false, muzik: false, sesler: { tr: 'ahmet', en: 'andrew' } }; fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(path.join(dir, `${id}.json`), JSON.stringify({ id, konu: 'Eski taslak', not: '', cevaplar: [], taslak: true, istenen: { diller: ['tr'], formatlar: ['dikey'] }, videolar: [], sahneler: {}, created_at: '2026-12-26T00:00:00.000Z', story }));
    let v = (await call('GET', `/api/witness/${id}`)).data; assert.deepStrictEqual([v.zincir, v.eksik, v.denetlendi], [null, [], null]); await call('POST', `/api/witness/${id}/taslak`, { istek: 'nedenini anlat' }); const j = await wait(); assert.strictEqual(j.status, 'done', j.error); v = (await call('GET', `/api/witness/${id}`)).data; assert.deepStrictEqual([v.sahneler.length, v.zincir.halkalar.length], [5, 4]);
  } finally { p.close(); }
});
