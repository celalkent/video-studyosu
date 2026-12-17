import { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { DndContext, DragOverlay, KeyboardSensor, PointerSensor, TouchSensor, closestCenter, useSensor, useSensors } from '@dnd-kit/core';
import { SortableContext, arrayMove, rectSortingStrategy, sortableKeyboardCoordinates } from '@dnd-kit/sortable';
import { Plus, Undo2, Clapperboard, LayoutGrid } from 'lucide-react';
import { SceneCard } from './SceneCard';
import { SceneEditor } from './SceneEditor';
import { thumbUrl } from './Timeline';
import { Button } from '../../components/ui/Button';
import { ConfirmDialog } from '../../components/ui/Modal';
import { t, useT } from '../../i18n';

let uidSeq = 0;
const toItems = (scenes) => scenes.map((s, i) => ({ uid: `s${++uidSeq}`, origIndex: i, text: s.text, note: s.note || '', motion: s.motion || 'static', pose: s.pose || 'talk', hand_pose: s.hand_pose, seconds: s.seconds, sfx: s.sfx, location: s.location }));
const key = (s) => JSON.stringify([s.text.trim(), (s.note || '').trim(), s.motion, s.pose]);

const label = (x) => x.data.current?.label || t('storyboard.scene');
const announcements = {
  onDragStart: ({ active }) => t('storyboard.picked', { scene: label(active) }),
  onDragOver: ({ active, over }) => (over ? t('storyboard.over', { scene: label(active), target: over.data.current?.label || t('storyboard.aScene') }) : ''),
  onDragEnd: ({ active, over }) => (over ? t('storyboard.dropped', { scene: label(active) }) : t('storyboard.dragCancelled')),
  onDragCancel: () => t('storyboard.dragCancelled'),
};

// Editable storyboard of the selected version. Saving sends the scene list to POST /storyboard, which
// produces a new version (only changed scenes are re-narrated). The version itself is never edited in place.
export function StoryboardEditor({ version, project, onSubmit, busy, readOnly, onPreview }) {
  useT();
  const [items, setItems] = useState(() => toItems(version.script.scenes));
  const [editing, setEditing] = useState(null); // { uid, rewrite }
  const [activeId, setActiveId] = useState(null);
  const [confirmDelete, setConfirmDelete] = useState(null);

  useEffect(() => { setItems(toItems(version.script.scenes)); }, [version.projectId, version.version]); // eslint-disable-line react-hooks/exhaustive-deps

  const original = version.script.scenes;
  const fit = version.design?.format === 'yatay' ? 'cover' : 'contain';
  const editedSet = useMemo(() => new Set(items.filter((s) => s.origIndex == null || key(s) !== key({ ...original[s.origIndex], note: original[s.origIndex].note || '' })).map((s) => s.uid)), [items, original]);
  const orderChanged = items.some((s, i) => s.origIndex !== i) || items.length !== original.length;
  const changes = editedSet.size + (orderChanged && !editedSet.size ? 1 : 0);
  const dirty = editedSet.size > 0 || orderChanged;

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 180, tolerance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  const editIndex = editing ? items.findIndex((s) => s.uid === editing.uid) : -1;
  const active = activeId ? items.find((s) => s.uid === activeId) : null;

  const addScene = () => {
    const s = { uid: `s${++uidSeq}`, origIndex: null, text: '', note: '', motion: 'static', pose: 'talk', seconds: 5 };
    setItems([...items, s]);
    setEditing({ uid: s.uid });
  };
  const save = (scene) => {
    setItems(items.map((s) => (s.uid === scene.uid ? scene : s)));
    setEditing(null);
  };
  const closeEditor = () => {
    // A new scene left empty is removed again
    const s = items.find((x) => x.uid === editing?.uid);
    if (s && s.origIndex == null && !s.text.trim()) setItems(items.filter((x) => x.uid !== s.uid));
    setEditing(null);
  };

  return (
    <section aria-labelledby="sb-title">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 id="sb-title" className="flex items-center gap-2 text-lg font-semibold"><LayoutGrid className="size-5 text-brand-600" aria-hidden />{t('workspace.storyboard')}</h2>
          <p className="text-[13px] text-muted">{readOnly ? t('storyboard.readOnly', { v: version.version }) : t('storyboard.help')}</p>
        </div>
        {!readOnly && <Button variant="secondary" size="sm" icon={Plus} onClick={addScene} disabled={items.length >= 15}>{t('storyboard.add')}</Button>}
      </div>

      <DndContext
        sensors={sensors}
        collisionDetection={closestCenter}
        accessibility={{ announcements, screenReaderInstructions: { draggable: t('storyboard.instructions') } }}
        onDragStart={(e) => setActiveId(e.active.id)}
        onDragCancel={() => setActiveId(null)}
        onDragEnd={({ active: a, over }) => {
          setActiveId(null);
          if (!over || a.id === over.id) return;
          const from = items.findIndex((s) => s.uid === a.id);
          const to = items.findIndex((s) => s.uid === over.id);
          setItems(arrayMove(items, from, to));
        }}
      >
        <SortableContext items={items.map((s) => s.uid)} strategy={rectSortingStrategy} disabled={readOnly}>
          <ul className="grid gap-4 sm:grid-cols-2 2xl:grid-cols-3">
            {items.map((s, i) => (
              <SceneCard
                key={s.uid}
                scene={s}
                index={i}
                thumb={s.origIndex != null ? thumbUrl(version, s.origIndex) : null}
                fit={fit}
                edited={editedSet.has(s.uid)}
                canDelete={!readOnly && items.length > 1}
                onEdit={() => (readOnly ? null : setEditing({ uid: s.uid }))}
                onRewrite={() => (readOnly ? null : setEditing({ uid: s.uid, rewrite: true }))}
                onDelete={() => setConfirmDelete(s)}
                onPreview={onPreview ? () => onPreview(s.origIndex) : null}
              />
            ))}
          </ul>
        </SortableContext>
        <DragOverlay dropAnimation={{ duration: 180 }}>
          {active ? <ul><SceneCard overlay fit={fit} scene={active} index={items.indexOf(active)} thumb={active.origIndex != null ? thumbUrl(version, active.origIndex) : null} edited={editedSet.has(active.uid)} /></ul> : null}
        </DragOverlay>
      </DndContext>

      <AnimatePresence>
        {dirty && !readOnly && (
          <motion.div initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 24 }}
            className="sticky bottom-4 z-20 mt-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-forest-900 px-5 py-3.5 text-white shadow-lift">
            <div className="text-sm">
              <strong>{editedSet.size ? t('versions.scenesChanged', { n: editedSet.size }) : t('storyboard.orderChanged')}</strong>
              {editedSet.size > 0 && orderChanged && <span className="text-side-muted"> · {t('storyboard.orderToo')}</span>}
              <span className="block text-[12px] text-side-muted">{t('storyboard.saveNote')}</span>
            </div>
            <div className="flex gap-2">
              <Button variant="ghost" size="sm" icon={Undo2} className="text-white hover:bg-white/10" onClick={() => setItems(toItems(original))}>{t('storyboard.undo')}</Button>
              <Button size="sm" icon={Clapperboard} loading={busy} className="bg-brand-400 text-forest-950 hover:bg-brand-200"
                onClick={() => onSubmit(items.map(({ text, note, motion, pose, hand_pose, seconds, sfx, location }) => ({ text, note, motion, pose, hand_pose, seconds, sfx, location })))}>
                {t('storyboard.createVersion')}
              </Button>
            </div>
            <span className="sr-only" aria-live="polite">{t('storyboard.changes', { n: changes })}</span>
          </motion.div>
        )}
      </AnimatePresence>

      <SceneEditor
        open={!!editing}
        scene={editIndex >= 0 ? items[editIndex] : null}
        index={editIndex}
        scenes={items}
        projectId={version.projectId}
        audience={project.audience}
        plan={version.script.plan}
        autoRewrite={editing?.rewrite}
        onClose={closeEditor}
        onSave={save}
      />
      <ConfirmDialog
        open={!!confirmDelete}
        title={t('storyboard.deleteTitle')}
        confirmLabel={t('storyboard.deleteConfirm')}
        onClose={() => setConfirmDelete(null)}
        onConfirm={() => { setItems(items.filter((s) => s.uid !== confirmDelete.uid)); setConfirmDelete(null); }}
      >
        {t('storyboard.deleteText', { text: confirmDelete?.text.slice(0, 120) })}
      </ConfirmDialog>
    </section>
  );
}
