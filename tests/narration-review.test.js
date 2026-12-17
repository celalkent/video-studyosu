// İş 16 (yazım/anlam denetimi) ve İş 17 (kısaltma anlamı korusun). Gerçek yapay zekâ çağrılmaz: sahte chat.
const test = require('node:test');
const assert = require('node:assert');

const S = require('../src/script');
const { reviewNarration, preCheck } = require('../src/narrationReview');
const { keyConcepts, keepsKeyConcepts } = require('../src/keyConcepts');

const quiet = { warn() {}, log() {}, error() {} };
const loc = (props = []) => ({ id: 'doga-a', name: 'A', description: 'd', props, lighting: 'natural', time_of_day: 'day' });
const T = [
  'Göte giren şemsiyeler her zaman açık mı kalır?',
  'Açık havada şemsiyeler genellikle hava akışı nedeniyle kapanır.',
  'Kapanık mekanizma, şemsiyeyi çökertmeyi önlemek için tasarlanmıştır.',
  'Özetle; hava ve şemsiye tipine göre sonuç değişir.',
];
const scriptOf = (texts = T, props = []) => ({ title: 'Şemsiye', plan: {}, scenes: texts.map((text, i) => ({ seconds: 5, text, location: loc(props[i] || []) })) });
const reply = (scenes) => async () => JSON.stringify({ scenes });

test('İş 16: anlamsız kelime bulunur, geçerli düzeltme kabul edilir; sahne metni değişir, diğerleri aynı', async () => {
  let calls = 0;
  const chat = async (msgs) => { calls++; assert.match(msgs[1].content, /1\. Göte giren/); return JSON.stringify({ scenes: [{ index: 1, problem: '"Göte" anlamsız', fixed: 'Şemsiyeler her zaman açık mı kalır?' }] }); };
  const s = scriptOf();
  const r = await reviewNarration(s, { chat, log: quiet, topic: 'şemsiye açılır mı' });
  assert.strictEqual(calls, 1);
  assert.strictEqual(r.script.scenes[0].text, 'Şemsiyeler her zaman açık mı kalır?');
  assert.deepStrictEqual(r.script.scenes.slice(1).map((x) => x.text), T.slice(1));
  assert.deepStrictEqual(r.changed, [1]);
  assert.ok(r.warnings.some((w) => /1\. sahne metni düzeltildi/.test(w)));
});

test('İş 16: uzunluk dışı, tam cümle olmayan ya da farklı dilde düzeltme reddedilir; orijinal kalır + uyarı', async () => {
  const long = 'Şemsiyeler her zaman açık mı kalır yoksa hava koşullarına göre kapanıp açılabilir mi acaba hiç merak ettiniz mi?';
  for (const fixed of [long, 'Şemsiye.', 'Şemsiyeler her zaman açık mı kalır', 'Do umbrellas always stay open or not?']) {
    const r = await reviewNarration(scriptOf(), { chat: reply([{ index: 1, problem: 'x', fixed }]), log: quiet });
    assert.strictEqual(r.script.scenes[0].text, T[0], fixed);
    assert.deepStrictEqual(r.changed, []);
    assert.ok(r.warnings.some((w) => /kabul edilmedi/.test(w)), fixed);
  }
});

test('İş 16: sorun yoksa metin aynen döner, uyarı yazılmaz', async () => {
  const clean = scriptOf(['Şemsiyeler yağmurdan korur.', 'Açık şemsiye rüzgârda kolayca bükülür.']);
  const r = await reviewNarration(clean, { chat: reply([]), log: quiet });
  assert.deepStrictEqual(r.script.scenes.map((x) => x.text), clean.scenes.map((x) => x.text));
  assert.deepStrictEqual(r.warnings, []);
  assert.deepStrictEqual(r.changed, []);
});

