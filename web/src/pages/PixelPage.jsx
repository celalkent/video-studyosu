import { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, ArrowLeft, Copy, Download, Grid3x3, Languages, Lightbulb, Pencil, Trash2, Wand2, X } from 'lucide-react';
import { api } from '../lib/api';
import { fmtDate } from '../lib/options';
import { toast, useAppStore } from '../store/useAppStore';
import { Button } from '../components/ui/Button';
import { Badge, Callout, Card, CardHeader, Skeleton } from '../components/ui/Card';
import { Field, Input, OptionGroup, Segmented, Switch } from '../components/ui/Form';
import { ProgressBar } from '../components/ui/Feedback';
import { ConfirmDialog } from '../components/ui/Modal';
import { PageHeader, SectionHeader } from '../components/layout/PageHeader';
import { cn } from '../lib/cn';
import { t, useT, useLang, fmtPercent, fmtSec } from '../i18n';

// Piksel Stüdyo: konu → sahne planı (Claude) → piksel çizim + üretilmiş müzik. Bir videonun yazıları düzeltilip yeniden çizilebilir.
const WORLDS = ['anatomi', 'geometri', 'tarih', 'uzay'];
const RUNNING = ['plan', 'translate', 'render'];
const LANG_LABEL = { tr: 'Türkçe', en: 'English' };
const videoUrl = (v, extra = '') => `/api/pixel/${v.id}/video?v=${encodeURIComponent(v.updated_at)}${extra}`;

export function PixelPage({ id }) {
  return id ? <Detail id={id} /> : <Overview />;
}

// Süren işi izler; sayfa yenilense de iş kaldığı yerden görünür
function useJob(onDone) {
  const [job, setJob] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    api('/api/pixel/job').then(({ job: j }) => { if (j && RUNNING.includes(j.status)) setJob(j); }).catch(() => {});
  }, []);
  const active = !!job;
  useEffect(() => {
    if (!active) return undefined;
    let alive = true;
    const timer = setInterval(async () => {
      try {
        const { job: j } = await api('/api/pixel/job');
        if (!alive) return;
        if (!j) { setJob(null); setError(t('pixel.lost')); return; }
        if (RUNNING.includes(j.status)) { setJob(j); return; }
        setJob(null);
        if (j.status === 'error') setError(j.error);
        if (j.status === 'done') { toast(t('pixel.ready'), { kind: 'success' }); onDone(j.videoId); }
      } catch { /* geçici bağlantı sorunu: sonraki turda yeniden denenir */ }
    }, 1500);
    return () => { alive = false; clearInterval(timer); };
  }, [active, onDone]);
  const start = async (url, body) => {
    setError('');
    try { setJob((await api(url, { body })).job); } catch (e) { setError(e.message); }
  };
  const cancel = async () => {
    try { await api('/api/pixel/job/cancel', { body: {} }); } catch { /* bitmiş olabilir */ }
    setJob(null);
    toast(t('pixel.cancelled'));
  };
  return { job, error, start, cancel };
}

function Progress({ job, onCancel }) {
  useT();
  const plan = job.status !== 'render';
  return (
    <div className="space-y-4" aria-busy="true">
      <div aria-live="polite">
        <p className="font-semibold">{job.adimlar > 1 ? `${job.adim}/${job.adimlar} · ` : ''}{t(`pixel.stage.${job.status}`)}{plan ? '' : ` · ${fmtPercent(job.progress)}`}</p>
        <p className="mt-0.5 text-[13px] text-muted">{job.konu}</p>
      </div>
      <ProgressBar value={plan ? null : job.progress} label={t('pixel.progress')} />
      <div className="flex items-center justify-between gap-3">
        <p className="text-[12px] text-muted">{t(`pixel.${job.status}Hint`)} {t('pixel.canLeave')}</p>
        <Button variant="secondary" size="sm" icon={X} onClick={onCancel}>{t('progress.cancel')}</Button>
      </div>
    </div>
  );
}

