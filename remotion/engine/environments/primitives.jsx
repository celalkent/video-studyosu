import React from 'react';
import { mix } from '../../theme';
import { relayer, restAtDepth, ZC } from '../projection';
import { Material } from '../MaterialRenderer';
import { useEngine } from '../ParallaxCamera';
import { gurl } from '../shading';

// Reusable environment primitives. All are authored in the rest coordinates of the depth layer they sit in
// (see DepthLayer). 3D props (Box3D, Column3D) project their back faces through the camera every frame, so their
// sides and tops open and close as the camera moves: true perspective, not a sliding cut-out.

// Deterministic pseudo-random in [0, 1) (no Math.random: every frame must be reproducible)
export const rnd = (n) => {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
};
const f2 = (v) => Math.round(v * 100) / 100;
export const pts = (list) => list.map(([x, y]) => `${f2(x)},${f2(y)}`).join(' ');
export const lerp2 = ([ax, ay], [bx, by], t) => [ax + (bx - ax) * t, ay + (by - ay) * t];
// Point inside a quad (a b c d, clockwise) at (s, t)
export const bilerp = (q, s, t) => lerp2(lerp2(q[0], q[1], s), lerp2(q[3], q[2], s), t);

// --- 3D props ------------------------------------------------------------------
// Box3D: front face (x, y, w, h) at layer depth d, extruded dz deeper. mat: material of the box;
// faceDeco(face, quad): extra drawing on a visible side/top face; children: drawing on the front face.
export const Box3D = ({ d, x, y, w, h, dz, mat = 'wood', color, topColor, sideColor, faceDeco, children, noBottom = false }) => {
  const { cam, g, rig, preset } = useEngine();
  const base = rig.grade(color || '#999999');
  const F = [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];
  const B = preset.boxes
    ? F.map(([px, py]) => {
      const [bx, by] = restAtDepth(px, py, d, dz, g);
      return relayer(bx, by, d + dz, d, cam, g);
    })
    : F;
  const faces = [
    { name: 'top', q: [F[0], F[1], B[1], B[0]], visible: B[0][1] < F[0][1] - 0.5 },
    { name: 'bottom', q: [F[3], F[2], B[2], B[3]], visible: !noBottom && B[3][1] > F[3][1] + 0.5 },
    { name: 'left', q: [F[0], F[3], B[3], B[0]], visible: B[0][0] < F[0][0] - 0.5 },
    { name: 'right', q: [F[1], F[2], B[2], B[1]], visible: B[1][0] > F[1][0] + 0.5 },
  ];
  const faceColor = (n) => {
    if (n === 'top') return topColor ? rig.grade(topColor) : rig.lit(base, 0.2);
    if (n === 'bottom') return rig.shade(base, 0.5);
    const c = sideColor ? rig.grade(sideColor) : base;
    const lit = (n === 'right') === rig.lx > 0;
    return lit ? rig.lit(c, 0.1) : rig.shade(c, 0.32);
  };
  return (
    <g>
      {faces.filter((f) => f.visible).map((f) => (
        <g key={f.name}>
          <Material type={mat} color={faceColor(f.name)} raw form={f.name === 'top' ? null : 'flat'}><polygon points={pts(f.q)} /></Material>
          {faceDeco ? faceDeco(f.name, f.q) : null}
        </g>
      ))}
      <Material type={mat} color={base} raw><rect x={x} y={y} width={w} height={h} /></Material>
      {children}
    </g>
  );
};

