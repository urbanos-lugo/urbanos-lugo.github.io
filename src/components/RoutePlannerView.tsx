import { useState, useEffect, useMemo, useReducer, useRef, useSyncExternalStore, lazy, Suspense, startTransition } from 'react';
import { flushSync } from 'react-dom';
import { Navigation, MapPin, ArrowDownUp, Clock, Bus, Footprints, AlertCircle, ArrowRight, ChevronDown, Check, Share2 } from 'lucide-react';
import { useLang, useT } from '../i18n';
import { BusStop, BusLine, RoutePlanResult } from '../types';
import { MAX_OPTIONS, plannedFrom } from '../utils/planner';
import type { PlanJob } from '../utils/plannerJob';
import { askPlanner, Superseded } from './planner/askPlanner';
import { changesNow, pastTimetable, runsUntil, setsOff, type NoticeChanges } from '../utils/noticeChanges';
import { FARES, formatEuros, stopById } from '../data/transitData';
import { asPoint, doorFor, loadAddresses, pointName, pointQuery, resolveLocationQuery, QUICK_DESTINATIONS, type Used } from '../utils/places';
import { asAddress } from '../utils/addresses';
import { dayWord } from '../utils/serviceLabels';
import { fetchWalkingPath, hopFromOrigin, walkHopKey, walkHopsOf, type Hop, type WalkPaths } from '../services/walkingPath';
import type { useRecentRoutes, RecentRoute } from '../hooks/useStoredList';
import { useWalkPaths } from '../hooks/useWalkPaths';
import { useClock } from '../hooks/useClock';
import { useShareLink } from '../hooks/useShareLink';
import { tripSearch } from '../utils/links';
import { boardingIsNow, type TripPlace } from '../utils/tripProgress';
import { sideBySide, type Screen } from '../hooks/useTabRoute';
import { useSeen } from '../hooks/useSeen';
import { useAddresses } from '../hooks/useAddresses';
import { useBackLayer } from '../hooks/useBackLayer';
import { useDialog } from '../hooks/useDialog';
import { SectionLabel } from './ui/SectionLabel';
import { EmptyState } from './ui/EmptyState';
import { Figure } from './ui/Figure';
import { ChoiceChip, CloseButton, Disclosure, Notice, NoticeDisclosure, Segmented, TimeField } from './ui/controls';
import { PlaceField, suggestionsFor, type Suggestion } from './planner/PlaceField';
import { TripOptions } from './planner/TripOptions';
import { Itinerary } from './planner/Itinerary';
import { answers, correctionFor, formatKm, measuredWalkFor, rankMeasured, shiftClock, withMeasuredWalk, type Endpoints } from './planner/walkCorrection';
// The map renderer loads with this screen, not with the app; the map is built once it is on screen.
const loadRouteMap = () => import('./Map/RouteMap');
const RouteMap = lazy(() => loadRouteMap().then((m) => ({ default: m.RouteMap })));
// Lugo behind the form on a phone, and the map a point is picked on; MapLibre is the same chunk as the trip's map.
const PickMap = lazy(() => import('./Map/PickMap').then((m) => ({ default: m.PickMap })));

/** How long the form is on screen, low, before the map behind it is built: a first tap usually comes sooner. */
const MAP_AFTER_MS = 1500;

/** Two panes side by side from lg up, followed as the window changes: below it the form is a sheet over the map. */
const WIDE = '(width >= 64rem)';
const onWideChange = (changed: () => void) => {
  const media = window.matchMedia(WIDE);
  media.addEventListener('change', changed);
  return () => media.removeEventListener('change', changed);
};

/** How far one press of the answer's «−15 min» / «+15 min» moves the time asked for. */
const TIME_STEP_MIN = 15;

const toPoint = (r: { name: string; lat: number; lng: number } | null) => (r ? { name: r.name, lat: r.lat, lng: r.lng } : undefined);

/** How long an answer waits for its walks to be measured before it shows on straight lines. */
const WALKS_WAIT_MS = 1000;

/**
 * Every walked hop of these plans, routed on the device before the answer shows, or none if
 * the walking network takes longer than WALKS_WAIT_MS to come (its first load, on a slow line).
 */
async function measureWalks(plans: RoutePlanResult[], ends: Endpoints): Promise<WalkPaths> {
  const hops = new Map<string, Hop>();
  for (const plan of plans) for (const hop of walkHopsOf(plan, ends.origin, ends.destination)) hops.set(walkHopKey(hop[0], hop[1]), hop);
  const all = Promise.all([...hops].map(async ([key, [a, b]]) => [key, await fetchWalkingPath(a, b)] as const));
  const done = await Promise.race([all, new Promise<null>((resolve) => setTimeout(() => resolve(null), WALKS_WAIT_MS))]);
  return done ? Object.fromEntries(done) : {};
}
/** Once the frame already committed is on screen: the next animation frame, then a task after it. */
const afterPaint = (run: () => void) => requestAnimationFrame(() => setTimeout(run, 0));
const clockNow = () => {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
};

/**
 * Whether a question has been answered, and `answered` counting them so focus moves to the
 * answer. Whether the form is folded to a one-line summary over it, on a phone, is the
 * history's: the answer is a screen over the form, and back unfolds it (App.tsx).
 */
interface Asking {
  asked: boolean;
  answered: number;
}
const asking = (state: Asking): Asking => ({ asked: true, answered: state.answered + 1 });
type Trip = NonNullable<Screen['trip']>;

interface RoutePlannerViewProps {
  onSelectStop: (stop: BusStop) => void;
  onSelectLine: (line: BusLine, at?: BusStop) => void;
  /** A place picked in the search box or «Como chegar aquí»: the destination, not yet asked. The counter makes picking it twice two requests. */
  destinationRequest?: { query: string; nonce: number } | null;
  /** "Vou nesta": hand the plan on screen to the trip companion. */
  onStartTrip: (plan: RoutePlanResult, origin: TripPlace | null, destination: TripPlace | null) => void;
  /** What the operator's notice changes: a stop it closes is never boarded or left, and a trip on a changed line says so. */
  changes?: NoticeChanges | null;
  onOpenAlerts?: () => void;
  /** The answer is the screen, to this question; below lg it is folded over the form. */
  answerShown: Trip | undefined;
  /** A link's destination with no origin (`?a=`): the form opens with it, and the origin empty for the reader to give. */
  goingTo?: Screen['goingTo'];
  /** A question answered: the answer becomes the screen, over the form, or in place of the answer it changes. */
  onAnswer: (trip: Trip) => void;
  /** Back to the form from the answer. */
  onEditTrip: () => void;
  /** Back to the answer from the form, unasked again. */
  onShowAnswer: (trip: Trip) => void;
  /** The trips planned lately, kept by the app so the search box knows them too. */
  recent: ReturnType<typeof useRecentRoutes>;
  /** What the reader used before, first among the suggestions. */
  used: Used;
}

