# Güncellemeler — 16 Aralık 2026

Ayrıntılar: `docs/3d-duzeltme-plani.md` (iş 18–23b). Testler: **303 / 303 geçiyor**. ElevenLabs kotası kullanılmadı.

## Yapılan işler

| İş | Ne yapıldı | Dosyalar |
|---|---|---|
| 18 — Ses tepesi sınırı | Her render sonunda ses tepesi ölçülür, −1 dB'yi aşarsa kısılır (görüntü yeniden kodlanmaz). | `server/audio/media.js`, `src/render.js`, `tests/audioPeak.test.js` |
| 19 — Nesneler kadrajda | Nesnenin yalnız merkezi değil tüm genişliği kadraj içinde olmalı (kenar payı %2). RENDER_VERSION 9. | `server/blender/python/builders/framing.py` |
| 20 — Uçtan uca deneme | Edge sesiyle 45 sn video (v4). Bulunan sorunlar 21–23'e dönüştü. | `out/admin/455584d08fbd/video_v1.mp4` |
| 21 — Eksik nesneleri kod ekler | Yapay zekâ planı sahnede geçen nesneyi (şemsiye, şişe, bilgisayar…) koymazsa kod, karakterin yanına çakışmasız yerleştirir; masa üstü nesneler masaya konur. | `server/blender/director.js` |
| 22 — Gece aydınlatması | Dış mekân gece sahnelerinde kameraya bağlı yumuşak dolgu spotu; karakter görünür. RENDER_VERSION 10. | `camera_light.py`, `scenes/generic.py` |
| 23 — Açıklamayı kopyalamasın | Senaryo istemi "maddeleri kendi cümlelerinle yaz, hatayı taşıma" diyor; kopya sahneler denetimde işaretlenir. | `src/script.js`, `src/narrationReview.js`, `server.js` |
| 23b — Kopyalar için ayrı yeniden yazım | Denetimden sonra hâlâ kopya kalan sahneler ayrı bir çağrıyla (sahne başına 2 seçenek) yeniden yazılır; anlamı bozan, konu kelimesini değiştiren ya da hâlâ kopya olan metin reddedilir. | `src/narrationReview.js` |

## Son video (v5)

`out/admin/8035d2e10ca8/video_v1.mp4` — 45 sn, dikey, 3B, Edge sesi, ses tepesi −6,1 dB.
- Şemsiye 8 çekimin 7'sinde var (v4'te hiç yoktu).
- Yağmurlu akşam sahnelerinde karakter net görünüyor.
- Bu video 23b'den **önce** üretildi: 5/8 sahne hâlâ açıklamanın kopyası. Aynı senaryoyla 23b denemesinde kopya 2/8'e indi, "kapanık mekanizma" → "özel bir kilit mekanizması" oldu.

## Açık kalanlar

1. 23b'li yeni kodla video henüz üretilmedi (sunucu kapatıldı; yeniden başlatınca yeni kod devreye girer, render ≈ 2,5 saat).
2. Kameranın karakter etrafında döndüğü çekimlerde dar dikey kadrajda nesne kenarda kesilebiliyor (v5 çekim 6). Geometri sınırı; çözüm için karar bekliyor.
3. Konu kelimeleri ("göte giren") bilinçli olarak korunuyor; bu yüzden bazı cümleler açıklamaya benzer kalabilir.
