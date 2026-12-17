import { Atom, Baby, Landmark, ListChecks, GraduationCap, Zap, Laugh, ArrowRight } from 'lucide-react';
import { FORMATS, AUDIENCES } from '../../lib/options';
import { Badge } from '../../components/ui/Card';
import { useWizardStore } from '../../store/useWizardStore';
import { useAppStore, toast } from '../../store/useAppStore';
import { t, useT } from '../../i18n';

const ICONS = { Atom, Baby, Landmark, ListChecks, GraduationCap, Zap, Laugh };

// Applying a template fills the wizard and opens it on the topic step.
export function useApplyTemplate() {
  const applyTemplate = useWizardStore((s) => s.applyTemplate);
  const navigate = useAppStore((s) => s.navigate);
  return (tpl) => {
    applyTemplate(tpl.values);
    navigate('/new');
    toast(t('templates.applied', { title: tpl.title }), { kind: 'success' });
  };
}

export function TemplateCard({ template: tpl, onUse }) {
  useT();
  const Icon = ICONS[tpl.icon] || Zap;
  const v = tpl.values;
  const fmt = FORMATS.find((f) => f.value === v.format);
  return (
    <article className="group flex h-full flex-col overflow-hidden rounded-[var(--radius-card)] border border-line bg-surface shadow-soft transition-[box-shadow,transform] duration-200 hover:-translate-y-0.5 hover:shadow-lift">
      <div className="relative aspect-[16/9] overflow-hidden bg-forest-900">
        <img src={`/previews/${v.style}-${v.format}.jpg`} alt="" loading="lazy" className="h-full w-full object-cover opacity-90 transition-transform duration-500 group-hover:scale-105" />
        <div className="absolute inset-x-0 bottom-0 h-1/2 bg-gradient-to-t from-forest-950 via-forest-950/80 to-transparent" aria-hidden />
        <span className="absolute top-3 left-3 grid size-9 place-items-center rounded-xl bg-white/90 text-brand-700 shadow-soft"><Icon className="size-[18px]" aria-hidden /></span>
        <div className="absolute bottom-3 left-3 flex gap-1.5">
          <Badge tone="dark">{fmt?.label.split(' ')[0]}</Badge>
          <Badge tone="dark">{t('units.sec', { n: v.duration })}</Badge>
        </div>
      </div>
      <div className="flex flex-1 flex-col p-4">
        <p className="text-[11px] font-semibold tracking-wider text-brand-700 uppercase">{tpl.category}</p>
        <h3 className="mt-0.5 font-semibold text-ink">{tpl.title}</h3>
        <p className="mt-1 line-clamp-2 flex-1 text-[13px] text-muted">{tpl.description}</p>
        <div className="mt-4 flex items-center justify-between gap-2">
          <span className="truncate text-[12px] text-muted">{AUDIENCES.find((a) => a.value === v.audience)?.label}</span>
          <button type="button" onClick={() => onUse(tpl)} className="inline-flex shrink-0 items-center gap-1 rounded-lg px-2.5 py-1.5 text-[13px] font-semibold text-brand-700 transition-colors hover:bg-brand-50" aria-label={t('templates.useAria', { title: tpl.title })}>
            {t('templates.use')}<ArrowRight className="size-3.5 transition-transform group-hover:translate-x-0.5" aria-hidden />
          </button>
        </div>
      </div>
    </article>
  );
}
