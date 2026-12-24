// Gerçekçi Video: gerçek çekimler (ve ışın izlemeli 3B sahneler) tek film gibi görünsün diye ortak renk, grenle birleştirilir.
// props: { cekimler: [{metin, yazi, oynama?, isaret?}], klipler: [{dosya, sure, lum, sat, uc?, uretim?}], shots, ton, base, ses, altyazi, dil }
import React from 'react';
import { AbsoluteFill, Audio, Easing, OffthreadVideo, Sequence, continueRender, delayRender, interpolate, staticFile, useCurrentFrame, useVideoConfig } from 'remotion';
import { captionGroups } from '../brand/BrandVideo';
import { editLook, frameOf, rateOf, ruler } from './look';
import { ClipMark, Ruler } from './Marks';

const FPS = 30, OUT = Easing.bezier(0.16, 1, 0.3, 1), FONT = 'GercekYazi, sans-serif';
const lerp = (f, a, b, x, y, easing = OUT) => interpolate(f, [a, b], [x, y], { easing, extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }), clamp = (v, a, b) => Math.min(b, Math.max(a, v));
let fonts = false;
function ensureFonts() { if (fonts || typeof document === 'undefined') return; fonts = true; const h = delayRender('Yazı tipi'); new FontFace('GercekYazi', `url(${staticFile('fonts/Jost.ttf')})`, { weight: '100 900' }).load().then((x) => document.fonts.add(x)).catch((e) => console.error('Yazı tipi yüklenemedi', e)).finally(() => continueRender(h)); }

// Tona göre ortak renk: hedef parlaklık, doygunluk, gölge ve ışık rengi
const LOOK = { umut: { lum: 0.46, sat: 1.04, con: 1.05, shade: '#0d2a33', light: '#ffce94', o: 0.2 }, sakin: { lum: 0.43, sat: 0.94, con: 1.03, shade: '#12283a', light: '#f3dcc0', o: 0.17 }, gerilim: { lum: 0.33, sat: 0.8, con: 1.12, shade: '#041d24', light: '#bcd4cf', o: 0.3 } };
const gradeOf = (k, L) => `brightness(${clamp(Math.sqrt(L.lum / Math.max(0.05, k.lum)), 0.82, 1.22).toFixed(3)}) contrast(${L.con}) saturate(${(L.sat * clamp(Math.sqrt(0.38 / Math.max(0.05, k.sat)), 0.85, 1.12)).toFixed(3)})`;

let noise = null; // film greni: bir kez üretilen karo, her karede başka yere kayar
function grain() { if (noise) return noise; const c = document.createElement('canvas'); c.width = c.height = 256; const x = c.getContext('2d'), d = x.createImageData(256, 256); let s = 9; for (let i = 0; i < d.data.length; i += 4) { s = (s * 1664525 + 1013904223) >>> 0; d.data[i] = d.data[i + 1] = d.data[i + 2] = s >>> 24; d.data[i + 3] = 255; } x.putImageData(d, 0, 0); noise = c.toDataURL(); return noise; }

