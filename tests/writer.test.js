// Hedef kelime sayısı sınanır: sağlayıcının tempo çarpanı bu dosyada kapalıdır
process.env.SCRIPT_TTS_PACE = 'off';
// Senarist (1. aşama): hikâye güçlü modelde yazılır, 2. aşama metni değiştiremez; senarist düşerse eski yol çalışır.
const test = require('node:test');
const assert = require('node:assert');
const { LOC } = require('./helpers/fixtures');
const S = require('../src/script');

const STORY = {
  title: 'Masadaki Küçük Avcı',
  scenes: [
    { narration: 'Gece yarısı bir çıt sesi duyulur. Bardak yerde, kedi ise masada sizi süzüyor.', visual: 'karanlık mutfak, masa' },
    { narration: 'Tesadüf mü? Hayır. Kediler dünyayı önce patileriyle yoklar.', visual: 'yakın plan pati' },
    { narration: 'Masadan yuvarlanan bir kalem, onun gözünde kaçan bir avdır.', visual: 'kalem yuvarlanıyor' },
    { narration: 'Ama işin öteki yüzü de var: her düşüşte koşarak gelen sizsiniz.', visual: 'insan koşuyor' },
    { narration: 'Oysa bu oyunun bir kuralı var: tepki ne kadar büyükse, oyun o kadar uzar.', visual: 'kedi kuyruğunu sallar' },
    { narration: 'Bilim insanları buna öğrenilmiş dikkat çekme davranışı diyor.', visual: 'kitaplar, not defteri' },
    { narration: 'Çözüm basit görünür: düşen şeye sakin kalın, ona başka bir oyun verin.', visual: 'oyuncak top' },
    { narration: 'Yani suçlu ne intikam ne kötülük; içgüdü, merak ve biraz da can sıkıntısı.', visual: 'kedi göz kırpar' },
  ],
};
const planReply = (n, text = 'Bu cümle ikinci aşamanın kendi uydurduğu metindir.') => JSON.stringify({
  title: 'Teknik başlık',
  plan: { mood: 'merak uyandıran', palette: ['#2b2d42', '#8d99ae', '#edf2f4'], characters: ['ogretmen'], background: 'ic-mekan' },
  scenes: Array.from({ length: n }, (_, i) => ({ seconds: 9, location: LOC(i), narration: text, motion: 'zoom-in', character_pose: 'talk' })),
});
const params = { topic: 'Kedi neden masadan bir şeyler düşürür?', audience: 'Herkes', duration: 45, language: 'tr' };
const quiet = { warn() {}, info() {} };

