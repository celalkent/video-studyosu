import { useCallback, useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { UploadCloud, AlertTriangle, ArrowLeft, Check, Film, Lightbulb, ListOrdered, Loader2, Magnet, ShieldCheck, Sparkles, Trash2, TrendingDown, Wand2, X } from 'lucide-react';
import { api, uploadFile } from '../lib/api';
import { DURATIONS, FORMATS, fmtDate } from '../lib/options';
import { toast, useAppStore } from '../store/useAppStore';
import { useWizardStore } from '../store/useWizardStore';
import { Button } from '../components/ui/Button';
import { Badge, Callout, Card, CardHeader, Skeleton } from '../components/ui/Card';
import { Field, Input, Segmented } from '../components/ui/Form';
import { ProgressBar } from '../components/ui/Feedback';
import { ConfirmDialog } from '../components/ui/Modal';
import { PageHeader, SectionHeader } from '../components/layout/PageHeader';
import { EngineSelector } from '../features/create/EngineSelector';
import { cn } from '../lib/cn';
import { t, useT, fmtNumber, fmtPercent, fmtSec } from '../i18n';

// Videodan Üret: yükle → izleyiciyi tutan nedenler → aynı tarzda, farklı içerikte yeni video (sihirbazla üretilir).
const STAGES = ['upload', 'cuts', 'colors', 'speech', 'insight'];
const RUNNING = ['cuts', 'colors', 'speech', 'insight'];
const EXT = ['mp4', 'mov', 'webm'];
const clock = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const STRENGTH_TONE = { yuksek: 'brand', orta: 'info', dusuk: 'neutral' };

export function ReferencePage({ id }) {
  return id ? <Report id={id} /> : <Overview />;
}

function Overview() {
  useT();
  const navigate = useAppStore((s) => s.navigate);
  const [data, setData] = useState(null);
  const [job, setJob] = useState(null);
  const [error, setError] = useState('');
  const [del, setDel] = useState(null);

  const load = useCallback(async () => {
    try { setData(await api('/api/references')); } catch (e) { setError(e.message); }
  }, []);
  useEffect(() => {
    load();
    // Sayfa yenilense de süren analiz kaldığı yerden görünür
    api('/api/references/job').then(({ job: j }) => { if (j && RUNNING.includes(j.status)) setJob(j); }).catch(() => {});
  }, [load]);

  const active = !!job && RUNNING.includes(job.status);
  useEffect(() => {
    if (!active) return undefined;
    let alive = true;
    const timer = setInterval(async () => {
      try {
        const { job: j } = await api('/api/references/job');
        if (!alive) return;
        if (!j) { setJob(null); setError(t('reference.lost')); return; }
        if (j.status === 'done') { toast(t('reference.ready'), { kind: 'success' }); navigate(`/reference/${j.referenceId}`); return; }
        if (j.status === 'error') setError(j.error);
        setJob(RUNNING.includes(j.status) ? j : null);
      } catch { /* geçici bağlantı sorunu: sonraki turda yeniden denenir */ }
    }, 1500);
    return () => { alive = false; clearInterval(timer); };
  }, [active, navigate]);

  const cancel = async () => {
    try { await api('/api/references/job/cancel', { body: {} }); } catch { /* bitmiş olabilir */ }
    setJob(null);
    toast(t('reference.cancelled'));
  };
  const remove = async () => {
    try { await api(`/api/references/${del.id}`, { method: 'DELETE' }); toast(t('reference.deleted')); setDel(null); load(); } catch (e) { toast(e.message, { kind: 'error' }); }
  };

  return (
    <div>
      <PageHeader title={t('nav.reference')} description={t('reference.description')} />
      {error && <Callout tone="danger" icon={AlertTriangle} className="mb-6">{error}</Callout>}
      <Card className="p-5 sm:p-6">
        {active ? <Progress job={job} onCancel={cancel} /> : <Uploader info={data} onError={setError} onStarted={(j) => { setError(''); setJob(j); }} />}
      </Card>
      <Callout tone="info" icon={ShieldCheck} className="mt-4">{t('reference.notCopy')}</Callout>

      <section className="mt-10">
        <SectionHeader title={t('reference.library')} />
        {!data ? <Skeleton className="h-32 rounded-2xl" /> : !data.references.length ? <p className="text-sm text-muted">{t('reference.empty')}</p> : (
          <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {data.references.map((r) => (
              <li key={r.id}>
                <Card className="flex h-full flex-col p-4">
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="line-clamp-2 font-semibold">{r.name}</h3>
                    <Badge tone="brand">{t(`reference.medium.${r.medium}`)}</Badge>
                  </div>
                  <p className="mt-2 line-clamp-3 text-[13px] text-muted">{r.summary}</p>
                  <p className="mt-2 text-[12px] text-muted">{clock(r.duration)} · {fmtDate(r.created_at)}</p>
                  <div className="mt-auto flex justify-between gap-2 pt-4">
                    <Button size="sm" icon={Magnet} onClick={() => navigate(`/reference/${r.id}`)}>{t('reference.open')}</Button>
                    <Button size="sm" variant="ghost" icon={Trash2} aria-label={t('reference.deleteAria', { name: r.name })} onClick={() => setDel(r)} />
                  </div>
                </Card>
              </li>
            ))}
          </ul>
        )}
      </section>
      <ConfirmDialog open={!!del} title={t('reference.deleteTitle')} confirmLabel={t('common.delete')} onClose={() => setDel(null)} onConfirm={remove}>{t('reference.deleteText', { name: del?.name })}</ConfirmDialog>
    </div>
  );
}

function Uploader({ info, onStarted, onError }) {
  useT();
  const [file, setFile] = useState(null);
  const [name, setName] = useState('');
  const [consent, setConsent] = useState(false);
  const [drag, setDrag] = useState(false);
  const [pct, setPct] = useState(null);
  const input = useRef(null);
  const upload = useRef(null);
  useEffect(() => () => upload.current?.abort(), []);

  const pick = (f) => {
    if (!f) return;
    onError('');
    if (!EXT.includes((f.name.split('.').pop() || '').toLowerCase())) { onError(t('styleStudio.badType')); return; }
    if (info && f.size > info.maxMb * 1048576) { onError(t('reference.tooBig', { n: info.maxMb })); return; }
    setFile(f);
    setName(f.name.replace(/\.[^.]+$/, '').slice(0, 60));
  };
  const start = async () => {
    onError('');
    setPct(0);
    try {
      const headers = { 'Content-Type': 'application/octet-stream', 'X-File-Ext': file.name.split('.').pop().toLowerCase(), 'X-Consent': 'yes' };
      upload.current = uploadFile('/api/references/upload', file, headers, setPct);
      const { uploadId } = await upload.current.promise;
      upload.current = null;
      const { job } = await api('/api/references/analyze', { body: { uploadId, name: name.trim(), consent: true } });
      onStarted(job);
    } catch (e) {
      upload.current = null;
      setPct(null);
      if (!e.aborted) onError(e.message);
    }
  };

  if (pct !== null) return <Progress job={{ status: 'upload', pct }} onCancel={() => upload.current?.abort()} />;
  return (
    <div className="space-y-4">
      <div
        role="button"
        tabIndex={0}
        aria-label={t('styleStudio.dropAria')}
        onClick={() => input.current?.click()}
        onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); input.current?.click(); } }}
        onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
        onDragLeave={() => setDrag(false)}
        onDrop={(e) => { e.preventDefault(); setDrag(false); pick(e.dataTransfer.files[0]); }}
        className={cn('flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed px-6 py-12 text-center transition-colors', drag ? 'border-brand-500 bg-brand-50' : 'border-line-strong hover:border-brand-400 hover:bg-surface-2')}
      >
        <UploadCloud className="size-9 text-brand-600" aria-hidden />
        <p className="mt-2 font-medium">{file ? file.name : t('styleStudio.dropText')}</p>
        <p className="mt-1 text-[12px] text-muted">{file ? `${fmtNumber(file.size / 1048576, { maximumFractionDigits: 1 })} MB` : t('reference.dropHint', { mb: info?.maxMb ?? 500, min: info?.maxMinutes ?? 20 })}</p>
        <input ref={input} type="file" accept=".mp4,.mov,.webm,video/mp4,video/quicktime,video/webm" className="sr-only" tabIndex={-1} onClick={(e) => e.stopPropagation()} onChange={(e) => pick(e.target.files[0])} />
      </div>
      {info && !info.speech && <Callout tone="warn" icon={AlertTriangle}>{t('reference.noSpeech')} <a href="#/ozellikler" className="font-medium underline underline-offset-2">{t('extras.goto')}</a></Callout>}
      {file && (
        <>
          <Field id="ref-name" label={t('reference.name')}><Input id="ref-name" maxLength={60} value={name} onChange={(e) => setName(e.target.value)} /></Field>
          <label className="flex items-start gap-3 text-sm"><input type="checkbox" className="mt-0.5 size-4 accent-brand-600" checked={consent} onChange={(e) => setConsent(e.target.checked)} /><span>{t('reference.consent')}</span></label>
          <div className="flex justify-end"><Button icon={Magnet} disabled={!consent} onClick={start}>{t('reference.start')}</Button></div>
        </>
      )}
    </div>
  );
}

