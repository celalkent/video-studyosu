// Prints Edge's Turkish voices (via "edge-tts --list-voices"): npm run voices
const { listVoices } = require('../server/audio/providers/edge');
listVoices('tr-')
  .then((v) => { v.forEach((x) => console.log(`${x.id}\t${x.gender}`)); process.exit(0); })
  .catch((e) => { console.error(e.userMessage || 'Ses listesi alınamadı.'); console.error(e.message); process.exit(1); });
