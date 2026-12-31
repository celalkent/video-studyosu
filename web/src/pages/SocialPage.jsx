import { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, Camera, Check, CircleCheck, Clock, ExternalLink, Link2, Loader2, Plus, Send, Share2, Trash2, Unlink, X } from 'lucide-react';
import { api } from '../lib/api';
import { toast } from '../store/useAppStore';
import { PageHeader, SectionHeader } from '../components/layout/PageHeader';
import { Button, IconButton } from '../components/ui/Button';
import { Badge, Callout, Card, CardHeader, Skeleton } from '../components/ui/Card';
import { EmptyState, ProgressBar } from '../components/ui/Feedback';
import { Field, Input, Segmented, Switch } from '../components/ui/Form';
import { ConfirmDialog, Modal } from '../components/ui/Modal';
import { useT, fmtDate } from '../i18n';

const GUIDE = 'https://celalkent.github.io/video-studyosu/';
const PLATFORMS = ['youtube', 'instagram'];
const NAMES = { youtube: 'YouTube', instagram: 'Instagram' };
const ICONS = { youtube: Share2, instagram: Camera };
const TONE = { onay: 'warn', bekliyor: 'info', yukleniyor: 'info', yayinda: 'brand', hata: 'danger' };
const SHAPE = { dikey: 'vertical', yatay: 'horizontal', kare: 'square' };
const LINK = 'inline-flex items-center gap-1.5 text-[13px] font-medium text-brand-700 underline underline-offset-4';

// Otomatik Yayın: hesaplar, otomatik gönderim kuralları ve yayın sırası (src/social)
export function SocialPage() {
  const t = useT();
  const [s, setS] = useState(null);
  const [error, setError] = useState('');
  const [linking, setLinking] = useState(null);
  const [removing, setRemoving] = useState(null);
  const load = useCallback(() => api('/api/social').then((r) => { setS(r); setError(''); }).catch((e) => setError(e.message)), []);
  const close = useCallback(() => setLinking(null), []);
  const live = !!s?.sira.some((x) => x.durum === 'yukleniyor' || (x.durum === 'bekliyor' && !x.zaman));
  // Google izni başka sekmede verilir: bu sekmeye dönünce hesap hemen görünsün
  useEffect(() => {
    load();
    const id = setInterval(load, live ? 2500 : 20_000);
    window.addEventListener('focus', load);
    return () => { clearInterval(id); window.removeEventListener('focus', load); };
  }, [load, live]);
  useEffect(() => { if (linking && s?.hesaplar[linking]) { setLinking(null); toast(t('social.linkedToast'), { kind: 'success' }); } }, [linking, s, t]);
  const act = async (url, method = 'POST') => { try { setS(await api(url, { method })); } catch (e) { toast(e.message, { kind: 'error' }); } };

  if (!s) {
    return (
      <div className="max-w-4xl">
        <PageHeader title={t('nav.social')} description={t('social.description')} />
        {error ? <Callout tone="danger" icon={AlertTriangle}>{error}</Callout> : <Skeleton className="h-40" />}
      </div>
    );
  }
  const open = s.sira.filter((x) => x.durum !== 'yayinda').sort((a, b) => String(a.zaman || '').localeCompare(String(b.zaman || '')));
  const done = s.sira.filter((x) => x.durum === 'yayinda').reverse();
  return (
    <div className="max-w-4xl space-y-8">
      <PageHeader title={t('nav.social')} description={t('social.description')} />
      <div className="grid gap-4 md:grid-cols-2">
        {PLATFORMS.map((p) => (
          <Card key={p}>
            <CardHeader icon={ICONS[p]} title={NAMES[p]} description={s.hesaplar[p] ? s.hesaplar[p].ad : t('social.notLinked')} action={s.hesaplar[p] && <Badge tone="brand" icon={Check}>{t('social.linked')}</Badge>} />
            <div className="p-5 pt-4">
              {s.hesaplar[p]
                ? <Button size="sm" variant="secondary" icon={Unlink} onClick={() => setRemoving(p)}>{t('social.unlink')}</Button>
                : <Button icon={Link2} onClick={() => setLinking(p)}>{t('social.link', { name: NAMES[p] })}</Button>}
            </div>
          </Card>
        ))}
      </div>

      <AutoForm key={JSON.stringify(s.oto)} oto={s.oto} linked={s.hesaplar} onSaved={setS} />

      <section>
        <SectionHeader title={t('social.queue')} description={t('social.queueDesc')} />
        {!open.length
          ? <EmptyState icon={Clock} title={t('social.emptyTitle')}>{t('social.emptyBody')}</EmptyState>
          : <ul className="space-y-3">{open.map((x) => <Item key={x.id} x={x} act={act} />)}</ul>}
      </section>
      {!!done.length && (
        <section>
          <SectionHeader title={t('social.published')} />
          <ul className="space-y-3">{done.slice(0, 50).map((x) => <Item key={x.id} x={x} act={act} />)}</ul>
        </section>
      )}

      <Modal open={linking === 'youtube'} onClose={close} title={t('social.link', { name: 'YouTube' })}><YoutubeForm /></Modal>
      <Modal open={linking === 'instagram'} onClose={close} title={t('social.link', { name: 'Instagram' })}><InstagramForm onSaved={setS} /></Modal>
      <ConfirmDialog open={!!removing} title={t('social.unlinkTitle', { name: NAMES[removing] || '' })} confirmLabel={t('social.unlink')} onClose={() => setRemoving(null)} onConfirm={() => { act(`/api/social/hesap/${removing}`, 'DELETE'); setRemoving(null); }}>{t('social.unlinkText')}</ConfirmDialog>
    </div>
  );
}

