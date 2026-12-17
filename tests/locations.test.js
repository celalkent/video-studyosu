// Scene locations: schema rules, location switching in the render, per-video drawing and approval flow.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'locations-test-'));
process.env.USERS_FILE = path.join(tmp, 'users.json');
process.env.OUT_DIR = path.join(tmp, 'out');
process.env.SESSION_SECRET = 'test-secret';

const S = require('../src/script');
const L = require('../remotion/locations');
const { silentTimeline } = require('../remotion/timeline');
const { createLocationStore, sanitizeSvg, isCleanSvg } = require('../src/locations');
const users = require('../src/users');
const { createApp } = require('../server');
const { PLACES, LOC, approveAll, withProfile } = require('./helpers/fixtures');

const plan = { mood: 'merak', palette: ['#2b4c7e', '#6fb1fc', '#f2c14e'], characters: ['öğretmen', 'çocuk'], background: 'doga' };
const sentence = (i) => `Bu cümle videonun ${i + 1}. sahnesini anlatıyor.`;
const place = (id, extra = {}) => ({ id, name: id, description: `${id} mekânının konuya uygun kısa tarifi.`, props: [], lighting: 'doğal', time_of_day: 'öğle', ...extra });
// n scenes; ids[i] = location id of scene i (null = no location field)
const scriptWith = (ids) => ({
  title: 'Mekân testi', plan,
  scenes: ids.map((id, i) => ({ seconds: 5, narration: sentence(i), motion: 'static', character_pose: 'talk', ...(id ? { location: place(id) } : {}) })),
});

test('Ardışık iki sahnede aynı mekân reddedilir; araya başka mekân girince aynı mekâna dönülebilir', () => {
  assert.throws(() => S.validateScript(scriptWith(['doga-orman', 'doga-orman', 'sinif-fen', 'antik-tapinak']), 20), /ardışık/);
  const ok = S.validateScript(scriptWith(['doga-orman', 'sinif-fen', 'doga-orman', 'antik-tapinak']), 20);
  for (let i = 1; i < ok.scenes.length; i++) assert.notStrictEqual(ok.scenes[i].location.id, ok.scenes[i - 1].location.id);
  // the LLM is told the same rule
  assert.match(S.buildSystemPrompt({ audience: 'Herkes', duration: 30 }), /ardışık iki sahnede OLMASIN/);
});

test('location alanı olmayan senaryo reddedilir (eksik ya da bozuk mekân şema hatasıdır)', () => {
  assert.throws(() => S.validateScript(scriptWith(['doga-orman', null, 'antik-tapinak']), 15), /2\. sahne: "location" eksik/);
  const broken = scriptWith(['doga-orman', 'sinif-fen', 'antik-tapinak']);
  delete broken.scenes[1].location.lighting; // missing light/time → neutral default, not a rejected script
  assert.strictEqual(S.validateScript(broken, 15).scenes[1].location.lighting, 'doğal');
  const noDesc = scriptWith(['doga-orman', 'sinif-fen', 'antik-tapinak']);
  delete noDesc.scenes[2].location.description;
  assert.throws(() => S.validateScript(noDesc, 15), /3\. sahne: "location\.description" eksik/);
  assert.match(S.buildSystemPrompt({ audience: 'Herkes', duration: 30 }), /"description"[^\n]*konusunun ve o sahnenin anlatımının geçtiği yeri/);
  assert.match(S.buildSystemPrompt({ audience: 'Herkes', duration: 30 }), /konu dışı nesne ekleme/);
  const badId = scriptWith(['doga-orman', 'sinif-fen', 'qqq-zzz']); // no background id prefix and no known place word
  assert.throws(() => S.validateScript(badId, 15), /arka plan kimliğiyle başlamalı/);
  // a missing location is reported back to the LLM, which is asked again (and fails after the retries)
  const seen = [];
  const chat = async (msgs) => { seen.push(msgs[msgs.length - 1].content); return JSON.stringify(scriptWith(['doga-orman', null, 'antik-tapinak'])); };
  return assert.rejects(S.createScript({ topic: 'x', audience: 'Herkes', duration: 15 }, { chat, log: {} }), () => /"location" eksik/.test(seen[1]));
});

