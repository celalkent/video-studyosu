// Projeler sayfası (/api/library): her tarzın biten videoları tek listede, yayın durumuyla.
// Videoları stüdyolar bildirir (app.locals.yayin), durum Otomatik Yayın sırasından okunur (src/social).
const social = require('./social');

const WAITING = ['onay', 'bekliyor', 'yukleniyor'];

function registerLibraryRoutes(app, { sources = app.locals.yayin } = {}) {
  app.get('/api/library', (req, res) => {
    const user = req.session.user, s = social.load(user), videos = [];
    for (const [kaynak, src] of sources) for (const v of src.list(user)) {
      const own = s.sira.filter((x) => x.kaynak === kaynak && x.video === v.id), has = (...d) => own.some((x) => d.includes(x.durum));
      videos.push({
        kaynak, sayfa: v.sayfa || kaynak, id: v.id, baslik: v.baslik, konu: v.konu || '', sure: v.sure || null, bitti: v.bitti, kapak: v.klipler[0].kapak,
        klipler: v.klipler.map(({ dil, format, adres }) => ({ dil, format, adres })), elle: s.elle.includes(`${kaynak}/${v.id}`),
        durum: has('yayinda') || s.elle.includes(`${kaynak}/${v.id}`) ? 'yayinda' : has(...WAITING) ? 'sirada' : has('hata') ? 'hata' : 'yok',
        yayinlar: own.filter((x) => x.durum === 'yayinda' && x.url).map(({ platform, url }) => ({ platform, url })),
      });
    }
    res.json({ videos: videos.sort((a, b) => b.bitti.localeCompare(a.bitti)) });
  });
  // Panel dışında elle yüklenen video: kullanıcı işaretler
  app.post('/api/library/:kaynak/:id/yayinda', (req, res) => {
    const { kaynak, id } = req.params, user = req.session.user; if (!sources.get(kaynak)?.get(user, id)) return res.status(404).json({ error: 'Video bulunamadı.' });
    const s = social.load(user), key = `${kaynak}/${id}`; s.elle = s.elle.filter((x) => x !== key); if (req.body?.acik) s.elle.push(key);
    social.save(s); res.json({ ok: true });
  });
}
module.exports = { registerLibraryRoutes };
