// Phase 4: continuous narration, scene boundaries from word timings, constant layers, 5 s sample render.
// Offline: a fake TTS provider writes real WAV files and reports word timings; the render uses Remotion locally.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'render-test-'));
process.env.AUDIO_CACHE_DIR = path.join(tmp, 'cache', 'audio');
process.env.SFX_DIR = path.join(tmp, 'sfx');
fs.mkdirSync(process.env.SFX_DIR, { recursive: true });

const A = require('../src/audio');
const T = require('../remotion/timeline');
const { ffprobePath } = require('../server/audio/media');
const { envelope } = require('../scripts/audio-sync');

const WORD_SEC = 0.35; // fake voice: every word lasts 0.35 s, with 0.05 s of lead-in in each segment
function wav(file, sec) {
  const sr = 16000, n = Math.round(sr * sec), b = Buffer.alloc(44 + n * 2);
  b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(sr, 24); b.writeUInt32LE(sr * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) b.writeInt16LE(Math.round(Math.sin(i / 6) * 9000), 44 + i * 2); // continuous tone, no silence
  fs.writeFileSync(file, b);
}
function wordProvider() {
  const calls = [];
  return {
    calls, name: 'sahte-kelime', ext: 'wav', defaults: { VOICE_ALL: 'v' },
    async synthesize({ text, outPath }) {
      calls.push(text);
      const words = text.split(/\s+/).filter(Boolean);
      const dur = 0.05 + words.length * WORD_SEC;
      wav(outPath, dur);
      return { path: outPath, durationSec: dur, wordTimings: words.map((w, i) => ({ text: w, start: 0.05 + i * WORD_SEC, end: 0.05 + (i + 1) * WORD_SEC })) };
    },
  };
}

// 3 sentences, 2 scenes: the first scene groups two sentences on the same subject
const SCRIPT = {
  scenes: [
    { seconds: 3, text: 'Güneş ışığı beyaz görünür. Aslında içinde bütün renkler vardır.', motion: 'zoom-in', pose: 'talk' },
    { seconds: 2, text: 'Yağmur damlası bu renkleri ayırır.', motion: 'pan-left', pose: 'gesture' },
  ],
};
const D = { narration: true, sfx: false, voice: 'otomatik', style: 'sade', format: 'dikey' };

test('Sahne sınırları kelime zamanlarından: 3 cümle, 2 sahne (cümle grubu); sınır = grubun ilk kelimesi', async () => {
  const p = wordProvider();
  const r = await A.buildAudio(SCRIPT, D, 'Herkes', 5, { provider: p, log: { warn() {}, error() {} } });
  const t = r.timing;
  assert.strictEqual(t.scenes.length, 2, 'her cümleye ayrı sahne yok');
  assert.strictEqual(t.estimated, false);
  assert.strictEqual(t.words.length, 14);
  assert.deepStrictEqual([...new Set(t.words.map((w) => w.scene))], [0, 1]);
  assert.strictEqual(t.scenes[0].start, 0);
  // scene 2 starts at its first word: lead + whole first segment + the second segment's lead-in (rate applied)
  const seg1 = 0.05 + 9 * WORD_SEC;
  const expected = t.lead + (seg1 + 0.05) / t.rate;
  assert.ok(Math.abs(t.scenes[1].start - expected) < 0.002, `${t.scenes[1].start} vs ${expected}`);
  assert.strictEqual(t.scenes[1].start, t.words.find((w) => w.scene === 1).start);
  assert.strictEqual(t.scenes[1].startFrame, Math.round(expected * 30));
  // contiguous: one scene ends where the next starts; the last ends at the video end
  assert.strictEqual(t.scenes[0].endFrame, t.scenes[1].startFrame);
  assert.strictEqual(t.scenes[1].endFrame, t.totalFrames);
  // scene seconds handed to the video match the timing
  assert.deepStrictEqual(r.scenes.map((s) => s.seconds), t.scenes.map((s) => s.seconds));
  // SRT: one cue per sentence, video times
  const srt = T.toSrt(t);
  const cues = srt.trim().split(/\n\n/);
  assert.strictEqual(cues.length, 3, srt);
  assert.match(cues[0], /^1\n00:00:00,\d{3} --> 00:00:0\d,\d{3}\nGüneş ışığı beyaz görünür\.$/);
  assert.match(cues[2], /Yağmur damlası bu renkleri ayırır\.$/);
});

test('Kelime zamanı yoksa süre cümle bazında orantılı dağıtılır ve not düşülür', async () => {
  const p = { ...wordProvider(), name: 'zamansiz' };
  const inner = p.synthesize;
  p.synthesize = async (o) => { const r = await inner(o); delete r.wordTimings; return r; };
  const r = await A.buildAudio(SCRIPT, D, 'Herkes', 5, { provider: p, log: { warn() {}, error() {} } });
  assert.strictEqual(r.timing.estimated, true);
  assert.ok(r.warnings.some((w) => /tahmini/.test(w)), r.warnings.join(' | '));
  // longer words get more time
  const ws = T.estimateWords('a uzunkelime', 2);
  assert.ok(ws[1].end - ws[1].start > ws[0].end - ws[0].start);
  assert.ok(Math.abs(ws[1].end - 2) < 0.002);
});

