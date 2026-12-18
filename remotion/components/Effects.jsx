import React, { useMemo } from 'react';
import { AbsoluteFill, Audio, Sequence, interpolate, spring, useCurrentFrame, useVideoConfig, Easing } from 'remotion';
import FX from '../effects';
import CFG from '../audioConfig';
import { FONT_FAMILY, FX_COLORS as C, alpha } from '../theme';

// Otomatik efektler (src/effects.js işaretleri → remotion/effects.js resolveCues ile kareye çevrilir).
//   EffectCamera: zoom_punch / shake: görüntü katmanlarını birlikte taşır (altyazı sabit kalır)
//   EffectsLayer: parçacıklar ve kaplamalar (altyazının altında; yazılar ekranın üst bölümünde)
//   EffectAudio:  efekt sesleri (olay sesleri anlatımın altında, doku sesleri daha da altta)
// Her şey kareye bağlı ve tohumlu: aynı video her render'da aynı görünür.

const rnd = (seed) => {
  const x = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
  return x - Math.floor(x);
};
const clamp = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' };
// Giriş/çıkış yumuşatması (kare cinsinden süre içinde)
const envelope = (f, dur, fade) => interpolate(f, [0, fade, Math.max(fade + 1, dur - fade), dur], [0, 1, 1, 0], clamp);

export const useResolvedEffects = (effects, timing, fps) => useMemo(
  () => (effects && effects.cues && timing ? FX.resolveCues(effects.cues, timing, fps) : []),
  [effects, timing, fps],
);

// --- Kamera vurguları -------------------------------------------------------------------------
export const EffectCamera = ({ cues, children }) => {
  const frame = useCurrentFrame();
  let scale = 1;
  let dx = 0;
  let dy = 0;
  for (const c of cues) {
    if (c.effect !== 'zoom_punch' && c.effect !== 'shake') continue;
    const f = frame - c.from;
    if (f < 0 || f >= c.dur) continue;
    const t = f / c.dur;
    if (c.effect === 'zoom_punch') scale *= 1 + 0.09 * Math.sin(Math.PI * Math.min(1, t * 1.6)) * (t < 0.62 ? 1 : 1 - (t - 0.62) / 0.38);
    else {
      const amp = 16 * (1 - t);
      dx += amp * Math.sin(f * 2.1 + c.from);
      dy += amp * 0.7 * Math.cos(f * 2.7 + c.from);
    }
  }
  if (scale === 1 && !dx && !dy) return <>{children}</>;
  return <AbsoluteFill style={{ transform: `translate(${dx}px, ${dy}px) scale(${scale})`, transformOrigin: '50% 45%' }}>{children}</AbsoluteFill>;
};

