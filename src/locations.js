// Mekânlar her videoda sıfırdan çizilir ve yalnızca o videonun klasöründe durur:
//   out/<kullanıcı>/<video-id>/locations/
//     index.json               { [mekân-id]: kayıt } (tanım, durum, adaylar, yeniden çizim sayısı, notlar)
//     <mekân>.c<tur>-<k>.svg   onay bekleyen adaylar (her turda en fazla 2)
//     <mekân>.svg              onaylanan aday
// Proje geneli kütüphane yoktur: başka bir videonun mekânı ya da SVG'si kullanılmaz. Çizim tohumu video kimliğinden
// türetildiği için aynı adlı bir mekân bile her videoda farklı çizilir.
// Akış: senaryo → prepare (her mekâna 2 aday) → kullanıcı bir adayı onaylar ya da yeniden çizdirir (not ile ya da
// notsuz; mekân başına en fazla 3 kez) → tüm mekânlar onaylanınca render başlar; render'a yalnızca onaylı aday girer.
const fs = require('fs');
const path = require('path');
const LOC = require('../remotion/locations');
const { BACKGROUNDS } = require('../remotion/catalog');

const ROOT = path.join(__dirname, '..');
const PLATE_ENTRY = path.join(ROOT, 'remotion', 'engine', 'LocationPlate.jsx');
const MAX_NOTE = 300;
const FILE_RE = /^[a-z0-9-]{3,48}(\.c\d{1,2}-\d)?\.svg$/;

// The plate is JSX from the Remotion sources: bundled once per process with esbuild for node.
let plateModule = null;
function defaultRenderSvg(spec) {
  if (!plateModule) {
    const esbuild = require('esbuild');
    const outfile = path.join(ROOT, 'cache', `location-plate-${process.pid}.cjs`);
    fs.mkdirSync(path.dirname(outfile), { recursive: true });
    esbuild.buildSync({
      entryPoints: [PLATE_ENTRY], bundle: true, platform: 'node', format: 'cjs', outfile,
      external: ['react', 'react-dom', 'remotion'], loader: { '.js': 'jsx', '.jsx': 'jsx' }, logLevel: 'error',
    });
    plateModule = require(outfile);
    try { fs.rmSync(outfile, { force: true }); } catch { /* loaded already */ }
  }
  return plateModule.renderLocationSvg(spec);
}

