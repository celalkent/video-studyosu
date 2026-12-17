// Ölçülmüş referans stil profilleri (style_profiles/v1-…, v2-…, v3-…): şema (her dosya ayrı), konuya göre öneri,
// kamera hız katsayısı, sahne sayısı hedefi ve "profil seçilmeden video oluşturulmaz" kuralı. Ağ kullanmaz.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ref-profiles-test-'));
process.env.USERS_FILE = path.join(tmp, 'users.json');
process.env.OUT_DIR = path.join(tmp, 'out');
process.env.SESSION_SECRET = 'test-secret';
process.env.STYLE_PROFILES_DIR = path.join(tmp, 'style_profiles');
const REAL_DIR = path.join(__dirname, '..', 'style_profiles');
// Gerçek profil dosyaları geçici klasöre kopyalanır (kullanıcı klasörleri kopyalanmaz)
fs.mkdirSync(process.env.STYLE_PROFILES_DIR, { recursive: true });
for (const f of fs.readdirSync(REAL_DIR)) if (/^v\d-.*\.json$/.test(f)) fs.copyFileSync(path.join(REAL_DIR, f), path.join(process.env.STYLE_PROFILES_DIR, f));

const REF = require('../src/referenceProfiles');
const theme = require('../remotion/theme');
const camera = require('../remotion/engine/camera');
const script = require('../src/script');
const { LOC, approveAll } = require('./helpers/fixtures');

const readRaw = (f) => JSON.parse(fs.readFileSync(path.join(REAL_DIR, f), 'utf8'));
const EXPECTED = {
  'v1-el-yakin-kesit.json': { code: 'V1', lum_mean: 0.58, sat_mean: 0.41, motion_mean: 0.031, hard_cut_spikes: 18, dark_pixel_share: null, reference_seconds: 28.1, cuts_per_10s: 6.4, kinds: ['bilim'] },
  'v2-hikaye-diyalog.json': { code: 'V2', lum_mean: 0.24, sat_mean: 0.28, motion_mean: 0.023, hard_cut_spikes: 38, dark_pixel_share: 0.63, reference_seconds: 87.1, cuts_per_10s: 4.4, kinds: ['hikaye'] },
  'v3-medikal-neon-piksel.json': { code: 'V3', lum_mean: 0.26, sat_mean: 0.49, motion_mean: 0.056, hard_cut_spikes: 25, dark_pixel_share: null, reference_seconds: 26.1, cuts_per_10s: 9.6, kinds: ['bilim', 'saglik'] },
};

// --- Şema: her profil ayrı doğrulanır ------------------------------------------------
for (const [file, exp] of Object.entries(EXPECTED)) {
  test(`Şema: ${file} (${exp.code}) ayrı dosya, geçerli ve ölçülen değerleri taşıyor`, () => {
    const raw = readRaw(file);
    assert.deepStrictEqual(REF.validateReferenceProfile(raw), []);
    assert.strictEqual(raw.code, exp.code);
    assert.strictEqual(`${raw.code.toLowerCase()}-${raw.slug}.json`, file);
    for (const k of ['lum_mean', 'sat_mean', 'motion_mean', 'hard_cut_spikes', 'dark_pixel_share', 'reference_seconds', 'cuts_per_10s']) assert.strictEqual(raw.measured[k], exp[k], `${file} ${k}`);
    // cuts_per_10s = hard_cut_spikes / reference_seconds × 10 (bir ondalık)
    assert.strictEqual(Math.round((raw.measured.hard_cut_spikes / raw.measured.reference_seconds) * 100) / 10, exp.cuts_per_10s);
    // eksik ya da tutarsız cuts_per_10s / reference_seconds şemayı bozar
    const { cuts_per_10s: _c, ...noCuts } = raw.measured;
    assert.ok(REF.validateReferenceProfile({ ...raw, measured: noCuts }).some((e) => e.includes('cuts_per_10s')));
    assert.ok(REF.validateReferenceProfile({ ...raw, measured: { ...raw.measured, cuts_per_10s: exp.cuts_per_10s + 1 } }).some((e) => e.includes('uyuşmuyor')));
    const { reference_seconds: _r, ...noRef } = raw.measured;
    assert.ok(REF.validateReferenceProfile({ ...raw, measured: noRef }).some((e) => e.includes('reference_seconds')));
    assert.deepStrictEqual(raw.topic_kinds, exp.kinds);
    assert.strictEqual(raw.palette.length, raw.palette_notes.length);
    // Bozuk bir kopyası yalnızca kendini düşürür
    const broken = { ...raw, measured: { ...raw.measured, motion_mean: 'hızlı' }, palette: ['kırmızı'] };
    const errs = REF.validateReferenceProfile(broken);
    assert.ok(errs.some((e) => e.includes('motion_mean')) && errs.some((e) => e.includes('palette')), errs.join(' | '));
  });
}

