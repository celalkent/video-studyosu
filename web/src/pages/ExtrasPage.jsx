import { useCallback, useEffect, useState } from 'react';
import { AudioLines, Check, Download, ExternalLink, Eye, KeyRound, PenLine, Square } from 'lucide-react';
import { PageHeader } from '../components/layout/PageHeader';
import { Badge, Callout, Card, CardHeader, Skeleton } from '../components/ui/Card';
import { Button } from '../components/ui/Button';
import { Field, Input } from '../components/ui/Form';
import { toast } from '../store/useAppStore';
import { api } from '../lib/api';
import { useT, fmtNumber, fmtPercent } from '../i18n';

const ELEVEN_KEYS = 'https://elevenlabs.io/app/settings/api-keys';
const gb = (n) => fmtNumber(n / 1e9, { maximumFractionDigits: 1, minimumFractionDigits: 1 });

// Ek Özellikler (#/ozellikler): optional installs, run by the server (src/ekOzellikler.js).
// One runs at a time; it goes on when this page is closed.
export function ExtrasPage() {
  const t = useT();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const look = useCallback(async () => {
    try { setData(await api('/api/ozellikler')); setError(''); } catch (e) { setError(e.message); }
  }, []);
  useEffect(() => { look(); }, [look]);
  const job = data?.is, running = job?.durum === 'suruyor';
  useEffect(() => {
    if (!running) return undefined;
    const id = setInterval(look, 1500);
    return () => clearInterval(id);
  }, [running, look]);
  const send = async (url, opts) => {
    try { const r = await api(url, opts); if (r.claude) setData(r); return true; } catch (e) { toast(e.message, { kind: 'error' }); return false; }
  };
  const shared = { data, running, job, send };
  const g = data?.goruntu;
  return (
    <div className="max-w-3xl">
      <PageHeader title={t('nav.ozellikler')} description={t('extras.description')} />
      {error && <Callout tone="danger" className="mb-6">{error}</Callout>}
      {data && !data.yonetici && <Callout tone="warn" className="mb-6">{t('extras.adminOnly')}</Callout>}
      {!data ? !error && <div className="space-y-6">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-36" />)}</div> : (
        <div className="space-y-6">
          <Extra kind="claude" icon={PenLine} {...shared} />
          <Extra kind="konusma" icon={AudioLines} {...shared} />
          <Extra kind="goruntu" icon={Eye} {...shared} blocked={!g.hazir && !(data.windows && g.uygun)}
            note={g.hazir ? null : data.windows && g.uygun ? t('extras.goruntu.fits', { card: g.kart.ad, free: fmtNumber(Math.floor(g.bos / 1e9)) }) : t(g.kart ? 'extras.goruntu.small' : 'extras.goruntu.noCard', { card: g.kart?.ad || '' })} />
          <ElevenLabs {...shared} />
        </div>
      )}
    </div>
  );
}

function Extra({ kind, icon, data, running, job, send, blocked, note }) {
  const t = useT();
  const x = data[kind], mine = job?.tur === kind ? job : null, active = mine?.durum === 'suruyor';
  const [busy, setBusy] = useState(false);
  const act = async (url, opts) => { setBusy(true); await send(url, opts); setBusy(false); };
  const label = kind === 'claude' ? 'extras.connect' : x.yarim || mine?.durum === 'durdu' || mine?.durum === 'hata' ? 'extras.resume' : 'extras.install';
  return (
    <Card as="section" aria-labelledby={`x-${kind}`}>
      <CardHeader icon={icon} title={<span id={`x-${kind}`}>{t(`extras.${kind}.title`)}</span>} description={t(`extras.${kind}.text`)}
        action={<Badge tone={x.hazir ? 'brand' : 'neutral'} icon={x.hazir ? Check : undefined}>{t(x.hazir ? (kind === 'claude' ? 'extras.connected' : 'extras.ready') : active ? 'extras.running' : x.yarim ? 'extras.partial' : kind === 'claude' ? 'extras.notConnected' : 'extras.off')}</Badge>} />
      <div className="space-y-4 p-5 pt-4">
        <p className="text-[13px] text-muted">{t(`extras.${kind}.cost`)}{note ? ` ${note}` : ''}</p>
        {active && (kind === 'claude' ? <ClaudeLogin job={mine} send={send} /> : <Progress job={mine} />)}
        {mine?.durum === 'hata' && <Callout tone="danger" title={t('extras.failed')}>{mine.hata}</Callout>}
        {active ? <Button variant="secondary" icon={Square} loading={busy} onClick={() => act('/api/ozellikler/is', { method: 'DELETE' })}>{t(kind === 'claude' ? 'extras.cancel' : 'extras.stop')}</Button>
          : !x.hazir && data.yonetici && !blocked && (
            <div className="flex flex-wrap items-center gap-3">
              <Button icon={kind === 'claude' ? ExternalLink : Download} loading={busy} disabled={running} onClick={() => act(`/api/ozellikler/${kind}`, { method: 'POST' })}>{t(label)}</Button>
              {running && <span className="text-[13px] text-muted">{t('extras.wait')}</span>}
            </div>
          )}
      </div>
    </Card>
  );
}

