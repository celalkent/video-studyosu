// Studio endpoints used by the new React panel: storyboard edits, scene suggestion, scene thumbnails,
// voice sample, square format and speech rate. Offline: fake LLM, render, still and TTS.
const { LOC, approveAll, withProfile } = require('./helpers/fixtures');
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'studio-api-test-'));
process.env.USERS_FILE = path.join(tmp, 'users.json');
process.env.OUT_DIR = path.join(tmp, 'out');
process.env.SESSION_SECRET = 'test-secret';
// A real key in .env must not leak in: the sample test expects ElevenLabs to be unavailable (dotenv keeps this value)
process.env.ELEVENLABS_API_KEY = '';

const users = require('../src/users');
const { normalizeDesign } = require('../remotion/theme');
const { compositionId } = require('../src/render');
const { createApp } = require('../server');

const SCENES = ['Gökyüzü gündüz mavi görünür.', 'Güneş ışığı havada her yöne saçılır.', 'Mavi ışık en çok saçılan renktir.'];
const chatCalls = [];
async function fakeChat(msgs) {
  chatCalls.push(msgs);
  if (msgs[0].content.includes('Yalnızca o sahne için')) return JSON.stringify({ narration: 'Işık, havadaki küçük parçacıklara çarpıp dağılır.', note: 'saçılma' });
  return JSON.stringify({ title: 'Gökyüzü', plan: { mood: 'merak', palette: ['#2b4c7e', '#6fb1fc', '#f2c14e'], characters: ['öğretmen'], background: 'gokyuzu' },
    scenes: SCENES.map((t, i) => ({ seconds: 5, location: LOC(i), narration: t, motion: 'zoom-in', character_pose: 'talk' })) });
}
const rendered = [];
async function fakeRender(script, file) { rendered.push(script); fs.writeFileSync(file, 'mp4'); }
async function fakeAudio(script) { return { scenes: script.scenes, audio: null, warnings: [] }; }
const stills = [];
async function fakeStill(script, frame, file) { stills.push(frame); fs.writeFileSync(file, Buffer.from([0xff, 0xd8, 0xff, 0xd9])); }
const sampleFile = path.join(tmp, 'ornek.mp3');
fs.writeFileSync(sampleFile, 'ID3');
const samples = [];
async function fakeNarrate(text, voice, opts) { samples.push({ text, voice, rate: opts.rate }); return { file: sampleFile }; }

