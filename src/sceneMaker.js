// Kendi ürettiğimiz sahneler: resim (iki aday, Claude seçer) → hareket → Claude denetimi. Tarih Tanığı ve Gerçekçi Video ortak kullanır.
// Biten her parça keep() ile kaydedilir; aynı çağrı yeniden yapılınca yalnız eksikler üretilir.
//   scenes: [{ resim, hareket } | null] (null atlanır; düzeltilmiş tarif buraya yazılır), prompt(i, 'resim' | 'hareket') → üretime giden metin
//   st[i]: { resim, klip, sure, bakildi, deneme, uyari, kotu (üç turda da geçemedi), donuk (sağlam ama hareketsiz; filmde yaklaşma eklenir), vazgec (onFail ile bırakıldı) }
//   pick(rows: [{ i, n }], resimler) → [{ i, k, resim }], inspect(sıralar, resimler) → [{ i, ok, neden, hareket, donuk? }]
//   more(i) → harekete eklenecek alanlar (devam, tempo)
//   ask: kötü sahneye kullanıcı karar verir. Kötü resim hareketlendirilmez, denetim yapılamazsa iş durur; onaylanan sahnenin "kotu" işareti silinip aynı çağrı yinelenir
//   onFail(i, hata) → true: sahneden vazgeçilir, ötekiler sürer. Verilmezse hata yukarı çıkar.
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const CANDIDATES = 2, ROUNDS = 3, BATCH = 4, NO_CHECK = 'Sahneler denetlenemedi (Claude yanıt vermedi ya da kullanım sınırı doldu). Biraz sonra "Devam et" düğmesine basın; hazır sahneler korunur.', rm = (p) => { try { fs.rmSync(p, { recursive: true, force: true }); } catch { /* kullanımda olabilir */ } }, newSeed = () => crypto.randomInt(1, 2 ** 31 - 1);

