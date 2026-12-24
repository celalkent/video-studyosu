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
            <Audio src={x.src} startFrom={0} {...(x.loop ? { loop: true } : { endAt: len })}
              volume={(f) => gain * interpolate(f, [len - fade, len], [1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' })} />
          </Sequence>
        );
      })}
    </>
  );
};

// Arka plan müziği: tüm video boyunca döngüde; açılış/kapanışta yumuşak geçiş. Anlatımın ses zarfına (rms, saniyede 50
// değer) göre konuşma sırasında kısılır (ducking); kısa duraklamalarda pompalamasın diye ±0,35 sn içindeki en yüksek değer alınır.
export const duckGain = (rms, sec, { duck = CFG.MUSIC_DUCK } = {}) => {
  if (!rms || !rms.length || sec < 0) return 1;
  const i = Math.round(sec * 50);
  let peak = 0;
  for (let k = Math.max(0, i - 17); k <= Math.min(rms.length - 1, i + 17); k++) if (rms[k] > peak) peak = rms[k];
  const speech = Math.min(1, peak * 2.5);
  return 1 - (1 - duck) * speech;
};
export const MusicAudio = ({ music, narration, rate = 1, leadFrames = 0, fps, total }) => {
  if (!music) return null;
  const gain = CFG.dbToGain(CFG.MUSIC_DB + (narration ? 0 : CFG.MUSIC_SOLO_DB));
  const fin = Math.round(CFG.MUSIC_FADE_IN_SEC * fps);
  const fout = Math.round(CFG.MUSIC_FADE_OUT_SEC * fps);
  const rms = narration && narration.rms;
  return (
    <Audio src={music.src} loop
      volume={(f) => gain * interpolate(f, [0, fin, total - fout, total], [0, 1, 1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }) * duckGain(rms, ((f - leadFrames) / fps) * (rate || 1))} />
  );
};
