import { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, ArrowLeft, ArrowRight, BookOpen, Check, Clock, DoorOpen, Download, Eye, ImageOff, Languages, MapPin, MonitorSmartphone, Pencil, Play, RefreshCw, ShieldCheck, Sun, Trash2, Users, Wand2, X } from 'lucide-react';
import { api } from '../lib/api';
import { fmtDate } from '../lib/options';
import { toast, useAppStore } from '../store/useAppStore';
import { Button } from '../components/ui/Button';
import { Badge, Callout, Card, CardHeader, Skeleton } from '../components/ui/Card';
import { Field, Input, Segmented, Switch, Textarea } from '../components/ui/Form';
import { ProgressBar } from '../components/ui/Feedback';
import { ConfirmDialog, Modal } from '../components/ui/Modal';
import { PageHeader, SectionHeader } from '../components/layout/PageHeader';
import { StudioPackage } from '../features/video/StudioPackage';
import { cn } from '../lib/cn';
import { t, useT, useLang, fmtPercent, fmtSec } from '../i18n';
import { LANG_LABEL, SourcePicker, VoicePicker, ofSource, useJob } from './InkPage';

// Tarih Tanığı: tür ve konu → konuya özel sorular → olay zinciriyle birlikte taslak → onay → ekran kartında üretilen resim ve hareket → yer adı, yıl, ortam sesi; istenirse anlatım ve müzik.
const DEFAULT_VOICES = { tr: 'ahmet', en: 'andrew' };
const TYPE_ICON = { gizli: DoorOpen, halk: Users, olay: Clock, gun: Sun, yer: MapPin }, NARRATED = 'halk'; // halk türünde anlatım kapatılamaz
// Ölçülen: sahne başına iki resim, hareket ve büyütme yaklaşık 11 dakika; yazım, denetim ve birleştirme 10 dakika
const minutes = (n, formats) => Math.ceil(((n * 11 + 10) * formats) / 5) * 5, howLong = (min) => (min < 60 ? t('witness.minutes', { m: min }) : min % 60 ? t('witness.hoursMinutes', { h: Math.floor(min / 60), m: min % 60 }) : t('witness.hours', { h: min / 60 }));
const FORMATS = ['dikey', 'yatay'], LANGS = ['tr', 'en'], IDEAS = ['anadolu', 'istanbul', 'misir', 'ipekyolu', 'icatlar', 'denizciler'];
const fileUrl = (v, kind, key, extra = '') => `/api/witness/${v.id}/${kind}?f=${key}&v=${encodeURIComponent(v.updated_at)}${extra}`;
const label = (key) => `${key.slice(0, 2).toUpperCase()} · ${t(`brand.format.${key.slice(3)}`)}`;

export function WitnessPage({ id }) {
  return id ? <Detail id={id} /> : <Overview />;
}

