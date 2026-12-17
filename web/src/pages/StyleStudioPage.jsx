import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Plus, Palette, UploadCloud, Link2, PencilLine, Copy, Trash2, Pencil, Check, X, AlertTriangle, ShieldCheck, Scissors, Sun, Droplets, Activity, Volume2, Loader2 } from 'lucide-react';
import { api, uploadFile } from '../lib/api';
import { fmtDate } from '../lib/options';
import { toast } from '../store/useAppStore';
import { Button } from '../components/ui/Button';
import { Badge, Callout, Skeleton } from '../components/ui/Card';
import { Field, Input, Textarea, Switch, Slider, Segmented, Counter } from '../components/ui/Form';
import { EmptyState, ProgressBar } from '../components/ui/Feedback';
import { Modal, ConfirmDialog } from '../components/ui/Modal';
import { PalettePreview } from '../features/create/StyleSelector';
import { PageHeader } from './VideosPage';
import { cn } from '../lib/cn';
import { t, useT, fmtNumber, fmtPercent, fmtSec } from '../i18n';

// Labels are looked up at render time (styleStudio.field.*, .source.*, .stage.*, .motion.*) so they follow the UI language
const STYLE_FIELDS = ['art_style', 'mood', 'composition', 'character_style', 'motion_style'];
const sourceLabel = (type) => (['upload', 'link', 'manual'].includes(type) ? t(`styleStudio.source.${type}`) : '');
const ANALYSIS_STAGES = ['upload', 'cuts', 'colors', 'describe'];
const motionLabel = (level) => (['low', 'medium', 'high'].includes(level) ? t(`styleStudio.motion.${level}`) : level);
const pct = (v) => fmtPercent(Math.round(v * 100));
const EXT = ['mp4', 'mov', 'webm'];
const DEFAULT_PALETTE = ['#2a9d8f', '#e9c46a', '#f4a261', '#264653', '#fefae0'];

