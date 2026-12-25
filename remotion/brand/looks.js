// Marka videosunun görünümleri ve sahnelerin yerleşim sayıları. Sunucu (seçim, müzik) ve çizim aynı dosyayı okur.
const font = (ad, dosya, agirlik) => ({ ad, dosya, agirlik });
const LOOKS = {
  enerjik: { bas: font('MarkaBaslik', 'Jost.ttf', '100 900'), govde: font('MarkaMetin', 'Rubik.ttf', '300 900'), muzik: 'marka', gecis: ['capraz', 'serit', 'daire', 'kare'], efekt: 1 },
  sade: { bas: font('MarkaSerif', 'Fraunces.ttf', '100 900'), govde: font('MarkaDuz', 'Manrope.ttf', '200 800'), muzik: 'sade', gecis: ['sayfa'], efekt: 0.45 },
  sinematik: { bas: font('MarkaGenis', 'Sora.ttf', '100 800'), govde: font('MarkaDuz', 'Manrope.ttf', '200 800'), muzik: 'sinema', gecis: ['karart', 'isik'], efekt: 0.6 },
  afis: { bas: font('MarkaAfis', 'Anton.ttf', '400'), govde: font('MarkaMetin', 'Rubik.ttf', '300 900'), muzik: 'afis', gecis: ['yirtik', 'blok'], efekt: 1, buyuk: true }, // buyuk: başlıklar büyük harfle
};
const TARZLAR = Object.keys(LOOKS);
// Sahne tipi → kaç farklı yerleşimi var (0: ilk sürümdeki yerleşim)
const DUZEN = { kanca: 3, acilis: 3, ekran: 3, mobil: 2, ozellikler: 3, adimlar: 2, sayi: 3, alinti: 2, tur: 2, kapanis: 2, yakin: 2, oncesonra: 2, bildirim: 2, soru: 2, karsilastirma: 2 };
// Türkçede i → İ, İngilizcede i → I
const upper = (s, dil) => String(s).toLocaleUpperCase(dil === 'en' ? 'en' : 'tr');
module.exports = { LOOKS, TARZLAR, DUZEN, upper };
