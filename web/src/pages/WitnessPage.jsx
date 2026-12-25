import { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, ArrowLeft, Copy, Download, Eye, ImageOff, Languages, MonitorSmartphone, Pencil, Play, RefreshCw, ShieldCheck, Trash2, Wand2, X } from 'lucide-react';
import { api } from '../lib/api';
import { fmtDate } from '../lib/options';
import { toast, useAppStore } from '../store/useAppStore';
import { Button } from '../components/ui/Button';
import { Badge, Callout, Card, CardHeader, Skeleton } from '../components/ui/Card';
import { Field, Input, Segmented, Switch } from '../components/ui/Form';
import { ProgressBar } from '../components/ui/Feedback';
import { ConfirmDialog, Modal } from '../components/ui/Modal';
import { PageHeader, SectionHeader } from '../components/layout/PageHeader';
import { cn } from '../lib/cn';
import { t, useT, useLang, fmtPercent, fmtSec } from '../i18n';
import { LANG_LABEL, SourcePicker, VoicePicker, ofSource, useJob } from './InkPage';

// Tarih Tanığı: konu → Claude'un sahneleri → ekran kartında üretilen resim ve hareket → yer adı, yıl, ortam sesi; istenirse anlatım ve müzik.
const DEFAULT_VOICES = { tr: 'ahmet', en: 'andrew' };
const FORMATS = ['dikey', 'yatay'], LANGS = ['tr', 'en'], IDEAS = ['anadolu', 'istanbul', 'misir', 'ipekyolu', 'icatlar', 'denizciler'];
const fileUrl = (v, kind, key, extra = '') => `/api/witness/${v.id}/${kind}?f=${key}&v=${encodeURIComponent(v.updated_at)}${extra}`;
const label = (key) => `${key.slice(0, 2).toUpperCase()} · ${t(`brand.format.${key.slice(3)}`)}`;

export function WitnessPage({ id }) {
  return id ? <Detail id={id} /> : <Overview />;
}

function Progress({ job, onCancel }) {
  useT();
  const open = ['plan', 'secim', 'kontrol', 'ses'].includes(job.status), min = job.kalan == null ? null : Math.max(1, Math.ceil(job.kalan / 60));
  return (
    <div className="space-y-4" aria-busy="true">
      <div aria-live="polite">
        <p className="font-semibold">{t(`witness.stage.${job.status}`)}{job.sahne ? ` · ${t('witness.sceneOf', { n: job.sahne, total: job.sahneler })}` : ''}{open ? '' : ` · ${fmtPercent(job.progress)}`}</p>
        <p className="mt-0.5 text-[13px] text-muted">{job.konu}{min ? ` · ${t('witness.left', { n: min })}` : ''}</p>
      </div>
      <ProgressBar value={open ? null : job.progress} label={t('witness.progress')} />
      <div className="flex items-center justify-between gap-3">
        <p className="text-[12px] text-muted">{t(`witness.stageHint.${job.status}`)} {t('witness.canLeave')}</p>
        <Button variant="secondary" size="sm" icon={X} onClick={onCancel}>{t('progress.cancel')}</Button>
      </div>
    </div>
  );
}