test('Şema: üç profil birleştirilmeden ayrı yüklenir; bozuk dosya diğerlerini etkilemez', () => {
  const dir = path.join(tmp, 'kismi');
  fs.mkdirSync(dir);
  for (const f of Object.keys(EXPECTED)) fs.copyFileSync(path.join(REAL_DIR, f), path.join(dir, f));
  fs.writeFileSync(path.join(dir, 'v2-hikaye-diyalog.json'), '{ "schema": "reference-style-profile/1", bozuk');
  const r = REF.loadReferenceProfiles(dir);
  assert.deepStrictEqual(r.profiles.map((p) => p.code), ['V1', 'V3']);
  assert.strictEqual(r.errors.length, 1);
  assert.strictEqual(r.errors[0].file, 'v2-hikaye-diyalog.json');
  const all = REF.loadReferenceProfiles(REAL_DIR);
  assert.deepStrictEqual(all.errors, []);
  assert.deepStrictEqual(all.profiles.map((p) => p.code), ['V1', 'V2', 'V3']);
  assert.strictEqual(new Set(all.profiles.map((p) => p.id)).size, 3);
});

// --- Konuya göre öneri ------------------------------------------------------------------
test('Öneri konu türüne göre doğru profili gösterir (bilim → V1, vücut/sağlık → V3, hikâye → V2)', () => {
  const cases = [
    ['Gökyüzü neden mavidir?', 'bilim', 'V1'],
    ['Arılar nasıl bal yapar?', 'bilim', 'V1'],
    ['How were pyramids built?', 'bilim', 'V1'],
    ['Kanatlı kuşlar nasıl uçar?', 'bilim', 'V1'], // "kan" sağlık kelimesine takılmaz
    ['Kalbimiz nasıl çalışır?', 'saglik', 'V3'],
    ['Bağışıklık sistemi virüslerle nasıl savaşır?', 'saglik', 'V3'],
    ['How does the heart pump blood?', 'saglik', 'V3'],
    ['Kayıp kuyruklu yıldızın hikâyesi', 'hikaye', 'V2'],
    ['İki arkadaşın deniz yolculuğu', 'hikaye', 'V2'],
    ['Once upon a time: a fox and a crow', 'hikaye', 'V2'],
  ];
  for (const [topic, kind, code] of cases) {
    const r = REF.recommendProfile(topic);
    assert.strictEqual(r.kind, kind, topic);
    assert.strictEqual(r.code, code, topic);
    assert.ok(r.reason.includes(code), topic);
  }
  // Konu türü belirsizse yine bir anlatım profili önerilir
  assert.strictEqual(REF.recommendProfile('Para nedir').code, 'V1');
});

// --- Hareket katsayısı -----------------------------------------------------------------
test('Hareket katsayısı 0,02-0,06 aralığında kalır ve kamera genliğini ölçekler', () => {
  for (const v of [-1, 0, 0.001, 0.019, 0.02, 0.023, 0.031, 0.04, 0.056, 0.06, 0.061, 0.5, 9, NaN, null, undefined, 'abc', '0.05']) {
    const a = REF.clampMotion(v);
    const b = theme.normalizeDesign({ motionSpeed: v }).motionSpeed;
    for (const x of [a, b]) assert.ok(x >= 0.02 && x <= 0.06, `${v} → ${x}`);
  }
  assert.strictEqual(theme.normalizeDesign({}).motionSpeed, 0.04, 'eski videolar: katsayı 1');
  assert.strictEqual(theme.normalizeDesign({ motionSpeed: 0.031 }).motionSpeed, 0.031);
  assert.strictEqual(theme.motionFactor({ motionSpeed: 0.02 }), 0.5);
  assert.strictEqual(theme.motionFactor({ motionSpeed: 0.06 }), 1.5);
  assert.strictEqual(theme.motionFactor({}), 1);
  assert.strictEqual(REF.MOTION_MIN, theme.MOTION_SPEED.min);
  assert.strictEqual(REF.MOTION_MAX, theme.MOTION_SPEED.max);
  // Kamera: aynı sahnede genlik katsayıyla orantılı
  const timing = { scenes: [{ startFrame: 0, endFrame: 150 }, { startFrame: 150, endFrame: 300 }] };
  const layout = { width: 1080, height: 1920, vertical: true, castSpread: 0.5 };
  const amp = (speed) => camera.planShots([{ text: 'a' }, { text: 'b', motion: 'pan-left' }], timing, { cast: [], layout, preset: { camera: 0.6, roll: 0 }, speed })[1].amp;
  assert.ok(Math.abs(amp(1.5) / amp(1) - 1.5) < 1e-9);
  assert.ok(Math.abs(amp(0.5) / amp(1) - 0.5) < 1e-9);
  assert.strictEqual(amp(10), amp(1.5), 'katsayı 1,5 ile sınırlı');
  // Profil → tasarım
  const styles = require('../src/styleStudio');
  for (const p of REF.referenceProfiles()) {
    const d = styles.designFromProfile(p);
    assert.strictEqual(d.motionSpeed, REF.clampMotion(p.measured.motion_mean));
    assert.ok(d.motionSpeed >= 0.02 && d.motionSpeed <= 0.06);
  }
});

