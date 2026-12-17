// Cümle yapısı kontrolü (sezgisel) ve senaryo üretimindeki düzeltme döngüsü (en fazla 2 tur, sonra uyarı).
const test = require('node:test');
const assert = require('node:assert');
const { checkSentence, checkScenes, sentencesOf } = require('../src/sentenceCheck');
const S = require('../src/script');

test('iyi ve kötü örnekler (TR/EN)', () => {
  assert.ok(checkSentence('İki mıknatıs birbirine yaklaştığında zıt kutuplar onları birbirine çeker.', 'tr').ok);
  assert.ok(checkSentence('When two magnets face each other, opposite poles pull them together.', 'en').ok);
  for (const s of ['Zıt kutuplar.', 'Güçlü çekim.']) assert.ok(!checkSentence(s, 'tr').ok, s);
  for (const s of ['Opposites attract.', 'Strong pull.']) assert.ok(!checkSentence(s, 'en').ok, s);
  assert.deepStrictEqual(checkSentence('Yüzyıllardır insanları derinden şaşırtan büyük bir gizem.', 'tr').problems, ['yüklem bulunamadı']);
  assert.deepStrictEqual(checkSentence('Deep under the ground, hot magma slowly rising toward the surface.', 'en').problems, ['yüklem bulunamadı']);
  assert.ok(checkSentence('Imagine holding two magnets close together in your hands.', 'en').problems.includes('özne bulunamadı'));
  assert.ok(checkSentence('Şimdi kalbin nasıl attığını birlikte görelim.', 'tr').problems.includes('özne bulunamadı'));
});

test('cümle bölme: sıra sayıları ve ondalıklar bölünmez', () => {
  assert.deepStrictEqual(sentencesOf('Bu cümle videonun 1. sahnesini anlatıyor. Sonra 3.5 metre yükselir!'), ['Bu cümle videonun 1. sahnesini anlatıyor.', 'Sonra 3.5 metre yükselir!']);
  const c = checkScenes([{ text: 'Kalp her gün yaklaşık yüz bin kez atar. Güçlü çekim.' }], 'tr');
  assert.deepStrictEqual([c.total, c.failedSentences, c.failed], [2, 1, [0]]);
});

const plan = { mood: 'merak', palette: ['#2b4c7e', '#6fb1fc', '#f2c14e'], characters: ['ogretmen'], background: 'doga' };
const place = (id) => ({ id, name: id, description: `${id} mekânının konuya uygun kısa tarifi.`, props: [], lighting: 'doğal', time_of_day: 'öğle' });
const script = (texts) => JSON.stringify({ title: 'Mıknatıs', plan, scenes: texts.map((t, i) => ({ seconds: 5, narration: t, motion: 'static', character_pose: 'talk', location: place(['doga-a', 'sinif-b', 'doga-a'][i]) })) });
const isFix = (m) => m[0].content.startsWith('Sen eğitici video senaryolarının seslendirme metnini düzelten');
const quiet = { warn() {} };
const GOOD = ['Mıknatıslar demir gibi bazı metalleri kendine doğru çeker.', 'Her mıknatısın bir kuzey ve bir güney kutbu vardır.', 'Zıt kutuplar yaklaşınca mıknatıslar birbirine sıkıca yapışır.'];

test('başarısız cümle düzeltme turunda tam cümleyle değiştirilir', async () => {
  const fixes = [];
  const chat = async (m) => {
    if (isFix(m)) { fixes.push(m[1].content); return JSON.stringify({ fixes: [{ scene: 2, narration: GOOD[1] }] }); }
    return script([GOOD[0], 'Kuzey ve güney kutbu.', GOOD[2]]);
  };
  const r = await S.createScript({ topic: 'Mıknatıs', audience: 'Herkes', duration: 15 }, { chat, log: quiet });
  assert.strictEqual(fixes.length, 1);
  assert.match(fixes[0], /sahne 2 .*"Kuzey ve güney kutbu\." .*yüklem bulunamadı/);
  assert.strictEqual(r.script.scenes[1].text, GOOD[1]);
  assert.deepStrictEqual([r.sentenceCheck.initialFailed, r.sentenceCheck.failed, r.sentenceCheck.rounds, r.sentenceCheck.warning], [1, 0, 1, null]);
  assert.strictEqual(r.script.scenes.reduce((a, s) => a + s.seconds, 0), 15, 'süre kuralı aynen');
});

test('en fazla 2 tur; düzelmezse senaryo reddedilmez, uyarı döner', async () => {
  let rounds = 0;
  const chat = async (m) => {
    if (isFix(m)) { rounds++; return JSON.stringify({ fixes: [{ scene: 2, narration: 'Kuzey kutbu ile güney kutbu.' }] }); }
    return script([GOOD[0], 'Kuzey ve güney kutbu.', GOOD[2]]);
  };
  const r = await S.createScript({ topic: 'Mıknatıs', audience: 'Herkes', duration: 15 }, { chat, log: quiet });
  assert.strictEqual(rounds, 2);
  assert.strictEqual(r.sentenceCheck.rounds, 2);
  assert.strictEqual(r.sentenceCheck.failed, 1);
  assert.match(r.sentenceCheck.warning, /1 cümle tam cümle kuralına uymuyor olabilir \(sahne 2: /);
});

test('süreyi aşan düzeltme kabul edilmez (süre sınırı korunur)', async () => {
  const long = Array.from({ length: 40 }, () => 'kelime').join(' ') + ' çeker.';
  const chat = async (m) => (isFix(m) ? JSON.stringify({ fixes: [{ scene: 2, narration: `Mıknatıs ${long}` }] }) : script([GOOD[0], 'Kuzey ve güney kutbu.', GOOD[2]]));
  const r = await S.createScript({ topic: 'Mıknatıs', audience: 'Herkes', duration: 15 }, { chat, log: quiet });
  assert.strictEqual(r.script.scenes[1].text, 'Kuzey ve güney kutbu.');
  assert.strictEqual(r.sentenceCheck.failed, 1);
});

test('prompt: kural ve yalnızca videonun dilindeki örnekler', () => {
  const tr = S.buildSystemPrompt({ audience: 'Herkes', duration: 30, language: 'tr' });
  const en = S.buildSystemPrompt({ audience: 'Herkes', duration: 30, language: 'en' });
  assert.match(tr, /Her cümle 6-18 kelime arasında olsun/);
  assert.match(tr, /Bu bir hedeftir, tutturmak için cümle yapısını bozma; gerekirse daha az ama tam cümle yaz/);
  assert.match(tr, /İki mıknatıs birbirine yaklaştığında/);
  assert.doesNotMatch(tr, /Opposites attract/);
  assert.match(en, /Opposites attract\. Strong pull\./);
  assert.doesNotMatch(en, /Zıt kutuplar/);
});
