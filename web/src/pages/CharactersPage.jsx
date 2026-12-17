import { useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { Users, Plus, Trash2, ImagePlus, AlertTriangle, Crop, X, ShieldCheck, MessageCircle } from 'lucide-react';
import { api, uploadFile } from '../lib/api';
import { toast } from '../store/useAppStore';
import { PageHeader } from '../components/layout/PageHeader';
import { Button } from '../components/ui/Button';
import { Badge, Callout, Skeleton } from '../components/ui/Card';
import { EmptyState, ProgressBar } from '../components/ui/Feedback';
import { Field, Input, Textarea, Slider, Counter } from '../components/ui/Form';
import { Modal, ConfirmDialog } from '../components/ui/Modal';
import { cn } from '../lib/cn';
import { useT, fmtDate } from '../i18n';

// Mankenler: çizilmiş/üretilmiş karakterlerin kütüphanesi. Karakterler videolarda (Görsel stil adımı) seçilir.
// Yüz tanıma ya da otomatik arka plan silme yok: onay kutusu ve kullanıcının kırpması var.
const ACCEPT = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp' };
const MAX_MB = 10;
const MAX_POSES = 4;
// Saydam alanlar dama deseninde görünür
export const CHECKER = { backgroundColor: '#f3f5f4', backgroundImage: 'linear-gradient(45deg,#e2e7e5 25%,transparent 25%,transparent 75%,#e2e7e5 75%),linear-gradient(45deg,#e2e7e5 25%,transparent 25%,transparent 75%,#e2e7e5 75%)', backgroundSize: '16px 16px', backgroundPosition: '0 0,8px 8px' };

export function CharactersPage() {
  const t = useT();
  const [list, setList] = useState(null);
  const [suggestions, setSuggestions] = useState([]);
  const [adding, setAdding] = useState(false);
  const [removing, setRemoving] = useState(null);
  const [busy, setBusy] = useState(false);

  const load = () => api('/api/characters').then((r) => { setList(r.characters); setSuggestions(r.tagSuggestions || []); }).catch((e) => { setList([]); toast(e.message, { kind: 'error' }); });
  useEffect(() => { load(); }, []);

  const remove = async () => {
    setBusy(true);
    try {
      await api(`/api/characters/${removing.id}`, { method: 'DELETE' });
      toast(t('characters.deleted', { name: removing.name }), { kind: 'success' });
      setRemoving(null);
      load();
    } catch (e) {
      toast(e.message, { kind: 'error' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <PageHeader title={t('nav.characters')} description={t('characters.description')} action={<Button icon={Plus} onClick={() => setAdding(true)}>{t('characters.add')}</Button>} />

      {list === null ? (
        <div className="grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-4">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="aspect-[3/4]" />)}</div>
      ) : !list.length ? (
        <EmptyState icon={Users} title={t('characters.empty')} action={<Button icon={Plus} onClick={() => setAdding(true)}>{t('characters.add')}</Button>}>{t('characters.emptyText')}</EmptyState>
      ) : (
        <ul className="grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-4">
          {list.map((c, i) => (
            <motion.li key={c.id} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: Math.min(i, 12) * 0.03 }} className="overflow-hidden rounded-2xl border border-line bg-surface shadow-soft">
              <div className="relative aspect-[3/4]" style={CHECKER}>
                <img src={c.previewUrl} alt={t('characters.previewAlt', { name: c.name })} loading="lazy" className="h-full w-full object-contain p-3" />
                <div className="absolute bottom-3 left-3 flex flex-wrap gap-1.5">
                  <Badge tone="dark">{t('characters.poseCount', { n: c.poseCount })}</Badge>
                  {c.poses && c.poses.some((p) => p.talk) && <Badge tone="dark" icon={MessageCircle}>{t('characters.mouthBadge')}</Badge>}
                </div>
              </div>
              <div className="space-y-2 p-4">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="truncate font-semibold text-ink">{c.name}</div>
                    <div className="text-[12px] text-muted">{fmtDate(c.created_at)}</div>
                  </div>
                  <button type="button" onClick={() => setRemoving(c)} className="grid size-8 shrink-0 place-items-center rounded-lg text-muted hover:bg-danger-50 hover:text-danger-600" aria-label={t('characters.deleteAria', { name: c.name })}><Trash2 className="size-4" aria-hidden /></button>
                </div>
                {c.description && <p className="line-clamp-2 text-[12px] text-muted">{c.description}</p>}
                {c.tags.length > 0 && <div className="flex flex-wrap gap-1">{c.tags.map((tag) => <Badge key={tag}>{tag}</Badge>)}</div>}
              </div>
            </motion.li>
          ))}
        </ul>
      )}

      <AddCharacterModal open={adding} onClose={() => setAdding(false)} suggestions={suggestions} onSaved={(c) => { setAdding(false); toast(t('characters.saved', { name: c.name }), { kind: 'success' }); load(); }} />
      <ConfirmDialog open={!!removing} title={t('characters.deleteTitle', { name: removing?.name || '' })} confirmLabel={t('characters.delete')} busy={busy} onConfirm={remove} onClose={() => setRemoving(null)}>
        {t('characters.deleteText')}
      </ConfirmDialog>
    </div>
  );
}

