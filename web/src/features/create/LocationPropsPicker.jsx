import { useEffect, useState } from 'react';
import { Check, Plus, Info } from 'lucide-react';
import { api } from '../../lib/api';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Form';
import { Skeleton } from '../../components/ui/Card';
import { cn } from '../../lib/cn';
import { useT } from '../../i18n';

// Çizilebilen öğeler listesi bir kez alınır (sihirbaz ve mekân onayı aynı listeyi kullanır)
let catalogPromise = null;
export function usePropCatalog() {
  const [cat, setCat] = useState(null);
  useEffect(() => {
    if (!catalogPromise) catalogPromise = api('/api/location-props').catch((e) => { catalogPromise = null; throw e; });
    let live = true;
    catalogPromise.then((r) => live && setCat(r)).catch(() => live && setCat({ props: [], maxPerPlace: 4, maxWanted: 6 }));
    return () => { live = false; };
  }, []);
  return cat;
}

// Mekân öğeleri seçici: listedeki öğelere tıklayın ya da yazın (yazı listeye eşlenir; eşlenmeyen öğe çizilemez ve
// kullanıcıya söylenir). value: katalog kimlikleri; max: seçilebilecek en fazla öğe.
export function LocationPropsPicker({ value = [], onChange, max, disabled = false, idPrefix = 'loc-props' }) {
  const t = useT();
  const cat = usePropCatalog();
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null); // { tone: 'warn' | 'info', text }
  if (!cat) return <Skeleton className="h-16" />;
  const full = value.length >= max;
  const label = (id) => (cat.props.find((p) => p.id === id) || { label: id }).label;

  const toggle = (id) => {
    setMsg(null);
    if (value.includes(id)) onChange(value.filter((x) => x !== id));
    else if (!full) onChange([...value, id]);
    else setMsg({ tone: 'warn', text: t('locationProps.full', { max }) });
  };
  const add = async () => {
    const raw = text.trim();
    if (!raw) return;
    setBusy(true);
    try {
      const r = await api('/api/location-props/match', { body: { text: raw } });
      const next = [...value];
      const skipped = [];
      for (const id of r.ids) {
        if (next.includes(id)) continue;
        if (next.length >= max) skipped.push(label(id));
        else next.push(id);
      }
      onChange(next);
      setText('');
      const parts = [];
      if (r.unknown.length) parts.push(t('locationProps.unknown', { items: r.unknown.join(', ') }));
      if (skipped.length) parts.push(t('locationProps.full', { max }));
      setMsg(parts.length ? { tone: 'warn', text: parts.join(' ') } : null);
    } catch (e) {
      setMsg({ tone: 'warn', text: e.message });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap gap-1.5" role="group" aria-label={t('locationProps.listAria')}>
        {cat.props.map((p) => {
          const on = value.includes(p.id);
          return (
            <button
              key={p.id}
              type="button"
              aria-pressed={on}
              disabled={disabled || (!on && full)}
              onClick={() => toggle(p.id)}
              className={cn(
                'inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[12px] font-medium transition disabled:cursor-not-allowed disabled:opacity-45',
                on ? 'border-brand-500 bg-brand-50 text-brand-800' : 'border-line bg-surface text-ink hover:border-brand-300',
              )}
            >
              {on && <Check className="size-3" aria-hidden />}{p.label}
            </button>
          );
        })}
      </div>
      <div className="flex gap-2">
        <Input
          id={`${idPrefix}-text`}
          value={text}
          maxLength={120}
          disabled={disabled || busy}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); add(); } }}
          placeholder={t('locationProps.placeholder')}
          aria-label={t('locationProps.inputAria')}
        />
        <Button type="button" size="sm" variant="secondary" icon={Plus} loading={busy} disabled={disabled || !text.trim()} onClick={add}>{t('locationProps.add')}</Button>
      </div>
      <div className="flex items-center justify-between gap-2 text-[12px] text-muted">
        <span aria-live="polite">{t('locationProps.count', { n: value.length, max })}</span>
      </div>
      {msg && (
        <p className={cn('flex items-start gap-1.5 rounded-lg px-2.5 py-1.5 text-[12px]', msg.tone === 'warn' ? 'bg-warn-50 text-warn-800' : 'bg-surface-2 text-ink')} role="status">
          <Info className="mt-0.5 size-3.5 shrink-0" aria-hidden />{msg.text}
        </p>
      )}
    </div>
  );
}