test('İş 16: hata atan chat, bozuk JSON ya da zaman aşımı üretimi durdurmaz (orijinal + uyarı); en fazla 1 çağrı', async () => {
  let calls = 0;
  const bad = async () => { calls++; throw new Error('ağ yok'); };
  const r = await reviewNarration(scriptOf(), { chat: bad, log: quiet });
  assert.strictEqual(calls, 1);
  assert.deepStrictEqual(r.script.scenes.map((x) => x.text), T);
  assert.ok(r.warnings.some((w) => /denetimi yapılamadı/.test(w)));
  let n2 = 0;
  const junk = async () => { n2++; return 'bu JSON değil'; };
  const r2 = await reviewNarration(scriptOf(), { chat: junk, log: quiet });
  assert.strictEqual(n2, 1, 'yeniden sorulmaz');
  assert.ok(r2.warnings.some((w) => /denetimi yapılamadı/.test(w)));
  const slow = () => new Promise(() => {});
  const r3 = await reviewNarration(scriptOf(), { chat: slow, log: quiet, timeoutMs: 20 });
  assert.ok(r3.warnings.some((w) => /zaman aşımı/.test(w)));
});

test('İş 16: deterministik ön denetim (tekrar, tek harf, sesli harfsiz, bozulma) ve prompt\'a işlenir', async () => {
  assert.ok(preCheck('Bu bu şemsiye açılır.').some((p) => /tekrar/.test(p)));
  assert.ok(preCheck('Şemsiye x açılır.').some((p) => /tek harf/.test(p)));
  assert.ok(preCheck('Şemsiye zxcv açılır.').some((p) => /sesli/.test(p)));
  assert.ok(preCheck('Şemsiyeler çok güzeeel olur.').some((p) => /harf/.test(p)));
  assert.ok(preCheck('Åžemsiye aÃ§Ä±lÄ±r.').some((p) => /bozulma/.test(p)));
  assert.deepStrictEqual(preCheck('Şemsiye o gün yağmurda açıldı.'), []);
  assert.deepStrictEqual(preCheck('A umbrella is open.', 'en'), []);
  let sent = '';
  const chat = async (m) => { sent = m[1].content; return '{"scenes": []}'; };
  const r = await reviewNarration(scriptOf(['Şemsiyeler şemsiyeler açılır mı?', T[1]]), { chat, log: quiet });
  assert.match(sent, /1\. Şemsiyeler şemsiyeler.*ön denetim şüphesi: art arda tekrar/);
  assert.ok(r.warnings.some((w) => /1\. sahne metni şüpheli/.test(w)), 'yapay zekâ yakalamasa da uyarı yazılır');
});

test('İş 17: anahtar kavram çıkarımı (props, konu kelimesi, en uzun kelimeler)', () => {
  const sc = { text: 'Özetle; hava ve şemsiye tipine göre sonuç değişir.', location: loc([]) };
  assert.deepStrictEqual(keyConcepts(sc, 'göte giren şemsiye açılır mı').map((k) => k.label), ['şemsiye']);
  const withProp = { text: 'Kitabı masaya koyun.', location: loc(['kitap', 'bilgisayar']) };
  assert.deepStrictEqual(keyConcepts(withProp, '').map((k) => k.label), ['kitap']);
  assert.ok(keyConcepts(sc, '').length >= 1, 'konu yoksa en uzun kelimelere düşer');
});

const shortenScript = () => scriptOf([
  'Özetle; hava ve şemsiye tipine göre sonuç değişir ve bu durum çok önemlidir.',
  'Açık havada şemsiyeler genellikle hava akışı nedeniyle çok kolay kapanır.',
]);
const shorten = (chat, s = shortenScript()) => S.shortenNarration(s, { duration: 10, targetWords: 20, language: 'tr', topic: 'şemsiye' }, { chat, log: quiet });

