import React, { cloneElement, memo } from 'react';
import { mix } from '../theme';
import { gurl } from './shading';
import { useEngine } from './ParallaxCamera';

// MaterialRenderer: reusable surface materials (wood, metal, glass, stone, fabric, skin, water, clouds, soil,
// leaves, brick, tile, plaster, bark). A material = graded base colour + optional procedural texture (SVG
// pattern, neutral alpha, so one pattern serves every colour) + form shading from the lighting rig + specular
// for metal and glass. Materials stay matte by default; only metal and glass get highlights.
//
// MaterialDefs is rendered ONCE per video: every gradient and pattern below is shared by all layers and
// characters through url(#e25-…) references (no per-element filters).

export const MATERIALS = {
  wood: { color: '#9b6a45', tex: 'wood', form: 'flat' },
  metal: { color: '#b4bec8', tex: 'metal', form: 'metal' },
  glass: { color: '#d4eef8', form: 'glass', opacity: 0.42 },
  stone: { color: '#cdbfa4', tex: 'stone', form: 'flat' },
  marble: { color: '#e9e3d6', tex: 'stone', form: 'cyl' },
  fabric: { color: '#7d90b4', tex: 'fabric', form: 'cyl' },
  skin: { color: '#e8b48f', form: 'skin' },
  water: { color: '#3b9ae1', tex: 'water', form: 'flat' },
  cloud: { color: '#ffffff', form: 'cloud' },
  soil: { color: '#7b5a3e', tex: 'soil', form: 'ao' },
  leaves: { color: '#4f9a4a', tex: 'leaf', form: 'sphere' },
  bark: { color: '#7d5236', tex: 'bark', form: 'cyl' },
  brick: { color: '#b86a4b', tex: 'brick', form: 'flat' },
  tile: { color: '#e8eef2', tex: 'tile', form: 'flat' },
  plaster: { color: '#efe3cf', tex: 'plaster', form: 'flat' },
  clay: { color: '#c2754a', tex: 'soil', form: 'sphere' },
};

const STRIP = { stroke: 'none', strokeWidth: undefined, fillOpacity: undefined, strokeOpacity: undefined, opacity: undefined };

// <Material type="wood" color={optional} form={override} raw>{<rect …/>}</Material>
// raw: the colour is already graded (otherwise it goes through the rig: ambient fill, temperature, darkness).
export const Material = ({ type, color, form, tex, raw = false, opacity, children }) => {
  const { rig, preset } = useEngine();
  const m = MATERIALS[type] || MATERIALS.stone;
  const el = React.Children.only(children);
  const base = raw && color ? color : rig.grade(color || m.color);
  const t = tex === undefined ? m.tex : tex;
  const f = form || m.form;
  const op = opacity !== undefined ? opacity : m.opacity;
  return (
    <g>
      {cloneElement(el, { fill: base, fillOpacity: op })}
      {t && preset.textures ? cloneElement(el, { ...STRIP, fill: gurl(`tx-${t}`) }) : null}
      {f ? cloneElement(el, { ...STRIP, fill: gurl(`sh-${f}`) }) : null}
    </g>
  );
};

const stop = (offset, color, opacity) => <stop offset={offset} stopColor={color} stopOpacity={opacity} />;