function Progress({ job, onCancel }) {
  useT();
  const at = STAGES.indexOf(job.status);
  return (
    <div className="space-y-5" aria-busy="true">
      <ol className="space-y-1" aria-live="polite">
        {STAGES.map((s, i) => (
          <li key={s} className={cn('flex items-center gap-3 rounded-xl px-3 py-2', i === at && 'bg-brand-50')}>
            <span className={cn('grid size-7 place-items-center rounded-full text-[13px]', i < at ? 'bg-brand-600 text-white' : i === at ? 'text-brand-700 ring-2 ring-brand-500' : 'bg-surface-2 text-muted')}>
              {i < at ? <Check className="size-3.5" aria-hidden /> : i === at ? <Loader2 className="size-3.5 animate-spin" aria-hidden /> : i + 1}
            </span>
            <span className={cn('text-sm', i === at ? 'font-semibold' : i > at && 'text-muted')}>{t(`reference.stage.${s}`)}{s === 'upload' && i === at ? ` · ${fmtPercent(job.pct || 0)}` : ''}</span>
          </li>
        ))}
      </ol>
      <ProgressBar value={job.status === 'upload' ? job.pct || 0 : null} label={t('reference.progress')} />
      <div className="flex items-center justify-between gap-3">
        <p className="text-[12px] text-muted">{t(job.status === 'upload' ? 'reference.stayHere' : 'reference.canLeave')}</p>
        <Button variant="secondary" size="sm" icon={X} onClick={onCancel}>{t('progress.cancel')}</Button>
      </div>
    </div>
  );
}

