import React from 'react';
import { AbsoluteFill, useCurrentFrame, useVideoConfig } from 'remotion';

// Vinyet: kenarları karartan radyal gradyan
export const Vignette = ({ intensity, color }) => {
  if (intensity <= 0) return null;
  return (
    <AbsoluteFill
      style={{
        pointerEvents: 'none',
        background: `radial-gradient(ellipse at center, transparent 45%, ${color} 130%)`,
        opacity: Math.min(1, intensity * 1.25),
      }}
    />
  );
};

// Film greni: SVG feTurbulence ile üretilen gürültü. Filtre her karede yeniden hesaplanmaz:
// 4 farklı tohumla (seed) 4 karo bir kez tanımlanır, her 2 karede karo ve konumu değişir (titreme).
// Karo küçük (256 px) üretilip ekrana döşenir; bu sayede render hızlı kalır.
const GRAIN_TILE = 256;
const GRAIN_SEEDS = [3, 17, 41, 73];

export const GrainDefs = () => (
  <svg width="0" height="0" style={{ position: 'absolute' }}>
    <defs>
      {GRAIN_SEEDS.map((seed) => (
        <filter key={seed} id={`grain-${seed}`} x="0" y="0" width="100%" height="100%" filterUnits="userSpaceOnUse">
          <feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves="2" seed={seed} stitchTiles="stitch" />
          <feColorMatrix type="saturate" values="0" />
        </filter>
      ))}
    </defs>
  </svg>
);

export const Grain = ({ intensity }) => {
  const frame = useCurrentFrame();
  const { width, height } = useVideoConfig();
  if (intensity <= 0) return null;
  const step = Math.floor(frame / 2);
  const seed = GRAIN_SEEDS[step % GRAIN_SEEDS.length];
  const ox = -((step * 73) % GRAIN_TILE);
  const oy = -((step * 41) % GRAIN_TILE);
  return (
    <AbsoluteFill style={{ pointerEvents: 'none', opacity: intensity * 0.32, mixBlendMode: 'overlay', overflow: 'hidden' }}>
      <svg width={width + GRAIN_TILE} height={height + GRAIN_TILE} style={{ position: 'absolute', left: ox, top: oy }}>
        <defs>
          <pattern id={`grain-tile-${seed}`} width={GRAIN_TILE} height={GRAIN_TILE} patternUnits="userSpaceOnUse">
            <rect width={GRAIN_TILE} height={GRAIN_TILE} filter={`url(#grain-${seed})`} />
          </pattern>
        </defs>
        <rect width="100%" height="100%" fill={`url(#grain-tile-${seed})`} />
      </svg>
    </AbsoluteFill>
  );
};

// Piksel / halftone efekti: CSS desenli overlay (nokta deseni + ince tarama çizgileri)
export const PixelOverlay = ({ intensity, color }) => {
  const { width } = useVideoConfig();
  if (intensity <= 0) return null;
  const cell = Math.max(4, Math.round(width / 270));
  return (
    <AbsoluteFill
      style={{
        pointerEvents: 'none',
        opacity: intensity * 0.3,
        backgroundImage: `radial-gradient(circle at center, ${color} ${cell * 0.22}px, transparent ${cell * 0.24}px), linear-gradient(${color} 0 ${cell * 0.5}px, transparent ${cell * 0.5}px)`,
        backgroundSize: `${cell}px ${cell}px, ${cell}px ${cell * 2}px`,
      }}
    />
  );
};

// Sinematik ışık: konuya (arka plan motifine) göre konum ve sıcaklık, renk planın vurgu renginden.
// Yavaşça nefes alır; sahne geçişlerinde sıfırlanmaz.
const LIGHTS = {
  uzay: { x: 50, y: 18, warm: false, strength: 0.55 },
  deniz: { x: 30, y: 0, warm: false, strength: 0.6 },
  laboratuvar: { x: 80, y: 10, warm: false, strength: 0.45 },
  sinif: { x: 85, y: 15, warm: true, strength: 0.4 },
  'ic-mekan': { x: 20, y: 15, warm: true, strength: 0.5 },
  sehir: { x: 50, y: 12, warm: true, strength: 0.45 },
  doga: { x: 78, y: 10, warm: true, strength: 0.6 },
  antik: { x: 30, y: 15, warm: true, strength: 0.55 },
  gokyuzu: { x: 75, y: 10, warm: true, strength: 0.55 },
};
export function lightFor(motif) {
  return LIGHTS[motif] || LIGHTS.gokyuzu;
}
export const Light = ({ motif, palette }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const l = lightFor(motif);
  const breathe = 0.85 + 0.15 * Math.sin((frame / fps) * 0.6);
  const color = l.warm ? palette.nature.sun : palette.accent;
  return (
    <AbsoluteFill style={{ pointerEvents: 'none', mixBlendMode: 'screen', opacity: l.strength * breathe,
      background: `radial-gradient(circle at ${l.x}% ${l.y}%, ${color}aa 0%, ${color}33 28%, transparent 60%)` }} />
  );
};

// Zemin: videonun en alt katmanı, stil profilinin palette_base rengiyle dolu. Mekân SVG'si bunun üstünde çizilir;
// SVG'nin kendi arka planı değiştirilmez, yalnızca üst katmanlarda kalan boşluklarda zemin görünür.
export const BaseLayer = ({ color }) => <AbsoluteFill data-layer="base" style={{ backgroundColor: color }} />;

// Ton (pozlama) katmanı: mekânın ve karakterlerin üstünde, vinyetin altında; kareyi zemin rengine doğru karıştırır.
// Oran render öncesi ölçülerek bulunur (profilin lum_mean hedefi); 0 ise katman yok.
export const ToneLayer = ({ color, amount }) => (amount > 0 ? <AbsoluteFill data-layer="tone" style={{ pointerEvents: 'none', backgroundColor: color, opacity: amount }} /> : null);

// Tüm atmosfer katmanları (mekânın üstünde); yoğunluk 0 ise ilgili katman kapalıdır.
// Sıra: piksel deseni (mekânın dokusu) → vinyet → grain; altyazı bunların üstünde (EduVideo).
export const Atmosphere = ({ design }) => {
  const p = design.theme.palette;
  return (
    <>
      {design.grain > 0 ? <GrainDefs /> : null}
      <PixelOverlay intensity={design.pixel} color={p.black} />
      <Vignette intensity={design.vignette} color={p.black} />
      <Grain intensity={design.grain} />
    </>
  );
};
