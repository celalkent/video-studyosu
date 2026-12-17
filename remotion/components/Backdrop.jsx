import React from 'react';
import { AbsoluteFill, Easing, interpolate, useCurrentFrame, useVideoConfig } from 'remotion';

// Konuya göre arka plan motifi (plan.background). Üç katman: uzak, orta, yakın.
// Sinematik stilde katmanlar farklı hızlarda kayar (paralaks); Sade stilde düz ve sakin kalır.

// Kesikli çizgili yörünge halkaları: SVG path + stroke-dasharray, dashoffset ile yavaşça döner.
export const OrbitRings = ({ cx, cy, radius, color, u, count = 3, tilt = 0.38 }) => {
  const frame = useCurrentFrame();
  return (
    <g>
      {Array.from({ length: count }).map((_, i) => {
        const rx = radius * (1 + i * 0.42);
        const ry = rx * tilt;
        const d = `M ${cx - rx} ${cy} a ${rx} ${ry} 0 1 0 ${rx * 2} 0 a ${rx} ${ry} 0 1 0 ${-rx * 2} 0`;
        const dash = (14 + i * 6) * u;
        return (
          <path key={i} d={d} fill="none" stroke={color} strokeOpacity={0.6 - i * 0.14} strokeWidth={3 * u}
            strokeDasharray={`${dash} ${dash * 0.9}`} strokeDashoffset={-(frame * (0.6 + i * 0.35) * (i % 2 ? -1 : 1)) * u}
            transform={`rotate(${-8 + i * 7} ${cx} ${cy})`} />
        );
      })}
    </g>
  );
};

const rnd = (index, n) => ((index * 7919 + n * 104729) % 1000) / 1000; // deterministik "rastgele"

const Cloud = ({ x, y, s, color, opacity = 1 }) => (
  <g fill={color} fillOpacity={opacity}>
    <ellipse cx={x} cy={y} rx={110 * s} ry={42 * s} />
    <circle cx={x - 40 * s} cy={y - 22 * s} r={42 * s} />
    <circle cx={x + 26 * s} cy={y - 34 * s} r={54 * s} />
  </g>
);

const Hills = ({ W, y, h, color, phase = 0 }) => (
  <path d={`M ${-W} ${y} Q ${W * (0.1 + phase)} ${y - h} ${W * (0.45 + phase)} ${y - h * 0.3} T ${W * 1.2} ${y - h * 0.6} L ${W * 2} ${y} L ${W * 2} ${y + 4000} L ${-W} ${y + 4000} Z`} fill={color} />
);

const Bush = ({ x, y, s, color, dark }) => (
  <g>
    <circle cx={x - 30 * s} cy={y - 20 * s} r={36 * s} fill={dark} />
    <circle cx={x + 24 * s} cy={y - 26 * s} r={42 * s} fill={color} />
    <circle cx={x} cy={y - 44 * s} r={40 * s} fill={color} />
  </g>
);

const SmallTree = ({ x, y, s, trunk, leaf, dark }) => (
  <g>
    <rect x={x - 10 * s} y={y - 120 * s} width={20 * s} height={120 * s} fill={trunk} />
    <circle cx={x} cy={y - 150 * s} r={62 * s} fill={dark} />
    <circle cx={x - 20 * s} cy={y - 170 * s} r={46 * s} fill={leaf} />
  </g>
);

const Flask = ({ x, y, s, glass, liquid }) => (
  <g>
    <path d={`M ${x - 12 * s} ${y - 90 * s} h ${24 * s} v ${30 * s} l ${34 * s} ${54 * s} q ${4 * s} ${8 * s} ${-6 * s} ${8 * s} h ${-80 * s} q ${-10 * s} 0 ${-6 * s} ${-8 * s} l ${34 * s} ${-54 * s} z`} fill={glass} fillOpacity="0.5" />
    <path d={`M ${x - 32 * s} ${y - 22 * s} h ${64 * s} l ${8 * s} ${14 * s} q ${3 * s} ${7 * s} ${-6 * s} ${7 * s} h ${-68 * s} q ${-9 * s} 0 ${-6 * s} ${-7 * s} z`} fill={liquid} />
  </g>
);

