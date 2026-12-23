// Mürekkep Rehber sesleri: ElevenLabs Voice Library'den, dil başına 2 kadın + 2 erkek. Hepsi eleven_v4 ile denendi;
// ornek: panelde dinletilen kayıt (web/public/ink/ses). hiz: üretimden sonra uygulanan tempo (perde korunur).
const VOICES = {
  tr: [
    { id: 'doga', ad: 'Doğa', cins: 'erkek', voice: 'IuRRIAcbQK5AQk1XevPj', hiz: 1.12 },
    { id: 'cem', ad: 'Cem', cins: 'erkek', voice: 'D1xRw7f8ZHedI7xJgfvz', hiz: 1.08 },
    { id: 'derya', ad: 'Derya', cins: 'kadin', voice: 'NNn9dv8zq2kUo7d3JSGG', hiz: 1.08 },
    { id: 'deniz', ad: 'Deniz', cins: 'kadin', voice: '2w5twzryiFg9VNnXphRP', hiz: 1.12 },
  ],
  en: [
    { id: 'liam', ad: 'Liam', cins: 'erkek', voice: 'VCgLBmBjldJmfphyB8sZ', hiz: 1.08 },
    { id: 'michael', ad: 'Michael', cins: 'erkek', voice: 'uju3wxzG5OhpWcoi3SMy', hiz: 1.1 },
    { id: 'ember', ad: 'Ember', cins: 'kadin', voice: 'WtA85syCrJwasGeHGH2p', hiz: 1.12 },
    { id: 'caty', ad: 'Caty', cins: 'kadin', voice: '54Cze5LrTSyLgbO6Fhlc', hiz: 1.12 },
  ],
};
const voiceOf = (dil, id) => { const L = VOICES[dil === 'en' ? 'en' : 'tr']; return L.find((v) => v.id === id) || L[0]; };
// Yardımcı hayvan: anlatıcıdan ayrılsın diye karşı cinsin sesi, çizgi film gibi inceltilmiş
const palVoiceOf = (dil, id) => { const me = voiceOf(dil, id); return VOICES[dil === 'en' ? 'en' : 'tr'].find((v) => v.cins !== me.cins); };
const PAL_PITCH = 1.24;
const MOOD = { goz: 'gizem', kesit: 'gizem', uyku: 'gizem', burun: 'gizem', kovala: 'heyecan', nesne: 'neseli', bin: 'neseli', dost: 'neseli', bekle: 'sakin' };
// i. çekimi kim, nasıl okur. Hem çizim betiği hem kota hesabı bunu kullanır; ikisi ayrışırsa önbellek tutmaz.
function castOf(story, i) {
  const c = story.cekimler[i], dil = story.dil;
  if (c.konusan === 'yardimci') return { text: c.metin.toLocaleLowerCase(dil).replace(/^./, (x) => x.toLocaleUpperCase(dil)), voice: palVoiceOf(dil, story.ses).voice, rate: 1, emotion: 'heyecan', pitch: PAL_PITCH, pal: true };
  const v = voiceOf(dil, story.ses);
  return { text: c.metin, voice: v.voice, rate: v.hiz, emotion: MOOD[c.tip] || 'merak' };
}
module.exports = { VOICES, voiceOf, palVoiceOf, castOf, PAL_PITCH };
