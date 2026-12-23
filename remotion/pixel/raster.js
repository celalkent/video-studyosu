// Low-resolution software rasteriser for the pixel-art style. Pure math, no DOM: the same frame comes out in
// Node (previews, tests) and in the browser (Remotion). Colours are 0xRRGGBB integers; -1 is transparent.
const W = 180;
const H = 320;

const makeBuf = (w = W, h = H, fill = 0) => ({ w, h, d: new Int32Array(w * h).fill(fill) });
const put = (b, x, y, c) => { x |= 0; y |= 0; if (c >= 0 && x >= 0 && y >= 0 && x < b.w && y < b.h) b.d[y * b.w + x] = c; };
const get = (b, x, y) => (x >= 0 && y >= 0 && x < b.w && y < b.h ? b.d[y * b.w + x] : -1);

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const lerp = (a, b, t) => a + (b - a) * t;
const ramp = (t, a, b) => clamp((t - a) / (b - a)); // 0..1 while t goes from a to b
const ease = (t) => t * t * (3 - 2 * t);
const easeOut = (t) => 1 - (1 - t) ** 3;
const mix = (a, b, t) => {
  const f = (s) => Math.round(lerp((a >> s) & 255, (b >> s) & 255, t)) << s;
  return f(16) | f(8) | f(0);
};

// --- noise ------------------------------------------------------------------------------
const hash = (x, y = 0, s = 0) => {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(s | 0, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1103515245);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
const noise = (x, y = 0, s = 0) => {
  const x0 = Math.floor(x), y0 = Math.floor(y), u = ease(x - x0), v = ease(y - y0);
  return lerp(lerp(hash(x0, y0, s), hash(x0 + 1, y0, s), u), lerp(hash(x0, y0 + 1, s), hash(x0 + 1, y0 + 1, s), u), v);
};
// Nearest and second nearest cell centre: d2 - d1 is small on the walls between cells
const voronoi = (x, y, s = 0) => {
  const cx = Math.floor(x), cy = Math.floor(y);
  let d1 = 9, d2 = 9, ox = 0, oy = 0, id = 0;
  for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
    const px = cx + i + 0.15 + 0.7 * hash(cx + i, cy + j, s), py = cy + j + 0.15 + 0.7 * hash(cx + i, cy + j, s + 7);
    const d = Math.hypot(x - px, y - py);
    if (d < d1) { d2 = d1; d1 = d; ox = x - px; oy = y - py; id = hash(cx + i, cy + j, s + 13); } else if (d < d2) d2 = d;
  }
  return { wall: d2 - d1, ox, oy, id };
};
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
const dither = (x, y, v) => v * 16 > BAYER[(y & 3) * 4 + (x & 3)] + 0.5;

// --- shapes -----------------------------------------------------------------------------
const rect = (b, x, y, w, h, c) => { for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) put(b, x + i, y + j, c); };
const disc = (b, x, y, r, c) => {
  for (let j = Math.floor(-r); j <= r; j++) for (let i = Math.floor(-r); i <= r; i++) if (i * i + j * j <= r * r + 0.4) put(b, Math.round(x) + i, Math.round(y) + j, c);
};
const line = (b, x0, y0, x1, y1, c, r = 0) => {
  const n = Math.max(1, Math.ceil(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0))));
  for (let i = 0; i <= n; i++) {
    const x = Math.round(lerp(x0, x1, i / n)), y = Math.round(lerp(y0, y1, i / n));
    if (r) rect(b, x - r, y - r, 2 * r + 1, 2 * r + 1, c); else put(b, x, y, c);
  }
};
// Even-odd fill; color may be a function (x, y)
const poly = (b, pts, color) => {
  const ys = pts.map((p) => p[1]);
  for (let y = Math.max(0, Math.floor(Math.min(...ys))); y <= Math.min(b.h - 1, Math.ceil(Math.max(...ys))); y++) {
    const xs = [];
    for (let i = 0; i < pts.length; i++) {
      const [ax, ay] = pts[i], [bx, by] = pts[(i + 1) % pts.length];
      if ((ay <= y + 0.5) !== (by <= y + 0.5)) xs.push(ax + ((y + 0.5 - ay) / (by - ay)) * (bx - ax));
    }
    xs.sort((p, q) => p - q);
    for (let k = 0; k + 1 < xs.length; k += 2) for (let x = Math.round(xs[k]); x < Math.round(xs[k + 1]); x++) put(b, x, y, typeof color === 'function' ? color(x, y) : color);
  }
};
const inPoly = (pts, x, y) => {
  let c = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [ax, ay] = pts[i], [bx, by] = pts[j];
    if ((ay > y) !== (by > y) && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) c = !c;
  }
  return c;
};