test('İş 17: anahtar kavramı düşüren kısaltma reddedilir, koruyan kabul edilir; istem anahtar kavramı söyler', async () => {
  const seen = [];
  const chat = async (m) => {
    seen.push(m);
    return JSON.stringify({ scenes: [{ index: 1, narration: 'Hava ve tip değişir.' }, { index: 2, narration: 'Şemsiyeler rüzgârda çok kolay kapanır.' }] });
  };
  const r = await shorten(chat);
  assert.strictEqual(r.script.scenes[0].text, shortenScript().scenes[0].text, 'anahtar kavramı düşen sahne orijinal kalır');
  assert.strictEqual(r.script.scenes[1].text, 'Şemsiyeler rüzgârda çok kolay kapanır.');
  assert.ok(r.rejected.some((p) => /1\. sahne: anahtar kavram düştü/.test(p)));
  assert.match(seen[0][0].content, /ANLAMI KORU/);
  assert.match(seen[0][1].content, /Anahtar kavramlar \(korunmalı\): .*şemsiye/);
});

test('İş 17: tüm sahneler anahtar kavramı düşürürse tur reddedilir (requestJson yeniden dener)', async () => {
  let calls = 0;
  const chat = async () => { calls++; return JSON.stringify({ scenes: [{ index: 1, narration: 'Hava ve tip değişir.' }, { index: 2, narration: 'Hava akışı kapatır, görürsün.' }] }); };
  await assert.rejects(() => shorten(chat));
  assert.strictEqual(calls, 2);
});

// Kullanıcının konusu (şaka/argo dahil) korunur
const TOPIC = 'göte giren şemsiye açılır mı ?';
test('Konu koruma: prompt konu koruma satırını ve konuyu içerir', async () => {
  let msgs;
  const chat = async (m) => { msgs = m; return JSON.stringify({ scenes: [] }); };
  await reviewNarration(scriptOf(), { chat, log: quiet, topic: TOPIC });
  assert.match(msgs[0].content, /KULLANICININ konusudur/);
  assert.match(msgs[0].content, /temizlemeye/);
  assert.match(msgs[1].content, /olduğu gibi korunmalı\): göte giren şemsiye/);
});

test('Konu koruma: "Göğe giren" düzeltmesi reddedilir, gerçek yazım hatası düzeltmesi kabul edilir', async () => {
  const texts = [T[0], 'Şemsiyeler genelikle rüzgarda kapanr.', T[2], T[3]];
  const chat = reply([
    { index: 1, problem: 'yazım', fixed: 'Göğe giren şemsiyeler her zaman açık mı kalır?' },
    { index: 2, problem: 'yazım', fixed: 'Şemsiyeler genellikle rüzgarda kapanır.' },
  ]);
  const r = await reviewNarration(scriptOf(texts), { chat, log: quiet, topic: TOPIC });
  assert.strictEqual(r.script.scenes[0].text, T[0]);
  assert.strictEqual(r.script.scenes[1].text, 'Şemsiyeler genellikle rüzgarda kapanır.');
  assert.deepStrictEqual(r.changed, [2]);
  assert.ok(r.warnings.some((w) => /1\. sahne/.test(w) && /konusundaki kelimeyi/.test(w)));
});

test('Konu koruma: "göte" konu kelimesi anahtar kavram olur, kısaltma onu korur', () => {
  const sc = { text: T[0], location: loc([]) };
  const labels = keyConcepts(sc, TOPIC).map((k) => k.label);
  assert.ok(labels.includes('Göte'), labels.join());
  assert.strictEqual(keepsKeyConcepts(sc, 'Göte giren şemsiye hep açık mı?', TOPIC).ok, true);
  assert.strictEqual(keepsKeyConcepts(sc, 'Göğe girerse ne olur?', TOPIC).ok, false);
});

