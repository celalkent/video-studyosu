import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { resolveDesign } from '../theme';
import { getLayout } from '../layout';
import { motifOf, propPlacement, variationOf } from '../locations';
import { BACKGROUNDS, matchBackground } from '../catalog';
import { PRESETS, presetFor } from './quality';
import { buildRig } from './lighting';
import { remapDepth, stageGeometry, ZC } from './projection';
import { EngineContext, layerInfo } from './ParallaxCamera';
import { MaterialDefs } from './MaterialRenderer';
import { GroundContent } from './PerspectiveGround';
import { environmentFor } from './environments';
import { PropShape, PROP_HEIGHT } from './PropRenderer';

// Location plate: the background of one location of one video as a standalone SVG file (videos/<id>/locations/…),
// shown to the user as a candidate ("Onayla / Yeniden çiz"). It is drawn by the same environment code, lighting
// rig, palette, textures and drawing seed the video uses, with the camera at rest, at the first frame. No characters
// and no faces: only the place and its objects (the location's props, on the ground). The style profile's palette,
// texture (grain) and vignette are applied on top. Bundled for node by src/locations.js (esbuild); the markup is
// sanitized there before it is written (no script, no external link, no embedded image).

const FORMATS = { dikey: [1080, 1920], yatay: [1920, 1080], kare: [1080, 1080] };
const PARTICLE_KEYS = new Set(['dust', 'bubbles', 'seeds']); // fixed video-wide layers, not part of a place
const REST = { x: 0, y: 0, z: 0, roll: 0, focus: ZC, dof: 0 };

const Plate = ({ E, env, width, height, layout, props }) => {
  const { g, preset, rig, p, design } = E;
  const items = propPlacement(props || [], [], [], 0).map((it) => ({ ...it, hold: false }));
  const vignette = Math.max(0, Math.min(1, Number(design.vignette) || 0));
  const grain = Math.max(0, Math.min(1, Number(design.grain) || 0));
  const layers = env.layers
    .filter((l) => !PARTICLE_KEYS.has(l.key) && (!l.min || preset.detail >= l.min))
    .map((l) => ({ ...l, d: l.sky ? l.d : remapDepth(l.d, preset.separation) }))
    .sort((a, b) => b.d - a.d);
  const mirror = E.mirror ? `translate(${2 * g.cx} 0) scale(-1 1)` : undefined;
  const layer = (l) => <g key={l.key} transform={mirror}>{l.draw(E, layerInfo(l.d, g))}</g>;
  const sx = Math.round(rig.sun.x * width);
  const sy = Math.round(rig.sun.y * height);
  return (
    <svg xmlns="http://www.w3.org/2000/svg" width={width} height={height} viewBox={`0 0 ${width} ${height}`}>
      <EngineContext.Provider value={E}>
        <MaterialDefs rig={rig} preset={preset} u={g.u} />
        <defs>
          <radialGradient id="plate-bloom" cx={sx} cy={sy} r={Math.max(width, height) * 0.55} gradientUnits="userSpaceOnUse">
            <stop offset="0" stopColor={rig.points.color} stopOpacity={0.45 * Math.min(1.3, rig.points.intensity)} />
            <stop offset="1" stopColor={rig.points.color} stopOpacity="0" />
          </radialGradient>
          <radialGradient id="plate-vignette" cx="50%" cy="50%" r="75%">
            <stop offset="0.55" stopColor="#000000" stopOpacity="0" />
            <stop offset="1" stopColor="#000000" stopOpacity={0.75 * vignette} />
          </radialGradient>
          <filter id="plate-grain" x="0" y="0" width="100%" height="100%">
            <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed={(E.vseed || 0) + 1} stitchTiles="stitch" />
            <feColorMatrix type="saturate" values="0" />
          </filter>
        </defs>
        <rect width={width} height={height} fill={p.bg} />
        {layers.filter((l) => l.sky).map(layer)}
        <GroundContent spec={env.ground} />
        {layers.filter((l) => !l.sky).map(layer)}
        {items.map((it, j) => {
          const sc = ((PROP_HEIGHT[it.kind] || 0.2) * layout.castH) / 100;
          const x = width * it.x;
          return (
            <g key={`prop-${j}`}>
              <ellipse cx={x} cy={layout.floor} rx={60 * sc} ry={9 * sc} fill="#000000" opacity={0.2 * rig.shadowAlpha + 0.08} />
              <PropShape kind={it.kind} x={x} y={layout.floor} s={sc} rig={rig} />
            </g>
          );
        })}
        <rect width={width} height={height} fill="url(#plate-bloom)" style={{ mixBlendMode: 'screen' }} />
        {grain > 0 ? <rect width={width} height={height} filter="url(#plate-grain)" opacity={0.12 * grain} style={{ mixBlendMode: 'overlay' }} /> : null}
        {vignette > 0 ? <rect width={width} height={height} fill="url(#plate-vignette)" /> : null}
      </EngineContext.Provider>
    </svg>
  );
};

// spec: { location, motif?, seed, design (the project's design: style profile palette, grain, vignette), audience, plan }
export function renderLocationSvg({ location, motif: forced, seed = 0, design: rawDesign, audience = 'Herkes', plan }) {
  const design = resolveDesign(rawDesign || {}, audience, plan || {});
  const [width, height] = FORMATS[design.format] || FORMATS.dikey;
  const layout = getLayout(width, height);
  const preset = presetFor(design) || PRESETS.standard; // classic videos: the plate still shows the place in depth
  const g = stageGeometry(layout);
  const p = design.theme.palette;
  const motif = BACKGROUNDS[forced] ? forced : motifOf(location, matchBackground(plan && plan.background) || 'gokyuzu');
  const rig = buildRig(motif, design, p, preset, location, seed);
  const E = { cam: REST, g, preset, rig, p, frame: 0, fps: 30, t: 0, u: g.u, design, ns: '', mirror: !!rig.flip, vseed: variationOf(seed) };
  const env = environmentFor(motif)(E);
  return `<?xml version="1.0" encoding="UTF-8"?>\n${renderToStaticMarkup(<Plate E={E} env={env} width={width} height={height} layout={layout} props={location && location.props} />)}`;
}

export { motifOf };
