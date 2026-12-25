import { startTransition, useCallback, useEffect, useLayoutEffect, useRef, useState, type MouseEvent, type RefObject } from 'react';
import { HULA, PATHS, lineSlug, parsePath, pathFor, type PathLang, type Tab } from '../routes';
import { lineBySlug, screenFromLink } from '../utils/links';

/**
 * The screen on show, in the history, so the back gesture moves between screens instead of
 * leaving the site. The tab is in the address bar, with the language and a path per tab,
 * and a line's page has a path of its own under it (/es/lineas/1.4/), which a search engine
 * can find and index. A stop's board keeps `?parada=`, which is what the QR stickers carry,
 * and old line links `?linea=`. What is open on the tab -- a stop's board, a line, a planned
 * trip -- is in the entry's state, so back steps out of it before it leaves the tab. The
 * language is in the address too, as a first segment for Spanish and English, so a copied
 * link and a search result open in the language they were found in.
 */
export interface Screen {
  tab: Tab;
  /** The stop whose board is open on the stops tab. */
  stop?: string;
  /** That board was opened off the pole's sticker, the one place the operator's own minutes show. */
  qr?: boolean;
  /** The line whose page is open on the lines tab, or HULA, the page there that is a place. */
  line?: string;
  /** The stop that line's page was opened from (a board, a stop on the map, a saved line, a leg of a trip): marked in its route. */
  at?: string;
  /** The planner's answer is up, to this question; below `lg` it is folded over the form. */
  trip?: { from: string; to: string; mode: 'now' | 'depart' | 'arrive'; at: string };
  /** A question a link brought with its destination only (`?a=`): the form, the origin the reader's to give. */
  goingTo?: { to: string; mode: 'now' | 'depart' | 'arrive'; at: string };
  /** The ride is following this trip: the planner's entries under it are not stops on the way back. */
  ride?: boolean;
  /** Put over the list or the form it was opened from, so the app's own back is the history's. */
  over?: boolean;
  /** Opened from the planner or the map: the page's own back goes back there, not to its tab's list, and says so. */
  from?: Tab;
}

/** A project page lives under `/<repo>/`, so the language and tab are the segments after that prefix. */
const BASE = import.meta.env.BASE_URL || '/';

