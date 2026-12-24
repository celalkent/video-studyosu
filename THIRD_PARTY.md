# Üçüncü taraf yazılımlar ve lisansları

Bu proje MIT lisanslıdır (`LICENSE`). Kullandığı paketlerin kendi lisansları vardır; aşağıdaki tablo
13.12.2026'da `node_modules` ve `pip show` çıktısından derlendi. Sürüm güncellenince tabloyu yeniden kontrol edin.

## 3B varlıklar (`assets/3d`)

| Varlık | Lisans | Kaynak | Not |
|---|---|---|---|
| `characters/quaternius-ual1/mannequin.glb` (Universal Animation Library, Quaternius) | **CC0 1.0** (kamu malı) | https://opengameart.org/content/universal-animation-library | İskeletli insan manken + 46 animasyon. Lisans metni yanında `LICENSE.txt`. Atıf zorunlu değil; teşekkür: @Quaternius |

## Doğrudan npm bağımlılıkları

| Paket | Sürüm | Lisans | Not |
|---|---|---|---|
| `remotion`, `@remotion/bundler`, `@remotion/renderer` | 4.0.549 | **Remotion License** | Bireyler, en fazla 3 çalışanı olan şirketler ve kâr amacı gütmeyen kuruluşlar için ücretsiz (ticari dahil). Daha büyük şirketler **Company License** almalıdır: https://www.remotion.dev/docs/license |
| `@elevenlabs/elevenlabs-js` | 2.82.0 | MIT | Yalnızca ElevenLabs seçilirse kullanılır |
| `@google-cloud/text-to-speech` | 7.3.0 | Apache-2.0 | Yalnızca Google seçilirse kullanılır |
| `@resvg/resvg-js` | 2.6.2 | MPL-2.0 | Değiştirilmeden kullanılıyor (dosya düzeyinde copyleft; değiştirirseniz o dosyaların kaynağını paylaşmanız gerekir) |
| `express` | 5.3.0 | MIT | |
| `three` | 0.188.0 | MIT | Gerçekçi Video 3B sahneleri |
| `three-gpu-pathtracer`, `three-mesh-bvh` | 0.0.31, 0.10.1 | MIT | Işın izleme |
| `oidn-webgpu` | 0.7.1 | MIT | Gürültü giderme |
| `esbuild` | 0.28.2 | MIT | 3B sahne sayfasını paketler |
| `express-session` | 1.19.0 | MIT | |
| `bcryptjs` | 3.0.3 | BSD-3-Clause | |
| `dotenv` | 18.0.10 | BSD-2-Clause | |
| `react`, `react-dom` | 19.3.1 | MIT | |
| `puppeteer-core` (yalnızca geliştirme) | 26.1.0 | Apache-2.0 | Panel testleri için |
| `vite`, `@vitejs/plugin-react` (yalnızca derleme) | 8.4.2, 6.3.1 | MIT | Stüdyo arayüzünü `web/dist`e derler |
| `tailwindcss`, `@tailwindcss/vite` (yalnızca derleme) | 4.3.5 | MIT | Stüdyo arayüzü stilleri |
| `motion` | 15.0.2 | MIT | Stüdyo arayüzü animasyonları (derlenmiş pakete girer) |
| `@dnd-kit/core`, `@dnd-kit/sortable`, `@dnd-kit/utilities` | 6.3.1, 10.0.0, 3.2.2 | MIT | Storyboard sürükle-bırak |
| `zustand` | 5.1.0 | MIT | Arayüz durumu |
| `lucide-react` | 1.91.0 | ISC | Simgeler |
| `clsx`, `tailwind-merge` | 2.1.1, 3.7.3 | MIT | Sınıf adı yardımcıları |

## Dolaylı npm bağımlılıkları (özet)

