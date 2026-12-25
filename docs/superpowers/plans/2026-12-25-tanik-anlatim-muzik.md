# Tarih Tanığı: Sesli Anlatım ve Müzik Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Tarih Tanığı videosunda sesli anlatım ve arka plan müziği ayrı ayrı açılıp kapatılabilsin; hazır videoda da, görüntü yeniden üretilmeden.

**Architecture:** Cümleler plandan ayrı bir Claude çağrısıyla yazılır (yeni ve eski video aynı yolu kullanır). Yeni `src/witnessVoice.js` her cümleyi 6 saniyelik sahneye sığdırarak okutur; `witnessSound.js` ortam sesi, müzik ve konuşmayı karıştırır. Karışım ayrı süreçte yapılır ki panel takılmasın.

**Tech Stack:** Node 18+, Express, React/Vite, `node:test`, paketteki ffmpeg (`atempo`), mevcut ses altyapısı (Edge / ElevenLabs).

**Spec:** docs/superpowers/specs/2026-12-25-tanik-anlatim-muzik-design.md

## Global Constraints

- Yeni videoda iki anahtar da kapalı; alanı olmayan eski video kapalı sayılır ve bugünkü sesi aynen verir.
- Varsayılan ses kaynağı ücretsiz (`edge`); ElevenLabs yalnız kullanıcı seçerse.
- Ses, müzik ya da cümle değişikliği resim ve klip ürettirmez.
- Sahne süresi klibin süresidir; cümle yarıda kesilmez.
- Ortam sesi her durumda kalır; altyazı yok.
- Her panel metni `tr.json` ve `en.json`'a yazılır.

## Alanlar

`story.anlatim: boolean`, `story.muzik: boolean`, `story.sesler: { tr, en }` (ses kimliği), `story.sahneler[i].metin: { tr, en }` (yoksa: henüz yazılmadı; `''`: o sahnede konuşma yok).

## Review Focus

- Anlatım açık, bir sahnenin cümlesi boş bırakılmış → o sahne sessiz geçer, iş hata vermez (Task 1, 2).
- Kullanıcı sığmayacak uzunlukta cümle yazmış → kısaltılır; Claude yanıt vermezse hangi sahnenin uzun olduğu söylenir (Task 2).
- ElevenLabs hakkı yetmiyor → hazır video silinmeden, hiçbir şey üretilmeden anlaşılır hata (Task 4).
- Yalnız Türkçe cümle ya da ses değişti → İngilizce video yeniden birleştirilmez (Task 4).
- Seslendirme ortasında durdurma → iş durur, sonra "Devam et" ile sürer (Task 4).

---

### Task 1: Anlatım cümleleri

**Files:** Modify `src/witnessPlan.js`, `src/inkVoices.js`; Test `tests/witnessVoice.test.js`

**Interfaces — Produces:**
- `LINE_MAX: number` (panel ve denetim sınırı; ölçülen okuma hızından seçilir)
- `withTexts(story, list)` artık `list[i].metin`'i de alır; `metin` gönderilmezse alan eklenmez
- `writeLines(story, o) → Promise<Array<{ tr, en }>>`, `shortenLine(story, i, dil, max, o) → Promise<string>`
- `castOf` içinde `gorunum: 'tanik'`: ağır belgesel okuması (hız × 0.93, perde × 0.97, duygu yok)

- [ ] Testler: `writeLines` eksik dilde ya da `LINE_MAX` aşımında yeniden sorar; `withTexts` boş `metin`'i kabul eder, uzunu "N. sahne anlatım" diyerek geri çevirir, `metin` gönderilmeyen sahnede alan oluşturmaz; `shortenLine` `max`'ı aşan yanıtı kabul etmez.
- [ ] `node --test tests/witnessVoice.test.js` → FAIL; uygula; → PASS; commit.

### Task 2: Cümleyi sahneye sığdırma

**Files:** Create `src/witnessVoice.js`; Modify `scripts/ink-render.js` (`pcm`, `speed` dışa açılır); Test `tests/witnessVoice.test.js`

**Interfaces — Produces:**
- `START = 0.45`, `room(sure, last) → sn` (sonda 0.3 sn, son sahnede 0.7 sn boşluk)
- `spoken(story, dil)` → `castOf` ve `checkVoice`'un beklediği `{ gorunum: 'tanik', dil, ses, anlatim, cekimler: [{ metin }] }` (boş cümleler dışarıda)
- `speakLines(story, dil, sureler, { say, shorten, stretch, check, onScene }) → Promise<Array<Float32Array | null>>`; kısaltılan cümleyi `story.sahneler[i].metin[dil]`'e yazar

