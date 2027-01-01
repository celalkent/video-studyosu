// Gerçekçi Video: konu → senaryo (realPlan.js) → gerçek çekimler (Pexels, realFootage.js) istenirse ışın izlemeli 3B sahneler (modeller: realCast.js, çizim: realThree.js) ve kendi ürettiğimiz sahneler (realGen.js, sceneMaker.js) → ses → Remotion.
//   data/real/<kullanıcı>/<gr-…>.json (senaryo), <gr-…>.<dikey|yatay>.mp4 ve .jpg, klip-<grup>/ (seçimler ve kesilmiş klipler; iki dil ortak kullanır; taslak.json: durdurulan ya da yarım kalan video buradan sürer; uretim.json: ürettiğimiz resim ve klipler)
const fs = require('fs'), path = require('path'), crypto = require('crypto'), { execFileSync } = require('child_process');
const FOOTAGE = require('./realFootage'), THREE = require('./realThree'), ARCHIVE = require('./modelArchive');
const { SECONDS, LINE_MAX, TEXT_MAX, UC_MAX, URET_MAX, GORUNTU, LIMIT, cleanQuery, planReal, translateReal, pickClips, cleanPlan } = require('./realPlan');
const { serve, makeSound } = require('./brandVideo'), { VOICES, panelVoices, voiceOf, sameSource } = require('./inkVoices'), { checkVoice } = require('./inkVideo');
const { updateEnv, maskSecret } = require('./envFile'), { studioPublish } = require('./studioPublish');
const GEN = require('./witnessGen'), OWN = require('./realGen'), { makeScenes, stepper } = require('./sceneMaker'), LOCK = require('./gpuLock'), { placeMarks } = require('./realMarks'), { rateOf } = require('../remotion/real/look');

const ID_RE = /^gr-[a-f0-9]{16}$/, FORMATS = ['dikey', 'yatay'], MAX_TOPIC = 300, MAX_NOTE = 400, MARGIN = 1.5, FALLBACK = ['nature landscape', 'sky clouds', 'light bokeh'];
const LANG_NAME = { tr: 'Türkçe', en: 'İngilizce' }, KEEP_LINE = 'Şu anda bir gerçekçi video hazırlanıyor. Lütfen bitmesini bekleyin.';
const root = () => path.join(path.resolve(process.env.DATA_DIR || path.join(__dirname, '..', 'data')), 'real');
const dirOf = (user) => path.join(root(), String(user).replace(/[^\w.-]/g, '_')), fileOf = (user, id, ext = 'json') => path.join(dirOf(user), `${id}.${ext}`), clipDir = (user, grup) => path.join(dirOf(user), `klip-${grup}`);
const rm = (p) => { try { fs.rmSync(p, { recursive: true, force: true }); } catch { /* kullanımda olabilir */ } }, newId = () => `gr-${crypto.randomBytes(8).toString('hex')}`;
const writeJson = (f, o) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(`${f}.tmp`, JSON.stringify(o, null, 1)); fs.renameSync(`${f}.tmp`, f); };
function load(user, id) { if (!ID_RE.test(String(id))) return null; try { return JSON.parse(fs.readFileSync(fileOf(user, id), 'utf8')); } catch { return null; } }
const save = (user, v) => writeJson(fileOf(user, v.id), v);
function list(user) { let files = []; try { files = fs.readdirSync(dirOf(user)).filter((f) => /^gr-[a-f0-9]{16}\.json$/.test(f)); } catch { /* henüz yok */ } return files.map((f) => load(user, f.slice(0, -5))).filter(Boolean).sort((a, b) => b.created_at.localeCompare(a.created_at)); }
const loadShots = (user, grup) => JSON.parse(fs.readFileSync(path.join(clipDir(user, grup), 'secim.json'), 'utf8')), saveShots = (user, grup, o) => writeJson(path.join(clipDir(user, grup), 'secim.json'), o);
const guess = (text) => Math.max(2.5, text.split(/\s+/).length / 2.2 + 0.6), chosen = (s, f) => s[f]?.adaylar.find((c) => c.id === s[f].secili) || null;

// Yarım kalan videolar: senaryosu ve 3B modelleri hazır, ama henüz bitmiş videosu yok
const draftFile = (user, grup) => path.join(clipDir(user, grup), 'taslak.json');
function loadDraft(user, grup) { if (!/^[a-f0-9]{16}$/.test(String(grup))) return null; try { return JSON.parse(fs.readFileSync(draftFile(user, grup), 'utf8')); } catch { return null; } }
function drafts(user) { let D = []; try { D = fs.readdirSync(dirOf(user)).filter((f) => /^klip-[a-f0-9]{16}$/.test(f)).map((f) => loadDraft(user, f.slice(5))).filter(Boolean); } catch { /* henüz yok */ } if (!D.length) return []; const done = new Set(list(user).map((v) => v.grup)); return D.filter((d) => !done.has(d.v.grup)); }

// Kendi ürettiğimiz sahnelerin durumu: { [biçim]: [{ resim, klip, sure, uyari … }] }; iki dil ortak kullanır
const ownFile = (user, grup) => path.join(clipDir(user, grup), 'uretim.json'), loadOwn = (user, grup) => { try { return JSON.parse(fs.readFileSync(ownFile(user, grup), 'utf8')); } catch { return {}; } };
const OWN_SECONDS = 210, AI_NOTE = { tr: 'Bazı görüntüler yapay zekâ ile üretilmiştir.', en: 'Some visuals are AI-generated.' }, NOT_READY = 'Görüntü üretimi bu bilgisayarda kurulu değil. Windows ve NVIDIA ekran kartı gerekir; "npm run resim:setup" komutuyla kurulur (yaklaşık 37 GB).';
const gpuNeeded = (story) => story.cekimler.some((c) => c.uc || c.uret);

