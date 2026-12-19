// Seslendirme süresi denetimi. Ses üretildikten sonra ölçülür; kullanıcının seçtiği süre hiçbir durumda değişmez.
//   a) sapma ≤ %10        → devam (zaman çizelgesi anlatımı en fazla %10 sıkıştırır; video tam seçilen süre)
//   b) sapma %10-%15      → konuşma hızı en fazla +%15 artırılarak yeniden seslendirilir
//   c) hâlâ %10'dan fazla → yapay zekâdan "şu sahnelerin metnini kısalt, hedef X kelime" istenir (en fazla 2 kez);
//                            her kısaltmadan sonra a/b yeniden uygulanır
//   d) yine aşılıyorsa    → iş durur: "Metin kısaltılmalı, seçilen süre (N sn) aşıldı." Video üretilmez.
// Sapma = (gecikme + konuşma + kuyruk - seçilen süre) / seçilen süre (remotion/timeline.js "deviation").
// Seslendirme kapalıysa ya da ses üretilemediyse (sessiz video) ölçülecek bir şey yoktur; video seçilen sürededir.
const OK_DEVIATION = 0.10;
const RATE_DEVIATION = 0.15;
const MAX_RATE_BOOST = 0.15;
const MAX_SHORTEN = 2;

const overrun = (built) => Math.max(0, Number(built && built.timing && built.timing.deviation) || 0);
const hasNarration = (built) => !!(built && built.audio && built.audio.narration);
const wordCount = (s) => String(s || '').trim().split(/\s+/).filter(Boolean).length;
const pct = (x) => `%${Math.round(x * 100)}`;

function durationError(duration, deviation) {
  return Object.assign(new Error(`seslendirme ${pct(deviation)} uzun; kısaltma denemeleri bitti`), {
    code: 'DURATION_EXCEEDED',
    deviation,
    userMessage: `Metin kısaltılmalı, seçilen süre (${duration} sn) aşıldı. Seslendirme ${pct(deviation)} uzun çıktı; konuyu daraltıp ya da daha uzun bir süre seçip yeniden deneyin.`,
  });
}

// buildAudio: src/audio.js buildAudio; shorten(script, { duration, targetWords, deviation }) → { script }.
// targetWords(duration): plan aşamasındaki hedef (Türkçe: süre × 2,5 × 0,9); null ise ölçüme göre hesaplanır.
// maxRateBoost: sağlayıcı perdeyi koruyarak daha çok hızlandırabiliyorsa (duygulu ElevenLabs: 0,25) kısaltmadan önce o kadar hızlanır
async function fitNarration({ script, design, audience, duration, buildAudio, shorten, targetWords = () => null, audioOpts = {}, log = console, maxRateBoost = MAX_RATE_BOOST }) {
  const rateDev = Math.max(RATE_DEVIATION, maxRateBoost);
  const notes = [];
  const steps = []; // ölçüm geçmişi (sunucu günlüğü ve testler için)
  let cur = script;
  let shortened = 0;
  let boost = 0;
  const run = async (rateBoost) => {
    const d = rateBoost ? { ...design, speechRate: Math.round((Number(design.speechRate) || 1) * (1 + rateBoost) * 1000) / 1000 } : design;
    const built = await buildAudio(cur, d, audience, duration, audioOpts);
    steps.push({ shortened, rateBoost, deviation: Math.round(overrun(built) * 1000) / 1000, narration: hasNarration(built) });
    return built;
  };

  for (;;) {
    let built = await run(0);
    boost = 0;
    if (!hasNarration(built)) return { built, script: cur, notes, steps };
    let dev = overrun(built);
    if (dev <= OK_DEVIATION) return done(built, dev);
    if (dev <= rateDev + 1e-9) {
      boost = Math.min(maxRateBoost, Math.round(dev * 1000) / 1000);
      log.warn?.(`[ses] seslendirme ${pct(dev)} uzun; konuşma hızı +${pct(boost)} ile yeniden üretiliyor`);
      built = await run(boost);
      dev = overrun(built);
      if (dev <= OK_DEVIATION) return done(built, dev);
    }
    if (shortened >= MAX_SHORTEN) throw durationError(duration, dev);
    shortened++;
    // Hedef: plan hedefi ile ölçülen konuşmaya göre sığacak kelime sayısından küçük olanı
    const words = cur.scenes.reduce((a, s) => a + wordCount(s.text), 0);
    const fits = Math.floor((words / (1 + dev)) * 0.95);
    const plan = targetWords(duration);
    const target = Math.max(cur.scenes.length * 4, plan ? Math.min(plan, fits) : fits);
    log.warn?.(`[ses] seslendirme ${pct(dev)} uzun; metin kısaltılıyor (${shortened}/${MAX_SHORTEN}, hedef ${target} kelime, şu an ${words})`);
    try {
      cur = (await shorten(cur, { duration, targetWords: target, deviation: dev })).script;
    } catch (e) {
      log.warn?.(`[ses] metin kısaltılamadı: ${e.message}`);
      if (shortened >= MAX_SHORTEN) throw durationError(duration, dev);
    }
  }

  function done(built, dev) {
    if (shortened) notes.push(`Seslendirme seçilen süreye sığsın diye metin ${shortened} kez kısaltıldı.`);
    if (boost) notes.push(`Seslendirme seçilen süreye sığsın diye konuşma hızı %${Math.round(boost * 100)} artırıldı.`);
    return { built: { ...built, warnings: [...(built.warnings || []), ...notes] }, script: cur, notes, steps, deviation: dev };
  }
}

module.exports = { fitNarration, OK_DEVIATION, RATE_DEVIATION, MAX_RATE_BOOST, MAX_SHORTEN };
