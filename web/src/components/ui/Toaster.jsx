import { AnimatePresence, motion } from 'motion/react';
import { CheckCircle2, AlertCircle, Info, X } from 'lucide-react';
import { useAppStore } from '../../store/useAppStore';
import { cn } from '../../lib/cn';
import { useT } from '../../i18n';

const ICONS = { info: Info, success: CheckCircle2, error: AlertCircle };

export function Toaster() {
  const t = useT();
  const toasts = useAppStore((s) => s.toasts);
  const dismiss = useAppStore((s) => s.dismissToast);
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-4 z-[60] flex flex-col items-center gap-2 px-4 sm:bottom-6 sm:right-6 sm:left-auto sm:items-end" aria-live="polite">
      <AnimatePresence initial={false}>
        {toasts.map((toast) => {
          const Icon = ICONS[toast.kind] || Info;
          return (
            <motion.div
              key={toast.id}
              layout
              initial={{ opacity: 0, y: 16, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, x: 40, transition: { duration: 0.15 } }}
              role={toast.kind === 'error' ? 'alert' : 'status'}
              className={cn('pointer-events-auto flex w-full max-w-sm items-start gap-3 rounded-xl border bg-forest-900 px-4 py-3 text-sm text-white shadow-lift',
                toast.kind === 'error' ? 'border-danger-300/40' : 'border-white/10')}
            >
              <Icon className={cn('mt-0.5 size-4 shrink-0', toast.kind === 'error' ? 'text-danger-300' : 'text-brand-400')} aria-hidden />
              <span className="flex-1 leading-relaxed">{toast.message}</span>
              <button type="button" onClick={() => dismiss(toast.id)} className="rounded p-0.5 text-side-muted hover:text-white" aria-label={t('common.dismiss')}>
                <X className="size-4" aria-hidden />
              </button>
            </motion.div>
          );
        })}
      </AnimatePresence>
    </div>
  );
}
