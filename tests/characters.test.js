// Mankenler (karakter kütüphanesi): kayıt, silme, sihirbaz seçimi ve senaryo/render bağlantısı.
// Sahte LLM, sahte ses ve sahte render; görsel işleme gerçek (resvg). Test görselleri bellekte üretilir.
const { LOC } = require('./helpers/fixtures');
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const zlib = require('zlib');
const crypto = require('crypto');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'manken-test-'));
process.env.USERS_FILE = path.join(tmp, 'users.json');
process.env.OUT_DIR = path.join(tmp, 'out');
process.env.CHARACTERS_DIR = path.join(tmp, 'characters');
process.env.SESSION_SECRET = 'test-secret';

const users = require('../src/users');
const { createApp } = require('../server');
const chars = require('../src/characters');
const { inspectImage, crc32 } = require('../src/imageCheck');

users.addUser('tester', 'dogru-sifre-123');
users.addUser('baska', 'dogru-sifre-456');

// --- bellekte PNG üretici (RGBA ya da RGB) ---
function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, 'latin1'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td, 0, td.length));
  return Buffer.concat([len, td, crc]);
}
function makePng(w, h, { alpha = true, color = [200, 80, 60] } = {}) {
  const ch = alpha ? 4 : 3;
  const raw = Buffer.alloc((w * ch + 1) * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const o = y * (w * ch + 1) + 1 + x * ch;
      const inside = ((x - w / 2) ** 2) / ((w * w) / 9) + ((y - h / 2) ** 2) / ((h * h) / 6) < 1; // ortada bir elips
      raw[o] = color[0]; raw[o + 1] = color[1]; raw[o + 2] = color[2];
      if (alpha) raw[o + 3] = inside ? 255 : 0;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8;
  ihdr[9] = alpha ? 6 : 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

const prompts = [];
function fakeChat(msgs) {
  if (msgs[0].content.startsWith('Sen eğitici video senaryolarının seslendirme metnini düzelten')) return Promise.resolve('{"fixes": []}');
  if (msgs[0].content.includes('yazım ve anlam denetçisisin')) return Promise.resolve('{"scenes": []}');
  prompts.push(msgs[0].content);
  const dur = Number(msgs[0].content.match(/tam olarak (\d+) saniye/)[1]);
  // seçilen karakterler istemde varsa: ilk karakter ve onun 2. pozu; bir sahnede uydurma poz (kodla düzeltilmeli)
  const ids = [...msgs[0].content.matchAll(/- "([a-f0-9]{12})": /g)].map((m) => m[1]);
  const n = Math.round(dur / 5);
  return Promise.resolve(JSON.stringify({
    title: 'Test',
    plan: { mood: 'sıcak', palette: ['#f4a261', '#e9c46a', '#fff1e0'], characters: ['ogretmen'], background: 'ic-mekan' },
    scenes: Array.from({ length: n }, (_, i) => ({
      seconds: 5, location: LOC(i), narration: `Bu, videonun ${i + 1}. sahnesidir.`, motion: 'zoom-in', character_pose: 'talk',
      ...(ids.length ? { manken: i === 1 ? [{ id: ids[0], pose: 'uydurma-poz' }] : [{ id: ids[0], pose: 'p2' }] } : {}),
    })),
  }));
}
const renders = [];
async function fakeRender(script, file, hooks = {}) {
  hooks.onStart?.();
  renders.push(script);
  fs.writeFileSync(file, 'fake-mp4');
}
async function fakeAudio(script) {
  return { scenes: script.scenes, audio: null, warnings: [] };
}

const app = createApp({ chat: fakeChat, renderVideo: fakeRender, buildAudio: fakeAudio });
let server;
let base;
test.before(async () => {
  server = app.listen(0);
  await new Promise((r) => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
});
test.after(() => {
  server.close();
  fs.rmSync(tmp, { recursive: true, force: true });
});

async function login(username = 'tester', password = 'dogru-sifre-123') {
  const r = await fetch(`${base}/api/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username, password }) });
  return r.headers.get('set-cookie').split(';')[0];
}
async function req(method, url, body, cookie) {
  const r = await fetch(base + url, { method, headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}) }, body: body ? JSON.stringify(body) : undefined });
  let data = null;
  try { data = await r.json(); } catch { /* boş */ }
  return { status: r.status, data };
}
async function upload(buf, cookie, { ext = 'png', consent = true } = {}) {
  const headers = { 'Content-Type': 'application/octet-stream', 'X-File-Ext': ext, Cookie: cookie };
  if (consent) headers['X-Consent'] = 'yes';
  const r = await fetch(`${base}/api/characters/uploads`, { method: 'POST', headers, body: buf });
  return { status: r.status, data: await r.json().catch(() => null) };
}
async function createCharacter(cookie, { name = 'Doktor Elif', poses = 2 } = {}) {
  const ups = [];
  for (let i = 0; i < poses; i++) {
    const u = await upload(makePng(600, 800, { color: [200, 80 + i * 40, 60] }), cookie);
    assert.strictEqual(u.status, 200, JSON.stringify(u.data));
    ups.push(u.data.uploadId);
  }
  const r = await req('POST', '/api/characters', { name, tags: ['kadın', 'doktor'], description: 'Beyaz önlüklü genç bir doktor.', consent: true, poses: ups.map((uploadId, i) => ({ uploadId, name: i ? 'anlatıyor' : 'duruyor' })) }, cookie);
  assert.strictEqual(r.status, 201, JSON.stringify(r.data));
  return r.data.character;
}
async function waitJob(jobId, cookie) {
  for (let i = 0; i < 200; i++) {
    const j = await req('GET', `/api/jobs/${jobId}`, null, cookie);
    if (['done', 'error', 'cancelled'].includes(j.data.status)) return j.data;
    if (j.data.awaitingLocations) {
      for (const l of j.data.locations || []) if (l.status !== 'approved') await req('POST', `/api/videos/${j.data.projectId}/locations/${l.id}/approve`, { candidate: l.candidates[0].k }, cookie);
    }
    await new Promise((r) => setTimeout(r, 40));
  }
  throw new Error('iş bitmedi');
}
const newVideo = (cookie, extra = {}) => req('POST', '/api/videos', { topic: 'Kalp nasıl çalışır', duration: 15, audience: 'Herkes', styleProfileId: 'builtin-sade', narration: false, ...extra }, cookie);

// --- Kayıt -------------------------------------------------------------------------------------------
test('Kayıt: onaysız yükleme gövde okunmadan reddedilir; onaysız form kaydı yapılmaz', async () => {
  const cookie = await login();
  const u = await upload(makePng(600, 800), cookie, { consent: false });
  assert.strictEqual(u.status, 400);
  assert.strictEqual(u.data.code, 'CONSENT_REQUIRED');
  // geçerli yükleme var ama formda onay yok → kayıt yapılmaz, kütüphane boş kalır
  const ok = await upload(makePng(600, 800), cookie);
  assert.strictEqual(ok.status, 200);
  for (const consent of [false, undefined, 'yes']) {
    const r = await req('POST', '/api/characters', { name: 'Onaysız', consent, poses: [{ uploadId: ok.data.uploadId }] }, cookie);
    assert.strictEqual(r.status, 400, `consent=${consent}`);
    assert.strictEqual(r.data.code, 'CONSENT_REQUIRED');
  }
  const list = await req('GET', '/api/characters', null, cookie);
  assert.ok(!list.data.characters.some((c) => c.name === 'Onaysız'));
});

test('Kayıt: geçersiz dosyalar reddedilir (tür, bozuk, yarım, küçük, büyük, uzantı uyuşmazlığı)', async () => {
  const cookie = await login();
  const good = makePng(600, 800);
  const flipped = Buffer.from(good);
  flipped[60] ^= 0xff; // IDAT içinde bir bayt: CRC tutmaz
  const cases = [
    ['metin dosyası', Buffer.from('bu bir görsel değil'), 'png', 415],
    ['GIF', Buffer.from('GIF89a\x01\x00\x01\x00\x00\x00\x00;', 'latin1'), 'png', 415],
    ['desteklenmeyen uzantı', good, 'gif', 415],
    ['yarıda kesilmiş PNG', good.subarray(0, Math.floor(good.length / 2)), 'png', 422],
    ['bozuk PNG (CRC)', flipped, 'png', 422],
    ['küçük görsel (300×700)', makePng(300, 700), 'png', 422],
    ['uzantı uyuşmazlığı', good, 'jpg', 415],
    ['yarım JPEG', Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00]), 'jpg', 422],
    ['10 MB üstü', Buffer.concat([good, Buffer.alloc(10 * 1024 * 1024)]), 'png', 413],
  ];
  const pending = () => fs.readdirSync(path.join(process.env.CHARACTERS_DIR, '_uploads')).length;
  const before = pending();
  for (const [label, buf, ext, status] of cases) {
    const r = await upload(buf, cookie, { ext });
    assert.strictEqual(r.status, status, `${label}: ${JSON.stringify(r.data)}`);
    assert.ok(r.data && r.data.error, label);
  }
  // reddedilen yüklemeler geçici klasörde dosya bırakmaz
  assert.strictEqual(pending(), before);
});

test('Kayıt: geçerli pozlar kaydedilir; yüklenen dosya bayt bayt aynı kalır, önizleme ve meta yazılır', async () => {
  const cookie = await login();
  const png = makePng(600, 800);
  const opaque = makePng(700, 900, { alpha: false });
  const a = await upload(png, cookie);
  const b = await upload(opaque, cookie);
  assert.strictEqual(a.status, 200);
  assert.strictEqual(a.data.transparent, true);
  assert.strictEqual(a.data.warning, null);
  assert.strictEqual(b.data.transparent, false, 'saydam olmayan görsel');
  assert.match(b.data.warning, /saydam değil/);
  const r = await req('POST', '/api/characters', {
    name: '  Öğrenci <Ali>  ', tags: ['erkek', 'öğrenci', 'Öğrenci', ''], description: 'Sırt çantalı öğrenci.', consent: true,
    poses: [{ uploadId: a.data.uploadId, name: 'el sallıyor' }, { uploadId: b.data.uploadId, crop: { x: 100, y: 50, w: 500, h: 800 } }],
  }, cookie);
  assert.strictEqual(r.status, 201, JSON.stringify(r.data));
  const c = r.data.character;
  assert.strictEqual(c.name, 'Öğrenci Ali');
  assert.deepStrictEqual(c.tags, ['erkek', 'öğrenci']);
  assert.strictEqual(c.poseCount, 2);
  assert.deepStrictEqual(c.poses.map((p) => p.name), ['el sallıyor', 'Poz 2']);
  const dir = path.join(process.env.CHARACTERS_DIR, c.id);
  const meta = JSON.parse(fs.readFileSync(path.join(dir, 'meta.json'), 'utf8'));
  for (const k of ['name', 'tags', 'description', 'poses', 'created_at']) assert.ok(k in meta, k);
  assert.strictEqual(meta.consent.confirmed, true);
  assert.ok(fs.readFileSync(path.join(dir, 'pose-1.png')).equals(png), 'ilk poz değişmeden saklandı');
  assert.ok(fs.readFileSync(path.join(dir, 'pose-2.png')).equals(opaque), 'kırpılan pozun da aslı değişmedi');
  assert.strictEqual(meta.poses[1].sha256, crypto.createHash('sha256').update(opaque).digest('hex'));
  assert.deepStrictEqual(meta.poses[1].crop, { x: 100, y: 50, w: 500, h: 800 });
  // render kopyası kırpılmış alanın oranında, en uzun kenar ≤ 1024
  const rp = inspectImage(fs.readFileSync(path.join(dir, meta.poses[1].render)), { minSide: 1 });
  assert.deepStrictEqual([rp.width, rp.height], [500, 800]);
  assert.ok(fs.existsSync(path.join(dir, 'preview.png')));
  const prev = await fetch(`${base}${c.previewUrl}`, { headers: { Cookie: cookie } });
  assert.strictEqual(prev.status, 200);
  assert.match(prev.headers.get('content-type'), /image\/png/);
  // geçici yüklemeler kullanıldı: aynı kimlikle ikinci kayıt yapılamaz
  const again = await req('POST', '/api/characters', { name: 'Tekrar', consent: true, poses: [{ uploadId: a.data.uploadId }] }, cookie);
  assert.strictEqual(again.data.code, 'UPLOAD_NOT_FOUND');
  // listede kart bilgileri
  const list = await req('GET', '/api/characters', null, cookie);
  const card = list.data.characters.find((x) => x.id === c.id);
  assert.ok(card && card.previewUrl && card.poseCount === 2 && card.tags.length === 2);
});

test('Kayıt: ad zorunlu, en fazla 4 poz, kırpma görselin içinde ve yeterince büyük olmalı', async () => {
  const cookie = await login();
  const up = async () => (await upload(makePng(600, 800), cookie)).data.uploadId;
  const id = await up();
  assert.strictEqual((await req('POST', '/api/characters', { name: '  ', consent: true, poses: [{ uploadId: id }] }, cookie)).data.code, 'NAME_REQUIRED');
  assert.strictEqual((await req('POST', '/api/characters', { name: 'Poz yok', consent: true, poses: [] }, cookie)).data.code, 'POSE_REQUIRED');
  const five = [id, await up(), await up(), await up(), await up()].map((uploadId) => ({ uploadId }));
  assert.strictEqual((await req('POST', '/api/characters', { name: 'Beş poz', consent: true, poses: five }, cookie)).data.code, 'POSES_TOO_MANY');
  assert.strictEqual((await req('POST', '/api/characters', { name: 'Taşan', consent: true, poses: [{ uploadId: id, crop: { x: 300, y: 0, w: 400, h: 800 } }] }, cookie)).data.code, 'CROP_INVALID');
  assert.strictEqual((await req('POST', '/api/characters', { name: 'Küçük', consent: true, poses: [{ uploadId: id, crop: { x: 0, y: 0, w: 200, h: 800 } }] }, cookie)).data.code, 'CROP_TOO_SMALL');
  // başka kullanıcının yüklemesi kullanılamaz
  const other = await login('baska', 'dogru-sifre-456');
  assert.strictEqual((await req('POST', '/api/characters', { name: 'Başkası', consent: true, poses: [{ uploadId: id }] }, other)).data.code, 'UPLOAD_NOT_FOUND');
});

test('Görsel denetimi: PNG, JPEG ve WEBP başlıkları okunur, hareketli görseller reddedilir', () => {
  const png = makePng(640, 512);
  assert.deepStrictEqual(inspectImage(png), { format: 'png', mime: 'image/png', width: 640, height: 512, alphaChannel: true });
  // en küçük geçerli JPEG yapısı: SOI, SOF0 (600×800), SOS + veri, EOI
  const sof = Buffer.from([0xff, 0xc0, 0x00, 0x0b, 0x08, 0x03, 0x20, 0x02, 0x58, 0x01, 0x01, 0x11, 0x00]);
  const sos = Buffer.from([0xff, 0xda, 0x00, 0x08, 0x01, 0x01, 0x00, 0x00, 0x3f, 0x00, 0x12, 0x34, 0xff, 0x00, 0x56]);
  const jpeg = Buffer.concat([Buffer.from([0xff, 0xd8]), sof, sos, Buffer.from([0xff, 0xd9])]);
  assert.deepStrictEqual(inspectImage(jpeg), { format: 'jpeg', mime: 'image/jpeg', width: 600, height: 800, alphaChannel: false });
  // VP8L (kayıpsız) WEBP başlığı: 600×800, alfa biti açık
  const bits = (599 & 0x3fff) | ((799 & 0x3fff) << 14) | (1 << 28);
  const vp8l = Buffer.alloc(5);
  vp8l[0] = 0x2f;
  vp8l.writeUInt32LE(bits >>> 0, 1);
  const body = Buffer.concat([Buffer.from('VP8L', 'latin1'), Buffer.from([5, 0, 0, 0]), vp8l, Buffer.from([0])]);
  const riff = Buffer.concat([Buffer.from('RIFF', 'latin1'), Buffer.alloc(4), Buffer.from('WEBP', 'latin1'), body]);
  riff.writeUInt32LE(riff.length - 8, 4);
  assert.deepStrictEqual(inspectImage(riff), { format: 'webp', mime: 'image/webp', width: 600, height: 800, alphaChannel: true });
  // hareketli WEBP (VP8X animasyon biti)
  const vp8x = Buffer.alloc(10);
  vp8x[0] = 0x02;
  vp8x.writeUIntLE(599, 4, 3);
  vp8x.writeUIntLE(799, 7, 3);
  const anim = Buffer.concat([Buffer.from('RIFF', 'latin1'), Buffer.alloc(4), Buffer.from('WEBP', 'latin1'), Buffer.from('VP8X', 'latin1'), Buffer.from([10, 0, 0, 0]), vp8x]);
  anim.writeUInt32LE(anim.length - 8, 4);
  assert.throws(() => inspectImage(anim), /Hareketli WEBP/);
  // APNG
  const apng = Buffer.concat([png.subarray(0, 33), chunk('acTL', Buffer.alloc(8)), png.subarray(33)]);
  assert.throws(() => inspectImage(apng), /APNG/);
});

// --- Sihirbaz ----------------------------------------------------------------------------------------
test('Sihirbaz: en fazla 2 karakter seçilebilir; seçim yoksa istekte alan yok', async () => {
  const { toggleCharacter, characterIdsForRequest, pruneSelection, MAX_CHARACTERS } = await import('../web/src/lib/characterSelection.js');
  assert.strictEqual(MAX_CHARACTERS, 2);
  let s = [];
  s = toggleCharacter(s, 'a');
  s = toggleCharacter(s, 'b');
  s = toggleCharacter(s, 'c'); // üçüncü eklenmez
  assert.deepStrictEqual(s, ['a', 'b']);
  s = toggleCharacter(s, 'a'); // seçim kaldırılır
  s = toggleCharacter(s, 'c');
  assert.deepStrictEqual(s, ['b', 'c']);
  assert.deepStrictEqual(pruneSelection(['b', 'c'], [{ id: 'c' }]), ['c']);
  assert.strictEqual(characterIdsForRequest([]), undefined);
  assert.strictEqual(characterIdsForRequest(undefined), undefined);
  assert.deepStrictEqual(characterIdsForRequest(['x', 'x', 'y', 'z']), ['x', 'y']);
});

test('Sihirbaz: sunucu 2\'den fazla karakteri ve bilinmeyen karakteri reddeder', async () => {
  const cookie = await login();
  const a = await createCharacter(cookie, { name: 'A', poses: 1 });
  const b = await createCharacter(cookie, { name: 'B', poses: 1 });
  const c = await createCharacter(cookie, { name: 'C', poses: 1 });
  const three = await newVideo(cookie, { characterIds: [a.id, b.id, c.id] });
  assert.strictEqual(three.status, 400);
  assert.strictEqual(three.data.code, 'CHARACTERS_TOO_MANY');
  const unknown = await newVideo(cookie, { characterIds: ['0123456789ab'] });
  assert.strictEqual(unknown.status, 400);
  assert.strictEqual(unknown.data.code, 'CHARACTER_NOT_FOUND');
});

test('Sihirbaz: seçilen id\'ler senaryo JSON\'unda character_ids alanına yazılır; LLM\'e adlar ve pozlar gider', async () => {
  const cookie = await login();
  const doc = await createCharacter(cookie, { name: 'Doktor Elif', poses: 2 });
  const stu = await createCharacter(cookie, { name: 'Öğrenci Can', poses: 1 });
  prompts.length = 0;
  renders.length = 0;
  const r = await newVideo(cookie, { characterIds: [doc.id, stu.id] });
  assert.strictEqual(r.status, 202, JSON.stringify(r.data));
  const job = await waitJob(r.data.jobId, cookie);
  assert.strictEqual(job.status, 'done', job.error);
  const sys = prompts.find((p) => p.includes('SEÇİLEN KARAKTERLER'));
  assert.ok(sys, 'istemde seçilen karakterler bölümü var');
  assert.ok(sys.includes(`"${doc.id}": Doktor Elif`) && sys.includes('"p1" (duruyor)') && sys.includes('"p2" (anlatıyor)'));
  assert.ok(sys.includes(`"${stu.id}": Öğrenci Can`));
  assert.match(sys, /"manken": \[\{ "id"/);
  const dir = path.join(process.env.OUT_DIR, 'tester', job.projectId);
  const v1 = JSON.parse(fs.readFileSync(path.join(dir, 'video_v1.json'), 'utf8'));
  assert.deepStrictEqual(v1.script.character_ids, [doc.id, stu.id]);
  // LLM'in geçerli seçimi kalır; uydurma poz kodla geçerli bir poza çevrilir (karakterin ilk pozu ya da yedek)
  assert.deepStrictEqual(v1.script.scenes[0].manken, [{ id: doc.id, pose: 'p2' }]);
  for (const sc of v1.script.scenes) for (const m of sc.manken) {
    const c = [doc, stu].find((x) => x.id === m.id);
    assert.ok(c && c.poses.some((p) => p.id === m.pose), `${m.id}/${m.pose}`);
  }
  // render'a yalnızca kullanılan pozlar, videonun kendi kopyasından gider
  const props = renders[renders.length - 1].mankens;
  assert.deepStrictEqual(props.order, [doc.id, stu.id]);
  assert.match(props.byId[doc.id].poses.p2.src, /^data:image\/png;base64,/);
  // proje kaydında karakterler
  const view = await req('GET', `/api/videos/${job.projectId}`, null, cookie);
  assert.deepStrictEqual(view.data.versions[0].characters.map((c) => c.name), ['Doktor Elif', 'Öğrenci Can']);
});

test('Sihirbaz: seçim yapılmazsa mevcut davranış aynen kalır', async () => {
  const cookie = await login();
  prompts.length = 0;
  renders.length = 0;
  const r = await newVideo(cookie);
  const job = await waitJob(r.data.jobId, cookie);
  assert.strictEqual(job.status, 'done', job.error);
  assert.ok(!prompts.some((p) => p.includes('SEÇİLEN KARAKTERLER') || p.includes('"manken"')), 'istemde karakter kuralı yok');
  const v1 = JSON.parse(fs.readFileSync(path.join(process.env.OUT_DIR, 'tester', job.projectId, 'video_v1.json'), 'utf8'));
  assert.strictEqual(v1.script.character_ids, undefined);
  assert.ok(v1.script.scenes.every((s) => s.manken === undefined));
  assert.strictEqual(renders[renders.length - 1].mankens, null);
  assert.ok(!fs.existsSync(path.join(process.env.OUT_DIR, 'tester', job.projectId, 'characters')));
});

// --- Silme -------------------------------------------------------------------------------------------
test('Silme: silinen karakter yeni video seçiminde görünmez; eski video dosyaları ve düzeltmeleri etkilenmez', async () => {
  // ayrı kullanıcı: dakikada 3 video/düzeltme sınırı önceki testlerle paylaşılmasın
  users.addUser('silme', 'dogru-sifre-789');
  const cookie = await login('silme', 'dogru-sifre-789');
  const ch = await createCharacter(cookie, { name: 'Silinecek', poses: 2 });
  const r = await newVideo(cookie, { characterIds: [ch.id] });
  const job = await waitJob(r.data.jobId, cookie);
  assert.strictEqual(job.status, 'done', job.error);
  const dir = path.join(process.env.OUT_DIR, 'silme', job.projectId);
  const snapshot = (d) => Object.fromEntries(fs.readdirSync(d, { recursive: true }).filter((f) => fs.statSync(path.join(d, f)).isFile()).map((f) => [f, crypto.createHash('sha256').update(fs.readFileSync(path.join(d, f))).digest('hex')]));
  const before = snapshot(dir);
  // başka kullanıcı silemez
  const other = await login('baska', 'dogru-sifre-456');
  assert.strictEqual((await req('DELETE', `/api/characters/${ch.id}`, null, other)).status, 403);
  const del = await req('DELETE', `/api/characters/${ch.id}`, null, cookie);
  assert.strictEqual(del.status, 200);
  assert.ok(!fs.existsSync(path.join(process.env.CHARACTERS_DIR, ch.id)), 'kütüphane klasörü silindi');
  const list = await req('GET', '/api/characters', null, cookie);
  assert.ok(!list.data.characters.some((c) => c.id === ch.id), 'listede yok');
  assert.strictEqual((await req('GET', `/api/characters/${ch.id}`, null, cookie)).status, 404);
  assert.deepStrictEqual(snapshot(dir), before, 'eski videonun dosyaları aynen duruyor');
  // yeni videoda seçilemez
  const again = await newVideo(cookie, { characterIds: [ch.id] });
  assert.strictEqual(again.data.code, 'CHARACTER_NOT_FOUND');
  // eski videonun düzeltmesi kendi kopyasıyla çizilir
  renders.length = 0;
  const rev = await req('POST', `/api/videos/${job.projectId}/revisions`, { request: 'Metni biraz değiştir' }, cookie);
  assert.strictEqual(rev.status, 202, JSON.stringify(rev.data));
  const rj = await waitJob(rev.data.jobId, cookie);
  assert.strictEqual(rj.status, 'done', rj.error);
  const props = renders[renders.length - 1].mankens;
  assert.ok(props && props.order[0] === ch.id && Object.keys(props.byId[ch.id].poses).length > 0, 'silinmiş karakter eski videonun düzeltmesinde kopyadan geliyor');
  // ikinci silme: 404
  assert.strictEqual((await req('DELETE', `/api/characters/${ch.id}`, null, cookie)).status, 404);
});

// --- Senaryo yardımcıları ----------------------------------------------------------------------------
test('applyToScript: geçersiz karakter/poz atılır, yedekten ya da ilk pozdan tamamlanır', () => {
  const cast = [{ id: 'aaaaaaaaaaaa', name: 'A', poses: [{ id: 'p1', name: 'duruyor' }, { id: 'p2', name: 'anlatıyor' }] }];
  const script = { title: 't', scenes: [{ text: 'x', manken: [{ id: 'aaaaaaaaaaaa', pose: 'anlatıyor' }] }, { text: 'y', manken: [{ id: 'zzz', pose: 'p1' }] }, { text: 'z' }] };
  const prev = { scenes: [{}, {}, { manken: [{ id: 'aaaaaaaaaaaa', pose: 'p2' }] }] };
  const out = chars.applyToScript(script, cast, [prev]);
  assert.deepStrictEqual(out.character_ids, ['aaaaaaaaaaaa']);
  assert.deepStrictEqual(out.scenes.map((s) => s.manken), [[{ id: 'aaaaaaaaaaaa', pose: 'p2' }], [{ id: 'aaaaaaaaaaaa', pose: 'p1' }], [{ id: 'aaaaaaaaaaaa', pose: 'p2' }]]);
  assert.strictEqual(chars.applyToScript(script, []), script, 'karakter yoksa senaryo aynen döner');
});

// --- Ağız: pozun isteğe bağlı "ağzı açık" hâli -------------------------------------------------------
test('Ağız: ağzı açık görsel pozla aynı boyutta olmalı; kaydedilir, videoya kopyalanır ve render\'a gider', async () => {
  users.addUser('agiz', 'dogru-sifre-321');
  const cookie = await login('agiz', 'dogru-sifre-321');
  const pose = (await upload(makePng(600, 800, { color: [200, 80, 60] }), cookie)).data.uploadId;
  const wrong = (await upload(makePng(640, 800, { color: [200, 80, 60] }), cookie)).data.uploadId;
  const talk = (await upload(makePng(600, 800, { color: [40, 80, 200] }), cookie)).data.uploadId;
  const body = (talkUploadId) => ({ name: 'Konuşan', consent: true, poses: [{ uploadId: pose, name: 'anlatıyor', talkUploadId }] });
  const before = fs.readdirSync(process.env.CHARACTERS_DIR).length;
  const bad = await req('POST', '/api/characters', body(wrong), cookie);
  assert.strictEqual(bad.status, 422);
  assert.strictEqual(bad.data.code, 'TALK_SIZE_MISMATCH');
  assert.match(bad.data.error, /600×800/);
  assert.strictEqual((await req('POST', '/api/characters', body('0123456789abcdef'), cookie)).data.code, 'UPLOAD_NOT_FOUND');
  assert.strictEqual((await req('POST', '/api/characters', body(pose), cookie)).data.code, 'POSE_DUPLICATE');
  assert.strictEqual(fs.readdirSync(process.env.CHARACTERS_DIR).length, before, 'reddedilen kayıt klasör bırakmaz');

  const ok = await req('POST', '/api/characters', body(talk), cookie);
  assert.strictEqual(ok.status, 201, JSON.stringify(ok.data));
  const c = ok.data.character;
  assert.strictEqual(c.poses[0].talk, true);
  const dir = path.join(process.env.CHARACTERS_DIR, c.id);
  const meta = JSON.parse(fs.readFileSync(path.join(dir, 'meta.json'), 'utf8'));
  assert.strictEqual(meta.poses[0].talk.file, 'pose-1.talk.png');
  assert.ok(fs.existsSync(path.join(dir, 'pose-1.talk.render.png')));
  assert.strictEqual(crypto.createHash('sha256').update(fs.readFileSync(path.join(dir, 'pose-1.talk.png'))).digest('hex'), meta.poses[0].talk.sha256, 'yüklenen dosya aynen');
  // ağzı açık görseli olmayan karakterde alan yok
  const plain = await createCharacter(cookie, { name: 'Sessiz', poses: 1 });
  assert.strictEqual(plain.poses[0].talk, false);

  renders.length = 0;
  const r = await newVideo(cookie, { characterIds: [c.id, plain.id] });
  assert.strictEqual(r.status, 202, JSON.stringify(r.data));
  const job = await waitJob(r.data.jobId, cookie);
  assert.strictEqual(job.status, 'done', job.error);
  const pdir = path.join(process.env.OUT_DIR, 'agiz', job.projectId, 'characters');
  assert.ok(fs.existsSync(path.join(pdir, c.id, 'p1.talk.png')), 'ağzı açık hâli videonun klasörüne kopyalandı');
  const props = renders[renders.length - 1].mankens;
  const used = props.byId[c.id].poses.p1 || props.byId[c.id].poses[Object.keys(props.byId[c.id].poses)[0]];
  assert.match(used.talkSrc, /^data:image\/png;base64,/);
  assert.ok(Object.values(props.byId[plain.id].poses).every((p) => !p.talkSrc), 'ağzı açık hâli olmayan pozda talkSrc yok');
});

test('Ağız: konuşan karakterde ses eşiği aşınca açık görsel; konuşma dışında ve sessiz videoda kapalı', () => {
  const esbuild = require('esbuild');
  // proje içinde (cache/) derlenir: react ve remotion proje node_modules'ından çözülsün
  const outfile = path.join(__dirname, '..', 'cache', `manken-layer-test-${process.pid}.cjs`);
  test.after(() => fs.rmSync(outfile, { force: true }));
  esbuild.buildSync({ entryPoints: [path.join(__dirname, '..', 'remotion', 'components', 'MankenLayer.jsx')], bundle: true, platform: 'node', format: 'cjs', outfile, external: ['react', 'react-dom', 'remotion', '@remotion/*'], loader: { '.js': 'jsx', '.jsx': 'jsx' }, logLevel: 'error' });
  const { mankenMouth, TALK_THRESHOLD } = require(outfile);
  const env = { fps: 10, values: [0, 0.9, 0.9, 0.02, 0.8, 0, 0, 0, 0, 0] };
  const voice = { narration: true, env, leadFrames: 0, rate: 1 };
  const at = (frame, v = voice) => mankenMouth({ text: 'Merhaba', frame, speechFrom: 0, talkFrames: 30, voice: v, videoFrame: frame, fps: 30 });
  assert.ok(at(3) > TALK_THRESHOLD, 'yüksek ses: açık');      // 0,1 sn → 0.9
  assert.ok(at(9) < TALK_THRESHOLD, 'sessizlik: kapalı');     // 0,3 sn → 0.02
  assert.strictEqual(at(40), 0, 'konuşma bitti: kapalı');
  assert.strictEqual(at(3, { narration: false }), 0, 'seslendirmesiz video: kapalı');
  assert.strictEqual(at(3, null), 0);
  // ses zarfı yoksa metindeki harfe göre (eski videolar)
  const textOnly = mankenMouth({ text: 'aaaa', frame: 5, speechFrom: 0, talkFrames: 30, voice: { narration: true, env: null }, videoFrame: 5, fps: 30 });
  assert.ok(textOnly > TALK_THRESHOLD);
});
