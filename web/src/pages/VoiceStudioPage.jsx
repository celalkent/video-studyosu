import { RefreshCw, CheckCircle2, XCircle, AudioLines } from 'lucide-react';
import { useWizardStore } from '../store/useWizardStore';
import { VoiceStudio } from '../features/create/VoiceStudio';
import { useAudioStatus } from '../features/create/useAudioStatus';
import { PROVIDERS } from '../lib/options';
import { Button } from '../components/ui/Button';
import { Card, CardHeader, Badge } from '../components/ui/Card';
import { PageHeader } from './VideosPage';
import { useT } from '../i18n';

// Voice settings for new videos (stored as the wizard's voice defaults) and the provider status.
export function VoiceStudioPage() {
  const t = useT();
  const values = useWizardStore((s) => s.values);
  const update = useWizardStore((s) => s.update);
  const { status, load, loading } = useAudioStatus();
  return (
    <div>
      <PageHeader title={t('nav.voices')} description={t('voicesPage.description')} action={<Button variant="secondary" icon={RefreshCw} loading={loading} onClick={() => load(true)}>{t('voicesPage.refresh')}</Button>} />
      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_340px]">
        <VoiceStudio values={values} update={update} embedded />
        <Card>
          <CardHeader icon={AudioLines} title={t('voicesPage.status')} description={t('voicesPage.statusDesc')} />
          <ul className="space-y-1 p-3">
            {(status?.providers || []).map((p) => (
              <li key={p.id} className="flex items-start gap-3 rounded-xl px-3 py-2.5 hover:bg-surface-2">
                {p.available ? <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-brand-600" aria-label={t('voicesPage.ready')} /> : <XCircle className="mt-0.5 size-4 shrink-0 text-muted" aria-label={t('voicesPage.unavailable')} />}
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5 text-sm font-medium">{PROVIDERS[p.id]?.label || p.label}{p.paid && <Badge tone="warn">{t('voiceStep.paid')}</Badge>}</div>
                  <p className="text-[12px] text-muted">{p.available ? t('voicesPage.ready') : p.reason}</p>
                </div>
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </div>
  );
}
