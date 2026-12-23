// Videodan Üret: analizin temizlenmesi, şablon ve stil profili, kopya denetimi, uçlar ve üretime bağlanma.
// Gerçek ffmpeg + Python ölçümü; konuşma tanıma ve Claude yorumu sahtedir (ağ yok).
const { LOC, approveAll } = require('./helpers/fixtures');
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'videodan-test-'));
process.env.USERS_FILE = path.join(tmp, 'users.json');
process.env.OUT_DIR = path.join(tmp, 'out');
process.env.DATA_DIR = path.join(tmp, 'data');
process.env.STYLE_PROFILES_DIR = path.join(tmp, 'style_profiles');
process.env.SESSION_SECRET = 'test-secret';

const users = require('../src/users');
const { createApp } = require('../server');
const R = require('../src/referenceVideo');
const O = require('../src/originality');
const TPL = require('../src/templates');
const STY = require('../src/styleStudio');
const { parseSegments } = require('../src/transcribe');

const PY = process.platform === 'win32' ? 'python' : 'python3';
let pythonOk = true;
try { execFileSync(PY, ['-c', 'import numpy, PIL'], { stdio: 'ignore' }); } catch { pythonOk = false; }

const RAW = {
  medium: '3b', medium_note: 'Karelerde 3B modeller var.', subject: 'Bir müze soygunu', summary: 'Sorular açık bırakılır, cevap hep bir sonraki sahneye ertelenir.',
  hook: { seconds: 8, type: 'soru', how: 'Cevabı verilmeyen bir soruyla açılır.' },
  retention: [
    { at: 9, technique: 'Açık döngü', what: 'x', why: 'Merak boşluğu', apply: 'Cevabı sona sakla', strength: 'yuksek' },
    { at: 1, technique: 'Somut sayı', what: 'x', why: 'İnandırır', apply: 'Her bölümde bir sayı ver', strength: 'orta' },
    { at: 999, technique: 'Durak', what: 'x', why: 'Gerilim', apply: 'Önemli bilgiden önce sus', strength: 'dusuk' },
    { technique: 'eksik' },
  ],
  weak: [{ at: 5, problem: 'Uzun giriş', fix: 'Girişi kısa tut' }],
  structure: [{ step: 'Kanca', purpose: 'Soru sorar', from: 0, to: 3 }, { step: 'Olay Örgüsü', purpose: 'Olayı açar', from: 3, to: 9, repeat: true }, { step: 'kapanis', purpose: 'Soruyla bitirir', from: 9, to: 12 }],
  list: { is_list: false }, tone: 'gizemli', pacing: 'hızlı', sound: 'alçak müzik',
  style: { art_style: 'Karanlık 3B' }, rules: ['Kısa cümle kur'], avoid: ['Kanal X', 'Müze soygunu'],
  recommended: { audience: 'Genç', duration: 45, dialogue: false }, topics: [{ topic: 'Kayıp denizaltılar', why: 'gizem' }],
};
const M = { duration: 12, width: 320, height: 180, cuts: [4, 8], opening: { seconds: 12, cuts: 2 }, metrics: { avg_shot_seconds: 4, cuts_per_minute: 10, brightness: 0.2, saturation: 0.4, motion_level: 'low' }, lum_mean: 0.1, palette: ['#111111', '#222222', '#333333'], texture: { grain: 0.1, vignette: 0.4 }, loudness_10s: [], pauses: [], sheets: [] };
const SPEECH = 'Müzenin arka kapısı o gece tam üç dakika boyunca açık kaldı ve kimse fark etmedi.';

test('analiz temizlenir: eksik öge atılır, zaman süreye sıkışır ve sıralanır; bozuk yanıt reddedilir', () => {
  const a = R.cleanAnalysis(RAW, 12);
  assert.deepStrictEqual(a.retention.map((r) => r.at), [1, 9, 12]);
  assert.deepStrictEqual(a.structure.map((s) => s.step), ['kanca', 'olay_orgusu', 'kapanis']);
  assert.strictEqual(a.list, null);
  assert.throws(() => R.cleanAnalysis({ ...RAW, retention: [] }, 12), /retention/);
  assert.throws(() => R.cleanAnalysis({ ...RAW, medium: 'bilinmiyor' }, 12), /medium/);
});

