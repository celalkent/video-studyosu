import { useEffect, useState } from 'react';
import { Layers, Save, X, Check } from 'lucide-react';
import { api } from '../../lib/api';
import { toast } from '../../store/useAppStore';
import { useWizardStore } from '../../store/useWizardStore';
import { Button } from '../../components/ui/Button';
import { Field, Input } from '../../components/ui/Form';
import { Modal, ConfirmDialog } from '../../components/ui/Modal';
import { seriesSettings } from '../../lib/series';
import { useT } from '../../i18n';

// Seriler, sayfalar arasında paylaşılan küçük bir önbellek: kaydetme ve silme listeyi yeniler
let cache = null;
const listeners = new Set();
async function refresh() {
  const r = await api('/api/series');
  cache = r.series || [];
  listeners.forEach((fn) => fn(cache));
  return cache;
}
function useSeries() {
  const [list, setList] = useState(cache);
  useEffect(() => {
    listeners.add(setList);
    if (!cache) refresh().catch(() => setList([]));
    return () => { listeners.delete(setList); };
  }, []);
  return list;
}

// Konu adımı: "Seriden başla". Seri uygulanınca konu korunur, diğer tüm ayarlar seriden gelir.
export function SeriesBar() {
  const t = useT();
  const list = useSeries();
  const applySeries = useWizardStore((s) => s.applySeries);
  const [removing, setRemoving] = useState(null);
  const [busy, setBusy] = useState(false);
  if (!list || !list.length) return null;

  const apply = (s) => {
    applySeries(s.settings);
    toast(t('series.applied', { name: s.name }));
  };
  const remove = async () => {
    setBusy(true);
    try {
      await api(`/api/series/${removing.id}`, { method: 'DELETE' });
      await refresh();
      toast(t('series.deleted', { name: removing.name }));
      setRemoving(null);
    } catch (e) {
      toast(e.message, { kind: 'error' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="rounded-2xl border border-line bg-surface px-4 py-3" aria-label={t('series.title')}>
      <div className="flex items-center gap-2 text-sm font-medium text-ink"><Layers className="size-4 text-brand-600" aria-hidden />{t('series.startFrom')}</div>
      <p className="mt-0.5 text-[12px] text-muted">{t('series.startHint')}</p>
      <ul className="mt-2.5 flex flex-wrap gap-2">
        {list.map((s) => (
          <li key={s.id} className="inline-flex items-center overflow-hidden rounded-full border border-line bg-surface-2/60">
            <button type="button" onClick={() => apply(s)} className="px-3 py-1.5 text-[13px] font-medium text-ink hover:bg-brand-50 hover:text-brand-800">{s.name}</button>
            <button type="button" onClick={() => setRemoving(s)} className="grid h-full place-items-center border-l border-line px-2 text-muted hover:bg-danger-50 hover:text-danger-600" aria-label={t('series.deleteAria', { name: s.name })}><X className="size-3.5" aria-hidden /></button>
          </li>
        ))}
      </ul>
      <ConfirmDialog open={!!removing} title={t('series.deleteTitle')} confirmLabel={t('series.delete')} onConfirm={remove} onClose={() => setRemoving(null)} busy={busy}>
        {removing ? t('series.deleteBody', { name: removing.name }) : null}
      </ConfirmDialog>
    </section>
  );
}

// Son adım: "Seri olarak kaydet". Aynı adla kaydetmek seriyi günceller.
export function SaveSeriesButton({ values }) {
  const t = useT();
  const list = useSeries();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const exists = !!(list && name.trim() && list.some((s) => s.name.toLocaleLowerCase('tr') === name.trim().toLocaleLowerCase('tr')));

  const save = async () => {
    if (!name.trim()) return;
    setBusy(true);
    try {
      const r = await api('/api/series', { body: { name: name.trim(), settings: seriesSettings(values) } });
      await refresh();
      toast(r.updated ? t('series.updated', { name: r.series.name }) : t('series.saved', { name: r.series.name }));
      setOpen(false);
    } catch (e) {
      toast(e.message, { kind: 'error' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <Button type="button" variant="secondary" size="sm" icon={Save} onClick={() => { setName(''); setOpen(true); }}>{t('series.saveAs')}</Button>
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title={t('series.saveTitle')}
        description={t('series.saveDesc')}
        footer={(
          <>
            <Button variant="ghost" onClick={() => setOpen(false)}>{t('common.cancel')}</Button>
            <Button icon={Check} loading={busy} disabled={!name.trim()} onClick={save}>{exists ? t('series.update') : t('series.save')}</Button>
          </>
        )}
      >
        <Field id="series-name" label={t('series.name')} hint={exists ? t('series.existsHint') : t('series.nameHint')}>
          <Input id="series-name" value={name} maxLength={40} autoFocus onChange={(e) => setName(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') save(); }} placeholder={t('series.namePlaceholder')} />
        </Field>
      </Modal>
    </>
  );
}
