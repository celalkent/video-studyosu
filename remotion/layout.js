import { castPositions } from './engine/castLayout';

// Format (dikey/yatay) için ölçüler ve yazının taşmasını önleyen boyut hesabı.

export const FORMATS = {
  dikey: { width: 1080, height: 1920 },
  yatay: { width: 1920, height: 1080 },
  kare: { width: 1080, height: 1080 },
};

export function getLayout(width, height) {
  const vertical = height > width;
  const u = Math.min(width, height) / 1080; // ölçek birimi
  if (width === height) {
    // Kare (1:1): yatay düzene yakın, ama dar ekran için daha küçük kadro ve dar altyazı
    return {
      vertical: false, square: true, u, width, height,
      padX: 70 * u,
      shapeTop: 110 * u, shapeSize: 380 * u, shapeSizeFirst: 460 * u,
      textBottom: 210 * u, textMaxW: width - 140 * u, textBase: 92 * u, textMaxLines: 3,
      dotsBottom: 70 * u,
      floor: height - 260 * u, castH: 520 * u, castSpread: 0.6,
      subtitle: { bottom: 64 * u, maxW: width - 140 * u, base: 54 * u, maxLines: 2 },
      hud: { pad: 44 * u, font: 28 * u },
    };
  }
  if (vertical) {
    return {
      vertical, u, width, height,
      padX: 70 * u,
      // sade stil
      shapeTop: 300 * u, shapeSize: 520 * u, shapeSizeFirst: 700 * u,
      textBottom: 380 * u, textMaxW: width - 140 * u, textBase: 124 * u, textMaxLines: 3,
      dotsBottom: 150 * u,
      // karakterler zemine basar; altyazı zeminin altındaki boşlukta
      floor: height - 500 * u, castH: 700 * u, castSpread: 0.62,
      subtitle: { bottom: 150 * u, maxW: width - 140 * u, base: 66 * u, maxLines: 2 },
      hud: { pad: 56 * u, font: 34 * u },
    };
  }
  return {
    vertical, u, width, height,
    padX: 90 * u,
    shapeTop: 90 * u, shapeSize: 360 * u, shapeSizeFirst: 440 * u,
    textBottom: 190 * u, textMaxW: width - 260 * u, textBase: 104 * u, textMaxLines: 2,
    dotsBottom: 70 * u,
    floor: height - 250 * u, castH: 600 * u, castSpread: 0.5,
    subtitle: { bottom: 56 * u, maxW: width - 420 * u, base: 56 * u, maxLines: 2 },
    hud: { pad: 48 * u, font: 30 * u },
  };
}

// Kalın yazı için ortalama karakter genişliği (font boyutunun oranı). Bilerek biraz geniş tutuldu.
const CHAR_W = 0.62;

function wrap(words, size, maxW) {
  const lines = [];
  let cur = '';
  for (const w of words) {
    const next = cur ? `${cur} ${w}` : w;
    if (cur && next.length * size * CHAR_W > maxW) {
      lines.push(cur);
      cur = w;
    } else cur = next;
  }
  if (cur) lines.push(cur);
  return lines;
}

// Karakterlerin yatay konumları (ekran genişliğine oran): 1-4 karakter. Kamera planlayıcısıyla ortak (engine/castLayout.js).
export { castPositions };

// Uzun cümleyi altyazı parçalarına böler: her parça en fazla maxLines satır.
// Önce yazıyı biraz küçülterek tümünü sığdırmayı dener; sığmazsa kelimeleri parçalara dengeli dağıtır
// (sonda tek başına kalan kısa kelime olmaz) ve mümkünse virgülden böler.
// Döner: { size, chunks: [{ lines: [..], chars }] }
export function subtitleChunks(text, maxW, maxLines, base, min = base * 0.78) {
  const words = String(text).split(/\s+/).filter(Boolean);
  if (!words.length) return { size: base, chunks: [{ lines: [''], chars: 0 }] };
  const longest = Math.max(...words.map((w) => w.length));
  let size = base;
  while (size > min && (longest * size * CHAR_W > maxW || wrap(words, size, maxW).length > maxLines)) size -= 2;
  if (wrap(words, size, maxW).length <= maxLines) return { size, chunks: [{ lines: wrap(words, size, maxW), chars: text.length }] };
  size = base * 0.9;
  while (size > min && longest * size * CHAR_W > maxW) size -= 2;
  // Parça sayısı: her parça maxLines satıra sığana kadar artır
  for (let k = 2; k <= words.length; k++) {
    const groups = splitBalanced(words, k);
    if (groups.every((g) => wrap(g, size, maxW).length <= maxLines)) {
      return { size, chunks: groups.map((g) => ({ lines: wrap(g, size, maxW), chars: g.join(' ').length })) };
    }
  }
  return { size, chunks: words.map((w) => ({ lines: [w], chars: w.length })) };
}

// Kelimeleri k parçaya karakter sayısına göre dengeli böler; sınır yakınında virgül varsa oradan böler.
function splitBalanced(words, k) {
  const total = words.join(' ').length;
  const groups = [];
  let cur = [];
  let acc = 0;
  for (let i = 0; i < words.length; i++) {
    cur.push(words[i]);
    acc += words[i].length + 1;
    const target = (total * (groups.length + 1)) / k;
    const left = words.length - i - 1;
    const needLeft = k - groups.length - 1;
    const comma = /[,;:]$/.test(words[i]) && acc > target * 0.75;
    if (groups.length < k - 1 && left >= needLeft && (acc >= target || comma)) {
      groups.push(cur);
      cur = [];
    }
  }
  if (cur.length) groups.push(cur);
  return groups;
}

// Metnin maxLines satıra ve maxW genişliğe sığacağı en büyük font boyutu.
export function fitFontSize(text, maxW, maxLines, base, min = base * 0.4) {
  const words = String(text).split(/\s+/).filter(Boolean);
  let size = base;
  while (size > min) {
    const longest = Math.max(...words.map((w) => w.length), 1);
    const lines = wrap(words, size, maxW);
    if (longest * size * CHAR_W <= maxW && lines.length <= maxLines) return size;
    size -= 2;
  }
  return min;
}
