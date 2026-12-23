// Cut-away view of a limb with one long bone: skin, fat, muscle, bone, marrow, vessels, nerve.
// Everything is driven by a state object (crack, break, bleeding, callus, cast ...), so one drawing tells the whole story.
const R = require('./raster');
const { hash, noise, voronoi, dither, clamp, mix, ease } = R;

// World x of each layer (y runs along the limb; the fracture is at y = 0)
const LAYERS = [['skin', 0, 7], ['fat', 7, 30], ['fascia', 30, 32], ['muscle', 32, 62], ['fascia', 62, 64], ['muscle2', 64, 88], ['fascia', 88, 90],
  ['bone', 90, 146], ['fascia', 146, 148], ['muscle2', 148, 164], ['artery', 164, 178], ['vein', 178, 192], ['nerve', 192, 202], ['fascia', 202, 204], ['muscle', 204, 224], ['fat', 224, 244], ['skin', 244, 251]];
const WIDTH = 251, BL = 90, BR = 146, BC = 118, CORTEX = 13;
const DARK = [0x1f060d, 0x300a12, 0x470f18];

const PAL = {
  skin: [0xb85a52, 0xe88f7c, 0xf9b09a], fat: [0xb8691c, 0xf2b632, 0xffd65e, 0xfff0a6], fascia: [0xb9b2da, 0xe6e2f7],
  muscle: [0x4d0f22, 0x8f1f35, 0xb8323f, 0xdb5a55], muscle2: [0x35102e, 0x651c40, 0x87294e, 0xa94560],
  cortex: [0xb99a6c, 0xe3cfa2, 0xf6ead0, 0xfffaf0], marrow: [0xa83f22, 0xc8562a, 0xf39a35, 0xffc35a],
  artery: [0xa31727, 0xe8303a, 0xff5a4e, 0xff9c84], vein: [0x1b3585, 0x2f58c9, 0x4d7be6, 0x92b6ff], nerve: [0xc08a1e, 0xf0c63c, 0xffe98a],
};

const texture = (m, x, y) => {
  const p = PAL[m];
  if (m === 'skin') { const v = voronoi(x / 3.4, y / 4.2, 5); return v.wall < 0.18 ? p[0] : v.oy < 0 ? p[2] : p[1]; }
  if (m === 'fat' || m === 'marrow') {
    const s = m === 'fat' ? 7 : 8.5, v = voronoi(x / s, y / (s * 0.95), m === 'fat' ? 1 : 2);
    if (m === 'marrow' && v.id < 0.24) return hash(x, y, 9) > 0.93 ? p[1] : p[0];
    return v.wall < 0.15 ? p[0] : v.wall < 0.27 ? (m === 'fat' ? p[1] : p[1]) : v.ox + v.oy < -0.22 ? p[3] : v.ox + v.oy < 0.12 ? p[2] : m === 'fat' ? p[1] : p[2];
  }
  if (m === 'muscle' || m === 'muscle2') {
    const q = x + 1.6 * Math.sin(y * 0.05 + x * 0.15) + noise(x / 6, y / 26, 4) * 4, k = ((q % 7) + 7) % 7;
    if (k < 1.1) return p[0];
    const band = (y + Math.floor(q / 7) * 3) % 4 === 0;
    return k < 2.2 ? (band ? p[2] : p[3]) : k < 4.6 ? (band ? p[1] : p[2]) : band ? p[0] : p[1];
  }
  if (m === 'fascia') return p[noise(x, y / 9, 6) > 0.45 ? 1 : 0];
  if (m === 'cortex') {
    if (hash(x >> 1, Math.floor(y / 4), 8) > 0.955) return p[0];
    const n = noise(x * 0.9, y / 22, 9);
    return n < 0.3 ? p[1] : n < 0.72 ? p[2] : p[3];
  }
  return p[0];
};
// Baked once: every pixel of the cut-away reads from here
const TOP = -420, ROWS = 840, baked = {};
const tex = (m, x, y) => {
  const b = baked[m] || (baked[m] = new Int32Array((WIDTH + 80) * ROWS).fill(-2));
  const i = (clamp(y - TOP, 0, ROWS - 1) | 0) * (WIDTH + 80) + clamp(x + 40, 0, WIDTH + 79);
  return b[i] !== -2 ? b[i] : (b[i] = texture(m, x, y));
};

