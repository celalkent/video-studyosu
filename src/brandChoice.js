// Marka Stüdyosu: video türleri ve çeşitlilik. Aynı sitenin önceki videolarına bakıp en uzun süredir kullanılmayan
// görünümü, açılış sahnesini ve yerleşimleri seçer. gecmis: aynı sitenin hikâyeleri, yeniden eskiye.
const { TARZLAR, DUZEN } = require('../remotion/brand/looks');

// ilk: olabilecek açılış sahneleri; sart: en az kaç tane gerekir; ekran: siteyi gösteren en az sahne (kısa, uzun video); acilis: logo sahnesi ilk kaç çekimin içinde
const TURLER = {
  tanitim: { ilk: ['kanca', 'tur', 'acilis', 'yakin'], sart: {}, ekran: [2, 3], acilis: 3 },
  dert: { ilk: ['oncesonra', 'kanca', 'bildirim'], sart: { 'oncesonra|karsilastirma': [1, 1] }, ekran: [1, 2], acilis: 4 },
  nasil: { ilk: ['kanca', 'yakin', 'mobil', 'ekran'], sart: { adimlar: [1, 1] }, ekran: [2, 3], acilis: 4 },
  ozellik: { ilk: ['kanca', 'bildirim', 'yakin', 'oncesonra'], sart: {}, ekran: [2, 3], acilis: 4 },
  sss: { ilk: ['soru', 'kanca'], sart: { soru: [2, 3] }, ekran: [1, 1], acilis: 4 },
};
function usable(tip, site) { // sitede karşılığı olmayan sahne ne istenir ne listelenir
  if (tip === 'mobil') return !!site.mobil; if (tip === 'tur') return site.sayfalar.length >= 3;
  if (tip === 'yakin') return site.sayfalar.some((p) => p.bolumler.some((b) => b.parcalar?.length)); return true;
}
const hash = (s) => [...String(s)].reduce((h, c) => (Math.imul(h, 31) + c.charCodeAt(0)) >>> 0, 7);
// used: yeniden eskiye. Hiç kullanılmayan ilk seçenek, yoksa en eskide kalan
const oldest = (options, used) => options.map((x) => [x, used.indexOf(x)]).sort((a, b) => (a[1] < 0 ? -1e3 : -a[1]) - (b[1] < 0 ? -1e3 : -b[1]))[0][0];
const turned = (list, n) => list.map((_, i) => list[(i + n) % list.length]);

const pickLook = (host, gecmis) => oldest(turned(TARZLAR, hash(host) % TARZLAR.length), gecmis.map((s) => s.tarz || 'enerjik'));
const pickOpening = (tur, site, gecmis) => oldest(TURLER[tur].ilk.filter((t) => usable(t, site)), gecmis.map((s) => s.cekimler[0]?.tip));
// Tek tek gösterilen özellikler (yerleşim 1) üçten fazlaysa her birine okunacak süre kalmaz
const fits = (c, d) => !(c.tip === 'ozellikler' && d === 1 && c.maddeler?.length > 3);
function withLayouts(cekimler, host, gecmis) {
  const next = {};
  return cekimler.map((c) => {
    const n = DUZEN[c.tip]; if (!(c.tip in next)) { const last = gecmis.map((s) => s.cekimler.filter((x) => x.tip === c.tip).pop()).find(Boolean); next[c.tip] = last ? (last.duzen || 0) + 1 : hash(host + c.tip); }
    while (!fits(c, next[c.tip] % n)) next[c.tip]++; return { ...c, duzen: next[c.tip]++ % n };
  });
}
module.exports = { TURLER, TARZLAR, usable, pickLook, pickOpening, withLayouts };
