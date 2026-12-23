import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { FOCUS, LEVELS, PURPOSES } from '../lib/options';
import { t } from '../i18n';
import { characterIdsForRequest } from '../lib/characterSelection';

// Step titles come from the dictionary (step.<id>) at render time.
export const STEPS = ['topic', 'audience', 'style', 'format', 'duration', 'voice', 'create']
  .map((id) => ({ id, get label() { return t(`step.${id}`); } }));

export const DEFAULTS = {
  topic: '',
  brief: '',
  focus: 'egitim',
  level: 'orta',
  purpose: 'anlat',
  audience: 'Herkes',
  style: 'sade',
  styleProfileId: null,
  styleProfileName: null,
  locationProps: [], // mekânlarda olması istenen öğeler (katalog kimlikleri, en fazla 6); boşsa yapay zekâ seçer
  autoLocations: false, // mekânlar otomatik onaylansın (ilk aday); kapalıysa her mekân elle onaylanır
  characterIds: [], // Mankenler kütüphanesinden en fazla 2 karakter (Görsel stil adımı); boşsa eski davranış
  format: 'dikey',
  template: 'klasik', // anlatım şablonu: klasik (eski yol) ya da dosya (dosya belgeseli, src/templates.js); vid-…: Videodan Üret analizi
  templateName: null, // Videodan Üret analizinin adı (yalnız gösterim)
  engine: '2d',
  duration: 30,
  secondLine: false,
  uiDetails: false,
  quality: 'auto',
  language: 'tr',
  narration: true,
  sfx: true,
  dialogue: false,
  effects: 'normal',
  ttsProvider: null,
  voiceProfile: null,
  voice: 'otomatik',
  speechRate: 1,
};

// Validation per step: returns an error message or null.
export function stepError(id, v) {
  if (id === 'topic') {
    if (!v.topic.trim()) return t('validation.topicRequired');
    if (v.topic.trim().length < 3) return t('validation.topicTooShort');
    if (v.topic.length > 300) return t('validation.topicTooLong');
    if (v.brief.length > 1100) return t('validation.briefTooLong');
  }
  if (id === 'style' && !v.styleProfileId) return t('validation.styleRequired');
  if (id === 'style' && v.audience === 'Çocuk' && v.style === 'sinematik') return t('validation.kidsCinematic');
  if (id === 'duration' && ![15, 30, 45, 60].includes(v.duration)) return t('validation.durationRequired');
  return null;
}

// Request body for POST /api/videos. Focus, level and purpose travel inside the brief the AI reads.
export function buildRequest(v) {
  const lines = [
    FOCUS.find((x) => x.value === v.focus)?.prompt,
    LEVELS.find((x) => x.value === v.level)?.prompt,
    PURPOSES.find((x) => x.value === v.purpose)?.prompt,
    v.brief.trim() ? `Anlatılacak noktalar:\n${v.brief.trim()}` : null,
  ].filter(Boolean);
  const body = {
    topic: v.topic.trim(), audience: v.audience, duration: v.duration, style: v.style, format: v.format,
    quality: v.quality || 'auto', language: v.language === 'en' ? 'en' : 'tr', secondLine: v.secondLine && v.audience !== 'Çocuk', uiDetails: v.uiDetails && v.style === 'sinematik',
    narration: v.narration, sfx: v.sfx, dialogue: !!(v.dialogue && v.narration && v.engine !== 'blender'), effects: v.engine === 'blender' ? 'off' : v.effects || 'normal', template: v.template || 'klasik', brief: lines.join('\n').slice(0, 2000),
  };
  if (v.engine === 'blender') body.engine = 'blender';
  body.styleProfileId = v.styleProfileId; // zorunlu (Stil adımı profil seçilmeden geçilmez; sunucu da reddeder)
  // Seçilen karakterler (en fazla 2): seçim yoksa alan gönderilmez, video eskisi gibi hazırlanır
  const characterIds = characterIdsForRequest(v.characterIds);
  if (characterIds) body.characterIds = characterIds;
  if (v.autoLocations && v.engine !== 'blender') body.autoApproveLocations = true;
  if (Array.isArray(v.locationProps) && v.locationProps.length) body.locationProps = [...new Set(v.locationProps)].slice(0, 6);
  if (v.narration) {
    if (v.ttsProvider) body.ttsProvider = v.ttsProvider;
    if (v.voiceProfile) body.voiceProfile = v.voiceProfile;
    if (v.voice !== 'otomatik') body.voice = v.voice;
    if (v.speechRate !== 1) body.speechRate = v.speechRate;
  }
  return body;
}

export const useWizardStore = create(
  persist(
    (set, get) => ({
      values: { ...DEFAULTS },
      step: 0,
      maxStep: 0,
      direction: 1,
      drafts: [], // { id, name, values, savedAt, error? }
      topicHistory: [],
      draftId: null,

      update: (patch) => set({ values: { ...get().values, ...patch } }),
      goTo: (step) => {
        const s = get();
        if (step < 0 || step >= STEPS.length) return;
        // Forward jumps only through valid steps
        for (let i = s.step; i < step; i++) if (stepError(STEPS[i].id, s.values)) return set({ step: i, direction: 1 });
        set({ step, direction: step >= s.step ? 1 : -1, maxStep: Math.max(s.maxStep, step) });
      },
      next: () => get().goTo(get().step + 1),
      back: () => get().goTo(get().step - 1),
      reset: (defaults = {}) => set({ values: { ...DEFAULTS, ...defaults }, step: 0, maxStep: 0, direction: -1, draftId: null }),
      // Seri: konu ve ayrıntı korunur, diğer tüm ayarlar seriden gelir; kullanıcı istediği adıma atlayabilir
      applySeries: (settings) => set({ values: { ...DEFAULTS, ...settings, topic: get().values.topic, brief: get().values.brief }, maxStep: STEPS.length - 1 }),
      // A template fills every step; the user starts at the topic (to change it) and may jump anywhere.
      applyTemplate: (templateValues) => set({ values: { ...DEFAULTS, ...templateValues }, step: 0, maxStep: STEPS.length - 1, direction: 1, draftId: null }),
      // Videodan Üret: tüm seçimler hazır gelir, kullanıcı özet adımında açılır ve istediği adıma dönebilir
      applyReference: (values) => set({ values: { ...DEFAULTS, ...values }, step: STEPS.length - 1, maxStep: STEPS.length - 1, direction: 1, draftId: null }),

      rememberTopic: (topic) => {
        const t = topic.trim();
        if (!t) return;
        set({ topicHistory: [t, ...get().topicHistory.filter((x) => x !== t)].slice(0, 8) });
      },
      saveDraft: ({ error } = {}) => {
        const s = get();
        const id = s.draftId || `d${Date.now().toString(36)}`;
        const draft = { id, name: s.values.topic.trim() || t('drafts.untitled'), values: s.values, step: s.step, savedAt: new Date().toISOString(), error: error || null };
        set({ drafts: [draft, ...s.drafts.filter((d) => d.id !== id)].slice(0, 30), draftId: id });
        return draft;
      },
      openDraft: (id) => {
        const d = get().drafts.find((x) => x.id === id);
        if (!d) return;
        set({ values: { ...DEFAULTS, ...d.values }, step: d.step || 0, maxStep: STEPS.length - 1, draftId: id, direction: 1 });
      },
      deleteDraft: (id) => set({ drafts: get().drafts.filter((d) => d.id !== id), draftId: get().draftId === id ? null : get().draftId }),
    }),
    { name: 'studio-wizard', version: 1 },
  ),
);
