# Film Gibi 3B Sahneler Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Gerçekçi Video'nun 3B sahneleri senaryodan çıkan nesnelerle kurulur, deneme karesiyle denetlenir, uymayan sahne gerçek çekime döner.

**Architecture:** Claude senaryoda model kimliği değil nesne araması yazar. `modelArchive.js` arar ve indirir, `realCast.js` seçtirir ve deneme karesiyle denetletir, `realThree.js` + `remotion/real3d` çizer. `realVideo.js` bunları sıraya koyar ve yedeği yönetir.

**Tech Stack:** Node (CommonJS), node:test, Three.js WebGPU + three-gpu-pathtracer, React/Vite. Yeni bağımlılık yok.

**Spec:** docs/superpowers/specs/2026-12-24-film-gibi-3b-sahneler-design.md

## Global Constraints
- Lisans: yalnız CC0 ve CC BY; CC BY için ad, yapan, lisans, Sketchfab adresi açıklamaya eklenir.
- Anahtar: `SKETCHFAB_API_TOKEN`, 32 onaltılık harf, `Authorization: Token <anahtar>`; istemciye ve günlüğe gitmez.
- Sketchfab anahtarı yoksa yalnız Poly Haven; indirme adresi saklanmaz (300 sn ömürlü).
- Model başına en çok 400.000 yüzey ve 120 MB; sahnede 1-4 nesne, toplam 900.000 yüzey.
- Eski `uc: {model, ad, hareket, ortam}` sahneleri çizilebilir kalır. Arayüz metni tr.json + en.json.
- Claude yalnız abonelikle (`claudeCodeChat`), ücretli servis yok.

## Review Focus
1. Sketchfab modeli silinmiş ya da 401/429 → o aday atlanır, video hata vermez (Görev 1, 4).
2. Zip/GLB yerine HTML ya da bozuk dosya iner → `glTF` imzası denetlenir, dosya saklanmaz (Görev 1).
3. Çizim sırasında ekran kartı belleği biter → sahne gerçek çekimle dolar (Görev 5).
4. Kullanıcı deneme karesi sırasında durdurur → iş iptal olur, yedeğe geçip sürmez (Görev 4, 5).
5. Eski video yeniden çizilir ya da öteki biçimi üretilir → tek nesneli sahne çalışır (Görev 2, 5).

## Dosyalar
- Yeni: `src/modelArchive.js`, `src/realCast.js`, `remotion/real3d/layout.js`, `tests/realScenes.test.js`
- Değişen: `src/realPlan.js`, `src/realThree.js`, `remotion/real3d/scene.js`, `src/realVideo.js`, `web/src/pages/RealPage.jsx`, `web/src/features/settings/StockSettings.jsx`, `web/src/i18n/{tr,en}.json`, `tests/real.test.js`, `THIRD_PARTY.md`

### Task 1: Model arşivi
**Files:** Create `src/modelArchive.js`; Test `tests/realScenes.test.js`

**Interfaces — Produces:**
- `SKETCHFAB = { ad: 'Sketchfab', env: 'SKETCHFAB_API_TOKEN', re: /^[a-f0-9]{32}$/ }`
- `find(ara: string, { fetchImpl?, want = 5 }) → Promise<Aday[]>`; `Aday = { model, ad, kapak, kaynak: 'Poly Haven'|'Sketchfab'|'Khronos', kisi, lisans: 'CC0'|'CC BY 4.0', sayfa, yuz }`. Poly Haven `model` = kendi kimliği, Sketchfab = `sf-<uid>`, araç = `araba`.
- `pull(model, { fetchImpl?, signal? }) → Promise<string>` (`3b-varlik` içindeki göreli yol)
- `checkKey(key, { fetchImpl? }) → Promise<void>` (`GET /v3/me`; hata `userMessage` taşır)
- `credit(aday) → string | null`; `keep`, `get`, `store`, `API` buraya taşınır, `realThree.js` kullanır.

- [ ] Test: `find` CC BY-NC'yi, yaş sınırlıyı, 400.000+ yüzeyliyi, 120 MB+ olanı ve glb'si olmayanı eler; anahtarsızken Sketchfab'e istek gitmez; Sketchfab 429 verirse Poly Haven sonuçları yine döner.
- [ ] Test: `find('old pocket watch')` Poly Haven listesinden `vintage_pocket_watch` döndürür; `find('whale')` balina heykelini "statue" istenmedikçe sona koyar.
- [ ] Test: `pull('sf-…')` imzası `glTF` olmayan gövdeyi reddeder ve dosya bırakmaz; yabancı sunucuyu ve `sf-../x` kimliğini reddeder; hata iletisinde anahtar geçmez.
- [ ] Test: `credit` CC0'da null; CC BY'de `3D: "Ad", Kişi, CC BY 4.0, https://sketchfab.com/…`.
- [ ] Çalıştır: `node --test tests/realScenes.test.js` → FAIL. Uygula → PASS. Commit.

### Task 2: Sahne tarifi ve senaryo istemi
**Files:** Modify `src/realPlan.js`, `src/realThree.js` (`cleanScene`); Test `tests/realScenes.test.js`, `tests/real.test.js`

