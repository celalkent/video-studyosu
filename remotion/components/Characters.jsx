import React from 'react';
import { useCurrentFrame, useVideoConfig } from 'remotion';
import { Detail, ShadeContext, Vol, useShade } from '../engine/shading';
import { DETAIL } from '../theme';
import { HUMANS, geometry, rigFor } from '../engine/rig';

// Projeye özgü, düz geometrik şekillerden oluşan karakter seti (dış kaynak veya telifli çizim yok).
// Hangi karakterlerin çizileceğini LLM'in tasarım planı belirler (remotion/catalog.js).
// Her karakterin 3 pozu var: idle (durağan), talk (konuşan), gesture (eliyle/kanadıyla anlatan).
//
// 2.5D engine: the geometry below is the same for every renderer, so every character keeps its identity.
// <Vol> lays light-oriented form shading, texture and rim light over a shape and <Detail> adds facial depth,
// folds, ears, hair strands… only when a shading level is provided (ShadeContext, from the quality preset).
// At level 0 (classic renderer) both render exactly the original flat drawing.
//
// Rig: every rigged character marks its parts with <g id="head|torso|arm_left|arm_right|hand_left|hand_right|mouth">
// and their pivot (data-pivot, from engine/rig.js — the same geometry the drawing uses). The groups carry no
// transform unless an `anim` pose is given (2.5D engine: breath, sway, sprung joints, loudness-driven mouth), so the
// classic renderer still draws exactly the original image.

const WIDE = 'aeâ';
const MID = 'ıiîé';
const ROUND = 'oöuüû';

// Konuşma metnine göre ağız açıklığı: konuşma süresi boyunca metindeki o anki harfe bakar.
export function mouthFor(text, frame, talkFrames) {
  if (!text || frame < 0 || frame >= talkFrames) return { open: 0, round: false, talking: false };
  const chars = Array.from(text.toLocaleLowerCase('tr'));
  const idx = Math.min(chars.length - 1, Math.floor((frame / talkFrames) * chars.length));
  const c = chars[idx];
  const wobble = 0.85 + 0.15 * Math.sin(frame * 1.7);
  if (WIDE.includes(c)) return { open: 1 * wobble, round: false, talking: true };
  if (MID.includes(c)) return { open: 0.55 * wobble, round: false, talking: true };
  if (ROUND.includes(c)) return { open: 0.75 * wobble, round: true, talking: true };
  if (/[\s.,!?;:…-]/.test(c)) return { open: 0, round: false, talking: true };
  return { open: 0.22, round: false, talking: true };
}

// Konuşma süresi: Türkçe konuşma hızına yakın (~16 harf/sn), sahnenin sonuna 0.4 sn kala biter.
export function talkFramesFor(text, sceneFrames, fps) {
  const n = Array.from(String(text || '')).length;
  return Math.max(fps * 0.8, Math.min(sceneFrames - fps * 0.4, (n / 16) * fps));
}

const SILENT = { open: 0, round: false, talking: false };
const f1 = (v) => Math.round(v * 10) / 10;
const SHADOW = DETAIL.shadow;

// --- Yüz parçaları -------------------------------------------------------
const Eyes = ({ cx, cy, gap, r, color, blink, shine }) => {
  const sh = useShade();
  const catchlight = shine || (sh.level >= 2 ? DETAIL.white : null);
  return (
    <g>
      <Detail min={3}>
        {blink > 0.5 ? (
          <g fill={DETAIL.white} fillOpacity="0.85">
            <ellipse cx={cx - gap} cy={cy} rx={r * 1.45} ry={r * 1.3 * blink} />
            <ellipse cx={cx + gap} cy={cy} rx={r * 1.45} ry={r * 1.3 * blink} />
          </g>
        ) : null}
      </Detail>
      <ellipse cx={cx - gap} cy={cy} rx={r} ry={r * blink} fill={color} />
      <ellipse cx={cx + gap} cy={cy} rx={r} ry={r * blink} fill={color} />
      {catchlight && blink > 0.5 ? (
        <g fill={catchlight}>
          <circle cx={cx - gap + r * 0.35} cy={cy - r * 0.35} r={r * 0.3} />
          <circle cx={cx + gap + r * 0.35} cy={cy - r * 0.35} r={r * 0.3} />
        </g>
      ) : null}
      <Detail min={3}>
        {blink > 0.5 ? (
          <g stroke={color} strokeWidth={r * 0.35} strokeLinecap="round" fill="none" strokeOpacity="0.8">
            <path d={`M ${cx - gap - r * 1.5} ${cy - r * 0.9} Q ${cx - gap} ${cy - r * 1.9} ${cx - gap + r * 1.5} ${cy - r * 0.9}`} />
            <path d={`M ${cx + gap - r * 1.5} ${cy - r * 0.9} Q ${cx + gap} ${cy - r * 1.9} ${cx + gap + r * 1.5} ${cy - r * 0.9}`} />
          </g>
        ) : null}
      </Detail>
    </g>
  );
};

const Mouth = ({ cx, cy, w, mouth, color }) => {
  if (mouth.open < 0.08) return <path d={`M ${cx - w / 2} ${cy} q ${w / 2} ${w * 0.22} ${w} 0`} stroke={color} strokeWidth={3.2} fill="none" strokeLinecap="round" />;
  const rx = mouth.round ? w * 0.28 : w * 0.5;
  const ry = Math.max(2, w * 0.42 * mouth.open);
  return (
    <g>
      <ellipse cx={cx} cy={cy + ry * 0.3} rx={rx} ry={ry} fill={color} />
      <Detail min={2}>
        {ry > 4 ? <ellipse cx={cx} cy={cy + ry * 0.85} rx={rx * 0.55} ry={ry * 0.32} fill={DETAIL.lips} fillOpacity="0.85" /> : null}
      </Detail>
    </g>
  );
};

const Brows = ({ cx, cy, gap, w, color, lift }) => (
  <g stroke={color} strokeWidth={3} strokeLinecap="round">
    <line x1={cx - gap - w / 2} y1={cy - lift} x2={cx - gap + w / 2} y2={cy - lift - 2} />
    <line x1={cx + gap - w / 2} y1={cy - lift - 2} x2={cx + gap + w / 2} y2={cy - lift} />
  </g>
);

