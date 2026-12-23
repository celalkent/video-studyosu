// Hedef kelime sayısı sınanır: sağlayıcının tempo çarpanı bu dosyada kapalıdır
process.env.SCRIPT_TTS_PACE = 'off';
// Madde 3: seslendirme süresi. Ölçülen sapmaya göre: ≤%10 devam, %10-15 hız +%15'e kadar, sonra metin en fazla
// 2 kez kısaltılır; yine sığmazsa iş durur, panelde "Metin kısaltılmalı, seçilen süre (15 sn) aşıldı" görünür.
// Video üretilmez, seçilen süre değişmez. Ağ kullanmaz (sahte ses ve sahte yapay zekâ).
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'narration-fit-test-'));
process.env.USERS_FILE = path.join(tmp, 'users.json');
process.env.OUT_DIR = path.join(tmp, 'out');
process.env.SESSION_SECRET = 'test-secret';

const { fitNarration } = require('../src/narrationFit');
const S = require('../src/script');
const { buildTimeline } = require('../remotion/timeline');
const CFG = require('../remotion/audioConfig');
const { LOC, approveAll, withProfile } = require('./helpers/fixtures');

const quiet = { warn() {}, log() {}, error() {} };
const words = (n) => `${Array.from({ length: n - 1 }, () => 'kelime').join(' ')} son.`;
const scriptOf = (counts) => ({ title: 'T', plan: {}, scenes: counts.map((n, i) => ({ seconds: 5, text: words(n), location: LOC(i) })) });
const totalWords = (sc) => sc.scenes.reduce((a, s) => a + S.wordCount(s.text), 0);

// Sahte ses: konuşma süresi = kelime / (2,5 × hız). Zaman çizelgesi gerçek (buildTimeline).
function fakeAudio(log = []) {
  return async (script, design, audience, duration) => {
    const rate = Number(design.speechRate) || 1;
    const segs = script.scenes.map((s) => ({ text: s.text, seconds: S.wordCount(s.text) / (2.5 * rate) }));
    log.push({ rate, words: totalWords(script) });
    const timing = buildTimeline(segs, duration, { fps: 30, lead: CFG.LEAD_SEC, tail: CFG.TAIL_SEC, maxSpeedup: CFG.MAX_SPEEDUP, maxDeviation: CFG.MAX_DEVIATION });
    return { scenes: script.scenes, audio: { narration: { file: 'x' } }, timing, warnings: timing.warning ? [timing.warning] : [], total: timing.total };
  };
}
const dev = (w, d = 15, rate = 1) => (CFG.LEAD_SEC + w / (2.5 * rate) + CFG.TAIL_SEC - d) / d;

test('Hedef kelime = süre × 2,5 × 0,9 ve prompt\'a yazılır', () => {
  assert.deepStrictEqual([15, 30, 45, 60].map((d) => S.targetWords(d)), [34, 68, 101, 135]);
  assert.match(S.buildSystemPrompt({ audience: 'Herkes', duration: 15 }), /KELİME HEDEFİ: bütün videoda toplam yaklaşık 34 kelime/);
  assert.strictEqual(S.targetWords(15, 'en'), null);
});

test('a) Sapma ≤ %10: devam, ek üretim yok, video tam seçilen süre', async () => {
  const log = [];
  const r = await fitNarration({ script: scriptOf([11, 11, 11]), design: {}, duration: 15, buildAudio: fakeAudio(log), shorten: () => assert.fail('kısaltma istenmemeli'), log: quiet });
  assert.ok(dev(33) <= 0.1);
  assert.strictEqual(log.length, 1);
  assert.strictEqual(r.built.timing.total, 15);
});

test('b) Sapma %10-15: konuşma hızı en fazla +%15 artırılarak yeniden üretilir', async () => {
  const log = [];
  const s = scriptOf([14, 13, 13]); // 40 kelime → 16 sn konuşma + gecikme/kuyruk → sapma ≈ %10,7
  const d0 = dev(40);
  assert.ok(d0 > 0.1 && d0 <= 0.15, String(d0));
  const r = await fitNarration({ script: s, design: { speechRate: 1 }, duration: 15, buildAudio: fakeAudio(log), shorten: () => assert.fail('kısaltma istenmemeli'), log: quiet });
  assert.strictEqual(log.length, 2);
  assert.ok(log[1].rate > 1 && log[1].rate <= 1.15 + 1e-9, `hız ${log[1].rate}`);
  assert.strictEqual(r.built.timing.total, 15, 'seçilen süre değişmedi');
  assert.ok(r.built.warnings.some((w) => /konuşma hızı %\d+ artırıldı/.test(w)));
});