function Report({ id }) {
  useT();
  const navigate = useAppStore((s) => s.navigate);
  const [r, setR] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let alive = true;
    api(`/api/references/${id}`).then((x) => alive && setR(x)).catch((e) => alive && setError(e.message));
    return () => { alive = false; };
  }, [id]);

  const back = <Button variant="ghost" icon={ArrowLeft} onClick={() => navigate('/reference')}>{t('reference.back')}</Button>;
  if (error) return <div><PageHeader title={t('nav.reference')} action={back} /><Callout tone="danger" icon={AlertTriangle}>{error}</Callout></div>;
  if (!r) return <div className="space-y-5"><Skeleton className="h-16 rounded-2xl" /><Skeleton className="h-72 rounded-2xl" /></div>;
  const a = r.analysis;
  const stats = [
    [t('reference.stat.length'), clock(r.metrics.duration)],
    [t('reference.stat.shots'), fmtNumber(r.metrics.shots)],
    [t('reference.stat.avgShot'), fmtSec(r.metrics.avg_shot_seconds)],
    [t('reference.stat.opening', { n: Math.round(r.metrics.opening.seconds) }), t('reference.stat.cuts', { n: r.metrics.opening.cuts })],
  ];
  return (
    <div className="space-y-6">
      <PageHeader title={r.name} description={a.summary} action={back} />
      {r.warnings.map((w) => <Callout key={w} tone="warn" icon={AlertTriangle}>{w}</Callout>)}

      <Card className="p-5">
        <dl className="grid grid-cols-2 gap-4 sm:grid-cols-4">
          {stats.map(([label, value]) => <div key={label}><dt className="text-[12px] text-muted">{label}</dt><dd className="text-xl font-semibold tabular-nums">{value}</dd></div>)}
        </dl>
        <Timeline r={r} />
        <p className="mt-4 text-[13px]"><Badge tone="brand" icon={Film}>{t(`reference.medium.${a.medium}`)}</Badge> <span className="text-muted">{a.medium_note}</span></p>
      </Card>

      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_380px]">
        <div className="min-w-0 space-y-6">
          <Card className="pb-5">
            <CardHeader icon={Magnet} title={t('reference.retention')} description={t('reference.retentionDesc')} />
            {a.hook.how && <Callout tone="brand" icon={Sparkles} className="mx-5 mt-4" title={`${t('reference.hook', { n: Math.round(a.hook.seconds) })}${a.hook.type ? ` · ${a.hook.type}` : ''}`}>{a.hook.how}</Callout>}
            <ol className="mt-2 divide-y divide-line/70 px-5">
              {a.retention.map((x, i) => (
                <motion.li key={`${x.at}-${x.technique}`} className="flex gap-4 py-4" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.03 }}>
                  <span className="w-12 shrink-0 pt-0.5 text-[13px] font-semibold text-brand-700 tabular-nums">{clock(x.at)}</span>
                  <div className="min-w-0 space-y-1 text-[13px]">
                    <h3 className="flex flex-wrap items-center gap-2 text-[15px] font-semibold">{x.technique}<Badge tone={STRENGTH_TONE[x.strength]}>{t(`reference.strength.${x.strength}`)}</Badge></h3>
                    {x.what && <p className="text-muted">{x.what}</p>}
                    <p><strong>{t('reference.why')}</strong> {x.why}</p>
                    <p><strong>{t('reference.apply')}</strong> {x.apply}</p>
                  </div>
                </motion.li>
              ))}
            </ol>
          </Card>

          <Card className="pb-5">
            <CardHeader icon={ListOrdered} title={t('reference.structure')} description={a.pacing} />
            <ol className="mt-3 space-y-3 px-5 text-[13px]">
              {a.structure.map((s, i) => (
                <li key={`${s.step}-${i}`} className="flex gap-4">
                  <span className="w-24 shrink-0 text-muted tabular-nums">{clock(s.from)}–{clock(s.to)}</span>
                  <span><strong className="capitalize">{s.step.replace(/_/g, ' ')}</strong>{s.repeat ? ` (${t('reference.repeats')})` : ''}: {s.purpose}</span>
                </li>
              ))}
            </ol>
            {a.sound && <p className="mt-4 px-5 text-[13px]"><strong>{t('reference.sound')}</strong> {a.sound}</p>}
          </Card>

          {a.weak.length > 0 && (
            <Card className="pb-5">
              <CardHeader icon={TrendingDown} title={t('reference.weak')} description={t('reference.weakDesc')} />
              <ul className="mt-3 space-y-3 px-5 text-[13px]">
                {a.weak.map((w) => (
                  <li key={`${w.at}-${w.problem}`} className="flex gap-4">
                    <span className="w-12 shrink-0 font-semibold tabular-nums">{clock(w.at)}</span>
                    <span>{w.problem}{w.fix && <span className="block text-muted">→ {w.fix}</span>}</span>
                  </li>
                ))}
              </ul>
            </Card>
          )}
        </div>
        <Producer r={r} />
      </div>
    </div>
  );
}

