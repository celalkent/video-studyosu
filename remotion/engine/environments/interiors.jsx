import React from 'react';
import { mix } from '../../theme';
import { gurl } from '../shading';
import { Material } from '../MaterialRenderer';
import { Box3D, Bush, Particles, Shafts, pts, rnd } from './primitives';
import { fgY } from './outdoor';

// Interior environments: classroom, home interior, laboratory. The back wall is a depth plane; the floor is the
// perspective ground; furniture are perspective boxes; window light falls in as shafts with dust in the beam.

const f2 = (v) => Math.round(v * 100) / 100;
const WALL_D = 5.4;

// Back wall with overscan, optional wainscot (lower panel) and baseboard
const Wall = ({ E, L, color, mat = 'plaster', lower, lowerMat = 'wood', lowerH = 0.24 }) => {
  const { g, rig } = E;
  const top = -g.H * 0.6;
  const x0 = -g.W * 0.7;
  const w = g.W * 2.4;
  const lh = L.gy * lowerH;
  return (
    <g>
      <Material type={mat} color={color}><rect x={x0} y={top} width={w} height={L.gy - top + 2} /></Material>
      {lower ? (
        <g>
          <Material type={lowerMat} color={lower}><rect x={x0} y={L.gy - lh} width={w} height={lh + 2} /></Material>
          <rect x={x0} y={L.gy - lh - 10 * g.u * L.k} width={w} height={12 * g.u * L.k} fill={rig.lit(rig.grade(lower), 0.25)} />
          <rect x={x0} y={L.gy - lh + 2} width={w} height={10 * g.u * L.k} fill={gurl('ao-up')} />
        </g>
      ) : null}
      <rect x={x0} y={L.gy - 26 * g.u * L.k} width={w} height={26 * g.u * L.k + 2} fill={rig.shade(rig.grade(lower || color), 0.45)} />
    </g>
  );
};

