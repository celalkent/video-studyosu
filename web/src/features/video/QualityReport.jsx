import { useState } from 'react';
import { RefreshCw, ShieldCheck, ShieldAlert, ShieldX, CircleCheck, CircleAlert, CircleX, Info } from 'lucide-react';
import { Badge } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { api } from '../../lib/api';
import { toast } from '../../store/useAppStore';
import { useProjectsStore } from '../../store/useProjectsStore';
import { cn } from '../../lib/cn';
import { useT } from '../../i18n';

const TONE = { ok: 'brand', warn: 'warn', fail: 'danger' };
const HEAD = { ok: ShieldCheck, warn: ShieldAlert, fail: ShieldX };
const ROW = { ok: CircleCheck, info: Info, warn: CircleAlert, fail: CircleX };
const ROW_COLOR = { ok: 'text-brand-600', info: 'text-muted', warn: 'text-warn-800', fail: 'text-danger-600' };

// Kalite rozeti (proje kartı, toplu üretim): yalnızca sorun varsa ya da istenirse "iyi" gösterilir
export function QualityBadge({ status, showOk = false, className }) {
  const t = useT();
  if (!status || (status === 'ok' && !showOk)) return null;
  return <Badge tone={TONE[status]} icon={HEAD[status]} className={className}>{t(`qualityReport.badge.${status}`)}</Badge>;
}

// Kalite raporu: render sonrası otomatik denetimler (dosya, süre, ses, sahne kareleri, altyazı hızı, üretim notları).
// Raporu olmayan (eski) sürümde "Kalite denetimi yap" düğmesi; raporlu sürümde yeniden denetlenebilir.
export function QualityReport({ version }) {
  const t = useT();
  const [quality, setQuality] = useState(version.quality || null);
  const [busy, setBusy] = useState(false);
  const run = async () => {
    setBusy(true);
    try {
      const q = (await api(`/api/videos/${version.projectId}/v/${version.version}/quality`, { method: 'POST' })).quality;
      setQuality(q);
      useProjectsStore.getState().setVersionField(version.projectId, version.version, 'quality', q);
    } catch (e) { toast(e.message, { kind: 'error' }); } finally { setBusy(false); }
  };
  if (!quality) {
    return (
      <div className="mt-4 flex items-center justify-between gap-3 rounded-xl border border-dashed border-line p-3 text-[13px] text-muted">
        <span>{t('qualityReport.none')}</span>
        <Button size="sm" variant="secondary" icon={ShieldCheck} loading={busy} onClick={run}>{t('qualityReport.run')}</Button>
      </div>
    );
  }
  const Head = HEAD[quality.status] || ShieldAlert;
  return (
    <section className="mt-4 rounded-xl border border-line bg-surface-2/50 p-3" aria-label={t('qualityReport.title')}>
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-sm font-semibold text-ink"><Head className={cn('size-4', ROW_COLOR[quality.status])} aria-hidden />{t('qualityReport.title')}</div>
        <div className="flex items-center gap-1.5">
          <QualityBadge status={quality.status} showOk />
          <button type="button" onClick={run} disabled={busy} title={t('qualityReport.rerun')} aria-label={t('qualityReport.rerun')} className="rounded-lg p-1 text-muted hover:bg-surface-2 hover:text-ink disabled:opacity-50">
            <RefreshCw className={cn('size-3.5', busy && 'animate-spin')} aria-hidden />
          </button>
        </div>
      </div>
      <ul className="mt-2 space-y-1.5">
        {quality.checks.map((c) => {
          const Icon = ROW[c.status] || CircleAlert;
          return (
            <li key={c.id} className="flex items-start gap-2 text-[13px]">
              <Icon className={cn('mt-0.5 size-4 shrink-0', ROW_COLOR[c.status])} aria-hidden />
              <span className={c.status === 'ok' || c.status === 'info' ? 'text-muted' : 'text-ink'}>{c.message}</span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
