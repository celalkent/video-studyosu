// Sunucu uçları: sahte LLM ve sahte render ile hızlı test.
const { LOC, approveAll, withProfile } = require('./helpers/fixtures');
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'panel-test-'));
process.env.USERS_FILE = path.join(tmp, 'users.json');
process.env.OUT_DIR = path.join(tmp, 'out');
process.env.SESSION_SECRET = 'test-secret';

const users = require('../src/users');
const { createApp } = require('../server');

users.addUser('tester', 'dogru-sifre-123');

const prompts = [];
function fakeChat(msgs) {
  // cümle yapısı düzeltme isteği (src/script.js repairSentences): bu testler onu ölçmüyor
  if (msgs[0].content.startsWith('Sen eğitici video senaryolarının seslendirme metnini düzelten')) return Promise.resolve('{"fixes": []}');
  // yazım/anlam denetimi (src/narrationReview.js): bu testler onu ölçmüyor; sorun yok
  if (msgs[0].content.includes('yazım ve anlam denetçisisin')) return Promise.resolve('{"scenes": []}');
  prompts.push(msgs[0].content);
  if (msgs[0].content.includes('konu planlayan')) {
    return Promise.resolve(JSON.stringify({ summary: 'Mıknatısların nasıl çalıştığını anlatan kısa bir video.', points: ['Kutuplar vardır.', 'Zıt kutuplar çeker.', 'Pusula böyle çalışır.'] }));
  }
  const dur = Number(msgs[0].content.match(/tam olarak (\d+) saniye/)[1]);
  const isRevision = msgs[1].content.includes('Değişiklik isteği');
  const palette = isRevision ? ['#1d4ed8', '#93c5fd', '#e0f2fe'] : ['#f4a261', '#e9c46a', '#fff1e0'];
  const n = Math.round(dur / 5);
  return Promise.resolve(
    JSON.stringify({
      scope: isRevision ? 'tasarim' : undefined,
      title: 'Test',
      plan: { mood: 'sıcak', palette, characters: ['anne', 'çocuk'], background: 'ic-mekan' },
      scenes: Array.from({ length: n }, (_, i) => ({ seconds: 5, location: LOC(i), narration: `Bu, videonun ${i + 1}. sahnesidir.`, motion: 'zoom-in', character_pose: 'talk' })),
    }),
  );
}
const progressSeen = [];
async function fakeRender(script, file, hooks = {}) {
  hooks.onStart?.();
  hooks.onProgress?.(0.5);
  progressSeen.push(0.5);
  await new Promise((r) => setTimeout(r, 50));
  fs.writeFileSync(file, 'fake-mp4');
}

// Sahte ses: ağ yok. Sahne süreleri aynen kalır; render'a giden ses bilgisi kaydedilir.
const audioCalls = [];
async function fakeAudio(script, design) {
  audioCalls.push({ script, design });
  return {
    scenes: script.scenes,
    audio: design.narration ? { provider: 'edge', voice: 'tr-TR-EmelNeural', rate: 1, narration: null, sfx: [], credit: null } : null,
    warnings: [],
  };
}

