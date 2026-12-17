import { motion } from 'motion/react';
import { Clock, Layers, Type, Gauge } from 'lucide-react';
import { DURATIONS, sceneCount, wordRange, density } from '../../lib/options';
import { OptionGroup } from '../../components/ui/Form';
import { StepHeader } from './StepHeader';
import { useT, fmtNumber } from '../../i18n';

export function DurationSelector({ values, update }) {
  const t = useT();
  const d = values.duration;
  const [w1, w2] = wordRange(d);
  const scenes = sceneCount(d);
  return (
    <div className="space-y-8">
      <StepHeader step={5} title={t('durationStep.title')} description={t('durationStep.description')} />
      <OptionGroup
        label={t('durationStep.title')}
        value={d}
        onChange={(duration) => update({ duration })}
        columns="grid-cols-2 lg:grid-cols-4"
        options={DURATIONS.map((x) => ({ value: x }))}
        renderOption={(o, sel) => (
          <div className="p-5">
            <div className="flex items-baseline gap-1">
              <span className="text-4xl font-semibold tracking-tight text-ink tabular-nums">{o.value}</span>
              <span className="text-sm text-muted">{t('durationStep.seconds')}</span>
            </div>
            <div className="mt-3 flex gap-1" aria-hidden>
              {Array.from({ length: sceneCount(o.value) }).map((_, i) => (
                <span key={i} className={`h-1.5 flex-1 rounded-full ${sel ? 'bg-brand-500' : 'bg-line'}`} />
              ))}
            </div>
            <div className="mt-2 text-[12px] text-muted">{t('durationStep.approxScenes', { n: sceneCount(o.value) })}</div>
          </div>
        )}
      />

      <motion.div key={d} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {[
          [Clock, t('durationStep.duration'), t('durationStep.nSeconds', { n: d })],
          [Layers, t('durationStep.estScenes'), t('durationStep.scenesEach', { n: scenes, s: fmtNumber(Math.round((d / scenes) * 10) / 10) })],
          [Type, t('durationStep.narration'), t('durationStep.words', { a: w1, b: w2 })],
          [Gauge, t('durationStep.density'), density(d)],
        ].map(([Icon, k, v]) => (
          <div key={k} className="rounded-2xl border border-line bg-surface p-4">
            <div className="flex items-center gap-2 text-[12px] font-medium text-muted"><Icon className="size-4 text-brand-600" aria-hidden />{k}</div>
            <div className="mt-1.5 text-sm font-semibold text-ink">{v}</div>
          </div>
        ))}
      </motion.div>
    </div>
  );
}
