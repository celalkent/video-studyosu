// Shared drawing helpers of the pixel worlds.
const R = require('./raster');
const { W, H, put, get, clamp, lerp, mix, hash, noise, voronoi, dither, rect, disc, line, poly, spline, limb } = R;

const INK = 0x1a1220;
const TAU = Math.PI * 2;
const rot = (x, y, a) => [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)];
const each = (b, fn) => { for (let y = 0; y < b.h; y++) for (let x = 0; x < b.w; x++) { const c = fn(x, y); if (c >= 0) b.d[y * b.w + x] = c; } };
// Vertical colour bands blended with a dither pattern
const gradient = (b, bands, y0 = 0, y1 = b.h) => each(b, (x, y) => {
  if (y < y0 || y >= y1) return -1;
  const v = ((y - y0) / (y1 - y0)) * (bands.length - 1), i = Math.min(bands.length - 2, Math.floor(v));
  return dither(x, y, v - i) ? bands[i + 1] : bands[i];
});
// Outlined, lit polygon. pal: [light, mid, dark]; tex(x, y) may override the inner colour
const shape = (b, pts, pal, { ink = INK, w = 1, tex = null } = {}) => {
  const ys = pts.map((p) => p[1]), y0 = Math.min(...ys), y1 = Math.max(...ys);
  poly(b, pts, tex || ((x, y) => { const v = clamp((y - y0) / (y1 - y0 || 1)); return v < 0.5 ? (dither(x, y, 1 - v * 2) ? pal[0] : pal[1]) : dither(x, y, v * 2 - 1.1) ? pal[2] : pal[1]; }));
  pts.forEach((p, i) => { const q = pts[(i + 1) % pts.length]; line(b, p[0], p[1], q[0], q[1], ink, w); });
};
const bricks = (pal, bw = 14, bh = 8, ox = 0, oy = 0) => (x, y) => {
  const yy = y - oy, row = Math.floor(yy / bh), xx = x - ox + (row & 1 ? bw / 2 : 0), u = ((xx % bw) + bw) % bw, v = ((yy % bh) + bh) % bh;
  if (u < 1 || v < 1) return pal[3];
  if (v < 2) return pal[0];
  const h = hash(Math.floor(xx / bw), row, 5);
  return u > bw - 2 || v > bh - 2 ? pal[2] : h > 0.75 ? pal[0] : h < 0.25 || hash(x, y, 6) > 0.95 ? pal[2] : pal[1];
};
const shake = (b, f, power, seed = 1) => { if (power > 0.3) R.shiftBuf(b, Math.round((hash(f, seed) - 0.5) * 2 * power), Math.round((hash(f, seed + 1) - 0.5) * 2 * power)); };
// Square particles thrown from one point; dir "up" (half circle) or "all"
const burst = (b, x, y, t, n, colors, { speed = 4, g = 0.25, dir = 'all', seed = 1, life = 22, size = 1 } = {}) => {
  if (t < 0 || t > life) return;
  for (let i = 0; i < n; i++) {
    const a = dir === 'up' ? -Math.PI * hash(i, seed, 1) : TAU * hash(i, seed, 1), v = speed * (0.3 + hash(i, seed, 2)), s = size + (hash(i, seed, 3) > 0.6 && t < life * 0.6 ? 1 : 0);
    if (hash(i, seed, 4) * life > t) rect(b, x + Math.cos(a) * v * t, y + Math.sin(a) * v * t + g * t * t * 0.5, s, s, colors[i % colors.length]);
  }
};
const rays = (b, x, y, t, c = 0xffffff, k = 1) => { if (t >= 0 && t < 6) for (let i = 0; i < 12; i++) { const a = (i / 12) * TAU + 0.2, r = (10 + t * 11) * k; line(b, x + Math.cos(a) * r, y + Math.sin(a) * r, x + Math.cos(a) * (r + 14 * k - t * 2), y + Math.sin(a) * (r + 14 * k - t * 2), c); } };
const sparkle = (b, x, y, on, c = 0xffffff) => { put(b, x, y, c); if (on) for (const [i, j] of [[1, 0], [-1, 0], [0, 1], [0, -1], [2, 0], [-2, 0], [0, 2], [0, -2]]) put(b, x + i, y + j, c); };
const sparks = (b, f, n, seed, c = 0xfff3b0) => { for (let i = 0; i < n; i++) { const q = (f * 0.012 + hash(i, seed, 1)) % 1; sparkle(b, hash(i, seed, 2) * W, H - q * H, hash(i, (f >> 2) + seed, 3) > 0.7, c); } };
const flame = (b, x, y, h, f, seed = 1) => {
  for (let j = 0; j < h; j++) {
    const q = j / h, wd = h * 0.34 * (1 - q) * (0.8 + 0.4 * noise(f * 0.3, j * 0.2, seed)) + 0.5, ox = Math.sin(j * 0.35 - f * 0.55 + seed) * q * h * 0.14;
    for (let i = -Math.ceil(wd); i <= wd; i++) { const e = Math.abs(i) / wd + q * 0.6; if (Math.abs(i) <= wd) put(b, x + i + ox, y - j, e < 0.35 ? 0xfff6c8 : e < 0.65 ? 0xffd23f : e < 1.0 ? 0xff8a1f : 0xd93a16); }
  }
};
const smoke = (b, x, y, t, n, seed = 1, dark = 0x4a4452) => { for (let i = 0; i < n; i++) { const q = (t * 0.018 + hash(i, seed, 1)) % 1, r = 2 + q * 8; const px = x + (hash(i, seed, 2) - 0.5) * 14 + q * 16, py = y - q * 80; for (let j = -r; j <= r; j++) for (let k = -r; k <= r; k++) if (j * j + k * k < r * r && dither(Math.round(px + k), Math.round(py + j), 0.75 - q * 0.65)) put(b, px + k, py + j, j < -r * 0.3 ? mix(dark, 0xffffff, 0.3) : dark); } };

