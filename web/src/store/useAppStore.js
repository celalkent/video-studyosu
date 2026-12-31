import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { allowedRoute } from '../lib/access';

// Hash routes: #/home, #/new, #/videos, #/videos/<id>, #/drafts, #/templates, #/assets, #/analytics,
// #/styles, #/voices, #/settings. #/media is the old name of #/assets.
export function parseHash(hash = window.location.hash) {
  const parts = hash.replace(/^#\/?/, '').split('/').filter(Boolean);
  const page = parts[0] === 'media' ? 'assets' : parts[0] || 'home';
  return { page, id: parts[1] || null };
}

// The page to show for a route; an address outside the user's areas is replaced by their own page.
function resolve(route, areas) {
  const r = allowedRoute(route, areas);
  if (r !== route) window.history.replaceState(null, '', `#/${r.page}`);
  return r;
}

let toastId = 0;

export const useAppStore = create(
  persist(
    (set, get) => ({
      user: undefined, // undefined = checking, null = logged out
      areas: null, // pages a restricted user may see; null = all
      route: parseHash(),
      sidebarCollapsed: false,
      navOpen: {}, // menü grupları: { <grup>: açık mı }; yoksa grubun varsayılanı
      mobileNav: false,
      reduceMotion: false,
      toasts: [],

      setUser: (user, areas = null) => set({ user, areas, route: resolve(parseHash(), areas) }),
      navigate: (path) => {
        if (`#${path}` !== window.location.hash) window.location.hash = path;
        set({ route: resolve(parseHash(`#${path}`), get().areas), mobileNav: false });
      },
      syncRoute: () => set({ route: resolve(parseHash(), get().areas) }),
      toggleSidebar: () => set({ sidebarCollapsed: !get().sidebarCollapsed }),
      setNavOpen: (id, open) => set({ navOpen: { ...get().navOpen, [id]: open } }),
      setMobileNav: (mobileNav) => set({ mobileNav }),
      setReduceMotion: (reduceMotion) => set({ reduceMotion }),
      toast: (message, { kind = 'info', duration = 4500 } = {}) => {
        const id = ++toastId;
        set({ toasts: [...get().toasts, { id, message, kind }] });
        setTimeout(() => get().dismissToast(id), duration);
        return id;
      },
      dismissToast: (id) => set({ toasts: get().toasts.filter((t) => t.id !== id) }),
    }),
    { name: 'studio-ui', partialize: (s) => ({ sidebarCollapsed: s.sidebarCollapsed, navOpen: s.navOpen, reduceMotion: s.reduceMotion }) },
  ),
);

export const toast = (...args) => useAppStore.getState().toast(...args);
