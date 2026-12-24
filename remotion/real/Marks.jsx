// Görüntünün üstüne çizilenler: ok, daire, rota (klibin içinde, onunla birlikte büyür) ve ölçü çizgisi (ekrana sabit)
import React from 'react';
import { Easing, interpolate, useCurrentFrame, useVideoConfig } from 'remotion';
import { metres } from './look';

const OUT = Easing.bezier(0.16, 1, 0.3, 1), INK = '#ffd36a', SHADE = 'drop-shadow(0 2px 5px rgba(0,0,0,.7))';
const go = (f, a, b, x = 0, y = 1, easing = OUT) => interpolate(f, [a, b], [x, y], { easing, extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }), mix = (a, b, u) => a + (b - a) * u;

export function ClipMark({ m, D }) {
  const f = useCurrentFrame(), { width: W, height: H } = useVideoConfig(), u = Math.min(W, H) / 1080, p = go(f, 10, 25), out = go(f, D - 8, D, 1, 0, Easing.linear), line = { fill: 'none', stroke: INK, strokeLinecap: 'round', strokeLinejoin: 'round' }; let body;
  if (m.tur === 'rota') {
    const P = m.yol.map(([x, y]) => [x * W, y * H]), L = P.slice(1).map((q, i) => Math.hypot(q[0] - P[i][0], q[1] - P[i][1])), all = L.reduce((a, b) => a + b, 0); let left = all * go(f, 10, Math.max(30, D * 0.82), 0, 1, Easing.inOut(Easing.quad)); const S = [P[0]]; let tip = P[0];
    for (let i = 0; i < L.length && left > 0; i++) { const k = Math.min(1, left / Math.max(1, L[i])); tip = [mix(P[i][0], P[i + 1][0], k), mix(P[i][1], P[i + 1][1], k)]; S.push(tip); left -= L[i]; }
    body = <><polyline points={S.map((q) => q.join(',')).join(' ')} {...line} strokeWidth={9 * u} strokeDasharray={`${2 * u} ${22 * u}`} /><circle cx={P[0][0]} cy={P[0][1]} r={13 * u} {...line} strokeWidth={6 * u} opacity={p} /><circle cx={tip[0]} cy={tip[1]} r={15 * u} fill={INK} opacity={p} /></>;
  } else {
    const k = f / Math.max(1, D), x = mix(m.bas[0], m.son[0], k) * W, y = mix(m.bas[1], m.son[1], k) * H;
    if (m.tur === 'daire') { const r = m.r * W, c = 2 * Math.PI * r; body = <circle cx={x} cy={y} r={r} {...line} strokeWidth={9 * u} strokeDasharray={c} strokeDashoffset={c * (1 - p)} transform={`rotate(-110 ${x} ${y})`} />; } else {
      const dx = m.bas[0] > 0.5 ? -1 : 1, dy = m.bas[1] < 0.28 ? 1 : -1, L = 230 * u, gap = 26 * u, len = L * 1.25, tx = x + dx * gap, ty = y + dy * gap, sx = x + dx * L * 0.85, sy = y + dy * L * 0.75, a = Math.atan2(ty - (y + dy * L * 0.62), tx - (x + dx * L * 0.18)), wing = (t) => `${tx - Math.cos(a + t) * 48 * u},${ty - Math.sin(a + t) * 48 * u}`;
      body = <><path d={`M ${sx} ${sy} Q ${x + dx * L * 0.18} ${y + dy * L * 0.62} ${tx} ${ty}`} {...line} strokeWidth={10 * u} strokeDasharray={len} strokeDashoffset={len * (1 - p)} /><polyline points={`${wing(0.5)} ${tx},${ty} ${wing(-0.5)}`} {...line} strokeWidth={10 * u} opacity={go(f, 21, 26)} /></>;
    }
  }
  return <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} style={{ position: 'absolute', inset: 0, opacity: out, filter: SHADE }}>{body}</svg>;
}

export function Ruler({ r, D, dil, font }) {
  const f = useCurrentFrame(), { width: W, height: H } = useVideoConfig(), tall = H > W, u = Math.min(W, H) / 1080, full = W * (tall ? 0.8 : 0.5), p = go(f, 8, 44), out = go(f, D - 9, D, 1, 0, Easing.linear), shown = r.metre >= 10 ? Math.round(r.metre * p) : Math.round(r.metre * p * 10) / 10;
  const bar = (o, w, h, op) => <div style={{ width: Math.max(4 * u, full * o * w), height: h * u, background: '#fff', opacity: op, borderRadius: h * u }} />;
  return (
    <><div style={{ position: 'absolute', inset: 0, opacity: out * go(f, 0, 14), background: `linear-gradient(180deg, rgba(0,0,0,.55) 0%, rgba(0,0,0,.38) ${tall ? 20 : 30}%, transparent ${tall ? 36 : 52}%)` }} />
    <div style={{ position: 'absolute', left: W * 0.1, top: H * (tall ? 0.115 : 0.09), opacity: out, fontFamily: font, color: '#fff', textShadow: '0 2px 20px rgba(0,0,0,.8)', filter: 'drop-shadow(0 2px 6px rgba(0,0,0,.55))' }}>
      <div style={{ fontWeight: 600, fontSize: 92 * u, lineHeight: 1, letterSpacing: '-0.02em', fontVariantNumeric: 'tabular-nums', opacity: go(f, 6, 16) }}>{metres(p > 0.995 ? r.metre : shown, dil)}</div>
      <div style={{ marginTop: 20 * u }}>{bar(r.oran, p, 12, 1)}</div>
      {[...r.onceki].reverse().map((o) => <div key={o.metre} style={{ display: 'flex', alignItems: 'center', gap: 14 * u, marginTop: 12 * u, opacity: go(f, 20, 40) }}>{bar(o.oran, 1, 5, 0.65)}<span style={{ fontSize: 28 * u, lineHeight: 1, fontWeight: 500, opacity: 0.8 }}>{metres(o.metre, dil)}</span></div>)}
    </div></>
  );
}
