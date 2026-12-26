// Tarih Tanığı senaryosu: konu → Claude'un yazdığı sahneler (yer, yıl, resim ve hareket tarifi, ses) → denetim; resim ve klip kontrolü.
const { requestJson, claudeCodeChat, claudeCodeAvailable, writerChat } = require('./script'), { requestPlan, withWatch } = require('./hook');

const SCENES = { 30: 5, 42: 7, 60: 10 }, SECONDS = Object.keys(SCENES).map(Number), LANGS = ['tr', 'en'];
const PLACE_MAX = 30, SUB_MAX = 36, PROMPT_MAX = 1100;
// Anlatım: 6 saniyelik sahneye sığan cümle. Ölçülen okuma hızı: Türkçe 12-14, İngilizce 15-17 harf/sn. LINE_MAX kesin sınır, LINE_GOAL istenen boy.
const LINE_MAX = 90, LINE_GOAL = { tr: 64, en: 74 };
const AMBIENT = { wind: 'rüzgâr', fire: 'ateş çıtırtısı', birds: 'kuşlar', waves: 'dalga', rain: 'yağmur', bubbles: 'su altı', applause: 'kalabalık alkışı' };
// Hareket modeli orta boy yüzü bozar (ölçüldü). Bu yüzden sahne ya yüzü büyük ve net gösterir ya da hiç göstermez; cümle iki tarifin de başına eklenir.
const FRAMING = { yakin: 'Medium close-up, chest and head framing, 85mm lens: one person whose face is large in the frame, about one quarter of the picture height, sharply in focus, with clear eyes and natural skin pores. Everything behind is out of focus.', genis: 'Wide shot: every person is seen from behind or as a small distant figure, no face is visible.' };
const framed = (s, key) => [FRAMING[s.kadraj], s[key]].filter(Boolean).join(' ');
const framing = (v, what) => { if (!Object.hasOwn(FRAMING, v)) throw new Error(`${what} "yakin" ya da "genis" olmalı`); return v; };
const EVENTS = { impact: 'ağır çarpma, taş ya da toprak', thunder: 'gök gürültüsü, uzak top', splash: 'suya düşme', bell: 'küçük çan', drumroll: 'davul', whoosh: 'hızla geçen şey', applause: 'alkış' };

const line = (v, max, what) => { const s = String(v ?? '').replace(/\p{Extended_Pictographic}/gu, '').replace(/[—–]/g, '-').replace(/\s+/g, ' ').trim(); if (s.length > max) throw new Error(`${what} en fazla ${max} harf olmalı: "${s.slice(0, 50)}"`); return s; };
const pair = (o, max, what, need = true) => Object.fromEntries(LANGS.map((l) => { const s = line(o?.[l], max, `${what} (${l})`); if (need && !s) throw new Error(`${what} (${l}) boş olamaz`); return [l, s]; }));
const prompt = (v, what) => { const s = String(v ?? '').replace(/\s+/g, ' ').trim(); if (s.length < 60) throw new Error(`${what} çok kısa; İngilizce ve ayrıntılı olmalı`); return s.slice(0, PROMPT_MAX); };

function cleanPlan(o, { sure }) {
  const n = SCENES[sure]; if (!Array.isArray(o?.sahneler)) throw new Error('"sahneler" listesi yok'); if (o.sahneler.length !== n) throw new Error(`tam ${n} sahne olmalı, ${o.sahneler.length} geldi`);
  const sahneler = o.sahneler.map((s, i) => {
    const at = `${i + 1}. sahne`, sn = Number(s?.olaySn);
    return { yer: pair(s?.yer, PLACE_MAX, `${at} yer`), alt: pair(s?.alt, SUB_MAX, `${at} alt`), kadraj: framing(s?.kadraj, `${at} kadraj`), resim: prompt(s?.resim, `${at} resim`), hareket: prompt(s?.hareket, `${at} hareket`), ortam: [...new Set(Array.isArray(s?.ortam) ? s.ortam : [])].filter((t) => Object.hasOwn(AMBIENT, t)).slice(0, 2), olay: Object.hasOwn(EVENTS, s?.olay) ? s.olay : '', olaySn: Number.isFinite(sn) ? Math.min(5, Math.max(1.5, sn)) : 3.2 };
  });
  return { gorunum: 'tanik', sure: Number(sure), baslik: pair(o.baslik, 90, 'baslik'), aciklama: Object.fromEntries(LANGS.map((l) => [l, String(o.aciklama?.[l] || '').trim().slice(0, 900)])), sahneler };
}
// Kullanıcının düzenlemesi: ekrandaki yer adı ve alt satır, bir de anlatım cümlesi (boş bırakılabilir: o sahnede konuşma olmaz)
const withTexts = (story, list) => ({ ...story, sahneler: story.sahneler.map((s, i) => ({ ...s, ...(list[i]?.metin ? { metin: pair({ ...s.metin, ...list[i].metin }, LINE_MAX, `${i + 1}. sahne anlatım`, false) } : {}), yer: pair({ ...s.yer, ...list[i]?.yer }, PLACE_MAX, `${i + 1}. sahne yer`), alt: pair({ ...s.alt, ...list[i]?.alt }, SUB_MAX, `${i + 1}. sahne alt`, false) })) });

