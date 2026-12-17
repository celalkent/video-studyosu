// Yeni kullanıcı ekler:  npm run add-user -- kullaniciadi sifre
require('dotenv').config();
const { addUser } = require('../src/users');

const [username, password] = process.argv.slice(2);
if (!username || !password) {
  console.log('Kullanım: npm run add-user -- kullaniciadi sifre');
  process.exit(1);
}
try {
  addUser(username, password);
  console.log(`Kullanıcı eklendi: ${username}`);
} catch (e) {
  console.error('Hata:', e.message);
  process.exit(1);
}
