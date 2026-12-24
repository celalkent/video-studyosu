// Marka videosunun ve Gerçekçi Video'nun sesi: anlatım + müzik + efektler. Ayrı süreçte çalışır ki panel bu sırada takılmasın.
// Kullanım: node scripts/brand-sound.js <hikaye.json> <çıktı.wav>   →  çıktı.wav ve çıktı.wav.json (sahne zamanları)
const fs = require('fs'), path = require('path');
const { plan, wav } = require('./ink-render'), { mix } = require('../remotion/ink/sound');

async function main() {
  const [src, out] = process.argv.slice(2); if (!src || !out) throw new Error('Kullanım: node scripts/brand-sound.js <hikaye.json> <çıktı.wav>');
  const story = JSON.parse(fs.readFileSync(src, 'utf8')), { soundOf } = require(story.gorunum === 'gercek' ? '../src/realPlan' : '../src/brandPlan'), pl = await plan(story.dil, story, soundOf(story));
  fs.writeFileSync(out, wav(...mix(pl)));
  fs.writeFileSync(`${out}.json`, JSON.stringify({ frames: pl.frames, shots: pl.shots.map(({ from, to, words }) => ({ from, to, words })) }));
  console.log(`tamam ${pl.seconds.toFixed(1)} sn`);
}
try { process.loadEnvFile(path.join(__dirname, '..', '.env')); } catch { /* .env yoksa ücretsiz ses yine çalışır */ }
main().catch((e) => { console.error(e.userMessage ? `KULLANICI ${e.userMessage}` : e.message); process.exit(1); });
