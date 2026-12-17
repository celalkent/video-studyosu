import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { cn } from '../../lib/cn';

export function EmptyState({ icon: Icon, title, children, action, className }) {
  return (
    <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className={cn('flex flex-col items-center justify-center rounded-2xl border border-dashed border-line-strong/70 bg-surface/60 px-6 py-14 text-center', className)}>
      {Icon && (
        <span className="mb-4 grid size-14 place-items-center rounded-2xl bg-gradient-to-br from-brand-100 to-brand-50 text-brand-700 ring-1 ring-brand-200">
          <Icon className="size-6" aria-hidden />
        </span>
      )}
      <h3 className="text-base font-semibold text-ink">{title}</h3>
      {children && <div className="mt-1.5 max-w-md text-sm text-muted">{children}</div>}
      {action && <div className="mt-5">{action}</div>}
    </motion.div>
  );
}

// Determinate or indeterminate bar. value = 0..100 or null.
export function ProgressBar({ value, label, className }) {
  return (
    <div role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={value == null ? undefined : Math.round(value)} className={cn('relative h-2 overflow-hidden rounded-full bg-brand-100', className)}>
      {value == null ? (
        <div className="indeterminate absolute inset-y-0 w-1/3 rounded-full bg-gradient-to-r from-brand-400 to-brand-600" />
      ) : (
        <motion.div className="h-full rounded-full bg-gradient-to-r from-brand-500 to-brand-600" initial={false} animate={{ width: `${Math.max(2, value)}%` }} transition={{ type: 'spring', stiffness: 120, damping: 24 }} />
      )}
    </div>
  );
}

export function Spinner({ className }) {
  return <span aria-hidden className={cn('inline-block size-4 animate-spin rounded-full border-2 border-current border-r-transparent', className)} />;
}

// Small dropdown menu (button + list). Closes on outside click and Esc; arrow keys move between items.
export function Dropdown({ trigger, items, align = 'right', label }) {
  const [open, setOpen] = useState(false);
  const root = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const onDoc = (e) => { if (!root.current?.contains(e.target)) setOpen(false); };
    const onKey = (e) => { if (e.key === 'Escape') { setOpen(false); root.current?.querySelector('button')?.focus(); } };
    document.addEventListener('mousedown', onDoc);
    document.addEventListener('keydown', onKey);
    setTimeout(() => root.current?.querySelector('[role="menuitem"]')?.focus(), 0);
    return () => { document.removeEventListener('mousedown', onDoc); document.removeEventListener('keydown', onKey); };
  }, [open]);
  const move = (e) => {
    const list = [...root.current.querySelectorAll('[role="menuitem"]:not([disabled])')];
    const i = list.indexOf(document.activeElement);
    if (e.key === 'ArrowDown') { e.preventDefault(); list[(i + 1) % list.length]?.focus(); }
    if (e.key === 'ArrowUp') { e.preventDefault(); list[(i - 1 + list.length) % list.length]?.focus(); }
  };
  return (
    <div ref={root} className="relative">
      {trigger({ open, toggle: () => setOpen((o) => !o), props: { 'aria-haspopup': 'menu', 'aria-expanded': open } })}
      <AnimatePresence>
        {open && (
          <motion.div
            role="menu"
            aria-label={label}
            onKeyDown={move}
            initial={{ opacity: 0, y: -4, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -4, scale: 0.97, transition: { duration: 0.1 } }}
            transition={{ duration: 0.14 }}
            className={cn('absolute top-full z-40 mt-1.5 min-w-48 origin-top rounded-xl border border-line bg-surface p-1 shadow-lift', align === 'right' ? 'right-0' : 'left-0')}
          >
            {items.map((it) => (
              <button
                key={it.label}
                type="button"
                role="menuitem"
                disabled={it.disabled}
                onClick={() => { setOpen(false); it.onSelect(); }}
                className={cn('flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm transition-colors focus:outline-none disabled:opacity-40',
                  it.danger ? 'text-danger-600 hover:bg-danger-50 focus:bg-danger-50' : 'text-ink hover:bg-surface-2 focus:bg-surface-2')}
              >
                {it.icon && <it.icon className="size-4 shrink-0" aria-hidden />}
                {it.label}
              </button>
            ))}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