const Glasses = ({ cx, cy, gap, r, color }) => (
  <g stroke={color} strokeWidth={3} fill="none">
    <Detail min={2}>
      <g fill={DETAIL.white} fillOpacity="0.16" stroke="none">
        <circle cx={cx - gap} cy={cy} r={r} />
        <circle cx={cx + gap} cy={cy} r={r} />
      </g>
    </Detail>
    <circle cx={cx - gap} cy={cy} r={r} />
    <circle cx={cx + gap} cy={cy} r={r} />
    <line x1={cx - gap + r} y1={cy} x2={cx + gap - r} y2={cy} />
    <Detail min={2}>
      <path d={`M ${cx - gap - r * 0.5} ${cy - r * 0.45} l ${r * 0.35} ${-r * 0.25} M ${cx + gap - r * 0.5} ${cy - r * 0.45} l ${r * 0.35} ${-r * 0.25}`} stroke={DETAIL.white} strokeOpacity="0.7" strokeWidth={2} />
    </Detail>
  </g>
);

const Face = ({ cx, cy, r, mouth, blink, talking, ink, glasses, cheeks, shine, human }) => {
  const gap = r * 0.4;
  return (
    <g>
      {human ? (
        <Detail min={2}>
          {/* eye sockets and nose: soft shadow shapes give the face depth without outlines */}
          <ellipse cx={cx - gap} cy={cy - r * 0.04} rx={r * 0.2} ry={r * 0.14} fill={SHADOW} fillOpacity="0.07" />
          <ellipse cx={cx + gap} cy={cy - r * 0.04} rx={r * 0.2} ry={r * 0.14} fill={SHADOW} fillOpacity="0.07" />
          <path d={`M ${cx + r * 0.02} ${cy + r * 0.08} q ${r * 0.1} ${r * 0.16} ${-r * 0.04} ${r * 0.24}`} stroke={SHADOW} strokeOpacity="0.3" strokeWidth={2.4} fill="none" strokeLinecap="round" />
          <ellipse cx={cx - r * 0.01} cy={cy + r * 0.3} rx={r * 0.09} ry={r * 0.04} fill={SHADOW} fillOpacity="0.12" />
          {!cheeks ? (
            <g fill={DETAIL.blush} fillOpacity="0.2">
              <circle cx={cx - r * 0.6} cy={cy + r * 0.34} r={r * 0.16} />
              <circle cx={cx + r * 0.6} cy={cy + r * 0.34} r={r * 0.16} />
            </g>
          ) : null}
        </Detail>
      ) : null}
      <Brows cx={cx} cy={cy - r * 0.22} gap={gap} w={r * 0.36} color={ink} lift={talking ? 6 : 3} />
      <Eyes cx={cx} cy={cy} gap={gap} r={r * 0.11} color={ink} blink={blink} shine={shine} />
      {glasses ? <Glasses cx={cx} cy={cy} gap={gap} r={r * 0.24} color={ink} /> : null}
      {cheeks ? (
        <g fill={cheeks} fillOpacity="0.45">
          <circle cx={cx - r * 0.62} cy={cy + r * 0.38} r={r * 0.15} />
          <circle cx={cx + r * 0.62} cy={cy + r * 0.38} r={r * 0.15} />
        </g>
      ) : null}
      <g id="mouth" data-pivot={`${f1(cx)} ${f1(cy + r * 0.5)}`}><Mouth cx={cx} cy={cy + r * 0.5} w={r * 0.5} mouth={mouth} color={ink} /></g>
    </g>
  );
};

// Kol: omuzdan dönen yuvarlatılmış dikdörtgen. side: 'left' | 'right' (rig parça kimlikleri arm_*, hand_*).
// wrist: rig modunda bilek açısı (derece); verilmezse el eskisi gibi çizilir (dönüşüm ve başparmak yok).
const Arm = ({ x, y, len, w, angle, color, hand, side = 'left', wrist }) => (
  <g id={`arm_${side}`} data-pivot={`${f1(x)} ${f1(y)}`} transform={`rotate(${angle} ${x} ${y})`}>
    <Vol form="cyl" tex="fabric"><rect x={x - w / 2} y={y} width={w} height={len} rx={w / 2} fill={color} /></Vol>
    <Detail min={2}>
      <rect x={x - w / 2} y={y + len - w * 0.95} width={w} height={w * 0.28} fill={SHADOW} fillOpacity="0.16" />
      <path d={`M ${x - w * 0.3} ${y + len * 0.45} q ${w * 0.3} ${w * 0.25} ${w * 0.6} 0`} stroke={SHADOW} strokeOpacity="0.16" strokeWidth={2} fill="none" />
    </Detail>
    <g id={`hand_${side}`} data-pivot={`${f1(x)} ${f1(y + len)}`} transform={wrist !== undefined ? `rotate(${f1(wrist)} ${x} ${y + len})` : undefined}>
      <Vol form="skin" rim={false}><circle cx={x} cy={y + len} r={w * 0.62} fill={hand} /></Vol>
      {wrist !== undefined ? <Vol form="skin" rim={false}><ellipse cx={x + (side === 'left' ? 1 : -1) * w * 0.5} cy={y + len - w * 0.18} rx={w * 0.2} ry={w * 0.34} fill={hand} /></Vol> : null}
    </g>
  </g>
);

// --- İnsanlar ------------------------------------------------------------
// HUMANS (yaş, saç, kıyafet) ve geometry(age) engine/rig.js'te: rig pivotları aynı geometriden çıkar.

