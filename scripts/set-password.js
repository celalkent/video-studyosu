// Var olan kullanıcının şifresini değiştirir:  npm run set-password -- kullaniciadi yenisifre
require('dotenv').config();
const { setPassword } = require('../src/users');

const [username, password] = process.argv.slice(2);
if (!username || !password) {
  console.log('Kullanım: npm run set-password -- kullaniciadi yenisifre');
  process.exit(1);
}
try {
  setPassword(username, password);
  console.log(`Şifre değiştirildi: ${username}`);
} catch (e) {
  console.error('Hata:', e.message);
  process.exit(1);
}
