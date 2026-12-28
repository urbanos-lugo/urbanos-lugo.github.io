import { useState, useEffect, useMemo, useRef, startTransition } from 'react';
import { Moon } from 'lucide-react';
import { CloseButton } from './components/ui/controls';
import { StopArrivalsView } from './components/StopArrivalsView';
import { StopHome } from './components/StopHome';
import { LinesView } from './components/LinesView';
import { RoutePlannerView } from './components/RoutePlannerView';
import { TripCompanionView } from './components/TripCompanionView';
import { AlertsView } from './components/AlertsView';
import { FaresView } from './components/FaresView';
import { SettingsView, type SavedLists } from './components/SettingsView';
import { FavoritesDrawer } from './components/FavoritesDrawer';
import { FeedbackModal } from './components/FeedbackModal';
import { QrScannerModal } from './components/QrScannerModal';
import type { SearchMode } from './components/SearchBar';
import { DockContext } from './components/ui/Dock';
import { useKeyboardFit } from './hooks/useKeyboardFit';
import { AppBars } from './components/AppBars';
import { SideNav } from './components/SideNav';
import { ErrorBoundary } from './components/ErrorBoundary';
import { useTouchMotion } from './hooks/useTouchMotion';
import { useTripCompanion } from './hooks/useTripCompanion';
import { useFavourites, useRecentRoutes, useRecentStops } from './hooks/useStoredList';
import type { Used } from './utils/places';
import { langFromLocation, sideBySide, useTabRoute, type Screen } from './hooks/useTabRoute';
import { useServiceAlerts } from './hooks/useServiceAlerts';
import { useLargeText, useTheme } from './hooks/useTheme';
import { useClock } from './hooks/useClock';
import { Lang, LangContext, translations } from './i18n';
import { BUS_STOPS, BUS_LINES, stopById } from './data/transitData';
import { HULA, PATHS, isCrawler, pickLang, type Tab } from './routes';
import { navSections, type NavTab } from './components/navSections';
import { pageHead } from './seo';
import { DEFAULT_WATCH_LEAD, networkAtRest, watchLeadFrom, type WatchLead } from './utils/arrivals';
import { warmSearch } from './utils/places';
import { dayWord } from './utils/serviceLabels';
import { readString, writeString } from './utils/storage';
import { savedFromLink, type Saved } from './utils/links';
import { sectionedNotices } from './utils/operatorNotices';
import { changesNow, latestRun, readNoticeChanges, runsAt } from './utils/noticeChanges';
import { BusStop, BusLine } from './types';
import { Pane } from './components/ui/Pane';
import { Kept } from './components/ui/Kept';
import { later } from './components/ui/later';

// The map renderer and its layers are only needed on the map tab, so they load with it.
const InteractiveMap = later(() => import('./components/Map/TransitMap').then((m) => m.TransitMap));

const LANG_KEY = 'urbanos-lugo-lang';

/** The address's language if it names one; else remembered, else the browser's (routes.ts says why a crawler gets Galician). */
const initialLang = (): Lang =>
  pickLang({ address: langFromLocation(), crawler: isCrawler(navigator.userAgent), stored: readString(LANG_KEY), browser: navigator.language });

const START_KEY = 'urbanos-lugo-start';

/**
 * The tab the bare address opens on: the stops unless the reader chose another in the
 * settings, for whoever goes straight to the lines every time. A link that names a tab, a stop
 * or a line still opens what it names. Anything stored that is not a bar tab is ignored.
 */
const storedStart = (): NavTab => {
  const stored = readString(START_KEY);
  return navSections(translations('gl')).find((s) => s.id === stored)?.id ?? 'stops';
};

const stopIds = new Set(BUS_STOPS.map((s) => s.id));
const lineIds = new Set(BUS_LINES.map((l) => l.id));

