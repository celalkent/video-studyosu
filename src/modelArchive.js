// 3B model arşivi: Poly Haven (CC0), Sketchfab (yalnız CC0 ve CC BY, anahtar girilmişse) ve Khronos'un araç modeli. Arama, seçme süzgeci, indirme ve atıf.
// İnen dosyalar data/3b-varlik içinde saklanır; Sketchfab'in indirme adresi 300 saniyede öldüğü için saklanmaz.
const fs = require('fs'), path = require('path'), crypto = require('crypto');

const store = () => path.join(path.resolve(process.env.DATA_DIR || path.join(__dirname, '..', 'data')), '3b-varlik'), MB = 2 ** 20;
const API = 'https://api.polyhaven.com', SF = 'https://api.sketchfab.com/v3', MAX_FACES = 400_000, MAX_BYTES = 120 * MB, MIN_TEXTURE = 1024;
const HOSTS = /^(api\.polyhaven\.com|dl\.polyhaven\.org|raw\.githubusercontent\.com|api\.sketchfab\.com|sketchfab-prod-media\.s3(\.[a-z0-9-]+)?\.amazonaws\.com)$/;
const SKETCHFAB = { ad: 'Sketchfab', env: 'SKETCHFAB_API_TOKEN', re: /^[a-f0-9]{32}$/ }, LICENSES = { 'CC Attribution': 'CC BY 4.0', 'CC0 Public Domain': 'CC0' };
const CAR_DIR = 'https://raw.githubusercontent.com/KhronosGroup/glTF-Sample-Assets/main/Models/CarConcept', CAR = { model: 'araba', ad: 'Car Concept', kapak: `${CAR_DIR}/screenshot/screenshot.jpg`, kaynak: 'Khronos', kisi: 'Khronos Group', lisans: 'CC BY 4.0', sayfa: 'https://github.com/KhronosGroup/glTF-Sample-Assets', yuz: 213_347 }, CAR_TAGS = 'red concept sports car automobile vehicle supercar modern';
const rm = (p) => { try { fs.rmSync(p, { force: true }); } catch { /* kullanımda olabilir */ } }, fail = (m, userMessage) => Object.assign(new Error(m), userMessage ? { userMessage } : {});
const redact = (e, key) => fail(key ? String(e.message).replaceAll(key, '***') : e.message, e.userMessage);

async function get(url, { fetchImpl = fetch, headers = {}, signal } = {}) {
  const u = new URL(url); if (u.protocol !== 'https:' || !HOSTS.test(u.hostname)) throw fail(`izin verilmeyen adres: ${u.hostname}`);
  const r = await fetchImpl(u.href, { headers: { 'User-Agent': 'video-tool/1.0', ...headers }, signal: AbortSignal.any([AbortSignal.timeout(300_000), ...(signal ? [signal] : [])]), redirect: 'error' }); if (!r.ok) throw fail(`${u.hostname} ${r.status}`); return r;
}
// Dosyayı bir kez indirir. head verilirse dosya o baytlarla başlamalıdır. Yarım ya da bozuk dosya kalmaz.
async function keep(url, rel, { head, ...o } = {}) {
  const f = path.join(store(), rel); if (!path.resolve(f).startsWith(path.resolve(store()) + path.sep)) throw fail(`geçersiz yol: ${rel}`); if (fs.existsSync(f)) return rel;
  const r = await get(url, o), big = () => fail('dosya çok büyük'); if (Number(r.headers.get('content-length')) > MAX_BYTES) throw big(); const parts = []; let n = 0; for await (const d of r.body) { n += d.length; if (n > MAX_BYTES) throw big(); parts.push(d); }
  const b = Buffer.concat(parts); if (head && b.subarray(0, head.length).toString('latin1') !== head) throw fail(`inen dosya ${head} değil`); const tmp = `${f}.${crypto.randomBytes(4).toString('hex')}`; fs.mkdirSync(path.dirname(f), { recursive: true }); try { fs.writeFileSync(tmp, b); fs.renameSync(tmp, f); } finally { rm(tmp); } return rel;
}

