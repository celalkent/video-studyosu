// Ready-made video templates: each one fills the wizard with a tested combination of choices.
// Only fields the wizard (and POST /api/videos) understands; styles are the built-in profiles.
// Category, title, description and the sample topic come from the dictionary (template.<id>.*).
import { t } from '../i18n';

const builtin = (style) => ({ style, styleProfileId: `builtin-${style}`, styleProfileName: style === 'sinematik' ? 'Sinematik' : 'Minimal' });

const tpl = (id, icon, values) => ({
  id, icon,
  get category() { return t(`template.${id}.category`); },
  get title() { return t(`template.${id}.title`); },
  get description() { return t(`template.${id}.description`); },
  // The sample topic follows the UI language and so does the video language.
  get values() { return { ...values, topic: t(`template.${id}.topic`), language: t('template.videoLanguage') }; },
});

export const TEMPLATES = [
  tpl('bilim-kisa', 'Atom', { audience: 'Herkes', focus: 'egitim', level: 'baslangic', purpose: 'merak', format: 'dikey', duration: 30, ...builtin('sade') }),
  tpl('cocuk-masal', 'Baby', { audience: 'Çocuk', focus: 'eglence', level: 'baslangic', purpose: 'anlat', format: 'dikey', duration: 30, ...builtin('sade') }),
  tpl('tarih-belgesel', 'Landmark', { audience: 'Yetişkin', focus: 'egitim', level: 'orta', purpose: 'anlat', format: 'yatay', duration: 60, quality: 'cinematic', ...builtin('sinematik') }),
  tpl('nasil-yapilir', 'ListChecks', { audience: 'Genç', focus: 'egitim', level: 'baslangic', purpose: 'nasil', format: 'kare', duration: 45, ...builtin('sade') }),
  tpl('ders-ozeti', 'GraduationCap', { audience: 'Genç', focus: 'egitim', level: 'orta', purpose: 'ozet', format: 'dikey', duration: 45, ...builtin('sade') }),
  tpl('komik-hikaye', 'Laugh', { audience: 'Herkes', focus: 'eglence', level: 'baslangic', purpose: 'mizah', format: 'dikey', duration: 45, ...builtin('sade') }),
  tpl('hizli-bilgi', 'Zap', { audience: 'Herkes', focus: 'eglence', level: 'baslangic', purpose: 'merak', format: 'dikey', duration: 15, ...builtin('sade') }),
];
