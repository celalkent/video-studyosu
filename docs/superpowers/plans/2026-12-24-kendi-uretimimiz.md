# Kendi ürettiğimiz sahneler: uygulama planı

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Gerçekçi Video tek filmde kendi ürettiğimiz sahneleri, üzerinde oynanabilen stok görüntüyü ve 3B'yi birleştirsin.

**Architecture:** Tarih Tanığı'nın resim → seçim → hareket → denetim döngüsü ortak bir dosyaya alınır. Gerçekçi Video senaryosu sahne başına `uret`, `isaret`, `oynama` alanlarını taşır; klipler toplanmadan önce eksik üretim yapılır, sonuç stok klip gibi kesilir. İşaret ve oynama Remotion'da çizilir.

**Tech Stack:** Node (CommonJS), Express, React, Remotion, sd-cli (Z-Image Turbo, FastWan 2.2), puppeteer-core, node:test.

**Spec:** `docs/superpowers/specs/2026-12-24-kendi-uretimimiz-design.md`

## Global Constraints
- Yeni bağımlılık yok; ücretli servis yok; Claude yalnız abonelikle (`requestJson`, `claudeCodeChat`).
- Stok kare üretim programına asla resim olarak verilmez; yalnız Claude bakar.
- Karışıkta üretim sınırı `URET_MAX = {30:4,45:6,60:8,90:10}`. Varsayılan görüntü kaynağı `stok`.
- Oynama: `renk` `dogal|sicak|soguk|siyahbeyaz|eski`; `yakin` 1-1.6; `x`,`y` 0-1; `hiz` 0.4-1.
- Açıklama notu: "Bazı görüntüler yapay zekâ ile üretilmiştir." / "Some visuals are AI-generated."
- Panel metinleri tr.json ve en.json'da; `data/` altındaki eski kayıtlar (yeni alanlar olmadan) çizilebilir kalır.
- Tarih Tanığı'nın istemleri ve görünüşü değişmez. `eklenecek stiller/` commit edilmez. Commit sonu: `Co-Authored-By: Claude Code <noreply@anthropic.com>`.

## Review Focus
1. Tarih Tanığı üretirken üretimli video başlatmak (ve tersi): ikinci iş 409 ve anlaşılır mesaj alır. → Görev 1, 3
2. Üretimin ortasında durdurup sürdürmek: bitmiş resim ve klip yeniden üretilmez, senaryo yeniden istenmez. → Görev 3
3. Üretilen sahneyi stokla değiştirip geri dönmek: seçim korunur, sahne yeniden üretilmez; bütün üretilenler stokla değişince yapay zekâ notu kalkar. → Görev 3
4. Çeviri ve metin düzenleme `uret`, `isaret`, `oynama` alanlarını korur; bu alanları olmayan eski kayıt çizilir. → Görev 2, 3
5. Claude'un kadraj dışı ya da sayı olmayan işaret yeri vermesi, öznenin yerinde durmaması: işaret çizilmez, video durmaz. → Görev 4

---

### Task 1: Ortak üretim döngüsü ve ekran kartı kilidi

**Files:**
- Create: `src/sceneMaker.js`, `src/gpuLock.js`
- Modify: `src/witnessVideo.js` (`makeScenes` gövdesi ortak dosyaya taşınır; uçlar kilidi alır)
- Test: `tests/sceneMaker.test.js`; mevcut `tests/witness.test.js` değişmeden geçer

**Interfaces:**
- Produces: `makeScenes({ scenes, st, dir, format, G, prompt, pick, inspect, keep, check, child, stage, each, browser, onFail, tag }) → st`
  - `scenes: ({resim, hareket}|null)[]` (null atlanır; düzeltilmiş tarif buraya yazılır), `prompt(i, 'resim'|'hareket') → string`
  - `pick(rows:[{i,n}], images) → [{i,k,resim}]`, `inspect(ids, images) → [{i,ok,neden,hareket}]`
  - `st[i] = {resim, klip, sure, bakildi, deneme, uyari, vazgec}`; `onFail(i, e) → boolean` true dönerse sahne `{vazgec:true, uyari}` olur, verilmezse hata yukarı çıkar
- Produces: `gpuLock.hold(ad) → release()|null` (doluysa null), `gpuLock.line() → string`

