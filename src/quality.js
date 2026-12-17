// Otomatik kalite raporu: render'dan sonra videonun dosyası ölçülür, sorunlu olan videoyu izlemeden görmek için.
// Ölçümler (measure): dosya süresi, ses tepesi, her sahnenin ortasından bir kare (parlaklık, düzlük).
// Değerlendirme (evaluate) saf fonksiyondur: ölçümler + senaryo/zamanlama → { status, checks }.
//   status: ok | warn | fail (en kötü denetim). Her denetim { id, status, message, scenes? }.
// Rapor videoyu durdurmaz ve değiştirmez; ölçüm hatası "ölçülemedi" olarak yazılır.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

const RANK = { ok: 0, info: 0, warn: 1, fail: 2 }; // info: bilgi, genel sonucu etkilemez
const worst = (list) => list.reduce((a, c) => (RANK[c.status] > RANK[a] ? c.status : a), 'ok');
const LIMITS = {
  durationWarn: 0.1, durationFail: 0.2, // hedef süreden sapma oranı
  peakClip: -0.1, peakQuiet: -20, // dBFS
  dark: 0.06, bright: 0.94, flat: 0.02, // kare parlaklığı (0-1) ve parlaklık sapması
  readWps: { tr: 3.3, en: 3.8 }, // altyazının rahat okunacağı en yüksek hız (kelime/sn)
};

const sceneNo = (list) => list.map((i) => i + 1).join(', ');

/**
 * measures: { exists, bytes, seconds, peakDb (null = ses yok), frames: [{ scene, lum, lumStd } | { scene, error }] }
 * ctx: { duration, narration, language, scenes: [{ text }], timing: { scenes: [{ speechStart, speechEnd }] }, warnings }
 */
function evaluate(m, ctx) {
  const checks = [];
  if (!m.exists || !m.bytes || !(m.seconds > 0)) {
    checks.push({ id: 'file', status: 'fail', message: 'Video dosyası okunamadı (boş ya da bozuk).' });
    return { status: 'fail', checks, measuredAt: new Date().toISOString() };
  }
  checks.push({ id: 'file', status: 'ok', message: `Video dosyası okunuyor (${(m.bytes / 1048576).toFixed(1)} MB).` });

  // Süre: seçilen süreye yakın olmalı
  const target = Number(ctx.duration) || 0;
  if (target) {
    const off = Math.abs(m.seconds - target) / target;
    const status = off > LIMITS.durationFail ? 'fail' : off > LIMITS.durationWarn ? 'warn' : 'ok';
    checks.push({ id: 'duration', status, message: status === 'ok' ? `Süre ${m.seconds.toFixed(1)} sn (hedef ${target} sn).` : `Süre ${m.seconds.toFixed(1)} sn; seçilen ${target} sn'den %${Math.round(off * 100)} sapıyor.` });
  }

  // Ses: seslendirmeli videoda ses olmalı; tepe kırpılmamalı, çok kısık olmamalı
  if (ctx.narration !== false) {
    if (m.peakDb == null || m.peakDb === -Infinity) checks.push({ id: 'audio', status: 'fail', message: 'Videoda ses yok ya da ses ölçülemedi; seslendirme eksik olabilir.' });
    else if (m.peakDb > LIMITS.peakClip) checks.push({ id: 'audio', status: 'warn', message: `Ses tepesi ${m.peakDb.toFixed(1)} dB: kırpılma (cızırtı) olabilir.` });
    else if (m.peakDb < LIMITS.peakQuiet) checks.push({ id: 'audio', status: 'warn', message: `Ses çok kısık (tepe ${m.peakDb.toFixed(1)} dB).` });
    else checks.push({ id: 'audio', status: 'ok', message: `Ses düzeyi uygun (tepe ${m.peakDb.toFixed(1)} dB).` });
  }

  // Kareler: her sahnenin ortasındaki kare çok karanlık, çok parlak ya da boş (tek renk) olmamalı
  const frames = m.frames || [];
  if (frames.length) {
    // tek renk kare (siyah ekran dahil) render hatasıdır; karanlık/parlak yalnızca içeriği olan karelerde uyarı
    const flat = frames.filter((f) => f.lumStd != null && f.lumStd < LIMITS.flat).map((f) => f.scene);
    const dark = frames.filter((f) => f.lum != null && f.lum < LIMITS.dark && !flat.includes(f.scene)).map((f) => f.scene);
    const bright = frames.filter((f) => f.lum != null && f.lum > LIMITS.bright && !flat.includes(f.scene)).map((f) => f.scene);
    const failed = frames.filter((f) => f.error).map((f) => f.scene);
    const issues = [];
    if (dark.length) issues.push(`çok karanlık: sahne ${sceneNo(dark)}`);
    if (bright.length) issues.push(`çok parlak: sahne ${sceneNo(bright)}`);
    if (flat.length) issues.push(`boş görünüyor (tek renk): sahne ${sceneNo(flat)}`);
    if (failed.length) issues.push(`okunamadı: sahne ${sceneNo(failed)}`);
    const status = flat.length || failed.length ? 'fail' : dark.length || bright.length ? 'warn' : 'ok';
    checks.push({ id: 'frames', status, message: issues.length ? `Kareler: ${issues.join('; ')}.` : `${frames.length} sahnenin karesi denetlendi; sorun yok.`, scenes: [...new Set([...dark, ...bright, ...flat, ...failed])].sort((a, b) => a - b) });
  }

  // Altyazı hızı: konuşma süresine göre kelime sayısı (çok hızlı altyazı okunamaz)
  const tScenes = (ctx.timing && ctx.timing.scenes) || [];
  const wps = LIMITS.readWps[ctx.language === 'en' ? 'en' : 'tr'];
  const fast = [];
  (ctx.scenes || []).forEach((s, i) => {
    const t = tScenes[i];
    if (!s || !s.text || !t) return;
    const len = (t.speechEnd ?? t.end) - (t.speechStart ?? t.start);
    const words = String(s.text).split(/\s+/).filter(Boolean).length;
    if (len > 0.5 && words / len > wps) fast.push(i);
  });
  if (tScenes.length) {
    checks.push({ id: 'subtitles', status: fast.length ? 'warn' : 'ok', message: fast.length ? `Altyazı hızlı akıyor (saniyede ${wps} kelimeden fazla): sahne ${sceneNo(fast)}.` : 'Altyazı okunabilir hızda.', ...(fast.length ? { scenes: fast } : {}) });
  }

  // Üretim notları (ses, metin, mekân, 3B) çoğu videoda olağan bilgidir: genel sonucu etkilemez, yalnızca hatırlatılır
  const w = (ctx.warnings || []).length;
  checks.push({ id: 'warnings', status: w ? 'info' : 'ok', message: w ? `Üretim sırasında ${w} not yazıldı; aşağıdan bakabilirsiniz.` : 'Üretim sırasında not yazılmadı.' });

  return { status: worst(checks), checks, measuredAt: new Date().toISOString() };
}

