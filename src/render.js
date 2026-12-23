// Remotion ile video üretimi. Paket (bundle) bir kez hazırlanır, renderlar sıraya alınır.
const path = require('path');
const { bundle } = require('@remotion/bundler');
const { renderMedia, renderStill, selectComposition, ensureBrowser } = require('@remotion/renderer');

const ENTRY = path.join(__dirname, '..', 'remotion', 'index.jsx');
const PUBLIC_DIR = path.join(__dirname, '..', 'remotion', 'public'); // font dosyaları
// Grafik arka ucu: "angle" ekran kartını kullanır (çok daha hızlı); "swangle" tamamen işlemcide çalışır.
// Ekran kartı olmayan Linux sunucularında swangle; diğerlerinde angle. .env içinde RENDER_GL ile değiştirilebilir.
const PRIMARY_GL = process.env.RENDER_GL || (process.platform === 'linux' ? 'swangle' : 'angle');
const FALLBACK_GL = 'swangle';
// Three compositions, all 30 fps: vertical 1080x1920, horizontal 1920x1080, square 1080x1080 (remotion/Root.jsx)
const compositionId = (format) => ({ yatay: 'EduVideoHorizontal', kare: 'EduVideoSquare' })[format] || 'EduVideoVertical';
let bundlePromise = null;

// Son karışımın ses tepesi -1 dBTP'yi aşarsa sabit kazançla kısılır (server/audio/media.limitAudioPeak).
// Hata videoyu bozmaz: uyarı yazılır, dosya olduğu gibi kalır.
function limitPeak(file, bitrate) {
  try {
    const r = require('../server/audio/media').limitAudioPeak(file, { bitrate });
    if (r.gainDb) console.log(`[render] ses tepesi ${r.before.toFixed(1)} dB → ${r.after.toFixed(1)} dB (${r.gainDb} dB)`);
    return r;
  } catch (e) {
    console.warn('[uyarı] Ses tepesi sınırlanamadı:', String(e.message).split('\n')[0]);
    return null;
  }
}
let queue = Promise.resolve();

function getBundle() {
  if (!bundlePromise) {
    bundlePromise = (async () => {
      await ensureBrowser(); // ilk çalıştırmada ücretsiz Chrome Headless Shell indirir
      return bundle({ entryPoint: ENTRY, publicDir: PUBLIC_DIR, onProgress: () => {} });
    })().catch((e) => {
      bundlePromise = null;
      throw e;
    });
  }
  return bundlePromise;
}

async function doRender(script, outputLocation, onProgress, gl = PRIMARY_GL) {
  const serveUrl = await getBundle();
  const inputProps = { title: script.title, scenes: script.scenes, plan: script.plan || null, design: script.design || {}, audience: script.audience || 'Herkes', audio: script.audio || null, timing: script.timing || null, locations: script.locations || null, mankens: script.mankens || null, effects: script.effects || null };
  const id = compositionId(script.design && script.design.format);
  const composition = await selectComposition({ serveUrl, id, inputProps, chromiumOptions: { gl } });
  await renderMedia({
    composition,
    serveUrl,
    codec: 'h264',
    outputLocation,
    inputProps,
    pixelFormat: 'yuv420p',
    audioCodec: 'aac',
    enforceAudioTrack: true, // sessiz videoda da ses akışı olsun
    audioBitrate: '128k',
    crf: 20,
    chromiumOptions: { gl },
    // RENDER_CONCURRENCY: aynı anda çizilen kare sayısı (yoksa Remotion'un varsayılanı: çekirdeklerin yarısı)
    ...(Number(process.env.RENDER_CONCURRENCY) > 0 ? { concurrency: Number(process.env.RENDER_CONCURRENCY) } : {}),
    onProgress: ({ progress }) => onProgress?.(progress),
  });
  const audioPeak = limitPeak(outputLocation, '128k');
  return { durationInFrames: composition.durationInFrames, fps: composition.fps, audioPeak };
}

// Başarısız olursa bir kez daha dener; ikinci denemede işlemci tabanlı (swangle) grafiğe geçer.
async function renderWithRetry(script, outputLocation, onProgress) {
  try {
    return await doRender(script, outputLocation, onProgress);
  } catch (e) {
    console.warn(`[uyarı] Render başarısız (${PRIMARY_GL}), ${FALLBACK_GL} ile yeniden deneniyor:`, e.message.split('\n')[0]);
    return doRender(script, outputLocation, onProgress, FALLBACK_GL);
  }
}

// Aynı anda tek render: bilgisayarı yormamak için sıraya koyar.
// hooks: { onStart() — sıra gelince, onProgress(0..1) }
function renderVideo(script, outputLocation, hooks = {}) {
  const job = queue.then(() => {
    hooks.onStart?.();
    return renderWithRetry(script, outputLocation, hooks.onProgress);
  });
  queue = job.catch(() => {});
  return job;
}

// Any composition by id (e.g. "Blender3DScene"), on the same one-at-a-time queue as video renders.
function renderComposition(id, inputProps, outputLocation, { onProgress, crf = 18, cancelSignal, onStart } = {}) {
  const job = queue.then(async () => {
    const serveUrl = await getBundle();
    onStart?.();
    const composition = await selectComposition({ serveUrl, id, inputProps, chromiumOptions: { gl: PRIMARY_GL } });
    await renderMedia({
      ...(cancelSignal ? { cancelSignal } : {}),
      composition, serveUrl, codec: 'h264', outputLocation, inputProps, pixelFormat: 'yuv420p',
      audioCodec: 'aac', enforceAudioTrack: true, audioBitrate: '160k', crf, chromiumOptions: { gl: PRIMARY_GL },
      ...(Number(process.env.RENDER_CONCURRENCY) > 0 ? { concurrency: Number(process.env.RENDER_CONCURRENCY) } : {}),
      onProgress: ({ progress }) => onProgress?.(progress),
    });
    const audioPeak = limitPeak(outputLocation, '160k');
    return { durationInFrames: composition.durationInFrames, fps: composition.fps, width: composition.width, height: composition.height, audioPeak };
  });
  queue = job.catch(() => {});
  return job;
}

