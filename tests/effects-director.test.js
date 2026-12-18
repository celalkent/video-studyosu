// Efekt yönetmeni: kurallar + yapay zekâ, sınırlar, önbellek, sesler; sunucuda üretim akışına bağlantı.
const { LOC } = require('./helpers/fixtures');
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'efekt-'));
process.env.USERS_FILE = path.join(tmp, 'users.json');
process.env.OUT_DIR = path.join(tmp, 'out');
process.env.CHARACTERS_DIR = path.join(tmp, 'characters');
process.env.BATCHES_DIR = path.join(tmp, 'batches');
process.env.SESSION_SECRET = 'test-secret';

const E = require('../src/effects');
const { requestJson } = require('../src/script');
const { silentTimeline } = require('../remotion/timeline');
const users = require('../src/users');
const { createApp } = require('../server');
users.addUser('efektci', 'dogru-sifre-123');

const TEXTS = ['Yağmur damlaları toprağa düşer ve bitkiler suyu emer.', 'Bir ağaç günde yaklaşık 400 litre su buharlaştırabilir.', 'Peki bu su nereye gider?', 'Fotosentez sayesinde bitkiler güneş ışığını besine çevirir.'];
const scenes = TEXTS.map((text, i) => ({ text, seconds: 5, location: LOC(i) }));
const quiet = { warn() {}, info() {} };

test('directEffects: kurallar + yapay zekâ birleşir, geçersiz öneri atılır, aynı metinde önceki sonuç kullanılır', async () => {
  let calls = 0;
  const chat = async (m) => {
    calls++;
    assert.match(m[0].content, /efekt yönetmeni/);
    return JSON.stringify({ cues: [{ scene: 4, effect: 'word_pop', word: 'Fotosentez', text: 'Fotosentez' }, { scene: 9, effect: 'flash' }, { scene: 1, effect: 'uydurma' }] });
  };
  const r = await E.directEffects({ scenes }, { level: 'normal', audience: 'Herkes', chat, requestJson, log: quiet });
  const fx = r.cues.map((c) => `${c.scene}:${c.effect}`);
  assert.ok(fx.includes('0:rain'), 'kural: yağmur');
  assert.ok(fx.includes('1:counter'), 'kural: sayı sayacı');
  assert.ok(fx.includes('2:icon'), 'kural: soru simgesi');
  assert.ok(fx.includes('3:word_pop'), 'yapay zekâ: vurgu');
  assert.ok(!fx.some((x) => x.startsWith('8:')));
  assert.strictEqual(r.cues.find((c) => c.effect === 'counter').value, 400);
  const again = await E.directEffects({ scenes }, { level: 'normal', audience: 'Herkes', chat, requestJson, previous: r, log: quiet });
  assert.strictEqual(again, r);
  assert.strictEqual(calls, 1, 'metin değişmedi: yeni çağrı yok');
  const off = await E.directEffects({ scenes }, { level: 'off', chat, requestJson });
  // chat verilmezse requestJson varsayılan modeli kullanır (yapay zekâ adımı atlanmaz)
  let defaultUsed = 0;
  const rj = async (m, v, o) => { if (!o.chat) defaultUsed++; return { cues: [] }; };
  await E.directEffects({ scenes: scenes.slice(1) }, { level: 'normal', requestJson: rj, log: quiet });
  assert.strictEqual(defaultUsed, 1);
  assert.deepStrictEqual(off.cues, []);
});

test('directEffects: yapay zekâ hata verirse yalnızca kurallar', async () => {
  const warns = [];
  const r = await E.directEffects({ scenes }, { level: 'az', audience: 'Herkes', chat: async () => { throw new Error('503'); }, requestJson, log: { warn: (m) => warns.push(m), info() {} } });
  assert.ok(r.cues.length >= 1 && r.cues.every((c) => c.source === 'rule'));
  assert.ok(warns.some((w) => /yalnızca kurallar/.test(w)));
});

