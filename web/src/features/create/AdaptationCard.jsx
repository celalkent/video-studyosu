import { FolderOpen, Palette, UserRound } from 'lucide-react';
import { Badge } from '../../components/ui/Card';
import { useT } from '../../i18n';

// Anlatım şablonunun bu konuya uyarlaması (senaristin seçtiği görünüm paketi, sunucu, dosyalar, ortak ders).
// Mekân onayı sırasında gösterilir: kullanıcı videonun nasıl kurulduğunu görür.
export function AdaptationCard({ adaptation: a }) {
  const t = useT();
  if (!a) return null;
  return (
    <section className="mt-8 rounded-2xl border border-line bg-surface-2/50 p-4 sm:p-5" aria-label={t('adaptation.title')}>
      <h3 className="flex items-center gap-2 font-semibold text-ink"><FolderOpen className="size-4 text-brand-600" aria-hidden />{t('adaptation.title')}</h3>
      <div className="mt-3 flex flex-wrap gap-2 text-[13px]">
        <Badge tone="brand"><Palette className="mr-1 inline size-3.5" aria-hidden />{t('adaptation.theme')}: {t(`adaptation.themes.${a.theme}`)}</Badge>
        {a.host?.costume || a.host?.set ? <Badge tone="neutral"><UserRound className="mr-1 inline size-3.5" aria-hidden />{[a.host.costume, a.host.set].filter(Boolean).join(' · ')}</Badge> : null}
        {a.lesson ? <Badge tone="neutral">{t('adaptation.lesson')}: {a.lesson}</Badge> : null}
      </div>
      {a.dossiers?.length ? (
        <ol className="mt-3 grid gap-2 sm:grid-cols-2">
          {a.dossiers.map((d) => (
            <li key={d.no} className="rounded-xl border border-line bg-surface px-3 py-2">
              <div className="text-[12px] font-semibold uppercase tracking-wide text-brand-600">{t('adaptation.dossier', { n: d.no })}</div>
              <div className="font-medium text-ink">{d.title}</div>
              {d.date || d.place ? <div className="text-[12px] text-muted">{[d.date, d.place].filter(Boolean).join(' · ')}</div> : null}
            </li>
          ))}
        </ol>
      ) : null}
    </section>
  );
}
