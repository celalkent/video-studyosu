// Heart sets of the anatomy world. Front views: the patient's right side is on the viewer's left.
const K = require('./flesh');
const { W, H, put, clamp, lerp, ramp, ease, easeOut, mix, hash, noise, voronoi, dither, disc, line, spline, INK, TAU, closed, about, flesh, tube, vein, along, glow, cavity, cellDot, RED, BLUE } = K;

const MUSCLE = [0x4a0f1c, 0x74182a, 0xa32a36, 0xcb4644, 0xe87062, 0xffa78e], ATRIUM = [0x43101f, 0x6a1a2e, 0x8e2c3e, 0xb24a50, 0xd47468, 0xf0a48e];
const ART = [0x5a0c18, 0x8e1826, 0xc22c34, 0xe84f4a, 0xff8a78, 0xffc4b0], VEN = [0x161c58, 0x243488, 0x3a55bc, 0x5c80e2, 0x90b2fa, 0xcfe0ff], FAT = [0xa8681c, 0xd89a34, 0xf4c65a, 0xffe89c];

// One beat: atria squeeze first, then the ventricles; the rest is filling
const cycle = (f, bpm) => { const t = (f / 30) * (bpm / 60), q = t - Math.floor(t), hump = (a, z) => (q > a && q < z ? Math.sin(((q - a) / (z - a)) * Math.PI) : 0); return { n: Math.floor(t), q, atria: hump(0, 0.18), vent: hump(0.16, 0.52), sys: clamp((q - 0.18) / 0.3), dia: q < 0.16 ? 0.72 + q * 1.75 : clamp((q - 0.52) / 0.48) * 0.72, ejecting: q >= 0.18 && q < 0.5 }; };
const beats = (n, bpm) => { const out = []; for (let t = 0.17 * (60 / bpm); t < n; t += 60 / bpm) out.push([t, 'kalp']); return out; };

