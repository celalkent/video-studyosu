// Turns the staged shot of a moment into one finished frame: uniforms, actor layers, spray, captions, transitions.
(function (root) {
  const { cl, mix, ez, seg, hash, noise } = root.InkStory.helpers, A = root.InkActors, FPS = 30;
  const pad = (rows, n, w) => { const o = new Float32Array(n * w); rows.slice(0, n).forEach((r, i) => o.set(r.slice(0, w), i * w)); return o; };

  // Carries the sucker side along the arm without twisting it; w counts suckers (length / radius) at the four curve joins
  function frame(k) {
    const { nrm, sub } = root.InkStory.helpers, P = k.P, n = P.length, dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], tan = P.map((_, i) => nrm(sub(P[Math.min(i + 1, n - 1)], P[Math.max(i - 1, 0)]))), rad = (i) => mix(k.r0, k.r1, i / (n - 1));
    let s = nrm(k.side.map((v, a) => v - tan[0][a] * dot(k.side, tan[0]))); const out = [[...s, 0]];
    for (let i = 1; i < n; i++) { const a = tan[i - 1], b = tan[i], c = 1 + dot(a, b), h = a.map((v, j) => v + b[j]); s = nrm(s.map((v, j) => v - (h[j] * dot(s, b)) / Math.max(c, 0.05))); out.push([...s, 0]); }
    const J = (i) => (i === 0 ? P[0] : i === n - 2 ? P[n - 1] : P[i].map((v, a) => (v + P[i + 1][a]) / 2)), jr = (i) => (i === 0 ? rad(0) : i === n - 2 ? rad(n - 1) : rad(i + 0.5)); let u = 0;
    for (let i = 0; i < n - 2; i++) { const A0 = J(i), B0 = P[i + 1], D0 = J(i + 1); let L = 0, last = A0; for (let j = 1; j <= 12; j++) { const t = j / 12, q = A0.map((v, a) => mix(mix(v, B0[a], t), mix(B0[a], D0[a], t), t)); L += Math.hypot(...sub(q, last)) / mix(mix(jr(i), rad(i + 1), t), mix(rad(i + 1), jr(i + 1), t), t); last = q; } u += L; out[i + 1][3] = u; }
    return out;
  }
  function prims({ M }) { const P = M.prims.slice(0, 120), G = M.groups.slice(0, 14); return { nPrim: P.length, nGrp: G.length, pA: pad(P.map((p) => [...p.pos, p.t]), 120, 4), pQ: pad(P.map((p) => p.q), 120, 4), pS: pad(P.map((p) => p.s), 120, 4), pC: pad(P.map((p) => [...p.c, p.mat]), 120, 4), pK: pad(P.map((p) => [p.k, 0, 0, 0]), 120, 4), gB: pad(G.map((g) => [...g.c, g.R]), 14, 4), gR: pad(G.map((g) => [g.a, Math.min(g.b, 120), 0, 0]), 14, 4) }; }
  function worldUniforms(s, T) {
    const L = s.look, tents = s.tents.slice(0, 10), C = [], F = [], bs = [];
    for (const k of tents) {
      const n = k.P.length, c = [0, 1, 2].map((a) => (Math.min(...k.P.map((p) => p[a])) + Math.max(...k.P.map((p) => p[a]))) / 2);
      k.P.forEach((p, i) => { const u = i / (n - 1); C.push([p[0] + 0.004 * i * i, p[1] + 0.003 * i, p[2] + 0.005 * ((i * 7) % 3), mix(k.r0, k.r1, u)]); }); F.push(...frame(k));
      bs.push([...c, Math.max(...k.P.map((p) => Math.hypot(...p.map((v, a) => v - c[a])))) + k.r0 * 1.15]);
    }
    const I = [1, 0, 0, 0, 1, 0, 0, 0, 1];
    return { T, focal: s.cam.focal, camP: s.cam.pos, camM: s.cam.M, env: L.env, sunD: L.sunD, sunC: L.sunC, skyLo: L.skyLo, skyHi: L.skyHi, fogC: L.fogC, seaLo: L.seaLo, seaHi: L.seaHi, ambC: L.ambC, fogD: L.fogD, storm: L.storm, stars: L.stars, sunSize: L.sunSize, ...(s.M ? prims(s) : { nPrim: 0, nGrp: 0 }), ground: L.ground || 0, room: Number(s.room || 0), flatC: s.flatC || [0, 0, 0], cave: s.cave || [0, -9, 6, 3],
      nT: tents.length, C: pad(C, 60, 4), F: pad(F, 60, 4), bs: pad(bs, 10, 4), hasBoat: s.boat ? 1 : 0, boatP: s.boat?.P || [0, 0, 0], boatM: s.boat?.M || I, grease: s.grease, lamp: s.lamp,
      hasBarrel: s.barrel ? 1 : 0, barP: s.barrel?.P || [0, 0, 0], barM: s.barrel?.M || I, hasHead: s.headP ? 1 : 0, headP: s.headP || [0, 0, 0], headS: s.headS || 1, lid: s.lid || 0, gaze: s.gaze || [0, 0],
      ring: pad(s.rings, 6, 4), soapP: s.soap?.P || [0, -9, 0], soapM: s.soap?.M || I };
  }

  function weather(x, s, T, t, k) { // rain, flying drops, bubbles, sparkles: thin paint strokes over everything
    const L = s.look; x.lineCap = 'round';
    const fly = { kar: [70, 0.16, 60, '#ffffff', 3, 5], kor: [34, -0.12, 30, '#ff9a3c', 2, 4], kum: [40, 0.02, 420, '#ffe2b0', 1.5, 2.5], toz: [26, -0.03, 30, '#ffe9a8', 2, 3] }[L.hava]; // snow, embers, blown sand, motes
    if (fly && L.env !== 2) for (let i = 0; i < fly[0]; i++) { const u = (((hash(i * 3) + T * fly[1] * (0.7 + 0.8 * hash(i))) % 1) + 1) % 1, X = ((((hash(i) * 1200 + T * fly[2] * (0.6 + hash(i * 7)) + Math.sin(T * 1.3 + i) * 26) % 1200) + 1200) % 1200) - 60, r = fly[4] + fly[5] * hash(i * 9); x.globalAlpha = 0.35 + 0.5 * hash(i * 5); x.fillStyle = fly[3]; x.beginPath(); x.ellipse(X, u * 2000 - 40, r * (L.hava === 'kum' ? 4 : 1), r, 0, 0, 7); x.fill(); x.globalAlpha = 1; }
    if (s.fx) s.fx(x);
    if (L.env === 0 && (L.hava ? L.hava === 'yagmur' : L.storm > 0.5)) for (let i = 0; i < 46; i++) { const u = (T * (1.5 + hash(i)) + hash(i * 3)) % 1, z = 0.4 + hash(i * 7), X = hash(i * 13) * 1300 - 60 - u * 190, Y = u * 2100 - 90; x.strokeStyle = `rgba(255,226,170,${0.16 + 0.3 * hash(i * 5)})`; x.lineWidth = 1.5 + z * 2.4; x.beginPath(); x.moveTo(X, Y); x.lineTo(X - 11 * z, Y + 84 * z); x.stroke(); }
    if (L.env === 0 && L.warm && !L.hava) for (let i = 0; i < 22; i++) { const X = (hash(i) * 1080 + Math.sin(T * 0.7 + i) * 40), Y = 1920 * ((hash(i * 3) - T * 0.02 * (1 + hash(i))) % 1 + 1) % 1920; x.fillStyle = `rgba(255,225,190,${0.25 + 0.3 * Math.sin(T * 2 + i)})`; x.beginPath(); x.arc(X, Y, 2 + 3 * hash(i * 9), 0, 7); x.fill(); }
    if (s.bubbles) for (let i = 0; i < 26; i++) { const u = (T * (0.05 + 0.07 * hash(i)) + hash(i * 3)) % 1, r = 4 + 13 * hash(i * 7) ** 2, X = hash(i * 11) * 1080 + Math.sin(T * 1.6 + i) * 16, Y = 1960 - u * 1700; const q = s.cam.project([0, 0, 0]); if (s.bubbles === 1 && Y < q.y + 30) continue; x.strokeStyle = 'rgba(190,255,240,.55)'; x.lineWidth = 2.2; x.beginPath(); x.arc(X, Y, r, 0, 7); x.stroke(); x.beginPath(); x.arc(X, Y, r * 0.6, 3.6, 4.6); x.stroke(); }
    if (s.bub) for (const [X, Y, Z, r] of s.bub) { const q = s.cam.project([X, Y, Z]), R = r * q.k; if (R < 2) continue; const g = x.createRadialGradient(q.x - R * 0.3, q.y - R * 0.35, R * 0.1, q.x, q.y, R); g.addColorStop(0, 'rgba(255,255,255,.12)'); g.addColorStop(0.75, 'rgba(190,240,255,.16)'); g.addColorStop(1, 'rgba(255,190,240,.5)'); x.fillStyle = g; x.beginPath(); x.arc(q.x, q.y, R, 0, 7); x.fill(); x.strokeStyle = 'rgba(30,16,20,.8)'; x.lineWidth = 3; x.stroke(); x.strokeStyle = 'rgba(255,255,255,.9)'; x.lineWidth = R * 0.13; x.beginPath(); x.arc(q.x, q.y, R * 0.7, 3.5, 4.5); x.stroke(); }
    if (s.drops && t > s.drops.t0) for (let i = 0; i < 44; i++) { const q = t - s.drops.t0, life = 0.7 + 0.6 * hash(i), an = hash(i * 3) * 6.28, v = 0.6 + 1.5 * hash(i * 5), sc = s.drops.once ? 0.6 : 1; if (q > life) continue; const P = [s.drops.P[0] + Math.cos(an) * v * q * 1.5 * sc, s.drops.P[1] + (3.4 + 2.6 * hash(i * 7)) * q * sc - 5.2 * q * q, s.drops.P[2] + Math.sin(an) * v * q * sc]; if (P[1] < 0) continue; const e = s.cam.project(P), r = (0.012 + 0.018 * hash(i * 9)) * e.k; x.fillStyle = '#c4e6ee'; x.strokeStyle = 'rgba(20,20,40,.75)'; x.lineWidth = 1.8; x.beginPath(); x.ellipse(e.x, e.y, r * 0.75, r * 1.2, 0, 0, 7); x.fill(); x.stroke(); }
    if (s.sparkle) for (let i = 0; i < 9; i++) { const P = [mix(-1.6, 1.7, hash(i + 3)), mix(-0.05, 0.42, hash(i * 5)), 0.75], b = s.boat, q = s.cam.project([0, 1, 2].map((a) => b.P[a] + b.M[a] * P[0] + b.M[3 + a] * P[1] + b.M[6 + a] * P[2])), r = s.sparkle * (16 + 26 * hash(i * 7)) * Math.max(0, Math.sin(T * 5 + i * 2.2)); star(x, q.x, q.y, r); }
    if (s.thump) { const [P, t0, per] = s.thump; for (let i = 0; i < 3; i++) { const u = ((t - t0) / per + i) / 3 % 1; if (t < t0 + i * per - 0.01 && t < t0) continue; const q = s.cam.project(P); x.strokeStyle = `rgba(255,236,190,${0.75 * (1 - u) ** 1.5})`; x.lineWidth = 7 * (1 - u) + 1.5; x.beginPath(); x.ellipse(q.x, q.y + q.k * 0.18, q.k * (0.8 + u * 2), q.k * (0.8 + u * 2) * 0.36, 0, 0, 7); x.stroke(); } }
    if (s.lines) { x.fillStyle = 'rgba(255,232,170,.85)'; for (let i = 0; i < 26; i++) { const an = (i / 26) * 6.283 + hash(i + Math.floor(T * 12)) * 0.16, r0 = 620 + 190 * hash(i * 3 + Math.floor(T * 12)), w = 0.012 + 0.016 * hash(i); x.beginPath(); x.moveTo(540 + Math.cos(an) * r0, 900 + Math.sin(an) * r0 * 1.35); x.lineTo(540 + Math.cos(an - w) * 1500, 900 + Math.sin(an - w) * 2025); x.lineTo(540 + Math.cos(an + w) * 1500, 900 + Math.sin(an + w) * 2025); x.fill(); } }
    if (s.zzz) for (let i = 0; i < 3; i++) { const u = (T * 0.45 + i / 3) % 1, q = s.cam.project(s.zzz); x.save(); x.translate(q.x + 40 + u * 110 + Math.sin(u * 9) * 14, q.y - 10 - u * 190); x.rotate(0.2); x.font = `900 ${34 + u * 46}px Ink`; x.globalAlpha = Math.sin(u * Math.PI); x.lineWidth = 9; x.strokeStyle = A.INK; x.lineJoin = 'round'; x.strokeText('z', 0, 0); x.fillStyle = '#fff6df'; x.fillText('z', 0, 0); x.restore(); }
  }
  function star(x, a, b, r) { if (r < 1) return; x.fillStyle = '#fffbe0'; x.shadowColor = '#ffd870'; x.shadowBlur = 18; x.beginPath(); for (let i = 0; i < 8; i++) { const q = (i * Math.PI) / 4, R = i % 2 ? r * 0.16 : r; x[i ? 'lineTo' : 'moveTo'](a + Math.cos(q) * R, b + Math.sin(q) * R); } x.closePath(); x.fill(); x.shadowBlur = 0; }

  // Words -> caption groups of at most three words / 15 letters, broken at punctuation
  function captions(line) {
    const out = []; let cur = null;
    for (const w of line.words) { const txt = w.text; if (!cur || cur.n >= 3 || (cur.text + ' ' + txt).length > 15) { cur = { text: txt, start: w.start, n: 1 }; out.push(cur); } else { cur.text += ' ' + txt; cur.n++; } cur.end = w.end; if (/[.,:!?]$/.test(txt)) cur.n = 9; }
    out.forEach((c, i) => { c.to = out[i + 1] ? out[i + 1].start : line.end + 0.18; }); return out;
  }
  function caption(x, c, T, y, yell) {
    const age = T - c.start, s = age < 0.13 ? 0.82 + 0.18 * (1 - (1 - age / 0.13) ** 3) + 0.05 * Math.sin((age / 0.13) * Math.PI) : 1; x.save(); x.translate(540, y); if (yell) x.rotate(Math.sin(T * 40) * 0.012); let size = yell ? 100 : 78; x.font = `900 ${size}px Ink`; const w = x.measureText(c.text).width; if (w > 900) { size *= 900 / w; x.font = `900 ${size}px Ink`; }
    x.scale(s, s); x.textAlign = 'center'; x.textBaseline = 'middle'; x.lineJoin = 'round'; x.strokeStyle = 'rgba(16,9,8,.45)'; x.lineWidth = 25; x.strokeText(c.text, 0, 7); x.strokeStyle = '#140b0a'; x.lineWidth = 19; x.strokeText(c.text, 0, 0); x.fillStyle = yell ? '#ffd23c' : '#fffaf0'; x.fillText(c.text, 0, 0); x.restore();
  }

  function create(canvas, plan) {
    if (['fener', 'kil'].includes(plan.story?.gorunum)) return root.InkLanternPlayer.create(canvas, plan);
    if (['duello', 'aksiyon'].includes(plan.story?.gorunum)) return root.InkAnimePlayer.create(canvas, plan);
    if (['ruya', 'zaman', 'tablo', 'esnaf', 'dev'].includes(plan.story?.gorunum)) return root.InkRealPlayer.create(canvas, plan);
    const E = root.InkEngine.create(canvas), S = plan.story ? root.InkGuide.make(plan.story) : root.InkStory, X = S.TEXT[plan.lang], shots = plan.shots; shots.forEach((q) => { q.caps = captions(q); });
    return {
      engine: E,
      draw(T) {
        let k = shots.findIndex((q) => T < q.to); if (k < 0) k = shots.length - 1; const q = shots[k], t = T - q.from, D = q.to - q.from, p = cl(t / D), s = S.stage(k, { T, t, D, p, X }), me = S.info(k), tr = me.tr;
        const uv = s.puffs.map(([P, r, a, sd, soft]) => ({ e: s.cam.project(P), r, a, sd, soft })).filter((o) => o.e.front && o.a > 0.01).sort((a, b) => b.e.z - a.e.z).slice(0, 40);
        for (const [n, f] of [['act', s.act], ['act2', s.act2]]) { const { x } = E.layers[n]; x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, 1080, 1920); root.__x = x; if (f) f(x); if (f && s.look.env !== 2) { x.globalCompositeOperation = 'source-atop'; const n2 = s.look.stars; x.fillStyle = s.look.warm ? 'rgba(255,170,110,.12)' : n2 ? 'rgba(20,40,90,.2)' : 'rgba(255,180,80,.08)'; x.fillRect(0, 0, 1080, 1920); x.globalCompositeOperation = 'source-over'; } }
        const { x } = E.layers.over; x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, 1080, 1920); weather(x, s, T, t, k); if (s.overlay) s.overlay(x);
        const c = q.caps.find((o) => T >= o.start && T < o.to); if (c) caption(x, c, T, me.y, me.yell);
        const L = s.look, next = shots[k + 1] && S.info(k + 1).tr, out = q.to - T, fin = { flash: 0, blurX: 0, zoomB: 0, fade: 0, sat: 1.12, tint: [1, 1, 1] };
        if (next === 'pan' && out < 0.1) fin.blurX = 0.016 * (1 - out / 0.1); if (tr === 'pan' && t < 0.13) fin.blurX = 0.016 * (1 - t / 0.13);
        if (next === 'zoom' && out < 0.12) fin.zoomB = 0.022 * (1 - out / 0.12); if (tr === 'zoom' && t < 0.14) fin.zoomB = 0.022 * (1 - t / 0.14);
        if (next === 'fade' && out < 0.25) fin.fade = 1 - out / 0.25; if (tr === 'fade' && t < 0.4) fin.fade = 1 - t / 0.4;
        const z = (P) => (P ? s.cam.project(P).z : 1e4), night = L.stars > 0;
        E.frame({ world: worldUniforms(s, T), comp: { actZ: z(s.actAt), act2Z: z(s.act2At), nP: uv.length, puff: pad(uv.map((o) => [o.e.u, o.e.v, o.e.z, o.r * o.e.kk]), 40, 4), puffX: pad(uv.map((o) => [o.a, o.sd, o.soft, 0]), 40, 4), inkC: night ? [0.02, 0.016, 0.035] : [0.075, 0.035, 0.03], lineK: 0.92,
          puffLit: L.puffLit || (night ? [0.6, 0.8, 0.9] : L.warm ? [1.05, 0.78, 0.64] : [1.12, 0.82, 0.5]), puffDk: L.puffDk || (night ? [0.09, 0.17, 0.26] : L.warm ? [0.5, 0.42, 0.52] : [0.5, 0.42, 0.34]) }, final: fin });
      },
    };
  }
  root.InkPlayer = { create, FPS, captions };
})(window);
