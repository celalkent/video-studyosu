import React from 'react';
import { mix } from '../../theme';
import { gurl } from '../shading';
import { Material } from '../MaterialRenderer';
import { Box3D, Bush, Column3D, Flower, FogBand, Grass, HillBand, Mountains, Particles, Rock, Shafts, Tree, pts, rnd } from './primitives';
import { CloudDeck, SkyFill } from './sky';

// Outdoor environments: nature, sky, ancient, city. Each returns { ground, layers } for the SceneDepthManager.
// A layer: { key, d (base depth, remapped by the quality preset), sky (drawn before the ground), fx (atmosphere,
// no depth-of-field), min (detail tier: 1 cinematic+, 2 premium), draw(E, L) }. L: layerInfo of the layer.

const f2 = (v) => Math.round(v * 100) / 100;
export const fgY = (E, L) => Math.min(L.gy, E.g.H * 1.03);

// Shared sky-side layers
const skyLayers = (opts = {}) => [
  { key: 'sky', d: 300, sky: true, blur: false, entrance: false, draw: (E) => <SkyFill E={E} sun={opts.sun !== false} /> },
  { key: 'clouds-high', d: 90, sky: true, blur: false, entrance: false, draw: (E) => <CloudDeck E={E} count={opts.clouds ?? 4} y0={E.g.hy * 0.08} y1={E.g.hy * 0.5} s={1} speed={5} seed={11 + (E.vseed || 0)} opacity={0.92} /> },
];
const sunShafts = (d = 9) => ({
  key: 'shafts', d, fx: true, min: 1, blur: false, entrance: false,
  draw: (E) => E.preset.shafts ? <Shafts ox={E.g.W * E.rig.sun.x} oy={E.g.H * E.rig.sun.y} angle={E.rig.lx > 0 ? 18 : -18} spread={50} length={E.g.H * 1.1} count={6} width={60 * E.g.u} t={E.t} opacity={0.32 * E.rig.bloom} seed={5} /> : null,
});
const dust = (d, count, kind = 'dust', seed = 3) => ({
  key: `dust-${d}`, d, fx: true, min: 1, blur: false,
  draw: (E) => E.preset.particles ? <Particles count={Math.round(E.preset.particles * count)} seed={seed} area={[-E.g.W * 0.1, 0, E.g.W * 1.2, E.g.H]} t={E.t} size={3 * E.g.u} kind={kind} opacity={0.55} /> : null,
});

// --- NATURE: distant mountains, fog, tree lines, meadow hills, grove, flowers, foreground plants, branch ---
export function doga(E) {
  const { p } = E;
  const flowers = ['#ffffff', '#ffd34d', p.accent, p.palette[2] || '#e86a8a'];
  return {
    ground: { kind: 'grass', near: '#5c9a45', far: '#a8c991', path: { x: 0.04, w: 105, color: '#cdb084' }, flowers },
    layers: [
      ...skyLayers(),
      {
        key: 'mountains', d: 34, draw: (E, L) => (
          <Mountains d={L.d} baseY={L.gy + 4} color="#6f86ab" snow="#f3f6fb"
            peaks={[[-0.1, 0.42, 0.26], [0.2, 0.55, 0.3], [0.52, 0.4, 0.24], [0.78, 0.6, 0.3], [1.1, 0.45, 0.26]].map(([x, h, w]) => [E.g.W * x, E.g.hy * h, E.g.W * w])} />
        ),
      },
      {
        key: 'range', d: 19, draw: (E, L) => (
          <Mountains d={L.d} baseY={L.gy + 4} color="#57786a"
            peaks={[[0.02, 0.26, 0.22], [0.34, 0.2, 0.2], [0.62, 0.3, 0.26], [0.95, 0.22, 0.22]].map(([x, h, w]) => [E.g.W * x, E.g.hy * h, E.g.W * w])} />
        ),
      },
      { key: 'fog-far', d: 15, fx: true, blur: false, draw: (E, L) => <FogBand y={L.gy - 6 * E.g.u} h={E.g.hy * 0.3} x0={-E.g.W} x1={E.g.W * 2} t={E.t} drift={40 * E.g.u} opacity={0.85} /> },
      {
        key: 'treeline', d: 11, draw: (E, L) => (
          <g>
            <HillBand x0={-E.g.W * 0.4} x1={E.g.W * 1.4} y={L.gy + 2} amp={E.g.hy * 0.05} color="#3f7246" d={L.d} phase={1.2} waves={3.2} rim={false} />
            {Array.from({ length: 22 }).map((_, i) => (
              <Tree key={i} kind={i % 3 ? 'pine' : 'cypress'} x={-E.g.W * 0.3 + i * E.g.W * 0.078 + rnd(i) * 20} y={L.gy - E.g.hy * 0.03 * (0.6 + 0.4 * Math.sin(i * 1.1))} s={E.g.u * (0.32 + rnd(i * 3) * 0.16)} leaf="#2f6d3c" d={L.d} shadow={false} />
            ))}
          </g>
        ),
      },
      {
        key: 'hills', d: 6.5, draw: (E, L) => (
          <g>
            <HillBand x0={-E.g.W * 0.4} x1={E.g.W * 1.4} y={L.gy + 2} amp={E.g.hy * 0.11} color="#6aa04e" d={L.d} phase={0.3} waves={1.8} />
            <Tree x={L.x(E.g.W * 0.16)} y={L.gy - E.g.hy * 0.06} s={1.6 * E.g.u * L.k} d={L.d} seed={3 + (E.vseed || 0)} sway={Math.sin(E.t * 0.8) * 1.2} />
            <Tree x={L.x(E.g.W * 0.7)} y={L.gy - E.g.hy * 0.09} s={1.9 * E.g.u * L.k} d={L.d} seed={9 + (E.vseed || 0)} sway={Math.sin(E.t * 0.7 + 1) * 1.2} />
            <Tree x={L.x(E.g.W * 1.05)} y={L.gy - E.g.hy * 0.04} s={1.5 * E.g.u * L.k} kind="cypress" d={L.d} />
            <Bush x={L.x(E.g.W * 0.42)} y={L.gy - E.g.hy * 0.02} s={1.3 * E.g.u * L.k} d={L.d} seed={2 + (E.vseed || 0)} />
          </g>
        ),
      },
      sunShafts(9),
      {
        key: 'grove', d: 3.7, draw: (E, L) => (
          <g>
            <Tree x={L.x(-E.g.W * 0.06)} y={L.gy} s={2.6 * E.g.u * L.k} d={L.d} seed={21 + (E.vseed || 0)} sway={Math.sin(E.t * 0.9) * 1.6} />
            <Tree x={L.x(E.g.W * 1.08)} y={L.gy} s={2.4 * E.g.u * L.k} d={L.d} seed={27 + (E.vseed || 0)} sway={Math.sin(E.t * 0.8 + 2) * 1.6} />
            <Bush x={L.x(E.g.W * 0.2)} y={L.gy} s={1.1 * E.g.u * L.k} d={L.d} seed={5 + (E.vseed || 0)} berries={[p.accent]} />
            <Rock x={L.x(E.g.W * 0.84)} y={L.gy} s={0.9 * E.g.u * L.k} d={L.d} seed={4 + (E.vseed || 0)} />
          </g>
        ),
      },
      {
        key: 'flowers', d: 2.05, min: 1, draw: (E, L) => (
          <g>
            {[0.03, 0.1, 0.92, 0.98].map((f, i) => <Flower key={i} x={L.x(E.g.W * f)} y={L.gy} s={E.g.u * L.k * (0.9 + rnd(i) * 0.4)} color={flowers[i % flowers.length]} d={L.d} t={E.t} i={i} />)}
            <Rock x={L.x(E.g.W * 0.06)} y={L.gy + 6} s={0.55 * E.g.u * L.k} d={L.d} seed={8 + (E.vseed || 0)} />
          </g>
        ),
      },
      dust(2.2, 1, 'dust', 41),
      {
        key: 'fg', d: 1.32, draw: (E, L) => {
          const y = fgY(E, L);
          return (
            <g>
              <Grass x0={-E.g.W * 0.12} x1={E.g.W * 0.2} y={y} h={220 * E.g.u * L.k} color="#4c8a3c" count={22} t={E.t} seed={7 + (E.vseed || 0)} d={L.d} />
              <Grass x0={E.g.W * 0.8} x1={E.g.W * 1.12} y={y} h={240 * E.g.u * L.k} color="#4c8a3c" count={22} t={E.t} seed={19 + (E.vseed || 0)} d={L.d} />
              <Bush x={E.g.W * 1.0} y={y + 20 * E.g.u} s={1.3 * E.g.u * L.k} d={L.d} seed={31 + (E.vseed || 0)} />
            </g>
          );
        },
      },
      {
        key: 'branch', d: 1.12, min: 2, draw: (E) => <LeafyBranch E={E} />,
      },
    ],
  };
}

