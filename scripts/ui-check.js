// Profesyonel arayüz kontrolü: düzen (4 genişlik), klavye akışı, adıma dönme, ilerleme ve iptal,
// hata/kota uyarıları, azaltılmış hareket, konsol hataları ve renk kontrastı (WCAG AA).
// Kullanım: önce sunucuyu başlatın (npm start), sonra: npm run ui-check [-- --real-cancel]
// --real-cancel: gerçek sunucuda bir video başlatıp iptal eder (NVIDIA'ya bir istek gider).
require('dotenv').config({ quiet: true });
const fs = require('fs');
const path = require('path');
const puppeteer = require('puppeteer-core');

const BASE = `http://localhost:${process.env.PORT || 3100}`;
const SHOTS = path.join(__dirname, '..', 'out', 'ui-check');
const REAL_CANCEL = process.argv.includes('--real-cancel');
const WIDTHS = [1440, 1024, 768, 390];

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
function check(name, ok, info = '') {
  results.push({ name, ok, info });
  console.log(`${ok ? 'GEÇTİ' : 'KALDI'}  ${name}${info ? '  — ' + info : ''}`);
}
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// Sayfadaki görünür metinlerin kontrastını ölçer (WCAG 2.1 bağıl parlaklık formülü).
function contrastAudit() {
  const parse = (c) => { const m = c.match(/rgba?\(([^)]+)\)/); if (!m) return null; const p = m[1].split(/[ ,/]+/).filter(Boolean).map(Number); return { r: p[0], g: p[1], b: p[2], a: p[3] == null ? 1 : p[3] }; };
  const lum = ({ r, g, b }) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
  const blend = (top, bot) => ({ r: top.r * top.a + bot.r * (1 - top.a), g: top.g * top.a + bot.g * (1 - top.a), b: top.b * top.a + bot.b * (1 - top.a), a: 1 });
  function bgOf(el) {
    const layers = [];
    for (let e = el; e; e = e.parentElement) {
      const c = parse(getComputedStyle(e).backgroundColor);
      if (c && c.a > 0) { layers.push(c); if (c.a >= 1) break; }
    }
    let bg = { r: 255, g: 255, b: 255, a: 1 };
    for (let i = layers.length - 1; i >= 0; i--) bg = blend(layers[i], bg);
    return bg;
  }
  const out = [];
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  const seen = new Set();
  while (walker.nextNode()) {
    const t = walker.currentNode;
    const el = t.parentElement;
    if (!t.textContent.trim() || seen.has(el)) continue;
    seen.add(el);
    const r = el.getBoundingClientRect();
    const cs = getComputedStyle(el);
    if (!r.width || !r.height || cs.visibility === 'hidden' || el.closest('[hidden], .sr-only, [aria-hidden="true"]')) continue;
    if (el.closest('button:disabled, [aria-disabled="true"]') || el.matches(':disabled')) continue; // WCAG: pasif öğeler muaf
    let op = 1; for (let e = el; e; e = e.parentElement) op *= Number(getComputedStyle(e).opacity);
    const fg0 = parse(cs.color); const bg = bgOf(el);
    const fg = blend({ ...fg0, a: fg0.a * op }, bg);
    const L1 = lum(fg), L2 = lum(bg);
    const ratio = (Math.max(L1, L2) + 0.05) / (Math.min(L1, L2) + 0.05);
    const size = parseFloat(cs.fontSize); const bold = Number(cs.fontWeight) >= 700;
    const large = size >= 24 || (bold && size >= 18.66);
    out.push({ text: t.textContent.trim().slice(0, 40), ratio: Math.round(ratio * 100) / 100, need: large ? 3 : 4.5 });
  }
  // Yer tutucular da metindir
  document.querySelectorAll('input[placeholder], textarea[placeholder]').forEach((i) => {
    const r = i.getBoundingClientRect(); if (!r.width || i.disabled) return;
    const c = parse(getComputedStyle(i, '::placeholder').color); const bg = bgOf(i);
    const fg = blend(c, bg); const L1 = lum(fg), L2 = lum(bg);
    out.push({ text: `[yer tutucu] ${i.placeholder.slice(0, 30)}`, ratio: Math.round(((Math.max(L1, L2) + 0.05) / (Math.min(L1, L2) + 0.05)) * 100) / 100, need: 4.5 });
  });
  return out;
}

