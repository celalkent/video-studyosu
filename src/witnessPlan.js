// Tarih Tanığı senaryosu: konu → Claude'un yazdığı sahneler (yer, yıl, resim ve hareket tarifi, ses) → denetim; resim ve klip kontrolü.
const { requestJson, claudeCodeChat, claudeCodeAvailable, writerChat } = require('./script'), { requestPlan, withWatch } = require('./hook'), { TYPES, typeOf } = require('./witnessTypes');

// Sahne 6,8 saniyedir (iki parça hareket, %75 hız). Yeni video hep 60 saniyedir (neden ve nasıl daha kısasına sığmıyor); 30 ve 42 eski taslaklar içindir
const SCENES = { 30: 5, 42: 6, 60: 9 }, SURE = 60, LANGS = ['tr', 'en'];
const PLACE_MAX = 30, SUB_MAX = 36, PROMPT_MAX = 1400, TELL_MAX = 160;
// Anlatım: sahneye sığan cümle. Ölçülen okuma hızı: Türkçe 12-14, İngilizce 15-17 harf/sn. LINE_MAX kesin sınır, goalOf istenen boy (yeni sahnede konuşmaya 6, eski sahnede 5 saniye kalır).
const LINE_MAX = 105, LINE_GOAL = { tr: 76, en: 90 }, OLD_GOAL = { tr: 64, en: 74 }, goalOf = (story) => (typeOf(story) ? LINE_GOAL : OLD_GOAL);
const AMBIENT = { wind: 'rüzgâr', fire: 'ateş çıtırtısı', birds: 'kuşlar', waves: 'dalga', rain: 'yağmur', bubbles: 'su altı', applause: 'kalabalık alkışı' };
// Hareket modeli orta boy yüzü bozar (ölçüldü). Bu yüzden sahne ya yüzü büyük ve net gösterir ya da hiç göstermez; cümle iki tarifin de başına eklenir.
const FRAMING = { yakin: 'Medium close-up, chest and head framing, 85mm lens: one person whose face is large in the frame, about one quarter of the picture height, sharply in focus, with clear eyes and natural skin pores. Everything behind is out of focus.', genis: 'Wide shot: every person is seen from behind or as a small distant figure, no face is visible.',
  // Kalabalık iki yolla iyi çıkar (ölçüldü): dev bir şeyin önünde minicik insanlar ya da kalabalığın içinden tek net yüz
  dev: 'Epic wide shot from far away, 35mm lens: one colossal subject fills most of the frame. The people are tiny, each no taller than one twentieth of the picture height, dark silhouettes seen from behind, gathered in uneven clumps and all busy with the same work. The foreground is empty ground.',
  kalabalik: 'Shot from inside a dense crowd at shoulder height, 85mm lens, shallow depth of field: one person in the foreground whose face is large and sharp, about one quarter of the picture height, with clear eyes and natural skin pores. Backs and shoulders of others are cropped by the frame edges. Behind, the crowd melts into soft blur.' }, WIDE_MAX = 3;
// sabit: bütün sahnelerde aynı kalan kişinin ya da yerin tarifi (witnessTypes.js fixedOf)
// Yakın çekimin ikinci yarısı yüzün büyüdüğü kareden başlar. Kişinin tam tarifi (kemer, ayakkabı) ya da "geri çekilmez" sözü modeli geri çekilmeye iter; yüzü başlangıç karesi zaten taşır
const FOLLOW = 'Tight close-up of one face, 85mm lens: the head and shoulders fill the frame from beginning to end, the eyes sharp and clear, the background a soft blur. The camera barely moves, drifting very slightly closer to the eyes.', AWAY = /\b(waist|hips?|legs?|belts?|shoes?|boots?|sandals?|feet|barefoot|pull(?:s|ing)? (?:back|away|out)|zoom(?:s|ing)? out)\b/i;
const framed = (s, key, sabit = '') => (key === 'devam' && s.kadraj === 'yakin' ? `${FOLLOW} ${s.devam}` : [FRAMING[s.kadraj], sabit, s[key]].filter(Boolean).join(' '));
const framing = (v, what) => { if (!Object.hasOwn(FRAMING, v)) throw new Error(`${what} şunlardan biri olmalı: ${Object.keys(FRAMING).join(', ')}`); return v; };
const EVENTS = { impact: 'ağır çarpma, taş ya da toprak', thunder: 'gök gürültüsü, uzak top', splash: 'suya düşme', bell: 'küçük çan', drumroll: 'davul', whoosh: 'hızla geçen şey', applause: 'alkış' };