const RULES = `KADRAJ ("kadraj"): her sahne ikisinden biridir, arası yoktur; orta uzaklıktaki yüz bulanık ve bozuk çıkar.
- "yakin": tek kişi göğüsten yukarı, yüzü kadrajın dörtte biri kadar büyük ve net. Yüzü, gözleri, cildi, saçı, sakalı, başlığı ve yüze düşen ışığı ayrıntılı yaz; bulanık engel yalnız kenarda ince kalsın, yüzü örtmesin; elde küçük eşya ya da karmaşık el işi olmasın. Arkadaki yer bulanık ama tanınır olsun.
- "genis": yapı, manzara ya da kalabalık. İnsanlar arkadan ya da çok uzakta görünür, kimse dönüp kameraya bakmaz, yüz görünmez.
RESİM TARİFİ ("resim", İngilizce, 70-130 sözcük, düz cümleler)
1. Bakan kişi oradaymış ve saklanıyormuş gibi: öne kadrajın bir kenarını kaplayan, belirgin biçimde BULANIK bir engel koy (kaya, kuru ot, dal, yarı açık kapı, iskele direği, sütun, kumaş). Her sahnede başka engel. Ana özne net ve büyük; geniş çekimde arkada derin manzara.
2. Dönemi SOMUT yaz: yılı, coğrafyayı, yapının malzemesini, giysinin kumaşını ve biçimini, ayaktakini, aletleri. "Ancient clothes" yetmez; "loincloths and capes of animal hide, barefoot" yaz. Model boş bıraktığın yeri modern şeyle doldurur; o dönemde olmayan hiçbir şeyi adıyla anma, yerine olanı tarif et.
3. Işığı ve havayı yaz (gün batımı, toz, sis, meşale). Kadrajın dikey ya da yatay olduğunu yazma. Gerçek fotoğraf olduğunu, doğal ten ve kumaş dokusunu, doğru elleri söyle. Resimde yazı, tabela, filigran isteme.
HAREKET TARİFİ ("hareket", İngilizce, 60-110 sözcük)
4. Yalnız hareketi değil sahneyi de yeniden tarif et: kişi, giysi, mekân, malzeme, ışık (yazılmayan şeyi model değiştirir: sarık şapkaya, taş çatı başka mimariye döner). İnsanın çıplak bileğini, başındakini, ayağındakini belirt.
5. Sıra: kamera kısa süre kımıldamadan bekler, sonra yavaşça yaklaşır ("The camera holds still, then slowly pushes in"); ortada TEK bir olay olur (dikilitaş yuvasına oturur ve toz kalkar, çatı çöker, yakın çekimde kişi gözlerini kaldırıp kuşkuyla doğrudan kameraya bakar, kuşlar havalanır, ışık içeri vurur). Dumanı ve tozu rengiyle yaz ("pale grey smoke", "warm beige dust"). Olay 6 saniyeye sığsın. Hızlı koşu, dövüş, ayrıntılı el işi isteme; bozulur.`;