test('Yalnızca mekân sırası bozuksa anlatım korunur, LLM\'den yalnızca mekânları düzeltmesi istenir', async () => {
  const grouped = scriptWith(['doga-orman', 'doga-orman', 'sinif-fen', 'antik-tapinak']);
  const asked = [];
  const chat = async (msgs) => {
    asked.push(msgs[msgs.length - 1].content);
    if (/"locations"/.test(msgs[msgs.length - 1].content)) return JSON.stringify({ locations: ['doga-orman', 'sinif-fen', 'doga-orman', 'antik-tapinak'].map((id) => place(id)) });
    return JSON.stringify(grouped);
  };
  const r = await S.createScript({ topic: 'x', audience: 'Herkes', duration: 20 }, { chat, log: {} });
  assert.deepStrictEqual(r.script.scenes.map((x) => x.location.id), ['doga-orman', 'sinif-fen', 'doga-orman', 'antik-tapinak']);
  assert.deepStrictEqual(r.script.scenes.map((x) => x.text), grouped.scenes.map((x) => x.narration), 'anlatım aynen kaldı');
  assert.match(asked.at(-1), /ardışık/, 'düzeltme isteği sorunu söyler');
  // the LLM cannot fix it either: only the repeating scene moves to another of the script's own places
  const stubborn = async (msgs) => JSON.stringify(/"locations"/.test(msgs[msgs.length - 1].content) ? { locations: grouped.scenes.map((x) => x.location) } : grouped);
  const r2 = await S.createScript({ topic: 'x', audience: 'Herkes', duration: 20 }, { chat: stubborn, log: {} });
  assert.deepStrictEqual(r2.script.scenes.map((x) => x.location.id), ['doga-orman', 'antik-tapinak', 'sinif-fen', 'antik-tapinak'], 'yalnızca 2. sahne başka bir mekâna geçti (öncesi doğa, sonrası sınıf: tapınak)');
  assert.deepStrictEqual(r2.script.scenes.map((x) => x.text), grouped.scenes.map((x) => x.narration));
  for (let i = 1; i < 4; i++) assert.notStrictEqual(r2.script.scenes[i].location.id, r2.script.scenes[i - 1].location.id);
  assert.strictEqual(r2.script.scenes[0].location.id, 'doga-orman', 'tekrar etmeyen sahnenin mekânı aynen kaldı');
  assert.deepStrictEqual(new Set(r2.script.scenes.map((x) => x.location.id)), new Set(['doga-orman', 'sinif-fen', 'antik-tapinak']), 'yeni mekân uydurulmadı');
  // 7 places: the most used 5 stay, the rest move to a kept place; still no repeats
  const seven = L.separateRepeats(['doga-a', 'sinif-b', 'doga-a', 'antik-c', 'sinif-b', 'deniz-d', 'sehir-e', 'uzay-f', 'gokyuzu-g'].map((id) => ({ location: place(id) })));
  const ids = seven.map((x) => x.location.id);
  assert.ok(new Set(ids).size >= 3 && new Set(ids).size <= 5, ids.join(','));
  for (let i = 1; i < ids.length; i++) assert.notStrictEqual(ids[i], ids[i - 1]);
  assert.ok(['doga-a', 'sinif-b'].every((id) => ids.includes(id)), 'en çok kullanılanlar kaldı');
  // too few places for the duration (30 s → at least 3) and the LLM cannot fix it: the code adds the missing place
  // (see tests/location-count.test.js); the video does not fail
  const two = scriptWith(['doga-orman', 'sinif-fen', 'doga-orman', 'sinif-fen', 'doga-orman', 'sinif-fen']);
  const r3 = await S.createScript({ topic: 'x', audience: 'Herkes', duration: 30 }, { chat: async () => JSON.stringify(two), log: {} });
  assert.strictEqual(L.distinctLocations(r3.script.scenes).length, 3);
  assert.strictEqual(r3.locationFix.added, 1);
});

