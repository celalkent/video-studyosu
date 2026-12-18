import React from 'react';
import { AbsoluteFill } from 'remotion';
import { mix } from '../theme';
import { castPositions } from '../layout';
import { propPlacement } from '../locations';
import { SIZE } from '../components/Characters';
import { DepthLayer, useEngine } from './ParallaxCamera';
import { gurl } from './shading';
import { focusIndex } from '../speaker';

// Hand-and-object layer: the props of a scene's location (scene.location.props, matched to catalog.js PROPS).
// The first holdable prop is held at the speaking character's hand; the others stand on the ground beside the
// cast. It belongs to the scene, so it crossfades with the cast at the scene boundary.
//   2.5D engine: PropLayer, each prop on the ground plane at its own depth, shaded by the lighting rig
//   classic renderer: FlatPropLayer, same placement, flat colours on the classic floor line
// Every shape is drawn in a 100-unit box: (0,0) = bottom centre, up is negative y.

const f2 = (v) => Math.round(v * 100) / 100;
const COLORS = {
  kitap: ['#b5483b', '#f3ead6'], kure: ['#3f86c6', '#6fb36a', '#8a6a48'], lamba: ['#e9b949', '#5b4636', '#fff1c4'],
  bitki: ['#4f9a4c', '#b8673f'], sise: ['#9ad3e6', '#5ec27a'], mikroskop: ['#dfe4ea', '#46505c'], teleskop: ['#2f4d7a', '#c9a24a', '#5b4636'],
  saat: ['#d9a441', '#fbf6ea', '#3a3a3a'], harita: ['#e8d3a2', '#b08a4e', '#5d8f6a'], bilgisayar: ['#3c4654', '#8fc4ea'], top: ['#e2533f', '#f6f1e4'],
  kutu: ['#a8743f', '#6e4a28', '#d9b25a'], amfora: ['#c0723f', '#3b2a20'], kalem: ['#f2c14e', '#e8a0a0', '#3a3a3a'], buyutec: ['#4a3a2e', '#cfe9f5'],
  kaya: ['#8d8a86', '#b4b0a8'], elma: ['#d8402f', '#5a8f3c'], bardak: ['#d7ecf5', '#7fb8e0'],
};
// Height of each prop relative to the character height (held props are smaller)
const HEIGHT = {
  kitap: 0.12, kure: 0.3, lamba: 0.42, bitki: 0.34, sise: 0.14, mikroskop: 0.32, teleskop: 0.46, saat: 0.26, harita: 0.14,
  bilgisayar: 0.2, top: 0.16, kutu: 0.24, amfora: 0.32, kalem: 0.13, buyutec: 0.13, kaya: 0.18, elma: 0.08, bardak: 0.1,
};

export const PROP_HEIGHT = HEIGHT;

