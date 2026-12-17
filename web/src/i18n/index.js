// Panel arayüz dili (TR/EN). Metinler tek yerde: ./tr.json ve ./en.json (iç içe anahtarlar, ör. "step.topic").
// Kullanıcının yazdığı konu, üretilen senaryo, seslendirme metni, video başlıkları ve dosya adları çevrilmez.
//   t('nav.home')                    -> metin
//   t(anahtar, { ad }) -> "{ad}" yer tutucuları doldurulur
//   useT()                           -> bileşen dil değişince yeniden çizilir (sayfa yenilenmez)
// Seçim localStorage'da saklanır; ilk açılışta tarayıcı dili tr-* ise Türkçe, değilse İngilizce.
import { create } from 'zustand';
import tr from './tr.json';
import en from './en.json';

export const LANGS = ['tr', 'en'];
const DICTS = { tr, en };
const STORAGE_KEY = 'studio-lang';
const LOCALES = { tr: 'tr-TR', en: 'en-US' };

function initialLang() {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (LANGS.includes(saved)) return saved;
  } catch { /* storage unavailable */ }
  const nav = (typeof navigator !== 'undefined' && (navigator.languages?.[0] || navigator.language)) || '';
  return /^tr(-|$)/i.test(nav) ? 'tr' : 'en';
}

export const useLang = create((set) => ({
  lang: initialLang(),
  setLang: (lang) => {
    if (!LANGS.includes(lang)) return;
    try { localStorage.setItem(STORAGE_KEY, lang); } catch { /* storage unavailable */ }
    document.documentElement.lang = lang;
    set({ lang });
  },
}));
if (typeof document !== 'undefined') document.documentElement.lang = useLang.getState().lang;

const lookup = (dict, key) => key.split('.').reduce((o, k) => (o && typeof o === 'object' ? o[k] : undefined), dict);
const warned = new Set();

/** Çeviri. Eksik anahtar: diğer dile, o da yoksa anahtarın kendisine düşer (geliştirmede bir kez uyarır). */
export function t(key, vars) {
  const lang = useLang.getState().lang;
  let s = lookup(DICTS[lang], key);
  if (typeof s !== 'string') {
    if (import.meta.env?.DEV && !warned.has(`${lang}:${key}`)) { warned.add(`${lang}:${key}`); console.warn(`[i18n] eksik anahtar (${lang}): ${key}`); }
    s = lookup(DICTS[lang === 'tr' ? 'en' : 'tr'], key);
    if (typeof s !== 'string') return key;
  }
  return vars ? s.replace(/\{(\w+)\}/g, (m, k) => (vars[k] ?? m)) : s;
}
/** Anahtar var mı (sunucu hata kodları için) */
export const hasKey = (key) => typeof lookup(DICTS[useLang.getState().lang], key) === 'string';

/** Bileşen içinde: dil değişince yeniden çizilir. */
export function useT() {
  useLang((s) => s.lang);
  return t;
}

// --- Intl biçimleri (seçilen dile göre) --------------------------------------------------------
export const locale = () => LOCALES[useLang.getState().lang];
export const fmtNumber = (n, opts) => new Intl.NumberFormat(locale(), opts).format(n);
export const fmtPercent = (n) => new Intl.NumberFormat(locale(), { style: 'unit', unit: 'percent', maximumFractionDigits: 0 }).format(n);
/** Saniye: "2,5 sn" / "2.5 sec" */
export const fmtSec = (s) => new Intl.NumberFormat(locale(), { style: 'unit', unit: 'second', unitDisplay: 'short', maximumFractionDigits: 1 }).format(Math.round(s * 10) / 10);
/** Tarih ve saat: "15 Ara 14:30" / "Dec 15, 2:30 PM" */
export const fmtDate = (iso, opts = { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) => (iso ? new Intl.DateTimeFormat(locale(), opts).format(new Date(iso)) : '');
/** Göreli zaman: "3 dakika önce" / "3 minutes ago" */
export function fmtRelative(iso) {
  if (!iso) return '';
  const diff = (new Date(iso).getTime() - Date.now()) / 1000;
  const rtf = new Intl.RelativeTimeFormat(locale(), { numeric: 'auto' });
  const abs = Math.abs(diff);
  if (abs < 60) return rtf.format(Math.round(diff), 'second');
  if (abs < 3600) return rtf.format(Math.round(diff / 60), 'minute');
  if (abs < 86400) return rtf.format(Math.round(diff / 3600), 'hour');
  return rtf.format(Math.round(diff / 86400), 'day');
}
/** Liste: "a, b ve c" / "a, b, and c" */
export const fmtList = (items) => new Intl.ListFormat(locale(), { style: 'long', type: 'conjunction' }).format(items);
