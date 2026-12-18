import { useEffect } from 'react';
import { Mic2, MicOff, Play, Square, Loader2, Languages, Music2, AlertTriangle, Volume2, Sparkles } from 'lucide-react';
import { motion } from 'motion/react';
import { PROVIDERS, VOICE_PROFILES, GENDERS, LANGUAGES, voiceLabel, voiceGender } from '../../lib/options';
import { OptionGroup, Segmented, Slider, Switch } from '../../components/ui/Form';
import { Badge, Callout, Skeleton } from '../../components/ui/Card';
import { StepHeader, SectionLabel } from './StepHeader';
import { useAudioStatus, useVoiceSample } from './useAudioStatus';
import { cn } from '../../lib/cn';
import { t, useT, fmtNumber, fmtList } from '../../i18n';

const rateLabel = (r) => (r === 1 ? t('voiceStep.rateNormal') : `${r > 1 ? '+' : '−'}${fmtNumber(Math.abs(Math.round((r - 1) * 100)))}%`);

// Voice settings: used as wizard step 6 and inside the Voice Studio page (embedded=true hides the step header).
export function VoiceStudio({ values, update, embedded = false }) {
  useT();
  const { status, error, loading } = useAudioStatus();
  const sample = useVoiceSample();
  const providerId = values.ttsProvider || status?.provider || 'edge';
  const providers = status?.providers || [];
  const prov = providers.find((p) => p.id === providerId);
  const en = values.language === 'en';
  const allVoices = status?.voices?.[providerId];
  const voices = en ? allVoices?.en : allVoices;
  // providers without a voice in the chosen language (e.g. Piper with only the English model) cannot be picked
  const speaks = (id) => { const l = status?.voices?.[id]?.languages; return !l || l.includes(en ? 'en' : 'tr'); };
  const profile = values.voiceProfile || values.audience;
  // language switched to one the chosen provider cannot speak: fall back to the default provider
  useEffect(() => { if (values.ttsProvider && status && !speaks(values.ttsProvider)) update({ ttsProvider: null }); }, [values.language, values.ttsProvider, status]); // eslint-disable-line react-hooks/exhaustive-deps
  const sampleBody = (vp, voice = values.voice) => ({ ttsProvider: providerId, voiceProfile: vp, audience: values.audience, voice, speechRate: values.speechRate, language: values.language });
  const voiceFor = (vp) => (values.voice === 'kadin' ? voices?.female : values.voice === 'erkek' ? voices?.male : voices?.profiles?.[vp]);

  return (
    <div className="space-y-8">
      {!embedded && <StepHeader step={6} title={t('step.voice')} description={t('voiceStep.description')} />}

      <div className="flex flex-col gap-4 rounded-2xl border border-line bg-surface p-5 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-4">
          <span className={cn('grid size-12 place-items-center rounded-2xl', values.narration ? 'bg-brand-600 text-white' : 'bg-surface-2 text-muted')}>
            {values.narration ? <Mic2 className="size-5" aria-hidden /> : <MicOff className="size-5" aria-hidden />}
          </span>
          <div>
            <div className="font-semibold text-ink">{t('voiceStep.narration')}</div>
            <div className="text-[13px] text-muted">{values.narration ? t(en ? 'voiceStep.narrationOnEn' : 'voiceStep.narrationOnTr') : t('voiceStep.narrationOff')}</div>
          </div>
        </div>
        <Segmented label={t('voiceStep.narration')} value={values.narration} onChange={(narration) => update({ narration })} options={[{ value: true, label: t('common.on') }, { value: false, label: t('common.off') }]} />
      </div>

      {error && <Callout tone="warn" icon={AlertTriangle} title={t('voiceStep.statusError')}>{error}</Callout>}
      {status?.error && <Callout tone="warn" icon={AlertTriangle} title={t('voiceStep.configError')}>{status.error}</Callout>}

      {values.narration && (
        <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="space-y-8">
          <section>
            <SectionLabel hint={t('voiceStep.providerHint')}>{t('voiceStep.provider')}</SectionLabel>
            {loading && !status ? (
              <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3"><Skeleton className="h-20" /><Skeleton className="h-20" /><Skeleton className="h-20" /></div>
            ) : (
              <OptionGroup
                label={t('voiceStep.provider')}
                value={providerId}
                onChange={(ttsProvider) => update({ ttsProvider })}
                columns="grid-cols-1 sm:grid-cols-2 xl:grid-cols-3"
                options={providers.map((p) => ({ value: p.id, disabled: !p.available || !speaks(p.id), p }))}
                renderOption={({ p }) => (
                  <div className="p-4 pr-12">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-medium text-ink">{PROVIDERS[p.id]?.label || p.label}</span>
                      {p.paid ? <Badge tone="warn">{t('voiceStep.paid')}</Badge> : <Badge tone="brand">{t('estimate.free')}</Badge>}
                      {p.id === status?.provider && <Badge>{t('voiceStep.default')}</Badge>}
                    </div>
                    <div className="mt-1 text-[12px] text-muted">{p.available ? PROVIDERS[p.id]?.note : p.reason}</div>
                  </div>
                )}
              />
            )}
            {prov?.paid && <Callout tone="warn" icon={AlertTriangle} title={t('voiceStep.paidService')} className="mt-3">{prov.costNotice || t('voiceStep.paidNotice')}</Callout>}
            {prov?.notice && <Callout tone="warn" className="mt-3">{prov.notice}</Callout>}
          </section>

          <section>
            <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
              <SectionLabel hint={t('voiceStep.characterHint')}>{t('voiceStep.character')}</SectionLabel>
              <Segmented size="sm" label={t('voiceStep.gender')} value={values.voice} onChange={(voice) => update({ voice })} options={GENDERS} />
            </div>
            <div role="radiogroup" aria-label={t('voiceStep.character')} className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {VOICE_PROFILES.map((o, i) => {
                const sel = o.value === profile;
                const name = voiceFor(o.value);
                const g = voiceGender(name);
                const key = `${providerId}-${o.value}-${values.voice}-${values.speechRate}`;
                const isPlaying = sample.playing === key;
                const isLoading = sample.loading === key;
                const choose = (vp) => update({ voiceProfile: vp === values.audience ? null : vp });
                return (
                  <div key={o.value} className="relative">
                    <motion.button
                      type="button"
                      role="radio"
                      aria-checked={sel}
                      tabIndex={sel ? 0 : -1}
                      onClick={() => choose(o.value)}
                      onKeyDown={(e) => {
                        const d = ['ArrowRight', 'ArrowDown'].includes(e.key) ? 1 : ['ArrowLeft', 'ArrowUp'].includes(e.key) ? -1 : 0;
                        if (!d) return;
                        e.preventDefault();
                        const n = VOICE_PROFILES[(i + d + VOICE_PROFILES.length) % VOICE_PROFILES.length];
                        choose(n.value);
                        e.currentTarget.closest('[role=radiogroup]').querySelectorAll('[role=radio]')[VOICE_PROFILES.indexOf(n)].focus();
                      }}
                      whileHover={{ y: -2 }}
                      className={cn('flex w-full items-center gap-4 rounded-2xl border bg-surface py-4 pr-4 pl-[76px] text-left transition-[border-color,box-shadow]', sel ? 'border-brand-500 shadow-glow' : 'border-line shadow-soft hover:border-line-strong')}
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2 font-medium text-ink">{o.label}{o.value === values.audience && <Badge>{t('voiceStep.fitsAudience')}</Badge>}</div>
                        <div className="text-[12px] text-muted">{status ? voiceLabel(name) : t('voiceStep.loadingVoice')}{g ? ` · ${g}` : ''} · {o.hint}</div>
                      </div>
                    </motion.button>
                    <button
                      type="button"
                      aria-label={t(isPlaying ? 'voiceStep.stopSample' : 'voiceStep.playSample', { name: o.label })}
                      onClick={() => sample.play(key, sampleBody(o.value))}
                      className={cn('absolute top-1/2 left-4 grid size-11 -translate-y-1/2 place-items-center rounded-full transition-colors', isPlaying ? 'bg-brand-600 text-white' : 'bg-brand-100 text-brand-700 hover:bg-brand-200')}
                    >
                      {isLoading ? <Loader2 className="size-4 animate-spin" aria-hidden /> : isPlaying ? <Square className="size-3.5 fill-current" aria-hidden /> : <Play className="ml-0.5 size-4 fill-current" aria-hidden />}
                      {isPlaying && <span className="absolute inset-0 animate-ping rounded-full bg-brand-500/30" aria-hidden />}
                    </button>
                  </div>
                );
              })}
            </div>
            {sample.error && <Callout tone="danger" className="mt-3">{sample.error}</Callout>}
          </section>

          <section className="grid gap-6 lg:grid-cols-2">
            <div className="rounded-2xl border border-line bg-surface p-5">
              <Slider label={t('voiceStep.rate')} value={values.speechRate} min={0.8} max={1.2} step={0.05} onChange={(speechRate) => update({ speechRate })} format={rateLabel} marks={[t('voiceStep.rateSlow'), t('voiceStep.rateNormal'), t('voiceStep.rateFast')]} />
              <p className="mt-3 text-[12px] text-muted">{t('voiceStep.rateNote')}</p>
            </div>
            <div className="space-y-3 rounded-2xl border border-line bg-surface p-5">
              <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
                <span className="flex items-center gap-3"><Languages className="size-4 text-brand-600" aria-hidden /><span className="font-medium">{t('voiceStep.language')}</span></span>
                <Segmented label={t('topic.videoLanguage')} size="sm" value={values.language || 'tr'} onChange={(language) => update({ language })} options={LANGUAGES.map((l) => ({ value: l.value, label: l.label }))} />
              </div>
              <p className="text-[12px] text-muted">{t('voiceStep.languageNote')} {en ? t('voiceStep.enVoices') : ''} {t('voiceStep.toneNote')}</p>
            </div>
          </section>
        </motion.div>
      )}

      {values.engine !== 'blender' && (
        <section className="space-y-3 rounded-2xl border border-line bg-surface p-5">
          <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
            <span className="flex items-center gap-3"><Sparkles className="size-4 text-brand-600" aria-hidden /><span className="font-medium">{t('voiceStep.effects')}</span></span>
            <Segmented label={t('voiceStep.effects')} size="sm" value={values.effects || 'normal'} onChange={(effects) => update({ effects })}
              options={['off', 'az', 'normal', 'cok'].map((v) => ({ value: v, label: t(`voiceStep.effectLevel.${v}`) }))} />
          </div>
          <p className="text-[12px] text-muted">{t('voiceStep.effectsNote')}</p>
        </section>
      )}

      {values.narration && values.engine !== 'blender' && (
        <section className="rounded-2xl border border-line bg-surface p-5">
          <Switch
            label={t('voiceStep.dialogue')}
            description={t('voiceStep.dialogueNote')}
            checked={!!values.dialogue}
            onChange={(dialogue) => update({ dialogue })}
          />
        </section>
      )}

      <section className="rounded-2xl border border-line bg-surface p-5">
        <Switch
          label={t('voiceStep.sfx')}
          description={status ? (status.sfx.length ? t('voiceStep.sfxReady', { n: status.sfx.length, list: `${status.sfx.slice(0, 6).join(', ')}${status.sfx.length > 6 ? '…' : ''}` }) : t('voiceStep.sfxEmpty')) : `${t('common.loading')}…`}
          checked={values.sfx && !!status?.sfx.length}
          disabled={!status?.sfx.length}
          onChange={(sfx) => update({ sfx })}
        />
        <div className="mt-4 flex items-start gap-3 border-t border-line pt-4 text-[12px] text-muted">
          <Music2 className="mt-0.5 size-4 shrink-0" aria-hidden />
          <span>{t('voiceStep.musicNote')}</span>
        </div>
        {status?.quota && <div className="mt-3 flex items-center gap-2 text-[12px] text-muted"><Volume2 className="size-4" aria-hidden />{t('voiceStep.quota', { n: fmtNumber(status.quota.remaining) })}</div>}
      </section>
    </div>
  );
}
