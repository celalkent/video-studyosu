# Yayın kontrol listesi

Her yayından (GitHub'a yükleme, başkasıyla paylaşma) önce sırayla işaretleyin.

## Testler
- [x] `npm test` hepsi geçiyor (14.12.2026: 83/83, ağ kullanmaz)
- [x] `npm run build` hatasız (yeni stüdyo arayüzü, `web/dist`)
- [x] Panel açıkken `npm run studio-ui-check -- <url> <kullanıcı> <şifre> --real`: 14/14 (gerçek 15 sn video + storyboard ile v2, 14.12.2026)
- [x] `npm run test:live` (gerçek Edge, internet gerekir): 3 geçti, ücretli sağlayıcılar anahtarsız atlandı
- [ ] Panel açıkken `npm run ui-check`, `npm run audio-check`, `npm run studio-check`
- [ ] Panel açıkken `node scripts/e2e-check.js`, `npm run design-check`, `npm run plan-check` (gerçek NVIDIA anahtarıyla; bu sürümde çalıştırılmadı)
- [ ] Ücretli sağlayıcılar (ElevenLabs, Azure, Google) gerçek anahtarla bir kez denendi (yalnızca kullanılacaksa)

## Güvenlik
- [x] Kodda anahtar izi yok: `nvapi-`, `sk-`, `sk_`, `AIza`, `API_KEY=<değer>` araması temiz (yalnızca README'de örnek ve testlerde kontrol desenleri var)
- [x] `.env.example` dosyasında hiçbir değer dolu değil
- [x] `.gitignore`: `.env`, `node_modules/`, `out/`, `cache/`, `data/`, `style_profiles/`
- [x] Günlüklere anahtar yazılmıyor (sağlayıcı hataları kodla bildiriliyor; API testinde yanıtlarda anahtar olmadığı denetleniyor)
- [ ] `git status` çıktısında `.env`, `out`, `cache`, `data`, `style_profiles` **yok** (ilk commit'ten önce bakın)
- [ ] Daha önce paylaşılmış bir anahtar varsa build.nvidia.com'dan yenileyin

## Belgeler ve lisanslar
- [x] `README.md` (Türkçe) güncel: kurulum, `.env` tablosu, sağlayıcılar, Remotion lisansı, Stil Stüdyosu uyarısı, sorun giderme
- [ ] `docs/ekran-goruntusu.png` ekran görüntüsü eklendi (README'de yer tutucu var)
- [x] `LICENSE` (MIT)
- [x] `THIRD_PARTY.md` bağımlılık lisansları (13.12.2026)
- [ ] Remotion lisansı: kullanan kişi/kurum 3 çalışandan büyükse Company License alındı
- [ ] `assets/sfx/` içinde yalnızca kendi indirdiğiniz Pixabay dosyaları var; depoya eklenmiyor

## Ayarlar (14.12.2026)
- [x] Ayarlar → Yapay zekâ modeli: model, API anahtarı (maskeli), API adresi, görsel model, düşünme modu; kaydedince `.env` güncellenir, yeniden başlatma gerekmez; yalnızca yönetici değiştirebilir
- [x] `tests/settings.test.js` (6 test, gerçek `.env`'e dokunmaz) ve gerçek tarayıcıda deneme: bağlantı testi gerçek anahtarla 2,2 sn'de yanıt aldı

## Ölçülmüş stil profilleri (14.12.2026)
- [x] V1/V2/V3 `style_profiles/` altında ayrı dosyalar; şema her dosyada ayrı doğrulanır; Stil adımında ayrı kartlar, konuya göre öneri üstte; profil seçilmeden video oluşturulmaz; `motion_mean` → kamera hız katsayısı (0,02-0,06); `hard_cut_spikes` → sahne sayısı hedefi (`tests/reference-profiles.test.js`, 10 test)
- [x] `reference_seconds` gerçek değerler (28,1 / 87,1 / 26,1) ve `cuts_per_10s` (6,4 / 4,4 / 9,6); sahne sayısı `cuts_per_10s`'ten (`hard_cut_spikes` kullanılmıyor)
- [x] Zemin katmanı (`palette_base`), katman sırası zemin → mekân → ton → vinyet → grain → altyazı; V3 parlaklığı render öncesi ölçülerek `lum_mean` ± 0,05'e getiriliyor (`tests/base-layer.test.js`)
- [x] Seslendirme süre denetimi (`src/narrationFit.js`): hedef kelime süre × 2,5 × 0,9; sığmazsa iş durur, süre uzatılmaz
- [x] Mekân sayısı süreye göre (15→2 … 60→5), 3 yeniden istek, sonra kodla dağıtım; mekân sayısı panelde
- [ ] Üç profil de 3 sn sahne alt sınırına dayanıyor (sahne sayıları aynı); profiller arası fark istenirse sınır ya da formül gözden geçirilmeli
- [ ] V3 parlaklık hedefi tutuyor ama açık renkli mekân çizimleri karartılınca 'neon' görünüm oluşmuyor; mekân çizimine koyu/neon varyant eklenmeli
- [ ] Eski panelde (`/klasik/`) konuya göre öneri yok; profiller listeleniyor ve profil zorunlu

## Uçtan uca örnek video
- [x] Yeni stüdyodan 15 sn video üretildi ve storyboard sırası değiştirilerek v2 oluşturuldu (14.12.2026)
- [ ] Klasik panelden 15 sn'lik bir video üretildi (Edge sesiyle): ses kesintisiz, altyazı sesle aynı anda, süre 15 sn ±%10
- [ ] Aynı videoda bir değişiklik istendi: v2 oluştu, v1 duruyor, kartta "kaç sahne değişti" notu doğru
- [ ] "v1 sürümüne dön" denendi: v3 oluştu, v1 ile aynı
- [ ] Yatay format ve Sinematik stil bir kez denendi
- [ ] Stil Stüdyosu'nda kısa bir video analiz edildi, profil seçilerek video üretildi

## Bilinen açık işler
- [ ] Karakter onay akışı yok: karakter değişince yalnızca uyarı gösteriliyor
- [ ] Varsayılan NVIDIA modeli (`nemotron-3.5-bolt-e4b`) zaman zaman yanıt vermiyor; `.env` içinde `nemotron-3.5-lightning-30b-a3b` kullanılıyor. Model artık **Ayarlar → Yapay zekâ modeli** bölümünden değiştirilebiliyor.
- [x] Senaryo dayanıklılığı (14.12.2026): bozuk JSON (sondaki virgül, unutulmuş/fazla parantez, yorum) onarılıyor; mekânda ışık/zaman eksikse ve `seconds` geçersizse varsayılan kullanılıyor; yuvarlama yüzünden yanlış "süreye sığmıyor" reddi giderildi
- [ ] 15 sn'lik (3 sahneli) videolarda model bazen 3 farklı mekân kuralını tutturamıyor; onarımdan sonra da kalırsa video düşüyor (gerçek denemede 4'te 1). Seçenekler: kısa videoda en az 2 mekân yeterli saymak ya da oluşturma deneme sayısını 3'e çıkarmak
- [ ] Süre taşması yalnızca kısmen giderildi: İngilizce piramit videosu 30,0 sn çıktı, ama 14.12.2026 Türkçe "Kalbimiz nasıl çalışır?" (15 sn, V3) seslendirmesi %45 uzun geldi; anlatım %25 hızlandırılıp video 17,5 sn oldu (kullanıcıya uyarı gösteriliyor). Türkçe kelime/sn hedefi düşürülmeli → 14.12.2026: hedef 2,25 kelime/sn ve süre denetimi eklendi, gerçek LLM+TTS ile yeniden denenmeli
- [ ] Remotion'ın ffmpeg'inde `select`/`ebur128` yok; Stil Stüdyosu bu ölçümleri Python'la yapıyor (tam ffmpeg kurulursa ffmpeg'in kendi filtreleri kullanılır)