- [ ] **Step 1: Kırmızı testler** (`tests/sceneMaker.test.js`, sahte `G`: `drawImage`, `animate`, `still`, `clipStills`, `board` dosya yazar)
  - `null sahne atlanır, bitmiş sahne yeniden üretilmez`: `scenes=[A,null,B]`, `st[0]` dolu ve dosyaları var → `drawImage` yalnız `i=2` için 2 kez, `animate` 1 kez.
  - `onFail true dönerse öteki sahneler sürer`: 0. sahnede `animate` hata verir → `st[0].vazgec === true`, `st[2].klip` dolu; `onFail` yokken aynı hata fırlar.
  - `kilit`: `const r = hold('a'); assert.ok(r); assert.strictEqual(hold('b'), null); r(); assert.ok(hold('b'))`; `r()` ikinci kez çağrılınca başkasının kilidini açmaz.
- [ ] **Step 2:** `node --test tests/sceneMaker.test.js` → FAIL (modül yok)
- [ ] **Step 3:** Döngüyü `witnessVideo.js`'ten taşı; `CANDIDATES=2, ROUNDS=3, BATCH=4` orada kalır. Tarih Tanığı `pickImages`/`checkClips`/`framed` ile çağırır. `POST /api/witness` ve `/:id/render` kilidi alır, iş bitince (hata ve durdurma dahil) bırakır; doluysa 409 `line()`.
- [ ] **Step 4:** `node --test tests/sceneMaker.test.js tests/witness.test.js` → hepsi PASS
- [ ] **Step 5:** Commit: `Üretim döngüsü ortak dosyada, ekran kartı tek işe`

### Task 2: Senaryo alanları ve üretim istemleri

**Files:**
- Modify: `src/realPlan.js`
- Create: `src/realGen.js`
- Test: `tests/realGen.test.js`

**Interfaces:**
- Produces (`realPlan.js`): `GORUNTU = ['karisik','stok','uretim']`, `URET_MAX`, `cleanMark(o)`, `cleanEdit(o)`; `planReal({..., goruntu})`. `cleanPlan` isteğinde `goruntu` yoksa (düzenleme, çeviri) alanlar olduğu gibi korunur.
  - `cekim.uret = {kadraj:'yakin'|'genis'|'nesne', resim, hareket}` (60-1100 harf); `cekim.isaret = {tur:'olcu', metre}` (0.1-1000) ya da `{tur:'ok'|'daire'|'rota', ne}` (en çok 80 harf); `cekim.oynama = {renk,yakin,x,y,hiz}`
- Produces (`realGen.js`): `framed(uret, key)`, `pickImages(story, rows, o)`, `checkClips(story, ids, o)`, `enrich(story, rows, o) → [{i, resim}]`, `recipe(story, i, istek, o) → uret`; `o = {chat, onChild, images}`