test('c) Hâlâ uzunsa yapay zekâdan "şu sahneleri kısalt, hedef X kelime" istenir (en fazla 2 kez); sığınca devam', async () => {
  const asked = [];
  const chat = async (msgs) => {
    asked.push(msgs[msgs.length - 1].content);
    return JSON.stringify({ scenes: [1, 2, 3].map((index) => ({ index, narration: 'Kalp kelime bütün vücuda pompalar.' })) });
  };
  const s = { ...scriptOf([20, 20, 20]), scenes: scriptOf([20, 20, 20]).scenes };
  const r = await fitNarration({ script: s, design: {}, duration: 15, buildAudio: fakeAudio(), targetWords: (d) => S.targetWords(d),
    shorten: (sc, o) => S.shortenNarration(sc, { ...o, language: 'tr' }, { chat, log: quiet }), log: quiet });
  assert.strictEqual(asked.length, 1);
  assert.match(asked[0], /Toplam hedef kelime sayısı: \d+/);
  assert.match(asked[0], /Kısaltılacak sahneler:\n1\. sahne: en fazla \d+ kelime \(şu an 20\)/);
  assert.ok(totalWords(r.script) <= 34);
  assert.strictEqual(r.built.timing.total, 15);
  assert.ok(r.built.warnings.some((w) => /metin 1 kez kısaltıldı/.test(w)));
  // kısaltmada sahnelerin mekânı ve süre toplamı korunur
  assert.deepStrictEqual(r.script.scenes.map((x) => x.location.id), s.scenes.map((x) => x.location.id));
  assert.strictEqual(r.script.scenes.reduce((a, x) => a + x.seconds, 0), 15);
});

test('d) 15 sn hedefte %15\'ten fazla sapma 2 kısaltmadan sonra da sürerse iş durur; video sessizce uzamaz', async () => {
  let shortenCalls = 0;
  const log = [];
  const stubborn = async (sc) => { shortenCalls++; return { script: sc }; }; // yapay zekâ kısaltamıyor
  const s = scriptOf([20, 20, 20]);
  assert.ok(dev(60) > 0.15);
  await assert.rejects(
    fitNarration({ script: s, design: {}, duration: 15, buildAudio: fakeAudio(log), shorten: stubborn, log: quiet }),
    (e) => e.code === 'DURATION_EXCEEDED' && /^Metin kısaltılmalı, seçilen süre \(15 sn\) aşıldı/.test(e.userMessage),
  );
  assert.strictEqual(shortenCalls, 2, 'en fazla 2 kısaltma');
  assert.ok(log.every((x) => x.rate <= 1.15 + 1e-9), 'hız hiçbir zaman +%15\'i geçmez');
});

