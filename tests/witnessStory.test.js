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
  for (const [bad, re] of [[chain(3), /4-9 halka/], [chain(10), /4-9 halka/], [broken((c) => { c.halkalar[2].neden.tr = ''; }), /3\. halka neden/], [broken((c) => { c.halkalar[0].kaynak = ['kitapta okudum']; }), /1\. halka.*kaynağı yok/]]) {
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
