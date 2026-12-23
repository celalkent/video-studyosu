// Mürekkep çizgili rehber videoları: iki dil aynı sahne düzenini paylaşır, her an kurulabilir, ses süreyi tam tutar.
const test = require('node:test');
const assert = require('node:assert');
require('../remotion/ink/kraken');
const { mix } = require('../remotion/ink/sound');
const { SR } = require('../remotion/pixel/sound');
const S = globalThis.InkStory, finite = (v) => v.flat(3).every(Number.isFinite);

test('mürekkep: Türkçe ve İngilizce metin, altyazı yeri ve ses ipuçları aynı sahne sayısında', () => {
  for (const l of ['tr', 'en']) assert.strictEqual(S.LINES[l].length, S.CUES.length, l);
  assert.strictEqual(S.CAPTION_Y.length, S.CUES.length);
  assert.deepStrictEqual(Object.keys(S.TEXT.tr), Object.keys(S.TEXT.en));
});

test('mürekkep: her sahnenin her anında kamera, kollar ve sis geçerli sayılardır', () => {
  for (let k = 0; k < S.CUES.length; k++) for (let i = 0; i <= 20; i++) {
    const p = i / 20, s = S.stage(k, { T: k * 3 + p * 3, t: p * 3, D: 3, p, X: S.TEXT.tr }), id = `sahne ${k} p=${p}`;
    assert.ok(finite([s.cam.pos, s.cam.M]), id);
    assert.ok(s.tents.length <= 10 && s.tents.every((t) => t.P.length === 6 && finite(t.P) && finite(t.side)), id);
    assert.ok(s.puffs.every(([P, r, a]) => finite([P, r, a])), id);
  }
});

test('mürekkep: ses miksi videoyu tam doldurur ve kırpılmaz', () => {
  const shots = S.LINES.tr.map((_, i) => ({ from: i, to: i + 1, start: i + 0.1, samples: Float32Array.from({ length: SR / 2 }, (_, j) => 0.3 * Math.sin(j / 30)) }));
  const [L, R] = mix({ shots, seconds: shots.length, cues: S.CUES, sound: S.sound });
  assert.strictEqual(L.length, shots.length * SR);
  for (const c of [L, R]) assert.ok(c.every((v) => Number.isFinite(v) && Math.abs(v) <= 0.98));
});
