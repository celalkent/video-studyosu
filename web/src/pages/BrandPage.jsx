import { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, ArrowLeft, Copy, Download, KeyRound, Languages, Megaphone, MonitorSmartphone, Pencil, ShieldCheck, Shuffle, Star, Trash2, Wand2, X } from 'lucide-react';
import { api } from '../lib/api';
import { fmtDate } from '../lib/options';
import { toast, useAppStore } from '../store/useAppStore';
import { Button } from '../components/ui/Button';
import { Badge, Callout, Card, CardHeader, Skeleton } from '../components/ui/Card';
import { Counter, Field, Input, Segmented, Switch, Textarea } from '../components/ui/Form';
import { ProgressBar } from '../components/ui/Feedback';
import { ConfirmDialog, Modal } from '../components/ui/Modal';
import { PageHeader, SectionHeader } from '../components/layout/PageHeader';
import { cn } from '../lib/cn';
import { t, useT, useLang, fmtPercent, fmtSec } from '../i18n';
import { LANG_LABEL, Narration, SourcePicker, VoicePicker, ofSource, useJob } from './InkPage';

// Marka Stüdyosu: site adresi → site gezilir → senaryo (Claude) → anlatım → gerçek ekran görüntüleriyle tanıtım videosu.
const FORMATS = ['dikey', 'yatay'], KINDS = ['tanitim', 'dert', 'nasil', 'ozellik', 'sss'], LOOKS = ['enerjik', 'sade', 'sinematik', 'afis'];
const fileUrl = (v, kind, f, extra = '') => `/api/brand/${v.id}/${kind}?f=${f}&v=${encodeURIComponent(v.updated_at)}${extra}`;

export function BrandPage({ id }) {
  return id ? <Detail id={id} /> : <Overview />;
}

