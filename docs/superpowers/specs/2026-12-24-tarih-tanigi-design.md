# Tarih Tanığı: tasarım

**Amaç.** `eklenecek stiller/` klasöründeki "Elimde bir telefonla Anadolu'nun 11.000 yılına gitseydim" videosunun tarzında, her konuda yeni video üreten ayrı bir sekme. Kullanıcı "ikisi birden" yolunu seçti: panel ücretsiz üretir; ElevenLabs kredisiyle üretim yalnız istenen videoda, fiyat söylenip onay alınarak yapılır (panelde düğmesi yok).

**Ölçülen tarz.** 24 kare/sn, 6 saniyelik sahneler, sert kesme. Önde bulanık bir engel (kaya, dal, kapı, iskele) arkasından gizlice bakış; kısa bekleyiş, yavaş yaklaşma, tek bir olay. 0,5-3. saniyede ekranın %63 yüksekliğinde ortalı YER/KİŞİ (DejaVu Sans Bold, beyaz, koyu gölge) ve altında yıl. Konuşma ve müzik yok, yalnız ortam sesi.

## Yollar
1. **Yerel resim + yerel hareket (seçilen).** Z-Image Turbo resim çizer, FastWan 2.2 hareketlendirir; ikisi de Apache 2.0 ve ücretsiz. RTX 4050'de ölçüldü: resim 26 sn, 6 saniyelik klip yaklaşık 100 sn.
2. Yerel resim + kamera ve parçacık: hızlı ama insanlar kımıldamaz. Birinci yol çalıştığı için gerek kalmadı.
3. ElevenLabs video: sahne başına en az 1.818 kredi; isteğe bağlı.

## Akış
konu → Claude senaryoyu yazar (yer ve yıl iki dilde, İngilizce resim ve hareket tarifi, ortam sesi, olay sesi) → sahne başına 2 resim → Claude panoya bakıp seçer; döneme aykırı şey varsa tarifi düzeltip yeniden çizdirir (en çok 2 kez) → seçilen resim hareketlenir → Claude klipten 5 kareye bakar; bozulma varsa yeniden üretilir (en çok 2 kez), yine düzelmezse sahne "kontrol edin" diye işaretlenir → ses karışır → Remotion birleştirir.

## Kararlar
- 30 / 42 / 60 saniye (5 / 7 / 10 sahne); tr, en ya da ikisi (aynı klipler, farklı yazı); dikey, yatay ya da ikisi (yatayda resimler yeniden çizilir).
- Hareket modeli ilk kareden sonra renkleri sertleştirir: ilk üç kare atılır, klibin parlaklık ve renk dağılımı sınırlı kazançla ilk resme eşitlenir (öğrenilen renk matrisi resmi soldurduğu için bırakıldı).
- Yüz: 576x1024 klipte orta boy yüz bozuluyor. Sahne "yakin" (yüz kadrajın dörtte biri) ya da "genis" (yüz görünmez) olur; kadraj cümlesini kod ekler.
- Çözme yalnız uzayda parçalanır; zamanda parçalanırsa 12 karede bir sıçrama olur.
- Her ara ürün kaydedilir: durdurulan ya da yarım kalan iş kaldığı yerden sürer.
- Boş bellek 0,8 GB altına inerse çizim durur ve kullanıcıya söylenir.
- Yaşayan kişiler, günümüz siyasetçileri ve kanlı sahneler istenmez. Yayın açıklamasına görüntülerin yapay zekâyla canlandırıldığı yazılır.

## Dosyalar
`src/witnessPlan.js` (istem, denetim), `src/witnessGen.js` (resim, hareket, renk, pano), `src/witnessSound.js` (ortam sesi), `src/witnessVideo.js` (iş ve uçlar), `remotion/witness/WitnessVideo.jsx`, `web/src/pages/WitnessPage.jsx`, `tests/witness.test.js`. Veri: `data/witness/<kullanıcı>/`.