test('senarist: metin ikinci aşamada harfi harfine korunur, hazır anlatım istemde', async () => {
  const seen = [];
  const writerChat = async (m) => { seen.push(['writer', m]); return JSON.stringify(STORY); };
  const chat = async (m) => { seen.push(['plan', m]); return planReply(8); };
  const r = await S.createScript(params, { chat, writerChat, log: quiet });
  assert.strictEqual(r.story, true);
  assert.deepStrictEqual(r.script.scenes.map((s) => s.text), STORY.scenes.map((s) => s.narration));
  assert.strictEqual(r.script.title, STORY.title);
  assert.strictEqual(r.script.scenes.reduce((a, s) => a + s.seconds, 0), 45);
  assert.match(seen[0][1][0].content, /HİKÂYE YAPISI/);
  assert.match(seen[1][1][0].content, /editörüsün/, 'senaristten sonra editör');
  const planSys = seen.find((x) => x[0] === 'plan')[1][0].content;
  assert.match(planSys, /HAZIR ANLATIM/);
  assert.match(planSys, /1\. narration: "Gece yarısı bir çıt sesi duyulur\./);
  assert.match(planSys, /görsel: karanlık mutfak, masa/);
});

test('senarist: teknik plan farklı sayıda sahne döndürürse görsel alanlar orantılı eşlenir, anlatım korunur', async () => {
  const warns = [];
  const r = await S.createScript(params, { chat: async () => planReply(4), writerChat: async () => JSON.stringify(STORY), log: { warn: (m) => warns.push(m), info() {} } });
  assert.strictEqual(r.story, true);
  assert.deepStrictEqual(r.script.scenes.map((s) => s.text), STORY.scenes.map((s) => s.narration));
  assert.ok(warns.some((w) => /orantılı eşlendi/.test(w)));
  const ids = r.script.scenes.map((s) => s.location.id);
  assert.ok(ids.every((id, i) => i === 0 || id !== ids[i - 1]), 'ardışık aynı mekân kalmaz (onarım)');
});

test('senarist: hata verirse ya da geçersiz yazarsa tek aşamalı eski yola dönülür', async () => {
  const warns = [];
  const log = { warn: (m) => warns.push(m), info() {} };
  const text = 'Kediler masadaki nesneleri merakla yere iter ve sonucu izler.';
  const r = await S.createScript(params, { chat: async () => planReply(8, text), writerChat: async () => { throw new Error('503'); }, log });
  assert.ok(!r.story);
  assert.strictEqual(r.script.scenes[0].text, text);
  assert.ok(warns.some((w) => /senarist aşaması kullanılamadı/.test(w)));
  const r2 = await S.createScript(params, { chat: async () => planReply(8, text), writerChat: async () => '{"scenes": []}', log: quiet });
  assert.ok(!r2.story);
});

test('senarist: "scenes" yanlışlıkla "plan" içine yazılırsa tanınır', async () => {
  const nested = JSON.parse(planReply(8));
  nested.plan.scenes = nested.scenes;
  delete nested.scenes;
  const r = await S.createScript(params, { chat: async () => JSON.stringify(nested), writerChat: async () => JSON.stringify(STORY), log: quiet });
  assert.strictEqual(r.story, true);
  assert.strictEqual(r.script.scenes.length, 8);
  assert.strictEqual(r.script.plan.scenes, undefined);
});

test('senarist: editör aşaması düzeltir; editör bozuk yanıt verirse taslak kalır', async () => {
  const fixed = { ...STORY, scenes: STORY.scenes.map((s, i) => (i === 2 ? { ...s, narration: 'Masadan yuvarlanan bir kalem, onun gözünde kaçmaya çalışan bir avdır.' } : s)) };
  let calls = 0;
  const writerChat = async (m) => { calls++; if (/TEK TEK/.test(m[0].content)) return '{"fixes": []}'; return JSON.stringify(/editörüsün/.test(m[0].content) ? fixed : STORY); };
  const r = await S.createScript(params, { chat: async () => planReply(8), writerChat, log: quiet });
  assert.strictEqual(calls, 3, 'senarist + editör + son okuma');
  assert.strictEqual(r.script.scenes[2].text, fixed.scenes[2].narration);
  const keep = await S.createScript(params, { chat: async () => planReply(8), writerChat: async (m) => (/editörüsün/.test(m[0].content) ? JSON.stringify({ scenes: STORY.scenes.slice(0, 7) }) : JSON.stringify(STORY)), log: quiet });
  assert.deepStrictEqual(keep.script.scenes.map((s) => s.text), STORY.scenes.map((s) => s.narration), 'sahne sayısı değişirse taslak kalır');
});

test('diyalog: konuşan korunur, bilinmeyen konuşan anlatıcı olur, konuşan karakter plana eklenir', async () => {
  const story = { title: 'Masa', scenes: STORY.scenes.map((s, i) => ({ ...s, speaker: ['anlatici', 'cocuk', 'ogretmen', 'uzayli'][i % 4], narration: i === 1 ? `Çocuk: "${s.narration}"` : s.narration })) };
  let sys = '';
  const writerChat = async (m) => { if (!sys) sys = m[0].content; return JSON.stringify(story); };
  const r = await S.createScript({ ...params, dialogue: true, sceneCount: 8 }, { chat: async () => planReply(8), writerChat, log: quiet });
  assert.match(sys, /DİYALOG MODU/);
  assert.strictEqual(r.story, true);
  assert.deepStrictEqual(r.script.scenes.map((s) => s.speaker).slice(0, 4), ['anlatici', 'cocuk', 'ogretmen', 'anlatici']);
  assert.strictEqual(r.script.scenes[1].text, STORY.scenes[1].narration, 'replikteki "Ad:" ve tırnak atılır');
  assert.deepStrictEqual(r.script.plan.characters, ['cocuk', 'ogretmen'], 'ekranda yalnızca konuşanlar');
});

test('diyalog: hiç karakter repliği yoksa reddedilir', () => {
  assert.throws(() => S.validateStory({ scenes: STORY.scenes.map((s) => ({ ...s, speaker: 'anlatici' })) }, { duration: 45, sceneCount: 8, speakers: ['cocuk'] }), /karakter repliği yok/);
});

test('validateStory: markdown temizlenir, uzunluk ve sahne sayısı denetlenir', () => {
  const ok = S.validateStory({ title: '**Başlık**', scenes: STORY.scenes.map((s) => ({ ...s, narration: `**${s.narration}**` })) }, { duration: 45 }).story;
  assert.strictEqual(ok.title, 'Başlık');
  assert.ok(!ok.scenes[0].narration.includes('*'));
  assert.throws(() => S.validateStory({ scenes: STORY.scenes.slice(0, 2) }, { duration: 45 }), /sahne sayısı/);
  assert.strictEqual(S.validateStory(STORY, { duration: 45 }).story.scenes.length, 8);
  const long = { scenes: STORY.scenes.map((s) => ({ narration: `${s.narration} ${'çok uzun bir ek cümle daha burada yer alıyor.'.repeat(4)}` })) };
  assert.throws(() => S.validateStory(long, { duration: 45 }), /çok uzun/);
});

test('duygu: senarist yazar, sahneye taşınır; geçersiz duygu atılır', async () => {
  const story = { ...STORY, scenes: STORY.scenes.map((s, i) => ({ ...s, emotion: ['Merak', 'heyecan', 'Şaşkınlık', 'uydurma'][i % 4] })) };
  const r = await S.createScript(params, { chat: async () => planReply(8), writerChat: async () => JSON.stringify(story), log: quiet });
  assert.deepStrictEqual(r.script.scenes.slice(0, 4).map((s) => s.emotion), ['merak', 'heyecan', 'saskinlik', undefined]);
  assert.match(S.writerPrompt({ audience: 'Herkes', duration: 45 }), /"emotion"/);
});

test('senarist model zinciri: ilk model düşerse sıradaki denenir ve düşen model bir süre atlanır', async () => {
  const prev = process.env.SCRIPT_WRITER_MODEL;
  process.env.SCRIPT_WRITER_MODEL = 'test/a,test/b';
  try {
    const tried = [];
    const chat = async (m, o) => { tried.push(o.model); if (o.model === 'test/a') throw new Error('timeout'); return '{"ok":1}'; };
    assert.strictEqual(await S.writerChat([], { chat, log: quiet }), '{"ok":1}');
    assert.strictEqual(await S.writerChat([], { chat, log: quiet }), '{"ok":1}');
    assert.deepStrictEqual(tried, ['test/a', 'test/b', 'test/b'], 'düşen model ikinci çağrıda atlanır');
  } finally {
    if (prev === undefined) delete process.env.SCRIPT_WRITER_MODEL; else process.env.SCRIPT_WRITER_MODEL = prev;
  }
});

test('senarist: kısa kalan geçerli metin, zayıf modele dönmek yerine kullanılır', async () => {
  const shortStory = { title: 'Kısa', scenes: STORY.scenes.map((s) => ({ ...s, narration: s.narration.split(' ').slice(0, 7).join(' ') + '.' })) };
  let n = 0;
  const r = await S.createScript(params, { chat: async () => planReply(8), writerChat: async () => { n++; return JSON.stringify(shortStory); }, log: quiet });
  assert.strictEqual(r.story, true);
  assert.ok(n >= 2, 'önce uzatma istenir');
  assert.strictEqual(r.script.scenes[0].text, shortStory.scenes[0].narration);
});

test('senarist: kısa vurgu cümlesi (4 kelimeden az) teknik aşamada reddedilmez', async () => {
  const story = { ...STORY, scenes: STORY.scenes.map((s, i) => (i === 0 ? { ...s, narration: 'Uzayda ses yoktur.' } : s)) };
  const r = await S.createScript(params, { chat: async () => planReply(8), writerChat: async () => JSON.stringify(story), log: quiet });
  assert.strictEqual(r.story, true);
  assert.strictEqual(r.script.scenes[0].text, 'Uzayda ses yoktur.');
  assert.ok(!('_story' in r.script.scenes[0]), 'iç işaret senaryoya yazılmaz');
});

test('son okuma: sorunlu cümle düzeltilir, aşırı kısaltma/şişirme reddedilir, hata akışı durdurmaz', async () => {
  const story = { title: 'T', scenes: [{ narration: 'Astronotlar helmeleri temas ettirerek konuşabilir.' }, { narration: 'Ses havada saniyede yaklaşık 340 metre yol alır.' }, { narration: 'Uzayda atomlar arasında kilometrelerce boşluk vardır.' }] };
  const chat = async (m) => {
    assert.match(m[0].content, /TEK TEK/);
    return JSON.stringify({ fixes: [
      { scene: 1, problem: 'yanlış kelime', narration: 'Astronotlar kasklarını temas ettirerek konuşabilir' },
      { scene: 3, problem: 'kısaltma', narration: 'Boşluk.' },
      { scene: 9, problem: 'yok', narration: 'x y z.' },
    ] });
  };
  const r = await S.proofStory(story, { topic: 'Uzay' }, { chat, log: quiet });
  assert.strictEqual(r.scenes[0].narration, 'Astronotlar kasklarını temas ettirerek konuşabilir.');
  assert.strictEqual(r.scenes[2].narration, story.scenes[2].narration, 'aşırı kısaltma reddedildi');
  assert.strictEqual(r.proofed.length, 1);
  const same = await S.proofStory(story, { topic: 'Uzay' }, { chat: async () => { throw new Error('503'); }, log: quiet });
  assert.strictEqual(same, story);
});

test('editör: uzun taslak hedefe kısaltılır (duygulu okuma süreyi aşmasın)', async () => {
  const long = { title: 'T', scenes: Array.from({ length: 8 }, (_, i) => ({ narration: `Bu ${i + 1}. sahnede arılar çiçekten çiçeğe uçar, nektar toplar ve kovana döner; yol uzun ve yorucudur.`, visual: 'bahçe' })) };
  const short = { title: 'T', scenes: long.scenes.map((s, i) => ({ ...s, narration: `Arılar ${i + 1}. kez çiçekten nektar toplayıp yorulmadan kovana geri döner, yol uzun sürer.` })) };
  const prompts = [];
  const writerChat = async (m) => {
    prompts.push(m[0].content);
    if (/TEK TEK/.test(m[0].content)) return '{"fixes": []}';
    return JSON.stringify(/editörüsün/.test(m[0].content) ? short : long);
  };
  const r = await S.writeStory({ topic: 'Arılar', audience: 'Herkes', duration: 45, language: 'tr', sceneCount: 8 }, { chat: writerChat, log: quiet });
  assert.ok(prompts.some((p) => /taslak uzun/.test(p)), 'editöre kısaltma görevi verildi');
  assert.strictEqual(r.scenes[0].narration, short.scenes[0].narration);
});

test('senarist: uzun ya da selamlı açılış yeniden yazdırılır; düzelmezse metin yine kullanılır', async () => {
  const slow = { ...STORY, scenes: [{ ...STORY.scenes[0], narration: 'Merhaba, bugün kedilerin masadan neden eşya düşürdüğüne bakacağız.' }, ...STORY.scenes.slice(1)] };
  const run = async (drafts) => { let n = 0; const sent = []; const r = await S.writeStory({ topic: 'Kedi', audience: 'Herkes', duration: 45, language: 'tr', sceneCount: 8 }, { log: quiet, chat: async (m) => { if (/TEK TEK/.test(m[0].content)) return '{"fixes": []}'; if (/editörüsün/.test(m[0].content)) return 'bozuk'; sent.push(m); return JSON.stringify(drafts[Math.min(n++, drafts.length - 1)]); } }); return { r, sent }; };
  const a = await run([slow, STORY]); assert.strictEqual(a.r.scenes[0].narration, STORY.scenes[0].narration); assert.match(a.sent[0][0].content, /en çok 9 kelime/); assert.match(a.sent[1].at(-1).content, /selamlama/);
  const b = await run([slow]); assert.strictEqual(b.r.scenes[0].narration, slow.scenes[0].narration);
});

test('mekân: senaristin görsel notundaki yer mekânı belirler; kurala uymazsa plan modelininki kalır', async () => {
  const places = ['Çiçek bahçesi', 'Kovanın içi', 'Lavanta tarlası', 'Kovanın içi', 'Çiçek bahçesi', 'Arı kovanı önü', 'Lavanta tarlası', 'Kovanın içi'];
  const story = { ...STORY, scenes: STORY.scenes.map((s, i) => (i % 2 ? { ...s, visual: `${places[i]}: arılar çalışıyor` } : { ...s, place: places[i], visual: 'arılar çalışıyor' })) };
  const r = await S.createScript(params, { chat: async () => planReply(8), writerChat: async (m) => (/TEK TEK/.test(m[0].content) ? '{"fixes": []}' : JSON.stringify(story)), log: quiet });
  const names = r.script.scenes.map((s) => s.location.name);
  assert.deepStrictEqual(names, places);
  assert.match(r.script.scenes[0].location.id, /^doga-/, 'çiçek bahçesi doğa arka planı');
  assert.match(r.script.scenes[1].location.id, /^doga-kovan/, 'kovan doğa arka planında');
  assert.strictEqual(r.script.scenes[1].location.id, r.script.scenes[3].location.id, 'aynı yer aynı mekân');
  // ardışık aynı yer: plan modelinin mekânları kullanılır
  const bad = { ...STORY, scenes: STORY.scenes.map((s) => ({ ...s, visual: 'Mutfak: masa' })) };
  const r2 = await S.createScript(params, { chat: async () => planReply(8), writerChat: async (m) => (/TEK TEK/.test(m[0].content) ? '{"fixes": []}' : JSON.stringify(bad)), log: quiet });
  assert.ok(r2.script.scenes.every((s) => s.location.name !== 'Mutfak'));
});

test('mekân: senaristin yerlerinde ardışık tekrar varsa yerler korunur, tekrar kaydırılır', async () => {
  const places = ['Mutfak masası', 'Mutfak masası', 'Kovan girişi', 'Çiçek bahçesi', 'Laboratuvar', 'Kovan girişi', 'Çiçek bahçesi', 'Laboratuvar'];
  const story = { ...STORY, scenes: STORY.scenes.map((s, i) => ({ ...s, place: places[i], visual: 'arılar' })) };
  const r = await S.createScript(params, { chat: async () => planReply(8), writerChat: async (m) => (/TEK TEK/.test(m[0].content) ? '{"fixes": []}' : JSON.stringify(story)), log: quiet });
  const names = r.script.scenes.map((s) => s.location.name);
  assert.ok(names.every((n) => places.includes(n)), names.join(','));
  for (let i = 1; i < names.length; i++) assert.notStrictEqual(names[i], names[i - 1]);
});

test('senarist zinciri: Claude kimliği varsa önce Claude, hata verirse NVIDIA yedeğe geçer', async () => {
  const keep = { k: process.env.ANTHROPIC_API_KEY, m: process.env.SCRIPT_WRITER_MODEL, c: process.env.SCRIPT_WRITER_CLAUDE };
  try {
    delete process.env.SCRIPT_WRITER_MODEL;
    process.env.ANTHROPIC_API_KEY = 'test';
    delete process.env.SCRIPT_WRITER_CLAUDE;
    assert.strictEqual(S.writerModels()[0], 'claude-opus-5-5');
    process.env.SCRIPT_WRITER_CLAUDE = 'off';
    assert.ok(!S.writerModels().some((m) => m.startsWith('claude')), 'SCRIPT_WRITER_CLAUDE=off');
    delete process.env.SCRIPT_WRITER_CLAUDE;
    const seen = [];
    let t0 = 1e12;
    const out = await S.writerChat([{ role: 'user', content: 'x' }], {
      now: () => (t0 += 1),
      log: quiet,
      claude: async (m, o) => { seen.push(o.model); throw new Error('401'); },
      chat: async (m, o) => { seen.push(o.model); return 'nvidia yanıtı'; },
    });
    assert.strictEqual(out, 'nvidia yanıtı');
    assert.strictEqual(seen[0], 'claude-opus-5-5');
    assert.strictEqual(seen[1], S.FREE_WRITER);
  } finally {
    for (const [k, v] of [['ANTHROPIC_API_KEY', keep.k], ['SCRIPT_WRITER_MODEL', keep.m], ['SCRIPT_WRITER_CLAUDE', keep.c]]) if (v === undefined) delete process.env[k]; else process.env[k] = v;
  }
});

test('senarist zinciri: panelde ücretsiz model seçilince öteki ücretsizler yedekte kalır', () => {
  const keep = process.env.SCRIPT_WRITER_MODEL;
  try {
    process.env.SCRIPT_WRITER_MODEL = S.FAST_WRITER;
    const list = S.writerModels();
    assert.deepStrictEqual(list.slice(0, 2), [S.FAST_WRITER, S.FREE_WRITER]);
    assert.strictEqual(new Set(list).size, list.length);
    assert.ok(!list.some((m) => m.startsWith('claude')), 'ücretsiz seçilmişse Claude kullanılmaz');
  } finally {
    if (keep === undefined) delete process.env.SCRIPT_WRITER_MODEL; else process.env.SCRIPT_WRITER_MODEL = keep;
  }
});

test('senarist zinciri: claude-code (abonelik) seçilince Claude Code çağrılır', async () => {
  const keep = process.env.SCRIPT_WRITER_MODEL;
  try {
    process.env.SCRIPT_WRITER_MODEL = 'claude-code,nvidia/x';
    const seen = [];
    const out = await S.writerChat([{ role: 'system', content: 's' }, { role: 'user', content: 'u' }], {
      log: quiet,
      claudeCode: async (m) => { seen.push(m.length); return 'abonelik yanıtı'; },
      chat: async () => { throw new Error('çağrılmamalı'); },
    });
    assert.strictEqual(out, 'abonelik yanıtı');
    assert.deepStrictEqual(seen, [2]);
  } finally {
    if (keep === undefined) delete process.env.SCRIPT_WRITER_MODEL; else process.env.SCRIPT_WRITER_MODEL = keep;
  }
});

test('requestJson: zaman aşımında istek bir kez daha denenir; ikinci zaman aşımı anlaşılır hata verir', async () => {
  const S = require('../src/script');
  const timeout = () => Object.assign(new Error('The operation was aborted due to timeout'), { name: 'TimeoutError' });
  let n = 0;
  const r = await S.requestJson([{ role: 'user', content: 'x' }], (o) => ({ v: o.v }), { chat: async () => { n += 1; if (n === 1) throw timeout(); return '{"v": 1}'; }, log: { warn() {} } });
  assert.strictEqual(r.v, 1);
  assert.strictEqual(n, 2);
  await assert.rejects(S.requestJson([{ role: 'user', content: 'x' }], (o) => o, { chat: async () => { throw timeout(); }, log: { warn() {} } }), (e) => /zamanında yanıt vermedi/.test(e.userMessage));
});

test('planlayıcı: NVIDIA zaman aşımında Claude Code yedeği; sonraki istekler 10 dk doğrudan yedeğe gider', async () => {
  const S = require('../src/script');
  S.resetPlannerCooldown();
  let nv = 0; const cc = [];
  const deps = { nvidia: async () => { nv += 1; throw Object.assign(new Error('timeout'), { name: 'TimeoutError' }); }, claudeCode: async (m, o) => { cc.push(o.model); return '{"ok":1}'; }, available: () => true, now: () => 1000, log: { warn() {} } };
  assert.strictEqual(await S.plannerChat([{ role: 'user', content: 'x' }], {}, deps), '{"ok":1}');
  assert.strictEqual(await S.plannerChat([{ role: 'user', content: 'y' }], {}, deps), '{"ok":1}');
  assert.strictEqual(nv, 1, 'ikinci istekte NVIDIA atlanır');
  assert.deepStrictEqual(cc, ['sonnet', 'sonnet']);
  S.resetPlannerCooldown();
  // Geçersiz anahtar gibi servis dışı hatalar yedeğe gitmez
  await assert.rejects(S.plannerChat([], {}, { ...deps, nvidia: async () => { throw new Error('NVIDIA API hatası 401: x'); } }), /401/);
  // Claude yoksa istek öteki ücretsiz modele gider, sonraki istekler susan modeli beklemez
  const models = [];
  const free = { ...deps, available: () => false, nvidia: async (m, o) => { models.push(o.model || 'varsayılan'); if (!o.model) throw Object.assign(new Error('timeout'), { name: 'TimeoutError' }); return '{"ok":2}'; } };
  assert.strictEqual(await S.plannerChat([], {}, free), '{"ok":2}');
  assert.strictEqual(await S.plannerChat([], {}, free), '{"ok":2}');
  assert.deepStrictEqual(models, ['varsayılan', S.FAST_WRITER, S.FAST_WRITER]);
  S.resetPlannerCooldown();
  // Yedek de yanıt vermezse ilk hata aynen döner
  await assert.rejects(S.plannerChat([], {}, { ...deps, available: () => false }), /timeout/);
  S.resetPlannerCooldown();
});
