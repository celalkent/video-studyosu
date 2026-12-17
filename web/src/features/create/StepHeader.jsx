import { useT } from '../../i18n';

export function StepHeader({ step, title, description }) {
  const t = useT();
  return (
    <div>
      <p className="text-[12px] font-semibold tracking-wider text-brand-700 uppercase">{t('wizard.step', { n: step })}</p>
      <h2 className="mt-1 text-2xl font-semibold tracking-tight text-ink sm:text-[26px]">{title}</h2>
      {description && <p className="mt-1.5 max-w-2xl text-sm text-muted">{description}</p>}
    </div>
  );
}

export function SectionLabel({ children, hint }) {
  return (
    <div className="mb-3">
      <h3 className="text-sm font-semibold text-ink">{children}</h3>
      {hint && <p className="mt-0.5 text-[12px] text-muted">{hint}</p>}
    </div>
  );
}
