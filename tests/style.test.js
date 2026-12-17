// Stil Stüdyosu: yükleme, analiz, temizlik, görsel model yedeği, profil kütüphanesi, link bilgisi ve üretime bağlama.
// Gerçek ffmpeg (Remotion'ın paketlediği) ve Python ile çalışır; görsel model ve oEmbed sahtedir (ağ yok).
const { LOC, approveAll, withProfile } = require('./helpers/fixtures');
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'stil-test-'));
process.env.USERS_FILE = path.join(tmp, 'users.json');
process.env.OUT_DIR = path.join(tmp, 'out');
process.env.DATA_DIR = path.join(tmp, 'data');
process.env.STYLE_PROFILES_DIR = path.join(tmp, 'style_profiles');
process.env.SESSION_SECRET = 'test-secret';

const users = require('../src/users');
const { createApp } = require('../server');
const styles = require('../src/styleStudio');

users.addUser('stil1', 'stil-sifre-12345');
users.addUser('stil2', 'stil-sifre-67890');

const PY = process.platform === 'win32' ? 'python' : 'python3';
let pythonOk = true;
try { execFileSync(PY, ['-c', 'import numpy, PIL']); } catch { pythonOk = false; }

// Örnek video: 3 farklı renkli sahne (4'er sn), hareket eden kare, sesli (bip aralıklı ton)
function ffmpegPath() {
  const dir = path.join(__dirname, '..', 'node_modules', '@remotion');
  const d = fs.readdirSync(dir).find((x) => x.startsWith('compositor-'));
  return path.join(dir, d, 'ffmpeg' + (process.platform === 'win32' ? '.exe' : ''));
}
function makeSample(file) {
  const frames = path.join(tmp, 'frames');
  fs.mkdirSync(frames, { recursive: true });
  execFileSync(PY, ['-c', `
import sys, math, wave, struct
from PIL import Image, ImageDraw
out = sys.argv[1]
cols = [(220,60,60),(40,90,200),(240,200,40)]
for i in range(120):
    im = Image.new('RGB', (320,180), cols[i//40])
    d = ImageDraw.Draw(im)
    x = (i*6) % 300
    d.rectangle([x, 70, x+30, 110], fill=(255,255,255))
    im.save(f"{out}/f_{i:04d}.png")
w = wave.open(f"{out}/a.wav", 'wb'); w.setnchannels(1); w.setsampwidth(2); w.setframerate(16000)
data = b''.join(struct.pack('<h', int(9000*math.sin(2*math.pi*440*n/16000)) if (n//2400) % 2 == 0 else 0) for n in range(16000*12))
w.writeframes(data); w.close()
`, frames]);
  execFileSync(ffmpegPath(), ['-hide_banner', '-loglevel', 'error', '-framerate', '10', '-i', path.join(frames, 'f_%04d.png'), '-i', path.join(frames, 'a.wav'),
    '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', '-y', file]);
  fs.rmSync(frames, { recursive: true, force: true });
}

const prompts = [];
function fakeChat(msgs) {
  prompts.push(msgs[0].content);
  const dur = Number(msgs[0].content.match(/tam olarak (\d+) saniye/)[1]);
  return Promise.resolve(JSON.stringify({
    title: 'Stil testi', plan: { mood: 'sakin', palette: ['#111111', '#222222', '#333333'], characters: ['anne'], background: 'ic-mekan' },
    scenes: Array.from({ length: Math.round(dur / 5) }, (_, i) => ({ seconds: 5, location: LOC(i), narration: `Bu, stil testinin ${i + 1}. sahnesidir.`, motion: 'zoom-in', character_pose: 'talk' })),
  }));
}
async function fakeRender(script, file, hooks = {}) { hooks.onStart?.(); hooks.onProgress?.(1); fs.writeFileSync(file, 'fake-mp4'); }
async function fakeAudio(script) { return { scenes: script.scenes, audio: null, warnings: [] }; }

