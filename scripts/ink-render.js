// Mürekkep çizgili anlatımlı video: seslendirme -> zamanlama -> WebGL kareler -> mp4.
// Kullanım: node scripts/ink-render.js <tr|en> <çıktı.mp4>            videoyu üretir
//           node scripts/ink-render.js <plan.json> <çıktı.mp4> [--kapak x.png]  panelden gelen hikâye (remotion/ink/guide.js), planda seçilen sesle
//           node scripts/ink-render.js <tr|en|plan.json> <klasör> --kare 1.5,8  yalnızca o saniyelerin karelerini (png) alır
const fs = require('fs'), path = require('path'), { spawn, execFileSync } = require('child_process'), { pathToFileURL } = require('url');
const ROOT = path.join(__dirname, '..'), INK = path.join(ROOT, 'remotion', 'ink'), FPS = 30;
const { narrate, getProvider } = require('../src/audio'), { ffmpegPath } = require('../server/audio/media');
const { mix } = require('../remotion/ink/sound'), { SR } = require('../remotion/pixel/sound');
for (const f of ['kraken', 'models', 'scenes', 'guide', 'lantern', 'clay', 'duel', 'action', 'kit', 'dream', 'time', 'paint', 'sitcom', 'giant']) require(`../remotion/ink/${f}`); const kraken = globalThis.InkStory, { castOf } = require('../src/inkVoices');

const VOICE = { tr: ['tr-TR-AhmetNeural', 1.12, 'tr-TR-EmelNeural'], en: ['en-US-BrianMultilingualNeural', 1.1, 'en-US-AnaNeural'] };

function pcm(file) { // any audio file -> mono float samples at SR
  const tmp = path.join(require('os').tmpdir(), `ink-${process.pid}-${path.basename(file)}.wav`);
  try { execFileSync(ffmpegPath(), ['-v', 'error', '-y', '-i', file, '-ac', '1', '-ar', String(SR), '-c:a', 'pcm_s16le', tmp], { windowsHide: true }); const b = fs.readFileSync(tmp), i = b.indexOf('data') + 8, n = (b.length - i) >> 1, o = new Float32Array(n); for (let k = 0; k < n; k++) o[k] = b.readInt16LE(i + k * 2) / 32768; return o; } finally { fs.rmSync(tmp, { force: true }); }
}

