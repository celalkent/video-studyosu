import { useState } from 'react';
import { Check, RefreshCw, MapPin, Sun, Clock, PencilLine, Info, Boxes } from 'lucide-react';
import { api } from '../../lib/api';
import { toast } from '../../store/useAppStore';
import { Button } from '../../components/ui/Button';
import { Badge } from '../../components/ui/Card';
import { Textarea } from '../../components/ui/Form';
import { cn } from '../../lib/cn';
import { useT } from '../../i18n';
import { LocationPropsPicker, usePropCatalog } from './LocationPropsPicker';

// Location approval while a job waits (status "locations", awaitingLocations). Every place of this video was drawn
// from scratch for it; each shows at most 2 candidates. Per place: approve one candidate, or redraw (with a note
// the AI applies to the place, or without a note), at most 3 times. The video is rendered only after every place
// is approved; the job continues by itself after the last approval. Places stay only in this video's folder.
export function LocationReview({ job, format = 'dikey' }) {
  const t = useT();
  const [local, setLocal] = useState({}); // latest server state per place until the next poll
  const list = (job.locations || []).map((l) => (local[l.id] && local[l.id].version >= (l.version || 0) ? local[l.id].data : l));
  const approved = list.filter((l) => l.status === 'approved').length;
  const ratio = format === 'yatay' ? 'aspect-video' : format === 'kare' ? 'aspect-square' : 'aspect-[9/16]';
  const keep = (e) => setLocal((m) => ({ ...m, [e.id]: { data: e, version: Date.now() } }));

  return (
    <section className="mt-8 rounded-2xl border border-line bg-surface-2/50 p-4 sm:p-5" aria-label={t('locations.aria')}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="flex items-center gap-2 font-semibold text-ink"><MapPin className="size-4 text-brand-600" aria-hidden />{t('locations.title')}</h3>
          <p className="mt-1 text-[13px] text-muted">{t('locations.description', { n: list.length })}</p>
        </div>
        <Badge tone={approved === list.length ? 'brand' : 'neutral'}>{t('locations.approvedCount', { a: approved, n: list.length })}</Badge>
      </div>
      <ul className="mt-4 space-y-4">
        {list.map((l) => <PlaceCard key={l.id} place={l} videoId={job.projectId} ratio={ratio} onChange={keep} />)}
      </ul>
    </section>
  );
}

