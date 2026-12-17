import { useCallback, useEffect, useState } from 'react';
import { Box, Gpu, Cpu, Play, RefreshCw, CheckCircle2, XCircle, CircleDashed, Square, RotateCcw, TriangleAlert, FolderSearch } from 'lucide-react';
import { api } from '../../lib/api';
import { toast } from '../../store/useAppStore';
import { Card, CardHeader, Callout, Badge, Skeleton } from '../../components/ui/Card';
import { Input, Field, Segmented } from '../../components/ui/Form';
import { Button } from '../../components/ui/Button';
import { ProgressBar, Spinner } from '../../components/ui/Feedback';
import { t, useT, fmtDate, fmtNumber, fmtPercent, fmtSec } from '../../i18n';

// Labels from the dictionary (blender.preset.*, blender.engine.*, blender.status.*, blender.step.*); unknown ids fall back to the raw value
const label = (group, id, fallback) => { const k = `blender.${group}.${id}`; const v = t(k); return v === k ? (fallback ?? id) : v; };

function Row({ label, children }) {
  return (
    <div className="grid gap-1 border-b border-line py-3 last:border-0 sm:grid-cols-[180px_1fr] sm:gap-4">
      <dt className="text-[13px] text-muted">{label}</dt>
      <dd className="min-w-0 text-sm">{children}</dd>
    </div>
  );
}

function StepIcon({ ok, running }) {
  if (running) return <Spinner className="size-3.5 text-brand-600" />;
  if (ok === null) return <CircleDashed className="size-4 text-muted" aria-label={t('blender.skipped')} />;
  return ok ? <CheckCircle2 className="size-4 text-brand-600" aria-label={t('blender.passed')} /> : <XCircle className="size-4 text-danger-600" aria-label={t('blender.failed')} />;
}