let visionMode = 'ok';
const visionCalls = [];
async function fakeVision(messages) {
  visionCalls.push(messages);
  if (visionMode === 'off') throw Object.assign(new Error('VISION_MODEL tanımlı değil'), { soft: true });
  if (visionMode === 'bad-then-ok' && visionCalls.length % 2 === 1) return 'üzgünüm, JSON veremem';
  return JSON.stringify({
    art_style: 'Düz renkli, "MERHABA DÜNYA" yazılı @kanaladi tarzında https://ornek.com grafik™',
    mood: 'Enerjik ve neşeli', composition: 'Ortalanmış tek nesne', character_style: 'Basit geometrik şekiller',
    texture_notes: 'Pürüzsüz, gren yok', motion_style: 'Yatay kayan hareket',
  });
}
let linkFetchCalls = 0;
async function fakeLinkFetch(url) {
  linkFetchCalls++;
  if (url.includes('kaldirilmis')) return { ok: false, status: 404, json: async () => ({}) };
  return { ok: true, status: 200, json: async () => ({ title: 'Örnek video başlığı', author_name: 'Örnek kanal', thumbnail_url: 'https://i.ytimg.com/vi/x/hq.jpg' }) };
}

let server, base, c1, c2, sample;
test.before(async () => {
  server = createApp({ chat: fakeChat, renderVideo: fakeRender, buildAudio: fakeAudio, visionChat: fakeVision, linkFetch: fakeLinkFetch }).listen(0);
  await new Promise((r) => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
  c1 = (await req('POST', '/api/login', { username: 'stil1', password: 'stil-sifre-12345' })).cookie;
  c2 = (await req('POST', '/api/login', { username: 'stil2', password: 'stil-sifre-67890' })).cookie;
  if (pythonOk) { sample = path.join(tmp, 'ornek.mp4'); makeSample(sample); }
});
test.after(() => { server.close(); fs.rmSync(tmp, { recursive: true, force: true }); });

async function req(method, url, body, cookie) {
  body = withProfile(method, url, body);
  const res = await fetch(base + url, { method, headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const text = await res.text();
  let data; try { data = JSON.parse(text); } catch { data = text; }
  const sc = res.headers.get('set-cookie');
  return { status: res.status, data, cookie: sc && sc.split(';')[0] };
}
async function upload(buf, ext, cookie, consent = true) {
  const res = await fetch(base + '/api/styles/upload', { method: 'POST', headers: { 'Content-Type': 'application/octet-stream', 'X-File-Ext': ext, ...(consent ? { 'X-Consent': 'yes' } : {}), Cookie: cookie }, body: buf });
  return { status: res.status, data: await res.json() };
}
async function analyze(uploadId, cookie, extra = {}) {
  const start = await req('POST', '/api/styles/analyze', { uploadId, name: 'Test profili', consent: true, ...extra }, cookie);
  if (start.status !== 202) return start;
  for (let i = 0; i < 600; i++) {
    const j = await req('GET', `/api/styles/jobs/${start.data.jobId}`, null, cookie);
    if (['done', 'error', 'cancelled'].includes(j.data.status)) return { status: 200, data: j.data, jobId: start.data.jobId };
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error('analiz bitmedi');
}
const uploadsLeft = () => fs.readdirSync(styles.uploadsDir());

test('2. Onay kutusu işaretlenmeden yükleme ve analiz başlamaz', async () => {
  const r = await upload(Buffer.from('x'), 'mp4', c1, false);
  assert.strictEqual(r.status, 400);
  assert.match(r.data.error, /onay/i);
  const a = await req('POST', '/api/styles/analyze', { uploadId: 'abc', consent: false }, c1);
  assert.strictEqual(a.status, 400);
  assert.deepStrictEqual(uploadsLeft(), []);
});

test('7. Bozuk veya desteklenmeyen dosya analizden önce açık mesajla reddedilir', async () => {
  const avi = await upload(Buffer.from('RIFF....AVI '), 'avi', c1);
  assert.strictEqual(avi.status, 415);
  assert.match(avi.data.error, /mp4, mov ve webm/);
  const fake = await upload(Buffer.from('bu bir video değil, metin dosyası'), 'mp4', c1);
  assert.strictEqual(fake.status, 415);
  assert.match(fake.data.error, /uyuşmuyor/);
  // Geçerli mp4 başlığı + bozuk içerik
  const broken = Buffer.concat([Buffer.from([0, 0, 0, 0x18]), Buffer.from('ftypisom'), Buffer.alloc(4000, 7)]);
  const b = await upload(broken, 'mp4', c1);
  assert.strictEqual(b.status, 422);
  assert.match(b.data.error, /bozuk/);
  assert.strictEqual(b.data.detail, undefined, "teknik ayrıntı tarayıcıya gitmez");
  assert.deepStrictEqual(uploadsLeft(), [], 'reddedilen dosyalar silindi');
});

test('Boyut sınırı: 200 MB üstü reddedilir (sınır .env ile küçültülerek denenir), dosya kalmaz', async () => {
  assert.strictEqual(styles.MAX_BYTES ? styles.MAX_BYTES() : 200 * 1048576, 200 * 1048576, 'varsayılan 200 MB');
  const old = process.env.STYLE_MAX_MB;
  process.env.STYLE_MAX_MB = '0.001'; // ~1 KB
  try {
    const big = Buffer.concat([Buffer.from([0, 0, 0, 0x18]), Buffer.from('ftypisom'), Buffer.alloc(4000, 1)]);
    const r = await upload(big, 'mp4', c1);
    assert.strictEqual(r.status, 413);
    assert.match(r.data.error, /çok büyük/);
  } finally {
    if (old === undefined) delete process.env.STYLE_MAX_MB; else process.env.STYLE_MAX_MB = old;
  }
  assert.deepStrictEqual(uploadsLeft(), []);
});

test('1, 3, 6. Örnek videoyla analiz: metrikler ve 5 renk; video ve kareler silinir; profilde içerik yok', { skip: !pythonOk && 'Python/numpy yok' }, async () => {
  visionMode = 'ok';
  const up = await upload(fs.readFileSync(sample), 'mp4', c1);
  assert.strictEqual(up.status, 200, JSON.stringify(up.data));
  assert.ok(up.data.duration > 11 && up.data.duration < 13);
  const r = await analyze(up.data.uploadId, c1);
  assert.strictEqual(r.data.status, 'done', JSON.stringify(r.data));
  const p = r.data.result;
  // 1) metrikler: 3 sahne → 2 kesim, ortalama sahne ≈ 4 sn; ses var
  assert.strictEqual(p.palette.length, 5);
  p.palette.forEach((c) => assert.match(c, /^#[0-9a-f]{6}$/));
  assert.ok(p.metrics.cuts_per_minute >= 8 && p.metrics.cuts_per_minute <= 12, `kesim/dk ${p.metrics.cuts_per_minute}`);
  assert.ok(Math.abs(p.metrics.avg_shot_seconds - 4) < 1, `ortalama sahne ${p.metrics.avg_shot_seconds}`);
  assert.ok(['low', 'medium', 'high'].includes(p.metrics.motion_level));
  assert.ok(p.metrics.brightness > 0 && p.metrics.saturation > 0.3);
  assert.ok(typeof p.metrics.loudness_lufs === 'number' && p.metrics.loudness_lufs < 0, `LUFS ${p.metrics.loudness_lufs}`);
  assert.ok(typeof p.metrics.speech_ratio === 'number');
  assert.strictEqual(p.source.type, 'upload');
  // Görsel modele tek bir kontakt baskı (8 kare) gitti, yalnızca JSON alanları istendi
  const content = visionCalls.at(-1)[0].content;
  assert.strictEqual(content.filter((x) => x.type === 'image_url').length, 1);
  assert.match(content[0].text, /gerçek kişileri tanımlama/);
  // 3) yüklenen video ve geçici kareler silindi
  assert.deepStrictEqual(uploadsLeft(), [], 'data/uploads boş');
  // 6) profilde tırnak içi metin, kullanıcı adı, adres, marka işareti, görüntü verisi yok
  const json = JSON.stringify(p);
  assert.doesNotMatch(json, /MERHABA DÜNYA|@kanaladi|https?:\/\/ornek|™|base64|\.jpg|\.png/);
  assert.deepStrictEqual(Object.keys(p.style).sort(), ['art_style', 'character_style', 'composition', 'mood', 'motion_style']);
  assert.deepStrictEqual(p.excluded, ['gerçek kişi', 'marka', 'logo', 'altyazı metni', 'sahne içeriği']);
  // Kaydet ve 5) üretim akışında kullan
  const saved = await req('POST', '/api/styles', { draftId: p.id, name: 'Neşeli düz', style: { ...p.style, mood: 'Neşeli' }, texture: { grain: 0.4, vignette: 0.5 }, metrics: { cuts_per_minute: 999 } }, c1);
  assert.strictEqual(saved.status, 201);
  assert.strictEqual(saved.data.metrics.cuts_per_minute, p.metrics.cuts_per_minute, 'metrikler salt okunur');
  assert.strictEqual(saved.data.texture.grain, 0.4, 'doku düzenlenebilir');
  // Profile schema on disk: style_profiles/<user>/<id>.json
  const onDisk = JSON.parse(fs.readFileSync(path.join(process.env.STYLE_PROFILES_DIR, 'stil1', `${p.id}.json`), 'utf8'));
  for (const k of ['metrics', 'palette', 'texture', 'style', 'excluded', 'warnings', 'user_notes', 'source']) assert.ok(k in onDisk, `profil alanı: ${k}`);
  assert.strictEqual(onDisk.source.type, 'upload');
  assert.ok(Array.isArray(onDisk.palette) && Array.isArray(onDisk.excluded) && Array.isArray(onDisk.warnings));
  assert.strictEqual(typeof onDisk.user_notes, 'string');
  const list = await req('GET', '/api/styles', null, c1);
  assert.ok(list.data.profiles.some((x) => x.id === p.id && x.name === 'Neşeli düz'));
  assert.ok(list.data.profiles.some((x) => x.id === 'builtin-sade') && list.data.profiles.some((x) => x.id === 'builtin-sinematik'));

  const before = prompts.length;
  const job = await req('POST', '/api/videos', { topic: 'Renkler', duration: 15, audience: 'Yetişkin', styleProfileId: p.id }, c1);
  assert.strictEqual(job.status, 202);
  let v;
  for (let i = 0; i < 100 && !v; i++) {
    const j = await req('GET', `/api/jobs/${job.data.jobId}`, null, c1);
    if (j.data.awaitingLocations) await approveAll(req, j.data, c1);
    if (j.data.status === 'done') v = j.data.result;
    else if (j.data.status === 'error') throw new Error(j.data.error);
    else await new Promise((r) => setTimeout(r, 20));
  }
  const prompt = prompts.slice(before).join('\n');
  assert.match(prompt, /Stil profili \("Neşeli düz"\)/);
  assert.match(prompt, new RegExp(p.palette[0]));
  assert.match(prompt, /kopyalama/);
  assert.deepStrictEqual(v.script.plan.palette, p.palette, 'tasarım planı profilin paletinden');
  assert.strictEqual(v.design.style, 'sinematik', 'grenli/vinyetli profil sinematik motoru kullanır');
  assert.strictEqual(v.design.grain, 0.4);
  assert.strictEqual(v.design.vignette, 0.5);
  assert.deepStrictEqual(v.styleProfile, { id: p.id, name: 'Neşeli düz' }, 'profil adı videonun meta verisinde');
  const meta = JSON.parse(fs.readFileSync(path.join(process.env.OUT_DIR, 'stil1', v.projectId, 'video_v1.json'), 'utf8'));
  assert.strictEqual(meta.styleProfile.name, 'Neşeli düz');

  // 8) başka kullanıcı göremez, düzenleyemez, silemez, kullanamaz
  const other = await req('GET', '/api/styles', null, c2);
  assert.ok(!other.data.profiles.some((x) => x.id === p.id));
  assert.strictEqual((await req('GET', `/api/styles/${p.id}`, null, c2)).status, 404);
  assert.strictEqual((await req('PATCH', `/api/styles/${p.id}`, { name: 'x' }, c2)).status, 404);
  assert.strictEqual((await req('DELETE', `/api/styles/${p.id}`, null, c2)).status, 404);
  assert.strictEqual((await req('POST', '/api/videos', { topic: 'x', duration: 15, styleProfileId: p.id }, c2)).status, 400);
});

test('4. Görsel model kapalıyken analiz metriklerle tamamlanır ve uyarı verir', { skip: !pythonOk && 'Python/numpy yok' }, async () => {
  visionMode = 'off';
  const up = await upload(fs.readFileSync(sample), 'mp4', c1);
  const r = await analyze(up.data.uploadId, c1);
  assert.strictEqual(r.data.status, 'done');
  assert.ok(r.data.result.warnings.some((w) => /Görsel açıklama alınamadı/.test(w)));
  assert.ok(r.data.result.metrics.cuts_per_minute > 0);
  assert.strictEqual(r.data.result.style.art_style, '');
  assert.deepStrictEqual(uploadsLeft(), []);
  // Geçersiz JSON bir kez yeniden istenir
  visionMode = 'bad-then-ok';
  visionCalls.length = 0;
  const up2 = await upload(fs.readFileSync(sample), 'mp4', c1);
  const r2 = await analyze(up2.data.uploadId, c1);
  assert.strictEqual(visionCalls.length, 2);
  assert.strictEqual(r2.data.result.style.mood, 'Enerjik ve neşeli');
  visionMode = 'ok';
});

test('Videoyu sakla: yalnızca kullanıcının arşivine taşınır; vazgeçilirse silinir; profil silinince arşiv de silinir', { skip: !pythonOk && 'Python/numpy yok' }, async () => {
  const up = await upload(fs.readFileSync(sample), 'mp4', c1);
  const r = await analyze(up.data.uploadId, c1, { keepVideo: true });
  assert.strictEqual(r.data.result.kept, true);
  const saved = await req('POST', '/api/styles', { draftId: r.data.result.id, name: 'Arşivli' }, c1);
  assert.strictEqual(saved.data.archived, true);
  const arch = path.join(styles.stylesDir('stil1'), 'archive');
  assert.deepStrictEqual(fs.readdirSync(arch), [`${saved.data.id}.mp4`]);
  assert.deepStrictEqual(uploadsLeft(), []);
  assert.ok(!JSON.stringify(saved.data).includes('archive_file'), 'dosya yolu arayüze gönderilmez');
  await req('DELETE', `/api/styles/${saved.data.id}`, null, c1);
  assert.deepStrictEqual(fs.readdirSync(arch), []);
  // Vazgeç: bekleyen saklama dosyası silinir
  const up2 = await upload(fs.readFileSync(sample), 'mp4', c1);
  const r2 = await analyze(up2.data.uploadId, c1, { keepVideo: true });
  assert.strictEqual(uploadsLeft().length, 1);
  assert.strictEqual((await req('DELETE', `/api/styles/drafts/${r2.data.result.id}`, null, c1)).status, 200);
  assert.deepStrictEqual(uploadsLeft(), []);
});

test('Aynı anda tek analiz; iptal ve 5 dk zaman aşımı geçici dosyaları siler', { skip: !pythonOk && 'Python/numpy yok' }, async () => {
  const a = await upload(fs.readFileSync(sample), 'mp4', c1);
  const b = await upload(fs.readFileSync(sample), 'mp4', c1);
  const s1 = await req('POST', '/api/styles/analyze', { uploadId: a.data.uploadId, consent: true }, c1);
  assert.strictEqual(s1.status, 202);
  const s2 = await req('POST', '/api/styles/analyze', { uploadId: b.data.uploadId, consent: true }, c1);
  assert.strictEqual(s2.status, 409);
  const c = await req('POST', `/api/styles/jobs/${s1.data.jobId}/cancel`, {}, c1);
  assert.strictEqual(c.status, 200);
  assert.strictEqual((await req('GET', `/api/styles/jobs/${s1.data.jobId}`, null, c1)).data.status, 'cancelled');
  assert.deepStrictEqual(uploadsLeft(), [`${b.data.uploadId}.bin`], 'iptal edilen işin dosyası ve kareleri silindi');
  process.env.STYLE_TIMEOUT_MS = '30';
  const r = await analyze(b.data.uploadId, c1);
  delete process.env.STYLE_TIMEOUT_MS;
  assert.strictEqual(r.data.status, 'error');
  assert.match(r.data.error, /5 dakikayı aştı/);
  await new Promise((res) => setTimeout(res, 300));
  assert.deepStrictEqual(uploadsLeft(), []);
});

test('9, 10. Link: geçersiz URL ve izinsiz alan adı reddedilir; yalnızca metadata alınır, dosya oluşmaz', async () => {
  const noConsent = await req('POST', '/api/styles/link-meta', { url: 'https://youtu.be/abc' }, c1);
  assert.strictEqual(noConsent.status, 400);
  for (const url of ['bu bir link değil', 'ftp://youtube.com/x', 'javascript:alert(1)']) {
    const r = await req('POST', '/api/styles/link-meta', { url, consent: true }, c1);
    assert.strictEqual(r.status, 400, url);
    assert.match(r.data.error, /Geçersiz bağlantı/);
  }
  for (const url of ['https://vimeo.com/123', 'https://youtube.com.kotu-site.com/watch?v=1', 'https://notyoutube.com/x']) {
    const r = await req('POST', '/api/styles/link-meta', { url, consent: true }, c1);
    assert.strictEqual(r.status, 400, url);
    assert.match(r.data.error, /izin verilmiyor/);
  }
  const calls = linkFetchCalls;
  const ok = await req('POST', '/api/styles/link-meta', { url: 'https://www.youtube.com/watch?v=abc', consent: true }, c1);
  assert.strictEqual(ok.status, 200);
  assert.strictEqual(ok.data.title, 'Örnek video başlığı');
  assert.strictEqual(ok.data.thumbnail_url, 'https://i.ytimg.com/vi/x/hq.jpg');
  assert.strictEqual(linkFetchCalls, calls + 1);
  const fail = await req('POST', '/api/styles/link-meta', { url: 'https://youtu.be/kaldirilmis', consent: true }, c1);
  assert.strictEqual(fail.status, 502);
  assert.match(fail.data.error, /elle/);
  // Metadata alınamasa da başlık elle yazılarak kayıt oluşturulur; metrikler boş, kaynak "yalnızca bilgi"
  const saved = await req('POST', '/api/styles', { consent: true, name: 'Link profili', source: { type: 'link', url: 'https://youtu.be/kaldirilmis', title: 'Elle yazılan başlık' }, style: { mood: 'Sakin' } }, c1);
  assert.strictEqual(saved.status, 201);
  assert.strictEqual(saved.data.source.type, 'link');
  assert.match(saved.data.source.note, /yalnızca bilgi/);
  assert.ok(Object.values(saved.data.metrics).every((x) => x === null));
  const bad = await req('POST', '/api/styles', { consent: true, name: 'x', source: { type: 'link', url: 'https://vimeo.com/1', title: 't' } }, c1);
  assert.strictEqual(bad.status, 400);
  // 10) data/uploads altında hiçbir video dosyası yok
  assert.deepStrictEqual(uploadsLeft(), []);
});

test('Yerleşik profiller düzenlenemez/silinemez, kopyalanabilir; kopya düzenlenir', async () => {
  assert.strictEqual((await req('PATCH', '/api/styles/builtin-sade', { name: 'x' }, c1)).status, 403);
  assert.strictEqual((await req('DELETE', '/api/styles/builtin-sinematik', null, c1)).status, 403);
  const cp = await req('POST', '/api/styles/builtin-sinematik/copy', {}, c1);
  assert.strictEqual(cp.status, 201);
  assert.strictEqual(cp.data.base, 'sinematik');
  const ed = await req('PATCH', `/api/styles/${cp.data.id}`, { name: 'Benim sinematiğim', user_notes: 'not' }, c1);
  assert.strictEqual(ed.data.name, 'Benim sinematiğim');
  assert.strictEqual(ed.data.user_notes, 'not');
  // Yerleşik "Sade" profiliyle üretim eski Sade akışıyla aynıdır (palet konudan seçilir)
  const before = prompts.length;
  const j = await req('POST', '/api/videos', { topic: 'Deniz', duration: 15, styleProfileId: 'builtin-sade' }, c1);
  assert.strictEqual(j.status, 202);
  await new Promise((r) => setTimeout(r, 200));
  assert.doesNotMatch(prompts.slice(before).join('\n'), /Stil profili/);
});