function Item({ x, act }) {
  const t = useT();
  const base = `/api/social/sira/${x.id}`;
  const busy = x.durum === 'yukleniyor';
  const facts = [NAMES[x.platform], t(`format.${SHAPE[x.format] || 'vertical'}.label`), x.dil === 'tr' ? 'Türkçe' : 'English', x.yayin || x.zaman ? fmtDate(x.yayin || x.zaman) : null];
  return (
    <Card as="li" className="p-4">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
        <div className="min-w-0 flex-1 basis-64">
          <p className="truncate text-sm font-medium text-ink">{x.baslik}</p>
          <p className="mt-0.5 text-[12px] text-muted">{facts.filter(Boolean).join(', ')}</p>
        </div>
        <Badge tone={TONE[x.durum]} icon={busy ? Loader2 : x.durum === 'yayinda' ? CircleCheck : undefined}>{t(`social.state.${x.durum}`)}</Badge>
        <div className="flex items-center gap-2">
          {x.url && <a className={LINK} href={x.url} target="_blank" rel="noreferrer">{t('social.open')}<ExternalLink className="size-3.5" aria-hidden /></a>}
          {x.durum === 'onay' && <Button size="sm" icon={Check} onClick={() => act(`${base}/onayla`)}>{t('social.approve')}</Button>}
          {['onay', 'bekliyor', 'hata'].includes(x.durum) && <Button size="sm" variant="secondary" icon={Send} onClick={() => act(`${base}/simdi`)}>{t(x.durum === 'hata' ? 'social.retry' : 'social.now')}</Button>}
          {!busy && <IconButton icon={Trash2} label={t('social.remove', { title: x.baslik })} onClick={() => act(base, 'DELETE')} />}
        </div>
      </div>
      {busy && <ProgressBar className="mt-3" value={x.ilerleme || 0} label={t('social.state.yukleniyor')} />}
      {x.hata && <p className="mt-2 text-[13px] text-danger-600">{x.hata}</p>}
    </Card>
  );
}