// --- outside ------------------------------------------------------------------------------------------
const OUT = [[58, 130], [43, 142], [37, 164], [41, 190], [56, 212], [82, 230], [106, 243], [124, 247], [137, 238], [148, 214], [151, 188], [144, 162], [132, 145], [114, 134], [92, 132], [72, 128]];
const RA = [[50, 128], [64, 128], [74, 138], [72, 156], [64, 178], [57, 197], [46, 192], [38, 172], [39, 146]];
const LAD = [[113, 142, 2.2], [117, 164, 2], [123, 190, 1.8], [128, 216, 1.5], [128, 236, 1]], RCA = [[76, 146, 2.2], [71, 166, 2.1], [62, 188, 1.9], [58, 202, 1.6], [70, 216, 1.4], [92, 230, 1]];
const DIAG = [[[117, 164, 1.5], [130, 176, 1.2], [140, 194, 0.8], [143, 210, 0.6]], [[122, 186, 1.4], [134, 202, 1], [138, 220, 0.6]], [[116, 158, 1.2], [104, 170, 1], [98, 184, 0.6]], [[125, 200, 1.1], [112, 208, 0.9], [104, 220, 0.6]], [[69, 172, 1.3], [84, 184, 1], [92, 200, 0.6]], [[62, 190, 1.2], [78, 202, 0.9], [88, 214, 0.6]], [[130, 176, 0.9], [130, 190, 0.6]]];
// bad: 0..1 how much of the front wall starves (heart attack)
const outside = (b, f, c, { bad = 0, plug = 0, k = 1, dx = 0, dy = 0 } = {}) => {
  const cx = 96, cy = 176, v = c.vent, a = c.atria, twist = -0.045 * v;
  const T = (x, y, s = 1) => { const m = 1 - 0.075 * v * s * ramp(y, 132, 190), q = K.rot((x - cx) * m, (y - cy) * (1 - 0.055 * v * s), twist * ramp(y, 140, 230)); return [cx + q[0] * k + dx, cy + q[1] * k + dy - v * 1.5]; }, P = (pts) => pts.map(([x, y, r]) => (r === undefined ? T(x, y) : [...T(x, y), r * k]));
  const pump = 1 + 0.12 * v;
  // Behind: great veins, lung veins, descending arch
  tube(b, P([[57, 76, 9.5], [56, 104, 9.5], [57, 138, 10]]), VEN); tube(b, P([[58, 200, 9], [59, 220, 9], [58, 242, 8.5]]), VEN);
  for (const [y0, y1] of [[139, 131], [151, 149]]) { tube(b, P([[132, y0 + 4, 5], [148, y0, 5], [166, y1, 5]]), ART); }
  const arch = P([[86, 150, 11.5 * pump], [82, 122, 11.5 * pump], [84, 100, 11 * pump], [98, 87, 10.5 * pump], [115, 91, 10 * pump], [124, 106, 9.5]]);
  for (const [x, e] of [[86, 79], [98, 95], [109, 113]]) tube(b, P([[x, 92, 4.4], [e, 78, 4], [e + (e - 95) * 0.25, 66, 3.8]]), ART);
  tube(b, arch, ART, { tex: (q, u, w, x, y) => (hash(x >> 1, y, 4) > 0.985 ? 0xffc4b0 : q) });
  // Pulmonary trunk in front of the aorta
  tube(b, P([[120, 118, 7], [138, 112, 6.8], [156, 116, 6]]), VEN); tube(b, P([[101, 154, 12.5 * pump], [105, 134, 12 * pump], [114, 119, 10.5 * pump], [126, 114, 7.5]]), VEN);
  // Muscle
  const groove = (y) => 113 + (y - 142) * 0.155 + 4 * Math.sin((y - 142) / 34);
  const fibre = (x, y) => noise((x + y * 0.55) / 3.1, (y - x * 0.75) / 17, 21);
  const inv = (x, y) => [cx + (x - cx - dx) / k, cy + (y - cy - dy) / k];
  flesh(b, closed(P(OUT)), MUSCLE, { puff: 38 * k, gain: 1.08, bump: (x, y) => (fibre(...inv(x, y)) - 0.5) * 1.1, tex: (q, X, Y, d, l) => {
    const [x, y] = inv(X, Y), n = fibre(x, y), g = x - groove(y); let o = q; if (n > 0.71 && l > 0.3) o = mix(o, 0xffb8a0, 0.32); else if (n < 0.27) o = mix(o, 0x4a0f1c, 0.35);
    if (g > 0) o = mix(o, 0x8a1c30, 0.16);
    if (bad > 0) { const e = Math.hypot((x - 121) / 30, (y - 210) / 40) + (noise(x / 7, y / 7, 5) - 0.5) * 0.5; if (e < bad) o = mix(o, e < bad - 0.16 ? 0x54486c : 0x7a3a5e, 0.72); }
    const fat = Math.min(Math.abs(g) - 3.2 + 5 * noise(x / 6, y / 6, 8) - (y < 160 ? (160 - y) * 0.16 : 0), Math.abs(Math.hypot((x - 104) / 1.6, y - 137)) - 6 - 4 * noise(x / 5, y / 5, 9)); if (fat < 0.6) o = K.tone(FAT, l * 0.75 + noise(x / 3, y / 3, 11) * 0.4, X, Y);
    return o; } });
  // Right atrium with its frilled auricle, and the tip of the left auricle
  const sq = (pts, X, Y) => about(pts, X, Y, 1 - 0.09 * a), auricle = (pts, X, Y) => flesh(b, closed(P(sq(pts, X, Y))), ATRIUM, { puff: 9 * k, bump: (x, y) => 0.75 * Math.sin((x * 0.8 + y * 0.35) * 0.95 / k), tex: (q, x, y, d) => (d < 1.6 && hash(x, y, 3) > 0.5 ? 0xf0a48e : q) });
  flesh(b, closed(P(sq(RA, 56, 162))), ATRIUM, { puff: 20 * k, tex: (q, x, y, d, l) => (noise((x - y) / 9, (x + y) / 2.6, 13) > 0.68 ? mix(q, l > 0.5 ? 0xffc4b0 : 0x43101f, 0.28) : q) });
  auricle([[66, 126], [78, 127], [88, 134], [86, 143], [76, 146], [68, 140]], 76, 136); auricle([[122, 132], [134, 130], [144, 137], [143, 148], [132, 150], [123, 143]], 133, 140);
  // Coronary vessels: vein beside each artery
  vein(b, P([[118, 146, 1.4], [122, 170, 1.4], [128, 194, 1.2], [132, 220, 0.8]]), 0x5c80e2, 0x1c2c7a); vein(b, P([[66, 200, 1.2], [84, 220, 1.1], [104, 234, 0.8]]), 0x5c80e2, 0x1c2c7a);
  const starve = (pts, on) => vein(b, P(pts), on && bad > 0.15 ? 0x8a5a68 : 0xf05048, 0x5a0c18); DIAG.forEach((d, i) => starve(d, i !== 2 && i < 4)); vein(b, P(RCA), 0xf05048, 0x5a0c18); starve(LAD.slice(0, 2), false); starve(LAD.slice(1), true);
  if (plug > 0) { const q = T(118, 170); disc(b, q[0], q[1], 4.4 * plug * k, 0x2a0610); disc(b, q[0], q[1], 3 * plug * k, 0x7a1020); }
  // Wet highlights
  for (const [x, y, s] of [[78, 158, 5], [96, 168, 3], [52, 150, 3], [136, 178, 3]]) { const q = T(x, y); for (let i = 0; i < s * 2; i++) for (let j = 0; j < 2; j++) put(b, q[0] + i - j * 2, q[1] + j + i * -0.35, 0xffe4da); }
  return { kalp: T(90, 190), aort: P([[97, 88]])[0], koroner: T(121, 178), kulakcik: T(52, 160), karincik: T(94, 200), uc: T(127, 238), toplardamar: T(57, 100), akciger_atar: T(107, 132) };
};

