// Tasarım katmanı uçtan uca kontrolü (gerçek yapay zekâ + gerçek video).
// Kullanım: önce "npm start", sonra başka pencerede "npm run design-check"
require('dotenv').config({ quiet: true });
const path = require('path');
const fs = require('fs');
const { execFileSync } = require('child_process');

const BASE = `http://localhost:${process.env.PORT || 3100}`;
const OUT = path.resolve(process.env.OUT_DIR || path.join(__dirname, '..', 'out'));
const FRAMES_DIR = process.argv[2] || path.join(OUT, 'design-check');
const BIN = (() => {
  const dir = path.join(__dirname, '..', 'node_modules', '@remotion');
  const d = fs.readdirSync(dir).find((x) => x.startsWith('compositor-'));
  const ext = process.platform === 'win32' ? '.exe' : '';
  return { ffprobe: path.join(dir, d, 'ffprobe' + ext), ffmpeg: path.join(dir, d, 'ffmpeg' + ext) };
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
async function job(url, body) {
  const t = Date.now();
  const start = await call('POST', url, body);
  if (start.status !== 202) return { ok: false, data: start.data };
  for (;;) {
    const j = await call('GET', `/api/jobs/${start.data.jobId}`);
    if (j.data.status === 'done') return { ok: true, v: j.data.result, secs: ((Date.now() - t) / 1000).toFixed(1) };
    if (j.data.status === 'error') return { ok: false, data: j.data };
    await new Promise((r) => setTimeout(r, 1500));
  }
}
function probe(file) {
  const j = JSON.parse(execFileSync(BIN.ffprobe, ['-v', 'error', '-show_entries', 'stream=codec_name,width,height:format=duration', '-of', 'json', file]).toString());
  return { codec: j.streams[0].codec_name, w: j.streams[0].width, h: j.streams[0].height, duration: Number(j.format.duration) };
}
function frame(file, sec, name, width) {
  const out = path.join(FRAMES_DIR, name);
  execFileSync(BIN.ffmpeg, ['-v', 'error', '-y', '-ss', String(sec), '-i', file, '-frames:v', '1', '-vf', `scale=${width}:-1`, out]);
  return out;
}
const fileOf = (v) => path.join(OUT, process.env.ADMIN_USER, v.projectId, `video_v${v.version}.mp4`);

const results = [];
function check(name, ok, info = '') {
  results.push(ok);
  console.log(`${ok ? 'GEÇTİ' : 'KALDI'}  ${name}${info ? '  — ' + info : ''}`);
}

(async () => {
  fs.mkdirSync(FRAMES_DIR, { recursive: true });
  await call('POST', '/api/login', { username: process.env.ADMIN_USER, password: process.env.ADMIN_PASSWORD });

  // 1) Sade + dikey
  const a = await job('/api/videos', { topic: 'Arılar bal nasıl yapar?', audience: 'Herkes', style: 'sade', format: 'dikey', secondLine: true, duration: 15 });
  check('Sade + dikey video üretildi', a.ok, a.ok ? `${a.secs} sn` : JSON.stringify(a.data));
  if (a.ok) {
    const p = probe(fileOf(a.v));
    check('Sade + dikey MP4: 1080x1920, h264, 15 sn', p.codec === 'h264' && p.w === 1080 && p.h === 1920 && Math.abs(p.duration - 15) < 0.1, JSON.stringify(p));
    let t = 0;
    a.v.script.scenes.forEach((sc, i) => { frame(fileOf(a.v), t + sc.seconds * 0.7, `sade-dikey-s${i + 1}.png`, 270); t += sc.seconds; });
  }

  // 2) Sinematik + yatay (+ açıklama satırı, arayüz detayları)
  const b = await job('/api/videos', { topic: 'Piramitler nasıl inşa edildi?', audience: 'Yetişkin', style: 'sinematik', format: 'yatay', secondLine: true, uiDetails: true, duration: 15 });
  check('Sinematik + yatay video üretildi', b.ok, b.ok ? `${b.secs} sn` : JSON.stringify(b.data));
  if (!b.ok) return finish();
  const pb = probe(fileOf(b.v));
  check('Sinematik + yatay MP4: 1920x1080, h264, 15 sn', pb.codec === 'h264' && pb.w === 1920 && pb.h === 1080 && Math.abs(pb.duration - 15) < 0.1, JSON.stringify(pb));
  console.log('   Senaryo:', JSON.stringify(b.v.script.scenes.map((s) => [s.seconds, s.text, s.note])));
  let t = 0;
  b.v.script.scenes.forEach((sc, i) => {
    frame(fileOf(b.v), t + sc.seconds * 0.35, `sinematik-yatay-s${i + 1}-konusma.png`, 480);
    frame(fileOf(b.v), t + sc.seconds * 0.35 + 0.1, `sinematik-yatay-s${i + 1}-konusma-b.png`, 480);
    frame(fileOf(b.v), t + sc.seconds * 0.92, `sinematik-yatay-s${i + 1}-son.png`, 480);
    t += sc.seconds;
    if (i < b.v.script.scenes.length - 1) frame(fileOf(b.v), t - 0.03, `sinematik-yatay-gecis${i + 1}.png`, 480);
  });

  // 3) Düzeltme: yalnızca tasarım değişmeli
  const c = await job(`/api/videos/${b.v.projectId}/revisions`, { request: 'altyazıyı büyüt' });
  check('Düzeltme ("altyazıyı büyüt") yeni sürüm üretti', c.ok && c.v.version === 2, c.ok ? `${c.secs} sn, scope=${c.v.scope}` : JSON.stringify(c.data));
  if (c.ok) {
    const sameText = JSON.stringify(c.v.script) === JSON.stringify(b.v.script);
    const diff = Object.keys(c.v.design).filter((k) => c.v.design[k] !== b.v.design[k]);
    check('Düzeltme: senaryo metni, açıklamalar ve süreler aynı', sameText);
    check('Düzeltme: yalnızca altyazı boyutu değişti', diff.length === 1 && diff[0] === 'subtitleScale' && c.v.design.subtitleScale > b.v.design.subtitleScale, diff.map((k) => `${k}: ${b.v.design[k]}→${c.v.design[k]}`).join(', '));
    frame(fileOf(c.v), b.v.script.scenes[0].seconds * 0.7, 'sinematik-yatay-v2-buyuk-altyazi.png', 480);
  }

  // 4) Düzeltme: format değişimi (dikey) — metin aynı kalmalı
  const d = await job(`/api/videos/${b.v.projectId}/revisions`, { request: 'dikey formata çevir' });
  check('Düzeltme ("dikey formata çevir") yeni sürüm üretti', d.ok && d.v.version === 3, d.ok ? `${d.secs} sn, scope=${d.v.scope}` : JSON.stringify(d.data));
  if (d.ok) {
    const pd = probe(fileOf(d.v));
    check('v3 MP4: 1080x1920', pd.w === 1080 && pd.h === 1920, JSON.stringify(pd));
    check('v3: senaryo metni aynı', JSON.stringify(d.v.script) === JSON.stringify(b.v.script));
    let t2 = 0;
    d.v.script.scenes.forEach((sc, i) => { frame(fileOf(d.v), t2 + sc.seconds * 0.6, `sinematik-dikey-v3-s${i + 1}.png`, 300); t2 += sc.seconds; });
  }
  finish();
})().catch((e) => {
  console.error('Beklenmeyen hata:', e.message);
  process.exit(1);
});

function finish() {
  const failed = results.filter((x) => !x).length;
  console.log(`\n${results.length - failed}/${results.length} kontrol geçti. Kareler: ${FRAMES_DIR}`);
  process.exit(failed ? 1 : 0);
}
