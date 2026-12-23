// Story "How to survive a kraken": narration (tr/en), sound cues and one staged shot per line.
(function (root) {
  const LINES = {
    tr: [
      'Kraken\'den kurtulmak istiyorsan, önce kürek çekmeyi bırak.', 'Çünkü seni görmüyor. Sesini dinliyor.', 'Her kürek darbesi, onun için yemek zili.', 'Ve aşağıda, otobüs kadar bir göz açılır.',
      'Sakın kıpırdama. Koca bir kol tekneyi yoklar.', 'Vantuzlar tutunacak kuru tahta arıyor.', 'BİZİ YİYECEK!', 'Şimdi püf noktası: tekneyi balık yağına bula.', 'Islak sabun gibi. Ne kadar sıkarsa, o kadar kayar.',
      'Kol kayar, denize düşer.', 'Sonra boş bir fıçı at. Dalgada güm güm eder.', 'Kraken de gürültünün peşinden gider.', 'Sen sabaha kadar sessizce süzül.', 'Ve martıya asla davul verme.'],
    en: [
      'To survive a kraken, first you stop rowing.', 'Because it can\'t see you. It\'s listening.', 'Every splash of your oar is a dinner bell.', 'And far below, an eye the size of a bus opens.',
      'Don\'t move. One giant arm comes to feel your boat.', 'Its suckers are looking for dry wood to grip.', 'IT\'S GONNA EAT US!', 'Here\'s the trick: cover the boat in fish oil.', 'It\'s like wet soap. The harder it squeezes, the faster it slips.',
      'The arm slides off, back into the sea.', 'Now throw an empty barrel. The waves make it thump.', 'And the kraken goes after the noise.', 'You drift quietly until morning.', 'And never, ever give the seagull a drum.'],
  };
  const TEXT = { tr: { bus: 'ŞEHİR OTOBÜSÜ', m: '12 m', oil: 'BALIK YAĞI' }, en: { bus: 'CITY BUS', m: '12 m', oil: 'FISH OIL' } };
  const GULL = 6; // line spoken by the gull
  const CAPTION_Y = [1690, 1420, 1420, 1500, 1420, 1500, 1500, 1500, 1500, 1500, 1540, 1700, 1420, 1500];

  const cl = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v)), mix = (a, b, t) => a + (b - a) * t, ez = (t) => { t = cl(t); return t * t * (3 - 2 * t); }, seg = (p, a, b) => cl((p - a) / (b - a)), es = (p, a, b) => ez(seg(p, a, b));
  const back = (t) => { t = cl(t); const c = 1.9; return 1 + (c + 1) * (t - 1) ** 3 + c * (t - 1) ** 2; };
  const add = (a, b) => a.map((v, i) => v + b[i]), sub = (a, b) => a.map((v, i) => v - b[i]), mul = (a, k) => a.map((v) => v * k), dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], len = (a) => Math.hypot(...a), nrm = (a) => mul(a, 1 / (len(a) || 1)), lerp = (a, b, t) => a.map((v, i) => mix(v, b[i], t));
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const hash = (n) => { const s = Math.sin(n * 127.1 + 11.7) * 43758.5453; return s - Math.floor(s); };
  const noise = (t, s = 0) => { const i = Math.floor(t), f = ez(t - i); return mix(hash(i + s * 57), hash(i + 1 + s * 57), f) * 2 - 1; };

  function camera(pos, at, focal = 1.25, roll = 0, shake = 0, T = 0) {
    if (shake) { pos = add(pos, [noise(T * 9, 1) * shake, noise(T * 9, 2) * shake, 0]); at = add(at, [noise(T * 8, 3) * shake, noise(T * 8, 4) * shake, 0]); roll += noise(T * 7, 5) * shake * 0.06; }
    const f = nrm(sub(at, pos)); let r = nrm(cross(f, [0, 1, 0])), u = cross(r, f); const c = Math.cos(roll), s = Math.sin(roll); [r, u] = [add(mul(r, c), mul(u, s)), add(mul(u, c), mul(r, -s))];
    const project = (p) => { const v = sub(p, pos), z = dot(v, f), k = focal / Math.max(z, 0.05); return { x: 540 + dot(v, r) * k * 1920, y: 960 - dot(v, u) * k * 1920, u: dot(v, r) * k, v: dot(v, u) * k, z: len(v), k: k * 1920, kk: k, front: z > 0.05 }; };
    return { pos, focal, M: [...r, ...u, ...f], project };
  }
  const rot = (yaw, pitch, roll) => { // columns: local x, y, z in the world
    const [cy, sy, cp, sp, cr, sr] = [Math.cos(yaw), Math.sin(yaw), Math.cos(pitch), Math.sin(pitch), Math.cos(roll), Math.sin(roll)];
    const ax = [cy * cp, sp, -sy * cp]; let az = [sy, 0, cy], ay = cross(az, ax); [ay, az] = [add(mul(ay, cr), mul(az, sr)), add(mul(az, cr), mul(ay, -sr))]; return [...ax, ...ay, ...az];
  };
  const at = (P, M, l) => [0, 1, 2].map((i) => P[i] + M[i] * l[0] + M[3 + i] * l[1] + M[6 + i] * l[2]);

  // Tentacle standing out of the sea; bend: direction and amount of the curl at the tip
  function stand(T, { x, z, h, r = 0.7, lean = [0, 0], curl = [1, 0, 0], amt = 1, ph = 0, base = -3, sway = 1 }) {
    const s = (k, a) => Math.sin(T * 1.1 + ph + k) * a * sway * h * 0.05, P = [];
    const up = [[0, 0], [0.32, 0.12], [0.62, 0.42], [0.92, 0.8]];
    up.forEach(([y, l], i) => P.push([x + lean[0] * l * h + s(i * 0.9, i), mix(base, h, y), z + lean[1] * l * h + s(i * 0.9 + 1.4, i * 0.6)]));
    const c = nrm(curl), e = P[3]; P.push(add(e, [c[0] * h * 0.3 * amt + s(3.4, 3), h * (0.2 - 0.12 * amt), c[2] * h * 0.3 * amt])); P.push(add(e, [c[0] * h * 0.34 * amt + s(4.2, 4), h * (0.12 - 0.36 * amt), c[2] * h * 0.34 * amt]));
    return { P, r0: r, r1: r * 0.1, side: [c[0], -0.12, c[2]] };
  }

  const SEA = { env: 0, sunD: nrm([-0.55, 0.42, -0.6]), sunC: [1.45, 0.92, 0.46], skyLo: [1.02, 0.6, 0.27], skyHi: [0.13, 0.27, 0.33], fogC: [0.92, 0.6, 0.33], seaLo: [0.012, 0.085, 0.115], seaHi: [0.07, 0.4, 0.38], ambC: [0.27, 0.36, 0.4], fogD: 0.021, storm: 1, stars: 0, sunSize: 0.9985 };
  const NIGHT = { ...SEA, sunD: nrm([0.45, 0.6, -0.55]), sunC: [0.62, 0.78, 1.0], skyLo: [0.2, 0.36, 0.47], skyHi: [0.02, 0.045, 0.12], fogC: [0.14, 0.27, 0.36], seaLo: [0.008, 0.03, 0.07], seaHi: [0.04, 0.2, 0.28], ambC: [0.24, 0.27, 0.4], stars: 0.9, sunSize: 0.9975 };
  const DAWN = { ...SEA, warm: 1, sunD: nrm([0.13, 0.17, -0.9]), sunC: [1.3, 0.92, 0.6], skyLo: [0.98, 0.68, 0.5], skyHi: [0.25, 0.36, 0.6], fogC: [0.9, 0.66, 0.54], seaLo: [0.05, 0.11, 0.2], seaHi: [0.24, 0.42, 0.5], ambC: [0.4, 0.4, 0.5], storm: 0.22, fogD: 0.018, sunSize: 0.9965 };
  const UNDER = { ...SEA, env: 1, seaHi: [0.075, 0.42, 0.42], seaLo: [0.006, 0.035, 0.08], sunC: [1.1, 0.85, 0.5], ambC: [0.24, 0.38, 0.44], fogD: 0.075, storm: 0.55, sunD: nrm([-0.35, 0.8, 0.5]) };
  const BATH = { ...SEA, env: 2, sunD: nrm([-0.55, 0.75, 0.62]), sunC: [1.12, 0.88, 0.62], ambC: [0.34, 0.4, 0.5], skyLo: [0.9, 0.8, 0.6], seaHi: [0.3, 0.5, 0.55], fogC: [0.2, 0.4, 0.45], storm: 0 };

  function sway(T, storm, x = 0) { const y = (0.13 * Math.sin(T * 1.25) + 0.07 * Math.sin(T * 2.1 + 1)) * storm; return { y, pitch: 0.075 * storm * Math.sin(T * 1.05 + 0.6), roll: 0.09 * storm * Math.sin(T * 1.4 + 2) }; }

  // api: { T, t, D, p, txt, words } -> { look, cam, ... , draw(layer) }
  function stage(k, a) {
    const { T, t, D, p, X } = a, A = root.InkActors, s = { look: SEA, tents: [], puffs: [], rings: [], boat: null, lamp: 0.8, grease: 0, overlay: null, act: null, final: {}, actAt: null };
    const boatAt = (x, z, yaw, storm = 1) => { const w = sway(T, storm); s.boat = { P: [x, w.y + 0.12, z], M: rot(yaw, w.pitch, w.roll) }; return (l) => at(s.boat.P, s.boat.M, l); };
    const actor = (cam, P, size, fn, flip = 1) => { const q = cam.project(P); return (x) => { x.save(); x.translate(q.x, q.y); const k = (q.k * size) / 100; x.scale(k * flip, k); fn(x); x.restore(); }; };
    const spray = (P, n, r, life, seed, sp = [1, 1.4, 1], t0 = 0, dark = 0) => { for (let i = 0; i < n; i++) { const u = ((t - t0) / life + hash(i + seed)) % 1; if (t < t0) continue; const an = hash(i * 3 + seed) * 6.283, q = [P[0] + Math.cos(an) * sp[0] * (0.4 + u), P[1] + sp[1] * u * (1.3 - u) * (0.6 + hash(i + seed * 2)), P[2] + Math.sin(an) * sp[2] * (0.4 + u)]; s.puffs.push([q, r * (0.45 + u) * (0.7 + 0.6 * hash(i * 7 + seed)), 0.62 * Math.sin(Math.PI * u) ** 0.7, hash(i * 5 + seed), 0.3]); } };
    // Haze banks drifting over the water
    const haze = (n, z0, z1, spread, r, al, seed = 5) => { for (let i = 0; i < n; i++) s.puffs.push([[(((hash(i + seed) + T * 0.012 * (1 + hash(i))) % 1) - 0.5) * spread, r * 0.25 + hash(i * 3 + seed) * r * 0.5, mix(z0, z1, hash(i * 9 + seed))], r * (0.7 + 0.6 * hash(i * 4 + seed)), al, hash(i + 2), 0.75]); };

    const oars = (h) => (x) => { A.oar(x, ...h.armL, -h.ang, 34, 22); A.oar(x, ...h.armR, h.ang, 34, 22); A.glove(x, h.armL); A.glove(x, h.armR); };
    // Captain and gull inside the hull (far layer); near(x) is drawn in the captain's frame but in front of the hull
    const crew = (B, P, cap, G, gs, gull, near, extra) => { const a = actor(s.cam, B(P), 1.85, cap), b = G && actor(s.cam, B(G), gs, (x) => { A.gull(x, { t: T, ...gull }); extra?.(x); }); s.act2 = (x) => { if (b) b(x); a(x); }; s.act2At = B([P[0], 0.3, 0]); s.act = near ? actor(s.cam, B(P), 1.85, near) : null; s.actAt = B([P[0], 0.3, 1.25]); };

    if (k === 0) { // the wall of arms behind a tiny boat; oars go still
      const B = boatAt(0, 0, 0.32), up = es(p, 0.02, 0.75), stop = es(p, 0.62, 0.74); s.cam = camera([mix(0.5, 0.15, up), mix(0.72, 0.5, up), mix(4.3, 6.6, up)], [0, mix(1.35, 3.4, up), -3], 1.16, 0.02, 0.03 + 0.05 * (1 - stop), T);
      const g = 0.86 + 0.14 * es(p, 0, 0.5);
      s.tents = [stand(T, { x: -4.4, z: -7, h: 10.5 * g, r: 1.25, lean: [0.02, 0.12], curl: [1, 0, 0.5], ph: 0 }), stand(T, { x: 4.6, z: -8, h: 12.4 * g, r: 1.35, lean: [-0.04, 0.1], curl: [-1, 0, 0.5], ph: 2 }), stand(T, { x: 0.4, z: -13, h: 15 * g, r: 1.7, lean: [0.08, 0.05], curl: [-1, 0, 0.8], ph: 4 }), stand(T, { x: -2.6, z: -4.4, h: 5.6 * g, r: 0.62, lean: [-0.12, 0.02], curl: [1, 0, 0.3], ph: 1 }), stand(T, { x: 3.2, z: -4.2, h: 4.7 * g, r: 0.55, lean: [0.14, 0.02], curl: [-1, 0, 0.4], ph: 5 }), stand(T, { x: -9.5, z: -17, h: 15, r: 1.6, lean: [0.1, 0], curl: [1, 0, 0.4], ph: 3 })];
      for (const [x, z, r] of [[-4.4, -7, 1.5], [4.6, -8, 1.6], [-2.6, -4.4, 0.8], [3.2, -4.2, 0.8]]) spray([x, 0.9, z + r], 5, r * 1.1, 2.6, x * 3 + 50, [r, r * 1.2, r * 0.5]); haze(9, -22, -5, 26, 3, 0.5);
      const row = Math.sin(t * 5) * (1 - stop), hold = { armL: [mix(-24, -20, stop), mix(-42 + row * 5, -74, stop)], armR: [mix(24, 20, stop), mix(-42 + row * 5, -74, stop)], bendL: mix(1, -1, stop), bendR: mix(-1, 1, stop), ang: mix(2.3 + row * 0.35, 0.28, stop) };
      crew(B, [-0.15, -0.28, 0], (x) => A.captain(x, { t: T, mood: stop > 0.5 ? 'saskin' : p > 0.35 ? 'duz' : 'kararli', wind: 0.6, look: stop > 0.5 ? [0, 0] : [0, -0.2], ...hold }), [1.12, 0.36, 0], 1.45, { mood: stop > 0.5 ? 'ciglik' : 'duz' }, oars(hold));
    } else if (k === 1 || k === 2) { // cutaway: boat above, sleeping giant below
      s.look = UNDER; const deep = k === 1 ? es(p, 0.3, 0.97) : 1 - es(p, 0, 0.2) + es(p, 0.44, 0.88); const B = boatAt(0, -1.1, 0.12, 0.6);
      s.cam = camera([0, mix(-1.2, -9.6, deep), mix(6.4, 10.5, deep)], [0, mix(-1.4, -10.2, deep), 0], 1.12);
      s.headP = [0, -12.2, -5.2]; s.headS = 2.7; s.lid = k === 1 ? 0.0 : es(p, 0.84, 0.91) * 0.4; s.gaze = [0, 0.4];
      s.tents = [[-3.2, -16, -4.2, -7.4, -7.6, 0], [3.2, -16, -4.2, 7.2, -8.6, 1], [-2, -16.4, -3, -5.6, -14.6, 2], [2, -16.4, -3, 5.4, -15, 3], [0.6, -16.8, -2.6, 1.6, -18.6, 4]].map(([x, y, z, ex, ey, i]) => { const w = (q, m) => Math.sin(T * 0.8 + i * 1.7 + q) * m; return { P: [[x * 0.7, y + 1, z - 1], [x * 1.4, y - 0.6, z], [mix(x, ex, 0.7), y - 0.2 + w(1, 0.3), z + 0.6], [ex, mix(y, ey, 0.55) + w(2, 0.4), z + 0.5], [ex * 1.02 + w(3, 0.5), ey + w(4, 0.4), z], [ex * 0.78 + w(4, 0.6), ey + 0.5 + w(5, 0.4), z]], r0: 0.78, r1: 0.12, side: [-x, 0.8, 1.2] }; });
      const per = 1.05, ph = k === 1 ? 0 : 1; for (let i = 0; i < 6; i++) { const t0 = i * per - (ph ? 0.9 : 0.2), u = (t - t0) / 2.6; if (u > 0 && u < 1) s.rings.push([1.75, -0.2, u * 13, (1 - u) ** 1.2 * (k === 1 ? 0.55 : 1)]); }
      const ro = Math.sin((t * Math.PI * 2) / per + 0.6); const mood = k === 1 ? 'kararli' : 'mutlu';
      const h = { armL: [-23, -42 + ro * 5], armR: [23, -42 + ro * 5], ang: 2.25 + ro * 0.32 }; crew(B, [-0.1, -0.28, 0], (x) => A.captain(x, { t: T, mood, look: [0, 0.2], ...h }), [1.35, 0.42, 0], 1.45, { mood: 'duz', lookX: Math.sin(T) }, oars(h));
      s.rays = 1; s.bubbles = 1;
    } else if (k === 3) { // the eye and the bus
      s.look = { ...UNDER, seaHi: [0.06, 0.32, 0.36], ambC: [0.3, 0.36, 0.44], fogD: 0.035, sunC: [1.2, 0.85, 0.5] }; s.headP = [-7.1, -39.6, -3.4]; s.headS = 11.5; s.lid = back(seg(p, 0.42, 0.62)) * 1.0; s.gaze = [mix(-1, 0.3, es(p, 0.66, 0.74)), mix(0, 0.5, es(p, 0.66, 0.74))];
      const z = es(p, 0, 1); s.cam = camera([0, -39.2 + z * 0.3, mix(13.6, 11.4, z)], [0, -39 + z * 0.2, 0], 1.12, mix(-0.03, 0.02, z), 0.05 * es(p, 0.42, 0.5) * (1 - es(p, 0.6, 0.8)), T);
      const w = 640, d = es(p, 0.08, 0.4); s.overlay = (x) => bus(x, 540, 400, w, d, X); s.bubbles = 2;
    } else if (k === 4 || k === 5 || k === 7 || k === 9) { // boat side by side with the searching arm
      s.look = NIGHT; s.lamp = 1.25; const B = boatAt(0, 0, k === 5 ? 0.0 : 0.26, 0.6);
      if (k === 4) {
        const r = es(p, 0.08, 0.42), o = es(p, 0.36, 0.72); s.cam = camera([mix(-0.9, 0.4, ez(p)), 1.35, 6.1], [0.12, mix(0.9, 1.2, r), 0], 1.1, 0.01, 0.015, T);
        const y = mix(-1.6, 2.5, r); s.tents = [{ P: [[3.4, -2.4, -0.6], [3.7, mix(-2, 0.6, r), -0.7], [3.5, y * 1.05, -0.5], [2.5, y * 1.12 + 0.25, -0.2], [mix(2.6, 1.0, o), mix(y, 1.75, o), 0.2], [mix(2.2, 0.36, o) + 0.12 * Math.sin(T * 3), mix(y - 0.5, 0.72 + 0.12 * Math.sin(T * 2.4), o), 0.45]], r0: 0.55, r1: 0.1, side: [-0.8, -0.7, 0.35] }, stand(T, { x: -5, z: -9, h: 6 * r, r: 0.9, curl: [1, 0, 0.4], ph: 1 }), stand(T, { x: 5.5, z: -11, h: 7.5 * r, r: 1, curl: [-1, 0, 0.4], ph: 3 })];
        spray([3.5, 0.1, -0.6], 7, 0.55, 1.7, 3, [0.7, 0.9, 0.5], D * 0.14); const f = es(p, 0.3, 0.36);
        s.act = actor(s.cam, B([-0.55, -0.28, 0]), 1.85, (x) => A.captain(x, { t: f > 0.5 ? 1.2 : T, mood: f > 0.5 ? 'korku' : 'sus', look: [mix(0, 1, f), 0.1], armL: [-15, -30], armR: [mix(15, 9, 1 - f), mix(-30, -62, 1 - f)], bendR: f > 0.5 ? -1 : -1, tilt: Math.sin(T * 26) * 0.012 * f }));
      } else if (k === 5) {
        const u = es(p, 0, 1); s.cam = camera([mix(-0.35, 0.55, u), 0.62, 2.75], [mix(-0.25, 0.42, u), 0.1, 0.4], 1.2, 0.03, 0.006, T); const cr = u * 1.7, g = (i) => 0.3 + 0.05 * Math.sin(T * 3 + i * 1.3);
        s.tents = [{ P: [[3.8, -1.6, 1.5], [2.7, -0.2 + g(0), 1.45], [1.7 - cr * 0.3, 0.52 + g(1), 1.22], [0.85 - cr * 0.55, 0.1 + g(2), 1.16], [0.25 - cr * 0.7, -0.22 + g(3), 1.08], [-0.2 - cr * 0.75, 0.2 + g(4) * 2, 0.98]], r0: 0.36, r1: 0.07, side: [0.1, 0.22, 1] }];
        s.actAt = B([0, 0, -0.2]); s.act = null; s.look = { ...NIGHT, ambC: [0.34, 0.36, 0.46] }; s.lamp = 1.9;
      } else if (k === 7) {
        s.grease = es(p, 0.3, 0.95); const u = ez(p); s.cam = camera([mix(-1.1, 0.5, u), mix(1.1, 0.9, u), 5.3], [mix(-0.5, 0.25, u), 0.62, 0], 1.2, -0.01, 0.01, T); const st = Math.sin(T * 7) * es(p, 0.25, 0.3);
        s.tents = [stand(T, { x: 4.6, z: -5, h: 5.2, r: 0.8, curl: [-1, 0, 0.5], ph: 2 }), stand(T, { x: -4.6, z: -7, h: 6, r: 0.9, curl: [1, 0, 0.5], ph: 0 })];
        const cx = mix(-0.3, 0.7, es(p, 0.3, 0.95)), hR = [16 + st * 5, -31 + Math.cos(T * 7) * 2.5];
        crew(B, [cx, -0.28, 0], (x) => A.captain(x, { t: T, mood: 'kisik', look: [0.5, 0.8], lean: 0.1 + st * 0.03, armL: [-17, -36], armR: hR }), [-1.25, 0.36, 0], 1.45, { mood: 'duz', lookX: 1 }, (x) => A.arm(x, 12.5, -48, hR, -1, (h) => A.brush(x, h[0], h[1], -0.35 + st * 0.35)), (x) => can(x, 17, -1, X.oil)); s.sparkle = es(p, 0.55, 0.7);
      } else {
        const sl = es(p, 0.12, 0.62), im = 0.62; s.grease = 1; s.cam = camera([mix(-0.4, 0.6, ez(p)), mix(1.25, 1.0, sl), 6.2], [0.15, mix(0.95, 0.6, sl), 0], 1.2, 0, 0.012 + 0.09 * es(p, im, im + 0.03) * (1 - es(p, im + 0.05, 0.95)), T); const dn = es(p, 0.3, im + 0.02) + 0.9 * es(p, im - 0.06, im + 0.12);
        s.tents = [{ P: [[1.5, -2.6, 1.6], [1.65, mix(0.5, -1.6, dn), 1.55], [1.45, mix(1.9, -0.7, dn), 1.3], [mix(0.95, 1.1, sl), mix(2.0, -0.3, dn), 0.95], [mix(0.45, 0.95, sl), mix(1.35, -0.9, dn), mix(0.45, 1.05, sl)], [mix(0.2, 0.8, sl), mix(0.72, -1.7, dn) + 0.09 * Math.sin(T * 9) * (1 - dn), mix(0.1, 1.2, sl)]], r0: 0.4, r1: 0.08, side: [-0.4, 0, -1] }];
        spray([1.15, 0.1, 1.2], 13, 0.5, 1.15, 8, [0.8, 1.7, 0.5], D * im); s.drops = { P: [1.15, 0.2, 1.2], t0: D * im };
        s.act = actor(s.cam, B([-0.55, -0.28, 0]), 1.85, (x) => A.captain(x, { t: T, mood: p > im ? 'mutlu' : 'kisik', look: [1, 0], armL: [-15, -31], armR: p > im ? [17, -68 + Math.sin(T * 12) * 2] : [15, -31], bendR: p > im ? 1 : -1 }));
      }
      if (k === 4 || k === 9) { const q = B([-1.4, 0.4, 0]), late = p > (k === 4 ? 0.4 : 0.62); s.act2 = actor(s.cam, q, 1.45, (x) => A.gull(x, { t: T, mood: !late ? 'duz' : k === 4 ? 'ciglik' : 'mutlu', lookX: 1 })); s.act2At = q; }
      if (s.act && !s.actAt) s.actAt = B([-0.5, 0.3, 0]); if (k !== 5) haze(6, -20, -6, 24, 2.6, 0.2, 9);
    } else if (k === 6) { // the gull panics, very close
      s.look = NIGHT; s.lamp = 1.4; const B = boatAt(0, 0, 0.2, 0.6), z = back(seg(t, 0, 0.25)); s.cam = camera([0.2, 1.02, mix(3.2, 2.05, z)], [0, 0.95, 0], 1.2, Math.sin(T * 21) * 0.02, 0.03, T); s.actAt = B([0, 0.6, 0]);
      s.tents = [stand(T * 1.6, { x: -3.6, z: -4.5, h: 4.8, r: 0.6, curl: [1, 0, 0.6], ph: 0 }), stand(T * 1.6, { x: 3.4, z: -4, h: 4.4, r: 0.6, curl: [-1, 0, 0.6], ph: 2 })];
      s.act = actor(s.cam, B([0, 0.44, 0]), 1.75, (x) => A.gull(x, { t: T, mood: 'ciglik' })); s.lines = 1;
    } else if (k === 8) { // the soap in the bath
      s.look = BATH; s.boat = null; const sq = es(p, 0.12, 0.46), pop = seg(p, 0.55, 0.92), fly = pop > 0, h = fly ? 2.6 * pop * (1 - pop) * 1.9 : 0, sx = fly ? mix(0.05, 1.5, pop) : 0.05 + 0.03 * Math.sin(T * 30) * sq, sy = 0.86 + (fly ? h - pop * 0.4 : 0) + 0.02 * Math.sin(T * 27) * sq;
      s.cam = camera([0.15, 1.15, mix(5.2, 4.75, ez(p))], [0.05, mix(0.42, 0.55, sq), 0], 1.2, 0.01, 0.02 * sq * (fly ? 0 : 1), T); s.soap = { P: [sx, sy, 0.12], M: rot(0.35 + pop * 9, 0.18 + pop * 5, 0.5 + 0.1 * Math.sin(T * 3)) };
      const c = mix(0.62, 0.36, sq), op = fly ? back(cl(pop * 4)) * 0.35 : 0, w = Math.sin(T * 2.5) * 0.03, R = c + op, y = 0.86;
      s.tents = [{ P: [[-0.55, -0.7, -0.15], [-0.8 - w, 0.1, -0.15], [-0.78 - op, 0.95, -0.2], [-0.2, y + R + 0.28, -0.1], [R + 0.2, y + 0.3 + op, 0.16], [R - 0.05, y - R * 0.7 + 0.02, 0.36]], r0: 0.3, r1: 0.075, side: [0.75, -0.25, 0.25] }, { P: [[1.0, -0.7, 0.1], [0.95, -0.1, 0.12], [1.2 + w, 0.4, 0.15], [1.12, 0.95 + w * 3, 0.18], [0.8 + w * 2, 1.08, 0.22], [0.66, 0.74 + w * 2, 0.26]], r0: 0.18, r1: 0.05, side: [-1, 0.1, 0.4] }];
      s.bub = Array.from({ length: 10 }, (_, i) => { const u = (T * (0.1 + 0.07 * hash(i)) + hash(i * 3)) % 1; return [mix(-1.35, 1.35, hash(i + 4)) + 0.1 * Math.sin(T * 1.4 + i), -0.05 + u * 2.5, mix(-0.5, 0.65, hash(i * 5)), (0.05 + 0.09 * hash(i * 11)) * Math.min(1, (1 - u) * 6, u * 8)]; });
    } else if (k === 10 || k === 11) { // the barrel
      s.look = NIGHT; const w = sway(T + 1.3, 1);
      if (k === 10) {
        const B = boatAt(-1.5, -1.6, 0.35, 0.7), th = seg(p, 0.12, 0.42), fl = th >= 1; const P0 = B([0.1, 1.75, 0]), P1 = [1.35, 0.16, 0.5], Pq = fl ? [P1[0] + (p - 0.42) * 0.5, 0.12 + w.y * 1.1, P1[2]] : add(lerp(P0, P1, th), [0, th * (1 - th) * 3.4, 0]);
        s.barrel = { P: Pq, M: rot(0.45 + (fl ? 0.15 * Math.sin(T) : -th * 5), fl ? w.pitch * 1.8 : th * 7, T * (fl ? 0.7 : 3)) }; const f = es(p, 0.26, 0.6); s.cam = camera([mix(-0.7, 1.2, f), mix(1.6, 1.2, f), mix(6.2, 5.0, f)], [mix(-0.75, 1.15, f), mix(0.9, 0.45, f), 0], 1.2, 0, 0.012, T);
        spray([P1[0], 0.1, P1[2]], 9, 0.42, 1.0, 4, [0.6, 1.1, 0.4], D * 0.42); s.drops = { P: P1, t0: D * 0.42, once: 1 }; s.thump = fl ? [Pq, D * 0.5, 0.55] : null;
        const ar = th < 0.02 ? 0 : 1; s.act = actor(s.cam, B([0.0, -0.28, 0]), 1.85, (x) => A.captain(x, { t: T, mood: 'kararli', look: [0.8, ar ? 0.4 : -0.6], lean: ar * 0.12, armL: ar ? [16, -40] : [-11, -84], armR: ar ? [26, -46] : [11, -84], bendL: -1, bendR: 1 })); s.actAt = B([0, 0.3, 0]);
        s.act2 = actor(s.cam, B([-1.35, 0.42, 0]), 1.45, (x) => A.gull(x, { t: T, mood: 'duz', lookX: 1 })); s.act2At = B([-1.35, 0.6, 0]);
      } else {
        const go = es(p, 0.05, 1), B = boatAt(-1.9, 3.2, -0.5, 0.6), bx = mix(2.5, 5.4, go), bz = mix(-6, -20, go); s.barrel = { P: [bx, 0.15 + w.y, bz], M: rot(0.4, w.pitch * 2, T) }; s.cam = camera([mix(-1.6, -2.4, go), mix(3.4, 5.4, go), mix(10.6, 12.4, go)], [mix(-0.4, 0.8, go), 0.6, -4], 1.12, 0.02, 0.01, T); s.thump = [s.barrel.P, 0, 0.55];
        s.tents = [0, 1, 2, 3, 4].map((i) => { const z = mix(-3.5 - i * 1.7, -15 - i * 2, go) + 0.8 * Math.sin(T * 0.9 + i), x = mix(-3.6 + i * 1.9, 1.4 + i * 2.1, go); return stand(T * 1.5, { x, z, h: 3.6 + hash(i) * 1.8, r: 0.62, lean: [0.12, -0.16], curl: [0.6, 0, -1], ph: i * 1.7 }); });
        s.tents.forEach((q, i) => { if (i < 4) spray([q.P[0][0], 0.1, q.P[0][2]], 3, 0.8, 1.6, i * 7 + 2, [0.9, 0.7, 0.9]); });
        s.act = actor(s.cam, B([-0.1, -0.28, 0]), 1.85, (x) => A.captain(x, { t: T, mood: 'mutlu', look: [0.8, -0.2], armL: [-15, -31], armR: [20, -76 + Math.sin(T * 9) * 3], bendR: 1 })); s.actAt = B([-0.1, 0.3, 0]); s.act2 = actor(s.cam, B([1.2, 0.42, 0]), 1.45, (x) => A.gull(x, { t: T, mood: 'mutlu' })); s.act2At = B([1.2, 0.6, 0]); haze(6, -34, -16, 40, 4, 0.22);
      }
    } else { // morning, and the drum
      s.look = DAWN; s.lamp = 0.15; const last = k === 13, B = boatAt(0, 0, last ? 0.24 : 0.5, 0.3), u = ez(p);
      if (!last) { s.cam = camera([mix(1.7, 0.7, u), mix(1.5, 1.9, u), mix(6.2, 8.6, u)], [0, mix(1.1, 1.7, u), -2], 1.16, 0, 0.004, T); haze(9, -24, -4, 30, 2.6, 0.2); } else {
        const up = es(p, 0.45, 0.98); s.cam = camera([mix(0.6, 0.15, up), mix(1.1, 0.72, up), mix(5.0, 6.6, up)], [mix(0.15, 0, up), mix(0.95, 2.9, up), -2], 1.17, 0, 0.004 + 0.04 * up, T); haze(7, -24, -8, 30, 3, 0.24);
        const rise = (d, o) => { const q = stand(T, o), dy = (o.h + 1.5) * (1 - es(p, 0.45 + d, 0.92 + d * 0.5)); q.P = q.P.map((v) => [v[0], v[1] - dy, v[2]]); return q; }; s.tents = [rise(0, { x: -4.2, z: -7, h: 9, r: 1.2, curl: [1, 0, 0.5], ph: 0, base: -4 }), rise(0.05, { x: 4.4, z: -8, h: 10.6, r: 1.3, curl: [-1, 0, 0.5], ph: 2, base: -4 }), rise(0.1, { x: 0.4, z: -13, h: 13, r: 1.6, curl: [-1, 0, 0.8], ph: 4, base: -5 })];
        for (const [x, z] of [[-4.2, -7], [4.4, -8]]) spray([x, 0.9, z + 1.2], 7, 1.4, 1.8, x + 30, [1.3, 1.6, 0.7], D * 0.5);
      }
      const drum = last, see = last && p > 0.62; s.act = actor(s.cam, B([-0.45, -0.28, 0]), 1.85, (x) => A.captain(x, { t: see || !last ? T : T, mood: !last ? 'uyku' : see ? 'korku' : 'kisik', look: [last && !see ? 1 : 0, 0], tilt: last ? 0 : 0.12 + 0.03 * Math.sin(T * 1.4), armL: see ? [-13, -70] : [-14, -30], armR: see ? [13, -70] : [14, -30], bendL: see ? -1 : 1, bendR: see ? 1 : -1 })); s.actAt = B([-0.45, 0.3, 0]);
      s.act2 = actor(s.cam, B([0.85, 0.4, 0]), 1.6, (x) => A.gull(x, { t: T, mood: drum ? 'mutlu' : 'duz', drum })); s.act2At = B([0.85, 0.6, 0]); if (!last) s.zzz = B([-0.2, 1.6, 0]);
    }
    return s;
  }

  function can(x, cx, cy, label) { const A = root.InkActors; x.save(); x.translate(cx, cy); A.piece(x, () => { x.beginPath(); x.roundRect(-9, -20, 18, 20, 2); }, '#e9b33a', { w: 1.8 }); x.fillStyle = '#fff4d8'; x.fillRect(-9, -14, 18, 9); x.strokeStyle = A.INK; x.lineWidth = 0.8; x.strokeRect(-9, -14, 18, 9); x.fillStyle = '#7a2c14'; x.font = '900 4.1px Ink'; x.textAlign = 'center'; const w = label.split(' '); x.fillText(w[0], 0, -10); x.fillText(w[1], 0, -6.2); x.restore(); }
  // White technical drawing of a bus, drawn in from left to right
  function bus(x, cx, cy, w, d, X) {
    const s = w / 120; x.save(); x.translate(cx - w / 2, cy); x.beginPath(); x.rect(-20, -160, (w + 40) * d, 520); x.clip(); x.scale(s, s); x.strokeStyle = '#f4f7ee'; x.lineWidth = 0.62; x.lineJoin = 'round'; x.shadowColor = 'rgba(200,255,245,.8)'; x.shadowBlur = 9;
    const r = (a, b, c, e, k = 0.8) => { x.beginPath(); x.roundRect(a, b, c, e, k); x.stroke(); }; r(0, 0, 120, 27, 3); r(3, 4, 13, 12); for (let i = 0; i < 7; i++) r(33 + i * 11.4, 4, 9.6, 10); r(19, 4, 11, 21); x.beginPath(); x.moveTo(24.5, 4); x.lineTo(24.5, 25); x.moveTo(0, 18.5); x.lineTo(19, 18.5); x.moveTo(30, 18.5); x.lineTo(120, 18.5); x.stroke(); r(8, -4.4, 40, 4.4, 1); r(70, -3, 22, 3, 1);
    for (const c of [30 + 6, 94]) { x.beginPath(); x.arc(c, 27, 6.4, 0, 7); x.stroke(); x.beginPath(); x.arc(c, 27, 2.6, 0, 7); x.stroke(); }
    const pp = (a) => { x.beginPath(); x.arc(a, 7.4, 1.5, 0, 7); x.stroke(); x.beginPath(); x.moveTo(a - 2.4, 14); x.quadraticCurveTo(a, 8.4, a + 2.4, 14); x.stroke(); }; [38, 61, 72.4, 95.4].forEach(pp); pp(9.6);
    x.beginPath(); x.moveTo(0, 40); x.lineTo(120, 40); x.moveTo(3, 38); x.lineTo(0, 40); x.lineTo(3, 42); x.moveTo(117, 38); x.lineTo(120, 40); x.lineTo(117, 42); x.moveTo(0, 36); x.lineTo(0, 44); x.moveTo(120, 36); x.lineTo(120, 44); x.stroke();
    x.fillStyle = '#f4f7ee'; x.font = '900 7.4px Ink'; x.textAlign = 'center'; x.fillText(X.bus, 60, -9); x.font = '900 7px Ink'; x.shadowBlur = 0; x.strokeStyle = '#140b0a'; x.lineWidth = 2; x.strokeText(X.m, 60, 50); x.fillText(X.m, 60, 50); x.restore();
  }

  // Cues of a line: [time in line (0..1 of its span, or seconds when s), name, gain]
  const CUES = [
    [[0, 'canavar', 0.9], [0.05, 'sicrama', 0.6], [0.3, 'sicrama', 0.5], [0.62, 'dur', 0.8]], [[0, 'dalis', 1], [0.5, 'kalp', 0.8], [0.78, 'kalp', 0.8]], [[0.0, 'zil', 0.7], [0.3, 'zil', 0.8], [0.6, 'zil', 0.9]], [[0.08, 'cizim', 0.7], [0.42, 'goz', 1]],
    [[0.12, 'yuksel', 0.8], [0.5, 'gicirti', 0.6]], [[0.05, 'vantuz', 0.6], [0.28, 'vantuz', 0.7], [0.5, 'vantuz', 0.7], [0.72, 'vantuz', 0.8]], [[0, 'ciglik', 0.9]], [[0.0, 'ding', 0.5], [0.3, 'firca', 0.6], [0.48, 'firca', 0.6], [0.66, 'firca', 0.6], [0.6, 'parilti', 0.6]],
    [[0, 'gecis', 0.7], [0.14, 'gicir', 0.6], [0.32, 'gicir', 0.7], [0.55, 'pop', 1], [0.92, 'duck', 0.7]], [[0, 'gecis', 0.7], [0.15, 'kayma', 0.9], [0.62, 'dalga', 1]], [[0.12, 'gecis', 0.8], [0.42, 'sicrama', 1]], [[0.02, 'canavar', 0.55]], [[0, 'huzur', 0.8]], [[0.45, 'yuksel', 1], [0.75, 'canavar', 1]],
  ];
  root.InkStory = { id: 'kraken', LINES, TEXT, GULL, CAPTION_Y, CUES, stage, helpers: { cl, mix, ez, seg, es, hash, noise, nrm, sub, len, back, add, mul, lerp, camera, rot, at, stand, sway, bus, looks: { SEA, NIGHT, DAWN, UNDER, BATH } }, info: (k) => ({ y: CAPTION_Y[k], yell: k === GULL, tr: { 3: 'zoom', 8: 'pan', 9: 'pan', 6: 'cut', 7: 'pan', 12: 'fade' }[k] }), sound: { bed: (k) => (k >= 1 && k <= 3 ? 'alti' : k === 8 ? 'oda' : k >= 12 ? 'sakin' : 'deniz'), major: (k) => [7, 8, 10, 11, 12].includes(k), calm: (k) => k === 12, hush: [[0, 0.66, 1], [4, 0.55, 1], [6, 0, 1]], beats: [{ k: 10, u: 0.5, to: 11, per: 0.55, g: 0.75, end: 0.25, hz: 82 }, { k: 13, u: 0, to: 13, per: 0.21, drum: 1 }] } };
})(typeof window !== 'undefined' ? window : globalThis);
