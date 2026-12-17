import { forwardRef } from 'react';
import { motion } from 'motion/react';
import { Loader2 } from 'lucide-react';
import { cn } from '../../lib/cn';

const VARIANTS = {
  primary: 'bg-brand-600 text-white shadow-soft hover:bg-brand-700 disabled:bg-line-strong',
  secondary: 'bg-surface text-ink border border-line hover:border-line-strong hover:bg-surface-2 shadow-soft disabled:text-muted',
  ghost: 'text-ink hover:bg-ink/5 disabled:text-muted',
  danger: 'bg-danger-600 text-white hover:bg-danger-600/90',
  soft: 'bg-brand-100 text-brand-800 hover:bg-brand-200',
  link: 'text-brand-700 underline-offset-4 hover:underline px-0 h-auto',
};
const SIZES = {
  sm: 'h-8 px-3 text-[13px] gap-1.5 rounded-lg',
  md: 'h-10 px-4 text-sm gap-2 rounded-xl',
  lg: 'h-12 px-6 text-[15px] gap-2.5 rounded-xl',
  xl: 'h-14 px-8 text-base gap-3 rounded-2xl',
  icon: 'h-9 w-9 rounded-lg',
};

// Button with a subtle press animation and a loading state (keeps its width, announces busy).
export const Button = forwardRef(function Button(
  { variant = 'primary', size = 'md', loading = false, icon: Icon, iconRight: IconRight, className, children, disabled, type = 'button', ...props },
  ref,
) {
  return (
    <motion.button
      ref={ref}
      type={type}
      whileTap={disabled || loading ? undefined : { scale: 0.97 }}
      transition={{ type: 'spring', stiffness: 600, damping: 30 }}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={cn('inline-flex shrink-0 select-none items-center justify-center font-medium transition-colors focus-visible:outline-2', VARIANTS[variant], SIZES[size], className)}
      {...props}
    >
      {loading ? <Loader2 className="size-4 animate-spin" aria-hidden /> : Icon ? <Icon className={size === 'xl' ? 'size-5' : 'size-4'} aria-hidden /> : null}
      {children}
      {IconRight && !loading ? <IconRight className="size-4" aria-hidden /> : null}
    </motion.button>
  );
});

export function IconButton({ icon: Icon, label, className, ...props }) {
  return (
    <Button variant="ghost" size="icon" aria-label={label} title={label} className={className} {...props}>
      <Icon className="size-[18px]" aria-hidden />
    </Button>
  );
}