// Smooth centre line [x, y, radius] → dense samples
const spline = (pts, step = 6) => {
  const out = [], p = (i) => pts[clamp(i, 0, pts.length - 1)];
  for (let i = 0; i < pts.length - 1; i++) for (let k = 0; k < step; k++) {
    const t = k / step;
    out.push([0, 1, 2].map((a) => {
      const [q0, q1, q2, q3] = [p(i - 1)[a], p(i)[a], p(i + 1)[a], p(i + 2)[a]];
      return 0.5 * (2 * q1 + (q2 - q0) * t + (2 * q0 - 5 * q1 + 4 * q2 - q3) * t * t + (3 * q1 - q0 - 3 * q2 + q3) * t ** 3);
    }));
  }
  out.push(pts[pts.length - 1].slice());
  return out;
};
// Body part along a centre line. shade(u, v, x, y): u = position along (0..1), v = across (-1..1).
const limb = (b, dense, shade, grow = 0) => {
  let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
  for (const [x, y, r] of dense) { x0 = Math.min(x0, x - r - grow); x1 = Math.max(x1, x + r + grow); y0 = Math.min(y0, y - r - grow); y1 = Math.max(y1, y + r + grow); }
  for (let y = Math.max(0, Math.floor(y0)); y <= Math.min(b.h - 1, Math.ceil(y1)); y++) for (let x = Math.max(0, Math.floor(x0)); x <= Math.min(b.w - 1, Math.ceil(x1)); x++) {
    let best = 9, bu = 0, bv = 0;
    for (let i = 0; i < dense.length - 1; i++) {
      const [ax, ay, ar] = dense[i], [bx, by, br] = dense[i + 1];
      const dx = bx - ax, dy = by - ay, t = clamp(((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1));
      const ex = x - ax - dx * t, ey = y - ay - dy * t, r = lerp(ar, br, t) + grow, d = Math.hypot(ex, ey) / r;
      if (d < best) { best = d; bu = (i + t) / (dense.length - 1); bv = d * Math.sign(dy * ex - dx * ey || 1); }
    }
    if (best <= 1) put(b, x, y, shade(bu, bv, x, y));
  }
};

// Post effects -----------------------------------------------------------------------------
const shiftBuf = (b, dx, dy) => {
  const s = b.d.slice();
  for (let y = 0; y < b.h; y++) for (let x = 0; x < b.w; x++) b.d[y * b.w + x] = s[clamp(y - dy, 0, b.h - 1) * b.w + clamp(x - dx, 0, b.w - 1)];
};
const tint = (b, c, a) => { if (a > 0) for (let i = 0; i < b.d.length; i++) b.d[i] = mix(b.d[i], c, a); };
// Worn tape: torn rows, scan lines and two noisy bands
const glitch = (b, f, amount = 1) => {
  const s = b.d.slice();
  for (let y = 0; y < b.h; y++) {
    const band = Math.floor(y / 5), tear = hash(band, f >> 1, 3) > 0.86 ? (hash(band, f, 4) - 0.5) * 34 : 0;
    const dx = Math.round((Math.sin(y * 0.35 + f * 1.3) * 2.2 + tear) * amount);
    const nb = Math.min(Math.abs(y - ((f * 9) % 340)), Math.abs(y - ((f * 9 + 170) % 340)));
    for (let x = 0; x < b.w; x++) {
      let c = s[y * b.w + clamp(x - dx, 0, b.w - 1)];
      if (y & 1) c = mix(c, 0x0a1420, 0.28 * amount);
      if (nb < 4 && hash(x >> 1, y, f) > 0.45) c = mix(c, 0xe8f0f0, 0.6 * amount);
      b.d[y * b.w + x] = c;
    }
  }
};

const toRGBA = (b, out = new Uint8ClampedArray(b.w * b.h * 4)) => {
  for (let i = 0; i < b.d.length; i++) { const c = b.d[i]; out[i * 4] = (c >> 16) & 255; out[i * 4 + 1] = (c >> 8) & 255; out[i * 4 + 2] = c & 255; out[i * 4 + 3] = 255; }
  return out;
};

module.exports = { W, H, makeBuf, put, get, clamp, lerp, ramp, ease, easeOut, mix, hash, noise, voronoi, dither, rect, disc, line, poly, inPoly, spline, limb, shiftBuf, tint, glitch, toRGBA };
