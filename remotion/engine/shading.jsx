import React, { cloneElement, createContext, useContext } from 'react';

// Volume shading for single SVG shapes. A shape keeps its flat base colour; on top of it the engine lays a copy
// of the same geometry filled with a shared, light-oriented gradient (form shading), optionally a texture copy and
// a rim-light stroke. All gradients are defined once per video (MaterialRenderer → MaterialDefs) and oriented by
// the lighting rig, so every shape in the frame is lit from the same side.
//
// ShadeContext.level: 0 = flat (classic renderer, nothing is added), 1-3 = quality preset level.
// flip: the shape is drawn mirrored (scaleX(-1)), so the mirrored gradient set keeps the light on the same side.
export const ShadeContext = createContext({ level: 0, flip: false, rim: 0, rimWidth: 3.2 });
export const useShade = () => useContext(ShadeContext);

export const gid = (name, flip) => `e25-${name}${flip ? '-m' : ''}`;
export const gurl = (name, flip) => `url(#${gid(name, flip)})`;

const OVERLAY = { stroke: 'none', strokeWidth: undefined, fillOpacity: undefined, strokeOpacity: undefined, opacity: undefined };

// <Vol form="sphere|skin|cyl|flat|ao|cloud|metal" rim tex="fabric"><circle .../></Vol>
// base={false}: only the overlays (used after decorations drawn on top of the base shape, e.g. bee stripes).
export const Vol = ({ children, form = 'sphere', rim = true, tex = null, min = 1, strength, base = true }) => {
  const sh = useContext(ShadeContext);
  const el = React.Children.only(children);
  if (sh.level < min) return base ? el : null;
  return (
    <g>
      {base ? el : null}
      {tex && sh.level >= 2 ? cloneElement(el, { ...OVERLAY, fill: gurl(`tx-${tex}`, false) }) : null}
      {cloneElement(el, { ...OVERLAY, fill: gurl(`sh-${form}`, sh.flip), opacity: strength })}
      {rim && sh.level >= 2 && sh.rim > 0
        ? cloneElement(el, { ...OVERLAY, fill: 'none', stroke: gurl('rim', sh.flip), strokeWidth: sh.rimWidth, strokeOpacity: sh.rim })
        : null}
    </g>
  );
};

// Renders its children only from a given shading level on (facial depth, folds, strands…)
export const Detail = ({ min = 2, children }) => {
  const sh = useContext(ShadeContext);
  return sh.level >= min ? <>{children}</> : null;
};
