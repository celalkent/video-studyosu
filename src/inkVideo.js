// Mürekkep Stüdyo: konu → Claude senaryoyu, çekim planını ve konunun nesnelerini yazar → seçilen ses okur → WebGL dünya çizilir → MP4.
//   data/ink/<kullanıcı>/<mk-…>.json (plan), .mp4 (video), .png (kapak)
// Çizim, müzik ve efektler koddur (remotion/ink). ElevenLabs sesi seçilirse yalnız anlatım kota harcar; değişmeyen satır önbellekten gelir.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { spawn } = require('child_process');
for (const f of ['kraken', 'models', 'scenes', 'guide', 'lantern', 'clay', 'duel', 'action', 'kit', 'dream', 'time', 'paint', 'sitcom', 'giant']) require(`../remotion/ink/${f}`);
const LOOKS = ['murekkep', 'fener', 'kil', 'duello', 'aksiyon', 'ruya', 'zaman', 'tablo', 'esnaf', 'dev']; // fener: ışıklı kafalı kuklalarla şiirsel gece anlatısı (lantern.js); kil: kil karakterle tek plan sohbet (clay.js); duello: iki rakibin anime dövüşü (duel.js); aksiyon: konunun canavarıyla anime aksiyonu, altında başlık kartı (action.js); ruya: masadaki oyuncağın hayal dünyasında gerçek olması (dream.js); zaman: gizli gözlemcinin tarih anları (time.js); tablo: yağlı boyanın içine kesintisiz uçuş (paint.js); esnaf: dükkânda geçen skeç (sitcom.js); dev: telefonla çekilmiş dev kahraman (giant.js)
const G = globalThis.InkGuide, F = globalThis.InkLantern, K = globalThis.InkClay, D = globalThis.InkDuel, A = globalThis.InkAction, R = globalThis.InkDream, Z = globalThis.InkTime, T = globalThis.InkPaint, E = globalThis.InkSitcom, B = globalThis.InkGiant, KIT = globalThis.InkKit, { CREATURES, PROPS } = globalThis.InkModels, { PART_MAX } = globalThis.InkScenes;
const { VOICES, voiceOf, panelVoices, sameSource, castOf } = require('./inkVoices');
const { getProvider, isCached } = require('./audio');
const { requestJson, claudeCodeChat, claudeCodeAvailable, writerChat } = require('./script');
const { studioPublish } = require('./studioPublish'), { requestPlan, withWatch } = require('./hook');

const ID_RE = /^mk-[a-f0-9]{16}$/;
const MAX_TOPIC = 300;
const RENDER_TIMEOUT_MS = 25 * 60_000;
const KEEP_LINE = 'Şu anda başka bir video hazırlanıyor. Lütfen bitmesini bekleyin.';
const LANG_NAME = { tr: 'Türkçe', en: 'İngilizce' };

const root = () => path.join(path.resolve(process.env.DATA_DIR || path.join(__dirname, '..', 'data')), 'ink');
const safeUser = (u) => String(u).replace(/[^\w.-]/g, '_');
const fileOf = (user, id, ext = 'json') => path.join(root(), safeUser(user), `${id}.${ext}`);
const rm = (p) => { try { fs.rmSync(p, { force: true }); } catch { /* kullanımda olabilir */ } };

