// Piksel Stüdyo: her sahne tipi çizilir, plan temizlenir, süre tam tutar, uçlar çalışır. Claude sahtedir (ağ yok).
const { LOC } = require('./helpers/fixtures');
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'piksel-test-'));
process.env.USERS_FILE = path.join(tmp, 'users.json');
process.env.OUT_DIR = path.join(tmp, 'out');
process.env.DATA_DIR = path.join(tmp, 'data');
process.env.SESSION_SECRET = 'test-secret';

const users = require('../src/users');
const { createApp } = require('../server');
const S = require('../remotion/pixel/story');
const F = require('../remotion/pixel/font');
const { makeBuf } = require('../remotion/pixel/raster');
const { mixAudio, CUES } = require('../remotion/pixel/sound');
const { planMessages, planStory } = require('../src/pixelVideo');

const pickFirst = (spec, i) => (spec === 'bool' ? !!i : spec === 'text' ? 'A²+B²' : Array.isArray(spec) ? (typeof spec[0] === 'number' ? spec[i ? 1 : 0] : spec[i % spec.length]) : spec.list.slice(0, 2));
const plan = (dunya, extra = {}) => ({ uygunluk: 'tam', baslik: 'Deneme videosu', aciklama: 'Kısa.', donus: 3, sahneler: Object.keys(S.WORLDS[dunya]).slice(0, 7).map((sahne) => ({ sahne, sure: 3, baslik: 'şimdi ıslık çal', renk: 'sari', etiket: ['ilk satır', 'ikinci satır 🙂'], hedef: 'yok' })), ...extra });

test('piksel: her sahne tipi her seçeneğiyle dolu ve tekrarlanabilir kare çizer, hedefleri verir', () => {
  for (const [dunya, scenes] of Object.entries(S.WORLDS)) for (const [name, s] of Object.entries(scenes)) {
    assert.ok(s.d && s.hedef.length, `${dunya}/${name}: açıklama ya da hedef yok`);
    const longest = Math.max(1, ...Object.values(s.p).map((v) => (Array.isArray(v) && typeof v[0] === 'string' ? v.length : 2)));
    for (let i = 0; i < longest; i++) {
      const p = Object.fromEntries(Object.entries(s.p).map(([k, v]) => [k, pickFirst(v, i)])), a = makeBuf(), at = s.draw(a, 40, 75, p), id = `${dunya}/${name} ${JSON.stringify(p)}`;
      assert.ok(a.d.every((c) => c >= 0 && c <= 0xffffff), `${id}: boş ya da bozuk piksel`);
      for (const h of s.hedef) assert.ok(at[h] && at[h].length === 2 && at[h].every(Number.isFinite), `${id}: "${h}" hedefi yok`);
      for (const [t, cue] of s.cue(2.5, p)) assert.ok(t >= 0 && CUES.includes(cue), `${id}: bilinmeyen ses "${cue}"`);
      if (i === 0) { const b = makeBuf(); s.draw(b, 40, 75, p); assert.deepStrictEqual(a.d, b.d, `${id}: tekrarlanabilir değil`); }
    }
  }
});

test('piksel: yazı tipi Türkçe büyük harfleri ve matematik işaretlerini içerir', () => {
  for (const ch of 'ABCÇDEFGĞHIİJKLMNOÖPRSŞTUÜVYZ0123456789!?+=×²√π°') assert.ok(F.hasGlyph(ch), ch);
});

test('piksel: plan temizlenir, video süreyi tam doldurur, son kare ilk kareye bağlanır', () => {
  for (const sure of S.SECONDS) {
    const st = S.cleanStory(plan('tarih'), { dunya: 'tarih', sure, dil: 'tr' });
    assert.strictEqual(S.timeline(st).frames, sure * S.FPS);
  }
  const st = S.cleanStory(plan('uzay'), { dunya: 'uzay', sure: 30, dil: 'tr' });
  assert.strictEqual(st.sahneler[0].baslik, 'ŞİMDİ ISLIK\nÇAL');
  assert.deepStrictEqual(st.sahneler[0].etiket, ['İLK SATIR', 'İKİNCİ SATIR'], 'çizilemeyen işaret atılır');
  assert.strictEqual(st.sahneler[0].hedef, S.WORLDS.uzay[st.sahneler[0].tip].hedef[0]);
  for (const f of [0, 60, 899]) assert.ok(S.renderFrame(st, f).d.every((c) => c >= 0));
  assert.throws(() => S.cleanStory(plan('uzay', { sahneler: [{ sahne: 'ejderha' }] }), { dunya: 'uzay' }), /ejderha/);
  const mars = plan('uzay'); Object.assign(mars.sahneler[0], { sahne: 'gezegen', tip: 'mars', etiket: ['çevre / çap = π', ''] });
  const m = S.cleanStory(mars, { dunya: 'uzay' }).sahneler[0];
  assert.strictEqual(m.p.tip, 'mars', 'gök cismi, sahne adıyla karışmaz'); assert.strictEqual(m.etiket[0], 'ÇEVRE / ÇAP = π');
  mars.sahneler[0].tip = 'tatooine';
  assert.throws(() => S.cleanStory(mars, { dunya: 'uzay' }), /tatooine.*Seçenekler/);
  assert.throws(() => S.cleanStory(plan('uzay', { sahneler: [] }), { dunya: 'uzay' }), /en az 5/);
});

