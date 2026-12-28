/**
 * Turns the operator's published timetable into a passing time for every stop.
 *
 * Each published run is anchored to the timing points it lists; the stops in between are
 * interpolated with the road time measured for each leg. Every time is wall-clock minutes,
 * not elapsed time: a bus published at 07:20 leaves at 07:20 on the nights the clocks
 * move, so minute arithmetic is the right model and Date arithmetic the wrong one.
 */
import festivos from '../data/festivos.json';
import { BusDirection, BusLine, BusService, BusStop, DayKind } from '../types';
import { metresBetween } from './geo';
import { normalizeText } from './searchUtils';

export const MINUTES_PER_DAY = 1440;

export function parseTimeToMinutes(time: string): number {
  const [h, m] = (time || '00:00').split(':').map(Number);
  return (h || 0) * 60 + (m || 0);
}

/** "HH:MM", wrapped past midnight. Rounded: interpolated times are fractional. */
export function formatMinutes(total: number): string {
  const n = (((Math.round(total) % MINUTES_PER_DAY) + MINUTES_PER_DAY) % MINUTES_PER_DAY);
  return `${String(Math.floor(n / 60)).padStart(2, '0')}:${String(n % 60).padStart(2, '0')}`;
}

/** Minutes since midnight, seconds included so every view agrees on "now". */
export function minutesNow(date: Date = new Date()): number {
  return date.getHours() * 60 + date.getMinutes() + date.getSeconds() / 60;
}

/**
 * The days the operator runs the Sunday timetable on that are not Sundays: "domingos e
 * festivos". Dates, not rules: each year's holidays are decided by decree (the Galician
 * calendar, in the DOG) and by resolution (the two local ones), and the substitutions
 * move, so src/data/festivos.json lists them per year with their DOG entries, and
 * tools/test.ts refuses a year the file does not cover.
 */
const HOLIDAYS = new Set(Object.values(festivos).flatMap((year) => year.days));

/** `YYYY-MM-DD` in the device's own calendar, which is the one the reader lives in. */
export const isoDay = (date: Date): string => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;

/** A public holiday in Lugo, on any day of the week. */
export const isHoliday = (date: Date): boolean => HOLIDAYS.has(isoDay(date));

/** The years festivos.json covers, for the check that keeps it current. */
export const HOLIDAY_YEARS = Object.keys(festivos);

export function dayKind(date: Date): DayKind {
  const d = date.getDay();
  if (d === 0 || isHoliday(date)) return 'domingo';
  return d === 6 ? 'sabado' : 'laborable';
}

/** Days from `from` to the first day that runs `kind`'s timetable, 0 if `from` does: on a Friday, Saturday is 1. */
export function daysUntilKind(from: Date, kind: DayKind): number {
  const day = new Date(from);
  let ahead = 0;
  // A Saturday that is a holiday runs Sunday's timetable, and Christmas and New Year's Day can be two in a row: up to twenty days.
  while (dayKind(day) !== kind && ahead < 21) {
    day.setDate(day.getDate() + 1);
    ahead++;
  }
  return ahead;
}

/** Answered from the published service patterns, which carry Saturday and Sunday apart. */
export function lineRunsOn(line: BusLine, kind: DayKind): boolean {
  return line.services.some((p) => p.days.includes(kind));
}

/** Inside the line's window, including a night line whose window crosses midnight. */
export function isWithinServiceWindow(line: BusLine, minutes: number): boolean {
  const first = parseTimeToMinutes(line.firstDeparture);
  const last = parseTimeToMinutes(line.lastDeparture);
  return first <= last ? minutes >= first && minutes <= last : minutes >= first || minutes <= last;
}

/**
 * Seconds from one stop to the next. Two allowances the operator does not publish: 90 s for a
 * leg the build could not measure, 20 s standing at each stop.
 */
export const secondsOfLeg = (legSeconds: number[], leg: number): number => (legSeconds[leg] ?? 90) + 20;

