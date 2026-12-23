// Soft-tissue drawing kit: closed curves are inflated into lit volumes (distance field → height → normal → light).
const C = require('./common');
const { W, H, put, clamp, lerp, mix, hash, noise, dither, poly, spline, INK, TAU } = C;

// Smooth closed outline through the points
const closed = (pts, step = 6) => {
  const n = pts.length, out = [];
  for (let i = 0; i < n; i++) { const q = [-1, 0, 1, 2].map((k) => pts[(i + k + n) % n]); for (let k = 0; k < step; k++) { const t = k / step; out.push([0, 1].map((a) => 0.5 * (2 * q[1][a] + (q[2][a] - q[0][a]) * t + (2 * q[0][a] - 5 * q[1][a] + 4 * q[2][a] - q[3][a]) * t * t + (3 * q[1][a] - q[0][a] - 3 * q[2][a] + q[3][a]) * t ** 3))); } }
  return out;
};
const move = (pts, fn) => pts.map((p, i) => fn(p[0], p[1], i));
// Scale around a centre, then shift
const about = (pts, cx, cy, sx, sy = sx, dx = 0, dy = 0) => move(pts, (x, y) => [cx + (x - cx) * sx + dx, cy + (y - cy) * sy + dy]);

// Distance (px) to the edge for every pixel inside the outline
const field = (outline) => {
  const m = C.makeBuf(W, H, 0); poly(m, outline, 1);
  const d = new Float32Array(W * H); let x0 = W, x1 = 0, y0 = H, y1 = 0;
  for (let i = 0; i < d.length; i++) if (m.d[i]) { d[i] = 999; const x = i % W, y = (i / W) | 0; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  const at = (x, y) => (x < 0 || y < 0 || x >= W || y >= H ? 999 : d[y * W + x]); // off screen counts as inside, so cut-off shapes stay open
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (d[y * W + x]) d[y * W + x] = Math.min(d[y * W + x], at(x - 1, y) + 1, at(x, y - 1) + 1, at(x - 1, y - 1) + 1.41, at(x + 1, y - 1) + 1.41);
  for (let y = y1; y >= y0; y--) for (let x = x1; x >= x0; x--) if (d[y * W + x]) d[y * W + x] = Math.min(d[y * W + x], at(x + 1, y) + 1, at(x, y + 1) + 1, at(x + 1, y + 1) + 1.41, at(x - 1, y + 1) + 1.41);
  return { d, x0, x1, y0, y1 };
};
// Shade from a palette (dark → light) with a narrow dithered seam between the steps
const tone = (pal, v, x, y) => { const q = clamp(v, 0, 0.9999) * (pal.length - 1), i = Math.floor(q); return dither(x, y, (q - i - 0.5) * 2 + 0.5) ? pal[i + 1] : pal[i]; };
const LIGHT = [-0.52, -0.58, 0.63];

// Lit volume. puff: how far from the edge it keeps curving; bump(x, y): extra height; tex(c, x, y, d, l) repaints
const flesh = (b, outline, pal, { puff = 14, ink = INK, tex = null, bump = null, F = null, gain = 1 } = {}) => {
  const f = F || field(outline), { d, x0, x1, y0, y1 } = f, h = new Float32Array(W * H), s = new Float32Array(W * H);
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const i = y * W + x; if (d[i]) { const q = 1 - Math.min(1, d[i] / puff); h[i] = puff * Math.sqrt(1 - q * q) + (bump ? bump(x, y, d[i]) : 0); } }
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { let a = 0, n = 0; for (let j = -1; j <= 1; j++) for (let k = -1; k <= 1; k++) { const X = clamp(x + k, 0, W - 1), Y = clamp(y + j, 0, H - 1); a += h[Y * W + X]; n++; } s[y * W + x] = a / n; }
  for (let y = Math.max(0, y0 - 1); y <= Math.min(H - 1, y1 + 1); y++) for (let x = Math.max(0, x0 - 1); x <= Math.min(W - 1, x1 + 1); x++) {
    const i = y * W + x; if (!d[i]) { if (ink >= 0 && ((x > 0 && d[i - 1]) || (x < W - 1 && d[i + 1]) || (y > 0 && d[i - W]) || (y < H - 1 && d[i + W]))) b.d[i] = ink; continue; }
    const gx = (s[y * W + Math.min(W - 1, x + 1)] - s[y * W + Math.max(0, x - 1)]) / 2, gy = (s[Math.min(H - 1, y + 1) * W + x] - s[Math.max(0, y - 1) * W + x]) / 2, k = 1 / Math.sqrt(gx * gx + gy * gy + 1);
    const l = (-gx * LIGHT[0] - gy * LIGHT[1] + LIGHT[2]) * k, v = 0.5 + (l - 0.6) * 0.95 * gain; let c = tone(pal, v, x, y);
    if (tex) c = tex(c, x, y, d[i], v); if (c >= 0) b.d[i] = c;
  }
  return f;
};
// Round pipe along [x, y, radius] points. tex(c, along px, across -1..1, x, y)
const tube = (b, pts, pal, { ink = INK, tex = null, step = 6, grow = 1.2 } = {}) => {
  const s = spline(pts, step), best = new Float32Array(W * H).fill(9), inf = new Float32Array(W * H * 3); let run = 0;
  for (let i = 0; i < s.length - 1; i++) {
    const [ax, ay, ar] = s[i], [bx, by, br] = s[i + 1], dx = bx - ax, dy = by - ay, L = Math.hypot(dx, dy) || 1e-6, m = Math.max(ar, br) + grow + 1;
    for (let y = Math.max(0, Math.floor(Math.min(ay, by) - m)); y <= Math.min(H - 1, Math.max(ay, by) + m); y++) for (let x = Math.max(0, Math.floor(Math.min(ax, bx) - m)); x <= Math.min(W - 1, Math.max(ax, bx) + m); x++) {
      const t = clamp(((x - ax) * dx + (y - ay) * dy) / (L * L)), ex = x - ax - dx * t, ey = y - ay - dy * t, r = lerp(ar, br, t), q = Math.hypot(ex, ey), v = q <= r ? q / r : 1 + (q - r) / 10, k = y * W + x;
      if (v < best[k] && q <= r + grow) { best[k] = v; inf[k * 3] = run + L * t; inf[k * 3 + 1] = ex / r; inf[k * 3 + 2] = ey / r; if (dy * ex - dx * ey < 0) best[k] = v; }
    }
    run += L;
  }
  for (let i = 0; i < best.length; i++) if (best[i] < 9) {
    const x = i % W, y = (i / W) | 0; if (best[i] > 1) { if (ink >= 0) b.d[i] = ink; continue; }
    const nx = inf[i * 3 + 1], ny = inf[i * 3 + 2], nz = Math.sqrt(Math.max(0, 1 - nx * nx - ny * ny)), l = nx * LIGHT[0] + ny * LIGHT[1] + nz * LIGHT[2]; let c = tone(pal, 0.45 + (l - 0.45) * 0.72, x, y);
    if (tex) c = tex(c, inf[i * 3], nx * 0.7 + ny * 0.7, x, y, best[i]); if (c >= 0) b.d[i] = c;
  }
  return s;
};
// Samples at most `gap` px apart, so thin lines never break into dots
const dense = (pts, gap = 0.6) => { const s = spline(pts, 6), out = []; for (let i = 0; i < s.length - 1; i++) { const n = Math.max(1, Math.ceil(Math.hypot(s[i + 1][0] - s[i][0], s[i + 1][1] - s[i][1]) / gap)); for (let k = 0; k < n; k++) out.push(s[i].map((v, a) => lerp(v, s[i + 1][a], k / n))); } out.push(s[s.length - 1]); return out; };
// Thin branching vessel: a dark underside, the body, and a lit upper-left edge on the thick parts
const vein = (b, pts, c, dark, r = 1) => {
  const s = dense(pts.map((p) => [p[0], p[1], p[2] ?? r]));
  for (const [x, y, w] of s) if (w >= 1.2) C.disc(b, x + 0.5, y + 0.7, w, dark); else { put(b, Math.round(x) + 1, Math.round(y) + (w > 0.8 ? 1 : 0), dark); }
  for (const [x, y, w] of s) if (w >= 1.9) C.disc(b, x, y, 1, c); else if (w >= 1.2) { put(b, Math.round(x), Math.round(y), c); put(b, Math.round(x) + 1, Math.round(y), c); } else put(b, Math.round(x), Math.round(y), c);
  for (const [x, y, w] of s) if (w >= 1.6) put(b, Math.round(x - 0.6), Math.round(y - 0.4), mix(c, 0xffffff, 0.4));
};
// Point at t (0..1) of a poly-line
const along = (pts, t) => { const L = [0]; for (let i = 1; i < pts.length; i++) L.push(L[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1])); const q = clamp(t) * L[L.length - 1]; let i = 1; while (i < L.length - 1 && L[i] < q) i++; const k = (q - L[i - 1]) / (L[i] - L[i - 1] || 1); return [lerp(pts[i - 1][0], pts[i][0], k), lerp(pts[i - 1][1], pts[i][1], k)]; };
// Soft glow (dithered disc)
const glow = (b, x, y, r, c, a = 0.9) => { for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) { const q = Math.hypot(i, j) / r, X = Math.round(x + i), Y = Math.round(y + j); if (q < 1 && X >= 0 && Y >= 0 && X < W && Y < H && dither(X, Y, (1 - q) * a * 1.2)) b.d[Y * W + X] = mix(b.d[Y * W + X], c, 0.75); } };
// Dark body-cavity backdrop with soft cells and a vignette
const cavity = (b, f = 0, pal = [0x12080f, 0x23101c, 0x3a1828], seed = 3) => { C.each(b, (x, y) => { const n = noise(x / 26 + f * 0.004, y / 26, seed) * 0.6 + noise(x / 9, y / 9 - f * 0.004, seed + 1) * 0.4, e = Math.hypot((x - W / 2) / 120, (y - 170) / 190); return tone(pal, n * 1.15 - e * 0.55 + 0.2, x, y); });
  // Slow drifting motes keep the empty space alive
  for (let i = 0; i < 34; i++) { const q = (f * (0.0016 + 0.0022 * hash(i, 1, 51)) + hash(i, 2, 51)) % 1, x = hash(i, 3, 51) * W + 7 * Math.sin(f * 0.03 + i), y = H - q * (H + 10), on = Math.sin(q * Math.PI) * (0.6 + 0.4 * Math.sin(f * 0.11 + i * 2)); if (on > 0.25) { put(b, x, y, mix(pal[2], 0xffffff, 0.12 + 0.3 * on)); if (i % 4 === 0) { put(b, x + 1, y, mix(pal[2], 0xffffff, 0.12)); put(b, x, y + 1, mix(pal[2], 0xffffff, 0.12)); } } }
};
const cellDot = (b, x, y, r, pal) => { C.disc(b, x, y, r + 1, pal[2]); C.disc(b, x, y, r, pal[1]); if (r > 1.6) put(b, Math.round(x), Math.round(y), mix(pal[1], pal[2], 0.55)); put(b, Math.round(x - r * 0.5), Math.round(y - r * 0.6), pal[0]); };
const RED = [0xffe0d4, 0xff7a6c, 0x5a0a18], BLUE = [0xe4f0ff, 0x86aaff, 0x121c58];

