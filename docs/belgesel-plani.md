# Format profili: referans videonun tarzını alıp her konuya göre yeniden kurmak

Kaynak: kullanıcının eklediği referans video ("Türkiye Tarihindeki En Büyük Soygunlar! Hâlâ Bulunamadılar..",
12 dk 52 sn), 2026-12-18 incelemesi.

**Amaç:** Referansın kendisini değil, **anlatım tarzını** almak. Aynı formül (kanca, sunucu, numaralı dosyalar,
grafik dili, tempo) her konuda o konuya uygun görünüm, sunucu, mekân ve grafiklerle yeniden kurulur.
Soygun konusu noir bir dedektif ofisinde geçer; "Uzayın çözülemeyen gizemleri" gözlemevinde, kozmik renklerle;
"Osmanlı'nın unutulan icatları" arşiv/parşömen görünümünde, kütüphanede.

Kararlar (kullanıcı): karma görsel (2B grafikler + kısa 3B çekimler), 3-5 dk ile başla, kendi sabit sunucu karakterimiz.
Referansın logosu, karakteri ve birebir tasarımı kopyalanmaz.

---

## Referanstan çıkarılan formül

**Yapı (konudan bağımsız):**
1. Kanca: karanlık açılış, merak sorusu (ilk 10-20 sn).
2. Sunucu açılışı: konuyu ve kaç "dosya" olduğunu söyler.
3. Dosya tanıtımı: numaralı kartlar (her biri tek simgeyle).
4. Her dosya: bağlam (tarih + yer altyazısı) → olay → dönüm noktası (sayı/şaşırtıcı bilgi) → sonuç / açık soru.
5. Dosya arası: sunucu kısa geçiş cümlesi.
6. Kapanış: kartlar yeniden, ortak tema (tek kelimelik ders, ör. "GÜVEN"), izleyiciye soru.

**Tempo:** ~6-8 sn/çekim (açılış daha hızlı); bir dosya 30-90 sn.

**Grafik dili (konudan bağımsız işlev → konuya göre görünüm):**
| İşlev | Referanstaki hâli | Başka konuda örnek |
|---|---|---|
| Yer / yolculuk | rota çizgili harita | uzay aracının yörüngesi, göç yolu |
| İki değer kıyası | terazi (30 KG ↔ 144 MİLYON TL) | Dünya ↔ Jüpiter boyutu |
| Zaman | takvim yaprakları, "65 YIL" | ışık yılı, yüzyıllar |
| Belge / karar | iade talebi + "RET" damgası | patent belgesi + "ONAYLANDI" |
| Kişiler | "8 GÖZALTI" panosu | "5 BİLİM İNSANI" panosu |
| Kanıt / kayıt | güvenlik kamerası görüntüsü | teleskop görüntüsü, arşiv filmi |
| Tutar / sayı | ekrana yazılan tutar | sayaç (mevcut, birimli) |

**Ses:** tek anlatıcı/sunucu, ciddi-gizemli ton, alt müzik, daktilo/klik efektleri.

---

## Aşama 1: Format profili (veri) — BİTTİ (2026-12-19)

- Görünüşten bağımsız **anlatım şablonu**: `formats/*.json` (schema `narrative-template/1`), `src/templates.js`
  (yükleme, doğrulama, süreye göre dosya sayısı, senarist istemi). "klasik" = şablonsuz eski yol.
