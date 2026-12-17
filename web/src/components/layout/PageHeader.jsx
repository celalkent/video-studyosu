import { cn } from '../../lib/cn';

// Page title block shared by every screen: optional eyebrow, title, description and actions on the right.
export function PageHeader({ eyebrow, title, description, action, className }) {
  return (
    <div className={cn('mb-7 flex flex-wrap items-end justify-between gap-4', className)}>
      <div className="min-w-0">
        {eyebrow && <p className="mb-1 text-[12px] font-semibold tracking-wider text-brand-700 uppercase">{eyebrow}</p>}
        <h1 className="text-[26px] font-semibold tracking-tight text-ink sm:text-[28px]">{title}</h1>
        {description && <p className="mt-1 max-w-2xl text-sm text-muted">{description}</p>}
      </div>
      {action && <div className="flex flex-wrap items-center gap-2">{action}</div>}
    </div>
  );
}

// Heading above a block inside a page (e.g. "Son projeler" + "Tümünü gör").
export function SectionHeader({ title, description, action, className }) {
  return (
    <div className={cn('mb-4 flex items-end justify-between gap-3', className)}>
      <div className="min-w-0">
        <h2 className="text-[17px] font-semibold tracking-tight text-ink">{title}</h2>
        {description && <p className="mt-0.5 text-[13px] text-muted">{description}</p>}
      </div>
      {action}
    </div>
  );
}
