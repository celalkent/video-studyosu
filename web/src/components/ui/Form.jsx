import { forwardRef, useId, useRef } from 'react';
import { motion } from 'motion/react';
import { cn } from '../../lib/cn';

const fieldBase = 'w-full rounded-xl border border-line bg-surface px-3.5 text-sm text-ink placeholder:text-muted/70 shadow-[inset_0_1px_2px_rgb(15_46_40/0.04)] transition focus:border-brand-500 focus:shadow-glow focus:outline-none aria-[invalid=true]:border-danger-600 disabled:bg-surface-2';

export const Input = forwardRef(function Input({ className, ...props }, ref) {
  return <input ref={ref} className={cn(fieldBase, 'h-10', className)} {...props} />;
});

export const Textarea = forwardRef(function Textarea({ className, ...props }, ref) {
  return <textarea ref={ref} className={cn(fieldBase, 'min-h-24 resize-y py-2.5 leading-relaxed', className)} {...props} />;
});

export function Field({ label, hint, error, children, id, className, counter }) {
  return (
    <div className={cn('space-y-1.5', className)}>
      {(label || counter) && (
        <div className="flex items-baseline justify-between gap-3">
          {label && <label htmlFor={id} className="text-[13px] font-medium text-ink">{label}</label>}
          {counter}
        </div>
      )}
      {children}
      {hint && !error && <p id={id ? `${id}-hint` : undefined} className="text-[12px] text-muted">{hint}</p>}
      {error && <p id={id ? `${id}-error` : undefined} role="alert" className="text-[12px] font-medium text-danger-600">{error}</p>}
    </div>
  );
}

export function Counter({ value, max }) {
  const near = value > max * 0.9;
  return <span className={cn('text-[12px] tabular-nums', value > max ? 'font-semibold text-danger-600' : near ? 'text-warn-800' : 'text-muted')} aria-live="polite">{value}/{max}</span>;
}

export function Switch({ checked, onChange, label, description, disabled, id }) {
  const auto = useId();
  const sid = id || auto;
  return (
    <div className="flex items-start justify-between gap-4">
      <div className="min-w-0">
        <label htmlFor={sid} className={cn('text-sm font-medium', disabled ? 'text-muted' : 'text-ink')}>{label}</label>
        {description && <p className="text-[12px] text-muted">{description}</p>}
      </div>
      <button
        id={sid}
        type="button"
        role="switch"
        aria-checked={checked}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={cn('relative h-6 w-11 shrink-0 rounded-full transition-colors', checked ? 'bg-brand-600' : 'bg-line-strong', disabled && 'opacity-50')}
      >
        <motion.span layout transition={{ type: 'spring', stiffness: 700, damping: 35 }} className={cn('absolute top-0.5 size-5 rounded-full bg-white shadow', checked ? 'right-0.5' : 'left-0.5')} />
      </button>
    </div>
  );
}

export function Slider({ value, onChange, min, max, step, label, format = (v) => v, id, marks }) {
  const auto = useId();
  const sid = id || auto;
  const pct = ((value - min) / (max - min)) * 100;
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <label htmlFor={sid} className="text-sm font-medium text-ink">{label}</label>
        <span className="rounded-md bg-brand-100 px-2 py-0.5 text-[12px] font-semibold tabular-nums text-brand-800">{format(value)}</span>
      </div>
      <input
        id={sid}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        aria-valuetext={format(value)}
        className="h-2 w-full cursor-pointer appearance-none rounded-full accent-brand-600"
        style={{ background: `linear-gradient(to right, var(--color-brand-600) ${pct}%, var(--color-line) ${pct}%)` }}
      />
      {marks && <div className="flex justify-between text-[11px] text-muted">{marks.map((m) => <span key={m}>{m}</span>)}</div>}
    </div>
  );
}

