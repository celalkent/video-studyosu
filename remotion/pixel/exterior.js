// Outside views: skate park, treatment room and the arm resting on one hand.
const R = require('./raster');
const { W, H, makeBuf, put, hash, noise, dither, mix, clamp, lerp, rect, disc, line, poly, spline, limb } = R;

const INK = 0x1a1220;
const SKIN = [0xffd3ac, 0xffbd92, 0xf59c72, 0xcf7a55];
const SLEEVE = [0xffd76a, 0xf2b53f, 0xcf8628, 0x93561f];
const CAST = [0xffffff, 0xf1f5fb, 0xcdd7e6, 0x97a5bf];

// Flat bands of light with a hand-drawn wobble; light comes from the left
const cel = (pal, seed, bias = 0) => (u, v) => {
  const t = v + (noise(u * 9, 0, seed) - 0.5) * 0.45 + bias;
  return t < -0.62 ? pal[1] : t < -0.42 ? pal[0] : t < 0.2 ? pal[1] : t < 0.62 ? pal[2] : pal[3];
};

// --- skate park (baked once) ---------------------------------------------------------------
const leaf = (b, x, y, a, len, pal) => {
  const c = Math.cos(a), s = Math.sin(a), wd = len * 0.27, P = (t, o) => [x + c * len * t - s * wd * o, y + s * len * t + c * wd * o];
  const outer = [P(-0.08, 0), P(0.3, 1.35), P(0.65, 1.05), P(1.1, 0), P(0.65, -1.05), P(0.3, -1.35)];
  poly(b, outer, pal[0]);
  poly(b, [P(0, 0), P(0.3, 1), P(0.65, 0.75), P(1, 0)], pal[1]);
  poly(b, [P(0, 0), P(0.3, -1), P(0.65, -0.75), P(1, 0)], pal[2]);
  if (len > 13) line(b, ...P(0.1, 0), ...P(0.8, 0), pal[3]);
};
const GROUND = 252, PW = 280;
let park;
const parkBuf = () => {
  if (park) return park;
  const b = park = makeBuf(PW, 360);
  for (let y = 0; y < 360; y++) for (let x = 0; x < PW; x++) {
    const bands = [0x3f8fa3, 0x66b3b0, 0xa5d3b4, 0xf0e2a8, 0xffc98a], v = clamp(y / 215) * 4, i = Math.min(3, Math.floor(v));
    b.d[y * PW + x] = dither(x, y, v - i) ? bands[i + 1] : bands[i];
  }
  disc(b, 196, 96, 27, 0xfff3c4); disc(b, 196, 96, 23, 0xfffbe6);
  // Two rows of buildings
  [[0x6ea39f, 0x86b9ae, 120, 26, 1], [0x3d6f7a, 0xffdf8a, 150, 34, 2]].forEach(([c, win, base, wd, s]) => {
    for (let x = -8, i = 0; x < PW; i++) {
      const w = wd * (0.7 + hash(i, s, 91) * 0.7) | 0, top = base - hash(i, s, 92) * 62 | 0;
      rect(b, x, top, w, 260 - top, c); rect(b, x, top, 2, 260 - top, mix(c, 0xffffff, 0.18)); rect(b, x + w - 3, top, 3, 260 - top, mix(c, 0x102030, 0.25));
      for (let wy = top + 6; wy < 230; wy += 8) for (let wx = x + 5; wx < x + w - 6; wx += 6) if (hash(wx, wy, 93) > (s === 2 ? 0.55 : 0.4)) rect(b, wx, wy, 3, 4, s === 2 && hash(wx, wy, 94) < 0.4 ? mix(c, 0x102030, 0.3) : win);
      x += w + (hash(i, s, 95) * 5 | 0);
    }
  });
  // Quarter pipe on the right
  poly(b, [[168, GROUND + 4], ...Array.from({ length: 14 }, (_, i) => { const a = (i / 13) * Math.PI / 2; return [170 + 70 * Math.sin(a), GROUND + 2 - 74 * (1 - Math.cos(a))]; }), [PW, 178], [PW, GROUND + 4]],
    (x, y) => (dither(x, y, clamp((x - 180) / 110)) ? 0x76708f : 0xa09ab4));
  rect(b, 238, 175, 42, 4, INK); rect(b, 238, 176, 42, 2, 0xe3e6f0);
  // Bushes: dark leaves at the back, bright ones in front
  const greens = [[0x0d2f30, 0x14474a, 0x1a5752, 0x0d2f30], [0x0f3a2e, 0x1f6b45, 0x2f8a4c, 0x155038], [0x123f26, 0x3f9a3f, 0x79c74a, 0x2a7836]];
  greens.forEach((pal, k) => { for (let i = 0; i < 210; i++) {
    const x = hash(i, k, 101) * (PW + 20) - 10, crest = 178 + k * 17 + 15 * Math.sin(x * 0.045 + k * 2) + (x > 150 && x < 250 ? 24 : 0);
    leaf(b, x, crest + hash(i, k, 102) * (258 - crest), -Math.PI / 2 + (hash(i, k, 103) - 0.5) * 2.4, 11 + hash(i, k, 104) * 9, pal);
  } });
  // Concrete
  for (let y = GROUND; y < 360; y++) for (let x = 0; x < PW; x++) {
    const d = (y - GROUND) / 70, n = noise(x / 26, y / 7, 105);
    let c = n > 0.62 ? 0xb7a9b4 : n > 0.35 ? 0xa497a8 : 0x928699;
    if (dither(x, y, clamp(d - 0.35))) c = mix(c, 0x57486b, 0.4);
    if (hash(x, y, 106) > 0.985) c = 0x6c5f7a;
    b.d[y * PW + x] = c;
  }
  rect(b, 0, GROUND, PW, 2, 0xe0d2cf); rect(b, 0, GROUND + 2, PW, 1, 0x6c5f7a);
  line(b, 40, GROUND + 3, 8, 359, 0x6c5f7a); line(b, 150, GROUND + 3, 190, 359, 0x6c5f7a); line(b, 0, 292, PW, 292, 0x7b6e88);
  // Slanted sun rays, dithered
  for (let y = 0; y < GROUND + 60; y++) for (let x = 0; x < PW; x++) { const q = (x + y * 0.55) % 92; if (q > 60 && q < 82 && dither(x, y, 0.2)) b.d[y * PW + x] = mix(b.d[y * PW + x], 0xfff2c0, 0.4); }
  return b;
};
const drawPark = (b, cam) => {
  const p = parkBuf();
  for (let y = 0; y < b.h; y++) for (let x = 0; x < b.w; x++) {
    const wx = Math.round((x - W / 2) / cam.z + cam.x * 0.6 + 36 + W / 2), wy = Math.round((y - H / 2) / cam.z + cam.y + H / 2);
    b.d[y * b.w + x] = p.d[clamp(wy, 0, 359) * PW + clamp(wx, 0, PW - 1)];
  }
};
const drawRoom = (b, cam) => {
  for (let y = 0; y < b.h; y++) for (let x = 0; x < b.w; x++) {
    const wx = Math.round((x - W / 2) / cam.z + cam.x * 0.6 + 200), wy = Math.round((y - H / 2) / cam.z + cam.y + H / 2), u = wx % 26, v = ((wy % 26) + 26) % 26;
    let c = u === 0 || v === 0 ? 0x74b3bb : u === 1 || v === 1 ? 0xdff7f6 : dither(wx, wy, (u + v) / 80) ? 0x92cdd1 : 0xaedfe0;
    if (wy > 280) { const t = wy - 280; c = t < 2 ? 0xf2f7fb : t < 9 ? (dither(wx, wy, 0.4) ? 0x9aa9bf : 0xb6c3d5) : t < 11 ? 0x4b5870 : dither(wx, wy, 0.5) ? 0x5c6b85 : 0x6c7b95; }
    b.d[y * b.w + x] = c;
  }
};

