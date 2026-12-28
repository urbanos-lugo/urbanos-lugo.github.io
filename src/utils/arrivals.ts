/**
 * What a departure board shows: the next passes at a stop and the next departure of a
 * line, read from the published timetable and never measured. Pure functions, no React.
 */
import { BUS_STOPS, BUS_LINES, lineById, stopName } from '../data/transitData';
import { dayWord, daysLabel } from './serviceLabels';
import { Lang, translations } from '../i18n/translations';
import { BusDirection, BusStop, BusLine, DayKind, Precision, StopArrival } from '../types';
import { MINUTES_PER_DAY, buildRuns, callsAt, dayKind, formatMinutes, isHoliday, lineRunsOn, minutesNow, parseTimeToMinutes, type ScheduledRun } from './schedule';
import { findStop } from './places';

/** Expected crowding from the time of day alone: a prior, labelled as such wherever shown. */
export function occupancyAt(minutes: number): 'low' | 'medium' | 'high' {
  const peak = (minutes >= 450 && minutes <= 570) || (minutes >= 780 && minutes <= 900) || (minutes >= 1080 && minutes <= 1200);
  return peak ? 'high' : minutes < 450 || minutes > 1260 ? 'low' : 'medium';
}

/** Past this the answer people want is "first bus at 07:15", not "next bus in 195 min". */
const ARRIVALS_HORIZON_MINUTES = 120;

/**
 * How long a departure stays on the board after its printed time. Measured against the
 * operator's own tracker over 389 comparisons: five minutes covers 84% of late buses. At
 * one minute the board jumped from "Chegando" to "88 min" while the bus was three minutes away.
 */
const OVERDUE_GRACE_MINUTES = 5;

let timingPointCounts: { published: number; total: number } | null = null;

/** How many stops the operator prints a time for, counted from the runs that show one rather than written into prose. */
export function timingPointStopCount(): { published: number; total: number } {
  if (timingPointCounts) return timingPointCounts;
  const published = new Set<string>();
  for (const line of BUS_LINES) {
    line.directions.forEach((direction, d) => {
      for (const service of line.services) {
        for (const run of buildRuns(line, d, BUS_STOPS, service.days[0])) for (const index of run.publishedStopIndices) published.add(direction.stops[index]);
      }
    });
  }
  timingPointCounts = { published: published.size, total: BUS_STOPS.length };
  return timingPointCounts;
}

/**
 * A key per board row that stays its own while the rows ahead of it leave. The position was in
 * the key, so each departure moved every later row to a new key, React built them all again,
 * and a keyboard or a screen reader on any of them was thrown back to the top of the page
 * (WCAG 2.4.3). Two runs of a line at the same minute keep apart by which of the two they are.
 */
export function rowKeys(arrivals: readonly Pick<StopArrival, 'lineId' | 'etaTime'>[]): string[] {
  const seen = new Map<string, number>();
  return arrivals.map(({ lineId, etaTime }) => {
    const key = `${lineId}-${etaTime}`;
    const n = seen.get(key) ?? 0;
    seen.set(key, n + 1);
    return `${key}-${n}`;
  });
}

/** One bus of a board, whichever row it stands in: its line, its way and the time it is due. */
export const busKey = ({ lineId, destination, etaTime }: Pick<StopArrival, 'lineId' | 'destination' | 'etaTime'>): string => `${lineId}|${destination}|${etaTime}`;

/** How long before a watched bus the bell rings: the reader's choice in the settings, five unless changed. */
export const WATCH_LEADS = [3, 5, 10] as const;
export type WatchLead = (typeof WATCH_LEADS)[number];
export const DEFAULT_WATCH_LEAD: WatchLead = 5;

/** The stored choice, read back: anything but one of the three offered is the default. */
export function watchLeadFrom(stored: string | null): WatchLead {
  return WATCH_LEADS.find((m) => String(m) === stored) ?? DEFAULT_WATCH_LEAD;
}

/**
 * Of the buses a reader asked to be warned about, those to warn of now and those still to wait
 * for. By the bus and not by its line: the bell on a 10:39 rang at once for the 09:39, gone three
 * minutes and still on the board, and had nothing left to say at 10:34. One whose time is
 * past went by while the phone slept: the row says how long ago, and the bell would say "in 0 min".
 */
