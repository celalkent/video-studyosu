// 3D asset library (assets/3d/manifest.json). Every entry records licence, author and source;
// GLB files are checked against their sha256 so a swapped/corrupted file is never rendered.
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(process.env.ASSETS_3D_DIR || path.join(__dirname, '..', '..', 'assets', '3d'));
let cache = null;

function load() {
  if (cache) return cache;
  const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'manifest.json'), 'utf8'));
  const characters = new Map();
  for (const c of manifest.characters || []) {
    const entry = { ...c, available: true, problem: null };
    if (c.kind === 'gltf') {
      const file = path.resolve(ROOT, c.file);
      if (!file.startsWith(ROOT + path.sep)) entry.problem = 'path outside the asset folder';
      else if (!fs.existsSync(file)) entry.problem = 'file missing';
      else if (c.sha256 && crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex') !== c.sha256) entry.problem = 'checksum mismatch';
      entry.available = !entry.problem;
    }
    characters.set(c.id, entry);
  }
  cache = { root: ROOT, characters };
  return cache;
}

/** Plain object handed to Blender: only available assets, relative paths resolved against root. */
function forBlender() {
  const { root, characters } = load();
  const out = {};
  for (const [id, c] of characters) if (c.available) out[id] = c;
  return { root, characters: out };
}

const characterIds = () => new Set([...load().characters.values()].filter((c) => c.available).map((c) => c.id));
const listCharacters = () => [...load().characters.values()].map(({ id, label, kind, license, author, source, available, problem, clips }) => ({
  id, label, kind, license, author: author || null, source: source || null, available, problem, actions: clips ? Object.keys(clips) : ['walk', 'idle', 'talk'],
}));

module.exports = { load, forBlender, characterIds, listCharacters, ROOT, _reset: () => { cache = null; } };
