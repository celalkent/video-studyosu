import { Layers } from 'lucide-react';
import { latestVersion } from '../../store/useProjectsStore';
import { thumbUrl } from './Timeline';
import { fmtDate, AUDIENCES, FORMATS } from '../../lib/options';
import { Badge } from '../../components/ui/Card';
import { cn } from '../../lib/cn';
import { QualityBadge } from './QualityReport';
import { useT } from '../../i18n';

// Video project card: real first-scene thumbnail, format/length badges, version count.
// menu: optional element (e.g. a Dropdown) pinned to the bottom-right corner.
export function ProjectCard({ project: p, busy = false, onOpen, menu }) {
  const t = useT();
  const v = latestVersion(p);
  const fmt = v?.design?.format || 'dikey';
  return (
    <article className="group relative h-full overflow-hidden rounded-[var(--radius-card)] border border-line bg-surface shadow-soft transition-[box-shadow,transform] duration-200 hover:-translate-y-0.5 hover:shadow-lift">
      <button type="button" onClick={onOpen} className="block w-full text-left" aria-label={t('projectCard.openAria', { title: v?.title || p.topic })}>
        <div className="relative aspect-video overflow-hidden bg-forest-900">
          {v && fmt !== 'yatay' && <img src={thumbUrl(v, 0)} alt="" aria-hidden loading="lazy" className="absolute inset-0 h-full w-full scale-110 object-cover opacity-60 blur-xl" onError={(e) => { e.currentTarget.style.display = 'none'; }} />}
          {v && <img src={thumbUrl(v, 0)} alt="" loading="lazy" className={cn('relative h-full w-full transition-transform duration-500 group-hover:scale-105', fmt === 'yatay' ? 'object-cover' : 'object-contain')} onError={(e) => { e.currentTarget.style.display = 'none'; }} />}
          <div className="absolute inset-0 bg-gradient-to-t from-forest-950/70 via-transparent" aria-hidden />
          <div className="absolute top-3 left-3 flex gap-1.5">
            <Badge tone="dark">{FORMATS.find((f) => f.value === fmt)?.label.split(' ')[0]}</Badge>
            <Badge tone="dark">{t('units.sec', { n: p.duration })}</Badge>
          </div>
          {busy ? <Badge tone="brand" className="absolute top-3 right-3">{t('projectCard.busy')}</Badge> : <QualityBadge status={v?.quality?.status} className="absolute top-3 right-3" />}
          <span className="absolute bottom-3 left-3 inline-flex items-center gap-1 text-[12px] text-white/90"><Layers className="size-3.5" aria-hidden />{t('projectCard.versions', { n: p.versions.length })}</span>
        </div>
        <div className={cn('p-4', menu && 'pr-12')}>
          <h3 className="line-clamp-1 font-semibold text-ink">{v?.title || p.topic}</h3>
          <p className="mt-0.5 line-clamp-1 text-[13px] text-muted">{p.topic}</p>
          <p className="mt-2 text-[12px] text-muted">{AUDIENCES.find((a) => a.value === p.audience)?.label} · {fmtDate(p.updatedAt)}</p>
        </div>
      </button>
      {menu && <div className="absolute right-2 bottom-3">{menu}</div>}
    </article>
  );
}
