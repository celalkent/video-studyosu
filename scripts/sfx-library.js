// Gerçekçi ses kütüphanesini üretir (ElevenLabs Sound Effects): eksik efektler ve arka plan müzikleri.
// Bir kez çalıştırılır; dosyalar cache/sfx-ai/ altında kalır. Kullanım: npm run sfx:library [-- --dry]
require('dotenv').config({ quiet: true });
const { ElevenLabsClient } = require('@elevenlabs/elevenlabs-js');
const lib = require('../server/audio/sfxLibrary');

(async () => {
  const m = lib.missing();
  console.log(`Eksik: ${m.tags.length} efekt, ${m.beds.length} müzik yatağı (${m.seconds} sn, yaklaşık ${m.credits} ElevenLabs kredisi)`);
  if (!m.tags.length && !m.beds.length) return console.log('Kütüphane tamam.');
  if (process.argv.includes('--dry')) return;
  if (!process.env.ELEVENLABS_API_KEY) { console.error('ELEVENLABS_API_KEY .env dosyasında tanımlı değil.'); process.exit(1); }
  let r;
  try {
    r = await lib.buildLibrary({ client: new ElevenLabsClient({ apiKey: process.env.ELEVENLABS_API_KEY }), log: console });
  } catch (e) {
    console.error(e.message);
    process.exit(1);
  }
  console.log(`Bitti: ${r.done.length} hazır, ${r.failed.length} başarısız${r.failed.length ? ': ' + r.failed.map((f) => f.name).join(', ') : ''}`);
  if (r.failed.length) process.exitCode = 1;
})();
