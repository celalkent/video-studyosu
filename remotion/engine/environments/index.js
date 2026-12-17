// EnvironmentRenderer registry: background motif id (remotion/catalog.js BACKGROUNDS) → environment builder.
// Each builder returns { ground, layers } (see outdoor.jsx for the layer format). Unknown motifs fall back to
// the sky environment, as the classic renderer did.
import { antik, doga, gokyuzu, sehir } from './outdoor';
import { icMekan, laboratuvar, sinif } from './interiors';
import { deniz, uzay } from './worlds';

export const ENVIRONMENTS = {
  'ic-mekan': icMekan,
  sinif,
  laboratuvar,
  sehir,
  doga,
  deniz,
  gokyuzu,
  uzay,
  antik,
};

export function environmentFor(motif) {
  return ENVIRONMENTS[motif] || ENVIRONMENTS.gokyuzu;
}