function planMessages({ konu, not = '', sure }) {
  const n = SCENES[sure];
  const system = `Tarih belgeseli yönetmenisin. "Elimde bir telefonla o güne gitseydim" duygusu veren, konuşmasız kısa bir video planlıyorsun: her sahnede tarihin bir anına bir engelin arkasından gizlice bakılır, kamera yavaşça yaklaşır ve bir olay olur. Ekranda yalnız yerin ya da kişinin adı ile yıl yazar.

SAHNE SEÇİMİ
- Tam ${n} sahne, her biri 6 saniye. Zaman sırasıyla ilerlesin; ilk sahne en çarpıcı görüntülerden biri olsun, son sahne unutulmaz bitsin.
- Her sahne belgelenmiş, gerçek bir yer ve an olsun. Yıl ve yer doğru olsun; kesin değilse "civarı" / "c." yaz. Söylenceyi gerçekmiş gibi verme.
- Sahneler birbirine benzemesin: dış mekân, iç mekân, kalabalık, tek kişi, gündüz, gece. Sahnelerin yaklaşık yarısı "yakin" olsun; en az ikisinde kişi sonunda doğrudan kameraya baksın.
- Resim modelinin çizebileceği yalın anlar seç: tek ana özne, anlaşılır tek eylem. Birbirine bağlı çok parçalı düzenekleri (öküzlerin karadan çektiği gemi gibi) değil, aynı olayın yalın bir anını göster.
- Yaşayan ya da yakın dönem (son 100 yıl) gerçek kişileri canlandırma. Kan, ceset, işkence, çıplaklık, çocuklara zarar gösterme; savaşı uzaktan, dumanla, hazırlıkla anlat.

${RULES}

SES
"ortam": sürekli duyulan 1-2 ses: ${Object.entries(AMBIENT).map(([k, v]) => `${k} (${v})`).join(', ')}. "olay": olay anındaki ses ya da "": ${Object.entries(EVENTS).map(([k, v]) => `${k} (${v})`).join(', ')}. "olaySn": olayın saniyesi (1.5-5).

YAZI
"yer": yerin ya da kişinin adı, en fazla ${PLACE_MAX} harf, normal yazım (büyük harfe biz çeviririz). "alt": yer ve/veya yıl, en fazla ${SUB_MAX} harf ("MÖ 9500 civarı" / "c. 9500 BC"). Emoji ve uzun tire kullanma.
Konu nefret, şiddete özendirme, cinsel içerik ya da uydurma olayı gerçek gibi gösterme istiyorsa uygunluk "yok" yaz.

YALNIZCA şu JSON'u döndür:
{"uygunluk":"tam|yok","not":"yok ise kısa Türkçe açıklama","baslik":{"tr":"","en":""},"aciklama":{"tr":"yayın için 2 cümle ve 3-5 etiket (#)","en":""},"sahneler":[{"yer":{"tr":"Göbeklitepe","en":"Göbeklitepe"},"alt":{"tr":"MÖ 9500 civarı","en":"c. 9500 BC"},"kadraj":"genis","resim":"...","hareket":"...","ortam":["wind"],"olay":"impact","olaySn":3.4}]}`;
  return [{ role: 'system', content: system }, { role: 'user', content: `Konu: ${konu}${not ? `\nKullanıcının isteği: ${not}` : ''}` }];
}
const asker = ({ chat, onChild, images = [], effort }) => chat || ((m) => (claudeCodeAvailable() ? claudeCodeChat(m, { onChild, images, ...(effort ? { effort } : {}) }) : writerChat(m)));
async function planWitness(req, o = {}) {
  const r = await requestJson(withWatch(planMessages(req), { sessiz: true }), (x) => (x.uygunluk === 'yok' ? { unfit: String(x.not || '').slice(0, 300) } : { story: cleanPlan(x, req) }), { chat: asker(o), maxAttempts: 3 });
  if (r.unfit !== undefined) throw Object.assign(new Error('konu uygun değil'), { userMessage: `Bu konu için video hazırlanamıyor. ${r.unfit}`.trim() }); return r.story;
}

