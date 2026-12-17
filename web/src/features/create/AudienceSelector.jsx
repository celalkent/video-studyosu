import { Baby, Sparkles, GraduationCap, Users, BookOpen, PartyPopper } from 'lucide-react';
import { AUDIENCES, FOCUS, LEVELS, PURPOSES } from '../../lib/options';
import { OptionGroup, Segmented } from '../../components/ui/Form';
import { StepHeader, SectionLabel } from './StepHeader';
import { toast } from '../../store/useAppStore';
import { cn } from '../../lib/cn';
import { t, useT } from '../../i18n';

const ICONS = { Baby, Sparkles, GraduationCap, Users };
const FOCUS_ICONS = { egitim: BookOpen, eglence: PartyPopper };

export function AudienceSelector({ values, update }) {
  useT();
  const setAudience = (audience) => {
    const patch = { audience };
    if (audience === 'Çocuk' && values.style === 'sinematik') {
      Object.assign(patch, { style: 'sade', styleProfileId: null, styleProfileName: null, uiDetails: false });
      toast(t('audience.kidsStyleChanged'));
    }
    update(patch);
  };
  return (
    <div className="space-y-8">
      <StepHeader step={2} title={t('audience.title')} description={t('audience.description')} />

      <OptionGroup
        label={t('step.audience')}
        value={values.audience}
        onChange={setAudience}
        columns="grid-cols-1 sm:grid-cols-2 xl:grid-cols-4"
        options={AUDIENCES}
        renderOption={(o, sel) => {
          const Icon = ICONS[o.icon];
          return (
            <div className="p-5">
              <span className={cn('grid size-11 place-items-center rounded-xl transition-colors', sel ? 'bg-brand-600 text-white' : 'bg-surface-2 text-brand-700')}><Icon className="size-5" aria-hidden /></span>
              <div className="mt-4 font-semibold text-ink">{o.label}</div>
              <div className="mt-0.5 text-[13px] text-muted">{o.hint}</div>
            </div>
          );
        }}
      />

      <div>
        <SectionLabel hint={t('audience.focusHint')}>{t('audience.focus')}</SectionLabel>
        <OptionGroup
          label={t('audience.focus')}
          value={values.focus}
          onChange={(focus) => update({ focus })}
          columns="grid-cols-1 sm:grid-cols-2"
          options={FOCUS}
          renderOption={(o, sel) => {
            const Icon = FOCUS_ICONS[o.value];
            return (
              <div className="flex items-center gap-4 p-4 pr-12">
                <Icon className={cn('size-6 shrink-0', sel ? 'text-brand-600' : 'text-muted')} aria-hidden />
                <div><div className="font-medium text-ink">{o.label}</div><div className="text-[13px] text-muted">{o.hint}</div></div>
              </div>
            );
          }}
        />
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <div>
          <SectionLabel hint={t('audience.levelHint')}>{t('audience.level')}</SectionLabel>
          <Segmented label={t('audience.level')} value={values.level} onChange={(level) => update({ level })} options={LEVELS} />
        </div>
        <div>
          <SectionLabel hint={t('audience.purposeHint')}>{t('audience.purpose')}</SectionLabel>
          <div className="flex flex-wrap gap-2" role="radiogroup" aria-label={t('audience.purpose')}>
            {PURPOSES.map((p) => (
              <button key={p.value} type="button" role="radio" aria-checked={values.purpose === p.value} onClick={() => update({ purpose: p.value })}
                className={cn('rounded-full border px-3.5 py-1.5 text-[13px] font-medium transition-colors',
                  values.purpose === p.value ? 'border-brand-500 bg-brand-600 text-white' : 'border-line bg-surface text-ink hover:border-line-strong')}>
                {p.label}
              </button>
            ))}
          </div>
        </div>
      </div>
      <p className="text-[12px] text-muted">{t('audience.note')}</p>
    </div>
  );
}
