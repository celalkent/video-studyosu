import { useState } from 'react';
import { motion } from 'motion/react';
import { Smartphone, Monitor, Square, BookOpen, FolderOpen, Magnet } from 'lucide-react';
import { FORMATS } from '../../lib/options';
import { OptionGroup } from '../../components/ui/Form';
import { StepHeader } from './StepHeader';
import { EngineSelector } from './EngineSelector';
import { useT } from '../../i18n';

const ICONS = { dikey: Smartphone, yatay: Monitor, kare: Square };
const TEMPLATE_ICONS = { klasik: BookOpen, dosya: FolderOpen };

export function FormatSelector({ values, update }) {
  const t = useT();
  // Videodan Üret'ten gelindiyse o analizin şablonu da seçenektir; başka şablon seçilince geri dönülebilsin diye hatırlanır
  const [reference] = useState(() => (String(values.template).startsWith('vid-') ? { id: values.template, name: values.templateName || values.template } : null));
  const style = values.style === 'sinematik' ? 'sinematik' : 'sade';
  return (
    <div className="space-y-8">
      <StepHeader step={4} title={t('formatStep.title')} description={t('formatStep.description')} />
      <OptionGroup
        label={t('formatStep.title')}
        value={values.format}
        onChange={(format) => update({ format })}
        columns="grid-cols-1 sm:grid-cols-3"
        options={FORMATS}
        renderOption={(o, sel) => {
          const Icon = ICONS[o.value];
          return (
            <div className="flex flex-col items-center p-6">
              <div className="flex h-48 w-full items-center justify-center">
                <motion.div
                  className="overflow-hidden rounded-xl border-4 border-forest-900 bg-forest-900 shadow-lift"
                  style={{ aspectRatio: o.ratio, height: o.ratio < 1 ? '100%' : undefined, width: o.ratio >= 1 ? (o.ratio > 1 ? '100%' : '72%') : undefined, maxWidth: '100%' }}
                  animate={{ scale: sel ? 1 : 0.94 }}
                  transition={{ type: 'spring', stiffness: 300, damping: 24 }}
                >
                  <img src={`/previews/${style}-${o.value}.jpg`} alt="" className="h-full w-full object-cover" loading="lazy" />
                </motion.div>
              </div>
              <div className="mt-5 flex items-center gap-2 font-semibold text-ink"><Icon className="size-4 text-brand-600" aria-hidden />{o.label}</div>
              <div className="mt-0.5 text-[13px] text-muted">{o.hint}</div>
              <div className="mt-1 text-[12px] tabular-nums text-muted/80">{o.size} · 30 fps</div>
            </div>
          );
        }}
      />
      <div className="space-y-3">
        <div>
          <div className="font-semibold text-ink">{t('templateStep.title')}</div>
          <div className="text-[13px] text-muted">{t('templateStep.description')}</div>
        </div>
        <OptionGroup
          label={t('templateStep.title')}
          value={values.template || 'klasik'}
          onChange={(template) => update({ template })}
          columns="grid-cols-1 sm:grid-cols-2"
          options={[...['klasik', 'dosya'].map((value) => ({ value, label: t(`templateStep.${value}`), hint: t(`templateStep.${value}Hint`) })),
            ...(reference ? [{ value: reference.id, label: reference.name, hint: t('templateStep.referenceHint') }] : [])]}
          renderOption={(o) => {
            const Icon = TEMPLATE_ICONS[o.value] || Magnet;
            return (
              <div className="p-5">
                <div className="flex items-center gap-2 font-semibold text-ink"><Icon className="size-4 text-brand-600" aria-hidden />{o.label}</div>
                <div className="mt-1 text-[13px] text-muted">{o.hint}</div>
              </div>
            );
          }}
        />
      </div>
      <EngineSelector values={values} update={update} />
    </div>
  );
}
