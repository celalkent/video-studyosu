# Marka Stüdyosu Çeşitlilik Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Marka videoları tür, görünüm, açılış ve yerleşim bakımından birbirinden farklı çıksın, siteyi daha yakından göstersin.

**Architecture:** Ortak veri `remotion/brand/looks.js` (CommonJS; sunucu ve çizim birlikte okur). Seçimi `src/brandChoice.js` yapar ve senaryoya yazar (`tur`, `tarz`, çekim başına `duzen`); çizim yalnız bu alanları uygular. Görünüm farkları `kit.jsx` ve `backdrops.jsx` içindeki ortak parçalardadır, sahneler görünümden habersizdir.

**Tech Stack:** Node (CommonJS), Remotion 4, React, node:test, puppeteer-core.

**Spec:** docs/superpowers/specs/2026-12-26-marka-cesitlilik-design.md

## Global Constraints
- `story.gorunum` doludur (`'marka'`, ses betiği okur); yeni görünüm alanının adı `tarz`dır.
- `tur`: `tanitim | dert | nasil | ozellik | sss`; `tarz`: `enerjik | sade | sinematik | afis`. Alan yoksa `tanitim` ve `enerjik`, `duzen` yoksa 0.
- `enerjik` + `duzen: 0` bugünkü görüntüyü aynen verir.
- Panel metinleri tr.json ve en.json'da birlikte; sayı/alıntı denetimi yeni alanlarda da geçerli.
- Her hareket kare numarasından hesaplanır (rastgelelik yok).

## Review Focus
- Eski kayıt (`tur`, `tarz`, `duzen` yok) açılır, çevrilir, yeniden çizilir → Görev 2 ve 4 testi.
- Sitede kart bulunamadı ya da telefon görünümü yok → `yakin`/`mobil` ne açılışta istenir ne istemde listelenir → Görev 1 ve 2 testi.
- Yeni alanlarda (önce/sonra, soru/cevap, karşılaştırma) uydurma sayı → geri çevrilir → Görev 2 testi.
- Afiş'te Türkçe büyük harf (i → İ), İngilizcede I → Görev 5 testi.
- Uzun tek sözcük, dört maddeli kart ve en uzun soru/cevap dikeyde taşmaz → Görev 6 kare denetimi.

---

### Task 1: Seçim (`src/brandChoice.js`, `remotion/brand/looks.js`)
**Files:** Create ikisi; Test `tests/brandChoice.test.js`.
**Interfaces — Produces:**
- `looks.js`: `TARZLAR: string[]`, `LOOKS: {[tarz]: {bas, govde, buyuk, muzik, gecis: string[], ...}}`, `DUZEN: {[tip]: number}`.
- `brandChoice.js`: `TURLER: {[tur]: {ilk: string[], sart: {[tip]: number}, ekran, soru, d}}`, `usable(tip, site): boolean`, `pickLook(host, gecmis): tarz`, `pickOpening(tur, site, gecmis): tip`, `withLayouts(cekimler, gecmis): cekimler`. `gecmis`: aynı sitenin hikâyeleri, yeniden eskiye.

- [ ] Test: geçmiş yoksa `pickLook` host'a göre sabit, geçerli bir tarz; geçmişte `tarz`'sız kayıt `enerjik` sayılır; `[sade, enerjik]` geçmişinde ikisi de seçilmez; dördü de kullanıldıysa en eskisi seçilir.
- [ ] Test: `pickOpening('tanitim', site, [])` → `kanca`; `kanca` kullanıldıysa sıradaki; `nasil` için kart ve telefon yoksa `kanca`.
- [ ] Test: `withLayouts` aynı tipin iki sahnesine farklı düzen verir, önceki videonun düzenini tekrarlamaz, her düzen `DUZEN[tip]`'ten küçüktür.
- [ ] Çalıştır, başarısız olduğunu gör → yaz → geç → commit.

### Task 2: Senaryo (`src/brandPlan.js`)
**Interfaces — Consumes:** Task 1. **Produces:** `cleanPlan(o, site, {sure, dil, not, konu, ozellik, tur, tarz, ilk}, {strict})` hikâyeye `tur`, `tarz`, çekime `duzen` yazar; `planMessages(site, {…, tur, ilk, eskiler: string[]})`; `soundOf` müziği `LOOKS[tarz].muzik`'ten alır.
Yeni `SCENES`: `yakin` (ust 26, baslik 42*; sayfa, bolum, parca), `oncesonra` (ust 26, baslik 42, once 60*, sonra 60*), `bildirim` (ust 26, baslik 42*; 1-3 madde, simgeli), `soru` (soru 70*, cevap 110*), `karsilastirma` (ust 26, baslik 42*; 2-4 madde: baslik 26*, eski 34*, yeni 34*).

