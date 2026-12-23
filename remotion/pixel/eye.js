// Eye sets of the anatomy world: close-up, cut-away with light rays, the retina under a microscope, the way to the brain.
const K = require('./flesh');
const B = require('./brain');
const { W, H, put, clamp, lerp, ramp, ease, easeOut, mix, hash, noise, voronoi, dither, disc, line, INK, TAU, closed, flesh, tube, vein, dense, glow, tone, along } = K;

const SKIN = [0x7a3e30, 0xa85e46, 0xd08a68, 0xefb08a, 0xffcfaa, 0xffe8d0], WHITE = [0x8a6a7c, 0xb8a0ac, 0xdcd0d4, 0xf4eeea, 0xffffff];
const IRIS = { kahve: [0x2a120a, 0x5a2c12, 0x8e4e1e, 0xc07c30, 0xe8b056], mavi: [0x0c2248, 0x1e4a86, 0x3a7cc0, 0x74b4e8, 0xc4e8ff], yesil: [0x10301e, 0x28603a, 0x4a9450, 0x8cc46a, 0xd8eea0] };

// --- close-up ---------------------------------------------------------------------------------------------
const CX = 90, CY = 172, HW = 80;
const closeUp = (b, f, n, p) => {
  const t = f / n, bl = (s) => { const q = (f - s) / 9; return q > 0 && q < 1 ? Math.sin(q * Math.PI) : 0; }, squint = p.isik === 'parlak' ? 0.22 * ramp(t, 0.2, 0.35) : 0, open = clamp(1 - Math.max(bl(n * 0.55), p.isik === 'parlak' ? bl(n * 0.16) : 0) * 1.05 - squint, 0, 1);
  const up = (x) => { const e = clamp(Math.abs((x - CX) / HW)); return CY + 5 + (x - CX) * 0.05 - (43 * open + 0) * (1 - e ** 2.3) + (1 - open) * 15 * (1 - e ** 2); }, lo = (x) => { const e = clamp(Math.abs((x - CX - 4) / HW)); return CY + 5 + (x - CX) * 0.05 + 23 * (1 - e ** 2.1) ** 0.95 - (1 - open) * 6 * (1 - e ** 2); };
  const dark = p.isik === 'karanlik' ? ease(ramp(t, 0.12, 0.3)) : 0, lit = p.isik === 'parlak' ? ease(ramp(t, 0.16, 0.24)) : 0, k = ease(ramp(t, 0.24, 0.62)), PR = p.isik === 'parlak' ? lerp(15, 6.5, k) : p.isik === 'karanlik' ? lerp(11, 22, k) : 12 + 0.8 * Math.sin(f * 0.09);
  const g = f >> 4, gx = (hash(g, 3, 5) - 0.5) * 5, ix = CX - 1 + lerp((hash(g - 1, 3, 5) - 0.5) * 5, gx, clamp((f % 16) / 2)), iy = CY - 3, R = 32, pal = IRIS[p.renk], red = p.durum === 'kizarik' ? 1 : 0, milk = p.durum === 'katarakt' ? 1 : 0;
  K.each(b, (x, y) => {
    const u = up(x), l = lo(x), inside = Math.abs(x - CX) < HW && y > u && y < l;
    if (!inside) {
      const n1 = noise(x / 3, y / 3, 3) * 0.6 + noise(x / 11, y / 11, 4) * 0.4, side = Math.abs(x - CX) < HW + 12, du = u - y, dl = y - l; let v = 0.6 + (n1 - 0.5) * 0.16 - Math.hypot((x - 70) / 210, (y - 150) / 330) * 0.5;
      if (side && y < u) { const crease = 13 + 7 * open - Math.abs(x - CX) * 0.05; if (du < crease) v += 0.2 * Math.sin((du / crease) * Math.PI) - (du < 2 ? 0.2 : 0); else if (du < crease + 2.4) v = 0.12; else v -= 0.2 * Math.max(0, 1 - (du - crease - 2) / 12); v += 0.1 * Math.max(0, 1 - Math.abs(y - 108) / 14); }
      if (side && y >= l) { if (dl < 3.4) v += 0.24; else if (dl < 5) v -= 0.12; v -= 0.16 * Math.max(0, 1 - Math.abs(dl - 22) / 4); v += 0.09 * Math.max(0, 1 - Math.abs(dl - 13) / 8); }
      if (x > 158) v -= (x - 158) * 0.014; const c = tone(SKIN, v, x, y); return red && side && Math.min(Math.abs(du), Math.abs(dl)) < 7 ? mix(c, 0xe0504a, 0.35) : c;
    }
    const d = Math.hypot(x - ix, y - iy), a = Math.atan2(y - iy, x - ix), shade = clamp((y - u) / 9);
    if (((x - (CX + HW - 2)) / 13) ** 2 + ((y - CY - 9) / 11) ** 2 < 1) return tone([0xa84a4c, 0xd87a76, 0xf4a8a0, 0xffd4cc], 0.75 - (y - u) / 40 + (hash(x, y) - 0.5) * 0.1, x, y); // caruncle
    if (d < R) {
      if (d < PR) return d > PR - 1.2 ? 0x140a10 : milk ? tone([0x6a7a86, 0x9aacb8, 0xc8d6dc, 0xeaf2f4], 0.5 + 0.5 * noise(x / 5, y / 5, 7) - (d / PR) * 0.25, x, y) : 0x07050a;
      const q = (d - PR) / (R - PR), fib = noise(a * 15 + 60, d / 9, 8) * 0.6 + noise(a * 34 + 90, d / 5, 9) * 0.4, ring = Math.abs(q - 0.3 - 0.07 * noise(a * 9 + 40, 1, 5)) < 0.05 ? 0.2 : 0; let v = 0.3 + fib * 0.62 + ring - (q > 0.84 ? (q - 0.84) * 4 : 0) - (1 - shade) * 0.5 + 0.16 * Math.sin(a - 0.4) * q;
      if (q < 0.32) return tone([mix(pal[0], 0x3a1a08, 0.5), mix(pal[2], 0xb06a20, 0.55), mix(pal[3], 0xe0a040, 0.6)], v + 0.1, x, y); return tone(pal, v, x, y);
    }
    if (d < R + 1.5) return mix(pal[0], INK, 0.4);
    const e = Math.abs(x - CX) / HW; let v = 0.98 - (1 - shade) * 0.62 - e ** 3 * 0.4 - Math.max(0, (y - CY - 12) / 60) - (d < R + 5 ? 0.12 : 0); const c = tone(WHITE, v, x, y); return red && noise(x / 8, y / 8, 9) > 0.3 ? mix(c, 0xf08a80, 0.34) : c;
  });
  const inEye = (x, y) => Math.abs(x - CX) < HW && y > up(x) + 1 && y < lo(x) - 1 && Math.hypot(x - ix, y - iy) > R + 2;
  // Fine vessels creep in from both corners
  for (let i = 0; i < (red ? 26 : 7); i++) { const s = i % 2 ? 1 : -1; let x = CX + s * (HW - 6 - hash(i, 1, 6) * 16), y = CY + 4 + (hash(i, 2, 6) - 0.5) * 34, a = s > 0 ? Math.PI : 0; for (let j = 0; j < (red ? 42 : 20); j++) { a += (hash(i, j, 7) - 0.5) * 0.7 - (y - CY) * 0.002 * s; x += Math.cos(a); y += Math.sin(a) * 0.7; if (inEye(x, y)) put(b, x, y, red ? (i % 3 ? 0xd8383c : 0xb01a28) : 0xe49a98); } }
  // Reflections: window, soft lower light
  if (open > 0.5) { const hx = ix - 12, hy = iy - 14; for (let j = 0; j < 11; j++) for (let i = 0; i < 9; i++) if (i !== 4 && j !== 5 && hy + j > up(hx + i) + 1) put(b, hx + i + (j >> 2), hy + j, 0xffffff); for (let i = 0; i < 9; i++) { put(b, ix + 9 + i * 0.6, iy + 17 - i, mix(pal[4], 0xffffff, 0.4)); } }
  for (let x = 14; x < 168; x++) { const y = up(x); for (let j = -1; j < 2; j++) put(b, x, y + j, 0x2a1418); if (open > 0.3) { put(b, x, lo(x), 0xc47a6c); if (x % 5 < 2 && inEye(x, lo(x) - 3)) put(b, x, lo(x) - 1, 0xffffff); } }
  // Lashes and brow
  const hair = (x, y, dx, dy, bend, w) => { for (let i = 0; i <= 14; i++) { const q = i / 14, X = x + dx * q + bend * q * q, Y = y + dy * q; put(b, X, Y, 0x1a0e14); if (q < 0.55 * w) put(b, X + 1, Y, 0x2a1418); } };
  for (let i = 0; i < 46; i++) { const x = 15 + i * 3.2 + (hash(i, 1, 8) - 0.5) * 3, e = (x - CX) / HW, clump = ((i % 3) - 1) * -2.2, len = (10 + 9 * hash(i, 2, 8)) * (1 - 0.5 * Math.max(0, e)) * (e < -0.2 ? 1.15 : 1), dn = open < 0.4; hair(x, up(x), e * 7 + clump, dn ? len * 0.7 : -len, e * 12, i % 3 === 1 ? 1.5 : 0.7); } for (let i = 0; i < 24; i++) { const x = 26 + i * 5.2 + hash(i, 3, 8) * 2, e = (x - CX) / HW; hair(x, lo(x) + 1, e * 4, 6 + 3 * hash(i, 4, 8), e * 3, 0.4); }
  for (let i = 0; i < 230; i++) { const q = hash(i, 1, 9), x = lerp(8, 166, q), mid = 97 - 15 * Math.sin(q * 2.5 + 0.25) + q * 9, th = 8.5 * Math.min(1, q * 5) * (0.55 + 0.45 * q), y = mid + (hash(i, 2, 9) - 0.5) * 2 * th, L = 9 + 5 * hash(i, 3, 9); for (let j = 0; j < L; j++) put(b, x - j * 0.95, y - Math.sin((j / L) * 1.6) * 4 + (y > mid ? -j * 0.25 : j * 0.12), hash(i, 5) > 0.3 ? 0x2e1a18 : 0x5a3a2e); }
  if (dark) K.each(b, (x, y) => { const c = b.d[y * W + x], m = mix(c, 0x060a24, 0.6 * dark); return Math.hypot(x - ix, y - iy) < R ? mix(c, m, 0.65) : m; });
  if (lit) { K.each(b, (x, y) => { const e = 1 - Math.hypot(x - 10, y - 60) / 250; return dither(x, y, e * 0.9 * lit) ? mix(b.d[y * W + x], 0xfff6c8, 0.45) : -1; }); const a = f - n * 0.17; if (a >= 0 && a < 5) K.tint(b, 0xffffff, 0.75 - a * 0.15); }
  return { bebek: [ix + 2, iy + 3], iris: [ix + 22, iy + 7], ak: [30, CY + 6], kapak: [CX - 22, up(CX - 22) - 9], kirpik: [40, up(40) - 9], damar: [142, CY + 10] };
};

