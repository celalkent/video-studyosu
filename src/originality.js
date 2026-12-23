// Kopya denetimi: yeni senaryo, referans videonun konuşmasından cümle taşımasın.
// Referansın metni saklanmaz; yalnız art arda 6 kelimelik parçaların özetleri (hash) saklanır. Yeni metinde aynı parça
// varsa o bölüm kopya sayılır. Altı kelimelik birebir eşleşme rastlantıyla neredeyse hiç oluşmaz.
const crypto = require('crypto');

const RUN = 6;
const words = (s) => String(s || '').toLocaleLowerCase('tr').normalize('NFC').replace(/['’]/g, '').match(/[\p{L}\p{N}]+/gu) || [];
const hash = (list) => crypto.createHash('sha1').update(list.join(' ')).digest('hex').slice(0, 12);

function fingerprint(text) {
  const w = words(text);
  const out = new Set();
  for (let i = 0; i + RUN <= w.length; i++) out.add(hash(w.slice(i, i + RUN)));
  return [...out];
}

// Yeni metindeki kopya bölümleri: [{ scene, text }] (boş liste = özgün)
function copiedRuns(sceneTexts, print) {
  const known = new Set(print || []);
  const found = [];
  if (!known.size) return found;
  sceneTexts.forEach((text, scene) => {
    const w = words(text);
    let start = -1;
    let end = -1;
    const push = () => { if (start >= 0) found.push({ scene, text: w.slice(start, end).join(' ') }); start = -1; };
    for (let i = 0; i + RUN <= w.length; i++) {
      if (!known.has(hash(w.slice(i, i + RUN)))) continue;
      if (start >= 0 && i > end) push();
      if (start < 0) start = i;
      end = i + RUN;
    }
    push();
  });
  return found;
}

module.exports = { fingerprint, copiedRuns, RUN };
