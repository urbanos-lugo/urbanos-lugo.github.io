/**
 * Factual summaries derived from the shipped network dataset (never invented).
 * Pure functions, no React.
 */
import { BUS_LINES, BUS_STOPS } from '../data/transitData';
import type { BusLine } from '../types';
import { LUGO_LANDMARKS, getNearbyLines } from './places';
import { buildRuns, formatMinutes, lineRunsOn } from './schedule';

export type KeyDestination = 'hula' | 'campus' | 'train' | 'busStation';

const DESTINATION_MATCH: Record<Exclude<KeyDestination, 'busStation'>, (name: string, zone?: string) => boolean> = {
  hula: (name, zone) => /\bHULA\b/i.test(name) || /\bHULA\b/i.test(zone ?? ''),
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

/** Lines whose published timetable runs on Sundays and public holidays. */
export function sundayLines(): BusLine[] {
  return BUS_LINES.filter((line) => lineRunsOn(line, 'domingo'));
}

/** Earliest and latest published terminus departure across the whole network. */
export function publishedServiceSpan(): { first: string; last: string } {
  let min = Infinity;
  let max = -Infinity;
  for (const line of BUS_LINES) {
    for (const kind of ['laborable', 'sabado', 'domingo'] as const) {
      for (let dir = 0; dir < line.directions.length; dir++) {
        for (const run of buildRuns(line, dir, BUS_STOPS, kind)) {
          const start = run.minutesByStopIndex[0];
          if (start === undefined) continue;
          if (start < min) min = start;
          if (start > max) max = start;
        }
      }
    }
  }
  return {
    first: Number.isFinite(min) ? formatMinutes(min) : '00:00',
    last: Number.isFinite(max) ? formatMinutes(max) : '00:00',
  };
}

/** Short label for a line in FAQ link lists, keeping the 11's variants distinct. */
export const faqLineLabel = (line: BusLine): string =>
  line.id.startsWith(`${line.number}-`) ? `${line.number} (${line.id.slice(line.number.length + 1)})` : line.number;