let server, base, cookie, project;
test.before(async () => {
  server = createApp({ chat: fakeChat, renderVideo: fakeRender, buildAudio: fakeAudio, renderStill: fakeStill, narrate: fakeNarrate }).listen(0);
  await new Promise((r) => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
  users.addUser('studyo', 'studyo-sifre-123');
  cookie = (await req('POST', '/api/login', { username: 'studyo', password: 'studyo-sifre-123' })).cookie;
});
test.after(() => { server.close(); fs.rmSync(tmp, { recursive: true, force: true }); });

async function req(method, url, body, c = cookie) {
  body = withProfile(method, url, body);
  const res = await fetch(base + url, { method, headers: { 'Content-Type': 'application/json', ...(c ? { Cookie: c } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const type = res.headers.get('content-type') || '';
  const data = type.includes('json') ? await res.json() : Buffer.from(await res.arrayBuffer());
  const sc = res.headers.get('set-cookie');
  return { status: res.status, data, type, cookie: sc && sc.split(';')[0] };
}
async function job(url, body) {
  const start = await req('POST', url, body);
  if (start.status !== 202) return start;
  for (let i = 0; i < 200; i++) {
    const j = await req('GET', `/api/jobs/${start.data.jobId}`);
    if (j.data.awaitingLocations) await approveAll(req, j.data, undefined);
    if (j.data.status === 'done') return { status: 200, data: j.data.result };
    if (j.data.status === 'error') return { status: 500, data: j.data };
    await new Promise((r) => setTimeout(r, 20));
  }
  throw new Error('iş bitmedi');
}

test('Kare format (1:1) ve konuşma hızı kabul edilir; sürümde zaman çizelgesi döner', async () => {
  assert.strictEqual(normalizeDesign({ format: 'kare' }).format, 'kare');
  assert.strictEqual(normalizeDesign({ format: 'kare' }, 'Çocuk').format, 'kare');
  assert.strictEqual(normalizeDesign({ speechRate: 2 }).speechRate, 1.2);
  assert.strictEqual(normalizeDesign({}).speechRate, 1);
  assert.strictEqual(compositionId('kare'), 'EduVideoSquare');
  const v = await job('/api/videos', { topic: 'Gökyüzü neden mavi?', duration: 15, format: 'kare', speechRate: 0.9 });
  assert.strictEqual(v.status, 200, JSON.stringify(v.data));
  assert.strictEqual(v.data.design.format, 'kare');
  assert.strictEqual(v.data.design.speechRate, 0.9);
  assert.ok(v.data.timing && v.data.timing.scenes.length === 3, 'timing sürüm görünümünde');
  project = v.data;
});

test('Storyboard: metin düzenleme ve sıralama yeni sürüm olur; geçersiz metin ve değişiklik yoksa reddedilir', async () => {
  const sc = project.script.scenes;
  const same = await req('POST', `/api/videos/${project.projectId}/storyboard`, { scenes: sc });
  assert.strictEqual(same.status, 400);
  assert.match(same.data.error, /değişiklik yok/);
  const bad = await req('POST', `/api/videos/${project.projectId}/storyboard`, { scenes: [{ ...sc[0], text: 'yarım' }, sc[1], sc[2]] });
  assert.strictEqual(bad.status, 400);
  assert.match(bad.data.error, /tam bir cümle/);
  const edited = [sc[2], { ...sc[0], text: 'Gündüz gökyüzü masmavi görünür, peki neden?', pose: 'gesture' }, sc[1]];
  const v2 = await job(`/api/videos/${project.projectId}/storyboard`, { scenes: edited });
  assert.strictEqual(v2.status, 200, JSON.stringify(v2.data));
  assert.strictEqual(v2.data.version, 2);
  assert.deepStrictEqual(v2.data.script.scenes.map((s) => s.text), [SCENES[2], 'Gündüz gökyüzü masmavi görünür, peki neden?', SCENES[1]]);
  assert.strictEqual(v2.data.script.scenes[1].pose, 'gesture');
  assert.strictEqual(v2.data.request, 'Storyboard düzenlendi');
  assert.strictEqual(v2.data.script.scenes.reduce((a, s) => a + s.seconds, 0), 15, 'süre korunur');
  project = v2.data;
});

test('Sahne önerisi: yapay zekâ yalnızca o sahneyi yazar; render yok', async () => {
  const before = rendered.length;
  const r = await req('POST', `/api/videos/${project.projectId}/scenes/1/suggest`, { hint: 'daha basit anlat' });
  assert.strictEqual(r.status, 200, JSON.stringify(r.data));
  assert.strictEqual(r.data.text, 'Işık, havadaki küçük parçacıklara çarpıp dağılır.');
  assert.match(chatCalls.at(-1)[1].content, /Yeniden yazılacak sahne: 2/);
  assert.match(chatCalls.at(-1)[1].content, /daha basit anlat/);
  assert.strictEqual(rendered.length, before);
  assert.strictEqual((await req('POST', `/api/videos/${project.projectId}/scenes/9/suggest`, {})).status, 400);
});

test('Sahne küçük resmi sahnenin ortasından çizilir ve diskte önbelleklenir; başkası göremez', async () => {
  const url = `/api/videos/${project.projectId}/v/${project.version}/scenes/0/thumb`;
  const a = await req('GET', url);
  assert.strictEqual(a.status, 200);
  assert.match(a.type, /image\/jpeg/);
  const sc = project.timing.scenes[0];
  assert.strictEqual(stills[0], (sc.startFrame + sc.endFrame) / 2);
  await req('GET', url);
  assert.strictEqual(stills.length, 1, 'ikinci istekte yeniden çizilmez');
  assert.strictEqual((await req('GET', `/api/videos/${project.projectId}/v/${project.version}/scenes/7/thumb`)).status, 404);
  users.addUser('baska', 'baska-sifre-123');
  const other = (await req('POST', '/api/login', { username: 'baska', password: 'baska-sifre-123' }, null)).cookie;
  assert.strictEqual((await req('GET', url, null, other)).status, 404);
});

test('Ses örneği: seçilen kitle sesi ve hızla okutulur', async (t) => {
  // The sample route only speaks with a provider the server reports as available. For edge that means
  // Python with the edge-tts package; on a machine without it the route rightly answers 400, so skip.
  const edge = (await require('../server/audio').providerStatus()).find((p) => p.id === 'edge');
  if (!edge || !edge.available) {
    t.skip(`edge-tts kullanılamıyor, ses örneği testi atlandı: ${edge ? edge.reason : 'edge sağlayıcısı tanımlı değil.'}`);
    return;
  }
  const r = await req('POST', '/api/audio/sample', { audience: 'Çocuk', ttsProvider: 'edge', speechRate: 1.1 });
  assert.strictEqual(r.status, 200, String(r.data));
  assert.match(r.type, /audio/);
  assert.strictEqual(samples[0].voice, 'tr-TR-EmelNeural');
  assert.ok(Math.abs(samples[0].rate - 1.1) < 0.001);
  const bad = await req('POST', '/api/audio/sample', { ttsProvider: 'elevenlabs' });
  assert.notStrictEqual(bad.status, 200, 'anahtarsız ücretli sağlayıcı çalışmaz');
});
