const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const s = require('../src/script');
const theme = require('../remotion/theme');

const ROOT = path.join(__dirname, '..');
const current = {
  title: 'Mıknatıslar',
  plan: { mood: 'merak uyandıran', palette: ['#2b4c7e', '#6fb1fc', '#f2c14e'], characters: ['bilimci'], background: 'laboratuvar' },
  scenes: [
    { seconds: 5, text: 'Mıknatıslar neden birbirini çeker?', note: 'Temel soru', motion: 'zoom-in', pose: 'talk' },
    { seconds: 5, text: 'Her mıknatısın iki kutbu vardır.', note: 'Kuzey ve güney', motion: 'pan-left', pose: 'gesture' },
    { seconds: 5, text: 'Pusulalar da bu yüzden çalışır!', note: 'Dünya da bir mıknatıs', motion: 'static', pose: 'talk' },
  ],
};

test('Tasarım düzeltmesi: LLM metni değiştirse bile scope=tasarim ise metin, açıklama ve süreler korunur', () => {
  const design = theme.normalizeDesign({ style: 'sinematik' }, 'Herkes');
  const resp = {
    scope: 'tasarim',
    title: 'Başka başlık',
    scenes: current.scenes.map((sc) => ({ ...sc, text: 'DEĞİŞMİŞ METİN', seconds: 3 })),
    design: { ...design, subtitleScale: 1.4 },
  };
  const r = s.applyRevision(resp, { current, design, audience: 'Herkes', duration: 15 });
  assert.strictEqual(r.scope, 'tasarim');
  assert.deepStrictEqual(r.script.scenes.map((x) => [x.text, x.note, x.seconds]), current.scenes.map((x) => [x.text, x.note, x.seconds]));
  assert.strictEqual(r.script.title, current.title);
  assert.strictEqual(r.design.subtitleScale, 1.4);
  const changed = Object.keys(r.design).filter((k) => r.design[k] !== design[k]);
  assert.deepStrictEqual(changed, ['subtitleScale']);
});

test('Tasarım düzeltmesi: yalnızca design dönerse senaryo aynen kalır', () => {
  const design = theme.normalizeDesign({ style: 'sinematik' }, 'Herkes');
  const r = s.applyRevision({ scope: 'tasarim', design: { characters: false } }, { current, design, audience: 'Herkes', duration: 15 });
  assert.deepStrictEqual(r.script, current);
  assert.strictEqual(r.design.characters, false);
});

test('Stil Sade→Sinematik değişince efektler sinematik varsayılanlarla açılır', () => {
  const design = theme.normalizeDesign({ style: 'sade' }, 'Herkes');
  assert.strictEqual(design.grain, 0);
  const r = s.applyRevision({ scope: 'tasarim', design: { style: 'sinematik' } }, { current, design, audience: 'Herkes', duration: 15 });
  assert.strictEqual(r.design.style, 'sinematik');
  assert.strictEqual(r.design.grain, theme.THEMES.sinematik.effects.grain);
  assert.strictEqual(r.design.characters, true);
});

test('Kitle Çocuk ise Sinematik stil, açıklama satırı ve arayüz detayları kapatılır', () => {
  const d = theme.normalizeDesign({ style: 'sinematik', secondLine: true, uiDetails: true }, 'Çocuk');
  assert.strictEqual(d.style, 'sade');
  assert.strictEqual(d.secondLine, false);
  assert.strictEqual(d.uiDetails, false);
  const r = s.applyRevision({ scope: 'tasarim', design: { style: 'sinematik' } }, { current, design: d, audience: 'Çocuk', duration: 15 });
  assert.strictEqual(r.design.style, 'sade');
});

test('Sade stilde efektler kapalı; değerler sınırlar içinde tutulur', () => {
  const d = theme.normalizeDesign({ style: 'sade', grain: 1, vignette: 1, pixel: 1, subtitleScale: 9, darkness: -3 }, 'Herkes');
  assert.deepStrictEqual([d.grain, d.vignette, d.pixel], [0, 0, 0]);
  assert.strictEqual(d.subtitleScale, 1.6);
  assert.strictEqual(d.darkness, 0);
});

