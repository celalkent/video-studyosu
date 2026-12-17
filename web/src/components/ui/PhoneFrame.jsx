import { cn } from '../../lib/cn';
import { useT } from '../../i18n';

// Phone bezel around a preview. The screen is always 9:16; content of another ratio sits centred
// on a dark screen, the way a vertical player letterboxes it.
export function PhoneFrame({ children, className, label }) {
  const t = useT();
  return (
    <div role="group" aria-label={label || t('common.phonePreview')} className={cn('relative mx-auto w-full max-w-[280px]', className)}>
      <div className="rounded-[2.6rem] bg-forest-950 p-2.5 shadow-lift ring-1 ring-black/5">
        <div className="relative aspect-[9/16] overflow-hidden rounded-[2.1rem] bg-black">
          {children}
          <span className="pointer-events-none absolute top-2.5 left-1/2 z-20 h-5 w-20 -translate-x-1/2 rounded-full bg-black" aria-hidden />
        </div>
      </div>
    </div>
  );
}
