// Gerçekçi Video: plan denetimi, Pexels araması ve indirme güvenliği, klip kesme, ses ve uçlar. Claude, Pexels ve çizim sahtedir.
const { LOC } = require('./helpers/fixtures');
const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), path = require('path'), os = require('os'), { execFileSync } = require('child_process');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'real-test-'));
Object.assign(process.env, { USERS_FILE: path.join(tmp, 'users.json'), OUT_DIR: path.join(tmp, 'out'), DATA_DIR: path.join(tmp, 'data'), SESSION_SECRET: 'test-secret', ENV_FILE: path.join(tmp, '.env'), ADMIN_USER: 'ayse' });
const users = require('../src/users'), { createApp } = require('../server'), F = require('../src/realFootage'), T = require('../src/realThree');
const { cleanPlan, planMessages, translateReal, pickClips, soundOf } = require('../src/realPlan');

const talk = 'Sabahın ilk yudumu beynimizde bir kapıyı aralar', req = { sure: 45, dil: 'tr' };
const plan = (o = {}) => ({ ton: 'umut', baslik: 'Kahve', aciklama: 'Kısa.', cekimler: Array.from({ length: 10 }, (_, i) => ({ metin: talk, yazi: i ? '' : 'Kahvenin sırrı', tarif: 'fincan', arama: ['Coffee cup, close-up!', 'steam'] })), ...o });
const swap = (i, patch) => { const p = plan(); p.cekimler[i] = { ...p.cekimler[i], ...patch }; return p; };
const models = [{ id: 'araba', ad: 'car' }, { id: 'chess_set', ad: 'Chess Set' }];
const pexels = (id, o = {}) => ({ id, url: `https://www.pexels.com/video/coffee-being-poured-${id}/`, duration: 12, image: `https://images.pexels.com/videos/${id}/a.jpg`, user: { name: `Kişi ${id}` }, video_files: [{ file_type: 'video/mp4', width: 1080, height: 1920, fps: 25, link: `https://videos.pexels.com/${id}.mp4` }], ...o });
const reply = (body, o = {}) => new Response(typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body), o);

test('gerçekçi: plan temizlenir; araması olmayan, uzun ya da başlıksız plan geri çevrilir', () => {
  const s = cleanPlan(plan(), req); assert.deepStrictEqual([s.gorunum, s.cekimler.length, s.cekimler[0].arama], ['gercek', 10, ['coffee cup close-up', 'steam']]); assert.strictEqual(cleanPlan(plan({ ton: 'yok' }), req).ton, 'umut');
  const bad = (p, re, r = req) => assert.throws(() => cleanPlan(p, r), re);
  bad({}, /cekimler/); bad(swap(2, { arama: [] }), /arama/); bad(swap(0, { yazi: '' }), /ilk sahnenin/); bad(swap(3, { metin: 'uzun '.repeat(40) }), /en fazla/); bad(plan({ cekimler: plan().cekimler.slice(0, 4) }), /sahne sayısı/); bad(plan({ cekimler: plan().cekimler.map((c) => ({ ...c, metin: 'kısa söz' })) }), /kelime/); bad(plan({ cekimler: plan().cekimler.map((c) => ({ ...c, yazi: 'x' })) }), /yarısında/);
  assert.doesNotThrow(() => cleanPlan(swap(1, { metin: 'Kısa.' }), s, { strict: false }));
  const uc = { model: 'chess_set', hareket: 'zıpla', ortam: 'ev' }, w = cleanPlan(swap(4, { uc }), { ...req, modeller: models }); assert.deepStrictEqual(w.cekimler[4].uc, { model: 'chess_set', ad: 'Chess Set', hareket: 'yorunge', ortam: 'ev' });
  bad(swap(4, { uc: { model: '../x' } }), /3B model yok/, { ...req, modeller: models }); bad(plan({ cekimler: plan().cekimler.map((c) => ({ ...c, uc })) }), /en fazla 2 sahne/, { ...req, modeller: models });
  assert.doesNotMatch(planMessages({ konu: 'kahve', ...req })[0].content, /3B SAHNELER/); assert.match(planMessages({ konu: 'kahve', ...req, modeller: models })[0].content, /chess_set \(Chess Set\)/); assert.deepStrictEqual(T.credits([{ model: 'chess_set' }]), []); assert.match(T.credits([{ model: 'araba' }])[0], /Khronos/);
});