export function dueWatches(watched: readonly string[], arrivals: readonly StopArrival[], leadMinutes: number): { due: StopArrival[]; waiting: string[] } {
  const asked = arrivals.filter((a) => watched.includes(busKey(a)));
  return { due: asked.filter((a) => a.etaMinutes <= leadMinutes && !a.overdueMinutes), waiting: asked.filter((a) => a.etaMinutes > leadMinutes).map(busKey) };
}

/** Whether any bus of a way can be boarded at a stop of it: every 5DS back from the hospital ends one stop short of the last. */
export const boardsAt = (line: BusLine, way: number, stopIndex: number): boolean =>
  (['laborable', 'sabado', 'domingo'] as const).some((kind) => buildRuns(line, way, BUS_STOPS, kind).some((run) => run.to > stopIndex && reaches(run, stopIndex)));

/**
 * Which way of a line to show for a stop it was opened from: the first that can be boarded
 * there. Where a run ends is no call anybody boards, as on the board; a stop no way boards at
 * gets the first, as a line opened from its list does.
 */
export function directionBoardingAt(line: BusLine, stopId: string): number {
  const way = line.directions.findIndex((d, i) => {
    const at = d.stops.indexOf(stopId);
    return at >= 0 && boardsAt(line, i, at);
  });
  return Math.max(way, 0);
}

/** Where a run is going: the last bus of some lines ends at the wall, and "to HULA" would put somebody on it who has no way back. */
export const destinationOf = (direction: BusDirection, run: ScheduledRun): string => run.towards ?? (run.to < direction.stops.length - 1 ? stopName(direction.stops[run.to]) : direction.destination);

/** Next arrivals at a stop; an empty board outside the service window rather than invented buses. */
export function getArrivalsForStop(stopIdOrCode: string, now: Date = new Date()): { stop: BusStop | undefined; arrivals: StopArrival[] } {
  const stop = findStop(stopIdOrCode);
  if (!stop) return { stop: undefined, arrivals: [] };

  const nowMinutes = minutesNow(now);
  const today = dayKind(now);
  const arrivals: StopArrival[] = [];

  for (const lineId of stop.lines) {
    const line = lineById(lineId);
    if (!line || !lineRunsOn(line, today)) continue;

    line.directions.forEach((direction, dirIndex) => {
      buildRuns(line, dirIndex, BUS_STOPS, today)
        .map((run) =>
          callsAt(direction, stop.id, run)
            .map((r) => ({ ...r, destination: destinationOf(direction, run) }))
            // A run listed as 23:50 is still "next" at 00:05, so compare on the same day arc.
            .map((r) => ({ ...r, minutes: r.minutes < nowMinutes - OVERDUE_GRACE_MINUTES ? r.minutes + MINUTES_PER_DAY : r.minutes }))
            .filter((r) => r.minutes >= nowMinutes - OVERDUE_GRACE_MINUTES && r.minutes <= nowMinutes + ARRIVALS_HORIZON_MINUTES),
        )
        .filter((calls) => calls.length > 0)
        .sort(([a], [b]) => a.minutes - b.minutes)
        // Three buses, so the by-line view can derive a headway instead of asserting a frequency; one
        // already on its way back by the pole (`again`) is no interval, and is not one of the three.
        .filter((_, i, runs) => runs.slice(0, i).filter(([first]) => !first.again).length < 3)
        .flat()
        .forEach(({ minutes, published, again, destination }) => {
          // Late is counted from the minute the board prints: rounded separately, a run at
          // 08:16.5 printed as 08:17 was marked overdue at 08:17:00, before its own row's time.
          const late = Math.floor(nowMinutes) - Math.round(minutes);
          arrivals.push({
            lineId: line.id,
            lineNumber: line.number,
            lineName: line.name,
            lineColor: line.color,
            destination,
            etaMinutes: Math.max(0, Math.round(minutes - nowMinutes)),
            etaTime: formatMinutes(minutes),
            precision: published ? 'published' : 'estimated',
            overdueMinutes: late > 0 ? late : undefined,
            again,
          });
        });
    });
  }

  // Overdue departures all sit at zero, so the one due a minute ago goes before the one due five ago.
  arrivals.sort((a, b) => a.etaMinutes - b.etaMinutes || (a.overdueMinutes ?? 0) - (b.overdueMinutes ?? 0));
  return { stop, arrivals };
}

