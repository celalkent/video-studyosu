// Mürekkep Stüdyo: her yaratık her çekim tipinde geçerli sahne verir, plan denetlenir, sesler ve uçlar çalışır. Claude ve çizim sahtedir (ağ yok).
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
const { VOICES, castOf, palVoiceOf } = require('../src/inkVoices');
const { mix } = require('../remotion/ink/sound');
const G = globalThis.InkGuide, { CREATURES, PROPS } = globalThis.InkModels;

const shot = (tip, over = {}) => ({ tip, metin: tip === 'ciglik' ? 'KAÇIN!' : 'Sakın ona arkanı dönme', konusan: 'anlatici', nesne: 'can', etki: 'ses', tepki: 'kacar', hareket: 'don', kiyas: 'insan', kiyas_yazi: 'insan', olcu: '6 M', adet: 3, uyanir: 'evet', ...over });
const story = (over = {}) => ({ uygunluk: 'tam', baslik: 'Deneme', aciklama: 'Kısa. #deneme', mekan: 'kar', zaman: 'gunduz', yaratik: 'yeti', yardimci: 'penguen', kahraman: { kiyafet: 'dagci', cins: 'kadin' }, cekimler: ['acilis', 'kesit', 'goz', 'burun', 'ciglik', 'nesne', 'benzetme', 'kullan', 'firlat', 'uyku', 'bekle', 'surpriz'].map((t) => shot(t)), ...over });

test('mürekkep stüdyo: her yaratık, her çekim tipi, her anda geçerli ve sınırlar içinde çizim verisi verir', () => {
  const nums = (v, where) => { if (typeof v === 'number') assert.ok(Number.isFinite(v), where); else if (Array.isArray(v)) v.forEach((x) => nums(x, where)); };
  for (const [yaratik, c] of Object.entries(CREATURES)) {
    const mekan = c.yer === 'deniz' ? ['deniz'] : Object.keys(G.PLACES).filter((m) => m !== 'deniz');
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

test('mürekkep stüdyo: plan temizlenir; uydurma seçenek, yanlış mekân ve bozuk kurgu anlaşılır hatayla geri döner', () => {
  const s = G.cleanStory(story(), { dil: 'tr', sure: 45 });
  assert.strictEqual(s.cekimler[0].metin, 'Sakın ona arkanı dönme.'); assert.strictEqual(s.cekimler[2].kiyas_yazi, 'İNSAN'); assert.strictEqual(s.cekimler[2].olcu, '6 m'); assert.strictEqual(s.cekimler[4].konusan, 'yardimci');
  const bad = (over, re) => assert.throws(() => G.cleanStory(story(over), { dil: 'tr', sure: 45 }), re);
  bad({ yaratik: 'dinazor' }, /yaratik.*trex/); bad({ mekan: 'deniz' }, /karada/); bad({ yaratik: 'kraken' }, /deniz/); bad({ cekimler: story().cekimler.slice(1) }, /acilis/); bad({ cekimler: story().cekimler.slice(0, 4) }, /çekim sayısı/);
  bad({ cekimler: story().cekimler.map((c) => (c.tip === 'nesne' ? { ...c, nesne: 'bazuka' } : c)) }, /nesne/);
  const en = G.translateStory(s, { baslik: 'Test', aciklama: 'x', cekimler: s.cekimler.map(() => ({ metin: 'Never turn your back', kiyas_yazi: 'giraffe' })) }, 'en');
  assert.deepStrictEqual(en.cekimler.map((c) => c.tip), s.cekimler.map((c) => c.tip)); assert.strictEqual(en.cekimler[2].kiyas_yazi, 'GIRAFFE'); assert.strictEqual(en.dil, 'en');
  assert.throws(() => G.translateStory(s, { cekimler: [] }, 'en'), /öğe/);
});

test('mürekkep stüdyo: her dilde 2 kadın + 2 erkek ses, örnek kaydı var; yardımcı anlatıcıdan farklı sesle konuşur', () => {
  for (const dil of ['tr', 'en']) {
    assert.deepStrictEqual(VOICES[dil].map((v) => v.cins).sort(), ['erkek', 'erkek', 'kadin', 'kadin']);
    for (const v of VOICES[dil]) { assert.ok(fs.statSync(path.join(__dirname, '..', 'web/public/ink/ses', `${dil}-${v.id}.mp3`)).size > 20000); assert.notStrictEqual(palVoiceOf(dil, v.id).cins, v.cins); }
  }
  const s = { ...G.cleanStory(story(), { dil: 'tr', sure: 45 }), ses: 'derya' };
  assert.strictEqual(castOf(s, 0).voice, VOICES.tr.find((v) => v.id === 'derya').voice); assert.strictEqual(castOf(s, 4).text, 'Kaçın!'); assert.ok(castOf(s, 4).pitch > 1);
});

test('mürekkep stüdyo: her mekânda ses videoyu doldurur, kırpılmaz', () => {
  for (const mekan of Object.keys(G.PLACES)) {
    const s = { ...story({ mekan, yaratik: mekan === 'deniz' ? 'kopekbaligi' : 'trex' }) }, k = G.make({ ...G.cleanStory(s, { sure: 45 }) }), shots = s.cekimler.map((_, i) => ({ from: i * 1.5, to: i * 1.5 + 1.5, start: i * 1.5, samples: new Float32Array(100) })), [l, r] = mix({ shots, seconds: 18, cues: k.CUES, sound: k.sound });
    let top = 0, sum = 0; for (const c of [l, r]) for (const v of c) { top = Math.max(top, Math.abs(v)); sum += v * v; } assert.ok(top <= 1 && Number.isFinite(sum) && Math.sqrt(sum / l.length) > 0.01, `${mekan} ${top}`);
  }
});

test('mürekkep stüdyo: istem bütün yaratık, nesne ve çekimleri taşır; uygun olmayan konu anlaşılır biçimde reddedilir', async () => {
  const [sys] = planMessages({ konu: 'x', sure: 45, dil: 'tr' });
  for (const k of [...Object.keys(CREATURES), ...Object.keys(PROPS), ...Object.keys(G.SHOTS), ...Object.keys(G.KITS), ...Object.keys(G.PALS)]) assert.ok(sys.content.includes(k), k);
  assert.ok(!/undefined|\[object/.test(sys.content));
  await assert.rejects(planStory({ konu: 'Vergi', sure: 45, dil: 'tr' }, { chat: async () => JSON.stringify({ uygunluk: 'yok', not: 'Yaratık yok.' }) }), (e) => /Yaratık yok/.test(e.userMessage));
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
    assert.strictEqual((await call('POST', '/api/ink', { konu: 'Yeti', sesler: { tr: 'yok' } }, a)).status, 400);
    assert.strictEqual((await call('POST', '/api/ink', { konu: 'Yeti', sure: 45, dil: 'ikisi', sesler: { tr: 'cem', en: 'caty' }, muzik: false }, a)).status, 202);
    const job = await wait(a);
    assert.deepStrictEqual([job.status, job.adim, job.adimlar], ['done', 2, 2], job.error);
    assert.deepStrictEqual(drawn.map((s) => [s.dil, s.ses, s.muzik]), [['tr', 'cem', false], ['en', 'caty', false]]);
    const url = `/api/ink/${job.videoId}`, v = (await call('GET', url, null, a)).data;
    assert.strictEqual(v.ses, 'cem'); assert.strictEqual(v.voices.length, 4); assert.strictEqual(v.diger[0].dil, 'en');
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