// --- Sahne değişim sıklığı ----------------------------------------------------------------
test('Sahne sayısı cuts_per_10s ile hesaplanır, hard_cut_spikes kullanılmaz (3-10 sn kuralı korunur)', () => {
  const [v1, v2, v3] = REF.referenceProfiles();
  for (const d of [15, 30, 45, 60]) {
    const n = [v1, v2, v3].map((p) => REF.sceneCountForProfile(d, p.measured));
    for (const x of n) {
      assert.ok(x >= Math.max(3, Math.ceil(d / 10)) && x <= Math.floor(d / 3), `${d} sn: ${x}`);
    }
    // daha sık kesilen profil daha çok (en az eşit) sahne alır: V3 (9,6) ≥ V1 (6,4) ≥ V2 (4,4)
    assert.ok(n[2] >= n[0] && n[0] >= n[1], `${d} sn: ${n}`);
  }
  // Üç profilin ortalama çekim süresi (10 / cuts_per_10s = 1,6 / 2,3 / 1,0 sn) sahne başına 3 sn alt sınırının altında:
  // hepsi üst sınıra (floor(süre/3)) dayanır
  assert.deepStrictEqual([15, 30, 45, 60].map((d) => [v1, v2, v3].map((p) => REF.sceneCountForProfile(d, p.measured))), [[5, 5, 5], [10, 10, 10], [15, 15, 15], [20, 20, 20]]);
  // formül: sahne ≈ süre / (10 / cuts_per_10s); sınırın altında kalan oranlarda doğrudan görünür
  assert.strictEqual(REF.sceneCountForProfile(60, { cuts_per_10s: 2 }), 12);
  assert.strictEqual(REF.sceneCountForProfile(60, { cuts_per_10s: 1.5 }), 9);
  // hard_cut_spikes / reference_seconds hesaba girmez
  for (const p of [v1, v2, v3]) {
    for (const spikes of [0, 999]) assert.strictEqual(REF.sceneCountForProfile(60, { ...p.measured, hard_cut_spikes: spikes, cuts_per_10s: 2 }), 12);
  }
  assert.doesNotMatch(fs.readFileSync(path.join(__dirname, '..', 'src', 'referenceProfiles.js'), 'utf8').match(/function sceneCountForProfile[\s\S]*?\n}/)[0], /hard_cut_spikes|reference_seconds/);
  // İstem hedefi söyler
  assert.match(script.buildSystemPrompt({ audience: 'Herkes', duration: 60, sceneCount: 14 }), /Tam olarak 14 sahne/);
  const scenes = (k) => Array.from({ length: k }, (_, i) => ({ seconds: 5, location: LOC(i), narration: 'Bu sahne kısa ve açık bir cümledir.', motion: 'static', character_pose: 'talk' }));
  const data = (k) => ({ title: 'T', plan: { mood: 'merak', palette: ['#111111', '#222222', '#333333'], characters: ['ogretmen'], background: 'gokyuzu' }, scenes: scenes(k) });
  // sahne sayısı yalnızca hedeftir: model daha az/çok sahne yazarsa senaryo reddedilmez
  assert.strictEqual(script.validateScript(data(3), 30, 'Herkes', { sceneCount: 6 }).scenes.length, 3);
  assert.strictEqual(script.validateScript(data(5), 30, 'Herkes', { sceneCount: 6 }).scenes.length, 5);
});