// --- arama ---
const SKIP = new Set('a an and at by in of on the with for very'.split(' ')), stem = (w) => w.replace(/ies$/, 'y').replace(/([^s])s$/, '$1').replace(/(...)ing$/, '$1'), wordsOf = (s) => String(s).toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 1 && !SKIP.has(w)).map(stem);
// Çekimde tek başına nesne olarak durmayan parça setleri ve modern silahlar
const DROP_ID = /^Camera_01$|^modular_|_set_0|cigar|pistol|rifle|grenade|ammo/;
const REPLICA = /\b(statue|figurine|sculpture|toy|miniature|lego|low ?poly|cartoon|stylized|voxel)\b/i;
// Aramanın son sözcüğü nesnenin adıdır ("old pocket watch" → watch). Dönüş: [0-1 uygunluk, ad geçiyor mu]
function match(q, ad, tags) { const Q = [...new Set(wordsOf(q))], A = new Set(wordsOf(`${ad} ${tags}`)); if (!Q.length) return [0, false]; const s = Q.filter((w) => A.has(w)).length / Q.length - (REPLICA.test(ad) && !REPLICA.test(q) ? 0.4 : 0); return [s, A.has(Q.at(-1))]; }

const lists = new WeakMap();
async function polyList(fetchImpl) {
  if (lists.has(fetchImpl)) return lists.get(fetchImpl); const f = path.join(store(), 'poly-liste.json');
  try { const o = await (await get(`${API}/assets?type=models`, { fetchImpl })).json(), L = Object.entries(o).filter(([id, a]) => /^\w+$/.test(id) && !DROP_ID.test(id) && a.polycount < MAX_FACES && !a.categories.includes('firearms')).map(([id, a]) => ({ id, ad: String(a.name).slice(0, 60), tags: [...a.tags, ...a.categories.filter((c) => !c.startsWith('collection'))].join(' '), yuz: a.polycount })); fs.mkdirSync(store(), { recursive: true }); fs.writeFileSync(f, JSON.stringify(L)); lists.set(fetchImpl, L); return L; } catch (e) { console.warn(`[3b] Poly Haven listesi: ${e.message}`); try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return []; } }
}
const fromPoly = (a) => ({ model: a.id, ad: a.ad, kapak: `https://cdn.polyhaven.com/asset_img/thumbs/${a.id}.png?width=420&height=420`, kaynak: 'Poly Haven', kisi: '', lisans: 'CC0', sayfa: `https://polyhaven.com/a/${a.id}`, yuz: a.yuz });
const httpsAt = (u, host) => { try { const x = new URL(u); return x.protocol === 'https:' && (x.hostname === host || x.hostname.endsWith(`.${host}`)) ? x.href : null; } catch { return null; } };
function fromSketchfab(m) {
  const glb = [m.archives?.glb].flat().filter(Boolean).sort((a, b) => b.size - a.size)[0], lisans = LICENSES[m.license?.label], pic = (m.thumbnails?.images || []).filter((x) => x.width >= 250).sort((a, b) => a.width - b.width)[0], kapak = httpsAt(pic?.url, 'sketchfab.com'), sayfa = httpsAt(m.viewerUrl, 'sketchfab.com');
  if (!SKETCHFAB.re.test(m.uid) || !lisans || !glb || !kapak || !sayfa || m.isAgeRestricted !== false || m.isDownloadable === false || (m.categories || []).some((c) => ['characters-creatures', 'people'].includes(c.name))) return null;
  if (glb.size > MAX_BYTES || Math.max(glb.faceCount || 0, m.faceCount || 0) > MAX_FACES || !glb.textureCount || glb.textureMaxResolution < MIN_TEXTURE) return null;
  return { model: `sf-${m.uid}`, ad: String(m.name).replace(/\p{Extended_Pictographic}/gu, '').replace(/\s+/g, ' ').trim().slice(0, 80), kapak, kaynak: 'Sketchfab', kisi: String(m.user?.displayName || m.user?.username || '').slice(0, 80), lisans, sayfa, yuz: glb.faceCount || m.faceCount || 0, tags: (m.tags || []).map((t) => t.name).join(' '), begeni: m.likeCount || 0 };
}
async function sketchfab(q, fetchImpl) {
  const key = process.env[SKETCHFAB.env]; if (!key) return [];
  const R = await Promise.allSettled(['by', 'cc0'].map(async (license) => (await (await get(`${SF}/search?${new URLSearchParams({ type: 'models', q, downloadable: 'true', license, max_face_count: String(MAX_FACES), count: '24' })}`, { fetchImpl })).json()).results || []));
  for (const r of R) if (r.status === 'rejected') console.warn(`[3b] Sketchfab araması: ${redact(r.reason, key).message}`); const seen = new Set(); return R.flatMap((r) => (r.status === 'fulfilled' ? r.value : [])).map(fromSketchfab).filter((m) => m && !seen.has(m.model) && seen.add(m.model));
}
// Aramaya uyan modeller, en uygunu önde. Bir arşiv yanıt vermezse öteki yine kullanılır.
async function find(ara, { fetchImpl = fetch, want = 5 } = {}) {
  const [P, S] = await Promise.all([polyList(fetchImpl), sketchfab(ara, fetchImpl)]), out = [], [car, isCar] = match(ara, CAR.ad, CAR_TAGS); if (isCar && car >= 0.6) out.push([car, CAR]);
  for (const a of P) { const [s, noun] = match(ara, a.ad, a.tags); if (noun && (s >= 0.5 || (REPLICA.test(a.ad) && s > 0.2))) out.push([s + 0.1, fromPoly(a)]); }
  for (const { tags, begeni, ...m } of S) { const [s, noun] = match(ara, m.ad, tags); out.push([(noun ? s : s - 0.4) + Math.min(begeni, 400) / 1600, m]); }
  return out.sort((a, b) => b[0] - a[0]).slice(0, want).map((x) => x[1]);
}