function wav(L, R) {
  const n = L.length, b = Buffer.alloc(44 + n * 4); b.write('RIFF', 0); b.writeUInt32LE(36 + n * 4, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(2, 22);
  b.writeUInt32LE(SR, 24); b.writeUInt32LE(SR * 4, 28); b.writeUInt16LE(4, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 4, 40);
  for (let i = 0; i < n; i++) { b.writeInt16LE(Math.round(L[i] * 32767), 44 + i * 4); b.writeInt16LE(Math.round(R[i] * 32767), 46 + i * 4); } return b;
}

// Who speaks line i. Stories from the panel use the chosen voice (src/inkVoices.js: free Edge or ElevenLabs).
function speaker(story, data, lang) {
  const edge = getProvider('edge'), [voice, rate, gullVoice] = VOICE[lang];
  if (!data) return (i) => (i === story.GULL ? { provider: edge, voice: gullVoice, rate: 1.22 } : { provider: edge, voice, rate });
  return (i) => { const c = castOf(data, i); return { provider: getProvider(c.kaynak), ...c }; };
}
const speed = (x, k) => { const o = new Float32Array(Math.floor(x.length / k)); for (let i = 0; i < o.length; i++) { const p = i * k, a = Math.floor(p); o[i] = x[a] + ((x[a + 1] ?? 0) - x[a]) * (p - a); } return o; }; // higher and faster, like a cartoon

// How far the mouth opens on each frame of the shot (0..1), taken from the voice itself
function loudness(q) {
  const n = Math.ceil((q.to - q.from) * FPS), w = SR / FPS, o = []; let top = 1e-4; for (let i = 0; i < n; i++) { const a = Math.round((i / FPS - (q.start - q.from)) * SR); let e = 0; for (let j = a; j < a + w; j++) e += (q.samples[j] || 0) ** 2; o.push(Math.sqrt(e / w)); top = Math.max(top, o[i]); }
  return o.map((v, i) => Math.round(Math.min(1, ((v * 2 + (o[i - 1] || 0) + (o[i + 1] || 0)) / 4 / top) * 1.35) ** 0.8 * 100) / 100).map((v) => (v < 0.09 ? 0 : v));
}

// Narration off: the line is only read on screen, so the shot lasts as long as a calm reader needs. Same total length as a spoken video.
function silentLine(text, k = 1) {
  const toks = text.split(/\s+/), D = Math.max(1.5, 0.35 * toks.length + 0.25) * k, all = toks.reduce((n, w) => n + w.length + 2, 0); let acc = 0;
  return { endS: D, lead: 0, samples: new Float32Array(0), words: toks.map((w) => { const a = acc / all; acc += w.length + 2; return { text: w, start: a * D * 0.92, end: (acc / all) * D * 0.92 }; }) };
}
// Speaks every line and lays the shots end to end. Word times come from the voice; punctuation comes from the text.
async function plan(lang, data, made) { // made: scenes and sound built elsewhere (brand videos)
  const story = made || (data ? globalThis.InkGuide.make(data) : kraken), say = speaker(story, data, lang), shots = [], N = story.LINES[lang]; let T = 0, pace = 1;
  if (data?.anlatim === false && data.sure) { // stretched so the video keeps the chosen length
    const read = N.reduce((n, x) => n + silentLine(x).endS, 0), rest = N.reduce((n, _, i) => n + (story.sound.pre?.[i] ?? 0.1) + story.sound.post[i], 0); pace = Math.min(1.8, Math.max(0.9, (data.sure - rest) / read));
  }
  for (const [i, text] of N.entries()) {
    const quiet = data?.anlatim === false; if (quiet) {
      const q = silentLine(text, pace), pre = story.sound.pre?.[i] ?? 0.1, post = story.sound.post[i], at = T + pre; shots.push({ from: T, to: at + q.endS + post, start: at, end: at + q.endS, words: q.words.map((w) => ({ text: w.text, start: w.start + at, end: w.end + at })), samples: q.samples, gull: data.cekimler[i].konusan === 'yardimci' }); T = shots[i].to; console.log(`SES ${Math.round(((i + 1) / N.length) * 100)}`); continue;
    }
    const v = say(i), gull = data ? !!v.pal : i === story.GULL, r = await narrate(v.text || (gull ? text.toLocaleLowerCase(lang).replace(/^./, (c) => c.toLocaleUpperCase(lang)) : text), v.voice, { provider: v.provider, language: lang, rate: v.rate, emotion: v.emotion || null }), k = v.pitch || 1;
    const samples = k === 1 ? pcm(r.file) : speed(pcm(r.file), k), toks = text.split(/\s+/); let e = samples.length; while (e > 0 && Math.abs(samples[e - 1]) < 0.012) e--; const endS = e / SR; let b = 0; while (b < e && Math.abs(samples[b]) < 0.012) b++; const lead = Math.max(0, b / SR - 0.03);
    const src = r.words || [], same = src.length === toks.length, chars = toks.join('').length; let acc = 0;
    const words = toks.map((w, j) => { const a = acc / chars; acc += w.length; return { text: w, start: same ? src[j].start / k : lead + a * (endS - lead), end: same ? src[j].end / k : lead + (acc / chars) * (endS - lead) }; });
    const pre = story.sound.pre?.[i] ?? (i === 0 ? 0.12 : 0.1), post = data ? story.sound.post[i] : gull ? 0.28 : [3, 9, 10].includes(i) ? 0.5 : i === 13 ? 1.5 : 0.24, off = T + pre - lead;
    shots.push({ from: T, to: T + pre + (endS - lead) + post, start: T + pre, end: off + endS, words: words.map((w) => ({ text: w.text, start: w.start + off, end: w.end + off })), samples: samples.subarray(Math.round(lead * SR), e), gull }); T = shots[i].to; if (data) console.log(`SES ${Math.round(((i + 1) / N.length) * 100)}`);
  }
  if (data?.gorunum === 'kil') for (const q of shots) q.env = loudness(q); const frames = Math.round(T * FPS); return { lang, story: data, sound: story.sound, cues: story.CUES, music: data ? data.muzik !== false : true, shots, frames, seconds: frames / FPS };
}

function chrome() { const st = path.join(ROOT, 'node_modules', '.remotion'); const walk = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const f = path.join(d, e.name); if (e.isDirectory()) { const r = walk(f); if (r) return r; } else if (/^chrome-headless-shell(\.exe)?$/.test(e.name)) return f; } return null; }; return fs.existsSync(st) ? walk(st) : null; }

