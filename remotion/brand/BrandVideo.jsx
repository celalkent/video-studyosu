// Marka Stüdyosu: bir web sitesinin tanıtım videosu. Sahneler sitenin gerçek ekran görüntüleri, logosu ve renkleriyle kurulur.
// props: { site, cekimler, shots (scripts/brand-sound.js zamanlaması), base (görüntülerin adresi), ses, altyazi, tarz, dil }
// Ortak parçalar kit.jsx, zeminler backdrops.jsx, sahneler scenes.jsx ve scenesNew.jsx, geçişler motion.jsx içindedir.
import React from 'react';
import { AbsoluteFill, Audio, Easing, Sequence, useCurrentFrame, useVideoConfig } from 'remotion';
import { Backdrop } from './backdrops';
import { BRAND_FPS, Captions, Ctx, LINEAR, Stage, TAIL, captionGroups, ensureFonts, familyOf, hexToHsl, hslToHex, lerp, sceneTheme, themeOf, useBrand } from './kit';
import { LOOKS } from './looks';
import { Marquee, WIPE_LEN, COVER, Wipe, covered, transitionOf } from './motion';
import { Closing, Features, Hook, Mobile, Opening, Quote, Screen, Stat, Steps, Tour } from './scenes';
import { BeforeAfter, CloseUp, Compare, Notify, Question } from './scenesNew';

export { BRAND_FPS, captionGroups };
const VIEWS = { acilis: Opening, kanca: Hook, ekran: Screen, mobil: Mobile, ozellikler: Features, adimlar: Steps, sayi: Stat, alinti: Quote, tur: Tour, kapanis: Closing, yakin: CloseUp, oncesonra: BeforeAfter, bildirim: Notify, soru: Question, karsilastirma: Compare };
const ENTER_COUNT = 4; // Title'ın giriş biçimleri

// Kendi zemini olan sahne: zemin, sahneyle birlikte gelir ve gider
function Own({ c, D, first, last, marquee, children }) {
  const f = useCurrentFrame(), v = useBrand(), cut = v.tarz === 'afis'; // afişte zemin geçişin arkasında bir anda değişir
  return <Ctx.Provider value={{ ...v, c }}><AbsoluteFill style={{ opacity: cut ? 1 : Math.min(first ? 1 : lerp(f, 0, 9, 0, 1), last ? 1 : 1 - lerp(f, D, D + TAIL, 0, 1, Easing.linear)) }}><Backdrop />{marquee && <Marquee text={v.site.ad} color={c.ink} font={v.HEAD} o={0.09} />}</AbsoluteFill>{children}</Ctx.Provider>;
}

export function BrandVideo({ site, cekimler, shots, base, ses, altyazi, tarz = 'enerjik', dil = 'tr' }) {
  ensureFonts(tarz); const { width: W, height: H, durationInFrames: N } = useVideoConfig(), f = useCurrentFrame(), c = React.useMemo(() => themeOf(site.renk, tarz), [site, tarz]), seed = [...site.host].reduce((n, x) => n + x.charCodeAt(0), 0), gec = (i) => (i < cekimler.length ? transitionOf(i, seed, cekimler[i].tip, tarz, LOOKS[tarz].gecis) : null), tall = H > W, [bh, bs, bl] = hexToHsl(c.brand), shade = hslToHex([bh, bs, bl * 0.93]), value = { site, base, c, tall, W, H, u: Math.min(W, H) / 1080, tarz, dil, ...familyOf(tarz) }, tail = tarz === 'afis' ? 0 : TAIL;
  return (
    <Ctx.Provider value={value}><AbsoluteFill><Backdrop />
      {cekimler.map((q, i) => {
        const from = Math.round(shots[i].from * BRAND_FPS), D = Math.round(shots[i].to * BRAND_FPS) - from, V = VIEWS[q.tip], last = i === cekimler.length - 1, own = sceneTheme(tarz, site.renk, q.tip, i), stage = <Stage D={last ? D + 99 : D} inn={gec(i)} out={gec(i + 1)}><V q={q} D={D} n={q.duzen || 0} /></Stage>;
        return <Sequence key={i} from={from} durationInFrames={D + (last ? 0 : tail)}><Ctx.Provider value={{ ...value, i, stil: (i + seed) % ENTER_COUNT }}>{own ? <Own c={own} D={D} first={!i} last={last} marquee={tarz === 'enerjik' && q.tip !== 'alinti'}>{stage}</Own> : stage}</Ctx.Provider></Sequence>;
      })}
      {cekimler.map((q, i) => { const k = gec(i); return covered(k) && <Sequence key={`g${i}`} from={Math.max(0, Math.round(shots[i].from * BRAND_FPS) - COVER)} durationInFrames={WIPE_LEN}><Wipe kind={k} colors={[c.ikinci, c.brand, c.dark ? c.card : c.ink]} shade={shade} /></Sequence>; })}
      {altyazi !== false && <Captions shots={shots} />}
      {tarz !== 'sinematik' && <div style={{ position: 'absolute', left: 0, bottom: 0, height: (tarz === 'sade' ? 4 : tarz === 'afis' ? 14 : 8) * value.u, width: `${(f / N) * 100}%`, background: tarz === 'sade' ? c.ana : tarz === 'afis' ? c.brand : `linear-gradient(90deg, ${c.brand}, ${c.ikinci})` }} />}
      <AbsoluteFill style={{ background: '#000', opacity: lerp(f, N - 12, N - 1, 0, 1, LINEAR) }} />{ses && <Audio src={ses} />}
    </AbsoluteFill></Ctx.Provider>
  );
}
