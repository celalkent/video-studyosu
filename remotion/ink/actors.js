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
    stroke(INK, 11.4); stroke('#f2b51d', 7.4); x.save(); x.translate(0.8, 1.6); stroke('rgba(150,70,10,.35)', 2.6); x.restore();
    const a = Math.atan2(h[1] - ey, h[0] - ex); x.save(); x.translate(h[0], h[1]); x.rotate(a); piece(x, rr(x, -6.5, -4.6, 3.6, 9.2, 1), '#dfe7e4', { w: 1.4, shade: 0 }); piece(x, oval(x, 0.6, 0, 4.6, 4.3), '#33485a', { w: 1.7, shade: 0 }); line(x, [[1, -2.2], [4, -1.5]], 'rgba(255,255,255,.35)', 0.8); x.restore();
  }
  // Face expressions: eyes (open amount), pupil size, brows [inner, outer] heights, mouth
  const MOOD = { duz: [1, 1, 0, 0, 'cizgi'], kisik: [0.42, 1, 1.6, -0.4, 'yan'], saskin: [1.32, 0.62, -3.4, -3, 'o'], korku: [1.25, 0.5, -3.6, 0.6, 'dis'], mutlu: [0.12, 1, -2, -1, 'gulus'], kararli: [0.62, 1, 2.6, -1.4, 'cizgi'], uyku: [0.04, 1, 0.5, 0.8, 'cizgi'], sus: [1.1, 0.9, -1.8, -0.6, 'sus'] };

  function captain(x, o = {}) {
    const m = MOOD[o.mood] || MOOD.duz, t = o.t || 0, br = Math.sin(t * 2.6) * 0.5, look = o.look || [0, 0], L = o.armL || [-19, -34], Rr = o.armR || [19, -34], lean = o.lean || 0;
    x.save(); x.rotate(lean * 0.3);
    // boots and legs
    for (const s of [-1, 1]) { piece(x, rr(x, s * 6.5 - 3.6, -24, 7.2, 18, 2), '#2d4a63'); piece(x, () => path(x, [[s * 6.5 - 4.6, -13], [s * 6.5 + 4.6, -13], [s * 6.5 + 5, -3], [s * 6.5 + s * 7.5, 0.5], [s * 6.5 - s * 5.5, 0.6], [s * 6.5 - 4.8, -5]]), '#d5452f', { w: 2 }); line(x, [[s * 6.5 - 4, -10.4], [s * 6.5 + 4, -10.4]], '#ffe0c0', 1.2); }
    // coat tail blown by the wind
    const wv = (k) => Math.sin(t * 5 + k) * 1.8 + (o.wind || 0) * 5; piece(x, () => path(x, [[-13, -42], [13, -42], [18 + wv(0), -14], [12 + wv(1), -11], [5 + wv(2) * 0.6, -14], [-3 + wv(3) * 0.5, -11], [-12 + wv(4) * 0.4, -13], [-18 + wv(5) * 0.3, -14]]), '#d99412', { tex: 0.14 });
    const behind = o.back || [];
    if (behind.includes('L')) arm(x, -11.5, -49 + br, L, o.bendL ?? 1, o.heldL); if (behind.includes('R')) arm(x, 11.5, -49 + br, Rr, o.bendR ?? -1, o.heldR);
    // torso: raincoat over a striped jersey
    x.save(); x.rotate(lean * 0.25);
    const torso = () => path(x, [[-9, -56 + br], [9, -56 + br], [15, -50 + br], [15.5, -32], [15, -20], [6, -18.5], [-6, -18.5], [-15, -20], [-15.5, -32], [-15, -50 + br]]);
    piece(x, torso, '#f6bd22', { w: 2.3, tex: 0.12 }); x.save(); torso(); x.clip();
    x.fillStyle = '#f3efe2'; path(x, [[-5, -60], [5, -60], [4, -40], [0, -30], [-4, -40]]); x.fill(); x.fillStyle = '#27476b'; for (let i = 0; i < 6; i++) x.fillRect(-8, -56 + i * 4.4 + br, 16, 2);
    line(x, [[-5.6, -58], [-4.4, -42], [0, -30], [0, -18]], INK, 1.5); line(x, [[5.6, -58], [4.4, -42], [0, -30]], INK, 1.5);
    x.fillStyle = '#dfe9e6'; x.fillRect(-17, -27, 34, 3.4); x.strokeStyle = INK; x.lineWidth = 0.8; x.strokeRect(-17, -27, 34, 3.4); // reflective band
    line(x, [[-13, -47], [-13, -22]], 'rgba(120,60,5,.6)', 0.7, [2, 1.6]); line(x, [[13, -47], [13, -22]], 'rgba(120,60,5,.6)', 0.7, [2, 1.6]); x.restore();
    for (const s of [-1, 1]) { piece(x, rr(x, s * 8.6 - 3.6, -38, 7.2, 7, 1), '#e8a916', { w: 1.2 }); piece(x, oval(x, s * 8.6, -35.6, 0.9, 0.9), '#8a5a10', { w: 0.6, shade: 0 }); }
    for (let i = 0; i < 2; i++) piece(x, rr(x, -4.6, -29 + i * 6 + 5, 9.2, 1.9, 0.9), '#8c5a2b', { w: 0.9, shade: 0 });
    line(x, [[-14, -52], [-4, -40], [10, -31], [15, -29]], '#5b3a1f', 2.6); line(x, [[-14, -52], [-4, -40], [10, -31], [15, -29]], '#c08a4c', 1.2, [2, 1.4]); // rope over the shoulder
    piece(x, () => path(x, [[-11, -57], [0, -54], [11, -57], [12, -52], [0, -48], [-12, -52]]), '#cf3b2a', { w: 1.8 }); x.restore();
    // head
    x.save(); x.translate(lean * 14, -57 + br * 0.8); x.rotate((o.tilt || 0) + lean * 0.2);
    piece(x, () => path(x, [[-15, -4], [-17, -20], [-13, -36], [0, -41], [13, -36], [17, -20], [15, -4], [0, 1]]), '#ffe9cf', { w: 2.4, shade: 0.16 });
    x.fillStyle = 'rgba(235,110,80,.4)'; oval(x, -10.5, -12, 3.6, 2.3)(); x.fill(); oval(x, 10.5, -12, 3.6, 2.3)(); x.fill();
    // beard: ginger, combed with ink strokes
    const jaw = o.talk ? Math.abs(Math.sin(t * 17)) * 2.2 : 0;
    piece(x, () => path(x, [[-17, -15], [-12, -10], [-5, -11], [0, -9.6], [5, -11], [12, -10], [17, -15], [18, -3], [12, 5 + jaw], [6, 3 + jaw], [0, 9 + jaw], [-6, 3 + jaw], [-12, 5 + jaw], [-18, -3]]), '#d9642a', { w: 2.1, shade: 0.3 });
    for (const [a, b] of [[-12, -13], [-8, -9], [-4, -4.4], [4, 4.4], [8, 9], [12, 13]]) line(x, [[a, -6], [b, 1 + jaw]], 'rgba(90,25,8,.75)', 0.8);
    const mth = o.mouth || m[4];
    if (mth === 'o') piece(x, oval(x, 0, -5, 2.6, 3.3 + jaw * 0.4), '#4a1216', { w: 1.3, shade: 0 }); else if (mth === 'gulus') { piece(x, () => { x.beginPath(); x.moveTo(-6, -7.4); x.quadraticCurveTo(0, -5.6, 6, -7.4); x.quadraticCurveTo(4, 0.6 + jaw, 0, 0.6 + jaw); x.quadraticCurveTo(-4, 0.6 + jaw, -6, -7.4); x.closePath(); }, '#4a1216', { w: 1.3, shade: 0 }); x.fillStyle = '#fff'; x.fillRect(-3.8, -6.3, 7.6, 1.7); } else if (mth === 'dis') { piece(x, rr(x, -5.6, -7.4, 11.2, 4.6, 1.8), '#fff', { w: 1.3, shade: 0 }); for (let i = -2; i < 3; i++) line(x, [[i * 2.1, -7], [i * 2.1, -3.2]], INK, 0.6); } else if (mth === 'yan') line(x, [[-4, -4.4], [1, -4.2], [5, -6.4]], INK, 1.5); else if (jaw > 0.3) piece(x, oval(x, 0, -4.8, 3.4, 0.7 + jaw * 0.7), '#4a1216', { w: 1.1, shade: 0 }); else line(x, [[-3.6, -4.8], [3.6, -4.8]], INK, 1.5);
    piece(x, () => path(x, [[0, -12.6], [-5, -13], [-11, -9], [-14.5, -10.6], [-11, -6.4], [-4, -7.4], [0, -9.4], [4, -7.4], [11, -6.4], [14.5, -10.6], [11, -9], [5, -13]]), '#f08a3c', { w: 1.6, shade: 0.15 });
    // eyes
    const bl = m[0] < 1.2 && (t * 0.37 + 0.6) % 1 < 0.035 ? 0.08 : 1;
    for (const s of [-1, 1]) {
      const ex = s * 6, ey = -20.5, op = m[0] * bl;
      if (op < 0.2) { line(x, o.mood === 'mutlu' ? [[ex - 3.6, ey + 1], [ex, ey - 2.2], [ex + 3.6, ey + 1]] : [[ex - 3.6, ey], [ex, ey + 1.2], [ex + 3.6, ey]], INK, 1.7); } else {
        const e = oval(x, ex, ey, 4.1, 5.1 * Math.min(op, 1.25)); piece(x, e, '#fff', { w: 1.5, shade: 0 }); x.save(); e(); x.clip();
        const px = ex + look[0] * 1.7, py = ey + look[1] * 2; x.fillStyle = '#1f7d74'; oval(x, px, py, 2.8 * m[1] + 0.2, 3.3 * m[1] + 0.2)(); x.fill(); x.fillStyle = '#0c1a1a'; oval(x, px, py, 1.6 * m[1], 1.9 * m[1])(); x.fill(); x.fillStyle = '#fff'; oval(x, px + 0.9, py - 1.3, 0.8, 0.8)(); x.fill();
        if (op < 0.8) { x.fillStyle = '#f1cfae'; x.fillRect(ex - 6, ey - 9, 12, 9 - 5.1 * op + 0.6); line(x, [[ex - 4.4, ey - 5.1 * op + 0.8], [ex + 4.4, ey - 5.1 * op + 0.8]], INK, 1.3); } x.restore();
      }
      const bi = m[2], bo = m[3]; piece(x, () => path(x, [[ex - s * 3.8, ey - 7.6 + bi], [ex + s * 0.5, ey - 9.4 + (bi + bo) / 2], [ex + s * 5, ey - 7.6 + bo], [ex + s * 4.4, ey - 5.6 + bo], [ex - s * 3.6, ey - 5.2 + bi]]), '#b34a1c', { w: 1.1, shade: 0 });
    }
    piece(x, () => path(x, [[-2.4, -17], [2.4, -17], [3.8, -12.6], [0, -11], [-3.8, -12.6]]), '#f7b99a', { w: 1.4, shade: 0.1 });
    // sou'wester
    const fl = Math.sin(t * 6) * 0.6; piece(x, () => path(x, [[-13, -28], [-14, -40], [-7, -49], [0, -50.5], [7, -49], [14, -40], [13, -28]]), '#f6bd22', { w: 2.3, tex: 0.12 });
    piece(x, () => path(x, [[-14, -31], [0, -34], [14, -31], [24, -25 + fl], [21, -21.5 + fl], [9, -26.6], [0, -27.6], [-9, -26.6], [-21, -21.5 - fl], [-24, -25 - fl]]), '#ffce3a', { w: 2.3 });
    line(x, [[-18, -26], [-8, -29.4], [0, -30.4], [8, -29.4], [18, -26]], 'rgba(140,70,5,.75)', 0.8, [2, 1.6]); line(x, [[0, -50], [0, -34]], 'rgba(140,70,5,.6)', 0.8); piece(x, () => { x.beginPath(); x.arc(0, -41, 3.4, 0, TAU); }, '#cf3b2a', { w: 1.3, shade: 0 }); line(x, [[0, -43], [0, -39.4]], '#fff', 0.9); line(x, [[-1.8, -40.4], [0, -39.2], [1.8, -40.4]], '#fff', 0.9);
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
  const glove = (x, h) => piece(x, oval(x, h[0], h[1], 4.6, 4.4), '#33485a', { w: 1.8, shade: 0 });
  root.InkActors = { captain, arm, glove, gull, oar, brush, piece, path, line, INK };
})(window);
