const test = require('node:test');
const assert = require('node:assert');
const { renderFrame, SHOTS } = require('../remotion/pixel/brokenArm');
const { cells } = require('../remotion/pixel/font');

test('pixel: every shot draws a full, repeatable frame', () => {
  for (const [name, start] of SHOTS) {
    const a = renderFrame(start + 12), b = renderFrame(start + 12);
    assert.strictEqual(a.d.length, 180 * 320);
    assert.ok(a.d.every((c) => c >= 0 && c <= 0xffffff), `${name}: empty or invalid pixel`);
    assert.deepStrictEqual(a.d, b.d, `${name}: not deterministic`);
  }
});


test('pixel: font covers the Turkish capitals', () => {
  for (const ch of 'ABCÇDEFGĞHIİJKLMNOÖPRSŞTUÜVYZ0123456789!?') assert.ok(cells(ch).length > 4, ch);
});
