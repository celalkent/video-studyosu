import { useCallback, useEffect, useRef, useState } from 'react';
import { AlertTriangle, ArrowLeft, Box, Copy, Download, Film, KeyRound, Languages, MonitorSmartphone, Pencil, Play, Search, ShieldCheck, SlidersHorizontal, Sparkles, Trash2, Wand2, X } from 'lucide-react';
import { api } from '../lib/api';
import { fmtDate } from '../lib/options';
import { toast, useAppStore } from '../store/useAppStore';
import { Button } from '../components/ui/Button';
import { Badge, Callout, Card, CardHeader, Skeleton } from '../components/ui/Card';
import { Field, Input, Segmented, Slider, Switch } from '../components/ui/Form';
import { ProgressBar } from '../components/ui/Feedback';
import { ConfirmDialog, Modal } from '../components/ui/Modal';
import { PageHeader, SectionHeader } from '../components/layout/PageHeader';
import { cn } from '../lib/cn';
import { t, useT, useLang, fmtPercent, fmtSec } from '../i18n';
import { StockKeyForm } from '../features/settings/StockSettings';
import { LANG_LABEL, Narration, SourcePicker, VoicePicker, ofSource, useJob } from './InkPage';

// Gerçekçi Video: konu → senaryo (Claude) → gerçek çekimler, kendi ürettiğimiz sahneler ve istenirse 3B sahneler → anlatım, müzik, altyazı.
const SOURCES = ['stok', 'karisik', 'uretim'], TONES = ['dogal', 'sicak', 'soguk', 'siyahbeyaz', 'eski'], PLAIN = { renk: 'dogal', yakin: 1, x: 0.5, y: 0.5, hiz: 1 };
const FORMATS = ['dikey', 'yatay'], IDEAS = ['kahve', 'istanbul', 'uyku', 'okyanus', 'ekmek', 'bulut'];
const fileUrl = (v, kind, f, extra = '') => `/api/real/${v.id}/${kind}?f=${f}&v=${encodeURIComponent(v.updated_at)}${extra}`;
const small = (u) => /pexels\.com/.test(u) ? `${u.split('?')[0]}?auto=compress&cs=tinysrgb&w=360` : u;

export function RealPage({ id }) {
  return id ? <Detail id={id} /> : <Overview />;
}

function Progress({ job, onCancel }) {
  useT();
  const open = ['plan', 'translate'].includes(job.status), min = job.kalan == null ? null : Math.max(1, Math.ceil(job.kalan / 60));
  return (
    <div className="space-y-4" aria-busy="true">
      <div aria-live="polite">
        <p className="font-semibold">{job.adimlar > 1 && !['plan', 'sahne', 'klip'].includes(job.status) ? `${job.adim}/${job.adimlar} · ` : ''}{t(`real.stage.${job.status}`)}{job.sahne ? ` · ${t('witness.sceneOf', { n: job.sahne, total: job.sahneler })}` : ''}{open ? '' : ` · ${fmtPercent(job.progress)}`}</p>
        <p className="mt-0.5 text-[13px] text-muted">{job.konu}{min ? ` · ${t('real.left', { n: min })}` : ''}</p>
      </div>
      <ProgressBar value={open ? null : job.progress} label={t('real.progress')} />
      <div className="flex items-center justify-between gap-3">
        <p className="text-[12px] text-muted">{t(`real.stageHint.${job.status}`)} {t('ink.canLeave')}</p>
        <Button variant="secondary" size="sm" icon={X} onClick={onCancel}>{t('progress.cancel')}</Button>
      </div>
    </div>
  );
}

function KeyCard({ admin, onReady }) {
  useT();
  return (
    <Card className="mb-6 p-5 sm:p-6">
      <h2 className="flex items-center gap-2 font-semibold"><KeyRound className="size-5 text-brand-600" aria-hidden />{t('real.key.title')}</h2>
      <p className="mt-1 max-w-2xl text-[13px] text-muted">{admin ? t('real.key.about') : t('real.key.askAdmin')}</p>
      {admin && <div className="mt-4"><StockKeyForm onSaved={onReady} /></div>}
    </Card>
  );
}