Toplam 329 paket: MIT 237, ISC 23, Apache-2.0 20, BSD-3-Clause 20, BSD-2-Clause 8, MPL-2.0 6, Remotion License 10,
Unlicense 2, CC-BY-4.0 1 (`caniuse-lite`, yalnızca veri), BlueOak-1.0.0 1, 0BSD 1.
MPL-2.0 olanlar: `mediabunny` ve `@mediabunny/*-encoder` (Remotion'ın bağımlılıkları), `@resvg/*`.
Remotion'ın getirdiği `ffmpeg`/`ffprobe` ikilileri Remotion paketinin parçasıdır.

## Değerlendirilen ama eklenmeyen paketler (karakter ve ortam animasyonu, 14.12.2026)

Animasyon işi için aşağıdaki paketler `npm view` ile (lisans alanı, README, bağımlılıklar) incelendi. **Hiçbiri
eklenmedi**: toz/parçacık efekti ve karakter rig'i projenin kendi kodu (`remotion/engine/motion.js`,
`remotion/engine/rig.js`), yeni bağımlılık yok, `npm license` özeti değişmedi.

| Paket | Sürüm | Lisans | Neden eklenmedi |
|---|---|---|---|
| `@remotion/lottie` | 4.0.549 | Remotion License ("SEE LICENSE IN LICENSE.md"; mevcut `remotion` paketleriyle aynı koşullar) | Paketin lisansı kullanılabilirdi, ancak **toz animasyonunun Lottie dosyası** için lisansı doğrulanabilir bir kaynak bulunamadı (LottieFiles gibi sitelerdeki dosyaların koşulları dosyaya göre değişir, dosyanın kendisinde lisans yoktur). Ayrıca 2 çekirdekli, GPU'suz makinede her karede bir Lottie oynatıcısı çalıştırmak SVG dairelerinden pahalıdır. Yerine prosedürel parçacıklar kullanıldı. |
| `lottie-web` | 5.13.0 | MIT | `@remotion/lottie` eklenmediği için gerekmedi. |
| `remotion-bits` | 0.2.1 | MIT | İsteğe bağlı tutuldu ve eklenmedi: `three`, `@types/three`, `@modelcontextprotocol/sdk` ve `prism-react-renderer` gibi bu iş için gereksiz, ağır bağımlılıklar getiriyor. |

Bu paketlerden biri ileride eklenirse: sürümü sabitleyin, lisansını bu tabloya taşıyın ve kullanılan her Lottie
dosyasının kaynağını ve lisansını (ör. CC0, MIT ya da açık kullanım izni) ayrıca kaydedin.

## Python paketleri (ayrı süreç olarak çalıştırılır, kodla birleştirilmez)

| Paket | Sürüm | Lisans | Ne için |
|---|---|---|---|
| `edge-tts` (rany2/edge-tts) | 7.4.2 | LGPL-3.0-only AND MIT | Edge seslendirmesi ve kelime zamanları (`scripts/edge_tts_words.py`) |
| `numpy` | 2.5.5 | BSD-3-Clause (ve 0BSD, MIT, Zlib, CC0-1.0; paket meta verisindeki `License-Expression`) | Stil Stüdyosu ölçümleri, sentetik ses efektleri (`tools/sfx_gen.py`) |
| `Pillow` | 13.0.0 | MIT-CMU | Stil Stüdyosu kareleri |
| `scipy` | 1.18.1 | BSD-3-Clause (paketlenmiş kütüphaneler: OpenBLAS BSD-3-Clause, LAPACK BSD-3-Clause-Open-MPI, GCC çalışma zamanı GPL-3.0-or-later WITH GCC-exception-3.1; çalışma zamanı istisnası bağlanan programa GPL yükümlülüğü getirmez) | Sentetik ses efektleri (filtre, WAV yazma); Stil Stüdyosu ses yüksekliği ölçümü (isteğe bağlı) |

> Neden npm'deki `@travisvn/edge-tts` değil? O paket **AGPL-3.0** lisanslıdır. Panel ağ üzerinden hizmet
> verdiği için, kullanılsaydı paneli kullananlara projenin tüm kaynak kodunu sunma yükümlülüğü doğardı.
> Python paketi ayrı bir süreç olarak çağrıldığı için bu yükümlülük yoktur.

## Yazı tipi ve medya

