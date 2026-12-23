// Panelde dinletilen ücretsiz ses örneklerini üretir: node scripts/ink-voice-samples.js  (ElevenLabs örnekleri hazırdır, yeniden harcanmaz)
const fs = require('fs'), path = require('path'), { execFileSync } = require('child_process');
const { narrate, getProvider } = require('../src/audio'), { ffmpegPath } = require('../server/audio/media'), { VOICES } = require('../src/inkVoices');
const TEXT = { tr: 'Kahve seni uyandırmaz. Sadece uykunu saklar. Kahve gidince, hepsi birden geri gelir.', en: 'Coffee does not wake you up. It just hides your sleep. And when it leaves, it all comes back at once.' };
(async () => {
  for (const [dil, list] of Object.entries(VOICES)) for (const v of list.filter((x) => x.kaynak === 'edge')) {
    const r = await narrate(TEXT[dil], v.voice, { provider: getProvider('edge'), language: dil, rate: v.hiz }), out = path.join(__dirname, '..', 'web', 'public', 'ink', 'ses', `${dil}-${v.id}.mp3`);
    const wav = `${out}.wav`; execFileSync(ffmpegPath(), ['-v', 'error', '-y', '-i', r.file, '-ac', '1', '-ar', '44100', '-c:a', 'pcm_s16le', wav], { windowsHide: true });
    if (v.perde !== 1) { const b = fs.readFileSync(wav), hz = Math.round(44100 * v.perde); b.writeUInt32LE(hz, 24); b.writeUInt32LE(hz * 2, 28); fs.writeFileSync(wav, b); }
    execFileSync(ffmpegPath(), ['-v', 'error', '-y', '-i', wav, '-ar', '44100', '-b:a', '96k', out], { windowsHide: true }); fs.rmSync(wav, { force: true }); console.log(path.basename(out), fs.statSync(out).size);
  }
})().catch((e) => { console.error(e.message); process.exit(1); });
