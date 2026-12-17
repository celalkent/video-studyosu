// Remotion integration: turns finished Blender jobs (PNG sequences) into the final MP4 with
// narration, word-timed subtitles, background music and transitions. The frames are served to
// Remotion's headless browser over a short-lived HTTP server bound to 127.0.0.1.
const fs = require('fs');
const path = require('path');
const http = require('http');
const express = require('express');
const { ambientPad } = require('./music');
const { mergeShortTails } = require('../../remotion/timeline');

const CAPTION_WORDS = 7;
const ends = (w) => /[.!?;:]$/.test(w.text);

function serve(mounts) {
  const app = express();
  for (const [route, dir] of Object.entries(mounts)) app.use(route, express.static(dir, { fallthrough: false }));
  return new Promise((resolve, reject) => {
    const server = http.createServer(app);
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => resolve({ server, base: `http://127.0.0.1:${server.address().port}` }));
  });
}

// Splits narration into short subtitle chunks; times them by the TTS word timings when present,
// otherwise by word share of the audio length. Returns [{ text, from, to }] in frames.
function buildCaptions(text, { words, seconds, fps, offsetFrames }) {
  const tokens = text.split(/\s+/).filter(Boolean);
  const groups = [];
  let cur = [];
  tokens.forEach((w, i) => {
    cur.push({ w, text: w, i });
    if (cur.length >= CAPTION_WORDS || /[.!?;:]$/.test(w)) { groups.push(cur); cur = []; }
  });
  if (cur.length) groups.push(cur);
  const chunks = mergeShortTails(groups, ends); // no lonely one-word tail on screen
  const timed = Array.isArray(words) && words.length >= tokens.length * 0.6;
  return chunks.map((c) => {
    let a;
    let b;
    if (timed) {
      const first = words[Math.min(words.length - 1, Math.round((c[0].i / tokens.length) * words.length))];
      const last = words[Math.min(words.length - 1, Math.round(((c[c.length - 1].i + 1) / tokens.length) * words.length) - 1)];
      a = first.start;
      b = last.end;
    } else {
      a = (c[0].i / tokens.length) * seconds;
      b = ((c[c.length - 1].i + 1) / tokens.length) * seconds;
    }
    return { text: c.map((x) => x.w).join(' '), from: offsetFrames + Math.round(a * fps), to: offsetFrames + Math.round((b + 0.25) * fps) };
  });
}

/**
 * @param {object} o
 * @param {Array<{framesDir, frames, width, height, fps}>} o.shots finished Blender jobs
 * @param {string} o.output final .mp4 path
 * @param {{text, voice, language}} [o.narration] spoken with the app's TTS (src/audio narrate)
 * @param {{text, subtitle}} [o.title]
 * @param {boolean|object} [o.music] true or { volume, root }
 */
