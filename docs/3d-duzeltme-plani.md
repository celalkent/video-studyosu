# 3B videolar: düzeltme planı (kolaydan zora)

Kaynak: `out/admin/bfe099924a63/video_v1.mp4` ("şemsiye" videosu) incelemesi, 2026-12-15.
Sorun: 3B görüntüler ne senaryoyla ne de anlatımla ilgili. 9 sahnenin 9'unda da boş stüdyo ya da çöl/çayırda,
Mısır eteği giymiş bir manken var ve 7 sahnede sırtı kameraya dönük. Şemsiye, yağmur, rüzgâr hiçbir sahnede yok.

Her adım tek başına bitirilip test edilir; bir sonraki adım bir öncekine dayanır.

---

## Aşama 0: Ses (BİTTİ)

**0. ElevenLabs videoları sessiz çıkıyordu**: kota dolu olmadığı hâlde.
- Sebep: 429 ("aynı anda çok fazla istek" / "sistem meşgul", birkaç saniyede geçer) ve 402 (ödeme/plan) hataları
  "kotanız doldu" olarak yorumlanıyor ve **hiç tekrar denenmiyordu**. Tek bir sahnenin hatası bütün videoyu sessiz bırakıyordu.
  Ayrıca ElevenLabs kota bitince 401 döndürüyor; eski kod bunu "anahtar geçersiz" sanıyordu.
- Düzeltme: `server/audio/providers/elevenlabs.js` hataları ayırıyor (QUOTA / RATE_LIMIT / PLAN / AUTH);
  `server/audio/index.js` 429'da 2, 4, 8, 16 sn (ya da sunucunun Retry-After değeri kadar) bekleyip 4 kez daha deniyor.
  Uyarı metninde ElevenLabs'in verdiği gerçek sebep yazıyor (ör. `system_busy`).
- Test: `tests/providers.test.js` (429 → beklenip denenir; kota → denenmez; 402 → ayrı mesaj).

---

## Aşama 1: Kolay düzeltmeler (her biri birkaç saat)

[BİTTİ] **1. Karakter yönü hatası**: *etki: yüksek*
- `director.js` yapay zekâya "180 = kameraya dönük" diyor; Blender (`builders/actors.py:40`) 0'ı kameraya dönük sayıyor.
  Sonuç: kameraya bakması gereken her karakter sırtını dönüyor.
- Yapılacak: `Actor.__init__` içinde `heading = radians(180 − facing)` dönüşümü (90 = sağa, −90 = sola zaten tutuyor).
- Test: yön dönüşümü için birim testi + 1 sahnelik Blender kontrol render'ı (yüz kameraya dönük mü).

[BİTTİ] **2. Konuşan karakter kameraya dönsün**: *etki: yüksek*
- `talk` ve `wave` eylemlerinde karakter yönü ne olursa olsun önce kameraya dönsün (`turn: camera` otomatik eklenir).
- Yer: `shotSpec.normalizeShot` (eylem listesine ekleme) — Blender tarafı değişmez.

[BİTTİ] **3. Kostüm konuya göre seçilsin**: *etki: orta*
- `assets/3d/manifest.json` mankene sabit `"costume": "egyptian"` veriyor; her konuda Mısır eteği çıkıyor.
- Yapılacak: varsayılan kostüm yok (sade manken) ya da `casual` adlı yeni sade kıyafet;
  `egyptian` yalnızca yönetmen planında açıkça istenince (shot `characters[].costume`).
  Yönetmen prompt'una kostüm listesi eklenir.

[BİTTİ] **4. Sahneler arası tutarlılık kodla zorlansın**: *etki: orta*
- Kural prompt'ta var ama denetlenmiyor: bu videoda karakter 5. sahnede başka modele geçip geri dönüyor.
- Yapılacak: `planShots` doğrulamasında (a) bütün videoda tek ana karakter (ilk çekimdeki),
  (b) senaryoda aynı `location.id` paylaşan sahneler aynı `environment` değerini alır.
  Uymayan çekim düzeltilir (reddedilmez) ve uyarı günlüğe yazılır.

