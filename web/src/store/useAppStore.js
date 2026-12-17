import { create } from 'zustand';
import { persist } from 'zustand/middleware';

// Hash routes: #/home, #/new, #/videos, #/videos/<id>, #/drafts, #/templates, #/assets, #/analytics,
// #/styles, #/voices, #/settings. #/media is the old name of #/assets.
export function parseHash(hash = window.location.hash) {
  const parts = hash.replace(/^#\/?/, '').split('/').filter(Boolean);
  const page = parts[0] === 'media' ? 'assets' : parts[0] || 'home';
  return { page, id: parts[1] || null };
}

let toastId = 0;

export const useAppStore = create(
  persist(
    (set, get) => ({
      user: undefined, // undefined = checking, null = logged out
      route: parseHash(),
      sidebarCollapsed: false,
      mobileNav: false,
      reduceMotion: false,
      toasts: [],

      setUser: (user) => set({ user }),
      navigate: (path) => {
        if (`#${path}` !== window.location.hash) window.location.hash = path;
        set({ route: parseHash(`#${path}`), mobileNav: false });
      },
      syncRoute: () => set({ route: parseHash() }),
      toggleSidebar: () => set({ sidebarCollapsed: !get().sidebarCollapsed }),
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
    { name: 'studio-ui', partialize: (s) => ({ sidebarCollapsed: s.sidebarCollapsed, reduceMotion: s.reduceMotion }) },
  ),
);

export const toast = (...args) => useAppStore.getState().toast(...args);