test('Sunucu: 15 sn hedefte seslendirme %15\'ten fazla saparsa iş durur, panelde uyarı görünür, video üretilmez', async () => {
  // Sunucu ucu: sahte LLM hep uzun metin yazar, sahte ses ölçer; iş "error" ile biter, MP4 yazılmaz
  const users = require('../src/users');
  const { createApp } = require('../server');
  let rendered = 0;
  const chat = async (msgs) => {
    const last = msgs[msgs.length - 1].content;
    if (/Kısaltılacak sahneler/.test(last)) return JSON.stringify({ scenes: [] }); // geçersiz → kısaltılamadı
    return JSON.stringify({ title: 'Kalp', plan: { mood: 'merak', palette: ['#111111', '#222222', '#333333'], characters: ['ogretmen'], background: 'gokyuzu' },
      scenes: [0, 1, 2].map((i) => ({ seconds: 5, location: LOC(i), narration: 'Kalp her gün yüz bin kez atar ve kanı bütün vücudumuza her an durmadan pompalar.', motion: 'static', character_pose: 'talk' })) });
  };
  const server = createApp({ chat, renderVideo: async (s, f) => { rendered++; fs.writeFileSync(f, 'mp4'); }, buildAudio: fakeAudio() }).listen(0);
  await new Promise((r) => server.once('listening', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  users.addUser('sureci', 'sureci-sifre-1');
  let cookie;
  const req = async (method, url, body) => {
    const b = withProfile(method, url, body);
    const res = await fetch(base + url, { method, headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}) }, body: b ? JSON.stringify(b) : undefined });
    const sc = res.headers.get('set-cookie');
    if (sc) cookie = sc.split(';')[0];
    return { status: res.status, data: await res.json().catch(() => ({})) };
  };
  try {
    await req('POST', '/api/login', { username: 'sureci', password: 'sureci-sifre-1' });
    const j = await req('POST', '/api/videos', { topic: 'Kalp nasıl çalışır?', duration: 15 });
    assert.strictEqual(j.status, 202, JSON.stringify(j.data));
    let job;
    for (let i = 0; i < 300; i++) {
      job = (await req('GET', `/api/jobs/${j.data.jobId}`)).data;
      if (job.awaitingLocations) await approveAll(req, job);
      if (job.status === 'done' || job.status === 'error') break;
      await new Promise((r) => setTimeout(r, 20));
    }
    assert.strictEqual(job.status, 'error');
    assert.match(job.error, /^Metin kısaltılmalı, seçilen süre \(15 sn\) aşıldı/);
    assert.strictEqual(rendered, 0, 'video üretilmedi');
    // hiçbir sürüm kaydedilmedi (yeni projede proje kaydı da yok); iş seçilen süreyle kaldı
    const project = await req('GET', `/api/videos/${j.data.projectId}`);
    assert.ok(project.status === 404 || (project.data.duration === 15 && project.data.versions.length === 0), JSON.stringify(project));
  } finally {
    server.close();
  }
});

test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));

test('Metin süreye sığmazsa senaryo atılmaz: önce yapay zekâ kısaltır, olmazsa kod fazla cümleleri çıkarır', async () => {
  const S = require('../src/script');
  const L = require('../remotion/locations');
  const long = 'Kalp her gün yüz bin kez atar ve kanı bütün vücuda pompalar. Bu yüzden çok güçlü bir kastır ve hiç durmaz.'; // 22 kelime
  const raw = { title: 'Kalp', plan: { mood: 'merak', palette: ['#111111', '#222222', '#333333'], characters: ['ogretmen'], background: 'doga' },
    scenes: ['doga-a', 'sinif-b', 'antik-c'].map((id) => ({ seconds: 5, narration: long, motion: 'static', character_pose: 'talk',
      location: { id, name: id, description: `${id} mekânının konuya uygun kısa tarifi.`, props: [], lighting: 'doğal', time_of_day: 'öğle' } })) };
  // 1) yapay zekâ kısaltır
  let calls = 0;
  const chat = async (msgs) => {
    if (msgs[0].content.startsWith('Sen eğitici video senaryolarının seslendirme metnini düzelten')) return '{"fixes": []}'; // cümle düzeltmesi bu testin konusu değil
    calls++;
    if (/Kısaltılacak sahneler/.test(msgs[msgs.length - 1].content)) return JSON.stringify({ scenes: [1, 2, 3].map((index) => ({ index, narration: 'Kalp kanı bütün vücuda pompalar.' })) });
    return JSON.stringify(raw);
  };
  const r = await S.createScript({ topic: 'Kalp', audience: 'Herkes', duration: 15 }, { chat, log: { warn() {} } });
  assert.strictEqual(calls, 2, '1 senaryo + 1 kısaltma (senaryo baştan istenmedi)');
  assert.ok(r.script.scenes.every((s) => s.text === 'Kalp kanı bütün vücuda pompalar.'));
  assert.strictEqual(r.script.scenes.reduce((a, s) => a + s.seconds, 0), 15);
  // 2) yapay zekâ kısaltamaz: kod son cümleleri çıkarır, her sahnede tam cümle kalır, video düşmez
  const stubborn = async () => JSON.stringify(raw);
  const r2 = await S.createScript({ topic: 'Kalp', audience: 'Herkes', duration: 15 }, { chat: stubborn, log: { warn() {} } });
  const words = r2.script.scenes.reduce((a, s) => a + S.wordCount(s.text), 0);
  assert.ok(words <= 45, `${words} kelime`);
  assert.ok(r2.script.scenes.every((s) => S.isFullSentence(s.text)), r2.script.scenes.map((s) => s.text).join(' | '));
  assert.deepStrictEqual(L.distinctLocations(r2.script.scenes), ['doga-a', 'sinif-b', 'antik-c']);
});