[BİTTİ] **5. Altyazı parçalanması**: *etki: düşük*
- "...genellikle hava akışı nedeniyle" / "kapanır." — tek kelime yarım saniye ekranda kalıyor.
- Yapılacak: altyazı bölmede 2 kelimeden kısa son parçayı önceki satıra birleştir.

---

## Aşama 2: Orta zorlukta işler (her biri ~1 gün)

[BİTTİ] **6. Senaryonun mekân ve nesne bilgisini 3B yönetmene aktar**: *etki: yüksek*
- Senaryo her sahne için `location` (ad, tarif, nesneler: bilgisayar, deney şişesi, kitap…) üretiyor;
  yönetmene yalnızca ad ve tarif gidiyor, nesne listesi hiç gitmiyor.
- Yapılacak: `userPrompt` içine sahnenin nesnelerini ve ses efektini (rain → yağmur) ekle;
  mekân → ortam eşleme tablosu (laboratuvar → iç mekân, fırtınalı sahil → sahil + yağmur…) kodda tutulur,
  yapay zekâ tahmin etmez. Aşama 3'teki ortamlar gelene kadar en yakın ortam seçilir.

[BİTTİ] **7. Sahne ↔ anlatım uygunluk kontrolü**: *etki: orta*
- Plan geldikten sonra her çekim kontrol edilir: anlatımda/nesnelerde geçen ve 3B'de karşılığı olan bir şey
  (ör. "şemsiye") çekimde yoksa o sahne için yönetmenden yeniden plan istenir (en fazla 1 tur).
- Aşama 3 nesneleri geldikçe değeri artar.

---

## Aşama 3: Zor işler (her biri birkaç gün)

[BİTTİ] **8. Yeni ortamlar**: *etki: çok yüksek*
- Şu an yalnızca `desert | grassland | studio` var.
- Eklenecekler (öncelik sırasıyla): iç mekân/oda, laboratuvar/sınıf, sahil/deniz, şehir sokağı, gece gökyüzü/uzay.
- Hepsi Blender'da kodla (procedural) kurulur, dış dosya/lisans gerektirmez; RTX 4050 / 6 GB sınırı içinde kalınmalı.
- Yapıldı: `room`, `classroom`, `lab` (iç mekân; kamera yoluna göre boyutlanır, ön duvar yok, landmark almaz),
  `beach` (kum + deniz düzlemi, ıslak kum/köpük şeridi), `city` (bina blokları, kaldırım, sokak lambaları; özneye
  gölge düşüren binalar kısaltılır), `space` (ay yüzeyi, yıldızlar, gezegen). Gece: `timeOfDay: night` (dış mekânda
  ay ışığı + yıldızlı gök, şehirde yanan pencereler/lambalar, iç mekânda koyu pencere). Tek liste: shotSpec
  `ENVIRONMENTS` (+ `INDOOR`/`OUTDOOR`); locationMap env değerleri gerçek ortamlara bağlandı; `RENDER_VERSION = 3`.

[BİTTİ] **9. Kodla çizilen nesneler (props)**: *etki: çok yüksek*
- Şu an yalnızca Mısır nesneleri var: `pyramid | obelisk | temple | rocks | palm`.
- İlk paket: şemsiye (açık/kapalı), masa, kitap, bilgisayar, deney şişesi, sandalye, ağaç, bulut.
  Senaryonun 2B nesne listesiyle aynı adlar kullanılır ki 6. adımdaki aktarım doğrudan eşleşsin.
