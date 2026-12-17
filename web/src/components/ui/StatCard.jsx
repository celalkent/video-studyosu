import { motion } from 'motion/react';
import { cn } from '../../lib/cn';

// Single headline number with a label and an optional note. Used on the dashboard and analytics.
export function StatCard({ icon: Icon, label, value, note, className, delay = 0 }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay, duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
      className={cn('rounded-[var(--radius-card)] border border-line bg-surface p-5 shadow-soft', className)}
    >
      <div className="flex items-center justify-between gap-3">
        <span className="text-[13px] font-medium text-muted">{label}</span>
        {Icon && <span className="grid size-8 place-items-center rounded-lg bg-brand-50 text-brand-700"><Icon className="size-4" aria-hidden /></span>}
      </div>
      <div className="mt-3 text-[28px] leading-none font-semibold tracking-tight text-ink tabular-nums">{value}</div>
      {note && <div className="mt-2 text-[12px] text-muted">{note}</div>}
    </motion.div>
  );
}
