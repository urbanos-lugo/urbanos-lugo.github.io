import { asideSections, navSections, type Tab } from './navSections';
import { tabLink } from '../hooks/useTabRoute';
import { useLang, useT } from '../i18n';
import { LanguageChoice, type SettingsProps } from './ui/Settings';
import type { Lang } from '../i18n';
import { CountBadge } from './ui/CountBadge';
import { OnTripMark } from './ui/OnTripMark';
import { Wordmark } from './ui/Wordmark';

interface SideNavProps extends Pick<SettingsProps, 'start'> {
  setLang: (lang: Lang) => void;
  activeTab: Tab;
  setActiveTab: (tab: Tab) => void;
  /** To the first screen of the tab the app opens on. */
  onHome: () => void;
  alertCount: number;
  /** A ride is being followed: the Ruta row says so from any other section. */
  tripActive?: boolean;
}

const row = (on: boolean) => `flex h-tap items-center gap-3 rounded-control px-3 text-left text-body ${on ? 'bg-ink font-semibold text-bg' : 'font-medium text-ink-2 hover:bg-surface hover:text-ink'}`;

/**
 * The desktop shell's left rail: the same four destinations as the phone's bottom bar,
 * where a pointer lives instead of where a thumb reaches, with the language at its foot.
 * Never rendered below lg.
 */
export function SideNav({ activeTab, setActiveTab, onHome, alertCount, tripActive = false, ...settings }: SideNavProps) {
  const t = useT();
  const lang = useLang();
  return (
    // A landmark, so a screen reader moving by landmark does not meet a rail with holes in it.
    <aside aria-label={t.nav.appName} className="hidden w-rail shrink-0 flex-col border-r border-line bg-bg lg:flex">
      <div className="px-5 pb-4 pt-5">
        <Wordmark start={settings.start} onHome={onHome} />
      </div>

      <nav className="flex flex-col gap-0.5 px-2.5" aria-label={t.nav.main}>
        {navSections(t).map(({ id, Icon, label }) => {
          const on = activeTab === id;
          return (
            <a key={id} {...tabLink(id, setActiveTab, lang)} aria-current={on ? 'page' : undefined} className={row(on)}>
              <Icon className="h-4.5 w-4.5 shrink-0" aria-hidden="true" />
              <span className="flex-1">{label}</span>
              {tripActive && id === 'plan' && <OnTripMark className={`shrink-0 ${on ? 'bg-bg' : 'bg-accent'}`} />}
            </a>
          );
        })}
      </nav>

      <div className="mt-5 flex flex-col gap-0.5 border-t border-line px-2.5 pt-4">
        {asideSections(t, alertCount).map(({ id, Icon, label, badge, name }) => (
          <a key={id} {...tabLink(id, setActiveTab, lang)} aria-current={activeTab === id ? 'page' : undefined} aria-label={name} className={row(activeTab === id)}>
            <Icon className="h-4.5 w-4.5 shrink-0" aria-hidden="true" />
            <span className="flex-1">{label}</span>
            {/* As in the menu: a space between the words and the count, so the text matches the name. */}{' '}
            <CountBadge n={badge} />
          </a>
        ))}
      </div>

      <div className="mt-auto flex flex-col gap-3 border-t border-line p-3.5">
        <LanguageChoice setLang={settings.setLang} />
        <p className="px-1 text-note text-ink-3">{t.menu.sourceShort}</p>
      </div>
    </aside>
  );
}
