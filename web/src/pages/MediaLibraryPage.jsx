import { useMemo, useState } from 'react';
import { motion } from 'motion/react';
import { Library, Download, Captions, Music4, FolderOpen, Play } from 'lucide-react';
import { useProjectsStore } from '../store/useProjectsStore';
import { useAppStore } from '../store/useAppStore';
import { useAudioStatus } from '../features/create/useAudioStatus';
import { thumbUrl } from '../features/video/Timeline';
import { fmtDate, FORMATS } from '../lib/options';
import { Segmented } from '../components/ui/Form';
import { Badge, Callout } from '../components/ui/Card';
import { EmptyState } from '../components/ui/Feedback';
import { PageHeader } from '../components/layout/PageHeader';
import { useT } from '../i18n';

// Every rendered file the user owns (all versions of all videos) and the sound effects in assets/sfx.
export function MediaLibraryPage() {
  const t = useT();
  const projects = useProjectsStore((s) => s.projects);
  const navigate = useAppStore((s) => s.navigate);
  const { status } = useAudioStatus();
  const [tab, setTab] = useState('videos');
  const files = useMemo(() => projects.flatMap((p) => p.versions.map((v) => ({ p, v }))).sort((a, b) => (b.v.createdAt || '').localeCompare(a.v.createdAt || '')), [projects]);

  return (
    <div>
      <PageHeader title={t('nav.assets')} description={t('assets.description')} />
      <Segmented className="mb-6" label={t('assets.type')} value={tab} onChange={setTab} options={[{ value: 'videos', label: t('assets.videoFiles', { n: files.length }) }, { value: 'sfx', label: t('assets.sfxTab', { n: status?.sfx.length ?? '…' }) }]} />

      {tab === 'videos' ? (
        !files.length ? <EmptyState icon={Library} title={t('assets.empty')}>{t('assets.emptyText')}</EmptyState> : (
          <div className="overflow-hidden rounded-2xl border border-line bg-surface shadow-soft">
            <table className="w-full text-left text-sm">
              <caption className="sr-only">{t('assets.caption')}</caption>
              <thead className="bg-surface-2 text-[12px] text-muted">
                <tr><th scope="col" className="px-4 py-3 font-medium">{t('assets.file')}</th><th scope="col" className="hidden px-4 py-3 font-medium md:table-cell">{t('step.format')}</th><th scope="col" className="hidden px-4 py-3 font-medium sm:table-cell">{t('assets.date')}</th><th scope="col" className="px-4 py-3 text-right font-medium">{t('assets.download')}</th></tr>
              </thead>
              <tbody className="divide-y divide-line/70">
                {files.map(({ p, v }, i) => (
                  <motion.tr key={`${p.projectId}-${v.version}`} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: Math.min(i, 12) * 0.02 }} className="hover:bg-surface-2/60">
                    <td className="px-4 py-3">
                      <button type="button" onClick={() => navigate(`/videos/${p.projectId}`)} className="flex items-center gap-3 text-left">
                        <span className="relative h-10 w-16 shrink-0 overflow-hidden rounded-md bg-forest-900">
                          <img src={thumbUrl(v, 0)} alt="" loading="lazy" className="h-full w-full object-cover" onError={(e) => { e.currentTarget.style.display = 'none'; }} />
                          <Play className="absolute inset-0 m-auto size-4 text-white/80" aria-hidden />
                        </span>
                        <span className="min-w-0">
                          <span className="line-clamp-1 font-medium text-ink">{v.title}</span>
                          <span className="block text-[12px] text-muted">{v.fileName} · <Badge className="ml-0.5">v{v.version}</Badge></span>
                        </span>
                      </button>
                    </td>
                    <td className="hidden px-4 py-3 text-muted md:table-cell">{FORMATS.find((f) => f.value === (v.design?.format || 'dikey'))?.label} · {t('units.sec', { n: p.duration })}</td>
                    <td className="hidden px-4 py-3 text-muted sm:table-cell">{fmtDate(v.createdAt)}</td>
                    <td className="px-4 py-3">
                      <div className="flex justify-end gap-1">
                        <a href={v.downloadUrl} download={v.fileName} className="grid size-9 place-items-center rounded-lg text-muted hover:bg-brand-50 hover:text-brand-700" aria-label={t('assets.downloadAria', { name: v.fileName })}><Download className="size-4" aria-hidden /></a>
                        <a href={`/api/videos/${p.projectId}/v/${v.version}/srt`} download className="grid size-9 place-items-center rounded-lg text-muted hover:bg-brand-50 hover:text-brand-700" aria-label={t('assets.srtAria', { v: v.version })}><Captions className="size-4" aria-hidden /></a>
                      </div>
                    </td>
                  </motion.tr>
                ))}
              </tbody>
            </table>
          </div>
        )
      ) : (
        <div className="space-y-4">
          {status && !status.sfx.length ? (
            <EmptyState icon={FolderOpen} title={t('assets.noSfx')}>
              {t('assets.noSfxBefore')} <code className="rounded bg-surface-2 px-1">assets/sfx/</code> {t('assets.noSfxAfter')}
            </EmptyState>
          ) : (
            <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {(status?.sfx || []).map((fx) => (
                <li key={fx} className="flex items-center gap-3 rounded-2xl border border-line bg-surface p-4 shadow-soft">
                  <span className="grid size-10 place-items-center rounded-xl bg-brand-100 text-brand-700"><Music4 className="size-4" aria-hidden /></span>
                  <div><div className="font-medium">{fx}</div><div className="text-[12px] text-muted">assets/sfx/{fx}</div></div>
                </li>
              ))}
            </ul>
          )}
          <Callout tone="info">{t('assets.sfxNote')}</Callout>
        </div>
      )}
    </div>
  );
}
