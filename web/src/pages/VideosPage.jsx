import { useEffect, useMemo, useState } from 'react';
import { motion } from 'motion/react';
import { AlertTriangle, ArrowDownWideNarrow, Brush, CircleCheck, Download, ExternalLink, Film, MoreHorizontal, Plus, Search, Trash2, Undo2 } from 'lucide-react';
import { useProjectsStore } from '../store/useProjectsStore';
import { useLibraryStore } from '../store/useLibraryStore';
import { useAppStore, toast } from '../store/useAppStore';
import { useJobStore, isRunning } from '../store/useJobStore';
import { VideoCard, styleName } from '../features/video/VideoCard';
import { Button } from '../components/ui/Button';
import { Input, Segmented } from '../components/ui/Form';
import { Callout, Skeleton } from '../components/ui/Card';
import { Dropdown, EmptyState } from '../components/ui/Feedback';
import { ConfirmDialog } from '../components/ui/Modal';
import { PageHeader } from '../components/layout/PageHeader';
import { useT, locale } from '../i18n';

const SORTS = ['recent', 'oldest', 'title'];
const STATES = ['yok', 'sirada', 'yayinda', 'hata'];
const NAMES = { youtube: 'YouTube', instagram: 'Instagram' };
const save = (url) => { const a = document.createElement('a'); a.href = `${url}${url.includes('?') ? '&' : '?'}download=1`; a.download = ''; a.click(); };

// Shared header lives in components/layout; re-exported for the pages that import it from here.
export { PageHeader };