test('piksel: çeviri sahneleri ve süreleri korur, İngilizce harfle yazar, sığmayan metni geri bildirir', () => {
  const st = S.cleanStory({ ...plan('geometri'), sahneler: [...plan('geometri').sahneler, { sahne: 'formul', metin: 'çevre/çap', baslik: 'oran' }] }, { dunya: 'geometri', sure: 30 });
  const t = { baslik: 'Circle', aciklama: '', sahneler: st.sahneler.map((s) => ({ baslik: 'circle is it', etiket: s.etiket.map((x) => x && 'its line'), metin: 'circle/line' })) };
  const en = S.translateStory(st, t, 'en');
  assert.deepStrictEqual(en.sahneler.map((s) => [s.tip, s.kare]), st.sahneler.map((s) => [s.tip, s.kare]));
  assert.strictEqual(en.sahneler[0].baslik, 'CIRCLE IS IT'); assert.strictEqual(en.sahneler.at(-1).p.metin, 'CIRCLE/LINE');
  t.sahneler[2].etiket = ['this label is far too long for the screen', 'x'];
  assert.throws(() => S.translateStory(st, t, 'en'), /3\. sahne etiket 1/);
});

test('piksel: ses videonun uzunluğunda ve susmuyor; müzik kapatılabilir', () => {
  const o = S.soundOf(S.cleanStory(plan('geometri'), { dunya: 'geometri', sure: 30 }));
  const rms = (a) => Math.sqrt(a.reduce((s, v) => s + v * v, 0) / a.length);
  const m = mixAudio(o), q = mixAudio({ ...o, music: false });
  assert.strictEqual(m.L.length, 30 * 44100);
  assert.ok(m.L.every(Number.isFinite) && rms(m.L) > 0.05);
  assert.ok(rms(q.L) < rms(m.L));
});

test('piksel: istem yalnız seçilen dünyanın sahnelerini taşır; uygun olmayan konu anlaşılır biçimde reddedilir', async () => {
  const [{ content }] = planMessages({ konu: 'x', dunya: 'tarih', sure: 30, dil: 'en' });
  assert.match(content, /duvar_kesit/); assert.match(content, /İngilizce/); assert.doesNotMatch(content, /mikroskop:|undefined/);
  await assert.rejects(planStory({ konu: 'Göz nasıl görür?', dunya: 'anatomi', sure: 30, dil: 'tr' }, { chat: async () => JSON.stringify({ uygunluk: 'yok', not: 'Göz çizimi yok.' }) }), (e) => /Göz çizimi yok/.test(e.userMessage));
});

