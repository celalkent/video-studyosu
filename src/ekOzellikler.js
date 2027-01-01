// Ek Özellikler (/api/ozellikler): Claude, konuşma tanıma, görüntü üretimi ve ElevenLabs panelden kurulur; EkOzellikler.bat'ın yerini alır.
// Kurulumları scripts/setup-*.js yapar; burada gizli çalıştırılır, ilerlemesi sayfaya taşınır. Aynı anda tek iş sürer.
const fs = require('fs'), os = require('os'), path = require('path'), { spawn, execFile } = require('child_process');
const { isAdmin } = require('./settingsRoutes'), { updateEnv, maskSecret } = require('./envFile'), { findWhisper } = require('./transcribe'), motion = require('./witnessMotion'), { claudeYenile } = require('./script');

const ROOT = path.join(__dirname, '..'), GB = 1e9, BOS_PAY = 8 * GB, KART_MB = 5500; // BOS_PAY: arşivler açılırken gereken ek yer
const KUR_CLAUDE = 'https://claude.ai/install.cmd', ELEVEN = 'https://api.elevenlabs.io/v1/voices';
const BETIK = { konusma: 'setup-whisper.js', goruntu: 'setup-resim.js' };

const calistir = (exe, args, timeout = 20_000) => new Promise((r) => { execFile(exe, args, { timeout, windowsHide: true, encoding: 'utf8' }, (e, out) => r({ ok: !e, out: out || '' })); });
function claudeYolu() {
  const f = process.env.CLAUDE_CODE_BIN || path.join(os.homedir(), '.local', 'bin', process.platform === 'win32' ? 'claude.exe' : 'claude'); if (fs.existsSync(f)) return f;
  for (const d of (process.env.PATH || '').split(path.delimiter)) { const p = d && path.join(d, path.basename(f)); if (p && fs.existsSync(p)) return p; }
  return null;
}
async function ekranKarti() {
  const r = await calistir('nvidia-smi', ['--query-gpu=name,memory.total', '--format=csv,noheader,nounits']); if (!r.ok) return null;
  return r.out.trim().split(/\r?\n/).map((s) => { const i = s.lastIndexOf(','); return { ad: s.slice(0, i).trim(), mb: Number(s.slice(i + 1)) }; }).filter((k) => k.mb > 0).sort((a, b) => b.mb - a.mb)[0] || null;
}
const yarimMi = (root, ...dirs) => dirs.some((d) => { try { return fs.readdirSync(path.join(root, d)).some((f) => f.endsWith('.part')); } catch { return false; } });
function agaciKapat(c) { if (!c || c.exitCode !== null) return; if (process.platform === 'win32') spawn('taskkill', ['/PID', String(c.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' }).on('error', () => c.kill()); else c.kill(); }

function registerExtrasRoutes(app, { root = ROOT, start = spawn, fetchImpl = (...a) => fetch(...a), kart = ekranKarti, claude = claudeYolu, calis = calistir, hazir = { konusma: () => { const w = findWhisper(); return !!(w.bin && w.model); }, goruntu: () => motion.status().hazir }, bosYer = () => { const s = fs.statfsSync(root); return s.bavail * s.bsize; }, envFile } = {}) {
  let is = null, cocuk = null, kartSonuc, hesap = null; // is: { tur, durum: suruyor|bitti|hata|durdu, adim, n, toplam, kalan, baglanti, hata }
  const err = (res, status, error) => res.status(status).json({ error });
  const suruyor = () => is?.durum === 'suruyor';
  (app.locals.isler ||= []).push(suruyor);
  const bagliMi = async (taze) => {
    const exe = claude(); if (!exe) return false; if (!taze && hesap && Date.now() - hesap.at < 60_000) return hesap.bagli;
    const r = await calis(exe, ['auth', 'status']); let bagli = false; try { bagli = JSON.parse(r.out).loggedIn === true; } catch { /* eski sürüm ya da yanıt yok */ }
    hesap = { at: Date.now(), bagli }; return bagli;
  };
  async function gorunum(req) {
    if (kartSonuc === undefined) kartSonuc = await kart();
    return {
      yonetici: isAdmin(req.session.user), windows: process.platform === 'win32',
      claude: { hazir: await bagliMi(), kurulu: !!claude() },
      konusma: { hazir: hazir.konusma(), yarim: yarimMi(root, 'tools/whisper-bin', 'models/whisper') },
      goruntu: { hazir: hazir.goruntu(), yarim: yarimMi(root, 'tools/sd-bin', 'models/resim'), kart: kartSonuc, uygun: !!kartSonuc && kartSonuc.mb >= KART_MB, bos: bosYer() },
      elevenlabs: { hazir: !!process.env.ELEVENLABS_API_KEY, ipucu: maskSecret(process.env.ELEVENLABS_API_KEY) },
      is,
    };
  }

  // Programı gizli çalıştırır; satirla: çıktının her parçası, mesaj: indirme ilerlemesi (IPC)
  const yurut = (exe, args, { parca = () => {}, mesaj, stdin = 'ignore' } = {}) => new Promise((ok, no) => {
    let son = ''; const c = (cocuk = start(exe, args, { cwd: root, windowsHide: true, stdio: [stdin, 'pipe', 'pipe', ...(mesaj ? ['ipc'] : [])] }));
    c.stdout.setEncoding('utf8').on('data', parca); c.stderr.setEncoding('utf8').on('data', (d) => { son = (son + d).slice(-2000); parca(d); }); if (mesaj) c.on('message', mesaj);
    c.on('error', no); c.on('close', (kod) => (kod === 0 ? ok() : no(new Error(son.trim().split(/\r?\n/).pop()?.replace(/^Kurulum başarısız: /, '') || `Kurulum tamamlanamadı (kod ${kod}).`))));
  });
  async function baslat(tur, yap) {
    const bu = (is = { tur, durum: 'suruyor', adim: '', n: 0, toplam: 0, kalan: null, baglanti: null, hata: '', bas: Date.now() });
    console.log(`[ek özellik] ${tur}: başladı`);
    try { await yap(bu); if (bu.durum === 'suruyor') bu.durum = 'bitti'; } catch (e) { if (bu.durum === 'suruyor') { bu.durum = 'hata'; bu.hata = e.message; } }
    bu.baglanti = null; cocuk = null; console.log(`[ek özellik] ${tur}: ${bu.durum}${bu.hata ? ` (${bu.hata})` : ''}`);
  }

  const indirme = (tur) => async (bu) => {
    const olcum = [];
    await yurut(process.execPath, [path.join(root, 'scripts', BETIK[tur])], { mesaj: (m) => {
      if (!m || typeof m.toplam !== 'number') return; Object.assign(bu, { adim: String(m.adim || ''), n: m.n, toplam: m.toplam });
      const t = Date.now(); olcum.push([t, m.n]); while (olcum.length > 2 && t - olcum[0][0] > 30_000) olcum.shift();
      const sn = (t - olcum[0][0]) / 1000, hiz = sn > 4 ? (m.n - olcum[0][1]) / sn : 0; bu.kalan = hiz > 0 ? Math.round((m.toplam - m.n) / hiz) : null;
    } });
    if (!hazir[tur]()) throw new Error('İndirme bitti ama program bulunamadı. Yeniden deneyin.');
  };
  async function claudeBagla(bu) {
    if (!claude()) {
      bu.adim = 'kur'; const r = await fetchImpl(KUR_CLAUDE, { signal: AbortSignal.timeout(60_000) }), b = r.ok && await r.text(); if (!b || /^\s*</.test(b)) throw new Error(`Claude indirilemedi (HTTP ${r.status}).`);
      const d = fs.mkdtempSync(path.join(os.tmpdir(), 'claude-kur-')), f = path.join(d, 'kur.cmd');
      try { fs.writeFileSync(f, b); if (bu.durum !== 'suruyor') return; await yurut('cmd.exe', ['/d', '/c', f]); } finally { fs.rmSync(d, { recursive: true, force: true }); }
      if (!claude()) throw new Error('Claude kuruldu ama bulunamadı. Programı kapatıp açın, sonra yeniden deneyin.');
    }
    const dir = path.dirname(claude()); if (!(process.env.PATH || '').split(path.delimiter).includes(dir)) process.env.PATH = `${process.env.PATH}${path.delimiter}${dir}`; // senarist `claude` komutunu PATH'te arar
    if (bu.durum !== 'suruyor') return;
    if (!(await bagliMi(true))) {
      bu.adim = 'giris'; let hepsi = '';
      await yurut(claude(), ['auth', 'login'], { stdin: 'pipe', parca: (d) => { hepsi = (hepsi + d).slice(-8000); bu.baglanti = /https:\/\/[^\s]*oauth[^\s]*(?=\s)/.exec(hepsi)?.[0] || bu.baglanti; if (/full code|invalid code/i.test(d)) bu.hata = 'kod'; } });
      bu.hata = ''; if (!(await bagliMi(true))) throw new Error('Giriş tamamlanmadı. Yeniden deneyin.');
    }
    claudeYenile();
  }

  const yetki = (req, res, next) => (isAdmin(req.session.user) ? next() : err(res, 403, 'Ek özellikleri yalnızca yönetici kurabilir.'));
  app.get('/api/ozellikler', async (req, res) => res.json(await gorunum(req)));
  app.put('/api/ozellikler/elevenlabs', yetki, async (req, res) => {
    const k = String(req.body?.anahtar ?? '').trim();
    if (k && !/^[\x21-\x7e]{20,200}$/.test(k)) return err(res, 400, 'Bu bir anahtara benzemiyor. ElevenLabs sayfasından kopyalayıp yeniden deneyin.');
    if (k) try { const r = await fetchImpl(ELEVEN, { headers: { 'xi-api-key': k }, signal: AbortSignal.timeout(15_000) }); if (r.status === 401 && /invalid_api_key/.test(await r.text())) return err(res, 400, 'ElevenLabs bu anahtarı tanımadı. Yeniden kopyalayıp deneyin.'); } catch { /* ağ yoksa anahtar yine kaydedilir */ }
    try { updateEnv({ ELEVENLABS_API_KEY: k }, envFile ? { file: envFile } : undefined); } catch { return err(res, 500, '.env dosyası güncellenemedi. Dosya başka bir programda açık ya da salt okunur olabilir.'); }
    res.json(await gorunum(req));
  });
  app.post('/api/ozellikler/kod', yetki, (req, res) => {
    const kod = String(req.body?.kod ?? '').trim(); if (!suruyor() || is.adim !== 'giris' || !cocuk?.stdin?.writable) return err(res, 409, 'Şu anda kod beklenmiyor.'); if (!/^[\x21-\x7e]{10,2000}$/.test(kod)) return err(res, 400, 'Kod eksik görünüyor. Sayfadaki kodun tamamını kopyalayın.');
    is.hata = ''; cocuk.stdin.write(`${kod}\n`); res.json({ ok: true });
  });
  app.post('/api/ozellikler/:tur', yetki, async (req, res) => {
    const { tur } = req.params; if (tur !== 'claude' && !BETIK[tur]) return err(res, 404, 'Böyle bir özellik yok.'); if (suruyor()) return err(res, 409, 'Başka bir kurulum sürüyor. Bitince deneyin.');
    if (tur === 'goruntu') {
      const g = (await gorunum(req)).goruntu, { BOYUT } = require('../scripts/setup-resim'); if (suruyor()) return err(res, 409, 'Başka bir kurulum sürüyor. Bitince deneyin.');
      if (process.platform !== 'win32' || !g.uygun) return err(res, 400, 'Bu özellik en az 6 GB bellekli NVIDIA ekran kartı ister; bu bilgisayarda bulunamadı.');
      const gerek = BOYUT - inen(root) + BOS_PAY; if (g.bos < gerek) return err(res, 400, `Diskte yer yetmiyor: ${Math.ceil(gerek / GB)} GB gerekiyor, ${Math.floor(g.bos / GB)} GB boş.`);
    }
    baslat(tur, tur === 'claude' ? claudeBagla : indirme(tur)); res.status(202).json(await gorunum(req));
  });
  app.delete('/api/ozellikler/is', yetki, async (req, res) => { if (suruyor()) { is.durum = 'durdu'; agaciKapat(cocuk); } else is = null; res.json(await gorunum(req)); });
}
// Görüntü modellerinin diske inmiş kısmı (yarım dosyalar dahil)
const inen = (root) => require('../scripts/setup-resim').FILES.reduce((s, [f]) => { for (const x of [f, `${f}.part`]) try { return s + fs.statSync(path.join(root, x)).size; } catch { /* yok */ } return s; }, 0);
module.exports = { registerExtrasRoutes };
