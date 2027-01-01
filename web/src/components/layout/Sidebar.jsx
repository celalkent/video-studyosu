import { useEffect, useRef } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Plus, House, FolderKanban, LayoutTemplate, Library, ChartColumn, Palette, AudioLines, Settings, Users, ListVideo,
  PanelLeftClose, PanelLeftOpen, Clapperboard, LogOut, Loader2, Magnet, Grid3x3, Megaphone, Film, Eye, Send,
  ChevronDown, Brush, Boxes, ScrollText, Puzzle,
} from 'lucide-react';
import { useAppStore } from '../../store/useAppStore';
import { useLibraryStore } from '../../store/useLibraryStore';
import { useWizardStore } from '../../store/useWizardStore';
import { useJobStore, isRunning } from '../../store/useJobStore';
import { STAGES } from '../../lib/options';
import { cn } from '../../lib/cn';
import { LOOKS } from '../../lib/looks';
import { canSee } from '../../lib/access';
import { UpdateNotice } from '../../features/settings/Update';
import { t, useT, fmtPercent } from '../../i18n';

// Labels are getters (t() at render time) so they follow the UI language.
// `match` lists the routes that light the item up (Projeler covers videos and drafts).
const navItem = (page, icon, extra = {}) => ({ page, icon, ...extra, get label() { return t(`nav.${page}`); } });
const TOP_NAV = [navItem('home', House), navItem('videos', FolderKanban, { match: ['videos', 'drafts'] })];
// Menü grupları iş sırasıyla: video yap, tarz seç, yayınla; malzemeler en sonda. open: ilk açılışta açık mı
const GROUPS = [
  { id: 'make', icon: Film, open: true, items: [navItem('real', Film), navItem('witness', Eye), navItem('brand', Megaphone), navItem('reference', Magnet), navItem('templates', LayoutTemplate), navItem('batches', ListVideo)] },
  { id: 'looks', icon: Brush, open: true, items: [navItem('pixel', Grid3x3), ...LOOKS.map((x) => navItem(x.page, x.icon))] },
  { id: 'publish', icon: Send, open: true, items: [navItem('social', Send), navItem('analytics', ChartColumn)] },
  { id: 'materials', icon: Boxes, open: false, items: [navItem('characters', Users), navItem('assets', Library), navItem('styles', Palette), navItem('voices', AudioLines)] },
];
const SETTINGS_NAV = [navItem('ozellikler', Puzzle), navItem('notlar', ScrollText), navItem('settings', Settings)];
const ALL_NAV = [...TOP_NAV, ...GROUPS.flatMap((g) => g.items), ...SETTINGS_NAV];
// Short labels of the wizard steps for the menu (same order as STEPS)
const STEP_NAV_KEYS = ['topic', 'audience', 'style', 'format', 'duration', 'voice', 'create'];
export const stepNav = (i) => t(`stepNav.${STEP_NAV_KEYS[i]}`);