function Progress({ job }) {
  const t = useT();
  const pct = job.toplam ? Math.min(100, (job.n / job.toplam) * 100) : 0;
  const min = job.kalan === null ? null : Math.max(1, Math.round(job.kalan / 60));
  const left = min === null ? '' : min >= 60 ? t('extras.leftHours', { h: Math.floor(min / 60), m: min % 60 }) : t('extras.leftMinutes', { m: min });
  const step = job.adim === 'aciliyor' || job.adim === 'denetleniyor' ? t(`extras.step.${job.adim}`) : '';
  return (
    <div>
      <div className="h-2.5 overflow-hidden rounded-full bg-surface-2" role="progressbar" aria-label={t('extras.running')} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(pct)}>
        <div className="h-full rounded-full bg-brand-600 transition-[width] duration-700" style={{ width: `${Math.max(pct, 1)}%` }} />
      </div>
      <p className="mt-2 flex flex-wrap justify-between gap-x-4 text-[13px] tabular-nums">
        <span className="font-medium text-ink">{job.toplam ? `${fmtPercent(Math.floor(pct))} · ${t('extras.size', { done: gb(job.n), total: gb(job.toplam) })}` : t('extras.starting')}</span>
        <span className="text-muted">{step || left}</span>
      </p>
      <p className="mt-2 text-[13px] text-muted">{t('extras.background')}</p>
    </div>
  );
}

// Sign-in opens in the browser by itself; the link and the code box are for when it does not finish there
function ClaudeLogin({ job, send }) {
  const t = useT();
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (e) => {
    e.preventDefault(); setBusy(true);
    if (await send('/api/ozellikler/kod', { body: { kod: code } })) setCode('');
    setBusy(false);
  };
  if (job.adim !== 'giris') return <p role="status" className="text-sm text-ink">{t('extras.claude.installing')}</p>;
  return (
    <div className="space-y-4 rounded-xl border border-line bg-surface-2/60 p-4 text-sm">
      <p role="status" className="text-ink">{t('extras.claude.browser')}</p>
      {job.baglanti && <p><a href={job.baglanti} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 font-medium text-brand-700 underline-offset-4 hover:underline"><ExternalLink className="size-4" aria-hidden />{t('extras.claude.open')}</a></p>}
      <form onSubmit={submit} className="flex flex-wrap items-end gap-3">
        <Field id="claude-kod" label={t('extras.claude.code')} error={job.hata === 'kod' ? t('extras.claude.badCode') : undefined} className="min-w-56 flex-1">
          <Input id="claude-kod" value={code} onChange={(e) => setCode(e.target.value)} autoComplete="off" spellCheck={false} />
        </Field>
        <Button type="submit" variant="secondary" loading={busy} disabled={!code.trim()}>{t('extras.claude.send')}</Button>
      </form>
    </div>
  );
}

function ElevenLabs({ data, send }) {
  const t = useT();
  const x = data.elevenlabs;
  const [key, setKey] = useState('');
  const [busy, setBusy] = useState(false);
  const save = async (anahtar) => {
    setBusy(true);
    if (await send('/api/ozellikler/elevenlabs', { method: 'PUT', body: { anahtar } })) { setKey(''); toast(t(anahtar ? 'extras.elevenlabs.saved' : 'extras.elevenlabs.removed'), { kind: 'success' }); }
    setBusy(false);
  };
  return (
    <Card as="section" aria-labelledby="x-eleven">
      <CardHeader icon={KeyRound} title={<span id="x-eleven">{t('extras.elevenlabs.title')}</span>} description={t('extras.elevenlabs.text')}
        action={<Badge tone={x.hazir ? 'brand' : 'neutral'} icon={x.hazir ? Check : undefined}>{t(x.hazir ? 'extras.connected' : 'extras.notConnected')}</Badge>} />
      <div className="space-y-4 p-5 pt-4">
        <p className="text-[13px] text-muted">{t('extras.elevenlabs.cost')} <a href={ELEVEN_KEYS} target="_blank" rel="noopener noreferrer" className="font-medium text-brand-700 underline-offset-4 hover:underline">{t('extras.elevenlabs.get')}</a></p>
        {data.yonetici && (
          <form onSubmit={(e) => { e.preventDefault(); save(key); }} className="flex flex-wrap items-end gap-3">
            <Field id="eleven" label={x.hazir ? t('extras.elevenlabs.change', { hint: x.ipucu }) : t('extras.elevenlabs.key')} className="min-w-56 flex-1">
              <Input id="eleven" type="password" value={key} onChange={(e) => setKey(e.target.value)} autoComplete="off" />
            </Field>
            <Button type="submit" loading={busy} disabled={!key.trim()}>{t('extras.save')}</Button>
            {x.hazir && <Button variant="ghost" disabled={busy} onClick={() => save('')}>{t('extras.remove')}</Button>}
          </form>
        )}
      </div>
    </Card>
  );
}