const layerAt = (x) => LAYERS.find((l) => x >= l[1] && x < l[2]);
// Edge of the broken end, one tooth pattern for both halves
const jag = (x) => Math.round(((hash(Math.floor(x / 5), 1, 21) - 0.5) * 17) + (hash(x >> 1, 2, 22) - 0.5) * 5 + (x - BC) * 0.22);

// Crack lines: value = moment (0..1) the crack reaches the pixel
const CRACKS = (() => {
  const m = new Map();
  const walk = (x, y, ang, len, t0, seed, depth) => {
    for (let i = 0; i < len; i++) {
      ang += (hash(i, seed, 31) - 0.5) * 0.9; x += Math.cos(ang); y += Math.sin(ang);
      if (x < BL || x >= BR) return;
      const t = t0 + (i / 60) * 0.8, k = `${Math.round(x)},${Math.round(y)}`;
      if (!m.has(k) || m.get(k) > t) m.set(k, t);
      if (depth && hash(i, seed, 32) > 0.94) walk(x, y, ang + (hash(i, seed, 33) > 0.5 ? 1 : -1), len * 0.45, t, seed + i * 7 + 1, depth - 1);
    }
  };
  walk(BR - 1, 6, Math.PI, 90, 0, 1, 1); walk(BR - 1, 30, Math.PI + 0.7, 45, 0.3, 2, 1); walk(BL, -16, 0.3, 42, 0.4, 3, 1); walk(BL, 24, -0.6, 34, 0.55, 8, 1); walk(BR - 1, -30, Math.PI - 0.6, 40, 0.5, 5, 1);
  return m;
})();

const FRAGS = [[[-6, -7], [5, -5], [7, 4], [-3, 8]], [[-4, -9], [4, -6], [3, 7], [-5, 5]], [[-5, -4], [4, -5], [6, 3], [-2, 5]], [[-3, -5], [4, -2], [2, 6], [-4, 3]]];
const FRAG_AT = [[-36, -9, 0.5], [37, 12, -0.6], [33, -17, 1.1], [-33, 16, -1]];

const XR = { bg: 0x04101c, soft: 0x12304a, soft2: 0x173b58, fat: 0x0c2438, bone: 0xbfe0ee, bone2: 0x93c1d8, boneHi: 0xe8f8ff, marrow: 0x4f86a8, marrow2: 0x6098b8, hole: 0x0a1c2e };

