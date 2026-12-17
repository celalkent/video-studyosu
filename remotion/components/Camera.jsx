import React from 'react';
import { AbsoluteFill, Easing, interpolate, useCurrentFrame } from 'remotion';

// Continuous camera for the whole video: a slow zoom plus a gentle sideways drift.
// It runs across scene changes (it is never reset at a cut). strength: lighter in the Sade style.
export function cameraAt(frame, totalFrames, strength = 1) {
  const t = interpolate(frame, [0, Math.max(1, totalFrames)], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.inOut(Easing.sin) });
  const scale = 1 + 0.08 * t * strength;
  const x = Math.sin(t * Math.PI * 1.5) * 24 * strength;
  return { scale, x };
}

export const Camera = ({ totalFrames, children, strength = 1, depth = 1 }) => {
  const frame = useCurrentFrame();
  const { scale, x } = cameraAt(frame, totalFrames, strength);
  // depth: nearer layers move a little more (parallax)
  return (
    <AbsoluteFill style={{ transform: `translateX(${x * depth}px) scale(${1 + (scale - 1) * depth})`, transformOrigin: '50% 55%' }}>
      {children}
    </AbsoluteFill>
  );
};
