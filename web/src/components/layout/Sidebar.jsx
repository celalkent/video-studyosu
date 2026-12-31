import { AnimatePresence, motion } from 'motion/react';
import {
  Plus, House, FolderKanban, LayoutTemplate, Library, ChartColumn, Palette, AudioLines, Settings, Users, ListVideo,
  PanelLeftClose, PanelLeftOpen, Clapperboard, LogOut, Loader2, Check, Magnet, Grid3x3, Megaphone, Film, Eye, Send,
} from 'lucide-react';
import { useAppStore } from '../../store/useAppStore';
import { useProjectsStore } from '../../store/useProjectsStore';
import { useWizardStore, STEPS, stepError } from '../../store/useWizardStore';
import { useJobStore, isRunning } from '../../store/useJobStore';
import { STAGES } from '../../lib/options';
import { cn } from '../../lib/cn';
import { LOOKS } from '../../lib/looks';
import { canSee } from '../../lib/access';
import { t, useT, fmtPercent } from '../../i18n';

// Main menu. `match` lists the routes that light the item up (Projeler covers videos and drafts).
// Labels are getters (t() at render time) so they follow the UI language.
const navItem = (page, icon, extra = {}) => ({ page, icon, ...extra, get label() { return t(`nav.${page}`); } });
export const NAV = [
  navItem('home', House),
  navItem('videos', FolderKanban, { match: ['videos', 'drafts'] }),
  navItem('reference', Magnet),
  navItem('brand', Megaphone),
  navItem('real', Film),
  navItem('witness', Eye),
  navItem('templates', LayoutTemplate),
  navItem('assets', Library),
  navItem('characters', Users),
  navItem('batches', ListVideo),
  navItem('social', Send),
  navItem('analytics', ChartColumn),
];
// Video tarzları: her biri kendi sekmesinde
export const LOOK_NAV = [navItem('pixel', Grid3x3), ...LOOKS.map((x) => navItem(x.page, x.icon))];
export const STUDIO_NAV = [
  navItem('styles', Palette),
  navItem('voices', AudioLines),
  navItem('settings', Settings),
];
// Short labels of the wizard steps for the menu (same order as STEPS)
const STEP_NAV_KEYS = ['topic', 'audience', 'style', 'format', 'duration', 'voice', 'create'];
export const stepNav = (i) => t(`stepNav.${STEP_NAV_KEYS[i]}`);

// Title of every route, for the top bar
const TITLE_KEYS = { drafts: 'nav.videos', new: 'nav.new' };
export const pageTitle = (page) => (TITLE_KEYS[page] ? t(TITLE_KEYS[page]) : [...NAV, ...LOOK_NAV, ...STUDIO_NAV].some((n) => n.page === page) ? t(`nav.${page}`) : null);

