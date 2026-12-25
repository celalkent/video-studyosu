// Tarih Tanığı: sesli anlatım ve müzik. Claude, seslendirme ve ekran kartı sahtedir; ses karışımı gerçektir.
const { LOC } = require('./helpers/fixtures');
const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), path = require('path'), os = require('os');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tanik-ses-'));
Object.assign(process.env, { USERS_FILE: path.join(tmp, 'users.json'), OUT_DIR: path.join(tmp, 'out'), DATA_DIR: path.join(tmp, 'data'), SESSION_SECRET: 'test-secret', ENV_FILE: path.join(tmp, '.env') });
const P = require('../src/witnessPlan'), V = require('../src/witnessVoice'), { castOf } = require('../src/inkVoices'), { SR } = require('../remotion/pixel/sound');

const long = 'Prehistoric workers in capes of brown animal hide pull ropes to raise a huge carved limestone pillar at sunset, barefoot.';
const plan = (n = 5) => ({ uygunluk: 'tam', baslik: { tr: 'Anadolu', en: 'Anatolia' }, aciklama: { tr: 'Kısa.', en: 'Short.' }, sahneler: Array.from({ length: n }, (_, i) => ({ yer: { tr: `Yer ${i + 1}`, en: `Place ${i + 1}` }, alt: { tr: 'MÖ 9500', en: '9500 BC' }, kadraj: 'genis', resim: `${long} no ${i}`, hareket: long, ortam: ['wind'], olay: '', olaySn: 3 })) });
const story = () => P.cleanPlan(plan(), { sure: 30 }), lines = (f = () => ({})) => Array.from({ length: 5 }, (_, i) => ({ sahne: i + 1, tr: `Cümle ${i + 1}.`, en: `Line ${i + 1}.`, ...f(i) }));
const told = () => { const s = story(); s.sahneler.forEach((x, i) => { x.metin = { tr: `Cümle ${i + 1}.`, en: `Line ${i + 1}.` }; }); return Object.assign(s, { anlatim: true, sesler: { tr: 'emel', en: 'ava' } }); };

test('anlatım: cümleler iki dilde yazılır; eksik ya da uzun cümle yeniden sorulur', async () => {
  const bad = [lines((i) => (i === 2 ? { en: '' } : {})), lines((i) => (i === 1 ? { tr: 'a'.repeat(P.LINE_MAX + 1) } : {})), lines()]; let n = 0;
  const out = await P.writeLines(story(), { chat: async () => JSON.stringify({ cumleler: bad[n++] }) }); assert.strictEqual(n, 3); assert.deepStrictEqual(out[4], { tr: 'Cümle 5.', en: 'Line 5.' });
  assert.strictEqual(await P.shortenLine(told(), 0, 'tr', 12, { chat: (() => { const a = ['Bu cümle hâlâ uzun.', 'Kısa cümle.']; return async () => JSON.stringify({ metin: a.shift() }); })() }), 'Kısa cümle.');
});

test('anlatım: kullanıcı cümleyi düzeltir ya da boşaltır; uzun cümle sahne numarasıyla geri çevrilir', () => {
  const s = told(), w = P.withTexts(s, s.sahneler.map((_, i) => (i ? {} : { metin: { tr: '' } }))); assert.deepStrictEqual([w.sahneler[0].metin, w.sahneler[1].metin.tr], [{ tr: '', en: 'Line 1.' }, 'Cümle 2.']);
  assert.throws(() => P.withTexts(s, [{}, {}, { metin: { en: 'x'.repeat(P.LINE_MAX + 1) } }]), /3\. sahne anlatım/); assert.ok(!('metin' in P.withTexts(story(), []).sahneler[0]), 'yazılmamış cümle yazılmamış kalır');
});

test('anlatım: seçilen ses, o dilin cümlesini belgesel temposuyla okur; boş cümle okunmaz', () => {
  const s = told(); s.sahneler[1].metin.en = ''; const x = V.spoken(s, 'en'); assert.strictEqual(x.cekimler.length, 4); const c = castOf(x, 0); assert.deepStrictEqual([c.text, c.voice, c.kaynak, c.emotion], ['Line 1.', 'en-US-AvaMultilingualNeural', 'edge', null]); assert.ok(c.rate < 1.1);
});

