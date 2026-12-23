// Hedef kelime sayısı sınanır: sağlayıcının tempo çarpanı bu dosyada kapalıdır
process.env.SCRIPT_TTS_PACE = 'off';
const test = require('node:test');
const { LOC } = require('./helpers/fixtures');
const assert = require('node:assert');
const s = require('../src/script');

const plan = { mood: 'merak uyandıran', palette: ['#2b4c7e', '#6fb1fc', '#f2c14e'], characters: ['bilim insanı'], background: 'laboratuvar' };
const good = (duration = 15) =>
  JSON.stringify({
    title: 'Deneme',
    plan,
    scenes: [
      { seconds: 5, location: LOC(0), narration: 'Hiç düşündünüz mü, gökyüzü neden mavi?', motion: 'zoom-in', character_pose: 'talk' },
      { seconds: 5, location: LOC(1), narration: 'Güneş ışığı havada her yöne saçılır.', motion: 'pan-left', character_pose: 'gesture' },
      { seconds: duration - 10, location: LOC(2), narration: 'Bu yüzden gökyüzünü mavi görürüz.', motion: 'static', character_pose: 'idle' },
    ],
  });
const quiet = { warn() {} };

test('Bozuk JSON: bir kez yeniden istenir ve ikinci yanıt kabul edilir', async () => {
  const calls = [];
  const chat = async (msgs) => {
    if (msgs[0].content.startsWith('Sen eğitici video senaryolarının seslendirme metnini düzelten')) return '{"fixes": []}'; // cümle düzeltmesi bu testin konusu değil
    calls.push(msgs);
    return calls.length === 1 ? '{"title": "yarım", "scenes": [ {' : good();
  };
  const r = await s.createScript({ topic: 'x', audience: 'Herkes', duration: 15 }, { chat, log: quiet });
  assert.strictEqual(calls.length, 2);
  assert.strictEqual(r.attempts, 2);
  assert.strictEqual(r.script.scenes.length, 3);
  // ikinci istekte hatanın ne olduğu LLM'e söylenir
  assert.match(calls[1].at(-1).content, /geçersiz/i);
});

test('Model önce <think> düşünce metni yazsa da JSON okunur', () => {
  const raw = '<think>Şema şöyle: { "title": ... } düşünelim</think>\n```json\n' + good() + '\n```';
  assert.strictEqual(s.validateScript(s.extractJson(raw), 15).scenes.length, 3);
});

test('Bozuk JSON üç kez gelirse kullanıcıya açık hata mesajı verilir', async () => {
  let n = 0;
  const chat = async () => (++n, 'bu json değil');
  await assert.rejects(
    s.createScript({ topic: 'x', audience: 'Herkes', duration: 15 }, { chat, log: quiet }),
    (e) => n === 3 && /üç denemede/.test(e.userMessage),
  );
});

test('Plan doğrulanır: renk, karakter ve arka plan listeden olmalı', () => {
  const bad = JSON.parse(good());
  bad.plan.palette = ['mavi', '#fff'];
  assert.throws(() => s.validateScript(bad, 15), /palette/);
  const bad2 = JSON.parse(good());
  bad2.plan.characters = ['ejderha'];
  assert.throws(() => s.validateScript(bad2, 15), /characters/);
  const bad3 = JSON.parse(good());
  bad3.plan.background = 'bilinmeyen yer';
  assert.throws(() => s.validateScript(bad3, 15), /background/);
  // serbest yazılmış adlar katalogdaki karşılığına eşlenir
  const ok = s.validateScript({ ...JSON.parse(good()), plan: { ...plan, characters: ['Anne', 'küçük kız', 'bal arısı'], background: 'Orman' } }, 15);
  assert.deepStrictEqual(ok.plan.characters, ['anne', 'cocuk', 'ari']);
  assert.strictEqual(ok.plan.background, 'doga');
});

test('Anlatım tam cümle olmalı; tek kelime veya yarım ifade reddedilir', () => {
  for (const narration of ['Anne baba', 'Kutuplar var', 'Peki ama neden']) {
    const bad = JSON.parse(good());
    bad.scenes[1].narration = narration;
    assert.throws(() => s.validateScript(bad, 15), /tam bir cümle/, narration);
  }
  assert.ok(s.isFullSentence('Bir çocuğun hayatı, annesi ve babası bir araya geldiğinde başlar.'));
});

