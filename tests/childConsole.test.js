// Sunucunun konsolu kapanınca (terminal kapandı, arka plan görevi durduruldu) başlattığı programlar çalışmaya devam etmeli.
// Remotion tarayıcıyı windowsHide olmadan açar: konsol öldüyse Windows onu 0xC0000142 ile hemen kapatır ve video birleştirilemez.
const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), path = require('path'), os = require('os');
const { spawn, execFileSync } = require('child_process');
const ROOT = path.join(__dirname, '..'), wait = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (f, ms = 20_000) => { for (const end = Date.now() + ms; Date.now() < end; await wait(100)) { const x = f(); if (x) return x; } throw new Error('zaman aşımı'); };

test('konsolu ölen sunucudan başlatılan program yine çalışır', { skip: process.platform !== 'win32' }, async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'konsol-')), out = path.join(tmp, 'sonuc.txt'), go = path.join(tmp, 'basla');
  const code = `require(${JSON.stringify(path.join(ROOT, 'src', 'childConsole.js'))}); const fs = require('fs'); const t = setInterval(() => { if (!fs.existsSync(${JSON.stringify(go)})) return; clearInterval(t);
    require('child_process').spawn(process.execPath, ['--version'], { stdio: 'pipe' }).on('exit', (c) => { fs.writeFileSync(${JSON.stringify(out)}, '0x' + (c >>> 0).toString(16)); process.exit(); }); }, 50);`;
  const c = spawn(process.execPath, ['-e', code], { windowsHide: true, stdio: 'ignore' });
  try {
    const ps = (s) => execFileSync('powershell.exe', ['-NoProfile', '-Command', s], { windowsHide: true, encoding: 'utf8' }).trim();
    const con = await until(() => ps(`(Get-CimInstance Win32_Process -Filter "Name='conhost.exe' AND ParentProcessId=${c.pid}").ProcessId`));
    ps(`Stop-Process -Id ${Number(con)} -Force`); await wait(300); assert.strictEqual(c.exitCode, null, 'deneme işlemi konsolsuz yaşamalı');
    fs.writeFileSync(go, ''); assert.strictEqual(await until(() => fs.existsSync(out) && fs.readFileSync(out, 'utf8')), '0x0');
  } finally { c.kill(); fs.rmSync(tmp, { recursive: true, force: true }); }
});

test('sunucu bu ayarı her şeyden önce yükler', () => {
  assert.match(fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8').split('\n')[0], /require\('\.\/src\/childConsole'\)/);
});
