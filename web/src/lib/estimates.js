// Rough estimates shown before a video is generated. They are labelled "estimated" in the UI.
import { wordRange, sceneCount } from './options';
import { t, fmtNumber } from '../i18n';

// Average Turkish/English word incl. the following space is ~6.5-7.5 characters.
const CHARS_PER_WORD = [6.5, 7.5];

// Paid TTS providers bill by characters of narration; free ones cost nothing.
const CHAR_BILLED = { elevenlabs: 'ElevenLabs', azure: 'Azure', google: 'Google' };

// provider: the provider that will speak (wizard choice or the server default)
export function creditEstimate(values, provider) {
  if (!values.narration) return { free: true, label: t('estimate.narrationOff'), detail: t('estimate.narrationOffDetail') };
  if (!CHAR_BILLED[provider]) return { free: true, label: t('estimate.free'), detail: t('estimate.freeDetail') };
  const [w0, w1] = wordRange(values.duration);
  const lo = Math.round((w0 * CHARS_PER_WORD[0]) / 10) * 10;
  const hi = Math.round((w1 * CHARS_PER_WORD[1]) / 10) * 10;
  return { free: false, lo, hi, label: t('estimate.chars', { lo: fmtNumber(lo), hi: fmtNumber(hi) }), detail: t('estimate.charsDetail', { provider: CHAR_BILLED[provider] }) };
}

// Script + narration + render. Render time grows with length and with the 2.5D quality preset.
export function timeEstimate(values) {
  const q = values.quality === 'premium' ? 2 : values.quality === 'cinematic' || (values.quality === 'auto' && values.style === 'sinematik') ? 1.5 : 1;
  const scenes = sceneCount(values.duration);
  const lo = (30 + scenes * 2 + values.duration * 1.2 * q) / 60;
  const hi = (70 + scenes * 5 + values.duration * 3 * q) / 60;
  const fmt = (m) => Math.max(1, Math.round(m));
  const a = fmt(lo);
  const b = Math.max(a + 1, fmt(hi));
  return { label: t('estimate.minutes', { a: fmtNumber(a), b: fmtNumber(b) }), detail: t('estimate.minutesDetail', { scenes }) };
}