// Overhanging leafy branch entering from the top corner on the shadow side (frames the shot, adds depth)
const LeafyBranch = ({ E }) => {
  const { g, rig, t } = E;
  const side = rig.lx > 0 ? -1 : 1; // branch on the side away from the sun
  const x0 = side < 0 ? -g.W * 0.08 : g.W * 1.08;
  const y0 = -g.H * 0.02;
  const sway = Math.sin(t * 0.7) * 6 * g.u;
  const leaf = rig.grade('#3f7a36');
  const leafL = rig.lit(leaf, 0.25);
  const leaves = Array.from({ length: 16 }).map((_, i) => {
    const k = i / 15;
    const bx = x0 - side * k * g.W * 0.36 + sway * k;
    const by = y0 + k * g.H * 0.1 + Math.sin(k * 3) * 30 * g.u;
    const a = (i % 2 ? 1 : -1) * (40 + rnd(i) * 30) + side * 20;
    const s = g.u * (1.6 + rnd(i * 3) * 0.6);
    return <ellipse key={i} cx={f2(bx)} cy={f2(by + (i % 2 ? 26 : -18) * g.u)} rx={f2(16 * s)} ry={f2(44 * s)} fill={i % 3 ? leaf : leafL} transform={`rotate(${f2(a)} ${f2(bx)} ${f2(by)})`} />;
  });
  return (
    <g>
      <path d={`M ${x0} ${y0} Q ${f2(x0 - side * g.W * 0.2)} ${f2(y0 + g.H * 0.09)} ${f2(x0 - side * g.W * 0.36 + sway)} ${f2(y0 + g.H * 0.11)}`} stroke={rig.grade('#5a3d28')} strokeWidth={12 * g.u} fill="none" strokeLinecap="round" />
      {leaves}
    </g>
  );
};

