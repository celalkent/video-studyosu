# Tarih Tanığı: video türleri ve yeni hareket modeli

Durum: kullanıcı planı 2026-12-26'da onayladı.

## Amaç
Tarih Tanığı sayfasında video türü seçilebilsin ve görüntü kalitesi örnek hesapların düzeyine çıksın.
Kullanıcının sözü: "kalite son derece yüksek olmalı bunu unutma". Kalite ile hız çatışırsa kalite kazanır.

## Hedefler
1. Beş tür:
   - **Gizli çekim:** kapı aralığından, perde arkasından; ağır ve gergin.
   - **Halkın gözünden:** sıradan birinin ağzından, dış sesle; videoda "temsilî" notu bulunur.
   - **Olaya tanıklık:** tek olay, saat saat; doruk anında tempo artar.
   - **Bir günlük hayat:** bir kişi, sabahtan geceye.
   - **Aynı yer, farklı çağ:** aynı nokta, değişen yüzyıllar.
2. Üretimden önce konuya özel 3-5 soru; her soruda "sen karar ver" seçeneği.
3. Sonra taslak. Her sahnede yer, yıl, görüntü, söz ve izleyicinin neden kalacağı yazar. Kullanıcı onaylamadan üretim başlamaz.
4. Yeni hareket modeli, büyütme, ara kare ve sahnelerin kendiliğinden birleşmesi.
5. Sıkı denetim. Üç turda düzelmeyen sahne kullanıcıya sorulur, sessizce videoya konmaz.
6. Türkçe ve İngilizce.

## Kapsam dışı
- Konuşan anlatıcı (S2V-14B); ayrı denenecek.
- Eski modelle "hızlı seçenek".
- Gerçekçi Video sayfasında değişiklik: aynı dosyaları kullanır, davranışı aynı kalmalı.
- Eski videoların yeniden üretilmesi.
- Ücretli servis.

## Kısıtlar
- RTX 4050 Laptop 6 GB, 15,7 GB bellek, Windows. Aynı anda tek GPU işi (`src/gpuLock.js`).
- Bir sahne yaklaşık 15 dakika, 7 sahne resimlerle yaklaşık 2 saat. Sayfa bunu baştan söyler.
- İptal her adımda çalışır; yarıda kalan üretim biten sahneleri yeniden yapmaz.

## Yaklaşımlar
- **A. Yeni model yalnızca Tarih Tanığı'nda (seçilen):** `witnessGen.js` içine ayrı hareket işlevi eklenir, Tarih Tanığı onu çağırır. Kalite artar, Gerçekçi Video etkilenmez.
- **B. İki sayfada birden değiştirmek:** tek yol kalır, ama Gerçekçi Video istenmeden saatlerce sürer hâle gelir.
- **C. Eski modeli yalnızca büyütmek:** hızlı, ama bozuk yüz ve zayıf hareket kalır; büyütme bunu düzeltmez.

## Üretim yolu (denemede ölçüldü)
1. Z-Image Turbo ile iki aday resim; denetimden geçen seçilir.
2. Wan2.2 I2V-A14B LightX2V 4 adım, Q4_K_S (yüksek + düşük gürültü), 480x832, bölüm başına en çok 41 kare.
   Ayarlar: cfg 1.0, 4 adım, sigmas `1.0,0.9375,0.8333,0.625,0.0`, `--moe-boundary 0.9`, euler, 16 fps, `--vae-tiling --params-backend disk --attn-type flash --disable-prefetch --max-vram 5`. Son iki ayar olmadan program çöküyor.
3. İkinci bölüm birincinin son karesinden başlar; toplam 81 kare.
4. Önce 81 kare Real-ESRGAN x4plus ile büyütülür, 1080x1872'ye indirilir; sonra RIFE v4.6 ile 163 kareye çıkarılır (%75 hız, 24 fps, 6,8 sn).
   RIFE işlemcide (`-g -1`) görüntüyü bozar; yalnızca ekran kartında çalışır.
5. Remotion yer adı, yıl, ortam sesi, müzik ve anlatımla sahneleri birleştirir.

Varsayılan tempo %75 (kullanıcı seçti). Gizli çekim bundan hızlı olmaz; Olaya tanıklık yalnızca doruk sahnesinde hızlanır.

## Taslak kuralları
- Büyük olay bir insanın yüzü ve tepkisiyle anlatılır; küçük ve net hareket istenir.
- Görüntü tarifinde gülle ve patlama yazılmaz: model füze ve modern bomba çiziyor.
- Sahne sonları, kişiler ve çekim açıları birbirini tekrar etmez. Konu elverdikçe kadın ve çocuk da yer alır; her sahne kameraya bakan sakallı bir erkekle bitmez.
- Kesin bilinmeyen tarih "civarı" diye yazılır.

## Denetim
Resimde ve klipte ret sebepleri: dizilmiş insanlar, plastik cilt, bozulan yüz, mavi duman, çağa uymayan eşya veya giysi, ters giden ya da hiç görünmeyen olay, erken kameraya bakış.
Mavi duman ve çağ hatası başlangıç resminde yakalanır; hareket adımında düzelmiyor.
Yüzler klibin yalnızca başında değil, tamamında denetlenir.

## Hatalar
- Model veya araç dosyası eksikse sayfa hangi kurulumun gerektiğini söyler, üretim başlamaz.
- Büyütme veya ara kare başarısızsa sahne hata verir; düşük kaliteli hâli sessizce kullanılmaz.

## Kurulum
`scripts/setup-resim.js` listesine üç model dosyası ile Real-ESRGAN ve RIFE araçları sha256 değerleriyle eklenir.

## Test
Türlerin taslak kuralları, onaysız üretimin reddi, komut ayarları, iki bölümün birleşmesi, kare sayıları, iptal/devam, eksik dosya uyarısı, tr/en metin eşitliği ve Gerçekçi Video'nun aynı kaldığı test edilir. Sonunda gerçek bir video üretilip bütün sahnelerine bakılır.

## Yapana bırakılan
Dosya bölünmesi, soru ekranının yerleşimi, taslağın saklanma biçimi, türlerin ekrandaki sırası.
