// Storyboard: "How does a broken arm heal inside the cast?" 900 frames at 30 fps, no narration, loops into its own start.
const R = require('./raster');
const { W, H, makeBuf, put, clamp, lerp, ramp, ease, easeOut, hash, rect, disc, line, tint, shiftBuf, glitch } = R;
const { headline, label } = require('./font');
const { drawSection, toScreen, BC, BL, BR } = require('./tissue');
const { drawPark, drawRoom, drawArm, armScreen, drawBoard } = require('./exterior');

const FPS = 30, TOTAL = 900, HIT = 20, BREAK = 90; // HIT: frame in the fall, BREAK: frame in the slow cut-away
const SHOTS = [['fall', 0], ['replay', 48], ['slow', 66], ['section', 108], ['xray', 285], ['reduce', 375], ['cast', 450], ['day3', 525], ['week3', 595], ['week6', 670], ['year1', 745], ['healed', 800], ['loop', 865]];

const shake = (b, f, power, seed = 1) => { if (power > 0.3) shiftBuf(b, Math.round((hash(f, seed) - 0.5) * 2 * power), Math.round((hash(f, seed + 1) - 0.5) * 2 * power)); };
// Square particles thrown from one point
const burst = (b, x, y, t, n, colors, { speed = 4, g = 0.25, up = 1, seed = 1, life = 22 } = {}) => {
  if (t < 0 || t > life) return;
  for (let i = 0; i < n; i++) {
    const a = -Math.PI * hash(i, seed, 1) * up + (up ? 0 : Math.PI * 2 * hash(i, seed, 1)), v = speed * (0.3 + hash(i, seed, 2)), s = hash(i, seed, 3) > 0.6 && t < life * 0.6 ? 2 : 1;
    if (hash(i, seed, 4) * life > t) rect(b, x + Math.cos(a) * v * t, y + Math.sin(a) * v * t + g * t * t * 0.5, s, s, colors[i % colors.length]);
  }
};
const rays = (b, x, y, t) => { if (t >= 0 && t < 5) for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2 + 0.2, r = 10 + t * 11; line(b, x + Math.cos(a) * r, y + Math.sin(a) * r, x + Math.cos(a) * (r + 14 - t * 2), y + Math.sin(a) * (r + 14 - t * 2), 0xffffff); } };

const fall = (b, f, withText = true) => {
  const t = clamp(f / HIT), after = f - HIT, z = after < 0 ? 1 : lerp(1.12, 1.05, clamp(after / 20)), cam = { x: 4, y: after < 0 ? lerp(-14, 0, t) : 10, z };
  drawPark(b, cam);
  const air = after < 0 ? -215 * (1 - t * t) : 0, br = easeOut(clamp(after / 5));
  drawBoard(b, 118 + f * 3.2, 262 - 40 * Math.abs(Math.sin(f * 0.17)) * Math.exp(-f / 24), f * 0.28 * Math.exp(-f / 40));
  drawArm(b, cam, { dy: air, lean: after < 0 ? 0.25 * (1 - t) : -0.1 * br, kink: br, press: after < 0 ? 0 : 1 - 0.4 * clamp(after / 14), bruise: 0.9 * ramp(after, 4, 22) });
  const [hx, hy] = armScreen(cam, 112, 284);
  if (after >= 0) { burst(b, hx, hy, after, 46, [0xe9dfe4, 0xb7a9b4, 0x8a7d95, 0xffffff], { speed: 4.6, seed: 5 }); rays(b, ...armScreen(cam, 86, 205), after); if (after < 2) tint(b, 0xffffff, 0.75 - after * 0.4); }
  if (withText) { label(b, 'AÇIK EL', 'BÜTÜN YÜK BİLEKTE', ...armScreen(cam, 98, 250), 66, 118, after - 5); }
  shake(b, f, after < 0 ? 0 : 7 * Math.exp(-after / 5));
};

const slow = (b, f) => {
  const t = ramp(f, 0, 38), cam = { x: 10, y: 14, z: 1.12 };
  drawPark(b, cam);
  drawBoard(b, 150 + f * 0.5, 246 - f * 0.1, 0.5 + f * 0.012);
  drawArm(b, cam, { dy: -62 * (1 - t), lean: 0.08 * (1 - t), press: ramp(f, 34, 42) * 0.4 });
  headline(b, '> YAVAŞ', f);
  label(b, 'REFLEKS', 'ELİNİ UZATIRSIN', ...armScreen(cam, 140, 268 - 62 * (1 - t)), 78, 90, f - 5);
  // A window opens on the inside of the arm
  const o = easeOut(ramp(f, 30, 42)) * H / 2;
  if (o > 2) {
    const y0 = Math.round(170 - o * 1.06), y1 = Math.round(170 + o);
    drawSection(b, { f }, { x: 72, y: 0, z: 1 }, [Math.max(0, y0), Math.min(H, y1)]);
    for (const y of [y0, y1]) { rect(b, 0, y - 1, W, 3, 0xbfeaf5); rect(b, 0, y, W, 1, 0xffffff); }
    headline(b, '> YAVAŞ', 99);
  }
};

