import React from 'react';
import { AbsoluteFill, spring, useCurrentFrame, useVideoConfig } from 'remotion';
import { castPositions } from '../layout';
import { Character, SIZE, mouthFor } from '../components/Characters';
import { DepthLayer, useEngine } from './ParallaxCamera';
import { gurl } from './shading';
import { HAND_POSES, RIGGED, clampTo, handPoseFor, rigFor } from './rig';
import { blinkAt, blinkSchedule, breathScale, mouthOpen, springGate, sway } from './motion';
import { speakerIndex } from '../speaker';

// CharacterRenderer: the cast of one scene inside the 2.5D stage. Same casting rules as the classic Scene
// (speaker per scene, mouth from the narration, poses, sizes, flips), but:
//   - every character stands on the ground plane at its own depth (depth staging from engine/camera.js
//     stagingAt: the speaker steps forward, the others step back); depth gives its size, height and parallax
//   - dimensional shading (ShadeContext level, rim light) from the quality preset and the lighting rig
//   - a soft contact shadow and, under a low key light, a long cast shadow away from the light
// The per-character depth comes from the absolute frame, so the two casts of a crossfade overlap exactly.
//
// Rig animation (engine/rig.js + engine/motion.js), from the absolute video frame so it never restarts at a cut:
//   breath (torso scale 1 ± 0.01, 4 s), blinks at random 3-6 s gaps, slow head and body sway,
//   arms and wrists sprung toward the scene's hand pose while the character speaks (script "hand_pose"),
//   mouth opening from the narration's loudness (RMS) — only while this character speaks; closed when silent.

const charSeed = (type, i) => Array.from(type).reduce((a, c) => a + c.charCodeAt(0), 0) * 7 + i * 131;

// Rig pose of one character at a frame. voice: { env, leadFrames, rate, narration } (narration: the video has
// spoken narration; env: its loudness envelope, missing for videos made before the envelope existed).
function rigPose({ type, i, scene, frame, from, fps, totalFrames, speaking, speechFrom, talkFrames }) {
  const abs = frame + from;
  const t = abs / fps;
  const seed = charSeed(type, i);
  const ph = (seed % 628) / 100;
  const sw = sway(t, ph);
  const out = { blink: blinkAt(t, blinkSchedule(seed, totalFrames / fps + 1)), head: sw.head, torso: sw.torso, breath: breathScale(t, ph) };
  if (!RIGGED.has(type)) return out;
  const rig = rigFor(type);
  const rest = HAND_POSES.rest;
  const pose = HAND_POSES[handPoseFor(scene)];
  // gesture weight: springs in when the speech starts and out when it ends (no sudden start or stop)
  const w = speaking ? springGate(frame, fps, [[speechFrom, 1], [speechFrom + talkFrames, 0]]) : 0;
  const osc = (hz, k) => Math.sin(2 * Math.PI * hz * t + ph + k);
  const mixA = (j) => rest.arms[j] + (pose.arms[j] - rest.arms[j]) * w;
  const idleL = rest.amp * osc(rest.hz, 0);
  const left = mixA(0) + idleL * (1 - w) + pose.amp * w * osc(pose.hz, 0.4);
  let right = mixA(1) - idleL * (1 - w) - pose.amp * w * osc(pose.hz, 1.1);
  if (pose.wave) right += pose.wave * w * osc(pose.waveHz, 0);
  out.left = clampTo(rig, 'arm_left', left);
  out.right = clampTo(rig, 'arm_right', right);
  out.wristL = clampTo(rig, 'hand_left', mixA(2) + 4 * w * osc(pose.hz * 1.3, 2));
  out.wristR = clampTo(rig, 'hand_right', mixA(3) - 4 * w * osc(pose.hz * 1.3, 2.6));
  out.head = clampTo(rig, 'head', out.head + 1.5 * w * osc(0.6, 0.2));
  out.torso = clampTo(rig, 'torso', out.torso);
  out.pointer = handPoseFor(scene) === 'point' && w > 0.5;
  return out;
}

