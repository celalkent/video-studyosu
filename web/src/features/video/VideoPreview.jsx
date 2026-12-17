import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Play, Pause, Volume2, VolumeX, Maximize, Captions, RotateCcw } from 'lucide-react';
import { Timeline, sceneAt, thumbUrl } from './Timeline';
import { fmtClock } from '../../lib/options';
import { cn } from '../../lib/cn';
import { useT } from '../../i18n';

const RATIO = { dikey: 'aspect-[9/16] max-h-[68vh]', yatay: 'aspect-video', kare: 'aspect-square max-h-[68vh]' };

// The word being spoken at time t (from the real word timings); returns the sentence words and the index.
function captionAt(timing, t) {
  if (!timing?.words?.length) return null;
  const words = timing.words;
  let i = words.findIndex((w) => t >= w.start && t < w.end + 0.15);
  if (i < 0) i = words.findIndex((w) => w.start > t) - 1;
  if (i < 0) return null;
  let a = i;
  while (a > 0 && !/[.!?…]$/.test(words[a - 1].text) && i - a < 10) a--;
  let b = i;
  while (b < words.length - 1 && !/[.!?…]$/.test(words[b].text) && b - a < 14) b++;
  return { words: words.slice(a, b + 1), active: i - a };
}

// Player for a rendered version. Without a file it shows a clearly labelled placeholder, never a fake video.
export const VideoPreview = forwardRef(function VideoPreview({ version }, ref) {
  const t = useT();
  const video = useRef(null);
  const box = useRef(null);
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(1);
  const [muted, setMuted] = useState(false);
  const [captions, setCaptions] = useState(true);
  const [failed, setFailed] = useState(false);
  const [ended, setEnded] = useState(false);
  const format = version.design?.format || 'dikey';

  useEffect(() => { setFailed(false); setTime(0); setPlaying(false); setEnded(false); }, [version.videoUrl]);

  const seek = (sec) => { if (video.current) { video.current.currentTime = sec; setTime(sec); setEnded(false); } };
  useImperativeHandle(ref, () => ({ seek, play: () => video.current?.play() }));

  const toggle = () => {
    const v = video.current;
    if (!v) return;
    if (v.paused) v.play().catch(() => {}); else v.pause();
  };
  const activeScene = sceneAt(version, time);
  const cap = captions ? captionAt(version.timing, time) : null;

  if (failed) {
    return (
      <div className={cn('mx-auto grid w-full place-items-center rounded-2xl border border-dashed border-line-strong bg-surface-2 text-center', RATIO[format])}>
        <div className="p-6">
          <p className="font-medium text-ink">{t('player.fileMissing')}</p>
          <p className="mt-1 text-[13px] text-muted">{t('player.fileMissingText')}</p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div
        ref={box}
        className={cn('group relative mx-auto overflow-hidden rounded-2xl bg-forest-950 shadow-lift ring-1 ring-black/5', RATIO[format], format === 'yatay' ? 'w-full' : 'h-[68vh] max-w-full')}
        onKeyDown={(e) => {
          if (e.target !== e.currentTarget) return;
          if (e.key === ' ' || e.key === 'k') { e.preventDefault(); toggle(); }
          if (e.key === 'ArrowRight') seek(Math.min(duration, time + 5));
          if (e.key === 'ArrowLeft') seek(Math.max(0, time - 5));
          if (e.key === 'm') setMuted(!muted);
        }}
        tabIndex={0}
        aria-label={t('player.aria', { title: version.title })}
      >
        {version.pruned && (
          <div className="absolute inset-0 z-10 grid place-items-center bg-forest-950/80 p-6 text-center text-sm text-white">{t('versions.prunedPlayer')}</div>
        )}
        <video
          ref={video}
          src={version.videoUrl}
          poster={thumbUrl(version, 0)}
          className="h-full w-full object-contain"
          playsInline
          preload="metadata"
          muted={muted}
          onClick={toggle}
          onPlay={() => { setPlaying(true); setEnded(false); }}
          onPause={() => setPlaying(false)}
          onEnded={() => { setPlaying(false); setEnded(true); }}
          onTimeUpdate={(e) => setTime(e.currentTarget.currentTime)}
          onLoadedMetadata={(e) => { setDuration(e.currentTarget.duration); e.currentTarget.volume = volume; }}
          onError={() => setFailed(true)}
        />
        <AnimatePresence>
          {!playing && (
            <motion.button
              type="button"
              onClick={toggle}
              initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 1.1 }}
              className="absolute top-1/2 left-1/2 grid size-16 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full bg-white/90 text-forest-900 shadow-lift backdrop-blur hover:bg-white"
              aria-label={ended ? t('player.restart') : t('player.play')}
            >
              {ended ? <RotateCcw className="size-6" aria-hidden /> : <Play className="ml-1 size-7 fill-current" aria-hidden />}
            </motion.button>
          )}
        </AnimatePresence>
        <div className="absolute inset-x-0 bottom-0 flex items-center gap-2 bg-gradient-to-t from-black/70 to-transparent px-3 pt-8 pb-2.5 text-white opacity-100 transition-opacity sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100">
          <button type="button" onClick={toggle} className="grid size-8 place-items-center rounded-lg hover:bg-white/15" aria-label={playing ? t('player.pause') : t('player.play')}>
            {playing ? <Pause className="size-4 fill-current" aria-hidden /> : <Play className="size-4 fill-current" aria-hidden />}
          </button>
          <span className="text-[12px] tabular-nums">{fmtClock(time)} / {fmtClock(duration)}</span>
          <div className="flex-1" />
          <button type="button" onClick={() => setMuted(!muted)} className="grid size-8 place-items-center rounded-lg hover:bg-white/15" aria-label={muted ? t('player.unmute') : t('player.mute')} aria-pressed={muted}>
            {muted || volume === 0 ? <VolumeX className="size-4" aria-hidden /> : <Volume2 className="size-4" aria-hidden />}
          </button>
          <input type="range" min={0} max={1} step={0.05} value={muted ? 0 : volume} aria-label={t('player.volume')}
            onChange={(e) => { const v = Number(e.target.value); setVolume(v); setMuted(v === 0); if (video.current) video.current.volume = v; }}
            className="hidden w-20 accent-white sm:block" />
          <button type="button" onClick={() => setCaptions(!captions)} className={cn('grid size-8 place-items-center rounded-lg hover:bg-white/15', captions && 'text-brand-400')} aria-label={t('player.captions')} aria-pressed={captions}>
            <Captions className="size-4" aria-hidden />
          </button>
          <button type="button" onClick={() => box.current?.requestFullscreen?.()} className="grid size-8 place-items-center rounded-lg hover:bg-white/15" aria-label={t('player.fullscreen')}>
            <Maximize className="size-4" aria-hidden />
          </button>
        </div>
      </div>

      <div className="min-h-12 rounded-xl border border-line bg-surface px-4 py-3 text-center" aria-live="off">
        {captions ? (
          cap ? (
            <p className="text-[15px] leading-relaxed">
              {cap.words.map((w, i) => (
                <span key={`${w.start}-${i}`} className={cn('transition-colors', i === cap.active ? 'rounded bg-brand-100 px-0.5 font-semibold text-brand-800' : i < cap.active ? 'text-ink' : 'text-muted')}>{w.text} </span>
              ))}
            </p>
          ) : (
            <p className="text-[13px] text-muted">{version.timing?.words?.length ? t('player.captionsHint') : t('player.noWordTimes')}</p>
          )
        ) : <p className="text-[13px] text-muted">{t('player.captionsOff')}</p>}
      </div>

      <Timeline version={version} time={time} duration={duration} onSeek={seek} activeScene={activeScene} />
    </div>
  );
});