const section = (b, f) => {
  const broke = f >= BREAK, a = f - BREAK, p = easeOut(clamp(a / 7));
  const wy = lerp(230, -230, ramp(f, 4, 44));
  const cam = { x: lerp(72, 118, ease(ramp(f, 26, 80))), y: lerp(0, -4, ramp(f, 40, 90)), z: broke ? lerp(1.32, 1.08, ease(ramp(a, 12, 60))) : lerp(1, 1.32, ease(ramp(f, 30, 85))) };
  const s = { f, crack: f > 40 ? ramp(f, 40, 88) * 1.15 : 0, wave: f < 46 ? { y: wy, a: 5 } : f > 60 && !broke ? { y: 0, a: 1.2 * Math.sin(f * 2.2) } : null };
  if (broke) Object.assign(s, { broke: 1, dx: 19 * p, dy: -9 * p, rot: 0.13 * p, gap: 3, tear: 46 * easeOut(clamp(a / 10)), frags: p, swell: 0.1 * ramp(a, 10, 70), bleed: ease(ramp(a, 22, 82)), wave: a < 14 ? { y: 0, a: 7 * Math.exp(-a / 4) } : null });
  drawSection(b, s, cam);
  if (f < 46) for (const d of [-9, 0, 9]) { const [, y] = toScreen(cam, 0, wy + d); for (let x = 0; x < W; x++) if ((x + d + f) % 5 < 3) put(b, x, y + Math.round(3 * Math.sin(x * 0.12)), d ? 0xffe9b0 : 0xffffff); }
  const at = toScreen(cam, BC, 0);
  if (f > 44 && f < BREAK && f % 9 < 7) burst(b, ...toScreen(cam, BR - 6, 6), f % 9, 7, [0xfff6e2, 0xe3cfa2], { up: 0, speed: 3, seed: f / 9 | 0, life: 8 });
  if (broke) {
    burst(b, ...at, a, 80, [0xfff6e2, 0xe3cfa2, 0xc71f2c, 0xe8303a], { up: 0, speed: 6, g: 0.1, seed: 9, life: 26 });
    rays(b, ...at, a); if (a < 2) tint(b, 0xffffff, 0.8 - a * 0.4);
    for (let i = 0; i < 16; i++) { const q = (a * 0.03 + hash(i, 3, 7)) % 1; if (a > 18) disc(b, at[0] + (hash(i, 1, 7) - 0.5) * 70, at[1] - 30 + q * 62, hash(i, 2, 7) > 0.5 ? 1.5 : 1, 0xe8303a); }
  }
  shake(b, f, broke ? 9 * Math.exp(-a / 5) : f > 60 ? 1.3 : 0, 4);
  headline(b, '> YAVAŞ', 99);
  if (f < 42) label(b, 'DARBE', 'KEMİKTEN YUKARI ÇIKIYOR', ...toScreen(cam, BC, clamp(wy, -60, 90)), 22, 250, f - 2);
  else if (!broke) label(b, 'ÖN KOL KEMİĞİ', 'ÇATLIYOR', ...toScreen(cam, BC + 12, 6), 52, 262, f - 46);
  else if (a < 40) label(b, 'KEMİK', 'İKİYE AYRILDI', ...toScreen(cam, BC + 16, 14), 60, 262, a - 5);
  else label(b, 'KIRIK YERİ', 'KANLA DOLUYOR', ...toScreen(cam, BL - 8, 16), 16, 262, a - 41);
};