// İş 14: kısaltma, "tam cümle" denetimi ve sahne başına doğrulama
const umbrella = () => ({ title: 'T', plan: {}, scenes: [
  'Göte giren şemsiyeler her zaman açık mı kalır?',
  'Açık havada göte giren şemsiyeler genellikle hava akışı nedeniyle kapanır.',
  'Kapanık mekanizma, şemsiyeyi çökertmeyi önlemek için tasarlanmıştır.',
  'Yoğun yağmur veya rüzgar şemsiyenin açılıp kalmasını engelleyebilir.',
  'Manuel açma özelliği olan modeller, kapama mekanizmasından bağımsız çalışır.',
  'Şemsiye malzemesi ve yapısı, hava koşullarına karşı dayanımını etkiler.',
  'Özetle; hava ve şemsiye tipine göre sonuç değişir.',
  'Şimdi siz ne düşünüyorsunuz?',
  'Beğendiyseniz kanalı takip etmeyi unutmayın!',
].map((text, i) => ({ seconds: 3, text, location: LOC(i) })) });
const reply = (m) => async () => JSON.stringify({ scenes: Object.entries(m).map(([index, narration]) => ({ index: Number(index), narration })) });
const shortenWith = (chat, s, total = 52) => S.shortenNarration(s, { duration: 30, targetWords: total, language: 'tr' }, { chat, log: quiet });

test('İş 14 (a): soru cümlesi ve kısa cümleli sahneler kısaltmada reddedilmez; kısa sahneler istenmez', async () => {
  let asked = '';
  const chat = async (msgs) => { asked = msgs[msgs.length - 1].content; return reply({ 1: 'Şemsiyeler hep açık mı kalır?', 2: 'Hava akışı şemsiyeleri kapatır.' })(); };
  const r = await shortenWith(chat, umbrella());
  assert.strictEqual(r.script.scenes[0].text, 'Şemsiyeler hep açık mı kalır?');
  assert.strictEqual(r.script.scenes[7].text, 'Şimdi siz ne düşünüyorsunuz?');
  assert.strictEqual(r.script.scenes[8].text, 'Beğendiyseniz kanalı takip etmeyi unutmayın!');
  assert.doesNotMatch(asked, /\n(8|9)\. sahne: en fazla/);
  assert.ok(S.isFullSentence('Şimdi siz ne düşünüyorsunuz?') && S.isFullSentence('Bu çok ilginç bir konu!'));
});

test('İş 14 (b): tek sahne bozuk dönse de diğer kısaltmalar uygulanır, bozuk sahne orijinaliyle kalır', async () => {
  const s = umbrella();
  const r = await shortenWith(reply({ 1: 'Şemsiyeler hep açık mı kalır?', 2: 've sonra', 3: 'Mekanizma şemsiyenin çökmesini önler.' }), s);
  assert.strictEqual(r.script.scenes[0].text, 'Şemsiyeler hep açık mı kalır?');
  assert.strictEqual(r.script.scenes[1].text, s.scenes[1].text);
  assert.strictEqual(r.script.scenes[2].text, 'Mekanizma şemsiyenin çökmesini önler.');
  assert.ok(r.rejected.some((m) => /^2\. sahne/.test(m)));
});

test('İş 14 (c): gerçekten yarım cümleler hâlâ yakalanır; hiçbir sahne düzelmezse tur reddedilir', async () => {
  assert.ok(!S.isFullSentence('ve sonra'));
  assert.ok(!S.isFullSentence('Çünkü şemsiye'));
  assert.ok(!S.isFullSentence('Çünkü şemsiye açılır ve kapanır'));
  await assert.rejects(shortenWith(reply({ 1: 've sonra', 2: 'Çünkü şemsiye', 3: 'Kapanır mı' }), umbrella()), /tam bir cümle değil/);
});

