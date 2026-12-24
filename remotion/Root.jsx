import React from 'react';
import { Composition } from 'remotion';
import { EduVideo } from './EduVideo';
import { Blender3DScene, blenderDuration } from './Blender3DScene';
import { BrandVideo } from './brand/BrandVideo';
import { RealVideo } from './real/RealVideo';
import { WitnessVideo, WITNESS_FPS, witnessFrames } from './witness/WitnessVideo';
import { FORMATS } from './layout';

export const FPS = 30;

// Composition ids by format; the server picks one from design.format.
export const COMPOSITIONS = { dikey: 'EduVideoVertical', yatay: 'EduVideoHorizontal', kare: 'EduVideoSquare' };

const defaultProps = {
  title: 'Örnek',
  audience: 'Herkes',
  design: { style: 'sade' },
  plan: { mood: 'merak uyandıran', palette: ['#5b8fd6', '#ffd166', '#f4f1ff', '#2c3e70'], characters: ['öğretmen', 'çocuk'], background: 'gokyuzu' },
  scenes: [
    { seconds: 5, text: 'Hiç düşündünüz mü, gökyüzü neden hep mavi görünür?', motion: 'zoom-in', pose: 'talk' },
    { seconds: 5, text: 'Güneş ışığı havaya çarptığında mavi renk her yöne saçılır.', motion: 'pan-left', pose: 'gesture' },
  ],
  audio: null,
  timing: null,
};

// Length comes from the timing (scenes-timing.json) when present, otherwise from the scene lengths.
const calculateMetadata = ({ props }) => ({
  durationInFrames: Math.max(1, props.timing && props.timing.totalFrames
    ? props.timing.totalFrames
    : props.scenes.reduce((s, sc) => s + Math.round(sc.seconds * FPS), 0)),
});

export const Root = () => (
  <>
    <Composition id={COMPOSITIONS.dikey} component={EduVideo} width={FORMATS.dikey.width} height={FORMATS.dikey.height}
      fps={FPS} durationInFrames={FPS * 10} defaultProps={defaultProps} calculateMetadata={calculateMetadata} />
    <Composition id={COMPOSITIONS.yatay} component={EduVideo} width={FORMATS.yatay.width} height={FORMATS.yatay.height}
      fps={FPS} durationInFrames={FPS * 10} defaultProps={defaultProps} calculateMetadata={calculateMetadata} />
    <Composition id={COMPOSITIONS.kare} component={EduVideo} width={FORMATS.kare.width} height={FORMATS.kare.height}
      fps={FPS} durationInFrames={FPS * 10} defaultProps={defaultProps} calculateMetadata={calculateMetadata} />
    {/* 3D shots rendered by Blender (server/blender); size and length come from the props */}
    <Composition id="Blender3DScene" component={Blender3DScene} width={1920} height={1080} fps={FPS} durationInFrames={FPS * 5}
      defaultProps={{ shots: [], captions: [], width: 1920, height: 1080 }}
      calculateMetadata={({ props }) => ({
        durationInFrames: blenderDuration(props),
        width: props.width || 1920,
        height: props.height || 1080,
        fps: props.fps || FPS,
      })} />
    {/* Marka Stüdyosu: site tanıtım videosu (src/brandVideo.js) */}
    <Composition id="BrandVideo" component={BrandVideo} width={1080} height={1920} fps={FPS} durationInFrames={FPS * 5}
      defaultProps={{ site: { host: 'ornek.com', ad: 'Örnek', renk: { ana: '#2f5bea', koyu: false }, logo: null, sayfalar: [] }, cekimler: [{ tip: 'kanca', metin: '', baslik: 'Örnek' }], shots: [{ from: 0, to: 5, words: [] }], base: '', ses: null, format: 'dikey', frames: FPS * 5 }}
      calculateMetadata={({ props }) => ({ durationInFrames: props.frames, width: FORMATS[props.format].width, height: FORMATS[props.format].height })} />
    {/* Gerçekçi Video: gerçek çekimler ve ışın izlemeli 3B sahneler (src/realVideo.js) */}
    <Composition id="RealVideo" component={RealVideo} width={1080} height={1920} fps={FPS} durationInFrames={FPS * 5}
      defaultProps={{ cekimler: [{ metin: '', yazi: 'Örnek' }], klipler: [], shots: [{ from: 0, to: 5, words: [] }], ton: 'umut', base: '', ses: null, format: 'dikey', frames: FPS * 5 }}
      calculateMetadata={({ props }) => ({ durationInFrames: props.frames, width: FORMATS[props.format].width, height: FORMATS[props.format].height })} />
    {/* Tarih Tanığı: ekran kartında üretilen tarih sahneleri (src/witnessVideo.js) */}
    <Composition id="WitnessVideo" component={WitnessVideo} width={1080} height={1920} fps={WITNESS_FPS} durationInFrames={WITNESS_FPS * 6}
      defaultProps={{ sahneler: [{ yer: 'Göbeklitepe', alt: 'MÖ 9500 civarı', dosya: '', sure: 6 }], dil: 'tr', format: 'dikey', base: '', ses: null }}
      calculateMetadata={({ props }) => ({ durationInFrames: witnessFrames(props.sahneler), width: FORMATS[props.format].width, height: FORMATS[props.format].height })} />
  </>
);
