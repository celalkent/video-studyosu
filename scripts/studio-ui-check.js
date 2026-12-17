// Studio panel check in a real browser (Remotion's headless Chrome + puppeteer-core).
// Usage (panel running):  node scripts/studio-ui-check.js <url> <user> <password> [--real] [--shots <dir>]
//   --real   also generates a real 15 s video (uses the NVIDIA key and TTS), then edits the storyboard
const fs = require('fs');
const path = require('path');
const puppeteer = require('puppeteer-core');

const args = process.argv.slice(2);
const [BASE = 'http://localhost:3100', USER, PASS] = args.filter((a) => !a.startsWith('--') && args[args.indexOf(a) - 1] !== '--shots');
const REAL = args.includes('--real');
const SHOTS = args.includes('--shots') ? args[args.indexOf('--shots') + 1] : path.join(process.cwd(), 'out', 'studio-ui-check');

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
  throw new Error('Tarayıcı bulunamadı; önce paneli bir kez çalıştırın (npm start).');
}

const results = [];
let failShot = null;
async function check(name, fn) {
  try { await fn(); results.push([true, name]); console.log('✔', name); }
  catch (e) {
    results.push([false, name, e.message]);
    console.log('✖', name, '—', e.message.split('\n')[0]);
    await failShot?.(`hata-${results.length}`).catch(() => {});
  }
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const clickText = async (page, text, sel = 'button') => {
  const ok = await page.evaluate((t, s) => {
    const el = [...document.querySelectorAll(s)].find((b) => b.textContent.trim().includes(t) && !b.disabled);
    if (el) { el.click(); return true; }
    return false;
  }, text, sel);
  if (!ok) throw new Error(`"${text}" bulunamadı`);
};
const textOf = (page) => page.evaluate(() => document.body.innerText);

(async () => {
  if (!USER || !PASS) { console.error('Kullanım: node scripts/studio-ui-check.js <url> <kullanıcı> <şifre> [--real]'); process.exit(2); }
  fs.mkdirSync(SHOTS, { recursive: true });
  const browser = await puppeteer.launch({ executablePath: findChrome(), headless: true, args: ['--no-sandbox'] });
  const page = await browser.newPage();
  const consoleErrors = [];
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) consoleErrors.push(m.text()); });
  page.on('pageerror', (e) => consoleErrors.push(e.message));
  await page.setViewport({ width: 1440, height: 900 });
  const shot = (n) => page.screenshot({ path: path.join(SHOTS, `${n}.png`) });
  failShot = shot;

  await check('Giriş ekranı açılır, yanlış şifre reddedilir', async () => {
    await page.goto(BASE, { waitUntil: 'networkidle0' });
    await page.waitForSelector('#username');
    await shot('01-giris');
    await page.type('#username', USER);
    await page.type('#password', 'yanlis-sifre');
    await clickText(page, 'Giriş yap');
    await page.waitForSelector('[role="alert"]');
  });
  await check('Doğru şifreyle giriş; Ana Sayfa ve kenar menüsü (sayfalar + 7 adım)', async () => {
    await page.$eval('#password', (el) => { el.value = ''; });
    await page.click('#password', { clickCount: 3 });
    await page.type('#password', PASS);
    await clickText(page, 'Giriş yap');
    await page.waitForFunction(() => document.body.innerText.includes('Bugün ne öğretmek istersiniz?'));
    await shot('02-ana-sayfa');
    const items = await page.$$eval('aside[aria-label="Ana menü"] nav > ul > li', (l) => l.map((x) => x.innerText.trim()));
    for (const n of ['Ana Sayfa', 'Projeler', 'Şablonlar', 'Varlıklar', 'Analitik', 'Stil Stüdyosu', 'Ses Stüdyosu', 'Ayarlar']) if (!items.some((t) => t.startsWith(n))) throw new Error(`${n} yok`);
    const steps = await page.$$eval('aside ol[aria-label="Yeni video adımları"] > li', (l) => l.length);
    if (steps !== 7) throw new Error(`adım sayısı ${steps}`);
    await clickText(page, 'Konu', 'aside ol button');
    await page.waitForSelector('nav[aria-label="Video oluşturma adımları"]');
    await shot('02-adim1-konu');
  });
  await check('Boş konuyla ilerlenemez (doğrulama mesajı)', async () => {
    await clickText(page, 'Devam');
    await page.waitForFunction(() => document.body.innerText.includes('Lütfen bir konu yazın.'));
  });
  await check('Hazır konu kartı konuyu doldurur; adım 2-6 gezilir', async () => {
    await clickText(page, 'Gökyüzü neden mavi?');
    const v = await page.$eval('#topic', (el) => el.value);
    if (v !== 'Gökyüzü neden mavi?') throw new Error(`konu: ${v}`);
    await clickText(page, 'Devam');
    await page.waitForFunction(() => document.body.innerText.includes('Kimin için hazırlıyoruz?'));
    await shot('03-adim2-kitle');
    await clickText(page, 'Çocuklar', '[role="radio"]');
    await clickText(page, 'Devam');
    await page.waitForFunction(() => document.body.innerText.includes('Stil profilini seçin'));
    await sleep(500);
    const cine = await page.evaluate(() => [...document.querySelectorAll('[role="radio"]')].find((b) => b.innerText.includes('Sinematik'))?.disabled);
    if (!cine) throw new Error('Çocuk kitlesinde Sinematik pasif olmalı');
    // a style profile is required to continue
    await clickText(page, 'Minimal', '[role="radio"]');
    await shot('04-adim3-stil');
    await clickText(page, 'Devam');
    await page.waitForFunction(() => document.body.innerText.includes('Video formatı'));
    await clickText(page, '1:1 Kare', '[role="radio"]');
    await shot('05-adim4-format');
    await clickText(page, 'Devam');
    await page.waitForFunction(() => document.body.innerText.includes('Video süresi'));
    await clickText(page, '15', '[role="radio"]');
    await page.waitForFunction(() => document.body.innerText.includes('≈ 3 sahne'));
    await shot('06-adim5-sure');
    await clickText(page, 'Devam');
    await page.waitForFunction(() => document.body.innerText.includes('Seslendirme karakteri'));
    await sleep(800);
    await shot('07-adim6-ses');
  });
  await check('Ses örneği gerçekten çalınır (POST /api/audio/sample 200)', async () => {
    const resp = page.waitForResponse((r) => r.url().endsWith('/api/audio/sample'), { timeout: 60000 });
    await page.click('button[aria-label$="sesini dinle"]');
    const r = await resp;
    if (r.status() !== 200) throw new Error(`HTTP ${r.status()}: ${await r.text()}`);
  });
  await check('Geri dönünce seçimler korunur; özet doğru', async () => {
    await clickText(page, 'Geri');
    await page.waitForFunction(() => document.body.innerText.includes('Video süresi'));
    const sel = await page.$eval('[role="radio"][aria-checked="true"]', (b) => b.innerText);
    if (!sel.includes('15')) throw new Error('süre seçimi kayboldu');
    await clickText(page, 'Devam');
    await page.waitForFunction(() => document.body.innerText.includes('Ses stüdyosu'));
    await clickText(page, 'Özete geç');
    await page.waitForFunction(() => document.body.innerText.includes('Her şey hazır'));
    const t = await textOf(page);
    for (const s of ['Gökyüzü neden mavi?', 'Çocuklar', '1:1 Kare', '15 saniye']) if (!t.includes(s)) throw new Error(`özette yok: ${s}`);
    await shot('08-adim7-olustur');
  });
  await check('Son adım: iki sütun, telefon önizlemesi oynar, kredi ve süre tahmini görünür', async () => {
    await page.waitForSelector('[role="group"][aria-label$="önizlemesi"]');
    const t = await textOf(page);
    for (const s of ['Canlı önizleme', 'Tahmini kredi', 'Tahmini üretim süresi', 'Videoyu Oluştur']) if (!t.includes(s)) throw new Error(`son adımda yok: ${s}`);
    await page.click('button[aria-label="Oynat"]');
    await sleep(1500);
    const pos = await page.$eval('input[aria-label="Önizleme konumu"]', (el) => Number(el.value));
    if (!(pos > 0)) throw new Error('önizleme ilerlemedi');
    await page.click('button[aria-label="Duraklat"]');
  });
  await check('Taslak kaydedilir ve Projeler > Taslaklar sekmesinde görünür', async () => {
    await clickText(page, 'Taslak kaydet');
    await clickText(page, 'Projeler', 'aside button');
    await clickText(page, 'Taslaklar', '[role="radio"]');
    await page.waitForFunction(() => document.body.innerText.includes('Devam et'));
    await shot('09-taslaklar');
  });
  await check('Şablon uygulanınca sihirbaz dolar', async () => {
    await clickText(page, 'Şablonlar', 'aside button');
    await sleep(800); // let the page transition and card entrance finish before clicking
    await page.click('button[aria-label="Mini belgesel şablonunu kullan"]');
    await page.waitForSelector('#topic');
    const v = await page.$eval('#topic', (el) => el.value);
    if (v !== 'Piramitler nasıl inşa edildi?') throw new Error(`konu: ${v}`);
    await shot('09b-sablon');
  });
  await check('Diğer sayfalar açılır (Projeler, Şablonlar, Varlıklar, Analitik, Stil, Ses, Ayarlar)', async () => {
    for (const [nav, expect, n] of [['Projeler', 'Videolarım', '10-projeler'], ['Şablonlar', 'Görsel stil şablonları', '10b-sablonlar'], ['Varlıklar', 'Video dosyaları', '13-varliklar'], ['Analitik', 'Toplam üretim', '13b-analitik'], ['Stil Stüdyosu', 'Yerleşik', '11-stil'], ['Ses Stüdyosu', 'Sağlayıcı durumu', '12-ses'], ['Ayarlar', 'Hareketleri azalt', '14-ayarlar']]) {
      await clickText(page, nav, 'aside button');
      await page.waitForFunction((e) => document.body.innerText.includes(e), { timeout: 10000 }, expect);
      await sleep(400);
      await shot(n);
    }
  });
  await check('Kenar menüsü daraltılır ve genişletilir', async () => {
    await page.click('button[aria-label="Menüyü daralt"]');
    await sleep(500);
    const w = await page.$eval('aside[aria-label="Ana menü"]', (a) => a.getBoundingClientRect().width);
    if (w > 100) throw new Error(`genişlik ${w}`);
    await shot('15-dar-menu');
    await page.click('button[aria-label="Menüyü genişlet"]');
  });
  await check('Stil Stüdyosu: onaysız analiz başlatılamaz', async () => {
    await clickText(page, 'Stil Stüdyosu', 'aside button');
    await clickText(page, 'Yeni stil profili');
    await page.waitForSelector('[role="dialog"]');
    const disabled = await page.evaluate(() => [...document.querySelectorAll('[role="dialog"] button')].find((b) => b.innerText.includes('Analizi başlat')).disabled);
    if (!disabled) throw new Error('buton etkin');
    await shot('16-stil-yeni');
    await page.keyboard.press('Escape');
  });
  await check('Mobil görünüm: menü çekmecesi açılır', async () => {
    await page.setViewport({ width: 390, height: 844, isMobile: true });
    await clickText(page, 'Yeni Video', 'aside button').catch(() => {});
    await page.goto(`${BASE}/#/new`, { waitUntil: 'networkidle0' });
    await shot('17-mobil');
    await page.click('button[aria-label="Menüyü aç"]');
    await sleep(500);
    await shot('18-mobil-menu');
    await page.keyboard.press('Escape');
    await page.setViewport({ width: 1440, height: 900 });
  });

  if (REAL) {
    await check('Gerçek üretim: 15 sn video oluşturulur ve çalışma alanı açılır', async () => {
      await page.goto(`${BASE}/#/new`, { waitUntil: 'networkidle0' });
      await page.evaluate(() => { localStorage.removeItem('studio-wizard'); });
      await page.reload({ waitUntil: 'networkidle0' });
      await page.waitForSelector('#topic');
      await page.type('#topic', 'Gökkuşağı nasıl oluşur?');
      const waitText = (t) => page.waitForFunction((x) => document.body.innerText.includes(x), { timeout: 15000 }, t);
      for (const t of ['Kimin için hazırlıyoruz?', 'Stil profilini seçin', 'Video formatı', 'Video süresi']) {
        await clickText(page, 'Devam'); await waitText(t); await sleep(300);
        if (t === 'Stil profilini seçin') await clickText(page, 'Minimal', '[role="radio"]');
      }
      await clickText(page, '15', '[role="radio"]');
      await clickText(page, 'Devam');
      await waitText('Seslendirme karakteri');
      await sleep(300);
      await clickText(page, 'Özete geç');
      await waitText('Canlı önizleme');
      await sleep(300);
      await shot('19-ozet-tam');
      await clickText(page, 'Videoyu Oluştur');
      await page.waitForFunction(() => document.body.innerText.includes('Senaryo yazılıyor'), { timeout: 15000 });
      await shot('20-uretim');
      await page.waitForSelector('video', { timeout: 600000 });
      await sleep(4000);
      await shot('21-calisma-alani');
    });
    await check('Storyboard: sahne sürükle-bırak (klavye) ve yeni sürüm', async () => {
      const handle = await page.$('button[aria-label^="1. sahneyi taşı"]');
      await handle.focus();
      await page.keyboard.press('Space'); await sleep(250);
      await page.keyboard.press('ArrowRight'); await sleep(250);
      await page.keyboard.press('Space'); await sleep(500);
      await page.waitForFunction(() => document.body.innerText.includes('Sahne sırası değişti'), { timeout: 5000 });
      await shot('22-storyboard-sira');
      await clickText(page, 'Yeni sürüm oluştur');
      await page.waitForFunction(() => document.body.innerText.includes('v2'), { timeout: 600000 });
      await sleep(3000);
      await shot('23-v2');
    });
  }

  if (consoleErrors.length) results.push([false, 'Konsolda hata yok', consoleErrors.slice(0, 5).join(' | ')]);
  else results.push([true, 'Konsolda hata yok']);
  await browser.close();
  const ok = results.filter((r) => r[0]).length;
  console.log(`\nSonuç: ${ok}/${results.length} geçti. Ekran görüntüleri: ${SHOTS}`);
  for (const r of results.filter((x) => !x[0])) console.log('  ✖', r[1], '—', r[2]);
  process.exit(ok === results.length ? 0 : 1);
})();