- Karakterin nesneyi tutması (el kemiğine bağlama) ayrı bir alt adım.
  Yapılan: shot spec'e `props` alanı (≤10; `umbrella|table|book|computer|flask|chair|tree|cloud`, şemsiyede
  `state: open|closed`, masa üstü için `on: 'prop:N'`; tree/cloud iç mekânda düşer), `characters[].holds: 'prop:N'`
  (umbrella/book/flask; sağ kol IK + nesne el kemiğine Copy Location ile bağlı), `builders/props.py`, odalar nesneleri
  içine alacak boyutta kuruluyor, locationMap `PROP_3D` + Türkçe ek/ünsüz yumuşaması (`trWord`), findMissing props'u
  iç mekânda da denetliyor, bilinmeyen preset → studio, `RENDER_VERSION = 4`.

[BİTTİ] **10. Hava efektleri**: *etki: yüksek*
- Yağmur (parçacık), rüzgâr (nesnelerde sallanma), sis. Ses efektleriyle (rain, whoosh) eşleşir.
  Yapılan: shot spec'e `environment.weather: { rain, wind, fog }` (0..1, her zaman var, iç mekân ve space'te 0);
  değerleri kod belirler (locationMap `weatherFor`/`weatherForScenes`: mekân adı/tarifi + anlatım (0.8 ağırlık) +
  sfx; rain sfx → rain ≥ 0.6, whoosh yalnızca rüzgâr/fırtına sözcüğü varsa rüzgâr; "beyin fırtınası", "yağmurluk",
  "şişe", "sistem" vb. hariç; aynı location.id tek hava) ve `enforceEnvironments` yapay zekânın yazdığının üzerine
  yazar. Blender: `builders/weather.py` — yağmur = kamera önündeki kutuda kare başına anahtarlanan, tekrarlayan ince
  şerit katmanları (≤ 24000 şerit, parçacık önbelleği yok), açık şemsiyenin altı kuru; ıslak zemin, kapalı gökyüzü,
  zayıf/yumuşak güneş, gece ay/yıldız gizlenir; rüzgâr = ağaç/palmiye/şemsiye (yerde ve elde) sallanması, bulut
  sürüklenmesi, dalgalı deniz + köpük, çöl tozu hızlanır; sis = mevcut sınırlı haze hacmi yoğun ve gri.
  `RENDER_VERSION = 5`.

---

## Aşama 4: Gerçek video denemesinden çıkanlar (2026-12-15, video_v2)

Kaynak: `out/admin/bfe099924a63/video_v2.mp4` (45 sn, ElevenLabs). Ortam, nesne, hava ve kıyafet düzeldi; şu sorunlar kaldı.

[BİTTİ] **11. Konuşan karakter kameraya dönük kalsın**: *etki: yüksek*
- 9 sahnenin 7'sinde konuşma anında karakter hâlâ yürüyor/yan duruyor. Yönetmen her sahneye 2-3 m'lik `walk` ile başlıyor; 2-6 sn'lik sahnelerde yürüyüş sürenin çoğunu yiyor, `turn camera` + `talk` sona kalıyor. Sahne 4 (walk + point) ve 8 (walk + idle) planında `talk` hiç yok.
- Yapılacak: anlatımlı her çekimde ana karakterin sahne süresinin çoğunda (≥ %60) kameraya dönük konuşması kodla zorlanır: kısa sahnede yürüyüş kısaltılır/kaldırılır, `talk` yoksa eklenir.

