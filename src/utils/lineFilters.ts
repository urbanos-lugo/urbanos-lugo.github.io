/**
 * Which lines the list's filters keep: when they run (today, or with a run on the road now by the
 * timetable), their kind, near the reader, and named by an operator notice in force. Each filter
 * narrows the others; the counts beside each choice are the same function asked with that choice.
 */
import type { BusLine, ServiceAlert } from '../types';
import { namesLine } from './operatorNotices';
import { changesNow, type NoticeChanges } from './noticeChanges';
import { linesForDestination } from './networkFacts';
import { getNearbyLines, type NearbyLine } from './places';
import { dayKind, lineRunsOn } from './schedule';
import { getScheduledBuses } from './vehicles';

/** A walk taken to catch a line: the boards' «other lines near» use the same 400 m. */
export const NEAR_LINE_RADIUS_M = 400;

export type LineWhen = 'all' | 'today' | 'now';
export interface LineFilter {
  when: LineWhen;
  category: string;
  near: boolean;
  notices: boolean;
}
export const ALL_LINES: LineFilter = { when: 'all', category: 'all', near: false, notices: false };

export const isFiltered = (filter: LineFilter): boolean => filter.when !== 'all' || filter.category !== 'all' || filter.near || filter.notices;

/** What the filters are measured against, worked out once for a moment and a place. */
export interface LineFacts {
  today: Set<string>;
  /** Lines the timetable has a run of on the road: read from the schedule, never measured. */
  now: Set<string>;
  notices: Set<string>;
  /** Each line with a stop within the radius of the reader, nearest first; null until located. */
  near: Map<string, NearbyLine> | null;
}

export function lineFacts(
  lines: BusLine[],
  now: Date,
  notices: ServiceAlert[],
  changes: NoticeChanges | null,
  here: { lat: number; lng: number } | null,
  scheduledBuses?: readonly { lineId: string }[],
): LineFacts {
  const kind = dayKind(now);
  const today = changesNow(changes, now);
  const named = (line: BusLine) =>
    notices.some((alert) => (alert.sections ?? []).some((section) => namesLine(section, line))) ||
    !!today?.lines.some((change) => change.line === line.number || change.line === line.id);
  return {
    today: new Set(lines.filter((line) => lineRunsOn(line, kind)).map((line) => line.id)),
    now: new Set((scheduledBuses ?? getScheduledBuses(now)).map((bus) => bus.lineId)),
    notices: new Set(lines.filter(named).map((line) => line.id)),
    near: here ? new Map(getNearbyLines(here.lat, here.lng, NEAR_LINE_RADIUS_M).map((near) => [near.line.id, near])) : null,
  };
}

/** The hospital's lines are the ones that stop there: the 11 to Bóveda does, and is kept as rural too. */
const HOSPITAL = new Set(linesForDestination('hula').map((line) => line.id));

const keeps = (line: BusLine, filter: LineFilter, facts: LineFacts): boolean =>
  (filter.when === 'all' || facts[filter.when].has(line.id)) &&
  (filter.category === 'all' || line.category === filter.category || (filter.category === 'hospital' && HOSPITAL.has(line.id))) &&
  (!filter.near || !!facts.near?.has(line.id)) &&
  (!filter.notices || facts.notices.has(line.id));

/** The lines kept, in the list's order; near the reader, the nearest stop first. */
export function filterLines(lines: BusLine[], filter: LineFilter, facts: LineFacts): BusLine[] {
  const kept = lines.filter((line) => keeps(line, filter, facts));
  const near = facts.near;
  return filter.near && near ? kept.sort((a, b) => near.get(a.id)!.walkMeters - near.get(b.id)!.walkMeters) : kept;
}
