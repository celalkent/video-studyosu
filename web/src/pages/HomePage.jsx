import { useMemo } from 'react';
import { motion } from 'motion/react';
import { Plus, Film, Layers, Clock, TrendingUp, FileClock, ArrowRight, AlertCircle, LayoutTemplate, Sparkles } from 'lucide-react';
import { useAppStore } from '../store/useAppStore';
import { useProjectsStore } from '../store/useProjectsStore';
import { useWizardStore, STEPS } from '../store/useWizardStore';
import { useJobStore, isRunning } from '../store/useJobStore';
import { computeStats, fmtMinutes } from '../lib/stats';
import { TEMPLATES } from '../lib/templates';
import { fmtDate } from '../lib/options';
import { Button } from '../components/ui/Button';
import { Card, Badge, Skeleton } from '../components/ui/Card';
import { EmptyState } from '../components/ui/Feedback';
import { StatCard } from '../components/ui/StatCard';
import { SectionHeader } from '../components/layout/PageHeader';
import { ProjectCard } from '../features/video/ProjectCard';
import { TemplateCard, useApplyTemplate } from '../features/templates/TemplateCard';
import { stepNav } from '../components/layout/Sidebar';
import { t, useT } from '../i18n';

const greeting = () => {
  const h = new Date().getHours();
  return t(h < 6 ? 'home.greetNight' : h < 12 ? 'home.greetMorning' : h < 18 ? 'home.greetDay' : 'home.greetEvening');
};