// --- cut-away with light rays --------------------------------------------------------------------------------
// A little tree with a red bird: top and bottom are easy to tell apart when the picture turns over
const thing = (b, x, y, k, flip, blur = 0) => { const s = flip ? -1 : 1, q = (dx, dy, r, c) => { const X = x + dx * k, Y = y + s * dy * k; if (blur > 0.15) { for (let i = 0; i < 26 * k; i++) { const a = hash(i, Math.round(dy + 40), 3) * TAU, d = Math.sqrt(hash(i, Math.round(dx + 40), 4)) * (r * k + blur * 7); put(b, X + Math.cos(a) * d, Y + Math.sin(a) * d, c); } } else disc(b, X, Y, Math.max(0.7, r * k), c); }; if (blur <= 0.15) { for (const o of [[0, -14, 10], [-7, -6, 8], [7, -6, 8]]) q(...o.slice(0, 2), o[2] + 1.3 / k, INK); line(b, x, y, x, y + s * 19 * k, INK, Math.max(1, Math.round(3 * k))); } if (blur <= 0.15) line(b, x, y, x, y + s * 18 * k, 0x8a5230, Math.round(2 * k)); else for (let i = 0; i < 6; i++) q(0, i * 3, 2, 0x8a5230); q(-7, -6, 8, 0x3a8a3e); q(7, -6, 8, 0x2c7034); q(0, -14, 10, 0x5cb850); q(-3, -18, 4, 0x9ae070); q(5, -11, 2.4, 0xff4a3a); };
const EY = 168;
const cut = (b, f, n, p) => {
  const t = f / n, myo = p.durum === 'miyop' || p.durum === 'gozluk', hyp = p.durum === 'hipermetrop', ex = myo ? 60 : hyp ? 45 : 52, ey = 52, X0 = 104 - (52 - ex), cx = X0, back = cx + ex - 5; night(b, f);
  const lensX = 70 + (hyp ? 1 : 0), front = 47;
  // Muscles, fat and the nerve behind the globe
  tube(b, [[cx + ex - 6, EY + 14, 9], [cx + ex + 14, EY + 24, 8], [186, EY + 40, 8]], [0x9a6a2a, 0xd0a048, 0xf4d078, 0xfff0b8], { tex: (q, u, w) => (Math.abs(w) < 0.12 || Math.abs(Math.abs(w) - 0.42) < 0.07 ? mix(q, 0xb07a2c, 0.6) : q) }); for (const s of [-1, 1]) tube(b, [[cx - 14, EY + s * 52, 4], [cx + 26, EY + s * 57, 7], [186, EY + s * 58, 8]], [0x5a1220, 0x9a2a34, 0xcc504c, 0xf08a74], { tex: (q, u, w) => (Math.abs((w * 6) % 1) < 0.25 ? mix(q, 0x5a1220, 0.35) : q) });
  // Wall in three coats, clear jelly inside
  const G = (x, y) => Math.hypot((x - cx) / ex, (y - EY) / ey) * Math.min(ex, ey); const Rm = Math.min(ex, ey);
  K.each(b, (x, y) => { const d = Rm - G(x, y); if (d < -1.4 || x < 62) return -1; if (d < 0) return INK; if (d < 4.4) return tone([0xa8a0b0, 0xd8d0d8, 0xf6f0ee, 0xffffff], 0.85 - (y - EY + 50) / 170, x, y); if (d < 7) return (x + y) % 5 < 1 ? 0xe03a40 : 0x7a1420; if (d < 10.5) return x < 78 ? 0x5a2a20 : d < 8 ? 0xc46a28 : (x * 3 + y * 5) % 7 < 2 ? 0xffdc8a : 0xf4a848; const v = 0.5 + 0.35 * noise(x / 16 + f * 0.006, y / 16, 3) - (y - EY) / 190; return tone([0x2a4a78, 0x3a6498, 0x5486ba, 0x7cb0dc], v, x, y); });
  // Retinal vessels hug the back wall
  for (const s of [-1, 1]) vein(b, [0, 0.35, 0.7, 1.05, 1.4].map((a) => { const g = 0.27 + (s > 0 ? a * 0.8 : -a * 1.15); return [cx + Math.cos(g) * (ex - 9), EY + Math.sin(g) * (ey - 9), 1]; }), 0xe8483c, 0x8a1a1c);
  // Front chamber: cornea, iris wedges, lens on its threads
  const corn = (y) => 68 - Math.sqrt(Math.max(0, 1 - ((y - EY) / 32) ** 2)) * (68 - front); for (let y = EY - 34; y <= EY + 34; y++) { const x0 = Math.round(corn(y)); for (let x = x0; x < 72; x++) { const q = x - x0; if (Math.abs(y - EY) > 31 && x < 62) continue; put(b, x, y, q < 1 ? 0xffffff : q < 3 ? (dither(x, y, 0.5) ? 0xe4f6ff : 0xb4daf0) : q < 4 ? 0x6aa0c4 : tone([0x3a6e9e, 0x5a96c4, 0x86c0e4], 0.7 - (y - EY) / 90, x, y)); } put(b, x0 - 1, y, INK); }
  const pr = 10 + 1.2 * Math.sin(f * 0.07); for (const s of [-1, 1]) { K.shape(b, [[61, EY + s * 33], [68, EY + s * 34], [67, EY + s * (pr + 2)], [63, EY + s * pr], [60, EY + s * (pr + 5)]], [0x9adcf8, 0x3a86c8, 0x1c4a80]); const bod = [[66, EY + s * 24], [76, EY + s * 24], [82, EY + s * 40], [72, EY + s * 42], [64, EY + s * 36]]; flesh(b, closed(bod), [0x4a1a1c, 0x8a3434, 0xc4605a, 0xf09a88], { puff: 5 }); for (let i = 0; i < 5; i++) line(b, 71 + i * 1.6, EY + s * 26, lensX - 2 + i * 1.2, EY + s * 18, 0xe8dcd0); }
  flesh(b, closed(Array.from({ length: 14 }, (_, i) => { const a = (i / 14) * TAU; return [lensX + Math.cos(a) * 7.5, EY + Math.sin(a) * 19]; })), [0x5a9ac4, 0x8cc8e8, 0xbce6f8, 0xe8faff, 0xffffff], { puff: 8, tex: (q, x, y, d) => (Math.abs(d - 4) < 0.6 ? mix(q, 0x6aaed0, 0.4) : q) });
  // Light: two bundles leave the top and the foot of the tree and cross inside the eye
  const OB = [18, EY], focus = p.durum === 'miyop' ? back - 24 : hyp ? back + 17 : back - 1, grow = easeOut(ramp(t, 0.06, 0.5)), glass = p.durum === 'gozluk'; thing(b, OB[0], EY + 1, 1.15, false);
  if (glass) { for (let j = -31; j <= 31; j++) { const h = 1.6 + 4.2 * (j / 31) ** 2; for (let i = -7; i <= 7; i++) if (Math.abs(i) <= h + 1) put(b, 37 + i, EY + j, Math.abs(i) > h || Math.abs(j) > 30 ? INK : i < -h + 1.6 ? 0xffffff : dither(i + 40, j + 40, 0.5) ? 0x9ae4ff : 0x5ab8ec); } for (const s of [-1, 1]) K.rect(b, 30, EY + s * 32 - 1, 15, 3, 0xe04a3a); }
  const img = clamp(ramp(t, 0.48, 0.62)); const rays = [[EY - 20, 1, 0xffd84a], [EY + 20, -1, 0x6af0ff]]; // tree top lands low, foot lands high
  for (const [y0, s, col] of rays) for (const w of [-1, 0, 1]) { const ty = EY + s * 13, l1 = [lensX, EY - s * 3 + w * 8], gl = glass ? [[37, lerp(y0, l1[1], 0.45) + w * 2]] : [], c0 = [50, lerp(y0, l1[1], 0.62) + w * 3], F = [focus, EY + ((focus - lensX) / (back - lensX)) * s * 13], end = [back, F[0] < back ? F[1] + ((F[1] - l1[1]) / (F[0] - lensX)) * (back - F[0]) : lerp(l1[1], F[1], (back - lensX) / (F[0] - lensX))], path = [[OB[0] + 9, y0], ...gl, c0, l1, end]; const N = 150; for (let i = 0; i < N * grow; i++) { const q = along(path, i / N), on = (i - Math.floor(f * 1.6)) % 12; put(b, ...q.map(Math.round), on > -4 && on < 1 ? 0xffffff : col); if (w === 0) put(b, Math.round(q[0]), Math.round(q[1]) + 1, mix(col, 0x3a6498, 0.45)); } }
  const blur = p.durum === 'miyop' || hyp ? 1 : 0; if (img > 0) { thing(b, back - 5, EY, 0.62, true, blur); if (!blur) glow(b, back - 5, EY, 20, 0xfff0a0, 0.35 * img * (0.7 + 0.3 * Math.sin(f * 0.2))); }
  if (blur && img > 0) { const F = [Math.min(focus, 172), EY]; for (let i = -20; i < 21; i++) if ((i + 40) % 6 < 3) put(b, F[0], F[1] + i, 0xff5a4a); }
  return { kornea: [50, EY - 14], iris: [64, EY - 22], mercek: [lensX, EY + 12], camsi: [cx + 6, EY + 26], retina: [back + 1, EY - 22], sinir: [cx + ex + 12, EY + 24], goruntu: [back - 6, EY + 2], cisim: [18, EY - 14], gozluk: [37, EY - 24], odak: [Math.min(focus, 170), EY] };
};
const night = B.night;