// --- SKY: high clouds, distant hills, cloud banks at several depths, balloon, birds, meadow -------------------
export function gokyuzu(E) {
  const { p } = E;
  return {
    ground: { kind: 'meadow', near: '#76b35a', far: '#b9d8a0', flowers: ['#ffffff', '#ffd34d', p.accent] },
    layers: [
      ...skyLayers({ clouds: 5 }),
      { key: 'hills-far', d: 24, draw: (E, L) => <HillBand x0={-E.g.W * 0.5} x1={E.g.W * 1.5} y={L.gy + 2} amp={E.g.hy * 0.08} color="#6f9a7a" d={L.d} phase={0.8} waves={2.6} rim={false} /> },
      { key: 'bank', d: 16, sky: false, blur: false, draw: (E, L) => <CloudDeck E={E} count={6} y0={L.gy - E.g.hy * 0.2} y1={L.gy - E.g.hy * 0.05} s={1.5} speed={3} seed={23 + (E.vseed || 0)} opacity={0.95} /> },
      { key: 'fog', d: 13, fx: true, blur: false, draw: (E, L) => <FogBand y={L.gy - 10 * E.g.u} h={E.g.hy * 0.25} x0={-E.g.W} x1={E.g.W * 2} t={E.t} drift={30 * E.g.u} /> },
      { key: 'balloon', d: 10, min: 1, draw: (E, L) => <Balloon E={E} x={E.g.W * 0.2 + Math.sin(E.t * 0.15) * 40 * E.g.u + E.t * 6 * E.g.u} y={E.g.hy * 0.42 - Math.sin(E.t * 0.4) * 14 * E.g.u} s={E.g.u * 1.2} colors={[p.accent, p.palette[1] || '#ffffff', p.palette[2] || '#e86a8a']} /> },
      { key: 'birds', d: 8, fx: true, draw: (E) => <Birds E={E} count={5} y={E.g.hy * 0.3} seed={4 + (E.vseed || 0)} /> },
      sunShafts(8),
      { key: 'clouds-mid', d: 5, blur: true, draw: (E) => <CloudDeck E={E} count={3} y0={E.g.hy * 0.06} y1={E.g.hy * 0.3} s={2.2} speed={9} seed={41 + (E.vseed || 0)} opacity={0.96} /> },
      {
        key: 'hill-near', d: 4.2, draw: (E, L) => (
          <g>
            <HillBand x0={-E.g.W * 0.6} x1={E.g.W * 0.45} y={L.gy + 2} amp={E.g.hy * 0.16} color="#68a54c" d={L.d} phase={2} waves={0.9} taper />
            <Tree x={L.x(E.g.W * 0.02)} y={L.gy - E.g.hy * 0.08} s={2 * E.g.u * L.k} d={L.d} seed={6 + (E.vseed || 0)} sway={Math.sin(E.t) * 1.5} />
          </g>
        ),
      },
      dust(2.3, 0.8, 'dust', 17),
      {
        key: 'fg', d: 1.32, draw: (E, L) => {
          const y = fgY(E, L);
          return (
            <g>
              <Grass x0={-E.g.W * 0.12} x1={E.g.W * 0.18} y={y} h={230 * E.g.u * L.k} color="#5c9a45" count={20} t={E.t} seed={3 + (E.vseed || 0)} d={L.d} />
              <Grass x0={E.g.W * 0.84} x1={E.g.W * 1.12} y={y} h={210 * E.g.u * L.k} color="#5c9a45" count={18} t={E.t} seed={13 + (E.vseed || 0)} d={L.d} />
            </g>
          );
        },
      },
      {
        key: 'seeds', d: 1.6, fx: true, min: 2, draw: (E) => <Particles count={10} seed={77} area={[-E.g.W * 0.1, 0, E.g.W * 1.2, E.g.H * 0.8]} t={E.t} size={6 * E.g.u} kind="bokeh" rise={-14} opacity={0.6} />,
      },
    ],
  };
}

const Balloon = ({ E, x, y, s, colors }) => {
  const { rig } = E;
  const r = 70 * s;
  const stripes = [-0.66, -0.22, 0.22, 0.66];
  return (
    <g>
      <defs><clipPath id={`e25-balloon-clip${E.ns || ''}`}><path d={`M ${f2(x)} ${f2(y + r * 1.25)} C ${f2(x - r * 1.3)} ${f2(y + r * 0.4)} ${f2(x - r * 1.1)} ${f2(y - r)} ${f2(x)} ${f2(y - r)} C ${f2(x + r * 1.1)} ${f2(y - r)} ${f2(x + r * 1.3)} ${f2(y + r * 0.4)} ${f2(x)} ${f2(y + r * 1.25)} Z`} /></clipPath></defs>
      <line x1={f2(x - r * 0.3)} y1={f2(y + r * 1.15)} x2={f2(x - r * 0.18)} y2={f2(y + r * 1.6)} stroke={rig.grade('#5a3d28')} strokeWidth={2 * s} />
      <line x1={f2(x + r * 0.3)} y1={f2(y + r * 1.15)} x2={f2(x + r * 0.18)} y2={f2(y + r * 1.6)} stroke={rig.grade('#5a3d28')} strokeWidth={2 * s} />
      <Material type="wood" color="#8a5a3b"><rect x={f2(x - r * 0.2)} y={f2(y + r * 1.6)} width={f2(r * 0.4)} height={f2(r * 0.32)} rx={3 * s} /></Material>
      <g clipPath={`url(#e25-balloon-clip${E.ns || ''})`}>
        <rect x={f2(x - r * 1.4)} y={f2(y - r * 1.1)} width={f2(r * 2.8)} height={f2(r * 2.5)} fill={rig.grade(colors[0])} />
        {stripes.map((k, i) => <ellipse key={i} cx={f2(x + k * r)} cy={f2(y)} rx={f2(r * 0.17)} ry={f2(r * 1.4)} fill={rig.grade(colors[1 + (i % 2)])} />)}
        <rect x={f2(x - r * 1.4)} y={f2(y - r * 1.1)} width={f2(r * 2.8)} height={f2(r * 2.5)} fill={gurl('sh-sphere')} />
      </g>
    </g>
  );
};

const Birds = ({ E, count, y, seed }) => {
  const { g, t, rig } = E;
  const span = g.W * 1.6;
  return (
    <g>
      {Array.from({ length: count }).map((_, i) => {
        const x = ((rnd(seed + i) * span + t * (40 + rnd(seed + i * 3) * 30) * g.u) % span) - g.W * 0.3;
        const yy = y + rnd(seed + i * 5) * g.hy * 0.2 + Math.sin(t * 2 + i) * 6 * g.u;
        const fl = Math.sin(t * 9 + i * 1.3) * 7 * g.u;
        const s = (10 + rnd(seed + i * 7) * 6) * g.u;
        return <path key={i} d={`M ${f2(x - s)} ${f2(yy - fl)} Q ${f2(x - s * 0.4)} ${f2(yy - s * 0.3)} ${f2(x)} ${f2(yy)} Q ${f2(x + s * 0.4)} ${f2(yy - s * 0.3)} ${f2(x + s)} ${f2(yy - fl)}`} stroke={rig.shade(rig.haze, 0.7)} strokeWidth={2.4 * g.u} fill="none" strokeLinecap="round" />;
      })}
    </g>
  );
};

