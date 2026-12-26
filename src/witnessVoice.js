// Tarih Tanığı'nın anlatımı: her sahnenin cümlesi okunur ve sahnenin süresine sığdırılır. Klip 6-7 saniyedir; konuşma onu uzatamaz, bu yüzden cümle sahneye uyar.
const fs = require('fs'), os = require('os'), path = require('path'), crypto = require('crypto'), { execFileSync } = require('child_process');
const { castOf } = require('./inkVoices'), { SR } = require('../remotion/pixel/sound');

const START = 0.45, TAIL = 0.3, LAST_TAIL = 0.7; // sn: konuşma sahne açıldıktan sonra başlar, kesmeden önce biter; son sahnede görüntü kararmadan
const LOOSE = 1.08, FASTEST = 1.3; // bu orana kadar fark edilmeden hızlanır; ötesinde önce cümle kısaltılır; en çok bu kadar hızlanır
const room = (sure, last) => sure - START - (last ? LAST_TAIL : TAIL);
// castOf ve checkVoice'un beklediği biçim; boş cümle okunmaz
const spoken = (story, dil) => ({ gorunum: 'tanik', dil, ses: story.sesler?.[dil], anlatim: !!story.anlatim, cekimler: story.sahneler.map((s) => ({ metin: s.metin?.[dil] || '' })).filter((c) => c.metin) });

// Okunan cümle, baştaki ve sondaki sessizlik atılmış olarak
async function say(c, dil) {
  const { narrate, getProvider } = require('./audio'), { pcm, speed } = require('../scripts/ink-render'), r = await narrate(c.text, c.voice, { provider: getProvider(c.kaynak), language: dil, rate: c.rate, emotion: c.emotion });
  const a = c.pitch === 1 ? pcm(r.file) : speed(pcm(r.file), c.pitch); let b = 0, e = a.length; while (b < e && Math.abs(a[b]) < 0.012) b++; while (e > b && Math.abs(a[e - 1]) < 0.012) e--; if (b === e) throw new Error(`boş ses kaydı: ${c.text}`); return a.subarray(Math.max(0, b - Math.round(0.02 * SR)), Math.min(a.length, e + Math.round(0.05 * SR)));
}
// Perdeyi değiştirmeden hızlandırır; ses yeniden istenmez, ElevenLabs hakkı harcanmaz
function stretch(a, k) {
  const { ffmpegPath } = require('../server/audio/media'), { pcm, wav } = require('../scripts/ink-render'), base = path.join(os.tmpdir(), `tanik-${crypto.randomBytes(6).toString('hex')}`);
  try { fs.writeFileSync(`${base}.wav`, wav(a, a)); execFileSync(ffmpegPath(), ['-v', 'error', '-y', '-i', `${base}.wav`, '-af', `atempo=${k.toFixed(4)}`, '-c:a', 'pcm_s16le', `${base}-2.wav`], { windowsHide: true }); return pcm(`${base}-2.wav`); } finally { for (const f of ['.wav', '-2.wav']) fs.rmSync(base + f, { force: true }); }
}
// sureler: sahne süreleri (sn). shorten(i, enFazlaHarf) → yeni cümle; kısaltılan cümle hikâyeye yazılır ki panelde görünsün. Dönüş: sahne başına örnekler ya da null
async function speakLines(story, dil, sureler, o = {}) {
  const read = o.say || say, fast = o.stretch || stretch, check = o.check || (() => {}), out = [], cast = (i) => castOf({ ...spoken(story, dil), cekimler: [{ metin: story.sahneler[i].metin[dil] }] }, 0);
  for (const [i, sure] of sureler.entries()) {
    check(); o.onScene?.(i); if (!story.sahneler[i].metin?.[dil]) { out.push(null); continue; }
    const max = room(sure, i === sureler.length - 1), ratio = (a) => a.length / SR / max; let a = await read(cast(i), dil); check();
    if (ratio(a) > LOOSE && o.shorten) {
      const text = await o.shorten(i, Math.floor((story.sahneler[i].metin[dil].length / ratio(a)) * 0.96)).catch((e) => { console.warn(`[tanık] ${i + 1}. sahnenin cümlesi kısaltılamadı: ${e.message}`); return null; }); check();
      if (text) { story.sahneler[i].metin = { ...story.sahneler[i].metin, [dil]: text }; a = await read(cast(i), dil); check(); }
    }
    const k = ratio(a); if (k > FASTEST) throw Object.assign(new Error(`${i + 1}. sahnenin cümlesi sığmıyor (${k.toFixed(2)})`), { userMessage: `${i + 1}. sahnenin ${dil === 'tr' ? 'Türkçe' : 'İngilizce'} cümlesi sahnesine sığmıyor. Cümleyi kısaltıp tekrar deneyin.` });
    out.push(k > 1 ? fast(a, k * 1.005) : a);
  }
  return out;
}
module.exports = { START, room, spoken, say, stretch, speakLines };