/**
 * Whether any bus is on the road, and when the next one sets off: what the night banner says.
 *
 * It asked each line whether the clock sat between its first and last departure from the
 * terminus, and printed the earliest `firstDeparture` of any line on any day. So it said "no
 * service" for the 25 minutes the last buses are still on the road after that -- 34 on a
 * weekday, the boards meanwhile showing them -- and "first bus at 07:00" on weekend mornings,
 * which begin at 07:10. Read from the same runs the boards read, on the day each belongs to.
 */
export function networkAtRest(now: Date = new Date()): { atRest: boolean; firstBus: string; daysAhead: number } {
  const nowMinutes = minutesNow(now);
  const runsOn = (days: number): ScheduledRun[] => {
    const date = new Date(now);
    date.setDate(date.getDate() + days);
    const kind = dayKind(date);
    return BUS_LINES.filter((line) => lineRunsOn(line, kind)).flatMap((line) => line.directions.flatMap((_, d) => buildRuns(line, d, BUS_STOPS, kind)));
  };
  const setsOff = (r: ScheduledRun) => r.minutesByStopIndex[r.from];
  const today = runsOn(0);
  // Yesterday's too, shifted back a day: a night run is still on the road after midnight.
  const onRoad = (runs: ScheduledRun[], shift: number) =>
    runs.some((r) => setsOff(r) + shift <= nowMinutes && nowMinutes <= r.minutesByStopIndex[r.to] + shift);
  const atRest = !onRoad(today, 0) && !onRoad(runsOn(-1), -MINUTES_PER_DAY);

  const earliest = (runs: ScheduledRun[]) => runs.reduce<ScheduledRun | undefined>((best, r) => (!best || setsOff(r) < setsOff(best) ? r : best), undefined);
  let first = earliest(today.filter((r) => setsOff(r) > nowMinutes));
  let daysAhead = 0;
  for (let ahead = 1; !first && ahead <= 7; ahead++) {
    first = earliest(runsOn(ahead));
    daysAhead = ahead;
  }
  if (!first) return { atRest, firstBus: '', daysAhead: 0 };
  // The first stop of the first run is not always a timing point; then its time is ours, and says so.
  const time = formatMinutes(setsOff(first));
  return { atRest, firstBus: first.publishedStopIndices.includes(first.from) ? time : `~${time}`, daysAhead };
}

export interface NextService {
  lineId: string;
  lineNumber: string;
  destination: string;
  time: string;
  minutesAway: number;
  /** 0 today, 1 tomorrow, and so on: said beside the time whenever it is not today. */
  daysAhead: number;
  /** Whether that run prints this stop: the sentence carries the tilde like every other time. */
  precision: Precision;
}

/**
 * When this stop next has a bus, past the horizon and past today: what somebody standing
 * at an empty board at 03:00 needs, so a Sunday night gets Monday's first bus.
 */
export function nextServiceAtStop(stopIdOrCode: string, now: Date = new Date()): NextService | null {
  const stop = findStop(stopIdOrCode);
  if (!stop) return null;

  const nowMinutes = now.getHours() * 60 + now.getMinutes();
  let best: NextService | null = null;

  for (let dayAhead = 0; dayAhead < 7 && !best; dayAhead++) {
    const day = new Date(now);
    day.setDate(day.getDate() + dayAhead);
    const kind = dayKind(day);
    const offset = dayAhead * MINUTES_PER_DAY;

    for (const lineId of stop.lines) {
      const line = lineById(lineId);
      if (!line || !lineRunsOn(line, kind)) continue;
      line.directions.forEach((direction, dirIndex) => {
        // The board leaves out the bus that ends its run here, and so does this: at 03:00 the
        // HULA pole offered "5ES at 07:30 to HULA" -- a bus nobody can board there.
        for (const { minutes, published, destination } of buildRuns(line, dirIndex, BUS_STOPS, kind).flatMap((run) => callsAt(direction, stop.id, run).map((call) => ({ ...call, destination: destinationOf(direction, run) })))) {
          const away = minutes + offset - nowMinutes;
          if (away > 0 && (!best || away < best.minutesAway)) {
            best = {
              lineId: line.id,
              lineNumber: line.number,
              destination,
              time: formatMinutes(minutes % MINUTES_PER_DAY),
              minutesAway: Math.round(away),
              daysAhead: Math.floor((minutes + offset) / MINUTES_PER_DAY),
              precision: published ? 'published' : 'estimated',
            };
          }
        }
      });
    }
  }
  return best;
}

