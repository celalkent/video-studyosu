// Stil Stüdyosu tarayıcı kontrolü: yükleme + onay, aşamalar, sonuç ekranı, kaydetme, kütüphane, link (sahte oEmbed yanıtı),
// kaydedilmeden çıkma uyarısı, Stil adımında profil ve ekran görüntüleri. Kullanım: panel açıkken "npm run studio-check".
// Gerçek analiz çalışır (ffmpeg + Python). Görsel model .env'de VISION_MODEL yoksa "açıklama alınamadı" uyarısı beklenir.
require('dotenv').config({ quiet: true });
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const puppeteer = require('puppeteer-core');

const BASE = `http://localhost:${process.env.PORT || 3100}`;
const SHOTS = path.join(__dirname, '..', 'out', 'studio-check');
const results = [];
const check = (name, ok, info = '') => { results.push(ok); console.log(`${ok ? 'GEÇTİ' : 'KALDI'}  ${name}${info ? '  — ' + info : ''}`); };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

function findChrome() {
  const stack = [path.join(__dirname, '..', 'node_modules', '.remotion')];
  while (stack.length) {
    const d = stack.pop();
    let entries = [];
    try { entries = fs.readdirSync(d, { withFileTypes: true }); } catch { continue; }
    for (const e of entries) {
      const f = path.join(d, e.name);
      if (e.isDirectory()) stack.push(f);
      else if (/^chrome-headless-shell(\.exe)?$/.test(e.name)) return f;
    }
  }
  throw new Error('Tarayıcı bulunamadı.');
}
function ffmpeg() {
  const dir = path.join(__dirname, '..', 'node_modules', '@remotion');
  const d = fs.readdirSync(dir).find((x) => x.startsWith('compositor-'));
  return path.join(dir, d, 'ffmpeg' + (process.platform === 'win32' ? '.exe' : ''));
}
function sample(file) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'stil-ornek-'));
  execFileSync(process.platform === 'win32' ? 'python' : 'python3', ['-c', `
import sys
from PIL import Image, ImageDraw
cols = [(30,40,60),(200,120,60),(60,140,110)]
for i in range(90):
    im = Image.new('RGB', (360,640), cols[i//30]); d = ImageDraw.Draw(im)
    d.ellipse([60+i, 200, 300+i//2, 440], fill=(240,230,210))
    im.save(f"{sys.argv[1]}/f_{i:04d}.png")
`, dir]);
  execFileSync(ffmpeg(), ['-hide_banner', '-loglevel', 'error', '-framerate', '10', '-i', path.join(dir, 'f_%04d.png'), '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-y', file]);
  fs.rmSync(dir, { recursive: true, force: true });
}