// --- Parçacıklar --------------------------------------------------------------------------------
const PARTICLES = {
  rain: { n: 80, draw: (k, f, W, H, u) => {
    const x = (rnd(k) * 1.2 - 0.1) * W + f * 4 * u;
    const y = ((rnd(k + 1) * H + f * (38 + rnd(k + 2) * 18) * u) % (H + 80 * u)) - 40 * u;
    return <line key={k} x1={x % W} y1={y} x2={(x % W) - 6 * u} y2={y + 34 * u} stroke={k % 2 ? alpha(C.rain[1], 0.6) : alpha(C.rain[0], 0.75)} strokeWidth={2.6 * u} strokeLinecap="round" />;
  } },
  snow: { n: 70, draw: (k, f, W, H, u) => {
    const y = ((rnd(k + 1) * H + f * (2.2 + rnd(k) * 2.5) * u) % (H + 40 * u)) - 20 * u;
    const x = rnd(k) * W + Math.sin(f / 22 + k) * 22 * u;
    return <circle key={k} cx={x} cy={y} r={(3 + rnd(k + 3) * 5) * u} fill={alpha(C.snow, 0.85)} />;
  } },
  leaves: { n: 20, draw: (k, f, W, H, u) => {
    const y = ((rnd(k + 1) * H + f * (3 + rnd(k) * 2.5) * u) % (H + 80 * u)) - 40 * u;
    const x = (rnd(k) * W + f * 2.2 * u + Math.sin(f / 18 + k) * 40 * u) % W;
    const rot = (f * (3 + rnd(k + 4) * 4) + k * 40) % 360;
    const col = C.leaves[k % 4];
    return <ellipse key={k} cx={0} cy={0} rx={14 * u} ry={6.5 * u} fill={col} opacity={0.9} transform={`translate(${x} ${y}) rotate(${rot})`} />;
  } },
  stars: { n: 60, draw: (k, f, W, H, u) => {
    const tw = 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(f / (8 + rnd(k) * 10) + k * 3));
    return <circle key={k} cx={rnd(k) * W} cy={rnd(k + 1) * H * 0.75} r={(1.6 + rnd(k + 2) * 2.8) * u} fill={C.star} opacity={tw} style={{ filter: `drop-shadow(0 0 ${3 * u}px ${alpha(C.starGlow, 0.9)})` }} />;
  } },
  bubbles: { n: 34, draw: (k, f, W, H, u) => {
    const y = H + 40 * u - ((rnd(k + 1) * H + f * (3 + rnd(k) * 3) * u) % (H + 80 * u));
    const x = rnd(k) * W + Math.sin(f / 14 + k) * 12 * u;
    return <circle key={k} cx={x} cy={y} r={(6 + rnd(k + 2) * 14) * u} fill={alpha(C.bubble, 0.08)} stroke={alpha(C.bubble, 0.6)} strokeWidth={2 * u} />;
  } },
  embers: { n: 46, draw: (k, f, W, H, u) => {
    const y = H - ((rnd(k + 1) * H * 0.9 + f * (2.5 + rnd(k) * 3.5) * u) % (H * 0.95));
    const x = rnd(k) * W + Math.sin(f / 9 + k) * 14 * u;
    const fl = 0.5 + 0.5 * Math.sin(f / 3 + k * 1.7);
    return <circle key={k} cx={x} cy={y} r={(3 + rnd(k + 2) * 4) * u} fill={C.ember[k % 3 ? 0 : 1]} opacity={0.55 + 0.45 * fl} style={{ filter: `drop-shadow(0 0 ${4 * u}px ${C.emberGlow})` }} />;
  } },
  dust: { n: 50, draw: (k, f, W, H, u) => {
    const x = (rnd(k) * W + f * (0.6 + rnd(k + 3)) * u) % W;
    const y = rnd(k + 1) * H + Math.sin(f / 30 + k) * 18 * u;
    return <circle key={k} cx={x} cy={y} r={(1.5 + rnd(k + 2) * 2.5) * u} fill={C.dust} opacity={0.18 + 0.2 * rnd(k + 5)} />;
  } },
};

const Particles = ({ type, f, dur, W, H, u, fps }) => {
  const P = PARTICLES[type];
  const op = envelope(f, dur, Math.min(Math.round(0.5 * fps), Math.floor(dur / 3)));
  const dim = type === 'rain' ? 0.22 : type === 'stars' ? 0.3 : 0;
  return (
    <>
    {dim ? <AbsoluteFill style={{ background: type === 'stars' ? C.night : C.storm, opacity: dim * op }} /> : null}
    <svg width={W} height={H} style={{ position: 'absolute', inset: 0, opacity: op }}>
      {Array.from({ length: P.n }, (_, k) => P.draw(k + 1, f + 900, W, H, u))}
    </svg>
    </>
  );
};

// --- Olaylar ------------------------------------------------------------------------------------
const Sparkles = ({ f, dur, W, H, u, seed }) => (
  <svg width={W} height={H} style={{ position: 'absolute', inset: 0 }}>
    {Array.from({ length: 26 }, (_, k) => {
      const d = (rnd(seed + k) * 0.5) * dur;
      const life = Math.max(1, dur * 0.5);
      const t = (f - d) / life;
      if (t < 0 || t > 1) return null;
      const s = Math.sin(Math.PI * t) * (10 + rnd(seed + k + 9) * 16) * u;
      const x = (0.15 + rnd(seed + k * 2) * 0.7) * W;
      const y = (0.12 + rnd(seed + k * 3) * 0.55) * H;
      return <path key={k} d={`M ${x} ${y - s} L ${x + s * 0.25} ${y - s * 0.25} L ${x + s} ${y} L ${x + s * 0.25} ${y + s * 0.25} L ${x} ${y + s} L ${x - s * 0.25} ${y + s * 0.25} L ${x - s} ${y} L ${x - s * 0.25} ${y - s * 0.25} Z`} fill={C.sparkle} opacity={0.95} />;
    })}
  </svg>
);

const Confetti = ({ f, dur, W, H, u, seed, colors }) => (
  <svg width={W} height={H} style={{ position: 'absolute', inset: 0, opacity: envelope(f, dur, 6) }}>
    {Array.from({ length: 90 }, (_, k) => {
      const vx = (rnd(seed + k) - 0.5) * 22 * u;
      const vy = -(10 + rnd(seed + k + 1) * 16) * u;
      const g = 0.9 * u;
      const x = W / 2 + vx * f;
      const y = H * 0.42 + vy * f + 0.5 * g * f * f;
      const rot = f * (8 + rnd(seed + k + 2) * 14) + k * 30;
      return <rect key={k} x={-7 * u} y={-4 * u} width={14 * u} height={8 * u} fill={colors[k % colors.length]} transform={`translate(${x} ${y}) rotate(${rot})`} />;
    })}
  </svg>
);

