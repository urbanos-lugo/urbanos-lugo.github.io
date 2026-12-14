import { useDeferredValue, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { History, Landmark, MapPin, Menu, Navigation, QrCode, Search, Star, X, type LucideIcon } from 'lucide-react';
import { BUS_LINES, poleCode } from '../data/transitData';
import { MAX_QUERY_LENGTH, calculateRelevanceScore, matchesQuery } from '../utils/searchUtils';
import { asAddress } from '../utils/addresses';
import { getNearestStopToCoords, rankStops, usedEnds, usedFirst, usedSites, usedStop, type Used } from '../utils/places';
import { BusLine, BusStop } from '../types';
import { useT } from '../i18n';
import { LineBadge } from './ui/LineBadge';
import { PoleCode } from './ui/PoleCode';
import { CountBadge } from './ui/CountBadge';
import { IconButton, asTyped, walkRows } from './ui/controls';
import { NameStack } from './ui/NameStack';
import { asideSections, navSections, type Tab } from './navSections';
import { useBackLayer } from '../hooks/useBackLayer';
import { useAddresses } from '../hooks/useAddresses';

interface TopBarProps {
  onSelectStop: (stop: BusStop) => void;
  onSelectLine: (line: BusLine) => void;
  /** A named place, which is not a stop, planned to by its name. */
  onSelectPlace: (query: string) => void;
  /** The same place shown on the map, with a pin and its sheet. */
  onShowPlace: (place: { name: string; lat: number; lng: number }) => void;
  /** On the map tab, a place's row shows it there and the button beside it plans to it; elsewhere, the other way round. */
  placesOnMap?: boolean;
  onOpenQrScanner: () => void;
  onOpenFavorites: () => void;
  savedCount: number;
  onOpenMenu: () => void;
  /** Notices in force, on the button that hides them: the drawer's badge is behind it. */
  alertCount: number;
  /** A screen asked for by name. */
  onOpenTab: (tab: Tab) => void;
  /** What the reader used before, first in the rows. */
  used: Used;
}

/**
 * The rows the box offers for a query: the best six stops, four lines and three places (each with
 * the stop that serves it and the walk to it), with what the reader used before first in each.
 */
function searchAll(q: string, used: Used) {
  if (!q) return { stops: [], lines: [], places: [] };
  return {
    stops: usedFirst(
      rankStops(q).map((x) => x.stop),
      (stop) => usedStop(used, stop),
      (stop) => stop.name,
      q,
    ).slice(0, 6),
    lines: BUS_LINES.map((l) => ({ l, score: calculateRelevanceScore(l.name, l.number, l.id, q, l.description) }))
      .filter((x) => x.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, 4)
      .map((x) => x.l),
    places: usedSites(q, 3, used).map((lm) => ({ lm, ...getNearestStopToCoords(lm.lat, lm.lng) })),
  };
}

/** The clock of «Vistas hai pouco» on a row the reader used before, in place of the row's own icon. */
const KindIcon = ({ used, icon: Icon }: { used: boolean; icon: LucideIcon }) => {
  const Shown = used ? History : Icon;
  return <Shown className="h-4.5 w-4.5 shrink-0 text-ink-3" aria-hidden="true" />;
};

const Heading = ({ children }: { children: string }) => <div className="caps-label px-4 pb-1.5 pt-3 text-ink-3">{children}</div>;
const Row = ({ onClick, children }: { onClick: () => void; children: ReactNode }) => (
  <button onClick={onClick} className="flex w-full flex-wrap items-center gap-x-3 gap-y-1 border-t border-line-soft px-cap-4 py-3 text-left">
    {children}
  </button>
);

/**
 * One field for stops, lines and streets, with the QR scanner attached to it: standing at
 * a pole, scanning the sticker is the shortest path from "I am here" to "these are my times".
 */
export function TopBar({ onSelectStop, onSelectLine, onSelectPlace, onShowPlace, placesOnMap = false, onOpenQrScanner, onOpenFavorites, savedCount, onOpenMenu, alertCount, onOpenTab, used }: TopBarProps) {
  const t = useT();
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const boxRef = useRef<HTMLElement>(null);
  const resultsRef = useRef<HTMLDivElement>(null);

  // Tapping anywhere else puts the results away, and so does Escape. The tap counts when the
  // finger lifts (WCAG 2.5.2): on the way down it was an action nobody could take back by
  // sliding off. Escape because the list comes back each time the field takes the focus,
  // over whatever is under it, and a reader has to be able to put it away without moving
  // (1.4.13).
  useEffect(() => {
    if (!open) return;
    const away = (event: Event) => {
      if (boxRef.current && !boxRef.current.contains(event.target as Node)) setOpen(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('click', away);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('click', away);
      document.removeEventListener('keydown', escape);
    };
  }, [open]);

  const q = query.trim();
  // The rows lie over the screen like a sheet, and the back gesture puts them away the same way.
  useBackLayer(open && q.length > 0, () => setOpen(false));
  // The letter paints before the list does: the rows are built from a deferred copy of the query, at low priority.
  const dq = useDeferredValue(q);
  // A street and a number asks for the doors, and so does a door of a recent trip that the words
  // answer; the rows are worked out again when they come.
  const doors = useAddresses(usedEnds(used, dq).find((end) => asAddress(end)) ?? dq);
  const { stops, lines, places } = useMemo(() => searchAll(dq, used), [dq, doors, used]);
  // The screens too, by their names: the notices and the fares were reached by the navigation
  // alone, and a set of pages needs a second way to each (WCAG 2.4.5).
  const screens = useMemo(() => (dq ? [...navSections(t), ...asideSections(t, 0)].filter((s) => matchesQuery(s.label, dq)) : []), [dq, t]);
  const settled = dq === q;
  const choose = (act: () => void) => () => {
    act();
    setQuery('');
    setOpen(false);
  };

  return (
    // A landmark, so a screen reader moving by landmark does not skip the search band. When the
    // Tab key takes the focus out of it the results go too: left open, they lay over the next
    // controls on the page and the focus went behind them (2.4.11). Only a focus that went
    // somewhere: a tap on a row in Safari takes it nowhere, and the row has to stay to be tapped.
    <header
      ref={boxRef}
      onBlur={(event) => {
        if (event.relatedTarget instanceof Node && !event.currentTarget.contains(event.relatedTarget)) setOpen(false);
      }}
      className="relative border-b border-line bg-bg px-cap-3.5 py-3 lg:px-6"
    >
      {/* Over the page and under the rows and the bars: a tap past the list puts it away and does nothing
          else. Whatever the list's edge left of a button, 21 px of one at "catedral", was a target (2.5.8). */}
      {open && q.length > 0 && <div aria-hidden="true" onClick={() => setOpen(false)} className="fixed inset-0 z-map-sheet lg:left-(--container-rail)" />}
      <div className={`flex items-center gap-2 ${open && q.length > 0 ? 'relative z-map-sheet' : ''}`}>
        {/* The buttons in the bar are sized in px like the bar itself: in rem they doubled with
            the type inside a 46 px bar, and at 200% the QR button was pushed half out of it.
            The field's focus ring is drawn on this box, the shape the eye takes for the field:
            the input inside had its outline taken off and nothing in its place. */}
        <div className="flex h-bar-field min-w-0 flex-1 items-center gap-2.5 overflow-hidden rounded-control border border-edge bg-surface pl-3 has-[input:focus-visible]:outline-focus has-[input:focus-visible]:outline-offset-focus has-[input:focus-visible]:outline-accent">
          <Search className="h-4.5 w-4.5 shrink-0 text-ink-3" aria-hidden="true" />
          <input
            id="site-search"
            type="text"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setOpen(true);
            }}
            onFocus={() => setOpen(true)}
            // The keyboard's search key opens the row at the top, the one the eye is already on:
            // "hula" and the key was the whole search. With no row for the words yet (still
            // being worked out, or none at all) it puts the keyboard away so the rows show.
            {...asTyped}
            enterKeyHint="search"
            onKeyDown={(e) => {
              if (e.key !== 'Enter') return walkRows(e, e.currentTarget, resultsRef.current);
              const first = settled ? resultsRef.current?.querySelector('button') : null;
              if (first) first.click();
              else e.currentTarget.blur();
            }}
            maxLength={MAX_QUERY_LENGTH}
            placeholder={t.search.placeholder}
            aria-label={t.search.placeholder}
            className="h-full min-w-0 flex-1 bg-transparent text-body text-ink outline-hidden placeholder:text-ink-3"
          />
          {/* While something is typed, the way to clear it takes the place of the saved stops and
              the scanner, which come back with an empty box. All three beside the words left the
              words 74 px of a 360 px phone, and with the text at 200 % none: the field was 0 px
              wide, and each letter went in before the last. */}
          {q.length > 0 ? (
            <button onClick={choose(() => {})} className="flex h-tap-bar w-tap-bar shrink-0 items-center justify-center text-ink-3" aria-label={t.search.clear}>
              <X className="h-4.5 w-4.5" aria-hidden="true" />
            </button>
          ) : (
            <>
              <button onClick={onOpenFavorites} className="ml-auto flex h-tap-bar w-tap-bar shrink-0 items-center justify-center border-l border-line text-ink-2" aria-label={t.favourites.title} title={t.favourites.title}>
                <Star className={`h-4.5 w-4.5 stroke-filled ${savedCount > 0 ? 'text-warn-ink' : ''}`} fill={savedCount > 0 ? 'currentColor' : 'none'} aria-hidden="true" />
              </button>
              <button onClick={onOpenQrScanner} className="flex h-tap-bar w-tap-bar shrink-0 items-center justify-center border-l border-line text-ink-2" aria-label={t.search.qr} title={t.search.qr}>
                <QrCode className="h-4.5 w-4.5" aria-hidden="true" />
              </button>
            </>
          )}
        </div>
        {/* The same badge as the drawer row: the count was only inside the drawer, so on a phone it existed for whoever opened the menu. */}
        <IconButton bar icon={Menu} onClick={onOpenMenu} label={alertCount > 0 ? `${t.menu.open}. ${t.menu.alerts}: ${alertCount}` : t.menu.open} className="relative shrink-0 lg:hidden">
          <CountBadge n={alertCount} overlay />
        </IconButton>
      </div>

      {/* What the rows hold, for the ear: the kinds present, or the "nothing matches" sentence, once the rows are current. */}
      <span role="status" className="sr-only">
        {open && q.length > 0 && settled
          ? [stops.length && t.search.stops, lines.length && t.search.lines, places.length && t.search.places, screens.length && t.search.screens].filter((kind): kind is string => typeof kind === 'string').join(', ') || t.search.none
          : ''}
      </span>

      {open && q.length > 0 && (
        <div
          ref={resultsRef}
          onKeyDown={(e) => walkRows(e, document.getElementById('site-search'), resultsRef.current)}
          className="anim-drop absolute inset-x-3.5 top-full z-results mt-1 max-h-results-max overflow-y-auto rounded-card border border-edge bg-bg shadow-float"
        >
          {settled && stops.length === 0 && lines.length === 0 && places.length === 0 && screens.length === 0 && <p className="px-4 py-4 text-body text-ink-3">{t.search.none}</p>}

          {stops.length > 0 && <Heading>{t.search.stops}</Heading>}
          {stops.map((stop) => (
            <Row key={stop.id} onClick={choose(() => onSelectStop(stop))}>
              <KindIcon used={usedStop(used, stop)} icon={MapPin} />
              {/* The name keeps 6rem and the pole code goes under it when both do not fit: at 200%
                  text the names spilled up to 130 px out of their box, over the code. */}
              <NameStack name={stop.name} hint={`${usedStop(used, stop) ? `${t.search.used} · ` : ''}${stop.zone} · ${t.common.lines(stop.lines.length)}`} size="emph" floor />
              <PoleCode code={poleCode(stop)} className="ml-auto" />
            </Row>
          ))}

          {lines.length > 0 && <Heading>{t.search.lines}</Heading>}
          {lines.map((line) => (
            <Row key={line.id} onClick={choose(() => onSelectLine(line))}>
              <LineBadge number={line.number} color={line.color} size="md" />
              <span className="min-w-0 flex-1 break-words text-body font-medium">{line.name}</span>
            </Row>
          ))}

          {places.length > 0 && <Heading>{t.search.places}</Heading>}
          {/* Two things to do with a place, both on its row: looking for it on the map, it went
              straight to Ruta. The row does what the tab is for, the button beside it the other. */}
          {places.map(({ lm, stop, walkMeters }) => {
            const toRoute = choose(() => onSelectPlace(lm.name));
            const toMap = choose(() => onShowPlace(lm));
            return (
              <div key={lm.name} className="flex items-center border-t border-line-soft pr-2">
                <button onClick={placesOnMap ? toMap : toRoute} className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-1 px-cap-4 py-3 text-left">
                  <KindIcon used={lm.used} icon={Landmark} />
                  <NameStack name={lm.name} hint={`${lm.used ? `${t.search.used} · ` : ''}${lm.instead ? `${t.search.notThisDoor(lm.instead)} · ` : ''}${t.search.nearestStop(stop.name, walkMeters)}`} size="emph" />
                </button>
                {placesOnMap ? (
                  <IconButton icon={Navigation} label={t.search.routeTo(lm.name)} title={t.search.routeTo(lm.name)} onClick={toRoute} />
                ) : (
                  <IconButton icon={MapPin} label={t.search.seeOnMap(lm.name)} title={t.search.seeOnMap(lm.name)} onClick={toMap} />
                )}
              </div>
            );
          })}

          {screens.length > 0 && <Heading>{t.search.screens}</Heading>}
          {screens.map(({ id, Icon, label }) => (
            <Row key={id} onClick={choose(() => onOpenTab(id))}>
              <Icon className="h-4.5 w-4.5 shrink-0 text-ink-3" aria-hidden="true" />
              <NameStack name={label} size="emph" />
            </Row>
          ))}
        </div>
      )}
    </header>
  );
}
