import { Plus } from 'lucide-react';
import { useAppStore } from '../store/useAppStore';
import { useProjectsStore } from '../store/useProjectsStore';
import { useWizardStore } from '../store/useWizardStore';
import { Button } from '../components/ui/Button';
import { Segmented } from '../components/ui/Form';
import { PageHeader } from '../components/layout/PageHeader';
import { VideosPage } from './VideosPage';
import { DraftsPage } from './DraftsPage';
import { useT } from '../i18n';

// Projeler: finished videos (#/videos) and wizard drafts (#/drafts) under one page with tabs.
export function ProjectsPage({ tab = 'videos' }) {
  const t = useT();
  const navigate = useAppStore((s) => s.navigate);
  const projects = useProjectsStore((s) => s.projects);
  const drafts = useWizardStore((s) => s.drafts);
  return (
    <div>
      <PageHeader
        title={t('nav.videos')}
        description={t('projects.description')}
        action={<Button icon={Plus} onClick={() => navigate('/new')}>{t('nav.newVideo')}</Button>}
      />
      <Segmented
        className="mb-6"
        label={t('projects.type')}
        value={tab}
        onChange={(v) => navigate(`/${v}`)}
        options={[{ value: 'videos', label: t('projects.tabVideos', { n: projects.length }) }, { value: 'drafts', label: t('projects.tabDrafts', { n: drafts.length }) }]}
      />
      {tab === 'drafts' ? <DraftsPage bare /> : <VideosPage bare />}
    </div>
  );
}
