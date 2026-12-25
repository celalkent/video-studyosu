// Yeni kullanıcı ekler:  npm run add-user -- kullaniciadi sifre [bölümler]
// Bölüm verilirse (ör. brand) kullanıcı panelde yalnızca o bölümü görür; birden çoksa virgülle ayrılır.
require('dotenv').config();
const { addUser } = require('../src/users');

const [username, password, areas] = process.argv.slice(2);
if (!username || !password) {
  console.log('Kullanım: npm run add-user -- kullaniciadi sifre [brand]');
  process.exit(1);
}
try {
  addUser(username, password, areas ? areas.split(',') : []);
  console.log(`Kullanıcı eklendi: ${username}${areas ? ` (yalnızca: ${areas})` : ''}`);
} catch (e) {
  console.error('Hata:', e.message);
  process.exit(1);
}