// Görselin boyutunu tarayıcıda okur (yükleme öncesi hızlı ön kontrol; asıl denetim sunucuda)
function readSize(url) {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve({ width: img.naturalWidth, height: img.naturalHeight });
    img.onerror = () => resolve(null);
    img.src = url;
  });
}

const emptyCrop = { left: 0, right: 0, top: 0, bottom: 0 };
const cropPx = (p) => {
  const c = p.crop;
  if (!c || (!c.left && !c.right && !c.top && !c.bottom)) return null;
  const x = Math.round((p.width * c.left) / 100);
  const y = Math.round((p.height * c.top) / 100);
  return { x, y, w: Math.round(p.width * (1 - (c.left + c.right) / 100)), h: Math.round(p.height * (1 - (c.top + c.bottom) / 100)) };
};

function AddCharacterModal({ open, onClose, onSaved, suggestions }) {
  const t = useT();
  const [name, setName] = useState('');
  const [tags, setTags] = useState([]);
  const [tagText, setTagText] = useState('');
  const [description, setDescription] = useState('');
  const [consent, setConsent] = useState(false);
  const [poses, setPoses] = useState([]); // { key, url, file, name, status: uploading|ready|error, pct, uploadId, width, height, transparent, error, crop, cropOpen }
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);
  const fileRef = useRef(null);
  const aborts = useRef(new Map());

  useEffect(() => {
    if (open) return undefined;
    // kapanınca formu temizle, bekleyen yüklemeleri durdur
    for (const a of aborts.current.values()) a();
    aborts.current.clear();
    setPoses((ps) => { ps.forEach((p) => URL.revokeObjectURL(p.url)); return []; });
    setName(''); setTags([]); setTagText(''); setDescription(''); setConsent(false); setError(null);
    return undefined;
  }, [open]);

  const patch = (key, v) => setPoses((ps) => ps.map((p) => (p.key === key ? { ...p, ...v } : p)));
  const addFiles = async (files) => {
    setError(null);
    const room = MAX_POSES - poses.length;
    for (const file of [...files].slice(0, room)) {
      const key = `${Date.now()}-${Math.random()}`;
      const url = URL.createObjectURL(file);
      const ext = ACCEPT[file.type];
      const base = { key, url, file, name: '', crop: { ...emptyCrop }, cropOpen: false };
      if (!ext) { setPoses((ps) => [...ps, { ...base, status: 'error', error: t('characters.badType') }]); continue; }
      if (file.size > MAX_MB * 1048576) { setPoses((ps) => [...ps, { ...base, status: 'error', error: t('characters.tooBig', { mb: MAX_MB }) }]); continue; }
      setPoses((ps) => [...ps, { ...base, status: 'uploading', pct: 0 }]);
      const size = await readSize(url);
      if (size && Math.min(size.width, size.height) < 512) { patch(key, { status: 'error', error: t('characters.tooSmall', { w: size.width, h: size.height }) }); continue; }
      const up = uploadFile('/api/characters/uploads', file, { 'Content-Type': 'application/octet-stream', 'X-File-Ext': ext, 'X-Consent': 'yes' }, (pct) => patch(key, { pct }));
      aborts.current.set(key, up.abort);
      try {
        const r = await up.promise;
        patch(key, { status: 'ready', uploadId: r.uploadId, width: r.width, height: r.height, transparent: r.transparent, cropOpen: !r.transparent });
      } catch (e) {
        if (!e.aborted) patch(key, { status: 'error', error: e.message });
      } finally {
        aborts.current.delete(key);
      }
    }
  };
  const removePose = (key) => {
    aborts.current.get(key)?.();
    aborts.current.get(`${key}:talk`)?.();
    setPoses((ps) => ps.filter((p) => { if (p.key === key) { URL.revokeObjectURL(p.url); if (p.talk) URL.revokeObjectURL(p.talk.url); } return p.key !== key; }));
  };
  // İsteğe bağlı "ağzı açık" görseli: pozla aynı boyutta olmalı (iki görsel üst üste konur)
  const patchTalk = (key, v) => setPoses((ps) => ps.map((p) => (p.key === key ? { ...p, talk: v && { ...(p.talk || {}), ...v } } : p)));
  const addTalk = async (pose, file) => {
    const key = pose.key;
    if (pose.talk) URL.revokeObjectURL(pose.talk.url);
    const url = URL.createObjectURL(file);
    const ext = ACCEPT[file.type];
    setPoses((ps) => ps.map((p) => (p.key === key ? { ...p, talk: { url, status: 'uploading', pct: 0 } } : p)));
    if (!ext) return patchTalk(key, { status: 'error', error: t('characters.badType') });
    if (file.size > MAX_MB * 1048576) return patchTalk(key, { status: 'error', error: t('characters.tooBig', { mb: MAX_MB }) });
    const size = await readSize(url);
    if (size && (size.width !== pose.width || size.height !== pose.height)) {
      return patchTalk(key, { status: 'error', error: t('characters.talkSize', { w: pose.width, h: pose.height, tw: size.width, th: size.height }) });
    }
    const up = uploadFile('/api/characters/uploads', file, { 'Content-Type': 'application/octet-stream', 'X-File-Ext': ext, 'X-Consent': 'yes' }, (pct) => patchTalk(key, { pct }));
    aborts.current.set(`${key}:talk`, up.abort);
    try {
      const r = await up.promise;
      patchTalk(key, { status: 'ready', uploadId: r.uploadId });
    } catch (e) {
      if (!e.aborted) patchTalk(key, { status: 'error', error: e.message });
    } finally {
      aborts.current.delete(`${key}:talk`);
    }
  };
  const removeTalk = (pose) => {
    aborts.current.get(`${pose.key}:talk`)?.();
    if (pose.talk) URL.revokeObjectURL(pose.talk.url);
    patchTalk(pose.key, null);
  };
  const toggleTag = (tag) => setTags((ts) => (ts.includes(tag) ? ts.filter((x) => x !== tag) : [...ts, tag].slice(0, 8)));
  const addTagText = () => {
    const extra = tagText.split(',').map((x) => x.trim().toLocaleLowerCase('tr')).filter(Boolean);
    setTags((ts) => [...new Set([...ts, ...extra])].slice(0, 8));
    setTagText('');
  };

  const ready = poses.filter((p) => p.status === 'ready');
  const uploading = poses.some((p) => p.status === 'uploading' || (p.talk && p.talk.status === 'uploading'));
  const cropBad = ready.some((p) => { const c = cropPx(p); return c && Math.min(c.w, c.h) < 256; });
  const canSave = consent && name.trim() && ready.length > 0 && !uploading && !cropBad;
  const missing = !consent ? t('characters.needConsent') : !name.trim() ? t('characters.needName') : !ready.length ? t('characters.needPose') : uploading ? t('characters.waitUpload') : cropBad ? t('characters.cropTooSmall') : null;

  const save = async () => {
    if (!canSave) { setError(missing); return; }
    setSaving(true);
    setError(null);
    try {
      const allTags = [...new Set([...tags, ...tagText.split(',').map((x) => x.trim().toLocaleLowerCase('tr')).filter(Boolean)])].slice(0, 8);
      const r = await api('/api/characters', { body: { name: name.trim(), tags: allTags, description: description.trim(), consent: true, poses: ready.map((p, i) => ({ uploadId: p.uploadId, name: p.name.trim() || t('characters.poseDefault', { n: i + 1 }), crop: cropPx(p), ...(p.talk && p.talk.status === 'ready' ? { talkUploadId: p.talk.uploadId } : {}) })) } });
      onSaved(r.character);
    } catch (e) {
      setError(e.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal open={open} onClose={onClose} title={t('characters.add')} description={t('characters.addDescription')} className="max-w-3xl"
      footer={(
        <div className="flex w-full flex-wrap items-center justify-end gap-3">
          {error && <span role="alert" className="mr-auto text-[13px] font-medium text-danger-600">{error}</span>}
          <Button variant="secondary" onClick={onClose}>{t('common.cancel')}</Button>
          <Button onClick={save} loading={saving} disabled={!canSave} title={missing || undefined}>{t('characters.save')}</Button>
        </div>
      )}>
      <div className="space-y-6">
        <label className={cn('flex cursor-pointer gap-3 rounded-xl border p-4', consent ? 'border-brand-300 bg-brand-50' : 'border-warn-300 bg-warn-50')}>
          <input type="checkbox" className="mt-0.5 size-4 accent-brand-600" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
          <span className="text-[13px] leading-relaxed text-ink">
            <strong className="flex items-center gap-1.5"><ShieldCheck className="size-4" aria-hidden />{t('characters.consentTitle')}</strong>
            {t('characters.consent')}
          </span>
        </label>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t('characters.name')} id="char-name" counter={<Counter value={name.length} max={40} />}>
            <Input id="char-name" value={name} maxLength={40} onChange={(e) => setName(e.target.value)} placeholder={t('characters.namePlaceholder')} aria-required="true" />
          </Field>
          <Field label={t('characters.tags')} id="char-tags" hint={t('characters.tagsHint')}>
            <Input id="char-tags" value={tagText} onChange={(e) => setTagText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addTagText(); } }} onBlur={addTagText} placeholder={t('characters.tagsPlaceholder')} />
          </Field>
        </div>
        <div className="-mt-2 flex flex-wrap gap-1.5" role="group" aria-label={t('characters.tags')}>
          {[...new Set([...suggestions, ...tags])].map((tag) => (
            <button key={tag} type="button" aria-pressed={tags.includes(tag)} onClick={() => toggleTag(tag)} className={cn('rounded-full border px-2.5 py-1 text-[12px] font-medium transition-colors', tags.includes(tag) ? 'border-brand-500 bg-brand-100 text-brand-800' : 'border-line bg-surface text-muted hover:border-line-strong')}>{tag}</button>
          ))}
        </div>
        <Field label={t('characters.descriptionLabel')} id="char-desc" counter={<Counter value={description.length} max={300} />}>
          <Textarea id="char-desc" value={description} maxLength={300} onChange={(e) => setDescription(e.target.value)} placeholder={t('characters.descriptionPlaceholder')} className="min-h-16" />
        </Field>

        <div className="space-y-3">
          <div className="flex items-baseline justify-between">
            <span className="text-[13px] font-medium text-ink">{t('characters.poses')}</span>
            <span className="text-[12px] text-muted">{t('characters.posesHint', { n: MAX_POSES, mb: MAX_MB })}</span>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            {poses.map((p, i) => <PoseSlot key={p.key} pose={p} index={i} onRemove={() => removePose(p.key)} onChange={(v) => patch(p.key, v)} onTalk={(f) => addTalk(p, f)} onRemoveTalk={() => removeTalk(p)} />)}
            {poses.length < MAX_POSES && (
              <button type="button" disabled={!consent} onClick={() => fileRef.current?.click()} className="flex min-h-40 flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-line-strong p-4 text-sm text-muted transition-colors hover:border-brand-500 hover:text-brand-700 disabled:cursor-not-allowed disabled:opacity-60">
                <ImagePlus className="size-6" aria-hidden />
                <span className="font-medium">{t('characters.addPose')}</span>
                <span className="text-[12px]">{consent ? t('characters.formats') : t('characters.consentFirst')}</span>
              </button>
            )}
          </div>
          <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp" multiple hidden onChange={(e) => { addFiles(e.target.files); e.target.value = ''; }} />
        </div>
      </div>
    </Modal>
  );
}

