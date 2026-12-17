// Phase 7: revisions. Schema retry, only changed scenes are re-narrated, version numbers, limit, restore.
// Offline: fake LLM, fake render, fake TTS provider.
const { LOC, approveAll, withProfile } = require('./helpers/fixtures');
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'revision-test-'));
process.env.USERS_FILE = path.join(tmp, 'users.json');
process.env.OUT_DIR = path.join(tmp, 'out');
process.env.AUDIO_CACHE_DIR = path.join(tmp, 'cache');
process.env.SFX_DIR = path.join(tmp, 'sfx');
process.env.SESSION_SECRET = 'test-secret';
process.env.REVISION_LIMIT = '1';

const S = require('../src/script');
const A = require('../src/audio');
const users = require('../src/users');
const { createApp } = require('../server');

const plan = { mood: 'merak', palette: ['#2b4c7e', '#6fb1fc', '#f2c14e'], characters: ['öğretmen'], background: 'sinif' };
const current = {
  title: 'Gökyüzü',
  plan: S.validatePlan(plan), // stored versions hold the validated plan
  scenes: [
    { seconds: 5, text: 'Gökyüzü gündüz mavi görünür.', motion: 'zoom-in', pose: 'talk', location: LOC(0) },
    { seconds: 5, text: 'Güneş ışığı havada saçılır.', motion: 'pan-left', pose: 'gesture', location: LOC(1) },
    { seconds: 5, text: 'Mavi ışık en çok saçılandır.', motion: 'static', pose: 'idle', location: LOC(2) },
  ],
};
const revised = (sceneTwo = 'Işık havadaki küçük parçacıklara çarpar.') => JSON.stringify({
  scope: 'icerik', title: 'Gökyüzü', plan,
  scenes: [
    { seconds: 5, narration: current.scenes[0].text, motion: 'zoom-in', character_pose: 'talk', location: current.scenes[0].location },
    { seconds: 5, narration: sceneTwo, motion: 'pan-left', character_pose: 'gesture', location: current.scenes[1].location },
    { seconds: 5, narration: current.scenes[2].text, motion: 'static', character_pose: 'idle', location: current.scenes[2].location },
  ],
});
const params = { topic: 'Gökyüzü', audience: 'Herkes', duration: 15, current, design: S.normalizeDesign({}, 'Herkes'), request: 'İkinci sahneyi değiştir' };
const quiet = { warn() {} };

test('Şema hatasında en fazla 2 kez yeniden istenir (3 deneme); hata LLM\'e söylenir', async () => {
  let n = 0;
  const sent = [];
  const chat = async (msgs) => { sent.push(msgs); n++; return n < 3 ? '{"scenes": "bozuk"' : revised(); };
  const r = await S.reviseScript(params, { chat, log: quiet });
  assert.strictEqual(n, 3);
  assert.strictEqual(r.attempts, 3);
  assert.match(sent[2].at(-1).content, /geçersiz/i);
  // LLM gets the current script JSON and the request
  assert.match(sent[0].map((m) => m.content).join('\n'), /Gökyüzü gündüz mavi görünür/);
  // always broken: stops after 3 and says so plainly
  let k = 0;
  await assert.rejects(S.reviseScript(params, { chat: async () => (k++, 'json değil'), log: quiet }), (e) => k === 3 && /üç denemede/.test(e.userMessage));
});

test('Etkilenmeyen sahneler yeniden seslendirilmez ve değişmemiş sayılır (sahte sağlayıcı)', async () => {
  const calls = [];
  const provider = {
    name: 'sahte', ext: 'wav', defaults: { VOICE_ALL: 'v' },
    async synthesize({ text, outPath }) {
      calls.push(text);
      const sr = 8000, sec = 1 + text.length / 40, n = Math.round(sr * sec), b = Buffer.alloc(44 + n * 2);
      b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
      b.writeUInt32LE(sr, 24); b.writeUInt32LE(sr * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40);
      fs.writeFileSync(outPath, b);
      return { path: outPath, durationSec: sec, wordTimings: null };
    },
  };
  const design = { narration: true, sfx: false, voice: 'otomatik' };
  await A.buildAudio(current, design, 'Herkes', 15, { provider, log: { warn() {}, error() {} } });
  assert.strictEqual(calls.length, 3);
  const r = await S.reviseScript(params, { chat: async () => revised(), log: quiet });
  const ch = S.changedScenes(current, r.script);
  assert.deepStrictEqual(ch.scenes, [1], 'yalnızca 2. sahne değişti');
  assert.strictEqual(ch.charactersChanged, false);
  await A.buildAudio(r.script, design, 'Herkes', 15, { provider, log: { warn() {}, error() {} } });
  assert.deepStrictEqual(calls.slice(3), ['Işık havadaki küçük parçacıklara çarpar.'], 'yalnızca değişen sahne seslendirildi');
  // cast change is detected (the character approval step has to be passed again)
  assert.strictEqual(S.changedScenes(current, { ...current, plan: S.validatePlan({ ...plan, characters: ['robot'] }) }).charactersChanged, true);
});