function Overview() {
  useT();
  const navigate = useAppStore((s) => s.navigate), lang = useLang((s) => s.lang) === 'en' ? 'en' : 'tr';
  const [data, setData] = useState(null), [loadError, setLoadError] = useState(''), [del, setDel] = useState(null);
  const load = useCallback(() => api('/api/witness').then(setData).catch((e) => setLoadError(e.message)), []);
  useEffect(() => { load(); }, [load]);
  const done = useCallback((id) => navigate(`/witness/${id}`), [navigate]);
  const { job, error, start, cancel } = useJob(done, 'witness'), busy = !!job;
  useEffect(() => { if (!busy) load(); }, [busy, load]);
  const remove = async () => { try { await api(`/api/witness/${del.id}`, { method: 'DELETE' }); toast(t('witness.deleted')); setDel(null); load(); } catch (e) { toast(e.message, { kind: 'error' }); } };
  const problem = error || loadError;
  return (
    <div>
      <PageHeader title={t('nav.witness')} description={t('witness.description')} />
      {problem && <Callout tone="danger" icon={AlertTriangle} className="mb-6">{problem}</Callout>}
      {data && !data.hazir && <Callout tone="warn" icon={AlertTriangle} className="mb-6">{t('witness.notReady')}</Callout>}
      <Card className="p-5 sm:p-6">{job ? <Progress job={job} onCancel={cancel} /> : <Creator data={data} onStart={(body) => start('/api/witness', body)} />}</Card>
      <section className="mt-10">
        <SectionHeader title={t('witness.library')} />
        {!data ? !loadError && <Skeleton className="h-56 rounded-2xl" /> : !data.videos.length ? <p className="text-sm text-muted">{t('witness.empty')}</p> : (
          <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {data.videos.map((v) => (
              <li key={v.id}>
                <Card className="flex h-full flex-col overflow-hidden">
                  <button type="button" onClick={() => navigate(`/witness/${v.id}`)} className="block w-full text-left">
                    {v.videolar.length ? <img src={fileUrl(v, 'poster', v.videolar[0])} alt="" loading="lazy" className="aspect-video w-full bg-surface-2 object-cover" /> : <span className="grid aspect-video w-full place-items-center bg-surface-2 text-muted"><Eye className="size-8" aria-hidden /></span>}
                    <span className="block px-4 pt-3 text-[14px] leading-snug font-semibold">{v.baslik[lang]}</span>
                  </button>
                  <div className="mt-auto flex items-center justify-between gap-2 px-4 pt-2 pb-3">
                    <span className="text-[12px] text-muted">{fmtSec(v.sure)}{v.videolar.length ? ` · ${v.videolar.map(label).join(' + ')}` : ''}{v.yarim && <span className="block font-medium text-ink">{t('witness.partial')}</span>}<span className="block">{fmtDate(v.created_at)}</span></span>
                    <Button size="sm" variant="ghost" icon={Trash2} aria-label={t('ink.deleteAria', { name: v.baslik[lang] })} onClick={() => setDel(v)} />
                  </div>
                </Card>
              </li>
            ))}
          </ul>
        )}
      </section>
      <ConfirmDialog open={!!del} title={t('witness.deleteTitle')} confirmLabel={t('common.delete')} onClose={() => setDel(null)} onConfirm={remove}>{t('witness.deleteText', { name: del?.baslik[lang] })}</ConfirmDialog>
    </div>
  );
}

// Sesli anlatım ve müzik anahtarları; ses seçimi yalnız anlatım açıkken görünür. value: { anlatim, muzik, sesler: { tr, en } }
function SoundOptions({ voices, langs, value, onChange }) {
  useT();
  const source = voices[langs[0]].find((x) => x.id === value.sesler[langs[0]])?.kaynak || 'edge';
  const setSource = (k) => onChange({ sesler: Object.fromEntries(LANGS.map((l) => { const list = ofSource(voices[l], k); return [l, (list.find((x) => x.id === DEFAULT_VOICES[l]) || list[0]).id]; })) });
  return (
    <div className="space-y-5">
      <div className="grid gap-4 sm:grid-cols-2">
        <Switch checked={value.anlatim} onChange={(anlatim) => onChange({ anlatim })} label={t('ink.narration')} description={t(value.anlatim ? 'witness.narrationOn' : 'witness.narrationOff')} />
        <Switch checked={value.muzik} onChange={(muzik) => onChange({ muzik })} label={t('ink.music')} description={t('witness.musicDesc')} />
      </div>
      {value.anlatim && <SourcePicker value={source} onChange={setSource} />}
      {value.anlatim && langs.map((l) => (
        <div key={l} className="space-y-2">
          <p className="text-[13px] font-medium">{t('ink.voiceOf', { lang: LANG_LABEL[l] })}</p>
          <VoicePicker lang={l} voices={ofSource(voices[l], source)} value={value.sesler[l]} onChange={(id) => onChange({ sesler: { ...value.sesler, [l]: id } })} />
        </div>
      ))}
    </div>
  );
}