function Overview() {
  useT();
  const navigate = useAppStore((s) => s.navigate);
  const [data, setData] = useState(null);
  const [loadError, setLoadError] = useState('');
  const [del, setDel] = useState(null);
  const load = useCallback(() => api('/api/real').then(setData).catch((e) => setLoadError(e.message)), []);
  useEffect(() => { load(); }, [load]);
  const done = useCallback((id) => navigate(`/real/${id}`), [navigate]);
  const { job, error, start, cancel } = useJob(done, 'real');
  const remove = async () => {
    try { await api(`/api/real/${del.id}`, { method: 'DELETE' }); toast(t('real.deleted')); setDel(null); load(); } catch (e) { toast(e.message, { kind: 'error' }); }
  };
  const drop = async (id) => { try { await api(`/api/real/yarim/${id}`, { method: 'DELETE' }); } catch (e) { toast(e.message, { kind: 'error' }); } load(); };
  const problem = error || loadError;
  return (
    <div>
      <PageHeader title={t('nav.real')} description={t('real.description')} />
      {problem && <Callout tone="danger" icon={AlertTriangle} className="mb-6">{problem}</Callout>}
      {data && !data.hazir && <KeyCard admin={data.yonetici} onReady={load} />}
      <Card className="p-5 sm:p-6">{job ? <Progress job={job} onCancel={async () => { await cancel(); load(); }} /> : <Creator data={data} onStart={(body) => start('/api/real', body)} />}</Card>
      {!job && data?.yarim?.length > 0 && (
        <section className="mt-10">
          <SectionHeader title={t('real.half')} />
          <p className="mb-3 text-[13px] text-muted">{t('real.halfText')}</p>
          <ul className="space-y-3">
            {data.yarim.map((v) => (
              <li key={v.id}>
                <Card className="flex flex-wrap items-center justify-between gap-3 p-4">
                  <span className="min-w-0 text-[14px] font-semibold">{v.baslik}<span className="block text-[12px] font-normal text-muted">{fmtDate(v.created_at)}</span></span>
                  <span className="flex gap-2">
                    <Button size="sm" icon={Play} onClick={() => start(`/api/real/yarim/${v.id}`, {})}>{t('real.resume')}</Button>
                    <Button size="sm" variant="ghost" icon={Trash2} aria-label={t('ink.deleteAria', { name: v.baslik })} onClick={() => drop(v.id)} />
                  </span>
                </Card>
              </li>
            ))}
          </ul>
        </section>
      )}
      <section className="mt-10">
        <SectionHeader title={t('real.library')} />
        {!data ? !loadError && <Skeleton className="h-56 rounded-2xl" /> : !data.videos.length ? <p className="text-sm text-muted">{t('real.empty')}</p> : (
          <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {data.videos.map((v) => {
              const f = v.formatlar.includes('yatay') ? 'yatay' : 'dikey';
              return (
                <li key={v.id}>
                  <Card className="flex h-full flex-col overflow-hidden">
                    <button type="button" onClick={() => navigate(`/real/${v.id}`)} className="block w-full text-left">
                      <img src={fileUrl(v, 'poster', f)} alt="" loading="lazy" className="aspect-video w-full bg-surface-2 object-cover" />
                      <span className="block px-4 pt-3 text-[14px] leading-snug font-semibold">{v.baslik}</span>
                    </button>
                    <div className="mt-auto flex items-center justify-between gap-2 px-4 pt-2 pb-3">
                      <span className="text-[12px] text-muted">{v.dil.toUpperCase()} · {fmtSec(v.sure)} · {v.formatlar.map((x) => t(`brand.format.${x}`)).join(' + ')}<span className="block">{fmtDate(v.created_at)}</span></span>
                      <Button size="sm" variant="ghost" icon={Trash2} aria-label={t('ink.deleteAria', { name: v.baslik })} onClick={() => setDel(v)} />
                    </div>
                  </Card>
                </li>
              );
            })}
          </ul>
        )}
      </section>
      <ConfirmDialog open={!!del} title={t('real.deleteTitle')} confirmLabel={t('common.delete')} onClose={() => setDel(null)} onConfirm={remove}>{t('real.deleteText', { name: del?.baslik })}</ConfirmDialog>
    </div>
  );
}

