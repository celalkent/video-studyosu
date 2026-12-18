# "Gizem dosyası" belgeselleri: plan (kolaydan zora)

Kaynak: kullanıcının eklediği referans video ("Türkiye Tarihindeki En Büyük Soygunlar! Hâlâ Bulunamadılar..",
12 dk 52 sn, 1280×720), 2026-12-18 incelemesi. Kararlar (kullanıcı): **karma görsel** (2B grafikler + kısa 3B
çekimler), **3-5 dk ile başla**, **kendi sabit sunucu karakterimiz**.

Referansın logosu, karakteri ve birebir tasarımı kopyalanmaz; aynı türde, kendi kimliği olan bir stil yapılır.

## Referansın yapısı (ölçüm)

- ~104 çekim, ortalama 6-8 sn/çekim (açılışta ~6, sonda ~8,6).
- 5 vaka ("DOSYA NO. 1-5"); her vaka: olay → kaçış → soruşturma → "hâlâ bulunamadı". Açılış ve kapanışta dosya kartları.
- Sabit sunucu (fötr şapkalı dedektif) aynı ofiste: açılış, vaka arası geçişler, kapanış.
- Görsel: düz gölgeli low-poly 3B, sepya/noir palet, loş ışık; daktilo yazı tipi.
- Grafik ekranlar: rota çizgili harita, terazi/karşılaştırma ("1961 ↔ 2026 · 65 YIL"), takvim yaprakları,
  ödül ilanı, belge + "RET" damgası, "8 GÖZALTI" fotoğraf panosu, güvenlik kamerası çerçevesi, ekrana yazılan tutarlar.
- Tarih/yer altyazısı ("7 TEMMUZ 2008 · BALGAT").

## Aşama 1: Noir görsel kimlik (2B) — kolay

1. **`noir` stili**: sepya/koyu palet, kenar karartma, film greni, sıcak lamba ışığı (theme.js + Atmosphere).
2. **Daktilo yazı tipi**: açık lisanslı (OFL/Apache) bir yazı tipi; başlık ve altyazı etiketlerinde.
3. **Tarih/yer altyazısı**: sahneye `caption: { date, place }`; daktilo efektiyle yazılır.
4. **Güvenlik kamerası çerçevesi**: sahneye `overlay: 'cctv'` (zaman damgası, kayıt noktası, gren).
Test: tasarım testleri (renkler theme.js'te), her öğe için kontrol karesi.

## Aşama 2: Grafik ekranlar — orta

Sahnenin türü `kind: 'graphic'` olunca arka plan yerine bir grafik çizilir; alanları senaryo planı doldurur:
1. `dossier` dosya kartları (vaka no + simge), açılış/kapanış dizisi.
2. `map` rota haritası (Türkiye / Avrupa; kamuya açık Natural Earth verisinden sade SVG), işaret + kesik çizgi rota.
3. `compare` karşılaştırma / terazi (iki değer, ok, fark etiketi).
4. `calendar` takvim yaprakları (tarih sayımı), `document` belge + damga (RET/ARANIYOR/KAPANDI).
5. `board` fotoğraf panosu (N kişi, isimsiz siluetler), `amount` büyük tutar sayacı (mevcut sayaç geliştirilir).
Senaryo istemi her grafiğin ne zaman kullanılacağını anlatır; Claude (abonelik) seçer.
Test: her grafik için birim testi (alan doğrulama) + kontrol karesi.

## Aşama 3: Sabit sunucu — orta

1. Mankenler kütüphanesinden ya da yeni tasarlanan sabit sunucu karakter (kendi tasarımımız).
2. Sunucu seti: ofis/masa arka planı (noir ışık), sunucu sahneleri `speaker: 'sunucu'`.
3. Senaryo yapısı: açılış (kanca + vakaları tanıtma), vaka arası geçiş cümleleri, kapanış.
4. Sunucu sesi sabit (ElevenLabs), ağız hareketi mevcut manken ağzıyla.

## Aşama 4: Uzun format (3-5 dk) — zor

1. Süre seçenekleri 180 ve 300 sn (sihirbaz, toplu üretim, seri).
2. **Bölüm planı**: Claude önce vakaları/bölümleri çıkarır (başlık, tarih, yer, olay örgüsü), sonra her bölümü ayrı
   yazar (uzun metinde tutarlılık ve süre kontrolü). Editör ve son okuma bölüm bölüm.
3. **Bölüm bölüm render** + ffmpeg ile birleştirme (bellek sınırlı bilgisayar); bölüm başarısızsa yalnız o yeniden.
4. Seslendirme bölüm bölüm, önbellekli; ElevenLabs karakter kotası tahmini panelde gösterilir.
5. Kalite raporu ve yayın paketi uzun videoya uyarlanır (bölüm işaretleri = YouTube zaman damgaları).

## Aşama 5: Kısa low-poly 3B olay çekimleri — en zor

1. Mevcut Blender yolunda noir ışık ön ayarı ve low-poly set kütüphanesi: banka içi, gece sokağı, kasa dairesi,
   otopark, kır yolu.
2. 3-6 sn'lik kısa çekimler; Remotion'a video katmanı olarak girer; önbelleklenir (aynı çekim yeniden render edilmez).
3. Her videoda yalnız önemli 3-6 an 3B olur (render süresi ve bellek için); gerisi 2B.

## İçerik kuralları (gerçek olaylar)

- Gerçek suç konularında yalnızca kamuya açık, doğrulanabilir bilgiler; emin olunmayan ayrıntı genel ifadeyle.
- Mahkûm olmamış kişiler suçlu gibi anlatılmaz; özel kişilerin adı verilmez (fotoğraf panosunda isimsiz siluetler).
- Senarist istemine bu kurallar eklenir; son okuma "iddia / kanıt" ayrımını da denetler.