const Hair = ({ kind, h, color, back }) => {
  const { x, y, r } = h;
  if (back) {
    if (kind === 'long') return (
      <g>
        <Vol form="cyl" rim={false}><path d={`M ${x - r * 1.08} ${y - r * 0.1} Q ${x - r * 1.2} ${y + r * 1.9} ${x - r * 0.4} ${y + r * 1.75} L ${x + r * 0.4} ${y + r * 1.75} Q ${x + r * 1.2} ${y + r * 1.9} ${x + r * 1.08} ${y - r * 0.1} Z`} fill={color} /></Vol>
        <Detail min={2}>
          <path d={`M ${x - r * 0.7} ${y + r * 0.2} Q ${x - r * 0.8} ${y + r * 1.2} ${x - r * 0.45} ${y + r * 1.7} M ${x + r * 0.7} ${y + r * 0.2} Q ${x + r * 0.8} ${y + r * 1.2} ${x + r * 0.45} ${y + r * 1.7}`} stroke={SHADOW} strokeOpacity="0.2" strokeWidth={3} fill="none" />
        </Detail>
      </g>
    );
    if (kind === 'pony') return <Vol form="sphere" rim={false}><path d={`M ${x + r * 0.8} ${y - r * 0.6} q ${r * 0.9} ${r * 0.2} ${r * 0.55} ${r * 1.5} q ${-r * 0.2} ${-r * 0.7} ${-r * 0.7} ${-r * 0.9} z`} fill={color} /></Vol>;
    return null;
  }
  if (kind === 'bald') return (
    <g fill={color}>
      <Vol form="sphere" rim={false}><ellipse cx={x - r * 0.92} cy={y - r * 0.05} rx={r * 0.2} ry={r * 0.38} fill={color} /></Vol>
      <Vol form="sphere" rim={false}><ellipse cx={x + r * 0.92} cy={y - r * 0.05} rx={r * 0.2} ry={r * 0.38} fill={color} /></Vol>
    </g>
  );
  const capPath = `M ${x - r * 1.02} ${y - r * 0.05} Q ${x - r} ${y - r * 1.18} ${x} ${y - r * 1.12} Q ${x + r} ${y - r * 1.18} ${x + r * 1.02} ${y - r * 0.05} Q ${x + r * 0.5} ${y - r * 0.62} ${x - r * 0.1} ${y - r * 0.55} Q ${x - r * 0.7} ${y - r * 0.5} ${x - r * 1.02} ${y - r * 0.05} Z`;
  const cap = (
    <g>
      <Vol form="sphere"><path d={capPath} fill={color} /></Vol>
      <Detail min={2}>
        {/* sheen band across the crown */}
        <path d={`M ${x - r * 0.62} ${y - r * 0.82} Q ${x} ${y - r * 1.06} ${x + r * 0.62} ${y - r * 0.82}`} stroke={DETAIL.white} strokeOpacity="0.22" strokeWidth={r * 0.09} fill="none" strokeLinecap="round" />
      </Detail>
      <Detail min={3}>
        <path d={`M ${x - r * 0.75} ${y - r * 0.45} Q ${x - r * 0.4} ${y - r * 0.9} ${x + r * 0.1} ${y - r * 1.02} M ${x - r * 0.3} ${y - r * 0.56} Q ${x + r * 0.1} ${y - r * 0.95} ${x + r * 0.62} ${y - r * 0.9} M ${x + r * 0.3} ${y - r * 0.58} Q ${x + r * 0.7} ${y - r * 0.8} ${x + r * 0.9} ${y - r * 0.4}`} stroke={SHADOW} strokeOpacity="0.22" strokeWidth={2} fill="none" strokeLinecap="round" />
      </Detail>
    </g>
  );
  if (kind === 'bun') return <g>{cap}<Vol form="sphere"><circle cx={x} cy={y - r * 1.2} r={r * 0.36} fill={color} /></Vol></g>;
  if (kind === 'curly') return (
    <g fill={color}>
      {[-0.9, -0.5, -0.05, 0.4, 0.85].map((f, i) => <Vol key={i} form="sphere" rim={i === 0 || i === 4}><circle cx={x + f * r} cy={y - r * (0.75 + (i % 2) * 0.25)} r={r * 0.36} fill={color} /></Vol>)}
    </g>
  );
  return cap;
};

