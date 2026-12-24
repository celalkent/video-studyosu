// Draws one frame of the cinematic looks: world uniforms, smoke and spray by depth, drawn sparks and rain, captions of each look.
// stage() returns { look, M, cam, lights: [[pos, power, colour, shadow]], focus, dof, paint, puffs: [[pos, radius, alpha, seed, soft, colour]], act(x, s, T), actZ, over(x, s, T), post }
(function (root) {
  const { cl, mix, ez, hash } = root.InkStory.helpers, FPS = 30, [N, NG] = root.INK_REAL_MAX;
  const pad = (rows, n, w) => { const o = new Float32Array(n * w); rows.slice(0, n).forEach((r, i) => o.set(r.slice(0, w), i * w)); return o; };
  function uniforms(s, T) {
    const L = s.look, P = s.M.prims.slice(0, N), G = s.M.groups.filter((g) => g.a < N).slice(0, NG), Z = s.lights || [];
    return { ...L, T, focal: s.cam.focal, shift: (s.shift || 0) / 1920, camP: s.cam.pos, camM: s.cam.M, nL: Math.min(8, Z.length), Lp: pad(Z.map(([p, w]) => [...p, w]), 8, 4), Lc: pad(Z.map(([, , c, sh]) => [...c, sh ?? 0]), 8, 4),
      nPrim: P.length, nGrp: G.length, pA: pad(P.map((p) => [...p.pos, p.t]), N, 4), pQ: pad(P.map((p) => p.q), N, 4), pS: pad(P.map((p) => p.s), N, 4), pC: pad(P.map((p) => [...p.c, p.mat]), N, 4), pK: pad(P.map((p) => [p.k, 0, 0, 0]), N, 4), gB: pad(G.map((g) => [...g.c, g.R]), NG, 4), gR: pad(G.map((g) => [g.a, Math.min(g.b, N), 0, 0]), NG, 4) };
  }
  function air(s) {
    const up = (s.shift || 0) / 1920, R = (s.puffs || []).filter((p) => p[2] > 0.01).map(([P, r, a, sd = 0, soft = 1, c = [0.8, 0.8, 0.8]]) => ({ e: s.cam.project(P), r, a, sd, soft, c })).filter((o) => o.e.front).sort((a, b) => b.e.z - a.e.z).slice(0, 64);
    return { nP: R.length, actZ: s.actZ ?? 0.2, puff: pad(R.map((o) => [o.e.u, o.e.v, o.e.z, o.r * o.e.kk]), 64, 4), puffX: pad(R.map((o) => [Math.min(1, o.a), o.sd, o.soft, 0]), 64, 4), puffC: pad(R.map((o) => [...o.c, 0]), 64, 4), shift: up };
  }
  // drawn in the picture
  const glow = (x, a, b, r, c, al) => { if (r <= 0 || al <= 0) return; const g = x.createRadialGradient(a, b, 0, a, b, r); g.addColorStop(0, `rgba(${c},${al})`); g.addColorStop(0.4, `rgba(${c},${al * 0.4})`); g.addColorStop(1, `rgba(${c},0)`); x.fillStyle = g; x.fillRect(a - r, b - r, r * 2, r * 2); };
  const line = (x, a, b, c, d, w, col) => { x.strokeStyle = col; x.lineWidth = w; x.beginPath(); x.moveTo(a, b); x.lineTo(c, d); x.stroke(); };
  function rain(x, T, k = 1, tilt = 0.12, c = '200,220,235') { x.lineCap = 'round'; for (let i = 0; i < 130 * k; i++) { const z = hash(i * 7), v = 1.5 + 1.4 * z, u = (T * v + hash(i * 3)) % 1, X = hash(i * 13 + Math.floor(T * v + hash(i * 3))) * 1400 - 100 - u * 300 * tilt * 5, Y = u * 2200 - 140, l = 50 + 130 * z; line(x, X, Y, X - l * tilt, Y + l, 0.8 + z * 1.8, `rgba(${c},${0.07 + 0.22 * z})`); } }
  function motes(x, T, n = 30, c = '255,220,160', v = 0.02, r0 = 3) { for (let i = 0; i < n; i++) { const z = hash(i * 7), u = (((hash(i * 3) - T * v * (0.5 + z)) % 1) + 1) % 1, X = (hash(i * 11) * 1200 + 60 * Math.sin(T * 0.5 + i) + T * 12 * z) % 1200 - 60; glow(x, X, u * 2000 - 40, r0 + 9 * z * z, c, 0.2 + 0.4 * z * (0.6 + 0.4 * Math.sin(T * 1.7 + i))); } }
  function sparks(x, s, T, at, o = {}) { const { n = 26, c = '255,170,70', since = -1, v = 2.4, size = 3, dir = [0, 1, 0], g = 5 } = o; x.lineCap = 'round'; for (let i = 0; i < n; i++) { const life = 0.35 + 0.5 * hash(i * 3), t = since >= 0 ? since : (T * (0.9 + 0.5 * hash(i)) + hash(i * 5)) % life; if (t > life || t < 0) continue; const k = since >= 0 ? 0 : Math.floor((T * (0.9 + 0.5 * hash(i)) + hash(i * 5)) / life), a = hash(i * 7 + k * 13) * 6.283, e = hash(i * 11 + k * 7), V = [Math.cos(a) * v * (0.3 + e) + dir[0] * v, Math.abs(Math.sin(a * 2.3)) * v * 0.9 + dir[1] * v * 0.4, Math.sin(a) * v * (0.3 + e) + dir[2] * v], P = (q) => [at[0] + V[0] * q, at[1] + V[1] * q - g * 0.5 * q * q, at[2] + V[2] * q], p = s.cam.project(P(t)), q = s.cam.project(P(Math.max(0, t - 0.035))); if (p.front && q.front) line(x, p.x, p.y, q.x, q.y, size * (1 - t / life) + 0.6, `rgba(${c},${1 - t / life})`); } }
  function drops(x, s, T, at, o = {}) { sparks(x, s, T, at, { c: '205,225,238', size: 4, v: 2.6, n: 40, g: 9, ...o }); }
  const speed = (x, T, k, c = '255,255,255') => { x.lineCap = 'round'; const n = Math.floor(T * 24); for (let i = 0; i < 60; i++) { const a = hash(i * 3 + n) * 6.283, r0 = 620 + 500 * hash(i * 7 + n), r1 = r0 + 200 + 500 * hash(i * 5 + n); line(x, 540 + Math.cos(a) * r0, 960 + Math.sin(a) * r0 * 1.4, 540 + Math.cos(a) * r1, 960 + Math.sin(a) * r1 * 1.4, 1 + 3 * hash(i + n), `rgba(${c},${k * (0.12 + 0.3 * hash(i * 9 + n))})`); } };
  const FX = { glow, line, rain, motes, sparks, drops, speed };

  // Captions: 'altin' two or three golden words, 'dizi' sitcom subtitles with yellow words, 'etiket' name and date, 'ince' quiet sentence
  function rows(x, words, max) { const R = [[]]; let w = 0; for (const q of words) { const m = x.measureText(q.text + ' ').width; if (w + m > max && R.at(-1).length) { R.push([]); w = 0; } R.at(-1).push([q, m]); w += m; } return R; }
  function split(line, size) { const out = []; let cur = null; for (const w of line.words) { if (!cur || cur.len + w.text.length > size) { cur = { words: [], len: 0, start: w.start }; out.push(cur); } cur.words.push(w); cur.len += w.text.length + 1; if (/[.!?…]$/.test(w.text) && cur.len > 9) cur.len = 999; } for (let i = 1; i < out.length; i++) { const a = out[i - 1], b = out[i]; if (b.words.length === 1 && a.words.length > 2 && !/[.!?…]$/.test(a.words.at(-1).text)) { b.words.unshift(a.words.pop()); b.start = b.words[0].start; } } out.forEach((c, i) => { c.to = out[i + 1] ? out[i + 1].start : line.end + 0.35; }); return out; }
  function subtitle(x, c, T, o) { const { y = 1320, size = 54, font = '800', family = 'Ink', max = 880, marks = [], stroke = 11, spoken = false } = o; x.save(); x.font = `${font} ${size}px ${family}`; x.textBaseline = 'middle'; x.lineJoin = 'round'; x.globalAlpha = cl((T - c.start + 0.05) / 0.09); const R = rows(x, c.words, max), key = (t) => t.toLocaleLowerCase().replace(/[^\p{L}\p{N}]/gu, ''); R.forEach((r, i) => { let a = 540 - (r.reduce((n, q) => n + q[1], 0) - x.measureText(' ').width) / 2; const Y = y + (i - (R.length - 1) / 2) * size * 1.24; for (const [q, m] of r) { x.strokeStyle = 'rgba(0,0,0,.5)'; x.lineWidth = stroke * 1.9; x.strokeText(q.text, a, Y + 4); x.strokeStyle = '#0b0b0d'; x.lineWidth = stroke; x.strokeText(q.text, a, Y); x.fillStyle = marks.includes(key(q.text)) || (spoken && T >= q.start - 0.03 && T < q.end + 0.05) ? '#ffc61a' : '#fff'; x.fillText(q.text, a, Y); a += m; } }); x.restore(); }
  function label(x, name, date, y, u, lang) { if (u <= 0) return; const t = name.toLocaleUpperCase(lang); x.save(); x.globalAlpha = u; x.textAlign = 'center'; x.textBaseline = 'middle'; const N = 0.7; let z = 100; x.font = `800 ${z}px Ink`; const w = x.measureText(t).width * N; if (w > 900) { z *= 900 / w; x.font = `800 ${z}px Ink`; } x.shadowColor = 'rgba(0,0,0,.75)'; x.shadowBlur = 22; x.shadowOffsetY = 4; x.fillStyle = '#fff'; x.save(); x.scale(N, 1); x.fillText(t, 540 / N, y); x.shadowBlur = 8; x.fillText(t, 540 / N, y); x.restore(); x.font = '700 38px Ink'; if ('letterSpacing' in x) x.letterSpacing = '2px'; x.fillText(date, 540, y + z * 0.5 + 36); x.fillText(date, 540, y + z * 0.5 + 36); x.restore(); }

  function create(canvas, plan) {
    const E = root.InkEngine.create(canvas, 'real'), S = root.InkGuide.make(plan.story), shots = plan.shots; shots.forEach((q, k) => { q.caps = split(q, S.info(k).size || 34); });
    const paintFrame = (s, T, over) => {
      for (const n of ['act', 'over']) { const { x } = E.layers[n]; x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, 1080, 1920); x.fillStyle = 'rgba(0,0,0,.004)'; x.fillRect(0, 0, 2, 2); }
      if (s.shift) { const p = s.cam.project; s.cam.project = (v) => { const r = p(v); r.y -= s.shift; return r; }; } if (s.act) s.act(E.layers.act.x, s, T); if (s.over) s.over(E.layers.over.x, s, T); if (over) over(E.layers.over.x);
      const f = { flash: 0, blurX: 0, zoomB: 0, fade: 0, sat: 1.06, tint: [1, 1, 1], ...s.post }; E.frame({ world: uniforms(s, T), paint: s.paint, air: air(s), dof: { focus: s.focus || 4, dof: s.dof ?? 14 }, final: f });
    };
    return {
      engine: E, paintFrame,
      draw(T) {
        let k = shots.findIndex((q) => T < q.to); if (k < 0) k = shots.length - 1; const q = shots[k], t = T - q.from, D = q.to - q.from, a = { T, t, D, p: cl(t / D), shots, k, end: shots.at(-1).to, lang: plan.lang, canvas, paintFrame }, s = S.stage(k, a), me = S.info(k), c = q.caps.find((r) => T >= r.start - 0.03 && T < r.to), end = shots.at(-1).to - T;
        s.post = { ...s.post }; if (!S.loop) { const f = Math.max(T < 0.5 ? ez(1 - T / 0.5) : 0, end < 0.5 ? ez(1 - end / 0.5) : 0); s.post.fade = Math.max(s.post.fade || 0, f); }
        paintFrame(s, T, (x) => { if (S.overlay) S.overlay(x, k, a, s); if (c && me.caps !== false) subtitle(x, c, T, { ...me, marks: me.marks || [] }); });
      },
    };
  }
  root.InkRealPlayer = { create, FPS, FX, label, subtitle, uniforms };
})(window);
