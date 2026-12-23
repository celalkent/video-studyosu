// Media helpers: locate ffprobe and measure audio duration.
// FFPROBE_PATH in .env wins; otherwise the ffprobe bundled with Remotion's compositor is used.
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

let cached;
function ffprobePath() {
  if (process.env.FFPROBE_PATH) return process.env.FFPROBE_PATH;
  if (cached) return cached;
  const dir = path.join(__dirname, '..', '..', 'node_modules', '@remotion');
  const d = fs.readdirSync(dir).find((x) => x.startsWith('compositor-'));
  cached = path.join(dir, d, 'ffprobe' + (process.platform === 'win32' ? '.exe' : ''));
  return cached;
}

// FFMPEG_PATH in .env wins; otherwise the ffmpeg bundled next to Remotion's ffprobe
function ffmpegPath() {
  if (process.env.FFMPEG_PATH) return process.env.FFMPEG_PATH;
  return path.join(path.dirname(ffprobePath()), 'ffmpeg' + (process.platform === 'win32' ? '.exe' : ''));
}

// Joins audio files into one AAC file with no gap between them, except the given silence after each
// (gaps[i] seconds after file i). Arguments are an array (no shell); paths come from the cache only.
// seconds[i] (isteğe bağlı): i. dosyanın yalnız bu kadarı alınır (sondaki sessizlik kırpılır)
function joinAudio(files, gaps, outPath, seconds = []) {
  const args = ['-v', 'error', '-y'];
  files.forEach((f, i) => args.push(...(seconds[i] ? ['-t', seconds[i].toFixed(3)] : []), '-i', f));
  const parts = files.map((_, i) => {
    const pad = gaps[i] > 0.0005 ? `,apad=pad_dur=${gaps[i].toFixed(3)}` : '';
    return `[${i}:a]aresample=44100,aformat=sample_fmts=fltp:channel_layouts=mono${pad}[a${i}]`;
  });
  const filter = `${parts.join(';')};${files.map((_, i) => `[a${i}]`).join('')}concat=n=${files.length}:v=0:a=1[out]`;
  // Remotion's ffmpeg has no "ipod" (.m4a) muxer, so the MP4 container is named explicitly
  args.push('-filter_complex', filter, '-map', '[out]', '-c:a', 'aac', '-b:a', '128k', '-f', 'mp4', '-movflags', '+faststart', outPath);
  execFileSync(ffmpegPath(), args, { stdio: ['ignore', 'ignore', 'pipe'] });
  return outPath;
}

// Duration in seconds (arguments passed as an array, no shell).
function mediaDuration(file) {
  const out = execFileSync(ffprobePath(), ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file]).toString().trim();
  const d = Number(out);
  if (!Number.isFinite(d) || d <= 0) throw new Error(`Ses süresi okunamadı: ${path.basename(file)}`);
  return d;
}

