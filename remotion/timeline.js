// Timeline for one continuous narration. CommonJS: used by the server (timing, scenes-timing.json)
// and by the video (layer opacity, subtitle position), so both sides compute the same frames.
//
// Model:
//   - The narration is ONE audio file: scene segments back to back, no gap between sentences.
//   - A scene is a group of sentences on one subject. It starts at the first word of its group.
//   - Background, vignette, grain and subtitle are constant layers; only the illustration layer
//     changes per scene, with a 0.5 s crossfade.

const XFADE_SEC = 0.5;

const round3 = (x) => Math.round(x * 1000) / 1000;
const clamp01 = (x) => Math.min(1, Math.max(0, x));
const splitWords = (text) => String(text || '').split(/\s+/).filter(Boolean);

// Word timings when the provider gives none: the segment is shared out by character count.
function estimateWords(text, seconds) {
  const words = splitWords(text);
  const weights = words.map((w) => w.length + 1);
  const total = weights.reduce((a, b) => a + b, 0) || 1;
  let t = 0;
  return words.map((w, i) => {
    const d = (seconds * weights[i]) / total;
    const r = { text: w, start: round3(t), end: round3(t + d) };
    t += d;
    return r;
  });
}

// segments[i]: { text, seconds, words?: [{ text, start, end }] }  (times inside the segment's own audio)
// duration: seconds chosen in the panel.
// Fitting to the chosen duration:
//   - longer:  the whole narration is sped up (at most maxSpeedup); past that the video gets longer
//   - shorter, within maxDeviation: the last frame is held a little longer
//   - shorter, past maxDeviation: scenes are stretched proportionally (pauses between scene groups)
// Returns times in VIDEO seconds and frames.
function buildTimeline(segments, duration, opts = {}) {
  const { fps = 30, lead = 0.15, tail = 0.45, maxSpeedup = 1.25, maxDeviation = 0.1 } = opts;
  const n = segments.length;
  const speech = segments.reduce((a, s) => a + s.seconds, 0);
  const natural = lead + speech + tail;
  const deviation = duration > 0 ? (natural - duration) / duration : 0;
  const pct = Math.round(Math.abs(deviation) * 100);
  let rate = 1;
  let hold = 0;
  let gaps = segments.map(() => 0);
  let warning = null;

  if (natural > duration + 1e-6) {
    const room = Math.max(0.1, duration - lead - tail);
    rate = Math.min(maxSpeedup, speech / room);
    rate = Math.round(rate * 1000) / 1000;
    if (deviation > maxDeviation + 1e-9) {
      const total = lead + speech / rate + tail;
      warning = Math.abs(total - duration) / duration > maxDeviation + 1e-9
        ? `Seslendirme seçilen süreden %${pct} uzun çıktı. Anlatım en fazla %${Math.round((maxSpeedup - 1) * 100)} hızlandırıldı ve video ${Math.round(total)} saniye oldu (seçilen: ${duration} sn).`
        : `Seslendirme seçilen süreden %${pct} uzun çıktı. Sahne süreleri orantılı olarak kısaltıldı ve anlatım %${Math.round((rate - 1) * 100)} hızlandırıldı.`;
    }
  } else if (natural < duration - 1e-6) {
    const short = duration - natural;
    if (-deviation <= maxDeviation + 1e-9 || speech <= 0) hold = short;
    else {
      gaps = segments.map((s) => (short * s.seconds) / speech);
      warning = `Seslendirme seçilen süreden %${pct} kısa çıktı. Sahne süreleri orantılı olarak uzatıldı.`;
    }
  }

  // Video time of a point in the joined audio file
  const vt = (x) => lead + x / rate;
  let cursor = 0;
  const words = [];
  const scenes = [];
  let estimated = false;
  segments.forEach((s, i) => {
    let ws = Array.isArray(s.words) && s.words.length ? s.words : null;
    if (!ws) { ws = estimateWords(s.text, s.seconds); estimated = true; }
    const segStart = cursor;
    const first = words.length;
    for (const w of ws) words.push({ text: w.text, start: round3(vt(segStart + w.start)), end: round3(vt(segStart + w.end)), scene: i });
    const sceneWords = words.slice(first);
    scenes.push({
      index: i,
      text: s.text,
      // a scene starts at the first word of its sentence group (scene 0 starts at frame 0)
      start: i === 0 ? 0 : sceneWords.length ? sceneWords[0].start : round3(vt(segStart)),
      speechStart: sceneWords.length ? sceneWords[0].start : round3(vt(segStart)),
      speechEnd: sceneWords.length ? sceneWords[sceneWords.length - 1].end : round3(vt(segStart + s.seconds)),
      audioStart: round3(segStart), // where the segment starts in the joined audio file
      gapAfter: round3(gaps[i]),
    });
    cursor += s.seconds + gaps[i];
  });

  let totalSec = lead + cursor / rate + tail + hold;
  // Within tolerance the video is exactly the chosen length
  if (!warning && Math.abs(totalSec - duration) / Math.max(duration, 1e-6) <= maxDeviation + 1e-9) totalSec = duration;
  const totalFrames = Math.max(1, Math.round(totalSec * fps));
  scenes.forEach((sc, i) => {
    sc.startFrame = Math.round(sc.start * fps);
    sc.endFrame = i < n - 1 ? Math.round(scenes[i + 1].start * fps) : totalFrames;
    sc.end = round3(sc.endFrame / fps);
    sc.seconds = round3((sc.endFrame - sc.startFrame) / fps);
  });
  return {
    fps, rate, lead, xfade: XFADE_SEC,
    total: round3(totalFrames / fps), totalFrames,
    deviation: round3(deviation), warning, estimated,
    scenes, words,
  };
}

