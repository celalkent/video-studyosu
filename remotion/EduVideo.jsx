import React, { useMemo } from 'react';
import { AbsoluteFill, Sequence, useCurrentFrame, useVideoConfig } from 'remotion';
import { resolveDesign } from './theme';
import { getLayout } from './layout';
import { ensureFont } from './fonts';
import { matchBackground, matchCharacter, CHARACTERS } from './catalog';
import { layerOpacities, silentTimeline } from './timeline';
import { Scene } from './components/Scene';
import { Backdrop } from './components/Backdrop';
import { Camera } from './components/Camera';
import { Atmosphere, Light, BaseLayer, ToneLayer } from './components/Atmosphere';
import { VideoSubtitle } from './components/Subtitle';
import { Hud } from './components/Hud';
import { NarrationAudio, SfxAudio, MusicAudio } from './components/SceneAudio';
import { MankenLayer } from './components/MankenLayer';
import { EffectCamera, EffectsLayer, EffectAudio, useResolvedEffects } from './components/Effects';
import { speakerName, isDialogue } from './speaker';
import { Stage25D } from './engine/SceneDepthManager';
import { resolveQuality } from './engine/quality';
import { FlatPropLayer } from './engine/PropRenderer';
import { locationSegments, resolveSceneLocations, segmentOpacities, withPlaceProps } from './locations';

ensureFont();

// Plandaki karakter adlarını çizilebilir kimliklere çevirir (en fazla 4, tekrar yok).
export function castFromPlan(plan) {
  const ids = [];
  for (const c of (plan && plan.characters) || []) {
    const id = matchCharacter(c);
    if (id && !ids.includes(id)) ids.push(id);
  }
  return ids.slice(0, 4);
}