/** How much longer than the straight line the road is, where a run leaves a detour out and no road time was measured. */
const ROAD_OVER_STRAIGHT = 1.3;

const sum = (xs: number[] = []) => xs.reduce((a, b) => a + b, 0);

/** From one stop a run calls at to the next, the ones between left out. */
export function legBetween({ legSeconds, legMeters }: BusDirection, from: number, to: number, a?: BusStop, b?: BusStop): { seconds: number; meters: number } {
  if (to === from + 1 || !a || !b) return { seconds: secondsOfLeg(legSeconds ?? [], to - 1), meters: legMeters?.[to - 1] ?? 400 };
  const meters = metresBetween(a.lat, a.lng, b.lat, b.lng) * ROAD_OVER_STRAIGHT;
  return { seconds: (meters * sum(legSeconds)) / (sum(legMeters) || 1) + 20, meters };
}

/**
 * Cumulative seconds from the first stop to each stop. A run that leaves some `out` goes straight
 * past them: the 4.1 climbs to the church in Muxa five times a day, eight minutes the others do not take.
 */
export function cumulativeSeconds(direction: BusDirection, stops: (BusStop | undefined)[], out: ReadonlySet<number> = new Set()): number[] {
  const seconds = [0];
  let last = 0;
  for (let i = 1; i < direction.stops.length; i++) {
    if (out.has(i)) seconds.push(seconds[last]);
    else {
      seconds.push(seconds[last] + legBetween(direction, last, i, stops[last], stops[i]).seconds);
      last = i;
    }
  }
  return seconds;
}

/** One scheduled run: when the bus passes each stop of one direction. Minutes may exceed 1440. */
export interface ScheduledRun {
  lineId: string;
  directionId: string;
  /** NaN where it does not call: the first run of the day may start halfway, and the last end there. */
  minutesByStopIndex: number[];
  /** The first and the last stop it calls at. */
  from: number;
  to: number;
  /** Stop indices whose time is literally in the operator's table; everything else is derived. */
  publishedStopIndices: number[];
  /** Where the timetable says it goes, for one of those only some runs of its way go to. */
  towards?: string;
  /** Last stop pinned to a printed timing point; past it the clock is measured road time. */
  lastTimingPointIndex: number;
}

/**
 * When a run calls at a stop it can be boarded at, in minutes: where its route has it, and again
 * where it comes back by. The 3.1, the 3.2 and the 6 pass one pole twice, about five minutes
 * apart, and with the first pass alone the board said the bus had gone while it was on its way
 * back. Not where the run ends: listing that offers a ride nobody can take.
 * shortcut: the planner boards at the first pass only. Of 15,192 trips to or from within 500 m of those
 * poles, the second gets 68 there sooner; worth it if the operator lists more poles twice.
 */
export function callsAt(direction: BusDirection, stopId: string, run: ScheduledRun): { minutes: number; published: boolean; again?: true }[] {
  const at = run.minutesByStopIndex;
  const index = direction.stops.indexOf(stopId);
  const calls: ReturnType<typeof callsAt> = index >= 0 && index < run.to ? [{ minutes: at[index], published: run.publishedStopIndices.includes(index) }] : [];
  for (const { stop, after, share } of direction.again ?? []) {
    const from = direction.stops.indexOf(after);
    // Between two stops, so never a time the operator prints.
    if (stop === stopId) calls.push({ minutes: at[from] + (at[from + 1] - at[from]) * share, published: false, again: true });
  }
  return calls.filter((call) => Number.isFinite(call.minutes));
}

/**
 * The run that reaches a stop next after `now` (minutes of the day), or the day's last once none
 * is left; -1 with no runs. The earliest by its time at that stop, not by its place in the list:
 * the run on the road now may already be past the stop a reader is waiting at.
 */