const DISPLACED = { broke: 1, dx: 19, dy: -9, rot: 0.13, gap: 3, frags: 1 };
const xray = (b, f, withText = true) => {
  const q = ease(ramp(f, 42, 60)), cam = { x: 118, y: lerp(0, -6, q), z: lerp(0.92, 1.5, q) };
  const scan = Math.round(ramp(f, 0, 16) * (H + 8));
  drawSection(b, { ...DISPLACED, f, tear: 46, swell: 0.1, bleed: 1 }, cam, [Math.min(H, scan), H]);
  drawSection(b, { ...DISPLACED, f, tear: 46, swell: 0.1, xray: true }, cam, [0, Math.min(H, scan)]);
  if (scan < H) { rect(b, 0, scan - 2, W, 4, 0x8fe3ff); rect(b, 0, scan - 1, W, 2, 0xffffff); }
  for (let i = 0; i < 40; i++) put(b, hash(i, f >> 1, 1) * W, hash(i, f >> 1, 2) * H, 0x3f7395);
  if (!withText) return;
  if (f < 50) { headline(b, 'RÖNTGEN', f - 6); label(b, 'KIRIK UÇLAR', 'YERİNDEN KAYMIŞ', ...toScreen(cam, BC + 34, 16), 60, 262, f - 16); } else headline(b, 'ESKİSİ GİBİ\nOLUR MU?', f - 50, 'yellow');
};

const reduce = (b, f) => {
  const p = ease(ramp(f, 18, 46)), pull = Math.sin(clamp((f - 10) / 34) * Math.PI);
  const cam = { x: lerp(66, 84, ramp(f, 0, 75)), y: 0, z: 1.05 };
  const s = { broke: 1, f, back: 'tile', dx: 19 * (1 - p), dy: -9 * (1 - p) + 12 * pull, rot: 0.13 * (1 - p), gap: lerp(3, 2, p), frags: 1 - 0.72 * p, tear: lerp(46, 34, p), swell: 0.1, bleed: 1 };
  drawSection(b, s, cam);
  // Pull direction
  if (f > 8 && f < 50) for (const d of [-1, 1]) for (let k = 0; k < 3; k++) { const y = H / 2 + d * (92 + ((f * 1.5 + k * 13) % 39)), x = 30; for (let i = 0; i < 7; i++) { rect(b, x - i - 1, y - d * i - 1, 2 * i + 4, 3, 0x05060a); } for (let i = 0; i < 7; i++) rect(b, x - i, y - d * i, 2 * i + 2, 1, 0xffd94a); }
  if (f >= 46) { rays(b, ...toScreen(cam, BC, 0), f - 46); if (f === 46) tint(b, 0xffffff, 0.4); }
  shake(b, f, f >= 46 ? 3 * Math.exp(-(f - 46) / 4) : 0, 8);
  headline(b, 'YERİNE\nOTURTMA', f, 'blue', 24);
  label(b, 'KIRIK UÇLAR', p < 1 ? 'HİZALANIYOR' : 'HİZALANDI', ...toScreen(cam, BC + 10, 10), 58, 262, f - 8);
};

const cast = (b, f) => {
  const p = ease(ramp(f, 6, 48)), cam = { x: 6, y: lerp(26, 0, ease(ramp(f, 0, 50))), z: lerp(1.15, 1, ease(ramp(f, 0, 50))) };
  drawRoom(b, cam);
  drawArm(b, cam, { cast: Math.max(0.02, p), bruise: 0.8 });
  if (f > 48) burst(b, ...armScreen(cam, 86, 190), f - 49, 26, [0xffffff, 0xcdd7e6], { up: 0, speed: 4, g: 0.05, seed: 3, life: 14 });
  headline(b, 'ALÇI', f, 'blue');
  label(b, 'ALÇI', 'KEMİĞİ SABİT TUTAR', ...armScreen(cam, 96, 214), 52, 296, f - 22);
};

