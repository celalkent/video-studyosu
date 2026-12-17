// Mekân öğeleri: kullanıcının yazdığı nesneler (sihirbazda video başına, mekân onayında mekân başına).
// Yalnızca çizilebilen (katalogdaki) öğeler kabul edilir; eşlenmeyen yazı reddedilir ve hangisi olduğu söylenir.
const { LOC: PLACE } = require('./helpers/fixtures');
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'loc-props-test-'));
process.env.USERS_FILE = path.join(tmp, 'users.json');
process.env.OUT_DIR = path.join(tmp, 'out');
process.env.CHARACTERS_DIR = path.join(tmp, 'characters');
process.env.SESSION_SECRET = 'test-secret';

const users = require('../src/users');
const { createApp } = require('../server');
const LOC = require('../remotion/locations');
const { createLocationStore } = require('../src/locations');
const { buildSystemPrompt } = require('../src/script');

for (const u of ['sihirbaz', 'onay', 'hatali', 'otomatik']) users.addUser(u, 'dogru-sifre-123');

const prompts = [];
function fakeChat(msgs) {
  if (msgs[0].content.startsWith('Sen eğitici video senaryolarının seslendirme metnini düzelten')) return Promise.resolve('{"fixes": []}');
  if (msgs[0].content.includes('yazım ve anlam denetçisisin')) return Promise.resolve('{"scenes": []}');
  prompts.push(msgs[0].content);
  const dur = Number(msgs[0].content.match(/tam olarak (\d+) saniye/)[1]);
  return Promise.resolve(JSON.stringify({
    title: 'Test',
    plan: { mood: 'sıcak', palette: ['#f4a261', '#e9c46a', '#fff1e0'], characters: ['ogretmen'], background: 'ic-mekan' },
    scenes: Array.from({ length: Math.round(dur / 5) }, (_, i) => ({ seconds: 5, location: PLACE(i), narration: `Bu, videonun ${i + 1}. sahnesidir.`, motion: 'zoom-in', character_pose: 'talk' })),
  }));
}
const renders = [];
async function fakeRender(script, file, hooks = {}) {
  hooks.onStart?.();
  renders.push(script);
  fs.writeFileSync(file, 'fake-mp4');
}
const app = createApp({ chat: fakeChat, renderVideo: fakeRender, buildAudio: async (s) => ({ scenes: s.scenes, audio: null, warnings: [] }) });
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