export function nextRunAt(runs: ScheduledRun[], stopIndex: number, now: number): number {
  let next = -1;
  let last = -1;
  runs.forEach((run, i) => {
    const at = run.minutesByStopIndex[stopIndex];
    if (at >= now && (next < 0 || at < runs[next].minutesByStopIndex[stopIndex])) next = i;
    if (Number.isFinite(at) && (last < 0 || at >= runs[last].minutesByStopIndex[stopIndex])) last = i;
  });
  return next >= 0 ? next : last;
}

const runCache = new Map<string, ScheduledRun[]>();

/**
 * Every departure between `first` and `last` at the stated cadence, bounded to a day.
 *
 * The printed last departure is a bus whatever the arithmetic says: "every 30 min until
 * 21:45" still leaves at 21:45. Every pattern in the dataset lands on it exactly today; one
 * that did not would have lost its last bus -- the one people plan around -- without a word.
 */
export function expandHeadway(first: number, last: number, headwayMinutes: number): number[] {
  const end = last < first ? last + MINUTES_PER_DAY : last;
  const step = Math.max(5, headwayMinutes);
  const out: number[] = [];
  for (let t = first; t <= end && out.length < 288; t += step) out.push(t);
  if (out.length < 288 && out[out.length - 1] !== end) out.push(end);
  return out;
}

/**
 * Best-matching stop index for a timing point such as "Sindicatos". A name that starts
 * with the timing point beats one that merely contains it ("HULA" is in both "HULA (Ent.
 * Principal)" and "Estda. Fonsagrada 102 (dir. HULA)"); ties go to the earliest stop.
 */
export function anchorIndex(timingPoint: string, stopNames: string[]): number {
  const target = normalizeText(timingPoint);
  if (!target) return -1;
  // A number tells two stops of one street apart: "Rda. Muralla 164" is not the first of the wall's.
  const words = target.split(' ').filter((w) => w.length > 3 || /\d/.test(w));
  let best = -1;
  let bestScore = 0;
  stopNames.forEach((name, i) => {
    const n = normalizeText(name);
    const score =
      n === target ? 100
      : n.startsWith(target) ? 80
      : n.includes(target) ? 60
      : words.length && words.every((w) => n.includes(w)) ? 40
      : 0;
    if (score > bestScore) {
      bestScore = score;
      best = i;
    }
  });
  return bestScore >= 40 ? best : -1;
}

export const median = (xs: number[]): number => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)];

/** A timing point on one way of a line, and every time a bus passes it: the printed ones and those the cadence fills in. */
interface Anchor {
  index: number;
  point: string;
  times: number[];
  printed: Set<number>;
  /** The stop goes by that name, so its times are the operator's word and not our reading of it. */
  named: boolean;
}

/** Where one run is at one minute. */
interface Pin extends Pick<Anchor, 'index' | 'point'> {
  at: number;
  published: boolean;
}

/** Where a way passes a timing point; -1 if it does not. */
export const timingPointIndex = (row: BusService['rows'][number], stopIds: string[], stopNames: string[]): number =>
  row.stops ? stopIds.findIndex((id) => row.stops!.includes(id)) : anchorIndex(row.timingPoint, stopNames);

const calledSo = (place: string, stopName: string) => anchorIndex(place, [stopName]) === 0;

/** At the ends of a line a bus may stand a while before it sets off again, and the printed ride counts it. */
const TURNAROUND_MIN = 10;

/**
 * The printed minutes from one timing point to the next, or undefined where no one run rides them.
 *
 * A cyclic line prints each timing point once for the whole loop, so two rows can name
 * stops no single run visits in that order. Each time is set against the one nearest to where the
 * road puts the bus next -- not against the one in the same column, which is the same bus a lap
 * apart on half the lines -- and the pair holds when the gap is positive, plausible as one leg, and in the
 * same league as the measured road time; a return-leg mismatch fails that by tens of minutes and drops out.
 */