// --- ANCIENT: distant hills with cypresses and a hilltop temple, aqueduct, temple facade, ruins, braziers ------
export function antik(E) {
  const { p } = E;
  return {
    ground: { kind: 'flagstone', near: '#a98c66', far: '#cdb894', back: 9 },
    layers: [
      ...skyLayers({ clouds: 3 }),
      {
        key: 'hills', d: 26, draw: (E, L) => (
          <g>
            <HillBand x0={-E.g.W * 0.5} x1={E.g.W * 1.5} y={L.gy + 2} amp={E.g.hy * 0.16} color="#8f9a7a" d={L.d} phase={2.1} waves={1.6} rim={false} />
            <TempleSilhouette x={E.g.W * 0.78} y={L.gy - E.g.hy * 0.13} s={E.g.u * 0.55} color={E.rig.air('#d9c9a8', L.d)} />
            {[0.05, 0.12, 0.3, 0.55, 0.62].map((f, i) => <Tree key={i} kind="cypress" x={E.g.W * f} y={L.gy - E.g.hy * (0.06 + 0.05 * Math.sin(i * 2))} s={E.g.u * 0.5} leaf="#4d6b45" d={L.d} shadow={false} />)}
          </g>
        ),
      },
      { key: 'aqueduct', d: 13, draw: (E, L) => <Aqueduct E={E} L={L} /> },
      { key: 'fog', d: 10, fx: true, blur: false, draw: (E, L) => <FogBand y={L.gy - 4 * E.g.u} h={E.g.hy * 0.18} x0={-E.g.W} x1={E.g.W * 2} t={E.t} drift={30 * E.g.u} opacity={0.45} /> },
      sunShafts(8),
      { key: 'temple', d: 6.2, draw: (E, L) => <Temple E={E} L={L} accent={p.accent} /> },
      {
        key: 'braziers', d: 4.3, min: 1, draw: (E, L) => (
          <g>
            <Brazier E={E} x={L.x(E.g.W * 0.12)} y={L.gy} s={E.g.u * L.k * 1.6} />
            <Brazier E={E} x={L.x(E.g.W * 0.88)} y={L.gy} s={E.g.u * L.k * 1.6} seed={3} />
          </g>
        ),
      },
      {
        key: 'ruins', d: 3.3, draw: (E, L) => (
          <g>
            <Column3D d={L.d} x={L.x(-E.g.W * 0.02)} bottom={L.gy} r={46 * E.g.u * L.k} h={520 * E.g.u * L.k} color="#e6dcc8" capital={false} />
            <BrokenTop x={L.x(-E.g.W * 0.02)} y={L.gy - 520 * E.g.u * L.k} r={46 * E.g.u * L.k} color={E.rig.grade('#e6dcc8')} />
            <Statue E={E} d={L.d} x={L.x(E.g.W * 1.0)} y={L.gy} s={E.g.u * L.k * 1.3} />
            <Amphora E={E} x={L.x(E.g.W * 0.2)} y={L.gy} s={E.g.u * L.k * 1.1} color={p.accent} />
          </g>
        ),
      },
      dust(2.6, 1, 'dust', 29),
      {
        key: 'fg', d: 1.34, draw: (E, L) => {
          const y = fgY(E, L);
          const r = 120 * E.g.u * L.k;
          return (
            <g>
              <Rock x={E.rig.lx > 0 ? -E.g.W * 0.04 : E.g.W * 1.04} y={y + r * 0.3} s={r / 70} color="#d6c8ae" d={L.d} seed={17} />
              <Grass x0={E.g.W * 0.84} x1={E.g.W * 1.1} y={y} h={170 * E.g.u * L.k} color="#7d8f4a" count={14} t={E.t} seed={9 + (E.vseed || 0)} d={L.d} />
            </g>
          );
        },
      },
      { key: 'olive', d: 1.12, min: 2, draw: (E) => <OliveBranch E={E} /> },
    ],
  };
}

const TempleSilhouette = ({ x, y, s, color }) => (
  <g fill={color}>
    <rect x={x - 120 * s} y={y} width={240 * s} height={14 * s} />
    {Array.from({ length: 6 }).map((_, i) => <rect key={i} x={x - 100 * s + i * 38 * s} y={y - 80 * s} width={14 * s} height={80 * s} />)}
    <rect x={x - 115 * s} y={y - 96 * s} width={230 * s} height={16 * s} />
    <polygon points={pts([[x - 120 * s, y - 96 * s], [x, y - 136 * s], [x + 120 * s, y - 96 * s]])} />
  </g>
);

// Two-tier aqueduct arcade across the valley
const Aqueduct = ({ E, L }) => {
  const { g, rig } = E;
  const stone = rig.air('#cdb896', L.d);
  const dark = rig.air(rig.shade('#cdb896', 0.45), L.d);
  const h1 = g.hy * 0.3;
  const top = L.gy - h1 * 1.55;
  const span = 90 * g.u;
  const n = Math.ceil((g.W * 1.8) / span);
  const x0 = -g.W * 0.4;
  let d = `M ${x0} ${L.gy} V ${top} H ${x0 + n * span} V ${L.gy} Z`;
  for (let i = 0; i < n; i++) {
    const ax = x0 + i * span + span * 0.18;
    const aw = span * 0.64;
    d += ` M ${f2(ax)} ${L.gy} V ${f2(L.gy - h1 * 0.6)} A ${aw / 2} ${aw / 2} 0 0 1 ${f2(ax + aw)} ${f2(L.gy - h1 * 0.6)} V ${L.gy} Z`;
    d += ` M ${f2(ax + aw * 0.15)} ${f2(L.gy - h1 * 1.02)} V ${f2(L.gy - h1 * 1.25)} A ${aw * 0.35} ${aw * 0.35} 0 0 1 ${f2(ax + aw * 0.85)} ${f2(L.gy - h1 * 1.25)} V ${f2(L.gy - h1 * 1.02)} Z`;
  }
  return (
    <g>
      <path d={d} fill={stone} fillRule="evenodd" />
      <rect x={x0} y={f2(top)} width={n * span} height={f2(h1 * 0.08)} fill={rig.lit(stone, 0.2)} />
      <rect x={x0} y={f2(L.gy - h1 * 1.02)} width={n * span} height={f2(h1 * 0.06)} fill={dark} fillOpacity="0.35" />
    </g>
  );
};

