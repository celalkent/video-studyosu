// Stüdyo videolarının yayın paketi: bütün türlerde aynı uçlar, videonun dilinde, kaynak ve adres kodla eklenir.
const { LOC } = require('./helpers/fixtures');
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'studyo-yayin-'));
Object.assign(process.env, { USERS_FILE: path.join(tmp, 'users.json'), DATA_DIR: path.join(tmp, 'data'), OUT_DIR: path.join(tmp, 'out'), CHARACTERS_DIR: path.join(tmp, 'characters'), BATCHES_DIR: path.join(tmp, 'batches'), SESSION_SECRET: 'test-secret' });
const users = require('../src/users'), { createApp } = require('../server'), { createPackage, validatePackage, platformTexts, packageText } = require('../src/publish');
users.addUser('ayse', 'dogru-sifre-123'); users.addUser('baska', 'dogru-sifre-123');
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const FULL = { titles: ['Kahven Neden Acı Geliyor?', 'Acı Kahvenin Tek Suçlusu', 'Taze Kahve Kapına Nasıl Gelir?'], description: 'Bayat çekirdek kahveyi acılaştırır. Örnek Kahve çekirdeği siparişten sonra kavurup kapına getirir.', hook: 'Sabah kahven neden acı?', hashtags: ['#kahve', '#tazekahve', '#kahveabonelik'], tags: ['taze kahve', 'kahve aboneliği', 'evde kahve'], cover: 'Kahven neden acı?', comment: 'Sen kahveni nasıl içersin: sade mi, sütlü mü?' };

test('tam paket: üç başlık, kapak yazısı ve ilk yorum zorunlu; eski yanıt biçimi normal videoda geçerli kalır', () => {
  const { pkg } = validatePackage(FULL, { full: true });
  assert.strictEqual(pkg.title, FULL.titles[0]); assert.deepStrictEqual(pkg.titles, FULL.titles); assert.deepStrictEqual([pkg.cover, pkg.comment], [FULL.cover, FULL.comment]);
  assert.throws(() => validatePackage({ ...FULL, titles: FULL.titles.slice(0, 2) }, { full: true }), /titles/);
  assert.throws(() => validatePackage({ ...FULL, titles: [FULL.titles[0], FULL.titles[0], FULL.titles[1]] }, { full: true }), /titles/, 'aynı başlık iki kez sayılmaz');
  assert.throws(() => validatePackage({ ...FULL, cover: '' }, { full: true }), /cover/); assert.throws(() => validatePackage({ ...FULL, comment: '' }, { full: true }), /comment/);
  const old = validatePackage({ ...FULL, titles: undefined, title: 'Eski biçimli başlık', cover: undefined, comment: undefined }).pkg; assert.deepStrictEqual([old.title, old.titles, old.cover, old.comment], ['Eski biçimli başlık', ['Eski biçimli başlık'], '', '']);
});

test('platform metinleri: adres ve kaynak satırı her platforma girer, sınır aşılırsa etiketlerden önce korunur', () => {
  const { pkg } = validatePackage(FULL, { full: true }), p = platformTexts(pkg, { vertical: true, ek: 'https://ornek.com' });
  for (const s of [p.youtube.description, p.tiktok.caption, p.instagram.caption]) assert.ok(s.includes('\n\nhttps://ornek.com\n\n#kahve'), s);
  assert.deepStrictEqual(p.youtube.titles, FULL.titles.map((x) => `${x} #Shorts`)); assert.deepStrictEqual(platformTexts(pkg, { vertical: false }).youtube.titles, FULL.titles);
  const long = platformTexts(pkg, { ek: 'k'.repeat(2100) }); assert.ok(long.instagram.caption.length <= 2200 && long.instagram.caption.includes('k'.repeat(2100)), 'kaynak satırı kesilmez');
  const txt = packageText({ ...pkg, platforms: p }); for (const s of [FULL.titles[2], FULL.cover, FULL.comment]) assert.ok(txt.includes(s), s);
  const { titles, cover, comment, ...eski } = pkg; assert.doesNotMatch(packageText({ ...eski, platforms: { ...p, youtube: { ...p.youtube, titles: undefined } } }), /undefined|Kapak yazısı/, 'eskiden kaydedilmiş paket de indirilebilir');
});