function Checks({ label, value, options, onChange }) {
  return (
    <fieldset>
      <legend className="mb-2 text-[13px] font-medium text-ink">{label}</legend>
      <div className="flex flex-wrap gap-x-5 gap-y-2">
        {options.map((o) => (
          <label key={o.value} className="inline-flex items-center gap-2 text-sm">
            <input type="checkbox" className="size-4 accent-brand-600" checked={value.includes(o.value)} onChange={(e) => onChange(e.target.checked ? [...value, o.value] : value.filter((v) => v !== o.value))} />
            {o.label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

function Privacy({ value, onChange }) {
  const t = useT();
  return (
    <div>
      <p className="mb-2 text-[13px] font-medium text-ink">{t('social.privacyLabel')}</p>
      <Segmented label={t('social.privacyLabel')} value={value} onChange={onChange} options={['public', 'unlisted', 'private'].map((v) => ({ value: v, label: t(`social.privacy.${v}`) }))} />
    </div>
  );
}

function AutoForm({ oto, linked, onSaved }) {
  const t = useT();
  const [f, setF] = useState(oto);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const set = (o) => { setF((x) => ({ ...x, ...o })); setError(''); };
  const any = PLATFORMS.some((p) => linked[p]);
  const dirty = JSON.stringify(f) !== JSON.stringify(oto);
  const save = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      onSaved(await api('/api/social/oto', { method: 'PUT', body: f }));
      toast(t(f.acik ? 'social.autoOn' : 'social.saved'), { kind: 'success' });
    } catch (x) { setError(x.message); }
    setBusy(false);
  };
  return (
    <Card>
      <CardHeader icon={Clock} title={t('social.auto')} description={t('social.autoDesc')} />
      <form onSubmit={save} className="space-y-5 p-5 pt-4">
        <Switch label={t('social.autoSwitch')} description={any ? t('social.autoSwitchDesc') : t('social.linkFirst')} checked={f.acik} disabled={!any && !f.acik} onChange={(acik) => set({ acik })} />
        <Switch label={t('social.ask')} description={t('social.askDesc')} checked={f.onay} onChange={(onay) => set({ onay })} />
        <div className="grid gap-5 sm:grid-cols-2">
          <Checks label={t('social.platforms')} value={f.platformlar} options={PLATFORMS.map((value) => ({ value, label: NAMES[value] }))} onChange={(platformlar) => set({ platformlar })} />
          <Checks label={t('social.languages')} value={f.diller} options={[{ value: 'tr', label: 'Türkçe' }, { value: 'en', label: 'English' }]} onChange={(diller) => set({ diller })} />
        </div>
        <fieldset>
          <legend className="mb-2 text-[13px] font-medium text-ink">{t('social.times')}</legend>
          <div className="flex flex-wrap items-center gap-2">
            {f.saatler.map((h, i) => (
              <span key={i} className="inline-flex items-center gap-1">
                <Input type="time" required aria-label={t('social.timeN', { n: i + 1 })} className="w-32" value={h} onChange={(e) => set({ saatler: f.saatler.map((y, k) => (k === i ? e.target.value : y)) })} />
                {f.saatler.length > 1 && <IconButton icon={X} label={t('social.timeRemove', { time: h })} onClick={() => set({ saatler: f.saatler.filter((_, k) => k !== i) })} />}
              </span>
            ))}
            {f.saatler.length < 12 && <Button size="sm" variant="secondary" icon={Plus} onClick={() => set({ saatler: [...f.saatler, '12:00'] })}>{t('social.timeAdd')}</Button>}
          </div>
          <p className="mt-2 text-[12px] text-muted">{t('social.timesHint')}</p>
        </fieldset>
        <Privacy value={f.gizlilik} onChange={(gizlilik) => set({ gizlilik })} />
        {error && <Callout tone="danger">{error}</Callout>}
        <Button type="submit" icon={Check} loading={busy} disabled={!dirty}>{t('common.save')}</Button>
      </form>
    </Card>
  );
}

function GuideLink({ anchor }) {
  const t = useT();
  return <a className={LINK} href={`${GUIDE}#${anchor}`} target="_blank" rel="noreferrer">{t('social.guide')}<ExternalLink className="size-3.5" aria-hidden /></a>;
}

function YoutubeForm() {
  const t = useT();
  const [f, setF] = useState({ clientId: '', clientSecret: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [url, setUrl] = useState('');
  // Google'ın indirdiği client_secret_….json dosyası iki alanı birden doldurur
  const pick = async (file) => {
    if (!file) return;
    try {
      const c = JSON.parse(await file.text()).installed;
      setF({ clientId: c.client_id, clientSecret: c.client_secret });
      setError('');
    } catch { setError(t('social.yt.badFile')); }
  };
  const go = async (e) => {
    e.preventDefault();
    setBusy(true); setError('');
    try {
      const r = await api('/api/social/youtube/baglan', { body: f });
      setUrl(r.url);
      window.open(r.url, '_blank', 'noopener');
    } catch (x) { setError(x.message); }
    setBusy(false);
  };
  return (
    <form onSubmit={go} className="space-y-4">
      <p className="text-sm text-muted">{t('social.yt.intro')}</p>
      <GuideLink anchor="youtube" />
      <Field id="yt-file" label={t('social.yt.file')} hint={t('social.yt.fileHint')}><input id="yt-file" type="file" accept=".json,application/json" className="block w-full text-sm" onChange={(e) => pick(e.target.files[0])} /></Field>
      <Field id="yt-id" label={t('social.yt.id')}><Input id="yt-id" autoComplete="off" spellCheck={false} value={f.clientId} onChange={(e) => setF({ ...f, clientId: e.target.value })} /></Field>
      <Field id="yt-secret" label={t('social.yt.secret')} error={error}><Input id="yt-secret" type="password" autoComplete="off" value={f.clientSecret} onChange={(e) => setF({ ...f, clientSecret: e.target.value })} /></Field>
      <Button type="submit" icon={ExternalLink} loading={busy} disabled={!f.clientId.trim() || !f.clientSecret.trim()}>{t('social.yt.go')}</Button>
      {url && <Callout tone="info">{t('social.yt.waiting')} <a className="underline" href={url} target="_blank" rel="noreferrer">{t('social.yt.again')}</a></Callout>}
    </form>
  );
}

function InstagramForm({ onSaved }) {
  const t = useT();
  const [f, setF] = useState({ appId: '', appSecret: '', token: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const go = async (e) => {
    e.preventDefault();
    setBusy(true); setError('');
    try { onSaved(await api('/api/social/instagram/baglan', { body: f })); } catch (x) { setError(x.message); setBusy(false); }
  };
  const field = (k, type) => (
    <Field id={`ig-${k}`} label={t(`social.ig.${k}`)} hint={t(`social.ig.${k}Hint`)}>
      <Input id={`ig-${k}`} type={type} autoComplete="off" spellCheck={false} value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} />
    </Field>
  );
  return (
    <form onSubmit={go} className="space-y-4">
      <p className="text-sm text-muted">{t('social.ig.intro')}</p>
      <GuideLink anchor="instagram" />
      {field('appId', 'text')}
      {field('appSecret', 'password')}
      {field('token', 'password')}
      {error && <Callout tone="danger">{error}</Callout>}
      <Button type="submit" icon={Link2} loading={busy} disabled={!f.appId.trim() || !f.appSecret.trim() || !f.token.trim()}>{t('social.ig.go')}</Button>
    </form>
  );
}

// Video sayfalarındaki "Yayınla" düğmesi. source: stüdyo adı (videos, ink, brand…)
export function ShareButton({ source, id, lang, format = 'dikey' }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const [s, setS] = useState(null);
  const [f, setF] = useState({ platformlar: [], gizlilik: 'public', ne: 'simdi', zaman: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const close = useCallback(() => setOpen(false), []);
  const linked = s ? PLATFORMS.filter((p) => s.hesaplar[p]) : [];
  const start = async () => {
    setOpen(true); setError('');
    try {
      const r = await api('/api/social');
      setS(r);
      setF((x) => ({ ...x, platformlar: PLATFORMS.filter((p) => r.hesaplar[p]) }));
    } catch (e) { setError(e.message); }
  };
  const send = async (e) => {
    e.preventDefault();
    setBusy(true); setError('');
    try {
      const zaman = f.ne === 'simdi' ? null : new Date(f.zaman).toISOString();
      await api('/api/social/sira', { body: { kaynak: source, video: id, dil: lang, format, platformlar: f.platformlar, gizlilik: f.gizlilik, zaman } });
      setOpen(false);
      toast(t(zaman ? 'social.scheduled' : 'social.sending'), { kind: 'success' });
    } catch (x) { setError(x.message); }
    setBusy(false);
  };
  return (
    <>
      <Button icon={Send} className="w-full" onClick={start}>{t('social.share')}</Button>
      <Modal open={open} onClose={close} title={t('social.share')} description={t('social.shareDesc')}>
        <form onSubmit={send} className="space-y-5">
          {s && !linked.length && <Callout tone="info">{t('social.linkFirst')} <a className="font-medium underline" href="#/social">{t('nav.social')}</a></Callout>}
          {!!linked.length && (
            <>
              <Checks label={t('social.platforms')} value={f.platformlar} options={linked.map((value) => ({ value, label: `${NAMES[value]} (${s.hesaplar[value].ad})` }))} onChange={(platformlar) => setF({ ...f, platformlar })} />
              {f.platformlar.includes('youtube') && <Privacy value={f.gizlilik} onChange={(gizlilik) => setF({ ...f, gizlilik })} />}
              <div>
                <p className="mb-2 text-[13px] font-medium text-ink">{t('social.when')}</p>
                <Segmented label={t('social.when')} value={f.ne} onChange={(ne) => setF({ ...f, ne })} options={[{ value: 'simdi', label: t('social.whenNow') }, { value: 'sonra', label: t('social.whenLater') }]} />
              </div>
              {f.ne === 'sonra' && <Field id="share-at" label={t('social.whenAt')} hint={t('social.timesHint')}><Input id="share-at" type="datetime-local" required value={f.zaman} onChange={(e) => setF({ ...f, zaman: e.target.value })} /></Field>}
              <Button type="submit" icon={Send} loading={busy} disabled={!f.platformlar.length || (f.ne === 'sonra' && !f.zaman)}>{t(f.ne === 'simdi' ? 'social.share' : 'social.schedule')}</Button>
            </>
          )}
          {error && <Callout tone="danger">{error}</Callout>}
        </form>
      </Modal>
    </>
  );
}
