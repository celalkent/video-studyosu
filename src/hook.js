// İzletme kuralları: ilk cümle kısa olur, selamla ya da marka adıyla başlamaz; açılıştaki merak sona yakın çözülür.
// Kısa videoda izleyici ilk üç saniyede kalır ya da gider; bütün video türleri bu kuralı kullanır.
const MAX_WORDS = 9;
const GREETING = /^(merhaba(lar)?|selam(lar)?|hoş ?geldin(iz)?|günaydın|iyi (günler|akşamlar|geceler)|bu videoda|bugün sizlere|hello|hi|welcome|good (morning|evening|afternoon)|in this video)(?![\p{L}])/u;
const low = (s) => String(s || '').normalize('NFC').toLocaleLowerCase('tr').trim();

function checkHook(text, { ad = '' } = {}) {
  const first = String(text || '').trim().replace(/^["“”'‘’«\s]+/, '').split(/(?<=[.!?…])\s+/)[0], n = first.split(/\s+/).filter(Boolean).length, l = low(first), en = first.toLowerCase(), b = low(ad);
  if (n > MAX_WORDS) throw new Error(`ilk cümle ${n} kelime; en çok ${MAX_WORDS} kelime olmalı`);
  if (GREETING.test(l) || GREETING.test(en)) throw new Error('ilk cümle selamlama ya da tanıtım kalıbıyla başlamamalı; doğrudan merak uyandıran sözle gir');
  if (b && l.startsWith(b) && !/^\p{L}/u.test(l.slice(b.length))) throw new Error('ilk cümle marka adıyla başlamamalı; izleyicinin derdi ya da merakıyla gir');
}

// sessiz: anlatımı olmayan video (piksel, tanık sahneleri); yalnız kurgu kuralları eklenir
function withWatch(messages, { marka = false, sessiz = false } = {}) {
  const rules = ['', '', 'İZLETME (bütün öteki kurallarla birlikte uygula)', ...(sessiz ? [] : [`- "metin" ya da anlatımın ilk cümlesi en çok ${MAX_WORDS} kelime; selamla, "bu videoda" kalıbıyla${marka ? ' ya da marka adıyla' : ''} başlamaz.`]),
    '- Açılış izleyicinin aklında tek bir açık soru bırakır; cevabı sona yakın verilir, erken söylenmez.', '- Her sahne yeni bir bilgi ya da görüntü getirir; önceki sahneyi başka sözle tekrarlama.'].join('\n');
  return messages.map((m) => (m.role === 'system' ? { ...m, content: m.content + rules } : m));
}

// requestJson gibi; kötü açılış cümlesi yeniden yazdırılır. Hiçbir deneme düzeltemezse açılışı dışında sağlam olan son plan
// kullanılır: video yalnız bir cümle yüzünden kaybedilmesin. lineOf(sonuç) → denetlenecek ilk söz (dizi olabilir)
async function requestPlan(messages, validate, lineOf, { ad, ...opts } = {}) {
  let spare = null;
  try {
    return await require('./script').requestJson(messages, (o) => { const r = validate(o); try { for (const l of [lineOf(r)].flat()) if (l) checkHook(l, { ad }); } catch (e) { spare = r; throw e; } return r; }, opts);
  } catch (e) { if (!spare) throw e; (opts.log || console).warn?.(`[senaryo] açılış cümlesi düzeltilemedi, plan olduğu gibi kullanılıyor: ${e.message}`); return spare; }
}
module.exports = { MAX_WORDS, checkHook, withWatch, requestPlan };