const line = (v, max, what) => { const s = String(v ?? '').replace(/\p{Extended_Pictographic}/gu, '').replace(/[—–]/g, '-').replace(/\s+/g, ' ').trim(); if (s.length > max) throw new Error(`${what} en fazla ${max} harf olmalı: "${s.slice(0, 50)}"`); return s; };
const pair = (o, max, what, need = true) => Object.fromEntries(LANGS.map((l) => { const s = line(o?.[l], max, `${what} (${l})`); if (need && !s) throw new Error(`${what} (${l}) boş olamaz`); return [l, s]; }));
// Model bunları füze ve modern bomba olarak çiziyor (ölçüldü); olumsuzu bile işe yaramaz
const BANNED = /\b(cannon ?balls?|explo(?:de[sd]?|ding|sions?)|missiles?|bombs?|blasts?|projectiles?)\b/i;
const prompt = (v, what) => { const s = String(v ?? '').replace(/\s+/g, ' ').trim(), b = s.match(BANNED); if (b) throw new Error(`${what} içinde "${b[0]}" yazılamaz; yerine sonucu tarif et (taş kayıyor, bej toz kalkıyor)`); if (s.length < 60) throw new Error(`${what} çok kısa; İngilizce ve ayrıntılı olmalı`); return s.slice(0, PROMPT_MAX); };
const follow = (v, kadraj, what) => { const s = prompt(v, what), b = kadraj === 'yakin' && s.match(AWAY); if (b) throw new Error(`${what} içinde "${b[0]}" yazılamaz (olumsuz cümlede bile): yakın çekimde yalnız yüz, baş, omuz ve arkadaki bulanık yer tarif edilir`); return s; };

// Sahnenin açıkladığı halka (1'den başlar); zincirsiz eski planda 0
const linkOf = (v, zincir, at) => { if (!zincir) return 0; const k = Number(v), n = zincir.halkalar.length; if (!Number.isInteger(k) || k < 1 || k > n) throw new Error(`${at} "halka" 1-${n} arası bir sayı olmalı`); return k; };
function cleanPlan(o, { sure, tur = 'gizli', zincir = null }) {
  const n = SCENES[sure], T = TYPES[tur], sabit = T.sabit ? line(o?.sabit, 700, '"sabit"') : ''; if (!Array.isArray(o?.sahneler)) throw new Error('"sahneler" listesi yok'); if (o.sahneler.length !== n) throw new Error(`tam ${n} sahne olmalı, ${o.sahneler.length} geldi`);
  const sahneler = o.sahneler.map((s, i) => {
    const at = `${i + 1}. sahne`, sn = Number(s?.olaySn);
    return { goster: pair(s?.goster, TELL_MAX, `${at} goster`), neden: pair(s?.neden, TELL_MAX, `${at} neden`), halka: linkOf(s?.halka, zincir, at), devam: follow(s?.devam, s?.kadraj, `${at} devam`), bitis: s?.bitis === 'kameraya' ? 'kameraya' : 'diger', sabit: !!T.sabit && (!!T.hep || s?.sabit === true), doruk: !!T.doruk && s?.doruk === true, yer: pair(s?.yer, PLACE_MAX, `${at} yer`), alt: pair(s?.alt, SUB_MAX, `${at} alt`), kadraj: framing(s?.kadraj, `${at} kadraj`), resim: prompt(s?.resim, `${at} resim`), hareket: prompt(s?.hareket, `${at} hareket`), ortam: [...new Set(Array.isArray(s?.ortam) ? s.ortam : [])].filter((t) => Object.hasOwn(AMBIENT, t)).slice(0, 2), olay: Object.hasOwn(EVENTS, s?.olay) ? s.olay : '', olaySn: Number.isFinite(sn) ? Math.min(6, Math.max(1.5, sn)) : 4.4 };
  });
  const eksik = (zincir?.halkalar || []).findIndex((_, i) => !sahneler.some((s) => s.halka === i + 1)); if (eksik >= 0) throw new Error(`${eksik + 1}. halka (${zincir.halkalar[eksik].ne.tr}) hiçbir sahnede anlatılmıyor; her halkaya en az bir sahne ver`);
  const anlatici = ['kadin', 'erkek'].includes(o.anlatici) ? o.anlatici : ''; if (T.sabit === 'kisi' && T.anlatim && !anlatici) throw new Error('"anlatici" "kadin" ya da "erkek" olmalı');
  if (T.sabit && (sabit.length < 40 || !sahneler.some((s) => s.sabit))) throw new Error('"sabit" alanına kişinin ya da yerin ayrıntılı İngilizce tarifi yazılmalı ve en az bir sahnede "sabit": true olmalı');
  if (T.doruk && sahneler.filter((s) => s.doruk).length !== 1) throw new Error('tam bir sahnede "doruk": true olmalı');
  if (T.yillar && new Set(sahneler.map((s) => s.alt.tr)).size !== n) throw new Error('her sahnenin yılı farklı olmalı ("alt")');
  const wide = sahneler.filter((s) => s.kadraj === 'genis').length; if (!T.yillar && wide > WIDE_MAX) throw new Error(`en fazla ${WIDE_MAX} sahne "genis" olabilir, ${wide} geldi; kalabalığı "dev" ya da "kalabalik", tek kişiyi "yakin" çek`);
  const bakan = sahneler.filter((s) => s.bitis === 'kameraya').length; if (bakan > Math.floor(n / 3)) throw new Error(`en fazla ${Math.floor(n / 3)} sahne "kameraya" bitebilir, ${bakan} geldi; sahnelerin sonu birbirine benzemesin`);
  return { gorunum: 'tanik', tur, sabit, anlatici, ...(zincir ? { zincir } : {}), sure: Number(sure), baslik: pair(o.baslik, 90, 'baslik'), aciklama: Object.fromEntries(LANGS.map((l) => [l, String(o.aciklama?.[l] || '').trim().slice(0, 900)])), sahneler };
}
// Kullanıcının düzenlemesi: ekrandaki yer adı ve alt satır, bir de anlatım cümlesi (boş bırakılabilir: o sahnede konuşma olmaz)
const withTexts = (story, list) => ({ ...story, sahneler: story.sahneler.map((s, i) => ({ ...s, ...(list[i]?.metin ? { metin: pair({ ...s.metin, ...list[i].metin }, LINE_MAX, `${i + 1}. sahne anlatım`, false) } : {}), yer: pair({ ...s.yer, ...list[i]?.yer }, PLACE_MAX, `${i + 1}. sahne yer`), alt: pair({ ...s.alt, ...list[i]?.alt }, SUB_MAX, `${i + 1}. sahne alt`, false) })) });

