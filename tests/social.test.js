const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), os = require('os'), path = require('path'), express = require('express');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'yayin-'));
const { registerSocialRoutes, load, save, nextSlot } = require('../src/social'), Y = require('../src/social/youtube'), I = require('../src/social/instagram');

const MP4 = path.join(tmp, 'a.mp4'); fs.writeFileSync(MP4, Buffer.alloc(1000, 7));
const quiet = { log() {}, warn() {}, error() {} }, nowait = async () => {};
const J = (o, status = 200, headers = {}) => new Response(JSON.stringify(o), { status, headers });
let nr = 0;
function setup(t, { yt = {}, ig = {}, videos = [], time = '2027-01-01T10:00:00' } = {}) {
  process.env.SOCIAL_DIR = path.join(tmp, `social-${nr}`); // her test kendi klasöründe: sunucu bütün kullanıcıların sırasına bakar
  const user = `u${nr++}`, clock = { t: new Date(time).getTime() }, sent = [];
  const src = new Map([['ink', {
    list: () => videos, get: (u, id) => videos.find((v) => v.id === id) || null,
    meta: async () => ({ yapay: true, platforms: { youtube: { title: 'Arılar #Shorts', description: 'Açıklama', tags: 'arı, dans' }, instagram: { caption: 'Merhaba' } } }),
  }]]);
  const rec = (p) => ({ publish: async (acc, x) => { sent.push([p, x]); return { id: '1', url: `https://${p}/1` }; } });
  const app = express(); app.use(express.json()); app.use((req, res, next) => { req.session = { user }; next(); });
  const s = registerSocialRoutes(app, { sources: src, now: () => clock.t, log: quiet, yt: { ...rec('youtube'), ...yt }, ig: { ...rec('instagram'), ...ig } });
  const server = app.listen(0); t.after(() => server.close());
  const call = async (method, url, body) => { const r = await fetch(`http://127.0.0.1:${server.address().port}${url}`, { method, headers: { 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) }); return { status: r.status, body: await r.json().catch(() => null) }; };
  const link = () => { const o = load(user); o.hesaplar = { youtube: { ad: 'Kanal', refresh: 'GIZLI-R' }, instagram: { ad: 'hesap', token: 'GIZLI-T' } }; save(o); };
  return { user, clock, sent, call, link, tick: s.tick, start: s.start };
}
const video = (id, bitti = '2027-01-01T00:00:00.000Z') => ({ id, baslik: `Video ${id}`, bitti, klipler: [{ dil: 'tr', format: 'dikey', baslik: `Video ${id}`, dosya: MP4 }] });
const auto = { acik: true, platformlar: ['youtube'], diller: ['tr'], saatler: ['18:00'], gizlilik: 'public', onay: false };

test('hemen yayınla: iki platforma da gider, adresler saklanır, anahtarlar panele gitmez', async (t) => {
  const x = setup(t, { videos: [video('a')] });
  const body = { kaynak: 'ink', video: 'a', dil: 'tr', format: 'dikey', platformlar: ['youtube', 'instagram'] };
  assert.equal((await x.call('POST', '/api/social/sira', body)).status, 400); // hesap bağlı değil
  x.link(); assert.equal((await x.call('POST', '/api/social/sira', body)).status, 202); await x.tick();
  const { body: v } = await x.call('GET', '/api/social');
  assert.deepEqual(v.sira.map((q) => [q.durum, q.url]), [['yayinda', 'https://youtube/1'], ['yayinda', 'https://instagram/1']]);
  assert.equal(x.sent[0][1].meta.yapay, true); assert.deepEqual(x.sent[0][1].meta.etiketler, ['arı', 'dans']);
  assert.ok(!JSON.stringify(v).includes('GIZLI'));
});

test('otomatik: yalnız açıldıktan sonra biten videolar sıradaki saatlere dağıtılır, saati gelince gider', async (t) => {
  const videos = [video('eski')], x = setup(t, { videos }); x.link();
  assert.equal((await x.call('PUT', '/api/social/oto', auto)).status, 200);
  x.clock.t += 60 * 60_000; const done = new Date(x.clock.t - 10 * 60_000).toISOString(); videos.push(video('y1', done), video('y2', done)); await x.tick();
  const q = load(x.user).sira; assert.deepEqual(q.map((i) => i.video), ['y1', 'y2']);
  assert.equal(q[0].zaman, new Date('2027-01-01T18:00:00').toISOString()); assert.equal(q[1].zaman, new Date('2027-01-02T18:00:00').toISOString());
  assert.equal(x.sent.length, 0); x.clock.t = new Date('2027-01-01T18:00:10').getTime(); await x.tick(); assert.equal(x.sent.length, 1);
});