function Creator({ data, onStart }) {
  useT();
  const uiLang = useLang((s) => s.lang), voices = data?.voices, seconds = data?.seconds || [30, 45, 60, 90];
  const [v, setV] = useState({ konu: '', not: '', sure: 45, dil: 'ikisi', format: 'dikey', muzik: true, anlatim: true, ortam: false, altyazi: true, uc: false, goruntu: 'stok', kaynak: 'edge', sesler: { edge: { tr: 'ahmet', en: 'andrew' }, elevenlabs: {} } });
  const set = (patch) => setV((x) => ({ ...x, ...patch }));
  const pick = (l) => v.sesler[v.kaynak][l] || (voices && ofSource(voices[l], v.kaynak)[0]?.id);
  const made = data?.uretim, own = v.goruntu !== 'stok', count = v.goruntu === 'uretim' ? (made?.enAz[v.sure] || 0) + 1 : made?.sinir[v.sure] || 0, wait = Math.ceil((count * (made?.saniye || 0) * (v.format === 'ikisi' ? 2 : 1)) / 60);
  const ok = v.konu.trim().length > 2 && (!!data?.hazir || v.goruntu === 'uretim'), langs = v.dil === 'ikisi' ? (uiLang === 'en' ? ['en', 'tr'] : ['tr', 'en']) : [v.dil], n = data?.ucSinir?.[v.sure] || 2, min = n * 12 * (v.format === 'ikisi' ? 2 : 1);
  return (
    <form className="space-y-6" onSubmit={(e) => { e.preventDefault(); if (ok) onStart({ konu: v.konu.trim(), not: v.not.trim(), sure: v.sure, dil: v.dil, format: v.format, muzik: v.muzik, anlatim: v.anlatim, ortam: v.ortam, altyazi: v.altyazi, uc: v.uc, goruntu: v.goruntu, sesler: Object.fromEntries(langs.map((l) => [l, pick(l)])) }); }}>
      <Field id="real-topic" label={t('ink.topic')} hint={t('real.topicHint')}><Input id="real-topic" maxLength={300} value={v.konu} placeholder={t('real.topicPlaceholder')} onChange={(e) => set({ konu: e.target.value })} /></Field>
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-[13px] text-muted">{t('ink.ideas')}</span>
        {IDEAS.map((k) => <Button key={k} type="button" size="sm" variant="secondary" onClick={() => set({ konu: t(`real.idea.${k}`) })}>{t(`real.idea.${k}`)}</Button>)}
      </div>
      <Field id="real-note" label={t('real.note')}><Input id="real-note" maxLength={400} value={v.not} placeholder={t('real.notePlaceholder')} onChange={(e) => set({ not: e.target.value })} /></Field>
      <div className="flex flex-wrap gap-x-8 gap-y-4">
        <div className="space-y-2"><p className="text-[13px] font-medium">{t('ink.duration')}</p><Segmented label={t('ink.duration')} value={v.sure} onChange={(sure) => set({ sure })} options={seconds.map((s) => ({ value: s, label: fmtSec(s) }))} /></div>
        <div className="space-y-2"><p className="text-[13px] font-medium">{t('brand.formatTitle')}</p><Segmented label={t('brand.formatTitle')} value={v.format} onChange={(format) => set({ format })} options={[...FORMATS, 'ikisi'].map((k) => ({ value: k, label: t(`brand.format.${k}`) }))} /></div>
        <div className="space-y-2"><p className="text-[13px] font-medium">{t('ink.language')}</p><Segmented label={t('ink.language')} value={v.dil} onChange={(dil) => set({ dil })} options={[{ value: 'ikisi', label: t('ink.both') }, { value: 'tr', label: 'Türkçe' }, { value: 'en', label: 'English' }]} /></div>
      </div>
      <div className="space-y-2">
        <p className="text-[13px] font-medium">{t('real.source')}</p>
        <Segmented label={t('real.source')} value={v.goruntu} onChange={(goruntu) => set({ goruntu })} options={SOURCES.filter((k) => k === 'stok' || made?.hazir).map((k) => ({ value: k, label: t(`real.sourceOf.${k}`) }))} />
        <p className="max-w-2xl text-[12px] text-muted">{t(`real.sourceHint.${v.goruntu}`, { n: count })}{own ? ` ${t('real.sourceTime', { min: wait })}` : ''}{made && !made.hazir ? ` ${t('real.sourceOff')}` : ''}</p>
      </div>
      <Narration value={v.anlatim} onChange={(anlatim) => set({ anlatim, ortam: !anlatim })}>
      <SourcePicker value={v.kaynak} onChange={(kaynak) => set({ kaynak })} />
      {voices && langs.map((l) => (
        <div key={l} className="space-y-2">
          <p className="text-[13px] font-medium">{t('ink.voiceOf', { lang: LANG_LABEL[l] })}</p>
          <VoicePicker lang={l} voices={ofSource(voices[l], v.kaynak)} value={pick(l)} onChange={(id) => set({ sesler: { ...v.sesler, [v.kaynak]: { ...v.sesler[v.kaynak], [l]: id } } })} />
        </div>
      ))}
      </Narration>
      <div className="grid gap-4 sm:grid-cols-2">
        <Switch checked={v.muzik} onChange={(muzik) => set({ muzik })} label={t('ink.music')} description={t('ink.musicDesc')} />
        <Switch checked={v.altyazi} onChange={(altyazi) => set({ altyazi })} label={t('brand.captions')} description={t('brand.captionsDesc')} />
        <Switch checked={v.ortam} onChange={(ortam) => set({ ortam })} label={t('real.ambient')} description={t('real.ambientDesc')} />
        <Switch checked={v.uc} disabled={!data?.uc?.hazir} onChange={(uc) => set({ uc })} label={t('real.three')} description={data && !data.uc.hazir ? t('real.threeOff') : `${t('real.threeDesc', { n, min })}${data?.ucArsiv ? '' : ` ${t('real.threeMore')}`}`} />
      </div>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <p className="flex max-w-xl items-start gap-2 text-[12px] text-muted"><ShieldCheck className="mt-0.5 size-4 shrink-0 text-brand-600" aria-hidden />{t(own ? 'real.rightsOwn' : 'real.rights')}</p>
        <Button type="submit" size="lg" icon={Wand2} disabled={!ok}>{t('ink.create')}</Button>
      </div>
    </form>
  );
}

