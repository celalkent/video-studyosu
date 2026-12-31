// Baslat.bat yardımcısı: panel yanıt verince tarayıcıda açar.
//   --acik-mi: yalnız bakar; panel açıksa 0, değilse 1 ile çıkar
require('dotenv').config({ path: require('path').join(__dirname, '..', '.env'), quiet: true });
const { spawn } = require('child_process');

const url = `http://localhost:${Number(process.env.PORT) || 3100}/`;
// Aynı portta başka bir program olabilir: panel /api/settings/ai adresine JSON yanıt verir (girişsiz 401)
const isOpen = async () => {
  try {
    const r = await fetch(`${url}api/settings/ai`, { signal: AbortSignal.timeout(2000) });
    return /json/.test(r.headers.get('content-type') || '');
  } catch { return false; }
};

(async () => {
  if (process.argv.includes('--acik-mi')) process.exit((await isOpen()) ? 0 : 1);
  for (let i = 0; i < 120; i++) {
    if (await isOpen()) {
      spawn('cmd', ['/c', 'start', '', url], { stdio: 'ignore', detached: true, windowsHide: true }).unref();
      return;
    }
    await new Promise((r) => setTimeout(r, 1000));
  }
})();