test('Geçiş: 0,5 sn crossfade yalnızca illüstrasyonda; arka plan, grain, vinyet, altyazı opaklığı hep 1', () => {
  const t = T.silentTimeline([{ seconds: 3, text: 'bir iki' }, { seconds: 3, text: 'üç dört' }], 30);
  const b = t.scenes[1].startFrame; // 90
  const xf = Math.round(T.XFADE_SEC * 30); // 15 frames
  assert.strictEqual(xf, 15);
  for (const f of [0, b - 1, b, b + 7, b + xf, 179]) {
    const o = T.layerOpacities(f, t);
    assert.strictEqual(o.background, 1, `arka plan @${f}`);
    assert.strictEqual(o.grain, 1);
    assert.strictEqual(o.vignette, 1);
    assert.strictEqual(o.subtitle, 1);
  }
  // mid-transition: the new scene is half faded in over the old one (still drawn underneath)
  const mid = T.layerOpacities(b + 7.5, t).illustrations;
  assert.ok(mid[0] === 1 && Math.abs(mid[1] - 0.5) < 0.01, JSON.stringify(mid));
  assert.deepStrictEqual(T.layerOpacities(b - 1, t).illustrations, [1, 0]);
  assert.deepStrictEqual(T.layerOpacities(b, t).illustrations, [1, 0]);
  assert.deepStrictEqual(T.layerOpacities(b + xf, t).illustrations, [0, 1], 'crossfade 0,5 sn sonra biter');
});

test('Ses tek parça: tek anlatım dosyası, sahne sınırında sessizlik yok, efekt ayrı', async () => {
  wav(path.join(process.env.SFX_DIR, 'whoosh.wav'), 0.5);
  const sc = { scenes: SCRIPT.scenes.map((s, i) => ({ ...s, sfx: i === 1 ? 'whoosh' : '' })) };
  const r = await A.buildAudio(sc, { ...D, sfx: true }, 'Herkes', 5, { provider: wordProvider(), log: { warn() {}, error() {} } });
  const props = A.audioProps(r.audio);
  assert.ok(props.narration && /^data:audio\/mp4;base64,/.test(props.narration.src), 'anlatım tek dosya');
  assert.strictEqual(props.tracks, undefined, 'sahne başına anlatım parçası yok');
  assert.deepStrictEqual(props.sfx.map((x) => x.scene), [1]);
  // the joined file has no silent gap where the two segments meet (fake voice is a continuous tone)
  const env = envelope(r.audio.narration.file);
  const joint = Math.round((0.05 + 9 * WORD_SEC) * 100);
  const around = env.slice(joint - 10, joint + 10);
  assert.ok(around.every((db) => db > -30), `birleşim noktasında sessizlik: ${around.map((x) => x.toFixed(0)).join(',')}`);
});

test('5 sn örnek render: dikey 1080x1920, 30 fps, h264, tek ses akışı, tam 5 sn; yatay kompozisyon 1920x1080', { timeout: 300_000 }, async () => {
  const render = require('../src/render');
  const r = await A.buildAudio(SCRIPT, D, 'Herkes', 5, { provider: wordProvider(), log: { warn() {}, error() {} } });
  const out = path.join(tmp, 'ornek_v1.mp4');
  const plan = { mood: 'merak', palette: ['#4a90c2', '#ffd166', '#f4e9d8', '#2f5d7c'], characters: ['öğretmen'], background: 'gokyuzu' };
  await render.renderVideo({ title: 'Örnek', scenes: r.scenes, plan, design: D, audience: 'Herkes', audio: A.audioProps(r.audio), timing: r.timing }, out);
  const j = JSON.parse(execFileSync(ffprobePath(), ['-v', 'error', '-show_entries', 'stream=codec_type,codec_name,width,height,r_frame_rate:format=duration', '-of', 'json', out]).toString());
  const v = j.streams.find((s) => s.codec_type === 'video');
  const audio = j.streams.filter((s) => s.codec_type === 'audio');
  assert.strictEqual(v.codec_name, 'h264');
  assert.deepStrictEqual([v.width, v.height, v.r_frame_rate], [1080, 1920, '30/1']);
  assert.strictEqual(audio.length, 1);
  assert.ok(Math.abs(Number(j.format.duration) - 5) < 0.1, j.format.duration);
  assert.strictEqual(render.compositionId('yatay'), 'EduVideoHorizontal');
  assert.strictEqual(render.compositionId('dikey'), 'EduVideoVertical');
});

test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
