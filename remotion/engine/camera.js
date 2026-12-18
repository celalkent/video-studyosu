// CameraMotionPresets: cinematic camera moves for the 2.5D engine and the logic that picks one per scene.
// A camera pose is { x, y, z, roll, focus, dof }:
//   x, y   pan / crane in character-plane pixels (see projection.js); z dolly (push-in > 0); roll in degrees
//   focus  depth in focus (ZC = characters); dof multiplies the background blur (rack focus)
// Every value is a pure function of the frame: interpolate(), spring() and Easing from Remotion, no randomness,
// no timers. Shots blend into each other with a spring at each scene start, so the camera never jumps.
const { interpolate, spring, Easing } = require('remotion');
const { castPositions } = require('./castLayout');
const { ZC } = require('./projection');
const { focusIndex } = require('../speaker');

const lerp = (a, b, t) => a + (b - a) * t;
const clamp01 = (t) => Math.min(1, Math.max(0, t));
const easeInOut = Easing.inOut(Easing.cubic);
const easeOut = Easing.out(Easing.cubic);
const easeSine = Easing.inOut(Easing.sin);

const REST = { x: 0, y: 0, z: 0.04, roll: 0, focus: ZC, dof: 1 };

// Shot curves. t: linear progress through the scene (0..1), s: seconds since the scene started.
// a: amplitude (preset × format), r: roll share, P: shot parameters (dir, target = speaker offset in px).
const SHOTS = {
  // Cinematic reveal: the camera starts high and wide, cranes down onto the cast and racks focus to them.
  reveal: (t, s, a, r, P) => {
    const e = easeOut(clamp01(t * 1.6));
    return { x: lerp(-36 * a, P.target * 0.12, e), y: lerp(-170 * a, 0, e), z: lerp(0, 0.1 * a, easeInOut(t)), roll: lerp(-0.7 * r, 0, e), focus: lerp(14, ZC, e), dof: 1 };
  },
  // Slow push-in, drifting a little toward the speaker
  push: (t, s, a, r, P) => {
    const e = easeInOut(t);
    return { x: lerp(0, P.target * 0.3, e), y: lerp(0, -8 * a, e), z: lerp(0.03, 0.03 + 0.2 * a, e), roll: lerp(0, 0.35 * r * P.dir, e), focus: ZC, dof: 1 };
  },
  // Pull-out: from close on the speaker back to the wide stage
  pull: (t, s, a, r, P) => {
    const e = easeInOut(t);
    return { x: lerp(P.target * 0.25, 0, e), y: lerp(-12 * a, 0, e), z: lerp(0.03 + 0.22 * a, 0.03, e), roll: lerp(0.3 * r, 0, e), focus: ZC, dof: lerp(1.6, 1, e) };
  },
  // Lateral camera move (truck) with a slight bank into the move
  truck: (t, s, a, r, P) => {
    const e = easeSine(t);
    return { x: lerp(75 * a * P.dir, -75 * a * P.dir, e), y: Math.sin(t * Math.PI) * -10 * a, z: 0.08 * a, roll: -0.4 * r * P.dir * Math.sin(t * Math.PI), focus: ZC, dof: 1 };
  },
  // Near-static floating camera: slow, organic drift (no move feels dead)
  drift: (t, s, a, r) => ({
    x: Math.sin(s * 0.5) * 22 * a, y: Math.sin(s * 0.37 + 1) * 10 * a, z: 0.05 + 0.04 * a * easeInOut(t), roll: Math.sin(s * 0.3) * 0.25 * r, focus: ZC, dof: 1,
  }),
  // Vertical camera move: descends from above
  crane: (t, s, a, r, P) => {
    const e = easeInOut(t);
    return { x: lerp(-20 * a, P.target * 0.1, e), y: lerp(-90 * a, 0, e), z: lerp(0.05, 0.11 * a, e), roll: 0, focus: ZC, dof: 1 };
  },
  // Object focus: pushes onto the speaker and throws the background further out of focus
  focus: (t, s, a, r, P) => {
    const e = easeInOut(clamp01(t * 1.3));
    const k = P.gentle ? 0.6 : 1;
    return { x: lerp(0, P.target * 0.55 * k, e), y: lerp(0, -14 * a * k, e), z: lerp(0.04, 0.04 + 0.26 * a * k, e), roll: lerp(0, 0.3 * r * P.dir, e), focus: ZC, dof: lerp(1, 2.2, e) };
  },
};
const SHOT_TYPES = Object.keys(SHOTS);

