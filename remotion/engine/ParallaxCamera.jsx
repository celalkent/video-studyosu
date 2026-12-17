import React, { createContext, useContext } from 'react';
import { AbsoluteFill } from 'remotion';
import { ZC, depthScale, dofBlur, groundY, layerTransform, worldX } from './projection';
import { entranceAt } from './camera';

// Engine context: the camera pose of the current (absolute) frame, stage geometry, quality preset, lighting rig
// and palette. Computed once per frame at the top of the stage (SceneDepthManager) and read by every layer,
// including the per-scene cast layers inside <Sequence> (whose own useCurrentFrame() is scene-relative).
export const EngineContext = createContext(null);
export const useEngine = () => {
  const ctx = useContext(EngineContext);
  if (!ctx) throw new Error('2.5D engine components must be rendered inside <ParallaxCamera>.');
  return ctx;
};

// ParallaxCamera: provides the engine context and applies the subtle camera roll to everything inside it.
// The roll pivots on the screen centre; layers are drawn with overscan so no edge is ever revealed.
export const ParallaxCamera = ({ value, children }) => (
  <EngineContext.Provider value={value}>
    <AbsoluteFill style={{ transform: value.cam.roll ? `rotate(${value.cam.roll.toFixed(3)}deg)` : undefined, transformOrigin: '50% 50%' }}>
      {children}
    </AbsoluteFill>
  </EngineContext.Provider>
);

// Rest-pose authoring helpers of a layer at depth d (see projection.js)
export function layerInfo(d, g) {
  return {
    d,
    k: depthScale(d), // size of one character-plane pixel at this depth
    gy: groundY(d, g), // ground line at this depth
    x: (X) => worldX(X, d, g), // world X (character-plane px) → rest screen x
  };
}

// DepthLayer: one plane of the scene at depth d. Applies the camera projection (scale + parallax offset around
// the principal point), depth-of-field blur and the depth entrance. Its content is authored as it looks with
// the camera at rest. children may be a function (info) => content, info = layerInfo(d).
//   blur: true = automatic depth-of-field from the camera focus (only foreground/far layers ever get blurred)
//   entrance: rises into place at the start of the video (far layers first)
//   svg: wrap the content in a full-frame overflow-visible <svg>
//   a mirrored place (E.mirror, "Yeniden çiz" variation) is drawn mirrored around the principal point
// shiftX: extra horizontal offset in px (ambient parallax drift of the layer's band)
export const DepthLayer = ({ d, children, blur = true, entrance = true, svg = true, opacity = 1, blend, style, shiftX = 0 }) => {
  const { cam, g, preset, frame, fps, mirror } = useEngine();
  const { s, tx, ty } = layerTransform(d, cam);
  const ent = entrance && frame < fps * 3 ? entranceAt(frame, d, fps, preset, g.u) : { dy: 0, opacity: 1 };
  const b = blur ? dofBlur(d, cam.focus, preset, cam.dof) : 0;
  const info = layerInfo(d, g);
  const content = typeof children === 'function' ? children(info) : children;
  return (
    <AbsoluteFill
      style={{
        transform: `translate(${(tx + shiftX).toFixed(2)}px, ${(ty + ent.dy).toFixed(2)}px) scale(${s.toFixed(5)})`,
        transformOrigin: `${g.cx}px ${g.hy}px`,
        opacity: opacity * ent.opacity,
        filter: b > 0.35 ? `blur(${b.toFixed(2)}px)` : undefined,
        mixBlendMode: blend,
        ...style,
      }}
    >
      {svg ? (
        <svg width={g.W} height={g.H} style={{ position: 'absolute', inset: 0, overflow: 'visible' }}>
          {mirror ? <g transform={`translate(${2 * g.cx} 0) scale(-1 1)`}>{content}</g> : content}
        </svg>
      ) : content}
    </AbsoluteFill>
  );
};

export { ZC };
