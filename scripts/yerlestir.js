// VideoStudyosuKur.bat: inen sürümü program klasörüne yerleştirir, önceki sürümden kalan dosyaları siler.
//   node yerlestir.js <inen sürümün klasörü> <program klasörü>
// Silinecekler yalnız önceki kurulumun yazdığı listeden (araclar/dosyalar.json) bulunur. Listede olmayan dosya
// kullanıcınındır (videolar, ayarlar, kendi stil profilleri, indirdiği sesler) ve hiçbir zaman silinmez.
const fs = require('fs');
const path = require('path');

// Listede yazsa bile dokunulmaz: kullanıcının verisi ve kurulumun kendi araçları
const KORU = /^(data|out|cache|models|araclar|node_modules|\.git)(\/|$)|^\.env$|^giris-bilgileri\.txt$/i;
const guvenli = (f) => typeof f === 'string' && f !== '' && !path.isAbsolute(f) && !/^[a-z]:|\\/i.test(f) && !f.split('/').includes('..') && !KORU.test(f);

function dosyalar(dir, on = '') {
  return fs.readdirSync(path.join(dir, on), { withFileTypes: true }).flatMap((e) => { const f = on ? `${on}/${e.name}` : e.name; return e.isDirectory() ? dosyalar(dir, f) : [f]; });
}
// Virüs tarayıcısı yeni dosyayı bir an tutabilir
function dene(is) {
  for (let i = 0; ; i++) try { return is(); } catch (e) { if (i === 9 || !['EBUSY', 'EPERM', 'EACCES'].includes(e.code)) throw e; Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 300); }
}

function yerlestir(yeni, kok) {
  const liste = path.join(kok, 'araclar', 'dosyalar.json'), yaz = (x) => { fs.mkdirSync(path.dirname(liste), { recursive: true }); fs.writeFileSync(`${liste}.tmp`, JSON.stringify(x, null, 0)); dene(() => fs.renameSync(`${liste}.tmp`, liste)); };
  const gelen = dosyalar(yeni).filter(guvenli); if (!gelen.includes('package.json') || !gelen.includes('server.js')) throw new Error('İnen sürüm eksik.');
  // Eski sürümün numarası saklanır: program açılınca Yama Notları o sürümden sonrasını "Yeni" gösterir
  const surumu = (d) => { try { return JSON.parse(fs.readFileSync(path.join(d, 'surum.json'), 'utf8')).surum; } catch { return '1.0.0'; } };
  if (fs.existsSync(path.join(kok, 'package.json')) && surumu(kok) !== surumu(yeni)) { fs.mkdirSync(path.dirname(liste), { recursive: true }); fs.writeFileSync(path.join(kok, 'araclar', 'onceki-surum.txt'), surumu(kok)); }
  let eski = []; try { eski = JSON.parse(fs.readFileSync(liste, 'utf8')).filter(guvenli); } catch { /* ilk kurulum ya da liste tutmayan eski sürüm */ }
  yaz([...new Set([...eski, ...gelen])]); // yarıda kesilirse sonraki deneme iki sürümün dosyalarını da bilir
  for (const f of gelen) { const to = path.join(kok, f); fs.mkdirSync(path.dirname(to), { recursive: true }); dene(() => fs.copyFileSync(path.join(yeni, f), to)); }
  const kalan = new Set(gelen.map((f) => f.toLowerCase())), silinen = eski.filter((f) => !kalan.has(f.toLowerCase())); // Windows büyük küçük harf ayırmaz
  for (const f of silinen) {
    dene(() => fs.rmSync(path.join(kok, f), { force: true }));
    for (let d = path.dirname(f); d !== '.'; d = path.dirname(d)) try { fs.rmdirSync(path.join(kok, d)); } catch { break; } // yalnız boş kalan klasör silinir
  }
  yaz(gelen);
  return { gelen: gelen.length, silinen };
}

if (require.main === module) {
  try { const r = yerlestir(path.resolve(process.argv[2]), path.resolve(process.argv[3])); if (r.silinen.length) console.log(`       Eski sürümden kalan ${r.silinen.length} dosya silindi.`); } catch (e) { console.error(`       ${e.message}`); process.exit(1); }
}
module.exports = { yerlestir };
