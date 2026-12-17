// Uçtan uca kontrol: çalışan sunucuya bağlanır, gerçek LLM ve gerçek render ile dener.
// Kullanım: önce "npm start", sonra başka pencerede "npm run e2e"
require('dotenv').config({ quiet: true });
const path = require('path');
const fs = require('fs');
const { execFileSync } = require('child_process');

const BASE = `http://localhost:${process.env.PORT || 3100}`;
const USER = process.env.ADMIN_USER;
const PASS = process.env.ADMIN_PASSWORD;
const OUT = path.resolve(process.env.OUT_DIR || path.join(__dirname, '..', 'out'));
// Remotion'ın kendi ffprobe'u (Windows, Mac ve Linux için ayrı paketler)
function findFfprobe() {
  const dir = path.join(__dirname, '..', 'node_modules', '@remotion');
  for (const d of fs.readdirSync(dir).filter((x) => x.startsWith('compositor-'))) {
    for (const name of ['ffprobe.exe', 'ffprobe']) {
      const f = path.join(dir, d, name);
      if (fs.existsSync(f)) return f;
    }
  }
  throw new Error('ffprobe bulunamadı (npm install çalıştırıldı mı?)');
}
const FFPROBE = findFfprobe();

let cookie = '';
async function call(method, url, body) {
  if (method === 'POST' && url === '/api/videos' && body && !('styleProfileId' in body)) body = { ...body, styleProfileId: body.style === 'sinematik' ? 'builtin-sinematik' : 'builtin-sade' }; // profil zorunlu
  const t = Date.now();
  const res = await fetch(BASE + url, {
    method,
    headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}) },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(15 * 60_000),
  });
  const sc = res.headers.get('set-cookie');
  if (sc) cookie = sc.split(';')[0];
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data, secs: ((Date.now() - t) / 1000).toFixed(1) };
}

function probe(file) {
  const out = execFileSync(FFPROBE, ['-v', 'error', '-show_entries', 'stream=codec_name,width,height,r_frame_rate:format=duration', '-of', 'json', file]).toString();
  const j = JSON.parse(out);
  const v = j.streams[0];
  return { codec: v.codec_name, w: v.width, h: v.height, fps: v.r_frame_rate, duration: Number(j.format.duration) };
}

// İşi başlatır, bitene kadar durumunu sorar; görülen aşamaları ve ilerlemeyi kaydeder.
async function job(url, body) {
  const t = Date.now();
  const start = await call('POST', url, body);
  if (start.status !== 202) return { ...start, seen: [] };
  const seen = [];
  for (;;) {
    const j = await call('GET', `/api/jobs/${start.data.jobId}`);
    const tag = j.data.status === 'render' ? `render %${j.data.progress}` : j.data.status;
    if (seen.at(-1) !== tag) seen.push(tag);
    if (j.data.status === 'done' || j.data.status === 'error') {
      const secs = ((Date.now() - t) / 1000).toFixed(1);
      return j.data.status === 'done' ? { status: 200, data: j.data.result, start, seen, secs } : { status: 500, data: j.data, seen, secs };
    }
    await new Promise((r) => setTimeout(r, 1000));
  }
}

const results = [];
function check(name, ok, info = '') {
  results.push({ name, ok });
  console.log(`${ok ? 'GEÇTİ' : 'KALDI'}  ${name}${info ? '  — ' + info : ''}`);
}

(async () => {
  const bad = await call('POST', '/api/login', { username: USER, password: PASS + 'x' });
  check('Yanlış şifre reddedildi', bad.status === 401, `HTTP ${bad.status}`);
  cookie = '';

  const ok = await call('POST', '/api/login', { username: USER, password: PASS });
  check('Doğru şifreyle giriş', ok.status === 200, `HTTP ${ok.status}`);

  const duration = Number(process.argv[2]) || 15;
  const v1 = await job('/api/videos', { topic: 'Gökkuşağı nasıl oluşur?', duration });
  check('Video üretildi (v1)', v1.status === 200, v1.status === 200 ? `${v1.secs} sn, ${v1.data.script.scenes.length} sahne, ${v1.data.attempts}. denemede geçerli JSON` : JSON.stringify(v1.data));
  if (v1.status !== 200) return finish();
  const renders = v1.seen.filter((x) => x.startsWith('render'));
  check('İlerleme bildirildi', v1.seen.includes('script') && renders.length >= 2, v1.seen.length > 8 ? [...v1.seen.slice(0, 4), '…', ...v1.seen.slice(-2)].join(' → ') : v1.seen.join(' → '));
  check('Kitle seçilmeyince "Herkes" kullanıldı', v1.data.audience === 'Herkes', v1.data.audience);
  const sum = v1.data.script.scenes.reduce((a, b) => a + b.seconds, 0);
  check('Sahne süreleri toplamı = seçilen süre', sum === duration, `${sum}/${duration}`);
  console.log('   Senaryo:', JSON.stringify(v1.data.script));

  const dir = path.join(OUT, USER, v1.data.projectId);
  const f1 = path.join(dir, 'video_v1.mp4');
  const p1 = probe(f1);
  check('MP4 oynatılabilir (1080x1920, 30fps, h264, doğru süre)', p1.codec === 'h264' && p1.w === 1080 && p1.h === 1920 && p1.fps === '30/1' && Math.abs(p1.duration - duration) < 0.1, JSON.stringify(p1));

  const v2 = await job(`/api/videos/${v1.data.projectId}/revisions`, { request: 'arka planı mavi yap' });
  check('Düzeltme ile yeni sürüm (v2)', v2.status === 200 && v2.data.version === 2, v2.status === 200 ? `${v2.secs} sn` : JSON.stringify(v2.data));
  if (v2.status === 200) {
    console.log('   Yeni senaryo:', JSON.stringify(v2.data.script));
    const f2 = path.join(dir, 'video_v2.mp4');
    check('v1 dosyası duruyor, v2 ayrı dosya', fs.existsSync(f1) && fs.existsSync(f2), `${path.basename(f1)}, ${path.basename(f2)}`);
    const p2 = probe(f2);
    const hist = await call('GET', '/api/videos');
    const proj = hist.data.projects?.find((p) => p.projectId === v1.data.projectId);
    check('Geçmiş diske kaydedildi (v1, v2)', !!proj && proj.versions.map((v) => v.version).join(',') === '1,2' && fs.existsSync(path.join(dir, 'project.json')));
    check('v2 MP4 oynatılabilir', p2.codec === 'h264' && Math.abs(p2.duration - duration) < 0.1, JSON.stringify(p2));
  }
  finish();
})().catch((e) => {
  console.error('Beklenmeyen hata:', e.message);
  process.exit(1);
});

function finish() {
  const failed = results.filter((r) => !r.ok).length;
  console.log(`\n${results.length - failed}/${results.length} kontrol geçti.`);
  process.exit(failed ? 1 : 0);
}
