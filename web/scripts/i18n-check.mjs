// Çeviri denetimi: tr.json ile en.json aynı anahtarlara sahip mi, kodda t('...') ile kullanılan her anahtar
// iki dosyada da var mı? Vite derlemesinde (web/vite.config.mjs) uyarı olarak, testte (tests/i18n.test.js) hata
// olarak çalışır. Dinamik anahtarlar (t(`stage.${x}`)) burada denetlenemez; onları tests/i18n.test.js tek tek dener.
//   node web/scripts/i18n-check.mjs   -> raporu yazar, eksik varsa çıkış kodu 1
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const SRC = path.resolve(here, '..', 'src');

function flatten(obj, prefix = '', out = {}) {
  for (const [k, v] of Object.entries(obj)) {
    const key = prefix ? `${prefix}.${k}` : k;
    if (v && typeof v === 'object') flatten(v, key, out);
    else out[key] = v;
  }
  return out;
}

function sourceFiles(dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) sourceFiles(p, out);
    else if (/\.(jsx?|tsx?)$/.test(e.name)) out.push(p);
  }
  return out;
}

export function checkI18n(src = SRC) {
  const tr = flatten(JSON.parse(fs.readFileSync(path.join(src, 'i18n', 'tr.json'), 'utf8')));
  const en = flatten(JSON.parse(fs.readFileSync(path.join(src, 'i18n', 'en.json'), 'utf8')));
  const used = new Map(); // key -> first file
  const re = /\bt\(\s*(['"])([a-zA-Z0-9_.-]+)\1/g;
  for (const f of sourceFiles(src)) {
    const text = fs.readFileSync(f, 'utf8');
    for (const m of text.matchAll(re)) if (!used.has(m[2])) used.set(m[2], path.relative(src, f));
  }
  const missingInEn = Object.keys(tr).filter((k) => !(k in en));
  const missingInTr = Object.keys(en).filter((k) => !(k in tr));
  const undefinedKeys = [...used].filter(([k]) => !(k in tr) || !(k in en)).map(([k, f]) => `${k} (${f})`);
  const emptyValues = [...Object.entries(tr), ...Object.entries(en)].filter(([, v]) => typeof v !== 'string' || !v.trim()).map(([k]) => k);
  return { keys: Object.keys(tr).length, used: used.size, missingInEn, missingInTr, undefinedKeys, emptyValues,
    total: missingInEn.length + missingInTr.length + undefinedKeys.length + emptyValues.length };
}

export function formatReport(r) {
  const lines = [`[i18n] ${r.keys} anahtar, kodda ${r.used} farklı anahtar kullanılıyor; eksik: ${r.total}`];
  if (r.missingInEn.length) lines.push(`  en.json'da eksik: ${r.missingInEn.join(', ')}`);
  if (r.missingInTr.length) lines.push(`  tr.json'da eksik: ${r.missingInTr.join(', ')}`);
  if (r.undefinedKeys.length) lines.push(`  kodda kullanılıp tanımlanmamış: ${r.undefinedKeys.join(', ')}`);
  if (r.emptyValues.length) lines.push(`  boş değer: ${r.emptyValues.join(', ')}`);
  return lines.join('\n');
}

// Vite eklentisi: derlemede (ve dev sunucusu açılışında) eksik anahtarları uyarı olarak yazar.
export function i18nCheckPlugin() {
  return {
    name: 'i18n-check',
    buildStart() {
      const r = checkI18n();
      if (r.total) this.warn(formatReport(r));
      else console.log(`[i18n] ${r.keys} anahtar, TR/EN eksiksiz`);
    },
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const r = checkI18n();
  console.log(formatReport(r));
  process.exit(r.total ? 1 : 0);
}