// Light-oriented form-shading gradients (both the normal and the mirrored set)
function shadeSet(rig, flip) {
  const sfx = flip ? '-m' : '';
  const lx = flip ? -rig.lx : rig.lx;
  const ly = rig.ly;
  const K = mix(rig.key, '#ffffff', 0.45);
  const S = rig.shadow;
  const warm = mix('#7a2c1e', rig.shadow, 0.35); // shadow on skin: warm, like light scattered under the skin
  const lit = lx >= 0 ? 1 : 0;
  const r = (v) => Math.round(v * 1000) / 1000;
  return [
    <radialGradient key={`sp${sfx}`} id={`e25-sh-sphere${sfx}`} cx={r(0.5 + 0.18 * lx)} cy={r(0.5 + 0.18 * ly)} fx={r(0.5 + 0.32 * lx)} fy={r(0.5 + 0.32 * ly)} r="0.78">
      {stop(0, K, 0.34)}{stop(0.3, K, 0.07)}{stop(0.52, S, 0)}{stop(0.84, S, 0.2)}{stop(1, S, 0.4)}
    </radialGradient>,
    <radialGradient key={`sk${sfx}`} id={`e25-sh-skin${sfx}`} cx={r(0.5 + 0.16 * lx)} cy={r(0.5 + 0.2 * ly)} fx={r(0.5 + 0.3 * lx)} fy={r(0.5 + 0.3 * ly)} r="0.8">
      {stop(0, K, 0.24)}{stop(0.32, K, 0.04)}{stop(0.56, warm, 0)}{stop(0.86, warm, 0.18)}{stop(1, warm, 0.34)}
    </radialGradient>,
    <linearGradient key={`cy${sfx}`} id={`e25-sh-cyl${sfx}`} x1={lit} y1="0" x2={1 - lit} y2="0">
      {stop(0, K, 0.24)}{stop(0.2, K, 0.06)}{stop(0.45, S, 0)}{stop(0.78, S, 0.2)}{stop(1, S, 0.38)}
    </linearGradient>,
    <linearGradient key={`fl${sfx}`} id={`e25-sh-flat${sfx}`} x1={r(0.5 + 0.25 * lx)} y1="0" x2={r(0.5 - 0.25 * lx)} y2="1">
      {stop(0, K, 0.16)}{stop(0.45, K, 0)}{stop(0.62, S, 0)}{stop(1, S, 0.26)}
    </linearGradient>,
    <radialGradient key={`cl${sfx}`} id={`e25-sh-cloud${sfx}`} cx={r(0.5 + 0.15 * lx)} cy="0.36" fx={r(0.5 + 0.28 * lx)} fy="0.22" r="0.8">
      {stop(0, '#ffffff', 0.55)}{stop(0.42, '#ffffff', 0)}{stop(0.72, S, 0.08)}{stop(1, S, 0.3)}
    </radialGradient>,
    <linearGradient key={`me${sfx}`} id={`e25-sh-metal${sfx}`} x1={lit} y1="0" x2={1 - lit} y2="0.2">
      {stop(0, S, 0.25)}{stop(0.14, K, 0.55)}{stop(0.28, S, 0.06)}{stop(0.52, K, 0.18)}{stop(0.7, S, 0.26)}{stop(0.86, K, 0.3)}{stop(1, S, 0.4)}
    </linearGradient>,
    <linearGradient key={`gl${sfx}`} id={`e25-sh-glass${sfx}`} x1={lit} y1="0" x2={1 - lit} y2="1">
      {stop(0, '#ffffff', 0.5)}{stop(0.16, '#ffffff', 0.08)}{stop(0.42, '#ffffff', 0)}{stop(0.47, '#ffffff', 0.38)}{stop(0.53, '#ffffff', 0)}{stop(1, S, 0.18)}
    </linearGradient>,
    <linearGradient key={`rim${sfx}`} id={`e25-rim${sfx}`} x1={1 - lit} y1="0.3" x2={lit} y2="0.7">
      {stop(0, rig.rim, 1)}{stop(0.2, rig.rim, 0.4)}{stop(0.42, rig.rim, 0)}
    </linearGradient>,
  ];
}

