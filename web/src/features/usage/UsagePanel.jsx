import { useEffect, useState } from 'react';
import { HardDrive, Eraser, Box, Sparkles, ShieldCheck, Megaphone } from 'lucide-react';
import { api } from '../../lib/api';
import { toast } from '../../store/useAppStore';
import { useProjectsStore } from '../../store/useProjectsStore';
import { Card, CardHeader, Skeleton } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { ConfirmDialog } from '../../components/ui/Modal';
import { fmtMinutes } from '../../lib/stats';
import { useT, fmtNumber } from '../../i18n';

// Uzun süreler saat olarak: 19779 sn → "5 sa 30 dk"
const fmtLong = (sec) => (sec >= 3600 ? `${Math.floor(sec / 3600)} sa ${Math.round((sec % 3600) / 60)} dk` : fmtMinutes(sec));
export const fmtBytes = (b) => (b >= 1073741824 ? `${(b / 1073741824).toFixed(1)} GB` : b >= 1048576 ? `${Math.round(b / 1048576)} MB` : `${Math.max(0, Math.round(b / 1024))} KB`);

function Row({ icon: Icon, label, value, note }) {
  return (
    <li className="flex items-start gap-3 py-2.5">
      <Icon className="mt-0.5 size-4 shrink-0 text-brand-600" aria-hidden />
      <div className="min-w-0 flex-1">
        <div className="text-[13px] text-muted">{label}</div>
        {note && <div className="text-[12px] text-muted/80">{note}</div>}
      </div>
      <div className="text-sm font-semibold tabular-nums text-ink">{value}</div>
    </li>
  );
}

// Kullanım ve depolama: disk, temizlenebilir alan (eski sürümlerin video dosyaları), yapay zekâ denemeleri,
// 3B render süresi, kalite özeti ve yayın paketleri. Temizlik sürüm kaydını silmez; en son sürüme dokunmaz.
export function UsagePanel() {
  const t = useT();
  const [u, setU] = useState(null);
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const load = () => api('/api/usage').then(setU).catch(() => setU(false));
  useEffect(() => { load(); }, []);
  const prune = async () => {
    setBusy(true);
    try {
      const r = await api('/api/usage/prune', { body: { keep: 1 } });
      toast(t('usage.pruned', { n: r.count, size: fmtBytes(r.freed) }), { kind: 'success' });
      setConfirm(false);
      load();
      useProjectsStore.getState().refresh();
    } catch (e) {
      toast(e.message, { kind: 'error' });
    } finally {
      setBusy(false);
    }
  };
  if (u === false) return null;
  return (
    <Card className="mb-8">
      <CardHeader icon={HardDrive} title={t('usage.title')} description={t('usage.description')} />
      <div className="px-5 pb-5">
        {!u ? <Skeleton className="mt-4 h-40" /> : (
          <div className="grid gap-x-8 sm:grid-cols-2">
            <ul className="divide-y divide-line">
              <Row icon={HardDrive} label={t('usage.disk')} value={fmtBytes(u.diskBytes)} note={t('usage.diskNote', { n: u.projects, v: u.versions })} />
              <Row icon={Eraser} label={t('usage.reclaimable')} value={fmtBytes(u.reclaimableBytes)} note={u.prunableVersions ? t('usage.reclaimableNote', { n: u.prunableVersions }) : t('usage.nothingToPrune')} />
              <Row icon={Box} label={t('usage.render3d')} value={fmtLong(u.render3dSeconds)} note={t('usage.videoTotal', { m: fmtMinutes(u.videoSeconds) })} />
            </ul>
            <ul className="divide-y divide-line">
              <Row icon={Sparkles} label={t('usage.aiAttempts')} value={fmtNumber(u.aiAttempts)} note={t('usage.aiNote')} />
              <Row icon={ShieldCheck} label={t('usage.quality')} value={`${u.quality.ok} / ${u.quality.warn} / ${u.quality.fail}`} note={t('usage.qualityNote', { none: u.quality.none })} />
              <Row icon={Megaphone} label={t('usage.publish')} value={fmtNumber(u.publishPackages)} />
            </ul>
          </div>
        )}
        {u && (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
            <p className="max-w-xl text-[12px] text-muted">{t('usage.pruneHint')}</p>
            <Button size="sm" variant="secondary" icon={Eraser} disabled={!u.prunableVersions} onClick={() => setConfirm(true)}>{t('usage.prune')}</Button>
          </div>
        )}
      </div>
      <ConfirmDialog open={confirm} title={t('usage.pruneTitle')} confirmLabel={t('usage.prune')} onConfirm={prune} onClose={() => setConfirm(false)} busy={busy}>
        {u ? t('usage.pruneBody', { n: u.prunableVersions, size: fmtBytes(u.reclaimableBytes) }) : null}
      </ConfirmDialog>
    </Card>
  );
}