const RULES = `KADRAJ ("kadraj"): her sahne dördünden biridir, arası yoktur; orta uzaklıktaki yüz bulanık ve bozuk, orta boy insan kalabalığı cansız çıkar.
- "yakin": tek kişi göğüsten yukarı, yüzü kadrajın dörtte biri kadar büyük ve net. Yüzü, gözleri, cildi, saçı, sakalı, başlığı ve yüze düşen ışığı ayrıntılı yaz; tende gözenek, kir, ter, düzensiz ton olsun; bulanık engel yalnız kenarda ince kalsın, yüzü örtmesin; elde küçük eşya ya da karmaşık el işi olmasın. Büyük olaylar en iyi böyle anlatılır: olay arkada, tepkisi yüzde. Arkadaki yer bulanık ama tanınır olsun.
- "dev": kalabalığın büyüklüğü anlatılacaksa. Kadrajı tek bir DEV şey doldurur (yıkılan kule, dev top, gemi, tapınak, köprü); insanlar onun önünde minicik koyu lekelerdir ("dozens of tiny figures"), öbek öbek ve hepsi AYNI işi yapar: hangi iş olduğunu yaz (taş taşıyor, halat çekiyor, merdiven dayıyor). Ayakta bekleyen, dizilmiş ya da öne yakın insan yazma; ön taraf boş toprak kalsın. Işık alçak ve yönlü olsun (arkadan altın güneş, meşale, şafak); öğle ışığı yazma. Dev şeyin adını, malzemesini ve hasarını önce yaz.
- "kalabalik": kalabalığın duygusu anlatılacaksa. Kamera kalabalığın İÇİNDEDİR: öndeki tek kişinin yüzü "yakin"daki gibi büyük, net ve ayrıntılıdır; çevresindekilerin yalnız omzu ve sırtı kadrajın kenarından kesilerek girer, gerisi bulanık ışık ve başlardır. Başka hiç kimsenin yüzünü tarif etme.
- "genis": insansız ya da birkaç küçük insanlı yapı ve manzara; bir videoda en çok 3 kez. İnsanlar arkadan ya da çok uzakta görünür, yüz görünmez. Kalabalık varsa "genis" değil "dev" ya da "kalabalik" seç; insanlar asla sıra sıra dizilmez.
RESİM TARİFİ ("resim", İngilizce, 90-150 sözcük, düz cümleler)
1. Bakan kişi oradaymış ve saklanıyormuş gibi: öne kadrajın bir kenarını kaplayan, belirgin biçimde BULANIK bir engel koy (kaya, kuru ot, dal, yarı açık kapı, iskele direği, sütun, kumaş). Her sahnede başka engel. Ana özne net ve büyük; "dev" ve "genis"te arkada derin manzara; "kalabalik"ta engel çevredekilerin omuzlarıdır.
2. Dönemi SOMUT yaz: yılı, coğrafyayı, yapının malzemesini, giysinin kumaşını ve biçimini, ayaktakini, aletleri. "Ancient clothes" yetmez; "loincloths and capes of animal hide, barefoot" yaz. Model boş bıraktığın yeri modern şeyle doldurur; o dönemde olmayan hiçbir şeyi adıyla anma, yerine olanı tarif et.
3. Işığı ve havayı yaz (gün batımı, toz, sis, meşale). Kadrajın dikey ya da yatay olduğunu yazma. Gerçek fotoğraf olduğunu, doğal ten ve kumaş dokusunu, doğru elleri söyle. Resimde yazı, tabela, filigran isteme. Duman ve toz nötr gri ya da bej olsun ("neutral grey smoke", "pale beige dust"); mavi duman ve mavi ışık yazma.
HAREKET TARİFİ iki bölümdür, ikisi de İngilizce ve 50-90 sözcük: "hareket" ilk üç buçuk saniye (bekleyiş, küçük hazırlık), "devam" son üç buçuk saniye (olay ve sonucu). "devam" ilk bölümün son karesinden başlar.
4. İki bölümde de yalnız hareketi değil sahneyi yeniden tarif et: kişi, giysi, mekân, malzeme, ışık (yazılmayan şeyi model değiştirir: sarık şapkaya, taş çatı başka mimariye döner). İnsanın çıplak bileğini, başındakini, ayağındakini belirt. Yalnız "yakin" sahnenin "devam"ı başkadır: kamera yüze yaklaşmış olur; orada yalnız yüzü, başı, omuzları, ışığı ve arkadaki bulanık yeri yaz. Bel, kemer, bacak, ayakkabı ve kameranın geri çekilmesi olumsuz cümlede bile geçmez: model onları göstermek için geri çekilir. Yakın yüzde ışık yalnız hafifçe titrer ya da kararır; yüze vuran, büyüyen ışık yazma, model yüzde beyaz bir leke çizer.
5. Sıra: "hareket"te kamera kımıldamadan bekler, sonra çok yavaş yaklaşır ("The camera holds still, then very slowly pushes in"); "devam"da kamera neredeyse durur ("The camera is almost still") ve TEK bir olay olur (dikilitaş yuvasına oturur ve toz kalkar, duvardan taşlar kayar ve kişi irkilir, kişi gözlerini kaldırıp kuşkuyla kameraya bakar, kuşlar havalanır, ışık içeri vurur). Olayın yönünü ve sonucunu açık yaz ("drops upright into its socket and stands still"). Kameraya bakılacaksa yalnız "devam"ın sonunda bakılır. Dumanı ve tozu rengiyle yaz ("pale grey smoke", "warm beige dust"). Hızlı koşu, dövüş, ayrıntılı el işi isteme; bozulur. Gülle, patlama, füze, bomba sözcüklerini hiç yazma (olumsuz cümlede bile): model modern silah çizer. Yerine sonucu yaz: "heavy stone blocks slide down, pale beige dust rolls over the rubble".`;