// One prop, drawn at (x, y) = bottom centre, s = px per unit (shape height ≈ 100 units). light: rig or null (flat)
export const PropShape = ({ kind, x, y, s, rig, flipX = false }) => {
  const c = (COLORS[kind] || ['#999999']).map((h) => (rig ? rig.grade(h) : h));
  const lit = (h, a = 0.25) => (rig ? rig.lit(h, a) : mix(h, '#ffffff', a * 0.6));
  const dark = (h, a = 0.3) => (rig ? rig.shade(h, a) : mix(h, '#1d1a2e', a * 0.7));
  const lx = rig ? rig.lx : 0.5;
  const shade = rig ? <ellipse cx={-lx * 30} cy={-50} rx={44} ry={52} fill={gurl('sh-ao')} opacity="0.35" /> : null;
  const sw = 2.2;
  const ink = dark(c[0], 0.55);
  let body;
  switch (kind) {
    case 'kitap':
      body = (<g><rect x={-48} y={-100} width={96} height={100} rx={6} fill={c[0]} /><rect x={-40} y={-92} width={80} height={8} fill={lit(c[0], 0.4)} /><rect x={36} y={-96} width={8} height={92} fill={c[1]} /><rect x={-48} y={-100} width={12} height={100} fill={dark(c[0])} /></g>);
      break;
    case 'kure':
      body = (<g><rect x={-30} y={-10} width={60} height={10} rx={3} fill={c[2]} /><line x1={0} y1={-10} x2={0} y2={-30} stroke={c[2]} strokeWidth={8} /><circle cx={0} cy={-64} r={34} fill={c[0]} /><path d="M -20 -84 q 14 -6 22 6 q -4 14 -16 10 q -10 4 -6 -16 Z M 6 -58 q 14 -4 16 10 q -8 12 -18 4 Z" fill={c[1]} /><path d="M -40 -64 a 40 40 0 0 1 80 0" fill="none" stroke={c[2]} strokeWidth={4} /><circle cx={-10} cy={-76} r={9} fill="#ffffff" opacity="0.35" /></g>);
      break;
    case 'lamba':
      body = (<g><circle cx={0} cy={-70} r={52} fill={gurl('glow')} opacity={rig ? 0.7 * (rig.points ? rig.points.intensity : 1) : 0.5} /><ellipse cx={0} cy={-4} rx={26} ry={5} fill={c[1]} /><rect x={-3} y={-60} width={6} height={56} fill={c[1]} /><path d="M -30 -58 L 30 -58 L 20 -100 L -20 -100 Z" fill={c[0]} /><path d="M -30 -58 L 30 -58 L 26 -66 L -26 -66 Z" fill={lit(c[2], 0.6)} /></g>);
      break;
    case 'bitki':
      body = (<g><path d="M -26 0 L 26 0 L 32 -36 L -32 -36 Z" fill={c[1]} /><rect x={-34} y={-42} width={68} height={8} rx={2} fill={dark(c[1], 0.2)} />{[-60, -25, 10, 45].map((a, i) => <ellipse key={i} cx={Math.sin((a * Math.PI) / 180) * 26} cy={-70 - (i % 2) * 14} rx={13} ry={30} transform={`rotate(${a} ${f2(Math.sin((a * Math.PI) / 180) * 26)} ${-70 - (i % 2) * 14})`} fill={i % 2 ? lit(c[0], 0.2) : c[0]} />)}</g>);
      break;
    case 'sise':
      body = (<g><path d="M -10 -100 L 10 -100 L 10 -62 L 36 -6 Q 38 0 30 0 L -30 0 Q -38 0 -36 -6 L -10 -62 Z" fill={c[0]} opacity="0.75" /><path d="M -26 -24 L 26 -24 L 34 -6 Q 36 0 30 0 L -30 0 Q -36 0 -34 -6 Z" fill={c[1]} /><rect x={-13} y={-106} width={26} height={8} rx={2} fill={ink} /><line x1={-4} y1={-90} x2={-4} y2={-66} stroke="#ffffff" strokeWidth={4} opacity="0.6" /></g>);
      break;
    case 'mikroskop':
      body = (<g><rect x={-40} y={-10} width={80} height={10} rx={3} fill={c[1]} /><path d="M 10 -10 Q 34 -50 8 -84" fill="none" stroke={c[1]} strokeWidth={10} /><rect x={-18} y={-38} width={44} height={6} fill={c[1]} /><rect x={-14} y={-100} width={16} height={56} rx={3} transform="rotate(-14 -6 -72)" fill={c[0]} /><circle cx={-12} cy={-98} r={7} fill={ink} /></g>);
      break;
    case 'teleskop':
      body = (<g><line x1={0} y1={-46} x2={-26} y2={0} stroke={c[2]} strokeWidth={5} /><line x1={0} y1={-46} x2={26} y2={0} stroke={c[2]} strokeWidth={5} /><line x1={0} y1={-46} x2={0} y2={0} stroke={c[2]} strokeWidth={5} /><rect x={-46} y={-66} width={92} height={20} rx={8} transform="rotate(-24 0 -56)" fill={c[0]} /><rect x={34} y={-92} width={14} height={28} rx={4} transform="rotate(-24 0 -56)" fill={c[1]} /></g>);
      break;
    case 'saat':
      body = (<g><rect x={-30} y={-8} width={60} height={8} rx={2} fill={dark(c[0])} /><circle cx={0} cy={-52} r={42} fill={c[0]} /><circle cx={0} cy={-52} r={34} fill={c[1]} /><line x1={0} y1={-52} x2={0} y2={-76} stroke={c[2]} strokeWidth={4} strokeLinecap="round" /><line x1={0} y1={-52} x2={16} y2={-46} stroke={c[2]} strokeWidth={4} strokeLinecap="round" /></g>);
      break;
    case 'harita':
      body = (<g><path d="M -50 -96 L -16 -88 L 16 -96 L 50 -88 L 50 0 L 16 -8 L -16 0 L -50 -8 Z" fill={c[0]} /><path d="M -16 -88 L -16 0 M 16 -96 L 16 -8" stroke={dark(c[0])} strokeWidth={sw} /><path d="M -40 -60 q 20 -20 40 0 t 34 -10" fill="none" stroke={c[1]} strokeWidth={3} strokeDasharray="6 5" /><path d="M -34 -30 q 10 -12 24 -4 q 6 14 -10 14 Z" fill={c[2]} /><path d="M 28 -50 l 6 6 m 0 -6 l -6 6" stroke="#b5483b" strokeWidth={3} /></g>);
      break;
    case 'bilgisayar':
      body = (<g><path d="M -60 0 L 60 0 L 50 -12 L -50 -12 Z" fill={lit(c[0], 0.2)} /><rect x={-46} y={-96} width={92} height={82} rx={6} fill={c[0]} /><rect x={-40} y={-90} width={80} height={70} rx={3} fill={c[1]} /><rect x={-40} y={-90} width={80} height={70} rx={3} fill={gurl('glow')} opacity="0.5" /></g>);
      break;
    case 'top':
      body = (<g><circle cx={0} cy={-50} r={50} fill={c[0]} /><path d="M -50 -50 Q 0 -20 50 -50 M -36 -86 Q 0 -60 36 -86" fill="none" stroke={c[1]} strokeWidth={8} /><circle cx={-16} cy={-70} r={12} fill="#ffffff" opacity="0.4" /></g>);
      break;
    case 'kutu':
      body = (<g><rect x={-56} y={-64} width={112} height={64} rx={4} fill={c[0]} /><path d="M -56 -64 Q 0 -110 56 -64 Z" fill={lit(c[0], 0.2)} /><rect x={-56} y={-66} width={112} height={8} fill={c[1]} /><rect x={-8} y={-62} width={16} height={18} rx={2} fill={c[2]} /><line x1={-30} y1={-58} x2={-30} y2={0} stroke={c[1]} strokeWidth={5} /><line x1={30} y1={-58} x2={30} y2={0} stroke={c[1]} strokeWidth={5} /></g>);
      break;
    case 'amfora':
      body = (<g><path d="M -10 -100 L 10 -100 L 12 -86 Q 46 -70 34 -30 Q 26 -6 8 0 L -8 0 Q -26 -6 -34 -30 Q -46 -70 -12 -86 Z" fill={c[0]} /><path d="M -12 -86 Q -36 -90 -28 -66 M 12 -86 Q 36 -90 28 -66" fill="none" stroke={c[0]} strokeWidth={6} /><path d="M -36 -54 L 36 -54 M -38 -46 L 38 -46" stroke={c[1]} strokeWidth={3} /></g>);
      break;
    case 'kalem':
      body = (<g transform="rotate(-20)"><rect x={-8} y={-100} width={16} height={80} fill={c[0]} /><rect x={-8} y={-108} width={16} height={10} rx={3} fill={c[1]} /><path d="M -8 -20 L 8 -20 L 0 0 Z" fill="#e8c9a0" /><path d="M -3 -8 L 3 -8 L 0 0 Z" fill={c[2]} /></g>);
      break;
    case 'buyutec':
      body = (<g><line x1={14} y1={-34} x2={44} y2={0} stroke={c[0]} strokeWidth={12} strokeLinecap="round" /><circle cx={-8} cy={-62} r={34} fill={c[1]} opacity="0.55" /><circle cx={-8} cy={-62} r={34} fill="none" stroke={ink} strokeWidth={7} /><path d="M -24 -76 q 8 -10 20 -8" fill="none" stroke="#ffffff" strokeWidth={4} opacity="0.7" /></g>);
      break;
    case 'kaya':
      body = (<g><path d="M -54 0 L -46 -46 L -12 -72 L 30 -60 L 54 -18 L 50 0 Z" fill={c[0]} /><path d="M -46 -46 L -12 -72 L 30 -60 L 6 -40 Z" fill={lit(c[1], 0.3)} /><path d="M -20 -30 q 10 -8 18 -2" fill="none" stroke={dark(c[0])} strokeWidth={sw} /></g>);
      break;
    case 'elma':
      body = (<g><path d="M 0 -78 C -50 -100 -60 -20 -18 0 Q 0 6 18 0 C 60 -20 50 -100 0 -78 Z" fill={c[0]} /><path d="M 0 -78 Q 4 -96 12 -102" fill="none" stroke="#5a3d28" strokeWidth={5} /><ellipse cx={20} cy={-96} rx={14} ry={7} transform="rotate(-20 20 -96)" fill={c[1]} /><ellipse cx={-20} cy={-62} rx={9} ry={14} fill="#ffffff" opacity="0.35" /></g>);
      break;
    case 'bardak':
      body = (<g><path d="M -34 -100 L 34 -100 L 26 0 L -26 0 Z" fill={c[0]} opacity="0.7" /><path d="M -31 -64 L 31 -64 L 26 0 L -26 0 Z" fill={c[1]} opacity="0.8" /><line x1={-20} y1={-90} x2={-16} y2={-12} stroke="#ffffff" strokeWidth={4} opacity="0.6" /></g>);
      break;
    default:
      return null;
  }
  return (
    <g transform={`translate(${f2(x)} ${f2(y)}) scale(${flipX ? -s : s} ${s})`}>
      {body}
      {shade ? <g style={{ mixBlendMode: 'multiply' }}>{shade}</g> : null}
    </g>
  );
};

