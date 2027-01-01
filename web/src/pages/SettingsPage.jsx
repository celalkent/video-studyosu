import { useState } from 'react';
import { UserRound, SlidersHorizontal, MonitorCog, Trash2, LayoutPanelLeft, ExternalLink } from 'lucide-react';
import { useAppStore, toast } from '../store/useAppStore';
import { useWizardStore } from '../store/useWizardStore';
import { FORMATS, DURATIONS } from '../lib/options';
import { Card, CardHeader } from '../components/ui/Card';
import { Switch, Segmented } from '../components/ui/Form';
import { Button } from '../components/ui/Button';
import { ConfirmDialog } from '../components/ui/Modal';
import { PageHeader } from './VideosPage';
import { AiModelSettings } from '../features/settings/AiModelSettings';
import { StockSettings } from '../features/settings/StockSettings';
import { UpdateSettings } from '../features/settings/Update';
import { BlenderStatus } from '../features/settings/BlenderStatus';
import { useT, useLang, LANGS } from '../i18n';

export function SettingsPage() {
  const t = useT();
  const lang = useLang((s) => s.lang);
  const setLang = useLang((s) => s.setLang);
  const { user, reduceMotion, setReduceMotion, sidebarCollapsed, toggleSidebar } = useAppStore();
  const values = useWizardStore((s) => s.values);
  const update = useWizardStore((s) => s.update);
  const drafts = useWizardStore((s) => s.drafts);
  const [confirm, setConfirm] = useState(false);

  return (
    <div className="max-w-3xl">
      <PageHeader title={t('nav.settings')} description={t('settings.description')} />
      <div className="space-y-6">
        <Card>
          <CardHeader icon={UserRound} title={t('settings.account')} />
          <div className="space-y-2 p-5 pt-4 text-sm">
            <p>{t('settings.signedInAs')} <strong>{user}</strong></p>
            <p className="text-[13px] text-muted">{t('settings.passwordBefore')} <code className="rounded bg-surface-2 px-1">npm run set-password -- {user} {t('settings.newPasswordArg')}</code> {t('settings.passwordAfter')}</p>
          </div>
        </Card>

        <UpdateSettings />

        <AiModelSettings />

        <StockSettings />

        <BlenderStatus />

        <Card>
          <CardHeader icon={SlidersHorizontal} title={t('settings.defaults')} description={t('settings.defaultsDesc')} />
          <div className="grid gap-5 p-5 pt-4 sm:grid-cols-2">
            <div><p className="mb-2 text-[13px] font-medium">{t('step.format')}</p><Segmented label={t('settings.defaultFormat')} value={values.format} onChange={(format) => update({ format })} options={FORMATS.map((f) => ({ value: f.value, label: f.label.split(' ')[0] }))} /></div>
            <div><p className="mb-2 text-[13px] font-medium">{t('step.duration')}</p><Segmented label={t('settings.defaultDuration')} value={values.duration} onChange={(duration) => update({ duration })} options={DURATIONS.map((d) => ({ value: d, label: t('units.sec', { n: d }) }))} /></div>
          </div>
        </Card>

        <Card>
          <CardHeader icon={MonitorCog} title={t('settings.appearance')} />
          <div className="space-y-5 p-5 pt-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div><p className="text-sm font-medium text-ink">{t('settings.uiLanguage')}</p><p className="text-[12px] text-muted">{t('settings.uiLanguageDesc')}</p></div>
              <Segmented label={t('settings.uiLanguage')} value={lang} onChange={setLang} options={LANGS.map((l) => ({ value: l, label: l === 'tr' ? 'Türkçe' : 'English' }))} />
            </div>
            <Switch label={t('settings.reduceMotion')} description={t('settings.reduceMotionDesc')} checked={reduceMotion} onChange={setReduceMotion} />
            <Switch label={t('settings.collapseSidebar')} description={t('settings.collapseSidebarDesc')} checked={sidebarCollapsed} onChange={toggleSidebar} />
          </div>
        </Card>

        <Card>
          <CardHeader icon={LayoutPanelLeft} title={t('settings.other')} />
          <div className="flex flex-wrap gap-3 p-5 pt-4">
            <a href="/klasik/" className="inline-flex h-10 items-center gap-2 rounded-xl border border-line bg-surface px-4 text-sm font-medium hover:bg-surface-2"><ExternalLink className="size-4" aria-hidden />{t('settings.classic')}</a>
            <Button variant="secondary" icon={Trash2} onClick={() => setConfirm(true)}>{t('settings.clearLocal')}</Button>
          </div>
        </Card>
      </div>
      <ConfirmDialog open={confirm} title={t('settings.clearTitle')} confirmLabel={t('settings.clear')} onClose={() => setConfirm(false)}
        onConfirm={() => { useWizardStore.setState({ drafts: [], topicHistory: [], draftId: null }); setConfirm(false); toast(t('settings.cleared')); }}>
        {t('settings.clearText', { n: drafts.length })}
      </ConfirmDialog>
    </div>
  );
}
