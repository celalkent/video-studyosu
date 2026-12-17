// Projeye eklenen OFL lisanslı fontu (remotion/public/fonts) yükler; yüklenene kadar render bekler.
import { continueRender, delayRender, staticFile } from 'remotion';
import { FONT_FAMILY } from './theme';

let loaded = false;
export function ensureFont() {
  if (loaded || typeof document === 'undefined') return;
  loaded = true;
  const handle = delayRender('Font yükleniyor');
  const face = new FontFace(FONT_FAMILY, `url(${staticFile('fonts/Rubik.ttf')}) format('truetype')`, { weight: '300 900' });
  face
    .load()
    .then((f) => document.fonts.add(f))
    .catch((e) => console.error('Font yüklenemedi', e))
    .finally(() => continueRender(handle));
}
