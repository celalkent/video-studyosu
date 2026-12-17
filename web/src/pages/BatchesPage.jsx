import { useCallback, useEffect, useState } from 'react';
import { ListVideo, Plus, X, Trash2, CircleCheck, CircleAlert, Loader2, Clock, Ban, ExternalLink } from 'lucide-react';
import { api } from '../lib/api';
import { toast, useAppStore } from '../store/useAppStore';
import { useWizardStore, buildRequest, DEFAULTS } from '../store/useWizardStore';
import { PageHeader } from '../components/layout/PageHeader';
import { Button } from '../components/ui/Button';
import { Badge, Callout, Card, Skeleton } from '../components/ui/Card';
import { EmptyState, ProgressBar } from '../components/ui/Feedback';
import { Field, Input, Textarea } from '../components/ui/Form';
import { Modal, ConfirmDialog } from '../components/ui/Modal';
import { cn } from '../lib/cn';
import { useT, fmtDate } from '../i18n';
import { QualityBadge } from '../features/video/QualityReport';

const FINAL = ['done', 'error', 'cancelled'];
const ITEM_ICON = { pending: Clock, running: Loader2, done: CircleCheck, error: CircleAlert, cancelled: Ban };
const ITEM_TONE = { pending: 'text-muted', running: 'text-brand-600', done: 'text-brand-700', error: 'text-danger-600', cancelled: 'text-muted' };

// Toplu üretim: konu listesi aynı ayarlarla sırayla videoya dönüşür (mekânlar otomatik onaylanır).
// Ayarlar bir seriden ya da sihirbazdaki mevcut seçimlerden gelir; sunucu tek tek, sırayla üretir.
export function BatchesPage() {
  const t = useT();
  const [list, setList] = useState(null);
  const [max, setMax] = useState(20);
  const [creating, setCreating] = useState(false);
  const [removing, setRemoving] = useState(null);
  const [busy, setBusy] = useState(false);

  // Kapatma işlevi sabit: liste yenilense de (süren üretimde 4 sn'de bir) açık pencerenin odağı kaymaz
  const closeNew = useCallback(() => setCreating(false), []);
  const load = () => api('/api/batches').then((r) => { setList(r.batches); setMax(r.maxTopics); }).catch(() => setList([]));
  useEffect(() => { load(); }, []);
  // süren toplu üretim varken liste birkaç saniyede bir yenilenir
  const live = !!(list && list.some((b) => !FINAL.includes(b.status)));
  useEffect(() => {
    if (!live) return undefined;
    const id = setInterval(load, 4000);
    return () => clearInterval(id);
  }, [live]);

  const cancel = async (b) => {
    try { await api(`/api/batches/${b.id}/cancel`, { method: 'POST' }); toast(t('batches.cancelled', { name: b.name })); load(); } catch (e) { toast(e.message, { kind: 'error' }); }
  };
  const remove = async () => {
    setBusy(true);
    try { await api(`/api/batches/${removing.id}`, { method: 'DELETE' }); setRemoving(null); load(); } catch (e) { toast(e.message, { kind: 'error' }); } finally { setBusy(false); }
  };

  return (
    <div>
      <PageHeader title={t('batches.title')} description={t('batches.description')} action={<Button icon={Plus} onClick={() => setCreating(true)}>{t('batches.new')}</Button>} />
      {!list ? (
        <div className="space-y-3"><Skeleton className="h-28" /><Skeleton className="h-28" /></div>
      ) : !list.length ? (
        <EmptyState icon={ListVideo} title={t('batches.emptyTitle')} action={<Button icon={Plus} onClick={() => setCreating(true)}>{t('batches.new')}</Button>}>{t('batches.emptyBody')}</EmptyState>
      ) : (
        <ul className="space-y-4">
          {list.map((b) => <BatchCard key={b.id} batch={b} onCancel={() => cancel(b)} onRemove={() => setRemoving(b)} />)}
        </ul>
      )}
      <NewBatchModal open={creating} max={max} onClose={closeNew} onCreated={() => { setCreating(false); load(); }} />
      <ConfirmDialog open={!!removing} title={t('batches.removeTitle')} confirmLabel={t('batches.remove')} onConfirm={remove} onClose={() => setRemoving(null)} busy={busy}>
        {t('batches.removeBody')}
      </ConfirmDialog>
    </div>
  );
}