test('onay istenirse kendiliğinden yayınlanmaz; silinen video yeniden eklenmez', async (t) => {
  const videos = [], x = setup(t, { videos }); x.link(); await x.call('PUT', '/api/social/oto', { ...auto, onay: true });
  x.clock.t += 60 * 60_000; videos.push(video('y', new Date(x.clock.t - 10 * 60_000).toISOString())); await x.tick();
  x.clock.t += 48 * 3600_000; await x.tick(); assert.equal(x.sent.length, 0);
  const [q] = load(x.user).sira; assert.equal(q.durum, 'onay');
  assert.equal((await x.call('POST', `/api/social/sira/${q.id}/onayla`)).body.sira[0].durum, 'bekliyor');
  assert.ok(Date.parse(load(x.user).sira[0].zaman) > x.clock.t); // geçmiş saat değil, sıradaki boş saat
  await x.call('DELETE', `/api/social/sira/${q.id}`); await x.tick(); assert.equal(load(x.user).sira.length, 0);
});

test('bilgisayar günlerce kapalı kalırsa kaçan videolar topluca yayınlanmaz', async (t) => {
  const videos = [], x = setup(t, { videos }); x.link(); await x.call('PUT', '/api/social/oto', auto);
  x.clock.t += 60 * 60_000; for (const id of ['a', 'b', 'c']) videos.push(video(id, new Date(x.clock.t - 10 * 60_000).toISOString())); await x.tick();
  x.clock.t = new Date('2027-01-10T12:00:00').getTime(); await x.tick();
  assert.equal(x.sent.length, 1); assert.deepEqual(load(x.user).sira.map((q) => q.durum), ['yayinda', 'bekliyor', 'bekliyor']);
  assert.ok(load(x.user).sira.slice(1).every((q) => Date.parse(q.zaman) > x.clock.t));
});

test('hatalar: geçici olan yeniden denenir, belirsiz olan kullanıcıya bırakılır', async (t) => {
  let e = Object.assign(new Error('x'), { userMessage: 'Yoğun', gecici: true });
  const x = setup(t, { videos: [video('a')], yt: { publish: async () => { throw e; } } }); x.link();
  await x.call('POST', '/api/social/sira', { kaynak: 'ink', video: 'a', dil: 'tr', format: 'dikey', platformlar: ['youtube'] }); await x.tick();
  let q = load(x.user).sira[0]; assert.equal(q.durum, 'bekliyor'); assert.ok(Date.parse(q.zaman) > x.clock.t);
  e = Object.assign(new Error('x'), { userMessage: 'Kesildi', belirsiz: true }); x.clock.t += 3600_000; await x.tick();
  q = load(x.user).sira[0]; assert.equal(q.durum, 'hata'); assert.equal(q.hata, 'Kesildi');
});

test('yükleme sırasında kapanan uygulama videoyu ikinci kez göndermez', async (t) => {
  const x = setup(t, { videos: [video('a')] }); x.link(); const o = load(x.user);
  o.sira = [{ id: 'q', kaynak: 'ink', video: 'a', dil: 'tr', format: 'dikey', platform: 'youtube', durum: 'yukleniyor' }]; save(o);
  x.start()(); await x.tick(); assert.equal(load(x.user).sira[0].durum, 'hata'); assert.equal(x.sent.length, 0);
});

test('YouTube bağlantısı: state tek kullanımlıktır, yabancı istek kabul edilmez', async (t) => {
  const x = setup(t, { yt: { connect: async (l) => ({ ad: 'Kanalım', refresh: 'r', kod: l.code }) } });
  const { body } = await x.call('POST', '/api/social/youtube/baglan', { clientId: '1-a.apps.googleusercontent.com', clientSecret: 'GOCSPX-abcdefgh' }), u = new URL(body.url), state = u.searchParams.get('state');
  assert.equal(u.searchParams.get('access_type'), 'offline'); assert.match(u.searchParams.get('redirect_uri'), /^http:\/\/127\.0\.0\.1:\d+\/baglan\/youtube$/);
  assert.equal((await x.call('GET', '/baglan/youtube?state=yok&code=1')).status, 400); assert.equal(load(x.user).hesaplar.youtube, undefined);
  assert.equal((await x.call('GET', `/baglan/youtube?state=${state}&code=k`)).status, 200); assert.equal(load(x.user).hesaplar.youtube.ad, 'Kanalım');
  assert.equal((await x.call('GET', `/baglan/youtube?state=${state}&code=k`)).status, 400);
});