// Winding folds (brain gyri): an activator-inhibitor pattern, computed once. -1 in the grooves, 1 on the ridges.
// locks: poly-lines forced to stay grooves, so the named fissures run where they should.
const labyrinth = (locks = [], { seed = 1, r1 = 2, r2 = 5, rounds = 16 } = {}) => {
  let u = new Float32Array(W * H).map((_, i) => hash(i % W, (i / W) | 0, seed) * 2 - 1); const pins = [];
  for (const l of locks) for (const [x, y] of dense(l.map((p) => [p[0], p[1], 1]))) for (const [i, j] of [[0, 0], [1, 0], [0, 1], [1, 1]]) { const X = Math.round(x) + i, Y = Math.round(y) + j; if (X >= 0 && Y >= 0 && X < W && Y < H) pins.push(Y * W + X); }
  const box = (src, r) => { const t = new Float32Array(W * H), o = new Float32Array(W * H), k = 2 * r + 1; for (let y = 0; y < H; y++) { let a = 0; for (let x = -r; x <= r; x++) a += src[y * W + clamp(x, 0, W - 1)]; for (let x = 0; x < W; x++) { t[y * W + x] = a / k; a += src[y * W + Math.min(W - 1, x + r + 1)] - src[y * W + Math.max(0, x - r)]; } } for (let x = 0; x < W; x++) { let a = 0; for (let y = -r; y <= r; y++) a += t[clamp(y, 0, H - 1) * W + x]; for (let y = 0; y < H; y++) { o[y * W + x] = a / k; a += t[Math.min(H - 1, y + r + 1) * W + x] - t[Math.max(0, y - r) * W + x]; } } return o; };
  for (let n = 0; n < rounds; n++) { const a = box(box(u, r1), 1), c = box(box(u, r2), r1); u = u.map((_, i) => clamp((a[i] - c[i]) * 6, -1, 1)); for (const p of pins) u[p] = -1; }
  const s = box(u, 1); return (x, y) => s[clamp(Math.round(y), 0, H - 1) * W + clamp(Math.round(x), 0, W - 1)];
};
const once = (fn) => { let v; return () => (v ??= fn()); };

module.exports = { ...C, closed, move, about, field, tone, flesh, tube, dense, vein, labyrinth, once, along, glow, cavity, cellDot, RED, BLUE, hash, noise, TAU };
