import { create } from 'zustand';
import { api } from '../lib/api';

// Finished videos of every style, newest first (GET /api/library), with their publishing state.
export const useLibraryStore = create((set, get) => ({
  videos: [],
  loaded: false,
  error: null,

  refresh: async () => {
    try { set({ videos: (await api('/api/library')).videos, loaded: true, error: null }); } catch (e) { set({ loaded: true, error: e.message }); }
  },
  remove: async (v) => {
    await api(`/api/${v.kaynak}/${v.id}`, { method: 'DELETE' });
    set({ videos: get().videos.filter((x) => x !== v && !(x.kaynak === v.kaynak && x.id === v.id)) });
  },
  // For videos uploaded by hand, outside the panel
  mark: async (v, acik) => {
    await api(`/api/library/${v.kaynak}/${v.id}/yayinda`, { body: { acik } });
    await get().refresh();
  },
}));