function Overview() {
  useT();
  const navigate = useAppStore((s) => s.navigate);
  const [data, setData] = useState(null);
  const [loadError, setLoadError] = useState('');
  const [del, setDel] = useState(null);
  const load = useCallback(() => api('/api/pixel').then(setData).catch((e) => setLoadError(e.message)), []);
  useEffect(() => { load(); }, [load]);
  const done = useCallback((id) => navigate(`/pixel/${id}`), [navigate]);
  const { job, error, start, cancel } = useJob(done);
  const remove = async () => {
    try { await api(`/api/pixel/${del.id}`, { method: 'DELETE' }); toast(t('pixel.deleted')); setDel(null); load(); } catch (e) { toast(e.message, { kind: 'error' }); }
  };
  const problem = error || loadError;
  return (
    <div>
      <PageHeader title={t('nav.pixel')} description={t('pixel.description')} />
      {problem && <Callout tone="danger" icon={AlertTriangle} className="mb-6">{problem}</Callout>}
      <Card className="p-5 sm:p-6">{job ? <Progress job={job} onCancel={cancel} /> : <Creator seconds={data?.seconds || [30, 45, 60]} onStart={(body) => start('/api/pixel', body)} />}</Card>
      <section className="mt-10">
        <SectionHeader title={t('pixel.library')} />
        {!data ? !loadError && <Skeleton className="h-56 rounded-2xl" /> : !data.videos.length ? <p className="text-sm text-muted">{t('pixel.empty')}</p> : (
          <ul className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
            {data.videos.map((v) => (
              <li key={v.id}>
                <Card className="flex h-full flex-col overflow-hidden">
                  <button type="button" onClick={() => navigate(`/pixel/${v.id}`)} className="block w-full text-left">
                    <img src={`/api/pixel/${v.id}/poster?v=${encodeURIComponent(v.updated_at)}`} alt="" loading="lazy" className="aspect-[9/16] w-full bg-surface-2 object-cover [image-rendering:pixelated]" />
                    <span className="block px-3 pt-3 text-[14px] leading-snug font-semibold">{v.baslik || v.konu}</span>
                  </button>
                  <div className="mt-auto flex items-center justify-between gap-2 px-3 pt-2 pb-3">
                    <span className="text-[12px] text-muted">{t(`pixel.worlds.${v.dunya}`)} · {v.dil.toUpperCase()} · {fmtSec(v.sure)}<span className="block">{fmtDate(v.created_at)}</span></span>
                    <Button size="sm" variant="ghost" icon={Trash2} aria-label={t('pixel.deleteAria', { name: v.baslik || v.konu })} onClick={() => setDel(v)} />
                  </div>
                </Card>
              </li>
            ))}
          </ul>
        )}
      </section>
      <ConfirmDialog open={!!del} title={t('pixel.deleteTitle')} confirmLabel={t('common.delete')} onClose={() => setDel(null)} onConfirm={remove}>{t('pixel.deleteText', { name: del?.baslik || del?.konu })}</ConfirmDialog>
    </div>
  );
}