function BatchCard({ batch: b, onCancel, onRemove }) {
  const t = useT();
  const navigate = useAppStore((s) => s.navigate);
  const finished = FINAL.includes(b.status);
  const handled = b.items.filter((i) => FINAL.includes(i.status)).length;
  return (
    <Card as="li" className="p-4 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="font-semibold text-ink">{b.name}</div>
          <div className="mt-0.5 text-[12px] text-muted">
            {fmtDate(b.created_at)} · {t('batches.summary', { n: b.total, duration: b.settings.duration })} · {t(`batches.status.${b.status}`)}
          </div>
        </div>
        <div className="flex gap-2">
          {!finished && <Button size="sm" variant="secondary" icon={X} onClick={onCancel}>{t('batches.cancel')}</Button>}
          {finished && <Button size="sm" variant="ghost" icon={Trash2} onClick={onRemove}>{t('batches.remove')}</Button>}
        </div>
      </div>
      <div className="mt-3"><ProgressBar value={Math.round((handled / b.total) * 100)} label={t('batches.progress', { done: b.done, failed: b.failed, total: b.total })} /></div>
      <ol className="mt-3 divide-y divide-line rounded-xl border border-line">
        {b.items.map((i, k) => {
          const Icon = ITEM_ICON[i.status] || Clock;
          return (
            <li key={k} className="flex items-start gap-3 px-3 py-2.5 text-[13px]">
              <Icon className={cn('mt-0.5 size-4 shrink-0', ITEM_TONE[i.status], i.status === 'running' && 'animate-spin')} aria-hidden />
              <div className="min-w-0 flex-1">
                <div className="text-ink">{i.topic}</div>
                {i.error && <div className="mt-0.5 text-[12px] text-danger-600">{i.error}</div>}
              </div>
              <QualityBadge status={i.quality} className="shrink-0" />
              <span className="shrink-0 text-[12px] text-muted">{t(`batches.item.${i.status}`)}</span>
              {i.status === 'done' && i.projectId && (
                <button type="button" onClick={() => navigate(`/videos/${i.projectId}`)} className="inline-flex shrink-0 items-center gap-1 text-[12px] font-medium text-brand-700 hover:underline">
                  {t('batches.open')}<ExternalLink className="size-3" aria-hidden />
                </button>
              )}
            </li>
          );
        })}
      </ol>
    </Card>
  );
}

function NewBatchModal({ open, max, onClose, onCreated }) {
  const t = useT();
  const wizard = useWizardStore((s) => s.values);
  const [series, setSeries] = useState(null);
  const [source, setSource] = useState('wizard'); // 'wizard' | seri id
  const [name, setName] = useState('');
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    api('/api/series').then((r) => { setSeries(r.series || []); if (r.series && r.series.length) setSource((s) => (s === 'wizard' ? r.series[0].id : s)); }).catch(() => setSeries([]));
  }, [open]);

  const topics = [...new Set(text.split('\n').map((x) => x.trim()).filter(Boolean))];
  const chosen = source === 'wizard' ? null : (series || []).find((s) => s.id === source);
  const values = chosen ? { ...DEFAULTS, ...chosen.settings } : wizard;
  const missingProfile = !values.styleProfileId;

  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      const { topic: _t, ...settings } = buildRequest({ ...values, topic: 'x', brief: '' }); // konuya özel ayrıntı toplu üretime taşınmaz
      await api('/api/batches', { body: { name: name.trim() || undefined, topics, settings } });
      toast(t('batches.started', { n: topics.length }));
      setText('');
      setName('');
      onCreated();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={t('batches.newTitle')}
      description={t('batches.newDesc')}
      className="sm:max-w-2xl"
      footer={(
        <>
          <Button variant="ghost" onClick={onClose}>{t('common.cancel')}</Button>
          <Button icon={ListVideo} loading={busy} disabled={!topics.length || topics.length > max || missingProfile} onClick={submit}>{t('batches.start', { n: topics.length })}</Button>
        </>
      )}
    >
      <div className="space-y-4">
        <Field id="batch-source" label={t('batches.source')} hint={t('batches.sourceHint')}>
          <select id="batch-source" value={source} onChange={(e) => setSource(e.target.value)} className="w-full rounded-xl border border-line bg-surface px-3 py-2.5 text-sm text-ink">
            {(series || []).map((s) => <option key={s.id} value={s.id}>{t('batches.fromSeries', { name: s.name })}</option>)}
            <option value="wizard">{t('batches.fromWizard')}</option>
          </select>
        </Field>
        <p className="text-[12px] text-muted">{t('batches.settingsLine', { duration: values.duration, format: values.format, audience: values.audience, engine: values.engine === 'blender' ? '3B' : '2B' })}</p>
        {missingProfile && <Callout tone="warn">{t('batches.needProfile')}</Callout>}
        <Field id="batch-name" label={t('batches.name')}>
          <Input id="batch-name" value={name} maxLength={60} onChange={(e) => setName(e.target.value)} placeholder={t('batches.namePlaceholder')} />
        </Field>
        <Field id="batch-topics" label={t('batches.topics')} hint={t('batches.topicsHint', { max })} counter={<span className={cn('text-[12px]', topics.length > max ? 'text-danger-600' : 'text-muted')}>{topics.length}/{max}</span>}>
          <Textarea id="batch-topics" rows={8} value={text} onChange={(e) => setText(e.target.value)} placeholder={t('batches.topicsPlaceholder')} />
        </Field>
        <Callout tone="info">{t('batches.autoNote')}</Callout>
        {error && <Callout tone="danger">{error}</Callout>}
      </div>
    </Modal>
  );
}