// Timeline without narration: scene lengths from the script, words estimated over each scene.
function silentTimeline(sceneList, fps = 30) {
  let t = 0;
  const words = [];
  const scenes = sceneList.map((s, i) => {
    const start = t;
    t += s.seconds;
    for (const w of estimateWords(s.text, s.seconds)) words.push({ text: w.text, start: round3(start + w.start), end: round3(start + w.end), scene: i });
    return { index: i, text: s.text, start: round3(start), speechStart: round3(start), speechEnd: round3(t), audioStart: 0, gapAfter: 0 };
  });
  const totalFrames = Math.max(1, Math.round(t * fps));
  scenes.forEach((sc, i) => {
    sc.startFrame = Math.round(sc.start * fps);
    sc.endFrame = i < scenes.length - 1 ? Math.round(scenes[i + 1].start * fps) : totalFrames;
    sc.end = round3(sc.endFrame / fps);
    sc.seconds = round3((sc.endFrame - sc.startFrame) / fps);
  });
  return { fps, rate: 1, lead: 0, xfade: XFADE_SEC, total: round3(totalFrames / fps), totalFrames, deviation: 0, warning: null, estimated: true, scenes, words };
}

// Opacity of every layer at a frame. Constant layers are always 1; illustration layers crossfade:
// the next scene (drawn on top) fades in over [start, start + xf]; the previous one stays fully drawn
// underneath until the next is opaque, then it is removed. Visually new*a + old*(1-a): a crossfade, but the
// shared characters never dip to half opacity (no see-through "ghost" in the middle of the transition).
function layerOpacities(frame, timing) {
  const xf = Math.max(1, Math.round((timing.xfade || XFADE_SEC) * timing.fps));
  const last = timing.scenes.length - 1;
  const illustrations = timing.scenes.map((sc, i) => {
    if (frame < sc.startFrame) return 0;
    if (i < last && frame >= sc.endFrame + xf) return 0;
    return i === 0 ? 1 : clamp01((frame - sc.startFrame) / xf);
  });
  return { background: 1, vignette: 1, grain: 1, subtitle: 1, illustrations };
}

// Scene whose sentence group is being spoken at this frame
function activeScene(frame, timing) {
  let k = 0;
  for (let i = 0; i < timing.scenes.length; i++) if (frame >= timing.scenes[i].startFrame) k = i;
  return k;
}

// How far the narration is inside the active scene: { scene, wordIndex, wordCount }
function subtitleState(frame, timing) {
  const scene = activeScene(frame, timing);
  const t = frame / timing.fps;
  const ws = timing.words.filter((w) => w.scene === scene);
  let wordIndex = 0;
  for (let i = 0; i < ws.length; i++) if (t >= ws[i].start) wordIndex = i;
  return { scene, wordIndex, wordCount: ws.length };
}

// Subtitle chunks (arrays of words) -> a one-word chunk is glued onto the previous chunk when both belong
// to the same sentence and scene (the previous chunk does not end a sentence; `ends(word)` says so).
// Words may carry `.scene`; chunks never merge across scenes. A merged chunk may exceed the cap by one.
function mergeShortTails(chunks, ends, minWords = 2) {
  const out = [];
  for (const c of chunks) {
    const prev = out[out.length - 1];
    if (prev && c.length < minWords && !ends(prev[prev.length - 1]) && prev[0].scene === c[0].scene) prev.push(...c);
    else out.push(c);
  }
  return out;
}

// SRT subtitles for the whole video from the word timings: one cue per sentence (long sentences are cut
// every maxWords words). Times are video times, so they match the rendered MP4 (lead and speed-up included).
function toSrt(timing, maxWords = 9) {
  const ts = (s) => {
    const ms = Math.max(0, Math.round(s * 1000));
    const p = (n, w = 2) => String(n).padStart(w, '0');
    return `${p(Math.floor(ms / 3600000))}:${p(Math.floor(ms / 60000) % 60)}:${p(Math.floor(ms / 1000) % 60)},${p(ms % 1000, 3)}`;
  };
  const groups = [];
  let cur = [];
  const flush = () => { if (cur.length) groups.push(cur); cur = []; };
  timing.words.forEach((w, i) => {
    const next = timing.words[i + 1];
    cur.push(w);
    if (/[.!?…]["')]?$/.test(w.text) || cur.length >= maxWords || !next || next.scene !== w.scene) flush();
  });
  const cues = mergeShortTails(groups, (w) => /[.!?…]["')]?$/.test(w.text));
  return cues.map((c, i) => `${i + 1}\n${ts(c[0].start)} --> ${ts(c[c.length - 1].end)}\n${c.map((w) => w.text).join(' ')}\n`).join('\n');
}

module.exports = { XFADE_SEC, toSrt, mergeShortTails, estimateWords, buildTimeline, silentTimeline, layerOpacities, activeScene, subtitleState, splitWords };
