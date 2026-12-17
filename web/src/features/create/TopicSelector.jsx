import { useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Wand2, Lightbulb, History, Sparkles, X, RefreshCw } from 'lucide-react';
import { api } from '../../lib/api';
import { TOPIC_EXAMPLES, PROMPT_TIPS, LANGUAGES } from '../../lib/options';
import { useWizardStore } from '../../store/useWizardStore';
import { useProjectsStore } from '../../store/useProjectsStore';
import { Button } from '../../components/ui/Button';
import { Field, Textarea, Counter, Segmented } from '../../components/ui/Form';
import { Callout } from '../../components/ui/Card';
import { StepHeader } from './StepHeader';
import { useT } from '../../i18n';
import { LocationPropsPicker, usePropCatalog } from './LocationPropsPicker';
import { SeriesBar } from '../series/Series';

export function TopicSelector({ values, update, error }) {
  const t = useT();
  const history = useWizardStore((s) => s.topicHistory);
  const projects = useProjectsStore((s) => s.projects);
  const [ideas, setIdeas] = useState([]);
  const [ideasBusy, setIdeasBusy] = useState(false);
  const [ideasError, setIdeasError] = useState('');
  const [expandBusy, setExpandBusy] = useState(false);
  const [expandError, setExpandError] = useState('');
  const [showBrief, setShowBrief] = useState(!!values.brief);
  const [showProps, setShowProps] = useState(!!(values.locationProps && values.locationProps.length));

  const past = [...new Set([...history, ...projects.map((p) => p.topic)])].slice(0, 8);

  const suggest = async () => {
    setIdeasBusy(true);
    setIdeasError('');
    try {
      const r = await api('/api/topics/suggest', { body: { seed: values.topic.trim(), audience: values.audience, language: values.language } });
      setIdeas(r.topics);
    } catch (e) {
      setIdeasError(e.message);
    } finally {
      setIdeasBusy(false);
    }
  };
  const expand = async () => {
    if (!values.topic.trim()) { setExpandError(t('topic.writeFirst')); return; }
    setExpandBusy(true);
    setExpandError('');
    try {
      const r = await api('/api/topics/expand', { body: { topic: values.topic.trim(), language: values.language } });
      update({ brief: r.text.slice(0, 1100) });
      setShowBrief(true);
    } catch (e) {
      setExpandError(e.message);
    } finally {
      setExpandBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <StepHeader step={1} title={t('topic.title')} description={t('topic.description')} />
      <SeriesBar />

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-line bg-surface px-4 py-3">
        <div>
          <div className="text-sm font-medium text-ink">{t('topic.videoLanguage')}</div>
          <div className="text-[12px] text-muted">{LANGUAGES.find((l) => l.value === (values.language || 'tr'))?.hint}. {t('topic.anyLanguage')}</div>
        </div>
        <Segmented label={t('topic.videoLanguage')} value={values.language || 'tr'} onChange={(language) => update({ language })} options={LANGUAGES.map((l) => ({ value: l.value, label: l.label }))} />
      </div>

      <div className="rounded-2xl border border-line bg-surface p-1.5 shadow-soft transition focus-within:border-brand-500 focus-within:shadow-glow">
        <label htmlFor="topic" className="sr-only">{t('topic.label')}</label>
        <Textarea
          id="topic"
          rows={3}
          maxLength={300}
          value={values.topic}
          onChange={(e) => update({ topic: e.target.value })}
          placeholder={t('topic.placeholder')}
          aria-invalid={!!error}
          aria-describedby={error ? 'topic-error' : undefined}
          className="min-h-28 resize-none border-0 bg-transparent text-base shadow-none focus:shadow-none"
        />
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line/70 px-2 pt-2">
          <div className="flex flex-wrap gap-1.5">
            <Button size="sm" variant="soft" icon={Wand2} onClick={expand} loading={expandBusy}>{t('topic.expand')}</Button>
            <Button size="sm" variant="ghost" icon={Lightbulb} onClick={suggest} loading={ideasBusy}>{t('topic.suggest')}</Button>
          </div>
          <Counter value={values.topic.length} max={300} />
        </div>
      </div>
      {error && <p id="topic-error" role="alert" className="-mt-3 text-[13px] font-medium text-danger-600">{error}</p>}
      {expandError && <Callout tone="danger" className="-mt-2">{expandError}</Callout>}
      {ideasError && <Callout tone="danger" className="-mt-2">{ideasError}</Callout>}

      <AnimatePresence>
        {ideas.length > 0 && (
          <motion.section initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} className="overflow-hidden" aria-label={t('topic.ideasAria')}>
            <div className="rounded-2xl border border-brand-200 bg-gradient-to-br from-brand-50 to-surface p-4">
              <div className="mb-3 flex items-center justify-between">
                <h3 className="flex items-center gap-2 text-sm font-semibold text-brand-800"><Sparkles className="size-4" aria-hidden />{t('topic.ideas')}</h3>
                <div className="flex gap-1">
                  <Button size="sm" variant="ghost" icon={RefreshCw} onClick={suggest} loading={ideasBusy}>{t('common.refresh')}</Button>
                  <Button size="icon" variant="ghost" onClick={() => setIdeas([])} aria-label={t('topic.closeIdeas')}><X className="size-4" aria-hidden /></Button>
                </div>
              </div>
              <ul className="grid gap-2 sm:grid-cols-2">
                {ideas.map((idea, i) => (
                  <motion.li key={idea} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.04 }}>
                    <button type="button" onClick={() => update({ topic: idea })} className="w-full rounded-xl border border-line bg-surface px-3.5 py-2.5 text-left text-sm transition hover:border-brand-400 hover:shadow-soft">{idea}</button>
                  </motion.li>
                ))}
              </ul>
            </div>
          </motion.section>
        )}
      </AnimatePresence>

      <div>
        <button type="button" onClick={() => setShowBrief(!showBrief)} aria-expanded={showBrief} aria-controls="brief-box" className="text-sm font-medium text-brand-700 hover:underline">
          {showBrief ? t('topic.hideBrief') : values.brief ? t('topic.briefAdded') : t('topic.addBrief')}
        </button>
        <AnimatePresence initial={false}>
          {showBrief && (
            <motion.div id="brief-box" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} className="overflow-hidden">
              <Field id="brief" className="pt-3" hint={t('topic.briefHint')} counter={<Counter value={values.brief.length} max={1100} />}>
                <Textarea id="brief" rows={5} maxLength={1100} value={values.brief} onChange={(e) => update({ brief: e.target.value })} placeholder={t('topic.briefPlaceholder')} />
              </Field>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      <div>
        <button type="button" onClick={() => setShowProps(!showProps)} aria-expanded={showProps} aria-controls="props-box" className="text-sm font-medium text-brand-700 hover:underline">
          {showProps ? t('locationProps.hide') : values.locationProps && values.locationProps.length ? t('locationProps.added', { n: values.locationProps.length }) : t('locationProps.show')}
        </button>
        <AnimatePresence initial={false}>
          {showProps && (
            <motion.div id="props-box" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} className="overflow-hidden">
              <WizardProps values={values} update={update} />
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      <section aria-labelledby="examples-title">
        <h3 id="examples-title" className="mb-3 text-[13px] font-semibold tracking-wide text-muted uppercase">{t('topic.examples')}</h3>
        <ul className="grid grid-cols-2 gap-3 md:grid-cols-3">
          {TOPIC_EXAMPLES.map((ex) => (
            <li key={ex.key}>
              <motion.button type="button" whileHover={{ y: -2 }} whileTap={{ scale: 0.98 }} onClick={() => update({ topic: ex.title })}
                className="flex h-full w-full flex-col items-start gap-2 rounded-2xl border border-line bg-surface p-4 text-left shadow-soft transition-shadow hover:shadow-lift">
                <span className="text-2xl" aria-hidden>{ex.emoji}</span>
                <span className="text-sm font-medium text-ink">{ex.title}</span>
                <span className="text-[12px] text-muted">{ex.cat}</span>
              </motion.button>
            </li>
          ))}
        </ul>
      </section>

      <div className="grid gap-6 md:grid-cols-2">
        <section aria-labelledby="tips-title">
          <h3 id="tips-title" className="mb-2 text-[13px] font-semibold tracking-wide text-muted uppercase">{t('topic.tips')}</h3>
          <ul className="space-y-1.5">
            {PROMPT_TIPS.map((p) => (
              <li key={p}><button type="button" onClick={() => update({ topic: p })} className="w-full rounded-lg px-3 py-2 text-left text-sm text-ink hover:bg-surface">“{p}”</button></li>
            ))}
          </ul>
        </section>
        {past.length > 0 && (
          <section aria-labelledby="history-title">
            <h3 id="history-title" className="mb-2 flex items-center gap-1.5 text-[13px] font-semibold tracking-wide text-muted uppercase"><History className="size-3.5" aria-hidden />{t('topic.history')}</h3>
            <ul className="flex flex-wrap gap-2">
              {past.map((p) => (
                <li key={p}><button type="button" onClick={() => update({ topic: p })} className="max-w-64 truncate rounded-full border border-line bg-surface px-3 py-1.5 text-[13px] text-ink hover:border-brand-400">{p}</button></li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </div>
  );
}

// Mekân öğeleri (isteğe bağlı): kullanıcının mekânlarda görmek istediği nesneler; yapay zekâ bunları uygun mekânlara
// koyar, koymazsa kod en boş mekâna ekler. Mekân onayında her mekânın öğeleri ayrıca değiştirilebilir.
function WizardProps({ values, update }) {
  const t = useT();
  const cat = usePropCatalog();
  return (
    <div className="space-y-2 pt-3">
      <p className="text-[13px] text-muted">{t('locationProps.wizardHint')}</p>
      <LocationPropsPicker value={values.locationProps || []} onChange={(ids) => update({ locationProps: ids })} max={(cat && cat.maxWanted) || 6} idPrefix="wizard-props" />
    </div>
  );
}