// --- retina under the microscope ---------------------------------------------------------------------------------
const CONES = [[0xff5a4a, 0xa82028, 0xffb8a8], [0x4ad07a, 0x1c7a44, 0xb8ffd0], [0x5a90ff, 0x2444a8, 0xc0d8ff]];
const retina = (b, f, n, p) => {
  const day = p.isik === 'gunduz', t = f / n;
  K.each(b, (x, y) => { const v = noise(x / 13, y / 13, 3); if (y > 268) { const c = voronoi(x / 9, y / 9, 5); return c.wall < 0.14 ? 0x3a0a14 : y < 272 ? 0x5a1a1c : tone([0x6a1420, 0x9a2430, 0xc84440], 0.6 - c.oy, x, y); } if (y > 247) { const u = x % 18, w = y - 247; return w < 1 || u < 1 ? 0x140a0c : Math.hypot(u - 9, w - 13) < 4 ? 0x9a6a4a : hash(x, y, 3) > 0.45 - w * 0.012 ? 0x2a1614 : 0x5a3424; } return tone(day ? [0x241c3e, 0x342a54, 0x483a6c] : [0x0c1028, 0x141a3a, 0x1e264e], v + 0.1 - (y - 80) / 700, x, y); });
  // Rods and cones: one column every 12 px, every third is a cone
  const phot = (i) => ({ x: 6 + i * 12, cone: i % 3 === 1, c: CONES[((i / 3) | 0) % 3] }), hitT = (i) => (i * 7) % 15; const fire = (i, d) => { const c = phot(i), ok = day ? c.cone : !c.cone; if (!ok) return 0; const v = f * 0.032 + hash(i, 1, 3) - d; return Math.max(0, 1 - (((v % 1) + 1) % 1) * 4.5); };
  // Wiring above: bipolar cells, ganglion cells, fibres running to the nerve
  for (const [y, c] of [[92, 0xc8a04a], [96, 0xe8c468], [100, 0xc8a04a]]) for (let x = 0; x < W; x++) { const yy = Math.round(y + 1.6 * Math.sin(x * 0.06 + y)), q = Math.max(0, 1 - ((((f * 2.6 - x + y * 9) % 90) + 90) % 90) / 14); put(b, x, yy, mix(c, 0xffffff, q)); put(b, x, yy + 1, 0x6a4a1c); if (q > 0.7) put(b, x, yy - 1, 0xfff6c0); }
  for (let i = 0; i < 5; i++) { const x = 18 + i * 36, v = Math.max(...[0, 1, 2].map((k) => fire(i * 3 + k, 0.55))); for (const s of [-1, 0, 1]) tube(b, [[x, 122, 1.8], [x + s * 9, 136, 1.3], [x + s * 13, 146, 1]], B.NERVE, { grow: 1 }); tube(b, [[x, 116, 1.8], [x + 5, 105, 1.5], [x + 14, 99, 1.3]], B.NERVE, { grow: 1 }); if (v) glow(b, x, 120, 14, 0xfff0a0, v * 0.8); disc(b, x, 120, 8.4, INK); disc(b, x, 120, 7.2, mix(0x7a70dc, 0xfff6c0, v * 0.7)); disc(b, x - 2, 118, 3.4, 0xb8b0ff); disc(b, x + 1, 121, 2.4, 0x3a2a7a); }
  for (let i = 0; i < 15; i++) { const { x, cone, c } = phot(i), gx = 18 + Math.floor(i / 3) * 36, bx = lerp(x, gx, 0.35), v = fire(i, 0.3), C1 = cone ? c : [0xb4b8dc, 0x5a5e8c, 0xf0f2ff];
    tube(b, [[lerp(bx, gx, 0.6), 145, 1], [bx, 156, 1.1], [bx, 170, 1.1], [x, 180, 1.1]], [0x7a4a1c, 0xe09a48, 0xffd48a], { grow: 0.8 }); disc(b, bx, 160, 4.4, INK); disc(b, bx, 160, 3.4, mix(0xe08a4a, 0xffffff, v * 0.8)); put(b, bx - 1, 159, 0xffd8a0);
    // Cell: foot, nucleus, inner part, stacked discs that catch the light
    const w = fire(i, 0), h = cone ? 34 : 40; tube(b, [[x, 181, 2.4], [x, 184, 1.2], [x, 189, 1.2]], [C1[1], C1[0]], { grow: 0.9 }); disc(b, x, 193, 5, INK); disc(b, x, 193, 4, C1[0]); disc(b, x, 194, 2, C1[1]); put(b, x - 2, 191, C1[2]);
    const wd = (q) => (cone ? lerp(4.4, 1.2, clamp((q - 0.28) / 0.72)) : q < 0.3 ? 3 : 3.4); for (let j = 0; j <= h; j++) { const q = j / h, r = wd(q), y = 200 + j; for (let k = -Math.ceil(r) - 1; k <= r + 1; k++) { const e = Math.abs(k); if (e > r + 0.9) continue; const col = e > r ? INK : q > 0.3 ? (j % 3 === 0 ? C1[1] : k < -r * 0.25 ? C1[2] : C1[0]) : q > 0.25 ? INK : k < 0 ? C1[2] : C1[0]; put(b, x + k, y, col === INK ? col : w > 0 && q > 0.3 ? mix(col, 0xffffff, w * 0.75) : (day ? !cone : cone) ? mix(col, 0x1a1a34, 0.5) : col); } } if (w > 0) glow(b, x, 226, 12, cone ? C1[0] : 0xc8d8ff, w * 0.7);
  }
  // Light rain: wavy photons fall through all layers down to the discs
  for (let i = 0; i < (day ? 15 : 4); i++) { const c = day ? [0xffe05a, 0xfff6b0] : [0x8ab0ff, 0xd8e6ff], x0 = 6 + ((i * 5) % 15) * 12 + (day ? 0 : 6), y0 = ((f * 4.4 + hash(i, 2, 5) * 300) % 300) - 60; for (let j = 0; j < 20; j++) { const y = y0 - j; if (y < 76 || y > 214) continue; put(b, x0 + Math.sin(y * 0.55) * 2.2, y, j < 5 ? c[1] : c[0]); put(b, x0 + Math.sin(y * 0.55) * 2.2 + 1, y, c[0]); } }
  return { koni: [phot(7).x, 222], cubuk: [phot(8).x, 226], sinir: [90, 96], ara_hucre: [lerp(phot(7).x, 90, 0.35), 160], gangliyon: [90, 120], pigment: [120, 256], isik: [66, 110] };
};

