// Efekt yönetmeni: senaryodan otomatik görsel + ses efektleri.
//  1. Kurallar (remotion/effects.js ruleCues): yağmur, kar, sayı sayacı, soru simgesi, mekân geçişi... kesin eşleşmeler
//  2. Yapay zekâ (hızlı model, tek çağrı): metnin anlamına göre vurgu kelimesi, ışık patlaması, simge...
//  3. Birleştirme ve sınırlar (mergeCues): yoğunluk düzeyi, kitle (yetişkinde oyunbaz efekt yok), sahne başına sınır
// Yapay zekâ hata verirse yalnızca kurallar kullanılır; efekt adımı videoyu hiçbir zaman durdurmaz.
// Sonuç { level, key, cues } sürümde saklanır; metin ve düzey değişmediyse önceki sürümün sonucu yeniden kullanılır.
const crypto = require('crypto');
const FX = require('../remotion/effects');

const keyFor = (scenes, level, audience) => crypto.createHash('sha1').update(JSON.stringify([level, audience, (scenes || []).map((s) => [s.text, s.location && s.location.id])])).digest('hex').slice(0, 16);

function directorMessages(scenes, { level, audience, language = 'tr' }) {
  const cat = FX.catalogText();
  const L = FX.LEVELS[level];
  const max = Math.max(1, Math.ceil(scenes.length * L.perVideo));
  const sys = [
    'Sen eğitici kısa videolar için bir kurgu ve efekt yönetmenisin. Anlatım metnine bakıp hangi anda hangi görsel efektin anlamı güçlendireceğine karar veriyorsun.',
    `Hedef kitle: ${audience}. Yoğunluk: ${level} (videoda en fazla ${max} efekt, sahne başına en fazla ${L.perScene}).`,
    'İlkeler: efekt anlatılanı görselleştirmeli ya da vurgulamalı; süs için efekt koyma. Önemli bir kavram, şaşırtıcı bir bilgi, bir sayı, bir doğru/yanlış anı, bir keşif anı iyi adaylardır. Az ama yerinde efekt, çok efektten iyidir.',
    `Kullanabileceğin efektler (yalnızca bunlar): ${cat.visuals}.`,
    'Hava ve ortam efektleri (yağmur, kar, yıldız...), sayı sayaçları, sahne geçişleri ve sesler metinden kodla eklenir; sen ekleme.',
    '"word": efektin başlayacağı kelime, sahne metninde AYNEN geçen tek kelime. word_pop için "text": ekranda görünecek en fazla 3 kelime, metinde GEÇEN anahtar kavram (ör. metinde "yerçekimi" geçiyorsa "Yerçekimi"). icon için "icon": check (doğru), cross (yanlış), idea (fikir/keşif), question, heart, star, warning.',
    'Her sahneye efekt koyma; yalnızca gerçekten önemli anlara koy. Efekt anlamla uyumsuzsa hiç koyma.',
    'YALNIZCA şu şemada geçerli bir JSON döndür: { "cues": [ { "scene": 1, "effect": "word_pop", "word": "yerçekimi", "text": "Yerçekimi" } ] }',
  ].join('\n');
  const user = scenes.map((s, i) => `${i + 1}. ${s.text}`).join('\n');
  return [{ role: 'system', content: sys }, { role: 'user', content: `${language === 'en' ? 'Language: English.\n' : ''}${user}` }];
}

async function directEffects(script, { level, audience = 'Herkes', language = 'tr', chat, requestJson, previous = null, log = console, ai = true } = {}) {
  const lv = FX.normLevel(level);
  const scenes = (script && script.scenes) || [];
  if (lv === 'off' || !scenes.length) return { level: 'off', cues: [] };
  const key = keyFor(scenes, lv, audience);
  if (previous && previous.key === key && Array.isArray(previous.cues)) return previous;
  const rules = FX.ruleCues(scenes);
  let aiCues = [];
  // chat verilmezse (gerçek kullanım) requestJson'un varsayılan modeli kullanılır; ai: false yalnız kurallar
  if (requestJson && ai !== false) {
    try {
      const r = await requestJson(directorMessages(scenes, { level: lv, audience, language }), (o) => {
        if (!o || !Array.isArray(o.cues)) throw new Error('"cues" listesi yok');
        return { cues: FX.cleanAiCues(o.cues, scenes) };
      }, { ...(chat ? { chat } : {}), maxAttempts: 2, log });
      aiCues = r.cues;
      if (!aiCues.length) log.info?.('[efekt] yapay zekâ bu metin için kullanılabilir efekt önermedi');
    } catch (e) {
      log.warn?.(`[efekt] yapay zekâ önerisi alınamadı, yalnızca kurallar kullanıldı: ${e.lastError ? e.lastError.message : e.message}`);
    }
  }
  const cues = FX.mergeCues(rules, aiCues, { level: lv, audience, sceneCount: scenes.length });
  log.info?.(`[efekt] ${cues.length} efekt (${rules.length} kural adayı, ${aiCues.length} yapay zekâ adayı, düzey ${lv})`);
  return { level: lv, key, cues };
}

/**
 * Efekt sesleri: zamanlanmış her işaretin sesi üretilir (önbellekli). Dönüş: [{ id, tag, file, from, dur, texture }]
 * (kare). Üretilemeyen ses atlanır; kaç tanesinin atlandığı döner.
 */
async function buildEffectSounds(cues, timing, { fps = 30, generateSfx, log = console } = {}) {
  const resolved = FX.resolveCues(cues, timing, fps).filter((c) => c.sfx);
  const out = [];
  let failed = 0;
  for (const c of resolved) {
    const texture = FX.SFX_TEXTURES.includes(c.sfx);
    const file = await generateSfx(c.sfx, Math.max(0.3, c.sfxDur / fps), { log });
    if (file) out.push({ id: c.id, tag: c.sfx, file, from: c.sfxFrom, dur: c.sfxDur, texture });
    else failed++;
  }
  return { sounds: out, failed };
}

// Kullanıcıya gösterilen özet: "3. sahne: vurgu (Yerçekimi) + pop sesi"
const NAMES = {
  rain: 'yağmur', snow: 'kar', leaves: 'yapraklar', stars: 'yıldızlar', bubbles: 'kabarcıklar', embers: 'kıvılcımlar', dust: 'toz',
  sparkles: 'pırıltı', confetti: 'konfeti', word_pop: 'vurgu yazısı', counter: 'sayaç', icon: 'simge', zoom_punch: 'yakınlaşma',
  shake: 'sarsıntı', flash: 'parlama', light_burst: 'ışık patlaması', swipe: 'geçiş',
};
function describeCue(c) {
  const vis = c.effect.startsWith('sfx:') ? null : NAMES[c.effect] || c.effect;
  const extra = c.text ? ` (${c.text})` : c.value != null ? ` (${c.value})` : c.icon ? ` (${c.icon})` : '';
  return `${vis ? `${vis}${extra}` : 'ses'}${c.sfx ? `${vis ? ' + ' : ': '}${c.sfx}` : ''}`;
}

module.exports = { directEffects, buildEffectSounds, directorMessages, describeCue, keyFor };