const Column = ({ x, bottom, w, h, color, shade }) => (
  <g>
    <rect x={x - w * 0.62} y={bottom - h} width={w * 1.24} height={w * 0.28} fill={color} />
    <rect x={x - w / 2} y={bottom - h + w * 0.28} width={w} height={h - w * 0.56} fill={color} />
    {[0.25, 0.5, 0.75].map((f) => (
      <rect key={f} x={x - w / 2 + w * f - w * 0.03} y={bottom - h + w * 0.4} width={w * 0.06} height={h - w * 0.8} fill={shade} fillOpacity="0.15" />
    ))}
    <rect x={x - w * 0.62} y={bottom - w * 0.28} width={w * 1.24} height={w * 0.28} fill={color} />
  </g>
);

// Her motif: uzak / orta / yakın katman çizimleri
function motifLayers(motif, ctx) {
  const { W, H, u, p, n, floor, frame, index, fps } = ctx;
  const t = frame / fps;
  const r = (k) => rnd(index, k);
  const ground = <rect x={-W} y={floor} width={W * 3} height={H - floor + 10} fill={p.bgDeep} />;
  const groundLine = <rect x={-W} y={floor} width={W * 3} height={6 * u} fill={p.line} fillOpacity="0.5" />;
  const wallFloor = (
    <g>
      <rect x={-W} y={floor} width={W * 3} height={H - floor + 10} fill={p.near} />
      <rect x={-W} y={floor - 14 * u} width={W * 3} height={14 * u} fill={p.line} fillOpacity="0.6" />
    </g>
  );
  switch (motif) {
    case 'ic-mekan': {
      const wx = W * (0.08 + r(1) * 0.12);
      const ww = Math.min(W * 0.36, 420 * u);
      return {
        far: <g>{Array.from({ length: 14 }).map((_, i) => <rect key={i} x={i * W / 7} y={0} width={W / 14} height={floor} fill={p.line} fillOpacity="0.08" />)}</g>,
        mid: (
          <g>
            <rect x={wx} y={H * 0.12} width={ww} height={ww * 1.1} rx={10 * u} fill={p.far} stroke={p.line} strokeWidth={14 * u} />
            <line x1={wx + ww / 2} y1={H * 0.12} x2={wx + ww / 2} y2={H * 0.12 + ww * 1.1} stroke={p.line} strokeWidth={10 * u} />
            <line x1={wx} y1={H * 0.12 + ww * 0.55} x2={wx + ww} y2={H * 0.12 + ww * 0.55} stroke={p.line} strokeWidth={10 * u} />
            <circle cx={wx + ww * 0.7} cy={H * 0.12 + ww * 0.3} r={ww * 0.12} fill={n.sun} fillOpacity="0.8" />
            <rect x={W * 0.64} y={H * 0.14} width={W * 0.2} height={W * 0.15} fill={p.mid} stroke={p.line} strokeWidth={10 * u} />
            <rect x={W * 0.6} y={floor - 230 * u} width={W * 0.3} height={18 * u} fill={p.line} />
            <rect x={W * 0.63} y={floor - 300 * u} width={50 * u} height={70 * u} fill={p.accent} />
            <rect x={W * 0.7} y={floor - 290 * u} width={40 * u} height={60 * u} fill={p.mid} />
          </g>
        ),
        near: (
          <g>
            {wallFloor}
            <ellipse cx={W / 2} cy={floor + (H - floor) * 0.35} rx={W * 0.42} ry={(H - floor) * 0.18} fill={p.accent} fillOpacity="0.35" />
          </g>
        ),
      };
    }
    case 'sinif': {
      const bw = Math.min(W * 0.7, 900 * u);
      const bx = (W - bw) / 2;
      return {
        far: <rect x={-W} y={0} width={W * 3} height={floor} fill={p.bg} fillOpacity="0" />,
        mid: (
          <g>
            <rect x={bx} y={H * 0.1} width={bw} height={bw * 0.5} rx={8 * u} fill={p.near} stroke={p.line} strokeWidth={16 * u} />
            {[0.3, 0.45, 0.6].map((f, i) => <line key={i} x1={bx + bw * 0.1} y1={H * 0.1 + bw * 0.5 * f} x2={bx + bw * (0.5 + r(i) * 0.35)} y2={H * 0.1 + bw * 0.5 * f} stroke={p.dust} strokeOpacity="0.6" strokeWidth={8 * u} strokeLinecap="round" />)}
            <circle cx={W * 0.88} cy={H * 0.08} r={50 * u} fill={p.far} stroke={p.line} strokeWidth={8 * u} />
            <line x1={W * 0.88} y1={H * 0.08} x2={W * 0.88} y2={H * 0.08 - 30 * u} stroke={p.line} strokeWidth={6 * u} />
          </g>
        ),
        near: wallFloor,
      };
    }
    case 'laboratuvar':
      return {
        far: <g>{Array.from({ length: 9 }).map((_, i) => <line key={i} x1={0} y1={(i * floor) / 9} x2={W} y2={(i * floor) / 9} stroke={p.line} strokeOpacity="0.15" strokeWidth={3 * u} />)}</g>,
        mid: (
          <g>
            {[0.18, 0.34].map((f, i) => <rect key={i} x={W * 0.08} y={H * f} width={W * 0.84} height={14 * u} fill={p.line} />)}
            {Array.from({ length: 6 }).map((_, i) => (
              <Flask key={i} x={W * (0.16 + i * 0.14)} y={H * (i % 2 ? 0.34 : 0.18)} s={0.7 * u} glass={p.dust} liquid={p.palette[i % p.palette.length]} />
            ))}
          </g>
        ),
        near: (
          <g>
            {wallFloor}
            <rect x={W * 0.62} y={floor - 120 * u} width={W * 0.34} height={20 * u} fill={p.line} />
            <Flask x={W * 0.78} y={floor - 120 * u} s={1.1 * u} glass={p.dust} liquid={p.accent} />
            {[0, 1, 2].map((i) => {
              const k = (t * 0.7 + i / 3) % 1;
              return <circle key={i} cx={W * 0.78 + Math.sin(k * 8) * 10 * u} cy={floor - 220 * u - k * 180 * u} r={(6 + i * 3) * u} fill={p.accent} fillOpacity={0.7 * (1 - k)} />;
            })}
          </g>
        ),
      };
    case 'sehir':
      return {
        far: <circle cx={W * (0.2 + r(1) * 0.6)} cy={H * 0.14} r={90 * u} fill={p.accent} fillOpacity="0.85" />,
        mid: (
          <g>
            {Array.from({ length: 9 }).map((_, i) => {
              const bw = W * 0.13;
              const bh = (H * 0.2 + r(10 + i) * H * 0.22);
              const x = -bw * 0.3 + i * bw * 1.05;
              return (
                <g key={i}>
                  <rect x={x} y={floor - bh} width={bw} height={bh} fill={i % 2 ? p.mid : p.far} />
                  {Array.from({ length: Math.floor(bh / (70 * u)) }).map((__, j) => (
                    <rect key={j} x={x + bw * 0.2} y={floor - bh + 30 * u + j * 70 * u} width={bw * 0.6} height={26 * u} fill={p.dust} fillOpacity={(i + j) % 3 ? 0.25 : 0.55} />
                  ))}
                </g>
              );
            })}
          </g>
        ),
        near: (
          <g>
            {ground}
            {Array.from({ length: 6 }).map((_, i) => <rect key={i} x={i * W * 0.3 - (t * 60 * u) % (W * 0.3)} y={floor + (H - floor) * 0.3} width={W * 0.12} height={10 * u} fill={p.dust} fillOpacity="0.5" />)}
            <rect x={W * 0.9} y={floor - 380 * u} width={14 * u} height={380 * u} fill={p.line} />
            <circle cx={W * 0.9 + 7 * u} cy={floor - 390 * u} r={24 * u} fill={p.accent} />
          </g>
        ),
      };
    case 'doga':
      return {
        far: (
          <g>
            <circle cx={W * (0.7 + r(1) * 0.2)} cy={H * 0.13} r={95 * u} fill={n.sun} fillOpacity="0.9" />
            <Cloud x={W * 0.25 + Math.sin(t * 0.3) * 30 * u} y={H * 0.12} s={u} color={p.dust} opacity={0.8} />
          </g>
        ),
        mid: (
          <g>
            <Hills W={W} y={floor - 40 * u} h={H * 0.14} color={p.mid} />
            <Hills W={W} y={floor} h={H * 0.08} color={n.leaf} phase={0.2} />
            {[0.12, 0.86].map((f, i) => <SmallTree key={i} x={W * f} y={floor} s={u * (1 - i * 0.15)} trunk={n.trunk} leaf={n.leaf} dark={n.leafDark} />)}
          </g>
        ),
        near: (
          <g>
            <rect x={-W} y={floor} width={W * 3} height={H - floor + 10} fill={n.leafDark} />
            <Bush x={W * 0.05} y={floor + 30 * u} s={u} color={n.leaf} dark={n.leafDark} />
            <Bush x={W * 0.97} y={floor + 40 * u} s={u * 1.1} color={n.leaf} dark={n.leafDark} />
            {Array.from({ length: 8 }).map((_, i) => <circle key={i} cx={W * r(30 + i)} cy={floor + (H - floor) * (0.15 + r(40 + i) * 0.3)} r={9 * u} fill={p.palette[i % p.palette.length]} />)}
          </g>
        ),
      };
    case 'deniz':
      return {
        far: <g>{[0.15, 0.4, 0.65].map((f, i) => <path key={i} d={`M ${W * f} 0 L ${W * (f + 0.08)} 0 L ${W * (f + 0.2)} ${floor} L ${W * (f + 0.05)} ${floor} Z`} fill={p.dust} fillOpacity="0.08" />)}</g>,
        mid: (
          <g>
            {[0.1, 0.22, 0.8, 0.9].map((f, i) => (
              <path key={i} d={`M ${W * f} ${floor} q ${30 * u * Math.sin(t * 1.5 + i)} ${-120 * u} 0 ${-240 * u} q ${-30 * u * Math.sin(t * 1.5 + i)} ${-90 * u} 0 ${-180 * u}`} stroke={p.mid} strokeWidth={22 * u} fill="none" strokeLinecap="round" />
            ))}
          </g>
        ),
        near: (
          <g>
            <Hills W={W} y={floor + 20 * u} h={60 * u} color={p.near} />
            {Array.from({ length: 10 }).map((_, i) => {
              const k = (t * (0.15 + r(50 + i) * 0.15) + r(60 + i)) % 1;
              return <circle key={i} cx={W * r(70 + i)} cy={floor - k * floor} r={(6 + r(80 + i) * 12) * u} fill="none" stroke={p.dust} strokeWidth={3 * u} strokeOpacity={0.6 * (1 - k)} />;
            })}
          </g>
        ),
      };
    case 'uzay':
      return {
        far: (
          <g>
            {Array.from({ length: 60 }).map((_, i) => (
              <circle key={i} cx={W * r(100 + i)} cy={floor * r(200 + i)} r={(1.5 + r(300 + i) * 3) * u} fill={p.dust} fillOpacity={0.4 + 0.5 * Math.abs(Math.sin(t * 2 + i))} />
            ))}
          </g>
        ),
        mid: (
          <g>
            <circle cx={W * (0.25 + r(1) * 0.5)} cy={H * 0.17} r={110 * u} fill={p.accent} />
            <circle cx={W * (0.25 + r(1) * 0.5) - 30 * u} cy={H * 0.17 - 30 * u} r={36 * u} fill={p.dust} fillOpacity="0.25" />
            <OrbitRings cx={W * (0.25 + r(1) * 0.5)} cy={H * 0.17} radius={170 * u} color={p.line} u={u} />
          </g>
        ),
        near: (
          <g>
            <Hills W={W} y={floor + 20 * u} h={50 * u} color={p.near} />
            {[0.2, 0.55, 0.85].map((f, i) => <ellipse key={i} cx={W * f} cy={floor + (H - floor) * 0.3} rx={60 * u} ry={16 * u} fill={p.bgDeep} />)}
          </g>
        ),
      };
    case 'antik':
      return {
        far: <circle cx={W * (0.2 + r(1) * 0.6)} cy={H * 0.18} r={140 * u} fill={p.accent} fillOpacity="0.25" />,
        mid: (
          <g>
            <rect x={W * 0.06} y={floor - H * 0.36} width={W * 0.88} height={30 * u} fill={p.mid} />
            {[0.14, 0.38, 0.62, 0.86].map((f, i) => <Column key={i} x={W * f} bottom={floor} w={66 * u} h={H * 0.34} color={p.mid} shade={p.black} />)}
          </g>
        ),
        near: <g>{ground}{groundLine}</g>,
      };
    case 'gokyuzu':
    default:
      return {
        far: <circle cx={W * (0.7 + r(1) * 0.2)} cy={H * 0.12} r={90 * u} fill={n.sun} fillOpacity="0.9" />,
        mid: (
          <g>
            {[0, 1, 2].map((i) => (
              <Cloud key={i} x={((W * (0.15 + i * 0.38) + t * (20 + i * 10) * u) % (W * 1.3)) - W * 0.1} y={H * (0.1 + i * 0.09)} s={u * (1.1 - i * 0.2)} color={p.dust} opacity={0.85 - i * 0.15} />
            ))}
          </g>
        ),
        near: <g><Hills W={W} y={floor + 10 * u} h={70 * u} color={p.near} />{ground}</g>,
      };
  }
}