// Neutral procedural textures (alpha only). userSpaceOnUse: sized in the user space of the shape that uses them.
function textures(u) {
  const k = (v) => Math.round(v * u * 100) / 100;
  const B = '#000000';
  const Wh = '#ffffff';
  return [
    <pattern key="wood" id="e25-tx-wood" width={k(180)} height={k(30)} patternUnits="userSpaceOnUse">
      <path d={`M0 ${k(6)} q${k(45)} ${k(-5)} ${k(90)} 0 t${k(90)} 0`} stroke={B} strokeOpacity="0.1" strokeWidth={k(1.6)} fill="none" />
      <path d={`M0 ${k(17)} q${k(45)} ${k(5)} ${k(90)} 0 t${k(90)} 0`} stroke={B} strokeOpacity="0.07" strokeWidth={k(1.2)} fill="none" />
      <path d={`M0 ${k(25)} q${k(45)} ${k(-3)} ${k(90)} 0 t${k(90)} 0`} stroke={Wh} strokeOpacity="0.07" strokeWidth={k(1.4)} fill="none" />
      <ellipse cx={k(130)} cy={k(12)} rx={k(7)} ry={k(2.6)} fill="none" stroke={B} strokeOpacity="0.1" strokeWidth={k(1)} />
    </pattern>,
    <pattern key="stone" id="e25-tx-stone" width={k(130)} height={k(130)} patternUnits="userSpaceOnUse">
      {[[12, 20, 3], [60, 14, 2], [95, 48, 3.5], [30, 80, 2.5], [80, 100, 2], [112, 118, 3], [48, 54, 1.8]].map(([x, y, r], i) => (
        <circle key={i} cx={k(x)} cy={k(y)} r={k(r)} fill={i % 2 ? Wh : B} fillOpacity={i % 2 ? 0.1 : 0.09} />
      ))}
      <path d={`M${k(70)} ${k(70)} l${k(12)} ${k(9)} l${k(-4)} ${k(14)} l${k(10)} ${k(10)}`} stroke={B} strokeOpacity="0.09" strokeWidth={k(1.3)} fill="none" />
    </pattern>,
    <pattern key="soil" id="e25-tx-soil" width={k(60)} height={k(60)} patternUnits="userSpaceOnUse">
      {[[8, 10], [30, 22], [50, 8], [18, 44], [44, 50], [56, 34]].map(([x, y], i) => <circle key={i} cx={k(x)} cy={k(y)} r={k(1.8 + (i % 3))} fill={i % 2 ? Wh : B} fillOpacity="0.09" />)}
    </pattern>,
    <pattern key="leaf" id="e25-tx-leaf" width={k(56)} height={k(56)} patternUnits="userSpaceOnUse">
      <path d={`M${k(6)} ${k(30)} q${k(10)} ${k(-14)} ${k(22)} ${k(-10)} M${k(30)} ${k(52)} q${k(10)} ${k(-14)} ${k(22)} ${k(-10)}`} stroke={B} strokeOpacity="0.1" strokeWidth={k(2)} fill="none" />
      <path d={`M${k(20)} ${k(12)} q${k(8)} ${k(-8)} ${k(18)} ${k(-6)}`} stroke={Wh} strokeOpacity="0.12" strokeWidth={k(2)} fill="none" />
    </pattern>,
    <pattern key="bark" id="e25-tx-bark" width={k(24)} height={k(80)} patternUnits="userSpaceOnUse">
      <path d={`M${k(6)} 0 q${k(4)} ${k(20)} 0 ${k(40)} t0 ${k(40)} M${k(17)} 0 q${k(-3)} ${k(24)} 0 ${k(44)} t0 ${k(36)}`} stroke={B} strokeOpacity="0.14" strokeWidth={k(1.6)} fill="none" />
    </pattern>,
    <pattern key="brick" id="e25-tx-brick" width={k(96)} height={k(40)} patternUnits="userSpaceOnUse">
      <path d={`M0 ${k(1)} H${k(96)} M0 ${k(21)} H${k(96)} M${k(24)} ${k(1)} V${k(21)} M${k(72)} ${k(1)} V${k(21)} M${k(48)} ${k(21)} V${k(41)}`} stroke={B} strokeOpacity="0.16" strokeWidth={k(2)} fill="none" />
      <path d={`M0 ${k(3)} H${k(96)} M0 ${k(23)} H${k(96)}`} stroke={Wh} strokeOpacity="0.08" strokeWidth={k(1.2)} />
    </pattern>,
    <pattern key="tile" id="e25-tx-tile" width={k(70)} height={k(70)} patternUnits="userSpaceOnUse">
      <path d={`M0 ${k(1)} H${k(70)} M${k(1)} 0 V${k(70)}`} stroke={B} strokeOpacity="0.1" strokeWidth={k(2)} />
      <path d={`M0 ${k(3)} H${k(70)} M${k(3)} 0 V${k(70)}`} stroke={Wh} strokeOpacity="0.25" strokeWidth={k(1.2)} />
    </pattern>,
    <pattern key="plaster" id="e25-tx-plaster" width={k(260)} height={k(260)} patternUnits="userSpaceOnUse">
      {[[40, 60, 50], [180, 40, 70], [120, 170, 80], [230, 220, 40], [20, 210, 36]].map(([x, y, r], i) => (
        <circle key={i} cx={k(x)} cy={k(y)} r={k(r)} fill={i % 2 ? B : Wh} fillOpacity="0.035" />
      ))}
    </pattern>,
    <pattern key="metal" id="e25-tx-metal" width={k(12)} height={k(7)} patternUnits="userSpaceOnUse">
      <path d={`M0 ${k(1)} H${k(12)}`} stroke={Wh} strokeOpacity="0.1" strokeWidth={k(1)} />
      <path d={`M0 ${k(4.5)} H${k(12)}`} stroke={B} strokeOpacity="0.05" strokeWidth={k(1)} />
    </pattern>,
    <pattern key="water" id="e25-tx-water" width={k(220)} height={k(70)} patternUnits="userSpaceOnUse">
      <path d={`M0 ${k(20)} q${k(27)} ${k(-12)} ${k(55)} 0 t${k(55)} 0 t${k(55)} 0 t${k(55)} 0 M${k(-27)} ${k(52)} q${k(27)} ${k(-10)} ${k(55)} 0 t${k(55)} 0 t${k(55)} 0 t${k(55)} 0 t${k(55)} 0`} stroke={Wh} strokeOpacity="0.14" strokeWidth={k(2.2)} fill="none" />
    </pattern>,
    // Character-space textures (character viewBox units, about 1.7 px each at full size)
    <pattern key="fabric" id="e25-tx-fabric" width="5" height="5" patternUnits="userSpaceOnUse">
      <path d="M0 0 L5 5 M5 0 L0 5" stroke={B} strokeOpacity="0.06" strokeWidth="0.7" />
    </pattern>,
  ];
}