// Sahnenin rengi, kadrajı ve hızı
function EditPanel({ value, index, onChange }) {
  useT();
  const v = { ...PLAIN, ...value }, set = (patch) => onChange({ ...v, ...patch }), pct = (x) => fmtPercent(Math.round(x * 100));
  return (
    <div className="space-y-4 rounded-xl border border-line bg-surface-2/60 p-3">
      <div className="space-y-2"><p className="text-[12px] font-medium">{t('real.edit.tone')}</p><div className="flex flex-wrap gap-1.5">{TONES.map((k) => <Button key={k} type="button" size="sm" aria-pressed={v.renk === k} variant={v.renk === k ? 'soft' : 'secondary'} onClick={() => set({ renk: k })}>{t(`real.edit.tones.${k}`)}</Button>)}</div></div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Slider id={`zoom-${index}`} label={t('real.edit.zoom')} min={1} max={1.6} step={0.05} value={v.yakin} format={pct} onChange={(yakin) => set({ yakin })} />
        <Slider id={`speed-${index}`} label={t('real.edit.speed')} min={0.4} max={1} step={0.05} value={v.hiz} format={pct} onChange={(hiz) => set({ hiz })} />
        {v.yakin > 1 && <Slider id={`focus-x-${index}`} label={t('real.edit.x')} min={0} max={1} step={0.05} value={v.x} format={pct} onChange={(x) => set({ x })} />}
        {v.yakin > 1 && <Slider id={`focus-y-${index}`} label={t('real.edit.y')} min={0} max={1} step={0.05} value={v.y} format={pct} onChange={(y) => set({ y })} />}
      </div>
    </div>
  );
}

