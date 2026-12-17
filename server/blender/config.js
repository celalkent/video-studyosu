// Blender settings and state files, all under data/blender/ (BLENDER_DATA_DIR overrides it).
//   config.json      detected/manual executable, version, capabilities, chosen defaults
//   diagnostic.json  last hardware test report
//   queue.json       persistent render queue
const fs = require('fs');
const path = require('path');

const dataDir = () => path.resolve(process.env.BLENDER_DATA_DIR || path.join(__dirname, '..', '..', 'data', 'blender'));
const file = (name) => path.join(dataDir(), name);

function readJson(name, fallback) {
  try {
    return JSON.parse(fs.readFileSync(file(name), 'utf8'));
  } catch {
    return fallback;
  }
}

// Atomic write: a crash mid-write never leaves a half-written queue or config behind.
function writeJson(name, value) {
  fs.mkdirSync(dataDir(), { recursive: true });
  const target = file(name);
  const tmp = `${target}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(value, null, 2));
  fs.renameSync(tmp, target);
  return value;
}

const loadConfig = () => readJson('config.json', {});
const saveConfig = (patch) => writeJson('config.json', { ...loadConfig(), ...patch, updatedAt: new Date().toISOString() });

module.exports = { dataDir, file, readJson, writeJson, loadConfig, saveConfig };