// Ses hazır, klipler hazır → çizim. onVideo(biçim, mp4, jpg) biten her video için çağrılır.
async function drawReal({ story, dir, tmp, wav, frames, shots, klipler, isaretler = [], format }, { onChild, onProgress, onVideo }) {
  const { renderComposition } = require('./render'), { makeCancelSignal } = require('@remotion/renderer'), { ffmpegPath } = require('../server/audio/media');
  const web = await serve(dir, wav), out = `${tmp}.${format}.mp4`, jpg = `${tmp}.${format}.jpg`, { cancelSignal, cancel } = makeCancelSignal(); onChild?.({ kill: cancel });
  try {
    await renderComposition('RealVideo', { cekimler: story.cekimler.map(({ metin, yazi, oynama }, i) => ({ metin, yazi: yazi || '', oynama: oynama || null, isaret: isaretler[i] || null })), dil: story.dil, klipler, shots, ton: story.ton, base: web.base, ses: `${web.base}/ses.wav`, altyazi: story.altyazi !== false, ortam: story.ortam !== true ? 0 : story.anlatim === false ? 0.075 : 0.022, format, frames }, out, { cancelSignal, crf: 24, onProgress: (p) => onProgress(Math.round(p * 100)) });
    const t = shots[0].from + Math.min(2, (shots[0].to - shots[0].from) * 0.7); execFileSync(ffmpegPath(), ['-v', 'error', '-y', '-ss', t.toFixed(2), '-i', out, '-frames:v', '1', '-c:v', 'mjpeg', '-q:v', '3', '-f', 'image2pipe', jpg], { windowsHide: true }); await onVideo(format, out, jpg);
  } finally { web.close(); rm(out); rm(jpg); }
}

