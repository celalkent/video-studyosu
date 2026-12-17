// Karakter (manken) görsellerinin denetimi: PNG, JPEG ve WEBP. Dosya hiç değiştirilmez; yalnızca okunur.
// - Biçim dosyanın ilk baytlarından anlaşılır (uzantıya güvenilmez).
// - Boyut başlıktan okunur; bütünlük biçime göre denetlenir:
//     PNG : her parçanın CRC'si + IDAT verisinin tamamı açılır, açılan bayt sayısı boyutla tutmalı
//     JPEG: işaretçi (marker) dizisi baştan sona yürünür, SOF ve EOI zorunlu (yarıda kesilmiş dosya yakalanır)
//     WEBP: RIFF boyu dosya boyuyla tutmalı, parçalar dosya içinde kalmalı, VP8/VP8L imzası doğru olmalı
// - Hareketli görsel (APNG, hareketli WEBP) desteklenmez.
// Yüz tanıma ya da kişi tespiti YAPILMAZ (yüklemede kullanıcının onay kutusu bunun yerini tutar).
const zlib = require('zlib');

const FORMATS = { png: 'image/png', jpeg: 'image/jpeg', webp: 'image/webp' };
const EXT_FORMAT = { png: 'png', jpg: 'jpeg', jpeg: 'jpeg', webp: 'webp' };

class ImageError extends Error {
  constructor(message, code = 'IMAGE_INVALID') {
    super(message);
    this.code = code;
  }
}
const bad = (msg) => { throw new ImageError(msg); };

function sniff(buf) {
  if (buf.length >= 8 && buf.readUInt32BE(0) === 0x89504e47 && buf.readUInt32BE(4) === 0x0d0a1a0a) return 'png';
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpeg';
  if (buf.length >= 12 && buf.toString('latin1', 0, 4) === 'RIFF' && buf.toString('latin1', 8, 12) === 'WEBP') return 'webp';
  return null;
}

// --- PNG -----------------------------------------------------------------------------------------
let crcTable;
function crc32(buf, start, end) {
  if (!crcTable) {
    crcTable = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      crcTable[n] = c >>> 0;
    }
  }
  let x = 0xffffffff;
  for (let i = start; i < end; i++) x = crcTable[(x ^ buf[i]) & 255] ^ (x >>> 8);
  return (x ^ 0xffffffff) >>> 0;
}
const PNG_CHANNELS = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 };
function checkPng(buf) {
  let off = 8;
  let ihdr = null;
  let trns = false;
  let ended = false;
  const idat = [];
  while (off < buf.length) {
    if (off + 12 > buf.length) bad('PNG dosyası yarıda kesilmiş.');
    const len = buf.readUInt32BE(off);
    const type = buf.toString('latin1', off + 4, off + 8);
    const end = off + 12 + len;
    if (end > buf.length) bad('PNG dosyası yarıda kesilmiş.');
    if (crc32(buf, off + 4, off + 8 + len) !== buf.readUInt32BE(off + 8 + len)) bad(`PNG dosyası bozuk (${type} parçası hatalı).`);
    const data = buf.subarray(off + 8, off + 8 + len);
    if (type === 'IHDR') {
      if (len !== 13) bad('PNG başlığı bozuk.');
      ihdr = { width: data.readUInt32BE(0), height: data.readUInt32BE(4), depth: data[8], color: data[9], interlace: data[12] };
    } else if (type === 'acTL') {
      throw new ImageError('Hareketli PNG (APNG) desteklenmiyor. Durağan bir görsel yükleyin.', 'IMAGE_UNSUPPORTED');
    } else if (type === 'tRNS') {
      trns = true;
    } else if (type === 'IDAT') {
      idat.push(data);
    } else if (type === 'IEND') {
      ended = true;
      break;
    }
    off = end;
  }
  if (!ihdr) bad('PNG başlığı bulunamadı.');
  if (!ended) bad('PNG dosyası yarıda kesilmiş (IEND yok).');
  if (!idat.length) bad('PNG dosyasında görüntü verisi yok.');
  const ch = PNG_CHANNELS[ihdr.color];
  if (!ch || ![1, 2, 4, 8, 16].includes(ihdr.depth)) bad('PNG renk biçimi desteklenmiyor.');
  let raw;
  try {
    raw = zlib.inflateSync(Buffer.concat(idat));
  } catch {
    bad('PNG görüntü verisi açılamadı (dosya bozuk).');
  }
  // Satır başına 1 süzgeç baytı + piksel baytları; geçmeli (interlace) görselde 7 alt görüntü toplanır
  const rowBytes = (w) => (w ? 1 + Math.ceil((w * ch * ihdr.depth) / 8) : 0);
  let expected = 0;
  if (ihdr.interlace) {
    const passes = [[0, 0, 8, 8], [4, 0, 8, 8], [0, 4, 4, 8], [2, 0, 4, 4], [0, 2, 2, 4], [1, 0, 2, 2], [0, 1, 1, 2]];
    for (const [x0, y0, dx, dy] of passes) {
      const w = Math.ceil((ihdr.width - x0) / dx);
      const h = Math.ceil((ihdr.height - y0) / dy);
      if (w > 0 && h > 0) expected += rowBytes(w) * h;
    }
  } else {
    expected = rowBytes(ihdr.width) * ihdr.height;
  }
  if (raw.length !== expected) bad('PNG görüntü verisi eksik ya da fazla (dosya bozuk).');
  return { width: ihdr.width, height: ihdr.height, alphaChannel: ihdr.color === 4 || ihdr.color === 6 || trns };
}