function Creator({ data, onStart }) {
  useT();
  const [v, setV] = useState({ konu: '', not: '', sure: 42, dil: 'ikisi', format: 'dikey', anlatim: false, muzik: false, sesler: DEFAULT_VOICES }), set = (patch) => setV((x) => ({ ...x, ...patch }));
  const ok = v.konu.trim().length > 2 && !!data?.hazir, n = { 30: 5, 42: 7, 60: 10 }[v.sure], min = Math.round((n * 3.4 + 5) * (v.format === 'ikisi' ? 2 : 1) / 5) * 5;
  return (
    <form className="space-y-6" onSubmit={(e) => { e.preventDefault(); if (ok) onStart({ ...v, konu: v.konu.trim(), not: v.not.trim() }); }}>
      <Field id="witness-topic" label={t('ink.topic')} hint={t('witness.topicHint')}><Input id="witness-topic" maxLength={300} value={v.konu} placeholder={t('witness.topicPlaceholder')} onChange={(e) => set({ konu: e.target.value })} /></Field>
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-[13px] text-muted">{t('ink.ideas')}</span>
        {IDEAS.map((k) => <Button key={k} type="button" size="sm" variant="secondary" onClick={() => set({ konu: t(`witness.idea.${k}`) })}>{t(`witness.idea.${k}`)}</Button>)}
      </div>
      <Field id="witness-note" label={t('real.note')}><Input id="witness-note" maxLength={400} value={v.not} placeholder={t('witness.notePlaceholder')} onChange={(e) => set({ not: e.target.value })} /></Field>
      <div className="flex flex-wrap gap-x-8 gap-y-4">
        <div className="space-y-2"><p className="text-[13px] font-medium">{t('ink.duration')}</p><Segmented label={t('ink.duration')} value={v.sure} onChange={(sure) => set({ sure })} options={(data?.seconds || [30, 42, 60]).map((s) => ({ value: s, label: fmtSec(s) }))} /></div>
        <div className="space-y-2"><p className="text-[13px] font-medium">{t('brand.formatTitle')}</p><Segmented label={t('brand.formatTitle')} value={v.format} onChange={(format) => set({ format })} options={[...FORMATS, 'ikisi'].map((k) => ({ value: k, label: t(`brand.format.${k}`) }))} /></div>
        <div className="space-y-2"><p className="text-[13px] font-medium">{t('ink.language')}</p><Segmented label={t('ink.language')} value={v.dil} onChange={(dil) => set({ dil })} options={[{ value: 'ikisi', label: t('ink.both') }, { value: 'tr', label: 'Türkçe' }, { value: 'en', label: 'English' }]} /></div>
      </div>
      {data?.voices && <SoundOptions voices={data.voices} langs={v.dil === 'ikisi' ? LANGS : [v.dil]} value={v} onChange={set} />}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <p className="flex max-w-xl items-start gap-2 text-[12px] text-muted"><ShieldCheck className="mt-0.5 size-4 shrink-0 text-brand-600" aria-hidden />{t('witness.free', { n, min })}</p>
        <Button type="submit" size="lg" icon={Wand2} disabled={!ok}>{t('ink.create')}</Button>
      </div>
    </form>
  );
}

function RedoDialog({ index, scene, lang, onRun, onClose }) {
  useT();
  const [istek, setIstek] = useState('');
  return (
    <Modal open onClose={onClose} title={t('witness.redoTitle', { n: index + 1 })} description={`${scene.yer[lang]} · ${scene.alt[lang]}`}>
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); onRun(istek.trim()); }}>
        <Field id="witness-wish" label={t('witness.wish')} hint={t('witness.wishHint')}><Input id="witness-wish" maxLength={400} value={istek} placeholder={t('witness.wishPlaceholder')} onChange={(e) => setIstek(e.target.value)} /></Field>
        <div className="flex justify-end gap-2"><Button variant="secondary" onClick={onClose}>{t('common.cancel')}</Button><Button type="submit" icon={RefreshCw}>{t('witness.redo')}</Button></div>
      </form>
    </Modal>
  );
}

// Sayfada düzenlenebilen her şey; "Kaydet" yalnız bunlar değişince açılır
const draftOf = (x) => ({ anlatim: x.anlatim, muzik: x.muzik, sesler: x.sesler, sahneler: x.sahneler.map(({ yer, alt, metin }) => ({ yer, alt, metin })) });