function Creator({ seconds, onStart }) {
  useT();
  const uiLang = useLang((s) => s.lang);
  const [v, setV] = useState({ dunya: 'anatomi', konu: '', sure: 30, dil: uiLang, muzik: true });
  const set = (patch) => setV((x) => ({ ...x, ...patch }));
  const ideas = (v.dunya === 'anatomi' ? [0, 1, 2, 3, 4] : [0, 1, 2]).map((i) => t(`pixel.idea.${v.dunya}.${i}`));
  const ok = v.konu.trim().length >= 3;
  return (
    <form className="space-y-6" onSubmit={(e) => { e.preventDefault(); if (ok) onStart({ ...v, konu: v.konu.trim() }); }}>
      <div className="space-y-2">
        <p className="text-[13px] font-medium">{t('pixel.world')}</p>
        <OptionGroup
          label={t('pixel.world')}
          value={v.dunya}
          onChange={(dunya) => set({ dunya })}
          columns="grid-cols-2 lg:grid-cols-4"
          options={WORLDS.map((w) => ({ value: w }))}
          renderOption={(o) => (
            <>
              <img src={`/pixel/${o.value}.png`} alt="" className="aspect-[4/3] w-full object-cover [image-rendering:pixelated]" />
              <span className="block p-3"><span className="block font-semibold">{t(`pixel.worlds.${o.value}`)}</span><span className="mt-0.5 block min-h-[3.4rem] lg:min-h-9 text-[12px] text-muted">{t(`pixel.worldDesc.${o.value}`)}</span></span>
            </>
          )}
        />
      </div>
      <Field id="px-topic" label={t('pixel.topic')}><Input id="px-topic" maxLength={300} value={v.konu} placeholder={t('pixel.topicPlaceholder', { x: ideas[0] })} onChange={(e) => set({ konu: e.target.value })} /></Field>
      <div>
        <p className="mb-2 flex items-center gap-1.5 text-[13px] font-medium"><Lightbulb className="size-4 text-brand-600" aria-hidden />{t('pixel.ideas')}</p>
        <ul className="flex flex-wrap gap-2">
          {ideas.map((x) => (
            <li key={x}><button type="button" aria-pressed={v.konu === x} onClick={() => set({ konu: x })} className={cn('rounded-xl border px-3 py-1.5 text-left text-[13px] transition-colors', v.konu === x ? 'border-brand-500 bg-brand-50' : 'border-line hover:border-line-strong hover:bg-surface-2')}>{x}</button></li>
          ))}
        </ul>
      </div>
      <div className="flex flex-wrap gap-x-8 gap-y-4">
        <div className="space-y-2"><p className="text-[13px] font-medium">{t('pixel.duration')}</p><Segmented label={t('pixel.duration')} value={v.sure} onChange={(sure) => set({ sure })} options={seconds.map((s) => ({ value: s, label: fmtSec(s) }))} /></div>
        <div className="space-y-2"><p className="text-[13px] font-medium">{t('pixel.language')}</p><Segmented label={t('pixel.language')} value={v.dil} onChange={(dil) => set({ dil })} options={[{ value: 'tr', label: 'Türkçe' }, { value: 'en', label: 'English' }, { value: 'ikisi', label: t('pixel.both') }]} /></div>
      </div>
      <Switch checked={v.muzik} onChange={(muzik) => set({ muzik })} label={t('pixel.music')} description={t('pixel.musicDesc')} />
      <div className="flex justify-end"><Button type="submit" size="lg" icon={Wand2} disabled={!ok}>{t('pixel.create')}</Button></div>
    </form>
  );
}