// Ayarlar > Blender Durumu: kurulum, ekran kartı, render motoru, mevcut iş ve donanım testi.
export function BlenderStatus() {
  useT();
  const [s, setS] = useState(null);
  const [loadError, setLoadError] = useState('');
  const [busy, setBusy] = useState('');
  const [manualPath, setManualPath] = useState('');
  const [showPath, setShowPath] = useState(false);

  const load = useCallback(() => api('/api/blender/status').then((r) => { setS(r); setLoadError(''); }).catch((e) => setLoadError(e.message)), []);
  useEffect(() => { load(); }, [load]);
  // poll faster while something runs
  const active = s && (s.hwtest.running || s.currentJob);
  useEffect(() => {
    const timer = setInterval(load, active ? 2500 : 15000);
    return () => clearInterval(timer);
  }, [load, active]);

  async function act(name, fn, ok) {
    setBusy(name);
    try { await fn(); if (ok) toast(ok); await load(); } catch (e) { toast(e.message, { kind: 'error' }); } finally { setBusy(''); }
  }

  if (loadError) return <Card><CardHeader icon={Box} title={t('blender.title')} /><div className="p-5 pt-4"><Callout tone="danger" title={t('blender.loadError')}>{loadError}</Callout></div></Card>;
  if (!s) return <Card><CardHeader icon={Box} title={t('blender.title')} /><div className="space-y-2 p-5 pt-4"><Skeleton className="h-5 w-2/3" /><Skeleton className="h-5 w-1/2" /></div></Card>;

  const diag = s.diagnostic;
  const step = (id) => diag && diag.steps.find((x) => x.id === id);
  const optix = step('cycles_gpu');
  const job = s.currentJob;
  const stamp = diag ? encodeURIComponent(diag.createdAt) : '';

  return (
    <Card>
      <CardHeader icon={Box} title={t('blender.title')} description={t('blender.description')}
        action={<Badge tone={s.installed ? 'brand' : 'danger'} icon={s.installed ? CheckCircle2 : XCircle}>{s.installed ? t('voicesPage.ready') : t('blender.notFound')}</Badge>} />
      <div className="p-5 pt-2">
        <dl>
          <Row label={t('blender.install')}>
            {s.installed
              ? <span className="break-all font-mono text-[12.5px]">{s.executable}{s.manualPath ? ` ${t('blender.manual')}` : ''}</span>
              : <span className="text-danger-600">{s.detectionError || t('blender.notDetected')}</span>}
          </Row>
          <Row label={t('blender.version')}>{s.version ? `Blender ${s.version} · Python ${s.python}` : '—'}</Row>
          <Row label={t('blender.gpu')}>
            {s.gpu
              ? <span className="inline-flex flex-wrap items-center gap-2"><Gpu className="size-4 text-muted" aria-hidden />{s.gpu.name}
                  <span className="text-muted">· VRAM {fmtNumber(s.gpu.memoryUsedMB)} / {fmtNumber(s.gpu.memoryTotalMB)} MB · {t('blender.load', { p: fmtPercent(s.gpu.utilization) })}</span></span>
              : <span className="text-muted">{t('blender.noDriver')}</span>}
          </Row>
          <Row label={t('blender.gpuRender')}>
            {s.gpuVerified === null || s.gpuVerified === undefined
              ? <span className="text-muted">{t('blender.notTested')}</span>
              : s.gpuVerified
                ? <span>{t('blender.verified')} Cycles <strong>{s.cyclesBackend}</strong>{optix && optix.speedupVsCpu ? ` · ${t('blender.speedup', { x: fmtNumber(optix.speedupVsCpu) })}` : ''}
                    {s.eeveeAdapter && s.eeveeAdapter.renderer ? <span className="text-muted"> · EEVEE: {s.eeveeAdapter.backend} / {s.eeveeAdapter.renderer}</span> : null}</span>
                : <span className="inline-flex items-center gap-1.5 text-warn-800"><TriangleAlert className="size-4" aria-hidden />{t('blender.gpuFailed')}</span>}
          </Row>
          <Row label={t('blender.engineRow')}>
            <div className="space-y-2">
              {s.canEdit
                ? <Segmented label={t('blender.defaultPreset')} size="sm" value={s.defaultPreset}
                    onChange={(p) => act('preset', () => api('/api/blender/settings', { method: 'PUT', body: { defaultPreset: p } }), t('blender.presetSaved'))}
                    options={s.presets.map((p) => ({ value: p.name, label: label('preset', p.name) }))} />
                : <strong>{label('preset', s.defaultPreset)}</strong>}
              {(() => { const p = s.presets.find((x) => x.name === s.defaultPreset); return p ? <p className="text-[12.5px] text-muted">{label('engine', p.engine)} · {p.width}×{p.height} · {t('blender.samples', { n: fmtNumber(p.samples) })}</p> : null; })()}
            </div>
          </Row>
          <Row label={t('blender.current')}>
            {job ? (
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span>{job.label || job.scene} · {label('preset', job.preset)} · {label('status', job.status)}{job.progress?.total ? ` · ${t('blender.frames', { done: job.progress.done, total: job.progress.total })}` : ''}</span>
                  {s.canEdit && <Button size="sm" variant="secondary" icon={Square} loading={busy === 'cancel'} onClick={() => act('cancel', () => api(`/api/blender/jobs/${job.id}/cancel`, { body: {} }), t('blender.cancelled'))}>{t('progress.cancel')}</Button>}
                </div>
                <ProgressBar value={job.progress?.percent ?? null} label={t('blender.progress')} />
                {job.device && <p className="text-[12.5px] text-muted">{t('blender.device')} {typeof job.device === 'string' ? job.device : `${job.device.backend} · ${job.device.devices.join(', ')}`}</p>}
                {job.warnings.length > 0 && <p className="text-[12.5px] text-warn-800">{job.warnings.join(' · ')}</p>}
              </div>
            ) : <span className="text-muted">{s.queued ? t('blender.queued', { n: s.queued }) : t('blender.idle')}</span>}
          </Row>
          <Row label={t('blender.lastError')}>
            {s.lastError
              ? <div className="flex flex-wrap items-center justify-between gap-2"><span className="text-danger-600">{s.lastError.message}</span>
                  {s.canEdit && <Button size="sm" variant="secondary" icon={RotateCcw} loading={busy === 'retry'} onClick={() => act('retry', () => api(`/api/blender/jobs/${s.lastError.jobId}/retry`, { body: {} }), t('blender.requeued'))}>{t('common.retry')}</Button>}</div>
              : <span className="text-muted">{t('blender.none')}</span>}
          </Row>
        </dl>

        {(s.hwtest.running || diag) && (
          <div className="mt-4 rounded-xl border border-line bg-surface-2 p-4">
            <p className="mb-3 text-[13px] font-semibold">
              {s.hwtest.running ? t('blender.testRunning') : t('blender.lastTest', { result: diag.ok ? t('blender.allPassed') : t('blender.someFailed'), date: fmtDate(diag.createdAt, { dateStyle: 'medium', timeStyle: 'short' }), time: fmtSec(diag.seconds) })}
            </p>
            <ul className="grid gap-1.5 sm:grid-cols-2">
              {(s.hwtest.running ? s.hwtest.steps : diag.steps).map((x) => (
                <li key={x.id} className="flex items-start gap-2 text-[13px]">
                  <StepIcon ok={x.ok} />
                  <span>{label('step', x.id, x.label)}{x.seconds != null && !s.hwtest.running ? <span className="text-muted"> · {fmtSec(x.seconds)}</span> : null}
                    {x.error && !s.hwtest.running ? <span className="block text-danger-600">{x.error}</span> : null}
                    {x.warning && !s.hwtest.running ? <span className="block text-warn-800">{x.warning}</span> : null}</span>
                </li>
              ))}
              {s.hwtest.running && <li className="flex items-center gap-2 text-[13px] text-muted"><StepIcon running />{t('blender.nextStep')}</li>}
            </ul>
            {!s.hwtest.running && diag && (
              <div className="mt-4 grid grid-cols-2 gap-3">
                {[['test_optix.png', 'Cycles · OptiX'], ['test_eevee.png', 'EEVEE']].map(([f, name]) => (
                  <figure key={f} className="overflow-hidden rounded-lg border border-line bg-surface">
                    <img src={`/api/blender/test-images/${f}?t=${stamp}`} alt={t('blender.testImage', { name })} className="aspect-video w-full object-cover" loading="lazy" />
                    <figcaption className="px-2.5 py-1.5 text-[12px] text-muted">{name}</figcaption>
                  </figure>
                ))}
              </div>
            )}
          </div>
        )}

        {s.canEdit ? (
          <div className="mt-5 flex flex-wrap gap-3">
            <Button icon={Play} loading={busy === 'test' || s.hwtest.running} disabled={!s.installed || Boolean(job)}
              onClick={() => act('test', () => api('/api/blender/test-render', { body: {} }), t('blender.testStarted'))}>{t('blender.testRender')}</Button>
            <Button variant="secondary" icon={RefreshCw} loading={busy === 'detect'} onClick={() => act('detect', () => api('/api/blender/detect', { body: {} }), t('blender.redetected'))}>{t('blender.redetect')}</Button>
            <Button variant="ghost" icon={FolderSearch} onClick={() => setShowPath((v) => !v)} aria-expanded={showPath}>{t('blender.choosePath')}</Button>
          </div>
        ) : <p className="mt-4 text-[12.5px] text-muted">{t('blender.adminOnly')}</p>}

        {showPath && s.canEdit && (
          <form className="mt-4 flex flex-wrap items-end gap-3" onSubmit={(e) => { e.preventDefault(); act('path', () => api('/api/blender/detect', { body: { path: manualPath } }), t('blender.pathSaved')); }}>
            <Field id="blender-path" label={t('blender.pathLabel')} className="min-w-[260px] flex-1" hint={t('blender.pathHint')}>
              <Input id="blender-path" value={manualPath} onChange={(e) => setManualPath(e.target.value)} placeholder="C:\Program Files\Blender Foundation\Blender 5.3\blender.exe" />
            </Field>
            <Button type="submit" icon={Cpu} loading={busy === 'path'} disabled={!manualPath.trim()}>{t('blender.verifySave')}</Button>
          </form>
        )}
      </div>
    </Card>
  );
}