// Radio group of cards. Arrow keys move the selection (roving tabindex), as in a native radio group.
export function OptionGroup({ label, value, onChange, options, renderOption, className, columns = 'sm:grid-cols-2' }) {
  const refs = useRef([]);
  const enabled = options.map((o, i) => (o.disabled ? -1 : i)).filter((i) => i >= 0);
  const current = options.findIndex((o) => o.value === value);
  const focusIdx = current >= 0 && !options[current].disabled ? current : enabled[0];
  const onKeyDown = (e) => {
    const pos = enabled.indexOf(options.findIndex((o) => o.value === e.currentTarget.dataset.value));
    let next = null;
    if (['ArrowRight', 'ArrowDown'].includes(e.key)) next = enabled[(pos + 1) % enabled.length];
    if (['ArrowLeft', 'ArrowUp'].includes(e.key)) next = enabled[(pos - 1 + enabled.length) % enabled.length];
    if (e.key === 'Home') next = enabled[0];
    if (e.key === 'End') next = enabled[enabled.length - 1];
    if (next == null) return;
    e.preventDefault();
    onChange(options[next].value);
    refs.current[next]?.focus();
  };
  return (
    <div role="radiogroup" aria-label={label} className={cn('grid gap-3', columns, className)}>
      {options.map((o, i) => {
        const selected = o.value === value;
        return (
          <motion.button
            key={String(o.value)}
            ref={(el) => (refs.current[i] = el)}
            type="button"
            role="radio"
            aria-checked={selected}
            aria-disabled={o.disabled || undefined}
            disabled={o.disabled}
            tabIndex={i === focusIdx ? 0 : -1}
            data-value={o.value}
            onKeyDown={onKeyDown}
            onClick={() => !o.disabled && onChange(o.value)}
            whileHover={o.disabled ? undefined : { y: -2 }}
            whileTap={o.disabled ? undefined : { scale: 0.985 }}
            transition={{ type: 'spring', stiffness: 500, damping: 30 }}
            className={cn(
              'group relative overflow-hidden rounded-2xl border bg-surface text-left transition-[border-color,box-shadow]',
              selected ? 'border-brand-500 shadow-glow' : 'border-line shadow-soft hover:border-line-strong hover:shadow-lift',
              o.disabled && 'cursor-not-allowed opacity-55 hover:shadow-soft',
            )}
          >
            {renderOption(o, selected)}
            {selected && (
              <motion.span layoutId={`${label}-check`} className="absolute top-3 right-3 grid size-6 place-items-center rounded-full bg-brand-600 text-white shadow" transition={{ type: 'spring', stiffness: 500, damping: 32 }}>
                <svg viewBox="0 0 24 24" className="size-3.5" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M5 12l5 5L20 7" /></svg>
              </motion.span>
            )}
          </motion.button>
        );
      })}
    </div>
  );
}

// Compact segmented radio control
export function Segmented({ label, value, onChange, options, className, size = 'md' }) {
  return (
    <div role="radiogroup" aria-label={label} className={cn('inline-flex rounded-xl border border-line bg-surface-2 p-1', className)}>
      {options.map((o) => {
        const on = o.value === value;
        return (
          <button
            key={String(o.value)}
            type="button"
            role="radio"
            aria-checked={on}
            disabled={o.disabled}
            onClick={() => onChange(o.value)}
            onKeyDown={(e) => {
              const i = options.findIndex((x) => x.value === value);
              const d = ['ArrowRight', 'ArrowDown'].includes(e.key) ? 1 : ['ArrowLeft', 'ArrowUp'].includes(e.key) ? -1 : 0;
              if (!d) return;
              e.preventDefault();
              const n = options[(i + d + options.length) % options.length];
              if (!n.disabled) { onChange(n.value); e.currentTarget.parentElement.children[options.indexOf(n)].focus(); }
            }}
            tabIndex={on ? 0 : -1}
            className={cn('relative rounded-lg font-medium transition-colors disabled:opacity-40', size === 'sm' ? 'px-2.5 py-1 text-[12px]' : 'px-3.5 py-1.5 text-[13px]', on ? 'text-brand-800' : 'text-muted hover:text-ink')}
          >
            {on && <motion.span layoutId={`seg-${label}`} className="absolute inset-0 rounded-lg bg-surface shadow-soft ring-1 ring-line" transition={{ type: 'spring', stiffness: 500, damping: 35 }} />}
            <span className="relative">{o.label}</span>
          </button>
        );
      })}
    </div>
  );
}