export function StyleStudioPage() {
  useT();
  const [profiles, setProfiles] = useState(null);
  const [error, setError] = useState('');
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState(null); // { profile, kind: 'edit' | 'draft' | 'link' | 'manual', consent }
  const [del, setDel] = useState(null);

  const load = async () => {
    try { setProfiles((await api('/api/styles')).profiles); setError(''); } catch (e) { setError(e.message); }
  };
  useEffect(() => { load(); }, []);

  const copy = async (p) => {
    try { await api(`/api/styles/${p.id}/copy`, { body: {} }); toast(t('styleStudio.copied', { name: p.name }), { kind: 'success' }); load(); } catch (e) { toast(e.message, { kind: 'error' }); }
  };
  const remove = async () => {
    try { await api(`/api/styles/${del.id}`, { method: 'DELETE' }); toast(t('styleStudio.deleted')); setDel(null); load(); } catch (e) { toast(e.message, { kind: 'error' }); }
  };

  return (
    <div>
      <PageHeader title={t('nav.styles')} description={t('styleStudio.description')} action={<Button icon={Plus} onClick={() => setCreating(true)}>{t('styleStudio.newProfile')}</Button>} />
      <Callout tone="info" icon={ShieldCheck} className="mb-6">{t('styleStudio.notCopy')}</Callout>
      {error && <Callout tone="danger" className="mb-6">{error}</Callout>}

      {!profiles ? (
        <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-64 rounded-2xl" />)}</div>
      ) : (
        <>
          <ul className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
            {profiles.map((p, i) => (
              <motion.li key={p.id} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: Math.min(i, 8) * 0.03 }}>
                <article className="flex h-full flex-col overflow-hidden rounded-2xl border border-line bg-surface shadow-soft transition-shadow hover:shadow-lift">
                  <div className="h-28"><PalettePreview palette={p.palette} /></div>
                  <div className="flex flex-1 flex-col p-4">
                    <div className="flex items-start justify-between gap-2">
                      <h2 className="line-clamp-1 font-semibold">{p.name}</h2>
                      {p.builtin ? <Badge tone="brand">{t('styleStudio.builtin')}</Badge> : <Badge>{sourceLabel(p.source?.type) || t('styleStudio.profile')}</Badge>}
                    </div>
                    <p className="mt-1 line-clamp-2 text-[13px] text-muted">{p.style?.art_style || p.style?.mood || p.user_notes || t('styleStudio.noStyle')}</p>
                    <div className="mt-3 flex flex-wrap gap-1.5 text-[11px] text-muted">
                      {p.metrics?.cuts_per_minute != null && <span className="rounded-md bg-surface-2 px-1.5 py-0.5">{t('styleStudio.cutsPerMin', { n: fmtNumber(p.metrics.cuts_per_minute) })}</span>}
                      {p.metrics?.motion_level && <span className="rounded-md bg-surface-2 px-1.5 py-0.5">{t('styleStudio.motionLabel', { v: motionLabel(p.metrics.motion_level) })}</span>}
                      <span className="rounded-md bg-surface-2 px-1.5 py-0.5">{t('styleStudio.base', { v: p.base === 'sinematik' ? t('style.cinematic.label') : t('style.minimal.label') })}</span>
                      {!p.builtin && <span className="rounded-md bg-surface-2 px-1.5 py-0.5">{fmtDate(p.created_at)}</span>}
                    </div>
                    <div className="mt-auto flex justify-end gap-1 pt-4">
                      {!p.builtin && <Button size="sm" variant="ghost" icon={Pencil} onClick={() => setEditing({ profile: p, kind: 'edit' })}>{t('common.edit')}</Button>}
                      <Button size="sm" variant="ghost" icon={Copy} onClick={() => copy(p)}>{t('styleStudio.copy')}</Button>
                      {!p.builtin && <Button size="sm" variant="ghost" icon={Trash2} onClick={() => setDel(p)} aria-label={t('styleStudio.deleteAria', { name: p.name })} />}
                    </div>
                  </div>
                </article>
              </motion.li>
            ))}
          </ul>
          {!profiles.some((p) => !p.builtin) && (
            <EmptyState className="mt-6" icon={Palette} title={t('styleStudio.empty')} action={<Button icon={Plus} onClick={() => setCreating(true)}>{t('styleStudio.create')}</Button>}>
              {t('styleStudio.emptyText')}
            </EmptyState>
          )}
        </>
      )}

      <CreateProfile open={creating} onClose={() => setCreating(false)} onResult={(d) => { setCreating(false); setEditing(d); }} />
      <ProfileEditor state={editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); load(); }} />
      <ConfirmDialog open={!!del} title={t('styleStudio.deleteTitle')} confirmLabel={t('common.delete')} onClose={() => setDel(null)} onConfirm={remove}>
        {t(del?.archived ? 'styleStudio.deleteTextArchived' : 'styleStudio.deleteText', { name: del?.name })}
      </ConfirmDialog>
    </div>
  );
}