// Zincirin yönetmene, yazara ve denetçiye giden hâli
const linkText = (h, i) => `${i + 1}. ${h.ne.tr} (${h.zaman || 'zamanı belirsiz'})${h.kesin ? '' : ' [KESİN DEĞİL]'}\n   neden: ${h.neden.tr}\n   nasıl: ${h.nasil.tr}`, chainText = (z) => z.halkalar.map(linkText).join('\n');
function planMessages({ konu, not = '', sure, tur = 'gizli', cevaplar = [], onceki = null, istek = '', zincir = null, eksikler = [] }) {
  const n = SCENES[sure];
  const system = `Tarih belgeseli yönetmenisin. İzleyeni o güne götüren, sinema kalitesinde kısa bir video planlıyorsun: her sahnede tarihin bir anına bakılır, kamera yavaşça yaklaşır ve bir olay olur. Ekranda yalnız yerin ya da kişinin adı ile yıl yazar.

${TYPES[tur].kural}
${zincir ? `
OLAY ZİNCİRİ
- Kullanıcı mesajında araştırılmış olay zinciri var. Video bu zinciri anlatır: her sahne bir halkayı gösterir ("halka": numarası), her halkanın en az bir sahnesi olur, sıra zincirin sırasıdır. Artan sahneleri en zor anlaşılan "nasıl"a ver.
- Sonucu değil, sonucu doğuran şeyi göster: duvarın yıkıldığını göstermeden önce onu yıkan aracı ve o aracın başındaki insanları göster; savunmanın çözülmesinden önce onu ayakta tutan şeyi göster. Büyük dönüm noktası (son saldırı, kapının açılması, ilk çalışan alet) atlanmaz, kendi sahnesi olur.
- [KESİN DEĞİL] yazan bilgiyi kesinmiş gibi gösterme. Zincirde olmayan bir olay uydurma.
` : ''}
SAHNE SEÇİMİ
- Tam ${n} sahne, her biri yaklaşık 7 saniye. Zaman sırasıyla ilerlesin; ilk sahne en çarpıcı görüntülerden biri olsun, son sahne unutulmaz bitsin.
- Her sahne belgelenmiş, gerçek bir yer ve an olsun. Yıl ve yer doğru olsun; kesin değilse "civarı" / "c." yaz. Söylenceyi gerçekmiş gibi verme.
- Sahneler birbirine benzemesin: dış mekân, iç mekân, kalabalık, tek kişi, gündüz, gece. Sahnelerin yaklaşık yarısı "yakin" olsun; konuda kalabalık varsa en az bir "dev" ve bir "kalabalik" sahne kullan.
- Sahne sonları, kişiler ve çekim açıları birbirini tekrar etmesin: en fazla ${Math.floor(n / 3)} sahne kişinin kameraya bakmasıyla biter ("bitis": "kameraya"), ötekiler başka türlü ("diger"). Konu elverdikçe kadın, çocuk, yaşlı ve genç de olsun; her sahnede sakallı bir erkek görünmesin.
- Her sahne izleyicinin kalması için bir sebep taşısın: açık kalan bir soru, yaklaşan bir tehlike, şaşırtan bir ayrıntı ya da sonuç. Bunu "neden" alanına yaz; yazamıyorsan o sahneyi değiştir.
- Resim modelinin çizebileceği yalın anlar seç: tek ana özne, anlaşılır tek eylem. Birbirine bağlı çok parçalı düzenekleri (öküzlerin karadan çektiği gemi gibi) değil, aynı olayın yalın bir anını göster.
- Yaşayan ya da yakın dönem (son 100 yıl) gerçek kişileri canlandırma. Kan, ceset, işkence, çıplaklık, çocuklara zarar gösterme; savaşı uzaktan, dumanla, hazırlıkla anlat.

${RULES}

SES
"ortam": sürekli duyulan 1-2 ses: ${Object.entries(AMBIENT).map(([k, v]) => `${k} (${v})`).join(', ')}. "olay": olay anındaki ses ya da "": ${Object.entries(EVENTS).map(([k, v]) => `${k} (${v})`).join(', ')}. "olaySn": olayın saniyesi (çoğunlukla 3.6-6).

YAZI
"yer": yerin ya da kişinin adı, en fazla ${PLACE_MAX} harf, normal yazım (büyük harfe biz çeviririz). "alt": yer ve/veya yıl, en fazla ${SUB_MAX} harf ("MÖ 9500 civarı" / "c. 9500 BC"). Emoji ve uzun tire kullanma.
"goster": sahnede ne görüleceği; "neden": izleyicinin neden kalacağı. İkisi de videoyu onaylayacak kişi içindir: günlük dille tek cümle, en fazla ${TELL_MAX} harf.${TYPES[tur].sabit ? '\n"sabit": İngilizce, 25-60 sözcük; bütün sahnelerde aynı kalacak tarif (yüz, yaş, saç, başlık, giysi ya da yerin değişmeyen biçimi).' : ''}
Konu nefret, şiddete özendirme, cinsel içerik ya da uydurma olayı gerçek gibi gösterme istiyorsa uygunluk "yok" yaz.

YALNIZCA şu JSON'u döndür:
{"uygunluk":"tam|yok","not":"yok ise kısa Türkçe açıklama","baslik":{"tr":"","en":""},"aciklama":{"tr":"yayın için 2 cümle ve 3-5 etiket (#)","en":""},"sabit":"","anlatici":"kadin|erkek (anlatan ya da izlenen kişinin cinsiyeti; yoksa boş)","sahneler":[{${zincir ? '"halka":1,' : ''}"yer":{"tr":"Göbeklitepe","en":"Göbeklitepe"},"alt":{"tr":"MÖ 9500 civarı","en":"c. 9500 BC"},"goster":{"tr":"","en":""},"neden":{"tr":"","en":""},"kadraj":"genis","bitis":"diger","sabit":false,"doruk":false,"resim":"...","hareket":"...","devam":"...","ortam":["wind"],"olay":"impact","olaySn":4.4}]}`;
  return [{ role: 'system', content: system }, { role: 'user', content: [`Konu: ${konu}`, not && `Kullanıcının notu: ${not}`, cevaplar.length && `Kullanıcının seçimleri:\n${cevaplar.map((c) => `- ${c.soru} → ${c.cevap || 'sen karar ver'}`).join('\n')}`, zincir && `OLAY ZİNCİRİ\n${chainText(zincir)}`, onceki && `ÖNCEKİ TASLAK (kullanıcı bunu gördü; istenen dışındaki sahneleri elden geldiğince koru):\n${JSON.stringify({ baslik: onceki.baslik, sabit: onceki.sabit, sahneler: onceki.sahneler })}`, istek && `Kullanıcının bu taslaktan istediği değişiklik: ${istek}`, eksikler.length && `Bu taslağı ilk kez izleyen biri şunları anlamadı; sahneleri bunları gösterecek biçimde düzelt:\n${eksikler.map((e) => `- ${e.sahne}. sahne: ${e.ne.tr}`).join('\n')}`].filter(Boolean).join('\n') }];
}
const asker = ({ chat, onChild, images = [], effort }) => chat || ((m) => (claudeCodeAvailable() ? claudeCodeChat(m, { onChild, images, ...(effort ? { effort } : {}) }) : writerChat(m)));
async function planWitness(req, o = {}) {
  const r = await requestJson(withWatch(planMessages(req), { sessiz: true }), (x) => (x.uygunluk === 'yok' ? { unfit: String(x.not || '').slice(0, 300) } : { story: cleanPlan(x, req) }), { chat: asker(o), maxAttempts: 3 });
  if (r.unfit !== undefined) throw Object.assign(new Error('konu uygun değil'), { userMessage: `Bu konu için video hazırlanamıyor. ${r.unfit}`.trim() }); return r.story;
}