function registerRealRoutes(app, deps = {}) {
  const F = { ...FOOTAGE, ...deps.footage }, T = { ...THREE, ...deps.three }, A = { ...ARCHIVE, ...deps.archive }, W = { ...GEN, ...deps.gen }, cast = deps.cast || require('./realCast').castScenes, sound = deps.sound || makeSound, draw = deps.draw || drawReal, voiceCheck = deps.sound ? async () => {} : checkVoice, isAdmin = deps.isAdmin || (() => true), jobs = new Map(); let running = null; (app.locals.isler ||= []).push(() => running);
  const err = (res, status, error) => res.status(status).json({ error }), stopped = () => new Error('durduruldu');
  const jobView = (j) => (j ? { id: j.id, kind: j.kind, status: j.status, progress: j.progress, konu: j.konu, adim: j.adim, adimlar: j.adimlar, kalan: j.kalan ?? null, sahne: j.sahne || null, sahneler: j.sahneler || null, error: j.error || null, videoId: j.videoId || null, startedAt: j.startedAt } : null);
  const summary = (v) => ({ id: v.id, konu: v.konu, baslik: v.story.baslik, sure: v.story.sure, dil: v.story.dil, formatlar: v.formatlar, created_at: v.created_at, updated_at: v.updated_at || v.created_at });
  const voices = panelVoices(), siblings = (user, v) => list(user).filter((x) => x.id !== v.id && x.grup === v.grup), options = (b, old = {}) => ({ muzik: b.muzik === undefined ? old.muzik !== false : b.muzik !== false, altyazi: b.altyazi === undefined ? old.altyazi !== false : b.altyazi !== false, anlatim: b.anlatim === undefined ? old.anlatim !== false : b.anlatim !== false, ortam: b.ortam === undefined ? old.ortam === true : b.ortam === true });
  const child = (job) => (c) => { job.child = c; if (job.stopped) c.kill(); }, ai = (job) => ({ chat: deps.chat, onChild: child(job) }), check = (job) => { if (job.stopped) throw stopped(); }, stage = (job, status, progress = 0, more = {}) => { if (!job.stopped) Object.assign(job, { status, progress, kalan: null, sahne: null }, more); };

  // 3B sahnelerin modelleri seçilir ve deneme kareleri denetlenir. Uygun modeli olmayan sahne gerçek çekime döner; bir hata videoyu durdurmaz.
  async function castThree(job, v, format) {
    if (!v.story.cekimler.some((c) => c.uc)) return; stage(job, 'sahne'); const dir = clipDir(job.user, v.grup); fs.mkdirSync(dir, { recursive: true });
    try { await cast(v.story, dir, { ...ai(job), check: () => check(job), format, find: A.find, pull: A.pull, still: T.renderStill, sheets: F.sheets, onProgress: (p) => { if (!job.stopped) job.progress = p; } }); } catch (e) { check(job); console.warn(`[gerçekçi] 3B model seçimi: ${e.message}`); for (const c of v.story.cekimler) delete c.uc; }
  }
  // Aday klipler bulunur ve Claude resimlere bakarak seçer. Claude yanıt vermezse en uygun aday kullanılır.
  // only: yalnız bu sahneye klip seçilir (3B sahnesi çizilemediğinde)
  async function choose(job, v, formats, only) {
    const C = v.story.cekimler, P = (() => { try { return loadShots(job.user, v.grup); } catch { return { sahneler: C.map(() => ({})), kesim: {} }; } })(), dir = clipDir(job.user, v.grup); fs.mkdirSync(dir, { recursive: true }); let n = 0; const take = (i, c) => (only === undefined ? !c.uc && !c.uret : i === only), total = formats.length * C.length; stage(job, 'klip');
    for (const f of formats) {
      const used = new Set(only === undefined ? [] : P.sahneler.map((s) => s[f]?.secili).filter(Boolean)), rows = [], found = new Map(), firsts = new Map(), merge = (a, b) => [...a, ...b.filter((c) => !a.some((m) => m.id === c.id))];
      for (const [i, c] of C.entries()) { check(job); if (take(i, c)) { const L = await F.candidates(c.arama, f, guess(c.metin)); rows.push({ i, list: L.length ? L : await F.candidates(FALLBACK, f, guess(c.metin)) }); } job.progress = Math.round((++n / total) * 60); }
      // Claude panolara bakar; hiçbirini beğenmediği sahne için verdiği yeni aramanın sonuçlarına da bakar (en çok üç tur)
      for (let tur = 0, ask = rows.filter((r) => r.list.length); tur < 3 && ask.length; tur++) {
        let picks = [], images = []; try { images = await F.sheets(ask, dir, { onBrowser: (b) => child(job)({ kill: () => b.close().catch(() => {}) }) }); check(job); picks = await pickClips(v.story, ask, { ...ai(job), images }); } catch (e) { check(job); console.warn(`[gerçekçi] klip seçimi: ${e.message}`); } finally { images.forEach(rm); }
        const next = []; for (const { i, list } of ask) { found.set(i, merge(found.get(i) || [], list)); const p = picks.find((x) => x.i === i); if (p?.k >= 0) firsts.set(i, list[p.k]); else if (p?.arama && tur < 2) { const more = (await F.candidates([p.arama], f, guess(C[i].metin))).filter((c) => !found.get(i).some((x) => x.id === c.id)); if (more.length) next.push({ i, list: more }); } }
        ask = next; check(job);
      }
      for (const { i, list } of rows) {
        const L = found.get(i) || list, first = firsts.get(i); if (!L.length) throw Object.assign(new Error('klip yok'), { userMessage: `${i + 1}. sahne için uygun görüntü bulunamadı. Konuyu biraz değiştirip tekrar deneyin.` });
        const pick = first && !used.has(first.id) ? first : L.find((c) => !used.has(c.id)) || L[0]; used.add(pick.id); P.sahneler[i][f] = { secili: pick.id, adaylar: [pick, ...L.filter((c) => c !== pick)].slice(0, 16) };
      }
      job.progress = Math.round(60 + ((formats.indexOf(f) + 1) / formats.length) * 40);
    }
    saveShots(job.user, v.grup, P);
  }
  // Çizim tarayıcının kapanması gibi geçici bir nedenle durursa yeniden denenir; çizilmiş kareler saklandığı için kaldığı yerden sürer
  async function drawThree(job, uc, out, o) {
    for (let n = 1; ; n++) try { return await T.renderScene(uc, out, o); } catch (e) { check(job); if (n === 3) { rm(`${out}.kareler`); throw e; } console.warn(`[gerçekçi] 3B çizim durdu, yeniden deneniyor: ${e.message}`); await new Promise((r) => { setTimeout(r, deps.bekle ?? 4000); }); check(job); }
  }
  // Kendi ürettiğimiz sahneler: stok görüntülere bakan Claude tarifi zenginleştirir, sonra resim → hareket → denetim. Yalnız eksikler üretilir.
  async function generate(job, v, f, P) {
    const C = v.story.cekimler, all = loadOwn(job.user, v.grup), st = (all[f] ||= C.map(() => ({}))), dir = clipDir(job.user, v.grup), scenes = C.map((c, i) => (c.uret && !chosen(P.sahneler[i], f) ? c.uret : null)), stop = () => check(job); if (!scenes.some(Boolean)) return st;
    const keep = () => { writeJson(ownFile(job.user, v.grup), all); const d = loadDraft(job.user, v.grup); if (d) writeJson(draftFile(job.user, v.grup), { ...d, v: { ...d.v, story: { ...d.v.story, cekimler: d.v.story.cekimler.map((c, i) => (C[i].uret ? { ...c, uret: C[i].uret } : c)) } } }); };
    const fresh = scenes.flatMap((u, i) => (u && !u.fikir && !st[i].resim && !st[i].vazgec ? [i] : [])), browser = { onBrowser: (b) => child(job)({ kill: () => b.close().catch(() => {}) }) };
    if (fresh.length && ready()) {
      stage(job, 'klip'); let images = []; try { const rows = []; for (const i of fresh) { check(job); const list = await F.candidates(C[i].arama, f, 3); if (list.length) rows.push({ i, list: list.slice(0, 6) }); } images = await F.sheets(rows, dir, browser); check(job); for (const { i, resim } of rows.length ? await OWN.enrich(v.story, rows, { ...ai(job), images }) : []) scenes[i].resim = resim; } catch (e) { check(job); console.warn(`[gerçekçi] stoktan fikir: ${e.message}`); } finally { images.forEach(rm); }
      check(job); for (const i of fresh) scenes[i].fikir = true; keep();
    }
    const twice = (work) => async (...a) => { try { return await work(...a); } catch (e) { check(job); if (e.code === 'BELLEK') throw e; console.warn(`[gerçekçi] üretim yeniden deneniyor: ${e.message}`); await new Promise((r) => { setTimeout(r, deps.bekle ?? 4000); }); check(job); return work(...a); } };
    return makeScenes({ scenes, st, dir, format: f, G: { ...W, drawImage: twice(W.drawImage), animate: twice(W.animate) }, tag: 'gerçekçi', prompt: (i, key) => OWN.framed(scenes[i], key), pick: (rows, images) => OWN.pickImages(v.story, rows, { ...ai(job), images }), inspect: (ids, images) => OWN.checkClips(v.story, ids, { ...ai(job), images }), keep, check: stop, child: child(job), stage: (...a) => stage(job, ...a), each: stepper((...a) => stage(job, ...a), stop), browser, onFail: (i, e) => { console.warn(`[gerçekçi] ${i + 1}. sahne üretilemedi: ${e.message}`); return e.code !== 'BELLEK' && v.goruntu !== 'uretim'; } });
  }
  // Denetimden geçemeyen sahnemizle seçilen stok yan yana konur; konu dışı stok bizimkinin yerine geçmez
  async function keepsOwn(job, v, i, s, stok, dir) {
    const browser = { onBrowser: (b) => child(job)({ kill: () => b.close().catch(() => {}) }) }, tmp = []; try { const L = W.clipStills(path.join(dir, s.klip), s.sure, path.join(dir, `kiyas-${i}`)), pano = path.join(dir, `kiyas-${i}.jpg`); tmp.push(...L, pano); const bizim = await W.board(L, pano, { yatay: false, ...browser }), S = await F.sheets([{ i, list: [stok] }], dir, browser); tmp.push(...S); check(job); return await OWN.prefersOwn(v.story, i, s.uyari, stok.ad, { ...ai(job), images: [bizim, ...S] }); } catch (e) { check(job); console.warn(`[gerçekçi] karşılaştırma: ${e.message}`); return false; } finally { tmp.forEach(rm); }
  }
  // Bir biçimin bütün kliplerini hazırlar; önceden kesilmiş ve yeterince uzun olanlar yeniden indirilmez
  async function gatherClips(job, v, f, shots) {
    let P = loadShots(job.user, v.grup); const dir = clipDir(job.user, v.grup), out = [], pickReal = async (i) => { await choose(job, v, [f], i); check(job); P = loadShots(job.user, v.grup); stage(job, 'indir'); }, own = await generate(job, v, f, P); check(job); stage(job, 'indir', 0);
    for (let i = 0; i < P.sahneler.length; i++) {
      check(job); const { uc, uret } = v.story.cekimler[i], made = uret && own[i]?.klip ? own[i] : null, weak = made?.kotu && v.goruntu !== 'uretim' && !P.sahneler[i][f]; if (!uc && (!made || weak) && !chosen(P.sahneler[i], f)) { await pickReal(i); if (weak && await keepsOwn(job, v, i, made, chosen(P.sahneler[i], f), dir)) { P.sahneler[i][f].secili = null; saveShots(job.user, v.grup, P); } check(job); } const c = chosen(P.sahneler[i], f), need = shots[i].to - shots[i].from + 0.3, three = uc && !c, ours = !c && !three, key = three ? `uc${i}-${f}` : ours ? `ur-${path.parse(made.klip).name}` : `${c.id}-${f}`, file = `${key}.mp4`, old = P.kesim[key];
      if (!(old && fs.existsSync(path.join(dir, file)) && (old.sure >= need || old.tam))) {
        if (three) { stage(job, 'uc', 0); try { P.kesim[key] = await drawThree(job, uc, path.join(dir, file), { format: f, seconds: need + 0.6, ton: v.story.ton, onChild: child(job), onProgress: (p, kalan) => { if (!job.stopped) Object.assign(job, { progress: p, kalan }); } }); } catch (e) { check(job); if (v.goruntu === 'uretim' && !ready()) throw e; console.warn(`[gerçekçi] ${i + 1}. sahne 3B çizilemedi, gerçek çekim kullanılıyor: ${e.message}`); await pickReal(i--); continue; } stage(job, 'indir'); }
        else if (ours) { const cut = await F.prepare(path.join(dir, made.klip), path.join(dir, file), f, need + MARGIN, { onChild: child(job) }); P.kesim[key] = { ...cut, tam: true }; }
        else { const raw = path.join(dir, `${key}.ham`), ac = new AbortController(); child(job)({ kill: () => ac.abort() }); try { await F.download(c.dosya, raw, { signal: ac.signal }); check(job); const cut = await F.prepare(raw, path.join(dir, file), f, need + MARGIN, { onChild: child(job) }); P.kesim[key] = { ...cut, tam: cut.sure < need + MARGIN }; } finally { rm(raw); } }
        check(job); saveShots(job.user, v.grup, P);
      }
      const k = P.kesim[key]; out.push({ dosya: file, sure: k.sure, lum: k.lum, sat: k.sat, ses: k.ses || 0, uc: three, uretim: ours && !made.kotu && !made.donuk }); job.progress = Math.round(((i + 1) / P.sahneler.length) * 100);
    }
    return out;
  }
  // İşaretlerin yeri klibe göre bir kez bulunur ve saklanır. Ölçü çizgisi yer istemez.
  async function marksOf(job, v, f, klipler, shots) {
    const C = v.story.cekimler, dir = clipDir(job.user, v.grup), P = loadShots(job.user, v.grup), keyOf = (i) => `${klipler[i].dosya}|${C[i].isaret.tur}|${C[i].isaret.ne}`, spots = (P.isaret ||= {}), need = C.map((_, i) => i).filter((i) => C[i].isaret && C[i].isaret.tur !== 'olcu'), todo = need.filter((i) => spots[keyOf(i)] === undefined), tmp = [];
    if (todo.length) try {
      const images = []; for (const i of todo) { const T0 = shots[i].to - shots[i].from, son = T0 * rateOf(klipler[i].sure, T0, C[i].oynama?.hiz), L = [0.05, son / 2, Math.max(0.1, son - 0.1)].map((at, k) => W.still(path.join(dir, klipler[i].dosya), path.join(dir, `isaret-${i}-${k}.jpg`), { at })), pano = path.join(dir, `isaret-${i}.jpg`); tmp.push(...L, pano); images.push(await W.board(L, pano, { yatay: f === 'yatay', onBrowser: (b) => child(job)({ kill: () => b.close().catch(() => {}) }) })); check(job); }
      for (const { i, yer, hata } of await placeMarks(v.story, todo, { ...ai(job), images })) if (!hata) spots[keyOf(i)] = yer; check(job); saveShots(job.user, v.grup, P);
    } catch (e) { check(job); console.warn(`[gerçekçi] işaretler: ${e.message}`); } finally { tmp.forEach(rm); }
    return C.map((c, i) => (!c.isaret ? null : c.isaret.tur === 'olcu' ? c.isaret : spots[keyOf(i)] ? { tur: c.isaret.tur, ...spots[keyOf(i)] } : null));
  }
  async function produce(job, v, formats, first) {
    await voiceCheck(v.story); check(job); fs.mkdirSync(dirOf(job.user), { recursive: true }); const tmp = path.join(dirOf(job.user), `${v.id}.yeni`), wav = `${tmp}.wav`; stage(job, 'voice', 0, { adim: first });
    try {
      const { frames, shots } = await sound(v.story, wav, { onChild: child(job), onProgress: (p) => { if (!job.stopped) job.progress = p; } }); check(job);
      for (const [i, format] of formats.entries()) {
        job.adim = first + i; const klipler = await gatherClips(job, v, format, shots); check(job); const isaretler = await marksOf(job, v, format, klipler, shots); check(job); stage(job, 'render');
        await draw({ story: v.story, dir: clipDir(job.user, v.grup), tmp, wav, frames, shots, klipler, isaretler, format }, { onChild: child(job), onProgress: (p) => { if (!job.stopped) job.progress = p; }, onVideo: (f, mp4, jpg) => {
          check(job); fs.renameSync(mp4, fileOf(job.user, v.id, `${f}.mp4`)); fs.renameSync(jpg, fileOf(job.user, v.id, `${f}.jpg`)); v.formatlar = FORMATS.filter((x) => x === f || v.formatlar.includes(x)); v.updated_at = new Date().toISOString(); save(job.user, v); job.videoId = job.videoId || v.id;
        } }).catch((e) => { throw Object.assign(e, { userMessage: e.userMessage || 'Video çizilirken bir hata oluştu. Lütfen tekrar deneyin.' }); });
      }
    } finally { rm(wav); rm(`${wav}.json`); }
  }
  function start(req, kind, konu, status, count, work, gpu = false) {
    const job = { id: crypto.randomBytes(8).toString('hex'), user: req.session.user, kind, konu, status, progress: 0, adim: 1, adimlar: count, startedAt: Date.now() }, free = gpu ? LOCK.hold('Gerçekçi Video') : null; running = job; jobs.set(job.user, job);
    work(job).then(() => { if (!job.stopped) Object.assign(job, { status: 'done', progress: 100 }); }).catch((e) => { if (job.stopped) return; console.error(`[gerçekçi] ${konu}: ${e.message}`); Object.assign(job, { status: 'error', error: e.userMessage || (['plan', 'translate'].includes(job.status) ? 'Senaryo yazılamadı (Claude yanıt vermedi ya da kullanım sınırı doldu). Biraz sonra tekrar deneyin.' : 'Video hazırlanırken bir hata oluştu. Lütfen tekrar deneyin.') }); }).finally(() => { job.child = null; free?.(); if (running === job) running = null; });
    return jobView(job);
  }
  async function translated(job, v, dil, formats, first) {
    stage(job, 'translate', 0, { adim: first }); const sesler = { ...v.story.sesler, [dil]: sameSource(v.story, dil) }, story = await translateReal(v.story, dil, ai(job)); check(job);
    const next = { ...v, id: newId(), formatlar: [], created_at: new Date().toISOString(), updated_at: undefined, story: { ...story, sesler, ses: sesler[dil], muzik: v.story.muzik, altyazi: v.story.altyazi, anlatim: v.story.anlatim, ortam: v.story.ortam } };
    await produce(job, next, formats, first); await yayin.pack(job, next);
  }
  // Senaryosu ve modelleri hazır videoyu bitirir. Taslak ilk iş bitene kadar durur; durdurulan ya da hata veren video buradan sürer.
  async function finish(job, { v, formats, both }) {
    writeJson(draftFile(job.user, v.grup), { v, formats, both }); let P = null; try { P = loadShots(job.user, v.grup); } catch { /* klipler henüz seçilmedi */ }
    if (!P || !formats.every((f) => v.story.cekimler.every((c, i) => c.uc || c.uret || P.sahneler[i][f]))) await choose(job, v, formats);
    await produce(job, v, formats, 1); await yayin.pack(job, v); if (both) { check(job); await translated(job, v, 'en', formats, formats.length + 1); } rm(draftFile(job.user, v.grup));
  }
  // Yayın metnine girmesi gereken satırlar: üretilmiş görüntü notu, klip sahipleri, 3B model lisansları
  function credits(user, v) {
    let P; try { P = loadShots(user, v.grup); } catch { P = { sahneler: v.story.cekimler.map(() => ({})) }; }
    const made = loadOwn(user, v.grup), klip = P.sahneler.map((s) => Object.fromEntries(v.formatlar.map((f) => [f, chosen(s, f)]))), used = klip.flatMap((k) => Object.values(k)).filter(Boolean);
    const kaynak = [...['Pexels', 'Pixabay'].map((ad) => { const K = [...new Set(used.filter((c) => (c.kaynak || 'Pexels') === ad).map((c) => c.kisi).filter(Boolean))]; return K.length && `${v.story.dil === 'en' ? 'Footage' : 'Görüntüler'}: ${ad} (${K.join(', ')})`; }), ...T.credits(v.story.cekimler.map((c, i) => (c.uc && v.formatlar.some((f) => !klip[i][f]) ? c.uc : null)).filter(Boolean))].filter(Boolean).join('\n');
    return [v.story.cekimler.some((c, i) => c.uret && v.formatlar.some((f) => !klip[i][f] && made[f]?.[i]?.klip)) ? AI_NOTE[v.story.dil] : '', kaynak].filter(Boolean).join('\n\n');
  }
  const yayin = studioPublish(app, '/api/real', { load, fileOf, chat: deps.publishChat || deps.chat, source: (v, dil, user) => ({ topic: v.konu, title: v.story.baslik, narration: v.story.cekimler.map((c) => c.metin).join(' '), format: v.formatlar[0], ek: credits(user, v) }) });
  const busy = (res, gpu) => (running ? err(res, 409, KEEP_LINE) : gpu && LOCK.busy() ? err(res, 409, LOCK.line()) : null);
  const ready = () => !!(require('./realFootage').active().length || deps.footage);

  app.get('/api/real', async (req, res) => res.json({ videos: list(req.session.user).map(summary), yarim: running?.user === req.session.user ? [] : drafts(req.session.user).map((d) => ({ id: d.v.grup, konu: d.v.konu, baslik: d.v.story.baslik, adimlar: steps(d), created_at: d.v.created_at })), voices, seconds: SECONDS, hazir: ready(), yonetici: isAdmin(req.session.user), uc: await T.status(), ucSinir: UC_MAX, uretim: { hazir: W.status().hazir, sinir: URET_MAX, enAz: Object.fromEntries(SECONDS.map((n) => [n, LIMIT[n][0]])), saniye: OWN_SECONDS }, ucArsiv: !!process.env[A.SKETCHFAB.env] }));
  // Ayarlar sayfası: anahtarın kendisi asla gönderilmez, yalnız maskeli ipucu
  const S = { ...require('./realFootage').SOURCES, sketchfab: A.SKETCHFAB }, { sourceOf, active } = require('./realFootage'), envOpt = deps.envFile ? { file: deps.envFile } : undefined;
  const keyState = (req) => { const yonetici = isAdmin(req.session.user); return { var: active().length > 0, yonetici, kaynaklar: Object.entries(S).map(([id, k]) => ({ id, ad: k.ad, var: !!process.env[k.env], ipucu: yonetici ? maskSecret(process.env[k.env]) : '' })) }; };
  app.get('/api/real/key', (req, res) => res.json(keyState(req)));
  app.delete('/api/real/key/:kaynak', (req, res) => { if (!isAdmin(req.session.user)) return err(res, 403, 'Bu ayarı yalnızca yönetici değiştirebilir.'); if (!Object.hasOwn(S, req.params.kaynak)) return err(res, 404, 'Kaynak bulunamadı.'); updateEnv({ [S[req.params.kaynak].env]: '' }, envOpt); res.json(keyState(req)); });
  app.post('/api/real/key', async (req, res) => {
    if (!isAdmin(req.session.user)) return err(res, 403, 'Anahtarı yalnız yönetici girebilir.'); const key = String(req.body?.key || '').trim(), kaynak = A.SKETCHFAB.re.test(key) ? 'sketchfab' : sourceOf(key); if (!kaynak) return err(res, 400, 'Anahtar eksik ya da hatalı görünüyor. Pixabay, Pexels ya da Sketchfab sayfasından tamamını kopyalayın.');
    try { if (kaynak === 'sketchfab') await A.checkKey(key); else await F.search('nature', 'yatay', { key, count: 3 }); } catch (e) { return err(res, 400, e.userMessage || 'Anahtar denenemedi.'); } updateEnv({ [S[kaynak].env]: key }, envOpt); res.json(keyState(req));
  });
  app.post('/api/real', async (req, res) => {
    const b = req.body || {}, one = (x) => String(x || '').replace(/\s+/g, ' ').trim(), konu = one(b.konu), not = one(b.not), sure = Number(b.sure) || 45, both = b.dil === 'ikisi', dil = b.dil === 'en' ? 'en' : 'tr', formats = b.format === 'ikisi' ? FORMATS : [b.format || 'dikey'], goruntu = b.goruntu || 'stok';
    if (konu.length < 3 || konu.length > MAX_TOPIC) return err(res, 400, `Konu 3-${MAX_TOPIC} karakter olmalı.`); if (not.length > MAX_NOTE) return err(res, 400, `Not en fazla ${MAX_NOTE} karakter olabilir.`); if (!SECONDS.includes(sure)) return err(res, 400, 'Süre 30, 45, 60 ya da 90 saniye olmalı.'); if (!formats.every((f) => FORMATS.includes(f))) return err(res, 400, 'Seçilen video biçimi bulunamadı.');
    for (const d of ['tr', 'en']) if (b.sesler?.[d] && !VOICES[d].some((v) => v.id === b.sesler[d])) return err(res, 400, 'Seçilen ses bulunamadı. Sayfayı yenileyip tekrar seçin.'); if (!GORUNTU.includes(goruntu)) return err(res, 400, 'Seçilen görüntü kaynağı bulunamadı.'); if (goruntu !== 'stok' && !W.status().hazir) return err(res, 400, NOT_READY); if (goruntu !== 'uretim' && !ready()) return err(res, 400, 'Önce ücretsiz Pixabay ya da Pexels anahtarınızı girin.');
    const uc = b.uc === true; if (uc && !(await T.status()).hazir) return err(res, 400, '3B sahneler bu bilgisayarda çizilemiyor. Seçeneği kapatıp tekrar deneyin.'); const gpu = uc || goruntu !== 'stok'; if (busy(res, gpu)) return;
    const id = newId(), grup = id.slice(3), user = req.session.user, sesler = { tr: voiceOf('tr', b.sesler?.tr).id, en: voiceOf('en', b.sesler?.en).id };
    res.status(202).json({ job: start(req, 'create', konu, 'plan', formats.length * (both ? 2 : 1), async (job) => {
      try {
        const story = await planReal({ konu, not, sure, dil, uc, goruntu }, ai(job)); check(job);
        const v = { id, grup, konu, not, goruntu, formatlar: [], created_at: new Date().toISOString(), story: { ...story, sesler, ses: sesler[dil], ...options(b) } }; await castThree(job, v, formats[0]); check(job); if (goruntu === 'uretim') for (const [i, c] of v.story.cekimler.entries()) if (!c.uc && !c.uret) { c.uret = await OWN.recipe(v.story, i, '', ai(job)); check(job); } await finish(job, { v, formats, both });
      } finally { if (!loadDraft(user, grup) && !list(user).some((x) => x.grup === grup)) rm(clipDir(user, grup)); }
    }, gpu) });
  });
  const half = (req, res) => { const d = drafts(req.session.user).find((x) => x.v.grup === req.params.grup); if (!d) err(res, 404, 'Yarım kalan video bulunamadı.'); return d; }, steps = (d) => d.formats.length * (d.both ? 2 : 1);
  app.post('/api/real/yarim/:grup', (req, res) => { const d = half(req, res); if (!d) return; const gpu = gpuNeeded(d.v.story); if (busy(res, gpu)) return; res.status(202).json({ job: start(req, 'create', d.v.konu, 'klip', steps(d), (job) => finish(job, d), gpu) }); });
  app.delete('/api/real/yarim/:grup', (req, res) => { const d = half(req, res); if (!d) return; if (running?.user === req.session.user) return err(res, 409, KEEP_LINE); rm(clipDir(req.session.user, d.v.grup)); res.json({ ok: true }); });
  app.get('/api/real/job', (req, res) => res.json({ job: jobView(jobs.get(req.session.user)) }));
  app.post('/api/real/job/cancel', (req, res) => { const j = jobs.get(req.session.user); if (!j || j !== running) return err(res, 409, 'Çalışan bir gerçekçi video işi yok.'); j.stopped = true; j.status = 'cancelled'; j.child?.kill(); res.json({ ok: true }); });

  const own = (req, res) => { const v = load(req.session.user, req.params.id); if (!v) err(res, 404, 'Video bulunamadı.'); return v; }, thumb = (c) => c && { id: c.id, ad: c.ad, sure: c.sure, kapak: c.kapak, sayfa: c.sayfa, kisi: c.kisi, kaynak: c.kaynak || 'Pexels' };
  app.post('/api/real/:id/translate', (req, res) => {
    const v = own(req, res); if (!v) return; const dil = v.story.dil === 'en' ? 'tr' : 'en'; if (siblings(req.session.user, v).some((x) => x.story.dil === dil)) return err(res, 409, `Bu videonun ${LANG_NAME[dil]} sürümü zaten var.`); const gpu = gpuNeeded(v.story); if (busy(res, gpu)) return;
    res.status(202).json({ job: start(req, 'translate', v.konu, 'translate', v.formatlar.length, (job) => translated(job, v, dil, v.formatlar, 1), gpu) });
  });
  app.post('/api/real/:id/format', (req, res) => {
    const v = own(req, res); if (!v) return; const f = req.body?.format; if (!FORMATS.includes(f)) return err(res, 400, 'Seçilen video biçimi bulunamadı.'); if (v.formatlar.includes(f)) return err(res, 409, 'Bu biçim zaten var.'); const gpu = gpuNeeded(v.story); if (busy(res, gpu)) return;
    res.status(202).json({ job: start(req, 'format', v.konu, 'klip', 1, async (job) => { if (!loadShots(job.user, v.grup).sahneler.every((s, i) => s[f] || v.story.cekimler[i].uc || v.story.cekimler[i].uret)) await choose(job, v, [f]); await produce(job, v, [f], 1); }, gpu) });
  });
  // Bir sahneyi yeniden (ya da ilk kez) kendimiz üretiriz. Klipler ortak olduğu için öteki dilin senaryosu da güncellenir.
  async function remake(job, v, { sahne: i, istek = '' }) {
    const c = v.story.cekimler[i], not = String(istek).trim(); if (not || !c.uret) { stage(job, 'plan'); c.uret = { ...await OWN.recipe(v.story, i, not, ai(job)), fikir: true }; check(job); } delete c.uc;
    const all = loadOwn(job.user, v.grup), dir = clipDir(job.user, v.grup), P = loadShots(job.user, v.grup); for (const f of Object.keys(all)) { for (const k of ['resim', 'klip']) if (all[f][i][k]) rm(path.join(dir, all[f][i][k])); all[f][i] = {}; } writeJson(ownFile(job.user, v.grup), all); for (const q of Object.values(P.sahneler[i])) q.secili = null; saveShots(job.user, v.grup, P);
    for (const x of [load(job.user, v.id), ...siblings(job.user, v)]) { const y = x.story.cekimler[i]; y.uret = c.uret; delete y.uc; save(job.user, x); }
  }
  // Bir sahne için yeni klip arar; bulunanlar sahnenin adaylarına eklenir
  app.post('/api/real/:id/search', async (req, res) => {
    const v = own(req, res); if (!v) return; const i = Number(req.body?.sahne), f = req.body?.format, q = cleanQuery(req.body?.arama), c = v.story.cekimler[i]; if (!Number.isInteger(i) || !c || !v.formatlar.includes(f)) return err(res, 400, 'Sahne bulunamadı.'); if (q.length < 3) return err(res, 400, 'Aranacak sözcüğü İngilizce yazın (en az 3 harf).'); if (running) return err(res, 409, KEEP_LINE);
    try { const L = await F.candidates([q], f, guess(c.metin), { want: 12 }), P = loadShots(req.session.user, v.grup), s = P.sahneler[i][f] || { secili: null, adaylar: [] }, keep = s.adaylar.filter((x) => x.id === s.secili); s.adaylar = [...keep, ...L.filter((x) => !keep.some((k) => k.id === x.id)), ...s.adaylar.filter((x) => !keep.includes(x) && !L.some((k) => k.id === x.id))].slice(0, 40); P.sahneler[i][f] = s; saveShots(req.session.user, v.grup, P); res.json({ adaylar: L.map(thumb) }); } catch (e) { err(res, 502, e.userMessage || 'Arama yapılamadı. Biraz sonra tekrar deneyin.'); }
  });
  // Metinleri, klipleri, sesi, müziği ya da altyazıyı değiştirip yeniden çizer (Claude yalnız yeniden üretilen sahnelere ve yeni klipteki işaretlerin yerine bakar)
  app.post('/api/real/:id/render', (req, res) => {
    const v = own(req, res); if (!v) return; const b = req.body || {}, C = v.story.cekimler, user = req.session.user, yenile = Array.isArray(b.yenile) ? b.yenile : [], gpu = gpuNeeded(v.story) || yenile.length > 0; if (busy(res, gpu)) return; if (!Array.isArray(b.cekimler) || b.cekimler.length !== C.length) return err(res, 400, 'Sahne listesi videoyla uyuşmuyor. Sayfayı yenileyip tekrar deneyin.'); if (b.ses && !VOICES[v.story.dil].some((x) => x.id === b.ses)) return err(res, 400, 'Seçilen ses bulunamadı. Sayfayı yenileyip tekrar seçin.');
    for (const y of yenile) { if (!Number.isInteger(y?.sahne) || !C[y.sahne]) return err(res, 400, 'Yenilenecek sahne bulunamadı.'); if (String(y.istek || '').length > MAX_NOTE) return err(res, 400, `Not en fazla ${MAX_NOTE} karakter olabilir.`); } if (yenile.length && !W.status().hazir) return err(res, 400, NOT_READY);
    let story; try { story = cleanPlan({ ...v.story, cekimler: C.map((c, i) => ({ ...c, metin: b.cekimler[i]?.metin, yazi: b.cekimler[i]?.yazi, oynama: b.cekimler[i]?.oynama === undefined ? c.oynama : b.cekimler[i].oynama })) }, v.story, { strict: false }); } catch (e) { return err(res, 400, `${e.message}.`); }
    const P = loadShots(user, v.grup); for (const s of Array.isArray(b.secim) ? b.secim : []) { const q = P.sahneler[s?.sahne]?.[s?.format]; if (s?.klip === null && (C[s?.sahne]?.uc || C[s?.sahne]?.uret)) { if (q) { q.secili = null; const all = loadOwn(user, v.grup); if (all[s.format]?.[s.sahne]?.vazgec) { all[s.format][s.sahne] = {}; writeJson(ownFile(user, v.grup), all); } } continue; } if (!q || !q.adaylar.some((c) => c.id === s.klip)) return err(res, 400, 'Seçilen klip bulunamadı. Klibi yeniden seçin.'); q.secili = s.klip; } saveShots(user, v.grup, P);
    const ses = b.ses || v.story.ses; res.status(202).json({ job: start(req, 'render', v.konu, yenile.length ? 'plan' : 'voice', v.formatlar.length, async (job) => { const next = { ...v, story: { ...story, ses, sesler: { ...v.story.sesler, [v.story.dil]: ses }, ...options(b, v.story) } }; for (const y of yenile) await remake(job, next, y); await produce(job, next, v.formatlar, 1); }, gpu) });
  });
  app.get('/api/real/:id', (req, res) => {
    const v = own(req, res); if (!v) return; let P; try { P = loadShots(req.session.user, v.grup); } catch { P = { sahneler: v.story.cekimler.map(() => ({})) }; }
    const made = loadOwn(req.session.user, v.grup), klip = P.sahneler.map((s) => Object.fromEntries(v.formatlar.map((f) => [f, thumb(chosen(s, f))])));
    res.json({ ...summary(v), not: v.not, uretim: W.status().hazir, voices: voices[v.story.dil], ses: v.story.ses, muzik: v.story.muzik !== false, altyazi: v.story.altyazi !== false, anlatim: v.story.anlatim !== false, ortam: v.story.ortam === true, aciklama: [v.story.aciklama, credits(req.session.user, v)].filter(Boolean).join('\n\n'), sinir: { metin: LINE_MAX, yazi: TEXT_MAX }, diger: siblings(req.session.user, v).map((x) => ({ id: x.id, dil: x.story.dil })), cekimler: v.story.cekimler.map((c, i) => ({ metin: c.metin, yazi: c.yazi || '', tarif: c.tarif, arama: c.arama?.[0] || '', uc: c.uc ? { ad: T.asScene(c.uc).nesneler.map((n) => n.ad).join(', ') } : null, uret: c.uret ? Object.fromEntries(v.formatlar.map((f) => [f, { var: !!made[f]?.[i]?.klip, uyari: made[f]?.[i]?.uyari || '' }])) : null, isaret: c.isaret || null, oynama: c.oynama || null, klip: klip[i], adaylar: Object.fromEntries(v.formatlar.map((f) => [f, (P.sahneler[i][f]?.adaylar || []).slice(0, 12).map(thumb)])) })) });
  });
  app.get('/api/real/:id/scene/:n', (req, res) => { const v = own(req, res); if (!v) return; const s = loadOwn(req.session.user, v.grup)[req.query.f === 'yatay' ? 'yatay' : 'dikey']?.[Number(req.params.n)], p = s?.resim && path.join(clipDir(req.session.user, v.grup), path.basename(s.resim)); if (!p || !fs.existsSync(p)) return err(res, 404, 'Resim bulunamadı.'); res.type('image/png').sendFile(p, { headers: { 'Cache-Control': 'private, no-cache' } }); });
  const file = (ext, type) => (req, res) => {
    const v = own(req, res); if (!v) return; const f = v.formatlar.includes(req.query.f) ? req.query.f : v.formatlar[0], p = fileOf(req.session.user, v.id, `${f}.${ext}`); if (!fs.existsSync(p)) return err(res, 404, 'Dosya bulunamadı.');
    if (req.query.download) res.setHeader('Content-Disposition', `attachment; filename="${v.id}-${f}.${ext}"; filename*=UTF-8''${encodeURIComponent(`${v.story.baslik} (${f}).${ext}`)}`); res.type(type).sendFile(p, { headers: { 'Cache-Control': 'private, no-cache' } });
  };
  app.get('/api/real/:id/video', file('mp4', 'video/mp4')); app.get('/api/real/:id/poster', file('jpg', 'image/jpeg'));
  app.delete('/api/real/:id', (req, res) => {
    const v = own(req, res), user = req.session.user; if (!v) return; if (running && running.user === user) return err(res, 409, 'Şu anda bir video hazırlanıyor; önce işi durdurun ya da bitmesini bekleyin.');
    rm(fileOf(user, v.id)); yayin.drop(user, v.id); for (const f of FORMATS) for (const e of ['mp4', 'jpg']) rm(fileOf(user, v.id, `${f}.${e}`)); if (!siblings(user, v).length) rm(clipDir(user, v.grup)); res.json({ ok: true });
  });
}
module.exports = { registerRealRoutes, drawReal, load, list };