// Temple facade: stepped stylobate (3D steps), fluted columns, architrave, frieze and pediment
const Temple = ({ E, L, accent }) => {
  const { g, rig } = E;
  const k = L.k * g.u;
  const width = Math.min(g.W * (g.H > g.W ? 0.78 : 0.62), 2100 * k);
  const x0 = g.cx - width / 2;
  const stepH = 26 * k;
  const colH = Math.min(1250 * k, (L.gy - 40 * g.u) * 0.62);
  const n = g.H > g.W ? 6 : 8;
  const r = (width / n) * 0.2;
  const baseTop = L.gy - stepH * 3;
  const archH = 70 * k;
  const friezeH = 54 * k;
  const entTop = baseTop - colH - archH - friezeH;
  const marble = '#ece3d1';
  const ped = rig.grade(marble);
  return (
    <g>
      {[0, 1, 2].map((i) => (
        <Box3D key={i} d={L.d} x={x0 - (3 - i) * 24 * k} y={L.gy - (i + 1) * stepH} w={width + (3 - i) * 48 * k} h={stepH} dz={0.5 - i * 0.12} mat="marble" color={marble} />
      ))}
      <rect x={x0 + width * 0.06} y={f2(baseTop - colH)} width={width * 0.88} height={colH} fill={rig.shade(ped, 0.55)} fillOpacity="0.55" />
      {Array.from({ length: n }).map((_, i) => (
        <Column3D key={i} d={L.d} x={x0 + (width / n) * (i + 0.5)} bottom={baseTop} r={r} h={colH} color={marble} />
      ))}
      <Box3D d={L.d} x={x0 - 10 * k} y={baseTop - colH - archH} w={width + 20 * k} h={archH} dz={0.3} mat="marble" color={marble} noBottom={false} />
      <Box3D d={L.d} x={x0 - 4 * k} y={entTop} w={width + 8 * k} h={friezeH} dz={0.3} mat="marble" color={marble}>
        {Array.from({ length: n * 2 }).map((_, i) => <rect key={i} x={x0 + (width / (n * 2)) * i + 6 * k} y={entTop + 8 * k} width={(width / (n * 2)) * 0.3} height={friezeH - 16 * k} fill={rig.shade(ped, 0.35)} fillOpacity="0.5" />)}
        <rect x={x0 - 4 * k} y={entTop + friezeH - 8 * k} width={width + 8 * k} height={8 * k} fill={rig.grade(accent)} fillOpacity="0.8" />
      </Box3D>
      <polygon points={pts([[x0 - 30 * k, entTop], [g.cx, entTop - width * 0.18], [x0 + width + 30 * k, entTop]])} fill={ped} />
      <polygon points={pts(rig.lx > 0 ? [[g.cx, entTop - width * 0.18], [x0 + width + 30 * k, entTop], [g.cx, entTop]] : [[x0 - 30 * k, entTop], [g.cx, entTop - width * 0.18], [g.cx, entTop]])} fill={rig.shade(ped, 0.28)} fillOpacity="0.5" />
      <polygon points={pts([[x0 + 30 * k, entTop - 10 * k], [g.cx, entTop - width * 0.18 + 26 * k], [x0 + width - 30 * k, entTop - 10 * k]])} fill={rig.shade(ped, 0.3)} fillOpacity="0.45" />
      <path d={`M ${f2(x0 - 30 * k)} ${f2(entTop)} L ${f2(g.cx)} ${f2(entTop - width * 0.18)} L ${f2(x0 + width + 30 * k)} ${f2(entTop)}`} fill="none" stroke={rig.lit(ped, 0.4)} strokeWidth={6 * k} />
    </g>
  );
};

const BrokenTop = ({ x, y, r, color }) => (
  <polygon points={pts([[x - r, y], [x - r * 0.6, y - r * 0.5], [x - r * 0.1, y - r * 0.15], [x + r * 0.4, y - r * 0.7], [x + r, y - r * 0.2], [x + r, y]])} fill={color} />
);

const Statue = ({ E, d, x, y, s }) => {
  const { rig } = E;
  const m = '#e9e2d4';
  return (
    <g>
      <ellipse cx={x} cy={y} rx={110 * s} ry={14 * s} fill={gurl('contact')} />
      <Box3D d={d} x={x - 80 * s} y={y - 170 * s} w={160 * s} h={170 * s} dz={0.35} mat="marble" color="#d8ccb4" />
      <Material type="marble" color={m}><path d={`M ${x - 70 * s} ${y - 170 * s} Q ${x - 72 * s} ${y - 270 * s} ${x - 30 * s} ${y - 300 * s} L ${x + 30 * s} ${y - 300 * s} Q ${x + 72 * s} ${y - 270 * s} ${x + 70 * s} ${y - 170 * s} Z`} /></Material>
      <rect x={x - 14 * s} y={y - 330 * s} width={28 * s} height={36 * s} fill={rig.grade(m)} />
      <Material type="marble" color={m} form="sphere"><circle cx={x} cy={y - 366 * s} r={44 * s} /></Material>
      <path d={`M ${x - 44 * s} ${y - 380 * s} Q ${x} ${y - 430 * s} ${x + 44 * s} ${y - 380 * s}`} fill={rig.shade(rig.grade(m), 0.15)} />
    </g>
  );
};

const Amphora = ({ E, x, y, s, color }) => {
  const { rig } = E;
  const body = `M ${x - 14 * s} ${y - 190 * s} L ${x - 16 * s} ${y - 160 * s} Q ${x - 70 * s} ${y - 120 * s} ${x - 40 * s} ${y - 30 * s} Q ${x - 20 * s} ${y} ${x} ${y} Q ${x + 20 * s} ${y} ${x + 40 * s} ${y - 30 * s} Q ${x + 70 * s} ${y - 120 * s} ${x + 16 * s} ${y - 160 * s} L ${x + 14 * s} ${y - 190 * s} Z`;
  return (
    <g>
      <ellipse cx={x} cy={y} rx={56 * s} ry={9 * s} fill={gurl('contact')} />
      <path d={`M ${x - 16 * s} ${y - 170 * s} q ${-40 * s} 0 ${-34 * s} ${40 * s} M ${x + 16 * s} ${y - 170 * s} q ${40 * s} 0 ${34 * s} ${40 * s}`} stroke={rig.grade('#b46a3e')} strokeWidth={8 * s} fill="none" />
      <Material type="clay" color="#c2754a"><path d={body} /></Material>
      <rect x={x - 52 * s} y={y - 110 * s} width={104 * s} height={14 * s} fill={rig.grade(color)} fillOpacity="0.85" />
      <path d={body} fill="none" stroke={rig.rim} strokeOpacity={0.3 * rig.rimStrength} strokeWidth={3 * s} />
    </g>
  );
};