function Detail({ id }) {
  useT();
  const navigate = useAppStore((s) => s.navigate), ui = useLang((s) => s.lang) === 'en' ? 'en' : 'tr';
  const [v, setV] = useState(null), [draft, setDraft] = useState(null), [key, setKey] = useState(''), [lang, setLang] = useState(ui), [loadError, setLoadError] = useState(''), [redo, setRedo] = useState(null);
  const load = useCallback(() => api(`/api/witness/${id}`).then((x) => { setV(x); setKey((k) => (x.videolar.includes(k) ? k : x.videolar.find((y) => y.startsWith(ui)) || x.videolar[0] || '')); setDraft(draftOf(x)); }).catch((e) => setLoadError(e.message)), [id, ui]);
  useEffect(() => { load(); }, [load]);
  const { job, error, start, cancel } = useJob(load, 'witness'), busy = !!job;
  useEffect(() => { if (!busy) load(); }, [busy, load]);
  const back = <Button variant="ghost" icon={ArrowLeft} onClick={() => navigate('/witness')}>{t('nav.witness')}</Button>;
  if (loadError) return <div><PageHeader title={t('nav.witness')} action={back} /><Callout tone="danger" icon={AlertTriangle}>{loadError}</Callout></div>;
  if (!v) return <div className="space-y-5"><Skeleton className="h-16 rounded-2xl" /><Skeleton className="h-96 rounded-2xl" /></div>;
  const run = (body) => start(`/api/witness/${v.id}/render`, body), edit = (i, field, text) => setDraft((d) => ({ ...d, sahneler: d.sahneler.map((s, k) => (k === i ? { ...s, [field]: { ...s[field], [lang]: text } } : s)) }));
  const wide = key.endsWith('yatay'), shown = key ? key.slice(3) : v.istenen.formatlar[0], newLang = LANGS.find((l) => !v.istenen.diller.includes(l)), newFormat = FORMATS.find((f) => !v.istenen.formatlar.includes(f)), dirty = JSON.stringify(draft) !== JSON.stringify(draftOf(v));
  const text = v.aciklama[key ? key.slice(0, 2) : ui], copy = async () => { try { await navigator.clipboard.writeText(text); toast(t('ink.copied')); } catch (e) { toast(e.message, { kind: 'error' }); } };
  return (
    <div>
      <PageHeader title={v.baslik[ui]} description={v.konu} action={back} />
      {error && <Callout tone="danger" icon={AlertTriangle} className="mb-4">{error}</Callout>}
      <Callout tone="warn" icon={AlertTriangle} className="mb-6">{t('witness.factCheck')}</Callout>
      <div className={cn('grid items-start gap-6', wide ? 'xl:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]' : 'lg:grid-cols-[320px_minmax(0,1fr)]')}>
        <div className="space-y-4 lg:sticky lg:top-4">
          {v.videolar.length > 1 && <div className="flex flex-wrap gap-2">{v.videolar.map((k) => <Button key={k} size="sm" variant={k === key ? 'primary' : 'secondary'} aria-pressed={k === key} onClick={() => setKey(k)}>{label(k)}</Button>)}</div>}
          {key && <video key={`${v.updated_at}${key}`} src={fileUrl(v, 'video', key)} poster={fileUrl(v, 'poster', key)} controls playsInline className={cn('w-full rounded-2xl bg-black', wide ? 'aspect-video' : 'aspect-[9/16]')} />}
          {key && <div className="flex items-center justify-between gap-3"><Badge tone="brand" icon={Eye}>{label(key)}</Badge><a href={fileUrl(v, 'video', key, '&download=1')} download className="inline-flex items-center gap-2 rounded-xl bg-brand-600 px-4 py-2 text-sm font-medium text-white hover:bg-brand-700"><Download className="size-4" aria-hidden />{t('ink.download')}</a></div>}
          {v.yarim && !job && <Callout tone="info" icon={Play}><p>{t('witness.partialText')}</p><Button className="mt-3" size="sm" icon={Play} onClick={() => run({})}>{t('witness.resume')}</Button></Callout>}
          {newLang && <Button variant="secondary" className="w-full" icon={Languages} disabled={!!job} onClick={() => run({ dil: newLang })}>{t('witness.addLang', { lang: LANG_LABEL[newLang] })}</Button>}
          {newFormat && <Button variant="secondary" className="w-full" icon={MonitorSmartphone} disabled={!!job} onClick={() => run({ format: newFormat })}>{t(`brand.make.${newFormat}`)}</Button>}
          {text && <Card className="p-4"><div className="flex items-center justify-between gap-2"><h2 className="text-[14px] font-semibold">{t('ink.descriptionTitle')}</h2><Button size="sm" variant="ghost" icon={Copy} onClick={copy}>{t('ink.copy')}</Button></div><p className="mt-1 text-[13px] whitespace-pre-line text-muted">{text}</p></Card>}
        </div>
        <Card className="pb-5">
          <CardHeader icon={Pencil} title={t('brand.scenes')} description={t('witness.scenesDesc')} />
          {job ? <div className="p-5"><Progress job={job} onCancel={cancel} /></div> : (
            <form className="mt-3 px-5" onSubmit={(e) => { e.preventDefault(); run(draft); }}>
              <div className="mb-5 border-b border-line/70 pb-5"><SoundOptions voices={v.voices} langs={v.istenen.diller} value={draft} onChange={(patch) => setDraft((d) => ({ ...d, ...patch }))} /></div>
              <Segmented label={t('witness.textLang')} value={lang} onChange={setLang} options={LANGS.map((l) => ({ value: l, label: LANG_LABEL[l] }))} />
              {draft.anlatim && draft.sahneler.some((s) => !s.metin) && <p className="mt-3 text-[13px] text-muted">{t('witness.linesLater')}</p>}
              <ol className="mt-3 divide-y divide-line/70">
                {draft.sahneler.map((s, i) => {
                  const st = v.sahneler[i].durum[shown];
                  return (
                    <li key={i} className="flex gap-3 py-3">
                      <div className={cn('w-24 shrink-0 self-start overflow-hidden rounded-lg bg-surface-2', shown === 'yatay' ? 'aspect-video' : 'aspect-[4/5]')}>{st?.resim ? <img src={`/api/witness/${v.id}/scene/${i}?f=${shown}&r=${st.resim}`} alt="" loading="lazy" className="size-full object-cover" /> : <span className="grid size-full place-items-center text-muted"><ImageOff className="size-5" aria-hidden /></span>}</div>
                      <div className="min-w-0 flex-1 space-y-1.5">
                        <Input aria-label={t('witness.place', { n: i + 1 })} maxLength={v.sinir.yer} value={s.yer[lang]} onChange={(e) => edit(i, 'yer', e.target.value)} className="font-semibold" />
                        <Input aria-label={t('witness.year', { n: i + 1 })} maxLength={v.sinir.alt} value={s.alt[lang]} onChange={(e) => edit(i, 'alt', e.target.value)} />
                        {draft.anlatim && s.metin && <Input aria-label={t('witness.line', { n: i + 1 })} maxLength={v.sinir.metin} value={s.metin[lang]} placeholder={t('witness.lineEmpty')} onChange={(e) => edit(i, 'metin', e.target.value)} />}
                        {st?.uyari && <p className="flex items-start gap-1.5 text-[12px] text-muted"><AlertTriangle className="mt-0.5 size-3.5 shrink-0" aria-hidden />{t('witness.check', { text: st.uyari })}</p>}
                        <Button size="sm" variant="ghost" icon={RefreshCw} aria-label={t('witness.redoTitle', { n: i + 1 })} onClick={() => setRedo(i)}>{t('witness.redo')}</Button>
                      </div>
                    </li>
                  );
                })}
              </ol>
              <div className="mt-4 flex justify-end"><Button type="submit" icon={Wand2} disabled={!dirty || draft.sahneler.some((s) => LANGS.some((l) => !s.yer[l].trim()))}>{t('witness.save')}</Button></div>
            </form>
          )}
        </Card>
      </div>
      {redo !== null && <RedoDialog index={redo} scene={v.sahneler[redo]} lang={ui} onClose={() => setRedo(null)} onRun={(istek) => { const sahne = redo; setRedo(null); run({ yenile: [{ sahne, istek }] }); }} />}
    </div>
  );
}