async function login(username) {
  const r = await fetch(`${base}/api/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username, password: 'dogru-sifre-123' }) });
  return r.headers.get('set-cookie').split(';')[0];
}
async function req(method, url, body, cookie) {
  const r = await fetch(base + url, { method, headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}) }, body: body ? JSON.stringify(body) : undefined });
  let data = null;
  try { data = await r.json(); } catch { /* boş */ }
  return { status: r.status, data };
}
const newVideo = (cookie, extra = {}) => req('POST', '/api/videos', { topic: 'Hücre nasıl bölünür', duration: 15, audience: 'Herkes', styleProfileId: 'builtin-sade', narration: false, ...extra }, cookie);
// onWait(job) mekân onayı beklenirken çağrılır; vermezse her mekânın ilk adayı onaylanır
async function waitJob(jobId, cookie, onWait = null) {
  let waited = false;
  for (let i = 0; i < 250; i++) {
    const j = await req('GET', `/api/jobs/${jobId}`, null, cookie);
    if (['done', 'error', 'cancelled'].includes(j.data.status)) return j.data;
    if (j.data.awaitingLocations) {
      if (onWait && !waited) { waited = true; await onWait(j.data); continue; }
      for (const l of j.data.locations || []) if (l.status !== 'approved') await req('POST', `/api/videos/${j.data.projectId}/locations/${l.id}/approve`, { candidate: l.candidates[0].k }, cookie);
    }
    await new Promise((r) => setTimeout(r, 40));
  }
  throw new Error('iş bitmedi');
}

// --- Saf yardımcılar -----------------------------------------------------------------------------------
test('cleanPropList: yazı katalog kimliğine eşlenir; çizilemeyen öğe ayrıca döner', () => {
  const r = LOC.cleanPropList(['Mikroskop', 'saksı çiçeği', 'kum saati', 'uzay gemisi', 'mikroskop', '', 5]);
  assert.deepStrictEqual(r.ids, ['mikroskop', 'bitki', 'saat']);
  assert.deepStrictEqual(r.unknown, ['uzay gemisi']);
  assert.strictEqual(r.tooMany, false);
  assert.strictEqual(LOC.cleanPropList(['kitap', 'küre', 'lamba', 'bitki', 'saat'], 4).tooMany, true);
  assert.ok(LOC.propCatalog().some((p) => p.id === 'mikroskop' && p.label === 'mikroskop'));
});

test('ensureWantedProps: istenen öğe yoksa en boş mekâna (tüm sahnelerine) eklenir; sığmayan "missing" olur', () => {
  const scenes = [0, 1, 2, 3].map((i) => ({ location: PLACE(i) })); // kaya | kitap,küre | amfora | kaya
  const r = LOC.ensureWantedProps(scenes, ['kitap', 'mikroskop']);
  assert.deepStrictEqual(r.missing, []);
  assert.deepStrictEqual(scenes[0].location.props, ['kaya'], 'girdi değişmez');
  assert.deepStrictEqual(r.scenes[1].location.props, ['kitap', 'küre'], 'zaten olan öğe eklenmez');
  assert.deepStrictEqual(r.scenes[0].location.props, ['kaya', 'mikroskop']);
  assert.deepStrictEqual(r.scenes[3].location.props, ['kaya', 'mikroskop'], 'aynı mekânın diğer sahnesi de');
  const full = [{ location: { ...PLACE(0), props: ['kitap', 'küre', 'lamba', 'bitki'] } }];
  assert.deepStrictEqual(LOC.ensureWantedProps(full, ['mikroskop']).missing, ['mikroskop']);
});

test('withPlaceProps: onaylı mekânın öğeleri o mekândaki her sahneye geçer; öğe listesi olmayan mekân değişmez', () => {
  const scenes = [0, 1, 2, 3].map((i) => ({ location: PLACE(i) }));
  assert.strictEqual(LOC.withPlaceProps(scenes, { 'doga-nehir-kiyisi': { approved: true, seed: 2 } }), scenes, 'eski videolar aynen');
  const out = LOC.withPlaceProps(scenes, { 'doga-nehir-kiyisi': { approved: true, seed: 2, props: ['mikroskop', 'uydurma'] } });
  assert.deepStrictEqual(out[0].location.props, ['mikroskop']);
  assert.deepStrictEqual(out[3].location.props, ['mikroskop']);
  assert.deepStrictEqual(out[1].location.props, ['kitap', 'küre']);
});

test('Sistem istemi: istenen öğeler yalnızca verildiğinde yazılır', () => {
  const sys = buildSystemPrompt({ audience: 'Herkes', duration: 30, wantedProps: ['mikroskop', 'yok-boyle'] });
  assert.match(sys, /KULLANICININ İSTEDİĞİ ÖĞELER: "mikroskop" \(mikroskop\)\./);
  assert.ok(!buildSystemPrompt({ audience: 'Herkes', duration: 30 }).includes('KULLANICININ İSTEDİĞİ ÖĞELER'));
});

// --- Mekân deposu --------------------------------------------------------------------------------------
test('setProps: yalnızca çizilebilen öğeler; yeni adaylar çizilir, yeniden çizim hakkı düşmez; onaylıda öğeler render\'a geçer', async () => {
  const dir = fs.mkdtempSync(path.join(tmp, 'store-'));
  const drawn = [];
  const store = createLocationStore({
    projectDir: () => dir,
    renderSvg: (spec) => { drawn.push(spec.location.props); return '<svg xmlns="http://www.w3.org/2000/svg"/>'; },
    reviseLocation: async () => ({ description: 'Notla değişen tarif, gece ışığında bir nehir kıyısı.', props: ['lamba'] }),
  });
  const script = { scenes: [0, 1, 2].map((i) => ({ text: 'x', location: PLACE(i) })) };
  const [first] = store.prepare('u', 'v1', script, {});
  const id = first.id;
  assert.throws(() => store.setProps('u', 'v1', id, ['mikroskop', 'uzay gemisi']), (e) => e.status === 422 && e.code === 'PROPS_UNKNOWN' && /uzay gemisi/.test(e.message));
  assert.throws(() => store.setProps('u', 'v1', id, ['kitap', 'küre', 'lamba', 'bitki', 'saat']), (e) => e.code === 'PROPS_TOO_MANY');
  assert.throws(() => store.setProps('u', 'v1', id, 'kitap'), (e) => e.code === 'PROPS_INVALID');
  assert.throws(() => store.setProps('u', 'v1', 'yok-mekan', ['kitap']), (e) => e.status === 404);
  const before = drawn.length;
  const v = store.setProps('u', 'v1', id, ['Mikroskop', 'saksı']);
  assert.deepStrictEqual(v.props, ['mikroskop', 'bitki']);
  assert.strictEqual(v.propsSet, true);
  assert.strictEqual(v.redraws, 0, 'yeniden çizim hakkından düşmez');
  assert.strictEqual(v.status, 'pending');
  assert.strictEqual(drawn.length, before + 2, '2 yeni aday');
  assert.deepStrictEqual(drawn[drawn.length - 1], ['mikroskop', 'bitki'], 'adaylar yeni öğelerle çizilir');
  assert.ok(v.candidates.every((c) => /\.c1-\d\.svg/.test(c.svg)), 'yeni tur');
  assert.strictEqual(store.setProps('u', 'v1', id, ['mikroskop', 'bitki']).candidates[0].svg, v.candidates[0].svg, 'aynı liste yeniden çizdirmez');
  store.approve('u', 'v1', id, 0);
  assert.throws(() => store.setProps('u', 'v1', id, ['kitap']), (e) => e.status === 409 && e.code === 'ALREADY_APPROVED');
  const map = store.approvedMap('u', 'v1');
  assert.deepStrictEqual(map[id].props, ['mikroskop', 'bitki']);
  // dokunulmayan mekânın öğeleri render'a ayrıca gitmez (sahnenin kendi öğeleri kalır)
  const other = store.list('u', 'v1').find((l) => l.id !== id);
  store.approve('u', 'v1', other.id, 0);
  assert.strictEqual(store.approvedMap('u', 'v1')[other.id].props, undefined);
  // notla yeniden çizimde değişen öğeler de render'a geçer
  const third = store.list('u', 'v1').find((l) => l.status !== 'approved');
  await store.redraw('u', 'v1', third.id, { note: 'gece olsun, bir lamba yansın' });
  store.approve('u', 'v1', third.id, 0);
  assert.deepStrictEqual(store.approvedMap('u', 'v1')[third.id].props, ['lamba']);
});

// --- Sunucu --------------------------------------------------------------------------------------------
test('Sihirbaz: istenen öğeler istemde yer alır ve senaryoda en az bir mekâna girer; çizilemeyen öğe reddedilir', async () => {
  const cookie = await login('sihirbaz');
  const bad = await newVideo(cookie, { locationProps: ['mikroskop', 'uzay gemisi'] });
  assert.strictEqual(bad.status, 422);
  assert.strictEqual(bad.data.code, 'PROPS_UNKNOWN');
  assert.match(bad.data.error, /uzay gemisi/);
  assert.strictEqual((await newVideo(cookie, { locationProps: 'mikroskop' })).data.code, 'PROPS_INVALID');
  assert.strictEqual((await newVideo(cookie, { locationProps: ['kitap', 'küre', 'lamba', 'bitki', 'saat', 'top', 'kutu'] })).data.code, 'PROPS_TOO_MANY');

  prompts.length = 0;
  const r = await newVideo(cookie, { locationProps: ['mikroskop', 'saksı'] });
  assert.strictEqual(r.status, 202, JSON.stringify(r.data));
  const job = await waitJob(r.data.jobId, cookie);
  assert.strictEqual(job.status, 'done', job.error);
  assert.ok(prompts.some((p) => p.includes('KULLANICININ İSTEDİĞİ ÖĞELER: "mikroskop" (mikroskop), "bitki"')), 'istemde istenen öğeler');
  const v1 = JSON.parse(fs.readFileSync(path.join(process.env.OUT_DIR, 'sihirbaz', job.projectId, 'video_v1.json'), 'utf8'));
  const all = v1.script.scenes.flatMap((s) => s.location.props);
  assert.ok(all.includes('mikroskop') && all.includes('bitki'), `öğeler senaryoda: ${all}`);
});

test('Mekân onayı: kullanıcının yazdığı öğeler kaydedilir, yeniden çizilir ve render\'a gider', async () => {
  const cookie = await login('onay');
  const cat = await req('GET', '/api/location-props', null, cookie);
  assert.strictEqual(cat.status, 200);
  assert.strictEqual(cat.data.maxPerPlace, LOC.MAX_PROPS);
  assert.ok(cat.data.props.length >= 10);
  const m = await req('POST', '/api/location-props/match', { text: 'mikroskop, saksı çiçeği; uzay gemisi' }, cookie);
  assert.deepStrictEqual(m.data, { ids: ['mikroskop', 'bitki'], unknown: ['uzay gemisi'] });

  renders.length = 0;
  const r = await newVideo(cookie);
  let placeId = null;
  const job = await waitJob(r.data.jobId, cookie, async (j) => {
    placeId = j.locations[0].id;
    const url = `/api/videos/${j.projectId}/locations/${placeId}/props`;
    const bad = await req('POST', url, { props: ['uzay gemisi'] }, cookie);
    assert.strictEqual(bad.status, 422);
    assert.strictEqual(bad.data.code, 'PROPS_UNKNOWN');
    const ok = await req('POST', url, { props: ['mikroskop', 'kum saati'] }, cookie);
    assert.strictEqual(ok.status, 200, JSON.stringify(ok.data));
    assert.deepStrictEqual(ok.data.props, ['mikroskop', 'saat']);
    assert.strictEqual(ok.data.redrawsLeft, LOC.MAX_REDRAWS);
  });
  assert.strictEqual(job.status, 'done', job.error);
  const loc = renders[renders.length - 1].locations;
  assert.deepStrictEqual(loc[placeId].props, ['mikroskop', 'saat']);
  // başka kullanıcının videosunun mekânına erişilemez
  const other = await login('hatali');
  const x = await req('POST', `/api/videos/${job.projectId}/locations/${placeId}/props`, { props: ['kitap'] }, other);
  assert.strictEqual(x.status, 404);
});

test('Otomatik onay: seçildiyse mekânlar ilk adayla onaylanır, iş beklemez; seçilmediyse onay beklenir', async () => {
  const cookie = await login('otomatik');
  renders.length = 0;
  const r = await newVideo(cookie, { autoApproveLocations: true });
  assert.strictEqual(r.status, 202, JSON.stringify(r.data));
  let waited = false;
  let j;
  for (let i = 0; i < 250; i++) {
    j = (await req('GET', `/api/jobs/${r.data.jobId}`, null, cookie)).data;
    if (j.awaitingLocations) waited = true;
    if (['done', 'error', 'cancelled'].includes(j.status)) break;
    await new Promise((x) => setTimeout(x, 30));
  }
  assert.strictEqual(j.status, 'done', j.error);
  assert.strictEqual(waited, false, 'onay beklenmedi');
  const locs = (await req('GET', `/api/videos/${j.projectId}/locations`, null, cookie)).data.locations;
  assert.ok(locs.length >= 2 && locs.every((l) => l.status === 'approved' && l.approved === 0));
  assert.ok(Object.values(renders[renders.length - 1].locations).every((e) => e.approved === true));
  // seçilmediyse iş onay bekler
  const r2 = await newVideo(cookie);
  let w = false;
  for (let i = 0; i < 100 && !w; i++) { w = (await req('GET', `/api/jobs/${r2.data.jobId}`, null, cookie)).data.awaitingLocations; await new Promise((x) => setTimeout(x, 30)); }
  assert.strictEqual(w, true, 'elle onay bekleniyor');
  await waitJob(r2.data.jobId, cookie);
});
