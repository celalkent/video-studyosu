// VisualQualityPresets: the three looks of the 2.5D engine. All three read the same scene data; they only change
// how much depth, light, material and camera work is drawn. CommonJS: the server validates the same list.
//
//   level        character shading detail: 1 form shading + contact shadow, 2 + rim light, facial depth, folds,
//                3 + iris/specular, hair strands, seams
//   separation   how far apart the depth planes are (exponent on depth / character depth; 1 = true depth)
//   camera       camera move amplitude; roll: share of the subtle camera roll
//   fgBlur/bgBlur depth-of-field blur in px (only foreground / far layers; characters are always sharp)
//   fog          atmospheric haze strength; shafts: light shafts; particles: floating dust/pollen per layer
//   textures     procedural material textures (wood grain, stone speckle…); boxes: perspective side faces
//   detail       environment detail tier (0 basic, 1 extra props, 2 extra layers: far tree lines, top branches…)
//   grade        cinematic colour grade strength; bloom: key light glow; castShadow: long shadows from the key light
//   entrance     depth entrance of the layers at the start of the video

const QUALITIES = ['classic', 'standard', 'cinematic', 'premium'];

const PRESETS = {
  standard: {
    name: 'standard', level: 1, separation: 0.62, camera: 0.6, roll: 0,
    fgBlur: 0, bgBlur: 0, fog: 0.55, shafts: false, particles: 0,
    textures: false, boxes: true, detail: 0, grade: 0.35, bloom: 0.5, castShadow: false, rim: 0, entrance: 0.6,
  },
  cinematic: {
    name: 'cinematic', level: 2, separation: 0.85, camera: 1, roll: 0.5,
    fgBlur: 3.2, bgBlur: 0, fog: 0.85, shafts: true, particles: 12,
    textures: true, boxes: true, detail: 1, grade: 0.75, bloom: 0.8, castShadow: true, rim: 0.8, entrance: 1,
  },
  premium: {
    name: 'premium', level: 3, separation: 1, camera: 1.2, roll: 1,
    fgBlur: 4.6, bgBlur: 1.4, fog: 1, shafts: true, particles: 20,
    textures: true, boxes: true, detail: 2, grade: 1, bloom: 1, castShadow: true, rim: 1, entrance: 1,
  },
};

// Effective quality of a design: an explicit value wins; otherwise the style decides (older videos included).
function resolveQuality(design) {
  const q = design && design.quality;
  if (QUALITIES.includes(q)) return q;
  return design && design.style === 'sinematik' ? 'cinematic' : 'standard';
}

function presetFor(design) {
  const q = resolveQuality(design);
  return q === 'classic' ? null : PRESETS[q];
}

module.exports = { QUALITIES, PRESETS, resolveQuality, presetFor };