// anim (2.5D motoru): { head, torso, breath, left, right, wristL, wristR, pointer } — derece / ölçek. Yoksa eski hareket.
const Human = ({ spec, pose, mouth, p, t, blink, seed, idx, anim }) => {
  const g = geometry(spec.age);
  const h = g.head;
  const elder = spec.age === 'elder';
  const skin = p.skins[(seed + idx * 2) % p.skins.length];
  const hair = p.hair[spec.hairColor] || p.hair.dark;
  const top = p.clothes[(idx + 1) % p.clothes.length];
  const bottom = p.clothes[(idx + 2) % p.clothes.length];
  const talking = pose !== 'idle' && mouth.talking;
  const breathe = Math.sin(t * 2.2 + seed) * 2;
  const bob = anim ? 0 : talking ? Math.sin(t * 9) * 2.2 : 0;
  let left = 8 + breathe, right = -8 - breathe;
  if (pose === 'talk') { left = 14 + Math.sin(t * 3) * 7; right = -14 - Math.sin(t * 3 + 1) * 7; }
  if (pose === 'gesture') { left = 16 + Math.sin(t * 2) * 5; right = -128 - Math.sin(t * 5 + seed) * 20; }
  if (anim) { left = anim.left; right = anim.right; }
  const [ty, by, tw, bw] = g.torso;
  // Rig transforms (2.5D only): the upper body leans at the hips, the torso breathes (scale at the hips) and the
  // shoulders and head ride the breath; the head turns at the neck.
  const rig = anim ? rigFor(spec.key) || null : null;
  const hipP = [100, by];
  const lift = anim ? (g.shoulder - by) * (anim.breath - 1) : 0;
  const upperT = anim ? `rotate(${f1(anim.torso * 10) / 10} ${hipP[0]} ${hipP[1]})` : undefined;
  const torsoT = anim ? `translate(${hipP[0]} ${hipP[1]}) scale(${anim.breath.toFixed(4)}) translate(${-hipP[0]} ${-hipP[1]})` : undefined;
  const neck = rig ? rig.pivot.head : [h.x, h.y + h.r * 0.92];
  const headT = anim ? `translate(0 ${f1(lift)}) rotate(${f1(anim.head * 10) / 10} ${neck[0]} ${neck[1]})` : `translate(0 ${bob})`;
  const armT = anim ? `translate(0 ${f1(lift)})` : undefined;
  const pointer = anim ? anim.pointer : spec.pointer && pose === 'gesture';
  const sx = tw / 2 + 4;
  const suit = spec.outfit === 'suit';
  const coat = spec.outfit === 'coat';
  const dress = spec.outfit === 'dress';
  const sleeve = suit ? p.nature.suit : coat ? p.nature.coat : top;
  const legColor = suit ? p.nature.suit : bottom;
  const stoop = elder ? 4 : 0;
  const torsoPath = dress
    ? `M ${100 - tw / 2} ${ty} L ${100 + tw / 2} ${ty} L ${100 + bw * 0.75} ${by + 30} L ${100 - bw * 0.75} ${by + 30} Z`
    : `M ${100 - tw / 2} ${ty} L ${100 + tw / 2} ${ty} L ${100 + bw / 2} ${by} L ${100 - bw / 2} ${by} Z`;
  const torsoFill = dress ? top : coat ? p.nature.coat : suit ? p.nature.suit : top;

  return (
    <g transform={`rotate(${stoop} 100 392)`}>
      {/* bacaklar */}
      {dress ? (
        <g fill={skin}>
          <Vol form="cyl" rim={false}><rect x={100 - 22} y={by} width={16} height={392 - by} rx={7} fill={skin} /></Vol>
          <Vol form="cyl" rim={false}><rect x={106} y={by} width={16} height={392 - by} rx={7} fill={skin} /></Vol>
        </g>
      ) : (
        <g fill={legColor}>
          <Vol form="cyl" tex="fabric"><rect x={100 - g.legW - 3} y={g.hip - 6} width={g.legW} height={392 - g.hip} rx={8} fill={legColor} /></Vol>
          <Vol form="cyl" tex="fabric"><rect x={103} y={g.hip - 6} width={g.legW} height={392 - g.hip} rx={8} fill={legColor} /></Vol>
          <Detail min={2}>
            <path d={`M ${100 - g.legW * 0.5} ${g.hip + (392 - g.hip) * 0.45} q 6 4 12 0 M ${103 + g.legW * 0.3} ${g.hip + (392 - g.hip) * 0.5} q 6 4 12 0`} stroke={SHADOW} strokeOpacity="0.18" strokeWidth={2} fill="none" />
          </Detail>
        </g>
      )}
      <g fill={p.face}>
        <Vol form="sphere" rim={false}><rect x={100 - g.legW - 7} y={384} width={g.legW + 8} height={10} rx={5} fill={p.face} /></Vol>
        <Vol form="sphere" rim={false}><rect x={99} y={384} width={g.legW + 8} height={10} rx={5} fill={p.face} /></Vol>
        <Detail min={2}>
          <rect x={100 - g.legW - 3} y={385.5} width={g.legW * 0.5} height={2.2} rx={1} fill={DETAIL.white} fillOpacity="0.3" />
          <rect x={103} y={385.5} width={g.legW * 0.5} height={2.2} rx={1} fill={DETAIL.white} fillOpacity="0.3" />
        </Detail>
      </g>
      <g transform={upperT}>
      <g transform={anim ? headT : undefined}><Hair kind={spec.hair} h={{ ...h, y: h.y + bob }} color={hair} back /></g>
      <g transform={armT}><Arm x={100 - sx} y={g.shoulder} len={g.armLen} w={g.armW} angle={left} color={sleeve} hand={suit ? p.nature.metal : skin} side="left" wrist={anim ? anim.wristL : undefined} /></g>
      {/* gövde */}
      <g id="torso" data-pivot={`${hipP[0]} ${hipP[1]}`} transform={torsoT}>
      <Vol form="cyl" tex="fabric"><path d={torsoPath} fill={torsoFill} /></Vol>
      <Detail min={2}>
        {/* clothing folds: from the armpits toward the waist, and down the skirt */}
        <path d={`M ${100 - tw / 2 + 6} ${ty + 22} Q ${100 - tw * 0.22} ${ty + (by - ty) * 0.45} ${100 - bw * 0.28} ${by - 6} M ${100 + tw / 2 - 6} ${ty + 22} Q ${100 + tw * 0.22} ${ty + (by - ty) * 0.45} ${100 + bw * 0.28} ${by - 6}`} stroke={SHADOW} strokeOpacity="0.17" strokeWidth={2.6} fill="none" strokeLinecap="round" />
        {dress ? <path d={`M ${100 - bw * 0.35} ${by - 10} l -6 40 M 100 ${by - 6} v 36 M ${100 + bw * 0.35} ${by - 10} l 6 40`} stroke={SHADOW} strokeOpacity="0.16" strokeWidth={2.4} fill="none" strokeLinecap="round" /> : null}
        {!coat && !suit ? <path d={`M ${100 - 14} ${ty} Q 100 ${ty + 18} ${100 + 14} ${ty}`} fill={SHADOW} fillOpacity="0.16" /> : null}
        {!dress && !suit ? <rect x={100 - bw / 2 + 1} y={by - 10} width={bw - 2} height={8} fill={SHADOW} fillOpacity="0.14" /> : null}
      </Detail>
      <Detail min={3}>
        {spec.outfit === 'shirt' ? [0.28, 0.5, 0.72].map((f) => <circle key={f} cx={100} cy={ty + (by - ty) * f} r={2.2} fill={DETAIL.white} fillOpacity="0.55" />) : null}
        {coat ? <rect x={100 + bw * 0.12} y={ty + (by - ty) * 0.6} width={bw * 0.26} height={(by - ty) * 0.22} rx={3} fill="none" stroke={SHADOW} strokeOpacity="0.2" strokeWidth={1.8} /> : null}
        {!dress && !suit ? <rect x={100 - 6} y={by - 10} width={12} height={8} rx={1.5} fill="none" stroke={DETAIL.buckle} strokeWidth={1.8} /> : null}
      </Detail>
      {coat ? <path d={`M 100 ${ty} L ${100 - 12} ${ty + 50} L 100 ${by} L ${100 + 12} ${ty + 50} Z`} fill={top} /> : null}
      {suit ? <Vol form="metal" rim={false}><rect x={100 - 18} y={ty + 26} width={36} height={26} rx={5} fill={p.accent} /></Vol> : null}
      {spec.stethoscope ? <path d={`M ${100 - 18} ${ty} q -4 46 18 52 q 22 -6 18 -52`} stroke={p.nature.metalDark} strokeWidth={4} fill="none" /> : null}
      </g>
      {/* baş */}
      <g id="head" data-pivot={`${f1(neck[0])} ${f1(neck[1])}`} transform={headT}>
        <Vol form="cyl" rim={false}><rect x={100 - 9} y={h.y + h.r * 0.7} width={18} height={ty - h.y - h.r * 0.6} fill={skin} /></Vol>
        {/* ambient occlusion under the chin */}
        <Detail min={1}>
          <ellipse cx={h.x} cy={h.y + h.r * 0.98} rx={h.r * 0.3} ry={h.r * 0.16} fill={SHADOW} fillOpacity="0.28" />
        </Detail>
        <Detail min={2}>
          {spec.hair !== 'long' ? (
            <g>
              <Vol form="skin" rim={false}><ellipse cx={h.x - h.r * 0.98} cy={h.y + h.r * 0.1} rx={h.r * 0.17} ry={h.r * 0.25} fill={skin} /></Vol>
              <Vol form="skin" rim={false}><ellipse cx={h.x + h.r * 0.98} cy={h.y + h.r * 0.1} rx={h.r * 0.17} ry={h.r * 0.25} fill={skin} /></Vol>
              <ellipse cx={h.x - h.r * 0.99} cy={h.y + h.r * 0.12} rx={h.r * 0.07} ry={h.r * 0.12} fill={DETAIL.ear} fillOpacity="0.3" />
              <ellipse cx={h.x + h.r * 0.99} cy={h.y + h.r * 0.12} rx={h.r * 0.07} ry={h.r * 0.12} fill={DETAIL.ear} fillOpacity="0.3" />
            </g>
          ) : null}
        </Detail>
        <Vol form="skin"><circle cx={h.x} cy={h.y} r={h.r} fill={skin} /></Vol>
        <Hair kind={spec.hair} h={h} color={hair} />
        {spec.beard ? <Vol form="sphere" rim={false}><path d={`M ${h.x - h.r * 0.62} ${h.y + h.r * 0.62} Q ${h.x} ${h.y + h.r * 1.32} ${h.x + h.r * 0.62} ${h.y + h.r * 0.62} Q ${h.x} ${h.y + h.r * 0.9} ${h.x - h.r * 0.62} ${h.y + h.r * 0.62} Z`} fill={hair} /></Vol> : null}
        <Face cx={h.x} cy={h.y + h.r * 0.02} r={h.r} mouth={mouth} blink={blink} talking={talking} ink={p.face} glasses={spec.glasses} cheeks={spec.age === 'child' ? p.nature.fish : null} human />
        {suit ? <circle cx={h.x} cy={h.y} r={h.r * 1.32} fill={p.nature.waterLight} fillOpacity="0.18" stroke={p.nature.suit} strokeWidth={9} /> : null}
        {suit ? <Detail min={2}><path d={`M ${h.x - h.r * 0.9} ${h.y - h.r * 0.5} A ${h.r * 1.1} ${h.r * 1.1} 0 0 1 ${h.x + h.r * 0.2} ${h.y - h.r * 1.05}`} stroke={DETAIL.white} strokeOpacity="0.5" strokeWidth={5} fill="none" strokeLinecap="round" /></Detail> : null}
      </g>
      <g transform={armT}><Arm x={100 + sx} y={g.shoulder} len={g.armLen} w={g.armW} angle={right} color={sleeve} hand={suit ? p.nature.metal : skin} side="right" wrist={anim ? anim.wristR : undefined} /></g>
      {spec.pointer && pointer ? (
        <g transform={armT}>
          <g transform={`rotate(${right} ${100 + sx} ${g.shoulder})`}>
            <line x1={100 + sx} y1={g.shoulder + g.armLen} x2={100 + sx} y2={g.shoulder + g.armLen + 70} stroke={p.nature.trunk} strokeWidth={5} strokeLinecap="round" />
          </g>
        </g>
      ) : null}
      </g>
    </g>
  );
};

