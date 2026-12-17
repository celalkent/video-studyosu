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

module.exports = { PLACES, LOC, approveAll, withProfile };