function printedRide(from: Anchor, to: Anchor, cum: number[]): number | undefined {
  const measured = (cum[to.index] - cum[from.index]) / 60;
  if (measured <= 0) return;
  const gaps = from.times
    .map((t) => to.times.reduce((best, x) => (Math.abs(x - t - measured) < Math.abs(best - t - measured) ? x : best)) - t)
    .filter((gap) => gap > 0 && gap <= 60);
  if (gaps.length < Math.max(2, Math.min(from.times.length, to.times.length) / 2)) return;
  const printed = median(gaps);
  const ratio = printed / measured;
  return (ratio >= 0.5 && ratio <= 2) || Math.abs(printed - measured) < TURNAROUND_MIN ? printed : undefined;
}

/** How far a run's own printed ride may be from the usual one and still be the same bus. */
const SAME_RUN_MIN = 10;

/**
 * Every run of one way, as the places and minutes the timetable gives for it. A time no run
 * from the point before reaches is where a bus starts its day: at 07:15 the 2 sets off from
 * Sindicatos, and not from its terminus eight minutes before.
 */
function pinnedRuns(anchors: Anchor[], cum: number[]): { runs: Pin[][]; chain: Anchor[] } {
  const chain: Anchor[] = [];
  const runs: Pin[][] = [];
  for (const anchor of anchors) {
    const previous = chain.at(-1);
    const ride = previous && printedRide(previous, anchor, cum);
    if (previous && ride === undefined) continue;
    chain.push(anchor);
    const coming = previous ? runs.filter((run) => run.at(-1)!.index === previous.index) : [];
    for (const at of anchor.times) {
      const pin = { index: anchor.index, point: anchor.point, at, published: anchor.named && anchor.printed.has(at) };
      const off = (run: Pin[]) => Math.abs(run.at(-1)!.at + ride! - at);
      const run = coming.reduce<Pin[] | undefined>((best, r) => (off(r) <= SAME_RUN_MIN && (!best || off(r) < off(best)) ? r : best), undefined);
      if (run) {
        coming.splice(coming.indexOf(run), 1);
        run.push(pin);
      } else runs.push([pin]);
    }
  }
  return { runs, chain };
}

/**
 * When a run is at each stop: the road times, shrunk between two pins where the timetable is quicker, and
 * as measured outside them. Where it is slower the bus is not: it stands somewhere, and the
 * timetable does not say where. So the stops between are given the soonest it can be there: early,
 * a reader waits; late, they see it go.
 */
function minutesThrough(pins: Pin[], cum: number[]): number[] {
  return cum.map((seconds, i) => {
    const k = pins.filter((p) => p.index <= i).length - 1;
    const [from, to] = [pins[Math.max(k, 0)], pins[k + 1]];
    const road = (seconds - cum[from.index]) / 60;
    return from.at + (k < 0 || !to ? road : road * Math.min(1, (to.at - from.at) / ((cum[to.index] - cum[from.index]) / 60)));
  });
}

/** The last printed passing is this far, at most, from the one the note of its end is written beside. */
const LAST_LEG_MIN = 30;

