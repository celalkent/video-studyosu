// .env dosyasını yorumları, boş satırları ve sırayı koruyarak günceller.
// Var olan anahtarın satırı yerinde değiştirilir; olmayan anahtar dosyanın sonuna eklenir.
// Yazılan değerler aynı anda process.env'e de uygulanır (sunucuyu yeniden başlatmaya gerek kalmaz).
const fs = require('fs');
const path = require('path');

const ENV_FILE = () => process.env.ENV_FILE || path.join(__dirname, '..', '.env');
const KEY_RE = /^[A-Z][A-Z0-9_]*$/;

// Değer tek satır olmalı. Boşluk, # veya tırnak içeriyorsa tırnakla yazılır
// (dotenv tek tırnağı olduğu gibi okur; çift tırnakta yalnızca \n çözülür).
function formatValue(value) {
  const v = String(value ?? '');
  if (/[\r\n]/.test(v)) throw new Error('Değer birden fazla satır içeremez.');
  if (v === '' || /^[^\s#"'`\\]+$/.test(v)) return v;
  if (!v.includes("'")) return `'${v}'`;
  if (!v.includes('"') && !v.includes('\\n')) return `"${v}"`;
  throw new Error('Değer hem tek hem çift tırnak içeremez.');
}

function updateEnv(changes, { file = ENV_FILE(), env = process.env } = {}) {
  const entries = Object.entries(changes);
  for (const [k] of entries) if (!KEY_RE.test(k)) throw new Error(`Geçersiz ayar adı: ${k}`);
  let text = '';
  try { text = fs.readFileSync(file, 'utf8'); } catch (e) { if (e.code !== 'ENOENT') throw e; }
  const eol = text.includes('\r\n') ? '\r\n' : '\n';
  const lines = text === '' ? [] : text.split(/\r?\n/);
  if (lines.length && lines[lines.length - 1] === '') lines.pop();
  for (const [key, value] of entries) {
    const line = `${key}=${formatValue(value)}`;
    const re = new RegExp(`^\\s*(?:export\\s+)?${key}\\s*=`);
    const idx = lines.findIndex((l) => re.test(l));
    if (idx >= 0) lines[idx] = line;
    else lines.push(line);
  }
  const tmp = `${file}.tmp-${process.pid}`;
  fs.writeFileSync(tmp, lines.join(eol) + eol, 'utf8');
  fs.renameSync(tmp, file);
  for (const [key, value] of entries) env[key] = String(value ?? '');
}

// Anahtarı ekranda göstermek için: yalnızca son 4 karakter.
function maskSecret(v) {
  const s = String(v || '');
  if (!s) return '';
  return s.length <= 8 ? '••••' : `••••${s.slice(-4)}`;
}

module.exports = { updateEnv, maskSecret, formatValue };
