// Ses uçtan uca kontrolü (gerçek yapay zekâ + gerçek ses servisi). Panel açık olmalı (npm start).
// Kullanım: node scripts/audio-check.js   (ADMIN_USER / ADMIN_PASSWORD .env'den)
require('dotenv').config({ quiet: true });
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const { measure, envelope } = require('./audio-sync');

const BASE = process.env.CHECK_URL || `http://localhost:${process.env.PORT || 3100}`;
const OUT = path.resolve(process.env.OUT_DIR || path.join(__dirname, '..', 'out'));
const CACHE = require('../server/audio').cacheDir();
let cookie = '';
const results = [];
const check = (name, ok, info = '') => { results.push({ name, ok }); console.log(`${ok ? 'GEÇTİ ' : 'KALDI '} ${name}${info ? `  — ${info}` : ''}`); };

async function req(method, url, body) {
  if (method === 'POST' && url === '/api/videos' && body && !('styleProfileId' in body)) body = { ...body, styleProfileId: body.style === 'sinematik' ? 'builtin-sinematik' : 'builtin-sade' }; // profil zorunlu
  const r = await fetch(BASE + url, { method, headers: { 'Content-Type': 'application/json', Cookie: cookie }, body: body ? JSON.stringify(body) : undefined });
  const sc = r.headers.get('set-cookie');
  if (sc) cookie = sc.split(';')[0];
  return { status: r.status, data: await r.json().catch(() => null) };
}
async function job(url, body) {
  for (let t = 0; ; t++) {
    const s = await req('POST', url, body);
    if (s.status === 429) { await new Promise((r) => setTimeout(r, 21000)); continue; }
    if (s.status !== 202) throw new Error(`${url}: ${s.status} ${JSON.stringify(s.data)}`);
    for (;;) {
      await new Promise((r) => setTimeout(r, 2000));
      const j = (await req('GET', `/api/jobs/${s.data.jobId}`)).data;
      if (j.status === 'done') return j.result;
      if (j.status === 'error') throw new Error(j.error);
    }
  }
}
const mp4 = (v) => path.join(OUT, process.env.ADMIN_USER || 'admin', v.projectId, v.fileName);
const cacheCount = () => (fs.existsSync(CACHE) ? fs.readdirSync(CACHE).filter((f) => !f.includes('.tmp')).length : 0);
function streams(file) {
  const dir = path.join(__dirname, '..', 'node_modules', '@remotion');
  const d = fs.readdirSync(dir).find((x) => x.startsWith('compositor-'));
  const probe = path.join(dir, d, 'ffprobe' + (process.platform === 'win32' ? '.exe' : ''));
  return execFileSync(probe, ['-v', 'error', '-show_entries', 'stream=codec_type:format=duration', '-of', 'compact', file]).toString();
}
const db = (arr) => { const v = arr.filter((x) => x > -90); return v.length ? 10 * Math.log10(v.reduce((a, x) => a + 10 ** (x / 10), 0) / v.length) : -99; };