/** Every run of a line's direction for one service day, in the order they set off; [] when it does not run. */
export function buildRuns(line: BusLine, directionIndex: number, stops: BusStop[], dayType: DayKind = 'laborable'): ScheduledRun[] {
  const key = `${line.id}|${directionIndex}|${dayType}`;
  const cached = runCache.get(key);
  if (cached) return cached;

  const direction = line.directions[directionIndex];
  const result: ScheduledRun[] = [];
  const pattern = line.services?.find((p) => p.days.includes(dayType));

  if (direction && direction.stops.length >= 2 && (pattern || !line.services?.length)) {
    const byId = new Map(stops.map((s) => [s.id, s]));
    const itsStops = direction.stops.map((id) => byId.get(id));
    const stopNames = direction.stops.map((id, i) => itsStops[i]?.name || id);
    const end = direction.stops.length - 1;
    const cum = cumulativeSeconds(direction, itsStops);

    const anchors: Anchor[] = [];
    const rows = pattern?.rows ?? [];
    const passes = rows.map((row) => timingPointIndex(row, direction.stops, stopNames));
    for (const [i, row] of rows.entries()) {
      const index = passes[i];
      if (index < 0 || anchors.some((a) => a.index === index)) continue;
      // Printed twice, on the way out and on the way back. The table goes as the bus does, so a row is about
      // the way that gets there from the row before.
      if (passes.filter((p) => p === index).length > 1 && !(passes[i - 1] >= 0 && passes[i - 1] < index)) continue;
      const printed = row.times.map(parseTimeToMinutes);
      // With a stated cadence the operator prints only the first and last departure.
      const times = pattern!.headwayMinutes ? expandHeadway(printed[0], printed.at(-1)!, pattern!.headwayMinutes) : printed;
      anchors.push({ index, point: row.timingPoint, times, printed: new Set(printed), named: calledSo(row.timingPoint, stopNames[index]) });
    }
    anchors.sort((a, b) => a.index - b.index);

    const { runs, chain } = pinnedRuns(anchors, cum);
    const starts = new Map<ScheduledRun, number>();
    // Which run each note of an end is about: the last to pass a point before the minute the note is written beside.
    const endOf = new Map<Pin[], { index: number; at?: number; published: boolean }>();
    for (const { time, at, place, stops: there } of pattern?.ends ?? []) {
      const marked = parseTimeToMinutes(time);
      const until = (run: Pin[]) => direction.stops.findIndex((id, i) => i > run.at(-1)!.index && there.includes(id));
      const run = runs
        .filter((r) => r.at(-1)!.at <= marked && marked - r.at(-1)!.at <= LAST_LEG_MIN && until(r) >= 0)
        .reduce<Pin[] | undefined>((best, r) => (!best || r.at(-1)!.at > best.at(-1)!.at ? r : best), undefined);
      if (run) endOf.set(run, { index: until(run), at: at ? parseTimeToMinutes(at) : undefined, published: calledSo(place, stopNames[until(run)]) });
    }

    for (const pins of runs) {
      const stop = endOf.get(pins);
      let from = pins[0].index === chain[0].index ? 0 : pins[0].index;
      // At the first stop and nowhere after it, no bus sets off: the 5.2 gets to Avda. Américas at 13:30 and goes home.
      const goes = pins.length > 1 || pins[0].index === chain.at(-1)!.index;
      let to = stop?.index ?? (goes ? end : pins[0].index);
      if (to <= from) continue;
      if (stop?.at) pins.push({ index: stop.index, point: '', at: stop.at, published: stop.published });
      const out = new Set<number>();
      const [first] = pins;
      for (const { way, stops: there, runs: these } of pattern?.only ?? []) {
        if (way && way !== direction.id) continue;
        const those = direction.stops.flatMap((id, i) => (there.includes(id) ? [i] : []));
        const called = these.find(({ timingPoint, time }) => first.point === timingPoint && first.at === parseTimeToMinutes(time));
        if (!called) those.forEach((i) => out.add(i));
        else if (called.at && those.length) pins.push({ index: those.at(-1)!, point: '', at: parseTimeToMinutes(called.at), published: false });
      }
      pins.sort((a, b) => a.index - b.index);
      // A way that some runs begin or end further on is as long as theirs.
      while (out.has(from)) from++;
      while (out.has(to)) to--;
      const minutes = minutesThrough(pins, out.size ? cumulativeSeconds(direction, itsStops, out) : cum);
      const run: ScheduledRun = {
        lineId: line.id,
        directionId: direction.id,
        minutesByStopIndex: minutes.map((m, i) => (i < from || i > to || out.has(i) ? NaN : m)),
        from,
        to,
        towards: pattern?.only?.find((o) => (!o.way || o.way === direction.id) && o.stops.includes(direction.stops[to]))?.place,
        // A stop is published for a run only when its time is literally in the table for that
        // timing point: headway-filled runs are inferences.
        publishedStopIndices: pins.filter((p) => p.published).map((p) => p.index),
        lastTimingPointIndex: pins.at(-1)!.index,
      };
      starts.set(run, minutes[0]);
      result.push(run);
    }
    // One that starts halfway goes among the others by when it would have left the first stop.
    result.sort((a, b) => starts.get(a)! - starts.get(b)!);

    // No timing point resolves: fall back to the headway between first and last departure,
    // and claim nothing as published. No current direction reaches this; kept for the next.
    if (!chain.length) {
      const first = parseTimeToMinutes(line.firstDeparture);
      let last = parseTimeToMinutes(line.lastDeparture);
      if (last < first) last += MINUTES_PER_DAY;
      const headway = Math.max(10, pattern?.headwayMinutes ?? 30);
      for (let t = first; t <= last; t += headway) {
        result.push({
          lineId: line.id,
          directionId: direction.id,
          minutesByStopIndex: direction.stops.map((_, i) => t + cum[i] / 60),
          from: 0,
          to: end,
          publishedStopIndices: [],
          lastTimingPointIndex: 0,
        });
      }
    }
  }

  runCache.set(key, result);
  return result;
}