const castLayout = (cast, layout) => {
  const xs = castPositions(cast.length, layout.castSpread);
  const crowd = cast.length >= 4 ? 0.72 : cast.length === 3 ? 0.84 : cast.length === 2 ? 0.92 : 1;
  const heightOf = (i) => layout.castH * crowd * (cast.length === 1 ? Math.max(SIZE[cast[i]] || 1, 0.85) : SIZE[cast[i]] || 1);
  return { xs, heightOf };
};

// 2.5D: inside the scene's <Sequence>, next to its CastLayer (same opacity, same depth staging)
export const PropLayer = ({ scene, index, cast, layout, opacity, depths }) => {
  const { rig } = useEngine();
  const props = scene.location && scene.location.props;
  if (!props || !props.length) return null;
  const { xs, heightOf } = castLayout(cast, layout);
  const speaker = Math.max(0, focusIndex(scene, index, cast));
  const items = propPlacement(props, cast, xs, speaker);
  if (!items.length) return null;
  const H = layout.castH;
  return (
    <AbsoluteFill style={{ opacity }}>
      {items.map((it, j) => {
        const d = it.hold ? depths[speaker] - 0.03 : Math.min(...depths, 2.4) - 0.18;
        return (
          <DepthLayer key={`${it.kind}-${j}`} d={d} blur={false} entrance={false}>
            {(info) => {
              if (it.hold) {
                // held at the hanging hand of the speaker, on the side away from the stage centre
                const h = heightOf(speaker) * info.k;
                const cx = info.x(layout.width * it.x) + it.side * h * 0.24;
                const y = info.gy - h * 0.36;
                return <PropShape kind={it.kind} x={cx} y={y} s={(HEIGHT[it.kind] * H * info.k) / 100} rig={rig} flipX={it.side < 0} />;
              }
              const s = (HEIGHT[it.kind] * H * info.k) / 100;
              const cx = info.x(layout.width * it.x);
              return (
                <g>
                  <ellipse cx={cx - rig.lx * 10 * s} cy={info.gy} rx={60 * s} ry={9 * s} fill={gurl('contact')} opacity="0.9" />
                  <PropShape kind={it.kind} x={cx} y={info.gy} s={s} rig={rig} />
                </g>
              );
            }}
          </DepthLayer>
        );
      })}
    </AbsoluteFill>
  );
};

