// Konuya göre tasarım planı ve akıcı anlatım kontrolü (gerçek yapay zekâ + gerçek video).
// Kullanım: önce "npm start", sonra başka pencerede "npm run plan-check"
require('dotenv').config({ quiet: true });
const path = require('path');
const fs = require('fs');
const zlib = require('zlib');
const { execFileSync } = require('child_process');
const { buildTheme, contrast, hexToHsl } = require('../remotion/theme');
const { isFullSentence, wordCount, WORDS_PER_SEC } = require('../src/script');

const BASE = `http://localhost:${process.env.PORT || 3100}`;
const OUT = path.resolve(process.env.OUT_DIR || path.join(__dirname, '..', 'out'));
const FRAMES_DIR = process.argv[2] || path.join(OUT, 'plan-check');
const BIN = (() => {
  const dir = path.join(__dirname, '..', 'node_modules', '@remotion');
  const d = fs.readdirSync(dir).find((x) => x.startsWith('compositor-'));
  return path.join(dir, d, 'ffmpeg' + (process.platform === 'win32' ? '.exe' : ''));
})();

let cookie = '';
async function call(method, url, body) {
  if (method === 'POST' && url === '/api/videos' && body && !('styleProfileId' in body)) body = { ...body, styleProfileId: body.style === 'sinematik' ? 'builtin-sinematik' : 'builtin-sade' }; // profil zorunlu
  for (;;) {
    const res = await fetch(BASE + url, {
      method,
      headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    const sc = res.headers.get('set-cookie');
    if (sc) cookie = sc.split(';')[0];
    const data = await res.json().catch(() => ({}));
    if (res.status === 429) {
      const wait = Number(res.headers.get('retry-after') || 60);
      console.log(`   (dakikalık sınır: ${wait} sn bekleniyor)`);
      await new Promise((r) => setTimeout(r, (wait + 1) * 1000));
      continue;
    }
    return { status: res.status, data };
  }
}
async function job(body) {
  const t = Date.now();
  const start = await call('POST', '/api/videos', body);
  if (start.status !== 202) return { ok: false, data: start.data, start };
  for (;;) {
    const j = await call('GET', `/api/jobs/${start.data.jobId}`);
    if (j.data.status === 'done') return { ok: true, v: j.data.result, start, secs: ((Date.now() - t) / 1000).toFixed(1) };
    if (j.data.status === 'error') return { ok: false, data: j.data, start };
    await new Promise((r) => setTimeout(r, 1500));
  }
}
const fileOf = (v) => path.join(OUT, process.env.ADMIN_USER, v.projectId, `video_v${v.version}.mp4`);
function frame(file, sec, name, width = 360) {
  const out = path.join(FRAMES_DIR, name);
  execFileSync(BIN, ['-v', 'error', '-y', '-ss', String(sec), '-i', file, '-frames:v', '1', '-vf', `scale=${width}:-2`, out]);
  return out;
}

// Küçük PNG okuyucu (8 bit RGB/RGBA): ortalama parlaklık ölçmek için
function readPng(file) {
  const buf = fs.readFileSync(file);
  let pos = 8, w, h, type, idat = [];
  while (pos < buf.length) {
    const len = buf.readUInt32BE(pos);
    const name = buf.toString('ascii', pos + 4, pos + 8);
    const data = buf.subarray(pos + 8, pos + 8 + len);
    if (name === 'IHDR') { w = data.readUInt32BE(0); h = data.readUInt32BE(4); type = data[9]; }
    if (name === 'IDAT') idat.push(data);
    pos += 12 + len;
  }
  const bpp = type === 6 ? 4 : 3;
  const raw = zlib.inflateSync(Buffer.concat(idat));
  const px = Buffer.alloc(w * h * bpp);
  const stride = w * bpp;
  for (let y = 0; y < h; y++) {
    const f = raw[y * (stride + 1)];
    for (let x = 0; x < stride; x++) {
      const v = raw[y * (stride + 1) + 1 + x];
      const a = x >= bpp ? px[y * stride + x - bpp] : 0;
      const b = y > 0 ? px[(y - 1) * stride + x] : 0;
      const c = x >= bpp && y > 0 ? px[(y - 1) * stride + x - bpp] : 0;
      let r;
      if (f === 0) r = v; else if (f === 1) r = v + a; else if (f === 2) r = v + b; else if (f === 3) r = v + ((a + b) >> 1);
      else { const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c); r = v + (pa <= pb && pa <= pc ? a : pb <= pc ? b : c); }
      px[y * stride + x] = r & 255;
    }
  }
  return { w, h, bpp, px };
}
function stats(file) {
  const { w, h, bpp, px } = readPng(file);
  let lum = 0, sat = 0;
  for (let i = 0; i < w * h; i++) {
    const r = px[i * bpp], g = px[i * bpp + 1], b = px[i * bpp + 2];
    lum += (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
    sat += mx ? (mx - mn) / mx : 0;
  }
  return { lum: lum / (w * h), sat: sat / (w * h) };
}

const results = [];
function check(name, ok, info = '') {
  results.push({ name, ok });
  console.log(`${ok ? 'GEÇTİ' : 'KALDI'}  ${name}${info ? '  — ' + info : ''}`);
}
const hues = (pal) => pal.map((c) => Math.round(hexToHsl(c)[0]));
const anyHue = (pal, lo, hi) => pal.some((c) => { const [h, s] = hexToHsl(c); return s > 0.15 && h >= lo && h <= hi; });

// Anlatım kontrolü (Test 4)
function narrationOk(v) {
  const bad = v.script.scenes.filter((s) => !isFullSentence(s.text) || wordCount(s.text) > s.seconds * WORDS_PER_SEC.max);
  const sum = v.script.scenes.reduce((a, s) => a + s.seconds, 0);
  return { ok: bad.length === 0 && sum === v.duration, bad, sum };
}

(async () => {
  fs.mkdirSync(FRAMES_DIR, { recursive: true });
  await call('POST', '/api/login', { username: process.env.ADMIN_USER, password: process.env.ADMIN_PASSWORD });

  const topics = [
    { key: 'aile', topic: 'Bir aile nasıl oluşur?', duration: 30, chars: ['anne', 'baba', 'cocuk', 'dede', 'nine'], hue: [10, 60], hueName: 'sıcak (sarı-turuncu)' },
    { key: 'doga', topic: 'Arılar balı nasıl yapar?', duration: 15, chars: ['ari', 'agac', 'kelebek', 'kus'], hue: [40, 170], hueName: 'doğa (sarı-yeşil)' },
    { key: 'bilim', topic: 'Mıknatıslar nasıl çalışır?', duration: 15, chars: ['bilimci', 'ogretmen', 'robot', 'dunya', 'doktor'], hue: [190, 290], hueName: 'bilim (mavi-mor)' },
  ];
  const made = {};
  console.log('\n— Test 1: üç farklı konu (Sade, dikey) —');
  for (const t of topics) {
    const r = await job({ topic: t.topic, audience: 'Herkes', duration: t.duration, style: 'sade', format: 'dikey' });
    if (!r.ok) { check(`${t.key}: video üretildi`, false, JSON.stringify(r.data)); continue; }
    made[t.key] = r.v;
    const pl = r.v.script.plan;
    console.log(`   ${t.topic} (${r.secs} sn): mood=${pl.mood} palette=${pl.palette.join(' ')} (ton ${hues(pl.palette).join('/')}) karakterler=${pl.characters.join(',')} arka plan=${pl.background}`);
    check(`${t.key}: karakterler konuya uygun`, pl.characters.length > 0 && pl.characters.every((c) => t.chars.includes(c)) , pl.characters.join(', '));
    check(`${t.key}: renkler konuya uygun — ${t.hueName}`, anyHue(pl.palette, t.hue[0], t.hue[1]), pl.palette.join(' '));
    const n = narrationOk(r.v);
    check(`${t.key}: her sahne tam cümle ve süreye uyuyor (Test 4)`, n.ok, n.ok ? `${r.v.script.scenes.length} sahne, toplam ${n.sum} sn` : JSON.stringify(n.bad.map((s) => [s.seconds, s.text])));
    r.v.script.scenes.slice(0, 2).forEach((s, i) => console.log(`     ${i + 1}) [${s.seconds} sn] ${s.text}`));
    let at = 0;
    r.v.script.scenes.forEach((s, i) => { if (i < 3) frame(fileOf(r.v), at + s.seconds * 0.6, `${t.key}-sade-s${i + 1}.png`); at += s.seconds; });
  }
  const pals = Object.values(made).map((v) => v.script.plan.palette[0]);
  check('Üç konunun ana rengi birbirinden farklı (varsayılan renk yok)', new Set(pals).size === pals.length, pals.join(' '));

  console.log('\n— Test 2: aynı konu Sade ve Sinematik —');
  const cine = await job({ topic: topics[1].topic, audience: 'Herkes', duration: 15, style: 'sinematik', format: 'dikey' });
  if (cine.ok && made.doga) {
    const a = stats(frame(fileOf(made.doga), 2.5, 'doga-sade-karsilastirma.png', 180));
    const b = stats(frame(fileOf(cine.v), 2.5, 'doga-sinematik-karsilastirma.png', 180));
    frame(fileOf(cine.v), 2.5, 'doga-sinematik-s1.png');
    console.log(`   sade: parlaklık ${a.lum.toFixed(2)}, doygunluk ${a.sat.toFixed(2)} | sinematik: parlaklık ${b.lum.toFixed(2)}, doygunluk ${b.sat.toFixed(2)}`);
    check('Sinematik belirgin şekilde daha koyu', b.lum < a.lum * 0.7);
    check('Sinematik daha az doygun', b.sat < a.sat);
    const n = narrationOk(cine.v);
    check('Sinematik: her sahne tam cümle ve süreye uyuyor (Test 4)', n.ok, JSON.stringify(n.bad.map((s) => s.text)));
  } else check('Sinematik video üretildi', false, JSON.stringify(cine.data));

  console.log('\n— Test 3: Çocuk kitlesinde Sinematik pasif —');
  const kid = await job({ topic: 'Kelebekler nasıl uçar?', audience: 'Çocuk', duration: 15, style: 'sinematik', format: 'dikey' });
  check('Çocuk + Sinematik isteği Sade olarak üretildi', kid.ok && kid.v.design.style === 'sade', kid.ok ? kid.v.design.style : JSON.stringify(kid.data));
  if (kid.ok) {
    const n = narrationOk(kid.v);
    check('Çocuk: her sahne tam cümle ve süreye uyuyor (Test 4)', n.ok, JSON.stringify(n.bad.map((s) => s.text)));
    frame(fileOf(kid.v), 2.5, 'cocuk-s1.png');
    console.log(`   palette=${kid.v.script.plan.palette.join(' ')} karakterler=${kid.v.script.plan.characters.join(',')}`);
  }

  console.log('\n— Test 5: yazı kontrastı —');
  const all = [...Object.values(made), cine.ok && cine.v, kid.ok && kid.v].filter(Boolean);
  for (const v of all) {
    const th = buildTheme(v.script.plan, v.design.style, v.audience);
    const c = contrast(th.ink, th.plate);
    check(`Kontrast ${v.title} (${v.design.style})`, c >= 4.5, `${c.toFixed(1)}:1 (yazı ${th.ink}, zemin ${th.plate})`);
  }

  const failed = results.filter((r) => !r.ok).length;
  console.log(`\n${results.length - failed}/${results.length} kontrol geçti. Kareler: ${FRAMES_DIR}`);
  process.exit(failed ? 1 : 0);
})().catch((e) => {
  console.error('Beklenmeyen hata:', e);
  process.exit(1);
});