test('Sahne süreleri metne göre ayarlanır: toplam seçilen süre, her sahnede en fazla 3 kelime/sn', () => {
  // 45/60 sn için en az 4/5 mekân gerekir: 3 fixture mekânına iki tane daha eklenir
  const more = [{ ...LOC(0), id: 'deniz-kiyi', name: 'Kıyı' }, { ...LOC(1), id: 'sehir-meydan', name: 'Meydan' }];
  const LOC5 = (i) => (i % 5 < 3 ? LOC(i % 5) : { ...more[(i % 5) - 3] });
  for (const d of s.DURATIONS) {
    const n = s.sceneCountFor(d);
    const long = 'Bu cümle bilerek biraz daha uzun yazıldı ki süre metne göre uzasın, değil mi?'; // 15 kelime
    const out = s.validateScript({
      title: 'T', plan,
      scenes: Array.from({ length: n }, (_, i) => ({ seconds: 4, location: LOC5(i), narration: i === 0 ? long : 'Kısa ama tam bir cümle.' })),
    }, d);
    assert.strictEqual(out.scenes.reduce((a, b) => a + b.seconds, 0), d);
    out.scenes.forEach((sc) => {
      assert.ok(sc.seconds >= s.MIN_SCENE && sc.seconds <= s.MAX_SCENE);
      assert.ok(s.wordCount(sc.text) <= sc.seconds * s.WORDS_PER_SEC.max, `${sc.text} / ${sc.seconds} sn`);
    });
    assert.ok(out.scenes[0].seconds >= 5);
  }
  // metin süreye hiç sığmıyorsa açık hata (LLM'e kısaltması söylenir)
  const tooLong = { title: 'T', plan, scenes: [{ seconds: 5, location: LOC(0), narration: Array(40).fill('kelime').join(' ') + '.' }, { seconds: 5, location: LOC(1), narration: 'Kısa ama tam bir cümle.' }] };
  assert.throws(() => s.validateScript(tooLong, 15), /sığmıyor/);
});

test('Kitle seçilmezse veya geçersizse "Herkes" kullanılır', () => {
  assert.strictEqual(s.normalizeAudience(undefined), 'Herkes');
  assert.strictEqual(s.normalizeAudience(''), 'Herkes');
  assert.strictEqual(s.normalizeAudience('toString'), 'Herkes');
  assert.strictEqual(s.normalizeAudience('Çocuk'), 'Çocuk');
});

test('Sistem talimatı kitle ve süreyi panelden alır (sabit değer yok)', () => {
  const a = s.buildSystemPrompt({ audience: 'Çocuk', duration: 30 });
  const b = s.buildSystemPrompt({ audience: 'Yetişkin', duration: 60 });
  assert.match(a, /Hedef kitle: Çocuk/);
  assert.match(a, /tam olarak 30 saniye/);
  assert.match(a, new RegExp(`Yaklaşık ${s.sceneCountFor(30)} sahne`));
  assert.match(a, /sıcak ve yumuşak/);
  assert.match(b, /Hedef kitle: Yetişkin/);
  assert.match(b, /tam olarak 60 saniye/);
  assert.doesNotMatch(a, /Yetişkin|60 saniye/);
  assert.doesNotMatch(b, /sıcak ve yumuşak/);
  // plan ve akıcı anlatım kuralları
  assert.match(b, /"plan"/);
  // Türkçe hedef kelime: süre × 2,5 × 0,9 (60 sn → 135)
  assert.match(b, /KELİME HEDEFİ: bütün videoda toplam yaklaşık 135 kelime/);
  assert.match(a, /toplam yaklaşık 68 kelime/);
  // İngilizce videoda eski aralık (saniyede 2-2.6 kelime) kalır
  assert.match(s.buildSystemPrompt({ audience: 'Yetişkin', duration: 60, language: 'en' }), /saniyede 2-2.6 kelime/);
  assert.match(b, /Her cümle tam bir cümle olsun: özne \+ çekimli yüklem/); // cümle yapısı kuralı
  assert.match(b, /Kötü örnek \(yazma\): "Zıt kutuplar. Güçlü çekim."/);
});

