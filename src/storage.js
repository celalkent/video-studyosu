// Depolama: kullanıcının proje klasörlerinin disk kullanımı ve eski sürümlerin temizliği.
// Temizlik sürüm kaydını SİLMEZ (sürüm numaraları ve geçmiş korunur): yalnızca video dosyası (video_vN.mp4)
// kaldırılır, sürüm "pruned" olarak işaretlenir. Senaryo, altyazı ve küçük resimler kalır (küçüktür).
// En son `keep` sürüm hiçbir zaman temizlenmez.
const fs = require('fs');
const path = require('path');

function dirBytes(dir) {
  let total = 0;
  let entries = [];
  try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return 0; }
  for (const e of entries) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) total += dirBytes(p);
    else try { total += fs.statSync(p).size; } catch {}
  }
  return total;
}

const fileBytes = (f) => { try { return fs.statSync(f).size; } catch { return 0; } };
const clampKeep = (k) => Math.max(1, Math.min(20, Number.isInteger(Number(k)) ? Number(k) : 1));

// Temizlenebilecek sürümler: son `keep` dışındaki, video dosyası hâlâ duran sürümler
function prunable(dir, project, keep = 1) {
  const old = project.versions.slice(0, Math.max(0, project.versions.length - clampKeep(keep)));
  return old.map((v) => ({ v, file: path.join(dir, `video_v${v.n}.mp4`) })).filter((x) => !x.v.pruned && fs.existsSync(x.file)).map((x) => ({ ...x, bytes: fileBytes(x.file) }));
}

// Dosyaları siler ve sürümleri işaretler; project nesnesini değiştirir (çağıran kaydeder)
function pruneProject(dir, project, keep = 1) {
  let freed = 0;
  let count = 0;
  for (const { v, file, bytes } of prunable(dir, project, keep)) {
    fs.rmSync(file, { force: true });
    v.pruned = { at: new Date().toISOString(), bytes };
    freed += bytes;
    count++;
  }
  return { freed, count };
}

module.exports = { dirBytes, prunable, pruneProject, clampKeep };
