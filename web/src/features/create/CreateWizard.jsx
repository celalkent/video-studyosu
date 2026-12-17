import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ArrowLeft, ArrowRight, Save, RotateCcw, AlertCircle, RefreshCw, Sparkles } from 'lucide-react';
import { useWizardStore, STEPS, stepError, buildRequest } from '../../store/useWizardStore';
import { useJobStore, isRunning } from '../../store/useJobStore';
import { useAppStore, toast } from '../../store/useAppStore';
import { Button } from '../../components/ui/Button';
import { Card, Callout } from '../../components/ui/Card';
import { Stepper } from './Stepper';
import { TopicSelector } from './TopicSelector';
import { AudienceSelector } from './AudienceSelector';
import { StyleSelector } from './StyleSelector';
import { FormatSelector } from './FormatSelector';
import { DurationSelector } from './DurationSelector';
import { VoiceStudio } from './VoiceStudio';
import { VideoSummary } from './VideoSummary';
import { GenerationProgress } from './GenerationProgress';
import { FinalReview, GenerateBar, GenerationFacts } from './FinalReview';
import { StepHeader } from './StepHeader';
import { cn } from '../../lib/cn';
import { t, useT } from '../../i18n';

const STEP_COMPONENTS = [TopicSelector, AudienceSelector, StyleSelector, FormatSelector, DurationSelector, VoiceStudio];

