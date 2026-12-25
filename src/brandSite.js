// Marka Stüdyosu: bir web sitesini gezer; ekran görüntülerini, logoyu, renkleri ve metinleri toplar.
//   collect(url, klasör) → { url, host, ad, baslik, aciklama, dil, renk, logo, sayfalar: [{ id, ad, url, w, h, dosya, bolumler }], mobil, metin }
// Site görüntüleri bilgisayarda kalır. Hiçbir form doldurulmaz, düğmeye basılmaz; çerez kutuları yalnızca gizlenir.
const fs = require('fs');
const path = require('path');
const dns = require('dns').promises;
const net = require('net');
const { domainToUnicode } = require('url');

const DESK = { width: 1440, height: 900 }, PHONE = { width: 390, height: 844 };
const MAX_H = 8200, MAX_PAGES = 5, SCALE = 1.5, SLIM = 1024, MAX_LOGO = 3_000_000, MAX_CARDS = 14, CARD_SCALE = 2.5;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const fail = (m, userMessage) => Object.assign(new Error(m), { userMessage });

// Yerel ağ adresleri açılmaz: panelin kullanıcısı bu yolla sunucunun iç ağına ulaşamasın
function isPrivate(ip) {
  if (net.isIPv6(ip)) { const v = ip.toLowerCase(), m = v.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/); return m ? isPrivate(m[1]) : v === '::' || v === '::1' || v.startsWith('::ffff:') || /^(fc|fd|fe[89ab]|ff)/.test(v) || v.startsWith('64:ff9b:'); }
  const [a, b] = ip.split('.').map(Number);
  return a === 0 || a === 10 || a === 127 || a >= 224 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b < 32) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b < 128) || (a === 198 && (b === 18 || b === 19));
}
function guard(lookup = (h) => dns.lookup(h, { all: true })) {
  const seen = new Map();
  return (host) => {
    const h = host.replace(/^\[|\]$/g, '');
    if (!seen.has(h)) seen.set(h, (async () => { try { const all = net.isIP(h) ? [{ address: h }] : await lookup(h); return all.length > 0 && !all.some((x) => isPrivate(x.address)); } catch { return false; } })());
    return seen.get(h);
  };
}
const showHost = (h) => { const s = String(h).replace(/^www\./, ''); return domainToUnicode(s) || s; }; // xn--… yerine ziyaretçinin gördüğü ad (ç, ğ, ö…)
function parseUrl(raw) {
  const s = String(raw || '').trim(), bad = fail('adres geçersiz', 'Site adresi geçersiz. Örnek: www.ornek.com');
  if (!s || s.length > 500 || /\s/.test(s)) throw bad;
  let u; try { u = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(s) ? s : `https://${s}`); } catch { throw bad; }
  if (!['http:', 'https:'].includes(u.protocol) || u.username || u.password || (!u.hostname.includes('.') && !u.hostname.includes(':'))) throw bad;
  u.hash = ''; return u;
}

function chromePath() {
  const walk = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const f = path.join(d, e.name); if (e.isDirectory()) { const r = walk(f); if (r) return r; } else if (/^chrome-headless-shell(\.exe)?$/.test(e.name)) return f; } return null; };
  const st = path.join(__dirname, '..', 'node_modules', '.remotion'); return fs.existsSync(st) ? walk(st) : null;
}