// --- İş 17 düzeltmeleri: video_v1 fixture'ı (konu "göte giren şemsiye açılır mı ?")
const V1 = [
  'Göte giren şemsiyeler her zaman açık mı kalır?',
  'Açık havada göte giren şemsiyeler genellikle hava akışı nedeniyle kapanır.',
  'Kapanık mekanizma, şemsiyeyi çökertmeyi önlemek için tasarlanmıştır.',
  'Yoğun yağmur veya rüzgar şemsiyenin açılıp kalmasını engelleyebilir.',
  'Manuel açma özelliği olan modeller, kapama mekanizmasından bağımsız çalışır.',
  'Şemsiye malzemesi ve yapısı, hava koşullarına karşı dayanımını etkiler.',
  'Özetle; hava ve şemsiye tipine göre sonuç değişir.',
];
const V1_PROPS = [['bilgisayar', 'deney şişesi'], [], ['deney şişesi'], [], [], ['kitap'], []];
const v1Scene = (i) => ({ text: V1[i], location: loc(V1_PROPS[i]) });
const NATURAL = ['Şemsiyeler hep açık mı kalır?', 'Hava akışı şemsiyeleri kapatır.', 'Mekanizma şemsiyenin çökmesini önler.',
  'Yağmur ve rüzgar şemsiyenin açılmasını engeller.', 'Manuel modeller bağımsız çalışır.', 'Malzeme ve yapı dayanımı etkiler.', 'Sonuç şemsiye tipine göre değişir.'];
const BAD = [null, null, 'Kapanık mekanizma.', null, 'Bu çok önemlidir.', 'Bu çok önemlidir.', 'Hava ve tip değişir.'];

test('İş 17 düzeltme: video_v1 doğal kısaltmaları kabul, anlamı bozanlar ret', () => {
  for (let i = 0; i < V1.length; i++) {
    assert.strictEqual(keepsKeyConcepts(v1Scene(i), NATURAL[i], TOPIC).ok, true, `doğal ${i + 1}: ${NATURAL[i]}`);
    if (BAD[i]) assert.strictEqual(keepsKeyConcepts(v1Scene(i), BAD[i], TOPIC).ok, false, `kötü ${i + 1}: ${BAD[i]}`);
  }
});

test('İş 17 düzeltme: konu kelimesi yalnızca sahne metninde geçiyorsa anahtar olur (sahne 5: "göte"/"şemsiye" yok)', () => {
  assert.deepStrictEqual(keyConcepts(v1Scene(4), TOPIC).map((k) => k.primary), [false, false], 'yalnızca yedek anahtarlar');
  assert.ok(keyConcepts(v1Scene(5), TOPIC).every((k) => !/gote|giren|acilir/i.test(k.label)));
});

test('İş 17 düzeltme: ASCII\'ye katlanmış kısaltma reddedilir; istem yüzey biçimini ("şemsiye", "Göte") yazar', async () => {
  assert.strictEqual(keepsKeyConcepts(v1Scene(0), 'Semsiyeler hep acik mi kalir?', TOPIC).ok, false);
  assert.strictEqual(keepsKeyConcepts(v1Scene(0), 'Şemsiyeler hep açık mı kalır?', TOPIC).ok, true);
  let sent = '';
  const chat = async (m) => { sent = m[1].content; return JSON.stringify({ scenes: [{ index: 1, narration: 'Göte giren şemsiye hep açık kalır mı?' }, { index: 2, narration: 'Şemsiyeler rüzgârda çok kolay kapanır.' }] }); };
  const s = scriptOf([V1[0] + ' Gerçekten öyle midir bilmek isterseniz izleyin.', V1[1]]);
  await S.shortenNarration(s, { duration: 10, targetWords: 14, language: 'tr', topic: TOPIC }, { chat, log: quiet });
  assert.match(sent, /Anahtar kavramlar \(korunmalı\): .*Göte/);
  assert.match(sent, /Anahtar kavramlar \(korunmalı\): .*şemsiyeler/);
  assert.ok(!/semsiye|gote/.test(sent), 'katlanmış etiket istemde yok');
  // ASCII hâli sahne düzeyinde ret
  const chat2 = async () => JSON.stringify({ scenes: [{ index: 1, narration: 'Semsiyeler hep acik mi kalir?' }, { index: 2, narration: 'Şemsiyeler rüzgârda çok kolay kapanır.' }] });
  const r = await S.shortenNarration(s, { duration: 10, targetWords: 14, language: 'tr', topic: TOPIC }, { chat: chat2, log: quiet });
  assert.strictEqual(r.script.scenes[0].text, s.scenes[0].text);
  assert.ok(r.rejected.some((p) => /Türkçe karakterler kaybolmuş/.test(p)));
});

