import { create } from 'zustand';
import { api } from '../lib/api';
import { useProjectsStore } from './useProjectsStore';
import { t } from '../i18n';

const KEY = 'studio-active-job';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// One video job at a time (the server renders one video at a time). The job state comes only from the
// server (GET /api/jobs/:id); nothing here pretends progress. Survives a page reload via sessionStorage.
export const useJobStore = create((set, get) => ({
  job: null, // { jobId, projectId, topic, kind, status, stages, progress, startedAt, error, result }

  start: async (url, body, meta = {}) => {
    if (get().job && !['done', 'error', 'cancelled'].includes(get().job.status)) throw new Error(t('job.busy'));
    const r = await api(url, { body });
    const job = { jobId: r.jobId, projectId: r.projectId || meta.projectId || null, topic: meta.topic || '', kind: meta.kind || 'create', status: r.status || 'script', stages: r.stages || null, progress: 0, startedAt: Date.now(), error: null, result: null };
    sessionStorage.setItem(KEY, JSON.stringify(job));
    set({ job });
    return get().poll();
  },

  // Polls until done/error/cancelled. Resolves with the version view, rejects on error.
  poll: async () => {
    for (;;) {
      const cur = get().job;
      if (!cur) return null;
      let j;
      try {
        j = await api(`/api/jobs/${cur.jobId}`);
      } catch (e) {
        if (e.status === 404) { get().clear(); throw new Error(t('job.lost')); }
        await sleep(2500); // temporary network problem: keep trying
        continue;
      }
      const next = { ...get().job, status: j.status, stages: j.stages || cur.stages, progress: j.progress || 0, projectId: j.projectId || cur.projectId, error: j.error || null, locations: j.locations || null, awaitingLocations: !!j.awaitingLocations, adaptation: j.adaptation || null };
      set({ job: next });
      if (j.status === 'done') {
        set({ job: { ...next, result: j.result } });
        sessionStorage.removeItem(KEY);
        await useProjectsStore.getState().refresh();
        return j.result;
      }
      if (j.status === 'error') { sessionStorage.removeItem(KEY); throw Object.assign(new Error(j.error || t('job.failed')), { jobFailed: true }); }
      if (j.status === 'cancelled') { sessionStorage.removeItem(KEY); throw Object.assign(new Error(t('job.cancelled')), { cancelled: true }); }
      await sleep(1200);
    }
  },

  cancel: async () => {
    const cur = get().job;
    if (!cur) return;
    await api(`/api/jobs/${cur.jobId}/cancel`, { body: {} });
  },

  resume: () => {
    try {
      const saved = JSON.parse(sessionStorage.getItem(KEY) || 'null');
      if (saved && !get().job) {
        set({ job: saved });
        return get().poll();
      }
    } catch { /* corrupt entry */ }
    return null;
  },

  clear: () => { sessionStorage.removeItem(KEY); set({ job: null }); },
}));

export const isRunning = (job) => !!job && !['done', 'error', 'cancelled'].includes(job.status);