// --- from the eye to the back of the brain ------------------------------------------------------------------------
const HEAD = [[96, 66], [66, 70], [44, 86], [33, 108], [31, 128], [27, 141], [29, 150], [22, 164], [13, 180], [16, 187], [25, 189], [24, 197], [20, 203], [25, 209], [22, 216], [27, 223], [28, 236], [38, 246], [60, 247], [78, 246], [84, 262], [82, 290], [76, 330], [168, 330], [158, 290], [154, 258], [160, 232], [170, 204], [176, 168], [174, 128], [160, 96], [132, 72]];
const pathway = (b, f, n, p) => {
  night(b, f); const t = f / n, cyc = p.adim === 'tumu' ? clamp((t - 0.04) / 0.8) : p.adim === 'goz' ? 0.18 * ramp(t, 0, 0.5) : p.adim === 'yol' ? 0.15 + 0.6 * t : 0.82 + 0.18 * ramp(t, 0, 0.3), see = ramp(cyc, 0.8, 0.95);
  flesh(b, closed(HEAD, 5), [0x141c40, 0x1c2850, 0x283a68, 0x3a5488, 0x5478ac], { puff: 26, ink: 0x8ac4f0, tex: (q, x, y, d) => (d < 2 ? 0x5a90c4 : q) });
  B.outside(b, f, { part: see > 0 ? 'arka' : 'yok', fade: see, act: see * (0.6 + 0.4 * Math.sin(f * 0.3)), k: 0.78, dx: 16, dy: -26 });
  // Eye, optic nerve, relay, radiation
  const PATH = [[46, 158, 2.4], [62, 163, 2.4], [82, 160, 2.4], [98, 146, 2.2], [118, 138, 2], [138, 132, 2], [152, 128, 2]]; tube(b, PATH, [0x9a6a1c, 0xe0a83a, 0xffd870, 0xfff4c0]); disc(b, 98, 146, 5.6, INK); disc(b, 98, 146, 4.4, 0xffa050); put(b, 97, 144, 0xffffff);
  disc(b, 38, 156, 10.4, INK); disc(b, 38, 156, 9.2, 0xf4eeea); disc(b, 40, 159, 6, 0xdcd0d4); disc(b, 36, 155, 5, 0xf8f4f0); disc(b, 30.5, 156, 3.6, 0x3a7cc0); disc(b, 29, 156, 1.8, 0x07050a); put(b, 28, 154, 0xffffff);
  // Incoming light, then the signal
  thing(b, 11, 131, 0.62, false); const li = p.adim === 'goz' || p.adim === 'tumu' ? ramp(t, 0.01, 0.12) : 1; for (let i = 0; i < 22 * li; i++) if ((i + f) % 5 < 3) put(b, lerp(14, 29, i / 22), lerp(134, 155, i / 22), 0xffe05a);
  for (let k = 0; k < 3; k++) { const q = clamp((cyc - 0.15 - k * 0.05) / 0.65); if (q > 0 && q < 1) { const [x, y] = along(PATH, q); glow(b, x, y, 10 - k * 2, 0x9af4ff, 0.9); disc(b, x, y, 2.4 - k * 0.5, 0xffffff); } }
  if (see > 0) { glow(b, 154, 128, 24, 0xffa0f0, see * 0.6); const pop = easeOut(see), X = 128, Y = 88; if (pop > 0.1) { disc(b, 146, 112, 2.4 * pop, 0xffffff); disc(b, 142, 105, 3.4 * pop, 0xffffff); disc(b, X, Y, 19 * pop, INK); disc(b, X, Y, 17.6 * pop, 0xffffff); if (pop > 0.75) thing(b, X, Y + 2, 0.68, false); } }
  return { goz: [36, 152], sinir: [66, 163], ara_durak: [98, 146], gorme_merkezi: [156, 130], goruntu: [128, 90] };
};

