// Video sihirbazında karakter (manken) seçimi. Saf fonksiyonlar: arayüz (CharacterPicker) ve istek gövdesi
// (useWizardStore.buildRequest) aynı kuralı kullanır; testler doğrudan içe aktarır.
export const MAX_CHARACTERS = 2;

/** Seçimi aç/kapat: seçiliyse çıkarır; değilse ve sınır dolmamışsa ekler; sınır doluysa seçim değişmez. */
export function toggleCharacter(selected, id, max = MAX_CHARACTERS) {
  const list = Array.isArray(selected) ? selected : [];
  if (list.includes(id)) return list.filter((x) => x !== id);
  if (list.length >= max) return list;
  return [...list, id];
}

/** Kütüphanede artık olmayan (silinmiş) karakterleri seçimden düşürür. */
export function pruneSelection(selected, available) {
  const ids = new Set((available || []).map((c) => c.id));
  return (selected || []).filter((id) => ids.has(id));
}

/** İstek gövdesine giden kimlikler: boşsa undefined (alan gönderilmez, eski davranış), en fazla 2, tekrar yok. */
export function characterIdsForRequest(selected, max = MAX_CHARACTERS) {
  const ids = [...new Set((Array.isArray(selected) ? selected : []).filter((x) => typeof x === 'string' && x))].slice(0, max);
  return ids.length ? ids : undefined;
}