// --- New profile: upload + analysis, link metadata or manual --------------------------------------
function CreateProfile({ open, onClose, onResult }) {
  useT();
  const [tab, setTab] = useState('upload');
  const [file, setFile] = useState(null);
  const [name, setName] = useState('');
  const [consent, setConsent] = useState(false);
  const [keep, setKeep] = useState(false);
  const [job, setJob] = useState(null); // { stage, pct }
  const [error, setError] = useState('');
  const [drag, setDrag] = useState(false);
  const [url, setUrl] = useState('');
  const [linkConsent, setLinkConsent] = useState(false);
  const [linkBusy, setLinkBusy] = useState(false);
  const ctl = useRef({ cancelled: false, abort: null, jobId: null });
  const input = useRef(null);

  useEffect(() => { if (!open) { setFile(null); setName(''); setConsent(false); setKeep(false); setJob(null); setError(''); setUrl(''); setLinkConsent(false); } }, [open]);

  const pick = (f) => {
    setError('');
    if (!f) return;
    const ext = (f.name.split('.').pop() || '').toLowerCase();
    if (!EXT.includes(ext)) { setError(t('styleStudio.badType')); return; }
    if (f.size > 200 * 1024 * 1024) { setError(t('styleStudio.tooBig')); return; }
    setFile(f);
    if (!name) setName(f.name.replace(/\.[^.]+$/, '').slice(0, 60));
  };

  const start = async () => {
    if (!file) { setError(t('styleStudio.pickFirst')); return; }
    if (!consent) { setError(t('styleStudio.needConsent')); return; }
    setError('');
    ctl.current = { cancelled: false, abort: null, jobId: null };
    setJob({ stage: 'upload', pct: 0 });
    try {
      const ext = file.name.split('.').pop().toLowerCase();
      const up = uploadFile('/api/styles/upload', file, { 'Content-Type': 'application/octet-stream', 'X-File-Ext': ext, 'X-Consent': 'yes' }, (pct) => setJob({ stage: 'upload', pct }));
      ctl.current.abort = up.abort;
      const { uploadId } = await up.promise;
      if (ctl.current.cancelled) return;
      const s = await api('/api/styles/analyze', { body: { uploadId, name: name.trim(), keepVideo: keep, consent: true } });
      ctl.current.jobId = s.jobId;
      setJob({ stage: s.status });
      for (;;) {
        await new Promise((r) => setTimeout(r, 800));
        if (ctl.current.cancelled) return;
        const j = await api(`/api/styles/jobs/${s.jobId}`);
        if (j.status === 'done') { onResult({ profile: j.result, kind: 'draft' }); return; }
        if (j.status === 'error') throw new Error(`${j.error}${j.ref ? ` ${t('styleStudio.errorRef', { ref: j.ref })}` : ''}`);
        if (j.status === 'cancelled') return;
        setJob({ stage: j.status });
      }
    } catch (e) {
      if (!e.aborted && !ctl.current.cancelled) setError(e.message);
      setJob(null);
    }
  };
  const cancel = async () => {
    ctl.current.cancelled = true;
    ctl.current.abort?.();
    if (ctl.current.jobId) { try { await api(`/api/styles/jobs/${ctl.current.jobId}/cancel`, { body: {} }); } catch { /* already finished */ } }
    setJob(null);
    toast(t('styleStudio.analysisCancelled'));
  };

  const fetchLink = async () => {
    setLinkBusy(true);
    setError('');
    let meta = null;
    let warn = null;
    try { meta = await api('/api/styles/link-meta', { body: { url: url.trim(), consent: true } }); }
    catch (e) { if (e.status === 400) { setError(e.message); setLinkBusy(false); return; } warn = e.message; }
    setLinkBusy(false);
    onResult({
      kind: 'link', consent: true,
      profile: { name: meta?.title ? meta.title.slice(0, 60) : '', palette: DEFAULT_PALETTE, texture: { grain: 0, vignette: 0, pixel_or_halftone: false, scanlines: false }, style: {}, metrics: {}, warnings: warn ? [warn] : [], user_notes: '',
        source: { type: 'link', url: meta?.url || url.trim(), title: meta?.title, author: meta?.author, thumbnail_url: meta?.thumbnail_url, duration: meta?.duration, manualTitle: !meta } },
    });
  };

  const stageIdx = job ? ANALYSIS_STAGES.indexOf(job.stage) : -1;
  return (
    <Modal open={open} onClose={job ? () => {} : onClose} title={t('styleStudio.newProfile')} description={t('styleStudio.pickSource')} className="max-w-2xl">
      {job ? (
        <div className="space-y-6" aria-busy="true">
          <ol className="space-y-2" aria-live="polite">
            {ANALYSIS_STAGES.map((id, i) => (
              <li key={id} className={cn('flex items-center gap-3 rounded-xl px-3 py-2', i === stageIdx && 'bg-brand-50')}>
                <span className={cn('grid size-7 place-items-center rounded-full', i < stageIdx ? 'bg-brand-600 text-white' : i === stageIdx ? 'ring-2 ring-brand-500 text-brand-700' : 'bg-surface-2 text-muted')}>
                  {i < stageIdx ? <Check className="size-3.5" aria-hidden /> : i === stageIdx ? <Loader2 className="size-3.5 animate-spin" aria-hidden /> : i + 1}
                </span>
                <span className={cn('text-sm', i === stageIdx ? 'font-semibold' : i < stageIdx ? '' : 'text-muted')}>{t(`styleStudio.stage.${id}`)}{id === 'upload' && i === stageIdx ? ` · ${fmtPercent(job.pct || 0)}` : ''}</span>
              </li>
            ))}
          </ol>
          <ProgressBar value={job.stage === 'upload' ? (job.pct || 0) * 0.25 : 25 + Math.max(0, stageIdx) * 22} label={t('styleStudio.analysisStatus')} />
          <div className="flex justify-between gap-3">
            <p className="text-[12px] text-muted">{t('styleStudio.oneAtATime')}</p>
            <Button variant="secondary" size="sm" icon={X} onClick={cancel}>{t('progress.cancel')}</Button>
          </div>
        </div>
      ) : (
        <div className="space-y-5">
          <Segmented label={t('styleStudio.sourceLabel')} value={tab} onChange={(v) => { setTab(v); setError(''); }} options={[{ value: 'upload', label: t('styleStudio.tabUpload') }, { value: 'link', label: t('styleStudio.tabLink') }, { value: 'manual', label: t('styleStudio.tabManual') }]} />
          {error && <Callout tone="danger" icon={AlertTriangle}>{error}</Callout>}
          {tab === 'upload' && (
            <div className="space-y-4">
              <div
                role="button"
                tabIndex={0}
                aria-label={t('styleStudio.dropAria')}
                onClick={() => input.current?.click()}
                onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); input.current?.click(); } }}
                onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
                onDragLeave={() => setDrag(false)}
                onDrop={(e) => { e.preventDefault(); setDrag(false); pick(e.dataTransfer.files[0]); }}
                className={cn('flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed px-6 py-10 text-center transition-colors', drag ? 'border-brand-500 bg-brand-50' : 'border-line-strong hover:border-brand-400 hover:bg-surface-2')}
              >
                <UploadCloud className="size-8 text-brand-600" aria-hidden />
                <p className="mt-2 font-medium">{file ? file.name : t('styleStudio.dropText')}</p>
                <p className="mt-1 text-[12px] text-muted">{file ? `${fmtNumber(file.size / 1048576, { maximumFractionDigits: 1 })} MB` : t('styleStudio.dropHint')}</p>
                <input ref={input} type="file" accept=".mp4,.mov,.webm,video/mp4,video/quicktime,video/webm" className="sr-only" tabIndex={-1} onChange={(e) => pick(e.target.files[0])} />
              </div>
              <Field id="p-name" label={t('styleStudio.name')}><Input id="p-name" maxLength={60} value={name} onChange={(e) => setName(e.target.value)} /></Field>
              <label className="flex items-start gap-3 text-sm"><input type="checkbox" className="mt-0.5 size-4 accent-brand-600" checked={consent} onChange={(e) => setConsent(e.target.checked)} /><span><strong>{t('styleStudio.consent')}</strong></span></label>
              <label className="flex items-start gap-3 text-[13px] text-muted"><input type="checkbox" className="mt-0.5 size-4 accent-brand-600" checked={keep} onChange={(e) => setKeep(e.target.checked)} /><span>{t('styleStudio.keep')}</span></label>
              <div className="flex justify-end"><Button icon={Scissors} onClick={start} disabled={!file || !consent}>{t('styleStudio.start')}</Button></div>
            </div>
          )}
          {tab === 'link' && (
            <div className="space-y-4">
              <Field id="p-url" label={t('styleStudio.link')} hint={t('styleStudio.linkHint')}>
                <Input id="p-url" type="url" inputMode="url" maxLength={500} value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://www.youtube.com/watch?v=…" />
              </Field>
              <label className="flex items-start gap-3 text-sm"><input type="checkbox" className="mt-0.5 size-4 accent-brand-600" checked={linkConsent} onChange={(e) => setLinkConsent(e.target.checked)} /><span>{t('styleStudio.linkConsent')}</span></label>
              <div className="flex justify-end"><Button icon={Link2} loading={linkBusy} disabled={!url.trim() || !linkConsent} onClick={fetchLink}>{t('styleStudio.fetch')}</Button></div>
            </div>
          )}
          {tab === 'manual' && (
            <div className="space-y-4">
              <p className="text-sm text-muted">{t('styleStudio.manualText')}</p>
              <div className="flex justify-end">
                <Button icon={PencilLine} onClick={() => onResult({ kind: 'manual', profile: { name: '', palette: DEFAULT_PALETTE, texture: { grain: 0, vignette: 0, pixel_or_halftone: false, scanlines: false }, style: {}, metrics: {}, warnings: [], user_notes: '', source: { type: 'manual' } } })}>{t('styleStudio.startManual')}</Button>
              </div>
            </div>
          )}
        </div>
      )}
    </Modal>
  );
}

