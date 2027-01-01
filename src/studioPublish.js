// Stüdyo videolarının yayın paketi: marka, mürekkep, piksel, gerçekçi ve tanık aynı uçları kullanır.
//   <kayıt klasörü>/<video kimliği>.yayin.json → { tr: paket, en: paket }
// Ayrı dosyadadır: çizim işi video kaydını yazarken paketi ezmez. Adres ve kaynak satırları gösterirken eklenir, eskimez.
const fs = require('fs'), path = require('path');
const { createPackage, platformTexts, packageText } = require('./publish'), { claudeCodeChat, claudeCodeAvailable, writerChat } = require('./script');

const EXT = 'yayin.json', FAIL = 'Yayın paketi hazırlanamadı. Biraz sonra tekrar deneyin.';

// Videonun dosyaları: marka ve gerçekçi biçim başına, tanık dil ve biçim başına bir dosya tutar; ötekilerde tek dikey video vardır
const clipsOf = (v) => (v.videolar ? v.videolar.map((k) => ({ dil: k.slice(0, 2), format: k.slice(3), ext: `${k}.mp4` })) : v.formatlar ? v.formatlar.map((f) => ({ dil: v.story.dil, format: f, ext: `${f}.mp4` })) : [{ dil: v.story.dil, format: 'dikey', ext: 'mp4' }]);

// source(v, dil, kullanıcı) → { topic, title, narration, format, ek, marka }; langs(v) → videonun dilleri
function studioPublish(app, base, { load, fileOf, source, langs = (v) => [v.story.dil], chat }) {
  const making = new Set(), err = (res, status, error) => res.status(status).json({ error });
  const read = (user, id) => { try { return JSON.parse(fs.readFileSync(fileOf(user, id, EXT), 'utf8')); } catch { return {}; } };
  const view = (user, v, dil, f) => { const p = read(user, v.id)[dil]; if (!p) return null; const { ek, format } = source(v, dil, user); return { ...p, platforms: platformTexts(p, { vertical: (f || format) !== 'yatay', ek }) }; };
  async function make(user, v, dil, onChild) {
    const key = `${user}/${v.id}/${dil}`; if (making.has(key)) throw Object.assign(new Error('paket zaten hazırlanıyor'), { busy: true }); making.add(key);
    try {
      const { topic, title, narration, marka } = source(v, dil, user), ask = chat || ((m) => (claudeCodeAvailable() ? claudeCodeChat(m, { onChild, effort: 'medium' }) : writerChat(m)));
      const { platforms, ...pkg } = await createPackage({ topic, title, narration, marka, language: dil, full: true }, { chat: ask });
      if (!load(user, v.id)) return; // beklerken silinmiş
      const f = fileOf(user, v.id, EXT); fs.writeFileSync(`${f}.tmp`, JSON.stringify({ ...read(user, v.id), [dil]: pkg }, null, 2)); fs.renameSync(`${f}.tmp`, f);
    } finally { making.delete(key); }
  }
  // Yeni videoyla birlikte hazırlanır. Hata videoyu bozmaz; paket sayfadan yeniden istenir
  async function pack(job, v) {
    for (const dil of langs(v)) {
      if (job.stopped || read(job.user, v.id)[dil]) continue; Object.assign(job, { status: 'paket', progress: 0 });
      try { await make(job.user, v, dil, (c) => { job.child = c; if (job.stopped) c.kill(); }); } catch (e) { if (!job.stopped) console.warn(`[yayın paketi] ${v.id} ${dil}: ${e.message}`); }
    }
  }
  const drop = (user, id) => fs.rmSync(fileOf(user, id, EXT), { force: true });

  // Otomatik Yayın (src/social) bu stüdyonun videolarını buradan okur
  // sayfa: videonun paneldeki sekmesi; /api/ink birden çok tarzı taşır (story.gorunum)
  const studio = base.split('/').pop(), pageOf = (v) => (studio === 'ink' && v.story.gorunum && v.story.gorunum !== 'murekkep' ? v.story.gorunum : studio);
  const forSocial = (user, v) => {
    const title = (dil) => (typeof v.story.baslik === 'string' ? v.story.baslik : v.story.baslik?.[dil]) || v.konu;
    const klipler = clipsOf(v).map(({ dil, format, ext }) => ({ dil, format, baslik: title(dil), dosya: fileOf(user, v.id, ext) })).filter((k) => fs.existsSync(k.dosya)).map((k) => {
      const q = `?f=${path.basename(k.dosya).slice(v.id.length + 1, -4)}&v=${Math.round(fs.statSync(k.dosya).mtimeMs)}`; return { ...k, adres: `${base}/${v.id}/video${q}`, kapak: `${base}/${v.id}/poster${q}` };
    });
    return { id: v.id, sayfa: pageOf(v), konu: v.konu, sure: v.sure ?? v.story.sure, baslik: title(langs(v)[0] || 'tr'), klipler, bitti: klipler.length ? new Date(Math.max(...klipler.map((k) => fs.statSync(k.dosya).mtimeMs))).toISOString() : '' };
  };
  app.locals.yayin?.set(studio, {
    get: (user, id) => { const v = load(user, id); return v && forSocial(user, v); },
    list: (user) => {
      let names = []; try { names = fs.readdirSync(path.dirname(fileOf(user, 'x'))); } catch { /* bu stüdyoda hiç video yok */ }
      return names.map((f) => /^([\w-]+)\.json$/.exec(f)?.[1]).filter(Boolean).map((id) => load(user, id)).filter((v) => v?.story).map((v) => forSocial(user, v)).filter((v) => v.klipler.length);
    },
    async meta(user, id, dil, format) {
      const v = load(user, id); if (!view(user, v, dil, format)) await make(user, v, dil);
      return { platforms: view(user, v, dil, format).platforms, yapay: /yapay zek|AI-generated/i.test(source(v, dil, user).ek || '') };
    },
  });

  const open = (work) => async (req, res) => {
    const v = load(req.session.user, req.params.id); if (!v) return err(res, 404, 'Video bulunamadı.');
    const dil = req.body?.dil || req.query.dil || langs(v)[0]; if (!langs(v).includes(dil)) return err(res, 400, 'Bu videonun seçilen dilde sürümü yok.'); return work(req, res, v, dil, req.session.user);
  };
  app.get(`${base}/:id/publish`, open((req, res, v, dil, user) => {
    const p = view(user, v, dil, req.query.f); if (req.query.format !== 'txt') return res.json({ publish: p }); if (!p) return err(res, 404, 'Bu videonun yayın paketi yok.');
    res.set('Content-Type', 'text/plain; charset=utf-8').set('Content-Disposition', `attachment; filename="yayin_paketi_${v.id}_${dil}.txt"`).send(`\ufeff${packageText(p)}`);
  }));
  app.post(`${base}/:id/publish`, open(async (req, res, v, dil, user) => {
    try { await make(user, v, dil); } catch (e) { if (e.busy) return err(res, 409, 'Bu videonun yayın paketi şu anda hazırlanıyor.'); console.error(`[yayın paketi] ${v.id} ${dil}: ${e.message}`); return err(res, 500, e.userMessage || FAIL); }
    const p = view(user, v, dil, req.query.f); return p ? res.json({ publish: p }) : err(res, 404, 'Video bulunamadı.');
  }));
  return { pack, drop };
}
module.exports = { studioPublish };
