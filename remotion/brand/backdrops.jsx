// Görünümlerin zeminleri. Hepsi kare numarasından hesaplanır.
import React from 'react';
import { AbsoluteFill, useCurrentFrame, useVideoConfig } from 'remotion';
import { alpha, useBrand, useStep } from './kit';
import { Beams, Shapes, rnd } from './motion';

function Vivid() {
  const f = useCurrentFrame(), { width: W, height: H } = useVideoConfig(), { c } = useBrand(), R = Math.max(W, H), blob = (x, y, r, col, a, k) => <div style={{ position: 'absolute', left: x * W - r + Math.sin(f / 95 + k) * 70, top: y * H - r + Math.cos(f / 120 + k * 2) * 60, width: r * 2, height: r * 2, borderRadius: '50%', background: `radial-gradient(circle, ${alpha(col, a)} 0%, ${alpha(col, a * 0.45)} 38%, ${alpha(col, 0)} 70%)` }} />;
  return (
    <AbsoluteFill style={{ background: c.bg, overflow: 'hidden' }}>
      {blob(0.12, 0.1, R * 0.42, c.brand, c.dark ? 0.42 : 0.26, 0)}{blob(0.95, 0.52, R * 0.36, c.ikinci, c.dark ? 0.26 : 0.2, 2)}{blob(0.25, 1.0, R * 0.4, c.brand, c.dark ? 0.3 : 0.17, 4)}
      <div style={{ position: 'absolute', inset: -80, backgroundImage: `radial-gradient(${c.dark ? 'rgba(255,255,255,.13)' : 'rgba(20,30,60,.12)'} 1.6px, transparent 1.7px)`, backgroundSize: '44px 44px', transform: `translateY(${-(f * 0.35) % 44}px)`, maskImage: 'radial-gradient(ellipse at 50% 45%, transparent 25%, #000 95%)' }} />
      <Beams c={c} /><Shapes c={c} />
    </AbsoluteFill>
  );
}
// Sade: düz kâğıt; köşede yavaşça gezen tek büyük daire
function Calm() {
  const f = useCurrentFrame(), { width: W, height: H } = useVideoConfig(), { c, i = 0 } = useBrand(), r = Math.min(W, H) * 0.62, left = i % 2;
  return <AbsoluteFill style={{ background: c.bg, overflow: 'hidden' }}><div style={{ position: 'absolute', width: r * 2, height: r * 2, borderRadius: '50%', left: (left ? -0.95 : W / r - 1.05) * r + Math.sin(f / 90) * 24, top: H - r * 1.05 + Math.cos(f / 110) * 20, background: alpha(c.brand, c.dark ? 0.16 : 0.075) }} /></AbsoluteFill>;
}
// Sinematik: karanlıkta yukarıdan vuran ışık, uçuşan toz, kenarlarda kararma
function Dark() {
  const f = useCurrentFrame(), { width: W, height: H } = useVideoConfig(), { c, i = 0, u } = useBrand(), x = [30, 68, 50, 76, 24][i % 5] + Math.sin(f / 120) * 5;
  return (
    <AbsoluteFill style={{ background: c.bg, overflow: 'hidden' }}>
      <AbsoluteFill style={{ background: `radial-gradient(ellipse 85% 62% at ${x}% 24%, ${alpha(c.brand, 0.34)}, ${alpha(c.brand, 0.1)} 45%, transparent 75%)` }} />
      <AbsoluteFill style={{ background: `radial-gradient(ellipse 70% 30% at ${100 - x}% 104%, ${alpha(c.ikinci, 0.26)}, transparent 75%)` }} />
      <AbsoluteFill style={{ opacity: 0.55, background: `conic-gradient(from ${168 + 5 * Math.sin(f / 100)}deg at ${x}% -8%, transparent 0deg, ${alpha(c.brand, 0.22)} 9deg, ${alpha(c.brand, 0.3)} 14deg, transparent 27deg)`, maskImage: 'linear-gradient(#000, transparent 82%)' }} />
      {Array.from({ length: 34 }, (_, k) => { const deep = rnd(k + 50 + i * 9), s = (2 + 7 * deep ** 3) * u, y = (rnd(k + 90) * H + f * (-0.25 - 0.8 * deep) * u) % H; return <div key={k} style={{ position: 'absolute', left: rnd(k + i * 13) * W + Math.sin(f / 70 + k) * 22 * u, top: y < 0 ? y + H : y, width: s, height: s, borderRadius: '50%', background: k % 4 ? '#fff' : c.ana, opacity: 0.12 + 0.35 * deep * (0.6 + 0.4 * Math.sin(f / 26 + k * 2)), filter: s > 5 * u ? `blur(${1.6 * u}px)` : undefined }} />; })}
      <AbsoluteFill style={{ background: 'radial-gradient(ellipse at 50% 46%, transparent 45%, rgba(0,0,0,.62) 105%)' }} />
    </AbsoluteFill>
  );
}
// Afiş: düz renk, köşeden giren kesme kâğıt parçaları ve baskı noktaları
const jag = (n, seed, amp) => Array.from({ length: n + 1 }, (_, k) => `${(k * 100) / n}% ${rnd(k + seed) * amp}%`);
function Poster() {
  const f = useStep(), { width: W, height: H } = useVideoConfig(), { c, i = 0, u } = useBrand(), S = Math.min(W, H), tall = H > W, d = S * (tall ? 0.4 : 0.38), wob = (Math.floor(f / 9) % 2 ? 0.5 : -0.5), right = i % 2, second = c.bg === c.brand ? c.ikinci : c.brand, tone = c.dark ? 'rgba(255,255,255,.17)' : 'rgba(0,0,0,.17)';
  return (
    <AbsoluteFill style={{ background: c.bg, overflow: 'hidden' }}>
      <div style={{ position: 'absolute', width: S * 0.9, height: S * 0.9, [right ? 'right' : 'left']: -S * 0.32, top: -S * 0.3, backgroundImage: `radial-gradient(${tone} 34%, transparent 36%)`, backgroundSize: `${24 * u}px ${24 * u}px`, maskImage: 'radial-gradient(circle, #000 25%, transparent 68%)' }} />
      <div style={{ position: 'absolute', width: d, height: d, borderRadius: '50%', [right ? 'left' : 'right']: -d * (tall ? 0.42 : 0.5), bottom: H * (tall ? 0.05 : -0.03), background: second, transform: `rotate(${wob * 4}deg)` }} />
      <div style={{ position: 'absolute', left: '-4%', width: '108%', height: H * (tall ? 0.17 : 0.135), bottom: -H * 0.012, background: c.dark ? c.brand : c.bg === c.brand ? '#17130f' : c.ikinci, clipPath: `polygon(${jag(26, i * 7 + 3, 22).join(', ')}, 100% 100%, 0 100%)`, transform: `rotate(${(right ? -1.4 : 1.4) + wob * 0.3}deg)` }} />
    </AbsoluteFill>
  );
}
const VIEW = { enerjik: Vivid, sade: Calm, sinematik: Dark, afis: Poster };
export function Backdrop() { const V = VIEW[useBrand().tarz]; return <V />; }