test('Konu detaylandırma: yanıt doğrulanır ve senaryo talimatına kapsam olarak eklenir', async () => {
  assert.throws(() => s.validateBrief({ summary: 'Kısa', points: ['a', 'b', 'c'] }), /summary/);
  assert.throws(() => s.validateBrief({ summary: 'Bu video mıknatısları anlatır.', points: ['tek'] }), /points/);
  let n = 0;
  const chat = async () => (++n === 1 ? 'bozuk' : JSON.stringify({ summary: 'Bu video mıknatısları anlatır.', points: ['Kutuplar.', 'Çekim.', 'İtme.', 'Pusula.', 'Dünya.', 'Fazla.'] }));
  const r = await s.expandTopic({ topic: 'Mıknatıslar' }, { chat, log: quiet });
  assert.strictEqual(n, 2);
  assert.strictEqual(r.brief.points.length, 5);
  assert.strictEqual(s.briefText(r.brief).split('\n').length, 6);
  let sent;
  await s.createScript({ topic: 'Mıknatıslar', brief: 'Kapsam metni', audience: 'Herkes', duration: 15 }, { chat: async (m) => (m[0].content.startsWith('Sen eğitici video senaryolarının seslendirme metnini düzelten') ? '{"fixes": []}' : ((sent = m), good())), log: quiet });
  assert.match(sent[1].content, /Konu: Mıknatıslar\nAnlatılacak kapsam.*\nKapsam metni/);
  // job 23: the points are the content, not the narration: own words, their slips not carried over
  assert.match(sent[1].content, /kendi cümlelerinle/);
  assert.match(sent[1].content, /kopyalama/);
  assert.match(sent[1].content, /yazım ya da anlam hatası/);
  assert.ok(!/sadık kal/.test(sent[1].content));
});

test('Model sondaki virgül veya // yorum yazsa da JSON onarılarak okunur (dizge içeriği değişmez)', () => {
  const raw = '{"title": "Virgül, // dizge içinde kalır", // yorum\n "plan": ' + JSON.stringify(plan) + ', "scenes": ' + JSON.stringify(JSON.parse(good()).scenes).replace(/}\]$/, '},]') + ',}';
  const o = s.extractJson(raw);
  assert.strictEqual(o.title, 'Virgül, // dizge içinde kalır');
  assert.strictEqual(s.validateScript(o, 15).scenes.length, 3);
  assert.throws(() => s.extractJson('{"a": 1 "b": 2}'), /JSON|Expected/);
});

test('Mekânda ışık/zaman eksikse senaryo reddedilmez; nötr varsayılan kullanılır', () => {
  const o = JSON.parse(good());
  delete o.scenes[1].location.time_of_day;
  delete o.scenes[1].location.lighting;
  const r = s.validateScript(o, 15);
  assert.ok(r.scenes[1].location.time_of_day);
  assert.ok(r.scenes[1].location.lighting);
});

test('Toplam metin süreye sığıyorsa sahne başına yukarı yuvarlama yüzünden reddedilmez (43 kelime / 15 sn)', () => {
  const words = (n) => Array.from({ length: n - 1 }, (_, i) => `kelime${i}`).join(' ') + ' son.';
  const o = JSON.parse(good());
  [16, 16, 11].forEach((n, i) => (o.scenes[i].narration = words(n)));
  const r = s.validateScript(o, 15);
  assert.strictEqual(r.scenes.reduce((a, x) => a + x.seconds, 0), 15);
  // gerçekten sığmayan metin yine reddedilir
  [20, 20, 10].forEach((n, i) => (o.scenes[i].narration = words(n)));
  assert.throws(() => s.validateScript(o, 15), /sığmıyor/);
});

test('Model bir sahnenin kapanış parantezini unutsa da JSON onarılır; geçersiz "seconds" varsayılana döner', () => {
  const o = JSON.parse(good());
  o.scenes[0].seconds = 'beş';
  o.scenes = o.scenes.map(({ location, ...rest }) => ({ ...rest, location })); // gerçek yanıttaki gibi location en sonda
  // gerçek model hatası: location kapanır, sahne kapanmadan sonraki sahne başlar
  const raw = JSON.stringify(o).replace(/("time_of_day":"[^"]*"})},\{/g, '$1,{');
  assert.throws(() => JSON.parse(raw));
  const r = s.validateScript(s.extractJson(raw), 15);
  assert.strictEqual(r.scenes.length, 3);
  assert.strictEqual(r.scenes.reduce((a, x) => a + x.seconds, 0), 15);
});
