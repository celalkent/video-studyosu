// Yayın paketi: doğrulama kuralları, platform metinleri, uçlar (üret, sürümde sakla, metin indir).
const { LOC } = require('./helpers/fixtures');
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'yayin-'));
process.env.USERS_FILE = path.join(tmp, 'users.json');
process.env.OUT_DIR = path.join(tmp, 'out');
process.env.CHARACTERS_DIR = path.join(tmp, 'characters');
process.env.BATCHES_DIR = path.join(tmp, 'batches');
process.env.SESSION_SECRET = 'test-secret';

const users = require('../src/users');
const { createApp } = require('../server');
const { validatePackage, platformTexts, cleanHashtag, LIMITS } = require('../src/publish');
users.addUser('yayinci', 'dogru-sifre-123');
users.addUser('baskasi', 'dogru-sifre-123');

const GOOD = {
  title: 'Kalbimiz Günde Kaç Kez Atar?',
  description: 'Kalp her gün yaklaşık yüz bin kez atar ve kanı tüm vücuda pompalar. Bu videoda kalbin dört odacığını ve kanın yolculuğunu öğreniyoruz.',
  hook: 'Kalbin bir günde kaç kez attığını biliyor musun?',
  hashtags: ['#kalp', 'kan dolaşımı', '#Kalp', '#biyoloji!', '#eğitim', '#x'],
  tags: ['kalp', 'kan dolaşımı', 'Kalp', '#biyoloji', 'insan vücudu'],
};
let publishReplies = [];
const publishPrompts = [];
function fakeChat(msgs) {
  const sys = msgs[0].content;
  if (sys.startsWith('Sen eğitici video senaryolarının seslendirme metnini düzelten')) return Promise.resolve('{"fixes": []}');
  if (sys.includes('yazım ve anlam denetçisisin')) return Promise.resolve('{"scenes": []}');
  if (sys.includes('yayına hazırlayan bir editörsün')) {
    publishPrompts.push(msgs);
    return Promise.resolve(publishReplies.shift() || JSON.stringify(GOOD));
  }
  const topic = ((msgs[1] && msgs[1].content) || '').match(/Konu: (.*)/)[1];
  return Promise.resolve(JSON.stringify({
    title: topic,
    plan: { mood: 'sıcak', palette: ['#f4a261', '#e9c46a', '#fff1e0'], characters: ['ogretmen'], background: 'ic-mekan' },
    scenes: [0, 1, 2].map((i) => ({ seconds: 5, location: LOC(i), narration: `Kalp kanı vücuda pompalar, bu ${i + 1}. sahnedir.`, motion: 'zoom-in', character_pose: 'talk' })),
  }));
}
const app = createApp({ chat: fakeChat, renderVideo: async (s, file, h = {}) => { h.onStart?.(); fs.writeFileSync(file, 'mp4'); }, buildAudio: async (s) => ({ scenes: s.scenes, audio: null, warnings: [] }), qualityReport: () => ({ status: 'ok', checks: [] }) });
let server;
let base;
test.before(async () => {
  server = app.listen(0);
  await new Promise((r) => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
});
test.after(() => { app.locals.batches.stop(); server.close(); fs.rmSync(tmp, { recursive: true, force: true }); });
async function login(u) {
  const r = await fetch(`${base}/api/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: u, password: 'dogru-sifre-123' }) });
  return r.headers.get('set-cookie').split(';')[0];
}
async function req(method, url, body, cookie) {
  const r = await fetch(base + url, { method, headers: { 'Content-Type': 'application/json', Cookie: cookie }, body: body ? JSON.stringify(body) : undefined });
  const text = await r.text();
  let data = null;
  try { data = JSON.parse(text); } catch { data = text; }
  return { status: r.status, data, headers: r.headers };
}

test('validatePackage: temizler, tekrarları atar, sınırları uygular', () => {
  const { pkg } = validatePackage(GOOD);
  assert.deepStrictEqual(pkg.hashtags, ['#kalp', '#kandolaşımı', '#biyoloji', '#eğitim'], '# eklenir, boşluk/noktalama atılır, tekrar ve çok kısa olan çıkar');
  assert.deepStrictEqual(pkg.tags, ['kalp', 'kan dolaşımı', 'biyoloji', 'insan vücudu']);
  const long = validatePackage({ ...GOOD, title: 'Uzun '.repeat(40), tags: Array.from({ length: 30 }, (_, i) => `anahtar kelime numarası ${i} ve devamı`) }).pkg;
  assert.ok(long.title.length <= LIMITS.title);
  assert.ok(long.tags.length <= LIMITS.tags && long.tags.join(',').length <= LIMITS.tagsChars);
  assert.throws(() => validatePackage({ ...GOOD, title: 'KALBİMİZ GÜNDE KAÇ KEZ ATAR' }), /büyük harf/);
  assert.throws(() => validatePackage({ ...GOOD, hashtags: ['#a'] }), /hashtags/);
  assert.throws(() => validatePackage({ ...GOOD, description: 'Kısa.' }), /description/);
  assert.strictEqual(cleanHashtag('##Güneş Sistemi'), '#GüneşSistemi');
  const loose = validatePackage({ ...GOOD, title: 'Arılar Nasıl Bal Yapar? 🐝', hashtags: '#arı #bal, #doğa', tags: 'arı, bal, polen' }).pkg;
  assert.strictEqual(loose.title, 'Arılar Nasıl Bal Yapar?', 'emoji atılır');
  assert.deepStrictEqual(loose.hashtags, ['#arı', '#bal', '#doğa'], 'tek metin olarak gelen hashtagler');
  assert.deepStrictEqual(loose.tags, ['arı', 'bal', 'polen']);
});

test('platformTexts: dikeyde #Shorts, yatayda yok; metinler hashtag içerir', () => {
  const { pkg } = validatePackage(GOOD);
  const v = platformTexts(pkg, { vertical: true });
  assert.match(v.youtube.title, / #Shorts$/);
  assert.match(v.youtube.description, /#kalp/);
  assert.strictEqual(v.youtube.tags, 'kalp, kan dolaşımı, biyoloji, insan vücudu');
  assert.ok(v.tiktok.caption.startsWith(pkg.hook));
  assert.ok(v.instagram.caption.includes(pkg.description));
  assert.strictEqual(platformTexts(pkg, { vertical: false }).youtube.title, pkg.title);
});

test('Yayın paketi ucu: üretir, sürüme kaydeder, metin olarak indirilir; geçersiz yanıtta yeniden ister', async () => {
  const cookie = await login('yayinci');
  const r = await req('POST', '/api/videos', { topic: 'Kalbimiz nasıl çalışır', duration: 15, audience: 'Herkes', styleProfileId: 'builtin-sade', narration: false, format: 'dikey', autoApproveLocations: true }, cookie);
  assert.strictEqual(r.status, 202, JSON.stringify(r.data));
  let job;
  for (let i = 0; i < 200; i++) {
    job = (await req('GET', `/api/jobs/${r.data.jobId}`, null, cookie)).data;
    if (['done', 'error'].includes(job.status)) break;
    await new Promise((x) => setTimeout(x, 30));
  }
  assert.strictEqual(job.status, 'done', job.error);
  const id = r.data.projectId;
  assert.strictEqual(job.result.publish, null, 'paket isteğe bağlı: kendiliğinden üretilmez');
  assert.strictEqual((await req('GET', `/api/videos/${id}/v/1/publish`, null, cookie)).status, 404);

  publishReplies = ['bu json değil'];
  const p = await req('POST', `/api/videos/${id}/v/1/publish`, null, cookie);
  assert.strictEqual(p.status, 200, JSON.stringify(p.data));
  assert.strictEqual(publishPrompts.length, 2, 'geçersiz yanıttan sonra bir kez daha istenir');
  const user = publishPrompts[0][1].content;
  assert.match(user, /Konu: Kalbimiz nasıl çalışır/);
  assert.match(user, /Kalp kanı vücuda pompalar, bu 1\. sahnedir\./, 'anlatım metni iletilir');
  assert.match(p.data.publish.platforms.youtube.title, /#Shorts$/);
  assert.strictEqual(p.data.publish.language, 'tr');

  const v = (await req('GET', `/api/videos/${id}`, null, cookie)).data.versions[0];
  assert.strictEqual(v.publish.title, GOOD.title, 'sürüme kaydedilir');
  const txt = await req('GET', `/api/videos/${id}/v/1/publish?format=txt`, null, cookie);
  assert.strictEqual(txt.status, 200);
  assert.match(txt.headers.get('content-disposition'), /yayin_paketi_v1\.txt/);
  assert.match(txt.data, /=== YouTube ===[\s\S]*=== TikTok ===[\s\S]*=== Instagram Reels ===/);

  publishReplies = ['x', 'y'];
  const bad = await req('POST', `/api/videos/${id}/v/1/publish`, null, cookie);
  assert.strictEqual(bad.status, 500);
  assert.match(bad.data.error, /Yayın paketi hazırlanamadı/);
  assert.strictEqual((await req('GET', `/api/videos/${id}`, null, cookie)).data.versions[0].publish.title, GOOD.title, 'başarısız deneme eski paketi silmez');

  const other = await login('baskasi');
  assert.strictEqual((await req('POST', `/api/videos/${id}/v/1/publish`, null, other)).status, 404);
  assert.strictEqual((await req('POST', `/api/videos/${id}/v/7/publish`, null, cookie)).status, 404);
});