// --- four chambers ----------------------------------------------------------------------------------------
const S_OUT = [[48, 122], [32, 138], [26, 164], [33, 190], [50, 212], [78, 232], [104, 248], [122, 248], [143, 228], [158, 198], [161, 168], [153, 142], [138, 127], [114, 122], [90, 126], [68, 119]];
const CH = { ra: [[50, 131], [39, 144], [35, 163], [40, 179], [56, 183], [73, 178], [77, 160], [73, 142], [62, 131]], rv: [[43, 189], [57, 186], [76, 184], [86, 190], [95, 208], [103, 229], [106, 240], [92, 234], [68, 218], [51, 204]], la: [[118, 134], [134, 134], [147, 145], [151, 160], [144, 172], [128, 175], [116, 170], [112, 156], [112, 142]], lv: [[115, 183], [128, 180], [140, 184], [144, 197], [139, 214], [128, 230], [119, 235], [113, 222], [109, 204], [110, 191]] };
const WALL = [0x5a1220, 0x86202e, 0xb23a40, 0xd45e58, 0xee8a78, 0xffb8a0];
const blood = (red, deep = 0) => (x, y, d, f) => { const n = noise(x / 9 + f * 0.05, y / 9 - f * 0.03, 7), p = red ? [0x6a0c1c, 0x98162a, 0xc42a38, 0xe6504e] : [0x161c58, 0x24348a, 0x3450b4, 0x5478da]; return K.tone(p, n * 0.62 + clamp(1 - d / 9) * 0.22 - deep, x, y); };
const section = (b, f, c, { dim = 0, defect = '' } = {}) => {
  const v = c.vent, a = c.atria, open = c.ejecting ? 1 : 0, av = clamp(c.q < 0.17 ? 1 : c.q < 0.52 ? 0 : (c.q - 0.52) * 9), leak = defect === 'kacak' ? 0.45 : 0;
  const lv = about(CH.lv, 126, 205, 1 - 0.36 * v, 1 - 0.2 * v), rv = about(CH.rv, 78, 208, 1 - 0.13 * v, 1 - 0.3 * v, 0, -2 * v), ra = about(CH.ra, 55, 157, 1 - 0.16 * a + 0.05 * v), la = about(CH.la, 131, 154, 1 - 0.16 * a + 0.05 * v), out = about(S_OUT, 95, 185, 1 - 0.028 * v);
  const RB = blood(false), LB = blood(true), pipe = (pts, pal, wall, inside) => { tube(b, pts, wall); tube(b, pts.map(([x, y, r]) => [x, y, r - 3]), pal, { ink: mix(pal[0], INK, 0.4), tex: (q, u, w, x, y) => inside(x, y, 6, f) }); };
  // Vessels behind
  pipe([[54, 72, 11], [53, 104, 11], [54, 140, 11.5]], VEN, VEN, RB); pipe([[52, 176, 10], [46, 206, 10], [44, 250, 10]], VEN, VEN, RB);
  for (const [y0, y1] of [[143, 133], [159, 158]]) pipe([[140, y0, 7], [158, y0 - 2, 7], [182, y1, 7]], ART, ART, LB);
  flesh(b, closed(out), WALL, { puff: 13, tex: (q, x, y, d, l) => { const n = noise((x + y * 0.4) / 3, (y - x * 0.5) / 13, 21); return d < 2.6 ? K.tone(FAT, 0.35 + n * 0.5, x, y) : n > 0.7 ? mix(q, 0xffd0bc, 0.4) : n < 0.28 ? mix(q, 0x5a1220, 0.4) : l > 0.7 ? q : q; } });
  // Aorta behind, pulmonary trunk in front: they cross above the heart
  const pu = 1 + 0.1 * v; pipe([[116, 196, 10], [110, 172, 11 * pu], [97, 146, 12 * pu], [88, 116, 12.5 * pu], [92, 92, 12 * pu], [108, 80, 11.5 * pu], [126, 86, 11], [134, 104, 10.5]], ART, ART, LB);
  for (const [x, e] of [[92, 84], [105, 104], [117, 122]]) pipe([[x, 86, 5.2], [e, 70, 5], [e, 56, 5]], ART, ART, LB);
  const room = (pts, fn, F) => flesh(b, closed(pts), [0, 0], { puff: 6, ink: 0x4a0c18, F, tex: (q, x, y, d) => (d < 1.7 ? 0xf6a898 : fn(x, y, d, f)) });
  room(ra, RB); room(la, LB); room(rv, RB); room(lv, LB);
  // Openings between the chambers
  const gate = (x0, x1, y0, y1, fn) => { for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) put(b, x, y, fn(x, y, 5, f)); };
  gate(49, 69, 178, 191, RB); gate(118, 138, 171, 185, LB);
  // Outflow of the left ventricle joins the aorta behind the trunk
  K.tube(b, [[118, 200, 5], [113, 184, 6.5], [109, 170, 7.5]], ART, { ink: -1, tex: (q, u, w, x, y) => LB(x, y, 6, f) });
  pipe([[84, 206, 9], [90, 186, 10.5], [100, 160, 11.5 * pu], [104, 136, 12 * pu], [112, 119, 11.5 * pu], [128, 110, 9], [150, 112, 8]], VEN, VEN, RB); K.tube(b, [[82, 212, 5], [85, 202, 7], [89, 190, 7.5]], VEN, { ink: -1, tex: (q, u, w, x, y) => RB(x, y, 6, f) });
  // Muscle beams and papillary muscles
  const pap = (x, y, X, Y) => tube(b, [[x, y, 4], [lerp(x, X, 0.6), lerp(y, Y, 0.6), 3.2], [X, Y, 1.8]], WALL); const lift = -5 * v; pap(66, 215, 62, 205 + lift); pap(118, 233, 121, 214 + lift); pap(138, 214, 134, 206 + lift);
  // Leaflets with their cords
  const leaf = (x0, x1, y, o, papL, papR) => { const mid = (x0 + x1) / 2, gap = lerp(leak * 5, (x1 - x0) * 0.36, o), drop = lerp(4.5, 13, o), tips = [[mid - gap, y + drop], [mid + gap, y + drop]]; [[x0, papL], [x1, papR]].forEach(([x, p], i) => { const t = tips[i]; for (const e of [0.55, 1]) line(b, lerp(x, t[0], e), lerp(y, t[1], e), p[0], p[1], 0xf4dcc0); for (const [o1, col] of [[1, INK], [0, 0xffeed8]]) { const s = spline([[x, y, 1], [lerp(x, t[0], 0.55), y + drop * (0.75 - 0.35 * o) - (1 - o) * 1.5, 1], [t[0], t[1], 1]], 6); for (const q of s) if (o1) disc(b, q[0], q[1], 1.9, col); else disc(b, q[0], q[1], 0.9, col); } }); return tips; };
  leaf(48, 71, 183, av, [62, 205 + lift], [66, 206 + lift]); leaf(117, 139, 177, av, [121, 214 + lift], [134, 206 + lift]);
  const semi = (x, y, r, ang) => { const D = (u, w) => { const q = K.rot(u, w, ang); return [x + q[0], y + q[1]]; }; for (const s of [-1, 1]) for (const [w, col] of [[1, INK], [0, 0xffeed8]]) { const p = [D(s * r, 2), D(s * r * lerp(0.55, 0.86, open), lerp(3, -4, open)), D(s * lerp(0.3, r * 0.7, open), lerp(-2, -8, open))]; line(b, ...p[0], ...p[1], col, w); line(b, ...p[1], ...p[2], col, w); } };
  semi(98, 164, 9, 0.32); semi(107, 166, 0, 0);
  // Cells ride one leg of the trip per phase, so nothing crosses a shut valve
  const R1 = [[54, 72], [53, 110], [54, 150], [56, 168]], R2 = [[56, 164], [60, 184], [66, 200], [78, 212]], R3 = [[76, 210], [86, 200], [92, 182], [103, 145], [112, 120], [130, 111], [147, 112]], L1 = [[186, 132], [158, 141], [142, 144], [134, 154]], L2 = [[134, 154], [128, 178], [126, 198], [124, 214]], L3 = [[122, 212], [114, 190], [108, 168], [95, 140], [88, 112], [94, 90], [108, 81], [126, 88], [134, 110]];
  const go = (path, p, n, pal, seed, spread) => { for (let i = 0; i < n; i++) { const o = hash(i, seed, 1) * 0.34, q = clamp((p * 1.34 - o)); if (q <= 0.01 || q >= 0.995) continue; const [x, y] = along(path, ease(q)); cellDot(b, x + (hash(i, seed, 2) - 0.5) * spread, y + (hash(i, seed, 3) - 0.5) * spread, 2.1, pal); } }, rest = (pts, n, pal, seed, sc) => { for (let i = 0; i < n; i++) cellDot(b, pts[0] + (hash(i, seed, 4) - 0.5) * sc + 2 * Math.sin(f * 0.13 + i * 2), pts[1] + (hash(i, seed, 5) - 0.5) * sc + 2 * Math.cos(f * 0.11 + i), 1.8, pal); };
  const sys = c.q >= 0.18 && c.q < 0.52; if (sys) { const p = clamp((c.q - 0.18) / 0.34); go(R1, p, 12, BLUE, 1, 8); go(L1, p, 12, RED, 2, 5); go(R3, p, 20, BLUE, 3, 7); go(L3, p, 20, RED, 4, 7); if (leak) go([[126, 204], [127, 178], [130, 158]], p, 9, RED, 5, 4); } else { const p = c.q < 0.18 ? 0.75 + (c.q / 0.18) * 0.25 : clamp((c.q - 0.52) / 0.48) * 0.75; go(R2, p, 16, BLUE, 6, 12); go(L2, p, 16, RED, 7, 11); }
  rest([55, 155], sys ? 5 : 3, BLUE, 8, 20); rest([132, 153], sys ? 5 : 3, RED, 9, 18); if (!sys) { rest([72, 206], 5, BLUE, 10, 18); rest([125, 206], 5, RED, 11, 14); }
  if (dim) K.each(b, (x, y) => mix(b.d[y * W + x], 0x0a0a1e, dim));
  return { sag_kulakcik: [55, 150], sag_karincik: [74, 210], sol_kulakcik: [134, 146], sol_karincik: [126, 204], trikuspit: [60, 190], mitral: [128, 184], aort: [89, 118], akciger_atar: [104, 134], duvar: [151, 200], bolme: [101, 208] };
};