test('İş 17 düzeltme: tüm sahneler kavram ölçütüyle reddedilirse 2. turda yedek anahtarlar devre dışı (tıkanma yok)', async () => {
  // Konu/prop yok → yalnızca yedek anahtarlar; "özelliği/mekanizmasından" gibi ek almış kelimeler düşse de ikinci tur kabul eder.
  const orig = ['Manuel açma özelliği olan modeller, kapama mekanizmasından bağımsız çalışır ve güvenlidir.', 'Dayanıklı malzemeler sayesinde şemsiyeler yıllarca sorunsuz kullanılabilir elbette.'];
  const s = scriptOf(orig);
  let calls = 0;
  // en az 4 kelime: cümle kuralını (MIN_SENTENCE_WORDS) geçsin, yalnızca kavram ölçütüne takılsın
  const chat = async () => { calls++; return JSON.stringify({ scenes: [{ index: 1, narration: 'Bu durum gerçekten çok önemlidir.' }, { index: 2, narration: 'Bu durum gerçekten çok önemlidir.' }] }); };
  const r = await S.shortenNarration(s, { duration: 10, targetWords: 10, language: 'tr' }, { chat, log: quiet });
  assert.strictEqual(calls, 2, 'ilk tur ret, ikinci tur gevşek');
  assert.deepStrictEqual(r.shortened, [1, 2]);
  assert.strictEqual(r.script.scenes[0].text, 'Bu durum gerçekten çok önemlidir.');
});

// --- job 23: scenes copied word for word from the brief are rewritten in the same single review call ---
test('job 23: copiedFromBrief finds near-verbatim brief points (headers and short lines never match)', () => {
  const { copiedFromBrief } = require('../src/narrationReview');
  const brief = 'Ton: eğlence odaklı.\nAnlatılacak noktalar:\n- Kapanık mekanizma, şemsiyeyi çökertmeyi önlemek için tasarlanmıştır.';
  assert.strictEqual(copiedFromBrief('Bu kapanık mekanizma, şemsiyeyi çökertmeyi ve hasarı önlemek için tasarlanmıştır.', brief), true);
  assert.strictEqual(copiedFromBrief('Şemsiyenin kilit düzeneği, rüzgârda tellerin kırılmasını engeller.', brief), false);
  assert.strictEqual(copiedFromBrief('Anlatılacak noktalar çok eğlenceli.', brief), false);
  assert.strictEqual(copiedFromBrief('Bir cümle.', ''), false);
});

