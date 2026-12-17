import { useEffect, useState } from 'react';
import { Plus, Info, Sparkles } from 'lucide-react';
import { api } from '../../lib/api';
import { QUALITIES, STYLES } from '../../lib/options';
import { useAppStore } from '../../store/useAppStore';
import { OptionGroup, Switch } from '../../components/ui/Form';
import { Badge, Skeleton } from '../../components/ui/Card';
import { StepHeader, SectionLabel } from './StepHeader';
import { CharacterPicker } from './CharacterPicker';
import { t, useT, fmtNumber } from '../../i18n';

// Preview images are real frames rendered by the video engine (scripts/render-previews.js).
export function StylePreview({ style, format = 'dikey', className = '' }) {
  return <img src={`/previews/${style}-${format}.jpg`} alt="" loading="lazy" className={`h-full w-full object-cover ${className}`} />;
}

export function PalettePreview({ palette = [] }) {
  const c = palette.length ? palette : ['#2a9d8f', '#e9c46a', '#f4a261', '#264653', '#fefae0'];
  return (
    <div className="relative h-full w-full overflow-hidden" style={{ background: `linear-gradient(135deg, ${c[3] || c[0]}, ${c[0]})` }}>
      <div className="absolute -right-6 -bottom-8 size-28 rounded-full opacity-90" style={{ background: c[1] }} />
      <div className="absolute top-5 left-5 size-12 rounded-2xl opacity-90" style={{ background: c[2] || c[1] }} />
      <div className="absolute inset-x-4 bottom-3 flex gap-1">{c.slice(0, 5).map((x) => <span key={x} className="h-2 flex-1 rounded-full ring-1 ring-white/40" style={{ background: x }} />)}</div>
    </div>
  );
}

// Ölçülmüş profilin kısa özeti: hareket hızı ve kesim sıklığı
const measuredHint = (p) => {
  const m = p.measured;
  const speed = t(m.motion_mean < 0.03 ? 'style.speedSlow' : m.motion_mean < 0.045 ? 'style.speedMedium' : 'style.speedFast');
  return `${p.style.motion_style}. ${t('style.measured', { speed, cuts: fmtNumber(p.metrics.cuts_per_minute) })}`;
};

