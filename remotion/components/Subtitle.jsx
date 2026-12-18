import React from 'react';
import { AbsoluteFill, Easing, interpolate, useCurrentFrame } from 'remotion';
import { FONT_FAMILY } from '../theme';
import { fitFontSize, subtitleChunks } from '../layout';
import { subtitleState } from '../timeline';

// Dış çizgi: 8 yönlü gölge (her tarayıcıda aynı görünür)
function outline(color, w) {
  const d = [[1, 0], [-1, 0], [0, 1], [0, -1], [0.7, 0.7], [-0.7, 0.7], [0.7, -0.7], [-0.7, -0.7]];
  return d.map(([x, y]) => `${(x * w).toFixed(1)}px ${(y * w).toFixed(1)}px 0 ${color}`).join(', ');
}

// Which subtitle chunk a narration word belongs to: chunk boundaries by word share
// (TTS word tokens and the text's words may differ slightly, so position is used, not identity).
export function chunkForWord(chunks, wordIndex, wordCount) {
  const counts = chunks.map((c) => c.lines.join(' ').split(/\s+/).filter(Boolean).length);
  const total = counts.reduce((a, b) => a + b, 0) || 1;
  const pos = ((wordIndex + 0.5) / Math.max(1, wordCount)) * total;
  let acc = 0;
  for (let i = 0; i < counts.length; i++) {
    acc += counts[i];
    if (pos < acc) return i;
  }
  return counts.length - 1;
}

// Subtitle layer for the whole video: bottom centre, bold. It never leaves the screen; its text follows the
// narration word timings (scenes-timing.json). A long sentence group is split into chunks of at most two lines.
// Sade: flat plate; Sinematik: dark band from the bottom + outline.
export const VideoSubtitle = ({ timing, scenes, showNotes, layout, scale, palette, cinematic, nameOf = null }) => {
  const frame = useCurrentFrame();
  const { scene: si, wordIndex, wordCount } = subtitleState(frame, timing);
  const scene = scenes[si];
  const s = layout.subtitle;
  const { size, chunks } = subtitleChunks(scene.text, s.maxW, s.maxLines, s.base * scale);
  const ci = chunkForWord(chunks, wordIndex, wordCount);
  // Frame where this chunk appeared: the first word that maps to it (or the scene start)
  const sw = timing.words.filter((w) => w.scene === si);
  let chunkStart = timing.scenes[si].startFrame;
  for (let i = 0; i < sw.length; i++) {
    if (chunkForWord(chunks, i, sw.length) === ci) { chunkStart = Math.min(frame, Math.round(sw[i].start * timing.fps)); break; }
  }
  if (ci === 0) chunkStart = Math.max(chunkStart, timing.scenes[si].startFrame);
  const note = showNotes && scene.note ? scene.note : null;
  return (
    <Subtitle chunk={chunks[ci]} size={size} note={note} sinceChunk={frame - chunkStart} sinceScene={frame - timing.scenes[si].startFrame}
      layout={layout} scale={scale} palette={palette} cinematic={cinematic} speaker={nameOf ? nameOf(scene.speaker) : null} />
  );
};

export const Subtitle = ({ chunk, size, note, sinceChunk, sinceScene, layout, scale, palette, cinematic, speaker = null }) => {
  const s = layout.subtitle;
  const chunks = [chunk];
  const ci = 0;
  const appear = interpolate(sinceChunk, [0, 8], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.out(Easing.cubic) });
  const noteSize = note ? fitFontSize(note, s.maxW, 2, s.base * 0.6 * scale) : 0;
  const noteAppear = interpolate(sinceScene, [14, 24], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  const lineH = size * 1.18;
  // Diyalog: konuşan karakterin adı, metnin üstünde küçük bir etiket (anlatıcı satırında yok)
  const nameTag = speaker ? (
    <div style={{ fontSize: size * 0.6, fontWeight: 800, color: palette.plate, background: palette.accent, borderRadius: size, padding: `${size * 0.06}px ${size * 0.4}px`, alignSelf: 'center', opacity: interpolate(sinceScene, [0, 6], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }), letterSpacing: 0.4 }}>
      {speaker}
    </div>
  ) : null;
  const textBlock = (
    <div style={{ fontSize: size, fontWeight: 800, lineHeight: 1.18, color: palette.ink, textAlign: 'center', opacity: appear, transform: `translateY(${(1 - appear) * size * 0.25}px)`, textShadow: cinematic ? outline(palette.inkStroke, Math.max(3, size * 0.075)) : undefined }}>
      {chunks[ci].lines.map((l, i) => <div key={i}>{l}</div>)}
    </div>
  );
  const noteBlock = note ? (
    <div style={{ fontSize: noteSize, fontWeight: 500, lineHeight: 1.2, color: palette.note, textAlign: 'center', opacity: noteAppear, textShadow: cinematic ? outline(palette.inkStroke, Math.max(2, noteSize * 0.07)) : undefined }}>
      {note}
    </div>
  ) : null;

  if (cinematic) {
    const bandH = s.bottom + (lineH * s.maxLines + (note ? noteSize * 2.6 : 0)) * 1.7;
    return (
      <AbsoluteFill style={{ justifyContent: 'flex-end', alignItems: 'center', paddingBottom: s.bottom, fontFamily: FONT_FAMILY }}>
        <div style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: bandH, background: `linear-gradient(to top, ${palette.plate} 0%, ${palette.plate}dd 50%, transparent 100%)` }} />
        <div style={{ position: 'relative', maxWidth: s.maxW, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: size * 0.25 }}>
          {nameTag}
          {textBlock}
          {noteBlock}
        </div>
      </AbsoluteFill>
    );
  }
  return (
    <AbsoluteFill style={{ justifyContent: 'flex-end', alignItems: 'center', paddingBottom: s.bottom, fontFamily: FONT_FAMILY }}>
      <div style={{ background: palette.plate, borderRadius: size * 0.45, padding: `${size * 0.32}px ${size * 0.55}px`, maxWidth: s.maxW + size * 1.1, minHeight: lineH * Math.min(2, chunks[ci].lines.length), display: 'flex', flexDirection: 'column', alignItems: 'center', gap: size * 0.2 }}>
        {nameTag}
        {textBlock}
        {noteBlock}
      </div>
    </AbsoluteFill>
  );
};