const sceneText = (story, i) => { const s = story.sahneler[i]; return `Sahne ${i + 1}: ${s.yer.tr}, ${s.alt.tr}${s.kadraj ? `\n  kadraj: ${s.kadraj}` : ''}\n  resim: ${s.resim}\n  hareket: ${s.hareket}`; };
const need = (o, key, ids) => { if (!Array.isArray(o?.[key])) throw new Error(`"${key}" listesi yok`); const by = new Map(o[key].map((s) => [Number(s?.sahne) - 1, s])); return ids.map((i) => { const s = by.get(i); if (!s) throw new Error(`${i + 1}. sahne eksik`); return [i, s]; }); };
// Resim seçimi. rows: [{ i, n }] ; dönüş: [{ i, k, resim }] (k = -1: hiçbiri olmaz, resim = düzeltilmiş tarif)
async function pickImages(story, rows, o = {}) {
  const system = `Tarih danışmanı ve görüntü yönetmenisin. Her sahnenin adayları bir panoda, soldan sağa 0'dan numaralı; panoların sırası sahnelerin sırasıyla aynıdır.
Sırayla bak: (1) döneme ve yere aykırı şey var mı (modern giysi, saat, araç, tekne, direk, cam bina, yazı; yanlış uygarlığın mimarisi ya da başlığı), (2) yüz, el, beden ya da yapı bozuk mu; "yakin" sahnede yüz büyük, net ve gözleri açık seçik mi, "genis" sahnede öne dönük, orta boy bir yüz var mı (varsa geri çevir: hareket aşamasında bozulur), (3) anlatılan anı gösteriyor mu, (4) gerçek fotoğraf gibi mi, öndeki bulanık engel var mı, (5) sinematik mi.
En iyisini seç. Açık bir hata bütün adaylarda varsa "secim": -1 yaz ve "resim" alanına hatayı giderecek biçimde baştan yazılmış tam İngilizce tarifi ver (istenmeyeni anmak yerine olması gerekeni somut tarif et). Küçük kusur için geri çevirme.
YALNIZCA JSON: {"secimler":[{"sahne":1,"secim":0,"resim":""}]}`;
  const ids = rows.map((r) => r.i), text = rows.map(({ i, n }) => `${sceneText(story, i)}\n  aday sayısı: ${n}`).join('\n');
  return (await requestJson([{ role: 'system', content: system }, { role: 'user', content: text }], (x) => ({ out: need(x, 'secimler', ids).map(([i, s]) => { const k = Number(s.secim), n = rows.find((r) => r.i === i).n; if (!Number.isInteger(k) || k < -1 || k >= n) throw new Error(`${i + 1}. sahnede ${s.secim} numaralı aday yok`); return { i, k, resim: k < 0 ? prompt(s.resim, `${i + 1}. sahne resim`) : '' }; }) }), { chat: asker({ effort: 'medium', ...o }), maxAttempts: 2 })).out;
}
// Klip denetimi: her pano ilk resim ve klibin 5 karesidir. Dönüş: [{ i, ok, neden, hareket }]
async function checkClips(story, ids, o = {}) {
  const system = `Yapay zekâyla hareketlendirilmiş tarih sahnelerini denetliyorsun. Her panoda 1-5 klibin zaman sırasıyla kareleridir. 0 numara yalnız başvuru resmidir, izleyici onu görmez: 1. karenin ondan kadraj, desen, renk ya da ayrıntı olarak farklı olması hata DEĞİLDİR, sıçramayı yalnız 1-5 arasında ara; panoların sırası sahnelerin sırasıyla aynıdır.
Yalnız izleyenin göreceği ciddi bozulmada geri çevir: giysi, başlık ya da mimari tarifteki döneme aykırı hâle gelmiş; saat, gözlük, modern eşya belirmiş; yüz bulanıklaşmış, gözleri ya da ağzı erimiş, el ya da beden bozulmuş, kişi çoğalmış ya da erimiş; sahne bambaşka bir yere atlamış; ekranda yazı belirmiş; duman, ışık ya da kumaş gerçekte olmayacak parlak bir renge dönmüş (elektrik mavisi duman gibi); kareler neredeyse aynı kalmış, yani sahne donuk. Tarif edilen olayın tam gerçekleşmemesi, ışığın biraz değişmesi ya da hareketin yavaş olması sorun değildir.
Geri çevirirsen "neden" alanına kısa Türkçe açıklama, "hareket" alanına bozulan şeyi olması gerektiği gibi açıkça tarif eden, baştan yazılmış tam İngilizce hareket tarifi ver.
YALNIZCA JSON: {"sonuc":[{"sahne":1,"uygun":true,"neden":"","hareket":""}]}`;
  return (await requestJson([{ role: 'system', content: system }, { role: 'user', content: ids.map((i) => sceneText(story, i)).join('\n') }], (x) => ({ out: need(x, 'sonuc', ids).map(([i, s]) => ({ i, ok: s.uygun !== false, neden: String(s.neden || '').slice(0, 160), hareket: s.uygun === false ? prompt(s.hareket, `${i + 1}. sahne hareket`) : '' })) }), { chat: asker({ effort: 'medium', ...o }), maxAttempts: 2 })).out;
}
// Kullanıcı bir sahneyi değiştirmek istediğinde tarifleri yeniden yazar
async function reviseScene(story, i, istek, o = {}) {
  const system = `Tarih belgeseli yönetmenisin. Bir sahnenin resim ve hareket tarifini kullanıcının isteğine göre yeniden yazıyorsun. Yer ve yıl aynı kalır; istek dönemle çelişiyorsa döneme uygun en yakın çözümü yaz.
${RULES}
YALNIZCA JSON: {"kadraj":"yakin|genis","resim":"...","hareket":"..."}`;
  return requestJson([{ role: 'system', content: system }, { role: 'user', content: `${sceneText(story, i)}\nKullanıcının isteği: ${istek}` }], (x) => ({ kadraj: framing(x.kadraj, 'kadraj'), resim: prompt(x.resim, 'resim'), hareket: prompt(x.hareket, 'hareket') }), { chat: asker(o), maxAttempts: 2 });
}
// --- sesli anlatım: cümleler plandan ayrı yazılır, böylece eski videolara da sonradan eklenebilir ---
async function writeLines(story, o = {}) {
  const system = `Tarih belgeseli metin yazarısın. Hazır sahnelerin üstüne okunacak anlatımı yazıyorsun: her sahneye bir cümle, Türkçe ve İngilizce.
- Her sahne 6 saniyedir ve cümle içinde bitmelidir: Türkçe en fazla ${LINE_GOAL.tr}, İngilizce en fazla ${LINE_GOAL.en} harf (boşluklar dahil). Kısa cümle iyidir.
- Cümleler sırayla dinlenince tek bir hikâye gibi aksın: ilk cümle merak uyandırsın, sonuncusu akılda kalsın. Oradaymış gibi, sakin ve sade konuş; süslü ve kalıp sözlerden kaçın.
- Yer adı ve yıl zaten ekranda yazıyor; yalnız onları tekrarlama, o anda ne olduğunu ya da neden önemli olduğunu söyle.
- Yalnız belgelenmiş bilgiyi yaz. Emin olmadığın sayı, ad ya da nedeni yazma; tartışmalıysa kesin konuşma. Sahnede görünmeyen bir şeyi görünüyormuş gibi anlatma.
- İki dil aynı şeyi söylesin ama her biri kendi dilinde doğal olsun, sözcük sözcük çevirme. Kısaltma, emoji ve uzun tire kullanma.
YALNIZCA JSON: {"cumleler":[{"sahne":1,"tr":"","en":""}]}`;
  const ids = story.sahneler.map((_, i) => i);
  try { return (await requestPlan(withWatch([{ role: 'system', content: system }, { role: 'user', content: `Başlık: ${story.baslik.tr}\n${ids.map((i) => sceneText(story, i)).join('\n')}` }]), (x) => ({ out: need(x, 'cumleler', ids).map(([i, s]) => pair(s, LINE_MAX, `${i + 1}. sahne anlatım`)) }), (r) => Object.values(r.out[0]), { chat: asker(o), maxAttempts: 3 })).out; } catch (e) { throw Object.assign(e, { userMessage: e.userMessage || 'Anlatım cümleleri yazılamadı (Claude yanıt vermedi ya da kullanım sınırı doldu). Biraz sonra tekrar deneyin.' }); }
}
// Sahneye sığmayan cümle: aynı anlam, en fazla max harf
async function shortenLine(story, i, dil, max, o = {}) {
  const system = `Belgesel anlatımındaki bir cümle sahnesine sığmıyor. Aynı dilde, anlamını ve bilgisini koruyarak, doğal bir cümleyle en fazla ${max} harfe (boşluklar dahil) indir. Yeni bilgi ekleme.
YALNIZCA JSON: {"metin":""}`, s = story.sahneler[i];
  return (await requestJson([{ role: 'system', content: system }, { role: 'user', content: `Dil: ${dil === 'tr' ? 'Türkçe' : 'İngilizce'}\nSahne: ${s.yer[dil]}, ${s.alt[dil]}\nCümle: ${s.metin[dil]}` }], (x) => { const metin = line(x.metin, max, 'cümle'); if (!metin) throw new Error('cümle boş olamaz'); return { metin }; }, { chat: asker({ effort: 'low', ...o }), maxAttempts: 2 })).metin;
}
module.exports = { LINE_MAX, LINE_GOAL, writeLines, shortenLine, SCENES, SECONDS, LANGS, PLACE_MAX, SUB_MAX, AMBIENT, EVENTS, FRAMING, framed, cleanPlan, withTexts, planMessages, planWitness, pickImages, checkClips, reviseScene };
