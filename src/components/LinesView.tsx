import { useDeferredValue, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { Bus, Calendar, Check, ChevronDown, ChevronRight, Clock, Ellipsis, Funnel, MapPin, Route, Search, Share2, Star, TriangleAlert, X } from 'lucide-react';
import { useLang, useT } from '../i18n';
import { BusLine, BusStop, DayKind, ServiceAlert } from '../types';
import { lineZones, mainZones } from '../utils/places';
import { HULA_PLACE } from '../utils/networkFacts';
import { NOTICE_LANG, namesLine } from '../utils/operatorNotices';
import { atStop, changesNow, runsUntil, type NoticeChanges } from '../utils/noticeChanges';
import { BUS_LINES, BUS_STOPS, linesByNumber, poleCode, stopById } from '../data/transitData';
import { busStopsInOrder, getScheduledBuses } from '../utils/vehicles';
import { boardsAt, directionBoardingAt, networkAtRest, reaches } from '../utils/arrivals';
import { ALL_LINES, NEAR_LINE_RADIUS_M, filterLines, isFiltered, lineFacts, type LineFilter } from '../utils/lineFilters';
import { EmptyState } from './ui/EmptyState';
import { SectionLabel } from './ui/SectionLabel';
import { buildRuns, callsAt, dayKind, formatMinutes, isHoliday, minutesNow, nextRunAt, scheduledDuration, type ScheduledRun } from '../utils/schedule';
import { dayWord, daysLabel, directionLabel, frequencyLabel } from '../utils/serviceLabels';
import { MAX_QUERY_LENGTH, matchesQuery } from '../utils/searchUtils';
import { BackButton, ChoiceChip, IconButton, Notice, NoticeDisclosure, SaveStar, Segmented, asTyped } from './ui/controls';
import { Pane } from './ui/Pane';
import { Dock, DockButton } from './ui/Dock';
import { Sheet, SheetItem } from './ui/Sheet';
import { SectionTitle } from './ui/SectionTitle';
import { Approx } from './ui/Provenance';
import { NotHere } from './ui/NoticeHere';
import { LineBadge, lineTint } from './ui/LineBadge';
import { useClock } from '../hooks/useClock';
import { useWide } from '../hooks/useWide';
import { useShareLink } from '../hooks/useShareLink';
import { lineHref, lineLink } from '../hooks/useTabRoute';
import { HULA, type Tab } from '../routes';
import { HospitalView } from './HospitalView';

/** The categories the dataset actually uses, in the order the lines declare them. */
const CATEGORIES = [...new Set(BUS_LINES.map((l) => l.category))];
const WHENS = ['all', 'today', 'now'] as const;
/** A line's page on a phone, one at a time: in one column its first stop was at 1,140 to 1,560 px, two screens down. */
const VIEWS = ['stops', 'departures', 'info'] as const;
/** How often the drawn positions are recomputed. They come from the timetable, not GPS. */
const TICK_MS = 3000;

interface LinesViewProps {
  selectedLine: BusLine | null;
  /** A line's page is the screen, rather than the list: below lg the two take turns. */
  lineOpen: boolean;
  /** The stop the page was opened from (a board, a stop on the map, a saved line, a leg of a trip): marked in the route, on the way that boards there. */
  fromStopId?: string;
  onOpenLine: (line: BusLine) => void;
  /** The page open is the hospital's, not a line's. */
  hospitalOpen: boolean;
  onOpenHospital: () => void;
  /** A place as Ruta's destination. */
  onPlanTo: (query: string) => void;
  /** Back to the list from a line's page. */
  onBack: () => void;
  /** Where the line's page was opened from, when that is where back goes (useTabRoute's `from`). */
  backTo?: Tab;
  onSelectStop: (stop: BusStop) => void;
  onViewLineOnMap: (line: BusLine) => void;
  favoriteLineIds?: string[];
  onToggleFavoriteLine?: (lineId: string) => void;
  /** The operator's notices written out line by line, fresh ones only; this line's parts show under its facts. */
  notices?: ServiceAlert[];
  /** What those notices change, read out of their words: this line's part shows when it holds today. */
  changes?: NoticeChanges | null;
  onOpenAlerts?: () => void;
  /** False while another tab is on screen: the lines stay mounted, and their clock stops. */
  visible?: boolean;
  /** The star in the phone's lines field, as in the search it stands in for. */
  onOpenFavorites: () => void;
  savedCount: number;
  /** The night banner is on screen above: it already says when the first bus goes. */
  nightBannerShown?: boolean;
}

/** One fact about the line: an icon, a label and the value. */
function Fact({ icon: Icon, label, children, title }: { icon: typeof Clock; label: string; children: ReactNode; title?: string }) {
  return (
    <div title={title}>
      <div className="flex items-center gap-1.5 text-label font-bold text-ink-3">
        <Icon className="w-3.5 h-3.5 text-accent" />
        <span>{label}</span>
      </div>
      <div className="font-bold text-body text-ink font-mono">{children}</div>
    </div>
  );
}

/**
 * A filter that is on or off, in the sheet: the whole row is the target, its box drawn like a chip
 * that is pressed, and the line under it says what it keeps. A checkbox was a 20 px target.
 */
function FilterSwitch({ on, onToggle, label, warn = false, children }: { on: boolean; onToggle: () => void; label: string; warn?: boolean; children: ReactNode }) {
  return (
    <button type="button" role="switch" aria-checked={on} onClick={onToggle} className="flex min-h-tap w-full items-center gap-3 py-1 text-left">
      <span className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-tag border ${on ? 'border-ink bg-ink text-bg' : 'border-edge'}`} aria-hidden="true">
        {on && <Check className="h-3.5 w-3.5" />}
      </span>
      <span className="text-body font-semibold text-ink">
        {label}
        <span className={`block text-label font-normal ${warn ? 'text-warn-ink' : 'text-ink-3'}`}>{children}</span>
      </span>
    </button>
  );
}

/**
 * How many buses the timetable puts on the line now. In the list's dense row the number alone,
 * the sentence said to a screen reader, and it never shrinks; on the line's page the sentence,
 * among the header's tags.
 */
function RunningBuses({ count, compact = false }: { count: number; compact?: boolean }) {
  const t = useT();
  return (
    <span title={t.lines.enRouteHint} className={`flex items-center bg-surface text-ink-2 ${compact ? 'shrink-0 gap-0.5 rounded-tag border border-edge px-1.5 text-label font-bold' : 'tag gap-1'}`}>
      <Bus className={`${compact ? 'h-2.5 w-2.5' : 'h-3 w-3'} text-ink-3`} aria-hidden="true" />
      {compact ? (
        <>
          <span aria-hidden="true">{count}</span>
          <span className="sr-only">{t.lines.enRoute(count)}</span>
        </>
      ) : (
        t.lines.enRoute(count)
      )}
    </span>
  );
}

export function LinesView({ selectedLine, lineOpen, hospitalOpen, onOpenHospital, onPlanTo, fromStopId, onOpenLine, onBack, backTo, onSelectStop, onViewLineOnMap, favoriteLineIds = [], onToggleFavoriteLine, notices = [], changes = null, onOpenAlerts, visible = true, onOpenFavorites, savedCount, nightBannerShown = false }: LinesViewProps) {
  const t = useT();
  const lang = useLang();
  const [filter, setFilter] = useState<LineFilter>(ALL_LINES);
  const [searchQuery, setSearchQuery] = useState('');
  /** Where the phone said it was, for «near me»: asked in the tap that turns it on, and kept on the device. */
  const [here, setHere] = useState<{ lat: number; lng: number } | null>(null);
  const [locating, setLocating] = useState(false);
  const [nearError, setNearError] = useState<string | null>(null);
  const nearReq = useRef(0);
  const setNear = (on: boolean) => {
    setNearError(null);
    if (!on) {
      nearReq.current += 1;
      setLocating(false);
      return setFilter((f) => ({ ...f, near: false }));
    }
    if (!navigator.geolocation) return setNearError(t.stopHome.unavailable);
    const req = ++nearReq.current;
    setFilter((f) => ({ ...f, near: true }));
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        if (nearReq.current !== req) return;
        setHere({ lat: pos.coords.latitude, lng: pos.coords.longitude });
        setLocating(false);
      },
      () => {
        if (nearReq.current !== req) return;
        // No guessed place in its stead: distances the phone never measured would be worse than none.
        setFilter((f) => ({ ...f, near: false }));
        setNearError(t.stopHome.denied);
        setLocating(false);
      },
      { timeout: 8000 },
    );
  };
  /** The phone's sheets, from the row above the tabs: the kind of line shown, and a line's actions. */
  const [filterOpen, setFilterOpen] = useState(false);
  const [actionsOpen, setActionsOpen] = useState(false);
  const categoryLabel = (category: string) => t.lines.categories[category as keyof typeof t.lines.categories] || category;
  /** "Which run is on the road now" is a function of the time, so it follows the clock. */
  const now = useClock(visible ? TICK_MS : null);
  const buses = useMemo(() => getScheduledBuses(now), [now]);

  const currentLine = selectedLine || BUS_LINES[0];
  // Each line opens on its first direction, or, opened from a stop, on the first that boards there;
  // a direction chosen holds while that line is open from that place. Worked out in the render: set
  // by an effect, the other way's stops would be painted first and swapped a frame later.
  const opening = `${currentLine.id}|${fromStopId ?? ''}`;
  const [chosenDirection, setChosenDirection] = useState<{ opening: string; index: number } | null>(null);
  const directionIndex = chosenDirection?.opening === opening ? chosenDirection.index : fromStopId ? directionBoardingAt(currentLine, fromStopId) : 0;
  const setDirectionIndex = (index: number) => setChosenDirection({ opening, index });
  const wide = useWide();
  /** Below lg, which part of the line is on show; like the direction, it holds while that line is open. */
  const [chosenView, setChosenView] = useState<{ opening: string; view: (typeof VIEWS)[number] } | null>(null);
  const view = chosenView?.opening === opening ? chosenView.view : 'stops';
  const setView = (next: (typeof VIEWS)[number]) => setChosenView({ opening, view: next });
  // Hidden, not left out: a search engine reads the page as a phone draws it.
  const inView = (part: (typeof VIEWS)[number]) => (view === part ? '' : 'max-lg:hidden');

  const deferredQuery = useDeferredValue(searchQuery.trim());
  const searched = useMemo(
    () =>
      BUS_LINES.filter(
        // A neighbourhood finds the lines with a stop in it: "Fingoi" names none of the lines that serve it.
        (line) =>
          !deferredQuery ||
          matchesQuery(line.number, deferredQuery) ||
          matchesQuery(line.name, deferredQuery) ||
          matchesQuery(line.description, deferredQuery) ||
          lineZones(line).some(({ zone }) => matchesQuery(zone, deferredQuery)),
      ),
    [deferredQuery],
  );
  // Once a minute, or when the set of running lines changes (a run ending mid-minute), so «Agora» matches RunningBuses.
  const minute = Math.floor(now.getTime() / 60000);
  const runningKey = useMemo(() => [...new Set(buses.map((b) => b.lineId))].sort().join(','), [buses]);
  const facts = useMemo(() => lineFacts(BUS_LINES, now, notices, changes, here, buses), [minute, runningKey, notices, changes, here]);
  const visibleLines = useMemo(() => filterLines(searched, filter, facts), [searched, filter, facts]);
  /** How many lines a choice would leave, with the rest as chosen: the number beside it. */
  const countWith = (patch: Partial<LineFilter>) => filterLines(searched, { ...filter, near: filter.near && !!here, ...patch }, facts).length;
  const filterParts = [
    filter.when !== 'all' && t.lines.when[filter.when],
    filter.category !== 'all' && categoryLabel(filter.category),
    filter.near && t.lines.near,
    filter.notices && t.lines.withNotices,
  ].filter((part): part is string => !!part);
  const noticeLines = linesByNumber(BUS_LINES.filter((line) => facts.notices.has(line.id)).map((line) => line.id)).map((line) => line.number);
  /** One run of text, so the count is a word of the choice's name, «Hoy 16», not «Hoy16». */
  const whenWords = (when: LineFilter['when']) => (
    <span>
      {t.lines.when[when]} <span className="tnum font-normal">{countWith({ when })}</span>
    </span>
  );
  const kindWords = (category: string) => (
    <span>
      {categoryLabel(category)} <span className="tnum font-normal">{countWith({ category })}</span>
    </span>
  );
  const whenChips = WHENS.map((when) => (
    <ChoiceChip key={when} on={filter.when === when} onClick={() => setFilter({ ...filter, when })}>
      {whenWords(when)}
    </ChoiceChip>
  ));
  const kindChips = ['all', ...CATEGORIES].map((category) => (
    <ChoiceChip key={category} on={filter.category === category} onClick={() => setFilter({ ...filter, category })}>
      {kindWords(category)}
    </ChoiceChip>
  ));

  // The selector can point past the end after a line with fewer directions is chosen.
  const directionIdx = currentLine.directions[directionIndex] ? directionIndex : 0;
  const direction = currentLine.directions[directionIdx];
  // Today's day from the clock, so it turns at midnight: read once, a screen left open on a
  // Friday night kept the weekday timetable into Saturday until the line was changed.
  const today = dayKind(now);
  /** The timetable's day: today's, unless the reader asks about another (on a Friday night, Monday). */
  const [pickedDay, setPickedDay] = useState<DayKind | null>(null);
  const day = pickedDay ?? today;
  const isToday = day === today;
  const runsToday = useMemo(() => buildRuns(currentLine, directionIdx, BUS_STOPS, today), [currentLine, directionIdx, today]);
  const dayWindows = useMemo(
    () =>
      (['laborable', 'sabado', 'domingo'] as const).map((kind) => {
        const dayRuns = buildRuns(currentLine, directionIdx, BUS_STOPS, kind);
        if (!dayRuns.length) return { kind, first: null, last: null, firstDerived: false, lastDerived: false };
        const firstRun = dayRuns[0];
        const lastRun = dayRuns[dayRuns.length - 1];
        return {
          kind,
          first: formatMinutes(firstRun.minutesByStopIndex[firstRun.from]),
          last: formatMinutes(lastRun.minutesByStopIndex[lastRun.from]),
          firstDerived: !firstRun.publishedStopIndices.includes(firstRun.from),
          lastDerived: !lastRun.publishedStopIndices.includes(lastRun.from),
        };
      }),
    [currentLine, directionIdx],
  );
  // Opened from a stop on this way, the timetable is read at that stop, and opens on the next bus
  // to reach it: from the terminus's times, a reader halfway along had to add the ride up. Not at
  // the first, which is the terminus's own times, nor where every bus ends.
  const fromIndex = fromStopId ? direction.stops.indexOf(fromStopId) : -1;
  const yourStopIndex = fromIndex > 0 && boardsAt(currentLine, directionIdx, fromIndex) ? fromIndex : null;
  /** Where a run's time is read: at that stop, or where it sets off, which for the day's first may be halfway along. */
  const timedAt = (run: ScheduledRun) => yourStopIndex ?? run.from;
  const runs = useMemo(
    // From a stop, those that can be boarded there: some start past it, end before it or leave it out.
    () => (isToday ? runsToday : buildRuns(currentLine, directionIdx, BUS_STOPS, day)).filter((r) => yourStopIndex === null || (reaches(r, yourStopIndex) && r.to > yourStopIndex)),
    [isToday, runsToday, currentLine, directionIdx, day, yourStopIndex],
  );

  /** Set when the reader steps through the timetable by hand; null means "follow the clock". */
  const [pickedRunIndex, setPickedRunIndex] = useState<number | null>(null);
  /** Which of the buses on the road "go to the bus" goes to next, counted round. */
  const [busTurn, setBusTurn] = useState(0);
  const currentRunIndex = useMemo(() => {
    // Another day has no "now": it opens on its first run.
    if (!isToday) return 0;
    const now = minutesNow();
    const running = runs.findIndex((r) => r.minutesByStopIndex[r.from] <= now && r.minutesByStopIndex[r.to] >= now);
    if (running >= 0) return running;
    // Nothing on the road: the next one out, or the last of the day once it is over.
    const next = runs.findIndex((r) => r.minutesByStopIndex[r.from] >= now);
    return next >= 0 ? next : Math.max(0, runs.length - 1);
  }, [runs, now, isToday]);
  /** The run "agora" goes back to: from a stop, the next one to reach it. */
  const nowRunIndex = yourStopIndex !== null && isToday ? nextRunAt(runs, yourStopIndex, minutesNow()) : currentRunIndex;
  const runIndex = Math.min(pickedRunIndex ?? nowRunIndex, Math.max(0, runs.length - 1));
  const shownRun = runs[runIndex];
  // A hand-picked run, and the bus last gone to, belong to the line, direction, day and stop they were picked in.
  useEffect(() => {
    setPickedRunIndex(null);
    setBusTurn(0);
  }, [currentLine.id, direction.id, day, fromStopId]);

  const busesOn = (way: (typeof currentLine.directions)[number]) => buses.filter((b) => b.lineId === currentLine.id && (b.direction === way.id || currentLine.directions.length === 1));
  const busesThisWay = busesOn(direction);
  // Both ways', as the list's row counts them: this way's alone said «1» over a selector with a bus on each.
  const busesOnLine = buses.filter((b) => b.lineId === currentLine.id).length;
  // The rows the list marks "the bus would be arriving here", in the order the button visits them.
  const busStopsOn = (way: typeof direction, from: number) => (isToday ? busStopsInOrder(way.stops, new Set(busesOn(way).map((b) => b.nextStopId)), from) : []);
  // This way's, or, with none on it, the other's: the button was there only for who had picked the way the bus was going.
  const busWay = busesThisWay.length ? directionIdx : Math.max(0, currentLine.directions.findIndex((way) => busesOn(way).length > 0));
  const busStops = busStopsOn(currentLine.directions[busWay], busWay === directionIdx ? fromIndex : -1);
  const busNumber = busStops.length ? (busTurn % busStops.length) + 1 : 0;
  // To the row, and the focus with it: a screen reader hears the stop and that the bus is there by the timetable.
  const goToBus = () => {
    // The other way's rows have to be there to go to one.
    if (busWay !== directionIdx) flushSync(() => setDirectionIndex(busWay));
    const row = document.getElementById(`line-stop-${busStops[busNumber - 1]}`);
    if (!row) return;
    row.focus({ preventScroll: true });
    row.scrollIntoView({ block: 'center', behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    setBusTurn(busNumber);
  };
  /**
   * Whether a run's time at a stop is the operator's own or worked out. The board has always
   * said so on every row; this screen said it only for times still to come, so 1,077 of the
   * 1,585 departures of a day type -- the 10 lines that print a first, a last and a frequency,
   * and the directions whose first stop is not a timing point -- were drawn as if printed.
   */
  const derived = (run: ScheduledRun | undefined, stopIndex: number) => !!run && !run.publishedStopIndices.includes(stopIndex);
  /** Where most of the day's runs start or end: a way that a few go further along is as long as theirs, and most would be «part of the way». */
  const usually = (at: (r: ScheduledRun) => number, whole: number) => {
    const times = (stop: number) => runs.filter((r) => at(r) === stop).length;
    return runs.map(at).reduce((best, stop) => (times(stop) > times(best) ? stop : best), whole);
  };
  const usualStart = usually((r) => r.from, 0);
  const usualEnd = usually((r) => r.to, direction.stops.length - 1);
  const departures = runs.map((r) => ({ time: formatMinutes(r.minutesByStopIndex[timedAt(r)]), derived: derived(r, timedAt(r)), part: r.to !== usualEnd || (yourStopIndex === null && r.from !== usualStart) }));
  /** The runs that start or end elsewhere than most, by where. */
  const partWay = (at: (r: ScheduledRun) => number, whole: number, say: (at: number) => (stop: string, times: string) => string) => {
    const byStop = new Map<number, string[]>();
    runs.forEach((r, i) => at(r) !== whole && byStop.set(at(r), [...(byStop.get(at(r)) ?? []), departures[i].time]));
    return [...byStop].map(([i, times]) => say(i)(stopById(direction.stops[i])?.name ?? '', times.join(', ')));
  };
  const partRuns = [...(yourStopIndex === null ? partWay((r) => r.from, usualStart, () => t.lines.startsAt) : []), ...partWay((r) => r.to, usualEnd, (end) => (end > usualEnd ? t.lines.goesOnTo : t.lines.endsAt))];
  const yourStop = yourStopIndex !== null ? stopById(direction.stops[yourStopIndex]) : undefined;
  // The notice is about these days, so it marks today's timetable only.
  const skipsYourStop = !!yourStop && isToday && atStop(changes, yourStop, now).skips(currentLine.number);
  const isSaved = favoriteLineIds.includes(currentLine.id);
  // The page read `?linea=` from a link and had no way to make one. Now its own address: by the
  // number, the 11's three variants all opened the plain 11.
  const link = useShareLink();
  const shareLine = () => link.share(`${window.location.origin}${lineHref(currentLine.id, lang)}`, t.lines.lineLabel(currentLine.number));
  const duration = scheduledDuration(currentLine, directionIdx, BUS_STOPS);
  /** A departure's run is read stop by stop: on a phone that is the other view, and the focus goes to its tab, not to a hidden chip. */
  const showRun = (index: number) => {
    if (wide) return setPickedRunIndex(index);
    flushSync(() => {
      setPickedRunIndex(index);
      setView('stops');
    });
    document.querySelector<HTMLElement>('#line-views [aria-pressed="true"]')?.focus();
  };
  /** And back, from the run shown to the day's departures, at its own chip. */
  const showDepartures = () => {
    flushSync(() => setView('departures'));
    document.querySelector<HTMLElement>('#line-departures [aria-pressed="true"]')?.focus();
  };
  const wayChoice = currentLine.directions.length > 1 && (
    <Segmented
      stack
      options={currentLine.directions.map((dir, idx) => {
        // The ways with a bus on the road now, seen before choosing one. In the button's own ink: the blue does not read on the pressed one.
        const running = isToday ? busesOn(dir).length : 0;
        return {
          id: String(idx),
          title: running ? `${t.lines.enRoute(running)}. ${t.lines.enRouteHint}` : undefined,
          label: (
            <>
              {running > 0 && <Bus className="mr-1.5 inline h-3.5 w-3.5 align-[-0.125em]" aria-hidden="true" />}
              {directionLabel(dir, lang)}
              {running > 0 && <span className="sr-only">, {t.lines.enRoute(running)}</span>}
            </>
          ),
        };
      })}
      value={String(directionIndex)}
      onChange={(idx) => setDirectionIndex(Number(idx))}
    />
  );
  /** The run on show. On a phone it opens the departures, and the chevron says it can be pressed; on a computer they are beside it. */
  const shownTimes = shownRun && (
    <>
      <span className="caps-label block text-accent">{t.lines.showingRun}</span>
      <span className="block text-body font-black text-accent font-mono">
        {/* From the stop the timetable is read at, as the chip that picked it says. */}
        <Approx on={derived(shownRun, timedAt(shownRun))} inherit />
        {formatMinutes(shownRun.minutesByStopIndex[timedAt(shownRun)])}
        <span className="text-accent font-bold text-label ml-1.5" title={derived(shownRun, shownRun.to) ? t.lines.estimatedHint : undefined}>
          &rarr; <Approx on={derived(shownRun, shownRun.to)} inherit />
          {formatMinutes(shownRun.minutesByStopIndex[shownRun.to])}
        </span>
        {!wide && <ChevronDown className="ml-1 inline h-3 w-3 align-[-0.125em]" aria-hidden="true" />}
      </span>
    </>
  );
  const factPanels = (
    <>
      {/* Six facts about one line; the last three belong to the direction and change with the selector. */}
      {/* Columns of at least 6rem, so they follow the text: two on a phone at the default size,
          one from 125% up. In two fixed columns at 200% the frequency's label ran 64 px
          into the next one. */}
      <div className="inset-panel grid grid-cols-facts gap-x-4 gap-y-3 bg-surface/quiet sm:grid-cols-3">
        <Fact icon={Clock} label={t.lines.frequency}>
          <span className="font-sans font-semibold">{frequencyLabel(currentLine, lang)}</span>
        </Fact>
        <Fact icon={Calendar} label={t.lines.days}>
          <span className="font-sans font-semibold">{daysLabel(currentLine, lang)}</span>
        </Fact>
        {/* Today's, read from today's runs of this direction. It printed the line's first and
            last departure of any day: "07:15 - 22:00" for the 7 on a Tuesday, whose first
            bus is 07:30 -- the 07:15 runs at weekends. */}
        <Fact icon={Bus} label={t.lines.serviceHoursToday}>
          {runsToday.length ? (
            <>
              <Approx on={derived(runsToday[0], runsToday[0].from)} />
              {formatMinutes(runsToday[0].minutesByStopIndex[runsToday[0].from])}–<Approx on={derived(runsToday.at(-1), runsToday.at(-1)!.from)} />
              {formatMinutes(runsToday.at(-1)!.minutesByStopIndex[runsToday.at(-1)!.from])}
            </>
          ) : (
            <span className="font-sans font-semibold">{t.lines.notToday}</span>
          )}
        </Fact>
        <Fact icon={Route} label={t.lines.routeLength}>
          {t.lines.kilometres((direction.totalMeters / 1000).toFixed(1))}
        </Fact>
        <Fact icon={MapPin} label={t.lines.routeStops}>
          {direction.stops.length}
        </Fact>
        <Fact icon={Clock} label={t.lines.routeDuration} title={t.lines.routeDurationHint}>
          {duration ? (
            <>
              <Approx on={!duration.published} />
              {duration.minutes} {t.common.min}
            </>
          ) : (
            t.lines.routeDurationUnknown
          )}
        </Fact>
      </div>
      <dl aria-label={t.lines.serviceByDay} className="inset-panel grid grid-cols-facts gap-x-4 gap-y-2 bg-surface/quiet sm:grid-cols-3">
        {dayWindows.map((w) => (
          <div key={w.kind}>
            <dt className="text-label font-bold text-ink-3">{t.lines.dayKinds[w.kind]}</dt>
            <dd className="tnum font-mono text-body font-bold text-ink">
              {w.first && w.last ? (
                <>
                  <Approx on={w.firstDerived} />
                  {w.first}–<Approx on={w.lastDerived} />
                  {w.last}
                </>
              ) : (
                <span className="font-sans font-semibold text-ink-2">{t.lines.noServiceShort}</span>
              )}
            </dd>
          </div>
        ))}
      </dl>
    </>
  );
  const roughPath = direction.geometrySource && direction.geometrySource !== 'osm' && (
    <Notice icon={TriangleAlert}>
      <span className="font-semibold text-ink">{t.lines.approximatePathTitle}.</span> {t.lines.approximatePath}
    </Notice>
  );

  return (
    <div className="page page-gutter h-full py-4 lg:pb-0">
      <div className="lg:grid lg:h-full lg:grid-cols-12 lg:gap-6">
        <Pane side="list" shown={!lineOpen} className="space-y-4 lg:pb-4">
          <div className="card space-y-4 py-4 px-cap-4 lg:p-5">
            <div>
              <SectionTitle icon={Route} small subtitle={t.lines.subtitle}>
                {t.lines.title}
              </SectionTitle>
            </div>

            {/* On a phone the field and the filters are in the row above the tabs, where the thumb is:
                here, under the title, they were the top quarter's eight controls. On a computer, the field
                and three rows as wide as it: when, as one control; the kinds, each pressed on or off, so
                there is one «Todas» and not two; and the two that stand alone. */}
            <div className="space-y-2 max-lg:hidden">
              <input
                id="search-line-input"
                type="text"
                maxLength={MAX_QUERY_LENGTH}
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                {...asTyped}
                enterKeyHint="search"
                onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
                placeholder={t.lines.searchLines}
                aria-label={t.lines.searchLines}
                className="field"
              />
              <Segmented dense label={t.lines.whenTitle} options={WHENS.map((when) => ({ id: when, label: whenWords(when) }))} value={filter.when} onChange={(when) => setFilter({ ...filter, when })} />
              <div role="group" aria-label={t.lines.kindTitle} className="flex flex-wrap gap-1.5">
                {CATEGORIES.map((category) => (
                  <ChoiceChip key={category} dense className="grow" on={filter.category === category} onClick={() => setFilter({ ...filter, category: filter.category === category ? 'all' : category })}>
                    {kindWords(category)}
                  </ChoiceChip>
                ))}
              </div>
              <div className="flex flex-wrap gap-1.5">
                <ChoiceChip dense className="grow" on={filter.near} onClick={() => setNear(!filter.near)}>
                  {t.lines.near}
                </ChoiceChip>
                <ChoiceChip dense className="grow" on={filter.notices} onClick={() => setFilter({ ...filter, notices: !filter.notices })}>
                  <span>
                    {t.lines.withNotices} <span className="tnum font-normal">{countWith({ notices: true })}</span>
                  </span>
                </ChoiceChip>
              </div>
            </div>
            <Dock shown={visible && !lineOpen}>
              <div className="capsule min-w-0 flex-1 gap-2.5 pl-3">
                <Search className="h-4.5 w-4.5 shrink-0 text-ink-3" aria-hidden="true" />
                <input
                  type="text"
                  maxLength={MAX_QUERY_LENGTH}
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  {...asTyped}
                  enterKeyHint="search"
                  onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
                  placeholder={t.lines.searchLines}
                  aria-label={t.lines.searchLines}
                  className="h-full min-w-0 flex-1 bg-transparent text-body text-ink outline-hidden placeholder:text-ink-3"
                />
                {searchQuery.trim().length > 0 ? (
                  <button type="button" onClick={() => setSearchQuery('')} className="flex h-tap-bar w-tap-bar shrink-0 items-center justify-center text-ink-3" aria-label={t.search.clear}>
                    <X className="h-4.5 w-4.5" aria-hidden="true" />
                  </button>
                ) : (
                  <button onClick={onOpenFavorites} className="flex h-tap-bar w-tap-bar shrink-0 items-center justify-center border-l border-line text-ink-2" aria-label={t.favourites.title} title={t.favourites.title}>
                    <Star className={`h-4.5 w-4.5 stroke-filled ${savedCount > 0 ? 'text-warn-ink' : ''}`} fill={savedCount > 0 ? 'currentColor' : 'none'} aria-hidden="true" />
                  </button>
                )}
              </div>
              {/* One choice fits the button; with two, «Hoy · Hospital HULA» squeezed the field to «Buscar líne»,
                  so two or more say only how many, and its name and the line over the list say which. */}
              <DockButton
                icon={Funnel}
                label={`${t.lines.filter}: ${filterParts.length ? filterParts.join(', ') : categoryLabel('all')}`}
                text={!filterParts.length ? categoryLabel('all') : filterParts.length === 1 ? filterParts[0] : t.lines.filtersCount(filterParts.length)}
                expanded={filterOpen}
                onClick={() => setFilterOpen(true)}
              />
            </Dock>
            {filterOpen && (
              <Sheet modal label={t.lines.filter} title={t.lines.filter} closeLabel={t.menu.close} onClose={() => setFilterOpen(false)}>
                <div className="space-y-3 px-3.5 py-3">
                  <div role="group" aria-label={t.lines.whenTitle}>
                    <SectionLabel quiet className="mb-2">
                      {t.lines.whenTitle}
                    </SectionLabel>
                    <div className="flex flex-wrap gap-2">{whenChips}</div>
                  </div>
                  <div role="group" aria-label={t.lines.kindTitle}>
                    <SectionLabel quiet className="mb-2">
                      {t.lines.kindTitle}
                    </SectionLabel>
                    <div className="flex flex-wrap gap-2">{kindChips}</div>
                  </div>
                  <div className="rule-above">
                    <FilterSwitch on={filter.near} onToggle={() => setNear(!filter.near)} label={t.lines.near} warn={!!nearError}>
                      {locating ? t.planner.locating : (nearError ?? t.lines.nearHint(NEAR_LINE_RADIUS_M))}
                    </FilterSwitch>
                    <p role="status" className="sr-only">
                      {locating ? t.planner.locating : nearError}
                    </p>
                  </div>
                  <FilterSwitch on={filter.notices} onToggle={() => setFilter({ ...filter, notices: !filter.notices })} label={t.lines.withNotices}>
                    {t.lines.withNoticesHint(noticeLines)}
                  </FilterSwitch>
                  <button type="button" className="btn btn-primary btn-lg w-full" onClick={() => setFilterOpen(false)}>
                    {filter.near && !here ? t.planner.locating : t.lines.showLines(visibleLines.length)}
                  </button>
                </div>
              </Sheet>
            )}

            {/* No scroll box of its own: on a phone the page scrolls, on a desktop the column
                does, and a 520 px box inside either was a scroll within a scroll -- and left a
                gap under it on a tablet. */}
            {nearError && !filterOpen && (
              <p role="status" className="text-label text-warn-ink">
                {nearError}
              </p>
            )}
            {isFiltered(filter) && (
              <div className="flex flex-wrap items-center justify-between gap-x-3 lg:-my-2">
                <p className="text-label text-ink-2">
                  <span className="font-bold text-ink">{t.lines.count(visibleLines.length)}</span>
                  {[
                    filter.when === 'now' ? t.lines.nowScope : filter.when === 'today' && t.lines.when.today,
                    filter.category !== 'all' && categoryLabel(filter.category),
                    filter.near && t.lines.nearScope(NEAR_LINE_RADIUS_M),
                    filter.notices && t.lines.withNotices,
                  ]
                    .filter(Boolean)
                    .map((part) => ` · ${part}`)}
                </p>
                <button type="button" className="link" onClick={() => setFilter(ALL_LINES)}>
                  {t.lines.clearFilters}
                </button>
              </div>
            )}
            {!visibleLines.length && isFiltered(filter) && (
              <EmptyState>
                {filter.near && !here ? (
                  <p className="text-body text-ink-2">{t.planner.locating}</p>
                ) : filter.when === 'now' && countWith({ when: 'today' }) > 0 ? (
                  // Nothing on the road for these lines by the timetable: when the first leaves, if the
                  // whole network is resting (unless the night banner above says it already: one
                  // sentence twice on one screen), and a way on to today's, rather than a bare empty list.
                  (() => {
                    const rest = networkAtRest(now);
                    return (
                      <>
                        <p className="text-body font-semibold text-ink">{t.lines.noneNow}</p>
                        {rest.atRest && rest.firstBus && !nightBannerShown && <p className="mt-1 text-label text-ink-2">{t.nightBanner.closed(rest.firstBus, dayWord(lang, rest.daysAhead, now))}</p>}
                        <button type="button" className="btn mt-3 w-full border border-edge" onClick={() => setFilter({ ...filter, when: 'today' })}>
                          {t.lines.seeToday}
                        </button>
                      </>
                    );
                  })()
                ) : (
                  <>
                    <p className="text-body text-ink-2">{filter.near ? t.lines.noneNear(NEAR_LINE_RADIUS_M) : t.lines.noneMatch}</p>
                    <button type="button" className="link" onClick={() => setFilter(ALL_LINES)}>
                      {t.lines.clearFilters}
                    </button>
                  </>
                )}
              </EmptyState>
            )}
            {/* On a computer the link shares its row with how many lines there are: alone, it was a blank band over the list. */}
            <div className="lg:-mb-1 lg:-mt-2 lg:flex lg:flex-wrap lg:items-center lg:justify-between lg:gap-x-3">
              {!isFiltered(filter) && <p className="text-label font-bold text-ink max-lg:hidden">{t.lines.count(visibleLines.length)}</p>}
              <a {...lineLink(HULA, onOpenHospital, lang)} aria-current={hospitalOpen ? 'true' : undefined} className="link">
                {t.hospital.title}
              </a>
            </div>
            <div className="space-y-2">
              {visibleLines.map((line) => {
                const near = filter.near ? facts.near?.get(line.id) : undefined;
                const isCurrent = !hospitalOpen && currentLine.id === line.id;
                const running = buses.filter((b) => b.lineId === line.id).length;
                const parts = line.name.split(' - ');
                return (
                  // A link to the line's own page, which a search engine can follow; a plain click stays in the app.
                  <a
                    key={line.id}
                    id={`line-card-${line.id}`}
                    aria-current={isCurrent ? 'true' : undefined}
                    {...lineLink(line.id, () => onOpenLine(line), lang)}
                    style={lineTint(line.color)}
                    className={`line-row tint tint-strong w-full justify-between cursor-pointer transition-colors text-left ${isCurrent ? 'border-accent shadow-hair' : 'tint-edge'}`}
                  >
                    {/* The name keeps a floor of 6rem and goes under the number when both do not fit:
                        with the type at 200% it was cut to its first letter, "R…". */}
                    <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2.5 gap-y-1.5">
                      <LineBadge number={line.number} color={line.color} size="md" className="shadow-hair" />
                      <div className="min-w-floor-name flex-1">
                        {/* Keep the end of the name, not the beginning: nine distinct openings across twenty-four lines, seventeen distinct endings. */}
                        <div className="font-bold text-body text-ink leading-name flex items-baseline gap-1.5 min-w-0" title={line.name}>
                          {/* Only while the row is a whole screen wide: in the desktop's list column both
                              halves were cut, "Opuesto Pis... – Rúa Mercad...", even at 1920 px. */}
                          <span className="hidden truncate text-ink-2 font-semibold sm:inline lg:hidden">{parts.slice(0, -1).join(' - ')}</span>
                          <span className="hidden shrink-0 sm:inline lg:hidden" aria-hidden="true">
                            –
                          </span>
                          <span className="line-clamp-3 break-words">{parts[parts.length - 1]}</span>
                          {/* The star is the only sign the line is saved, and an icon says nothing to a screen reader. */}
                          {favoriteLineIds.includes(line.id) && (
                            <>
                              <Star className="w-3.5 h-3.5 fill-current text-warn-ink shrink-0 self-center" aria-hidden="true" />
                              <span className="sr-only">{t.lines.savedSr}</span>
                            </>
                          )}
                        </div>
                        {/* Wrapping: at 200% text the frequency and the running-bus badge, both shrink-0, ran 42 px past a 390 px phone and made the page scroll sideways. */}
                        <div className="text-label text-ink-2 mt-0.5 flex min-w-0 flex-wrap items-center gap-2">
                          {near ? (
                            // Near the reader, how far its nearest stop is and which: what the filter was asked for.
                            // One run of text: as three pieces the stop went under, leaving the bullet hanging.
                            <span>
                              <span className="tnum font-semibold">{t.common.walkDistance(near.walkMeters)}</span> &bull; {near.nearestStop.name}
                            </span>
                          ) : (
                            <>
                              <span className="shrink-0">{frequencyLabel(line, lang)}</span>
                              <span className="shrink-0">&bull;</span>
                              <span>{daysLabel(line, lang)}</span>
                            </>
                          )}
                          {running > 0 && <RunningBuses count={running} compact />}
                        </div>
                      </div>
                    </div>
                    <ChevronRight className={`w-5 h-5 transition-transform shrink-0 ${isCurrent ? 'text-accent translate-x-0.5' : 'text-ink-3'}`} aria-hidden="true" />
                  </a>
                );
              })}
            </div>
          </div>
        </Pane>

        <Pane side="detail" shown={lineOpen} className="space-y-4 lg:pb-4">
          <BackButton label={backTo === 'plan' ? t.planner.backToAnswer : backTo === 'map' ? t.map.backToMap : t.lines.backToLines} onClick={onBack} />
          {hospitalOpen ? (
            <HospitalView now={now} today={today} changes={changes} onOpenLine={onOpenLine} onSelectStop={onSelectStop} onPlan={() => onPlanTo(HULA_PLACE)} />
          ) : (
            <>
              <div className="card space-y-4 py-6 px-cap-6">
                <div className="flex flex-col justify-between gap-4 border-b border-line pb-5 2xl:flex-row 2xl:items-center">
                  {/* Wrapping: at 200% text the chips and the name ran 144 px past the card. */}
                  <div className="flex flex-wrap items-center gap-4">
                    <LineBadge number={currentLine.number} color={currentLine.color} size="xl" className="shadow-raised" />
                    <div className="min-w-floor-heading flex-1">
                      {/* No «Liña N» tag: the badge beside the name already says it. */}
                      {(currentLine.category === 'hospital' || busesOnLine > 0) && (
                        <div className="mb-1 flex flex-wrap items-center gap-2">
                          {currentLine.category === 'hospital' && <span className="tag bg-warn text-warn-ink">{t.lines.categories.hospital}</span>}
                          {busesOnLine > 0 && <RunningBuses count={busesOnLine} />}
                        </div>
                      )}
                      <h2 className="text-emph font-bold text-ink break-words">{currentLine.name}</h2>
                      {/* The operator's name gives the two termini; this says what lies between. */}
                      <p className="mt-0.5 break-words text-label text-ink-2">{t.lines.passesThrough(mainZones(currentLine).join(' · '))}</p>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 self-start max-lg:hidden sm:self-auto">
                    {onToggleFavoriteLine && (
                      <SaveStar
                        key={currentLine.id}
                        on={isSaved}
                        label={isSaved ? t.lines.unsaveLine : t.lines.saveLine}
                        caption={isSaved ? t.lines.unsaveLine : t.arrivals.captions.fav}
                        onToggle={() => onToggleFavoriteLine(currentLine.id)}
                      />
                    )}
                    <IconButton
                      icon={link.copied ? Check : Share2}
                      label={link.copied ? t.arrivals.copied : link.viaSheet ? t.arrivals.shareSheet : t.arrivals.share}
                      caption={link.copied ? t.arrivals.copied : link.viaSheet ? t.arrivals.shareSheet : t.arrivals.share}
                      iconClassName={link.copied ? 'anim-tick-in text-official stroke-bold' : ''}
                      onClick={shareLine}
                    />
                    <button id="btn-view-line-map" onClick={() => onViewLineOnMap(currentLine)} className="btn btn-primary">
                      <MapPin className="w-4 h-4" />
                      <span>{t.lines.viewOnMap}</span>
                    </button>
                  </div>
                </div>

                {/* The tick is the confirmation for the eye; this is the one for the ear. */}
                <span role="status" className="sr-only">
                  {link.copied ? t.arrivals.copied : ''}
                </span>
                <Dock shown={visible && lineOpen}>
                  <span className="ml-auto">
                    <DockButton icon={Ellipsis} label={t.lines.moreActions} expanded={actionsOpen} onClick={() => setActionsOpen(true)} />
                  </span>
                </Dock>
                {actionsOpen && (
                  <Sheet modal label={t.lines.moreActions} title={currentLine.name} hint={t.lines.lineLabel(currentLine.number)} closeLabel={t.menu.close} onClose={() => setActionsOpen(false)}>
                    <div className="flex flex-col gap-0.5 px-2.5 py-3">
                      {onToggleFavoriteLine && <SheetItem icon={Star} on={isSaved} label={isSaved ? t.lines.unsaveLine : t.lines.saveLine} onClick={() => onToggleFavoriteLine(currentLine.id)} />}
                      <SheetItem icon={link.copied ? Check : Share2} label={link.copied ? t.arrivals.copied : link.viaSheet ? t.arrivals.shareSheet : t.arrivals.share} iconClassName={link.copied ? 'anim-tick-in text-official stroke-bold' : ''} onClick={shareLine} />
                      <SheetItem
                        icon={MapPin}
                        label={t.lines.viewOnMap}
                        onClick={() => {
                          setActionsOpen(false);
                          onViewLineOnMap(currentLine);
                        }}
                      />
                    </div>
                  </Sheet>
                )}

                {link.failedUrl && (
                  <Notice>
                    {t.arrivals.copyFailed} <span className="tnum block break-all pt-1 text-ink select-all">{link.failedUrl}</span>
                  </Notice>
                )}

                {wide && factPanels}

                {/* What that notice changes for this line today, read out of its words: until when it runs, which stops it skips or moves. */}
                {(() => {
                  const today = changesNow(changes, now);
                  const mine = today?.lines.find((c) => c.line === currentLine.number || c.line === currentLine.id);
                  const until = mine && runsUntil(mine, now);
                  if (!today || (!mine && !today.general.length)) return null;
                  return (
                    <Notice warn>
                      <p className="flex gap-2 font-semibold">
                        <TriangleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        <span>{t.lines.noticeToday}</span>
                      </p>
                      {until && <p className="mt-1 font-semibold">{t.arrivals.noticeRunsUntil(currentLine.number, until.time, until.to)}</p>}
                      {until && <p>{t.arrivals.noticeNoDepartures}</p>}
                      {mine?.closed.map((s) => (
                        <p key={`closed-${s.stopId}`} className="mt-1 font-semibold">
                          {t.lines.noticeClosedStop(stopById(s.stopId)?.name ?? s.stopId, s.instead)}
                        </p>
                      ))}
                      {mine?.moved.map((s) => (
                        <p key={`moved-${s.stopId}`} className="mt-1 font-semibold">
                          {t.lines.noticeMovedStop(stopById(s.stopId)?.name ?? s.stopId, s.to)}
                        </p>
                      ))}
                      {today.general.length > 0 && <p className="mt-1">{t.arrivals.noticeGeneral}</p>}
                    </Notice>
                  );
                })()}

                {/* What the operator says about this line these days, in its words: San Froilán 2026 ran four lines past 03:00 and moved stops on three.
                    Folded under its heading and days: the box above says what it changes today, and open the two repeated each other on a phone. */}
                {notices.flatMap((alert) =>
                  (alert.sections ?? []).filter((section) => namesLine(section, currentLine)).map((section, i) => (
                    <NoticeDisclosure
                      key={`${alert.id}-${i}`}
                      seeFull={onOpenAlerts && { label: t.lines.seeFullNotice, onOpen: onOpenAlerts }}
                      summary={
                        <span className="font-semibold">
                          {t.lines.operatorNotice}
                          {alert.description !== alert.title && (
                            <>
                              . <span lang={NOTICE_LANG}>{alert.description}</span>
                            </>
                          )}
                        </span>
                      }
                    >
                      {section.paragraphs.map((paragraph, j) => (
                        <p key={j} lang={NOTICE_LANG} className="mt-1 first:mt-0">
                          {paragraph}
                        </p>
                      ))}
                    </NoticeDisclosure>
                  )),
                )}

                {wide ? (
                  roughPath
                ) : (
                  <>
                    {wayChoice}
                    <div id="line-views">
                      <Segmented dense label={t.lines.viewsLabel} options={VIEWS.map((id) => ({ id, label: t.lines.views[id] }))} value={view} onChange={setView} />
                    </div>
                  </>
                )}
              </div>

              {!wide && (
                <div className={`card space-y-4 py-6 px-cap-6 ${inView('info')}`}>
                  <h3 className="sr-only">{t.lines.views.info}</h3>
                  {factPanels}
                  {roughPath}
                </div>
              )}

              <div className={`card py-6 px-cap-6 ${inView('departures')}`}>
                <SectionTitle icon={Clock} small as="h3" className="mb-2">
                  {yourStop ? t.lines.timesAt(yourStop.name) : t.lines.departuresFrom(direction.origin)} ({departures.length})
                </SectionTitle>
                {skipsYourStop && (
                  <p className="mb-2">
                    <NotHere />
                  </p>
                )}
                <Segmented
                  dense
                  label={t.lines.dayKindsLabel}
                  options={(['laborable', 'sabado', 'domingo'] as const).map((kind) => ({ id: kind, label: t.lines.dayKinds[kind] }))}
                  value={day}
                  onChange={(kind) => setPickedDay(kind === today ? null : kind)}
                  className="mb-3"
                />
                {/* All of them: two rows of 30 in a box that scrolled on its own hid the rest from a thumb. */}
                <div id="line-departures" className="flex flex-wrap gap-1.5">
                  {departures.map(({ time, derived: guessed, part }, idx) => (
                    // The run on show is the one filled in: said as well as drawn.
                    <ChoiceChip
                      key={idx}
                      on={idx === runIndex}
                      onClick={() => showRun(idx)}
                      title={t.lines.viewRunAt(time)}
                      aria-label={guessed ? `${t.lines.viewRunAt(time)}, ${t.lines.estimatedSr}` : t.lines.viewRunAt(time)}
                      dense
                      className="tnum"
                    >
                      <Approx on={guessed} inherit />
                      {time}
                      {part && '*'}
                    </ChoiceChip>
                  ))}
                </div>
                {partRuns.map((said) => (
                  <p key={said} className="mt-2 text-note text-ink-3">
                    * {said}
                  </p>
                ))}
                {departures.some((d) => d.derived) && <p className="mt-2 text-note text-ink-3">{yourStop ? t.lines.derivedAtYourStop : t.lines.derivedDepartures}</p>}
              </div>

              <div className={`card @container space-y-4 py-6 px-cap-6 ${inView('stops')}`}>
                {wide ? (
                  <div className="flex flex-col gap-3">
                    <div>
                      <SectionTitle
                        icon={Route}
                        small
                        as="h3"
                        subtitle={
                          <>
                            {direction.origin} &rarr; {direction.destination}
                          </>
                        }
                      >
                        {t.lines.stopsInDirection} ({direction.stops.length})
                      </SectionTitle>
                    </div>
                    {wayChoice}
                  </div>
                ) : (
                  // The tab over it, and the way chosen, say this to the eye.
                  <h3 className="sr-only">
                    {t.lines.stopsInDirection} ({direction.stops.length})
                  </h3>
                )}

                {shownRun ? (
                  // Narrower than 16rem, the times go on top and the arrows under them: squeezed between
                  // the two at 200% text, they pushed the right arrow 118 px off the screen.
                  <div className="inset-panel flex flex-wrap items-center justify-between gap-3">
                    {/* Named: an arrow on its own was read out as "left arrow", which says where it points and not what it does. */}
                    <IconButton onSurface onClick={() => setPickedRunIndex(Math.max(0, runIndex - 1))} disabled={runIndex === 0} label={t.lines.previousRun} title={t.lines.previousRun} className="order-2 shrink-0 text-body font-semibold @min-stepper:order-none">
                      &larr;
                    </IconButton>
                    <div className="relative order-1 basis-full text-center leading-name @min-stepper:order-none @min-stepper:basis-0 @min-stepper:flex-1">
                      {wide ? (
                        shownTimes
                      ) : (
                        // Its area covers the count under it too (after:), with "now", later and positioned, on top.
                        <button type="button" onClick={showDepartures} className="min-h-tap w-full after:absolute after:inset-0 after:rounded-control">
                          {shownTimes}
                          <span className="sr-only">, {t.lines.views.departures}</span>
                        </button>
                      )}
                      <div className="text-label text-accent font-semibold">
                        {t.lines.runOf(runIndex + 1, runs.length)}
                        {isToday && runIndex !== nowRunIndex && (
                          <button onClick={() => setPickedRunIndex(null)} className="relative ml-1.5 underline underline-offset-link font-bold">
                            {t.lines.backToNow}
                          </button>
                        )}
                      </div>
                    </div>
                    <IconButton onSurface onClick={() => setPickedRunIndex(Math.min(runs.length - 1, runIndex + 1))} disabled={runIndex >= runs.length - 1} label={t.lines.nextRun} title={t.lines.nextRun} className="order-3 shrink-0 text-body font-semibold @min-stepper:order-none">
                      &rarr;
                    </IconButton>
                  </div>
                ) : (
                  <div className="inset-panel text-label font-semibold text-ink-2">
                    {isToday ? t.lines.noRunsToday : t.lines.noRunsOnDay}
                    {/* A weekday-only line on a holiday Monday: without the reason, "does not run today" reads as a mistake. */}
                    {isToday && isHoliday(now) && <span className="block mt-1 font-normal">{t.lines.holidayToday}</span>}
                  </div>
                )}

                {/* A way runs to 47 stops: the bus the timetable puts on the road can be screens down the list. */}
                {busStops.length > 0 && (
                  <div className="flex">
                    <button type="button" onClick={goToBus} className="btn btn-secondary btn-dense">
                      <Bus className="h-3.5 w-3.5 shrink-0 text-official" aria-hidden="true" />
                      {t.lines.goToBus}
                      {busWay !== directionIdx ? ` · ${directionLabel(currentLine.directions[busWay], lang)}` : null}
                      {busStops.length > 1 ? ` (${t.lines.busCount(busNumber, busStops.length)})` : null}
                    </button>
                  </div>
                )}

                {/* Keyed on the direction, so the other way's stops fade in as a new list rather than the rows changing names under the eye. */}
                <div key={directionIdx} className="anim-fade relative pl-6 space-y-1.5 before:absolute before:left-2.5 before:top-3 before:bottom-3 before:w-0.5 before:bg-surface">
                  {direction.stops.map((stopId, idx) => {
                    const stop = stopById(stopId);
                    if (!stop) return null;
                    // Of the run on show: some start past the way's first stop, or go no further than one before its last.
                    const isFirst = idx === (shownRun?.from ?? 0);
                    const isLast = idx === (shownRun?.to ?? direction.stops.length - 1);
                    // Where the timetable puts a bus now, which another day's timetable does not show.
                    const busHere = isToday && busesThisWay.some((b) => b.nextStopId === stop.id);
                    // The stop the page was opened from, so a route of up to 47 stops is read from where the reader is.
                    const isFrom = stop.id === fromStopId;
                    const passingMinutes = shownRun?.minutesByStopIndex[idx] ?? NaN;
                    // A pole the route comes back by is listed once, with both its times, as its board has them.
                    const again = shownRun && callsAt(direction, stop.id, shownRun).find((call) => call.again);
                    // In minutes from now only on today's timetable: on another day's, the time alone.
                    const passes = shownRun !== undefined && reaches(shownRun, idx);
                    const relativeMinutes = !passes || !isToday ? null : Math.round(passingMinutes - minutesNow());
                    return (
                      <div
                        key={stop.id}
                        id={`line-stop-${stop.id}`}
                        role="button"
                        tabIndex={0}
                        onClick={() => onSelectStop(stop)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            onSelectStop(stop);
                          }
                        }}
                        // Named by what it shows, not by a label beside it: the label said the name and
                        // the time, and left out origin, destination, zone, code, "passed" and the bus
                        // the timetable puts here, which a screen reader then never heard (1.3.1), and
                        // "click Orixe" found nothing (2.5.3). The one word the eye gets from a tilde
                        // is written out after the time.
                        className="relative group cursor-pointer focus:outline-hidden focus-visible:ring-strong focus-visible:ring-accent rounded-control"
                      >
                        <div
                          className={`absolute -left-6 top-2.5 w-5 h-5 rounded-pill border-strong border-bg shadow-hair flex items-center justify-center ${
                            busHere ? 'bg-estimated ring-strong ring-estimated' : isFirst || isLast ? 'bg-accent ring-strong ring-accent' : 'bg-ink-3 group-hover:bg-ink-2'
                          }`}
                        />
                        {/* Stacked on a phone: beside the name, the time chip left it about 110 px, and
                            "Fonte dos Ranchos 8 (Cafetería Prados)" took four lines. */}
                        <div
                          className={`px-cap-3 py-2 rounded-control border transition-colors flex flex-col gap-1.5 sm:flex-row sm:items-center sm:justify-between sm:gap-2.5 ${busHere ? 'bg-surface/lifted ring-hair ring-official/half shadow-hair' : 'bg-bg hover:bg-surface/wash shadow-hair'} ${isFrom ? 'border-accent' : busHere ? 'border-edge' : 'border-line hover:border-edge'}`}
                        >
                          <div className="min-w-0 flex-1">
                            {/* The stop name is not shortened: it is the only thing on the row a reader has to match against a pole. */}
                            <div className="flex min-w-0 flex-wrap items-center gap-x-2">
                              <span className="min-w-0 break-words font-bold text-body text-ink transition-colors group-hover:text-accent">{stop.name}</span>
                              {isFirst && <span className="tag shrink-0 bg-surface text-accent">{t.lines.origin}</span>}
                              {isLast && <span className="tag shrink-0 bg-ink text-bg">{t.lines.destination}</span>}
                              {isFrom && <span className="tag shrink-0 bg-accent text-on-accent">{t.lines.yourStop}</span>}
                            </div>
                            <div className="mt-0.5 break-words text-label text-ink-3">
                              {stop.zone}
                              {poleCode(stop) && (
                                <>
                                  {' '}
                                  &bull; {t.lines.codeShort} <span className="tnum font-bold text-ink-2">{poleCode(stop)}</span>
                                </>
                              )}
                            </div>
                          </div>
                          <div className="flex min-w-0 max-w-full flex-wrap items-center gap-2.5 self-start sm:shrink-0 sm:self-auto">
                            {busHere && (
                              <div className="flex shrink-0 items-center gap-1.5 rounded-tag bg-official px-1.5 py-1 text-label font-bold text-on-official shadow-hair">
                                <Bus className="h-3.5 w-3.5" aria-hidden="true" />
                                <span className="hidden sm:inline">{t.lines.busScheduledHere}</span>
                                <span className="sr-only sm:hidden">{t.lines.busScheduledHere}</span>
                              </div>
                            )}
                            <div className="flex min-w-0 items-center gap-1 px-2.5 py-1 rounded-tag bg-surface border border-edge text-ink font-mono text-label font-bold">
                              <Clock className="w-3.5 h-3.5 text-accent" />
                              <span>
                                {!passes ? (
                                  <span className="text-ink-3 font-semibold">{shownRun ? t.lines.notOnThisRun : t.lines.noService}</span>
                                ) : relativeMinutes === null ? (
                                  <span>
                                    <Approx on={derived(shownRun, idx)} title={t.lines.estimatedHint} />
                                    {formatMinutes(passingMinutes)}
                                  </span>
                                ) : relativeMinutes < 0 ? (
                                  <span className="text-ink-3">
                                    <Approx on={derived(shownRun, idx)} />
                                    {formatMinutes(passingMinutes)} &middot; {t.lines.passed}
                                  </span>
                                ) : relativeMinutes === 0 ? (
                                  <span className="text-official font-bold">
                                    <Approx on={derived(shownRun, idx)} />
                                    {t.lines.nowAt}
                                  </span>
                                ) : (
                                  <span>
                                    <Approx on={derived(shownRun, idx)} title={t.lines.estimatedHint} />
                                    {relativeMinutes} min ({formatMinutes(passingMinutes)})
                                  </span>
                                )}
                                {passes && derived(shownRun, idx) && <span className="sr-only">, {t.lines.estimatedSr}</span>}
                              </span>
                            </div>
                            {again && (
                              <span className="text-label text-ink-3">
                                {t.lines.againAt} <Approx on title={t.lines.estimatedHint} />
                                {formatMinutes(again.minutes)}
                                <span className="sr-only">, {t.lines.estimatedSr}</span>
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </>
          )}
        </Pane>
      </div>
    </div>
  );
}