test('YouTube yüklemesi kesilince kaldığı bayttan sürer', async () => {
  const puts = []; let n = 0;
  const f = async (url, o = {}) => {
    if (url.includes('oauth2')) return J({ access_token: 'at' });
    if (o.method === 'POST') { const b = JSON.parse(o.body); assert.equal(b.status.containsSyntheticMedia, true); assert.ok(!/[<>]/.test(b.snippet.title)); return J({}, 200, { location: 'https://up/1' }); }
    puts.push([o.headers['Content-Range'] || null, o.body?.size ?? null]); n += 1;
    if (n === 1) throw new TypeError('fetch failed'); if (n === 2) return new Response(null, { status: 308, headers: { range: 'bytes=0-399' } }); return J({ id: 'vid' });
  };
  const r = await Y.publish({ clientId: 'c', clientSecret: 's', refresh: 'r' }, { file: MP4, meta: { baslik: 'A <b>', aciklama: 'x', gizlilik: 'public', dil: 'tr', yapay: true } }, { fetchImpl: f, wait: nowait });
  assert.equal(r.url, 'https://youtu.be/vid'); assert.deepEqual(puts, [[null, 1000], ['bytes */1000', null], ['bytes 400-999/1000', 600]]);
});

test('Instagram: gönder, işlenmesini bekle, yayınla; yayın anı belirsizse yeniden denenmez', async () => {
  let states = ['IN_PROGRESS', 'FINISHED'], broken = false; const seen = [];
  const f = async (url, o = {}) => {
    seen.push(url); if (url.includes('rupload')) { assert.equal(o.headers.file_size, '1000'); return J({ success: true }); }
    if (url.endsWith('/media')) { const b = JSON.parse(o.body); assert.equal(b.media_type, 'REELS'); assert.equal(b.is_ai_generated, true); return J({ id: 'k' }); }
    if (url.includes('status_code')) return J({ status_code: states.shift() }); if (url.endsWith('/media_publish')) { if (broken) throw new TypeError('fetch failed'); return J({ id: 'm' }); } return J({ permalink: 'https://www.instagram.com/reel/x/' });
  };
  const go = () => I.publish({ id: '9', ad: 'h', token: 't' }, { file: MP4, meta: { aciklama: 'c', yapay: true } }, { fetchImpl: f, wait: nowait });
  assert.equal((await go()).url, 'https://www.instagram.com/reel/x/');
  states = ['FINISHED']; broken = true; await assert.rejects(go, (e) => e.belirsiz === true);
});

test('Instagram bağlantısı: profesyonel hesabı olmayan sayfa anlaşılır hata verir', async () => {
  const f = (data) => async (url) => (url.includes('oauth') ? J({ access_token: 'uzun' }) : J({ data }));
  await assert.rejects(I.connect({ appId: '1', appSecret: 's', token: 't' }, { fetchImpl: f([{ name: 'S', access_token: 'p' }]) }), /Instagram profesyonel/);
  assert.deepEqual(await I.connect({ appId: '1', appSecret: 's', token: 't' }, { fetchImpl: f([{ access_token: 'p', instagram_business_account: { id: '9', username: 'h' } }]) }), [{ id: '9', ad: 'h', token: 'p' }]);
});

test('sıradaki saat: dolu saat atlanır', () => {
  const at = (s) => new Date(s).toISOString(), s = { oto: { saatler: ['20:00', '09:00'] }, sira: [{ platform: 'youtube', durum: 'bekliyor', zaman: at('2027-01-01T20:00:00') }] };
  assert.equal(nextSlot(s, 'youtube', Date.parse('2027-01-01T10:00:00')), at('2027-01-02T09:00:00')); assert.equal(nextSlot(s, 'instagram', Date.parse('2027-01-01T10:00:00')), at('2027-01-01T20:00:00'));
});
