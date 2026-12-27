/**
 * Factual summaries derived from the shipped network dataset (never invented).
 * Pure functions, no React.
 */
import { BUS_LINES, BUS_STOPS } from '../data/transitData';
import type { BusLine, DayKind } from '../types';
import { LUGO_LANDMARKS, getNearbyLines } from './places';
import { reaches } from './arrivals';
import { buildRuns, formatMinutes, lineRunsOn } from './schedule';

export type KeyDestination = 'hula' | 'campus' | 'train' | 'busStation';

const DESTINATION_MATCH: Record<Exclude<KeyDestination, 'busStation'>, (name: string, zone?: string) => boolean> = {
  // The main entrance, as the answer says: the HULA zone and "(dir. HULA)" also take in the Fonsagrada road and Barbaín.
  hula: (name) => /^HULA \(Ent\. Principal\)/i.test(name),
  campus: (name, zone) => /Campus|Veterinaria/i.test(name) || zone === 'Campus',
  train: (name) => /Conde Fontao|FFCC/i.test(name),
};

/** Lines that serve a key Lugo destination, in the dataset's own line order. */
export function linesForDestination(key: KeyDestination): BusLine[] {
  if (key === 'busStation') {
    const landmark = LUGO_LANDMARKS.find((l) => /Estación de Autobuses/i.test(l.name));
    if (!landmark) return [];
    const served = new Set(getNearbyLines(landmark.lat, landmark.lng, 150).map((x) => x.line.id));
    return BUS_LINES.filter((line) => served.has(line.id));
  }
  const match = DESTINATION_MATCH[key];
  const stopIds = new Set(BUS_STOPS.filter((s) => match(s.name, s.zone)).map((s) => s.id));
  return BUS_LINES.filter((line) => line.directions.some((d) => d.stops.some((id) => stopIds.has(id))));
}

/** The hospital's main entrance: one pole, for the buses that arrive and the ones that leave. */
export const HULA_STOP = BUS_STOPS.find((s) => DESTINATION_MATCH.hula(s.name))!;
/** The hospital as the planner knows it. */
export const HULA_PLACE = LUGO_LANDMARKS.find((l) => l.zone === 'HULA')!.name;

/**
 * Every bus at the hospital's main entrance on a kind of day, the ones that get there (`to`) or the
 * ones that leave (`from`), by line and direction, and which times the operator prints for that
 * pole. The 11 to Bóveda calls halfway, so both its directions arrive and both leave: it is where
 * the pole falls that decides, not the direction's name. One with none that day keeps its row, empty.
 */
export function hospitalTimes(way: 'to' | 'from', kind: DayKind) {
  return linesForDestination('hula').flatMap((line) =>
    line.directions.flatMap((direction, index) => {
      const stop = direction.stops.indexOf(HULA_STOP.id);
      if (stop < 0 || stop === (way === 'to' ? 0 : direction.stops.length - 1)) return [];
      const times = buildRuns(line, index, BUS_STOPS, kind)
        // Not every 11 to Bóveda goes in by the hospital, and a run that ends there takes nobody from it.
        .filter((run) => reaches(run, stop) && (way === 'to' || run.to > stop))
        .map((run) => ({ at: run.minutesByStopIndex[stop], published: run.publishedStopIndices.includes(stop) }))
        .sort((a, b) => a.at - b.at);
      return { line, direction, times };
    }),
  );
}

/** Lines whose published timetable runs on Sundays and public holidays. */
export function sundayLines(): BusLine[] {
  return BUS_LINES.filter((line) => lineRunsOn(line, 'domingo'));
}

/**
 * When the first bus of the whole network sets off and the last one, a ~ before one worked out
 * rather than read off the timetable. In December 2026 the earliest was derived (a line whose
 * timetable starts well past its terminus) and went out unmarked, under a name that said "published".
 */
export function serviceSpan(): { first: string; last: string } {
  let min = { at: Infinity, published: true };
  let max = { at: -Infinity, published: true };
  for (const line of BUS_LINES) {
    for (const kind of ['laborable', 'sabado', 'domingo'] as const) {
      for (let dir = 0; dir < line.directions.length; dir++) {
        for (const run of buildRuns(line, dir, BUS_STOPS, kind)) {
          const start = run.minutesByStopIndex[run.from];
          const published = run.publishedStopIndices.includes(run.from);
          // At a tie a published time wins: it is the same minute, and that one is a fact.
          if (start < min.at || (start === min.at && published)) min = { at: start, published };
          if (start > max.at || (start === max.at && published)) max = { at: start, published };
        }
      }
    }
  }
  const shown = ({ at, published }: { at: number; published: boolean }) => (Number.isFinite(at) ? `${published ? '' : '~'}${formatMinutes(at)}` : '00:00');
  return { first: shown(min), last: shown(max) };
}

/** Short label for a line in FAQ link lists, keeping the 11's variants distinct. */
export const faqLineLabel = (line: BusLine): string =>
  line.id.startsWith(`${line.number}-`) ? `${line.number} (${line.id.slice(line.number.length + 1)})` : line.number;