// --- Hayvanlar ve nesne karakterler ----------------------------------------
const Bee = ({ pose, mouth, p, t, blink }) => {
  const n = p.nature;
  const flap = pose === 'idle' ? Math.sin(t * 18) * 8 : Math.sin(t * 30) * 16;
  const hover = Math.sin(t * 3) * 8;
  const wave = pose === 'gesture' ? -60 - Math.sin(t * 6) * 25 : 20;
  const body = <ellipse cx={100} cy={262} rx={78} ry={74} fill={n.bee} />;
  return (
    <g transform={`translate(0 ${hover})`}>
      <ellipse cx={72} cy={190} rx={34} ry={56} fill={n.wing} fillOpacity="0.85" transform={`rotate(${-25 - flap} 90 225)`} />
      <ellipse cx={128} cy={190} rx={34} ry={56} fill={n.wing} fillOpacity="0.85" transform={`rotate(${25 + flap} 110 225)`} />
      <Detail min={2}>
        <g fill="none" stroke={DETAIL.white} strokeOpacity="0.55" strokeWidth={2}>
          <path d="M 66 160 q 6 30 4 60" transform={`rotate(${-25 - flap} 90 225)`} />
          <path d="M 134 160 q -6 30 -4 60" transform={`rotate(${25 + flap} 110 225)`} />
        </g>
      </Detail>
      <line x1={86} y1={180} x2={70} y2={140} stroke={n.beeDark} strokeWidth={4} strokeLinecap="round" />
      <line x1={114} y1={180} x2={130} y2={140} stroke={n.beeDark} strokeWidth={4} strokeLinecap="round" />
      <circle cx={70} cy={138} r={7} fill={n.beeDark} />
      <circle cx={130} cy={138} r={7} fill={n.beeDark} />
      <path d="M 100 330 l -10 24 l 20 0 z" fill={n.beeDark} />
      {body}
      <path d="M 26 282 Q 100 300 174 282 L 168 306 Q 100 324 32 306 Z" fill={n.beeDark} />
      <path d="M 44 318 Q 100 334 156 318 L 140 334 Q 100 344 60 334 Z" fill={n.beeDark} />
      <Vol form="sphere" base={false}>{body}</Vol>
      <g transform={`rotate(${wave} 166 250)`}><rect x={160} y={250} width={12} height={40} rx={6} fill={n.beeDark} /></g>
      <g transform="rotate(20 34 250)"><rect x={28} y={250} width={12} height={40} rx={6} fill={n.beeDark} /></g>
      <Face cx={100} cy={240} r={52} mouth={mouth} blink={blink} talking={mouth.talking} ink={n.beeDark} shine={p.white} cheeks={n.fish} />
    </g>
  );
};

