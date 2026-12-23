// Draws one frame of a lantern-doll or clay-friend story: world uniforms, falling snow or rain, steam, golden word captions, soft transitions.
(function (root) {
  const { cl, mix, ez, hash } = root.InkStory.helpers, FPS = 30;
  const pad = (rows, n, w) => { const o = new Float32Array(n * w); rows.slice(0, n).forEach((r, i) => o.set(r.slice(0, w), i * w)); return o; };

  function uniforms(s, T) {
    const L = s.look, P = s.M.prims.slice(0, 120), G = s.M.groups.slice(0, 14), snowOut = L.outC && L.room ? (L.snow ? 1 : 0) : L.snow;
    return { T, focal: s.cam.focal, camP: s.cam.pos, camM: s.cam.M, sunD: L.sunD, sunC: L.sunC, skyLo: L.skyLo, skyHi: L.skyHi, fogC: L.fogC, ambC: L.ambC, wallC: L.wallC, floorC: L.floorC, houseC: L.houseC, roofC: L.roofC, discC: L.discC, cloudC: L.cloudC || [0, 0, 0], clouds: L.clouds || 0, leaves: L.leaves || 0, dust: L.dust || 0, fogD: L.fogD, stars: L.stars, snow: snowOut, lit: L.lit, storm: L.storm, hills: L.hills, disc: L.disc, ground: L.ground, room: L.room, wallT: L.wallT, win: L.win, vill: L.vill, trees: L.trees, scroll: L.scroll || 0,
      nL: s.lights.length, Lp: pad(s.lights.map(([p, w]) => [...p, w]), 8, 4), Lc: pad(s.lights.map(([, , c, sh]) => [...c, sh]), 8, 4),
      nPrim: P.length, nGrp: G.length, pA: pad(P.map((p) => [...p.pos, p.t]), 120, 4), pQ: pad(P.map((p) => p.q), 120, 4), pS: pad(P.map((p) => p.s), 120, 4), pC: pad(P.map((p) => [...p.c, p.mat]), 120, 4), pK: pad(P.map((p) => [p.k, 0, 0, 0]), 120, 4), gB: pad(G.map((g) => [...g.c, g.R]), 14, 4), gR: pad(G.map((g) => [g.a, Math.min(g.b, 120), 0, 0]), 14, 4) };
  }

  const dot = (x, a, b, r, c, al) => { const g = x.createRadialGradient(a, b, 0, a, b, r); g.addColorStop(0, `rgba(${c},${al})`); g.addColorStop(0.45, `rgba(${c},${al * 0.7})`); g.addColorStop(1, `rgba(${c},0)`); x.fillStyle = g; x.fillRect(a - r, b - r, r * 2, r * 2); };
  function air(x, s, T) {
    const n = { kar: 90, yagmur: 80, toz: 34, yaprak: 11 }[s.fall], day = !s.look.night;
    for (let i = 0; i < n; i++) { const z = hash(i * 7), near = z > 0.93 ? 3.2 : 1;
      if (s.fall === 'yagmur') { const u = (T * (1.3 + z) + hash(i * 3)) % 1, X = hash(i * 13) * 1250 - 60 - u * 90, Y = u * 2100 - 90; x.strokeStyle = `rgba(190,215,240,${0.1 + 0.2 * z})`; x.lineWidth = 1 + z * 1.8; x.beginPath(); x.moveTo(X, Y); x.lineTo(X - 5, Y + 60 + 50 * z); x.stroke(); continue; }
      if (s.fall === 'yaprak') { const sp = 0.07 + 0.05 * z, u = (hash(i * 3) + T * sp) % 1, X = ((hash(i * 11) * 1300 + T * 34 + Math.sin(T * 1.1 + i * 2) * 70) % 1300) - 110, r = 9 + 15 * z; x.save(); x.translate(X, u * 2060 - 70); x.rotate(T * (0.7 + z) + i); x.scale(1, 0.35 + 0.65 * Math.abs(Math.sin(T * 1.6 + i * 3))); x.fillStyle = `rgba(${day ? '190,92,24' : '150,44,18'},${0.4 + 0.45 * hash(i)})`; x.beginPath(); x.moveTo(-r * 1.3, 0); x.quadraticCurveTo(-r * 0.2, -r * 0.95, r * 1.3, 0); x.quadraticCurveTo(-r * 0.2, r * 0.95, -r * 1.3, 0); x.fill(); x.restore(); continue; }
      const snow = s.fall === 'kar', v = snow ? 0.05 + 0.07 * z : -0.012 - 0.015 * z, u = (((hash(i * 3) + T * v * near) % 1) + 1) % 1, X = ((hash(i * 11) * 1200 + Math.sin(T * (0.5 + z * 0.6) + i) * 40 + T * (snow ? 14 : 5)) % 1200) - 60; dot(x, X, u * 2000 - 40, (snow ? 4 + 7 * z : 3 + 4 * z) * near, snow ? '235,243,255' : '255,226,170', (snow ? 0.75 : day ? 0.35 : 0.5 + 0.3 * Math.sin(T * 1.4 + i)) / (near > 1 ? 3.2 : 1)); }
    if (s.sparks) for (let i = 0; i < 16; i++) { const u = (T * (0.35 + 0.3 * hash(i)) + hash(i * 5)) % 1, q = s.cam.project([s.sparks[0] + (hash(i * 3) - 0.5) * 0.9 + 0.15 * Math.sin(T * 2 + i), s.sparks[1] - 0.1 + u * 1.3, s.sparks[2] + 0.3 * u]); dot(x, q.x, q.y, 6, '255,170,70', 0.95 * (1 - u)); }
    for (const [P, k] of s.steam) if (k > 0.02) for (let i = 0; i < 9; i++) { const u = (T * 0.16 + i / 9) % 1, q = s.cam.project([P[0] + 0.1 * Math.sin(u * 5 + i + T * 0.4) * (0.3 + u) + u * 0.12, P[1] + u * 1.5 * k ** 0.5, P[2]]); dot(x, q.x, q.y, q.k * (0.08 + 0.26 * u) * k ** 0.5, s.look.night ? '200,190,190' : '255,245,235', 0.26 * Math.sin(Math.PI * u) ** 0.8); }
  }

  // Two or three words at a time; the word being spoken is golden
  function groups(line) {
    const out = []; let cur = null;
    for (const w of line.words) { if (!cur || cur.words.length >= 3 || cur.len + w.text.length > 15) { cur = { words: [], len: 0, start: w.start }; out.push(cur); } cur.words.push(w); cur.len += w.text.length + 1; if (/[.,:!?…]$/.test(w.text)) cur.len = 99; }
    out.forEach((c, i) => { c.to = out[i + 1] ? out[i + 1].start : line.end + 0.25; }); return out;
  }
  function caption(x, c, T, y, lang) {
    const W = c.words.map((w) => w.text.toLocaleUpperCase(lang)); let size = 74; const font = () => { x.font = `800 ${size}px Jost`; }; x.save(); font(); x.textBaseline = 'middle'; x.lineJoin = 'round'; let gap = size * 0.3, full = W.reduce((n, w) => n + x.measureText(w).width, 0) + gap * (W.length - 1);
    if (full > 940) { size *= 940 / full; font(); gap = size * 0.3; full = W.reduce((n, w) => n + x.measureText(w).width, 0) + gap * (W.length - 1); }
    x.globalAlpha = ez(cl((T - c.start + 0.05) / 0.12)); let a = 540 - full / 2, on = c.words.findLastIndex((w) => T >= w.start - 0.03); if (on < 0) on = 0;
    W.forEach((w, i) => { const m = x.measureText(w).width; x.strokeStyle = 'rgba(18,10,8,.55)'; x.lineWidth = 17; x.strokeText(w, a, y + 4); x.strokeStyle = '#1a100c'; x.lineWidth = 10; x.strokeText(w, a, y); x.fillStyle = i === on ? '#f0b93a' : '#fffaf0'; x.fillText(w, a, y); a += m + gap; }); x.restore();
  }

  // Clay friend: small, quiet, sentence-case subtitles, one phrase at a time
  function phrases(line) {
    const out = []; let cur = null; for (const w of line.words) { if (!cur || cur.len + w.text.length > 27) { cur = { words: [], len: 0, start: w.start }; out.push(cur); } cur.words.push(w); cur.len += w.text.length + 1; if (/[.!?…]$/.test(w.text) || (/,$/.test(w.text) && cur.len > 14)) cur.len = 99; }
    for (let i = 1; i < out.length; i++) { const a = out[i - 1], b = out[i]; if (b.words.length === 1 && a.words.length > 2 && !/[.!?…]$/.test(a.words.at(-1).text)) { b.words.unshift(a.words.pop()); b.start = b.words[0].start; } } // no lonely last word
    out.forEach((c, i) => { c.to = out[i + 1] ? out[i + 1].start : line.end + 0.45; }); return out;
  }
  function subtitle(x, c, T, y) { const s = c.words.map((w) => w.text).join(' '); x.save(); x.globalAlpha = ez(cl((T - c.start + 0.05) / 0.14)) * ez(cl((c.to - T) / 0.1)); x.font = '700 50px Jost'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.shadowColor = 'rgba(0,0,0,.75)'; x.shadowBlur = 14; x.shadowOffsetY = 2; x.fillStyle = '#fff'; x.fillText(s, 540, y); x.shadowBlur = 5; x.fillText(s, 540, y); x.restore(); }

  function create(canvas, plan) {
    const E = root.InkEngine.create(canvas, 'fener'), S = root.InkGuide.make(plan.story), shots = plan.shots; kil = plan.story.gorunum === 'kil'; shots.forEach((q) => { q.caps = kil ? phrases(q) : groups(q); });
    return {
      engine: E,
      draw(T) {
        let k = shots.findIndex((q) => T < q.to); if (k < 0) k = shots.length - 1; const q = shots[k], t = T - q.from, D = q.to - q.from, s = S.stage(k, { T, t, D, p: cl(t / D), shots }), me = S.info(k), nx = shots[k + 1] && S.info(k + 1).tr, out = q.to - T;
        const { x } = E.layers.over; x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, 1080, 1920); air(x, s, T); const len = (tr) => (tr === 'fade' ? 0.45 : 0.14), fade = kil ? Math.max(0, 1 - T / 0.8, 1 - (shots[shots.length - 1].to - T) / 0.9) : Math.max(nx && out < len(nx) ? 1 - out / len(nx) : 0, me.tr && t < len(me.tr) ? 1 - t / len(me.tr) : 0);
        if (fade > 0) { x.globalCompositeOperation = 'destination-out'; x.fillStyle = `rgba(0,0,0,${fade})`; x.fillRect(0, 0, 1080, 1920); x.globalCompositeOperation = 'source-over'; } const c = q.caps.find((o) => T >= o.start - 0.05 && T < o.to); if (c) (kil ? subtitle : caption)(x, c, T, me.y, plan.lang);
        E.frame({ world: uniforms(s, T), dof: { focus: s.focus, dof: s.dof * 1.5 }, final: { flash: 0, blurX: 0, zoomB: 0, fade: ez(fade) * 0.96, sat: 1.08, tint: [1.02, 1, 0.98] } });
      },
    };
  }
  root.InkLanternPlayer = { create, FPS, groups };
})(window);