export function Sidebar({ onLogout, mobile = false }) {
  const t = useT();
  const collapsedPref = useAppStore((s) => s.sidebarCollapsed);
  const collapsed = mobile ? false : collapsedPref;
  const toggle = useAppStore((s) => s.toggleSidebar);
  const route = useAppStore((s) => s.route);
  const navigate = useAppStore((s) => s.navigate);
  const user = useAppStore((s) => s.user);
  const areas = useAppStore((s) => s.areas);
  const visible = (items) => items.filter((n) => canSee(areas, n.page));
  const looks = visible(LOOK_NAV);
  const studio = visible(STUDIO_NAV);
  const projects = useProjectsStore((s) => s.projects);
  const drafts = useWizardStore((s) => s.drafts);
  const job = useJobStore((s) => s.job);
  const counts = { videos: projects.length + drafts.length };

  return (
    <motion.aside
      aria-label={t('nav.mainMenu')}
      animate={{ width: collapsed ? 76 : 264 }}
      transition={{ type: 'spring', stiffness: 380, damping: 38 }}
      className="relative flex h-full shrink-0 flex-col overflow-hidden bg-forest-900 text-side-ink"
    >
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(120%_50%_at_0%_0%,rgb(63_181_147/0.14),transparent_60%)]" aria-hidden />
      <div className={cn('relative flex h-16 shrink-0 items-center gap-3 px-4', collapsed && 'justify-center px-0')}>
        <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-brand-400 to-brand-700 shadow-[0_6px_20px_-6px_rgb(63_181_147/0.6)]">
          <Clapperboard className="size-[18px] text-white" aria-hidden />
        </span>
        {!collapsed && (
          <div className="min-w-0">
            <div className="truncate text-[15px] font-semibold tracking-tight">{t('app.name')}</div>
            <div className="text-[11px] text-side-muted">{t('app.tagline')}</div>
          </div>
        )}
      </div>

      {canSee(areas, 'new') && <div className={cn('relative px-3 pb-2', collapsed && 'px-2')}>
        <button
          type="button"
          onClick={() => navigate('/new')}
          title={collapsed ? t('nav.new') : undefined}
          aria-label={collapsed ? t('nav.new') : undefined}
          className={cn('flex h-10 w-full items-center justify-center gap-2 rounded-xl bg-brand-400 text-sm font-semibold text-forest-950 shadow-[0_6px_18px_-8px_rgb(63_181_147/0.8)] transition-colors hover:bg-brand-200')}
        >
          <Plus className="size-4" aria-hidden />{!collapsed && t('nav.new')}
        </button>
      </div>}

      <nav aria-label={t('nav.pages')} className="scrollbar-side relative flex-1 overflow-y-auto px-3 pt-2 pb-4">
        <NavList items={visible(NAV)} route={route} navigate={navigate} collapsed={collapsed} mobile={mobile} counts={counts} />
        {looks.length > 0 && <GroupLabel collapsed={collapsed}>{t('nav.looks')}</GroupLabel>}
        <NavList items={looks} route={route} navigate={navigate} collapsed={collapsed} mobile={mobile} counts={{}} />
        {canSee(areas, 'new') && <WizardSteps collapsed={collapsed} />}
        {studio.length > 0 && <GroupLabel collapsed={collapsed}>{t('nav.studio')}</GroupLabel>}
        <NavList items={studio} route={route} navigate={navigate} collapsed={collapsed} mobile={mobile} counts={{}} />
      </nav>

      <AnimatePresence>
        {canSee(areas, 'new') && isRunning(job) && (
          <motion.button
            type="button"
            initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 8 }}
            onClick={() => navigate(job.projectId && job.kind !== 'create' ? `/videos/${job.projectId}` : '/new')}
            className={cn('relative mx-3 mb-3 flex items-center gap-3 rounded-xl bg-white/[0.06] p-3 text-left ring-1 ring-white/10 hover:bg-white/10', collapsed && 'mx-2 justify-center p-2.5')}
            aria-label={t('nav.preparing', { stage: STAGES[job.status] || job.status })}
          >
            <Loader2 className="size-4 shrink-0 animate-spin text-brand-400" aria-hidden />
            {!collapsed && (
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[13px] font-medium">{job.topic || t('nav.videoPreparing')}</span>
                <span className="block text-[11px] text-side-muted">{STAGES[job.status] || job.status}{job.status === 'render' ? ` · ${fmtPercent(job.progress)}` : ''}</span>
              </span>
            )}
          </motion.button>
        )}
      </AnimatePresence>

      <div className={cn('relative flex items-center gap-2 border-t border-white/10 p-3', collapsed && 'flex-col')}>
        <span className="grid size-9 shrink-0 place-items-center rounded-full bg-forest-700 text-[13px] font-semibold uppercase ring-1 ring-white/10" aria-hidden>{(user || '?').slice(0, 1)}</span>
        {!collapsed && <span className="min-w-0 flex-1 truncate text-sm">{user}</span>}
        <button type="button" onClick={onLogout} className="grid size-9 place-items-center rounded-lg text-side-muted hover:bg-white/10 hover:text-white" aria-label={t('nav.logout')} title={t('nav.logout')}>
          <LogOut className="size-4" aria-hidden />
        </button>
        {!mobile && (
          <button type="button" onClick={toggle} className="grid size-9 place-items-center rounded-lg text-side-muted hover:bg-white/10 hover:text-white" aria-label={collapsed ? t('nav.expand') : t('nav.collapse')} title={collapsed ? t('nav.expand') : t('nav.collapse')}>
            {collapsed ? <PanelLeftOpen className="size-4" aria-hidden /> : <PanelLeftClose className="size-4" aria-hidden />}
          </button>
        )}
      </div>
    </motion.aside>
  );
}