// Eski film: hafif titreme, ışık oynaması ve gezen çizikler
function OldFilm() {
  const f = useCurrentFrame(), { width: W, height: H } = useVideoConfig(), r = (n) => { const x = Math.sin((Math.floor(f / 2) + 1) * n) * 43758.5; return x - Math.floor(x); };
  return <AbsoluteFill><AbsoluteFill style={{ background: '#000', opacity: 0.03 + r(12.9) * 0.07 }} />{[0, 1].map((n) => r(31.7 + n * 7) > 0.55 && <div key={n} style={{ position: 'absolute', left: r(5.3 + n) * W, top: 0, width: 1.5, height: H, background: 'rgba(255,240,215,.34)' }} />)}</AbsoluteFill>;
}
function Clip({ k, src, D, i, L, ortam, oynama, isaret }) {
  const f = useCurrentFrame(), u = f / Math.max(1, D), rate = rateOf(k.sure, D / FPS, oynama?.hiz), E = editLook(oynama?.renk), z = k.uc || k.uretim ? 1 : i % 2 ? 1.07 - 0.05 * u : 1.02 + 0.05 * u; // hafif yaklaşma ya da uzaklaşma; 3B ve hareketli üretilen sahnelerin kendi kamera hareketi vardır
  const vol = ortam && k.ses && !k.uc ? clamp(ortam / k.ses, 0.02, 3) : 0; // çekimin kendi sesi: her klip aynı düzeye getirilir, kesmelerde yumuşak girip çıkar
  const { scale, ox, oy } = frameOf(oynama, z), shake = E.film ? Math.sin(f * 1.7) * 1.6 : 0;
  return <AbsoluteFill style={{ overflow: 'hidden', background: '#000' }}><AbsoluteFill style={{ transform: `translateY(${shake}px) scale(${E.film ? scale * 1.01 : scale})`, transformOrigin: `${ox * 100}% ${oy * 100}%` }}><OffthreadVideo muted={!vol} volume={(q) => vol * clamp(Math.min(q / 8, (D - q) / 8), 0, 1)} src={src} playbackRate={rate} style={{ width: '100%', height: '100%', objectFit: 'cover', filter: `${gradeOf(k, L)} ${E.filter}` }} />{isaret && isaret.tur !== 'olcu' && <ClipMark m={isaret} D={D} />}</AbsoluteFill>{E.tint && <AbsoluteFill style={{ background: E.tint[0], opacity: E.tint[1], mixBlendMode: 'soft-light' }} />}{E.film && <OldFilm />}</AbsoluteFill>;
}
function Title({ text, D, first }) {
  const f = useCurrentFrame(), { width: W, height: H } = useVideoConfig(), tall = H > W, u = Math.min(W, H) / 1080, out = lerp(f, D - 9, D, 1, 0, Easing.linear), size = (first ? (tall ? 118 : 128) : tall ? 70 : 66) * u * (text.length > 24 ? 0.8 : 1), words = text.split(' ');
  const body = words.map((w, i) => { const s = 4 + i * 3; return <span key={i} style={{ display: 'inline-block', marginRight: '0.26em', opacity: lerp(f, s, s + 16, 0, 1), transform: `translateY(${lerp(f, s, s + 22, 0.35, 0)}em)`, filter: `blur(${lerp(f, s, s + 14, 8, 0)}px)` }}>{w}</span>; });
  if (first) return <AbsoluteFill style={{ opacity: out, justifyContent: 'center', alignItems: 'center', background: 'radial-gradient(ellipse at center, rgba(0,0,0,.42) 0%, rgba(0,0,0,0) 72%)' }}><div style={{ maxWidth: W * 0.86, textAlign: 'center', fontFamily: FONT, fontWeight: 600, fontSize: size, lineHeight: 1.06, letterSpacing: '-0.015em', color: '#fff', textShadow: '0 4px 40px rgba(0,0,0,.55)', transform: `scale(${lerp(f, 0, D, 1, 1.05, Easing.linear)})` }}>{body}</div></AbsoluteFill>;
  return <div style={{ position: 'absolute', left: W * 0.075, right: W * 0.075, top: H * (tall ? 0.6 : 0.66), opacity: out, fontFamily: FONT, fontWeight: 600, fontSize: size, lineHeight: 1.1, color: '#fff', textShadow: '0 2px 26px rgba(0,0,0,.75)' }}><div style={{ width: lerp(f, 2, 20, 0, 96) * u, height: 5 * u, background: '#fff', marginBottom: 18 * u }} />{body}</div>;
}
function Captions({ shots }) {
  const t = useCurrentFrame() / FPS, { width: W, height: H } = useVideoConfig(), tall = H > W, u = Math.min(W, H) / 1080, groups = React.useMemo(() => captionGroups(shots), [shots]), g = groups.find((x) => t >= x.start - 0.06 && t < x.to); if (!g) return null;
  return <div style={{ position: 'absolute', left: W * 0.07, right: W * 0.07, top: H * (tall ? 0.765 : 0.86), textAlign: 'center', fontFamily: FONT, fontWeight: 600, fontSize: (tall ? 52 : 44) * u, lineHeight: 1.25, color: '#fff', textShadow: '0 0 4px rgba(0,0,0,.95), 0 2px 18px rgba(0,0,0,.9)', opacity: lerp(t, g.start - 0.06, g.start + 0.08, 0, 1, Easing.linear) }}>{g.w.map((w, i) => <span key={i} style={{ opacity: t >= w.start - 0.05 ? 1 : 0.55 }}>{w.text}{i < g.w.length - 1 ? ' ' : ''}</span>)}</div>;
}

export function RealVideo({ cekimler, klipler, shots, ton, base, ses, altyazi, ortam = 0, dil = 'tr' }) {
  ensureFonts(); const { durationInFrames: N, width: W, height: H } = useVideoConfig(), f = useCurrentFrame(), L = LOOK[ton] || LOOK.umut;
  return (
    <AbsoluteFill style={{ background: '#000' }}>
      {cekimler.map((c, i) => { const from = Math.round(shots[i].from * FPS), D = (i === cekimler.length - 1 ? N : Math.round(shots[i + 1].from * FPS)) - from; return <Sequence key={i} from={from} durationInFrames={D}>{klipler[i] && <Clip k={klipler[i]} src={`${base}/${klipler[i].dosya}`} D={D} i={i} L={L} ortam={ortam} oynama={c.oynama} isaret={c.isaret} />}</Sequence>; })}
      <AbsoluteFill style={{ background: L.shade, mixBlendMode: 'lighten', opacity: L.o }} /><AbsoluteFill style={{ background: L.light, mixBlendMode: 'soft-light', opacity: L.o }} />
      <AbsoluteFill style={{ background: 'radial-gradient(ellipse at center, rgba(0,0,0,0) 52%, rgba(0,0,0,.36) 100%)' }} /><AbsoluteFill style={{ background: 'linear-gradient(0deg, rgba(0,0,0,.5) 0%, rgba(0,0,0,0) 38%)' }} />
      <AbsoluteFill style={{ backgroundImage: `url(${grain()})`, backgroundPosition: `${(f * 97) % 256}px ${(f * 61) % 256}px`, backgroundSize: Math.min(W, H) / 4, mixBlendMode: 'overlay', opacity: 0.055 }} />
      {cekimler.map((c, i) => { if (!c.yazi) return null; const from = Math.round(shots[i].from * FPS), D = Math.round(shots[i].to * FPS) - from; return <Sequence key={`y${i}`} from={from} durationInFrames={D}><Title text={c.yazi} D={D} first={!i} /></Sequence>; })}
      {cekimler.map((c, i) => { const r = ruler(cekimler, i); if (!r) return null; const from = Math.round(shots[i].from * FPS), D = (i === cekimler.length - 1 ? N : Math.round(shots[i + 1].from * FPS)) - from; return <Sequence key={`o${i}`} from={from} durationInFrames={D}><Ruler r={r} D={D} dil={dil} font={FONT} /></Sequence>; })}
      {altyazi !== false && <Captions shots={shots} />}
      <AbsoluteFill style={{ background: '#000', opacity: Math.max(lerp(f, 0, 12, 1, 0, Easing.linear), lerp(f, N - 24, N - 2, 0, 1, Easing.linear)) }} />{ses && <Audio src={ses} />}
    </AbsoluteFill>
  );
}