// Katmanlar (alttan üste):
//   1. arka plan = mekân katmanı (sahnenin mekânına göre değişir; yalnızca onaylı mekânlar, yoksa plan.background)          4. ışık (sinematik), grain, vinyet (sabit)
//   2. koyuluk (sabit)                                  5. altyazı (sabit; metni kelime zamanlarını izler)
//   3. illüstrasyon: sahne başına değişen TEK katman    6. arayüz detayları (sabit)
// Kamera (yavaş zoom + kayma) 1-3'ü birlikte taşır ve sahne geçişinde sıfırlanmaz.
// Geçiş: 0,5 sn crossfade, yalnızca illüstrasyon katmanında.
// locations: kullanıcının onayladığı mekânlar ({ [id]: { approved: true, seed } }); eski videolarda yok.
// mankens: kullanıcının seçtiği karakter görselleri (src/characters.renderProps); varsa yerleşik çizim karakterleri yerine
// bunlar çizilir. Yoksa davranış aynen eskisi gibidir.
export const EduVideo = ({ scenes: rawScenes, plan, design: rawDesign, audience, audio, timing: rawTiming, locations = null, mankens = null, effects = null }) => {
  const frame = useCurrentFrame();
  const { fps, width, height, durationInFrames } = useVideoConfig();
  const scenes = useMemo(() => withPlaceProps(rawScenes, locations), [rawScenes, locations]); // mekân onayında yazılan öğeler
  const design = resolveDesign(rawDesign, audience, plan);
  const layout = getLayout(width, height);
  const p = design.theme.palette;
  const notesOn = design.secondLine && audience !== 'Çocuk';
  const cinematic = design.style === 'sinematik';
  const hasMankens = !!(mankens && mankens.order && mankens.order.length);
  const cast = hasMankens ? [] : castFromPlan(plan);
  const motif = matchBackground(plan && plan.background) || 'gokyuzu';
  const timing = rawTiming && rawTiming.scenes && rawTiming.scenes.length === scenes.length ? rawTiming : silentTimeline(scenes, fps);
  const op = layerOpacities(frame, timing);
  const xf = Math.round(timing.xfade * fps);
  const camStrength = cinematic ? 1 : 0.6;
  const last = timing.scenes.length - 1;
  const engine25 = resolveQuality(design) !== 'classic';
  // Klasik çizim: mekân katmanı = sahnenin motifinin arka planı; sahne sınırında 0,5 sn çapraz geçiş
  const segs = engine25 ? null : locationSegments(resolveSceneLocations(scenes, locations, motif));
  const segOp = segs ? segmentOpacities(frame, timing, segs) : null;
  // Otomatik efektler (src/effects.js): kelime zamanlarına bağlanmış işaretler
  const fxCues = useResolvedEffects(effects, timing, fps);

  return (
    <AbsoluteFill style={{ backgroundColor: p.bg }}>
      {/* Katman sırası: zemin rengi → mekân (SVG) → ton (ölçülü pozlama) → vinyet → grain → altyazı */}
      <BaseLayer color={design.baseColor || p.bg} />
      <EffectCamera cues={fxCues}>
      {engine25 ? (
        <Stage25D scenes={scenes} timing={timing} design={design} layout={layout} cast={cast} motif={motif} opacities={op.illustrations} xfadeFrames={xf} locations={locations}
          voice={{ narration: !!(audio && audio.narration), env: (audio && audio.narration && audio.narration.rms) || null, leadFrames: Math.round((timing.lead || 0) * fps), rate: (audio && audio.rate) || 1 }} />
      ) : (
      <>
      <Camera totalFrames={durationInFrames} strength={camStrength}>
        {segs.map((sg, k) => (segOp[k] > 0 ? (
          <AbsoluteFill key={k} style={{ opacity: op.background * segOp[k] }}>
            <Backdrop design={design} motif={sg.motif} index={0} durationInFrames={durationInFrames} floor={layout.floor} />
          </AbsoluteFill>
        ) : null))}
        {design.darkness > 0 ? <AbsoluteFill style={{ background: p.black, opacity: design.darkness * 0.55 }} /> : null}
        {timing.scenes.map((sc, i) => {
          const len = sc.endFrame - sc.startFrame + (i < last ? xf : 0);
          return (
            <Sequence key={i} from={sc.startFrame} durationInFrames={Math.max(1, len)} layout="none">
              <Scene scene={scenes[i]} index={i} design={design} layout={layout} cast={cast} opacity={op.illustrations[i]}
                speechFrom={Math.round(sc.speechStart * fps) - sc.startFrame}
                talkFrames={Math.max(1, Math.round((sc.speechEnd - sc.speechStart) * fps))} />
              <FlatPropLayer scene={scenes[i]} index={i} cast={cast} layout={layout} opacity={op.illustrations[i]} />
            </Sequence>
          );
        })}
      </Camera>
      {cinematic ? <Light motif={motif} palette={p} /> : null}
      </>
      )}
      {hasMankens ? <MankenLayer mankens={mankens} scenes={scenes} timing={timing} opacities={op.illustrations} xfadeFrames={xf} layout={layout} hidden={design.characters === false}
        voice={{ narration: !!(audio && audio.narration), env: (audio && audio.narration && audio.narration.rms) || null, leadFrames: Math.round((timing.lead || 0) * fps), rate: (audio && audio.rate) || 1 }} /> : null}
      </EffectCamera>
      <ToneLayer color={design.baseColor || p.black} amount={design.exposure} />
      <Atmosphere design={design} />
      {fxCues.length ? <EffectsLayer cues={fxCues} layout={layout} palette={p} language={design.language} /> : null}
      <VideoSubtitle timing={timing} scenes={scenes} showNotes={notesOn} layout={layout} scale={design.subtitleScale} palette={p} cinematic={cinematic}
        nameOf={isDialogue(scenes) ? (id) => speakerName(id, { mankens, characters: CHARACTERS, language: design.language }) : null} />
      {design.uiDetails ? <Hud layout={layout} palette={p} /> : null}
      {audio ? (
        <>
          <NarrationAudio narration={audio.narration} rate={audio.rate} leadFrames={Math.round((timing.lead || 0) * fps)} />
          <SfxAudio sfx={audio.sfx} scenes={timing.scenes} fps={fps} />
          <MusicAudio music={audio.music} narration={audio.narration} rate={audio.rate} leadFrames={Math.round((timing.lead || 0) * fps)} fps={fps} total={durationInFrames} />
          <EffectAudio fx={audio.fx} />
        </>
      ) : null}
    </AbsoluteFill>
  );
};
