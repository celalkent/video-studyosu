// 3B sahnenin dizilimi: ana nesnenin en uzun kenarı 1 birimdir, ötekiler gerçek boylarına göre onun çevresine konur. Three.js kullanmaz.
const MIN = 0.12, MAX = 2.5, GAP = 0.06;
// L: [{ boyut: [x, y, z] (modelin kendi ölçüsü), boy: gerçek en uzun kenar (m), yer }]; ilki ana nesne. dikey: dar kadrajda yandakiler biraz arkaya ve içeri alınır.
function place(L, { dikey = false } = {}) {
  const ana = L[0], out = [];
  for (const [i, { boyut, boy, yer }] of L.entries()) {
    const uzun = Math.max(...boyut); if (!(uzun > 0) || !Number.isFinite(uzun)) throw new Error('boş model');
    const olcek = (i ? Math.min(MAX, Math.max(MIN, boy / ana.boy)) : 1) / uzun, [w, h, d] = boyut.map((v) => v * olcek), o = { olcek, x: 0, z: 0, w, h, d };
    if (i) {
      const A = out[0], yan = { sol: -1, sag: 1 }[yer], k = i % 2 ? 1 : -1;
      if (yan) { o.x = yan * (dikey ? A.w * 0.34 + w * 0.3 : (A.w + w) / 2 + GAP); o.z = dikey ? -((A.d + d) / 2 + GAP) : -0.12; } else if (yer === 'on') { o.x = k * (A.w * 0.42 + w * 0.3); o.z = (A.d + d) / 2 + 0.22; } else { o.x = k * (A.w * 0.3 + w * 0.12); o.z = -((A.d + d) / 2 + 0.3); }
      // Başka bir nesneye değiyorsa kendi yönünde uzaklaştırılır
      const [ux, uz] = yan ? (dikey ? [yan * 0.35, -0.94] : [yan, -0.2]) : yer === 'on' ? [k * 0.9, 0.44] : [k * 0.45, -0.9];
      for (let n = 0; n < 400 && out.some((b) => Math.abs(o.x - b.x) < (o.w + b.w) / 2 + GAP * 0.9 && Math.abs(o.z - b.z) < (o.d + b.d) / 2 + GAP * 0.9); n++) { o.x += ux * 0.04; o.z += uz * 0.04; }
    }
    out.push(o);
  }
  // Kameranın sığdıracağı alan: ana nesne ve yanındakiler; dev ya da uzaktaki nesne kadrajdan taşabilir
  const A = out[0], near = out.filter((_, i) => !i || L[i].yer === 'sol' || L[i].yer === 'sag'), wide = Math.max(...near.map((o) => Math.abs(o.x) + o.w / 2)) * 2;
  return { ogeler: out, hedef: { w: Math.min(wide, dikey ? Math.max(0.9, A.w * 1.5) : Math.max(1.3, A.w * 2.4)), h: Math.min(Math.max(...near.map((o) => o.h)), Math.max(A.h, 0.4) * 1.5), d: A.d } };
}
module.exports = { place };
