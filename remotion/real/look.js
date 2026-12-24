// Gerçekçi Video'da görüntünün üstündeki oynamaların hesapları (saf; tests/realMarks.test.js denetler)
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
// Kullanıcının renk seçimi: süzgeç ve üstüne konan ince renk
const LOOKS = {
  dogal: { filter: '', tint: null }, sicak: { filter: 'saturate(1.1)', tint: ['#ff9d45', 0.34] }, soguk: { filter: 'saturate(0.92)', tint: ['#3f86ff', 0.34] },
  siyahbeyaz: { filter: 'grayscale(1) contrast(1.08)', tint: null }, eski: { filter: 'sepia(0.62) saturate(0.72) contrast(0.93) brightness(1.04)', tint: ['#c98d45', 0.24], film: true },
};
const editLook = (renk) => (Object.hasOwn(LOOKS, renk) ? LOOKS[renk] : LOOKS.dogal);
// Büyütme, seçilen noktanın çevresinde yapılır; nokta kadrajın içinde olduğu için kenarda boşluk açılmaz
const frameOf = (o, z) => ({ scale: z * clamp(o?.yakin || 1, 1, 1.6), ox: clamp(o?.x ?? 0.5, 0, 1), oy: clamp(o?.y ?? 0.5, 0, 1) });
// Klip kısaysa ağır çekimle tamamlanır (en az 0.4); kullanıcı daha da yavaşlatabilir
const rateOf = (sure, saniye, hiz = 1) => Math.min(clamp(hiz || 1, 0.4, 1), clamp((sure - 0.12) / saniye, 0.4, 1));
const size = (c) => (c?.isaret?.tur === 'olcu' && c.isaret.metre > 0 ? c.isaret.metre : 0);
// Ölçü çizgisi: uzunluklar filmdeki en büyük ölçüye oranlıdır; daha önce gösterilenler soluk, küçükten büyüğe; en küçüğü hep kalır
function ruler(cekimler, i) { const m = size(cekimler[i]); if (!m) return null; const max = Math.max(...cekimler.map(size)), L = [...new Set(cekimler.slice(0, i).map(size).filter((x) => x && x !== m))].sort((a, b) => a - b), at = (x) => ({ metre: x, oran: x / max }); return { ...at(m), onceki: L.filter((_, k) => !k || k > L.length - 5).map(at) }; }
const metres = (m, dil) => `${new Intl.NumberFormat(dil === 'en' ? 'en-US' : 'tr-TR', { maximumFractionDigits: 1 }).format(m)} m`;
module.exports = { editLook, frameOf, rateOf, ruler, metres };