function PlaceCard({ place: l, videoId, ratio, onChange }) {
  const t = useT();
  const [busy, setBusy] = useState(null); // 'approve:k' | 'redraw' | 'note'
  const [note, setNote] = useState('');
  const [noteOpen, setNoteOpen] = useState(false);
  const [propsOpen, setPropsOpen] = useState(false);
  const [propIds, setPropIds] = useState(l.propIds || []);
  const cat = usePropCatalog();
  const propLabel = (p) => ((cat && cat.props.find((x) => x.id === p)) || { label: p }).label;
  const ok = l.status === 'approved';
  const left = l.redrawsLeft ?? 0;
  const base = `/api/videos/${videoId}/locations/${encodeURIComponent(l.id)}`;

  const approve = async (k) => {
    setBusy(`approve:${k}`);
    try { onChange(await api(`${base}/approve`, { body: { candidate: k } })); } catch (e) { toast(e.message, { kind: 'error' }); } finally { setBusy(null); }
  };
  const redraw = async (withNote) => {
    setBusy(withNote ? 'note' : 'redraw');
    try {
      onChange(await api(`${base}/redraw`, { body: withNote ? { note } : {} }));
      setNote('');
      setNoteOpen(false);
    } catch (e) {
      toast(e.message, { kind: 'error' });
    } finally {
      setBusy(null);
    }
  };

  // Öğeleri kullanıcı yazar: kaydedince mekân 2 yeni adayla yeniden çizilir (yeniden çizim hakkından düşmez)
  const saveProps = async () => {
    setBusy('props');
    try {
      onChange(await api(`${base}/props`, { body: { props: propIds } }));
      setPropsOpen(false);
      toast(t('locationProps.saved', { name: l.name }));
    } catch (e) {
      toast(e.message, { kind: 'error' });
    } finally {
      setBusy(null);
    }
  };
  const openProps = () => { setPropIds(l.propIds || []); setPropsOpen((v) => !v); };

  return (
    <li className={cn('rounded-xl border bg-surface p-3', ok ? 'border-brand-400 ring-1 ring-brand-300' : 'border-line')}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="font-medium text-ink">{l.name}</div>
          {l.description ? <p className="mt-0.5 text-[13px] text-muted">{l.description}</p> : null}
          <div className="mt-1.5 flex flex-wrap gap-1.5 text-[12px]">
            <Badge icon={Sun}>{l.lighting}</Badge>
            <Badge icon={Clock}>{l.time_of_day}</Badge>
            {(l.propIds || l.props || []).map((p) => <Badge key={p}>{propLabel(p)}</Badge>)}
          </div>
        </div>
        <Badge tone={ok ? 'brand' : 'neutral'} icon={ok ? Check : undefined}>{ok ? t('locations.approved') : t('locations.pending')}</Badge>
      </div>

      <div className={cn('mt-3 grid gap-3', l.candidates.length > 1 ? 'grid-cols-2' : 'grid-cols-1 sm:grid-cols-2')}>
        {l.candidates.map((c, i) => (
          <figure key={c.svg} className="overflow-hidden rounded-lg border border-line">
            <div className={cn('relative max-h-80 overflow-hidden bg-forest-900', ratio)}>
              <img src={c.svg} alt={`${l.name}: ${ok ? t('locations.approvedDrawing') : t('locations.candidate', { n: i + 1 })}`} className="absolute inset-0 size-full object-cover" loading="lazy" />
            </div>
            {!ok && (
              <figcaption className="p-2">
                <Button size="sm" className="w-full" icon={Check} loading={busy === `approve:${c.k}`} disabled={!!busy} onClick={() => approve(c.k)}>{t('locations.approveCandidate', { n: i + 1 })}</Button>
              </figcaption>
            )}
          </figure>
        ))}
      </div>

      {!ok && <div className="mt-3 space-y-2">
        <Button size="sm" variant="ghost" icon={Boxes} disabled={!!busy} onClick={openProps} aria-expanded={propsOpen}>{t('locationProps.edit')}</Button>
        {propsOpen && (
          <div className="space-y-2 rounded-lg border border-line bg-surface-2/60 p-3">
            <p className="text-[12px] text-muted">{t('locationProps.reviewHint', { max: (cat && cat.maxPerPlace) || 4 })}</p>
            <LocationPropsPicker value={propIds} onChange={setPropIds} max={(cat && cat.maxPerPlace) || 4} disabled={busy === 'props'} idPrefix={`props-${l.id}`} />
            <div className="flex flex-wrap gap-2">
              <Button size="sm" icon={RefreshCw} loading={busy === 'props'} disabled={!!busy} onClick={saveProps}>{t('locationProps.saveRedraw')}</Button>
              <Button size="sm" variant="ghost" disabled={!!busy} onClick={() => setPropsOpen(false)}>{t('common.cancel')}</Button>
            </div>
          </div>
        )}
      </div>}

      {!ok && (
        <div className="mt-3 space-y-2">
          {left > 0 ? (
            <>
              <div className="flex flex-wrap items-center gap-2">
                <Button size="sm" variant="secondary" icon={RefreshCw} loading={busy === 'redraw'} disabled={!!busy} onClick={() => redraw(false)}>{t('locations.redraw')}</Button>
                <Button size="sm" variant="ghost" icon={PencilLine} disabled={!!busy} onClick={() => setNoteOpen((v) => !v)} aria-expanded={noteOpen}>{t('locations.redrawWithNote')}</Button>
                <span className="text-[12px] text-muted">{t('locations.redrawsLeft', { left, max: l.maxRedraws })}</span>
              </div>
              {noteOpen && (
                <div className="space-y-2">
                  <Textarea rows={2} maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} placeholder={t('locations.notePlaceholder')} aria-label={t('locations.noteAria', { name: l.name })} />
                  <Button size="sm" icon={RefreshCw} loading={busy === 'note'} disabled={!!busy || !note.trim()} onClick={() => redraw(true)}>{t('locations.redrawNote')}</Button>
                </div>
              )}
            </>
          ) : (
            <p className="flex items-center gap-2 rounded-lg bg-surface-2 px-3 py-2 text-[13px] text-ink" role="status">
              <Info className="size-4 text-brand-600" aria-hidden />{t('locations.noRedraws', { max: l.maxRedraws })}
            </p>
          )}
        </div>
      )}
    </li>
  );
}