export default function App() {
  const [lang, setLang] = useState<Lang>(initialLang);
  // The open tab lives in the address bar, with the language, and what is open on it in the
  // history's entry, so the back gesture moves between screens and steps out of a board first.
  const mainRef = useRef<HTMLElement>(null);
  const [start, setStartTab] = useState<NavTab>(storedStart);
  const setStart = (tab: NavTab) => {
    setStartTab(tab);
    writeString(START_KEY, tab === 'stops' ? null : tab);
  };
  /** The ride in progress, above the tabs: it goes on whatever screen the reader looks at, and the app opens on it. */
  const companion = useTripCompanion(lang);
  useTouchMotion();
  const [screen, go, popped] = useTabRoute(start, lang, mainRef, companion.trip !== null);
  const activeTab = screen.tab;
  /** What was last open on each tab, so the bar goes back to it, as the stops tab always did with its board. */
  const lastOn = useRef<Partial<Record<Tab, Screen>>>({});
  lastOn.current[activeTab] = screen;
  // The board needs a stop from the first render: the one the entry or the link names, else the busiest interchange.
  const [selectedStop, setSelectedStop] = useState<BusStop>(() => (screen.stop && stopById(screen.stop)) || [...BUS_STOPS].sort((a, b) => b.lines.length - a.lines.length)[0]);
  /** The map must not draw that default as chosen: a big blue dot on a stop nobody picked. */
  const [stopWasChosen, setStopWasChosen] = useState(false);
  /** What the reader asked the map to show, so it can stop guessing between its stop and its line. */
  const [mapFocus, setMapFocus] = useState<'stop' | 'line' | 'place'>('line');
  /** A place from the search, shown on the map rather than routed to; the nonce shows it again when asked twice. */
  const [mapPlace, setMapPlace] = useState<{ name: string; lat: number; lng: number; nonce: number } | null>(null);
  /** No line until somebody opens one; the map started with 1.1 drawn over a choice nobody had made. */
  const [selectedLine, setSelectedLine] = useState<BusLine | null>(null);
  /** A place chosen in the search box, on its way to the planner as a destination. A counter, so asking for the same place twice is two asks. */
  const [placeRequest, setPlaceRequest] = useState<{ query: string; nonce: number } | null>(null);
  /**
   * The map stays mounted between visits — a remount was a fresh WebGL context and a fresh
   * style download every time — but nothing before the first: it is a lazy chunk.
   */
  const [mapEverOpened, setMapEverOpened] = useState(false);
  /**
   * The stops, the lines and the planner stay mounted too once opened, behind `hidden`, so a
   * tab is as it was left: they were torn down at every change of tab, and with them an alarm
   * set on a board, a warning on a departure, a planned trip and the lines' filter.
   */
  // The boards from the start when a bell was left on: it rings from any tab, and lives with them.
  const [bellsLeft] = useState(() => readString('urbanos-lugo-alerts') !== null);
  const opened = useRef(new Set<Tab>(bellsLeft ? ['stops'] : []));
  /** What the last bell to ring said, until it is put away. */
  const [rung, setRung] = useState<string | null>(null);
  opened.current.add(activeTab);
  useEffect(() => {
    if (activeTab === 'map') setMapEverOpened(true);
  }, [activeTab]);

  // The search's names worked out a few milliseconds at a time while the page has nothing else
  // to do (warmSearch): the first search, Ruta's opening among them, met them all at once.
  // Without requestIdleCallback (Safari) a short step every tenth of a second does the same.
  useEffect(() => {
    const idle = typeof requestIdleCallback === 'function' ? requestIdleCallback : (step: IdleRequestCallback) => window.setTimeout(() => step({ didTimeout: false, timeRemaining: () => 8 }), 100);
    const cancel = typeof cancelIdleCallback === 'function' ? cancelIdleCallback : window.clearTimeout;
    let next = 0;
    let handle = 0;
    const step = (deadline: IdleDeadline) => {
      next = warmSearch(next, performance.now() + deadline.timeRemaining());
      if (next >= 0) handle = idle(step);
      // Then the map's code, from the copy the service worker already keeps: read at the tap, the map
      // came after it. Not on a first visit, which would pay for a map nobody may open.
      else if (navigator.serviceWorker?.controller) void InteractiveMap.preload().catch(() => undefined);
    };
    handle = idle(step);
    return () => cancel(handle);
  }, []);

  // The stops tab opens on the saved-stops home; choosing a stop anywhere switches it to that stop's board.
  const boardStop = screen.stop ? stopById(screen.stop) : undefined;
  const [recentStopIds, rememberStop, clearRecentStops] = useRecentStops();
  const [favoriteStopIds, toggleFavoriteStop, clearFavoriteStops] = useFavourites('urbanos_lugo_fav_stops', stopIds);
  const [favoriteLineIds, toggleFavoriteLine, clearFavoriteLines] = useFavourites('urbanos_lugo_fav_lines', lineIds);
  // Here and not in Ruta, so the search box at the top knows the trips too.
  const recentRoutes = useRecentRoutes();
  const [routes, rememberRoute, clearRoutes] = recentRoutes;
  const saved: SavedLists = { stops: favoriteStopIds, lines: favoriteLineIds, recentStops: recentStopIds, recentRoutes: routes };
  const eraseSaved = () => {
    clearFavoriteStops();
    clearFavoriteLines();
    clearRecentStops();
    clearRoutes();
  };
  // Put back in the order they were kept: the stars in theirs, the recent lists oldest first, so the newest ends on top.
  const restoreSaved = (lists: SavedLists) => {
    lists.stops.forEach(toggleFavoriteStop);
    lists.lines.forEach(toggleFavoriteLine);
    [...lists.recentStops].reverse().forEach(rememberStop);
    [...lists.recentRoutes].reverse().forEach(rememberRoute);
  };
  const [watchLead, setWatchLeadNow] = useState<WatchLead>(() => watchLeadFrom(readString('urbanos-lugo-watch-lead')));
  const setWatchLead = (minutes: WatchLead) => {
    setWatchLeadNow(minutes);
    writeString('urbanos-lugo-watch-lead', minutes === DEFAULT_WATCH_LEAD ? null : String(minutes));
  };
  const used = useMemo<Used>(() => ({ stops: new Set([...favoriteStopIds, ...recentStopIds]), ends: routes.flatMap((route) => [route.from, route.to]) }), [favoriteStopIds, recentStopIds, routes]);
  // Kept on the device, like the feedback prompt's: closed for the session only, the banner came
  // back every night and with every reload, to say again what its reader already knew.
  const [isNightBannerDismissed, setIsNightBannerDismissed] = useState(() => readString('urbanos-lugo-night-banner-off') === '1');
  // Shown again from the settings: closed once, it had no way back.
  const setNightBanner = (shown: boolean) => {
    setIsNightBannerDismissed(!shown);
    writeString('urbanos-lugo-night-banner-off', shown ? null : '1');
  };
  const dismissNightBanner = () => setNightBanner(false);
  // Stops and lines another phone handed over (links.ts savedLink), from the link this page
  // opened on or from the scanner: offered in the saved panel, never added unasked.
  const [incoming, setIncoming] = useState<Saved | null>(() => savedFromLink(window.location.href));
  const [isFavoritesOpen, setIsFavoritesOpen] = useState(() => incoming !== null);
  useEffect(() => {
    // Off the address once read, so a reload or the address copied on does not offer them again.
    if (savedFromLink(window.location.href)) window.history.replaceState(window.history.state, '', window.location.pathname + window.location.search);
  }, []);
  const offer = (saved: Saved) => {
    setIncoming(saved);
    setIsFavoritesOpen(true);
  };
  const incomingNew = incoming && { stops: incoming.stops.filter((id) => !favoriteStopIds.includes(id)), lines: incoming.lines.filter((id) => !favoriteLineIds.includes(id)) };
  const offered = incomingNew && incomingNew.stops.length + incomingNew.lines.length > 0 ? incomingNew : null;
  const addIncoming = () => {
    offered?.stops.forEach(toggleFavoriteStop);
    offered?.lines.forEach(toggleFavoriteLine);
    setIncoming(null);
  };
  const [isQrModalOpen, setIsQrModalOpen] = useState(false);
  const [dock, setDock] = useState<HTMLElement | null>(null);
  useKeyboardFit();
  const [feedbackModal, setFeedbackModal] = useState<{ open: boolean; stop?: BusStop }>({ open: false });
  const [feedbackPromptDismissed, setFeedbackPromptDismissed] = useState(() => readString('urbanos-lugo-feedback-seen') === '1');
  const openFeedback = (stop?: BusStop) => setFeedbackModal({ open: true, stop });
  const dismissFeedbackPrompt = () => {
    setFeedbackPromptDismissed(true);
    writeString('urbanos-lugo-feedback-seen', '1');
  };
  const [theme, setTheme] = useTheme();
  const [largeText, setLargeText] = useLargeText();
  const t = translations(lang);

  // The "no service" banner comes from the runs the boards read: no bus on the road, and the next one's day and time.
  const now = useClock(60_000);
  const rest = useMemo(() => networkAtRest(now), [now]);
  const isOutOfService = rest.atRest;

  /** The operator's notices, fetched once here for everybody who shows them, and only while their own days last. */
  const alerts = useServiceAlerts(now);
  // A notice written out line by line goes on the lines and boards it names; a stale snapshot's would be last week's news.
  const operatorNotices = alerts.stale ? [] : sectionedNotices(alerts.data?.alerts);
  // What those notices change, read once: closed and moved stops, lines running late. Each screen asks it about its own moment.
  const noticeChanges = useMemo(() => readNoticeChanges(operatorNotices, now), [alerts.data, alerts.snapshotAt, now]);
  // A festival night the notice extends: the timetable says nothing runs, and the banner must not.
  const runningTonight = isOutOfService ? (changesNow(noticeChanges, now)?.lines ?? []).filter((change) => runsAt(change, now)) : [];

  // Each copy of index.html ships its language's head; once the app knows who is reading, the
  // page and the tab title say so, from the same table, because a search engine takes the
  // title the running page sets. The stops tab is the root's screen and has the root's title,
  // and a line's page its line's, as its static copy does.
  const titledLine = activeTab === 'lines' ? screen.line : undefined;
  const screenTitle = titledLine
    ? pageHead(PATHS.lines, lang, titledLine).title
    : ({ stops: t.nav.stops, lines: t.nav.lines, map: t.nav.map, plan: t.nav.plan, info: t.menu.alerts, fares: t.menu.fares, settings: t.menu.settings } satisfies Record<Tab, string>)[activeTab];
  useEffect(() => {
    document.documentElement.lang = lang;
    document.title = pageHead(activeTab === 'stops' ? '' : PATHS[activeTab], lang, titledLine).title;
    writeString(LANG_KEY, lang);
  }, [lang, activeTab, titledLine]);

  /**
   * A tab from the bar, the menu or the search: what was last open on it, as a step of its own.
   * The tab already on screen, tapped again, goes to its first screen, and from there to its
   * top, as a phone's own tab bars do: the way back from a board or a line was a link in the
   * top corner, the furthest place from a thumb. Not the ride, which is the tab's screen.
   */
  const goToTab = (tab: Tab) => {
    if (tab !== activeTab) return go({ ...(lastOn.current[tab] ?? { tab }), over: false });
    if ((screen.stop || screen.line || screen.trip) && !screen.ride) return screen.over ? window.history.back() : go({ tab }, true);
    mainRef.current?.scrollTo({ top: 0, behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  };
  /** The app's name: the first screen of the tab it opens on, where the bar goes back to what was last open on it. Not over a ride. */
  const goHome = () => (activeTab === start || (start === 'plan' && companion.trip) ? goToTab(start) : go({ tab: start }));
  /**
   * A stop's board or a line's page. Opened from its own tab's list it goes over the list, and
   * the way back is the history's; from anywhere else it is a step of its own. Side by side,
   * where the list stays on screen, it replaces what was open rather than add a step.
   */
  const openOnTab = (next: Screen) => {
    // A board opened from a planned trip sent its own back to the saved stops, away from the answer.
    if (activeTab !== next.tab) return go(activeTab === 'plan' || activeTab === 'map' ? { ...next, from: activeTab } : next);
    const side = sideBySide();
    go({ ...next, over: !side && !screen.stop && !screen.line }, side);
  };
  /** Back to the list: the history's way if the board or the line was put over it. */
  const backToList = (tab: Tab) => (screen.over || screen.from ? window.history.back() : go({ tab }, true));
  /**
   * A handler that sets state beside a change of screen, all of it in the screen's transition
   * (useTabRoute's go): state set at once was read against the screen still on show, and the
   * effect below un-chose a stop picked from the saved stops before its board arrived.
   */
  const together =
    <A extends unknown[]>(handler: (...args: A) => void) =>
    (...args: A) =>
      startTransition(() => handler(...args));
  /** `at`: the stop it was opened from, which the line's route marks. None from the lines' own list or the search. */
  const openLine = together((line: BusLine, at?: BusStop) => {
    setSelectedLine(line);
    openOnTab({ tab: 'lines', line: line.id, ...(at ? { at: at.id } : {}) });
  });
  const openHospital = together(() => openOnTab({ tab: 'lines', line: HULA }));
  /** `viaQr`: the reader got here off the sticker on that pole. Cleared on every other route in. */
  const selectStop = together((stop: BusStop, viaQr = false) => {
    setSelectedStop(stop);
    setStopWasChosen(true);
    rememberStop(stop.id);
    openOnTab({ tab: 'stops', stop: stop.id, ...(viaQr ? { qr: true } : {}) });
  });
  // Leaving the board un-chooses the stop for the map too, by the app's back or the system's.
  useEffect(() => {
    if (activeTab === 'stops' && !boardStop) setStopWasChosen(false);
  }, [activeTab, boardStop]);
  /** A place as the planner's destination, beside whatever origin is set, for «Calcular ruta»: the search box's places and a stop's "Como chegar". */
  const planTo = together((query: string) => {
    setPlaceRequest((prev) => ({ query, nonce: (prev?.nonce ?? 0) + 1 }));
    go({ tab: 'plan' });
  });
  const showPlaceOnMap = (place: { name: string; lat: number; lng: number }) => {
    const set = () => {
      setMapPlace((prev) => ({ name: place.name, lat: place.lat, lng: place.lng, nonce: (prev?.nonce ?? 0) + 1 }));
      setMapFocus('place');
    };
    // Already on the map, there is no screen transition: set urgently in the same commit as the
    // search's rows close, so the sheet takes their step (useBackLayer) before their back lands.
    if (activeTab === 'map') return set();
    startTransition(() => {
      set();
      go({ tab: 'map' });
    });
  };
  const viewStopOnMap = together((stop: BusStop) => {
    setSelectedStop(stop);
    setStopWasChosen(true);
    setMapFocus('stop');
    go({ tab: 'map' });
  });
  const viewLineOnMap = together((line: BusLine) => {
    setSelectedLine(line);
    setMapFocus('line');
    go({ tab: 'map' });
  });
  const openAlerts = () => go({ tab: 'info' });

  // The ride is above the tabs, and the planner's entries under it are no screens any more: back
  // from the ride goes to wherever the reader was before the planner, not onto the ride again.
  // Gone to by the tab, the planner is the ride, and its entry says so: a way back to it is one.
  useEffect(() => {
    if (!companion.trip || activeTab !== 'plan' || screen.ride) return;
    if (popped) window.history.back();
    else go({ ...screen, ride: true }, true);
  }, [screen, popped]);

  // A board puts its own controls beside a round 🔍; the lines' list, its own field in the dock
  // (no app capsule); Ruta, none: its destination field is the search for a trip, and a second
  // field a thumb away left no telling which to type in. On a line's page the capsule stays whole.
  const searchMode: SearchMode =
    activeTab === 'plan' ? 'none'
    : activeTab === 'lines' && !screen.line ? 'dock'
    : activeTab === 'stops' && boardStop ? 'icon'
    : 'full';

  return (
    <LangContext.Provider value={lang}>
      <DockContext.Provider value={dock}>
      <div className="flex h-viewport bg-bg text-ink lg:flex-row">
        {/* First in the document, so it is the first Tab stop. */}
        <a href="#contido" className="sr-only focus:not-sr-only focus:absolute focus:z-dialog focus:m-2 focus:rounded-tag focus:bg-accent focus:px-3 focus:py-2 focus:text-body focus:font-bold focus:text-on-accent">
          {t.nav.skipToContent}
        </a>
        <SideNav activeTab={activeTab} setActiveTab={goToTab} onHome={goHome} alertCount={alerts.announcedIncidents} tripActive={companion.trip !== null} setLang={setLang} start={start} />
        <div className="flex min-w-0 flex-1 flex-col">
          <AppBars
            search={{
              mode: searchMode,
              onDock: setDock,
              onOpenFavorites: () => setIsFavoritesOpen(true),
              savedCount: favoriteStopIds.length + favoriteLineIds.length,
              onSelectStop: selectStop,
              onSelectLine: openLine,
              onSelectPlace: planTo,
              onShowPlace: showPlaceOnMap,
              placesOnMap: activeTab === 'map',
              fade: activeTab !== 'map',
              onOpenQrScanner: () => setIsQrModalOpen(true),
              onOpenTab: goToTab,
              used,
            }}
            tabs={{ activeTab, setActiveTab: goToTab, tripActive: companion.trip !== null, alertCount: alerts.announcedIncidents }}
            more={{ onOpenTab: goToTab, alertCount: alerts.announcedIncidents, onOpenFeedback: () => openFeedback(), setLang, onHome: goHome, start }}
          >
          {/* Nothing is running: the one useful sentence at 03:00 is when the first bus goes. Two lines, the whole row a link to the notices; the festival sentence keeps "no service" from being a lie on San Froilán. */}
          {isOutOfService && (
            <div className={`fold ${isNightBannerDismissed ? 'fold-closed' : ''}`}>
              <div>
            <div className="flex items-center gap-1 border-b border-line bg-surface pl-3.5 pr-1">
              <button onClick={openAlerts} className="flex min-w-0 flex-1 items-center gap-3 py-2 text-left">
                <Moon className="h-4.5 w-4.5 shrink-0 text-ink-2" aria-hidden="true" />
                <span className="min-w-0 flex-1">
                  {/* Both lines wrap rather than cut: the time is the end of the sentence, and with the
                      day word in it "primeiro bus mañá ás ~06:50" was cut at "~0…"; the festivals
                      line lost half its words at 320 px. */}
                  {runningTonight.length > 0 ? (
                    <>
                      <span className="block text-body font-semibold">{t.nightBanner.extended(runningTonight.map((change) => change.line), latestRun(runningTonight, now)!)}</span>
                      <span className="block text-label text-ink-3">{t.nightBanner.extendedSource} ›</span>
                    </>
                  ) : (
                    <>
                      <span className="block text-body font-semibold">{t.nightBanner.closed(rest.firstBus, dayWord(lang, rest.daysAhead, now))}</span>
                      <span className="block text-label text-ink-3">{t.nightBanner.festivals} ›</span>
                    </>
                  )}
                </span>
                <span className="sr-only">{t.nightBanner.seeNotices}</span>
              </button>
              <CloseButton label={t.nightBanner.dismiss} onClick={dismissNightBanner} />
            </div>
              </div>
            </div>
          )}

          {/* Over every tab: said on the board alone, a bell that rang with the map open gave no reason. */}
          {rung && (
            <div role="alert" className="anim-rise flex items-center justify-between gap-3 bg-official py-1 pl-3.5 pr-1 text-body font-semibold text-on-official">
              <span className="min-w-0 flex-1 break-words">{rung}</span>
              <CloseButton label={t.arrivals.dismiss} onClick={() => setRung(null)} onTint />
            </div>
          )}

          {/* Positioned, so it is the containing block of every absolute box inside it. It was
              not, and the screen-reader text of each line card (an absolute 1 px box) took its
              place from the page: on the lines tab the page grew 1,392 px taller than the
              screen, scrolled under the bars, and on a desktop a page scrollbar narrowed the
              bottom bar from 375 to 360 px each time the tab opened.
              Under the ride's bar, which is stuck to its foot, the height of the bar stays free
              when the focus scrolls something into view: the keep-awake switch took the focus
              entirely behind it (WCAG 2.4.11). */}
          <main ref={mainRef} id="contido" className="relative min-h-0 flex-1 overflow-x-hidden overflow-y-auto has-[.trip-bar]:scroll-pb-20">
            <ErrorBoundary t={t} resetKey={activeTab}>
              {/* One heading for the page, naming what is on screen: correct in both the one-pane and the two-pane layout. */}
              <h1 className="sr-only">{screenTitle}</h1>

              {/* Below lg the two panes take turns; from lg up the saved stops stay beside the board. */}
              {opened.current.has('stops') && (
                // The lead reaches it hidden too: a warning set on a board rings from any tab.
                <Kept shown={activeTab === 'stops'} live={watchLead}>
                <div className="page h-full lg:grid lg:grid-cols-12 lg:gap-6 lg:px-6 lg:pt-4">
                  <Pane side="list" shown={!boardStop}>
                    <StopHome
                      favoriteStopIds={favoriteStopIds}
                      favoriteLineIds={favoriteLineIds}
                      onSelectLine={openLine}
                      recentStopIds={recentStopIds}
                      onClearRecent={clearRecentStops}
                      onRestoreRecent={(ids) => [...ids].reverse().forEach(rememberStop)}
                      onSelectStop={selectStop}
                      onOpenQrScanner={() => setIsQrModalOpen(true)}
                      changes={noticeChanges}
                      showFeedbackPrompt={!feedbackPromptDismissed}
                      onOpenFeedback={() => openFeedback()}
                      onDismissFeedbackPrompt={dismissFeedbackPrompt}
                    />
                  </Pane>
                  <Pane side="detail" shown={!!boardStop}>
                    <StopArrivalsView
                      selectedStop={boardStop ?? selectedStop}
                      onSelectLine={openLine}
                      onViewOnMap={viewStopOnMap}
                      onSelectStop={selectStop}
                      onBack={() => backToList('stops')}
                      backTo={screen.from}
                      isFavorite={favoriteStopIds.includes((boardStop ?? selectedStop).id)}
                      onToggleFavorite={toggleFavoriteStop}
                      viaQr={!!screen.qr && !!boardStop}
                      notices={operatorNotices}
                      changes={noticeChanges}
                      onOpenAlerts={openAlerts}
                      onPlanTo={(stop) => planTo(stop.name)}
                      onOpenFeedback={openFeedback}
                      deferMiniMap={!boardStop && !stopWasChosen}
                      watchLead={watchLead}
                      onRung={setRung}
                      docked={activeTab === 'stops' && !!boardStop}
                    />
                  </Pane>
                </div>
                </Kept>
              )}

              {opened.current.has('lines') && (
                <Kept shown={activeTab === 'lines'}>
                <LinesView
                  visible={activeTab === 'lines'}
                  selectedLine={BUS_LINES.find((l) => l.id === screen.line) ?? selectedLine}
                  lineOpen={!!screen.line}
                  hospitalOpen={screen.line === HULA}
                  onOpenHospital={openHospital}
                  onPlanTo={planTo}
                  fromStopId={screen.at}
                  onOpenLine={(line) => openLine(line)}
                  onBack={() => backToList('lines')}
                  backTo={screen.from}
                  onSelectStop={selectStop}
                  onViewLineOnMap={viewLineOnMap}
                  favoriteLineIds={favoriteLineIds}
                  onToggleFavoriteLine={toggleFavoriteLine}
                  notices={operatorNotices}
                  changes={noticeChanges}
                  onOpenAlerts={openAlerts}
                  onOpenFavorites={() => setIsFavoritesOpen(true)}
                  savedCount={favoriteStopIds.length + favoriteLineIds.length}
                  nightBannerShown={isOutOfService && !isNightBannerDismissed}
                />
                </Kept>
              )}

              {mapEverOpened && (
                <Kept shown={activeTab === 'map'}>
                  <InteractiveMap
                    fallback={
                      <div className="page map-gutter">
                        <div className="map-placeholder flex h-map-desktop animate-waiting items-center justify-center text-body font-medium text-ink-3">{t.map.loadingMap}</div>
                      </div>
                    }
                    selectedStop={stopWasChosen ? selectedStop : undefined} selectedLine={selectedLine} focus={mapFocus} place={mapFocus === 'place' ? mapPlace : null} onSelectStop={selectStop} onSelectLine={setSelectedLine} onOpenLine={openLine} onPlanTo={planTo} changes={noticeChanges} visible={activeTab === 'map'}
                  />
                </Kept>
              )}

              {/* The planner stays under the ride, with its answer, for when the ride is over. */}
              {opened.current.has('plan') && (
                <Kept shown={activeTab === 'plan'}>
                {companion.trip && <TripCompanionView companion={companion} />}
                <div className={companion.trip ? 'hidden' : 'contents'}>
                  <RoutePlannerView
                    onSelectStop={selectStop}
                    onSelectLine={openLine}
                    destinationRequest={placeRequest}
                    // The ride takes the answer's place in the history: back from it leaves the planner.
                    onStartTrip={together((...trip: Parameters<typeof companion.start>) => {
                      companion.start(...trip);
                      go({ ...screen, ride: true }, true);
                    })}
                    changes={noticeChanges}
                    visible={activeTab === 'plan' && !companion.trip}
                    recent={recentRoutes}
                    used={used}
                    onOpenAlerts={openAlerts}
                    answerShown={screen.trip}
                    goingTo={screen.goingTo}
                    onAnswer={(trip) => {
                      const replace = sideBySide() || !!screen.trip;
                      go({ tab: 'plan', trip, over: screen.trip ? screen.over : !replace }, replace);
                    }}
                    onEditTrip={() => (screen.over ? window.history.back() : go({ tab: 'plan' }, true))}
                  />
                </div>
                </Kept>
              )}
              {activeTab === 'info' && <AlertsView alerts={alerts} changes={noticeChanges} favoriteStopIds={favoriteStopIds} onSelectStop={selectStop} />}
              {activeTab === 'fares' && <FaresView onOpenLine={openLine} onOpenHospital={openHospital} onOpenFeedback={() => openFeedback()} />}
              {activeTab === 'settings' && (
                <SettingsView
                  theme={theme}
                  setTheme={setTheme}
                  largeText={largeText}
                  setLargeText={setLargeText}
                  start={start}
                  setStart={setStart}
                  watchLead={watchLead}
                  setWatchLead={setWatchLead}
                  nightBanner={!isNightBannerDismissed}
                  setNightBanner={setNightBanner}
                  saved={saved}
                  onEraseSaved={eraseSaved}
                  onRestoreSaved={restoreSaved}
                />
              )}
            </ErrorBoundary>
          </main>
          </AppBars>
        </div>

        <FavoritesDrawer
          isOpen={isFavoritesOpen}
          onClose={() => setIsFavoritesOpen(false)}
          favoriteStopIds={favoriteStopIds}
          favoriteLineIds={favoriteLineIds}
          onSelectStop={selectStop}
          onSelectLine={openLine}
          onToggleFavoriteStop={toggleFavoriteStop}
          onToggleFavoriteLine={toggleFavoriteLine}
          incoming={offered}
          onAddIncoming={addIncoming}
          onSkipIncoming={() => setIncoming(null)}
        />
        <QrScannerModal isOpen={isQrModalOpen} onClose={() => setIsQrModalOpen(false)} onSelectStop={(stop) => selectStop(stop, true)} onSaved={offer} />
        <FeedbackModal isOpen={feedbackModal.open} stop={feedbackModal.stop} onClose={() => setFeedbackModal({ open: false })} onSubmitted={dismissFeedbackPrompt} />
      </div>
      </DockContext.Provider>
    </LangContext.Provider>
  );
}
