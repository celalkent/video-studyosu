// Windows: sunucunun başlattığı her program kendi gizli konsolunu alır (windowsHide).
// Sunucunun konsolu ölürse (terminal kapandı, arka plan görevi durduruldu) o konsolu devralan programlar 0xC0000142 ile açılmadan kapanır.
// Kendi çağrılarımız windowsHide verir ama Remotion tarayıcıyı onsuz açar; bu yüzden ayar en alttan, hepsi için konur.
const { ChildProcess } = require('child_process');
if (process.platform === 'win32') {
  const { spawn } = ChildProcess.prototype;
  ChildProcess.prototype.spawn = function (options) { return spawn.call(this, { ...options, windowsHide: true }); };
}
