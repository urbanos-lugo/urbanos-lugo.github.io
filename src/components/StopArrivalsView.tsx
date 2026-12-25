import { useState, useEffect, useMemo, useRef, type CSSProperties, type TouchEvent } from 'react';
import { Bell, Check, Clock, Ellipsis, Map as MapIcon, Navigation, Share2, Star } from 'lucide-react';
import { BusStop, BusLine, DayKind, ServiceAlert, StopArrival } from '../types';
import { dayKind, daysUntilKind, formatMinutes, minutesNow } from '../utils/schedule';
import { NOTICE_LANG, namesLine } from '../utils/operatorNotices';
import { atStop, type NoticeChanges } from '../utils/noticeChanges';
import { NoticeHere, NotHere } from './ui/NoticeHere';
import { LazyNearbyMiniMap } from './Map/LazyNearbyMiniMap';
import { lineById, poleCode } from '../data/transitData';
import { DEFAULT_WATCH_LEAD, busKey, dueWatches, getArrivalsForStop, nextServiceAtStop, rowKeys, timingPointStopCount, type WatchLead } from '../utils/arrivals';
import { getNearbyLines, getNearbyStops } from '../utils/places';
import { dayWord, dueWord } from '../utils/serviceLabels';
import { LOCALE, useLang, useT } from '../i18n';
import type { Tab } from '../routes';
import { newIssueUrl } from '../project';
import { clockDriftFromTimetable, deviceTimeZone } from '../utils/clock';
import { useOperatorTimes } from '../hooks/useOperatorTimes';
import { onShown } from '../hooks/useClock';
import { useShareLink } from '../hooks/useShareLink';
import { Approx, Provenance } from './ui/Provenance';
import { LineBadge, lineTint } from './ui/LineBadge';
import { PoleCode } from './ui/PoleCode';
import { ActionRow, BackButton, CloseButton, Disclosure, IconButton, Notice, NoticeDisclosure, SaveStar, Segmented, TimeField } from './ui/controls';
import { SectionLabel } from './ui/SectionLabel';
import { EmptyState } from './ui/EmptyState';
import { NameStack } from './ui/NameStack';
import { StopRank } from './ui/StopRank';
import { Dock, DockButton } from './ui/Dock';
import { Sheet, SheetItem } from './ui/Sheet';
import { watchForStop, primeAlarm, ringAlarm, notify, requestNotificationPermission, ALARM_RADIUS_M, AlarmHandle } from '../services/stopAlarm';
import { packAlerts, unpackAlerts, type BoardAlerts } from '../utils/boardAlerts';
import { readString, writeString } from '../utils/storage';

interface StopArrivalsViewProps {
  selectedStop: BusStop;
  /** A line's page, with the stop it is opened for marked in its route. */
  onSelectLine: (line: BusLine, at: BusStop) => void;
  onViewOnMap: (stop: BusStop) => void;
  /** Switch to another pole: on the map below, the one across the road is one tap. */
  onSelectStop: (stop: BusStop) => void;
  onBack: () => void;
  /** Where the board was opened from, when that is where back goes (useTabRoute's `from`). */
  backTo?: Tab;
  isFavorite: boolean;
  onToggleFavorite: (stopId: string) => void;
  /** True only when this stop was opened by scanning the QR on its own pole: the one place the operator's own minutes are shown. */
  viaQr: boolean;
  /** The operator's notices written out line by line, fresh ones only. */
  notices?: ServiceAlert[];
  /** What those notices change, read out of their words; which of it holds depends on the board's moment. */
  changes?: NoticeChanges | null;
  onOpenAlerts?: () => void;
  /** Ruta, with this stop as the destination. */
  onPlanTo: (stop: BusStop) => void;
  onOpenFeedback?: (stop: BusStop) => void;
  /** Defer mounting the nearby mini map until user interaction (desktop default stop). */
  deferMiniMap?: boolean;
  /** How long before a watched bus the bell rings, as chosen in the settings: enough to put a coat on and get to the door. */
  watchLead?: WatchLead;
  /** A bell rang, in its words: said over whatever tab is on screen. */
  onRung: (message: string) => void;
  /** The board is on show on a phone: its view toggle and its ⋯ go in the row above the tabs (ui/Dock). */
  docked?: boolean;
}

/** The operator's label for a service, not shouted: they call one AVENIDA where we say 5.1, and the mapping is not published. */
const operatorLineLabel = (raw: string): string => (/^[\d.]+$/.test(raw) ? raw : raw.charAt(0).toUpperCase() + raw.slice(1).toLowerCase());

/** "2 h", or "1 h 30 min" for the half-hour zones. */
function formatDriftHours(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (!hours) return `${rest} min`;
  return rest ? `${hours} h ${rest} min` : `${hours} h`;
}

const NEARBY_LINE_RADIUS_M = 400;
const NEARBY_LINE_LIMIT = 6;
/** How far ahead "Próximas" reaches: a bus an hour and a half out is a plan, not a departure. */
const NEXT_VIEW_HORIZON_MIN = 60;
/** A finger resting on the board longer than one refresh is reading, not about to tap: the rows go on. */
const HOLD_MAX_MS = 15_000;