// --- Sunucu: profil zorunlu, öneri ucu, profil koruması ----------------------------------------
const users = require('../src/users');
const { createApp } = require('../server');
let server, base, cookie;
const prompts = [];
async function fakeChat(msgs) {
  prompts.push(msgs[0].content);
  const n = Number((/Tam olarak (\d+) sahne/.exec(msgs[0].content) || [])[1] || 3);
  return JSON.stringify({ title: 'Kalp', plan: { mood: 'merak', palette: ['#111111', '#222222', '#333333'], characters: ['ogretmen'], background: 'gokyuzu' },
    scenes: Array.from({ length: n }, (_, i) => ({ seconds: 5, location: LOC(i % 3), narration: 'Kalp kanı vücuda pompalar ve bize güç verir.', motion: 'zoom-in', character_pose: 'talk' })) });
}
test.before(async () => {
  server = createApp({ chat: fakeChat, renderVideo: async (s, f) => fs.writeFileSync(f, 'mp4'), buildAudio: async (s) => ({ scenes: s.scenes, audio: null, warnings: [] }) }).listen(0);
  await new Promise((r) => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
  users.addUser('profilci', 'profilci-sifre-1');
  cookie = (await req('POST', '/api/login', { username: 'profilci', password: 'profilci-sifre-1' })).cookie;
});
test.after(() => { server.close(); fs.rmSync(tmp, { recursive: true, force: true }); });
async function req(method, url, body) {
  const res = await fetch(base + url, { method, headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const sc = res.headers.get('set-cookie');
  return { status: res.status, data: await res.json().catch(() => ({})), cookie: sc && sc.split(';')[0] };
}

test('Profil seçilmeden video oluşturma başlamaz', async () => {
  for (const styleProfileId of [undefined, null, '']) {
    const r = await req('POST', '/api/videos', { topic: 'Kalp nasıl çalışır?', duration: 30, style: 'sade', ...(styleProfileId === undefined ? {} : { styleProfileId }) });
    assert.strictEqual(r.status, 400, String(styleProfileId));
    assert.match(r.data.error, /stil profili seçin/);
  }
  assert.strictEqual((await req('POST', '/api/videos', { topic: 'x', duration: 30, styleProfileId: 'ref-v9-yok' })).status, 400);
  assert.strictEqual(prompts.length, 0, 'yapay zekâya hiç istek gitmedi');
});

test('Referans profille video: hız katsayısı tasarıma, sahne hedefi senaryoya, palet plana gider', async () => {
  const j = await req('POST', '/api/videos', { topic: 'Kalp nasıl çalışır?', duration: 60, styleProfileId: 'ref-v3-medikal-neon-piksel' });
  assert.strictEqual(j.status, 202, JSON.stringify(j.data));
  assert.strictEqual(j.data.design.motionSpeed, 0.056);
  let job;
  for (let i = 0; i < 300; i++) {
    job = (await req('GET', `/api/jobs/${j.data.jobId}`)).data;
    if (job.awaitingLocations) await approveAll((m, u, b) => req(m, u, b), job, undefined);
    if (job.status === 'done' || job.status === 'error') break;
    await new Promise((r) => setTimeout(r, 20));
  }
  assert.strictEqual(job.status, 'done', JSON.stringify(job.error));
  const createPrompt = prompts.find((p) => /Tam olarak \d+ sahne/.test(p));
  assert.match(createPrompt, /Tam olarak 20 sahne/);
  assert.match(createPrompt, /Medikal neon piksel/);
  const project = (await req('GET', `/api/videos/${job.projectId}`)).data;
  const v1 = project.versions[0];
  assert.deepStrictEqual(v1.styleProfile, { id: 'ref-v3-medikal-neon-piksel', name: 'V3 · Medikal neon piksel', sceneCount: 20 });
  assert.strictEqual(v1.design.motionSpeed, 0.056);
  assert.strictEqual(v1.design.style, 'sinematik');
  assert.strictEqual(v1.design.baseColor, '#0d1117', 'zemin rengi = palette_base');
  assert.ok(v1.design.pixel > 0, 'V3 piksel dokusu');
  assert.strictEqual(v1.script.scenes.length, 20);
  // 60 sn → en az 5 mekân; sahte LLM 3 mekân verdi: 2 mekân kodla eklendi, kullanıcıya bilgi olarak dönüyor
  assert.deepStrictEqual(v1.locationInfo, { count: 5, min: 5, added: 2 });
  assert.deepStrictEqual(v1.script.plan.palette, ['#0d1117', '#22d3ee', '#facc15', '#f05a7e', '#b8325a']);
});

test('Profil listesi: üç referans profil en üstte, öneri ucu çalışır, referans profiller düzenlenemez/silinemez', async () => {
  const list = (await req('GET', '/api/styles')).data.profiles;
  assert.deepStrictEqual(list.slice(0, 3).map((p) => p.code), ['V1', 'V2', 'V3']);
  assert.ok(list.slice(0, 3).every((p) => p.reference && p.measured && p.palette.length === 5));
  const rec = (await req('GET', `/api/styles/recommend?topic=${encodeURIComponent('Bir zamanlar iki arkadaşın hikâyesi')}`)).data;
  assert.strictEqual(rec.profileId, 'ref-v2-hikaye-diyalog');
  assert.strictEqual((await req('GET', '/api/styles/ref-v1-el-yakin-kesit')).status, 200);
  assert.strictEqual((await req('PATCH', '/api/styles/ref-v1-el-yakin-kesit', { name: 'x' })).status, 403);
  assert.strictEqual((await req('DELETE', '/api/styles/ref-v2-hikaye-diyalog')).status, 403);
});