- İlk şablon: `formats/dosya-belgeseli.json` (yukarıdaki formül, içerik kuralları dahil).
- Sihirbaz: Video formatı adımında "Anlatım şablonu" (Klasik eğitici / Dosya belgeseli); `design.template`.
- Senarist (ve senaristsiz tek aşamalı yol) şablonu istemine alır; konuyu N dosyaya böler.
- Deneme: "Uzayın çözülemeyen gizemleri" (60 sn, yatay) → kanca, sunucu açılışı, 3 dosya (Wow! sinyali 1977,
  Kuğu'daki kararan yıldız 2015, Oumuamua 2017), geçişler, ortak ders "sabır", soru. `out/admin/e6e5827be265`.
- Süre 3-5 dk açılması Aşama 6'ya bırakıldı (bölüm bölüm üretim olmadan uzun video güvenilir değil).
- Görünüm henüz klasik 2B (tema paketleri Aşama 3, sunucu Aşama 5).

## Aşama 2: Claude uyarlama — BİTTİ (2026-12-19)

- Senarist şablonla birlikte `adaptation` yazar: görünüm paketi (noir/arsiv/kozmik/laboratuvar/doga), sunucunun
  kıyafeti ve seti, dosyalar (başlık, tarih, yer, simge), tek kelimelik ortak ders.
- Her sahne: `segment` (kanca/sunucu_acilis/dosya/gecis/kapanis), `dossier`, `caption` (tarih+yer), `graphic`
  (yer_rota, kiyas, zaman, belge, kisiler, kayit, tutar, dosya_kartlari). `src/templates.js` temizler; geçersiz olan atılır.
- Alanlar editör, son okuma, teknik plan ve revizyon boyunca korunur; `script.adaptation` videoda saklanır.
- Panel: mekân onayında "Konuya uyarlama" kartı.
- Dayanıklılık: NVIDIA yanıt vermezse planlama Claude Code (abonelik, Sonnet) ile sürer; NVIDIA 10 dk atlanır.
- Deneme: "Tarihin hâlâ bulunamayan kayıp hazineleri" → arşiv görünümü, 3 dosya (Kral John'un kervanı 1216,
  Flor de la Mar 1511, Kehribar Oda 1941), ders "ZAMAN"; `out/admin/c2e5c7d2555b`, kalite ok.
- Çizim henüz yok: grafikler ve tema paketleri Aşama 3-4'te ekrana gelecek.

## Aşama 3: Tema paketleri — BİTTİ (2026-12-19)

- `remotion/theme.js` PACKS: noir, arsiv, kozmik, laboratuvar, doga. Her paket: palet (kıyafet, altyazı plakası),
  ışık (gren, vinyet, karartma), tam ekran renk derecelendirmesi (`grade`) ve doku (`Atmosphere/PackTexture`:
  kâğıt lekesi, yanıp sönen yıldızlar, ızgara, güneş ışığı).
- `design.pack`: sunucu senaristin `adaptation.theme` seçimini tasarıma yazar (kullanıcı başka paket seçtiyse o kalır).
  Paket yoksa eski görünüm aynen kalır.
- Kontrol: kayıp hazineler videosundan 2 kare × 6 görünüm karşılaştırıldı; paketler ilk bakışta ayırt ediliyor.
- Eksik: mekân çizimleri paketten bağımsız (yalnız derecelendirme ile renklenir); konuya özel set/kıyafet Aşama 5.

## Aşama 4: Grafik ekranlar — orta

Sahne türü `kind: 'graphic'`: harita/rota, kıyas (terazi ya da yan yana), zaman (takvim/sayaç), belge + damga,
kişi panosu (isimsiz silüetler), kayıt çerçevesi, dosya kartları. Hepsi tema paketine göre çizilir.
Harita verisi kamuya açık (Natural Earth), sade SVG.
Test: alan doğrulama + her grafik için kontrol karesi.

## Aşama 5: Sabit sunucu — orta

Tek karakter, kendi tasarımımız; kostüm ve set tema paketine göre değişir (aynı yüz, farklı ortam).
Açılış, dosya arası geçiş ve kapanış sahneleri; sabit ses (ElevenLabs), mevcut ağız hareketi.

## Aşama 6: Uzun format (3-5 dk) — zor

1. Süre 180 / 300 sn (sihirbaz, toplu üretim, seri).
2. Claude önce dosya planını, sonra her dosyayı ayrı yazar; editör ve son okuma dosya dosya.
3. Bölüm bölüm render + ffmpeg ile birleştirme (bellek sınırlı); başarısız bölüm yalnız yeniden.
4. Seslendirme bölüm bölüm, önbellekli; ElevenLabs kota tahmini panelde.
5. Yayın paketi: dosya başlıkları = YouTube bölüm zaman damgaları.

## Aşama 7: Kısa low-poly 3B çekimler — en zor

Mevcut Blender yolunda tema paketine uygun ışık ve set (banka içi, gece sokağı, gözlemevi, kütüphane...);
her videoda yalnız 3-6 önemli an, 3-6 sn; önbelleklenir. Gerisi 2B.

## Aşama 8: Başka referanslardan format çıkarma — BİTTİ (2026-12-23)

"Videodan Üret" ekranı (`src/referenceVideo.js`, `scripts/reference_analyze.py`, `src/transcribe.js`):
- Ölçüm (kesimler, açılış temposu, ses, duraklar) + yerel konuşma tanıma + Claude Code ile kare/metin yorumu.
- Çıktı: izleyiciyi tutan nedenler raporu, senarist şablonu (`vid-…`, `data/references/`) ve stil profili.
- Şablona iki yeni alan: `retention` (uygulanacak teknikler) ve `avoid` (referansa özgü, yasak ögeler).
- Kopya denetimi: `src/originality.js` (6 kelimelik birebir örtüşme → yeniden yazım → yine varsa üretim durur).
- 2B/3B motor referansın türüne göre seçili gelir.

---

## İçerik kuralları (gerçek olaylar)

- Yalnızca kamuya açık, doğrulanabilir bilgiler; emin olunmayan ayrıntı genel ifadeyle.
- Mahkûm olmamış kişiler suçlu gibi anlatılmaz; özel kişilerin adı verilmez (panoda isimsiz silüetler).
- Senarist istemine bu kurallar eklenir; son okuma "iddia / kanıt" ayrımını da denetler.