// Çekim değişimleri (ince çizgi) ve tutma teknikleri (nokta) videonun zaman çizgisinde
function Timeline({ r }) {
  const d = r.metrics.duration;
  const left = (s) => `${Math.min(100, (s / d) * 100)}%`;
  return (
    <div className="mt-6">
      <div className="relative h-9 rounded-lg bg-surface-2" role="img" aria-label={t('reference.timelineAria', { cuts: r.metrics.cuts.length, n: r.analysis.retention.length })}>
        {r.metrics.cuts.map((c) => <span key={c} className="absolute top-2 bottom-2 w-px bg-line-strong" style={{ left: left(c) }} />)}
        {r.analysis.retention.map((x) => <span key={`${x.at}-${x.technique}`} title={`${clock(x.at)} · ${x.technique}`} className="absolute top-1/2 size-3 -translate-1/2 rounded-full bg-brand-600 ring-2 ring-surface" style={{ left: left(x.at) }} />)}
      </div>
      <p className="mt-1.5 text-[12px] text-muted">{t('reference.timelineLegend')}</p>
    </div>
  );
}

const formatOf = ({ width, height }) => (width > height * 1.1 ? 'yatay' : height > width * 1.1 ? 'dikey' : 'kare');

function Producer({ r }) {
  useT();
  const a = r.analysis;
  const navigate = useAppStore((s) => s.navigate);
  const applyReference = useWizardStore((s) => s.applyReference);
  const [topic, setTopic] = useState('');
  const [v, setV] = useState({ engine: a.medium === '3b' ? 'blender' : '2d', duration: a.recommended.duration, format: formatOf(r.metrics) });
  const update = useCallback((patch) => setV((x) => ({ ...x, ...patch })), []);
  const go = () => {
    applyReference({
      ...v, topic: topic.trim(), audience: a.recommended.audience, purpose: 'merak', template: r.id, templateName: r.name,
      style: r.style, styleProfileId: r.styleProfileId, styleProfileName: r.name, dialogue: a.recommended.dialogue && v.engine !== 'blender',
    });
    navigate('/new');
  };
  return (
    <Card className="space-y-5 p-5 xl:sticky xl:top-4">
      <div>
        <h2 className="flex items-center gap-2 text-[17px] font-semibold"><Wand2 className="size-5 text-brand-600" aria-hidden />{t('reference.produce')}</h2>
        <p className="mt-1 text-[13px] text-muted">{t('reference.produceDesc')}</p>
      </div>
      <Field id="ref-topic" label={t('reference.topic')}><Input id="ref-topic" maxLength={300} value={topic} placeholder={t('reference.topicPlaceholder')} onChange={(e) => setTopic(e.target.value)} /></Field>
      {a.topics.length > 0 && (
        <div>
          <p className="mb-2 flex items-center gap-1.5 text-[13px] font-medium"><Lightbulb className="size-4 text-brand-600" aria-hidden />{t('reference.ideas')}</p>
          <ul className="space-y-1.5">
            {a.topics.map((x) => (
              <li key={x.topic}>
                <button type="button" aria-pressed={topic === x.topic} onClick={() => setTopic(x.topic)} className={cn('w-full rounded-xl border px-3 py-2 text-left text-[13px] transition-colors', topic === x.topic ? 'border-brand-500 bg-brand-50' : 'border-line hover:border-line-strong hover:bg-surface-2')}>
                  <span className="font-medium">{x.topic}</span>{x.why && <span className="block text-[12px] text-muted">{x.why}</span>}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
      <EngineSelector values={v} update={update} />
      {a.medium === 'canli' && <p className="text-[12px] text-muted">{t('reference.liveNote')}</p>}
      <div className="space-y-2">
        <p className="text-[13px] font-medium">{t('step.format')}</p>
        <Segmented label={t('step.format')} value={v.format} onChange={(format) => update({ format })} options={FORMATS.map((f) => ({ value: f.value, label: f.label }))} />
      </div>
      <div className="space-y-2">
        <p className="text-[13px] font-medium">{t('step.duration')}</p>
        <Segmented label={t('step.duration')} value={v.duration} onChange={(duration) => update({ duration })} options={DURATIONS.map((d) => ({ value: d, label: fmtSec(d) }))} />
      </div>
      <Button className="w-full" size="lg" icon={Wand2} disabled={topic.trim().length < 3} onClick={go}>{t('reference.go')}</Button>
      <p className="text-[12px] text-muted">{t(r.copyCheck ? 'reference.copyOn' : 'reference.copyOff')}</p>
    </Card>
  );
}
