import { useState } from 'react';
import { BellRing, MonitorSmartphone, MoonStar, SunMoon, Timer, Trash2 } from 'lucide-react';
import { version } from '../../package.json';
import { useT } from '../i18n';
import { WATCH_LEADS, type WatchLead } from '../utils/arrivals';
import type { RecentRoute } from '../hooks/useStoredList';
import { MoveToPhone } from './FavoritesDrawer';
import { SectionTitle } from './ui/SectionTitle';
import { Choices, Settings, type SettingsProps } from './ui/Settings';

/** Everything the app keeps that the reader put there: the four lists PRIVACY.md names. */
export interface SavedLists {
  stops: string[];
  lines: string[];
  recentStops: string[];
  recentRoutes: RecentRoute[];
}

interface SettingsViewProps extends SettingsProps {
  watchLead: WatchLead;
  setWatchLead: (minutes: WatchLead) => void;
  nightBanner: boolean;
  setNightBanner: (shown: boolean) => void;
  saved: SavedLists;
  onEraseSaved: () => void;
  onRestoreSaved: (saved: SavedLists) => void;
}

const Note = ({ children }: { children: string }) => <p className="mt-1.5 px-1 text-note text-ink-3">{children}</p>;

/**
 * The settings, out of the menu: how the app looks and opens, its alerts, and what it keeps on
 * the phone. The same pressed buttons as everywhere, grouped under titles, with a line under
 * each new one saying what it changes. Every change is kept on the device only.
 */
export function SettingsView({ watchLead, setWatchLead, nightBanner, setNightBanner, saved, onEraseSaved, onRestoreSaved, ...display }: SettingsViewProps) {
  const t = useT();
  // What the button cleared, kept while the screen is open so the same button can put it back,
  // as "Vistas hai pouco" does: one press, no dialog, and undone where it was done.
  const [erased, setErased] = useState<SavedLists | null>(null);
  const counts: [string, number][] = [
    [t.settings.savedStops, saved.stops.length],
    [t.settings.savedLines, saved.lines.length],
    [t.settings.recentStops, saved.recentStops.length],
    [t.settings.recentRoutes, saved.recentRoutes.length],
  ];
  const anything = counts.some(([, n]) => n > 0);
  return (
    // From a tablet up in two columns, what is chosen and what is kept: in one, the page scrolled between two blank margins.
    <div className="page page-gutter space-y-10 py-6 md:grid md:grid-cols-2 md:items-start md:gap-10 md:space-y-0">
      <div className="space-y-10">
      <section className="space-y-4">
        <SectionTitle icon={SunMoon}>{t.settings.display}</SectionTitle>
        <Settings {...display} />
      </section>

      <section className="space-y-4">
        <SectionTitle icon={BellRing}>{t.settings.alerts}</SectionTitle>
        <div>
          <Choices icon={Timer} label={t.settings.watchLead} choices={WATCH_LEADS.map((m) => ({ id: m, label: t.settings.minutes(m) }))} value={watchLead} onChoose={setWatchLead} />
          <Note>{t.settings.watchLeadNote}</Note>
        </div>
        <div>
          <Choices icon={MoonStar} label={t.settings.nightBanner} choices={[{ id: true, label: t.settings.show }, { id: false, label: t.settings.hide }]} value={nightBanner} onChoose={setNightBanner} />
          <Note>{t.settings.nightBannerNote}</Note>
        </div>
      </section>
      </div>

      <section className="space-y-4">
        <SectionTitle icon={MonitorSmartphone} subtitle={t.settings.savedNote}>
          {t.settings.saved}
        </SectionTitle>
        {anything || erased ? (
          <ul>
            {counts.map(([label, n]) => (
              <li key={label} className="flex items-center justify-between gap-3 border-b border-line px-1 py-2.5 text-body text-ink-2">
                <span>{label}</span>
                <span className="tnum font-semibold text-ink">{n}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="px-1 text-body text-ink-2">{t.settings.nothingSaved}</p>
        )}
        {saved.stops.length + saved.lines.length > 0 && <MoveToPhone stops={saved.stops} lines={saved.lines} />}
        {(anything || erased) && (
          <button
            onClick={() => {
              if (erased) {
                onRestoreSaved(erased);
                setErased(null);
              } else {
                setErased(saved);
                onEraseSaved();
              }
            }}
            className="btn btn-secondary w-full"
          >
            {!erased && <Trash2 className="h-4 w-4" aria-hidden="true" />}
            {erased ? t.planner.undoClear : t.settings.eraseAll}
          </button>
        )}
        {/* For the ear, as under "Vistas hai pouco": the eye sees the counts at nought and the button turned to undo. */}
        <span role="status" className="sr-only">
          {erased ? t.settings.erased : ''}
        </span>
      </section>

      <p className="px-1 text-note text-ink-3">{t.settings.version(version)}</p>
    </div>
  );
}
