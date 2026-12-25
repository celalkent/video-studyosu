import { useState } from 'react';
import { motion } from 'motion/react';
import { Clapperboard, Eye, EyeOff, Sparkles, Film, Mic2 } from 'lucide-react';
import { api } from '../lib/api';
import { Button } from '../components/ui/Button';
import { Field, Input } from '../components/ui/Form';
import { useT } from '../i18n';
import { LanguageSwitch } from '../components/layout/LanguageSwitch';

export function LoginPage({ onLogin }) {
  const t = useT();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    if (!username.trim() || !password) { setError(t('login.required')); return; }
    setBusy(true);
    setError('');
    try {
      const r = await api('/api/login', { body: { username: username.trim(), password } });
      onLogin(r.user || username.trim(), r.areas);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="grid min-h-dvh lg:grid-cols-[1.1fr_1fr]">
      <div className="relative hidden overflow-hidden bg-forest-900 p-12 text-side-ink lg:flex lg:flex-col lg:justify-between">
        <div className="absolute inset-0 bg-[radial-gradient(80%_60%_at_20%_10%,rgb(63_181_147/0.25),transparent_60%),radial-gradient(60%_50%_at_90%_90%,rgb(11_122_98/0.35),transparent_60%)]" aria-hidden />
        <div className="relative flex items-center gap-3">
          <span className="grid size-10 place-items-center rounded-xl bg-gradient-to-br from-brand-400 to-brand-700"><Clapperboard className="size-5 text-white" aria-hidden /></span>
          <span className="text-lg font-semibold">{t('app.name')}</span>
        </div>
        <div className="relative max-w-md">
          <h1 className="text-4xl leading-tight font-semibold tracking-tight text-white">{t('login.hero')}</h1>
          <ul className="mt-8 space-y-4 text-side-muted">
            {[[Sparkles, t('login.feature1')], [Mic2, t('login.feature2')], [Film, t('login.feature3')]].map(([Icon, text]) => (
              <li key={text} className="flex items-center gap-3"><Icon className="size-5 text-brand-400" aria-hidden />{text}</li>
            ))}
          </ul>
        </div>
        <p className="relative text-[12px] text-side-muted/70">{t('login.privacy')}</p>
      </div>

      <div className="relative flex items-center justify-center p-6">
        <LanguageSwitch className="absolute top-4 right-4" />
        <motion.form initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} onSubmit={submit} noValidate className="w-full max-w-sm space-y-5">
          <div>
            <div className="mb-6 flex items-center gap-3 lg:hidden">
              <span className="grid size-10 place-items-center rounded-xl bg-forest-900"><Clapperboard className="size-5 text-brand-400" aria-hidden /></span>
              <span className="text-lg font-semibold">{t('app.name')}</span>
            </div>
            <h2 className="text-2xl font-semibold tracking-tight">{t('login.title')}</h2>
            <p className="mt-1 text-sm text-muted">{t('login.subtitle')}</p>
          </div>
          <Field label={t('login.username')} id="username">
            <Input id="username" autoComplete="username" value={username} onChange={(e) => setUsername(e.target.value)} autoFocus />
          </Field>
          <Field label={t('login.password')} id="password">
            <div className="relative">
              <Input id="password" type={show ? 'text' : 'password'} autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} className="pr-11" />
              <button type="button" onClick={() => setShow(!show)} aria-pressed={show} aria-label={show ? t('login.hidePassword') : t('login.showPassword')} className="absolute top-1/2 right-2 grid size-8 -translate-y-1/2 place-items-center rounded-lg text-muted hover:bg-surface-2">
                {show ? <EyeOff className="size-4" aria-hidden /> : <Eye className="size-4" aria-hidden />}
              </button>
            </div>
          </Field>
          {error && <p role="alert" className="rounded-lg bg-danger-50 px-3 py-2 text-[13px] text-danger-600">{error}</p>}
          <Button type="submit" size="lg" className="w-full" loading={busy}>{t('login.submit')}</Button>
        </motion.form>
      </div>
    </div>
  );
}