// SVG cleaning: no script, no event handler, no external link or resource, no embedded image or foreign HTML.
// Only same-document references (#id) survive. Applied to every SVG before it is written.
const DROP_TAGS = ['script', 'foreignObject', 'iframe', 'object', 'embed', 'image', 'img', 'audio', 'video'];
function sanitizeSvg(svg) {
  let s = String(svg);
  s = s.replace(/<!DOCTYPE[^>]*>/gi, '').replace(/<\?xml-stylesheet[^>]*\?>/gi, '');
  for (const tag of DROP_TAGS) {
    s = s.replace(new RegExp(`<${tag}\\b[\\s\\S]*?<\\/${tag}\\s*>`, 'gi'), '').replace(new RegExp(`<${tag}\\b[^>]*\\/?>`, 'gi'), '');
  }
  s = s.replace(/<a\b[^>]*>/gi, '<g>').replace(/<\/a\s*>/gi, '</g>'); // keep the drawing, drop the link
  s = s.replace(/@import[^;"'<]*;?/gi, '');
  s = s.replace(/\s+on[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '');
  s = s.replace(/\s+(?:xlink:)?href\s*=\s*("([^"]*)"|'([^']*)')/gi, (m, q, a, b) => ((a ?? b ?? '').trim().startsWith('#') ? m : ''));
  s = s.replace(/url\(\s*(['"]?)(?!#)[^)]*\)/gi, 'none');
  s = s.replace(/javascript:/gi, '').replace(/\s+xmlns:xlink\s*=\s*"[^"]*"/gi, '');
  return s;
}
const isCleanSvg = (svg) => !/<script|<foreignObject|<image|<img\b|<iframe|<object|<embed|\son[a-z]+\s*=|javascript:|@import|(?:xlink:)?href\s*=\s*["'](?!#)|url\(\s*['"]?(?!#)/i.test(svg);

// Distinct locations of a script, in order of first appearance; props of all scenes in that place (catalog only)
function locationsOf(script) {
  const seen = new Map();
  for (const s of (script && script.scenes) || []) {
    if (!s.location) continue;
    const cur = seen.get(s.location.id);
    if (!cur) seen.set(s.location.id, { ...s.location, props: [...(s.location.props || [])], texts: [s.text].filter(Boolean) });
    else {
      for (const p of s.location.props || []) if (!cur.props.includes(p) && cur.props.length < LOC.MAX_PROPS) cur.props.push(p);
      if (s.text) cur.texts.push(s.text);
    }
  }
  return [...seen.values()];
}

// The design a location is drawn with: the project's design (style profile palette, grain, vignette, format)
function sourceOf(design, audience, plan) {
  const d = design || {};
  const keep = ['style', 'quality', 'format', 'darkness', 'grain', 'vignette', 'pixel', 'characters'];
  return {
    design: Object.fromEntries(keep.filter((k) => d[k] !== undefined).map((k) => [k, d[k]])),
    audience: audience || 'Herkes',
    plan: plan ? { mood: plan.mood, palette: plan.palette, background: plan.background } : null,
  };
}

class LocationError extends Error {
  constructor(message, status, code) {
    super(message);
    this.userMessage = message;
    this.status = status;
    this.code = code;
  }
}

// projectDir(user, videoId) → the video's folder. reviseLocation({ location, motif, note, topic, texts }) → new fields
// (only for "Yeniden çiz" with a note; the LLM rewrites the place's description / props / light / time / background).
function createLocationStore({ projectDir, renderSvg = defaultRenderSvg, reviseLocation = null, log = console }) {
  const dir = (user, vid) => path.join(projectDir(user, vid), 'locations');
  const indexFile = (user, vid) => path.join(dir(user, vid), 'index.json');
  const fileOf = (user, vid, name) => (FILE_RE.test(String(name)) ? path.join(dir(user, vid), name) : null);

  function load(user, vid) {
    try { return JSON.parse(fs.readFileSync(indexFile(user, vid), 'utf8')); } catch { return {}; }
  }
  function save(user, vid, idx) {
    fs.mkdirSync(dir(user, vid), { recursive: true });
    const tmp = `${indexFile(user, vid)}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(idx, null, 2));
    fs.renameSync(tmp, indexFile(user, vid));
  }
  const rm = (user, vid, name) => { const f = fileOf(user, vid, name); if (f) fs.rmSync(f, { force: true }); };

  const definition = (e) => ({ id: e.id, name: e.name, description: e.description, props: e.props, lighting: e.lighting, time_of_day: e.time_of_day });
  // Draw this round's candidates from scratch (seed: video + location + round + candidate)
  function drawCandidates(user, vid, e) {
    for (const c of e.candidates || []) rm(user, vid, c.file);
    e.candidates = [];
    for (let k = 0; k < LOC.CANDIDATES; k++) {
      const seed = LOC.candidateSeed(vid, e.id, e.round, k);
      const file = `${e.id}.c${e.round}-${k}.svg`;
      const svg = sanitizeSvg(renderSvg({ location: definition(e), motif: e.motif, seed, ...e.source }));
      fs.writeFileSync(path.join(dir(user, vid), file), svg);
      e.candidates.push({ k, seed, file });
    }
    e.drawnAt = new Date().toISOString();
  }
  const signature = (l, motif) => JSON.stringify([l.id, l.description || '', l.lighting, l.time_of_day, motif]);
  const view = (vid, e) => ({
    id: e.id, name: e.name, description: e.description, props: e.props, lighting: e.lighting, time_of_day: e.time_of_day, motif: e.motif,
    status: e.status, redraws: e.redraws, redrawsLeft: Math.max(0, LOC.MAX_REDRAWS - e.redraws), maxRedraws: LOC.MAX_REDRAWS,
    approved: e.approved ? e.approved.k : null, notes: e.notes || [], propsSet: !!e.propsSet, propIds: LOC.cleanPropList(e.props || []).ids,
    candidates: (e.candidates || []).map((c) => ({ k: c.k, svg: `/api/videos/${vid}/locations/${c.file}?v=${encodeURIComponent(e.drawnAt || '')}` })),
  });

  // Every location of the script gets an entry with fresh candidates. Within the same video (revisions) a place
  // whose definition did not change keeps its state; places no longer in the script are removed with their files.
  function prepare(user, vid, script, { design, audience, plan, topic } = {}) {
    const idx = load(user, vid);
    const places = locationsOf(script);
    fs.mkdirSync(dir(user, vid), { recursive: true });
    const keepIds = new Set(places.map((l) => l.id));
    for (const id of Object.keys(idx)) {
      if (keepIds.has(id)) continue;
      for (const c of idx[id].candidates || []) rm(user, vid, c.file);
      rm(user, vid, `${id}.svg`);
      delete idx[id];
    }
    for (const loc of places) {
      const motif = LOC.motifOf(loc, plan && plan.background);
      const cur = idx[loc.id];
      const context = { topic: topic || '', texts: loc.texts.slice(0, 6) };
      if (cur && cur.signature === signature(loc, motif)) { cur.context = context; continue; }
      if (cur) { for (const c of cur.candidates || []) rm(user, vid, c.file); rm(user, vid, `${loc.id}.svg`); }
      const e = {
        id: loc.id, name: loc.name, description: loc.description || '', props: loc.props, lighting: loc.lighting, time_of_day: loc.time_of_day,
        motif, signature: signature(loc, motif), status: 'pending', round: 0, redraws: 0, candidates: [], approved: null, notes: [],
        source: sourceOf(design, audience, plan), context, createdAt: new Date().toISOString(),
      };
      drawCandidates(user, vid, e);
      idx[loc.id] = e;
    }
    save(user, vid, idx);
    return places.map((l) => view(vid, idx[l.id]));
  }

  function approve(user, vid, id, k = 0) {
    const idx = load(user, vid);
    const e = idx[id];
    if (!e) throw new LocationError('Mekân bulunamadı.', 404, 'NOT_FOUND');
    if (e.status === 'approved') return view(vid, e);
    const c = (e.candidates || []).find((x) => x.k === Number(k));
    if (!c) throw new LocationError('Bu aday bulunamadı; adaylardan birini seçin.', 400, 'BAD_CANDIDATE');
    fs.copyFileSync(path.join(dir(user, vid), c.file), path.join(dir(user, vid), `${e.id}.svg`));
    for (const x of e.candidates) rm(user, vid, x.file);
    e.approved = { k: c.k, seed: c.seed };
    e.candidates = [{ k: c.k, seed: c.seed, file: `${e.id}.svg` }];
    e.status = 'approved';
    e.updatedAt = new Date().toISOString();
    save(user, vid, idx);
    return view(vid, e);
  }

  // "Yeniden çiz": with a note the LLM first rewrites the place's definition from the note; then 2 new candidates.
  async function redraw(user, vid, id, { note } = {}) {
    const idx = load(user, vid);
    const e = idx[id];
    if (!e) throw new LocationError('Mekân bulunamadı.', 404, 'NOT_FOUND');
    if (e.redraws >= LOC.MAX_REDRAWS) {
      throw new LocationError(`"${e.name}" için yeniden çizim hakkı doldu (${LOC.MAX_REDRAWS}/${LOC.MAX_REDRAWS}). Gösterilen adaylardan birini onaylayın.`, 409, 'REDRAW_LIMIT');
    }
    const text = typeof note === 'string' ? note.trim().replace(/\s+/g, ' ').slice(0, MAX_NOTE) : '';
    if (text) {
      if (!reviseLocation) throw new LocationError('Notlu yeniden çizim şu an kullanılamıyor.', 503, 'NO_LLM');
      let r;
      try {
        r = await reviseLocation({ location: definition(e), motif: e.motif, note: text, topic: e.context && e.context.topic, texts: (e.context && e.context.texts) || [] });
      } catch (err) {
        log.error?.('[mekân] not uygulanamadı:', err.message);
        throw new LocationError('Not mekâna uygulanamadı. Notu kısaltıp tekrar deneyin ya da notsuz yeniden çizin.', 502, 'REVISE_FAILED');
      }
      for (const k of ['description', 'props', 'lighting', 'time_of_day']) if (r[k] !== undefined) e[k] = r[k];
      if (r.props !== undefined) e.propsSet = true; // notla değişen öğeler videoya da geçer (approvedMap → withPlaceProps)
      if (BACKGROUNDS[r.motif]) e.motif = r.motif;
      e.notes = [...(e.notes || []), text].slice(-LOC.MAX_REDRAWS);
    }
    e.redraws += 1;
    e.round += 1;
    e.status = 'pending';
    e.approved = null;
    rm(user, vid, `${e.id}.svg`);
    drawCandidates(user, vid, e);
    e.updatedAt = new Date().toISOString();
    save(user, vid, idx);
    return view(vid, e);
  }

  // Öğeleri kullanıcı yazar: yalnızca çizilebilen (katalogdaki) öğeler, en fazla MAX_PROPS. Liste değişince mekân
  // 2 yeni adayla yeniden çizilir; bu, yeniden çizim hakkından düşmez (yapay zekâ çağrısı yok). Onaylanmış mekân
  // değiştirilemez (render onaylı hâliyle başlamış olabilir). Eşlenmeyen yazı için hiçbir şey değişmez ve hangi yazının çizilemediği söylenir.
  function setProps(user, vid, id, props) {
    const idx = load(user, vid);
    const e = idx[id];
    if (!e) throw new LocationError('Mekân bulunamadı.', 404, 'NOT_FOUND');
    if (e.status === 'approved') throw new LocationError('Onaylanmış mekânın öğeleri değiştirilemez.', 409, 'ALREADY_APPROVED');
    if (!Array.isArray(props)) throw new LocationError('Öğeler bir liste olmalı.', 400, 'PROPS_INVALID');
    const r = LOC.cleanPropList(props, LOC.MAX_PROPS);
    if (r.unknown.length) {
      throw new LocationError(`Şu öğeler çizilemiyor: ${r.unknown.join(', ')}. Listedeki öğelerden seçin.`, 422, 'PROPS_UNKNOWN');
    }
    if (r.tooMany) throw new LocationError(`Bir mekânda en fazla ${LOC.MAX_PROPS} öğe olabilir.`, 400, 'PROPS_TOO_MANY');
    const same = e.propsSet && JSON.stringify(e.props || []) === JSON.stringify(r.ids);
    if (same) return view(vid, e);
    e.props = r.ids;
    e.propsSet = true;
    e.round += 1;
    e.status = 'pending';
    e.approved = null;
    rm(user, vid, `${e.id}.svg`);
    drawCandidates(user, vid, e);
    e.updatedAt = new Date().toISOString();
    save(user, vid, idx);
    return view(vid, e);
  }

  // What the renderer may draw: only approved candidates (their seed and the place's current definition)
  function approvedMap(user, vid, ids = null) {
    const out = {};
    for (const e of Object.values(load(user, vid))) {
      if (e.status !== 'approved' || !e.approved || (ids && !ids.includes(e.id))) continue;
      out[e.id] = { approved: true, seed: e.approved.seed, motif: e.motif, lighting: e.lighting, time_of_day: e.time_of_day, description: e.description, ...(e.propsSet ? { props: e.props || [] } : {}) };
    }
    return out;
  }
  const allApproved = (user, vid, ids) => { const idx = load(user, vid); return ids.every((id) => idx[id] && idx[id].status === 'approved'); };
  const list = (user, vid, ids = null) => Object.values(load(user, vid)).filter((e) => !ids || ids.includes(e.id)).map((e) => view(vid, e));

  return { prepare, approve, redraw, setProps, approvedMap, allApproved, list, fileOf, dir };
}

module.exports = { createLocationStore, locationsOf, sourceOf, sanitizeSvg, isCleanSvg, defaultRenderSvg, LocationError };
