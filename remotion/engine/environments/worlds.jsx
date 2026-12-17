import React from 'react';
import { mix } from '../../theme';
import { gurl } from '../shading';
import { Material } from '../MaterialRenderer';
import { FogBand, Particles, Planet, Rock, Shafts, pts, rnd } from './primitives';
import { Nebula, SkyFill, Stars } from './sky';
import { fgY } from './outdoor';

// Underwater (ocean) and space environments.
const f2 = (v) => Math.round(v * 100) / 100;

// Water surface seen from below: bright wavy band that moves
const Surface = ({ E }) => {
  const { g, t, rig } = E;
  const y = -g.H * 0.02;
  const n = 24;
  const wave = (ph, amp) => {
    let d = `M ${-g.W * 0.5} ${y - 40 * g.u}`;
    for (let i = 0; i <= n; i++) {
      const x = -g.W * 0.5 + (g.W * 2 * i) / n;
      d += ` L ${f2(x)} ${f2(y + Math.sin(i * 1.3 + t * 1.2 + ph) * amp)}`;
    }
    return `${d} L ${g.W * 1.5} ${y - 40 * g.u} Z`;
  };
  return (
    <g>
      <path d={wave(0, 18 * g.u)} fill={mix(rig.key, '#ffffff', 0.4)} fillOpacity="0.55" transform={`translate(0 ${30 * g.u})`} />
      <path d={wave(2, 12 * g.u)} fill={mix(rig.key, '#ffffff', 0.6)} fillOpacity="0.5" transform={`translate(0 ${12 * g.u})`} />
    </g>
  );
};

const Kelp = ({ x, y, h, s, color, t, seed = 0 }) => {
  const segs = 8;
  let d = `M ${f2(x)} ${f2(y)}`;
  const leaves = [];
  let px = x;
  for (let i = 1; i <= segs; i++) {
    const k = i / segs;
    const nx = x + Math.sin(t * 0.9 + k * 2.6 + seed) * 26 * s * k;
    const ny = y - h * k;
    d += ` Q ${f2((px + nx) / 2 + 10 * s)} ${f2(ny + h / segs / 2)} ${f2(nx)} ${f2(ny)}`;
    leaves.push(<ellipse key={i} cx={f2(nx + (i % 2 ? 20 : -20) * s)} cy={f2(ny + 10 * s)} rx={f2(10 * s)} ry={f2(32 * s)} fill={color} transform={`rotate(${i % 2 ? 40 : -40} ${f2(nx)} ${f2(ny)})`} />);
    px = nx;
  }
  return <g><path d={d} stroke={color} strokeWidth={9 * s} fill="none" strokeLinecap="round" />{leaves}</g>;
};

const Fish = ({ x, y, s, color, dir = 1, t, i = 0 }) => {
  const tail = Math.sin(t * 8 + i) * 8 * s;
  return (
    <g transform={dir < 0 ? `translate(${f2(2 * x)} 0) scale(-1 1)` : undefined}>
      <path d={`M ${x - 34 * s} ${y} L ${x - 56 * s} ${y - 16 * s + tail} L ${x - 56 * s} ${y + 16 * s + tail} Z`} fill={color} />
      <ellipse cx={x} cy={y} rx={40 * s} ry={20 * s} fill={color} />
      <ellipse cx={x} cy={y} rx={40 * s} ry={20 * s} fill={gurl('sh-sphere')} />
      <circle cx={x + 22 * s} cy={y - 5 * s} r={4 * s} fill="#10202a" />
    </g>
  );
};

const School = ({ E, count, y, spread, s, speed, seed, color, d }) => {
  const { g, t, rig } = E;
  const span = g.W * 2;
  return (
    <g>
      {Array.from({ length: count }).map((_, i) => {
        const dir = seed % 2 ? -1 : 1;
        const x = ((((rnd(seed + i) * g.W * 0.4 + dir * t * speed * g.u) % span) + span) % span) - g.W * 0.5;
        const yy = y + (rnd(seed + i * 3) - 0.5) * spread + Math.sin(t * 1.4 + i) * 8 * g.u;
        return <Fish key={i} x={x + rnd(seed + i * 5) * 120 * g.u} y={yy} s={s * (0.8 + rnd(seed + i * 7) * 0.4)} color={rig.air(color, d)} dir={dir} t={t} i={i} />;
      })}
    </g>
  );
};