const Brazier = ({ E, x, y, s, seed = 0 }) => {
  const { rig, t } = E;
  const fl = (k) => 1 + 0.12 * Math.sin(t * 9 + k + seed) + 0.06 * Math.sin(t * 15 + k * 2 + seed);
  return (
    <g>
      <ellipse cx={x} cy={y} rx={60 * s} ry={10 * s} fill={gurl('contact')} />
      <Material type="metal" color="#9c7a45"><path d={`M ${x - 8 * s} ${y} L ${x - 6 * s} ${y - 150 * s} L ${x + 6 * s} ${y - 150 * s} L ${x + 8 * s} ${y} Z`} /></Material>
      <Material type="metal" color="#9c7a45"><path d={`M ${x - 50 * s} ${y - 190 * s} L ${x + 50 * s} ${y - 190 * s} L ${x + 30 * s} ${y - 148 * s} L ${x - 30 * s} ${y - 148 * s} Z`} /></Material>
      <ellipse cx={x} cy={y - 230 * s} rx={110 * s} ry={110 * s} fill={gurl('glow')} opacity={0.5 * rig.bloom} />
      <path d={`M ${x - 36 * s} ${y - 190 * s} Q ${x - 30 * s} ${y - (240 * fl(1)) * s} ${x - 6 * s} ${y - (270 * fl(2)) * s} Q ${x} ${y - 236 * s} ${x + 10 * s} ${y - (282 * fl(3)) * s} Q ${x + 34 * s} ${y - 236 * s} ${x + 36 * s} ${y - 190 * s} Z`} fill="#ff9a3c" />
      <path d={`M ${x - 18 * s} ${y - 190 * s} Q ${x - 10 * s} ${y - (226 * fl(4)) * s} ${x + 2 * s} ${y - (244 * fl(5)) * s} Q ${x + 16 * s} ${y - 222 * s} ${x + 18 * s} ${y - 190 * s} Z`} fill="#ffe08a" />
    </g>
  );
};

const OliveBranch = ({ E }) => {
  const { g, rig, t } = E;
  const side = rig.lx > 0 ? -1 : 1;
  const x0 = side < 0 ? -g.W * 0.06 : g.W * 1.06;
  const sway = Math.sin(t * 0.6) * 5 * g.u;
  const leaf = rig.grade('#7c8f58');
  return (
    <g>
      <path d={`M ${x0} ${-20 * g.u} Q ${f2(x0 - side * g.W * 0.16)} ${f2(g.H * 0.05)} ${f2(x0 - side * g.W * 0.3 + sway)} ${f2(g.H * 0.07)}`} stroke={rig.grade('#5d4b37')} strokeWidth={8 * g.u} fill="none" strokeLinecap="round" />
      {Array.from({ length: 18 }).map((_, i) => {
        const k = i / 17;
        const bx = x0 - side * k * g.W * 0.3 + sway * k;
        const by = k * g.H * 0.07 + (i % 2 ? 14 : -10) * g.u;
        return <ellipse key={i} cx={f2(bx)} cy={f2(by)} rx={f2(10 * g.u)} ry={f2(34 * g.u)} fill={i % 4 ? leaf : rig.lit(leaf, 0.3)} transform={`rotate(${f2((i % 2 ? 50 : -40) + side * 30)} ${f2(bx)} ${f2(by)})`} />;
      })}
      {[0.35, 0.6, 0.8].map((k, i) => <circle key={i} cx={f2(x0 - side * k * g.W * 0.3 + sway * k)} cy={f2(k * g.H * 0.07 + 26 * g.u)} r={9 * g.u} fill={rig.grade('#3d4a2a')} />)}
    </g>
  );
};

// --- CITY: hazy skyline, mid towers, street-front buildings with awnings, cars, street props -----------------
export function sehir(E) {
  const { p } = E;
  return {
    ground: { kind: 'street', near: '#bdb6aa', asphalt: '#4b4e57', curb: 3.3, road: 6.1, farZ: 7.1 },
    layers: [
      ...skyLayers({ clouds: 3 }),
      { key: 'skyline', d: 32, draw: (E, L) => <Skyline E={E} L={L} seed={3 + (E.vseed || 0)} count={16} hMin={0.25} hMax={0.62} color="#8193ad" /> },
      { key: 'towers', d: 16, draw: (E, L) => <Skyline E={E} L={L} seed={9 + (E.vseed || 0)} count={10} hMin={0.3} hMax={0.75} color="#6e7d96" windows /> },
      { key: 'fog', d: 12, fx: true, blur: false, draw: (E, L) => <FogBand y={L.gy - E.g.hy * 0.1} h={E.g.hy * 0.35} x0={-E.g.W} x1={E.g.W * 2} t={E.t} opacity={0.6} /> },
      { key: 'birds', d: 11, fx: true, min: 1, draw: (E) => <Birds E={E} count={4} y={E.g.hy * 0.25} seed={12 + (E.vseed || 0)} /> },
      { key: 'street', d: 7.6, draw: (E, L) => <StreetFront E={E} L={L} colors={[p.accent, ...p.palette]} /> },
      { key: 'cars', d: 4.8, draw: (E, L) => <Cars E={E} L={L} colors={[p.accent, p.palette[1] || '#e0e0e0', p.palette[3] || '#3a5a8c']} /> },
      {
        key: 'props', d: 3.15, draw: (E, L) => (
          <g>
            {[-0.04, 0.5, 1.04].map((f, i) => <StreetLamp key={i} E={E} x={L.x(E.g.W * f + (i === 1 ? E.g.W * 0.36 : 0))} y={L.gy} s={E.g.u * L.k * 1.2} />)}
            <PlanterTree E={E} x={L.x(E.g.W * 0.12)} y={L.gy} s={E.g.u * L.k} d={L.d} />
            <Bench E={E} L={L} x={L.x(E.g.W * 0.7)} y={L.gy} s={E.g.u * L.k} />
          </g>
        ),
      },
      {
        key: 'fg', d: 1.36, draw: (E, L) => {
          const y = fgY(E, L);
          return (
            <g>
              <StreetLamp E={E} x={E.rig.lx > 0 ? -E.g.W * 0.03 : E.g.W * 1.03} y={y} s={E.g.u * L.k * 1.25} noHead />
              <Box3D d={L.d} x={E.rig.lx > 0 ? E.g.W * 0.86 : -E.g.W * 0.16} y={y - 130 * E.g.u * L.k} w={E.g.W * 0.3} h={130 * E.g.u * L.k} dz={0.35} mat="stone" color="#a39a8e">
                <Bush x={E.rig.lx > 0 ? E.g.W * 0.98 : -E.g.W * 0.02} y={y - 120 * E.g.u * L.k} s={E.g.u * L.k * 1.1} d={L.d} seed={4} berries={[p.accent]} />
              </Box3D>
            </g>
          );
        },
      },
    ],
  };
}

