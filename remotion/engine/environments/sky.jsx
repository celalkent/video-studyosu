import React from 'react';
import { mix } from '../../theme';
import { Cloud, rnd } from './primitives';
import { gurl } from '../shading';

const f2 = (v) => Math.round(v * 100) / 100;

// Sky gradient with overscan (camera roll and crane never reveal an edge) and the key light's sun/halo.
export const SkyFill = ({ E, sun = true, horizonGlow = true }) => {
  const { g, rig } = E;
  const [top, mid, bottom] = rig.sky;
  const sx = g.W * rig.sun.x;
  const sy = g.H * rig.sun.y;
  const r = 70 * g.u;
  return (
    <g>
      <defs>
        <linearGradient id={`e25-sky${E.ns || ''}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={top} />
          <stop offset="0.55" stopColor={mid} />
          <stop offset="1" stopColor={bottom} />
        </linearGradient>
      </defs>
      <rect x={-g.W * 0.5} y={-g.H * 0.4} width={g.W * 2} height={g.hy + g.H * 0.4 + 4 * g.u} fill={`url(#e25-sky${E.ns || ''})`} />
      <rect x={-g.W * 0.5} y={g.hy} width={g.W * 2} height={g.H * 1.2} fill={bottom} />
      {horizonGlow ? <ellipse cx={sx} cy={g.hy} rx={g.W * 0.9} ry={g.H * 0.12} fill={gurl('glow')} opacity={0.35 * rig.bloom} /> : null}
      {sun ? (
        <g>
          <circle cx={sx} cy={sy} r={r * 6} fill={gurl('glow')} opacity={0.55 * rig.bloom} />
          <circle cx={sx} cy={sy} r={r * 1.6} fill={gurl('glow')} opacity="0.9" />
          <circle cx={sx} cy={sy} r={r} fill={mix(rig.key, '#ffffff', 0.55)} />
        </g>
      ) : null}
    </g>
  );
};

// A deck of clouds drifting sideways and wrapping around (deterministic). y in screen px, s: size.
export const CloudDeck = ({ E, count, y0, y1, s, speed, seed, opacity = 1, color = '#ffffff' }) => {
  const { g, t } = E;
  const span = g.W * 1.8;
  return (
    <g>
      {Array.from({ length: count }).map((_, i) => {
        const base = rnd(seed + i * 3) * span;
        const x = ((((base + t * speed * g.u * (0.7 + rnd(seed + i) * 0.6)) % span) + span) % span) - g.W * 0.4;
        const y = y0 + (y1 - y0) * rnd(seed + i * 5);
        const sc = s * g.u * (0.7 + rnd(seed + i * 7) * 0.6);
        return <Cloud key={i} x={f2(x)} y={f2(y)} s={sc} color={color} opacity={opacity} seed={seed + i + (E.vseed || 0)} />;
      })}
    </g>
  );
};

// Star field: twinkling points; size and count per depth layer give the star parallax of space scenes.
export const Stars = ({ E, count, seed, size, twinkle = 1, area }) => {
  const { g, t, rig } = E;
  const [x0, y0, w, h] = area || [-g.W * 0.3, -g.H * 0.3, g.W * 1.6, g.H * 1.2];
  const c = mix(rig.key, '#ffffff', 0.7);
  return (
    <g>
      {Array.from({ length: count }).map((_, i) => {
        const a = 0.35 + 0.65 * Math.abs(Math.sin(t * (0.8 + rnd(seed + i) * 2) * twinkle + i));
        const r = size * g.u * (0.4 + rnd(seed + i * 9) * 0.9);
        const x = x0 + rnd(seed + i * 3) * w;
        const y = y0 + rnd(seed + i * 7) * h;
        return (
          <g key={i}>
            <circle cx={f2(x)} cy={f2(y)} r={f2(r)} fill={c} fillOpacity={a} />
            {r > 2.6 * g.u ? <path d={`M ${f2(x - r * 3)} ${f2(y)} H ${f2(x + r * 3)} M ${f2(x)} ${f2(y - r * 3)} V ${f2(y + r * 3)}`} stroke={c} strokeOpacity={a * 0.5} strokeWidth={f2(r * 0.3)} /> : null}
          </g>
        );
      })}
    </g>
  );
};

// Nebula: overlapping soft colour clouds (radial gradients, no blur filter) breathing slowly
export const Nebula = ({ E, blobs, seed }) => {
  const { g, t } = E;
  return (
    <g style={{ mixBlendMode: 'screen' }}>
      <defs>
        {blobs.map((b, i) => (
          <radialGradient key={i} id={`e25-neb-${seed}-${i}${E.ns || ''}`}>
            <stop offset="0" stopColor={b.color} stopOpacity={b.a} />
            <stop offset="0.5" stopColor={b.color} stopOpacity={b.a * 0.4} />
            <stop offset="1" stopColor={b.color} stopOpacity="0" />
          </radialGradient>
        ))}
      </defs>
      {blobs.map((b, i) => (
        <ellipse key={i} cx={f2(g.W * b.x + Math.sin(t * 0.1 + i) * 20 * g.u)} cy={f2(g.H * b.y)} rx={f2(g.W * b.r * (1 + 0.04 * Math.sin(t * 0.3 + i)))} ry={f2(g.W * b.r * 0.6)}
          fill={`url(#e25-neb-${seed}-${i}${E.ns || ''})`} transform={`rotate(${b.rot || 0} ${f2(g.W * b.x)} ${f2(g.H * b.y)})`} />
      ))}
    </g>
  );
};
