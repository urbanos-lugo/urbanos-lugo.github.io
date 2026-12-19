import { useDeferredValue, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react';
import { flushSync } from 'react-dom';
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
import { sideBySide } from '../hooks/useTabRoute';

/**
 * How the search shows on a phone, below the screen it serves: the whole capsule; a round 🔍
 * that opens it, where the screen's own controls need the row (a board, a line); or nothing,
 * where the screen puts a field of its own there (the lines' list). From lg up it is always the
 * field in the bar at the top.
 */
export type SearchMode = 'full' | 'icon' | 'none';

interface SearchBarProps {
  mode: SearchMode;
  /** The rows are open: a phone hides its tabs while the keyboard is up. Held by the app, so the tabs go in the same frame. */
  open: boolean;
  onOpen: (open: boolean) => void;
  /** What scrolls under it, so the capsule folds while the page goes down. */
  scroller: RefObject<HTMLElement | null>;
  /** The tab on show: a new one starts unfolded. */
  tab: Tab;
  /** The slot for the screen's own controls beside the capsule (ui/Dock). */
  onDock: (slot: HTMLElement | null) => void;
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

/** A move smaller than this is the finger resting, not the page going up or down. */
const FOLD_STEP_PX = 24;
/** Between the top of the rows and the top of the screen, on a phone. */
const ROWS_GAP_PX = 8;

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
 * One field for stops, lines, streets and the app's screens. On a computer, the bar at the top;
 * on a phone, a capsule in the row above the tabs, where the thumb is: the rows open upward, the
 * best one next to the field, and the screen's own controls share the row (ui/Dock).
 */
export function SearchBar({ mode, open, onOpen: setOpen, scroller, tab, onDock, onSelectStop, onSelectLine, onSelectPlace, onShowPlace, placesOnMap = false, onOpenQrScanner, onOpenFavorites, savedCount, onOpenMenu, alertCount, onOpenTab, used }: SearchBarProps) {
  const t = useT();
  const [query, setQuery] = useState('');
  const boxRef = useRef<HTMLElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const iconRef = useRef<HTMLButtonElement>(null);
  const resultsRef = useRef<HTMLDivElement>(null);

  // Tapping anywhere else puts the results away, and so does Escape. The tap counts when the
  // finger lifts (WCAG 2.5.2): on the way down it was an action nobody could take back by
  // sliding off. Escape because the list comes back each time the field takes the focus,
  // over whatever is under it, and a reader has to be able to put it away without moving
  // (1.4.13). A tap on something no longer in the page is the 🔍 that opened the field and
  // gave it its place, not a tap elsewhere.
  useEffect(() => {
    if (!open) return;
    const away = (event: Event) => {
      const target = event.target as Node;
      if (target.isConnected && boxRef.current && !boxRef.current.contains(target)) setOpen(false);
    };
    // Closed by Escape from a board or a line, the field goes back to its 🔍, and so does the focus.
    const escape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      if (mode === 'icon') flushSync(() => setOpen(false));
      else setOpen(false);
      if (mode === 'icon') iconRef.current?.focus();
    };
    document.addEventListener('click', away);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('click', away);
      document.removeEventListener('keydown', escape);
    };
  }, [open, mode]);

  // Folded to «Buscar» while the page goes down, whole again as soon as it comes back up: the
  // reader is reading then, and the capsule need not take the row's width. A new tab starts whole.
  const [folded, setFolded] = useState(false);
  useEffect(() => setFolded(false), [tab]);
  useEffect(() => {
    const page = scroller.current;
    if (!page) return;
    let last = page.scrollTop;
    const onScroll = () => {
      const top = page.scrollTop;
      if (Math.abs(top - last) < FOLD_STEP_PX) return;
      setFolded(top > last && top > FOLD_STEP_PX);
      last = top;
    };
    page.addEventListener('scroll', onScroll, { passive: true });
    return () => page.removeEventListener('scroll', onScroll);
  }, []);

  const q = query.trim();
  const showRows = open && q.length > 0;
  // The rows lie over the screen like a sheet, and the back gesture puts them away the same way.
  useBackLayer(showRows, () => setOpen(false));
  // On a phone the rows rise from the field to the top of the screen, whatever the keyboard leaves.
  const [room, setRoom] = useState<number>();
  useLayoutEffect(() => {
    if (!showRows || sideBySide()) return setRoom(undefined);
    const fit = () => setRoom(Math.max(0, (boxRef.current?.getBoundingClientRect().top ?? 0) - ROWS_GAP_PX));
    fit();
    window.visualViewport?.addEventListener('resize', fit);
    return () => window.visualViewport?.removeEventListener('resize', fit);
  }, [showRows]);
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

  const stopRow = (stop: BusStop) => (
    <Row key={stop.id} onClick={choose(() => onSelectStop(stop))}>
      <KindIcon used={usedStop(used, stop)} icon={MapPin} />
      {/* The name keeps 6rem and the pole code goes under it when both do not fit: at 200%
          text the names spilled up to 130 px out of their box, over the code. */}
      <NameStack name={stop.name} hint={`${usedStop(used, stop) ? `${t.search.used} · ` : ''}${stop.zone} · ${t.common.lines(stop.lines.length)}`} size="emph" floor />
      <PoleCode code={poleCode(stop)} className="ml-auto" />
    </Row>
  );
  const lineRow = (line: BusLine) => (
    <Row key={line.id} onClick={choose(() => onSelectLine(line))}>
      <LineBadge number={line.number} color={line.color} size="md" />
      <span className="min-w-0 flex-1 break-words text-body font-medium">{line.name}</span>
    </Row>
  );
  // Two things to do with a place, both on its row: looking for it on the map, it went
  // straight to Ruta. The row does what the tab is for, the button beside it the other.
  const placeRow = ({ lm, stop, walkMeters }: (typeof places)[number]) => {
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
  };
  const screenRow = ({ id, Icon, label }: (typeof screens)[number]) => (
    <Row key={id} onClick={choose(() => onOpenTab(id))}>
      <Icon className="h-4.5 w-4.5 shrink-0 text-ink-3" aria-hidden="true" />
      <NameStack name={label} size="emph" />
    </Row>
  );
  // The row the search key opens, the first of the first kind found, on its own under its name:
  // on a phone it is the one next to the field, and the rest rise above it.
  const rows = { stops: stops.map(stopRow), lines: lines.map(lineRow), places: places.map(placeRow), screens: screens.map(screenRow) };
  const kinds = ['stops', 'lines', 'places', 'screens'] as const;
  const bestKind = kinds.find((kind) => rows[kind].length > 0);
  const best = bestKind && rows[bestKind][0];

  // A board or a line: the round 🔍 in the row until it is opened, then the whole field. Opened
  // and focused in the same tap, so the phone raises its keyboard (iOS only does from a tap).
  const field = mode === 'full' || open;
  const openField = () => {
    flushSync(() => setOpen(true));
    inputRef.current?.focus();
  };
  const phone = mode === 'none' ? 'max-lg:hidden' : field ? '' : 'max-lg:hidden';

  return (
    // A landmark, so a screen reader moving by landmark does not skip the search band; first in
    // the page at every width, as the bar at the top it was, and drawn above the tabs on a phone
    // (`order`). When the Tab key takes the focus out of it the results go too: left open, they
    // lay over the next controls on the page and the focus went behind them (2.4.11). Only a focus
    // that went somewhere: a tap on a row in Safari takes it nowhere, and the row has to stay to be tapped.
    <header
      ref={boxRef}
      onBlur={(event) => {
        if (event.relatedTarget instanceof Node && !event.currentTarget.contains(event.relatedTarget)) setOpen(false);
      }}
      className="dock relative bg-bg px-3 py-2 max-lg:order-1 lg:border-b lg:border-line lg:px-6 lg:py-3"
    >
      {/* Over the page and under the rows and the bars: a tap past the list puts it away and does nothing
          else. Whatever the list's edge left of a button, 21 px of one at "catedral", was a target (2.5.8). */}
      {showRows && <div aria-hidden="true" onClick={() => setOpen(false)} className="fixed inset-0 z-map-sheet lg:left-(--container-rail)" />}
      <div className={`flex items-center gap-2 ${showRows ? 'relative z-map-sheet' : ''}`}>
        {mode !== 'full' && !open && (
          <button ref={iconRef} type="button" onClick={openField} aria-label={t.search.fold} title={t.search.fold} className={`capsule w-bar-field shrink-0 justify-center text-ink-2 lg:hidden ${mode === 'none' ? 'hidden' : ''}`}>
            <Search className="h-4.5 w-4.5" aria-hidden="true" />
          </button>
        )}
        {/* The buttons in the bar are sized in px like the bar itself: in rem they doubled with
            the type inside a 46 px bar, and at 200% the QR button was pushed half out of it. */}
        <div className={`capsule flex-1 gap-2.5 pl-3 transition-[max-width] duration-move ease-enter ${folded && mode === 'full' && !open ? 'max-lg:max-w-capsule-fold' : 'max-lg:max-w-full'} ${phone}`}>
          <Search className="h-4.5 w-4.5 shrink-0 text-ink-3" aria-hidden="true" />
          <input
            ref={inputRef}
            id="site-search"
            type="text"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setOpen(true);
            }}
            onFocus={() => setOpen(true)}
            // The keyboard's search key opens the row next to the field, the best one: "hula" and
            // the key was the whole search. With no row for the words yet (still being worked
            // out, or none at all) it puts the keyboard away so the rows show.
            {...asTyped}
            enterKeyHint="search"
            onKeyDown={(e) => {
              if (e.key !== 'Enter') return walkRows(e, e.currentTarget, resultsRef.current);
              const first = settled ? resultsRef.current?.querySelector('button') : null;
              if (first) first.click();
              else e.currentTarget.blur();
            }}
            maxLength={MAX_QUERY_LENGTH}
            placeholder={folded && mode === 'full' && !open ? t.search.fold : t.search.placeholder}
            aria-label={t.search.placeholder}
            className="h-full min-w-0 flex-1 bg-transparent text-body text-ink outline-hidden placeholder:text-ink-3"
          />
          {/* While something is typed, the way to clear it takes the place of the saved stops and
              the scanner, which come back with an empty box. All three beside the words left the
              words 74 px of a 360 px phone, and with the text at 200 % none: the field was 0 px
              wide, and each letter went in before the last. The scanner is the computer's: on a
              phone it is on the stops' first screen, at the pole's reach. */}
          {q.length > 0 ? (
            <button onClick={choose(() => {})} className="flex h-tap-bar w-tap-bar shrink-0 items-center justify-center text-ink-3" aria-label={t.search.clear}>
              <X className="h-4.5 w-4.5" aria-hidden="true" />
            </button>
          ) : (
            <>
              <button onClick={onOpenFavorites} className="ml-auto flex h-tap-bar w-tap-bar shrink-0 items-center justify-center border-l border-line text-ink-2" aria-label={t.favourites.title} title={t.favourites.title}>
                <Star className={`h-4.5 w-4.5 stroke-filled ${savedCount > 0 ? 'text-warn-ink' : ''}`} fill={savedCount > 0 ? 'currentColor' : 'none'} aria-hidden="true" />
              </button>
              <button onClick={onOpenQrScanner} className="hidden h-tap-bar w-tap-bar shrink-0 items-center justify-center border-l border-line text-ink-2 lg:flex" aria-label={t.search.qr} title={t.search.qr}>
                <QrCode className="h-4.5 w-4.5" aria-hidden="true" />
              </button>
            </>
          )}
        </div>
        {/* The screen's own controls (ui/Dock), away while the search has the row. */}
        <div ref={onDock} className={`flex min-w-0 items-center gap-2 empty:hidden lg:hidden ${field ? 'shrink-0' : 'flex-1'} ${open ? 'hidden' : ''}`} />
        {/* The same badge as the drawer row: the count was only inside the drawer, so on a phone it existed for whoever opened the menu. */}
        <IconButton bar icon={Menu} onClick={onOpenMenu} label={alertCount > 0 ? `${t.menu.open}. ${t.menu.alerts}: ${alertCount}` : t.menu.open} className={`relative shrink-0 lg:hidden ${open ? 'hidden' : ''}`}>
          <CountBadge n={alertCount} overlay />
        </IconButton>
      </div>

      {/* What the rows hold, for the ear: the kinds present, or the "nothing matches" sentence, once the rows are current. */}
      <span role="status" className="sr-only">
        {showRows && settled
          ? [stops.length && t.search.stops, lines.length && t.search.lines, places.length && t.search.places, screens.length && t.search.screens].filter((kind): kind is string => typeof kind === 'string').join(', ') || t.search.none
          : ''}
      </span>

      {/* Down from the bar on a computer, the best row first; up from the field on a phone, the
          best row next to it and the rest above (column-reverse also starts its scroll there).
          Same order in the page either way, so the search key and ↓ meet the best row first. */}
      {showRows && (
        <div
          ref={resultsRef}
          onKeyDown={(e) => walkRows(e, inputRef.current, resultsRef.current)}
          style={room === undefined ? undefined : { maxHeight: room }}
          className="anim-drop absolute inset-x-3 z-results flex max-h-results-max flex-col overflow-y-auto rounded-card border border-edge bg-bg shadow-float max-lg:bottom-full max-lg:mb-1 max-lg:flex-col-reverse lg:top-full lg:mt-1 lg:inset-x-3.5"
        >
          {settled && !best && <p className="px-4 py-4 text-body text-ink-3">{t.search.none}</p>}
          {best && (
            <div>
              <Heading>{t.search.best}</Heading>
              {best}
            </div>
          )}
          {kinds.map((kind) => {
            const shown = kind === bestKind ? rows[kind].slice(1) : rows[kind];
            return (
              shown.length > 0 && (
                <div key={kind}>
                  <Heading>{t.search[kind]}</Heading>
                  {shown}
                </div>
              )
            );
          })}
        </div>
      )}
    </header>
  );
}
