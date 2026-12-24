# Gerçekçi Video: senaryoya göre seçilen modellerle film gibi 3B sahneler

Tarih: 2026-12-24. Durum: tasarım sohbette onaylandı ("tamam").

## Amaç
Kullanıcının isteği: "senaryoya göre modeller seçilmeli ve hepsi kaliteli olmalı, sanki bir film edası ile."
Bugün Claude 345 eşyalık bir Poly Haven listesinden (artı bir araba) tek nesne seçiyor; kamera onun çevresinde geziyor.
Sonuç film sahnesinden çok ürün çekimine benziyor. Videoların ne için yapılacağı yazılmadı (mesaj yarım kaldı);
bu yüzden konu sınırı konmaz.

## Hedefler
1. Önce senaryo: hikâye yazılır, 3B sahnenin nesneleri, mekânı, ışığı ve planı hikâyeden çıkar. Liste senaryoyu sınırlamaz.
2. Geniş arşiv: Poly Haven + Sketchfab (yalnız CC0 ve CC BY, indirilebilir, yaş sınırı olmayan).
3. Kalite kapısı: her 3B sahnenin deneme karesi çizilir, Claude bakar; kaba, bozuk ya da ilgisiz olan elenir.
4. Uygun model yoksa sahne gerçek çekime döner. Alakasız nesne konmaz.
5. Film dili: sahnede 1-4 nesne; geniş, yakın ve detay planları; bütün filmde aynı ışık ve renk.

## Hedef olmayanlar
- Konuşan ya da yürüyen 3B insan ve hayvan (ücretsiz modelle inandırıcı olmaz; gerçek çekim kullanılır).
- Ücretli servis, Meshy, Blender.
- Smithsonian arşivi: API'si anahtarsız çalışıyor, ama tek tek modellerin lisansı doğrulanamadı.

## Başarısızlık sayılacaklar
- Konuyla ilgisiz ya da oyuncak gibi duran model.
- Bir modelin indirilememesi yüzünden bütün videonun hata vermesi.
- Atıfsız CC BY model; film, oyun ya da marka karakteri olan model.

## Yaklaşımlar
| Yol | Artısı | Eksisi |
|---|---|---|
| A. Hazır listeyi büyütmek | En az iş | Liste yine senaryoyu sınırlar; istemi şişirir |
| **B. Senaryodan arama + deneme karesi (seçilen)** | Model konuya göre bulunur, kalite gözle denetlenir | Claude'a ek çağrı, biraz ek süre |
| C. Modelleri yapay zekâyla üretmek | Her nesne olur | Ücretli; kullanıcı istemiyor |

B, sohbette kullanıcıya tarif edilen ve onaylanan yoldur.

## Nasıl çalışır
1. **Senaryo.** Claude 3B sahneye model kimliği değil sahne tarifi yazar: nesneler (İngilizce arama, gerçek boy,
   sahnedeki yer), ortam, plan (geniş/yakın/detay), hareket. Her sahnenin gerçek çekim araması yine doludur.
2. **Arama.** Poly Haven listesi yerelde ad, etiket ve türe göre; Sketchfab arama ucuyla. Yüzey sayısı, doku
   çözünürlüğü, dosya boyutu ve lisans süzgeci uygulanır.
3. **Seçim.** Claude adayların küçük resimlerine bakar; uymayanı reddeder, yeni arama verebilir.
4. **Deneme karesi.** Sahne kurulur, düşük örnekle bir kare çizilir, Claude bakar: kabul, başka aday ya da vazgeç.
5. **Yedek.** Vazgeçilen, indirilemeyen ya da çizilemeyen sahne gerçek çekimle dolar; video sürer.
6. **Çizim.** Bugünkü ışın izleyici; nesneler gerçek boylarına göre dizilir. Filmin ışığı ve rengi tek yerden gelir.

## Kısıtlar
- 6 GB ekran belleği (RTX 4050 Laptop): sahne başına toplam yüzey ve doku sınırı gerekir.
- Sketchfab indirmesi hesap anahtarı ister (`Authorization: Token`, resmî API tanımı). Anahtarı yönetici Ayarlar'dan
  girer; geri gösterilmez, günlüğe yazılmaz. Anahtar yoksa yalnız Poly Haven kullanılır.
- Sketchfab bağlantısı 300 saniyede ölür; adres saklanmaz, dosya saklanır.
- CC BY modelin adı, yapanı, lisansı ve Sketchfab kaynağı videonun açıklamasına kendiliğinden eklenir.
- İndirme yalnız izinli sunuculardan, boyut sınırıyla ve klasör dışına çıkmadan yapılır.
- Eski videolardaki tek nesneli sahneler yeniden çizilebilmeye devam eder. Arayüz metni tr + en.

## Yapana bırakılanlar
Süzgeç eşikleri, süreye göre en çok 3B sahne sayısı (ölçülen çizim süresine göre), sis (ışın izleyici destekliyorsa).
