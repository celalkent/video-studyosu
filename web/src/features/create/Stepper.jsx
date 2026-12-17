import { motion } from 'motion/react';
import { Check } from 'lucide-react';
import { cn } from '../../lib/cn';
import { useT } from '../../i18n';

// Horizontal stepper. Steps up to maxStep are clickable; the current one is marked with aria-current.
export function Stepper({ steps, current, maxStep, onSelect, disabled }) {
  const t = useT();
  return (
    <nav aria-label={t('nav.wizardSteps')}>
      <div className="mb-3 flex items-center justify-between text-[13px] text-muted md:hidden">
        <span>{t('wizard.stepOf', { n: current + 1, total: steps.length })}</span>
        <span className="font-medium text-ink">{steps[current].label}</span>
      </div>
      <div className="h-1.5 overflow-hidden rounded-full bg-line/70 md:hidden">
        <motion.div className="h-full rounded-full bg-brand-600" animate={{ width: `${((current + 1) / steps.length) * 100}%` }} />
      </div>
      <ol className="hidden items-center md:flex">
        {steps.map((s, i) => {
          const done = i < current;
          const on = i === current;
          const reachable = !disabled && i <= maxStep;
          return (
            <li key={s.id} className={cn('flex items-center', i < steps.length - 1 && 'flex-1')}>
              <button
                type="button"
                disabled={!reachable}
                onClick={() => onSelect(i)}
                aria-current={on ? 'step' : undefined}
                className={cn('group flex items-center gap-2.5 rounded-xl px-1.5 py-1 text-left transition-colors', reachable && !on && 'hover:bg-surface')}
              >
                <span className={cn('relative grid size-8 shrink-0 place-items-center rounded-full text-[13px] font-semibold transition-colors',
                  on ? 'bg-brand-600 text-white' : done ? 'bg-brand-100 text-brand-700' : 'border border-line bg-surface text-muted')}>
                  {on && <motion.span layoutId="step-ring" className="absolute -inset-1 rounded-full ring-2 ring-brand-500/30" transition={{ type: 'spring', stiffness: 400, damping: 32 }} />}
                  {done ? <Check className="size-4" aria-hidden /> : i + 1}
                </span>
                <span className={cn('hidden text-[13px] whitespace-nowrap xl:inline', on ? 'font-semibold text-ink' : done ? 'text-ink' : 'text-muted')}>{s.label}</span>
                <span className="sr-only">{done ? ` ${t('nav.stepDone')}` : ''}</span>
              </button>
              {i < steps.length - 1 && (
                <span className="mx-2 h-px flex-1 overflow-hidden bg-line" aria-hidden>
                  <motion.span className="block h-full bg-brand-500" initial={false} animate={{ width: i < current ? '100%' : '0%' }} transition={{ duration: 0.35 }} />
                </span>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
