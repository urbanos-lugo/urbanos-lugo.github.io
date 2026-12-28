import { useState, useEffect, useMemo, useReducer, useRef, startTransition } from 'react';
import { flushSync } from 'react-dom';
import { Navigation, MapPin, ArrowDownUp, Clock, Bus, Footprints, AlertCircle, ArrowRight, ChevronDown, ChevronUp, Check, Share2 } from 'lucide-react';
import { useLang, useT } from '../i18n';
import { BusStop, BusLine, RoutePlanResult } from '../types';
import { MAX_OPTIONS, plannedFrom } from '../utils/planner';
import type { PlanJob } from '../utils/plannerJob';
import { askPlanner, Superseded } from './planner/askPlanner';
import { changesNow, pastTimetable, runsUntil, setsOff, type NoticeChanges } from '../utils/noticeChanges';
import { FARES, formatEuros, linesByNumber, poleCode, stopById } from '../data/transitData';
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
import { useDialog } from '../hooks/useDialog';
import { useWide } from '../hooks/useWide';
import { SectionLabel } from './ui/SectionLabel';
import { LineBadge } from './ui/LineBadge';
import { PoleCode } from './ui/PoleCode';
import { EmptyState } from './ui/EmptyState';
import { Figure } from './ui/Figure';
import { later } from './ui/later';
import { ChoiceChip, CloseButton, Disclosure, Notice, NoticeDisclosure, Segmented, TimeField } from './ui/controls';
import { PlaceField, suggestionsFor, type Suggestion } from './planner/PlaceField';
import { TripOptions } from './planner/TripOptions';
import { Itinerary } from './planner/Itinerary';
import { answers, correctionFor, formatKm, measuredSteps, measuredWalkFor, rankMeasured, shiftClock, withMeasuredWalk, type Endpoints } from './planner/walkCorrection';
// The map renderer loads with this screen, not with the app; the map is built once it is on screen.
const RouteMap = later(() => import('./Map/RouteMap').then((m) => m.RouteMap));
// Lugo behind the form on a phone and beside it from lg up, and the map a point is picked on; MapLibre is the same chunk as the trip's map.
const PickMap = later(() => import('./Map/PickMap').then((m) => m.PickMap));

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
  /** False while another tab is on screen: the planner stays mounted, and clears open map overlays. */
  visible?: boolean;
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
  /** The trips planned lately, kept by the app so the search box knows them too. */
  recent: ReturnType<typeof useRecentRoutes>;
  /** What the reader used before, first among the suggestions. */
  used: Used;
}

/** The trips kept shown over the map before «N rutas máis». */
const RECENT_OVER_MAP = 2;

