#!/usr/bin/env node
// Blender hardware diagnostic: npm run blender:hwtest [-- --no-remotion]
// Writes data/blender/diagnostic.json and prints one line per check.
require('dotenv').config({ quiet: true });
const { runHardwareTest } = require('../server/blender/hwtest');

const icon = (ok) => (ok === null ? '–' : ok ? '✔' : '✖');
const extra = (s) => {
  const bits = [];
  if (s.version) bits.push(`Blender ${s.version}`);
  if (s.python) bits.push(`Python ${s.python}`);
  if (s.gpus && s.gpus[0]) bits.push(`${s.gpus[0].name}, ${s.gpus[0].memoryTotalMB} MB`);
  if (s.devices && s.devices.length) bits.push(s.devices.join(', '));
  if (s.adapter && s.adapter.renderer) bits.push(`${s.adapter.backend} on ${s.adapter.renderer}`);
  if (s.seconds !== undefined && s.seconds !== null) bits.push(`${s.seconds}s`);
  if (s.speedupVsCpu) bits.push(`CPU ${s.cpuSeconds}s → ${s.speedupVsCpu}x faster on GPU`);
  if (s.files) bits.push(`${s.files.length} PNG`);
  if (s.bytes) bits.push(`${Math.round(s.bytes / 1024)} KB`);
  if (s.warning) bits.push(`WARNING: ${s.warning}`);
  if (s.error) bits.push(`error: ${s.error}`);
  if (s.reason) bits.push(s.reason);
  return bits.join(' · ');
};

runHardwareTest({ skipRemotion: process.argv.includes('--no-remotion'), onStep: (s) => console.log(`${icon(s.ok)} ${s.label}  ${extra(s)}`) })
  .then((r) => {
    console.log(`\n${r.ok ? 'All checks passed' : 'Some checks failed'} in ${r.seconds}s. Report: data/blender/diagnostic.json`);
    process.exit(r.ok ? 0 : 1);
  })
  .catch((e) => {
    console.error(e);
    process.exit(2);
  });