test('Mekân sayısı süreye göre: en az 15 sn → 2, 30 sn → 3, 45 sn → 4, 60 sn → 5; en fazla 5', () => {
  const cycle = (n, k) => Array.from({ length: n }, (_, i) => ['doga-a', 'sinif-b', 'antik-c', 'sehir-d', 'deniz-e', 'uzay-f'][i % k]);
  assert.deepStrictEqual([15, 30, 45, 60].map((d) => L.minLocationsFor(d)), [2, 3, 4, 5]);
  assert.throws(() => S.validateScript(scriptWith(cycle(6, 2)), 30), /2 farklı mekân var; 3-5/);
  assert.throws(() => S.validateScript(scriptWith(cycle(6, 6)), 30), /6 farklı mekân var; 3-5/);
  for (const k of [3, 4, 5]) assert.strictEqual(L.distinctLocations(S.validateScript(scriptWith(cycle(6, k)), 30).scenes).length, k);
  // 15 sn: 2 mekân yeterli
  assert.strictEqual(L.distinctLocations(S.validateScript(scriptWith(cycle(3, 2)), 15).scenes).length, 2);
  assert.throws(() => S.validateScript(scriptWith(cycle(9, 3)), 45), /3 farklı mekân var; 4-5/);
  assert.match(S.buildSystemPrompt({ audience: 'Herkes', duration: 30 }), /3-5 farklı mekânda/);
  assert.match(S.buildSystemPrompt({ audience: 'Herkes', duration: 15 }), /2-5 farklı mekânda/);
  assert.match(S.buildSystemPrompt({ audience: 'Herkes', duration: 60 }), /en az 5 farklı mekân ZORUNLU/);
});

test('Onaylanmamış mekân render\'a girmez: o sahne videonun temel arka planında kalır', () => {
  const scenes = [0, 1, 2, 3].map((i) => ({ text: 'x', location: LOC(i) }));
  const approved = { [PLACES[0].id]: { approved: true, seed: 2 }, [PLACES[1].id]: { approved: false, seed: 0 } }; // PLACES[2] not in library
  const r = L.resolveSceneLocations(scenes, approved, 'gokyuzu');
  assert.deepStrictEqual(r.map((x) => x.key), [PLACES[0].id, 'base', 'base', PLACES[0].id]);
  assert.deepStrictEqual(r.map((x) => x.motif), ['doga', 'gokyuzu', 'gokyuzu', 'doga']);
  assert.strictEqual(r[0].seed, 2);
  // no approvals at all (older videos, other clients): the whole video is one base segment, drawn as before
  assert.deepStrictEqual(L.locationSegments(L.resolveSceneLocations(scenes, null, 'doga')).map((s) => [s.key, s.from, s.to]), [['base', 0, 3]]);
});

test('Mekân değişimi sahne sınırında, 0,5 sn çapraz geçişle; aynı mekânda kalan sahnelerde geçiş yok', () => {
  const scenes = [0, 1, 2].map((i) => ({ seconds: 4, text: 'Kısa ama tam bir cümle.', location: LOC(i) }));
  const timing = silentTimeline(scenes, 30);
  const approved = Object.fromEntries(PLACES.map((p) => [p.id, { approved: true }]));
  const segs = L.locationSegments(L.resolveSceneLocations(scenes, approved, 'doga'));
  assert.strictEqual(segs.length, 3);
  const b = timing.scenes[1].startFrame; // boundary of scene 1
  const xf = L.transitionFrames(timing);
  assert.strictEqual(xf / timing.fps, 0.5, 'geçiş 0,5 sn');
  const op = (f) => L.segmentOpacities(f, timing, segs);
  assert.deepStrictEqual(op(b - 1), [1, 0, 0], 'sınırdan önce yalnızca eski mekân');
  assert.deepStrictEqual(op(b), [1, 0, 0], 'geçiş tam sahne sınırında başlar');
  assert.ok(Math.abs(op(b + xf / 2)[1] - 0.5) < 1e-9 && op(b + xf / 2)[0] === 1, 'yarıda: yeni mekân %50, eski altında tam');
  assert.deepStrictEqual(op(b + xf), [0, 1, 0], '0,5 sn sonra yalnızca yeni mekân');
  // scenes 0 and 1 in the same approved place: one segment, no change at the boundary
  const same = [LOC(0), LOC(0), LOC(1)].map((location) => ({ text: 'x', location }));
  assert.deepStrictEqual(L.locationSegments(L.resolveSceneLocations(same, approved, 'doga')).map((s) => [s.from, s.to]), [[0, 1], [2, 2]]);
});