test('Stil ve format sistem talimatına panelden parametre olarak gider', () => {
  const a = s.buildSystemPrompt({ audience: 'Herkes', duration: 30, style: 'sinematik', format: 'yatay' });
  const b = s.buildSystemPrompt({ audience: 'Herkes', duration: 30, style: 'sade', format: 'dikey' });
  assert.match(a, /Stil: sinematik/);
  assert.match(a, /yatay \(16:9\)/);
  assert.match(b, /Stil: sade/);
  assert.match(b, /dikey \(9:16\)/);
  assert.doesNotMatch(b, /sinematik|yatay/);
  // açıklama satırı alanı yalnızca Çocuk dışındaki kitlelerde istenir
  assert.match(a, /"note"/);
  assert.doesNotMatch(s.buildSystemPrompt({ audience: 'Çocuk', duration: 30 }), /"note"/);
});

test('Seslendirme alanı: her sahnenin metni, başlangıcı ve süresi ayrı tutulur', () => {
  const n = s.buildNarration(current);
  assert.strictEqual(n.totalSeconds, 15);
  assert.deepStrictEqual(n.segments.map((x) => [x.index, x.start, x.seconds, x.text]), [
    [0, 0, 5, current.scenes[0].text], [1, 5, 5, current.scenes[1].text], [2, 10, 5, current.scenes[2].text],
  ]);
  assert.ok(n.segments.every((x) => x.audioFile === null));
});

