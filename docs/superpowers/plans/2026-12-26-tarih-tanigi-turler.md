# Tarih Tanığı: Türler ve Yeni Hareket Modeli Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Tarih Tanığı'nda beş video türü, konuya özel sorular, onaylı taslak, yeni hareket modeli ve sıkı denetim.

**Architecture:** Yeni `src/witnessMotion.js` iki parçalı Wan2.2 A14B hareketi, büyütme ve ara kareyi yapar; `witnessGen.js`'in imzalarını taşıdığı için `witnessVideo.js` onu üstüne bindirir. Türler `src/witnessTypes.js`'te veridir. `sceneMaker.js` yalnız seçenek alır (`ask`, `more`); seçenek verilmezse Gerçekçi Video bugünkü gibi çalışır.

**Tech Stack:** Node (CommonJS), Express, Remotion 4, React/Vite, `node:test`, stable-diffusion.cpp, realesrgan-ncnn-vulkan, rife-ncnn-vulkan.

**Spec:** docs/superpowers/specs/2026-12-26-tarih-tanigi-turler-design.md

## Global Constraints

- Gerçekçi Video'nun davranışı ve `witnessGen.animate` değişmez.
- Ücretli servis yok. Aynı anda tek ekran kartı işi.
- Hareket: 41 kare x 2, 480x832 / 832x480, cfg 1.0, 4 adım, sigmas `1.0,0.9375,0.8333,0.625,0.0`, `--moe-boundary 0.9`, euler, 16 fps, `--disable-prefetch --max-vram 5`.
- Önce x4 büyütme (81 kare), sonra ara kare; tempo 0.75 → 163 kare, doruk 0.9 → 136 kare; 24 fps. RIFE işlemcide çalıştırılmaz.
- Onaylanmamış taslakta üretim başlamaz. Eski kayıtlar açılır ve sürer.
- Her panel metni `tr.json` ve `en.json`'a yazılır.

## Alanlar

`story.tur`, `story.sabit` (İngilizce; halk/gun/yer için zorunlu: kişi ya da bakış noktası), sahnede `goster {tr,en}`, `neden {tr,en}`, `devam` (hareketin ikinci yarısı), `bitis` (`kameraya|diger`), `sabit: boolean`, `doruk: boolean`. Kayıtta `taslak: true`, `cevaplar`, `sure` (gerçek toplam). Sahne durumunda `kotu` (kullanıcıya sorulacak), `model` (yeni klip; yapay yaklaşma eklenmez).
Sahne sayısı 6,8 saniyeye göre: 30 → 5, 42 → 6, 60 → 9.

## Review Focus

- Onaysız taslağa doğrudan `/render` çağrısı → 409, hiçbir şey üretilmez (Task 4).
- Claude denetim sırasında yanıt vermiyor → iş durur ve "Devam et" der; denetlenmemiş sahne videoya girmez, klip silinmez (Task 3).
- Resim üç turda geçmedi → 15 dakikalık hareket boşa üretilmeden kullanıcıya sorulur (Task 3, 4).
- Yeni alanları olmayan eski video → açılır, sahnesi yenilenir (Task 4).
- Ara kare ya da büyütme eksik kare üretti → klip hata verir, bozuk video yazılmaz (Task 1).

---

### Task 1: Hareket, büyütme, kurulum
**Files:** Create `src/witnessMotion.js`, `tests/witnessMotion.test.js`; Modify `src/witnessGen.js` (`run`, `EXE`, `M` dışa verilir; `board` `cols` alır), `scripts/setup-resim.js` (dosyalar + `module.exports = { FILES, ZIPS }`)
**Interfaces — Produces:** `animate({ image, prompt, devam, tempo, format, seed, out }, { onChild, onPart }) → { sure, model }`, `status()`, `frameCount(kare, tempo)`, `partArgs(...)`, `drawImage`, `clipStills` (8 kare), `board` (5 sütun), `NEEDS`, `TOOLS`
- [ ] Testler: `frameCount(81, 0.75) === 163`, `frameCount(81, 0.9) === 136`; `partArgs` bütün sabit ayarları içerir; sahte araçlarla `animate` B'yi A'nın son karesinden ve `devam` tarifiyle başlatır, `sure === 6.79`; eksik kare → hata ve `out` yok; ara klasör her durumda silinir; `NEEDS` ve `TOOLS` kurulum listesinde
- [ ] Kırmızı → kod → yeşil → commit

### Task 2: Türler, sorular, taslak
**Files:** Create `src/witnessTypes.js`; Modify `src/witnessPlan.js`; Test `tests/witnessTypes.test.js`, `tests/witness.test.js`, `tests/witnessVoice.test.js`
**Interfaces — Produces:** `TYPES: { [tur]: { kural, anlatim?, sabit?, hep?, doruk?, soz? } }`, `tempoOf(story, i)`, `cleanPlan(o, { sure, tur })`, `planWitness({ konu, not, sure, tur, cevaplar, onceki, istek }, o)`, `askQuestions({ konu, not, sure, tur, dil }, o) → [{ soru, secenekler }]`, `framed(s, key, sabit)`
- [ ] Testler: her tür istemde kendi kuralını taşır; olay türünde tek doruk; yer türünde yıllar farklı ve bütün sahneler sabit; kameraya bakış en çok n/3; "cannonball/explosion" içeren tarif geri çevrilir; 3-5 soru, 2-4 seçenek; yeniden yazma eski taslağı ve isteği içerir
- [ ] Kırmızı → kod → yeşil → commit

### Task 3: Üretim döngüsünde "sor"
**Files:** Modify `src/sceneMaker.js`; Test `tests/sceneMaker.test.js`
**Interfaces — Produces:** `makeScenes({ …, ask, more })`; `more(i) → { devam, tempo }` animate'e eklenir; `ask`: kötü resim hareketlendirilmez, denetim hatası işi durdurur; `stepper` işe `(it, part)` verir
- [ ] Testler: yukarıdaki üç davranış; seçenek yokken eski testler aynen geçer
- [ ] Kırmızı → kod → yeşil → commit

### Task 4: Uçlar ve birleştirme
**Files:** Modify `src/witnessVideo.js`, `remotion/witness/WitnessVideo.jsx`, `src/witnessVoice.js` (metin); Test `tests/witnessDraft.test.js` ve var olanlar
**Interfaces — Produces:** `POST /api/witness/sorular`, `POST /api/witness` (tur, cevaplar → taslak), `POST /:id/taslak {istek}`, `POST /:id/onay {sahneler, anlatim, muzik, sesler}`, `/render {kabul: [i]}`, `GET /:id/clip/:n`; `job.hazir`
- [ ] Testler: taslakta resim üretilmez; onaysız render 409; onay üretir; kötü sahne birleştirmeyi durdurur, kabul edilince birleşir; eski kayıt açılır; halk türünde anlatım açık ve "temsilî" notu var
- [ ] Kırmızı → kod → yeşil → commit

### Task 5: Sayfa
**Files:** Modify `web/src/pages/WitnessPage.jsx`, `web/src/pages/InkPage.jsx` (`job.hazir` bildirimi), `web/src/i18n/{tr,en}.json`
- [ ] Tür kartları → sorular → taslak → onay; sorulan sahneler; `npm test`, `npm run build`, tarayıcıda her ekrana bakılır; commit

### Task 6: Gerçek üretim
- [ ] 5 sahnelik gerçek video üretilir; bütün sahnelerin karelerine ve ses düzeyine bakılır; Gerçekçi Video testleri geçer
