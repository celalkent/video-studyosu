import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import { X } from 'lucide-react';
import { cn } from '../../lib/cn';
import { IconButton } from './Button';
import { useT } from '../../i18n';

// Accessible dialog: focus moves in and is trapped, Esc and the backdrop close it, focus returns on close.
// locked: no close button (the caller's onClose also ignores Esc and the backdrop).
// side="right" renders a drawer (used by the scene editor).
export function Modal({ open, onClose, title, description, children, footer, side, className, labelledBy, locked }) {
  const t = useT();
  const panel = useRef(null);
  const restore = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    restore.current = document.activeElement;
    const t = setTimeout(() => {
      const first = panel.current?.querySelector('[data-autofocus], input, textarea, select, button:not([data-close])');
      (first || panel.current)?.focus();
    }, 30);
    const onKey = (e) => {
      if (e.key === 'Escape') { e.stopPropagation(); onClose(); }
      if (e.key !== 'Tab' || !panel.current) return;
      const f = [...panel.current.querySelectorAll('a[href], button:not([disabled]), input:not([disabled]), textarea:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])')];
      if (!f.length) return;
      if (e.shiftKey && document.activeElement === f[0]) { e.preventDefault(); f[f.length - 1].focus(); }
      else if (!e.shiftKey && document.activeElement === f[f.length - 1]) { e.preventDefault(); f[0].focus(); }
    };
    document.addEventListener('keydown', onKey, true);
    document.body.style.overflow = 'hidden';
    return () => {
      clearTimeout(t);
      document.removeEventListener('keydown', onKey, true);
      document.body.style.overflow = '';
      restore.current?.focus?.();
    };
  }, [open, onClose]);

  const drawer = side === 'right';
  return createPortal(
    <AnimatePresence>
      {open && (
        <div className={cn('fixed inset-0 z-50 flex', drawer ? 'justify-end' : 'items-end justify-center p-0 sm:items-center sm:p-6')}>
          <motion.div className="absolute inset-0 bg-forest-950/45 backdrop-blur-[2px]" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.18 }} onClick={onClose} aria-hidden />
          <motion.div
            ref={panel}
            role="dialog"
            aria-modal="true"
            aria-labelledby={labelledBy || 'modal-title'}
            tabIndex={-1}
            initial={drawer ? { x: '100%' } : { opacity: 0, y: 24, scale: 0.98 }}
            animate={drawer ? { x: 0 } : { opacity: 1, y: 0, scale: 1 }}
            exit={drawer ? { x: '100%' } : { opacity: 0, y: 16, scale: 0.98 }}
            transition={{ type: 'spring', stiffness: 420, damping: 36 }}
            className={cn(
              'relative flex max-h-full flex-col bg-surface shadow-lift outline-none',
              drawer ? 'h-full w-full max-w-xl border-l border-line' : 'w-full max-w-lg rounded-t-2xl sm:rounded-2xl',
              className,
            )}
          >
            <div className="flex items-start justify-between gap-4 border-b border-line px-6 py-4">
              <div className="min-w-0">
                <h2 id={labelledBy || 'modal-title'} className="text-lg font-semibold text-ink">{title}</h2>
                {description && <p className="mt-0.5 text-[13px] text-muted">{description}</p>}
              </div>
              {!locked && <IconButton icon={X} label={t('common.close')} onClick={onClose} data-close />}
            </div>
            <div className="scrollbar-thin flex-1 overflow-y-auto px-6 py-5">{children}</div>
            {footer && <div className="flex flex-wrap items-center justify-end gap-2 border-t border-line bg-surface-2/60 px-6 py-4 sm:rounded-b-2xl">{footer}</div>}
          </motion.div>
        </div>
      )}
    </AnimatePresence>,
    document.body,
  );
}

// Confirmation dialog (replaces window.confirm)
export function ConfirmDialog({ open, title, children, confirmLabel, tone = 'danger', onConfirm, onClose, busy }) {
  const t = useT();
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      footer={(
        <>
          <ButtonLite onClick={onClose}>{t('common.cancel')}</ButtonLite>
          <ButtonLite primary tone={tone} onClick={onConfirm} disabled={busy} data-autofocus>{confirmLabel || t('common.confirm')}</ButtonLite>
        </>
      )}
    >
      <div className="text-sm text-muted">{children}</div>
    </Modal>
  );
}

function ButtonLite({ primary, tone, className, ...props }) {
  return (
    <button
      type="button"
      className={cn('h-10 rounded-xl px-4 text-sm font-medium transition-colors',
        primary ? (tone === 'danger' ? 'bg-danger-600 text-white hover:bg-danger-600/90' : 'bg-brand-600 text-white hover:bg-brand-700') : 'border border-line bg-surface hover:bg-surface-2',
        className)}
      {...props}
    />
  );
}
