import React from 'react';
import { AbsoluteFill } from 'remotion';
import { mix } from '../theme';
import { groundLine, groundPoint, ZC } from './projection';
import { useEngine } from './ParallaxCamera';
import { rnd, pts } from './environments/primitives';

// The ground plane, projected through the camera on every frame. Unlike a sliding backdrop strip, its lines
// converge to the horizon and the near ground sweeps faster than the far ground during a pan; objects of every
// depth layer stand exactly on it (same projection). kinds: grass, meadow, planks, tiles, flagstone, street,
// sand, lunar. spec: { kind, near, far, ...kind options } with colours before grading.

const Z_FAR = 400;
const f2 = (v) => Math.round(v * 100) / 100;
// Geometric depth steps between a and b (evenly spaced on screen-ish)
const steps = (a, b, n) => Array.from({ length: n + 1 }).map((_, i) => a * Math.pow(b / a, i / n));

// Ground of the stage (full-frame layer). GroundContent is the bare SVG content, also used by the static
// location plate (LocationPlate.jsx). A mirrored place (redraw variation) mirrors its ground too.
export const PerspectiveGround = ({ spec }) => {
  const { g } = useEngine();
  return (
    <AbsoluteFill>
      <svg width={g.W} height={g.H} style={{ position: 'absolute', inset: 0, overflow: 'visible' }}>
        <GroundContent spec={spec} />
      </svg>
    </AbsoluteFill>
  );
};