// Coral: branching coral, brain coral, sea fan
const Coral = ({ E, x, y, s, color, kind, d, seed = 0 }) => {
  const { rig, t } = E;
  const c = rig.air(color, d);
  if (kind === 'brain') {
    return (
      <g>
        <ellipse cx={x} cy={y} rx={110 * s} ry={14 * s} fill={gurl('contact')} />
        <path d={`M ${x - 100 * s} ${y} A ${100 * s} ${90 * s} 0 0 1 ${x + 100 * s} ${y} Z`} fill={c} />
        {[0.3, 0.55, 0.8].map((k, i) => <path key={i} d={`M ${x - 90 * s * k} ${y - 4 * s} Q ${x} ${y - 160 * s * k} ${x + 90 * s * k} ${y - 4 * s}`} stroke={rig.shade(c, 0.3)} strokeWidth={5 * s} fill="none" />)}
        <path d={`M ${x - 100 * s} ${y} A ${100 * s} ${90 * s} 0 0 1 ${x + 100 * s} ${y} Z`} fill={gurl('sh-sphere')} />
      </g>
    );
  }
  if (kind === 'fan') {
    const sway = Math.sin(t * 0.8 + seed) * 3;
    return (
      <g transform={`rotate(${f2(sway)} ${x} ${y})`}>
        <path d={`M ${x} ${y} C ${x - 160 * s} ${y - 120 * s} ${x - 120 * s} ${y - 300 * s} ${x} ${y - 290 * s} C ${x + 120 * s} ${y - 300 * s} ${x + 160 * s} ${y - 120 * s} ${x} ${y} Z`} fill={c} fillOpacity="0.85" />
        {[-0.7, -0.35, 0, 0.35, 0.7].map((k, i) => <path key={i} d={`M ${x} ${y} Q ${x + k * 60 * s} ${y - 150 * s} ${x + k * 110 * s} ${y - 260 * s}`} stroke={rig.shade(c, 0.35)} strokeWidth={4 * s} fill="none" />)}
      </g>
    );
  }
  const branch = (bx, by, a, len, depth) => {
    if (depth === 0) return [];
    const ex = bx + Math.sin(a) * len;
    const ey = by - Math.cos(a) * len;
    return [
      <line key={`${f2(bx)}-${f2(by)}-${depth}-${f2(a)}`} x1={f2(bx)} y1={f2(by)} x2={f2(ex)} y2={f2(ey)} stroke={c} strokeWidth={f2(14 * s * depth * 0.5)} strokeLinecap="round" />,
      ...branch(ex, ey, a - 0.45, len * 0.72, depth - 1),
      ...branch(ex, ey, a + 0.4, len * 0.7, depth - 1),
    ];
  };
  return <g>{branch(x, y, -0.1, 90 * s, 4)}</g>;
};