// --- API: version numbers, files kept, limit, restore --------------------------------------------------
async function fakeChat(msgs) {
  if (msgs[1].content.includes('Değişiklik isteği')) return revised(`Değişiklik ${Math.random().toString(36).slice(2, 7)} yapıldı burada.`);
  return JSON.stringify({ title: 'Gökyüzü', plan, scenes: current.scenes.map((s) => ({ seconds: 5, narration: s.text, motion: s.motion, character_pose: s.pose, location: s.location })) });
}
async function fakeRender(script, file, hooks = {}) { hooks.onStart?.(); fs.writeFileSync(file, `mp4:${script.scenes.map((s) => s.text).join('|')}`); }
async function fakeAudio(script) { return { scenes: script.scenes, audio: null, warnings: [] }; }

let server, base;
test.before(async () => {
  server = createApp({ chat: fakeChat, renderVideo: fakeRender, buildAudio: fakeAudio }).listen(0);
  await new Promise((r) => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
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
async function login(name) {
  users.addUser(name, 'test-sifre-12345');
  return (await req('POST', '/api/login', { username: name, password: 'test-sifre-12345' })).cookie;
}
async function job(url, body, cookie) {
  const start = await req('POST', url, body, cookie);
  if (start.status !== 202) return start;
  for (let i = 0; i < 200; i++) {
    const j = await req('GET', `/api/jobs/${start.data.jobId}`, null, cookie);
    if (j.data.awaitingLocations) await approveAll(req, j.data, cookie);
    if (j.data.status === 'done') return { status: 200, data: j.data.result };
    if (j.data.status === 'error') return { status: 500, data: j.data };
    await new Promise((r) => setTimeout(r, 20));
  }
  throw new Error('iş bitmedi');
}

test('Revizyon: sürüm numarası artar, önceki dosya silinmez, değişen sahneler kaydedilir; sınır .env\'den', async () => {
  const c = await login('revizyon1');
  const v1 = await job('/api/videos', { topic: 'Gökyüzü', duration: 15 }, c);
  assert.strictEqual(v1.data.version, 1);
  const id = v1.data.projectId;
  const dir = path.join(process.env.OUT_DIR, 'revizyon1', id);
  const v2 = await job(`/api/videos/${id}/revisions`, { request: 'İkinci sahneyi değiştir' }, c);
  assert.strictEqual(v2.status, 200, JSON.stringify(v2.data));
  assert.strictEqual(v2.data.version, 2);
  assert.deepStrictEqual(v2.data.changes.scenes, [1]);
  for (const f of ['video_v1.mp4', 'video_v1.json', 'video_v2.mp4', 'video_v2.json', 'video_v2.srt', 'scenes-timing.json']) assert.ok(fs.existsSync(path.join(dir, f)), f);
  assert.strictEqual(JSON.parse(fs.readFileSync(path.join(dir, 'scenes-timing.json'), 'utf8')).version, 2);
  // REVISION_LIMIT=1: the next change request is refused with a plain message
  const over = await req('POST', `/api/videos/${id}/revisions`, { request: 'Bir daha değiştir' }, c);
  assert.strictEqual(over.status, 403);
  assert.match(over.data.error, /en fazla 1 değişiklik/);
});

test('Önceki sürüme dönüş: v1 yeni sürüm (v3) olarak geri gelir; hiçbir dosya silinmez; başkası dönemez', async () => {
  const c = await login('revizyon2');
  const v1 = await job('/api/videos', { topic: 'Gökyüzü', duration: 15 }, c);
  const id = v1.data.projectId;
  const dir = path.join(process.env.OUT_DIR, 'revizyon2', id);
  await job(`/api/videos/${id}/revisions`, { request: 'İkinci sahneyi değiştir' }, c);
  const other = await login('revizyon3');
  assert.strictEqual((await req('POST', `/api/videos/${id}/versions/1/restore`, {}, other)).status, 404);
  const r = await req('POST', `/api/videos/${id}/versions/1/restore`, {}, c);
  assert.strictEqual(r.status, 200, JSON.stringify(r.data));
  assert.strictEqual(r.data.version, 3);
  assert.strictEqual(r.data.restoredFrom, 1);
  assert.deepStrictEqual(r.data.script.scenes.map((s) => s.text), v1.data.script.scenes.map((s) => s.text));
  assert.strictEqual(fs.readFileSync(path.join(dir, 'video_v3.mp4'), 'utf8'), fs.readFileSync(path.join(dir, 'video_v1.mp4'), 'utf8'));
  for (const n of [1, 2, 3]) assert.ok(fs.existsSync(path.join(dir, `video_v${n}.mp4`)), `v${n} duruyor`);
  const hist = await req('GET', `/api/videos/${id}`, null, c);
  assert.deepStrictEqual(hist.data.versions.map((v) => v.version), [1, 2, 3]);
  // the per-minute rate limit (3 accepted requests) applies to restores too
  assert.strictEqual((await req('POST', `/api/videos/${id}/versions/2/restore`, {}, c)).status, 429);
});
