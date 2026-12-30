// Shared test fixtures. Every LLM scene must carry a "location" (3-5 distinct places, never the same place in two
// consecutive scenes): LOC(i) cycles three places, so any scene list of 3+ scenes satisfies the rules.
const PLACES = [
  { id: 'doga-nehir-kiyisi', name: 'Nehir kıyısı', description: 'Sabah güneşinde taşlı bir nehir kıyısı, suyun kenarında yosunlu kayalar.', props: ['kaya'], lighting: 'sıcak', time_of_day: 'sabah' },
  { id: 'sinif-fen-dersi', name: 'Fen sınıfı', description: 'Öğle ışığı alan bir fen sınıfı, sıralarda açık kitaplar ve bir dünya küresi.', props: ['kitap', 'küre'], lighting: 'doğal', time_of_day: 'öğle' },
  { id: 'antik-tapinak', name: 'Antik tapınak', description: 'Akşam alacakaranlığında sütunlu antik bir tapınak avlusu, yerde bir amfora.', props: ['amfora'], lighting: 'loş', time_of_day: 'akşam' },
];
const LOC = (i) => ({ ...PLACES[i % PLACES.length], props: [...PLACES[i % PLACES.length].props] });

// A job waits until every location of the video is approved: approve the first candidate of each pending place.
// req(method, url, body, cookie) is the test file's own request helper.
async function approveAll(req, job, cookie) {
  for (const l of job.locations || []) {
    if (l.status !== 'approved') await req('POST', `/api/videos/${job.projectId}/locations/${l.id}/approve`, { candidate: l.candidates[0].k }, cookie);
  }
}
// Video oluşturma artık stil profili ister. Profil vermeyen eski test istekleri seçtikleri stilin yerleşik profilini kullanır.
// Profilsiz isteğin reddedildiğini sınayan testler styleProfileId'yi açıkça boş verir ('' veya null).
function withProfile(method, url, body) {
  if (method !== 'POST' || url !== '/api/videos' || !body || typeof body !== 'object' || 'styleProfileId' in body) return body;
  return { ...body, styleProfileId: body.style === 'sinematik' ? 'builtin-sinematik' : 'builtin-sade' };
}

// Tarih Tanığı: Claude'un döndüreceği geçerli bir senaryo
const longText = 'Prehistoric workers in capes of brown animal hide pull ropes to raise a huge carved limestone pillar in low sunset light.';
const witnessPlan = (n = 5) => ({ uygunluk: 'tam', baslik: { tr: 'Anadolu', en: 'Anatolia' }, aciklama: { tr: 'Kısa.', en: 'Short.' }, anlatici: 'kadin', sabit: 'A woman of about forty with a sunburnt face, a plain grey linen headscarf and a patched brown wool dress.', sahneler: Array.from({ length: n }, (_, i) => ({ yer: { tr: `Yer ${i + 1}`, en: `Place ${i + 1}` }, alt: { tr: 'MÖ 9500 civarı', en: 'c. 9500 BC' }, goster: { tr: `Taş ${i + 1} kalkıyor.`, en: `Stone ${i + 1} rises.` }, neden: { tr: 'Taş devrilecek mi?', en: 'Will it fall?' }, halka: Math.min(i, n > 5 ? 4 : 3) + 1, kadraj: i % 2 ? (i > 4 ? 'dev' : 'genis') : 'yakin', bitis: 'diger', resim: `${longText} no ${i}`, hareket: `${longText} The camera slowly pushes in.`, devam: `${longText} The stone settles.`, ortam: ['wind', 'yok', 'fire', 'birds'], olay: 'impact', olaySn: 9 })) });

// Olay zinciri: araştırmanın döndüreceği geçerli yanıt
const witnessChain = (n = 5) => ({ uygunluk: 'tam', halkalar: Array.from({ length: n }, (_, i) => ({ ne: { tr: `Olay ${i + 1}`, en: `Event ${i + 1}` }, neden: { tr: `Neden ${i + 1}`, en: `Why ${i + 1}` }, nasil: { tr: `Nasıl ${i + 1}`, en: `How ${i + 1}` }, zaman: '1453', kesin: true, kaynak: [`https://example.org/${i + 1}`] })) });
// Senaryo istemlerine sahte yanıt: araştırma, mantık denetimi ya da istenen sayıda sahneli plan
const witnessReply = (s) => (/Tarih araştırmacısısın/.test(s) ? witnessChain(Math.min(5, Number(/4-(\d) halka/.exec(s)?.[1]) || 4)) : /ilk kez izleyen/.test(s) ? { eksikler: [] } : witnessPlan(Number(/Tam (\d+) sahne/.exec(s)?.[1]) || 9));

module.exports = { PLACES, LOC, approveAll, withProfile, longText, witnessPlan, witnessChain, witnessReply };