function Progress({ job, onCancel }) {
  useT();
  const open = ['plan', 'translate'].includes(job.status);
  return (
    <div className="space-y-4" aria-busy="true">
      <div aria-live="polite">
        <p className="font-semibold">{job.adimlar > 1 && !['site', 'plan'].includes(job.status) ? `${job.adim}/${job.adimlar} · ` : ''}{t(`brand.stage.${job.status}`)}{open ? '' : ` · ${fmtPercent(job.progress)}`}</p>
        <p className="mt-0.5 text-[13px] text-muted">{job.konu}</p>
      </div>
      <ProgressBar value={open ? null : job.progress} label={t('brand.progress')} />
      <div className="flex items-center justify-between gap-3">
        <p className="text-[12px] text-muted">{t(`brand.stageHint.${job.status}`)} {t('ink.canLeave')}</p>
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
  const load = useCallback(() => api('/api/brand').then(setData).catch((e) => setLoadError(e.message)), []);
  useEffect(() => { load(); }, [load]);
  const done = useCallback((id) => navigate(`/brand/${id}`), [navigate]);
  const { job, error, start, cancel } = useJob(done, 'brand');
  const remove = async () => {
    try { await api(`/api/brand/${del.id}`, { method: 'DELETE' }); toast(t('brand.deleted')); setDel(null); load(); } catch (e) { toast(e.message, { kind: 'error' }); }
  };
  const problem = error || loadError;
  return (
    <div>
      <PageHeader title={t('nav.brand')} description={t('brand.description')} />
      {problem && <Callout tone="danger" icon={AlertTriangle} className="mb-6">{problem}</Callout>}
      <Card className="p-5 sm:p-6">{job ? <Progress job={job} onCancel={cancel} /> : <Creator topicTab={!!data?.konuSekmesi} voices={data?.voices} seconds={data?.seconds || [30, 45, 60, 90]} sites={data?.sites} onSites={(sites) => setData((d) => ({ ...d, sites }))} onStart={(body) => start('/api/brand', body)} />}</Card>
      <section className="mt-10">
        <SectionHeader title={t('brand.library')} />
        {!data ? !loadError && <Skeleton className="h-56 rounded-2xl" /> : !data.videos.length ? <p className="text-sm text-muted">{t('brand.empty')}</p> : (
          <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {data.videos.map((v) => {
              const f = v.formatlar.includes('yatay') ? 'yatay' : 'dikey';
              return (
                <li key={v.id}>
                  <Card className="flex h-full flex-col overflow-hidden">
                    <button type="button" onClick={() => navigate(`/brand/${v.id}`)} className="block w-full text-left">
                      <img src={fileUrl(v, 'poster', f)} alt="" loading="lazy" className="aspect-video w-full bg-surface-2 object-cover" />
                      <span className="block px-4 pt-3 text-[14px] leading-snug font-semibold">{v.baslik}</span>
                    </button>
                    <div className="mt-auto flex items-center justify-between gap-2 px-4 pt-2 pb-3">
                      <span className="text-[12px] text-muted">{v.host} · {v.dil.toUpperCase()} · {fmtSec(v.sure)}<span className="block">{t(`brand.kind.${v.tur}`)} · {t(`brand.look.${v.tarz}`)}</span><span className="block">{v.formatlar.map((x) => t(`brand.format.${x}`)).join(' + ')} · {fmtDate(v.created_at)}</span></span>
                      <Button size="sm" variant="ghost" icon={Trash2} aria-label={t('ink.deleteAria', { name: v.baslik })} onClick={() => setDel(v)} />
                    </div>
                  </Card>
                </li>
              );
            })}
          </ul>
        )}
      </section>
      <ConfirmDialog open={!!del} title={t('brand.deleteTitle')} confirmLabel={t('common.delete')} onClose={() => setDel(null)} onConfirm={remove}>{t('brand.deleteText', { name: del?.baslik })}</ConfirmDialog>
    </div>
  );
}

// Kayıtlı siteler: tıklayınca adres kutusuna yazılır
const pathOf = (u) => { try { return new URL(u).pathname.replace(/\/+$/, ''); } catch { return ''; } };
const bare = (u) => { try { const x = new URL(/^https?:\/\//i.test(u.trim()) ? u.trim() : `https://${u.trim()}`); return x.hostname.replace(/^www\./, '') + pathOf(x.href); } catch { return u.trim(); } };
const readable = (s) => { const h = new URL(s.url).hostname; return s.url.replace(h, (h.startsWith('www.') ? 'www.' : '') + s.host); }; // xn--… yerine okunur ad
// Site sahibinin kendi bot kalkanına ekleyeceği kod: istek doğru anahtarı taşıyorsa kalkan atlanır
const SNIPPETS = {
  next: (h, k) => `// .env: STUDYO_ANAHTAR=${k}\n// middleware.ts (${t('brand.key.nextNote')})\nfunction isStudio(req: NextRequest) {\n  const a = req.headers.get('${h}') ?? '';\n  const b = process.env.STUDYO_ANAHTAR ?? '';\n  if (!b || a.length !== b.length) return false;\n  let d = 0;\n  for (let i = 0; i < b.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);\n  return d === 0;\n}\n\nexport function middleware(req: NextRequest) {\n  const studio = isStudio(req);\n  if (!studio) {\n    // ${t('brand.key.shieldHere')}\n  }\n  // ${t('brand.key.rest')}\n}`,
  node: (h, k) => `const crypto = require('crypto');\n// .env: STUDYO_ANAHTAR=${k}\nfunction isStudio(req) {\n  const a = Buffer.from(String(req.headers['${h}'] || ''));\n  const b = Buffer.from(process.env.STUDYO_ANAHTAR || '');\n  return b.length > 0 && a.length === b.length && crypto.timingSafeEqual(a, b);\n}\n\nif (isStudio(req)) return next();`,
  php: (h, k) => `// .env: STUDYO_ANAHTAR=${k}\n$beklenen = getenv('STUDYO_ANAHTAR') ?: '';\n$gelen = $_SERVER['HTTP_${h.toUpperCase().replace(/-/g, '_')}'] ?? '';\n$studyo = $beklenen !== '' && hash_equals($beklenen, $gelen);\n\nif (!$studyo) {\n  // ${t('brand.key.shieldHere')}\n}`,
};
function KeyDialog({ site, onClose, onSites }) {
  useT();
  const [k, setK] = useState(null), [kind, setKind] = useState('next'), [busy, setBusy] = useState(false);
  const call = async (method) => { setBusy(true); try { const r = await api(`/api/brand/sites/${site.id}/key`, { method }); setK(r); onSites(r.sites); } catch (e) { toast(e.message, { kind: 'error' }); } finally { setBusy(false); } };
  useEffect(() => { api(`/api/brand/sites/${site.id}/key`).then(setK).catch((e) => toast(e.message, { kind: 'error' })); }, [site.id]);
  const copy = async (text) => { try { await navigator.clipboard.writeText(text); toast(t('ink.copied')); } catch (e) { toast(e.message, { kind: 'error' }); } };
  const code = k?.anahtar ? SNIPPETS[kind](k.baslik, k.anahtar) : '';
  return (
    <Modal open onClose={onClose} title={t('brand.key.title')} description={site.host} className="sm:max-w-2xl" footer={k?.anahtar && <><Button variant="ghost" disabled={busy} onClick={() => call('DELETE')}>{t('brand.key.remove')}</Button><Button variant="secondary" disabled={busy} onClick={() => call('POST')}>{t('brand.key.renew')}</Button></>}>
      <div className="space-y-4 text-[13px]">
        <p className="text-muted">{t('brand.key.about')}</p>
        {k && !k.anahtar && <Button icon={KeyRound} disabled={busy} onClick={() => call('POST')}>{t('brand.key.create')}</Button>}
        {code && (
          <>
            <p>{t('brand.key.steps')}</p>
            <div className="flex flex-wrap items-center justify-between gap-2"><Segmented label={t('brand.key.language')} value={kind} onChange={setKind} options={[{ value: 'next', label: 'Next.js' }, { value: 'node', label: 'Node.js' }, { value: 'php', label: 'PHP' }]} /><Button size="sm" variant="secondary" icon={Copy} onClick={() => copy(code)}>{t('ink.copy')}</Button></div>
            <pre className="scrollbar-thin overflow-x-auto rounded-xl bg-forest-950 p-4 text-[12px] leading-relaxed text-white">{code}</pre>
            <p className="flex items-start gap-2 text-[12px] text-muted"><ShieldCheck className="mt-0.5 size-4 shrink-0 text-brand-600" aria-hidden />{t('brand.key.secret')}</p>
          </>
        )}
      </div>
    </Modal>
  );
}
function SavedSites({ sites, url, onPick, onSites }) {
  useT();
  const [busy, setBusy] = useState(false), [keySite, setKeySite] = useState(null), closeKey = useCallback(() => setKeySite(null), []);
  const typed = /^\S+\.\S{2,}$/.test(url.trim()), known = sites.some((s) => bare(s.url) === bare(url));
  const send = async (work, done) => { setBusy(true); try { onSites((await work()).sites); toast(done); } catch (e) { toast(e.message, { kind: 'error' }); } finally { setBusy(false); } };
  return (
    <div>
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <p className="flex items-center gap-1.5 text-[13px] font-medium"><Star className="size-4 text-brand-600" aria-hidden />{t('brand.sites')}</p>
        {typed && !known && <Button type="button" size="sm" variant="secondary" icon={Star} disabled={busy} onClick={() => send(() => api('/api/brand/sites', { method: 'POST', body: { url: url.trim() } }), t('brand.siteSaved'))}>{t('brand.saveSite')}</Button>}
      </div>
      {!sites.length ? <p className="text-[12px] text-muted">{t('brand.sitesEmpty')}</p> : (
        <ul className="flex flex-wrap gap-2">
          {sites.map((s) => {
            const on = bare(s.url) === bare(url);
            return (
              <li key={s.id} className={cn('flex max-w-full items-center rounded-xl border transition-colors', on ? 'border-brand-500 bg-brand-50' : 'border-line hover:border-line-strong')}>
                <button type="button" aria-pressed={on} title={s.url} onClick={() => onPick(readable(s))} className="flex min-w-0 items-center gap-2.5 py-2 pl-2.5 text-left">
                  <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-brand-600 text-[13px] font-semibold text-white" style={s.renk ? { background: s.renk, textShadow: '0 0 3px rgba(0,0,0,.55)' } : undefined} aria-hidden>{(s.ad || s.host).charAt(0).toUpperCase()}</span>
                  <span className="min-w-0"><span className="block max-w-52 truncate text-[13px] font-semibold">{s.ad || s.host}</span><span className="block max-w-52 truncate text-[12px] text-muted">{s.host}{pathOf(s.url)}</span></span>
                </button>
                <button type="button" title={t('brand.key.title')} aria-label={t('brand.key.open', { name: s.ad || s.host })} onClick={() => setKeySite(s)} className={cn('ml-1 grid size-9 shrink-0 place-items-center hover:text-ink', s.anahtarli ? 'text-brand-600' : 'text-muted')}><KeyRound className="size-4" aria-hidden /></button>
                <button type="button" disabled={busy} aria-label={t('brand.removeSite', { name: s.ad || s.host })} onClick={() => send(() => api(`/api/brand/sites/${s.id}`, { method: 'DELETE' }), t('brand.siteRemoved'))} className="grid size-9 shrink-0 place-items-center text-muted hover:text-ink"><X className="size-4" aria-hidden /></button>
              </li>
            );
          })}
        </ul>
      )}
      {keySite && <KeyDialog site={keySite} onClose={closeKey} onSites={onSites} />}
    </div>
  );
}

// Görünüm: örnek karesiyle seçilir. auto: "her videoda değişsin" seçeneği de çıkar
function LookPicker({ value, onChange, auto = false, compact = false }) {
  useT();
  const lang = useLang((s) => s.lang), options = auto ? ['otomatik', ...LOOKS] : LOOKS;
  return (
    <div role="radiogroup" aria-label={t('brand.look.label')} className={cn('grid grid-cols-2 gap-2.5', compact ? 'sm:grid-cols-4' : 'sm:grid-cols-3 lg:grid-cols-5')}>
      {options.map((k) => (
        <button key={k} type="button" role="radio" aria-checked={value === k} onClick={() => onChange(k)} className={cn('overflow-hidden rounded-xl border text-left transition-colors', value === k ? 'border-brand-500 bg-brand-50 ring-1 ring-brand-500' : 'border-line hover:border-line-strong')}>
          {k === 'otomatik' ? <span className="grid aspect-video w-full place-items-center bg-surface-2 text-brand-600"><Shuffle className="size-6" aria-hidden /></span> : <img src={`/brand/${k}-${lang === 'en' ? 'en' : 'tr'}.jpg`} alt="" loading="lazy" className="aspect-video w-full object-cover" />}
          <span className="block px-2.5 pt-2 pb-2.5"><span className="block text-[13px] font-semibold">{t(`brand.look.${k}`)}</span>{!compact && <span className="mt-0.5 block text-[12px] leading-snug text-muted">{t(`brand.lookHint.${k}`)}</span>}</span>
        </button>
      ))}
    </div>
  );
}

const MAX_TOPIC = 120, MAX_FEATURE = 600;
function Creator({ topicTab, seconds, voices, sites, onSites, onStart }) {
  useT();
  const uiLang = useLang((s) => s.lang);
  const [v, setV] = useState({ tur: 'tanitim', tarz: 'otomatik', konu: '', ozellik: '', url: '', not: '', sure: 45, dil: 'ikisi', format: 'dikey', muzik: true, anlatim: true, altyazi: true, kaynak: 'edge', sesler: { edge: { tr: 'ahmet', en: 'andrew' }, elevenlabs: { tr: 'fusun', en: 'christina' } } });
  const set = (patch) => setV((x) => ({ ...x, ...patch }));
  const focused = topicTab && v.tur === 'ozellik'; // bu tür yalnız bu özelliğin açık olduğu hesaplarda görünür
  const ok = /^\S+\.\S{2,}$/.test(v.url.trim()) && (!focused || !!v.ozellik.trim());
  const langs = v.dil === 'ikisi' ? (uiLang === 'en' ? ['en', 'tr'] : ['tr', 'en']) : [v.dil];
  return (
    <form className="space-y-6" onSubmit={(e) => { e.preventDefault(); if (ok) onStart({ url: v.url.trim(), tur: v.tur, tarz: v.tarz, ...(focused ? { konu: v.konu.trim(), ozellik: v.ozellik.trim() } : { not: v.not.trim() }), sure: v.sure, dil: v.dil, format: v.format, muzik: v.muzik, anlatim: v.anlatim, altyazi: v.altyazi, sesler: v.sesler[v.kaynak] }); }}>
      <div className="space-y-2">
        <p className="text-[13px] font-medium">{t('brand.kind.label')}</p>
        <Segmented label={t('brand.kind.label')} className="max-w-full flex-wrap" value={v.tur} onChange={(tur) => set({ tur })} options={KINDS.filter((k) => topicTab || k !== 'ozellik').map((k) => ({ value: k, label: t(`brand.kind.${k}`) }))} />
        <p className="text-[12px] text-muted">{t(`brand.kindHint.${v.tur}`)}</p>
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Field id="brand-url" label={t('brand.url')} hint={t(focused ? 'brand.topic.urlHint' : 'brand.urlHint')}><Input id="brand-url" inputMode="url" autoComplete="url" maxLength={500} value={v.url} placeholder="www.ornek.com" onChange={(e) => set({ url: e.target.value })} /></Field>
        {focused ? (
          <>
            <Field id="brand-topic" label={t('brand.topic.topic')} hint={t('brand.topic.topicHint')}><Input id="brand-topic" maxLength={MAX_TOPIC} value={v.konu} placeholder={t('brand.topic.topicPlaceholder')} onChange={(e) => set({ konu: e.target.value })} /></Field>
            <Field id="brand-feature" className="lg:col-span-2" label={t('brand.topic.feature')} hint={t('brand.topic.featureHint')} counter={<Counter value={v.ozellik.length} max={MAX_FEATURE} />}><Textarea id="brand-feature" rows={3} required maxLength={MAX_FEATURE} value={v.ozellik} placeholder={t('brand.topic.featurePlaceholder')} onChange={(e) => set({ ozellik: e.target.value })} /></Field>
          </>
        ) : <Field id="brand-note" label={t('brand.note')} hint={t('brand.noteHint')}><Input id="brand-note" maxLength={400} value={v.not} placeholder={t('brand.notePlaceholder')} onChange={(e) => set({ not: e.target.value })} /></Field>}
      </div>
      {sites && <SavedSites sites={sites} url={v.url} onPick={(url) => set({ url })} onSites={onSites} />}
      <div className="space-y-2"><p className="text-[13px] font-medium">{t('brand.look.label')}</p><LookPicker auto value={v.tarz} onChange={(tarz) => set({ tarz })} /></div>
      <div className="flex flex-wrap gap-x-8 gap-y-4">
        <div className="space-y-2"><p className="text-[13px] font-medium">{t('ink.duration')}</p><Segmented label={t('ink.duration')} value={v.sure} onChange={(sure) => set({ sure })} options={seconds.map((s) => ({ value: s, label: fmtSec(s) }))} /></div>
        <div className="space-y-2"><p className="text-[13px] font-medium">{t('brand.formatTitle')}</p><Segmented label={t('brand.formatTitle')} value={v.format} onChange={(format) => set({ format })} options={[...FORMATS, 'ikisi'].map((k) => ({ value: k, label: t(`brand.format.${k}`) }))} /></div>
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
      <div className="grid gap-4 sm:grid-cols-2">
        <Switch checked={v.muzik} onChange={(muzik) => set({ muzik })} label={t('ink.music')} description={t('ink.musicDesc')} />
        <Switch checked={v.altyazi} onChange={(altyazi) => set({ altyazi })} label={t('brand.captions')} description={t('brand.captionsDesc')} />
      </div>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <p className="flex max-w-xl items-start gap-2 text-[12px] text-muted"><ShieldCheck className="mt-0.5 size-4 shrink-0 text-brand-600" aria-hidden />{t('brand.rights')}</p>
        <Button type="submit" size="lg" icon={Wand2} disabled={!ok}>{t('ink.create')}</Button>
      </div>
    </form>
  );
}

function Detail({ id }) {
  useT();
  const navigate = useAppStore((s) => s.navigate);
  const [v, setV] = useState(null);
  const [draft, setDraft] = useState(null);
  const [format, setFormat] = useState('');
  const [loadError, setLoadError] = useState('');
  const load = useCallback(() => api(`/api/brand/${id}`).then((x) => { setV(x); setFormat((f) => (x.formatlar.includes(f) ? f : x.formatlar[0])); setDraft({ tarz: x.tarz, muzik: x.muzik, anlatim: x.anlatim, altyazi: x.altyazi, ses: x.ses, cekimler: x.cekimler.map(({ metin, baslik }) => ({ metin, baslik })) }); }).catch((e) => setLoadError(e.message)), [id]);
  useEffect(() => { load(); }, [load]);
  const done = useCallback((made) => (made === id ? load() : navigate(`/brand/${made}`)), [id, load, navigate]);
  const { job, error, start, cancel } = useJob(done, 'brand');

  const back = <Button variant="ghost" icon={ArrowLeft} onClick={() => navigate('/brand')}>{t('nav.brand')}</Button>;
  if (loadError) return <div><PageHeader title={t('nav.brand')} action={back} /><Callout tone="danger" icon={AlertTriangle}>{loadError}</Callout></div>;
  if (!v) return <div className="space-y-5"><Skeleton className="h-16 rounded-2xl" /><Skeleton className="h-96 rounded-2xl" /></div>;
  const source = v.voices.find((x) => x.id === draft.ses)?.kaynak || 'edge';
  const missing = FORMATS.find((f) => !v.formatlar.includes(f));
  const edit = (i, patch) => setDraft((d) => ({ ...d, cekimler: d.cekimler.map((c, k) => (k === i ? { ...c, ...patch } : c)) }));
  const copy = async () => { try { await navigator.clipboard.writeText(v.aciklama); toast(t('ink.copied')); } catch (e) { toast(e.message, { kind: 'error' }); } };
  return (
    <div>
      <PageHeader title={v.baslik} description={[v.host, t(`brand.kind.${v.tur}`), v.konu || v.ozellik].filter(Boolean).join(' · ')} action={back} />
      {error && <Callout tone="danger" icon={AlertTriangle} className="mb-4">{error}</Callout>}
      <Callout tone="warn" icon={AlertTriangle} className="mb-6">{t('brand.factCheck')}</Callout>
      {v.atlanan.length > 0 && <Callout tone="warn" icon={KeyRound} className="mb-6">{t('brand.key.skipped', { pages: v.atlanan.join(', ') })}</Callout>}
      <div className={cn('grid items-start gap-6', format === 'yatay' ? 'xl:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]' : 'lg:grid-cols-[320px_minmax(0,1fr)]')}>
        <div className="space-y-4 lg:sticky lg:top-4">
          {v.formatlar.length > 1 && <Segmented label={t('brand.formatTitle')} value={format} onChange={setFormat} options={v.formatlar.map((k) => ({ value: k, label: t(`brand.format.${k}`) }))} />}
          <video key={`${v.updated_at}${format}`} src={fileUrl(v, 'video', format)} poster={fileUrl(v, 'poster', format)} controls playsInline className={cn('w-full rounded-2xl bg-black', format === 'yatay' ? 'aspect-video' : 'aspect-[9/16]')} />
          <div className="flex items-center justify-between gap-3">
            <Badge tone="brand" icon={Megaphone}>{t(`brand.format.${format}`)} · {fmtSec(v.sure)}</Badge>
            <a href={fileUrl(v, 'video', format, '&download=1')} download className="inline-flex items-center gap-2 rounded-xl bg-brand-600 px-4 py-2 text-sm font-medium text-white hover:bg-brand-700"><Download className="size-4" aria-hidden />{t('ink.download')}</a>
          </div>
          {missing && <Button variant="secondary" className="w-full" icon={MonitorSmartphone} disabled={!!job} onClick={() => start(`/api/brand/${v.id}/format`, { format: missing })}>{t(`brand.make.${missing}`)}</Button>}
          {v.diger.map((x) => <Button key={x.id} variant="secondary" className="w-full" icon={Languages} onClick={() => navigate(`/brand/${x.id}`)}>{t('ink.openLang', { lang: LANG_LABEL[x.dil] })}</Button>)}
          {!v.diger.length && <Button variant="secondary" className="w-full" icon={Languages} disabled={!!job} onClick={() => start(`/api/brand/${v.id}/translate`, {})}>{t(v.dil === 'tr' ? 'ink.makeEn' : 'ink.makeTr')}</Button>}
          {v.aciklama && (
            <Card className="p-4">
              <div className="flex items-center justify-between gap-2"><h2 className="text-[14px] font-semibold">{t('ink.descriptionTitle')}</h2><Button size="sm" variant="ghost" icon={Copy} onClick={copy}>{t('ink.copy')}</Button></div>
              <p className="mt-1 text-[13px] whitespace-pre-line text-muted">{v.aciklama}</p>
            </Card>
          )}
        </div>
        <Card className="pb-5">
          <CardHeader icon={Pencil} title={t('brand.scenes')} description={t('brand.scenesDesc')} />
          {job ? <div className="p-5"><Progress job={job} onCancel={cancel} /></div> : (
            <form className="mt-3 px-5" onSubmit={(e) => { e.preventDefault(); start(`/api/brand/${v.id}/render`, draft); }}>
              <div className="mb-5 space-y-2"><p className="text-[13px] font-medium">{t('brand.look.label')}</p><LookPicker compact value={draft.tarz} onChange={(tarz) => setDraft((d) => ({ ...d, tarz }))} /><p className="text-[12px] text-muted">{t('brand.look.change')}</p></div>
              <div className="mb-4"><Narration value={draft.anlatim} onChange={(anlatim) => setDraft((d) => ({ ...d, anlatim }))}>
              <div className="mb-4"><SourcePicker value={source} onChange={(k) => setDraft((d) => ({ ...d, ses: ofSource(v.voices, k).some((x) => x.id === v.ses) ? v.ses : ofSource(v.voices, k)[0].id }))} /></div>
              <div className="mb-4 space-y-2"><p className="text-[13px] font-medium">{t('ink.voiceOf', { lang: LANG_LABEL[v.dil] })}</p><VoicePicker lang={v.dil} voices={ofSource(v.voices, source)} value={draft.ses} onChange={(ses) => setDraft((d) => ({ ...d, ses }))} /></div>
              </Narration></div>
              <ol className="divide-y divide-line/70">
                {draft.cekimler.map((c, i) => (
                  <li key={i} className="grid gap-1.5 py-3 sm:grid-cols-[8.5rem_minmax(0,1fr)]">
                    <span className="pt-2 text-[13px] text-muted">{i + 1}. {t(`brand.scene.${v.cekimler[i].tip}`)}</span>
                    <div className="space-y-1.5">
                      {v.cekimler[i].baslik && <Input aria-label={t('brand.titleOf', { n: i + 1 })} maxLength={60} value={c.baslik} onChange={(e) => edit(i, { baslik: e.target.value })} className="font-semibold" />}
                      <Input aria-label={t('ink.line', { n: i + 1 })} maxLength={170} value={c.metin} onChange={(e) => edit(i, { metin: e.target.value })} />
                    </div>
                  </li>
                ))}
              </ol>
              <p className="mt-2 text-[12px] text-muted">{t('brand.starHint')}</p>
              <div className="mt-4 flex flex-wrap items-center justify-between gap-4">
                <div className="flex flex-wrap gap-6">
                  <Switch checked={draft.muzik} onChange={(muzik) => setDraft((d) => ({ ...d, muzik }))} label={t('ink.music')} />
                  <Switch checked={draft.altyazi} onChange={(altyazi) => setDraft((d) => ({ ...d, altyazi }))} label={t('brand.captions')} />
                </div>
                <Button type="submit" icon={Wand2}>{t('ink.rerender')}</Button>
              </div>
            </form>
          )}
        </Card>
      </div>
    </div>
  );
}