test('Mekân alanları normalize edilir; ışık ve saat değerleri listeden; nesneler el ve nesne katmanına yerleşir', () => {
  const n = L.normalizeLocation({ id: 'Doğa — Nehir Kıyısı', name: ' Nehir  kıyısı ', description: ' Sakin  bir nehir kıyısı. ', props: ['eski bir harita', 'saksı bitkisi', 'uçan halı'], lighting: 'Warm', time_of_day: 'sunset' });
  assert.deepStrictEqual(n, { id: 'doga-nehir-kiyisi', name: 'Nehir kıyısı', description: 'Sakin bir nehir kıyısı.', props: ['eski bir harita', 'saksı bitkisi'], lighting: 'sıcak', time_of_day: 'akşam' }, 'çizilemeyen/uydurma nesne (uçan halı) mekâna girmez');
  const items = L.propPlacement(n.props, ['ogretmen', 'cocuk'], [0.3, 0.7], 0);
  assert.deepStrictEqual(items.map((x) => [x.kind, x.hold]), [['harita', true], ['bitki', false]], 'harita konuşanın elinde, bitki yerde, bilinmeyen nesne atlanır');
  assert.ok(items.filter((x) => !x.hold).every((x) => [0.3, 0.7].every((c) => Math.abs(c - x.x) > 0.13)), 'yerdeki nesne karakterin üstüne gelmez');
  assert.deepStrictEqual(L.propPlacement(['kitap'], ['kus'], [0.5], 0).map((x) => [x.kind, x.hold]), [['kitap', false]], 'kuşun eli yok: kitap yere konur');
});

test('Işık: lighting ışık noktalarının rengini ve yoğunluğunu belirler; saat ışık ortamını seçer', () => {
  const theme = require('../remotion/theme');
  const { buildRig } = require('../remotion/engine/lighting');
  const { PRESETS } = require('../remotion/engine/quality');
  const d = theme.resolveDesign({ style: 'sade' }, 'Herkes', plan);
  const rig = (lighting, time = 'öğle') => buildRig('doga', d, d.theme.palette, PRESETS.premium, { lighting, time_of_day: time });
  const hue = (hex) => { const [r, , b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)); return r - b; };
  assert.ok(hue(rig('sıcak').points.color) > hue(rig('doğal').points.color), 'sıcak ışık daha turuncu');
  assert.ok(hue(rig('soğuk').points.color) < hue(rig('doğal').points.color), 'soğuk ışık daha mavi');
  assert.ok(rig('loş').points.intensity < rig('doğal').points.intensity && rig('parlak').points.intensity > rig('doğal').points.intensity);
  assert.strictEqual(rig('doğal', 'gece').mood, 'night');
  assert.strictEqual(rig('doğal', 'akşam').mood, 'golden');
  const flipped = buildRig('doga', d, d.theme.palette, PRESETS.premium, { lighting: 'doğal', time_of_day: 'öğle' }, 1);
  assert.ok(flipped.flip && Math.sign(flipped.lx) === -Math.sign(rig('doğal').lx), 'yeniden çiz: ayna ve ışık öbür yandan');
});

