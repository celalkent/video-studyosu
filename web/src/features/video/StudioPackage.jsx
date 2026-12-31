import { useEffect, useState } from 'react';
import { api } from '../../lib/api';
import { toast } from '../../store/useAppStore';
import { PackageCard } from './PublishPackage';
import { ShareButton } from '../../pages/SocialPage';

// Stüdyo videosunun yayın paketi. base: /api/brand/<kimlik> gibi; busy: iş sürerken (biter bitmez yeniden okunur).
// text: videonun kısa açıklaması; paket yokken (eski video) o gösterilir
export function StudioPackage({ base, lang, format, text, busy: jobRunning = false }) {
  const url = `${base}/publish?dil=${lang}&f=${format === 'yatay' ? 'yatay' : 'dikey'}`;
  const [pkg, setPkg] = useState(null), [busy, setBusy] = useState(false);
  useEffect(() => {
    let on = true;
    api(url).then((r) => { if (on) setPkg(r.publish); }).catch(() => { if (on) setPkg(null); });
    return () => { on = false; };
  }, [url, jobRunning]);
  const make = async () => {
    setBusy(true);
    try { setPkg((await api(url, { method: 'POST' })).publish); } catch (e) { toast(e.message, { kind: 'error' }); } finally { setBusy(false); }
  };
  return <PackageCard pkg={pkg} busy={busy} onMake={make} textUrl={`${url}&format=txt`} fallback={text} share={!jobRunning && <ShareButton source={base.split('/')[2]} id={base.split('/')[3]} lang={lang} format={format === 'yatay' ? 'yatay' : 'dikey'} />} />;
}
