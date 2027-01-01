import { useEffect, useState } from 'react';
import { Gauge, Sparkles, Wrench } from 'lucide-react';
import { PageHeader } from '../components/layout/PageHeader';
import { Badge, Callout, Card } from '../components/ui/Card';
import { NOTES, VERSION, KINDS, isNew, markSeen, seenVersion } from '../lib/notes';
import { useT, useLang, fmtDate } from '../i18n';

const ICONS = { yeni: Sparkles, iyilestirme: Gauge, duzeltme: Wrench };

// Yama Notları (#/notlar): what each version added. Opens by itself once after an update (App.jsx).
export function NotesPage() {
  const t = useT();
  const lang = useLang((s) => s.lang);
  const [seen] = useState(seenVersion); // kept while the page is open, so the "new" marks stay visible
  useEffect(markSeen, []);
  return (
    <div className="max-w-3xl">
      <PageHeader title={t('nav.notlar')} description={t('notes.description')} />
      {isNew(VERSION, seen) && <Callout tone="brand" icon={Sparkles} className="mb-6">{t('notes.updated', { v: VERSION })}</Callout>}
      <div className="space-y-5">
        {NOTES.map((n) => (
          <Card key={n.surum} as="section" aria-labelledby={`v-${n.surum}`} className="p-5 sm:p-6">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
              <h2 id={`v-${n.surum}`} className="text-lg font-semibold text-ink tabular-nums">{t('notes.version', { v: n.surum })}</h2>
              {isNew(n.surum, seen) && <Badge tone="brand">{t('notes.new')}</Badge>}
              {n.surum === VERSION && <Badge>{t('notes.installed')}</Badge>}
              <span className="ml-auto text-[13px] text-muted">{fmtDate(`${n.tarih}T12:00:00`, { day: 'numeric', month: 'long', year: 'numeric' })}</span>
            </div>
            {KINDS.filter((k) => n[k]?.[lang]?.length).map((k) => {
              const Icon = ICONS[k];
              return (
                <div key={k} className="mt-5">
                  <h3 className="flex items-center gap-2 text-sm font-semibold text-brand-700"><Icon className="size-4" aria-hidden />{t(`notes.kind.${k}`)}</h3>
                  <ul className="mt-2 list-disc space-y-1.5 pl-6 text-sm leading-relaxed text-ink">{n[k][lang].map((x) => <li key={x}>{x}</li>)}</ul>
                </div>
              );
            })}
          </Card>
        ))}
      </div>
    </div>
  );
}
