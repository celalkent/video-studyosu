import React from 'react';
import { AbsoluteFill } from 'remotion';
import { alpha, mix } from '../theme';
import { useEngine } from './ParallaxCamera';

// CinematicLighting: screen-space light and grade applied over the whole 2.5D stage (below the subtitles).
// All of it comes from the same lighting rig as the scene shading:
//   bloom      soft glow around the key light, breathing very slowly
//   split tone warm on the lit side, cool on the shadow side (soft-light: tints without darkening)
//   grounding  a gentle darkening toward the bottom and edges for contrast (multiply, never crushed black)
// CSS gradients only (no SVG filters): cheap at 1080p.
export const CinematicLighting = () => {
  const { rig, preset, t } = useEngine();
  const sx = Math.round(rig.sun.x * 100);
  const sy = Math.round(rig.sun.y * 100);
  const breathe = 0.9 + 0.1 * Math.sin(t * 0.5);
  const warm = mix(rig.key, '#ff9d4d', rig.cine ? 0.3 : 0.1);
  const cool = mix(rig.shadow, '#4f7fc8', 0.25);
  const angle = rig.lx > 0 ? 270 : 90; // gradient runs from the lit side to the shadow side
  const grade = preset.grade;
  const fill = { position: 'absolute', inset: '-6%', pointerEvents: 'none' };
  return (
    <AbsoluteFill style={{ pointerEvents: 'none' }}>
      <div style={{ ...fill, mixBlendMode: 'screen', opacity: 0.55 * preset.bloom * rig.bloom * breathe,
        background: `radial-gradient(circle at ${sx}% ${sy}%, ${alpha(mix(rig.key, '#ffffff', 0.4), 0.75)} 0%, ${alpha(rig.key, 0.22)} 22%, transparent 55%)` }} />
      <div style={{ ...fill, mixBlendMode: 'soft-light', opacity: 0.4 * grade,
        background: `linear-gradient(${angle}deg, ${alpha(warm, 0.9)} 0%, transparent 50%, ${alpha(cool, 0.9)} 100%)` }} />
      <div style={{ ...fill, mixBlendMode: 'multiply', opacity: 0.5 * grade,
        background: `linear-gradient(180deg, transparent 62%, ${alpha(mix(rig.shadow, '#ffffff', 0.35), 0.8)} 100%)` }} />
      <div style={{ ...fill, mixBlendMode: 'multiply', opacity: 0.45 * grade,
        background: `radial-gradient(ellipse at 50% 48%, transparent 58%, ${alpha(mix(rig.shadow, '#ffffff', 0.3), 0.85)} 100%)` }} />
    </AbsoluteFill>
  );
};