const Skyline = ({ E, L, seed, count, hMin, hMax, color, windows }) => {
  const { g, rig } = E;
  const c = rig.air(color, L.d);
  const bw = (g.W * 1.8) / count;
  return (
    <g>
      {Array.from({ length: count }).map((_, i) => {
        const h = g.hy * (hMin + rnd(seed + i) * (hMax - hMin));
        const x = -g.W * 0.4 + i * bw + rnd(seed + i * 3) * bw * 0.2;
        const w = bw * (0.7 + rnd(seed + i * 5) * 0.28);
        const lit = rig.lx > 0;
        return (
          <g key={i}>
            <rect x={f2(x)} y={f2(L.gy - h)} width={f2(w)} height={f2(h + 2)} fill={c} />
            <rect x={f2(lit ? x + w * 0.62 : x)} y={f2(L.gy - h)} width={f2(w * 0.38)} height={f2(h + 2)} fill={lit ? rig.air(rig.lit(color, 0.25), L.d) : rig.air(rig.shade(color, 0.25), L.d)} fillOpacity="0.6" />
            {rnd(seed + i * 9) > 0.6 ? <rect x={f2(x + w * 0.45)} y={f2(L.gy - h - 30 * g.u)} width={3 * g.u} height={30 * g.u} fill={c} /> : null}
            {windows ? Array.from({ length: Math.floor(h / (34 * g.u)) }).map((_, j) => (
              <rect key={j} x={f2(x + w * 0.14)} y={f2(L.gy - h + 16 * g.u + j * 34 * g.u)} width={f2(w * 0.72)} height={f2(10 * g.u)} fill={rig.air(rig.lit('#c9dcec', 0.3), L.d)} fillOpacity={0.35 + 0.3 * rnd(seed + i * 13 + j)} />
            )) : null}
          </g>
        );
      })}
    </g>
  );
};

// Row of street-front buildings drawn as perspective boxes, with windows on front and side faces
const StreetFront = ({ E, L, colors }) => {
  const { g, rig } = E;
  const k = L.k * g.u;
  const n = 7;
  const bw = (g.W * 1.9) / n;
  const facade = ['#d8b08c', '#c98d74', '#e3d3b8', '#a9b7c6', '#d7c3a1', '#bf9a7d', '#cfc6b8'];
  return (
    <g>
      {Array.from({ length: n }).map((_, i) => {
        const x = -g.W * 0.45 + i * bw;
        const w = bw * (0.82 + rnd(i * 7) * 0.12);
        const h = 900 * k * (0.75 + rnd(i * 3) * 0.6);
        const y = L.gy - h;
        const winW = w * 0.16;
        const rows = Math.max(2, Math.floor((h - 260 * k) / (150 * k)));
        const awning = colors[i % colors.length];
        return (
          <Box3D key={i} d={L.d} x={x} y={y} w={w} h={h} dz={1.2} mat="brick" color={facade[i % facade.length]}
            faceDeco={(face, q) => (face === 'left' || face === 'right' ? (
              <g>{Array.from({ length: rows }).map((_, r) => {
                const [a, b, c2, d] = [0.25, 0.65, (r + 0.25) / (rows + 1), (r + 0.75) / (rows + 1)];
                const quad = [[a, c2], [b, c2], [b, d], [a, d]].map(([s, tt]) => {
                  const top = [q[0][0] + (q[3][0] - q[0][0]) * s, q[0][1] + (q[3][1] - q[0][1]) * s];
                  const bot = [q[1][0] + (q[2][0] - q[1][0]) * s, q[1][1] + (q[2][1] - q[1][1]) * s];
                  return [top[0] + (bot[0] - top[0]) * tt, top[1] + (bot[1] - top[1]) * tt];
                });
                return <polygon key={r} points={pts(quad)} fill={rig.grade('#2f3f55')} fillOpacity="0.5" />;
              })}</g>
            ) : null)}>
            {Array.from({ length: rows }).map((_, r) => [0.18, 0.42, 0.66].map((f, j) => (
              <g key={`${r}-${j}`}>
                <Material type="glass" color="#9fc2dd"><rect x={x + w * f} y={y + 60 * k + r * 150 * k} width={winW} height={95 * k} /></Material>
                <rect x={x + w * f - 4 * k} y={y + 155 * k + r * 150 * k} width={winW + 8 * k} height={8 * k} fill={rig.lit(rig.grade(facade[i % facade.length]), 0.3)} />
              </g>
            )))}
            <rect x={x + w * 0.1} y={L.gy - 210 * k} width={w * 0.8} height={210 * k} fill={rig.grade('#2b3442')} />
            <Material type="glass" color="#a9cbe3"><rect x={x + w * 0.14} y={L.gy - 190 * k} width={w * 0.34} height={150 * k} /></Material>
            <path d={`M ${x + w * 0.06} ${L.gy - 250 * k} H ${x + w * 0.94} L ${x + w * 0.98} ${L.gy - 190 * k} H ${x + w * 0.02} Z`} fill={rig.grade(awning)} />
            {Array.from({ length: 6 }).map((_, j) => <path key={j} d={`M ${x + w * (0.06 + j * 0.15)} ${L.gy - 250 * k} h ${w * 0.075} L ${x + w * (0.02 + j * 0.16) + w * 0.08} ${L.gy - 190 * k} h ${-w * 0.08} Z`} fill="#ffffff" fillOpacity="0.28" />)}
            <rect x={x + w * 0.02} y={L.gy - 190 * k} width={w * 0.96} height={16 * k} fill={gurl('ao-down')} />
          </Box3D>
        );
      })}
    </g>
  );
};

