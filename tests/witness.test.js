// Tarih Tanığı: plan denetimi, resim ve klip kontrolü, renk eşitleme, ses ve uçlar. Claude, ekran kartı ve çizim sahtedir.
const { LOC, longText: long, witnessPlan: plan, witnessReply: reply } = require('./helpers/fixtures');
const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), path = require('path'), os = require('os'), { execFileSync } = require('child_process');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tanik-test-'));
Object.assign(process.env, { USERS_FILE: path.join(tmp, 'users.json'), OUT_DIR: path.join(tmp, 'out'), DATA_DIR: path.join(tmp, 'data'), SESSION_SECRET: 'test-secret', ENV_FILE: path.join(tmp, '.env') });
const users = require('../src/users'), { createApp } = require('../server'), P = require('../src/witnessPlan'), G = require('../src/witnessGen'), { mixScenes, makeSound } = require('../src/witnessSound'), { SR } = require('../remotion/pixel/sound');

test('tanık: plan temizlenir; eksik dil, kısa tarif ya da yanlış sahne sayısı geri çevrilir', () => {
  const s = P.cleanPlan(plan(), { sure: 30 }); assert.deepStrictEqual([s.sahneler.length, s.sahneler[0].ortam, s.sahneler[0].olaySn], [5, ['wind', 'fire'], 6]);
  const bad = (f, re) => { const p = plan(); f(p); assert.throws(() => P.cleanPlan(p, { sure: 30 }), re); };
  bad((p) => p.sahneler.pop(), /tam 5 sahne/); bad((p) => { p.sahneler[1].kadraj = 'orta'; }, /kadraj/); assert.match(P.framed(s.sahneler[0], 'resim'), /^Medium close-up.*face is large.*Prehistoric/); assert.match(P.framed(s.sahneler[1], 'hareket'), /^Wide shot.*no face is visible/); assert.strictEqual(P.framed({ resim: 'x' }, 'resim'), 'x'); bad((p) => { p.sahneler[1].yer.en = ''; }, /yer \(en\)/); bad((p) => { p.sahneler[2].resim = 'temple'; }, /çok kısa/); bad((p) => { p.sahneler[0].yer.tr = 'x'.repeat(31); }, /en fazla 30/);
  const p2 = plan(); p2.sahneler[0].olay = 'patlama'; assert.strictEqual(P.cleanPlan(p2, { sure: 30 }).sahneler[0].olay, '');
  const w = P.withTexts(s, s.sahneler.map((x, i) => (i ? {} : { yer: { tr: 'Yeni' }, alt: { tr: '' } }))); assert.deepStrictEqual([w.sahneler[0].yer, w.sahneler[0].alt.tr, w.sahneler[1].yer.tr], [{ tr: 'Yeni', en: 'Place 1' }, '', 'Yer 2']); assert.throws(() => P.withTexts(s, [{ yer: { en: ' ' } }]), /boş olamaz/);
});

test('tanık: uygunsuz konu açıklanır; Claude yalnız var olan adayı seçebilir', async () => {
  await assert.rejects(() => P.planWitness({ konu: 'x', sure: 30 }, { chat: async () => '{"uygunluk":"yok","not":"Uydurma olay."}' }), (e) => /Uydurma olay/.test(e.userMessage));
  const s = P.cleanPlan(plan(), { sure: 30 }); let n = 0; const ask = (...a) => { n = 0; return P.pickImages(s, [{ i: 1, n: 2 }], { chat: async () => JSON.stringify({ secimler: [a[Math.min(n++, a.length - 1)]] }) }); };
  assert.deepStrictEqual(await ask({ sahne: 2, secim: 5 }, { sahne: 2, secim: 1 }), [{ i: 1, k: 1, resim: '' }]); assert.strictEqual((await ask({ sahne: 2, secim: -1, resim: long }))[0].resim, long); await assert.rejects(() => ask({ sahne: 2, secim: -1, resim: 'kısa' }));
});