// --- JPEG ----------------------------------------------------------------------------------------
const SOF = new Set([0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf]);
function checkJpeg(buf) {
  let off = 2;
  let size = null;
  let scan = false;
  while (off < buf.length) {
    if (buf[off] !== 0xff) bad('JPEG dosyası bozuk (işaretçi dizisi hatalı).');
    let m = buf[off + 1];
    while (m === 0xff && off + 2 < buf.length) { off += 1; m = buf[off + 1]; } // dolgu baytları
    if (m === undefined) bad('JPEG dosyası yarıda kesilmiş.');
    if (m === 0xd9) {
      if (!size) bad('JPEG dosyasında görüntü başlığı yok.');
      if (!scan) bad('JPEG dosyasında görüntü verisi yok.');
      return { width: size.width, height: size.height, alphaChannel: false };
    }
    if (m === 0x01 || (m >= 0xd0 && m <= 0xd7)) { off += 2; continue; }
    if (off + 4 > buf.length) bad('JPEG dosyası yarıda kesilmiş.');
    const len = buf.readUInt16BE(off + 2);
    if (len < 2 || off + 2 + len > buf.length) bad('JPEG dosyası yarıda kesilmiş.');
    if (SOF.has(m)) {
      if (len < 7) bad('JPEG başlığı bozuk.');
      size = { height: buf.readUInt16BE(off + 5), width: buf.readUInt16BE(off + 7) };
    }
    off += 2 + len;
    if (m === 0xda) {
      // Sıkıştırılmış veri: bir sonraki gerçek işaretçiye (0xFF 00 ve RSTn dışı) kadar atla
      scan = true;
      while (off < buf.length - 1) {
        if (buf[off] === 0xff && buf[off + 1] !== 0x00 && !(buf[off + 1] >= 0xd0 && buf[off + 1] <= 0xd7) && buf[off + 1] !== 0xff) break;
        off += 1;
      }
      if (off >= buf.length - 1) bad('JPEG dosyası yarıda kesilmiş (bitiş işaretçisi yok).');
    }
  }
  bad('JPEG dosyası yarıda kesilmiş (bitiş işaretçisi yok).');
}