// --- OCEAN (underwater): surface light, far rocks, kelp forest, fish schools, reef, kelp, bubbles ----------
export function deniz(E) {
  const { p } = E;
  const corals = [p.accent, '#ff8c69', '#f2c14e', p.palette[2] || '#e86a8a', '#9b6bd6'];
  return {
    ground: { kind: 'sand', near: '#d9c08f', far: '#6aa6b8' },
    layers: [
      { key: 'water', d: 300, sky: true, blur: false, entrance: false, draw: (E) => <g><SkyFill E={E} sun={false} horizonGlow={false} /><Surface E={E} /></g> },
      { key: 'rays', d: 40, sky: true, fx: true, blur: false, entrance: false, draw: (E) => <Shafts ox={E.g.W * E.rig.sun.x} oy={-E.g.H * 0.08} angle={8} spread={44} length={E.g.H * 1.15} count={7} width={70 * E.g.u} t={E.t} opacity={0.45 * E.rig.bloom} seed={8} /> },
      {
        key: 'rocks-far', d: 22, draw: (E, L) => (
          <g fill={E.rig.air('#36687e', L.d)}>
            <path d={`M ${-E.g.W * 0.4} ${L.gy} Q ${E.g.W * 0.0} ${L.gy - E.g.hy * 0.45} ${E.g.W * 0.25} ${L.gy - E.g.hy * 0.3} T ${E.g.W * 0.55} ${L.gy - E.g.hy * 0.15} Q ${E.g.W * 0.8} ${L.gy - E.g.hy * 0.5} ${E.g.W * 1.4} ${L.gy} Z`} />
          </g>
        ),
      },
      { key: 'school-far', d: 14, draw: (E, L) => <School E={E} count={9} y={E.g.hy * 0.55} spread={E.g.hy * 0.2} s={0.45 * E.g.u} speed={30} seed={3 + (E.vseed || 0)} color="#cfe7f0" d={L.d} /> },
      {
        key: 'kelp-far', d: 10, draw: (E, L) => (
          <g>{Array.from({ length: 9 }).map((_, i) => <Kelp key={i} x={-E.g.W * 0.2 + i * E.g.W * 0.18} y={L.gy} h={E.g.hy * (0.6 + rnd(i) * 0.5)} s={0.6 * E.g.u} color={E.rig.air('#2f6b4f', L.d)} t={E.t} seed={i + (E.vseed || 0)} />)}</g>
        ),
      },
      { key: 'fog', d: 8, fx: true, blur: false, draw: (E, L) => <FogBand y={L.gy - E.g.hy * 0.1} h={E.g.hy * 0.5} x0={-E.g.W} x1={E.g.W * 2} t={E.t} opacity={0.7} /> },
      {
        key: 'reef', d: 5.4, draw: (E, L) => {
          const k = E.g.u * L.k;
          return (
            <g>
              <Rock x={L.x(E.g.W * 0.1)} y={L.gy} s={1.8 * k} color="#5d7a86" d={L.d} seed={2 + (E.vseed || 0)} />
              <Rock x={L.x(E.g.W * 0.9)} y={L.gy} s={2.1 * k} color="#5d7a86" d={L.d} seed={5 + (E.vseed || 0)} />
              <Coral E={E} x={L.x(E.g.W * 0.06)} y={L.gy - 90 * k} s={1.6 * k} color={corals[0]} d={L.d} />
              <Coral E={E} x={L.x(E.g.W * 0.32)} y={L.gy} s={1.4 * k} color={corals[1]} kind="brain" d={L.d} />
              <Coral E={E} x={L.x(E.g.W * 0.62)} y={L.gy} s={1.5 * k} color={corals[3]} kind="fan" d={L.d} seed={1 + (E.vseed || 0)} />
              <Coral E={E} x={L.x(E.g.W * 0.92)} y={L.gy - 110 * k} s={1.7 * k} color={corals[2]} d={L.d} />
            </g>
          );
        },
      },
      { key: 'school', d: 4.2, min: 1, draw: (E, L) => <School E={E} count={4} y={E.g.hy * 0.75} spread={E.g.hy * 0.3} s={1.1 * E.g.u * L.k} speed={60} seed={8 + (E.vseed || 0)} color={p.accent} d={L.d} /> },
      {
        key: 'kelp', d: 3.4, draw: (E, L) => (
          <g>
            <Kelp x={L.x(-E.g.W * 0.05)} y={L.gy} h={E.g.hy * 1.1} s={1.3 * E.g.u * L.k} color={E.rig.grade('#3d7f55')} t={E.t} seed={2 + (E.vseed || 0)} />
            <Kelp x={L.x(E.g.W * 1.04)} y={L.gy} h={E.g.hy * 1.2} s={1.3 * E.g.u * L.k} color={E.rig.grade('#3d7f55')} t={E.t} seed={5 + (E.vseed || 0)} />
            <Coral E={E} x={L.x(E.g.W * 0.16)} y={L.gy} s={1.2 * E.g.u * L.k} color={corals[4]} kind="brain" d={L.d} />
          </g>
        ),
      },
      {
        key: 'bubbles', d: 2.5, fx: true, blur: false,
        draw: (E) => <Particles count={Math.max(8, E.preset.particles)} seed={21} area={[-E.g.W * 0.05, 0, E.g.W * 1.1, E.g.H]} t={E.t} size={5 * E.g.u} kind="bubble" color={mix(E.rig.key, '#ffffff', 0.5)} rise={45} opacity={0.6} />,
      },
      {
        key: 'fg', d: 1.34, draw: (E, L) => {
          const y = fgY(E, L);
          return (
            <g>
              <Kelp x={-E.g.W * 0.04} y={y} h={E.g.H * 0.55} s={2.2 * E.g.u * L.k} color={E.rig.grade('#2f6b4f')} t={E.t} seed={9 + (E.vseed || 0)} />
              <Coral E={E} x={E.g.W * 1.06} y={y} s={0.75 * E.g.u * L.k} color={corals[1]} kind="fan" d={L.d} seed={4 + (E.vseed || 0)} />
            </g>
          );
        },
      },
    ],
  };
}