// Column3D: a fluted column (or any vertical cylinder) standing at bottom y, centre x, radius r, height h.
// The top and bottom caps are ellipses whose openness comes from the camera height (projected back point).
export const Column3D = ({ d, x, bottom, r, h, color, mat = 'marble', flutes = 5, capital = true }) => {
  const { cam, g, rig } = useEngine();
  const dz = (r / (ZC / d)) / 520; // cylinder depth in depth units (r is in rest px at this depth)
  const capY = (y) => {
    const [, by] = relayer(...restAtDepth(x, y, d, dz * 2, g), d + dz * 2, d, cam, g);
    return (by - y) / 2; // signed half-height of the cap ellipse
  };
  const top = bottom - h;
  const ryTop = capY(top);
  const ryBot = capY(bottom);
  const base = rig.grade(color);
  const shaft = (
    <path d={`M ${x - r} ${top} L ${x - r} ${bottom} A ${r} ${Math.abs(ryBot)} 0 0 0 ${x + r} ${bottom} L ${x + r} ${top} Z`} />
  );
  return (
    <g>
      <Material type={mat} color={base} raw form="cyl">{shaft}</Material>
      {Array.from({ length: flutes }).map((_, i) => {
        const a = ((i + 0.5) / flutes) * Math.PI;
        const fx = x - Math.cos(a) * r * 0.88;
        return <line key={i} x1={f2(fx)} y1={top + 4} x2={f2(fx)} y2={bottom - 2} stroke={rig.shade(base, 0.5)} strokeOpacity={0.35 * Math.sin(a)} strokeWidth={Math.max(1, r * 0.07)} />;
      })}
      {ryTop > 0.3 ? <ellipse cx={x} cy={top} rx={r} ry={ryTop} fill={rig.lit(base, 0.25)} /> : null}
      {capital ? (
        <g>
          <Material type={mat} color={rig.lit(base, 0.06)} raw form="flat"><rect x={x - r * 1.3} y={top - r * 0.42} width={r * 2.6} height={r * 0.42} rx={r * 0.08} /></Material>
          <Material type={mat} color={base} raw form="flat"><rect x={x - r * 1.18} y={bottom - r * 0.3} width={r * 2.36} height={r * 0.32} /></Material>
          <rect x={x - r * 1.18} y={bottom - r * 0.02} width={r * 2.36} height={r * 0.08} fill={gurl('ao-down')} />
        </g>
      ) : null}
    </g>
  );
};

// --- Nature ---------------------------------------------------------------------
// Volumetric cloud: puffs with light-oriented shading and a darker underside
export const Cloud = ({ x, y, s, color = '#ffffff', opacity = 1, seed = 0 }) => {
  const { rig } = useEngine();
  const c = rig.grade(color);
  const puffs = [[-70, -6, 42], [-28, -34, 52], [22, -44, 62], [66, -20, 46], [96, 2, 34], [-100, 6, 30]];
  return (
    <g opacity={opacity}>
      <ellipse cx={x} cy={y + 8 * s} rx={118 * s} ry={30 * s} fill={rig.shade(c, 0.18)} />
      {puffs.map(([dx, dy, r], i) => {
        const rr = r * s * (0.85 + rnd(seed * 7 + i) * 0.3);
        return (
          <g key={i}>
            <circle cx={x + dx * s} cy={y + dy * s} r={rr} fill={c} />
            <circle cx={x + dx * s} cy={y + dy * s} r={rr} fill={gurl('sh-cloud')} />
          </g>
        );
      })}
    </g>
  );
};

// Mountain range: peaks with a lit face toward the key light, a shaded face away from it and snow caps.
export const Mountains = ({ peaks, baseY, color, snow, d }) => {
  const { rig } = useEngine();
  const c = rig.air(color, d);
  const lit = rig.air(rig.lit(color, 0.22), d);
  const dark = rig.air(rig.shade(color, 0.28), d);
  const snowC = snow ? rig.air(snow, d) : null;
  const L = rig.lx > 0;
  return (
    <g>
      {peaks.map(([px, ph, pw], i) => {
        const left = [px - pw, baseY];
        const right = [px + pw, baseY];
        const top = [px, baseY - ph];
        const mid = [px + (L ? -1 : 1) * pw * 0.12, baseY];
        return (
          <g key={i}>
            <polygon points={pts([left, top, right])} fill={c} />
            <polygon points={pts(L ? [top, right, mid] : [left, top, mid])} fill={lit} />
            <polygon points={pts(L ? [left, top, mid] : [top, right, mid])} fill={dark} fillOpacity="0.45" />
            {snowC ? (
              <polygon points={pts([lerp2(top, left, 0.26), top, lerp2(top, right, 0.26), lerp2(top, [px + pw * 0.08, baseY], 0.18), lerp2(top, [px - pw * 0.1, baseY], 0.22)])} fill={snowC} />
            ) : null}
          </g>
        );
      })}
    </g>
  );
};

