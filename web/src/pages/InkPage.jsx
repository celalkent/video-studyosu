import { useCallback, useEffect, useRef, useState } from 'react';
import { AlertTriangle, ArrowLeft, Copy, Download, Languages, Lightbulb, Pencil, Play, Square, Trash2, Wand2, X } from 'lucide-react';
import { api } from '../lib/api';
import { fmtDate } from '../lib/options';
import { toast, useAppStore } from '../store/useAppStore';
import { Button } from '../components/ui/Button';
import { Badge, Callout, Card, CardHeader, Skeleton } from '../components/ui/Card';
import { Field, Input, Segmented, Switch } from '../components/ui/Form';
import { ProgressBar } from '../components/ui/Feedback';
import { ConfirmDialog } from '../components/ui/Modal';
import { PageHeader, SectionHeader } from '../components/layout/PageHeader';
import { cn } from '../lib/cn';
import { lookOf } from '../lib/looks';
import { t, useT, useLang, fmtPercent, fmtSec } from '../i18n';

// Mürekkep Stüdyo: konu → senaryo (Claude) → anlatım (ücretsiz ses ya da ElevenLabs) → mürekkep çizgili 3B dünya. Cümleler, ses ve müzik sonradan değiştirilebilir.
// Her tarz kendi sekmesinde açılır (lib/looks.js); sayfa aynıdır, yalnız o tarzın konuları ve videoları görünür.
const kindOf = (v) => (v.gorunum === 'murekkep' ? t(`ink.creatures.${v.yaratik || 'yok'}`) : t(`ink.look.${v.gorunum}`));
const SOURCES = ['edge', 'elevenlabs'];
const RUNNING = ['site', 'sahne', 'klip', 'indir', 'uc', 'plan', 'translate', 'voice', 'render', 'resim', 'secim', 'hareket', 'kontrol', 'ses'];
export const LANG_LABEL = { tr: 'Türkçe', en: 'English' };
const videoUrl = (v, extra = '') => `/api/ink/${v.id}/video?v=${encodeURIComponent(v.updated_at)}${extra}`;

export function InkPage({ page = 'ink', id }) {
  const style = lookOf(page);
  return id ? <Detail id={id} style={style} /> : <Overview style={style} />;
}

// Süren işi izler; sayfa yenilense de iş kaldığı yerden görünür. area: 'ink' ya da 'brand' (BrandPage.jsx)
export function useJob(onDone, area = 'ink') {
  const [job, setJob] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    api(`/api/${area}/job`).then(({ job: j }) => { if (j && RUNNING.includes(j.status)) setJob(j); }).catch(() => {});
  }, [area]);
  const active = !!job;
  useEffect(() => {
    if (!active) return undefined;
    let alive = true;
    const timer = setInterval(async () => {
      try {
        const { job: j } = await api(`/api/${area}/job`);
        if (!alive) return;
        if (!j) { setJob(null); setError(t(`${area}.lost`)); return; }
        if (RUNNING.includes(j.status)) { setJob(j); return; }
        setJob(null);
        if (j.status === 'error') setError(j.error);
        if (j.status === 'done') { toast(t(`${area}.ready`), { kind: 'success' }); onDone(j.videoId); }
      } catch { /* geçici bağlantı sorunu: sonraki turda yeniden denenir */ }
    }, 1500);
    return () => { alive = false; clearInterval(timer); };
  }, [active, onDone, area]);
  const start = async (url, body) => {
    setError('');
    try { setJob((await api(url, { body })).job); } catch (e) { setError(e.message); }
  };
  const cancel = async () => {
    try { await api(`/api/${area}/job/cancel`, { body: {} }); } catch { /* bitmiş olabilir */ }
    setJob(null);
    toast(t(`${area}.cancelled`));
  };
  return { job, error, start, cancel };
}