// Colour of one world pixel; -1 = outside the limb
const sample = (fx, fy, s) => {
  const xr = s.xray;
  // Swelling pushes the soft tissue outwards, the bone stays
  const bl = 1 + (s.swell || 0) * Math.exp(-((fy / 70) ** 2));
  let x = fx < BL ? BL - (BL - fx) / bl : fx > BR ? BR + (fx - BR) / bl : fx;
  if (s.wave) x += s.wave.a * Math.exp(-(((fy - s.wave.y) / 22) ** 2)) * Math.sin(fy * 0.35);
  x += 1.6 * Math.sin(fy * 0.021) * (x < BL || x > BR ? 1 : 0);
  const X = Math.round(x), Y = Math.round(fy);

  // --- bone: two halves, the lower one moves ---
  const broke = s.broke || 0, gap = s.gap || 0, a = s.rot || 0, remodel = s.remodel || 0;
  const bone = (u, v) => {
    const e = Math.min(u - BL, BR - 1 - u);
    if (e < 0) return -1;
    if (xr) return e < CORTEX ? (e < 2 || hash(u, v >> 2, 3) > 0.8 ? XR.boneHi : noise(u, v / 12, 3) > 0.5 ? XR.bone : XR.bone2) : voronoi(u / 8.5, v / 8, 2).wall < 0.2 ? XR.marrow2 : XR.marrow;
    if (!broke && s.crack && (CRACKS.get(`${u},${v}`) ?? 9) < s.crack) return DARK[1];
    if (e === 0 || e === CORTEX) return PAL.cortex[0];
    return tex(e < CORTEX ? 'cortex' : 'marrow', u, v);
  };
  const healedLine = (u, v) => Math.abs(v - jag(u)) < 1 && hash(u, v, 77) > 0.35;
  if (!broke) { const c = bone(Math.round(fx), Y); if (c >= 0) return c; } else {
    const ux = Math.round(fx - (s.upx || 0)), uv = Y;
    if (ux >= BL && ux < BR) {
      if (uv < jag(ux) - gap / 2) return uv > jag(ux) - gap / 2 - 2 && remodel < 0.5 ? (xr ? XR.boneHi : PAL.cortex[0]) : bone(ux, uv);
    }
    const dx = fx - BC - (s.dx || 0), dy = fy - (s.dy || 0), lx = Math.round(BC + dx * Math.cos(a) + dy * Math.sin(a)), ly = Math.round(-dx * Math.sin(a) + dy * Math.cos(a));
    if (lx >= BL && lx < BR && ly > jag(lx) + gap / 2) return ly < jag(lx) + gap / 2 + 2 && remodel < 0.5 ? (xr ? XR.boneHi : PAL.cortex[0]) : bone(lx, ly);
    if (s.frags) for (let i = 0; i < FRAGS.length; i++) {
      const [px, py, r] = FRAG_AT[i], k = s.frags, qx = fx - BC - px * k, qy = fy - py * k, ca = Math.cos(r * k * 1.6), sa = Math.sin(r * k * 1.6), u = qx * ca + qy * sa, v = -qx * sa + qy * ca;
      if (R.inPoly(FRAGS[i], u, v)) return xr ? (u + v < 0 ? XR.boneHi : XR.bone) : !R.inPoly(FRAGS[i], u * 1.3, v * 1.3) ? 0x7a5a3c : PAL.cortex[u + v < 0 ? 3 : 1];
    }
  }

  // --- repair tissue around the break ---
  const c = s.callus || {}, soft = c.soft || 0, hard = c.hard || 0, clot = c.clot || 0;
  const inside = fx >= BL && fx < BR, n = noise(fx / 7, fy / 7, 41);
  if (inside && broke && remodel > n * 0.9 + 0.02) return healedLine(Math.round(fx), Y) && remodel < 2 ? PAL.cortex[1] : bone(Math.round(fx), Y);
  const bulge = (28 + 17 * (c.size ?? 1) * Math.exp(-((fy / 27) ** 2)) + (n - 0.5) * 5) * (c.size === 0 ? 0 : 1);
  const inCallus = broke && Math.abs(fx - BC) < bulge && Math.abs(fy) < 50 && (Math.abs(fx - BC) > 27 ? bulge > 30 : true);
  if (inCallus && !xr) {
    const grow = 1 - Math.abs(fy) / 60, rim = Math.abs(fx - BC) > bulge - 1.6;
    if (hard * 1.25 > n * 0.8 + (1 - grow) * 0.3) { const v = voronoi(fx / 5, fy / 5.6, 51); return rim ? 0xb99a6c : v.id < 0.3 && v.wall > 0.22 ? 0x8a2f35 : v.wall < 0.2 ? 0xd9c08f : v.oy < 0 ? 0xfff6e2 : 0xf1e0bb; }
    if (soft * 1.25 > n * 0.8 + (1 - grow) * 0.3) { const v = voronoi(fx / 5.4, fy / 5.4, 52); return rim ? 0x6f7fc0 : v.wall < 0.17 ? 0x8fa3dc : Math.hypot(v.ox, v.oy) < 0.17 ? 0x5a6bb5 : v.oy < 0 ? 0xe3ecff : 0xbccbf4; }
    if (clot * 1.25 > n * 0.8 + (1 - grow) * 0.3) { const v = voronoi(fx / 4.2, fy / 4, 53); return v.wall < 0.2 ? 0x5a0c18 : Math.hypot(v.ox, v.oy) < 0.2 ? 0x8f1522 : v.oy < 0 ? 0xe0424a : 0xb8222e; }
  }

  // --- torn cavity ---
  const T = s.tear || 0;
  if (T) {
    const d = Math.hypot((fx - BC) * 0.92, fy * 0.8) + (noise(fx / 5, fy / 9, 61) - 0.5) * 20 + (hash(X, Y, 62) - 0.5) * 3;
    if (d < T) {
      if (xr) return XR.hole;
      const level = 60 - (s.bleed || 0) * 120;
      if (s.bleed && fy > level + 3 * Math.sin(fx * 0.3 + (s.f || 0) * 0.3)) return hash(X >> 1, Y >> 1, 63) > 0.93 ? 0xf0524e : dither(X, Y, 0.35) ? 0xa81522 : 0xc71f2c;
      return d > T - 4 ? 0x7a1a24 : DARK[hash(X >> 1, Y >> 2, 64) > 0.8 ? 1 : 0];
    }
  }
  if (inside && broke) return xr ? XR.hole : DARK[0];

  // --- plaster around the limb ---
  if (s.cast) {
    const o = X < 0 ? -X : X >= WIDTH ? X - WIDTH + 1 : 0;
    if (o > 0 && o <= 7) return hash(X, Y, 71) > 0.72 ? 0xcfd8ea : noise(X / 3, Y / 3, 72) > 0.5 ? 0xf4f7ff : 0xe3e9f6;
    if (o > 7 && o <= 28) return o === 8 || o === 28 ? 0x6b7896 : (Y + X) % 6 === 0 || (Y - X + 6000) % 6 === 0 ? 0xc3cddd : dither(X, Y, clamp((o - 14) / 26)) ? 0xdbe3ee : 0xfafcff;
  }
  const l = layerAt(X);
  if (!l) return -1;
  const m = l[0] === 'bone' ? 'fascia' : l[0]; // rounding at the bone edge
  if (X === 0 || X === WIDTH - 1) return xr ? XR.fat : 0x7c342f;
  if (xr) return m === 'fat' || m === 'skin' ? XR.fat : noise(X / 5, Y / 60, 6) > 0.5 ? XR.soft : XR.soft2;
  if (m === 'artery' || m === 'vein' || m === 'nerve') {
    const e = Math.min(X - l[1], l[2] - 1 - X), p = PAL[m];
    if (e === 0) return p[0];
    if (m === 'nerve') return (X - l[1]) % 3 === 0 ? p[0] : hash(X, Y >> 3, 12) > 0.6 ? p[2] : p[1];
    if (e === 1) return p[X - l[1] < 5 ? 3 : 1];
    const flow = Y + (m === 'artery' ? -1 : 1) * Math.round((s.f || 0) * (s.flow ?? 1.4));
    const h = hash((X - l[1]) >> 1, Math.floor(flow / 4), m === 'artery' ? 14 : 15);
    return h > 0.8 ? p[3] : h > 0.45 ? p[2] : p[1];
  }
  return tex(m, X, Y);
};