// Rolling hill band with a light rim on its crest
export const HillBand = ({ x0, x1, y, amp, color, d, phase = 0, waves = 2.2, rim = true, taper = false }) => {
  const { rig, preset } = useEngine();
  const c = rig.air(color, d);
  const n = 28;
  const p = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    p.push([x0 + (x1 - x0) * t, y - amp * (taper ? Math.sin(t * Math.PI) : 1) * (0.55 + 0.45 * Math.sin(t * Math.PI * waves + phase))]);
  }
  const crest = `M ${p.map(([a, b]) => `${f2(a)} ${f2(b)}`).join(' L ')}`;
  return (
    <g>
      {/* the hill stands on the ground at its own depth: its base is the ground line there, so it never covers nearer ground */}
      <path d={`${crest} L ${x1} ${y + 2} L ${x0} ${y + 2} Z`} fill={c} />
      <path d={`${crest} L ${x1} ${y + 2} L ${x0} ${y + 2} Z`} fill={gurl('sh-ao')} opacity="0.35" />
      {rim && preset.level >= 2 ? <path d={crest} fill="none" stroke={rig.rim} strokeOpacity={0.35 * rig.rimStrength} strokeWidth={3} /> : null}
    </g>
  );
};

// Layered tree: bark trunk, back/mid/front foliage clusters, highlight clusters on the lit side, contact shadow.
// kind: round | pine | cypress. sway: degrees of crown sway.
export const Tree = ({ x, y, s, kind = 'round', leaf = '#4f9a4a', trunk = '#7d5236', d = ZC, seed = 0, sway = 0, shadow = true }) => {
  const { rig, preset } = useEngine();
  const L = rig.lx > 0 ? 1 : -1;
  const lc = rig.air(leaf, d);
  const dark = rig.air(rig.shade(leaf, 0.35), d);
  const light = rig.air(rig.lit(leaf, 0.28), d);
  const tc = rig.air(trunk, d);
  const rot = `rotate(${f2(sway)} ${x} ${y})`;
  if (kind === 'pine' || kind === 'cypress') {
    const w = kind === 'pine' ? 90 : 46;
    const hgt = kind === 'pine' ? 300 : 360;
    const tiers = kind === 'pine' ? 4 : 1;
    return (
      <g transform={rot}>
        {shadow ? <ellipse cx={x + L * -14 * s} cy={y} rx={w * 1.1 * s} ry={12 * s} fill={gurl('contact')} /> : null}
        <rect x={x - 8 * s} y={y - 60 * s} width={16 * s} height={60 * s} fill={tc} />
        {kind === 'cypress' ? (
          <g>
            <path d={`M ${x} ${y - hgt * s} C ${x + w * s} ${y - hgt * 0.7 * s} ${x + w * s} ${y - 70 * s} ${x} ${y - 40 * s} C ${x - w * s} ${y - 70 * s} ${x - w * s} ${y - hgt * 0.7 * s} ${x} ${y - hgt * s} Z`} fill={lc} />
            <path d={`M ${x} ${y - hgt * s} C ${x + L * w * s} ${y - hgt * 0.7 * s} ${x + L * w * s} ${y - 70 * s} ${x} ${y - 40 * s} Z`} fill={light} fillOpacity="0.55" />
          </g>
        ) : (
          Array.from({ length: tiers }).map((_, i) => {
            const ty = y - 50 * s - i * 62 * s;
            const tw = w * s * (1 - i * 0.2);
            const th = 120 * s;
            return (
              <g key={i}>
                <polygon points={pts([[x - tw, ty], [x, ty - th], [x + tw, ty]])} fill={lc} />
                <polygon points={pts([[x, ty - th], [x + L * tw, ty], [x + L * tw * 0.2, ty]])} fill={light} fillOpacity="0.6" />
                <polygon points={pts([[x - tw, ty], [x + tw, ty], [x, ty - 16 * s]])} fill={dark} fillOpacity="0.55" />
              </g>
            );
          })
        )}
      </g>
    );
  }
  // round crown
  const clusters = [[-62, -205, 64], [62, -210, 66], [0, -268, 78], [-30, -320, 52], [40, -322, 50], [-96, -250, 40], [96, -258, 42]];
  return (
    <g>
      {shadow ? <ellipse cx={x + L * -30 * s} cy={y + 2 * s} rx={130 * s} ry={20 * s} fill={gurl('contact')} /> : null}
      <Material type="bark" color={tc} raw><path d={`M ${x - 16 * s} ${y} L ${x - 10 * s} ${y - 200 * s} L ${x + 10 * s} ${y - 200 * s} L ${x + 18 * s} ${y} Z`} /></Material>
      <path d={`M ${x - 4 * s} ${y - 150 * s} L ${x + 40 * s} ${y - 215 * s}`} stroke={tc} strokeWidth={9 * s} strokeLinecap="round" />
      <g transform={rot}>
        {clusters.map(([dx, dy, r], i) => <circle key={`b${i}`} cx={x + dx * s} cy={y + dy * s} r={r * s * 1.04} fill={dark} />)}
        {clusters.map(([dx, dy, r], i) => {
          const rr = r * s * (0.86 + rnd(seed + i) * 0.16);
          const cx = x + (dx - 4 * L) * s;
          const cy = y + (dy - 6) * s;
          return (
            <g key={`m${i}`}>
              <circle cx={cx} cy={cy} r={rr} fill={lc} />
              {preset.textures ? <circle cx={cx} cy={cy} r={rr} fill={gurl('tx-leaf')} /> : null}
              <circle cx={cx} cy={cy} r={rr} fill={gurl('sh-sphere')} />
            </g>
          );
        })}
        {clusters.slice(0, preset.level >= 2 ? 7 : 3).map(([dx, dy, r], i) => (
          <circle key={`h${i}`} cx={x + (dx + L * r * 0.32) * s} cy={y + (dy - r * 0.32) * s} r={r * s * 0.42} fill={light} fillOpacity="0.55" />
        ))}
      </g>
    </g>
  );
};