test('tanık: renk ilk resme çekilir; gri ve değişmemiş görüntü bozulmaz', () => {
  const N = 3000, ref = Buffer.alloc(N * 3), src = Buffer.alloc(N * 3); for (let i = 0; i < N; i++) { const v = 60 + (i % 120), c = i % 2 ? 12 : -12; ref.set([v + c, v, v - c], i * 3); const h = Math.max(0, Math.min(255, 120 + (v - 120) * 1.25)); src.set([h, h, h].map((x, k) => Math.max(0, Math.min(255, x + (k - 1) * -c * 1.5))), i * 3); }
  const R = G.stats(ref), S = G.stats(src), out = G.stats(G.applyGrade(Buffer.from(src), G.gradeOf(S, R))); assert.ok(Math.abs(out.sy - R.sy) < Math.abs(S.sy - R.sy) / 2 && Math.abs(out.sc - R.sc) < 2 && Math.abs(out.y - R.y) < 3, JSON.stringify([R, S, out])); assert.ok(G.applyGrade(Buffer.from([0, 0, 0]), G.gradeOf(S, R)).every((v) => v <= 23), 'siyah griye dönmez');
  const same = G.applyGrade(Buffer.from(ref), G.gradeOf(R, R)); assert.ok(same.every((v, i) => Math.abs(v - ref[i]) <= 1));
});

test('tanık: ham klip düzgün mp4 olur, ilk üç kare atılır; pano bütün kareleri gösterir', async () => {
  const { ffmpegPath, ffprobePath } = require('../server/audio/media'), img = path.join(__dirname, '..', 'web', 'public', 'ink', 'annem.jpg'), raw = path.join(tmp, 'ham.avi'), out = path.join(tmp, 'k.mp4');
  execFileSync(ffmpegPath(), ['-v', 'error', '-y', '-loop', '1', '-framerate', '24', '-t', '2', '-i', img, '-vf', 'scale=320:576', '-c:v', 'mjpeg', '-pix_fmt', 'yuvj420p', '-r', '24', raw]);
  const r = await G.finish(raw, out, [320, 576]); assert.strictEqual(r.sure, 1.88); assert.strictEqual(execFileSync(ffprobePath(), ['-v', 'error', '-select_streams', 'v', '-show_entries', 'stream=width,height,r_frame_rate', '-of', 'csv=p=0', out]).toString().trim(), '320,576,24/1');
  // dik duruyor ve renkler yer değiştirmemiş: klibin karesi kaynağa benzer
  const px = (f) => execFileSync(ffmpegPath(), ['-v', 'error', '-i', f, '-frames:v', '1', '-vf', 'scale=16:28', '-c:v', 'rawvideo', '-pix_fmt', 'rgb24', '-f', 'image2pipe', '-']), a = px(raw), b = px(out); let d = 0; for (let i = 0; i < a.length; i++) d += Math.abs(a[i] - b[i]); assert.ok(d / a.length < 6, String(d / a.length));
  await assert.rejects(() => G.finish(path.join(tmp, 'yok.avi'), out, [320, 576]), /klip/); assert.ok(!fs.existsSync(`${out}.tmp.mp4`));
});

test('tanık: ses taşmaz, olay anı duyulur; eksik ses dosyası hataya yol açmaz', () => {
  const tone = Float32Array.from({ length: SR * 3 }, (_, i) => 0.2 * Math.sin(i / 15)), hit = Float32Array.from({ length: SR }, (_, i) => Math.sin(i / 40) * Math.exp(-i / 8000)), scenes = [0, 1].map((k) => ({ from: k * 5.92, sure: 5.92, ortam: k ? [] : ['fire', 'birds'], olay: k ? '' : 'impact', olaySn: 3 }));
  const [L, R] = mixScenes(scenes, (t) => (t === 'birds' ? null : t === 'impact' ? hit : tone)), lvl = (a, b) => { let s = 0; for (let i = a * SR; i < b * SR; i++) s += L[Math.round(i)] ** 2; return Math.sqrt(s / ((b - a) * SR)); }; let peak = 0; for (const c of [L, R]) for (const v of c) { assert.ok(Number.isFinite(v)); peak = Math.max(peak, Math.abs(v)); }
  assert.strictEqual(L.length, Math.round(11.84 * SR)); assert.ok(peak < 0.96); assert.ok(lvl(3, 3.3) > lvl(1, 2) * 1.6, 'olay duyulur'); assert.ok(lvl(8, 9) > 0.04, 'ortam sesi olmayan sahnede rüzgâr'); assert.ok(mixScenes(scenes, () => null)[0].every((v) => v === 0));
});