// --- Per-video drawing and approval through the API -------------------------------------------------
users.addUser('mekanci', 'dogru-sifre-123');
const renders = [];
const revisePrompts = [];
// Topic decides the places: "Fotosentez" → nature/class/temple; "Gezegenler" → space/sky/class (one id shared on purpose)
const TOPIC_PLACES = {
  Fotosentez: PLACES,
  Gezegenler: [place('uzay-gunes-sistemi'), place('gokyuzu-gece-semasi', { time_of_day: 'gece' }), { ...PLACES[1] }],
};
const fakeChat = async (msgs) => {
  if (/tek bir mekânını/.test(msgs[0].content)) {
    revisePrompts.push(msgs[1].content);
    return JSON.stringify({ background: 'uzay', description: 'Gece, yıldızlı bir gökyüzünün altında teleskoplu bir gözlem terası.', props: ['teleskop'], lighting: 'soğuk', time_of_day: 'gece' });
  }
  const dur = Number(msgs[0].content.match(/tam olarak (\d+) saniye/)[1]);
  const topic = /Gezegenler/.test(msgs[1].content) ? 'Gezegenler' : 'Fotosentez';
  const P = TOPIC_PLACES[topic];
  return JSON.stringify({ title: topic, plan, scenes: Array.from({ length: Math.round(dur / 5) }, (_, i) => ({ seconds: 5, location: { ...P[i % 3] }, narration: sentence(i), motion: 'static', character_pose: 'talk' })) });
};
const fakeRender = async (script, file, hooks = {}) => { hooks.onStart?.(); renders.push(script); fs.writeFileSync(file, 'mp4'); };
const fakeAudio = async (script) => ({ scenes: script.scenes, audio: null, warnings: [] });
// The fake plate shows what it was drawn from; the store still cleans it (the script tag below must disappear)
const fakeSvg = (spec) => `<svg xmlns="http://www.w3.org/2000/svg" data-id="${spec.location.id}" data-seed="${spec.seed}" data-motif="${spec.motif}"><script>alert(1)</script><rect width="10" height="10"/></svg>`;
let server;
let base;
test.before(async () => {
  server = createApp({ chat: fakeChat, renderVideo: fakeRender, buildAudio: fakeAudio, renderLocationSvg: fakeSvg }).listen(0);
  await new Promise((r) => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
});
test.after(() => { server.close(); fs.rmSync(tmp, { recursive: true, force: true }); });
async function req(method, url, body, cookie) {
  body = withProfile(method, url, body);
  const res = await fetch(base + url, { method, headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const text = await res.text();
  let data = text;
  try { data = JSON.parse(text); } catch { /* svg */ }
  return { status: res.status, data, cookie: (res.headers.get('set-cookie') || '').split(';')[0], type: res.headers.get('content-type') };
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function waitJob(id, cookie, until = (j) => ['done', 'error', 'cancelled'].includes(j.status)) {
  for (let i = 0; i < 300; i++) {
    const j = (await req('GET', `/api/jobs/${id}`, null, cookie)).data;
    if (until(j)) return j;
    await sleep(20);
  }
  throw new Error('iş bitmedi');
}
const userRoot = () => path.join(process.env.OUT_DIR, 'mekanci');
const filesUnder = (d) => (fs.existsSync(d) ? fs.readdirSync(d, { recursive: true }).map((f) => path.join(d, String(f))).filter((f) => fs.statSync(f).isFile()) : []);
let cookie;
let video1; // { projectId, jobId }

test('Onay akışı: her mekân için 2 aday; tüm mekânlar onaylanmadan render başlamaz, onaylanmamış mekân render\'a girmez', async () => {
  cookie = (await req('POST', '/api/login', { username: 'mekanci', password: 'dogru-sifre-123' })).cookie;
  const start = await req('POST', '/api/videos', { topic: 'Fotosentez', duration: 15 }, cookie);
  assert.strictEqual(start.status, 202);
  video1 = start.data;
  const waiting = await waitJob(video1.jobId, cookie, (j) => j.awaitingLocations);
  assert.strictEqual(waiting.status, 'locations');
  assert.deepStrictEqual(waiting.stages.slice(0, 2), ['script', 'locations']);
  assert.deepStrictEqual(waiting.locations.map((l) => [l.id, l.status, l.candidates.length]), PLACES.map((p) => [p.id, 'pending', 2]), 'her mekân için 2 aday');
  assert.strictEqual(waiting.locations[0].description, PLACES[0].description, 'LLM\'in mekân tarifi taşınır');
  // the two candidates differ (different seeds), and each SVG is served cleaned
  const [a, b] = await Promise.all(waiting.locations[0].candidates.map((c) => req('GET', c.svg, null, cookie)));
  assert.match(a.type, /image\/svg\+xml/);
  assert.notStrictEqual(a.data, b.data);
  assert.ok(isCleanSvg(a.data) && !/<script/.test(a.data), 'SVG temizlendi: script yok');

  // two of three approved: still waiting, nothing rendered
  await req('POST', `/api/videos/${video1.projectId}/locations/${PLACES[0].id}/approve`, { candidate: 1 }, cookie);
  await req('POST', `/api/videos/${video1.projectId}/locations/${PLACES[1].id}/approve`, { candidate: 0 }, cookie);
  await sleep(120);
  const still = (await req('GET', `/api/jobs/${video1.jobId}`, null, cookie)).data;
  assert.strictEqual(still.status, 'locations');
  assert.strictEqual(still.awaitingLocations, true);
  assert.strictEqual(renders.length, 0, 'tüm mekânlar onaylanmadan render başlamaz');
  assert.deepStrictEqual(still.locations.map((l) => l.status), ['approved', 'approved', 'pending']);
  assert.strictEqual(still.locations[0].candidates.length, 1, 'onaylanınca yalnızca seçilen aday kalır');

  // the last approval lets the job continue by itself
  await req('POST', `/api/videos/${video1.projectId}/locations/${PLACES[2].id}/approve`, { candidate: 0 }, cookie);
  const done = await waitJob(video1.jobId, cookie);
  assert.strictEqual(done.status, 'done', done.error);
  const map = renders.at(-1).locations;
  assert.deepStrictEqual(Object.keys(map).sort(), PLACES.map((p) => p.id).sort());
  assert.ok(Object.values(map).every((e) => e.approved === true));
  const svgs = waiting.locations[0].candidates;
  assert.strictEqual(map[PLACES[0].id].seed, L.candidateSeed(video1.projectId, PLACES[0].id, 0, 1), 'onaylanan adayın çizimi render\'a girer');
  assert.ok(svgs.length === 2);
  // unit level: a place that is not approved resolves to the base background
  const r = L.resolveSceneLocations([{ location: LOC(0) }, { location: LOC(1) }], { [PLACES[0].id]: { approved: true, seed: 4 }, [PLACES[1].id]: { approved: false, seed: 2 } }, 'gokyuzu');
  assert.deepStrictEqual(r.map((x) => x.key), [PLACES[0].id, 'base']);
});

test('Yeniden çizim: not ile ya da notsuz; mekân başına 3 hak; sınır aşılınca kullanıcıya bilgi verilir', async () => {
  const start = await req('POST', '/api/videos', { topic: 'Gezegenler', duration: 15 }, cookie);
  const vid = start.data.projectId;
  const waiting = await waitJob(start.data.jobId, cookie, (j) => j.awaitingLocations);
  const id = waiting.locations[1].id; // gokyuzu-gece-semasi
  const url = `/api/videos/${vid}/locations/${id}/redraw`;
  const before = waiting.locations[1].candidates.map((c) => c.svg);

  const r1 = await req('POST', url, {}, cookie); // without a note
  assert.strictEqual(r1.status, 200);
  assert.deepStrictEqual([r1.data.redraws, r1.data.redrawsLeft, r1.data.status, r1.data.candidates.length], [1, 2, 'pending', 2]);
  assert.ok(r1.data.candidates.every((c) => !before.includes(c.svg)), 'yeni adaylar');

  const r2 = await req('POST', url, { note: 'Teleskoplu bir gözlem terası olsun, soğuk gece ışığı.' }, cookie); // with a note
  assert.strictEqual(r2.status, 200);
  assert.match(revisePrompts.at(-1), /Kullanıcının notu: Teleskoplu bir gözlem terası/);
  assert.match(revisePrompts.at(-1), /Videonun konusu: Gezegenler/);
  assert.deepStrictEqual([r2.data.lighting, r2.data.time_of_day, r2.data.motif, r2.data.props], ['soğuk', 'gece', 'uzay', ['teleskop']], 'not mekânın tanımına uygulandı');
  const svg = await req('GET', r2.data.candidates[0].svg, null, cookie);
  assert.match(svg.data, /data-motif="uzay"/, 'yeni tanımla yeniden çizildi');

  const r3 = await req('POST', url, {}, cookie);
  assert.deepStrictEqual([r3.status, r3.data.redrawsLeft], [200, 0]);
  const r4 = await req('POST', url, { note: 'bir kez daha' }, cookie);
  assert.strictEqual(r4.status, 409, 'dördüncü yeniden çizim reddedilir');
  assert.strictEqual(r4.data.code, 'REDRAW_LIMIT');
  assert.match(r4.data.error, /yeniden çizim hakkı doldu \(3\/3\).*adaylardan birini onaylayın/i);
  // the job view tells the panel the same (no right left), and approving still works
  const view = (await req('GET', `/api/jobs/${start.data.jobId}`, null, cookie)).data.locations[1];
  assert.deepStrictEqual([view.redrawsLeft, view.candidates.length], [0, 2]);
  await approveAll(req, (await req('GET', `/api/jobs/${start.data.jobId}`, null, cookie)).data, cookie);
  const done = await waitJob(start.data.jobId, cookie);
  assert.strictEqual(done.status, 'done', done.error);
  assert.strictEqual(renders.at(-1).locations[id].motif, 'uzay', 'notla değişen tanım render\'a girer');
});

test('Konu değişince mekânlar değişir; önceki videonun SVG\'si kullanılmaz (aynı ad bile yeniden çizilir)', async () => {
  const p1 = path.join(userRoot(), video1.projectId, 'locations');
  const videos = fs.readdirSync(userRoot()).filter((d) => /^[a-f0-9]{12}$/.test(d) && d !== video1.projectId);
  assert.strictEqual(videos.length, 1);
  const p2 = path.join(userRoot(), videos[0], 'locations');
  const ids = (d) => Object.keys(JSON.parse(fs.readFileSync(path.join(d, 'index.json'), 'utf8'))).sort();
  assert.notDeepStrictEqual(ids(p1), ids(p2), 'farklı konu → farklı mekânlar');
  assert.ok(ids(p2).includes('uzay-gunes-sistemi') && !ids(p1).includes('uzay-gunes-sistemi'));
  // the one place both topics share (sinif-fen-dersi) was drawn from scratch for the second video
  const shared = PLACES[1].id;
  const svg1 = fs.readFileSync(path.join(p1, `${shared}.svg`), 'utf8');
  const svg2 = fs.readFileSync(path.join(p2, `${shared}.svg`), 'utf8');
  assert.notStrictEqual(svg1, svg2, 'aynı adlı mekân bile yeni videoda yeniden çizildi');
  assert.strictEqual(L.candidateSeed(video1.projectId, shared, 0, 0) === L.candidateSeed(videos[0], shared, 0, 0), false);
  // the second video's render got its own approval, not the first video's
  const v2 = renders.at(-1).locations[shared];
  const v1 = renders[0].locations[shared];
  assert.notStrictEqual(v1.seed, v2.seed);
  // a video's SVG cannot be reached through another video id
  const f1 = fs.readdirSync(p1).find((f) => f.endsWith('.svg') && !fs.existsSync(path.join(p2, f)));
  assert.strictEqual((await req('GET', `/api/videos/${videos[0]}/locations/${f1}`, null, cookie)).status, 404);
  // the prompt does not offer earlier places for reuse
  assert.doesNotMatch(S.buildSystemPrompt({ audience: 'Herkes', duration: 30 }), /onaylanmış mekân|yeniden kullan/);
});

test('Mekânlar yalnızca videos/<id>/locations/ altında saklanır; proje geneline kayıt yok', async () => {
  assert.ok(!fs.existsSync(path.join(userRoot(), 'locations')), 'kullanıcı genelinde mekân klasörü yok');
  const svgs = filesUnder(userRoot()).filter((f) => f.endsWith('.svg') || /locations[\\/]index\.json$/.test(f));
  assert.ok(svgs.length >= 6);
  for (const f of svgs) assert.match(path.relative(userRoot(), f), /^[a-f0-9]{12}[\\/]locations[\\/][^\\/]+$/, f);
  assert.strictEqual((await req('GET', '/api/locations', null, cookie)).status, 404, 'eski kütüphane ucu yok');
  // another user cannot read them
  users.addUser('baskasi', 'dogru-sifre-123');
  const other = await req('POST', '/api/login', { username: 'baskasi', password: 'dogru-sifre-123' });
  assert.strictEqual((await req('GET', `/api/videos/${video1.projectId}/locations/${PLACES[0].id}.svg`, null, other.cookie)).status, 404);
  assert.strictEqual((await req('GET', `/api/videos/${video1.projectId}/locations/${PLACES[0].id}.svg`, null, cookie)).status, 200);
  assert.strictEqual((await req('GET', `/api/videos/${video1.projectId}/locations/..%2F..%2Fusers.json`, null, cookie)).status, 404);
});

test('SVG temizliği: script, olay öznitelikleri, dış bağlantı ve gömülü görsel çıkarılır', () => {
  const dirty = '<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" onload="x()"><script>alert(1)</script><image href="https://e.x/a.png"/><image xlink:href="data:image/png;base64,AAA"/><foreignObject><div>x</div></foreignObject><a href="https://e.x"><rect fill="url(https://e.x/p.svg#g)" onclick="y()"/></a><use href="#ok"/><rect fill="url(#grad)"/><style>@import url(https://e.x/s.css);</style></svg>';
  const clean = sanitizeSvg(dirty);
  assert.ok(isCleanSvg(clean), clean);
  assert.doesNotMatch(clean.replace('xmlns="http://www.w3.org/2000/svg"', ''), /script|onload|onclick|https?:|data:image|foreignObject|<image/);
  assert.match(clean, /href="#ok"/, 'belge içi bağlantı kalır');
  assert.match(clean, /url\(#grad\)/);
  assert.ok(!isCleanSvg(dirty));
});

test('Gerçek SVG plakası: videodaki çizim koduyla; palet, doku (gren) ve vinyet uygulanır; yüz yok, temiz', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'plate-'));
  const store = createLocationStore({ projectDir: () => dir });
  const loc = L.normalizeLocation({ ...PLACES[2] }, 'x', { strict: true });
  const views = store.prepare('u', 'abcdef123456', { scenes: [{ text: 'x', location: loc }] }, { design: { style: 'sinematik', format: 'kare', quality: 'premium', grain: 0.6, vignette: 0.8 }, audience: 'Herkes', plan, topic: 'Antik çağ' });
  assert.strictEqual(views[0].candidates.length, 2);
  const files = views[0].candidates.map((c) => path.join(dir, 'locations', c.svg.split('/').pop().split('?')[0]));
  const [a, b] = files.map((f) => fs.readFileSync(f, 'utf8'));
  assert.match(a, /^<\?xml[^>]*>\n<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg"[^>]*width="1080" height="1080"/);
  assert.ok(a.length > 20000, `çizim içeriği var (${a.length} bayt)`);
  assert.ok(isCleanSvg(a) && isCleanSvg(b), 'betik, dış bağlantı, gömülü görsel yok');
  assert.match(a, /id="plate-grain"/, 'doku (gren)');
  assert.match(a, /id="plate-vignette"/, 'vinyet');
  assert.notStrictEqual(a, b, 'iki aday farklı');
  // the plate draws no character (characters have eyes and a mouth; the plate is only place + objects)
  assert.doesNotMatch(a, /char-|data-character|eye|mouth/i);
  fs.rmSync(dir, { recursive: true, force: true });
});
