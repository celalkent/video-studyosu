// Seri: konu hariç sihirbaz ayarları. Sunucu (src/series.js) yalnızca bu alanları saklar.
export const SERIES_KEYS = [
  'focus', 'level', 'purpose', 'audience', 'style', 'styleProfileId', 'styleProfileName', 'characterIds', 'locationProps',
  'autoLocations', 'format', 'engine', 'duration', 'secondLine', 'uiDetails', 'quality', 'language', 'narration', 'sfx',
  'ttsProvider', 'voiceProfile', 'voice', 'speechRate',
];
export const seriesSettings = (values) => Object.fromEntries(SERIES_KEYS.filter((k) => values[k] !== undefined).map((k) => [k, values[k]]));