// ECG: height for a phase 0..1 of the beat (P, QRS, T)
const ecg = (q) => { const g = (m, s, h) => h * Math.exp(-(((q - m) / s) ** 2)); return g(0.07, 0.028, 0.16) - g(0.155, 0.009, 0.14) + g(0.175, 0.011, 1) - g(0.2, 0.011, 0.3) + g(0.4, 0.045, 0.27); };
const monitor = (b, f, y0, h, raw) => {
  const val = (F) => { let m = raw(F); for (let k = -3; k < 4; k++) { const v = raw(F + k / 12); if (Math.abs(v) > Math.abs(m)) m = v; } return m; };
  for (let y = y0; y < y0 + h; y++) for (let x = 6; x < W - 6; x++) { const e = x === 6 || x === W - 7 || y === y0 || y === y0 + h - 1; put(b, x, y, e ? 0x5a6a80 : (x - 6) % 12 === 0 || (y - y0) % 12 === 0 ? 0x0f3a34 : 0x07181c); } const head = 8 + ((f * 2) % (W - 18)); let py = null; for (let i = 0; i < W - 22; i++) { const x = head - i, X = x < 8 ? x + W - 18 : x, y = Math.round(y0 + h * 0.66 - val(f - i / 2) * h * 0.52); if (py !== null && Math.abs(X - (x + 1 < 8 ? x + 1 + W - 18 : x + 1)) < 3) line(b, X, y, X, clamp(py, y - 30, y + 30), i < 14 ? 0xd8ffe4 : i < 90 ? 0x5af08a : 0x2a9a5a); py = y; } disc(b, head, y0 + h * 0.66 - val(f) * h * 0.52, 1.6, 0xffffff); };