function PoseSlot({ pose: p, index, onRemove, onChange, onTalk, onRemoveTalk }) {
  const t = useT();
  const c = p.crop || emptyCrop;
  const px = useMemo(() => (p.width ? cropPx(p) : null), [p]);
  const setCrop = (k, v) => {
    const next = { ...c, [k]: v };
    // karşılıklı kenarlar en az %10 alan bıraksın
    if (next.left + next.right > 90 || next.top + next.bottom > 90) return;
    onChange({ crop: next });
  };
  return (
    <div className="space-y-3 rounded-xl border border-line bg-surface p-3">
      <div className="relative aspect-[4/3] overflow-hidden rounded-lg" style={CHECKER}>
        <img src={p.url} alt="" className="h-full w-full object-contain" />
        {/* kırpma alanının dışı karartılır (önizleme; dosya değişmez) */}
        {px && <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden><CropShade crop={c} width={p.width} height={p.height} /></div>}
        <button type="button" onClick={onRemove} className="absolute top-2 right-2 grid size-7 place-items-center rounded-full bg-forest-900/80 text-white hover:bg-forest-900" aria-label={t('characters.removePose', { n: index + 1 })}><X className="size-4" aria-hidden /></button>
        {p.status === 'uploading' && <div className="absolute inset-x-3 bottom-3"><ProgressBar value={p.pct || 0} label={t('characters.uploading')} /></div>}
      </div>
      {p.status === 'error' && <Callout tone="danger" icon={AlertTriangle}>{p.error}</Callout>}
      {p.status === 'ready' && (
        <>
          <Input value={p.name} maxLength={30} onChange={(e) => onChange({ name: e.target.value })} placeholder={t('characters.poseNamePlaceholder', { n: index + 1 })} aria-label={t('characters.poseName', { n: index + 1 })} />
          <div className="text-[12px] text-muted">{p.width}×{p.height} px{px ? ` · ${t('characters.croppedTo', { w: px.w, h: px.h })}` : ''}</div>
          {!p.transparent && <Callout tone="warn" icon={AlertTriangle}>{t('characters.notTransparent')}</Callout>}
          <button type="button" onClick={() => onChange({ cropOpen: !p.cropOpen })} className="inline-flex items-center gap-1.5 text-[13px] font-medium text-brand-700 hover:underline"><Crop className="size-4" aria-hidden />{p.cropOpen ? t('characters.cropHide') : t('characters.crop')}</button>
          {p.cropOpen && (
            <div className="grid grid-cols-2 gap-x-4 gap-y-2">
              {['left', 'right', 'top', 'bottom'].map((k) => (
                <Slider key={k} id={`crop-${p.key}-${k}`} label={t(`characters.cropSide.${k}`)} value={c[k]} min={0} max={45} step={1} onChange={(v) => setCrop(k, v)} format={(v) => `%${v}`} />
              ))}
              {px && Math.min(px.w, px.h) < 256 && <p role="alert" className="col-span-2 text-[12px] font-medium text-danger-600">{t('characters.cropTooSmall')}</p>}
            </div>
          )}
          <TalkSlot pose={p} index={index} onTalk={onTalk} onRemoveTalk={onRemoveTalk} />
        </>
      )}
    </div>
  );
}

