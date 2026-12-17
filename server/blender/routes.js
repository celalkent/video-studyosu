// /api/blender/* — settings page "Blender Durumu". Reading needs a session (server.js guards /api);
// anything that starts Blender or changes its configuration is admin-only.
const fs = require('fs');
const path = require('path');
const blender = require('./index');
const cfg = require('./config');
const { detect } = require('./detect');
const { NAMES } = require('./presets');

const SCENES = new Set(['egypt_desert', 'generic']);
const { listCharacters } = require('./assets');

function registerBlenderRoutes(app, { isAdmin }) {
  const admin = (req, res, next) => (isAdmin(req.session.user) ? next() : res.status(403).json({ error: 'Bu işlemi yalnızca yönetici yapabilir.' }));
  const fail = (res, e) => res.status(e.status || 500).json({ error: String(e.message || e) });

  app.get('/api/blender/status', async (req, res) => {
    try {
      res.json({ ...(await blender.status()), canEdit: isAdmin(req.session.user) });
    } catch (e) { fail(res, e); }
  });

  // Detect again; optional manual executable path (must be an existing blender executable)
  app.post('/api/blender/detect', admin, async (req, res) => {
    const manual = typeof req.body?.path === 'string' ? req.body.path.trim() : '';
    if (manual) {
      const base = path.basename(manual).toLowerCase();
      if (!['blender.exe', 'blender'].includes(base) || !path.isAbsolute(manual) || !fs.existsSync(manual)) {
        return res.status(400).json({ error: 'Geçerli bir blender.exe yolu girin (tam yol).' });
      }
    }
    try {
      const r = await detect({ manualPath: manual || undefined });
      if (!r.ok) return res.status(422).json({ error: r.error, tried: r.tried });
      res.json({ ok: true, version: r.version, executable: r.executable });
    } catch (e) { fail(res, e); }
  });

  app.put('/api/blender/settings', admin, (req, res) => {
    const preset = String(req.body?.defaultPreset || '').toUpperCase();
    if (!NAMES.includes(preset)) return res.status(400).json({ error: 'Bilinmeyen render ön ayarı.' });
    cfg.saveConfig({ defaultPreset: preset });
    res.json({ ok: true, defaultPreset: preset });
  });

  // "Test Render": the full hardware diagnostic (real EEVEE / OptiX / CUDA / CPU renders + Remotion)
  app.post('/api/blender/test-render', admin, (req, res) => {
    try {
      const started = blender.startHardwareTest();
      res.status(202).json({ ok: true, started });
    } catch (e) { fail(res, e); }
  });

  app.get('/api/blender/test-images/:name', (req, res) => {
    const p = blender.testImagePath(req.params.name);
    if (!p) return res.status(404).end();
    res.set('Cache-Control', 'no-store');
    res.sendFile(p);
  });

  app.get('/api/blender/jobs', (req, res) => res.json({ jobs: blender.getQueue().list().map(blender.publicJob) }));

  app.post('/api/blender/jobs', admin, (req, res) => {
    const scene = String(req.body?.scene || '');
    if (!SCENES.has(scene)) return res.status(400).json({ error: 'Bilinmeyen sahne.' });
    const preset = String(req.body?.preset || cfg.loadConfig().defaultPreset || 'STANDARD').toUpperCase();
    if (!NAMES.includes(preset)) return res.status(400).json({ error: 'Bilinmeyen render ön ayarı.' });
    try {
      const { job, duplicate } = blender.getQueue().enqueue({
        scene, preset, allowCpuFallback: Boolean(req.body?.allowCpuFallback), label: typeof req.body?.label === 'string' ? req.body.label.slice(0, 80) : null,
        params: scene === 'generic' ? req.body?.shot : undefined,
      });
      res.status(duplicate ? 200 : 201).json({ job: blender.publicJob(job), duplicate });
    } catch (e) {
      if (e.name === 'SpecError') return res.status(400).json({ error: e.message });
      fail(res, e);
    }
  });

  app.get('/api/blender/assets', (req, res) => res.json({ characters: listCharacters() }));

  app.post('/api/blender/jobs/:id/cancel', admin, (req, res) => {
    const job = blender.getQueue().cancel(req.params.id);
    if (!job) return res.status(404).json({ error: 'İş bulunamadı.' });
    res.json({ job: blender.publicJob(job) });
  });

  app.post('/api/blender/jobs/:id/retry', admin, (req, res) => {
    const job = blender.getQueue().retry(req.params.id);
    if (!job) return res.status(404).json({ error: 'İş bulunamadı.' });
    res.json({ job: blender.publicJob(job) });
  });
}

module.exports = { registerBlenderRoutes };
