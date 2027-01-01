// Otomatik Yayın (/api/social/*): biten videolar YouTube'a ve Instagram'a sırayla, seçilen saatlerde gönderilir.
//   data/social/<kullanıcı>.json → { hesaplar, oto, sira, elle }  (elle: panel dışında yayınlandı diye işaretlenen videolar; anahtarlar yalnız burada durur, panele gönderilmez)
// Videoları stüdyolar bildirir: app.locals.yayin.set('ink', { list(user), get(user, id), meta(user, v, dil, format) }).
// Kurallar: aynı anda tek yükleme; bilgisayar kapalıyken kaçan saatler toplu yayınlanmaz, sıradaki boş saatlere kayar;
// yayına çıkıp çıkmadığı belli olmayan gönderi kendiliğinden yeniden denenmez (aynı video iki kez yayınlanmasın).
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const Y = require('./youtube'), I = require('./instagram');

const PLATFORMS = ['youtube', 'instagram'], PRIVACY = ['public', 'unlisted', 'private'], OPEN = ['onay', 'bekliyor', 'yukleniyor'];
const AUTO0 = { acik: false, platformlar: ['youtube', 'instagram'], saatler: ['18:00'], diller: ['tr'], gizlilik: 'public', onay: true, baslangic: null };
const MAX_TRY = 4, LATE_MS = 60 * 60_000, SETTLE_MS = 2 * 60_000; // yeni dosya yazılıyor olabilir

const root = () => path.resolve(process.env.SOCIAL_DIR || path.join(process.env.DATA_DIR || path.join(__dirname, '..', '..', 'data'), 'social'));
const fileOf = (user) => path.join(root(), `${String(user).replace(/[^\w.-]/g, '_')}.json`);
function load(user) {
  let o = {}; try { o = JSON.parse(fs.readFileSync(fileOf(user), 'utf8')); } catch (e) { if (e.code !== 'ENOENT') throw e; }
  return { user, hesaplar: o.hesaplar || {}, oto: { ...AUTO0, ...o.oto }, sira: o.sira || [], elle: o.elle || [] };
}
function save(s) { const f = fileOf(s.user); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(`${f}.tmp`, JSON.stringify(s, null, 2)); fs.renameSync(`${f}.tmp`, f); }

// Sıradaki boş yayın saati: platform başına her saatte tek video
function nextSlot(s, platform, after) {
  const taken = new Set(s.sira.filter((x) => x.platform === platform && OPEN.includes(x.durum) && x.zaman).map((x) => x.zaman)), times = [...s.oto.saatler].sort();
  for (let d = 0; d < 400; d++) for (const t of times) {
    const [h, m] = t.split(':').map(Number), at = new Date(after); at.setDate(at.getDate() + d); at.setHours(h, m, 0, 0);
    if (at.getTime() > after && !taken.has(at.toISOString())) return at.toISOString();
  }
  return new Date(after).toISOString();
}