export function StyleSelector({ values, update }) {
  useT();
  const navigate = useAppStore((s) => s.navigate);
  const [profiles, setProfiles] = useState(null);
  const [rec, setRec] = useState(null);
  const kid = values.audience === 'Çocuk';

  useEffect(() => {
    api('/api/styles').then((r) => setProfiles(r.profiles)).catch(() => setProfiles([]));
  }, []);
  // Konuya göre öneri (bilim → V1, vücut/sağlık → V3, hikâye → V2)
  useEffect(() => {
    const q = new URLSearchParams({ topic: values.topic || '', brief: (values.brief || '').slice(0, 600) });
    api(`/api/styles/recommend?${q}`).then(setRec).catch(() => setRec(null));
  }, [values.topic, values.brief]);

  const list = profiles || [];
  const refs = list.filter((p) => p.reference).sort((a, b) => (b.id === rec?.profileId) - (a.id === rec?.profileId));
  const own = list.filter((p) => !p.builtin);
  const profileOption = (p, sub) => ({ value: `profile:${p.id}`, label: p.name, sub, hint: (p.style && (p.style.art_style || p.style.mood)) || t('style.studioProfile'), palette: p.palette, base: p.base, profile: p, disabled: kid && p.base === 'sinematik' });
  const options = [
    ...refs.map((p) => ({ ...profileOption(p, p.id === rec?.profileId ? t('style.recommended') : t('style.measuredProfile')), hint: measuredHint(p), recommended: p.id === rec?.profileId })),
    // Sade / Sinematik de birer (yerleşik) profil olarak seçilir
    ...STYLES.map((s) => ({ ...s, value: `profile:builtin-${s.value}`, base: s.value, profile: { id: `builtin-${s.value}`, name: s.label }, disabled: kid && s.kidsOff })),
    ...own.map((p) => profileOption(p, t('style.profile'))),
  ];
  const value = values.styleProfileId ? `profile:${values.styleProfileId}` : null;
  const select = (v) => {
    const o = options.find((x) => x.value === v);
    if (!o) return;
    update({ style: o.base || 'sade', styleProfileId: o.profile.id, styleProfileName: o.profile.name, uiDetails: o.base === 'sinematik' && values.uiDetails });
  };

  return (
    <div className="space-y-8">
      <StepHeader step={3} title={t('style.title')} description={t('style.description')} />

      {rec && rec.profileId && (
        <p className="flex items-center gap-2 text-[13px] text-brand-800"><Sparkles className="size-4" aria-hidden />{rec.reason}</p>
      )}
      {!value && profiles !== null && <p role="note" className="text-[13px] text-muted">{t('style.pickToContinue')}</p>}

      <OptionGroup
        label={t('step.style')}
        value={value}
        onChange={select}
        columns="grid-cols-2 lg:grid-cols-3 xl:grid-cols-4"
        options={options}
        renderOption={(o, sel) => (
          <div>
            <div className="relative aspect-[4/5] overflow-hidden bg-surface-2">
              {o.palette ? <PalettePreview palette={o.palette} /> : <StylePreview style={o.preview} className={`transition-transform duration-500 ${sel ? 'scale-105' : 'group-hover:scale-105'}`} />}
              <div className="absolute inset-0 bg-gradient-to-t from-forest-950/60 via-transparent to-transparent" aria-hidden />
              <Badge tone={o.recommended ? 'brand' : 'dark'} icon={o.recommended ? Sparkles : undefined} className="absolute bottom-3 left-3">{o.sub}</Badge>
            </div>
            <div className="p-4">
              <div className="font-semibold text-ink">{o.label}</div>
              <div className="mt-0.5 line-clamp-2 text-[12px] text-muted">{o.disabled ? t('style.notForKids') : o.hint}</div>
            </div>
          </div>
        )}
      />
      {profiles === null && <div className="grid grid-cols-2 gap-3 lg:grid-cols-4"><Skeleton className="h-16" /><Skeleton className="h-16" /></div>}

      <div className="flex flex-wrap items-center gap-3">
        <button type="button" onClick={() => navigate('/styles')} className="inline-flex items-center gap-2 rounded-xl border border-dashed border-line-strong px-4 py-2.5 text-sm font-medium text-brand-700 hover:border-brand-500 hover:bg-brand-50">
          <Plus className="size-4" aria-hidden />{t('style.fromReference')}
        </button>
        <span className="inline-flex items-center gap-1.5 text-[12px] text-muted"><Info className="size-3.5" aria-hidden />{t('style.engineNote')}</span>
      </div>

      <CharacterPicker values={values} update={update} />

      <OptionGroup
        label={t('style.quality')}
        value={values.quality || 'auto'}
        onChange={(quality) => update({ quality })}
        columns="grid-cols-2 lg:grid-cols-5"
        options={QUALITIES}
        renderOption={(o) => (
          <div className="p-4">
            <div className="font-semibold text-ink">{o.label}</div>
            <div className="mt-0.5 line-clamp-2 text-[12px] text-muted">{o.hint}</div>
          </div>
        )}
      />

      <div className="max-w-xl space-y-4 rounded-2xl border border-line bg-surface p-5">
        <SectionLabel>{t('style.extra')}</SectionLabel>
        <Switch label={t('style.secondLine')} description={t('style.secondLineDesc')} checked={values.secondLine && !kid} disabled={kid} onChange={(secondLine) => update({ secondLine })} />
        <Switch label={t('style.uiDetails')} description={t('style.uiDetailsDesc')} checked={values.uiDetails && values.style === 'sinematik'} disabled={values.style !== 'sinematik'} onChange={(uiDetails) => update({ uiDetails })} />
      </div>
    </div>
  );
}

