import React from 'react';
import { AbsoluteFill, spring, useCurrentFrame, useVideoConfig } from 'remotion';
import { castPositions } from '../layout';
import { Character, SIZE, mouthFor } from './Characters';
import { speakerIndex } from '../speaker';

// Illustration layer of one scene: the plan's characters. This is the only layer that changes per scene.
// Background, vignette, grain and subtitle live outside (EduVideo) and stay for the whole video.
// The speaker changes from scene to scene; their mouth follows the narration of this scene's sentence group.
// speechFrom / talkFrames: frames from the scene start to its first word, and the length of its speech.
export const Scene = ({ scene, index, design, layout, cast, opacity, speechFrom, talkFrames }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const p = design.theme.palette;
  const L = layout;
  if (!design.characters || cast.length === 0) return null;
  const mouth = mouthFor(scene.text, frame - speechFrom, talkFrames);
  const speaker = speakerIndex(scene, index, cast);
  const xs = castPositions(cast.length, L.castSpread);
  const crowd = cast.length >= 4 ? 0.72 : cast.length === 3 ? 0.84 : cast.length === 2 ? 0.92 : 1;
  const enter = index === 0 ? spring({ frame: frame - 2, fps, config: { damping: 18, stiffness: 80 } }) : 1;

  return (
    <AbsoluteFill style={{ opacity }}>
      {cast.map((type, i) => {
        const talking = i === speaker;
        const size = cast.length === 1 ? Math.max(SIZE[type] || 1, 0.85) : SIZE[type] || 1; // a single character is drawn larger
        const h = L.castH * crowd * size * (talking ? 1.04 : 1);
        const w = h / 2;
        const pose = talking && mouth.talking ? scene.pose || 'talk' : 'idle';
        const flip = xs[i] > 0.5 && cast.length > 1;
        return (
          <div key={`${type}-${i}`} style={{ position: 'absolute', left: L.width * xs[i] - w / 2, top: L.floor - h + 10 * L.u + (1 - enter) * 60 * L.u, opacity: enter }}>
            <Character type={type} pose={pose} mouth={talking ? mouth : undefined} height={h} palette={p} flip={flip} seed={index + i * 5} idx={i} />
          </div>
        );
      })}
    </AbsoluteFill>
  );
};