// Finished videos of every style in one list; drawn inside the Projeler page, which has its own header and tabs
export function VideosPage() {
  const t = useT();
  const { videos, loaded, error, refresh, remove, mark } = useLibraryStore();
  const refreshProjects = useProjectsStore((s) => s.refresh);
  const navigate = useAppStore((s) => s.navigate);
  const job = useJobStore((s) => s.job);
  const [q, setQ] = useState('');
  const [sort, setSort] = useState('recent');
  const [state, setState] = useState('all');
  const [style, setStyle] = useState('all');
  const [del, setDel] = useState(null);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    refresh();
    window.addEventListener('focus', refresh);
    return () => window.removeEventListener('focus', refresh);
  }, [refresh]);

  const styles = useMemo(() => [...new Set(videos.map((v) => v.sayfa))], [videos]);
  const found = useMemo(() => {
    const term = q.trim().toLocaleLowerCase(locale());
    return videos.filter((v) => (style === 'all' || v.sayfa === style) && (!term || `${v.baslik} ${v.konu}`.toLocaleLowerCase(locale()).includes(term)));
  }, [videos, q, style]);
  const list = useMemo(() => found.filter((v) => state === 'all' || v.durum === state)
    .sort((a, b) => (sort === 'title' ? a.baslik.localeCompare(b.baslik, locale()) : sort === 'oldest' ? a.bitti.localeCompare(b.bitti) : b.bitti.localeCompare(a.bitti))), [found, state, sort]);
  const count = (s) => found.filter((v) => v.durum === s).length;
  const states = STATES.filter((s) => s !== 'hata' || state === 'hata' || videos.some((v) => v.durum === 'hata'));

  const confirmDelete = async () => {
    setDeleting(true);
    try {
      await remove(del);
      if (del.kaynak === 'videos') refreshProjects();
      toast(t('videos.deleted'), { kind: 'success' });
      setDel(null);
    } catch (e) {
      toast(e.message, { kind: 'error' });
    } finally {
      setDeleting(false);
    }
  };
  const setPublished = (v, on) => mark(v, on).catch((e) => toast(e.message, { kind: 'error' }));
  const actions = (v) => [
    { label: t('videos.open'), icon: ExternalLink, onSelect: () => navigate(`/${v.sayfa}/${v.id}`) },
    ...v.klipler.map((k) => ({ label: v.klipler.length > 1 ? t('library.download', { lang: k.dil.toUpperCase(), format: t(`brand.format.${k.format}`) }) : t('videos.downloadMp4'), icon: Download, onSelect: () => save(k.adres) })),
    ...v.yayinlar.map((y) => ({ label: t('library.openOn', { name: NAMES[y.platform] }), icon: ExternalLink, onSelect: () => window.open(y.url, '_blank', 'noopener') })),
    ...(v.elle ? [{ label: t('library.unmark'), icon: Undo2, onSelect: () => setPublished(v, false) }] : v.durum !== 'yayinda' ? [{ label: t('library.mark'), icon: CircleCheck, onSelect: () => setPublished(v, true) }] : []),
    { label: t('common.delete'), icon: Trash2, danger: true, disabled: v.kaynak === 'videos' && isRunning(job) && job.projectId === v.id, onSelect: () => setDel(v) },
  ];

  return (
    <div>
      {error && <Callout tone="danger" icon={AlertTriangle} className="mb-6">{error}</Callout>}
      {videos.length > 0 && (
        <div className="mb-6 space-y-3">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted" aria-hidden />
              <label htmlFor="video-search" className="sr-only">{t('videos.search')}</label>
              <Input id="video-search" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('videos.searchPlaceholder')} className="pl-9" />
            </div>
            <div className="flex gap-3">
              {styles.length > 1 && (
                <Dropdown
                  label={t('library.style')}
                  align="left"
                  trigger={({ toggle, props }) => <Button variant="secondary" icon={Brush} onClick={toggle} {...props}>{style === 'all' ? t('library.allStyles') : styleName(t, style)}</Button>}
                  items={['all', ...styles].map((s) => ({ label: s === 'all' ? t('library.allStyles') : styleName(t, s), onSelect: () => setStyle(s) }))}
                />
              )}
              <Dropdown
                label={t('videos.sort')}
                trigger={({ toggle, props }) => <Button variant="secondary" icon={ArrowDownWideNarrow} onClick={toggle} {...props}>{t(`videos.sort_${sort}`)}</Button>}
                items={SORTS.map((k) => ({ label: t(`videos.sort_${k}`), onSelect: () => setSort(k) }))}
              />
            </div>
          </div>
          <div className="overflow-x-auto">
            <Segmented size="sm" label={t('library.filter')} value={state} onChange={setState} options={[{ value: 'all', label: `${t('common.all')} (${found.length})` }, ...states.map((s) => ({ value: s, label: `${t(`library.state.${s}`)} (${count(s)})` }))]} className="whitespace-nowrap" />
          </div>
        </div>
      )}

      {!loaded ? (
        <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-72 rounded-2xl" />)}</div>
      ) : !videos.length ? (!error && (
        <EmptyState icon={Film} title={t('videos.emptyTitle')} action={<Button icon={Plus} onClick={() => navigate('/new')}>{t('videos.createFirst')}</Button>}>
          {t('videos.emptyText')}
        </EmptyState>
      )) : !list.length ? (
        <EmptyState icon={Search} title={t('videos.noResults')}>{t('library.noResults')}</EmptyState>
      ) : (
        <ul className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
          {list.map((v, i) => (
            <motion.li key={`${v.kaynak}/${v.id}`} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: Math.min(i, 8) * 0.03 }}>
              <VideoCard
                video={v}
                onOpen={() => navigate(`/${v.sayfa}/${v.id}`)}
                menu={
                  <Dropdown
                    label={t('videos.actions')}
                    trigger={({ toggle, props }) => (
                      <button type="button" onClick={toggle} {...props} className="grid size-9 place-items-center rounded-lg text-muted hover:bg-surface-2 hover:text-ink" aria-label={t('videos.actions')}>
                        <MoreHorizontal className="size-4" aria-hidden />
                      </button>
                    )}
                    items={actions(v)}
                  />
                }
              />
            </motion.li>
          ))}
        </ul>
      )}

      <ConfirmDialog open={!!del} title={t('videos.deleteTitle')} confirmLabel={t('videos.deleteConfirm')} busy={deleting} onClose={() => setDel(null)} onConfirm={confirmDelete}>
        {del && t('library.deleteText', { title: del.baslik })}
      </ConfirmDialog>
    </div>
  );
}