// Title of every route, for the top bar
const TITLE_KEYS = { drafts: 'nav.videos', new: 'nav.new' };
export const pageTitle = (page) => (TITLE_KEYS[page] ? t(TITLE_KEYS[page]) : ALL_NAV.some((n) => n.page === page) ? t(`nav.${page}`) : null);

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
  const navOpen = useAppStore((s) => s.navOpen);
  const setNavOpen = useAppStore((s) => s.setNavOpen);
  const list = { route, navigate, collapsed, mobile };
  const here = GROUPS.find((g) => g.items.some((n) => n.page === route.page))?.id;
  // Bir sayfaya başka yerden gidilince (ana sayfa, bağlantı) grubu açılır; kullanıcı sonra kapatabilir
  useEffect(() => { if (here) setNavOpen(here, true); }, [here, setNavOpen]);
  // Dar menüde grup simgesi: menü genişler, o grup açık ve görünür olur
  const expandTo = (id) => {
    setNavOpen(id, true);
    toggle();
    setTimeout(() => document.getElementById(`nav-${id}`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }), 350);
  };
  // Bulunulan sayfa menüde görünür kalsın (grup açılırken yüksekliği değişir, bitmesi beklenir)
  const nav = useRef(null);
  useEffect(() => {
    const id = setTimeout(() => nav.current?.querySelector('[aria-current="page"]')?.scrollIntoView({ block: 'nearest' }), 260);
    return () => clearTimeout(id);
  }, [route.page, collapsed]);
  const videos = useLibraryStore((s) => s.videos);
  const drafts = useWizardStore((s) => s.drafts);
  const job = useJobStore((s) => s.job);
  const counts = { videos: videos.length + drafts.length };

  return (
    <motion.aside
      aria-label={t('nav.mainMenu')}
      animate={{ width: collapsed ? 76 : 264 }}
      transition={{ type: 'spring', stiffness: 380, damping: 38 }}
      className="relative flex h-full shrink-0 flex-col overflow-hidden bg-forest-900 text-side-ink"
    >
      <div className={cn('relative flex h-16 shrink-0 items-center gap-3 px-4', collapsed && 'justify-center px-0')}>
        <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-brand-600">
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
          className={cn('flex h-10 w-full items-center justify-center gap-2 rounded-xl bg-brand-400 text-sm font-semibold text-forest-950 transition-colors hover:bg-brand-200')}
        >
          <Plus className="size-4" aria-hidden />{!collapsed && t('nav.new')}
        </button>
      </div>}

      <nav ref={nav} aria-label={t('nav.pages')} className="scrollbar-side relative flex-1 overflow-y-auto px-3 pt-2 pb-4">
        {/* Bölümü kısıtlı hesap birkaç sayfa görür: gruplara gerek yok */}
        <NavList items={visible(areas ? ALL_NAV.filter((n) => !SETTINGS_NAV.includes(n)) : TOP_NAV)} counts={counts} {...list} />
        {!areas && GROUPS.map((g) => {
          const open = navOpen[g.id] ?? g.open;
          return <NavGroup key={g.id} group={g} open={open} active={g.id === here} onToggle={() => (collapsed ? expandTo(g.id) : setNavOpen(g.id, !open))} {...list} />;
        })}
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

      {!areas && <UpdateNotice collapsed={collapsed} />}
      {canSee(areas, 'settings') && <div className="border-t border-white/10 px-3 pt-2"><NavList items={SETTINGS_NAV} {...list} /></div>}
      <div className={cn('relative flex items-center gap-2 p-3 pt-2', !canSee(areas, 'settings') && 'border-t border-white/10', collapsed && 'flex-col')}>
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

const ROW = 'flex w-full items-center rounded-lg transition-colors focus-visible:-outline-offset-2';

// Açılıp kapanan menü grubu. Dar menüde kapalı grup tek simgedir; basınca menü o grup açık olarak genişler.
function NavGroup({ group, open, active, onToggle, ...list }) {
  const t = useT();
  const { collapsed, mobile } = list;
  const label = t(`nav.group.${group.id}`);
  const box = useRef(null);
  if (collapsed) {
    return (
      <div className="mt-2 border-t border-white/10 pt-2">
        {open ? <NavList items={group.items} {...list} /> : (
          <button type="button" onClick={onToggle} aria-label={label} title={label} aria-expanded={false} className={cn(ROW, 'h-9 justify-center', active ? 'bg-white/10 text-white' : 'text-side-muted hover:bg-white/5 hover:text-side-ink')}>
            <group.icon className="size-[18px]" aria-hidden />
          </button>
        )}
      </div>
    );
  }
  const id = `nav-${group.id}${mobile ? '-m' : ''}`;
  return (
    <div ref={box} className="mt-3">
      <button type="button" onClick={onToggle} aria-expanded={open} aria-controls={open ? id : undefined} className={cn(ROW, 'gap-2 px-3 text-[13px] font-medium hover:bg-white/5 hover:text-side-ink', mobile ? 'h-11' : 'h-8', active && !open ? 'text-white' : 'text-side-muted')}>
        <span className="flex-1 truncate text-left">{label}</span>
        <ChevronDown className={cn('size-4 shrink-0 opacity-70 transition-transform duration-200', !open && '-rotate-90')} aria-hidden />
      </button>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div id={id} className="overflow-hidden" initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }} onAnimationComplete={(to) => to.height === 'auto' && box.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })}>
            <NavList items={group.items} {...list} />
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function NavList({ items, route, navigate, collapsed, mobile, counts = {} }) {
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
              aria-label={collapsed ? item.label : undefined}
              title={collapsed ? item.label : undefined}
              className={cn(ROW, 'group gap-3 px-3 text-sm', mobile ? 'h-11' : 'h-9', collapsed && 'justify-center px-0',
                active ? 'bg-white/10 font-medium text-white' : 'text-side-ink/85 hover:bg-white/5 hover:text-white')}
            >
              <item.icon className={cn('size-[18px] shrink-0', active ? 'text-brand-400' : 'text-side-muted group-hover:text-side-ink')} aria-hidden />
              {!collapsed && <span className="flex-1 truncate text-left">{item.label}</span>}
              {!collapsed && count > 0 && <span className="text-[12px] tabular-nums text-side-muted">{count}</span>}
            </button>
          </li>
        );
      })}
    </ul>
  );
}
