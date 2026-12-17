import { create } from 'zustand';
import { api } from '../lib/api';

// Video projects of the signed-in user (GET /api/videos). Each project holds its versions.
export const useProjectsStore = create((set, get) => ({
  projects: [],
  loaded: false,
  error: null,

  refresh: async () => {
    try {
      const r = await api('/api/videos');
      set({ projects: r.projects, loaded: true, error: null });
      return r.projects;
    } catch (e) {
      set({ loaded: true, error: e.message });
      return get().projects;
    }
  },
  remove: async (id) => {
    await api(`/api/videos/${id}`, { method: 'DELETE' });
    set({ projects: get().projects.filter((p) => p.projectId !== id) });
  },
  // Bir sürümün kalite raporu yeniden ölçülünce listedeki kopya da güncellenir (proje kartı rozeti)
  setVersionField: (id, n, key, value) => set((s) => ({ projects: s.projects.map((p) => (p.projectId !== id ? p : { ...p, versions: p.versions.map((v) => (v.version === n ? { ...v, [key]: value } : v)) })) })),
  byId: (id) => get().projects.find((p) => p.projectId === id) || null,
}));

export const latestVersion = (p) => (p && p.versions.length ? p.versions[p.versions.length - 1] : null);