export const Bush = ({ x, y, s, color = '#4f9a4a', d = ZC, seed = 0, berries }) => {
  const { rig } = useEngine();
  const L = rig.lx > 0 ? 1 : -1;
  const c = rig.air(color, d);
  const blobs = [[-46, -26, 40], [0, -44, 50], [48, -28, 42], [-16, -18, 36], [24, -16, 34]];
  return (
    <g>
      <ellipse cx={x - L * 10 * s} cy={y} rx={92 * s} ry={14 * s} fill={gurl('contact')} />
      {blobs.map(([dx, dy, r], i) => (
        <g key={i}>
          <circle cx={x + dx * s} cy={y + dy * s} r={r * s * (0.9 + rnd(seed + i) * 0.2)} fill={c} />
          <circle cx={x + dx * s} cy={y + dy * s} r={r * s * (0.9 + rnd(seed + i) * 0.2)} fill={gurl('sh-sphere')} />
        </g>
      ))}
      {berries ? blobs.slice(0, 4).map(([dx, dy], i) => <circle key={`f${i}`} cx={x + (dx + 10) * s} cy={y + (dy - 8) * s} r={6 * s} fill={rig.air(berries[i % berries.length], d)} />) : null}
    </g>
  );
};

// Grass blades (foreground / ground edges), swaying deterministically
export const Grass = ({ x0, x1, y, h, color = '#4f9a4a', count = 24, t = 0, seed = 0, d = ZC }) => {
  const { rig } = useEngine();
  const base = rig.air(rig.shade(color, 0.25), d);
  const tip = rig.air(rig.lit(color, 0.18), d);
  return (
    <g>
      {Array.from({ length: count }).map((_, i) => {
        const bx = x0 + (x1 - x0) * ((i + rnd(seed + i) * 0.8) / count);
        const bh = h * (0.55 + rnd(seed + i * 3) * 0.6);
        const lean = (rnd(seed + i * 5) - 0.5) * bh * 0.5 + Math.sin(t * 1.6 + i) * bh * 0.06;
        const w = bh * 0.07;
        return (
          <path key={i} d={`M ${f2(bx - w)} ${y} Q ${f2(bx + lean * 0.3)} ${f2(y - bh * 0.6)} ${f2(bx + lean)} ${f2(y - bh)} Q ${f2(bx + lean * 0.4 + w)} ${f2(y - bh * 0.5)} ${f2(bx + w)} ${y} Z`} fill={i % 3 ? base : tip} />
        );
      })}
    </g>
  );
};

