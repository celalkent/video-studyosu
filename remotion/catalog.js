// Çizilebilen karakterler ve arka plan motifleri. LLM bu listelerden seçer; serbest yazarsa
// anahtar kelimelerle en yakın karşılığa eşlenir. CommonJS: sunucu ve video aynı listeyi kullanır.

// id: { desc (LLM için), words (eşleme için anahtar kelimeler) }
const CHARACTERS = {
  anne: { desc: 'anne / yetişkin kadın', words: ['anne', 'kadın', 'kadin', 'hanım', 'abla', 'teyze', 'hala'] },
  baba: { desc: 'baba / yetişkin erkek', words: ['baba', 'adam', 'erkek', 'amca', 'dayı', 'abi', 'çiftçi', 'ciftci', 'işçi'] },
  cocuk: { desc: 'çocuk (kız ya da erkek)', words: ['çocuk', 'cocuk', 'kız', 'oğlan', 'oglan', 'öğrenci', 'ogrenci', 'bebek', 'kardeş'] },
  dede: { desc: 'dede / yaşlı erkek', words: ['dede', 'büyükbaba', 'yaşlı adam', 'ihtiyar'] },
  nine: { desc: 'nine / yaşlı kadın', words: ['nine', 'babaanne', 'anneanne', 'büyükanne', 'yaşlı kadın'] },
  ogretmen: { desc: 'öğretmen / anlatıcı', words: ['öğretmen', 'ogretmen', 'hoca', 'anlatıcı', 'anlatici', 'rehber', 'tarihçi'] },
  bilimci: { desc: 'bilim insanı (laboratuvar önlüğü)', words: ['bilim', 'bilimci', 'araştırmacı', 'kimyager', 'fizikçi', 'mühendis', 'mucit'] },
  doktor: { desc: 'doktor / sağlıkçı', words: ['doktor', 'hekim', 'hemşire', 'sağlık', 'eczacı'] },
  astronot: { desc: 'astronot', words: ['astronot', 'kozmonot', 'uzay yolcusu'] },
  robot: { desc: 'robot / bilgisayar', words: ['robot', 'bilgisayar', 'yapay zeka', 'makine'] },
  ari: { desc: 'arı', words: ['arı', 'ari', 'bal arısı'] },
  kus: { desc: 'kuş', words: ['kuş', 'kus', 'serçe', 'güvercin', 'kartal', 'baykuş', 'papağan'] },
  balik: { desc: 'balık / deniz canlısı', words: ['balık', 'balik', 'yunus', 'balina', 'köpekbalığı', 'deniz canlısı'] },
  kedi: { desc: 'kedi', words: ['kedi', 'aslan', 'kaplan', 'yavru kedi'] },
  kopek: { desc: 'köpek', words: ['köpek', 'kopek', 'kurt', 'tilki', 'yavru köpek'] },
  kelebek: { desc: 'kelebek / böcek', words: ['kelebek', 'böcek', 'karınca', 'uğur böceği', 'tırtıl'] },
  agac: { desc: 'ağaç / bitki', words: ['ağaç', 'agac', 'bitki', 'çiçek', 'cicek', 'orman', 'yaprak', 'fidan', 'tohum'] },
  gunes: { desc: 'güneş / yıldız', words: ['güneş', 'gunes', 'yıldız', 'yildiz'] },
  dunya: { desc: 'Dünya / gezegen', words: ['dünya', 'dunya', 'gezegen', 'mars', 'jüpiter', 'ay'] },
  damla: { desc: 'su damlası / yağmur', words: ['damla', 'su', 'yağmur', 'yagmur', 'bulut', 'buz'] },
};

const BACKGROUNDS = {
  'ic-mekan': { desc: 'iç mekân (ev, oda, mutfak)', words: ['iç', 'ic', 'ev', 'oda', 'mutfak', 'salon', 'aile'] },
  sinif: { desc: 'sınıf / okul', words: ['sınıf', 'sinif', 'okul', 'ders', 'kütüphane'] },
  laboratuvar: { desc: 'laboratuvar', words: ['laboratuvar', 'lab', 'deney', 'bilim', 'hastane'] },
  sehir: { desc: 'şehir', words: ['şehir', 'sehir', 'kent', 'sokak', 'bina', 'trafik'] },
  doga: { desc: 'doğa (tepe, ağaç, çayır)', words: ['doğa', 'doga', 'orman', 'çayır', 'bahçe', 'tarla', 'dağ', 'kır', 'kovan', 'çiçek', 'ağaç', 'yayla', 'vadi'] },
  deniz: { desc: 'deniz / su altı', words: ['deniz', 'okyanus', 'su altı', 'göl', 'nehir', 'sahil', 'dalga', 'mercan', 'resif'] },
  gokyuzu: { desc: 'gökyüzü (bulut, güneş)', words: ['gökyüzü', 'gokyuzu', 'hava', 'bulut', 'atmosfer', 'gök'] },
  uzay: { desc: 'uzay (yıldız, gezegen)', words: ['uzay', 'yıldız', 'gezegen', 'galaksi', 'evren', 'gece', 'ay yüzeyi', 'roket', 'yörünge', 'astronot', 'mars', 'gözlemevi'] },
  antik: { desc: 'antik / tarih (sütunlar)', words: ['antik', 'tarih', 'müze', 'tapınak', 'roma', 'mısır', 'kale'] },
};