test('tanık: ses dosyaları gerçekten okunur; bozuk dosya sessiz video yerine hata verir', async () => {
  const dir = path.join(tmp, 'sesler'), old = process.env.SFX_DIR, tone = Float32Array.from({ length: SR * 3 }, (_, i) => 0.3 * Math.sin(i / 15)), out = path.join(tmp, 'karisim.wav'), scenes = [{ from: 0, sure: 5.92, ortam: ['fire'], olay: 'impact', olaySn: 3 }]; fs.mkdirSync(dir); process.env.SFX_DIR = dir;
  try {
    for (const t of ['wind', 'fire', 'impact']) fs.writeFileSync(path.join(dir, `${t}.wav`), require('../scripts/ink-render').wav(tone, tone)); await makeSound(scenes, out); const b = fs.readFileSync(out), o = b.indexOf('data') + 8; let peak = 0; for (let i = o; i + 1 < b.length; i += 2) peak = Math.max(peak, Math.abs(b.readInt16LE(i))); assert.ok(peak > 3000, String(peak));
    fs.writeFileSync(path.join(dir, 'fire.wav'), 'bozuk'); await assert.rejects(() => makeSound(scenes, out));
  } finally { if (old === undefined) delete process.env.SFX_DIR; else process.env.SFX_DIR = old; }
});

