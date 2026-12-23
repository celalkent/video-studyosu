// Paper-cut actors drawn with Canvas 2D: the captain and the gull. Feet at (0,0), y grows downwards, captain about 100 high.
(function (root) {
  const INK = '#1a120f';
  const TAU = Math.PI * 2;
  function path(x, pts, close = true) { // smooth closed/open path through points
    x.beginPath(); const n = pts.length;
    if (close) { const m = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; let s = m(pts[n - 1], pts[0]); x.moveTo(...s); for (let i = 0; i < n; i++) x.quadraticCurveTo(...pts[i], ...m(pts[i], pts[(i + 1) % n])); x.closePath(); } else { x.moveTo(...pts[0]); for (let i = 1; i < n - 1; i++) x.quadraticCurveTo(...pts[i], (pts[i][0] + pts[i + 1][0]) / 2, (pts[i][1] + pts[i + 1][1]) / 2); x.lineTo(...pts[n - 1]); }
  }
  // Fill + ink outline + painted shade on the side away from the light
  function piece(x, make, fill, { w = 2.1, shade = 0.26, tex = 0 } = {}) {
    make(); x.fillStyle = fill; x.fill(); x.save(); x.clip();
    if (shade) { const g = x.createLinearGradient(-24, 0, 24, 6); g.addColorStop(0, `rgba(30,12,30,${shade})`); g.addColorStop(0.42, `rgba(30,12,30,${shade * 0.35})`); g.addColorStop(0.43, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(255,240,190,.16)'); x.fillStyle = g; x.fillRect(-120, -160, 240, 260); }
    if (tex) { x.strokeStyle = `rgba(40,20,20,${tex})`; x.lineWidth = 0.5; for (let i = -14; i < 14; i++) { x.beginPath(); x.moveTo(i * 5, -140); x.lineTo(i * 5 + 16, 20); x.stroke(); } }
    x.restore(); make(); x.strokeStyle = INK; x.lineWidth = w; x.lineJoin = 'round'; x.lineCap = 'round'; x.stroke();
  }
  const line = (x, pts, c = INK, w = 1.2, dash) => { path(x, pts, false); x.strokeStyle = c; x.lineWidth = w; x.lineCap = 'round'; x.setLineDash(dash || []); x.stroke(); x.setLineDash([]); };
  const oval = (x, cx, cy, rx, ry, r = 0) => () => { x.beginPath(); x.ellipse(cx, cy, Math.max(rx, 0.01), Math.max(ry, 0.01), r, 0, TAU); };
  const rr = (x, a, b, w, h, r) => () => { x.beginPath(); x.roundRect(a, b, w, h, r); };

  // Hero costumes. coat/tail: jacket, trim: collar and pocket band, boot/leg, jersey+stripe, sleeve/glove, hair, hat
  const KITS = {
    kaptan: { coat: '#f6bd22', tail: '#d99412', pocket: '#e8a916', trim: '#cf3b2a', leg: '#2d4a63', boot: '#d5452f', jersey: '#f3efe2', stripe: '#27476b', sleeve: '#f2b51d', glove: '#33485a', hair: '#d9642a', hair2: '#f08a3c', brow: '#b34a1c' },
    kasif: { coat: '#cfa968', tail: '#a98044', pocket: '#bd9553', trim: '#b8402c', leg: '#8a6a3c', boot: '#5a3a24', jersey: '#f4ecd8', stripe: '#dccba6', sleeve: '#caa362', glove: '#e9b98f', hair: '#6b3d22', hair2: '#8a5230', brow: '#54301a' },
    sovalye: { coat: '#a9b4c2', tail: '#b3262e', pocket: '#8996a6', trim: '#b3262e', leg: '#6f7c8d', boot: '#4a5564', jersey: '#8d9aab', stripe: '#6b788a', sleeve: '#98a5b5', glove: '#5c6878', hair: '#c98a2e', hair2: '#e0a748', brow: '#8f5c18' },
    astronot: { coat: '#f1f0ea', tail: '#d4d6d8', pocket: '#dfe2e4', trim: '#f07b2a', leg: '#e2e3e2', boot: '#6b7684', jersey: '#cfd6dc', stripe: '#3a7bbf', sleeve: '#f1f0ea', glove: '#f07b2a', hair: '#4a2c20', hair2: '#6a4230', brow: '#3b2218' },
    dagci: { coat: '#d8432f', tail: '#a92f22', pocket: '#c23a28', trim: '#2f8f8a', leg: '#31435e', boot: '#6b4527', jersey: '#f2ead6', stripe: '#2f8f8a', sleeve: '#d8432f', glove: '#2b3b52', hair: '#7a4526', hair2: '#9c5d36', brow: '#5c321a' },
    kovboy: { coat: '#8a5630', tail: '#6b3f20', pocket: '#774825', trim: '#c9342b', leg: '#3c5f8c', boot: '#5b3520', jersey: '#f0e2c2', stripe: '#c9342b', sleeve: '#e3cfa2', glove: '#c98f5a', hair: '#3b241a', hair2: '#573627', brow: '#2c1a12' },
    bilimci: { coat: '#f4f4ef', tail: '#dcdfe0', pocket: '#e6e8e8', trim: '#3f9a7c', leg: '#4a4f66', boot: '#7a4a2c', jersey: '#3f9a7c', stripe: '#33806a', sleeve: '#f1f1ec', glove: '#7cc7a6', hair: '#b9b6b0', hair2: '#dedbd4', brow: '#8c8982' },
  };
  const more = (o) => ({ ...KITS.bilimci, ...o }), SKIN = '#f3c6a0'; Object.assign(KITS, {
    gunluk: more({ coat: '#3f7fb5', tail: '#2f6493', pocket: '#356fa0', trim: '#f0a53a', leg: '#3b4560', boot: '#e9e4d8', jersey: '#f4ecd8', stripe: '#e9dcc0', sleeve: '#3f7fb5', glove: SKIN, hair: '#5a3522', hair2: '#74482f', brow: '#43271a' }),
    asci: more({ coat: '#fbfaf4', tail: '#e6e3d8', pocket: '#eeebe0', trim: '#cf3b2a', leg: '#4a4f66', boot: '#2f2a2a', jersey: '#fbfaf4', stripe: '#e6e3d8', sleeve: '#fbfaf4', glove: SKIN, hair: '#4a2c20', hair2: '#6a4230', brow: '#3b2218' }),
    kral: more({ coat: '#8e2f4d', tail: '#6d2038', pocket: '#d9a531', trim: '#f4efe2', leg: '#5a3a6b', boot: '#4a2a1a', jersey: '#e9c25a', stripe: '#c99a2e', sleeve: '#8e2f4d', glove: SKIN, hair: '#8a5a30', hair2: '#a9743f', brow: '#6b431f' }),
    sultan: more({ coat: '#1f6f63', tail: '#164f47', pocket: '#d9a531', trim: '#f0d9a0', leg: '#7a2434', boot: '#d9a531', jersey: '#c8412c', stripe: '#a63320', sleeve: '#1f6f63', glove: SKIN, hair: '#2f201a', hair2: '#48322a', brow: '#241713' }),
    filozof: more({ coat: '#f3ecd9', tail: '#ddd2b6', pocket: '#e6dcc3', trim: '#a8433a', leg: '#e6dcc3', boot: '#9a6b3c', jersey: '#f3ecd9', stripe: '#e2d7bd', sleeve: '#f3ecd9', glove: SKIN, hair: '#c9c4ba', hair2: '#e4e0d8', brow: '#a39e94' }),
    isci: more({ coat: '#f08a2c', tail: '#c96d1d', pocket: '#dd7b22', trim: '#33485a', leg: '#3c5f8c', boot: '#5a3a24', jersey: '#dfe9e6', stripe: '#b9c9c6', sleeve: '#3c5f8c', glove: '#e3b23c', hair: '#5a3522', hair2: '#74482f', brow: '#43271a' }),
    takim: more({ coat: '#2f3b55', tail: '#232d43', pocket: '#28334a', trim: '#c8412c', leg: '#2f3b55', boot: '#1f1a1a', jersey: '#f7f5ee', stripe: '#c8412c', sleeve: '#2f3b55', glove: SKIN, hair: '#33241c', hair2: '#4a362b', brow: '#281b15' }),
    doktor: more({ coat: '#f7faf9', tail: '#dbe6e5', pocket: '#e8f0ef', trim: '#3aa0a8', leg: '#3aa0a8', boot: '#f1efe8', jersey: '#3aa0a8', stripe: '#2f8890', sleeve: '#f7faf9', glove: SKIN, hair: '#6b3d22', hair2: '#8a5230', brow: '#54301a' }),
  });
  const SHAVEN = ['astronot', 'bilimci', 'gunluk', 'asci', 'takim', 'doktor'], PLAIN = ['gunluk', 'takim', 'doktor', 'asci', 'kral', 'sultan', 'filozof']; // PLAIN: no rope, no reflective band
  let KIT = KITS.kaptan;
  function hat(x, name, t) {
    const c = KIT, fl = Math.sin(t * 6) * 0.6, dome = (f, w = 14, top = -50) => piece(x, () => path(x, [[-w + 1, -28], [-w, -40], [-w / 2, top + 1.5], [0, top], [w / 2, top + 1.5], [w, -40], [w - 1, -28]]), f, { w: 2.3, tex: 0.1 });
    const brim = (f, w, d = 0) => piece(x, () => path(x, [[-14, -31], [0, -33.5], [14, -31], [w, -26 + d + fl], [w - 3, -23 + d + fl], [9, -27], [0, -27.8], [-9, -27], [-w + 3, -23 + d - fl], [-w, -26 + d - fl]]), f, { w: 2.2 });
    const mop = () => piece(x, () => path(x, [[-16.5, -22], [-18, -36], [-9, -46], [4, -47], [15, -42], [18, -32], [16.5, -22], [13, -30], [4, -34], [-6, -32], [-12, -29]]), c.hair, { w: 2.1, shade: 0.22 });
    if (name === 'gunluk' || name === 'takim' || name === 'doktor') {
      mop(); if (name === 'doktor') { piece(x, rr(x, -16.5, -38, 33, 4, 1.4), '#dfe7e4', { w: 1.4, shade: 0 }); piece(x, oval(x, 0, -37, 5, 5), '#cfe6f0', { w: 1.8, shade: 0 }); } if (name === 'takim') for (const s of [-1, 1]) { x.strokeStyle = INK; x.lineWidth = 1.4; rr(x, s * 6 - 5.4, -25.4, 10.8, 9.4, 2.4)(); x.stroke(); } return true;
    }
    if (name === 'asci') { for (const [a, b, r] of [[-10, -49, 8], [10, -49, 8], [0, -54, 10]]) piece(x, oval(x, a, b, r, r * 0.9), '#fffdf6', { w: 2, shade: 0.1 }); piece(x, rr(x, -14, -47, 28, 15, 2), '#fbfaf4', { w: 2.1, shade: 0.14 }); return true; }
    if (name === 'kral') { mop(); piece(x, () => { x.beginPath(); x.moveTo(-15, -36); x.lineTo(-17, -55); x.lineTo(-8.5, -46); x.lineTo(0, -59); x.lineTo(8.5, -46); x.lineTo(17, -55); x.lineTo(15, -36); x.closePath(); }, '#f2be3a', { w: 2.2 }); for (const s of [-9, 0, 9]) piece(x, oval(x, s, -40.5, 2, 2), s ? '#2f8f8a' : '#c8412c', { w: 1.1, shade: 0 }); return true; }
    if (name === 'sultan') { piece(x, oval(x, 0, -43, 20, 13), '#fbf6e8', { w: 2.3 }); for (const s of [-1, 0, 1]) line(x, [[-18 + s * 2, -42 + s * 5], [0, -47 + s * 6], [18 + s * 2, -40 + s * 5]], 'rgba(90,70,50,.6)', 1.1); piece(x, oval(x, 0, -55, 6.5, 4), '#c8412c', { w: 1.8 }); line(x, [[0, -44], [2 + fl, -56], [6 + fl * 2, -64]], '#fff', 2.4); piece(x, oval(x, 0, -40, 3, 3.6), '#2f8f8a', { w: 1.4, shade: 0 }); return true; }
    if (name === 'filozof') { mop(); for (const s of [-1, 1]) for (let i = 0; i < 4; i++) { const a = 0.35 + i * 0.36; x.save(); x.translate(s * Math.sin(a) * 17, -28 - Math.cos(a) * 13); x.rotate(s * (a + 0.9)); piece(x, oval(x, 0, 0, 2.2, 4.6), '#6f9a3c', { w: 1.1, shade: 0 }); x.restore(); } return true; }
    if (name === 'isci') { dome('#ffc93c', 16, -49); piece(x, rr(x, -3, -50, 6, 19, 2), '#ffdc78', { w: 1.6 }); brim('#ffc93c', 20, 0); return true; }
    if (name === 'kasif') { dome('#e3c583', 15, -49); piece(x, rr(x, -15, -34.5, 30, 4.6, 1), '#b8402c', { w: 1.3 }); brim('#d9b870', 22, 1); piece(x, oval(x, 0, -49.5, 2.2, 1.6), '#b98f4a', { w: 1.2 }); } else if (name === 'sovalye') { dome('#b9c4d1', 15.5, -48); line(x, [[0, -48], [0, -29]], INK, 1.2); piece(x, rr(x, -17, -31.5, 34, 5, 1.6), '#8b98a8', { w: 1.8 }); for (const s of [-12, -4, 4, 12]) piece(x, oval(x, s, -29, 0.9, 0.9), '#e4e9ee', { w: 0.6, shade: 0 }); piece(x, () => path(x, [[-1, -47], [4 + fl * 2, -60], [15 + fl * 3, -58], [18 + fl * 3, -49], [10, -52], [3, -46]]), '#c9342b', { w: 1.8 }); } else if (name === 'astronot') { x.strokeStyle = INK; x.lineWidth = 6; oval(x, 0, -21, 23, 24)(); x.stroke(); x.strokeStyle = '#eef0ee'; x.lineWidth = 3; x.stroke(); x.fillStyle = 'rgba(170,220,255,.16)'; x.fill(); line(x, [[-15, -32], [-9, -39], [-2, -42]], 'rgba(255,255,255,.85)', 2.4); piece(x, rr(x, -26, -25, 5, 9, 2), '#f07b2a', { w: 1.5 }); piece(x, rr(x, 21, -25, 5, 9, 2), '#f07b2a', { w: 1.5 }); } else if (name === 'dagci') { dome('#2f8f8a', 14.5, -48); for (const a of [-7, 0, 7]) line(x, [[a, -46 + Math.abs(a) * 0.4], [a * 1.4, -33]], 'rgba(255,255,255,.35)', 1.6); piece(x, rr(x, -16, -34, 32, 6.5, 2.6), '#f2ead6', { w: 1.8 }); piece(x, oval(x, 0, -51, 4, 3.8), '#d8432f', { w: 1.5 }); piece(x, rr(x, -12, -42.5, 24, 7.4, 3.4), '#26303f', { w: 1.6, shade: 0 }); for (const s of [-1, 1]) { x.fillStyle = '#ffb347'; oval(x, s * 5.6, -38.8, 4.2, 2.6)(); x.fill(); } } else if (name === 'kovboy') { piece(x, () => path(x, [[-12, -29], [-12, -42], [-7, -50], [0, -46], [7, -50], [12, -42], [12, -29]]), '#a86a38', { w: 2.2, tex: 0.12 }); piece(x, rr(x, -12.6, -34, 25.2, 3.6, 1), '#4a2a16', { w: 1.2 }); piece(x, () => path(x, [[-13, -31], [0, -30], [13, -31], [26, -36 + fl], [24, -28 + fl], [10, -25.6], [0, -25], [-10, -25.6], [-24, -28 - fl], [-26, -36 - fl]]), '#b87a42', { w: 2.2 }); } else if (name === 'bilimci') { for (const [a, b, r] of [[-15, -30, 6], [-11, -39, 6.5], [-2, -43, 7], [8, -41, 6.5], [15, -32, 6]]) piece(x, oval(x, a + fl * 0.4, b, r, r), c.hair2, { w: 1.7, shade: 0.12 }); for (const s of [-1, 1]) { x.strokeStyle = INK; x.lineWidth = 1.6; oval(x, s * 6, -20.5, 6, 6.2)(); x.stroke(); x.fillStyle = 'rgba(190,230,255,.22)'; x.fill(); } line(x, [[-0.8, -21], [0.8, -21]], INK, 1.5); } else return false;
    return true;
  }

  function oar(x, hx, hy, ang, up = 40, down = 34) {
    x.save(); x.translate(hx, hy); x.rotate(ang);
    piece(x, rr(x, -1.5, -up, 3, up + down, 1.4), '#c98a46', { w: 1.7 });
    piece(x, () => path(x, [[-2, -up + 2], [-6, -up - 6], [-5.5, -up - 24], [0, -up - 28], [5.5, -up - 24], [6, -up - 6], [2, -up + 2]]), '#e0a55c', { w: 1.9 });
    line(x, [[0, -up - 3], [0, -up - 22]], 'rgba(90,45,15,.7)', 0.8); piece(x, rr(x, -6, -up - 25, 12, 6, 1), '#cf3b2a', { w: 1.3 });
    x.restore();
  }
  function brush(x, hx, hy, ang) {
    x.save(); x.translate(hx, hy); x.rotate(ang); piece(x, rr(x, -1.4, -8, 2.8, 30, 1.2), '#b97a3a', { w: 1.6 }); piece(x, rr(x, -7, 20, 14, 5, 1), '#6b4a2c', { w: 1.6 });
    piece(x, () => path(x, [[-7, 25], [7, 25], [8, 34], [3, 32], [0, 36], [-4, 32], [-8, 34]]), '#ffc93c', { w: 1.5 }); x.restore();
  }
  function arm(x, sx, sy, h, bend, held) { // sleeve with an elbow, glove, held thing behind the glove
    const dx = h[0] - sx, dy = h[1] - sy, L = Math.hypot(dx, dy) || 1, reach = 17, k = Math.sqrt(Math.max(reach * reach - (L / 2) ** 2, 4)), ex = sx + dx / 2 + (-dy / L) * k * bend, ey = sy + dy / 2 + (dx / L) * k * bend;
    if (held) held(h);
    const stroke = (c, w) => { x.beginPath(); x.moveTo(sx, sy); x.quadraticCurveTo(ex, ey, h[0], h[1]); x.strokeStyle = c; x.lineWidth = w; x.lineCap = 'round'; x.stroke(); };
    stroke(INK, 11.4); stroke(KIT.sleeve, 7.4); x.save(); x.translate(0.8, 1.6); stroke('rgba(150,70,10,.35)', 2.6); x.restore();
    const a = Math.atan2(h[1] - ey, h[0] - ex); x.save(); x.translate(h[0], h[1]); x.rotate(a); piece(x, rr(x, -6.5, -4.6, 3.6, 9.2, 1), '#dfe7e4', { w: 1.4, shade: 0 }); piece(x, oval(x, 0.6, 0, 4.6, 4.3), KIT.glove, { w: 1.7, shade: 0 }); line(x, [[1, -2.2], [4, -1.5]], 'rgba(255,255,255,.35)', 0.8); x.restore();
  }
  // Face expressions: eyes (open amount), pupil size, brows [inner, outer] heights, mouth
  const MOOD = { duz: [1, 1, 0, 0, 'cizgi'], kisik: [0.42, 1, 1.6, -0.4, 'yan'], saskin: [1.32, 0.62, -3.4, -3, 'o'], korku: [1.25, 0.5, -3.6, 0.6, 'dis'], mutlu: [0.12, 1, -2, -1, 'gulus'], kararli: [0.62, 1, 2.6, -1.4, 'cizgi'], uyku: [0.04, 1, 0.5, 0.8, 'cizgi'], sus: [1.1, 0.9, -1.8, -0.6, 'sus'] };

  function captain(x, o = {}) {
    const m = MOOD[o.mood] || MOOD.duz, t = o.t || 0, br = Math.sin(t * 2.6) * 0.5, look = o.look || [0, 0], L = o.armL || [-19, -34], Rr = o.armR || [19, -34], lean = o.lean || 0;
    const kit = KITS[o.kit] ? o.kit : 'kaptan', she = o.cins === 'kadin', bare = she || SHAVEN.includes(kit), plain = PLAIN.includes(kit); KIT = KITS[kit];
    x.save(); x.rotate(lean * 0.3);
    // boots and legs
    for (const s of [-1, 1]) { const up = o.walk != null ? Math.max(0, Math.sin(o.walk + (s > 0 ? 0 : Math.PI))) * 7 : 0; x.save(); x.translate(0, -up); piece(x, rr(x, s * 6.5 - 3.6, -24, 7.2, 18, 2), KIT.leg); piece(x, () => path(x, [[s * 6.5 - 4.6, -13], [s * 6.5 + 4.6, -13], [s * 6.5 + 5, -3], [s * 6.5 + s * 7.5, 0.5], [s * 6.5 - s * 5.5, 0.6], [s * 6.5 - 4.8, -5]]), KIT.boot, { w: 2 }); line(x, [[s * 6.5 - 4, -10.4], [s * 6.5 + 4, -10.4]], '#ffe0c0', 1.2); x.restore(); }
    // coat tail blown by the wind
    const wv = (k) => Math.sin(t * 5 + k) * 1.8 + (o.wind || 0) * 5; piece(x, () => path(x, [[-13, -42], [13, -42], [18 + wv(0), -14], [12 + wv(1), -11], [5 + wv(2) * 0.6, -14], [-3 + wv(3) * 0.5, -11], [-12 + wv(4) * 0.4, -13], [-18 + wv(5) * 0.3, -14]]), KIT.tail, { tex: 0.14 });
    const behind = o.back || [];
    if (behind.includes('L')) arm(x, -11.5, -49 + br, L, o.bendL ?? 1, o.heldL); if (behind.includes('R')) arm(x, 11.5, -49 + br, Rr, o.bendR ?? -1, o.heldR);
    // torso: raincoat over a striped jersey
    x.save(); x.rotate(lean * 0.25);
    const torso = () => path(x, [[-9, -56 + br], [9, -56 + br], [15, -50 + br], [15.5, -32], [15, -20], [6, -18.5], [-6, -18.5], [-15, -20], [-15.5, -32], [-15, -50 + br]]);
    piece(x, torso, KIT.coat, { w: 2.3, tex: 0.12 }); x.save(); torso(); x.clip();
    x.fillStyle = KIT.jersey; path(x, [[-5, -60], [5, -60], [4, -40], [0, -30], [-4, -40]]); x.fill(); x.fillStyle = KIT.stripe; for (let i = 0; i < 6; i++) x.fillRect(-8, -56 + i * 4.4 + br, 16, 2);
    line(x, [[-5.6, -58], [-4.4, -42], [0, -30], [0, -18]], INK, 1.5); line(x, [[5.6, -58], [4.4, -42], [0, -30]], INK, 1.5);
    x.fillStyle = plain ? KIT.trim : '#dfe9e6'; x.fillRect(-17, -27, 34, 3.4); x.strokeStyle = INK; x.lineWidth = 0.8; x.strokeRect(-17, -27, 34, 3.4); // reflective band
    line(x, [[-13, -47], [-13, -22]], 'rgba(120,60,5,.6)', 0.7, [2, 1.6]); line(x, [[13, -47], [13, -22]], 'rgba(120,60,5,.6)', 0.7, [2, 1.6]); x.restore();
    for (const s of [-1, 1]) { piece(x, rr(x, s * 8.6 - 3.6, -38, 7.2, 7, 1), KIT.pocket, { w: 1.2 }); piece(x, oval(x, s * 8.6, -35.6, 0.9, 0.9), '#8a5a10', { w: 0.6, shade: 0 }); }
    for (let i = 0; i < 2; i++) piece(x, rr(x, -4.6, -29 + i * 6 + 5, 9.2, 1.9, 0.9), '#8c5a2b', { w: 0.9, shade: 0 });
    if (!plain) line(x, [[-14, -52], [-4, -40], [10, -31], [15, -29]], '#5b3a1f', 2.6); if (!plain) line(x, [[-14, -52], [-4, -40], [10, -31], [15, -29]], '#c08a4c', 1.2, [2, 1.4]); // rope over the shoulder
    piece(x, () => path(x, [[-11, -57], [0, -54], [11, -57], [12, -52], [0, -48], [-12, -52]]), KIT.trim, { w: 1.8 }); x.restore();
    // head
    x.save(); x.translate(lean * 14, -57 + br * 0.8); x.rotate((o.tilt || 0) + lean * 0.2);
    if (she) piece(x, () => path(x, [[-14, -34], [-21, -22], [-22, -4], [-17, 8], [-9, 4], [9, 4], [17, 8], [22, -4], [21, -22], [14, -34], [0, -40]]), KIT.hair, { w: 2.2, shade: 0.3 }); // long hair behind the head
    piece(x, () => path(x, [[-15, -4], [-17, -20], [-13, -36], [0, -41], [13, -36], [17, -20], [15, -4], [0, 1]]), '#ffe9cf', { w: 2.4, shade: 0.16 });
    x.fillStyle = 'rgba(235,110,80,.4)'; oval(x, -10.5, -12, 3.6, 2.3)(); x.fill(); oval(x, 10.5, -12, 3.6, 2.3)(); x.fill();
    // beard: ginger, combed with ink strokes
    const jaw = o.talk ? Math.abs(Math.sin(t * 17)) * 2.2 : 0;
    if (!bare) { piece(x, () => path(x, [[-17, -15], [-12, -10], [-5, -11], [0, -9.6], [5, -11], [12, -10], [17, -15], [18, -3], [12, 5 + jaw], [6, 3 + jaw], [0, 9 + jaw], [-6, 3 + jaw], [-12, 5 + jaw], [-18, -3]]), KIT.hair, { w: 2.1, shade: 0.3 });
    for (const [a, b] of [[-12, -13], [-8, -9], [-4, -4.4], [4, 4.4], [8, 9], [12, 13]]) line(x, [[a, -6], [b, 1 + jaw]], 'rgba(40,15,8,.6)', 0.8); }
    const mth = o.mouth || m[4];
    if (mth === 'o') piece(x, oval(x, 0, -5, 2.6, 3.3 + jaw * 0.4), '#4a1216', { w: 1.3, shade: 0 }); else if (mth === 'gulus') { piece(x, () => { x.beginPath(); x.moveTo(-6, -7.4); x.quadraticCurveTo(0, -5.6, 6, -7.4); x.quadraticCurveTo(4, 0.6 + jaw, 0, 0.6 + jaw); x.quadraticCurveTo(-4, 0.6 + jaw, -6, -7.4); x.closePath(); }, '#4a1216', { w: 1.3, shade: 0 }); x.fillStyle = '#fff'; x.fillRect(-3.8, -6.3, 7.6, 1.7); } else if (mth === 'dis') { piece(x, rr(x, -5.6, -7.4, 11.2, 4.6, 1.8), '#fff', { w: 1.3, shade: 0 }); for (let i = -2; i < 3; i++) line(x, [[i * 2.1, -7], [i * 2.1, -3.2]], INK, 0.6); } else if (mth === 'yan') line(x, [[-4, -4.4], [1, -4.2], [5, -6.4]], INK, 1.5); else if (jaw > 0.3) piece(x, oval(x, 0, -4.8, 3.4, 0.7 + jaw * 0.7), '#4a1216', { w: 1.1, shade: 0 }); else line(x, [[-3.6, -4.8], [3.6, -4.8]], INK, 1.5);
    if (!bare) piece(x, () => path(x, [[0, -12.6], [-5, -13], [-11, -9], [-14.5, -10.6], [-11, -6.4], [-4, -7.4], [0, -9.4], [4, -7.4], [11, -6.4], [14.5, -10.6], [11, -9], [5, -13]]), KIT.hair2, { w: 1.6, shade: 0.15 });
    // eyes
    const bl = m[0] < 1.2 && (t * 0.37 + 0.6) % 1 < 0.035 ? 0.08 : 1;
    for (const s of [-1, 1]) {
      const ex = s * 6, ey = -20.5, op = m[0] * bl;
      if (op < 0.2) { line(x, o.mood === 'mutlu' ? [[ex - 3.6, ey + 1], [ex, ey - 2.2], [ex + 3.6, ey + 1]] : [[ex - 3.6, ey], [ex, ey + 1.2], [ex + 3.6, ey]], INK, 1.7); } else {
        const e = oval(x, ex, ey, 4.1, 5.1 * Math.min(op, 1.25)); piece(x, e, '#fff', { w: 1.5, shade: 0 }); x.save(); e(); x.clip();
        const px = ex + look[0] * 1.7, py = ey + look[1] * 2; x.fillStyle = '#1f7d74'; oval(x, px, py, 2.8 * m[1] + 0.2, 3.3 * m[1] + 0.2)(); x.fill(); x.fillStyle = '#0c1a1a'; oval(x, px, py, 1.6 * m[1], 1.9 * m[1])(); x.fill(); x.fillStyle = '#fff'; oval(x, px + 0.9, py - 1.3, 0.8, 0.8)(); x.fill();
        if (op < 0.8) { x.fillStyle = '#f1cfae'; x.fillRect(ex - 6, ey - 9, 12, 9 - 5.1 * op + 0.6); line(x, [[ex - 4.4, ey - 5.1 * op + 0.8], [ex + 4.4, ey - 5.1 * op + 0.8]], INK, 1.3); } x.restore();
      }
      const bi = m[2], bo = m[3]; piece(x, () => path(x, [[ex - s * 3.8, ey - 7.6 + bi], [ex + s * 0.5, ey - 9.4 + (bi + bo) / 2], [ex + s * 5, ey - 7.6 + bo], [ex + s * 4.4, ey - 5.6 + bo], [ex - s * 3.6, ey - 5.2 + bi]]), KIT.brow, { w: 1.1, shade: 0 });
    }
    piece(x, () => path(x, [[-2.4, -17], [2.4, -17], [3.8, -12.6], [0, -11], [-3.8, -12.6]]), '#f7b99a', { w: 1.4, shade: 0.1 });
    if (she) { for (const s of [-1, 1]) { line(x, [[s * 9.4, -23], [s * 12.4, -25.4]], INK, 1.4); piece(x, () => path(x, [[s * 3, -33], [s * 15, -33], [s * 18, -20], [s * 14.6, -23], [s * 9, -29]]), KIT.hair, { w: 1.6, shade: 0.2 }); } }
    if (!hat(x, kit, t)) { // sou'wester
    const fl = Math.sin(t * 6) * 0.6; piece(x, () => path(x, [[-13, -28], [-14, -40], [-7, -49], [0, -50.5], [7, -49], [14, -40], [13, -28]]), '#f6bd22', { w: 2.3, tex: 0.12 });
    piece(x, () => path(x, [[-14, -31], [0, -34], [14, -31], [24, -25 + fl], [21, -21.5 + fl], [9, -26.6], [0, -27.6], [-9, -26.6], [-21, -21.5 - fl], [-24, -25 - fl]]), '#ffce3a', { w: 2.3 });
    line(x, [[-18, -26], [-8, -29.4], [0, -30.4], [8, -29.4], [18, -26]], 'rgba(140,70,5,.75)', 0.8, [2, 1.6]); line(x, [[0, -50], [0, -34]], 'rgba(140,70,5,.6)', 0.8); piece(x, () => { x.beginPath(); x.arc(0, -41, 3.4, 0, TAU); }, '#cf3b2a', { w: 1.3, shade: 0 }); line(x, [[0, -43], [0, -39.4]], '#fff', 0.9); line(x, [[-1.8, -40.4], [0, -39.2], [1.8, -40.4]], '#fff', 0.9); }
    x.restore();
    if (!behind.includes('L')) arm(x, -11.5, -49 + br, L, o.bendL ?? 1, o.heldL); if (!behind.includes('R')) arm(x, 11.5, -49 + br, Rr, o.bendR ?? -1, o.heldR);
    x.restore();
  }

  // Gull, about 40 high; o: mood 'duz'|'ciglik'|'mutlu', drum, t, flap 0..1
  function gull(x, o = {}) {
    const t = o.t || 0, cry = o.mood === 'ciglik', bob = Math.sin(t * 5) * 0.6, dr = o.drum ? Math.sin(t * 15) : 0; x.save(); x.rotate(o.lean || 0);
    for (const s of [-1, 1]) { line(x, [[s * 3.4, -9], [s * 3.6, -1]], INK, 3.4); line(x, [[s * 3.4, -9], [s * 3.6, -1]], '#ff9a2e', 1.7); piece(x, () => path(x, [[s * 3.6 - 3.4, 0.6], [s * 3.6, -2.4], [s * 3.6 + 3.4, 0.6]]), '#ff9a2e', { w: 1.2, shade: 0 }); }
    piece(x, () => path(x, [[-6, -8], [-17, -7], [-15, -11], [-7, -15]]), '#46505c', { w: 1.8 });
    piece(x, () => path(x, [[-9, -9], [-11, -20], [-6, -28], [6, -28], [11, -20], [9, -9], [0, -6]]), '#fbfaf3', { w: 2.1, shade: 0.2 });
    if (o.drum) { piece(x, rr(x, -9, -17, 18, 11, 2), '#cf3b2a', { w: 1.8 }); for (let i = -2; i < 3; i++) line(x, [[i * 4 - 2, -15], [i * 4, -8], [i * 4 + 2, -15]], '#ffe2a8', 0.9); piece(x, oval(x, 0, -17, 9.4, 2.9), '#fff3d6', { w: 1.6, shade: 0 }); }
    for (const s of [-1, 1]) {
      const up = o.flap != null ? o.flap : 0, a = o.drum ? 0.5 + 0.45 * dr * s : cry ? 1.9 + Math.sin(t * 30) * 0.3 : 0.1 + up * 1.7; x.save(); x.translate(s * 8.6, -23); x.scale(s, 1); x.rotate(-a);
      if (o.drum) { line(x, [[2, 11], [-3, 19]], INK, 2.8); line(x, [[2, 11], [-3, 19]], '#d8a05a', 1.4); }
      piece(x, () => path(x, [[-2, -3], [4, -1], [7, 8], [5, 17], [2, 14], [0, 16], [-2, 9]]), '#9fb0bc', { w: 1.8 }); line(x, [[3, 12], [4.6, 5]], INK, 0.8); x.restore();
    }
    x.save(); x.translate(0, -28 + bob); x.rotate(cry ? Math.sin(t * 34) * 0.05 : Math.sin(t * 3) * 0.06);
    piece(x, () => path(x, [[-8, 2], [-9.6, -7], [-6, -14.6], [6, -14.6], [9.6, -7], [8, 2], [0, 4]]), '#fffef8', { w: 2.1, shade: 0.14 });
    for (const s of [-1, 1]) { const e = oval(x, s * 4, -7, cry ? 3.3 : 2.7, cry ? 3.9 : 3); if (o.mood !== 'mutlu') piece(x, e, '#ffe87a', { w: 1.3, shade: 0 }); if (o.mood === 'mutlu') { line(x, [[s * 4 - 2.5, -6], [s * 4, -8.6], [s * 4 + 2.5, -6]], INK, 1.4); } else { x.fillStyle = INK; oval(x, s * 4 + (o.lookX || 0), -7, cry ? 0.9 : 1.4, cry ? 0.9 : 1.6)(); x.fill(); } }
    if (cry) { piece(x, () => path(x, [[-3.6, -3], [0, -5.6], [3.6, -3], [2.4, 8], [0, 9.4], [-2.4, 8]]), '#ff9a2e', { w: 1.5, shade: 0 }); piece(x, oval(x, 0, 2, 1.9, 4.6), '#7a1720', { w: 1, shade: 0 }); } else { piece(x, () => path(x, [[-3.4, -3.6], [0, -5.6], [3.4, -3.6], [1.6, 2.8], [0, 4], [-1.6, 2.8]]), '#ff9a2e', { w: 1.5, shade: 0 }); x.fillStyle = '#d8402c'; oval(x, 0, 1.6, 1, 0.9)(); x.fill(); }
    piece(x, () => path(x, [[-7, -13], [-6, -18.4], [6, -18.4], [7, -13]]), '#27476b', { w: 1.6 }); piece(x, rr(x, -8, -14.6, 16, 3.2, 1.4), '#fff', { w: 1.4, shade: 0 }); piece(x, oval(x, 0, -19.6, 2, 2), '#cf3b2a', { w: 1.2, shade: 0 });
    x.restore(); x.restore();
  }
  // Sidekicks other than the gull: same options as gull()
  const PALS = {
    kopek: { a: '#d99a55', b: '#fff0d6', ear: '#8a5228', nose: '#2a1a14', ears: 'sarkik', tail: 1 }, kedi: { a: '#8c93a3', b: '#eef0f2', ear: '#6d7485', nose: '#f29aa0', ears: 'sivri', tail: 1 }, penguen: { a: '#2c3648', b: '#fbfaf3', ear: '', nose: '#ff9a2e', ears: '', beak: 1 },
    robot: { a: '#7fb7bd', b: '#cfe6e6', ear: '#e4572e', nose: '#33485a', ears: 'anten', box: 1 }, kurbaga: { a: '#69b045', b: '#e6f0b0', ear: '#69b045', nose: '#3c6e28', ears: 'goz' }, maymun: { a: '#8a5a38', b: '#f0cfa4', ear: '#f0cfa4', nose: '#5a3420', ears: 'yan', tail: 1 },
  };
  function pal(x, kind, o = {}) {
    const c = PALS[kind]; if (!c) return gull(x, o);
    const t = o.t || 0, cry = o.mood === 'ciglik', joy = o.mood === 'mutlu', bob = Math.sin(t * 5) * 0.6, dr = o.drum ? Math.sin(t * 15) : 0, hop = o.walk != null ? Math.abs(Math.sin(o.walk)) * 3 : 0; x.save(); x.rotate(o.lean || 0); x.translate(0, -hop);
    if (c.tail) { const w = Math.sin(t * (joy ? 16 : 5)) * 4; line(x, [[8, -10], [16, -14], [19 + w, -25]], INK, 5.4); line(x, [[8, -10], [16, -14], [19 + w, -25]], c.a, 3); }
    for (const s of [-1, 1]) { const u = o.walk != null ? Math.max(0, Math.sin(o.walk + (s > 0 ? 0 : 3.14))) * 3 : 0; piece(x, oval(x, s * 5, -1.6 - u, 4.6, 2.8), c.beak ? c.nose : c.a, { w: 1.7, shade: 0.1 }); }
    if (c.box) { piece(x, rr(x, -10, -26, 20, 23, 4), c.a, { w: 2.1 }); piece(x, rr(x, -6, -20, 12, 9, 1.6), '#26303f', { w: 1.3, shade: 0 }); line(x, [[-4, -15], [-2, -15], [-0.5, -18], [1, -12.5], [2, -15], [4, -15]], cry ? '#ff5a3c' : '#7dffb0', 1); } else { piece(x, () => path(x, [[-9.5, -4], [-11.5, -16], [-7, -27], [7, -27], [11.5, -16], [9.5, -4], [0, -2]]), c.a, { w: 2.1, shade: 0.24 }); piece(x, () => path(x, [[-5.6, -4.6], [-6.6, -14], [-4, -21], [4, -21], [6.6, -14], [5.6, -4.6], [0, -3.6]]), c.b, { w: 0.01, shade: 0 }); }
    if (o.drum) { piece(x, rr(x, -9, -17, 18, 11, 2), '#cf3b2a', { w: 1.8 }); piece(x, oval(x, 0, -17, 9.4, 2.9), '#fff3d6', { w: 1.6, shade: 0 }); }
    for (const s of [-1, 1]) { const a = o.drum ? 0.5 + 0.45 * dr * s : cry ? 2.2 + Math.sin(t * 30) * 0.3 : 0.2 + (o.flap || 0) * 1.7; x.save(); x.translate(s * 9, -22); x.scale(s, 1); x.rotate(-a); piece(x, () => path(x, [[-2.4, -2], [2.6, -2], [4.2, 8], [2, 13.5], [-2, 13]]), c.a, { w: 1.8, shade: 0.15 }); x.restore(); }
    x.save(); x.translate(0, -29 + bob); x.rotate(cry ? Math.sin(t * 34) * 0.05 : Math.sin(t * 3) * 0.06);
    if (c.ears === 'sivri') for (const s of [-1, 1]) piece(x, () => { x.beginPath(); x.moveTo(s * 3, -14); x.lineTo(s * 11, -22); x.lineTo(s * 11.5, -8); x.closePath(); }, c.a, { w: 1.9 }); if (c.ears === 'yan') for (const s of [-1, 1]) piece(x, oval(x, s * 12, -7, 4.4, 5), c.ear, { w: 1.8 }); if (c.ears === 'anten') { line(x, [[0, -14], [0, -22]], INK, 2.6); piece(x, oval(x, 0, -23, 2.6, 2.6), c.ear, { w: 1.5, shade: 0 }); } if (c.ears === 'goz') for (const s of [-1, 1]) piece(x, oval(x, s * 6, -15, 5.4, 5.4), c.a, { w: 1.9 });
    if (c.box) piece(x, rr(x, -12, -15, 24, 18, 5), c.b, { w: 2.1, shade: 0.14 }); else piece(x, () => path(x, [[-9.5, 3], [-12.4, -6], [-8, -15.4], [8, -15.4], [12.4, -6], [9.5, 3], [0, 5]]), c.a, { w: 2.1, shade: 0.16 });
    if (!c.box) { piece(x, c.beak ? () => path(x, [[-8, 2], [-9.4, -6], [-5, -11], [0, -8], [5, -11], [9.4, -6], [8, 2], [0, 4]]) : oval(x, 0, -0.6, 6.6, 4.6), c.b, { w: 0.01, shade: 0 }); }
    if (c.ears === 'sarkik') for (const s of [-1, 1]) piece(x, () => path(x, [[s * 7, -14.6], [s * 13, -14], [s * (16 + (cry ? 4 : 0)), cry ? -9 : -2], [s * 12.6, cry ? -6 : 3], [s * 9.6, -5]]), c.ear, { w: 1.8 });
    const ey = c.ears === 'goz' ? -15.4 : -7.4, ex = c.ears === 'goz' ? 6 : 4.8; for (const s of [-1, 1]) { if (joy) line(x, [[s * ex - 2.6, ey + 1], [s * ex, ey - 1.8], [s * ex + 2.6, ey + 1]], INK, 1.5); else { piece(x, oval(x, s * ex, ey, cry ? 3.7 : 3, cry ? 4.2 : 3.3), '#fff', { w: 1.3, shade: 0 }); x.fillStyle = INK; oval(x, s * ex + (o.lookX || 0), ey, cry ? 1 : 1.7, cry ? 1 : 1.9)(); x.fill(); } }
    if (c.beak) { piece(x, () => path(x, [[-3.4, -3.6], [0, -5.2], [3.4, -3.6], [1.4, cry ? 5 : 1.4], [0, cry ? 6.4 : 2.4], [-1.4, cry ? 5 : 1.4]]), c.nose, { w: 1.4, shade: 0 }); if (cry) piece(x, oval(x, 0, 1.4, 1.5, 3.2), '#7a1720', { w: 0.9, shade: 0 }); } else { if (!c.box) piece(x, oval(x, 0, -3, 2.2, 1.5), c.nose, { w: 1, shade: 0 }); if (cry) piece(x, oval(x, 0, 2.2, 3.6, 4.2), '#7a1720', { w: 1.4, shade: 0 }); else if (joy) piece(x, () => { x.beginPath(); x.moveTo(-3.6, -0.6); x.quadraticCurveTo(0, 5.6, 3.6, -0.6); x.closePath(); }, '#7a1720', { w: 1.2, shade: 0 }); else line(x, [[-2.6, 0.6], [0, 1.6], [2.6, 0.6]], INK, 1.2); }
    x.restore(); x.restore();
  }
  const glove = (x, h) => piece(x, oval(x, h[0], h[1], 4.6, 4.4), KIT.glove, { w: 1.8, shade: 0 });
  root.InkActors = { captain, arm, glove, gull, pal, KITS, PALS, oar, brush, piece, path, line, INK };
})(window);