const handoverCache = new Map<string, Map<string, number>>();

/**
 * The minute at which each run's marker gives way to the same bus's next leg.
 *
 * A line's two directions are one vehicle turning around, and where the modelled arrival
 * lands after the printed departure of the leg it turns into, the map drew the bus twice.
 * So a run stops being drawn at the earliest opposite-direction departure inside it — never
 * before its last printed timing point, where the clock is still the operator's and such a
 * departure is the other bus of a two-bus line. A departure ends only the run whose arrival
 * it is nearest to, so two markers never vanish into one. Keyed `${directionIndex}|${runIndex}`.
 */
export function handoverMinutes(line: BusLine, stops: BusStop[], dayType: DayKind): Map<string, number> {
  const key = `${line.id}|${dayType}`;
  const cached = handoverCache.get(key);
  if (cached) return cached;

  const legs = line.directions.flatMap((_, dir) =>
    buildRuns(line, dir, stops, dayType).map((run, runIndex) => {
      const t = run.minutesByStopIndex;
      return { key: `${dir}|${runIndex}`, dir, start: t[run.from], end: t[run.to], pinnedUntil: t[run.lastTimingPointIndex] };
    }),
  );

  // successor leg index -> the leg it ends, and how far short of that leg's arrival.
  const claims = new Map<number, { by: number; gap: number }>();
  legs.forEach((leg, i) => {
    let best = -1;
    legs.forEach((other, j) => {
      if (other.dir === leg.dir) return;
      if (!(other.start > leg.start && other.start < leg.end && other.start >= leg.pinnedUntil)) return;
      if (best < 0 || other.start < legs[best].start) best = j;
    });
    if (best < 0) return;
    const gap = leg.end - legs[best].start;
    const held = claims.get(best);
    if (!held || gap < held.gap) claims.set(best, { by: i, gap });
  });

  const result = new Map<string, number>();
  for (const [successor, { by }] of claims) result.set(legs[by].key, legs[successor].start);
  handoverCache.set(key, result);
  return result;
}

/**
 * How long one whole trip takes, read off the run that goes furthest, which honours
 * every printed timing point and every dwell. Summing `legSeconds` was a median of five
 * minutes short. `published` when the operator prints both its ends. `undefined` when no run can
 * be built, so the caller says "no timetable".
 */
export function scheduledDuration(line: BusLine, directionIndex: number, stops: BusStop[]): { minutes: number; published: boolean } | undefined {
  if (!line.directions[directionIndex]) return undefined;
  const runs = (['laborable', 'sabado', 'domingo'] as const).flatMap((kind) => buildRuns(line, directionIndex, stops, kind));
  if (!runs.length) return undefined;
  const { from, to, minutesByStopIndex: at, publishedStopIndices } = runs.reduce((best, run) => (run.to - run.from > best.to - best.from ? run : best));
  return { minutes: Math.round(at[to] - at[from]), published: publishedStopIndices.includes(from) && publishedStopIndices.includes(to) };
}