export const Backdrop = ({ design, motif, index, durationInFrames, floor }) => {
  const frame = useCurrentFrame();
  const { width: W, height: H, fps } = useVideoConfig();
  const p = design.theme.palette;
  const cine = design.style === 'sinematik';
  const u = Math.min(W, H) / 1080;
  // Parallax over the whole video (the backdrop is one constant layer): far layers move less than near ones.
  const tt = interpolate(frame, [0, durationInFrames], [0, 1], { extrapolateRight: 'clamp', easing: Easing.inOut(Easing.sin) });
  const dir = index % 2 ? -1 : 1;
  const shift = (speed) => dir * (tt - 0.5) * speed * u * (cine ? 1 : 0.45);
  const L = motifLayers(motif, { W, H, u, p, n: p.nature, floor, frame, index, fps });
  const layer = (content, speed) => (
    <AbsoluteFill style={{ transform: `translateX(${shift(speed)}px)` }}>
      <svg width={W} height={H} style={{ position: 'absolute', inset: 0, overflow: 'visible' }}>{content}</svg>
    </AbsoluteFill>
  );
  return (
    <AbsoluteFill>
      <AbsoluteFill style={{ background: cine ? `linear-gradient(180deg, ${p.bgDeep} 0%, ${p.bg} 55%, ${p.far} 100%)` : p.bg }} />
      {layer(L.far, 40)}
      {layer(L.mid, 110)}
      {layer(L.near, 220)}
      {cine ? layer(
        Array.from({ length: 14 }).map((_, i) => {
          const y = H * rnd(index, 40 + i) - frame * (0.4 + rnd(index, 60 + i)) * u;
          return <circle key={i} cx={W * rnd(index, 20 + i)} cy={((y % H) + H) % H} r={(2 + rnd(index, 80 + i) * 4) * u} fill={p.dust} fillOpacity={0.3} />;
        }),
        260,
      ) : null}
    </AbsoluteFill>
  );
};
