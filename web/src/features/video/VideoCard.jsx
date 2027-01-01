import { Layers } from 'lucide-react';
import { useProjectsStore, latestVersion } from '../../store/useProjectsStore';
import { useJobStore, isRunning } from '../../store/useJobStore';
import { fmtDate } from '../../lib/options';
import { Badge } from '../../components/ui/Card';
import { cn } from '../../lib/cn';
import { QualityBadge } from './QualityReport';
import { useT } from '../../i18n';

const TONES = { yok: 'neutral', sirada: 'info', yayinda: 'brand', hata: 'danger' };
const SHAPE = { dikey: 'vertical', yatay: 'horizontal', kare: 'square' };
export const styleName = (t, page) => (page === 'videos' ? t('library.wizard') : t(`nav.${page}`));
const hide = (e) => { e.currentTarget.style.display = 'none'; };

// Card of one finished video of any style (GET /api/library): poster, shape, length, languages, style, publishing state.
// Wizard videos also show their quality, version count and running job. menu: element pinned to the bottom-right corner.
export function VideoCard({ video: v, onOpen, menu }) {
  const t = useT();
  const project = useProjectsStore((s) => (v.kaynak === 'videos' ? s.projects.find((p) => p.projectId === v.id) : null));
  const job = useJobStore((s) => s.job);
  const busy = !!project && isRunning(job) && job.projectId === v.id;
  const formats = [...new Set(v.klipler.map((k) => k.format))];
  const langs = [...new Set(v.klipler.map((k) => k.dil))];
  const wide = v.klipler[0].format === 'yatay';
  return (
    <article className="group relative flex h-full focus-within:z-10 hover:z-10 flex-col rounded-[var(--radius-card)] border border-line bg-surface shadow-soft transition-[box-shadow,transform] duration-200 hover:-translate-y-0.5 hover:shadow-lift">
      <button type="button" onClick={onOpen} className="block w-full flex-1 rounded-[var(--radius-card)] text-left" aria-label={t('projectCard.openAria', { title: v.baslik })}>
        <div className="relative aspect-video overflow-hidden rounded-t-[var(--radius-card)] bg-forest-900">
          {!wide && <img src={v.kapak} alt="" aria-hidden loading="lazy" className="absolute inset-0 h-full w-full scale-110 object-cover opacity-60 blur-xl" onError={hide} />}
          <img src={v.kapak} alt="" loading="lazy" className={cn('relative h-full w-full transition-transform duration-500 group-hover:scale-105', wide ? 'object-cover' : 'object-contain')} onError={hide} />
          <div className="absolute inset-0 bg-gradient-to-t from-forest-950/70 via-transparent" aria-hidden />
          <div className="absolute top-3 left-3 flex flex-wrap gap-1.5">
            {formats.map((f) => <Badge key={f} tone="dark">{t(`format.${SHAPE[f]}.label`).split(' ')[0]}</Badge>)}
            {v.sure && <Badge tone="dark">{t('units.sec', { n: v.sure })}</Badge>}
            {langs.map((d) => <Badge key={d} tone="dark">{d.toUpperCase()}</Badge>)}
          </div>
          {busy ? <Badge tone="brand" className="absolute top-3 right-3">{t('projectCard.busy')}</Badge> : project && <QualityBadge status={latestVersion(project)?.quality?.status} className="absolute top-3 right-3" />}
          {project?.versions.length > 1 && <span className="absolute bottom-3 left-3 inline-flex items-center gap-1 text-[12px] text-white/90"><Layers className="size-3.5" aria-hidden />{t('projectCard.versions', { n: project.versions.length })}</span>}
        </div>
        <div className={cn('p-4', menu && 'pr-12')}>
          <h3 className="line-clamp-1 font-semibold text-ink">{v.baslik}</h3>
          <p className="mt-0.5 line-clamp-1 text-[13px] text-muted">{styleName(t, v.sayfa)}, {fmtDate(v.bitti)}</p>
          <Badge tone={TONES[v.durum]} className="mt-2.5">{t(`library.state.${v.durum}`)}</Badge>
        </div>
      </button>
      {menu && <div className="absolute right-2 bottom-3">{menu}</div>}
    </article>
  );
}