let server, base;
test.before(async () => {
  server = createApp({ chat: fakeChat, renderVideo: fakeRender, buildAudio: fakeAudio }).listen(0);
  await new Promise((r) => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
});
test.after(() => {
  server.close();
  fs.rmSync(tmp, { recursive: true, force: true });
});

async function req(method, url, body, cookie) {
  body = withProfile(method, url, body);
  const res = await fetch(base + url, {
    method,
    headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const setCookie = res.headers.get('set-cookie');
  let data = null;
  const text = await res.text();
  try { data = JSON.parse(text); } catch { data = text; }
  return { status: res.status, data, cookie: setCookie && setCookie.split(';')[0], headers: res.headers };
}

test('Oturum açmadan API erişimi reddedilir', async () => {
  assert.strictEqual((await req('GET', '/api/me')).status, 401);
  assert.strictEqual((await req('POST', '/api/videos', { topic: 'x', duration: 15 })).status, 401);
});

test('Yanlış şifreyle giriş reddedilir', async () => {
  const r = await req('POST', '/api/login', { username: 'tester', password: 'yanlis' });
  assert.strictEqual(r.status, 401);
  assert.strictEqual(r.cookie, null);
  assert.strictEqual((await req('POST', '/api/login', { username: 'yok', password: 'yanlis' })).status, 401);
});

test('Konu en fazla 300 karakter: 301 karakter reddedilir, 300 kabul edilir', async () => {
  users.addUser('uzunkonu', 'uzun-sifre-12345');
  const l = await req('POST', '/api/login', { username: 'uzunkonu', password: 'uzun-sifre-12345' });
  const bad = await req('POST', '/api/videos', { topic: 'a'.repeat(301), duration: 15 }, l.cookie);
  assert.strictEqual(bad.status, 400);
  assert.match(bad.data.error, /300/);
  const ok = await req('POST', '/api/videos', { topic: 'a'.repeat(300), duration: 15 }, l.cookie);
  assert.strictEqual(ok.status, 202);
});

// İş başlatır ve bitene kadar durumunu sorar.
async function runJob(url, body, cookie) {
  const start = await req('POST', url, body, cookie);
  if (start.status !== 202) return start;
  const statuses = new Set();
  for (let i = 0; i < 200; i++) {
    const j = await req('GET', `/api/jobs/${start.data.jobId}`, null, cookie);
    if (j.data.awaitingLocations) await approveAll(req, j.data, cookie);
    statuses.add(j.data.status);
    if (j.data.status === 'done') return { status: 200, data: j.data.result, start, statuses };
    if (j.data.status === 'error') return { status: 500, data: j.data, start, statuses };
    await new Promise((r) => setTimeout(r, 10));
  }
  throw new Error('iş bitmedi');
}

test('Akış: giriş, kitle seçmeden üretim (Herkes), düzeltme ile v2, v1 durur, geçmiş kalıcı, dakikada 3 istek', async () => {
  const login = await req('POST', '/api/login', { username: 'tester', password: 'dogru-sifre-123' });
  assert.strictEqual(login.status, 200);
  const c = login.cookie;
  assert.match(login.headers.get('set-cookie'), /HttpOnly/i);

  const v1 = await runJob('/api/videos', { topic: 'Gökyüzü neden mavi?', duration: 30 }, c);
  assert.strictEqual(v1.status, 200, JSON.stringify(v1.data));
  assert.strictEqual(v1.start.data.audience, 'Herkes');
  assert.strictEqual(v1.data.audience, 'Herkes');
  assert.match(prompts.at(-1), /Hedef kitle: Herkes/);
  assert.strictEqual(v1.data.script.scenes.reduce((a, b) => a + b.seconds, 0), 30);
  assert.strictEqual(v1.data.fileName, 'video_v1.mp4');
  assert.ok(progressSeen.length > 0, 'render ilerlemesi bildirilmeli');

  // aynı proje için eşzamanlı ikinci değişiklik reddedilir
  const r2 = await req('POST', `/api/videos/${v1.data.projectId}/revisions`, { request: 'arka planı mavi yap' }, c);
  assert.strictEqual(r2.status, 202);
  const busy = await req('POST', `/api/videos/${v1.data.projectId}/revisions`, { request: 'başka' }, c);
  assert.strictEqual(busy.status, 409);
  let v2;
  for (;;) {
    const j = await req('GET', `/api/jobs/${r2.data.jobId}`, null, c);
    if (j.data.awaitingLocations) await approveAll(req, j.data, c);
    if (j.data.status === 'done') { v2 = j.data.result; break; }
    assert.notStrictEqual(j.data.status, 'error');
    await new Promise((r) => setTimeout(r, 10));
  }
  assert.strictEqual(v2.version, 2);
  assert.strictEqual(v2.request, 'arka planı mavi yap');
  assert.strictEqual(v2.script.plan.palette[0], '#1d4ed8');
  assert.strictEqual(v2.script.scenes[0].text, 'Bu, videonun 1. sahnesidir.');

  const dir = path.join(process.env.OUT_DIR, 'tester', v1.data.projectId);
  assert.ok(fs.existsSync(path.join(dir, 'video_v1.mp4')), 'v1 silinmemeli');
  assert.ok(fs.existsSync(path.join(dir, 'video_v2.mp4')));
  assert.ok(fs.existsSync(path.join(dir, 'project.json')));
  assert.strictEqual((await req('GET', v1.data.videoUrl, null, c)).status, 200);
  assert.strictEqual((await req('GET', v1.data.videoUrl)).status, 401);

  // Geçmiş: sunucu yeniden başlamış gibi yeni bir uygulama ve yeni oturum
  const app2 = createApp({ chat: fakeChat, renderVideo: fakeRender, buildAudio: fakeAudio }).listen(0);
  await new Promise((r) => app2.once('listening', r));
  const base2 = `http://127.0.0.1:${app2.address().port}`;
  try {
    const l2 = await fetch(base2 + '/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: 'tester', password: 'dogru-sifre-123' }) });
    const c2 = l2.headers.get('set-cookie').split(';')[0];
    const hist = await (await fetch(base2 + '/api/videos', { headers: { Cookie: c2 } })).json();
    assert.strictEqual(hist.projects.length, 1);
    assert.deepStrictEqual(hist.projects[0].versions.map((v) => v.version), [1, 2]);
    assert.strictEqual(hist.projects[0].topic, 'Gökyüzü neden mavi?');
    assert.strictEqual((await fetch(base2 + v1.data.videoUrl, { headers: { Cookie: c2 } })).status, 200);
  } finally {
    app2.close();
  }

  // Geçersiz proje kimliği (klasör dışına çıkma denemesi) reddedilir
  assert.strictEqual((await req('GET', '/api/videos/..%2F..%2Fdata/v/1', null, c)).status, 404);

  const third = await runJob('/api/videos', { topic: 'x', audience: 'Çocuk', duration: 15 }, c);
  assert.strictEqual(third.status, 200);
  assert.strictEqual(third.data.audience, 'Çocuk');
  const fourth = await req('POST', '/api/videos', { topic: 'x', duration: 15 }, c);
  assert.strictEqual(fourth.status, 429);
});

test('Başka kullanıcının videosuna ve işine erişilemez', async () => {
  users.addUser('baskasi', 'baska-sifre-123');
  const a = await req('POST', '/api/login', { username: 'tester', password: 'dogru-sifre-123' });
  const b = await req('POST', '/api/login', { username: 'baskasi', password: 'baska-sifre-123' });
  const hist = await req('GET', '/api/videos', null, a.cookie);
  const v = hist.data.projects[0].versions[0];
  assert.strictEqual((await req('GET', v.videoUrl, null, b.cookie)).status, 404);
  assert.strictEqual((await req('GET', '/api/videos', null, b.cookie)).data.projects.length, 0);
});

test('API: Çocuk + Sinematik isteği Sade olarak üretilir; tasarım ve seslendirme sürüm dosyasına yazılır', async () => {
  users.addUser('kidtest', 'kid-sifre-1234');
  const l = await req('POST', '/api/login', { username: 'kidtest', password: 'kid-sifre-1234' });
  const r = await runJob('/api/videos', { topic: 'Kelebekler', audience: 'Çocuk', style: 'sinematik', format: 'yatay', secondLine: true, uiDetails: true, duration: 15 }, l.cookie);
  assert.strictEqual(r.status, 200, JSON.stringify(r.data));
  assert.strictEqual(r.start.data.design.style, 'sade');
  assert.strictEqual(r.data.design.style, 'sade');
  assert.strictEqual(r.data.design.format, 'yatay');
  assert.strictEqual(r.data.design.secondLine, false);
  assert.strictEqual(r.data.design.uiDetails, false);
  const file = path.join(process.env.OUT_DIR, 'kidtest', r.data.projectId, 'video_v1.json');
  const saved = JSON.parse(fs.readFileSync(file, 'utf8'));
  assert.strictEqual(saved.design.format, 'yatay');
  assert.strictEqual(saved.narration.segments.length, saved.script.scenes.length);
  assert.strictEqual(saved.narration.totalSeconds, 15);
});

test('Konu detaylandırma: kısa konu ana noktalara açılır; onaylanan kapsam senaryoya gider ve projede saklanır', async () => {
  users.addUser('brieftest', 'brief-sifre-1234');
  const l = await req('POST', '/api/login', { username: 'brieftest', password: 'brief-sifre-1234' });
  assert.strictEqual((await req('POST', '/api/topics/expand', { topic: '' }, l.cookie)).status, 400);
  const r = await req('POST', '/api/topics/expand', { topic: 'Mıknatıslar' }, l.cookie);
  assert.strictEqual(r.status, 200, JSON.stringify(r.data));
  assert.strictEqual(r.data.brief.points.length, 3);
  assert.match(r.data.text, /^Mıknatısların .*\n- Kutuplar vardır\./);
  const brief = r.data.text + '\n- Kullanıcının eklediği nokta.';
  const before = prompts.length;
  const v = await runJob('/api/videos', { topic: 'Mıknatıslar', brief, duration: 15 }, l.cookie);
  assert.strictEqual(v.status, 200, JSON.stringify(v.data));
  const userMsg = prompts.slice(before).length; // sistem talimatı kaydedildi
  assert.ok(userMsg > 0);
  const hist = await req('GET', '/api/videos', null, l.cookie);
  assert.strictEqual(hist.data.projects[0].brief, brief);
  // çok uzun kapsam reddedilir
  const long = await req('POST', '/api/videos', { topic: 'x', brief: 'a'.repeat(2001), duration: 15 }, l.cookie);
  assert.strictEqual(long.status, 400);
});

test('Silme: video ve tüm sürümleri silinir; başkasının videosu silinemez', async () => {
  users.addUser('deltest', 'del-sifre-12345');
  users.addUser('deltest2', 'del-sifre-12345');
  const a = await req('POST', '/api/login', { username: 'deltest', password: 'del-sifre-12345' });
  const b = await req('POST', '/api/login', { username: 'deltest2', password: 'del-sifre-12345' });
  const v = await runJob('/api/videos', { topic: 'Silinecek', duration: 15 }, a.cookie);
  const id = v.data.projectId;
  const dir = path.join(process.env.OUT_DIR, 'deltest', id);
  assert.ok(fs.existsSync(path.join(dir, 'video_v1.mp4')));
  assert.strictEqual((await req('DELETE', `/api/videos/${id}`, null, b.cookie)).status, 404, 'başka kullanıcı silemez');
  assert.strictEqual((await req('DELETE', '/api/videos/../../x', null, a.cookie)).status, 404);
  assert.strictEqual((await req('DELETE', `/api/videos/${id}`, null, '')).status, 401);
  const del = await req('DELETE', `/api/videos/${id}`, null, a.cookie);
  assert.strictEqual(del.status, 200);
  assert.ok(!fs.existsSync(dir), 'klasör silinmeli');
  assert.strictEqual((await req('GET', '/api/videos', null, a.cookie)).data.projects.length, 0);
  assert.strictEqual((await req('GET', `/api/videos/${id}/v/1`, null, a.cookie)).status, 404);
  assert.strictEqual((await req('DELETE', `/api/videos/${id}`, null, a.cookie)).status, 404);
});

test('Ses komutları: "sesi kapat" yapay zekâya gitmez; senaryo ve görünüm aynen kalır, yalnızca ses değişir', async () => {
  users.addUser('sestest', 'ses-sifre-12345');
  const l = await req('POST', '/api/login', { username: 'sestest', password: 'ses-sifre-12345' });
  const st = await req('GET', '/api/audio/status', null, l.cookie);
  assert.strictEqual(st.status, 200);
  // No secret reaches the browser: no key fields, no key-shaped strings, no value of any *_KEY variable
  // (setting names such as "AZURE_SPEECH_KEY" may appear in help text; their values never do)
  const body = JSON.stringify(st.data);
  assert.ok(!/"(api_?)?key"\s*:|nvapi-|sk_[A-Za-z0-9]{8,}/i.test(body), 'anahtar gönderilmemeli');
  for (const [k, v] of Object.entries(process.env)) if (/_KEY$/.test(k) && v && v.length >= 6) assert.ok(!body.includes(v), `${k} değeri gönderilmemeli`);
  assert.strictEqual((await req('GET', '/api/audio/status', null, '')).status, 401);
  const v1 = await runJob('/api/videos', { topic: 'Sesli deneme', duration: 15 }, l.cookie);
  assert.strictEqual(v1.data.design.narration, true);
  assert.strictEqual(v1.data.design.sfx, true);
  assert.strictEqual(v1.data.audio.narration, true);
  const id = v1.data.projectId;
  const before = prompts.length;
  const v2 = await runJob(`/api/videos/${id}/revisions`, { request: 'Sesi kapat, efektleri kaldır' }, l.cookie);
  assert.strictEqual(v2.status, 200, JSON.stringify(v2.data));
  assert.strictEqual(prompts.length, before, 'yapay zekâ çağrılmamalı');
  assert.strictEqual(v2.data.scope, 'ses');
  assert.strictEqual(v2.data.design.narration, false);
  assert.strictEqual(v2.data.design.sfx, false);
  assert.deepStrictEqual(v2.data.script, v1.data.script, 'senaryo aynı');
  const { narration, sfx, voice, ...look2 } = v2.data.design;
  const { narration: a, sfx: b, voice: c, ...look1 } = v1.data.design;
  assert.deepStrictEqual(look2, look1, 'görünüm aynı');
  const v3 = await runJob(`/api/videos/${id}/revisions`, { request: 'Anlatıcıyı değiştir' }, l.cookie);
  assert.strictEqual(v3.data.design.narration, true);
  assert.ok(['kadin', 'erkek'].includes(v3.data.design.voice));
  // Karma istek: yapay zekâ çalışır, ses ayarı yine uygulanır (dakikada 3 istek sınırı için ikinci kullanıcı)
  users.addUser('sestest2', 'ses-sifre-12345');
  const l2 = await req('POST', '/api/login', { username: 'sestest2', password: 'ses-sifre-12345' });
  const w1 = await runJob('/api/videos', { topic: 'Karma', duration: 15 }, l2.cookie);
  const v4 = await runJob(`/api/videos/${w1.data.projectId}/revisions`, { request: 'arka planı mavi yap, sesi kapat' }, l2.cookie);
  assert.ok(prompts.length > before);
  assert.strictEqual(v4.data.design.narration, false);
  // Yeni video: seslendirme kapalı seçilebilir
  const v5 = await runJob('/api/videos', { topic: 'Sessiz deneme', duration: 15, narration: false, sfx: false }, l2.cookie);
  assert.strictEqual(v5.data.design.narration, false);
  assert.strictEqual(v5.data.audio, null);
});

test('İptal: hazırlanan iş iptal edilir, yarım dosyalar silinir; biten iş iptal edilemez', async () => {
  users.addUser('iptaltest', 'iptal-sifre-12345');
  const l = await req('POST', '/api/login', { username: 'iptaltest', password: 'iptal-sifre-12345' });
  const start = await req('POST', '/api/videos', { topic: 'İptal denemesi', duration: 15 }, l.cookie);
  assert.strictEqual(start.status, 202);
  const c = await req('POST', `/api/jobs/${start.data.jobId}/cancel`, {}, l.cookie);
  assert.strictEqual(c.status, 200);
  await new Promise((r) => setTimeout(r, 400)); // arka plandaki iş kendi denetim noktasına ulaşsın
  const j = await req('GET', `/api/jobs/${start.data.jobId}`, null, l.cookie);
  assert.strictEqual(j.data.status, 'cancelled');
  assert.ok(!fs.existsSync(path.join(process.env.OUT_DIR, 'iptaltest', start.data.projectId)), 'proje klasörü silindi');
  const list = await req('GET', '/api/videos', null, l.cookie);
  assert.strictEqual(list.data.projects.length, 0);
  // Başkasının işi iptal edilemez; biten iş 409
  const done = await runJob('/api/videos', { topic: 'Biten iş', duration: 15 }, l.cookie);
  assert.strictEqual((await req('POST', `/api/jobs/${done.start.data.jobId}/cancel`, {}, l.cookie)).status, 409);
  users.addUser('yabanci', 'yabanci-sifre-123');
  const l2 = await req('POST', '/api/login', { username: 'yabanci', password: 'yabanci-sifre-123' });
  assert.strictEqual((await req('POST', `/api/jobs/${done.start.data.jobId}/cancel`, {}, l2.cookie)).status, 404);
});
