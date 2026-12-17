import { cn } from '../../lib/cn';

export function Card({ className, as: Tag = 'div', ...props }) {
  return <Tag className={cn('rounded-[var(--radius-card)] border border-line/80 bg-surface shadow-soft', className)} {...props} />;
}

export function CardHeader({ title, description, action, className, icon: Icon }) {
  return (
    <div className={cn('flex items-start justify-between gap-4 px-5 pt-5', className)}>
      <div className="flex min-w-0 items-start gap-3">
        {Icon && <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-brand-100 text-brand-700"><Icon className="size-[18px]" aria-hidden /></span>}
        <div className="min-w-0">
          <h2 className="text-[15px] font-semibold text-ink">{title}</h2>
          {description && <p className="mt-0.5 text-[13px] text-muted">{description}</p>}
        </div>
      </div>
      {action}
    </div>
  );
}

export function Badge({ tone = 'neutral', className, children, icon: Icon }) {
  const tones = {
    neutral: 'bg-surface-2 text-muted border-line',
    brand: 'bg-brand-100 text-brand-800 border-brand-200',
    warn: 'bg-warn-50 text-warn-800 border-warn-300',
    danger: 'bg-danger-50 text-danger-600 border-danger-300',
    info: 'bg-info-50 text-info-800 border-info-300',
    dark: 'bg-forest-900/80 text-white border-white/10 backdrop-blur',
  };
  return (
    <span className={cn('inline-flex items-center gap-1 whitespace-nowrap rounded-full border px-2 py-0.5 text-[12px] font-medium', tones[tone], className)}>
      {Icon && <Icon className="size-3" aria-hidden />}
      {children}
    </span>
  );
}

export function Callout({ tone = 'info', icon: Icon, title, children, className }) {
  const tones = {
    info: 'bg-info-50 border-info-300 text-info-800',
    warn: 'bg-warn-50 border-warn-300 text-warn-800',
    danger: 'bg-danger-50 border-danger-300 text-danger-600',
    brand: 'bg-brand-50 border-brand-200 text-brand-800',
  };
  return (
    <div role={tone === 'danger' || tone === 'warn' ? 'alert' : 'note'} className={cn('flex gap-3 rounded-xl border px-4 py-3 text-[13px]', tones[tone], className)}>
      {Icon && <Icon className="mt-0.5 size-4 shrink-0" aria-hidden />}
      <div className="min-w-0">
        {title && <strong className="block font-semibold">{title}</strong>}
        <div className="leading-relaxed">{children}</div>
      </div>
    </div>
  );
}

export function Skeleton({ className }) {
  return <div aria-hidden className={cn('skeleton rounded-lg', className)} />;
}
