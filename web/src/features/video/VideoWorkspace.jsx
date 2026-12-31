import { useEffect, useRef, useState } from 'react';
import { Film, ArrowLeft, Copy } from 'lucide-react';
import { useProjectsStore } from '../../store/useProjectsStore';
import { useJobStore, isRunning } from '../../store/useJobStore';
import { useAppStore, toast } from '../../store/useAppStore';
import { VideoPreview } from './VideoPreview';
import { StoryboardEditor } from './StoryboardEditor';
import { VersionHistory, RevisionBox, VersionInfo } from './VersionPanels';
import { PublishPackage } from './PublishPackage';
import { ShareButton } from '../../pages/SocialPage';
import { GenerationProgress } from '../create/GenerationProgress';
import { Button } from '../../components/ui/Button';
import { EmptyState } from '../../components/ui/Feedback';
import { Skeleton, Card } from '../../components/ui/Card';
import { Segmented } from '../../components/ui/Form';
import { t, useT } from '../../i18n';

export function VideoWorkspace({ projectId }) {
  useT();
  const project = useProjectsStore((s) => s.projects.find((p) => p.projectId === projectId));
  const loaded = useProjectsStore((s) => s.loaded);
  const refresh = useProjectsStore((s) => s.refresh);
  const job = useJobStore((s) => s.job);
  const start = useJobStore((s) => s.start);
  const clearJob = useJobStore((s) => s.clear);
  const navigate = useAppStore((s) => s.navigate);
  const [selected, setSelected] = useState(null);
  const [tab, setTab] = useState('storyboard');
  const player = useRef(null);

  const latest = project ? project.versions[project.versions.length - 1] : null;
  useEffect(() => { if (latest && selected == null) setSelected(latest.version); }, [latest, selected]);
  useEffect(() => { if (loaded && !project) refresh(); }, [loaded, project, refresh]);

  const myJob = isRunning(job) && job.projectId === projectId ? job : null;
  const otherJob = isRunning(job) && !myJob;

  const run = async (url, body, kind) => {
    if (otherJob) { toast(t('workspace.otherJob'), { kind: 'error' }); return false; }
    try {
      const v = await start(url, body, { projectId, topic: project.topic, kind });
      clearJob();
      setSelected(v.version);
      toast(t('workspace.versionReady', { v: v.version }), { kind: 'success' });
      return true;
    } catch (e) {
      clearJob();
      if (e.cancelled) toast(t('job.cancelled'));
      else toast(e.message, { kind: 'error', duration: 8000 });
      return false;
    }
  };

  if (!loaded) return <div className="grid gap-6 lg:grid-cols-[1fr_360px]"><Skeleton className="h-[60vh]" /><Skeleton className="h-96" /></div>;
  if (!project) {
    return (
      <EmptyState icon={Film} title={t('workspace.notFound')} action={<Button icon={ArrowLeft} onClick={() => navigate('/videos')}>{t('videos.title')}</Button>}>
        {t('workspace.notFoundText')}
      </EmptyState>
    );
  }
  const version = project.versions.find((v) => v.version === selected) || latest;
  const isLatest = version.version === latest.version;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h1 className="truncate text-[26px] font-semibold tracking-tight">{version.title}</h1>
          <p className="mt-1 line-clamp-1 text-sm text-muted">{t('workspace.topic', { topic: project.topic })}</p>
        </div>
        <Button variant="secondary" size="sm" icon={Copy} onClick={async () => {
          const text = [version.title, '', ...version.script.scenes.map((s) => s.text), ...(version.audio?.credit ? ['', version.audio.credit] : [])].join('\n');
          try { await navigator.clipboard.writeText(text); toast(t('workspace.copied'), { kind: 'success' }); } catch { toast(t('workspace.copyFailed'), { kind: 'error' }); }
        }}>{t('workspace.copyText')}</Button>
      </div>

      {myJob && <GenerationProgress job={myJob} title={myJob.kind === 'storyboard' ? t('workspace.storyboardJob') : t('workspace.revisionJob')} format={version.design?.format} />}

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
        <div className="min-w-0 space-y-6">
          <Card className="p-4 sm:p-5">
            <VideoPreview ref={player} version={version} />
          </Card>
          <div className="flex items-center justify-between gap-3">
            <Segmented label={t('workspace.view')} value={tab} onChange={setTab} options={[{ value: 'storyboard', label: t('workspace.storyboard') }, { value: 'script', label: t('workspace.script') }]} />
            {!isLatest && <Button size="sm" variant="ghost" onClick={() => setSelected(latest.version)}>{t('workspace.goLatest', { v: latest.version })}</Button>}
          </div>
          {tab === 'storyboard' ? (
            <StoryboardEditor
              version={version}
              project={project}
              readOnly={!isLatest || !!myJob}
              busy={!!myJob}
              onPreview={(i) => {
                const s = version.timing?.scenes?.[i];
                const fps = version.timing?.fps || 30;
                player.current?.seek(s ? s.startFrame / fps + 0.05 : version.script.scenes.slice(0, i).reduce((a, x) => a + x.seconds, 0));
                window.scrollTo?.({ top: 0, behavior: 'smooth' });
                document.getElementById('main')?.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              onSubmit={(scenes) => run(`/api/videos/${projectId}/storyboard`, { scenes }, 'storyboard')}
            />
          ) : (
            <Card className="p-6">
              <ol className="space-y-4">
                {version.script.scenes.map((s, i) => (
                  <li key={i} className="flex gap-4">
                    <span className="grid size-7 shrink-0 place-items-center rounded-full bg-brand-100 text-[13px] font-semibold text-brand-800">{i + 1}</span>
                    <div><p className="leading-relaxed">{s.text}</p>{s.note && <p className="mt-0.5 text-[13px] text-brand-700">{s.note}</p>}</div>
                  </li>
                ))}
              </ol>
            </Card>
          )}
        </div>

        <div className="space-y-6 lg:sticky lg:top-4">
          <VersionInfo project={project} version={version} />
          <ShareButton source="videos" id={projectId} lang={version.design?.language || 'tr'} format={version.design?.format} />
          <PublishPackage key={`${version.projectId}-${version.version}`} version={version} />
          <RevisionBox busy={!!myJob} disabled={!!myJob} onSubmit={(request) => run(`/api/videos/${projectId}/revisions`, { request }, 'revision')} />
          <VersionHistory project={project} selected={version.version} disabled={!!myJob} onSelect={setSelected} onRestored={async (nv) => { await refresh(); setSelected(nv.version); }} />
        </div>
      </div>
    </div>
  );
}