const afterBase = (): string => {
  const path = window.location.pathname;
  return path.startsWith(BASE) ? path.slice(BASE.length) : path.replace(/^\//, '');
};

/** The screen the address names by its path: a tab, or a line's page. A slug that names no line is the lines' list. */
const screenFromPath = (): Screen | null => {
  const { tab, line } = parsePath(afterBase());
  const named = line === HULA ? HULA : line && lineBySlug(line)?.id;
  return tab ? (named ? { tab, line: named } : { tab }) : null;
};

/** The language the address names, or null at a bare address, which is Galician's. */
export const langFromLocation = (): PathLang | null => parsePath(afterBase()).lang;

/**
 * A screen's address: its tab's, and a line's page under it, with the trailing slash the
 * build writes. The search string only for the
 * entry a link arrived on: carried to every tab, a `?parada=` followed the reader to the map,
 * and a reload there went back to the pole's board.
 */
const urlFor = (screen: Pick<Screen, 'tab' | 'line'>, lang: PathLang, search = ''): string => `${BASE}${pathFor(lang, PATHS[screen.tab], lineSegment(screen))}${search}`;

/** A line's page is the one screen with a path of its own under its tab. */
const lineSegment = (screen: Pick<Screen, 'tab' | 'line'>): string | undefined => (screen.tab === 'lines' && screen.line ? lineSlug(screen.line) : undefined);

/**
 * Whether the list and what it opens stand side by side, from `lg` (--breakpoint-lg in
 * index.css) up. Below it they take turns, and opening one is a step back can undo; side by
 * side a step would be a back press that changes nothing on screen.
 */
export const sideBySide = (): boolean => window.matchMedia('(width >= 64rem)').matches;

const isScreen = (state: unknown): state is Screen => !!state && typeof (state as Screen).tab === 'string' && Object.hasOwn(PATHS, (state as Screen).tab);

/** A screen as a link a crawler can follow; a plain left click stays in the app, a modifier click is the browser's own. */
const appLink = (screen: Pick<Screen, 'tab' | 'line'>, open: () => void, lang: PathLang) => ({
  href: urlFor(screen, lang),
  onClick(event: MouseEvent<HTMLAnchorElement>) {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    open();
  },
});

export const tabLink = (tab: Tab, go: (tab: Tab) => void, lang: PathLang) => appLink({ tab }, () => go(tab), lang);

/** A line's page's address under the base path, /es/lineas/1.4/: what its link carries and what is shared. */
export const lineHref = (lineId: string, lang: PathLang) => urlFor({ tab: 'lines', line: lineId }, lang);

/** A line's page as a link: the only way in a search engine has to the 72 of them. */
export const lineLink = (lineId: string, open: () => void, lang: PathLang) => appLink({ tab: 'lines', line: lineId }, open, lang);

/** The same screen: what is open on the same tab, whatever else the entry holds (its scroll, a layer over it). */
const sameScreen = (a: Screen, b: Screen): boolean =>
  a.tab === b.tab && a.stop === b.stop && !!a.qr === !!b.qr && a.line === b.line && a.at === b.at && !!a.ride === !!b.ride && JSON.stringify(a.trip) === JSON.stringify(b.trip) && JSON.stringify(a.goingTo) === JSON.stringify(b.goingTo);

/**
 * The screen, how it was last reached (`popped` when by back or forward), and the way to
 * another. `scroller` is the box the screens scroll in, whose scroll is each entry's too.
 * `riding`, read once: the app was opened again with a ride in progress, and an address that
 * names nothing opens on it.
 */
export function useTabRoute(initial: Tab, lang: PathLang, scroller: RefObject<HTMLElement | null>, riding: boolean): [Screen, (next: Screen, replace?: boolean) => void, boolean] {
  // The entry's own screen, when it has one: a reload, and a tab the phone threw away and gave
  // back, land where the reader was. They landed on the tab's first screen, a board on the
  // saved stops and a line on the list. Otherwise what the link names, or the tab.
  const [{ screen, popped }, setRoute] = useState<{ screen: Screen; popped: boolean }>(() => {
    const kept = isScreen(window.history.state) ? window.history.state : null;
    const opened = kept ?? screenFromLink(window.location.search) ?? screenFromPath() ?? { tab: riding ? 'plan' : initial };
    return { screen: riding && opened.tab === 'plan' ? { ...opened, ride: true } : opened, popped: kept !== null };
  });
  // Written into the entry it was read from, so a reload of a link's entry is a reload too. A
  // reload with a drawer's step on top leaves the drawer shut, and its step is taken back, or
  // the next back press would land on the same screen again.
  useEffect(() => {
    if (!isScreen(window.history.state) || !!window.history.state.ride !== !!screen.ride) window.history.replaceState({ ...window.history.state, ...screen }, '');
    else if ((window.history.state as { layer?: string }).layer) window.history.back();
  }, []);

  // The scroll, kept in the entry a moment after it stops, so back brings it back. One write
  // per pause: Safari refuses more than a hundred replaceState calls in ten seconds.
  useEffect(() => {
    const box = scroller.current;
    if (!box) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const keep = () => {
      clearTimeout(timer);
      timer = setTimeout(() => window.history.replaceState({ ...window.history.state, scroll: box.scrollTop }, ''), 200);
    };
    box.addEventListener('scroll', keep, { passive: true });
    return () => {
      box.removeEventListener('scroll', keep);
      clearTimeout(timer);
    };
  }, [scroller]);

  // A screen opens at its top, and one come back to by back or forward where it was left. Not
  // a layer closing over the same screen: the scroll kept meanwhile went to the layer's entry.
  // Before, the box kept whatever it had: a line opened from far down the list opened 1,618 px
  // down its own page, with its back link off the top of the screen.
  // A screen come back to is still settling for a moment -- the planner's form unfolding while
  // its answer goes, which at 200 % text moved the scroll 75 px off where it was set -- so the
  // scroll is held there for a second, and let go the moment a finger, a wheel or a key moves
  // anything: a reader who scrolls at once takes over at once.
  const shown = useRef<Screen | null>(popped ? null : screen);
  useLayoutEffect(() => {
    if (shown.current && sameScreen(shown.current, screen)) return;
    shown.current = screen;
    const box = scroller.current;
    if (!box) return;
    const want = popped ? Number(window.history.state?.scroll ?? 0) : 0;
    box.scrollTop = want;
    if (!popped) return;
    let frame = 0;
    const end = performance.now() + 1000;
    const letGo = () => {
      cancelAnimationFrame(frame);
      for (const kind of ['pointerdown', 'wheel', 'keydown'] as const) box.removeEventListener(kind, letGo);
    };
    for (const kind of ['pointerdown', 'wheel', 'keydown'] as const) box.addEventListener(kind, letGo, { passive: true });
    const hold = () => {
      if (performance.now() > end) return letGo();
      if (Math.abs(box.scrollTop - want) > 1) box.scrollTop = want;
      frame = requestAnimationFrame(hold);
    };
    frame = requestAnimationFrame(hold);
    return letGo;
  }, [screen, popped]);

  // The opening tab and a change of language replace the address rather than add a history
  // entry, so the first back press still leaves the site; a back press onto an address in
  // the language the reader has since left, or a tab's word from another language, is
  // brought in line the same way. What else the entry holds stays: the language is chosen in
  // the menu, whose step is the entry. A line's page is written as its own path, without the
  // `?linea=` an old link brought: the path says the same, and it is the address to share.
  useEffect(() => {
    const path = urlFor(screen, lang);
    if (window.location.pathname !== path) window.history.replaceState({ ...window.history.state, tab: screen.tab }, '', lineSegment(screen) ? path : urlFor(screen, lang, window.location.search));
  }, [screen.tab, screen.line, lang]);

  useEffect(() => {
    const onPop = () => setRoute({ screen: isScreen(window.history.state) ? window.history.state : (screenFromPath() ?? { tab: initial }), popped: true });
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, [initial]);

  // Pushed outside the state updater, which React may run twice. Gone to from a drawer, a
  // dialog or the search's rows, the screen takes their step (useBackLayer): back from it goes
  // to the screen under them, not to them again.
  const go = useCallback(
    (next: Screen, replace = false) => {
      const layer = !!window.history.state?.layer;
      // The screen the history is already on -- a second tap while the first is still being
      // drawn, a stop opened again from the search -- takes its step's place rather than add a
      // step back to itself.
      const swap = replace || layer || (isScreen(window.history.state) && sameScreen(window.history.state, next));
      // The scroll of the screen being left, now, not when the pause after the last scroll ends.
      if (!swap && scroller.current) window.history.replaceState({ ...window.history.state, scroll: scroller.current.scrollTop }, '');
      window.history[swap ? 'replaceState' : 'pushState'](next, '', urlFor(next, lang));
      // Drawn as a transition: the tap paints at once and the next one is not held. A tab
      // mounted inside the click was the slowest interaction there was (INP, at CPU 4x: the
      // first Lines tap took 294 ms to paint, 251 of them the click's own render).
      startTransition(() => setRoute({ screen: next, popped: false }));
    },
    [lang, scroller],
  );

  return [screen, go, popped];
}