test('buildEffectSounds: her sesli efekt için dosya ve kare aralığı; üretilemeyen sayılır', async () => {
  const timing = silentTimeline(scenes, 30);
  const cues = [{ id: 'e1', scene: 0, effect: 'rain', word: 0, sfx: 'rain' }, { id: 'e2', scene: 3, effect: 'word_pop', word: 0, text: 'X', sfx: 'pop' }, { id: 'e3', scene: 1, effect: 'counter', word: 0, value: 5, sfx: 'tick' }];
  const asked = [];
  const r = await E.buildEffectSounds(cues, timing, { fps: 30, generateSfx: async (tag, sec) => { asked.push([tag, sec]); return tag === 'tick' ? null : `/x/${tag}.wav`; } });
  assert.strictEqual(r.failed, 1);
  assert.deepStrictEqual(r.sounds.map((s) => [s.tag, s.texture]), [['rain', true], ['pop', false]]);
  assert.ok(r.sounds[0].dur > r.sounds[1].dur, 'doku sesi sahne boyunca');
  assert.ok(asked.every(([, s]) => s >= 0.3));
});

test('sunucu: efekt düzeyi seçilince efektler hesaplanır, render ve sürüme gider; eski sahne sesi kullanılmaz', async () => {
  const wav = path.join(tmp, 'pop.wav');
  fs.writeFileSync(wav, Buffer.alloc(100));
  const rendered = [];
  const chat = async (msgs) => {
    const sys = msgs[0].content;
    if (sys.startsWith('Sen eğitici video senaryolarının seslendirme metnini düzelten')) return '{"fixes": []}';
    if (sys.includes('yazım ve anlam denetçisisin')) return '{"scenes": []}';
    if (sys.includes('efekt yönetmeni')) return JSON.stringify({ cues: [{ scene: 3, effect: 'light_burst', word: 'güneş' }] });
    return JSON.stringify({
      title: 'Bitkiler ve su',
      plan: { mood: 'sıcak', palette: ['#f4a261', '#e9c46a', '#fff1e0'], characters: ['ogretmen'], background: 'ic-mekan' },
      scenes: TEXTS.map((t, i) => ({ seconds: 5, location: LOC(i), narration: t, motion: 'zoom-in', character_pose: 'talk', sfx: 'bell' })),
    });
  };
  const app = createApp({
    chat, writerChat: null, generateSfx: async () => wav, qualityReport: () => ({ status: 'ok', checks: [] }),
    renderVideo: async (s, file, h = {}) => { h.onStart?.(); rendered.push(s); fs.writeFileSync(file, 'mp4'); },
    buildAudio: async (s) => ({ scenes: s.scenes, audio: { narration: null, sfx: [{ scene: 0, file: wav, tag: 'bell' }] }, warnings: [] }),
  });
  const server = app.listen(0);
  await new Promise((r) => server.once('listening', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    const login = await fetch(`${base}/api/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: 'efektci', password: 'dogru-sifre-123' }) });
    const cookie = login.headers.get('set-cookie').split(';')[0];
    const req = async (method, url, body) => { const r = await fetch(base + url, { method, headers: { 'Content-Type': 'application/json', Cookie: cookie }, body: body ? JSON.stringify(body) : undefined }); return { status: r.status, data: await r.json() }; };
    const r = await req('POST', '/api/videos', { topic: 'Bitkiler suyu nasıl taşır', duration: 30, audience: 'Herkes', styleProfileId: 'builtin-sade', narration: false, format: 'dikey', autoApproveLocations: true, effects: 'normal' });
    assert.strictEqual(r.status, 202, JSON.stringify(r.data));
    let job;
    for (let i = 0; i < 300; i++) {
      job = (await req('GET', `/api/jobs/${r.data.jobId}`)).data;
      if (['done', 'error'].includes(job.status)) break;
      await new Promise((x) => setTimeout(x, 30));
    }
    assert.strictEqual(job.status, 'done', job.error);
    const props = rendered[0];
    assert.ok(props.effects && props.effects.cues.length >= 3, 'efektler render özelliklerinde');
    assert.ok(props.effects.cues.some((c) => c.effect === 'light_burst'));
    assert.deepStrictEqual(props.audio.sfx, [], 'efekt sesleri varken sahne başına eski ses yok');
    assert.ok(props.audio.fx.length >= 1 && props.audio.fx[0].src.startsWith('data:audio/wav'));
    const project = JSON.parse(fs.readFileSync(path.join(process.env.OUT_DIR, 'efektci', r.data.projectId, 'project.json'), 'utf8'));
    assert.strictEqual(project.versions[0].effects.level, 'normal');
    assert.strictEqual(project.versions[0].design.effects, 'normal');
  } finally {
    app.locals.batches.stop();
    server.close();
  }
});

test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