// Bir sahnenin görüntüsünü değiştirme: hazır adaylar, yeni arama ya da kendi üretimimiz
function ClipDialog({ id, scene, index, format, value, canMake, onPick, onMake, onClose }) {
  useT();
  const [q, setQ] = useState(scene.arama), [list, setList] = useState(scene.adaylar[format] || []), [busy, setBusy] = useState(false), [error, setError] = useState(''), [wish, setWish] = useState('');
  const made = scene.uret?.[format];
  const first = useRef(!list.length);
  const search = useCallback(async (text) => { setBusy(true); setError(''); try { const r = await api(`/api/real/${id}/search`, { body: { sahne: index, format, arama: text } }); setList(r.adaylar); } catch (e) { setError(e.message); } finally { setBusy(false); } }, [id, index, format]);
  useEffect(() => { if (first.current) { first.current = false; search(scene.arama); } }, [search, scene.arama]);
  return (
    <Modal open onClose={onClose} title={t('real.pickTitle', { n: index + 1 })} description={scene.tarif} className="sm:max-w-3xl">
      {canMake && (
        <section className="mb-5 space-y-3 rounded-xl border border-line p-3">
          <p className="flex items-center gap-2 text-[13px] font-medium"><Sparkles className="size-4 text-brand-600" aria-hidden />{t('real.make.title')}</p>
          {made?.uyari && <p className="text-[12px] text-muted">{t('real.make.warn', { text: made.uyari })}</p>}
          <Field id="own-wish" label={t('real.make.wish')}><Input id="own-wish" maxLength={400} value={wish} placeholder={t('real.make.placeholder')} onChange={(e) => setWish(e.target.value)} /></Field>
          <div className="flex flex-wrap gap-2">
            {made?.var && value && <Button size="sm" icon={Sparkles} onClick={() => onPick(null)}>{t('real.make.use')}</Button>}
            <Button size="sm" variant="secondary" icon={Wand2} onClick={() => onMake(wish.trim())}>{t(made?.var ? 'real.make.again' : 'real.make.first')}</Button>
          </div>
        </section>
      )}
      <form className="mb-4 flex items-end gap-2" onSubmit={(e) => { e.preventDefault(); search(q); }}>
        <div className="flex-1"><Field id="clip-q" label={t('real.searchLabel')} error={error}><Input id="clip-q" maxLength={60} value={q} onChange={(e) => setQ(e.target.value)} /></Field></div>
        <Button type="submit" variant="secondary" icon={Search} disabled={busy || q.trim().length < 3}>{t('real.search')}</Button>
      </form>
      {scene.uc && <Button className="mb-4" size="sm" variant={value ? 'secondary' : 'soft'} icon={Box} onClick={() => onPick(null)}>{t('real.useThree', { name: scene.uc.ad })}</Button>}
      {busy ? <Skeleton className="h-56 rounded-2xl" /> : !list.length ? <p className="text-sm text-muted">{t('real.noClips')}</p> : (
        <ul className={cn('grid grid-cols-2 gap-3', format === 'dikey' ? 'sm:grid-cols-4' : 'sm:grid-cols-3')}>
          {list.map((c) => (
            <li key={c.id}>
              <button type="button" aria-pressed={value?.id === c.id} onClick={() => onPick(c)} className={cn('block w-full overflow-hidden rounded-xl border-2 text-left', value?.id === c.id ? 'border-brand-500' : 'border-transparent hover:border-line-strong')}>
                <img src={small(c.kapak)} alt={c.ad} loading="lazy" referrerPolicy="no-referrer" className={cn('w-full bg-surface-2 object-cover', format === 'dikey' ? 'aspect-[9/16]' : 'aspect-video')} />
                <span className="block truncate px-2 py-1.5 text-[12px] text-muted">{fmtSec(c.sure)} · {c.kisi} · {c.kaynak}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </Modal>
  );
}

function Detail({ id }) {
  useT();
  const navigate = useAppStore((s) => s.navigate);
  const [v, setV] = useState(null), [draft, setDraft] = useState(null), [format, setFormat] = useState(''), [loadError, setLoadError] = useState(''), [picking, setPicking] = useState(null), [editing, setEditing] = useState(null);
  const load = useCallback(() => api(`/api/real/${id}`).then((x) => { setV(x); setFormat((f) => (x.formatlar.includes(f) ? f : x.formatlar[0])); setDraft({ muzik: x.muzik, anlatim: x.anlatim, ortam: x.ortam, altyazi: x.altyazi, ses: x.ses, cekimler: x.cekimler.map(({ metin, yazi, oynama }) => ({ metin, yazi, oynama })), klip: {}, yenile: {} }); }).catch((e) => setLoadError(e.message)), [id]);
  useEffect(() => { load(); }, [load]);
  const done = useCallback((made) => (made === id ? load() : navigate(`/real/${made}`)), [id, load, navigate]);
  const { job, error, start, cancel } = useJob(done, 'real'), closePick = useCallback(() => setPicking(null), []);

  const back = <Button variant="ghost" icon={ArrowLeft} onClick={() => navigate('/real')}>{t('nav.real')}</Button>;
  if (loadError) return <div><PageHeader title={t('nav.real')} action={back} /><Callout tone="danger" icon={AlertTriangle}>{loadError}</Callout></div>;
  if (!v) return <div className="space-y-5"><Skeleton className="h-16 rounded-2xl" /><Skeleton className="h-96 rounded-2xl" /></div>;
  const source = v.voices.find((x) => x.id === draft.ses)?.kaynak || 'edge', missing = FORMATS.find((f) => !v.formatlar.includes(f));
  const edit = (i, patch) => setDraft((d) => ({ ...d, cekimler: d.cekimler.map((c, k) => (k === i ? { ...c, ...patch } : c)) }));
  const clipOf = (i, f) => (`${i}-${f}` in draft.klip ? draft.klip[`${i}-${f}`] : v.cekimler[i].klip[f] || null);
  const pickClip = (c) => { setDraft((d) => { const yenile = { ...d.yenile }; delete yenile[picking]; return { ...d, yenile, klip: { ...d.klip, [`${picking}-${format}`]: c } }; }); setPicking(null); };
  const makeOwn = (istek) => { setDraft((d) => ({ ...d, yenile: { ...d.yenile, [picking]: istek }, klip: Object.fromEntries(Object.entries(d.klip).filter(([k]) => !k.startsWith(`${picking}-`))) })); setPicking(null); };
  const copy = async () => { try { await navigator.clipboard.writeText(v.aciklama); toast(t('ink.copied')); } catch (e) { toast(e.message, { kind: 'error' }); } };
  const submit = (e) => {
    e.preventDefault(); const { klip, yenile, ...rest } = draft;
    start(`/api/real/${v.id}/render`, { ...rest, yenile: Object.entries(yenile).map(([sahne, istek]) => ({ sahne: Number(sahne), istek })), secim: Object.entries(klip).map(([k, c]) => { const [sahne, f] = k.split('-'); return { sahne: Number(sahne), format: f, klip: c ? c.id : null }; }) });
  };
  return (
    <div>
      <PageHeader title={v.baslik} description={v.konu} action={back} />
      {error && <Callout tone="danger" icon={AlertTriangle} className="mb-4">{error}</Callout>}
      <Callout tone="warn" icon={AlertTriangle} className="mb-6">{t('real.factCheck')}</Callout>
      <div className={cn('grid items-start gap-6', format === 'yatay' ? 'xl:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]' : 'lg:grid-cols-[320px_minmax(0,1fr)]')}>
        <div className="space-y-4 lg:sticky lg:top-4">
          {v.formatlar.length > 1 && <Segmented label={t('brand.formatTitle')} value={format} onChange={setFormat} options={v.formatlar.map((k) => ({ value: k, label: t(`brand.format.${k}`) }))} />}
          <video key={`${v.updated_at}${format}`} src={fileUrl(v, 'video', format)} poster={fileUrl(v, 'poster', format)} controls playsInline className={cn('w-full rounded-2xl bg-black', format === 'yatay' ? 'aspect-video' : 'aspect-[9/16]')} />
          <div className="flex items-center justify-between gap-3">
            <Badge tone="brand" icon={Film}>{t(`brand.format.${format}`)} · {fmtSec(v.sure)}</Badge>
            <a href={fileUrl(v, 'video', format, '&download=1')} download className="inline-flex items-center gap-2 rounded-xl bg-brand-600 px-4 py-2 text-sm font-medium text-white hover:bg-brand-700"><Download className="size-4" aria-hidden />{t('ink.download')}</a>
          </div>
          {missing && <Button variant="secondary" className="w-full" icon={MonitorSmartphone} disabled={!!job} onClick={() => start(`/api/real/${v.id}/format`, { format: missing })}>{t(`brand.make.${missing}`)}</Button>}
          {v.diger.map((x) => <Button key={x.id} variant="secondary" className="w-full" icon={Languages} onClick={() => navigate(`/real/${x.id}`)}>{t('ink.openLang', { lang: LANG_LABEL[x.dil] })}</Button>)}
          {!v.diger.length && <Button variant="secondary" className="w-full" icon={Languages} disabled={!!job} onClick={() => start(`/api/real/${v.id}/translate`, {})}>{t(v.dil === 'tr' ? 'ink.makeEn' : 'ink.makeTr')}</Button>}
          {v.aciklama && (
            <Card className="p-4">
              <div className="flex items-center justify-between gap-2"><h2 className="text-[14px] font-semibold">{t('ink.descriptionTitle')}</h2><Button size="sm" variant="ghost" icon={Copy} onClick={copy}>{t('ink.copy')}</Button></div>
              <p className="mt-1 text-[13px] whitespace-pre-line text-muted">{v.aciklama}</p>
            </Card>
          )}
        </div>
        <Card className="pb-5">
          <CardHeader icon={Pencil} title={t('brand.scenes')} description={t('real.scenesDesc')} />
          {job ? <div className="p-5"><Progress job={job} onCancel={cancel} /></div> : (
            <form className="mt-3 px-5" onSubmit={submit}>
              <div className="mb-4"><Narration value={draft.anlatim} onChange={(anlatim) => setDraft((d) => ({ ...d, anlatim, ortam: !anlatim }))}>
              <div className="mb-4"><SourcePicker value={source} onChange={(k) => setDraft((d) => ({ ...d, ses: ofSource(v.voices, k).some((x) => x.id === v.ses) ? v.ses : ofSource(v.voices, k)[0].id }))} /></div>
              <div className="mb-4 space-y-2"><p className="text-[13px] font-medium">{t('ink.voiceOf', { lang: LANG_LABEL[v.dil] })}</p><VoicePicker lang={v.dil} voices={ofSource(v.voices, source)} value={draft.ses} onChange={(ses) => setDraft((d) => ({ ...d, ses }))} /></div>
              </Narration></div>
              <ol className="divide-y divide-line/70">
                {draft.cekimler.map((c, i) => {
                  const again = i in draft.yenile, k = again ? null : clipOf(i, format), made = v.cekimler[i].uret?.[format]?.var;
                  return (
                    <li key={i} className="flex gap-3 py-3">
                      <button type="button" aria-label={t('real.changeClip', { n: i + 1 })} title={t('real.changeClip', { n: i + 1 })} onClick={() => setPicking(i)} className={cn('relative w-24 shrink-0 self-start overflow-hidden rounded-lg bg-forest-950 text-white', format === 'dikey' ? 'aspect-[4/5]' : 'aspect-video')}>
                        {k ? <img src={small(k.kapak)} alt="" loading="lazy" referrerPolicy="no-referrer" className="size-full object-cover" /> : made && !again ? <img src={`/api/real/${v.id}/scene/${i}?f=${format}&v=${encodeURIComponent(v.updated_at)}`} alt="" loading="lazy" className="size-full object-cover" /> : <span className="grid size-full place-items-center">{again || v.cekimler[i].uret ? <Sparkles className="size-6" aria-hidden /> : <Box className="size-6" aria-hidden />}</span>}
                        <span className="absolute inset-x-0 bottom-0 bg-black/65 py-0.5 text-center text-[11px]">{t('real.change')}</span>
                      </button>
                      <div className="min-w-0 flex-1 space-y-1.5">
                        <Input aria-label={t('brand.titleOf', { n: i + 1 })} maxLength={v.sinir.yazi} value={c.yazi} placeholder={t('real.noText')} onChange={(e) => edit(i, { yazi: e.target.value })} className="font-semibold" />
                        <Input aria-label={t('ink.line', { n: i + 1 })} maxLength={v.sinir.metin} value={c.metin} onChange={(e) => edit(i, { metin: e.target.value })} />
                        <div className="flex flex-wrap items-center gap-2">
                          <Button type="button" size="sm" variant={c.oynama ? 'soft' : 'ghost'} icon={SlidersHorizontal} aria-expanded={editing === i} onClick={() => setEditing(editing === i ? null : i)}>{t('real.edit.open')}</Button>
                          {again ? <Badge tone="brand" icon={Sparkles}>{t('real.make.queued')}</Badge> : !k && made && <Badge icon={Sparkles}>{t('real.make.badge')}</Badge>}
                        </div>
                        {editing === i && <EditPanel index={i} value={c.oynama} onChange={(oynama) => edit(i, { oynama })} />}
                      </div>
                    </li>
                  );
                })}
              </ol>
              <div className="mt-4 flex flex-wrap items-center justify-between gap-4">
                <div className="flex flex-wrap gap-6">
                  <Switch checked={draft.muzik} onChange={(muzik) => setDraft((d) => ({ ...d, muzik }))} label={t('ink.music')} />
                  <Switch checked={draft.altyazi} onChange={(altyazi) => setDraft((d) => ({ ...d, altyazi }))} label={t('brand.captions')} />
                  <Switch checked={draft.ortam} onChange={(ortam) => setDraft((d) => ({ ...d, ortam }))} label={t('real.ambient')} />
                </div>
                <Button type="submit" icon={Wand2}>{t('ink.rerender')}</Button>
              </div>
            </form>
          )}
        </Card>
      </div>
      {picking !== null && <ClipDialog key={`${picking}-${format}`} id={v.id} scene={v.cekimler[picking]} index={picking} format={format} value={clipOf(picking, format)} canMake={v.uretim} onMake={makeOwn} onPick={pickClip} onClose={closePick} />}
    </div>
  );
}
