// Tarih Tanığı: 6-7 saniyelik sahneler sert kesmeyle art arda; her sahnenin başında yer adı ve yıl. Ses hazır karışımdır.
// props: { sahneler: [{ yer, alt, dosya, sure, yaklas, yakin }], dil, format, not, base, ses }   not: köşede duran kısa açıklama (temsilî anlatım)
import React from 'react';
import { AbsoluteFill, Audio, OffthreadVideo, Sequence, continueRender, delayRender, interpolate, staticFile, useCurrentFrame, useVideoConfig } from 'remotion';

export const WITNESS_FPS = 24;
const ramp = (f, a, b, x, y) => interpolate(f, [a, b], [x, y], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
let fonts = false;
function ensureFonts() { if (fonts || typeof document === 'undefined') return; fonts = true; const h = delayRender('Yazı tipi'); new FontFace('TanikYazi', `url(${staticFile('fonts/DejaVuSans-Bold.ttf')})`).load().then((x) => document.fonts.add(x)).catch((e) => console.error('Yazı tipi yüklenemedi', e)).finally(() => continueRender(h)); }
export const cuts = (sahneler) => { let at = 0; return sahneler.map((s) => { const from = at, D = Math.max(1, Math.round(s.sure * WITNESS_FPS)); at += D; return { from, D }; }); };
export const witnessFrames = (sahneler) => { const L = cuts(sahneler); return L.length ? L[L.length - 1].from + L[L.length - 1].D : 1; };

// Örnekteki yazı: 0,5. saniyede belirir, 3. saniyede söner; ekranın %63'ünde ortalı; yakın çekimde yüzü örtmesin diye göğüs hizasında
function Place({ yer, alt, dil, yakin }) {
  const f = useCurrentFrame() / WITNESS_FPS, { width: W, height: H } = useVideoConfig(), tall = H > W, u = Math.min(W, H) / 720, text = yer.toLocaleUpperCase(dil), size = Math.min(tall ? 33 : 38, (W * 0.88) / u / Math.max(1, text.length) / 0.78) * u, o = Math.min(ramp(f, 0.4, 0.75, 0, 1), ramp(f, 2.7, 3.1, 1, 0));
  return <div style={{ position: 'absolute', left: W * 0.05, right: W * 0.05, top: H * (yakin ? 0.77 : tall ? 0.617 : 0.7), textAlign: 'center', opacity: o, fontFamily: 'TanikYazi, sans-serif', color: '#fff', textShadow: `0 ${2 * u}px ${5 * u}px rgba(0,0,0,.9), 0 0 ${14 * u}px rgba(0,0,0,.7)` }}><div style={{ position: 'absolute', inset: `${-46 * u}px 0`, background: 'radial-gradient(ellipse 50% 50% at 50% 50%, rgba(0,0,0,.42), rgba(0,0,0,0))' }} /><div style={{ position: 'relative' }}><div style={{ fontSize: size, lineHeight: 1.2 }}>{text}</div>{alt && <div style={{ fontSize: 22 * u, lineHeight: 1.7 }}>{alt}</div>}</div></div>;
}
// Hareket modelinin kamerası her zaman yaklaşmıyor: 0,7 saniye bekleyip yumuşakça içeri giren çerçeve (yaklas: 0.1 = %10)
function Shot({ src, yaklas = 0, D }) {
  const u = ramp(useCurrentFrame(), 0.7 * WITNESS_FPS, D, 0, 1), k = 1 + yaklas * u * u * (3 - 2 * u);
  return <OffthreadVideo muted src={src} style={{ width: '100%', height: '100%', objectFit: 'cover', transform: `scale(${k})`, transformOrigin: '50% 42%' }} />;
}
const Note = ({ text }) => { const { width: W, height: H } = useVideoConfig(), u = Math.min(W, H) / 720; return <div style={{ position: 'absolute', left: 0, right: 0, top: H * 0.07, textAlign: 'center', fontFamily: 'TanikYazi, sans-serif', fontSize: 15 * u, color: 'rgba(255,255,255,.72)', textShadow: `0 ${u}px ${4 * u}px rgba(0,0,0,.85)` }}>{text}</div>; };
export function WitnessVideo({ sahneler, dil, not, base, ses }) {
  ensureFonts(); const f = useCurrentFrame(), { durationInFrames: N } = useVideoConfig(), L = cuts(sahneler);
  return (
    <AbsoluteFill style={{ background: '#000' }}>
      {sahneler.map((s, i) => <Sequence key={i} from={L[i].from} durationInFrames={L[i].D}>{s.dosya && <Shot src={`${base}/${s.dosya}`} yaklas={s.yaklas} D={L[i].D} />}<Place yer={s.yer} alt={s.alt} dil={dil} yakin={s.yakin} /></Sequence>)}
      {not && <Note text={not} />}
      <AbsoluteFill style={{ background: '#000', opacity: ramp(f, N - 12, N - 1, 0, 1) }} />{ses && <Audio src={ses} />}
    </AbsoluteFill>
  );
}
