// VideoStudyosuKur.bat'ın son adımı: .env dosyasını hazırlar. Dolu satırlara dokunmaz, yalnız eksikleri tamamlar.
//   node scripts/ilk-ayar.js               ilk kurulum / güncelleme
//   node scripts/ilk-ayar.js --elevenlabs  ElevenLabs anahtarını sorup kaydeder (EkOzellikler.bat)
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const dotenv = require('dotenv');
const { updateEnv } = require('../src/envFile');

const ROOT = path.join(__dirname, '..');
const LETTERS = 'abcdefghjkmnpqrstuvwxyz23456789'; // 0/o, 1/l/i karışmasın
const password = () => Array.from({ length: 3 }, () => Array.from({ length: 4 }, () => LETTERS[crypto.randomInt(LETTERS.length)]).join('')).join('-');

function hasUsers(root) {
  try { return JSON.parse(fs.readFileSync(path.join(root, 'data', 'users.json'), 'utf8')).users.length > 0; } catch { return false; }
}

// Döner: { created: yeni giriş bilgisi üretildi mi, changed: yazılan ayar adları }
function prepare(root = ROOT) {
  const file = path.join(root, '.env');
  if (!fs.existsSync(file)) fs.copyFileSync(path.join(root, '.env.example'), file);
  const now = dotenv.parse(fs.readFileSync(file, 'utf8'));
  const changes = {};
  const fill = (key, value) => { if (!now[key]) changes[key] = value; };

  fill('SESSION_SECRET', crypto.randomBytes(48).toString('hex'));
  fill('HOST', '127.0.0.1'); // panel yalnız bu bilgisayardan açılır; Windows güvenlik duvarı da sormaz
  const python = path.join(root, 'araclar', 'python', 'python.exe');
  if (fs.existsSync(python)) { fill('PYTHON_PATH', python); fill('SFX_PYTHON', python); }

  const created = !hasUsers(root) && !now.ADMIN_PASSWORD;
  if (created) { fill('ADMIN_USER', 'admin'); changes.ADMIN_PASSWORD = password(); }
  if (Object.keys(changes).length) updateEnv(changes, { file, env: {} });

  if (created) {
    const port = now.PORT || 3100;
    const text = ['Video Stüdyosu giriş bilgileri', '', `  Adres          http://localhost:${port}`, `  Kullanıcı adı  ${now.ADMIN_USER || changes.ADMIN_USER}`, `  Şifre          ${changes.ADMIN_PASSWORD}`, '', `Bu bilgiler şu dosyada da durur: ${path.join(root, 'Giris-Bilgileri.txt')}`, ''];
    fs.writeFileSync(path.join(root, 'Giris-Bilgileri.txt'), text.join('\r\n'), 'utf8');
  }
  return { created, changed: Object.keys(changes) };
}

async function askElevenLabs() {
  const rl = require('readline/promises').createInterface({ input: process.stdin, output: process.stdout });
  const key = (await rl.question('   Anahtarı yapıştırıp Enter\'a basın (sağ tık yapıştırır): ')).trim();
  rl.close();
  if (!/^[\x21-\x7e]{20,200}$/.test(key)) throw new Error('Bu bir anahtara benzemiyor. ElevenLabs sayfasından kopyalayıp yeniden deneyin.');
  updateEnv({ ELEVENLABS_API_KEY: key }, { file: path.join(ROOT, '.env'), env: {} });
  console.log('   Anahtar kaydedildi.');
}

if (require.main === module) {
  Promise.resolve(process.argv.includes('--elevenlabs') ? askElevenLabs() : prepare()).catch((e) => { console.error(`   ${e.message}`); process.exit(1); });
}

module.exports = { prepare };