// --- indirme ---
async function pull(model, { fetchImpl = fetch, signal } = {}) {
  const o = { fetchImpl, signal }, id = String(model); if (id === CAR.model) return keep(`${CAR_DIR}/glTF-Binary/CarConcept.glb`, 'model/araba.glb', { ...o, head: 'glTF' });
  if (/^sf-[a-f0-9]{32}$/.test(id)) {
    const rel = `model/${id}.glb`, key = process.env[SKETCHFAB.env]; if (fs.existsSync(path.join(store(), rel))) return rel; if (!key) throw fail('Sketchfab anahtarı yok');
    try { const d = await (await get(`${SF}/models/${id.slice(3)}/download`, { ...o, headers: { Authorization: `Token ${key}` } })).json(); if (!d.glb?.url) throw fail('glb dosyası yok'); if (d.glb.size > MAX_BYTES) throw fail('dosya çok büyük'); return await keep(d.glb.url, rel, { ...o, head: 'glTF' }); } catch (e) { throw redact(e, key); }
  }
  if (!/^[a-z0-9]\w*$/i.test(id)) throw fail('geçersiz model'); const rel = `model/${id}/${id}.gltf`, whole = `model/${id}/tamam`; if (fs.existsSync(path.join(store(), whole))) return rel;
  const g = (await (await get(`${API}/files/${id}`, o)).json()).gltf, q = (g['2k'] || g['1k']).gltf; await Promise.all([keep(q.url, rel, o), ...Object.entries(q.include).map(([k, x]) => keep(x.url, `model/${id}/${k}`, o))]); fs.writeFileSync(path.join(store(), whole), ''); return rel;
}
// Kaydedilmeden önce anahtarı dener
async function checkKey(key, { fetchImpl = fetch } = {}) {
  try { await get(`${SF}/me`, { fetchImpl, headers: { Authorization: `Token ${key}` } }); } catch (e) { throw Object.assign(redact(e, key), { userMessage: / 40[13]$/.test(e.message) ? 'Sketchfab anahtarı geçersiz. Sketchfab ayarlarındaki "Password & API" bölümünden tamamını kopyalayın.' : 'Sketchfab sitesine ulaşılamadı. Biraz sonra tekrar deneyin.' }); }
}
// Yayında yazılması gereken atıf; CC0 modeller atıf istemez
const credit = (a) => { const c = a.model === CAR.model ? CAR : a; return c.lisans && c.lisans !== 'CC0' ? `3D: "${c.ad}", ${c.kisi}, ${c.lisans}, ${c.sayfa}` : null; };
module.exports = { SKETCHFAB, API, CAR, store, get, keep, find, pull, checkKey, credit };
