// Marka Stüdyosu: bir web sitesinin tanıtım videosu. Sahneler sitenin gerçek ekran görüntüleri, logosu ve renkleriyle kurulur.
// props: { site, cekimler, shots (scripts/brand-render.js zamanlaması), base (görüntülerin adresi), ses, altyazi, dil }
import React from 'react';
import { AbsoluteFill, Audio, Easing, Img, Sequence, continueRender, delayRender, interpolate, spring, staticFile, useCurrentFrame, useVideoConfig } from 'remotion';
import { ICONS } from './icons';
import { Beams, Burst, COVER, Glare, Marquee, Rings, Shapes, WIPE_LEN, Wipe, transitionOf } from './motion';
import { contrast, hexToHsl, hslToHex, alpha } from '../theme';

export const BRAND_FPS = 30;
const OUT = Easing.bezier(0.16, 1, 0.3, 1), INOUT = Easing.bezier(0.65, 0, 0.35, 1);
const lerp = (f, a, b, x, y, easing = OUT) => interpolate(f, [a, b], [x, y], { easing, extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
const Ctx = React.createContext(null), useBrand = () => React.useContext(Ctx);

let fonts = false;
function ensureFonts() {
  if (fonts || typeof document === 'undefined') return; fonts = true; const h = delayRender('Yazı tipleri');
  Promise.all([['MarkaBaslik', 'Jost.ttf', '100 900'], ['MarkaMetin', 'Rubik.ttf', '300 900']].map(([n, f, weight]) => new FontFace(n, `url(${staticFile(`fonts/${f}`)})`, { weight }).load().then((x) => document.fonts.add(x)))).catch((e) => console.error('Yazı tipi yüklenemedi', e)).finally(() => continueRender(h));
}
const HEAD = 'MarkaBaslik, sans-serif', BODY = 'MarkaMetin, sans-serif';

// Sitenin renklerinden okunur bir düzen: koyu sitede koyu, açık sitede açık zemin
function themeOf(r) {
  const [h, s] = hexToHsl(r.ana), dark = r.koyu, bg = dark ? hslToHex([h, Math.min(s, 0.45), 0.075]) : hslToHex([h, Math.min(s, 0.5), 0.965]), ink = dark ? '#f7f8fb' : hslToHex([h, Math.min(s, 0.4), 0.11]); let ana = r.ana;
  for (let i = 0; i < 14 && contrast(ana, bg) < 3.2; i++) { const [a, b, l] = hexToHsl(ana); ana = hslToHex([a, b, l + (dark ? 0.045 : -0.045)]); } // vurgu yazıları zeminde seçilsin
  return { dark, bg, ink, ana, brand: r.ana, on: contrast('#ffffff', r.ana) >= 2.9 ? '#ffffff' : '#101318', ikinci: r.ikinci || hslToHex([h + 38, Math.min(0.9, s + 0.1), dark ? 0.6 : 0.55]), soft: dark ? '#aab1c2' : hslToHex([h, 0.14, 0.38]), card: dark ? hslToHex([h, Math.min(s, 0.35), 0.13]) : '#ffffff', line: dark ? 'rgba(255,255,255,.12)' : 'rgba(15,20,40,.09)' };
}

// Kanca, rakam ve yorum sahneleri zıt zeminde durur: açık sitede koyu, koyu sitede marka renginde
const POP = ['kanca', 'sayi', 'alinti'];
function popTheme(r) {
  if (!r.koyu) return themeOf({ ...r, koyu: true }); const [h, s, l] = hexToHsl(r.ana), bg = hslToHex([h, s, Math.min(l, 0.46)]), on = contrast('#ffffff', bg) >= 3 ? '#ffffff' : '#101318';
  return { ...themeOf(r), bg, ink: on, ana: on, soft: on, ikinci: on, brand: hslToHex([h + 24, s, Math.min(0.72, l + 0.16)]) };
}
function Pop({ D, first, marquee, children }) {
  const f = useCurrentFrame(), v = useBrand(), c = React.useMemo(() => popTheme(v.site.renk), [v.site]);
  return <Ctx.Provider value={{ ...v, c }}><AbsoluteFill style={{ opacity: Math.min(first ? 1 : lerp(f, 0, 9, 0, 1), 1 - lerp(f, D, D + TAIL, 0, 1, Easing.linear)) }}><Backdrop />{marquee && <Marquee text={v.site.ad} color={c.ink} font={HEAD} o={0.09} />}</AbsoluteFill>{children}</Ctx.Provider>;
}

function Backdrop() {
  const f = useCurrentFrame(), { width: W, height: H } = useVideoConfig(), { c } = useBrand(), R = Math.max(W, H), blob = (x, y, r, col, a, k) => <div style={{ position: 'absolute', left: x * W - r + Math.sin(f / 95 + k) * 70, top: y * H - r + Math.cos(f / 120 + k * 2) * 60, width: r * 2, height: r * 2, borderRadius: '50%', background: `radial-gradient(circle, ${alpha(col, a)} 0%, ${alpha(col, a * 0.45)} 38%, ${alpha(col, 0)} 70%)` }} />;
  return (
    <AbsoluteFill style={{ background: c.bg, overflow: 'hidden' }}>
      {blob(0.12, 0.1, R * 0.42, c.brand, c.dark ? 0.42 : 0.26, 0)}{blob(0.95, 0.52, R * 0.36, c.ikinci, c.dark ? 0.26 : 0.2, 2)}{blob(0.25, 1.0, R * 0.4, c.brand, c.dark ? 0.3 : 0.17, 4)}
      <div style={{ position: 'absolute', inset: -80, backgroundImage: `radial-gradient(${c.dark ? 'rgba(255,255,255,.13)' : 'rgba(20,30,60,.12)'} 1.6px, transparent 1.7px)`, backgroundSize: '44px 44px', transform: `translateY(${-(f * 0.35) % 44}px)`, maskImage: 'radial-gradient(ellipse at 50% 45%, transparent 25%, #000 95%)' }} />
      <Beams c={c} /><Shapes c={c} />
    </AbsoluteFill>
  );
}

// Sahne kabuğu: yumuşak giriş ve çıkış; "savur" geçişinde kamera yana savrulur
const TAIL = 9;
function Stage({ D, inn, out, children }) {
  const f = useCurrentFrame(), { W } = useBrand(), i = lerp(f, 0, 14, 0, 1), o = lerp(f, D - 3, D + TAIL, 0, 1, INOUT);
  if (inn === 'savur' || out === 'savur') { const a = inn === 'savur' ? 1 - i : 0, b = out === 'savur' ? lerp(f, D - 5, D + TAIL, 0, 1, Easing.in(Easing.cubic)) : 0, e = out === 'savur' ? b : o; return <AbsoluteFill style={{ opacity: Math.min(i * 1.6, 1) * (1 - e), transform: `translateX(${a * W * 0.5 - b * W * 0.6}px) skewX(${(a - b) * -7}deg) scale(${1 - 0.05 * (a + b)})`, filter: a + b > 0.03 ? `blur(${(a + b) * 14}px)` : undefined }}>{children}</AbsoluteFill>; }
  return <AbsoluteFill style={{ opacity: Math.min(i * 1.6, 1) * (1 - o), transform: `translateY(${-o * 60}px) scale(${1 - 0.03 * o})`, filter: o > 0.02 ? `blur(${o * 10}px)` : undefined }}>{children}</AbsoluteFill>;
}

// Sözcük sözcük gelen başlık; geliş biçimi sahneden sahneye değişir (stil). *yıldızlı* sözcük marka renginde ve fosforlu kalemle çizilir
const ENTER = [(k) => ({ transform: `translateY(${(1 - k) * 115}%) rotate(${(1 - k) * 5}deg)` }), (k) => ({ transform: `scale(${1 + (1 - k) * 0.7})`, opacity: k, filter: k < 0.99 ? `blur(${(1 - k) * 18}px)` : undefined }), (k) => ({ transform: `perspective(700px) rotateX(${(1 - k) * -95}deg)`, opacity: Math.min(1, k * 2) }), (k) => ({ transform: `translateX(${(1 - k) * -60}%) skewX(${(1 - k) * 18}deg)`, opacity: k })];
function Title({ text, size, at = 0, align = 'left', width, weight = 700, color }) {
  const f = useCurrentFrame(), { c, W, stil = 0 } = useBrand(), len = text.replace(/\*/g, '').length, long = Math.max(...text.split(/\s+/).map((w) => w.length)), room = typeof width === 'number' ? width : W * 0.8, fs = Math.min(size * (len > 46 ? 0.72 : len > 30 ? 0.85 : 1), room / (long * 0.6)); let on = false; // en uzun sözcük satıra sığar
  return (
    <div style={{ fontFamily: HEAD, fontWeight: weight, fontSize: fs, lineHeight: 1.08, letterSpacing: '-0.022em', color: color || c.ink, textAlign: align, width, textWrap: 'balance' }}>
      {text.split(/\s+/).map((w, i) => { const open = w.startsWith('*'); if (open) on = true; const hot = on; if (/\*[.,!?:;]*$/.test(w)) on = false; const k = lerp(f, at + i * 2.4, at + i * 2.4 + 18, 0, 1); return <span key={i} style={{ display: 'inline-block', overflow: stil ? 'visible' : 'hidden', verticalAlign: 'top', padding: '0.06em 0.02em 0.16em', margin: '-0.06em 0 -0.16em', marginRight: '0.25em' }}><span style={{ display: 'inline-block', transformOrigin: 'left bottom', ...ENTER[stil](k), ...(hot ? { color: c.ana, backgroundImage: `linear-gradient(${alpha(c.ikinci, 0.34)}, ${alpha(c.ikinci, 0.34)})`, backgroundRepeat: 'no-repeat', backgroundPosition: '0 88%', backgroundSize: `${lerp(f, at + 18 + i * 2.4, at + 38 + i * 2.4, 0, 100, INOUT)}% 26%` } : {}) }}>{w.replace(/\*/g, '')}</span></span>; })}
    </div>
  );
}
function Kicker({ text, at = 0 }) {
  const f = useCurrentFrame(), { c, u, tall } = useBrand(), k = lerp(f, at, at + 16, 0, 1); if (!text) return null;
  return <div style={{ display: 'inline-flex', alignItems: 'center', gap: 14 * u, fontFamily: BODY, fontWeight: 600, fontSize: (tall ? 34 : 29) * u, color: c.ana, opacity: k, transform: `translateX(${(1 - k) * -30}px)` }}><span style={{ width: 44 * u * k, height: 5 * u, borderRadius: 9, background: c.ana }} />{text}</div>;
}

// Kaydırmanın başlangıcı ve bitişi: bölümün biraz üstünden başlar, bölüme yerleşir
const place = (page, sec, viewH) => { const max = Math.max(0, page.h - viewH), b = page.bolumler?.[sec], y = b ? b.y - Math.max(24, Math.min(110, (viewH - Math.min(b.h, viewH)) / 2)) : 0, to = Math.min(max, Math.max(0, y)); return [to < 40 ? 0 : Math.max(0, to - 620), to < 40 ? Math.min(max, 130) : to]; };
function Shot({ page, sec, w, h, css, D, at = 6, zoom = 1 }) { // css: çerçevede görünen sayfa genişliği (piksel)
  const f = useCurrentFrame(), { base } = useBrand(), k = w / css, viewH = h / k, [a, b] = place(page, sec, viewH), y = b > 135 ? lerp(f, at, at + 34, a, b, INOUT) + lerp(f, at + 34, D, 0, 26, Easing.linear) : lerp(f, at + 10, D, a, b, Easing.inOut(Easing.sin));
  return <div style={{ position: 'relative', width: w, height: h, overflow: 'hidden', background: '#fff' }}><div style={{ width: w, height: h, transform: `scale(${lerp(f, at + 50, at + 78, 1, zoom, INOUT)})`, transformOrigin: `${(page.bolumler?.[sec]?.x ?? 0) > 0.24 ? 46 : 14}% 28%` }}><Img src={`${base}/${page.dosya}`} style={{ position: 'absolute', width: page.w * k, height: page.h * k, left: -((page.w - css) / 2) * k, top: 0, transform: `translateY(${-Math.min(y, Math.max(0, page.h - viewH)) * k}px)`, maxWidth: 'none' }} /></div></div>;
}
function Browser({ page, sec, w, h, css, D, at = 4, tilt = 1, cursor = true }) {
  const f = useCurrentFrame(), { fps } = useVideoConfig(), { c, u, site } = useBrand(), s = spring({ frame: f - at, fps, config: { damping: 19, stiffness: 85, mass: 0.9 } }), bar = 62 * u, drift = lerp(f, 0, D, 0, 1, Easing.linear), cx = lerp(f, at + 20, at + 48, w * 0.92, w * 0.44, INOUT), cy = lerp(f, at + 20, at + 48, h * 0.9, h * 0.34, INOUT), press = lerp(f, at + 50, at + 54, 0, 1) - lerp(f, at + 55, at + 61, 0, 1), rip = lerp(f, at + 52, at + 74, 0, 1);
  return (
    <div style={{ perspective: 2200, position: 'relative' }}>
      {[2, 1].map((j) => { const g = spring({ frame: f - at - 5 - j * 4, fps, config: { damping: 17, stiffness: 70 } }); return <div key={j} style={{ position: 'absolute', inset: 0, borderRadius: 26 * u, background: `linear-gradient(135deg, ${alpha(j > 1 ? c.ikinci : c.brand, 0.55)}, ${alpha(c.brand, 0.12)})`, opacity: g * 0.8, transform: `translate(${tilt * j * 20 * u * g}px, ${(-j * 17 + Math.sin(f / 24 + j) * 5) * u * g}px) rotateY(${tilt * (-7 + 9 * drift)}deg) rotateZ(${tilt * j * 1.3 * g}deg)` }} />; })}
      <div style={{ position: 'relative', width: w, transform: `translateY(${(1 - s) * 260}px) rotateX(${(1 - s) * 24 + 2.5 * tilt * (1 - drift)}deg) rotateY(${tilt * (-7 + 9 * drift)}deg) scale(${0.96 + 0.045 * drift})`, opacity: Math.min(1, s * 2), borderRadius: 26 * u, overflow: 'hidden', boxShadow: `0 ${60 * u}px ${130 * u}px ${c.dark ? 'rgba(0,0,0,.6)' : alpha(c.ink, 0.24)}, 0 0 0 1.5px ${c.line}`, background: c.card }}>
        <div style={{ height: bar, display: 'flex', alignItems: 'center', gap: 11 * u, padding: `0 ${24 * u}px`, background: c.dark ? '#20242e' : '#f1f3f7' }}>
          {['#ff5f57', '#febc2e', '#28c840'].map((q) => <i key={q} style={{ width: 16 * u, height: 16 * u, borderRadius: '50%', background: q }} />)}
          <div style={{ flex: 1, margin: `0 ${50 * u}px 0 ${18 * u}px`, height: 37 * u, borderRadius: 99, background: c.dark ? '#2d323e' : '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: BODY, fontSize: 20 * u, color: c.dark ? '#c6ccd8' : '#5a6275', whiteSpace: 'nowrap', overflow: 'hidden' }}>{`${site.host}${page.yol || ''}`.slice(0, 48)}</div>
        </div>
        <Shot page={page} sec={sec} w={w} h={h} css={css} D={D} at={at + 2} zoom={page.w > 1200 ? 1.2 : 1.07} />
        <Glare at={at + 14} o={0.45} /><Glare at={at + 96} o={0.35} />
        {cursor && f > at + 18 && <><div style={{ position: 'absolute', left: cx - 70 * u * rip, top: bar + cy - 70 * u * rip, width: 140 * u * rip, height: 140 * u * rip, borderRadius: '50%', border: `${5 * u}px solid ${c.brand}`, opacity: rip > 0 ? 1 - rip : 0 }} /><svg viewBox="0 0 24 24" style={{ position: 'absolute', left: cx, top: bar + cy, width: 52 * u, height: 52 * u, transform: `scale(${1 - 0.18 * press})`, transformOrigin: '20% 10%', filter: 'drop-shadow(0 6px 10px rgba(0,0,0,.35))', opacity: lerp(f, at + 18, at + 24, 0, 1) }}><path d="M4 2.5 19.5 13l-7 1.2-3.6 6.6z" fill="#fff" stroke="#11141c" strokeWidth="1.5" strokeLinejoin="round" /></svg></>}
      </div>
      {cursor && <Burst at={at + 53} x={cx + 8 * u} y={bar + cy + 6 * u} n={16} power={190 * u} size={15 * u} life={30} colors={[c.brand, c.ikinci]} />}
    </div>
  );
}
function Phone({ page, sec, w, D, at = 4, dir = 1 }) {
  const f = useCurrentFrame(), { fps } = useVideoConfig(), { c } = useBrand(), s = spring({ frame: f - at, fps, config: { damping: 18, stiffness: 80 } }), h = w * 2.06, p = w * 0.034, q = lerp(f, 0, D, 0, 1, Easing.linear);
  return (
    <div style={{ perspective: 1900, position: 'relative' }}>
      <Rings at={at + 6} x={w / 2} y={h * 0.46} r={h * 0.62} color={c.brand} width={5} />
      <div style={{ width: w, height: h, padding: p, borderRadius: w * 0.15, background: 'linear-gradient(140deg,#3a3f4b,#0c0e13 40%,#23262f)', boxShadow: `0 ${w * 0.13}px ${w * 0.28}px ${c.dark ? 'rgba(0,0,0,.65)' : alpha(c.ink, 0.3)}, inset 0 0 0 2px rgba(255,255,255,.16)`, transform: `translateY(${(1 - s) * 420}px) rotateY(${dir * (16 - 22 * q)}deg) rotateX(${4 - 5 * q}deg) rotateZ(${dir * (1 - s) * 8}deg)`, opacity: Math.min(1, s * 2) }}>
        <div style={{ position: 'relative', borderRadius: w * 0.12, overflow: 'hidden' }}><Shot page={page} sec={sec} w={w - 2 * p} h={h - 2 * p} css={page.w} D={D} at={at + 10} /><div style={{ position: 'absolute', top: w * 0.025, left: '50%', width: w * 0.27, height: w * 0.072, marginLeft: -w * 0.135, borderRadius: 99, background: '#05060a' }} /><Glare at={at + 22} o={0.4} /></div>
      </div>
    </div>
  );
}

function Logo({ size, at = 0 }) { // logo, sitede durduğu zemin rengindeki bir kartın üstünde
  const f = useCurrentFrame(), { fps } = useVideoConfig(), { site, base, c } = useBrand(), s = spring({ frame: f - at, fps, config: { damping: 14, stiffness: 120 } }), L = site.logo;
  if (!L) return <div style={{ fontFamily: HEAD, fontWeight: 800, fontSize: size * 0.72, color: c.ana, letterSpacing: '-0.03em', transform: `scale(${s})` }}>{site.ad}</div>;
  const r = L.w / L.h, h = Math.min(size, (size * 4.6) / r), plain = L.zemin && Math.abs(hexToHsl(L.zemin)[2] - hexToHsl(c.bg)[2]) < 0.06 && /svg|png|webp/.test(L.dosya) && L.seffaf;
  return <div style={{ display: 'inline-flex', padding: plain ? 0 : `${size * 0.34}px ${size * 0.46}px`, borderRadius: size * 0.36, background: plain ? 'none' : L.zemin, boxShadow: plain ? 'none' : `0 ${size * 0.2}px ${size * 0.5}px ${c.dark ? 'rgba(0,0,0,.5)' : alpha(c.ink, 0.16)}, 0 0 0 1.5px ${c.line}`, transform: `scale(${s}) rotate(${(1 - s) * -6}deg)` }}><Img src={`${base}/${L.dosya}`} style={{ height: h, width: h * r, objectFit: 'contain' }} /></div>;
}
const pageOf = (site, id, tall) => { const p = site.sayfalar.find((x) => x.id === id) || site.sayfalar[0]; return tall && p.dar ? { ...p, ...p.dar } : p; }; // dikey videoda dar pencere görüntüsü
const Center = ({ children, gap, style }) => <AbsoluteFill style={{ alignItems: 'center', justifyContent: 'center', flexDirection: 'column', gap, ...style }}>{children}</AbsoluteFill>;

// --- sahneler ----------------------------------------------------------------------------------------------
function Opening({ q, D }) {
  const f = useCurrentFrame(), { c, u, tall, W, H, site } = useBrand(), k = lerp(f, 0, 26, 0, 1, INOUT);
  return <><AbsoluteFill style={{ background: `linear-gradient(135deg, ${c.brand}, ${c.ikinci})`, clipPath: `circle(${Math.hypot(W, H) * 0.56 * (1 - k)}px at 50% 46%)` }} /><Marquee text={site.ad} color={c.ink} font={HEAD} o={0.07} /><Rings at={9} x={W / 2} y={H * 0.4} r={W * (tall ? 0.75 : 0.42)} color={c.brand} width={5 * u} /><Burst at={11} x={W / 2} y={H * 0.4} n={38} power={(tall ? 560 : 640) * u} size={20 * u} life={52} colors={[c.brand, c.ikinci, c.ink]} /><Center gap={52 * u} style={{ paddingBottom: tall ? 160 : 60 }}><Logo size={(tall ? 170 : 150) * u} at={8} /><Title text={q.baslik} size={(tall ? 104 : 96) * u} at={20} align="center" width={W * (tall ? 0.86 : 0.74)} />{q.alt && <div style={{ fontFamily: BODY, fontSize: 38 * u, lineHeight: 1.4, color: c.soft, textAlign: 'center', width: W * (tall ? 0.78 : 0.55), textWrap: 'balance', opacity: lerp(f, 34, 52, 0, 1), transform: `translateY(${lerp(f, 34, 52, 30, 0)}px)` }}>{q.alt}</div>}</Center></>;
}
function Hook({ q, D }) {
  const f = useCurrentFrame(), { c, u, tall, W } = useBrand();
  return <AbsoluteFill style={{ justifyContent: 'center', padding: `0 ${W * 0.08}px ${tall ? 130 : 40}px` }}><div style={{ transform: `scale(${1 + 0.05 * (f / D)})`, transformOrigin: 'left center' }}><Title text={q.baslik} size={(tall ? 148 : 146) * u} width={W * 0.84} weight={800} /><div style={{ marginTop: 46 * u, height: 12 * u, width: lerp(f, 16, 44, 0, 260 * u), borderRadius: 99, background: `linear-gradient(90deg, ${c.brand}, ${c.ikinci})` }} /></div></AbsoluteFill>;
}
function Screen({ q, D }) {
  const { u, tall, W, H, site } = useBrand(), page = pageOf(site, q.sayfa, tall), head = <div style={{ display: 'flex', flexDirection: 'column', gap: 18 * u }}><Kicker text={q.ust} at={4} /><Title text={q.baslik} size={(tall ? 82 : 74) * u} at={6} width={tall ? W * 0.86 : W * 0.27} /></div>;
  if (tall) return <><div style={{ position: 'absolute', left: W * 0.07, top: H * 0.09 }}>{head}</div><div style={{ position: 'absolute', left: W * 0.045, top: H * 0.255 }}><Browser page={page} sec={q.bolum} w={W * 0.91} h={H * 0.485} css={Math.min(page.w, 1100)} D={D} /></div></>;
  return <><div style={{ position: 'absolute', left: W * 0.045, top: 0, bottom: 70, display: 'flex', alignItems: 'center' }}>{head}</div><div style={{ position: 'absolute', right: W * 0.035, top: H * 0.095 }}><Browser page={page} sec={q.bolum} w={W * 0.625} h={H * 0.68} css={page.w} D={D} /></div></>;
}
function Mobile({ q, D }) {
  const { u, tall, W, H, site } = useBrand(), page = site.mobil, second = page.bolumler.length > 3 ? Math.min(page.bolumler.length - 1, q.bolum + 2) : null;
  if (tall) return <><div style={{ position: 'absolute', left: W * 0.07, top: H * 0.085 }}><Kicker text={q.ust} at={2} /><div style={{ height: 16 }} /><Title text={q.baslik} size={82 * u} at={6} width={W * 0.86} /></div><div style={{ position: 'absolute', left: W * 0.5 - W * 0.255, top: H * 0.235 }}><Phone page={page} sec={q.bolum} w={W * 0.51} D={D} /></div></>;
  return <><div style={{ position: 'absolute', left: W * 0.08, top: 0, bottom: 60, display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: 20 * u }}><Kicker text={q.ust} at={2} /><Title text={q.baslik} size={92 * u} at={6} width={W * 0.4} /></div><div style={{ position: 'absolute', left: W * 0.54, top: H * 0.07 }}><Phone page={page} sec={q.bolum} w={H * 0.39} D={D} /></div>{second != null && <div style={{ position: 'absolute', left: W * 0.76, top: H * 0.15 }}><Phone page={page} sec={second} w={H * 0.36} D={D} at={12} dir={-1} /></div>}</>;
}
function Features({ q, D }) {
  const f = useCurrentFrame(), { fps } = useVideoConfig(), { c, u, tall, W, H } = useBrand(), n = q.maddeler.length, step = Math.min(16, (D * 0.5) / n), t0 = 14 + n * step + 10, turn = Math.max(14, (D - t0) / n);
  return (
    <AbsoluteFill style={{ padding: `${tall ? H * 0.1 : H * 0.11}px ${W * 0.07}px 0` }}><Kicker text={q.ust} /><div style={{ height: 14 }} /><Title text={q.baslik} size={(tall ? 88 : 80) * u} at={4} width={W * 0.86} />
      <div style={{ display: 'grid', gridTemplateColumns: tall ? '1fr' : `repeat(${n}, 1fr)`, gap: 28 * u, marginTop: (tall ? 66 : 58) * u }}>
        {q.maddeler.map((m, i) => { const s = spring({ frame: f - 14 - i * step, fps, config: { damping: 16, stiffness: 105 } }), Icon = ICONS[m.ikon] || ICONS.yildiz, a = lerp(f, t0 + i * turn, t0 + i * turn + 10, 0, 1) - lerp(f, t0 + (i + 1) * turn, t0 + (i + 1) * turn + 10, 0, 1); return (
          <div key={i} style={{ display: 'flex', flexDirection: tall ? 'row' : 'column', alignItems: tall ? 'center' : 'flex-start', gap: 32 * u, padding: `${(tall ? (n > 3 ? 40 : 54) : 42) * u}px ${38 * u}px`, borderRadius: 32 * u, background: c.card, boxShadow: `0 ${22 * u}px ${56 * u}px ${c.dark ? 'rgba(0,0,0,.35)' : alpha(c.ink, 0.09)}, 0 0 0 ${1.5 + 3.5 * a * u}px ${a > 0.02 ? alpha(c.brand, 0.25 + 0.75 * a) : c.line}`, opacity: Math.min(1, s * 1.5), position: 'relative', overflow: 'hidden', transform: `perspective(1400px) translate(${tall ? (1 - s) * (i % 2 ? -260 : 260) : 0}px, ${(tall ? 0 : (1 - s) * 160) - 8 * a * u}px) rotateY(${tall ? (1 - s) * (i % 2 ? 40 : -40) : 0}deg) rotateX(${tall ? 0 : (1 - s) * -45}deg) scale(${0.94 + 0.06 * s + 0.025 * a})` }}><Glare at={t0 + i * turn} len={20} o={c.dark ? 0.16 : 0.6} />
            <div style={{ flexShrink: 0, width: 112 * u, height: 112 * u, borderRadius: 28 * u, display: 'grid', placeItems: 'center', background: `linear-gradient(140deg, ${c.brand}, ${hslToHex([hexToHsl(c.brand)[0] + 16, hexToHsl(c.brand)[1], hexToHsl(c.brand)[2] * 0.82])})`, color: c.on, transform: `scale(${1 + 0.1 * a}) rotate(${Math.sin(f / 3.2) * 9 * a}deg)` }}><Icon size={58 * u} strokeWidth={2} /></div>
            <div><div style={{ fontFamily: HEAD, fontWeight: 700, fontSize: 48 * u, lineHeight: 1.12, color: c.ink, letterSpacing: '-0.012em' }}>{m.baslik}</div>{m.metin && <div style={{ marginTop: 10 * u, fontFamily: BODY, fontSize: (tall ? 34 : 31) * u, lineHeight: 1.38, color: c.soft }}>{m.metin}</div>}</div>
          </div>); })}
      </div></AbsoluteFill>
  );
}
function Steps({ q, D }) {
  const f = useCurrentFrame(), { fps } = useVideoConfig(), { c, u, tall, W, H } = useBrand(), n = q.maddeler.length, step = (D * 0.62) / n, line = lerp(f, 14, 14 + step * (n - 1) + 14, 0, 1, INOUT), r = 104 * u;
  return (
    <AbsoluteFill style={{ padding: `${tall ? H * 0.11 : H * 0.14}px ${W * 0.08}px 0` }}><Kicker text={q.ust} /><div style={{ height: 14 }} /><Title text={q.baslik} size={(tall ? 88 : 80) * u} at={4} width={W * 0.84} />
      <div style={{ position: 'relative', display: 'flex', flexDirection: tall ? 'column' : 'row', gap: tall ? 96 * u : 40 * u, marginTop: 90 * u }}>
        <div style={{ position: 'absolute', borderRadius: 9, background: `linear-gradient(${tall ? 180 : 90}deg, ${c.brand}, ${c.ikinci})`, ...(tall ? { left: r / 2 - 3, top: r / 2, width: 6, height: `calc((100% - ${r}px) * ${line})` } : { top: r / 2 - 3, left: r / 2, height: 6, width: `calc((100% - ${100 / n}%) * ${line})` }) }} />
        {q.maddeler.map((m, i) => { const s = spring({ frame: f - 12 - i * step, fps, config: { damping: 13, stiffness: 130 } }), k = lerp(f, 18 + i * step, 34 + i * step, 0, 1); return (
          <div key={i} style={{ position: 'relative', flex: 1, display: 'flex', flexDirection: tall ? 'row' : 'column', gap: 36 * u, alignItems: tall ? 'center' : 'flex-start' }}><div style={{ position: 'relative', flexShrink: 0, width: r, height: r, borderRadius: '50%', display: 'grid', placeItems: 'center', background: c.brand, color: c.on, fontFamily: HEAD, fontWeight: 800, fontSize: 54 * u, transform: `scale(${s})`, boxShadow: `0 0 0 ${12 * u}px ${c.bg}` }}>{i + 1}<Rings at={14 + i * step} x={r / 2} y={r / 2} r={r * 1.5} color={c.brand} n={2} width={4 * u} /></div><Burst at={14 + i * step} x={r / 2} y={r / 2} n={12} power={150 * u} size={13 * u} life={26} colors={[c.brand, c.ikinci]} /><div style={{ opacity: k, transform: `translateX(${(1 - k) * 40}px)` }}><div style={{ fontFamily: HEAD, fontWeight: 700, fontSize: 54 * u, lineHeight: 1.12, color: c.ink }}>{m.baslik}</div>{m.metin && <div style={{ marginTop: 8 * u, fontFamily: BODY, fontSize: 32 * u, lineHeight: 1.38, color: c.soft }}>{m.metin}</div>}</div></div>); })}
      </div></AbsoluteFill>
  );
}
function Stat({ q }) { // yalnız baştaki sayı artar; "2M+", "%98" gibi ekler olduğu gibi kalır
  const f = useCurrentFrame(), { c, u, tall, W, H, site } = useBrand(), m = q.sayi.match(/^(\D*)([\d.,]+)(.*)$/s), raw = m?.[2] || '', own = raw.match(/[.,](?=\d{3}(\D|$))/)?.[0], sep = own || (/^\d{5,}$/.test(raw) ? (site.dil === 'tr' ? '.' : ',') : null), plain = own ? raw.split(own).join('') : raw, dec = plain.match(/[.,](\d+)$/)?.[1].length || 0, mark = plain.match(/[.,]/)?.[0], k = lerp(f, 6, 40, 0, 1); let shown = q.sayi; // 12500 → 12.500
  if (m && (k < 1 || (sep && !own))) { const v = (Number(plain.replace(',', '.')) * k).toFixed(dec), [a, b] = v.split('.'); shown = `${m[1]}${sep ? a.replace(/\B(?=(\d{3})+$)/g, sep) : a}${b ? mark + b : ''}${m[3]}`; } const fs = Math.min((tall ? 330 : 340) * u, (W * 0.88) / ((q.sayi.length + (sep && !own ? 0.6 : 0)) * 0.56));
  return <><Burst at={39} x={W / 2} y={H * 0.44} n={54} power={(tall ? 620 : 760) * u} size={24 * u} life={60} colors={[c.brand, c.ikinci, c.ana, c.ink]} /><Center gap={26 * u} style={{ paddingBottom: tall ? 120 : 40 }}>{[0, 1, 2].map((i) => { const r = lerp(f, 6 + i * 7, 60 + i * 9, 0, 1); return <div key={i} style={{ position: 'absolute', width: 1050 * u * r, height: 1050 * u * r, borderRadius: '50%', border: `${3 * u}px solid ${alpha(c.brand, 0.5 * (1 - r))}` }} />; })}<Kicker text={q.ust} /><div style={{ fontFamily: HEAD, fontWeight: 800, fontSize: fs, lineHeight: 1, letterSpacing: '-0.045em', fontVariantNumeric: 'tabular-nums', backgroundImage: `linear-gradient(120deg, ${c.ana}, ${c.ikinci})`, WebkitBackgroundClip: 'text', color: 'transparent', padding: '0 .06em .04em', transform: `scale(${lerp(f, 0, 24, 0.7, 1) + 0.09 * (lerp(f, 37, 41, 0, 1) - lerp(f, 41, 54, 0, 1))})` }}>{shown}</div><Title text={q.baslik} size={70 * u} at={18} align="center" width={W * 0.8} /></Center></>;
}
function Quote({ q }) {
  const f = useCurrentFrame(), { c, u, tall, W } = useBrand(), n = q.alinti.length, size = (n > 150 ? 74 : n > 90 ? 92 : 108) * u; // uzun metinde Title kendisi küçültür
  return <AbsoluteFill style={{ justifyContent: 'center', padding: `0 ${W * (tall ? 0.09 : 0.14)}px ${tall ? 130 : 40}px` }}><div style={{ fontFamily: HEAD, fontWeight: 800, fontSize: 330 * u, lineHeight: 0.7, height: 150 * u, color: c.brand, opacity: lerp(f, 0, 14, 0, 1), transform: `translateY(${lerp(f, 0, 18, 50, 0)}px)` }}>“</div><Title text={q.alinti} size={size} at={6} weight={600} width="100%" /><div style={{ marginTop: 44 * u, display: 'flex', alignItems: 'center', gap: 20 * u, fontFamily: BODY, fontWeight: 600, fontSize: 34 * u, color: c.soft, opacity: lerp(f, 30, 46, 0, 1) }}><span style={{ width: 60 * u, height: 5 * u, borderRadius: 9, background: c.brand }} />{q.kisi}</div></AbsoluteFill>;
}
function Tour({ q, D }) { // sitenin sayfaları üst üste kartlar hâlinde açılır
  const f = useCurrentFrame(), { fps } = useVideoConfig(), { c, u, tall, W, H, site, base } = useBrand(), P = site.sayfalar.slice(0, 5), n = P.length, w = tall ? W * 0.7 : W * 0.4, h = w * 0.62;
  return <><div style={{ position: 'absolute', left: W * 0.07, right: W * 0.07, top: H * (tall ? 0.1 : 0.09), textAlign: tall ? 'left' : 'center' }}><Kicker text={q.ust} /><div style={{ height: 12 }} /><Title text={q.baslik} size={(tall ? 88 : 78) * u} at={4} align={tall ? 'left' : 'center'} width="100%" /></div><div style={{ position: 'absolute', inset: 0, perspective: 2400 }}>{P.map((p, i) => { const s = spring({ frame: f - 8 - i * 6, fps, config: { damping: 17, stiffness: 80 } }), o = i - (n - 1) / 2, fl = Math.sin(f / 32 + i) * 7, x = tall ? W * 0.5 - w / 2 + o * W * 0.055 : W * 0.5 - w / 2 + o * W * (0.58 / Math.max(2, n - 1)), y = tall ? H * 0.29 + i * (H * 0.4) / n : H * 0.34 + Math.abs(o) * 26 * u; return <div key={p.id} style={{ position: 'absolute', left: x, top: y + fl + (1 - s) * 700, width: w, height: h, zIndex: tall ? i : 10 - Math.abs(Math.round(o)), borderRadius: 22 * u, overflow: 'hidden', background: '#fff', opacity: Math.min(1, s * 2), transform: tall ? `rotateX(${8 - 6 * (f / D)}deg) rotateZ(${o * 1.6}deg)` : `rotateY(${-o * 13}deg) scale(${1 - Math.abs(o) * 0.06})`, boxShadow: `0 ${30 * u}px ${80 * u}px ${alpha(c.dark ? '#000000' : c.ink, 0.34)}, 0 0 0 1.5px ${c.line}` }}><Img src={`${base}/${p.dosya}`} style={{ width: w, maxWidth: 'none', display: 'block' }} /></div>; })}</div></>;
}
function Closing({ q }) {
  const f = useCurrentFrame(), { fps } = useVideoConfig(), { c, u, tall, W, H, site } = useBrand(), glow = f > 70 ? 0.5 + 0.5 * Math.sin((f - 70) / 7) : 0, s = spring({ frame: f - 26, fps, config: { damping: 13, stiffness: 120 } }), press = lerp(f, 58, 62, 0, 1) - lerp(f, 63, 70, 0, 1), rip = lerp(f, 60, 88, 0, 1), cx = lerp(f, 34, 57, 420, 60, INOUT), cy = lerp(f, 34, 57, 320, 34, INOUT);
  return <><Marquee text={site.ad} color={c.ink} font={HEAD} o={0.07} /><Center gap={50 * u} style={{ paddingBottom: tall ? 170 : 50 }}><Logo size={(tall ? 150 : 124) * u} at={2} /><Title text={q.baslik} size={(tall ? 104 : 96) * u} at={10} align="center" width={W * (tall ? 0.86 : 0.7)} weight={800} /><div style={{ position: 'relative', transform: `scale(${s * (1 - 0.06 * press) * (1 + 0.025 * glow)})` }}><div style={{ position: 'absolute', inset: -46 * rip * u, borderRadius: 999, border: `${5 * u}px solid ${alpha(c.brand, 0.9 * (1 - rip))}`, opacity: rip > 0 ? 1 : 0 }} /><div style={{ padding: `${32 * u}px ${70 * u}px`, borderRadius: 999, background: `linear-gradient(120deg, ${c.brand}, ${hslToHex([hexToHsl(c.brand)[0] + 14, hexToHsl(c.brand)[1], hexToHsl(c.brand)[2] * 0.85])})`, color: c.on, fontFamily: HEAD, fontWeight: 700, fontSize: 52 * u, position: 'relative', overflow: 'hidden', boxShadow: `0 ${20 * u}px ${(60 + 40 * glow) * u}px ${alpha(c.brand, 0.45 + 0.25 * glow)}` }}>{q.buton}<Glare at={76} len={24} o={0.55} /><Glare at={126} len={24} o={0.55} /></div><svg viewBox="0 0 24 24" style={{ position: 'absolute', right: -cx * u + 100 * u, bottom: -cy * u, width: 64 * u, height: 64 * u, opacity: lerp(f, 32, 38, 0, 1), filter: 'drop-shadow(0 6px 10px rgba(0,0,0,.35))' }}><path d="M4 2.5 19.5 13l-7 1.2-3.6 6.6z" fill="#fff" stroke="#11141c" strokeWidth="1.5" strokeLinejoin="round" /></svg></div><div style={{ fontFamily: BODY, fontWeight: 500, fontSize: 44 * u, color: c.soft, letterSpacing: '0.01em', opacity: lerp(f, 40, 56, 0, 1) }}>{site.host}</div></Center>{[0.08, 0.92].map((x, i) => <Burst key={x} at={62 + i * 5} x={W * x} y={H * 0.72} n={34} power={(tall ? 700 : 820) * u} size={22 * u} life={64} up={1.1} colors={[c.brand, c.ikinci, c.ink]} />)}</>;
}
const VIEWS = { acilis: Opening, kanca: Hook, ekran: Screen, mobil: Mobile, ozellikler: Features, adimlar: Steps, sayi: Stat, alinti: Quote, tur: Tour, kapanis: Closing };

// Anlatımın altyazısı: en çok altı sözcük, söylenen sözcük belirginleşir
export function captionGroups(shots) {
  const out = []; for (const s of shots) { let g = null; for (const w of s.words) { if (!g || g.w.length >= 6 || g.n + w.text.length > 34) { g = { w: [], n: 0, start: w.start }; out.push(g); } g.w.push(w); g.n += w.text.length + 1; g.end = w.end; if (/[.!?…:]$/.test(w.text)) g.n = 99; } }
  out.forEach((g, i) => { g.to = Math.min(g.end + 0.5, out[i + 1]?.start ?? 1e9); }); return out;
}
function Captions({ shots }) {
  const t = useCurrentFrame() / BRAND_FPS, { u, tall, W, H } = useBrand(), groups = React.useMemo(() => captionGroups(shots), [shots]), g = groups.find((x) => t >= x.start - 0.06 && t < x.to); if (!g) return null;
  return <div style={{ position: 'absolute', left: 0, right: 0, top: H * (tall ? 0.795 : 0.885), display: 'flex', justifyContent: 'center' }}><div style={{ maxWidth: W * 0.88, padding: `${17 * u}px ${34 * u}px`, borderRadius: 20 * u, background: 'rgba(10,13,22,.84)', fontFamily: BODY, fontWeight: 600, fontSize: (tall ? 43 : 37) * u, lineHeight: 1.3, textAlign: 'center', color: '#fff', opacity: lerp(t, g.start - 0.06, g.start + 0.06, 0, 1, Easing.linear) }}>{g.w.map((w, i) => <span key={i} style={{ opacity: t >= w.start - 0.05 ? 1 : 0.5 }}>{w.text}{i < g.w.length - 1 ? ' ' : ''}</span>)}</div></div>;
}

export function BrandVideo({ site, cekimler, shots, base, ses, altyazi }) {
  ensureFonts(); const { width: W, height: H, durationInFrames: N } = useVideoConfig(), f = useCurrentFrame(), c = React.useMemo(() => themeOf(site.renk), [site]), seed = [...site.host].reduce((n, x) => n + x.charCodeAt(0), 0), gec = (i) => (i < cekimler.length ? transitionOf(i, seed, cekimler[i].tip) : null), tall = H > W, [bh, bs, bl] = hexToHsl(c.brand), shade = hslToHex([bh, bs, bl * 0.93]), value = { site, base, c, tall, W, H, u: Math.min(W, H) / 1080 };
  return (
    <Ctx.Provider value={value}><AbsoluteFill><Backdrop />
      {cekimler.map((q, i) => { const from = Math.round(shots[i].from * BRAND_FPS), D = Math.round(shots[i].to * BRAND_FPS) - from, V = VIEWS[q.tip], last = i === cekimler.length - 1, wrap = { inn: gec(i), out: gec(i + 1) }; return <Sequence key={i} from={from} durationInFrames={D + (last ? 0 : TAIL)}><Ctx.Provider value={{ ...value, stil: (i + seed) % ENTER.length }}>{POP.includes(q.tip) ? <Pop D={D} first={!i} marquee={q.tip !== 'alinti'}><Stage D={D} {...wrap}><V q={q} D={D} /></Stage></Pop> : <Stage D={last ? D + 99 : D} {...wrap}><V q={q} D={D} /></Stage>}</Ctx.Provider></Sequence>; })}
      {cekimler.map((q, i) => { const k = gec(i); return k && k !== 'savur' && <Sequence key={`g${i}`} from={Math.max(0, Math.round(shots[i].from * BRAND_FPS) - COVER)} durationInFrames={WIPE_LEN}><Wipe kind={k} colors={[c.ikinci, c.brand, c.dark ? c.card : c.ink]} shade={shade} /></Sequence>; })}
      {altyazi !== false && <Captions shots={shots} />}
      <div style={{ position: 'absolute', left: 0, bottom: 0, height: 8 * value.u, width: `${(f / N) * 100}%`, background: `linear-gradient(90deg, ${c.brand}, ${c.ikinci})` }} />
      <AbsoluteFill style={{ background: '#000', opacity: lerp(f, N - 12, N - 1, 0, 1, Easing.linear) }} />{ses && <Audio src={ses} />}
    </AbsoluteFill></Ctx.Provider>
  );
}