export function RoutePlannerView({ onSelectStop, onSelectLine, destinationRequest, onStartTrip, changes = null, visible = true, onOpenAlerts, answerShown, goingTo, onAnswer, onEditTrip, recent, used }: RoutePlannerViewProps) {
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

  const wide = useWide();
  /**
   * Below lg the form is one sheet over the map, where a thumb reaches it, and it is the whole
   * form: the fields are typed in where they are. It was a line that opened the form as a screen
   * of its own over a map nobody could use, and almost every tap went there. When the trip is
   * asked for opens under the fields, on its own button. From lg up the form is beside the answer.
   */
  const [timeOpen, setTimeOpen] = useState(false);
  // Every viable way of making the trip, quickest first.
  const [planOptions, setPlanOptions] = useState<RoutePlanResult[] | null>(null);
  const [calculating, setCalculating] = useState(false);
  /** From lg up, until the first question: Lugo's map in the answer's column, and a point or a stop picked there, in place. */
  const city = wide && planOptions === null && !calculating && !answerShown;
  /** The stop tapped on the map, offered as either end. */
  const [stopCard, setStopCard] = useState<BusStop | null>(null);
  /** The answer's sheet over its map raised whole, or at half the screen with the map above it. */
  const [sheetUp, setSheetUp] = useState(false);
  /** A point being picked on the map, and the point under the pin. */
  const [picking, setPicking] = useState(false);
  const [centre, setCentre] = useState<{ lat: number; lng: number } | null>(null);
  /**
   * The map behind the form, built as the form comes on screen, once, and kept. Building it holds a
   * tap up whenever it is done, so it is done before a hand gets to a field; put off 1.5 s, it was
   * a second later than Mapa's wherever the page opened on this tab. Not while a field is in use,
   * where the letters typed waited for it, nor behind another tab or an answer. Picking builds it at once.
   */
  const [mapWanted, setMapWanted] = useState(false);
  const [touched, setTouched] = useState(false);
  const touch = () => setTouched(true);
  useEffect(() => {
    if ((wide && !city) || mapWanted || activeInput || !visible || answerShown) return;
    void PickMap.preload().catch(() => undefined);
    let here = true;
    afterPaint(() => here && setMapWanted(true));
    return () => {
      here = false;
    };
  }, [wide, city, mapWanted, activeInput, visible, !!answerShown]);
  // A point is named by its nearest door: the doors come once a field, a trip kept or the pin is on one.
  const centreQuery = centre ? pointQuery(centre.lat, centre.lng) : '';
  const doorsKnown = useAddresses(originQuery, destQuery, centreQuery, ...recentRoutes.flatMap((route) => [route.from, route.to]));
  const centreName = useMemo(() => (centre ? pointName(centre, doorFor(centreQuery), lang) : ''), [centreQuery, doorsKnown, lang]);

  // The ends marked on the map beside the form: what «Calcular ruta» would take each field for, once the reader is
  // done with it. Letter by letter the marks and the map jumped from place to place; emptied, its mark goes at once.
  const [settled, setSettled] = useState({ from: originQuery, to: destQuery });
  useEffect(() => {
    if (!activeInput) setSettled({ from: originQuery, to: destQuery });
  }, [activeInput, originQuery, destQuery]);
  const markFrom = city && originQuery.trim() ? settled.from : '';
  const markTo = city && destQuery.trim() ? settled.to : '';
  const marks = useMemo(() => {
    const at = (query: string) => (query.trim() ? toPoint(resolveLocationQuery(query, userLocation, lang)) : undefined);
    return { origin: at(markFrom), destination: at(markTo) };
  }, [markFrom, markTo, userLocation, lang, doorsKnown]);

  // Close the autocomplete when a click lands anywhere outside the two fields: on the click,
  // when the finger lifts, rather than on mousedown and touchstart (WCAG 2.5.2), and every
  // input path emits one.
  const formRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!activeInput) return;
    const onOutside = (e: Event) => {
      // A control the click itself took away is not outside: a row picked goes with its list, and
      // that same click, reaching the document, read as a click outside the form.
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

  /** The option the reader opened; null until they open one, and then the first row is the answer. */
  const [chosenOption, setChosenOption] = useState<number | null>(null);
  const [endpoints, setEndpoints] = useState<Endpoints>({});
  const shownOptions = useMemo(() => (planOptions ?? []).slice(0, MAX_OPTIONS), [planOptions]);

  // Focus lands on the answer column after every question: the button folds away with the form.
  // Without preventScroll the sheet jumped to the answer, past the row that says what was asked
  // and the way back to the fields. Below lg the sheet over the map starts at its top instead,
  // with that row, for every answer, a «±15 min» one too; from lg up the box does not scroll.
  const answerRef = useRef<HTMLDivElement>(null);
  const askedRowRef = useRef<HTMLButtonElement>(null);
  const sheetRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!answered) return;
    answerRef.current?.focus({ preventScroll: true });
    sheetRef.current?.scrollTo({ top: 0 });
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
  useEffect(() => {
    const desktopReady = planOptions !== null && planOptions.length > 0 && typeof window !== 'undefined' && typeof window.matchMedia === 'function' && sideBySide();
    if (touched || !!answerShown || desktopReady) void RouteMap.preload().catch(() => undefined);
  }, [touched, answerShown, planOptions]);

  /** A clock for the one thing here that changes on its own: whether the first bus is within ten minutes. */
  const now = useClock(visible ? 30_000 : null);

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
  /** The trip on screen, or being worked out: the form beside it may already say another. */
  const [askedTrip, setAskedTrip] = useState<Trip | null>(null);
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
    setAskedTrip({ from: orig.trim(), to: dest.trim(), mode: time.mode, at: time.at });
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
        const ends = { origin: toPoint(resolveLocationQuery(orig, gps, lang)), destination: toPoint(resolveLocationQuery(dest, gps, lang)) };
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
    // The answer's own arrival is no change of screen: it lands a moment after it is drawn, and a «+15 min» pressed in between was dropped.
    if (!calculatingRef.current || (answerShown && answerShown === lastTrip.current)) return;
    calculatingRef.current = null;
    setAskedTrip(lastTrip.current);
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
  const submit = ({ from, to, ...time }: Trip = { from: originQuery, to: destQuery, mode: timeMode, at: timeValue || clockNow() }, fold = true) => {
    // A clock field left empty is now's: with none, the trip was planned for midnight. Not while it is typed in, or a digit rubbed out jumped to another hour.
    setTimeValue(time.at);
    if ((from === 'my_location' || to === 'my_location') && !userLocation) withGps((coords) => calculate(from, to, coords, fold, time));
    else calculate(from, to, userLocation, fold, time);
  };
  /** The answer's «−15 min» / «+15 min»: the time asked for moves, and the answer with it, without going back to the form. */
  const shiftTime = (trip: Trip, minutes: number) => {
    setTimeMode(trip.mode);
    submit({ ...trip, at: shiftClock(trip.at || clockNow(), minutes) }, false);
  };

  /** The GPS origin and a point picked on the map are tokens, not names: shown as what they mean wherever a place is shown. */
  const placeLabel = (query: string) => {
    const point = asPoint(query);
    return query === 'my_location' ? t.map.myLocation : point ? pointName(point, doorFor(query), lang) : query;
  };
  /** What a field shows in place of its token. */
  const tokenLabel = (query: string) => (query === 'my_location' || asPoint(query) ? placeLabel(query) : undefined);

  // A new answer opens at half the screen, its map above it.
  useEffect(() => {
    setSheetUp(false);
    setTimeOpen(false);
  }, [answered]);
  /** Over the map, every trip kept and not only the newest two. */
  const [allRecent, setAllRecent] = useState(false);

  /** The map over the screen, the pin in its middle, and the point under it given to a field. Back and Escape cancel it. */
  /** Closed, the focus on the button that opened it as it is now: narrowed to a phone and back, the form went low and came back with a new button, and the dialog's own opener was gone. */
  const pickButtonRef = useRef<HTMLButtonElement>(null);
  const stopPicking = () => {
    flushSync(() => setPicking(false));
    (pickButtonRef.current ?? document.getElementById('input-dest-query'))?.focus();
  };
  const pickRef = useDialog(picking, stopPicking);
  const startPicking = () => {
    setMapWanted(true);
    setStopCard(null);
    setActiveInput(null);
    setPicking(true);
  };
  const takePoint = (role: 'origin' | 'dest') => {
    if (!centre) return;
    (role === 'origin' ? setOriginQuery : setDestQuery)(centreQuery);
    stopPicking();
  };
  /** A stop tapped on the map, picking or not: its card, with the two ends it can be. */
  const showStop = (stop: BusStop) => {
    if (picking) flushSync(() => setPicking(false));
    setActiveInput(null);
    setStopCard(stop);
  };
  const takeStop = (role: 'origin' | 'dest') => {
    if (!stopCard) return;
    (role === 'origin' ? setOriginQuery : setDestQuery)(stopCard.name);
    setStopCard(null);
  };
  useEffect(() => {
    if (visible) return;
    setPicking(false);
    setStopCard(null);
  }, [visible]);
  // In the column the form is in sight beside the map: a click on it, or anywhere else, puts the pin or the card
  // away, or the keyboard stayed held in the map while the reader typed. The button that starts it is not outside.
  useEffect(() => {
    if (!city || !(picking || stopCard)) return;
    const onOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (!target.isConnected || pickRef.current?.contains(target) || pickButtonRef.current?.contains(target)) return;
      setPicking(false);
      setStopCard(null);
    };
    document.addEventListener('click', onOutside);
    return () => document.removeEventListener('click', onOutside);
  }, [city, picking, !!stopCard]);

  const closeStopCard = () => {
    flushSync(() => setStopCard(null));
    if (wide) pickButtonRef.current?.focus();
  };
  // Back and Escape put the card away, as they close every sheet.
  const stopCardRef = useDialog(!!stopCard, closeStopCard);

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
      setActiveInput(role);
      // On a phone the list waits for a letter: opened on the place already in the field, it only
      // repeated it, over the other field and the map, with the keyboard up.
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
  const whenChoice = (
    <div id="plan-when">
      <Segmented dense options={(['now', 'depart', 'arrive'] as const).map((mode) => ({ id: mode, label: t.planner.timeModes[mode] }))} value={timeMode} onChange={setTimeMode} />
      {/* Wraps, as the board's does. At 200 % text the CI runner found this row 14 to 49 px
          wider than the phone: the clock field's monospace face is wider on Linux than on
          Windows, where the same row fitted and the audit saw nothing. */}
      {timeMode !== 'now' && (
        <TimeField clock label={timeMode === 'arrive' ? t.planner.arriveByLabel : t.planner.departAtLabel} value={timeValue} onChange={setTimeValue} className="mt-2" />
      )}
    </div>
  );
  /** A time asked for: the clock field drawn, then the phone's own picker opened on it, where the browser lets a page. */
  const chooseWhen = (mode: 'now' | 'depart' | 'arrive') => {
    if (mode === 'now') {
      flushSync(() => {
        setTimeMode('now');
        setTimeOpen(false);
      });
      document.getElementById('btn-plan-when')?.focus();
      return;
    }
    flushSync(() => setTimeMode(mode));
    const clock = document.getElementById('plan-when-time') as HTMLInputElement | null;
    // Last in a rail that scrolls: on a phone its end fell past the edge.
    clock?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    try {
      clock?.showPicker();
    } catch {
      clock?.focus();
    }
  };
  /** Over the map, when is chosen in the quick destinations' row, which its button gives back after: the sheet keeps its
      height and the map its size. Opened in place under the fields, it grew the sheet and left a strip of map. */
  const whenRail = (
    <div id="plan-when" role="group" aria-label={t.planner.whenLabel} className="chip-rail -mx-1 items-center px-1 pb-1">
      {(['now', 'depart', 'arrive'] as const).map((mode) => (
        <ChoiceChip key={mode} on={timeMode === mode} onClick={() => chooseWhen(mode)}>
          {t.planner.timeModes[mode]}
        </ChoiceChip>
      ))}
      {timeMode !== 'now' && (
        <input
          id="plan-when-time"
          type="time"
          aria-label={timeMode === 'arrive' ? t.planner.arriveByLabel : t.planner.departAtLabel}
          value={timeValue}
          onChange={(e) => setTimeValue(e.target.value)}
          className="field field-clock shrink-0"
        />
      )}
    </div>
  );
  /** Below lg, the answer as a sheet over the trip's own map: drawn in a card halfway down the page, the map was found last. */
  const answerOverMap = !wide && folded;
  const shareTrip = () => lastTrip.current && link.share(`${window.location.origin}${window.location.pathname}${sharedSearch}`, `${placeLabel(lastTrip.current.from)} → ${placeLabel(lastTrip.current.to)}`);
  const shareWords = link.copied ? t.arrivals.copied : link.viaSheet ? t.planner.shareTrip : t.planner.copyTrip;
  const shareIcon = link.copied ? <Check className="anim-tick-in h-4 w-4 shrink-0 text-official stroke-bold" aria-hidden="true" /> : <Share2 className="h-4 w-4 shrink-0" aria-hidden="true" />;
  const shareStatus = (
    <span role="status" className="sr-only">
      {link.copied ? t.arrivals.copied : ''}
    </span>
  );
  const shareFailed = link.failedUrl && (
    <Notice>
      {t.arrivals.copyFailed} <span className="tnum block break-all pt-1 text-ink select-all">{link.failedUrl}</span>
    </Notice>
  );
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
              onClick={() => setDestQuery(qp.query)}
              className="snap-start"
            >
              {qp.label}
            </ChoiceChip>
          );
        })}
      </div>
    </div>
  );
  const cityMap = (
    <>
      {mapWanted && (
        <PickMap picking={picking} roam={city} region={t.planner.pickTitle} onCentre={(lat, lng) => setCentre({ lat, lng })} onWake={startPicking} onStop={showStop} selected={stopCard ?? undefined} {...marks} className="absolute inset-0" />
      )}
      {(picking || (city && !stopCard && !(marks.origin && marks.destination))) && (
        <p className="pointer-events-none absolute inset-x-0 top-3 z-map-float flex justify-center px-3">
          <span className="map-glass px-3 py-1.5 text-center text-label font-semibold text-ink shadow-raised">{picking ? t.planner.pickHint : waitingForOrigin ? t.planner.chooseOrigin : t.planner.askFirst}</span>
        </p>
      )}
    </>
  );
  /** The point under the pin, named as it will be in the field, and where it goes. */
  const pointPanel = picking && (
    <div className={`rounded-t-sheet border-t border-edge bg-bg px-3.5 pt-3 shadow-overlay relative z-map-float ${wide ? 'pb-sheet-foot' : 'pb-4'}`}>
      <div className="mx-auto max-w-dialog">
        <div className="flex items-start gap-2">
          <div className="min-w-0 flex-1">
            <SectionLabel>{t.planner.pickHere}</SectionLabel>
            <p role="status" className="mt-1 break-words text-body font-bold text-ink">
              {centreName}
            </p>
          </div>
          <CloseButton label={t.planner.cancel} onClick={stopPicking} className="-mr-1 -mt-1" />
        </div>
        <p className="text-note text-ink-2">{t.planner.pickKeys}</p>
        {/* The two ends side by side and alike, under the thumb: the origin was a lighter line under the destination, easy to miss. */}
        <div className="mt-3 flex flex-wrap gap-2">
          <button type="button" disabled={!centre} onClick={() => takePoint('dest')} className="btn btn-primary btn-lg flex-1">
            {t.planner.useAsDestination}
          </button>
          <button type="button" disabled={!centre} onClick={() => takePoint('origin')} className="btn btn-secondary btn-lg flex-1">
            {t.planner.useAsOrigin}
          </button>
        </div>
      </div>
    </div>
  );
  /** A stop tapped on the map: either end of the trip, in one tap. */
  const stopPanel = stopCard && !picking && (
    <div ref={stopCardRef} role="dialog" aria-modal="true" aria-label={stopCard.name} className="relative z-map-float shrink-0 rounded-t-sheet border-t border-edge bg-bg px-3.5 pb-4 pt-3 shadow-overlay">
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <p className="flex flex-wrap items-center gap-x-2 break-words text-body font-bold text-ink">
            <PoleCode code={poleCode(stopCard)} />
            {stopCard.name}
          </p>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {/* Each number once: two of the 11's branches start here, and two «11» side by side read as a slip. */}
            {linesByNumber(stopCard.lines).map((line) => (
              <LineBadge key={line.number} number={line.number} color={line.color} size="sm" />
            ))}
          </div>
        </div>
        <CloseButton label={t.planner.cancel} onClick={closeStopCard} className="-mr-1 -mt-1" />
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" onClick={() => takeStop('dest')} className="btn btn-primary btn-lg flex-1">
          {t.planner.useAsDestination}
        </button>
        <button type="button" onClick={() => takeStop('origin')} className="btn btn-secondary btn-lg flex-1">
          {t.planner.useAsOrigin}
        </button>
      </div>
    </div>
  );
  const pickDialog = { ref: pickRef, role: picking ? 'dialog' : undefined, 'aria-modal': picking || undefined, 'aria-label': picking ? t.planner.pickTitle : undefined };

  return (
    <div
      {...(city ? {} : pickDialog)}
      className={`page transition-none ${city ? 'page-gutter h-full py-4' : (picking || !!stopCard) && wide ? 'fixed inset-0 z-dialog flex flex-col bg-bg' : overMap || answerOverMap ? 'relative flex h-full flex-col' : 'page-gutter py-4'}`}
    >
      {/* First, so the focus lands on the map when a point is picked: the arrow keys move it at once. Kept once built, hidden under an answer.
          The box is there before the map is, so the sheet sits at the foot from the first frame. */}
      {!city && (!wide || picking || !!stopCard) && (
        <div className={answerOverMap && !picking && !stopCard ? 'hidden' : 'relative min-h-0 flex-1'}>{cityMap}</div>
      )}
      {/* The answer's own map, the whole screen above its sheet. */}
      {answerOverMap && (
        <div className="relative min-h-0 flex-1">
          <RouteMap fallback={<div className="map-placeholder size-full animate-waiting" />} plan={planResult} origin={endpoints.origin} destination={endpoints.destination} walkPaths={walkPaths} onSelectStop={onSelectStop} className="size-full" />
        </div>
      )}
      {/* The form stays put while the itinerary scrolls beside it from lg up; below, the two take turns, each a sheet over its map. */}
      {/* No transition on these boxes, nor on the root above: under reduced motion every property gets an instant one; a frame of flex-grow at 0 laid the opened form out at the bottom, 0 px tall, and the gutter the answer brings slid its rows sideways. */}
      <div
        ref={sheetRef}
        className={`transition-none ${
          !city && (picking || stopCard)
            ? 'hidden'
            : overMap
              ? 'relative z-map-float flex shrink-0 flex-col'
              : answerOverMap
                ? `relative z-map-float shrink-0 overflow-y-auto overscroll-contain rounded-t-sheet border-t border-edge bg-bg px-3.5 shadow-overlay ${sheetUp ? 'max-h-sheet-up' : 'max-h-sheet-peek'}`
                : `lg:grid lg:grid-cols-12 lg:gap-6 ${city ? 'h-full grid-rows-1' : ''}`
        }`}
      >
        {/* A place with no name to type, for the keys and a screen reader: moving the map with a finger is the shortcut. */}
        {overMap && (
          <button ref={pickButtonRef} type="button" onClick={startPicking} className="absolute bottom-full left-3 mb-3 flex min-h-tap items-center gap-1.5 map-glass px-3 text-label font-semibold text-ink shadow-raised">
            <MapPin className="h-4 w-4 shrink-0 text-accent" aria-hidden="true" />
            {t.planner.pickOnMap}
          </button>
        )}
        {/* Half the screen or nearly all of it: the trip's steps read whole, the map back with the same tap. */}
        {answerOverMap && planResult && (
          <button type="button" onClick={() => setSheetUp((up) => !up)} aria-expanded={sheetUp} className="flex min-h-tap w-full items-center justify-center gap-1.5 text-label font-semibold text-ink-2">
            {sheetUp ? <ChevronDown className="h-4 w-4 shrink-0" aria-hidden="true" /> : <ChevronUp className="h-4 w-4 shrink-0" aria-hidden="true" />}
            {sheetUp ? t.planner.sheetDown : t.planner.stepByStepTitle}
          </button>
        )}
        <div
          ref={formRef}
          onPointerDown={touch}
          onFocus={touch}
          className={`space-y-4 transition-none ${overMap ? 'relative rounded-t-sheet border-t border-edge bg-bg px-3.5 pb-3 pt-3 shadow-overlay' : 'lg:col-span-5 lg:sticky lg:top-4 lg:self-start'}`}
        >
          {/* What you asked for, in one line, over the answer, and the way to the fields. The question
              answered, not the fields: read from them, it changed with every letter typed into a
              new origin. Over the fields it said «Volver ao resultado», which «Calcular ruta» and
              back already do, and took a row of the sheet for it. */}
          {asked && lastTrip.current && !formOpen && (
            <button
              ref={askedRowRef}
              type="button"
              onClick={() =>
                startTransition(() => {
                  setFolding(true);
                  onEditTrip();
                })
              }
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
              <span className="link-text shrink-0">{t.planner.editTrip}</span>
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
            {overMap && (
              <div className="flex items-start gap-1.5">
                {/* When, first in the row it opens: «Ahora», small and grey at the end of the origin's, read as part of the place.
                    Open, the row says the time chosen, and the button only closes it. */}
                <button
                  id="btn-plan-when"
                  type="button"
                  aria-expanded={timeOpen}
                  aria-controls={timeOpen ? 'plan-when' : undefined}
                  onClick={() => {
                    const open = !timeOpen;
                    flushSync(() => setTimeOpen(open));
                    // The focus goes to the choice made.
                    if (open) document.querySelector<HTMLElement>('#plan-when [aria-pressed="true"]')?.focus();
                  }}
                  className="flex min-h-tap max-w-1/2 shrink-0 items-center gap-1.5 rounded-control border border-edge bg-surface px-2.5 text-left text-label font-semibold text-ink"
                >
                  <Clock className="h-4 w-4 shrink-0 text-accent" aria-hidden="true" />
                  <span className="sr-only">{t.planner.whenLabel}</span>
                  <span className={timeOpen ? 'sr-only' : undefined}>
                    {t.planner.timeModes[timeMode]} {timeMode !== 'now' && <span className="tnum">{timeValue}</span>}
                  </span>
                  {timeOpen ? <ChevronUp className="h-3.5 w-3.5 shrink-0 text-ink-3" aria-hidden="true" /> : <ChevronDown className="h-3.5 w-3.5 shrink-0 text-ink-3" aria-hidden="true" />}
                </button>
                <div className="min-w-0 flex-1">{timeOpen ? whenRail : quickDestinations}</div>
              </div>
            )}
            <div className="relative">
              <div className="relative rounded-card border border-edge bg-surface">
                {/* Over the map the rows rise from the field, the best next to it, as the app's search does: the keyboard is below. */}
                <PlaceField
                  key={`origin-${swaps}`}
                  id="input-origin-query"
                  {...fieldFor('origin', originQuery)}
                  display={tokenLabel(originQuery)}
                  placeholder={t.planner.placeholderOrig}
                  label={t.planner.origin}
                  trailing={{ kind: 'gps', locating: isLocating, onClick: () => useGps() }}
                  above={overMap}
                />
                {/* How many rows opened, for the ear; one line for both fields so the count is announced when it changes. */}
                <span role="status" className="sr-only">
                  {activeInput && suggestions.length > 0 ? t.planner.suggestionsCount(suggestions.length) : ''}
                </span>
                <div className="mx-3.5 border-t border-line" aria-hidden="true" />
                <PlaceField
                  key={`dest-${swaps}`}
                  id="input-dest-query"
                  {...fieldFor('dest', destQuery)}
                  // A swap carries the GPS origin over here, and it read "my_location".
                  display={tokenLabel(destQuery)}
                  placeholder={overMap ? t.planner.whereTo : t.planner.placeholderDest}
                  label={t.planner.destination}
                  trailing={destQuery ? { kind: 'clear', onClick: () => setDestQuery('') } : null}
                  above={overMap}
                />
                {/* One swap for both rows, on the edge where a thumb already is. */}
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
              </div>

              {gpsRefused && (
                <p role="alert" className="field-error mt-2">
                  {t.map.locationDenied}
                </p>
              )}

              {/* When, from lg up, always open under the fields; over the map, in the row above them. */}
              {!overMap && <div className="mt-3">{whenChoice}</div>}

              {/* Over the map once there is somewhere to go (a place sent from the search, the last trip): one tap to the answer. */}
              {(!overMap || destQuery.trim()) && (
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

              {!overMap && (
                <>
                  {/* A place with no name to type: the map, a pin in its middle, and the point under it. */}
                  <button ref={pickButtonRef} type="button" onClick={startPicking} className="link mt-2 gap-2 text-body">
                    <MapPin className="h-4.5 w-4.5 shrink-0" aria-hidden="true" />
                    {t.planner.pickOnMap}
                  </button>
                </>
              )}
            </div>

            {/* Your own trips first, then everybody's. Folded with the form, and back when the form is.
                Not drawn over the map with no trips kept: hidden, it still left the block above its
                gap, 12 px of nothing at the foot of the low sheet. */}
            {!(overMap && !recentRoutes.length && !cleared.length) && (
            <div className={`space-y-4 border-t border-line ${overMap ? 'mt-3 pt-1' : 'mt-5 pt-4'} ${folded ? 'hidden lg:block' : ''}`}>
              {(recentRoutes.length > 0 || cleared.length > 0) && (
                <div>
                  <div className={`flex items-center justify-between gap-3 ${overMap ? '' : 'mb-2'}`}>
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
                    {/* Two over the map, the rest a tap away: four kept trips left the map 240 px of an 812 px phone. */}
                    {(overMap && !allRecent ? recentRoutes.slice(0, RECENT_OVER_MAP) : recentRoutes).map((route, idx) => (
                      <button
                        key={`${route.from}>${route.to}`}
                        type="button"
                        onClick={() => {
                          // Filled in, with «Calcular ruta» in sight; asked only on it, as everywhere here.
                          setOriginQuery(route.from);
                          setDestQuery(route.to);
                        }}
                        className={`flex min-h-tap w-full items-center gap-2 text-left ${overMap ? '' : 'py-1.5'} ${idx > 0 ? 'border-t border-t-line' : ''}`}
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
                    {overMap && recentRoutes.length > RECENT_OVER_MAP && (
                      <button type="button" onClick={() => setAllRecent(!allRecent)} aria-expanded={allRecent} className="flex min-h-tap w-full items-center justify-center gap-1.5 border-t border-t-line text-label font-semibold text-ink-3">
                        {allRecent ? t.planner.fewerOptions : t.planner.moreRecent(recentRoutes.length - RECENT_OVER_MAP)}
                        <ChevronDown className="disclosure-chevron h-3.5 w-3.5 shrink-0 stroke-bold" aria-hidden="true" />
                      </button>
                    )}
                  </div>
                </div>
              )}
              {!overMap && quickDestinations}
            </div>
            )}
          </div>
            </div>
          </div>
        </div>

        <div ref={answerRef} tabIndex={-1} className={`anim-rise space-y-4 lg:animate-none lg:col-span-7 lg:block ${folded ? '' : 'hidden'} ${city ? 'min-h-map-tablet-min' : ''}`}>
          {/* The time asked for, moved from the answer, which changes with it: before, it was back
              to the form, another time and «Calcular ruta» again. Over a trip found or none. */}
          {planOptions !== null && askedTrip && askedTrip.mode !== 'now' && (
            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
              <span aria-live="polite" className="flex flex-wrap items-baseline gap-x-2 text-label font-semibold text-ink-2">
                <Clock className="h-3.5 w-3.5 shrink-0 self-center text-accent" aria-hidden="true" />
                {askedTrip.mode === 'arrive' ? t.planner.arriveByLabel : t.planner.departAtLabel}
                <span className="tnum text-body text-ink">{askedTrip.at}</span>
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
                  <button key={minutes} type="button" onClick={() => shiftTime(askedTrip, minutes)} className="btn btn-secondary btn-dense">
                    {minutes < 0 ? '−' : '+'}
                    {Math.abs(minutes)} {t.common.min}
                  </button>
                ))}
              </span>
            </div>
          )}
          {/* Beside the form from lg up: Lugo and its stops, until something has been asked. */}
          {city ? (
            <div {...pickDialog} className="flex h-full flex-col overflow-hidden rounded-card border border-edge bg-surface shadow-raised">
              <div className="relative min-h-0 flex-1">{cityMap}</div>
              {pointPanel}
              {stopPanel}
            </div>
          ) : planOptions === null ? (
            (calculating || answerShown) && <div className="card h-map-card animate-waiting" aria-busy="true" />
          ) : planResult && shown ? (
            /* The column owns the rhythm; the blocks say nothing about spacing. */
            <div className={wide ? 'card space-y-4 py-4 px-cap-4 sm:p-6' : 'space-y-4'}>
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

              {wide && canStart && boardingSoon && startTripButton(true)}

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

              {wide && canStart && !boardingSoon && startTripButton(false)}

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

              {/* Reading a list of streets is much harder than seeing the shape of the trip. Below lg the map is the screen behind this sheet. */}
              {wide && (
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
                    {mapSeen || touched ? <RouteMap fallback={<div className="map-placeholder h-map-card animate-waiting sm:h-map-card-sm" />} plan={planResult} origin={endpoints.origin} destination={endpoints.destination} walkPaths={walkPaths} onSelectStop={onSelectStop} className="w-full h-map-card sm:h-map-card-sm rounded-card overflow-hidden border border-edge z-0" /> : <div className="map-placeholder h-map-card sm:h-map-card-sm" />}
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
              )}

              <div ref={stepsRef} className="scroll-mt-3">
                <SectionLabel className="mb-2">{t.planner.stepByStepTitle}</SectionLabel>
                <Itinerary segments={measuredSteps(planResult, endpoints, walkPaths)} onSelectStop={onSelectStop} onSelectLine={onSelectLine} />
              </div>

              {/* The question as a link, after the trip it answers: whoever opens it gets it asked again from their own clock. */}
              {/* Below lg a small link, or the icon beside «Vou nesta»: a button the width of the sheet weighed more than the trip. */}
              {(wide || !canStart) && sharedSearch && lastTrip.current && (
                <div className="space-y-2">
                  <button type="button" onClick={shareTrip} className={wide ? 'btn btn-secondary w-full' : 'link min-h-tap gap-1.5 text-label'}>
                    {shareIcon}
                    {shareWords}
                  </button>
                  {shareStatus}
                  {shareFailed}
                </div>
              )}

              <Notice warn icon={AlertCircle}>
                {t.planner.transferFreeNotice}
              </Notice>

            </div>
          ) : (
            <EmptyState icon={AlertCircle}>
              <p className="text-body text-ink-2">{askedTrip?.mode === 'arrive' ? t.planner.noArriveOption : t.planner.noRouteFound}</p>
            </EmptyState>
          )}
        </div>
      </div>

      {/* Below lg, what is done with the answer, under the sheet and the thumb however far it is read. Sticky
          inside the sheet it lay over the rows it scrolled past: the focus went behind it (2.4.11). */}
      {answerOverMap && canStart && (
        <div className="relative z-map-float shrink-0 space-y-2 border-t border-line bg-bg px-3.5 py-2">
          {shareFailed}
          <div className="flex gap-2">
            <div className="min-w-0 flex-1">{startTripButton(boardingSoon)}</div>
            {sharedSearch && lastTrip.current && (
              <button type="button" onClick={shareTrip} aria-label={shareWords} title={shareWords} className="btn btn-secondary btn-lg shrink-0 px-3.5">
                {shareIcon}
              </button>
            )}
          </div>
          {shareStatus}
        </div>
      )}

      {!city && pointPanel}
      {!city && stopPanel}
    </div>
  );
}