const heal = (b, f, i, withText = true) => {
  const len = [70, 75, 75, 55][i], g = ease(ramp(f, 10, len - 22)), cam = { x: lerp([56, 60, 58, 92][i], [78, 100, 100, 118][i], ease(ramp(f, [0, 14, 30, 0][i], len))), y: 0, z: lerp(1, [1.08, 1.2, 1.25, 1.12][i], ease(ramp(f, 10, len))) };
  const size = [0.55, lerp(0.55, 1, g), 1, lerp(1, 0.02, g)][i];
  const s = {
    broke: 1, f, dx: 0, dy: 0, gap: 3, frags: 0, flow: 1.4, back: i < 2 ? 'dark' : 'warm', cast: i < 2 || (i === 2 && f < 34),
    tear: [34, lerp(33, 0, g), 0, 0][i], swell: [0.1, 0.05, 0.02, 0][i], bleed: 1,
    callus: { clot: i === 0 ? g * 1.3 : i === 1 ? 1.3 : 0, soft: i === 1 ? g * 1.3 : i === 2 ? 1.3 : 0, hard: i === 2 ? g * 1.3 : i === 3 ? 1.3 : 0, size },
    remodel: i === 3 ? g * 1.05 : 0,
  };
  drawSection(b, s, cam);
  const at = toScreen(cam, BC, 0);
  // Repair cells stream towards the break
  for (let k = 0; k < 22 && i < 3; k++) { const q = (f * 0.022 + hash(k, i, 5)) % 1, a = hash(k, i, 6) * 6.28, d = 74 * (1 - q) + 14; if (q > 0.08) { const x = at[0] + Math.cos(a) * d, y = at[1] + Math.sin(a) * d * 1.2, c = [0xff8f7a, 0xdbe6ff, 0xfff0c8][i]; disc(b, x, y, 2, 0x1a1220); disc(b, x, y, 1, c); } }
  if (i === 3) burst(b, ...at, f - len + 22, 30, [0xfff6e2, 0x7ef08a, 0xffffff], { up: 0, speed: 3.5, g: 0, seed: 6, life: 18 });
  if (f < 4) for (let y = 0; y < H; y += 3) rect(b, 0, y, W, 1, 0xffffff);
  if (!withText) return;
  headline(b, ['>> 3 GÜN', '>> 3 HAFTA', '>> 6 HAFTA', '>> 1 YIL'][i], f);
  const L = [['KAN PIHTISI', 'TAMİRİ BAŞLATIR'], ['YUMUŞAK KALLUS', 'KIKIRDAKTAN KÖPRÜ'], ['SERT KALLUS', 'YENİ KEMİK DOKUSU'], ['KEMİK', 'FAZLALIĞI YONTAR']][i];
  label(b, ...L, ...toScreen(cam, BC + [8, -33, -34, -26][i], 4), 48, 262, f - 8);
  if (i === 2 && f >= 34 && f < 37) tint(b, 0xffffff, 0.6 - (f - 34) * 0.2);
};

const healed = (b, f, withText = true) => {
  const cam = { x: 4, y: 4, z: 1.04 }, w = Math.sin(f * 0.16);
  drawPark(b, cam);
  drawBoard(b, 138 - 3 * w, 291, 0);
  drawArm(b, cam, { dy: -6, lean: 0.05 * w, press: 0.3 + 0.3 * w, shadow: 0 });
  if (!withText) return;
  if (f < 3) tint(b, 0xffffff, 0.6 - f * 0.2);
  for (let i = 0; i < 14; i++) { const q = (f * 0.02 + hash(i, 1, 8)) % 1; const x = hash(i, 2, 8) * W, y = 230 - q * 170; put(b, x, y, 0xfff3b0); if (hash(i, f >> 2, 8) > 0.6) { put(b, x - 1, y, 0xfff3b0); put(b, x + 1, y, 0xfff3b0); put(b, x, y - 1, 0xfff3b0); put(b, x, y + 1, 0xfff3b0); } }
  headline(b, 'İYİLEŞTİ!', f, 'green');
  label(b, 'KEMİK', 'YENİDEN SAĞLAM', ...armScreen(cam, 90, 200), 74, 128, f - 10);
};

const renderFrame = (frame) => {
  const b = makeBuf(), F = clamp(Math.floor(frame), 0, TOTAL - 1), i = SHOTS.reduce((k, s, j) => (F >= s[1] ? j : k), 0), [name, start] = SHOTS[i], f = F - start;
  if (name === 'fall') fall(b, f);
  else if (name === 'replay') { fall(b, Math.max(0, Math.round(40 - f * 2.6)), false); glitch(b, F); headline(b, '<< TEKRAR', 9); }
  else if (name === 'slow') slow(b, f);
  else if (name === 'section') section(b, f);
  else if (name === 'xray') xray(b, f);
  else if (name === 'reduce') reduce(b, f);
  else if (name === 'cast') cast(b, f);
  else if (name === 'healed') healed(b, f);
  else if (name === 'loop') { // rewinds through the story back to the first frame
    if (f < 6) healed(b, 60, false); else if (f < 14) heal(b, 60 - f * 2, 2, false); else if (f < 21) xray(b, 30, false); else fall(b, Math.max(0, Math.round(36 - (f - 21) * 2.8)), false);
    glitch(b, F); headline(b, '<< TEKRAR', 9);
  } else heal(b, f, ['day3', 'week3', 'week6', 'year1'].indexOf(name));
  return b;
};

module.exports = { FPS, TOTAL, SHOTS, HIT, BREAK, renderFrame };