const CharacterShadows = ({ cx, y, w, rig, preset, u, k, airborne }) => {
  const L = rig.lx;
  const len = preset.castShadow ? rig.castLen : 0;
  const ry = 14 * u * k;
  return (
    <svg width={1} height={1} style={{ position: 'absolute', left: 0, top: 0, overflow: 'visible' }}>
      {len > 0 ? (
        <ellipse cx={cx - L * w * 0.42 * len} cy={y} rx={w * (0.32 + 0.28 * len)} ry={ry * 1.1} fill={gurl('cast')} opacity={rig.shadowAlpha * 1.6 * (airborne ? 0.4 : 1)} />
      ) : null}
      <ellipse cx={cx - L * w * 0.06} cy={y} rx={w * (airborne ? 0.3 : 0.42)} ry={ry} fill={gurl('contact')} opacity={airborne ? 0.45 : 0.95} />
    </svg>
  );
};

const AIRBORNE = new Set(['ari', 'kelebek', 'kus', 'balik', 'gunes', 'dunya']);

// from: the scene's first frame in the video (the layer lives in the scene's <Sequence>); voice: see rigPose.
export const CastLayer = ({ scene, index, design, layout, cast, opacity, speechFrom, talkFrames, depths, from = 0, voice = null }) => {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();
  const { rig, preset, g } = useEngine();
  const p = design.theme.palette;
  const L = layout;
  if (!design.characters || cast.length === 0) return null;
  // Mouth: loudness of the narration while this scene's speaker speaks; text-based for older videos without an
  // envelope; closed when the video has no narration (silent scenes)
  const inSpeech = frame >= speechFrom && frame < speechFrom + talkFrames;
  const textMouth = mouthFor(scene.text, frame - speechFrom, talkFrames);
  let mouth;
  if (!voice || !voice.narration) mouth = { open: 0, round: false, talking: inSpeech };
  else if (!voice.env) mouth = textMouth;
  else {
    const open = mouthOpen({ env: voice.env, videoFrame: frame + from, fps, leadFrames: voice.leadFrames, rate: voice.rate, speaking: inSpeech });
    mouth = { open, round: open > 0.08 && textMouth.round, talking: inSpeech };
  }
  const speaker = speakerIndex(scene, index, cast); // -1: narrator line, every mouth closed
  const xs = castPositions(cast.length, L.castSpread);
  const crowd = cast.length >= 4 ? 0.72 : cast.length === 3 ? 0.84 : cast.length === 2 ? 0.92 : 1;
  const enter = index === 0 ? spring({ frame: frame - 2, fps, config: { damping: 18, stiffness: 80 } }) : 1;
  const shade = { level: preset.level, rim: preset.rim * rig.rimStrength, rimWidth: 3.2 };
  const order = cast.map((type, i) => i).sort((a, b) => depths[b] - depths[a]); // far ones first

  return (
    <AbsoluteFill style={{ opacity }}>
      {order.map((i) => {
        const type = cast[i];
        const d = depths[i];
        const talking = i === speaker;
        const size = cast.length === 1 ? Math.max(SIZE[type] || 1, 0.85) : SIZE[type] || 1;
        const pose = talking && mouth.talking ? scene.pose || 'talk' : 'idle';
        const flip = xs[i] > 0.5 && cast.length > 1;
        return (
          <DepthLayer key={`${type}-${i}`} d={d} blur={false} entrance={false} svg={false}>
            {(info) => {
              const h = L.castH * crowd * size * info.k;
              const w = h / 2;
              const cx = info.x(L.width * xs[i]);
              const top = info.gy - h + 10 * L.u * info.k + (1 - enter) * 60 * L.u;
              return (
                <>
                  <div style={{ position: 'absolute', left: 0, top: 0, opacity: enter }}>
                    <CharacterShadows cx={cx} y={info.gy} w={w} rig={rig} preset={preset} u={g.u} k={info.k} airborne={AIRBORNE.has(type)} />
                  </div>
                  <div style={{ position: 'absolute', left: cx - w / 2, top, opacity: enter }}>
                    <Character type={type} pose={pose} mouth={talking ? mouth : undefined} height={h} palette={p} flip={flip} seed={index + i * 5} idx={i} shade={shade} ground={false}
                      anim={rigPose({ type, i, scene, frame, from, fps, totalFrames: durationInFrames, speaking: talking, speechFrom, talkFrames })} />
                  </div>
                </>
              );
            }}
          </DepthLayer>
        );
      })}
    </AbsoluteFill>
  );
};