export function RoutePlannerView({ onSelectStop, onSelectLine, destinationRequest, onStartTrip, changes = null, onOpenAlerts, answerShown, goingTo, onAnswer, onEditTrip, onShowAnswer, recent, used }: RoutePlannerViewProps) {
  const t = useT();
  const lang = useLang();
  const [recentRoutes, rememberRoute, clearRecentRoutes] = recent;
  // The reader's last trip, or nothing: one example trip for everybody had to be cleared before
  // every other question.
  const [originQuery, setOriginQuery] = useState(() => recentRoutes[0]?.from ?? '');
  const [destQuery, setDestQuery] = useState(() => recentRoutes[0]?.to ?? '');
  const [userLocation, setUserLocation] = useState<[number, number] | undefined>(undefined);
  const [isLocating, setIsLocating] = useState(false);
  /** The phone would not say where it is: told, rather than planned from somewhere else. */
  const [gpsRefused, setGpsRefused] = useState(false);
  const [suggestions, setSuggestions] = useState<Suggestion[]>([]);
  const [activeInput, setActiveInput] = useState<'origin' | 'dest' | null>(null);
  // A field that names a street and a number asks for the doors; its list is redone when they come.
  const typing = activeInput === 'origin' ? originQuery : activeInput === 'dest' ? destQuery : '';
  const doorsHere = useAddresses(typing);
  useEffect(() => {
    if (doorsHere && activeInput) setSuggestions(suggestionsFor(typing, used));
  }, [doorsHere]);
  const [timeMode, setTimeMode] = useState<'now' | 'depart' | 'arrive'>('now');
  const [timeValue, setTimeValue] = useState(clockNow);
  const [showMap, setShowMap] = useState(true);
  // What "Borrar" took, until it is undone or a trip is planned (3.3.4): it wiped the list at a
  // tap, with no way back, and the button holding the focus went with it (2.4.3). The same
  // button says "Desfacer" now, so the focus stays where it was.
  const [cleared, setCleared] = useState<RecentRoute[]>([]);
  useEffect(() => {
    if (recentRoutes.length) setCleared((was) => (was.length ? [] : was));
  }, [recentRoutes]);
  const [{ asked, answered }, ask] = useReducer(asking, { asked: false, answered: 0 });
  const formOpen = !answerShown;
  /** The last question answered, for the row that goes back to its answer. */
  const lastTrip = useRef<Trip | null>(null);

  const wide = useSyncExternalStore(onWideChange, () => window.matchMedia(WIDE).matches);
  /**
   * Below lg the form waits low, over the map, where a thumb reaches it: the destination, where
   * from and when, the reader's last trips. A tap on it opens the whole form; its chevron, back
   * and Escape put it low again. From lg up the form is always whole, beside the answer.
   */
  const [opened, setOpened] = useState(false);
  useBackLayer(opened && !wide, () => setOpened(false));
  /** A point being picked on the map, and the point under the pin. */
  const [picking, setPicking] = useState(false);
  const [centre, setCentre] = useState<{ lat: number; lng: number } | null>(null);
  /**
   * The map behind the form, built a moment after the form is on screen and never while the
   * form is open: at 4× CPU a tap on the field 300 ms after the tab took 296 ms with the map
   * being built under it, against 80 without a map. Picking builds it at once.
   */
  const [mapWanted, setMapWanted] = useState(false);
  useEffect(() => {
    if (wide || opened || mapWanted) return;
    const later = setTimeout(() => afterPaint(() => setMapWanted(true)), MAP_AFTER_MS);
    return () => clearTimeout(later);
  }, [wide, opened, mapWanted]);
  // A point is named by its nearest door: the doors come once a field, a trip kept or the pin is on one.
  const centreQuery = centre ? pointQuery(centre.lat, centre.lng) : '';
  const doorsKnown = useAddresses(originQuery, destQuery, centreQuery, ...recentRoutes.flatMap((route) => [route.from, route.to]));
  const centreName = useMemo(() => (centre ? pointName(centre, doorFor(centreQuery), lang) : ''), [centreQuery, doorsKnown, lang]);

  // Close the autocomplete when a click lands anywhere outside the two fields: on the click,
  // when the finger lifts, rather than on mousedown and touchstart (WCAG 2.5.2), and every
  // input path emits one.
  const formRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!activeInput) return;
    const onOutside = (e: Event) => {
      // A control the click itself took away is not outside: «Desde» opens the form, goes with the low line and
      // focuses the origin, and that same click, reaching the document, closed the origin's suggestions.
      const target = e.target as Node;
      if (target.isConnected && !formRef.current?.contains(target)) setActiveInput(null);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setActiveInput(null);
    };
    document.addEventListener('click', onOutside);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('click', onOutside);
      document.removeEventListener('keydown', onKey);
    };
  }, [activeInput]);

  // Every viable way of making the trip, quickest first, plus which one is on screen.
  const [planOptions, setPlanOptions] = useState<RoutePlanResult[] | null>(null);
  /** The option the reader opened; null until they open one, and then the first row is the answer. */
  const [chosenOption, setChosenOption] = useState<number | null>(null);
  const [endpoints, setEndpoints] = useState<Endpoints>({});
  const shownOptions = useMemo(() => (planOptions ?? []).slice(0, MAX_OPTIONS), [planOptions]);

  // Focus lands on the answer column after every question: the button folds away with the form.
  // Without preventScroll the page dropped onto the map the instant the fold started. The
  // view goes to the row that says what was asked instead: it sits above the fold, so it
  // does not move while the form closes under it, and the answer rises in right below.
  // Scrolling to the answer after the fold hid that row -- 76 px, the way back to the
  // fields. From lg up the row is not rendered, and scrolling to it does nothing.
  const answerRef = useRef<HTMLDivElement>(null);
  const askedRowRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!answered) return;
    answerRef.current?.focus({ preventScroll: true });
    askedRowRef.current?.scrollIntoView({ block: 'start' });
  }, [answered]);
  /** The form is mid-fold: clipping stays on until the transition ends, not a child's. */
  const [folding, setFolding] = useState(false);
  /**
   * Counts the swaps: the arrow turns half a turn for each and the two fields, keyed on it,
   * fade in with their new text. Swaps only -- counted on every question, the arrow turned
   * on "Calcular" as if the ends had been exchanged, beside a desktop form that never folds.
   */
  const [swaps, setSwaps] = useState(0);
  /** Where the button on the map jumps to. */
  const stepsRef = useRef<HTMLDivElement>(null);
  /**
   * The trip's map, once it is on screen or somebody has started to ask: built behind a form nobody
   * had touched, on a phone, it drew the trip it opens with and 414 KB of tiles and letters for it.
   * Built only with the answer, the first one's took a second longer on a slow phone.
   */
  const mapHolder = useRef<HTMLDivElement>(null);
  const mapSeen = useSeen(mapHolder);
  const [touched, setTouched] = useState(false);
  const touch = () => setTouched(true);
  useEffect(() => {
    const desktopReady = planOptions !== null && planOptions.length > 0 && typeof window !== 'undefined' && typeof window.matchMedia === 'function' && sideBySide();
    if (touched || !!answerShown || desktopReady) void loadRouteMap().catch(() => undefined);
  }, [touched, answerShown, planOptions]);

  /** A clock for the one thing here that changes on its own: whether the first bus is within ten minutes. */
  const now = useClock(30_000);

  // Every walked hop of every option on offer, not only the open one, so the four are compared like for like.
  const allWalkHops = useMemo(() => {
    const seen = new Map<string, Hop>();
    for (const option of shownOptions) for (const hop of walkHopsOf(option, endpoints.origin, endpoints.destination)) seen.set(walkHopKey(hop[0], hop[1]), hop);
    return [...seen.values()];
  }, [shownOptions, endpoints]);
  /** The walks measured before the answer showed; the hook routes any the screen asks for after. */
  const [walksFirst, setWalksFirst] = useState<WalkPaths>({});
  const walksRouted = useWalkPaths(allWalkHops);
  const walkPaths = useMemo(() => ({ ...walksFirst, ...walksRouted }), [walksFirst, walksRouted]);

  /**
   * The options worth offering. "Todo a pé" is built from the straight line and ranked
   * against bus options that were never estimates, so once the router says there is no
   * pedestrian route, the walk-only option is withdrawn rather than left standing.
   */
  const offeredOptions = useMemo(
    () =>
      shownOptions
        .map((option, idx) => ({ option, idx }))
        .filter(({ option }) => {
          if (option.segments.some((segment) => segment.type === 'bus')) return true;
          // Still waiting on the router is not the same as being told there is no route.
          return walkHopsOf(option, endpoints.origin, endpoints.destination).every(([a, b]) => walkPaths[walkHopKey(a, b)] !== null);
        }),
    [shownOptions, walkPaths, endpoints],
  );

  const correction = (plan: RoutePlanResult) => correctionFor(plan, endpoints, walkPaths);
  // In the order of what each row prints once its walks are measured, and the headline is the first of them.
  const ranked = useMemo(() => rankMeasured(offeredOptions, (plan) => correctionFor(plan, endpoints, walkPaths)), [offeredOptions, endpoints, walkPaths]);
  const chosen = chosenOption ?? ranked[0]?.idx ?? 0;
  const planResult = (planOptions ?? [])[chosen] ?? null;
  const measuredWalk = measuredWalkFor(planResult, endpoints, walkPaths);
  const shown = planResult && withMeasuredWalk(planResult, correction(planResult));

  /** The question the plans on screen are answering — not the fields, which the reader may be retyping. */
  const askedRef = useRef({ orig: '', dest: '', opts: {} as { userLocation?: [number, number]; departAt?: number; arriveBy?: number } });
  /** One replan per question, and no more. */
  const replannedRef = useRef(false);

  /**
   * Ask again, once, when the measured walk has already cost the reader the bus: as if they
   * set off `missedBy` minutes later, with every walk the router has traced handed back
   * keyed by the stop it leads to (moving the clock alone picked a different wrong stop).
   * Once, because the new plan may board somewhere unmeasured and a second round can oscillate.
   * And when the walk at the far end makes it late: asked for that much sooner, and still held
   * to the time the reader gave.
   */
  useEffect(() => {
    if (replannedRef.current || !planResult || !shown || answers(shown)) return;
    replannedRef.current = true;
    const known = new Map<string, number>();
    for (const option of shownOptions) {
      const boarding = option.segments.find((seg) => seg.type === 'bus')?.fromStop;
      const first = hopFromOrigin(walkHopsOf(option, endpoints.origin, endpoints.destination), endpoints.origin);
      const path = first && walkPaths[walkHopKey(first[0], first[1])];
      if (boarding && path) known.set(boarding.id, path.minutes);
    }
    const { orig, dest, opts } = askedRef.current;
    const sooner = opts.arriveBy === undefined ? opts : { ...opts, arriveBy: opts.arriveBy - shown.lateBy };
    askPlanner(jobFor(orig, dest, sooner, Object.fromEntries(known)))
      .then((again) => {
        if (!again.length) return; // nothing better at the later time: keep what is on screen, marked
        setPlanOptions(again.map((plan) => ({ ...plan, arriveBy: opts.arriveBy })));
        setChosenOption(null);
      })
      .catch(() => {}); // a new question came first, and its answer is the one that counts
  }, [planResult, shown?.reachable, shown?.lateBy, lang]);

  /** A question as it goes to the planner (askPlanner.ts): the page's clock and the notice with it. */
  const jobFor = (orig: string, dest: string, opts: PlanJob['opts'], measured?: Record<string, number>): PlanJob => ({
    from: orig,
    to: dest,
    opts,
    lang,
    now: Date.now(),
    plannedFrom: plannedFrom(new Date(), opts.departAt).getTime(),
    changes,
    measured,
    doors: Object.fromEntries([orig, dest].flatMap((q) => {
      const door = doorFor(q);
      return door ? [[q.trim(), door]] : [];
    })),
  });

  const timeOptions = (mode = timeMode, at = timeValue) => {
    const [h, m] = at.split(':').map(Number);
    const minutes = (h || 0) * 60 + (m || 0);
    return mode === 'depart' ? { departAt: minutes } : mode === 'arrive' ? { arriveBy: minutes } : {};
  };

  const [questions, setQuestions] = useState(0);
  const [calculating, setCalculating] = useState(false);
  /** The question being worked out, so the same one asked again is dropped and another replaces it. */
  const calculatingRef = useRef<string | null>(null);
  /** `fold`: the answer takes the focus and the screen; not for the answer's own «±15 min», pressed again and again under one finger. */
  const calculate = (orig = originQuery, dest = destQuery, gps = userLocation, fold = true, time = { mode: timeMode, at: timeValue }) => {
    const question = JSON.stringify([orig, dest, gps, time]);
    if (!orig.trim() || !dest.trim() || calculatingRef.current === question) return;
    // "Arrive by" takes seconds on a slow phone (5.0-6.4 s at 6x CPU). It is worked out off the
    // page's thread (askPlanner.ts), so the page stays usable meanwhile and a changed question
    // replaces the one still running. The button says «Calculando» in a frame of its own first.
    calculatingRef.current = question;
    setCalculating(true);
    afterPaint(async () => {
      try {
        setGpsRefused(false);
        const opts = { ...timeOptions(time.mode, time.at), userLocation: gps };
        // A door named and the doors not here yet (a trip kept from before, a link): fetched first,
        // or the trip would start at the street's middle. Offline and not kept, the street it is.
        // A point picked on the map waits for them too, for the door it is named by.
        if ([orig, dest].some((q) => asAddress(q) || asPoint(q))) await loadAddresses().catch(() => {});
        let plans: RoutePlanResult[];
        try {
          plans = await askPlanner(jobFor(orig, dest, opts));
        } catch (reason) {
          if (reason instanceof Superseded) return;
          throw reason;
        }
        if (calculatingRef.current !== question) return; // the screen moved on while it was worked out
        askedRef.current = { orig, dest, opts };
        replannedRef.current = false;
        const ends = { origin: toPoint(resolveLocationQuery(orig, gps)), destination: toPoint(resolveLocationQuery(dest, gps)) };
        // The walks measured before the answer shows. Shown on straight lines, it changed a moment
        // later when they came: its headline bus, and «Vou nesta» from the top of the answer to
        // below the times, under the finger about to tap it. Only the options shown, whose walks
        // are all the ranking reads: a busy question's 82 plans were 33 hops, its four were 3.
        const walks = await measureWalks(plans.slice(0, MAX_OPTIONS), ends);
        if (calculatingRef.current !== question) return; // replaced while its walks were measured
        setWalksFirst(walks);
        setPlanOptions(plans);
        setChosenOption(null);
        setQuestions((n) => n + 1);
        const trip = { from: orig.trim(), to: dest.trim(), mode: time.mode, at: time.at };
        lastTrip.current = trip;
        // In the route's transition (useTabRoute): counted on its own, the answer was focused
        // while the route still showed the form, and on a phone a hidden answer takes no focus.
        startTransition(() => {
          if (fold) {
            setFolding(true);
            ask();
          }
          onAnswer(trip);
        });
        if (plans.length) rememberRoute({ from: orig.trim(), to: dest.trim() });
        setEndpoints(ends);
        setActiveInput(null);
      } finally {
        // Only the question still asked: one replaced by another leaves «Calculando» to it.
        if (calculatingRef.current === question) {
          calculatingRef.current = null;
          setCalculating(false);
        }
      }
    });
  };

  // A reload, or a tab given back by the phone, lands on the answer it left: the question is the
  // entry's, asked again, for now if it was for now. Not from a GPS origin, which would ask for
  // the position nobody pressed for: the fields come back, and the screen is the form.
  useEffect(() => {
    // A link with the destination only: the form with it, and no position asked for nobody pressed for.
    if (!answerShown && goingTo) {
      setOriginQuery('');
      setDestQuery(goingTo.to);
      setTimeMode(goingTo.mode);
      setTimeValue(goingTo.at || clockNow());
    }
    if (!answerShown) return;
    const { from, to, mode, at } = answerShown;
    setOriginQuery(from);
    setDestQuery(to);
    setTimeMode(mode);
    // A shared link for "now" carries no clock: the field is this moment's, as when the screen opens.
    setTimeValue(at || clockNow());
    if (from === 'my_location' || to === 'my_location') onEditTrip();
    else calculate(from, to, undefined, true, { mode, at });
  }, []);

  // A question out when the screen changes under it (back, forward, another tab) is dropped: its
  // answer belongs to a screen no longer there. Worked out in the worker, the answer asked again
  // on a reload came after a back press, and was put in the history over the screen back went to.
  const shownFor = useRef(answerShown);
  useEffect(() => {
    if (shownFor.current === answerShown) return;
    shownFor.current = answerShown;
    if (!calculatingRef.current) return;
    calculatingRef.current = null;
    setCalculating(false);
  }, [answerShown]);

  // Nothing here asks the planner but «Calcular ruta» and the keyboard's "go": a destination or an
  // origin that arrives (a pick, a chip, a recent route, the position, a place from the search box)
  // only fills its field. Planned at once, the answer came before the other end was set, and was
  // left again to change it.
  useEffect(() => {
    if (destinationRequest) setDestQuery(destinationRequest.query);
  }, [destinationRequest?.nonce]);

  const swap = () => {
    setSwaps((n) => n + 1);
    setOriginQuery(destQuery);
    setDestQuery(originQuery);
  };

  /**
   * The phone's position, then a plan from it. Refused or missing, the reader is told and
   * nothing is planned: it fell back to Lugo's centre and planned from there under the label
   * "Mi ubicación" -- the one thing the stops screen refuses to do with a location.
   */
  const withGps = (plan: (coords: [number, number]) => void) => {
    const refused = () => {
      setIsLocating(false);
      setGpsRefused(true);
    };
    if (!navigator.geolocation) return refused();
    setGpsRefused(false);
    setIsLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const coords: [number, number] = [pos.coords.latitude, pos.coords.longitude];
        setUserLocation(coords);
        setIsLocating(false);
        plan(coords);
      },
      refused,
      { timeout: 6000 },
    );
  };
  const useGps = () => withGps(() => setOriginQuery('my_location'));

  /**
   * «Calcular ruta». From where you are is asked of the phone at the press when nothing says
   * where that is yet, as with a recent route from there: no position is kept, and without one
   * the token resolves to nothing -- "no route".
   */
  const submit = (time = { mode: timeMode, at: timeValue }, fold = true) => {
    if ((originQuery === 'my_location' || destQuery === 'my_location') && !userLocation) withGps((coords) => calculate(originQuery, destQuery, coords, fold, time));
    else calculate(originQuery, destQuery, userLocation, fold, time);
  };
  /** The answer's «−15 min» / «+15 min»: the time asked for moves, and the answer with it, without going back to the form. */
  const shiftTime = (minutes: number) => {
    const at = shiftClock(timeValue || clockNow(), minutes);
    setTimeValue(at);
    submit({ mode: timeMode, at }, false);
  };

  /** The GPS origin and a point picked on the map are tokens, not names: shown as what they mean wherever a place is shown. */
  const placeLabel = (query: string) => {
    const point = asPoint(query);
    return query === 'my_location' ? t.map.myLocation : point ? pointName(point, doorFor(query), lang) : query;
  };
  /** What a field shows in place of its token. */
  const tokenLabel = (query: string) => (query === 'my_location' || asPoint(query) ? placeLabel(query) : undefined);

  /** The form low again; the focus, if it was on something that went with it, on the line that opens it. */
  const putLow = () => {
    flushSync(() => setOpened(false));
    const at = document.activeElement;
    if (at instanceof HTMLElement && at !== document.body && !at.getClientRects().length) document.getElementById('btn-plan-from')?.focus();
  };
  /** Opened from the low form's line, with the focus on what was asked for: the keyboard comes up with the tap that asked. */
  const openAt = (focus: () => HTMLElement | null | undefined) => {
    flushSync(() => setOpened(true));
    focus()?.focus();
  };
  useEffect(() => {
    if (answerShown) setOpened(false);
  }, [answerShown]);
  useEffect(() => {
    if (!opened || wide || picking) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !(activeInput && suggestions.length)) putLow();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [opened, wide, picking, activeInput, suggestions.length]);

  /** The map over the screen, the pin in its middle, and the point under it given to a field. Back and Escape cancel it. */
  /** Closed, the focus on the button that opened it as it is now: narrowed to a phone and back, the form went low and came back with a new button, and the dialog's own opener was gone. */
  const pickButtonRef = useRef<HTMLButtonElement>(null);
  const stopPicking = () => {
    flushSync(() => setPicking(false));
    (pickButtonRef.current ?? document.getElementById('btn-plan-from'))?.focus();
  };
  const pickRef = useDialog(picking, stopPicking);
  const startPicking = () => {
    setMapWanted(true);
    setPicking(true);
  };
  const takePoint = (role: 'origin' | 'dest') => {
    if (!centre) return;
    (role === 'origin' ? setOriginQuery : setDestQuery)(centreQuery);
    stopPicking();
  };

  const pick = (role: 'origin' | 'dest') => (name: string) => {
    setActiveInput(null);
    (role === 'origin' ? setOriginQuery : setDestQuery)(name);
  };
  const fieldFor = (role: 'origin' | 'dest', value: string) => ({
    role,
    value,
    suggestions,
    open: activeInput === role,
    onChange: (next: string) => {
      (role === 'origin' ? setOriginQuery : setDestQuery)(next);
      setSuggestions(suggestionsFor(next, used));
    },
    onFocus: () => {
      if (!wide) setOpened(true);
      setActiveInput(role);
      // On a phone the list waits for a letter: opened on the place already in the field, it only
      // repeated it, over the time, «Calcular ruta» and «Escoller no mapa», with the keyboard up.
      setSuggestions(wide ? suggestionsFor(value, used) : []);
    },
    onPick: pick(role),
    onLeave: () => setActiveInput((current) => (current === role ? null : current)),
    // The keyboard's key does what it says: the origin's "next" goes to the destination, the
    // destination's "go" asks, where the button may be under the keyboard.
    onEnter: () => {
      setActiveInput(null);
      if (role === 'origin') document.getElementById('input-dest-query')?.focus();
      else submit();
    },
  });

  /** "Vou nesta": not for a walk, nor once the service is over, nor for another day; at headline size within ten minutes of the bus. */
  const canStart = planResult !== null && planResult.isServiceActive && !planResult.daysAhead && planResult.segments.some((seg) => seg.type === 'bus');
  const boardingSoon = canStart && boardingIsNow(planResult, now, userLocation ? { lat: userLocation[0], lng: userLocation[1] } : null);
  const startTripButton = (prominent: boolean) => (
    <button
      type="button"
      onClick={() => planResult && onStartTrip(planResult, endpoints.origin ?? null, endpoints.destination ?? null)}
      className={`btn btn-primary w-full ${prominent ? 'anim-attention min-h-14 text-emph' : 'btn-lg'}`}
    >
      <Bus className={prominent ? 'h-5 w-5 shrink-0' : 'h-4.5 w-4.5 shrink-0'} aria-hidden="true" />
      {t.companion.start}
    </button>
  );
  const folded = asked && !formOpen;
  /** Opened by a link with a destination only, and no origin given yet. */
  const waitingForOrigin = !!goingTo && !answerShown && !asked;
  const link = useShareLink();
  const sharedSearch = lastTrip.current && tripSearch(lastTrip.current);
  // Folded and unfolded by back and forward too, not only by the row: clipped while it moves.
  const wasFolded = useRef(folded);
  useEffect(() => {
    if (wasFolded.current !== folded) setFolding(true);
    wasFolded.current = folded;
  }, [folded]);

  /** Below lg, the form as a sheet over Lugo's map, until an answer folds it. */
  const overMap = !wide && !folded;
  /** Low over the map; folded under an answer the form keeps its fields whole, as the answer's question. */
  const low = overMap && !opened;
  /** The places most trips are to, one tap each: over the field on a phone, where the thumb is, and under the trips kept from lg up. */
  const quickDestinations = (
    <div role={wide ? undefined : 'group'} aria-label={wide ? undefined : t.planner.quickDestinations}>
      {wide && <SectionLabel className="mb-2">{t.planner.quickDestinations}</SectionLabel>}
      {/* A rail on a phone, wrapping from sm: the right shape for a shortcut, where you see the one you wanted or you type. */}
      <div className="chip-rail -mx-1 snap-x px-1 pb-1 sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0">
        {QUICK_DESTINATIONS.map((qp) => {
          // The chosen one is filled in, and said: the fill alone told a screen reader nothing.
          const chosen = destQuery.includes(qp.label) || destQuery === qp.query;
          return (
            <ChoiceChip
              key={qp.query}
              on={chosen}
              onClick={() => {
                setDestQuery(qp.query);
                if (!wide) setOpened(true);
              }}
              className="snap-start"
            >
              {qp.label}
            </ChoiceChip>
          );
        })}
      </div>
    </div>
  );

  return (
    <div
      ref={pickRef}
      role={picking ? 'dialog' : undefined}
      aria-modal={picking || undefined}
      aria-label={picking ? t.planner.pickTitle : undefined}
      className={`page transition-none ${picking && wide ? 'fixed inset-0 z-dialog flex flex-col bg-bg' : overMap ? 'relative flex h-full flex-col justify-end' : 'page-gutter py-4'}`}
    >
      {/* First, so the focus lands on the map when a point is picked: the arrow keys move it at once. Kept once built, hidden under an answer. */}
      {mapWanted && (
        <Suspense fallback={null}>
          <PickMap picking={picking} region={t.planner.pickTitle} onCentre={(lat, lng) => setCentre({ lat, lng })} className={picking || (overMap && !opened) ? 'relative min-h-0 flex-1' : 'hidden'} />
        </Suspense>
      )}
      {picking && (
        <p className="pointer-events-none absolute inset-x-0 top-3 z-map-float flex justify-center px-3">
          <span className="map-glass px-3 py-1.5 text-center text-label font-semibold text-ink shadow-raised">{t.planner.pickHint}</span>
        </p>
      )}
      {/* The form stays put while the itinerary scrolls beside it from lg up; below, the two take turns. */}
      {/* No transition on these boxes, nor on the root above: under reduced motion every property gets an instant one; a frame of flex-grow at 0 laid the opened form out at the bottom, 0 px tall, and the gutter the answer brings slid its rows sideways. */}
      <div className={`transition-none ${picking ? 'hidden' : overMap ? `relative z-map-float flex min-h-0 flex-col ${opened ? 'flex-1' : ''}` : 'lg:grid lg:grid-cols-12 lg:gap-6'}`}>
        <div
          ref={formRef}
          onPointerDown={touch}
          onFocus={touch}
          className={`space-y-4 transition-none ${overMap ? `relative min-h-0 overflow-y-auto rounded-t-sheet ${opened ? 'flex-1' : ''} border-t border-edge bg-bg px-3.5 pb-4 pt-3 shadow-overlay` : 'lg:col-span-5 lg:sticky lg:top-4 lg:self-start'}`}
        >
          {/* What you asked for, in one line, and the way in and out of the fields. The question
              answered, not the fields: read from them, it changed with every letter typed into a
              new origin, and named as the answer a trip nobody had asked for. */}
          {asked && lastTrip.current && (
            <button
              ref={askedRowRef}
              type="button"
              onClick={() =>
                startTransition(() => {
                  setFolding(true);
                  if (!formOpen) return onEditTrip();
                  if (!lastTrip.current) return;
                  // Back to the answer, the fields back to its question: what was typed meanwhile was
                  // never asked, and «±15 min» asks again what the fields say.
                  const { from, to, mode, at } = lastTrip.current;
                  setOriginQuery(from);
                  setDestQuery(to);
                  setTimeMode(mode);
                  setTimeValue(at || clockNow());
                  onShowAnswer(lastTrip.current);
                })
              }
              aria-expanded={formOpen}
              className="flex min-h-tap w-full scroll-mt-4 flex-wrap items-center gap-x-2 text-left lg:hidden"
            >
              <Navigation className="h-4 w-4 shrink-0 text-accent" aria-hidden="true" />
              {/* A floor under the route, in rem: when the text is set large there is no room for
                  both, and the link goes to the next line instead of the route shrinking to nothing.
                  Whole: held to two lines, the destination lost its end at 200 % and under a
                  reader's text spacing. */}
              <span className="min-w-floor-title flex-1 break-words text-label font-semibold text-ink">
                {placeLabel(lastTrip.current.from)} → {placeLabel(lastTrip.current.to)}
              </span>
              <span className="link-text shrink-0">{formOpen ? t.planner.backToAnswer : t.planner.editTrip}</span>
            </button>
          )}

          <div
            className={`fold fold-lg-open fold-clear ${folded ? 'fold-closed' : ''} ${folding ? 'fold-moving' : ''}`}
            onTransitionEnd={(e) => {
              if (e.target === e.currentTarget) setFolding(false);
            }}
          >
            {/* A bare wrapper: the row can only shrink to its item's padding and border, so the card itself as the item left a 30 px stub when folded. */}
            <div>
          {/* On a phone the sheet is the card: a card inside it was a box in a box. */}
          <div className={overMap ? 'space-y-3' : 'card py-4 px-cap-4 sm:p-6'}>
            <h2 className="sr-only">{t.planner.title}</h2>
            {overMap && opened && (
              <div id="plan-collapse" className="-mt-2 -mb-1 flex justify-end">
                <CloseButton label={t.planner.collapse} icon={ChevronDown} onClick={putLow} className="-mr-1" />
              </div>
            )}
            {overMap && quickDestinations}
            <div className="relative">
              <div className="relative rounded-card border border-edge bg-surface">
                {/* Low, the destination alone: where from and when are the line under it. */}
                {!low && (
                  <PlaceField
                    key={`origin-${swaps}`}
                    id="input-origin-query"
                    {...fieldFor('origin', originQuery)}
                    display={tokenLabel(originQuery)}
                    placeholder={t.planner.placeholderOrig}
                    label={t.planner.origin}
                    trailing={{ kind: 'gps', locating: isLocating, onClick: () => useGps() }}
                  />
                )}
                {/* How many rows opened, for the ear; one line for both fields so the count is announced when it changes. */}
                <span role="status" className="sr-only">
                  {activeInput && suggestions.length > 0 ? t.planner.suggestionsCount(suggestions.length) : ''}
                </span>
                {!low && <div className="mx-3.5 border-t border-line" aria-hidden="true" />}
                <PlaceField
                  key={`dest-${swaps}`}
                  id="input-dest-query"
                  {...fieldFor('dest', destQuery)}
                  // A swap carries the GPS origin over here, and it read "my_location".
                  display={tokenLabel(destQuery)}
                  placeholder={low ? t.planner.whereTo : t.planner.placeholderDest}
                  label={t.planner.destination}
                  trailing={destQuery ? { kind: 'clear', onClick: () => setDestQuery('') } : null}
                />
                {/* One swap for both rows, on the edge where a thumb already is. */}
                {!low && (
                  <button
                    id="btn-swap-stops"
                    onClick={swap}
                    className="absolute left-1 top-1/2 flex h-tap w-tap -translate-x-1 -translate-y-1/2 items-center justify-center rounded-pill text-ink-2 before:absolute before:h-9 before:w-9 before:rounded-pill before:border before:border-edge before:bg-bg before:shadow-hair"
                    aria-label={t.planner.swap}
                    title={t.planner.swap}
                  >
                    {/* Turns with the swap, so the button shows what it just did to the fields. */}
                    <ArrowDownUp className="relative h-4 w-4 transition-transform duration-arrive ease-enter" style={{ transform: `rotate(${swaps * 180}deg)` }} />
                  </button>
                )}
              </div>

              {/* Where from and when, as one line under the low field: each opens the form on its own control. */}
              {low && (
                <div className="mt-1 flex flex-wrap items-center justify-between gap-x-3">
                  <button
                    id="btn-plan-from"
                    type="button"
                    onClick={() => openAt(() => document.getElementById('input-origin-query'))}
                    className="flex min-h-tap min-w-0 flex-1 items-center gap-2 pl-5 text-left text-label"
                  >
                    <span className="h-2 w-2 shrink-0 rounded-pill bg-ink-2" aria-hidden="true" />
                    <span className="text-ink-2">{t.planner.fromLabel}</span>
                    <span className="min-w-0 break-words font-semibold text-ink">{originQuery ? placeLabel(originQuery) : t.planner.noOrigin}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => openAt(() => document.querySelector<HTMLElement>('#plan-when [aria-pressed="true"]'))}
                    className="flex min-h-tap shrink-0 items-center gap-1 text-label font-semibold text-ink"
                  >
                    {timeMode === 'now' ? t.planner.timeModes.now : `${t.planner.timeModes[timeMode]} ${timeValue}`}
                    <ChevronDown className="h-3.5 w-3.5 shrink-0 text-ink-3" aria-hidden="true" />
                  </button>
                </div>
              )}

              {gpsRefused && (
                <p role="alert" className="field-error mt-2">
                  {t.map.locationDenied}
                </p>
              )}

              {!low && (
                <>
                  <div id="plan-when" className="mt-3">
                    <Segmented dense options={(['now', 'depart', 'arrive'] as const).map((mode) => ({ id: mode, label: t.planner.timeModes[mode] }))} value={timeMode} onChange={setTimeMode} />
                    {/* Wraps, as the board's does. At 200 % text the CI runner found this row 14 to 49 px
                        wider than the phone: the clock field's monospace face is wider on Linux than on
                        Windows, where the same row fitted and the audit saw nothing. */}
                    {timeMode !== 'now' && (
                      <TimeField clock label={timeMode === 'arrive' ? t.planner.arriveByLabel : t.planner.departAtLabel} value={timeValue} onChange={setTimeValue} className="mt-2" />
                    )}
                  </div>
                </>
              )}

              {/* Low too once there is somewhere to go (a place sent from the search, the last trip): one tap to the answer. */}
              {(!low || destQuery.trim()) && (
                <>
                  {/* The button keeps the size of its words while «Calculando» stands over them: at 200 %
                      text "Calcular ruta" took two lines and «Calculando» one, and at the tap everything
                      under the finger moved up a line, the shortcut just tapped with it. */}
                  <button onClick={() => submit()} aria-busy={calculating} className="btn btn-primary btn-lg relative mt-2 w-full">
                    <span className={calculating ? 'invisible' : undefined}>{t.planner.calculate}</span>
                    {calculating && (
                      <span className="absolute inset-0 flex items-center justify-center">
                        {t.planner.calculating}
                        <span className="calc-dots" aria-hidden="true">
                          <span>.</span>
                          <span>.</span>
                          <span>.</span>
                        </span>
                      </span>
                    )}
                  </button>
                </>
              )}

              {!low && (
                <>
                  {/* A place with no name to type: the map, a pin in its middle, and the point under it. */}
                  <button ref={pickButtonRef} type="button" onClick={startPicking} className="link mt-2 gap-2 text-body">
                    <MapPin className="h-4.5 w-4.5 shrink-0" aria-hidden="true" />
                    {t.planner.pickOnMap}
                  </button>
                </>
              )}
            </div>

            {/* Your own trips first, then everybody's. Folded with the form, and back when the form is. */}
            <div className={`space-y-4 border-t border-line pt-4 ${overMap ? 'mt-4' : 'mt-5'} ${folded || (overMap && !recentRoutes.length && !cleared.length) ? 'hidden lg:block' : ''}`}>
              {(recentRoutes.length > 0 || cleared.length > 0) && (
                <div>
                  <div className="mb-2 flex items-baseline justify-between gap-3">
                    <SectionLabel>{t.planner.recentRoutes}</SectionLabel>
                    <button
                      type="button"
                      onClick={() => {
                        if (cleared.length) [...cleared].reverse().forEach(rememberRoute);
                        else {
                          setCleared(recentRoutes);
                          clearRecentRoutes();
                        }
                      }}
                      className="link min-w-tap justify-end"
                    >
                      {cleared.length ? t.planner.undoClear : t.stopHome.clearRecent}
                    </button>
                  </div>
                  <span role="status" className="sr-only">
                    {cleared.length ? t.planner.recentCleared : ''}
                  </span>
                  <div className="flex flex-col">
                    {recentRoutes.map((route, idx) => (
                      <button
                        key={`${route.from}>${route.to}`}
                        type="button"
                        onClick={() => {
                          setOriginQuery(route.from);
                          setDestQuery(route.to);
                          // Opened, with «Calcular ruta» in sight; asked only on it, as everywhere here.
                          if (!wide) setOpened(true);
                        }}
                        className={`flex min-h-tap w-full items-center gap-2 py-1.5 text-left ${idx > 0 ? 'border-t border-t-line' : ''}`}
                      >
                        <Navigation className="h-3.5 w-3.5 shrink-0 text-ink-3" aria-hidden="true" />
                        <span className="min-w-0 flex-1 break-words text-label font-semibold text-ink">
                          {placeLabel(route.from)}
                          {/* The arrow says "to" to the eye; hidden, the two places ran together for the ear. */}
                          <span className="px-1 text-ink-3" aria-hidden="true">
                            →
                          </span>
                          <span className="sr-only">{t.planner.toSr}</span>
                          {placeLabel(route.to)}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
              {!overMap && quickDestinations}
            </div>
          </div>
            </div>
          </div>
        </div>

        <div ref={answerRef} tabIndex={-1} className={`anim-rise space-y-4 lg:animate-none lg:col-span-7 lg:block ${folded ? '' : 'hidden'}`}>
          {/* The time asked for, moved from the answer, which changes with it: before, it was back
              to the form, another time and «Calcular ruta» again. Over a trip found or none. */}
          {planOptions !== null && timeMode !== 'now' && (
            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
              <span aria-live="polite" className="flex flex-wrap items-baseline gap-x-2 text-label font-semibold text-ink-2">
                <Clock className="h-3.5 w-3.5 shrink-0 self-center text-accent" aria-hidden="true" />
                {timeMode === 'arrive' ? t.planner.arriveByLabel : t.planner.departAtLabel}
                <span className="tnum text-body text-ink">{timeValue}</span>
                {calculating && (
                  <span className="calc-dots" aria-hidden="true">
                    <span>.</span>
                    <span>.</span>
                    <span>.</span>
                  </span>
                )}
              </span>
              <span className="flex gap-2">
                {[-TIME_STEP_MIN, TIME_STEP_MIN].map((minutes) => (
                  <button key={minutes} type="button" onClick={() => shiftTime(minutes)} className="btn btn-secondary btn-dense">
                    {minutes < 0 ? '−' : '+'}
                    {Math.abs(minutes)} {t.common.min}
                  </button>
                ))}
              </span>
            </div>
          )}
          {/* Beside the form from lg up: what to do, until something has been asked. */}
          {waitingForOrigin ? (
            <EmptyState icon={MapPin}>
              <p className="text-body text-ink-2">{t.planner.chooseOrigin}</p>
            </EmptyState>
          ) : planOptions === null && !calculating && !answerShown ? (
            <EmptyState icon={Navigation}>
              <p className="text-body text-ink-2">{t.planner.askFirst}</p>
            </EmptyState>
          ) : planOptions === null ? (
            <div className="card h-map-card animate-waiting" aria-busy="true" />
          ) : planResult && shown ? (
            /* The column owns the rhythm; the blocks say nothing about spacing. */
            <div className="card space-y-4 py-4 px-cap-4 sm:p-6">
              {!planResult.isServiceActive && planResult.serviceNotice && (
                <Notice warn icon={AlertCircle}>
                  <div className="font-bold uppercase tracking-caps">{t.planner.serviceNoticeTitle}</div>
                  <div className="mt-0.5">{planResult.serviceNotice}</div>
                </Notice>
              )}

              {/* The operator's notice on the lines this trip takes: until when they run, which stops they skip (never proposed), and the traffic cuts.
                  Folded to one line above the answer, as on the board: open by day it pushed the trip 185 px down a phone. Once a line is past
                  its last printed call where the trip boards it, its end time and whose word it is come up into that line, as on the board. */}
              {(() => {
                // Two moments: the end times running now are tonight's, and the stops and cuts the trip meets are those of the night it sets off on.
                const now = new Date();
                const tonight = changesNow(changes, now);
                const onTheDay = changesNow(changes, setsOff(planResult, plannedFrom(new Date(), askedRef.current.opts.departAt)));
                const used = new Set(planResult.segments.filter((seg) => seg.type === 'bus').map((seg) => seg.line?.number));
                const late = (tonight?.lines ?? [])
                  .filter((c) => used.has(c.line))
                  .flatMap((c) => {
                    const end = runsUntil(c, now);
                    const from = planResult.segments.find((seg) => seg.type === 'bus' && seg.line?.number === c.line)?.fromStop?.id;
                    return end ? [{ line: c.line, ...end, now: !!from && pastTimetable(c, from, now) }] : [];
                  });
                const stops = (onTheDay?.lines ?? []).filter((c) => used.has(c.line) && c.closed.length + c.moved.length > 0);
                const cuts = used.size > 0 && (onTheDay?.general.length ?? 0) > 0;
                const affected = [...new Set([...late.map((l) => l.line), ...stops.map((c) => c.line)])].sort((a, b) => a.localeCompare(b, 'es', { numeric: true }));
                if (!affected.length && !cuts) return null;
                const lateNow = late.filter((l) => l.now);
                const lateLater = late.filter((l) => !l.now);
                return (
                  <NoticeDisclosure
                    seeFull={onOpenAlerts && { label: t.lines.seeFullNotice, onOpen: onOpenAlerts }}
                    summary={
                      <>
                        <span className="block font-semibold">{affected.length > 0 ? t.planner.noticeOnTrip(affected) : t.arrivals.noticeGeneral}</span>
                        {lateNow.map((l) => (
                          <span key={l.line} className="mt-1 block font-semibold">
                            {t.arrivals.noticeRunsUntil(l.line, l.time, l.to)}
                          </span>
                        ))}
                        {lateNow.length > 0 && <span className="block">{t.arrivals.noticeNoDepartures}</span>}
                      </>
                    }
                  >
                    {lateLater.map((l) => (
                      <p key={l.line} className="mt-1 first:mt-0">
                        {t.arrivals.noticeRunsUntil(l.line, l.time, l.to)}
                      </p>
                    ))}
                    {lateLater.length > 0 && <p>{t.arrivals.noticeNoDepartures}</p>}
                    {stops.flatMap((c) => [
                      ...c.closed.map((s) => (
                        <p key={`closed-${c.line}-${s.stopId}`} className="mt-1 first:mt-0">
                          {c.line}: {t.lines.noticeClosedStop(stopById(s.stopId)?.name ?? s.stopId, s.instead)}
                        </p>
                      )),
                      ...c.moved.map((s) => (
                        <p key={`moved-${c.line}-${s.stopId}`} className="mt-1 first:mt-0">
                          {c.line}: {t.lines.noticeMovedStop(stopById(s.stopId)?.name ?? s.stopId, s.to)}
                        </p>
                      )),
                    ])}
                    {affected.length > 0 && cuts && <p className="mt-1 first:mt-0">{t.arrivals.noticeGeneral}</p>}
                  </NoticeDisclosure>
                );
              })()}

              {canStart && boardingSoon && startTripButton(true)}

              {/* The three numbers that answer "should I do this trip", on one baseline: how long on the left, when on the right. */}
              {/* Rises in with every answer, the one a «±15 min» brought too. */}
              <div key={questions} className="anim-rise flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 border-b border-line pb-3">
                <Figure value={shown.durationMinutes} unit={t.common.min} />
                <span className="flex flex-wrap items-baseline gap-x-2">
                  <span className="sr-only">{t.planner.departureLabel}</span>
                  {/* Past the last bus the answer is another day's: said beside the clock, where the eye goes. */}
                  {shown.daysAhead > 0 && <span className="text-body font-semibold text-estimated">{dayWord(lang, shown.daysAhead)}</span>}
                  <span className="tnum text-emph font-semibold">{shown.departure}</span>
                  <ArrowRight className="h-4 w-4 shrink-0 self-center text-ink-3" aria-hidden="true" />
                  <span className="sr-only">{t.planner.arrivalLabel}</span>
                  <span className="tnum text-emph font-semibold">~{shown.arrival}</span>
                </span>
                {/* These times are for a bus the measured walk no longer reaches, or that gets there after the time asked, and the replan found nothing better. */}
                {!answers(shown) && (
                  <Notice warn size="inline" icon={AlertCircle}>
                    {shown.reachable ? t.planner.lateWalk : t.planner.unreachableWalk}
                  </Notice>
                )}
              </div>

              {canStart && !boardingSoon && startTripButton(false)}

              {/* The small print, folded: worth reading once, not on the way to the thing that was asked for. */}
              <Disclosure
                chevronFirst
                summary={
                  <>
                    <span className="sr-only">{t.planner.tripInfoTitle}</span>
                    <span className="flex flex-1 flex-wrap items-baseline justify-between gap-x-3 gap-y-1 font-mono">
                      {measuredWalk && (
                        <span className="flex flex-wrap items-baseline gap-x-1.5 text-ink">
                          <span className="sr-only">{t.planner.measuredWalkTitle}: </span>
                          <Footprints className="h-3.5 w-3.5 shrink-0 self-center text-ink-3" aria-hidden="true" />
                          <span className="whitespace-nowrap">{measuredWalk.minutes} min ·</span>
                          <span className="whitespace-nowrap">{formatKm(measuredWalk.meters)} km</span>
                        </span>
                      )}
                      {/* Both prices. The tickets counted, or "1,28 €" alone was not read as two; the card's beside it, or a card holder read that the transfer cost double. */}
                      {planResult.fare && planResult.fare.busLegs > 0 && (
                        <span className="inline-flex flex-wrap items-baseline gap-x-1.5 text-ink">
                          <span className="whitespace-nowrap">
                            <span className="font-sans text-ink-2">{t.planner.fareTickets(planResult.fare.busLegs)}</span> <span className="font-black">{formatEuros(planResult.fare.singleTicketEuros)}</span>
                          </span>
                          <span className="whitespace-nowrap font-sans text-ink-2">· {t.planner.fareWithCard(formatEuros(planResult.fare.citizenCardEuros))}</span>
                        </span>
                      )}
                    </span>
                  </>
                }
              >
                <div className="px-3 pb-3">
                  {measuredWalk && (
                    <div className="mt-1 flex items-center justify-between gap-3 text-label text-ink">
                      <SectionLabel>{t.planner.measuredWalkTitle}</SectionLabel>
                      <span className="font-mono font-black">
                        {measuredWalk.minutes} min · {formatKm(measuredWalk.meters)} km
                      </span>
                    </div>
                  )}
                  <p className="mt-2 text-note text-ink-2">
                    <span className="caps-label text-ink-2">{t.planner.timeProvenanceTitle}</span> {measuredWalk ? t.planner.timeProvenanceMeasured : t.planner.timeProvenance}
                  </p>
                  {/* About the time, so beside where the times come from: under the cost it read as part of the price. */}
                  {planResult.totalWaitMinutes > 0 && (
                    <div className="mt-2 flex items-center gap-2 text-label text-ink-2">
                      <Clock className="h-3.5 w-3.5 shrink-0 text-estimated" />
                      <span>{t.planner.includesWait(planResult.totalWaitMinutes, (planResult.fare?.busLegs ?? 0) > 1)}</span>
                    </div>
                  )}
                  {planResult.fare && planResult.fare.busLegs > 0 && (
                    <div className="mt-3 border-t border-line pt-2 text-label text-ink">
                      {/*
                        Both fares, neither struck through: the ordinary one applies to everyone without a card. Each says
                        why it is what it is under it: "transfer included" sat under both, and the ordinary 1,28 € above
                        it read as a mistake, when only the card carries the transfer.
                      */}
                      <SectionLabel className="mb-1">{t.planner.fareTitle}</SectionLabel>
                      <div className="flex items-baseline justify-between gap-3">
                        <span className="text-label text-ink">{t.planner.fareSingle}</span>
                        <span className="tnum text-body font-black text-ink">{formatEuros(planResult.fare.singleTicketEuros)}</span>
                      </div>
                      {planResult.fare.busLegs > 1 && <span className="block text-note text-ink-2">{t.planner.fareSingleWhy(planResult.fare.busLegs)}</span>}
                      <div className="mt-1.5 flex items-baseline justify-between gap-3">
                        <span className="text-label text-ink">{t.planner.fareCard}</span>
                        <span className="tnum text-body font-black text-ink">{formatEuros(planResult.fare.citizenCardEuros)}</span>
                      </div>
                      {planResult.fare.busLegs > 1 && (
                        <span className="block text-note text-ink-2">
                          {planResult.fare.transfersFree
                            ? t.planner.fareCardFree(FARES.freeTransferWindowMinutes)
                            : t.planner.fareCardPaid(planResult.fare.busLegs, FARES.freeTransferWindowMinutes)}
                        </span>
                      )}
                    </div>
                  )}
                </div>
              </Disclosure>

              {planOptions.length > 1 && <TripOptions options={ranked} chosen={chosen} onChoose={setChosenOption} correctionFor={correction} resetKey={questions} />}

              {/* Reading a list of streets is much harder than seeing the shape of the trip. */}
              <div>
                <div className="flex flex-wrap items-center justify-between gap-x-2 mb-2">
                  <SectionLabel icon={MapPin}>
                    {t.planner.routeMap}
                  </SectionLabel>
                  <button onClick={() => setShowMap((v) => !v)} className="link">
                    {showMap ? t.planner.hideMap : t.planner.showMap}
                  </button>
                </div>
                <div className={`fold ${showMap ? '' : 'fold-closed'}`}>
                  <div ref={mapHolder} className="relative">
                    <Suspense fallback={<div className="map-placeholder h-map-card animate-waiting sm:h-map-card-sm" />}>
                      {mapSeen || touched ? <RouteMap plan={planResult} origin={endpoints.origin} destination={endpoints.destination} walkPaths={walkPaths} onSelectStop={onSelectStop} className="w-full h-map-card sm:h-map-card-sm rounded-card overflow-hidden border border-edge z-0" /> : <div className="map-placeholder h-map-card sm:h-map-card-sm" />}
                    </Suspense>
                    {/* The map ends at the fold on a phone, so the chip that says the trip is written out further down sits on it. */}
                    <button
                      type="button"
                      onClick={() => stepsRef.current?.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' })}
                      className="absolute left-1/2 top-0 z-map-float flex h-tap -translate-x-1/2 items-center px-2"
                    >
                      {/* One line: from the middle of the map it had half the width, and at 200% text
                          it broke into three and covered the route. */}
                      <span className="flex items-center gap-1.5 whitespace-nowrap map-glass border-accent px-3 py-1.5 text-label font-semibold text-ink shadow-raised">
                        {t.planner.stepByStepTitle}
                        <ChevronDown className="h-3.5 w-3.5 shrink-0 text-accent stroke-bold" aria-hidden="true" />
                      </span>
                    </button>
                  </div>
                </div>
              </div>

              <div ref={stepsRef} className="scroll-mt-3">
                <SectionLabel className="mb-2">{t.planner.stepByStepTitle}</SectionLabel>
                <Itinerary segments={planResult.segments} onSelectStop={onSelectStop} onSelectLine={onSelectLine} />
              </div>

              {/* The question as a link, after the trip it answers: whoever opens it gets it asked again from their own clock. */}
              {sharedSearch && lastTrip.current && (
                <div>
                  <button type="button" onClick={() => lastTrip.current && link.share(`${window.location.origin}${window.location.pathname}${sharedSearch}`, `${placeLabel(lastTrip.current.from)} → ${placeLabel(lastTrip.current.to)}`)} className="btn btn-secondary w-full">
                    {link.copied ? <Check className="anim-tick-in h-4 w-4 shrink-0 text-official stroke-bold" aria-hidden="true" /> : <Share2 className="h-4 w-4 shrink-0" aria-hidden="true" />}
                    {link.copied ? t.arrivals.copied : link.viaSheet ? t.planner.shareTrip : t.planner.copyTrip}
                  </button>
                  <span role="status" className="sr-only">
                    {link.copied ? t.arrivals.copied : ''}
                  </span>
                  {link.failedUrl && (
                    <Notice className="mt-2">
                      {t.arrivals.copyFailed} <span className="tnum block break-all pt-1 text-ink select-all">{link.failedUrl}</span>
                    </Notice>
                  )}
                </div>
              )}

              <Notice warn icon={AlertCircle}>
                {t.planner.transferFreeNotice}
              </Notice>
            </div>
          ) : (
            <EmptyState icon={AlertCircle}>
              <p className="text-body text-ink-2">{timeMode === 'arrive' ? t.planner.noArriveOption : t.planner.noRouteFound}</p>
            </EmptyState>
          )}
        </div>
      </div>

      {/* The point under the pin, named as it will be in the field, and where it goes. */}
      {picking && (
        <div className={`rounded-t-sheet border-t border-edge bg-bg px-3.5 pt-3 shadow-overlay relative z-map-float ${wide ? 'pb-sheet-foot' : 'pb-4'}`}>
          <div className="mx-auto max-w-dialog">
            <SectionLabel>{t.planner.pickHere}</SectionLabel>
            <p role="status" className="mt-1 break-words text-body font-bold text-ink">
              {centreName}
            </p>
            <p className="text-note text-ink-2">{t.planner.pickKeys}</p>
            <div className="mt-3 flex flex-wrap gap-2">
              <button type="button" onClick={stopPicking} className="btn btn-secondary btn-lg flex-1">
                {t.planner.cancel}
              </button>
              <button type="button" disabled={!centre} onClick={() => takePoint('dest')} className="btn btn-primary btn-lg grow-2">
                {t.planner.useAsDestination}
              </button>
            </div>
            <button type="button" disabled={!centre} onClick={() => takePoint('origin')} className="btn btn-lg mt-1 w-full text-ink">
              {t.planner.useAsOrigin}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

