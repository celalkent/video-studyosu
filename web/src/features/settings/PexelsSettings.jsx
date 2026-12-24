import { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, Check, ExternalLink, Film, Trash2 } from 'lucide-react';
import { api } from '../../lib/api';
import { toast } from '../../store/useAppStore';
import { Button } from '../../components/ui/Button';
import { Callout, Card, CardHeader } from '../../components/ui/Card';
import { Field, Input } from '../../components/ui/Form';
import { ConfirmDialog } from '../../components/ui/Modal';
import { t, useT } from '../../i18n';

// Anahtar kaydedilmeden önce sunucuda Pexels'e küçük bir aramayla denenir. Ayarlar ve Gerçekçi Video sayfaları kullanır.
export function PexelsKeyForm({ onSaved, label }) {
  useT();
  const [key, setKey] = useState(''), [busy, setBusy] = useState(false), [error, setError] = useState('');
  const save = async (e) => {
    e.preventDefault(); setBusy(true); setError('');
    try { await api('/api/real/key', { body: { key: key.trim() } }); setKey(''); toast(t('real.key.saved'), { kind: 'success' }); onSaved?.(); } catch (x) { setError(x.message); } finally { setBusy(false); }
  };
  return (
    <form onSubmit={save} className="space-y-3">
      <a href="https://www.pexels.com/api/" target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 text-[13px] font-medium text-brand-700 underline underline-offset-4">{t('real.key.get')}<ExternalLink className="size-3.5" aria-hidden /></a>
      <Field id="pexels-key" label={label || t('real.key.label')} error={error}><Input id="pexels-key" type="password" autoComplete="off" maxLength={120} value={key} aria-invalid={!!error} onChange={(e) => setKey(e.target.value)} /></Field>
      <Button type="submit" icon={Check} disabled={busy || key.trim().length < 30}>{t('real.key.save')}</Button>
    </form>
  );
}

export function PexelsSettings() {
  useT();
  const [state, setState] = useState(null), [error, setError] = useState(''), [confirm, setConfirm] = useState(false);
  const load = useCallback(() => api('/api/real/key').then((s) => { setState(s); setError(''); }).catch((e) => setError(e.message)), []);
  useEffect(() => { load(); }, [load]);
  const remove = async () => { try { setState(await api('/api/real/key', { method: 'DELETE' })); toast(t('real.key.removed')); } catch (e) { toast(e.message, { kind: 'error' }); } finally { setConfirm(false); } };
  return (
    <Card>
      <CardHeader icon={Film} title={t('real.key.settings')} description={t('real.key.settingsDesc')} />
      <div className="space-y-4 p-5 pt-4">
        {error && <Callout tone="danger" icon={AlertTriangle}>{error}</Callout>}
        {state && (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm">{!state.var ? t('real.key.none') : state.ipucu ? t('real.key.active', { hint: state.ipucu }) : t('real.key.activeShort')}</p>
            {state.var && state.yonetici && <Button size="sm" variant="secondary" icon={Trash2} onClick={() => setConfirm(true)}>{t('real.key.remove')}</Button>}
          </div>
        )}
        {state?.yonetici && <PexelsKeyForm onSaved={load} label={state.var ? t('real.key.replace') : undefined} />}
        {state && !state.yonetici && !state.var && <p className="text-[13px] text-muted">{t('real.key.askAdmin')}</p>}
      </div>
      <ConfirmDialog open={confirm} title={t('real.key.remove')} confirmLabel={t('common.delete')} onClose={() => setConfirm(false)} onConfirm={remove}>{t('real.key.removeText')}</ConfirmDialog>
    </Card>
  );
}