// --- coronary artery, opened lengthwise -----------------------------------------------------------------------
const artery = (b, f, n, p) => {
  const t = f / n, S = p.asama, plaque = S === 'temiz' ? 0 : S === 'plak' ? 0.15 + 0.6 * ease(ramp(t, 0.05, 0.9)) : S === 'stent' ? lerp(0.8, 0.22, ease(ramp(t, 0.42, 0.72))) : 0.78, clot = S === 'pihti' ? ease(ramp(t, 0.25, 0.8)) : S === 'stent' ? 1 - ramp(t, 0.3, 0.5) : 0, pulse = Math.sin(f * 0.24) ** 8 * 1.5, X0 = 92, cy = 172, bell = (x, w = 40) => Math.exp(-(((x - X0) / w) ** 2));
  const top = (x) => cy - 42 - pulse + 34 * plaque * bell(x, 34) * 0.72, bot = (x) => cy + 42 + pulse - 62 * plaque * bell(x), flow = clamp(1 - clot * 1.05), dead = S === 'pihti' ? ramp(t, 0.5, 1) : S === 'stent' ? 1 - ramp(t, 0.6, 0.9) : 0;
  K.each(b, (x, y) => { const T0 = top(x), B0 = bot(x), wob = 2 * Math.sin(x * 0.07);
    const base = y < cy ? cy - 44 - pulse : cy + 44 + pulse, d = y < cy ? base - y : y - base; // px outside the clean lumen
    if (y > T0 && y < B0) { const e = Math.min(y - T0, B0 - y); return K.tone([0x3a0612, 0x5c0c1c, 0x7c1626, 0x9a2432], 0.25 + noise(x / 14 - f * 0.12 * flow, y / 8, 4) * 0.6 + (e < 3 ? 0.3 : 0), x, y); }
    if (d < 0) { const e = Math.min(Math.abs(y - T0), Math.abs(y - B0)); if (e < 3) return e < 1 ? 0xffe4cc : 0xe89a86; const v = voronoi(x / 7, y / 6, 12); return v.wall < 0.1 ? 0xb87a28 : Math.hypot(v.ox, v.oy) < 0.2 ? 0xfff6c8 : v.oy < 0 ? 0xffe28a : hash(Math.floor(x / 5), Math.floor(y / 5), 3) > 0.86 ? 0xf4f0e4 : 0xe8b848; }
    if (d < 3) return d < 1 ? 0xffd8c4 : 0xe8907e; if (d < 5) return 0xfff0dc;
    if (d < 24) { const r = Math.floor(d / 4.6), v = (x + r * 13 + wob * 3) % 26; return d % 4.6 < 0.9 ? 0x7a1c2c : Math.abs(v - 13) < 3.5 && Math.abs((d % 4.6) - 2.6) < 1.1 ? 0x8a2a4a : noise(x / 9, d, 5) > 0.6 ? 0xe07064 : 0xc84a4a; }
    if (d < 27) return 0xfff0dc; if (d < 44) { const v = voronoi(x / 9 + 5, y / 9, 8); return v.wall < 0.1 ? 0xa8681c : v.oy < -0.1 ? 0xffe89c : v.ox > 0.2 ? 0xd89a34 : 0xf4c65a; }
    if (d < 45.5) return INK; const m = noise((x + y * 0.3) / 12, y / 2.4, 6), live = m > 0.66 ? 0xd45e58 : m > 0.36 ? 0xa32a36 : 0x74182a; return dead > 0 && x + 30 * noise(y / 12, 2, 3) > 200 - dead * 120 ? mix(live, m > 0.6 ? 0x8a80a0 : 0x4a4060, 0.75) : live; });
  for (let i = 0; i < 44; i++) { const sp = 2.6 * (0.7 + hash(i, 1, 3) * 0.6), q = (hash(i, 2, 3) * 240 + (S === 'pihti' ? sp * (f - clot * f * 0.0) : sp * f)) % 240 - 30; if (clot > 0.55 && q > X0 - 12 - hash(i, 7, 3) * 34 && q < 176) continue; const Ty = top(q) + 6, By = bot(q) - 6, y = By - Ty < 4 ? (Ty + By) / 2 : lerp(Ty, By, hash(i, 3, 3)), a = f * 0.09 + i, r = 5.2, sq = 0.45 + 0.55 * Math.abs(Math.cos(a)); for (let j = -r; j <= r; j++) for (let k = -r; k <= r; k++) { const d = Math.hypot(k, j / sq) / r; if (d <= 1.08) put(b, q + k, y + j, d > 0.94 ? 0x5a0c18 : d > 0.72 ? 0xff7a6a : d < 0.36 ? 0xa01a28 : j < 0 ? 0xf0504a : 0xcc2c36); } }
  if (clot > 0) { const x = X0 + 2, T0 = top(x), B0 = bot(x), r = (B0 - T0) / 2 + 12; for (let j = -r - 8; j <= r + 8; j++) for (let i = -46; i <= 36; i++) { const e = Math.hypot((i + 5) / (38 * clot), j / r) + (noise((i + 40) / 6, (j + 40) / 6, 9) - 0.5) * 0.45, X = x + i, Y = (T0 + B0) / 2 + j; if (e < 1 && Y > top(X) - 1 && Y < bot(X) + 1) { const v = voronoi((i + 60) / 5, (j + 60) / 5, 4); put(b, X, Y, v.wall < 0.12 ? 0x2a0610 : v.oy < -0.1 ? 0xb83040 : 0x7a1424); } } for (let i = 0; i < 15 * clot; i++) { const a = hash(i, 1, 6) * TAU, q = [x - 6 + (hash(i, 2, 6) - 0.5) * 44, (T0 + B0) / 2 + (hash(i, 3, 6) - 0.5) * r], e = [q[0] + Math.cos(a) * 9, q[1] + Math.sin(a) * 6]; if (e[1] > top(e[0]) && e[1] < bot(e[0]) && q[1] > top(q[0]) && q[1] < bot(q[0])) line(b, ...q, ...e, 0xe8c890); } }
  if (S === 'stent' && t > 0.12) { const o = ease(ramp(t, 0.42, 0.72)), x0 = lerp(-90, 42, easeOut(ramp(t, 0.12, 0.36))), R1 = (x) => lerp(6, (bot(x) - top(x)) / 2 - 1, o), mid = (x) => lerp(cy - 6, (top(x) + bot(x)) / 2, 1); if (t < 0.85) { const bal = ramp(t, 0.42, 0.7) * (1 - ramp(t, 0.76, 0.85)); K.tube(b, [[-10, mid(0), 1.6], [x0 + 50, mid(x0 + 50), 1.6]], [0x3a5a8a, 0x9ac8f0]); if (bal > 0.02) K.tube(b, [[x0 + 4, mid(x0), 3], [x0 + 20, mid(x0 + 20), 3 + bal * (R1(x0 + 20) - 5)], [x0 + 50, mid(x0 + 50), 3 + bal * (R1(x0 + 50) - 5)], [x0 + 80, mid(x0 + 80), 3 + bal * (R1(x0 + 80) - 5)], [x0 + 96, mid(x0 + 96), 3]], [0x3a6aa0, 0x6aa4d8, 0xa8d8f8, 0xe8faff]); } for (let i = 0; i < 100; i++) for (const ph of [0, 1]) { const at = (q) => mid(x0 + q) + Math.sin(q * 0.26 + ph * Math.PI) * R1(x0 + q), front = Math.cos(i * 0.26 + ph * Math.PI) > 0; line(b, x0 + i + 1, at(i) + 1, x0 + i + 2, at(i + 1) + 1, 0x2a3448); line(b, x0 + i, at(i), x0 + i + 1, at(i + 1), front ? 0xf4f8ff : 0x8c9ab4); if (front) line(b, x0 + i + 1, at(i), x0 + i + 2, at(i + 1), 0xc4d0e4); } }
  return { damar: [30, cy], plak: [X0, bot(X0) + 10], pihti: [X0, (top(X0) + bot(X0)) / 2], duvar: [150, cy + 58], kas: [150, cy + 100] };
};

