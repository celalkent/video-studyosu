import { useState } from 'react';
import { Megaphone, Copy, Check, Download, RefreshCw, Sparkles } from 'lucide-react';
import { api } from '../../lib/api';
import { toast } from '../../store/useAppStore';
import { useProjectsStore } from '../../store/useProjectsStore';
import { Button } from '../../components/ui/Button';
import { Card, CardHeader } from '../../components/ui/Card';
import { cn } from '../../lib/cn';
import { useT } from '../../i18n';

const TABS = ['youtube', 'tiktok', 'instagram'];

function CopyField({ label, value, multiline }) {
  const t = useT();
  const [done, setDone] = useState(false);
  const copy = async () => {
    try { await navigator.clipboard.writeText(value); setDone(true); setTimeout(() => setDone(false), 1500); } catch { toast(t('workspace.copyFailed'), { kind: 'error' }); }
  };
  return (
    <div>
      <div className="mb-1 flex items-center justify-between gap-2">
        <span className="text-[12px] font-medium text-muted">{label}</span>
        <button type="button" onClick={copy} className="inline-flex items-center gap-1 rounded-lg px-1.5 py-0.5 text-[12px] font-medium text-brand-700 hover:bg-brand-50">
          {done ? <Check className="size-3.5" aria-hidden /> : <Copy className="size-3.5" aria-hidden />}{done ? t('publish.copied') : t('publish.copy')}
        </button>
      </div>
      <div className={cn('rounded-lg border border-line bg-surface-2/60 px-3 py-2 text-[13px] text-ink', multiline && 'whitespace-pre-line')}>{value}</div>
    </div>
  );
}

// Yayın paketi: sürüm için başlık/açıklama/hashtag/etiket; platform sekmeleriyle kopyalanmaya hazır metinler
export function PublishPackage({ version }) {
  const t = useT();
  const [pkg, setPkg] = useState(version.publish || null);
  const [busy, setBusy] = useState(false);
  const make = async () => {
    setBusy(true);
    try {
      const p = (await api(`/api/videos/${version.projectId}/v/${version.version}/publish`, { method: 'POST' })).publish;
      setPkg(p);
      useProjectsStore.getState().setVersionField(version.projectId, version.version, 'publish', p);
    } catch (e) {
      toast(e.message, { kind: 'error' });
    } finally {
      setBusy(false);
    }
  };
  const base = `/api/videos/${version.projectId}/v/${version.version}`;
  return <PackageCard pkg={pkg} busy={busy} onMake={make} textUrl={`${base}/publish?format=txt`} cover={<a href={`${base}/scenes/0/thumb`} download={`kapak_v${version.version}.jpg`} className={LINK}><Download className="size-4" aria-hidden />{t('publish.downloadCover')}</a>} />;
}

const LINK = 'inline-flex h-9 items-center justify-center gap-1.5 rounded-xl border border-line bg-surface text-[13px] font-medium hover:bg-surface-2';

// Paketin görünümü; stüdyo sayfaları da kullanır (StudioPackage). fallback: paket yokken gösterilecek kısa açıklama
export function PackageCard({ pkg, busy, onMake: make, textUrl, cover = null, fallback = '', share = null }) {
  const t = useT();
  const [tab, setTab] = useState('youtube');
  const titles = pkg?.platforms.youtube.titles || (pkg ? [pkg.platforms.youtube.title] : []);
  return (
    <Card>
      <CardHeader icon={Megaphone} title={t('publish.title')} description={t('publish.description')}
        action={pkg && <button type="button" onClick={make} disabled={busy} title={t('publish.regenerate')} aria-label={t('publish.regenerate')} className="rounded-lg p-1.5 text-muted hover:bg-surface-2 hover:text-ink disabled:opacity-50"><RefreshCw className={cn('size-4', busy && 'animate-spin')} aria-hidden /></button>} />
      <div className="p-5 pt-4">
        {share && <div className="mb-4">{share}</div>}
        {!pkg ? (
          <div className="space-y-3">
            {fallback && <CopyField label={t('publish.fieldDescription')} value={fallback} multiline />}
            <Button icon={Sparkles} loading={busy} onClick={make} className="w-full">{t('publish.create')}</Button>
          </div>
        ) : (
          <div className="space-y-3">
            <div role="tablist" className="flex gap-1 rounded-xl bg-surface-2 p-1">
              {TABS.map((k) => (
                <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)} className={cn('flex-1 rounded-lg px-2 py-1.5 text-[12px] font-medium', tab === k ? 'bg-surface text-ink shadow-soft' : 'text-muted hover:text-ink')}>{t(`publish.tab.${k}`)}</button>
              ))}
            </div>
            {tab === 'youtube' && (
              <>
                {titles.map((x, i) => <CopyField key={x} label={i ? t('publish.fieldTitleOther', { n: i + 1 }) : t('publish.fieldTitle')} value={x} />)}
                <CopyField label={t('publish.fieldDescription')} value={pkg.platforms.youtube.description} multiline />
                <CopyField label={t('publish.fieldTags')} value={pkg.platforms.youtube.tags} />
              </>
            )}
            {tab === 'tiktok' && <CopyField label={t('publish.fieldCaption')} value={pkg.platforms.tiktok.caption} multiline />}
            {tab === 'instagram' && <CopyField label={t('publish.fieldCaption')} value={pkg.platforms.instagram.caption} multiline />}
            {pkg.cover && <CopyField label={t('publish.fieldCover')} value={pkg.cover} />}
            {pkg.comment && <CopyField label={t('publish.fieldComment')} value={pkg.comment} />}
            <div className={cn('grid gap-2 pt-1', cover && 'grid-cols-2')}>
              <a href={textUrl} download className={LINK}><Download className="size-4" aria-hidden />{t('publish.downloadText')}</a>
              {cover}
            </div>
            <p className="text-[12px] text-muted">{t('publish.note')}</p>
          </div>
        )}
      </div>
    </Card>
  );
}