test('şablon: teknikler ve yasaklı ögeler senarist istemine girer; liste olmayan videoda "dosya" istenmez', () => {
  const t = R.buildTemplate('vid-0123456789abcdef', 'Deneme', R.cleanAnalysis(RAW, 12), M);
  const p = TPL.templatePrompt(t, { duration: 30 });
  assert.match(p, /Cevabı sona sakla/);
  assert.match(p, /YASAK[\s\S]*Kanal X/);
  assert.match(p, /Kaçınılacak zayıflık: Girişi kısa tut/);
  assert.doesNotMatch(p, /Önemli bilgiden önce sus/, 'zayıf teknik aktarılmaz');
  assert.match(p, /tek bir hikâye/);
  assert.doesNotMatch(p, /numaralı "/);
  assert.match(p, /özel kişilerin adını verme/, 'içerik kuralları her zaman var');
  const ad = TPL.adaptationPrompt(t, { duration: 30 });
  assert.doesNotMatch(ad, /"dossiers"|dosya_kartlari|\$\{/);
  assert.match(ad, /"segment": "kanca" \| "kapanis"/);
  const l = R.buildTemplate('vid-0123456789abcdef', 'Deneme', R.cleanAnalysis({ ...RAW, list: { is_list: true, unit: 'Durak', count: 6 } }, 12), M);
  assert.match(TPL.templatePrompt(l, { duration: 60 }), /2 numaralı "durak"/);
});

test('stil profili: çok karanlık referans okunaklı sınırda tutulur, tempo aktarılır', () => {
  const p = R.buildProfile('Deneme', R.cleanAnalysis(RAW, 12), M);
  assert.strictEqual(p.measured.lum_mean, 0.28);
  assert.strictEqual(p.measured.cuts_per_10s, 1.67);
  assert.strictEqual(p.style.art_style, 'Karanlık 3B');
});

test('kopya denetimi: 6 kelimelik birebir parça yakalanır (büyük harf/noktalama fark etmez), özgün metin geçer', () => {
  const print = O.fingerprint(SPEECH);
  const hit = O.copiedRuns(['Deniz sakindi.', 'Meğer o GECE tam üç dakika, boyunca açık kaldı!'], print);
  assert.deepStrictEqual(hit, [{ scene: 1, text: 'o gece tam üç dakika boyunca açık kaldı' }]);
  assert.deepStrictEqual(O.copiedRuns(['Denizaltının telsizi o gece üç kez sustu.'], print), []);
  assert.deepStrictEqual(O.copiedRuns(['x'], []), []);
});

test('konuşma metni: müzik etiketi ve art arda yinelenen satır atılır', () => {
  const seg = (from, to, text) => ({ offsets: { from, to }, text });
  assert.deepStrictEqual(parseSegments({ transcription: [seg(0, 900, ' [Müzik]'), seg(1000, 2000, ' Merhaba.'), seg(2000, 3000, ' Merhaba.'), seg(3000, 4000, ' Son.')] }),
    [{ from: 1, to: 3, text: 'Merhaba.' }, { from: 3, to: 4, text: 'Son.' }]);
});

test('açılış temizliği: yeni dosyaya dokunulmaz, eski kalıntı silinir', () => {
  const dir = path.join(tmp, 'data', 'reference-uploads');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'yeni.bin'), 'x');
  fs.writeFileSync(path.join(dir, 'eski.bin'), 'x');
  const old = new Date(Date.now() - 24 * 3600_000);
  fs.utimesSync(path.join(dir, 'eski.bin'), old, old);
  createApp(deps);
  assert.deepStrictEqual(fs.readdirSync(dir), ['yeni.bin']);
  fs.rmSync(path.join(dir, 'yeni.bin'));
});