function load(user, id) {
  if (!ID_RE.test(String(id))) return null;
  try { return JSON.parse(fs.readFileSync(fileOf(user, id), 'utf8')); } catch { return null; }
}
function save(user, v) {
  fs.mkdirSync(path.dirname(fileOf(user, v.id)), { recursive: true });
  const tmp = `${fileOf(user, v.id)}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(v, null, 2));
  fs.renameSync(tmp, fileOf(user, v.id));
}
function list(user) {
  let files = [];
  try { files = fs.readdirSync(path.join(root(), safeUser(user))).filter((f) => f.endsWith('.json')); } catch { /* henüz yok */ }
  return files.map((f) => load(user, f.slice(0, -5))).filter(Boolean).sort((a, b) => b.created_at.localeCompare(a.created_at));
}

// --- senaryo istemi ---------------------------------------------------------------------------------------
const WORDS = { tr: { 30: '60-70', 45: '92-106', 60: '126-142' }, en: { 30: '66-78', 45: '102-118', 60: '140-158' } };
const opts = (o) => Object.entries(o).map(([k, d]) => `${k} (${d})`).join(', ');
const SAMPLE = globalThis.InkStory.LINES;
const PLAIN = {
  tr: 'Kahve seni uyandırmaz. Sadece uykunu saklar. Beyninde yorgunluğu ölçen küçük kilitler vardır. Gün boyu bu kilitlere uyku anahtarları takılır. Kahve gelir, anahtar deliğini tıkar. Uykun kapıda bekler. Kahve gidince, hepsi birden içeri girer.',
  en: 'Coffee does not wake you up. It just hides your sleep. Your brain has tiny locks that measure tiredness. All day long, sleepy keys slide into them. Coffee shows up and jams the keyhole. Your sleep waits outside the door. And when the coffee leaves, it all walks in at once.',
};
// Kendi nesnesini tasarlarken Claude'un örnek alacağı iki model
const DESIGNS = '{"roket":{"ad":"roket","parcalar":[{"b":"silindir","yer":[0,1.6,0],"olcu":[0.7,2],"renk":"#f2efe6","doku":"parlak","ad":"govde"},{"b":"koni","yer":[0,2.95,0],"olcu":[0.7,0.7,0],"renk":"#d8402c","doku":"parlak","ad":"burun"},{"b":"kure","yer":[0,1.9,0.33],"olcu":[0.32,0.32,0.12],"renk":"#8fd0ea","doku":"parlak","ad":"pencere"},{"b":"ucgen","kose":[[0.3,1.2,0],[0.8,0.4,0],[0.3,0.6,0]],"olcu":[0.08],"renk":"#d8402c","ayna":true,"ad":"kanat"},{"b":"koni","yer":[0,0.45,0],"olcu":[0.6,0.3,0.35],"renk":"#55606e","doku":"metal"},{"b":"cubuk","yer":[0,0.25,0],"uc":[0,-0.3,0],"olcu":[0.36,0.06],"renk":"#ff9a2e","doku":"isik","ad":"alev"}]},"kahve_fincani":{"ad":"kahve fincanı","parcalar":[{"b":"silindir","yer":[0,0.04,0],"olcu":[1.3,0.06],"renk":"#f5efe2","doku":"parlak"},{"b":"koni","yer":[0,0.4,0],"olcu":[0.55,0.62,0.85],"renk":"#c8412c","doku":"parlak","ad":"fincan"},{"b":"silindir","yer":[0,0.71,0],"olcu":[0.76,0.03],"renk":"#4a2614","doku":"parlak","ad":"kahve"},{"b":"halka","yer":[0.5,0.42,0],"olcu":[0.34,0.08],"don":[90,0,0],"renk":"#c8412c","doku":"parlak","ad":"kulp"}]}}';
// Fener kuklalar ağır okunur: aynı süreye daha az sözcük sığar
const PACE = { fener: 0.86, kil: 0.68, duello: 0.6, aksiyon: 0.68, ruya: 0.66, zaman: 0.86, tablo: 0.62, esnaf: 0.98, dev: 0.66 }; // ağır okunan görünümlerde daha az söz
const wordsOf = (dil, sure, gorunum) => WORDS[dil][sure].split('-').map((n) => Math.round(n * (PACE[gorunum] || 1))).join('-');
const POEM = {
  tr: 'Herkes uyurken kim uyanık? Saat gecenin dördü. Bir ustanın elinde minicik bir saat. Durmasın diye nefesini tutuyor. Aynı dakikada, bir makinist son istasyonu geçiyor. Birbirlerini hiç görmediler. Ama ikisi de sabahı taşıyor. Sonra güneş doğuyor. Saat çalışıyor, tren zamanında. Kimse fark etmiyor.',
  en: 'Who is awake while everyone sleeps? It is four in the morning. A watchmaker holds something tiny, and holds her breath so it will not stop. In that same minute, a train driver passes the last station. They have never met. But both of them are carrying the morning. Then the sun comes up. The clock is ticking, the train is on time. And nobody notices.',
};
const TRAILER = { // düello görünümünün ton örneği
  tr: 'Bu masadan yalnız biri kalkacak. Bir yanda, sekiz saatlik uyku. Karşısında, çift şekerli kahve. Uyku hiç acele etmez. Kahve hiç beklemez. İlk darbe tam kalbe. Çarpıntı başlıyor. Uyku yalnızca esnedi. Ve ofisin yarısı düştü. Artık tek bir yudum kaldı. Müdür geliyor! Toplantı başlamış mı? Yarın yine aynı saatte.',
  en: 'Only one of them leaves this table. On one side, eight hours of sleep. On the other, coffee with two sugars. Sleep never hurries. Coffee never waits. The first hit goes straight to the heart. It starts racing. Sleep only yawned. And half the office fell. Now there is one sip left. The boss is coming! Wait, did the meeting start? Same time tomorrow.',
};
const CHASE = { // aksiyon kartının ton örneği
  tr: 'Saat yedi. Işıklar titredi. Reyonun sonunda bir şey kımıldadı. Pazartesi gelmişti. İki buçuk metre, üç toplantı, sıfır merhamet. Kaçmayı düşündüm. Ama çoraplarım hâlâ ıslaktı. Bir pençe indi, hafta sonu dağıldı. Çalar saati yüzüne fırlattım. Sadece erteledi. Geriye tek bir hamle kalmıştı. Yataktan kalktım. Meğer en ağır darbe buymuş. Salı günü görüşürüz.',
  en: 'Seven o clock. The lights flickered. Something moved at the end of the aisle. Monday was here. Eight feet tall, three meetings, zero mercy. I thought about running. But my socks were still wet. One claw came down, and the weekend shattered. I threw the alarm clock at its face. It just hit snooze. I had one move left. I got out of bed. Turns out, that was the hardest hit. See you on Tuesday.',
};
const TALK = { // kil arkadaş görünümünün ton örneği
  tr: 'Ziyaretçi: Hâlâ burada mısın? Karakter: Sen gittiğinden beri. Ziyaretçi: Ben büyüdüm. Karakter: Biliyorum. Sesin kalınlaşmış. Ziyaretçi: Beni bekledin mi? Karakter: Bekledim demeyelim. Kapıya bakıyordum. Ziyaretçi: Bu sefer biraz oturayım. Karakter: Yerin hâlâ sıcak.',
  en: 'Visitor: You are still here? Character: Since the day you left. Visitor: I grew up. Character: I know. Your voice got lower. Visitor: Did you wait for me? Character: I would not say wait. I was watching the door. Visitor: Let me sit a while. Character: Your spot is still warm.',
};
const OBJECT_RULES = () => `- Eksenler: x sağ, y yukarı, z kameraya doğru (ön yüz +z). Ölçü birimi serbest; nesne kendiliğinden ölçeklenir ve yere oturtulur.
- parça: {"b":biçim,"yer":[x,y,z] merkez,"olcu":[...],"don":[x,y,z] derece (isteğe bağlı),"renk":"#rrggbb","doku":...,"ayna":true (x'te aynalı eşini de koyar)}
- biçimler: kutu olcu [en,boy,derinlik]; kure olcu [en,boy,derinlik]; silindir olcu [çap,yükseklik] dik durur; koni olcu [alt çap,yükseklik,üst çap]; piramit olcu [alt kenar,yükseklik,üst kenar]; halka olcu [çap,kalınlık] yatay durur, dik için don [90,0,0]; cubuk "yer"den "uc" noktasına, olcu [baştaki kalınlık,sondaki]; ucgen "kose":[[x,y,z] x3], olcu [kalınlık].
- doku: duz, parlak, metal, ahsap, tas, tugla, pencere, tuy, isik (kendi ışığı var), gezegen.
- En fazla ${PART_MAX} parça (aynalı iki sayılır); parçalar birbirine değsin. Yazı ya da harf modelleme. Müstehcen ya da gülünç bir şeye benzeyebilecek biçimden kaçın.
Örnek: ${DESIGNS}`;
function lanternMessages({ konu, sure, dil }) {
  const [mn, mx] = F.LIMIT[sure];
  const system = `Dikey kısa videolar yazan şair ruhlu bir senaristsin. Videoda kafaları ışıklı kâğıt fener olan kuklalar, minyatür setlerde, gece mavisi içinde sıcak lamba ışığıyla görünür. Anlatım sakin, içten, şiirseldir; izleyeni duygulandırır. Kullanıcının yazdığı HER konu bu dille anlatılabilir: insanlar, meslekler, tarih, bilim, doğa, hayat dersi, masal. Konuyu değiştirme.

SENARYO
1. İlk cümle kanca: kısa bir soru ya da beklenmedik, somut bir gerçek. Selam, tanıtım yok.
2. Konuyu insan üzerinden anlat: kim, nerede, ne yapıyor, kimin için? Bilim ya da tarih konusunda da olayı yaşayan kişiler olsun; bilgiler doğru kalsın, emin olmadığın sayı, tarih ve sözü yazma.
3. Küçük, somut ayrıntı duygudan önce gelsin ("elleri buz gibi"). Süslü, soyut laf ve öğüt yok. Acıyı sömürme.
4. Ortada bağ kur: ayrı görünen kişiler ya da olaylar aynı şeyi taşır. Sonra ışık değişir: sabah, çözüm ya da kavrayış.
5. Son cümle ilk cümleye döner ya da izleyene içten bir söz söyler.
6. Her çekim TEK kısa cümle ya da iki çok kısa cümle (3-11 kelime); cümle o çekimde GÖRÜNENİ anlatsın.
7. Sayıları yazıyla yaz; emoji, tırnak, uzun tire kullanma. Başkasının karakterini, logosunu kullanma. Kan, cinsellik, gerçek kişiye hakaret yok.
Ton örneği (konusunu ve cümlelerini kullanma): ${POEM[dil]}

DÜNYA
- mevsim: ${opts(F.SEASONS)}
- mekan: ${F.list(F.PLACES)}
- isik (çekimin renk havası; yazmazsan mekânınki kullanılır): ${F.list(F.LIGHTS)}. Çekimden çekime renk değişsin; gece renkleriyle başla, sonda safak ya da gunduz ile aç (konu istiyorsa).

KİŞİLER ("kisiler", 1-6 kişi; kimlik küçük İngilizce harf)
{"ad":"kim olduğu","baslik":...,"renk":"#rrggbb giysi","baslik_renk":"#rrggbb","ek":...,"boy":"normal|kucuk (çocuk)"}
- baslik: ${opts(F.HATS)}
- ek: ${opts(F.EXTRAS)}
Kişiler birbirinden başlığı ve doygun giysi rengiyle ayrılsın. Yüzleri aynıdır, konuşmazlar.

NESNELER
- hazır: ${Object.entries(PROPS).map(([k, p]) => `${k} (${p[0]})`).join(', ')}
- Konunun asıl nesnelerini "nesneler" içinde basit parçalardan SEN tasarla (1-6 nesne), ilk bakışta tanınsın: ana gövde, sonra 3-8 ayrıntı. Kimlik: küçük İngilizce harf ve alt çizgi.
${OBJECT_RULES()}

ÇEKİM TİPLERİ
${F.catalogue()}

KURGU
- İlk çekim: ${F.FIRST.join(', ')}; son çekim: ${F.LAST.join(', ')}.
- En az yedi farklı tip kullan; aynı tip art arda gelmesin, her tip en fazla iki kez (tezgah üç kez olabilir, her seferinde başka kişi ve mekânla).
- ${LANG_NAME[dil]} yaz: "metin", "baslik", "aciklama". Seçenek adları ve kimlikler aynen kalır.

Yalnız şu durumda uygunluk "yok" yaz: konu gerçek insanlara zarar verecek bir tarif, nefret, cinsel içerik ya da belirli bir kişiyi aşağılama istiyorsa.

${sure} saniye: ${mn}-${mx} çekim, toplam ${wordsOf(dil, sure, 'fener')} kelime. YALNIZCA şu JSON'u döndür:
{"uygunluk":"tam|yok","not":"yok ise kısa Türkçe açıklama","baslik":"YouTube başlığı (en fazla 80 harf)","aciklama":"2 cümle ve 3-5 etiket (#)","mevsim":"...","kisiler":{"kimlik":{...}},"nesneler":{"kimlik":{"ad":"...","parcalar":[...]}},"cekimler":[{"tip":"...","metin":"...","mekan":"...","isik":"...","<parametre>":"<değer>"}]}`;
  return [{ role: 'system', content: system }, { role: 'user', content: `Konu: ${konu}` }];
}
function clayMessages({ konu, sure, dil }) {
  const [mn, mx] = K.LIMIT[sure];
  const system = `Dikey kısa videolar yazan, diyalogu güçlü bir senaristsin. Video tek bir kesintisiz çekimdir: izleyici (ziyaretçi, yüzü görünmez, yalnız eli görünür) bir yerde oturan kilden yapılmış canlı bir karakterin yanına gelir ve ikisi konuşur. Karakterin yüzü duyguyu taşır. Kullanıcının yazdığı HER konu bu sohbetle anlatılabilir: özlem, çocukluk, alışkanlık, sağlık, bilim, tarih, para, teknoloji. Konuyu değiştirme.

SENARYO
1. Karakter konunun KENDİSİ olsun ve kendi ağzından konuşsun: unutulmuş bir oyuncak, çürüyen diş, uykusuz telefon, son buzul, eski kitap, boş kumbara. Konu soyutsa ona bir beden bul (erteleme, cesaret, özlem).
2. İlk cümle merak uyandırsın: ziyaretçi beklenmedik bir şey bulur ya da karakter şaşırtan bir söz söyler. Selam, tanıtım yok.
3. Gerçek bir konuşma yaz: soru, cevap, duraksama, sitem, küçük bir şaka. Herkes tek nefeste söylenecek kadar kısa konuşsun (2-10 kelime). Kimse duygusunu açıklamasın; somut ayrıntı söylesin ("elin eskiden küçücüktü").
4. Ortada kırılma: karakter sakladığı şeyi söyler ya da konunun asıl bilgisi ortaya çıkar. Bilgi konularında en az üç doğru, somut bilgi konuşmaya yedirilsin; emin olmadığın sayı ve tarihi yazma.
5. Sonda yakınlaşma: bir söz, bir dokunuş, bir karar. Son cümle akılda kalsın, öğüt gibi durmasın.
6. Sözler sırayla gitsin; aynı kişi en fazla iki çekim üst üste konuşur. Sözün yarısından biraz fazlası karakterin olsun.
7. Sayıları yazıyla yaz; emoji, tırnak, uzun tire kullanma, konuşan adını metne yazma. Bilinen film, oyun, çizgi film karakterine ya da markaya benzetme. Kan, cinsellik, gerçek kişiye hakaret yok.
Ton örneği (konusunu ve cümlelerini kullanma): ${TALK[dil]}

KARAKTER
{"ad":"kim olduğu","govde":...,"renk":"#rrggbb","goz":"#rrggbb göz rengi","ustunde":...,"ustunde_renk":"#rrggbb","ses":...,"yuz":0.3-0.85 (yüzün yüksekliği; varsayılan 0.64)}
- govde: ${opts(K.BODIES)}
- ustunde: ${opts(K.TOPS)}
- ses: ${opts(K.VOICE)}
- "ozel" gövdede "parcalar" ekle (3-14 parça). İlk bakışta tanınsın; ön yüzünde göz ve ağız için geniş, düz bir alan boş kalsın. Gözü, ağzı, kaşı ve eli SEN koyma, kendiliğinden eklenir.
- Renk mekânın renginden ayrılsın, canlı ama toprak tonuna yakın olsun.

DÜNYA (video boyunca aynı kalır)
- mekan: ${F.list(K.PLACES)}
- isik: ${F.list(K.LIGHTS)}
- ten (ziyaretçinin eli): ${Object.keys(K.SKIN).join(', ')}; kol: "#rrggbb" giysi kolu
- esya: karakterin yanında duran, konuyu anlatan bir nesne ya da "yok"

NESNELER
- hazır: ${Object.entries(PROPS).map(([k, p]) => `${k} (${p[0]})`).join(', ')}
- Gerekirse "nesneler" içinde en fazla 2 nesne tasarla. Kimlik: küçük İngilizce harf ve alt çizgi.
${OBJECT_RULES()}

ÇEKİM ("tip" kameranın duruşudur; kamera kesmeden oraya süzülür)
${K.catalogue()}
- duygu (karakterin yüzü; ziyaretçi konuşurken de onu DİNLEYEN yüzdür): ${F.list(K.FEEL)}
- el (yalnız gereken 2-4 çekimde, yakın duruşlarda): ${opts(K.HANDS)}

KURGU
- İlk çekim: ${K.FIRST.join(', ')} ("uzak" en iyisidir); son çekim: ${K.LAST.join(', ')}.
- Duygular basamak basamak değişsin; en az beş farklı duygu olsun. En duygulu anda "yuz" ve gerekiyorsa "yanak" kullan.
- Aynı duruş en fazla iki çekim üst üste gelsin.
- ${LANG_NAME[dil]} yaz: "metin", "baslik", "aciklama". Seçenek adları ve kimlikler aynen kalır.

Yalnız şu durumda uygunluk "yok" yaz: konu gerçek insanlara zarar verecek bir tarif, nefret, cinsel içerik ya da belirli bir kişiyi aşağılama istiyorsa.

${sure} saniye: ${mn}-${mx} çekim, toplam ${wordsOf(dil, sure, 'kil')} kelime, her metin en fazla ${K.LINE_MAX} harf. YALNIZCA şu JSON'u döndür:
{"uygunluk":"tam|yok","not":"yok ise kısa Türkçe açıklama","baslik":"YouTube başlığı (en fazla 80 harf)","aciklama":"2 cümle ve 3-5 etiket (#)","mekan":"...","isik":"...","karakter":{...},"ten":"...","kol":"#rrggbb","esya":"yok","nesneler":{},"cekimler":[{"tip":"...","konusan":"karakter|ziyaretci","metin":"...","duygu":"...","el":"yok","nesne":"yalnız verir için"}]}`;
  return [{ role: 'system', content: system }, { role: 'user', content: `Konu: ${konu}` }];
}
function duelMessages({ konu, sure, dil }) {
  const [mn, mx] = D.LIMIT[sure];
  const system = `Anime dövüş fragmanları yazan bir senarist ve yönetmensin. Video dikey ve kısadır: iki rakip fırtınalı bir meydanda destansı bir düelloya tutuşur; sonda gerçek ortaya çıkar: bu iki kişi aslında sokakta oynayan iki çocuk ya da çok sıradan bir şey yüzünden atışan iki yetişkindir. Komiklik bu ciddiyet farkından doğar. Kullanıcının yazdığı HER konu bir düelloya çevrilebilir: kahve ile uyku, para biriktirmek ile harcamak, virüs ile bağışıklık, iki tarihî savaşçı, iki takım, erteleme ile irade. Konu tek bir şeyse karşısına en doğal rakibini koy. Konuyu değiştirme.

SENARYO
1. Tek bir anlatıcı konuşur: destan fragmanı gibi ağır, kısa, kesin. Her çekim tek kısa cümle (2-8 kelime).
2. İlk cümle bahsi koyar. "tanit" çekimlerinde iki rakip birer cümleyle tanıtılır.
3. Dövüş konuyu anlatsın: her darbe konunun gerçek bir özelliği olsun (kahvenin çarpıntısı, uykunun sabrı). Bilgi konularında en az üç doğru, somut bilgi darbelerin içine yedirilsin; emin olmadığın sayı ve tarihi yazma.
4. Üstünlük en az iki kez el değiştirsin. "siluet" doruk noktasıdır. "don" çekiminde her şey durur, cümle nefesini tutar.
5. "gercek" cümlesi büyüyü tek hamlede bozar: günlük, sıcak, komik bir söz ("Çocuklar! Yemek hazır!"). Konu yetişkin işiyse yetişkin sahnesi kur.
6. Son cümle küçük ve akılda kalıcı olsun; öğüt verme.
7. Kimse yaralanmaz, ölmez; kan yok. Sayıları yazıyla yaz; emoji, tırnak, uzun tire kullanma. Bilinen anime, film, oyun karakterine, gerçek kişiye, markaya, kulüp armasına benzetme. Savaş, terör, soykırım gibi gerçek acıları düelloya çevirme.
Ton örneği (konusunu ve cümlelerini kullanma): ${TRAILER[dil]}

RAKİPLER ("a" soldaki, "b" sağdaki)
{"ad":"en fazla 22 harf, ekrana büyük yazılır","govde":...,"baslik":...,"silah":...,"sirt":...,"renk":"#rrggbb ana renk","renk2":"#rrggbb ikinci renk","ten":"#rrggbb","kalkan":true|false,"kafa":"yalnız baslik nesne ise","silah_nesne":"yalnız silah nesne ise"}
- govde: ${opts(D.BODIES)}
- baslik: ${opts(D.HEADS)}
- silah: ${opts(D.ARMS)}
- sirt: ${opts(D.BACKS)}
- Rakip bir eşya ya da kavramsa baslik "nesne" olsun ve kafasına konunun nesnesi gelsin (kahve fincanı, yastık, telefon, para kesesi). İlk bakışta kim oldukları anlaşılsın. Tarihî savaşçılarda hazır miğferler daha iyidir.
- İki rakibin renkleri ve siluetleri birbirinden kesin ayrılsın (biri koyu ve sıcak, öteki açık ve soğuk gibi).

GERÇEK (aynı iki kişi, gerçek hâli)
{"yer":...,"yas":...,"a":{"govde":"gunluk","baslik":...,"silah":...,"sirt":...,"renk":"tişört","renk2":"pantolon","ten":...,"kalkan":...},"b":{...}}
- yer: ${opts(D.REAL)}
- yas: ${opts(D.AGES)}
- Her gerçek kişi, rakibinin ev yapımı karşılığı olsun: miğfer yerine tencere, karton, kova ya da gazete; kılıç yerine sopa, cetvel, oklava, süpürge ya da konunun kendi nesnesi; pelerin yerine havlu (sirt pelerin). Renkler rakiple akraba olsun. "kalkan" gerçekte tencere kapağı olur.

DÜNYA
- mekan: ${F.list(D.PLACES)}
- hava: ${F.list(D.SKIES)}
- mekan ve hava konunun duygusuna uysun; alışkanlıkla ova ve firtina seçme (uyku ise gece, para ise basak ve aksam, yarış ise safak gibi).

NESNELER
- hazır: ${Object.entries(PROPS).map(([k, p]) => `${k} (${p[0]})`).join(', ')}
- Gerekirse "nesneler" içinde en fazla 4 nesne tasarla; her biri en fazla 12 parça olsun. Kimlik: küçük İngilizce harf ve alt çizgi. Kafa olacak nesnenin önünde (+z) göz için yer kalsın; gözü sen koyma. Silah olacak nesne dik dursun, sapı altta olsun.
${OBJECT_RULES()}

ÇEKİMLER ("kisi" gereken yerde a ya da b)
${D.catalogue()}

KURGU
- Sıra: ova, tanit a, tanit b, (goz), kosu, carpisma, sonra değişerek kilit, savrulma, hilal, savunma, hava, daire, goz; doruk siluet, ardından don, gercek, (gercek_yakin), son.
- "hilal" yapan ile hemen ardından "savunma" yapan farklı kişi olsun. "gercek" tam bir kez, "don" onun hemen öncesinde gelsin. Aynı çekim art arda gelmez, her dövüş çekimi en fazla iki kez.
- Cümle o çekimde görüneni anlatsın.
- ${LANG_NAME[dil]} yaz: "ad", "metin", "baslik", "aciklama". Seçenek adları ve kimlikler aynen kalır.

Yalnız şu durumda uygunluk "yok" yaz: konu gerçek insanlara zarar verecek bir tarif, nefret, cinsel içerik, gerçek bir acıyı eğlenceye çevirme ya da belirli bir kişiyi aşağılama istiyorsa.

${sure} saniye: ${mn}-${mx} çekim, toplam ${wordsOf(dil, sure, 'duello')} kelime, her metin en fazla ${D.LINE_MAX} harf. YALNIZCA şu JSON'u döndür:
{"uygunluk":"tam|yok","not":"yok ise kısa Türkçe açıklama","baslik":"YouTube başlığı (en fazla 80 harf)","aciklama":"2 cümle ve 3-5 etiket (#)","mekan":"...","hava":"...","a":{...},"b":{...},"gercek":{...},"nesneler":{},"cekimler":[{"tip":"...","kisi":"a","metin":"..."}]}`;
  return [{ role: 'system', content: system }, { role: 'user', content: `Konu: ${konu}` }];
}
function actionMessages({ konu, sure, dil }) {
  const [mn, mx] = A.LIMIT[sure];
  const system = `Anime aksiyon sahneleri yazan bir senarist ve yönetmensin. Video dikey bir sosyal medya kartıdır: üstte hareketli anime sahnesi, altta siyah zeminde başlık. Sahnede sıradan bir insan, sıradan bir yerde (market, okul, ofis) dev bir canavarla karşılaşır. Canavar konunun KENDİSİDİR: pazartesi sabahı, sınav, faturalar, bildirimler, bir hastalık, bir korku, tarihî bir güçlük. Kullanıcının yazdığı HER konu böyle anlatılabilir. Konuyu değiştirme.

SENARYO
1. Tek anlatıcı vardır; kahramanın kendi ağzından ya da soğukkanlı bir dış ses. Gerilim filmi ciddiyeti ile gündelik ayrıntının çarpışması komikliği doğurur.
2. İlk cümle doğrudan olaya girer: bir ses, bir saat, titreyen ışık. Selam, tanıtım yok.
3. Her darbe konunun gerçek bir özelliği olsun. Bilgi konularında en az üç doğru, somut bilgi darbelerin içine yedirilsin; emin olmadığın sayı ve tarihi yazma.
4. Kahraman önce yenilir (ucus), sonra konunun gerçekten işe yarayan çözümünü bulur; "darbe" o çözümdür. İzleyen gerçekten kullanabileceği bir şey öğrensin.
5. Son cümle küçük, komik ve akılda kalıcı olsun; öğüt gibi durmasın.
6. Her çekim tek kısa cümle ya da iki çok kısa cümle (2-10 kelime); cümle o çekimde GÖRÜNENİ anlatsın.
7. Kan, yara, ölüm yok; canavar sonunda yalnızca diz çöker. Sayıları yazıyla yaz; emoji, tırnak, uzun tire kullanma. Bilinen anime, film, oyun karakterine, gerçek kişiye, markaya benzetme. Bir halkı, inancı, hastayı ya da belirli bir kişiyi canavar yapma; savaş, terör, soykırım gibi gerçek acıları aksiyona çevirme.
Ton örneği (konusunu ve cümlelerini kullanma): ${CHASE[dil]}

KART (video boyunca altta durur)
{"baslik":"merak uyandıran, dürüst 1-2 cümle, 60-110 harf","cagri":"en fazla 30 harf, sarı satır; videonun içinde gerçekten verilen şeyi vadetsin"}

KAHRAMAN
{"ad":"kısa ad","govde":...,"baslik":...,"silah":...,"sirt":"yok","renk":"#rrggbb üst","renk2":"#rrggbb alt","ten":"#rrggbb","kafa":"yalnız baslik nesne ise","silah_nesne":"yalnız silah nesne ise"}
- govde: gunluk (sıradan insan; hemen her konuda bu) ya da ${opts(D.BODIES)}
- baslik: sac, topuz, gozluk en iyileridir; hepsi: ${opts(D.HEADS)}
- silah: supurge, oklava, cetvel, sopa gibi gündelik bir şey ya da konunun nesnesi: ${opts(D.ARMS)}

CANAVAR
{"ad":"en fazla 30 harf, ekrana yazılır","beden":...,"yuz":...,"kafa":"yalnız yuz nesne ise","renk":"#rrggbb koyu","goz":"#rrggbb parlak"}
- beden: ${opts(A.BODIES)}. Konuya göre değiştir; alışkanlıkla dev ya da golge seçme (kurukafa yüzlü ayi en etkileyicisidir, sinsi ve çok kollu dertlere orumcek yakışır)
- yuz: ${opts(A.FACES)}. Konunun tanınan bir nesnesi varsa (telefon, fatura, takvim) "nesne" seç; nesne dolu, tek parça ve önü geniş olsun.

DÜNYA (video boyunca aynı kalır)
- mekan: ${opts(A.PLACES)}
- isik: ${F.list(A.LIGHTS)}. Olayın saatine ve gerilimine uysun, hep floresan olmasın
- esya: tuzağa konan ve canavara fırlatılan nesne; konuyu anlatsın

NESNELER
- hazır: ${Object.entries(PROPS).map(([k, p]) => `${k} (${p[0]})`).join(', ')}
- Gerekirse "nesneler" içinde en fazla 3 nesne tasarla; her biri en fazla 12 parça. Kimlik: küçük İngilizce harf ve alt çizgi. Canavar kafası olacak nesneye göz, ağız, diş koyma; kendiliğinden eklenir.
${OBJECT_RULES()}

ÇEKİMLER
${A.catalogue()}

KURGU
- İlk çekim: ${A.FIRST.join(', ')}; son çekim: ${A.LAST.join(', ')} ("koridor" ile bitirmek canavarın geri geldiğini gösterir).
- "darbe" tam bir kez, sondan bir ya da iki önce; ardından "dagilma". En az dokuz farklı çekim kullan; aynı çekim art arda gelmez ve en fazla iki kez kullanılır.
- ${LANG_NAME[dil]} yaz: "metin", "baslik", "aciklama", "kart", "ad". Seçenek adları ve kimlikler aynen kalır.

Yalnız şu durumda uygunluk "yok" yaz: konu gerçek insanlara zarar verecek bir tarif, nefret, cinsel içerik, gerçek bir acıyı eğlenceye çevirme ya da belirli bir kişiyi aşağılama istiyorsa.

${sure} saniye: ${mn}-${mx} çekim, toplam ${wordsOf(dil, sure, 'aksiyon')} kelime, her metin en fazla ${A.LINE_MAX} harf. YALNIZCA şu JSON'u döndür:
{"uygunluk":"tam|yok","not":"yok ise kısa Türkçe açıklama","baslik":"YouTube başlığı (en fazla 80 harf)","aciklama":"2 cümle ve 3-5 etiket (#)","kart":{"baslik":"...","cagri":"..."},"mekan":"...","isik":"...","kahraman":{...},"canavar":{...},"esya":"...","nesneler":{},"cekimler":[{"tip":"...","metin":"..."}]}`;
  return [{ role: 'system', content: system }, { role: 'user', content: `Konu: ${konu}` }];
}
const PLAY = { // oyuncak rüya görünümünün ton örneği
  tr: 'Motor sesi hazır. Oyuncak daha masada. Bir parmak itiyor, ve şehir uyanıyor. Yağmur camlara vuruyor. Saksının etrafında bir tur. Neon halkanın etrafında bin tur. Önümüzde bir dinozor var. Fren yok, atlıyoruz! Bir an için yer çekimi unutuldu. Sonra duman dağılıyor. Annem çağırıyor. Yarış yarın devam eder.',
  en: 'The engine noise is ready. The toy is still on the desk. One finger pushes, and a city wakes up. Rain hits the glass. One lap around the plant pot. A thousand laps around the neon ring. There is a dinosaur ahead. No brakes, we jump! For a second, gravity forgets about us. Then the smoke clears. Mom is calling. The race goes on tomorrow.',
};
function dreamMessages({ konu, sure, dil }) {
  const [mn, mx] = R.LIMIT[sure];
  const system = `Bir çocuğun hayal gücünü anlatan, sinema gibi kısa filmler yazan bir senarist ve yönetmensin. Çocuk masasında bir oyuncakla oynar; oyuncağı her ittiğinde görüntü aynı kadrajla hayal dünyasına geçer ve orada her şey gerçektir. Kullanıcının yazdığı HER konu böyle anlatılabilir: bir meslek, bir bilim konusu, bir tarih olayı, bir hedef, bir anı. Konuyu değiştirme; oyuncak ve dünya konuyu taşısın.

SENARYO
1. Tek anlatıcı vardır: çocuğun iç sesi ya da onu sevgiyle izleyen biri. Küçük, somut, sıcak cümleler.
2. İlk cümle hemen oyunun içine girer; selam, tanıtım yok. Son cümle küçük bir gülümseme bırakır ve ilk cümleye bağlanır.
3. Oda ile rüya birbirini tamamlar: odadaki küçük iş, rüyadaki büyük macera olur (saksının çevresi yarış pisti, kitap yığını rampa).
4. Bilgi konularında en az üç doğru, somut bilgi maceranın içine yedirilsin; emin olmadığın sayı ve tarihi yazma.
5. Her çekim tek kısa cümle ya da iki çok kısa cümle (2-10 kelime); cümle o çekimde GÖRÜNENİ anlatsın.
6. Sayıları yazıyla yaz; emoji, tırnak, uzun tire kullanma. Gerçek marka, film ya da oyun karakteri adı geçmesin. Kan, silahlı şiddet, korkutucu sahne yok; çocuk hiçbir zaman gerçek tehlikede değildir.
Ton örneği (konusunu ve cümlelerini kullanma): ${PLAY[dil]}

COCUK
{"ad":"kısa ad","ten":"#rrggbb","sac":...,"sac_renk":"#rrggbb","renk":"#rrggbb tişört"}
- sac: ${F.list(KIT.HAIRS)}

OYUNCAK
{"tur":...,"nesne":"yalnız tur nesne ise kimlik","renk":"#rrggbb canlı ana renk"}
- tur: ${F.list(R.TOYS)}

DÜNYA (video boyunca aynı): ${F.list(R.WORLDS)}
ENGEL (atlanan şey; konunun nesnesi ya da oyuncak hayvan): ${Object.entries(R.CREATURES).map(([k, c]) => `${k} (${c.d})`).join(', ')} ya da bir nesne kimliği. Hazır nesneler: ${Object.entries(PROPS).map(([k, p]) => `${k} (${p[0]})`).join(', ')}

NESNELER
- Gerekirse "nesneler" içinde en fazla 3 nesne tasarla; her biri en fazla 12 parça. Kimlik: küçük İngilizce harf ve alt çizgi. Oyuncak olacak nesnenin önü +z yönüne baksın.
${OBJECT_RULES()}

ÇEKİMLER ("yer" gereken yerde: ${F.list(R.WHERE)})
${R.catalogue()}

KURGU
- İlk çekim: ${R.FIRST.join(' ya da ')}; son çekim: ${R.LAST.join(', ')}.
- En güçlü geçiş, aynı çekimin önce "oda" sonra "ruya" olarak art arda gelmesidir (yan, takip, tepe, ziplama). En az üç böyle çift kur. Aynı çekim en fazla iki kez kullanılır.
- Sonlara doğru "duman" gelsin, ardından odaya dönülsün.
- ${LANG_NAME[dil]} yaz: "metin", "baslik", "aciklama". Seçenek adları ve kimlikler aynen kalır.

Yalnız şu durumda uygunluk "yok" yaz: konu gerçek insanlara zarar verecek bir tarif, nefret, cinsel içerik, gerçek bir acıyı eğlenceye çevirme ya da belirli bir kişiyi aşağılama istiyorsa.

${sure} saniye: ${mn}-${mx} çekim, toplam ${wordsOf(dil, sure, 'ruya')} kelime, her metin en fazla ${R.LINE_MAX} harf. YALNIZCA şu JSON'u döndür:
{"uygunluk":"tam|yok","not":"yok ise kısa Türkçe açıklama","baslik":"YouTube başlığı (en fazla 80 harf)","aciklama":"2 cümle ve 3-5 etiket (#)","cocuk":{...},"oyuncak":{...},"dunya":"...","engel":"...","nesneler":{},"cekimler":[{"tip":"...","yer":"oda","metin":"..."}]}`;
  return [{ role: 'system', content: system }, { role: 'user', content: `Konu: ${konu}` }];
}
const PEOPLE_RULES = () => `{"ad":"kısa ad","yuz":...,"ten":"#rrggbb","sac":...,"sac_renk":"#rrggbb","sakal":...,"baslik":...,"kiyafet":...,"renk":"#rrggbb asıl giysi","renk2":"#rrggbb ikinci renk (şapka, kuşak, alt)"}
- yuz: ${Object.keys(KIT.FACES).join(', ')} (cocuk yalnız çocuklar için); sac: ${F.list(KIT.HAIRS)}; sakal: ${F.list(KIT.BEARDS)}
- baslik: ${F.list(KIT.HATS)}
- kiyafet: ${F.list(KIT.CLOTHES)}`;
const PEEK = { // zaman yolcusu görünümünün ton örneği
  tr: 'Sessiz ol, kapı aralık. Floransa, bin beş yüz üç. Usta fırçayı dudağın kenarında bekletiyor. O gülüşü yıllarca bitiremeyecek. Bir çayırdayım şimdi. Elma düştü, ama adam elmaya değil gökyüzüne bakıyor. Ay neden düşmüyor diye soruyor. Ve işte en sessiz an. Kimsenin olmadığı bir toprakta ilk ayak izi. Rüzgâr yok, o iz hâlâ orada.',
  en: 'Quiet now, the door is open. Florence, fifteen oh three. The master holds his brush at the corner of her lips. He will not finish that smile for years. Now I am in a meadow. The apple fell, but he is not looking at the apple. He is asking why the Moon does not fall. And here is the quietest moment. One footprint on ground nobody owns. There is no wind, so it is still there.',
};
function timeMessages({ konu, sure, dil }) {
  const [mn, mx] = Z.LIMIT[sure];
  const system = `Tarihin büyük anlarına gizlice tanık olan bir zaman yolcusunun videolarını yazan senarist ve yönetmensin. Yolcu kapı aralığından, kaya arkasından, yaprakların arasından telefonuyla çeker; kimse onu görmemelidir, ama bazen biri dönüp bakar. Her çekim ayrı bir andır: başka yer, başka yıl. Kullanıcının yazdığı HER konu böyle anlatılabilir: bir buluşun, bir şehrin, bir yemeğin, bir mesleğin, bir fikrin tarihi; "tarihin en ... anları"; bir kişinin hayatı; doğanın geçmişi, hatta geleceği. Konuyu değiştirme.

SENARYO
1. Anlatıcı yolcunun kendisidir: fısıldar gibi, meraklı, az söz söyler. İlk cümle hemen bir anın içine girer; selam, tanıtım yok.
2. Her çekimde iki ya da üç çok kısa cümle (10-20 kelime): önce ne gördüğü, sonra o anı önemli kılan şaşırtıcı ve doğru bir bilgi. Cümle o çekimde GÖRÜNENİ anlatsın.
3. Anlar zaman sırasıyla ya da şaşırtıcı bir sırayla birbirine bağlansın; son an konuyu bugüne ya da izleyiciye bağlasın.
4. Bilgiler doğru olsun. Tarihi kesin olmayan şeye "yaklaşık" de; efsaneyi efsane olarak söyle. Emin olmadığın sözü kimsenin ağzına koyma.
5. "etiket" ekrana yazılan addır (en fazla 26 harf: kişi, olay ya da buluş), "tarih" yıl ya da çağdır (en fazla 26 harf, burada rakam kullanılır).
6. "metin" içinde sayıları yazıyla yaz; emoji, tırnak, uzun tire kullanma. Marka adı geçmesin.
7. Yaşayan ya da son yetmiş yılda ölmüş gerçek kişileri kişi olarak çizme; o anları adsız insanlarla göster. Peygamberleri ve kutsal kişileri çizme; dinî anlatılarda yeri, eşyayı ve halkı göster. Kan, yara, ölüm anı, idam, işkence yok; savaş ve felaketlerde önceki ya da sonraki sessiz anı seç, saygılı anlat.
Ton örneği (konusunu ve cümlelerini kullanma): ${PEEK[dil]}

KİŞİLER ("kisiler": {"kimlik": {...}}, en fazla 8; çağına uygun giydir, kimlik küçük İngilizce harf ve alt çizgi)
${PEOPLE_RULES()}

HER ÇEKİM: {"tip":...,"yer":...,"isik":...,"saklan":...,"olay":...,"kisi":["kimlik"],"nesne":"kimlik ya da yok","olcek":...,"fark":true|false,"etiket":"...","tarih":"...","metin":"..."}
- yer: ${F.list(Z.PLACES)}
- isik: ${F.list(Z.LIGHTS)}
- saklan (gözlemcinin gizlendiği yer): ${F.list(Z.HIDES)}
- olay: ${F.list(Z.EVENTS)}
- olcek (nesnenin boyu): ${F.list(Z.SCALES)}
- fark: true ise kişi sonunda dönüp gözlemciyi görür; videoda en fazla üç kez, resim, calis, dus gibi sakin anlarda.

ÇEKİM TİPLERİ
${Z.catalogue()}

NESNELER
- hazır: ${Object.entries(PROPS).map(([k, p]) => `${k} (${p[0]})`).join(', ')}
- Konunun asıl nesnelerini "nesneler" içinde SEN tasarla (en fazla 5; her biri en fazla 14 parça): gemi, piramit, kule, uçak, dinozor, matbaa, teleskop... İlk bakışta tanınsın. Kimlik: küçük İngilizce harf ve alt çizgi.
${OBJECT_RULES()}

KURGU
- Her çekimin yeri bir öncekinden farklı olsun; en az beş farklı yer ve en az beş farklı çekim tipi kullan. Saklanma yeri de değişsin.
- Büyük yapı ve taşıtlar için "izle", "adim" ya da "sahne" ile olcek buyuk ya da dev seç; elde tutulan şeyler için "calis", "kaldir", "dus" ile el.
- ${LANG_NAME[dil]} yaz: "metin", "etiket", "tarih", "baslik", "aciklama". Seçenek adları ve kimlikler aynen kalır.

Yalnız şu durumda uygunluk "yok" yaz: konu gerçek insanlara zarar verecek bir tarif, nefret, cinsel içerik, tarihî bir acıyı inkâr ya da alay, veya belirli bir kişiyi aşağılama istiyorsa.

${sure} saniye: ${mn}-${mx} çekim, toplam ${wordsOf(dil, sure, 'zaman')} kelime, her metin en fazla ${Z.LINE_MAX} harf. YALNIZCA şu JSON'u döndür:
{"uygunluk":"tam|yok","not":"yok ise kısa Türkçe açıklama","baslik":"YouTube başlığı (en fazla 80 harf)","aciklama":"2 cümle ve 3-5 etiket (#)","kisiler":{},"nesneler":{},"cekimler":[...]}`;
  return [{ role: 'system', content: system }, { role: 'user', content: `Konu: ${konu}` }];
}
const VERSE = { // tablonun içine görünümünün ton örneği
  tr: 'Biri veriyor, biri bekliyor. Yaklaş, yüzünde acele yok. Milyonlarca yıldır aynı ateşi taşıyor. İki parmak arasında bir nefeslik boşluk. Karşıdaki henüz ne aldığını bilmiyor. Gözüne bak, içinde bir sonraki hikâye var.',
  en: 'One gives, one waits. Come closer, there is no hurry in that face. The same fire, carried for a million years. Between two fingers, the space of one breath. The other does not know yet what this is. Look into the eye, the next story is inside.',
};
function paintMessages({ konu, sure, dil }) {
  const n = T.LIMIT[sure][0] / T.NSHOT, own = (o) => F.list(o);
  const system = `Altın ışıklı yağlı boya tabloların içinde kesintisiz uçan kısa videoların senaristi ve sanat yönetmenisin. Her tabloda iki kişi birbirine uzanır, parmak uçları neredeyse değer; aralarında konunun simgesi parlar. Kamera kesmeden uçar: tablonun tamamı, uzatan kişinin omzu, kolu, parmakların arası, karşıdakinin yüzü ve gözü. Göz bebeğinin içinden sıradaki tablo açılır; son gözden ilk tabloya dönülür, video sonsuz döngüdür. Kullanıcının yazdığı HER konu böyle anlatılabilir: bilgi, buluş, sevgi, tarih, bilim, meslek, spor, bir duygu, bir yer. Konuyu değiştirme.

TABLOLAR: tam ${n} tablo. Her tablo konunun bir aşaması ya da yüzüdür: bir şeyi veren ("veren") ve onu alan ("alan") iki kişi. Kişi konunun insan kılığındaki simgesi de olabilir (deniz, bilim, zaman, gelecek); adı değil hareketi anlatır.
{"yer":...,"isik":...,"veren":{kişi,"durus":...},"alan":{kişi,"durus":...},"nesne":"kimlik"}
- yer: ${own(T.PLACES)}
- isik: ${own(T.LIGHTS)}
- veren.durus: ${own(T.GIVE)}
- alan.durus: ${own(T.TAKE)}
- kişi: ${PEOPLE_RULES()}
- Tabloların yeri, ışığı ve kişileri birbirinden farklı olsun. "ucan" kişinin "renk2"si dalgalanan pelerinin rengidir: güçlü bir renk seç. Büyük şapka ve miğferden kaçın; alan kişinin yüzü açık olsun.
- nesne iki elin arasında parlayan küçük simgedir. Hazır: ${Object.entries(PROPS).map(([k, p]) => `${k} (${p[0]})`).join(', ')}. Uygunu yoksa "nesneler" içinde sen tasarla (en fazla 5; her biri en fazla 14 parça, tek bakışta tanınan sade biçim; kimlik küçük İngilizce harf ve alt çizgi).
${OBJECT_RULES()}

ÇEKİMLER: her tablo için bu beş çekim, tam bu sırayla (toplam ${n * T.NSHOT}):
${T.catalogue()}
{"tip":...,"metin":"..."}

ANLATIM
1. Şiir gibi sade, sakin ve gizemli; her metin tek kısa cümle (4-9 kelime). İlk cümle hemen merak uyandırsın; selam, tanıtım yok.
2. Cümle o çekimde görünen şeye değsin: omuz, kol, parmak arası, yüz, göz. Ama konuyu da ilerletsin: en az ${n + 1} cümlede konuya ait doğru, somut bir bilgi olsun; boş süslü söz yazma.
3. "goz" cümlesi sıradaki tabloyu merak ettirsin; en son "goz" cümlesi ilk cümleye bağlansın, video başa dönünce anlam sürsün.
4. Sayıları yazıyla yaz; emoji, tırnak, uzun tire, marka adı yok. Emin olmadığın bilgiyi yazma.
5. Yaşayan ya da yakın zamanda ölmüş gerçek kişileri, Tanrı'yı, peygamberleri ve kutsal kişileri çizme ve seslendirme; ünlü bir tabloyu birebir tarif etme, kendi sahneni kur. Kişiler giyinik ve saygılı.
Ton örneği (konusunu ve cümlelerini kullanma): ${VERSE[dil]}

${LANG_NAME[dil]} yaz: "metin", "baslik", "aciklama". Seçenek adları ve kimlikler aynen kalır.
Yalnız şu durumda uygunluk "yok" yaz: konu gerçek insanlara zarar verecek bir tarif, nefret, cinsel içerik ya da belirli bir kişiyi aşağılama istiyorsa.

${sure} saniye, toplam ${wordsOf(dil, sure, 'tablo')} kelime, her metin en fazla ${T.LINE_MAX} harf. YALNIZCA şu JSON'u döndür:
{"uygunluk":"tam|yok","not":"yok ise kısa Türkçe açıklama","baslik":"YouTube başlığı (en fazla 80 harf)","aciklama":"2 cümle ve 3-5 etiket (#)","nesneler":{},"tablolar":[...],"cekimler":[...]}`;
  return [{ role: 'system', content: system }, { role: 'user', content: `Konu: ${konu}` }];
}
const SKIT = { // esnaf skecinin ton örneği
  tr: 'Müşteri: Usta, telefon şarj olmuyor. / Usta: Oğlum, müşterinin cebini aç. / Müşteri: Cebimi mi? / Usta: Orada bir kilo tüy var, telefon nefes alamıyor. / Çırak: Usta, tüyü de sayayım mı? / Usta: Say, kiloyla satarız.',
  en: 'Customer: My phone will not charge. / Boss: Kid, open the gentleman\'s pocket. / Customer: My pocket? / Boss: There is a pound of lint in there, the phone can\'t breathe. / Helper: Boss, should I weigh the lint? / Boss: Weigh it, we sell by the pound.',
};
function sitcomMessages({ konu, sure, dil }) {
  const [mn, mx] = E.LIMIT[sure];
  const system = `Mahalle esnafının dükkânında geçen kısa durum komedisi skeçleri yazan senarist ve yönetmensin. Üç kişi var: her şeye bir açıklaması olan usta, saf ama lafı gediğine koyan çırak ve derdini anlatmaya çalışan müşteri. Kullanıcının yazdığı HER konu bu dükkâna gelir: yapay zekâ, tarih, uzay, sağlık, para, sınav, ilişki. Konuyu değiştirme; konuya uyan dükkânı seç ve konuyu dükkânın diliyle, benzetmeyle konuştur (uzay konusu tamircide motor gibi, tarih kırtasiyede eski defter gibi).

SKEÇ
1. Bütün sözler karşılıklı konuşmadır, anlatıcı yok. Her çekim tek kişinin tek kısa sözü (2-9 kelime, en fazla ${E.LINE_MAX} harf). Gündelik, canlı konuşma dili; hafif esnaf ağzı olabilir ama okunaklı yaz.
2. İlk söz doğrudan dertle başlar ve merak uyandırır; selamlaşma yok.
3. Yanlış anlama adım adım büyür: her söz öncekine cevap versin. En az üç küçük espri, ortada bir dönüş, sonda herkesi ters köşe yapan tek cümlelik vuruş.
4. Komedi durumdan ve kelime oyunundan çıksın; kimsenin kökeni, bedeni, inancı, cinsiyeti, şivesi aşağılanmasın. Küfür, argo, cinsellik, gerçek marka ve gerçek kişi adı yok.
5. Konuyla ilgili en az iki doğru bilgi şakanın içine girsin. Tehlikeli ya da yanlış öğüt verilecekse aynı skeçte düzeltilsin; sağlık ve hukukta "uzmanına git" vuruşu iyi durur.
6. Sayıları yazıyla yaz; emoji, tırnak, uzun tire yok. Konuşanın adını metne yazma.
Ton örneği (konusunu ve cümlelerini kullanma): ${SKIT[dil]}

DÜKKÂN "dukkan": {"tur":...,"tabela":"komik dükkân adı, en fazla 24 harf","alt":"ne iş yaptığı, en fazla 30 harf"}
- tur: ${F.list(E.SHOPS)}

KİŞİLER "usta", "cirak", "musteri": ${PEOPLE_RULES()}
- ayrıca "yapi": ${F.list(E.BUILD)}; "ses": ${F.list(E.VOICE)}
- Üçü siluetten ayrılsın: farklı yapı, saç, giysi rengi. Dükkâna uygun giydir (tamirci tulum, eczacı onluk). "tulum" giyende renk2 iç gömlektir.

HER ÇEKİM: {"tip":...,"kisi":"konuşan: usta|cirak|musteri","kime":"usta|cirak|musteri","duygu":...,"jest":...,"nesne":"kimlik ya da yok","vurgu":["metinden 1-3 kelime"],"metin":"..."}
- duygu: ${F.list(E.MOOD)}
- jest: ${F.list(E.GEST)}
- vurgu: sarı yazılacak kelimeler; yalnız esprinin ya da bilginin düğüm kelimesi, metindekiyle aynı yazılır. Her çekimde olması gerekmez.

ÇEKİM TİPLERİ
${E.catalogue()}

NESNELER: tezgâhta duran, getirilen, elde tutulan şeyler.
- hazır: ${Object.entries(PROPS).map(([k, p]) => `${k} (${p[0]})`).join(', ')}
- Uygunu yoksa "nesneler" içinde SEN tasarla (en fazla 5; her biri en fazla 14 parça). Kimlik: küçük İngilizce harf ve alt çizgi.
${OBJECT_RULES()}

KURGU
- İlk çekim genis, dis ya da ikili. Konuşmanın gövdesi omuz ile yakin arasında gidip gelsin; en az bir tepki, bir incele ya da getir ve bir dis ya da ugurla kullan. genis en fazla üç kez.
- En komik sözden sonra tepki ile karşıdakinin donup kalan yüzünü göster. Aynı tip ve aynı kişi art arda gelmesin.
- ${LANG_NAME[dil]} yaz: "metin", "vurgu", "tabela", "alt", "baslik", "aciklama". Seçenek adları ve kimlikler aynen kalır.

Yalnız şu durumda uygunluk "yok" yaz: konu gerçek insanlara zarar verecek bir tarif, nefret, cinsel içerik, bir acıyla alay ya da belirli bir kişiyi aşağılama istiyorsa.

${sure} saniye: ${mn}-${mx} çekim, toplam ${wordsOf(dil, sure, 'esnaf')} kelime. YALNIZCA şu JSON'u döndür:
{"uygunluk":"tam|yok","not":"yok ise kısa Türkçe açıklama","baslik":"YouTube başlığı (en fazla 80 harf)","aciklama":"2 cümle ve 3-5 etiket (#)","dukkan":{},"usta":{},"cirak":{},"musteri":{},"nesneler":{},"cekimler":[...]}`;
  return [{ role: 'system', content: system }, { role: 'user', content: `Konu: ${konu}` }];
}
const WITNESS = { // dev kahraman görünümünün ton örneği
  tr: 'Bu dev her gece yanından geçiyor, sen onu hiç görmüyorsun. Şu üç yavru yolun ortasında kalmış. Yukarı bak, su deposu kopuyor! Tam üstlerine geliyor. Ve onu elleriyle yakaladı. İçindeki tonlarca su boşalıyor, yavrulara bir damla değmiyor. Vücudundaki savunma her gün tam olarak bunu yapıyor.',
  en: 'This giant walks past you every night, and you never notice. Three little ones are stuck in the road. Look up, the water tank is breaking loose! It is falling right on them. And he catches it with his bare hands. Tons of water pour out, and not one drop touches them. Your immune system does exactly this, every day.',
};
function giantMessages({ konu, sure, dil }) {
  const [mn, mx] = B.LIMIT[sure];
  const system = `Bir görgü tanığının telefonuyla çekilmiş gibi duran "dev kahraman" videolarının senaristi ve yönetmenisin. Kalabalık bir yerde dev bir kahraman yürür; tepeden kocaman bir tehlike kopar; dev onu elleriyle havada yakalar, içindeki boşalır, ayaklarının dibindeki minikler kurtulur, kalabalık alkışlar. Kullanıcının yazdığı HER konu bu olayla anlatılır: devin kim olduğu, düşen tehlikenin ne olduğu ve korunan miniklerin kim olduğu konunun simgesidir. Bağışıklık anlatılıyorsa dev savunma hücresi, tehlike virüs, minikler sağlıklı hücrelerdir; ozon anlatılıyorsa dev ozon tabakası, tehlike zararlı ışınlardır. Konuyu değiştirme.

ANLATIM
1. Anlatıcı kalabalıktaki görgü tanığıdır: şaşkın, kısa, canlı cümleler. İlk cümle hemen merak uyandırır; selam, tanıtım yok.
2. Her çekimde bir ya da iki kısa cümle (6-14 kelime). Cümle o çekimde GÖRÜNENİ söylesin ve konunun gerçeğine bağlasın.
3. Simge en geç yakalama çekiminden sonra açıkça söylensin: bu dev aslında kim, düşen şey aslında ne. En az üç doğru, somut bilgi ver; sayı kullanıyorsan emin ol.
4. Son söz izleyiciye dokunsun: onun hayatındaki karşılığı.
5. Sayıları yazıyla yaz; emoji, tırnak, uzun tire, marka adı, gerçek kişi adı yok. Olay kurmacadır: gerçek bir haber, gerçek bir kaza ya da gerçek bir yerdeki olay gibi sunma. Kimse yaralanmaz, kan yok; hiçbir insan topluluğunu tehlike olarak gösterme.
Ton örneği (konusunu ve cümlelerini kullanma): ${WITNESS[dil]}

SAHNE (video boyunca aynı kalır)
- "yer": ${F.list(B.PLACES)}
- "hava": ${F.list(B.SKIES)}
- "kahraman": dev; ${PEOPLE_RULES()}
  kiyafet "atlet" devin kaslarını en iyi gösterir (renk = atlet, renk2 = pantolon). Konuya uyan başka giysi de olur.
- "tehlike": gökten düşen dev nesne. "depo" (çatıdan kopan ahşap su deposu), hazır bir nesne ya da "nesneler" içinde SENİN tasarladığın, konuyu ilk bakışta anlatan nesne. Toplu, dolgun biçimli olsun; elle tutulacak.
- "sizinti" (yakalayınca içinden çıkan): ${F.list(B.SPILL)}
- "minik": korunanlar. ${F.list(B.TINY)}; ya da hazır/tasarlanmış nesne (hücre, fidan, dünya, kitap). "adet": 1-3
- hazır nesneler: ${Object.entries(PROPS).map(([k, p]) => `${k} (${p[0]})`).join(', ')}
- "nesneler": en fazla 5; her biri en fazla 14 parça. Kimlik: küçük İngilizce harf ve alt çizgi.
${OBJECT_RULES()}

ÇEKİM TİPLERİ
${B.catalogue()}

KURGU
- Sıra: önce "önce" çekimleri (yuruyus, minik ya da bakis ile başla; kamci ve hemen ardından dusus gelsin), sonra tam bir "yakala", sonra "sonra" çekimleri. Aynı tip art arda gelmesin.
- Son çekim indir, veda ya da alkis olsun.
- ${LANG_NAME[dil]} yaz: "metin", "baslik", "aciklama". Seçenek adları ve kimlikler aynen kalır.

Yalnız şu durumda uygunluk "yok" yaz: konu gerçek insanlara zarar verecek bir tarif, nefret, cinsel içerik, gerçek bir felaketi uydurma görüntüyle gösterme ya da belirli bir kişiyi aşağılama istiyorsa.

${sure} saniye: ${mn}-${mx} çekim, toplam ${wordsOf(dil, sure, 'dev')} kelime, her metin en fazla ${B.LINE_MAX} harf. YALNIZCA şu JSON'u döndür:
{"uygunluk":"tam|yok","not":"yok ise kısa Türkçe açıklama","baslik":"YouTube başlığı (en fazla 80 harf)","aciklama":"2 cümle ve 3-5 etiket (#)","yer":"...","hava":"...","kahraman":{},"tehlike":"...","sizinti":"...","minik":"...","adet":2,"nesneler":{},"cekimler":[{"tip":"...","metin":"..."}]}`;
  return [{ role: 'system', content: system }, { role: 'user', content: `Konu: ${konu}` }];
}
const PLANS = { ruya: dreamMessages, zaman: timeMessages, tablo: paintMessages, esnaf: sitcomMessages, dev: giantMessages };
function planMessages({ konu, sure, dil, gorunum }) {
  if (PLANS[gorunum]) return PLANS[gorunum]({ konu, sure, dil });
  if (gorunum === 'aksiyon') return actionMessages({ konu, sure, dil });
  if (gorunum === 'duello') return duelMessages({ konu, sure, dil });
  if (gorunum === 'kil') return clayMessages({ konu, sure, dil });
  if (gorunum === 'fener') return lanternMessages({ konu, sure, dil });
  const [mn, mx] = G.LIMIT[sure];
  const system = `Dikey kısa videolar yazan usta bir senarist ve yönetmensin. Mürekkep çizgili, üç boyutlu bir dünyada minicik bir kahraman ve yardımcı hayvanı izleyiciye konuyu yaşatarak anlatır. Kullanıcının yazdığı HER konu işlenebilir: bilim, tarih, sağlık, teknoloji, günlük hayat, ekonomi, doğa, spor, felsefe, masal, "nasıl yapılır", "ne olurdu". Konuyu değiştirme, kaçınma; ona en uygun anlatımı bul.

ANLATIM (konuya göre birini seç)
- nasıl yapılır / nasıl kurtulunur: ciddi bir uzman edasıyla adım adım rehber; mizah saçma durumun soğukkanlı anlatımından gelir.
- nasıl çalışır / neden olur: merak uyandıran bir gerçekle başla, sebebini adım adım aç, gündelik bir benzetmeyle oturt.
- tarih, biyografi, olay: kişinin ya da olayın hikâyesi; zaman sırasıyla, dönüm noktasıyla.
- kıyas, liste, "ne olurdu": en şaşırtıcısından başla, sonuca doğru büyüt.
Acı olaylarda (savaş, afet, hastalık, ölüm) şaka yapma; saygılı ve sade anlat.

SENARYO
1. İlk cümle kanca: beklenmedik, somut, konuyla doğrudan ilgili. Giriş, selam, tanıtım yok.
2. Her cümle bir öncekinden doğsun: "Çünkü", "Ama", "Sonra", "İşte bu yüzden". Kopuk bilgi listesi olmasın. Son cümle ilk cümleye bağlansın ya da akılda kalan bir sonuç bıraksın.
3. Her çekim TEK kısa cümle ya da iki çok kısa cümle (3-12 kelime). Konuşma dili, somut fiiller.
4. Cümle, o çekimde GÖRÜNENİ anlatmalı. Cümlede geçen önemli şey ekranda olsun; bunun için gereken nesneyi tasarla. Aynı nesne video boyunca aynı kimlikle kullanılsın.
5. Yardımcı hayvan en fazla bir kez, "ciglik" çekiminde bağırır; konu ağırsa hiç kullanma.
6. Bilgiler doğru olsun; emin olmadığın sayıyı, tarihi, sözü yazma. Efsane ve hayal konularında kendi iç mantığına sadık kal.
7. Başkasının film, oyun, çizgi roman karakterini ya da logosunu çizme. Kan, vahşet, cinsellik, gerçek kişiye hakaret yok.
8. Sayıları yazıyla yaz ("on iki metre"); emoji, tırnak, uzun tire kullanma (T-rex gibi adlardaki kısa çizgi kalır).
Bilgi anlatımı ton örneği (konusunu ve cümlelerini kullanma): ${PLAIN[dil]}
Rehber ton örneği (konusunu ve cümlelerini kullanma): ${SAMPLE[dil].slice(0, 9).join(' ')}

DÜNYA
- mekan: ${opts(G.PLACES)}. Bir çekime "mekan" yazarak o çekimin yeri değiştirilebilir (ör. önce oda, sonra uzay).
- zaman: ${G.TIMES.join(', ')}. Çekime "zaman" yazılarak vakit değiştirilebilir.
- kahraman.kiyafet ve "konus" çekimindeki kisi: ${opts(G.KITS)}; cins: kadin | erkek
- yardimci: ${opts(G.PALS)}
- hava (müziğin havası): ${opts(G.HAVA)}
- yaratik: yok, ya da ${Object.entries(CREATURES).map(([k, c]) => `${k} (${c.d}; ${c.yer === 'deniz' ? 'yalnız deniz' : 'oda, uzay ve deniz dışında her yer'}; boyu yaklaşık ${c.boy} m)`).join(', ')}. Yaratığı YALNIZ konu doğrudan onunla ilgiliyse kullan; diğer bütün konularda "yok" yaz.
- hazır nesneler: ${Object.entries(PROPS).map(([k, p]) => `${k} (${p[0]})`).join(', ')}

KENDİ NESNELERİN
Konunun asıl nesnelerini "nesneler" içinde basit parçalardan SEN tasarla (2-7 nesne): gezegen, kalp, piramit, beyin, telefon, kale, atom, gemi, banknot, bakteri, yemek, hayvan... Kimlik: küçük İngilizce harf ve alt çizgi. İlk bakışta tanınacak kadar belirgin olsun: önce ana gövde, sonra onu tanıtan 3-8 ayrıntı.
- Eksenler: x sağ, y yukarı, z kameraya doğru (ön yüz +z). Ölçü birimi serbest; nesne kendiliğinden ölçeklenir ve yere oturtulur.
- parça: {"b":biçim,"yer":[x,y,z] merkez,"olcu":[...],"don":[x,y,z] derece (isteğe bağlı),"renk":"#rrggbb","doku":...,"ad":"etiket bağlanacaksa kısa ad","ayna":true (x'te aynalı eşini de koyar)}
- biçimler: kutu olcu [en,boy,derinlik]; kure olcu [en,boy,derinlik] (yumurta ve yassı biçimler de); silindir olcu [çap,yükseklik] dik durur; koni olcu [alt çap,yükseklik,üst çap]; piramit olcu [alt kenar,yükseklik,üst kenar]; halka olcu [çap,kalınlık] yatay durur, dik için don [90,0,0]; cubuk "yer"den "uc" noktasına, olcu [baştaki kalınlık,sondaki]; ucgen "kose":[[x,y,z] x3], olcu [kalınlık] (kanat, yelken, çatı).
- doku: duz, parlak, metal, ahsap, tas, tugla, pencere (pencereli bina yüzü), tuy (kürk), telek, pul, deri (benekli), isik (kendi ışığı var: alev, lamba, yıldız, lav), gezegen (renk = okyanus; kıta ve bulutları kendisi çizer), goz (öne bakan göz küresi).
- Bir nesne en fazla ${PART_MAX} parça (aynalı parça iki sayılır). Canlı, doygun ve birbirinden ayrılan renkler seç; parçalar birbirine değsin, havada kopuk durmasın. Yazı ya da harf modelleme. Yanlış anlaşılacak, müstehcen ya da gülünç bir şeye benzeyebilecek biçimden kaçın. Hazır listede varsa (beyin, kalp, dunya...) onu kullan, yeniden tasarlama.
Örnek: ${DESIGNS}

ÇEKİM TİPLERİ
${G.catalogue()}

KURGU
- Yaratıksız videoda ilk çekim: ${G.FIRST.join(', ')}; son çekim: ${G.LAST.join(', ')}. Yaratıklı videoda ilk "acilis", son "surpriz" en iyisidir.
- Aynı tip art arda gelmez. Her tip en fazla iki kez; "dev", "sayi", "grafik", "liste", "surec", "ciglik", "goz", "boy" en fazla bir kez. En az yedi farklı tip kullan.
- Çekimlerin çoğunda konunun kendi nesneleri görünsün. Aynı nesneyi farklı çekimlerde büyüterek, inceleyerek, dönüştürerek kullan.
- Ekran yazıları (kiyas_yazi, olcu, yazilar, sayi) anlatımla çelişmesin, kısa olsun.
- ${LANG_NAME[dil]} yaz: "metin", ekran yazıları, "baslik", "aciklama" ${LANG_NAME[dil]} olacak. Seçenek adları ve kimlikler aynen kalır.

Yalnız şu durumda uygunluk "yok" yaz: konu gerçek insanlara zarar verecek bir tarif, nefret, cinsel içerik ya da belirli bir kişiyi aşağılama istiyorsa. Çizimi zor diye asla reddetme.

${sure} saniye: ${mn}-${mx} çekim, toplam ${WORDS[dil][sure]} kelime. YALNIZCA şu JSON'u döndür:
{"uygunluk":"tam|yok","not":"yok ise kısa Türkçe açıklama","baslik":"YouTube başlığı (en fazla 80 harf)","aciklama":"2 cümle ve 3-5 etiket (#)","mekan":"...","zaman":"...","hava":"...","kahraman":{"kiyafet":"...","cins":"..."},"yardimci":"...","yaratik":"yok","nesneler":{"kimlik":{"ad":"...","parcalar":[...]}},"cekimler":[{"tip":"...","metin":"...","konusan":"anlatici","<parametre>":"<değer>"}]}`;
  return [{ role: 'system', content: system }, { role: 'user', content: `Konu: ${konu}` }];
}
const asker = (chat, onChild) => chat || ((m) => (claudeCodeAvailable() ? claudeCodeChat(m, { onChild }) : writerChat(m)));
const wordCount = (s) => s.cekimler.reduce((n, c) => n + c.metin.split(/\s+/).length, 0);
// Süreyi sözcük sayısı belirler; biraz taşma olağan, fazlası Claude'a geri gönderilir
const fits = (dil, sure) => (story) => { const max = Number(wordsOf(dil, sure, story.gorunum).split('-')[1]), n = wordCount(story); if (n > max * 1.1) throw new Error(`metin çok uzun: toplam ${n} kelime, en fazla ${max} olmalı; cümleleri kısalt`); return story; };
async function planStory(req, { chat, onChild } = {}) {
  const fit = fits(req.dil, req.sure);
  const r = await requestPlan(withWatch(planMessages(req)), (o) => {
    if (o.uygunluk === 'yok') return { unfit: String(o.not || '').slice(0, 300) };
    const story = G.cleanStory({ ...o, gorunum: req.gorunum }, req);
    return { story: fit(story), note: '' };
  }, (x) => x.story?.cekimler[0].metin, { chat: asker(chat, onChild), maxAttempts: 3 });
  if (r.unfit !== undefined) throw Object.assign(new Error('konu uygun değil'), { userMessage: `Bu konu için video hazırlanamıyor. ${r.unfit}`.trim() });
  return r;
}

const TONE = { ruya: ' bu bir çocuğun oyununu anlatan sıcak bir kısa filmdir; cümleler küçük ve neşeli kalsın;', zaman: ' anlatıcı tarihî anları gizlice izleyen bir zaman yolcusudur, fısıldar gibi konuşur; her çekimin metni iki ya da üç kısa cümle olabilir; "etiket" ve "tarih" ekrana yazılır, onları da çevir (en fazla 26 harf, tarihte rakam kalsın, ör. MÖ 44 / 44 BC);', tablo: ' anlatıcı bir tablonun içinde uçar; cümleler kısa, sakin ve şiirli kalsın;', esnaf: ' bu bir dükkânda geçen üç kişilik komedi skecidir; kelime kelime değil, espri hedef dilde de komik olacak biçimde uyarla; "tabela" (en fazla 24 harf) ile "alt" (en fazla 30 harf) dükkân tabelasıdır, onları da çevir; "vurgu" yeni metinde aynen geçen 1-3 kelimedir;', dev: ' anlatıcı olayı telefonuyla çeken şaşkın bir görgü tanığıdır; kısa ve canlı konuşur;' };
function translateMessages(story, dil) {
  const system = `Kısa videoların anlatımını ${LANG_NAME[story.dil]} dilinden ${LANG_NAME[dil]} diline uyarlarsın. Kelime kelime çevirme: o dilde bir anlatıcının söyleyeceği kadar doğal ve kısa yaz, özgün tonunu (mizah ya da ciddiyet) koru;${story.gorunum === 'kil' ? ' bu iki kişinin konuşmasıdır, "konusan" alanı kimin söylediğini gösterir ve değişmez, adını metne yazma;' : story.gorunum === 'duello' ? ' bu bir anime dövüş fragmanıdır: ağır, kısa, kesin; "adlar" iki rakibin ekrana yazılan adıdır, onları da çevir (en fazla 22 harf);' : story.gorunum === 'aksiyon' ? ' bu gerilimli ve komik bir anime aksiyon sahnesidir; "kart" videonun altındaki başlıktır (baslik en fazla 110, cagri en fazla 30 harf), "canavar_adi" ekrana yazılır (en fazla 30 harf), onları da çevir;' : TONE[story.gorunum] || ''} anlam, nesneler ve bilgiler aynen kalsın.
- metin: her çekimde tek kısa cümle ya da iki çok kısa cümle, en fazla ${{ kil: K, duello: D, aksiyon: A, ruya: R, zaman: Z, tablo: T, esnaf: E, dev: B }[story.gorunum]?.LINE_MAX || G.LINE_MAX} harf. Bütün çekimlerin toplamı ${wordsOf(dil, story.sure, story.gorunum)} kelime olsun. Çekim sayısı ve sırası aynı kalsın. Tamamı büyük harfle yazılmış bağırma cümlesi yine büyük harfle ve en fazla 4 kelime olsun.
- Ekran yazıları (varsa): kiyas_yazi en fazla 16, olcu en fazla 12, sayi en fazla 9, birim en fazla 6, yazilar dizisindeki her yazı en fazla 18 harf. yazilar aynı sayıda ve sırada kalsın.
- Sayıları yazıyla yaz; emoji, tırnak, uzun tire kullanma (T-rex gibi adlardaki kısa çizgi kalır).
- Video başlığı en fazla 80 harf; açıklama ve # etiketleri de uyarlansın.
Ton örneği: ${(story.gorunum === 'fener' ? POEM[dil] : story.gorunum === 'kil' ? TALK[dil] : story.gorunum === 'duello' ? TRAILER[dil] : story.gorunum === 'aksiyon' ? CHASE[dil] : story.gorunum === 'ruya' ? PLAY[dil] : story.gorunum === 'zaman' ? PEEK[dil] : story.gorunum === 'tablo' ? VERSE[dil] : story.gorunum === 'esnaf' ? SKIT[dil] : story.gorunum === 'dev' ? WITNESS[dil] : story.yaratik ? SAMPLE[dil].slice(0, 6).join(' ') : PLAIN[dil])}
YALNIZCA aynı yapıda JSON döndür.`;
  return [{ role: 'system', content: system }, { role: 'user', content: JSON.stringify(G.textsOf(story)) }];
}
async function translate(story, dil, { chat, onChild } = {}) {
  try {
    return (await requestJson(translateMessages(story, dil), (o) => ({ story: fits(dil, story.sure)(G.translateStory(story, o, dil)) }), { chat: asker(chat, onChild), maxAttempts: 3 })).story;
  } catch (e) { throw Object.assign(e, { userMessage: `${LANG_NAME[dil]} sürüm yazılamadı (Claude yanıt vermedi ya da kullanım sınırı doldu). Biraz sonra tekrar deneyin.` }); }
}

// Seslendirme başlamadan önce kota yeterli mi: yarım kalmış ses boşuna karakter harcamasın
async function checkVoice(story) {
  if (story.anlatim === false) return; // seslendirme kapalı: kredi harcanmaz
  if (voiceOf(story.dil, story.ses).kaynak !== 'elevenlabs') return;
  const p = getProvider('elevenlabs'), ready = await p.available();
  if (!ready.ok) throw Object.assign(new Error('ElevenLabs kullanılamıyor'), { userMessage: 'ElevenLabs bağlantısı hazır değil. Ücretsiz seslerden birini seçin ya da Ayarlar sayfasından API anahtarını kontrol edin.' });
  const need = story.cekimler.map((_, i) => castOf(story, i)).filter((c) => !isCached(c.text, c.voice, p, c.rate, story.dil, c.emotion)).reduce((n, c) => n + c.text.length, 0);
  const q = need ? await p.quota().catch(() => null) : null;
  if (q && q.remaining < need) throw Object.assign(new Error('kota yetersiz'), { userMessage: `ElevenLabs karakter hakkınız bu videoya yetmiyor (kalan ${q.remaining}, gereken ${need}). Ücretsiz seslerden birini seçebilirsiniz.` });
}

function renderStory(story, out, poster, { onChild, onProgress } = {}) {
  return new Promise((resolve, reject) => {
    const plan = `${out}.plan.json`;
    fs.writeFileSync(plan, JSON.stringify(story));
    const child = spawn(process.execPath, [path.join(__dirname, '..', 'scripts', 'ink-render.js'), plan, out, '--kapak', poster], { windowsHide: true });
    onChild?.(child);
    let err = '';
    const timer = setTimeout(() => child.kill(), RENDER_TIMEOUT_MS);
    child.stdout.on('data', (d) => { const m = String(d).match(/(SES|PROGRESS) (\d+)/g); if (m) { const [k, n] = m[m.length - 1].split(' '); onProgress?.(k === 'SES' ? 'voice' : 'render', Number(n)); } });
    child.stderr.on('data', (d) => { err = (err + d).slice(-1500); });
    child.on('error', (e) => { clearTimeout(timer); rm(plan); reject(e); });
    child.on('close', (code) => {
      clearTimeout(timer); rm(plan);
      if (code === 0) return resolve();
      const known = err.match(/KULLANICI (.+)/);
      reject(Object.assign(new Error(err.trim() || `çıkış kodu ${code}`), known ? { userMessage: known[1].trim() } : {}));
    });
  });
}

// --- rotalar ----------------------------------------------------------------------------------------------
function registerInkRoutes(app, deps = {}) {
  const render = deps.render || renderStory, voiceCheck = deps.render ? async () => {} : checkVoice;
  const jobs = new Map(); // kullanıcı → son iş
  let running = null; (app.locals.isler ||= []).push(() => running);
  const err = (res, status, error) => res.status(status).json({ error });
  const jobView = (j) => (j ? { id: j.id, kind: j.kind, status: j.status, progress: j.progress, konu: j.konu, adim: j.adim, adimlar: j.adimlar, error: j.error || null, videoId: j.videoId || null, startedAt: j.startedAt } : null);
  const summary = (v) => ({ id: v.id, konu: v.konu, baslik: v.story.baslik, gorunum: v.story.gorunum || 'murekkep', yaratik: v.story.yaratik || null, mekan: v.story.mekan, sure: v.story.sure, dil: v.story.dil, created_at: v.created_at, updated_at: v.updated_at || v.created_at });
  const newId = () => `mk-${crypto.randomBytes(8).toString('hex')}`;
  const voices = panelVoices(false);
  const pickVoices = (b, old = {}) => ({ tr: voiceOf('tr', b?.tr || old.tr).id, en: voiceOf('en', b?.en || old.en).id });
  const siblings = (user, v) => list(user).filter((x) => x.id !== v.id && (x.grup || x.id) === (v.grup || v.id));

  const yayin = studioPublish(app, '/api/ink', { load, fileOf, chat: deps.publishChat || deps.chat, source: (v) => ({ topic: v.konu, title: v.story.baslik, narration: v.story.cekimler.map((c) => c.metin).join(' '), format: 'dikey' }) });

  // İki dilli üretimde adımlar sırayla işlenir; ikinci dil yarıda kalsa da biten video kayıtlı kalır
  async function run(job, steps) {
    for (const [i, s] of steps.entries()) { Object.assign(job, { videoTarget: s.id, adim: i + 1, status: s.status, progress: 0 }); if (!(await runStep(job, s))) break; }
    if (!job.stopped && job.status !== 'error') Object.assign(job, { status: 'done', progress: 100 });
    if (running === job) running = null;
  }
  async function runStep(job, { work, status }) {
    const id = job.videoTarget, dir = path.dirname(fileOf(job.user, id)), tmp = path.join(dir, `${id}.yeni.mp4`), png = path.join(dir, `${id}.yeni.png`);
    const onChild = (c) => { job.child = c; if (job.stopped) c.kill(); };
    const check = () => { if (job.stopped) throw new Error('durduruldu'); };
    try {
      fs.mkdirSync(dir, { recursive: true });
      const v = await work({ onChild });
      check();
      Object.assign(job, { status: 'voice', progress: 0 });
      await voiceCheck(v.story);
      check();
      await render(v.story, tmp, png, { onChild, onProgress: (status, progress) => { if (!job.stopped) Object.assign(job, { status, progress }); } }).catch((e) => { throw Object.assign(e, { userMessage: e.userMessage || 'Video çizilirken bir hata oluştu. Lütfen tekrar deneyin.' }); });
      check();
      fs.renameSync(tmp, fileOf(job.user, id, 'mp4'));
      if (fs.existsSync(png)) fs.renameSync(png, fileOf(job.user, id, 'png'));
      save(job.user, v);
      job.videoId = job.videoId || id;
      if (['plan', 'translate'].includes(status)) await yayin.pack(job, v); // yalnız yeni video; yeniden çizimde paket kalır
      return true;
    } catch (e) {
      if (!job.stopped) {
        console.error(`[mürekkep] ${id}: ${e.message}`);
        Object.assign(job, { status: 'error', error: e.userMessage || 'Senaryo yazılamadı (Claude yanıt vermedi ya da kullanım sınırı doldu). Biraz sonra tekrar deneyin.' });
      }
    } finally {
      job.child = null;
      rm(tmp); rm(png);
    }
    return false;
  }
  const start = (req, kind, konu, steps) => {
    const job = { id: crypto.randomBytes(8).toString('hex'), user: req.session.user, kind, konu, videoTarget: steps[0].id, status: steps[0].status, adim: 1, adimlar: steps.length, progress: 0, startedAt: Date.now() };
    running = job;
    jobs.set(job.user, job);
    run(job, steps);
    return jobView(job);
  };
  const translateStep = (user, sourceId, dil) => { const id = newId(); return { id, status: 'translate', work: async ({ onChild }) => {
    const v = load(user, sourceId), sesler = pickVoices({ ...v.story.sesler, [dil]: sameSource(v.story, dil) });
    return { id, grup: v.grup || v.id, konu: v.konu, note: v.note, created_at: new Date().toISOString(), story: { ...(await translate(v.story, dil, { chat: deps.chat, onChild })), sesler, ses: sesler[dil], muzik: v.story.muzik, anlatim: v.story.anlatim } };
  } }; };

  app.get('/api/ink', (req, res) => res.json({ videos: list(req.session.user).map(summary), voices, seconds: G.SECONDS }));
  app.post('/api/ink', (req, res) => {
    const b = req.body || {}, konu = String(b.konu || '').replace(/\s+/g, ' ').trim(), sure = Number(b.sure) || 45, both = b.dil === 'ikisi', gorunum = b.gorunum || 'murekkep', dil = b.dil === 'en' ? 'en' : 'tr';
    if (konu.length < 3) return err(res, 400, 'Lütfen bir konu yazın.');
    if (konu.length > MAX_TOPIC) return err(res, 400, `Konu en fazla ${MAX_TOPIC} karakter olabilir.`);
    if (!G.SECONDS.includes(sure)) return err(res, 400, 'Süre 30, 45 ya da 60 saniye olmalı.');
    if (!LOOKS.includes(gorunum)) return err(res, 400, 'Seçilen görünüm bulunamadı. Sayfayı yenileyip tekrar seçin.');
    for (const d of ['tr', 'en']) if (b.sesler?.[d] && !VOICES[d].some((v) => v.id === b.sesler[d])) return err(res, 400, 'Seçilen ses bulunamadı. Sayfayı yenileyip tekrar seçin.');
    if (running) return err(res, 409, KEEP_LINE);
    const id = newId(), sesler = pickVoices(b.sesler);
    const first = { id, status: 'plan', work: async ({ onChild }) => {
      const { story, note } = await planStory({ konu, sure, dil, gorunum }, { chat: deps.chat, onChild });
      return { id, konu, note, created_at: new Date().toISOString(), story: { ...story, sesler, ses: sesler[dil], muzik: b.muzik !== false, anlatim: b.anlatim !== false } };
    } };
    res.status(202).json({ job: start(req, 'create', konu, both ? [first, translateStep(req.session.user, id, 'en')] : [first]) });
  });
  app.get('/api/ink/job', (req, res) => res.json({ job: jobView(jobs.get(req.session.user)) }));
  app.post('/api/ink/job/cancel', (req, res) => {
    const j = jobs.get(req.session.user);
    if (!j || j !== running) return err(res, 409, 'Çalışan bir video işi yok.');
    j.stopped = true; j.status = 'cancelled'; j.child?.kill();
    res.json({ ok: true });
  });
  // Aynı sahnelerle diğer dilde yeni video
  app.post('/api/ink/:id/translate', (req, res) => {
    const v = load(req.session.user, req.params.id);
    if (!v) return err(res, 404, 'Video bulunamadı.');
    const dil = v.story.dil === 'en' ? 'tr' : 'en';
    if (siblings(req.session.user, v).some((x) => x.story.dil === dil)) return err(res, 409, `Bu videonun ${LANG_NAME[dil]} sürümü zaten var.`);
    if (running) return err(res, 409, KEEP_LINE);
    res.status(202).json({ job: start(req, 'translate', v.konu, [translateStep(req.session.user, v.id, dil)]) });
  });
  // Cümleleri, sesi ya da müziği değiştirip yeniden çizer (Claude kullanılmaz; yalnız değişen cümleler yeniden seslendirilir)
  app.post('/api/ink/:id/render', (req, res) => {
    const v = load(req.session.user, req.params.id), b = req.body || {};
    if (!v) return err(res, 404, 'Video bulunamadı.');
    if (running) return err(res, 409, KEEP_LINE);
    if (!Array.isArray(b.metinler) || b.metinler.length !== v.story.cekimler.length) return err(res, 400, 'Cümle listesi videoyla uyuşmuyor. Sayfayı yenileyip tekrar deneyin.');
    if (b.ses && !VOICES[v.story.dil].some((x) => x.id === b.ses)) return err(res, 400, 'Seçilen ses bulunamadı. Sayfayı yenileyip tekrar seçin.');
    let story;
    try { story = G.cleanStory({ ...v.story, cekimler: v.story.cekimler.map((c, i) => ({ ...c, metin: b.metinler[i] })) }, v.story); } catch (e) { return err(res, 400, `${e.message}.`); }
    const ses = b.ses || v.story.ses, sesler = { ...v.story.sesler, [v.story.dil]: ses };
    res.status(202).json({ job: start(req, 'render', v.konu, [{ id: v.id, status: 'voice', work: async () => ({ ...v, story: { ...story, ses, sesler, muzik: b.muzik !== false, anlatim: b.anlatim === undefined ? v.story.anlatim !== false : b.anlatim !== false }, updated_at: new Date().toISOString() }) }]) });
  });
  app.get('/api/ink/:id', (req, res) => { const v = load(req.session.user, req.params.id); return v ? res.json({ ...summary(v), voices: voices[v.story.dil], ses: v.story.ses, diger: siblings(req.session.user, v).map((x) => ({ id: x.id, dil: x.story.dil })), note: v.note || '', aciklama: v.story.aciklama, muzik: v.story.muzik !== false, anlatim: v.story.anlatim !== false, cekimler: v.story.cekimler.map(({ tip, metin, konusan }) => ({ tip, metin, konusan })) }) : err(res, 404, 'Video bulunamadı.'); });
  const file = (ext, type) => (req, res) => {
    const v = load(req.session.user, req.params.id), f = v && fileOf(req.session.user, v.id, ext);
    if (!f || !fs.existsSync(f)) return err(res, 404, 'Dosya bulunamadı.');
    if (req.query.download) res.setHeader('Content-Disposition', `attachment; filename="${v.id}.${ext}"; filename*=UTF-8''${encodeURIComponent(`${v.story.baslik || v.id}.${ext}`)}`);
    res.type(type).sendFile(f, { headers: { 'Cache-Control': 'private, no-cache' } });
  };
  app.get('/api/ink/:id/video', file('mp4', 'video/mp4'));
  app.get('/api/ink/:id/poster', file('png', 'image/png'));
  app.delete('/api/ink/:id', (req, res) => {
    const v = load(req.session.user, req.params.id);
    if (!v) return err(res, 404, 'Video bulunamadı.');
    if (running && running.videoTarget === v.id) return err(res, 409, 'Bu video şu anda çiziliyor; önce işi durdurun.');
    for (const e of ['json', 'mp4', 'png']) rm(fileOf(req.session.user, v.id, e));
    yayin.drop(req.session.user, v.id);
    res.json({ ok: true });
  });
}

module.exports = { registerInkRoutes, planMessages, planStory, translate, checkVoice, renderStory, load, list, ID_RE };