export const Flower = ({ x, y, s, color, d = ZC, t = 0, i = 0 }) => {
  const { rig } = useEngine();
  const sway = Math.sin(t * 1.4 + i) * 3;
  const c = rig.air(color, d);
  return (
    <g transform={`rotate(${f2(sway)} ${x} ${y})`}>
      <path d={`M ${x} ${y} q ${4 * s} ${-30 * s} 0 ${-60 * s}`} stroke={rig.air('#3f7f3a', d)} strokeWidth={4 * s} fill="none" />
      {[0, 72, 144, 216, 288].map((a) => (
        <ellipse key={a} cx={x} cy={y - 72 * s} rx={7 * s} ry={13 * s} fill={c} transform={`rotate(${a} ${x} ${y - 60 * s})`} />
      ))}
      <circle cx={x} cy={y - 60 * s} r={7 * s} fill={rig.air('#ffd34d', d)} />
    </g>
  );
};

export const Rock = ({ x, y, s, color = '#9a958c', d = ZC, seed = 0 }) => {
  const { rig } = useEngine();
  const L = rig.lx > 0 ? 1 : -1;
  const c = rig.air(color, d);
  const j = (k) => 1 + (rnd(seed + k) - 0.5) * 0.3;
  const outline = [[-70 * j(1), 0], [-56 * j(2), -42 * j(3)], [-10, -66 * j(4)], [40 * j(5), -52 * j(6)], [72 * j(7), 0]].map(([a, b]) => [x + a * s, y + b * s]);
  const facet = [[x + 4 * s * L, y - 60 * s], [x + L * 60 * s, y - 46 * s], [x + L * 68 * s, y], [x + L * 14 * s, y]];
  return (
    <g>
      <ellipse cx={x - L * 16 * s} cy={y} rx={86 * s} ry={13 * s} fill={gurl('contact')} />
      <Material type="stone" color={c} raw form="sphere"><polygon points={pts(outline)} /></Material>
      <polygon points={pts(facet)} fill={rig.lit(c, 0.25)} fillOpacity="0.5" />
    </g>
  );
};

// Planet / moon with terminator shading, atmosphere rim and optional ring
export const Planet = ({ cx, cy, r, color, ring, bands, d = 40 }) => {
  const { rig } = useEngine();
  const c = rig.grade(color);
  const L = rig.lx > 0 ? 1 : -1;
  return (
    <g>
      <circle cx={cx} cy={cy} r={r * 1.18} fill={gurl('glow')} opacity="0.35" />
      {ring ? <ellipse cx={cx} cy={cy} rx={r * 2} ry={r * 0.42} fill="none" stroke={rig.grade(ring)} strokeOpacity="0.5" strokeWidth={r * 0.16} transform={`rotate(-14 ${cx} ${cy})`} clipPath="none" /> : null}
      <circle cx={cx} cy={cy} r={r} fill={c} />
      {bands ? bands.map((b, i) => <ellipse key={i} cx={cx} cy={cy + (i - bands.length / 2) * r * 0.34} rx={r * Math.sqrt(Math.max(0.05, 1 - (((i - bands.length / 2) * 0.34) ** 2)))} ry={r * 0.08} fill={rig.grade(b)} fillOpacity="0.5" />) : null}
      <circle cx={cx} cy={cy} r={r} fill={gurl('sh-sphere')} />
      <path d={`M ${cx - L * r * 0.2} ${cy - r} A ${r} ${r} 0 0 ${L > 0 ? 0 : 1} ${cx - L * r * 0.2} ${cy + r} A ${r * 0.7} ${r} 0 0 ${L > 0 ? 1 : 0} ${cx - L * r * 0.2} ${cy - r} Z`} fill={rig.shadow} fillOpacity="0.45" />
      <circle cx={cx} cy={cy} r={r} fill="none" stroke={rig.rim} strokeOpacity="0.5" strokeWidth={r * 0.05} />
      {ring ? <path d={`M ${cx - r * 1.95} ${cy + r * 0.47} A ${r * 2} ${r * 0.42} 0 0 0 ${cx + r * 1.95} ${cy - r * 0.47}`} fill="none" stroke={rig.grade(ring)} strokeOpacity="0.7" strokeWidth={r * 0.16} transform={`rotate(-14 ${cx} ${cy})`} /> : null}
    </g>
  );
};