// Night sky: stars, dust band, nebula
const space = (b, seed = 1, shift = 0, tone = 0x3a2a78) => each(b, (x, y) => {
  const sx = Math.round(x + shift), h = hash(sx, y, seed), n = noise((sx + y * 0.6) / 46, (y - sx * 0.3) / 60, seed) * 0.65 + noise(sx / 15, y / 15, seed + 1) * 0.35;
  if (h > 0.9972) return 0xffffff; if (h > 0.993) return 0x9fb4ff; if (h > 0.989) return 0x5a5f96;
  return n > 0.62 && dither(x, y, (n - 0.62) * 3.2) ? mix(0x0a0a1e, tone, 0.75) : n > 0.48 && dither(x, y, (n - 0.48) * 2) ? mix(0x0a0a1e, tone, 0.35) : 0x090a1c;
});
// Seamless noise on the unit sphere
const tri = (x, y, z, k, s) => (noise(x * k + 50, y * k + 50, s) + noise(y * k + 50, z * k + 50, s + 1) + noise(z * k + 50, x * k + 50, s + 2)) / 3;
const spin3 = (nx, ny, nz, a) => [nx * Math.cos(a) + nz * Math.sin(a), ny, -nx * Math.sin(a) + nz * Math.cos(a)];

// Whole-body figure, feet at (x, y), height h. look: { skin, cloth, cloth2, hat, beard, robe, prop }, pose: { walk, arm, point, lean, dir }
const person = (b, x, y, h, look = {}, pose = {}) => {
  const k = h / 100, d = pose.dir || 1, sw = Math.sin((pose.walk || 0) * TAU) * 16 * (pose.walk ? 1 : 0), o = Math.max(1, 1.5 * Math.min(1, k * 1.4));
  const P = (px, py, r) => [x + d * px * k, y + py * k, r * k], bob = pose.walk ? -Math.abs(Math.cos(pose.walk * TAU)) * 3 : 0, L = (pose.lean || 0) * 14;
  const ink = () => INK, sh = (p) => (u, v) => (v * d < -0.3 ? p[0] : v * d < 0.4 ? p[1] : p[2]);
  const skin = look.skin || [0xffd3ac, 0xf5ad80, 0xc77b55], c1 = look.cloth || [0x9db7e8, 0x5f82c4, 0x3a5490], c2 = look.cloth2 || [0x8a6a4a, 0x6b4d33, 0x47301f];
  const part = (pts, pal) => { const s = spline(pts, 4); limb(b, s, ink, o); limb(b, s, sh(pal)); };
  const robe = look.robe, legs = look.legs || c2;
  const arm = (side) => {
    const a = side > 0 ? pose.arm ?? 0.2 : pose.arm2 ?? 0.15 - sw * 0.01, ang = Math.PI / 2 - a * Math.PI, sx = side > 0 ? 3 : -4, e = [sx + Math.cos(ang) * 17 + L, -66 + bob + Math.sin(ang) * 17], hnd = [e[0] + Math.cos(ang - 0.35) * 16, e[1] + Math.sin(ang - 0.35) * 16];
    part([P(sx + L, -68 + bob, 6), P(e[0], e[1], 5.4), P(hnd[0], hnd[1], 4.4)], c1); part([P(hnd[0], hnd[1], 4), P(hnd[0] + Math.cos(ang) * 3, hnd[1] + Math.sin(ang) * 3, 3.6)], skin);
    return P(hnd[0] + 2, hnd[1], 1);
  };
  arm(-1);
  if (!robe) for (const s of [-1, 1]) { part([P(s * 3, -42 + bob, 7), P(s * 4 + s * sw * 0.5, -22, 6), P(s * 5 + s * sw, -5, 5)], legs); part([P(s * 5 + s * sw, -4, 4.5), P(s * 5 + s * sw + 7, -3, 3.5)], [0x6a4a36, 0x4a3226, 0x2f1f18]); }
  part(robe ? [P(L, -70 + bob, 10), P(L * 0.6, -45 + bob, 12), P(0, -22, 15), P(sw * 0.2, -5, 17)] : [P(L, -70 + bob, 10), P(L * 0.6, -55 + bob, 10.5), P(0, -42 + bob, 10)], c1);
  if (look.belt) { const q = P(0, -46 + bob, 1); rect(b, q[0] - 11 * k, q[1], 22 * k, Math.max(1, 3 * k), look.belt); }
  if (robe) part([P(L * 0.8 + 3, -66 + bob, 2.5), P(L * 0.5 + 3, -40, 2.5), P(4, -6, 3)], c2);
  const hx = L * 1.15 + 1, hy = -86 + bob;
  part([P(L, -76 + bob, 4.5), P(hx, -80 + bob, 4.5)], skin);
  part([P(hx, hy - 1, 10), P(hx + 0.5, hy + 4, 8.8)], skin);
  if (h > 34) { const e = P(hx + 4.5, hy, 1), e2 = P(hx - 1, hy, 1), s = Math.max(1, Math.round(1.6 * k)); if (!pose.blink) { rect(b, e[0], e[1], s, s * 1.5, INK); rect(b, e2[0], e2[1], s, s * 1.5, INK); } const m = P(hx + 1, hy + 7, 1); rect(b, m[0], m[1], Math.max(2, 4 * k), pose.talk ? Math.max(1, 2.4 * k) : 1, 0x7a2f2f); }
  if (look.beard) part([P(hx + 1, hy + 9, 6), P(hx + 1.5, hy + 15, 3.5)], look.beard);
  const hat = look.hat;
  if (hat === 'tac') { const q = [[-10, -6], [-11, -17], [-5, -11], [0, -20], [5, -11], [11, -17], [10, -6]].map(([a, c]) => P(hx + a, hy + c, 1)); shape(b, q, [0xfff0a0, 0xf2c033, 0xb67a12]); }
  else if (hat === 'sarik') { part([P(hx - 8, hy - 9, 6), P(hx, hy - 13, 9), P(hx + 8, hy - 9, 6)], [0xffffff, 0xe8ecf4, 0xb3bccd]); part([P(hx, hy - 21, 3), P(hx + 1, hy - 19, 2.5)], [0xff7a66, 0xd23b3b, 0x8c1f2a]); }
  else if (hat === 'migfer') { part([P(hx, hy - 7, 11), P(hx, hy - 9, 10)], [0xe9eef6, 0xa9b4c6, 0x66718a]); part([P(hx, hy - 20, 2), P(hx, hy - 25, 1.4)], [0xff6a5a, 0xc93030, 0x801c22]); }
  else if (hat === 'baslik') part([P(hx - 7, hy + 2, 5), P(hx - 2, hy - 9, 8), P(hx + 5, hy - 8, 6)], look.cloth2 || c2);
  else if (hat === 'nemes') { part([P(hx - 6, hy + 14, 5), P(hx - 6, hy, 7), P(hx, hy - 8, 9)], [0xffe07a, 0x2f58c9, 0x1b3585]); }
  else if (hat !== 'yok') part([P(hx - 7, hy - 2, 5), P(hx - 1, hy - 9, 7), P(hx + 5, hy - 7, 5)], look.hair || [0x7a4a30, 0x55301f, 0x331b12]);
  return { el: arm(1).slice(0, 2), bas: P(hx, hy, 1).slice(0, 2) };
};

module.exports = { ...R, INK, TAU, rot, each, gradient, shape, bricks, shake, burst, rays, sparkle, sparks, flame, smoke, space, tri, spin3, person, get, lerp, voronoi, disc };
