/**
 * Where the buses should be, derived from the timetable. Nobody publishes positions for
 * this network, so every one of these is an estimate and is labelled as one on screen.
 */
import { BUS_STOPS, BUS_LINES, stopById } from '../data/transitData';
import { ScheduledBus } from '../types';
import { getDistanceMeters } from './geo';
import { MINUTES_PER_DAY, buildRuns, dayKind, handoverMinutes, lineRunsOn, minutesNow } from './schedule';
import { destinationOf, occupancyAt } from './arrivals';

/**
 * Cumulative metres along a path, per vertex, cached per path. OSM geometry is spaced by
 * shape (8.9 m median, 358 m longest), so advancing per vertex would crawl a roundabout
 * and fling down a straight; distances make the movement match the road.
 */
const pathDistanceCache = new WeakMap<[number, number][], number[]>();

function cumulativeMetres(path: [number, number][]): number[] {
  const cached = pathDistanceCache.get(path);
  if (cached) return cached;
  const out = [0];
  for (let i = 1; i < path.length; i++) out.push(out[i - 1] + getDistanceMeters(path[i - 1][0], path[i - 1][1], path[i][0], path[i][1]));
  pathDistanceCache.set(path, out);
  return out;
}

/** Vertex index whose cumulative distance brackets `metres`, by binary search. */
function vertexAtDistance(cum: number[], metres: number): number {
  let lo = 0;
  let hi = cum.length - 1;
  while (lo < hi - 1) {
    const mid = (lo + hi) >> 1;
    if (cum[mid] <= metres) lo = mid;
    else hi = mid;
  }
  return lo;
}

/** Position along a path, given progress in [0, 1] of its length. */
function pointOnPath(path: [number, number][], progress: number): { lat: number; lng: number; bearing: number } {
  const segments = path.length - 1;
  const cum = cumulativeMetres(path);
  const total = cum[segments];
  const clamped = Math.min(Math.max(progress, 0), 0.9999);

  let segIndex: number;
  let frac: number;
  if (total > 0) {
    const target = clamped * total;
    segIndex = Math.min(vertexAtDistance(cum, target), segments - 1);
    const segLength = cum[segIndex + 1] - cum[segIndex];
    frac = segLength > 0 ? (target - cum[segIndex]) / segLength : 0;
  } else {
    // A degenerate path has no length to divide by: index space, so the caller gets a point and not NaN.
    const exact = clamped * segments;
    segIndex = Math.min(Math.floor(exact), segments - 1);
    frac = exact - segIndex;
  }

  const [lat1, lng1] = path[segIndex];
  const [lat2, lng2] = path[segIndex + 1];
  const toRad = Math.PI / 180;
  const y = Math.sin((lng2 - lng1) * toRad) * Math.cos(lat2 * toRad);
  const x = Math.cos(lat1 * toRad) * Math.sin(lat2 * toRad) - Math.sin(lat1 * toRad) * Math.cos(lat2 * toRad) * Math.cos((lng2 - lng1) * toRad);
  return {
    lat: lat1 + (lat2 - lat1) * frac,
    lng: lng1 + (lng2 - lng1) * frac,
    bearing: Math.round(((Math.atan2(y, x) * 180) / Math.PI + 360) % 360),
  };
}

/**
 * One bus per run that has departed and neither arrived nor handed over to its own return
 * leg (`handoverMinutes`). Outside service hours the fleet is empty, which is what the
 * network looks like at 23:00.
 */
export function getScheduledBuses(now: Date = new Date()): ScheduledBus[] {
  const nowMinutes = minutesNow(now);
  const today = dayKind(now);
  const buses: ScheduledBus[] = [];

  for (const line of BUS_LINES) {
    if (!lineRunsOn(line, today)) continue;
    const handover = handoverMinutes(line, BUS_STOPS, today);

    line.directions.forEach((direction, dirIndex) => {
      // Without the geometry chunk a bus still has a schedule and a next stop; it just sits on that stop.
      const path = direction.pathCoordinates;
      const hasGeometry = path && path.length >= 2 && direction.stopPathIndex?.length === direction.stops.length;

      buildRuns(line, dirIndex, BUS_STOPS, today).forEach((run, runIndex) => {
        const times = run.minutesByStopIndex;
        const start = times[run.from];
        const end = times[run.to];
        if (end <= start) return;

        // Same day arc, so a run that crosses midnight still counts.
        let t = nowMinutes;
        if (start > MINUTES_PER_DAY - 1 && t < start - MINUTES_PER_DAY / 2) t += MINUTES_PER_DAY;
        // Half-open: a run at its last stop has arrived, and once the return leg it feeds has left, this marker is that bus's past.
        const drawnUntil = handover.get(`${dirIndex}|${runIndex}`) ?? end;
        if (t < start || t >= drawnUntil) return;

        // Progress follows the scheduled passing times, so the bus slows where the timetable says.
        let stopIndex = run.from;
        const after = (i: number) => {
          do i++; while (!Number.isFinite(times[i]) && i < run.to);
          return i;
        };
        let nextIndex = after(stopIndex);
        while (nextIndex < run.to && times[nextIndex] < t) [stopIndex, nextIndex] = [nextIndex, after(nextIndex)];
        const legStart = times[stopIndex];
        const legEnd = times[nextIndex];
        const legFrac = legEnd > legStart ? (t - legStart) / (legEnd - legStart) : 0;

        const nextStopId = direction.stops[nextIndex];
        const nextStop = stopById(nextStopId);

        let pos: { lat: number; lng: number; bearing: number };
        if (hasGeometry) {
          const idx = direction.stopPathIndex;
          const pathStart = idx[stopIndex] ?? 0;
          const pathEnd = idx[nextIndex] ?? path.length - 1;
          // The leg's progress in metres of road, not vertices.
          const cum = cumulativeMetres(path);
          const total = cum[cum.length - 1];
          const metres = cum[pathStart] + (cum[pathEnd] - cum[pathStart]) * legFrac;
          pos = pointOnPath(path, total > 0 ? metres / total : 0);
        } else {
          const from = stopById(direction.stops[stopIndex]);
          const to = nextStop || from;
          if (!from || !to) return;
          pos = { lat: from.lat + (to.lat - from.lat) * legFrac, lng: from.lng + (to.lng - from.lng) * legFrac, bearing: 0 };
        }

        buses.push({
          id: `${line.id}-${direction.id}-${runIndex}`,
          lineId: line.id,
          lineNumber: line.number,
          lineColor: line.color,
          direction: direction.id,
          destination: destinationOf(direction, run),
          currentLat: pos.lat,
          currentLng: pos.lng,
          bearing: pos.bearing,
          nextStopId,
          nextStopName: nextStop ? nextStop.name : direction.destination,
          occupancy: occupancyAt(t),
        });
      });
    });
  }
  return buses;
}

/**
 * The stops of a way that the timetable has a bus heading to, in the order a reader looking for
 * one wants them: down the list; or, with the way opened from a stop on it, first the bus coming
 * toward that stop, then those further back, then those already past it. The first in the list
 * was a bus that had left the reader behind as often as one on its way to them.
 */
export function busStopsInOrder(stops: string[], heading: ReadonlySet<string>, fromIndex = -1): string[] {
  const marked = stops.flatMap((id, i) => (heading.has(id) ? [{ id, i }] : []));
  if (fromIndex < 0) return marked.map((m) => m.id);
  const coming = marked.filter((m) => m.i <= fromIndex).reverse();
  const gone = marked.filter((m) => m.i > fromIndex);
  return [...coming, ...gone].map((m) => m.id);
}