// --- Uçlar ---------------------------------------------------------------------------------------------
function makeSample(file) {
  const frames = path.join(tmp, 'frames');
  fs.mkdirSync(frames, { recursive: true });
  execFileSync(PY, ['-c', `
import sys, wave
import numpy as np
from PIL import Image
out = sys.argv[1]
rng = np.random.default_rng(3)
scenes = [np.kron(rng.integers(0, 60, (5, 8, 3)), np.ones((36, 40, 1))).astype('uint8') for _ in range(3)]
for i in range(120):
    Image.fromarray(scenes[i // 40]).save(f"{out}/f_{i:04d}.png")
w = wave.open(f"{out}/a.wav", 'wb'); w.setnchannels(1); w.setsampwidth(2); w.setframerate(16000)
x = (9000 * np.sin(np.arange(16000 * 12) * 0.17)).astype('<i2'); x[64000:80000] = 0
w.writeframes(x.tobytes()); w.close()
`, frames]);
  const { ffmpeg } = STY.tools();
  execFileSync(ffmpeg, ['-hide_banner', '-loglevel', 'error', '-framerate', '10', '-i', path.join(frames, 'f_%04d.png'), '-i', path.join(frames, 'a.wav'), '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', '-y', file]);
}

let server, base, cookie, other;
let seen = null;
let narration = (i) => `Denizin dibinde ${i + 1}. gün de aynı sessizlikle başlar.`;
const prompts = [];
async function fakeChat(msgs) {
  prompts.push(msgs.map((m) => m.content).join('\n'));
  return JSON.stringify({ title: 'Derin', plan: { mood: 'gizem', palette: ['#111111', '#222222', '#333333'], characters: ['bilimci'], background: 'deniz' },
    scenes: Array.from({ length: 3 }, (_, i) => ({ seconds: 5, location: LOC(i), narration: narration(i), motion: 'zoom-in', character_pose: 'talk' })) });
}
const deps = {
  chat: fakeChat, rateLimitPerMin: 50,
  renderVideo: async (s, f) => { fs.writeFileSync(f, 'mp4'); }, buildAudio: async (s) => ({ scenes: s.scenes, audio: null, warnings: [] }),
  transcribe: async () => ({ language: 'tr', segments: [{ from: 0, to: 5, text: SPEECH }] }),
  interpretReference: async (m, transcript, work) => {
    seen = { m, transcript, sheets: m.sheets.map((s) => fs.statSync(path.join(work, s)).size) };
    return { analysis: R.cleanAnalysis(RAW, m.duration), warnings: [] };
  },
};
async function req(method, url, body, c = cookie, headers = {}) {
  const raw = Buffer.isBuffer(body);
  const res = await fetch(base + url, { method, headers: { ...(raw ? {} : { 'Content-Type': 'application/json' }), Cookie: c || '', ...headers }, body: raw ? body : body ? JSON.stringify(body) : undefined });
  return { status: res.status, data: await res.json().catch(() => ({})), cookie: (res.headers.get('set-cookie') || '').split(';')[0] };
}
test.before(async () => {
  for (const u of ['video1', 'video2']) users.addUser(u, `${u}-sifre-123`);
  server = createApp(deps).listen(0);
  await new Promise((r) => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
  cookie = (await req('POST', '/api/login', { username: 'video1', password: 'video1-sifre-123' })).cookie;
  other = (await req('POST', '/api/login', { username: 'video2', password: 'video2-sifre-123' }, null)).cookie;
});
test.after(() => { server.close(); fs.rmSync(tmp, { recursive: true, force: true }); });

const settle = async (url, done) => { for (let i = 0; i < 600; i++) { const r = await req('GET', url); if (await done(r.data)) return r.data; await new Promise((x) => setTimeout(x, 50)); } throw new Error('bitmedi'); };
async function makeVideo(id) {
  const r = await req('POST', '/api/videos', { topic: 'Kayıp denizaltılar', duration: 15, template: id, styleProfileId: (await req('GET', `/api/references/${id}`)).data.styleProfileId });
  assert.strictEqual(r.status, 202, JSON.stringify(r.data));
  return settle(`/api/jobs/${r.data.jobId}`, async (j) => { if (j.awaitingLocations) await approveAll(req, j, undefined); return ['done', 'error'].includes(j.status); });
}

test('yükle → analiz et → aynı tarzda video; referans dosyası silinir, metni saklanmaz, kopya senaryo durdurulur', { skip: !pythonOk && 'numpy/Pillow yok' }, async () => {
  const file = path.join(tmp, 'ornek.mp4');
  makeSample(file);
  const up = (h) => req('POST', '/api/references/upload', fs.readFileSync(file), cookie, { 'Content-Type': 'application/octet-stream', 'X-File-Ext': 'mp4', ...h });
  assert.strictEqual((await up({})).status, 400, 'onay şart');
  const u = await up({ 'X-Consent': 'yes' });
  assert.strictEqual(u.status, 200, JSON.stringify(u.data));
  assert.strictEqual((await req('POST', '/api/references/analyze', { uploadId: u.data.uploadId, consent: true }, other)).status, 404, 'başkasının yüklemesi');
  assert.strictEqual((await req('POST', '/api/references/analyze', { uploadId: u.data.uploadId, name: 'Örnek', consent: true })).status, 202);
  const { job } = await settle('/api/references/job', (d) => ['done', 'error'].includes(d.job.status));
  assert.strictEqual(job.status, 'done', job.error);

  assert.deepStrictEqual(seen.m.cuts, [4, 8], 'karanlık sahnelerde kesimler bulunur');
  assert.ok(seen.m.pauses.some(([at, len]) => Math.abs(at - 4) < 0.3 && len >= 0.7), JSON.stringify(seen.m.pauses));
  assert.ok(seen.sheets.length >= 1 && seen.sheets.every((s) => s > 1000));
  assert.deepStrictEqual(fs.readdirSync(path.join(tmp, 'data', 'reference-uploads')), [], 'video ve kareler silindi');

  const id = job.referenceId;
  const saved = fs.readFileSync(path.join(tmp, 'data', 'references', 'video1', `${id}.json`), 'utf8');
  assert.ok(!saved.includes('arka kapısı'), 'konuşma metni saklanmaz');
  const got = await req('GET', `/api/references/${id}`);
  assert.strictEqual(got.data.analysis.medium, '3b');
  assert.strictEqual(got.data.copyCheck, true);
  assert.ok(!('fingerprint' in got.data));
  assert.strictEqual((await req('GET', `/api/references/${id}`, null, other)).status, 404);
  assert.strictEqual((await req('POST', '/api/videos', { topic: 'Kayıp denizaltılar', duration: 15, template: id, styleProfileId: 'builtin-sade' }, other)).status, 400, 'başkasının analizi kullanılamaz');

  prompts.length = 0;
  const ok = await makeVideo(id);
  assert.strictEqual(ok.status, 'done', ok.error);
  assert.strictEqual(ok.result.design.template, id);
  assert.ok(prompts.some((p) => p.includes('Cevabı sona sakla') && p.includes('YASAK')));

  narration = (i) => (i === 1 ? SPEECH : `Denizin dibinde ${i + 1}. gün de aynı sessizlikle başlar.`);
  prompts.length = 0;
  const copy = await makeVideo(id);
  assert.strictEqual(copy.status, 'error');
  assert.match(copy.error, /referans videodaki cümleleri/);
  assert.ok(prompts.some((p) => p.includes('bambaşka örnekler seç')), 'önce yeniden yazılması istenir');

  assert.strictEqual((await req('DELETE', `/api/references/${id}`)).status, 200);
  assert.deepStrictEqual((await req('GET', '/api/references')).data.references, []);
  assert.strictEqual(TPL.findTemplate(id), null);
});