const QUESTION = /[?？]\s*["')]*\s*$/;
const EMPHASIS = /\d|önemli|dikkat|işte|unutma|aslında|sırrı|en büyük|en küçük|hiç/i;

// Picks a shot for a scene from its data: the explicit motion wins (the panel lets users set it), the content
// refines it (questions and key facts get an object focus), position in the video adds intro and outro.
function chooseShot(scene, i, n) {
  const text = String((scene && scene.text) || '').trim();
  const m = scene && scene.motion;
  const question = QUESTION.test(text);
  const emphasis = EMPHASIS.test(text);
  if (i === 0) return { type: 'reveal' };
  if (m === 'zoom-in') return { type: question || emphasis ? 'focus' : 'push' };
  if (m === 'zoom-out') return { type: 'pull' };
  if (m === 'pan-left') return { type: 'truck', dir: 1 };
  if (m === 'pan-right') return { type: 'truck', dir: -1 };
  if (m === 'static') return question ? { type: 'focus', gentle: true } : { type: 'drift' };
  if (i === n - 1 && n > 2) return { type: 'pull' };
  if (question || emphasis || (scene && scene.pose === 'gesture')) return { type: 'focus', gentle: true };
  return { type: i % 2 ? 'crane' : 'drift' };
}

// The shot plan of a whole video. timing: remotion/timeline.js; cast: drawable character ids.
// speed: kamera hız katsayısı (theme.motionFactor; stil profilinin motion_mean değeri) — aynı sahne süresinde
// daha geniş hareket = daha hızlı kamera. 1 = eski videolar.
function planShots(scenes, timing, { cast = [], layout, preset, speed = 1 }) {
  const n = timing.scenes.length;
  const xs = castPositions(cast.length, layout.castSpread);
  const k = Number.isFinite(speed) ? Math.min(1.5, Math.max(0.5, speed)) : 1;
  const a = (preset ? preset.camera : 0.6) * (layout.vertical ? 0.85 : 1) * k;
  return timing.scenes.map((sc, i) => {
    const pick = chooseShot(scenes[i], i, n);
    const speaker = focusIndex(scenes[i], i, cast);
    const off = speaker >= 0 ? (xs[speaker] - 0.5) * layout.width : 0;
    return {
      ...pick,
      dir: pick.dir || (off >= 0 ? 1 : -1),
      target: Math.max(-0.22 * layout.width, Math.min(0.22 * layout.width, off)),
      start: sc.startFrame,
      len: Math.max(1, sc.endFrame - sc.startFrame),
      amp: a,
      roll: preset ? preset.roll : 0,
    };
  });
}

function shotPose(shot, local, fps) {
  const fn = SHOTS[shot.type] || SHOTS.drift;
  const p = fn(clamp01(local / shot.len), local / fps, shot.amp, shot.roll, shot);
  return { ...p, z: Math.min(0.34, Math.max(0, p.z)) };
}

const KEYS = ['x', 'y', 'z', 'roll', 'focus', 'dof'];
const BLEND = { damping: 18, stiffness: 70, mass: 1, overshootClamping: true };

// Camera pose at an absolute frame. The new shot springs in from the previous one (still moving) over ~0.9 s.
function cameraAt(frame, plan, fps) {
  if (!plan.length) return { ...REST };
  let i = 0;
  for (let k = 0; k < plan.length; k++) if (frame >= plan[k].start) i = k;
  const cur = shotPose(plan[i], frame - plan[i].start, fps);
  if (i === 0) return cur;
  const local = frame - plan[i].start;
  const b = spring({ frame: local, fps, config: BLEND, durationInFrames: Math.round(fps * 0.9) });
  if (b >= 1) return cur;
  const prev = shotPose(plan[i - 1], frame - plan[i - 1].start, fps);
  const out = {};
  for (const key of KEYS) out[key] = lerp(prev[key], cur[key], b);
  return out;
}

// Depth entrance at the start of the video: far layers settle first, near ones rise in after them.
function entranceAt(frame, d, fps, preset, u = 1) {
  if (!preset || !preset.entrance) return { dy: 0, opacity: 1 };
  const near = Math.min(2, ZC / d);
  const delay = 2 + near * 9;
  const v = spring({ frame: frame - delay, fps, config: { damping: 20, stiffness: 60, mass: 1 } });
  return { dy: (1 - v) * 150 * u * near * preset.entrance, opacity: Math.min(1, 0.45 + v * 0.8) };
}

// Depth staging of the cast: the speaker of each scene steps a little toward the camera, the others step back
// (slightly smaller, higher on the ground plane). Evaluated on the absolute frame so the two casts that overlap
// in a crossfade stand in exactly the same places.
const STAGGER = [0, 0.1, 0.05, 0.14];
// focus: optional character index in focus per scene (dialogue speaker); default: turns
function stagingAt(frame, timing, castCount, fps, focus = null) {
  if (castCount <= 0) return [];
  const depthFor = (i, j) => (castCount === 1 ? ZC : j === (focus && focus[i] >= 0 ? focus[i] : i % castCount) ? ZC - 0.1 : ZC + 0.12 + STAGGER[j % 4]);
  let i = 0;
  for (let k = 0; k < timing.scenes.length; k++) if (frame >= timing.scenes[k].startFrame) i = k;
  const local = frame - timing.scenes[i].startFrame;
  const b = i === 0 ? 1 : spring({ frame: local, fps, config: { damping: 16, stiffness: 80, mass: 1 }, durationInFrames: Math.round(fps * 0.7) });
  return Array.from({ length: castCount }).map((_, j) => (i === 0 ? depthFor(0, j) : lerp(depthFor(i - 1, j), depthFor(i, j), b)));
}

module.exports = { SHOTS, SHOT_TYPES, REST, chooseShot, planShots, shotPose, cameraAt, entranceAt, stagingAt };
