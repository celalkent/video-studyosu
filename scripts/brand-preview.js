// Marka videosu sahnelerinin kare denetimi: her görünüm × sahne × yerleşim için bir kare çizer ve yan yana dizer.
// Kullanım: node scripts/brand-preview.js <site klasörü> <çıktı klasörü> [--tarz=sade,afis] [--format=dikey] [--tip=kanca,ekran] [--an=0.7] [--duzen=0] [--dil=tr] [--baslik="Başka *yazı*"]
const fs = require('fs'), path = require('path');
const { renderStill, selectComposition, openBrowser } = require('@remotion/renderer');
const { getBundle } = require('../src/render'), { serve } = require('../src/brandVideo'), { LOOKS, DUZEN } = require('../remotion/brand/looks');

const [siteDir, out] = process.argv.slice(2), opt = Object.fromEntries(process.argv.slice(4).map((a) => { const [k, ...v] = a.replace(/^--/, '').split('='); return [k, v.join('=')]; })), list = (k, all) => (opt[k] ? opt[k].split(',') : all);
const card = (site) => { for (const p of site.sayfalar) for (const [bolum, b] of p.bolumler.entries()) if (b.parcalar?.length) return { sayfa: p.id, bolum, parca: 0 }; return null; };
// Harf sınırlarına yakın uzun metinler: taşma varsa burada görünür
const SAMPLE = (site) => ({
  kanca: { baslik: 'Aracın yolda kaldı, şimdi *kimi* arayacaksın?' }, acilis: { baslik: 'Arızanı paylaş, *teklifleri* karşılaştır', alt: 'Yakınındaki onaylı ustalar fiyat ve süre teklifi göndersin, ustanı sen seç.' },
  ekran: { ust: 'Gelen teklifler', baslik: 'Fiyat, süre ve puan *yan yana*', sayfa: 'ana', bolum: Math.min(1, site.sayfalar[0].bolumler.length - 1) }, mobil: { ust: 'Cebinde', baslik: 'Her şey *telefonunda*', bolum: 1 },
  ozellikler: { ust: 'Neden biz?', baslik: 'Kontrol hep *sende*', maddeler: [{ ikon: 'kilit', baslik: 'Numaran sende kalır', metin: 'Telefonun yalnız seçtiğin ustaya açılır.' }, { ikon: 'kalkan', baslik: 'Onaylı ustalar', metin: 'Her usta incelenir, onaylanmayan teklif veremez.' }, { ikon: 'yildiz', baslik: 'Gerçek yorumlar', metin: 'Puanı yalnız işi tamamlanan araç sahipleri verir.' }, { ikon: 'cuzdan', baslik: 'Ekonomik', metin: 'Birden çok teklifi karşılaştır, bütçene uygununu seç.' }] },
  adimlar: { ust: 'Nasıl çalışır?', baslik: 'Dört adımda *çözüm*', maddeler: [{ baslik: 'Arızanı paylaş', metin: 'Tipini seç, konumunu ekle.' }, { baslik: 'Teklifler gelsin', metin: 'Fiyat ve varış süresi yazılır.' }, { baslik: 'Karşılaştır', metin: 'Puanlara ve mesafeye bak.' }, { baslik: 'Ustanı seç', metin: 'Bilgilerini görürsün.' }] },
  sayi: { ust: 'Motordan lastiğe', sayi: '12.500+', baslik: 'ana kategoride usta desteği' }, alinti: { alinti: 'Yolda kaldığımda on dakikada üç teklif geldi, hem ucuz hem de güvenilir bir usta buldum.', kisi: 'Örnek Kişi' }, tur: { ust: 'Sayfa sayfa', baslik: 'Aradığın her şey *burada*' }, kapanis: { baslik: 'Arızanı paylaş, *teklifler* gelsin', buton: 'Arıza bildir' },
  ...(card(site) ? { yakin: { ust: 'Yakından bak', baslik: 'Tek formla *teklif* al', ...card(site) } } : {}), oncesonra: { ust: 'Fark', baslik: 'Usta aramak *değişti*', once: 'Tek tek usta arar, fiyatı sonradan öğrenirdin', sonra: 'Bir kez yaz, fiyatlar sana gelsin' },
  bildirim: { ust: 'Telefonuna düşer', baslik: 'Teklif geldiğinde *haberin* olur', maddeler: [{ ikon: 'mesaj', baslik: 'Yeni teklif geldi', metin: 'Fiyat, mesafe ve varış süresi hazır.' }, { ikon: 'arac', baslik: 'Ustan yola çıktı', metin: 'Konumunu haritadan izleyebilirsin.' }, { ikon: 'onay', baslik: 'İş tamamlandı', metin: 'Ustanı puanlamayı unutma.' }] },
  soru: { soru: 'Telefon numaram ustalarla hemen paylaşılıyor mu?', cevap: 'Hayır. Numaran yalnızca teklifini kabul ettiğin ustaya açılır, diğerleri göremez.' },
  karsilastirma: { ust: 'Fark nerede?', baslik: 'Eski yol, *yeni* yol', maddeler: [{ baslik: 'Fiyat', eski: 'Usta gelince öğrenirsin', yeni: 'Baştan yan yana görürsün' }, { baslik: 'Güven', eski: 'Tanıdık tavsiyesi', yeni: 'Onaylı usta, gerçek yorum' }, { baslik: 'Zaman', eski: 'Tek tek telefon', yeni: 'Tek form' }] },
});
async function main() {
  if (!siteDir || !out) throw new Error('Kullanım: node scripts/brand-preview.js <site klasörü> <çıktı klasörü>'); fs.mkdirSync(out, { recursive: true });
  const { metin, ...site } = JSON.parse(fs.readFileSync(path.join(siteDir, 'site.json'), 'utf8')), S = SAMPLE(site), web = await serve(siteDir, ''), serveUrl = await getBundle(), chromiumOptions = { gl: 'angle' }, browser = await openBrowser('chrome', { chromiumOptions }), SEC = 5;
  const work = []; for (const tarz of list('tarz', Object.keys(LOOKS))) for (const format of list('format', ['dikey', 'yatay'])) for (const tip of list('tip', Object.keys(S))) for (let duzen = 0; duzen < DUZEN[tip]; duzen++) if (S[tip] && (!opt.duzen || Number(opt.duzen) === duzen)) work.push({ tarz, format, tip, duzen });
  const one = async (w, k) => {
    // sahne ikinci sırada durur: gerçek videodaki gibi zemini, geçişi ve altyazısıyla
    const q = { tip: w.tip, duzen: w.duzen, metin: '', ...S[w.tip], ...(opt.baslik ? { baslik: opt.baslik } : {}) }, words = 'Bu satır altyazının yerini gösterir'.split(' ').map((text, i) => ({ text, start: SEC + 0.3 + i * 0.5, end: SEC + 0.8 + i * 0.5 })), props = { site, tarz: w.tarz, dil: opt.dil || 'tr', cekimler: [{ tip: 'kanca', baslik: 'x', metin: '' }, q, { tip: 'kanca', baslik: 'x', metin: '' }], shots: [{ from: 0, to: SEC, words: [] }, { from: SEC, to: 2 * SEC, words }, { from: 2 * SEC, to: 3 * SEC, words: [] }], base: web.base, ses: null, format: w.format, frames: 3 * SEC * 30 };
    const composition = await selectComposition({ serveUrl, id: 'BrandVideo', inputProps: props, chromiumOptions, puppeteerInstance: browser }), output = path.join(out, `${w.tarz}-${w.format}-${w.tip}-${w.duzen}.jpg`);
    await renderStill({ composition, serveUrl, inputProps: props, output, frame: Math.round((SEC + SEC * Number(opt.an || 0.72)) * 30), imageFormat: 'jpeg', jpegQuality: 88, scale: 0.4, chromiumOptions, puppeteerInstance: browser, onBrowserLog: (l) => { if (l.type === 'error') console.error(`${path.basename(output)}: ${l.text.slice(0, 200)}`); } }); if (k % 20 === 0) console.log(`${k}/${work.length}`);
  };
  let k = 0; await Promise.all(Array.from({ length: 4 }, async () => { while (k < work.length) { const i = k++; try { await one(work[i], i); } catch (e) { console.error(`${Object.values(work[i]).join('-')}: ${e.message.split('\n')[0]}`); process.exitCode = 1; } } }));
  await browser.close({ silent: true }); web.close();
}
main().then(() => process.exit(process.exitCode || 0)).catch((e) => { console.error(e.message); process.exit(1); });