// Backgrounds seen beside the limb
const BACK = {
  dark: (x, y) => { const v = voronoi((x + 90) / 46, y / 46, 81), d = Math.hypot(v.ox, v.oy); return d < 0.27 ? (dither(x, y, 0.5) ? 0x1a5a50 : 0x164c46) : dither(x, y, clamp(y / 640)) ? 0x0c2f30 : 0x103c39; },
  tile: (x, y) => { const u = ((x % 26) + 26) % 26, v = ((y % 26) + 26) % 26; return u === 0 || v === 0 ? 0x7dbcc0 : u === 1 || v === 1 ? 0xe6fbfa : dither(x, y, (u + v) / 90) ? 0x9fd6d6 : 0xb9e6e4; },
  warm: (x, y) => { const v = voronoi((x + 60) / 40, y / 40, 82), d = Math.hypot(v.ox, v.oy); return d < 0.3 ? (dither(x, y, 0.4) ? 0xffcf9c : 0xffbf8e) : dither(x, y, clamp(y / 400)) ? 0xe88377 : 0xf59c82; },
  xray: (x, y) => (dither(x, y, 0.2) ? 0x061626 : XR.bg),
};

// cam: x, y = world point at the screen centre, z = zoom. region limits drawing to a screen band [y0, y1).
// post(colour, worldX, worldY) may repaint a pixel (wounds, burns, venom).
const drawSection = (b, s, cam, region = [0, b.h], post = null) => {
  const back = BACK[s.xray ? 'xray' : s.back || 'dark'];
  for (let y = region[0]; y < region[1]; y++) for (let x = 0; x < b.w; x++) {
    const wx = cam.x + (x - b.w / 2) / cam.z, wy = cam.y + (y - b.h / 2) / cam.z;
    let c = sample(wx, wy, s);
    if (post) c = post(c, wx, wy);
    b.d[y * b.w + x] = c >= 0 ? c : back(Math.round(x + cam.x * 0.5), Math.round(y + cam.y * 0.5));
  }
};
const toScreen = (cam, wx, wy) => [Math.round((wx - cam.x) * cam.z + R.W / 2), Math.round((wy - cam.y) * cam.z + R.H / 2)];

module.exports = { drawSection, toScreen, sample, WIDTH, BL, BR, BC, mix, ease };