test('Bileşenlerde sabit renk kodu yok (renkler tema dosyasından)', () => {
  const dir = path.join(ROOT, 'remotion', 'components');
  for (const f of fs.readdirSync(dir)) {
    const src = fs.readFileSync(path.join(dir, f), 'utf8');
    const hits = src.match(/['"`]#[0-9a-fA-F]{3,8}\b|rgba?\(/g);
    assert.strictEqual(hits, null, `${f} içinde sabit renk: ${hits}`);
  }
});

test('Font dosyası ve lisansları repoda', () => {
  assert.ok(fs.statSync(path.join(ROOT, 'remotion', 'public', 'fonts', 'Rubik.ttf')).size > 100000);
  assert.match(fs.readFileSync(path.join(ROOT, 'remotion', 'public', 'fonts', 'OFL.txt'), 'utf8'), /SIL Open Font License/);
  assert.match(fs.readFileSync(path.join(ROOT, 'LICENSE'), 'utf8'), /MIT License/);
});

// --- Konuya göre tasarım planı ------------------------------------------------
const { buildTheme, contrast, hexToHsl, luminance } = theme;
const PLANS = {
  aile: { mood: 'sıcak', palette: ['#f4a261', '#e9c46a', '#fff1e0', '#8d5a3b'] },
  deniz: { mood: 'sakin', palette: ['#0077b6', '#90e0ef', '#caf0f8', '#03045e'] },
  orman: { mood: 'sakin', palette: ['#2d6a4f', '#95d5b2', '#d8f3dc', '#6b4f2c'] },
  bilim: { mood: 'merak uyandıran', palette: ['#2b4c7e', '#6fb1fc', '#f2c14e', '#e8f1ff'] },
};
const hue = (hex) => hexToHsl(hex)[0];

test('Tema plandan kurulur: konu değişince renkler değişir (sabit varsayılan yok)', () => {
  const bgs = Object.values(PLANS).map((pl) => buildTheme(pl, 'sade', 'Herkes').bg);
  assert.strictEqual(new Set(bgs).size, bgs.length);
  assert.ok(hue(buildTheme(PLANS.deniz, 'sade', 'Herkes').bg) > 180 && hue(buildTheme(PLANS.deniz, 'sade', 'Herkes').bg) < 250, 'deniz mavi');
  const forest = hue(buildTheme(PLANS.orman, 'sade', 'Herkes').bg);
  assert.ok(forest > 90 && forest < 170, 'orman yeşil');
  const fam = hue(buildTheme(PLANS.aile, 'sade', 'Herkes').bg);
  assert.ok(fam > 15 && fam < 50, 'aile sıcak');
});

test('Aynı plan: Sinematik daha koyu ve az doygun, Çocuk daha yumuşak ve açık', () => {
  for (const pl of Object.values(PLANS)) {
    const sade = buildTheme(pl, 'sade', 'Herkes');
    const cine = buildTheme(pl, 'sinematik', 'Herkes');
    const kid = buildTheme(pl, 'sade', 'Çocuk');
    assert.ok(luminance(cine.bg) < luminance(sade.bg) * 0.6, 'sinematik daha koyu');
    assert.ok(hexToHsl(cine.palette[0])[1] < hexToHsl(sade.palette[0])[1] + 1e-9, 'sinematik daha az doygun');
    assert.ok(hexToHsl(kid.palette[0])[2] >= hexToHsl(sade.palette[0])[2] - 1e-9, 'çocuk daha açık');
  }
});

test('Yazı kontrastı her planda en az 4.5:1 (yazı rengi plandan otomatik seçilir)', () => {
  const rand = (n) => '#' + ((n * 2654435761) >>> 8 & 0xffffff).toString(16).padStart(6, '0');
  const plans = [...Object.values(PLANS), ...Array.from({ length: 60 }, (_, i) => ({ palette: [rand(i + 1), rand(i + 101), rand(i + 201)] }))];
  for (const pl of plans) {
    for (const [style, aud] of [['sade', 'Herkes'], ['sinematik', 'Yetişkin'], ['sade', 'Çocuk']]) {
      const t = buildTheme(pl, style, aud);
      const c = contrast(t.ink, t.plate);
      assert.ok(c >= 4.5, `${pl.palette} ${style}/${aud}: ${c.toFixed(2)}`);
    }
  }
});

test('Plan bozuksa duyguya göre yedek palet; yedeklerde varsayılan yeşil/kırmızı yok', () => {
  const t = buildTheme({ mood: 'sakin', palette: ['mavi'] }, 'sade', 'Herkes');
  assert.deepStrictEqual(t.palette.length, theme.MOOD_PALETTES.sakin.length);
  for (const pal of Object.values(theme.MOOD_PALETTES)) {
    const h = hue(pal[0]);
    assert.ok(!(h < 15 || h > 345) && !(h > 90 && h < 160), `${pal[0]} kırmızı/yeşil olmamalı`);
  }
});

test('Renk değişikliği (tasarım) planı günceller, anlatımı korur', () => {
  const design = theme.normalizeDesign({ style: 'sade' }, 'Herkes');
  const r = s.applyRevision({ scope: 'tasarim', plan: { palette: ['#0b3d91', '#5dade2', '#d6eaf8'] }, design: {} }, { current, design, audience: 'Herkes', duration: 15 });
  assert.deepStrictEqual(r.script.plan.palette, ['#0b3d91', '#5dade2', '#d6eaf8']);
  assert.deepStrictEqual(r.script.plan.characters, current.plan.characters);
  assert.strictEqual(r.script.plan.background, current.plan.background);
  assert.deepStrictEqual(r.script.scenes.map((x) => x.text), current.scenes.map((x) => x.text));
});

test('Karakter kataloğu: her karakterin çizimi var, adlar eşlenir', () => {
  const cat = require('../remotion/catalog');
  // insan karakterlerinin tanımı (yaş, saç, kıyafet) rig geometrisiyle birlikte engine/rig.js'te
  const src = ['components/Characters.jsx', 'engine/rig.js'].map((f) => fs.readFileSync(path.join(ROOT, 'remotion', f), 'utf8')).join('\n');
  for (const id of Object.keys(cat.CHARACTERS)) assert.match(src, new RegExp(`\\b${id}\\b`), `${id} çizimi yok`);
  assert.strictEqual(cat.matchCharacter('Astronot'), 'astronot');
  assert.strictEqual(cat.matchCharacter('baba'), 'baba');
  assert.strictEqual(cat.matchCharacter('ejderha'), null);
  assert.strictEqual(cat.matchBackground('Laboratuvar'), 'laboratuvar');
  assert.strictEqual(cat.matchBackground('uzay boşluğu'), 'uzay');
});