const sn = (x) => new Float32Array(Math.round(x * SR)), sures = [5.92, 5.92, 5.92, 5.92, 5.92];
const speak = (s, length, o = {}) => V.speakLines(s, 'tr', sures, { say: async (c) => sn(length(c.text)), stretch: (a, k) => sn(a.length / SR / k), shorten: async () => { throw new Error('gerekmemeli'); }, ...o });
test('anlatım: cümle sahneye sığar; az taşan hızlanır, çok taşan kısaltılır, boş olan sessiz geçer', async () => {
  const s = told(), R = V.room(5.92, false); s.sahneler[1].metin.tr = ''; let asked = null;
  const out = await speak(s, (t) => ({ 'Cümle 1.': 3, 'Cümle 3.': R * 1.05, 'Cümle 4.': R * 1.6, 'Kısa.': 4 }[t] || 2), { shorten: async (i, max) => { asked = [i, max]; return 'Kısa.'; } });
  assert.strictEqual(out[0].length, 3 * SR); assert.strictEqual(out[1], null); assert.strictEqual(s.sahneler[3].metin.tr, 'Kısa.'); assert.strictEqual(s.sahneler[3].metin.en, 'Line 4.'); assert.strictEqual(asked[0], 3); assert.ok(asked[1] < 'Cümle 4.'.length / 1.5);
  out.forEach((a, i) => a && assert.ok(a.length / SR <= V.room(5.92, i === 4) + 0.01, `sahne ${i + 1}`)); assert.ok(V.room(5.92, true) < R, 'son sahnede ses kararmadan biter');
});
test('anlatım: kısaltılamayan uzun cümle hangi sahnede olduğunu söyler; biraz uzunsa hızlanarak kurtulur', async () => {
  const fail = { shorten: async () => { throw new Error('Claude yok'); } }, R = V.room(5.92, false);
  await assert.rejects(() => speak(told(), (t) => (t === 'Cümle 3.' ? R * 1.6 : 2), fail), (e) => /3\. sahne/.test(e.userMessage));
  assert.ok((await speak(told(), (t) => (t === 'Cümle 3.' ? R * 1.2 : 2), fail))[2].length / SR <= R + 0.01);
});
test('anlatım: hızlandırma süreyi kısaltır, sesin perdesini değiştirmez', () => {
  const a = Float32Array.from({ length: SR * 2 }, (_, i) => 0.4 * Math.sin((i * 2 * Math.PI * 220) / SR)), b = V.stretch(a, 1.25); assert.ok(Math.abs(b.length / SR - 1.6) < 0.06, String(b.length / SR));
  let z = 0; for (let i = SR >> 1; i < SR; i++) if (b[i - 1] < 0 && b[i] >= 0) z++; assert.ok(Math.abs(z * 2 - 220) < 8, String(z * 2));
});

