// Tarih Tanığı hikâyesi: olay zinciri, zincire bağlı plan ve mantık denetimi. Claude sahtedir.
const test = require('node:test'), assert = require('node:assert');
const S = require('../src/witnessStory'), { claudeCodeArgs } = require('../src/script'), { witnessChain: chain } = require('./helpers/fixtures');
const REQ = { konu: "İstanbul'un fethi", sure: 60, tur: 'olay' };
// Yanıtları sırayla verir; Error olan yanıt fırlatılır
const answers = (...L) => { const calls = []; return { calls, chat: async (m, o) => { calls.push({ m, web: o?.web }); const a = L[Math.min(calls.length, L.length) - 1]; if (a instanceof Error) throw a; return JSON.stringify(a); } }; };
const broken = (f, n) => { const c = chain(n); f(c); return c; };

test('araştırma: Claude araçları yalnız istenince açılır', () => {
  const plain = claudeCodeArgs({ sysFile: 'x' }), web = claudeCodeArgs({ sysFile: 'x', tools: 'WebSearch,WebFetch' }), after = (a, k) => a[a.indexOf(k) + 1];
  assert.strictEqual(after(plain, '--tools'), ''); assert.ok(!plain.includes('--allowedTools')); assert.deepStrictEqual([after(web, '--tools'), after(web, '--allowedTools')], ['WebSearch,WebFetch', 'WebSearch,WebFetch']);
});
test('zincir: her halkanın nedeni ve nasılı iki dilde gelir', async () => {
  const a = answers(chain()), z = await S.researchChain(REQ, a); assert.deepStrictEqual([z.arastirildi, z.halkalar.length, a.calls[0].web], [true, 5, true]);
  assert.deepStrictEqual(z.halkalar[1], { ne: { tr: 'Olay 2', en: 'Event 2' }, neden: { tr: 'Neden 2', en: 'Why 2' }, nasil: { tr: 'Nasıl 2', en: 'How 2' }, zaman: '1453', kesin: true, kaynak: ['https://example.org/2'] }); assert.match(a.calls[0].m[1].content, /İstanbul'un fethi/);
});
test('zincir: eksik neden, az ya da çok halka ve kaynaksız kesin bilgi yeniden sorulur', async () => {
  for (const [bad, re] of [[chain(3), /4-7 halka/], [chain(8), /4-7 halka/], [broken((c) => { c.halkalar[2].neden.tr = ''; }), /3\. halka neden/], [broken((c) => { c.halkalar[0].kaynak = ['kitapta okudum']; }), /1\. halka.*kaynağı yok/]]) {
    const a = answers(bad, chain()); assert.strictEqual((await S.researchChain(REQ, a)).halkalar.length, 5); assert.strictEqual(a.calls.length, 2); assert.match(a.calls[1].m.at(-1).content, re);
  }
});
test('zincir: web kullanılamazsa araştırmasız sürer ve hiçbir bilgi kesin sayılmaz', async () => {
  const a = answers(new Error('sınır doldu'), chain()), z = await S.researchChain(REQ, a); assert.deepStrictEqual(a.calls.map((c) => c.web), [true, false]); assert.strictEqual(z.arastirildi, false); assert.ok(z.halkalar.every((h) => h.kesin === false));
});
test('zincir: durdurulan iş ikinci kez denenmez; uygunsuz konu açıklanır', async () => {
  const a = answers(new Error('öldürüldü'), chain()); await assert.rejects(() => S.researchChain(REQ, { ...a, check: () => { throw new Error('durduruldu'); } }), /durduruldu/); assert.strictEqual(a.calls.length, 1);
  const b = answers({ uygunluk: 'yok', not: 'Uydurma olay.' }); await assert.rejects(() => S.researchChain(REQ, b), (e) => /Uydurma olay/.test(e.userMessage)); assert.strictEqual(b.calls.length, 1);
});

// --- zincire bağlı plan ve mantık denetimi ---
const P = require('../src/witnessPlan'), { witnessPlan: plan } = require('./helpers/fixtures');
const zincir = async (n) => S.researchChain({ ...REQ, sure: 60 }, answers(chain(n)));
test('plan: her halka en az bir sahnede anlatılır; zincirsiz eski plan geçerli kalır', async () => {
  const z = await zincir(4), p = plan(5), s = P.cleanPlan(p, { sure: 30, zincir: z }); assert.deepStrictEqual(s.sahneler.map((x) => x.halka), [1, 2, 3, 4, 4]);
  p.sahneler[2].halka = 2; assert.throws(() => P.cleanPlan(p, { sure: 30, zincir: z }), /3\. halka/); p.sahneler[2].halka = 9; assert.throws(() => P.cleanPlan(p, { sure: 30, zincir: z }), /3\. sahne.*halka/);
  assert.strictEqual(P.cleanPlan(plan(5), { sure: 30 }).sahneler[0].halka, 0);
});
test('plan: zincirin nedeni, nasılı ve kesin olmayan bilgisi yönetmene gider', async () => {
  const z = await zincir(5); z.halkalar[3].kesin = false; const [sys, user] = P.planMessages({ konu: 'Fetih', sure: 60, tur: 'olay', zincir: z }); assert.match(user.content, /2\. Olay 2.*\n.*Neden 2.*\n.*Nasıl 2/); assert.match(user.content, /4\. Olay 4[^\n]*KESİN DEĞİL/); assert.match(sys.content, /Tam 9 sahne/);
});
test('zincir: asıl "nasıl"a ikinci sahne kalsın diye halka sayısı sahneden azdır', async () => {
  for (const [sure, n] of [[60, 7], [42, 4], [30, 4]]) { assert.strictEqual((await S.researchChain({ ...REQ, sure }, answers(chain(n)))).halkalar.length, n); await assert.rejects(() => S.researchChain({ ...REQ, sure }, answers(chain(n + 1))), /halka olmalı/, String(sure)); }
});
test('zincir: istenen boyu biraz aşan neden için uzun araştırma baştan yapılmaz', async () => {
  const L = chain(5); L.halkalar[2].neden.tr = 'a'.repeat(300); let n = 0; const z = await S.researchChain(REQ, { chat: async (m) => { n++; assert.match(m[0].content, /En fazla 260 harf/); return JSON.stringify(L); } }); assert.deepStrictEqual([n, z.halkalar[2].neden.tr.length], [1, 300]);
});
test('plan: halkın gözünden videoda anlatıcının cinsiyeti yazılmalıdır', () => {
  const p = plan(5); p.sahneler[0].sabit = true; assert.strictEqual(P.cleanPlan(p, { sure: 30, tur: 'halk' }).anlatici, 'kadin'); delete p.anlatici; assert.throws(() => P.cleanPlan(p, { sure: 30, tur: 'halk' }), /anlatici/); assert.strictEqual(P.cleanPlan(p, { sure: 30 }).anlatici, '');
});

// Sahte Claude: istem türüne göre yanıt verir. gaps: her denetimin döndüreceği boşluklar (sırayla; Error = denetim yanıt vermedi)
function studio(gaps = [], n = 9) {
  const log = { chain: 0, plan: [], lines: [], check: [] };
  return { log, chat: async (m) => {
    const s = m[0].content;
    if (/Tarih araştırmacısısın/.test(s)) { log.chain++; return JSON.stringify(chain()); }
    if (/metin yazarısın/.test(s)) { log.lines.push(m); return JSON.stringify({ cumleler: Array.from({ length: n }, (_, i) => ({ sahne: i + 1, tr: `Cümle ${i + 1}, ${log.lines.length}. yazım.`, en: `Line ${i + 1}, take ${log.lines.length}.` })) }); }
    if (/ilk kez izleyen/.test(s)) { log.check.push(m); const g = gaps[log.check.length - 1] ?? []; if (g instanceof Error) throw g; return JSON.stringify({ eksikler: g }); }
    log.plan.push(m); return JSON.stringify(plan(n));
  } };
}
const TALE = { ...REQ, tur: 'gizli' }, gap = (tur, sahne = 3) => ({ sahne, tur, ne: { tr: `Surun neden yıkıldığı söylenmiyor (${sahne})`, en: 'Why the wall fell is not told' } });
test('hikâye: araştırma, plan, cümle ve denetim sırayla yürür; boşluk yoksa bir kez yazılır', async () => {
  const c = studio(), stages = [], s = await S.writeStory(TALE, { chat: c.chat, anlatim: true, stage: (x) => stages.push(x) }); assert.deepStrictEqual(stages, ['arastirma', 'plan', 'ses', 'mantik']);
  assert.deepStrictEqual([s.eksik, s.denetlendi, s.zincir.halkalar.length, s.sahneler[8].metin.en], [[], true, 5, 'Line 9, take 1.']); assert.match(c.log.lines[0][1].content, /Neden 2/); assert.match(c.log.lines[0][1].content, /Nasıl 2/); assert.match(c.log.check[0][1].content, /Cümle 3, 1\. yazım/);
});
test('hikâye: sözdeki boşluk yalnız cümleleri, sahnedeki boşluk planı yeniler', async () => {
  const a = studio([[gap('soz')]]), s = await S.writeStory(TALE, { chat: a.chat, anlatim: true }); assert.deepStrictEqual([a.log.plan.length, a.log.lines.length, s.eksik], [1, 2, []]); assert.match(a.log.lines[1][1].content, /Surun neden yıkıldığı söylenmiyor/); assert.match(a.log.lines[1][1].content, /Cümle 3, 1\. yazım/);
  const b = studio([[gap('sahne')]]); await S.writeStory(TALE, { chat: b.chat, anlatim: true }); assert.deepStrictEqual([b.log.plan.length, b.log.lines.length, b.log.chain], [2, 2, 1]); assert.match(b.log.plan[1][1].content, /Surun neden yıkıldığı söylenmiyor/);
});
test('hikâye: iki yeniden yazımdan sonra durur, en az boşluklu yazım kalır ve boşluk gösterilir', async () => {
  const c = studio([[gap('soz', 1), gap('soz', 2)], [gap('soz', 4)], [gap('soz', 5), gap('soz', 6)]]), s = await S.writeStory(TALE, { chat: c.chat, anlatim: true }); assert.deepStrictEqual([c.log.check.length, c.log.lines.length], [3, 3]); assert.deepStrictEqual([s.eksik.map((e) => e.sahne), s.sahneler[0].metin.tr], [[4], 'Cümle 1, 2. yazım.']);
});
test('hikâye: denetim yanıt vermezse taslak kaybolmaz, denetlenmediği yazılır', async () => {
  const s = await S.writeStory(TALE, { chat: studio([new Error('sınır')]).chat, anlatim: true }); assert.deepStrictEqual([s.denetlendi, s.eksik, s.sahneler.length], [false, [], 9]);
});
test('hikâye: anlatım kapalıyken cümle yazılmaz ve söz boşluğu sayılmaz', async () => {
  const c = studio([[gap('soz')]]), s = await S.writeStory(TALE, { chat: c.chat, anlatim: false }); assert.deepStrictEqual([c.log.lines.length, c.log.check.length, s.eksik, 'metin' in s.sahneler[0]], [0, 1, [], false]);
});
test('hikâye: hazır zincir yeniden araştırılmaz; durdurulan iş boşluk aramayı sürdürmez', async () => {
  const c = studio(); await S.writeStory({ ...TALE, zincir: await zincir(5) }, { chat: c.chat, anlatim: true }); assert.strictEqual(c.log.chain, 0);
  let n = 0; await assert.rejects(() => S.writeStory(TALE, { chat: studio([new Error('öldürüldü')]).chat, anlatim: true, check: () => { if (++n > 3) throw new Error('durduruldu'); } }), /durduruldu/);
});
test('cümle boyu: yeni sahneye daha uzun cümle sığar, türü olmayan eski videoda boy aynı kalır', async () => {
  const s = P.cleanPlan(plan(5), { sure: 30 }), ask = async (story) => { let sys = ''; await P.writeLines(story, { chat: async (m) => { sys = m[0].content; return JSON.stringify({ cumleler: story.sahneler.map((_, i) => ({ sahne: i + 1, tr: 'Kısa.', en: 'Short.' })) }); } }); return sys; }, { tur, ...old } = s;
  assert.match(await ask(s), /Türkçe en fazla 76, İngilizce en fazla 90 harf/); assert.match(await ask(old), /Türkçe en fazla 64, İngilizce en fazla 74 harf/); assert.strictEqual(P.LINE_MAX, 105);
});