// --- sayfanın içinde çalışan işlevler ---------------------------------------------------------------------
/* global window, document, Image, getComputedStyle, NodeFilter, XMLSerializer */
function tidy() { // çerez kutusu, sohbet balonu ve açılır pencereleri gizler
  const re = /çerez|cookie|kvkk|gdpr|consent|bülten|newsletter|subscribe/i, chat = /chat|intercom|crisp|tawk|whatsapp|livechat|zendesk|drift|hubspot-messages/i;
  const all = (root, out = []) => { for (const el of root.querySelectorAll('*')) { out.push(el); if (el.shadowRoot) all(el.shadowRoot, out); } return out; }; // çerez araçlarının çoğu gölge DOM içinde durur
  const hide = () => { for (const el of all(document.body)) {
    const c = getComputedStyle(el); if (c.display === 'none' || (c.position !== 'fixed' && c.position !== 'sticky')) continue;
    const r = el.getBoundingClientRect(), id = `${el.id} ${el.className?.baseVal ?? el.className} ${el.src || ''}`, top = r.top < 10 && r.height < 160 && r.width > window.innerWidth * 0.6;
    if (chat.test(id) || (c.position === 'fixed' && !top && (re.test(id) || re.test((el.innerText || '').slice(0, 1500)) || Number(c.zIndex) > 999))) el.style.setProperty('display', 'none', 'important');
  } };
  hide(); window.__tidy ||= setInterval(hide, 400); // geç açılan kutular da yakalansın
  for (const el of [document.documentElement, document.body]) { el.style.setProperty('overflow', 'visible', 'important'); el.style.setProperty('scroll-behavior', 'auto', 'important'); }
}
async function scrollAll(max) { // tembel yüklenen resimler ve kaydırınca beliren bölümler görünsün
  const h = Math.min(max, document.documentElement.scrollHeight); for (let y = 0; y < h; y += 600) { window.scrollTo(0, y); await new Promise((r) => setTimeout(r, 110)); }
  window.scrollTo(0, 0); await Promise.race([Promise.all([...document.images].filter((i) => !i.complete).map((i) => new Promise((r) => { i.onload = i.onerror = r; }))), new Promise((r) => setTimeout(r, 4000))]); await new Promise((r) => setTimeout(r, 500));
}
function readPage(maxH) {
  const W = window.innerWidth, vis = (el) => { const r = el.getBoundingClientRect(), c = getComputedStyle(el); return r.width > 2 && r.height > 2 && c.visibility !== 'hidden' && c.display !== 'none' && Number(c.opacity) > 0.05; }, clean = (s, n) => String(s || '').replace(/\s+/g, ' ').trim().slice(0, n);
  const secs = [], seen = [];
  for (const h of document.querySelectorAll('h1,h2,h3')) {
    if (!vis(h) || h.closest('footer')) continue; const t = clean(h.innerText, 140); if (t.length < 3) continue;
    let box = h; while (box.parentElement && box.parentElement !== document.body) { const r = box.parentElement.getBoundingClientRect(); if (r.height > 1300) break; box = box.parentElement; if (r.width >= W * 0.9 && r.height >= 320) break; }
    const r = box.getBoundingClientRect(), y = Math.round(r.top + window.scrollY); if (y > maxH - 200 || r.height < 60) continue;
    const near = seen.find((q) => Math.abs(q.y - y) < 80); if (near) { if (near.alt.length < 8) near.alt.push(t); continue; }
    const s = { baslik: t, x: Math.round((h.getBoundingClientRect().left / W) * 100) / 100, y: Math.max(0, y), h: Math.round(Math.min(r.height, 1300)), metin: clean(box.innerText, 700), alt: [] }; seen.push(s); secs.push(s); if (secs.length >= 14) break;
  }
  secs.sort((a, b) => a.y - b.y);
  // Kartlar: kendi zemini ya da çerçevesi olan, başlıklı, okunacak boydaki kutular. Yakın çekim sahnesi bunları gösterir
  const cards = []; for (const h of document.querySelectorAll('h2,h3,h4,h5,strong,b,p,span')) {
    if (cards.length >= 40 || !vis(h) || h.closest('footer,header,nav')) continue; const t = clean(h.innerText, 70); if (t.length < 3) continue;
    for (let q = h, n = 0; q && q !== document.body && n < 5; q = q.parentElement, n++) {
      const r = q.getBoundingClientRect(); if (r.width > W * 0.62 || r.height > 620) break; if (r.width < 200 || r.height < 90 || r.width / r.height > 5.5) continue;
      const c = getComputedStyle(q), box = (c.backgroundImage !== 'none' || !/^(rgba\(.*, 0\)|transparent)$/.test(c.backgroundColor) || c.boxShadow !== 'none' || parseFloat(c.borderTopWidth) > 0); if (!box) continue;
      const y = r.top + window.scrollY, x = r.left; if (x < 0 || x + r.width > W + 1 || y + r.height > maxH) break;
      if (!cards.some((k) => x < k.x + k.w && k.x < x + r.width && y < k.y + k.h && k.y < y + r.height)) cards.push({ baslik: t, x: Math.round(x), y: Math.round(y), w: Math.round(r.width), h: Math.round(r.height), r: Math.round(parseFloat(c.borderTopLeftRadius) || 0) }); break;
    }
  }
  secs.forEach((s, i) => { const to = secs[i + 1]?.y ?? maxH; s.parcalar = cards.filter((k) => k.y + k.h / 2 >= s.y && k.y + k.h / 2 < Math.min(to, s.y + 1400)).slice(0, 5); });
  const meta = (n) => document.querySelector(`meta[name="${n}"],meta[property="${n}"]`)?.content || '';
  const px = document.createElement('canvas').getContext('2d', { willReadFrequently: true }), memo = {}, paint = (c) => { if (c in memo) return memo[c]; px.canvas.width = px.canvas.height = 1; px.fillStyle = c; px.fillRect(0, 0, 1, 1); const d = px.getImageData(0, 0, 1, 1).data; return (memo[c] = d[3] > 150 ? `#${[0, 1, 2].map((i) => d[i].toString(16).padStart(2, '0')).join('')}` : null); }; // lab(), oklch() gibi yazımlar
  const rgb = (c) => { if (!c.startsWith('rgb')) return paint(c); const m = c.match(/rgba?\(([\d.]+)[, ]+([\d.]+)[, ]+([\d.]+)(?:[,/ ]+([\d.]+))?/); return m && (m[4] === undefined || Number(m[4]) > 0.6) ? `#${[1, 2, 3].map((i) => Math.round(m[i]).toString(16).padStart(2, '0')).join('')}` : null; };
  const tally = {}, put = (c, w) => { if (c) tally[c] = (tally[c] || 0) + w; };
  for (const el of [...document.querySelectorAll('button,a,[role=button],input[type=submit],header,nav,section,h1 span,h2 span')].slice(0, 700)) { if (!vis(el)) continue; const c = getComputedStyle(el), r = el.getBoundingClientRect(), a = Math.sqrt(Math.min(r.width * r.height, 90000)), btn = /^(BUTTON|A|INPUT)$/.test(el.tagName); put(rgb(c.backgroundColor), a * (btn ? 4 : 1)); if (/^SPAN$/.test(el.tagName)) put(rgb(c.color), a * 2); }
  const bgOf = (el) => { for (let q = el; q; q = q.parentElement) { const c = rgb(getComputedStyle(q).backgroundColor); if (c) return c; } return '#ffffff'; };
  const head = [...document.querySelectorAll('header,nav,[class*=header i],[class*=navbar i]')].find((e) => vis(e) && e.getBoundingClientRect().top < 160) || document.body;
  let logo = [...head.querySelectorAll('img,svg')].filter((e) => { const r = e.getBoundingClientRect(); return vis(e) && r.width >= 20 && r.height >= 14 && r.width < 520 && r.top < 200; }).map((e) => { const r = e.getBoundingClientRect(), link = e.closest('a'), name = `${e.id} ${e.className?.baseVal ?? e.className} ${e.alt || ''} ${e.src || ''} ${link?.className || ''} ${e.parentElement?.className || ''}`; let home = false; try { home = !!link && new URL(link.href).pathname.replace(/\/$/, '').length < 4; } catch { /* boş bağlantı */ } return { e, r, s: (/logo|brand|marka/i.test(name) ? 5 : 0) + (home ? 4 : 0) - r.left / W }; }).filter((q) => q.s > 2.5).sort((a, b) => b.s - a.s)[0];
  if (logo) { const { e, r } = logo; let svg = null; if (e.tagName.toLowerCase() === 'svg' && !e.querySelector('use')) { const k = e.cloneNode(true), A = [e, ...e.querySelectorAll('*')], B = [k, ...k.querySelectorAll('*')]; A.forEach((x, i) => { const c = getComputedStyle(x); for (const p of ['fill', 'stroke', 'stroke-width', 'opacity']) B[i].style.setProperty(p, c.getPropertyValue(p)); }); k.setAttribute('width', r.width); k.setAttribute('height', r.height); if (!k.getAttribute('viewBox')) k.setAttribute('viewBox', `0 0 ${r.width} ${r.height}`); svg = new XMLSerializer().serializeToString(k); } logo = { src: e.currentSrc || e.src || null, svg, w: r.width, h: r.height, x: r.left, y: r.top + window.scrollY, zemin: bgOf(e) }; }
  const links = [...document.querySelectorAll('header a[href],nav a[href],footer a[href]')].filter((a) => a.innerText.trim().length > 1).map((a) => ({ ad: clean(a.innerText, 40), url: a.href }));
  return { baslik: clean(document.title, 160), aciklama: clean(meta('description') || meta('og:description'), 400), site: clean(meta('og:site_name'), 60), tema: meta('theme-color'), dil: (document.documentElement.lang || '').slice(0, 2).toLowerCase(), h: document.documentElement.scrollHeight, bolumler: secs, metin: String(document.body.innerText || '').replace(/[ \t]+/g, ' ').replace(/\n\s*\n+/g, '\n').slice(0, 9000), renkler: Object.entries(tally).sort((a, b) => b[1] - a[1]).slice(0, 30), zemin: bgOf(document.body), logo: logo || null, links, simge: [...document.querySelectorAll('link[rel*=icon]')].map((l) => ({ url: l.href, n: parseInt(l.sizes?.value, 10) || (/apple/.test(l.rel) ? 180 : /svg/.test(l.type) ? 300 : 32) })).sort((a, b) => b.n - a.n)[0]?.url || null };
}

// Bazı sayfalar ölçümden sonra düzen değiştirir (geç gelen yazı tipi, kapanan şerit): ölç → çek → yeniden ölç; aynıysa bitti
async function steady(read, shoot, tries = 4) {
  const key = (r) => [r.h, ...r.bolumler.map((b) => b.y)], same = (a, b) => a.length === b.length && a.every((v, i) => Math.abs(v - b[i]) <= 3);
  let r = await read(); for (let i = 0; i < tries; i++) { await shoot(r); const n = await read(); if (same(key(r), key(n))) return n; r = n; } await shoot(r); return r;
}

// Ekranda en çok görünen renk: zemin CSS'ten değil, görüntünün kendisinden ölçülür
async function dominant(b64) {
  const im = new Image(); im.src = `data:image/jpeg;base64,${b64}`; await im.decode(); const c = document.createElement('canvas'); c.width = 96; c.height = 60; const g = c.getContext('2d'); g.drawImage(im, 0, 0, 96, 60);
  const d = g.getImageData(0, 0, 96, 60).data, n = {}; for (let i = 0; i < d.length; i += 4) { const k = `${d[i] >> 4},${d[i + 1] >> 4},${d[i + 2] >> 4}`, q = (n[k] ||= [0, 0, 0, 0]); q[0]++; q[1] += d[i]; q[2] += d[i + 1]; q[3] += d[i + 2]; }
  const q = Object.values(n).sort((x, y) => y[0] - x[0])[0]; return `#${[1, 2, 3].map((i) => Math.round(q[i] / q[0]).toString(16).padStart(2, '0')).join('')}`;
}

// --- renkler ----------------------------------------------------------------------------------------------
const hsl = (hex) => { const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255), mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, d = mx - mn; return [d ? (mx === r ? ((g - b) / d + 6) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4) * 60 : 0, d ? d / (1 - Math.abs(2 * l - 1)) : 0, l]; };
function palette(tally, theme, bg) { // ana renk: düğmelerde en çok kullanılan canlı renk; ikinci: tonu ondan ayrılan renk
  const norm = (c) => (/^#[0-9a-f]{6}$/i.test(c || '') ? c.toLowerCase() : null), vivid = (c) => { const [, s, l] = hsl(c); return s > 0.28 && l > 0.12 && l < 0.88; };
  const list = tally.map(([c, w]) => [norm(c), w]).filter(([c]) => c), good = list.filter(([c]) => vivid(c)), t = norm(theme), ana = good[0]?.[0] || (t && vivid(t) ? t : null) || list.map(([c]) => c).find((c) => hsl(c)[2] < 0.3) || '#2f5bea';
  const far = (c) => { const d = Math.abs(hsl(c)[0] - hsl(ana)[0]); return Math.min(d, 360 - d) > 28; };
  return { ana, ikinci: good.find(([c]) => far(c))?.[0] || null, zemin: norm(bg) || '#ffffff', koyu: hsl(norm(bg) || '#ffffff')[2] < 0.35 };
}

const WANT = [/özellik|feature|ürün|product|hizmet|service|çözüm|solution/i, /nasıl|how/i, /fiyat|pricing|plan|paket/i, /hakk|about|biz kimiz/i, /referans|müşteri|customer|proje|work|portfolyo|portfolio|galeri/i, /iletişim|contact/i], AVOID = /giriş|login|sign|kayıt|register|sepet|cart|gizlilik|privacy|çerez|cookie|terms|şart|koşul|kvkk|blog|\.(pdf|zip|jpg|png)$/i;
function pickLinks(links, home, n) {
  const seen = new Set([home.pathname.replace(/\/$/, '')]), out = [];
  for (const l of links) { let u; try { u = new URL(l.url); } catch { continue; } const p = u.pathname.replace(/\/$/, ''); if (u.hostname.replace(/^www\./, '') !== home.hostname.replace(/^www\./, '') || seen.has(p) || AVOID.test(`${l.ad} ${p}`)) continue; seen.add(p); u.hash = ''; const k = WANT.findIndex((re) => re.test(`${l.ad} ${p}`)); out.push({ ad: l.ad, url: u.href, k: k < 0 ? 9 : k }); }
  return out.sort((a, b) => a.k - b.k).slice(0, n);
}

const clearImage = (f) => { if (/\.(svg|webp)$/.test(f)) return true; const b = fs.readFileSync(f); return f.endsWith('.png') && [4, 6].includes(b[25]); }; // saydam zeminli logo kart gerektirmez
const KEY_HEADER = 'x-studyo-anahtar'; // site sahibinin panelde ürettiği anahtar; kendi bot kalkanı stüdyoyu bununla tanır
async function collect(raw, dir, { lookup, allowPrivate = false, anahtar = null, onProgress = () => {}, onBrowser } = {}) {
  const plain = (h) => h.replace(/^www\./, ''), forKey = (u) => anahtar && plain(u.hostname) === plain(url.hostname) && (u.protocol === 'https:' || allowPrivate); // anahtar yalnız sitenin kendisine, şifreli bağlantıyla gider
  const url = parseUrl(raw), check = guard(lookup), ok = allowPrivate ? async () => true : check;
  if (!(await ok(url.hostname))) throw fail('adres kapalı', 'Bu siteye ulaşılamıyor. Adresi kontrol edin; yerel ağdaki adresler açılmaz.');
  fs.mkdirSync(dir, { recursive: true });
  const pp = require('puppeteer-core'), exe = chromePath() || (await require('@remotion/renderer').ensureBrowser()).path;
  const b = await pp.launch({ executablePath: exe, headless: 'shell', protocolTimeout: 120_000, args: ['--hide-scrollbars', '--mute-audio', '--disable-blink-features=AutomationControlled'] }); onBrowser?.(b);
  try {
    const images = new Map(), ctx = await b.createBrowserContext();
    const open = async (view, scale, mobile) => {
      const page = await ctx.newPage(); await page.setViewport({ ...view, deviceScaleFactor: scale, isMobile: !!mobile, hasTouch: !!mobile }); await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
      await page.setUserAgent((await b.userAgent()).replace('HeadlessChrome', 'Chrome')); page.on('dialog', (d) => d.dismiss().catch(() => {})); await page.setRequestInterception(true); if (anahtar) await page.setBypassServiceWorker(true); // sitenin arka plan betiği istekleri kendisi yollarsa anahtar eklenemez
      page.on('request', async (r) => { try { const u = new URL(r.url()); if (['data:', 'blob:', 'about:'].includes(u.protocol)) return await r.continue(); if (!['http:', 'https:'].includes(u.protocol) || !(await ok(u.hostname))) return await r.abort(); await r.continue(forKey(u) ? { headers: { ...r.headers(), [KEY_HEADER]: anahtar } } : {}); } catch { r.abort().catch(() => {}); } });
      page.on('response', async (r) => { try { if (r.request().resourceType() === 'image' && images.size < 80) { const buf = await r.buffer(); if (buf.length < MAX_LOGO) images.set(r.url(), { buf, type: r.headers()['content-type'] || '' }); } } catch { /* yönlendirme ya da boş yanıt */ } });
      return page;
    };
    const go = async (page, u) => { let r; try { r = await page.goto(u, { waitUntil: 'networkidle2', timeout: 40_000 }); } catch (e) { if (!/timeout/i.test(e.message)) throw e; } if (r && r.status() >= 400) throw new Error(`HTTP ${r.status()}`); if (r && !/html/i.test(r.headers()['content-type'] || 'html')) throw new Error('sayfa yerine veri döndü (bot koruması olabilir)'); if (await page.evaluate(() => document.contentType) !== 'text/html') throw new Error('sayfa yerine veri döndü (bot koruması olabilir)'); await page.evaluate(tidy); await page.evaluate(scrollAll, MAX_H); await page.evaluate(tidy); await page.evaluate(() => Promise.race([Promise.all([...document.querySelectorAll('video')].slice(0, 12).map((v) => { v.muted = true; v.preload = 'auto'; v.play?.().catch(() => {}); return v.readyState > 1 ? 0 : new Promise((r) => { v.onloadeddata = v.onerror = r; }); })), new Promise((r) => setTimeout(r, 5000))]).then(() => new Promise((r) => setTimeout(r, 900)))); };
    const shoot = async (page, file, w, h) => page.screenshot({ path: path.join(dir, file), type: 'jpeg', quality: 88, clip: { x: 0, y: 0, width: w, height: h }, captureBeyondViewport: true });
    const capture = (page, file, w, max, min) => steady(async () => { await page.evaluate(() => Promise.race([document.fonts.ready, new Promise((r) => setTimeout(r, 3000))]).then(() => 0)); return page.evaluate(readPage, max); }, (r) => shoot(page, file, w, Math.min(max, Math.max(r.h, min))));
    const closeUps = async (page, id, secs) => { // kartların net görüntüsü; alınamayan kart listeden düşer
      let n = 0; for (const [i, s] of secs.entries()) { const keep = []; for (const k of s.parcalar) { if (n >= MAX_CARDS) break; const dosya = `${id}-k${i}-${keep.length}.jpg`; try { await page.screenshot({ path: path.join(dir, dosya), type: 'jpeg', quality: 90, clip: { x: k.x, y: k.y, width: k.w, height: k.h, scale: CARD_SCALE / SCALE }, captureBeyondViewport: true }); keep.push({ baslik: k.baslik, w: k.w, h: k.h, r: k.r, dosya }); n++; } catch (e) { console.warn(`[marka] kart alınamadı: ${e.message.split('\n')[0]}`); } } s.parcalar = keep; }
    };

    // Dikey videoda okunur olsun diye aynı sayfa dar pencerede de çekilir; bölümler başlıklarıyla eşlenir
    const narrow = async (page, id, secs, max) => {
      try {
        await page.setViewport({ width: SLIM, height: 1100, deviceScaleFactor: 1.4 }); await wait(700); await page.evaluate(tidy); await page.evaluate(scrollAll, max);
        const r = await capture(page, `${id}-dar.jpg`, SLIM, max, 1100), h = Math.min(max, Math.max(r.h, 1100)), used = new Set();
        return { w: SLIM, h, dosya: `${id}-dar.jpg`, bolumler: secs.map((s, i) => { let k = r.bolumler.findIndex((x, j) => !used.has(j) && x.baslik === s.baslik); if (k < 0) k = -1; else used.add(k); const y = r.bolumler[k]?.y ?? Math.round((s.y / (secs[secs.length - 1].y || 1)) * (h * 0.85)); return { x: r.bolumler[k]?.x ?? 0, y: i ? y : r.bolumler[k]?.y ?? 0, h: r.bolumler[k]?.h ?? 700 }; }) };
      } catch (e) { console.warn(`[marka] ${id} dar görünümü alınamadı: ${e.message.split('\n')[0]}`); return null; } finally { await page.setViewport({ ...DESK, deviceScaleFactor: SCALE }); await wait(300); }
    };

    const page = await open(DESK, SCALE); onProgress(5);
    try { await go(page, url.href); } catch (e) { throw fail(e.message, 'Site açılamadı. Adresi tarayıcıda deneyin; site otomatik ziyaretleri engelliyor da olabilir.'); }
    const main = await capture(page, 'ana.jpg', DESK.width, MAX_H, DESK.height), home = new URL(page.url()); if (main.metin.length < 80) throw fail('sayfa boş', 'Sitede okunabilir metin bulunamadı. Site otomatik ziyaretleri engelliyor olabilir.');
    const H = Math.min(MAX_H, Math.max(main.h, DESK.height)); await closeUps(page, 'ana', main.bolumler); onProgress(35);
    const blank = await ctx.newPage(), ground = await blank.evaluate(dominant, await page.screenshot({ type: 'jpeg', quality: 80, encoding: 'base64' })).catch(() => main.zemin); await blank.close();
    const site = { url: home.href, host: home.hostname.replace(/^www\./, ''), baslik: main.baslik, aciklama: main.aciklama, dil: main.dil, renk: palette(main.renkler, main.tema, ground), logo: null, metin: main.metin, sayfalar: [{ id: 'ana', ad: 'Ana sayfa', yol: home.pathname.replace(/\/$/, ''), url: home.href, w: DESK.width, h: H, dosya: 'ana.jpg', bolumler: main.bolumler }], mobil: null, atlanan: [] };
    site.ad = main.site || main.logo?.alt || main.baslik.split(/\s[|–—-]\s|: /).map((s) => s.trim()).filter(Boolean).sort((a, c) => a.length - c.length)[0] || site.host;

    // Logo: satır içi svg, sonra yüklenen resim, sonra sayfadaki görüntüsü, en son site simgesi
    const L = main.logo, EXT = { 'image/svg+xml': 'svg', 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/gif': 'gif', 'image/x-icon': 'ico', 'image/vnd.microsoft.icon': 'ico' }, keep = (hit) => { const e = hit && EXT[hit.type.split(';')[0].trim()]; if (!e) return null; fs.writeFileSync(path.join(dir, `logo.${e}`), hit.buf); return `logo.${e}`; };
    if (L) { let f = null, shot = false; if (L.svg) { f = 'logo.svg'; fs.writeFileSync(path.join(dir, f), L.svg); } else f = keep(images.get(L.src)); if (!f) { f = 'logo.png'; await page.setViewport({ ...DESK, deviceScaleFactor: 5 }); await wait(300); await page.screenshot({ path: path.join(dir, f), clip: { x: L.x, y: L.y, width: L.w, height: L.h } }); await page.setViewport({ ...DESK, deviceScaleFactor: SCALE }); shot = true; } site.logo = { dosya: f, w: Math.round(L.w), h: Math.round(L.h), zemin: L.zemin, seffaf: !shot && clearImage(path.join(dir, f)) }; }
    else if (main.simge) { const p2 = await open({ width: 256, height: 256 }, 1); try { const r = await p2.goto(main.simge, { timeout: 15_000 }), f = keep({ buf: await r.buffer(), type: r.headers()['content-type'] || '' }); if (f) site.logo = { dosya: f, w: 64, h: 64, zemin: '#ffffff', simge: true }; } catch { /* simge yoksa ad yazıyla gösterilir */ } await p2.close(); }

    site.sayfalar[0].dar = await narrow(page, 'ana', main.bolumler, MAX_H);
    for (const [i, l] of pickLinks(main.links, home, MAX_PAGES - 1).entries()) { // diğer sayfalar; açılmayan atlanır
      try { await go(page, l.url); const id = `s${i + 1}`, r = await capture(page, `${id}.jpg`, DESK.width, 5000, DESK.height), h = Math.min(5000, Math.max(r.h, DESK.height)); if (r.metin.length > 80 && new URL(page.url()).hostname.replace(/^www\./, '') === site.host) { await closeUps(page, id, r.bolumler); site.sayfalar.push({ id, ad: l.ad, yol: new URL(page.url()).pathname.replace(/\/$/, ''), url: page.url(), w: DESK.width, h, dosya: `${id}.jpg`, bolumler: r.bolumler, dar: await narrow(page, id, r.bolumler, 5000) }); site.metin += `\n\n## ${l.ad}\n${r.metin.slice(0, 4500)}`; } } catch (e) { console.warn(`[marka] ${l.url} atlandı: ${e.message.split('\n')[0]}`); site.atlanan.push(l.ad); }
      onProgress(35 + (i + 1) * 12);
    }
    const phone = await open(PHONE, 2.5, true);
    try { await phone.setUserAgent('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1'); await go(phone, home.href); const r = await capture(phone, 'mobil.jpg', PHONE.width, 6000, PHONE.height), h = Math.min(6000, Math.max(r.h, PHONE.height)); site.mobil = { w: PHONE.width, h, dosya: 'mobil.jpg', bolumler: r.bolumler }; } catch (e) { console.warn(`[marka] mobil görünüm alınamadı: ${e.message.split('\n')[0]}`); }
    onProgress(100); site.host = showHost(site.host); return site;
  } finally { await b.close().catch(() => {}); }
}
module.exports = { chromePath, KEY_HEADER, collect, parseUrl, showHost, isPrivate, guard, palette, pickLinks, steady };