- [ ] **Step 1: Kırmızı testler**
  - `goruntu:'stok'` → hiçbir sahnede `uret` kalmaz; `'karisik'` 45 sn'de 7 üretim → `/en fazla 6/`; `'uretim'`de `uret` (ya da `uc`) olmayan sahne → `/uret/`; aynı sahnede `uc` ve `uret` → `/ya 3B ya/`.
  - `cleanMark({tur:'olcu',metre:399.9}).metre === 399.9`; `metre:-3`, `metre:'x'`, bilinmeyen `tur` → işaret atılır, plan reddedilmez.
  - `cleanEdit({renk:'mor',yakin:9,x:-1,y:2,hiz:0})` → `{renk:'dogal',yakin:1.6,x:0,y:1,hiz:0.4}`; hepsi varsayılansa `null`.
  - `applyTexts` sonrası `uret`, `isaret`, `oynama` aynı kalır (deepStrictEqual).
  - `planMessages({goruntu:'karisik'})` "KENDİ ÜRETİMİMİZ" ve 6 sınırını içerir; `'stok'` içermez.
  - `enrich` isteminde "kopyalama" yasağı geçer ve dönen tarif 60 harften kısaysa sahne eski tarifiyle kalır; `pickImages` olmayan adayı reddeder (`witness.test.js`'teki kalıp).
- [ ] **Step 2:** `node --test tests/realGen.test.js` → FAIL
- [ ] **Step 3:** Uygula. İstem kuralları: yol seçimi spec "Nasıl çalışır" 2; `kadraj` açıklamaları spec 1; tarif kuralları `witnessPlan.js` RULES 2-5'ten, "engel arkasından bakış" ve "kameraya bakış" olmadan; gemi ve tekne uzaktan, kürek ve halat ayrıntısı istenmez; `olcu` yalnız boyu kesin bilinen nesnede ve kullanıcının notundaki değerle; `ok/daire/rota` yalnız stok sahnede ve filmde en çok 3; gerçek yakın dönem kişi, kan, çıplaklık yok. Yalnız üretimde sahne sayısı alt sınıra yakın istenir.
- [ ] **Step 4:** `node --test tests/realGen.test.js tests/real.test.js tests/realScenes.test.js` → PASS
- [ ] **Step 5:** Commit: `Gerçekçi Video: kendi üretimimiz için senaryo alanları ve istemler`

### Task 3: Üretimin videoya bağlanması

**Files:**
- Modify: `src/realVideo.js`, `src/witnessGen.js` (bellek hatasına `code:'BELLEK'`)
- Test: `tests/realMix.test.js`

**Interfaces:**
- Consumes: Task 1 `makeScenes`, `hold`, `line`; Task 2'nin hepsi; `deps.gen` sahte üretici
- Produces: `POST /api/real` gövdesi `goruntu`; `GET /api/real` → `uretim:{hazir, sinir:URET_MAX, saniye:210}`; `GET /api/real/:id` sahne alanları `uret:{var, uyari}|null`, `isaret`, `oynama`; `GET /api/real/:id/scene/:n?f=`; `POST /api/real/:id/render` ek olarak `cekimler[i].oynama` ve `yenile:[{sahne, istek}]`
- Durum dosyası: `klip-<grup>/uretim.json` = `{ [biçim]: st[] }`; kesilen klibin anahtarı `ur-<klip dosya adı>` (yenilenince kendiliğinden geçersiz)

- [ ] **Step 1: Kırmızı testler** (sahte üretici, sohbet, ses, çizim; `real.test.js` kalıbı)
  - `karışık`: 2 üretim sahneli plan iki dilde → `animate` toplam 2; üretilen sahne `klip.dikey === null`, `uret.var === true`; açıklamada iki dilde de not.
  - `sürdürme`: ikinci sahnenin `animate`'i durdurulur → `yarim` 1 kayıt; sürdürünce ilk sahne yeniden üretilmez, plan sohbeti çağrılmaz.
  - `yedek`: bir sahne üç turda geçemez ya da `drawImage` iki kez hata verir → stok klip seçilir, video `done`; hata `code:'BELLEK'` ise iş `error` olur ve yarım kalır.
  - `yalnız üretim`: stok anahtarı yokken 202; `footage.download` hiç çağrılmaz; üretim kurulu değilken 400.
  - `değiştirme`: `secim klip:'90'` sonra `klip:null` → `animate` sayısı artmaz; tek üretilen sahne stoktayken not yok.
  - `yenile`: `{sahne, istek}` tarifi `recipe` ile yazar ve yalnız o sahneyi üretir; stok sahnede de çalışır (sahne üretime döner); geçersiz sahne 400, 400 harften uzun istek 400.
  - `kilit`: `hold('Tarih Tanığı')` alınmışken üretimli istek 409, yalnız stok isteği 202.
  - `eski kayıt`: `uret` alanı olmayan kayıt yeniden çizilir; başka kullanıcı `scene/0` için 404.
- [ ] **Step 2:** `node --test tests/realMix.test.js` → FAIL
- [ ] **Step 3:** Uygula: `generate(job, v, f)` `gatherClips`'in başında; önce `enrich` (stok panosu `F.sheets`), sonra `makeScenes`, sonra `F.prepare`. `onFail` ilk hatada bir kez yeniden dener. Yedek yalnız `P.sahneler[i][f]` hiç yokken seçilir (kullanıcının "üretime dön" seçimi bozulmaz). `jobView`'a `sahne`, `sahneler`.
- [ ] **Step 4:** `node --test tests/realMix.test.js tests/real.test.js tests/witness.test.js` → PASS
- [ ] **Step 5:** Commit: `Gerçekçi Video: üretilen sahneler, stok yedeği ve kaldığı yerden sürme`

### Task 4: İşaretler ve oynama

**Files:**
- Create: `src/realMarks.js`, `remotion/real/Marks.jsx`, `remotion/real/look.js`
- Modify: `src/realVideo.js`, `remotion/real/RealVideo.jsx`
- Test: `tests/realMarks.test.js`

**Interfaces:**
- Produces: `placeMarks(story, rows:[{i, board}], o) → [{i, yer}]`, `yer = null | {bas:[x,y], son:[x,y], r?} | {yol:[[x,y]…2-8]}` (0-1, klip karesine göre); sonuç `secim.json` → `isaret[klip anahtarı]`
- Produces (`look.js`, saf): `editFilter(renk) → string`, `frameOf(oynama, z) → {scale, ox, oy}`, `rateOf(sure, saniye, hiz) → number`, `ruler(cekimler, i) → {oran, onceki:number[]}|null`
- `RealVideo` props: `cekimler[i].oynama`, `cekimler[i].isaret` (yeri çözülmüş)

- [ ] **Step 1: Kırmızı testler**
  - `ruler`: ölçüler 3, 43, 400 → `i=2` için `oran===1`, `onceki` yaklaşık `[0.0075, 0.1075]`; ölçüsüz sahne `null`.
  - `rateOf(6, 10, 1)` ≥ 0.4 ve ≤ 0.6; `rateOf(12, 5, 0.5) === 0.5`; `frameOf(null, 1.05).scale === 1.05`.
  - `placeMarks`: `[1.4, 0.2]`, `NaN`, tek noktalı yol, `"yok"` → `yer: null`; sohbet hata verirse hepsi `null`, hata fırlamaz.
  - Uç testi: `ok` işaretli stok sahnenin `draw` girdisinde yer vardır; klip değişince yeniden sorulur, aynı klipte sorulmaz.
- [ ] **Step 2:** `node --test tests/realMarks.test.js` → FAIL
- [ ] **Step 3:** Uygula. Pano: klibin gösterilen bölümünün baş, orta, son karesi (`GEN.still`, `GEN.board`). İşaret klibin dönüşümü içinde çizilir ki kamera yaklaşırken kaymasın; ok ve daire 0.5 saniyede çizilir, rota kesikli ve sahne boyunca uzar. Ölçü çizgisi dikeyde yüksekliğin %12'sinde, genişliğin %80'i en büyük ölçü, en az 4 px; önceki ölçüler soluk; sayı dile göre ("400 m"). `eski` renk: sepya, düşük doygunluk, hafif titreme.
- [ ] **Step 4:** `node --test tests/realMarks.test.js tests/real.test.js` → PASS; bir deneme karesi çiz (ok, daire, rota, ölçü, beş renk) ve gözle bak: taşma ve altyazıyla çakışma yok.
- [ ] **Step 5:** Commit: `Gerçekçi Video: ok, daire, rota, ölçü çizgisi ve renk, kadraj, hız ayarı`

### Task 5: Panel, metinler, belgeler

**Files:**
- Modify: `web/src/pages/RealPage.jsx`, `web/src/pages/InkPage.jsx` (`RUNNING`: `resim`, `secim`, `hareket`, `kontrol`), `web/src/i18n/tr.json`, `en.json`, `README.md`

**Interfaces:**
- Consumes: Görev 3 ve 4'ün uçları

- [ ] **Step 1:** Yeni video formu: üç seçenekli "Görüntüler"; altında açıklama ve tahminî dakika (`sinir[sure] × saniye/60 × biçim sayısı`; yalnız üretimde `LIMIT` alt sınırı kadar sahne). Üretim kurulu değilse öteki ikisi kapalı ve nedeni yazılı. Yalnız üretimde anahtar kartı engellemez.
- [ ] **Step 2:** İlerleme: `resim|secim|hareket|kontrol` aşamaları ve "sahne 3/8".
- [ ] **Step 3:** Video sayfası: üretilen sahnenin küçük resmi ve uyarısı; sahne penceresinde "Kendi üretimimize dön", "Yeniden üret" (isteğe bağlı istek), stok sahnede "Bunu kendimiz üretelim"; sahne başına açılır "Oynama" (renk, yakınlık, odak, hız). İngilizce karşılıkları.
- [ ] **Step 4:** `node web/scripts/i18n-check.mjs` → eksik 0; `npm run build` → başarılı; sayfayı puppeteer ile 1280 ve 390 px genişlikte çiz, gözle bak.
- [ ] **Step 5:** README'de Gerçekçi Video bölümünü güncelle. Commit: `Gerçekçi Video: görüntü kaynağı seçimi ve sahne ayarları panelde`

### Task 6: İlk film ve teslim

- [ ] **Step 1:** Gerçek uçlardan üret: konu "İlk oyma kayıktan bugünün dev gemilerine: 3 metreden 400 metreye", 60 sn, `dil:'ikisi'`, dikey, `goruntu:'karisik'`, `uc:true`; `not` alanında doğrulanmış ölçüler: Pesse kayığı MÖ 8000 civarı 3 m; Khufu gemisi MÖ 2500 civarı 43 m; Yunan triremesi MÖ 480 civarı 37 m; Gokstad Viking gemisi 890 civarı 24 m; SS Great Britain 1843 98 m; MSC Irina 2023 400 m. 9 dakikalık dilimler, durdur ve sürdür; belleği izle.
- [ ] **Step 2:** Her sahnenin karelerine ve bitmiş filme bak; bozuk ya da alakasız sahneyi `yenile` ile düzelt.
- [ ] **Step 3:** `npm test` → 0 hata. Defterde "Final review" (kendi incelemem). Birleştir, gönder, paneli yenile, belleği güncelle.