const { mixScenes, score, makeSoundApart } = require('../src/witnessSound');
const scenes = [0, 1, 2].map((k) => ({ from: k * 5.92, sure: 5.92, ortam: ['wind'], olay: '', olaySn: 3 })), noise = Float32Array.from({ length: SR * 3 }, (_, i) => 0.2 * Math.sin(i / 15)), bank = (t) => (t === 'wind' ? noise : null);
const lvl = (a, from, to) => { let s = 0; const x = Math.round(from * SR), y = Math.round(to * SR); for (let i = x; i < y; i++) s += a[i] ** 2; return Math.sqrt(s / (y - x)); }, dB = (r) => 20 * Math.log10(r);
test('ses: seçenek yoksa çıktı bugünküyle aynıdır; müzik eklenince her sahnede duyulur ve taşmaz', () => {
  const plain = mixScenes(scenes, bank), none = mixScenes(scenes, bank, { lines: null, music: null }); assert.deepStrictEqual(none[0], plain[0]); assert.ok(plain[0].some((v) => v), 'ortam sesi var');
  const m = score(scenes, 7), out = mixScenes(scenes, () => null, { music: m }); assert.strictEqual(m[0].length, plain[0].length); for (const s of scenes) assert.ok(lvl(out[0], s.from + 1, s.from + 5) > 0.02, `sahne ${s.from}`); for (const c of mixScenes(scenes, bank, { music: m })) for (const v of c) assert.ok(Number.isFinite(v) && Math.abs(v) < 0.98);
  assert.notDeepStrictEqual(score(scenes, 8)[0].slice(0, SR * 3), m[0].slice(0, SR * 3), 'her videonun müziği farklı');
});
test('ses: konuşma sahne açıldıktan sonra başlar, konuşurken arka plan kısılır, sonra geri açılır', () => {
  const talk = Float32Array.from({ length: SR * 3 }, (_, i) => 0.3 * Math.sin((i * 2 * Math.PI * 3000) / SR)), music = score(scenes, 7), base = mixScenes(scenes, bank, { music }), out = mixScenes(scenes, bank, { music, lines: [null, talk, null] });
  const low = (a) => { let y = 0, z = 0; return a.map((v) => { y += 0.05 * (v - y); z += 0.05 * (y - z); return z; }); }, A = low(base[0]), B = low(out[0]), at = 5.92 + V.START; // alçak geçiren: 3 kHz'lik "konuşma" elenir, arka plan kalır
  assert.ok(dB(lvl(B, at + 0.8, at + 2.6) / lvl(A, at + 0.8, at + 2.6)) < -4, 'arka plan kısılır'); assert.ok(Math.abs(dB(lvl(B, 1, 5) / lvl(A, 1, 5))) < 1, 'konuşmasız sahne aynı kalır'); assert.ok(dB(lvl(B, 14, 16.5) / lvl(A, 14, 16.5)) > -1.5, 'sonra geri açılır');
  assert.ok(lvl(out[0], at + 0.5, at + 2.5) > lvl(base[0], at + 0.5, at + 2.5) * 1.5, 'konuşma öne çıkar'); assert.ok(Math.abs(dB(lvl(out[0], 5.92, at - 0.02) / lvl(base[0], 5.92, at - 0.02))) < 0.5, 'konuşma erken başlamaz'); assert.ok(out[0].every((v) => Math.abs(v) < 0.98));
});
test('ses: karışım ayrı süreçte hazırlanır, geçici dosya bırakmaz; hata bildirilir', async () => {
  const dir = path.join(tmp, 'sesler'), out = path.join(tmp, 'karisim.wav'), old = process.env.SFX_DIR; fs.mkdirSync(dir); fs.writeFileSync(path.join(dir, 'wind.wav'), require('../scripts/ink-render').wav(noise, noise)); process.env.SFX_DIR = dir;
  try {
    let child = null; await makeSoundApart(scenes, out, { lines: [null, noise, null], seed: 7, onChild: (c) => { child = c; } }); assert.ok(child.pid); assert.strictEqual(fs.statSync(out).size, 44 + Math.round(17.76 * SR) * 4); assert.deepStrictEqual(fs.readdirSync(tmp).filter((f) => f.startsWith('karisim.wav')), ['karisim.wav']);
    fs.writeFileSync(path.join(dir, 'wind.wav'), 'bozuk'); await assert.rejects(() => makeSoundApart(scenes, out, {}));
  } finally { if (old === undefined) delete process.env.SFX_DIR; else process.env.SFX_DIR = old; }
});