// --- Profile editor (analysis draft, link, manual, or an existing profile) -------------------------
function ProfileEditor({ state, onClose, onSaved }) {
  useT();
  const [p, setP] = useState(null);
  const [title, setTitle] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [confirmClose, setConfirmClose] = useState(false);
  const dirty = useRef(false);
  useEffect(() => {
    if (!state) return;
    setP({ ...state.profile, style: { ...(state.profile.style || {}) }, texture: { grain: 0, vignette: 0, pixel_or_halftone: false, scanlines: false, ...(state.profile.texture || {}) }, palette: [...(state.profile.palette || DEFAULT_PALETTE)] });
    setTitle(state.profile.source?.title || '');
    setError('');
    dirty.current = state.kind !== 'edit';
  }, [state]);
  if (!state || !p) return <Modal open={false} onClose={onClose} title="" />;

  const measured = p.source?.type === 'upload';
  const set = (patch) => { dirty.current = true; setP({ ...p, ...patch }); };
  const m = p.metrics || {};

  const discard = async () => {
    if (state.kind === 'draft') { try { await api(`/api/styles/drafts/${p.id}`, { method: 'DELETE' }); } catch { /* expired */ } }
    setConfirmClose(false);
    onClose();
  };
  const save = async () => {
    if (!p.name?.trim()) { setError(t('styleStudio.nameRequired')); return; }
    if (state.kind === 'link' && !(title || p.source.title)?.trim()) { setError(t('styleStudio.titleRequired')); return; }
    setBusy(true);
    setError('');
    const body = { name: p.name.trim(), user_notes: (p.user_notes || '').trim(), style: Object.fromEntries(STYLE_FIELDS.map((k) => [k, (p.style[k] || '').trim()])), texture: p.texture };
    if (!measured) body.palette = p.palette;
    try {
      let saved;
      if (state.kind === 'draft') saved = await api('/api/styles', { body: { draftId: p.id, ...body } });
      else if (state.kind === 'edit') saved = await api(`/api/styles/${p.id}`, { body, method: 'PATCH' });
      else saved = await api('/api/styles', { body: { ...body, consent: state.consent === true, source: state.kind === 'link' ? { type: 'link', url: p.source.url, title: title.trim() || p.source.title, author: p.source.author, thumbnail_url: p.source.thumbnail_url, duration: p.source.duration } : { type: 'manual' } } });
      toast(t('styleStudio.saved', { name: saved.name }), { kind: 'success' });
      onSaved();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  const metricCards = [
    [Scissors, t('styleStudio.metric.cuts'), m.cuts_per_minute != null ? t('styleStudio.perMin', { n: fmtNumber(m.cuts_per_minute) }) : '—', m.avg_shot_seconds != null ? t('styleStudio.avg', { s: fmtSec(m.avg_shot_seconds) }) : null],
    [Sun, t('styleStudio.metric.brightness'), m.brightness != null ? pct(m.brightness) : '—'],
    [Droplets, t('styleStudio.metric.saturation'), m.saturation != null ? pct(m.saturation) : '—'],
    [Activity, t('styleStudio.metric.motion'), m.motion_level ? motionLabel(m.motion_level) : '—'],
    [Volume2, t('styleStudio.metric.loudness'), m.loudness_lufs != null ? `${fmtNumber(m.loudness_lufs)} LUFS` : '—'],
  ];

  return (
    <>
      <Modal
        open={!!state}
        onClose={() => (dirty.current ? setConfirmClose(true) : onClose())}
        title={state.kind === 'edit' ? t('styleStudio.editTitle') : t('styleStudio.reviewTitle')}
        description={sourceLabel(p.source?.type)}
        className="max-w-3xl"
        footer={(
          <>
            <Button variant="ghost" onClick={() => (dirty.current ? setConfirmClose(true) : onClose())}>{state.kind === 'edit' ? t('common.cancel') : t('common.delete')}</Button>
            <Button icon={Check} loading={busy} onClick={save}>{t('styleStudio.saveProfile')}</Button>
          </>
        )}
      >
        <div className="space-y-6">
          {error && <Callout tone="danger" icon={AlertTriangle}>{error}</Callout>}
          {(p.warnings || []).map((w) => <Callout key={w} tone="warn" icon={AlertTriangle}>{w}</Callout>)}
          <div className="grid gap-4 sm:grid-cols-2">
            <Field id="pe-name" label={t('styleStudio.name')}><Input id="pe-name" maxLength={60} value={p.name || ''} onChange={(e) => set({ name: e.target.value })} /></Field>
            {state.kind === 'link' && <Field id="pe-title" label={t('styleStudio.title')} hint={p.source.manualTitle ? t('styleStudio.manualTitle') : null}><Input id="pe-title" maxLength={160} value={title} onChange={(e) => { dirty.current = true; setTitle(e.target.value); }} /></Field>}
          </div>

          <div>
            <p className="mb-2 text-sm font-semibold">{t('styleStudio.palette')} {measured && <span className="font-normal text-muted">{t('styleStudio.measured')}</span>}</p>
            <div className="flex flex-wrap gap-2">
              {p.palette.map((c, i) => (
                <label key={i} className="flex items-center gap-2 rounded-xl border border-line bg-surface px-2 py-1.5 text-[12px] tabular-nums">
                  <input type="color" value={c} disabled={measured} aria-label={t('styleStudio.colorN', { n: i + 1 })} onChange={(e) => set({ palette: p.palette.map((x, j) => (j === i ? e.target.value : x)) })} className="size-7 cursor-pointer rounded border-0 bg-transparent disabled:cursor-default" />
                  {c}
                </label>
              ))}
            </div>
          </div>

          {measured && (
            <div>
              <p className="mb-2 text-sm font-semibold">{t('styleStudio.metrics')}</p>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
                {metricCards.map(([Icon, k, v, sub]) => (
                  <div key={k} className="rounded-xl bg-surface-2 p-3">
                    <Icon className="size-4 text-brand-600" aria-hidden />
                    <div className="mt-1.5 text-[11px] text-muted">{k}</div>
                    <div className="text-sm font-semibold">{v}</div>
                    {sub && <div className="text-[11px] text-muted">{sub}</div>}
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="grid gap-4 sm:grid-cols-2">
            {STYLE_FIELDS.map((k) => (
              <Field key={k} id={`pe-${k}`} label={t(`styleStudio.field.${k}`)}><Input id={`pe-${k}`} maxLength={200} value={p.style[k] || ''} onChange={(e) => set({ style: { ...p.style, [k]: e.target.value } })} /></Field>
            ))}
          </div>

          <div className="grid gap-5 rounded-2xl border border-line p-4 sm:grid-cols-2">
            <Slider label={t('styleStudio.grain')} value={p.texture.grain || 0} min={0} max={1} step={0.05} onChange={(grain) => set({ texture: { ...p.texture, grain } })} format={pct} />
            <Slider label={t('styleStudio.vignette')} value={p.texture.vignette || 0} min={0} max={1} step={0.05} onChange={(vignette) => set({ texture: { ...p.texture, vignette } })} format={pct} />
            <Switch label={t('styleStudio.halftone')} checked={!!p.texture.pixel_or_halftone} onChange={(v) => set({ texture: { ...p.texture, pixel_or_halftone: v } })} />
            <Switch label={t('styleStudio.scanlines')} checked={!!p.texture.scanlines} onChange={(v) => set({ texture: { ...p.texture, scanlines: v } })} />
          </div>

          <Field id="pe-notes" label={t('styleStudio.notes')} counter={<Counter value={(p.user_notes || '').length} max={500} />}>
            <Textarea id="pe-notes" rows={3} maxLength={500} value={p.user_notes || ''} onChange={(e) => set({ user_notes: e.target.value })} />
          </Field>
          {p.excluded?.length > 0 && <p className="text-[12px] text-muted">{t('styleStudio.excluded', { list: p.excluded.join(', ') })}</p>}
        </div>
      </Modal>
      <ConfirmDialog open={confirmClose} title={state.kind === 'edit' ? t('styleStudio.unsavedEdit') : t('styleStudio.unsaved')} confirmLabel={state.kind === 'edit' ? t('styleStudio.discardEdit') : t('styleStudio.discard')} onClose={() => setConfirmClose(false)} onConfirm={discard}>
        {state.kind === 'edit' ? t('styleStudio.loseEdit') : t('styleStudio.lose')}
      </ConfirmDialog>
    </>
  );
}

