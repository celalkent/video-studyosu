// Program güncellemesi (/api/guncelleme): yeni sürüm var mı diye surum.json'a bakar, istenince kurulum dosyasını indirip başlatır.
// Kurulumu VideoStudyosuKur.bat yapar; o çalışırken panel kapalı olmalıdır, bu yüzden sunucu kendini kapatır.
// Yalnız VideoStudyosuKur.bat ile kurulmuş klasör güncellenir; git deposuna ve elle kuruluma dokunulmaz.
const fs = require('fs'), os = require('os'), path = require('path'), { spawn } = require('child_process'), dotenv = require('dotenv');
const { isAdmin } = require('./settingsRoutes');

const ROOT = path.join(__dirname, '..'), KAPAT = 75; // Baslat.bat bu kodu görünce penceresini sessizce kapatır
const SURUM = 'https://raw.githubusercontent.com/celalkent/video-studyosu/main/surum.json', KUR = 'https://celalkent.github.io/video-studyosu/VideoStudyosuKur.bat';
const TAZE_MS = 6 * 3600_000, NO = /^\d{1,4}\.\d{1,4}\.\d{1,4}$/;

const buyuk = (a, b) => { const A = a.split('.').map(Number), B = b.split('.').map(Number); for (let i = 0; i < 3; i++) if (A[i] !== B[i]) return A[i] > B[i]; return false; };
function temiz(o) {
  if (!NO.test(o?.surum)) throw new Error('surum.json geçersiz');
  const list = (x) => (Array.isArray(x) ? x.filter((s) => typeof s === 'string').slice(0, 12).map((s) => s.slice(0, 300)) : []);
  return { surum: o.surum, yenilikler: { tr: list(o.yenilikler?.tr), en: list(o.yenilikler?.en) } };
}
// Kurulum bu sunucunun .env ayarlarını miras almasın: yeni sürüm .env'i kendisi okur, eski değer onu ezmesin
function ortam(root, env = process.env) {
  const e = { ...env }; try { for (const k of Object.keys(dotenv.parse(fs.readFileSync(path.join(root, '.env'), 'utf8')))) delete e[k]; } catch { /* .env yok */ }
  return { ...e, VS_KLASOR: root, VS_GUNCELLE: '1' };
}
function baslat(bat, root) {
  // Saat yanındaki programla açıldıysak (VS_TEPSI_KUR) kurulum onun penceresinde ilerler, siyah pencere açılmaz
  const exe = path.join(root, 'VideoStudyosu.exe'), pen = path.join(path.dirname(bat), 'VideoStudyosu-Kurulum.exe');
  if (process.env.VS_TEPSI_KUR && fs.existsSync(exe)) try {
    fs.copyFileSync(exe, pen); // çalışan programın kendisi güncelleneceği için kopyası kullanılır
    spawn('cmd.exe', ['/d', '/s', '/c', `"start "" "${pen}" --kur "${bat}""`], { cwd: os.tmpdir(), env: ortam(root), detached: true, stdio: 'ignore', windowsHide: true, windowsVerbatimArguments: true }).unref(); return;
  } catch (e) { console.warn(`[güncelleme] pencere açılamadı: ${e.message}`); }
  spawn('cmd.exe', ['/d', '/s', '/c', `"start "Video Studyosu" cmd /c ""${bat}"""`], { cwd: os.tmpdir(), env: ortam(root), detached: true, stdio: 'ignore', windowsHide: true, windowsVerbatimArguments: true }).unref();
}

function registerUpdateRoutes(app, { root = ROOT, fetchImpl = (...a) => fetch(...a), start = baslat, exit = () => process.exit(KAPAT), now = Date.now } = {}) {
  const simdiki = temiz(JSON.parse(fs.readFileSync(path.join(root, 'surum.json'), 'utf8'))).surum, err = (res, status, error) => res.status(status).json({ error });
  const olur = () => process.platform === 'win32' && !fs.existsSync(path.join(root, '.git')) && fs.existsSync(path.join(root, 'araclar', 'node', 'node.exe'));
  let son = null, basladi = false; // son: { at, surum, yenilikler }
  async function bak(zorla) {
    if (!zorla && son && now() - son.at < TAZE_MS) return son;
    const r = await fetchImpl(SURUM, { signal: AbortSignal.timeout(8000), cache: 'no-store' }); if (!r.ok) throw new Error(`surum.json: HTTP ${r.status}`);
    return (son = { at: now(), ...temiz(await r.json()) });
  }
  const view = (req, s) => ({ surum: simdiki, olur: olur(), yonetici: isAdmin(req.session.user), yeni: s && buyuk(s.surum, simdiki) ? { surum: s.surum, yenilikler: s.yenilikler } : null });

  app.get('/api/guncelleme', async (req, res) => {
    try { res.json(view(req, await bak(req.query.denetle === '1'))); } catch (e) { console.warn(`[güncelleme] denetlenemedi: ${e.message}`); res.json({ ...view(req, son), ulasilamadi: true }); }
  });
  app.post('/api/guncelleme', async (req, res) => {
    if (!isAdmin(req.session.user)) return err(res, 403, 'Programı yalnızca yönetici güncelleyebilir.');
    if (!olur()) return err(res, 400, 'Bu kurulum panelden güncellenemez.');
    if (basladi) return err(res, 409, 'Güncelleme zaten başladı.');
    if ((app.locals.isler || []).some((is) => is())) return err(res, 409, 'Şu anda bir video ya da indirme sürüyor. Bitince güncelleyin.');
    basladi = true;
    try {
      if (!view(req, await bak(true)).yeni) { basladi = false; return err(res, 409, 'Program zaten güncel.'); }
      const r = await fetchImpl(KUR, { signal: AbortSignal.timeout(30_000), cache: 'no-store' }), b = r.ok && Buffer.from(await r.arrayBuffer());
      if (!b || b.subarray(0, 9).toString() !== '@echo off') throw new Error(`kurulum dosyası: HTTP ${r.status}`);
      const bat = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'video-studyosu-')), 'VideoStudyosuKur.bat'); fs.writeFileSync(bat, b);
      if ((app.locals.isler || []).some((is) => is())) { basladi = false; return err(res, 409, 'Şu anda bir video ya da indirme sürüyor. Bitince güncelleyin.'); }
      start(bat, root); console.log('[güncelleme] başladı, panel kapanıyor'); res.on('finish', () => setTimeout(exit, 500)); res.status(202).json({ ok: true });
    } catch (e) { basladi = false; console.warn(`[güncelleme] başlatılamadı: ${e.message}`); err(res, 502, 'Yeni sürüm indirilemedi. İnternet bağlantınızı kontrol edip yeniden deneyin.'); }
  });
}
module.exports = { registerUpdateRoutes, buyuk, ortam };
