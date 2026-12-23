import { Pencil, FileText, Users, Palette, RectangleHorizontal, Clock, Mic2 } from 'lucide-react';
import { AUDIENCES, STYLES, FORMATS, PROVIDERS, FOCUS, LEVELS, PURPOSES, VOICE_PROFILES, GENDERS, LANGUAGES, sceneCount } from '../../lib/options';
import { cn } from '../../lib/cn';
import { t, useT } from '../../i18n';

// defaultProvider: the server's provider (GET /api/audio/status), named when the wizard keeps the default
export function summaryRows(v, defaultProvider = null) {
  // Profil zorunlu: seçilmediyse "Seçilmedi" (Sade/Sinematik de birer yerleşik profildir)
  const style = !v.styleProfileId ? t('summary.notSelected') : v.styleProfileId.startsWith('builtin-') ? STYLES.find((s) => s.value === v.style)?.label : t('summary.styleProfile', { name: v.styleProfileName });
  const voice = v.narration
    ? [PROVIDERS[v.ttsProvider]?.label || (PROVIDERS[defaultProvider] ? t('summary.defaultNamed', { name: PROVIDERS[defaultProvider].label }) : t('summary.defaultProvider')), VOICE_PROFILES.find((p) => p.value === (v.voiceProfile || v.audience))?.label,
      v.voice !== 'otomatik' ? GENDERS.find((g) => g.value === v.voice)?.label : null, v.speechRate !== 1 ? t('summary.rate', { r: v.speechRate }) : null].filter(Boolean).join(' · ')
    : t('summary.silent');
  return [
    { step: 0, icon: FileText, label: t('step.topic'), value: v.topic.trim() || '—', extra: [t('summary.language', { lang: LANGUAGES.find((l) => l.value === (v.language || 'tr'))?.label }), v.brief.trim() ? t('summary.briefAdded') : null].filter(Boolean).join(' · ') },
    { step: 1, icon: Users, label: t('step.audience'), value: AUDIENCES.find((a) => a.value === v.audience)?.label, extra: [FOCUS.find((x) => x.value === v.focus)?.label, LEVELS.find((x) => x.value === v.level)?.label, PURPOSES.find((x) => x.value === v.purpose)?.label].join(' · ') },
    { step: 2, icon: Palette, label: t('stepNav.style'), value: style },
    { step: 3, icon: RectangleHorizontal, label: t('step.format'), value: FORMATS.find((f) => f.value === v.format)?.label, extra: String(v.template).startsWith('vid-') ? v.templateName : t(`templateStep.${v.template === 'dosya' ? 'dosya' : 'klasik'}`) },
    { step: 4, icon: Clock, label: t('step.duration'), value: t('durationStep.nSeconds', { n: v.duration }), extra: t('durationStep.approxScenes', { n: sceneCount(v.duration) }) },
    { step: 5, icon: Mic2, label: t('voiceStep.narration'), value: voice, extra: `${v.sfx ? t('summary.sfxOn') : t('summary.sfxOff')}${v.dialogue && v.narration ? ` · ${t('summary.dialogueOn')}` : ''}${v.effects && v.effects !== 'off' ? ` · ${t('summary.effects')}: ${t(`voiceStep.effectLevel.${v.effects}`)}` : ''}` },
  ];
}

// compact: the live summary rail next to the wizard
export function VideoSummary({ values, onEdit, compact = false, defaultProvider = null }) {
  useT();
  return (
    <dl className={cn('divide-y divide-line/70', compact ? 'text-[13px]' : '')}>
      {summaryRows(values, defaultProvider).map((r) => (
        <div key={r.label} className={cn('flex items-start gap-3', compact ? 'py-2.5' : 'py-4')}>
          <r.icon className={cn('shrink-0 text-brand-600', compact ? 'mt-0.5 size-4' : 'mt-0.5 size-[18px]')} aria-hidden />
          <div className="min-w-0 flex-1">
            <dt className="text-[12px] font-medium text-muted">{r.label}</dt>
            <dd className={cn('text-ink', compact ? 'line-clamp-2' : 'font-medium')}>{r.value}</dd>
            {r.extra && !compact && <dd className="text-[12px] text-muted">{r.extra}</dd>}
          </div>
          {onEdit && (
            <button type="button" onClick={() => onEdit(r.step)} className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[12px] font-medium text-brand-700 hover:bg-brand-50" aria-label={t('summary.editAria', { label: r.label })}>
              <Pencil className="size-3" aria-hidden />{compact ? '' : t('common.edit')}
            </button>
          )}
        </div>
      ))}
    </dl>
  );
}
