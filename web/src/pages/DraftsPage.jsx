import { useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { FileClock, Trash2, ArrowRight, AlertCircle, Plus } from 'lucide-react';
import { useWizardStore, STEPS } from '../store/useWizardStore';
import { useAppStore, toast } from '../store/useAppStore';
import { summaryRows } from '../features/create/VideoSummary';
import { fmtDate } from '../lib/options';
import { Button } from '../components/ui/Button';
import { Badge } from '../components/ui/Card';
import { EmptyState } from '../components/ui/Feedback';
import { ConfirmDialog } from '../components/ui/Modal';
import { PageHeader } from '../components/layout/PageHeader';
import { useT } from '../i18n';

// Drafts are wizard selections saved in this browser ("Taslak kaydet", or automatically when generation fails).
export function DraftsPage({ bare = false }) {
  const t = useT();
  const { drafts, openDraft, deleteDraft } = useWizardStore();
  const navigate = useAppStore((s) => s.navigate);
  const [del, setDel] = useState(null);

  return (
    <div>
      {!bare && <PageHeader title={t('drafts.title')} description={t('drafts.description')} action={<Button icon={Plus} onClick={() => navigate('/new')}>{t('nav.newVideo')}</Button>} />}
      {!drafts.length ? (
        <EmptyState icon={FileClock} title={t('drafts.emptyTitle')}>{t('drafts.emptyText')}</EmptyState>
      ) : (
        <ul className="grid gap-4 lg:grid-cols-2">
          <AnimatePresence initial={false}>
            {drafts.map((d) => {
              const rows = summaryRows({ ...d.values });
              return (
                <motion.li key={d.id} layout initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, scale: 0.97 }}>
                  <article className="flex h-full flex-col rounded-2xl border border-line bg-surface p-5 shadow-soft">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <h2 className="line-clamp-2 font-semibold text-ink">{d.name}</h2>
                        <p className="mt-0.5 text-[12px] text-muted">{fmtDate(d.savedAt)} · {t('drafts.stoppedAt', { step: STEPS[d.step || 0].label })}</p>
                      </div>
                      {d.error ? <Badge tone="danger" icon={AlertCircle}>{t('drafts.failed')}</Badge> : <Badge>{t('drafts.badge')}</Badge>}
                    </div>
                    {d.error && <p className="mt-3 rounded-lg bg-danger-50 px-3 py-2 text-[12px] text-danger-600">{d.error}</p>}
                    <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-2 text-[12px]">
                      {rows.slice(1).map((r) => (
                        <div key={r.label} className="min-w-0"><dt className="text-muted">{r.label}</dt><dd className="truncate text-ink">{r.value}</dd></div>
                      ))}
                    </dl>
                    <div className="mt-5 flex justify-end gap-2 border-t border-line/70 pt-4">
                      <Button variant="ghost" size="sm" icon={Trash2} onClick={() => setDel(d)}>{t('common.delete')}</Button>
                      <Button size="sm" iconRight={ArrowRight} onClick={() => { openDraft(d.id); navigate('/new'); }}>{t('drafts.continue')}</Button>
                    </div>
                  </article>
                </motion.li>
              );
            })}
          </AnimatePresence>
        </ul>
      )}
      <ConfirmDialog open={!!del} title={t('drafts.deleteTitle')} confirmLabel={t('common.delete')} onClose={() => setDel(null)} onConfirm={() => { deleteDraft(del.id); setDel(null); toast(t('drafts.deleted')); }}>
        {t('drafts.deleteText', { name: del?.name })}
      </ConfirmDialog>
    </div>
  );
}
