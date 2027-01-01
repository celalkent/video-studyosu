import { useEffect } from 'react';
import { MotionConfig } from 'motion/react';
import { useAppStore, toast } from './store/useAppStore';
import { useProjectsStore } from './store/useProjectsStore';
import { useLibraryStore } from './store/useLibraryStore';
import { useJobStore } from './store/useJobStore';
import { api, setUnauthorizedHandler } from './lib/api';
import { DashboardLayout } from './components/layout/DashboardLayout';
import { Toaster } from './components/ui/Toaster';
import { LoginPage } from './pages/LoginPage';
import { CreateWizard } from './features/create/CreateWizard';
import { HomePage } from './pages/HomePage';
import { ProjectsPage } from './pages/ProjectsPage';
import { TemplatesPage } from './pages/TemplatesPage';
import { AnalyticsPage } from './pages/AnalyticsPage';
import { VideoWorkspace } from './features/video/VideoWorkspace';
import { StyleStudioPage } from './pages/StyleStudioPage';
import { ReferencePage } from './pages/ReferencePage';
import { PixelPage } from './pages/PixelPage';
import { InkPage } from './pages/InkPage';
import { BrandPage } from './pages/BrandPage';
import { RealPage } from './pages/RealPage';
import { WitnessPage } from './pages/WitnessPage';
import { VoiceStudioPage } from './pages/VoiceStudioPage';
import { MediaLibraryPage } from './pages/MediaLibraryPage';
import { CharactersPage } from './pages/CharactersPage';
import { BatchesPage } from './pages/BatchesPage';
import { SocialPage } from './pages/SocialPage';
import { SettingsPage } from './pages/SettingsPage';
import { NotesPage } from './pages/NotesPage';
import { ExtrasPage } from './pages/ExtrasPage';
import { hasUnseen, markSeen } from './lib/notes';
import { UpdateDialog } from './features/settings/Update';
import { t, useT } from './i18n';
import { lookOf } from './lib/looks';

// The route comes in as a prop: during the page transition the leaving page keeps its own route instead of
// mounting the next page inside the wrapper that is fading out (that could leave the new page invisible).
function Page({ route }) {
  switch (route.page) {
    case 'new': return <CreateWizard />;
    case 'videos': return route.id ? <VideoWorkspace projectId={route.id} /> : <ProjectsPage tab="videos" />;
    case 'drafts': return <ProjectsPage tab="drafts" />;
    case 'templates': return <TemplatesPage />;
    case 'assets': return <MediaLibraryPage />;
    case 'characters': return <CharactersPage />;
    case 'batches': return <BatchesPage />;
    case 'social': return <SocialPage />;
    case 'analytics': return <AnalyticsPage />;
    case 'reference': return <ReferencePage key={route.id || 'list'} id={route.id} />;
    case 'pixel': return <PixelPage key={route.id || 'list'} id={route.id} />;
    case 'brand': return <BrandPage key={route.id || 'list'} id={route.id} />;
    case 'real': return <RealPage key={route.id || 'list'} id={route.id} />;
    case 'witness': return <WitnessPage key={route.id || 'list'} id={route.id} />;
    case 'styles': return <StyleStudioPage />;
    case 'voices': return <VoiceStudioPage />;
    case 'settings': return <SettingsPage />;
    case 'notlar': return <NotesPage />;
    case 'ozellikler': return <ExtrasPage />;
    default: return lookOf(route.page) ? <InkPage key={`${route.page}/${route.id || 'list'}`} page={route.page} id={route.id} /> : <HomePage />;
  }
}

export function App() {
  useT();
  const user = useAppStore((s) => s.user);
  const areas = useAppStore((s) => s.areas);
  const route = useAppStore((s) => s.route);
  const setUser = useAppStore((s) => s.setUser);
  const syncRoute = useAppStore((s) => s.syncRoute);
  const reduceMotion = useAppStore((s) => s.reduceMotion);
  const refresh = useProjectsStore((s) => s.refresh);

  useEffect(() => {
    setUnauthorizedHandler(() => setUser(null));
    api('/api/me').then((r) => setUser(r.user, r.areas)).catch(() => setUser(null));
    window.addEventListener('hashchange', syncRoute);
    return () => window.removeEventListener('hashchange', syncRoute);
  }, [setUser, syncRoute]);

  useEffect(() => {
    if (!user || areas) return; // restricted users have no projects or wizard jobs
    refresh();
    useLibraryStore.getState().refresh();
    // First visit after an update shows what changed, once
    if (hasUnseen()) useAppStore.getState().navigate('/notlar'); else markSeen();
    // A job that was running before a page reload: report its real result once it ends
    useJobStore.getState().resume()?.then((v) => {
      useJobStore.getState().clear();
      toast(t('toast.videoReadyResume', { title: v?.title || t('toast.newVersion') }), { kind: 'success', duration: 8000 });
    }).catch((e) => {
      useJobStore.getState().clear();
      if (!e.cancelled) toast(e.message, { kind: 'error', duration: 8000 });
    });
  }, [user, areas, refresh]);

  const logout = async () => {
    try { await api('/api/logout', { body: {} }); } catch { /* already logged out */ }
    useJobStore.getState().clear();
    setUser(null);
  };

  return (
    <MotionConfig reducedMotion={reduceMotion ? 'always' : 'user'}>
      {user === undefined ? (
        <div className="grid h-dvh place-items-center" aria-busy="true"><span className="sr-only">{t('common.loading')}</span><div className="skeleton size-10 rounded-full" /></div>
      ) : user === null ? (
        <LoginPage onLogin={setUser} />
      ) : (
        <DashboardLayout onLogout={logout}><Page route={route} /><UpdateDialog /></DashboardLayout>
      )}
      <Toaster />
    </MotionConfig>
  );
}
