// Marka videosunun ortak parçaları: renk düzeni, yazı tipleri, başlık, tarayıcı, telefon, kart, düğme, altyazı.
// Görünümler (looks.js: enerjik, sade, sinematik, afis) yalnız burada ve backdrops.jsx'te ayrılır; sahneler görünümü bilmez.
import React from 'react';
import { AbsoluteFill, Easing, Img, continueRender, delayRender, interpolate, spring, staticFile, useCurrentFrame, useVideoConfig } from 'remotion';
import { ICONS } from './icons';
import { LOOKS, upper } from './looks';
import { Burst as RawBurst, Glare as RawGlare, Rings as RawRings } from './motion';
import { contrast, hexToHsl, hslToHex, alpha } from '../theme';

export const BRAND_FPS = 30, TAIL = 9;
export const OUT = Easing.bezier(0.16, 1, 0.3, 1), INOUT = Easing.bezier(0.65, 0, 0.35, 1), LINEAR = Easing.linear;
export const lerp = (f, a, b, x, y, easing = OUT) => interpolate(f, [a, b], [x, y], { easing, extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
export const Ctx = React.createContext(null), useBrand = () => React.useContext(Ctx);
export { alpha, contrast, hexToHsl, hslToHex };
// Düz zeminli görünümler: koyu ekran görüntüsü açık zemine soldurulunca griye döndüğü için bunlarda görüntü düz kesilir
export const isFlat = (tarz) => tarz === 'sade' || tarz === 'afis';
// Afiş görünümü kesme kâğıt animasyonu gibi saniyede on kareyle oynar
export const useStep = () => { const f = useCurrentFrame(), { tarz } = useBrand(); return tarz === 'afis' ? Math.floor(f / 3) * 3 : f; };

const loaded = new Set();
export function ensureFonts(tarz) {
  if (typeof document === 'undefined') return; const need = [LOOKS[tarz].bas, LOOKS[tarz].govde].filter((x) => !loaded.has(x.ad)); if (!need.length) return; need.forEach((x) => loaded.add(x.ad)); const h = delayRender('Yazı tipleri');
  Promise.all(need.map((x) => new FontFace(x.ad, `url(${staticFile(`fonts/${x.dosya}`)})`, { weight: x.agirlik }).load().then((y) => document.fonts.add(y)))).catch((e) => console.error('Yazı tipi yüklenemedi', e)).finally(() => continueRender(h));
}
export const familyOf = (tarz) => ({ HEAD: `${LOOKS[tarz].bas.ad}, sans-serif`, BODY: `${LOOKS[tarz].govde.ad}, sans-serif` });

// --- renkler ----------------------------------------------------------------------------------------------
const readable = (hex, bg, min) => { let c = hex; const up = hexToHsl(bg)[2] < 0.5; for (let i = 0; i < 20 && contrast(c, bg) < min; i++) { const [a, b, l] = hexToHsl(c); c = hslToHex([a, b, Math.max(0, Math.min(1, l + (up ? 0.045 : -0.045)))]); } return c; };
const onOf = (hex) => (contrast('#ffffff', hex) >= 2.9 ? '#ffffff' : '#101318');
const PAPER = '#f5ecdb', COAL = '#17130f';
export function themeOf(r, tarz = 'enerjik') {
  const [h, s] = hexToHsl(r.ana);
  if (tarz === 'sade') { const bg = hslToHex([h, Math.min(s, 0.3), 0.968]); return { dark: false, bg, ink: hslToHex([h, Math.min(s, 0.3), 0.12]), ana: readable(r.ana, bg, 3.6), brand: r.ana, on: onOf(r.ana), ikinci: r.ana, soft: hslToHex([h, 0.1, 0.4]), card: '#ffffff', line: 'rgba(20,20,30,.16)' }; }
  if (tarz === 'sinematik') { const bg = hslToHex([h, Math.min(s, 0.45), 0.045]); return { dark: true, bg, ink: '#f5f5f7', ana: readable(r.ana, bg, 5), brand: r.ana, on: onOf(r.ana), ikinci: r.ikinci || hslToHex([h + 28, Math.min(0.85, s), 0.6]), soft: '#a9adb8', card: hslToHex([h, Math.min(s, 0.25), 0.095]), line: 'rgba(255,255,255,.14)' }; }
  if (tarz === 'afis') return posterTheme(r, 1);
  const dark = r.koyu, bg = dark ? hslToHex([h, Math.min(s, 0.45), 0.075]) : hslToHex([h, Math.min(s, 0.5), 0.965]), ink = dark ? '#f7f8fb' : hslToHex([h, Math.min(s, 0.4), 0.11]); let ana = r.ana;
  for (let i = 0; i < 14 && contrast(ana, bg) < 3.2; i++) { const [a, b, l] = hexToHsl(ana); ana = hslToHex([a, b, l + (dark ? 0.045 : -0.045)]); } // vurgu yazıları zeminde seçilsin
  return { dark, bg, ink, ana, brand: r.ana, on: contrast('#ffffff', r.ana) >= 2.9 ? '#ffffff' : '#101318', ikinci: r.ikinci || hslToHex([h + 38, Math.min(0.9, s + 0.1), dark ? 0.6 : 0.55]), soft: dark ? '#aab1c2' : hslToHex([h, 0.14, 0.38]), card: dark ? hslToHex([h, Math.min(s, 0.35), 0.13]) : '#ffffff', line: dark ? 'rgba(255,255,255,.12)' : 'rgba(15,20,40,.09)' };
}
// Afiş: her sahne düz bir renk bloğunda durur. 0 marka rengi, 1 kâğıt, 2 kömür
export function posterTheme(r, k) {
  const ikinci = r.ikinci || hslToHex([hexToHsl(r.ana)[0] + 165, 0.55, 0.55]), base = { brand: r.ana, on: onOf(r.ana), ikinci, line: COAL, edge: COAL };
  if (k === 0) { const ink = onOf(r.ana) === '#ffffff' ? '#ffffff' : COAL; return { ...base, dark: false, bg: r.ana, ink, ana: ink, soft: ink, card: PAPER, cardInk: COAL, blok: ink === COAL ? PAPER : COAL, blokOn: ink === COAL ? COAL : PAPER }; }
  if (k === 2) return { ...base, dark: true, bg: COAL, ink: PAPER, ana: readable(r.ana, COAL, 4), soft: '#d3c8b4', card: PAPER, cardInk: COAL, blok: r.ana, blokOn: base.on, edge: '#000000' };
  return { ...base, dark: false, bg: PAPER, ink: COAL, ana: readable(r.ana, PAPER, 3.2), soft: '#4d443a', card: '#ffffff', cardInk: COAL, blok: r.ana, blokOn: base.on };
}
export function popTheme(r) {
  if (!r.koyu) return themeOf({ ...r, koyu: true }); const [h, s, l] = hexToHsl(r.ana), bg = hslToHex([h, s, Math.min(l, 0.46)]), on = contrast('#ffffff', bg) >= 3 ? '#ffffff' : '#101318';
  return { ...themeOf(r), bg, ink: on, ana: on, soft: on, ikinci: on, brand: hslToHex([h + 24, s, Math.min(0.72, l + 0.16)]) };
}
const deepTheme = (r) => { const [h, s] = hexToHsl(r.ana), bg = hslToHex([h, Math.min(0.75, s), 0.17]), t = themeOf(r, 'sade'); return { ...t, dark: true, bg, ink: '#fbf8f3', ana: readable(r.ana, bg, 4.5), soft: 'rgba(251,248,243,.72)', line: 'rgba(255,255,255,.22)', card: hslToHex([h, Math.min(0.6, s), 0.23]) }; };
const POP = ['kanca', 'sayi', 'alinti'], POSTER = [0, 1, 2, 1, 0, 2];
// Sahnenin kendi zemini varsa onun renkleri; yoksa null (ortak zeminin üstünde durur)
export function sceneTheme(tarz, r, tip, i) {
  if (tarz === 'enerjik') return POP.includes(tip) ? popTheme(r) : null;
  if (tarz === 'sade') return ['sayi', 'alinti', 'oncesonra'].includes(tip) ? deepTheme(r) : null;
  return tarz === 'afis' ? posterTheme(r, tip === 'kapanis' ? 0 : POSTER[i % POSTER.length]) : null;
}

// --- hareket süsleri: sade ve sinematik görünümde patlama yoktur ---------------------------------------------
export const Burst = (p) => { const { tarz } = useBrand(); return tarz === 'enerjik' || tarz === 'afis' ? <RawBurst {...p} /> : null; };
export const Rings = (p) => { const { tarz } = useBrand(); return tarz === 'enerjik' || tarz === 'sinematik' ? <RawRings {...p} /> : null; };
export const Glare = (p) => { const { tarz } = useBrand(); return tarz === 'enerjik' || tarz === 'sinematik' ? <RawGlare {...p} /> : null; };

// Sahne kabuğu: giriş ve çıkış
export function Stage({ D, inn, out, children }) {
  const f = useCurrentFrame(), { W, tarz } = useBrand();
  if (tarz === 'sade') { const i = lerp(f, 2, 20, 0, 1), o = lerp(f, D - 4, D + 6, 0, 1, INOUT); return <AbsoluteFill style={{ opacity: i * (1 - o), transform: `translateY(${(1 - i) * 46 - o * 30}px) scale(${1 + 0.03 * (f / D)})` }}>{children}</AbsoluteFill>; }
  if (tarz === 'sinematik') return <AbsoluteFill style={{ opacity: lerp(f, 0, 12, 0, 1), transform: `scale(${1 + 0.045 * (f / D)})` }}>{children}</AbsoluteFill>;
  if (tarz === 'afis') return <AbsoluteFill style={{ transform: `scale(${1 + 0.05 * (f / D)})` }}>{children}</AbsoluteFill>; // yazılar yerleştikten sonra sahne donuk kalmasın
  const i = lerp(f, 0, 14, 0, 1), o = lerp(f, D - 3, D + TAIL, 0, 1, INOUT);
  if (inn === 'savur' || out === 'savur') { const a = inn === 'savur' ? 1 - i : 0, b = out === 'savur' ? lerp(f, D - 5, D + TAIL, 0, 1, Easing.in(Easing.cubic)) : 0, e = out === 'savur' ? b : o; return <AbsoluteFill style={{ opacity: Math.min(i * 1.6, 1) * (1 - e), transform: `translateX(${a * W * 0.5 - b * W * 0.6}px) skewX(${(a - b) * -7}deg) scale(${1 - 0.05 * (a + b)})`, filter: a + b > 0.03 ? `blur(${(a + b) * 14}px)` : undefined }}>{children}</AbsoluteFill>; }
  return <AbsoluteFill style={{ opacity: Math.min(i * 1.6, 1) * (1 - o), transform: `translateY(${-o * 60}px) scale(${1 - 0.03 * o})`, filter: o > 0.02 ? `blur(${o * 10}px)` : undefined }}>{children}</AbsoluteFill>;
}

// --- yazı -------------------------------------------------------------------------------------------------
// k: boy çarpanı, en: harf başına ortalama en, ara: harf arası, satir: satır yüksekliği
const TYPE = { enerjik: { k: 1, en: 0.6, ara: '-0.022em', satir: 1.08 }, sade: { k: 0.98, en: 0.57, ara: '-0.025em', satir: 1.1 }, sinematik: { k: 0.76, en: 0.66, ara: '-0.01em', satir: 1.2 }, afis: { k: 1.12, en: 0.5, ara: '0.005em', satir: 1.2 } };
const WEIGHT = { sade: 480, sinematik: 600, afis: 400 };
// Sözcük sözcük gelen başlık; geliş biçimi sahneden sahneye değişir (stil). *yıldızlı* sözcük marka renginde ve fosforlu kalemle çizilir
const ENTER = [(k) => ({ transform: `translateY(${(1 - k) * 115}%) rotate(${(1 - k) * 5}deg)` }), (k) => ({ transform: `scale(${1 + (1 - k) * 0.7})`, opacity: k, filter: k < 0.99 ? `blur(${(1 - k) * 18}px)` : undefined }), (k) => ({ transform: `perspective(700px) rotateX(${(1 - k) * -95}deg)`, opacity: Math.min(1, k * 2) }), (k) => ({ transform: `translateX(${(1 - k) * -60}%) skewX(${(1 - k) * 18}deg)`, opacity: k })];
export function Title({ text, size, at = 0, align = 'left', width, weight = 700, color, plain }) {
  const f = useStep(), { c, W, tarz, dil, HEAD, stil = 0 } = useBrand(), T = TYPE[tarz], say = LOOKS[tarz].buyuk ? upper(text, dil) : text, len = text.replace(/\*/g, '').length, long = Math.max(...text.split(/\s+/).map((w) => w.length)), room = typeof width === 'number' ? width : W * 0.8, fs = Math.min(size * T.k * (len > 46 ? 0.72 : len > 30 ? 0.85 : 1), room / (long * T.en)); let on = false; // en uzun sözcük satıra sığar
  const word = (w, i, hot) => {
    const t = at + i * 2.4;
    if (tarz === 'enerjik') { const k = lerp(f, t, t + 18, 0, 1); return [{ overflow: stil ? 'visible' : 'hidden', padding: '0.06em 0.02em 0.16em', margin: '-0.06em 0 -0.16em' }, { transformOrigin: 'left bottom', ...ENTER[stil](k), ...(hot ? { color: c.ana, backgroundImage: `linear-gradient(${alpha(c.ikinci, 0.34)}, ${alpha(c.ikinci, 0.34)})`, backgroundRepeat: 'no-repeat', backgroundPosition: '0 88%', backgroundSize: `${lerp(f, at + 18 + i * 2.4, at + 38 + i * 2.4, 0, 100, INOUT)}% 26%` } : {}) }]; }
    if (tarz === 'sade') { const k = lerp(f, t, t + 26, 0, 1); return [{ overflow: 'hidden', padding: '0.05em 0.03em 0.24em', margin: '-0.05em -0.03em -0.24em' }, { transform: `translateY(${(1 - k) * 105}%)`, ...(hot ? { color: c.ana, backgroundImage: `linear-gradient(${c.ana}, ${c.ana})`, backgroundRepeat: 'no-repeat', backgroundPosition: '0 100%', backgroundSize: `${lerp(f, t + 20, t + 44, 0, 100, INOUT)}% 0.045em` } : {}) }]; }
    if (tarz === 'sinematik') { const t2 = at + i * 2.8, k = lerp(f, t2, t2 + 34, 0, 1); return [{}, { opacity: k, filter: k < 0.99 ? `blur(${(1 - k) * 22}px)` : undefined, transform: `scale(${1.14 - 0.14 * k})`, ...(hot ? { color: c.ana, textShadow: plain ? undefined : `0 0 ${fs * 0.5}px ${alpha(c.brand, 0.65 * k)}` } : { textShadow: plain ? undefined : '0 4px 30px rgba(0,0,0,.5)' }) }]; }
    const k = lerp(f, t, t + 7, 0, 1), tilt = ((i * 37) % 5) - 2; return [{}, { opacity: k > 0 ? 1 : 0, transform: `translateY(${(1 - k) * -70}px) rotate(${(1 - k) * tilt * 5 + (hot ? -1.6 : 0)}deg) scale(${1.35 - 0.35 * k})`, ...(hot && !plain ? { background: c.blok, color: c.blokOn, padding: '0 0.14em', margin: '0 -0.04em' } : {}) }];
  };
  return (
    <div style={{ fontFamily: HEAD, fontWeight: WEIGHT[tarz] || weight, fontSize: fs, lineHeight: T.satir, letterSpacing: T.ara, color: color || c.ink, textAlign: align, width, textWrap: 'balance' }}>
      {say.split(/\s+/).map((w, i) => { const open = w.startsWith('*'); if (open) on = true; const hot = on; if (/\*[.,!?:;]*$/.test(w)) on = false; const [outer, inner] = word(w, i, hot); return <span key={i} style={{ display: 'inline-block', verticalAlign: 'top', ...outer, marginRight: '0.25em' }}><span style={{ display: 'inline-block', ...inner }}>{w.replace(/\*/g, '')}</span></span>; })}
    </div>
  );
}
export function Kicker({ text, at = 0 }) {
  const f = useStep(), { c, u, tall, tarz, dil, BODY } = useBrand(), k = lerp(f, at, at + 16, 0, 1); if (!text) return null;
  if (tarz === 'sade') return <div style={{ fontFamily: BODY, fontWeight: 600, fontSize: (tall ? 32 : 27) * u, color: c.soft, opacity: k }}>{text}</div>;
  if (tarz === 'sinematik') return <div style={{ fontFamily: BODY, fontWeight: 600, fontSize: (tall ? 31 : 26) * u, color: c.ana, opacity: k }}>{text}</div>;
  if (tarz === 'afis') return <div style={{ display: 'inline-block', width: 'fit-content', fontFamily: BODY, fontWeight: 800, fontSize: (tall ? 34 : 28) * u, padding: `${9 * u}px ${20 * u}px`, background: c.ink, color: c.bg, opacity: k > 0 ? 1 : 0, transform: `rotate(-1.5deg) translateX(${(1 - k) * -60}px)` }}>{text}</div>;
  return <div style={{ display: 'inline-flex', alignItems: 'center', gap: 14 * u, fontFamily: BODY, fontWeight: 600, fontSize: (tall ? 34 : 29) * u, color: c.ana, opacity: k, transform: `translateX(${(1 - k) * -30}px)` }}><span style={{ width: 44 * u * k, height: 5 * u, borderRadius: 9, background: c.ana }} />{text}</div>;
}
export function Text({ children, size = 34, at = 0, style }) { const f = useStep(), { c, u, BODY } = useBrand(), k = lerp(f, at, at + 18, 0, 1); return <div style={{ fontFamily: BODY, fontSize: size * u, lineHeight: 1.4, color: c.soft, opacity: k, transform: `translateY(${(1 - k) * 30}px)`, ...style }}>{children}</div>; }

// --- kart, simge, düğme -------------------------------------------------------------------------------------
export function cardStyle({ tarz, c, u }, { a = 0, i = 0 } = {}) { // a: öne çıkma 0-1; i: kaçıncı kart
  if (tarz === 'sade') return { background: 'transparent', borderTop: `${(1.5 + 2.5 * a) * u}px solid ${a > 0.4 ? c.ana : c.line}`, borderRadius: 0 };
  if (tarz === 'sinematik') return { background: `linear-gradient(160deg, rgba(255,255,255,${0.085 + 0.05 * a}), rgba(255,255,255,.03))`, borderRadius: 24 * u, boxShadow: `0 0 0 ${1.5 * u}px ${a > 0.02 ? alpha(c.brand, 0.2 + 0.7 * a) : c.line}, 0 ${30 * u}px ${80 * u}px rgba(0,0,0,.5), 0 0 ${90 * a * u}px ${alpha(c.brand, 0.35 * a)}` };
  if (tarz === 'afis') return { background: c.card, borderRadius: 0, border: `${5 * u}px solid ${c.edge}`, boxShadow: `${(10 + 5 * a) * u}px ${(10 + 5 * a) * u}px 0 ${c.bg === c.brand || a > 0.4 ? (c.bg === c.brand ? c.edge : c.brand) : c.edge}`, rotate: `${[-0.8, 0.7, -0.4, 0.9][i % 4]}deg` };
  return { background: c.card, borderRadius: 32 * u, boxShadow: `0 ${22 * u}px ${56 * u}px ${c.dark ? 'rgba(0,0,0,.35)' : alpha(c.ink, 0.09)}, 0 0 0 ${1.5 + 3.5 * a * u}px ${a > 0.02 ? alpha(c.brand, 0.25 + 0.75 * a) : c.line}` };
}
export const cardInk = ({ c }) => c.cardInk || c.ink, cardSoft = ({ c }) => (c.cardInk ? '#4d443a' : c.soft);
export function IconBox({ ikon, size = 112, a = 0 }) {
  const f = useCurrentFrame(), v = useBrand(), { c, u, tarz } = v, Icon = ICONS[ikon] || ICONS.yildiz, box = { flexShrink: 0, width: size * u, height: size * u, display: 'grid', placeItems: 'center' };
  if (tarz === 'sade') return <div style={{ ...box, width: size * 0.62 * u, justifyItems: 'start', color: c.ana }}><Icon size={size * 0.56 * u} strokeWidth={1.4} /></div>;
  if (tarz === 'sinematik') return <div style={{ ...box, borderRadius: '50%', color: c.ana, border: `${1.5 * u}px solid ${alpha(c.brand, 0.55)}`, background: `radial-gradient(circle, ${alpha(c.brand, 0.28 + 0.2 * a)}, transparent 72%)` }}><Icon size={size * 0.46 * u} strokeWidth={1.6} /></div>;
  if (tarz === 'afis') return <div style={{ ...box, background: c.brand, color: c.on, border: `${5 * u}px solid ${c.edge}`, transform: `rotate(${-3 + 6 * a}deg)` }}><Icon size={size * 0.56 * u} strokeWidth={2.6} /></div>;
  return <div style={{ ...box, borderRadius: size * 0.25 * u, background: `linear-gradient(140deg, ${c.brand}, ${hslToHex([hexToHsl(c.brand)[0] + 16, hexToHsl(c.brand)[1], hexToHsl(c.brand)[2] * 0.82])})`, color: c.on, transform: `scale(${1 + 0.1 * a}) rotate(${Math.sin(f / 3.2) * 9 * a}deg)` }}><Icon size={size * 0.518 * u} strokeWidth={2} /></div>;
}
const Arrow = ({ style }) => <svg viewBox="0 0 24 24" style={style}><path d="M4 2.5 19.5 13l-7 1.2-3.6 6.6z" fill="#fff" stroke="#11141c" strokeWidth="1.5" strokeLinejoin="round" /></svg>;
export function Cta({ text }) { // kapanış düğmesi: belirir, imleç gelir, tıklanır
  const f = useStep(), { fps } = useVideoConfig(), { c, u, tarz, HEAD } = useBrand(), glow = f > 70 ? 0.5 + 0.5 * Math.sin((f - 70) / 7) : 0, s = spring({ frame: f - 26, fps, config: { damping: 13, stiffness: 120 } }), press = lerp(f, 58, 62, 0, 1) - lerp(f, 63, 70, 0, 1), rip = lerp(f, 60, 88, 0, 1), cx = lerp(f, 34, 57, 420, 60, INOUT), cy = lerp(f, 34, 57, 320, 34, INOUT);
  const face = tarz === 'sade' ? { borderRadius: 999, background: c.ink, color: c.bg, fontWeight: 500 } : tarz === 'sinematik' ? { borderRadius: 999, background: `linear-gradient(180deg, ${alpha(c.brand, 0.95)}, ${alpha(c.brand, 0.72)})`, color: c.on, fontWeight: 600, fontSize: 44 * u, boxShadow: `0 0 ${(70 + 50 * glow) * u}px ${alpha(c.brand, 0.55)}, inset 0 ${2 * u}px 0 rgba(255,255,255,.35)` } : tarz === 'afis' ? { borderRadius: 0, background: c.blok, color: c.blokOn, fontWeight: 400, border: `${6 * u}px solid ${c.edge}`, boxShadow: `${12 * u * (1 - press)}px ${12 * u * (1 - press)}px 0 ${c.edge}` } : { borderRadius: 999, background: `linear-gradient(120deg, ${c.brand}, ${hslToHex([hexToHsl(c.brand)[0] + 14, hexToHsl(c.brand)[1], hexToHsl(c.brand)[2] * 0.85])})`, color: c.on, boxShadow: `0 ${20 * u}px ${(60 + 40 * glow) * u}px ${alpha(c.brand, 0.45 + 0.25 * glow)}` };
  return <div style={{ position: 'relative', transform: `scale(${s * (1 - 0.06 * press) * (1 + 0.025 * glow * (tarz === 'enerjik' ? 1 : 0))})` }}>{tarz !== 'afis' && <div style={{ position: 'absolute', inset: -46 * rip * u, borderRadius: 999, border: `${5 * u}px solid ${alpha(c.brand, 0.9 * (1 - rip))}`, opacity: rip > 0 ? 1 : 0 }} />}<div style={{ padding: `${32 * u}px ${70 * u}px`, fontFamily: HEAD, fontWeight: 700, fontSize: 52 * u, position: 'relative', overflow: 'hidden', whiteSpace: 'nowrap', ...face }}>{text}<Glare at={76} len={24} o={0.55} /><Glare at={126} len={24} o={0.55} /></div><Arrow style={{ position: 'absolute', right: -cx * u + 100 * u, bottom: -cy * u, width: 64 * u, height: 64 * u, opacity: lerp(f, 32, 38, 0, 1), filter: 'drop-shadow(0 6px 10px rgba(0,0,0,.35))' }} /></div>;
}

// --- site görüntüleri -----------------------------------------------------------------------------------------
// Kaydırmanın başlangıcı ve bitişi: bölümün biraz üstünden başlar, bölüme yerleşir
export const place = (page, sec, viewH) => { const max = Math.max(0, page.h - viewH), b = page.bolumler?.[sec], y = b ? b.y - Math.max(24, Math.min(110, (viewH - Math.min(b.h, viewH)) / 2)) : 0, to = Math.min(max, Math.max(0, y)); return [to < 40 ? 0 : Math.max(0, to - 620), to < 40 ? Math.min(max, 130) : to]; };
export function Shot({ page, sec, w, h, css, D, at = 6, zoom = 1 }) { // css: çerçevede görünen sayfa genişliği (piksel)
  const f = useCurrentFrame(), { base } = useBrand(), k = w / css, viewH = h / k, [a, b] = place(page, sec, viewH), y = b > 135 ? lerp(f, at, at + 34, a, b, INOUT) + lerp(f, at + 34, D, 0, 26, Easing.linear) : lerp(f, at + 10, D, a, b, Easing.inOut(Easing.sin));
  return <div style={{ position: 'relative', width: w, height: h, overflow: 'hidden', background: '#fff' }}><div style={{ width: w, height: h, transform: `scale(${lerp(f, at + 50, at + 78, 1, zoom, INOUT)})`, transformOrigin: `${(page.bolumler?.[sec]?.x ?? 0) > 0.24 ? 46 : 14}% 28%` }}><Img src={`${base}/${page.dosya}`} style={{ position: 'absolute', width: page.w * k, height: page.h * k, left: -((page.w - css) / 2) * k, top: 0, transform: `translateY(${-Math.min(y, Math.max(0, page.h - viewH)) * k}px)`, maxWidth: 'none' }} /></div></div>;
}
const frameOf = ({ tarz, c, u }, soft) => (tarz === 'sade' ? { borderRadius: 16 * u, boxShadow: `0 ${30 * u}px ${80 * u}px rgba(20,20,40,.13), 0 0 0 1.5px ${c.line}` } : tarz === 'afis' ? { borderRadius: 0, border: `${6 * u}px solid ${c.edge}`, boxShadow: `${18 * u}px ${18 * u}px 0 ${c.bg === c.brand ? c.edge : c.brand}` } : tarz === 'sinematik' ? { borderRadius: 20 * u, boxShadow: `0 0 ${140 * u}px ${alpha(c.brand, 0.32)}, 0 ${70 * u}px ${140 * u}px rgba(0,0,0,.8), 0 0 0 1.5px rgba(255,255,255,.2)` } : soft);
export function Browser({ page, sec, w, h, css, D, at = 4, tilt = 1, cursor = true }) {
  const f = useCurrentFrame(), { fps } = useVideoConfig(), v = useBrand(), { c, u, site, tarz, BODY } = v, s = spring({ frame: f - at, fps, config: { damping: 19, stiffness: 85, mass: 0.9 } }), bar = 62 * u, drift = lerp(f, 0, D, 0, 1, Easing.linear), cx = lerp(f, at + 20, at + 48, w * 0.92, w * 0.44, INOUT), cy = lerp(f, at + 20, at + 48, h * 0.9, h * 0.34, INOUT), press = lerp(f, at + 50, at + 54, 0, 1) - lerp(f, at + 55, at + 61, 0, 1), rip = lerp(f, at + 52, at + 74, 0, 1), turn = tarz === 'enerjik' ? tilt * (-7 + 9 * drift) : tarz === 'sinematik' ? tilt * (-15 + 17 * drift) : 0, lean = tarz === 'sade' || tarz === 'afis' ? 0 : 1;
  return (
    <div style={{ perspective: 2200, position: 'relative', rotate: tarz === 'afis' ? '-1.2deg' : undefined }}>
      {tarz === 'enerjik' && [2, 1].map((j) => { const g = spring({ frame: f - at - 5 - j * 4, fps, config: { damping: 17, stiffness: 70 } }); return <div key={j} style={{ position: 'absolute', inset: 0, borderRadius: 26 * u, background: `linear-gradient(135deg, ${alpha(j > 1 ? c.ikinci : c.brand, 0.55)}, ${alpha(c.brand, 0.12)})`, opacity: g * 0.8, transform: `translate(${tilt * j * 20 * u * g}px, ${(-j * 17 + Math.sin(f / 24 + j) * 5) * u * g}px) rotateY(${tilt * (-7 + 9 * drift)}deg) rotateZ(${tilt * j * 1.3 * g}deg)` }} />; })}
      <div style={{ position: 'relative', width: w, transform: `translateY(${(1 - s) * 260}px) rotateX(${lean * ((1 - s) * 24 + 2.5 * tilt * (1 - drift))}deg) rotateY(${turn}deg) scale(${0.96 + 0.045 * drift})`, opacity: Math.min(1, s * 2), borderRadius: 26 * u, overflow: 'hidden', boxShadow: `0 ${60 * u}px ${130 * u}px ${c.dark ? 'rgba(0,0,0,.6)' : alpha(c.ink, 0.24)}, 0 0 0 1.5px ${c.line}`, background: c.card, ...frameOf(v) }}>
        <div style={{ height: bar, display: 'flex', alignItems: 'center', gap: 11 * u, padding: `0 ${24 * u}px`, background: tarz === 'afis' ? c.edge : c.dark ? '#20242e' : '#f1f3f7' }}>
          {['#ff5f57', '#febc2e', '#28c840'].map((q) => <i key={q} style={{ width: 16 * u, height: 16 * u, borderRadius: '50%', background: q }} />)}
          <div style={{ flex: 1, margin: `0 ${50 * u}px 0 ${18 * u}px`, height: 37 * u, borderRadius: 99, background: c.dark ? '#2d323e' : '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: BODY, fontSize: 20 * u, color: c.dark ? '#c6ccd8' : '#5a6275', whiteSpace: 'nowrap', overflow: 'hidden' }}>{`${site.host}${page.yol || ''}`.slice(0, 48)}</div>
        </div>
        <Shot page={page} sec={sec} w={w} h={h} css={css} D={D} at={at + 2} zoom={page.w > 1200 ? 1.2 : 1.07} />
        <Glare at={at + 14} o={0.45} /><Glare at={at + 96} o={0.35} />
        {cursor && f > at + 18 && <><div style={{ position: 'absolute', left: cx - 70 * u * rip, top: bar + cy - 70 * u * rip, width: 140 * u * rip, height: 140 * u * rip, borderRadius: '50%', border: `${5 * u}px solid ${c.brand}`, opacity: rip > 0 ? 1 - rip : 0 }} /><Arrow style={{ position: 'absolute', left: cx, top: bar + cy, width: 52 * u, height: 52 * u, transform: `scale(${1 - 0.18 * press})`, transformOrigin: '20% 10%', filter: 'drop-shadow(0 6px 10px rgba(0,0,0,.35))', opacity: lerp(f, at + 18, at + 24, 0, 1) }} /></>}
      </div>
      {cursor && <Burst at={at + 53} x={cx + 8 * u} y={bar + cy + 6 * u} n={16} power={190 * u} size={15 * u} life={30} colors={[c.brand, c.ikinci]} />}
    </div>
  );
}
export function PhoneBody({ w, at = 4, dir = 1, D, children }) { // telefon gövdesi; ekranı children doldurur
  const f = useCurrentFrame(), { fps } = useVideoConfig(), { c, u, tarz } = useBrand(), s = spring({ frame: f - at, fps, config: { damping: 18, stiffness: 80 } }), h = w * 2.06, p = w * 0.034, q = lerp(f, 0, D, 0, 1, Easing.linear), flat = tarz === 'sade' ? 0 : tarz === 'afis' ? 0 : 1;
  return (
    <div style={{ perspective: 1900, position: 'relative' }}>
      <Rings at={at + 6} x={w / 2} y={h * 0.46} r={h * 0.62} color={c.brand} width={5} />
      <div style={{ width: w, height: h, padding: p, borderRadius: w * 0.15, background: tarz === 'afis' ? c.edge : 'linear-gradient(140deg,#3a3f4b,#0c0e13 40%,#23262f)', boxShadow: tarz === 'afis' ? `${18 * u}px ${18 * u}px 0 ${c.bg === c.brand ? c.ikinci : c.brand}` : `0 ${w * 0.13}px ${w * 0.28}px ${c.dark ? 'rgba(0,0,0,.65)' : alpha(c.ink, 0.3)}, inset 0 0 0 2px rgba(255,255,255,.16)`, transform: `translateY(${(1 - s) * 420}px) rotateY(${flat * dir * (16 - 22 * q)}deg) rotateX(${flat * (4 - 5 * q)}deg) rotateZ(${dir * (1 - s) * 8}deg)`, opacity: Math.min(1, s * 2) }}>
        <div style={{ position: 'relative', borderRadius: w * 0.12, overflow: 'hidden' }}>{children({ w: w - 2 * p, h: h - 2 * p })}<div style={{ position: 'absolute', top: w * 0.025, left: '50%', width: w * 0.27, height: w * 0.072, marginLeft: -w * 0.135, borderRadius: 99, background: '#05060a' }} /><Glare at={at + 22} o={0.4} /></div>
      </div>
    </div>
  );
}
export const Phone = ({ page, sec, w, D, at = 4, dir = 1 }) => <PhoneBody w={w} D={D} at={at} dir={dir}>{(s) => <Shot page={page} sec={sec} w={s.w} h={s.h} css={page.w} D={D} at={at + 10} />}</PhoneBody>;
export function CardShot({ k, w, at = 0, D }) { // siteden alınmış tek kartın net görüntüsü
  const f = useCurrentFrame(), { fps } = useVideoConfig(), v = useBrand(), { base, u, tarz } = v, s = spring({ frame: f - at, fps, config: { damping: 18, stiffness: 90 } }), q = lerp(f, at, D, 0, 1, LINEAR), z = w / k.w, turn = tarz === 'enerjik' || tarz === 'sinematik' ? 1 : 0;
  return <div style={{ perspective: 2000 }}><div style={{ width: w, height: k.h * z, overflow: 'hidden', opacity: Math.min(1, s * 2), transform: `translateY(${(1 - s) * 220}px) scale(${0.72 + 0.28 * s}) rotateY(${turn * (10 - 14 * q)}deg) rotateX(${turn * (5 - 6 * q)}deg)`, ...frameOf(v, { boxShadow: `0 ${50 * u}px ${120 * u}px ${v.c.dark ? 'rgba(0,0,0,.65)' : alpha(v.c.ink, 0.26)}, 0 0 0 1.5px ${v.c.line}` }), borderRadius: tarz === 'afis' ? 0 : Math.max(k.r * z, 10 * u), position: 'relative' }}><Img src={`${base}/${k.dosya}`} style={{ width: '100%', display: 'block', transform: `scale(${1 + 0.05 * q})` }} /><Glare at={at + 20} o={0.35} /></div></div>;
}

export function Logo({ size, at = 0 }) { // logo, sitede durduğu zemin rengindeki bir kartın üstünde
  const f = useCurrentFrame(), { fps } = useVideoConfig(), { site, base, c, tarz, HEAD, u } = useBrand(), s = spring({ frame: f - at, fps, config: { damping: 14, stiffness: 120 } }), L = site.logo;
  if (!L) return <div style={{ fontFamily: HEAD, fontWeight: 800, fontSize: size * 0.72, color: c.ana, letterSpacing: '-0.03em', transform: `scale(${s})` }}>{site.ad}</div>;
  const r = L.w / L.h, h = Math.min(size, (size * 4.6) / r), plain = L.zemin && Math.abs(hexToHsl(L.zemin)[2] - hexToHsl(c.bg)[2]) < 0.06 && /svg|png|webp/.test(L.dosya) && L.seffaf;
  return <div style={{ display: 'inline-flex', padding: plain ? 0 : `${size * 0.34}px ${size * 0.46}px`, borderRadius: tarz === 'afis' ? 0 : size * 0.36, border: tarz === 'afis' && !plain ? `${6 * u}px solid ${c.edge}` : undefined, background: plain ? 'none' : L.zemin, boxShadow: plain ? 'none' : tarz === 'afis' ? `${12 * u}px ${12 * u}px 0 ${c.edge}` : `0 ${size * 0.2}px ${size * 0.5}px ${c.dark ? 'rgba(0,0,0,.5)' : alpha(c.ink, 0.16)}, 0 0 0 1.5px ${c.line}`, transform: `scale(${s}) rotate(${(1 - s) * -6}deg)` }}><Img src={`${base}/${L.dosya}`} style={{ height: h, width: h * r, objectFit: 'contain' }} /></div>;
}
export const pageOf = (site, id, tall) => { const p = site.sayfalar.find((x) => x.id === id) || site.sayfalar[0]; return tall && p.dar ? { ...p, ...p.dar } : p; }; // dikey videoda dar pencere görüntüsü
export const Center = ({ children, gap, style }) => <AbsoluteFill style={{ alignItems: 'center', justifyContent: 'center', flexDirection: 'column', gap, ...style }}>{children}</AbsoluteFill>;
export const itemPage = (site, q) => { const p = site.sayfalar.find((x) => x.id === q.sayfa) || site.sayfalar[0]; return { page: p, k: p.bolumler[q.bolum]?.parcalar?.[q.parca] }; };

// --- altyazı ----------------------------------------------------------------------------------------------
// Anlatımın altyazısı: en çok altı sözcük, söylenen sözcük belirginleşir
export function captionGroups(shots) {
  const out = []; for (const s of shots) { let g = null; for (const w of s.words) { if (!g || g.w.length >= 6 || g.n + w.text.length > 34) { g = { w: [], n: 0, start: w.start }; out.push(g); } g.w.push(w); g.n += w.text.length + 1; g.end = w.end; if (/[.!?…:]$/.test(w.text)) g.n = 99; } }
  out.forEach((g, i) => { g.to = Math.min(g.end + 0.5, out[i + 1]?.start ?? 1e9); }); return out;
}
export function Captions({ shots }) {
  const t = useCurrentFrame() / BRAND_FPS, { u, tall, W, H, c, tarz, BODY } = useBrand(), groups = React.useMemo(() => captionGroups(shots), [shots]), g = groups.find((x) => t >= x.start - 0.06 && t < x.to); if (!g) return null;
  const box = tarz === 'sade' ? { background: '#ffffff', color: c.ink, borderRadius: 999, boxShadow: `0 0 0 1.5px ${c.line}, 0 ${10 * u}px ${30 * u}px rgba(20,20,40,.08)`, fontWeight: 600 } : tarz === 'sinematik' ? { background: 'rgba(5,5,8,.62)', color: '#fff', borderRadius: 14 * u, fontWeight: 500 } : tarz === 'afis' ? { background: COAL, color: PAPER, borderRadius: 0, fontWeight: 700, rotate: '-0.8deg' } : { background: 'rgba(10,13,22,.84)', color: '#fff', borderRadius: 20 * u };
  return <div style={{ position: 'absolute', left: 0, right: 0, top: H * (tall ? 0.795 : 0.885), display: 'flex', justifyContent: 'center' }}><div style={{ maxWidth: W * 0.88, padding: `${17 * u}px ${34 * u}px`, fontFamily: BODY, fontWeight: 600, fontSize: (tall ? 43 : 37) * u, lineHeight: 1.3, textAlign: 'center', opacity: lerp(t, g.start - 0.06, g.start + 0.06, 0, 1, LINEAR), ...box }}>{g.w.map((w, i) => <span key={i} style={{ opacity: t >= w.start - 0.05 ? 1 : 0.5 }}>{w.text}{i < g.w.length - 1 ? ' ' : ''}</span>)}</div></div>;
}
