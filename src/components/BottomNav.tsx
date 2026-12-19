import { useLang, useT } from '../i18n';
import { navSections, type Tab } from './navSections';
import { tabLink } from '../hooks/useTabRoute';
import { OnTripMark } from './ui/OnTripMark';

interface BottomNavProps {
  activeTab: Tab;
  setActiveTab: (tab: Tab) => void;
  /** A ride is being followed: the Ruta tab says so from any other tab. */
  tripActive?: boolean;
  /** Away while the search is open: the keyboard needs the room, and the field stays in sight above it. */
  hidden?: boolean;
}

/**
 * The four places worth going, along the bottom: this is read one-handed, standing at a
 * stop, and the top third of a phone needs a second hand. 60 px targets, aimed at without looking.
 */
export function BottomNav({ activeTab, setActiveTab, tripActive = false, hidden = false }: BottomNavProps) {
  const t = useT();
  const lang = useLang();
  const items = navSections(t);
  // -1 on the two screens the bar does not list (notices, fares): the mark hides.
  const current = items.findIndex((item) => item.id === activeTab);
  return (
    <nav className={`relative sticky bottom-0 z-nav flex border-t border-line bg-bg pb-1.5 max-lg:order-2 lg:hidden ${hidden ? 'hidden' : ''}`} aria-label={t.nav.main}>
      {/* The mark slides from the tab you left to the one you chose, which is the whole of what a tab change looks like; `aria-current` says which tab is on. */}
      <span
        aria-hidden="true"
        className="absolute -top-px left-0 h-0.5 bg-accent transition-transform duration-move ease-enter"
        style={{ width: `${100 / items.length}%`, transform: `translateX(${Math.max(current, 0) * 100}%)`, opacity: current < 0 ? 0 : 1 }}
      />
      {items.map(({ id, Icon, label }) => {
        const on = activeTab === id;
        return (
          <a
            key={id}
            {...tabLink(id, setActiveTab, lang)}
            aria-current={on ? 'page' : undefined}
            className={`flex h-tab flex-1 flex-col items-center justify-center gap-1 transition-colors ${on ? 'text-accent' : 'text-ink-3'}`}
          >
            <span className="relative">
              <Icon className="h-5 w-5" aria-hidden="true" />
              {tripActive && id === 'plan' && <OnTripMark className="absolute -right-1.5 -top-1 border-strong border-bg bg-accent" />}
            </span>
            <span className={`text-label ${on ? 'font-semibold' : 'font-normal'}`}>{label}</span>
          </a>
        );
      })}
    </nav>
  );
}
