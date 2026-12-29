# Tarih Tanığı: Neden-Nasıl Hikâyesi ve Kalabalık Kalitesi Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Tarih Tanığı videoları olayın neden ve nasılını anlatsın, kalabalık sahneler tek kişilik sahneler kadar iyi görünsün.

**Architecture:** Yeni `src/witnessStory.js` senaryoyu yürütür: araştırma (olay zinciri) → plan → anlatım cümleleri → mantık denetimi → gerekirse yeniden yazım. `witnessPlan.js` planı zincire bağlar ve iki yeni kadraj tanır. Kalabalık ayarları önce denemeyle ölçülür, sonra kurala yazılır.

**Tech Stack:** Node (CommonJS), Express, React/Vite, `node:test`, Claude Code (`claude -p`, abonelik), stable-diffusion.cpp.

**Spec:** docs/superpowers/specs/2026-12-29-tanik-hikaye-kalabalik-design.md

## Global Constraints

- Ücretli tek şey ElevenLabs sesleridir ve yalnız kullanıcı seçerse kullanılır; kendiliğinden seçilen ses `kaynak: 'edge'` olur.
- Yeni video 60 saniye, 9 sahne. 30 ve 42 saniyelik eski kayıt ve taslaklar açılır, sürer.
- Gerçekçi Video'nun davranışı değişmez.
- Araştırmada Claude'a yalnız `WebSearch` ve `WebFetch` açılır; başka çağrılarda araçlar kapalı kalır.
- Mantık denetimi en çok iki yeniden yazım turu yapar.
- Her panel metni `tr.json` ve `en.json`'a yazılır.

## Review Focus

- Web araştırması yapılamıyor (internet yok, sınır doldu) → araştırmasız zincirle sürer, taslak bunu söyler (Task 2).
- Mantık denetimi yanıt vermiyor → taslak yine kaydedilir, denetlenmediği yazılır (Task 3).
- Anlatım kapalı → sözü eksik diye boşluk sayılmaz, yalnız sahne eksikleri aranır (Task 3).
- Zinciri olmayan eski taslak yeniden yazdırılıyor → zincir o anda araştırılır, süresi değişmez (Task 4).
- Kullanıcı sesi kendisi seçti, sonra taslak yeniden yazıldı → seçtiği ses kalır; kendiliğinden seçilen ses yeni anlatıcıya uyar (Task 4).

## Alanlar

