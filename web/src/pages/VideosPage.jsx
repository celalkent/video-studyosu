import { useMemo, useState } from 'react';
import { motion } from 'motion/react';
import { Plus, Search, Film, MoreHorizontal, Download, Trash2, ExternalLink, ArrowDownWideNarrow } from 'lucide-react';
import { useProjectsStore, latestVersion } from '../store/useProjectsStore';
import { useAppStore, toast } from '../store/useAppStore';
import { useJobStore, isRunning } from '../store/useJobStore';
import { ProjectCard } from '../features/video/ProjectCard';
import { Button } from '../components/ui/Button';
import { Input } from '../components/ui/Form';
import { Skeleton } from '../components/ui/Card';
import { Dropdown, EmptyState } from '../components/ui/Feedback';
import { ConfirmDialog } from '../components/ui/Modal';
import { PageHeader } from '../components/layout/PageHeader';
import { cn } from '../lib/cn';
import { useT, locale } from '../i18n';

const SORTS = ['recent', 'oldest', 'title'];

// Shared header lives in components/layout; re-exported for the pages that import it from here.
export { PageHeader };

// bare: rendered inside the Projeler page, which draws its own header and tabs
export function VideosPage({ bare = false }) {
  const t = useT();
  const { projects, loaded, remove } = useProjectsStore();
  const navigate = useAppStore((s) => s.navigate);
  const job = useJobStore((s) => s.job);
  const [q, setQ] = useState('');
  const [sort, setSort] = useState('recent');
  const [del, setDel] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const list = useMemo(() => {
    const term = q.trim().toLocaleLowerCase(locale());
    const f = projects.filter((p) => !term || `${p.topic} ${p.versions.map((v) => v.title).join(' ')}`.toLocaleLowerCase(locale()).includes(term));
    const title = (p) => latestVersion(p)?.title || p.topic;
    return f.sort((a, b) => (sort === 'title' ? title(a).localeCompare(title(b), locale()) : sort === 'oldest' ? (a.createdAt || '').localeCompare(b.createdAt || '') : (b.updatedAt || '').localeCompare(a.updatedAt || '')));
  }, [projects, q, sort]);

  const confirmDelete = async () => {
    setDeleting(true);
    try {
      await remove(del.projectId);
      toast(t('videos.deleted'), { kind: 'success' });
      setDel(null);
    } catch (e) {
      toast(e.message, { kind: 'error' });
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div>
      {!bare && <PageHeader title={t('videos.title')} description={t('videos.description', { n: projects.length })} action={<Button icon={Plus} onClick={() => navigate('/new')}>{t('nav.newVideo')}</Button>} />}
      <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted" aria-hidden />
          <label htmlFor="video-search" className="sr-only">{t('videos.search')}</label>
          <Input id="video-search" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('videos.searchPlaceholder')} className="pl-9" />
        </div>
        <Dropdown
          label={t('videos.sort')}
          trigger={({ toggle, props }) => <Button variant="secondary" icon={ArrowDownWideNarrow} onClick={toggle} {...props}>{t(`videos.sort_${sort}`)}</Button>}
          items={SORTS.map((k) => ({ label: t(`videos.sort_${k}`), onSelect: () => setSort(k) }))}
        />
      </div>

      {!loaded ? (
        <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-72 rounded-2xl" />)}</div>
      ) : !projects.length ? (
        <EmptyState icon={Film} title={t('videos.emptyTitle')} action={<Button icon={Plus} onClick={() => navigate('/new')}>{t('videos.createFirst')}</Button>}>
          {t('videos.emptyText')}
        </EmptyState>
      ) : !list.length ? (
        <EmptyState icon={Search} title={t('videos.noResults')}>{t('videos.noResultsText', { q })}</EmptyState>
      ) : (
        <ul className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
          {list.map((p, i) => {
            const v = latestVersion(p);
            const busy = isRunning(job) && job.projectId === p.projectId;
            return (
              <motion.li key={p.projectId} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: Math.min(i, 8) * 0.03 }}>
                <ProjectCard
                  project={p}
                  busy={busy}
                  onOpen={() => navigate(`/videos/${p.projectId}`)}
                  menu={
                    <Dropdown
                      label={t('videos.actions')}
                      trigger={({ toggle, props }) => (
                        <button type="button" onClick={toggle} {...props} className={cn('grid size-9 place-items-center rounded-lg text-muted hover:bg-surface-2 hover:text-ink')} aria-label={t('videos.actions')}>
                          <MoreHorizontal className="size-4" aria-hidden />
                        </button>
                      )}
                      items={[
                        { label: t('videos.open'), icon: ExternalLink, onSelect: () => navigate(`/videos/${p.projectId}`) },
                        { label: t('videos.downloadMp4'), icon: Download, disabled: !v, onSelect: () => { const a = document.createElement('a'); a.href = v.downloadUrl; a.download = v.fileName; a.click(); } },
                        { label: t('common.delete'), icon: Trash2, danger: true, disabled: busy, onSelect: () => setDel(p) },
                      ]}
                    />
                  }
                />
              </motion.li>
            );
          })}
        </ul>
      )}

      <ConfirmDialog open={!!del} title={t('videos.deleteTitle')} confirmLabel={t('videos.deleteConfirm')} busy={deleting} onClose={() => setDel(null)} onConfirm={confirmDelete}>
        {del && t('videos.deleteText', { title: latestVersion(del)?.title || del.topic, n: del.versions.length })}
      </ConfirmDialog>
    </div>
  );
}