// Asteroid: tumbling rock (stone material) drifting slowly
const Asteroid = ({ E, x, y, r, seed }) => {
  const { t, rig } = E;
  const rot = t * (8 + rnd(seed) * 10) * (seed % 2 ? 1 : -1);
  const outline = Array.from({ length: 9 }).map((_, i) => {
    const a = (i / 9) * Math.PI * 2;
    const rr = r * (0.75 + rnd(seed * 13 + i) * 0.4);
    return [x + Math.cos(a) * rr, y + Math.sin(a) * rr];
  });
  return (
    <g transform={`rotate(${f2(rot)} ${f2(x)} ${f2(y)})`}>
      <Material type="stone" color="#8d8597" form="sphere"><polygon points={pts(outline)} /></Material>
      <circle cx={x + r * 0.2} cy={y - r * 0.1} r={r * 0.18} fill={rig.shadow} fillOpacity="0.35" />
      <circle cx={x - r * 0.3} cy={y + r * 0.25} r={r * 0.12} fill={rig.shadow} fillOpacity="0.3" />
    </g>
  );
};

// --- SPACE: star layers, nebula, ringed planet, moon, asteroids, lunar ground with craters ---------------------
export function uzay(E) {
  const { p } = E;
  const neb = [
    { x: 0.25, y: 0.18, r: 0.5, color: p.accent, a: 0.5, rot: -20 },
    { x: 0.7, y: 0.32, r: 0.45, color: mix(p.palette[1] || '#6f5bd6', '#6f5bd6', 0.5), a: 0.45, rot: 15 },
    { x: 0.5, y: 0.1, r: 0.35, color: '#e05a9a', a: 0.3, rot: 0 },
  ];
  return {
    ground: { kind: 'lunar', near: '#8d8698', far: '#5b5675' },
    layers: [
      { key: 'space', d: 400, sky: true, blur: false, entrance: false, draw: (E) => <SkyFill E={E} sun={false} horizonGlow={false} /> },
      { key: 'stars-far', d: 300, sky: true, blur: false, entrance: false, draw: (E) => <Stars E={E} count={140} seed={1 + (E.vseed || 0)} size={1.6} twinkle={0.6} /> },
      { key: 'nebula', d: 160, sky: true, blur: false, entrance: false, draw: (E) => <Nebula E={E} blobs={neb} seed={1} /> },
      { key: 'stars-mid', d: 60, sky: true, blur: false, draw: (E) => <Stars E={E} count={50} seed={7 + (E.vseed || 0)} size={2.8} /> },
      {
        key: 'star', d: 120, sky: true, blur: false, entrance: false, draw: (E) => (
          <g>
            <circle cx={E.g.W * E.rig.sun.x} cy={E.g.H * E.rig.sun.y} r={260 * E.g.u} fill={gurl('glow')} opacity="0.7" />
            <circle cx={E.g.W * E.rig.sun.x} cy={E.g.H * E.rig.sun.y} r={24 * E.g.u} fill="#fffaf0" />
          </g>
        ),
      },
      { key: 'planet', d: 36, draw: (E, L) => <Planet cx={E.g.W * 0.24} cy={E.g.hy * 0.42} r={E.g.u * 120} color={p.accent} ring={p.palette[2] || '#e8d6a8'} bands={['#ffffff', p.palette[1] || '#aa88cc', '#ffffff']} d={L.d} /> },
      { key: 'moon', d: 16, draw: (E) => <Planet cx={E.g.W * 0.82} cy={E.g.hy * 0.6} r={E.g.u * 44} color="#c9c4d6" d={16} /> },
      { key: 'shooting', d: 50, sky: true, fx: true, blur: false, min: 1, draw: (E) => <ShootingStar E={E} /> },
      {
        key: 'asteroids', d: 7, min: 1, draw: (E) => (
          <g>
            {[0, 1, 2, 3].map((i) => <Asteroid key={i} E={E} x={E.g.W * (0.1 + i * 0.27) + Math.sin(E.t * 0.2 + i) * 20 * E.g.u} y={E.g.hy * (0.25 + rnd(i * 3) * 0.35)} r={(14 + rnd(i) * 22) * E.g.u} seed={i + 1 + (E.vseed || 0)} />)}
          </g>
        ),
      },
      {
        key: 'rocks', d: 3.5, draw: (E, L) => (
          <g>
            <Rock x={L.x(E.g.W * 0.04)} y={L.gy} s={1.5 * E.g.u * L.k} color="#7b7488" d={L.d} seed={3 + (E.vseed || 0)} />
            <Rock x={L.x(E.g.W * 0.94)} y={L.gy} s={1.2 * E.g.u * L.k} color="#7b7488" d={L.d} seed={6 + (E.vseed || 0)} />
            <Flag E={E} x={L.x(E.g.W * 0.82)} y={L.gy} s={E.g.u * L.k} color={p.accent} />
          </g>
        ),
      },
      {
        key: 'dust', d: 2.4, fx: true, min: 1, blur: false,
        draw: (E) => E.preset.particles ? <Particles count={Math.round(E.preset.particles * 0.6)} seed={44} area={[-E.g.W * 0.05, 0, E.g.W * 1.1, E.g.H]} t={E.t} size={2.5 * E.g.u} rise={-4} opacity={0.5} /> : null,
      },
      {
        key: 'fg', d: 1.34, draw: (E, L) => {
          const y = fgY(E, L);
          return (
            <g>
              <Rock x={-E.g.W * 0.02} y={y + 30 * E.g.u} s={2.4 * E.g.u * L.k} color="#6e6880" d={L.d} seed={11 + (E.vseed || 0)} />
              <Rock x={E.g.W * 1.04} y={y + 40 * E.g.u} s={2 * E.g.u * L.k} color="#6e6880" d={L.d} seed={13 + (E.vseed || 0)} />
            </g>
          );
        },
      },
    ],
  };
}

