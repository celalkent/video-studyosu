// Plays a pixel story: a list of scenes from one world, with headlines, arrow labels, a REPLAY after the opening and a
// rewind into the first frame at the end. Also checks and repairs the plan the writer returns.
const R = require('./raster');
const F = require('./font');
const { W, H, makeBuf, clamp } = R;

const FPS = 30, REPLAY = 18, LOOP = 36;
const WORLDS = { anatomi: require('./anatomy').SCENES, geometri: require('./geometry').SCENES, tarih: require('./history').SCENES, uzay: require('./space').SCENES };
const COLORS = { beyaz: 'white', sari: 'yellow', mavi: 'blue', yesil: 'green' };
const FILTERS = { rontgen: [0x04101c, 0x12304a, 0x2f6a90, 0x93c1d8, 0xe8f8ff], termal: [0x12063a, 0x5a1a8a, 0xd8344a, 0xff9a2a, 0xfff6b0] };
const SECONDS = [30, 45, 60];
const MIN_FRAMES = 36;

// --- plan ---------------------------------------------------------------------------------------
const upper = (s, dil) => String(s ?? '').replace(/\s+/g, ' ').trim().toLocaleUpperCase(dil === 'en' ? 'en' : 'tr').replace(/[Ââ]/g, 'A').replace(/[Îî]/g, 'İ').replace(/[Ûû]/g, 'U').replace(/[–—]/g, '-').replace(/[’‘`]/g, "'").replace(/Π/g, 'π');
const glyphs = (s) => [...s].filter((c) => F.hasGlyph(c)).join('').replace(/ +/g, ' ').trim();
const cut = (s, n) => { if (s.length <= n) return s; const k = s.slice(0, n + 1).lastIndexOf(' '); return s.slice(0, k > n * 0.5 ? k : n).trim(); };
const LINE = 14, TAG1 = 26, TAG2 = 28;
// Headline: at most two lines of 14 letters; the ">>" of a time jump stays with the first word
const wrapTitle = (s) => { const out = ['']; for (const w of s.split(' ')) { const cur = out[out.length - 1]; if (!cur) out[out.length - 1] = w.slice(0, LINE); else if (`${cur} ${w}`.length <= LINE) out[out.length - 1] = `${cur} ${w}`; else out.push(w.slice(0, LINE)); } return out.slice(0, 2).join('\n'); };

// A wrong option is reported back to the writer instead of being swapped silently
const param = (spec, v, name, dil) => {
  if (spec === 'bool') return v === true || v === 'true';
  if (spec === 'text') return cut(glyphs(upper(v, dil)), LINE);
  if (Array.isArray(spec)) { if (typeof spec[0] !== 'number') if (v != null && !spec.includes(v)) throw new Error(`${name}: "${v}" geçersiz. Seçenekler: ${spec.join(', ')}`); return v ?? spec[0]; const n = Number(v); if (v == null || !Number.isFinite(n)) return spec[1] - spec[0] <= 1 ? spec[0] : Math.round(Math.min((spec[0] + spec[1]) / 2, spec[0] + 3)); return spec[1] - spec[0] <= 1 ? clamp(n, ...spec) : Math.round(clamp(n, ...spec)); }
  return (Array.isArray(v) ? v : []).filter((x) => spec.list.includes(x)).slice(0, spec.max);
};
function cleanText(s, dil) {
  const tag = Array.isArray(s.etiket) ? s.etiket : s.etiket ? [s.etiket] : [];
  return { baslik: wrapTitle(glyphs(upper(s.baslik, dil))), renk: COLORS[s.renk] ? s.renk : 'beyaz', etiket: [cut(glyphs(upper(tag[0], dil)), TAG1), cut(glyphs(upper(tag[1], dil)), TAG2)] };
}
function cleanStory(raw, { dunya, sure = 30, dil = 'tr' }) {
  const world = WORLDS[dunya];
  if (!world) throw new Error(`dunya geçersiz: ${dunya}`);
  if (!raw || !Array.isArray(raw.sahneler)) throw new Error('"sahneler" listesi yok');
  const bad = raw.sahneler.find((s) => !s || !Object.hasOwn(world, s.sahne));
  if (bad !== undefined) throw new Error(`bilinmeyen sahne: ${bad && bad.sahne}. Kullanılabilenler: ${Object.keys(world).join(', ')}`);
  if (raw.sahneler.length < 5) throw new Error('en az 5 sahne gerekir');
  const list = raw.sahneler.slice(0, 20).map((s) => {
    const def = world[s.sahne], p = {};
    for (const [k, spec] of Object.entries(def.p)) p[k] = param(spec, s[k], `${s.sahne}.${k}`, dil);
    return { tip: s.sahne, sure: clamp(Number(s.sure) || def.sn || 2.5, def.sn || 1.4, 9), ...cleanText(s, dil), hedef: def.hedef.includes(s.hedef) ? s.hedef : def.hedef[0], filtre: FILTERS[s.filtre] ? s.filtre : null, p };
  });
  // Scene lengths fill the video exactly; the opening replay and the closing rewind have fixed lengths
  const total = sure * FPS - REPLAY - LOOP, sum = list.reduce((a, s) => a + s.sure, 0);
  const n = list.map((s) => Math.max(MIN_FRAMES, Math.round((s.sure / sum) * total)));
  for (let diff = total - n.reduce((a, b) => a + b, 0), guard = 0; diff !== 0 && guard < 5000; guard++) { const i = diff > 0 ? guard % n.length : n.indexOf(Math.max(...n)); if (diff < 0 && n[i] <= MIN_FRAMES) break; n[i] += Math.sign(diff); diff -= Math.sign(diff); }
  list.forEach((s, i) => { s.kare = n[i]; delete s.sure; });
  const at = Number(raw.donus);
  return { surum: 1, dunya, dil, sure, baslik: String(raw.baslik || '').replace(/\s+/g, ' ').trim().slice(0, 90), aciklama: String(raw.aciklama || '').trim().slice(0, 600), donus: Number.isInteger(at) && at > 0 && at < list.length ? at : Math.floor(list.length * 0.55), sahneler: list };
}

// Same scenes and timing in another language. Texts that would be cut on screen are reported back to the translator.
function translateStory(story, t, dil) {
  if (!t || !Array.isArray(t.sahneler) || t.sahneler.length !== story.sahneler.length) throw new Error(`"sahneler" tam ${story.sahneler.length} öğe olmalı`);
  const long = [], fits = (n, name, raw, done) => { const a = glyphs(upper(raw, dil)); if (a !== done.replace(/\n/g, ' ')) long.push(`${n}. sahne ${name}: "${raw}"`); };
  const sahneler = story.sahneler.map((s, i) => {
    const x = t.sahneler[i] || {}, c = cleanText({ renk: s.renk, baslik: x.baslik, etiket: x.etiket }, dil), p = { ...s.p };
    if (s.baslik && !c.baslik) long.push(`${i + 1}. sahne baslik boş`);
    if ((s.etiket[0] && !c.etiket[0]) || (s.etiket[1] && !c.etiket[1])) long.push(`${i + 1}. sahne etiket eksik`);
    fits(i + 1, 'baslik (2 satır x 14 harf)', x.baslik, c.baslik); fits(i + 1, `etiket 1 (${TAG1} harf)`, (x.etiket || [])[0], c.etiket[0]); fits(i + 1, `etiket 2 (${TAG2} harf)`, (x.etiket || [])[1], c.etiket[1]);
    for (const [k, spec] of Object.entries(WORLDS[story.dunya][s.tip].p)) if (spec === 'text' && x[k]) { p[k] = param(spec, x[k], k, dil); fits(i + 1, `${k} (${LINE} harf)`, x[k], p[k]); }
    return { ...s, ...c, p };
  });
  if (long.length) throw new Error(`Şu metinler ekrana sığmıyor ya da eksik, kısaltarak düzelt: ${long.join('; ')}`);
  return { ...story, dil, baslik: String(t.baslik || '').trim().slice(0, 90), aciklama: String(t.aciklama || '').trim().slice(0, 600), sahneler };
}
const textsOf = (story) => ({ baslik: story.baslik, aciklama: story.aciklama, sahneler: story.sahneler.map((s) => ({ baslik: s.baslik.replace(/\n/g, ' '), etiket: s.etiket, ...Object.fromEntries(Object.entries(WORLDS[story.dunya][s.tip].p).filter(([, v]) => v === 'text').map(([k]) => [k, s.p[k]])) })) });

// --- timeline -------------------------------------------------------------------------------------
function timeline(story) {
  const out = []; let f = 0;
  story.sahneler.forEach((s, i) => { out.push({ kind: 'scene', i, from: f, len: s.kare }); f += s.kare; if (i === 0) { out.push({ kind: 'replay', from: f, len: REPLAY }); f += REPLAY; } });
  out.push({ kind: 'loop', from: f, len: LOOP });
  return { shots: out, frames: f + LOOP };
}
function soundOf(story) {
  const { shots, frames } = timeline(story), cues = [];
  for (const s of shots) { const t = s.from / FPS; if (s.kind === 'replay') cues.push([t, 'geri']); else if (s.kind === 'loop') cues.push([t, 'geri_uzun']); else { const sc = story.sahneler[s.i], len = s.len / FPS; for (const [at, name] of WORLDS[story.dunya][sc.tip].cue(len, sc.p)) if (at < len) cues.push([t + at, name]); if (/^>>/.test(sc.baslik)) cues.push([t, 'atlama']); } }
  const turn = shots.find((s) => s.kind === 'scene' && s.i === story.donus), seed = [...(story.baslik || story.dunya)].reduce((a, c) => (a * 31 + c.charCodeAt(0)) % 9973, 7);
  return { frames, fps: FPS, cues, turn: turn ? turn.from / FPS : null, dunya: story.dunya, seed, music: story.muzik !== false, effects: story.efekt !== false };
}

// --- frames ---------------------------------------------------------------------------------------
const filter = (b, stops) => { for (let i = 0; i < b.d.length; i++) { const c = b.d[i], l = (((c >> 16) & 255) * 0.3 + ((c >> 8) & 255) * 0.59 + (c & 255) * 0.11) / 255, v = l * (stops.length - 1), k = Math.min(stops.length - 2, Math.floor(v)), x = i % b.w, y = (i / b.w) | 0; b.d[i] = R.dither(x, y, v - k) ? stops[k + 1] : stops[k]; } };
const drawScene = (b, story, i, f, text = true) => {
  const s = story.sahneler[i], a = WORLDS[story.dunya][s.tip].draw(b, f, s.kare, { ...s.p, dil: story.dil });
  if (s.filtre) filter(b, FILTERS[s.filtre]);
  if (!text) return;
  if (s.baslik) F.headline(b, s.baslik, f, COLORS[s.renk], 26);
  const [l1, l2] = s.etiket;
  if (l1 || l2) {
    const q = a[s.hedef] || Object.values(a)[0] || [W / 2, H / 2], ax = clamp(Math.round(q[0]), 6, W - 7), ay = clamp(Math.round(q[1]), 76, H - 12), w = Math.max(F.textWidth(l1), F.textWidth(l2));
    // Below the subject when there is room, otherwise above it; geometry keeps its result numbers free
    const low = WORLDS[story.dunya][s.tip].etiketY || (story.dunya === 'geometri' ? 288 : 262), ty = ay < low - 34 ? low : Math.max(82, ay - 76);
    F.label(b, l1 || l2, l1 ? l2 : '', ax, ay, clamp(ax - w * 0.6, 8, W - 8 - w), ty, f - Math.min(10, Math.round(s.kare * 0.15)));
  }
};
function renderFrame(story, frame, tl = timeline(story)) {
  const b = makeBuf(), F0 = clamp(Math.floor(frame), 0, tl.frames - 1), s = tl.shots.findLast((x) => F0 >= x.from), f = F0 - s.from, en = story.dil === 'en', first = story.sahneler[0];
  if (s.kind === 'scene') { drawScene(b, story, s.i, f); return b; }
  if (s.kind === 'replay') drawScene(b, story, 0, Math.round((first.kare - 1) * (1 - (f + 1) / REPLAY)), false);
  else { // rewind through the last scenes, then the opening backwards into frame 0
    const n = story.sahneler.length, back = [n - 1, Math.max(1, n - 3), Math.max(1, Math.floor(n / 2))], k = Math.floor(f / 7);
    if (k < 3) drawScene(b, story, back[k], Math.round(story.sahneler[back[k]].kare * (0.9 - (f % 7) * 0.06)), false); else drawScene(b, story, 0, Math.round((first.kare - 1) * (1 - (f - 20) / (LOOP - 21))), false);
  }
  R.glitch(b, F0); F.headline(b, en ? '<< REPLAY' : '<< TEKRAR', 9, 'white', 26);
  return b;
}

// --- catalogue for the writer ------------------------------------------------------------------------
const specText = (k, v) => (v === 'bool' ? `${k}: true|false` : v === 'text' ? `${k}: metin` : Array.isArray(v) ? (typeof v[0] === 'number' ? `${k}: ${v[0]}-${v[1]}` : `${k}: ${v.join('|')}`) : `${k}: [${v.list.join('|')}] (en fazla ${v.max})`);
const catalogue = (dunya) => Object.entries(WORLDS[dunya]).map(([n, s]) => `- ${n}: ${s.d}${s.sn ? ` En az ${s.sn} sn.` : ''}\n  parametreler: ${Object.entries(s.p).map(([k, v]) => specText(k, v)).join('; ') || 'yok'} | hedef: ${s.hedef.join('|')}`).join('\n');

module.exports = { FPS, REPLAY, LOOP, WORLDS, SECONDS, cleanStory, cleanText, translateStory, textsOf, timeline, soundOf, renderFrame, catalogue };
