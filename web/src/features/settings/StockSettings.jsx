import { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, Check, ExternalLink, Film, Trash2 } from 'lucide-react';
import { api } from '../../lib/api';
import { toast } from '../../store/useAppStore';
import { Button } from '../../components/ui/Button';
import { Callout, Card, CardHeader } from '../../components/ui/Card';
import { Field, Input } from '../../components/ui/Form';
import { ConfirmDialog } from '../../components/ui/Modal';
import { t, useT } from '../../i18n';

// Anahtar kaydedilmeden önce sunucuda ilgili siteye küçük bir aramayla denenir. Ayarlar ve Gerçekçi Video sayfaları kullanır.
const LINKS = { stok: 'https://pixabay.com/api/docs/#api_search_videos', sketchfab: 'https://sketchfab.com/settings/password' };
export function StockKeyForm({ onSaved, kind = 'stok' }) {
  useT();
  const sf = kind === 'sketchfab', id = `${kind}-key`;
  const [key, setKey] = useState(''), [busy, setBusy] = useState(false), [error, setError] = useState('');
  const save = async (e) => {
    e.preventDefault(); setBusy(true); setError('');
    try { await api('/api/real/key', { body: { key: key.trim() } }); setKey(''); toast(t('real.key.saved'), { kind: 'success' }); onSaved?.(); } catch (x) { setError(x.message); } finally { setBusy(false); }
  };
  return (
    <form onSubmit={save} className="space-y-3">
      <a href={LINKS[kind]} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 text-[13px] font-medium text-brand-700 underline underline-offset-4">{t(sf ? 'real.key.sfGet' : 'real.key.get')}<ExternalLink className="size-3.5" aria-hidden /></a>
      <p className="text-[12px] text-muted">{t(sf ? 'real.key.sfSteps' : 'real.key.steps')}</p>
      <Field id={id} label={t(sf ? 'real.key.sfLabel' : 'real.key.label')} error={error}><Input id={id} type="password" autoComplete="off" maxLength={120} value={key} aria-invalid={!!error} onChange={(e) => setKey(e.target.value)} /></Field>
      <Button type="submit" icon={Check} disabled={busy || key.trim().length < 30}>{t('real.key.save')}</Button>
    </form>
  );
}

export function StockSettings() {
  useT();
  const [state, setState] = useState(null), [error, setError] = useState(''), [confirm, setConfirm] = useState(null);
  const load = useCallback(() => api('/api/real/key').then((s) => { setState(s); setError(''); }).catch((e) => setError(e.message)), []);
  useEffect(() => { load(); }, [load]);
  const remove = async () => { try { setState(await api(`/api/real/key/${confirm.id}`, { method: 'DELETE' })); toast(t('real.key.removed')); } catch (e) { toast(e.message, { kind: 'error' }); } finally { setConfirm(null); } };
  return (
    <Card>
      <CardHeader icon={Film} title={t('real.key.settings')} description={t('real.key.settingsDesc')} />
      <div className="space-y-4 p-5 pt-4">
        {error && <Callout tone="danger" icon={AlertTriangle}>{error}</Callout>}
        {state && (
          <ul className="space-y-2">
            {state.kaynaklar.map((k) => (
              <li key={k.id} className="flex flex-wrap items-center justify-between gap-3">
                <p className="text-sm"><strong>{k.ad}</strong> · {!k.var ? t('real.key.none') : k.ipucu ? t('real.key.active', { hint: k.ipucu }) : t('real.key.activeShort')}</p>
                {k.var && state.yonetici && <Button size="sm" variant="secondary" icon={Trash2} aria-label={t('real.key.remove', { name: k.ad })} onClick={() => setConfirm(k)}>{t('common.delete')}</Button>}
              </li>
            ))}
          </ul>
        )}
        {state?.yonetici && <StockKeyForm onSaved={load} />}
        {state?.yonetici && <div className="border-t border-line pt-4"><StockKeyForm kind="sketchfab" onSaved={load} /></div>}
        {state && !state.yonetici && !state.var && <p className="text-[13px] text-muted">{t('real.key.askAdmin')}</p>}
      </div>
      <ConfirmDialog open={!!confirm} title={t('real.key.remove', { name: confirm?.ad })} confirmLabel={t('common.delete')} onClose={() => setConfirm(null)} onConfirm={remove}>{t(confirm?.id === 'sketchfab' ? 'real.key.sfRemoveText' : 'real.key.removeText')}</ConfirmDialog>
    </Card>
  );
}