// Loudness envelope of a narration file, computed once when the audio is built: RMS of 20 ms windows (50 per
// second) of the decoded mono signal, scaled to 0-1 by the loud end of the speech (95th percentile) and smoothed
// for a mouth (quick to open, a little slower to close). The video opens the speaker's mouth from it.
const ENV_FPS = 50;
function rmsFromPcm(buf, rate = 8000, fps = ENV_FPS) {
  const n = Math.floor(buf.length / 2);
  const win = Math.round(rate / fps);
  const raw = [];
  for (let s = 0; s + win <= n; s += win) {
    let acc = 0;
    for (let k = 0; k < win; k++) { const v = buf.readInt16LE((s + k) * 2) / 32768; acc += v * v; }
    raw.push(Math.sqrt(acc / win));
  }
  const voiced = raw.filter((v) => v > 0.005).sort((a, b) => a - b);
  const top = voiced.length ? voiced[Math.min(voiced.length - 1, Math.floor(voiced.length * 0.95))] : 1;
  let y = 0;
  return raw.map((v) => {
    const x = Math.min(1, v / (top || 1));
    y += (x - y) * (x > y ? 0.6 : 0.25);
    return Math.round(y * 100) / 100;
  });
}
function loudnessEnvelope(file, fps = ENV_FPS) {
  // Remotion's ffmpeg has no raw "s16le" muxer: decode to 16-bit WAV on stdout and read its "data" chunk
  const wav = execFileSync(ffmpegPath(), ['-v', 'error', '-i', file, '-vn', '-ac', '1', '-ar', '8000', '-c:a', 'pcm_s16le', '-f', 'wav', '-'], { maxBuffer: 256 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'] });
  let off = 12;
  while (off + 8 <= wav.length && wav.toString('ascii', off, off + 4) !== 'data') off += 8 + wav.readUInt32LE(off + 4);
  if (off + 8 > wav.length) throw new Error('WAV verisi bulunamadı');
  return { fps, values: rmsFromPcm(wav.subarray(off + 8), 8000, fps) };
}

// --- Ses tepesi sınırı -----------------------------------------------------------------------------------
// Remotion'un ffmpeg'inde alimiter/volumedetect yok: tepe JS'de ölçülür. Ses 192 kHz'e (48 kHz'in 4 katı)
// yeniden örneklenerek açılır; örnekler arası tepeler de görünür (gerçek tepeye/dBTP'ye yakın ölçüm).
function pcmPeak(buf) {
  let peak = 0;
  for (let i = 0; i + 1 < buf.length; i += 2) {
    const v = Math.abs(buf.readInt16LE(i));
    if (v > peak) peak = v;
  }
  return peak / 32768;
}
function wavData(wav) {
  let off = 12;
  while (off + 8 <= wav.length && wav.toString('ascii', off, off + 4) !== 'data') off += 8 + wav.readUInt32LE(off + 4);
  if (off + 8 > wav.length) throw new Error('WAV verisi bulunamadı');
  return wav.subarray(off + 8);
}
// Bu ffmpeg'de kayan noktalı PCM kodlayıcı yok: 16 bit çözme 0 dBFS üstünü kırpardı. Ses önce HEADROOM_DB
// kısılıp ölçülür, sonuca geri eklenir; +12 dB'ye kadar taşma doğru görünür.
const HEADROOM_DB = 12;
/** Dosyanın ses tepesi, dB (yaklaşık dBTP). Ses yoksa ya da tamamen sessizse -Infinity. */
function audioPeakDb(file) {
  const wav = execFileSync(ffmpegPath(), ['-v', 'error', '-i', file, '-vn', '-af', `volume=-${HEADROOM_DB}dB`, '-ar', '192000', '-c:a', 'pcm_s16le', '-f', 'wav', '-'], { maxBuffer: 1024 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'] });
  const p = pcmPeak(wavData(wav));
  return p > 0 ? 20 * Math.log10(p) + HEADROOM_DB : -Infinity;
}
// AAC yeniden kodlaması tepeyi biraz taşırabilir: hedefin altına bu kadar pay bırakılır, gerekirse bir tur daha.
const PEAK_MARGIN_DB = 0.5;
/**
 * Videonun sesi ceilingDb (varsayılan -1 dBTP) üstüne çıkıyorsa sabit kazançla kısar; görüntü kopyalanır.
 * Dönüş: { before, after, gainDb } (dB). Dokunulmadıysa gainDb = 0.
 */
function limitAudioPeak(file, { ceilingDb = -1, bitrate = '128k', maxPasses = 2 } = {}) {
  const before = audioPeakDb(file);
  let after = before;
  let gainDb = 0;
  for (let pass = 0; pass < maxPasses && after > ceilingDb; pass++) {
    const g = ceilingDb - PEAK_MARGIN_DB - after;
    const tmp = file.replace(/(\.\w+)?$/, `.peak${pass}$1`);
    execFileSync(ffmpegPath(), ['-v', 'error', '-y', '-i', file, '-map', '0', '-c:v', 'copy', '-af', `volume=${g.toFixed(2)}dB`, '-c:a', 'aac', '-b:a', bitrate, '-movflags', '+faststart', tmp], { stdio: ['ignore', 'ignore', 'pipe'] });
    fs.renameSync(tmp, file);
    gainDb += g;
    after = audioPeakDb(file);
  }
  return { before, after, gainDb: Math.round(gainDb * 100) / 100 };
}

module.exports = { ffprobePath, ffmpegPath, joinAudio, mediaDuration, loudnessEnvelope, rmsFromPcm, pcmPeak, audioPeakDb, limitAudioPeak };
