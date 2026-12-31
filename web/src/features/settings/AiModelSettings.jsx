import { useEffect, useState } from 'react';
import { Cpu, Eye, EyeOff, PlugZap, Save, KeyRound, CheckCircle2, XCircle, Lock } from 'lucide-react';
import { api } from '../../lib/api';
import { toast } from '../../store/useAppStore';
import { Card, CardHeader, Callout, Badge, Skeleton } from '../../components/ui/Card';
import { Input, Field, Switch } from '../../components/ui/Form';
import { Button } from '../../components/ui/Button';
import { ConfirmDialog } from '../../components/ui/Modal';
import { t, useT, fmtSec } from '../../i18n';

// Sık kullanılan modeller (yazarak başka bir model de girilebilir).
const MODEL_SUGGESTIONS = [
  'nvidia/nemotron-3.5-lightning-30b-a3b',
  'nvidia/nemotron-3-ultra-550b-a55b',
  'thinkingmachines/inkling-2-small',
];
const VISION_SUGGESTIONS = ['meta/llama-3.2-11b-vision-instruct', 'meta/llama-3.2-90b-vision-instruct'];

const toForm = (s) => ({ model: s.model, apiKey: '', baseUrl: s.baseUrl, thinking: s.thinking, visionModel: s.visionModel, writer: s.writer });

