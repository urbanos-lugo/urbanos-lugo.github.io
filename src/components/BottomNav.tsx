import { Menu } from 'lucide-react';
import { useLang, useT } from '../i18n';
import { asideSections, navSections, type Tab } from './navSections';
import { tabLink } from '../hooks/useTabRoute';
import { OnTripMark } from './ui/OnTripMark';
import { CountBadge } from './ui/CountBadge';

export interface BottomNavProps {
  activeTab: Tab;
  setActiveTab: (tab: Tab) => void;
  /** A ride is being followed: the Ruta tab says so from any other tab. */
  tripActive?: boolean;
  /** Away while the search is open: the keyboard needs the room, and the field stays in sight above it. */
  hidden?: boolean;
  /** The fifth tab, «Máis», opens a sheet rather than a screen. */
  onMore: () => void;
  moreOpen: boolean;
  /** Notices in force, on «Máis», which holds them. */
  alertCount: number;
}

/**
 * The four places worth going and «Máis», along the bottom: this is read one-handed, standing at
 * a stop, and the top third of a phone needs a second hand. 60 px targets, aimed at without looking.
 */
export function BottomNav({ activeTab, setActiveTab, tripActive = false, hidden = false, onMore, moreOpen, alertCount }: BottomNavProps) {
  const t = useT();
  const lang = useLang();
  const items = navSections(t);
  // The notices, the fares and the settings are opened from «Máis», which is marked while one is on show.
  const onMoreScreen = asideSections(t, 0).some((s) => s.id === activeTab);
  const current = onMoreScreen ? items.length : items.findIndex((item) => item.id === activeTab);
  const tab = (on: boolean) => `flex h-tab flex-1 flex-col items-center justify-center gap-1 transition-colors ${on ? 'text-accent' : 'text-ink-3'}`;
  return (
    <nav className={`relative sticky bottom-0 z-nav flex border-t border-line bg-bg pb-1.5 max-lg:order-2 lg:hidden ${hidden ? 'hidden' : ''}`} aria-label={t.nav.main}>
      {/* The mark slides from the tab you left to the one you chose, which is the whole of what a tab change looks like; `aria-current` says which tab is on. */}
      <span
        aria-hidden="true"
        className="absolute -top-px left-0 h-0.5 bg-accent transition-transform duration-move ease-enter"
        style={{ width: `${100 / (items.length + 1)}%`, transform: `translateX(${Math.max(current, 0) * 100}%)`, opacity: current < 0 ? 0 : 1 }}
      />
      {items.map(({ id, Icon, label }) => {
        const on = activeTab === id;
        return (
          <a key={id} {...tabLink(id, setActiveTab, lang)} aria-current={on ? 'page' : undefined} className={tab(on)}>
            <span className="relative">
              <Icon className="h-5 w-5" aria-hidden="true" />
              {tripActive && id === 'plan' && <OnTripMark className="absolute -right-1.5 -top-1 border-strong border-bg bg-accent" />}
            </span>
            <span className={`text-label ${on ? 'font-semibold' : 'font-normal'}`}>{label}</span>
          </a>
        );
      })}
      {/* The name begins with what shows, the word and then the count (2.5.3), so the word comes
          first in the markup and the icon with its count is drawn above it; then what is counted. */}
      <button
        type="button"
        onClick={onMore}
        aria-haspopup="dialog"
        aria-expanded={moreOpen}
        aria-current={onMoreScreen ? 'page' : undefined}
        aria-label={alertCount > 0 ? `${t.nav.more}, ${alertCount}, ${t.menu.alerts}` : undefined}
        className={tab(onMoreScreen)}
      >
        <span className={`text-label ${onMoreScreen ? 'font-semibold' : 'font-normal'}`}>{t.nav.more}</span>
        {/* Drawn as nothing in a flex column; read, it keeps the word and the count apart. */}{' '}
        <span className="relative order-first">
          <Menu className="h-5 w-5" aria-hidden="true" />
          <CountBadge n={alertCount} overlay />
        </span>
      </button>
    </nav>
  );
}