test('istem: marka videosunda marka adı serbest, normal videoda değil', async () => {
  let sys; const chat = async (m) => { sys = m[0].content; return JSON.stringify(FULL); };
  await createPackage({ topic: 'Kahve', title: 'Kahve', narration: 'x', marka: { ad: 'Örnek Kahve' }, full: true }, { chat }); assert.match(sys, /Örnek Kahve/); assert.doesNotMatch(sys, /Gerçek kişi, marka/);
  await createPackage({ topic: 'Kahve', title: 'Kahve', narration: 'x' }, { chat }); assert.match(sys, /Gerçek kişi, marka/);
});

const day = '2026-12-26T10:00:00.000Z', id = (p) => `${p}-0123456789abcdef`;
const RECORDS = {
  brand: { id: id('mr'), grup: '0123456789abcdef', url: 'https://ornek.com/abonelik/?ref=1#x', host: 'ornek.com', marka: 'Örnek Kahve', renk: '#c8412c', formatlar: ['yatay'], created_at: day, story: { dil: 'tr', sure: 30, baslik: 'Taze kahve', aciklama: 'a', cekimler: [{ tip: 'kanca', metin: 'Kahven neden acı?' }] } },
  pixel: { id: id('px'), konu: 'Surlar', created_at: day, story: { dil: 'en', sure: 30, dunya: 'tarih', baslik: 'Walls', aciklama: 'a', sahneler: [{ baslik: 'KAHVEN NEDEN ACI', etiket: ['b', 'c'] }] } },
  ink: { id: id('mk'), konu: 'Kahve', created_at: day, story: { dil: 'tr', sure: 45, baslik: 'Kahve', aciklama: 'a', cekimler: [{ tip: 'x', metin: 'Kahven neden acı?' }] } },
  real: { id: id('gr'), grup: '0123456789abcdef', konu: 'Kahve', not: '', formatlar: ['dikey'], created_at: day, story: { dil: 'tr', sure: 30, baslik: 'Kahve', aciklama: 'a', cekimler: [{ metin: 'Kahven neden acı?', tarif: 't', arama: ['coffee'] }] } },
  witness: { id: id('tt'), konu: 'Göbeklitepe', not: '', istenen: { diller: ['tr', 'en'], formatlar: ['dikey'] }, videolar: ['tr-dikey', 'en-dikey'], sahneler: {}, created_at: day, story: { sure: 30, baslik: { tr: 'İlk tapınak', en: 'First temple' }, aciklama: { tr: 'a', en: 'b' }, sahneler: [{ yer: { tr: 'Kahven neden acı', en: 'Kahven neden acı' }, alt: { tr: 'MÖ 9500', en: '9500 BC' } }] } },
};