const Bird = ({ pose, mouth, p, t, blink }) => {
  const n = p.nature;
  const lift = pose === 'gesture' ? -70 - Math.sin(t * 8) * 25 : pose === 'talk' ? -10 - Math.sin(t * 4) * 6 : 0;
  const open = mouth.open * 14;
  return (
    <g>
      <g stroke={n.beak} strokeWidth={6} strokeLinecap="round">
        <line x1={84} y1={350} x2={80} y2={392} /><line x1={116} y1={350} x2={120} y2={392} />
      </g>
      <g transform={`rotate(${-lift} 40 270)`}><Vol form="cyl"><ellipse cx={34} cy={290} rx={26} ry={52} fill={n.bird} /></Vol></g>
      <g transform={`rotate(${lift * 0.4} 160 270)`}><Vol form="cyl"><ellipse cx={166} cy={290} rx={26} ry={52} fill={n.bird} /></Vol></g>
      <Vol form="sphere"><circle cx={100} cy={270} r={84} fill={n.bird} /></Vol>
      <Vol form="sphere" rim={false}><ellipse cx={100} cy={300} rx={52} ry={50} fill={n.waterLight} /></Vol>
      <Detail min={2}>
        <path d="M 70 310 q 8 6 16 0 M 96 322 q 8 6 16 0 M 114 306 q 8 6 16 0" stroke={SHADOW} strokeOpacity="0.15" strokeWidth={2.2} fill="none" />
      </Detail>
      <Eyes cx={100} cy={242} gap={30} r={10} color={p.face} blink={blink} shine={p.white} />
      <path d={`M 84 264 L 116 264 L 100 ${282 - open * 0.2} Z`} fill={n.beak} />
      <path d={`M 88 ${268 + open} L 112 ${268 + open} L 100 ${284 + open} Z`} fill={n.beak} fillOpacity="0.85" />
    </g>
  );
};

const Fish = ({ pose, mouth, p, t, blink }) => {
  const n = p.nature;
  const swim = Math.sin(t * 4) * 6;
  const tail = Math.sin(t * (pose === 'idle' ? 4 : 8)) * 14;
  const fin = pose === 'gesture' ? -40 - Math.sin(t * 7) * 20 : Math.sin(t * 3) * 8;
  return (
    <g transform={`translate(0 ${swim})`}>
      <path d={`M 40 270 L 0 ${226 + tail} L 6 ${314 + tail} Z`} fill={n.fishFin} />
      <path d="M 80 220 Q 110 170 140 214 Z" fill={n.fishFin} />
      <Vol form="sphere"><ellipse cx={104} cy={270} rx={88} ry={62} fill={n.fish} /></Vol>
      <Detail min={2}>
        {[0, 1, 2].map((r) => [0, 1, 2].map((c) => <path key={`${r}-${c}`} d={`M ${92 + c * 18} ${248 + r * 18} q 7 6 0 12`} stroke={SHADOW} strokeOpacity="0.14" strokeWidth={2} fill="none" />))}
      </Detail>
      <g transform={`rotate(${fin} 104 296)`}><ellipse cx={104} cy={312} rx={14} ry={26} fill={n.fishFin} /></g>
      <path d="M 70 222 Q 60 270 70 318" stroke={n.fishFin} strokeWidth={6} fill="none" />
      <Eyes cx={138} cy={254} gap={0.01} r={13} color={p.face} blink={blink} shine={p.white} />
      <Mouth cx={170} cy={284} w={22} mouth={mouth} color={p.face} />
      {mouth.talking ? [0, 1, 2].map((i) => {
        const k = (t * 0.9 + i / 3) % 1;
        return <circle key={i} cx={196 + Math.sin(k * 9) * 6} cy={262 - k * 140} r={5 + i * 2} fill="none" stroke={n.waterLight} strokeWidth={3} strokeOpacity={1 - k} />;
      }) : null}
    </g>
  );
};

// Oturan dört ayaklı (kedi / köpek)
const Pet = ({ dog, pose, mouth, p, t, blink }) => {
  const n = p.nature;
  const fur = dog ? n.dog : n.cat;
  const paw = pose === 'gesture' ? -40 - Math.sin(t * 6) * 15 : 0;
  const tail = Math.sin(t * (dog ? 8 : 2.5)) * 14;
  const tilt = pose === 'talk' ? Math.sin(t * 3) * 4 : 0;
  return (
    <g>
      <path d={`M 150 360 Q ${200 + tail} 330 ${178 + tail} 270`} stroke={fur} strokeWidth={16} fill="none" strokeLinecap="round" />
      <Vol form="sphere"><ellipse cx={100} cy={318} rx={62} ry={74} fill={fur} /></Vol>
      <ellipse cx={100} cy={330} rx={34} ry={48} fill={n.coat} fillOpacity="0.5" />
      <Vol form="sphere" rim={false}><ellipse cx={70} cy={386} rx={18} ry={10} fill={fur} /></Vol>
      <g transform={`rotate(${paw} 130 320)`}><Vol form="cyl"><rect x={120} y={320} width={22} height={70} rx={11} fill={fur} /></Vol></g>
      <g transform={`rotate(${tilt} 100 210)`}>
        {dog ? (
          <g fill={n.dogEar}>
            <Vol form="cyl" rim={false}><ellipse cx={46} cy={210} rx={18} ry={40} transform="rotate(18 46 210)" fill={n.dogEar} /></Vol>
            <Vol form="cyl" rim={false}><ellipse cx={154} cy={210} rx={18} ry={40} transform="rotate(-18 154 210)" fill={n.dogEar} /></Vol>
          </g>
        ) : (
          <g fill={fur}>
            <path d="M 48 186 L 56 120 L 98 160 Z" />
            <path d="M 152 186 L 144 120 L 102 160 Z" />
            <Detail min={2}>
              <path d="M 58 170 L 62 136 L 84 158 Z M 142 170 L 138 136 L 116 158 Z" fill={DETAIL.catEar} fillOpacity="0.55" />
            </Detail>
          </g>
        )}
        <Vol form="sphere"><circle cx={100} cy={206} r={60} fill={fur} /></Vol>
        <ellipse cx={100} cy={232} rx={30} ry={22} fill={n.coat} fillOpacity="0.6" />
        <ellipse cx={100} cy={220} rx={9} ry={6} fill={p.face} />
        <Detail min={2}><ellipse cx={97} cy={218} rx={3} ry={1.8} fill={DETAIL.white} fillOpacity="0.6" /></Detail>
        <Eyes cx={100} cy={194} gap={24} r={7} color={p.face} blink={blink} shine={p.white} />
        <Mouth cx={100} cy={240} w={20} mouth={mouth} color={p.face} />
      </g>
    </g>
  );
};