`story.zincir`: `{ arastirildi, halkalar: [{ ne, neden, nasil: {tr,en}, zaman, kesin, kaynak: [url] }] }`. Sahnede `halka` (1'den başlar). `story.anlatici`: `kadin|erkek`. `story.eksik`: `[{ sahne, tur: 'soz'|'sahne', ne: {tr,en} }]`; `story.denetlendi: boolean`.

---

### Task 1: Kalabalık denemesi

**Files:** yalnız geçici klasör; sonuç `docs/superpowers/specs/2026-12-29-tanik-hikaye-kalabalik-design.md` dosyasına "Ölçülenler" başlığıyla yazılır.

- [ ] **Step 1:** Aynı kuşatma üç yoldan (dev özne, kalabalığın içinden, gece saldırısı) 720x1280 ve 1088x1920 çizilir; panolara bakılır.
- [ ] **Step 2:** En iyi resimler `witnessMotion.animate` ile hareketlendirilir; ilk, orta ve son kareleri eski sur sahnesiyle yan yana konur.
- [ ] **Step 3:** Hareket bozuyorsa 480x832 yerine daha büyük kare boyu, daha az kareyle denenir. Bellekten çökerse bırakılır.
- [ ] **Step 4:** Kazanan boy, tarif ve sınırlar belgeye yazılır, işlenir.

### Task 2: Olay zinciri

**Files:** Create `src/witnessStory.js`, `tests/witnessStory.test.js`; Modify `src/script.js` (`claudeCodeChat`)

**Interfaces:**
- Produces: `claudeCodeChat(messages, { tools = '' })`; `researchChain({ konu, not, sure, tur, cevaplar }, { chat, onChild }) → Promise<zincir>`

- [ ] **Step 1: Testler:** 3 halkalı, nedeni boş ya da `kesin: true` olup kaynağı olmayan (araştırma yapıldıysa) yanıt yeniden sorulur; ilk çağrı hata verirse ikinci çağrı `web: false` ile yapılır ve `arastirildi === false`, bütün halkalar `kesin === false` olur; `http` dışı kaynak atılır; konu uygunsuzsa `userMessage` taşıyan hata.
- [ ] **Step 2:** `node --test tests/witnessStory.test.js` → FAIL (modül yok)
- [ ] **Step 3:** Yaz. Halka sayısı 4 ile sahne sayısı arasında. `chat` ikinci değişken olarak `{ web }` alır; gerçek yolda `web` araçları açar, süre sınırı 10 dakika.
- [ ] **Step 4:** Testler → PASS. Gerçek bir araştırma çağrısı bir kez elle denenir.
- [ ] **Step 5:** Commit

### Task 3: Plan zincire bağlanır, mantık denetlenir

**Files:** Modify `src/witnessPlan.js`, `src/witnessStory.js`, `tests/helpers/fixtures.js`; Test `tests/witnessStory.test.js`, `tests/witnessTypes.test.js`

**Interfaces:**
- Consumes: `researchChain`
- Produces: `cleanPlan(o, { sure, tur, zincir })`; `planMessages`/`planWitness` isteğinde `zincir`; `checkStory(story, o) → { eksik }`; `writeStory(req, { chat, onChild, stage, check, anlatim }) → story` (`stage`: `'arastirma'|'plan'|'ses'|'mantik'`)

- [ ] **Step 1: Testler:** zincir verilince atlanan halka hata verir (`/3\. halka/`); zincirsiz plan bugünkü gibi geçer; `writeStory` boşluk `sahne` ise planı, `soz` ise yalnız cümleleri yeniler; iki turdan sonra durur ve kalan boşluk `story.eksik`'te kalır; denetim hata verirse `denetlendi === false`; anlatım kapalıyken `soz` boşluğu yok sayılır; `halk` türünde `anlatici` zorunludur; cümle yazımına halkanın nedeni ve nasılı gider.
- [ ] **Step 2:** FAIL
- [ ] **Step 3:** Yaz. Cümle boyu yeni 6,8 saniyelik sahneye göre: istenen tr 76, en 90; kesin sınır 105. Türü olmayan eski videoda tr 64, en 74 kalır.
- [ ] **Step 4:** PASS
- [ ] **Step 5:** Commit

### Task 4: Uçlar, 60 saniye ve ses

**Files:** Modify `src/witnessVideo.js`, `src/witnessPlan.js` (`SECONDS`), `web/src/pages/InkPage.jsx` (`RUNNING`); Test `tests/witness.test.js`, `tests/witnessDraft.test.js`, `tests/witnessVoice.test.js`

**Interfaces:**
- Consumes: `writeStory`
- Produces: `SECONDS = [60]`; `autoVoices(story) → { tr, en }`; `GET /api/witness/:id` yanıtında `zincir`, `eksik`, `denetlendi`, sahnede `halka`

- [ ] **Step 1: Testler:** `sure: 42` → 400, süresiz istek 9 sahne; anlatıcı kadınsa ve ses seçilmediyse `{ tr: 'emel', en: 'ava' }`, erkekse `{ tr: 'ahmet', en: 'andrew' }`; ElevenLabs sesi seçilebilir ve korunur; taslak yeniden yazılınca kendiliğinden seçilen ses yeni anlatıcıya uyar, elle seçilen kalır; 30 saniyelik zincirsiz eski taslak yeniden yazılabilir ve 5 sahne kalır.
- [ ] **Step 2:** FAIL
- [ ] **Step 3:** Yaz.
- [ ] **Step 4:** `npm test` → PASS
- [ ] **Step 5:** Commit

### Task 5: Yeni kadrajlar

**Files:** Modify `src/witnessPlan.js`, `src/witnessVideo.js` (`propsOf`), `src/witnessGen.js` ya da `src/witnessMotion.js` (yalnız Task 1 boy değişikliği gerektirirse); Test `tests/witnessTypes.test.js`

**Interfaces:**
- Produces: `kadraj`: `yakin|genis|dev|kalabalik`

- [ ] **Step 1: Testler:** iki yeni kadraj plandan geçer ve kendi çerçeve cümlesini alır; `kalabalik` sahnede yazı yüzü örtmez (`propsOf(...).yakin === true`); denetim istemleri dört kadrajı da tanır; bir videoda en çok 3 `genis` olur.
- [ ] **Step 2:** FAIL
- [ ] **Step 3:** Task 1'in ölçümleriyle yaz.
- [ ] **Step 4:** PASS
- [ ] **Step 5:** Commit

### Task 6: Panel

**Files:** Modify `web/src/pages/WitnessPage.jsx`, `web/src/i18n/tr.json`, `web/src/i18n/en.json`, `README.md`

- [ ] **Step 1:** Süre seçimi kalkar. Anlatım baştan açık. Ses için "Anlatıcıya uygun (ücretsiz)" ve "Ben seçeyim"; ikincisinde ElevenLabs sesleri de görünür.
- [ ] **Step 2:** Taslakta her sahnede "Neyi açıklıyor" (halkanın adı, nedeni, nasılı), altta kaynak bağlantıları; `eksik` varsa ya da araştırma/denetim yapılamadıysa uyarı.
- [ ] **Step 3:** `node web/scripts/i18n-check.mjs`, `npm run build`, `npm test` → hatasız; sayfa tarayıcıda iki dilde görülür.
- [ ] **Step 4:** Commit

### Task 7: Gerçek deneme

- [ ] **Step 1:** Fetih konusuyla gerçek taslak yazdırılır; nedeni ve nasılı söylenmeyen sonuç kalmadığı elle okunur.
- [ ] **Step 2:** Taslaktan kalabalık sahneler üretilir, karelerine bakılır; bozuk çıkan kural düzeltilir.
- [ ] **Step 3:** Sunucu yeniden başlatılır, gönderilir, kullanıcıya taslak ve kareler gösterilir.