| Öğe | Lisans | Not |
|---|---|---|
| Rubik yazı tipi (`remotion/public/fonts/Rubik.ttf`) | SIL Open Font License 1.1 | Metni `remotion/public/fonts/OFL.txt` |
| DejaVu Sans Bold yazı tipi (`remotion/public/fonts/DejaVuSans-Bold.ttf`) | Bitstream Vera / DejaVu lisansı (serbest kullanım ve dağıtım) | Metni `remotion/public/fonts/DejaVu-LICENSE.txt` |
| Türkiye bayrağı (`web/public/flags/tr.svg`) | Kamu malı (public domain) | Ölçüler 2994 sayılı Türk Bayrağı Kanunu ve tüzüğüne göre çizildi; Wikimedia Commons'taki "Flag of Turkey.svg" ile aynı geometri. Resmî devlet simgesi olduğu için telif koruması yoktur |
| Birleşik Krallık bayrağı (`web/public/flags/gb.svg`) | Kamu malı (public domain) | Union Flag'in standart geometrisi; Wikimedia Commons'taki "Flag of the United Kingdom.svg" ile aynı. Telif koruması yoktur. Arayüzde yalnızca dil seçici simgesi olarak kullanılır |
| OIDN ağırlıkları (`remotion/real3d/rt_hdr_alb_nrm.tza`) | Apache-2.0 | Intel Open Image Denoise; [oidn-weights](https://github.com/RenderKit/oidn-weights) |
| Poly Haven model, ortam ışığı ve dokuları | CC0 1.0 | Depoda yok; ilk kullanımda `data/3b-varlik` klasörüne iner |
| Khronos "CarConcept" modeli | CC BY 4.0 | Depoda yok; kullanılan videonun açıklamasına atıf eklenir. Logolar çizimde kaldırılır |
| Sketchfab modelleri | Yalnız CC0 1.0 ve CC BY 4.0 olanlar aranır | Depoda yok; anahtar girilmişse ilk kullanımda `data/3b-varlik` klasörüne iner. CC BY modelin adı, yapanı, lisansı ve adresi videonun açıklamasına eklenir |
| Draco çözücü (`three` paketinin içinde) | Apache-2.0 | Sıkıştırılmış modelleri açar |
| Ses efektleri (`assets/sfx/`) | Pixabay Content License | Depoda **yok**; her kullanıcı kendisi indirir. Dosyaların tek başına yeniden dağıtılmasına izin verilmez |

## Hizmetler (yazılım değil, kullanım koşulları)

| Hizmet | Durum |
|---|---|
| Pixabay | Ücretsiz API (Pixabay Content License); ticari kullanım serbest, tek başına yeniden dağıtılamaz. Aramalar 24 saat saklanır, kaynak gösterilir |
| Sketchfab | Ücretsiz hesap anahtarıyla arama ve indirme; her modelin kendi lisansı geçerlidir. Anahtar yalnız sunucuda durur |
| Pexels | Ücretsiz API; ticari kullanım serbest, tek başına yeniden satılamaz. Çekenlerin adı açıklamaya eklenir |
| Microsoft Edge "sesli oku" (edge-tts) | Resmî API değildir; Microsoft'un hizmet koşulları geçerli olabilir. Ticari yayın için Azure AI Speech önerilir |
| ElevenLabs | Ücretli. Ücretsiz planda ticari kullanım yok; yayında başlıkta "elevenlabs.io" veya "11.ai" atfı gerekir |
| Azure AI Speech, Google Cloud TTS | Ücretli (aylık ücretsiz kotaları var) |
| whisper.cpp ve Whisper large-v3-turbo modeli | MIT. `npm run whisper:setup` indirir; depoda dağıtılmaz |
| stable-diffusion.cpp | MIT. `npm run resim:setup` indirir; depoda dağıtılmaz. NVIDIA CUDA çalışma dosyaları NVIDIA'nın kendi koşullarıyla gelir |
| Z-Image Turbo, Qwen3-4B, FastWan 2.2 TI2V 5B, Wan 2.2 VAE, umt5-xxl modelleri | Apache-2.0. `npm run resim:setup` indirir; depoda dağıtılmaz |
| TAEW2.2 (taehv) modeli | MIT. `npm run resim:setup` indirir; depoda dağıtılmaz |
| Piper Türkçe ses modelleri | Program açık kaynak; **Türkçe modellerin çoğu yalnızca ticari olmayan kullanım** içindir. Modelin `MODEL_CARD` dosyasını okuyun |
| NVIDIA build.nvidia.com | Senaryo modeli; NVIDIA'nın API kullanım koşulları geçerlidir |