function Detail({ id }) {
  useT();
  const navigate = useAppStore((s) => s.navigate);
  const [v, setV] = useState(null);
  const [draft, setDraft] = useState(null);
  const [loadError, setLoadError] = useState('');
  const load = useCallback(() => api(`/api/pixel/${id}`).then((x) => { setV(x); setDraft({ muzik: x.muzik, sahneler: x.sahneler.map((s) => ({ baslik: s.baslik.replace(/\n/g, ' '), etiket: s.etiket })) }); }).catch((e) => setLoadError(e.message)), [id]);
  useEffect(() => { load(); }, [load]);
  const done = useCallback((made) => (made === id ? load() : navigate(`/pixel/${made}`)), [id, load, navigate]);
  const { job, error, start, cancel } = useJob(done);

  const back = <Button variant="ghost" icon={ArrowLeft} onClick={() => navigate('/pixel')}>{t('pixel.back')}</Button>;
  if (loadError) return <div><PageHeader title={t('nav.pixel')} action={back} /><Callout tone="danger" icon={AlertTriangle}>{loadError}</Callout></div>;
  if (!v) return <div className="space-y-5"><Skeleton className="h-16 rounded-2xl" /><Skeleton className="h-96 rounded-2xl" /></div>;
  const edit = (i, patch) => setDraft((d) => ({ ...d, sahneler: d.sahneler.map((s, k) => (k === i ? { ...s, ...patch } : s)) }));
  const copy = async () => { try { await navigator.clipboard.writeText(v.aciklama); toast(t('pixel.copied')); } catch (e) { toast(e.message, { kind: 'error' }); } };
  return (
    <div>
      <PageHeader title={v.baslik || v.konu} description={v.konu} action={back} />
      {error && <Callout tone="danger" icon={AlertTriangle} className="mb-4">{error}</Callout>}
      <Callout tone="warn" icon={AlertTriangle} className="mb-6">{t('pixel.factCheck')}{v.note && <span className="mt-1 block">{v.note}</span>}</Callout>
      <div className="grid items-start gap-6 lg:grid-cols-[320px_minmax(0,1fr)]">
        <div className="space-y-4 lg:sticky lg:top-4">
          <video key={v.updated_at} src={videoUrl(v)} poster={`/api/pixel/${v.id}/poster?v=${encodeURIComponent(v.updated_at)}`} controls loop playsInline className="aspect-[9/16] w-full rounded-2xl bg-black" />
          <div className="flex items-center justify-between gap-3">
            <Badge tone="brand" icon={Grid3x3}>{t(`pixel.worlds.${v.dunya}`)} · {fmtSec(v.sure)}</Badge>
            <a href={videoUrl(v, '&download=1')} download className="inline-flex items-center gap-2 rounded-xl bg-brand-600 px-4 py-2 text-sm font-medium text-white hover:bg-brand-700"><Download className="size-4" aria-hidden />{t('pixel.download')}</a>
          </div>
          {v.diger.map((x) => <Button key={x.id} variant="secondary" className="w-full" icon={Languages} onClick={() => navigate(`/pixel/${x.id}`)}>{t('pixel.openLang', { lang: LANG_LABEL[x.dil] })}</Button>)}
          {!v.diger.length && <Button variant="secondary" className="w-full" icon={Languages} disabled={!!job} onClick={() => start(`/api/pixel/${v.id}/translate`, {})}>{t(v.dil === 'tr' ? 'pixel.makeEn' : 'pixel.makeTr')}</Button>}
          {v.aciklama && (
            <Card className="p-4">
              <div className="flex items-center justify-between gap-2"><h2 className="text-[14px] font-semibold">{t('pixel.descriptionTitle')}</h2><Button size="sm" variant="ghost" icon={Copy} onClick={copy}>{t('pixel.copy')}</Button></div>
              <p className="mt-1 text-[13px] whitespace-pre-line text-muted">{v.aciklama}</p>
            </Card>
          )}
        </div>
        <Card className="pb-5">
          <CardHeader icon={Pencil} title={t('pixel.scenes')} description={t('pixel.scenesDesc')} />
          {job ? <div className="p-5"><Progress job={job} onCancel={cancel} /></div> : (
            <form className="mt-3 px-5" onSubmit={(e) => { e.preventDefault(); start(`/api/pixel/${v.id}/render`, draft); }}>
              <ol className="divide-y divide-line/70">
                {draft.sahneler.map((s, i) => (
                  <li key={i} className="grid gap-2 py-3 sm:grid-cols-[3.5rem_minmax(0,1fr)_minmax(0,1.4fr)_minmax(0,1.4fr)] sm:items-center">
                    <span className="text-[13px] text-muted tabular-nums">{fmtSec(v.sahneler[i].saniye)}</span>
                    <Input aria-label={t('pixel.headline', { n: i + 1 })} maxLength={29} value={s.baslik} onChange={(e) => edit(i, { baslik: e.target.value })} />
                    <Input aria-label={t('pixel.line1', { n: i + 1 })} maxLength={26} value={s.etiket[0]} onChange={(e) => edit(i, { etiket: [e.target.value, s.etiket[1]] })} />
                    <Input aria-label={t('pixel.line2', { n: i + 1 })} maxLength={28} value={s.etiket[1]} onChange={(e) => edit(i, { etiket: [s.etiket[0], e.target.value] })} />
                  </li>
                ))}
              </ol>
              <div className="mt-4 flex flex-wrap items-center justify-between gap-4">
                <Switch checked={draft.muzik} onChange={(muzik) => setDraft((d) => ({ ...d, muzik }))} label={t('pixel.music')} />
                <Button type="submit" icon={Wand2}>{t('pixel.rerender')}</Button>
              </div>
            </form>
          )}
        </Card>
      </div>
    </div>
  );
}