**Interfaces — Produces:**
- `uc = { nesneler: [{ ara, ne, boy, yer, model?, ad?, … Aday }], plan, hareket, ortam }`; `yer`: merkez|sol|sag|arka|on; `plan`: genis|yakin|detay; `boy`: en uzun kenar, metre (0.01-80).
- `cleanScene(u) → uc` (ilk nesne hep `merkez`), `asScene(u) → uc` (eski biçimi çevirir), `UC_MAX = { 30: 2, 45: 3, 60: 4, 90: 5 }` (dışa açılır; Görev 6'da ölçülen süreye göre kesinleşir).
- `planMessages({ …, uc: boolean })`; `modeller` kalkar.

- [ ] Test: 5 nesne, boş `ara` ya da nesnesiz `uc` reddedilir; bilinmeyen plan → `genis`; filmde ikiden çok `ortam` reddedilir; `UC_MAX` aşımı reddedilir.
- [ ] Test: `asScene({ model: 'araba', ad: 'car', hareket: 'yaklas', ortam: 'gece' })` tek merkez nesne verir.
- [ ] Test: istem 3B kapalıyken "3B SAHNELER" içermez; açıkken "ara", "boy", "plan" kurallarını ve "insan, hayvan" yasağını içerir.
- [ ] FAIL → uygula → PASS → commit.

### Task 3: Çok nesneli sahne ve deneme karesi
**Files:** Create `remotion/real3d/layout.js`; Modify `remotion/real3d/scene.js`, `src/realThree.js`; Test `tests/realScenes.test.js`

**Interfaces — Produces:**
- `layout.js` (CommonJS, Three'siz): `place([{ boyut: [x,y,z], boy, yer }]) → { ogeler: [{ olcek, x, z, w, h, d }], hedef: { w, h, d } }`; kahraman en uzun kenarı 1 birim, yan nesneler kahramanın 0,12-2,5 katı arasında, kutular kesişmez.
- `renderStill(uc, jpg, { format, onChild }) → Promise<void>` (yarım boy, 14 örnek, u = 0,5)
- `renderScene(uc, out, …)` aynı imza.

- [ ] Test: `place` dört nesnede kutuları kesiştirmez; sol nesnenin x'i negatif, arkadakinin z'si negatif; 0,05 m saat ile 30 m gemi 2,5 kat sınırına takılır.
- [ ] FAIL → `place` → PASS.
- [ ] `scene.js`: `o.nesneler` dizisini yükler (Draco ve Meshopt çözücülerle), `place` ile dizer; plan kamera uzaklığını, hedefini ve odağı belirler. Işık yönü `ortam`dan türer; aynı ortamdaki sahneler aynı ışığı alır.
- [ ] Doğrulama: gerçek modellerle geniş, yakın ve detay kareleri çizilir ve gözle bakılır. Sis (`FogVolumeNodeMaterial`) aynı karede denenir; süreyi 1,5 kattan çok uzatır ya da gürültü bırakırsa eklenmez.
- [ ] Commit.

### Task 4: Model seçimi ve kalite kapısı
**Files:** Create `src/realCast.js`; Test `tests/realScenes.test.js`

**Interfaces — Consumes:** `find`, `pull`, `renderStill`, `sheets`. **Produces:**
- `castScenes(story, dir, { chat, onChild, check, format, find, pull, still, sheets, onProgress }) → Promise<void>`: `story.cekimler[i].uc`'u seçilmiş modellerle doldurur ya da siler. `check()` iş durduysa hata atar; bu hata yutulmaz.

- [ ] Test: Claude `-1` ve yeni arama verirse ikinci tur aranır; yine yoksa merkez nesnesi olmayan sahnenin `uc`'u silinir, yan nesne ise yalnız kendisi çıkar.
- [ ] Test: deneme karesine "degistir" derse sıradaki aday denenir (en çok 2 deneme), "vazgec" derse `uc` silinir; `pull` ya da `still` hatası da sıradaki adaya geçirir.
- [ ] Test: Claude hiç yanıt vermezse `uc` silinir (denetlenmemiş model videoya girmez); `check` hatası dışarı çıkar.
- [ ] FAIL → uygula → PASS → commit.

### Task 5: Video akışı, anahtar ve arayüz
**Files:** Modify `src/realVideo.js`, `web/src/pages/RealPage.jsx`, `web/src/features/settings/StockSettings.jsx`, `web/src/i18n/{tr,en}.json`; Test `tests/real.test.js`

**Interfaces:** iş durumu `sahne` eklenir; `GET /api/real` `ucSinir: UC_MAX` döndürür; `deps.cast`, `deps.archive` testte sahtelenir; `choose(job, v, formats, only?)`.

- [ ] Test: `renderScene` hata atarsa video biter, sahne gerçek klip alır, `uc` kalkar; durdurma hatası işi iptal eder.
- [ ] Test: CC BY model açıklamada atıfla görünür; eski biçimli kayıt yeniden çizilir.
- [ ] Test: 32 onaltılık anahtar Sketchfab'e kaydolur, yanıtlarda geçmez, yönetici olmayan 403 alır; yalnız Sketchfab anahtarı varken `hazir` false kalır.
- [ ] FAIL → uygula → PASS. `node web/scripts/i18n-check.mjs` ve `npm run build` temiz. Commit.

### Task 6: Uçtan uca doğrulama
- [ ] `npm test` tamamı yeşil.
- [ ] Gerçek Claude ile bir konu: 3B sahneler çizilir, karelere bakılır, kare başına süre ölçülür; `UC_MAX` ve arayüzdeki dakika tahmini buna göre yazılır.
- [ ] `THIRD_PARTY.md` Sketchfab satırları. Paneli yenile, commit, push.
