// Ses ayarları: tek yerde. Hem sunucu (zamanlama) hem video (seviye) bu dosyayı kullanır.
module.exports = {
  NARRATION_DB: 0, // seslendirme seviyesi
  SFX_DB: -18, // efekt seviyesi (seslendirmenin altında kalır)
  FX_EVENT_DB: -12, // otomatik efektlerin olay sesleri (pop, ding...): kısa, anlatımın altında ama duyulur
  FX_TEXTURE_DB: -22, // sahne boyu doku sesleri (yağmur, rüzgâr...): arka planda
  MUSIC_DB: -17, // arka plan müziği (konuşma yokken)
  MUSIC_SOLO_DB: 7, // sesli anlatım kapalı videoda müziğe eklenir
  MUSIC_DUCK: 0.4, // konuşma sırasında müzik bu orana iner (yaklaşık -8 dB daha)
  MUSIC_FADE_IN_SEC: 1.2,
  MUSIC_FADE_OUT_SEC: 2.5,
  SFX_FADE_OUT_SEC: 0.4, // efekt sahne sonunda bu sürede sessizce biter
  LEAD_SEC: 0.15, // sahne başladıktan sonra konuşmanın başlama gecikmesi
  TAIL_SEC: 0.45, // konuşma bittikten sonra sahnenin sürdüğü süre
  MIN_SCENE_SEC: 2.5, // seslendirmeli en kısa sahne
  MAX_DEVIATION: 0.1, // seçilen süreden en fazla %10 sapma; aşılırsa sahneler ölçeklenir
  MAX_SPEEDUP: 1.25, // seslendirme sığmazsa en fazla bu kadar hızlandırılır (sonra video uzar)
  dbToGain: (db) => Math.pow(10, db / 20),
};
