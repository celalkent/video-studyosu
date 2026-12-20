// Tasarım sistemi: renkler, efekt yoğunlukları ve renk hesapları burada.
// Bileşenler sabit renk kodu kullanmaz; renkleri buradan okur.
// Her videonun renkleri LLM'in "tasarım planı"ndan (plan.palette) gelir; burada stil ve kitleye göre işlenir.
// CommonJS biçiminde: hem Remotion (video) hem sunucu (doğrulama) aynı dosyayı kullanır.

const FONT_FAMILY = 'PanelRubik';

// --- Renk yardımcıları -------------------------------------------------------
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const HEX6 = /^#[0-9a-fA-F]{6}$/;

function normHex(c) {
  if (typeof c !== 'string') return null;
  let t = c.trim();
  if (/^#[0-9a-fA-F]{3}$/.test(t)) t = '#' + t[1] + t[1] + t[2] + t[2] + t[3] + t[3];
  return HEX6.test(t) ? t.toLowerCase() : null;
}
function hexToRgb(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
function rgbToHex([r, g, b]) {
  return '#' + [r, g, b].map((v) => Math.round(clamp(v, 0, 255)).toString(16).padStart(2, '0')).join('');
}
function hexToHsl(hex) {
  const [r, g, b] = hexToRgb(hex).map((v) => v / 255);
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  const h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h * 60, s, l];
}
function hslToHex([h, s, l]) {
  h = ((h % 360) + 360) % 360;
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = l - c / 2;
  const [r, g, b] = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
  return rgbToHex([(r + m) * 255, (g + m) * 255, (b + m) * 255]);
}
function mix(a, b, t) {
  const A = hexToRgb(a), B = hexToRgb(b);
  return rgbToHex(A.map((v, i) => v + (B[i] - v) * t));
}
function withL(hex, l) { const [h, s] = hexToHsl(hex); return hslToHex([h, s, clamp(l)]); }
function luminance(hex) {
  const [r, g, b] = hexToRgb(hex).map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
// WCAG kontrast oranı (1-21). 4.5 ve üstü normal metin için okunur kabul edilir.
function contrast(a, b) {
  const la = luminance(a), lb = luminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}
function alpha(hex, a) {
  return hex + Math.round(clamp(a) * 255).toString(16).padStart(2, '0');
}

const WHITE = '#ffffff';

// Otomatik efektlerin sabit renkleri (remotion/components/Effects.jsx): doğa olaylarının ve simgelerin kendi
// renkleri; videonun paletinden bağımsız (yağmur her temada yağmur rengindedir). Vurgu rengi paletten gelir.
const FX_COLORS = {
  white: '#ffffff', black: '#000000',
  rain: ['#e1eeff', '#4669a0'], snow: '#ffffff', leaves: ['#d9822b', '#c4532d', '#e0b13a', '#7fa33a'],
  star: '#fffbe8', starGlow: '#fff0b4', bubble: '#ffffff', ember: ['#ff9a1f', '#ff4d1a'], emberGlow: '#ff7a1a',
  dust: '#fff3d6', night: '#0b1030', storm: '#1c2a3a', sparkle: '#fff6c9', burst: ['#fffae1', '#ffecaa'],
  confetti: ['#ffd166', '#06d6a0', '#ef476f', '#4cc9f0', '#ffffff'],
  icon: { check: '#2fa86a', cross: '#d9483b', idea: '#f2b928', heart: '#e2557a', star: '#f2b928', warning: '#f29a28' },
};
const BLACK = '#000000';

// Plan renkleri bozuk gelirse duyguya göre yedek palet (hiçbiri varsayılan yeşil/kırmızı değil).
const MOOD_PALETTES = {
  sakin: ['#4a90c2', '#a9d3ea', '#f4e9d8', '#2f5d7c'],
  sicak: ['#f2a65a', '#f7d08a', '#8c5a3c', '#fff1dc'],
  merak: ['#5b5fc7', '#f5b942', '#e8e6f7', '#2c2f6b'],
  enerjik: ['#ff9f1c', '#ffd166', '#3a86ff', '#fff3d6'],
  gizemli: ['#3d348b', '#7678ed', '#f7b801', '#1b1840'],
  huzunlu: ['#6c7a89', '#b8c4d0', '#e9ecef', '#3b4856'],
};
const MOOD_KEYS = { sakin: /sakin|huzur|dingin/, sicak: /sıcak|sicak|samimi|sevgi/, enerjik: /enerji|coşku|neşe|hareket/, gizemli: /gizem|esrar/, huzunlu: /hüzün|huzun|üzgün/, merak: /merak/ };
function moodKey(mood) {
  const m = String(mood || '').toLocaleLowerCase('tr');
  for (const [k, re] of Object.entries(MOOD_KEYS)) if (re.test(m)) return k;
  return 'merak';
}

// Konudan bağımsız, doğada sabit renkler (arı sarısı, ağaç yeşili, su mavisi…). Stil işlemine yine girer.
const NATURE = {
  bee: '#f4c430', beeDark: '#2b2118', wing: '#e8f4ff',
  leaf: '#4f9a4a', leafDark: '#357a35', trunk: '#8a5a3b',
  water: '#3b9ae1', waterLight: '#a6d8f5', sun: '#ffc233', sunRay: '#ffa41b',
  earthSea: '#2f7fc1', earthLand: '#5aa55a', fish: '#ff8c42', fishFin: '#ffb37a',
  bird: '#5aa9e6', beak: '#f5a623', cat: '#c98b5a', dog: '#a87048', dogEar: '#6e4a2f',
  metal: '#b8c2cc', metalDark: '#7d8894', suit: '#eef1f4', visor: '#29435c', coat: '#f7f7f4',
  butterfly: '#9b6bd6', butterfly2: '#f2a541', moon: '#e6e2d6',
};
// Fixed detail colours of the dimensional character shading (2.5D engine): occlusion ink, highlights, blush…
const DETAIL = {
  shadow: '#1d1a2e', white: '#ffffff', blush: '#e8846b', lips: '#e0736a', ear: '#b5544a',
  buckle: '#d9c27a', catEar: '#e8a0a0', rivet: '#2a3440',
};
const SKIN_TONES = ['#f1c7a4', '#d9a37c', '#b67a54', '#8c5a3c', '#e8b48f'];
const HAIR = { dark: '#2e2320', brown: '#5b3a29', blond: '#c9a25b', white: '#e9e6e1', red: '#8f3f22' };

// --- Stiller -------------------------------------------------------------
const THEMES = {
  sade: { name: 'sade', effects: { grain: 0, vignette: 0, pixel: 0 }, darkness: 0, characters: true },
  sinematik: { name: 'sinematik', effects: { grain: 0.55, vignette: 0.7, pixel: 0.3 }, darkness: 0.2, characters: true },
};

const DESIGN_KEYS = ['style', 'quality', 'format', 'secondLine', 'uiDetails', 'characters', 'subtitleScale', 'darkness', 'grain', 'vignette', 'pixel'];

// Visual quality preset of the 2.5D engine (remotion/engine/quality.js). "auto": Sade → standard, Sinematik → cinematic.
// "classic" draws with the original flat 2D renderer. Older videos have no value and get "auto".
const LANGUAGES = ['tr', 'en'];
const QUALITY_VALUES = ['auto', 'classic', 'standard', 'cinematic', 'premium'];

// Tasarım parametrelerini sınırlar içinde, tüm alanları dolu düz bir nesneye çevirir.
// Kitle "Çocuk" ise sinematik stil, ikinci satır ve arayüz detayları kapatılır.
function normalizeDesign(design, audience) {
  const d = design && typeof design === 'object' ? design : {};
  const kid = audience === 'Çocuk';
  const style = !kid && d.style === 'sinematik' ? 'sinematik' : 'sade';
  const theme = THEMES[style];
  const cine = style === 'sinematik';
  const num = (v, def, min = 0, max = 1) => {
    const n = typeof v === 'string' ? Number(v) : v;
    return typeof n === 'number' && Number.isFinite(n) ? Math.min(max, Math.max(min, Math.round(n * 100) / 100)) : def;
  };
  const bool = (v, def) => (typeof v === 'boolean' ? v : v === 'true' ? true : v === 'false' ? false : def);
  return {
    style,
    quality: QUALITY_VALUES.includes(d.quality) ? d.quality : 'auto',
    format: ['yatay', 'kare'].includes(d.format) ? d.format : 'dikey',
    secondLine: !kid && bool(d.secondLine, false),
    uiDetails: cine && bool(d.uiDetails, false),
    characters: bool(d.characters, theme.characters),
    subtitleScale: num(d.subtitleScale, 1, 0.7, 1.6),
    darkness: num(d.darkness, theme.darkness),
    grain: cine ? num(d.grain, theme.effects.grain) : 0,
    vignette: cine ? num(d.vignette, theme.effects.vignette) : 0,
    pixel: cine ? num(d.pixel, theme.effects.pixel) : 0,
    // Senaryo ve anlatım dili: "tr" (varsayılan; eski videolar) veya "en". Yalnızca yeni videoda panelden seçilir.
    language: LANGUAGES.includes(d.language) ? d.language : 'tr',
    // Ses (görüntüyü etkilemez)
    narration: bool(d.narration, true),
    sfx: bool(d.sfx, true),
    // Diyalog: karakterler kendi sesleriyle konuşur (senarist aşaması gerekir); varsayılan kapalı
    dialogue: bool(d.dialogue, false),
    // Arka plan müziği (ses kütüphanesinde yatak varsa); varsayılan açık
    music: bool(d.music, true),
    // Anlatım şablonu (src/templates.js); sunucu bilinmeyen şablonu zaten 'klasik'e çevirir
    template: typeof d.template === 'string' && /^[a-z][a-z0-9-]{1,30}$/.test(d.template) ? d.template : 'klasik',
    // Görünüm paketi (yalnız bilinen paketler; yoksa null = plan renkleri, eski davranış)
    pack: typeof d.pack === 'string' && Object.prototype.hasOwnProperty.call(PACKS, d.pack) ? d.pack : null,
    // Otomatik görsel + ses efektleri (remotion/effects.js LEVELS); alan yoksa kapalı (eski videolar değişmez)
    effects: ['off', 'az', 'normal', 'cok'].includes(d.effects) ? d.effects : 'off',
    voice: ['kadin', 'erkek'].includes(d.voice) ? d.voice : 'otomatik',
    // Panelin "Ses" adımı: hangi kitlenin sesi (boş = videonun kitlesi) ve ses sağlayıcısı (boş = .env'deki TTS_PROVIDER)
    voiceProfile: ['Çocuk', 'Genç', 'Yetişkin', 'Herkes'].includes(d.voiceProfile) ? d.voiceProfile : null,
    ttsProvider: ['edge', 'elevenlabs', 'azure', 'google', 'piper'].includes(d.ttsProvider) ? d.ttsProvider : null,
    // Konuşma hızı çarpanı (panelden): 0.8 yavaş … 1.2 hızlı; .env'deki TTS_RATE ile çarpılır
    speechRate: num(d.speechRate, 1, 0.8, 1.2),
    // Kamera hız katsayısı: ölçülmüş stil profilinin motion_mean değeri (0,02-0,06). 0,04 = eski videoların hızı.
    motionSpeed: clampMotionSpeed(d.motionSpeed),
    // Zemin rengi: stil profilinin palette_base rengi; videonun en alt katmanı (mekân SVG'sinin altında).
    // Yoksa null → tema arka planı (eski videolar aynen).
    baseColor: normHex(d.baseColor) || null,
    // Parlaklık hedefi: ölçülmüş profilin lum_mean değeri (0-1) ya da null. exposure: render öncesi ölçülerek
    // bulunan ton katmanı oranı (0 = kapalı); mekânın üstünde, vinyetin altında zemin rengine doğru karıştırır.
    targetLum: typeof d.targetLum === 'number' && d.targetLum > 0 && d.targetLum < 1 ? Math.round(d.targetLum * 1000) / 1000 : null,
    // Üst sınır 0.3 (src/render.js MAX_EXPOSURE): daha koyu bir perde kareyi gri bir sise boğar; eski sürümler de buna iner.
    exposure: num(d.exposure, 0, 0, 0.3),
    // Görüntü motoru: "2d" (Remotion çizimi; eski videolar) ya da "blender" (her sahne GPU'da 3B render edilir)
    engine: d.engine === 'blender' ? 'blender' : '2d',
  };
}

const MOTION_SPEED = { min: 0.02, max: 0.06, neutral: 0.04 };
function clampMotionSpeed(v) {
  const n = typeof v === 'string' ? Number(v) : v;
  if (typeof n !== 'number' || !Number.isFinite(n)) return MOTION_SPEED.neutral;
  return Math.round(Math.min(MOTION_SPEED.max, Math.max(MOTION_SPEED.min, n)) * 1000) / 1000;
}
// Kamera hareket genliğinin çarpanı: 0,5 (0,02) … 1 (0,04) … 1,5 (0,06)
const motionFactor = (design) => clampMotionSpeed(design && design.motionSpeed) / MOTION_SPEED.neutral;

// --- Plan → tema ----------------------------------------------------------
function planColors(plan) {
  const list = Array.isArray(plan && plan.palette) ? plan.palette.map(normHex).filter(Boolean) : [];
  const uniq = [...new Set(list)].slice(0, 5);
  return uniq.length >= 3 ? uniq : MOOD_PALETTES[moodKey(plan && plan.mood)];
}

// Renk dönüşümü: stil ve kitleye göre (Sinematik: koyu ve az doygun; Çocuk: sıcak ve yumuşak)
function styler(style, audience) {
  const cine = style === 'sinematik';
  const kid = audience === 'Çocuk';
  return (hex) => {
    let [h, s, l] = hexToHsl(hex);
    if (kid) {
      s = s * 0.82;
      l = 0.42 + l * 0.5; // yumuşak, açık tonlar
      const dh = ((35 - h + 540) % 360) - 180; // tonu hafifçe sıcağa çek
      h = h + dh * 0.12;
    }
    if (cine) {
      s = s * 0.55;
      l = l * 0.72;
    }
    return hslToHex([h, clamp(s), clamp(l)]);
  };
}

// Okunur yazı: zemine göre beyaz ya da koyu; gerekirse zemini koyulaştırarak en az 4.5 kontrast sağlar.
function readablePair(plate, darkInk) {
  if (contrast(WHITE, plate) >= 4.5) return { plate, ink: WHITE };
  if (contrast(darkInk, plate) >= 4.5) return { plate, ink: darkInk };
  let p = plate;
  for (let i = 0; i < 20 && contrast(WHITE, p) < 4.5; i++) p = mix(p, BLACK, 0.12);
  return { plate: p, ink: WHITE };
}

// Planı ve stili okuyup videonun tüm renklerini üretir.
function buildTheme(plan, style, audience) {
  const cine = style === 'sinematik';
  const tf = styler(style, audience);
  const cols = planColors(plan).map(tf);
  // İlk renk ana zemin; vurgu, zeminden en belirgin ayrılan renk.
  const base = cols[0];
  const others = cols.slice(1);
  const accent = [...others].sort((a, b) => contrast(b, base) - contrast(a, base))[0] || mix(base, WHITE, 0.5);
  const support = others.filter((c) => c !== accent);
  const [bh, bs] = hexToHsl(base);
  const darkInk = hslToHex([bh, Math.min(bs, 0.35), 0.1]);

  let p;
  if (cine) {
    const bg = hslToHex([bh, bs * 0.8, 0.17]);
    const plate = hslToHex([bh, 0.25, 0.05]);
    p = {
      bg, bgDeep: hslToHex([bh, bs * 0.8, 0.09]), far: hslToHex([bh, bs * 0.7, 0.25]),
      mid: withL(support[0] || accent, 0.28), near: withL(support[1] || base, 0.13),
      accent: withL(accent, clamp(hexToHsl(accent)[2], 0.5, 0.66)),
      line: mix(bg, accent, 0.45), dust: mix(bg, WHITE, 0.55),
      ink: mix(WHITE, accent, 0.06), inkStroke: plate, plate, note: mix(WHITE, accent, 0.3),
    };
  } else {
    // Sade: düz renkler; zemin ne çok koyu ne çok parlak olsun ki karakterler seçilsin.
    const bg = withL(base, clamp(hexToHsl(base)[2], 0.42, 0.82));
    const lightBg = luminance(bg) > 0.3;
    const pair = readablePair(withL(base, lightBg ? 0.2 : 0.14), darkInk);
    p = {
      bg, bgDeep: withL(bg, clamp(hexToHsl(bg)[2] - 0.1)), far: mix(bg, WHITE, 0.25),
      mid: support[0] || mix(bg, accent, 0.5), near: support[1] || mix(bg, BLACK, 0.18),
      accent, line: mix(bg, lightBg ? BLACK : WHITE, 0.25), dust: mix(bg, WHITE, 0.6),
      ink: pair.ink, inkStroke: pair.plate, plate: pair.plate, note: mix(pair.ink, pair.plate, 0.18),
    };
  }
  // Karakter kıyafetleri: plan renkleri, zeminden ayrışacak şekilde
  const clothes = cols.map((c) => (contrast(c, p.bg) < 1.6 ? withL(c, hexToHsl(c)[2] > 0.5 ? 0.3 : 0.72) : c));
  return {
    ...p,
    palette: cols,
    clothes,
    nature: Object.fromEntries(Object.entries(NATURE).map(([k, v]) => [k, tf(v)])),
    skins: SKIN_TONES.map((c) => (cine ? mix(c, p.bg, 0.15) : c)),
    hair: Object.fromEntries(Object.entries(HAIR).map(([k, v]) => [k, cine ? mix(v, p.bg, 0.15) : v])),
    face: hslToHex([bh, 0.3, 0.12]),
    black: BLACK,
    white: WHITE,
    flash: mix(WHITE, accent, 0.08),
    rec: hslToHex([4, 0.68, 0.54]),
    shadow: alpha(BLACK, cine ? 0.4 : 0.18),
  };
}

// Görünüm paketleri (anlatım şablonu, docs/belgesel-plani.md Aşama 3): senarist konuya göre seçer (adaptation.theme).
// Paket plan renklerinin yerine kendi paletini, ışık ayarlarını ve bir doku katmanını (Atmosphere/PackTexture) getirir.
// Mekânlar ve karakterler aynı kalır; yalnızca renk, ışık ve doku değişir.
const PACKS = {
  noir: { palette: ['#3a3029', '#c9a45c', '#6e5a48', '#e6d8bd'], grain: 0.5, vignette: 0.8, darkness: 0.22, texture: 'sepia', grade: [{ color: '#7a5634', blend: 'color', opacity: 0.5 }, { color: '#1a120c', blend: 'multiply', opacity: 0.18 }] },
  arsiv: { palette: ['#c9a874', '#7a4f2c', '#f1e3c4', '#4a3424'], grain: 0.3, vignette: 0.5, darkness: 0.05, texture: 'paper', grade: [{ color: '#a8743c', blend: 'color', opacity: 0.32 }, { color: '#f0dcae', blend: 'multiply', opacity: 0.4 }] },
  kozmik: { palette: ['#1c1a4a', '#f2c14e', '#7b5cd6', '#3b6fd8'], grain: 0.15, vignette: 0.65, darkness: 0.12, texture: 'stars', grade: [{ color: '#2a1f7a', blend: 'color', opacity: 0.38 }, { color: '#0b0a2a', blend: 'multiply', opacity: 0.35 }] },
  laboratuvar: { palette: ['#dce9f2', '#2f80c8', '#1f3b57', '#7fd1c7'], grain: 0, vignette: 0.15, darkness: 0, texture: 'grid', grade: [{ color: '#7fc4e8', blend: 'soft-light', opacity: 0.45 }, { color: '#e8f4fa', blend: 'screen', opacity: 0.12 }] },
  doga: { palette: ['#9ccf7a', '#f2b544', '#4f8a3a', '#fff3d6'], grain: 0.08, vignette: 0.3, darkness: 0, texture: 'light', grade: [{ color: '#7fbf4a', blend: 'soft-light', opacity: 0.45 }, { color: '#ffd98a', blend: 'soft-light', opacity: 0.3 }] },
};
const PACK_IDS = Object.keys(PACKS);
// Doku katmanı renkleri (Atmosphere/PackTexture): bileşenlerde sabit renk kodu olmaz
const TEXTURE_COLORS = { stain: 'rgba(120,80,40,0.17)', star: '#ffffff', sunlight: '#fff2c4' };

// Video tarafı: normalize edilmiş tasarım + plandan üretilen renkler (paket varsa paketin renkleri ve ışığı)
function resolveDesign(design, audience, plan) {
  const n = normalizeDesign(design, audience);
  const pack = n.pack && PACKS[n.pack];
  if (!pack) return { ...n, theme: { ...THEMES[n.style], palette: buildTheme(plan, n.style, audience) } };
  const lit = { ...n, grain: Math.max(n.grain, pack.grain), vignette: Math.max(n.vignette, pack.vignette), darkness: Math.max(n.darkness, pack.darkness), texture: pack.texture, grade: pack.grade, textureColors: TEXTURE_COLORS };
  return { ...lit, theme: { ...THEMES[n.style], palette: buildTheme({ ...(plan || {}), palette: pack.palette }, n.style, audience) } };
}

module.exports = {
  FONT_FAMILY, THEMES, PACKS, PACK_IDS, DESIGN_KEYS, DETAIL, QUALITY_VALUES, LANGUAGES, MOOD_PALETTES, normalizeDesign, resolveDesign, buildTheme,
  FX_COLORS, contrast, luminance, mix, alpha, normHex, hexToHsl, hslToHex, withL, moodKey,
  MOTION_SPEED, clampMotionSpeed, motionFactor,
};
