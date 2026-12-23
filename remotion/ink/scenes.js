// Shots for any topic (no creature needed) and objects designed by Claude from simple parts.
// guide.js passes its helpers in as K; every draw function fills K.s like the creature shots do.
(function (root) {
  const H = root.InkStory.helpers, M3 = root.InkModels, { cl, mix, ez, seg, es, hash, back, add, camera, sway } = H, { euler, qrot, MAT } = M3;
  const RAD = Math.PI / 180, SHAPES = ['kutu', 'kure', 'silindir', 'koni', 'piramit', 'halka', 'cubuk', 'ucgen'], PART_MAX = 26;
  const FEEL = { anlatir: 'eliyle anlatır', dusunur: 'eli çenesinde düşünür', coskulu: 'kollarını havaya kaldırır', uzgun: 'başı önde, üzgün', saskin: 'şaşırıp donakalır', korkar: 'korkar' };
  const FLY = { durur: 'gökte süzülür', gecer: 'gökte bir yandan öbür yana geçer', iner: 'yukarıdan iner', yukselir: 'yerden göğe yükselir' };
  const RESULT = { parlar: 'pırıldar', sallanir: 'sarsılır', buyur: 'büyür', kuculur: 'küçülür', devrilir: 'devrilir', ucar: 'havalanıp gider' };

  // yazilar: [min, max, what to write]; 'NESNE?' = optional object
  const SHOTS = {
    dev: { d: 'konunun ana nesnesi dağ gibi büyük, minicik kahramanın arkasında; kamera geri çekildikçe ortaya çıkar. Yaratıksız videolar için en güçlü açılış', p: { nesne: 'NESNE' }, y: 1690, tr: 'pan' },
    anlat: { d: 'kahraman orta planda izleyiciye anlatır; istenirse yanında bir nesne durur', p: { duygu: FEEL, nesne: 'NESNE?' }, y: 1600, tr: 'pan' },
    incele: { d: 'nesne kaide üstünde yakından incelenir, parçalarına çizgiyle etiket bağlanır', p: { nesne: 'NESNE', yazilar: [0, 3, 'parça etiketleri'], parcalar: 'etiketlerin sırayla göstereceği parça adları (kendi tasarladığın nesnedeki "ad" değerleri), ör. ["kapak","govde"]' }, y: 1600, tr: 'zoom' },
    karsilastir: { d: 'iki nesne yan yana kaidelerde, altlarında adları', p: { nesne: 'NESNE', nesne2: 'NESNE', yazilar: [2, 2, 'iki nesnenin adı'], buyuk: { esit: 'aynı boyda', sol: 'ilki daha büyük', sag: 'ikincisi daha büyük' } }, y: 1600, tr: 'pan' },
    surec: { d: 'üç basamak üstünde üç nesne sırayla belirir, aralarında oklar: süreç, evrim, neden-sonuç', p: { nesne: 'NESNE', nesne2: 'NESNE', nesne3: 'NESNE', yazilar: [3, 3, 'üç adımın adı'] }, y: 1600, tr: 'pan' },
    donusum: { d: 'kaidedeki nesne duman içinde başka bir nesneye dönüşür', p: { nesne: 'NESNE', nesne2: 'NESNE' }, y: 1600, tr: 'cut' },
    uygula: { d: 'kahraman elindeki nesneyi (nesne) başka bir nesne (nesne2) üzerinde kullanır, o da tepki verir', p: { nesne: 'NESNE', nesne2: 'NESNE', etki: { ses: 'halka halka ses', isik: 'parlak ışık', koku: 'kıvrılan koku', parilti: 'pırıltı', yok: 'etki yok' }, sonuc: RESULT }, y: 1600, tr: 'cut' },
    cogal: { d: 'aynı nesne pıtır pıtır çoğalıp ortalığı doldurur: kalabalık, bolluk, yayılma', p: { nesne: 'NESNE' }, y: 1600, tr: 'cut' },
    gokyuzu: { d: 'nesne gökyüzünde, kahraman ve yardımcısı aşağıdan bakar', p: { nesne: 'NESNE', hareket: FLY }, y: 1690, tr: 'pan' },
    yolculuk: { d: 'kahraman ve yardımcısı yürür (denizde tekneyle, uzayda süzülerek gider), arkadan büyük bir nesne geçer', p: { nesne: 'NESNE?' }, y: 1600, tr: 'pan' },
    konus: { d: 'kahraman başka biriyle karşı karşıya: tarihî kişi, usta, doktor, kral...', p: { kisi: 'KIYAFET', kisi_cins: { erkek: 'erkek', kadin: 'kadın' }, nesne: 'NESNE?' }, y: 1600, tr: 'pan' },
    sayi: { d: 'ekranda dev bir sayı, altında kısa açıklaması; kahraman onu gösterir', p: { sayi: 'ekrandaki sayı, en fazla 9 harf, ör. "%70", "1453", "8 dakika"', yazilar: [1, 1, 'sayının ne olduğu'] }, y: 1690, tr: 'zoom' },
    grafik: { d: 'yerden yükselen 2-4 sütun: miktarları kıyaslar', p: { yazilar: [2, 4, 'sütun adları'], degerler: 'sütunların sayısal değerleri, yazilar ile aynı sayıda, ör. [12, 48]', birim: 'birim, en fazla 6 harf, boş olabilir' }, y: 1690, tr: 'pan' },
    liste: { d: 'kâğıt levhalarda 2-4 madde ya da tarih sırayla belirir', p: { yazilar: [2, 4, 'maddeler'], yillar: 'isteğe bağlı: her maddenin başındaki yıl ya da saat, ör. ["1299","1453"]; boşsa 1, 2, 3 yazılır' }, y: 1690, tr: 'pan' },
    kapanis: { d: 'kahraman ve yardımcısı gülerek el sallar, kamera uzaklaşır; arkada istenirse büyük bir nesne. Yaratıksız videonun son çekimi', p: { nesne: 'NESNE?' }, y: 1690, tr: 'fade' },
  };
  const CUES = {
    dev: [[0, 'yuksel', 0.6], [0.55, 'dur', 0.7]], anlat: [[0, 'gecis', 0.5]], incele: [[0, 'gecis', 0.6], [0.2, 'cizim', 0.5], [0.4, 'cizim', 0.4]], karsilastir: [[0.05, 'pop', 0.5], [0.3, 'pop', 0.5]], surec: [[0.05, 'pop', 0.6], [0.35, 'pop', 0.6], [0.65, 'pop', 0.6]], donusum: [[0.4, 'gecis', 0.9], [0.5, 'parilti', 0.7]],
    cogal: [0.08, 0.2, 0.32, 0.44, 0.56].map((q) => [q, 'pop', 0.5]), gokyuzu: [[0, 'gecis', 0.8], [0.4, 'huzur', 0.4]], yolculuk: [[0, 'gecis', 0.5]], konus: [[0, 'gecis', 0.5]], uygula: [[0, 'gecis', 0.5]], sayi: [[0.04, 'dur', 0.7], [0.3, 'ding', 0.6]], grafik: [[0.08, 'pop', 0.5], [0.25, 'pop', 0.5], [0.6, 'ding', 0.5]], liste: [[0.06, 'cizim', 0.5], [0.3, 'cizim', 0.5], [0.55, 'cizim', 0.5]], kapanis: [[0, 'huzur', 0.8]],
  };

  // --- objects designed by Claude -----------------------------------------------------------------------------------
  const num = (v, d = 0, lim = 100) => { const n = Number(v); return v != null && Number.isFinite(n) ? Math.max(-lim, Math.min(lim, n)) : d; }, vec = (v, d, lim) => d.map((q, i) => num(Array.isArray(v) ? v[i] : undefined, q, lim));
  const hex = (c, where) => { const m = /^#?([0-9a-f]{6})$/i.exec(String(c || '').trim()); if (!m) throw new Error(`${where}: "renk" #rrggbb biçiminde olmalı`); return `#${m[1].toLowerCase()}`; };
  function cleanObject(o, id) { // -> { ad, parcalar }; throws a message Claude can act on
    const L = Array.isArray(o?.parcalar) ? o.parcalar.slice(0, 40) : [], out = []; let n = 0;
    L.forEach((q, i) => {
      const w = `nesneler.${id}.parcalar[${i}]`, b = String(q?.b || '').trim(); if (!SHAPES.includes(b)) throw new Error(`${w}: "b" geçersiz: "${q?.b}". Seçenekler: ${SHAPES.join(', ')}`);
      const doku = String(q.doku || 'duz'); if (!Object.hasOwn(MAT, doku)) throw new Error(`${w}: "doku" geçersiz: "${q.doku}". Seçenekler: ${Object.keys(MAT).join(', ')}`);
      const r = { b, yer: vec(q.yer, [0, 0, 0]), olcu: (Array.isArray(q.olcu) ? q.olcu : [q.olcu]).slice(0, 3).map((v) => Math.max(0, num(v, 0.1))), renk: hex(q.renk, w), doku }; if (!r.olcu[0]) r.olcu[0] = 0.02;
      if (q.ad) r.ad = String(q.ad).slice(0, 30); if (q.don) r.don = vec(q.don, [0, 0, 0], 720); if (b === 'cubuk') r.uc = vec(q.uc, [r.yer[0], r.yer[1] + 0.5, r.yer[2]]);
      if (b === 'ucgen') { if (!Array.isArray(q.kose) || q.kose.length !== 3) throw new Error(`${w}: "kose" üç nokta olmalı`); r.kose = q.kose.map((k) => vec(k, [0, 0, 0])); }
      if (q.ayna === true) r.ayna = true; n += r.ayna ? 2 : 1; out.push(r);
    });
    if (out.length < 2) throw new Error(`nesneler.${id}: en az 2 parça gerekli`); if (n > PART_MAX) throw new Error(`nesneler.${id}: en fazla ${PART_MAX} parça olabilir (aynalananlar iki sayılır), ${n} geldi`);
    return { ad: String(o.ad || id).slice(0, 40), parcalar: out };
  }
  const flip = (v) => v && [-v[0], v[1], v[2]];
  // Parts -> model centred on x/z, standing on y=0, longest side 0.8
  function buildObject(def) {
    const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9], list = def.parcalar.flatMap((q) => (q.ayna ? [q, { ...q, yer: flip(q.yer), don: q.don && [q.don[0], -q.don[1], -q.don[2]], uc: flip(q.uc), kose: q.kose?.map(flip) }] : [q]));
    const S = list.map((q) => {
      const d = q.don || [0, 0, 0], o = q.olcu, tall = q.b === 'koni' || q.b === 'piramit', g = (i) => Math.max(0.01, o[i] ?? o[0]);
      return { ...q, q: euler(d[1] * RAD, d[0] * RAD, d[2] * RAD), o: [g(0), q.b === 'halka' ? Math.max(0.01, o[1] ?? o[0] * 0.15) : g(1), tall ? o[2] ?? 0 : g(2)], c: [1, 3, 5].map((i) => cl(parseInt(q.renk.slice(i, i + 2), 16) / 255, 0.035, 0.97)) };
    });
    const grow = (p, r) => { for (let i = 0; i < 3; i++) { lo[i] = Math.min(lo[i], p[i] - r); hi[i] = Math.max(hi[i], p[i] + r); } }, tip = (q) => q.olcu[1] ?? q.olcu[0];
    for (const q of S) {
      if (q.b === 'cubuk') { grow(q.yer, q.o[0] / 2); grow(q.uc, tip(q) / 2); continue; } if (q.b === 'ucgen') { q.kose.forEach((k) => grow(k, q.o[0] / 2)); continue; }
      const [a, b, c] = q.o, side = q.b === 'halka' ? (a + b) / 2 : q.b === 'silindir' ? a / 2 : Math.max(a, c) / 2, h = q.b === 'kutu' || q.b === 'kure' ? [a / 2, b / 2, c / 2] : [side, b / 2, side];
      for (let i = 0; i < 8; i++) grow(add(q.yer, qrot(q.q, h.map((v, j) => v * ((i >> j) & 1 ? 1 : -1)))), 0);
    }
    const k = 0.8 / Math.max(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2], 0.01), P = (p) => [(p[0] - (lo[0] + hi[0]) / 2) * k, (p[1] - lo[1]) * k, (p[2] - (lo[2] + hi[2]) / 2) * k], parts = {};
    for (const q of S) if (q.ad && !parts[q.ad]) parts[q.ad] = P(q.b === 'cubuk' ? q.yer.map((v, i) => (v + q.uc[i]) / 2) : q.b === 'ucgen' ? [0, 1, 2].map((i) => (q.kose[0][i] + q.kose[1][i] + q.kose[2][i]) / 3) : q.b === 'halka' || (q.b === 'silindir' && q.o[0] > q.o[1] * 2.5) ? add(q.yer, qrot(q.q, [q.o[0] * 0.38, 0, q.o[0] * 0.3])) : add(q.yer, [0, 0, (q.b === 'kutu' || q.b === 'kure' ? q.o[2] : q.o[0]) * 0.45])); // wide discs and rings are pointed at near their rim
    const fn = (m) => {
      for (const q of S) {
        const p = P(q.yer), o = q.o.map((v) => v * k), t = MAT[q.doku], r = Math.min(0.02, Math.min(o[0], o[1], o[2] || o[0]) * 0.2);
        if (q.b === 'kutu') m.box(p, o.map((v) => v / 2), q.c, t, { q: q.q, round: r }); else if (q.b === 'kure') m.ball(p, o.map((v) => v / 2), q.c, t, 0, q.q); else if (q.b === 'silindir') m.cyl(p, o[0] / 2, o[1] / 2, q.c, t, { q: q.q, round: r });
        else if (q.b === 'koni' || q.b === 'piramit') m.frustum(p, o[0] / 2, o[2] / 2, o[1] / 2, q.b === 'piramit', q.c, t, q.q); else if (q.b === 'halka') m.ring(p, o[0] / 2, o[1] / 2, q.c, t, q.q); else if (q.b === 'cubuk') m.cone(p, P(q.uc), o[0] / 2, (tip(q) * k) / 2, q.c, t); else m.tri(P(q.kose[0]), P(q.kose[1]), P(q.kose[2]), o[0] / 2, q.c, t);
      }
    };
    return { fn, parts, count: S.length, c: [0, 0, 0], w: Math.max(hi[0] - lo[0], (hi[2] - lo[2]) * 0.8) * k, h: (hi[1] - lo[1]) * k };
  }

  // --- drawings on top of the world ---------------------------------------------------------------------------------
  const INKC = '#1a120f', pop = (v) => back(cl(v));
  function plate(x, txt, cx, cy, size, { max = 380, fill = '#fff3d6', k = 1, rot = 0, tag = '' } = {}) { // paper sign with an optional red tag in front
    if (!txt || k <= 0) return; x.save(); const font = () => { x.font = `900 ${size}px Ink`; }, width = () => [x.measureText(txt).width, tag ? x.measureText(tag).width + size * 0.9 : 0]; font(); let [w, g] = width(); const full = w + g + size * 0.9; if (full > max) { size *= max / full; font(); [w, g] = width(); }
    const W = w + g + size * 0.9, h = size * 1.7; cx = cl(cx, W / 2 + 24, 1056 - W / 2); x.translate(cx, cy); x.rotate(rot); x.scale(k, k); x.lineJoin = 'round'; x.fillStyle = 'rgba(20,10,10,.35)'; x.beginPath(); x.roundRect(-W / 2 + 7, -h / 2 + 9, W, h, size * 0.3); x.fill(); x.fillStyle = fill; x.strokeStyle = INKC; x.lineWidth = 7; x.beginPath(); x.roundRect(-W / 2, -h / 2, W, h, size * 0.3); x.fill(); x.stroke();
    x.textBaseline = 'middle'; x.textAlign = 'left'; if (tag) { x.fillStyle = '#c8412c'; x.beginPath(); x.roundRect(-W / 2 + 4, -h / 2 + 4, g - 2, h - 8, size * 0.22); x.fill(); x.fillStyle = '#fff8e6'; x.fillText(tag, -W / 2 + size * 0.42, size * 0.06); } x.fillStyle = INKC; x.fillText(txt, -W / 2 + g + size * 0.45, size * 0.06); x.restore();
  }
  const strokes = (x, f) => { x.lineCap = 'round'; x.lineJoin = 'round'; for (const [w, c] of [[17, INKC], [8, '#fff3d6']]) { x.lineWidth = w; x.strokeStyle = c; x.beginPath(); f(); x.stroke(); } };
  const arrow = (x, a, b, u) => { if (u <= 0) return; const e = [mix(a[0], b[0], u), mix(a[1], b[1], u)], an = Math.atan2(b[1] - a[1], b[0] - a[0]); strokes(x, () => { x.moveTo(a[0], a[1]); x.lineTo(e[0], e[1]); for (const s of [-0.6, 0.6]) { x.moveTo(e[0], e[1]); x.lineTo(e[0] - Math.cos(an + s) * 30, e[1] - Math.sin(an + s) * 30); } }); };
  const count = (v, u) => { const m = /^(\D*)(\d+)(\D*)$/.exec(v); return m && !/^[12]\d{3}$/.test(m[2]) && m[2].length < 7 ? `${m[1]}${Math.round(Number(m[2]) * ez(u))}${m[3]}` : v; }; // counts up, but a year stands still

  const POSE = {
    anlatir: (T) => ({ mood: 'duz', armR: [31, -54 + 4 * Math.sin(T * 5)], armL: [-19, -40 + 3 * Math.sin(T * 4)], bendR: -1, talk: 1, look: [0.2, 0] }), dusunur: () => ({ mood: 'kisik', armR: [8, -60], armL: [-15, -36], look: [0.4, -0.7], tilt: 0.06 }), coskulu: (T) => ({ mood: 'mutlu', armL: [-24, -86 + 4 * Math.sin(T * 11)], armR: [24, -86 - 4 * Math.sin(T * 11)], bendL: -1, bendR: 1 }),
    uzgun: () => ({ mood: 'uyku', armL: [-14, -30], armR: [14, -30], tilt: 0.1, look: [0, 0.6] }), saskin: () => ({ mood: 'saskin', armL: [-20, -72], armR: [20, -72], bendL: -1, bendR: 1 }), korkar: () => ({ mood: 'korku', armL: [-13, -68], armR: [13, -68], bendL: -1, bendR: 1 }),
  };
  const BARS = [[0.82, 0.25, 0.17], [0.95, 0.68, 0.18], [0.2, 0.55, 0.55], [0.42, 0.34, 0.66]];

  function draw(c, K) {
    const { s, T, D, t, p, place, man, pal, other, prop, fit, sparkle, waves, haze, spray, HY, PY, sea, space, room } = K, tip = c.tip, L = c.yazilar || [], near = (z) => (room ? Math.max(z, -2.9) : z), big = (v) => (room ? v * 0.5 : v), has = !!c.nesne && c.nesne !== 'yok';
    const base = (h) => (sea ? -0.25 - h * 0.08 + sway(T + 2, 0.7).y : space ? 0.12 * Math.sin(T * 1.2) : 0); // floats at sea and in space
    const plinth = (x, z, r, h) => { const b = sea ? -0.8 : space ? h - 0.16 : 0; s.M.add((m) => { m.cyl([x, (h + b) / 2, z], r, (h - b) / 2, [0.62, 0.55, 0.47], 8, { round: 0.05 }); m.cyl([x, h - 0.05, z], r * 1.08, 0.055, [0.74, 0.66, 0.55], 8, { round: 0.03 }); }); };
    const cam = (a, b, f = 1.16, shake = 0.004) => { s.cam = camera(a, b, f, 0, shake, T); }, mist = (al = 0.2) => haze(5, -25, -11, 28, 2.6, al);
    s.flatC = [0, 0, -3];
    if (tip === 'dev') {
      const u = es(p, 0.02, 0.8), see = es(p, 0.55, 0.68), S = fit(c.nesne, big(6.6), big(5.7)), B = place(0, 0, 0.3); cam([mix(0.05, 0.12, u), mix(1.3, room ? 1.2 : 0.95, u), mix(4.9, room ? 6.8 : 7.6, u)], [0, mix(1.2, room ? 1.9 : 3.5, u), -3], 1.16, 0.006);
      prop(c.nesne, [0.55, base(S.h) - (space ? 0.4 : 0), near(-6.5)], { scale: S.k, yaw: -0.35 + 0.3 * u + 0.05 * Math.sin(T) }); haze(7, -24, -9, 28, 2.7, 0.24);
      man(B([-0.5, HY, 0]), see > 0.5 ? { ...POSE.saskin(T), look: [0.2, -0.9] } : { mood: p > 0.25 ? 'duz' : 'kararli', wind: 0.3 }); pal(B([0.85, PY, 0.2]), { mood: see > 0.5 ? 'mutlu' : 'duz' });
    } else if (tip === 'anlat') {
      const B = place(0, 0, 0.16); cam([mix(-0.15, 0.12, ez(p)), 1.35, mix(5.7, 5.1, ez(p))], [0, 1.18, 0]); man(B([has ? -0.52 : -0.2, HY, 0]), (POSE[c.duygu] || POSE.anlatir)(T)); mist();
      if (has) { const S = fit(c.nesne, 1.0, 0.86), u = Math.max(0.02, pop(seg(p, 0.05, 0.25))); if (sea) prop(c.nesne, B([0.75, 0.55, 0.1]), { scale: S.k * 0.75 * u, yaw: 0.3 * Math.sin(T) }); else { plinth(0.7, -0.1, 0.44, 0.42); prop(c.nesne, [0.7, 0.42, -0.1], { scale: S.k * u, yaw: -0.3 + 0.3 * Math.sin(T * 0.9) }); } } else pal(B([0.85, PY, 0.2]), { lookX: -1, mood: c.duygu === 'coskulu' ? 'mutlu' : 'duz' });
    } else if (tip === 'incele') {
      const S = fit(c.nesne, 2.25, 1.75), y = 0.55, yaw = -0.22 + 0.4 * Math.sin(p * 2.6 - 0.8), Q = [0, y, 0]; cam([mix(0.4, -0.2, ez(p)), 1.75, mix(6.7, 5.8, ez(p))], [0, y + S.h * 0.5 + 0.02, 0]); plinth(0, 0, 0.95, y); prop(c.nesne, Q, { scale: S.k, yaw }); mist(); sparkle([0, y + S.h * 0.6, 0.6], es(p, 0.05, 0.2) * (1 - es(p, 0.4, 0.6)), 0.9, 6);
      const parts = K.partsOf(c.nesne), cs = Math.cos(yaw), sn = Math.sin(yaw), an = L.map((_, i) => { const q = parts[c.parcalar?.[i]] || [i % 2 ? 0.12 : -0.12, (S.h / S.k) * [0.75, 0.5, 0.22][i], 0.05]; return s.cam.project([(q[0] * cs + q[2] * sn) * S.k, y + q[1] * S.k, (q[2] * cs - q[0] * sn) * S.k]); });
      // Sides follow the parts from left to right, so the lines never cross; fixed for the whole shot
      const x0 = L.map((_, i) => (parts[c.parcalar?.[i]] || [i % 2 ? 0.12 : -0.12])[0]), order = x0.map((_, i) => i).sort((a, b) => x0[a] - x0[b] || a - b), side = x0.map((v, i) => (L.length === 1 ? v < 0.03 : order.indexOf(i) < Math.ceil(L.length / 2)));
      const h0 = L.map((_, i) => (parts[c.parcalar?.[i]] || [0, 0.6 - i * 0.2])[1]), rank = h0.map((h, i) => h0.filter((o, j) => side[j] === side[i] && (o > h || (o === h && j < i))).length);
      s.overlay = (x) => [0, 1].forEach((pass) => L.forEach((txt, i) => { const u = seg(p, 0.12 + i * 0.16, 0.26 + i * 0.16), cy = (side[i] ? 390 : 480) + rank[i] * 150, cx = side[i] ? 270 : 810, q = an[i]; if (u <= 0) return; if (pass) { plate(x, txt, cx, cy, 50, { k: pop(u * 1.5), max: 420 }); return; } strokes(x, () => { x.moveTo(cx, cy); x.lineTo(mix(cx, q.x, u), mix(cy, q.y, u)); }); if (u >= 1) { x.fillStyle = '#c8412c'; x.strokeStyle = INKC; x.lineWidth = 5; x.beginPath(); x.arc(q.x, q.y, 13, 0, 7); x.fill(); x.stroke(); } }));
    } else if (tip === 'karsilastir') {
      cam([mix(-0.3, 0.3, ez(p)), 1.7, 7.0], [0, 1.55, 0]); mist(); const N = [c.nesne, c.nesne2].map((n, i) => { const x = i ? 0.9 : -0.9, k = c.buyuk === (i ? 'sol' : 'sag') ? 0.5 : 1, S = fit(n, 2.3 * k, 1.5 * k), u = pop(seg(p, 0.03 + i * 0.22, 0.2 + i * 0.22)); plinth(x, 0, 0.72, 0.45); if (u > 0.01) prop(n, [x, 0.45, 0], { scale: S.k * u, yaw: (i ? -0.3 : 0.3) + 0.2 * Math.sin(T * 0.8 + i) }); return [s.cam.project([x, 0.1, 0.8]), u]; });
      s.overlay = (x) => N.forEach(([q, u], i) => plate(x, L[i], q.x, q.y + 34, 50, { k: u, max: 440 }));
    } else if (tip === 'surec') {
      cam([mix(-0.3, 0.25, ez(p)), 2.0, 7.6], [0, 1.6, 0], 1.14); mist();
      const Q = [c.nesne, c.nesne2, c.nesne3].map((n, i) => { const x = (i - 1) * 1.18, y = 0.3 + i * 0.52, S = fit(n, 1.15, 1.0), u = pop(seg(p, 0.03 + i * 0.3, 0.17 + i * 0.3)), b = sea ? -0.8 : space ? y - 0.12 : 0; s.M.add((m) => m.box([x, (y + b) / 2, 0], [0.56, (y - b) / 2, 0.5], [0.66, 0.57, 0.47], 8, { round: 0.04 })); if (u > 0.01) prop(n, [x, y, 0], { scale: S.k * u, yaw: 0.3 * Math.sin(T * 0.9 + i) }); return { top: s.cam.project([x, y + S.h, 0]), face: s.cam.project([x, y - 0.16, 0.5]), u }; });
      s.overlay = (x) => { if (!space) for (let i = 0; i < 2; i++) { const a = Q[i].face, b = Q[i + 1].face; arrow(x, [a.x + 20, a.y], [b.x - 30, b.y + 20], seg(p, 0.2 + i * 0.3, 0.32 + i * 0.3)); } Q.forEach((q, i) => plate(x, L[i], q.top.x, q.top.y - 62, 42, { k: q.u, max: 325 })); };
    } else if (tip === 'donusum') {
      const g = es(p, 0.4, 0.5), n = g < 0.5 ? c.nesne : c.nesne2, S = fit(n, 2.1, 1.75), sh = es(p, 0.2, 0.42) * (1 - g), u = g < 0.5 ? 1 - 0.25 * es(p, 0.36, 0.45) : back(seg(p, 0.42, 0.62)); cam([0.2, 1.7, mix(6.4, 5.7, ez(p))], [0, 1.5, 0], 1.16, 0.004 + 0.03 * sh); plinth(0, 0, 0.95, 0.5); prop(n, [Math.sin(T * 50) * 0.03 * sh, 0.5, 0], { scale: S.k * Math.max(0.05, u), yaw: g < 0.5 ? 0.2 : 0.2 + (1 - es(p, 0.45, 0.8)) * 4 });
      const w = Math.exp(-(((p - 0.46) / 0.09) ** 2)); if (w > 0.02) for (let i = 0; i < 14; i++) { const a = hash(i) * 6.283; s.puffs.push([[Math.cos(a) * 0.8, 0.7 + hash(i * 3) * 1.6, 0.4 + Math.sin(a) * 0.6], 0.75 * (0.6 + 0.6 * hash(i * 5)), 0.85 * w, hash(i + 2), 0.35]); } sparkle([0, 1.5, 0.8], es(p, 0.5, 0.6), 1.2, 9);
    } else if (tip === 'uygula') {
      const B = place(-0.75, 0.3, 0.2), on = es(p, 0.25, 0.36), re = es(p, 0.45, 0.8), r = c.sonuc, S = fit(c.nesne2, 1.7, 1.45), wob = r === 'sallanir' ? re * (1 - es(p, 0.92, 1)) : 0, k = r === 'buyur' ? mix(1, 1.45, re) : r === 'kuculur' ? mix(1, 0.4, re) : 1, up = r === 'ucar' ? re * re * 5 : 0; cam([mix(-0.1, 0.15, ez(p)), 1.45, 6.4], [0.12, 1.45, 0], 1.16, 0.004 + 0.02 * wob);
      const y = base(0.4) + up + (sea ? 0.2 : 0), Q = B([0.62, 0.92, 0.3]); prop(c.nesne2, [0.95 + Math.sin(T * 40) * 0.03 * wob, y, -0.5], { scale: S.k * k, yaw: -0.3, roll: r === 'devrilir' ? -1.35 * es(p, 0.45, 0.62) : Math.sin(T * 34) * 0.05 * wob }); prop(c.nesne, Q, { scale: fit(c.nesne, 0.6, 0.6).k, yaw: -0.2, roll: Math.sin(T * 14) * 0.12 * on });
      man(B([-0.1, HY, 0]), { mood: re > 0.6 ? 'mutlu' : 'kararli', look: [0.8, 0], armR: [29, -47], bendR: -1, armL: [-17, -40], lean: 0.05 * on }); waves(c.etki, add(Q, [0, 0.35, 0]), [0.95, y + S.h * 0.5, -0.5], on * (1 - 0.7 * es(p, 0.85, 1))); if (r === 'parlar') sparkle([0.95, y + S.h * 0.5, 0.2], re, 1.0, 9); if (r === 'devrilir' || r === 'ucar') spray([0.95, 0.1, -0.3], 8, 0.45, 1, 4, [0.8, 0.8, 0.4], D * 0.5); mist();
    } else if (tip === 'cogal') {
      const n = Math.max(3, Math.min(9, Math.floor(100 / K.countOf(c.nesne)))), S = fit(c.nesne, 1.15, 1.0), P = [[0, 0], [-1.05, -0.6], [1.05, -0.6], [0, -1.7], [-1.6, -2.3], [1.6, -2.3], [-0.6, -3.3], [0.9, -3.6], [-2.3, -3.9]]; cam([0.2, mix(1.6, 2.7, ez(p)), mix(4.6, 7.4, ez(p))], [0, 0.75, -0.8], 1.12);
      for (let i = 0; i < n; i++) { const u = i ? pop(seg(p, 0.08 + i * 0.07, 0.18 + i * 0.07)) : 1; if (u > 0.01) prop(c.nesne, [P[i][0], base(0.4) + Math.abs(Math.sin(T * 4 + i * 1.7)) * 0.12, P[i][1]], { scale: S.k * u, yaw: Math.sin(T + i * 2) * 0.4 }); } pal(place(0, 1.6, 0.2)([-0.95, PY, 0]), { mood: p > 0.5 ? 'ciglik' : 'duz', lookX: 1 }, 1.2); mist();
    } else if (tip === 'gokyuzu') {
      const B = place(0, 0.4, 0.24), u = ez(p), m = c.hareket, S = fit(c.nesne, big(4.2), big(3.9)), x = m === 'gecer' ? mix(-3.4, 3.0, p) : 0.15, y = (room ? 2.0 : 3.4) + (m === 'iner' ? mix(4.5, 0, es(p, 0, 0.75)) : m === 'yukselir' ? mix(room ? -2 : -3.4, 2.6, u) : 0) + 0.15 * Math.sin(T * 1.3); cam([mix(-0.3, 0.3, u), 0.95, 7.2], [0, room ? 2.1 : 3.1, -2], 1.12, 0.005);
      prop(c.nesne, [x, y, near(-5.5)], { scale: S.k, yaw: -0.3 + 0.25 * Math.sin(T * 0.7), roll: m === 'gecer' ? 0.06 * Math.sin(T * 1.6) : 0 }); if (m === 'yukselir') spray([0.15, 0.1, near(-5)], 9, 0.8, 1.2, 5, [1.6, 0.8, 0.8]);
      man(B([-0.5, HY, 0]), { mood: 'saskin', look: [m === 'gecer' ? mix(-0.6, 0.6, p) : 0.5, -1], armR: [11, -78], bendR: 1, armL: [-15, -32], tilt: -0.05 }); pal(B([0.8, PY, 0.15]), { mood: 'mutlu' }); mist(0.22);
    } else if (tip === 'yolculuk') {
      const v = 1.5, x = t * v, B = place(x, 0, 0.7), w = sea || space ? undefined : T * 7.5; s.flatC = [x, 0, -3]; cam([x + mix(0.6, 0.1, ez(p)), 1.5, 6.6], [x + 0.1, 1.6, -1], 1.15, 0.008); if (has) { const S = fit(c.nesne, big(4.6), big(4.2)); prop(c.nesne, [D * v * 0.5 + 1.2, base(S.h), near(-6)], { scale: S.k, yaw: 0.35 - 0.5 * p }); }
      man(B([-0.35, HY, 0]), { mood: 'mutlu', walk: w, look: [0.9, 0], wind: 0.5, armL: [-18, -38 + 5 * Math.sin(T * 7.5)], armR: [18, -38 - 5 * Math.sin(T * 7.5)] }); pal(B([0.9, PY, 0.2]), { walk: w == null ? w : w + 1, lookX: 1, mood: 'mutlu' }); haze(5, -26, -12, 40, 2.6, 0.2);
    } else if (tip === 'konus') {
      const B = place(0, 0, 0.1), a = Math.sin(T * 5) * 4, me = p < 0.5; cam([mix(-0.25, 0.25, ez(p)), 1.35, mix(5.7, 5.2, ez(p))], [0, 1.25, 0]); man(B([-0.78, HY, 0]), { mood: me ? 'duz' : 'saskin', talk: me, look: [0.9, 0], armR: [28, -46 + (me ? a : 0)], bendR: -1 }); other(B([0.78, HY, 0.02]), { kit: c.kisi, cins: c.kisi_cins, mood: 'duz', talk: !me, look: [-0.9, 0], armL: [-28, -46 - (me ? 0 : a)], bendL: 1 });
      if (has) { if (!sea) plinth(0, -0.9, 0.5, 0.75); prop(c.nesne, [0, sea ? 0.6 : 0.75, -0.9], { scale: fit(c.nesne, 0.95, 0.85).k, yaw: 0.3 * Math.sin(T * 0.8) }); } mist(0.22);
    } else if (tip === 'sayi') {
      const B = place(0, 0, 0.2), u = seg(p, 0.03, 0.16), sh = p > 0.12 ? Math.exp(-(p - 0.12) * 26) : 0; cam([mix(-0.2, 0.2, ez(p)), 1.5, 6.8], [0, 2.35, 0], 1.16, 0.004 + sh * 0.05); man(B([-0.3, HY, 0]), { mood: p > 0.35 ? 'mutlu' : 'saskin', look: [0.2, -1], armR: [17, -84], bendR: 1, armL: [-17, -38] }); pal(B([0.85, PY, 0.2]), { mood: p > 0.35 ? 'mutlu' : 'duz' }); mist(0.22);
      s.overlay = (x) => { if (u <= 0) return; const txt = count(c.sayi, seg(p, 0.03, 0.42)); x.save(); x.translate(540, 480); x.scale(pop(u), pop(u)); x.rotate(-0.03); let z = 300; x.font = `900 ${z}px Ink`; const w = x.measureText(c.sayi).width; if (w > 880) { z *= 880 / w; x.font = `900 ${z}px Ink`; } x.textAlign = 'center'; x.textBaseline = 'middle'; x.lineJoin = 'round'; x.strokeStyle = 'rgba(16,9,8,.4)'; x.lineWidth = 58; x.strokeText(txt, 0, 14); x.strokeStyle = INKC; x.lineWidth = 46; x.strokeText(txt, 0, 0); x.fillStyle = '#ffd23c'; x.fillText(txt, 0, 0); x.restore(); plate(x, L[0], 540, 720, 62, { k: pop(seg(p, 0.16, 0.28)), max: 820 }); };
    } else if (tip === 'grafik') {
      const V = c.degerler, n = V.length, mx = Math.max(...V, 1e-9), w = 2.3 / n, B = place(-1.4, 0.4, 0.2), y = sea ? 0.25 : 0; cam([mix(-0.2, 0.25, ez(p)), 1.9, 8.0], [0.05, 1.5, 0]);
      const Q = V.map((v, i) => { const u = es(p, 0.06 + i * 0.13, 0.3 + i * 0.13), h = Math.max(0.06, (v / mx) * 2.9 * u), x = -0.62 + w * (i + 0.5); s.M.add((m) => m.box([x, y + h / 2, -0.4], [w * 0.36, h / 2, w * 0.36], BARS[i % 4], 9, { round: 0.03 })); return { top: s.cam.project([x, y + h, -0.4]), foot: s.cam.project([x, y, 0.1]), u }; }); man(B([0, HY, 0]), { mood: p > 0.6 ? 'saskin' : 'kisik', look: [0.9, -0.5], armR: [30, -56], bendR: -1 }); mist(0.22);
      s.overlay = (x) => Q.forEach((q, i) => { if (q.u <= 0) return; const d = Number.isInteger(V[i]) ? 0 : 1, v = (V[i] * q.u).toLocaleString(K.dil, { maximumFractionDigits: d, minimumFractionDigits: d }), pc = c.birim === '%'; K.label(x, pc ? (K.dil === 'tr' ? `%${v}` : `${v}%`) : `${v}${c.birim ? ` ${c.birim}` : ''}`, q.top.x, q.top.y - 46, 54, 620 / n + 40); plate(x, L[i], q.foot.x, q.foot.y + 46 + ((n > 2 || L.some((q) => q.length > 9)) && i % 2 ? 84 : 0), 40, { k: pop(q.u), max: n > 2 ? 420 : 380 }); });
    } else if (tip === 'liste') {
      const B = place(0.55, 0.2, 0.2), n = L.length, now = Math.min(n - 1, Math.floor(p * n * 1.05)); cam([mix(0.25, -0.1, ez(p)), 1.5, 7.2], [0, 2.55, 0]); man(B([0.1, HY, 0]), { mood: 'duz', talk: 1, look: [-0.7, -0.9], armL: [-19, -82 + now * 4], bendL: -1, armR: [16, -36] }); pal(B([-1.3, PY, 0.2]), { mood: now === n - 1 ? 'mutlu' : 'duz' }); mist(0.22);
      s.overlay = (x) => { const y0 = 300, st = 175; x.lineCap = 'round'; x.strokeStyle = INKC; x.lineWidth = 20; x.beginPath(); x.moveTo(540, y0 - 90); x.lineTo(540, y0 - 90 + (st * (n - 1) + 110) * es(p, 0.02, 0.8)); x.stroke(); x.strokeStyle = '#c9a061'; x.lineWidth = 9; x.stroke(); L.forEach((q, i) => plate(x, q, 540, y0 + i * st, 58, { k: pop(seg(p, (i / n) * 0.82 + 0.03, (i / n) * 0.82 + 0.14)), max: 900, rot: (i % 2 ? 1 : -1) * 0.018, tag: c.yillar?.[i] || String(i + 1), fill: i === now ? '#ffe9ae' : '#fff3d6' })); };
    } else { // kapanis
      const B = place(0, 0, 0.3), u = ez(p), g = Math.sin(T * 9); cam([mix(0.3, 0, u), mix(1.3, 1.5, u), mix(4.9, 7.2, u)], [0, mix(1.2, room ? 1.7 : 2.3, u), -1], 1.16, 0.003); if (has) { const S = fit(c.nesne, big(4.6), big(4.2)); prop(c.nesne, [0.3, base(S.h) - (space ? 0.3 : 0), near(-5)], { scale: S.k, yaw: 0.3 * Math.sin(T * 0.6) }); }
      man(B([-0.5, HY, 0]), { mood: 'mutlu', armR: [21, -84 + g * 4], bendR: 1, armL: [-17, -36], tilt: 0.04 * g }); pal(B([0.8, PY, 0.15]), { mood: 'mutlu', flap: 0.6 + 0.4 * g }); haze(6, -26, -11, 30, 2.7, 0.24);
    }
  }
  root.InkScenes = { SHOTS, CUES, draw, cleanObject, buildObject, SHAPES, PART_MAX };
})(typeof window !== 'undefined' ? window : globalThis);
