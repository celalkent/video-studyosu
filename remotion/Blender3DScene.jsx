import React from 'react';
import { AbsoluteFill, Audio, Easing, Img, interpolate, Sequence, useCurrentFrame, useVideoConfig } from 'remotion';
import { ensureFont } from './fonts';
import { FONT_FAMILY } from './theme';

// Final cut for one or more Blender-rendered 3D shots: the PNG frame sequences are played back
// frame-accurately (the files are served over a local HTTP server during the render), with
// narration, subtitles, background music and fade/crossfade transitions on top.
//
// props: {
//   shots: [{ baseUrl, prefix: 'f_', digits: 4, frames, startFrame?: 1 }],
//   crossfade: frames between shots, fadeIn, fadeOut,
//   captions: [{ text, from, to }] (frames),  title: { text, subtitle, from, to },
//   narration: { src, volume, from }, music: { src, volume }
// }

const pad = (n, d) => String(n).padStart(d, '0');

export const blenderDuration = (props) => {
  const shots = props.shots || [];
  const xf = props.crossfade || 0;
  const total = shots.reduce((s, sh) => s + sh.frames, 0) - xf * Math.max(0, shots.length - 1);
  return Math.max(1, total + (props.tail || 0));
};

function Shot({ shot, from, length, crossfade, isFirst, isLast }) {
  const frame = useCurrentFrame(); // local to the Sequence
  const idx = Math.min(shot.frames - 1, Math.max(0, frame));
  const src = `${shot.baseUrl}/${shot.prefix || 'f_'}${pad((shot.startFrame || 1) + idx, shot.digits || 4)}.png`;
  const fadeIn = isFirst || !crossfade ? 1 : interpolate(frame, [0, crossfade], [0, 1], { extrapolateRight: 'clamp' });
  const fadeOut = isLast || !crossfade ? 1 : interpolate(frame, [length - crossfade, length], [1, 0], { extrapolateLeft: 'clamp' });
  return (
    <AbsoluteFill style={{ opacity: Math.min(fadeIn, fadeOut) }}>
      <Img src={src} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
    </AbsoluteFill>
  );
}

function Caption({ text, from, to }) {
  const frame = useCurrentFrame();
  const { width } = useVideoConfig();
  const t = interpolate(frame, [from, from + 6, to - 6, to], [0, 1, 1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  const y = interpolate(t, [0, 1], [14, 0], { easing: Easing.out(Easing.cubic) });
  return (
    <div style={{
      position: 'absolute', left: '8%', right: '8%', bottom: '7%', textAlign: 'center', opacity: t, transform: `translateY(${y}px)`,
      fontFamily: FONT_FAMILY, fontWeight: 700, fontSize: Math.round(width / 34), lineHeight: 1.25, color: '#fff',
      textShadow: '0 2px 14px rgba(0,0,0,0.65), 0 0 2px rgba(0,0,0,0.9)',
    }}>
      <span style={{ background: 'rgba(12,16,22,0.42)', padding: '0.18em 0.55em', borderRadius: 12, boxDecorationBreak: 'clone', WebkitBoxDecorationBreak: 'clone' }}>{text}</span>
    </div>
  );
}

function TitleCard({ text, subtitle, from, to }) {
  const frame = useCurrentFrame();
  const { width } = useVideoConfig();
  const t = interpolate(frame, [from, from + 10, to - 10, to], [0, 1, 1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  return (
    <div style={{ position: 'absolute', left: '6%', top: '8%', opacity: t, fontFamily: FONT_FAMILY, color: '#fff', textShadow: '0 2px 16px rgba(0,0,0,0.55)' }}>
      <div style={{ fontSize: Math.round(width / 52), fontWeight: 600, letterSpacing: '0.18em', textTransform: 'uppercase', opacity: 0.85 }}>{subtitle}</div>
      <div style={{ fontSize: Math.round(width / 26), fontWeight: 800, marginTop: 6 }}>{text}</div>
    </div>
  );
}

export const Blender3DScene = (props) => {
  ensureFont();
  const frame = useCurrentFrame();
  const { durationInFrames } = useVideoConfig();
  const { shots = [], crossfade = 0, fadeIn = 12, fadeOut = 15, captions = [], title, narration, music } = props;
  let cursor = 0;
  const placed = shots.map((shot, i) => {
    const from = cursor;
    cursor += shot.frames - crossfade;
    return { shot, from, length: shot.frames, i };
  });
  const black = Math.max(
    interpolate(frame, [0, fadeIn], [1, 0], { extrapolateRight: 'clamp' }),
    interpolate(frame, [durationInFrames - fadeOut, durationInFrames], [0, 1], { extrapolateLeft: 'clamp' }),
  );
  const musicVolume = (f) => (music?.volume ?? 0.15) * Math.min(
    interpolate(f, [0, 20], [0, 1], { extrapolateRight: 'clamp' }),
    interpolate(f, [durationInFrames - 30, durationInFrames], [1, 0], { extrapolateLeft: 'clamp' }),
  );
  return (
    <AbsoluteFill style={{ backgroundColor: '#000' }}>
      {placed.map(({ shot, from, length, i }) => (
        <Sequence key={i} from={from} durationInFrames={length}>
          <Shot shot={shot} from={from} length={length} crossfade={crossfade} isFirst={i === 0} isLast={i === placed.length - 1} />
        </Sequence>
      ))}
      {title ? <TitleCard {...title} /> : null}
      {captions.map((c, i) => (frame >= c.from - 1 && frame <= c.to + 1 ? <Caption key={i} {...c} /> : null))}
      <AbsoluteFill style={{ backgroundColor: '#000', opacity: black, pointerEvents: 'none' }} />
      {narration?.src ? (
        <Sequence from={narration.from || 0}>
          <Audio src={narration.src} volume={narration.volume ?? 1} playbackRate={narration.rate || 1} />
        </Sequence>
      ) : null}
      {music?.src ? <Audio src={music.src} volume={musicVolume} /> : null}
    </AbsoluteFill>
  );
};
