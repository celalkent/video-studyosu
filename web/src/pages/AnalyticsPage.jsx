import { useMemo, useState } from 'react';
import { motion } from 'motion/react';
import { Film, Layers, Clock, TrendingUp, ChartColumn, Table2 } from 'lucide-react';
import { useProjectsStore } from '../store/useProjectsStore';
import { useAppStore } from '../store/useAppStore';
import { computeStats, fmtMinutes } from '../lib/stats';
import { Card, CardHeader } from '../components/ui/Card';
import { Segmented } from '../components/ui/Form';
import { Button } from '../components/ui/Button';
import { EmptyState } from '../components/ui/Feedback';
import { StatCard } from '../components/ui/StatCard';
import { PageHeader } from '../components/layout/PageHeader';
import { UsagePanel } from '../features/usage/UsagePanel';
import { useT, fmtNumber, fmtPercent } from '../i18n';

export function AnalyticsPage() {
  const t = useT();
  const projects = useProjectsStore((s) => s.projects);
  const navigate = useAppStore((s) => s.navigate);
  const s = useMemo(() => computeStats(projects), [projects]);

  return (
    <div>
      <PageHeader title={t('nav.analytics')} description={t('analytics.description')} />
      <section aria-label={t('analytics.summary')} className="mb-8 grid grid-cols-2 gap-4 xl:grid-cols-4">
        <StatCard icon={Film} label={t('home.totalVideos')} value={s.projects} />
        <StatCard icon={Layers} label={t('home.totalProductions')} value={s.productions} note={t('home.revisionVersions', { n: s.revisions })} delay={0.04} />
        <StatCard icon={Clock} label={t('home.content')} value={fmtMinutes(s.seconds)} delay={0.08} />
        <StatCard icon={TrendingUp} label={t('analytics.last7')} value={s.last7} note={t('analytics.in30', { n: s.last30 })} delay={0.12} />
      </section>
      <UsagePanel />

      {!s.productions ? (
        <EmptyState icon={ChartColumn} title={t('analytics.empty')} action={<Button onClick={() => navigate('/new')}>{t('videos.createFirst')}</Button>}>
          {t('analytics.emptyText')}
        </EmptyState>
      ) : (
        <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
          <MonthlyChart months={s.months} />
          <div className="grid gap-6">
            <Distribution title={t('analytics.byFormat')} rows={s.byFormat.map((f) => ({ label: f.label, count: f.count }))} total={s.projects} />
            <Distribution title={t('analytics.byAudience')} rows={s.byAudience.map((a) => ({ label: a.label, count: a.count }))} total={s.projects} />
            <Distribution title={t('analytics.byDuration')} rows={s.byDuration} total={s.projects} />
          </div>
        </div>
      )}
    </div>
  );
}

// Productions per month: one series, so one brand hue and no legend; hover shows the exact value; a table view is one click away.
function MonthlyChart({ months }) {
  const t = useT();
  const [view, setView] = useState('chart');
  const [hover, setHover] = useState(null);
  const max = Math.max(1, ...months.map((m) => m.count));
  const ticks = [...new Set([0, Math.ceil(max / 2), max])];

  return (
    <Card>
      <CardHeader
        title={t('analytics.monthly')}
        description={t('analytics.monthlyDesc')}
        action={<Segmented size="sm" label={t('workspace.view')} value={view} onChange={setView} options={[{ value: 'chart', label: <span className="inline-flex items-center gap-1"><ChartColumn className="size-3.5" aria-hidden />{t('analytics.chart')}</span> }, { value: 'table', label: <span className="inline-flex items-center gap-1"><Table2 className="size-3.5" aria-hidden />{t('analytics.table')}</span> }]} />}
      />
      <div className="px-5 pt-6 pb-5">
        {view === 'table' ? (
          <table className="w-full text-sm">
            <caption className="sr-only">{t('analytics.tableCaption')}</caption>
            <thead className="text-left text-[12px] text-muted"><tr><th scope="col" className="py-2 font-medium">{t('analytics.month')}</th><th scope="col" className="py-2 text-right font-medium">{t('analytics.productions')}</th></tr></thead>
            <tbody className="divide-y divide-line">
              {months.map((m) => <tr key={m.key}><td className="py-2">{m.label} {m.year}</td><td className="py-2 text-right tabular-nums">{m.count}</td></tr>)}
            </tbody>
          </table>
        ) : (
          <div className="relative h-56" role="img" aria-label={`${t('analytics.monthly')}: ${months.map((m) => `${m.label} ${m.count}`).join(', ')}`}>
            {/* recessive grid */}
            <div className="absolute inset-0 bottom-6 left-8" aria-hidden>
              {ticks.map((tick) => (
                <div key={tick} className="absolute right-0 left-0 border-t border-line" style={{ bottom: `${(tick / max) * 100}%` }}>
                  <span className="absolute -top-2 -left-8 w-6 text-right text-[11px] text-muted tabular-nums">{fmtNumber(tick)}</span>
                </div>
              ))}
            </div>
            <div className="absolute inset-0 bottom-6 left-8 flex items-end gap-[2px]">
              {months.map((m, i) => (
                <div key={m.key} className="relative flex h-full flex-1 items-end justify-center" onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)}>
                  <motion.div
                    className="w-full max-w-10 rounded-t-[4px] bg-brand-600"
                    initial={{ height: 0 }} animate={{ height: `${(m.count / max) * 100}%`, opacity: hover === null || hover === i ? 1 : 0.55 }}
                    transition={{ type: 'spring', stiffness: 160, damping: 22, delay: i * 0.03 }}
                    style={{ minHeight: m.count ? 4 : 0 }}
                  />
                  {hover === i && (
                    <div className="pointer-events-none absolute bottom-full z-10 mb-1 rounded-lg border border-line bg-surface px-2.5 py-1.5 text-[12px] whitespace-nowrap shadow-lift" style={{ bottom: `${(m.count / max) * 100}%` }}>
                      <span className="text-muted">{m.label} {m.year}</span> · <strong className="text-ink tabular-nums">{t('analytics.nProductions', { n: m.count })}</strong>
                    </div>
                  )}
                  <span className="absolute -bottom-6 text-[12px] text-muted">{m.label}</span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </Card>
  );
}

// Share of projects per category: horizontal bars with the count and share written beside them.
function Distribution({ title, rows, total }) {
  useT();
  return (
    <Card>
      <CardHeader title={title} />
      <ul className="space-y-3 px-5 pt-4 pb-5">
        {rows.map((r, i) => {
          const pct = total ? Math.round((r.count / total) * 100) : 0;
          return (
            <li key={r.label} className="text-[13px]">
              <div className="mb-1 flex items-baseline justify-between gap-3">
                <span className="text-ink">{r.label}</span>
                <span className="text-muted tabular-nums">{r.count} · {fmtPercent(pct)}</span>
              </div>
              <div className="h-2 overflow-hidden rounded-full bg-surface-2" aria-hidden>
                <motion.div className="h-full rounded-full bg-brand-600" initial={{ width: 0 }} animate={{ width: `${pct}%` }} transition={{ type: 'spring', stiffness: 140, damping: 22, delay: i * 0.04 }} />
              </div>
            </li>
          );
        })}
      </ul>
    </Card>
  );
}
