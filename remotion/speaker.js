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

const isDialogue = (scenes) => (scenes || []).some((s) => s && s.speaker && s.speaker !== NARRATOR);

module.exports = { NARRATOR, speakerIndex, focusIndex, isDialogue };
