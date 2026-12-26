// Marka videosunun hareket katmanı: sahne geçişleri, parçacık patlamaları, arka plan şekilleri ve akan dev marka adı.
// Bütün hareketler kare numarasından hesaplanır; aynı video her çizimde aynı çıkar.
import React from 'react';
import { AbsoluteFill, Easing, interpolate, useCurrentFrame, useVideoConfig } from 'remotion';
import { alpha } from '../theme';

const INOUT = Easing.bezier(0.65, 0, 0.35, 1), OUT = Easing.bezier(0.16, 1, 0.3, 1);
const go = (f, a, b, easing = INOUT) => interpolate(f, [a, b], [0, 1], { easing, extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
export const rnd = (i) => { const x = Math.sin(i * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };

// Geçişler: "savur" kamerayı yana savurur (Stage içinde); ötekiler ekranı COVER karesinde tam kapatan renkli katmanlardır, kesme arkalarında kalır.
export const COVER = 12, WIPE_LEN = 30;
// "sayfa" da örtüsüzdür: Stage yumuşakça değiştirir. covers: görünümün geçişleri (looks.js)
const PLAIN = ['savur', 'sayfa'];
export const covered = (kind) => !!kind && !PLAIN.includes(kind);
export const transitionOf = (i, seed, tip, tarz, covers) => { if (i < 1) return null; if (tarz !== 'enerjik') return covers[(i + seed) % covers.length]; return tip === 'acilis' ? null : i % 2 ? covers[((i - 1) / 2 + seed) % covers.length] : 'savur'; };

export function Wipe({ kind, colors, shade }) { // colors: üst üste gelen üç renk; shade: marka renginin biraz koyusu, şerit ve karelerin ikinci tonu
  const f = useCurrentFrame(), { width: W, height: H } = useVideoConfig(), tall = H > W;
  if (kind === 'karart') return <AbsoluteFill style={{ background: '#000', opacity: Math.max(0, go(f, 0, 10) - go(f, 14, 28)) }} />;
  if (kind === 'isik') { const a = Math.max(0, go(f, 2, 11) - go(f, 14, 28)), x = -40 + 180 * go(f, 0, 28, Easing.linear); return <AbsoluteFill style={{ overflow: 'hidden' }}><AbsoluteFill style={{ background: '#000', opacity: a }} /><div style={{ position: 'absolute', top: '-20%', bottom: '-20%', left: `${x - 30}%`, width: '60%', background: `linear-gradient(90deg, transparent, ${alpha(colors[1], 0.55)} 35%, rgba(255,255,255,.85) 50%, ${alpha(colors[1], 0.55)} 65%, transparent)`, filter: 'blur(40px)', transform: 'rotate(14deg)', opacity: Math.sin(Math.PI * Math.min(1, f / 28)) }} /></AbsoluteFill>; }
  if (kind === 'yirtik') { const q = Math.floor(f / 2) * 2, teeth = (seed, side) => Array.from({ length: 23 }, (_, k) => `${side ? 100 - rnd(k + seed) * 3.2 : rnd(k + seed) * 3.2}% ${side ? (k * 100) / 22 : 100 - (k * 100) / 22}%`).join(', '); return <AbsoluteFill style={{ overflow: 'hidden' }}>{['#fffaf0', colors[1]].map((c, j) => { const x = -118 + 118 * go(f === q ? f : q, j * 2, 9 + j * 1.5) + 122 * go(q, 16 - j * 1, 28 - j * 2); return <div key={j} style={{ position: 'absolute', top: '-4%', height: '108%', left: '-8%', width: '116%', background: c, clipPath: `polygon(${teeth(j * 31 + 5, true)}, ${teeth(j * 17 + 60, false)})`, transform: `translateX(${x}%) rotate(${j ? 0.6 : -0.6}deg)` }} />; })}</AbsoluteFill>; }
  if (kind === 'blok') { const q = Math.floor(f / 2) * 2, n = 3; return <AbsoluteFill style={{ overflow: 'hidden' }}>{Array.from({ length: n }, (_, i) => { const d = i % 2 ? 1 : -1, x = d * 102 * (1 - go(q, i * 1.5, 7 + i * 1.5)) - d * 104 * go(q, 16 + i * 1.5, 25 + i * 1.5), side = { position: 'absolute', background: [colors[1], '#17130f', colors[0]][i] }; return tall ? <div key={i} style={{ ...side, left: 0, width: '100%', top: `${(i * 100) / n}%`, height: `${100 / n + 0.2}%`, transform: `translateX(${x}%)` }} /> : <div key={i} style={{ ...side, top: 0, height: '100%', left: `${(i * 100) / n}%`, width: `${100 / n + 0.2}%`, transform: `translateY(${x}%)` }} />; })}</AbsoluteFill>; }
  if (kind === 'capraz') return <AbsoluteFill style={{ overflow: 'hidden' }}>{colors.map((c, j) => { const x = -170 + 170 * go(f, j * 1.5, 8 + j * 1.5) + 170 * go(f, 18 - j * 2, 28 - j * 2); return <div key={j} style={{ position: 'absolute', top: -H * 0.1, left: -W * 0.35, width: W * 1.7, height: H * 1.2, background: c, transform: `translateX(${x}%) skewX(${tall ? -9 : -16}deg)` }} />; })}</AbsoluteFill>;
  if (kind === 'serit') { const n = 6; return <AbsoluteFill>{Array.from({ length: n }, (_, i) => { const a = go(f, i * 0.8, 7.5 + i * 0.8), b = go(f, 15 + i * 0.9, 24 + i * 0.9), s = Math.max(0, a - b), pos = tall ? { left: 0, width: '100%', top: `${(i * 100) / n}%`, height: `${100 / n + 0.2}%` } : { top: 0, height: '100%', left: `${(i * 100) / n}%`, width: `${100 / n + 0.2}%` }; return <div key={i} style={{ position: 'absolute', ...pos, background: i % 2 ? shade : colors[1], transform: tall ? `scaleX(${s})` : `scaleY(${s})`, transformOrigin: tall ? (b > 0 ? 'right' : 'left') : (b > 0 ? 'top' : 'bottom') }} />; })}</AbsoluteFill>; }
  if (kind === 'kare') { const nx = tall ? 5 : 9, ny = tall ? 9 : 5; return <AbsoluteFill>{Array.from({ length: nx * ny }, (_, i) => { const x = i % nx, y = Math.floor(i / nx), d = ((x + y) / (nx + ny - 2)) * 5, s = Math.max(0, go(f, d, d + 6.5) - go(f, 15 + d, 23 + d)); return <div key={i} style={{ position: 'absolute', left: `${(x * 100) / nx}%`, top: `${(y * 100) / ny}%`, width: `${100 / nx + 0.3}%`, height: `${100 / ny + 0.3}%`, background: (x + y) % 2 ? shade : colors[1], transform: `scale(${s}) rotate(${(1 - s) * 45}deg)` }} />; })}</AbsoluteFill>; }
  const R = Math.hypot(W, H) * 0.53, hole = R * go(f, 15, 28), rim = Math.max(0, hole - 0.5); // daire: ortadan büyür, sonra ortadan açılır
  return <AbsoluteFill>{colors.slice(0, 2).map((c, j) => { const r = R * go(f, j * 2, 10 + j * 1.5); return <AbsoluteFill key={j} style={{ background: c, clipPath: `circle(${r}px at 50% 50%)`, maskImage: hole > 0 ? `radial-gradient(circle at 50% 50%, transparent ${Math.max(0, rim - (j ? 0 : 70))}px, #000 ${Math.max(0.5, hole - (j ? 0 : 70))}px)` : undefined }} />; })}</AbsoluteFill>;
}

// Bir noktadan savrulup yer çekimiyle düşen parçacıklar (tıklama, rakam, logo ve kapanış anları)
export function Burst({ at, x, y, n = 26, power = 420, life = 46, size = 16, colors, up = 0.35 }) {
  const f = useCurrentFrame() - at; if (f < 0 || f > life) return null;
  return <div style={{ position: 'absolute', left: x, top: y, width: 0, height: 0 }}>{Array.from({ length: n }, (_, i) => { const a = (i / n) * Math.PI * 2 + rnd(i) * 0.5, v = power * (0.45 + 0.75 * rnd(i + 40)), k = 1 - Math.exp(-f / 7), s = size * (0.5 + rnd(i + 80)), kind = i % 3; return <i key={i} style={{ position: 'absolute', left: Math.cos(a) * v * k - s / 2, top: (Math.sin(a) - up) * v * k + 0.0009 * power * f * f - s / 2, width: s, height: kind === 1 ? s * 0.42 : s, borderRadius: kind ? s * 0.12 : '50%', background: colors[i % colors.length], opacity: 1 - go(f, life * 0.55, life, Easing.linear), transform: `rotate(${f * (rnd(i + 7) - 0.5) * 34}deg)` }} />; })}</div>;
}
export function Rings({ at, x, y, r, color, n = 3, width = 4 }) {
  const f = useCurrentFrame();
  return <>{Array.from({ length: n }, (_, i) => { const k = go(f, at + i * 6, at + 38 + i * 8, OUT); return k > 0 && k < 1 && <div key={i} style={{ position: 'absolute', left: x - r * k, top: y - r * k, width: 2 * r * k, height: 2 * r * k, borderRadius: '50%', border: `${width}px solid ${alpha(color, 0.65 * (1 - k))}` }} />; })}</>;
}

// Arka planda yavaşça yükselip dönen halka, artı, kare ve üçgenler; yazıların arkasında kalacak kadar soluktur
export function Shapes({ c }) {
  const f = useCurrentFrame(), { width: W, height: H } = useVideoConfig(), U = Math.min(W, H) / 1080;
  return <>{Array.from({ length: 16 }, (_, i) => {
    const deep = 0.4 + 0.6 * rnd(i + 20), s = (34 + 92 * rnd(i + 3)) * deep * U, side = rnd(i + 11), x = (i % 2 ? 1 - side * 0.26 : side * 0.26) * W, span = H + 260, y = H + 130 - ((rnd(i + 5) * span + f * (0.7 + 1.5 * deep) * U) % span), col = i % 3 ? c.brand : c.ikinci, o = (c.dark ? 0.5 : 0.36) * deep, w = Math.max(3, s * 0.11), k = i % 4;
    const box = { position: 'absolute', left: x - s / 2 + Math.sin(f / 46 + i) * 22 * U, top: y, width: s, height: s, opacity: o, transform: `rotate(${f * (rnd(i + 9) - 0.5) * 2.2 + i * 40}deg)` };
    if (k === 0) return <div key={i} style={{ ...box, borderRadius: '50%', border: `${w}px solid ${col}` }} />;
    if (k === 1) return <div key={i} style={box}><i style={{ position: 'absolute', left: '42%', top: 0, width: '16%', height: '100%', borderRadius: 9, background: col }} /><i style={{ position: 'absolute', top: '42%', left: 0, height: '16%', width: '100%', borderRadius: 9, background: col }} /></div>;
    if (k === 2) return <div key={i} style={{ ...box, borderRadius: s * 0.24, background: `linear-gradient(135deg, ${col}, ${alpha(col, 0.15)})` }} />;
    return <svg key={i} viewBox="0 0 20 20" style={box}><path d="M10 3 18 17H2z" fill="none" stroke={col} strokeWidth="2.2" strokeLinejoin="round" /></svg>;
  })}</>;
}
export function Beams({ c }) { // köşeden süpüren yumuşak ışık huzmeleri
  const f = useCurrentFrame();
  return <AbsoluteFill style={{ opacity: c.dark ? 0.34 : 0.3, background: `conic-gradient(from ${-20 + 14 * Math.sin(f / 80)}deg at 50% -12%, transparent 150deg, ${alpha(c.brand, 0.5)} 163deg, transparent 172deg, ${alpha(c.ikinci, 0.45)} 184deg, transparent 196deg, ${alpha(c.brand, 0.35)} 207deg, transparent 215deg)`, maskImage: 'linear-gradient(#000 10%, transparent 85%)' }} />;
}
export function Marquee({ text, color, font, o = 0.1 }) { // ters yönlere akan, içi boş dev yazı
  const f = useCurrentFrame(), { width: W, height: H } = useVideoConfig(), fs = Math.min(W, H) * 0.27, line = `${text}  •  `.repeat(Math.max(3, Math.ceil(44 / (text.length + 5))));
  return <AbsoluteFill style={{ overflow: 'hidden', opacity: o * go(f, 0, 20) }}>{[-0.02, 0.8].map((y, i) => <div key={i} style={{ position: 'absolute', left: -W * 0.3, top: H * y, whiteSpace: 'pre', fontFamily: font, fontWeight: 800, fontSize: fs, lineHeight: 1, color: 'transparent', WebkitTextStroke: `${Math.max(2, fs * 0.012)}px ${color}`, transform: `translateX(${(i ? -W * 0.6 : 0) + (i ? 1 : -1) * f * 3.2}px) rotate(-4deg)`, transformOrigin: 'left center' }}>{line}</div>)}</AbsoluteFill>;
}
export function Glare({ at, len = 26, o = 0.5 }) { // camın üstünden geçen parlama
  const f = useCurrentFrame(), k = go(f, at, at + len); return k > 0 && k < 1 ? <div style={{ position: 'absolute', top: '-20%', bottom: '-20%', left: `${-45 + 160 * k}%`, width: '26%', background: `linear-gradient(90deg, transparent, rgba(255,255,255,${o}), transparent)`, transform: 'rotate(16deg)' }} /> : null;
}
