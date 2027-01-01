import { useCallback, useEffect, useState } from 'react';
import { CircleArrowUp, Loader2, RefreshCw, ScrollText } from 'lucide-react';
import { useUpdateStore, canUpdate } from '../../store/useUpdateStore';
import { toast, useAppStore } from '../../store/useAppStore';
import { Button } from '../../components/ui/Button';
import { Callout, Card, CardHeader } from '../../components/ui/Card';
import { Modal } from '../../components/ui/Modal';
import { cn } from '../../lib/cn';
import { useLang, useT } from '../../i18n';

// Menu row shown only when a new version can be installed from the panel
export function UpdateNotice({ collapsed }) {
  const t = useT();
  const { info, check, setPhase } = useUpdateStore();
  useEffect(() => {
    const look = () => check().catch(() => {}); // offline: no notice; Settings reports it when asked
    look();
    const id = setInterval(look, 6 * 3600_000);
    return () => clearInterval(id);
  }, [check]);
  if (!canUpdate(info)) return null;
  const label = t('update.available', { v: info.yeni.surum });
  return (
    <button type="button" onClick={() => setPhase('open')} title={collapsed ? label : undefined} aria-label={collapsed ? label : undefined}
      className={cn('mx-3 mb-3 flex h-10 items-center gap-3 rounded-xl bg-brand-400/15 px-3 text-sm font-medium text-white ring-1 ring-brand-400/40 hover:bg-brand-400/25', collapsed && 'mx-2 justify-center px-0')}>
      <CircleArrowUp className="size-[18px] shrink-0 text-brand-400" aria-hidden />{!collapsed && <span className="truncate">{label}</span>}
    </button>
  );
}

// What is new, then the update itself. While it runs the dialog cannot be closed: the panel is down.
export function UpdateDialog() {
  const t = useT();
  const lang = useLang((s) => s.lang);
  const { info, phase, error, setPhase, start } = useUpdateStore();
  const [busy, setBusy] = useState(false);
  const running = phase === 'running';
  const close = useCallback(() => { if (!running) setPhase(null); }, [running, setPhase]);
  const go = async () => { setBusy(true); await start(); setBusy(false); };
  const news = info?.yeni?.yenilikler?.[lang] || [];
  return (
    <Modal open={!!phase} onClose={close} locked={running} labelledBy="update-title" title={t(running ? 'update.running' : 'update.title', { v: info?.yeni?.surum || '' })}
      footer={running ? null : <><Button variant="secondary" onClick={close}>{t('update.later')}</Button><Button icon={CircleArrowUp} loading={busy} onClick={go} data-autofocus>{t('update.now')}</Button></>}>
      {running ? (
        <div className="flex gap-4 text-sm" role="status">
          <Loader2 className="mt-0.5 size-5 shrink-0 animate-spin text-brand-600" aria-hidden />
          <div className="space-y-2"><p className="text-ink">{t('update.runningText')}</p><p className="text-muted">{t('update.runningHelp')}</p></div>
        </div>
      ) : (
        <div className="space-y-4 text-sm">
          {news.length > 0 && <div><p className="mb-2 font-medium text-ink">{t('update.news')}</p><ul className="list-disc space-y-1.5 pl-5 text-ink">{news.map((n) => <li key={n}>{n}</li>)}</ul></div>}
          <p className="text-muted">{t('update.keeps')}</p>
          {error && <Callout tone="danger">{error}</Callout>}
        </div>
      )}
    </Modal>
  );
}

// Settings: installed version and "check now"
export function UpdateSettings() {
  const t = useT();
  const { info, check, setPhase } = useUpdateStore();
  const navigate = useAppStore((s) => s.navigate);
  const [busy, setBusy] = useState(false);
  useEffect(() => { check().catch(() => {}); }, [check]);
  const look = async () => {
    setBusy(true);
    try {
      const i = await check(true);
      if (i.ulasilamadi) toast(t('update.offline'), { kind: 'error' });
      else if (!i.yeni) toast(t('update.latest'), { kind: 'success' });
    } catch (e) { toast(e.message, { kind: 'error' }); }
    setBusy(false);
  };
  return (
    <Card>
      <CardHeader icon={CircleArrowUp} title={t('update.card')} description={info ? t('update.current', { v: info.surum }) : undefined} />
      <div className="space-y-4 p-5 pt-4">
        {info?.yeni && <Callout tone="brand" title={t('update.available', { v: info.yeni.surum })}>{t(canUpdate(info) ? 'update.keeps' : info.olur ? 'update.adminOnly' : 'update.manual')}</Callout>}
        <div className="flex flex-wrap gap-3">
          {canUpdate(info) && <Button icon={CircleArrowUp} onClick={() => setPhase('open')}>{t('update.now')}</Button>}
          <Button variant="secondary" icon={RefreshCw} loading={busy} onClick={look}>{t('update.check')}</Button>
          <Button variant="secondary" icon={ScrollText} onClick={() => navigate('/notlar')}>{t('nav.notlar')}</Button>
        </div>
      </div>
    </Card>
  );
}
