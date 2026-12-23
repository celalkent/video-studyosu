// 5x7 pixel font with Turkish capitals, headlines and arrow labels.
const { put, rect, line, clamp, W } = require('./raster');

const G = {
  A: '01110 10001 10001 11111 10001 10001 10001', B: '11110 10001 10001 11110 10001 10001 11110', C: '01111 10000 10000 10000 10000 10000 01111',
  D: '11110 10001 10001 10001 10001 10001 11110', E: '11111 10000 10000 11110 10000 10000 11111', F: '11111 10000 10000 11110 10000 10000 10000',
  G: '01111 10000 10000 10011 10001 10001 01111', H: '10001 10001 10001 11111 10001 10001 10001', I: '01110 00100 00100 00100 00100 00100 01110',
  J: '00111 00010 00010 00010 00010 10010 01100', K: '10001 10010 10100 11000 10100 10010 10001', L: '10000 10000 10000 10000 10000 10000 11111',
  M: '10001 11011 10101 10101 10001 10001 10001', N: '10001 11001 11001 10101 10011 10011 10001', O: '01110 10001 10001 10001 10001 10001 01110',
  P: '11110 10001 10001 11110 10000 10000 10000', Q: '01110 10001 10001 10001 10101 10010 01101', R: '11110 10001 10001 11110 10100 10010 10001',
  S: '01111 10000 10000 01110 00001 00001 11110', T: '11111 00100 00100 00100 00100 00100 00100', U: '10001 10001 10001 10001 10001 10001 01110',
  V: '10001 10001 10001 10001 10001 01010 00100', W: '10001 10001 10001 10101 10101 11011 10001', X: '10001 10001 01010 00100 01010 10001 10001',
  Y: '10001 10001 01010 00100 00100 00100 00100', Z: '11111 00001 00010 00100 01000 10000 11111',
  0: '01110 10001 10011 10101 11001 10001 01110', 1: '00100 01100 00100 00100 00100 00100 01110', 2: '01110 10001 00001 00110 01000 10000 11111',
  3: '11110 00001 00001 01110 00001 00001 11110', 4: '10010 10010 10010 11111 00010 00010 00010', 5: '11111 10000 11110 00001 00001 10001 01110',
  6: '01110 10000 10000 11110 10001 10001 01110', 7: '11111 00001 00010 00100 00100 00100 00100', 8: '01110 10001 10001 01110 10001 10001 01110',
  9: '01110 10001 10001 01111 00001 00001 01110', '!': '00100 00100 00100 00100 00100 00000 00100', '?': '01110 10001 00001 00110 00100 00000 00100',
  '.': '00000 00000 00000 00000 00000 00000 00100', '-': '00000 00000 00000 01110 00000 00000 00000', "'": '00100 00100 00000 00000 00000 00000 00000',
  '%': '11001 11010 00010 00100 01000 01011 10011', '>': '10000 11000 11100 11110 11100 11000 10000', '<': '00001 00011 00111 01111 00111 00011 00001',
};
// Turkish letters: base glyph + extra pixels above (rows -3..-2) or below (rows 7..8)
const EXTRA = { 'İ': ['I', [[2, -2]]], 'Ö': ['O', [[1, -2], [3, -2]]], 'Ü': ['U', [[1, -2], [3, -2]]], 'Ğ': ['G', [[1, -3], [2, -2], [3, -3]]], 'Ç': ['C', [[2, 7], [3, 8], [2, 8]]], 'Ş': ['S', [[2, 7], [3, 8], [2, 8]]] };
const cells = (ch) => {
  const [base, extra] = EXTRA[ch] || [ch, []];
  if (!G[base]) return [];
  const out = extra.slice();
  G[base].split(' ').forEach((row, y) => [...row].forEach((v, x) => v === '1' && out.push([x, y])));
  return out;
};
const textWidth = (s, k = 1) => s.length * 6 * k - k;

// Outlined text; `chars` limits how many letters are visible (typewriter)
const text = (b, s, x, y, color, k = 1, chars = 1e9, outline = 0x05060a) => {
  const shown = [...s].slice(0, chars);
  for (const pass of [0, 1]) shown.forEach((ch, i) => cells(ch).forEach(([cx, cy]) => {
    const px = Math.round(x) + (i * 6 + cx) * k, py = Math.round(y) + cy * k;
    if (pass) rect(b, px, py, k, k, color); else rect(b, px - k, py - k, 3 * k, 3 * k, outline);
  }));
};

const COLORS = { white: 0xffffff, yellow: 0xffd94a, blue: 0x8fd8f7, green: 0x7ef08a };
// Headline at the top; pops in by one size step. "\n" splits lines.
const headline = (b, s, age, color = 'white', y = 30) => {
  if (age < 0) return;
  const lines = s.split('\n'), up = age < 2 ? 5 : age < 4 ? -2 : 0;
  lines.forEach((l, i) => text(b, l, (W - textWidth(l, 2)) / 2, y + i * 23 + up, COLORS[color] || color, 2));
};
// Arrow label: marker at (ax, ay), pointer line, white line and light-blue line
const label = (b, l1, l2, ax, ay, tx, ty, age) => {
  if (age < 0) return;
  const x = clamp(tx, 4, W - 4 - Math.max(textWidth(l1), textWidth(l2 || ''))), below = ty > ay;
  const lx = clamp(ax, x + 3, x + Math.max(8, textWidth(l1) - 3)), ly = below ? ty - 5 : ty + (l2 ? 22 : 10), t = clamp(age / 5);
  const ex = ax + (lx - ax) * t, ey = ay + (ly - ay) * t;
  line(b, ax, ay, ex, ey, 0x05060a, 1);
  line(b, ax, ay, ex, ey, 0xffffff);
  rect(b, ax - 2, ay - 2, 5, 5, 0x05060a); rect(b, ax - 1, ay - 1, 3, 3, 0xffffff); put(b, ax, ay, 0x05060a);
  if (age > 4) text(b, l1, x, ty, COLORS.white, 1, (age - 4) * 2);
  if (l2 && age > 7) text(b, l2, x, ty + 12, COLORS.blue, 1, (age - 7) * 2);
};

module.exports = { text, textWidth, headline, label, cells, COLORS };