// Senaryodan önce konuya özel birkaç soru; dil: panelin dili
async function askQuestions({ konu, not = '', sure, tur, dil = 'tr' }, o = {}) {
  const system = `Tarih belgeseli yönetmenisin. Bir videonun senaryosunu yazmadan önce, videoyu isteyen kişiye kısa sorular soruyorsun.
${TYPES[tur].kural}
- 3-5 soru sor. Her soru bu konuya özel olsun ve cevabı videoyu gerçekten değiştirsin: hangi an, kimin yanından, hangi duygu, neyi öğrenip şaşırsın, nasıl bitsin. Süre, biçim, dil, ses ve tür zaten seçildi; onları sorma.
- Her soruya 2-4 seçenek ver. Seçenekler belgelenmiş, gerçek ve birbirinden farklı yollar olsun; tarih bilgisi gerektirmeden anlaşılsın. "Sen karar ver" yazma, onu biz ekliyoruz.
- Soru en fazla 110, seçenek en fazla 70 harf. ${dil === 'en' ? 'İngilizce' : 'Türkçe'} yaz. Emoji ve uzun tire kullanma.
YALNIZCA JSON: {"sorular":[{"soru":"","secenekler":["",""]}]}`;
  return (await requestJson([{ role: 'system', content: system }, { role: 'user', content: `Konu: ${konu}${not ? `\nNot: ${not}` : ''}\nSahne sayısı: ${SCENES[sure]}` }], (x) => {
    const L = x?.sorular; if (!Array.isArray(L) || L.length < 3 || L.length > 5) throw new Error('3-5 soru olmalı');
    return { out: L.map((q, i) => { const soru = line(q?.soru, 140, `${i + 1}. soru`), secenekler = [...new Set((Array.isArray(q?.secenekler) ? q.secenekler : []).map((s) => line(s, 90, `${i + 1}. sorunun seçeneği`)).filter(Boolean))]; if (!soru || secenekler.length < 2 || secenekler.length > 4) throw new Error(`${i + 1}. soruda 2-4 seçenek olmalı`); return { soru, secenekler }; }) };
  }, { chat: asker({ effort: 'medium', ...o }), maxAttempts: 3 })).out;
}