async function openPage(pl) {
  const pp = require('puppeteer-core'), exe = chrome() || (await require('@remotion/renderer').ensureBrowser()).path;
  const b = await pp.launch({ executablePath: exe, headless: 'shell', protocolTimeout: 600_000, args: ['--force_high_performance_gpu', '--enable-gpu', '--ignore-gpu-blocklist', ...(process.platform === 'win32' ? ['--use-angle=vulkan'] : []), '--allow-file-access-from-files'] });
  try {
    const page = await b.newPage(); page.on('pageerror', (e) => console.error('sayfa hatası:', e.message)); page.on('console', (m) => ['error', 'warn'].includes(m.type()) && console.error('sayfa:', m.text())); await page.goto(pathToFileURL(path.join(INK, 'page.html')).href);
    for (const f of ['world.glsl.js', 'engine.js', 'actors.js', 'kraken.js', 'models.js', 'scenes.js', 'guide.js', 'lantern.glsl.js', 'lantern.js', 'clay.js', 'anime.glsl.js', 'duel.js', 'action.js', 'real.glsl.js', 'kit.js', 'dream.js', 'time.js', 'paint.js', 'sitcom.js', 'giant.js', 'lanternPlayer.js', 'animePlayer.js', 'realPlayer.js', 'player.js']) await page.addScriptTag({ content: fs.readFileSync(path.join(INK, f), 'utf8') });
    const slim = { lang: pl.lang, story: pl.story, shots: pl.shots.map(({ samples, ...s }) => s) };
    const gpu = await page.evaluate(async (p) => { await document.fonts.load('900 40px Ink'); await document.fonts.load('800 40px Jost', 'İğŞ'); await document.fonts.ready; const cv = document.querySelector('canvas'); window.player = window.InkPlayer.create(cv, p); const g = window.player.engine.g, e = g.getExtension('WEBGL_debug_renderer_info'); window.shot = async (T, type, q) => { window.player.draw(T); const bl = await new Promise((r) => cv.toBlob(r, type, q)), u = new Uint8Array(await bl.arrayBuffer()); let s = ''; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode.apply(null, u.subarray(i, i + 32768)); return btoa(s); }; return e ? g.getParameter(e.UNMASKED_RENDERER_WEBGL) : '?'; }, slim);
    return { b, page, gpu };
  } catch (e) { await b.close(); throw e; }
}

async function main() {
  const [what, out, flag, list] = process.argv.slice(2), data = /\.json$/.test(what || '') ? JSON.parse(fs.readFileSync(what, 'utf8')) : null, lang = data ? data.dil : what; if (!kraken.LINES[lang] || !out) throw new Error('Kullanım: node scripts/ink-render.js <tr|en|plan.json> <çıktı.mp4>');
  const pl = await plan(lang, data); console.log(`${lang}: ${pl.seconds.toFixed(1)} sn, ${pl.frames} kare`); console.log(pl.shots.map((s, i) => `${i}:${s.from.toFixed(1)}`).join(' '));
  const { b, page, gpu } = await openPage(pl); console.log('ekran kartı:', gpu);
  try {
    if (flag === '--kare') { // "3@0.5" = middle of shot 3
      fs.mkdirSync(out, { recursive: true }); for (const q of list.split(',')) { const [a, u] = q.split('@'), T = u == null ? Number(a) : pl.shots[a].from + (pl.shots[a].to - pl.shots[a].from) * Number(u), t0 = Date.now(); fs.writeFileSync(path.join(out, `${q.replace('@', '_')}.png`), Buffer.from(await page.evaluate((t) => window.shot(t, 'image/png'), T), 'base64')); console.log(q, `${Date.now() - t0} ms`); } return;
    }
    fs.mkdirSync(path.dirname(path.resolve(out)), { recursive: true }); const snd = `${out}.wav`; fs.writeFileSync(snd, wav(...mix(pl)));
    const ff = spawn(ffmpegPath(), ['-v', 'error', '-y', '-f', 'image2pipe', '-framerate', String(FPS), '-c:v', 'mjpeg', '-i', '-', '-i', snd, '-map', '0:v', '-map', '1:a', '-pix_fmt', 'yuv420p', '-c:v', 'libx264', '-preset', 'medium', '-crf', '22', '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', out], { stdio: ['pipe', 'inherit', 'inherit'], windowsHide: true });
    const done = new Promise((r, j) => { ff.on('error', j); ff.on('close', r); }); ff.stdin.on('error', () => {}); const t0 = Date.now();
    for (let f = 0; f < pl.frames; f++) { const d = Buffer.from(await page.evaluate((t) => window.shot(t, 'image/jpeg', 0.96), f / FPS), 'base64'); if (!ff.stdin.write(d)) await Promise.race([new Promise((r) => ff.stdin.once('drain', r)), done]); if (f % 30 === 0) console.log(`PROGRESS ${Math.round((f / pl.frames) * 100)} (${((Date.now() - t0) / (f + 1)).toFixed(0)} ms/kare)`); }
    if (flag === '--kapak') fs.writeFileSync(list, Buffer.from(await page.evaluate((t) => window.shot(t, 'image/png'), pl.shots[0].from + (pl.shots[0].to - pl.shots[0].from) * 0.93), 'base64'));
    ff.stdin.end(); const code = await done; fs.rmSync(snd, { force: true }); if (code !== 0) throw new Error(`ffmpeg ${code} koduyla bitti`); console.log('tamam', out);
  } finally { await b.close(); }
}
if (require.main === module) { try { process.loadEnvFile(path.join(ROOT, '.env')); } catch { /* .env yoksa ücretsiz ses yine çalışır */ } main().catch((e) => { console.error(e.userMessage ? `KULLANICI ${e.userMessage}` : e.message); process.exit(1); }); }
module.exports = { plan, speaker, wav, pcm, speed };