function Progress({ job, onCancel }) {
  useT();
  const plan = !['voice', 'render'].includes(job.status);
  return (
    <div className="space-y-4" aria-busy="true">
      <div aria-live="polite">
        <p className="font-semibold">{job.adimlar > 1 ? `${job.adim}/${job.adimlar} · ` : ''}{t(`ink.stage.${job.status}`)}{plan ? '' : ` · ${fmtPercent(job.progress)}`}</p>
        <p className="mt-0.5 text-[13px] text-muted">{job.konu}</p>
      </div>
      <ProgressBar value={plan ? null : job.progress} label={t('ink.progress')} />
      <div className="flex items-center justify-between gap-3">
        <p className="text-[12px] text-muted">{t(job.status === 'voice' ? 'ink.voiceHintJob' : `ink.${job.status}Hint`)} {t('ink.canLeave')}</p>
        <Button variant="secondary" size="sm" icon={X} onClick={onCancel}>{t('progress.cancel')}</Button>
      </div>
    </div>
  );
}

function Overview({ style }) {
  useT();
  const navigate = useAppStore((s) => s.navigate);
  const [data, setData] = useState(null);
  const [loadError, setLoadError] = useState('');
  const [del, setDel] = useState(null);
  const load = useCallback(() => api('/api/ink').then(setData).catch((e) => setLoadError(e.message)), []);
  useEffect(() => { load(); }, [load]);
  const done = useCallback((id) => navigate(`/${style.page}/${id}`), [navigate, style]);
  const { job, error, start, cancel } = useJob(done);
  const remove = async () => {
    try { await api(`/api/ink/${del.id}`, { method: 'DELETE' }); toast(t('ink.deleted')); setDel(null); load(); } catch (e) { toast(e.message, { kind: 'error' }); }
  };
  const problem = error || loadError, videos = data?.videos.filter((v) => v.gorunum === style.look) || [];
  return (
    <div>
      <PageHeader title={t(`nav.${style.page}`)} description={t(`ink.lookDesc.${style.look}`)} />
      {problem && <Callout tone="danger" icon={AlertTriangle} className="mb-6">{problem}</Callout>}
      <Card className="p-5 sm:p-6">{job ? <Progress job={job} onCancel={cancel} /> : <Creator style={style} voices={data?.voices} seconds={data?.seconds || [30, 45, 60]} onStart={(body) => start('/api/ink', body)} />}</Card>
      <section className="mt-10">
        <SectionHeader title={t('ink.library', { name: t(`nav.${style.page}`) })} />
        {!data ? !loadError && <Skeleton className="h-56 rounded-2xl" /> : !videos.length ? <p className="text-sm text-muted">{t('ink.empty', { name: t(`nav.${style.page}`) })}</p> : (
          <ul className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
            {videos.map((v) => (
              <li key={v.id}>
                <Card className="flex h-full flex-col overflow-hidden">
                  <button type="button" onClick={() => navigate(`/${style.page}/${v.id}`)} className="block w-full text-left">
                    <img src={`/api/ink/${v.id}/poster?v=${encodeURIComponent(v.updated_at)}`} alt="" loading="lazy" className="aspect-[9/16] w-full bg-surface-2 object-cover" />
                    <span className="block px-3 pt-3 text-[14px] leading-snug font-semibold">{v.baslik || v.konu}</span>
                  </button>
                  <div className="mt-auto flex items-center justify-between gap-2 px-3 pt-2 pb-3">
                    <span className="text-[12px] text-muted">{kindOf(v)} · {v.dil.toUpperCase()} · {fmtSec(v.sure)}<span className="block">{fmtDate(v.created_at)}</span></span>
                    <Button size="sm" variant="ghost" icon={Trash2} aria-label={t('ink.deleteAria', { name: v.baslik || v.konu })} onClick={() => setDel(v)} />
                  </div>
                </Card>
              </li>
            ))}
          </ul>
        )}
      </section>
      <ConfirmDialog open={!!del} title={t('ink.deleteTitle')} confirmLabel={t('common.delete')} onClose={() => setDel(null)} onConfirm={remove}>{t('ink.deleteText', { name: del?.baslik || del?.konu })}</ConfirmDialog>
    </div>
  );
}