async function makeScenes({ scenes: S, st, dir, format: f, G, prompt, pick, inspect, keep, check, child, stage, each, browser, onFail, tag, ask = false, more = () => ({}) }) {
  const yatay = f === 'yatay', p = (n) => path.join(dir, n), has = (n) => !!n && fs.existsSync(p(n)), live = () => S.map((_, i) => i).filter((i) => S[i] && !st[i].vazgec); fs.mkdirSync(dir, { recursive: true });
  const tried = (work) => async (it, part) => { if (st[it.i].vazgec) return; try { await work(it, part); } catch (e) { check(); if (!onFail?.(it.i, e)) throw e; st[it.i] = { vazgec: true, uyari: 'Sahne üretilemedi' }; keep(); } };
  // 1) resim: sahne başına iki aday, Claude seçer; hiçbiri olmazsa düzeltilmiş tarifle yeniden
  let todo = live().filter((i) => !has(st[i].resim));
  for (let tur = 0; todo.length; tur++) {
    const cand = new Map(todo.map((i) => [i, []])), key = crypto.randomBytes(3).toString('hex'), next = [], tmp = [];
    try {
      await each('resim', todo.flatMap((i) => Array.from({ length: CANDIDATES }, (_, k) => ({ i, k }))), S.length, tried(async ({ i, k }) => { const n = `r${i}-${f}-${key}${k}.png`; await G.drawImage({ prompt: prompt(i, 'resim'), format: f, seed: newSeed(), out: p(n) }, { onChild: child }); cand.get(i).push(n); }));
      stage('secim'); todo = todo.filter((i) => !st[i].vazgec);
      for (let b = 0; b < todo.length; b += BATCH) {
        const ids = todo.slice(b, b + BATCH), images = []; for (const i of ids) { const J = cand.get(i).map((n) => { const j = p(`${n}.jpg`); tmp.push(j); return G.still(p(n), j); }), pano = p(`pano-${i}.jpg`); tmp.push(pano); images.push(await G.board(J, pano, { yatay, ...browser })); check(); }
        let picks; try { picks = await pick(ids.map((i) => ({ i, n: cand.get(i).length })), images); } catch (e) { check(); if (ask) throw Object.assign(e, { userMessage: NO_CHECK }); console.warn(`[${tag}] resim seçimi: ${e.message}`); picks = ids.map((i) => ({ i, k: 0, uyari: 'Resim denetlenemedi' })); } check();
        for (const x of picks) { if (x.k < 0 && tur < ROUNDS - 1) { S[x.i].resim = x.resim; next.push(x.i); } else st[x.i] = { resim: cand.get(x.i)[Math.max(0, x.k)], ...(x.k < 0 ? { kotu: true } : {}), ...(x.uyari || x.k < 0 ? { uyari: x.uyari || 'Resimde döneme uymayan bir ayrıntı kalmış olabilir' } : {}) }; }
        keep(); stage('secim', Math.round(((b + ids.length) / todo.length) * 100));
      }
    } finally { tmp.forEach(rm); for (const [i, L] of cand) for (const n of L) if (st[i].resim !== n) rm(p(n)); } todo = next;
  }
  // 2) hareket: klip bozulmuşsa Claude'un düzelttiği tarifle yeniden; son denemede de düzelmezse sahne işaretlenir
  todo = live().filter((i) => (!has(st[i].klip) || !st[i].bakildi) && !(ask && st[i].kotu));
  while (todo.length) { // deneme sayısı kayıttadır: durdurulup sürdürülen iş baştan saymaz
    await each('hareket', todo.filter((i) => !has(st[i].klip)).map((i) => ({ i })), S.length, tried(async ({ i }, onPart) => { const n = `k${i}-${f}-${crypto.randomBytes(3).toString('hex')}.mp4`, r = await G.animate({ image: p(st[i].resim), prompt: prompt(i, 'hareket'), ...more(i), format: f, seed: newSeed(), out: p(n) }, { onChild: child, onPart }); Object.assign(st[i], { klip: n, sure: r.sure, bakildi: false, ...(r.model ? { model: r.model } : {}) }); keep(); }));
    stage('kontrol'); todo = todo.filter((i) => !st[i].vazgec); const next = [], tmp = [];
    try {
      for (let b = 0; b < todo.length; b += BATCH) {
        const ids = todo.slice(b, b + BATCH), images = []; for (const i of ids) { const first = p(`ilk-${i}.jpg`), pano = p(`pano-${i}.jpg`), L = [G.still(p(st[i].resim), first), ...G.clipStills(p(st[i].klip), st[i].sure, p(`kare-${i}`))]; tmp.push(...L, pano); images.push(await G.board(L, pano, { yatay, ...browser })); check(); }
        let R; try { R = await inspect(ids, images); } catch (e) { check(); if (ask) throw Object.assign(e, { userMessage: NO_CHECK }); console.warn(`[${tag}] klip denetimi: ${e.message}`); R = ids.map((i) => ({ i, ok: false, neden: 'Klip denetlenemedi', son: true })); } check();
        for (const x of R) { const s = st[x.i]; if (x.ok || (x.donuk && s.deneme)) { s.bakildi = true; if (!x.ok) s.donuk = true; } else if (!x.son && (s.deneme || 0) < ROUNDS - 1) { console.log(`[${tag}] ${x.i + 1}. sahnenin klibi yenileniyor: ${x.neden}`); s.deneme = (s.deneme || 0) + 1; rm(p(s.klip)); delete s.klip; S[x.i].hareket = x.hareket; if (x.devam) S[x.i].devam = x.devam; next.push(x.i); } else { s.bakildi = true; s.uyari = x.neden || 'Hareket sırasında bozulma olabilir'; if (!x.son) s.kotu = true; } }
        keep(); stage('kontrol', Math.round(((b + ids.length) / todo.length) * 100));
      }
    } finally { tmp.forEach(rm); } todo = next;
  }
  return st;
}
// Bir adımı sahne sahne yürütür; ölçülen süreden kalan süreyi tahmin eder. work(it, part): part(0-1) o sahnenin ne kadarının bittiğini söyler
const stepper = (stage, check) => async (status, items, total, work) => { const t = Date.now(); for (const [k, it] of items.entries()) { const at = (u) => stage(status, Math.round(((k + u) / items.length) * 100), { sahne: it.i + 1, sahneler: total, kalan: k + u ? Math.round(((Date.now() - t) / (k + u)) * (items.length - k - u) / 1000) : null }); check(); at(0); await work(it, at); check(); } };
module.exports = { makeScenes, stepper, CANDIDATES, ROUNDS };
