import { useMemo, useState } from 'react';
import { motion } from 'motion/react';
import { Palette, ArrowRight } from 'lucide-react';
import { useAppStore } from '../store/useAppStore';
import { TEMPLATES } from '../lib/templates';
import { Segmented } from '../components/ui/Form';
import { Button } from '../components/ui/Button';
import { PageHeader, SectionHeader } from '../components/layout/PageHeader';
import { TemplateCard, useApplyTemplate } from '../features/templates/TemplateCard';
import { useT } from '../i18n';

export function TemplatesPage() {
  const navigate = useAppStore((s) => s.navigate);
  const t = useT();
  const lang = t('template.videoLanguage');
  const applyTpl = useApplyTemplate();
  // 'all' is the value of the "All" tab; categories are compared by their translated name
  const categories = useMemo(() => ['all', ...new Set(TEMPLATES.map((tpl) => tpl.category))], [lang]); // eslint-disable-line react-hooks/exhaustive-deps
  const [cat, setCat] = useState('all');
  const list = cat === 'all' || !categories.includes(cat) ? TEMPLATES : TEMPLATES.filter((tpl) => tpl.category === cat);

  return (
    <div>
      <PageHeader title={t('nav.templates')} description={t('templates.description')} />
      <div className="scrollbar-thin -mx-4 mb-6 overflow-x-auto px-4 sm:mx-0 sm:px-0">
        <Segmented label={t('templates.category')} value={categories.includes(cat) ? cat : 'all'} onChange={setCat} options={categories.map((c) => ({ value: c, label: c === 'all' ? t('common.all') : c }))} />
      </div>
      <ul className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
        {list.map((tpl, i) => (
          <motion.li key={tpl.id} layout initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: Math.min(i, 6) * 0.04 }}>
            <TemplateCard template={tpl} onUse={applyTpl} />
          </motion.li>
        ))}
      </ul>

      <section className="mt-12">
        <SectionHeader title={t('templates.styleTitle')} description={t('templates.styleDesc')} />
        <div className="flex flex-col items-start gap-4 rounded-[var(--radius-card)] border border-line bg-surface p-6 shadow-soft sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-4">
            <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-brand-50 text-brand-700"><Palette className="size-5" aria-hidden /></span>
            <div>
              <h3 className="font-semibold text-ink">{t('nav.styles')}</h3>
              <p className="mt-0.5 text-[13px] text-muted">{t('templates.styleText')}</p>
            </div>
          </div>
          <Button variant="secondary" iconRight={ArrowRight} onClick={() => navigate('/styles')}>{t('templates.openStyles')}</Button>
        </div>
      </section>
    </div>
  );
}