const Butterfly = ({ pose, mouth, p, t, blink }) => {
  const n = p.nature;
  const flap = 0.55 + 0.45 * Math.abs(Math.sin(t * (pose === 'idle' ? 3 : 7)));
  const hover = Math.sin(t * 2.4) * 10;
  return (
    <g transform={`translate(0 ${hover})`}>
      <g transform={`translate(100 0) scale(${flap} 1) translate(-100 0)`}>
        <Vol form="sphere"><ellipse cx={52} cy={230} rx={52} ry={62} fill={n.butterfly} /></Vol>
        <Vol form="sphere"><ellipse cx={148} cy={230} rx={52} ry={62} fill={n.butterfly} /></Vol>
        <Vol form="sphere"><ellipse cx={62} cy={318} rx={38} ry={40} fill={n.butterfly2} /></Vol>
        <Vol form="sphere"><ellipse cx={138} cy={318} rx={38} ry={40} fill={n.butterfly2} /></Vol>
        <Detail min={2}>
          <g fill={DETAIL.white} fillOpacity="0.35">
            <circle cx={40} cy={214} r={12} /><circle cx={160} cy={214} r={12} />
            <circle cx={58} cy={322} r={8} /><circle cx={142} cy={322} r={8} />
          </g>
        </Detail>
      </g>
      <Vol form="cyl" rim={false}><rect x={90} y={200} width={20} height={150} rx={10} fill={p.face} /></Vol>
      <line x1={94} y1={168} x2={80} y2={128} stroke={p.face} strokeWidth={4} strokeLinecap="round" />
      <line x1={106} y1={168} x2={120} y2={128} stroke={p.face} strokeWidth={4} strokeLinecap="round" />
      <Vol form="sphere"><circle cx={100} cy={180} r={30} fill={n.butterfly2} /></Vol>
      <Face cx={100} cy={180} r={30} mouth={mouth} blink={blink} talking={mouth.talking} ink={p.face} />
    </g>
  );
};

const Tree = ({ pose, mouth, p, t, blink }) => {
  const n = p.nature;
  const sway = Math.sin(t * 1.6) * (pose === 'idle' ? 1.5 : 3);
  const branch = pose === 'gesture' ? -30 - Math.sin(t * 5) * 18 : -8;
  return (
    <g transform={`rotate(${sway} 100 392)`}>
      <Vol form="cyl" tex="bark"><rect x={82} y={250} width={36} height={144} rx={8} fill={n.trunk} /></Vol>
      <g transform={`rotate(${branch} 118 290)`}>
        <rect x={116} y={284} width={52} height={12} rx={6} fill={n.trunk} />
        <Vol form="sphere"><circle cx={172} cy={288} r={18} fill={n.leaf} /></Vol>
      </g>
      <Vol form="sphere" rim={false}><circle cx={60} cy={190} r={58} fill={n.leafDark} /></Vol>
      <Vol form="sphere" rim={false}><circle cx={140} cy={190} r={58} fill={n.leafDark} /></Vol>
      <Vol form="sphere"><circle cx={100} cy={160} r={78} fill={n.leaf} /></Vol>
      <Detail min={2}>
        <g fill={DETAIL.white} fillOpacity="0.12">
          <circle cx={74} cy={118} r={16} /><circle cx={124} cy={110} r={12} /><circle cx={44} cy={176} r={10} />
        </g>
      </Detail>
      <Face cx={100} cy={172} r={52} mouth={mouth} blink={blink} talking={mouth.talking} ink={p.face} />
    </g>
  );
};

const Sun = ({ pose, mouth, p, t, blink }) => {
  const n = p.nature;
  const spin = t * (pose === 'gesture' ? 40 : 12);
  const pulse = 1 + (pose === 'idle' ? 0.02 : 0.05) * Math.sin(t * 5);
  return (
    <g>
      <Detail min={1}><circle cx={100} cy={250} r={150} fill="url(#e25-glow)" opacity="0.7" /></Detail>
      <g transform={`rotate(${spin} 100 250) translate(100 250) scale(${pulse}) translate(-100 -250)`}>
        {Array.from({ length: 12 }).map((_, i) => (
          <rect key={i} x={94} y={130} width={12} height={34} rx={6} fill={n.sunRay} transform={`rotate(${i * 30} 100 250)`} />
        ))}
      </g>
      <circle cx={100} cy={250} r={82} fill={n.sun} />
      <Detail min={1}><circle cx={100} cy={250} r={82} fill="url(#e25-soft)" opacity="0.35" /></Detail>
      <Face cx={100} cy={250} r={60} mouth={mouth} blink={blink} talking={mouth.talking} ink={p.face} cheeks={n.sunRay} />
    </g>
  );
};

const Planet = ({ pose, mouth, p, t, blink }) => {
  const n = p.nature;
  const a = t * 1.4;
  const globe = <circle cx={100} cy={250} r={86} fill={n.earthSea} />;
  return (
    <g>
      <Detail min={2}><circle cx={100} cy={250} r={96} fill={n.waterLight} fillOpacity="0.25" /></Detail>
      {globe}
      <path d="M 40 220 q 30 -40 60 -16 q 18 30 -14 44 q -30 8 -46 -28 z" fill={n.earthLand} />
      <path d="M 120 280 q 30 -18 50 6 q -4 34 -36 34 q -24 -10 -14 -40 z" fill={n.earthLand} />
      <Vol form="sphere" base={false}>{globe}</Vol>
      <Face cx={100} cy={252} r={58} mouth={mouth} blink={blink} talking={mouth.talking} ink={p.face} />
      {pose === 'gesture' ? <Vol form="sphere"><circle cx={100 + Math.cos(a) * 118} cy={250 + Math.sin(a) * 40} r={18} fill={n.moon} /></Vol> : null}
    </g>
  );
};

const Drop = ({ pose, mouth, p, t, blink }) => {
  const n = p.nature;
  const squish = 1 + Math.sin(t * 4) * 0.025;
  const wave = pose === 'gesture' ? -70 - Math.sin(t * 6) * 20 : 15;
  return (
    <g transform={`translate(100 392) scale(${1 / squish} ${squish}) translate(-100 -392)`}>
      <g transform={`rotate(${wave} 160 280)`}><rect x={154} y={280} width={12} height={46} rx={6} fill={n.water} /></g>
      <g transform="rotate(-15 40 280)"><rect x={34} y={280} width={12} height={46} rx={6} fill={n.water} /></g>
      <Vol form="sphere"><path d="M 100 130 C 140 200 182 250 182 300 A 82 82 0 0 1 18 300 C 18 250 60 200 100 130 Z" fill={n.water} /></Vol>
      <Detail min={2}><path d="M 100 150 C 128 200 160 240 164 290" stroke={DETAIL.white} strokeOpacity="0.28" strokeWidth={6} fill="none" strokeLinecap="round" /></Detail>
      <ellipse cx={70} cy={270} rx={14} ry={26} fill={n.waterLight} fillOpacity="0.6" />
      <Face cx={100} cy={300} r={54} mouth={mouth} blink={blink} talking={mouth.talking} ink={p.face} shine={p.white} />
    </g>
  );
};