function registerSocialRoutes(app, { sources = app.locals.yayin, now = Date.now, yt = Y, ig = I, fetchImpl, port = () => Number(process.env.PORT) || 3100, tickMs = 30_000, log = console } = {}) {
  const net = fetchImpl ? { fetchImpl } : {}, err = (res, status, error) => res.status(status).json({ error }), logins = new Map(), progress = new Map(); (app.locals.isler ||= []).push(() => progress.size);
  const videoOf = (user, x) => sources.get(x.kaynak)?.get(user, x.video) || null;
  const same = (x, kaynak, video, dil, platform) => x.kaynak === kaynak && x.video === video && x.dil === dil && x.platform === platform;

  const view = (s) => ({
    hesaplar: { youtube: s.hesaplar.youtube ? { ad: s.hesaplar.youtube.ad } : null, instagram: s.hesaplar.instagram ? { ad: s.hesaplar.instagram.ad } : null },
    oto: s.oto, sira: s.sira.map((x) => ({ ...x, ilerleme: progress.get(x.id) ?? null })),
  });
  const item = (kaynak, v, c, platform, more) => ({ id: crypto.randomBytes(6).toString('hex'), kaynak, video: v.id, baslik: c.baslik || v.baslik, dil: c.dil, format: c.format, platform, durum: 'bekliyor', deneme: 0, zaman: null, eklendi: new Date(now()).toISOString(), ...more });

  // Otomatik açıkken: açıldıktan sonra biten ve henüz sıraya girmemiş videolar. Dikey sürüm varsa o gönderilir.
  function collect(s) {
    if (!s.oto.acik || !s.oto.baslangic) return false;
    let changed = false;
    for (const [kaynak, src] of sources) for (const v of src.list(s.user).filter((x) => x.bitti > s.oto.baslangic && Date.parse(x.bitti) < now() - SETTLE_MS).sort((a, b) => a.bitti.localeCompare(b.bitti))) for (const dil of s.oto.diller) {
      const c = v.klipler.find((k) => k.dil === dil && k.format !== 'yatay') || v.klipler.find((k) => k.dil === dil); if (!c) continue;
      for (const p of s.oto.platformlar) {
        if (!s.hesaplar[p] || s.sira.some((x) => same(x, kaynak, v.id, dil, p)) || (s.oto.atla || []).includes(`${kaynak}/${v.id}/${dil}/${p}`)) continue;
        s.sira.push(item(kaynak, v, c, p, { durum: s.oto.onay ? 'onay' : 'bekliyor', gizlilik: s.oto.gizlilik, zaman: nextSlot(s, p, now()), oto: true })); changed = true;
      }
    }
    return changed;
  }
  // Kaçan otomatik saatler: platform başına en eskisi hemen gider, gerisi sıradaki boş saatlere kayar
  function reslot(s) {
    let changed = false;
    for (const p of PLATFORMS) {
      const late = s.sira.filter((x) => x.platform === p && x.oto && x.durum === 'bekliyor' && Date.parse(x.zaman) < now() - LATE_MS).sort((a, b) => a.zaman.localeCompare(b.zaman));
      for (const x of late.slice(1)) { x.zaman = nextSlot(s, p, now()); changed = true; }
    }
    return changed;
  }

  async function send(user, id) {
    let s = load(user), x = s.sira.find((y) => y.id === id); const set = (o) => { s = load(user); x = s.sira.find((y) => y.id === id); if (!x) return; Object.assign(x, o); save(s); };
    const acc = s.hesaplar[x.platform]; set({ durum: 'yukleniyor', hata: null, basladi: new Date(now()).toISOString() }); progress.set(id, 0);
    try {
      if (!acc) throw Object.assign(new Error('hesap yok'), { userMessage: 'Bu platformun hesabı bağlı değil.' });
      const v = videoOf(user, x), clip = v?.klipler.find((k) => k.dil === x.dil && k.format === x.format);
      if (!clip || !fs.existsSync(clip.dosya)) throw Object.assign(new Error('dosya yok'), { userMessage: 'Video dosyası bulunamadı; silinmiş olabilir.' });
      const { platforms: p, yapay } = await sources.get(x.kaynak).meta(user, x.video, x.dil, x.format);
      const meta = x.platform === 'youtube' ? { baslik: p.youtube.title, aciklama: p.youtube.description, etiketler: p.youtube.tags.split(', ').filter(Boolean), gizlilik: x.gizlilik, dil: x.dil, yapay } : { aciklama: p.instagram.caption, yapay };
      const r = await (x.platform === 'youtube' ? yt : ig).publish(acc, { file: clip.dosya, meta }, { ...net, onProgress: (n) => progress.set(id, n) });
      set({ durum: 'yayinda', url: r.url, baslik: x.platform === 'youtube' ? meta.baslik : x.baslik, yayin: new Date(now()).toISOString() }); log.log(`[yayın] ${x.platform}: ${r.url}`);
    } catch (e) {
      const n = (x?.deneme || 0) + 1, net0 = !e.userMessage && /fetch failed|timeout|aborted|ECONN/i.test(`${e.name} ${e.message}`), again = !e.belirsiz && n < MAX_TRY && (e.yarin || e.gecici || net0);
      log.warn(`[yayın] ${x?.platform} gönderilemedi: ${e.message}`);
      set({ deneme: n, hata: e.userMessage || (net0 ? 'İnternet bağlantısı kurulamadı.' : 'Beklenmeyen bir hata oldu.'), durum: again ? 'bekliyor' : 'hata', ...(again ? { zaman: new Date(now() + (e.yarin ? 24 * 3600_000 : 5 * 60_000 * n)).toISOString() } : {}) });
    } finally { progress.delete(id); }
  }

  const usersOf = () => { try { return fs.readdirSync(root()).filter((f) => f.endsWith('.json')).map((f) => JSON.parse(fs.readFileSync(path.join(root(), f), 'utf8')).user).filter(Boolean); } catch { return []; } };
  let working = null;
  // Sıradaki zamanı gelmiş gönderiyi yollar; sırayla, tek tek
  function tick() {
    if (working) return working;
    working = (async () => {
      for (const user of usersOf()) try {
        const s = load(user), a = collect(s), b = reslot(s); if (a || b) save(s);
        const due = s.sira.filter((x) => x.durum === 'bekliyor' && (!x.zaman || Date.parse(x.zaman) <= now())).sort((p, q) => String(p.zaman || '').localeCompare(String(q.zaman || '')));
        for (const x of due) if (load(user).sira.some((y) => y.id === x.id && y.durum === 'bekliyor')) await send(user, x.id);
      } catch (e) { log.error(`[yayın] ${user}: ${e.message}`); }
    })().finally(() => { working = null; });
    return working;
  }
  function start() {
    // Sunucu yükleme sırasında kapanmış: yayına çıkıp çıkmadığı bilinemez, kullanıcı karar verir
    for (const user of usersOf()) { const s = load(user), half = s.sira.filter((x) => x.durum === 'yukleniyor'); half.forEach((x) => Object.assign(x, { durum: 'hata', hata: 'Uygulama yükleme sırasında kapandı. Hesabınıza bakın; video yoksa yeniden deneyin.' })); if (half.length) save(s); }
    const t = setInterval(tick, tickMs); t.unref?.(); tick(); return () => clearInterval(t);
  }

  app.get('/api/social', (req, res) => res.json(view(load(req.session.user))));
  // Panelin "Yayınla" düğmesi: bu videonun gönderilebilecek sürümleri
  app.get('/api/social/video/:kaynak/:id', (req, res) => { const v = videoOf(req.session.user, { kaynak: req.params.kaynak, video: req.params.id }); return v ? res.json({ id: v.id, klipler: v.klipler.map(({ dil, format }) => ({ dil, format })) }) : err(res, 404, 'Video bulunamadı.'); });

  app.post('/api/social/sira', (req, res) => {
    const { kaynak, video, dil, format, platformlar, gizlilik = 'public', zaman = null } = req.body || {}, user = req.session.user, s = load(user), v = videoOf(user, { kaynak, video }), c = v?.klipler.find((k) => k.dil === dil && k.format === format);
    if (!c) return err(res, 404, 'Video bulunamadı.');
    if (!Array.isArray(platformlar) || !platformlar.length || platformlar.some((p) => !PLATFORMS.includes(p))) return err(res, 400, 'En az bir platform seçin.');
    if (!PRIVACY.includes(gizlilik)) return err(res, 400, 'Görünürlük geçersiz.');
    const at = zaman === null ? null : Date.parse(zaman); if (Number.isNaN(at)) return err(res, 400, 'Yayın zamanı geçersiz.');
    const missing = platformlar.find((p) => !s.hesaplar[p]); if (missing) return err(res, 400, 'Seçtiğiniz platformun hesabı bağlı değil.');
    if (platformlar.some((p) => s.sira.some((x) => same(x, kaynak, v.id, dil, p) && OPEN.includes(x.durum)))) return err(res, 409, 'Bu video zaten yayın sırasında.');
    for (const p of platformlar) s.sira.push(item(kaynak, v, c, p, { gizlilik, zaman: at === null ? null : new Date(at).toISOString() }));
    save(s); if (at === null) tick(); res.status(202).json(view(load(user)));
  });
  app.post('/api/social/sira/:id/:is', (req, res) => {
    const s = load(req.session.user), x = s.sira.find((y) => y.id === req.params.id), is = req.params.is; if (!x) return err(res, 404, 'Bu yayın sırada yok.');
    if (x.durum === 'yukleniyor') return err(res, 409, 'Bu video şu anda yükleniyor.');
    if (is === 'onayla' && x.durum === 'onay') Object.assign(x, { durum: 'bekliyor', ...(Date.parse(x.zaman) <= now() ? { zaman: nextSlot(s, x.platform, now()) } : {}) });
    else if (is === 'simdi' && x.durum !== 'yayinda') Object.assign(x, { durum: 'bekliyor', zaman: null, deneme: 0, hata: null });
    else return err(res, 400, 'Bu işlem yapılamaz.');
    save(s); tick(); res.json(view(load(req.session.user)));
  });
  app.delete('/api/social/sira/:id', (req, res) => {
    const s = load(req.session.user), x = s.sira.find((y) => y.id === req.params.id); if (!x) return err(res, 404, 'Bu yayın sırada yok.');
    if (x.durum === 'yukleniyor') return err(res, 409, 'Bu video şu anda yükleniyor.');
    s.sira = s.sira.filter((y) => y !== x); s.oto.atla = [...(s.oto.atla || []), `${x.kaynak}/${x.video}/${x.dil}/${x.platform}`].slice(-1000); // silinen, otomatik olarak yeniden eklenmez
    save(s); res.json(view(s));
  });

  app.put('/api/social/oto', (req, res) => {
    const b = req.body || {}, s = load(req.session.user), saatler = [...new Set(b.saatler || [])].sort();
    if (!saatler.length || saatler.length > 12 || saatler.some((t) => !/^([01]\d|2[0-3]):[0-5]\d$/.test(t))) return err(res, 400, 'En az bir, en çok 12 geçerli saat yazın (ör. 18:00).');
    const platformlar = PLATFORMS.filter((p) => b.platformlar?.includes(p)), diller = ['tr', 'en'].filter((d) => b.diller?.includes(d));
    if (!platformlar.length || !diller.length) return err(res, 400, 'En az bir platform ve bir dil seçin.');
    if (!PRIVACY.includes(b.gizlilik)) return err(res, 400, 'Görünürlük geçersiz.');
    if (b.acik && !platformlar.some((p) => s.hesaplar[p])) return err(res, 400, 'Önce YouTube ya da Instagram hesabınızı bağlayın.');
    s.oto = { ...s.oto, acik: !!b.acik, platformlar, diller, saatler, gizlilik: b.gizlilik, onay: b.onay !== false, baslangic: b.acik ? (s.oto.acik && s.oto.baslangic) || new Date(now()).toISOString() : null };
    save(s); tick(); res.json(view(load(req.session.user)));
  });

  const redirect = () => `http://127.0.0.1:${port()}/baglan/youtube`;
  app.post('/api/social/youtube/baglan', (req, res) => {
    const clientId = String(req.body?.clientId || '').trim(), clientSecret = String(req.body?.clientSecret || '').trim();
    if (!/^[\w-]+\.apps\.googleusercontent\.com$/.test(clientId)) return err(res, 400, 'İstemci kimliği ".apps.googleusercontent.com" ile bitmeli.');
    if (!/^[\w-]{10,100}$/.test(clientSecret)) return err(res, 400, 'İstemci gizli anahtarı geçersiz görünüyor.');
    const state = crypto.randomBytes(24).toString('hex'), { verifier, challenge } = Y.pkce();
    for (const [k, l] of logins) if (l.bitis < now()) logins.delete(k);
    logins.set(state, { user: req.session.user, clientId, clientSecret, verifier, bitis: now() + 15 * 60_000 });
    res.json({ url: Y.authUrl({ clientId, redirect: redirect(), state, challenge }) });
  });
  // Google buraya döner. Oturum çerezi 127.0.0.1'e gelmeyebilir; kullanıcıyı tek kullanımlık state belirler
  app.get('/baglan/youtube', async (req, res) => {
    const l = logins.get(String(req.query.state)); logins.delete(String(req.query.state));
    const page = (title, text) => res.status(title === 'YouTube bağlandı' ? 200 : 400).type('html').send(`<!doctype html><html lang="tr"><meta charset="utf-8"><title>${title}</title><body style="font:18px/1.6 'Segoe UI',sans-serif;max-width:34rem;margin:15vh auto;padding:0 1.5rem;color:#13231f"><h1 style="font-size:1.8rem">${title}</h1><p>${text.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`)}</p>`);
    if (!l || l.bitis < now()) return page('Bağlantı tamamlanmadı', 'Bu bağlantının süresi doldu. Panele dönüp yeniden deneyin.');
    if (!req.query.code) return page('Bağlantı tamamlanmadı', 'İzin verilmedi. Panele dönüp yeniden deneyin.');
    try {
      const acc = await yt.connect({ ...l, code: String(req.query.code), redirect: redirect() }, net), s = load(l.user); s.hesaplar.youtube = acc; save(s);
      page('YouTube bağlandı', `"${acc.ad}" kanalı hazır. Bu sekmeyi kapatıp Video Stüdyosu'na dönebilirsiniz.`);
    } catch (e) { log.warn(`[yayın] YouTube bağlanamadı: ${e.message}`); page('Bağlantı tamamlanmadı', e.userMessage || 'Google\'a ulaşılamadı. Yeniden deneyin.'); }
  });
  app.post('/api/social/instagram/baglan', async (req, res) => {
    const g = (k) => String(req.body?.[k] || '').trim(), appId = g('appId'), appSecret = g('appSecret'), token = g('token');
    if (!/^\d{8,20}$/.test(appId)) return err(res, 400, 'Uygulama kimliği yalnız rakamlardan oluşur.');
    if (!/^[a-f0-9]{32}$/i.test(appSecret)) return err(res, 400, 'Uygulama gizli anahtarı 32 karakter olmalı.');
    if (!/^[\w-]{40,1000}$/.test(token)) return err(res, 400, 'Erişim anahtarı geçersiz görünüyor.');
    try { const [first] = await ig.connect({ appId, appSecret, token }, net), s = load(req.session.user); s.hesaplar.instagram = first; save(s); res.json(view(s)); } catch (e) { log.warn(`[yayın] Instagram bağlanamadı: ${e.message}`); err(res, 400, e.userMessage || 'Instagram\'a ulaşılamadı. Yeniden deneyin.'); }
  });
  app.delete('/api/social/hesap/:platform', (req, res) => { const s = load(req.session.user); if (!PLATFORMS.includes(req.params.platform)) return err(res, 404, 'Platform bulunamadı.'); delete s.hesaplar[req.params.platform]; save(s); res.json(view(s)); });

  return { start, tick };
}

module.exports = { registerSocialRoutes, nextSlot, load, save };