export function CreateWizard() {
  useT();
  const { values, step, maxStep, direction, update, goTo, next, back, reset, saveDraft, rememberTopic } = useWizardStore();
  const job = useJobStore((s) => s.job);
  const start = useJobStore((s) => s.start);
  const clearJob = useJobStore((s) => s.clear);
  const navigate = useAppStore((s) => s.navigate);
  const [error, setError] = useState(null);
  const [submitError, setSubmitError] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  const current = STEPS[step];
  const busy = isRunning(job) && job.kind === 'create';

  useEffect(() => setError(null), [step]);

  const tryNext = () => {
    const e = stepError(current.id, values);
    if (e) { setError(e); return; }
    if (current.id === 'topic') rememberTopic(values.topic);
    next();
  };

  const generate = async () => {
    for (const s of STEPS) {
      const e = stepError(s.id, values);
      if (e) { goTo(STEPS.indexOf(s)); setError(e); return; }
    }
    setSubmitting(true);
    setSubmitError(null);
    rememberTopic(values.topic);
    try {
      const result = await start('/api/videos', buildRequest(values), { topic: values.topic.trim(), kind: 'create' });
      toast(t('wizard.ready'), { kind: 'success' });
      clearJob();
      reset({ audience: values.audience, style: values.style, format: values.format, duration: values.duration, narration: values.narration, ttsProvider: values.ttsProvider, speechRate: values.speechRate });
      navigate(`/videos/${result.projectId}`);
    } catch (e) {
      if (e.cancelled) { toast(t('wizard.cancelled')); clearJob(); }
      else {
        saveDraft({ error: e.message });
        setSubmitError(e);
        clearJob();
      }
    } finally {
      setSubmitting(false);
    }
  };

  const onKeyDown = (e) => {
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      if (current.id === 'create') generate(); else tryNext();
    }
  };

  if (busy) return <GenerationProgress job={job} format={values.format} />;

  const StepComponent = STEP_COMPONENTS[step];
  return (
    <div onKeyDown={onKeyDown}>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2.5 text-[28px] font-semibold tracking-tight"><Sparkles className="size-6 text-brand-600" aria-hidden />{t('wizard.title')}</h1>
          <p className="mt-1 text-sm text-muted">{t('wizard.subtitle')}</p>
        </div>
        <div className="flex gap-2">
          <Button variant="ghost" size="sm" icon={RotateCcw} onClick={() => { reset(); toast(t('wizard.resetDone')); }}>{t('wizard.reset')}</Button>
          <Button variant="secondary" size="sm" icon={Save} onClick={() => { saveDraft(); toast(t('wizard.draftSaved'), { kind: 'success' }); }}>{t('wizard.saveDraft')}</Button>
        </div>
      </div>

      {/* On large screens the sidebar lists the steps; the bar stays for tablet and phone */}
      <Card className="mb-6 px-4 py-4 sm:px-6 lg:hidden">
        <Stepper steps={STEPS} current={step} maxStep={maxStep} onSelect={goTo} />
      </Card>

      <div className={cn('grid items-start gap-6', current.id !== 'create' && 'xl:grid-cols-[minmax(0,1fr)_300px]')}>
        <div className="min-w-0">
          <AnimatePresence mode="wait" custom={direction} initial={false}>
            <motion.section
              key={current.id}
              custom={direction}
              variants={{ enter: (d) => ({ opacity: 0, x: d * 28 }), center: { opacity: 1, x: 0 }, exit: (d) => ({ opacity: 0, x: d * -28 }) }}
              initial="enter"
              animate="center"
              exit="exit"
              transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
              aria-label={current.label}
            >
              {StepComponent ? (
                <StepComponent values={values} update={update} error={error} />
              ) : (
                <CreateStep values={values} update={update} onEdit={goTo} onGenerate={generate} onSaveDraft={() => { saveDraft(); toast(t('wizard.draftSaved'), { kind: 'success' }); }} submitError={submitError} />
              )}
            </motion.section>
          </AnimatePresence>

          {error && current.id !== 'topic' && <Callout tone="danger" icon={AlertCircle} className="mt-6">{error}</Callout>}

          <div className="sticky bottom-0 z-10 -mx-4 mt-10 border-t border-line bg-canvas/90 px-4 py-4 backdrop-blur sm:mx-0 sm:rounded-2xl sm:border sm:bg-surface/95 sm:px-5 sm:shadow-soft">
            {current.id === 'create' ? (
              <GenerateBar
                values={values}
                onGenerate={generate}
                submitting={submitting}
                onSaveDraft={() => { saveDraft(); toast(t('wizard.draftSaved'), { kind: 'success' }); }}
                back={<Button variant="ghost" icon={ArrowLeft} onClick={back}>{t('wizard.back')}</Button>}
              />
            ) : (
              <div className="flex items-center justify-between gap-3">
                <Button variant="ghost" icon={ArrowLeft} onClick={back} disabled={step === 0}>{t('wizard.back')}</Button>
                <span className="hidden text-[12px] text-muted sm:block">{t('wizard.shortcut')}</span>
                <Button iconRight={ArrowRight} onClick={tryNext}>{step === STEPS.length - 2 ? t('wizard.toSummary') : t('wizard.next')}</Button>
              </div>
            )}
          </div>
        </div>

        <aside className={cn('sticky top-4 hidden', current.id !== 'create' && 'xl:block')} aria-label={t('wizard.summaryAria')}>
          <Card className="p-5">
            <h2 className="mb-1 text-sm font-semibold">{t('wizard.yourChoices')}</h2>
            <VideoSummary values={values} compact onEdit={(s) => goTo(s)} />
          </Card>
        </aside>
      </div>
    </div>
  );
}

function CreateStep({ values, update, onEdit, onGenerate, onSaveDraft, submitError }) {
  useT();
  return (
    <div className="space-y-6">
      <StepHeader step={7} title={t('wizard.createTitle')} description={t('wizard.createDesc')} />
      {submitError && (
        <Callout tone="danger" icon={AlertCircle} title={t('job.failed')}>
          <p>{submitError.message}</p>
          <p className="mt-1 text-[12px] opacity-80">{t('wizard.savedToDrafts')}</p>
          <Button size="sm" variant="secondary" icon={RefreshCw} className="mt-3" onClick={onGenerate}>{t('common.retry')}</Button>
        </Callout>
      )}
      <FinalReview values={values} update={update} onEdit={onEdit} />
      <Card className="p-5 xl:hidden"><GenerationFacts values={values} onSaveDraft={onSaveDraft} /></Card>
    </div>
  );
}
