import { useState } from 'react';
import { useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { motion } from 'motion/react';
import { GripVertical, Pencil, Wand2, Trash2, PlayCircle, Camera, PersonStanding, ImageOff } from 'lucide-react';
import { MOTIONS, POSES, fmtSec } from '../../lib/options';
import { Badge } from '../../components/ui/Card';
import { cn } from '../../lib/cn';
import { useT } from '../../i18n';

// One storyboard scene. The drag handle is the sortable activator (mouse, touch and keyboard: Space + arrows).
export function SceneCard({ scene, index, thumb, fit = 'cover', edited, onEdit, onRewrite, onDelete, onPreview, canDelete, overlay = false }) {
  const t = useT();
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id: scene.uid, disabled: overlay, data: { label: t('scene.nth', { n: index + 1 }) } });
  const [thumbFailed, setThumbFailed] = useState(false);
  const style = { transform: CSS.Transform.toString(transform), transition };
  const words = scene.text.trim().split(/\s+/).filter(Boolean).length;

  return (
    <motion.li
      ref={overlay ? undefined : setNodeRef}
      style={overlay ? undefined : style}
      layout={!isDragging}
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: isDragging ? 0.35 : 1, y: 0 }}
      className={cn('group relative flex flex-col overflow-hidden rounded-2xl border bg-surface shadow-soft transition-shadow hover:shadow-lift',
        edited ? 'border-brand-400' : 'border-line', overlay && 'rotate-[1.5deg] shadow-lift ring-2 ring-brand-500')}
    >
      <div className="relative aspect-video overflow-hidden bg-forest-900">
        {thumb && !thumbFailed ? (
          <>
            <div className="skeleton absolute inset-0 opacity-20" aria-hidden />
            {/* Portrait/square frames: blurred fill behind the whole frame instead of cropping the characters away */}
            {fit === 'contain' && <img src={thumb} alt="" aria-hidden loading="lazy" className="absolute inset-0 h-full w-full scale-110 object-cover opacity-60 blur-xl" />}
            <img src={thumb} alt={t('scene.imageAlt', { n: index + 1 })} loading="lazy" onError={() => setThumbFailed(true)} className={cn('relative h-full w-full', fit === 'contain' ? 'object-contain' : 'object-cover')} />
          </>
        ) : (
          <div className="grid h-full place-items-center text-center text-[12px] text-side-muted">
            <div><ImageOff className="mx-auto mb-1 size-5" aria-hidden />{scene.origIndex == null ? t('scene.newScene') : t('scene.imageFailed')}</div>
          </div>
        )}
        <div className="absolute inset-x-0 top-0 flex items-center justify-between bg-gradient-to-b from-black/55 to-transparent p-2">
          <button
            ref={setActivatorNodeRef}
            type="button"
            {...attributes}
            {...listeners}
            aria-label={t('scene.dragAria', { n: index + 1 })}
            className="grid size-8 cursor-grab touch-none place-items-center rounded-lg bg-black/30 text-white backdrop-blur hover:bg-black/50 active:cursor-grabbing"
          >
            <GripVertical className="size-4" aria-hidden />
          </button>
          <div className="flex items-center gap-1.5">
            {edited && <Badge tone="brand" className="border-0">{t('scene.edited')}</Badge>}
            <span className="rounded-md bg-black/40 px-2 py-0.5 text-[12px] font-semibold text-white tabular-nums backdrop-blur">{fmtSec(scene.seconds)}</span>
          </div>
        </div>
        <span className="absolute bottom-2 left-2 grid size-7 place-items-center rounded-full bg-white text-[13px] font-bold text-forest-900 shadow">{index + 1}</span>
        {onPreview && scene.origIndex != null && (
          <button type="button" onClick={onPreview} className="absolute right-2 bottom-2 inline-flex items-center gap-1 rounded-lg bg-black/40 px-2 py-1 text-[12px] text-white opacity-0 backdrop-blur transition group-hover:opacity-100 focus:opacity-100" aria-label={t('scene.previewAria', { n: index + 1 })}>
            <PlayCircle className="size-3.5" aria-hidden />{t('scene.preview')}
          </button>
        )}
      </div>

      <div className="flex flex-1 flex-col gap-3 p-4">
        {scene.note && <p className="text-[12px] font-medium text-brand-700">{scene.note}</p>}
        <p className="line-clamp-4 text-sm leading-relaxed text-ink">{scene.text || <span className="text-muted italic">{t('scene.noText')}</span>}</p>
        <div className="mt-auto flex flex-wrap gap-1.5 text-[11px] text-muted">
          <span className="inline-flex items-center gap-1 rounded-md bg-surface-2 px-1.5 py-0.5"><Camera className="size-3" aria-hidden />{MOTIONS.find((m) => m.value === scene.motion)?.label || t('scene.auto')}</span>
          <span className="inline-flex items-center gap-1 rounded-md bg-surface-2 px-1.5 py-0.5"><PersonStanding className="size-3" aria-hidden />{POSES.find((p) => p.value === scene.pose)?.label || t('scene.auto')}</span>
          <span className="rounded-md bg-surface-2 px-1.5 py-0.5 tabular-nums">{t('scene.words', { n: words })}</span>
        </div>
      </div>

      {!overlay && (
        <div className="flex border-t border-line/70">
          <button type="button" onClick={onEdit} className="flex flex-1 items-center justify-center gap-1.5 py-2.5 text-[13px] font-medium text-ink hover:bg-surface-2"><Pencil className="size-3.5" aria-hidden />{t('common.edit')}</button>
          <button type="button" onClick={onRewrite} className="flex flex-1 items-center justify-center gap-1.5 border-l border-line/70 py-2.5 text-[13px] font-medium text-brand-700 hover:bg-brand-50"><Wand2 className="size-3.5" aria-hidden />{t('scene.rewrite')}</button>
          <button type="button" onClick={onDelete} disabled={!canDelete} className="grid w-11 place-items-center border-l border-line/70 text-muted hover:bg-danger-50 hover:text-danger-600 disabled:opacity-30 disabled:hover:bg-transparent" aria-label={t('scene.deleteAria', { n: index + 1 })}>
            <Trash2 className="size-3.5" aria-hidden />
          </button>
        </div>
      )}
    </motion.li>
  );
}
