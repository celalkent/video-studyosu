import { useEffect, useState } from 'react';
import { create } from 'zustand';
import { api, fetchAudioSample } from '../../lib/api';

// GET /api/audio/status, shared by the wizard and the Voice Studio page (cached for the session).
const useStatusStore = create((set, get) => ({
  status: null,
  error: null,
  loading: false,
  load: async (force = false) => {
    if (get().loading || (get().status && !force)) return;
    set({ loading: true });
    try { set({ status: await api('/api/audio/status'), error: null }); }
    catch (e) { set({ error: e.message }); }
    finally { set({ loading: false }); }
  },
}));

export function useAudioStatus() {
  const s = useStatusStore();
  useEffect(() => { s.load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return s;
}

// One sample plays at a time across the app.
let current = null;
export function useVoiceSample() {
  const [playing, setPlaying] = useState(null); // key of the playing sample
  const [loading, setLoading] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => () => { if (current) { current.audio.pause(); URL.revokeObjectURL(current.url); current = null; } }, []);

  const play = async (key, body) => {
    if (current) {
      current.audio.pause();
      URL.revokeObjectURL(current.url);
      const was = current.key;
      current = null;
      setPlaying(null);
      if (was === key) return; // second click stops
    }
    setError('');
    setLoading(key);
    try {
      const url = await fetchAudioSample(body);
      const audio = new Audio(url);
      current = { key, url, audio };
      audio.onended = () => { setPlaying(null); URL.revokeObjectURL(url); current = null; };
      await audio.play();
      setPlaying(key);
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(null);
    }
  };
  return { play, playing, loading, error };
}