export interface LineDeparture {
  departureMinutes: number;
  waitMinutes: number;
  isServiceActive: boolean;
  serviceNotice?: string;
  precision: Precision;
  /** When that same run reaches `toStopId`, and whether the operator prints it. */
  arrivalMinutes?: number;
  arrivalPrecision?: Precision;
  /** The run itself; none where the line does not come here at all. */
  run?: ScheduledRun;
  /** Which day the departure is on, counted from `now`'s date: 0 today, 1 tomorrow. */
  daysAhead: number;
}

const runsByStop = new Map<string, ScheduledRun[]>();

/** Whether a run calls at a stop of its way: the day's first may start past it, and the last end before. */
export const reaches = (run: ScheduledRun, stopIndex: number): boolean => Number.isFinite(run.minutesByStopIndex[stopIndex]);

/**
 * The runs of one direction that pass one of its stops on one kind of day, earliest there
 * first. The timetable does not change under a session, so this is sorted once: the
 * planner asks it thousands of times a plan, and filtering and sorting on every question
 * was a tenth of a plan's time. Read-only for callers.
 */
export function runsPassing(line: BusLine, dirIndex: number, kind: DayKind, stopIndex: number): ScheduledRun[] {
  const key = `${line.id}|${dirIndex}|${kind}|${stopIndex}`;
  let runs = runsByStop.get(key);
  if (!runs) {
    runs = buildRuns(line, dirIndex, BUS_STOPS, kind)
      .filter((r) => reaches(r, stopIndex))
      .sort((a, b) => a.minutesByStopIndex[stopIndex] - b.minutesByStopIndex[stopIndex]);
    runsByStop.set(key, runs);
  }
  return runs;
}

interface NextRun {
  run: ScheduledRun | undefined;
  /** Days after `now` the run is on. */
  day: number;
  /** The last run past the stop on the day asked, for "the last one was at ...". */
  lastAsked: number | undefined;
}

/*
 * Which run a question lands on, remembered while `now` stays the same instant. A plan asks
 * the same line, direction, stop and minute again and again with only the alighting stop
 * changing, which does not change the bus: 3,686 questions in one plan, 1,098 of them
 * distinct. One instant's answers at a time, so this never outgrows a single plan.
 */
let nextRunAt = Number.NaN;
const nextRuns = new Map<string, NextRun>();

/** `offAt` is where the ride ends: a run that does not call there is no way there. With none, any that goes on past the stop. */
export function nextRun(line: BusLine, dirIndex: number, stopIndex: number, targetMinutes: number, now: Date, offAt?: number): NextRun {
  if (now.getTime() !== nextRunAt) {
    nextRuns.clear();
    nextRunAt = now.getTime();
  }
  if (offAt !== undefined) {
    // Nearly always the first one there goes all the way: one answer for every place to get off at.
    const soonest = nextRun(line, dirIndex, stopIndex, targetMinutes, now);
    if (soonest.run && soonest.day === 0 && reaches(soonest.run, offAt)) return soonest;
  }
  const key = `${line.id}|${dirIndex}|${stopIndex}|${targetMinutes}|${offAt}`;
  const known = nextRuns.get(key);
  if (known) return known;

  /** The runs passing this stop on the day `days` after `now`, earliest first; [] if the line is off. */
  const runsOnDay = (days: number) => {
    const date = new Date(now);
    date.setDate(date.getDate() + days);
    const kind = dayKind(date);
    return lineRunsOn(line, kind) ? runsPassing(line, dirIndex, kind, stopIndex).filter((r) => (offAt === undefined ? r.to > stopIndex : reaches(r, offAt))) : [];
  };

  // The caller may already be asking about a later day (a transfer whose first leg rolled
  // over): ask that day's timetable about the time of day, then put the answer back on the date.
  const askedDay = Math.floor(targetMinutes / MINUTES_PER_DAY);
  const askedRuns = runsOnDay(askedDay);
  // A hair's breadth of slack: a day added to a run's own minute and taken off again came back past it,
  // and the change planned on tomorrow's 09:09 was answered with the 10:09.
  let run = askedRuns.find((r) => r.minutesByStopIndex[stopIndex] >= targetMinutes - askedDay * MINUTES_PER_DAY - 1e-6);
  let day = askedDay;
  // Nothing left: the first run of the next day the line runs, read from THAT day's
  // timetable. It used to be today's first run moved to tomorrow, so on a Friday night
  // 664 of 1,136 departures offered for Saturday were wrong and 398 were on lines that do
  // not run on Saturdays at all.
  for (let ahead = 1; !run && ahead <= 7; ahead++) {
    const next = runsOnDay(askedDay + ahead);
    if (next.length) {
      run = next[0];
      day = askedDay + ahead;
    }
  }
  // "The last one was at ..." is said of the day the question is asked on, which a walk to the pole that ends past midnight does not move.
  const today = askedDay === 0 ? askedRuns : runsOnDay(0);
  const found = { run, day, lastAsked: today[today.length - 1]?.minutesByStopIndex[stopIndex] };
  nextRuns.set(key, found);
  return found;
}