const Badge = ({ f, dur, fps, layout, palette, children }) => {
  const s = spring({ frame: f, fps, config: { damping: 11, stiffness: 160, mass: 0.7 } });
  const out = interpolate(f, [dur - Math.round(0.3 * fps), dur], [1, 0], clamp);
  const top = layout.vertical ? 0.2 : layout.square ? 0.16 : 0.13;
  return (
    <AbsoluteFill style={{ alignItems: 'center', justifyContent: 'flex-start', paddingTop: layout.height * top }}>
      <div style={{ transform: `scale(${0.55 + 0.45 * s})`, opacity: Math.min(1, s * 1.4) * out, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        {children}
      </div>
    </AbsoluteFill>
  );
};

const pill = (layout, palette) => ({
  fontFamily: FONT_FAMILY, fontWeight: 800, color: C.white, background: palette.plate || alpha(C.black, 0.55),
  border: `${Math.round(5 * layout.u)}px solid ${palette.accent}`, borderRadius: 999, padding: `${Math.round(18 * layout.u)}px ${Math.round(44 * layout.u)}px`,
  boxShadow: `0 12px 40px ${alpha(C.black, 0.35)}`, whiteSpace: 'nowrap', letterSpacing: 0.5,
});

const fmtNum = (n, lang) => Math.round(n).toLocaleString(lang === 'en' ? 'en-US' : 'tr-TR');

const ICON_PATHS = {
  check: (c) => <path d="M30 52 L45 67 L72 36" fill="none" stroke={c} strokeWidth="10" strokeLinecap="round" strokeLinejoin="round" />,
  cross: (c) => <path d="M34 34 L66 66 M66 34 L34 66" fill="none" stroke={c} strokeWidth="10" strokeLinecap="round" />,
  question: (c) => <><path d="M37 38 Q37 24 50 24 Q63 24 63 37 Q63 47 51 52 L51 60" fill="none" stroke={c} strokeWidth="9" strokeLinecap="round" /><circle cx="51" cy="73" r="5.5" fill={c} /></>,
  idea: (c) => <><path d="M50 22 Q70 22 70 42 Q70 53 59 61 L59 68 L41 68 L41 61 Q30 53 30 42 Q30 22 50 22 Z" fill={c} /><rect x="41" y="72" width="18" height="6" rx="3" fill={c} /></>,
  heart: (c) => <path d="M50 74 L28 51 Q18 38 28 29 Q40 21 50 35 Q60 21 72 29 Q82 38 72 51 Z" fill={c} />,
  star: (c) => <path d="M50 20 L58.8 39.5 L80 41.7 L64 56 L68.5 77 L50 66.3 L31.5 77 L36 56 L20 41.7 L41.2 39.5 Z" fill={c} />,
  warning: (c) => <><path d="M50 20 L80 74 L20 74 Z" fill="none" stroke={c} strokeWidth="8" strokeLinejoin="round" /><path d="M50 40 L50 56" stroke={c} strokeWidth="8" strokeLinecap="round" /><circle cx="50" cy="65" r="4.5" fill={c} /></>,
};
const ICON_BG = C.icon; // soru simgesi videonun vurgu rengini alır

export const EffectsLayer = ({ cues, layout, palette, language = 'tr' }) => {
  const frame = useCurrentFrame();
  const { fps, width: W, height: H } = useVideoConfig();
  const u = layout.u;
  const colors = [palette.accent, ...C.confetti];
  return (
    <AbsoluteFill style={{ pointerEvents: 'none' }}>
      {cues.map((c) => {
        const f = frame - c.from;
        if (f < 0 || f >= c.dur) return null;
        const key = c.id;
        if (PARTICLES[c.effect]) return <Particles key={key} type={c.effect} f={f} dur={c.dur} W={W} H={H} u={u} fps={fps} />;
        switch (c.effect) {
          case 'sparkles': return <Sparkles key={key} f={f} dur={c.dur} W={W} H={H} u={u} seed={c.from} />;
          case 'confetti': return <Confetti key={key} f={f} dur={c.dur} W={W} H={H} u={u} seed={c.from} colors={colors} />;
          case 'word_pop': return (
            <Badge key={key} f={f} dur={c.dur} fps={fps} layout={layout} palette={palette}>
              <div style={{ ...pill(layout, palette), fontSize: Math.round((layout.vertical ? 86 : 74) * u) }}>{c.text}</div>
            </Badge>
          );
          case 'counter': {
            const t = interpolate(f, [0, Math.min(c.dur - 1, Math.round(1.1 * fps))], [0, 1], { ...clamp, easing: Easing.out(Easing.cubic) });
            return (
              <Badge key={key} f={f} dur={c.dur} fps={fps} layout={layout} palette={palette}>
                <div style={{ ...pill(layout, palette), fontSize: Math.round((layout.vertical ? 104 : 88) * u), fontVariantNumeric: 'tabular-nums' }}>
                  {c.prefix || ''}{fmtNum(c.value * t, language)}{c.suffix ? ` ${c.suffix}` : ''}
                </div>
              </Badge>
            );
          }
          case 'icon': {
            const size = Math.round((layout.vertical ? 210 : 180) * u);
            const bg = ICON_BG[c.icon] || palette.accent;
            return (
              <Badge key={key} f={f} dur={c.dur} fps={fps} layout={layout} palette={palette}>
                <svg width={size} height={size} viewBox="0 0 100 100" style={{ filter: `drop-shadow(0 10px 24px ${alpha(C.black, 0.35)})` }}>
                  <circle cx="50" cy="50" r="46" fill={bg} stroke={C.white} strokeWidth="4" />
                  {(ICON_PATHS[c.icon] || ICON_PATHS.star)(C.white)}
                </svg>
              </Badge>
            );
          }
          case 'flash': return <AbsoluteFill key={key} style={{ background: C.white, opacity: interpolate(f, [0, 2, c.dur], [0.85, 0.8, 0], clamp) }} />;
          case 'light_burst': {
            const t = f / c.dur;
            const r = interpolate(t, [0, 1], [0.1, 1.6], { ...clamp, easing: Easing.out(Easing.quad) });
            // parlak çekirdek + dönen ışınlar (açık zeminde de görünür)
            const cx = W / 2;
            const cy = H * 0.42;
            const len = Math.max(W, H) * 0.75 * r;
            const rot = f * 0.8;
            return (
              <AbsoluteFill key={key}>
                <AbsoluteFill style={{ background: `radial-gradient(circle at 50% 42%, ${alpha(C.burst[0], 0.9 * (1 - t))} 0%, ${alpha(C.burst[1], 0.5 * (1 - t))} ${Math.round(r * 22)}%, ${alpha(C.burst[1], 0)} ${Math.round(r * 50)}%)` }} />
                <svg width={W} height={H} style={{ position: 'absolute', inset: 0, opacity: 0.4 * (1 - t) }}>
                  {Array.from({ length: 12 }, (_, k) => {
                    const a0 = ((k * 30 + rot) * Math.PI) / 180;
                    const a1 = a0 + (7 * Math.PI) / 180;
                    return <path key={k} d={`M ${cx} ${cy} L ${cx + Math.cos(a0) * len} ${cy + Math.sin(a0) * len} L ${cx + Math.cos(a1) * len} ${cy + Math.sin(a1) * len} Z`} fill={palette.accent} />;
                  })}
                </svg>
              </AbsoluteFill>
            );
          }
          case 'swipe': {
            const x = interpolate(f, [0, c.dur], [-1.15, 1.15], { ...clamp, easing: Easing.inOut(Easing.cubic) });
            return <AbsoluteFill key={key} style={{ background: `linear-gradient(100deg, transparent 0%, ${palette.accent} 30%, ${palette.accent} 70%, transparent 100%)`, opacity: 0.55, transform: `translateX(${x * W}px) skewX(-12deg)` }} />;
          }
          default: return null;
        }
      })}
    </AbsoluteFill>
  );
};

// --- Sesler --------------------------------------------------------------------------------------
// Olay sesi: -12 dB (anlatımın altında ama duyulur); doku sesi: -22 dB, 0,4 sn içinde açılıp kapanır
export const EffectAudio = ({ fx }) => {
  const { fps } = useVideoConfig();
  if (!fx || !fx.length) return null;
  return (
    <>
      {fx.map((x) => {
        const gain = CFG.dbToGain(x.texture ? CFG.FX_TEXTURE_DB : CFG.FX_EVENT_DB);
        const fade = Math.min(Math.round(0.4 * fps), Math.floor(x.dur / 3));
        return (
          <Sequence key={x.id} from={x.from} durationInFrames={Math.max(1, x.dur)} layout="none">
            <Audio src={x.src} startFrom={0} {...(x.texture ? { loop: true } : { endAt: Math.max(1, x.dur) })}
              volume={(f) => gain * (x.texture ? envelope(f, x.dur, Math.max(1, fade)) : interpolate(f, [x.dur - Math.max(1, fade), x.dur], [1, 0], clamp))} />
          </Sequence>
        );
      })}
    </>
  );
};