export const GroundContent = ({ spec }) => {
  const E = useEngine();
  const { cam, g, rig, preset, t } = E;
  const P = (X, z) => groundPoint(X, z, cam, g);
  const Y = (z) => groundLine(z, cam, g);
  const zMin = Math.max(cam.z + 0.35, 0.6);
  const yH = Y(Z_FAR);
  const near = rig.grade(spec.near);
  const far = rig.air(spec.far || spec.near, 14);
  const W = g.W;
  const span = (z) => (W * 1.2 * (z - cam.z)) / ZC; // half world-width visible at depth z (+ margin)
  const id = `e25-ground-${spec.kind}${E.ns || ''}`;
  const detail = [];

  if (spec.kind === 'grass' || spec.kind === 'meadow') {
    // Alternating meadow bands give the eye depth rhythm
    const zs = steps(zMin, 40, 14);
    for (let i = 0; i < zs.length - 1; i += 2) {
      detail.push(<rect key={`b${i}`} x={-W} y={f2(Y(zs[i + 1]))} width={W * 3} height={f2(Y(zs[i]) - Y(zs[i + 1]))} fill={rig.shadow} fillOpacity={0.05} />);
    }
    if (spec.path) {
      // A winding path receding to the horizon
      const L = [];
      const R = [];
      for (const z of steps(zMin, 60, 36)) {
        const X = g.cx + spec.path.x * W + Math.sin(z * 0.45 + 0.8) * 260 * Math.min(1, z / 6);
        const w = spec.path.w;
        L.push(P(X - w, z));
        R.push(P(X + w, z));
      }
      const poly = [...L, ...R.reverse()];
      detail.push(<polygon key="path" points={pts(poly)} fill={rig.grade(spec.path.color)} />);
      detail.push(<polygon key="pathT" points={pts(poly)} fill={`url(#${id}-fade)`} />);
    }
    // Grass tufts on a jittered world grid
    const rows = steps(Math.max(zMin, 1.05), 16, preset.level >= 2 ? 15 : 10);
    rows.forEach((z, r) => {
      const half = span(z);
      const n = 9;
      for (let i = 0; i < n; i++) {
        const X = g.cx - half + ((i + rnd(r * 31 + i)) / n) * half * 2;
        const zz = z * (1 + (rnd(r * 17 + i) - 0.5) * 0.08);
        const [sx, sy] = P(X, zz);
        const k = ZC / Math.max(0.1, zz - cam.z);
        const h = 34 * k * g.u * (0.7 + rnd(r + i * 7) * 0.6);
        const c = rig.air(i % 3 ? mix(spec.near, '#1d4d22', 0.35) : mix(spec.near, '#d8f0a0', 0.3), zz * 2.2);
        const sway = Math.sin(t * 1.5 + i + r) * h * 0.08;
        detail.push(
          <path key={`t${r}-${i}`} d={`M ${f2(sx - h * 0.3)} ${f2(sy)} q ${f2(h * 0.05)} ${f2(-h * 0.6)} ${f2(-h * 0.18 + sway)} ${f2(-h)} q ${f2(h * 0.24)} ${f2(h * 0.4)} ${f2(h * 0.3)} ${f2(h * 0.5)} q ${f2(h * 0.1)} ${f2(-h * 0.5)} ${f2(h * 0.32 + sway)} ${f2(-h * 0.8)} q ${f2(-h * 0.08)} ${f2(h * 0.5)} ${f2(h * 0.16)} ${f2(h * 0.8)} Z`} fill={c} />,
        );
        if (spec.flowers && rnd(r * 13 + i * 5) > 0.72) {
          detail.push(<circle key={`f${r}-${i}`} cx={f2(sx + h * 0.4)} cy={f2(sy - h * 0.55)} r={f2(Math.max(1.2, h * 0.13))} fill={rig.air(spec.flowers[(r + i) % spec.flowers.length], zz * 2)} />);
        }
      }
    });
  } else if (spec.kind === 'planks' || spec.kind === 'tiles' || spec.kind === 'flagstone') {
    // Floor: joints converge to the vanishing point (X lines) and step toward the horizon (z lines)
    const zBack = spec.back || 12;
    const plank = spec.kind === 'planks' ? 110 : spec.kind === 'tiles' ? 150 : 210;
    const half = span(zBack) * 1.4;
    const start = Math.floor((g.cx - half) / plank);
    const end = Math.ceil((g.cx + half) / plank);
    const zs = spec.kind === 'planks' ? steps(zMin, zBack, 26) : (() => {
      // square-ish tiles: depth step ~ tile size in depth units
      const out = [zMin];
      while (out[out.length - 1] < zBack) out.push(out[out.length - 1] + (spec.kind === 'tiles' ? 0.32 : 0.48));
      return out;
    })();
    const line = rig.shade(near, 0.45);
    if (spec.kind !== 'planks') {
      // light/dark tile variation
      zs.slice(0, -1).forEach((z, r) => {
        for (let i = start; i < end; i++) {
          if ((spec.kind === 'tiles' && (i + r) % 2) || (spec.kind === 'flagstone' && rnd(i * 7 + r * 13) > 0.55)) {
            const off = spec.kind === 'flagstone' && r % 2 ? plank / 2 : 0;
            const q = [P(i * plank + off, zs[r + 1]), P((i + 1) * plank + off, zs[r + 1]), P((i + 1) * plank + off, z), P(i * plank + off, z)];
            detail.push(<polygon key={`q${r}-${i}`} points={pts(q)} fill={spec.kind === 'tiles' ? rig.shadow : rnd(i + r) > 0.5 ? '#ffffff' : rig.shadow} fillOpacity={spec.kind === 'tiles' ? 0.05 : 0.06} />);
          }
        }
      });
    }
    // X joints
    for (let i = start; i <= end; i++) {
      if (spec.kind === 'flagstone') {
        zs.slice(0, -1).forEach((z, r) => {
          const off = r % 2 ? plank / 2 : 0;
          const [ax, ay] = P(i * plank + off, z);
          const [bx, by] = P(i * plank + off, zs[r + 1]);
          detail.push(<line key={`x${i}-${r}`} x1={f2(ax)} y1={f2(ay)} x2={f2(bx)} y2={f2(by)} stroke={line} strokeOpacity="0.5" strokeWidth={Math.max(1, 3 * g.u * ZC / z)} />);
        });
      } else {
        const [ax, ay] = P(i * plank, zMin);
        const [bx, by] = P(i * plank, zBack);
        detail.push(<line key={`x${i}`} x1={f2(ax)} y1={f2(ay)} x2={f2(bx)} y2={f2(by)} stroke={line} strokeOpacity={spec.kind === 'planks' ? 0.5 : 0.35} strokeWidth={Math.max(1, 3 * g.u)} />);
      }
    }
    // z joints (planks: staggered short seams)
    zs.forEach((z, r) => {
      const y = Y(z);
      const sw = Math.max(1, 3 * g.u * Math.min(1.5, ZC / z));
      if (spec.kind === 'planks') {
        if (r % 3 !== 0) return;
        for (let i = start; i < end; i++) {
          if (rnd(i * 3 + r) > 0.5) continue;
          const [ax] = P(i * plank, z);
          const [bx] = P((i + 1) * plank, z);
          detail.push(<line key={`z${r}-${i}`} x1={f2(ax)} y1={f2(y)} x2={f2(bx)} y2={f2(y)} stroke={line} strokeOpacity="0.4" strokeWidth={sw} />);
        }
      } else {
        detail.push(<line key={`z${r}`} x1={-W} y1={f2(y)} x2={W * 2} y2={f2(y)} stroke={line} strokeOpacity={spec.kind === 'tiles' ? 0.35 : 0.5} strokeWidth={sw} />);
      }
    });
    // A reflective sheen on the floor under the key light (polished planks / tiles)
    if (spec.sheen) {
      const sx = g.W * rig.sun.x;
      detail.push(<ellipse key="sheen" cx={f2(sx - cam.x * 0.4)} cy={f2(Y(zBack * 0.45))} rx={W * 0.4} ry={f2((Y(zMin + 0.5) - Y(zBack)) * 0.35)} fill="url(#e25-glow)" opacity={0.22 * spec.sheen} />);
    }
  } else if (spec.kind === 'street') {
    // Side-on street: near sidewalk (cast stands here), curb, asphalt road, far curb and sidewalk.
    const { curb = 3.3, road = 6.2, farZ: farWalk = 7.2 } = spec;
    const band = (z0, z1, color, key) => <rect key={key} x={-W} y={f2(Y(z1))} width={W * 3} height={f2(Y(z0) - Y(z1))} fill={rig.air(color, (z0 + z1))} />;
    detail.push(band(curb, road, spec.asphalt, 'road'));
    detail.push(band(road, farWalk, spec.near, 'farwalk'));
    // curbs: lit top edge + shaded face
    for (const z of [curb, road]) {
      detail.push(<rect key={`c${z}`} x={-W} y={f2(Y(z) - 10 * g.u * ZC / z)} width={W * 3} height={f2(10 * g.u * ZC / z)} fill={rig.lit(near, 0.3)} />);
      detail.push(<rect key={`cs${z}`} x={-W} y={f2(Y(z))} width={W * 3} height={f2(6 * g.u * ZC / z)} fill={rig.shadow} fillOpacity="0.35" />);
    }
    // dashed centre line
    const zc = (curb + road) / 2;
    for (let i = -30; i < 30; i++) {
      const [ax, ay] = P(i * 240, zc);
      const [bx] = P(i * 240 + 130, zc);
      detail.push(<rect key={`d${i}`} x={f2(ax)} y={f2(ay - 3 * g.u)} width={f2(bx - ax)} height={f2(7 * g.u * ZC / zc)} fill={rig.grade('#f2e6b8')} fillOpacity="0.8" />);
    }
    // sidewalk paving (near)
    const zs = [];
    for (let z = zMin; z < curb; z += 0.36) zs.push(z);
    zs.forEach((z, r) => detail.push(<line key={`p${r}`} x1={-W} y1={f2(Y(z))} x2={W * 2} y2={f2(Y(z))} stroke={rig.shade(near, 0.4)} strokeOpacity="0.4" strokeWidth={Math.max(1, 2.5 * g.u)} />));
    for (let i = -25; i <= 25; i++) {
      const [ax, ay] = P(g.cx + i * 160, zMin);
      const [bx, by] = P(g.cx + i * 160, curb);
      detail.push(<line key={`px${i}`} x1={f2(ax)} y1={f2(ay)} x2={f2(bx)} y2={f2(by)} stroke={rig.shade(near, 0.4)} strokeOpacity="0.35" strokeWidth={Math.max(1, 2.5 * g.u)} />);
    }
  } else if (spec.kind === 'sand') {
    // Ripples: wavy depth lines, a lit and a shaded edge each
    steps(Math.max(zMin, 0.9), 30, 20).forEach((z, r) => {
      const ptsTop = [];
      for (let i = -20; i <= 20; i++) {
        const X = g.cx + i * 70;
        const [sx, sy] = P(X, z + Math.sin(i * 0.9 + r * 1.7) * 0.06 * z);
        ptsTop.push(`${f2(sx)} ${f2(sy)}`);
      }
      const sw = Math.max(1, 4 * g.u * ZC / z);
      detail.push(<path key={`r${r}`} d={`M ${ptsTop.join(' L ')}`} fill="none" stroke={rig.lit(near, 0.4)} strokeOpacity="0.35" strokeWidth={sw} />);
      detail.push(<path key={`rs${r}`} d={`M ${ptsTop.join(' L ')}`} transform={`translate(0 ${f2(sw * 1.5)})`} fill="none" stroke={rig.shadow} strokeOpacity="0.16" strokeWidth={sw} />);
    });
    // Caustics: moving light net projected on the sea floor
    if (preset.level >= 2) {
      steps(Math.max(zMin, 1), 10, 9).forEach((z, r) => {
        const line = [];
        for (let i = -16; i <= 16; i++) {
          const X = g.cx + i * 90;
          const [sx, sy] = P(X + Math.sin(t * 0.9 + i * 0.7 + r) * 30, z + Math.sin(t * 1.1 + i * 1.3 + r * 2) * 0.05 * z);
          line.push(`${f2(sx)} ${f2(sy)}`);
        }
        detail.push(<path key={`c${r}`} d={`M ${line.join(' L ')}`} fill="none" stroke={rig.key} strokeOpacity={0.18} strokeWidth={Math.max(1, 5 * g.u * ZC / z)} />);
      });
    }
  } else if (spec.kind === 'lunar') {
    // Craters: projected ellipses with a lit rim on the side facing the light and a shaded bowl
    const L = rig.lx > 0 ? 1 : -1;
    for (let i = 0; i < 26; i++) {
      const z = 1.1 * Math.pow(30 / 1.1, rnd(i * 3));
      const X = g.cx + (rnd(i * 7) - 0.5) * span(z) * 1.8;
      const R = 70 + rnd(i * 11) * 160;
      const [cx, cy] = P(X, z);
      const k = ZC / Math.max(0.1, z - cam.z);
      const rx = R * k * g.u;
      const [, yBack] = P(X, z + R / 380);
      const [, yFront] = P(X, Math.max(cam.z + 0.2, z - R / 380));
      const ry = Math.max(1, (yFront - yBack) / 2);
      detail.push(
        <g key={`cr${i}`}>
          <ellipse cx={f2(cx)} cy={f2(cy)} rx={f2(rx * 1.12)} ry={f2(ry * 1.15)} fill={rig.lit(near, 0.18)} fillOpacity="0.5" />
          <ellipse cx={f2(cx)} cy={f2(cy)} rx={f2(rx)} ry={f2(ry)} fill={rig.shade(near, 0.35)} />
          <ellipse cx={f2(cx + L * rx * 0.18)} cy={f2(cy + ry * 0.12)} rx={f2(rx * 0.8)} ry={f2(ry * 0.78)} fill={near} fillOpacity="0.7" />
        </g>,
      );
    }
    for (let i = 0; i < 60; i++) {
      const z = 1 * Math.pow(40, rnd(i * 5 + 1));
      const [sx, sy] = P(g.cx + (rnd(i * 13) - 0.5) * span(z) * 2, z);
      detail.push(<circle key={`pb${i}`} cx={f2(sx)} cy={f2(sy)} r={f2(Math.max(0.8, 6 * g.u * ZC / z))} fill={rig.shade(near, 0.4)} fillOpacity="0.6" />);
    }
  }

  // A rug lying on the floor (projected, so it foreshortens and slides correctly under the cast)
  if (spec.rug) {
    const quad = (X0, X1, z0, z1) => pts([P(X0, z1), P(X1, z1), P(X1, z0), P(X0, z0)]);
    const hw = Math.min(g.W * 0.44, 760 * g.u);
    const z0 = Math.max(zMin, ZC - 0.75);
    const z1 = ZC + 1.25;
    detail.push(<polygon key="rugS" points={quad(g.cx - hw, g.cx + hw, z0 + 0.06, z1 + 0.06)} fill={rig.shadow} fillOpacity="0.25" />);
    detail.push(<polygon key="rugB" points={quad(g.cx - hw, g.cx + hw, z0, z1)} fill={rig.grade(spec.rug.border)} />);
    detail.push(<polygon key="rugI" points={quad(g.cx - hw + 40, g.cx + hw - 40, z0 + 0.12, z1 - 0.14)} fill={rig.grade(spec.rug.color)} />);
    [0.3, 0.5, 0.7].forEach((f, i) => {
      const z = z0 + 0.12 + (z1 - z0 - 0.26) * f;
      detail.push(<polygon key={`rugP${i}`} points={quad(g.cx - hw + 70, g.cx + hw - 70, z - 0.03, z + 0.03)} fill={rig.grade(spec.rug.border)} fillOpacity="0.55" />);
    });
  }

  // Contact shadow line at the base of a back wall (interiors): ambient occlusion where floor meets wall
  if (spec.wall) {
    const yw = Y(spec.wall);
    detail.push(<rect key="wallAO" x={-W} y={f2(yw)} width={W * 3} height={f2((Y(spec.wall - 0.9) - yw))} fill="url(#e25-ao-up)" opacity="0.6" />);
  }

  return (
    <g transform={E.mirror ? `translate(${2 * g.cx} 0) scale(-1 1)` : undefined}>
        <defs>
          <linearGradient id={`${id}-fill`} gradientUnits="userSpaceOnUse" x1="0" y1={f2(yH)} x2="0" y2={g.H}>
            <stop offset="0" stopColor={far} />
            <stop offset="0.18" stopColor={mix(far, near, 0.6)} />
            <stop offset="1" stopColor={near} />
          </linearGradient>
          <linearGradient id={`${id}-fade`} gradientUnits="userSpaceOnUse" x1="0" y1={f2(yH)} x2="0" y2={g.H}>
            <stop offset="0" stopColor={rig.haze} stopOpacity="0.85" />
            <stop offset="0.5" stopColor={rig.haze} stopOpacity="0.1" />
            <stop offset="1" stopColor={rig.shadow} stopOpacity="0.15" />
          </linearGradient>
          <linearGradient id={`${id}-haze`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor={rig.haze} stopOpacity="0.9" />
            <stop offset="1" stopColor={rig.haze} stopOpacity="0" />
          </linearGradient>
        </defs>
        <rect x={-g.W} y={f2(yH)} width={g.W * 3} height={g.H * 2} fill={`url(#${id}-fill)`} />
        {detail}
        {/* aerial haze toward the horizon and a gentle darkening toward the camera */}
        <rect x={-g.W} y={f2(yH - 2)} width={g.W * 3} height={f2(Math.max(1, Y(8) - yH + 2))} fill={`url(#${id}-haze)`} opacity={0.45 * preset.fog} />
    </g>
  );
};