/**
 * The next bus of this line leaving `stopId` at or after `targetMinutes`, from the
 * published timetable. Also the trip companion's answer to a missed bus: the same question
 * asked again at the pole.
 */
export function getNextLineDeparture(
  lang: Lang,
  line: BusLine,
  directionId: string,
  stopId: string,
  targetMinutes: number,
  now: Date = new Date(),
  toStopId?: string,
): LineDeparture {
  const dirIndex = Math.max(0, line.directions.findIndex((d) => d.id === directionId));
  const direction = line.directions[dirIndex];
  const stopIndex = Math.max(0, direction.stops.indexOf(stopId));
  const toIndex = toStopId ? direction.stops.indexOf(toStopId) : -1;
  const t = translations(lang).engine;
  const askedDay = Math.floor(targetMinutes / MINUTES_PER_DAY);
  const { run, day, lastAsked } = nextRun(line, dirIndex, stopIndex, targetMinutes, now, toIndex > stopIndex ? toIndex : undefined);

  if (run) {
    const offset = day * MINUTES_PER_DAY;
    const departureMinutes = run.minutesByStopIndex[stopIndex] + offset;
    // Past the last bus of the day the question is asked on, wherever the walk to the pole
    // ends. Counted from the end of the walk, one past midnight made tomorrow's first bus a
    // running one: at 23:50 the planner sent people fifteen minutes to Sindicatos for the
    // 07:15 that passes Praza Bretaña at 07:11, and dropped walking there tonight.
    const rolled = day > 0;
    const when = dayWord(lang, day, now);
    return {
      departureMinutes: Math.round(departureMinutes),
      waitMinutes: Math.max(0, Math.round(departureMinutes - targetMinutes)),
      isServiceActive: !rolled,
      serviceNotice: !rolled
        ? undefined
        : lastAsked !== undefined
          ? t.serviceOverToday(formatMinutes(lastAsked), formatMinutes(run.minutesByStopIndex[stopIndex]), when)
          : t.notRunningToday(line.number, daysLabel(line, lang)) + (isHoliday(now) ? ` ${translations(lang).lines.holidayToday}` : ''),
      // Per run, as on the board: a headway-filled departure has no printed time of its own.
      // Asked of the direction, 485 of 16,468 planner departures were labelled official.
      precision: run.publishedStopIndices.includes(stopIndex) ? 'published' : 'estimated',
      // Read off the very run being boarded, so the arrival honours every printed timing point.
      arrivalMinutes: toIndex > stopIndex ? Math.round(run.minutesByStopIndex[toIndex] + offset) : undefined,
      arrivalPrecision: run.publishedStopIndices.includes(toIndex) ? 'published' : 'estimated',
      run,
      daysAhead: day,
    };
  }

  // No run in a week: the line does not serve this stop at all. Tomorrow at its first
  // departure, marked as not running, rather than nothing.
  const fallback = parseTimeToMinutes(line.firstDeparture) + (askedDay + 1) * MINUTES_PER_DAY;
  return {
    departureMinutes: Math.round(fallback),
    waitMinutes: Math.max(0, Math.round(fallback - targetMinutes)),
    isServiceActive: false,
    serviceNotice: t.notRunningToday(line.number, daysLabel(line, lang)) + (isHoliday(now) ? ` ${translations(lang).lines.holidayToday}` : ''),
    precision: 'estimated',
    daysAhead: askedDay + 1,
  };
}