// Shared non-directional gradients: contact shadows, glows, fog, light shafts, bokeh
function commonSet(rig) {
  const S = rig.shadow;
  return [
    <radialGradient key="contact" id="e25-contact">
      {stop(0, S, 0.62)}{stop(0.45, S, 0.32)}{stop(1, S, 0)}
    </radialGradient>,
    <radialGradient key="cast" id="e25-cast">
      {stop(0, S, 0.5)}{stop(0.6, S, 0.22)}{stop(1, S, 0)}
    </radialGradient>,
    <radialGradient key="glow" id="e25-glow">
      {stop(0, mix(rig.key, '#ffffff', 0.5), 0.9)}{stop(0.25, rig.key, 0.45)}{stop(1, rig.key, 0)}
    </radialGradient>,
    <radialGradient key="soft" id="e25-soft">
      {stop(0, '#ffffff', 0.9)}{stop(0.5, '#ffffff', 0.35)}{stop(1, '#ffffff', 0)}
    </radialGradient>,
    <radialGradient key="bokeh" id="e25-bokeh">
      {stop(0, rig.key, 0.5)}{stop(0.7, rig.key, 0.32)}{stop(0.88, rig.key, 0.45)}{stop(1, rig.key, 0)}
    </radialGradient>,
    <linearGradient key="fog" id="e25-fog" x1="0" y1="0" x2="0" y2="1">
      {stop(0, rig.haze, 0)}{stop(0.5, rig.haze, 0.75)}{stop(1, rig.haze, 0)}
    </linearGradient>,
    <linearGradient key="fogUp" id="e25-fog-up" x1="0" y1="0" x2="0" y2="1">
      {stop(0, rig.haze, 0)}{stop(1, rig.haze, 0.85)}
    </linearGradient>,
    <linearGradient key="shaft" id="e25-shaft" x1="0" y1="0" x2="0" y2="1">
      {stop(0, mix(rig.key, '#ffffff', 0.4), 0.55)}{stop(0.55, rig.key, 0.18)}{stop(1, rig.key, 0)}
    </linearGradient>,
    <linearGradient key="ao" id="e25-ao-down" x1="0" y1="0" x2="0" y2="1">
      {stop(0, S, 0)}{stop(1, S, 0.45)}
    </linearGradient>,
    <linearGradient key="aoUp" id="e25-ao-up" x1="0" y1="0" x2="0" y2="1">
      {stop(0, S, 0.4)}{stop(1, S, 0)}
    </linearGradient>,
    <linearGradient key="ao2" id="e25-sh-ao" x1="0" y1="0" x2="0" y2="1">
      {stop(0, S, 0)}{stop(0.55, S, 0)}{stop(1, S, 0.42)}
    </linearGradient>,
  ];
}

// Rendered once per video. Memoized: the rig only changes with the plan/design, not per frame.
export const MaterialDefs = memo(({ rig, preset, u }) => (
  <svg width="0" height="0" style={{ position: 'absolute', width: 0, height: 0 }} aria-hidden>
    <defs>
      {shadeSet(rig, false)}
      {shadeSet(rig, true)}
      {commonSet(rig)}
      {preset.textures ? textures(u) : null}
    </defs>
  </svg>
));