const SCENES = {
  goz_dis: { sn: 2.4, d: 'GÖZ çok yakından: iris telleri, göz bebeği, kirpikler; göz kırpar. isik: normal | parlak (ışık çarpar, bebek küçülür) | karanlik (bebek büyür); renk: kahve | mavi | yesil; durum: saglam | kizarik (damarlar belirgin) | katarakt (bebek buğulu).', p: { isik: ['normal', 'parlak', 'karanlik'], renk: ['kahve', 'mavi', 'yesil'], durum: ['saglam', 'kizarik', 'katarakt'] }, hedef: ['bebek', 'iris', 'ak', 'kapak', 'kirpik', 'damar'], cue: (n, p) => (p.isik === 'parlak' ? [[0.16 * n, 'vurus'], [0.3 * n, 'bip']] : p.isik === 'karanlik' ? [[0.1 * n, 'derin'], [0.4 * n, 'yukselen']] : [[0, 'gecis'], [0.55 * n, 'tik']]), draw: closeUp },
  goz_kesit: { sn: 3, d: 'GÖZÜN KESİTİ: ağaçtan gelen ışık kornea ve mercekte kırılır, retinaya TERS görüntü düşer. durum: net | miyop (göz uzun, odak retinanın önünde, görüntü bulanık) | hipermetrop (göz kısa, odak arkada) | gozluk (miyop göz kalın kenarlı camla düzelir). odak yalnız miyop ve hipermetropta, gozluk yalnız gozluk durumunda hedef olur.', p: { durum: ['net', 'miyop', 'hipermetrop', 'gozluk'] }, hedef: ['kornea', 'iris', 'mercek', 'camsi', 'retina', 'sinir', 'goruntu', 'cisim', 'gozluk', 'odak'], cue: (n, p) => [[0.04 * n, 'yukselen'], [0.5 * n, p.durum === 'miyop' || p.durum === 'hipermetrop' ? 'uyari' : 'parilti']], draw: cut },
  goz_retina: { sn: 3, d: 'RETİNA mikroskopta: ışık katmanlardan geçip en alttaki çubuk ve konilere ulaşır, sinyal yukarı çıkıp sinir liflerine geçer. isik: gunduz (renkli koniler çalışır) | gece (gri çubuklar çalışır, renk görülmez).', p: { isik: ['gunduz', 'gece'] }, hedef: ['koni', 'cubuk', 'sinir', 'ara_hucre', 'gangliyon', 'pigment', 'isik'], cue: (n, p) => [[0, p.isik === 'gece' ? 'derin' : 'gecis'], [0.35 * n, 'elektrik'], [0.7 * n, 'elektrik']], draw: retina },
  goz_beyin: { sn: 2.8, d: 'Yandan şeffaf baş: görüntü gözden beynin arkasındaki görme merkezine gider ve orada düz görülür. adim: tumu (hepsi, en az 3,5 sn ver) | goz (ışık göze girer) | yol (sinyal sinirde koşar) | merkez (görme merkezi parlar, görüntü oluşur). goruntu yalnız merkez ve tumu adımında hedef olur.', p: { adim: ['tumu', 'goz', 'yol', 'merkez'] }, hedef: ['goz', 'sinir', 'ara_durak', 'gorme_merkezi', 'goruntu'], cue: (n, p) => [[0, 'elektrik'], ...(p.adim === 'tumu' ? [[0.4 * n, 'elektrik'], [0.74 * n, 'parilti']] : p.adim === 'merkez' ? [[0.15 * n, 'parilti']] : [[0.5 * n, 'elektrik']])], draw: pathway },
};

module.exports = { SCENES };
