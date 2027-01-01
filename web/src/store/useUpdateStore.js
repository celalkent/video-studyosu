import { create } from 'zustand';
import { api } from '../lib/api';

// App version and available update (GET /api/guncelleme). phase: null → 'open' (dialog) → 'running' (the panel restarts)
export const useUpdateStore = create((set, get) => ({
  info: null,
  phase: null,
  error: '',
  setPhase: (phase) => set({ phase, error: '' }),
  check: async (force = false) => {
    const info = await api(`/api/guncelleme${force ? '?denetle=1' : ''}`);
    set({ info });
    return info;
  },
  start: async () => {
    try { await api('/api/guncelleme', { method: 'POST' }); } catch (e) { set({ error: e.message }); return; }
    set({ phase: 'running' });
    // The server closes, the installer runs, then the new version answers: load its page
    let gone = false;
    const id = setInterval(async () => {
      try {
        await fetch('/api/guncelleme', { signal: AbortSignal.timeout(2500) });
        if (gone) { clearInterval(id); window.location.reload(); }
      } catch { gone = true; }
    }, 3000);
  },
}));

export const canUpdate = (i) => !!(i?.yeni && i.olur && i.yonetici);