// --- Atmosphere -------------------------------------------------------------------
// Horizontal haze band (atmospheric perspective between depth planes), drifting slowly
export const FogBand = ({ y, h, opacity = 0.6, x0, x1, t = 0, drift = 0 }) => {
  const { preset } = useEngine();
  if (preset.fog <= 0) return null;
  const off = Math.sin(t * 0.15) * drift;
  return <rect x={x0 + off} y={y - h / 2} width={x1 - x0} height={h} fill={gurl('fog')} opacity={opacity * preset.fog} />;
};

// Floating particles: dust in light, pollen, bubbles, snow-like specks, bokeh in the foreground.
// Positions loop deterministically over the frame area.
// Per-particle constants (speed, start, column, size) are built once per render, not every frame.
const particleCache = new Map();
function particleTable(count, seed) {
  const key = `${count}|${seed}`;
  let tab = particleCache.get(key);
  if (!tab) {
    tab = Array.from({ length: count }, (_, i) => ({ sp: 0.5 + rnd(seed + i * 3) * 0.9, y: rnd(seed + i * 5), x: rnd(seed + i * 7), r: 0.5 + rnd(seed + i * 11) }));
    if (particleCache.size > 64) particleCache.clear();
    particleCache.set(key, tab);
  }
  return tab;
}

// Simple SVG circles drifting up with a sine sway. particleCap (engine context): share of the 60 per scene.
export const Particles = ({ count, seed = 0, area, t, size = 4, kind = 'dust', color, rise = 12, opacity = 0.7 }) => {
  const { rig, particleCap } = useEngine();
  const [x0, y0, w, h] = area;
  const c = color || mix(rig.key, '#ffffff', 0.5);
  const n = particleCap !== undefined ? Math.min(count, particleCap) : count;
  return (
    <g>
      {particleTable(n, seed).map(({ sp, y, x, r: rk }, i) => {
        const py = y0 + ((((y * h - t * rise * sp) % h) + h) % h);
        const px = x0 + x * w + Math.sin(t * 0.6 * sp + i) * 18;
        const r = size * rk;
        const tw = 0.55 + 0.45 * Math.sin(t * 1.3 * sp + i * 2);
        if (kind === 'bubble') return <circle key={i} cx={f2(px)} cy={f2(py)} r={r} fill="none" stroke={c} strokeWidth={Math.max(1, r * 0.22)} strokeOpacity={opacity * tw} />;
        if (kind === 'bokeh') return <circle key={i} cx={f2(px)} cy={f2(py)} r={r} fill={gurl('bokeh')} opacity={opacity * tw} />;
        return <circle key={i} cx={f2(px)} cy={f2(py)} r={r} fill={c} fillOpacity={opacity * tw} />;
      })}
    </g>
  );
};

// Light shafts radiating from a point (sun through haze, window light, underwater rays)
export const Shafts = ({ ox, oy, angle, spread, length, count = 5, width, t, opacity = 0.5, seed = 0 }) => (
  <g style={{ mixBlendMode: 'screen' }}>
    {Array.from({ length: count }).map((_, i) => {
      const a = ((angle + (i / Math.max(1, count - 1) - 0.5) * spread + Math.sin(t * 0.25 + i * 1.7) * 2) * Math.PI) / 180;
      const w = width * (0.5 + rnd(seed + i) * 0.9);
      const len = length * (0.75 + rnd(seed + i * 3) * 0.35);
      const ex = ox + Math.sin(a) * len;
      const ey = oy + Math.cos(a) * len;
      const nx = Math.cos(a) * w;
      const ny = -Math.sin(a) * w;
      const breathe = 0.6 + 0.4 * Math.sin(t * 0.5 + i * 2.1);
      return (
        <polygon key={i} points={pts([[ox - nx * 0.15, oy - ny * 0.15], [ox + nx * 0.15, oy + ny * 0.15], [ex + nx, ey + ny], [ex - nx, ey - ny]])}
          fill={gurl('shaft')} opacity={opacity * breathe} />
      );
    })}
  </g>
);
