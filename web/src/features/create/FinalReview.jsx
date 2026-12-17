import { useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { Play, Pause, RotateCcw, Volume2, Square, Loader2, CircleCheck, Coins, Timer, Clapperboard, Smartphone, Monitor, Square as SquareIcon, Save } from 'lucide-react';
import { FORMATS, sceneCount, fmtClock } from '../../lib/options';
import { creditEstimate, timeEstimate } from '../../lib/estimates';
import { Card, CardHeader, Badge } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { PhoneFrame } from '../../components/ui/PhoneFrame';
import { VideoSummary } from './VideoSummary';
import { useAudioStatus, useVoiceSample } from './useAudioStatus';
import { cn } from '../../lib/cn';
import { Switch } from '../../components/ui/Form';
import { SaveSeriesButton } from '../series/Series';
import { t, useT, fmtNumber } from '../../i18n';

const FORMAT_ICONS = { dikey: Smartphone, yatay: Monitor, kare: SquareIcon };

// Final step, left: every choice with its edit button; right: live preview in a phone frame.
export function FinalReview({ values, update, onEdit }) {
  useT();
  const { status } = useAudioStatus();
  return (
    <div className="grid items-start gap-6 md:grid-cols-[minmax(0,1fr)_300px] xl:grid-cols-[minmax(0,1fr)_340px]">
      <Card>
        <CardHeader title={t('final.summary')} description={t('final.summaryDesc')} />
        <div className="px-5 pb-2"><VideoSummary values={values} onEdit={onEdit} defaultProvider={status?.provider} /></div>
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line px-5 py-4">
          <p className="min-w-0 flex-1 text-[12px] text-muted">{t('series.finalHint')}</p>
          <SaveSeriesButton values={values} />
        </div>
        {values.engine !== 'blender' && (
          <div className="border-t border-line px-5 py-4">
            <Switch id="auto-locations" checked={!!values.autoLocations} onChange={(v) => update({ autoLocations: v })} label={t('final.autoLocations')} description={t('final.autoLocationsDesc')} />
          </div>
        )}
      </Card>
      <Card className="md:sticky md:top-4">
        <CardHeader title={t('final.preview')} description={t('final.previewDesc')} />
        <div className="px-5 pt-5 pb-5"><LivePreview values={values} update={update} /></div>
      </Card>
    </div>
  );
}

// Plays a timeline of the chosen length over the style's real engine frame (/previews). Scenes, Ken Burns
// motion and the subtitle follow the chosen duration; the real scenes are drawn when the video is generated.
function LivePreview({ values, update }) {
  useT();
  const total = values.duration;
  const scenes = sceneCount(total);
  const [time, setTime] = useState(0);
  const [playing, setPlaying] = useState(false);
  const raf = useRef(0);
  const { status } = useAudioStatus();
  const sample = useVoiceSample();
  const fmt = FORMATS.find((f) => f.value === values.format) || FORMATS[0];
  const style = values.style === 'sinematik' ? 'sinematik' : 'sade';

  useEffect(() => {
    if (!playing) return undefined;
    let last = performance.now();
    const tick = (now) => {
      const dt = (now - last) / 1000;
      last = now;
      setTime((x) => {
        const n = x + dt;
        if (n >= total) { setPlaying(false); return total; }
        return n;
      });
      raf.current = requestAnimationFrame(tick);
    };
    raf.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf.current);
  }, [playing, total]);
  useEffect(() => { setTime((x) => Math.min(x, total)); }, [total]);

  const sceneLen = total / scenes;
  const scene = Math.min(scenes - 1, Math.floor(time / sceneLen));
  const within = (time - scene * sceneLen) / sceneLen;
  const zoomIn = scene % 2 === 0;
  const toggle = () => { if (time >= total) setTime(0); setPlaying((p) => !p); };
  const words = values.topic.trim().split(/\s+/).filter(Boolean);
  const shown = scene === 0 ? Math.max(1, Math.ceil(words.length * Math.min(1, within * 1.6))) : words.length;
  const provider = values.ttsProvider || status?.provider || 'edge';

  return (
    <div>
      <PhoneFrame label={t('final.previewOf', { format: fmt.label })}>
        <div className="absolute inset-0 grid place-items-center">
          <div className="relative w-full overflow-hidden" style={{ aspectRatio: fmt.ratio, maxHeight: '100%' }}>
            <img
              src={`/previews/${style}-${values.format}.jpg`}
              alt=""
              className="absolute inset-0 h-full w-full object-cover will-change-transform"
              style={{ transform: `scale(${zoomIn ? 1 + 0.08 * within : 1.08 - 0.08 * within})`, transformOrigin: scene % 3 === 0 ? 'center' : scene % 3 === 1 ? '30% 40%' : '70% 60%' }}
            />
            {/* the engine frame carries its own sample caption at the bottom: cover it, then draw this topic's caption */}
            <div className="absolute inset-x-0 bottom-0 h-[34%] bg-gradient-to-t from-black from-60% to-transparent" aria-hidden />
            <div className="absolute inset-0 bg-gradient-to-b from-black/25 via-transparent to-transparent" aria-hidden />
            <div className="absolute inset-x-3 bottom-[9%] text-center">
              <span className="inline rounded-md bg-black/55 box-decoration-clone px-1.5 py-0.5 text-[13px] leading-relaxed font-semibold text-white">
                {words.length ? words.slice(0, shown).join(' ') : t('final.captionPlaceholder')}
              </span>
            </div>
          </div>
        </div>
        <div className="absolute top-9 left-3 z-10"><Badge tone="dark">{t('final.sceneOf', { n: scene + 1, total: scenes })}</Badge></div>
        <button type="button" onClick={toggle} className="absolute inset-0 z-10 grid place-items-center" aria-label={playing ? t('final.pausePreview') : t('final.playPreview')}>
          {!playing && (
            <motion.span initial={{ scale: 0.8, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} className="grid size-14 place-items-center rounded-full bg-white/90 text-forest-900 shadow-lift">
              <Play className="ml-0.5 size-6" aria-hidden />
            </motion.span>
          )}
        </button>
      </PhoneFrame>

      {/* playback controls */}
      <div className="mt-4 flex items-center gap-2">
        <Button variant="secondary" size="icon" onClick={toggle} aria-label={playing ? t('player.pause') : t('player.play')} title={playing ? t('player.pause') : t('player.play')}>
          {playing ? <Pause className="size-4" aria-hidden /> : <Play className="size-4" aria-hidden />}
        </Button>
        <Button variant="ghost" size="icon" onClick={() => { setTime(0); setPlaying(true); }} aria-label={t('player.restart')} title={t('player.restart')}><RotateCcw className="size-4" aria-hidden /></Button>
        <input
          type="range" min={0} max={total} step={0.1} value={time}
          onChange={(e) => { setPlaying(false); setTime(Number(e.target.value)); }}
          aria-label={t('final.position')} aria-valuetext={`${fmtClock(time)} / ${fmtClock(total)}`}
          className="h-1.5 min-w-0 flex-1 cursor-pointer accent-brand-600"
        />
        <span className="w-[74px] shrink-0 text-right text-[12px] text-muted tabular-nums">{fmtClock(time)} / {fmtClock(total)}</span>
      </div>

      {values.narration && (
        <Button
          variant="soft" size="sm" className="mt-3 w-full"
          icon={sample.loading ? Loader2 : sample.playing ? Square : Volume2}
          onClick={() => sample.play('final', { ttsProvider: provider, voiceProfile: values.voiceProfile || values.audience, audience: values.audience, voice: values.voice, speechRate: values.speechRate, language: values.language })}
          disabled={!!sample.loading}
        >
          {sample.playing ? t('final.stopVoice') : t('final.playVoice')}
        </Button>
      )}
      {sample.error && <p role="alert" className="mt-2 text-[12px] text-danger-600">{sample.error}</p>}

      {/* format preview switch */}
      <div role="radiogroup" aria-label={t('final.previewFormat')} className="mt-4 grid grid-cols-3 gap-2">
        {FORMATS.map((f) => {
          const Icon = FORMAT_ICONS[f.value];
          const on = f.value === values.format;
          return (
            <button key={f.value} type="button" role="radio" aria-checked={on} onClick={() => update({ format: f.value })}
              className={cn('flex flex-col items-center gap-1 rounded-xl border px-2 py-2 text-[12px] transition-colors', on ? 'border-brand-500 bg-brand-50 font-semibold text-brand-800' : 'border-line text-muted hover:border-line-strong hover:text-ink')}>
              <Icon className="size-4" aria-hidden />{f.label.split(' ')[0]}
            </button>
          );
        })}
      </div>
      <p className="mt-3 text-center text-[11px] text-muted">{t('final.sampleNote')}</p>
    </div>
  );
}

// Saved state, estimated credits and estimated time. In the sticky bar on wide screens, as a card above it on smaller ones.
export function GenerationFacts({ values, onSaveDraft, className }) {
  useT();
  const { status } = useAudioStatus();
  // Without a wizard choice the server's default provider speaks; until its status arrives the cost is unknown
  const provider = values.narration ? values.ttsProvider || status?.provider || null : null;
  const credit = values.narration && !provider
    ? { label: t('final.calculating'), detail: t('final.providerLoading') }
    : creditEstimate(values, provider);
  const time = timeEstimate(values);
  const quota = provider && provider === status?.provider ? status?.quota : null;
  return (
    <div className={cn('grid gap-4 sm:grid-cols-3', className)}>
      <Info icon={CircleCheck} label={t('final.choices')} value={t('final.autoSaved')} text={t('final.storedHere')}>
        <button type="button" onClick={onSaveDraft} className="mt-0.5 inline-flex items-center gap-1 text-[12px] font-medium text-brand-700 hover:underline"><Save className="size-3" aria-hidden />{t('final.keepAsDraft')}</button>
      </Info>
      <Info icon={Coins} label={t('final.estCredit')} value={credit.label} text={quota ? `${credit.detail} ${t('final.remaining', { n: fmtNumber(quota.remaining) })}` : credit.detail} />
      <Info icon={Timer} label={t('final.estTime')} value={time.label} text={time.detail} />
    </div>
  );
}

// Final step, bottom (sticky): facts on wide screens, then back and the generate button.
export function GenerateBar({ values, onGenerate, onSaveDraft, submitting, back }) {
  useT();
  return (
    <div className="flex items-center gap-6">
      <GenerationFacts values={values} onSaveDraft={onSaveDraft} className="hidden min-w-0 flex-1 xl:grid" />
      <p className="hidden min-w-0 flex-1 items-center gap-1.5 text-[12px] text-muted sm:flex xl:hidden"><CircleCheck className="size-3.5 shrink-0 text-brand-600" aria-hidden />{t('final.allSaved')}</p>
      <div className="flex flex-1 items-center justify-end gap-2 sm:flex-none">
        {back}
        <Button size="lg" icon={Clapperboard} onClick={onGenerate} loading={submitting} className="flex-1 sm:flex-none">{t('final.generate')}</Button>
      </div>
    </div>
  );
}

function Info({ icon: Icon, label, value, text, children }) {
  return (
    <div className="flex min-w-0 items-start gap-2.5">
      <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-brand-50 text-brand-700"><Icon className="size-4" aria-hidden /></span>
      <div className="min-w-0">
        <div className="text-[12px] text-muted">{label}</div>
        <div className="text-[13px] font-semibold text-ink">{value}</div>
        <div className="text-[12px] text-muted">{text}</div>
        {children}
      </div>
    </div>
  );
}
