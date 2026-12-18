import React, { useMemo } from 'react';
import { AbsoluteFill, Sequence, useCurrentFrame, useVideoConfig } from 'remotion';
import { presetFor } from './quality';
import { motionFactor } from '../theme';
import { blendRig, buildRig } from './lighting';
import { cameraAt, planShots, stagingAt } from './camera';
import { remapDepth, stageGeometry, ZC } from './projection';
import { DepthLayer, EngineContext, ParallaxCamera } from './ParallaxCamera';
import { MaterialDefs } from './MaterialRenderer';
import { PerspectiveGround } from './PerspectiveGround';
import { CinematicLighting } from './CinematicLighting';
import { CastLayer } from './CharacterRenderer';
import { PropLayer } from './PropRenderer';
import { environmentFor } from './environments';
import { locationSegments, resolveSceneLocations, segmentOpacities, variationOf } from '../locations';
import { MAX_PARTICLES, bandOf, cycleTable, driftAt, flickerAt } from './motion';
import { focusIndex } from '../speaker';

// SceneDepthManager: turns the scene data of a video into a 2.5D stage of depth layers.
//   1. location layer: sky, perspective ground and the environment behind the cast
//   2. fixed particles behind the cast (dust, bubbles: the bokeh of the video; never change with the place)
//   3. cast + hand-and-object layer of each scene (one <Sequence> per scene, crossfaded)
//   4. fixed particles in front of the cast, then the location's foreground layers
//   5. cinematic lighting (bloom, split tone, grounding)
// Locations (scene.location, only those the user approved): consecutive scenes in the same place form a segment;
// at a segment boundary the incoming place fades in over 0,5 s on top of the outgoing one (only the location
// layer changes) and the lighting rig of the shared defs blends between the two places over the same frames.
// A video without (approved) locations is a single segment on plan.background: drawn exactly as before.
// The quality preset decides which layers exist, how far apart they are (depth separation), how strong the
// camera moves and how detailed shading, materials and atmosphere are. Every preset reads the same scene data.
// Ambient motion (engine/motion.js), cyclic within every scene and continuous across cuts:
//   parallax drift — background layers 0.2x, middle 0.5x, foreground 1x; light flicker in warm / dim places
//   (candles, lamps, torches, glow); particles capped at 60 per scene.

// Particle layers are not part of a place: they stay the same for the whole video (taken from plan.background)
const PARTICLE_KEYS = new Set(['dust', 'bubbles', 'seeds']);

const prepare = (layers, preset) => layers
  .filter((l) => !l.min || preset.detail >= l.min)
  .map((l) => ({ ...l, d: l.sky ? l.d : remapDepth(l.d, preset.separation) }))
  .sort((a, b) => b.d - a.d);