// --- WEBP ----------------------------------------------------------------------------------------
function checkWebp(buf) {
  const riff = buf.readUInt32LE(4);
  if (riff + 8 !== buf.length) bad(riff + 8 > buf.length ? 'WEBP dosyası yarıda kesilmiş.' : 'WEBP dosyası bozuk (boyu tutmuyor).');
  let off = 12;
  let info = null;
  let alpha = false;
  let image = false;
  while (off < buf.length) {
    if (off + 8 > buf.length) bad('WEBP dosyası bozuk.');
    const type = buf.toString('latin1', off, off + 4);
    const len = buf.readUInt32LE(off + 4);
    const start = off + 8;
    if (start + len > buf.length) bad('WEBP dosyası yarıda kesilmiş.');
    const d = buf.subarray(start, start + len);
    if (type === 'VP8X') {
      if (len < 10) bad('WEBP başlığı bozuk.');
      if (d[0] & 0x02) throw new ImageError('Hareketli WEBP desteklenmiyor. Durağan bir görsel yükleyin.', 'IMAGE_UNSUPPORTED');
      alpha = alpha || !!(d[0] & 0x10);
      info = { width: 1 + d.readUIntLE(4, 3), height: 1 + d.readUIntLE(7, 3) };
    } else if (type === 'ANIM' || type === 'ANMF') {
      throw new ImageError('Hareketli WEBP desteklenmiyor. Durağan bir görsel yükleyin.', 'IMAGE_UNSUPPORTED');
    } else if (type === 'ALPH') {
      alpha = true;
    } else if (type === 'VP8 ') {
      if (len < 10 || d[3] !== 0x9d || d[4] !== 0x01 || d[5] !== 0x2a) bad('WEBP görüntü verisi bozuk.');
      const size = { width: d.readUInt16LE(6) & 0x3fff, height: d.readUInt16LE(8) & 0x3fff };
      info = info || size;
      image = true;
    } else if (type === 'VP8L') {
      if (len < 5 || d[0] !== 0x2f) bad('WEBP görüntü verisi bozuk.');
      const bits = d.readUInt32LE(1);
      const size = { width: 1 + (bits & 0x3fff), height: 1 + ((bits >>> 14) & 0x3fff) };
      alpha = alpha || !!((bits >>> 28) & 1);
      info = info || size;
      image = true;
    }
    off = start + len + (len & 1); // parçalar çift bayta hizalanır
  }
  if (!info || !image) bad('WEBP dosyasında görüntü verisi yok.');
  return { ...info, alphaChannel: alpha };
}

/**
 * Bir görsel dosyasını denetler. Hata: ImageError (mesaj kullanıcıya gösterilebilir).
 * @param {Buffer} buf  dosyanın tamamı
 * @param {object} o    { ext: kullanıcının dosya uzantısı, minSide: en küçük kenar (px) }
 * @returns {{ format: 'png'|'jpeg'|'webp', mime: string, width: number, height: number, alphaChannel: boolean }}
 */
function inspectImage(buf, { ext = null, minSide = 512 } = {}) {
  if (!buf || !buf.length) bad('Dosya boş.');
  const format = sniff(buf);
  if (!format) throw new ImageError('Desteklenmeyen dosya türü. Yalnızca PNG, JPG ve WEBP kabul edilir.', 'IMAGE_UNSUPPORTED');
  if (ext && EXT_FORMAT[String(ext).toLowerCase()] && EXT_FORMAT[String(ext).toLowerCase()] !== format) {
    throw new ImageError('Dosyanın içeriği uzantısıyla uyuşmuyor.', 'IMAGE_UNSUPPORTED');
  }
  const r = format === 'png' ? checkPng(buf) : format === 'jpeg' ? checkJpeg(buf) : checkWebp(buf);
  if (!(r.width > 0 && r.height > 0)) bad('Görselin boyutu okunamadı.');
  if (r.width > 12000 || r.height > 12000) throw new ImageError('Görsel çok büyük (en fazla 12000 px).', 'IMAGE_TOO_LARGE');
  if (Math.min(r.width, r.height) < minSide) {
    throw new ImageError(`Görsel çok küçük (${r.width}×${r.height} px). En küçük kenar en az ${minSide} px olmalı.`, 'IMAGE_TOO_SMALL');
  }
  return { format, mime: FORMATS[format], ...r };
}

module.exports = { inspectImage, sniff, ImageError, FORMATS, EXT_FORMAT, crc32 };
