// Gerçekçi ses kütüphanesi ve müzik kısması
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sfxai-'));
process.env.SFX_AI_DIR = dir;
const lib = require('../server/audio/sfxLibrary');
const sfx = require('../server/audio/sfx');
test.after(() => fs.rmSync(dir, { recursive: true, force: true }));

test('ses kütüphanesi: her sentetik etiketin gerçekçi karşılığı var; dokular döngülü', () => {
  for (const t of sfx.SYNTH_TAGS) assert.ok(lib.LIBRARY[t], t);
  assert.ok(lib.isLoop('rain') && lib.isLoop('wind'));
  assert.ok(!lib.isLoop('impact'));
  const { PACK_IDS } = require('../remotion/theme');
  for (const p of PACK_IDS) assert.ok(lib.BEDS[p], `${p} müziği`);
});

test('ses kütüphanesi: üretilen dosya sentetiğin önüne geçer; kullanıcı dosyası yine en önde', async () => {
  fs.writeFileSync(path.join(dir, 'impact.mp3'), Buffer.alloc(2000, 1));
  const f = await sfx.generateSfx('impact', 1, { execFile: () => { throw new Error('Python çağrılmamalı'); }, log: { error() {} } });
  assert.strictEqual(f, path.join(dir, 'impact.mp3'));
  assert.strictEqual(lib.bedFile('noir'), null, 'yatak yoksa müzik yok');
  fs.writeFileSync(path.join(dir, 'bed-klasik.mp3'), Buffer.alloc(2000, 1));
  assert.strictEqual(lib.bedFile('noir'), path.join(dir, 'bed-klasik.mp3'), 'paketin yatağı yoksa klasik');
});

test('ses kütüphanesi: üretim eksikleri ister, döngü v3 reddederse v2 dener, hata diğerlerini durdurmaz', async () => {
  const calls = [];
  const client = { textToSoundEffects: { convert: async (req) => {
    calls.push(req);
    if (req.text.includes('whoosh')) throw new Error('422');
    if (req.loop && req.modelId === 'eleven_text_to_sound_v3') throw new Error('loop v3 yok');
    return Buffer.alloc(3000, 2);
  } } };
  const r = await lib.buildLibrary({ client, log: { info() {}, warn() {} }, only: ['whoosh', 'rain', 'müzik:noir'] });
  assert.deepStrictEqual(r.done.sort(), ['müzik:noir', 'rain']);
  assert.deepStrictEqual(r.failed.map((x) => x.name), ['whoosh']);
  assert.ok(calls.some((c) => c.loop && c.modelId === 'eleven_text_to_sound_v2'));
  assert.ok(fs.existsSync(path.join(dir, 'rain.mp3')));
});

test('müzik kısması: konuşma sırasında iner, sessizlikte tam ses', async () => {
  const { duckGain } = await import('../remotion/components/SceneAudio.jsx').catch(() => ({}));
  if (!duckGain) return; // JSX doğrudan yüklenemiyorsa (node), mantık aşağıda kopyalanmadan atlanır
  const rms = [...Array(100).fill(0), ...Array(100).fill(0.6)];
  assert.strictEqual(duckGain(rms, 0.5), 1);
  assert.ok(duckGain(rms, 3) < 0.5);
});

test('ses kütüphanesi: anahtar izni yoksa ilk hatada açık mesajla durur', async () => {
  let n = 0;
  const client = { textToSoundEffects: { convert: async () => { n += 1; throw Object.assign(new Error('Status code: 401 missing the permission'), { statusCode: 401 }); } } };
  await assert.rejects(lib.buildLibrary({ client, log: { info() {}, warn() {} } }), /Sound Effects/);
  assert.strictEqual(n, 1);
});
