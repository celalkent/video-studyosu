import { useEffect, useState } from 'react';
import { Users, Check, Info, Box, Plus } from 'lucide-react';
import { api } from '../../lib/api';
import { useAppStore } from '../../store/useAppStore';
import { Badge, Callout, Skeleton } from '../../components/ui/Card';
import { SectionLabel } from './StepHeader';
import { CHECKER } from '../../pages/CharactersPage';
import { cn } from '../../lib/cn';
import { MAX_CHARACTERS, toggleCharacter, pruneSelection } from '../../lib/characterSelection';
import { useT } from '../../i18n';


// Görsel stil adımı > Karakterler: Mankenler kütüphanesinden en fazla 2 karakter. Seçim yoksa video eskisi gibi
// yerleşik çizim karakterleriyle hazırlanır. Kütüphaneden silinmiş bir karakter listeden ve seçimden düşer.
export function CharacterPicker({ values, update }) {
  const t = useT();
  const navigate = useAppStore((s) => s.navigate);
  const [list, setList] = useState(null);
  const selected = values.characterIds || [];

  useEffect(() => {
    api('/api/characters').then((r) => setList(r.characters)).catch(() => setList([]));
  }, []);
  // silinen karakter seçimden çıkar
  useEffect(() => {
    if (!list) return;
    const kept = pruneSelection(selected, list);
    if (kept.length !== selected.length) update({ characterIds: kept });
  }, [list]); // eslint-disable-line react-hooks/exhaustive-deps

  const toggle = (id) => update({ characterIds: toggleCharacter(selected, id) });
  const full = selected.length >= MAX_CHARACTERS;

  return (
    <section className="space-y-3" aria-label={t('wizardCharacters.title')}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <SectionLabel>{t('wizardCharacters.title')}</SectionLabel>
        <span className="text-[12px] text-muted" aria-live="polite">{t('wizardCharacters.count', { n: selected.length, max: MAX_CHARACTERS })}</span>
      </div>
      <p className="text-[13px] text-muted">{t('wizardCharacters.description')}</p>

      {list === null ? (
        <div className="grid grid-cols-3 gap-3 sm:grid-cols-4 lg:grid-cols-6"><Skeleton className="aspect-[3/4]" /><Skeleton className="aspect-[3/4]" /></div>
      ) : !list.length ? (
        <button type="button" onClick={() => navigate('/characters')} className="inline-flex items-center gap-2 rounded-xl border border-dashed border-line-strong px-4 py-2.5 text-sm font-medium text-brand-700 hover:border-brand-500 hover:bg-brand-50">
          <Plus className="size-4" aria-hidden />{t('wizardCharacters.empty')}
        </button>
      ) : (
        <ul className="grid grid-cols-3 gap-3 sm:grid-cols-4 lg:grid-cols-6" role="group" aria-label={t('wizardCharacters.title')}>
          {list.map((c) => {
            const on = selected.includes(c.id);
            const disabled = !on && full;
            return (
              <li key={c.id}>
                <button type="button" aria-pressed={on} disabled={disabled} onClick={() => toggle(c.id)} title={disabled ? t('wizardCharacters.limit', { max: MAX_CHARACTERS }) : undefined}
                  className={cn('group w-full overflow-hidden rounded-xl border bg-surface text-left transition', on ? 'border-brand-500 ring-2 ring-brand-500/30' : 'border-line hover:border-line-strong', disabled && 'cursor-not-allowed opacity-50')}>
                  <span className="relative block aspect-[3/4]" style={CHECKER}>
                    <img src={c.previewUrl} alt="" loading="lazy" className="h-full w-full object-contain p-2" />
                    {on && <span className="absolute top-2 right-2 grid size-6 place-items-center rounded-full bg-brand-600 text-white"><Check className="size-3.5" aria-hidden /></span>}
                  </span>
                  <span className="block p-2">
                    <span className="block truncate text-[13px] font-semibold text-ink">{c.name}</span>
                    <span className="block text-[11px] text-muted">{t('characters.poseCount', { n: c.poseCount })}</span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {full && <p className="flex items-center gap-1.5 text-[12px] text-muted"><Info className="size-3.5" aria-hidden />{t('wizardCharacters.limit', { max: MAX_CHARACTERS })}</p>}
      {selected.length > 0 && (
        <Callout tone="info" icon={Box} title={t('wizardCharacters.note3dTitle')}>{t('wizardCharacters.note3d')}</Callout>
      )}
      {selected.length > 0 && <div className="flex flex-wrap gap-1.5">{selected.map((id) => { const c = list && list.find((x) => x.id === id); return c ? <Badge key={id} tone="brand" icon={Users}>{c.name}</Badge> : null; })}</div>}
    </section>
  );
}
