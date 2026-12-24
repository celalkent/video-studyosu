# Gerçekçi Video: kendi ürettiğimiz sahneler, üzerinde oynanabilen stok ve 3B, tek filmde

Tarih: 2026-12-24. Durum: tasarım sohbette onaylandı ("evet").

## Amaç
Kullanıcının isteği: "Tarih Tanığı'nda yaptığımız gibi her şeyi kendimiz yapalım", "yazı ve ince ayrıntıları yine
stoktan alalım ama üzerinde oynama yapabilelim", "referans alsak olur mu". Stokta bulunmayan sahneler (tarihî an,
büyük gemi, eski şehir) bugün alakasız kliple geçiliyor. İlk film: ilk oyma kayıktan bugünün dev gemilerine.

## Hedefler
1. Panelde görüntü kaynağı seçilir: **Karışık**, **Yalnız stok**, **Yalnız kendi üretimimiz**.
2. Karışıkta her sahnenin yolunu Claude seçer; kullanıcı video sayfasında sahne sahne değiştirebilir.
3. Stok görüntünün rengi, kadrajı ve hızı değiştirilebilir; üstüne ok, daire, rota ve ölçü çizgisi çizilebilir.
4. Stok kare yalnız fikir verir: Claude bakıp ışığı, kadrajı ve ortamı genel hatlarıyla tarif eder, sahne sıfırdan üretilir.
5. Üretilen her sahneye Claude bakar; bozuk olan yeniden üretilir.
6. Yarım kalan video kaldığı yerden sürer; üretilmiş resim ve klipler yeniden üretilmez.

## Hedef olmayanlar
- Stok kareyi üretim programına resim olarak vermek (sitelerin koşulları bu konuda susuyor).
- Stoktaki kişilerin yüzünü, bedenini ya da giysisini değiştirmek; görüntüden yazı ya da logo silmek.
- Yeni sekme, yeni bağımlılık, ücretli servis, sıfırdan 3B model üretimi.
- Tarih Tanığı'nın görünüşünü ya da istemlerini değiştirmek.

## Başarısızlık sayılacaklar
- Üretilemeyen bir sahne yüzünden bütün videonun hata vermesi (Karışıkta stok yedeği devreye girer).
- Yerinde durmayan ok ya da daire; yanlış ölçü ya da yıl.
- Yapay zekâ üretimi görüntü varken açıklamada bunun yazmaması.
- Ekran kartını iki işin aynı anda kullanması (6 GB yetmez).

## Yaklaşımlar
| Yol | Artısı | Eksisi |
|---|---|---|
| **A. Gerçekçi Video'nun içine (seçilen)** | Stok, 3B, ses, altyazı ve yarım kalanı sürdürme hazır | O sayfanın kodu büyür; üretim ayrı dosyada tutulur |
| B. Yeni sekme | Temiz başlangıç | Aynı ses, altyazı ve klip işleri ikinci kez yazılır |
| C. Tarih Tanığı'nı genişletmek | Üretim orada | Anlatım, altyazı ve stok yok; o tarzın kuralları farklı |

## Nasıl çalışır
1. **Senaryo.** Sahne `uret:{kadraj,resim,hareket}` alabilir (İngilizce tarif). `kadraj`: `yakin` (tek kişi, yüz büyük ve net),
   `genis` (manzara, yapı, gemi; insan varsa uzak ya da arkadan), `nesne` (insansız eşya ve ayrıntı). Stok araması yine doludur.
   Bir sahne ya 3B ya üretim ya stoktur. Karışıkta üretim en çok 30/45/60/90 saniyede 4/6/8/10 sahne.
2. **Karışıkta yol seçimi.** Tarihî an, büyük yapı ve atmosfer: üretim. Yazı, harita, kadran, makine ayrıntısı, bugünün
   gerçek yerleri: stok. Öne çıkan tek eşya: 3B (o seçenek açıksa).
3. **Stoktan fikir.** Üretilecek sahneler için stok adaylarının panosu Claude'a gösterilir; tarif ışık, kadraj ve ortam
   bakımından zenginleşir. Belirli bir görüntüyü kopyalamak yasaktır. Anahtar yoksa ya da çağrı hata verirse atlanır.
4. **Üretim.** Tarih Tanığı'nın döngüsü (iki aday resim → seçim → hareket → denetim) ortak dosyaya alınır; iki tarz da onu
   kullanır. Klip 5,9 saniyedir; sahne uzunsa mevcut ağır çekim tamamlar. Sonuç iki dilde ortaktır.
5. **İşaretler** (`isaret`): `olcu` (metre cinsinden gerçek uzunluk; filmdeki en büyük ölçüye göre orantılı çizgi) yer istemez.
   `ok`, `daire`, `rota` için klip hazır olunca Claude baş, orta ve son kareye bakıp yer verir; özne yerinde durmuyorsa işaret konmaz.
6. **Oynama** (`oynama`): renk (doğal, sıcak, soğuk, siyah beyaz, eski film), yakınlık 1-1,6 ve odak noktası, hız 0,4-1.
   Kullanıcı panelden ayarlar; stok ve üretim sahnelerinde geçerlidir.
7. **Bütünlük.** Ortak renk, gren ve kenar kararması zaten bütün sahnelere uygulanıyor; değişmez.
8. **Açıklama.** Üretilmiş sahne kullanılan videonun açıklamasına "Bazı görüntüler yapay zekâ ile üretilmiştir." /
   "Some visuals are AI-generated." eklenir.

## Kurallar
- Görüntü üretimi kurulu değilse yalnız "Yalnız stok" seçilebilir. "Yalnız kendi üretimimiz" stok anahtarı istemez.
- Varsayılan "Yalnız stok" kalır; ötekiler seçilince tahminî süre yazılır (sahne başına yaklaşık 3,5 dakika).
- Yaşayan ya da yakın dönem gerçek kişiler canlandırılmaz; kan, işkence, çıplaklık, çocuğa zarar yok.
- Denetimden üç turda geçemeyen sahne: Karışıkta stoğa döner, yalnız üretimde en iyi hâli kullanılır ve sayfada uyarı görünür.
- Ekran kartı tek iş içindir: Tarih Tanığı üretirken 3B ya da üretimli video başlatılamaz, tersi de.

## İlk film
"3 metreden 400 metreye", 60 saniye, Türkçe ve İngilizce, dikey, Karışık. Sahne taslağı sohbette onaylandı. Yıl ve ölçüler
(Pesse kayığı, Khufu gemisi, trireme, Gokstad gemisi, SS Great Britain, bugünün en uzun konteyner gemisi) kaynaktan doğrulanıp
"not" alanıyla senaryoya verilir.

## Yapana kalan
İstem metinleri, işaretlerin çizim ayrıntısı, düğmelerin yeri.