// Storyboard thumbnail: one frame of a version as a small JPEG (no audio). Shares the render queue,
// so it never runs next to a video render. frame is clamped to the composition length.
function renderSceneStill(script, frame, output, { scale = 0.3 } = {}) {
  const job = queue.then(async () => {
    const serveUrl = await getBundle();
    const inputProps = { title: script.title, scenes: script.scenes, plan: script.plan || null, design: script.design || {}, audience: script.audience || 'Herkes', audio: null, timing: script.timing || null, locations: script.locations || null, mankens: script.mankens || null, effects: script.effects || null };
    const composition = await selectComposition({ serveUrl, id: compositionId(script.design && script.design.format), inputProps, chromiumOptions: { gl: PRIMARY_GL } });
    await renderStill({ composition, serveUrl, inputProps, output, frame: Math.max(0, Math.min(composition.durationInFrames - 1, Math.round(frame))), imageFormat: 'jpeg', jpegQuality: 80, scale, chromiumOptions: { gl: PRIMARY_GL } });
    return output;
  });
  queue = job.catch(() => {});
  return job;
}

// --- Parlaklık kalibrasyonu ---------------------------------------------------------------------------
// Ölçülmüş stil profilinin parlaklık hedefi (design.targetLum = lum_mean) varsa: videonun birkaç karesi küçük
// boyutta çizilip gerçekten ölçülür, ton katmanının oranı (design.exposure) hedefe göre bulunur. Mekân SVG'si
// değiştirilmez; katman mekânın üstünde, vinyetin altındadır. Yalnızca karartır (kare hedeften koyuysa dokunulmaz).
// Katman zemin rengine doğru doğrusal karıştırır: L(k) ≈ L0 + k (Lz - L0). Bir ölçüm + iki düzeltme (sekant).
const CALIB_POINTS = [0.15, 0.5, 0.85];
const CALIB_TOLERANCE = 0.02;
// Ton katmanının üst sınırı: düz koyu bir perde kontrastı öldürür. Koyu bir referans profil (ör. V3, lum 0.26) parlak bir
// mekâna uygulanınca 0.78'e kadar çıkıp kareyi gri-mavi bir sise boğuyordu; hedefe yaklaşılır ama kare asla boğulmaz.
const MAX_EXPOSURE = 0.3;
async function meanLum(script, design, totalFrames, tag) {
  const os = require('os');
  const fs = require('fs');
  const { frameStats } = require('./frameStats');
  let sum = 0;
  for (const [i, f] of CALIB_POINTS.entries()) {
    const file = path.join(os.tmpdir(), `calib-${process.pid}-${tag}-${i}.jpg`);
    try {
      await renderSceneStill({ ...script, design }, Math.round(totalFrames * f), file, { scale: 0.25 });
      sum += frameStats(file).lum;
    } finally {
      fs.rmSync(file, { force: true });
    }
  }
  return sum / CALIB_POINTS.length;
}
async function calibrateExposure(script, { log = console } = {}) {
  const design = script.design || {};
  const target = design.targetLum;
  if (typeof target !== 'number') return { design, measured: null };
  const totalFrames = (script.timing && script.timing.totalFrames) || 300;
  const steps = [];
  let k0 = 0;
  let l0 = await meanLum(script, { ...design, exposure: 0 }, totalFrames, 'a');
  steps.push({ exposure: 0, lum: l0 });
  if (l0 <= target + CALIB_TOLERANCE) return { design: { ...design, exposure: 0 }, measured: l0, target, steps };
  const { normHex } = require('../remotion/theme');
  const h = (normHex(design.baseColor) || '#000000').slice(1);
  const [r, g, b] = [0, 2, 4].map((j) => parseInt(h.slice(j, j + 2), 16) / 255);
  const lz = 0.2126 * r + 0.7152 * g + 0.0722 * b; // zemin renginin gama kodlu lumasi
  // ilk tahmin: zemin rengine doğru doğrusal karışım
  let k1 = Math.min(MAX_EXPOSURE, Math.max(0, (l0 - target) / Math.max(0.05, l0 - lz)));
  let l1 = await meanLum(script, { ...design, exposure: k1 }, totalFrames, 'b');
  steps.push({ exposure: k1, lum: l1 });
  if (k1 < MAX_EXPOSURE && Math.abs(l1 - target) > CALIB_TOLERANCE && Math.abs(l1 - l0) > 1e-4) {
    const k2 = Math.min(MAX_EXPOSURE, Math.max(0, k1 + ((target - l1) * (k1 - k0)) / (l1 - l0)));
    const l2 = await meanLum(script, { ...design, exposure: k2 }, totalFrames, 'c');
    steps.push({ exposure: k2, lum: l2 });
    if (Math.abs(l2 - target) < Math.abs(l1 - target)) { k1 = k2; l1 = l2; }
  }
  const exposure = Math.round(k1 * 100) / 100;
  log.log?.(`[render] parlaklık kalibrasyonu: ölçülen ${l0.toFixed(3)} → ${l1.toFixed(3)} (hedef ${target}, ton katmanı ${exposure})`);
  return { design: { ...design, exposure }, measured: l1, target, steps };
}

module.exports = { limitPeak, renderVideo, renderSceneStill, renderComposition, getBundle, compositionId, calibrateExposure, MAX_EXPOSURE };