test('İş 14: fitNarration, bir sahne bozuk dönse bile süreye sığar (yalnızca uzun sahneler değişir)', async () => {
  const chat = reply({ 1: 'Şemsiyeler hep açık mı kalır?', 2: 'Hava akışı şemsiyeleri kapatır.', 3: 'Mekanizma şemsiyenin çökmesini önler.', 4: 'Yağmur şemsiyenin açılmasını engeller.', 5: 'Manuel modeller bağımsız olarak çalışır.', 6: 've sonra', 7: 'Sonuç şemsiye tipine göre değişir.' });
  const r = await fitNarration({ script: umbrella(), design: { speechRate: 0.8 }, duration: 30, buildAudio: fakeAudio(), targetWords: (d) => S.targetWords(d),
    shorten: (sc, o) => S.shortenNarration(sc, { ...o, language: 'tr' }, { chat, log: quiet }), log: quiet });
  assert.strictEqual(r.script.scenes[7].text, 'Şimdi siz ne düşünüyorsunuz?');
  assert.ok(r.steps.length > 1 && r.steps[0].deviation > 0.15, 'ölçüm sapması kısaltmayı tetikledi');
  assert.ok(totalWords(r.script) < 68);
  assert.strictEqual(r.script.scenes[5].text, S.shortenNarration ? umbrella().scenes[5].text : '', 'bozuk dönen sahne orijinali');
});

test('Duygulu sağlayıcı: hedef kelime tempo çarpanıyla küçülür', () => {
  assert.strictEqual(S.targetWords(60, 'tr', 0.85), Math.round(60 * 2.5 * 0.9 * 0.85));
});

test('Duygulu sağlayıcı (hız sınırı %25): %20 uzun anlatım kısaltılmadan hızlandırılarak sığar', async () => {
  const log = [];
  const w = [14, 14, 14]; // 15 sn hedefte ~%20 uzun
  const d0 = dev(42);
  assert.ok(d0 > 0.15 && d0 <= 0.25, String(d0));
  const r = await fitNarration({ script: scriptOf(w), design: { speechRate: 1 }, duration: 15, buildAudio: fakeAudio(log), shorten: () => assert.fail('kısaltma istenmemeli'), log: quiet, maxRateBoost: 0.25 });
  assert.ok(r.deviation <= 0.1);
  assert.ok(log[1].rate > 1.15);
});

test('Kısaltma: bir turda sahne başına en fazla %30 kısaltma istenir (telgraf dili olmasın)', async () => {
  let prompt = '';
  const chat = async (m) => { prompt = m[1].content; return '{"scenes": []}'; };
  const sc = { title: 'T', scenes: [20, 20, 20].map((n) => ({ seconds: 6, text: words(n) })) };
  await S.shortenNarration(sc, { duration: 15, targetWords: 20 }, { chat, log: quiet, maxAttempts: 1 }).catch(() => {});
  const budgets = [...prompt.matchAll(/en fazla (\d+) kelime/g)].map((m) => Number(m[1]));
  assert.ok(budgets.length === 3 && budgets.every((b) => b >= 14), budgets.join(','));
});

test('hedef kelime sayısı seçilen sese göre: yavaş okuyan Edge için daha az kelime istenir', async () => {
  delete process.env.SCRIPT_TTS_PACE;
  assert.ok(S.ttsPace('edge') < S.ttsPace('elevenlabs'));
  assert.strictEqual(S.targetWords(60, 'tr', S.ttsPace('edge')), 108);
  const seen = {};
  for (const ttsProvider of ['edge', 'elevenlabs']) {
    const writerChat = async (m) => { seen[ttsProvider] = JSON.stringify(m); throw new Error('dur'); };
    await S.createScript({ topic: 'arılar', audience: 'Yetişkin', duration: 60, language: 'tr', ttsProvider }, { writerChat, chat: async () => { throw new Error('dur'); }, log: { warn() {}, log() {} } }).catch(() => {});
  }
  assert.ok(seen.edge && seen.elevenlabs && seen.edge !== seen.elevenlabs, 'senarist istemindeki hedef sağlayıcıya göre değişir');
});

test('Edge parçasının sonundaki uzun sessizlik kırpılır; kelime zamanı yoksa ya da kısa ise dokunulmaz', () => {
  const { trimTail } = require('../src/audio');
  const words = [{ text: 'görülmüyor', start: 2.587, end: 3.162 }];
  assert.deepStrictEqual(trimTail({ file: 'a', seconds: 4.368, words }), { file: 'a', seconds: 3.512, cut: 3.512, words });
  assert.deepStrictEqual(trimTail({ file: 'a', seconds: 3.6, words }), { file: 'a', seconds: 3.6, words });
  assert.deepStrictEqual(trimTail({ file: 'a', seconds: 4, words: null }), { file: 'a', seconds: 4, words: null });
});