/** Departures for one line and destination, so "when does my line come" needs no reading past the others. */
interface LineGroup {
  key: string;
  lineId: string;
  lineNumber: string;
  lineColor: string;
  destination: string;
  departures: StopArrival[];
  /** Median gap between the departures we can see, or null with fewer than three. */
  headwayMinutes: number | null;
}


export function StopArrivalsView({ selectedStop, onSelectLine, onViewOnMap, onSelectStop, onBack, backTo, isFavorite, onToggleFavorite, viaQr, notices = [], changes = null, onOpenAlerts, onPlanTo, onOpenFeedback, deferMiniMap = false, watchLead = DEFAULT_WATCH_LEAD, onRung, docked = false }: StopArrivalsViewProps) {
  const t = useT();
  const lang = useLang();
  // The lines here that a notice names; with a notice and none of them named, the strip still shows, since its
  // detours and provisional stops can reach any stop.
  const noticeSections = notices.flatMap((alert) => alert.sections ?? []);
  const noticeLines = [...new Set(selectedStop.lines.map(lineById).filter((line): line is BusLine => !!line && noticeSections.some((s) => namesLine(s, line))).map((line) => line.number))];
  const noticeDays = notices.find((alert) => alert.description !== alert.title)?.description;
  /** Bumped by the board's own refresh; another stop or time asked for is read at once, below. */
  const [tick, setTick] = useState(0);
  const [view, setView] = useState<'next' | 'byLine'>('next');
  /** The phone's sheet of the board's five actions, from the ⋯ in the row above the tabs. */
  const [actionsOpen, setActionsOpen] = useState(false);
  const afterClosing = (act: () => void) => () => {
    setActionsOpen(false);
    act();
  };
  const viewToggle = (className = '') => (
    <Segmented
      value={view}
      onChange={setView}
      options={[
        { id: 'next', label: t.arrivals.viewNext, title: t.arrivals.viewNextHint },
        { id: 'byLine', label: t.arrivals.viewByLine, title: t.arrivals.viewByLineHint },
      ]}
      className={className}
    />
  );
  /** A time to read the board at, or '' for now — the question the night before. */
  const [atTime, setAtTime] = useState('');
  /** The timetable that time is read on: today's, unless another is asked for (on a Friday night, Saturday's). */
  const [atDay, setAtDay] = useState<DayKind | null>(null);
  const today = dayKind(new Date());
  /** The board reads the first day from today that runs that timetable: a holiday counts as a Sunday. */
  const daysAhead = atDay ? daysUntilKind(new Date(), atDay) : 0;
  const askAt = (time: string) => {
    setAtTime(time);
    if (!time) setAtDay(null);
  };
  // Another day with no time yet is that day at this minute, so the choice shows at once.
  const askOn = (kind: DayKind) => {
    setAtDay(kind === today ? null : kind);
    if (!atTime && kind !== today) setAtTime(formatMinutes(Math.floor(minutesNow())));
  };

  /**
   * "Tell me before the bus gets here": the buses asked about, by their busKey and the stop they
   * were asked at. Each rings once. Kept while other stops are read: a glance at the pole across
   * the road, or at the stop to change at, silently took every bell with it. And while the
   * browser is closed (boardAlerts.ts), as is the alarm below.
   */
  const [kept] = useState(() => unpackAlerts(readString('urbanos-lugo-alerts')));
  const [watches, setWatches] = useState<BoardAlerts['watches']>(kept.watches);

  /** Computed once: a timezone does not change while somebody reads a bus board. */
  const clockDrift = useMemo(() => clockDriftFromTimetable(), []);
  /** Close enough that picking the wrong one is a real mistake, not a different trip. */
  const polesNearby = useMemo(() => getNearbyStops(selectedStop.lat, selectedStop.lng).filter((s) => s.id !== selectedStop.id && s.walkMeters <= 350).slice(0, 8), [selectedStop]);
  const timingPoints = timingPointStopCount();

  const isWatched = (key: string) => watches.some((w) => w.stop.id === selectedStop.id && w.key === key);
  const toggleWatch = (key: string) => {
    const stop = selectedStop;
    setWatches((prev) => (prev.some((w) => w.stop.id === stop.id && w.key === key) ? prev.filter((w) => !(w.stop.id === stop.id && w.key === key)) : [...prev, { stop, key }]));
    void requestNotificationPermission();
  };

  // Alarm for "wake me when I am nearly at my stop": one at a time, for the stop it was set at,
  // kept while other boards are read — the stop to change at is read on the bus, alarm on.
  const [alarmStop, setAlarmStop] = useState<BusStop | null>(kept.alarm);
  const [alarmDistance, setAlarmDistance] = useState<number | null>(null);
  const [alarmError, setAlarmError] = useState<string | null>(null);
  /** Set at the pole the reader already stands at: how far it is, said instead of a ring. */
  const [alarmNear, setAlarmNear] = useState<number | null>(null);
  const [bellPressedAt, setBellPressedAt] = useState<string | null>(null);
  const headerRef = useRef<HTMLElement>(null);
  const alarmRef = useRef<AlarmHandle | null>(null);
  const alarmHere = alarmStop?.id === selectedStop.id;
  const stopAlarm = () => {
    alarmRef.current?.stop();
    alarmRef.current = null;
    setAlarmStop(null);
    setAlarmDistance(null);
  };
  const watchAlarm = (stop: BusStop, resumed: boolean) => {
    alarmRef.current = watchForStop(
      stop,
      (distance, already) => {
        stopAlarm();
        if (already) return setAlarmNear(Math.round(distance));
        const message = t.arrivals.alarmFired(stop.name);
        onRung(message);
        ringAlarm();
        notify(t.arrivals.watchTitle, message);
      },
      setAlarmDistance,
      (reason) => {
        // Off for real, not on screen only: the watch left running went on ringing at the stop.
        stopAlarm();
        setAlarmError(reason === 'denied' ? t.arrivals.alarmDenied : t.arrivals.alarmUnavailable);
      },
      resumed,
    );
  };
  useEffect(() => {
    if (kept.alarm) watchAlarm(kept.alarm, true);
    // Taken up again there was no tap to wake the sound with: the first one on the page does.
    if (kept.alarm || kept.watches.length) document.addEventListener('click', primeAlarm, { once: true });
    return () => {
      document.removeEventListener('click', primeAlarm);
      alarmRef.current?.stop();
    };
  }, []);
  // Written when one is set or goes, not as it is read back, which would put off the hour it ends at.
  const readBack = useRef(!!kept.alarm || kept.watches.length > 0);
  useEffect(() => {
    if (!readBack.current) writeString('urbanos-lugo-alerts', packAlerts({ alarm: alarmStop, watches }));
    readBack.current = false;
  }, [alarmStop, watches]);
  // The answer to a press belongs to the board it was pressed on.
  useEffect(() => {
    setAlarmError(null);
    setAlarmNear(null);
  }, [selectedStop.id]);
  const toggleAlarm = () => {
    if (alarmHere) return stopAlarm();
    // Pressed here with one set elsewhere: it moves, it is not a second GPS client.
    alarmRef.current?.stop();
    setAlarmError(null);
    setAlarmNear(null);
    setAlarmDistance(null);
    // On before the watch: a browser with no geolocation answers inside watchForStop, and the off that answer sets must come last.
    setAlarmStop(selectedStop);
    void requestNotificationPermission();
    watchAlarm(selectedStop, false);
  };

  /** The moment the board is read at: now, or the time asked for, today or on the day asked for. */
  const boardMoment = (): Date => {
    if (!atTime) return new Date();
    const [h, m] = atTime.split(':').map(Number);
    const when = new Date();
    when.setDate(when.getDate() + daysAhead);
    when.setHours(h, m, 0, 0);
    return when;
  };

  // What the operator's notice changes here at that moment: lines that skip this stop, a stop
  // moved, lines running past their timetable. Its words, with no departure made up for them.
  const here = atStop(changes, selectedStop, boardMoment());
  const { holding: noticeNow, skips: skipsHere } = here;
  // Past its last printed call here, the notice is all there is: said folded or not, with whose word it is.
  const lateLater = here.late.filter((l) => !l.now);
  const lateNow = here.late.filter((l) => l.now);

  /** When a finger came down on the board (performance.now, which no clock change moves), or 0. */
  const fingerSince = useRef(0);
  /** A refresh that came while the finger was down, run when it lifts. */
  const waiting = useRef<(() => void) | null>(null);

  // Read in the render, not after it: an effect let a slow device paint the board empty, saying
  // no bus comes, then push half the screen down when the rows landed (CLS 0.15 on PageSpeed).
  // Another stop, or another time asked for, is the reader's own doing: drawn at once.
  const arrivals = useMemo<StopArrival[]>(() => getArrivalsForStop(selectedStop.id, boardMoment()).arrivals, [selectedStop.id, atTime, daysAhead, tick]);

  // Read on a clock of its own, off the timetable now: the rows may be another hour's, where a
  // watch rang for a bus at the time looked up, or be waiting for a finger to lift.
  useEffect(() => {
    if (!watches.length) return;
    const check = () => {
      const left: typeof watches = [];
      const said: string[] = [];
      for (const stop of new Map(watches.map((w) => [w.stop.id, w.stop])).values()) {
        const keys = watches.filter((w) => w.stop.id === stop.id).map((w) => w.key);
        const { due, waiting } = dueWatches(keys, getArrivalsForStop(stop.id).arrivals, watchLead);
        left.push(...waiting.map((key) => ({ stop, key })));
        said.push(...due.map((a) => t.arrivals.watchFired(a.lineNumber, a.etaMinutes, stop.name)));
      }
      if (left.length < watches.length) setWatches(left);
      if (!said.length) return;
      const message = said.join(' ');
      onRung(message);
      ringAlarm();
      notify(t.arrivals.watchTitle, message);
    };
    const interval = setInterval(check, 15_000);
    const unshown = onShown(check);
    return () => {
      clearInterval(interval);
      unshown();
    };
  }, [watches, t, watchLead, onRung]);

  // Read again every 15 s because the minutes count down against the wall clock, and the moment
  // the phone is woken; nothing is fetched, so no "last updated". While a finger is on the board
  // the rows wait for it to lift: a bus leaving moved every row up, under a thumb about to tap.
  useEffect(() => {
    const read = () => {
      if (fingerSince.current && performance.now() - fingerSince.current < HOLD_MAX_MS) {
        waiting.current = read;
        return;
      }
      setTick((n) => n + 1);
    };
    fingerSince.current = 0;
    if (atTime) return; // a named time does not move
    const interval = setInterval(read, 15000);
    const unshown = onShown(read);
    return () => {
      clearInterval(interval);
      unshown();
      waiting.current = null;
    };
  }, [selectedStop.id, atTime, daysAhead]);

  /** Down, up and cancelled alike: `touches` is what is still on the screen. */
  const onBoardTouch = (e: TouchEvent) => {
    fingerSince.current = e.touches.length > 0 ? fingerSince.current || performance.now() : 0;
    if (fingerSince.current) return;
    const read = waiting.current;
    waiting.current = null;
    read?.();
  };
  const holdsUnderFinger = { onTouchStart: onBoardTouch, onTouchEnd: onBoardTouch, onTouchCancel: onBoardTouch };

  /** Lines that pass close by but do not call here: with a long wait, two minutes' walk can be the answer. */
  const nearbyLines = useMemo(() => {
    const here = new Set(selectedStop.lines);
    return getNearbyLines(selectedStop.lat, selectedStop.lng, NEARBY_LINE_RADIUS_M)
      .filter((n) => !here.has(n.line.id))
      .sort((a, b) => a.walkMeters - b.walkMeters)
      .slice(0, NEARBY_LINE_LIMIT);
  }, [selectedStop]);

  // From the moment the board is read at: under "nothing at 03:00 tomorrow", a bare "22:35" read as tomorrow's.
  const nextService = useMemo(() => (arrivals.length === 0 ? nextServiceAtStop(selectedStop.id, boardMoment()) : null), [arrivals.length, selectedStop.id, atTime, daysAhead]);

  /** Grouped by line and destination, in the order printed on the poles and the buses. */
  const groups = useMemo<LineGroup[]>(() => {
    const byKey = new Map<string, LineGroup>();
    for (const a of arrivals) {
      const key = `${a.lineId}|${a.destination}`;
      const group = byKey.get(key);
      if (group) group.departures.push(a);
      else byKey.set(key, { key, lineId: a.lineId, lineNumber: a.lineNumber, lineColor: a.lineColor, destination: a.destination, departures: [a], headwayMinutes: null });
    }
    for (const group of byKey.values()) {
      // Two departures give one gap, a sample of one; from three, the median says something.
      const buses = group.departures.filter((d) => !d.again);
      if (buses.length < 3) continue;
      const gaps = buses.slice(1).map((d, i) => d.etaMinutes - buses[i].etaMinutes).sort((a, b) => a - b);
      group.headwayMinutes = Math.round(gaps[Math.floor(gaps.length / 2)]);
    }
    return [...byKey.values()].sort((a, b) => a.lineNumber.localeCompare(b.lineNumber, 'es', { numeric: true }) || a.destination.localeCompare(b.destination, 'es'));
  }, [arrivals]);

  // Asked for only on a QR arrival; `undefined` on every other visit, so the hook does not fetch at all.
  const operatorTimes = useOperatorTimes(viaQr ? (poleCode(selectedStop) ?? undefined) : undefined);
  const nonePublished = arrivals.length > 0 && arrivals.every((a) => a.precision === 'estimated');
  const anyOverdue = arrivals.some((a) => a.overdueMinutes);

  /** A report with the identifiers already filled in: asking somebody at the pole to copy them is asking them not to bother. */
  const reportUrl = newIssueUrl(
    `Parada: ${selectedStop.name}`,
    [t.arrivals.reportPosition, '', `- ${selectedStop.name}`, `- id: ${selectedStop.id}`, `- ${t.map.stopCode}: ${poleCode(selectedStop) ?? '—'}`, `- ${selectedStop.lat.toFixed(5)}, ${selectedStop.lng.toFixed(5)}`, ''].join('\n'),
  );

  const withinHour = arrivals.filter((a) => a.etaMinutes <= NEXT_VIEW_HORIZON_MIN);
  // Never a blank board: when the next bus is more than an hour out, that one bus is what someone at the pole needs.
  const soon = withinHour.length > 0 ? withinHour : arrivals.slice(0, 1);
  const soonKeys = rowKeys(soon);
  const beyondCount = arrivals.length - soon.length;

  const link = useShareLink();
  const shareStop = () => link.share(`${window.location.origin}${window.location.pathname}?parada=${selectedStop.id}`, selectedStop.name);

  /** Minutes, with the tilde carrying "derived" in the figure; overdue is quieter, the least certain thing on the screen. */
  const Minutes = ({ arrival }: { arrival: StopArrival }) => {
    const word = dueWord(lang, arrival);
    return (
      <span className={`figure shrink-0 ${arrival.overdueMinutes ? 'text-ink-3' : word ? 'text-accent' : 'text-ink-max'}`}>
        {word ? (
          <span className="text-emph">{word}</span>
        ) : (
          <>
            <Approx on={arrival.precision === 'estimated'} />
            {arrival.etaMinutes}
          </>
        )}
      </span>
    );
  };
  const provenance = (a: StopArrival) => <Provenance precision={a.precision} extra={a.etaTime} title={a.precision === 'published' ? t.arrivals.publishedHint : t.arrivals.estimatedHint} />;
  // The line is in the name, not only on the badge: fourteen in a row read as "7, button".
  // `at` is the stop its page marks: this one, or the pole nearby where that line passes.
  const lineButton = (id: string, number: string, color: string, at: BusStop = selectedStop) => (
    <LineBadge
      number={number}
      color={color}
      aria-label={`${t.arrivals.seeLine} ${number}`}
      onClick={() => {
        const line = lineById(id);
        if (line) onSelectLine(line, at);
      }}
    />
  );
  // No bell for a bus the notice says will not stop here: there is nothing to be told about.
  // `worded`: the bell says its word on a phone too, where its line is wide enough (the next
  // departures). Under a line's card it stays an icon: the later times already fill that line.
  const watchButton = (a: StopArrival, worded = false) => {
    if (atTime || a.etaMinutes <= watchLead || skipsHere(a.lineNumber)) return null;
    const key = busKey(a);
    const on = isWatched(key);
    return (
      <button
        onClick={() => toggleWatch(key)}
        title={t.arrivals.watchHint(watchLead)}
        aria-pressed={on}
        aria-label={on ? t.arrivals.watchOn : t.arrivals.watchCta(watchLead)}
        className={`flex h-tap min-w-tap items-center justify-center gap-1.5 rounded-control border px-3 text-label font-semibold ${on ? 'border-warn bg-warn text-warn-ink' : 'border-edge text-ink-2'}`}
      >
        <Bell className="h-4 w-4 shrink-0" aria-hidden="true" />
        {/* The whole label from sm up. On a 375 px phone the official chip and the full label
            were 363 px in a 323 px row, so the button fell to a third line on every official row
            and on no estimated one; at 320 px on all of them. One word fits where the line is
            18.38rem wide, measured in the three languages; below that, the icon alone. */}
        {worded && (
          <span className="hidden max-sm:@min-bell-word:inline" aria-hidden="true">
            {on ? t.arrivals.watchOn : t.arrivals.captions.watch}
          </span>
        )}
        <span className="hidden sm:inline" aria-hidden="true">
          {on ? t.arrivals.watchOn : t.arrivals.watchCta(watchLead)}
        </span>
      </button>
    );
  };
  const minUnit = (a: StopArrival) => a.etaMinutes > 0 && <span className="shrink-0 self-end pb-1 text-label text-ink-2">{t.common.min}</span>;

  return (
    <div className="page-column px-cap-3.5 pb-8 pt-4 lg:px-0">
      <BackButton label={backTo === 'plan' ? t.planner.backToAnswer : backTo === 'map' ? t.map.backToMap : t.arrivals.back} onClick={onBack} className="mb-1" />

      {/* The actions under the name at every width: captioned, beside it they took the name's room. */}
      <header ref={headerRef} className="flex flex-col gap-3 border-b border-line pb-4">
        <div className="min-w-0">
          <h2 className="screen-title">{selectedStop.name}</h2>
          <div className="mt-1.5 flex flex-wrap items-center gap-2">
            <PoleCode code={poleCode(selectedStop)} />
            <span className="text-label text-ink-3">
              {selectedStop.zone} · {t.common.lines(selectedStop.lines.length)}
              {selectedStop.shelter === true ? ` · ${t.arrivals.shelter}` : ''}
            </span>
          </div>
        </div>
        {/* On a phone these are in the sheet the row's ⋯ opens: each is used once a visit at most,
            and here, under the name, they were in the top quarter, a second hand's reach. */}
        <div className="max-lg:hidden">
        <ActionRow>
          <SaveStar
            key={selectedStop.id}
            on={isFavorite}
            label={isFavorite ? t.arrivals.unfav : t.arrivals.fav}
            caption={isFavorite ? t.arrivals.unfav : t.arrivals.captions.fav}
            onToggle={() => onToggleFavorite(selectedStop.id)}
          />
          <IconButton icon={MapIcon} label={t.arrivals.map} caption={t.arrivals.captions.map} onClick={() => onViewOnMap(selectedStop)} />
          <IconButton icon={Navigation} label={t.arrivals.planTo} caption={t.arrivals.captions.planTo} onClick={() => onPlanTo(selectedStop)} />
          <IconButton
            icon={Bell}
            label={alarmHere ? t.arrivals.alarmOn : t.arrivals.alarmCta}
            caption={alarmHere ? t.arrivals.alarmOn : t.arrivals.captions.alarm}
            title={t.arrivals.alarmHelp}
            on={alarmHere}
            iconClassName={alarmHere && bellPressedAt === selectedStop.id ? 'anim-ring' : ''}
            onClick={() => {
              setBellPressedAt(selectedStop.id);
              toggleAlarm();
            }}
          />
          <IconButton
            icon={link.copied ? Check : Share2}
            label={link.copied ? t.arrivals.copied : link.viaSheet ? t.arrivals.shareSheet : t.arrivals.share}
            caption={link.copied ? t.arrivals.copied : link.viaSheet ? t.arrivals.shareSheet : t.arrivals.share}
            iconClassName={link.copied ? 'anim-tick-in text-official stroke-bold' : ''}
            onClick={shareStop}
          />
        </ActionRow>
        </div>
        {/* The tick is the confirmation for the eye; this is the one for the ear. So is a refused
            location: the bell lights and goes dark at once, and the reason must be heard too. */}
        <span role="status" className="sr-only">
          {link.copied ? t.arrivals.copied : (alarmError ?? (alarmNear !== null ? t.arrivals.alarmAlreadyHere(alarmNear) : ''))}
        </span>
        {/* Under the bell that set it. Below the view toggle, a notice and the lines nearby, a
            refused location was 441 px down: the bell went on and off and the reason went unseen.
            On another stop's board, which stop it is for and the way to turn it off. */}
        {(alarmStop || alarmError || alarmNear !== null) && (
          <Notice>
            {alarmError ? (
              alarmError
            ) : alarmNear !== null ? (
              t.arrivals.alarmAlreadyHere(alarmNear)
            ) : alarmStop && !alarmHere ? (
              <span className="flex flex-wrap items-center justify-between gap-x-3">
                <span>{t.arrivals.alarmElsewhere(alarmStop.name, ALARM_RADIUS_M)}</span>
                <button onClick={stopAlarm} className="link min-h-tap">
                  {t.arrivals.alarmOff}
                </button>
              </span>
            ) : (
              <>
                {t.arrivals.alarmWatching(ALARM_RADIUS_M)}
                {alarmDistance !== null && <span className="tnum ml-1 font-semibold">({alarmDistance} m)</span>}
                <span className="mt-1 block text-ink-3">{t.arrivals.alarmForeground}</span>
              </>
            )}
          </Notice>
        )}
      </header>

      {/* Folded to its heading and what changes at this very stop, which the rows below also
          mark: the days, the late lines and the traffic cuts are one tap away, and the notice
          itself one more. Open, it was 166 px of a 375 px phone above the first departure.
          Once a line is past its last printed call here, its end time and the notice's word
          for it come up into the heading: then they are the only answer the board has. */}
      {noticeSections.length > 0 && (
        <NoticeDisclosure
          className="anim-rise mt-3"
          seeFull={onOpenAlerts && { label: t.lines.seeFullNotice, onOpen: onOpenAlerts }}
          summary={
            <>
              <span className="block font-semibold">{t.arrivals.operatorNoticeFor(noticeLines)}</span>
              <NoticeHere here={here} />
            </>
          }
        >
          {noticeDays && <p lang={NOTICE_LANG}>{noticeDays}</p>}
          {lateLater.map((l) => (
            <p key={l.line} className="mt-1">
              {t.arrivals.noticeRunsUntil(l.line, l.time, l.to)}
            </p>
          ))}
          {lateLater.length > 0 && lateNow.length === 0 && <p>{t.arrivals.noticeNoDepartures}</p>}
          {(noticeNow?.general.length ?? 0) > 0 && <p className="mt-1">{t.arrivals.noticeGeneral}</p>}
        </NoticeDisclosure>
      )}

      {/* By time when you will take whatever comes, by line when you are waiting for one in
          particular: touched on every visit, so on a phone it is in the row above the tabs. */}
      <div className="border-b border-line py-3 max-lg:hidden">{viewToggle()}</div>
      <Dock shown={docked}>
        {viewToggle('min-w-0 flex-1')}
        <DockButton icon={Ellipsis} label={t.arrivals.moreActions} expanded={actionsOpen} onClick={() => setActionsOpen(true)} />
      </Dock>
      {actionsOpen && (
        <Sheet modal label={t.arrivals.moreActions} title={selectedStop.name} hint={`${selectedStop.zone} · ${t.common.lines(selectedStop.lines.length)}`} closeLabel={t.menu.close} onClose={() => setActionsOpen(false)}>
          <div className="flex flex-col gap-0.5 px-2.5 py-3">
            <SheetItem icon={Star} on={isFavorite} label={isFavorite ? t.arrivals.unfav : t.arrivals.fav} onClick={() => onToggleFavorite(selectedStop.id)} />
            {/* What goes elsewhere, or sets a watch whose word is said under the name, closes the sheet. */}
            <SheetItem icon={MapIcon} label={t.arrivals.map} onClick={afterClosing(() => onViewOnMap(selectedStop))} />
            <SheetItem icon={Navigation} label={t.arrivals.planTo} onClick={afterClosing(() => onPlanTo(selectedStop))} />
            <SheetItem
              icon={Bell}
              on={alarmHere}
              label={alarmHere ? t.arrivals.alarmOn : t.arrivals.alarmCta}
              onClick={afterClosing(() => {
                setBellPressedAt(selectedStop.id);
                toggleAlarm();
                headerRef.current?.scrollIntoView({ block: 'nearest', behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
              })}
            />
            <SheetItem icon={link.copied ? Check : Share2} label={link.copied ? t.arrivals.copied : link.viaSheet ? t.arrivals.shareSheet : t.arrivals.share} iconClassName={link.copied ? 'anim-tick-in text-official stroke-bold' : ''} onClick={shareStop} />
          </div>
        </Sheet>
      )}

      {/* Folded, directly under the toggle: at a stop with fourteen lines the list runs past the fold. */}
      {nearbyLines.length > 0 && (
        <Disclosure className="mt-3" summary={t.arrivals.nearbyLinesTitle} count={nearbyLines.length}>
          <div className="px-3 pb-3">
            <p className="text-label text-ink-3">{t.arrivals.nearbyLinesHint}</p>
            <ul className="mt-2.5 flex flex-col gap-1.5">
              {nearbyLines.map(({ line, nearestStop, walkMeters }) => (
                <li key={line.id} style={lineTint(line.color)} className="line-row tint tint-edge">
                  {lineButton(line.id, line.number, line.color, nearestStop)}
                  {/* That pole's board, as in the poles nearby below: what somebody at this one wants of the other line is when it passes there. */}
                  <button onClick={() => onSelectStop(nearestStop)} className="flex min-h-tap min-w-0 flex-1 items-center text-left">
                    <NameStack name={nearestStop.name} hint={t.common.walkDistance(walkMeters)} floor onTint />
                  </button>
                </li>
              ))}
            </ul>
          </div>
        </Disclosure>
      )}

      {/* Every row below is a scheduled passing for an hour the reader chose, and the countdown counts from that hour; this is where it is undone. */}
      {atTime && (
        <div className="anim-rise mt-3 flex flex-wrap items-center justify-between gap-2 rounded-control border border-edge bg-surface py-1.5 pl-3 pr-1.5 text-label font-semibold text-ink-2">
          <span>{t.arrivals.showingAt(atTime, dayWord(lang, daysAhead))}</span>
          <button onClick={() => askAt('')} className="btn btn-secondary btn-dense">
            {t.arrivals.backToNow}
          </button>
        </div>
      )}

      {link.failedUrl && (
        <Notice className="mt-3">
          {t.arrivals.copyFailed} <span className="tnum block break-all pt-1 text-ink select-all">{link.failedUrl}</span>
        </Notice>
      )}

      {clockDrift !== 0 && (
        <Notice warn role="alert" className="mt-3">
          {t.arrivals.clockDrift((clockDrift > 0 ? t.arrivals.clockAhead : t.arrivals.clockBehind)(formatDriftHours(Math.abs(clockDrift))), deviceTimeZone())}
        </Notice>
      )}

      {/* What the operator says, only for somebody who arrived by scanning the pole: for them it is the thing they were reaching for, not a second opinion. A label and a number: their `towards` is a route description six words long. */}
      {operatorTimes && operatorTimes.departures.length > 0 && (
        <section className="mt-4 rounded-card border border-edge bg-surface/quiet py-3.5 px-cap-3.5">
          <SectionLabel as="h3">{t.arrivals.operatorSaysTitle}</SectionLabel>
          <ul className="mt-2 space-y-1.5">
            {operatorTimes.departures.map((departure, i) => (
              <li key={`${departure.line}-${i}`} className="flex items-baseline justify-between gap-3">
                <span className="min-w-0 flex-1 truncate text-body font-bold text-ink">{operatorLineLabel(departure.line)}</span>
                <span className="tnum shrink-0 font-mono font-black text-ink">
                  {departure.minutes} {t.common.min}
                </span>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-note text-ink-3">{t.arrivals.operatorSaysNote(new Date(operatorTimes.fetchedAt).toLocaleTimeString(LOCALE[lang], { hour: '2-digit', minute: '2-digit' }))}</p>
        </section>
      )}

      {/* Not a live region: the minute tick moved every row's count at once and announced fifteen bare numbers. */}
      {arrivals.length === 0 ? (
        <EmptyState icon={Clock} className="mt-6">
          <p className="text-body text-ink-2">{atTime ? t.arrivals.noneAtTime(atTime, dayWord(lang, daysAhead)) : t.arrivals.noArrivals}</p>
          {nextService && <p className="mt-2 text-body font-semibold">{t.arrivals.nextServiceAt(nextService.lineNumber, `${nextService.precision === 'estimated' ? '~' : ''}${nextService.time}`, nextService.destination, dayWord(lang, daysAhead + nextService.daysAhead))}</p>}
        </EmptyState>
      ) : view === 'next' ? (
        <ul className="anim-fade mt-1" {...holdsUnderFinger}>
          {soon.map((a, idx) => (
            <li key={soonKeys[idx]} className="border-b border-line px-3 py-3.5">
              {/* The destination keeps a floor of 6rem and the minutes wrap under it when both do
                  not fit: with the type at 200% the name was squeezed to one letter a line. */}
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                {lineButton(a.lineId, a.lineNumber, a.lineColor)}
                <NameStack name={a.destination} size="emph" floor />
                <span className={`ml-auto flex shrink-0 items-end gap-1.5 ${skipsHere(a.lineNumber) ? 'line-through opacity-struck' : ''}`}>
                  <Minutes arrival={a} />
                  {minUnit(a)}
                </span>
              </div>
              <div className="@container mt-2.5 flex flex-wrap items-center gap-2">
                {provenance(a)}
                {skipsHere(a.lineNumber) && <NotHere />}
                <span className="flex-1" />
                {watchButton(a, true)}
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <ul className="anim-fade mt-3 flex flex-col gap-2.5" {...holdsUnderFinger}>
          {groups.map((g) => (
            <li key={g.key} className="tint tint-edge overflow-hidden rounded-card border" style={lineTint(g.lineColor)}>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 p-3">
                {lineButton(g.lineId, g.lineNumber, g.lineColor)}
                <NameStack name={g.destination} hint={g.headwayMinutes !== null && t.arrivals.every(g.headwayMinutes)} size="emph" floor />
                <span className={`ml-auto flex shrink-0 items-end gap-1.5 ${skipsHere(g.lineNumber) ? 'line-through opacity-struck' : ''}`}>
                  <Minutes arrival={g.departures[0]} />
                  {minUnit(g.departures[0])}
                </span>
              </div>
              {/* The rest of this line's departures, so "I'll catch the one after" needs no second tap. */}
              <div className="flex flex-wrap items-center gap-2.5 border-t border-line-soft px-3 py-2.5">
                {provenance(g.departures[0])}
                {skipsHere(g.lineNumber) && <NotHere />}
                {g.departures.slice(1).map((d) => (
                  <span key={d.etaTime} className="tnum text-body text-ink-2">
                    <Approx on={d.precision === 'estimated'} />
                    {d.etaTime}
                  </span>
                ))}
                <span className="flex-1" />
                {watchButton(g.departures[0])}
              </div>
            </li>
          ))}
        </ul>
      )}

      {view === 'next' && beyondCount > 0 && <p className="mt-3 text-label text-ink-3">{t.arrivals.beyond(beyondCount)}</p>}

      {/* Under the answer, not over it: the night-before question, folded like the other tools. */}
      <Disclosure
        className="mt-3"
        summary={
          <>
            <Clock className="h-3.5 w-3.5 shrink-0 text-accent" aria-hidden="true" />
            {t.arrivals.atTimeSummary}
          </>
        }
      >
        <TimeField label={t.arrivals.atTimeLabel} value={atTime} onChange={askAt} className="px-3 pb-3" />
        <Segmented
          dense
          label={t.lines.dayKindsLabel}
          options={(['laborable', 'sabado', 'domingo'] as const).map((kind) => ({ id: kind, label: t.lines.dayKinds[kind] }))}
          value={atDay ?? today}
          onChange={askOn}
          className="mx-3 mb-3"
        />
      </Disclosure>
      {watches.length > 0 && (() => {
        const otherWatchStops = [...new Set(watches.filter((w) => w.stop.id !== selectedStop.id).map((w) => w.stop.name))];
        return (
          <Notice className="mt-3">
            {otherWatchStops.length > 0 && (
              <span className="mb-1 flex flex-wrap items-center justify-between gap-x-3">
                <span>{t.arrivals.watchElsewhere(otherWatchStops)}</span>
                <button type="button" onClick={() => setWatches((prev) => prev.filter((w) => w.stop.id === selectedStop.id))} className="link min-h-tap">
                  {t.arrivals.alarmOff}
                </button>
              </span>
            )}
            {t.arrivals.watchForeground}
          </Notice>
        );
      })()}

      {/* Drawn above the question it serves: the other poles nearby are how you tell which one is yours. */}
      <section className="rule-above mt-4">
        <h2 className="text-label font-semibold text-ink-2">{t.arrivals.stopMapTitle}</h2>
        {/* The other poles on the map, as a list: on the map they are dots on a canvas, which a
            pointer can tap and a keyboard cannot reach, and the pole across the road was
            otherwise reached only by knowing its name (WCAG 2.1.1). Folded like the lines nearby. */}
        {polesNearby.length > 0 && (
          <Disclosure className="mt-2" summary={t.arrivals.polesNearby} count={polesNearby.length}>
            <ul className="flex flex-col gap-1.5 px-3 pb-3">
              {polesNearby.map((pole, i) => (
                <li key={pole.id}>
                  <button onClick={() => onSelectStop(pole)} className="flex min-h-tap w-full flex-wrap items-center gap-x-3 gap-y-1 rounded-control border border-edge bg-bg px-3 py-2 text-left">
                    <StopRank n={i + 1} />
                    <NameStack name={pole.name} floor />
                    <PoleCode code={poleCode(pole)} />
                    <span className="tnum shrink-0 text-label text-ink-2">{t.common.walkDistance(pole.walkMeters)}</span>
                  </button>
                </li>
              ))}
            </ul>
          </Disclosure>
        )}
        <LazyNearbyMiniMap defer={deferMiniMap} centre={{ lat: selectedStop.lat, lng: selectedStop.lng, label: selectedStop.name, kind: 'stop' }} stops={polesNearby} onSelectStop={onSelectStop} regionLabel={t.arrivals.stopMapRegion} className="mt-2" />
      </section>

      <Disclosure frame="rule" className="mt-4" summary={t.arrivals.reportPosition}>
        <p className="text-note text-ink-3">{t.arrivals.positionChecked}</p>
        <p className="mt-1.5 text-note text-ink-3">{t.arrivals.reportNotCouncil}</p>
        {onOpenFeedback ? (
          <button type="button" onClick={() => onOpenFeedback(selectedStop)} className="link mt-2">
            {t.arrivals.reportCta}
          </button>
        ) : (
          <a href={reportUrl} target="_blank" rel="noopener noreferrer" className="link mt-2">
            {t.arrivals.reportCta}
          </a>
        )}
      </Disclosure>

      {anyOverdue && <p className="rule-above mt-4 text-note text-ink-3">{t.common.overdueNote}</p>}

      {nonePublished ? (
        <Disclosure frame="rule" className="mt-4" summary={t.arrivals.whyEstimatedTitle}>
          <p className="pb-1 text-note text-ink-3">{t.arrivals.whyEstimated(timingPoints.published, timingPoints.total)}</p>
        </Disclosure>
      ) : (
        arrivals.length > 0 && <p className="rule-above mt-4 text-note text-ink-3">{t.arrivals.precisionNote}</p>
      )}
    </div>
  );
}