// Window: recessed frame, view of the sky (same rig sky), sill as a 3D box, glass sheen
const Window = ({ E, L, x, y, w, h, frame = '#f4f1ea', curtains }) => {
  const { g, rig, t } = E;
  const fw = Math.max(6, 16 * g.u * L.k);
  const [top, mid, bottom] = rig.sky;
  const sway = Math.sin(t * 0.6) * 4 * g.u;
  return (
    <g>
      <defs>
        <linearGradient id={`e25-window-sky${E.ns || ''}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={top} /><stop offset="0.6" stopColor={mid} /><stop offset="1" stopColor={bottom} />
        </linearGradient>
      </defs>
      <rect x={x} y={y} width={w} height={h} fill={`url(#e25-window-sky${E.ns || ''})`} />
      <circle cx={x + w * 0.7} cy={y + h * 0.3} r={w * 0.5} fill={gurl('glow')} opacity={0.8 * rig.bloom} />
      <path d={`M ${x} ${y + h} V ${y + h * 0.72} Q ${x + w * 0.3} ${y + h * 0.6} ${x + w * 0.55} ${y + h * 0.7} T ${x + w} ${y + h * 0.66} V ${y + h} Z`} fill={rig.air('#6f9a6a', 14)} />
      <circle cx={x + w * 0.22} cy={y + h * 0.64} r={w * 0.14} fill={rig.air('#4f8a4a', 12)} />
      <Material type="glass" color="#dff1fa" opacity={0.18}><rect x={x} y={y} width={w} height={h} /></Material>
      <rect x={x} y={y} width={w} height={h} fill="none" stroke={rig.grade(frame)} strokeWidth={fw} />
      <rect x={x + w / 2 - fw / 4} y={y} width={fw / 2} height={h} fill={rig.grade(frame)} />
      <rect x={x} y={y + h * 0.45} width={w} height={fw / 2} fill={rig.grade(frame)} />
      <rect x={x + fw / 2} y={y + fw / 2} width={w - fw} height={fw * 0.8} fill={gurl('ao-up')} />
      <Box3D d={L.d} x={x - fw} y={y + h} w={w + fw * 2} h={fw} dz={0.18} mat="wood" color={frame} />
      {curtains ? [x - w * 0.18, x + w * 0.84].map((cx, i) => (
        <Material key={i} type="fabric" color={curtains}>
          <path d={`M ${f2(cx)} ${y - fw * 2} h ${f2(w * 0.34)} q ${f2(sway)} ${f2(h * 0.6)} ${f2(-w * (i ? -0.02 : 0.06) + sway)} ${f2(h + fw * 4)} h ${f2(-w * 0.3)} q ${f2(-sway * 0.6)} ${f2(-h * 0.5)} 0 ${f2(-h - fw * 6)} Z`} />
        </Material>
      )) : null}
    </g>
  );
};

const Clock = ({ E, x, y, r }) => {
  const { rig, t } = E;
  const sec = (t * 6) % 360;
  const face = rig.grade('#fbf8f0');
  const ink = rig.grade('#2b2b33');
  return (
    <g>
      <ellipse cx={x + r * 0.12} cy={y + r * 0.14} rx={r * 1.05} ry={r * 1.05} fill={rig.shadow} fillOpacity="0.18" />
      <Material type="metal" color="#7d8894"><circle cx={x} cy={y} r={r * 1.08} /></Material>
      <circle cx={x} cy={y} r={r} fill={face} />
      {Array.from({ length: 12 }).map((_, i) => (
        <rect key={i} x={x - r * 0.025} y={y - r * 0.92} width={r * 0.05} height={r * 0.14} fill={ink} transform={`rotate(${i * 30} ${x} ${y})`} />
      ))}
      <rect x={x - r * 0.035} y={y - r * 0.5} width={r * 0.07} height={r * 0.5} fill={ink} transform={`rotate(300 ${x} ${y})`} />
      <rect x={x - r * 0.025} y={y - r * 0.75} width={r * 0.05} height={r * 0.75} fill={ink} transform={`rotate(${54 + t * 0.1} ${x} ${y})`} />
      <rect x={x - r * 0.012} y={y - r * 0.8} width={r * 0.024} height={r * 0.95} fill={rig.grade('#d1453b')} transform={`rotate(${f2(sec)} ${x} ${y})`} />
      <circle cx={x} cy={y} r={r * 0.06} fill={ink} />
      <circle cx={x} cy={y} r={r} fill={gurl('sh-glass')} />
    </g>
  );
};

const Bunting = ({ E, x0, x1, y, s, colors }) => {
  const { t, rig } = E;
  const n = 11;
  const sag = 40 * s;
  const at = (k) => [x0 + (x1 - x0) * k, y + Math.sin(k * Math.PI) * sag];
  return (
    <g>
      <path d={`M ${x0} ${y} Q ${(x0 + x1) / 2} ${y + sag * 2} ${x1} ${y}`} stroke={rig.grade('#8a7a66')} strokeWidth={2 * s} fill="none" />
      {Array.from({ length: n }).map((_, i) => {
        const [ax, ay] = at((i + 0.2) / n);
        const [bx, by] = at((i + 0.8) / n);
        const sw = Math.sin(t * 1.2 + i) * 6 * s;
        return <polygon key={i} points={pts([[ax, ay], [bx, by], [(ax + bx) / 2 + sw, (ay + by) / 2 + 60 * s]])} fill={rig.grade(colors[i % colors.length])} />;
      })}
    </g>
  );
};

const Books = ({ E, x, y, w, h, seed, colors }) => {
  const { rig } = E;
  const out = [];
  let cx = x;
  let i = 0;
  while (cx < x + w - h * 0.12) {
    const bw = h * (0.1 + rnd(seed + i) * 0.08);
    const bh = h * (0.7 + rnd(seed + i * 3) * 0.3);
    const c = rig.grade(colors[(seed + i) % colors.length]);
    const lean = rnd(seed + i * 7) > 0.88;
    out.push(
      <g key={i} transform={lean ? `rotate(-12 ${f2(cx + bw)} ${f2(y)})` : undefined}>
        <rect x={f2(cx)} y={f2(y - bh)} width={f2(bw)} height={f2(bh)} fill={c} />
        <rect x={f2(cx)} y={f2(y - bh)} width={f2(bw)} height={f2(bh)} fill={gurl('sh-cyl')} />
        <rect x={f2(cx + bw * 0.15)} y={f2(y - bh * 0.8)} width={f2(bw * 0.7)} height={f2(bh * 0.06)} fill="#ffffff" fillOpacity="0.45" />
      </g>,
    );
    cx += bw + h * 0.01;
    i += 1;
  }
  return <g>{out}</g>;
};

// Erlenmeyer flask in glass with coloured liquid
const Flask = ({ E, x, y, s, liquid, bubble = false }) => {
  const { rig, t } = E;
  const outline = `M ${x - 12 * s} ${y - 120 * s} h ${24 * s} v ${40 * s} l ${44 * s} ${66 * s} q ${6 * s} ${14 * s} ${-8 * s} ${14 * s} h ${-96 * s} q ${-14 * s} 0 ${-8 * s} ${-14 * s} l ${44 * s} ${-66 * s} Z`;
  const liq = `M ${x - 34 * s} ${y - 46 * s} h ${68 * s} l ${20 * s} ${30 * s} q ${6 * s} ${14 * s} ${-8 * s} ${14 * s} h ${-92 * s} q ${-14 * s} 0 ${-8 * s} ${-14 * s} Z`;
  return (
    <g>
      <ellipse cx={x} cy={y} rx={60 * s} ry={7 * s} fill={gurl('contact')} />
      <path d={liq} fill={rig.grade(liquid)} fillOpacity="0.85" />
      <path d={liq} fill={gurl('sh-cyl')} />
      <ellipse cx={x} cy={y - 46 * s} rx={34 * s} ry={5 * s} fill={rig.lit(rig.grade(liquid), 0.4)} />
      <Material type="glass" color="#dff1fa"><path d={outline} /></Material>
      <path d={outline} fill="none" stroke="#ffffff" strokeOpacity="0.5" strokeWidth={2.2 * s} />
      {bubble ? [0, 1, 2].map((i) => {
        const k = (t * 0.8 + i / 3) % 1;
        return <circle key={i} cx={x + Math.sin(k * 9 + i) * 6 * s} cy={y - 50 * s - k * 150 * s} r={(4 + i * 2) * s} fill="none" stroke={rig.grade(liquid)} strokeWidth={2 * s} strokeOpacity={0.8 * (1 - k)} />;
      }) : null}
    </g>
  );
};

const Beaker = ({ E, x, y, s, liquid }) => {
  const { rig } = E;
  return (
    <g>
      <ellipse cx={x} cy={y} rx={46 * s} ry={6 * s} fill={gurl('contact')} />
      <rect x={x - 36 * s} y={y - 70 * s} width={72 * s} height={68 * s} fill={rig.grade(liquid)} fillOpacity="0.8" />
      <Material type="glass" color="#dff1fa"><path d={`M ${x - 40 * s} ${y - 120 * s} h ${80 * s} v ${116 * s} q 0 ${4 * s} ${-4 * s} ${4 * s} h ${-72 * s} q ${-4 * s} 0 ${-4 * s} ${-4 * s} Z`} /></Material>
      {[0.3, 0.55, 0.8].map((k) => <rect key={k} x={x - 40 * s} y={y - 120 * s * k} width={18 * s} height={2.5 * s} fill="#ffffff" fillOpacity="0.6" />)}
    </g>
  );
};

const Microscope = ({ E, x, y, s }) => (
  <g>
    <ellipse cx={x} cy={y} rx={70 * s} ry={8 * s} fill={gurl('contact')} />
    <Material type="metal" color="#dfe5ea"><rect x={x - 60 * s} y={y - 22 * s} width={120 * s} height={22 * s} rx={6 * s} /></Material>
    <Material type="metal" color="#5c6673"><path d={`M ${x + 10 * s} ${y - 22 * s} q ${40 * s} ${-60 * s} ${10 * s} ${-140 * s} l ${-24 * s} ${10 * s} q ${26 * s} ${70 * s} ${-12 * s} ${130 * s} Z`} /></Material>
    <Material type="metal" color="#dfe5ea"><rect x={x - 46 * s} y={y - 70 * s} width={70 * s} height={10 * s} /></Material>
    <Material type="metal" color="#dfe5ea"><rect x={x - 26 * s} y={y - 190 * s} width={26 * s} height={110 * s} rx={8 * s} transform={`rotate(-18 ${x} ${y - 130 * s})`} /></Material>
  </g>
);

// Student desk + chair: tabletop as a perspective box, metal legs, a few things on top
const Desk = ({ E, L, x, w, s, items = 0, colors }) => {
  const { rig } = E;
  const top = L.gy - 300 * s;
  return (
    <g>
      <ellipse cx={x + w / 2} cy={L.gy} rx={w * 0.6} ry={14 * s} fill={gurl('contact')} />
      {[0.05, 0.92].map((f, i) => <Material key={i} type="metal" color="#59616e"><rect x={x + w * f} y={top} width={12 * s} height={300 * s} /></Material>)}
      <Material type="wood" color="#b98a5c"><rect x={x + w * 0.04} y={top + 20 * s} width={w * 0.92} height={70 * s} /></Material>
      <Box3D d={L.d} x={x} y={top - 22 * s} w={w} h={22 * s} dz={0.55} mat="wood" color="#c99a68" topColor="#d4a774" />
      {items > 0 ? (
        <g>
          <Box3D d={L.d} x={x + w * 0.12} y={top - 62 * s} w={w * 0.3} h={18 * s} dz={0.3} mat="fabric" color={colors[0]} />
          <Box3D d={L.d} x={x + w * 0.14} y={top - 44 * s} w={w * 0.28} h={22 * s} dz={0.32} mat="fabric" color={colors[1]} />
          <circle cx={x + w * 0.72} cy={top - 52 * s} r={28 * s} fill={rig.grade('#d33a2f')} />
          <circle cx={x + w * 0.72} cy={top - 52 * s} r={28 * s} fill={gurl('sh-sphere')} />
          <path d={`M ${x + w * 0.72} ${top - 80 * s} q ${8 * s} ${-14 * s} ${18 * s} ${-14 * s}`} stroke={rig.grade('#3f7a36')} strokeWidth={6 * s} fill="none" />
        </g>
      ) : null}
    </g>
  );
};

// --- CLASSROOM: wall + chalkboard + window + clock + bunting, bookshelf, desks, window light, foreground desk ---
export function sinif(E) {
  const { p } = E;
  const wallColor = mix(p.palette[2] || '#efe3cf', '#f3e7d2', 0.55);
  const colors = [p.accent, ...p.palette, '#3d6fa8', '#d1453b'];
  return {
    ground: { kind: 'planks', near: '#a8754a', far: '#c49668', back: WALL_D + 0.5, wall: WALL_D, sheen: 1 },
    layers: [
      {
        key: 'wall', d: WALL_D, draw: (E, L) => {
          const { g, rig } = E;
          const Hw = L.gy;
          const right = rig.lx > 0;
          const bw = Math.min(g.W * 0.62, Hw * 1.15);
          const wide = g.W > g.H;
          const bx = wide ? g.W * (right ? 0.5 : 0.5) - bw * (right ? 0.6 : 0.4) : right ? g.W * 0.08 : g.W * 0.92 - bw;
          const by = Hw * 0.16;
          const bh = Math.min(bw * 0.52, Hw * 0.44);
          const ww = Math.min(g.W * 0.22, Hw * 0.42);
          const wx = right ? g.W * 0.98 - ww * 0.6 : g.W * 0.02 - ww * 0.4;
          const ink = '#ffffff';
          return (
            <g>
              <Wall E={E} L={L} color={wallColor} lower="#9a6c46" lowerMat="wood" />
              <Window E={E} L={L} x={wx} y={Hw * 0.14} w={ww} h={Hw * 0.5} frame="#f4efe4" />
              <Box3D d={L.d} x={bx - 18 * g.u * L.k} y={by - 18 * g.u * L.k} w={bw + 36 * g.u * L.k} h={bh + 36 * g.u * L.k} dz={0.08} mat="wood" color="#8a5a3b" />
              <rect x={bx} y={by} width={bw} height={bh} fill={rig.grade('#2f4a3e')} />
              <rect x={bx} y={by} width={bw} height={bh} fill={gurl('sh-flat')} />
              <g stroke={ink} strokeOpacity="0.72" strokeWidth={Math.max(2, 4 * g.u * L.k * 1.6)} fill="none" strokeLinecap="round">
                <circle cx={bx + bw * 0.24} cy={by + bh * 0.52} r={bh * 0.26} />
                <path d={`M ${bx + bw * 0.24} ${by + bh * 0.26} V ${by + bh * 0.78} M ${bx + bw * 0.24 - bh * 0.26} ${by + bh * 0.52} H ${bx + bw * 0.24 + bh * 0.26}`} />
                <path d={`M ${bx + bw * 0.24} ${by + bh * 0.52} L ${bx + bw * 0.24 + bh * 0.26} ${by + bh * 0.52} A ${bh * 0.26} ${bh * 0.26} 0 0 0 ${bx + bw * 0.24} ${by + bh * 0.26} Z`} fill={rig.grade(p.accent)} fillOpacity="0.55" stroke="none" />
                {[0.28, 0.44, 0.6].map((f, i) => <path key={i} d={`M ${bx + bw * 0.52} ${by + bh * f} h ${bw * (0.3 - i * 0.06)}`} />)}
                <path d={`M ${bx + bw * 0.52} ${by + bh * 0.78} l ${bw * 0.1} ${-bh * 0.1} l ${bw * 0.1} ${bh * 0.1} Z`} />
              </g>
              <Box3D d={L.d} x={bx} y={by + bh + 18 * g.u * L.k} w={bw} h={10 * g.u * L.k} dz={0.12} mat="wood" color="#8a5a3b" />
              <rect x={bx + bw * 0.7} y={by + bh + 8 * g.u * L.k} width={30 * g.u * L.k} height={10 * g.u * L.k} fill={rig.grade('#f4f1ea')} />
              <Clock E={E} x={right ? bx + bw + (wx - bx - bw) * 0.5 : wx + ww + (bx - wx - ww) * 0.5} y={Hw * 0.1} r={Math.min(60 * g.u * L.k * 1.6, Hw * 0.07)} />
              {E.preset.detail >= 1 ? <Bunting E={E} x0={-g.W * 0.05} x1={g.W * 1.05} y={Hw * 0.04} s={g.u * L.k * 1.6} colors={colors} /> : null}
              {[0, 1].map((i) => {
                const px = right ? bx + bw * (0.1 + i * 0.5) : bx + bw * (0.1 + i * 0.5);
                const py = by + bh + Hw * 0.08;
                const pw = bw * 0.3;
                const ph = Hw * 0.1;
                return py + ph < Hw * 0.74 ? (
                  <g key={i}>
                    <rect x={px} y={py} width={pw} height={ph} fill={rig.grade(colors[i + 1])} />
                    <circle cx={px + pw * 0.3} cy={py + ph / 2} r={ph * 0.3} fill="#ffffff" fillOpacity="0.6" />
                    <rect x={px + pw * 0.55} y={py + ph * 0.3} width={pw * 0.35} height={ph * 0.1} fill="#ffffff" fillOpacity="0.6" />
                    <rect x={px + pw * 0.55} y={py + ph * 0.55} width={pw * 0.25} height={ph * 0.1} fill="#ffffff" fillOpacity="0.6" />
                  </g>
                ) : null;
              })}
            </g>
          );
        },
      },
      {
        key: 'light', d: 4.8, fx: true, min: 1, blur: false, draw: (E, L) => E.preset.shafts ? (
          <Shafts ox={E.rig.lx > 0 ? E.g.W * 0.95 : E.g.W * 0.05} oy={L.gy * 0.3} angle={E.rig.lx > 0 ? -48 : 48} spread={22} length={E.g.H * 0.9} count={4} width={70 * E.g.u} t={E.t} opacity={0.42 * E.rig.bloom} seed={2} />
        ) : null,
      },
      {
        key: 'shelf', d: 4.5, draw: (E, L) => {
          const { g, rig } = E;
          const k = g.u * L.k;
          const w = 420 * k;
          const h = Math.min(980 * k, L.gy * 0.82);
          const x = rig.lx > 0 ? -g.W * 0.03 : g.W * 1.03 - w; // pinned to the screen edge on the shadow side
          const y = L.gy - h;
          return (
            <g>
              <Box3D d={L.d} x={x} y={y} w={w} h={h} dz={0.5} mat="wood" color="#8a5a3b">
                <rect x={x + 18 * k} y={y + 18 * k} width={w - 36 * k} height={h - 36 * k} fill={rig.shade(rig.grade('#6e472e'), 0.3)} />
                {[0.3, 0.55, 0.8].map((f, i) => (
                  <g key={i}>
                    <Books E={E} x={x + 24 * k} y={y + h * f} w={w - 48 * k} h={h * 0.2} seed={i * 11 + 3 + (E.vseed || 0)} colors={colors} />
                    <rect x={x + 18 * k} y={y + h * f} width={w - 36 * k} height={16 * k} fill={rig.grade('#9b6a45')} />
                  </g>
                ))}
              </Box3D>
              <circle cx={x + w * 0.5} cy={y - 90 * k} r={80 * k} fill={rig.grade('#3b7fc2')} />
              <path d={`M ${x + w * 0.5 - 60 * k} ${y - 120 * k} q ${40 * k} ${-30 * k} ${70 * k} 0 q ${-10 * k} ${40 * k} ${-50 * k} ${30 * k} Z M ${x + w * 0.5} ${y - 60 * k} q ${40 * k} ${-20 * k} ${60 * k} ${10 * k} q ${-30 * k} ${30 * k} ${-60 * k} ${-10 * k} Z`} fill={rig.grade('#5aa55a')} />
              <circle cx={x + w * 0.5} cy={y - 90 * k} r={80 * k} fill={gurl('sh-sphere')} />
              <path d={`M ${x + w * 0.5 - 92 * k} ${y - 90 * k} A ${92 * k} ${92 * k} 0 0 1 ${x + w * 0.5 + 92 * k} ${y - 90 * k}`} stroke={rig.grade('#b08d3c')} strokeWidth={8 * k} fill="none" />
              <rect x={x + w * 0.5 - 10 * k} y={y - 10 * k} width={20 * k} height={10 * k} fill={rig.grade('#b08d3c')} />
            </g>
          );
        },
      },
      {
        key: 'desks', d: 3.4, draw: (E, L) => {
          const { g } = E;
          const k = g.u * L.k;
          const w = 380 * k;
          const xs = g.W > g.H ? [0.12, 0.42, 0.72, 1.0] : [0.02, 0.58];
          return <g>{xs.map((f, i) => <Desk key={i} E={E} L={L} x={L.x(g.W * f)} w={w} s={k} items={i % 2 === 0 ? 1 : 0} colors={colors.slice(i)} />)}</g>;
        },
      },
      {
        key: 'dust', d: 3.0, fx: true, min: 1, blur: false,
        draw: (E, L) => E.preset.particles ? <Particles count={E.preset.particles} seed={9} area={[E.rig.lx > 0 ? E.g.W * 0.45 : E.g.W * 0.05, 0, E.g.W * 0.5, L.gy * 1.1]} t={E.t} size={3 * E.g.u} rise={6} opacity={0.7} /> : null,
      },
      {
        key: 'fg', d: 1.38, draw: (E, L) => {
          const { g, rig } = E;
          const k = g.u * L.k;
          const y = fgY(E, L);
          const left = rig.lx > 0;
          const x = left ? -g.W * 0.2 : g.W * 0.76;
          const w = g.W * 0.44;
          return (
            <g>
              <Box3D d={L.d} x={x} y={y - 120 * k} w={w} h={26 * k} dz={0.4} mat="wood" color="#c99a68" topColor="#d4a774" />
              <Material type="wood" color="#b98a5c"><rect x={x} y={y - 94 * k} width={w} height={120 * k} /></Material>
              <path d={`M ${x + w * (left ? 0.5 : 0.1)} ${y - 128 * k} l ${w * 0.18} ${-30 * k} l ${w * 0.18} ${30 * k} Z`} fill={rig.grade('#f6f1e4')} />
              <rect x={x + w * (left ? 0.55 : 0.15)} y={y - 150 * k} width={w * 0.24} height={6 * k} fill={rig.grade(p.accent)} transform={`rotate(-8 ${x + w * 0.6} ${y - 150 * k})`} />
            </g>
          );
        },
      },
    ],
  };
}

// --- HOME INTERIOR: wallpaper, window with curtains, frames, sofa, lamp, plant, rug ---------------------------
export function icMekan(E) {
  const { p } = E;
  const wallColor = mix(p.palette[2] || '#f1e6d6', '#efe2cf', 0.5);
  const fabric = p.palette[1] || p.accent;
  return {
    ground: { kind: 'planks', near: '#9c6b45', far: '#b88a60', back: WALL_D + 0.5, wall: WALL_D, sheen: 0.8, rug: { color: p.accent, border: p.palette[3] || '#f4ead8' } },
    layers: [
      {
        key: 'wall', d: WALL_D, draw: (E, L) => {
          const { g, rig } = E;
          const Hw = L.gy;
          const right = rig.lx > 0;
          const ww = Math.min(g.W * 0.3, Hw * 0.5);
          const wx = right ? g.W * 0.92 - ww : g.W * 0.08;
          const stripe = 44 * g.u;
          return (
            <g>
              <Wall E={E} L={L} color={wallColor} lower={mix(wallColor, '#ffffff', 0.25)} lowerMat="plaster" lowerH={0.3} />
              {Array.from({ length: Math.ceil((g.W * 2.4) / stripe) }).map((_, i) => i % 2 ? <rect key={i} x={-g.W * 0.7 + i * stripe} y={-g.H * 0.6} width={stripe * 0.5} height={g.H * 0.6 + Hw * 0.7} fill={rig.grade(p.accent)} fillOpacity="0.06" /> : null)}
              <Window E={E} L={L} x={wx} y={Hw * 0.12} w={ww} h={Hw * 0.5} frame="#f6f2ea" curtains={fabric} />
              {[0, 1].map((i) => {
                const fw = Math.min(g.W * 0.14, Hw * 0.22);
                const fx = right ? g.W * (0.1 + i * 0.2) : g.W * (0.56 + i * 0.2);
                const fy = Hw * (0.18 + i * 0.12);
                return (
                  <g key={i}>
                    <Box3D d={L.d} x={fx} y={fy} w={fw} h={fw * 0.78} dz={0.05} mat="wood" color="#6e472e">
                      <rect x={fx + fw * 0.08} y={fy + fw * 0.08} width={fw * 0.84} height={fw * 0.62} fill={rig.grade(rig.sky[1])} />
                      <path d={`M ${fx + fw * 0.08} ${fy + fw * 0.7} L ${fx + fw * 0.35} ${fy + fw * 0.4} L ${fx + fw * 0.55} ${fy + fw * 0.55} L ${fx + fw * 0.7} ${fy + fw * 0.35} L ${fx + fw * 0.92} ${fy + fw * 0.7} Z`} fill={rig.grade(i ? p.accent : '#5a8a5a')} />
                      <circle cx={fx + fw * 0.72} cy={fy + fw * 0.22} r={fw * 0.06} fill={rig.grade('#ffd166')} />
                    </Box3D>
                  </g>
                );
              })}
            </g>
          );
        },
      },
      {
        key: 'light', d: 4.8, fx: true, min: 1, blur: false, draw: (E, L) => E.preset.shafts ? (
          <Shafts ox={E.rig.lx > 0 ? E.g.W * 0.8 : E.g.W * 0.2} oy={L.gy * 0.3} angle={E.rig.lx > 0 ? -38 : 38} spread={20} length={E.g.H * 0.8} count={4} width={60 * E.g.u} t={E.t} opacity={0.38 * E.rig.bloom} seed={4} />
        ) : null,
      },
      {
        key: 'sofa', d: 4.0, draw: (E, L) => {
          const { g, rig } = E;
          const k = g.u * L.k;
          const w = Math.min(1500 * k, g.W * 0.9);
          const x = g.cx - w / 2;
          const seatY = L.gy - 180 * k;
          return (
            <g>
              <ellipse cx={g.cx} cy={L.gy} rx={w * 0.58} ry={20 * k} fill={gurl('contact')} />
              <Box3D d={L.d} x={x} y={seatY - 260 * k} w={w} h={260 * k} dz={0.25} mat="fabric" color={fabric} />
              <Box3D d={L.d} x={x - 60 * k} y={seatY} w={w + 120 * k} h={180 * k} dz={0.6} mat="fabric" color={fabric} />
              {[0, 1, 2].map((i) => (
                <Material key={i} type="fabric" color={mix(fabric, '#ffffff', 0.15)} form="sphere"><rect x={x + 30 * k + i * (w - 60 * k) / 3} y={seatY - 210 * k} width={(w - 90 * k) / 3} height={190 * k} rx={40 * k} /></Material>
              ))}
              {[x - 90 * k, x + w - 10 * k].map((ax, i) => <Material key={i} type="fabric" color={rig.shade(rig.grade(fabric), 0.1)} raw form="cyl"><rect x={ax} y={seatY - 120 * k} width={100 * k} height={300 * k} rx={30 * k} /></Material>)}
              <Material type="fabric" color={p.accent} form="sphere"><rect x={x + w * 0.62} y={seatY - 150 * k} width={140 * k} height={120 * k} rx={30 * k} transform={`rotate(12 ${x + w * 0.62} ${seatY - 90 * k})`} /></Material>
            </g>
          );
        },
      },
      {
        key: 'lamp', d: 3.3, draw: (E, L) => {
          const { g, rig } = E;
          const k = g.u * L.k;
          const left = rig.lx > 0;
          const x = L.x(left ? g.W * 0.02 : g.W * 0.98);
          return (
            <g>
              <ellipse cx={x} cy={L.gy} rx={140 * k} ry={14 * k} fill={gurl('contact')} />
              <Box3D d={L.d} x={x - 120 * k} y={L.gy - 330 * k} w={240 * k} h={330 * k} dz={0.35} mat="wood" color="#7a5034" />
              <Material type="metal" color="#c9a35a"><rect x={x - 8 * k} y={L.gy - 620 * k} width={16 * k} height={290 * k} /></Material>
              <circle cx={x} cy={L.gy - 640 * k} r={260 * k} fill={gurl('glow')} opacity={(rig.cine ? 0.9 : 0.45) * rig.bloom} />
              <Material type="fabric" color="#f7ead0"><path d={`M ${x - 70 * k} ${L.gy - 740 * k} h ${140 * k} l ${40 * k} ${140 * k} h ${-220 * k} Z`} /></Material>
              <path d={`M ${x - 110 * k} ${L.gy - 600 * k} h ${220 * k}`} stroke="#fff3cf" strokeOpacity={rig.cine ? 0.9 : 0.5} strokeWidth={6 * k} />
            </g>
          );
        },
      },
      {
        key: 'plant', d: 3.0, min: 1, draw: (E, L) => {
          const { g, rig } = E;
          const k = g.u * L.k;
          const x = L.x(rig.lx > 0 ? g.W * 0.98 : g.W * 0.02);
          return (
            <g>
              <ellipse cx={x} cy={L.gy} rx={110 * k} ry={12 * k} fill={gurl('contact')} />
              {Array.from({ length: 9 }).map((_, i) => {
                const a = -70 + i * 17 + Math.sin(E.t + i) * 2;
                return <ellipse key={i} cx={x} cy={L.gy - 380 * k} rx={34 * k} ry={170 * k} fill={rig.grade(i % 2 ? '#3f7a36' : '#4f9a4a')} transform={`rotate(${a} ${x} ${L.gy - 220 * k})`} />;
              })}
              <Material type="clay" color="#c2754a"><path d={`M ${x - 90 * k} ${L.gy - 200 * k} h ${180 * k} l ${-24 * k} ${200 * k} h ${-132 * k} Z`} /></Material>
            </g>
          );
        },
      },
      {
        key: 'dust', d: 2.8, fx: true, min: 1, blur: false,
        draw: (E) => E.preset.particles ? <Particles count={E.preset.particles} seed={15} area={[E.g.W * 0.1, 0, E.g.W * 0.8, E.g.H * 0.7]} t={E.t} size={3 * E.g.u} rise={5} opacity={0.6} /> : null,
      },
      {
        key: 'fg', d: 1.38, draw: (E, L) => {
          const { g, rig } = E;
          const y = fgY(E, L);
          const x = rig.lx > 0 ? -g.W * 0.02 : g.W * 1.02;
          return <Bush x={x} y={y + 40 * g.u} s={2.2 * g.u * L.k} color="#4f8a40" d={L.d} seed={12 + (E.vseed || 0)} />;
        },
      },
    ],
  };
}

// --- LABORATORY: tiled wall, ceiling lights, shelves with glassware, whiteboard, poster, bench, bubbles -------
export function laboratuvar(E) {
  const { p } = E;
  const liquids = [p.accent, p.palette[1] || '#3bb6a0', p.palette[2] || '#e86a8a', '#6fb1fc'];
  return {
    ground: { kind: 'tiles', near: '#d9e1e6', far: '#e8eef1', back: WALL_D + 0.5, wall: WALL_D, sheen: 1.2 },
    layers: [
      {
        key: 'wall', d: WALL_D, draw: (E, L) => {
          const { g, rig } = E;
          const Hw = L.gy;
          const k = g.u * L.k;
          const sw = Math.min(g.W * 0.84, Hw * 1.4);
          const sx = g.cx - sw / 2;
          const wbw = Math.min(g.W * 0.4, Hw * 0.7);
          const left = rig.lx > 0;
          const wbx = left ? g.W * 0.06 : g.W * 0.94 - wbw;
          const ptx = left ? wbx + wbw + g.W * 0.06 : g.W * 0.06;
          const ptw = Math.min(g.W * 0.3, Hw * 0.5);
          return (
            <g>
              <Wall E={E} L={L} color="#e6edf1" lower="#d3e2ea" lowerMat="tile" lowerH={0.42} />
              {[0.2, 0.5, 0.8].map((f, i) => (
                <g key={i}>
                  <rect x={g.W * f - 110 * g.u} y={-g.H * 0.02} width={220 * g.u} height={22 * g.u} fill="#fbfdff" />
                  <ellipse cx={g.W * f} cy={0} rx={300 * g.u} ry={150 * g.u} fill={gurl('glow')} opacity={0.5 * rig.bloom} />
                </g>
              ))}
              <rect x={wbx} y={Hw * 0.12} width={wbw} height={wbw * 0.55} fill={rig.grade('#fbfcfd')} stroke={rig.grade('#9aa6b2')} strokeWidth={10 * k} />
              <g stroke={rig.grade('#3a5a8c')} strokeWidth={Math.max(2, 5 * k)} fill="none" strokeLinecap="round">
                {[[0.25, 0.3], [0.55, 0.2], [0.42, 0.55], [0.72, 0.5]].map(([a, b], i, arr) => i ? <line key={i} x1={wbx + wbw * arr[i - 1][0]} y1={Hw * 0.12 + wbw * 0.55 * arr[i - 1][1]} x2={wbx + wbw * a} y2={Hw * 0.12 + wbw * 0.55 * b} /> : null)}
                {[[0.25, 0.3], [0.55, 0.2], [0.42, 0.55], [0.72, 0.5]].map(([a, b], i) => <circle key={`a${i}`} cx={wbx + wbw * a} cy={Hw * 0.12 + wbw * 0.55 * b} r={wbw * 0.045} fill={rig.grade(liquids[i])} stroke="none" />)}
                {[0.72, 0.84].map((f, i) => <path key={`l${i}`} d={`M ${wbx + wbw * 0.1} ${Hw * 0.12 + wbw * 0.55 * f} h ${wbw * (0.5 - i * 0.15)}`} />)}
              </g>
              <g>
                {Array.from({ length: 6 * 4 }).map((_, i) => {
                  const cw = ptw / 6;
                  return <rect key={i} x={ptx + (i % 6) * cw + 2} y={Hw * 0.14 + Math.floor(i / 6) * cw * 0.9 + 2} width={cw - 4} height={cw * 0.9 - 4} fill={rig.grade(liquids[(i * 7) % liquids.length])} fillOpacity={0.35 + 0.4 * rnd(i)} />;
                })}
              </g>
              {[0.62, 0.78].map((f, r) => (
                <g key={r}>
                  <Box3D d={L.d} x={sx} y={Hw * f} w={sw} h={14 * k} dz={0.3} mat="metal" color="#c9d3dc" />
                  {Array.from({ length: 7 }).map((_, i) => (
                    <Flask key={i} E={E} x={sx + sw * (0.08 + i * 0.14)} y={Hw * f} s={k * (0.9 + rnd(i + r * 5) * 0.4)} liquid={liquids[(i + r) % liquids.length]} />
                  ))}
                </g>
              ))}
            </g>
          );
        },
      },
      {
        key: 'bench', d: 3.4, draw: (E, L) => {
          const { g } = E;
          const k = g.u * L.k;
          const w = g.W > g.H ? g.W * 1.05 : g.W * 1.2;
          const x = g.cx - w / 2;
          const top = L.gy - 330 * k;
          return (
            <g>
              <ellipse cx={g.cx} cy={L.gy} rx={w * 0.55} ry={18 * k} fill={gurl('contact')} />
              <Box3D d={L.d} x={x} y={top + 30 * k} w={w} h={300 * k} dz={0.55} mat="metal" color="#dfe6ec">
                {Array.from({ length: 6 }).map((_, i) => <rect key={i} x={x + (w / 6) * i + 10 * k} y={top + 50 * k} width={w / 6 - 20 * k} height={250 * k} fill="none" stroke="#9aa6b2" strokeOpacity="0.5" strokeWidth={3 * k} />)}
              </Box3D>
              <Box3D d={L.d} x={x - 20 * k} y={top} w={w + 40 * k} h={30 * k} dz={0.6} mat="stone" color="#3d4654" topColor="#4a5463" />
              <Flask E={E} x={L.x(g.W * 0.16)} y={top} s={k * 1.4} liquid={liquids[0]} bubble />
              <Beaker E={E} x={L.x(g.W * 0.3)} y={top} s={k * 1.3} liquid={liquids[1]} />
              <Microscope E={E} x={L.x(g.W * 0.8)} y={top} s={k * 1.5} />
              <Flask E={E} x={L.x(g.W * 0.93)} y={top} s={k * 1.1} liquid={liquids[2]} bubble />
            </g>
          );
        },
      },
      {
        key: 'bubbles', d: 2.7, fx: true, min: 1, blur: false,
        draw: (E) => E.preset.particles ? <Particles count={Math.round(E.preset.particles * 0.6)} seed={31} area={[-E.g.W * 0.05, E.g.H * 0.1, E.g.W * 1.1, E.g.H * 0.6]} t={E.t} size={4 * E.g.u} kind="bubble" color={mix(E.rig.rim, '#ffffff', 0.4)} rise={20} opacity={0.5} /> : null,
      },
      {
        key: 'fg', d: 1.38, draw: (E, L) => {
          const { g, rig } = E;
          const k = g.u * L.k;
          const y = fgY(E, L);
          const x = rig.lx > 0 ? g.W * 0.06 : g.W * 0.94;
          return (
            <g>
              <Flask E={E} x={x} y={y - 20 * k} s={k * 1.4} liquid={liquids[3]} />
              <g>
                {[0, 1, 2].map((i) => (
                  <g key={i}>
                    <Material type="glass" color="#dff1fa"><rect x={x + (rig.lx > 0 ? 120 : -200) * k + i * 40 * k} y={y - 240 * k} width={26 * k} height={200 * k} rx={13 * k} /></Material>
                    <rect x={x + (rig.lx > 0 ? 120 : -200) * k + i * 40 * k + 3 * k} y={y - 140 * k} width={20 * k} height={96 * k} rx={10 * k} fill={rig.grade(liquids[i])} fillOpacity="0.8" />
                  </g>
                ))}
              </g>
            </g>
          );
        },
      },
    ],
  };
}
