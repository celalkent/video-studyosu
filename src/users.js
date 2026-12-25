// Kullanıcılar data/users.json içinde, bcrypt ile hash'lenmiş şifrelerle tutulur.
const fs = require('fs');
const path = require('path');
const bcrypt = require('bcryptjs');

const FILE = process.env.USERS_FILE || path.join(__dirname, '..', 'data', 'users.json');

function load() {
  try {
    const data = JSON.parse(fs.readFileSync(FILE, 'utf8'));
    return Array.isArray(data.users) ? data.users : [];
  } catch {
    return [];
  }
}

function save(users) {
  fs.mkdirSync(path.dirname(FILE), { recursive: true });
  fs.writeFileSync(FILE, JSON.stringify({ users }, null, 2), 'utf8');
}

// Kısıtlı kullanıcıya verilebilecek bölümler: hem paneldeki sayfa adı hem /api/<bölüm> uçları.
const AREAS = ['brand'];

// areas verilirse kullanıcı yalnızca o bölümleri görür ve kullanır; verilmezse her yer açıktır.
function addUser(username, password, areas = []) {
  username = String(username || '').trim();
  if (!/^[\w.-]{3,32}$/.test(username)) throw new Error('Kullanıcı adı 3-32 karakter olmalı (harf, rakam, . _ -).');
  if (!password || String(password).length < 8) throw new Error('Şifre en az 8 karakter olmalı.');
  const unknown = areas.find((a) => !AREAS.includes(a));
  if (unknown !== undefined) throw new Error(`Bilinmeyen bölüm: ${unknown} (seçenekler: ${AREAS.join(', ')}).`);
  const users = load();
  if (users.some((u) => u.username.toLowerCase() === username.toLowerCase())) throw new Error('Bu kullanıcı zaten var.');
  users.push({ username, passwordHash: bcrypt.hashSync(String(password), 12), createdAt: new Date().toISOString(), ...(areas.length ? { areas } : {}) });
  save(users);
}

// Var olan kullanıcının şifresini değiştirir.
function setPassword(username, password) {
  if (!password || String(password).length < 8) throw new Error('Şifre en az 8 karakter olmalı.');
  const users = load();
  const user = users.find((u) => u.username.toLowerCase() === String(username || '').trim().toLowerCase());
  if (!user) throw new Error('Böyle bir kullanıcı yok.');
  user.passwordHash = bcrypt.hashSync(String(password), 12);
  save(users);
}

// Oturumdaki kullanıcının güncel kaydı: areas null ise kısıt yok. ekler: yalnız bu hesaba açılan ek özellikler
// (ör. 'marka-konu': Marka Stüdyosu'nda konu ve özellik sekmesi). Hesap silinmişse null döner.
function access(username) {
  const user = load().find((u) => u.username === username);
  return user ? { areas: user.areas || null, ekler: user.ekler || [] } : null;
}

// İlk kullanıcı ADMIN_USER / ADMIN_PASSWORD ortam değişkenlerinden oluşturulur.
function ensureAdmin() {
  if (load().length > 0) return 'exists';
  const u = process.env.ADMIN_USER;
  const p = process.env.ADMIN_PASSWORD;
  if (!u || !p) return 'missing';
  addUser(u, p);
  return 'created';
}

// Kullanıcı yoksa da sabit süreli karşılaştırma yaparak kullanıcı adı tahminini zorlaştırır.
const DUMMY_HASH = bcrypt.hashSync('dummy-password-for-timing', 12);
async function verify(username, password) {
  const user = load().find((u) => u.username.toLowerCase() === String(username || '').trim().toLowerCase());
  const ok = await bcrypt.compare(String(password || ''), user ? user.passwordHash : DUMMY_HASH);
  return ok && user ? user.username : null;
}

module.exports = { addUser, setPassword, ensureAdmin, verify, access, load };