// Ayarlar > Yapay zekâ modeli. Kaydedilen değerler sunucuda .env dosyasına yazılır ve hemen geçerli olur.
export function AiModelSettings() {
  useT();
  const [saved, setSaved] = useState(null);
  const [form, setForm] = useState(null);
  const [loadError, setLoadError] = useState('');
  const [showKey, setShowKey] = useState(false);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [test, setTest] = useState(null);
  const [error, setError] = useState('');
  const [confirmClear, setConfirmClear] = useState(false);

  useEffect(() => {
    api('/api/settings/ai')
      .then((s) => { setSaved(s); setForm(toForm(s)); })
      .catch((e) => setLoadError(e.message));
  }, []);

  const set = (patch) => { setForm((f) => ({ ...f, ...patch })); setTest(null); setError(''); };
  const dirty = saved && form && (form.apiKey.trim() !== '' || form.model.trim() !== saved.model || form.baseUrl.trim() !== saved.baseUrl
    || form.thinking !== saved.thinking || form.visionModel.trim() !== saved.visionModel || form.writer !== saved.writer);

  async function save() {
    setSaving(true); setError('');
    try {
      const s = await api('/api/settings/ai', { method: 'PUT', body: { ...form, apiKey: form.apiKey.trim() || undefined } });
      setSaved(s); setForm(toForm(s)); setShowKey(false);
      toast(s.changed?.length ? t('ai.saved') : t('ai.noChanges'));
    } catch (e) { setError(e.message); } finally { setSaving(false); }
  }

  async function runTest() {
    setTesting(true); setTest(null); setError('');
    try {
      setTest(await api('/api/settings/ai/test', { body: { model: form.model, apiKey: form.apiKey, baseUrl: form.baseUrl } }));
    } catch (e) { setTest({ ok: false, error: e.message }); } finally { setTesting(false); }
  }

  async function clearKey() {
    setConfirmClear(false); setSaving(true); setError('');
    try {
      const s = await api('/api/settings/ai', { method: 'PUT', body: { clearKey: true } });
      setSaved(s); setForm(toForm(s)); toast(t('ai.keyDeleted'));
    } catch (e) { setError(e.message); } finally { setSaving(false); }
  }

  const header = <CardHeader icon={Cpu} title={t('ai.title')} description={t('ai.description')} />;
  if (loadError) return <Card>{header}<div className="p-5 pt-4"><Callout tone="danger">{loadError}</Callout></div></Card>;
  if (!form) return <Card>{header}<div className="space-y-3 p-5 pt-4"><Skeleton className="h-10" /><Skeleton className="h-10" /></div></Card>;

  const ro = !saved.canEdit;
  return (
    <Card>
      {header}
      <form className="space-y-5 p-5 pt-4" onSubmit={(e) => { e.preventDefault(); if (dirty && !ro) save(); }}>
        {ro && <Callout tone="info" icon={Lock}>{t('ai.adminOnly')}</Callout>}

        <Field id="ai-key" label={t('ai.key')}
          hint={saved.hasKey ? t('ai.keyHintSaved') : t('ai.keyHintNew')}
          counter={saved.hasKey ? <Badge tone="brand" icon={KeyRound}>{t('ai.keySaved', { hint: saved.keyHint })}</Badge> : <Badge tone="warn">{t('ai.noKey')}</Badge>}>
          <div className="flex gap-2">
            <Input id="ai-key" type={showKey ? 'text' : 'password'} value={form.apiKey} disabled={ro}
              placeholder={saved.hasKey ? t('ai.keyPlaceholder') : 'nvapi-...'}
              autoComplete="new-password" spellCheck={false} onChange={(e) => set({ apiKey: e.target.value })} />
            <Button variant="secondary" size="icon" className="h-10 w-10" disabled={ro} aria-label={showKey ? t('ai.hideKey') : t('ai.showKey')}
              title={showKey ? t('ai.hide') : t('ai.show')} onClick={() => setShowKey((v) => !v)}>
              {showKey ? <EyeOff className="size-4" aria-hidden /> : <Eye className="size-4" aria-hidden />}
            </Button>
          </div>
          {!saved.hasKey && <a className="text-[13px] font-medium text-brand-700 underline underline-offset-4" href="https://build.nvidia.com/settings/api-keys" target="_blank" rel="noreferrer">{t('ai.getKey')}</a>}
        </Field>

        <fieldset disabled={ro}>
          <legend className="mb-2 text-[13px] font-medium text-ink">{t('ai.writer')}</legend>
          <div className="space-y-2">
            {[['', 'Auto'], [saved.writers.free, 'Free'], [saved.writers.fast, 'Fast'], ...(['', saved.writers.free, saved.writers.fast].includes(saved.writer) ? [] : [[saved.writer, 'Custom']])].map(([value, k]) => (
              <label key={k} className="flex cursor-pointer items-start gap-3 rounded-xl border border-line px-4 py-3 has-checked:border-brand-500 has-checked:bg-brand-50">
                <input type="radio" name="ai-writer" className="mt-0.5 size-4 accent-brand-600" checked={form.writer === value} onChange={() => set({ writer: value })} />
                <span>
                  <span className="block text-sm font-medium text-ink">{t(`ai.writer${k}`)}</span>
                  <span className="block text-[12px] text-muted">{k === 'Custom' ? value : t(`ai.writer${k}Desc`)}</span>
                </span>
              </label>
            ))}
          </div>
          <p className="mt-2 text-[12px] text-muted">{t('ai.writerHint')}</p>
        </fieldset>

        <details className="group rounded-xl border border-line px-4 py-3">
          <summary className="cursor-pointer text-[13px] font-medium text-ink">{t('ai.advanced')}</summary>
          <div className="mt-4 space-y-5">
            <Field id="ai-model" label={t('ai.model')} hint={t('ai.modelHint', { model: saved.defaultModel })}>
              <Input id="ai-model" list="ai-model-list" value={form.model} disabled={ro} placeholder={saved.defaultModel}
                autoComplete="off" spellCheck={false} onChange={(e) => set({ model: e.target.value })} />
              <datalist id="ai-model-list">{MODEL_SUGGESTIONS.map((m) => <option key={m} value={m} />)}</datalist>
            </Field>
            <Field id="ai-base" label={t('ai.baseUrl')} hint={t('ai.baseUrlHint', { url: saved.defaultBaseUrl })}>
              <Input id="ai-base" value={form.baseUrl} disabled={ro} placeholder={saved.defaultBaseUrl} spellCheck={false}
                onChange={(e) => set({ baseUrl: e.target.value })} />
            </Field>
            <Field id="ai-vision" label={t('ai.vision')} hint={t('ai.visionHint')}>
              <Input id="ai-vision" list="ai-vision-list" value={form.visionModel} disabled={ro} placeholder={t('ai.visionPlaceholder')}
                autoComplete="off" spellCheck={false} onChange={(e) => set({ visionModel: e.target.value })} />
              <datalist id="ai-vision-list">{VISION_SUGGESTIONS.map((m) => <option key={m} value={m} />)}</datalist>
            </Field>
            <Switch label={t('ai.thinking')} description={t('ai.thinkingDesc')}
              checked={form.thinking} disabled={ro} onChange={(thinking) => set({ thinking })} />
          </div>
        </details>

        {test && (
          <Callout tone={test.ok ? 'brand' : 'danger'} icon={test.ok ? CheckCircle2 : XCircle}
            title={test.ok ? t('ai.testOk') : t('ai.testFail')}>
            {test.ok ? t('ai.testOkText', { model: test.model, time: fmtSec(test.ms / 1000) }) : test.error}
          </Callout>
        )}
        {error && <Callout tone="danger">{error}</Callout>}

        {!ro && (
          <div className="flex flex-wrap items-center gap-3">
            <Button type="submit" icon={Save} loading={saving} disabled={!dirty}>{t('common.save')}</Button>
            <Button variant="secondary" icon={PlugZap} loading={testing} disabled={!form.apiKey.trim() && !saved.hasKey} onClick={runTest}>{t('ai.test')}</Button>
            {saved.hasKey && <Button variant="ghost" className="ml-auto text-danger-600" disabled={saving} onClick={() => setConfirmClear(true)}>{t('ai.deleteKey')}</Button>}
          </div>
        )}
      </form>
      <ConfirmDialog open={confirmClear} title={t('ai.deleteKeyTitle')} confirmLabel={t('common.delete')} onClose={() => setConfirmClear(false)} onConfirm={clearKey}>
        {t('ai.deleteKeyText')}
      </ConfirmDialog>
    </Card>
  );
}