async function composeVideo(o, deps = {}) {
  const renderComposition = deps.renderComposition || require('../../src/render').renderComposition;
  const audio = require('../../src/audio');
  const narrate = deps.narrate || audio.narrate;
  const { shots, output } = o;
  if (!shots || !shots.length) throw new Error('composeVideo: no shots');
  const { width, height, fps } = shots[0];
  const work = path.join(path.dirname(output), '.compose');
  fs.mkdirSync(work, { recursive: true });
  const mounts = { '/media': work };
  shots.forEach((s, i) => { mounts[`/shot${i}`] = s.framesDir; });
  // A fixed timeline (wizard videos): shots are cut exactly at the narration's scene boundaries, so no
  // crossfade may shift them; the voice was already synthesised and timed by the 2D pipeline.
  const fixed = Boolean(o.audioTrack || o.captions);
  const fadeIn = fixed ? 6 : 12;
  const crossfade = !fixed && shots.length > 1 ? 12 : 0;
  const shotFrames = shots.reduce((a, s) => a + s.frames, 0) - crossfade * (shots.length - 1);
  let narrationInfo = null;
  if (o.audioTrack && o.audioTrack.file) {
    const ext = path.extname(o.audioTrack.file) || '.mp3';
    fs.copyFileSync(o.audioTrack.file, path.join(work, `narration${ext}`));
    narrationInfo = { file: `narration${ext}`, seconds: o.audioTrack.seconds, words: null, from: o.audioTrack.leadFrames || 0, rate: o.audioTrack.rate || 1 };
  } else if (o.narration && o.narration.text) {
    const language = o.narration.language || 'tr';
    // provider: a TTS provider name (edge, elevenlabs, ...) or the app's configured one
    const provider = audio.getProvider(o.narration.provider);
    const voice = o.narration.voice || audio.voiceFor(o.narration.audience || 'Herkes', o.narration.choice || 'otomatik', provider, null, language);
    const r = await narrate(o.narration.text, voice, { provider, language });
    const ext = path.extname(r.file) || '.mp3';
    fs.copyFileSync(r.file, path.join(work, `narration${ext}`));
    narrationInfo = { file: `narration${ext}`, seconds: r.seconds, words: r.words };
  }
  const narrationFrames = narrationInfo && !fixed ? Math.ceil(narrationInfo.seconds * fps) + fadeIn + 12 : 0;
  const tail = Math.max(0, narrationFrames - shotFrames); // hold the last frame if the voice runs longer
  const totalSeconds = (shotFrames + tail) / fps;
  let musicFile = null;
  if (o.music) {
    const m = ambientPad({ seconds: Math.ceil(totalSeconds) + 1, root: (o.music && o.music.root) || 'D', dir: work });
    musicFile = path.basename(m);
  }
  const { server, base } = await serve(mounts);
  try {
    const props = {
      width, height, fps, crossfade, fadeIn, fadeOut: 15, tail,
      shots: shots.map((s, i) => ({ baseUrl: `${base}/shot${i}`, prefix: 'f_', digits: 4, frames: s.frames })),
      title: o.title ? { ...o.title, from: fadeIn, to: Math.min(shotFrames, fadeIn + 75) } : null,
      captions: o.captions || (narrationInfo && o.narration ? buildCaptions(o.narration.text, { words: narrationInfo.words, seconds: narrationInfo.seconds, fps, offsetFrames: fadeIn }) : []),
      narration: narrationInfo ? { src: `${base}/media/${narrationInfo.file}`, from: narrationInfo.from ?? fadeIn, volume: 1, rate: narrationInfo.rate || 1 } : null,
      music: musicFile ? { src: `${base}/media/${musicFile}`, volume: (o.music && o.music.volume) || (narrationInfo ? 0.12 : 0.3) } : null,
    };
    fs.mkdirSync(path.dirname(output), { recursive: true });
    const meta = await renderComposition('Blender3DScene', props, output, { onProgress: o.onProgress });
    return { output, ...meta, seconds: meta.durationInFrames / meta.fps, narration: narrationInfo && { seconds: narrationInfo.seconds, timedWords: Boolean(narrationInfo.words) }, captions: props.captions.length, music: Boolean(musicFile) };
  } finally {
    server.close();
  }
}

/** Subtitle chunks from absolute word timings (seconds on the video timeline, as in timing.words). */
function captionsFromWords(words, fps, { maxWords = CAPTION_WORDS } = {}) {
  const groups = [];
  let cur = [];
  const flush = () => { if (cur.length) groups.push(cur); cur = []; };
  (words || []).forEach((w, i) => {
    if (cur.length && w.scene !== cur[0].scene) flush(); // never let a subtitle straddle a cut
    cur.push(w);
    if (cur.length >= maxWords || /[.!?;:]$/.test(w.text) || i === words.length - 1) flush();
  });
  // a one-word tail of the same sentence and scene joins the previous chunk (merge never crosses a scene)
  const out = mergeShortTails(groups, ends).map((c) => ({ text: c.map((w) => w.text).join(' '), from: Math.round(c[0].start * fps), to: Math.round((c[c.length - 1].end + 0.25) * fps) }));
  // no overlaps: a chunk ends when the next one starts
  for (let i = 0; i + 1 < out.length; i++) out[i].to = Math.min(out[i].to, out[i + 1].from);
  return out;
}

module.exports = { composeVideo, buildCaptions, captionsFromWords };