test('job 23: copied scenes are marked in the one review call and their rewrite is accepted', async () => {
  const { reviewNarration } = require('../src/narrationReview');
  const brief = '- Kapanık mekanizma, şemsiyeyi çökertmeyi önlemek için tasarlanmıştır.';
  const script = { title: 'T', scenes: [{ text: 'Şemsiyeler rüzgârda neden ters döner, hiç düşündünüz mü?' }, { text: 'Kapanık mekanizma, şemsiyeyi çökertmeyi önlemek için tasarlanmıştır.' }] };
  let calls = 0; let sent = '';
  const chat = async (m) => { calls++; sent = m[0].content + '\n' + m[1].content; return JSON.stringify({ scenes: [{ index: 2, problem: 'kopya', fixed: 'Kilit düzeneği, şemsiyenin rüzgârda çökmesini önlemek için yapılmıştır.' }] }); };
  const r = await reviewNarration(script, { chat, topic: 'şemsiye', brief, log: quiet });
  assert.strictEqual(calls, 1);
  assert.match(sent, /2\. Kapanık[^\n]*\[kopya: /);
  assert.ok(!/1\. Şemsiyeler[^\n]*\[kopya/.test(sent));
  assert.match(sent, /\[kopya\] işaretli/);
  assert.deepStrictEqual(r.changed, [2]);
});

test('job 23b: scenes the review left as copies get one rewrite call; a rewrite that is still a copy is refused', async () => {
  const { reviewNarration } = require('../src/narrationReview');
  const brief = '- Kapanık mekanizma, şemsiyeyi çökertmeyi önlemek için tasarlanmıştır.\n- Yoğun yağmur veya rüzgar şemsiyenin açılıp kalmasını engelleyebilir.';
  const script = { title: 'T', scenes: [
    { text: 'Kapanık mekanizma, şemsiyeyi çökertmeyi önlemek için tasarlanmıştır.' },
    { text: 'Yoğun yağmur veya rüzgar şemsiyenin açılıp kalmasını engelleyebilir.' },
  ] };
  const sent = [];
  const chat = async (m) => {
    sent.push(m[1].content);
    if (sent.length === 1) return JSON.stringify({ scenes: [] }); // review changes nothing
    return JSON.stringify({ scenes: [
      { index: 1, fixed: 'Kilit düzeneği, şemsiyenin rüzgârda çökmesini önlemek için yapılmıştır.' },
      { index: 2, fixed: 'Yoğun yağmur veya rüzgar şemsiyenin açılıp kalmasını hep engelleyebilir.' }, // still a copy
    ] });
  };
  const r = await reviewNarration(script, { chat, topic: 'şemsiye', brief, log: quiet });
  assert.strictEqual(sent.length, 2);
  assert.match(sent[1], /Yeniden yazılacak sahneler:\n1\. Kapanık[^\n]*\n2\. Yoğun/);
  assert.strictEqual(r.rewriteCalled, true);
  assert.deepStrictEqual(r.changed, [1]);
  assert.match(r.script.scenes[0].text, /^Kilit düzeneği/);
  assert.match(r.script.scenes[1].text, /^Yoğun yağmur/);
  assert.ok(r.warnings.some((w) => /2\. sahne konu açıklamasından kopya kaldı \(yeni metin hâlâ kopya\)/.test(w)));
});

test('job 23b: no rewrite call when nothing is copied or there is no brief', async () => {
  const { reviewNarration } = require('../src/narrationReview');
  let calls = 0;
  const chat = async () => { calls++; return JSON.stringify({ scenes: [] }); };
  await reviewNarration({ title: 'T', scenes: [{ text: 'Şemsiyeler rüzgârda neden ters döner, hiç düşündünüz mü?' }] }, { chat, brief: '- Kapanık mekanizma, şemsiyeyi çökertmeyi önlemek için tasarlanmıştır.', log: quiet });
  await reviewNarration({ title: 'T', scenes: [{ text: 'Kapanık mekanizma, şemsiyeyi çökertmeyi önlemek için tasarlanmıştır.' }] }, { chat, brief: '', log: quiet });
  assert.strictEqual(calls, 2);
});

test('job 23b: the first rewrite option that passes is used; short sentences get ±2 words', async () => {
  const { reviewNarration } = require('../src/narrationReview');
  const brief = '- Yoğun yağmur veya rüzgar şemsiyenin açılıp kalmasını engelleyebilir.';
  const script = { title: 'T', scenes: [{ text: 'Yoğun yağmur veya rüzgar şemsiyenin açılıp kalmasını engelleyebilir.' }] };
  let n = 0;
  const chat = async () => (++n === 1 ? JSON.stringify({ scenes: [] }) : JSON.stringify({ scenes: [{ index: 1, options: [
    'Yoğun yağmur veya rüzgar şemsiyenin açılıp kalmasını engelleyebilir hep.', // still a copy
    'Sert rüzgâr ve sağanak, açık duran bir şemsiyeyi kolayca kapatabilir.', // 10 words vs 8: ok with ±2
  ] }] }));
  const r = await reviewNarration(script, { chat, brief, log: quiet });
  assert.deepStrictEqual(r.changed, [1]);
  assert.match(r.script.scenes[0].text, /^Sert rüzgâr/);
});
