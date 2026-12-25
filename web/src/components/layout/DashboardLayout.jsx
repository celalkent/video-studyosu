import { AnimatePresence, motion } from 'motion/react';
import { Menu, Plus, ChevronRight } from 'lucide-react';
import { Sidebar, pageTitle } from './Sidebar';
import { LanguageSwitch } from './LanguageSwitch';
import { useT } from '../../i18n';
import { useAppStore } from '../../store/useAppStore';
import { canSee } from '../../lib/access';
import { useProjectsStore, latestVersion } from '../../store/useProjectsStore';
import { Button, IconButton } from '../ui/Button';

// App shell: collapsible sidebar on desktop, drawer on mobile/tablet, top bar, animated page area.
export function DashboardLayout({ children, onLogout }) {
  const t = useT();
  const mobileNav = useAppStore((s) => s.mobileNav);
  const setMobileNav = useAppStore((s) => s.setMobileNav);
  const route = useAppStore((s) => s.route);
  return (
    <div className="flex h-dvh overflow-hidden">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[70] focus:rounded-lg focus:bg-surface focus:px-3 focus:py-2 focus:shadow-lift">{t('nav.skipToContent')}</a>
      <div className="hidden lg:flex">
        <Sidebar onLogout={onLogout} />
      </div>
      <AnimatePresence>
        {mobileNav && (
          <div className="fixed inset-0 z-50 lg:hidden">
            <motion.div className="absolute inset-0 bg-forest-950/50" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setMobileNav(false)} aria-hidden />
            <motion.div className="relative h-full w-fit" initial={{ x: -280 }} animate={{ x: 0 }} exit={{ x: -280 }} transition={{ type: 'spring', stiffness: 420, damping: 40 }}>
              <Sidebar onLogout={onLogout} mobile />
            </motion.div>
          </div>
        )}
      </AnimatePresence>
      <div className="flex min-w-0 flex-1 flex-col">
        <Topbar onMenu={() => setMobileNav(true)} />
        <main id="main" tabIndex={-1} className="scrollbar-thin relative flex-1 overflow-y-auto outline-none">
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={`${route.page}/${route.id || ''}`}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
              className="mx-auto w-full max-w-[1280px] px-4 py-6 sm:px-6 lg:px-10 lg:py-8"
            >
              {children}
            </motion.div>
          </AnimatePresence>
        </main>
      </div>
    </div>
  );
}

function Topbar({ onMenu }) {
  const t = useT();
  const route = useAppStore((s) => s.route);
  const navigate = useAppStore((s) => s.navigate);
  const areas = useAppStore((s) => s.areas);
  const project = useProjectsStore((s) => (route.id ? s.projects.find((p) => p.projectId === route.id) : null));
  const v = latestVersion(project);
  return (
    <header className="flex h-16 shrink-0 items-center gap-3 border-b border-line bg-surface/85 px-4 backdrop-blur-md sm:px-6 lg:px-10">
      <IconButton icon={Menu} label={t('nav.openMenu')} className="lg:hidden" onClick={onMenu} />
      <nav aria-label={t('nav.breadcrumb')} className="flex min-w-0 flex-1 items-center gap-2 text-sm">
        {project ? (
          <>
            <button type="button" className="text-muted hover:text-ink" onClick={() => navigate('/videos')}>{t('nav.videos')}</button>
            <ChevronRight className="size-3.5 shrink-0 text-line-strong" aria-hidden />
            <span className="truncate font-semibold text-ink" aria-current="page">{v ? v.title : project.topic}</span>
          </>
        ) : (
          <span className="font-semibold text-ink" aria-current="page">{pageTitle(route.page) || t('app.name')}</span>
        )}
      </nav>
      {/* Pages with their own primary "new video" button (home, wizard, projects) skip this one */}
      {canSee(areas, 'new') && (!['new', 'home', 'videos', 'drafts'].includes(route.page) || route.id) ? (
        <Button size="sm" icon={Plus} onClick={() => navigate('/new')} className="hidden sm:inline-flex">{t('nav.newVideo')}</Button>
      ) : null}
      <LanguageSwitch className="ml-1" />
    </header>
  );
}