export function HomePage() {
  useT();
  const user = useAppStore((s) => s.user);
  const navigate = useAppStore((s) => s.navigate);
  const { projects, loaded } = useProjectsStore();
  const { drafts, openDraft, values, step } = useWizardStore();
  const job = useJobStore((s) => s.job);
  const applyTpl = useApplyTemplate();
  const stats = useMemo(() => computeStats(projects), [projects]);
  const recent = useMemo(() => [...projects].sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || '')).slice(0, 3), [projects]);
  const inProgress = values.topic.trim() && step > 0;

  return (
    <div className="space-y-10">
      {/* Welcome */}
      <motion.section
        initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
        className="relative overflow-hidden rounded-[22px] border border-line bg-surface p-6 shadow-soft sm:p-8"
        aria-labelledby="welcome-title"
      >
        <div className="pointer-events-none absolute -top-24 -right-24 size-72 rounded-full bg-brand-100/70 blur-3xl" aria-hidden />
        <div className="relative flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
          <div className="max-w-xl">
            <p className="text-[13px] font-medium text-brand-700">{greeting()}{user ? `, ${user}` : ''}</p>
            <h1 id="welcome-title" className="mt-1 text-[26px] font-semibold tracking-tight text-ink sm:text-[30px]">{t('home.title')}</h1>
            <p className="mt-2 text-sm text-muted">{t('home.subtitle')}</p>
            {inProgress && (
              <button type="button" onClick={() => navigate('/new')} className="mt-4 inline-flex max-w-full items-center gap-2 rounded-full border border-brand-200 bg-brand-50 px-3 py-1.5 text-[13px] text-brand-800 hover:bg-brand-100">
                <Sparkles className="size-3.5 shrink-0" aria-hidden />
                <span className="truncate">{t('home.continue')} <strong className="font-semibold">{values.topic}</strong> · {stepNav(step)}</span>
                <ArrowRight className="size-3.5 shrink-0" aria-hidden />
              </button>
            )}
          </div>
          <div className="flex flex-wrap gap-2">
            <Button size="lg" icon={Plus} onClick={() => navigate('/new')}>{t('home.create')}</Button>
            <Button size="lg" variant="secondary" icon={LayoutTemplate} onClick={() => navigate('/templates')}>{t('nav.templates')}</Button>
          </div>
        </div>
      </motion.section>

      {/* Statistics */}
      <section aria-label={t('home.stats')} className="grid grid-cols-2 gap-4 xl:grid-cols-4">
        <StatCard icon={Film} label={t('home.totalVideos')} value={stats.projects} note={t('home.draftsWaiting', { n: drafts.length })} />
        <StatCard icon={Layers} label={t('home.totalProductions')} value={stats.productions} note={t('home.revisionVersions', { n: stats.revisions })} delay={0.04} />
        <StatCard icon={Clock} label={t('home.content')} value={fmtMinutes(stats.seconds)} note={t('home.contentNote')} delay={0.08} />
        <StatCard icon={TrendingUp} label={t('home.last30')} value={stats.last30} note={t('home.thisWeek', { n: stats.last7 })} delay={0.12} />
      </section>

      <div className="grid items-start gap-8 xl:grid-cols-[minmax(0,1fr)_340px]">
        {/* Recent projects */}
        <section aria-labelledby="recent-title">
          <SectionHeader
            title={<span id="recent-title">{t('home.recent')}</span>}
            description={isRunning(job) && job.kind === 'create' ? t('nav.preparing', { stage: job.topic }) : t('home.recentDesc')}
            action={projects.length > 0 && <Button variant="ghost" size="sm" iconRight={ArrowRight} onClick={() => navigate('/videos')}>{t('home.seeAll')}</Button>}
          />
          {!loaded ? (
            <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-64 rounded-2xl" />)}</div>
          ) : !recent.length ? (
            <EmptyState icon={Film} title={t('videos.emptyTitle')} action={<Button icon={Plus} onClick={() => navigate('/new')}>{t('videos.createFirst')}</Button>}>
              {t('home.emptyText')}
            </EmptyState>
          ) : (
            <ul className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {recent.map((p, i) => (
                <motion.li key={p.projectId} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.05 }}>
                  <ProjectCard project={p} busy={isRunning(job) && job.projectId === p.projectId} onOpen={() => navigate(`/videos/${p.projectId}`)} />
                </motion.li>
              ))}
            </ul>
          )}
        </section>

        {/* Drafts */}
        <section aria-labelledby="drafts-title">
          <SectionHeader
            title={<span id="drafts-title">{t('drafts.title')}</span>}
            description={t('home.draftsDesc')}
            action={drafts.length > 0 && <Button variant="ghost" size="sm" onClick={() => navigate('/drafts')}>{t('common.all')}</Button>}
          />
          <Card className="divide-y divide-line">
            {!drafts.length ? (
              <div className="flex flex-col items-center px-5 py-10 text-center">
                <FileClock className="size-6 text-brand-600" aria-hidden />
                <p className="mt-2 text-sm font-medium text-ink">{t('drafts.emptyTitle')}</p>
                <p className="mt-0.5 text-[12px] text-muted">{t('home.draftsHint')}</p>
              </div>
            ) : drafts.slice(0, 4).map((d) => (
              <button key={d.id} type="button" onClick={() => { openDraft(d.id); navigate('/new'); }} className="flex w-full items-center gap-3 px-4 py-3 text-left transition-colors first:rounded-t-[var(--radius-card)] last:rounded-b-[var(--radius-card)] hover:bg-surface-2">
                <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-brand-50 text-brand-700">{d.error ? <AlertCircle className="size-4 text-danger-600" aria-hidden /> : <FileClock className="size-4" aria-hidden />}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium text-ink">{d.name}</span>
                  <span className="block truncate text-[12px] text-muted">{fmtDate(d.savedAt)} · {STEPS[d.step || 0].label}</span>
                </span>
                {d.error ? <Badge tone="danger">{t('drafts.failed')}</Badge> : <ArrowRight className="size-4 shrink-0 text-muted" aria-hidden />}
              </button>
            ))}
          </Card>
        </section>
      </div>

      {/* Templates */}
      <section aria-labelledby="tpl-title">
        <SectionHeader
          title={<span id="tpl-title">{t('home.templates')}</span>}
          description={t('home.templatesDesc')}
          action={<Button variant="ghost" size="sm" iconRight={ArrowRight} onClick={() => navigate('/templates')}>{t('home.allTemplates')}</Button>}
        />
        <ul className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
          {TEMPLATES.slice(0, 3).map((tpl) => <li key={tpl.id}><TemplateCard template={tpl} onUse={applyTpl} /></li>)}
        </ul>
      </section>
    </div>
  );
}