test('tanık uçları: iki dil, denetimden dönen sahne, yarım işi sürdürme, sahne yenileme; başka kullanıcı göremez', async () => {
  users.addUser('ayse', 'sifre123'); users.addUser('baska', 'sifre123'); const drew = [], moved = [], drawn = []; let ready = true, failAt = null, hold = null;
  const app = createApp({ witness: {
    gen: { status: () => ({ hazir: ready, eksik: ready ? 0 : 3 }), drawImage: async ({ prompt, format, out }) => { drew.push([prompt, format]); fs.writeFileSync(out, 'png'); }, still: (s, o) => { fs.writeFileSync(o, 'jpg'); return o; }, clipStills: () => [], board: async (f, o) => { fs.writeFileSync(o, 'pano'); return o; },
      animate: async ({ image, prompt, out }) => { if (hold) await hold; assert.ok(fs.existsSync(image)); moved.push(prompt); if (failAt === moved.length) throw Object.assign(new Error('bellek'), { userMessage: 'Bilgisayarın belleği azaldı.' }); fs.writeFileSync(out, 'klip'); return { sure: 5.92 }; } },
    chat: async (m) => {
      const s = m[0].content, ids = [...m[1].content.matchAll(/^Sahne (\d+):/gm)].map((x) => Number(x[1]));
      if (/Tarih danışmanı/.test(s)) return JSON.stringify({ secimler: ids.map((n) => (n === 2 && !m[1].content.includes('DÜZELTİLDİ') ? { sahne: n, secim: -1, resim: `${long} DÜZELTİLDİ` } : { sahne: n, secim: 1 })) });
      if (/denetliyorsun/.test(s)) return JSON.stringify({ sonuc: ids.map((n) => (n === 3 ? { sahne: n, uygun: false, neden: 'Kolda saat var', hareket: `${long} bare wrists` } : { sahne: n, uygun: true })) });
      if (/yeniden yazıyorsun/.test(s)) return JSON.stringify({ kadraj: 'genis', resim: `${long} GECE`, hareket: `${long} night`, devam: `${long} night ends` }); return JSON.stringify(reply(s));
    },
    sound: async (scenes, out) => { assert.strictEqual(scenes[1].from, 5.92); fs.writeFileSync(out, 'ses'); },
    draw: async ({ story, dil, format, klipler, dir, tmp: t }, { onVideo }) => { for (const k of klipler) assert.ok(fs.existsSync(path.join(dir, k.dosya))); drawn.push([dil, format, story.sahneler[0].yer[dil]]); fs.writeFileSync(`${t}.mp4`, `mp4-${dil}`); fs.writeFileSync(`${t}.jpg`, 'jpg'); await onVideo(`${t}.mp4`, `${t}.jpg`); },
  } });
  const server = app.listen(0); await new Promise((r) => server.once('listening', r)); const base = `http://127.0.0.1:${server.address().port}`;
  const call = async (method, url, body, cookie) => { const r = await fetch(base + url, { method, headers: { ...LOC, ...(cookie ? { cookie } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined }), text = await r.text(); let data = text; try { data = JSON.parse(text); } catch { /* dosya */ } return { status: r.status, data, headers: r.headers }; };
  const login = async (username) => (await call('POST', '/api/login', { username, password: 'sifre123' })).headers.get('set-cookie').split(';')[0], wait = async (c) => { for (let i = 0; i < 300; i++) { const { job } = (await call('GET', '/api/witness/job', null, c)).data; if (['done', 'error', 'cancelled'].includes(job.status)) return job; await new Promise((r) => setTimeout(r, 20)); } throw new Error('iş bitmedi'); };
  try {
    assert.strictEqual((await call('GET', '/api/witness')).status, 401); const a = await login('ayse'), b = await login('baska'), make = (o = {}) => call('POST', '/api/witness', { konu: 'Anadolu', dil: 'ikisi', ...o }, a);
    for (const x of [{ konu: 'x' }, { sure: 31 }, { sure: 42 }, { dil: 'de' }, { format: 'kare' }, { konu: 'k'.repeat(301) }]) assert.strictEqual((await make(x)).status, 400, JSON.stringify(x).slice(0, 40)); ready = false; assert.match((await make()).data.error, /Ek Özellikler sayfasından/); ready = true;
    assert.strictEqual((await make()).status, 202); assert.strictEqual((await wait(a)).hazir, 'draftReady'); assert.strictEqual(drew.length, 0, 'taslak görüntü üretmez'); failAt = 3; const L0 = (await call('GET', '/api/witness', null, a)).data.videos; assert.strictEqual((await call('POST', `/api/witness/${L0[0].id}/onay`, {}, b)).status, 404); await call('POST', `/api/witness/${L0[0].id}/onay`, {}, a); const j1 = await wait(a); assert.deepStrictEqual([j1.status, j1.error], ['error', 'Bilgisayarın belleği azaldı.']); assert.strictEqual(drew.length, 20, '9 sahne x 2 aday + geri çevrilen sahne x 2'); assert.strictEqual(drew.filter(([p]) => /DÜZELTİLDİ/.test(p)).length, 2);
    const L = (await call('GET', '/api/witness', null, a)).data.videos; assert.deepStrictEqual([L.length, L[0].yarim, L[0].videolar], [1, true, []]); const url = `/api/witness/${L[0].id}`; assert.strictEqual((await call('GET', `${url}/video`, null, a)).status, 404);
    failAt = null; assert.strictEqual((await call('POST', `${url}/render`, {}, a)).status, 202); const j2 = await wait(a); assert.deepStrictEqual([j2.status, j2.hazir], ['done', 'askReady'], j2.error); assert.strictEqual(drew.length, 20, 'hazır resimler yeniden çizilmez'); assert.strictEqual(moved.length, 3 + 7 + 2, 'iki hazır klip korunur; 3. sahne iki kez daha denenir'); assert.strictEqual(moved.filter((p) => /bare wrists/.test(p)).length, 2);
    assert.deepStrictEqual(drawn, [], 'düzelmeyen sahne sorulmadan birleşmez'); await call('POST', `${url}/render`, { kabul: [2] }, a); assert.strictEqual((await wait(a)).hazir, null); assert.deepStrictEqual(drawn, [['tr', 'dikey', 'Yer 1'], ['en', 'dikey', 'Place 1']]); let v = (await call('GET', url, null, a)).data; assert.deepStrictEqual([v.videolar, v.yarim, v.sahneler[2].durum.dikey.uyari, v.sahneler[0].durum.dikey.uyari], [['tr-dikey', 'en-dikey'], false, 'Kolda saat var', '']); assert.match(v.aciklama.en, /AI-generated/); assert.strictEqual((await call('GET', `${url}/video?f=en-dikey`, null, a)).data, 'mp4-en'); assert.strictEqual((await call('GET', `${url}/scene/0?f=dikey`, null, a)).status, 200); assert.strictEqual((await call('GET', `${url}/scene/99`, null, a)).status, 404);
    for (const [m, u, x] of [['GET', url], ['GET', `${url}/video`], ['GET', `${url}/scene/0`], ['DELETE', url], ['POST', `${url}/render`, {}]]) assert.strictEqual((await call(m, u, x || null, b)).status, 404, u); assert.strictEqual((await call('GET', '/api/witness/..%2F..%2Fx', null, a)).status, 404);
    const texts = v.sahneler.map(({ yer, alt }) => ({ yer, alt })); texts[0] = { ...texts[0], yer: { ...texts[0].yer, tr: 'Göbeklitepe' } }; assert.strictEqual((await call('POST', `${url}/render`, { sahneler: texts.slice(1) }, a)).status, 400); await call('POST', `${url}/render`, { sahneler: texts }, a); await wait(a); assert.deepStrictEqual(drawn.slice(2), [['tr', 'dikey', 'Göbeklitepe']], 'yalnız değişen dil yeniden birleştirilir'); assert.strictEqual(moved.length, 12);
    assert.strictEqual((await call('POST', `${url}/render`, { yenile: [{ sahne: 9 }] }, a)).status, 400); assert.match((await call('POST', `${url}/render`, { yenile: [{ sahne: 0, istek: 'x'.repeat(401) }] }, a)).data.error, /en fazla 400/); await call('POST', `${url}/render`, { yenile: [{ sahne: 0, istek: 'gece olsun' }] }, a); assert.strictEqual((await wait(a)).status, 'done'); assert.match(drew.at(-1)[0], /^Wide shot.*GECE/); assert.deepStrictEqual([drew.length, moved.length, drawn.length], [22, 13, 5]);
    let go; hold = new Promise((r) => { go = r; }); assert.strictEqual((await call('POST', `${url}/render`, { format: 'yatay' }, a)).status, 202); assert.strictEqual((await make()).status, 409); assert.strictEqual((await call('DELETE', url, null, a)).status, 409); await new Promise((r) => setTimeout(r, 150)); assert.strictEqual((await call('POST', '/api/witness/job/cancel', {}, a)).status, 200); go(); hold = null; await new Promise((r) => setTimeout(r, 80)); v = (await call('GET', url, null, a)).data; assert.deepStrictEqual([v.yarim, v.videolar.length], [true, 2], 'durdurulan iş hazır videoları bozmaz');
    await call('POST', `${url}/render`, {}, a); assert.strictEqual((await wait(a)).hazir, 'askReady'); await call('POST', `${url}/render`, { kabul: [2] }, a); assert.strictEqual((await wait(a)).status, 'done'); assert.strictEqual((await call('GET', url, null, a)).data.videolar.length, 4); const dir = path.join(tmp, 'data', 'witness', 'ayse'); assert.ok(!fs.readdirSync(path.join(dir, L[0].id)).some((f) => /\.jpg$|\.wav$|ham/.test(f)), 'geçici dosya kalmaz'); assert.strictEqual((await call('DELETE', url, null, a)).status, 200); assert.deepStrictEqual(fs.readdirSync(dir), []);
  } finally { server.close(); }
});