test('gerçekçi: çeviri görüntüleri ve aramaları korur; ses planı karışıma uyar', async () => {
  const s = cleanPlan(plan(), req), en = await translateReal(s, 'en', { chat: async (m) => { const o = JSON.parse(m[1].content); o.cekimler.forEach((c) => { c.metin = 'The first morning sip quietly opens a door in our brain'; }); return JSON.stringify(o); } });
  assert.deepStrictEqual([en.dil, en.cekimler[2].arama], ['en', s.cekimler[2].arama]); assert.strictEqual(en.cekimler[1].yazi, undefined);
  const { mix } = require('../remotion/ink/sound'), { SR } = require('../remotion/pixel/sound'), b = soundOf(s);
  for (const ton of ['umut', 'sakin', 'gerilim']) { const shots = s.cekimler.map((c, i) => ({ from: i * 2, to: i * 2 + 2, start: i * 2 + 0.1, words: [], samples: Float32Array.from({ length: SR }, (_, k) => 0.3 * Math.sin(k / 20)) })), [L] = mix({ shots, seconds: 20, cues: b.CUES, sound: { ...b.sound, ton }, music: true }); let peak = 0, sum = 0; for (const v of L) { peak = Math.max(peak, Math.abs(v)); sum += v * v; } assert.ok(peak < 0.99 && Number.isFinite(sum) && sum > 0, ton); }
});

test('gerçekçi: Pexels sonuçları süzülür, hatalar anlaşılır, yabancı adres indirilmez', async () => {
  const files = [[3840, 2160], [1920, 1080], [1280, 720]].map(([width, height]) => ({ file_type: 'video/mp4', width, height, link: `https://videos.pexels.com/${width}.mp4` })); assert.strictEqual(F.bestFile(files, 'yatay').width, 1920); assert.strictEqual(F.bestFile(files, 'dikey').width, 3840); assert.strictEqual(F.bestFile([{ ...files[0], link: 'https://kotu.example/a.mp4' }], 'yatay'), null);
  for (const u of ['http://videos.pexels.com/a', 'https://pexels.com.kotu.example/a', 'https://127.0.0.1/a', 'file:///a']) assert.strictEqual(F.safeUrl(u), null, u);
  let seen; const L = await F.search('coffee', 'dikey', { key: 'k', fetchImpl: async (u, o) => { seen = [String(u), o.headers.Authorization]; return reply({ videos: [pexels(1), pexels(2, { image: 'https://kotu.example/x.jpg' }), pexels(3, { video_files: [{ file_type: 'video/mp4', width: 320, height: 240, link: 'https://videos.pexels.com/k.mp4' }] })] }); } });
  assert.match(seen[0], /orientation=portrait/); assert.strictEqual(seen[1], 'k'); assert.deepStrictEqual(L.map((c) => [c.id, c.ad, c.kisi]), [['1', 'coffee being poured', 'Kişi 1']]);
  for (const [status, re] of [[401, /geçersiz/], [429, /sınırı/], [500, /yanıt vermiyor/]]) await assert.rejects(() => F.search('x', 'dikey', { key: 'k', fetchImpl: async () => reply('', { status }) }), (e) => re.test(e.userMessage)); await assert.rejects(() => F.search('x', 'dikey', { key: '' }), (e) => e.code === 'NO_KEY');
  assert.strictEqual(F.relevance('turning off bedside lamp', 'langur, monkey, animal, turning, sitting'), -0.35); assert.ok(F.relevance('person sleeping in bed', 'woman, bed, sleep, pillow') >= 0.6); assert.ok(F.relevance('running horses', 'horse, animal, runner') === 1);
  const PX = `1234567-${'a1'.repeat(12)}b`, hit = (id, w, h) => ({ id, pageURL: `https://pixabay.com/videos/id-${id}/`, tags: 'coffee, cup', duration: 12, user: 'Can', videos: { large: { url: '', width: 0, height: 0 }, medium: { url: `https://cdn.pixabay.com/v/${id}.mp4`, width: w, height: h, thumbnail: `https://cdn.pixabay.com/v/${id}.jpg` } } });
  assert.deepStrictEqual([PX, 'a'.repeat(40), 'kısa'].map(F.sourceOf), ['pixabay', 'pexels', null]); let n = 0; const px = async (u) => { n++; seen = String(u); return reply({ hits: [hit(1, 1920, 1080), hit(2, 1080, 1920), hit(3, 640, 360)] }); };
  assert.deepStrictEqual((await F.search('coffee', 'dikey', { key: PX, fetchImpl: px })).map((c) => [c.id, c.kaynak]), [['px2', 'Pixabay'], ['px1', 'Pixabay']]); assert.match(seen, /safesearch=true/);
  process.env.PIXABAY_API_KEY = PX; try { n = 0; await F.search('tea', 'yatay', { fetchImpl: px }); assert.strictEqual((await F.search('tea', 'yatay', { fetchImpl: px }))[0].id, 'px1'); assert.strictEqual(n, 1, 'aynı arama 24 saat saklanır'); await assert.rejects(() => F.search('yeni', 'dikey', { fetchImpl: async () => { throw new Error(`hata ${PX}`); } }), (e) => !e.message.includes(PX)); } finally { delete process.env.PIXABAY_API_KEY; }
  const out = path.join(tmp, 'k.mp4'); await assert.rejects(() => F.download('https://videos.pexels.com/a.mp4', out, { fetchImpl: async () => reply(null, { status: 302, headers: { location: 'http://169.254.169.254/' } }) }), /izin verilmeyen/); await F.download('https://videos.pexels.com/a.mp4', out, { fetchImpl: async () => reply(Buffer.from('veri')) }); assert.strictEqual(fs.readFileSync(out, 'utf8'), 'veri');
  const cand = await F.candidates(['a', 'b'], 'dikey', 8, { key: 'k', want: 2, fetchImpl: async (u) => reply({ videos: /query=a/.test(u) ? [pexels(1, { duration: 5 }), pexels(2, { duration: 2 })] : [pexels(1, { duration: 5 }), pexels(4, { duration: 20 })] }) }); assert.deepStrictEqual(cand.map((c) => c.id), ['4', '1'], 'uzun klip öne geçer, çok kısa elenir');
});

