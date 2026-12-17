import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Wand2, Check, X, Users, Mountain, Palette } from 'lucide-react';
import { api } from '../../lib/api';
import { MOTIONS, POSES, CHARACTER_NAMES, BACKGROUND_NAMES } from '../../lib/options';
import { Modal } from '../../components/ui/Modal';
import { Button } from '../../components/ui/Button';
import { Field, Textarea, Input, Counter, Segmented } from '../../components/ui/Form';
import { Callout } from '../../components/ui/Card';
import { useT } from '../../i18n';

const words = (text) => text.trim().split(/\s+/).filter(Boolean).length;

// Drawer for one scene: narration, note and visual directions (camera motion, character pose).
// "Yeniden oluştur" asks the AI for a new narration for this scene only; the user accepts or rejects it.
export function SceneEditor({ open, scene, index, scenes, projectId, audience, plan, autoRewrite, onClose, onSave }) {
  const t = useT();
  const [state, setDraft] = useState(scene);
  // Until the effect below copies a newly opened scene into state, show that scene (never a stale or null draft)
  const draft = state && scene && state.uid === scene.uid ? state : scene;
  const [hint, setHint] = useState('');
  const [suggestion, setSuggestion] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open || !scene) return;
    setDraft(scene);
    setSuggestion(null);
    setError('');
    setHint('');
    if (autoRewrite) rewrite(scene);
  }, [open, scene?.uid]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!scene) return null;
  const n = words(draft.text);
  const max = Math.round(draft.seconds * 3);
  const kid = audience === 'Çocuk';

  async function rewrite(base = draft) {
    setBusy(true);
    setError('');
    try {
      const list = scenes.map((s) => (s.uid === base.uid ? { ...s, text: base.text } : s));
      const r = await api(`/api/videos/${projectId}/scenes/${index}/suggest`, { body: { hint, scenes: list.map((s) => ({ text: s.text, seconds: s.seconds })) } });
      setSuggestion(r);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  const valid = n >= 4 && /[.!?…]["')]?$/.test(draft.text.trim());
  return (
    <Modal
      open={open}
      onClose={onClose}
      side="right"
      title={t('scene.nth', { n: index + 1 })}
      description={t('sceneEditor.description')}
      footer={(
        <>
          <Button variant="ghost" onClick={onClose}>{t('common.cancel')}</Button>
          <Button icon={Check} disabled={!valid} onClick={() => onSave({ ...draft, text: draft.text.trim().replace(/\s+/g, ' '), note: (draft.note || '').trim() })}>{t('sceneEditor.update')}</Button>
        </>
      )}
    >
      <div className="space-y-6">
        <Field id="scene-text" label={t('sceneEditor.text')} hint={t('sceneEditor.textHint', { a: Math.round(draft.seconds * 2), b: max })}
          error={draft.text.trim() && !valid ? t('sceneEditor.textError') : null}
          counter={<Counter value={n} max={max} />}>
          <Textarea id="scene-text" rows={5} maxLength={400} value={draft.text} onChange={(e) => setDraft({ ...draft, text: e.target.value })} data-autofocus />
        </Field>

        <div className="rounded-2xl border border-brand-200 bg-brand-50/60 p-4">
          <div className="flex items-center gap-2 text-sm font-semibold text-brand-800"><Wand2 className="size-4" aria-hidden />{t('sceneEditor.rewriteTitle')}</div>
          <p className="mt-0.5 text-[12px] text-brand-800/80">{t('sceneEditor.rewriteNote')}</p>
          <div className="mt-3 flex flex-col gap-2 sm:flex-row">
            <label htmlFor="rewrite-hint" className="sr-only">{t('sceneEditor.hintLabel')}</label>
            <Input id="rewrite-hint" maxLength={300} value={hint} onChange={(e) => setHint(e.target.value)} placeholder={t('sceneEditor.hintPlaceholder')} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); rewrite(); } }} />
            <Button variant="soft" icon={Wand2} loading={busy} onClick={() => rewrite()}>{t('sceneEditor.suggest')}</Button>
          </div>
          {error && <Callout tone="danger" className="mt-3">{error}</Callout>}
          <AnimatePresence>
            {suggestion && (
              <motion.div initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="mt-3 rounded-xl border border-brand-300 bg-surface p-3" aria-live="polite">
                <p className="text-[12px] font-medium text-muted">{t('sceneEditor.suggestion')}</p>
                <p className="mt-1 text-sm leading-relaxed text-ink">{suggestion.text}</p>
                {suggestion.note && !kid && <p className="mt-1 text-[12px] text-brand-700">{t('sceneEditor.noteLabel', { note: suggestion.note })}</p>}
                <div className="mt-3 flex gap-2">
                  <Button size="sm" icon={Check} onClick={() => { setDraft({ ...draft, text: suggestion.text, note: kid ? draft.note : suggestion.note || draft.note }); setSuggestion(null); }}>{t('templates.use')}</Button>
                  <Button size="sm" variant="ghost" icon={X} onClick={() => setSuggestion(null)}>{t('common.cancel')}</Button>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        <Field id="scene-note" label={t('sceneEditor.note')} hint={kid ? t('sceneEditor.noteKids') : t('sceneEditor.noteHint')}>
          <Input id="scene-note" maxLength={80} disabled={kid} value={draft.note || ''} onChange={(e) => setDraft({ ...draft, note: e.target.value })} />
        </Field>

        <fieldset className="space-y-4">
          <legend className="text-sm font-semibold text-ink">{t('sceneEditor.visual')}</legend>
          <div>
            <p className="mb-2 text-[12px] text-muted">{t('sceneEditor.camera')}</p>
            <Segmented size="sm" label={t('sceneEditor.camera')} value={draft.motion} onChange={(motion) => setDraft({ ...draft, motion })} options={MOTIONS} className="flex-wrap" />
          </div>
          <div>
            <p className="mb-2 text-[12px] text-muted">{t('sceneEditor.pose')}</p>
            <Segmented size="sm" label={t('sceneEditor.pose')} value={draft.pose} onChange={(pose) => setDraft({ ...draft, pose })} options={POSES} />
          </div>
          {plan && (
            <div className="space-y-2 rounded-xl bg-surface-2 p-3 text-[12px] text-muted">
              <p className="font-medium text-ink">{t('sceneEditor.plan')}</p>
              <p className="flex items-center gap-2"><Users className="size-3.5" aria-hidden />{t('sceneEditor.characters')} {(plan.characters || []).map((c) => CHARACTER_NAMES[c] || c).join(', ') || '—'}</p>
              <p className="flex items-center gap-2"><Mountain className="size-3.5" aria-hidden />{t('sceneEditor.background')} {BACKGROUND_NAMES[plan.background] || plan.background || '—'}</p>
              <p className="flex items-center gap-2"><Palette className="size-3.5" aria-hidden />{t('sceneEditor.colors')}
                {(plan.palette || []).map((c) => <span key={c} className="inline-block size-4 rounded ring-1 ring-black/10" style={{ background: c }} title={c} />)}
              </p>
              <p>{t('sceneEditor.planNote')}</p>
            </div>
          )}
        </fieldset>
      </div>
    </Modal>
  );
}
