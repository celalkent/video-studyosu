// "Lantern dolls" look of the ink studio: poetic night stories told by dolls whose round paper heads glow, in miniature sets.
// story: { gorunum: 'fener', dil, sure, baslik, aciklama, mevsim, kisiler: { id: { ad, baslik, renk, baslik_renk, ek, boy } }, nesneler, cekimler: [{ tip, metin, kisi, mekan, isik, ... }] }
(function (root) {
  const H = root.InkStory.helpers, M3 = root.InkModels, { cl, mix, ez, seg, es, hash, add, nrm, camera, rot, at } = H, { MAT, euler, qrot, PROPS } = M3, FREE = root.InkScenes;
  const PAPER = 15, CLOTH = 16, DARK = 17, QUILT = 18, INKY = [0.035, 0.02, 0.02], WOOD = [0.34, 0.17, 0.08], IRON = [0.62, 0.36, 0.14];

  const HATS = { yok: 'başı açık', asci: 'aşçı başlığı', hemsire: 'hemşire başlığı', kasket: 'kasket', balikci: 'geniş kenarlı yağmur şapkası', kulaklikli: 'kulaklıklı kışlık şapka', kapuson: 'kapüşon ya da başörtüsü', takke: 'uyku takkesi', baret: 'baret', bere: 'ponponlu bere', fotr: 'fötr şapka', tac: 'taç', migfer: 'miğfer', kep: 'mezuniyet kepi', hasir: 'hasır şapka', sarik: 'sarık', topuz: 'topuz saç', kulaklik: 'kulaklık' };
  const EXTRAS = { yok: 'ek yok', onluk: 'önlük', atki: 'atkı', gozluk: 'gözlük', sakal: 'beyaz sakal', canta: 'çapraz çanta' };
  const PLACES = { // inside sets (ic) have a wall and a table, outside ones a landscape
    firin: { d: 'tuğla duvarlı fırın, ocakta ateş', ic: 1, wall: 1, wallC: [0.3, 0.13, 0.06], floorC: [0.22, 0.12, 0.07], isik: 'amber' },
    mutfak: { d: 'yeşil fayanslı mutfak', ic: 1, wall: 2, wallC: [0.52, 0.4, 0.26], floorC: [0.3, 0.17, 0.09], isik: 'amber' },
    atolye: { d: 'tahta duvarlı atölye, depo ya da ahır', ic: 1, wall: 3, wallC: [0.3, 0.18, 0.1], floorC: [0.26, 0.15, 0.08], isik: 'amber' },
    oda: { d: 'yatak odası, çalışma odası, sınıf, ofis', ic: 1, wall: 0, wallC: [0.12, 0.17, 0.42], floorC: [0.22, 0.13, 0.1], isik: 'lacivert' },
    koridor: { d: 'uzun pencereli koridor: hastane, okul, müze, saray', ic: 2, wall: 0, wallC: [0.1, 0.3, 0.3], floorC: [0.16, 0.25, 0.22], isik: 'turkuaz' },
    koy: { d: 'çatıları sıralanan kasaba ya da mahalle', ground: 3, vill: [-3.2, 1], isik: 'lacivert' },
    tepe: { d: 'açık tepe, uzak dağlar, geniş gökyüzü', ground: 1, hills: 1, isik: 'mor' },
    orman: { d: 'çam ormanı', ground: 1, hills: 1, trees: [-3.2, 1], isik: 'turkuaz' },
    deniz: { d: 'açık deniz', ground: 2, isik: 'turkuaz' },
  };
  const LIGHTS = { // sun: key light (moon or sun), disc: visible body
    lacivert: { d: 'gece mavisi', skyLo: [0.09, 0.17, 0.36], skyHi: [0.012, 0.028, 0.1], sunC: [0.34, 0.5, 0.9], ambC: [0.075, 0.115, 0.25], stars: 1, night: 1 },
    turkuaz: { d: 'soğuk yeşil mavi gece', skyLo: [0.05, 0.27, 0.32], skyHi: [0.008, 0.055, 0.09], sunC: [0.26, 0.6, 0.62], ambC: [0.05, 0.15, 0.17], stars: 0.7, night: 1 },
    amber: { d: 'karanlıkta sıcak ateş ışığı', skyLo: [0.12, 0.13, 0.24], skyHi: [0.02, 0.025, 0.07], sunC: [0.3, 0.26, 0.3], ambC: [0.11, 0.075, 0.07], stars: 0.8, night: 1 },
    mor: { d: 'menekşe rengi gece, gün ağarmadan önce', skyLo: [0.62, 0.3, 0.56], skyHi: [0.09, 0.055, 0.22], sunC: [0.62, 0.4, 0.78], ambC: [0.16, 0.11, 0.26], stars: 0.6, night: 1 },
    kizil: { d: 'kızıl gün batımı ya da alarm', skyLo: [0.72, 0.22, 0.1], skyHi: [0.12, 0.03, 0.08], sunC: [1.0, 0.42, 0.2], ambC: [0.17, 0.08, 0.1], stars: 0.2, night: 1 },
    safak: { d: 'pembe turuncu şafak', skyLo: [1.0, 0.62, 0.44], skyHi: [0.34, 0.42, 0.66], sunC: [1.25, 0.76, 0.46], ambC: [0.3, 0.25, 0.32], stars: 0, night: 0 },
    gunduz: { d: 'aydınlık sabah', skyLo: [0.86, 0.84, 0.74], skyHi: [0.3, 0.52, 0.74], sunC: [1.35, 1.08, 0.76], ambC: [0.34, 0.35, 0.38], stars: 0, night: 0 },
  };
  const SEASONS = { kar: 'kar yağar, çatılar karlı', yagmur: 'yağmur', acik: 'açık hava, uçuşan ışık tozu' };
  const FEEL = { sakin: 'sakin', mutlu: 'gözleri gülerek kapalı', uzgun: 'başı önde', yorgun: 'gözleri yarı kapalı', kararli: 'başı dik', saskin: 'gözleri iri' };
  const WHO = 'KISI', THING = 'NESNE', THING0 = 'NESNE?';
  const SHOTS = {
    uyku: { d: 'kişi pencerenin altında yamalı yorganla uyur, dışarıda küçük bir alev süzülür; güçlü açılış', p: { kisi: WHO }, ic: 1 },
    koy: { d: 'uyuyan kasabaya yavaşça yaklaşılır, tek bir evin ışığı yanıktır', set: 'koy' },
    tezgah: { d: 'kişi masa başında çalışır, önünde işiyle ilgili nesne ve feneri durur', p: { kisi: WHO, nesne: THING }, ic: 1 },
    yuru: { d: 'kişi elinde fenerle yürür, kamera yanında ilerler', p: { kisi: WHO }, any: 1 },
    bakis: { d: 'kişinin yüzü yakın plan, göz kırpar', p: { kisi: WHO, duygu: FEEL }, any: 1 },
    nesne: { d: 'bir nesne masada, fener ışığında yakın plan', p: { nesne: THING, buhar: 'evet|hayir: üstünde buhar tütsün mü' }, ic: 1 },
    anit: { d: 'nesne dev bir anıt gibi yükselir, kişi önünde minicik durup ona bakar: hayranlık, ölçek, hedef', p: { kisi: WHO, nesne: THING }, out: 1 },
    nobet: { d: 'kişi kocaman ayın önünde, tepede tek başına bekler', p: { kisi: WHO }, set: 'tepe' },
    tekne: { d: 'kişi dalgalı denizde küçük teknede, direkte fener sallanır', p: { kisi: WHO }, set: 'deniz' },
    arac: { d: 'kişi gece yolda kırmızı kamyonun direksiyonunda, farlar yanar', p: { kisi: WHO }, set: 'orman' },
    basucu: { d: 'kişi beşikteki küçüğün başında bekler', p: { kisi: WHO }, ic: 1 },
    karsi: { d: 'iki kişi karşı karşıya; biri ötekine bir nesne uzatır', p: { kisi: WHO, kisi2: WHO, nesne: THING0 }, any: 1 },
    elden_ele: { d: 'üç kişi küçük bir alevi elden ele geçirir', p: { kisi: WHO, kisi2: WHO, kisi3: WHO }, out: 1 },
    pencere: { d: 'dışarıdan, ışığı yanan pencerenin ardında kişi görünür', p: { kisi: WHO }, set: 'koy' },
    fener: { d: 'masada tek başına duran fener; alevi yanar ya da söner', p: { durum: { yanar: 'alev birden tutuşur', soner: 'alev yavaşça söner', durur: 'alev sakin yanar' } }, ic: 1 },
    dilek: { d: 'gökyüzüne onlarca ışıklı fener yükselir, kişi aşağıdan izler', p: { kisi: WHO }, set: 'tepe' },
    safak: { d: 'kasabanın üstünde güneş doğar, evlerin ışıkları söner', set: 'koy' },
    grup: { d: 'videodaki herkes bankta yan yana oturur, gözlerini açar; en güçlü kapanış', out: 1 },
  };
  const FIRST = ['uyku', 'koy', 'bakis', 'fener', 'nobet', 'pencere', 'anit', 'dilek'], LAST = ['grup', 'dilek', 'safak', 'nobet', 'bakis', 'fener'];

  const rgb = (h, d = [0.4, 0.2, 0.2]) => (/^#[0-9a-f]{6}$/i.test(h || '') ? [1, 3, 5].map((i) => cl((parseInt(h.slice(i, i + 2), 16) / 255) ** 1.6, 0.02, 0.9)) : d);
  const eul = (d) => euler(d[1], d[0], d[2]);

  // --- dolls -------------------------------------------------------------------------------------------------------
  function hat(m, k, c) { // on a head centred at the origin, radius .37 x .34
    const wht = [0.86, 0.82, 0.74];
    if (k === 'asci') { m.cyl([0, 0.36, 0], 0.23, 0.11, wht, CLOTH); m.ball([0, 0.55, 0], [0.33, 0.16, 0.31], wht, CLOTH, 0.08); m.ball([0.17, 0.6, 0.05], 0.15, wht, CLOTH, 0.08); m.ball([-0.18, 0.59, 0.02], 0.15, wht, CLOTH, 0.08); }
    if (k === 'hemsire') { m.ball([0, 0.33, -0.02], [0.27, 0.13, 0.24], wht, CLOTH); m.box([0, 0.36, 0.21], [0.075, 0.022, 0.02], [0.7, 0.03, 0.03], 0, { round: 0.01 }); m.box([0, 0.36, 0.21], [0.022, 0.075, 0.02], [0.7, 0.03, 0.03], 0, { round: 0.01 }); }
    if (k === 'kasket') { m.ball([0, 0.3, -0.02], [0.34, 0.12, 0.33], c, CLOTH); m.ball([0, 0.25, 0.28], [0.2, 0.03, 0.16], c.map((v) => v * 0.6), CLOTH, 0, eul([0.25, 0, 0])); }
    if (k === 'balikci' || k === 'hasir') { const q = k === 'hasir' ? [0.72, 0.47, 0.16] : c; m.ball([0, 0.34, 0], [0.25, 0.19, 0.25], q, CLOTH); m.ball([0, 0.24, 0], [0.5, 0.045, 0.48], q, CLOTH, 0.05); if (k === 'hasir') m.ring([0, 0.29, 0], 0.255, 0.025, c, CLOTH); }
    if (k === 'kulaklikli') { m.ball([0, 0.24, -0.04], [0.37, 0.24, 0.35], c, CLOTH); m.ball([0, 0.27, 0.27], [0.23, 0.1, 0.07], c.map((v) => v * 1.5 + 0.05), CLOTH); for (const s of [-1, 1]) m.ball([s * 0.37, -0.02, -0.02], [0.075, 0.19, 0.14], c.map((v) => v * 1.5 + 0.05), CLOTH); }
    if (k === 'kapuson') { m.ball([0, 0.05, -0.13], [0.44, 0.45, 0.37], c, CLOTH); m.ring([0, 0, 0.09], 0.385, 0.055, c.map((v) => v * 1.2), CLOTH, eul([Math.PI / 2, 0, 0])); }
    if (k === 'takke') { m.cone([0, 0.24, -0.02], [0.2, 0.52, -0.06], 0.26, 0.09, c, CLOTH, 0.05); m.cone([0.2, 0.52, -0.06], [0.4, 0.36, 0], 0.09, 0.05, c, CLOTH, 0.05); m.ball([0.43, 0.31, 0.01], 0.08, wht, CLOTH); m.ring([0, 0.22, 0], 0.31, 0.05, wht, CLOTH); }
    if (k === 'baret') { m.ball([0, 0.26, 0], [0.34, 0.22, 0.34], c, 9); m.cyl([0, 0.22, 0.05], 0.4, 0.02, c, 9); m.box([0, 0.4, 0], [0.04, 0.1, 0.27], c, 9, { round: 0.04 }); }
    if (k === 'bere') { m.ball([0, 0.22, -0.02], [0.36, 0.26, 0.35], c, CLOTH); m.ring([0, 0.2, 0], 0.335, 0.06, c.map((v) => v * 1.4 + 0.04), CLOTH); m.ball([0, 0.52, 0], 0.1, wht, CLOTH); }
    if (k === 'fotr') { m.frustum([0, 0.42, 0], 0.25, 0.21, 0.14, false, c, CLOTH); m.cyl([0, 0.28, 0], 0.46, 0.02, c, CLOTH); m.cyl([0, 0.32, 0], 0.255, 0.035, INKY, CLOTH); }
    if (k === 'tac') { m.cyl([0, 0.32, 0], 0.26, 0.05, [0.9, 0.55, 0.1], 4); for (let i = 0; i < 6; i++) m.frustum([Math.cos(i * 1.047) * 0.23, 0.45, Math.sin(i * 1.047) * 0.23], 0.06, 0.005, 0.09, false, [0.9, 0.55, 0.1], 4); }
    if (k === 'migfer') { m.ball([0, 0.2, -0.02], [0.4, 0.3, 0.4], c, 4); m.ring([0, 0.17, 0], 0.4, 0.03, c.map((v) => v * 0.7), 4); }
    if (k === 'kep') { m.cyl([0, 0.3, 0], 0.27, 0.08, c, CLOTH); m.box([0, 0.4, 0], [0.4, 0.018, 0.4], c, CLOTH, { q: euler(0.75), round: 0.01 }); m.cone([0, 0.42, 0], [0.4, 0.22, 0.2], 0.012, 0.03, [0.8, 0.5, 0.1], CLOTH); }
    if (k === 'sarik') { m.ball([0, 0.3, -0.02], [0.4, 0.2, 0.37], wht, CLOTH); m.ring([0, 0.26, 0], 0.32, 0.09, wht, CLOTH, eul([0, 0, 0.2])); m.ball([0, 0.46, 0], [0.16, 0.13, 0.16], c, CLOTH); }
    if (k === 'topuz') { m.ball([0, 0.13, -0.12], [0.385, 0.31, 0.33], c, CLOTH); m.ball([0, 0.46, -0.1], 0.15, c, CLOTH); }
    if (k === 'kulaklik') { m.ring([0, 0.02, -0.02], 0.4, 0.025, INKY, 9, eul([Math.PI / 2, 0, 0])); for (const s of [-1, 1]) m.ball([s * 0.38, 0, 0], [0.08, 0.13, 0.13], c, 9); }
  }
  const HEAD = 1.2;
  // pose: yaw, look [x,y], tilt, bend (body leans forward), closed 0..1, smile, big, arms: hand positions in the doll's own space, hop
  function doll(s, spec, P, o = {}) {
    const { M, lights, T } = s, k = (spec.boy === 'kucuk' ? 0.68 : 1) * (o.scale || 1), c = rgb(spec.renk), hc = rgb(spec.baslik_renk, c), yaw = o.yaw || 0, seed = [...spec.ad].reduce((n, q) => n + q.charCodeAt(0), 0), hop = (o.hop || 0) * k;
    const breathe = 0.012 * Math.sin(T * 1.6 + seed), base = [P[0], P[1] + hop, P[2]], Q = euler(yaw), W = (l) => add(base, qrot(Q, l.map((v) => v * k)));
    const bend = o.bend || 0, sway = (o.sway || 0), neck = [Math.sin(-sway) * 0.8, 0.8 * Math.cos(bend) + breathe, Math.sin(bend) * 0.8], headL = add(neck, [-Math.sin(sway) * 0.4, 0.4 * Math.cos(bend * 0.6), Math.sin(bend * 1.2) * 0.4 + 0.03]);
    if (!o.headOnly) M.add((m) => {
      const q = euler(0, bend, sway);
      m.frustum(add(qrot(q, [0, 0.4, 0]), [0, o.sit ? -0.02 : 0, 0]), 0.46, 0.17, 0.41, false, c, CLOTH, q); m.ball(qrot(q, [0, 0.76, 0]), [0.22, 0.16, 0.2], c, CLOTH, 0.14);
      if (o.sit) for (const x of [-1, 1]) { m.cone([x * 0.17, 0.12, 0.3], [x * 0.18, 0.06, 0.56], 0.13, 0.1, c, CLOTH, 0.08); m.ball([x * 0.18, 0.02, 0.62], [0.1, 0.12, 0.13], INKY, CLOTH); } else if (o.walk != null) for (const x of [-1, 1]) m.ball([x * 0.16, 0.05 + Math.max(0, Math.sin(o.walk + (x > 0 ? 0 : Math.PI))) * 0.1, 0.1 + 0.2 * Math.cos(o.walk + (x > 0 ? 0 : Math.PI))], [0.11, 0.09, 0.17], INKY, CLOTH);
      [[-1, o.armL || [-0.32, 0.36, 0.2]], [1, o.armR || [0.32, 0.36, 0.2]]].forEach(([x, h]) => { if (h === null) return; const sh = qrot(q, [x * 0.19, 0.7, 0.03]); m.cone(sh, h, 0.1, 0.082, c.map((v) => v * 1.12), CLOTH, 0.05); m.ball(h, 0.092, spec.eldiven ? rgb(spec.eldiven) : c.map((v) => v * 0.45 + 0.02), CLOTH); });
      if (spec.ek === 'onluk') m.frustum(qrot(q, [0, 0.36, 0.115]), 0.36, 0.13, 0.34, false, [0.8, 0.73, 0.62], 0, q);
      if (spec.ek === 'atki') { m.ring(qrot(q, [0, 0.83, 0]), 0.19, 0.075, hc.map((v) => v * 1.1), CLOTH); m.cone(qrot(q, [0.12, 0.8, 0.18]), qrot(q, [0.2, 0.5, 0.36]), 0.06, 0.07, hc, CLOTH); }
      if (spec.ek === 'canta') { m.cone(qrot(q, [-0.18, 0.76, 0.12]), qrot(q, [0.3, 0.42, 0.26]), 0.022, 0.022, WOOD, CLOTH); m.box(qrot(q, [0.36, 0.33, 0.2]), [0.13, 0.11, 0.06], WOOD, CLOTH, { round: 0.04 }); }
    }, { at: base, yaw, scale: k });
    const look = o.look || [0, 0], bl = (T * 0.31 + hash(seed) * 3) % 1, blink = bl < 0.035 ? Math.sin((bl / 0.035) * Math.PI) : 0, closed = Math.max(o.closed || 0, blink), glow = o.glow ?? 1, hq = euler(yaw + look[0], look[1] + bend * 0.5, (o.tilt || 0) + sway), hp = W(headL);
    M.add((m) => {
      m.ball([0, 0, 0], [0.37, 0.34, 0.36], [1, 0.95, 0.85].map((v) => v * glow), PAPER);
      const open = 1 - closed, ex = 0.125, ey = -0.045, big = o.big ? 1.25 : 1, on = (x, y) => [x, y, 0.36 * Math.sqrt(Math.max(0, 1 - (x / 0.37) ** 2 - (y / 0.34) ** 2)) + 0.004];
      for (const x of [-1, 1]) if (open > 0.3) m.ball(on(x * ex, ey), [0.036 * big, 0.062 * big * open, 0.022], INKY, DARK, 0, euler(x * 0.3)); else { const u = o.smile ? -1 : 1, a = on(x * ex - 0.055, ey + 0.012 * u), b = on(x * ex, ey - 0.02 * u), d = on(x * ex + 0.055, ey + 0.012 * u); m.cone(a, b, 0.011, 0.013, INKY, DARK); m.cone(b, d, 0.013, 0.011, INKY, DARK); }
      if (spec.ek === 'gozluk') for (const x of [-1, 1]) m.ring(add(on(x * ex, ey), [0, 0, 0.03]), 0.095, 0.013, [0.5, 0.3, 0.08], 4, euler(x * 0.3, Math.PI / 2));
      if (spec.ek === 'sakal') { m.ball([0, -0.25, 0.22], [0.21, 0.17, 0.15], [0.8, 0.78, 0.74], CLOTH); m.cone([0, -0.3, 0.26], [0, -0.52, 0.27], 0.12, 0.03, [0.8, 0.78, 0.74], CLOTH, 0.08); }
      hat(m, spec.baslik, hc);
    }, { at: hp, q: hq, scale: k });
    if (glow > 0.2 && lights.length < 8) lights.push([add(hp, qrot(hq, [0, -0.3 * k, 0.55 * k])), 0.1 * glow * k * k, [1, 0.66, 0.36], 0]);
    return { head: hp, W, k };
  }
  function lamp(s, P, k = 1, on = 1, { hang = 0 } = {}) { // brass lantern standing on P (hang: P is its handle)
    const h = 0.17 * k, c = hang ? [P[0], P[1] - h * 2.4, P[2]] : [P[0], P[1] + h * 1.1, P[2]];
    s.M.add((m) => { m.put({ t: 7, pos: [0, 0, 0], q: [0, 0, 0, 1], s: [0.13 * k, h, 0.0085 * k, 7], c: IRON, mat: 4, k: 0 }); m.cyl([0, -h * 0.82, 0], 0.035 * k, h * 0.16, [0.8, 0.7, 0.5], 0); if (on > 0.03) m.put({ t: 8, pos: [0, -h * 0.68, 0], q: [0, 0, 0, 1], s: [0.042 * k * on ** 0.5, h * 1.25 * on ** 0.7, 0, 0], c: [1, 0.7, 0.3], mat: 6, k: 0 }); }, { at: c });
    if (on > 0.02) s.lights.unshift([add(c, [0, 0.02, 0]), (0.5 + 0.03 * Math.sin(s.T * 13 + P[0])) * on * k, [1, 0.58, 0.22], 1]); return c;
  }
  const flame = (s, P, k = 1, pow = 0.4) => { s.M.add((m) => m.put({ t: 8, pos: [0, 0, 0], q: [0, 0, 0, 1], s: [0.06 * k, 0.24 * k, 0, 0], c: [1, 0.7, 0.3], mat: 6, k: 0 }), { at: P }); s.lights.unshift([add(P, [0, 0.1 * k, 0]), pow, [1, 0.6, 0.24], 1]); };

  // --- staging -----------------------------------------------------------------------------------------------------
  function lookOf(shot, story, name) {
    const place = PLACES[name], isik = shot.isik || (shot.tip === 'safak' || shot.tip === 'grup' ? 'safak' : place.isik), L = LIGHTS[isik], kar = story.mevsim === 'kar', dim = L.night ? 0.42 : 1, sea = place.ground === 2;
    const sunD = L.night ? nrm([-0.5, 0.62, 0.42]) : nrm([0.62, 0.42, 0.3]), snow = kar ? 1 : 0, ground = kar ? [0.74, 0.82, 0.95] : name === 'koy' ? [0.3, 0.26, 0.28] : [0.2, 0.26, 0.13];
    return { isik, night: L.night, sunD, sunC: place.ic && L.night ? L.sunC.map((v) => v * 1.5) : L.sunC, skyLo: L.skyLo, skyHi: L.skyHi, ambC: L.ambC.map((v) => v * (place.ic ? (L.night ? 2.2 : 1.45) : 1.25)), fogC: L.skyLo.map((v, i) => mix(v, L.skyHi[i], 0.35)), fogD: 0.02, stars: L.stars, snow, storm: sea ? 0.85 : 0, hills: place.hills || 0, wallC: place.wallC || [0.3, 0.3, 0.3], floorC: place.ic ? place.floorC : sea ? [0.03, 0.12, 0.17].map((v) => v * (L.night ? 1 : 1.8)) : ground,
      houseC: [0.42, 0.3, 0.24], roofC: kar ? [0.2, 0.1, 0.08] : [0.42, 0.15, 0.1], lit: L.night ? 0.16 : 0.3, ground: place.ground || 0, room: place.ic || 0, wallT: place.wall || 0, vill: place.vill || [0, 0], trees: place.trees || [0, 0], win: [0, 0, 0, 0], discC: L.night ? [1.0, 0.95, 0.78] : [1.7, 1.02, 0.3], disc: [...nrm([0.28, 0.36, -1]), 0.9982], dim };
  }
  const THINGS = new WeakMap();
  const objOf = (story, name) => root.InkGuide.modelOf(story, name, THINGS);

  function stage(story, k, a) {
    const c = story.cekimler[k], { T, t, D, p } = a, d = SHOTS[c.tip], place = d.set || c.mekan || (d.ic ? 'oda' : 'tepe'), L = lookOf(c, story, place), P = PLACES[place], M = new M3.Scene(), s = { look: L, M, lights: [], T, dof: 26, focus: 4, fall: P.ic ? 'toz' : story.mevsim === 'kar' ? 'kar' : story.mevsim === 'yagmur' ? 'yagmur' : 'toz', steam: [], place };
    const u = ez(p), who = (id) => story.kisiler[id] || Object.values(story.kisiler)[0], cast = Object.values(story.kisiler), ph = hash(k + 3), drift = [0.03 * Math.sin(T * 0.5 + k), 0.02 * Math.sin(T * 0.63 + k * 2)];
    const cam = (pos, to, f = 1.5) => { s.cam = camera(add(pos, [...drift, 0]), to, f); s.focus = H.len(H.sub(to, pos)); };
    const gy = (x, z) => (P.ground === 1 ? 0.02 : 0);
    const thing = (name, Q, size, yaw = 0.35) => { const m = objOf(story, name), q = size / Math.max(m.h, m.w * 0.8), [cx, , cz] = m.c, cs = Math.cos(yaw), sn = Math.sin(yaw); M.add(m.fn, { at: [Q[0] - (cx * cs + cz * sn) * q, Q[1], Q[2] - (cz * cs - cx * sn) * q], yaw, scale: q }, { T }); return { h: m.h * q, w: m.w * q }; };
    const table = (y = 0.72, z = 0.7, w = 1.5) => M.add((m) => { m.box([0, y - 0.05, 0], [w, 0.05, 0.52], WOOD, 5, { q: [0, 0, 0, 1], round: 0.02 }); for (const x of [-1, 1]) m.box([x * (w - 0.14), y / 2 - 0.05, 0.36], [0.06, y / 2, 0.06], WOOD, 5); }, { at: [0, 0, z] });
    const window_ = (x, y, w, h, frame = WOOD.map((v) => v * 0.8)) => { L.win = [x, y, w, h]; if (!L.ground) { L.ground = 3; L.vill = [-7.5, 1]; L.floorC2 = 1; } M.add((m) => { m.box([0, 0, 0], [0.028, h, 0.03], frame, 5); m.box([0, h * 0.1, 0], [w, 0.028, 0.03], frame, 5); for (const q of [-1, 1]) { m.box([q * w, 0, 0.02], [0.05, h + 0.05, 0.06], frame, 5); m.box([0, q * h, 0.02], [w + 0.05, 0.05, q < 0 ? 0.13 : 0.06], frame, 5); } }, { at: [x, y, -2.42] }); };
    const curtains = (x, y, w, h, col) => M.add((m) => { for (const q of [-1, 1]) for (let i = 0; i < 3; i++) m.cone([q * (w + 0.04 + i * 0.13), y - h - 0.2, 0], [q * (w + 0.02 + i * 0.13), y + h + 0.16, 0], 0.085, 0.07, col, CLOTH, 0.05); }, { at: [x, 0, -2.25] });
    const hearth = (x = 0.75, y = 1.35) => { L.win = [x, y, 0.62, 0.42]; M.add((m) => { m.box([0, -0.02, -0.75], [0.85, 0.7, 0.06], [0.32, 0.1, 0.04], 13); m.box([0, -0.5, -0.4], [0.85, 0.06, 0.5], [0.2, 0.09, 0.05], 13); m.cone([-0.4, -0.36, -0.3], [0.4, -0.34, -0.36], 0.08, 0.07, [0.2, 0.09, 0.04], 5); for (let i = 0; i < 5; i++) m.put({ t: 8, pos: [-0.36 + i * 0.18, -0.36, -0.42 + 0.07 * (i % 2)], q: [0, 0, 0, 1], s: [0.1, 0.38 + 0.2 * hash(i + 2) + 0.07 * Math.sin(T * 11 + i * 2), 0, 0], c: [1, 0.6, 0.2], mat: 6, k: 0 }); }, { at: [x, y, -2.42] });
      M.add((m) => { for (let i = 0; i < 7; i++) { const g = Math.PI * (i / 6); m.box([Math.cos(g) * 0.75, Math.sin(g) * 0.42 + 0.12, 0], [0.09, 0.12, 0.07], [0.44, 0.19, 0.09], 8, { q: euler(0, 0, g - Math.PI / 2), round: 0.03 }); } m.box([0, -0.5, 0.05], [0.95, 0.06, 0.14], [0.36, 0.16, 0.08], 8); }, { at: [x, y, -2.36] });
      s.lights.push([[x, y + 0.05, -2.05], 1.5 + 0.12 * Math.sin(T * 11), [1, 0.42, 0.12], 1]); s.sparks = [x, y, -2.1]; };
    const dress = () => { // back wall of an inside set
      if (P.ic === 2) { L.skyLo = L.night ? L.skyLo.map((v) => v * 2.2 + 0.12) : L.skyLo; L.sunD = nrm([0.8, 0.52, 0.12]); L.sunC = L.sunC.map((v) => v * 1.5); return; }
      if (place === 'firin') hearth(); else { const w = place === 'atolye' ? [-0.95, 2.15, 0.5, 0.5] : [0.85, 2.05, 0.68, 0.72]; window_(...w); if (place === 'oda') curtains(w[0], w[1], w[2], w[3], [0.3, 0.05, 0.06]); }
      if (place === 'atolye') M.add((m) => { m.box([0.95, 1.75, 0.1], [0.75, 0.035, 0.16], WOOD, 5); m.cyl([0.5, 1.92, 0.1], 0.1, 0.14, [0.4, 0.12, 0.06], 8); m.cyl([0.85, 1.88, 0.1], 0.08, 0.1, [0.1, 0.25, 0.3], 8); m.box([1.3, 1.92, 0.1], [0.16, 0.13, 0.1], [0.5, 0.34, 0.12], 5); m.ring([-0.1, 1.5, 0.05], 0.16, 0.025, [0.45, 0.33, 0.18], CLOTH, eul([1.57, 0, 0])); }, { at: [0, 0, -2.3] });
      if (place === 'mutfak') M.add((m) => { m.box([-1.1, 2.2, 0.1], [0.7, 0.035, 0.16], WOOD, 5); m.cyl([-1.45, 2.36, 0.1], 0.1, 0.12, [0.62, 0.3, 0.12], 9); m.cyl([-1.1, 2.34, 0.1], 0.08, 0.1, [0.7, 0.62, 0.48], 9); m.ball([-0.72, 2.36, 0.1], [0.13, 0.12, 0.13], [0.12, 0.3, 0.32], 9); }, { at: [0, 0, -2.3] });
    };
    const mood = { sakin: {}, mutlu: { closed: es(p, 0.35, 0.5), smile: 1, tilt: 0.08 }, uzgun: { bend: 0.12, look: [0.12, 0.28], tilt: 0.1 }, yorgun: { closed: 0.5 + 0.5 * es(p, 0.55, 0.8), look: [0, 0.14] }, kararli: { look: [-0.1, -0.12] }, saskin: { big: 1, look: [0, -0.1] } }[c.duygu] || {};

    if (c.tip === 'uyku') {
      window_(0.1, 2.05, 0.95, 0.78); curtains(0.1, 2.05, 0.95, 0.78, [0.36, 0.04, 0.05]); L.vill = [-5.5, 1]; L.lit = 0;
      M.add((m) => { m.box([0, 0.72, -1.95], [0.98, 0.62, 0.05], WOOD, 5); for (const x of [-1, 1]) m.cone([x * 0.98, 0, -1.95], [x * 0.98, 1.5, -1.95], 0.07, 0.07, WOOD, 5); m.ball([0, 0.86, -1.55], [0.66, 0.17, 0.3], [0.75, 0.75, 0.78], CLOTH); }, {}); L.ambC = L.ambC.map((v) => v * 1.5);
      M.add((m) => { const b = 0.014 * Math.sin(T * 1.5); m.box([0, 0.5, 0], [0.98, 0.24, 1.5], [0.5, 0.1, 0.12], QUILT, { round: 0.2 }); m.ball([0, 0.66 + b, 0.05], [0.5, 0.28, 1.35], [0.5, 0.1, 0.12], QUILT, 0.25); }, { at: [0, 0, 0.1] });
      const sp = who(c.kisi), hp = [0, 1.08, -1.42]; doll(s, { ...sp, boy: 'normal', ek: sp.ek === 'sakal' ? 'sakal' : 'yok', baslik: ['yok', 'takke', 'topuz'].includes(sp.baslik) ? sp.baslik : 'takke' }, [hp[0], hp[1] - HEAD + 0.12, hp[2] + 0.12], { closed: 1, look: [0, -0.12], tilt: 0.06 + 0.02 * Math.sin(T), armL: null, armR: null, glow: 0.85 }); s.lights.push([[0.9, 1.9, 0.6], 0.9, [0.4, 0.55, 1], 0]);
      flame(s, [mix(0.75, 0.05, u) + 0.05 * Math.sin(T * 1.7), 2.1 + 0.12 * Math.sin(T * 1.2), -3.1], 0.9, 0.6); cam([0.12, mix(2.25, 2.1, u), mix(4.3, 3.5, u)], [0.05, mix(1.45, 1.4, u), -1.4], 1.4);
    } else if (c.tip === 'koy' || c.tip === 'safak') {
      const dawn = c.tip === 'safak'; L.vill = [dawn ? 1.5 : -2.2, 1]; L.lit = dawn ? mix(0.4, 0.05, es(p, 0.35, 0.8)) : 0.03;
      if (dawn) { L.disc = [...nrm([0.02, mix(0.1, 0.235, u), -1]), 0.9965]; L.sunD = nrm([0.3, 0.35, -0.6]); L.hills = 0; cam([0, 4.6, 6.4], [0, 3.95, -6], 1.5); s.focus = 13; s.dof = 34; for (let i = 0; i < 3; i++) s.steam.push([[-1.9 + i * 1.8, 2.7, -3.5 - i * 2], 0.5]); }
      else { L.disc = [...nrm([-0.2, 0.55, -1]), 0.9962]; M.add((m) => { // the one house that is awake
        const w = [0.42, 0.28, 0.22], r = [0.24, 0.1, 0.07]; m.box([0, 0.85, 0], [0.95, 0.85, 0.8], w, 8, { round: 0.01 }); m.tri([-0.93, 1.7, 0.72], [0.93, 1.7, 0.72], [0, 2.62, 0.72], 0.07, w, 8); for (const q of [-1, 1]) { m.box([q * 0.58, 2.2, 0.05], [0.79, 0.05, 1.0], r, 5, { q: euler(0, 0, -q * 0.78), round: 0.01 }); if (L.snow) m.box([q * 0.62, 2.28, 0.05], [0.74, 0.05, 0.97], [0.8, 0.87, 0.98], 0, { q: euler(0, 0, -q * 0.78), round: 0.05 }); }
        m.box([0.5, 2.5, -0.2], [0.13, 0.4, 0.13], [0.4, 0.2, 0.15], 13); for (const [x, y] of [[-0.45, 1.25], [0.45, 1.25], [-0.45, 0.55], [0.45, 0.55]]) { m.box([x, y, 0.8], [0.17, 0.23, 0.02], [1.15, 0.72, 0.3], 6, { round: 0.005 }); m.box([x, y, 0.83], [0.015, 0.23, 0.012], r, 5); m.box([x, y - 0.26, 0.85], [0.23, 0.03, 0.06], L.snow ? [0.8, 0.87, 0.98] : r, 0); } m.box([0, 0.38, 0.8], [0.16, 0.38, 0.03], r, 5); m.box([0, 0.9, 0.82], [0.95, 0.03, 0.02], r, 5); }, { at: [0.1, 0, 0.4] });
        s.lights.push([[0.1, 1.0, 1.75], 0.55, [1, 0.6, 0.26], 0]); s.steam.push([[0.6, 3.1, 0.2], 0.55]); cam([-0.5, mix(2.5, 2.0, u), mix(8.6, 6.6, u)], [0.05, mix(2.5, 1.95, u), 0.4], 1.45); s.dof = 30; }
    } else if (c.tip === 'tezgah') {
      dress(); const w = Math.sin(T * 3.1), hall = P.ic === 2; table(0.74, 0.72); const mo = objOf(story, c.nesne), tall = mo.h / Math.max(mo.h, mo.w * 0.8), o = thing(c.nesne, [0.24, 0.74, 0.86], Math.min(0.5, 0.36 / tall)); lamp(s, [-0.62, 0.74, 0.9], 1.05);
      doll(s, who(c.kisi), [-0.05, 0.16, -0.12], { yaw: 0.08, bend: 0.1 + 0.02 * w, look: [0.1 + 0.05 * w, 0.2 + 0.04 * w], armL: [-0.24, 0.72 + 0.035 * w, 0.62], armR: [0.42, 0.74 - 0.035 * w, 0.58], tilt: 0.05 * Math.sin(T * 0.8) }); if (hall) L.sunD = nrm([0.8, 0.52, 0.3]);
      cam([mix(-0.75, 0.35, u), 1.8, mix(5.5, 4.9, u)], [-0.02, 1.08, 0.2], 1.5); if (place === 'firin' || place === 'mutfak') s.steam.push([[0.2, 0.84 + o.h, 0.86], 0.28]);
    } else if (c.tip === 'yuru') {
      if (P.ic === 1) dress(); if (P.ic === 2) dress(); const x = mix(-0.75, 0.75, p), w = T * 5.6, z = P.ic ? 0.1 : 0, hop = 0.05 * Math.abs(Math.sin(w)), yaw = P.ic === 2 ? -0.35 : 1.05, r = doll(s, who(c.kisi), P.ic === 2 ? [mix(-0.35, 0.05, p), 0, mix(-1.6, 0.7, p)] : [x, gy(x, z), z], { yaw, walk: w, hop, sway: 0.04 * Math.sin(w), look: [P.ic === 2 ? 0.2 : -0.35, 0.05], armL: [-0.34, 0.42, 0.1 * Math.sin(w)], armR: [0.3, 0.62, 0.42] });
      const hnd = r.W([0.3, 0.56, 0.5]); lamp(s, hnd, 1.05, 1, { hang: 1 }); if (P.ic === 2) cam([-1.9, 1.5, 4.4], [mix(0.35, 0.15, p), 1.3, mix(-1.4, 0.3, p)], 1.35); else cam([x * 0.75 + 0.25, 1.35, 5.1], [x * 0.85 + 0.1, 1.0, 0], 1.5);
    } else if (c.tip === 'bakis') {
      if (P.ic) dress(); const y = P.ground === 2 ? 0.3 : 0, h = who(c.kisi).boy === 'kucuk' ? 0.68 : 1; if (P.ground === 2) L.storm = 0.4; doll(s, who(c.kisi), [0, y, 0], { yaw: 0.16, ...mood, look: add(mood.look || [0, 0], [0.12 * Math.sin(T * 0.7), 0.03 * Math.sin(T)]), armL: [-0.22, 0.5, 0.32], armR: [0.2, 0.52, 0.34] }); lamp(s, [0.02, y + 0.34 * h - (h < 1 ? 0.1 : 0), 0.44 * h], 0.9 * h); cam([mix(0.55, 0.3, u) * h, y + 1.25 * h, mix(3.9, 3.1, u) * h], [0.02, y + 1.02 * h, 0.05], 1.5); s.dof = 30;
    } else if (c.tip === 'nesne' || c.tip === 'fener') {
      dress(); table(0.74, 0.5, 1.7); const lampOnly = c.tip === 'fener', on = !lampOnly ? 1 : c.durum === 'soner' ? 1 - es(p, 0.35, 0.85) : c.durum === 'yanar' ? es(p, 0.2, 0.32) * (1 + 0.5 * Math.exp(-Math.max(0, p - 0.3) * 14)) : 1;
      if (lampOnly) { lamp(s, [0, 0.74, 0.55], 1.7, on); if (on < 0.5) s.steam.push([[0, 1.15, 0.55], 0.2 * es(p, 0.6, 0.85)]); cam([mix(-0.35, 0.3, u), 1.3, mix(3.6, 3.0, u)], [0, 1.02, 0.5], 1.5); }
      else { const o = thing(c.nesne, [0.1, 0.74, 0.55], 0.72, mix(0.15, 0.75, p)); lamp(s, [-0.62, 0.74, 0.3], 1.0); if (c.buhar === 'evet') s.steam.push([[0.1, 0.8 + o.h, 0.55], 0.5]); cam([mix(0.5, -0.15, u), 1.5, mix(3.9, 3.4, u)], [-0.1, 1.02, 0.45], 1.5); } s.dof = 34;
    } else if (c.tip === 'anit') {
      const m = objOf(story, c.nesne), ratio = m.w / m.h, big = Math.min(4.4, 3.5 / Math.max(ratio, 0.01)) * Math.max(1, ratio * 0.8), o = thing(c.nesne, [0.3, 0, -2.2], big, 0.3 + 0.12 * p), top = cl(o.h / 4.4); if (L.vill[1]) L.vill = [-5.5, 1]; if (L.trees[1]) L.trees = [-5, 1]; doll(s, who(c.kisi), [-0.6, gy(0, 1.6), 1.5], { yaw: 2.75, look: [0, -0.3], armR: [0.36, 0.55, 0.32], armL: [-0.32, 0.4, 0.12] }); lamp(s, [-0.1, 0, 1.6], 1.0, 1);
      s.lights.push([[0.6, 0.6, 0.6], 1.1, [1, 0.55, 0.24], 0], [[-1.6, o.h * 0.7, 0.4], 1.3, [1, 0.62, 0.32], 0]); cam([mix(-0.4, 0.2, u), mix(0.9, 1.3, u), mix(7.2, 8.6, u)], [0.05, mix(1.2, 1.4, u) + 0.7 * top * u, -0.5], 1.35); s.focus = 8; s.dof = 18;
    } else if (c.tip === 'nobet' || c.tip === 'dilek') {
      const wish = c.tip === 'dilek'; if (!wish) L.disc = [...nrm([0.03, 0.17, -1]), 0.9862]; else L.disc = [...nrm([0.5, 0.75, -1]), 0.9985]; doll(s, who(c.kisi), [wish ? -0.35 : 0, 0, 0], wish ? { yaw: 2.6, look: [0, -0.45], armL: [-0.3, 0.42, 0.18], armR: [0.32, 0.8, 0.4] } : { yaw: 0.25 + 0.1 * Math.sin(T * 0.5), look: [0.25 * Math.sin(T * 0.6), 0], armL: [-0.24, 0.45, 0.3], armR: [0.24, 0.45, 0.3], ...mood }); lamp(s, wish ? [0.3, 0, 0.35] : [0.62, 0, 0.35], 1.15);
      if (wish) { M.add((m) => { for (let i = 0; i < 30; i++) { const z = -2 - 14 * hash(i * 3), y = 0.6 + ((hash(i * 7) * 9 + T * (0.16 + 0.12 * hash(i))) % 9), x = (hash(i * 11) - 0.5) * (3 + -z * 0.75) + 0.15 * Math.sin(T * 0.5 + i), r = 0.16; m.frustum([x, y, z], r * 0.72, r, r * 1.25, false, [1.05, 0.56, 0.2], 6); } }); s.lights.push([[0.2, 3.4, -2], 0.9, [1, 0.6, 0.3], 0]); cam([0.2, 0.95, mix(4.6, 5.2, u)], [0, mix(1.35, 1.75, u), -1], 1.15); s.focus = 5; s.dof = 20; }
      else { cam([mix(0.25, -0.2, u), 0.75, mix(6.2, 5.2, u)], [0.05, 1.25, 0], 1.6); s.dof = 22; }
    } else if (c.tip === 'tekne') {
      const w = H.sway(T, 0.7), B = [0, w.y * 0.6 + 0.06, 0], q = euler(0.42 + 0.03 * Math.sin(T * 0.6), -w.pitch * 0.7, w.roll * 0.7 + 0.04 * Math.sin(T * 0.9)), W = (l) => add(B, qrot(q, l)), blue = [0.04, 0.2, 0.4];
      M.add((m) => { const n = 7; for (const x of [-1, 1]) for (let i = 0; i < n; i++) { const f = (e) => { const v = e / n; return [x * 0.72 * Math.sqrt(1 - (v * 1.02 - 0.12) ** 4) * (v > 0.75 ? 1 - ((v - 0.75) / 0.25) ** 1.6 : 1), 0.42 + 0.3 * v ** 2.4, -1.35 + 3 * v]; }, A = f(i), Z = f(i + 1), C = [(A[0] + Z[0]) / 2, 0.02, (A[2] + Z[2]) / 2]; const dx = Z[0] - A[0], dz = Z[2] - A[2], l = Math.hypot(dx, dz); m.box([C[0], (A[1] + Z[1]) / 2 - 0.36, C[2]], [0.045, 0.38, l / 2 + 0.05], blue, 8, { q: euler(Math.atan2(dx, dz), 0, -x * 0.16), round: 0.03, k: 0.1 }); m.cone(A, Z, 0.05, 0.05, WOOD.map((v) => v * 1.5), 5); } }, { at: B, q });
      M.add((m) => { m.box([0, 0.05, -1.34], [0.66, 0.4, 0.05], blue, 8); m.box([0, 0.1, -0.35], [0.6, 0.03, 0.95], WOOD, 5); m.box([0, 0.72, -0.95], [0.42, 0.55, 0.32], [0.5, 0.5, 0.48], 8); m.box([0, 1.3, -0.93], [0.52, 0.05, 0.42], [0.42, 0.05, 0.04], 5); for (const x of [-0.19, 0.19]) m.box([x, 0.92, -0.62], [0.12, 0.13, 0.02], [1.15, 0.7, 0.3], 6); m.cone([0, 1.2, -0.95], [0, 2.75, -0.95], 0.045, 0.035, WOOD, 5); m.cone([0, 2.55, -0.95], [0.55, 2.62, 0.3], 0.025, 0.02, WOOD, 5); }, { at: B, q });
      const g = W([0, 0.12, 0.2]), pull = Math.sin(T * 2); doll(s, who(c.kisi), g, { yaw: 0.35, bend: 0.06 + 0.05 * pull, look: [0.1, 0.1], armL: [-0.28, 0.6 + 0.06 * pull, 0.42], armR: [0.3, 0.58 - 0.06 * pull, 0.42], sway: 0.05 * Math.sin(T * 0.9) }); lamp(s, W([0.55, 2.6, 0.3]), 1.25, 1, { hang: 1 }); s.lights.push([W([0, 1.1, 0.1]), 0.3, [1, 0.6, 0.3], 0]); L.fogD = 0.035; L.disc = [...nrm([-0.35, 0.5, -1]), 0.997];
      cam([mix(1.9, 1.2, u), mix(2.0, 1.7, u), 6.6], [0.08, 1.2, 0.1], 1.4); s.dof = 20;
    } else if (c.tip === 'arac') {
      const y = 0.03 * noiseOf(T * 5), red = [0.5, 0.025, 0.02], dk = [0.05, 0.04, 0.04]; L.trees = [-2.8, 1]; L.scroll = T * 3.2;
      M.add((m) => { m.box([0, 0.72, 0.62], [1.12, 0.42, 0.4], red, 9, { round: 0.12 }); m.box([0, 1.62, -0.75], [1.12, 0.8, 0.06], red.map((v) => v * 0.7), 9); for (const x of [-1, 1]) { m.box([x * 1.08, 1.62, 0.12], [0.06, 0.82, 0.1], red, 9); m.box([x * 1.09, 0.85, -0.3], [0.05, 0.5, 0.5], red, 9); m.cyl([x * 0.78, 0.62, 1.02], 0.17, 0.05, [1.3, 1.1, 0.7], 6, { q: eul([1.57, 0, 0]) }); m.ring([x * 0.78, 0.62, 1.03], 0.19, 0.03, [0.6, 0.6, 0.62], 4, eul([1.57, 0, 0])); } m.box([0, 2.48, -0.3], [1.2, 0.09, 0.58], red, 9, { round: 0.06 }); m.box([0, 1.17, 0.42], [1.05, 0.05, 0.32], dk, 0);
        for (let i = 0; i < 4; i++) { m.box([-0.7 + i * 0.47, 2.62, 0.2], [0.11, 0.07, 0.05], [1.3, 1.05, 0.65], 6); m.box([0, 0.42 + i * 0.09, 1.03], [0.5, 0.018, 0.03], [0.6, 0.6, 0.65], 4); } m.box([0, 0.24, 0.98], [1.2, 0.09, 0.12], [0.5, 0.5, 0.54], 4); m.cyl([0, 2.36, -0.35], 0.2, 0.02, [1.2, 0.8, 0.4], 6); }, { at: [0, y, 0] });
      M.add((m) => { m.ring([0.1, 1.42, 0.12], 0.27, 0.028, dk, 9, eul([1.15, 0, 0])); for (const x of [-1, 1]) m.cyl([x * 0.85, 0.12, 0.3], 0.36, 0.12, dk, 0, { q: eul([0, 0, 1.57]) }); }, { at: [0, y, 0] });
      const st = 0.05 * Math.sin(T * 1.3); doll(s, who(c.kisi), [0.1, 0.62 + y, -0.42], { yaw: -0.05, look: [0.15 * Math.sin(T * 0.7), 0.03], armL: [-0.2, 0.84 + st, 0.52], armR: [0.24, 0.84 - st, 0.52], tilt: st * 0.6 }); lamp(s, [-0.72, 1.22 + y, 0.35], 0.95); s.lights.push([[0, 2.1, -0.2], 0.45, [1, 0.62, 0.32], 0], [[0, 0.6, 2.2], 0.7, [1, 0.8, 0.5], 0]);
      cam([mix(-1.7, -1.0, u), 1.9, mix(7.0, 6.3, u)], [0, 1.4, 0], 1.5); s.dof = 20;
    } else if (c.tip === 'basucu') {
      if (P.ic === 2) L.room = 1; if (place === 'firin') { L.wallT = 1; } window_(0.7, 2.0, 0.75, 0.7); L.lit = 0.06; const rk = 0.07 * Math.sin(T * 1.5), baby = { ad: 'bebek', baslik: 'yok', renk: '#d8cfc0', ek: 'yok', boy: 'kucuk' };
      M.add((m) => { m.box([0, 0.42, 0], [0.62, 0.05, 0.36], WOOD, 5); m.ball([-0.05, 0.56, 0], [0.5, 0.15, 0.3], [0.7, 0.68, 0.7], CLOTH); for (const z of [-1, 1]) { m.box([0, 0.92, z * 0.37], [0.64, 0.025, 0.025], WOOD, 5); for (let i = 0; i < 6; i++) m.cone([-0.55 + i * 0.22, 0.42, z * 0.37], [-0.55 + i * 0.22, 0.92, z * 0.37], 0.016, 0.016, WOOD, 5); } for (const x of [-1, 1]) { m.box([x * 0.64, 0.72, 0], [0.03, 0.4, 0.38], WOOD, 5); m.cone([x * 0.6, 0.42, -0.45], [x * 0.6, 0.06, 0], 0.035, 0.04, WOOD, 5); m.cone([x * 0.6, 0.42, 0.45], [x * 0.6, 0.06, 0], 0.035, 0.04, WOOD, 5); } }, { at: [0.62, 0, 0], yaw: -0.12, roll: rk });
      M.add((m) => { m.ring([0, 0, 0], 0.38, 0.014, IRON, 4); m.cone([0, 0, 0], [0, 1.4, 0], 0.006, 0.006, IRON, 4); for (let i = 0; i < 5; i++) { const g = i * 1.257 + T * 0.35, q = [Math.cos(g) * 0.38, -0.28 - 0.08 * (i % 2), Math.sin(g) * 0.38]; m.cone([q[0], 0, q[2]], q, 0.004, 0.004, IRON, 4); m.ball(q, [0.055, 0.055, 0.02], [0.9, 0.56, 0.14], 4); } }, { at: [0.62, 2.35, 0] });
      doll(s, baby, [0.98, 0.02, 0.02], { yaw: -0.9, look: [0, -0.35], closed: es(p, 0.45, 0.65), glow: 0.85, headOnly: 1, scale: 0.78 }); M.add((m) => { m.box([0, 0.3, 0], [0.38, 0.05, 0.34], WOOD, 5); m.box([-0.02, 0.85, -0.34], [0.36, 0.5, 0.04], WOOD, 5); for (const x of [-1, 1]) m.box([x * 0.32, 0.15, 0.2], [0.04, 0.16, 0.04], WOOD, 5); }, { at: [-0.72, 0, 0.05], yaw: 0.75 });
      doll(s, who(c.kisi), [-0.72, 0.3, 0.05], { yaw: 0.85, sit: 1, bend: 0.13, look: [0.12, 0.22], armL: [-0.1, 0.55, 0.52], armR: [0.26, 0.6 + rk * 0.5, 0.62] }); lamp(s, [1.15, 1.32, -2.25], 1.0); lamp(s, [-0.15, 0, 0.75], 1.05); cam([mix(-0.5, 0.2, u), 1.85, mix(6.5, 5.9, u)], [0.08, 1.2, 0], 1.5);
    } else if (c.tip === 'karsi') {
      if (P.ic) dress(); const give = es(p, 0.2, 0.65), y = 0; doll(s, who(c.kisi), [-0.68, y, 0], { yaw: 1.0, look: [0, 0.05], bend: 0.08 * give, armL: [-0.12, 0.6, 0.5], armR: [0.14, 0.6, 0.5 + 0.1 * give] }); doll(s, who(c.kisi2), [0.68, y, 0], { yaw: -1.0, look: [0, 0.08], bend: 0.05 * give, closed: es(p, 0.75, 0.85), smile: 1, armL: [-0.14, 0.42 + 0.2 * give, 0.36 + 0.2 * give], armR: [0.14, 0.42 + 0.2 * give, 0.36 + 0.2 * give] });
      const x = mix(-0.22, 0.12, give); if (c.nesne && c.nesne !== 'yok') { thing(c.nesne, [x, 0.6, 0.42], 0.34, 0.3); lamp(s, [0, 0, 0.75], 1.1); } else lamp(s, [x, 0.56, 0.42], 1.0); cam([mix(-0.3, 0.3, u), 1.4, mix(6.2, 5.6, u)], [0, 1.0, 0], 1.5);
    } else if (c.tip === 'elden_ele') {
      const xs = [-1.15, 0, 1.15], ids = [c.kisi, c.kisi2, c.kisi3], pos = p < 0.5 ? mix(0, 1, es(p, 0.08, 0.42)) : mix(1, 2, es(p, 0.52, 0.9)); L.sunD = nrm([0.25, 0.4, -0.75]);
      ids.forEach((id, i) => { const near = cl(1 - Math.abs(pos - i)), side = cl(pos - i, -1, 1), fx = side * 0.42 * near; doll(s, who(id), [xs[i], 0, 0], { yaw: 0.6 * (pos > i + 0.25 ? 1 : pos < i - 0.25 ? -1 : 0) * 0.8, look: [0, 0.12 * near], armL: [-0.13 + fx, mix(0.38, 0.6, near), 0.34 + 0.12 * near], armR: [0.13 + fx, mix(0.38, 0.6, near), 0.34 + 0.12 * near], hop: 0.02 * near }); });
      flame(s, [mix(xs[Math.floor(Math.min(pos, 1.999))], xs[Math.min(2, Math.floor(Math.min(pos, 1.999)) + 1)], pos - Math.floor(Math.min(pos, 1.999))), 0.7 + 0.09 * Math.abs(Math.sin(pos * Math.PI)), 0.55], 1.0, 0.55); const fx = mix(-0.6, 0.6, u); cam([fx * 0.8, 1.25, 5.8], [fx, 1.02, 0], 1.5);
    } else if (c.tip === 'pencere') {
      Object.assign(L, { room: 1, ground: 0, vill: [0, 0], wallT: 1, wallC: [0.2, 0.17, 0.2], win: [0, 1.62, 0.78, 0.82], floorC: L.snow ? [0.74, 0.82, 0.95] : [0.2, 0.18, 0.2] }); const f = [0.16, 0.08, 0.05];
      M.add((m) => { m.box([0, 0, 0], [0.03, 0.82, 0.03], f, 5); m.box([0, 0.2, 0], [0.78, 0.03, 0.03], f, 5); for (const q of [-1, 1]) { m.box([q * 0.8, 0, 0.05], [0.06, 0.88, 0.07], f, 5); m.box([0, q * 0.84, 0.07], [0.9, 0.06, q < 0 ? 0.18 : 0.08], f, 5); m.box([q * 1.27, 0, 0.06], [0.38, 0.84, 0.03], [0.09, 0.22, 0.22], 5, { q: euler(q * 0.14) }); } if (L.snow) m.box([0, -0.76, 0.1], [0.86, 0.045, 0.13], [0.8, 0.87, 0.98], 0, { round: 0.04 }); }, { at: [0, 1.62, -2.42] });
      M.add((m) => m.box([0, 1.6, -4.2], [2.2, 1.8, 0.05], [0.42, 0.24, 0.12], 5), {}); doll(s, who(c.kisi), [mix(-0.18, 0.12, u), 0.34, -3.15], { yaw: 0.1, look: [0.2 * Math.sin(T * 0.6), 0.02], armL: [-0.24, 0.62, 0.34], armR: [0.24, 0.62, 0.34], ...mood }); lamp(s, [0.45, 0.88, -2.85], 1.0); s.lights.push([[0, 2.4, -3.2], 1.0, [1, 0.6, 0.28], 0], [[0, 1.5, -1.9], 0.35, [1, 0.6, 0.28], 0]); s.fall = story.mevsim === 'kar' ? 'kar' : story.mevsim === 'yagmur' ? 'yagmur' : 'toz'; cam([mix(-0.5, 0.15, u), 1.5, mix(3.6, 2.3, u)], [0, 1.55, -2.6], 1.5); s.dof = 24;
    } else { // grup
      const n = Math.min(5, cast.length), back = Math.floor(n / 2) >= 2 && n > 3 ? Math.floor(n / 2) : 0, front = n - back, w = 0.86, open = 1 - es(p, 0.3, 0.42); if (L.vill[1]) L.vill = [-3.5, 1]; if (L.trees[1]) L.trees = [-4, 1];
      const row = (m, y, z, hw) => { m.box([0, y, z], [hw, 0.05, 0.3], WOOD.map((v) => v * 1.2), 5); for (const x of [-1, 1]) m.box([x * (hw - 0.2), y / 2, z], [0.06, y / 2, 0.2], WOOD, 5); }; M.add((m) => { row(m, 0.4, 0, Math.max(1, front * w * 0.5 + 0.2)); if (back) row(m, 1.2, -0.72, Math.max(1, back * w * 0.5 + 0.25)); });
      cast.slice(0, n).sort((a, b) => (b.boy === 'kucuk') - (a.boy === 'kucuk')).forEach((q, i) => { const b = i >= front, j = b ? i - front : i, m = b ? back : front; doll(s, q, [(j - (m - 1) / 2) * w, b ? 1.25 : 0.45, b ? -0.72 : 0], { sit: 1, closed: open, smile: 1, yaw: -0.12 * (j - (m - 1) / 2), look: [0, open * 0.12], armL: [-0.26, 0.24, 0.36], armR: [0.26, 0.24, 0.36], sway: 0.025 * Math.sin(T * 0.9 + i * 1.3) }); }); lamp(s, [0, 0, 1.0], 1.15); L.disc = [...nrm([0.2, 0.3, -1]), 0.9972]; cam([mix(0.35, -0.2, u), 1.5, mix(5.6, 6.4, u) + Math.max(0, front - 2) * 1.5], [0, back ? 1.42 : 1.05, -0.1], 1.5); s.dof = 20;
    }
    if (s.look.floorC2 && !d.set) L.outC = 1; s.lights = s.lights.slice(0, 8); return s;
  }
  const noiseOf = (t) => H.noise(t, 3);

  // --- plan --------------------------------------------------------------------------------------------------------
  const LIMIT = { 30: [8, 12], 45: [12, 16], 60: [15, 21] }, LINE_MAX = 150;
  const low = (v) => String(v ?? '').trim().toLowerCase(), clean = (v, n) => String(v ?? '').replace(/[\p{Extended_Pictographic}"“”*_#<>[\]{}|~`]/gu, '').replace(/\s*[–—]\s*/g, ', ').replace(/\s+/g, ' ').trim().slice(0, n);
  const oneOf = (v, set, name, def) => { const k = low(v); if (!k && def !== undefined) return def; if (!Object.hasOwn(set, k)) throw new Error(`"${name}" alanı geçersiz: "${v}". Seçenekler: ${Object.keys(set).join(', ')}`); return k; };
  const hex = (v, name, def) => { if (v == null && def) return def; if (!/^#[0-9a-f]{6}$/i.test(String(v))) throw new Error(`"${name}" "#rrggbb" biçiminde renk olmalı`); return String(v).toLowerCase(); };
  const entries = (o) => Object.entries(o && typeof o === 'object' && !Array.isArray(o) ? o : {}), key = (id, w) => { const k = low(id); if (!/^[a-z][a-z0-9_]{0,29}$/.test(k)) throw new Error(`${w} kimliği "${id}" geçersiz: küçük İngilizce harf ve alt çizgi kullan`); return k; };
  const fits = (d, m) => !d.set && (d.any || (d.ic ? !!PLACES[m].ic : !PLACES[m].ic && m !== 'deniz'));
  function cleanStory(o, { dil = 'tr', sure = 45 } = {}) {
    const S = { gorunum: 'fener', dil: dil === 'en' ? 'en' : 'tr', sure, baslik: clean(o.baslik, 90), aciklama: String(o.aciklama || '').slice(0, 700).trim(), mevsim: oneOf(o.mevsim, SEASONS, 'mevsim', 'kar'), hava: 'siir', kisiler: {}, nesneler: {} }; if (!S.baslik) throw new Error('"baslik" boş');
    for (const [id, q] of entries(o.kisiler).slice(0, 6)) S.kisiler[key(id, 'kişi')] = { ad: clean(q.ad, 40) || id, baslik: oneOf(q.baslik, HATS, `kisiler.${id}.baslik`, 'yok'), renk: hex(q.renk, `kisiler.${id}.renk`), baslik_renk: hex(q.baslik_renk, `kisiler.${id}.baslik_renk`, q.renk), ek: oneOf(q.ek, EXTRAS, `kisiler.${id}.ek`, 'yok'), boy: q.boy === 'kucuk' ? 'kucuk' : 'normal' };
    if (!Object.keys(S.kisiler).length) throw new Error('"kisiler" boş: en az bir kişi gerekli');
    for (const [id, def] of entries(o.nesneler).slice(0, 8)) { const k = key(id, 'nesne'); if (!Object.hasOwn(PROPS, k)) S.nesneler[k] = FREE.cleanObject(def, k); }
    const things = { ...PROPS, ...S.nesneler }, thing = (v, w) => { const k = low(v); if (!Object.hasOwn(things, k)) throw new Error(`"${w}" alanındaki "${v}" nesnesi yok: hazır listeden seç ya da "nesneler" içinde tasarla`); return k; };
    const L = Array.isArray(o.cekimler) ? o.cekimler : [], [mn, mx] = LIMIT[sure] || LIMIT[45]; if (L.length < mn - 2 || L.length > mx + 2) throw new Error(`çekim sayısı ${mn}-${mx} olmalı, ${L.length} geldi`);
    S.cekimler = L.map((c, i) => {
      const at_ = `cekimler[${i}]`, tip = oneOf(c.tip, SHOTS, `${at_}.tip`), d = SHOTS[tip], m = clean(c.metin, 400); if (m.length < 2) throw new Error(`${i + 1}. çekimin metni boş`); if (m.length > LINE_MAX) throw new Error(`${i + 1}. çekimin metni çok uzun (${m.length} harf, en fazla ${LINE_MAX})`);
      const q = { tip, metin: /[.!?…:,]$/.test(m) ? m : `${m}.` }; if (c.isik) q.isik = oneOf(c.isik, LIGHTS, `${at_}.isik`);
      if (!d.set) { const k = c.mekan ? oneOf(c.mekan, PLACES, `${at_}.mekan`) : d.ic ? 'oda' : 'tepe'; if (!fits(d, k)) throw new Error(`${at_}.mekan: "${tip}" çekimi "${k}" mekânında olmaz. Uygun olanlar: ${Object.keys(PLACES).filter((x) => fits(d, x)).join(', ')}`); q.mekan = k; }
      for (const [n, set] of Object.entries(d.p || {})) { const w = `${at_}.${n}`; if (set === WHO) { q[n] = low(c[n]); if (!Object.hasOwn(S.kisiler, q[n])) throw new Error(`"${w}" alanındaki "${c[n]}" "kisiler" içinde yok`); } else if (set === THING) q[n] = thing(c[n], w); else if (set === THING0) q[n] = ['', 'yok'].includes(low(c[n])) ? 'yok' : thing(c[n], w); else if (typeof set === 'object') q[n] = oneOf(c[n], set, w); else q[n] = c[n] === 'evet' || c[n] === true ? 'evet' : 'hayir'; }
      if (tip === 'karsi' && q.kisi === q.kisi2) throw new Error(`${at_}: "karsi" iki farklı kişi ister`); if (tip === 'elden_ele' && new Set([q.kisi, q.kisi2, q.kisi3]).size < 3) throw new Error(`${at_}: "elden_ele" üç farklı kişi ister`); return q;
    });
    const used = new Set(S.cekimler.map((c) => c.nesne)); for (const k of Object.keys(S.nesneler)) if (!used.has(k)) delete S.nesneler[k];
    if (!FIRST.includes(S.cekimler[0].tip)) throw new Error(`ilk çekimin tipi şunlardan biri olmalı: ${FIRST.join(', ')}`); if (!LAST.includes(S.cekimler.at(-1).tip)) throw new Error(`son çekimin tipi şunlardan biri olmalı: ${LAST.join(', ')}`);
    for (let i = 1; i < S.cekimler.length; i++) if (S.cekimler[i].tip === S.cekimler[i - 1].tip && S.cekimler[i].kisi === S.cekimler[i - 1].kisi && S.cekimler[i].nesne === S.cekimler[i - 1].nesne) throw new Error(`${i}. ve ${i + 1}. çekim birbirinin aynısı ("${S.cekimler[i].tip}"); araya farklı bir çekim koy`); return S;
  }
  const textsOf = (S) => ({ baslik: S.baslik, aciklama: S.aciklama, cekimler: S.cekimler.map((c) => ({ metin: c.metin })) });
  function translateStory(S, o, dil) { if (!Array.isArray(o.cekimler) || o.cekimler.length !== S.cekimler.length) throw new Error(`"cekimler" tam ${S.cekimler.length} öğe olmalı`); return cleanStory({ ...S, baslik: o.baslik, aciklama: o.aciklama, cekimler: S.cekimler.map((c, i) => ({ ...c, metin: o.cekimler[i]?.metin })) }, { dil, sure: S.sure }); }
  const list = (o) => Object.entries(o).map(([k, d]) => `${k} (${d.d || d})`).join(', ');
  const catalogue = () => Object.entries(SHOTS).map(([n, q]) => `- ${n}: ${q.d}. ${q.set ? `Mekânı sabittir (${q.set}), "mekan" yazma.` : `mekan = ${Object.keys(PLACES).filter((m) => fits(q, m)).join(' | ')}.`}${q.p ? ` Parametreler: ${Object.entries(q.p).map(([k, v]) => `${k} = ${v === WHO ? 'kişi kimliği' : v === THING ? 'nesne kimliği' : v === THING0 ? 'nesne kimliği ya da yok' : typeof v === 'object' ? list(v) : v}`).join('; ')}.` : ''}`).join('\n');

  const CUES = { uyku: [[0.05, 'huzur', 0.5]], koy: [[0, 'ruzgar', 0.7]], tezgah: [[0.2, 'tik', 0.5], [0.6, 'tik', 0.4]], yuru: [], bakis: [], nesne: [[0.1, 'huzur', 0.5]], anit: [[0, 'ruzgar', 0.6], [0.35, 'huzur', 0.6]], nobet: [[0, 'ruzgar', 0.9]], tekne: [[0.3, 'gicir', 0.3]], arac: [[0, 'motor', 0.8]], basucu: [[0.2, 'gicir', 0.2], [0.7, 'gicir', 0.16]], karsi: [[0.6, 'huzur', 0.5]], elden_ele: [[0.3, 'parilti', 0.35], [0.72, 'parilti', 0.35]], pencere: [[0, 'ruzgar', 0.6]], dilek: [[0.1, 'huzur', 0.7], [0.5, 'parilti', 0.3]], safak: [[0.15, 'huzur', 0.8]], grup: [[0.34, 'huzur', 0.8]] };
  function make(story) {
    const N = story.cekimler, placeOf = (c) => SHOTS[c.tip].set || c.mekan;
    return { id: 'fener', LINES: { [story.dil]: N.map((c) => c.metin) }, TEXT: { [story.dil]: {} }, CUES: N.map((c) => (c.tip === 'fener' ? [[c.durum === 'soner' ? 0.7 : 0.2, c.durum === 'durur' ? 'huzur' : 'ufle', 0.6]] : CUES[c.tip])), stage: (k, a) => stage(story, k, a), helpers: H, who: () => 'anlatici', info: (k) => ({ y: { nobet: 1590, dilek: 1600, anit: 1610, grup: 1610, karsi: 1590, elden_ele: 1590, arac: 1560, koy: 1420, safak: 1420 }[N[k].tip] || 1500, yell: false, tr: !k ? null : ['safak', 'grup', 'dilek'].includes(N[k].tip) ? 'fade' : 'dissolve' }),
      sound: { style: 'ninni', bed: (k) => { const m = placeOf(N[k]); return m === 'deniz' ? 'sakin' : m === 'orman' ? 'orman' : PLACES[m]?.ic ? (m === 'firin' ? 'ates' : 'oda') : 'ay'; }, major: (k) => ['safak', 'grup', 'dilek'].includes(N[k].tip) || (N[k].isik === 'safak' || N[k].isik === 'gunduz'), calm: () => true, hush: N.map((c, k) => (c.tip === 'fener' && c.durum === 'soner' ? [k, 0.7, 1] : null)).filter(Boolean), beats: N.map((c, k) => (c.tip === 'yuru' ? { k, u: 0, to: k, per: Math.PI / 5.6, g: 0.16, end: 0.16, hz: 70, abs: 1 } : null)).filter(Boolean), seed: [...story.baslik].reduce((n, q) => (n * 31 + q.charCodeAt(0)) >>> 0, 7), post: N.map((c, i) => (i === N.length - 1 ? 1.8 : ['safak', 'koy', 'dilek'].includes(c.tip) ? 0.7 : 0.4)) } };
  }
  root.InkLantern = { tools: { clean, oneOf, hex, entries, key }, make, cleanStory, textsOf, translateStory, catalogue, list, PLACES, LIGHTS, SEASONS, HATS, EXTRAS, SHOTS, FIRST, LAST, LIMIT, LINE_MAX };
})(typeof window !== 'undefined' ? window : globalThis);
