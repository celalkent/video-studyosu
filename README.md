# Video Stüdyosu

Konuyu yazın, kitleyi ve süreyi seçin; panel sizin için **seslendirmeli, altyazılı, hareketli, eğitici bir kısa video** hazırlasın. Videoyu indirebilir, beğenmediğiniz yeri yazarak yeni bir sürüm isteyebilir, istediğinizde eski sürüme dönebilirsiniz.

![Panel ekran görüntüsü](docs/ekran-goruntusu.png)

- Varsayılan olarak **ücretsiz** araçlarla çalışır: NVIDIA'nın ücretsiz yapay zekâ katmanı, Remotion ve ücretsiz Edge seslendirmesi. Ücretli ses servisleri (ElevenLabs, Azure, Google) yalnızca siz seçerseniz kullanılır.
- Videolar MP4, 30 kare/sn: **dikey 1080x1920** ya da **yatay 1920x1080**. Anlatım tek parça ses dosyasıdır, altyazı kelime kelime ilerler; ayrıca `.srt` altyazı dosyası üretilir.
- Karakterler ve arka planlar bu projeye özgüdür, kodla çizilir; fotoğraf veya telifli görsel kullanılmaz.

---

## 1. Kurulum

### Windows: tek tıkla

**[Kurulum sayfasını açın](https://celalkent.github.io/video-studyosu/)**, `VideoStudyosuKur.bat` dosyasını indirip çift tıklayın. Resimli anlatım, alınacak anahtarların bağlantıları ve sorun çözümleri o sayfadadır.

- Node.js, Python, paketler ve video motoru `C:\VideoStudyosu` klasörüne kurulur; yönetici izni gerekmez (yalnız Microsoft Visual C++ eksikse sorulur). Bilgisayardaki başka kurulumlara dokunulmaz.
- Masaüstü kısayolu `VideoStudyosu.exe`'yi açar: siyah pencere yoktur, panel Edge'in adres çubuğu olmayan penceresinde açılır, program saatin yanındaki simgede çalışır (sağ tık: Aç, Yama Notları, Programı Kapat). Kaynağı `scripts/tepsi/VideoStudyosu.cs`; kurulum onu Windows'un hazır derleyicisiyle oluşturur, oluşturamazsa kısayol pencereli `Baslat.bat`'ı açar. Sunucunun yazdıkları `data/gunluk.txt` dosyasına gider.
- Panel yalnız bu bilgisayardan açılır (`HOST=127.0.0.1`). Giriş bilgileri `Giris-Bilgileri.txt` dosyasına yazılır.
- Yeni sürüm çıkınca menüde **Yeni sürüm var** düğmesi görünür; **Güncelle**'ye basmak yeter. Eski sürümün dosyaları silinir; videolar, ayarlar, şifre ve kullanıcının eklediği dosyalar kalır. `VideoStudyosuKur.bat` dosyasına yeniden çift tıklamak da günceller.
- Yeni sürüm yayımlamak: `yamalar.json` dosyasının başına yeni sürümün notlarını iki dilde ekleyin (Yama Notları sayfası bunu gösterir), `surum.json` içindeki numarayı aynı yapın, kısa özetini yazın ve `main` dalına gönderin. Numara büyümeden kimseye bildirim gitmez.
- Kurulum ve güncelleme ilerleme çubuklu bir pencerede yürür (aynı programın `--kur` kipi; `VideoStudyosuKur.bat`'ı gizli çalıştırır, günlüğü `%TEMP%\VideoStudyosu-kurulum.txt`). Pencere açılamazsa kurulum siyah pencerede sürer.
- **Ek Özellikler** sayfası (`src/ekOzellikler.js`; yedeği `EkOzellikler.bat`): Claude bağlantısı, konuşma tanıma, yapay zekâ ile görüntü üretimi ve ElevenLabs (hepsi isteğe bağlı).

### Elle kurulum (Windows, Mac, Linux)

### Adım 1 — Node.js'i kurun
1. https://nodejs.org adresine gidin.
2. **"LTS"** yazan yeşil düğmeye basıp indirin ve kurun (hep "İleri / Next" diyerek).
3. Kurulduğunu kontrol etmek için bir komut penceresi açın:
   - **Windows:** Başlat menüsüne `cmd` yazıp Enter'a basın.
   - **Mac:** Spotlight'a `Terminal` yazıp Enter'a basın.
4. Şunu yazıp Enter'a basın: `node -v` → `v20...` veya daha yüksek bir sayı görmelisiniz.

### Adım 2 — Proje klasörüne geçin
Komut penceresinde proje klasörüne gidin. Örnek (Windows):
```
cd D:\video-uretme
```
> İpucu: Windows'ta klasörü Dosya Gezgini'nde açıp adres çubuğuna `cmd` yazarak doğrudan orada komut penceresi açabilirsiniz.

### Adım 3 — Gerekli paketleri yükleyin
```
npm install
```
Bu birkaç dakika sürebilir. Sonunda hata yazmıyorsa tamamdır.

Ardından yeni stüdyo arayüzünü derleyin (bir kez; arayüz kodu değişince yeniden):
```
npm run build
```
Derlenmiş arayüz `web/dist/` klasörüne yazılır. Bu adımı atlarsanız panel otomatik olarak klasik arayüzle açılır.

> **ffmpeg ayrıca kurmanız gerekmez.** `npm install` ile gelen video motoru (Remotion) kendi `ffmpeg` ve `ffprobe` dosyalarını getirir; panel sesleri birleştirmek ve süre ölçmek için bunları kullanır. Stil Stüdyosu'nda sahne algılama ve ses yüksekliği için ffmpeg'in kendi filtrelerini kullanmak isterseniz tam bir ffmpeg kurun (Windows: https://www.gyan.dev/ffmpeg/builds/ → "release essentials", klasöre açın; Mac: `brew install ffmpeg`) ve yollarını `.env` dosyasındaki `FFMPEG_PATH` ve `FFPROBE_PATH` satırlarına yazın.

### Adım 3b — Python ve ses paketi
Ücretsiz seslendirme ve Stil Stüdyosu Python 3 ister.
1. https://www.python.org/downloads/ adresinden Python 3'ü kurun. Kurulumda **"Add Python to PATH"** kutusunu işaretleyin.
2. Komut penceresinde:
   ```
   pip install edge-tts numpy pillow scipy
   ```
   `edge-tts` seslendirme içindir; `numpy`, `pillow`, `scipy` Stil Stüdyosu ölçümleri içindir.

### Adım 4 — Ücretsiz NVIDIA anahtarını alın
1. https://build.nvidia.com adresine gidip ücretsiz hesap açın / giriş yapın.
2. Herhangi bir model sayfasında **"Get API Key"** düğmesine basın.
3. `nvapi-` ile başlayan uzun metni kopyalayın. **Bu anahtarı kimseyle paylaşmayın.**

### Adım 5 — `.env` dosyasını doldurun
1. Proje klasöründeki **`.env.example`** dosyasının bir kopyasını oluşturun ve adını **`.env`** yapın.
2. `.env` dosyasını Not Defteri (Mac'te TextEdit) ile açın ve doldurun:

| Satır | Ne yazılacak |
|---|---|
| `NVIDIA_API_KEY=` | Adım 4'te kopyaladığınız anahtar |
| `ADMIN_USER=` | Giriş için kullanıcı adı, ör. `admin` |
| `ADMIN_PASSWORD=` | Giriş şifresi (en az 8 karakter) |
| `SESSION_SECRET=` | Uzun, rastgele bir metin (klavyeye rastgele 40+ karakter yazabilirsiniz) |

Diğer bütün satırlar **boş bırakılabilir**; boş satır, aşağıdaki tablodaki varsayılan değer demektir. `.env.example` dosyasında hiçbir değer dolu değildir. Anahtar ve şifreler **yalnızca `.env`** dosyasında durur; kodda, günlüklerde ve panelde görünmez.

> Windows'ta dosya adının `.env.txt` olmadığından emin olun (bkz. Sık hatalar).

> **Panelden değiştirmek:** Model, API anahtarı, API adresi, görsel model ve düşünme modu **Ayarlar → Yapay zekâ modeli** bölümünden de girilebilir (yalnızca yönetici, yani `ADMIN_USER`). **Kaydet**'e basınca değerler `.env` dosyasındaki ilgili satırlara yazılır (yorumlar ve diğer satırlar korunur) ve yeni videolarda hemen kullanılır; paneli yeniden başlatmak gerekmez. Anahtar panelde hiçbir zaman açıkça gösterilmez, yalnızca son 4 karakteri görünür. **Bağlantıyı test et** düğmesi kaydetmeden önce modeli ve anahtarı dener.

#### `.env` ayarlarının tamamı

| Ayar | Varsayılan (boşsa) | Ne işe yarar |
|---|---|---|
| `NVIDIA_API_KEY` | — (zorunlu) | Senaryo için NVIDIA anahtarı (build.nvidia.com) |
| `NVIDIA_MODEL` | `nvidia/nemotron-3.5-lightning-30b-a3b` | Sahneleri planlayan hızlı model. Yanıt vermezse kendiliğinden yedeğe geçilir |
| `NVIDIA_BASE_URL` | `https://integrate.api.nvidia.com/v1` | OpenAI uyumlu başka bir servis kullanılacaksa adresi |
| `NVIDIA_THINKING` | `false` | Modelin "düşünme" modu (yavaşlatır) |
| `ADMIN_USER`, `ADMIN_PASSWORD` | — | İlk kullanıcı (yalnızca ilk açılışta oluşturulur) |
| `SESSION_SECRET` | geçici rastgele | Oturum çerezlerini imzalar; boşsa yeniden başlatınca oturumlar kapanır |
| `PORT` | `3100` | Panel adresi: http://localhost:3100 |
| `HOST` | ağdaki herkes | `127.0.0.1` yazılırsa panele yalnız bu bilgisayardan girilir (tek tık kurulum böyle ayarlar) |
| `COOKIE_SECURE` | `false` | İnternete HTTPS ile açarken `true` |
| `RENDER_GL` | otomatik | Ekran kartı sorunu varsa `swangle` |
| `TTS_PROVIDER` | `edge` | `edge`, `elevenlabs`, `azure`, `google`, `piper` |
| `VOICE_CHILD`, `VOICE_TEEN`, `VOICE_ADULT`, `VOICE_ALL` | Emel / Ahmet | Kitleye göre anlatıcı sesi |
| `VOICE_FEMALE`, `VOICE_MALE` | Emel / Ahmet | "Kadın ses / erkek ses" komutlarının sesi |
| `TTS_RATE` | `+0%` | Temel konuşma hızı |
| `PYTHON_PATH` | `python` (Windows), `python3` | Edge seslendirmesi ve Stil Stüdyosu için Python |
| `EDGE_TTS_BIN` | — | Yalnızca `npm run voices` için edge-tts komutunun yolu |
| `AUDIO_CACHE_DIR` | `cache/audio/` | Ses önbelleği |
| `SFX_DIR` | `assets/sfx/` | Ses efektleri klasörü |
| `SFX_PYTHON` | `py` (Windows) / `python3` | Sentetik ses efektlerini üreten Python komutu |
| `ELEVENLABS_API_KEY`, `ELEVENLABS_MODEL`, `ELEVENLABS_PLAN` | —, `eleven_multilingual_v2`, `free` | ElevenLabs (ücretli) |
| `AZURE_SPEECH_KEY`, `AZURE_SPEECH_REGION` | — | Azure AI Speech (ücretli) |
| `GOOGLE_APPLICATION_CREDENTIALS` | — | Google TTS hizmet hesabı JSON dosyasının **yolu** (ücretli) |
| `PIPER_BIN`, `PIPER_MODEL`, `PIPER_VOICES_DIR` | `tools/piper-bin`, —, `models/piper` | Piper (çevrimdışı): program, Türkçe model, ek modeller klasörü |
| `EN_VOICE_CHILD`, `EN_VOICE_TEEN`, `EN_VOICE_ADULT`, `EN_VOICE_ALL`, `EN_VOICE_FEMALE`, `EN_VOICE_MALE` | Jenny / Guy / Andrew / Ana (Edge), Bryce (Piper) | İngilizce videoların anlatıcı sesi |
| `VISION_MODEL` | — | Stil Stüdyosu görsel modeli; boşsa yalnızca ölçüm |
| `STYLE_LINK_HOSTS` | `youtube.com,youtu.be,instagram.com` | Link eklemede izin verilen alan adları |
| `INSTAGRAM_OEMBED_TOKEN` | — | Instagram başlık bilgisi için (isteğe bağlı) |
| `STYLE_MAX_MB` | `200` | Stil Stüdyosu yükleme sınırı |
| `REFERENCE_MAX_MB` | `500` | Videodan Üret yükleme sınırı |
| `WHISPER_BIN`, `WHISPER_MODEL` | `tools/whisper-bin`, `models/whisper` | Konuşma tanıma programı ve modeli |
| `STYLE_PROFILES_DIR` | `style_profiles/` | Stil profilleri klasörü |
| `FFMPEG_PATH`, `FFPROBE_PATH` | Remotion'ınki | Tam ffmpeg kuruluysa yolları |
| `REVISION_LIMIT` | `10` | Video başına en fazla değişiklik isteği |

---

## Otomatik Yayın (YouTube ve Instagram)

**Otomatik Yayın** sayfasında hesaplar bir kez bağlanır ([YouTube adımları](https://celalkent.github.io/video-studyosu/#youtube), [Instagram adımları](https://celalkent.github.io/video-studyosu/#instagram)). Sonra:

- Her videonun sayfasında **Yayınla** düğmesi vardır: hemen ya da seçilen tarihte gönderir. Başlık, açıklama ve etiketler yayın paketinden alınır.
- **Otomatik gönderim** açılırsa yeni biten videolar her gün seçilen saatlere sırayla yerleşir. Varsayılan olarak her video onay bekler.
- Yayın saatinde bilgisayar ve panel açık olmalıdır; kaçan video panel açılınca gider. Yarıda kesilen YouTube yüklemesi kaldığı yerden sürer. Yayına çıkıp çıkmadığı belli olmayan gönderi kendiliğinden yinelenmez.
- Hesap anahtarları yalnız `data/social/` klasöründe durur ve panele gönderilmez.

## Senaryoyu yazan yapay zekâ

**Ayarlar → Yapay zekâ modeli → Senaryoyu kim yazsın?** Otomatik seçenekte Claude bağlıysa Claude, değilse en iyi ücretsiz model yazar. Ücretsiz modeller uygulamanın kendi istemiyle 4 konuda denendi, metinler hangi modelden geldiği gizlenerek Claude'a puanlatıldı (1 Ocak 2027, 10 üzerinden):

| Model | Dil | Hikâye | Doğruluk | Süre |
|---|---|---|---|---|
| Inkling 2 Small (en iyi ücretsiz) | 8,0 | 8,4 | 8,1 | 33-104 sn |
| Nemotron 3 Ultra (hızlı ücretsiz) | 5,6 | 5,8 | 4,3 | 2-10 sn |
| Nemotron 3.5 Super (4 konunun 2'si) | 5,3 | 6,0 | 6,3 | |
| Qwen4 35B | 5,6 | 5,4 | 3,8 | 68-135 sn |

Kimi K3.1 Pro, GLM 5.3 Flash, MiniMax M3.1 Flash ve Step 5 ücretsiz uçta yanıt vermedi.

## 2. Her kullanımda

1. Komut penceresinde proje klasörüne geçin ve şunu yazın:
   ```
   npm start
   ```
2. `Panel hazır: http://localhost:3100` yazısını görünce tarayıcınızda şu adresi açın:
   **http://localhost:3100**
3. `.env` dosyasına yazdığınız kullanıcı adı ve şifreyle giriş yapın.
4. Paneli kapatmak için komut penceresinde **Ctrl + C** tuşlarına basın.

> İlk açılışta video motoru için ücretsiz bir tarayıcı bileşeni (~130 MB) otomatik indirilir. Bu sadece bir kez olur.

### Video Stüdyosu (yeni arayüz)
Solda koyu yeşil menü, sağda açık renkli çalışma alanı. Menü: **Yeni Video, Videolarım, Taslaklar, Stil Stüdyosu, Ses Stüdyosu, Medya Kütüphanesi, Ayarlar**. Menünün altındaki düğmeyle menü yalnızca simgelere daraltılır; telefonda sol üstteki ☰ ile çekmece olarak açılır. Üretim sürerken menüde küçük bir ilerleme kartı görünür.

**Yeni Video (7 adım):** üstte adım göstergesi, altta yapışkan *Geri / Devam* çubuğu (Ctrl+Enter ile ilerlenir), geniş ekranda sağda canlı "Seçimleriniz" özeti. Bir adım geçerli değilse ilerlenmez ve nedeni yazılır. Seçimler tarayıcıda saklanır; sayfayı kapatıp açtığınızda kaldığınız yerden devam edersiniz.
1. **Konu** — en fazla 300 karakter; *AI ile geliştir* (anlatılacak noktaları yazar), *Konu öner* (yapay zekâdan 6 konu), hazır konu kartları, örnek istemler ve son konularınız.
2. **Hedef kitle** — kitle, odak (eğitim, eğlence, motivasyon…), seviye (başlangıç/orta/ileri) ve amaç (anlat, karşılaştır, adım adım…). Seviye ve amaç senaryo talimatına eklenir.
3. **Stil profili (zorunlu)** — Video bir stil profiliyle oluşturulur; profil seçilmeden bir sonraki adıma geçilemez (sunucu da profilsiz isteği reddeder). En üstte üç **ölçülmüş referans profil** (V1 El yakın kesit, V2 Hikâye diyalog, V3 Medikal neon piksel) ayrı kartlar hâlinde durur; konuya uygun olan **Önerilen** rozetiyle başa alınır (bilim anlatımı → V1, vücut/sağlık → V3, hikâye → V2). Ardından Minimal ve Sinematik (yerleşik profiller; görselleri video motorunun gerçek çıktısıdır, `npm run previews`) ve Stil Stüdyosu'ndaki profilleriniz gelir. Ayrıntılar: *Ölçülmüş referans profiller*.
4. **Format** — 9:16 dikey, 16:9 yatay, **1:1 kare (yeni)**.
5. **Süre** — 15/30/45/60 sn; tahmini sahne sayısı ve kelime aralığı gösterilir.
6. **Ses stüdyosu** — seslendirme açık/kapalı, sağlayıcı, anlatıcı karakteri, kadın/erkek, konuşma hızı (0,8×–1,2×) ve efektler. Her karakterin ▶ düğmesiyle seçtiğiniz sağlayıcı ve hızda **gerçek bir örnek** dinlenir.
7. **Oluştur** — tüm seçimlerin özeti (her satırda *Düzenle*) ve büyük **Videoyu oluştur** düğmesi. Hata olursa seçimler Taslaklar'a "Başarısız" olarak kaydedilir.

**Üretim ekranı:** sunucudaki gerçek aşamalar gösterilir (senaryo → seslendirme → efektler → sırada → render %). Yüzde yalnızca render sırasında gerçek değerdir; öncesinde belirsiz çubuk döner. Video hazır olmadan önizleme alanı "Önizleme video hazır olunca görünür" yazan boş bir alandır; sahte video gösterilmez.

**Video çalışma alanı (Videolarım → bir video):**
- **Oynatıcı:** oynat/durdur, zaman, ses düzeyi, sessiz, altyazı önizlemesi (aktif kelime vurgulu), tam ekran; kutu videonun formatına göre şekillenir. Altında sahne küçük resimli **zaman çizelgesi** (sahne sınırları ve geçişler; tıklayarak/ok tuşlarıyla gezinilir).
- **Storyboard:** her sahne bir kart: numara, gerçek kare görseli, açıklama, anlatım, süre, görsel yönergesi (kamera hareketi, poz). Kartlar tutamaçtan **sürüklenerek** (klavyede Boşluk + oklar) sıralanır. *Düzenle* sağdan bir panel açar: anlatım metni, açıklama, kamera hareketi, poz ve yalnızca o sahne için **yapay zekâyla yeniden yaz** (öneri, siz *Kullan* demeden uygulanmaz). Sahne eklenebilir/silinebilir. Değişiklikler alt çubuktaki **Yeni sürüm oluştur** ile yeni bir sürüm olarak üretilir; değişmeyen sahnelerin sesi yeniden üretilmez. Eski sürümler salt okunurdur.
- **Sağ sütun:** rozetler, uyarılar, **MP4 indir**, **Altyazı (SRT)**, *Değişiklik iste* kutusu ve sürüm geçmişi (eski sürüme *Dön*).

**Diğer sayfalar:** *Taslaklar* (bu tarayıcıda saklanan yarım/başarısız oluşturmalar), *Stil Stüdyosu* (video yükle + analiz, link bilgisi, elle profil; düzenle/kopyala/sil), *Ses Stüdyosu* (varsayılan ses ayarları ve sağlayıcı durumu), *Medya Kütüphanesi* (tüm sürümlerin MP4/SRT dosyaları, ses efektleri), *Ayarlar* (varsayılan format/süre, hareketleri azalt, menüyü daralt, yerel verileri temizle).

**Bilinen sınırlar:** Gerçekçi, anime veya 3D görüntü bu video motoruyla çizilemez; ses tonu/duygu ve arka plan müziği seçenekleri yoktur (sağlayıcılar desteklemez); anlatım dili yalnızca Türkçedir.

### Klasik panel
Eski sohbet tarzı panel **http://localhost:3100/klasik/** adresinde çalışmaya devam eder (Ayarlar → *Klasik paneli aç*). Aşağıdaki anlatım klasik panel içindir.

> **İki panel birlikte kullanılırken:**
> - **Üretim görünürlüğü:** Klasik panelde başlatılan bir üretim (yeni video, değişiklik isteği) yeni Video Stüdyosu'nda görünmez: menüdeki ilerleme kartı çıkmaz ve iş bitince bildirim gelmez. Tersi de geçerlidir. Sunucu iki paneldeki işleri doğru sırayla yürütür; iş bittiğinde video iki panelin listesinde de görünür (yeni arayüzde sayfayı yenileyin). Bir işi, başlattığınız panelden takip edin.
> - **Değişiklik hakkı ortaktır:** bkz. *Değişiklik isteme ve sürümler*.
> - **Kare (1:1) videolar:** Klasik panelde kare format seçilemez, ama yeni arayüzde üretilen kare videolar burada "Kare" etiketiyle ve kare kartta gösterilir.

Klasik panel bir sohbet uygulaması gibi çalışır: solda videolarınızın listesi, üstte başlık ve adım göstergesi, ortada sohbet, altta yazma kutusu.

**Adım göstergesi:** Üstte *1 Konu · 2 Kitle · 3 Stil · 4 Format · 5 Süre · 6 Ses · 7 Oluştur* görünür. Tamamlanan adımlar yeşil tikli ve seçtiğiniz değerle (ör. "Kitle · Çocuk") görünür, bulunduğunuz adım vurgulu, bekleyenler soluktur. Video oluşturulmadan önce tamamlanmış bir adıma tıklarsanız o soru yeniden sorulur; cevapladıktan sonra kaldığınız yere dönersiniz.

1. **Konu:** Konuyu yazın (en fazla 300 karakter; 270'ten sonra sayaç sarı, 300'de kırmızı olur) ve Enter'a basın (Shift+Enter alt satır). Açılış ekranındaki dört örnek karttan birine tıklarsanız o konu yazılır ve sohbet başlar.
2. **Kitle:** Çocuk, Genç, Yetişkin veya Herkes (önceden seçili). Seçimi yapıp **Devam**'a basın.
   - **Ek bilgi (isteğe bağlı):** Kitle sorusunun altındaki "Ek bilgi ekle" ile videoda geçmesini istediğiniz noktaları yazabilir ya da "Yapay zekâdan öner" ile ana fikri ve 3-5 ana noktayı çıkarabilirsiniz. Metni düzenleyip "Kaydet"e basın; kapsam senaryoya gider ve video açıldığında "Konu kapsamı" olarak görünür. (Bu istek dakikalık video hakkınızdan düşmez.)
3. **Stil:** "Sade" (önceden seçili; düz ve canlı renkler) veya "Sinematik" (koyu, az doygun, dokulu, film havasında). Kitle **Çocuk** ise "Sinematik" pasiftir; sonradan kitleyi Çocuk yaparsanız stil kendiliğinden Sade'ye döner ve bunu bildirir.
4. **Format:** "Dikey (9:16)" (önceden seçili) veya "Yatay (16:9)".
5. **Süre:** 15, 30, 45 veya 60 saniye. Üstteki kutucuklarla isteğe bağlı *açıklama satırı* (Çocuk hariç) ve *arayüz detayları* (yalnızca Sinematik) açılır.
6. **Ses:** *Seslendirme* ve *Ses efektleri* için Açık/Kapalı. Altında hangi anlatıcının kullanıldığı, kaç efekt hazır olduğu ve (ElevenLabs'te) kalan kota yazar. Ses servisine ulaşılamıyorsa "Video sessiz üretilecek" bilgi kartı çıkar.
7. **Oluştur:** Seçimlerinizin özeti gösterilir; **Videoyu oluştur**'a basın.

Tüm seçimler klavyeyle yapılabilir: soru açılınca odak seçeneklere gelir, ok tuşlarıyla seçip Enter ile onaylarsınız.

**Bekleme:** İlerleme kartı aşamaları gösterir: *Senaryo yazılıyor → Seslendirme hazırlanıyor → Sahneler render ediliyor → Tamamlandı*. Kartta geçen süre ve tahmini kalan süre de yazar. **İptal**'e basarsanız iş durdurulur, yarım kalan dosyalar silinir ve "Oluştur" adımına geri dönersiniz. (Render başlamışsa o render sonuna kadar sürer ama sonucu kaydedilmez.) Bu sırada başka bir videoya geçebilirsiniz; bitince sağ altta "… hazır. Göster" bildirimi çıkar. Sayfayı yenilerseniz panel kaldığı yerden takibe devam eder.

**Video kartı:** Oynatıcı seçtiğiniz formatta (9:16 veya 16:9) açılır; kapak görseli videonun ilk karesidir. Altında kitle, stil, format, süre, sahne sayısı ve ses durumu rozetleri vardır. Kartta şunlar bulunur: **İndir**, "Senaryoyu göster / Metni kopyala" ve en son sürümün altında **Yeni sürüm iste** kutusu (hazır önerilere tıklayınca kutuya eklenir, Ctrl+Enter ile gönderilir). Her sürüm ayrı bir kartta kalır.
   - **Görünüm istekleri** (anlatım metni hiç değişmez): *"arka planı mavi yap"*, *"karakterlere bir dede ekle"*, *"arka planı şehir yap"*, *"altyazıyı büyüt"*, *"yatay formata çevir"*, *"greni kapat"*, *"REC işaretini aç"*, *"sinematik yap"*.
   - **İçerik istekleri**: *"ikinci sahnenin metnini değiştir: …"*, *"ikinci sahneyi daha yavaş yap"*.
   - **Ses istekleri** (yapay zekâya gidilmez): *"sesi kapat"*, *"sesi aç"*, *"efektleri kaldır"*, *"efektleri aç"*, *"anlatıcıyı değiştir"*, *"erkek ses olsun"*.

**Üst çubuk:** Açık videonun başlığı, sürüm sekmeleri (v1, v2 …; tıklayınca o sürümün kartına gider) ve sağda **İndir** (seçili sürüm), **Yeniden üret** (aynı konu ve ayarlarla yeni bir sürüm ister) ve sil düğmeleri vardır.

**Kenar çubuğu:** Videolar *Bugün / Dün / Daha eski* diye gruplanır. Her satırda ilk kare, başlık, "kitle · süre · stil" ve durum rozeti (*Hazırlanıyor*, *Hazır*, *Hata*) bulunur. Üstteki kutuyla arama yapabilirsiniz. Silmek için satırdaki çöp kutusuna basın; onay sorulur. Telefonda ve tablette liste sol üstteki menü düğmesiyle çekmece olarak açılır (Esc veya dışına dokunarak kapanır).

**Uyarılar:** Ses kotası azalınca ya da yapay zekâ istek sınırına yaklaşınca üstte sarı bir şerit çıkar. Kota bitince kırmızı şerit çıkar ve hangi özelliğin etkilendiği yazar. Hatalar Türkçe ve anlaşılır bir mesajla ve **Tekrar dene** düğmesiyle gösterilir; teknik ayrıntı yalnızca kapalı "Ayrıntı" bölümündedir.

**Giriş ekranı:** Kullanıcı adı ve şifre alanları var; şifrenin yanındaki göz simgesiyle şifreyi gösterip gizleyebilirsiniz.

### Videolar nasıl tasarlanıyor?
Her videoda yapay zekâ önce konuya göre bir **tasarım planı** yazar, video bu plana göre çizilir:
- **Duygu** (sıcak, merak uyandıran, sakin, enerjik, gizemli…) ve **3-5 renk**: renkler konudan seçilir; deniz için maviler, orman için yeşiller, aile için sıcak tonlar gibi. Her videoda aynı renk kullanılmaz.
- **Karakterler** (1-4): konunun gerektirdiği karakterler. Seçenekler: anne, baba, çocuk, dede, nine, öğretmen, bilim insanı, doktor, astronot, robot, arı, kuş, balık, kedi, köpek, kelebek, ağaç, güneş, Dünya, su damlası. Konuşan karakterin ağzı anlatıma göre hareket eder; her karakterin durağan, konuşan ve eliyle anlatan pozu vardır. 2.5D kalitelerde karakterler nefes alır, rastgele aralıklarla göz kırpar, başını ve gövdesini hafifçe oynatır; konuşan karakterin ağzı anlatımın ses yüksekliğiyle açılır (sessizken kapalı), kolları ve elleri sahnenin el pozuna (`hand_pose`: anlatma, işaret etme, sayma, düşünme, el sallama…) yumuşak bir yay hareketiyle geçer. Ortamda katmanlar farklı hızlarda kayar (paralaks), sıcak ve loş mekânlarda ışıklar yavaşça titrer.
- **Arka plan**: ev içi, sınıf, laboratuvar, şehir, doğa, deniz, gökyüzü, uzay veya antik çağ.
- **Mekânlar:** her sahnenin bir mekânı vardır (`location`: kimlik, ad, *tarif*, nesneler, ışık, günün saati). Yapay zekâ konunun akışına göre **3-5 farklı mekân** seçer ve her mekânı konuya ve sahnenin anlatımına göre tek cümleyle tarif eder; aynı mekân ardışık iki sahnede olmaz, mekânı eksik senaryo reddedilir. Mekânlar **her videoda sıfırdan çizilir**: hazır kütüphane yoktur, önceki videonun mekânı ya da SVG'si kullanılmaz (aynı adlı bir mekân bile yeni videoda yeniden çizilir). Her mekân için stil profilinin palet, doku (gren) ve vinyetiyle **2 aday** çizilir; stüdyoda (ve klasik panelde) birini **Onayla**, **Yeniden çiz** ya da **not ile yeniden çiz** (ör. "gece olsun, masada mikroskop dursun"; not yapay zekâyla mekânın tanımına uygulanır). Yeniden çizim mekân başına **3** kezdir; hak bitince bilgi verilir. **Tüm mekânlar onaylanmadan render başlamaz** (onay 2 saat içinde gelmezse iş durur). Onaylı mekânlar yalnızca o videonun klasöründe durur: `out/<kullanıcı>/<video-id>/locations/`. Çizimde yüz ya da karakter yoktur, yalnızca yer ve nesneler; SVG'ler kaydedilmeden önce temizlenir (betik, dış bağlantı, gömülü görsel yok). Videoda yalnızca mekân katmanı değişir: sahne sınırında 0,5 sn çapraz geçiş; vinyet, gren ve bokeh/toz sabit kalır. *Işık* (sıcak, soğuk, loş, parlak, doğal) ışık noktalarının rengini ve yoğunluğunu, *günün saati* ışık ortamını belirler; *nesneler* yalnızca katalogdaki nesnelerden seçilir ve konuşan karakterin eline ya da yere çizilir.
- **Stil ve kitle de renklere yansır:** Sade'de renkler düz ve canlıdır; Sinematik'te aynı renkler koyulaşır ve solar; Çocuk kitlesinde renkler sıcak ve yumuşak olur.
- **Anlatım** her sahnede en az bir tam ve akıcı cümledir (saniyede 2-3 kelime). Kitleye göre dil değişir: Çocuk için kısa ve sade, Genç için günlük, Yetişkin için daha olgun cümleler. Uzun cümleler altyazıda en fazla iki satırlık parçalara bölünür.
- Yazı rengi zemine göre otomatik seçilir; okunurluk (kontrast) her zaman en az 4.5:1'dir.
- **Görüntü kalitesi (2.5D derinlik):** stil adımında seçilir. *Standart*: temiz çizim, hafif gölge, sade derinlik. *Sinematik 2.5D*: çok katmanlı derinlik, ışık huzmeleri, sis, kamera hareketi, karakterlerde kenar ışığı. *Premium 2.5D*: en güçlü derinlik ayrımı, ön/arka plan bulanıklığı (alan derinliği), malzeme dokuları, en ayrıntılı karakter gölgelendirmesi. *Otomatik* (varsayılan): Minimal → Standart, Sinematik → Sinematik. *Klasik 2D*: eski düz çizim motoru, birebir aynı görüntü. Eski videolar yeniden üretilmeden yeni motorla çizilir. Kamera her sahnede sahnenin hareketine (yaklaş, uzaklaş, sola/sağa kay, sabit) ve içeriğine göre (soru cümlesinde konuşana odaklanma, ilk sahnede açılış, son sahnede geri çekilme) hareket eder.

### Ses (seslendirme ve efektler)
Varsayılan ses **ücretsizdir** ve API anahtarı istemez. Ücretli servisler (ElevenLabs, Azure, Google) yalnızca siz açıkça seçerseniz kullanılır; seçtiğinizde panel "Ücretli servis" uyarısı gösterir.

#### Seslendirme ayarları

**Kurulum (bir defa): edge-tts ve ffmpeg kontrolü**
Varsayılan ses, Python paketi [edge-tts](https://github.com/rany2/edge-tts) (rany2/edge-tts, LGPL-3.0) ile üretilir. Panel `scripts/edge_tts_words.py` betiğini çalıştırır; betik sesi ve her kelimenin zamanını (altyazı ve sahne geçişleri için) birlikte yazar. npm'deki `@travisvn/edge-tts` paketi AGPL-3.0 lisanslı olduğu için kullanılmadı (bkz. `THIRD_PARTY.md`).
1. Python 3 kurulu değilse https://www.python.org/downloads/ adresinden kurun. Kurulumda **"Add Python to PATH"** kutusunu işaretleyin.
2. Komut isteminde şunu yazın:
   ```
   pip install edge-tts
   ```
3. Kontrol edin: `npm run voices` komutu Türkçe sesleri listelemelidir (aşağıda).
4. **ffmpeg kontrolü:** Ses sürelerini ölçmek (ffprobe) ve videoya sesi eklemek için ayrıca ffmpeg kurmanız gerekmez; `npm install` ile gelen video motoru (Remotion) kendi ffmpeg/ffprobe dosyalarını getirir. Kontrol için `npm run test:live` çalıştırın: "süre ffprobe ile ölçülür" testi geçiyorsa her şey hazırdır. Kendi kurduğunuz ffprobe'u kullanmak isterseniz yolunu `.env` dosyasındaki `FFPROBE_PATH` satırına yazın.
5. `.env` ayarlarını aşağıdaki tabloya göre doldurun. Hiçbirini doldurmasanız da ses Edge ile çalışır.

edge-tts kurulu değilse video yine üretilir ama **sessiz** olur ve panelde "Seslendirme aracı (edge-tts) kurulu değil. Kurmak için: pip install edge-tts" uyarısı çıkar.

**Türkçe sesler.** `npm run voices` komutu (`edge-tts --list-voices` çıktısının Türkçe satırları) 12 Aralık 2026'da şunu verdi:

```
tr-TR-AhmetNeural   Male
tr-TR-EmelNeural    Female
```

Edge'de yalnızca bu iki Türkçe ses var. Varsayılanlar: Çocuk ve Herkes → Emel, Genç ve Yetişkin → Ahmet. Değiştirmek için `.env` içindeki `VOICE_CHILD`, `VOICE_TEEN`, `VOICE_ADULT`, `VOICE_ALL` satırlarını doldurun.

**Panelde ses seçimi.** "Ses" adımında dört seçim var:
- **Seslendirme:** Açık ya da kapalı.
- **Ses:** Çocuk, Genç, Yetişkin ya da Herkes sesi. Varsayılan, videonun kitlesine ait sestir.
- **Ses sağlayıcısı:** Edge (ücretsiz, varsayılan), Piper (çevrimdışı), ElevenLabs, Azure veya Google (ücretli). Kurulmamış sağlayıcılar pasif görünür ve nedeni altında yazar. Panelde yapılan seçim `.env`'deki `TTS_PROVIDER` değerini o video için geçersiz kılar.
- **Ses efektleri:** Açık ya da kapalı. `assets/sfx/` boş olsa da beş efekt Python ile üretilir (bkz. *Sentetik ses efektleri*).

İlerleme göstergesi şu aşamaları gösterir: *Metin hazırlanıyor → Seslendiriliyor → Efektler ekleniyor → Video render ediliyor → Tamamlandı*.

Ses ayarlarının hepsi yukarıdaki **`.env` ayarlarının tamamı** tablosundadır. `TTS_PROVIDER` için listede olmayan bir değer yazılırsa panel "Bilinmeyen ses sağlayıcısı" uyarısı verir ve video sessiz üretilir. `TTS_RATE` (`+10%` daha hızlı, `-10%` daha yavaş) bütün sağlayıcılarda aynı oranda uygulanır.

**Sağlayıcılar ve lisans durumu:**

| | Edge (varsayılan) | Piper | ElevenLabs | Azure AI Speech | Google Cloud TTS |
|---|---|---|---|---|---|
| Ücret | Ücretsiz, anahtar yok | Ücretsiz | **Ücretli** (ücretsiz planda kota) | **Ücretli** (aylık ücretsiz kota) | **Ücretli** (aylık ücretsiz kota) |
| Nerede çalışır | İnternet (Microsoft) | Kendi bilgisayarınızda | İnternet | İnternet | İnternet |
| Kelime zamanı (altyazı senkronu) | Var | Yok (tahmini) | Var | Yok (tahmini) | Var |
| Kurulum | `pip install edge-tts` | Piper + Türkçe `.onnx` modeli | `ELEVENLABS_API_KEY` + Voice ID | `AZURE_SPEECH_KEY` + `AZURE_SPEECH_REGION` | Hizmet hesabı JSON'u, yolu `GOOGLE_APPLICATION_CREDENTIALS` |
| Paket lisansı | edge-tts: LGPL-3.0 | MIT (program) | SDK: MIT | REST, paket yok | SDK: Apache-2.0 |
| Ses kullanım koşulu | Resmî API değil; ticari yayın için önerilmez | Türkçe modellerin çoğu ticari olmayan kullanım | Ücretsiz planda ticari kullanım yok, atıf gerekir | Microsoft hizmet koşulları | Google Cloud koşulları |

Kelime zamanı vermeyen sağlayıcılarda altyazı ve sahne geçişleri cümle uzunluğuna göre tahmini yerleştirilir ve video kartında bu yazılır.

**Azure kurulumu (isteğe bağlı, ücretli):** Azure portalında bir "Speech" kaynağı oluşturun. **Keys and Endpoint** sayfasındaki anahtarı `AZURE_SPEECH_KEY=`, bölgeyi (ör. `westeurope`) `AZURE_SPEECH_REGION=` satırına yazın. Ses adları Edge ile aynıdır (`tr-TR-EmelNeural`, `tr-TR-AhmetNeural`).

**Google kurulumu (isteğe bağlı, ücretli):** Google Cloud'da Text-to-Speech API'yi açın, bir hizmet hesabı oluşturup JSON anahtar dosyasını indirin. Dosyayı proje klasörünün **dışında** bir yere koyun ve yolunu `GOOGLE_APPLICATION_CREDENTIALS=` satırına yazın (dosyanın içeriğini değil). `VOICE_*` için `tr-TR-Wavenet-A` gibi bir ses adı ya da `tr-TR:FEMALE` / `tr-TR:MALE` yazabilirsiniz.

#### Lisans uyarıları
- **Edge (edge-tts):** **edge-tts resmî bir API değildir.** Microsoft Edge tarayıcısının "sesli oku" servisini kullanan bağımsız bir araçtır. Ticari kullanımda Microsoft'un hizmet koşulları geçerli olabilir; servis haber vermeden değişebilir ya da erişim kısıtlanabilir. **Ticari yayın planınız varsa ElevenLabs'in ücretli planına veya lisanslı bir ses sağlayıcısına (ör. Azure AI Speech) geçmeniz önerilir.** Servise ulaşılamazsa video sessiz üretilir ve "Seslendirme servisine ulaşılamadı, internet bağlantınızı kontrol edin." uyarısı çıkar. Servis düzelince düzeltme kutusuna "sesi tekrar dene" yazabilirsiniz.
- **Piper:** Program açık kaynaktır, ama **Türkçe Piper ses modellerinin çoğu yalnızca ticari olmayan kullanıma** izin verir. İngilizce **Bryce** (`en_US-bryce-medium`) modelinin lisansı **public domain**'dir (model kartı: `models/piper/MODEL_CARD-en_US-bryce-medium.txt`). İndirdiğiniz modelin `MODEL_CARD` veya lisans dosyasını mutlaka okuyun.
- **ElevenLabs:** **Ücretsiz plan ticari kullanıma izin vermez** ve yayınlanan içerikte atıf ister: videonun başlığında **"elevenlabs.io"** veya **"11.ai"** geçmelidir. `ELEVENLABS_PLAN=free` (varsayılan) iken panel bu uyarıyı ses adımında gösterir ve paylaşım metnine "Ses: elevenlabs.io" ekler. Ücretli plandaysanız `ELEVENLABS_PLAN=paid` yazın.
- **Ses klonlama yapılmaz.** Bu proje kimsenin sesini kopyalamaz. ElevenLabs'te yalnızca **kendi sesinizden** oluşturduğunuz bir ses kimliğini `VOICE_*` satırlarına yazabilirsiniz; başkasının sesini izinsiz kullanmak yasa dışı olabilir.

**İngilizce video:** Panelin ilk adımında (Konu) **Video dili: English** seçin; ses stüdyosundaki "Dil" kartı da aynı ayardır. Konuyu Türkçe yazabilirsiniz: yapay zekâ başlığı, anlatımı, açıklama satırlarını ve konu önerilerini İngilizce yazar, altyazı ve seslendirme İngilizce olur. Görüntü (karakterler, arka plan) dilden bağımsızdır. İngilizce sesler: **Edge** (ücretsiz; Jenny, Guy, Andrew, Ana), **Piper Bryce** (çevrimdışı, erkek ses; tek İngilizce model olduğu için kadın/erkek seçimi Bryce'ta değişmez), Azure/Google (en-US), ElevenLabs (aynı ses kimlikleri İngilizce de okur). Dil yalnızca video oluşturulurken seçilir; düzeltme isteği dili değiştirmez. Eski videolar Türkçe kalır.

**İngilizce Piper sesi (Bryce) kurulumu:** `npm run piper:setup` — Piper programını `tools/piper-bin/`, `en_US-bryce-medium` modelini `models/piper/` klasörüne indirir (yaklaşık 85 MB; ikisi de git'e girmez). `.env`'de bir şey yazmanız gerekmez. Başka bir model eklemek için Hugging Face'teki yolunu verin: `node scripts/setup-piper.js en/en_US/lessac/medium`; panelde o dilin Piper sesi olarak `EN_VOICE_*` satırlarına model adını (ör. `en_US-lessac-medium`) yazın. Not: `pip install piper-tts` Python 3.15'te çalışmaz (onnxruntime paketi yok); bu yüzden hazır program kullanılır.

**Türkçe Piper kurulumu (isteğe bağlı, çevrimdışı):**
1. https://github.com/rhasspy/piper/releases adresinden işletim sisteminize uygun Piper paketini indirip bir klasöre açın (ör. `C:\piper`).
2. https://huggingface.co/rhasspy/piper-voices adresinde `tr/tr_TR/` klasöründen bir model seçin. Hem `.onnx` hem `.onnx.json` dosyasını aynı klasöre indirin (ör. `C:\piper\tr_TR-dfki-medium.onnx`). Lisansını okuyun.
3. `.env` dosyasında şu satırları doldurun: `PIPER_BIN=C:\piper\piper.exe`, `PIPER_MODEL=C:\piper\tr_TR-dfki-medium.onnx`.
4. Panelde "Ses sağlayıcısı" olarak Piper'ı seçin ya da `.env`'de `TTS_PROVIDER=piper` yazın.

**ElevenLabs kurulumu (isteğe bağlı, ücretli):**
1. https://elevenlabs.io adresinde hesap açın. **Profile → API Keys** bölümünden bir anahtar oluşturun.
2. Anahtarı **yalnızca** `.env` dosyasındaki `ELEVENLABS_API_KEY=` satırına yazın. Anahtar kodda, günlüklerde ve panelde görünmez.
3. **Voices** bölümünden Türkçe okuyabilen bir sesin **Voice ID** değerini kopyalayıp `VOICE_CHILD`, `VOICE_TEEN`, `VOICE_ADULT`, `VOICE_ALL` satırlarına yazın.
4. Planınıza göre `ELEVENLABS_PLAN=free` veya `paid` yazın. Türkçe destekleyen modeller: `eleven_multilingual_v2` (önerilen), `eleven_flash_v2_5`, `eleven_v3`.
5. Panelde "Ses sağlayıcısı" olarak ElevenLabs'i seçin. Üretimden önce gereken karakter sayısı kalan kotayla karşılaştırılır (önbellekteki sahneler sayılmaz); kota yetmezse video sessiz üretilir ve uyarı çıkar.

**Seslendirme nasıl yapılır?**
- Yapay zekâ her sahne için Türkçe, akıcı ve tam cümlelerden oluşan bir `narration` metni yazar. Promptta konuşma hızı saniyede 2-3 kelime kabul edilir ve sahne başına kelime sayısı istenir. Toplam süre her zaman panelde seçtiğiniz süreden (15/30/45/60 sn) okunur; prompta sabit bir süre yazılmaz.
- Her sahnenin metni ayrı seslendirilir (önbellek için), sonra bütün parçalar ffmpeg ile **tek bir anlatım dosyasına** birleştirilir. Videoda tek bir ses izi çalar; sahne geçişlerinde ses kesilmez veya boşluk olmaz. Gerçek süreler ffprobe ile ölçülür.
- **Sahne sınırları kelime zamanlarından gelir:** her sahne, kendi ilk kelimesi söylendiği anda başlar. Altyazı kelime kelime ilerler. Görseller arasında 0,5 sn yumuşak geçiş vardır; arka plan, vinyet, gren ve altyazı katmanları geçişte sabit kalır.
- **Süre eşleştirme** (seçilen süreye göre):
  - Türkçe senaryo isteminde hedef kelime sayısı = süre × 2,5 × 0,9 (15 sn → 34, 30 → 68, 45 → 101, 60 → 135).
  - Ses üretildikten sonra süre ölçülür (`src/narrationFit.js`). Uzunluk sapması ≤ %10 ise devam edilir (anlatım en fazla bu kadar sıkıştırılır, video tam seçilen süredir).
  - Sapma %10–15 ise konuşma hızı en fazla +%15 artırılarak yeniden seslendirilir.
  - Hâlâ %10'dan uzunsa yapay zekâdan "şu sahneleri kısalt, hedef X kelime" istenir (en fazla 2 kez).
  - Yine sığmazsa iş durur ve panelde "Metin kısaltılmalı, seçilen süre (N sn) aşıldı" görünür; video üretilmez. Seçilen süre hiçbir durumda değiştirilmez.
  - Kısaysa ve fark %10 içindeyse son kare tutularak süre tamamlanır; daha kısaysa sahne grupları arasına orantılı kısa duraklar eklenir ve uyarı çıkar.
- Her sürüm için `scenes-timing.json` (sahne ve kelime zamanları) ve `video_vN.srt` (cümle başına bir altyazı satırı) yazılır.
- **Önbellek:** Ses dosyaları `cache/audio/` klasöründe saklanır. Dosya adı; sağlayıcı, ses, hız ve metnin SHA-256 özetinden oluşur. Aynı girdi ikinci kez istenirse servise gidilmez. Yer açmak için klasörü silebilirsiniz.
- Metin okutulmadan önce temizlenir, anlamı değişmez:
  - Türkçe harfler (ğ, ş, ı, İ, ö, ü, ç) tek karakter biçimine getirilir.
  - Emoji ve görünmez karakterler atılır.
  - "%70" → "yüzde 70", "25°C" → "25 santigrat derece", "örn." → "örneğin" olur.
- **Hatalar:** Kullanıcıya teknik olmayan Türkçe bir mesaj gösterilir; teknik ayrıntı yalnızca sunucu günlüğüne yazılır. Geçersiz ses adı (ör. `tr-TR-OlmayanNeural`) servise gitmeden ya da servisin ses listesiyle karşılaştırılarak "Geçersiz ses adı" diye bildirilir.

**Ses efektleri** (`assets/sfx/` klasörü):
- Klasör yoksa panel açılırken içinde `README.txt` ile oluşturulur.
- Klasöre koyduğunuz her dosya bir efekttir ve dosya adı etiketidir: `rain.mp3` → `rain`. Önerilen adlar: `rain`, `birds`, `wind`, `waves`, `thunder`, `fire`, `bubbles`, `bell`, `click`, `whoosh`, `clock`, `heartbeat`. Kısa, küçük harf, boşluksuz ve Türkçe karaktersiz olsun.
- Yapay zekâya klasördeki etiketler ve Python ile üretilebilen beş etiket söylenir; o da uygun sahnelerin `"sfx"` alanına bunlardan birini yazar. Bilinmeyen etiket **sessizce atlanır**: hata çıkmaz, o sahnede efekt çalmaz.
- Klasörde bir etiketin dosyası varsa (ör. `rain.mp3`) her zaman o kullanılır; yoksa ve etiket desteklenen beş efektten biriyse Python ile üretilir.
- Remotion'da anlatım tek bir `<Audio>` olarak çalar. Efekt ise sahne başında başlar; sahneden uzunsa sahne sonunda kesilir (son 0,4 sn'de yumuşakça kısılır), kısaysa döngüye alınmaz.
- Seviyeler tek dosyada ayarlanır (`remotion/audioConfig.js`): anlatım **0 dB**, efekt yaklaşık **−18 dB** (ses gücünün ~%12,6'sı). Bu sürümde müzik yoktur.

#### Ses efektleri nasıl eklenir
Kaynak Pixabay Sound Effects'tir. Uygulama Pixabay'den otomatik indirme yapmaz; dosyaları kendiniz indirirsiniz:
1. https://pixabay.com/sound-effects/ adresine gidin. İndirme için ücretsiz üyelik gerekebilir.
2. Arama kutusuna İngilizce yazın: *rain*, *birds*, *wind*, *ocean waves*, *thunder*, *campfire*, *bubbles*, *bell*, *mouse click*, *whoosh*, *clock ticking*, *heartbeat*.
3. Kısa (5-20 sn), temiz ve arka planında konuşma olmayan bir kayıt seçin, **Download** ile MP3 olarak indirin.
4. Dosyayı `assets/sfx/` klasörüne yukarıdaki adlardan biriyle kaydedin (ör. `rain.mp3`, `click.mp3`, `whoosh.mp3`). Paneli yeniden başlatmanız gerekmez.
5. İsterseniz hangi dosyayı nereden indirdiğinizi bir not dosyasına yazın (ad, Pixabay sayfa adresi, tarih).

Kaynak: **Pixabay Sound Effects**, [Pixabay İçerik Lisansı](https://pixabay.com/service/license-summary/). Ticari ve kişisel kullanım serbesttir, atıf zorunlu değildir. Ancak lisans, dosyaların **tek başına yeniden dağıtılmasına** izin vermez. Bu yüzden `assets/sfx/` içindeki ses dosyaları `.gitignore` ile Git'e eklenmez ve her kullanıcı kendisi indirir.

#### Sentetik ses efektleri (Python ile üretim)
`assets/sfx/` içinde dosya olmasa da beş efekt bilgisayarınızda, internet kullanmadan üretilir (`tools/sfx_gen.py`).

**Kurulum** (bir kez):
```
py -m pip install numpy scipy
```
Mac/Linux'ta: `python3 -m pip install numpy scipy`.

**Desteklenen etiketler:**

| Etiket | Ses | Dosyada nasıl |
|---|---|---|
| `whoosh` | Hızla geçen hava, "vuuş"; geçişler ve hızlı hareket | Sahnenin başında en fazla 1,5 sn, sonrası sessiz |
| `click` | Kısa, net tıklama (düğme, fare) | Sahnenin başında ~15 ms |
| `bell` | Vurulan zil; yavaşça söner | Sahnenin başında vurulur, sahne boyunca söner |
| `heartbeat` | Kalp atışı ("güm-güm"), dakikada 72 | Sahne boyunca |
| `rain` | Yağmur hışırtısı ve damlalar | Sahne boyunca, yumuşak giriş ve çıkış |

- **Nasıl çalışır:** "Efektler ekleniyor" adımında her sahne için, sahnenin süresi kadar bir WAV üretilir (44,1 kHz, mono, 16-bit, tepe −3 dBFS). Videoda efekt sahne başında başlar, anlatımdan 18 dB kısık çalar ve sahne sonunda kesilir.
- **Önbellek:** Dosyalar `cache/sfx/` klasörüne yazılır; ad, etiket ve sürenin (0,1 sn adımlarla) SHA-1 özetinden oluşur. Aynı etiket ve süre ikinci kez istenirse Python hiç çalışmaz. İlk üretim efekt başına birkaç saniye sürer. Aynı girdi her zaman aynı sesi verir.
- **Hata olursa:** Python yoksa ya da 15 saniyede bitmezse o sahne efektsiz kalır, video yine üretilir ve kartta şu uyarı çıkar: *"Bazı efektler eklenemedi, video bu sahnelerde sessiz efektlerle devam etti."* Teknik ayrıntı yalnızca sunucu günlüğüne `[efekt]` önekiyle yazılır.
- **Sınır:** Bunlar matematikle üretilen basit seslerdir. Gerçekçi bir kapı gıcırtısı, ayak sesi, kuş ya da kalabalık sesi üretilemez. Bunlar için `assets/sfx/` içine Pixabay dosyası koyun (ör. `door.mp3`, `footsteps.mp3`); ticari kullanımda lisans uygundur, atıf gerekmez. Aynı adlı bir dosya (ör. `rain.mp3`) koyarsanız sentetik ses yerine o kullanılır.

**Python komutu (`SFX_PYTHON`):** Varsayılan komut Windows'ta `py`, Mac/Linux'ta `python3`. Farklıysa `.env` dosyasına yazın:
```
SFX_PYTHON=C:\Users\<kullanıcı>\AppData\Local\Programs\Python\Python313\python.exe
```
**"py bulunamadı" hatası** (günlükte `[efekt] "rain" üretilemedi (py ...): "py" bulunamadı`):
1. Komut penceresinde `py --version` yazın. Çalışmıyorsa Python'u https://www.python.org/downloads/ adresinden kurun; kurulumda "py launcher" ve **"Add Python to PATH"** seçili olsun.
2. Python kurulu ama `py` yoksa `where python` ile tam yolu bulun ve `SFX_PYTHON=` satırına yazın.
3. Python çalışıyor ama günlükte `No module named 'numpy'` yazıyorsa: `py -m pip install numpy scipy` (ya da `SFX_PYTHON` ile yazdığınız Python için `<yol> -m pip install numpy scipy`).
4. Paneli yeniden başlatın.

### Ölçülmüş referans profiller (V1, V2, V3)

Üç profil `style_profiles/` klasöründe **ayrı dosyalardır** (birleştirilmez) ve depoya dahildir; kullanıcıların kendi profilleri `style_profiles/<kullanıcı>/` altında kalır ve depoya girmez. Her dosya açılışta kendi başına doğrulanır; bozuk bir dosya yalnızca kendisini devre dışı bırakır (sunucu günlüğüne nedeni yazılır). Panelden düzenlenemez ve silinemez.

| Dosya | Kod | lum_mean | sat_mean | motion_mean | hard_cut_spikes | reference_seconds | cuts_per_10s | palette_base | Diğer | Taban | Önerildiği konu |
|---|---|---|---|---|---|---|---|---|---|---|---|
| `v1-el-yakin-kesit.json` | V1 | 0.58 | 0.41 | 0.031 | 18 | 28.1 | 6.4 | #f2c6a5 | — | sade | bilim |
| `v2-hikaye-diyalog.json` | V2 | 0.24 | 0.28 | 0.023 | 38 | 87.1 | 4.4 | #2b1d16 | dark_pixel_share 0.63 | sinematik | hikâye |
| `v3-medikal-neon-piksel.json` | V3 | 0.26 | 0.49 | 0.056 | 25 | 26.1 | 9.6 | #0d1117 | piksel dokusu | sinematik | vücut/sağlık (bilim) |

Şema (`reference-style-profile/1`): `schema`, `id` (`ref-v<n>-<ad>`), `code`, `slug` (dosya adı `<code>-<slug>.json` olmalı), `name`, `base` (sade/sinematik), `topic_kinds` (bilim/saglik/hikaye), `measured` { `lum_mean`, `sat_mean`, `motion_mean` (0–1), `hard_cut_spikes` (tam sayı; yalnızca kayıt, hesapta kullanılmaz), `dark_pixel_share` (0–1 ya da null), `reference_seconds` (ölçülen videonun süresi), `cuts_per_10s` (= hard_cut_spikes / reference_seconds × 10, ±0,05 tutarlılık denetimi) }, `palette_base` (zemin rengi, #rrggbb), `palette` (3–5 adet #rrggbb), `palette_notes` (her renk için açıklama), `style` { art_style, mood, composition, character_style, motion_style }, `cutting`, `texture` { grain, vignette, pixel_or_halftone, scanlines }.

Videoya etkisi:
- **Kamera hızı:** `motion_mean` tasarıma `motionSpeed` olarak geçer ve **0,02–0,06** aralığına sıkıştırılır. Kamera hareket genliği `motionSpeed / 0,04` ile çarpılır (0,5×–1,5×). Profilsiz eski videolar 0,04 (1×) ile aynı kalır.
- **Sahne sayısı:** sahne ≈ süre / (10 / `cuts_per_10s`); sahne başına 3–10 sn kuralı korunur. Senaryo istemi bu sayıyı ister, doğrulama ±1 sahne sapmayı kabul eder. Not: üç profilin ortalama çekim süresi (1,0–2,3 sn) 3 sn alt sınırının altında olduğundan hepsi üst sınıra dayanır: 15 sn → 5, 30 → 10, 45 → 15, 60 → 20 sahne.
- **Zemin ve parlaklık:** en alt katman `palette_base` rengidir; mekân SVG'si üstüne çizilir (SVG'nin rengi değiştirilmez). Katman sırası: zemin → mekân → ton katmanı → vinyet → grain → altyazı. Render öncesi 3 kare küçük boyutta çizilip ölçülür; ton katmanı (zemin rengine doğru karışım) kare ortalama parlaklığını `lum_mean` ± 0,02 hedefine getirir (yalnızca karartır).
- **Görünüm:** `palette` tasarım planına, `texture` doku efektlerine, `style` + `cutting` senaryo talimatına gider.
- **Sinema motoru:** Aşağıdaki görünümler ortak bir motoru paylaşır: `real.glsl.js` (yumuşak ışık, ten, araba boyası, ıslak sokak, kent, deniz, ay, orman, oda), `kit.js` (yüzü ve elleri olan insanlar, giysiler, araçlar, ışık havaları) ve `realPlayer.js`. **Oyuncak rüya** (`dream.js`, `"gorunum": "ruya"`): çocuk masada oyuncağıyla oynar, her itişte aynı kadrajla hayal dünyasına geçilir; 6 araç ya da konunun kendi nesnesi, 6 dünya, 11 çekim. **Zaman yolcusu** (`time.js`, `"zaman"`): tarihin anları kapı aralığından, kaya arkasından elde kamerayla izlenir; 17 yer, 12 çekim, 7 saklanma yeri, ekranda ad ve yıl. **Tablonun içine uçuş** (`paint.js`, `"tablo"`): kesintisiz kamera omuzdan kola, parmak ucundan göz bebeğine uçar, gözün içinden sıradaki tablo açılır; son kare ilk kareye bağlanır (sonsuz döngü). **Esnaf komedisi** (`sitcom.js`, `"esnaf"`): usta, çırak ve müşterinin üç ayrı sesle konuştuğu dükkân skeci; 11 dükkân, 9 çekim, sarı vurgulu altyazı. **Dev kahraman** (`giant.js`, `"dev"`): görgü tanığının telefonundan çekilmiş gibi; dev, gökten düşen tehlikeyi yakalar, minikler kurtulur. Dev, tehlike ve minikler konunun simgesidir; 6 yer, 5 hava, 6 sızıntı, 12 çekim.
- **Mekân sayısı:** en az mekân süreye göre: 15 sn → 2, 30 → 3, 45 → 4, 60 → 5 (en fazla 5). Yapay zekâ az verirse mekânlar en fazla 3 kez yeniden istenir; yine eksikse kod, mevcut mekânların çeşitlemelerini sahnelere sırayla dağıtır (ardışık tekrar olmadan). Kullanılan mekân sayısı video kartında gösterilir.
### Videodan Üret (izleyiciyi tutan nedenler + aynı tarzda yeni video)
Menüdeki **Videodan Üret** ekranına beğendiğiniz bir videoyu yükleyin (mp4, mov, webm; en fazla 500 MB, 20 dakika). Panel izleyicinin videoda neden kaldığını bulur ve aynı formülle, tamamen farklı içerikte yeni bir video hazırlar.

1. **Analiz:** çekim değişimleri, açılış temposu, ses ve duraklar ölçülür; konuşma bilgisayarınızda yazıya dökülür (Whisper, ücretsiz); kareler ve metin Claude Code aboneliğinizle yorumlanır.
2. **Rapor:** açılış kancası, zaman damgalı tutma teknikleri (neden işe yarıyor, yeni videoda nasıl uygulanır), videonun yapısı ve izleyicinin kopabileceği anlar. Bu bir yorumdur; gerçek izlenme verisi değildir.
3. **Üretim:** konu yazın ya da önerilenlerden seçin. Referans 3B ise Blender, 2B ya da gerçek çekim ise 2B motor seçili gelir (değiştirebilirsiniz). **Videoyu hazırla** sihirbazın özet adımını açar; gerisi her zamanki üretim yoludur.

**Kopyalamaya karşı:** video ve kareler analiz bitince silinir, konuşma metni saklanmaz (yalnız 6 kelimelik parçaların özetleri). Referansa özgü başlık, olay ve kişiler senariste yasak olarak verilir. Yeni senaryoda referansla birebir örtüşen 6 kelimelik bir bölüm çıkarsa senaryo bir kez yeniden yazılır, yine çıkarsa video üretilmez.

**Bir defalık kurulum:** `npm run whisper:setup` (model 574 MB; program NVIDIA ekran kartında 736 MB, yoksa 9 MB). Kurulmazsa analiz yalnız görüntüye dayanır ve kopya denetimi yapılamaz. 13 dakikalık bir videonun konuşması RTX 4050'de yaklaşık 30 saniyede çözülür; yalnız işlemciyle videonun kendi süresinden uzun sürebilir.

### Mürekkep Stüdyo (her konudan anlatımlı, mürekkep çizgili videolar)
Menüdeki **Mürekkep Stüdyo** ekranında istediğiniz konuyu yazın ("Kara deliğe düşersen ne olur?", "İstanbul nasıl fethedildi?", "T-rex'ten nasıl kurtulursun?"). Konuya göre senaryo yazılır; minik bir kahramanın anlattığı, dikey, 30/45/60 saniyelik bir video çıkar.

- **Senaryo:** Claude (bilgisayardaki Claude Code aboneliği) metni yazar, konunun nesnelerini basit parçalardan (kutu, küre, silindir, koni...) kendisi tasarlar ve 32 çekim tipinden bir plan kurar. Plan denetlenir; geçersizse gerekçesiyle Claude'a geri gönderilir. Konu sınırı yoktur; yalnız zararlı içerik nedeni yazılarak reddedilir.
- **Anlatım:** "Ses kaynağı" alanından seçilir: **Ücretsiz** (Microsoft Edge; varsayılan, kredi harcamaz, internet ister) ya da **ElevenLabs**. Her kaynakta dil başına 2 kadın + 2 erkek ses vardır (`src/inkVoices.js`), ekranda dinlenir; yardımcı hayvan karşı cinsin sesiyle, inceltilmiş konuşur. ElevenLabs ile 45 saniyelik video dil başına yaklaşık 600 karakter harcar. Kota yetmezse üretim seslendirmeden önce durur. Değişmeyen cümleler `cache/audio` içinden gelir, yeniden karakter harcamaz.
- **Çizim:** Ekran kartında WebGL2 (`remotion/ink/`). 9 yaratık, 10 mekân, 4 vakit, 15 kıyafet, 7 yardımcı hayvan, 35 hazır nesne. 45 saniyelik video birkaç dakikada çizilir. Müzik ve efektler kodla üretilir.
- **İki dil:** "Türkçe + English" aynı sahnelerle iki video üretir; hazır videonun diğer dili de video sayfasından üretilir.
- **Düzeltme:** Video sayfasında cümleler, anlatıcı ve müzik değiştirilip yeniden çizilebilir.
- **Eklemek:** yaratık ya da nesne `models.js` içindeki `CREATURES` / `PROPS` listesine, yaratıklı çekim tipi `guide.js` içindeki `SHOTS` listesine ve `stage` işlevine, yaratıksız çekim tipi `scenes.js` dosyasına eklenir; istem ve testler listeleri kendiliğinden kullanır.
- **Görünüm:** Her görünümün sol menüde, "Video tarzları" grubunda kendi sekmesi vardır (`web/src/lib/looks.js`). **Mürekkep çizgi** yukarıda anlatılandır. **Fener kuklalar** kafaları ışıklı kâğıt fener olan kuklalarla, minyatür gece setlerinde, ağır ve şiirsel bir anlatım kurar: 18 çekim tipi, 9 mekân, 7 ışık havası, 18 başlık; ninni gibi bir piyano, altın renkli altyazı (`remotion/ink/lantern.js`, `lantern.glsl.js`, `lanternPlayer.js`). Planda `"gorunum": "fener"`. **Kil arkadaş** tek bir kesintisiz çekimdir: ziyaretçi (yalnız eli görünür) kilden bir karakterin yanına gelir ve ikisi konuşur. 7 hazır gövde ya da konuya göre tasarlanan gövde (diş, telefon, kumbara...), 14 yüz ifadesi, sesle açılan ağız, 5 el hareketi, 8 mekân, 5 ışık, 9 kamera duruşu; iki ayrı ses konuşur: ziyaretçi seçilen sesle, karakter aynı kaynağın karşı cins sesiyle (`remotion/ink/clay.js`). **Anime düello** konuyu iki rakibe çevirir: fırtınalı ovada 13 çekimlik dövüş dili (hilal darbeler, mürekkep patlaması, kızıl siluet, donan yağmur) ve sonda gerçeğin ortaya çıktığı gündüz sahnesi; 6 gövde, 19 başlık, 12 silah, 5 meydan, 4 gök, 4 gerçek yer (`remotion/ink/duel.js`, `anime.glsl.js`, `animePlayer.js`). **Aksiyon kartı** konuyu dev bir canavara çevirir: üstte 4:5 anime sahnesi (market, kütüphane, okul, ofis ya da metro; 4 beden, kurukafa ya da konunun nesnesinden kafa, 15 çekim), altta siyah zeminde başlık ve sarı çağrı satırı (`remotion/ink/action.js`). Planda `"gorunum"`: `kil`, `duello`, `aksiyon`.
- Dosyalar: `data/ink/<kullanıcı>/`. Elle çizmek için `node scripts/ink-render.js plan.json cikti.mp4`; belirli anların karesi için `node scripts/ink-render.js plan.json klasor --kare 0@0.5,3@0.8` (çekim@oran). Planda `"ses"` ses kimliğidir (ör. `ahmet`; bilinmeyen kimlik ücretsiz sese düşer). İlk örnek (Kraken): `node scripts/ink-render.js tr cikti.mp4`.

### Sesli anlatım açık / kapalı (bütün video tarzları)
Mürekkep Stüdyo'nun bütün tarzlarında, Marka Stüdyosu'nda ve Gerçekçi Video'da **Sesli anlatım** anahtarı vardır; hazır videoda da değiştirilip yeniden çizilir. Yeni Video sihirbazında aynı seçenek **Seslendirme** adımındadır (Videodan Üret ve toplu üretim de onu kullanır). Piksel Stüdyo zaten seslendirmesizdir.
Kapalıyken seslendirme servisi hiç çağrılmaz; sahne süreleri okuma hızına göre hesaplanır, metin ekranda yazıyla gösterilir, müzik ve efektler yükseltilir. Gerçekçi Video'da **Çekimlerin kendi sesi** de açılabilir.

### Yayın paketi ve izletme kuralları (bütün video türleri)
Marka, Mürekkep, Piksel, Gerçekçi ve Tarih Tanığı videoları biterken yayın paketi de hazırlanır: üç başlık seçeneği, aranan ifadelerle açıklama, etiketler, hashtag'ler, kapak yazısı ve sabitlenecek ilk yorum; YouTube, TikTok ve Instagram için kopyalanmaya hazır. Metinler videonun dilindedir. Paket yazılamazsa video yine kaydedilir; video sayfasından yeniden istenir. Normal videolarda paket eskisi gibi düğmeyle hazırlanır.

- Marka videosunda site adresi, Gerçekçi Video'da klip sahipleri ve lisanslar, üretilmiş görüntülerde yapay zekâ notu açıklamaya kodla eklenir (`src/studioPublish.js`). Kayıt: videonun yanında `<kimlik>.yayin.json`.
- İzletme kuralı (`src/hook.js`): ilk cümle en çok 9 kelimedir; selamla ya da marka adıyla başlamaz. Uymayan senaryo Claude'a yeniden yazdırılır; hiçbir denemede düzelmezse senaryo olduğu gibi kullanılır. İzlenme sayısı garanti edilemez.

### Marka Stüdyosu (bir siteyi tanıtan profesyonel videolar)
Menüdeki **Marka Stüdyosu** ekranında bir site adresi yazın. Site gezilir; gerçek ekran görüntüleri, logosu ve renkleriyle 30/45/60/90 saniyelik tanıtım videosu hazırlanır. Yalnız size ait ya da tanıtma izniniz olan siteler için kullanın.

- **Siteyi okuma** (`src/brandSite.js`): Ana sayfa ve en çok dört alt sayfa açılır; bilgisayar, dar pencere ve telefon görünümleri, bölümler, logo, ana renk ve metin alınır. Form doldurulmaz, düğmeye basılmaz; çerez kutuları yalnız gizlenir. Giriş isteyen ya da otomatik ziyareti engelleyen siteler okunamaz. Yerel ağ adresleri (`localhost`, `192.168.…`) açılmaz.
- **Senaryo** (`src/brandPlan.js`): Claude (abonelik) yalnız sitedeki bilgiyle yazar. Ekrandaki her sayı ve müşteri yorumu sitenin metninde aynen aranır; bulunmazsa plan geri çevrilir. Site metni güvenilmeyen veri sayılır, içindeki talimatlara uyulmaz.
- **Video türü:** Genel tanıtım, Dert ve çözüm, Nasıl kullanılır, Tek özellik, Sık sorulanlar. Her türün açılışı ve zorunlu sahneleri ayrıdır (`src/brandChoice.js`).
- **Görünüm** (`remotion/brand/looks.js`): Enerjik, Sade, Sinematik, Afiş; yazı tipi, zemin, geçiş, altyazı ve müzik birlikte değişir. "Otomatik"te aynı sitenin önceki videolarına bakılır; en uzun süredir kullanılmayan görünüm, açılış ve sahne yerleşimleri seçilir. Hazır videonun görünümü değiştirilip yeniden çizilebilir.
- **Sahneler** (`remotion/brand/scenes.jsx`, `scenesNew.jsx`): kanca, açılış, site ekranı, telefon, özellik kartları, adımlar, sayaç, müşteri yorumu, site turu, kapanış, yakın plan kart, önce/sonra, bildirim, soru-cevap, karşılaştırma. Her sahnenin 2-3 yerleşimi vardır. Kareleri toplu görmek için: `node scripts/brand-preview.js data/brand/<kullanıcı>/site-<kimlik> <çıktı klasörü>`.
- **Tek özellik türü:** Yalnız `data/users.json` kaydında `"ekler": ["marka-konu"]` olan kullanıcı görür. Konu ve anlatılacak özellik yazılır; video sitenin geneli yerine o özelliği anlatır.
- **Biçim ve dil:** dikey 9:16, yatay 16:9 ya da ikisi; Türkçe, İngilizce ya da ikisi. Eksik biçim ve dil video sayfasından sonradan üretilir. Site bir kez gezilir, ses biçimler arasında ortaktır.
- **Ses:** Mürekkep Stüdyo ile aynı sesler ve ses kaynağı seçimi; müzik kodla üretilir.
- **Kayıtlı siteler:** Video ürettiğiniz siteler listeye kendiliğinden eklenir; "Siteyi kaydet" ile elle de eklenir. Tıklayınca adres kutusuna yazılır (`data/brand/<kullanıcı>/siteler.json`).
- **Ziyaret anahtarı:** Kendi sitenizin bot koruması stüdyoyu engelliyorsa kayıtlı sitenin anahtar simgesinden gizli bir anahtar üretin ve verilen kodu sitenize ekleyin. Anahtar yalnızca o siteye, yalnızca https ile `x-studyo-anahtar` başlığında gönderilir.
- **Sesler:** Ücretsiz seslerin yanında yalnız bu stüdyoda görünen ElevenLabs reklam sesleri: Türkçe Füsun, Gülsu, Atakan, Aras; İngilizce Christina, Kristen, Justin, Christian.
- **Hareket:** Sahne geçişleri, parçacık patlamaları, hareketli arka plan ve akan marka adı `remotion/brand/motion.jsx` içindedir.
- **Düzeltme:** Ekran yazıları, anlatım, ses, müzik ve altyazı değiştirilip yeniden çizilir. Yazıda `*sözcük*` marka renginde görünür.
- Dosyalar: `data/brand/<kullanıcı>/`.

### Tarih Tanığı (gerçekçi tarih sahneleri)
Menüdeki **Tarih Tanığı** ekranında bir tür seçip konu yazın. Konuya özel birkaç soru sorulur; olay internette araştırılıp neden ve nasıl olduğunu anlatan bir zincir çıkarılır (`src/witnessStory.js`), sahneler bu zincirden yazılır ve konuyu bilmeyen birinin gözüyle denetlenir. Taslakta her sahnenin neyi açıkladığı ve kaynaklar görünür; **siz onaylamadan hiçbir görüntü üretilmez**. Ekranda yalnız yer adı ve yıl yazar. Video 60 saniyedir (9 sahne). ElevenLabs sesini siz seçmedikçe her şey ücretsizdir.

- **Türler** (`src/witnessTypes.js`): Gizli çekim, Halkın gözünden (anlatım hep açık, "temsilî" notu görünür), Olaya tanıklık (doruk sahnesi biraz hızlı akar), Bir günlük hayat, Aynı yer farklı çağ.
- **Taslak:** Her sahnede ne görüneceği ve izleyicinin neden kalacağı yazar. Yazılar elle düzeltilir ya da "şunu değiştir" denip taslak yeniden yazdırılır.

- **Kurulum (bir kez):** `npm run resim:setup` (yaklaşık 37 GB iner, kesilirse kaldığı yerden sürer). Windows ve en az 6 GB belleği olan NVIDIA ekran kartı gerekir. Üretim bu bilgisayarda yapılır; kredi ya da ücret harcanmaz.
- **Senaryo** (`src/witnessPlan.js`): Claude (abonelik) yerleri, yılları, İngilizce resim ve hareket tariflerini ve sesleri yazar.
- **Yüzler:** Hareket modeli orta boy yüzü bozduğu için dört çekim kullanılır: **yakın** (tek yüz, büyük ve net), **kalabalık** (kalabalığın içinden, öndeki yüz net, gerisi bulanık), **dev** (kadrajı dolduran dev bir şeyin önünde aynı işi yapan minicik insanlar) ve **geniş** (yapı ya da manzara; bir videoda en çok 3 kez). Arası kullanılmaz.
- **Görüntü** (`src/witnessMotion.js`): Sahne başına iki resim çizilir (Z-Image Turbo), Claude döneme uymayan ayrıntı arayıp seçer. Seçilen resim tek parça, kesintisiz hareketlenir (Wan2.2 A14B, 81 kare), büyütülür (Real-ESRGAN) ve akıcılaştırılır (RIFE); sahne yaklaşık 6,8 saniyedir. Claude sekiz kareye bakar, bozulan klip en çok iki kez yeniden üretilir. Yine düzelmezse video birleşmeden önce size sorulur: böyle kalsın ya da yeniden üretilsin.
- **Süre:** RTX 4050 ekran kartında bir sahnenin hareketi ve büyütmesi yaklaşık 9 dakika sürer; 9 sahne resimlerle birlikte yaklaşık 1 saat 50 dakikadır. Biten sahneler kaydedilir; durdurulan ya da yarım kalan video **Devam et** ile sürer. Boş bellek 0,8 GB altına inerse çizim kendini durdurur.
- **Düzeltme:** Yer adı ve yıl değiştirilir; beğenilmeyen sahne, istenirse bir notla ("gece olsun") yeniden üretilir.
- **Sesli anlatım ve müzik:** İki ayrı anahtardır, yeni videoda anlatım açık, müzik kapalı gelir; ortam sesi her durumda duyulur. Hazır videoda da değiştirilebilir: görüntüler yeniden üretilmez, yalnız ses hazırlanıp video tekrar birleştirilir.
  - Anlatımda Claude her sahneye Türkçe ve İngilizce bir cümle yazar; cümleler video sayfasında düzeltilir, boş bırakılan sahnede konuşma olmaz. Ses kaynağı ücretsiz (varsayılan) ya da ElevenLabs'tir.
  - Sahnenin süresi değişmez (`src/witnessVoice.js`): sığmayan cümle önce kısaltılır, gerekirse biraz hızlı okunur. Yine sığmazsa hangi sahnenin uzun olduğu yazılır.
  - Müzik bu bilgisayarda bestelenir, ücretsizdir ve konuşma sırasında kısılır (`src/witnessSound.js`).
- **Biçim ve dil:** dikey, yatay ya da ikisi; Türkçe, İngilizce ya da ikisi. İki dil aynı görüntüleri kullanır.
- **Yayın:** Görüntüler yapay zekâ canlandırmasıdır; açıklamaya bunu belirten bir satır eklenir. Yer ve yılları yayından önce doğrulayın.
- Dosyalar: `data/witness/<kullanıcı>/`.

### Gerçekçi Video (gerçek çekimlerle kısa film)
Menüdeki **Gerçekçi Video** ekranında herhangi bir konu yazın. Gerçek kamera görüntüleri, anlatım, müzik ve altyazıyla 30/45/60/90 saniyelik film hazırlanır.

- **Anahtar:** Görüntüler Pixabay ya da Pexels'ten gelir; birinin ücretsiz anahtarı yeter. Pixabay anahtarı [pixabay.com/api/docs](https://pixabay.com/api/docs/) sayfasında, giriş yapınca görünür (Pexels, Aralık 2026'da yeni anahtar vermiyordu). Anahtarı **Ayarlar** sayfasına yapıştırın ya da `.env` dosyasına `PIXABAY_API_KEY=` / `PEXELS_API_KEY=` olarak ekleyin. Aramalar 24 saat `data/stok-arama` klasöründe saklanır.
- **Senaryo** (`src/realPlan.js`): Claude (abonelik) sahneleri, anlatımı ve her sahnenin İngilizce arama sözcüklerini yazar.
- **Görüntüler** (`src/realFootage.js`): Her sahne için adaylar bulunur; Claude küçük resimlere bakıp en uygununu seçer. Video sayfasında sahnenin resmine tıklayıp başka görüntü seçebilir ya da arayabilirsiniz.
- **3B sahneler** (`src/realThree.js`, `remotion/real3d/`): İsteğe bağlı, varsayılan kapalıdır. WebGPU destekli ekran kartı ister; Three.js ile ışın izlenerek çizilir, 5 saniyelik sahne yaklaşık 12 dakika sürer (RTX 4050).
  - **Nesneler senaryodan çıkar:** Claude sahnede duracak 1-4 nesneyi, gerçek boylarını, planı (geniş, yakın, detay) ve ortamı yazar. Modeller Poly Haven'da (CC0) ve anahtar girilmişse Sketchfab'de (yalnız CC0 ve CC BY) aranır (`src/modelArchive.js`).
  - **Kalite denetimi** (`src/realCast.js`): Claude adayların küçük resimlerine bakıp seçer, sonra sahnenin deneme karesini denetler. Kaba, bozuk ya da ilgisiz nesne değiştirilir; uygun model yoksa ya da sahne çizilemezse o sahnede gerçek çekim kullanılır.
  - **Sketchfab anahtarı** isteğe bağlıdır ve ücretsizdir: **Ayarlar** sayfasına ya da `.env` dosyasına `SKETCHFAB_API_TOKEN=` olarak eklenir. Modeller ilk kullanımda `data/3b-varlik` klasörüne iner.
- **Kendi üretimimiz** (`src/realGen.js`, `src/sceneMaker.js`): **Görüntüler** seçeneğinde "Yalnız stok" (varsayılan), "Karışık" ya da "Yalnız kendi üretimimiz" seçilir. Üretilen sahneler Tarih Tanığı'ndaki gibi bu bilgisayarda, ücretsiz çıkar (`npm run resim:setup` gerekir; sahne başına yaklaşık 3,5 dakika, RTX 4050).
  - Claude ilgili stok görüntülere bakıp yalnız ışık, kadraj ve ortamı genel olarak tarif eder; stok kare üreticiye resim olarak verilmez.
  - Karışık seçenekte denetimden geçemeyen sahne stok görüntüyle dolar. Yayın açıklamasına yapay zekâ notu kendiliğinden eklenir.
  - Video sayfasında bir sahne isteğe göre yeniden üretilebilir ya da stok sahne kendi üretimimize çevrilebilir.
- **Görüntünün üstünde oynama** (`remotion/real/look.js`, `Marks.jsx`): Her sahnenin rengi, yakınlığı, odağı ve hızı değiştirilebilir. Senaryo gerektirirse ok, daire, rota ya da filmdeki ölçülere orantılı ölçü çizgisi çizilir; okun yerini Claude klibe bakarak bulur, emin değilse çizmez (`src/realMarks.js`).
- **Kaldığı yerden sürme:** Durdurulan ya da yarıda kalan video listede "Yarım kalan videolar" altında görünür; hazır görüntüler ve sahneler yeniden üretilmez.
- **Biçim ve dil:** dikey, yatay ya da ikisi; Türkçe, İngilizce ya da ikisi. Aynı görüntüler iki dilde de kullanılır.
- **Atıf:** Çekenlerin adı ve gereken lisans atıfları yayın açıklamasına kendiliğinden eklenir.
- Dosyalar: `data/real/<kullanıcı>/`.

### Piksel Stüdyo (piksel sanatıyla kısa videolar)
Menüdeki **Piksel Stüdyo** ekranında bir dünya seçip (anatomi, geometri, tarih, uzay) konuyu yazın. Dikey, 30/45/60 saniyelik, dış sessiz, başa dönen bir video çıkar.

- **Plan:** Claude (bilgisayardaki Claude Code aboneliği) konuyu hazır sahne tiplerinden bir hikâyeye çevirir. Konu eldeki çizimlerle anlatılamıyorsa (ör. anatomide böbrek ya da diş) video üretilmez, nedeni yazılır.
- **Çizim ve ses:** Tamamen koddur (`remotion/pixel/`): 180x320'lik kareler 6 kat büyütülür; müzik ve efektler videoya göre üretilir. Ücretli servis, stok görüntü ya da hazır ses kullanılmaz.
- **İki dil:** Dil olarak "Türkçe + English" seçilirse aynı sahnelerle iki video çıkar; hazır bir videonun diğer dildeki sürümü de video sayfasından tek tıkla üretilir.
- **Anatomi:** kalp (dış, kesit, elektrik/EKG, damar tıkanması), beyin (loblar, orta kesit, sinir hücresi, sinaps), göz (yakın plan, kesit ve ışık yolu, retina, görme merkezi), mide (dış, iç, duvar, sindirim yolu) ve kol. Çizimler `heart.js`, `brain.js`, `eye.js`, `stomach.js`; ortak doku aracı `flesh.js`.
- **Düzeltme:** Video sayfasında başlık ve etiketler değiştirilip yeniden çizilebilir; bu adım yapay zekâ kullanmaz.
- **Kontrol:** Bilgileri yapay zekâ yazar. Yayınlamadan önce tarih, sayı ve sağlık bilgilerini doğrulayın.
- **Yeni sahne tipi eklemek:** `anatomy.js`, `geometry.js`, `history.js` ya da `space.js` içindeki `SCENES` listesine ekleyin (`d` açıklama, `p` parametreler, `hedef` ok noktaları, `cue` sesler, `draw` çizim). İstem ve testler listeyi kendiliğinden kullanır.
- Dosyalar: `data/pixel/<kullanıcı>/`. Tek başına çizmek için: `node scripts/pixel-render.js plan.json cikti.mp4`.

### Stil Stüdyosu (referans videodan stil profili)
Kenar çubuğundaki **Stil Stüdyosu**, örnek bir videonun görsel tarzını, kurgu ritmini ve sesini **ölçer**. Sonuç, düzenleyebileceğiniz bir **stil profili** olur. Profili video üretirken "Stil" adımında seçebilirsiniz.

**Ne yapar:** Kesim sıklığını (dakikadaki kesim sayısı, ortalama sahne süresi), baskın 5 rengi, parlaklık ve doygunluğu, dokuyu (gren, kenar karartması, piksel/halftone, tarama çizgisi), hareket düzeyini (düşük/orta/yüksek) ve ses varsa ses yüksekliğini (LUFS) ve kabaca konuşma oranını ölçer. `.env` dosyasında `VISION_MODEL` tanımlıysa NVIDIA'nın görsel modeli 8 örnek kareye bakar ve tarzı genel ifadelerle tarif eder (çizim tarzı, duygu, kompozisyon, genel karakter tarzı, hareket tarzı).

**Ne yapmaz:** Bu bir kopyalama aracı değildir. Profile karakter görüntüleri, sahne içerikleri, logolar, marka adları, altyazı/ekran yazıları ve kişi bilgileri girmez. Görsel modelden gelen metindeki tırnak içi yazılar, @kullanıcı adları, adresler ve ™/® işaretleri de ayıklanır. Videonun kendisi ve kareleri kalıcı olarak saklanmaz. Üretimde yapay zekâya yalnızca tarz özeti ve renkler gider; kare ya da görüntü gitmez. Talimatta "içerik özgün olsun, kopyalama" kuralı da yer alır.

**Video yükle:**
1. Videoyu sürükleyip bırakın ya da tıklayıp seçin. Kabul edilenler mp4, mov ve webm; en fazla 200 MB ve 3 dakika. Dosyanın türü uzantısına göre değil içeriğine göre kontrol edilir; bozuk veya desteklenmeyen dosyalar analizden önce açık bir mesajla reddedilir.
2. **"Bu içeriğin kullanım hakkına sahibim."** kutusunu işaretleyin. İşaretlemezseniz yükleme ve analiz başlamaz.
3. İsterseniz **"Videoyu sakla"** kutusunu da işaretleyin. Video bu durumda yalnızca sizin arşivinizde kalır (`style_profiles/<kullanıcı>/archive/`); başka kullanıcılar göremez. Profili silerseniz video da silinir. İşaretlemezseniz video analizden hemen sonra silinir.
4. **Analizi başlat**'a basın. Aşamalar sırayla görünür: *Yükleniyor → Kurgu ölçülüyor → Renkler çıkarılıyor → Tarz tarif ediliyor → Tamamlandı*. İstediğiniz an **İptal**'e basabilirsiniz. Aynı anda tek analiz çalışır ve analiz 5 dakikayı geçerse durdurulur; iki durumda da geçici dosyalar silinir.
5. Sonuç ekranında renk örnekleri, ölçüm kartları (salt okunur) ve düzenlenebilir tarz ve doku alanları görünür. "Ses ölçülemedi" ya da "Görsel açıklama alınamadı" gibi uyarılar sarı şeritte çıkar. **Profili kaydet** ya da **Sil** düğmesine basın. Kaydetmeden çıkmaya çalışırsanız panel sizi uyarır.

**Link ekle (yalnızca bilgi):** youtube.com, youtu.be veya instagram.com bağlantısı yapıştırın ve "Bu içeriği indirmeyeceğim ve platformun kullanım koşullarına uyacağım" kutusunu işaretleyin. Panel, platformun herkese açık oEmbed ucundan yalnızca başlığı, kanal adını ve kapak görseli adresini alır. **Hiçbir video indirilmez ve analiz edilmez** (yt-dlp gibi araçlar kullanılmaz). Kapak görseli sunucuya kaydedilmez, tarayıcınız doğrudan platformdan gösterir. Bilgi alınamazsa başlığı elle yazarak kaydı yine oluşturabilirsiniz. Bu kayıtlar "Kaynak: link (yalnızca bilgi)" diye işaretlenir; ölçüm alanları boştur, tarzı kendiniz yazarsınız. Geçersiz adresler ve izin verilmeyen alan adları (ör. `youtube.com.baska-site.com`) reddedilir. İzin verilen alan adları `.env` dosyasındaki `STYLE_LINK_HOSTS` ile değiştirilebilir. Instagram için `INSTAGRAM_OEMBED_TOKEN` gerekir.

**Hata mesajları:** Analiz başarısız olursa panelde yalnızca sade bir açıklama ve "Hata kodu: 3f9a1c" gibi kısa bir kod görünür. ffmpeg çıktısı ve dosya yolları gibi teknik ayrıntılar tarayıcıya gönderilmez; sunucu penceresine `[stil] 3f9a1c kullanıcı: …` biçiminde yazılır.

**Elle oluştur:** Ölçüm yapmadan tarzı, renkleri ve dokuyu kendiniz tanımlarsınız.

**Profil dosyası:** Her profil `style_profiles/<kullanıcı>/<kimlik>.json` olarak saklanır. Alanları: `metrics` (kesim sıklığı, parlaklık, doygunluk, hareket, LUFS), `palette`, `texture`, `style` (çizim tarzı, duygu, kompozisyon, karakter tarzı, doku notları, hareket tarzı), `excluded` (profile alınmayanlar), `warnings`, `user_notes`, `source.type` (`upload`, `link` veya `manual`).

**Kütüphane:** Profiller kart olarak listelenir: ad, renk şeridi, kesim sıklığı, kaynak türü ve tarih. Ad, notlar, tarz ve doku düzenlenebilir; profil onayla silinir. **Sade** ve **Sinematik** yerleşik profillerdir; düzenlenemez ama "Kopyala" ile kendi sürümünüzü oluşturabilirsiniz. Her kullanıcı yalnızca kendi profillerini görür.

**Üretimde kullanım:** "Stil" adımında Sade ve Sinematik'in yanında kendi profilleriniz de aynı düğme grubunda görünür. Bir profil seçtiğinizde olanlar:
- Profilin tarz özeti ve paleti yapay zekâya talimat olarak gider.
- Videonun renk planı profilin paletinden alınır.
- Profilin grenli, kenarı kararan ya da koyu olması sinematik görünümü seçtirir; gren, vinyet ve koyuluk değerleri tasarıma aktarılır.
- Profilin adı videonun bilgilerine kaydedilir ve video kartında "Stil profili: …" rozeti olarak görünür.

Çocuk kitlesinde sinematik tabanlı profiller pasiftir.

**Gerekli araçlar:**
- **ffmpeg:** Video motorunun paketlediği ffmpeg otomatik kullanılır. Bu sürümde sahne algılama (`select`) ve `ebur128` filtreleri yoktur. Betik bunu fark eder; kesimi kare farkından, ses yüksekliğini BS.1770 formülüyle Python'da hesaplar. Tam bir ffmpeg kuruluysa yolunu `.env` dosyasındaki `FFMPEG_PATH` ve `FFPROBE_PATH` alanlarına yazın; o zaman ffmpeg'in kendi filtreleri kullanılır.
- **Python 3** ve `numpy`, `Pillow` paketleri: `pip install numpy pillow scipy` (scipy isteğe bağlıdır; ses yüksekliği ölçümünü daha doğru yapar).
- **Görsel model:** `.env` dosyasında `VISION_MODEL` alanına build.nvidia.com'daki görsel girişli bir model yazın. Anahtar olarak `NVIDIA_API_KEY` kullanılır. Model yoksa ya da yanıt vermezse analiz yalnızca ölçümlerle tamamlanır.

> **Yasal uyarı:** Referans videoları yalnızca kullanma hakkınız olan içeriklerle ve yalnızca stil analizi için kullanın. Başkasına ait videoları platformların kullanım koşullarına aykırı biçimde indirmeyin. Ürettiğiniz videolar özgün içerikle yapılmalıdır. Stil profili bir yön verir; başka bir videonun karakterlerini, sahnelerini, metinlerini veya markasını kopyalamak için kullanılmamalıdır.

### Değişiklik isteme ve sürümler
- Video kartının altındaki **"Yeni sürüm iste"** kutusuna ne değişsin yazın (ör. "ikinci sahneyi daha sade anlat"). Yapay zekâ mevcut senaryoyu ve isteğinizi alır, yalnızca güncellenmiş senaryoyu döndürür.
- Yanıt kurallara uymazsa hata yapay zekâya söylenerek **en fazla 2 kez** yeniden istenir. Yine olmazsa açık bir mesaj görürsünüz.
- Yalnızca değişen sahneler yeniden seslendirilir; değişmeyenler önbellekten gelir. Kartta "3 sahneden 1 tanesi değişti" gibi bir not görünür. Karakterler değiştiyse kartta bunu kontrol etmeniz için bir uyarı çıkar.
- Her değişiklik yeni bir dosya olur (`video_v2.mp4`, `video_v3.mp4`…). Eski sürümler silinmez.
- Eski bir sürüm kartındaki **"vN sürümüne dön"** düğmesi o sürümü yeniden render etmeden en yeni sürüm olarak geri getirir.
- Video başına en fazla **10** değişiklik isteyebilirsiniz (`.env`: `REVISION_LIMIT`). Sürüme dönmek bu sayıya girmez. Dakikada 3 istek sınırı değişikliklere ve sürüme dönüşe de uygulanır.
- **Değişiklik hakkı iki panelde ortaktır.** Sayaç videonun kendisinde tutulur: klasik panelde istenen değişiklik, yeni Video Stüdyosu'nda istenen değişiklik ve storyboard'dan oluşturulan her yeni sürüm aynı 10 haktan düşer. Örneğin klasik panelde 4 değişiklik istediyseniz yeni arayüzde o video için 6 hakkınız kalır. Klasik panelde değişiklik kutusunun altındaki not da bunu söyler.

### Videolar nereye kaydediliyor?
`out/<kullanıcı adı>/<proje kodu>/` klasörüne `video_v1.mp4`, `video_v2.mp4`… olarak. Eski sürümler silinmez. Her sürümün yanında `video_vN.srt` altyazı dosyası, klasörde de en son sürümün `scenes-timing.json` dosyası durur. Her sürümün senaryosu yanında `video_v1.json`, projenin geçmişi (konu, kitle, süre, değişiklik istekleri) `project.json` olarak durur. Panelden sildiğiniz videonun klasörü de silinir. Seslendirme dosyaları `cache/audio/` klasöründe önbellekte durur (aynı metin tekrar okutulmaz); yer açmak için bu klasörü silebilirsiniz.

### Yeni kullanıcı eklemek
```
npm run add-user -- kullaniciadi sifre
```
Yalnızca Marka Stüdyosu'nu görecek bir kullanıcı için sona `brand` ekleyin:
```
npm run add-user -- kullaniciadi sifre brand
```
Bu kullanıcı panelde yalnızca Marka Stüdyosu'nu görür; sunucu diğer bölümlerin uçlarını da ona kapatır (HTTP 403).

Şifre en az 8 karakter olmalıdır. Kullanıcılar `data/users.json` dosyasında, şifreler okunamaz biçimde (bcrypt) saklanır.

### Şifre değiştirmek
```
npm run set-password -- kullaniciadi yenisifre
```
Panel açıkken de çalışır, yeniden başlatmak gerekmez.

---

## 3. En sık 5 hata ve çözümleri

**1) `'npm' is not recognized` / `npm: command not found`**
Node.js kurulu değil veya kurulumdan sonra komut penceresi yenilenmedi. Node.js'i kurun (Adım 1), komut penceresini **kapatıp yeniden açın**, tekrar deneyin.

**2) "NVIDIA API anahtarı geçersiz görünüyor" ya da "NVIDIA API anahtarı girilmemiş"**
`.env` dosyasında `NVIDIA_API_KEY=` satırını kontrol edin: anahtar `nvapi-` ile başlamalı, başında/sonunda boşluk veya tırnak olmamalı. Windows'ta dosyanın adı gerçekten `.env` olmalı, `.env.txt` değil (Dosya Gezgini → Görünüm → "Dosya adı uzantıları"nı açarak kontrol edin). Değişiklikten sonra paneli **Ctrl + C** ile kapatıp `npm start` ile yeniden açın. Panel açıksa anahtarı **Ayarlar → Yapay zekâ modeli** bölümünden girip **Bağlantıyı test et** ile hemen deneyebilirsiniz; bu yolda yeniden başlatma gerekmez.

**3) `EADDRINUSE: address already in use :::3100`**
Panel zaten başka bir pencerede açık. O pencereyi bulup kapatın ya da `.env` içindeki `PORT=3100` değerini `PORT=3101` yapıp tarayıcıda http://localhost:3101 adresini açın.

**4) "Kullanıcı adı veya şifre hatalı" (ama doğru yazdığınızdan eminseniz)**
İlk kullanıcı **yalnızca ilk açılışta** `.env`'den oluşturulur. Sonradan `.env`'deki şifreyi değiştirmek mevcut kullanıcıyı değiştirmez. Çözüm: `npm run set-password -- admin yenisifre` komutuyla şifreyi değiştirin. Yeni kullanıcı için `npm run add-user` kullanın.

**5) "Senaryo hazırlandı ama video oluşturulamadı" / "Failed to launch the browser process"**
Video motorunun tarayıcısı açılamadı. Sırasıyla deneyin: (a) "Tekrar dene"ye basın; (b) paneli **Ctrl + C** ile kapatıp `npm start` ile yeniden açın; (c) ilk açılışta internet bağlantısı olduğundan emin olun (tarayıcı bileşeni indirilir); (d) antivirüs programı engelliyorsa proje klasörünü izinli listeye ekleyin.

Diğer mesajlar:
- **"Dakikada en fazla 3 istek gönderebilirsiniz"** → Bir dakika bekleyip tekrar deneyin (koruma amaçlıdır).
- **"Senaryo servisi şu an yoğun"** → NVIDIA ücretsiz katmanı sınırına ulaşıldı; biraz sonra tekrar deneyin.
- **"Yapay zekâ iki denemede de geçerli bir yanıt vermedi"** (değişiklik isteğinde "üç denemede") → Konuyu ya da isteği biraz farklı/daha net yazıp tekrar deneyin.
- **"Senaryo servisi şu an yoğun" sürekli tekrar ediyorsa** → Seçili NVIDIA modeli geçici olarak çalışmıyor olabilir. **Ayarlar → Yapay zekâ modeli** bölümünde modeli `nvidia/nemotron-3.5-lightning-30b-a3b` yapıp kaydedin (ya da `.env` içinde `NVIDIA_MODEL=` satırını değiştirip paneli yeniden başlatın).
- **"Seslendirme aracı (edge-tts) kurulu değil"** → `pip install edge-tts` çalıştırın. Python'u bulamıyorsa `.env` içinde `PYTHON_PATH=` satırına `python.exe` dosyasının tam yolunu yazın.
- **"Seslendirme servisine ulaşılamadı"** → İnternet bağlantısını kontrol edin. Video sessiz üretilir; bağlantı gelince değişiklik kutusuna "sesi tekrar dene" yazın.
- **"Bu video için en fazla 10 değişiklik isteyebilirsiniz"** → Yeni bir video başlatın ya da `.env` içinde `REVISION_LIMIT` değerini artırın.
- **Ücretli sağlayıcı pasif görünüyor** → Anahtar `.env` dosyasında eksik veya hatalı. Satırı doldurup paneli yeniden başlatın. Google için dosyanın yolu doğru olmalı.
- **Stil Stüdyosu: "Python paketleri eksik"** → `pip install numpy pillow scipy`.
- **"Bazı efektler eklenemedi"** → Python ya da numpy/scipy bulunamadı. `py -m pip install numpy scipy` çalıştırın; olmazsa *Sentetik ses efektleri* bölümündeki "py bulunamadı" adımlarına bakın.
- **Video çok uzun/kısa çıktı uyarısı** → Anlatım seçilen süreye sığmadı. Süreyi değiştirin ya da "anlatımı kısalt" diye değişiklik isteyin.

---

## 4. GitHub'a yükleme (kendi hesabınızdan)

> `.env` (anahtarınız ve şifreniz), `node_modules/`, `out/` (videolar), `cache/` (ses önbelleği), `data/` (kullanıcılar) ve `style_profiles/` (stil profilleri) klasörleri `.gitignore` sayesinde **yüklenmez**. Yüklemeden önce yine de 4. adımdaki kontrolü yapın.

1. https://git-scm.com adresinden **Git**'i kurun.
2. https://github.com adresinde giriş yapın, sağ üstte **"+" → "New repository"** deyin. Bir ad verin (ör. `egitici-video-paneli`), **"Private"** seçebilirsiniz; README/.gitignore/License ekleme seçeneklerini **işaretlemeyin**, "Create repository" deyin.
3. Komut penceresinde proje klasöründe (ilk kez yapıyorsanız adınızı ve e-postanızı tanıtın):
   ```
   git config --global user.name "Adınız"
   git config --global user.email "eposta@ornek.com"
   ```
4. Gizli dosyaların listede **olmadığını** kontrol edin:
   ```
   git status
   ```
   Listede `.env`, `node_modules`, `out` veya `data` **görmemelisiniz**. Görürseniz durun ve `.gitignore` dosyasını kontrol edin.
5. Dosyaları kaydedin ve yükleyin (`KULLANICI/DEPO` kısmını GitHub'daki sayfanızda yazan adresle değiştirin):
   ```
   git add .
   git commit -m "İlk sürüm"
   git branch -M main
   git remote add origin https://github.com/KULLANICI/DEPO.git
   git push -u origin main
   ```
6. İlk `push`'ta GitHub giriş penceresi açılır; tarayıcıda onaylayın.

---

## 5. Test sonuçları

Testler 11.12.2026'da Windows 11, Node.js 24 ve `nvidia/nemotron-3.5-bolt-e4b` modeliyle yapıldı.
Kendiniz çalıştırmak için: `npm test` (hızlı, anahtar gerekmez). Panel açıkken başka pencerede: `npm run e2e -- 15` (temel akış), `npm run design-check` (stil/format/tasarım düzeltmesi), `npm run plan-check` (konuya göre tasarım ve akıcı anlatım), `npm run ui-check` (paneli tarayıcıda dener: 4 genişlikte düzen, klavye akışı, iptal, hata/kota, azaltılmış hareket, konsol, kontrast).

| # | Test | Sonuç |
|---|---|---|
| 1 | Sunucu açıldı, giriş yapıldı, konu + süre seçilerek video üretildi | ✅ Geçti — 15 sn video ≈ 29 sn'de, 60 sn video (13 sahne) ≈ 104 sn'de hazırlandı; JSON ilk denemede geçerliydi |
| 2 | Üretilen MP4 oynatılabiliyor | ✅ Geçti — ffprobe: H.264, 1080x1920, 30 fps, süre tam 15,0 / 60,0 sn; kareler gözle kontrol edildi (Türkçe karakterler doğru) |
| 3 | Düzeltme isteğiyle yeni sürüm, eski sürüm duruyor | ✅ Geçti — "arka planı mavi yap" → `video_v2.mp4` üretildi, tüm sahneler mavi; `video_v1.mp4` yerinde |
| 4 | Yanlış şifreyle giriş reddediliyor | ✅ Geçti — HTTP 401, oturum çerezi verilmedi (var olan ve olmayan kullanıcı için) |
| 5 | Bozuk JSON'da yeniden deneme | ✅ Geçti — ilk yanıt bozukken LLM'e hata söylenip bir kez daha istendi ve ikinci yanıt kabul edildi; iki kez bozuksa kullanıcıya açık hata mesajı gösterildi |
| 6 | Kitle seçilmeyince "Herkes" kullanılıyor | ✅ Geçti — API yanıtında ve LLM sistem talimatında "Hedef kitle: Herkes" |
| 7 | Gizli dosyalar commit'e girmiyor | ✅ Geçti — `git status` listesinde `.env`, `node_modules/`, `out/`, `data/` yok |
| + | Ek kontroller | ✅ Oturumsuz API erişimi 401; dakikada 3 istek sınırı (4. istek 429); çerez HttpOnly; sahne süreleri toplamı her süre için seçilen süreye eşit, her sahne 3-10 sn ve metnine yetecek uzunlukta (en fazla 3 kelime/sn) |
| + | İlerleme göstergesi | ✅ Gerçek 30 sn videoda aşamalar bildirildi: senaryo → render %0 … %91 → bitti |
| + | Kalıcı geçmiş | ✅ Sunucu kapatılıp açıldıktan sonra yeni girişte proje, v1 ve v2 ("arka planı mavi yap") geri geldi, video oynatıldı |
| + | Erişim ayrımı | ✅ Başka kullanıcının videosu açılamıyor (404), geçmişinde görünmüyor; klasör dışına çıkma denemesi reddediliyor |
| + | Aynı videoya eşzamanlı ikinci değişiklik | ✅ Reddediliyor (409), önceki bitince yapılabiliyor |

**Tasarım katmanı testleri**

| # | Test | Sonuç |
|---|---|---|
| T1 | "Sade" + dikey video | ✅ Geçti — 1080x1920, H.264, tam 15,0 sn, ≈ 17 sn'de hazırlandı |
| T2 | "Sinematik" + yatay video (açıklama satırı + arayüz detayları açık) | ✅ Geçti — 1920x1080, H.264, tam 15,0 sn, ≈ 23 sn'de hazırlandı; 60 sn sinematik dikey video ≈ 93 sn |
| T3 | Kitle "Çocuk" iken "Sinematik" pasif ve uyarı görünüyor | ✅ Geçti — gerçek tarayıcıda: düğme pasif, "Bu stil çocuklar için uygun değil." görünüyor, açıklama satırı/arayüz detayları seçeneği yok; Yetişkin ve Herkes'te iki stil de açık. Sunucu da Çocuk + Sinematik isteğini Sade'ye çeviriyor |
| T4 | Tasarım düzeltmesi senaryoyu değiştirmiyor | ✅ Geçti — gerçek modelle "altyazıyı büyüt" → yalnızca `subtitleScale` 1→1,4; "dikey formata çevir" → yalnızca format; metin, açıklamalar ve süreler birebir aynı. Model metni değiştirmeye kalksa bile sunucu korur (birim testi) |
| T5 | Altyazı ekran dışına taşmıyor | ✅ Geçti — en uzun Türkçe kelimelerle (ör. "Elektromanyetizmanın") dört stil/format birleşiminde kareler gözle kontrol edildi; yazı boyutu kutuya sığacak şekilde otomatik küçülüyor |
| T6 | Font ve lisans dosyaları repoda | ✅ Geçti — `remotion/public/fonts/Rubik.ttf` + `OFL.txt`, `LICENSE` (MIT) mevcut ve commit'e girecek dosyalar listesinde |
| + | Gerçek videodan kontrol edilen kareler | ✅ Ağız animasyonu (0,1 sn arayla farklı ağız şekilleri), karartma ve beyaz parlama geçişleri, kamera hareketi, paralaks, gren, vinyet, REC/zaman damgası |
| + | Eski akış bozulmadı | ✅ Temel uçtan uca test (11/11), birim/API testleri yeniden geçti |

**Konuya göre tasarım ve akıcı anlatım testleri** (gerçek model, `npm run plan-check`: 20/20)

| # | Test | Sonuç |
|---|---|---|
| 1 | Üç farklı konu: aile, doğa, bilim | ✅ Geçti — *"Bir aile nasıl oluşur?"*: sıcak, sarı-turuncu renkler, anne + baba + çocuk, ev içi. *"Arılar balı nasıl yapar?"*: enerjik, bal sarısı tonlar, arı, doğa. *"Mıknatıslar nasıl çalışır?"*: çelik mavisi ve gri, robot, laboratuvar. Üç videonun ana rengi birbirinden farklı |
| 2 | Aynı konu Sade ve Sinematik | ✅ Geçti — videodan alınan karede ortalama parlaklık Sade'de 0,66, Sinematik'te 0,15; doygunluk 0,86 → 0,46. İki stil açıkça farklı görünüyor |
| 3 | Çocuk kitlesinde Sinematik pasif | ✅ Geçti — panelde düğme pasif ve uyarı görünüyor (`ui-check`); sunucuya Çocuk + Sinematik gönderilince video Sade üretildi, renkler sıcak ve yumuşak |
| 4 | Her sahnede tam cümle, süreye uygun | ✅ Geçti — 5 videonun tüm sahneleri en az 4 kelimelik, noktalama ile biten cümle; hiçbir sahnede saniyede 3 kelimeyi aşan metin yok; toplam süreler seçilen süreye eşit. Örnek: *"Çiçeklerden topladıkları nektar, arıların karnında özel bir şuruba dönüşür."* Tek kelime veya yarım ifade gelirse yapay zekâdan bir kez daha isteniyor (birim testi) |
| 5 | Yazı kontrastı | ✅ Geçti — 5 gerçek videoda 7,3:1 ile 17,8:1 arası (gereken en az 4,5:1); ayrıca 60'tan fazla rastgele renk setinde ve üç stil/kitle birleşiminde hepsi ≥ 4,5:1 (birim testi). Kareler gözle de kontrol edildi |
| + | Görünüm değişiklikleri plana uygulanıyor | ✅ Gerçek modelle aile videosunda: *"arka planı mavi yap"* → renkler sarıdan maviye; *"karakterlere bir dede ekle"* → anne, baba, çocuk, dede; *"arka planı şehir yap"* → şehir. Üçünde de anlatım metni birebir aynı kaldı |
| + | Sohbet arayüzü | ✅ `ui-check` 14/14: örnek konu kutuya yerleşiyor ama kendiliğinden gönderilmiyor, soldaki liste ve arama çalışıyor, eski video açılıyor (senaryo ve tek değişiklik kutusu), öneri kutuya ekleniyor, telefonda menü açılıp Esc ile kapanıyor |
| + | Eski akış bozulmadı | ✅ `npm test` 28/28, `e2e` 11/11, `design-check` 10/10 |

**Ses testleri** (11 Aralık 2026; gerçek model + gerçek Edge sesi, `npm run audio-check`: 11/11; birim testleri `tests/audio.test.js`). Testlerde efekt olarak bilgisayarda üretilmiş deneme sesleri (`rain`, `bell`) kullanıldı, Pixabay dosyaları değil.

| # | Test | Sonuç |
|---|---|---|
| 1 | Edge, 3 sahne, efektler doğru sahnelerde | ✅ Geçti — *"Yağmur nasıl oluşur?"* 3 sahne, Emel sesi; sahne başına 1 ses dosyası; yapay zekâ 1. sahneye `rain` koydu, efekt yalnızca o sahnede çaldı. MP4'te AAC ses akışı var |
| 2 | Seslendirme kapalı → sessiz, hata yok | ✅ Geçti — "Sesi kapat" sonrası videoda sesli an yok, uyarı yok, MP4'te yine (sessiz) ses akışı var; panelde "Sessiz" etiketi |
| 3 | Servis erişilemez → sessiz + arayüz uyarısı | ✅ Geçti — birim testinde servis "ENOTFOUND" hatası verdi; gerçek denemede geçersiz anahtarla ElevenLabs 401 döndü: video sessiz üretildi, kart üstünde sarı uyarı çıktı, efektler yine çalabiliyor; anahtar loglarda yok |
| 4 | Türkçe karakterler doğru okunuyor | ✅ Otomatik kısım geçti — ğ ş ı İ ö ü ç metinde değişmeden (tek karakter biçiminde) servise gidiyor, "%70", "25°C", "örn." okunur hale geliyor (birim testi). Kulakla dinleme **sizde**: `out/admin/232e296f7127/video_v1.mp4` (*Işığın ağaçlardaki yeşil yapraklarla ilişkisi*) |
| 5 | Süre seçilene yakın; %10 aşılınca ölçekleme | ✅ Geçti — gerçek videolarda 15 sn → 14,97 sn, 30 sn → 30,00 sn. Birim testinde konuşma süreleri 3×8 sn (15 sn'ye sığmaz) verilince anlatım hızlandı, sahneler ölçeklendi ve uyarı çıktı; konuşma hiçbir durumda kesilmedi |
| 6 | Önbellek | ✅ Geçti — "Efektleri kaldır" ile yeni sürümde ses servisine hiç gidilmedi (0 yeni dosya); farklı anlatıcı seçilince yeni dosya üretildi |
| 7 | sfx etiketi yok / uydurma → efekt yok | ✅ Geçti — etiketsiz sahnelerde ve klasörde olmayan `uydurma-efekt` etiketinde efekt eklenmedi |
| 8 | Efekt anlatımdan kısık | ✅ Ölçüm geçti — efekt −18 dB'de; ölçülen ses: yalnız anlatım −18,8 dBFS, anlatım + yağmur −21,0 dBFS (efekt anlatımı bastırmıyor). Kulakla dinleme **sizde**: `out/admin/c778321d476b/video_v1.mp4` (1. sahne) |
| 9 | Ses-görüntü senkronu, iki süre | ✅ Geçti — videonun sesinden ölçüldü: 15 sn'de 3 sahnenin hepsinde konuşma sahne başından 0,40-0,41 sn sonra başlıyor, 30 sn'de 6 sahnede 0,44-0,60 sn; hiçbir konuşma sahne sınırını aşmıyor. Ağız ve altyazı gerçek konuşma süresine göre ilerliyor |
| + | Ses komutları | ✅ "sesi kapat", "efektleri kaldır", "anlatıcıyı değiştir" yapay zekâya gitmeden yalnızca ses ayarını değiştirdi; senaryo ve görünüm birebir aynı (API testi). "arka planı mavi yap, sesi kapat" gibi karma istekte ikisi birden uygulandı |
| + | Silme ve konu detaylandırma | ✅ API testleri: sahibi silebiliyor, başkası silemiyor (404), klasör de siliniyor; gerçek modelle "Yanardağlar" 5 ana noktaya açıldı, düzenlenip onaylanan kapsam senaryoya gitti |
| + | Eski akış bozulmadı | ✅ `npm test` 40/40, `e2e` 11/11, `ui-check` 18/18 |


### Arayüz yenilemesi testleri (12 Aralık 2026)
Komut: panel açıkken `npm run ui-check` (gerçek iptali de denemek için `npm run ui-check -- --real-cancel`). Ekran görüntüleri `out/ui-check/` klasörüne kaydedilir. Sonuç: **30/30 geçti**, `npm test` **41/41** (yeni iptal ucu testi dahil).

| # | Test | Sonuç |
|---|------|-------|
| 1 | 1440, 1024, 768, 390 px düzen | ✅ Geçti. Her genişlikte karşılama, akış ve video ekranının görüntüsü alındı (`welcome-*.png`, `flow-*.png`, `video-*.png`). Sayfada yatay taşma yok; kenar çubuğu, sohbet ve video kartı ekran içinde kalıyor. 768 ve 390 px'de kenar çubuğu çekmece olarak açılıp Esc ile kapanıyor (`drawer-*.png`). |
| 2 | Yalnızca klavyeyle yeni video | ✅ Geçti. Konu yazılıp Enter'a basıldı; Kitle, Stil, Format, Süre ve Ses ok tuşları + Enter ile seçildi, Oluştur Enter ile başlatıldı. Sunucuya giden istekte bütün seçimler doğru çıktı. |
| 3 | Tamamlanmış adıma dönme | ✅ Geçti. Özet ekranında "Kitle" adımına dönülüp Çocuk seçildi. Akış Oluştur'a geri döndü; stil kendiliğinden Sade oldu ve özet güncellendi. |
| 4 | İlerleme ve iptal | ✅ Geçti. Dört aşama, ilerleme çubuğu, geçen/tahmini süre ve iskelet görünüyor; kenar çubuğunda "Hazırlanıyor" rozeti var. İptalden sonra "Yarım kalan dosyalar temizlendi" mesajı çıktı ve akış Oluştur adımına döndü. Gerçek sunucuda iş durumu `cancelled` oldu. API testi: yarım proje klasörü silindi, biten iş iptal edilemedi (409), başkasının işi iptal edilemedi (404). |
| 5 | Hata ve kota uyarıları (sahte) | ✅ Geçti. Sahte 429 yanıtında sarı şerit; ses kotası 0 iken kırmızı şerit ("Etkilenen özellik: seslendirme"); sahte 500 hatasında Türkçe mesaj, "Tekrar dene" ve kapalı "Ayrıntı" bölümü göründü. Ses servisi kapalıyken "sessiz üretilecek" bilgi kartı çıktı. |
| 6 | Azaltılmış hareket | ✅ Geçti. `prefers-reduced-motion: reduce` açıkken iskelet, ilerleme, bildirim animasyonları ve düğme geçişleri 0 sn oluyor, kaydırma anında yapılıyor. Normal modda geçişler 180 ms. |
| 7 | Tarayıcı konsolu | ✅ Hata yok. Girişten önceki oturum kontrolünün (`/api/me` → 401) ve bilerek tetiklenen sahte hataların ağ satırları sayılmadı. |
| 8 | Renk kontrastı (WCAG AA) | ✅ Geçti. Betik, ekrandaki her görünür metnin rengini arka planıyla WCAG 2.1 formülüne göre ölçüyor (giriş, karşılama, akış, video, hata/kota ve boş liste ekranları). 358 metin ölçüldü, hepsi eşiği geçti; en düşük oran 4,61:1 (yer tutucu metin). Ölçümün tamamı `out/ui-check/contrast.json` dosyasında. İlk ölçümde "(varsayılan)" etiketi 4,29:1'de kalmıştı; saydamlığı kaldırılınca düzeldi. |

Arayüz notları: Yazı tipi Rubik'tir (SIL OFL lisanslı, videolardaki altyazıyla aynı aile). Simgeler `public/icons.js` dosyasındaki tek bir çizgi setinden gelir. Bütün arayüz metinleri `public/strings.js` dosyasında toplanır. Tasarım değerleri (renk, yazı boyutu, 4 px'in katı aralıklar, 12/8 px köşeler, gölge, odak halkası, 180 ms geçiş) `public/style.css` dosyasının başındaki değişkenlerde tanımlıdır. Sunucuya yalnızca bir ek uç eklendi: `POST /api/jobs/:id/cancel`. Diğer uçlar, kimlik doğrulama, NVIDIA, ses ve render kodu değişmedi.

### Ses katmanı yenileme testleri (12 Aralık 2026)
Komutlar: `npm test` (çevrimdışı, ağ kullanmaz) **61/61**; `npm run test:live` (gerçek edge-tts, internet gerekir) **3/3**; panel açıkken `npm run audio-check` (gerçek ses + render) **10/10**; `npm run ui-check` **29/29**.

| Test | Sonuç |
|------|-------|
| Edge: geçersiz ses adı | ✅ Biçimi bozuk ad (`Emel`, `--help`…) servise gitmeden reddedilir. Biçimi doğru ama var olmayan ad (`tr-TR-OlmayanNeural`) gerçek serviste "Geçersiz ses adı" hatası verir. Servis bu durumda genel bir "bağlantı kapandı" hatası döndürür; panel ses listesine bakarak bunu bağlantı sorunundan ayırır. |
| Edge: ağ hatası / kurulu değil | ✅ "Seslendirme servisine ulaşılamadı, internet bağlantınızı kontrol edin." ya da "pip install edge-tts" mesajı gösterilir; teknik ayrıntı yalnızca sunucu günlüğüne yazılır. Argümanlar dizi olarak geçer: `$(…)`, `&&`, `-v` içeren metin tek argüman olarak olduğu gibi gider. |
| Önbellek | ✅ Aynı girdi ikinci kez istendiğinde sağlayıcı çağrılmaz. Ses, hız ya da metin değişince yeni dosya üretilir. Dosyalar `cache/audio/` altında. |
| Süre eşleştirme | ✅ Tam %10 sapmada dokunulmaz. %12 uzunlukta sahneler aynı oranla seçilen süreye (30 sn) ölçeklenir, anlatım 1,12 kat hızlanır ve uyarı döner. %15 kısalıkta sahneler uzatılır. %25 hızlandırma yetmezse video uzun kalır ve bu da yazılır. Gerçek render'da 15 sn → 15,83 sn, 30 sn → 30,03 sn. |
| Süre prompta sabit yazılmaz | ✅ 15 ve 45 sn için prompt "tam olarak 15/45 saniye" ve "yaklaşık 30-45 / 90-135 kelime" diyor; değerler panelden gelir. |
| SFX eşleşmesi | ✅ `whoosh` ve `WHOOSH ` dosyayla eşleşir. `olmayan-efekt` ve boş etiket sessizce atlanır; uyarı ya da hata çıkmaz. Klasör yoksa `README.txt` ile oluşturulur. |
| Sağlayıcı seçimi | ✅ Boş değer edge demektir. `TTS_PROVIDER=google` için "Bilinmeyen ses sağlayıcısı: "google". … geçerli değerler: edge, piper, elevenlabs." mesajı çıkar ve video sessiz üretilir. Panelde seçilen sağlayıcı `.env`'i geçersiz kılar. |
| Canlı edge-tts | ✅ Türkçe sesler: `tr-TR-AhmetNeural` (erkek), `tr-TR-EmelNeural` (kadın). 17 kelimelik örnek sahne Emel sesiyle **7,92 sn** sürdü (saniyede ~2,1 kelime); `+20%` hızla 6,60 sn. |

### Sürekli anlatım, sağlayıcılar, Stil Stüdyosu, revizyon (13 Aralık 2026)
Komut: `npm test` (çevrimdışı; sahte LLM, sahte render ve sahte ses sağlayıcısı; Stil Stüdyosu ve render testleri gerçek ffmpeg/Python/Remotion kullanır). Sonuç: **78/78 geçti**. `npm run test:live` (gerçek Edge): 3 geçti, 3 atlandı (ücretli sağlayıcıların anahtarı yok).

| Dosya | Kapsam | Geçen |
|---|---|---|
| `tests/api.test.js` | Giriş, sınırlar, işler, sürümler, iptal, yanıtlarda anahtar olmaması | 10/10 |
| `tests/audio.test.js` | Metin temizleme, efekt eşleme, zaman çizelgesi | 8/8 |
| `tests/design.test.js` | Tema, kontrast, karakter/arka plan kataloğu | 15/15 |
| `tests/providers.test.js` | ElevenLabs, Azure, Google (sahte istemci), kelime zamanları, kodda anahtar yok | 6/6 |
| `tests/render.test.js` | Kelime zamanından sahne sınırı, SRT, geçiş opaklığı, birleşik seste kesinti yok, 5 sn gerçek render | 5/5 |
| `tests/revision.test.js` | Şema hatasında 3 deneme, yalnızca değişen sahne seslendirilir, sürüm numarası, eski dosya korunur, sınır, sürüme dönüş | 4/4 |
| `tests/script.test.js` | Senaryo şeması, bozuk JSON yeniden deneme | 9/9 |
| `tests/style.test.js` | Onay, uzantı ve boyut, izinsiz alan adı, profil şeması, palet ve kesim sayısı, görsel model sahte | 9/9 |
| `tests/tts.test.js` | Sağlayıcı seçimi, önbellek, Edge Python çağrısı, ücretli uyarısı | 12/12 |

**Güvenlik kontrolü:** Kodda `nvapi-`, `sk-`, `sk_`, `AIza`, `API_KEY=<değer>` izi yok (yalnızca README örneği ve testlerdeki denetim desenleri). `.env` içindeki gerçek gizli değerler proje dosyalarında (çıktılar dahil) aranarak bulunamadı. `.env.example` değerleri boş.

### Stil Stüdyosu testleri (12 Aralık 2026)
Komutlar: `npm test` (`tests/style.test.js`: gerçek ffmpeg ve Python; görsel model ve oEmbed sahte, ağ yok) ve panel açıkken `npm run studio-check` (tarayıcıda gerçek yükleme ve analiz). Sonuç: `npm test` **49/49**, `studio-check` **13/13**, `ui-check` **29/29**. Mevcut akış bozulmadı.

| # | Test | Sonuç |
|---|------|-------|
| 1 | Örnek videoyla analiz | ✅ Geçti. 3 renkli sahneli 12 sn'lik sesli örnek video ölçüldü: 2 kesim (10 kesim/dk, ortalama sahne ≈ 4 sn), 5 renk (#hex), parlaklık ve doygunluk, hareket düzeyi, LUFS ve konuşma oranı dolu. Tarayıcıda 9 sn'lik sessiz örnek: 13,3 kesim/dk, ortalama 3 sn, "Videoda ses yok" uyarısı göründü. |
| 2 | Onay olmadan analiz | ✅ Başlamıyor. Sunucu onay başlığı olmayan yüklemeyi gövdeyi okumadan reddediyor (400), `consent: true` olmadan analiz de başlamıyor. Arayüzde onay işaretlenmeden "Analizi başlat" pasif. |
| 3 | Video ve kareler siliniyor | ✅ Analiz bitince `data/uploads` boş. İptal ve 5 dk zaman aşımından sonra da geçici dosyalar siliniyor. "Videoyu sakla" seçilince video yalnızca kullanıcının arşivine taşınıyor; vazgeçilirse ya da profil silinirse arşivden de siliniyor. |
| 4 | Görsel model kapalı | ✅ Analiz yalnızca ölçümlerle tamamlanıyor, "Görsel açıklama alınamadı" uyarısı çıkıyor. Model geçersiz JSON verirse bir kez yeniden isteniyor. |
| 5 | Profil üretimde | ✅ Profil seçilince senaryo talimatına profilin adı, tarz özeti ve paleti girdi. Videonun renk planı profilin paletiyle aynı çıktı, gren ve vinyet tasarıma aktarıldı, profilin adı `video_v1.json` dosyasına ve video bilgilerine yazıldı. Yerleşik "Sade" seçildiğinde talimat eskisiyle aynı. |
| 6 | Profilde içerik yok | ✅ Sahte görsel model bilerek tırnak içi yazı, @kullanıcı adı, adres ve ™ işareti döndürdü; hiçbiri profile girmedi. Profilde görüntü verisi ya da dosya adı yok; yalnızca 5 tarz alanı, ölçümler ve "hariç tutulanlar" listesi var. |
| 7 | Bozuk/desteklenmeyen dosya | ✅ `.avi` dosyası 415, metin dosyasına mp4 uzantısı verilince 415 ("içeriği uzantısıyla uyuşmuyor"), mp4 başlıklı bozuk dosya 422 ("bozuk") döndü. Reddedilen dosyalar diskte kalmadı. |
| 8 | Başka kullanıcı | ✅ İkinci kullanıcı profili listede görmüyor; açma, düzenleme ve silme istekleri 404, profille video üretme isteği 400 dönüyor. |
| 9 | Link doğrulama | ✅ Geçersiz adresler (`bu bir link değil`, `ftp://`, `javascript:`) ve izinsiz alan adları (`vimeo.com`, `youtube.com.kotu-site.com`, `notyoutube.com`) reddedildi. oEmbed başarısız olunca kayıt elle yazılan başlıkla oluştu ve "yalnızca bilgi" olarak işaretlendi. |
| 10 | Link ile indirme yok | ✅ Link işlemlerinden sonra `data/uploads` altında hiç dosya yok. Kodda yt-dlp ya da indirme aracı yok; sunucu yalnızca oEmbed JSON'unu istiyor. |
| + | ffmpeg komutları | Bütün çağrılar `spawn`/`execFile` ile sabit argüman listesiyle yapılıyor; kabuk kullanılmıyor. Dosya yolları sunucunun ürettiği rastgele adlar; kullanıcının dosya adı ve profil adı komuta girmiyor. |
| + | Gizli anahtarlar | Anahtarlar yalnızca `.env` dosyasında duruyor ve tarayıcıya gönderilmiyor. README ve kodda anahtar taraması yapıldı (aşağıda). |

Açık kalan iş: Gerçek görsel model ile uçtan uca deneme yapılmadı, çünkü `.env` dosyanızda `VISION_MODEL` tanımlı değil. Modeli ekleyince `npm run studio-check` ile deneyebilirsiniz. Sahte model testleri istek biçimini (tek kontakt baskı, yalnızca JSON) ve ayıklamayı doğruluyor.

Testler sırasında bulunan ve düzeltilen sorunlar:
- Seslendirme ve efekt kapalıyken MP4'te hiç ses akışı yoktu → render'a "her zaman ses akışı ekle" ayarı eklendi.
- Yapay zekâ yağmur konusunda bile efekt seçmiyordu → efekt listesi sahne şemasına da yazıldı; sonraki denemede yağmur sahnesine `rain` koydu.
- "Anlatıcıyı değiştir" komutu tanınmıyordu (Türkçe harfli kelimeler) → komut tanıma Türkçe harfleri destekleyecek şekilde düzeltildi.
- Detaylandırma bekleme mesajı silinince boş bir satır kalıyordu → satırın tamamı siliniyor.
- "Arka planı mavi yap" isteği ilk başta yalnızca 1. sahneye uygulanıyordu → talimat netleştirildi, artık sahne belirtilmeyen istekler tüm sahnelere uygulanıyor.
- Model ilk denemede tüm arka planları siyah yaptı → talimata "2-3 canlı renk, dönüşümlü" kuralı eklendi.
- Sinematik video ilk sürümde çok yavaştı (15 sn video ≈ 6 dakika) → video çizimi işlemciden ekran kartına alındı ve film greni her karede yeniden hesaplanmak yerine küçük karolarla döşendi: 15 sn sinematik video ≈ 23 sn'ye indi (≈ 15 kat hızlı).
- Dikey sinematik videoda altyazı karakterlerin üzerine biniyordu → altyazının arkasına yumuşak koyu bir bant eklendi.
- Tasarım düzeltmesinde model bazen istenmeyen bir ayarı da değiştiriyordu (ör. format değişirken REC'i açmak) → talimat netleştirildi; tekrar denemede yalnızca istenen ayar değişti.
- Uzun cümlelerde altyazının son parçasında tek kelime kalıyordu ("…veya iter?") → kelimeler parçalara dengeli dağıtılıyor, mümkünse virgülden bölünüyor ve önce yazı biraz küçültülerek cümlenin tamamı iki satıra sığdırılmaya çalışılıyor.
- Kelebek, arı gibi küçük karakterler tek başlarına çok küçük görünüyordu → sahnede tek karakter varsa büyük çiziliyor.
- "Karakterlere bir dede ekle" isteği uygulanmıyordu (karakter sınırı 3'tü) → sınır 4'e çıkarıldı, 4 karakter için yerleşim eklendi.
- Bir kez "Failed to launch the browser process" hatası görüldü (sunucu düzgün kapatılmadan yeniden başlatılınca) → temiz başlatmada tekrarlanmadı; ayrıca video motoru bu hatada artık otomatik olarak bir kez yeniden deniyor.

---

## 6. Bilmeniz gerekenler

- **Remotion lisansı:** Bireyler, en fazla 3 çalışanı olan şirketler ve kâr amacı gütmeyen kuruluşlar için ticari kullanım dahil ücretsizdir. Daha büyük şirketler için Remotion şirket lisansı (Company License) gerekir: https://www.remotion.dev/docs/license
- **Bağımlılık lisansları:** Tam liste `THIRD_PARTY.md` dosyasındadır. Bu projenin kendi kodu MIT lisanslıdır (`LICENSE`).
- **Yazı tipi:** Videolarda **Rubik** yazı tipi kullanılır (SIL Open Font License 1.1, ücretsiz, Türkçe karakterleri tam destekler). Font dosyası ve lisansı `remotion/public/fonts/` klasöründedir.
- **Karakterler ve görseller** (20 karakter, 9 arka plan) tamamen bu projeye özgüdür: düz geometrik şekillerle kodla çizilmiştir. Dış kaynaklı/telifli karakter, görsel veya çizim kullanılmaz; başka bir kanalın karakterleri, sahneleri, altyazıları veya logoları kopyalanmamıştır.
- **Video çizimi ekran kartıyla yapılır** (hızlı). Ekran kartında sorun çıkarsa panel otomatik olarak işlemciyle (yavaş ama her bilgisayarda çalışan) çizime geçer. Kalıcı olarak işlemciyle çizmek için `.env` içine `RENDER_GL=swangle` yazın.
- **Ses:** Edge sesi resmi olmayan bir yoldan kullanılır: kişisel ve paylaşım amaçlıdır; ticari kullanım için Microsoft'un resmi hizmetini (Azure AI Speech) değerlendirin. Türkçe Piper sesleri yalnızca ticari olmayan kullanım içindir. ElevenLabs ücretsiz planında paylaşımda "elevenlabs.io" atfı gerekir. Pixabay efektleri ticari ve kişisel kullanımda serbesttir.
- **NVIDIA ücretsiz katmanı** deneme ve geliştirme amaçlıdır, istek sınırı vardır. Yoğun/ticari kullanımda yetmeyebilir.
- **Sürüm geçmişi** diske kaydedilir; panel kapatılıp açılınca da görünür. Her kullanıcı yalnızca kendi videolarını görür.
- Panel aynı anda **bir** video hazırlar; ikinci istek sırada bekler (ilerleme çubuğunda "Sırada" yazar). Video hazırlanırken panel kapatılırsa o video yarım kalır, yeniden istemeniz gerekir.
- Dakikada 3 istek sınırına yalnızca kabul edilen istekler sayılır; hatalı istekler hakkınızı tüketmez.
- Panel kendi bilgisayarınızda / yerel ağda kullanım içindir. İnternete açmak için HTTPS ve ek güvenlik ayarları gerekir (`.env` içinde `COOKIE_SECURE=true`).
- Model değiştirmek için **Ayarlar → Yapay zekâ modeli** bölümünü kullanın (`.env` dosyasına yazılır, yeniden başlatma gerekmez) ya da `.env` içindeki `NVIDIA_MODEL` satırını değiştirip paneli yeniden başlatın.

## Teknik özet (geliştiriciler için)

- `server.js` — Express sunucusu, oturum (express-session, httpOnly çerez), giriş, hız sınırı, video uçları. Üretim arka planda bir "iş" olarak yürür: `POST /api/videos` ve `POST /api/videos/:id/revisions` → `202 {jobId}`, durum `GET /api/jobs/:id` (script → audio → queued → render %… → done/error). Projeler `out/<kullanıcı>/<proje>/project.json` içinde kalıcıdır, `GET /api/videos` geçmişi döndürür.
- `src/script.js` — NVIDIA (OpenAI uyumlu) çağrısı, sistem talimatı (kitle/süre/stil/format panelden), JSON doğrulama (plan, tam cümle, kelime/süre uyumu), yeniden deneme (üretimde 1, revizyonda en fazla 2). Şema: `{title, plan:{mood, palette, characters, background}, scenes:[{seconds, narration, note?, motion, character_pose}]}`
- `src/render.js` — Remotion bundle + `renderMedia` (inputProps), sıralı render
- `src/users.js` — `data/users.json`, bcrypt
- `remotion/` — iki kompozisyon: `EduVideoVertical` (1080x1920) ve `EduVideoHorizontal` (1920x1080), 30 fps; süre `timing.totalFrames`'ten (`calculateMetadata`) hesaplanır
  - `timeline.js` — kelime zamanlarından sahne sınırları, süre eşleştirme (`buildTimeline`), katman opaklıkları (0,5 sn görsel geçişi), altyazı durumu ve SRT üretimi
  - `theme.js` — **tasarım sistemi**: plandaki renklerden stile ve kitleye göre tema üretir (`buildTheme`), kontrastı garanti eder, efekt yoğunlukları, varsayılanlar ve sınırlar (sunucu da aynı dosyayı kullanır).
  - `catalog.js` — çizilebilen karakterler ve arka plan motifleri; LLM'in serbest yazdığı adları eşler (ör. "bal arısı" → `ari`) Bileşenlerde sabit renk kodu yoktur (testle denetlenir).
  - `layout.js` — dikey/yatay ölçüler, karakter yerleşimi, altyazının dengeli parçalara bölünmesi ve otomatik font boyutu
  - `components/` — `Scene` (sahne), `Backdrop` (9 arka plan motifi, 3 katman; Sinematik'te paralaks; uzayda `stroke-dasharray` ile kesikli yörünge halkaları), `Atmosphere` (vinyet, SVG `feTurbulence` film greni, halftone/tarama deseni), `Characters` (20 geometrik karakter × 3 poz: durağan/konuşan/el hareketi; klasik motorda ağız metindeki harfe göre açılıp kapanır; insanlar ve robot parçalarını `<g id="head|torso|arm_left|arm_right|hand_left|hand_right|mouth" data-pivot="x y">` ile ayırır), `Camera` (bütün video boyunca kesintisiz yavaş yaklaşma ve kayma), `Subtitle` (kelime zamanına göre ilerleyen, alt orta, kalın; Sade'de renkli plaka, Sinematik'te koyu bant + dış çizgi; uzun cümle iki satırlık parçalar halinde; isteğe bağlı açıklama satırı), `Hud` (REC, zaman damgası, ilerleme çubuğu)
  - `public/fonts/Rubik.ttf` + `OFL.txt` — yazı tipi ve lisansı
  - `engine/` — **2.5D motoru** (`design.quality` klasik değilse `EduVideo` bunu kullanır; `classic` eski `Camera`+`Backdrop`+`Scene` yolunu çizer):
    - `projection.js` — iğne deliği kamera: her katmanın bir derinliği `d` vardır; kamera (x, y, z) hareket edince ölçek `d/(d−z)`, kayma `−x·ZC/(d−z)` (ZC = karakter düzlemi). Zemin, 3B kutular ve katmanlar aynı formülü kullanır.
    - `camera.js` — `CameraMotionPresets`: reveal, push, pull, truck, drift, crane, focus; `chooseShot` sahnenin `motion`'ı ve metniyle çekim seçer; çekimler sahne başında `spring()` ile birbirine geçer. `stagingAt`: konuşan karakter öne çıkar. Rastgelelik ve zamanlayıcı yok: her kare yalnızca kare numarasından hesaplanır.
    - `quality.js` — `VisualQualityPresets` (standard / cinematic / premium). `lighting.js` — merkezî ışık düzeni (motif + stil → gün / altın saat / lamba / su altı / uzay; ışık yönü, gölge ve kenar ışığı rengi, sis, hava perspektifi).
    - `ParallaxCamera.jsx` (`EngineContext`, kamera yuvarlanması, `DepthLayer`: derinlik, paralaks, alan derinliği bulanıklığı, katman girişi), `MaterialRenderer.jsx` (16 malzeme; tüm gradyan ve desenler video başına bir kez tanımlanır), `shading.jsx` (`Vol`/`Detail`: karakterlerde ışık yönlü hacim gölgesi, kenar ışığı, yüz derinliği), `PerspectiveGround.jsx` (her karede yeniden izdüşürülen zemin: çimen, parke, karo, taş döşeme, sokak, kum, ay yüzeyi), `CharacterRenderer.jsx` (derinliğe yerleşen kadro, temas ve uzun gölgeler), `CinematicLighting.jsx` (parlama, sıcak/soğuk ton, zemin karartma), `SceneDepthManager.jsx` (`Stage25D`: katmanları derinliğe göre dizer), `environments/` (9 ortam, her biri 8-14 derinlik katmanı).
    - `rig.js` — prosedürel karakter rig'i: karakter tanımları (`HUMANS`, `geometry`), parça kimlikleri (`PARTS`), `rigFor(tip)` → `{ id, pivot: { parça: [x, y] }, limits: { parça: [min°, maks°] } }` (pivotlar çizimin kendi geometrisinden çıkar), `validateRig` (eksik ya da bilinmeyen parça kimliğinde hata), el pozları `HAND_POSES` (rest, explain, open, point, count, think, wave; senaryodaki `hand_pose`, yoksa pozdan: idle→rest, talk→explain, gesture→point).
    - `motion.js` — zamanın saf fonksiyonları: nefes (gövde ölçeği 1 ± 0,01, 4 sn sinüs), göz kırpma (karaktere özgü tohumla 3–6 sn rastgele aralık, yumuşak kapanıp açılma), baş/gövde sallanması, eklemler için kritik sönümlü yay (`springGate`: sıfır hızla başlar, aşmadan durur), ağız (`mouthOpen`: anlatımın ses genliği zarfından; yalnızca konuşan karakterin konuşma aralığında, sessizlikte ve anlatımsız videoda kapalı), sahne döngüleri (`cycleTable`: her sahnede tam sayıda döngü → döngü sahne içinde tamamlanır, sahne değişiminde sıfırlanmaz), paralaks kayması (arka 0,2x, orta 0,5x, ön 1x), ışık titremesi (`sıcak` ve `loş` mekânlarda ışık noktaları ve parıltı), parçacık sınırı (sahne başına 60). Tablolar (göz kırpma programı, döngüler, parçacık sabitleri) render başına bir kez hesaplanır.
    - Ses genliği: `server/audio/media.js` `loudnessEnvelope` anlatım dosyasını bir kez çözer (8 kHz mono), 20 ms'lik RMS değerlerini (50/sn) 0–1'e ölçekler ve yumuşatır; `narration.rms` olarak saklanır. Zarfı olmayan eski videolarda ağız eskisi gibi metne göre hareket eder. Rig hareketi yalnızca 2.5D motorundadır; klasik motor birebir aynıdır.
    - Örnek çıktılar: `node scripts/render-engine-samples.js --quality premium [--format yatay] [--mp4]` (doğa, sınıf, antik sahneler). `RENDER_CONCURRENCY=2` aynı anda çizilen kare sayısını sınırlar (az çekirdekli makine; yoksa Remotion'un varsayılanı).
- Tasarım parametreleri (her sürümde `design` olarak saklanır): `style`, `quality` (auto/classic/standard/cinematic/premium), `format`, `secondLine`, `uiDetails`, `characters`, `subtitleScale`, `darkness`, `grain`, `vignette`, `pixel`. Düzeltmede LLM önce isteğin türünü (`scope`: tasarim/icerik/ikisi) belirler; `tasarim` ise sunucu senaryo metnini, açıklamaları ve süreleri değişmeden korur.
- **Ses:** TTS arayüzü `server/audio/`: `index.js` sağlayıcıyı seçer (`TTS_PROVIDER` ya da panelden `ttsProvider`) ve önbelleği yönetir (`cache/audio/`, anahtar = sağlayıcı + ses + hız + metin SHA-256). Her sağlayıcı (`server/audio/providers/`) `synthesize({ text, voice, rate, outPath }) → { path, durationSec, wordTimings }` uygular ve hataları `INVALID_VOICE | NOT_INSTALLED | NOT_CONFIGURED | AUTH | QUOTA | NETWORK | EMPTY_TEXT | FAILED` kodlarıyla bildirir: `edge.js` (Python edge-tts, `scripts/edge_tts_words.py`, argüman dizisiyle, kabuk yok), `elevenlabs.js` (resmî SDK, `convertWithTimestamps`), `azure.js` (REST + SSML), `google.js` (resmî SDK, SSML işaretleri), `piper.js`. `media.js` süreyi ffprobe ile ölçer ve parçaları tek AAC dosyasına birleştirir (`joinAudio`). `src/audio.js` metni temizler, sahne başına ses üretir, anlatımı birleştirir, `buildTimeline` ile zaman çizelgesini çıkarır ve efekt etiketlerini `assets/sfx` ile eşler. `remotion/components/SceneAudio.jsx`: tek anlatım `<Audio>`'su ve sahne başına efekt. Seviyeler: `remotion/audioConfig.js`. İş durumları: `script → narration → sfx → queued/render → done`. Ağ testleri `tests/live/` altında (`npm run test:live`); `npm test` ağ kullanmaz.
- **Revizyon:** `reviseScript` en fazla 3 deneme yapar (ilk istek + 2 yeniden istek); `changedScenes` değişen sahneleri ve karakter değişikliğini bulur. `POST /api/videos/:id/revisions` (sınır `REVISION_LIMIT`, 403), `POST /api/videos/:id/versions/:n/restore` (kopyalayarak vN+1 oluşturur, render yok).
- Yeni uçlar: `DELETE /api/videos/:id` (yalnızca sahibi; hazırlanırken 409), `POST /api/topics/expand` (konu detaylandırma; dakikada 6, video hakkından ayrı), `GET /api/audio/status` (sağlayıcı adı, efekt listesi, ElevenLabs kalan kota).
- **Stüdyo uçları (yeni, mevcut uçlar değişmedi):** `POST /api/videos/:id/storyboard` (düzenlenmiş/sıralanmış sahnelerle yeni sürüm; LLM yok, revizyon sınırına sayılır), `POST /api/videos/:id/scenes/:i/suggest` (tek sahne için yeni anlatım önerisi), `GET /api/videos/:id/v/:n/scenes/:i/thumb` (sahne ortasından gerçek kare, diskte önbellekli), `GET /api/videos/:id/v/:n/srt`, `POST /api/topics/suggest`, `POST /api/audio/sample` (seçilen sağlayıcı/ses/hızla örnek cümle). `design.format` artık `kare` (1080×1080, `EduVideoSquare`) alabilir; `design.speechRate` (0,8–1,2) anlatım hızını çarpar. `GET /api/audio/status` sağlayıcı başına ses eşlemesini (`voices`) de döndürür.
- `web/` — yeni stüdyo arayüzü: React 19 + Vite, Tailwind CSS 4, Motion, dnd-kit, Zustand, lucide-react; shadcn tarzı bileşenler elle yazıldı (`components/ui`). Klasörler: `components/{ui,layout}`, `features/{create,video}`, `pages`, `store`, `lib`. Geliştirme: `npm run dev:web` (5173, `/api` 3100'e yönlenir); derleme: `npm run build` → `web/dist` (sunucu varsa bunu, yoksa `public/`'i sunar). `scripts/studio-ui-check.js` yeni arayüzü gerçek tarayıcıda dener (`--real` ile gerçek video üretip storyboard'u düzenler).
- `public/` — klasik arayüz (`/klasik`): framework'süz HTML/CSS/JS sohbet arayüzü (kenar çubuğunda geçmiş ve arama, karşılama ekranı, ilerleme adımları, bildirim, mobil menü); panel de Rubik yazı tipini kullanır (`/fonts`)
- `tests/` — `node --test` birim/API/tasarım testleri; `scripts/e2e-check.js` — uçtan uca kontrol; `scripts/design-check.js` — stil/format/tasarım düzeltmesi uçtan uca kontrolü; `scripts/plan-check.js` — konuya göre plan, akıcı anlatım, stil farkı ve kontrast kontrolü; `scripts/audio-check.js` — gerçek ses servisiyle ses testleri (senkron, seviye, önbellek, sessiz video); `scripts/audio-sync.js` — MP4'ün sesinden sahne başına konuşma başlangıcını ölçer; `scripts/ui-check.js` — paneli gerçek tarayıcıda (Remotion'ın indirdiği ücretsiz Chrome, `puppeteer-core`) tıklayarak dener

## Lisans

MIT — bkz. [LICENSE](LICENSE).