const ShootingStar = ({ E }) => {
  const { g, t, rig } = E;
  const cycle = 7;
  const k = (t % cycle) / 0.9;
  if (k > 1) return null;
  const n = Math.floor(t / cycle);
  const x0 = g.W * (0.2 + rnd(n) * 0.6);
  const y0 = g.hy * (0.1 + rnd(n * 3) * 0.2);
  const x = x0 + k * 300 * g.u;
  const y = y0 + k * 150 * g.u;
  return <line x1={f2(x - 120 * g.u)} y1={f2(y - 60 * g.u)} x2={f2(x)} y2={f2(y)} stroke={mix(rig.key, '#ffffff', 0.6)} strokeOpacity={Math.sin(k * Math.PI)} strokeWidth={3 * g.u} strokeLinecap="round" />;
};

const Flag = ({ E, x, y, s, color }) => {
  const { rig, t } = E;
  return (
    <g>
      <ellipse cx={x} cy={y} rx={40 * s} ry={6 * s} fill={gurl('contact')} />
      <Material type="metal" color="#cfd5dc"><rect x={x - 5 * s} y={y - 420 * s} width={10 * s} height={420 * s} /></Material>
      <path d={`M ${x + 5 * s} ${y - 410 * s} h ${180 * s} v ${110 * s} h ${-180 * s} Z`} fill={rig.grade(color)} transform={`skewY(${f2(Math.sin(t * 0.5) * 1.5)})`} />
    </g>
  );
};