// Seslerin kısa örnekleri; aynı anda yalnız biri çalar
export function VoicePicker({ lang, voices, value, onChange }) {
  useT();
  const audio = useRef(null);
  const [playing, setPlaying] = useState('');
  const stop = () => { audio.current?.pause(); audio.current = null; setPlaying(''); };
  useEffect(() => () => audio.current?.pause(), []);
  const toggle = (id) => {
    if (playing === id) { stop(); return; }
    stop();
    const a = new Audio(`/ink/ses/${lang}-${id}.mp3`);
    audio.current = a; setPlaying(id);
    a.onended = () => { if (audio.current === a) setPlaying(''); };
    a.play().catch(() => { if (audio.current === a) { setPlaying(''); toast(t('ink.voiceError'), { kind: 'error' }); } });
  };
  return (
    <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4" role="radiogroup" aria-label={t('ink.voiceOf', { lang: LANG_LABEL[lang] })}>
      {voices.map((x) => (
        <li key={x.id} className={cn('flex items-center gap-2 rounded-xl border p-2 transition-colors', value === x.id ? 'border-brand-500 bg-brand-50' : 'border-line hover:border-line-strong')}>
          <button type="button" aria-label={t(playing === x.id ? 'ink.stopVoice' : 'ink.playVoice', { name: x.ad })} onClick={() => toggle(x.id)} className="grid size-9 shrink-0 place-items-center rounded-lg bg-surface-2 text-brand-600 hover:bg-line">
            {playing === x.id ? <Square className="size-4" aria-hidden /> : <Play className="size-4" aria-hidden />}
          </button>
          <button type="button" role="radio" aria-checked={value === x.id} onClick={() => onChange(x.id)} className="min-w-0 flex-1 py-1 text-left">
            <span className="block text-[14px] font-semibold">{x.ad} <span className="font-normal text-muted">· {t(`ink.gender.${x.cins}`)}</span></span>
            <span className="block text-[12px] text-muted">{t(`ink.voiceDesc.${x.id}`)}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}

// Ses kaynağı: ücretsiz ya da ElevenLabs; ses listesi buna göre değişir
export function SourcePicker({ value, onChange }) {
  useT();
  return (
    <div className="space-y-2">
      <p className="text-[13px] font-medium">{t('ink.source')}</p>
      <Segmented label={t('ink.source')} value={value} onChange={onChange} options={SOURCES.map((k) => ({ value: k, label: t(`ink.sources.${k}`) }))} />
      <p className="text-[12px] text-muted">{t(`ink.sourceHint.${value}`)}</p>
    </div>
  );
}
// Sesli anlatım açık/kapalı; kapalıyken ses seçimi gizlenir
export function Narration({ value, onChange, children }) {
  useT();
  return <div className="space-y-6"><Switch checked={value} onChange={onChange} label={t('ink.narration')} description={value ? t('ink.narrationOn') : t('ink.narrationOff')} />{value && children}</div>;
}
export const ofSource = (voices, kaynak) => voices.filter((x) => x.kaynak === kaynak);

function Creator({ style, seconds, voices, onStart }) {
  useT();
  const uiLang = useLang((s) => s.lang);
  const [v, setV] = useState({ konu: '', sure: 45, dil: 'ikisi', muzik: true, anlatim: true, kaynak: 'edge', sesler: { edge: { tr: 'ahmet', en: 'brian' }, elevenlabs: { tr: 'doga', en: 'liam' } } });
  const set = (patch) => setV((x) => ({ ...x, ...patch }));
  const ok = v.konu.trim().length >= 3;
  const langs = v.dil === 'ikisi' ? (uiLang === 'en' ? ['en', 'tr'] : ['tr', 'en']) : [v.dil];
  return (
    <form className="space-y-6" onSubmit={(e) => { e.preventDefault(); if (ok) onStart({ gorunum: style.look, konu: v.konu.trim(), sure: v.sure, dil: v.dil, muzik: v.muzik, anlatim: v.anlatim, sesler: v.sesler[v.kaynak] }); }}>
      <Field id="ink-topic" label={t('ink.topic')}><Input id="ink-topic" maxLength={300} value={v.konu} placeholder={t('ink.topicPlaceholder', { x: t(`ink.idea.${style.ideas[0]}`) })} onChange={(e) => set({ konu: e.target.value })} /></Field>
      <div>
        <p className="mb-2 flex items-center gap-1.5 text-[13px] font-medium"><Lightbulb className="size-4 text-brand-600" aria-hidden />{t('ink.ideas')}</p>
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">
          {style.ideas.map((k) => {
            const x = t(`ink.idea.${k}`);
            return (
              <li key={k}>
                <button type="button" aria-pressed={v.konu === x} onClick={() => set({ konu: x })} className={cn('flex h-full w-full flex-col overflow-hidden rounded-xl border text-left transition-colors', v.konu === x ? 'border-brand-500 bg-brand-50' : 'border-line hover:border-line-strong')}>
                  <img src={`/ink/${k}.jpg`} alt="" loading="lazy" className="aspect-[4/5] w-full object-cover" />
                  <span className="p-2.5 text-[13px] leading-snug font-medium">{x}</span>
                </button>
              </li>
            );
          })}
        </ul>
        <p className="mt-2 text-[12px] text-muted">{t('ink.ideasHint')}</p>
      </div>
      <div className="flex flex-wrap gap-x-8 gap-y-4">
        <div className="space-y-2"><p className="text-[13px] font-medium">{t('ink.duration')}</p><Segmented label={t('ink.duration')} value={v.sure} onChange={(sure) => set({ sure })} options={seconds.map((s) => ({ value: s, label: fmtSec(s) }))} /></div>
        <div className="space-y-2"><p className="text-[13px] font-medium">{t('ink.language')}</p><Segmented label={t('ink.language')} value={v.dil} onChange={(dil) => set({ dil })} options={[{ value: 'ikisi', label: t('ink.both') }, { value: 'tr', label: 'Türkçe' }, { value: 'en', label: 'English' }]} /></div>
      </div>
      <Narration value={v.anlatim} onChange={(anlatim) => set({ anlatim })}>
      <SourcePicker value={v.kaynak} onChange={(kaynak) => set({ kaynak })} />
      {voices && langs.map((l) => (
        <div key={l} className="space-y-2">
          <p className="text-[13px] font-medium">{t('ink.voiceOf', { lang: LANG_LABEL[l] })}</p>
          <VoicePicker lang={l} voices={ofSource(voices[l], v.kaynak)} value={v.sesler[v.kaynak][l]} onChange={(id) => set({ sesler: { ...v.sesler, [v.kaynak]: { ...v.sesler[v.kaynak], [l]: id } } })} />
        </div>
      ))}
      </Narration>
      <Switch checked={v.muzik} onChange={(muzik) => set({ muzik })} label={t('ink.music')} description={t('ink.musicDesc')} />
      <div className="flex justify-end"><Button type="submit" size="lg" icon={Wand2} disabled={!ok}>{t('ink.create')}</Button></div>
    </form>
  );
}

function Detail({ id, style }) {
  useT();
  const navigate = useAppStore((s) => s.navigate);
  const [v, setV] = useState(null);
  const [draft, setDraft] = useState(null);
  const [loadError, setLoadError] = useState('');
  const load = useCallback(() => api(`/api/ink/${id}`).then((x) => { setV(x); setDraft({ muzik: x.muzik, anlatim: x.anlatim, ses: x.ses, metinler: x.cekimler.map((c) => c.metin) }); }).catch((e) => setLoadError(e.message)), [id]);
  useEffect(() => { load(); }, [load]);
  const done = useCallback((made) => (made === id ? load() : navigate(`/${style.page}/${made}`)), [id, load, navigate, style]);
  const { job, error, start, cancel } = useJob(done);

  const back = <Button variant="ghost" icon={ArrowLeft} onClick={() => navigate(`/${style.page}`)}>{t(`nav.${style.page}`)}</Button>;
  if (loadError) return <div><PageHeader title={t(`nav.${style.page}`)} action={back} /><Callout tone="danger" icon={AlertTriangle}>{loadError}</Callout></div>;
  if (!v) return <div className="space-y-5"><Skeleton className="h-16 rounded-2xl" /><Skeleton className="h-96 rounded-2xl" /></div>;
  const source = v.voices.find((x) => x.id === draft.ses)?.kaynak || 'edge';
  const edit = (i, metin) => setDraft((d) => ({ ...d, metinler: d.metinler.map((m, k) => (k === i ? metin : m)) }));
  const copy = async () => { try { await navigator.clipboard.writeText(v.aciklama); toast(t('ink.copied')); } catch (e) { toast(e.message, { kind: 'error' }); } };
  return (
    <div>
      <PageHeader title={v.baslik || v.konu} description={v.konu} action={back} />
      {error && <Callout tone="danger" icon={AlertTriangle} className="mb-4">{error}</Callout>}
      <Callout tone="warn" icon={AlertTriangle} className="mb-6">{t('ink.factCheck')}{v.note && <span className="mt-1 block">{v.note}</span>}</Callout>
      <div className="grid items-start gap-6 lg:grid-cols-[320px_minmax(0,1fr)]">
        <div className="space-y-4 lg:sticky lg:top-4">
          <video key={v.updated_at} src={videoUrl(v)} poster={`/api/ink/${v.id}/poster?v=${encodeURIComponent(v.updated_at)}`} controls loop playsInline className="aspect-[9/16] w-full rounded-2xl bg-black" />
          <div className="flex items-center justify-between gap-3">
            <Badge tone="brand" icon={style.icon}>{kindOf(v)} · {fmtSec(v.sure)}</Badge>
            <a href={videoUrl(v, '&download=1')} download className="inline-flex items-center gap-2 rounded-xl bg-brand-600 px-4 py-2 text-sm font-medium text-white hover:bg-brand-700"><Download className="size-4" aria-hidden />{t('ink.download')}</a>
          </div>
          {v.diger.map((x) => <Button key={x.id} variant="secondary" className="w-full" icon={Languages} onClick={() => navigate(`/${style.page}/${x.id}`)}>{t('ink.openLang', { lang: LANG_LABEL[x.dil] })}</Button>)}
          {!v.diger.length && <Button variant="secondary" className="w-full" icon={Languages} disabled={!!job} onClick={() => start(`/api/ink/${v.id}/translate`, {})}>{t(v.dil === 'tr' ? 'ink.makeEn' : 'ink.makeTr')}</Button>}
          {v.aciklama && (
            <Card className="p-4">
              <div className="flex items-center justify-between gap-2"><h2 className="text-[14px] font-semibold">{t('ink.descriptionTitle')}</h2><Button size="sm" variant="ghost" icon={Copy} onClick={copy}>{t('ink.copy')}</Button></div>
              <p className="mt-1 text-[13px] whitespace-pre-line text-muted">{v.aciklama}</p>
            </Card>
          )}
        </div>
        <Card className="pb-5">
          <CardHeader icon={Pencil} title={t('ink.scenes')} description={t('ink.scenesDesc')} />
          {job ? <div className="p-5"><Progress job={job} onCancel={cancel} /></div> : (
            <form className="mt-3 px-5" onSubmit={(e) => { e.preventDefault(); start(`/api/ink/${v.id}/render`, draft); }}>
              <div className="mb-4"><Narration value={draft.anlatim} onChange={(anlatim) => setDraft((d) => ({ ...d, anlatim }))}>
              <div className="mb-4"><SourcePicker value={source} onChange={(k) => setDraft((d) => ({ ...d, ses: ofSource(v.voices, k).some((x) => x.id === v.ses) ? v.ses : ofSource(v.voices, k)[0].id }))} /></div>
              <div className="mb-4 space-y-2"><p className="text-[13px] font-medium">{t('ink.voiceOf', { lang: LANG_LABEL[v.dil] })}</p><VoicePicker lang={v.dil} voices={ofSource(v.voices, source)} value={draft.ses} onChange={(ses) => setDraft((d) => ({ ...d, ses }))} /></div>
              </Narration></div>
              <ol className="divide-y divide-line/70">
                {draft.metinler.map((m, i) => (
                  <li key={i} className="grid gap-1.5 py-3 sm:grid-cols-[9rem_minmax(0,1fr)] sm:items-center">
                    <span className="text-[13px] text-muted">{i + 1}. {v.gorunum === 'kil' ? `${t(`ink.who.${v.cekimler[i].konusan}`)} · ` : ''}{t(`ink.${style.shots}.${v.cekimler[i].tip}`)}</span>
                    <Input aria-label={t('ink.line', { n: i + 1 })} maxLength={150} value={m} onChange={(e) => edit(i, e.target.value)} />
                  </li>
                ))}
              </ol>
              <div className="mt-4 flex flex-wrap items-center justify-between gap-4">
                <Switch checked={draft.muzik} onChange={(muzik) => setDraft((d) => ({ ...d, muzik }))} label={t('ink.music')} />
                <Button type="submit" icon={Wand2}>{t('ink.rerender')}</Button>
              </div>
            </form>
          )}
        </Card>
      </div>
    </div>
  );
}
