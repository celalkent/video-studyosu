import React from 'react';
import { Audio, Sequence, interpolate } from 'remotion';
import CFG from '../audioConfig';

// Narration: ONE <Audio> for the whole video (0 dB). The sentences are already joined with no gap;
// it starts after the short lead and plays at the rate computed when fitting the chosen duration.
export const NarrationAudio = ({ narration, rate, leadFrames }) => {
  if (!narration) return null;
  return (
    <Sequence from={leadFrames} layout="none">
      <Audio src={narration.src} startFrom={0} volume={CFG.dbToGain(CFG.NARRATION_DB)} playbackRate={rate || 1} />
    </Sequence>
  );
};

// Sound effects: separate <Audio> per scene (about -18 dB). Starts with its scene; if longer it is cut at the
// scene end with a short fade (the last 0.4 s), if shorter it is not looped.
export const SfxAudio = ({ sfx, scenes, fps }) => {
  const gain = CFG.dbToGain(CFG.SFX_DB);
  const fade = Math.round(CFG.SFX_FADE_OUT_SEC * fps);
  return (
    <>
      {(sfx || []).map((x, k) => {
        const sc = scenes[x.scene];
        if (!sc) return null;
        const len = Math.max(1, sc.endFrame - sc.startFrame);
        return (
          <Sequence key={k} from={sc.startFrame} durationInFrames={len} layout="none">
            <Audio src={x.src} startFrom={0} endAt={len}
              volume={(f) => gain * interpolate(f, [len - fade, len], [1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' })} />
          </Sequence>
        );
      })}
    </>
  );
};