// --- arm -------------------------------------------------------------------------------------
// p: dy (height above the ground), lean, kink (bent bone), cast 0..1 (wrapped part), bruise, press (0..1 weight on the hand)
const drawArm = (b, cam, p = {}) => {
  const dy = p.dy || 0, lean = p.lean || 0, k = p.kink || 0, pr = p.press || 0;
  const T = (pts, step) => spline(pts.map(([x, y, r]) => {
    const h = (282 - y) / 282, X = x + lean * h * h * 90, Y = y + dy + pr * 7 * h;
    return [(X - cam.x - W / 2) * cam.z + W / 2, (Y - cam.y - H / 2) * cam.z + H / 2, r * cam.z];
  }), step);
  const b1 = 12 * k;
  const arm = T([[62, -60, 34], [64, 0, 33], [68, 50, 31], [74, 96, 29], [80, 140, 27], [86 - b1 * 0.4, 180, 22], [91 - b1, 208, 17.5 + k * 2], [94 + b1 * 0.5, 236, 14], [96, 256, 13.5]], 5);
  const palm = T([[95, 254, 13], [101, 267, 13], [116, 272, 10], [134, 275, 7.5]], 5);
  const fan = pr * 3;
  const fingers = [[[130, 269, 6], [146, 268 + fan, 5.4], [160, 274, 4.8], [168, 280, 4]], [[128, 274, 6.5], [146, 273, 6], [163, 278, 5], [172, 283, 4.2]], [[124, 279, 6.5], [142, 279, 6], [156, 283, 5], [164, 287, 4.2]]].map((f) => T(f, 5));
  const thumb = T([[98, 262, 9], [109, 272, 7.5], [121, 281, 6.2], [131, 288, 4.8]], 5);
  const ink = () => INK, skin = cel(SKIN, 3), o = 1.5;
  // Contact shadow
  if (p.shadow !== 0) { const [sx, sy] = [(122 - cam.x - W / 2) * cam.z + W / 2, (289 - cam.y - H / 2) * cam.z + H / 2], sr = 56 * cam.z * clamp(1 + dy / 300, 0.3, 1);
    for (let y = -6; y <= 6; y++) for (let x = -sr; x <= sr; x++) if ((x / sr) ** 2 + (y / 6) ** 2 < 1 && dither(Math.round(sx + x), Math.round(sy + y), 0.6)) put(b, sx + x, sy + y, 0x40324f); }
  limb(b, fingers[0], ink, o); limb(b, fingers[0], cel(SKIN, 5, 0.25));
  limb(b, arm, ink, o); limb(b, palm, ink, o);
  limb(b, arm, (u, v, x, y) => {
    const c = skin(u, v, x, y);
    if (p.bruise) { const q = Math.hypot((u - 0.74) * 9, v * 0.9) + (noise(x / 5, y / 5, 7) - 0.5) * 0.7; if (q < p.bruise) return q < p.bruise * 0.45 ? 0x8d3d6e : dither(x, y, 0.55) ? 0xc2587a : c; }
    return c;
  });
  limb(b, palm, cel(SKIN, 4, 0.05));
  for (const f of fingers.slice(1)) { limb(b, f, ink, o); limb(b, f, cel(SKIN, 6, -0.05)); }
  // Joint back into the palm without a line
  limb(b, T([[112, 270, 7], [128, 275, 5]], 4), () => SKIN[1]);
  for (const [nx, ny] of [[169, 281], [161, 286]]) { const q = T([[nx, ny, 2.2], [nx + 3, ny + 1.5, 1.6]], 2); limb(b, q, () => 0xffe6d2); }
  limb(b, thumb, ink, o); limb(b, T([[97, 258, 11], [104, 266, 9]], 4), () => SKIN[1]); limb(b, thumb, cel(SKIN, 8, -0.1));
  limb(b, T([[128, 286, 2.4], [132, 289, 1.8]], 2), () => 0xffe6d2);
  // Plaster is wound from the hand upwards
  if (p.cast > 0) {
    const cut = 262 - p.cast * 158, full = [[75, 104, 32], [81, 140, 31], [86, 180, 26.5], [91, 208, 22], [95, 236, 18.5], [98, 258, 17.5], [107, 268, 15]];
    const at = (y) => { const i = clamp(full.findIndex((q) => q[1] >= y), 1, full.length - 1), a = full[i - 1], c = full[i], t = clamp((y - a[1]) / (c[1] - a[1])); return [0, 1, 2].map((j) => lerp(a[j], c[j], t)); };
    const c = T([at(cut), ...full.filter((q) => q[1] > cut + 6)], 6), shade = cel(CAST, 9);
    limb(b, c, ink, o);
    limb(b, c, (u, v, x, y) => { const w = (y - v * 7 * cam.z - (cam.y * -cam.z)) / cam.z, q = ((w % 15) + 15) % 15; return q < 1 ? CAST[3] : q < 2.2 ? CAST[0] : shade(u, v); });
    if (p.cast < 1) { const [hx, hy, hr] = c[0]; limb(b, [[hx + hr * 0.9, hy + 4, 9], [hx + hr * 1.15, hy + 6, 9]], ink, o); limb(b, [[hx + hr * 0.9, hy + 4, 9], [hx + hr * 1.15, hy + 6, 9]], (u, v, x, y) => (Math.hypot(x - hx - hr, y - hy - 5) % 3 < 1 ? CAST[2] : CAST[0])); }
  }
  // Sleeve: one shape that runs below the hem and is cut there, so no round end shows
  const slv = T([[58, -70, 42], [62, 0, 41], [67, 50, 38.5], [71, 84, 36.5], [76, 130, 33]], 6);
  const lim = (90 + dy + pr * 5 - cam.y - H / 2) * cam.z + H / 2, tone = cel(SLEEVE, 11);
  const hem = (y, v) => y + v * v * 5 * cam.z - lim; // < 0 above the hem
  limb(b, slv, (u, v, x, y) => (hem(y, v) < 1.5 ? INK : -1), 1.5);
  limb(b, slv, (u, v, x, y) => {
    const e = hem(y, v), k = 13 * cam.z;
    if (e >= 0) return -1;
    if (e > -k) return e > -k + 1.2 ? tone(0.5, v - 0.12) : SLEEVE[3]; // folded cuff
    const fold = Math.sin(y * 0.09 + v * 2.4) + 0.5 * Math.sin(y * 0.21 - v * 5);
    return tone(u, v + (fold > 0.95 ? 0.45 : fold < -1.1 ? -0.3 : 0));
  });
};
const armScreen = (cam, x, y) => [Math.round((x - cam.x - W / 2) * cam.z + W / 2), Math.round((y - cam.y - H / 2) * cam.z + H / 2)];

const drawBoard = (b, x, y, a) => {
  const c = Math.cos(a), s = Math.sin(a), P = (u, v) => [x + u * c - v * s, y + u * s + v * c];
  for (const u of [-17, 17]) { const [wx, wy] = P(u, 8); disc(b, wx, wy, 5.4, INK); disc(b, wx, wy, 4, 0xf6f0dc); disc(b, wx, wy, 1.4, 0xd06a3c); }
  const deck = [[...P(-31, -5), 3], [...P(-24, 0), 3], [...P(24, 0), 3], [...P(31, -5), 3]];
  limb(b, deck, () => INK, 1.4); limb(b, deck, (u, v) => (v * Math.sign(c) < -0.1 ? 0x3a3550 : 0xe2574c));
};

module.exports = { drawPark, drawRoom, drawArm, armScreen, drawBoard, GROUND };