function GroupLabel({ collapsed, children }) {
  return collapsed
    ? <div className="mx-auto my-4 h-px w-8 bg-white/10" aria-hidden />
    : <div className="mt-6 px-3 pb-2 text-[11px] font-semibold tracking-wider text-side-muted/80 uppercase">{children}</div>;
}

function NavList({ items, route, navigate, collapsed, mobile, counts }) {
  useT();
  return (
    <ul className="space-y-0.5">
      {items.map((item) => {
        const active = (item.match || [item.page]).includes(route.page);
        const count = counts[item.page];
        return (
          <li key={item.page}>
            <button
              type="button"
              onClick={() => navigate(`/${item.page}`)}
              aria-current={active ? 'page' : undefined}
              title={collapsed ? item.label : undefined}
              className={cn('group relative flex h-10 w-full items-center gap-3 rounded-xl px-3 text-sm transition-colors',
                collapsed && 'justify-center px-0',
                active ? 'text-white' : 'text-side-muted hover:bg-white/5 hover:text-side-ink')}
            >
              {active && <motion.span layoutId={mobile ? 'nav-active-m' : 'nav-active'} className="absolute inset-0 rounded-xl bg-white/10 ring-1 ring-white/10" transition={{ type: 'spring', stiffness: 500, damping: 38 }} />}
              {active && <motion.span layoutId={mobile ? 'nav-bar-m' : 'nav-bar'} className="absolute top-2 bottom-2 left-0 w-[3px] rounded-full bg-brand-400" />}
              <item.icon className="relative size-[18px] shrink-0" aria-hidden />
              {!collapsed && <span className="relative flex-1 truncate text-left font-medium">{item.label}</span>}
              {!collapsed && count > 0 && <span className="relative rounded-md bg-white/10 px-1.5 text-[11px] tabular-nums text-side-ink">{count}</span>}
            </button>
          </li>
        );
      })}
    </ul>
  );
}

// The seven wizard steps. A click opens the wizard on that step (forward jumps stop at the first unfinished step).
function WizardSteps({ collapsed }) {
  const t = useT();
  const route = useAppStore((s) => s.route);
  const navigate = useAppStore((s) => s.navigate);
  const { step, maxStep, values, goTo } = useWizardStore();
  const inWizard = route.page === 'new';
  const open = (i) => { navigate('/new'); goTo(i); };

  return (
    <>
      <GroupLabel collapsed={collapsed}>{t('nav.new')}</GroupLabel>
      <ol aria-label={t('nav.wizardSteps')} className={cn('relative', !collapsed && 'ml-[23px] border-l border-white/10')}>
        {STEPS.map((s, i) => {
          const current = inWizard && i === step;
          const done = i < STEPS.length - 1 && i <= maxStep && !stepError(s.id, values) && (i < step || i < maxStep);
          return (
            <li key={s.id}>
              <button
                type="button"
                onClick={() => open(i)}
                aria-current={current ? 'step' : undefined}
                title={collapsed ? stepNav(i) : undefined}
                className={cn('relative flex w-full items-center gap-3 rounded-lg py-1.5 text-left text-[13px] transition-colors',
                  collapsed ? 'justify-center px-0' : '-ml-px pr-2 pl-4',
                  current ? 'text-white' : 'text-side-muted hover:text-side-ink')}
              >
                {!collapsed && current && <motion.span layoutId="step-bar" className="absolute top-1.5 bottom-1.5 -left-px w-[2px] rounded-full bg-brand-400" />}
                <span className={cn('grid size-5 shrink-0 place-items-center rounded-full text-[10px] font-semibold tabular-nums',
                  current ? 'bg-brand-400 text-forest-950' : done ? 'bg-brand-400/20 text-brand-200' : 'bg-white/[0.07] text-side-muted')}>
                  {done && !current ? <Check className="size-3" aria-hidden /> : i + 1}
                </span>
                {!collapsed && <span className={cn('truncate', current && 'font-medium')}>{stepNav(i)}</span>}
                {done && !current && <span className="sr-only"> {t('nav.stepDone')}</span>}
              </button>
            </li>
          );
        })}
      </ol>
    </>
  );
}