Kural: süre `room × 1.08`'i aşarsa cümle bir kez kısalttırılıp yeniden okunur; kalan taşma en çok ×1.3 tempo ile (perde değişmeden) kapanır; yine sığmazsa `userMessage` sahne numarasını söyler.

- [ ] Testler (sahte `say`): sığan cümle aynen kalır; %5 taşan yalnız hızlanır; çok taşan kısalır ve hikâyeye yazılır; boş cümle `null`; kısaltma da yetmezse hata "3. sahne" içerir; her sonuç `room`'dan kısa.
- [ ] FAIL → uygula → PASS → commit.

### Task 3: Karışım ve müzik

**Files:** Modify `src/witnessSound.js`; Create `scripts/witness-sound.js`; Test `tests/witnessVoice.test.js`

**Interfaces — Produces:**
- `score(scenes, seed) → [L, R]` (mevcut `mix`, `style: 'sinema'`, `ton: 'sakin'`, `bed: 'yok'`)
- `mixScenes(scenes, sample, { lines, music } = {})`; seçeneksiz çağrı bugünkü çıktıyı bit bit verir
- `makeSound(scenes, out, { lines, seed })`; `makeSoundApart(scenes, out, { lines, seed, onChild })` aynı işi ayrı süreçte yapar

- [ ] Testler: seçeneksiz çıktı eskisiyle aynı; müzik sessiz sahneyi duyulur yapar; konuşma sırasında müzik+ortam en az 4 dB kısılır; tepe < 0.98; sahne `START`'ından önce konuşma yok; `makeSoundApart` çalışan bir wav yazar.
- [ ] FAIL → uygula → PASS → commit.

### Task 4: İş akışı ve uçlar

**Files:** Modify `src/witnessVideo.js`; Test `tests/witnessVoice.test.js`

- `POST /api/witness`: `anlatim`, `muzik` (yalnız `true` açar), `sesler`. `POST /:id/render`: aynı alanlar isteğe bağlı, `sahneler[].metin`. Bilinmeyen ses → 400.
- `GET /api/witness` → `voices`; `GET /:id` → `anlatim`, `muzik`, `sesler`, `voices`, `sinir.metin`, `sahneler[].metin`.
- Yeni aşama `ses`. Cümle yazımı ve hak denetimi, yeni videoda görüntüden önce; hazır videoda eski videolar geçersiz sayılmadan önce yapılır.
- Bir dilin videosu şu değişince yenilenir: yazıları, `muzik`, `anlatim`, (anlatım açıksa) o dilin sesi ya da cümleleri.
- Anlatım kapalıyken bütün diller tek karışımı kullanır; açıkken dil başına karışım.

- [ ] Testler: varsayılan kapalı; eski kayıt kapalı okunur; hazır videoda müzik açmak `drawImage`/`animate` çağırmaz ve iki dili yeniler; yalnız `metin.tr` değişince yalnız tr yenilenir; kota hatasında `videolar` aynen kalır; seslendirmede durdurma sonrası devam.
- [ ] FAIL → uygula → PASS (`tests/witness.test.js` de) → commit.

### Task 5: Panel

**Files:** Modify `web/src/pages/WitnessPage.jsx`, `web/src/i18n/tr.json`, `web/src/i18n/en.json`

- Oluşturma formu ve video sayfası: `Narration`, `SourcePicker`, `VoicePicker` (InkPage) ve müzik `Switch`'i. Anlatım açıklaması Tarih Tanığı'na özel metin alır (ekranda cümle gösterilmiyor).
- Video sayfasında anlatım açıkken her sahnenin altında seçili dilin cümlesi; henüz yazılmadıysa "kaydedince yazılır" notu.
- "Konuşmasız" diyen açıklama metinleri güncellenir.

- [ ] `node web/scripts/i18n-check.mjs` ve `npm run build` temiz; tarayıcıda iki sayfa ve iki dil görülür; commit.

### Task 6: Gerçek videoda doğrulama

- [ ] Hazır bir videonun kopyasında anlatım + müzik ile gerçek birleştirme (Edge); süre, ses düzeyi, kısma ve sığma ölçülür; dosya dinlenebilir yere konur.
- [ ] `npm test`, README'de ilgili satır, sunucu yeniden başlatma, push.