(async () => {
  fs.mkdirSync(SHOTS, { recursive: true });
  const browser = await puppeteer.launch({ executablePath: findChrome(), headless: true, args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'] });
  const page = await browser.newPage();
  const consoleErrors = [];
  let expectErrors = false; // bilerek tetiklenen sahte hatalar sırasında ağ hataları sayılmaz
  page.on('console', (m) => {
    if (m.type() !== 'error') return;
    const net = /Failed to load resource/.test(m.text());
    // Girişten önceki oturum kontrolü (/api/me → 401) beklenen davranıştır; JS hatası değildir.
    if (net && /\/api\/me$/.test((m.location() || {}).url || '') && /401/.test(m.text())) return;
    if (net && expectErrors) return;
    consoleErrors.push(`${m.text()} ${(m.location() || {}).url || ''}`);
  });
  page.on('pageerror', (e) => consoleErrors.push(String(e)));
  await page.setViewport({ width: 1440, height: 900 });

  // Sahte yanıtlar (yalnızca ilgili test sırasında)
  const mocks = new Map(); // "METHOD path" -> handler(req)
  await page.setRequestInterception(true);
  page.on('request', (req) => {
    const u = new URL(req.url());
    const h = mocks.get(`${req.method()} ${u.pathname}`) || mocks.get(`${req.method()} *${u.pathname.replace(/^\/api\/jobs\/[^/]+/, '/api/jobs/:id')}`);
    if (h) return h(req);
    req.continue();
  });
  const json = (req, status, body, headers = {}) => req.respond({ status, contentType: 'application/json', headers, body: JSON.stringify(body) });

  // --- Giriş ekranı ---
  // Eski panel /klasik/ adresinde (kök adres yeni stüdyoyu açar)
  await page.goto(`${BASE}/klasik/`, { waitUntil: 'networkidle0' });
  await page.waitForSelector('#loginView:not([hidden])');
  await page.screenshot({ path: path.join(SHOTS, 'login-1440.png') });
  const contrast = [];
  contrast.push(...(await page.evaluate(contrastAudit)).map((x) => ({ ...x, screen: 'giriş' })));
  await page.click('#pwToggle');
  const pwShown = await page.$eval('#password', (i) => i.type === 'text');
  await page.click('#pwToggle');
  check('Giriş: şifre göster/gizle düğmesi çalışır', pwShown && (await page.$eval('#password', (i) => i.type === 'password')));
  await page.click('#loginBtn');
  check('Giriş: boş alanlarda anlaşılır hata mesajı', (await page.$eval('#loginError', (e) => e.textContent)).length > 0);

  await page.type('#username', process.env.ADMIN_USER);
  await page.type('#password', process.env.ADMIN_PASSWORD);
  await page.keyboard.press('Enter');
  await page.waitForSelector('#appView:not([hidden])');
  await page.waitForSelector('.welcome');
  await page.waitForFunction(() => document.activeElement && document.activeElement.id === 'input');
  await wait(400);

  // --- Test 1: dört genişlikte düzen ---
  const projectCount = await page.$$eval('#projectList .project[data-id]', (x) => x.length);
  const overflow = () => page.evaluate(() => {
    const vw = document.documentElement.clientWidth;
    const bad = [];
    if (document.documentElement.scrollWidth > vw + 1) bad.push(`sayfa ${document.documentElement.scrollWidth}>${vw}`);
    document.querySelectorAll('.topbar, .messages > *, .video-card, .question, .composer-box, .stepper, .welcome, .example, .progress-card').forEach((e) => {
      const r = e.getBoundingClientRect();
      if (r.width && (r.right > vw + 1 || r.left < -1)) bad.push(`${e.className.split(' ')[0]} ${Math.round(r.left)}..${Math.round(r.right)}`);
    });
    const side = document.querySelector('#sidebar').getBoundingClientRect();
    const main = document.querySelector('#chatView').getBoundingClientRect();
    if (vw > 900 && side.right > main.left + 1) bad.push('kenar çubuğu sohbetle çakışıyor');
    return bad;
  });
  for (const w of WIDTHS) {
    await page.setViewport({ width: w, height: w === 390 ? 844 : 900 });
    await page.click('#newBtn').catch(() => {});
    if (w <= 900) await page.evaluate(() => document.querySelector('#newBtnMobile').click());
    await page.waitForSelector('.welcome');
    await wait(250);
    await page.screenshot({ path: path.join(SHOTS, `welcome-${w}.png`) });
    let bad = await overflow();
    // Akışın ortası: konu yaz, kitle sorusu
    await page.evaluate(() => { const i = document.querySelector('#input'); i.value = 'Gökkuşağı nasıl oluşur?'; i.dispatchEvent(new Event('input')); document.querySelector('#composer').requestSubmit(); });
    await page.waitForSelector('.question .seg');
    await wait(250);
    await page.screenshot({ path: path.join(SHOTS, `flow-${w}.png`) });
    bad = bad.concat(await overflow());
    if (projectCount) {
      await page.evaluate(() => document.querySelector('#projectList .project[data-id]').click());
      await page.waitForSelector('.video-card');
      await wait(800);
      await page.screenshot({ path: path.join(SHOTS, `video-${w}.png`) });
      bad = bad.concat(await overflow());
      if (w === 1440) contrast.push(...(await page.evaluate(contrastAudit)).map((x) => ({ ...x, screen: 'video' })));
    }
    if (w <= 900) {
      await page.click('#openSide');
      await wait(300);
      const drawer = await page.evaluate(() => { const r = document.querySelector('#sidebar').getBoundingClientRect(); return { left: r.left, right: r.right, vw: innerWidth, scrim: !document.querySelector('#scrim').hidden }; });
      await page.screenshot({ path: path.join(SHOTS, `drawer-${w}.png`) });
      await page.keyboard.press('Escape');
      await wait(250);
      const closed = await page.evaluate(() => !document.querySelector('#sidebar').classList.contains('open'));
      check(`${w}px: kenar çubuğu çekmece olarak açılır/kapanır (Esc)`, drawer.left >= -1 && drawer.right <= drawer.vw && drawer.scrim && closed);
    }
    check(`${w}px: düzen taşmıyor (kenar çubuğu, sohbet, video kartı)`, bad.length === 0, bad.join('; ') || `ekran görüntüleri: welcome/flow${projectCount ? '/video' : ''}-${w}.png`);
  }
  await page.setViewport({ width: 1440, height: 900 });
  await page.click('#newBtn');
  await page.waitForSelector('.welcome');
  contrast.push(...(await page.evaluate(contrastAudit)).map((x) => ({ ...x, screen: 'karşılama' })));

  // Arama ve silme onayı (eski ui-check kapsamı)
  await page.type('#searchInput', 'zzzz-olmayan-konu');
  const noMatch = await page.$eval('#projectList', (e) => e.textContent);
  await page.$eval('#searchInput', (i) => { i.value = ''; i.dispatchEvent(new Event('input')); });
  check('Arama: eşleşme yoksa bunu söyler', /eşleşen video yok/.test(noMatch));
  if (projectCount) {
    let dialogText = '';
    page.once('dialog', (d) => { dialogText = d.message(); d.dismiss(); });
    await page.evaluate(() => document.querySelector('.project-del').click());
    await wait(300);
    const still = await page.$$eval('#projectList .project[data-id]', (x) => x.length);
    check('Silme: onay ister, vazgeçilince video kalır', /kalıcı olarak silinsin/.test(dialogText) && still === projectCount, dialogText.slice(0, 60));
  }

  // Boş durum (sahte boş liste)
  mocks.set('GET /api/videos', (req) => json(req, 200, { projects: [] }));
  await page.evaluate(() => { document.querySelector('#logoutBtn'); });
  await page.reload({ waitUntil: 'networkidle0' });
  await page.waitForSelector('.welcome');
  const empty = await page.evaluate(() => { const e = document.querySelector('.list-empty'); return e ? { text: e.textContent, btn: !!e.querySelector('button') } : null; });
  check('Boş durum: açıklama ve "Yeni video" çağrısı', !!(empty && empty.btn && /Henüz video yok/.test(empty.text)));
  contrast.push(...(await page.evaluate(contrastAudit)).map((x) => ({ ...x, screen: 'boş liste' })));
  mocks.delete('GET /api/videos');
  await page.reload({ waitUntil: 'networkidle0' });
  await page.waitForSelector('.welcome');
  await page.waitForFunction(() => document.activeElement && document.activeElement.id === 'input');

  // Sayaç renkleri
  const counter = await page.evaluate(() => {
    const i = document.querySelector('#input'); const c = document.querySelector('#counter');
    const st = (n) => { i.value = 'a'.repeat(n); i.dispatchEvent(new Event('input')); return { cls: c.className, color: getComputedStyle(c).color, h: i.getBoundingClientRect().height, send: document.querySelector('#sendBtn').disabled }; };
    const r = { empty: st(0), warn: st(270), max: st(300) };
    i.value = 'a\nb\nc\nd\ne\nf\ng'; i.dispatchEvent(new Event('input')); r.lines = i.getBoundingClientRect().height; r.lh = parseFloat(getComputedStyle(i).lineHeight);
    i.value = ''; i.dispatchEvent(new Event('input'));
    return r;
  });
  check('Gönder düğmesi boşken pasif, doluyken aktif', counter.empty.send && !counter.warn.send);
  check('Sayaç 270\'te sarı, 300\'de kırmızı', /is-warn/.test(counter.warn.cls) && /is-max/.test(counter.max.cls), `${counter.warn.color} / ${counter.max.color}`);
  check('Metin alanı en fazla 4 satıra büyür', counter.lines <= counter.lh * 4 + 22, `${Math.round(counter.lines)} px`);

  // --- Test 2 ve 3: yalnızca klavyeyle yeni video + tamamlanmış adıma dönme ---
  let posted = null;
  let polls = 0;
  const seq = ['script', 'narration', 'sfx', 'render', 'render', 'render'];
  mocks.set('POST /api/videos', (req) => { posted = JSON.parse(req.postData()); json(req, 202, { jobId: 'fakejob00000001', projectId: 'fffffffffff1', status: 'script', progress: 0 }); });
  mocks.set('GET /api/jobs/fakejob00000001', (req) => { const s = seq[Math.min(polls, seq.length - 1)]; const prog = s === 'render' ? 20 * (polls - 1) : 0; polls++; json(req, 200, { jobId: 'fakejob00000001', projectId: 'fffffffffff1', status: s, progress: prog }); });
  let cancelHit = false;
  mocks.set('POST /api/jobs/fakejob00000001/cancel', (req) => { cancelHit = true; seq.length = 0; seq.push('cancelled'); polls = 0; json(req, 200, { ok: true }); });

  const cur = () => page.$eval('#stepList .is-current .step-name', (e) => e.textContent).catch(() => null);
  const waitStep = (name) => page.waitForFunction((n) => { const e = document.querySelector('#stepList .is-current .step-name'); return e && e.textContent === n; }, { timeout: 5000 }, name);
  // Akışı fareyle Oluştur adımına kadar ilerletir (Süre adımında ilk seçenek seçilir)
  async function advanceTo(target) {
    for (let i = 0; i < 12 && (await cur()) !== target; i++) {
      if ((await cur()) === 'Süre') await page.evaluate(() => { const q = [...document.querySelectorAll('.question')].at(-1); q.querySelector('.seg-opt').click(); });
      await page.evaluate(() => { const q = [...document.querySelectorAll('.question')].at(-1); q.querySelector('.q-actions .btn--primary').click(); });
      await wait(200);
    }
    return cur();
  }
  const focusRole = () => page.evaluate(() => { const a = document.activeElement; return a ? `${a.getAttribute('role') || a.tagName}:${a.textContent.trim()}` : null; });

  await page.keyboard.type('Yağmur nasıl oluşur?');
  await page.keyboard.press('Enter');
  await waitStep('Kitle'); await wait(100);
  const f1 = await focusRole();
  await page.keyboard.press('ArrowLeft'); // Herkes -> Yetişkin
  await page.keyboard.press('Enter');
  await waitStep('Stil'); await wait(100);
  await page.keyboard.press('ArrowRight'); // Sade -> Sinematik
  await page.keyboard.press('Enter');
  await waitStep('Format'); await wait(100);
  await page.keyboard.press('Enter'); // varsayılan Dikey
  await waitStep('Süre'); await wait(100);
  await page.keyboard.press('ArrowRight'); // 15 -> 30 (ilk ok 30'a geçer)
  const durSel = await page.evaluate(() => document.activeElement.textContent);
  await page.keyboard.press('Enter');
  await waitStep('Ses'); await wait(150);
  await page.keyboard.press('Enter'); // seslendirme açık
  await waitStep('Oluştur'); await wait(100);
  const doneSteps = await page.$$eval('#stepList .is-done .step-val', (x) => x.map((e) => e.textContent));
  check('Klavye: odak her soruda ilk seçeneğe gelir (radiogroup)', /^radio:/.test(f1 || ''), f1);
  check('Adım göstergesi: tamamlananlar işaretli ve seçilen değer görünür', doneSteps.length === 6 && doneSteps.includes('Yetişkin') && doneSteps.includes('Sinematik'), doneSteps.join(' · '));
  await page.screenshot({ path: path.join(SHOTS, 'keyboard-summary.png') });
  contrast.push(...(await page.evaluate(contrastAudit)).map((x) => ({ ...x, screen: 'akış/özet' })));

  // Test 3: Kitle adımına dön, Çocuk seç → stil Sade'ye döner, özet güncellenir
  await page.evaluate(() => [...document.querySelectorAll('#stepList .step-btn')].find((b) => b.textContent.includes('Kitle')).focus());
  await page.keyboard.press('Enter');
  await waitStep('Kitle'); await wait(100);
  await page.keyboard.press('ArrowLeft'); // Yetişkin -> Genç
  await page.keyboard.press('ArrowLeft'); // Genç -> Çocuk
  await page.keyboard.press('Enter');
  await waitStep('Oluştur'); await wait(150);
  const summary = await page.$$eval('.question .summary dd', (x) => x.map((e) => e.textContent));
  check('Tamamlanmış adıma dönüp değiştirme: Kitle → Çocuk, akış Oluştur\'a geri döner', summary.includes('Çocuk') && summary.includes('Sade'), summary.join(' | '));

  // Oluştur (klavye): odak "Videoyu oluştur" düğmesinde
  const createFocus = await focusRole();
  await page.keyboard.press('Enter');
  await page.waitForSelector('.progress-card');
  // Aşamalar sırayla ilerler; render aşamasına gelinceye kadar bekle
  await page.waitForFunction(() => /Video render ediliyor/.test(document.querySelector('.stage.is-current')?.textContent || ''), { timeout: 15000 }).catch(() => {});
  check('Klavyeyle yeni video: konu→kitle→stil→format→süre→ses→oluştur, istek doğru',
    !!posted && posted.topic === 'Yağmur nasıl oluşur?' && posted.audience === 'Çocuk' && posted.style === 'sade' && posted.format === 'dikey' && posted.duration === 30 && posted.narration === true,
    `odak: ${createFocus}; süre seçimi: ${durSel}; gövde: ${JSON.stringify(posted)}`);

  // --- Test 4: ilerleme aşamaları ve iptal ---
  const stages = await page.evaluate(() => ({
    items: [...document.querySelectorAll('.stage')].map((s) => `${s.className.replace('stage', '').trim() || 'bekliyor'}:${s.textContent}`),
    live: document.querySelector('#messages').getAttribute('aria-live'),
    bar: document.querySelector('[role=progressbar]').getAttribute('aria-valuenow'),
    skeleton: !!document.querySelector('.progress-card .skeleton'),
    eta: document.querySelector('.progress-meta').textContent,
    side: !!document.querySelector('#projectList .status--busy'),
  }));
  await page.screenshot({ path: path.join(SHOTS, 'progress.png') });
  check('İlerleme: Metin hazırlanıyor → Seslendiriliyor → Efektler ekleniyor → Video render ediliyor → Tamamlandı, süre ve iskelet',
    stages.items.length === 5 && stages.items.slice(0, 3).every((x) => x.startsWith('is-done')) && /^is-current:Video render ediliyor/.test(stages.items[3]) && stages.skeleton && /Tahmini/.test(stages.eta) && stages.live === 'polite',
    stages.items.join(' | ') + ` | ${stages.eta}`);
  check('Kenar çubuğunda "Hazırlanıyor" rozeti', stages.side);
  await page.evaluate(() => [...document.querySelectorAll('.progress-card button')].find((b) => b.textContent.includes('İptal')).click());
  await page.waitForFunction(() => !document.querySelector('.progress-card'), { timeout: 8000 });
  await wait(300);
  const afterCancel = await page.evaluate(() => ({ msg: [...document.querySelectorAll('.msg.bot')].map((m) => m.textContent).at(-1), toast: [...document.querySelectorAll('.toast')].map((t) => t.textContent).join(' '), step: document.querySelector('#stepList .is-current .step-name')?.textContent }));
  check('İptal: istek gönderilir, "yarım kalan dosyalar temizlendi" mesajı, Oluştur adımına dönülür', cancelHit && /temizlendi/.test(afterCancel.toast) && afterCancel.step === 'Oluştur', afterCancel.toast);
  for (const k of [...mocks.keys()]) mocks.delete(k);

  // --- Test 5: hata ve kota uyarıları (sahte) ---
  expectErrors = true;
  mocks.set('GET /api/audio/status', (req) => json(req, 200, { provider: 'elevenlabs', sfx: [], quota: { remaining: 0, limit: 10000 }, credit: null }));
  mocks.set('POST /api/videos', (req) => json(req, 500, { error: 'Senaryo servisine ulaşılamadı. Lütfen biraz sonra tekrar deneyin.' }));
  mocks.set('POST /api/topics/expand', (req) => json(req, 429, { error: 'Dakikada en fazla 5 detaylandırma isteği gönderebilirsiniz. Lütfen 30 saniye bekleyin.' }, { 'Retry-After': '30' }));
  await page.reload({ waitUntil: 'networkidle0' }); // ses durumu girişte okunur → kota şeridi
  await page.waitForSelector('.welcome');
  await page.waitForSelector('.banner--danger', { timeout: 5000 }).catch(() => {});
  await page.evaluate(() => { const i = document.querySelector('#input'); i.value = 'Volkanlar'; i.dispatchEvent(new Event('input')); document.querySelector('#composer').requestSubmit(); });
  await page.waitForSelector('.question .seg');
  // Ek bilgi kutusu → yapay zekâ önerisi 429 → sarı şerit
  await page.evaluate(() => [...document.querySelectorAll('.question .btn--link')].find((b) => b.textContent.includes('Ek bilgi')).click());
  await page.evaluate(() => [...document.querySelectorAll('.brief-box button')].find((b) => b.textContent.includes('öner')).click());
  await page.waitForSelector('.banner--warn');
  const warnBanner = await page.$eval('.banner--warn', (e) => e.textContent);
  await page.evaluate(() => [...document.querySelectorAll('.brief-box button')].find((b) => b.textContent.includes('Kaydet')).click());
  const reached = await advanceTo('Oluştur');
  const danger = await page.$eval('.banner--danger', (e) => e.textContent).catch(() => '');
  const audioWarn = await page.$eval('.question .callout--warn', (e) => e.textContent).catch(() => '');
  await page.evaluate(() => [...document.querySelectorAll('.question')].at(-1).querySelector('.q-actions .btn--primary').click());
  await page.waitForSelector('.error-card', { timeout: 5000 }).catch(() => {});
  const errCard = await page.evaluate(() => { const c = document.querySelector('.error-card'); return c ? { text: c.textContent, retry: !!c.querySelector('button.btn--primary'), details: !!c.querySelector('details pre'), detailsOpen: c.querySelector('details')?.open } : null; });
  await page.screenshot({ path: path.join(SHOTS, 'errors-quota.png') });
  contrast.push(...(await page.evaluate(contrastAudit)).map((x) => ({ ...x, screen: 'hata/kota' })));
  check('Kota azaldı/istek sınırı: sarı şerit', /istek sınırı/i.test(warnBanner), warnBanner);
  check('Kota bitti: kırmızı şerit ve etkilenen özellik', /bitti/.test(danger) && /seslendirme/i.test(danger), `${danger} (adım: ${reached}; ses adımında: ${audioWarn ? 'uyarı var' : 'uyarı yok'})`);
  check('Hata: Türkçe mesaj + "Tekrar dene"; teknik ayrıntı yalnızca kapalı "Ayrıntı" içinde', !!errCard && errCard.retry && errCard.details && !errCard.detailsOpen && /ulaşılamadı/.test(errCard.text), errCard && errCard.text.slice(0, 80));
  for (const k of [...mocks.keys()]) mocks.delete(k);
  await page.$$eval('.banner .icon-btn', (bs) => bs.forEach((b) => b.click()));
  expectErrors = false;

  // Sessiz üretim bilgi kartı (ses servisi kapalı)
  mocks.set('GET /api/audio/status', (req) => json(req, 503, { error: 'Ses servisi kapalı' }));
  expectErrors = true;
  await page.click('#newBtn');
  await page.evaluate(() => { const i = document.querySelector('#input'); i.value = 'Bulutlar'; i.dispatchEvent(new Event('input')); document.querySelector('#composer').requestSubmit(); });
  await page.waitForSelector('.question .seg');
  await advanceTo('Ses');
  await page.waitForSelector('.callout--info', { timeout: 4000 }).catch(() => {});
  const silentInfo = await page.$eval('.callout--info', (e) => e.textContent).catch(() => '');
  check('Ses servisi kapalıyken "sessiz üretilecek" bilgi kartı', /sessiz/.test(silentInfo), silentInfo.slice(0, 70));
  for (const k of [...mocks.keys()]) mocks.delete(k);
  expectErrors = false;

  // Bildirim konumu (sağ alt) ve kaybolma
  const toastPos = await page.evaluate(async () => {
    const box = document.querySelector('#toasts');
    document.querySelector('#newBtn').click();
    const ex = document.querySelector('.example');
    // bir bildirim üret: ek bilgi kaydet
    return { right: innerWidth - box.getBoundingClientRect().right, bottom: innerHeight - box.getBoundingClientRect().bottom };
  });
  check('Bildirimler sağ alt köşede', toastPos.right <= 32 && toastPos.bottom <= 32, JSON.stringify(toastPos));

  // --- Test 6: azaltılmış hareket ---
  await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
  const motion = await page.evaluate(() => {
    const probe = (cls) => { const e = document.createElement('div'); e.className = cls; document.body.appendChild(e); const cs = getComputedStyle(e); const r = { anim: cs.animationDuration, trans: cs.transitionDuration }; e.remove(); return r; };
    return { skeleton: probe('skeleton'), btn: probe('btn btn--primary'), toast: probe('toast'), fill: probe('progress-fill indeterminate'), scroll: getComputedStyle(document.querySelector('#messages')).scrollBehavior };
  });
  await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'no-preference' }]);
  const normal = await page.evaluate(() => { const e = document.createElement('div'); e.className = 'btn'; document.body.appendChild(e); const t = getComputedStyle(e).transitionDuration; e.remove(); return t; });
  const zero = (v) => v.split(',').every((x) => parseFloat(x) === 0);
  check('Azaltılmış hareket: animasyon ve geçişler kapanır (normalde 180 ms)', zero(motion.skeleton.anim) && zero(motion.btn.trans) && zero(motion.toast.anim) && zero(motion.fill.anim) && motion.scroll === 'auto' && /0\.18s/.test(normal), JSON.stringify(motion) + ` normal: ${normal}`);

  // Gerçek iptal (isteğe bağlı): sunucuda iş başlar ve iptal edilir
  if (REAL_CANCEL) {
    await page.click('#newBtn');
    await page.evaluate(() => { const i = document.querySelector('#input'); i.value = 'Rüzgâr nasıl oluşur?'; i.dispatchEvent(new Event('input')); document.querySelector('#composer').requestSubmit(); });
    await page.waitForSelector('.question .seg');
    await advanceTo('Oluştur');
    await page.evaluate(() => [...document.querySelectorAll('.question')].at(-1).querySelector('.q-actions .btn--primary').click());
    await page.waitForSelector('.progress-card', { timeout: 10000 });
    const jobId = await page.evaluate(() => JSON.parse(sessionStorage.getItem('aktifIs')).jobId);
    await wait(1500);
    await page.evaluate(() => [...document.querySelectorAll('.progress-card button')].find((b) => b.textContent.includes('İptal')).click());
    await page.waitForFunction(() => !document.querySelector('.progress-card'), { timeout: 15000 });
    const st = await page.evaluate(async (id) => (await (await fetch(`/api/jobs/${id}`)).json()).status, jobId);
    check('Gerçek sunucuda iptal: iş durumu "cancelled"', st === 'cancelled', `iş ${jobId}: ${st}`);
  }

  // --- Test 7: konsol ---
  check('Tarayıcı konsolunda hata yok', consoleErrors.length === 0, consoleErrors.slice(0, 3).join(' | '));

  // --- Test 8: kontrast ---
  const fails = contrast.filter((c) => c.ratio < c.need);
  const min = contrast.reduce((m, c) => (c.ratio < m.ratio ? c : m), { ratio: 99 });
  check('Renk kontrastı WCAG AA (4.5:1 metin, 3:1 büyük metin)', fails.length === 0,
    `${contrast.length} metin ölçüldü, en düşük ${min.ratio}:1 ("${min.text}", ${min.screen})` + (fails.length ? `; geçemeyen: ${fails.slice(0, 5).map((f) => `${f.text}=${f.ratio}`).join(', ')}` : ''));
  fs.writeFileSync(path.join(SHOTS, 'contrast.json'), JSON.stringify(contrast.sort((a, b) => a.ratio - b.ratio), null, 2));

  await browser.close();
  const failed = results.filter((r) => !r.ok).length;
  console.log(`\n${results.length - failed}/${results.length} kontrol geçti. Ekran görüntüleri: ${SHOTS}`);
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