// Ağzı açık hâli (isteğe bağlı): konuşurken poz görseliyle yer değiştirir. Aynı boyut ve aynı kırpma kullanılır.
function TalkSlot({ pose: p, index, onTalk, onRemoveTalk }) {
  const t = useT();
  const input = useRef(null);
  const tk = p.talk;
  return (
    <div className="space-y-2 rounded-lg border border-dashed border-line p-2.5">
      <div className="flex items-start gap-2.5">
        {tk ? (
          <div className="relative size-14 shrink-0 overflow-hidden rounded-md" style={CHECKER}>
            <img src={tk.url} alt="" className="size-full object-contain" />
          </div>
        ) : <MessageCircle className="mt-0.5 size-4 shrink-0 text-brand-600" aria-hidden />}
        <div className="min-w-0 flex-1 text-[12px]">
          <div className="font-medium text-ink">{t('characters.talkTitle')}</div>
          <p className="text-muted">{tk && tk.status === 'ready' ? t('characters.talkReady') : t('characters.talkHint', { w: p.width, h: p.height })}</p>
          {tk && tk.status === 'uploading' && <div className="mt-1.5"><ProgressBar value={tk.pct || 0} label={t('characters.uploading')} /></div>}
          {tk && tk.status === 'error' && <p role="alert" className="mt-1 font-medium text-danger-600">{tk.error}</p>}
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        <input ref={input} type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" tabIndex={-1} aria-hidden onChange={(e) => { const f = e.target.files && e.target.files[0]; e.target.value = ''; if (f) onTalk(f); }} />
        <Button type="button" size="sm" variant="secondary" icon={ImagePlus} onClick={() => input.current?.click()} aria-label={t('characters.talkAdd', { n: index + 1 })}>{tk ? t('characters.talkChange') : t('characters.talkPick')}</Button>
        {tk && <Button type="button" size="sm" variant="ghost" icon={X} onClick={onRemoveTalk}>{t('characters.talkRemove')}</Button>}
      </div>
    </div>
  );
}

// Görsel "object-contain" ile kutuya oturur: karartma, görselin kutudaki gerçek yerine göre çizilir
function CropShade({ crop, width, height }) {
  const box = 4 / 3;
  const ar = width / height;
  const w = ar > box ? 100 : (ar / box) * 100;
  const h = ar > box ? (box / ar) * 100 : 100;
  const left = (100 - w) / 2 + (w * crop.left) / 100;
  const top = (100 - h) / 2 + (h * crop.top) / 100;
  const cw = w * (1 - (crop.left + crop.right) / 100);
  const ch = h * (1 - (crop.top + crop.bottom) / 100);
  return <div className="absolute rounded-sm ring-2 ring-white" style={{ left: `${left}%`, top: `${top}%`, width: `${cw}%`, height: `${ch}%`, boxShadow: '0 0 0 9999px rgb(10 30 26 / 0.55)' }} />;
}
