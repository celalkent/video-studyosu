# Tarih Tanığı: neden ve nasılı anlatan senaryo, kalabalık sahnelerde kalite

Durum: kullanıcı 2026-12-29'da onayladı ("60 saniyeye sabitle", "tamamen bedava olmak zorunda her şey"; sonra: "sadece elevenlabs kalsın ücretli olarak onun parasını ödeyeceğim").

## Amaç
İzleyen olayı gerçekten anlasın: neden oldu, nasıl oldu, ne değişti. Kalabalık sahneler de tek kişilik sahnelerin kalitesine çıksın.
Kullanıcının örneği: "surlar yıkılıyor dedik ama neden ve nasıl yıkıldığını demedik".

## Bugünkü sorun
- Önce görüntüler seçiliyor, sözler sonradan üstüne yazılıyor. Neden ve nasıl sorusunu soran bir adım yok.
- Fetih videosunda son saldırı ve şehre giriş hiç yok; 15 yaşındaki kızı erkek ses okuyor.
- Geniş sahnede insanlar orta boyda, düz öğle ışığında, sıra sıra ve boş duruyor. Hareket başlayınca mızraklar eğriliyor, martılar lekeye dönüyor.
- Örnek videoda kalabalık hep tek bir dev şeyin çevresinde: insanlar küçük ya da gölgede, aynı işi yapıyor, ışık alçaktan geliyor.

## Hedefler
1. **Olay zinciri:** senaryodan önce olayın halkaları (ne, neden, nasıl, ne zaman, sonuç) webde araştırılıp yazılır. Kaynağı olmayan ya da tartışmalı bilgi işaretlenir ve kesinmiş gibi anlatılmaz.
2. **Sahne zincirden çıkar:** her sahne bir halkayı açıklar; hiçbir halka atlanmaz.
3. **Mantık denetimi:** ayrı bir okuma yalnız görüneni ve duyulanı okuyup "ilk kez duyan biri neden ve nasılı anladı mı?" diye bakar. Boşluk varsa yeniden yazdırır (en çok iki tur); kalan boşluk taslakta gösterilir.
4. **Taslakta** her sahnenin neyi açıkladığı ve zincirin kaynakları görünür.
5. **Kalabalık için iki yeni çekim:** dev özne (küçük insanlar tek büyük şeyin çevresinde) ve kalabalığın içinden (önde bir iki net kişi, arkada bulanık kalabalık).
6. **Süre 60 saniye, 9 sahne;** başka süre seçilemez. Eski videolar ve taslaklar kendi süresiyle açılır.
7. **Ses:** anlatıcının cinsiyetine uygun ses kendiliğinden seçilir; kullanıcı değiştirebilir.
8. **ElevenLabs sesleri dışında her şey ücretsiz:** ElevenLabs sesleri sayfada seçenek olarak kalır; kendiliğinden seçilen ses hep ücretsizdir. Yazım ve araştırma Claude aboneliğiyle, görüntü bu bilgisayarda.
9. Türkçe ve İngilizce.

## Kapsam dışı
ElevenLabs sesleri dışında ücretli servis, yeni model indirmek (denemede gerekmedikçe), Gerçekçi Video'nun davranışı, eski videoların yeniden üretilmesi.

## Olursa başarısızlık sayılır
- Bir sonucun nedeni ya da nasılı söylenmeden geçilmesi; uydurma bilginin kesin gibi anlatılması.
- Kalabalıkta sıra sıra dizilmiş, boş duran, bozulan insanlar.
- Kullanıcı ElevenLabs sesi seçmeden kredi harcanması.

## Yaklaşımlar
- **A. Zincir + denetim + yeni çekimler, önce ölçerek (seçilen):** iki sorunun da kaynağına gider; taslak birkaç dakika geç çıkar.
- **B. Yalnız istem kurallarını düzeltmek:** hızlı, ama kalabalıktaki bozulmayı çözmeyebilir ve boşluğu yakalayan kimse olmaz.
- **C. Ücretli üretim:** kullanıcı istemiyor.

## Kalabalık denemesi
Aynı sur sahnesi bugünkü yolla, dev özneyle, kalabalığın içinden ve daha yüksek çözünürlükle üretilir, yan yana konur. Kazanan kurala ve ayara girer. Tek kişi kalitesine ulaşmazsa bu açıkça söylenir.

## Yapana bırakılan
Dosya bölünmesi, zincirin saklanma biçimi, taslaktaki yerleşim, anlatımın baştan açık gelmesi (hikâye sözle anlaşılıyor; anahtar durur).

## Test
Zincirsiz ya da halkası atlanmış plan reddi, denetim turları ve sınırı, araştırma yapılamayınca davranış, kendiliğinden seçilen sesin ücretsiz ve cinsiyete uygun olması, eski kayıtların açılması, yeni çekimlerin tarifi. Sonunda fethin yeni taslağı ve gerçek kalabalık klipleri üretilip karelerine bakılır.

## Ölçülenler (30 Aralık 2026, RTX 4050, 6 GB)

- **Kalabalık:** "dev özne" ve "kalabalığın içinden" çekimleri harekette bozulmadı; insanlar erimedi, çoğalmadı. Nokta kadar küçük insanlar harekette lekeye dönüyor, bu yüzden kural "seçilen küçük silüet" istiyor.
- **Ortadaki kesinti:** Sahne 41'er karelik iki parçadan (480x832) birleşiyordu; ek yerinde hız ve kontrast sıçrıyordu. İkinci parçayı 8 kare önceden başlatıp kareleri yedirmek, kamera durgunsa hareket sıçramasını giderdi ama kontrast artışı kaldı.
- **Seçilen çözüm:** Sahne tek parça, 81 kare, 352x608. Hız ve kontrast baştan sona sabit, istenen olay gerçekten oluyor. Hareket 5,7 dk, büyütme ve ara kare 2,7 dk. 384x672 belleğe sığmadı. Bedeli: en küçük insanlarda biraz ayrıntı kaybı.
- **Hikâye:** Fetih için web araştırması 146-200 sn; 7 halka, 9 sahne. Bütün taslak yaklaşık 11 dk.
- **Tam video:** Fetih, 9 sahne, 61 sn, tr ve en, dikey. Sahne başına hareket 8-9 dk; birleştirme dil başına 2-3 dk. İlk tur 90 dk sürdü; denetim ilk turda 9 sahnenin 6'sını geri çevirdi, yenilemelerle toplam yaklaşık 3 saat 20 dk.
- **Zayıf yan:** Bugün de duran yerlerin adı (Haliç) resim modelini bugünkü şehre çekiyor. Gemi sahnesi üç turda geçemedi; yer adı çıkarılıp çam ormanında, göz hizasından yazılınca ilk denemede oldu.
