import React from 'react';
import { AbsoluteFill, Img, Sequence, useCurrentFrame, useVideoConfig } from 'remotion';
import { castPositions } from '../engine/castLayout';

// Mankenler (kullanıcının yüklediği karakter görselleri) için 2B katman.
// - Durağan görsel; yalnızca hafif nefes alma (dikey ölçek), hafif sallanma (alt ortadan dönme) ve sahne boyunca
//   yavaş yaklaşma uygulanır. Ağız ve göz hareketi YOK: tek görselde ağzın yeri tahmin edilmez (ayrı katman
//   tanımlı değil).
// - Ölçek her videoda aynıdır: yükseklik formatın sabit oranı (layout.castH), genişlik görselin en-boy oranından.
//   Çok geniş bir görsel yalnızca kendi alanına (ekranın %46'sı) sığacak kadar küçültülür. Ölçek karakter sayısına
//   bağlı değildir: aynı görsel aynı formatta her videoda aynı boyuttadır.
// - Yerleşim: sahnede tek karakter görünüyorsa ortada; iki karakter görünüyorsa seçim sırasına göre solda/sağda.
// mankens: { order: [id], byId: { [id]: { name, poses: { [poseId]: { src, width, height } } } } }
export function mankenBox(layout, aspect) {
  const maxH = layout.castH * 1.15;
  const maxW = layout.width * 0.46;
  const h = Math.min(maxH, maxW / Math.max(0.05, aspect));
  return { w: h * aspect, h };
}

const Figure = ({ pose, box, x, bottom, seed, len, layout }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const t = frame / fps;
  const breathe = 1 + 0.008 * Math.sin((2 * Math.PI * t) / 3.6 + seed);
  const sway = 0.6 * Math.sin((2 * Math.PI * t) / 5.2 + seed * 1.7);
  const zoom = 1 + 0.035 * Math.min(1, Math.max(0, frame / Math.max(1, len)));
  return (
    <div style={{ position: 'absolute', left: layout.width * x - box.w / 2, top: bottom - box.h, width: box.w, height: box.h, transformOrigin: '50% 100%', transform: `scale(${zoom}) rotate(${sway}deg) scaleY(${breathe})` }}>
      <Img src={pose.src} style={{ width: '100%', height: '100%', objectFit: 'contain' }} />
    </div>
  );
};

export const MankenLayer = ({ mankens, scenes, timing, opacities, xfadeFrames, layout, hidden = false }) => {
  if (hidden || !mankens || !mankens.order || !mankens.order.length) return null;
  const bottom = layout.floor + 10 * layout.u;
  const last = timing.scenes.length - 1;
  return (
    <>
      {timing.scenes.map((sc, i) => {
        const len = sc.endFrame - sc.startFrame + (i < last ? xfadeFrames : 0);
        // sahnede görünenler, seçim sırasıyla (soldan sağa)
        const items = ((scenes[i] && scenes[i].manken) || []).filter((m) => mankens.byId[m.id] && mankens.byId[m.id].poses[m.pose])
          .sort((a, b) => mankens.order.indexOf(a.id) - mankens.order.indexOf(b.id));
        const xs = castPositions(items.length, layout.castSpread);
        return (
          <Sequence key={i} from={sc.startFrame} durationInFrames={Math.max(1, len)} layout="none">
            <AbsoluteFill style={{ opacity: opacities[i] }}>
              {items.map((m, k) => {
                const pose = mankens.byId[m.id].poses[m.pose];
                const box = mankenBox(layout, pose.width / pose.height);
                return <Figure key={m.id} pose={pose} box={box} x={xs[k]} bottom={bottom} seed={mankens.order.indexOf(m.id) * 2.3} len={len} layout={layout} />;
              })}
            </AbsoluteFill>
          </Sequence>
        );
      })}
    </>
  );
};
