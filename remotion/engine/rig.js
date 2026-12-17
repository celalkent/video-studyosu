// Procedural character rig. The characters are drawn by code (remotion/components/Characters.jsx), not by an LLM:
// the same code that draws a character marks its parts with <g id="…"> and decides the pivot of every part from
// the character's geometry while drawing it. This module is that geometry + the rig definition, as plain CommonJS
// so the server, the renderer and the tests share it.
//
// rig = { id, pivot: { part: [x, y] }, limits: { part: [minDeg, maxDeg] } }   (character units: 200 × 400 box)
//   head        rotates at the neck                torso   breathes (scale) and leans at the hips
//   arm_left/right  rotate at the shoulders         hand_left/right  rotate at the wrists (inside the arm)
//   mouth       opens with the narration's loudness (no rotation: limits [0, 0])

const PARTS = ['head', 'torso', 'arm_left', 'arm_right', 'hand_left', 'hand_right', 'mouth'];

// age: adult | child | elder; hair: long | short | bun | curly | bald | pony; outfit: shirt | dress | coat | suit
const HUMANS = {
  anne: { age: 'adult', hair: 'long', hairColor: 'brown', outfit: 'dress' },
  baba: { age: 'adult', hair: 'short', hairColor: 'dark', outfit: 'shirt', beard: true },
  cocuk: { age: 'child', hair: 'pony', hairColor: 'blond', outfit: 'shirt' },
  dede: { age: 'elder', hair: 'bald', hairColor: 'white', outfit: 'shirt', beard: true, glasses: true },
  nine: { age: 'elder', hair: 'bun', hairColor: 'white', outfit: 'dress', glasses: true },
  ogretmen: { age: 'adult', hair: 'bun', hairColor: 'dark', outfit: 'shirt', glasses: true, pointer: true },
  bilimci: { age: 'adult', hair: 'curly', hairColor: 'red', outfit: 'coat', glasses: true },
  doktor: { age: 'adult', hair: 'short', hairColor: 'brown', outfit: 'coat', stethoscope: true },
  astronot: { age: 'adult', hair: 'short', hairColor: 'dark', outfit: 'suit' },
};

function geometry(age) {
  if (age === 'child') return { head: { x: 100, y: 176, r: 54 }, torso: [214, 312, 70, 82], shoulder: 228, armLen: 74, armW: 22, hip: 312, legW: 26 };
  return { head: { x: 100, y: 108, r: 46 }, torso: [158, 288, 84, 104], shoulder: 172, armLen: 112, armW: 25, hip: 288, legW: 30 };
}

// Joint limits (degrees). Arms: positive = outward for the left arm, negative = outward for the right arm.
const LIMITS = {
  head: [-9, 9], torso: [-3, 3],
  arm_left: [-25, 150], arm_right: [-150, 25],
  hand_left: [-35, 35], hand_right: [-35, 35],
  mouth: [0, 0],
};

// Characters with a rigged body (arms and hands). The other characters (animals, sun, planet…) keep their own
// motion; they still blink continuously and open their mouth with the narration.
const RIGGED = new Set([...Object.keys(HUMANS), 'robot']);

function rigFor(type) {
  if (type === 'robot') {
    return {
      id: 'robot',
      pivot: { head: [100, 180], torso: [100, 312], arm_left: [42, 210], arm_right: [158, 210], hand_left: [42, 306], hand_right: [158, 306], mouth: [100, 162] },
      limits: { ...LIMITS, head: [-6, 6], torso: [-2, 2] },
    };
  }
  const spec = HUMANS[type];
  if (!spec) return null;
  const g = geometry(spec.age);
  const sx = g.torso[2] / 2 + 4;
  const h = g.head;
  return {
    id: type,
    pivot: {
      head: [h.x, h.y + h.r * 0.92], // neck
      torso: [100, g.torso[1]], // hips
      arm_left: [100 - sx, g.shoulder],
      arm_right: [100 + sx, g.shoulder],
      hand_left: [100 - sx, g.shoulder + g.armLen], // wrist, in the arm's own frame
      hand_right: [100 + sx, g.shoulder + g.armLen],
      mouth: [h.x, h.y + h.r * 0.52],
    },
    limits: { ...LIMITS },
  };
}

// A rig must name every part, with a numeric pivot and a [min, max] limit; unknown part ids are refused too.
function validateRig(rig) {
  if (!rig || typeof rig !== 'object') throw new Error('Rig tanımı yok');
  const id = rig.id || '?';
  if (!rig.pivot || typeof rig.pivot !== 'object') throw new Error(`Rig "${id}": "pivot" eksik`);
  if (!rig.limits || typeof rig.limits !== 'object') throw new Error(`Rig "${id}": "limits" eksik`);
  for (const part of PARTS) {
    if (!(part in rig.pivot)) throw new Error(`Rig "${id}": "${part}" parça kimliği eksik (pivot)`);
    if (!(part in rig.limits)) throw new Error(`Rig "${id}": "${part}" parça kimliği eksik (limits)`);
    const p = rig.pivot[part];
    if (!Array.isArray(p) || p.length !== 2 || !p.every(Number.isFinite)) throw new Error(`Rig "${id}": "${part}" pivotu [x, y] olmalı`);
    const l = rig.limits[part];
    if (!Array.isArray(l) || l.length !== 2 || !l.every(Number.isFinite) || l[0] > l[1]) throw new Error(`Rig "${id}": "${part}" sınırı [min, max] olmalı`);
  }
  for (const part of [...Object.keys(rig.pivot), ...Object.keys(rig.limits)]) {
    if (!PARTS.includes(part)) throw new Error(`Rig "${id}": bilinmeyen parça kimliği "${part}"`);
  }
  return rig;
}

const clampTo = (rig, part, deg) => {
  const l = rig.limits[part];
  return Math.max(l[0], Math.min(l[1], deg));
};

// Hand and arm poses of a scene (script field "hand_pose"). Angles: [left arm, right arm, left hand, right hand]
// while speaking; amp/hz: the gesture's own slow movement; the rest pose is used when the character is silent.
const HAND_POSES = {
  rest: { label: 'eller yanda', arms: [8, -8, 0, 0], amp: 1.5, hz: 0.25 },
  explain: { label: 'anlatıyor (iki el hafif açık)', arms: [24, -26, 10, -10], amp: 7, hz: 0.45 },
  open: { label: 'avuçlar açık, kollar yana açık', arms: [42, -42, 18, -18], amp: 5, hz: 0.35 },
  point: { label: 'sağ eliyle işaret ediyor', arms: [12, -118, 0, -12], amp: 4, hz: 0.3 },
  count: { label: 'sağ el önde, sayıyor', arms: [14, -70, 0, -20], amp: 6, hz: 0.8 },
  think: { label: 'düşünüyor (sağ el çenede)', arms: [10, -152, 0, -30], amp: 1.5, hz: 0.2 },
  wave: { label: 'el sallıyor', arms: [10, -140, 0, 0], amp: 3, hz: 0.3, wave: 22, waveHz: 1.6 },
};
const HAND_POSE_IDS = Object.keys(HAND_POSES);
const DEFAULT_HAND_POSE = { idle: 'rest', talk: 'explain', gesture: 'point' };
const handPoseFor = (scene) => (scene && HAND_POSES[scene.hand_pose] ? scene.hand_pose : DEFAULT_HAND_POSE[(scene && scene.pose) || 'talk'] || 'explain');

module.exports = { PARTS, HUMANS, geometry, LIMITS, RIGGED, rigFor, validateRig, clampTo, HAND_POSES, HAND_POSE_IDS, DEFAULT_HAND_POSE, handPoseFor };