- [ ] Test: beş yeni sahne temizlenir; her birinde sitede olmayan sayı geri çevrilir; olmayan `parca` geri çevrilir.
- [ ] Test: tür kuralları — `sss` üç `soru` ister, `dert` `oncesonra` ya da `karsilastirma` ister, `nasil` `adimlar` ister; `ilk` verilince ilk çekim o olmalı.
- [ ] Test: istem yalnız kullanılabilir sahneleri listeler, `eskiler`i içerir; tür yönergesi görünür. Eski hikâye çevrilir; yeni alanlar çeviride korunur.
- [ ] Yaz → geç → commit.

### Task 3: Kartların toplanması (`src/brandSite.js`)
**Produces:** `bolumler[i].parcalar: [{baslik, w, h, dosya}]` (sayfa başına en çok 8, 2,5 kat net görüntü).
- [ ] Test: deneme sayfasındaki üç kart başlığıyla toplanır, dosyaları yazılır; kartsız sayfada liste boştur.
- [ ] Yaz → geç → gerçek siteyle dene → commit. Bölüm eşleşmesini (dar görünümde yanlış bölüm) aynı veride denetle.

### Task 4: Uçlar (`src/brandVideo.js`)
**Produces:** `POST /api/brand` `tur`, `tarz` (`otomatik` ya da ad) alır; `POST /:id/render` `tarz` alır; özet ve ayrıntı `tur`, `tarz` döndürür; `GET /api/brand` `tarzlar`, `turler` döndürür.
- [ ] Test: geçersiz tür/görünüm 400; `ozellik` türü özellik metni ister; aynı siteye ikinci video farklı görünümle çıkar; yeniden çizimde görünüm değişir, sahneler aynı kalır; iki dil aynı görünümdedir.
- [ ] Yaz → geç → commit.

### Task 5: Görünümler ve yerleşimler (`remotion/brand/`)
**Files:** Create `kit.jsx`, `backdrops.jsx`, `scenes.jsx`, `scenesNew.jsx`; Modify `BrandVideo.jsx`, `motion.jsx`; yazı tipleri `remotion/public/fonts/`, `THIRD_PARTY.md`.
- [ ] Test: her `SCENES` tipi çizilir; `LOOKS` yazı tipi dosyaları vardır; `upper('istanbul','tr')` → `İSTANBUL`, `upper('in','en')` → `IN`.
- [ ] Önce bugünkü kareleri sakla; ayırma sonrasında `enerjik`/düzen 0 karelerinin aynı olduğunu karşılaştır.
- [ ] Yaz → geç → commit.

### Task 6: Kare denetimi (`scripts/brand-preview.js`)
**Produces:** `node scripts/brand-preview.js <site klasörü> <çıktı>`: her sahne × düzen × görünüm × biçim için bir kare ve toplu görüntü.
- [ ] Toplu görüntülere bak; taşma, okunmazlık, çakışma düzelt; commit.

### Task 7: Müzik (`remotion/ink/sound.js`)
- [ ] Test: `sade` ve `afis` müzikleri ses üretir, tepe < 0.99, `marka`dan farklıdır → yaz → commit.

### Task 8: Panel (`web/src/pages/BrandPage.jsx`, i18n, önizleme görselleri, README)
- [ ] Tür ve görünüm seçici, ayrıntıda görünüm değiştirme, yeni sahne adları; `npm run build`; tarayıcıda dene; `npm test`; gerçek siteyle uçtan uca bir video; commit ve push.

### Task 9: SEO ve izletme kuralları, BÜTÜN video türlerinde (marka, mürekkep, piksel, gerçekçi, tanık, normal)
**Produces:** `createPackage({…, marka: {ad, host}})` → ayrıca `titles: string[3]`, `cover`, `comment`; `v.yayin` kaydı; `POST /api/brand/:id/publish`, `GET /api/brand/:id/publish?format=txt`.
- [ ] Test: marka paketi alanları denetlenir, marka adı serbesttir, adres açıklamaya kodla eklenir; paket hatası videoyu bozmaz; başka kullanıcı 404; eski genel paket aynı kalır.
- [ ] Test: 9 kelimeden uzun ya da marka adıyla/selamla başlayan ilk cümle geri çevrilir (yalnız Claude'dan gelen planda).
- [ ] Yaz → geç → commit.