// --- Ölçüm (ffmpeg / ffprobe) ---------------------------------------------------------------------------
function frameLum(file, sec, { ffmpegPath }) {
  const tmp = path.join(os.tmpdir(), `qframe-${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2)}.rgb`);
  let raw;
  try {
    // küçük boyutta tek kare: hızlı ve yeterli
    execFileSync(ffmpegPath(), ['-v', 'error', '-y', '-ss', String(Math.max(0, sec)), '-i', file, '-frames:v', '1', '-vf', 'scale=160:-2', '-f', 'image2', '-update', '1', '-c:v', 'rawvideo', '-pix_fmt', 'rgb24', tmp], { stdio: ['ignore', 'ignore', 'pipe'] });
    raw = fs.readFileSync(tmp);
  } finally {
    fs.rmSync(tmp, { force: true });
  }
  const n = Math.floor(raw.length / 3);
  if (!n) throw new Error('kare okunamadı');
  let sum = 0;
  let sq = 0;
  for (let i = 0; i < n * 3; i += 3) {
    const y = (0.2126 * raw[i] + 0.7152 * raw[i + 1] + 0.0722 * raw[i + 2]) / 255;
    sum += y;
    sq += y * y;
  }
  const lum = sum / n;
  return { lum, lumStd: Math.sqrt(Math.max(0, sq / n - lum * lum)) };
}

function measure(file, { timing } = {}, tools = null) {
  const media = tools || require('../server/audio/media');
  const out = { exists: fs.existsSync(file), bytes: 0, seconds: 0, peakDb: null, frames: [] };
  if (!out.exists) return out;
  out.bytes = fs.statSync(file).size;
  try { out.seconds = media.mediaDuration(file) || 0; } catch { out.seconds = 0; }
  if (!out.seconds) return out;
  try { out.peakDb = media.audioPeakDb(file); } catch { out.peakDb = null; }
  const scenes = (timing && timing.scenes) || [];
  scenes.forEach((s, i) => {
    const a = s.start ?? s.speechStart ?? 0;
    const b = s.end ?? s.speechEnd ?? a;
    const mid = Math.min(out.seconds - 0.05, (a + b) / 2);
    try { out.frames.push({ scene: i, ...frameLum(file, mid, media) }); } catch (e) { out.frames.push({ scene: i, error: e.message.split('\n')[0] }); }
  });
  return out;
}

// Rapor: ölçüm hatası raporu bozmaz; tümden ölçülemezse yalnızca "ölçülemedi" denetimi döner
function qualityReport(file, ctx, tools = null) {
  try {
    return evaluate(measure(file, ctx, tools), ctx);
  } catch (e) {
    return { status: 'warn', checks: [{ id: 'measure', status: 'warn', message: `Kalite ölçülemedi: ${String(e.message).split('\n')[0]}` }], measuredAt: new Date().toISOString() };
  }
}

module.exports = { evaluate, measure, qualityReport, frameLum, LIMITS };
