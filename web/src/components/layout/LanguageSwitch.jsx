import { useLang, LANGS } from '../../i18n';
import { cn } from '../../lib/cn';

// Üst bardaki dil seçici: iki bayrak düğmesi. Etkin dil tam opak ve altı çizili, diğeri soluk.
// Bayraklar emoji değil SVG (Windows emoji bayrakları "TR"/"GB" harfleri olarak gösterir).
const FLAGS = { tr: { src: '/flags/tr.svg', name: 'Türkçe' }, en: { src: '/flags/gb.svg', name: 'English' } };

export function LanguageSwitch({ className }) {
  const lang = useLang((s) => s.lang);
  const setLang = useLang((s) => s.setLang);
  return (
    <div role="group" aria-label="Language / Dil" className={cn('flex items-center gap-1', className)}>
      {LANGS.map((l) => {
        const on = l === lang;
        return (
          <button
            key={l}
            type="button"
            onClick={() => setLang(l)}
            aria-label={FLAGS[l].name}
            title={FLAGS[l].name}
            aria-pressed={on}
            lang={l}
            className={cn('relative grid h-8 w-10 place-items-center rounded-md transition-opacity hover:opacity-100 focus-visible:outline-2',
              on ? 'opacity-100' : 'opacity-45')}
          >
            <img src={FLAGS[l].src} alt="" aria-hidden className="h-[18px] w-[27px] rounded-[3px] object-cover shadow-[0_0_0_1px_rgb(0_0_0/0.12)]" />
            {on && <span className="absolute right-2 -bottom-0.5 left-2 h-[2px] rounded-full bg-brand-600" aria-hidden />}
          </button>
        );
      })}
    </div>
  );
}