[BİTTİ] **12. Rüzgâr ve fırtına görünürlüğü**: *etki: orta*
- Sahne 4'te yağmur eğik ama şemsiye dimdik; rüzgâr kareden seçilmiyor. Fırtınada gün batımı tamamen gri.
- Yapıldı: açık şemsiye rüzgâra karşı yatar (wind .8'de ~15°, sapı yağmur çizgilerine paralel), rüzgârda salınır,
  kanopi kenarı shape key ile dalgalanır; eldeki şemsiyenin eğimi dünya yönünde (karakterin dönüşüne göre çevrilir).
  Tüm salınımlar wind^0.6 ile ölçeklenir (hafif esinti de görünür); ağaç/palmiye genliği ~2 kat, bulut daha hızlı.
  Fırtınalı gün batımı: gökyüzü daha az gri ve sıcak, ufukta turuncu bant (uzak/alçak pus turuncu ve hafif ışıyan),
  güneş turuncu kalır. `RENDER_VERSION = 8`.

[BİTTİ] **13. Nesneler kadraja girsin**: *etki: orta*
- Sahne 7'de şemsiye, sahne 8'de bilgisayar kadrajın kenarında/dışında.
- Yapıldı: kamera yolu kurulduktan sonra her nesne konuşma bölümünde (sahnenin %45'inden sonrası) gerçek kamerayla
  izdüşürülür (builders/framing.py); merkezi güvenli alan dışındaysa (yatay %14-86, dikey %17-95: alt altyazı bandı
  hariç) karakterin yanına/arkasına, çakışmadan en yakın uygun noktaya taşınır (masa üstündekilerle birlikte; elde
  tutulan, bulut, piramit/tapınak ve atıf yapılan landmark'lar taşınmaz). Taşınanlar render sonucunda `framed`.
  Yönetmen prompt'una dikey kadraj için yerleşim kuralı eklendi.

[BİTTİ] **14. Metin kısaltma "tam cümle" denetimine takılıyor**: *etki: orta*
- 30 sn denemesinde seslendirme %23 uzun çıktı; yapay zekâ kısaltması iki turda da "narration tam bir cümle değil" doğrulamasına takıldı ve üretim durdu (DURATION_EXCEEDED).

[BİTTİ] **15. Uçtan uca doğrulama**: şemsiye videosu ElevenLabs ile yeniden üretilir (video_v3), v1/v2 ile karşılaştırılır.
- Sonuç: `out/admin/bfe099924a63/video_v3.mp4` (30 sn, ElevenLabs, STANDARD). Metin 1 tur kısaltıldı + konuşma hızı %11; 9 sahnenin hepsinde karakter kameraya dönük konuşuyor; ortam/nesne/hava/kıyafet uygun.
- Kalanlar (engelleyici değil): senaryo metni hataları ("Göte giren", kısaltma sonrası "Hava ve tip değişir." gibi anlamı zayıf cümleler); 30 sn'de 1, 7, 8. sahneler 1-1,7 sn; şemsiye bazı sahnelerde kadraj kenarında kırpılıyor; yerleşik rehber karakter basit görünüyor; ses tepesi −0,6 dB.

---

## Aşama 5: Senaryo kalitesi ve son rötuşlar (video_v3 sonrası)

[BİTTİ] **16. Senaryoda yazım/kelime hatası denetimi**: *etki: yüksek*
- Kullanıcının konusundaki kelimeler korunur; örnek konu "göte giren şemsiye açılır mı ?" bir şaka ifadesidir, düzeltilmez (denetim prompt'unda konu koruma + acceptFix konu kelimesi kaybolursa reddeder). Denetim yalnızca gerçek yazım hatası/anlamsız kelime/bozuk dil bilgisini hedefler.
- Yapılacak: senaryo üretiminden sonra (ve kısaltmadan sonra) anlatım metinlerini yazım, anlamsız kelime ve anlam bütünlüğü için denetleyen ve gerekirse yalnızca hatalı sahneyi düzelttiren bir adım (en fazla 1 ek yapay zekâ çağrısı).
- Yapıldı: `src/narrationReview.js` (ön denetim + tek çağrı), server.js runJob'da yeni senaryodan sonra, seslendirmeden önce; kısaltma sonrası yalnızca çağrısız ön denetim (uyarı).

[BİTTİ] **17. Kısaltma anlamı korusun**: *etki: orta*
- Kısaltma sonrası "Hava ve tip değişir.", "Kapanık mekanizma…" gibi anlamı zayıf cümleler çıktı.
- Yapılacak: kısaltma prompt'u anlamı ve sahnenin anahtar kavramlarını korumayı zorunlu kılar; anahtar kavramı (sahnenin nesnesi/konusu) düşüren kısaltma reddedilir.
- Yapıldı: `src/keyConcepts.js`; shortenNarration prompt + sahne başına anahtar kavram doğrulaması.

[BİTTİ] **18. Ses tepesi sınırlansın**: ses tepesi −0,6 dB; son karışımda −1 dBTP civarı sınırlayıcı/normalizasyon.
- Yapıldı: `server/audio/media.js` `audioPeakDb` (192 kHz'e yeniden örnekleyip ölçer ≈ dBTP; ölçümden önce −12 dB kısılır,
  0 dBFS üstü taşma da görünür) + `limitAudioPeak` (tepe −1 dBTP'yi aşarsa sabit kazançla −1,5'e kısar, görüntü kopyalanır,
  en fazla 2 tur). `src/render.js` her iki render yolunda (video + Blender3DScene) render sonrası çağırır; hata videoyu bozmaz.
  Remotion'un ffmpeg'inde `alimiter`/`volumedetect` yok, bu yüzden sınırlayıcı değil sabit kazanç. Test: `tests/audioPeak.test.js`.
- Not: mevcut videoların hiçbirinde tepe −1 dB'yi aşmıyor (video_v3: −3,3 dB; en yüksek −3,0). −0,6 dB ölçümü yeniden üretilemedi.

[BİTTİ] **19. Büyük nesneler kadrajda kırpılmasın**: şemsiye kanopisi kadraj kenarında kesiliyor (framing.py güvenli alan yalnız merkeze bakıyor).
- Yapıldı: `framing.view_ok` artık merkezin yanında nesnenin tüm genişliğini de (merkez ± ekrandaki yarıçap) denetliyor:
  kenarlar kadrajın %2 içinde kalmalı (`EDGE`). Eski kural kenar payını 0,12'de kesiyordu; yakın/büyük şemsiyenin merkezi
  güvenli alandayken kanopisi kadraj dışına taşıyordu. `RENDER_VERSION = 9`. Test: blender.test.js "job 19".
- Kontrol render'ı (video_v3 çekim 2/4/6, PREVIEW dikey): konuşma bölümünün %75 ve %98 karelerinde kanopinin tamamı kadrajda
  (önce 2. ve 6. çekimde sağ kenar kesikti). Kalan: yörünge (orbit) kamerada konuşmanın ilk karelerinde kenar hâlâ değebiliyor.
  Bu geometri sınırı: dikey kadraj 3,2 m'de ~3 m genişlik görüyor, 1,8 ölçekli şemsiye 2,2 m; 30-50°'lik yörüngede hiçbir
  konum ya da yarıya kadar küçültme tüm konuşma karelerine uymuyor. Çözüm istenirse: büyük nesneli çekimde orbit yerine
  dolly/push_in seçmek ya da yönetmene şemsiye ölçeğini ≤ 1,2 tutmasını söylemek (karar kullanıcının).
- [BİTTİ 2026-12-17] Karar: nesne küçültülmez, kamera değişir. `shotSpec.normalizeShot`: sunucunun yakınında ekrandaki
  genişliği ≥ 2 m olan nesne (yarıçap × ölçek ≥ 1 m: şemsiye ≥ 1,7, masa ≥ 1,25) varsa `orbit` → `push_in` (uyarı yazılır).
  El şemsiyesi ve uzak ağaçta orbit kalır. Test: blender.test.js "job 19b".

[BİTTİ, Edge sesiyle] **20. Uçtan uca doğrulama**: aynı konuyla yeni senaryo, 45 sn. ElevenLabs kullanılmadı (kullanıcı kota harcanmasın dedi).
- Sonuç: `out/admin/455584d08fbd/video_v1.mp4` (45,0 sn, 8 sahne, Edge sesi, PREVIEW değil premium; 3B render ~2 sa 20 dk).
- İyi: süre tam, ses tepesi −6,6 dB, karakter 8 sahnede de kameraya dönük konuşuyor, ortamlar sahneye uygun (sahil, lab, sınıf),
  4. sahnede yağmur + rüzgâr var, altyazı parçalanması yok.
- **Sorun A (yüksek): 8 çekimin hiçbirinde 3B nesne yok**; şemsiye anlatımda 7 kez geçtiği hâlde yok; lab'da deney şişesi,
  sınıfta bilgisayar da yok. Sebep: nesneleri yalnızca yapay zekâ yönetmen koyuyor; uygunluk kontrolü (iş 7) eksikleri buldu,
  tek denemelik yeniden plan bozuk JSON döndü ("Expected ':'") ve ilk (nesnesiz) plan kaldı. Kodda yedek yol yok.
- Sorun B (orta): gece sahneleri (1, 6, 8: "Gece gökyüzü" → grassland + night) çok karanlık; karakter zor seçiliyor.
- Sorun C (düşük): senaryo kısa açıklamadaki (brief) cümleleri aynen kopyaladı ("göte girme şemsiyeler", "Kapanık mekanizma").
  1. sahne için "yüklem bulunamadı" uyarısı.

## Aşama 6: video_v4 (Edge) denemesinden çıkanlar

[BİTTİ] **21. Eksik nesneler kodla eklensin**: *etki: çok yüksek*
- Yapıldı: `director.addMissingProps` — yeniden plan başarısızsa ya da sonrasında hâlâ eksik varsa nesneler kodla eklenir:
  karakterin son durduğu yerin yanına, mevcut nesnelerle/karakterle çakışmayan ilk boş noktaya; açık şemsiye ölçek 1;
  kitap/bilgisayar/şişe bir masanın üstüne (varsa mevcut masa); landmark eklenmez; MAX.props aşılmaz. Yeniden plan
  geçersiz yanıtta 1 kez daha sorulur (2 deneme; ağ hatasında tekrar yok). Testler: director.test.js "job 21".
- Kontrol render'ı (v4 planı, çekim 2/3/5): şemsiye kadrajda, şişe ve bilgisayar masada.
- findMissing'in bulduğu, yeniden plandan sonra da eksik kalan (ya da yeniden plan başarısız olan) nesneler kodla
  eklenir: açık şemsiye karakterin yanına/arkasına (ölçek ≤ 1,2, iş 19'daki kadraj sığma sınırı da çözülür), masa
  nesneleri (şişe, bilgisayar, kitap) bir masa ile birlikte; konumu framing.py zaten kadraja oturtur.
- Ayrıca yeniden plan denemesi 1 → 2 (bozuk JSON'da bir kez daha sor).

[BİTTİ] **22. Gece sahneleri aydınlansın**: karaktere dolgu ışığı / gece pozlaması; karakter parlaklığı ölçülüp eşik altındaysa artırılır.
- Yapıldı: dış mekân gece çekimlerinde kameraya bağlı, yumuşak kenarlı dar spot (`camera_light.build_night_fill`, 300 W,
  40°, soğuk ton); iç mekân kendi ışığını korur. Geniş alan ışığı denendi: ön plan zemini fazla aydınlanıp gece hissi
  kayboldu. Ölçüm (v4 çekim 1/4, karakter bölgesi): 41→50, 36→53; kare altı (zemin) 42/49 karanlık kaldı. `RENDER_VERSION = 10`.

[KISMEN] **23. Senaryo brief'i aynen kopyalamasın**: brief "anlatılacak noktalar" olarak verilir, cümleler kendi kelimeleriyle yazılır;
yazım denetimi (iş 16) brief kaynaklı hataları da düzeltir.
- Yapıldı: istemde "sadık kal" yerine "hepsini anlat, kendi cümlelerinle yaz, maddeleri kopyalama, maddedeki hatayı taşıma";
  `narrationReview.copiedFromBrief` (≥ 5 kelimelik maddeyle ortak kelime / kısa metin ≥ 0,8) kopya sahneleri aynı tek denetim
  çağrısında `[kopya]` notuyla işaretler, istem bunları yeniden yazdırır. Ek yapay zekâ çağrısı yok.
- Gerçek deneme (NVIDIA modeli): yalnız istem değişikliği 5/8 kopyayı 5/8'de bıraktı; denetimle "göte girme şemsiyeler"
  düzeldi, 3 doğru cümle kopya kaldı (model değiştirmeye gerek görmedi), "kapanık mekanizması" ifadesi kaldı.
- v5 uçtan uca (2026-12-16, Edge, out/admin/8035d2e10ca8/video_v1.mp4, 45 sn, tepe −6,1 dB):
  nesneler 7/8 çekimde var (iş 21 çalışıyor), gece/loş sahnelerde karakter görünür (iş 22), "göte girme" düzeldi;
  ama 5/8 sahne hâlâ brief maddesinin neredeyse aynısı ve "kapanık mekanizma" duruyor → denetim modeli doğru
  cümleleri değiştirmiyor. Sonraki adım (karar kullanıcıda): kopya kalan sahneler için ayrı, zorunlu yeniden yazım
  çağrısı (+1 LLM çağrısı) ya da kopyayı kabul etmek. Ayrıca çekim 6'da kapalı şemsiye sağ kenarda kesik (orbit).
- 23b YAPILDI (kullanıcı 1. seçeneği seçti): denetimden sonra hâlâ kopya kalan sahneler için ayrı yeniden yazım çağrısı
  (`rewriteCopies`, yalnız kopya sahneler, sahne başına 2 seçenek; anlamı tersine çevirme yasağı + örnek). Kabul:
  acceptFix + kısa cümlede ±2 kelime payı + yeni metin kopya olmamalı. Denetimin "metni değiştirmiyor" gürültü uyarıları
  kaldırıldı. v5 senaryosuyla gerçek deneme: kopya 5/8 → 2/8, "kapanık mekanizma" → "özel bir kilit mekanizması".
  Kalan 2 kopya: biri konu kelimelerini ("göte giren") korumak zorunda. Testler 303/303.

---

## Bilinen ek notlar
- ElevenLabs API anahtarında **User (user_read)** izni kapalı: uygulama kalan kotayı okuyamıyor, panelde kota görünmüyor
  ve üretimden önceki kota kontrolü atlanıyor. elevenlabs.io > Developers > API Keys sayfasından açılabilir.
- Bu videonun senaryosu "merak uyandırma" amacıyla, mizah seçeneği eklenmeden üretildi; şaka bir konuyu ciddi teknik
  bilgi gibi anlatıp uydurma ayrıntılar yazdı ("kapanık mekanizma"). Mizahi hikâye amacıyla yeniden denenmeli.
- [BİTTİ] Render önbellek anahtarına kod sürümü eklendi (queue.js RENDER_VERSION=2; Blender python davranışı değişince elle artırılır).
- [BİTTİ] Kostüm verilmezse varsayılan casual (actors.py apply_costume ... or "casual").
- [BİTTİ] Bilinmeyen nesne/landmark türü artık düşürülüyor (video durmuyor)
- [BİTTİ] 'tüp' yanlış eşleşmesi düzeltildi

- [BİTTİ] Yerleşik rehber de kostüm kuralına uyuyor (varsayılan casual)
- [BİTTİ] Kameraya dönüş kameranın gerçek konumuna göre
- [BİTTİ] Stüdyoda yerleşik rehberin sırtı dönük kalması: 2026-12-18 kontrol render'ı (studio, procedural_guide, PREVIEW,
  out/blender/bj_mxs1xovg200193) — ilk karede profilden başlıyor, "turn: camera" ile kameraya dönüp konuşuyor (kare 60).
  Etek/bacak çakışması görülmedi.
- [KAPANDI] Brief kopyası / "kapanık mekanizma": 23b ile çözüldü (kopya 5/8 → 2/8, kalanlar konu kelimesini korumak zorunda).
