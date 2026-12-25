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
