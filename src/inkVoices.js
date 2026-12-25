// Mürekkep Stüdyo sesleri. kaynak: 'edge' = ücretsiz (Microsoft Edge), 'elevenlabs' = karakter hakkı harcar.
// Her kaynakta dil başına 2 kadın + 2 erkek. Panelde dinletilen kayıtlar: web/public/ink/ses/<dil>-<id>.mp3 (scripts/ink-voice-samples.js).
// hiz: okuma temposu; perde: kayıttan sonra sesi kalınlaştırır (<1) ya da inceltir (>1). Edge'de yalnız iki Türkçe ses var, diğer ikisi perdeyle ayrışır.
const free = (id, ad, cins, voice, hiz, perde = 1) => ({ id, ad, cins, voice, hiz, perde, kaynak: 'edge' });
const paid = (id, ad, cins, voice, hiz) => ({ id, ad, cins, voice, hiz, perde: 1, kaynak: 'elevenlabs' });
const ad4 = (...a) => ({ ...paid(...a), marka: true }); // yalnız Marka Stüdyosu'nda görünen reklam sesleri
const VOICES = {
  tr: [
    free('ahmet', 'Ahmet', 'erkek', 'tr-TR-AhmetNeural', 1.12), free('kaya', 'Kaya', 'erkek', 'tr-TR-AhmetNeural', 1.2, 0.9), free('emel', 'Emel', 'kadin', 'tr-TR-EmelNeural', 1.12), free('pelin', 'Pelin', 'kadin', 'tr-TR-EmelNeural', 1.04, 1.09),
    paid('doga', 'Doğa', 'erkek', 'IuRRIAcbQK5AQk1XevPj', 1.12), paid('cem', 'Cem', 'erkek', 'D1xRw7f8ZHedI7xJgfvz', 1.08), paid('derya', 'Derya', 'kadin', 'NNn9dv8zq2kUo7d3JSGG', 1.08), paid('deniz', 'Deniz', 'kadin', '2w5twzryiFg9VNnXphRP', 1.12),
    ad4('fusun', 'Füsun', 'kadin', 'cbqdgvVi3C6sgxIWpqIh', 1.06), ad4('gulsu', 'Gülsu', 'kadin', 'bGmbiluBMaeupKCFxoOk', 1.06), ad4('atakan', 'Atakan', 'erkek', 'GYYjvYBUewPSDNmt60NS', 1.08), ad4('aras', 'Aras', 'erkek', 'PfUjY8BsgGYwLKokwLKi', 1.04),
  ],
  en: [
    free('brian', 'Brian', 'erkek', 'en-US-BrianMultilingualNeural', 1.1), free('andrew', 'Andrew', 'erkek', 'en-US-AndrewMultilingualNeural', 1.1), free('ava', 'Ava', 'kadin', 'en-US-AvaMultilingualNeural', 1.1), free('emma', 'Emma', 'kadin', 'en-US-EmmaMultilingualNeural', 1.1),
    paid('liam', 'Liam', 'erkek', 'VCgLBmBjldJmfphyB8sZ', 1.08), paid('michael', 'Michael', 'erkek', 'uju3wxzG5OhpWcoi3SMy', 1.1), paid('ember', 'Ember', 'kadin', 'WtA85syCrJwasGeHGH2p', 1.12), paid('caty', 'Caty', 'kadin', '54Cze5LrTSyLgbO6Fhlc', 1.12),
    ad4('christina', 'Christina', 'kadin', 'BuaKXS4Sv1Mccaw3flfU', 1.06), ad4('kristen', 'Kristen', 'kadin', 'dfeOmy6Uay63tNhyO99j', 1.06), ad4('justin', 'Justin', 'erkek', 'DtQLDxHbTiQTpVVanTy1', 1.08), ad4('christian', 'Christian', 'erkek', 'VcxG3gS9LOeusVhjV6fs', 1.06),
  ],
};
const of = (dil) => VOICES[dil === 'en' ? 'en' : 'tr'];
const voiceOf = (dil, id) => of(dil).find((v) => v.id === id) || of(dil)[0];
// Yardımcı hayvan: anlatıcıdan ayrılsın diye aynı kaynaktan karşı cinsin sesi, çizgi film gibi inceltilmiş
const palVoiceOf = (dil, id) => { const me = voiceOf(dil, id); return of(dil).find((v) => v.cins !== me.cins && v.kaynak === me.kaynak); };
const PAL_PITCH = 1.24;
const CLAY = { ince: [1.2, 0.74], normal: [1.07, 0.82], kalin: [0.86, 0.98] }; // perde, tempo (perde tempoyu da değiştirir)
const MOOD = { goz: 'gizem', kesit: 'gizem', uyku: 'gizem', burun: 'gizem', dev: 'gizem', kovala: 'heyecan', cogal: 'heyecan', donusum: 'heyecan', nesne: 'neseli', bin: 'neseli', dost: 'neseli', kapanis: 'neseli', bekle: 'sakin' };
// i. çekimi kim, nasıl okur. Hem çizim betiği hem kota hesabı bunu kullanır; ikisi ayrışırsa önbellek tutmaz.
function castOf(story, i) {
  const c = story.cekimler[i], dil = story.dil, v = voiceOf(dil, story.ses);
  if (c.konusan === 'yardimci') return { text: c.metin.toLocaleLowerCase(dil).replace(/^./, (x) => x.toLocaleUpperCase(dil)), voice: palVoiceOf(dil, story.ses).voice, kaynak: v.kaynak, rate: 1, emotion: 'heyecan', pitch: PAL_PITCH, pal: true };
  if (story.gorunum === 'marka') return { text: c.metin, voice: v.voice, kaynak: v.kaynak, rate: v.hiz * 0.97, pitch: v.perde, emotion: null }; // Marka Stüdyosu: düz, güven veren okuma
  if (story.gorunum === 'tanik') return { text: c.metin, voice: v.voice, kaynak: v.kaynak, rate: v.hiz * 0.93, pitch: v.perde * 0.97, emotion: null }; // Tarih Tanığı: ağır, belgesel okuması
  if (story.gorunum === 'gercek') return { text: c.metin, voice: v.voice, kaynak: v.kaynak, rate: v.hiz * 0.93, pitch: v.perde * 0.97, emotion: null }; // Gerçekçi Video: ağır, belgesel okuması
  if (story.gorunum === 'duello') { const real = ['gercek', 'gercek_yakin', 'son'].includes(c.tip); return { text: c.metin, voice: v.voice, kaynak: v.kaynak, rate: v.hiz * (real ? 1 : 0.88), pitch: v.perde * (real ? 1.04 : 0.9), emotion: real ? 'neseli' : 'gizem' }; } // fragman sesi; gerçek ortaya çıkınca gündelik
  if (story.gorunum === 'aksiyon') return { text: c.metin, voice: v.voice, kaynak: v.kaynak, rate: v.hiz * 0.96, pitch: v.perde * 0.93, emotion: ['dagilma', 'bitis'].includes(c.tip) ? 'sakin' : ['koridor', 'sirt', 'goz'].includes(c.tip) ? 'gizem' : 'heyecan' }; // gerilimden heyecana
  if (story.gorunum === 'ruya') return { text: c.metin, voice: v.voice, kaynak: v.kaynak, rate: v.hiz * 0.95, pitch: v.perde * (c.yer === 'oda' ? 1.03 : 0.96), emotion: c.yer === 'oda' ? 'neseli' : 'heyecan' }; // çocuk odası neşeli, hayal dünyası heyecanlı
  if (story.gorunum === 'esnaf') { // üç ses: müşteri seçilen sesle; usta kalın ve ağır, çırak ince ve tez. Karşı cins rolü aynı kaynağın öteki sesi okur
    const female = v.cins === 'kadin', p = (story[c.kisi].ses === 'kadin') === female ? v : palVoiceOf(dil, story.ses), others = of(dil).filter((q) => q.kaynak === p.kaynak && q.cins === p.cins), who = c.kisi === 'cirak' && others.length > 1 ? others.find((q) => q.id !== p.id) : p, [pitch, rate] = { usta: [0.86, 1.1], cirak: [1.13, 0.94], musteri: [1, 1] }[c.kisi];
    return { text: c.metin, voice: who.voice, kaynak: who.kaynak, rate: who.hiz * rate, pitch: (who.kaynak === 'edge' ? 1 : who.perde) * pitch, emotion: { mutlu: 'neseli', saskin: 'heyecan', kizgin: 'heyecan' }[c.duygu] || 'merak' };
  }
  if (story.gorunum === 'dev') return { text: c.metin, voice: v.voice, kaynak: v.kaynak, rate: v.hiz * 0.96, pitch: v.perde * 0.94, emotion: ['kamci', 'dusus', 'kosu', 'yakala'].includes(c.tip) ? 'heyecan' : ['indir', 'veda', 'alkis'].includes(c.tip) ? 'sakin' : 'gizem' }; // gerilim, çarpma, sonra huzur
  if (story.gorunum === 'tablo') return { text: c.metin, voice: v.voice, kaynak: v.kaynak, rate: v.hiz * 0.94, pitch: v.perde * 0.95, emotion: 'gizem' }; // sakin, şiirli anlatıcı
  if (story.gorunum === 'zaman') return { text: c.metin, voice: v.voice, kaynak: v.kaynak, rate: v.hiz * 0.97, pitch: v.perde * 0.97, emotion: c.olay === 'goktasi' || c.tip === 'kosu' ? 'heyecan' : 'gizem' }; // saklanan gözlemci: alçak, meraklı
  if (story.gorunum === 'fener') return { text: c.metin, voice: v.voice, kaynak: v.kaynak, rate: v.hiz * 0.9, pitch: v.perde, emotion: 'sakin' }; // şiirsel, ağır okuma
  if (story.gorunum === 'kil') { // iki ses konuşur: ziyaretçi seçilen sesle, kil karakter aynı kaynağın karşı cins sesiyle
    if (c.konusan !== 'karakter') return { text: c.metin, voice: v.voice, kaynak: v.kaynak, rate: v.hiz * 0.86, pitch: v.perde, emotion: 'sakin' };
    const p = palVoiceOf(dil, story.ses), [pitch, rate] = CLAY[story.karakter.ses] || CLAY.normal; return { text: c.metin, voice: p.voice, kaynak: p.kaynak, rate: p.hiz * rate, pitch: p.perde * pitch, emotion: 'sakin' };
  }
  return { text: c.metin, voice: v.voice, kaynak: v.kaynak, rate: v.hiz, pitch: v.perde, emotion: story.hava === 'huzunlu' ? 'sakin' : MOOD[c.tip] || 'merak' };
}
// Videonun diğer dildeki sesi: seçilmişse o, ama ses kaynağı videonunkiyle aynı kalır (ücretsiz video çevrilirken kredi harcanmasın)
function sameSource(story, dil) {
  const me = voiceOf(story.dil, story.ses), pick = of(dil).find((v) => v.id === story.sesler?.[dil]);
  return (pick?.kaynak === me.kaynak ? pick : of(dil).find((v) => v.kaynak === me.kaynak && v.cins === me.cins && !!v.marka === !!me.marka)).id;
}
// Panelde listelenen sesler. Marka Stüdyosu ElevenLabs'te kendi reklam seslerini gösterir; öteki stüdyolar onları göstermez
const panelVoices = (brand) => Object.fromEntries(Object.entries(VOICES).map(([dil, l]) => [dil, l.filter((v) => v.kaynak === 'edge' || !!v.marka === !!brand).map(({ id, ad, cins, kaynak }) => ({ id, ad, cins, kaynak }))]));
module.exports = { VOICES, panelVoices, sameSource, voiceOf, palVoiceOf, castOf, PAL_PITCH };
