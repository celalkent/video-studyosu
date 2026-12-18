import { useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { Check, X, Loader2, FileText, Mic2, Sparkles, Film, Hourglass, MapPin, Clapperboard, Box } from 'lucide-react';
import { STAGES, fmtClock } from '../../lib/options';
import { useJobStore } from '../../store/useJobStore';
import { toast } from '../../store/useAppStore';
import { Button } from '../../components/ui/Button';
import { ProgressBar } from '../../components/ui/Feedback';
import { cn } from '../../lib/cn';
import { LocationReview } from './LocationReview';
import { AdaptationCard } from './AdaptationCard';
import { useT, fmtPercent } from '../../i18n';
import { etaUpdate, etaRemaining } from '../../lib/eta';

const ICONS = { script: FileText, locations: MapPin, narration: Mic2, sfx: Sparkles, plan3d: Clapperboard, render3d: Box, render: Film };
const RENDERING = new Set(['render', 'render3d']);

// Real job state only: stages come from the server; the bar is determinate only while rendering.
export function GenerationProgress({ job, title, format = 'dikey' }) {
  const t = useT();
  const cancel = useJobStore((s) => s.cancel);
  const [now, setNow] = useState(Date.now());
  const etaRef = useRef(null);
  const [cancelling, setCancelling] = useState(false);
  useEffect(() => { const timer = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(timer); }, []);
  // Estimate only while rendering; recomputed when progress moves, counts down in between (lib/eta.js).
  if (RENDERING.has(job.status)) etaRef.current = etaUpdate(etaRef.current, job.progress / 100, Date.now());

  const ids = [...(job.stages && job.stages.length ? job.stages : ['script', 'narration', 'sfx', 'render']).filter((s) => ICONS[s]), 'done'];
  const status = job.status === 'audio' ? 'narration' : job.status === 'queued' ? 'render' : job.status;
  const idx = Math.max(0, ids.indexOf(status));
  const elapsed = (now - job.startedAt) / 1000;
  const eta = RENDERING.has(job.status) ? etaRemaining(etaRef.current, now) : null;
  const bar = RENDERING.has(job.status) ? 15 + job.progress * 0.85 : job.status === 'queued' ? 15 : null;

  const onCancel = async () => {
    setCancelling(true);
    try { await cancel(); } catch (e) { toast(e.message, { kind: 'error' }); setCancelling(false); }
  };

  const ratio = format === 'yatay' ? 'aspect-video' : format === 'kare' ? 'aspect-square' : 'aspect-[9/16]';
  return (
    <div className="grid items-start gap-6 lg:grid-cols-[1fr_320px]">
      <div className="rounded-3xl border border-line bg-surface p-6 shadow-soft sm:p-8" aria-busy="true">
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="text-[12px] font-semibold tracking-wider text-brand-700 uppercase">{t('progress.eyebrow')}</p>
            <h2 className="mt-1 text-2xl font-semibold tracking-tight">{title || t('progress.title')}</h2>
            {job.topic && <p className="mt-1 line-clamp-2 text-sm text-muted">“{job.topic}”</p>}
          </div>
          <Button variant="secondary" size="sm" icon={X} onClick={onCancel} loading={cancelling}>{cancelling ? t('progress.cancelling') : t('progress.cancel')}</Button>
        </div>

        <ol className="mt-8 space-y-1" aria-live="polite">
          {ids.map((id, i) => {
            const done = i < idx;
            const on = i === idx && id !== 'done';
            const Icon = ICONS[id] || Check;
            return (
              <li key={id} className={cn('flex items-center gap-4 rounded-xl px-3 py-2.5 transition-colors', on && 'bg-brand-50')}>
                <span className={cn('grid size-9 shrink-0 place-items-center rounded-full', done ? 'bg-brand-600 text-white' : on ? 'bg-white text-brand-700 ring-2 ring-brand-500' : 'bg-surface-2 text-muted')}>
                  {done ? <Check className="size-4" aria-hidden /> : on ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Icon className="size-4" aria-hidden />}
                </span>
                <span className={cn('flex-1 text-sm', on ? 'font-semibold text-ink' : done ? 'text-ink' : 'text-muted')}>
                  {id === 'render' && job.status === 'queued' ? STAGES.queued : id === 'locations' && job.awaitingLocations ? t('progress.awaitingLocations') : STAGES[id]}
                  {on && RENDERING.has(id) && job.status === id ? ` · ${fmtPercent(job.progress)}` : ''}
                </span>
                {done && <span className="text-[12px] text-brand-700">{t('progress.ok')}</span>}
              </li>
            );
          })}
        </ol>

        {job.adaptation ? <AdaptationCard adaptation={job.adaptation} /> : null}
        {job.status === 'locations' && job.awaitingLocations && job.locations?.length ? <LocationReview job={job} format={format} /> : null}

        <ProgressBar className="mt-8" value={bar} label={t('progress.barLabel')} />
        <div className="mt-3 flex flex-wrap justify-between gap-2 text-[13px] text-muted">
          <span className="inline-flex items-center gap-1.5"><Hourglass className="size-3.5" aria-hidden />{t('progress.elapsed', { time: fmtClock(elapsed) })}</span>
          <span>{eta != null ? (eta < 1 ? t('progress.etaAlmost') : t('progress.eta', { time: fmtClock(eta) })) : job.stages?.includes('render3d') ? t('progress.hint3d') : t('progress.hint2d')}</span>
        </div>
        <p className="mt-6 text-[12px] text-muted">{t('progress.canLeave')}</p>
      </div>

      <div className="rounded-3xl border border-line bg-surface p-4 shadow-soft">
        <div className={cn('relative mx-auto max-h-[420px] overflow-hidden rounded-2xl bg-forest-900', ratio)}>
          <div className="skeleton absolute inset-0 opacity-10" aria-hidden />
          <motion.div className="absolute inset-0 grid place-items-center" animate={{ opacity: [0.5, 1, 0.5] }} transition={{ duration: 2.4, repeat: Infinity }}>
            <Film className="size-10 text-brand-400/70" aria-hidden />
          </motion.div>
          <span className="absolute inset-x-0 bottom-0 bg-forest-950/70 px-3 py-2 text-center text-[12px] text-side-ink">{t('progress.previewLater')}</span>
        </div>
      </div>
    </div>
  );
}
