// Who speaks in a scene. CommonJS: used by the server (voices) and the video (mouth, staging, camera).
// Dialogue mode writes scene.speaker: "anlatici" (the off-screen narrator) or a character id. Older videos have
// no speaker: the characters take turns scene by scene, as before.
const NARRATOR = 'anlatici';

// Index of the speaking character among ids; -1 = nobody on screen speaks (narrator line)
function speakerIndex(scene, i, ids) {
  if (!ids || !ids.length) return -1;
  const sp = scene && scene.speaker;
  if (sp === NARRATOR) return -1;
  // a named speaker who is not on screen in this scene: nobody's mouth moves
  if (sp) return ids.indexOf(sp);
  return i % ids.length;
}

// Character in focus (camera, depth staging, held props): the speaker, or the usual turn on narrator lines
function focusIndex(scene, i, ids) {
  const k = speakerIndex(scene, i, ids);
  return k >= 0 ? k : ids && ids.length ? i % ids.length : -1;
}

// Yerleşik karakterlerin İngilizce adları (video dili "en" iken altyazı rozetinde Türkçe ad görünmesin)
const EN_NAMES = {
  anne: 'Mom', baba: 'Dad', cocuk: 'Kid', dede: 'Grandpa', nine: 'Grandma', ogretmen: 'Teacher',
  bilimci: 'Scientist', doktor: 'Doctor', astronot: 'Astronaut', robot: 'Robot', ari: 'Bee', kus: 'Bird',
  balik: 'Fish', kedi: 'Cat', kopek: 'Dog', kelebek: 'Butterfly', agac: 'Tree', gunes: 'Sun', dunya: 'Earth', damla: 'Drop',
};

// Altyazıdaki konuşan adı: seçilen mankenin adı, yerleşik karakterde katalogdaki ilk ad ("çocuk", "öğretmen");
// language "en" ise yerleşik karakterin İngilizce adı
function speakerName(id, { mankens = null, characters = null, language = 'tr' } = {}) {
  if (!id || id === NARRATOR) return null;
  const m = mankens && mankens.byId && mankens.byId[id];
  if (m && m.name) return m.name;
  if (language === 'en') return EN_NAMES[id] || null;
  const c = characters && characters[id];
  if (!c || !c.desc) return null;
  const n = c.desc.split(/[/(]/)[0].trim();
  return n ? n.charAt(0).toLocaleUpperCase('tr') + n.slice(1) : null;
}

const isDialogue = (scenes) => (scenes || []).some((s) => s && s.speaker && s.speaker !== NARRATOR);

module.exports = { NARRATOR, speakerIndex, focusIndex, isDialogue, speakerName };
