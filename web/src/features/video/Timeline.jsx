import { useState } from 'react';
import { cn } from '../../lib/cn';
import { fmtClock } from '../../lib/options';
import { useT, fmtSec } from '../../i18n';

export const thumbUrl = (v, i) => `/api/videos/${v.projectId}/v/${v.version}/scenes/${i}/thumb`;

// Scene timeline from the version's real timing (scenes-timing.json): segment widths are scene lengths,
// the crossfade marks show where the 0.5 s transitions are. Click or arrow keys seek.
export function Timeline({ version, time, duration, onSeek, activeScene }) {
  const t = useT();
  const timing = version.timing;
  const fps = timing?.fps || 30;
  const total = duration || (timing ? timing.totalFrames / fps : version.duration);
  const scenes = timing?.scenes?.length
    ? timing.scenes.map((s) => ({ start: s.startFrame / fps, end: s.endFrame / fps }))
    : (() => { let acc = 0; return version.script.scenes.map((s) => { const r = { start: acc, end: acc + s.seconds }; acc += s.seconds; return r; }); })();
  const [hover, setHover] = useState(null);

  const seekFromEvent = (e) => {
    const r = e.currentTarget.getBoundingClientRect();
    onSeek(Math.max(0, Math.min(total, ((e.clientX - r.left) / r.width) * total)));
  };

  return (
    <div className="space-y-2">
      <div
        role="slider"
        tabIndex={0}
        aria-label={t('timeline.aria')}
        aria-valuemin={0}
        aria-valuemax={Math.round(total)}
        aria-valuenow={Math.round(time)}
        aria-valuetext={`${fmtClock(time)} / ${fmtClock(total)}, ${t('scene.nth', { n: activeScene + 1 })}`}
        onKeyDown={(e) => {
          if (e.key === 'ArrowRight') { e.preventDefault(); onSeek(Math.min(total, time + 1)); }
          if (e.key === 'ArrowLeft') { e.preventDefault(); onSeek(Math.max(0, time - 1)); }
          if (e.key === 'PageDown' || e.key === 'ArrowDown') { e.preventDefault(); const n = scenes[Math.min(scenes.length - 1, activeScene + 1)]; onSeek(n.start + 0.01); }
          if (e.key === 'PageUp' || e.key === 'ArrowUp') { e.preventDefault(); const n = scenes[Math.max(0, activeScene - 1)]; onSeek(n.start + 0.01); }
          if (e.key === 'Home') { e.preventDefault(); onSeek(0); }
          if (e.key === 'End') { e.preventDefault(); onSeek(total - 0.05); }
        }}
        onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); seekFromEvent(e); }}
        onPointerMove={(e) => { if (e.buttons === 1) seekFromEvent(e); }}
        className="group relative flex h-16 cursor-pointer touch-none gap-[3px] rounded-xl bg-forest-950 p-[3px] select-none"
      >
        {scenes.map((s, i) => (
          <div
            key={i}
            onMouseEnter={() => setHover(i)}
            onMouseLeave={() => setHover(null)}
            className={cn('relative overflow-hidden rounded-lg transition-[filter]', i === activeScene ? 'ring-2 ring-brand-400' : 'brightness-75 group-hover:brightness-90')}
            style={{ flexGrow: Math.max(0.2, s.end - s.start), flexBasis: 0 }}
          >
            <img src={thumbUrl(version, i)} alt="" loading="lazy" className="absolute inset-0 h-full w-full object-cover" onError={(e) => { e.currentTarget.style.display = 'none'; }} />
            <span className="absolute top-1 left-1.5 rounded bg-forest-950/70 px-1 text-[10px] font-semibold text-white tabular-nums">{i + 1}</span>
            {i > 0 && <span className="absolute inset-y-0 left-0 w-2 bg-gradient-to-r from-white/30 to-transparent" title={t('timeline.transition', { s: fmtSec(0.5) })} aria-hidden />}
          </div>
        ))}
        <div className="pointer-events-none absolute inset-y-0 w-0.5 bg-white shadow-[0_0_8px_rgb(255_255_255/0.8)]" style={{ left: `calc(${(time / total) * 100}% )` }} aria-hidden>
          <span className="absolute -top-1 -left-[5px] size-3 rounded-full bg-white" />
        </div>
        {hover != null && (
          <div className="pointer-events-none absolute bottom-full left-1/2 z-10 mb-2 w-72 -translate-x-1/2 rounded-lg bg-forest-900 px-3 py-2 text-[12px] text-side-ink shadow-lift">
            <strong className="text-white">{t('scene.nth', { n: hover + 1 })}</strong> · {fmtClock(scenes[hover].start)}–{fmtClock(scenes[hover].end)}
            <p className="mt-0.5 line-clamp-2 text-side-muted">{version.script.scenes[hover]?.text}</p>
          </div>
        )}
      </div>
      <div className="flex justify-between text-[11px] text-muted tabular-nums"><span>{fmtClock(time)}</span><span>{t('timeline.summary', { n: scenes.length, s: fmtSec(0.5) })}</span><span>{fmtClock(total)}</span></div>
    </div>
  );
}

export function sceneAt(version, t) {
  const timing = version.timing;
  if (timing?.scenes?.length) {
    const f = t * (timing.fps || 30);
    let idx = 0;
    timing.scenes.forEach((s, i) => { if (f >= s.startFrame) idx = i; });
    return idx;
  }
  let acc = 0;
  for (let i = 0; i < version.script.scenes.length; i++) { acc += version.script.scenes[i].seconds; if (t < acc) return i; }
  return version.script.scenes.length - 1;
}