const sceneText = (story, i) => { const s = story.sahneler[i]; return `Sahne ${i + 1}: ${s.yer.tr}, ${s.alt.tr}${s.kadraj ? `\n  kadraj: ${s.kadraj}` : ''}${story.sabit && s.sabit ? `\n  sabit: ${story.sabit}` : ''}\n  resim: ${s.resim}\n  hareket: ${s.hareket}${s.devam ? `\n  devam: ${s.devam}` : ''}`; };
const need = (o, key, ids) => { if (!Array.isArray(o?.[key])) throw new Error(`"${key}" listesi yok`); const by = new Map(o[key].map((s) => [Number(s?.sahne) - 1, s])); return ids.map((i) => { const s = by.get(i); if (!s) throw new Error(`${i + 1}. sahne eksik`); return [i, s]; }); };
// Resim seçimi. rows: [{ i, n }] ; dönüş: [{ i, k, resim }] (k = -1: hiçbiri olmaz, resim = düzeltilmiş tarif)
async function pickImages(story, rows, o = {}) {
  const system = `Tarih danışmanı ve görüntü yönetmenisin. Her sahnenin adayları bir panoda, soldan sağa 0'dan numaralı; panoların sırası sahnelerin sırasıyla aynıdır.
Sırayla bak: (1) döneme ve yere aykırı şey var mı (modern giysi, saat, araç, tekne, direk, cam bina, yazı; yanlış uygarlığın mimarisi ya da başlığı), (2) yüz, el, beden ya da yapı bozuk mu; "yakin" ve "kalabalik" sahnede öndeki yüz büyük, net ve gözleri açık seçik mi ("kalabalik"ta arkadakilerin bulanık olması istenen şeydir), "dev" sahnede insanlar minicik ve aynı işi yapıyor mu (öne yakın, boş duran orta boy insanlar hatadır), "genis" ve "dev" sahnede öne dönük, orta boy bir yüz var mı (varsa geri çevir: hareket aşamasında bozulur), (3) anlatılan anı gösteriyor mu, (4) gerçek film karesi gibi mi: cilt plastik ya da pürüzsüz mü, insanlar sıra sıra dizilmiş mi, duman ya da ışık mavi mi, (5) sinematik mi, öndeki bulanık engel var mı.
Şunlar her zaman açık hatadır, sonraki adımda düzelmez: döneme uymayan giysi, zırh, kap kacak ya da eşya; mavi duman; sıra sıra dizilmiş insanlar; plastik cilt; bozuk yüz ya da el.
Her sahnede ÖNCE en iyi adayı köşelerine kadar incele ve "kusurlar" alanına gördüklerini yaz: tarifteki her somut şeyi (kaç gemi, hangi çatı, ayın biçimi, zırh, palto, başlık, bina) tek tek ara; olmayanı, başka biçimde olanı ve o yılda bulunamayacak olanı say. Uzaktaki binalara, küçük insanların giysi kesimine, dumanın rengine ayrıca bak. SONRA karar ver: "goster" cümlesindeki asıl şey görünmüyorsa (tutulan ay yerine düz dolunay, donanma yerine birkaç kayık) ya da izleyicinin fark edeceği bir çağ hatası varsa "agir": true.
En iyisini seç. "agir" kusur bütün adaylarda varsa "secim": -1 yaz ve "resim" alanına hatayı giderecek biçimde baştan yazılmış tam İngilizce tarifi ver (istenmeyeni anmak yerine olması gerekeni somut tarif et). Yeni tarifte eksik kalan şeyi öne al ve büyüt, modern görüneni o yılın somut karşılığıyla yaz. Küçük kusur için geri çevirme.
YALNIZCA JSON: {"secimler":[{"sahne":1,"kusurlar":"","agir":false,"secim":0,"resim":""}]}`;
  const ids = rows.map((r) => r.i), text = rows.map(({ i, n }) => `${sceneText(story, i)}${story.sahneler[i].goster ? `\n  goster: ${story.sahneler[i].goster.tr}` : ''}${story.sahneler[i].metin?.tr ? `\n  bu sırada duyulan cümle: ${story.sahneler[i].metin.tr}` : ''}\n  aday sayısı: ${n}`).join('\n');
  return (await requestJson([{ role: 'system', content: system }, { role: 'user', content: text }], (x) => ({ out: need(x, 'secimler', ids).map(([i, s]) => { const k = Number(s.secim), n = rows.find((r) => r.i === i).n; if (!Number.isInteger(k) || k < -1 || k >= n) throw new Error(`${i + 1}. sahnede ${s.secim} numaralı aday yok`); if (s.agir === true && k >= 0) throw new Error(`${i + 1}. sahnede ağır kusurlu aday seçilemez; "secim": -1 yaz ve düzeltilmiş tarifi ver`); return { i, k, resim: k < 0 ? prompt(s.resim, `${i + 1}. sahne resim`) : '' }; }) }), { chat: asker({ effort: 'high', ...o }), maxAttempts: 2 })).out;
}
// Klip denetimi: her pano ilk resim ve klibin 5 karesidir. Dönüş: [{ i, ok, neden, hareket }]
async function checkClips(story, ids, o = {}) {
  const system = `Yapay zekâyla hareketlendirilmiş tarih sahnelerini denetliyorsun. Her panoda 1 ve sonrası klibin zaman sırasıyla kareleridir (soldan sağa, satır satır). 0 numara yalnız başvuru resmidir, izleyici onu görmez: 1. karenin ondan kadraj, desen, renk ya da ayrıntı olarak farklı olması hata DEĞİLDİR, sıçramayı yalnız 1 ve sonrasında ara; yüze her karede tek tek bak ("yakin" ve "kalabalik" sahnede öndeki yüze); "dev" sahnede minicik insanların yüzü ve eli seçilmez, bu hata değildir, ama birbirine karışıp erimeleri, çoğalmaları ya da kaymaları hatadır; "kalabalik"ta arkanın bulanık olması istenen şeydir; panoların sırası sahnelerin sırasıyla aynıdır.
Yalnız izleyenin göreceği ciddi bozulmada geri çevir: giysi, başlık ya da mimari tarifteki döneme aykırı hâle gelmiş; saat, gözlük, modern eşya belirmiş; yüz bulanıklaşmış, gözleri ya da ağzı erimiş, el ya da beden bozulmuş, kişi çoğalmış ya da erimiş; sahne bambaşka bir yere atlamış; ekranda yazı belirmiş; duman, ışık ya da kumaş gerçekte olmayacak parlak bir renge dönmüş (mavi duman gibi); cilt plastikleşmiş; kareler neredeyse aynı kalmış, yani sahne donuk; tarif edilen olay hiç görünmüyor ya da ters yöne gidiyor (kalkması gereken taş devriliyor); kamera yüzden uzaklaşıp bedeni göstermiş; 0 numaralı resimde bakmadığı hâlde kişi son bölümden önce kameraya dönüyor (resimde zaten bakıyorsa hata değildir). Olayın zayıf ama görünür olması, ışığın biraz değişmesi ya da hareketin yavaş olması sorun değildir.
Geri çevirirsen "neden" alanına kısa Türkçe açıklama, "hareket" alanına bozulan şeyi olması gerektiği gibi açıkça tarif eden, baştan yazılmış tam İngilizce hareket tarifi ver; sahnede "devam" varsa onu da baştan yaz ("hareket" ilk yarı, "devam" ikinci yarı). Hareket modeli olumsuz cümleyi anlamaz: "never", "does not" yazma, yalnız görüneni anlat. "yakin" sahnenin "devam"ında bel, kemer, bacak, ayakkabı ve kameranın geri çekilmesi hiç geçmez. Gülle, patlama, füze, bomba sözcüklerini yazma.
YALNIZCA JSON: {"sonuc":[{"sahne":1,"uygun":true,"neden":"","hareket":"","devam":""}]}`;
  return (await requestJson([{ role: 'system', content: system }, { role: 'user', content: ids.map((i) => sceneText(story, i)).join('\n') }], (x) => ({ out: need(x, 'sonuc', ids).map(([i, s]) => ({ i, ok: s.uygun !== false, neden: String(s.neden || '').slice(0, 160), hareket: s.uygun === false ? prompt(s.hareket, `${i + 1}. sahne hareket`) : '', ...(s.uygun === false && s.devam && story.sahneler[i].devam ? { devam: follow(s.devam, story.sahneler[i].kadraj, `${i + 1}. sahne devam`) } : {}) })) }), { chat: asker({ effort: 'medium', ...o }), maxAttempts: 2 })).out;
}
// Kullanıcı bir sahneyi değiştirmek istediğinde tarifleri yeniden yazar
async function reviseScene(story, i, istek, o = {}) {
  const system = `Tarih belgeseli yönetmenisin. Bir sahnenin resim ve hareket tarifini kullanıcının isteğine göre yeniden yazıyorsun. Yer ve yıl aynı kalır; istek dönemle çelişiyorsa döneme uygun en yakın çözümü yaz.
${RULES}
${typeOf(story)?.kural || ''}
YALNIZCA JSON: {"kadraj":"yakin|kalabalik|dev|genis","resim":"...","hareket":"...","devam":"..."}`;
  return requestJson([{ role: 'system', content: system }, { role: 'user', content: `${sceneText(story, i)}\nKullanıcının isteği: ${istek}` }], (x) => ({ kadraj: framing(x.kadraj, 'kadraj'), resim: prompt(x.resim, 'resim'), hareket: prompt(x.hareket, 'hareket'), devam: follow(x.devam, x.kadraj, 'devam') }), { chat: asker(o), maxAttempts: 2 });
}
// --- sesli anlatım: cümleler plandan ayrı yazılır, böylece eski videolara da sonradan eklenebilir ---
// eksikler: denetimin bulduğu boşluklar; verilirse var olan cümleler bunları kapatacak biçimde yeniden yazılır
async function writeLines(story, { eksikler = [], ...o } = {}) {
  const goal = goalOf(story), z = story.zincir, about = (i) => { const h = z?.halkalar[story.sahneler[i].halka - 1]; return h ? `\n  anlatılan halka: ${linkText(h, story.sahneler[i].halka - 1)}` : ''; };
  const system = `Tarih belgeseli metin yazarısın. Hazır sahnelerin üstüne okunacak anlatımı yazıyorsun: her sahneye bir cümle, Türkçe ve İngilizce.
- Her sahne 6-7 saniyedir ve cümle içinde bitmelidir: Türkçe en fazla ${goal.tr}, İngilizce en fazla ${goal.en} harf (boşluklar dahil). ${z ? 'Bu yeri neden ve nasılı söylemek için kullan.' : 'Kısa cümle iyidir.'}
- Cümleler sırayla dinlenince tek bir hikâye gibi aksın: ilk cümle merak uyandırsın, sonuncusu akılda kalsın. Oradaymış gibi, sakin ve sade konuş; süslü ve kalıp sözlerden kaçın.
${z ? '- NEDEN ve NASIL: her sahnenin altında anlattığı halka yazıyor. Hiçbir sonuç nedensiz kalmasın: "surlar yıkıldı" deme; onu yıkan şeyi ve nasıl yıktığını söyle ("Dev toplar haftalarca aynı yeri dövdü, dış sur çöktü."). Sayı, araç, süre gibi somut bilgi süslü sözden değerlidir. Bir halkanın iki sahnesi varsa biri nedeni, öteki nasılı söylesin. Dinleyen konuyu hiç bilmiyor: ilk kez geçen adı ya da şeyi bir iki sözcükle tanıt.\n- [KESİN DEĞİL] yazan bilgiyi "anlatılana göre", "belki" gibi bir sözle ver ya da hiç verme.\n' : ''}- Yer adı ve yıl zaten ekranda yazıyor; yalnız onları tekrarlama, o anda ne olduğunu ya da neden önemli olduğunu söyle.
- Yalnız belgelenmiş bilgiyi yaz. Emin olmadığın sayı, ad ya da nedeni yazma; tartışmalıysa kesin konuşma. Sahnede görünmeyen bir şeyi görünüyormuş gibi anlatma.
- İki dil aynı şeyi söylesin ama her biri kendi dilinde doğal olsun, sözcük sözcük çevirme. Kısaltma, emoji ve uzun tire kullanma.${typeOf(story) ? `\n- AĞIZ: ${typeOf(story).soz}` : ''}
YALNIZCA JSON: {"cumleler":[{"sahne":1,"tr":"","en":""}]}`;
  const ids = story.sahneler.map((_, i) => i);
  try { return (await requestPlan(withWatch([{ role: 'system', content: system }, { role: 'user', content: `Başlık: ${story.baslik.tr}\n${ids.map((i) => `${sceneText(story, i)}${about(i)}${eksikler.length && story.sahneler[i].metin ? `\n  şimdiki cümle: ${story.sahneler[i].metin.tr} / ${story.sahneler[i].metin.en}` : ''}`).join('\n')}${eksikler.length ? `\n\nBu cümleleri ilk kez dinleyen biri şunları anlamadı; cümleleri bunları açıklayacak biçimde düzelt, iyi olanları koru:\n${eksikler.map((e) => `- ${e.sahne}. sahne: ${e.ne.tr}`).join('\n')}` : ''}` }]), (x) => ({ out: need(x, 'cumleler', ids).map(([i, s]) => pair(s, LINE_MAX, `${i + 1}. sahne anlatım`)) }), (r) => Object.values(r.out[0]), { chat: asker(o), maxAttempts: 3 })).out; } catch (e) { throw Object.assign(e, { userMessage: e.userMessage || 'Anlatım cümleleri yazılamadı (Claude yanıt vermedi ya da kullanım sınırı doldu). Biraz sonra tekrar deneyin.' }); }
}
// Sahneye sığmayan cümle: aynı anlam, en fazla max harf
async function shortenLine(story, i, dil, max, o = {}) {
  const system = `Belgesel anlatımındaki bir cümle sahnesine sığmıyor. Aynı dilde, anlamını ve bilgisini koruyarak, doğal bir cümleyle en fazla ${max} harfe (boşluklar dahil) indir. Yeni bilgi ekleme.
YALNIZCA JSON: {"metin":""}`, s = story.sahneler[i];
  return (await requestJson([{ role: 'system', content: system }, { role: 'user', content: `Dil: ${dil === 'tr' ? 'Türkçe' : 'İngilizce'}\nSahne: ${s.yer[dil]}, ${s.alt[dil]}\nCümle: ${s.metin[dil]}` }], (x) => { const metin = line(x.metin, max, 'cümle'); if (!metin) throw new Error('cümle boş olamaz'); return { metin }; }, { chat: asker({ effort: 'low', ...o }), maxAttempts: 2 })).metin;
}
module.exports = { line, pair, chainText, LINE_MAX, LINE_GOAL, writeLines, shortenLine, SCENES, SURE, LANGS, PLACE_MAX, SUB_MAX, askQuestions, AMBIENT, EVENTS, FRAMING, framed, cleanPlan, withTexts, planMessages, planWitness, pickImages, checkClips, reviseScene };