// Classic renderer: same placement on the classic floor line, flat colours (no lighting rig)
export const FlatPropLayer = ({ scene, index, cast, layout, opacity }) => {
  const props = scene.location && scene.location.props;
  if (!props || !props.length) return null;
  const { xs, heightOf } = castLayout(cast, layout);
  const speaker = Math.max(0, focusIndex(scene, index, cast));
  const items = propPlacement(props, cast, xs, speaker);
  if (!items.length) return null;
  const H = layout.castH;
  return (
    <AbsoluteFill style={{ opacity }}>
      <svg width={layout.width} height={layout.height} style={{ position: 'absolute', inset: 0, overflow: 'visible' }}>
        {items.map((it, j) => {
          const s = (HEIGHT[it.kind] * H) / 100;
          if (it.hold) {
            const h = heightOf(speaker);
            return <PropShape key={j} kind={it.kind} x={layout.width * it.x + it.side * h * 0.24} y={layout.floor - h * 0.36} s={s} rig={null} flipX={it.side < 0} />;
          }
          return (
            <g key={j}>
              <ellipse cx={layout.width * it.x} cy={layout.floor} rx={60 * s} ry={9 * s} fill="#000000" opacity="0.18" />
              <PropShape kind={it.kind} x={layout.width * it.x} y={layout.floor} s={s} rig={null} />
            </g>
          );
        })}
      </svg>
    </AbsoluteFill>
  );
};