test('gerçekçi: klip biçime göre kesilir, parlaklığı ölçülür; kısa klip olduğu kadar alınır', async () => {
  const { ffmpegPath, ffprobePath } = require('../server/audio/media'), src = path.join(tmp, 'kaynak.mp4'), img = path.join(__dirname, '..', 'web', 'public', 'ink', fs.readdirSync(path.join(__dirname, '..', 'web', 'public', 'ink')).find((f) => f.endsWith('.jpg')));
  execFileSync(ffmpegPath(), ['-v', 'error', '-y', '-loop', '1', '-framerate', '25', '-t', '3', '-i', img, '-vf', 'scale=640:360', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', src]);
  const out = path.join(tmp, 'kesik.mp4'), a = await F.prepare(src, out, 'dikey', 1.5); assert.ok(a.sure > 1.8 && a.sure < 2.1, String(a.sure)); assert.ok(a.lum > 0 && a.lum < 1);
  assert.strictEqual(execFileSync(ffprobePath(), ['-v', 'error', '-select_streams', 'v', '-show_entries', 'stream=width,height,r_frame_rate', '-of', 'csv=p=0', out]).toString().trim(), '1080,1920,30/1'); assert.ok((await F.prepare(src, out, 'yatay', 9)).sure <= 3.1); assert.deepStrictEqual(fs.readdirSync(tmp).filter((f) => /tmp|\.jpg$/.test(f)), []);
});

test('sesli anlatım kapalı: seslendirme çağrılmaz, süre okuma hızına göre çıkar, müzik duyulur düzeydedir', async () => {
  const { plan: soundPlan } = require('../scripts/ink-render'), { mix } = require('../remotion/ink/sound'), s = { ...cleanPlan(plan(), req), anlatim: false, ses: 'ahmet' }, real = global.fetch; global.fetch = () => { throw new Error('ağ kullanılmamalı'); };
  try {
    const p = await soundPlan('tr', s, soundOf(s)); assert.ok(p.seconds > 30 && p.seconds < 65, String(p.seconds)); assert.ok(p.shots.every((q) => q.words.length && q.words.every((w) => w.start >= q.from && w.end <= q.to)));
    const [L] = mix(p); let sum = 0, peak = 0; for (const v of L) { sum += v * v; peak = Math.max(peak, Math.abs(v)); } const rms = Math.sqrt(sum / L.length); assert.ok(rms > 0.06 && peak < 0.99, `${rms} ${peak}`);
  } finally { global.fetch = real; }
});

test('gerçekçi: çekimin kendi sesi korunur ve ölçülür', async () => {
  const { ffmpegPath } = require('../server/audio/media'), { SR } = require('../remotion/pixel/sound'), { wav } = require('../scripts/ink-render'), T1 = Float32Array.from({ length: SR * 2 }, (_, i) => 0.2 * Math.sin(i / 20)), w = path.join(tmp, 'ton.wav'), img = path.join(__dirname, '..', 'web', 'public', 'ink', 'annem.jpg'), src = path.join(tmp, 'sesli.mp4'); fs.writeFileSync(w, wav(T1, T1));
  execFileSync(ffmpegPath(), ['-v', 'error', '-y', '-loop', '1', '-framerate', '25', '-t', '2', '-i', img, '-i', w, '-vf', 'scale=640:360', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', src]); const r = await F.prepare(src, path.join(tmp, 'sesli-k.mp4'), 'yatay', 1); assert.ok(r.ses > 0.08 && r.ses < 0.2, String(r.ses));
});

test('gerçekçi: klip seçimi yalnız var olan adayı kabul eder', async () => {
  const s = cleanPlan(plan(), req), rows = [{ i: 0, list: [{ ad: 'a', sure: 5 }, { ad: 'b', sure: 6 }] }], ask = (...a) => { let n = 0; return pickClips(s, rows, { chat: async () => JSON.stringify({ secimler: [a[Math.min(n++, a.length - 1)]] }) }); };
  assert.deepStrictEqual(await ask({ sahne: 1, secim: 7 }, { sahne: 1, secim: 1 }), [{ i: 0, k: 1, arama: '' }]); assert.deepStrictEqual(await ask({ sahne: 1, secim: -1, arama: 'Hot Coffee' }), [{ i: 0, k: -1, arama: 'hot coffee' }]); await assert.rejects(() => ask({ sahne: 1, secim: 9 }));
});

test('gerçekçi uçları: iki dil ve iki biçim, klip değiştirme, 3B sahne, anahtar; başka kullanıcı göremez', async () => {
  users.addUser('ayse', 'sifre123'); users.addUser('baska', 'sifre123'); const downloads = [], drawn = [], three = []; let hold = null, words = 0;
  const clip = (id) => ({ id: String(id), ad: `klip ${id}`, sure: 12, kapak: `https://images.pexels.com/${id}.jpg`, dosya: `https://videos.pexels.com/${id}.mp4`, sayfa: 'https://www.pexels.com/x', kisi: `Kişi ${id}` });
  const footage = {
    search: async (q, f, o) => { if (o?.key === 'b'.repeat(40)) throw Object.assign(new Error('x'), { userMessage: 'Pexels anahtarı geçersiz.' }); return []; }, sheets: async () => [], candidates: async ([q]) => (q === 'yeni arama' ? [clip(70)] : q === 'latte art' ? [clip(90), clip(91)] : [clip(1), clip(2), ...Array.from({ length: 9 }, (_, i) => clip(10 + i))]),
    download: async (url, file) => { downloads.push(url.match(/(\d+)\.mp4/)[1]); fs.writeFileSync(file, 'ham'); }, prepare: async (src, out, f, need) => { assert.ok(fs.existsSync(src)); fs.writeFileSync(out, 'kesik'); return { sure: need, lum: 0.4, sat: 0.3 }; },
  };
  const app = createApp({ real: {
    footage, three: { status: async () => ({ hazir: true }), catalog: async () => models, renderScene: async (uc, out, o) => { three.push([uc.model, o.format]); o.onProgress(50, 90); fs.writeFileSync(out, 'uc'); return { sure: o.seconds, lum: 0.4, sat: 0.3, tam: true }; } },
    chat: async (m) => { const s = m[0].content; if (/kurgucususun/.test(s)) return JSON.stringify({ secimler: [...m[1].content.matchAll(/Sahne (\d+):/g)].map((x) => (x[1] === '3' && !m[1].content.includes('klip 70') ? { sahne: 3, secim: -1, arama: 'yeni arama' } : { sahne: Number(x[1]), secim: 0 })) }); if (/uyarlarsın/.test(s)) { const o = JSON.parse(m[1].content); o.cekimler.forEach((c) => { c.metin = 'The first morning sip quietly opens a door in our brain'; }); return JSON.stringify(o); } return JSON.stringify({ uygunluk: 'tam', ...(/3B SAHNELER/.test(s) ? swap(4, { uc: { model: 'araba', hareket: 'yaklas', ortam: 'gece' } }) : plan()) }); },
    sound: async (story, out) => { words++; fs.writeFileSync(out, 'ses'); return { frames: 300, shots: story.cekimler.map((_, i) => ({ from: i * 3, to: i * 3 + 3, words: [] })) }; },
    draw: async ({ story, tmp: t, format, klipler, dir }, { onVideo }) => { if (hold) await hold; for (const k of klipler) assert.ok(fs.existsSync(path.join(dir, k.dosya))); drawn.push([story.dil, format, story.ses, klipler.map((k) => k.dosya)]); fs.writeFileSync(`${t}.mp4`, `mp4-${format}`); fs.writeFileSync(`${t}.jpg`, 'jpg'); try { await onVideo(format, `${t}.mp4`, `${t}.jpg`); } finally { for (const x of ['mp4', 'jpg']) fs.rmSync(`${t}.${x}`, { force: true }); } },
  } });
  const server = app.listen(0); await new Promise((r) => server.once('listening', r)); const base = `http://127.0.0.1:${server.address().port}`;
  const call = async (method, url, body, cookie) => { const r = await fetch(base + url, { method, headers: { ...LOC, ...(cookie ? { cookie } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined }), text = await r.text(); let data = text; try { data = JSON.parse(text); } catch { /* dosya */ } return { status: r.status, data, headers: r.headers }; };
  const login = async (username) => (await call('POST', '/api/login', { username, password: 'sifre123' })).headers.get('set-cookie').split(';')[0], wait = async (c) => { for (let i = 0; i < 300; i++) { const { job } = (await call('GET', '/api/real/job', null, c)).data; if (['done', 'error', 'cancelled'].includes(job.status)) return job; await new Promise((r) => setTimeout(r, 20)); } throw new Error('iş bitmedi'); };
  try {
    assert.strictEqual((await call('GET', '/api/real')).status, 401); const a = await login('ayse'), b = await login('baska');
    assert.strictEqual((await call('POST', '/api/real/key', { key: 'a'.repeat(40) }, b)).status, 403); assert.strictEqual((await call('POST', '/api/real/key', { key: 'kısa' }, a)).status, 400); assert.match((await call('POST', '/api/real/key', { key: 'b'.repeat(40) }, a)).data.error, /geçersiz/); assert.ok(!fs.existsSync(process.env.ENV_FILE));
    assert.strictEqual((await call('POST', '/api/real/key', { key: 'a'.repeat(40) }, a)).status, 200); assert.match(fs.readFileSync(process.env.ENV_FILE, 'utf8'), /PEXELS_API_KEY=a{40}/); assert.ok(!JSON.stringify((await call('GET', '/api/real', null, a)).data).includes('a'.repeat(40)), 'anahtar geri gönderilmez');
    const st = (await call('GET', '/api/real/key', null, a)).data; assert.deepStrictEqual([st.var, st.yonetici], [true, true]); assert.ok(!JSON.stringify(st).includes('a'.repeat(20))); assert.ok((await call('GET', '/api/real/key', null, b)).data.kaynaklar.every((k) => k.ipucu === ''));
    assert.strictEqual((await call('DELETE', '/api/real/key/pexels', null, b)).status, 403); assert.strictEqual((await call('DELETE', '/api/real/key/pexels', null, a)).data.var, false); assert.doesNotMatch(fs.readFileSync(process.env.ENV_FILE, 'utf8'), /PEXELS_API_KEY=a/);
    for (const x of [{ konu: 'x' }, { konu: 'kahve', sure: 31 }, { konu: 'kahve', format: 'daire' }, { konu: 'kahve', sesler: { tr: 'yok' } }, { konu: 'k'.repeat(301) }]) assert.strictEqual((await call('POST', '/api/real', x, a)).status, 400, JSON.stringify(x).slice(0, 60));
    assert.strictEqual((await call('POST', '/api/real', { konu: 'kahve', sure: 45, dil: 'ikisi', format: 'ikisi', uc: true, sesler: { tr: 'emel', en: 'ava' } }, a)).status, 202); const job = await wait(a); assert.deepStrictEqual([job.status, job.adimlar], ['done', 4], job.error);
    assert.deepStrictEqual(drawn.map((d) => d.slice(0, 3)), [['tr', 'dikey', 'emel'], ['tr', 'yatay', 'emel'], ['en', 'dikey', 'ava'], ['en', 'yatay', 'ava']]); assert.deepStrictEqual(three, [['araba', 'dikey'], ['araba', 'yatay']], '3B sahne iki dilde bir kez çizilir'); assert.strictEqual(new Set(drawn[0][3]).size, 10, 'aynı klip iki sahnede kullanılmaz'); assert.strictEqual(downloads.length, 18, 'ikinci dil klipleri yeniden indirmez');
    const url = `/api/real/${job.videoId}`, v = (await call('GET', url, null, a)).data; assert.deepStrictEqual([v.dil, v.formatlar, v.diger[0].dil, v.cekimler[4].klip.dikey], ['tr', ['dikey', 'yatay'], 'en', null]); assert.strictEqual(v.cekimler[2].klip.dikey.id, '70', 'beğenilmeyen sahne için yeni aramanın sonucu seçilir'); assert.match(v.aciklama, /Pexels \(Kişi 1, /); assert.match(v.aciklama, /Khronos/); assert.strictEqual((await call('GET', `${url}/video?f=yatay`, null, a)).data, 'mp4-yatay');
    for (const [m, u, x] of [['GET', url], ['GET', `${url}/video`], ['DELETE', url], ['POST', `${url}/search`, { sahne: 0, format: 'dikey', arama: 'latte art' }]]) assert.strictEqual((await call(m, u, x || null, b)).status, 404, u); assert.strictEqual((await call('POST', `${url}/translate`, {}, a)).status, 409);
    const cekimler = v.cekimler.map(({ metin, yazi }) => ({ metin, yazi })), one = (klip, sahne = 1) => call('POST', `${url}/render`, { cekimler, secim: [{ sahne, format: 'dikey', klip }] }, a); assert.strictEqual((await one('90')).status, 400, 'aranmamış klip seçilemez');
    assert.strictEqual((await call('POST', `${url}/search`, { sahne: 1, format: 'dikey', arama: 'ab' }, a)).status, 400); assert.deepStrictEqual((await call('POST', `${url}/search`, { sahne: 1, format: 'dikey', arama: 'Latte Art' }, a)).data.adaylar.map((c) => c.id), ['90', '91']); assert.strictEqual((await call('POST', `${url}/search`, { sahne: 4, format: 'dikey', arama: 'latte art' }, a)).status, 200);
    let go; hold = new Promise((r) => { go = r; }); assert.strictEqual((await one('90')).status, 202); assert.strictEqual((await call('POST', '/api/real', { konu: 'kahve' }, b)).status, 409); assert.strictEqual((await call('DELETE', url, null, a)).status, 409); go(); hold = null; assert.strictEqual((await wait(a)).status, 'done'); assert.strictEqual(downloads.length, 19); assert.strictEqual((await call('GET', url, null, a)).data.cekimler[1].klip.dikey.id, '90');
    await one('91', 4); await wait(a); assert.strictEqual((await call('GET', url, null, a)).data.cekimler[4].klip.dikey.id, '91'); await one(null, 4); await wait(a); assert.strictEqual((await call('GET', url, null, a)).data.cekimler[4].klip.dikey, null, '3B sahneye dönülür'); assert.strictEqual(three.length, 2); assert.strictEqual((await one(null, 1)).status, 400);
    await call('POST', `${url}/render`, { cekimler, anlatim: false, ortam: true }, a); await wait(a); const q = (await call('GET', url, null, a)).data; assert.deepStrictEqual([q.anlatim, q.ortam], [false, true]); await one('90'); await wait(a); assert.strictEqual((await call('GET', url, null, a)).data.anlatim, false, 'seçim korunur');
    hold = new Promise((r) => { go = r; }); await one('90'); await new Promise((r) => setTimeout(r, 60)); assert.strictEqual((await call('POST', '/api/real/job/cancel', {}, a)).status, 200); go(); hold = null; await new Promise((r) => setTimeout(r, 60)); assert.strictEqual((await call('GET', '/api/real/job', null, a)).data.job.status, 'cancelled');
    const dir = path.join(tmp, 'data', 'real', 'ayse'); assert.strictEqual((await call('DELETE', url, null, a)).status, 200); assert.ok(fs.readdirSync(dir).some((f) => f.startsWith('klip-')), 'diğer dil hâlâ kullanıyor'); assert.strictEqual((await call('DELETE', `/api/real/${v.diger[0].id}`, null, a)).status, 200); assert.deepStrictEqual(fs.readdirSync(dir), []); assert.ok(words > 3);
  } finally { server.close(); }
});