test('piksel uçları: üret → izle → yazıyı düzelt → sil; başka kullanıcı göremez', async () => {
  users.addUser('ayse', 'sifre123'); users.addUser('baska', 'sifre123');
  let drawn = null, release = null;
  const app = createApp({ pixelChat: async ([sys]) => JSON.stringify(/çevirirsin/.test(sys.content) ? { baslik: 'Walls', aciklama: 'Short.', sahneler: plan('tarih').sahneler.map(() => ({ baslik: 'big wall', etiket: ['first line', 'second line'] })) } : plan('tarih')), pixelRender: async (story, out, poster) => { drawn = story; if (release) await release; fs.writeFileSync(out, 'mp4'); fs.writeFileSync(poster, 'png'); } });
  const server = app.listen(0); await new Promise((r) => server.once('listening', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const call = async (method, url, body, cookie) => { const r = await fetch(base + url, { method, headers: { ...LOC, ...(cookie ? { cookie } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined }); const text = await r.text(); let data = text; try { data = JSON.parse(text); } catch { /* dosya */ } return { status: r.status, data, headers: r.headers }; };
  const login = async (username) => (await call('POST', '/api/login', { username, password: 'sifre123' })).headers.get('set-cookie').split(';')[0];
  const wait = async (c) => { for (let i = 0; i < 200; i++) { const { job } = (await call('GET', '/api/pixel/job', null, c)).data; if (!['plan', 'translate', 'render'].includes(job.status)) return job; await new Promise((r) => setTimeout(r, 20)); } throw new Error('iş bitmedi'); };
  try {
    assert.strictEqual((await call('GET', '/api/pixel')).status, 401);
    const a = await login('ayse'), b = await login('baska');
    assert.strictEqual((await call('POST', '/api/pixel', { dunya: 'masal', konu: 'deneme' }, a)).status, 400);
    assert.strictEqual((await call('POST', '/api/pixel', { dunya: 'tarih', konu: 'deneme', sure: 31 }, a)).status, 400);
    assert.strictEqual((await call('POST', '/api/pixel', { dunya: 'tarih', konu: 'Surlar', sure: 30, muzik: false }, a)).status, 202);
    const job = await wait(a);
    assert.strictEqual(job.status, 'done', job.error);
    assert.strictEqual(drawn.muzik, false);
    const url = `/api/pixel/${job.videoId}`, v = (await call('GET', url, null, a)).data;
    assert.strictEqual((await call('GET', `${url}/video`, null, a)).data, 'mp4');
    for (const u of [url, `${url}/video`, `${url}/poster`]) assert.strictEqual((await call('GET', u, null, b)).status, 404);
    assert.strictEqual((await call('DELETE', url, null, b)).status, 404);

    assert.strictEqual((await call('POST', `${url}/render`, { sahneler: [] }, a)).status, 400);
    const sahneler = v.sahneler.map((s) => ({ baslik: s.baslik, etiket: s.etiket })); sahneler[1] = { baslik: 'yeni başlık', etiket: ['bir', ''] };
    assert.strictEqual((await call('POST', `${url}/render`, { sahneler, muzik: true }, a)).status, 202);
    assert.strictEqual((await wait(a)).status, 'done');
    assert.strictEqual(drawn.sahneler[1].baslik, 'YENİ BAŞLIK'); assert.strictEqual(drawn.sahneler[1].renk, 'sari'); assert.strictEqual(drawn.muzik, true);

    // İngilizce sürüm: aynı sahneler, ayrı video; ikinci kez istenemez
    assert.strictEqual((await call('POST', `${url}/translate`, {}, b)).status, 404);
    assert.strictEqual((await call('POST', `${url}/translate`, {}, a)).status, 202);
    const en = await wait(a);
    assert.strictEqual(en.status, 'done', en.error);
    assert.strictEqual(drawn.dil, 'en'); assert.strictEqual(drawn.sahneler[0].baslik, 'BIG WALL'); assert.strictEqual(drawn.sahneler.length, v.sahneler.length);
    assert.deepStrictEqual((await call('GET', url, null, a)).data.diger, [{ id: en.videoId, dil: 'en' }]);
    assert.strictEqual((await call('POST', `${url}/translate`, {}, a)).status, 409);
    await call('DELETE', `/api/pixel/${en.videoId}`, null, a);
    assert.strictEqual((await call('POST', '/api/pixel', { dunya: 'tarih', konu: 'İki dil', sure: 30, dil: 'ikisi' }, a)).status, 202);
    const two = await wait(a);
    assert.deepStrictEqual([two.status, two.adim, two.adimlar], ['done', 2, 2]);
    const pair = (await call('GET', '/api/pixel', null, a)).data.videos.filter((x) => x.konu === 'İki dil');
    assert.deepStrictEqual(pair.map((x) => x.dil).sort(), ['en', 'tr']);
    for (const x of pair) await call('DELETE', `/api/pixel/${x.id}`, null, a);

    let go; release = new Promise((r) => { go = r; });
    await call('POST', '/api/pixel', { dunya: 'tarih', konu: 'Durdurulacak', sure: 30 }, a);
    assert.strictEqual((await call('POST', '/api/pixel', { dunya: 'tarih', konu: 'İkinci', sure: 30 }, b)).status, 409);
    assert.strictEqual((await call('POST', '/api/pixel/job/cancel', {}, a)).status, 200);
    go(); await new Promise((r) => setTimeout(r, 60));
    assert.strictEqual((await call('GET', '/api/pixel', null, a)).data.videos.length, 1, 'durdurulan iş kaydedilmez');
    assert.strictEqual((await call('DELETE', url, null, a)).status, 200);
    assert.deepStrictEqual(fs.readdirSync(path.join(tmp, 'data', 'pixel', 'ayse')), []);
  } finally { server.close(); }
});
