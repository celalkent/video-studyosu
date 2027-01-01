// Büyük dosya indirme (setup-whisper.js, setup-resim.js): kopunca kaldığı yerden sürer, özeti denetler, olmuyorsa nedenini düz Türkçe yazar.
const fs = require('fs'), net = require('net'), path = require('path'), crypto = require('crypto'), { spawnSync } = require('child_process'), { Readable } = require('stream'), { pipeline } = require('stream/promises');

net.setDefaultAutoSelectFamilyAttemptTimeout(2000); // Node her adrese 0,25 sn tanır; yavaş bağlantıda bu yetmez ve "fetch failed" olur
const DENEME = 30, ARA_MS = 4000, SESSIZ_MS = 60_000;

const kod = (e) => e?.cause?.code || e?.cause?.errors?.[0]?.code || e?.code || '';
function neden(e, url) {
  const site = new URL(url).hostname, k = kod(e);
  if (e?.http) return `${site} sitesi indirmeyi vermedi (HTTP ${e.http}). Biraz sonra yeniden deneyin.`;
  if (['ENOSPC'].includes(k)) return 'Diskte yer kalmadı. Yer açıp yeniden deneyin.';
  if (['EPERM', 'EACCES', 'EBUSY'].includes(k)) return 'Dosya yazılamadı. Virüs programı engelliyor olabilir.';
  if (/CERT|SSL|SELF_SIGNED|ISSUER/.test(k)) return `${site} ile güvenli bağlantı kurulamadı (${k}). Virüs programı ya da iş yeri ağı araya giriyor olabilir; başka bir ağla deneyin.`;
  return `${site} sitesine bağlanılamadı${k ? ` (${k})` : ''}. Tarayıcıda https://${site} açılıyor mu bakın; açılmıyorsa telefonun internetiyle ya da başka bir ağla deneyin.`;
}
const sha = async (f) => { const h = crypto.createHash('sha256'); for await (const d of fs.createReadStream(f)) h.update(d); return h.digest('hex'); };
const boy = (f) => { try { return fs.statSync(f).size; } catch { return 0; } };

// Bir deneme: eldeki kısmın devamını ister. 60 sn hiç veri gelmezse kopmuş sayılır.
async function parca(url, part, { sessizMs, ilerle }) {
  const have = boy(part), ac = new AbortController(); let t; const kur = () => { clearTimeout(t); t = setTimeout(() => ac.abort(Object.assign(new Error('yanıt kesildi'), { code: 'ETIMEDOUT' })), sessizMs); }; kur();
  try {
    const r = await fetch(url, { signal: ac.signal, headers: { 'User-Agent': 'video-tool/1.0', ...(have ? { Range: `bytes=${have}-` } : {}) } });
    if (r.status === 416) return; // dosya zaten tamam; özet denetimi karar verir
    if (!r.ok) throw Object.assign(new Error(`HTTP ${r.status}`), { http: r.status });
    const devam = have && r.status === 206; let n = devam ? have : 0; const toplam = n + Number(r.headers.get('content-length') || 0);
    await pipeline(Readable.fromWeb(r.body), async function* (src) { for await (const c of src) { kur(); n += c.length; ilerle(n, toplam); yield c; } }, fs.createWriteStream(part, { flags: devam ? 'a' : 'w' }));
  } finally { clearTimeout(t); }
}
// Windows'un kendi indiricisi: ağ ayarlarını Node'dan farklı kullanır, biri bağlanamazken öteki bağlanabilir
function curl(url, part) {
  const exe = path.join(process.env.SystemRoot || 'C:/Windows', 'System32', 'curl.exe');
  return process.platform === 'win32' && fs.existsSync(exe) && spawnSync(exe, ['-fL', '-#', '-C', '-', '--connect-timeout', '30', '--speed-time', '60', '--speed-limit', '1', '-o', part, url], { stdio: ['ignore', 'inherit', 'inherit'] }).status === 0;
}

async function indir(url, out, sha256, { deneme = DENEME, araMs = ARA_MS, sessizMs = SESSIZ_MS, yedek = curl, log = console.log, rapor = () => {} } = {}) {
  const part = `${out}.part`; let son = 0, sonRapor = 0; fs.mkdirSync(path.dirname(out), { recursive: true });
  const ilerle = (n, toplam) => { if (Date.now() - sonRapor > 700) { sonRapor = Date.now(); rapor(n, 'iniyor'); } if (toplam < 20e6 || Date.now() - son < 5000) return; son = Date.now(); log(`  %${Math.floor((n / toplam) * 100)} (${(n / 1e6).toFixed(0)} / ${(toplam / 1e6).toFixed(0)} MB)`); };
  for (let i = 0, bos = 0; ; i++) {
    const once = boy(part);
    try { await parca(url, part, { sessizMs, ilerle }); break; } catch (e) {
      bos = boy(part) > once ? 0 : bos + 1; // ilerleyen indirme vazgeçmeye yaklaşmaz
      if (['ENOSPC', 'EPERM', 'EACCES'].includes(kod(e)) || [401, 403, 404, 410].includes(e.http)) throw new Error(neden(e, url));
      if (bos === 3 && yedek(url, part)) break;
      if (bos >= deneme) throw new Error(neden(e, url));
      log(`  bağlantı koptu (${kod(e) || e.message}), yeniden deneniyor`); await new Promise((r) => setTimeout(r, araMs));
    }
  }
  rapor(boy(part), 'denetleniyor');
  if (await sha(part) !== sha256) { fs.rmSync(part, { force: true }); throw new Error(`${path.basename(out)}: inen dosya bozuk çıktı, silindi. Yeniden deneyin.`); }
  fs.renameSync(part, out);
}
// Panel bu betikleri gizli çalıştırırken ilerlemeyi alır (src/ekOzellikler.js); panel kapanırsa betik de durur
function bildir(n, toplam, adim) { if (process.send) process.send({ n, toplam, adim }, () => {}); }
if (process.send) process.on('disconnect', () => process.exit(1));
module.exports = { indir, sha, neden, bildir };
