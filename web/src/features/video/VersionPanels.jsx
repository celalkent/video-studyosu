import { useState } from 'react';
import { motion } from 'motion/react';
import { History, RotateCcw, Send, Wand2, Download, Captions, AlertTriangle, MapPin } from 'lucide-react';
import { api } from '../../lib/api';
import { fmtDate, AUDIENCES, STYLES, FORMATS } from '../../lib/options';
import { toast } from '../../store/useAppStore';
import { Button } from '../../components/ui/Button';
import { Card, CardHeader, Badge, Callout } from '../../components/ui/Card';
import { Textarea, Counter } from '../../components/ui/Form';
import { cn } from '../../lib/cn';
import { QualityReport } from './QualityReport';
import { t, useT, locale } from '../../i18n';

export function VersionHistory({ project, selected, onSelect, onRestored, disabled }) {
  useT();
  const [busy, setBusy] = useState(null);
  const versions = [...project.versions].reverse();
  const latest = project.versions[project.versions.length - 1].version;
  const restore = async (v) => {
    setBusy(v.version);
    try {
      const nv = await api(`/api/videos/${project.projectId}/versions/${v.version}/restore`, { body: {} });
      toast(t('versions.restored', { v: v.version, nv: nv.version }), { kind: 'success' });
      await onRestored(nv);
    } catch (e) {
      toast(e.message, { kind: 'error' });
    } finally {
      setBusy(null);
    }
  };
  return (
    <Card>
      <CardHeader icon={History} title={t('versions.history')} description={t('versions.historyDesc', { n: project.versions.length })} />
      <ol className="mt-3 max-h-80 space-y-1 overflow-y-auto px-3 pb-3 scrollbar-thin">
        {versions.map((v) => {
          const on = v.version === selected;
          const what = v.restoredFrom ? t('versions.restoredFrom', { v: v.restoredFrom }) : v.request || t('versions.first');
          return (
            <li key={v.version}>
              <div className={cn('group flex items-start gap-3 rounded-xl px-3 py-2.5 transition-colors', on ? 'bg-brand-50 ring-1 ring-brand-200' : 'hover:bg-surface-2')}>
                <button type="button" onClick={() => onSelect(v.version)} aria-current={on ? 'true' : undefined} className="flex min-w-0 flex-1 items-start gap-3 text-left">
                  <span className={cn('mt-0.5 grid h-6 min-w-9 place-items-center rounded-md px-1.5 text-[12px] font-bold tabular-nums', on ? 'bg-brand-600 text-white' : 'bg-surface-2 text-ink ring-1 ring-line')}>v{v.version}</span>
                  <span className="min-w-0">
                    <span className="line-clamp-2 block text-[13px] text-ink">{what}</span>
                    <span className="block text-[11px] text-muted">{fmtDate(v.createdAt)}{v.changes && v.version > 1 && !v.restoredFrom ? ` · ${t('versions.scenesChanged', { n: v.changes.scenes.length })}` : ''}</span>
                  </span>
                </button>
                {v.version === latest ? <Badge tone="brand">{t('versions.current')}</Badge> : v.pruned ? <Badge>{t('versions.pruned')}</Badge> : (
                  <Button size="sm" variant="ghost" icon={RotateCcw} loading={busy === v.version} disabled={disabled || busy != null} onClick={() => restore(v)} aria-label={t('versions.restoreAria', { v: v.version })}>{t('versions.restore')}</Button>
                )}
              </div>
            </li>
          );
        })}
      </ol>
    </Card>
  );
}

const CHIP_KEYS = ['chip1', 'chip2', 'chip3', 'chip4', 'chip5', 'chip6'];

export function RevisionBox({ onSubmit, busy, disabled }) {
  useT();
  const [text, setText] = useState('');
  const send = async () => {
    const request = text.trim();
    if (!request) return;
    if (await onSubmit(request)) setText('');
  };
  return (
    <Card>
      <CardHeader icon={Wand2} title={t('revision.title')} description={t('revision.description')} />
      <div className="space-y-3 p-5 pt-4">
        <label htmlFor="rev" className="sr-only">{t('revision.label')}</label>
        <Textarea id="rev" rows={3} maxLength={500} value={text} disabled={disabled} onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); send(); } }}
          placeholder={t('revision.placeholder')} />
        <div className="flex flex-wrap gap-1.5" role="group" aria-label={t('revision.chips')}>
          {CHIP_KEYS.map((k) => t(`revision.${k}`)).map((c) => (
            <motion.button key={c} type="button" whileTap={{ scale: 0.95 }} disabled={disabled}
              onClick={() => setText((cur) => (cur.trim() ? `${cur.trim()}, ${c.toLocaleLowerCase(locale())}` : c))}
              className="rounded-full border border-line bg-surface-2 px-2.5 py-1 text-[12px] text-ink hover:border-brand-400 disabled:opacity-40">{c}</motion.button>
          ))}
        </div>
        <div className="flex items-center justify-between gap-2">
          <Counter value={text.length} max={500} />
          <Button icon={Send} onClick={send} loading={busy} disabled={disabled || !text.trim()}>{t('revision.submit')}</Button>
        </div>
      </div>
    </Card>
  );
}

export function VersionInfo({ project, version }) {
  useT();
  const d = version.design || {};
  const tags = [
    AUDIENCES.find((a) => a.value === project.audience)?.label,
    version.styleProfile ? version.styleProfile.name : STYLES.find((s) => s.value === d.style)?.label,
    FORMATS.find((f) => f.value === d.format)?.label,
    t('units.sec', { n: project.duration }),
    t('versions.scenes', { n: version.script.scenes.length }),
    version.locationInfo ? t('versions.locations', { n: version.locationInfo.count }) : null,
    version.audio?.narration ? t('versions.withAudio') : t('versions.silent'),
  ].filter(Boolean);
  return (
    <Card className="p-5">
      <div className="flex flex-wrap gap-1.5">{tags.map((tag) => <Badge key={tag}>{tag}</Badge>)}</div>
      <QualityReport key={`${version.projectId}-${version.version}`} version={version} />
      {version.locationInfo && (
        <Callout tone="info" icon={MapPin} className="mt-4">
          {t('versions.locationInfo', { n: version.locationInfo.count, min: version.locationInfo.min })}
          {version.locationInfo.added > 0 ? ` ${t('versions.locationsAdded', { n: version.locationInfo.added })}` : ''}
        </Callout>
      )}
      {version.warnings?.length > 0 && (
        <div className="mt-4 space-y-2">{version.warnings.map((w) => <Callout key={w} tone="warn" icon={AlertTriangle}>{w}</Callout>)}</div>
      )}
      {version.audio?.credit && <p className="mt-3 text-[12px] text-muted">{version.audio.credit}</p>}
      <div className="mt-4 grid grid-cols-2 gap-2">
        <a href={version.downloadUrl} download={version.fileName} className="inline-flex h-10 items-center justify-center gap-2 rounded-xl bg-brand-600 text-sm font-medium text-white shadow-soft hover:bg-brand-700">
          <Download className="size-4" aria-hidden />{t('videos.downloadMp4')}
        </a>
        <a href={`/api/videos/${version.projectId}/v/${version.version}/srt`} download className="inline-flex h-10 items-center justify-center gap-2 rounded-xl border border-line bg-surface text-sm font-medium hover:bg-surface-2">
          <Captions className="size-4" aria-hidden />{t('versions.srt')}
        </a>
      </div>
    </Card>
  );
}