const Robot = ({ pose, mouth, p, t, blink, anim }) => {
  const n = p.nature;
  const light = Math.sin(t * 6) > 0 ? p.accent : n.metalDark;
  const right = anim ? anim.right : pose === 'gesture' ? -120 - Math.sin(t * 5) * 18 : pose === 'talk' ? -16 : -6;
  const leftA = anim ? anim.left : 10;
  const bodyT = anim ? `rotate(${f1(anim.torso * 10) / 10} 100 312)` : undefined;
  const chestT = anim ? `translate(100 312) scale(${anim.breath.toFixed(4)}) translate(-100 -312)` : undefined;
  const headT = anim ? `rotate(${f1(anim.head * 10) / 10} 100 180)` : undefined;
  const grille = 4 + mouth.open * 16;
  return (
    <g>
      <Vol form="metal" rim={false}><rect x={60} y={300} width={30} height={94} rx={8} fill={n.metalDark} /></Vol>
      <Vol form="metal" rim={false}><rect x={110} y={300} width={30} height={94} rx={8} fill={n.metalDark} /></Vol>
      <g transform={bodyT}>
      <Arm x={42} y={210} len={96} w={22} angle={leftA} color={n.metalDark} hand={n.metal} side="left" wrist={anim ? anim.wristL : undefined} />
      <g id="torso" data-pivot="100 312" transform={chestT}>
      <Vol form="metal"><rect x={46} y={196} width={108} height={116} rx={16} fill={n.metal} /></Vol>
      <Detail min={2}>
        <g fill={DETAIL.rivet} fillOpacity="0.35">
          <circle cx={58} cy={208} r={3} /><circle cx={142} cy={208} r={3} /><circle cx={58} cy={300} r={3} /><circle cx={142} cy={300} r={3} />
        </g>
      </Detail>
      <circle cx={100} cy={250} r={20} fill={p.accent} fillOpacity="0.8" />
      <Detail min={2}><circle cx={100} cy={250} r={34} fill="url(#e25-glow)" opacity="0.5" /></Detail>
      </g>
      <g id="head" data-pivot="100 180" transform={headT}>
      <rect x={92} y={176} width={16} height={22} fill={n.metalDark} />
      <line x1={100} y1={86} x2={100} y2={62} stroke={n.metalDark} strokeWidth={5} />
      <circle cx={100} cy={58} r={9} fill={light} />
      <Vol form="metal"><rect x={42} y={86} width={116} height={94} rx={20} fill={n.metal} /></Vol>
      <Vol form="glass" rim={false}><rect x={58} y={104} width={84} height={46} rx={12} fill={n.visor} /></Vol>
      <g fill={n.waterLight}>
        <rect x={74} y={118} width={14} height={14 * blink} rx={4} />
        <rect x={112} y={118} width={14} height={14 * blink} rx={4} />
      </g>
      <g id="mouth" data-pivot="100 162"><rect x={80} y={162 - grille / 2} width={40} height={grille} rx={3} fill={n.visor} /></g>
      </g>
      <Arm x={158} y={210} len={96} w={22} angle={right} color={n.metalDark} hand={n.metal} side="right" wrist={anim ? anim.wristR : undefined} />
      </g>
    </g>
  );
};

const CREATURES = {
  ari: Bee, kus: Bird, balik: Fish, kelebek: Butterfly, agac: Tree, gunes: Sun, dunya: Planet, damla: Drop, robot: Robot,
  kedi: (props) => <Pet {...props} dog={false} />,
  kopek: (props) => <Pet {...props} dog />,
};

export const CHARACTER_TYPES = [...Object.keys(HUMANS), ...Object.keys(CREATURES)];
// Çocuklar ve küçük canlılar biraz daha kısa çizilir.
export const SIZE = { cocuk: 0.78, kedi: 0.62, kopek: 0.66, kus: 0.6, ari: 0.6, kelebek: 0.6, balik: 0.62, damla: 0.62, dede: 0.95, nine: 0.93 };

const NO_SHADE = { level: 0, flip: false, rim: 0, rimWidth: 3.2 };

// type: katalog kimliği; pose: idle | talk | gesture; idx: sahnedeki sıra (renk çeşitliliği için)
// shade: { level, rim } from the quality preset (2.5D engine); omitted = flat classic drawing.
// ground: draw the classic flat floor shadow (the 2.5D engine draws its own contact and cast shadows).
// anim: 2.5D rig pose of this frame (engine/CharacterRenderer.jsx): { blink, head, torso, breath, left, right, wristL,
// wristR, pointer }. Without it the character moves exactly as before (classic renderer).
export const Character = ({ type, pose = 'idle', mouth = SILENT, height, palette, flip = false, seed = 0, idx = 0, shade, ground = true, anim }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const t = frame / fps;
  const blink = anim ? anim.blink : (t + seed * 0.7) % 3.4 < 0.12 ? 0.15 : 1;
  const props = { pose, mouth, p: palette, t, blink, seed, idx };
  const Creature = CREATURES[type];
  const humanType = HUMANS[type] ? type : 'ogretmen';
  const body = Creature
    ? <Creature {...props} anim={type === 'robot' ? anim : undefined} />
    : <Human spec={{ ...HUMANS[humanType], key: humanType }} {...props} anim={anim} />;
  const W = 200, H = 400;
  const ctx = shade ? { ...NO_SHADE, ...shade, flip } : NO_SHADE;
  return (
    <svg width={(height * W) / H} height={height} viewBox={`0 0 ${W} ${H}`} style={{ overflow: 'visible', transform: flip ? 'scaleX(-1)' : undefined }}>
      {ground ? <ellipse cx="100" cy="396" rx="78" ry="10" fill={palette.shadow} /> : null}
      <ShadeContext.Provider value={ctx}>{body}</ShadeContext.Provider>
    </svg>
  );
};