function matchId(value, table) {
  const v = String(value || '').toLocaleLowerCase('tr').trim();
  if (!v) return null;
  if (table[v]) return v;
  const plain = v.replace(/[ıİ]/g, 'i').replace(/[şŞ]/g, 's').replace(/[ğĞ]/g, 'g').replace(/[üÜ]/g, 'u').replace(/[öÖ]/g, 'o').replace(/[çÇ]/g, 'c').replace(/\s+/g, '-');
  if (table[plain]) return plain;
  let best = null;
  let bestLen = 0;
  for (const [id, { words }] of Object.entries(table)) {
    for (const w of words) if (v.includes(w) && w.length > bestLen) { best = id; bestLen = w.length; }
  }
  return best;
}

// Sahne nesneleri (location.props): el ve nesne katmanında çizilebilen nesneler. hold: karakterin elinde
// tutulabilir (konuşan karakterin eline verilir); diğerleri zemine, karakterlerin yanına konur.
const PROPS = {
  kitap: { desc: 'kitap / defter', hold: true, words: ['kitap', 'defter', 'ansiklopedi', 'book', 'notebook'] },
  kure: { desc: 'dünya küresi', hold: false, words: ['küre', 'kure', 'globe', 'dünya küresi'] },
  lamba: { desc: 'lamba / fener / mum', hold: false, words: ['lamba', 'fener', 'mum', 'kandil', 'lamp', 'lantern', 'candle'] },
  bitki: { desc: 'saksı bitkisi / çiçek', hold: false, words: ['bitki', 'saksı', 'çiçek', 'fidan', 'plant', 'flower', 'sapling'] },
  sise: { desc: 'deney şişesi / tüp', hold: true, words: ['şişe', 'deney tüpü', 'test tüpü', 'tüpler', 'tüp', 'beher', 'erlen', 'kimyasal', 'flask', 'beaker', 'test tube', 'bottle'] },
  mikroskop: { desc: 'mikroskop', hold: false, words: ['mikroskop', 'microscope'] },
  teleskop: { desc: 'teleskop / dürbün', hold: false, words: ['teleskop', 'dürbün', 'telescope', 'binoculars'] },
  saat: { desc: 'saat / kum saati', hold: false, words: ['saat', 'kum saati', 'clock', 'hourglass'] },
  harita: { desc: 'harita / parşömen', hold: true, words: ['harita', 'parşömen', 'map', 'scroll'] },
  bilgisayar: { desc: 'dizüstü bilgisayar / tablet', hold: false, words: ['bilgisayar', 'laptop', 'tablet', 'ekran', 'computer', 'screen'] },
  top: { desc: 'top', hold: false, words: ['top', 'ball'] },
  kutu: { desc: 'kutu / sandık', hold: false, words: ['kutu', 'sandık', 'hazine', 'box', 'chest', 'crate'] },
  amfora: { desc: 'amfora / vazo / testi', hold: false, words: ['amfora', 'vazo', 'testi', 'çömlek', 'amphora', 'vase', 'pot'] },
  kalem: { desc: 'kalem / tebeşir / fırça', hold: true, words: ['kalem', 'tebeşir', 'fırça', 'pencil', 'pen', 'chalk', 'brush'] },
  buyutec: { desc: 'büyüteç', hold: true, words: ['büyüteç', 'buyutec', 'lup', 'magnifier', 'magnifying glass'] },
  kaya: { desc: 'kaya / fosil / kristal', hold: false, words: ['kaya', 'taş', 'fosil', 'kristal', 'rock', 'stone', 'fossil', 'crystal'] },
  elma: { desc: 'elma / meyve', hold: true, words: ['elma', 'meyve', 'portakal', 'apple', 'fruit', 'orange'] },
  bardak: { desc: 'bardak / kupa', hold: true, words: ['bardak', 'kupa', 'fincan', 'glass', 'cup', 'mug'] },
};

// Nesne adı → PROPS kimliği. Kısa sözcükler (≤3 harf: "top", "pen", "cup") yalnızca tam sözcük olarak eşleşir
// ("toprak" top değildir).
function matchProp(value) {
  const v = String(value || '').toLocaleLowerCase('tr').trim();
  if (!v) return null;
  if (PROPS[v]) return v;
  const tokens = new Set(v.split(/[^\p{L}\p{N}]+/u).filter(Boolean));
  let best = null;
  let bestLen = 0;
  for (const [id, { words }] of Object.entries(PROPS)) {
    for (const w of words) {
      const hit = w.length <= 3 ? tokens.has(w) : v.includes(w);
      if (hit && w.length > bestLen) { best = id; bestLen = w.length; }
    }
  }
  return best;
}

const matchCharacter = (v) => matchId(v, CHARACTERS);
const matchBackground = (v) => matchId(v, BACKGROUNDS);

module.exports = { CHARACTERS, BACKGROUNDS, PROPS, matchCharacter, matchBackground, matchProp };