(async () => {
  const login = await req('POST', '/api/login', { username: process.env.ADMIN_USER || 'admin', password: process.env.ADMIN_PASSWORD });
  if (login.status !== 200) throw new Error('Giriş başarısız');
  const st = (await req('GET', '/api/audio/status')).data;
  console.log(`Sağlayıcı: ${st.provider}, efektler: ${st.sfx.join(', ') || '(yok)'}`);

  // Test 1 + 5 + 8: 15 sn, seslendirme + efekt
  const c0 = cacheCount();
  const v1 = await job('/api/videos', { topic: 'Yağmur nasıl oluşur? Bulutlar, damlalar ve gök gürültüsü', audience: 'Herkes', duration: 15, narration: true, sfx: true });
  const secs1 = v1.script.scenes.map((s) => s.seconds);
  const total1 = secs1.reduce((a, b) => a + b, 0);
  check('Test 1: edge ile üretildi, MP4 içinde ses akışı var', /codec_type=audio/.test(streams(mp4(v1))) && v1.audio.narration && v1.audio.provider === 'edge', `${v1.script.scenes.length} sahne, ses: ${v1.audio.voice}`);
  check('Test 1: efektler doğru sahnelerde (etiket = sahne efekti, uydurma yok)', v1.audio.sfx.every((t, i) => (t || null) === (v1.script.scenes[i].sfx || null) && (!t || st.sfx.includes(t))), JSON.stringify(v1.audio.sfx));
  check('Test 5: toplam süre seçilene yakın (±%10)', Math.abs(total1 - 15) <= 1.5, `${total1.toFixed(2)} sn, sahneler ${secs1.map((s) => s.toFixed(2)).join('/')}${v1.warnings.length ? ' uyarı: ' + v1.warnings.join(' ') : ''}`);
  const c1 = cacheCount();
  check('Sahne başına bir ses dosyası üretildi', c1 - c0 <= v1.script.scenes.length && c1 > 0, `${c1 - c0} yeni dosya`);

  // Test 8: efekt seviyesi < anlatım seviyesi (ölçüm: konuşma bölgesi vs. konuşmadan sonraki efekt kuyruğu)
  const m1 = measure(mp4(v1), secs1, -45);
  const env = envelope(mp4(v1));
  const fxScene = v1.audio.sfx.findIndex(Boolean);
  if (fxScene >= 0) {
    const start = secs1.slice(0, fxScene).reduce((a, b) => a + b, 0);
    const speechEnd = start + 0.15 + v1.script.scenes[fxScene].seconds; // üst sınır
    const sp = env.slice(Math.round((start + 0.3) * 100), Math.round((start + 1.5) * 100));
    const narrOnly = v1.audio.sfx.findIndex((t) => !t);
    const ns = narrOnly >= 0 ? secs1.slice(0, narrOnly).reduce((a, b) => a + b, 0) : start;
    const speech = db(env.slice(Math.round((ns + 0.4) * 100), Math.round((ns + 2.0) * 100)));
    const both = db(sp);
    console.log(`   seviye: yalnız anlatım ${speech.toFixed(1)} dBFS, anlatım+efekt ${both.toFixed(1)} dBFS (efekt ${v1.audio.sfx[fxScene]})`);
    check('Test 8: efekt anlatımı bastırmıyor (anlatım+efekt, yalnız anlatımdan en fazla 3 dB yüksek)', both - speech < 3, `${(both - speech).toFixed(1)} dB`);
  } else console.log('   (Test 8: yapay zekâ efekt seçmedi; seviye ölçümü atlandı)');

  // Test 6: önbellek — yalnızca efekt değişikliği; seslendirme servise tekrar gitmez
  const v2 = await job(`/api/videos/${v1.projectId}/revisions`, { request: 'Efektleri kaldır' });
  check('Test 6: önbellek — ikinci üretimde yeni ses dosyası yok', cacheCount() === c1 && v2.audio.narration, `${cacheCount() - c1} yeni dosya`);
  check('"Efektleri kaldır": senaryo aynen, efekt yok, anlatım duruyor', JSON.stringify(v2.script.scenes.map((s) => s.text)) === JSON.stringify(v1.script.scenes.map((s) => s.text)) && v2.audio.sfx.every((t) => !t) && v2.scope === 'ses');

  // Test 9: senkron (15 sn) — her sahnede konuşma sahne başından ~0,15-0,5 sn sonra başlar ve sahne bitmeden biter
  const sync = (v, label) => {
    const secs = v.script.scenes.map((s) => s.seconds);
    const m = measure(mp4(v), secs, -40);
    const ok = m.every((x) => x.onset !== null && x.onset >= 0.1 && x.onset <= 0.6 && x.end <= secs[m.indexOf(x)] - 0.15);
    check(`Test 9: ses-görüntü senkronu (${label})`, ok, m.map((x, i) => `s${i + 1}: başla +${x.onset}s, bitir ${x.end}/${secs[i].toFixed(2)}s`).join(' | '));
  };
  sync(v2, '15 sn');

  // Test 2: seslendirme kapalı → sessiz, hata yok
  const v3 = await job(`/api/videos/${v1.projectId}/revisions`, { request: 'Sesi kapat' });
  const loud = envelope(mp4(v3)).filter((x) => x > -60).length;
  check('Test 2: "Sesi kapat" → sessiz video, hata yok', !v3.audio.narration && loud === 0 && v3.warnings.length === 0, `${loud} sesli pencere`);

  // Test 9 (30 sn) + Test 4 için dinleme dosyası: Türkçe karakter yoğun metin
  const v4 = await job('/api/videos', { topic: 'Işığın ağaçlardaki yeşil yapraklarla ilişkisi: fotosentez nasıl çalışır?', audience: 'Genç', duration: 30, narration: true, sfx: false });
  const total4 = v4.script.scenes.reduce((a, s) => a + s.seconds, 0);
  sync(v4, '30 sn');
  check('Test 5: 30 sn videoda toplam süre ±%10', Math.abs(total4 - 30) <= 3, `${total4.toFixed(2)} sn`);
  console.log(`\nDinleme dosyaları (Test 4 Türkçe okunuş, Test 8 seviye kulakla):\n  ${mp4(v1)}\n  ${mp4(v4)}`);
  const pass = results.filter((r) => r.ok).length;
  console.log(`\n${pass}/${results.length} kontrol geçti.`);
  process.exit(pass === results.length ? 0 : 1);
})().catch((e) => { console.error('HATA:', e.message); process.exit(1); });