const users = require('../src/users'), { createApp } = require('../server');
test('uçlar: anahtarlar baştan kapalı; hazır videoda değişiklik görüntü üretmez, yalnız gereken dil yenilenir', async () => {
  users.addUser('ayse', 'sifre123'); let made = 0, wrote = 0, quota = null, holdSay = null; const drawn = [], sounds = [], said = [];
  const app = createApp({ witness: {
    gen: { status: () => ({ hazir: true, eksik: 0 }), drawImage: async ({ out }) => { made++; fs.writeFileSync(out, 'png'); }, still: (s, o) => { fs.writeFileSync(o, 'jpg'); return o; }, clipStills: () => [], board: async (f, o) => { fs.writeFileSync(o, 'pano'); return o; }, animate: async ({ out }) => { made++; fs.writeFileSync(out, 'klip'); return { sure: 5.92 }; } },
    chat: async (m) => { const s = m[0].content, ids = [...m[1].content.matchAll(/^Sahne (\d+):/gm)].map((x) => Number(x[1])); if (/metin yazarısın/.test(s)) { wrote++; return JSON.stringify({ cumleler: lines() }); } if (/Tarih danışmanı/.test(s)) return JSON.stringify({ secimler: ids.map((n) => ({ sahne: n, secim: 0 })) }); if (/denetliyorsun/.test(s)) return JSON.stringify({ sonuc: ids.map((n) => ({ sahne: n, uygun: true })) }); return JSON.stringify(plan()); },
    sound: async (sc, out, o) => { sounds.push([o.lines ? o.lines.length : null, o.seed !== null]); fs.writeFileSync(out, 'ses'); },
    voiceCheck: async (x) => { if (quota) throw Object.assign(new Error('kota'), { userMessage: quota }); assert.strictEqual(x.gorunum, 'tanik'); },
    speak: async (story, dil, sures, { check }) => { said.push([dil, story.sesler[dil], story.sahneler[0].metin[dil]]); if (holdSay) await holdSay; check(); return sures.map(() => new Float32Array(10)); },
    draw: async ({ dil, format, tmp: t }, { onVideo }) => { drawn.push(`${dil}-${format}`); fs.writeFileSync(`${t}.mp4`, 'mp4'); fs.writeFileSync(`${t}.jpg`, 'jpg'); await onVideo(`${t}.mp4`, `${t}.jpg`); },
  } });
  const server = app.listen(0); await new Promise((r) => server.once('listening', r)); const base = `http://127.0.0.1:${server.address().port}`; let cookie = '';
  const call = async (method, url, body) => { const r = await fetch(base + url, { method, headers: { ...LOC, ...(cookie ? { cookie } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined }); return { status: r.status, data: await r.json(), headers: r.headers }; };
  const wait = async () => { for (let i = 0; i < 300; i++) { const { job } = (await call('GET', '/api/witness/job')).data; if (['done', 'error', 'cancelled'].includes(job.status)) return job; await new Promise((r) => setTimeout(r, 15)); } throw new Error('iş bitmedi'); };
  try {
    cookie = (await call('POST', '/api/login', { username: 'ayse', password: 'sifre123' })).headers.get('set-cookie').split(';')[0]; const make = (o = {}) => call('POST', '/api/witness', { konu: 'Anadolu', sure: 30, dil: 'ikisi', ...o });
    // varsayılan: ikisi de kapalı, iki dil tek karışım
    assert.strictEqual((await make()).status, 202); assert.strictEqual((await wait()).status, 'done'); const L = (await call('GET', '/api/witness')).data; assert.ok(L.voices.tr.length >= 4); const url = `/api/witness/${L.videos[0].id}`, get = async () => (await call('GET', url)).data, put = (b) => call('POST', `${url}/render`, b);
    let v = await get(); assert.deepStrictEqual([v.anlatim, v.muzik, wrote, sounds, v.sahneler[0].metin], [false, false, 0, [[null, false]], null]); assert.ok(v.voices.en.length >= 4 && v.sinir.metin === P.LINE_MAX);
    const n = made; drawn.length = sounds.length = 0;
    // müzik: iki dil de yenilenir, görüntü üretilmez
    await put({ muzik: true }); assert.strictEqual((await wait()).status, 'done'); assert.deepStrictEqual([made, drawn, sounds], [n, ['tr-dikey', 'en-dikey'], [[null, true]]]);
    // hak yetmiyor: hazır videolar durur, ayar değişmez
    quota = 'ElevenLabs karakter hakkınız bu videoya yetmiyor.'; await put({ anlatim: true }); let j = await wait(); assert.deepStrictEqual([j.status, j.error], ['error', quota]); v = await get(); assert.deepStrictEqual([v.videolar, v.anlatim, v.yarim], [['tr-dikey', 'en-dikey'], false, false]); quota = null;
    // anlatım: cümleler sonradan yazılır, dil başına ayrı karışım
    const w0 = wrote; drawn.length = sounds.length = 0; await put({ anlatim: true, sesler: { tr: 'emel' } }); assert.strictEqual((await wait()).status, 'done'); v = await get(); assert.deepStrictEqual([v.anlatim, v.muzik, v.sahneler[1].metin, wrote - w0, sounds.length, made], [true, true, { tr: 'Cümle 2.', en: 'Line 2.' }, 1, 2, n]); assert.deepStrictEqual(said, [['tr', 'emel', 'Cümle 1.'], ['en', 'andrew', 'Line 1.']]);
    // yalnız Türkçe cümle ya da ses değişti
    const texts = v.sahneler.map(({ yer, alt, metin }) => ({ yer, alt, metin })); texts[0].metin = { ...texts[0].metin, tr: 'Yeni.' }; drawn.length = 0; await put({ sahneler: texts }); await wait(); assert.deepStrictEqual(drawn, ['tr-dikey']); await put({ sesler: { tr: 'ahmet', en: 'andrew' } }); await wait(); assert.deepStrictEqual(drawn, ['tr-dikey', 'tr-dikey']); assert.strictEqual(wrote - w0, 1, 'cümleler bir kez yazılır');
    assert.strictEqual((await put({ sesler: { tr: 'yok' } })).status, 400); assert.strictEqual((await make({ sesler: { en: 'yok' } })).status, 400); texts[0].metin = { tr: 'x'.repeat(P.LINE_MAX + 1), en: '' }; assert.match((await put({ sahneler: texts })).data.error, /1\. sahne anlatım/);
    // seslendirme sırasında durdurma, sonra kaldığı yerden
    let go; holdSay = new Promise((r) => { go = r; }); await put({ sesler: { en: 'ava' } }); await new Promise((r) => setTimeout(r, 80)); assert.strictEqual((await call('GET', '/api/witness/job')).data.job.status, 'ses'); assert.strictEqual((await call('POST', '/api/witness/job/cancel', {})).status, 200); go(); holdSay = null; await new Promise((r) => setTimeout(r, 60)); v = await get(); assert.deepStrictEqual([v.yarim, v.videolar], [true, ['tr-dikey']]); await put({}); assert.strictEqual((await wait()).status, 'done'); assert.strictEqual((await get()).yarim, false);
    // kapatınca cümleler saklanır, konuşma gider
    sounds.length = 0; await put({ anlatim: false }); await wait(); v = await get(); assert.deepStrictEqual([sounds, v.sahneler[0].metin.tr, made], [[[null, true]], 'Yeni.', n]);
    // yeni videoda anlatım: hak yoksa hiçbir görüntü üretilmez
    quota = 'Hak yok.'; await make({ anlatim: true, muzik: true }); j = await wait(); assert.deepStrictEqual([j.status, j.error, made], ['error', 'Hak yok.', n]);
  } finally { server.close(); }
});

test('panel: Tarih Tanığı işinin her aşaması "sürüyor" sayılır ve iki dilde adı vardır', () => {
  const src = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8'), stages = [...new Set([...`${src('src/witnessVideo.js')}${src('src/sceneMaker.js')}`.matchAll(/(?:stage\((?:job, )?|each\()'(\w+)'/g)].map((m) => m[1]))], running = src('web/src/pages/InkPage.jsx').match(/const RUNNING = \[([^\]]+)\]/)[1];
  assert.ok(stages.includes('ses') && stages.includes('render'), stages.join()); for (const s of stages) { assert.ok(running.includes(`'${s}'`), `RUNNING: ${s}`); for (const l of ['tr', 'en']) { const w = require(`../web/src/i18n/${l}.json`).witness; assert.ok(w.stage[s] && w.stageHint[s], `${l}: ${s}`); } }
});
