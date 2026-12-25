// Tarih Tanığı'nın ses karışımı, ayrı süreçte. Kullanım: node scripts/witness-sound.js <istek.json> <çıktı.wav>   (src/witnessSound.js makeSoundApart)
const fs = require('fs'), { makeSound } = require('../src/witnessSound');
const floats = (f) => { const b = fs.readFileSync(f); return new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)); };
async function main() {
  const [src, out] = process.argv.slice(2); if (!src || !out) throw new Error('Kullanım: node scripts/witness-sound.js <istek.json> <çıktı.wav>');
  const { scenes, seed, lines } = JSON.parse(fs.readFileSync(src, 'utf8')); await makeSound(scenes, out, { seed, lines: lines && lines.map((f) => (f ? floats(f) : null)) });
}
main().catch((e) => { console.error(e.message); process.exit(1); });
