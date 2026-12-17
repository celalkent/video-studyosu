// Render presets tuned for an RTX 4050 Laptop (6 GB VRAM) + 16 GB RAM. Every value can be
// overridden per job (overrides) or globally in data/blender/config.json → presets.<NAME>.
// The Python side applies only settings the installed Blender supports and reports the rest.
const cfg = require('./config');

const BASE = {
  PREVIEW: {
    engine: 'EEVEE', width: 1280, height: 720, fps: 30,
    samples: 12, shadowResolution: 0.25, shadowRays: 1, shadowSteps: 4,
    ambientOcclusion: false, raytracing: false, maxSubdivision: 0,
    description: 'Fast check of layout and motion (EEVEE, 720p)',
  },
  STANDARD: {
    engine: 'EEVEE', width: 1920, height: 1080, fps: 30,
    samples: 32, shadowResolution: 0.5, shadowRays: 1, shadowSteps: 6,
    ambientOcclusion: true, raytracing: false, maxSubdivision: 1,
    description: 'Delivery quality with medium shadows (EEVEE, 1080p)',
  },
  CINEMATIC: {
    engine: 'CYCLES', width: 1920, height: 1080, fps: 30,
    devices: ['OPTIX', 'CUDA'], allowCpu: false, // CPU only if the job explicitly allows it
    samples: 48, adaptive: true, adaptiveThreshold: 0.03, denoise: true,
    maxBounces: 6, diffuseBounces: 3, glossyBounces: 2, textureLimit: 2048, maxSubdivision: 2,
    description: 'Path-traced lighting on the RTX card (Cycles + OptiX, 48 samples, denoised)',
  },
};

const NAMES = Object.keys(BASE);
const CLAMP = { samples: [1, 1024], width: [64, 3840], height: [64, 2160], fps: [1, 60] };

function clamp(key, v) {
  const r = CLAMP[key];
  return r ? Math.min(r[1], Math.max(r[0], Math.round(Number(v) || r[0]))) : v;
}

/** The effective preset: built-in → config.json overrides → per-job overrides. */
function resolvePreset(name = 'STANDARD', overrides = {}) {
  const key = String(name).toUpperCase();
  if (!BASE[key]) throw new Error(`unknown render preset: ${name}`);
  const fromConfig = (cfg.loadConfig().presets || {})[key] || {};
  const merged = { ...BASE[key], ...fromConfig, ...overrides, preset: key };
  for (const k of Object.keys(CLAMP)) merged[k] = clamp(k, merged[k]);
  if (merged.width % 2) merged.width += 1; // H.264 needs even dimensions
  if (merged.height % 2) merged.height += 1;
  return merged;
}

module.exports = { BASE, NAMES, resolvePreset };