function Progress({ job, onCancel }) {
  useT();
  const open = ['arastirma', 'plan', 'mantik', 'secim', 'kontrol', 'ses', 'paket'].includes(job.status), min = job.kalan == null ? null : Math.max(1, Math.ceil(job.kalan / 60));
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
  const [form, setForm] = useState({ v: { tur: 'gizli', konu: '', not: '', dil: 'ikisi', format: 'dikey', anlatim: true, muzik: false, sesler: null }, sorular: null, cevaplar: [] }); // iş hata verirse yazılanlar kaybolmasın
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
      {data && !data.hazir && <Callout tone="warn" icon={AlertTriangle} className="mb-6">{t('witness.notReady')} <a href="#/ozellikler" className="font-medium underline underline-offset-2">{t('extras.goto')}</a></Callout>}
      <Card className="p-5 sm:p-6">{job ? <Progress job={job} onCancel={cancel} /> : <Creator data={data} form={form} setForm={setForm} onStart={(body) => start('/api/witness', body)} />}</Card>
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
                    <span className="text-[12px] text-muted">{fmtSec(v.sure)}{v.videolar.length ? ` · ${v.videolar.map(label).join(' + ')}` : ''}{v.tur && <span className="block">{t(`witness.type.${v.tur}.name`)}</span>}{(v.taslak || v.karar.length > 0 || v.yarim) && <span className="block font-medium text-ink">{t(v.taslak ? 'witness.draft' : v.karar.length ? 'witness.needsYou' : 'witness.partial')}</span>}<span className="block">{fmtDate(v.created_at)}</span></span>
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

// Sesli anlatım ve müzik anahtarları; ses seçimi yalnız anlatım açıkken görünür. value: { anlatim, muzik, sesler: { tr, en } }; sesler null: sunucu anlatıcıya uygun ücretsiz sesi seçer (yalnız auto ile)
function SoundOptions({ voices, langs, value, onChange, tur, auto = false }) {
  useT();
  const mine = !!value.sesler, source = voices[langs[0]].find((x) => x.id === value.sesler?.[langs[0]])?.kaynak || 'edge';
  const setSource = (k) => onChange({ sesler: Object.fromEntries(LANGS.map((l) => { const list = ofSource(voices[l], k); return [l, (list.find((x) => x.id === DEFAULT_VOICES[l]) || list[0]).id]; })) });
  return (
    <div className="space-y-5">
      <div className="grid gap-4 sm:grid-cols-2">
        {tur === NARRATED ? <div><p className="text-[13px] font-medium">{t('ink.narration')}</p><p className="mt-0.5 text-[12px] text-muted">{t('witness.narrationAlways')}</p></div> : <Switch checked={value.anlatim} onChange={(anlatim) => onChange({ anlatim })} label={t('ink.narration')} description={t(value.anlatim ? 'witness.narrationOn' : 'witness.narrationOff')} />}
        <Switch checked={value.muzik} onChange={(muzik) => onChange({ muzik })} label={t('ink.music')} description={t('witness.musicDesc')} />
      </div>
      {value.anlatim && auto && (
        <div className="space-y-2">
          <p className="text-[13px] font-medium">{t('witness.voiceTitle')}</p>
          <Segmented label={t('witness.voiceTitle')} value={mine ? 'mine' : 'auto'} onChange={(k) => onChange({ sesler: k === 'mine' ? DEFAULT_VOICES : null })} options={[{ value: 'auto', label: t('witness.voiceAuto') }, { value: 'mine', label: t('witness.voiceMine') }]} />
          {!mine && <p className="text-[12px] text-muted">{t('witness.voiceAutoHint')}</p>}
        </div>
      )}
      {value.anlatim && mine && <SourcePicker value={source} onChange={setSource} />}
      {value.anlatim && mine && langs.map((l) => (
        <div key={l} className="space-y-2">
          <p className="text-[13px] font-medium">{t('ink.voiceOf', { lang: LANG_LABEL[l] })}</p>
          <VoicePicker lang={l} voices={ofSource(voices[l], source)} value={value.sesler[l]} onChange={(id) => onChange({ sesler: { ...value.sesler, [l]: id } })} />
        </div>
      ))}
    </div>
  );
}

function TypePicker({ value, onChange }) {
  useT();
  return (
    <fieldset>
      <legend className="mb-2 text-[13px] font-medium">{t('witness.typeTitle')}</legend>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
        {Object.entries(TYPE_ICON).map(([k, Icon]) => (
          <label key={k} className={cn('flex cursor-pointer flex-col gap-1.5 rounded-xl border p-3.5 transition-colors focus-within:ring-2 focus-within:ring-brand-600', value === k ? 'border-brand-600 bg-brand-50' : 'border-line hover:bg-surface-2')}>
            <input type="radio" name="witness-type" value={k} checked={value === k} onChange={() => onChange(k)} className="sr-only" />
            <Icon className={cn('size-5', value === k ? 'text-brand-700' : 'text-muted')} aria-hidden />
            <span className="text-[14px] font-semibold">{t(`witness.type.${k}.name`)}</span>
            <span className="text-[12px] leading-snug text-muted">{t(`witness.type.${k}.desc`)}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

// Konuya özel sorular. cevaplar[i]: '' = sen karar ver; { metin } = kullanıcının kendi sözü
function Questions({ list, value: a, onChange, onBack, onDone }) {
  useT();
  const put = (i, x) => onChange(a.map((y, k) => (k === i ? x : y)));
  return (
    <form className="space-y-6" onSubmit={(e) => { e.preventDefault(); onDone(list.map((q, i) => ({ soru: q.soru, cevap: (a[i]?.metin ?? a[i]).trim() }))); }}>
      <div><h2 className="text-base font-semibold">{t('witness.questionsTitle')}</h2><p className="mt-0.5 text-[13px] text-muted">{t('witness.questionsDesc')}</p></div>
      {list.map((q, i) => {
        const own = typeof a[i] === 'object', chip = (on) => cn('cursor-pointer rounded-xl border px-3.5 py-2 text-[13px] transition-colors focus-within:ring-2 focus-within:ring-brand-600', on ? 'border-brand-600 bg-brand-50 font-medium text-brand-800' : 'border-line hover:bg-surface-2');
        return (
          <fieldset key={q.soru}>
            <legend className="mb-2 text-[14px] font-medium">{i + 1}. {q.soru}</legend>
            <div className="flex flex-wrap gap-2">
              {[...q.secenekler, ''].map((s) => <label key={s || '-'} className={chip(!own && a[i] === s)}><input type="radio" name={`witness-q${i}`} checked={!own && a[i] === s} onChange={() => put(i, s)} className="sr-only" />{s || t('witness.youDecide')}</label>)}
              <label className={chip(own)}><input type="radio" name={`witness-q${i}`} checked={own} onChange={() => put(i, { metin: '' })} className="sr-only" />{t('witness.ownAnswer')}</label>
            </div>
            {own && <Input aria-label={q.soru} autoFocus maxLength={200} value={a[i].metin} placeholder={t('witness.ownAnswerPlaceholder')} onChange={(e) => put(i, { metin: e.target.value })} className="mt-2" />}
          </fieldset>
        );
      })}
      <div className="flex flex-wrap justify-between gap-3"><Button variant="ghost" icon={ArrowLeft} onClick={onBack}>{t('witness.back')}</Button><Button type="submit" size="lg" icon={Wand2}>{t('witness.makeDraft')}</Button></div>
    </form>
  );
}

function Creator({ data, form, setForm, onStart }) {
  useT();
  const ui = useLang((s) => s.lang) === 'en' ? 'en' : 'tr', [asking, setAsking] = useState(false), [askError, setAskError] = useState('');
  const { v, sorular } = form, put = (patch) => setForm((x) => ({ ...x, ...patch })), set = (patch) => setForm((x) => ({ ...x, v: { ...x.v, ...patch } }));
  const ok = v.konu.trim().length > 2 && !!data?.hazir, n = data?.sahne || 9, min = minutes(n, v.format === 'ikisi' ? 2 : 1), body = () => ({ ...v, konu: v.konu.trim(), not: v.not.trim() });
  const ask = async () => { setAskError(''); setAsking(true); try { const { konu, not, tur } = body(); const { sorular: L } = await api('/api/witness/sorular', { body: { konu, not, tur, dil: ui } }); put({ sorular: L, cevaplar: L.map(() => '') }); } catch (e) { setAskError(e.message); } finally { setAsking(false); } };
  if (sorular) return <Questions list={sorular} value={form.cevaplar} onChange={(cevaplar) => put({ cevaplar })} onBack={() => put({ sorular: null })} onDone={(cevaplar) => onStart({ ...body(), cevaplar })} />;
  return (
    <form className="space-y-6" onSubmit={(e) => { e.preventDefault(); if (ok && !asking) ask(); }}>
      <TypePicker value={v.tur} onChange={(tur) => set({ tur, ...(tur === NARRATED ? { anlatim: true } : {}) })} />
      <Field id="witness-topic" label={t('ink.topic')} hint={t('witness.topicHint')}><Input id="witness-topic" maxLength={300} value={v.konu} placeholder={t('witness.topicPlaceholder')} onChange={(e) => set({ konu: e.target.value })} /></Field>
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-[13px] text-muted">{t('ink.ideas')}</span>
        {IDEAS.map((k) => <Button key={k} type="button" size="sm" variant="secondary" onClick={() => set({ konu: t(`witness.idea.${k}`) })}>{t(`witness.idea.${k}`)}</Button>)}
      </div>
      <Field id="witness-note" label={t('real.note')}><Input id="witness-note" maxLength={400} value={v.not} placeholder={t('witness.notePlaceholder')} onChange={(e) => set({ not: e.target.value })} /></Field>
      <div className="flex flex-wrap gap-x-8 gap-y-4">
        <div className="space-y-2"><p className="text-[13px] font-medium">{t('brand.formatTitle')}</p><Segmented label={t('brand.formatTitle')} value={v.format} onChange={(format) => set({ format })} options={[...FORMATS, 'ikisi'].map((k) => ({ value: k, label: t(`brand.format.${k}`) }))} /></div>
        <div className="space-y-2"><p className="text-[13px] font-medium">{t('ink.language')}</p><Segmented label={t('ink.language')} value={v.dil} onChange={(dil) => set({ dil })} options={[{ value: 'ikisi', label: t('ink.both') }, { value: 'tr', label: 'Türkçe' }, { value: 'en', label: 'English' }]} /></div>
      </div>
      {data?.voices && <SoundOptions voices={data.voices} langs={v.dil === 'ikisi' ? LANGS : [v.dil]} value={v} onChange={set} tur={v.tur} auto />}
      {askError && <Callout tone="danger" icon={AlertTriangle}><p>{askError}</p><Button className="mt-3" size="sm" variant="secondary" onClick={() => onStart(body())}>{t('witness.skipQuestions')}</Button></Callout>}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <p className="flex max-w-xl items-start gap-2 text-[12px] text-muted"><ShieldCheck className="mt-0.5 size-4 shrink-0 text-brand-600" aria-hidden />{t('witness.free', { n, time: howLong(min) })}</p>
        <Button type="submit" size="lg" icon={ArrowRight} loading={asking} disabled={!ok || asking}>{t(asking ? 'witness.asking' : 'witness.next')}</Button>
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

// Sahnenin açıkladığı halka: ne oldu, neden, nasıl
function Explains({ link, lang }) {
  useT();
  return (
    <div>
      <dt className="text-[12px] font-medium text-muted">{t('witness.explains')}</dt>
      <dd className="space-y-1">
        <p className="font-medium">{link.ne[lang]}{!link.kesin && <span className="ml-2 text-[12px] font-normal text-muted">{t('witness.uncertain')}</span>}</p>
        <p><span className="text-muted">{t('witness.because')}</span> {link.neden[lang]}</p>
        <p><span className="text-muted">{t('witness.how')}</span> {link.nasil[lang]}</p>
      </dd>
    </div>
  );
}
// Taslağın güvenilirliği: kapanmayan boşluklar, yapılamayan araştırma ya da denetim, kaynaklar
function StoryCheck({ v, lang }) {
  useT();
  if (!v.zincir) return null; const links = [...new Set(v.zincir.halkalar.flatMap((h) => h.kaynak))], name = (u) => { try { const x = new URL(u); return `${x.hostname.replace(/^www\./, '')}${decodeURI(x.pathname).replace(/\/$/, '')}`; } catch { return u; } };
  return (
    <div className="mt-4 space-y-3">
      {v.eksik.length > 0 && <Callout tone="warn" icon={AlertTriangle}><p className="font-medium">{t('witness.gapsTitle')}</p><ul className="mt-1 list-disc space-y-0.5 pl-5">{v.eksik.map((e) => <li key={`${e.sahne}${e.ne.tr}`}>{t('witness.gap', { n: e.sahne, text: e.ne[lang] })}</li>)}</ul></Callout>}
      {!v.zincir.arastirildi && <Callout tone="warn" icon={AlertTriangle}>{t('witness.notResearched')}</Callout>}
      {v.denetlendi === false && <Callout tone="warn" icon={AlertTriangle}>{t('witness.notChecked')}</Callout>}
      {links.length > 0 && <details className="text-[13px]"><summary className="cursor-pointer font-medium"><BookOpen className="mr-1.5 inline size-4 text-brand-600" aria-hidden />{t('witness.sources', { n: links.length })}</summary><ul className="mt-2 space-y-1 pl-6">{links.map((u) => <li key={u}><a href={u} target="_blank" rel="noreferrer noopener" title={u} className="break-all text-brand-700 underline underline-offset-2">{name(u)}</a></li>)}</ul></details>}
    </div>
  );
}

// Onay bekleyen taslak: hiçbir görüntü üretilmeden önce sahneler okunur, düzeltilir ya da baştan istenir
function Draft({ v, ui, back, error, job, start, cancel }) {
  useT();
  const [draft, setDraft] = useState(() => draftOf(v)), [lang, setLang] = useState(v.istenen.diller.includes(ui) ? ui : v.istenen.diller[0]), [istek, setIstek] = useState('');
  const edit = (i, field, text) => setDraft((d) => ({ ...d, sahneler: d.sahneler.map((s, k) => (k === i ? { ...s, [field]: { ...s[field], [lang]: text } } : s)) })), time = howLong(minutes(v.sahneler.length, v.istenen.formatlar.length)), telling = ['arastirma', 'plan', 'mantik'].includes(job?.status), [writing, setWriting] = useState(false), making = !!job && !telling && !writing;
  useEffect(() => { if (!job) setWriting(false); else if (telling) setWriting(true); }, [job, telling]); // cümleler taslak yazılırken de onaydan sonra da hazırlanabilir
  const change = (e) => { e.preventDefault(); if (istek.trim().length > 2) start(`/api/witness/${v.id}/taslak`, { istek: istek.trim(), sahneler: draft.sahneler }); };
  return (
    <div>
      <PageHeader title={v.baslik[ui]} description={v.konu} action={back} />
      {error && <Callout tone="danger" icon={AlertTriangle} className="mb-4">{error}</Callout>}
      <Card className="pb-5">
        <CardHeader icon={Pencil} title={t(making ? 'witness.makingTitle' : 'witness.draftTitle')} description={t(making ? 'witness.makingDesc' : 'witness.draftDesc')} action={v.tur && <Badge tone="brand" icon={TYPE_ICON[v.tur]}>{t(`witness.type.${v.tur}.name`)}</Badge>} />
        {job ? <div className="p-5"><Progress job={job} onCancel={cancel} /></div> : (
          <div className="mt-3 px-5">
            {v.istenen.diller.length > 1 && <Segmented label={t('witness.textLang')} value={lang} onChange={setLang} options={v.istenen.diller.map((l) => ({ value: l, label: LANG_LABEL[l] }))} />}
            <StoryCheck v={v} lang={lang} />
            <ol className="mt-3 divide-y divide-line/70">
              {draft.sahneler.map((s, i) => (
                <li key={i} className="grid gap-x-6 gap-y-3 py-5 md:grid-cols-2">
                  <div className="space-y-2">
                    <p className="text-[12px] font-medium text-muted">{t('witness.sceneOf', { n: i + 1, total: v.sahneler.length })}{v.sahneler[i].doruk ? ` · ${t('witness.climax')}` : ''}</p>
                    <Input aria-label={t('witness.place', { n: i + 1 })} maxLength={v.sinir.yer} value={s.yer[lang]} onChange={(e) => edit(i, 'yer', e.target.value)} className="font-semibold" />
                    <Input aria-label={t('witness.year', { n: i + 1 })} maxLength={v.sinir.alt} value={s.alt[lang]} onChange={(e) => edit(i, 'alt', e.target.value)} />
                    {draft.anlatim && s.metin && <Textarea rows={2} aria-label={t('witness.line', { n: i + 1 })} maxLength={v.sinir.metin} value={s.metin[lang]} placeholder={t('witness.lineEmpty')} onChange={(e) => edit(i, 'metin', e.target.value)} className="min-h-0 [field-sizing:content]" />}
                  </div>
                  <dl className="space-y-2 text-[14px] leading-snug md:pt-6">
                    <div><dt className="text-[12px] font-medium text-muted">{t('witness.seen')}</dt><dd>{v.sahneler[i].goster?.[lang]}</dd></div>
                    {v.zincir?.halkalar[v.sahneler[i].halka - 1] && <Explains link={v.zincir.halkalar[v.sahneler[i].halka - 1]} lang={lang} />}
                    <div><dt className="text-[12px] font-medium text-muted">{t('witness.why')}</dt><dd>{v.sahneler[i].neden?.[lang]}</dd></div>
                  </dl>
                </li>
              ))}
            </ol>
            <form onSubmit={change} className="flex flex-wrap items-end gap-3 border-t border-line/70 pt-5">
              <Field id="witness-change" label={t('witness.changeTitle')} hint={t('witness.changeHint')} className="min-w-64 flex-1"><Input id="witness-change" maxLength={400} value={istek} placeholder={t('witness.changePlaceholder')} onChange={(e) => setIstek(e.target.value)} /></Field>
              <Button type="submit" variant="secondary" icon={RefreshCw} disabled={istek.trim().length < 3}>{t('witness.rewrite')}</Button>
            </form>
            <div className="mt-6 flex flex-wrap items-center justify-between gap-4 rounded-xl bg-surface-2 p-4">
              <p className="max-w-xl text-[13px] text-muted">{t('witness.approveHint', { n: v.sahneler.length, time })}</p>
              <Button size="lg" icon={Check} disabled={draft.sahneler.some((s) => LANGS.some((l) => !s.yer[l].trim()))} onClick={() => start(`/api/witness/${v.id}/onay`, draft)}>{t('witness.approve')}</Button>
            </div>
          </div>
        )}
      </Card>
    </div>
  );
}

// Üç turda düzelmeyen sahneler: video birleşmeden önce kullanıcı karar verir
function Decide({ v, ui, onRun }) {
  useT();
  const [pick, setPick] = useState({}), [wish, setWish] = useState({}), done = v.karar.every((i) => pick[i]);
  const send = () => onRun({ kabul: v.karar.filter((i) => pick[i] === 'keep'), yenile: v.karar.filter((i) => pick[i] === 'redo').map((i) => ({ sahne: i, istek: (wish[i] || '').trim() })) });
  return (
    <Card className="mb-6 p-5">
      <h2 className="text-base font-semibold">{t('witness.askTitle')}</h2><p className="mt-0.5 text-[13px] text-muted">{t('witness.askDesc')}</p>
      <ul className="mt-4 grid gap-5 lg:grid-cols-2">
        {v.karar.map((i) => (
          <li key={i} className="flex gap-4">
            {v.istenen.formatlar.filter((f) => v.sahneler[i].durum[f]?.kotu).map((f) => { const s = v.sahneler[i].durum[f], img = `/api/witness/${v.id}/scene/${i}?f=${f}&r=${s.resim}`, box = cn('shrink-0 self-start rounded-xl bg-black object-cover', f === 'yatay' ? 'aspect-video w-52' : 'aspect-[9/16] w-32'); return s.klip ? <video key={f} src={`/api/witness/${v.id}/clip/${i}?f=${f}&r=${s.klip}`} poster={img} controls muted playsInline className={box} /> : <img key={f} src={img} alt="" className={box} />; })}
            <div className="min-w-0 flex-1 space-y-2.5">
              <p className="text-[14px] font-semibold">{i + 1}. {v.sahneler[i].yer[ui]}</p>
              <p className="text-[13px] text-muted">{Object.values(v.sahneler[i].durum).find((s) => s.kotu)?.uyari}</p>
              <Segmented size="sm" label={t('witness.askChoice', { n: i + 1 })} value={pick[i] || ''} onChange={(x) => setPick((p) => ({ ...p, [i]: x }))} options={[{ value: 'keep', label: t('witness.keepScene') }, { value: 'redo', label: t('witness.redo') }]} />
              {pick[i] === 'redo' && <Input aria-label={t('witness.wish')} maxLength={400} value={wish[i] || ''} placeholder={t('witness.wish')} onChange={(e) => setWish((w) => ({ ...w, [i]: e.target.value }))} />}
            </div>
          </li>
        ))}
      </ul>
      <div className="mt-5 flex justify-end"><Button icon={Check} disabled={!done} onClick={send}>{t('witness.askApply')}</Button></div>
    </Card>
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
  if (v.taslak) return <Draft key={v.updated_at} v={v} ui={ui} back={back} error={error} job={job} start={start} cancel={cancel} />;
  const run = (body) => start(`/api/witness/${v.id}/render`, body), edit = (i, field, text) => setDraft((d) => ({ ...d, sahneler: d.sahneler.map((s, k) => (k === i ? { ...s, [field]: { ...s[field], [lang]: text } } : s)) }));
  const wide = key.endsWith('yatay'), shown = key ? key.slice(3) : v.istenen.formatlar[0], newLang = LANGS.find((l) => !v.istenen.diller.includes(l)), newFormat = FORMATS.find((f) => !v.istenen.formatlar.includes(f)), dirty = JSON.stringify(draft) !== JSON.stringify(draftOf(v));
  return (
    <div>
      <PageHeader title={v.baslik[ui]} description={v.konu} action={back} />
      {error && <Callout tone="danger" icon={AlertTriangle} className="mb-4">{error}</Callout>}
      <Callout tone="warn" icon={AlertTriangle} className="mb-6">{t('witness.factCheck')}</Callout>
      {v.karar.length > 0 && !job && <Decide key={v.updated_at} v={v} ui={ui} onRun={run} />}
      <div className={cn('grid items-start gap-6', wide ? 'xl:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]' : 'lg:grid-cols-[320px_minmax(0,1fr)]')}>
        <div className="space-y-4 lg:sticky lg:top-4">
          {v.videolar.length > 1 && <div className="flex flex-wrap gap-2">{v.videolar.map((k) => <Button key={k} size="sm" variant={k === key ? 'primary' : 'secondary'} aria-pressed={k === key} onClick={() => setKey(k)}>{label(k)}</Button>)}</div>}
          {key && <video key={`${v.updated_at}${key}`} src={fileUrl(v, 'video', key)} poster={fileUrl(v, 'poster', key)} controls playsInline className={cn('w-full rounded-2xl bg-black', wide ? 'aspect-video' : 'aspect-[9/16]')} />}
          {key && <div className="flex items-center justify-between gap-3"><Badge tone="brand" icon={Eye}>{label(key)}</Badge><a href={fileUrl(v, 'video', key, '&download=1')} download className="inline-flex items-center gap-2 rounded-xl bg-brand-600 px-4 py-2 text-sm font-medium text-white hover:bg-brand-700"><Download className="size-4" aria-hidden />{t('ink.download')}</a></div>}
          {v.yarim && !v.karar.length && !job && <Callout tone="info" icon={Play}><p>{t('witness.partialText')}</p><Button className="mt-3" size="sm" icon={Play} onClick={() => run({})}>{t('witness.resume')}</Button></Callout>}
          {newLang && <Button variant="secondary" className="w-full" icon={Languages} disabled={!!job} onClick={() => run({ dil: newLang })}>{t('witness.addLang', { lang: LANG_LABEL[newLang] })}</Button>}
          {newFormat && <Button variant="secondary" className="w-full" icon={MonitorSmartphone} disabled={!!job} onClick={() => run({ format: newFormat })}>{t(`brand.make.${newFormat}`)}</Button>}
          {key && <StudioPackage base={`/api/witness/${v.id}`} lang={key.slice(0, 2)} format={key.slice(3)} text={v.aciklama[key.slice(0, 2)]} busy={!!job} />}
        </div>
        <Card className="pb-5">
          <CardHeader icon={Pencil} title={t('brand.scenes')} description={t('witness.scenesDesc')} />
          {job ? <div className="p-5"><Progress job={job} onCancel={cancel} /></div> : (
            <form className="mt-3 px-5" onSubmit={(e) => { e.preventDefault(); run(draft); }}>
              <div className="mb-5 border-b border-line/70 pb-5"><SoundOptions voices={v.voices} langs={v.istenen.diller} value={draft} onChange={(patch) => setDraft((d) => ({ ...d, ...patch }))} tur={v.tur} /></div>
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
                        {draft.anlatim && s.metin && <Textarea rows={2} aria-label={t('witness.line', { n: i + 1 })} maxLength={v.sinir.metin} value={s.metin[lang]} placeholder={t('witness.lineEmpty')} onChange={(e) => edit(i, 'metin', e.target.value)} className="min-h-0 [field-sizing:content]" />}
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