// voice: { narration, env, leadFrames, rate } — the narration and its loudness envelope (mouths of the cast)
export const Stage25D = ({ scenes, timing, design, layout, cast, motif, opacities, xfadeFrames, locations = null, voice = null }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const preset = presetFor(design);
  const p = design.theme.palette;
  const g = useMemo(() => stageGeometry(layout), [layout]);

  // Places of the scenes (unapproved / missing → the base motif)
  const locKey = `${motif}|${JSON.stringify(locations || {})}|${scenes.map((s) => (s.location ? JSON.stringify(s.location) : '-')).join('|')}`;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const segs = useMemo(() => locationSegments(resolveSceneLocations(scenes, locations, motif)), [locKey]);
  const multi = segs.length > 1 || segs[0].key !== 'base';

  const rigKey = `${locKey}|${design.style}|${design.darkness}|${preset.name}|${p.accent}|${p.palette.join(',')}`;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const rigs = useMemo(() => segs.map((s) => buildRig(s.motif, design, p, preset, s.location, s.seed)), [rigKey]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const baseRig = useMemo(() => (multi ? buildRig(motif, design, p, preset) : rigs[0]), [rigKey]);

  const speed = motionFactor(design);
  const shotKey = `${preset.name}|${speed}|${layout.width}x${layout.height}|${cast.join(',')}|${timing.scenes.map((s) => `${s.startFrame}-${s.endFrame}`).join(',')}|${scenes.map((s) => `${s.motion}:${s.pose}:${s.speaker || ""}:${s.text}`).join('|')}`;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const shots = useMemo(() => planShots(scenes, timing, { cast, layout, preset, speed }), [shotKey]);
  const cam = cameraAt(frame, shots, fps);

  // Which places are on screen now, and the rig of the shared light (blended during a crossfade)
  const segOp = segmentOpacities(frame, timing, segs);
  const visible = segOp.map((o, k) => (o > 0 ? k : -1)).filter((k) => k >= 0);
  // Light flicker of warm / dim places: light points (lamps, candles, torches, glow) and bloom breathe slowly
  const cycles = cycleTable(timing); // built once per render (cached)
  const flick = (r, k) => {
    const f = flickerAt(frame, cycles, segs[k] && segs[k].location ? segs[k].location.lighting : null);
    return f === 1 ? r : { ...r, bloom: r.bloom * f, points: { ...r.points, intensity: r.points.intensity * f } };
  };
  const lit = rigs.map((r, k) => (visible.includes(k) ? flick(r, k) : r));
  const rig = visible.length > 1 ? blendRig(lit[visible[0]], lit[visible[1]], segOp[visible[1]]) : lit[visible[0] ?? 0];

  const E = { cam, g, preset, rig, p, frame, fps, t: frame / fps, u: g.u, design, ns: '', mirror: false };
  const focus = useMemo(() => scenes.map((s, i) => focusIndex(s, i, cast)), [shotKey]);
  const depths = stagingAt(frame, timing, cast.length, fps, focus);
  const castFront = Math.max(ZC, ...depths);
  const last = timing.scenes.length - 1;

  // parallax drift of a layer: its band (background / middle / foreground) sets the speed
  const renderLayer = (l) => (
    <DepthLayer key={l.key} d={l.d} blur={!l.fx && l.blur !== false} entrance={l.entrance !== false && !l.sky} shiftX={driftAt(frame, cycles, bandOf(l, ZC), g.u)}>
      {(info) => l.draw(l.E, info)}
    </DepthLayer>
  );

  // Each visible place: its own engine context (rig, id namespace, mirror) so its layers and ground use it
  const places = visible.map((k) => {
    const Ek = { ...E, rig: lit[k], ns: multi ? `-${k}` : '', mirror: !!rigs[k].flip, vseed: variationOf(segs[k].seed) };
    const env = environmentFor(segs[k].motif)(Ek);
    const layers = prepare(env.layers.filter((l) => !PARTICLE_KEYS.has(l.key)), preset).map((l) => ({ ...l, E: Ek }));
    return {
      k, E: Ek, env, opacity: segOp[k],
      sky: layers.filter((l) => l.sky),
      back: layers.filter((l) => !l.sky && l.d > castFront),
      front: layers.filter((l) => !l.sky && l.d <= castFront),
    };
  });
  const placeLayer = (pl, part) => (
    <EngineContext.Provider key={`${part}-${pl.k}`} value={pl.E}>
      <AbsoluteFill style={{ opacity: pl.opacity }}>
        {part === 'back' ? (
          <>
            {pl.sky.map(renderLayer)}
            <PerspectiveGround spec={pl.env.ground} />
            {pl.back.map(renderLayer)}
          </>
        ) : pl.front.map(renderLayer)}
      </AbsoluteFill>
    </EngineContext.Provider>
  );

  // Fixed particle layers (the video's bokeh/dust), from the base environment under the shared light
  const baseEnv = multi ? environmentFor(motif)({ ...E, rig: baseRig }) : places[0].env;
  const particleLayers = prepare(baseEnv.layers.filter((l) => PARTICLE_KEYS.has(l.key)), preset);
  // at most 60 particles on screen: each particle layer gets an equal share
  const Ep = { ...E, particleCap: Math.floor(MAX_PARTICLES / Math.max(1, particleLayers.length)) };
  const particles = particleLayers.map((l) => ({ ...l, E: Ep }));
  const particlesBack = particles.filter((l) => l.d > castFront);
  const particlesFront = particles.filter((l) => l.d <= castFront);

  return (
    <ParallaxCamera value={E}>
      <MaterialDefs rig={rig} preset={preset} u={g.u} />
      {places.map((pl) => placeLayer(pl, 'back'))}
      {particlesBack.map(renderLayer)}
      {timing.scenes.map((sc, i) => {
        const len = sc.endFrame - sc.startFrame + (i < last ? xfadeFrames : 0);
        return (
          <Sequence key={i} from={sc.startFrame} durationInFrames={Math.max(1, len)} layout="none">
            <CastLayer scene={scenes[i]} index={i} design={design} layout={layout} cast={cast} opacity={opacities[i]} depths={depths} from={sc.startFrame} voice={voice}
              speechFrom={Math.round(sc.speechStart * fps) - sc.startFrame}
              talkFrames={Math.max(1, Math.round((sc.speechEnd - sc.speechStart) * fps))} />
            <PropLayer scene={scenes[i]} index={i} cast={cast} layout={layout} opacity={opacities[i]} depths={depths} />
          </Sequence>
        );
      })}
      {particlesFront.map(renderLayer)}
      {places.map((pl) => placeLayer(pl, 'front'))}
      <CinematicLighting />
    </ParallaxCamera>
  );
};