(async () => {
  fs.mkdirSync(SHOTS, { recursive: true });
  const video = path.join(SHOTS, 'ornek-referans.mp4');
  sample(video);
  const uploadsDir = path.resolve(process.env.DATA_DIR || path.join(__dirname, '..', 'data'), 'uploads');
  const browser = await puppeteer.launch({ executablePath: findChrome(), headless: true, args: ['--no-sandbox'] });
  const page = await browser.newPage();
  const errors = [];
  // Beklenen ağ satırları sayılmaz: girişten önceki /api/me (401) ve bilerek reddettirilen link (400). JS hataları sayılır.
  page.on('console', (m) => {
    if (m.type() !== 'error') return;
    const url = (m.location() || {}).url || '';
    if (/Failed to load resource/.test(m.text()) && (/\/api\/me$/.test(url) || /\/api\/styles\/link-meta$/.test(url))) return;
    errors.push(`${m.text()} ${url}`);
  });
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.setViewport({ width: 1280, height: 900 });
  await page.setRequestInterception(true);
  page.on('request', (r) => {
    // Link testi: ağ olmadan sahte oEmbed yanıtı (sunucunun gerçek doğrulaması ayrıca birim testinde)
    if (r.url().endsWith('/api/styles/link-meta') && r.method() === 'POST' && JSON.parse(r.postData()).url.includes('youtu.be/ornek')) {
      return r.respond({ status: 200, contentType: 'application/json', body: JSON.stringify({ url: 'https://youtu.be/ornek', platform: 'youtu.be', title: 'Örnek referans videosu', author: 'Örnek kanal', thumbnail_url: null, duration: null }) });
    }
    r.continue();
  });
  // Eski panel /klasik/ adresinde (kök adres yeni stüdyoyu açar)
  await page.goto(`${BASE}/klasik/`, { waitUntil: 'networkidle0' });
  await page.type('#username', process.env.ADMIN_USER);
  await page.type('#password', process.env.ADMIN_PASSWORD);
  await page.keyboard.press('Enter');
  await page.waitForSelector('.welcome');

  await page.click('#studioBtn');
  await page.waitForSelector('.dropzone');
  await page.waitForFunction(() => !document.querySelector('.lib-grid[aria-busy]'));
  const lib0 = await page.$$eval('.lib-card .lib-name', (x) => x.map((e) => e.textContent));
  check('Kütüphanede yerleşik Sade ve Sinematik profiller', lib0.includes('Sade') && lib0.includes('Sinematik'), lib0.join(', '));
  await page.screenshot({ path: path.join(SHOTS, 'studio-1280.png'), fullPage: true });

  // Yükleme: onay işaretlenmeden düğme pasif
  const fi = await page.$('.dropzone input[type=file]');
  await fi.uploadFile(video);
  await page.waitForFunction(() => document.querySelector('.dropzone.has-file'));
  const startDisabled = await page.$eval('.q-actions .btn--primary', (b) => b.disabled);
  check('Onay kutusu işaretlenmeden "Analizi başlat" pasif', startDisabled);
  await page.$eval('#studioPanel .field input', (i) => { i.value = 'Test referansı'; });
  await page.evaluate(() => document.querySelectorAll('#studioPanel .check input')[0].click());
  await page.click('.q-actions .btn--primary');
  await page.waitForSelector('.stages');
  const stagesSeen = new Set();
  for (let i = 0; i < 200; i++) {
    const s = await page.evaluate(() => document.querySelector('.stage.is-current')?.textContent || (document.querySelector('.editor') ? 'Tamamlandı' : null));
    if (s) stagesSeen.add(s.replace(/ %\d+$/, '').replace(/Yükleniyor.*/, 'Yükleniyor'));
    if (await page.$('.editor')) break;
    if (i === 1) await page.screenshot({ path: path.join(SHOTS, 'analysis-progress.png') });
    await wait(150);
  }
  await page.waitForSelector('.editor', { timeout: 60000 });
  check('Aşama göstergesi ilerler ve sonuç ekranı açılır', stagesSeen.size >= 2, [...stagesSeen].join(' → '));
  const res = await page.evaluate(() => ({
    metrics: [...document.querySelectorAll('.metric')].map((m) => m.textContent),
    swatches: document.querySelectorAll('.editor .swatch').length,
    warn: [...document.querySelectorAll('.studio-warn .banner')].map((b) => b.textContent),
    fields: document.querySelectorAll('.editor fieldset input').length,
  }));
  await page.screenshot({ path: path.join(SHOTS, 'analysis-result.png'), fullPage: true });
  check('Sonuç: 5 renk örneği, kesim/hareket/parlaklık/ses kartları, düzenlenebilir alanlar', res.swatches === 5 && res.metrics.length === 4 && res.fields >= 5, res.metrics.join(' | '));
  check('Uyarılar sarı şeritte (ör. ses yok / görsel açıklama)', res.warn.length >= 1, res.warn.join(' | '));
  const leftover = fs.existsSync(uploadsDir) ? fs.readdirSync(uploadsDir) : [];
  check('Analizden sonra yüklenen video ve kareler silindi (data/uploads boş)', leftover.length === 0, leftover.join(', '));

  // Kaydedilmeden çıkma uyarısı
  let dialog = '';
  page.once('dialog', (d) => { dialog = d.message(); d.dismiss(); });
  await page.click('#newBtn');
  await wait(300);
  const stillEditor = !!(await page.$('.editor'));
  check('Kaydedilmeden çıkılırsa uyarı gösterilir (vazgeçince ekran kalır)', /Kaydedilmemiş/.test(dialog) && stillEditor, dialog);

  // Kaydet
  await page.$eval('.editor fieldset input', (i) => { i.value = 'Sıcak düz çizim'; i.dispatchEvent(new Event('input', { bubbles: true })); });
  await page.click('.editor .q-actions .btn--primary');
  await page.waitForFunction(() => !document.querySelector('.editor'));
  await page.waitForFunction(() => [...document.querySelectorAll('.lib-name')].some((e) => e.textContent === 'Test referansı'));
  check('Profil kaydedilir ve kütüphanede kart olarak görünür (ad, renk şeridi, kesim, kaynak, tarih)', await page.evaluate(() => {
    const c = [...document.querySelectorAll('.lib-card')].find((x) => x.querySelector('.lib-name').textContent === 'Test referansı');
    return !!c && c.querySelectorAll('.swatch').length === 5 && /kesim\/dk/.test(c.textContent) && /Yüklenen video/.test(c.textContent);
  }));

  // Link
  await page.click('#tab-link');
  await page.type('#studioPanel input[type=url]', 'https://vimeo.com/1');
  await page.evaluate(() => document.querySelector('#studioPanel .check input').click());
  await page.click('#studioPanel .q-actions .btn');
  await wait(400);
  const linkErr = await page.$eval('#studioPanel .form-error', (e) => e.textContent);
  check('İzin verilmeyen alan adı reddedilir', /izin verilmiyor/.test(linkErr), linkErr);
  await page.$eval('#studioPanel input[type=url]', (i) => { i.value = 'https://youtu.be/ornek'; i.dispatchEvent(new Event('input')); });
  await page.click('#studioPanel .q-actions .btn');
  await page.waitForSelector('.editor');
  const linkView = await page.evaluate(() => ({ src: document.querySelector('.source').textContent, metrics: document.querySelectorAll('.metric').length, name: document.querySelector('.editor .field input').value }));
  await page.screenshot({ path: path.join(SHOTS, 'link-record.png'), fullPage: true });
  check('Link kaydı: "Kaynak: link (yalnızca bilgi)", başlık/kanal görünür, ölçüm yok', /yalnızca bilgi/.test(linkView.src) && /Örnek kanal/.test(linkView.src) && linkView.metrics === 0 && linkView.name === 'Örnek referans videosu', linkView.src.slice(0, 90));
  await page.click('.editor .q-actions .btn--primary');
  await page.waitForFunction(() => !document.querySelector('.editor'));

  // Üretim akışında profil
  await page.click('#newBtn');
  await page.waitForSelector('.welcome');
  await page.evaluate(() => { const i = document.querySelector('#input'); i.value = 'Gece gökyüzü'; i.dispatchEvent(new Event('input')); document.querySelector('#composer').requestSubmit(); });
  await page.waitForSelector('.question .seg');
  await page.evaluate(() => [...document.querySelectorAll('.question .seg-opt')].find((b) => b.textContent.includes('Yetişkin')).click());
  await page.evaluate(() => document.querySelector('.question .q-actions .btn--primary').click());
  await page.waitForFunction(() => document.querySelector('#stepList .is-current .step-name')?.textContent === 'Stil');
  const opts = await page.$$eval('.question:last-of-type .seg-opt, .indent:last-child .seg-opt', (x) => [...new Set(x.map((b) => b.textContent))]);
  await page.screenshot({ path: path.join(SHOTS, 'style-step.png') });
  check('Stil adımında yerleşik seçenekler ve kullanıcı profilleri aynı düğme grubunda', opts.some((o) => o.startsWith('Sade')) && opts.includes('Sinematik') && opts.includes('Test referansı'), opts.join(' · '));
  await page.evaluate(() => [...document.querySelectorAll('.seg-opt')].reverse().find((b) => b.textContent === 'Test referansı').click());
  await page.evaluate(() => [...document.querySelectorAll('.question')].at(-1).querySelector('.q-actions .btn--primary').click());
  await wait(200);
  const stepVal = await page.evaluate(() => [...document.querySelectorAll('#stepList .is-done .step-val')].map((e) => e.textContent));
  check('Seçilen profil adım göstergesinde görünür', stepVal.includes('Test referansı'), stepVal.join(' · '));

  // Temizlik: bu betiğin oluşturduğu profilleri sil
  const ids = await page.evaluate(async () => (await (await fetch('/api/styles')).json()).profiles.filter((p) => ['Test referansı', 'Örnek referans videosu'].includes(p.name)).map((p) => p.id));
  for (const id of ids) await page.evaluate((i) => fetch(`/api/styles/${i}`, { method: 'DELETE' }), id);
  check('Tarayıcı konsolunda hata yok', errors.length === 0, errors.slice(0, 3).join(' | '));
  await browser.close();
  fs.rmSync(video, { force: true });
  const failed = results.filter((r) => !r).length;
  console.log(`\n${results.length - failed}/${results.length} kontrol geçti. Ekran görüntüleri: ${SHOTS}`);
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