test('beş stüdyoda da paket istenir, saklanır, indirilir, videoyla silinir; başka kullanıcı 404 alır', async () => {
  let asked = [], reply = () => JSON.stringify(FULL); const chat = async (m) => { asked.push(m); return reply(); };
  for (const [k, v] of Object.entries(RECORDS)) { const dir = path.join(tmp, 'data', k, 'ayse'); fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(path.join(dir, `${v.id}.json`), JSON.stringify(v)); }
  const klip = path.join(tmp, 'data', 'real', 'ayse', 'klip-0123456789abcdef'); fs.mkdirSync(klip, { recursive: true }); fs.writeFileSync(path.join(klip, 'secim.json'), JSON.stringify({ sahneler: [{ dikey: { secili: 1, adaylar: [{ id: 1, ad: 'a', sure: 5, kisi: 'Jane Doe', kaynak: 'Pexels' }] } }] }));
  const app = createApp({ publishChat: chat }), server = app.listen(0); await new Promise((r) => server.once('listening', r)); const base = `http://127.0.0.1:${server.address().port}`;
  const call = async (method, url, body, cookie) => { const r = await fetch(base + url, { method, headers: { ...LOC, ...(cookie ? { cookie } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined }), text = await r.text(); let data = text; try { data = JSON.parse(text); } catch { /* metin */ } return { status: r.status, data, headers: r.headers }; };
  const login = async (username) => (await call('POST', '/api/login', { username, password: 'dogru-sifre-123' })).headers.get('set-cookie').split(';')[0];
  try {
    const a = await login('ayse'), b = await login('baska');
    for (const [k, v] of Object.entries(RECORDS)) {
      const url = `/api/${k}/${v.id}/publish`; asked = [];
      assert.deepStrictEqual((await call('GET', url, null, a)).data, { publish: null }, k); assert.strictEqual((await call('GET', `${url}?format=txt`, null, a)).status, 404, k);
      assert.strictEqual((await call('POST', url, {}, b)).status, 404, k); assert.strictEqual((await call('GET', url, null, b)).status, 404, k); assert.strictEqual(asked.length, 0, 'yetkisiz istek yapay zekâya gitmez');
      const r = await call('POST', url, {}, a); assert.strictEqual(r.status, 200, `${k} ${JSON.stringify(r.data)}`); assert.deepStrictEqual(r.data.publish.titles, FULL.titles, k);
      assert.match(asked[0][1].content, /Kahven neden acı|KAHVEN NEDEN ACI/, `${k}: videonun metni iletilir`); assert.match(asked[0][1].content, k === 'pixel' ? /Dil: İngilizce/ : /Dil: Türkçe/, k);
      assert.deepStrictEqual((await call('GET', url, null, a)).data.publish, r.data.publish, `${k}: saklanır`);
      const txt = await call('GET', `${url}?format=txt`, null, a); assert.strictEqual(txt.status, 200); assert.match(txt.data, /=== YouTube ===/); assert.match(txt.headers.get('content-disposition'), /attachment/);
      const Y = r.data.publish.platforms.youtube;
      if (k === 'brand') { assert.match(Y.description, /https:\/\/ornek\.com\/abonelik\n/); assert.doesNotMatch(Y.title, /Shorts/, 'yatay videoda #Shorts yok'); assert.match((await call('GET', `${url}?f=dikey`, null, a)).data.publish.platforms.youtube.title, /#Shorts/); } else assert.match(Y.title, /#Shorts/);
      if (k === 'real') assert.match(Y.description, /Pexels \(Jane Doe\)/);
      if (k === 'witness') { assert.match(Y.description, /yapay zekâ/); assert.strictEqual((await call('GET', `${url}?dil=en`, null, a)).data.publish, null, 'her dilin paketi ayrı'); const en = await call('POST', url, { dil: 'en' }, a); assert.match(asked.at(-1)[1].content, /Dil: İngilizce/); assert.match(en.data.publish.platforms.youtube.description, /AI-generated/); assert.strictEqual((await call('POST', url, { dil: 'de' }, a)).status, 400); }
      reply = () => 'bozuk'; const bad = await call('POST', url, {}, a); assert.strictEqual(bad.status, 500); assert.match(bad.data.error, /Yayın paketi hazırlanamadı/); assert.ok((await call('GET', url, null, a)).data.publish, 'başarısız deneme eski paketi silmez');
      let go; reply = () => new Promise((x) => { go = () => x(JSON.stringify(FULL)); }); const slow = call('POST', url, {}, a); while (!go) await new Promise((x) => setTimeout(x, 5)); assert.strictEqual((await call('POST', url, {}, a)).status, 409, 'aynı paket iki kez birden istenmez'); go(); assert.strictEqual((await slow).status, 200); reply = () => JSON.stringify(FULL);
      const dir = path.join(tmp, 'data', k, 'ayse'), mine = () => fs.readdirSync(dir).filter((f) => f.startsWith(v.id)); assert.ok(mine().some((f) => /yayin/.test(f))); assert.strictEqual((await call('GET', `/api/${k}`, null, a)).data.videos.length, 1, 'paket dosyası video sanılmaz');
      assert.strictEqual((await call('DELETE', `/api/${k}/${v.id}`, null, a)).status, 200); assert.deepStrictEqual(mine(), [], `${k}: paket videoyla silinir`);
    }
  } finally { app.locals.batches.stop(); server.close(); }
});