const B = { hiz: [40, 180] };
const SCENES = {
  kalp_dis: { sn: 2.2, d: 'KALP dıştan, damarlarıyla, atarken (sağ/sol hastaya göre). hiz: dakikadaki atım; durum: saglam | kriz (ön damar tıkanır, kas morarır) | iyilesme (renk geri gelir).', p: { ...B, durum: ['saglam', 'kriz', 'iyilesme'] }, hedef: ['kalp', 'aort', 'koroner', 'kulakcik', 'karincik', 'uc', 'toplardamar', 'akciger_atar'], cue: (n, p) => [...(p.durum === 'kriz' ? [[0.2 * n, 'uyari'], [0.55 * n, 'derin']] : p.durum === 'iyilesme' ? [[0.3 * n, 'parilti']] : []), ...beats(n, p.hiz)], draw(b, f, n, p) { cavity(b, f); const t = f / n, bad = p.durum === 'kriz' ? ease(ramp(t, 0.22, 0.95)) : p.durum === 'iyilesme' ? 1 - ease(ramp(t, 0.12, 0.8)) : 0, c = cycle(f, p.hiz); if (p.durum === 'kriz') { c.vent *= 1 - 0.55 * bad; } const a = outside(b, f, c, { bad, plug: p.durum === 'kriz' ? ramp(t, 0.12, 0.25) : 0 }); if (p.durum === 'kriz') K.shake(b, f, 2.5 * ramp(t, 0.18, 0.24) * (1 - ramp(t, 0.24, 0.5))); if (p.durum === 'iyilesme' && t > 0.5) K.sparks(b, f, 12, 4); return a; } },
  kalp_kesit: { sn: 3, d: 'KALBİN İÇİ: dört odacık, kapaklar açılıp kapanır, kirli kan (mavi) sağdan akciğere, temiz kan (kırmızı) soldan vücuda gider. hiz: 30-120 (ağır çekim için 30); durum: saglam | kapak_kacagi (mitral kapak kan kaçırır).', p: { hiz: [30, 120], durum: ['saglam', 'kapak_kacagi'] }, hedef: ['sag_kulakcik', 'sag_karincik', 'sol_kulakcik', 'sol_karincik', 'trikuspit', 'mitral', 'aort', 'akciger_atar', 'duvar', 'bolme'], cue: (n, p) => beats(n, p.hiz), draw(b, f, n, p) { cavity(b, f); return section(b, f, cycle(f, p.hiz), { defect: p.durum === 'kapak_kacagi' ? 'kacak' : '' }); } },
  kalp_elektrik: { sn: 3, etiketY: 238, d: 'Kalbin elektrik ağı: uyarı sağ kulakçıktaki sinüs düğümünden doğar, karıncıklara yayılır; altta EKG çizgisi. ritim: normal | hizli | durus (düz çizgi) | sok (elektroşokla ritim geri gelir).', p: { ritim: ['normal', 'hizli', 'durus', 'sok'] }, hedef: ['sinus', 'av_dugum', 'dallar', 'ekg'], cue: (n, p) => (p.ritim === 'durus' ? [[0, 'duz_cizgi']] : p.ritim === 'sok' ? [[0, 'yukselen'], [0.36 * n, 'sok'], ...beats(n * 0.5, 80).map(([t]) => [t + n * 0.48, 'bip'])] : beats(n, p.ritim === 'hizli' ? 170 : 70).map(([t]) => [t, 'bip'])),
    draw(b, f, n, p) { const bpm = p.ritim === 'hizli' ? 170 : p.ritim === 'sok' ? 80 : 70, s0 = 0.36 * n, on = p.ritim === 'durus' ? 0 : p.ritim === 'sok' ? (f > 0.48 * n ? 1 : 0) : 1, g = p.ritim === 'sok' ? f - 0.48 * n : f, still = { n: 0, q: 0.6, atria: 0, vent: 0, sys: 0, dia: 0.5, ejecting: false }, c = on ? cycle(g, bpm) : still, t = K.makeBuf(); cavity(t, f); section(t, f, c, { dim: 0.5 }); const k = 0.94; K.each(b, (x, y) => t.d[clamp(Math.round((y + 22 - 160) / k + 160), 0, H - 1) * W + clamp(Math.round((x - 90) / k + 90), 0, W - 1)]);
      const M = (x, y) => [(x - 90) * k + 90, (y - 160) * k + 138], q = c.q, wire = (pts, a, z, col = 0xffe070) => { const P = pts.map((o) => M(...o)); for (let i = 0; i < 40; i++) { const u = i / 39, [x, y] = along(P, u), hot = on && q > lerp(a, z, u) && q < lerp(a, z, u) + 0.09; put(b, x, y, hot ? 0xffffff : 0x8a7a40); if (hot) glow(b, x, y, 6, col, 0.7); else put(b, x + 1, y, 0x5a4e2c); } };
      const SA = [44, 136], AV = [80, 176]; wire([SA, [50, 156], [66, 172], AV], 0.01, 0.09); wire([SA, [62, 134], AV], 0.01, 0.09); wire([SA, [80, 128], [120, 130], [142, 146]], 0.01, 0.08); wire([AV, [94, 188], [100, 200]], 0.13, 0.15); wire([[100, 200], [108, 224], [116, 240], [136, 228], [150, 204], [152, 182]], 0.15, 0.2); wire([[100, 200], [102, 222], [108, 242], [88, 232], [62, 212], [42, 196]], 0.15, 0.2); wire([[112, 236], [110, 216]], 0.16, 0.19); wire([[136, 228], [141, 212]], 0.17, 0.2);
      for (const [o, a] of [[SA, 0.0], [AV, 0.1]]) { const [x, y] = M(...o), hot = on && q > a && q < a + 0.12; disc(b, x, y, 5, INK); disc(b, x, y, 3.8, hot ? 0xffffff : 0xffc83a); if (hot) glow(b, x, y, 15, 0xffe070); }
      if (p.ritim === 'sok') { const a = f - s0; if (a >= 0 && a < 12) { K.tint(b, 0xe8f6ff, Math.max(0, 0.85 - a * 0.13)); for (let i = 0; i < 5; i++) { let x = 10, y = 90 + i * 28; for (let j = 0; j < 9; j++) { const X = x + 20, Y = y + (hash(j, a >> 1, i) - 0.5) * 34; line(b, x, y, X, Y, 0x6ab8ff, 1); line(b, x, y, X, Y, 0xffffff); x = X; y = Y; } } K.shake(b, f, 8 * Math.exp(-a / 5)); } }
      monitor(b, f, 270, 42, (F) => (p.ritim === 'durus' ? (F < 0 ? 0 : 0.01 * Math.sin(F)) : p.ritim === 'sok' ? (F < s0 ? 0.13 * Math.sin(F * 1.1) + 0.12 * Math.sin(F * 0.63 + 1) : F < s0 + 3 ? 1.1 : F < 0.48 * n ? 0 : ecg((((F - 0.48 * n) / 30) * (bpm / 60)) % 1)) : ecg((((F + 600) / 30) * (bpm / 60)) % 1 - (((600 / 30) * (bpm / 60)) % 1) + (((((F + 600) / 30) * (bpm / 60)) % 1) < (((600 / 30) * (bpm / 60)) % 1) ? 1 : 0)))); return { sinus: M(...SA), av_dugum: M(...AV), dallar: M(118, 240), ekg: [90, 272] }; } },
  damar_tikanma: { sn: 3, d: 'Kalp ya da beyin atardamarının içi (boyuna kesit). asama: temiz | plak (yağ birikip damarı daraltır) | pihti (pıhtı tıkar, kas morarır) | stent (balon ve tel kafes damarı açar).', p: { asama: ['temiz', 'plak', 'pihti', 'stent'] }, hedef: ['damar', 'plak', 'pihti', 'duvar', 'kas'], cue: (n, p) => ({ temiz: [[0, 'nabiz'], [0.8, 'nabiz'], [1.6, 'nabiz']], plak: [[0, 'derin'], [0.6 * n, 'nabiz']], pihti: [[0.2 * n, 'catirti'], [0.5 * n, 'uyari'], [0.75 * n, 'derin']], stent: [[0.12 * n, 'gecis'], [0.42 * n, 'yukselen'], [0.7 * n, 'parilti']] })[p.asama], draw: artery },
};

module.exports = { SCENES, outside, section, cycle, MUSCLE, ATRIUM, ART, VEN, FAT };