const Cars = ({ E, L, colors }) => {
  const { g, t, rig } = E;
  const k = L.k * g.u;
  const span = g.W * 2.2;
  return (
    <g>
      {[0, 1, 2].map((i) => {
        const dir = i % 2 ? -1 : 1;
        const speed = (160 + i * 50) * g.u;
        const x = ((((rnd(i * 5) * span + dir * t * speed) % span) + span) % span) - g.W * 0.6;
        const y = L.gy - (i % 2 ? 34 : 0) * k;
        const w = 460 * k;
        const h = 120 * k;
        const c = colors[i % colors.length];
        return (
          <g key={i} transform={dir < 0 ? `translate(${f2(2 * x + w)} 0) scale(-1 1)` : undefined}>
            <ellipse cx={x + w / 2} cy={y} rx={w * 0.55} ry={14 * k} fill={gurl('contact')} />
            <Material type="metal" color={c} form="metal"><path d={`M ${x} ${y - 36 * k} Q ${x} ${y - h} ${x + 60 * k} ${y - h} L ${x + 120 * k} ${y - h} L ${x + 170 * k} ${y - h - 70 * k} L ${x + 330 * k} ${y - h - 70 * k} L ${x + 390 * k} ${y - h} L ${x + w - 10 * k} ${y - h + 10 * k} Q ${x + w} ${y - h + 30 * k} ${x + w} ${y - 36 * k} Z`} /></Material>
            <Material type="glass" color="#bcd7ea" opacity={0.75}><path d={`M ${x + 135 * k} ${y - h - 4 * k} L ${x + 178 * k} ${y - h - 60 * k} L ${x + 322 * k} ${y - h - 60 * k} L ${x + 372 * k} ${y - h - 4 * k} Z`} /></Material>
            {[110, w / k - 110].map((wx, j) => (
              <g key={j}>
                <circle cx={x + wx * k} cy={y - 34 * k} r={36 * k} fill={rig.grade('#22252b')} />
                <circle cx={x + wx * k} cy={y - 34 * k} r={16 * k} fill={rig.grade('#b8c0c8')} />
              </g>
            ))}
            <circle cx={x + w - 14 * k} cy={y - h + 40 * k} r={10 * k} fill="#fff3c4" />
          </g>
        );
      })}
    </g>
  );
};

const StreetLamp = ({ E, x, y, s, noHead }) => {
  const { rig } = E;
  return (
    <g>
      <ellipse cx={x} cy={y} rx={50 * s} ry={8 * s} fill={gurl('contact')} />
      <Material type="metal" color="#3d4552"><rect x={x - 8 * s} y={y - 620 * s} width={16 * s} height={620 * s} /></Material>
      <Material type="metal" color="#3d4552"><rect x={x - 22 * s} y={y - 70 * s} width={44 * s} height={70 * s} rx={6 * s} /></Material>
      {noHead ? null : (
        <g>
          <path d={`M ${x} ${y - 610 * s} q ${30 * s} ${-50 * s} ${80 * s} ${-40 * s}`} stroke={rig.grade('#3d4552')} strokeWidth={10 * s} fill="none" />
          <Material type="metal" color="#3d4552"><path d={`M ${x + 50 * s} ${y - 650 * s} h ${70 * s} l ${-12 * s} ${30 * s} h ${-46 * s} Z`} /></Material>
          <ellipse cx={x + 85 * s} cy={y - 616 * s} rx={22 * s} ry={8 * s} fill="#fff1c9" fillOpacity={rig.cine ? 0.95 : 0.5} />
          {rig.cine ? <circle cx={x + 85 * s} cy={y - 600 * s} r={70 * s} fill={gurl('glow')} opacity="0.5" /> : null}
        </g>
      )}
    </g>
  );
};

const PlanterTree = ({ E, x, y, s, d }) => (
  <g>
    <Tree x={x} y={y - 90 * s} s={1.5 * s} d={d} seed={14 + (E.vseed || 0)} sway={Math.sin(E.t * 0.9) * 1.2} shadow={false} />
    <ellipse cx={x} cy={y} rx={110 * s} ry={12 * s} fill={gurl('contact')} />
    <Material type="stone" color="#a8a195"><rect x={x - 80 * s} y={y - 100 * s} width={160 * s} height={100 * s} rx={6 * s} /></Material>
  </g>
);

const Bench = ({ E, L, x, y, s }) => (
  <g>
    <ellipse cx={x + 140 * s} cy={y} rx={180 * s} ry={14 * s} fill={gurl('contact')} />
    {[20, 260].map((lx, i) => <Material key={i} type="metal" color="#3d4552"><rect x={x + lx * s} y={y - 100 * s} width={14 * s} height={100 * s} /></Material>)}
    <Box3D d={L.d} x={x} y={y - 110 * s} w={300 * s} h={18 * s} dz={0.25} mat="wood" color="#a8744a" />
    <Material type="wood" color="#a8744a"><rect x={x} y={y - 210 * s} width={300 * s} height={22 * s} /></Material>
    <Material type="wood" color="#a8744a"><rect x={x} y={y - 170 * s} width={300 * s} height={22 * s} /></Material>
  </g>
);

export { Birds, LeafyBranch };
