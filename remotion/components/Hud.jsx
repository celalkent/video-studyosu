import React from 'react';
import { AbsoluteFill, useCurrentFrame, useVideoConfig } from 'remotion';
import { FONT_FAMILY } from '../theme';

const pad2 = (n) => String(n).padStart(2, '0');

// Arayüz detayları: köşede REC işareti, zaman damgası, ince ilerleme çubuğu ve vizör köşeleri.
export const Hud = ({ layout, palette }) => {
  const frame = useCurrentFrame();
  const { fps, durationInFrames, width, height } = useVideoConfig();
  const { pad, font } = layout.hud;
  const secs = Math.floor(frame / fps);
  const stamp = `${pad2(Math.floor(secs / 60))}:${pad2(secs % 60)}:${pad2(frame % fps)}`;
  const recOn = Math.floor(frame / (fps * 0.6)) % 2 === 0;
  const corner = 60 * layout.u;
  const cw = 4 * layout.u;
  const text = { fontFamily: FONT_FAMILY, fontWeight: 600, fontSize: font, color: palette.ink, letterSpacing: '0.08em', textShadow: `0 2px 0 ${palette.inkStroke}` };
  const corners = [
    [pad, pad, 1, 1], [width - pad, pad, -1, 1], [pad, height - pad, 1, -1], [width - pad, height - pad, -1, -1],
  ];
  return (
    <AbsoluteFill style={{ pointerEvents: 'none' }}>
      <svg width={width} height={height} style={{ position: 'absolute', inset: 0 }}>
        {corners.map(([x, y, sx, sy], i) => (
          <path key={i} d={`M ${x} ${y + sy * corner} L ${x} ${y} L ${x + sx * corner} ${y}`} stroke={palette.ink} strokeOpacity="0.7" strokeWidth={cw} fill="none" />
        ))}
      </svg>
      <div style={{ position: 'absolute', left: pad + corner * 0.5, top: pad + corner * 0.4, display: 'flex', alignItems: 'center', gap: font * 0.4, ...text }}>
        <div style={{ width: font * 0.7, height: font * 0.7, borderRadius: '50%', background: palette.rec, opacity: recOn ? 1 : 0.2 }} />
        REC
      </div>
      <div style={{ position: 'absolute', right: pad + corner * 0.5, top: pad + corner * 0.4, ...text }}>{stamp}</div>
      <div style={{ position: 'absolute', left: pad, right: pad, bottom: pad * 0.45, height: Math.max(3, 5 * layout.u), background: palette.ink, opacity: 0.18 }} />
      <div style={{ position: 'absolute', left: pad, bottom: pad * 0.45, height: Math.max(3, 5 * layout.u), width: (width - pad * 2) * (frame / Math.max(1, durationInFrames - 1)), background: palette.accent }} />
    </AbsoluteFill>
  );
};
