/**
 * One runnable check per bug that was real once: `npm test`. A regression fails here
 * rather than in the browser, and each check names the bug it guards against.
 */
import assert from 'assert';
import { readFileSync, readdirSync, existsSync, mkdtempSync, mkdirSync, writeFileSync, rmSync, openSync, closeSync } from 'fs';
import { spawn } from 'child_process';
import { createContext, runInContext } from 'vm';
import { request as httpRequest } from 'http';
import { createServer as createNetServer } from 'net';
import { networkInterfaces, tmpdir } from 'os';
import { brotliCompressSync, brotliDecompressSync } from 'zlib';
import { join, dirname, sep } from 'path';
import { fileURLToPath } from 'url';
import { BUS_STOPS, BUS_LINES, stopName } from '../src/data/transitData';
import { MAX_OPERATOR_REQUESTS_PER_MINUTE, CACHE_TTL_MS as OPERATOR_CACHE_MS, operatorTimesForStop, operatorTimesResponse, parseOperatorTimes } from '../src/services/operatorTimes';
import { dayWord, daysLabel, dueWord, frequencyLabel } from '../src/utils/serviceLabels';
import { CSP_HEADER, CSP_META, THEME_INIT_HASH } from '../src/security/csp';
import { TEXT_FACE, THEME_INIT_SOURCE } from '../src/security/themeInit';
import { apiUrl } from '../src/services/apiUrl';
import { createHash } from 'node:crypto';
import { buildSync } from 'esbuild';
import { REPO_URL } from '../src/project';
import { LINE_PAGES, ROOT_HEAD, SITE_LANGS, SITE_PATHS, breadcrumbData, canonicalUrl, pageHead, pageHtml, robotsTxt, siteHeadTags, siteUrl, sitemapXml, structuredData, websiteData } from '../src/seo';
import { HULA_PLACE, HULA_STOP, faqLineLabel, hospitalTimes, linesForDestination, serviceSpan, sundayLines } from '../src/utils/networkFacts';
import { CACHE_TTL_MS as ALERTS_CACHE_MS, MIN_OUTBOUND_INTERVAL_MS as ALERTS_MIN_OUTBOUND_MS, extractAlertsFromHtml, extractConcelloNotices } from '../src/services/alertSyncService';
import { clockDriftFromTimetable, lugoOffsetByRule } from '../src/utils/clock';
import { MAX_QUERY_LENGTH, calculateRelevanceScore, matchesQuery, matchesWordsEitherWay, normalizeText, withinEditDistance } from '../src/utils/searchUtils';
import PLACES from '../src/data/places.json';
import OFFICIAL_PLACES from '../src/data/official-places.json';
import { mergePlaces, tidyName } from './importPlaces';
import { decodePoints, tileId } from './pmtiles';
import { RANGES, TILES, unfit } from './importTiles';
import STREETS from '../src/data/streets.json';
import ADDRESSES from '../src/data/addresses.json';
import { asAddress, findDoor, type AddressStreet } from '../src/utils/addresses';
import { parishOf, sameStreet, tidyName as tidyStreet } from './importAddresses';
import { LANGS, translations } from '../src/i18n';
import type { DayKind, RoutePlanResult, ServiceAlert, TripSegment } from '../src/types';
import { legStops, tripProgress, rememberPassed, AT_STOP_RADIUS_M, MISSED_AFTER_MIN, BOARDING_SOON_MIN, boardingIsNow, startTrip, advanceTrip, tripPhase, currentLeg, legTimes, shouldAskIfMissed, confirmBoarded, missedBus, packTrip, unpackTrip, TRIP_KEPT_MIN } from '../src/utils/tripProgress';
import { ALARM_RADIUS_M, notify, subscribePosition, watchForStop } from '../src/services/stopAlarm';
import { poleCode, FARES, linesByNumber } from '../src/data/transitData';
import { parseSchedule } from './importOfficialData';
import { STALE_AFTER_MS, isSnapshotStale } from '../src/utils/snapshotAge';
import { MAX_PER_WINDOW, MAX_PLANS_PER_WINDOW, rateLimit } from '../src/security/rateLimit';
import { RECENT_ROUTES, remembered, toggled } from '../src/hooks/useStoredList';
import { SNAPSHOT_AFTER_MS, datedNotices, readSnapshot } from '../src/hooks/useServiceAlerts';
import { readOperatorTimes } from '../src/hooks/useOperatorTimes';
import { noticeLink } from '../src/utils/operatorNotices';
import { atStop, changesNow, forecastEnd, matchStop, noticeOver, outlivedForecast, pastTimetable, readNoticeChanges, runsAt, runsUntil, serviceDay, setsOff, stopSkipper, underNotice, type NoticeChanges } from '../src/utils/noticeChanges';
import { ALL_LINES, NEAR_LINE_RADIUS_M, filterLines, isFiltered, lineFacts } from '../src/utils/lineFilters';
import { escapeHtml, plainText } from '../src/utils/html';
import { lineBySlug, savedFromLink, savedLink, screenFromLink, tripSearch } from '../src/utils/links';
import { badgeHtml } from '../src/components/Map/popupHtml';
import { STORAGE_KEYS, readJson, readString, writeJson, writeString } from '../src/utils/storage';
import { HULA, LANG_PREFIX, PATHS, SLUGS, isCrawler, lineSlug, parsePath, pathFor, pickLang } from '../src/routes';
import { fetchWalkingPath, hopFromOrigin, walkHopKey, walkHopsOf, type WalkPaths } from '../src/services/walkingPath';
import { correctionFor, measuredSteps, rankMeasured, withMeasuredWalk } from '../src/components/planner/walkCorrection';
import { projectOnto, routeOnFoot } from '../src/utils/walkRouter';
import { AROUND_LUGO, TILE_ZOOMS, accuracyCircle, headingFromOrientation, metresBetween, roadFor, turnToward } from '../src/utils/geo';
import { giveWay, nameAt, nameBox, namedAt, placeNames, placeOn, sideOf } from '../src/components/Map/nameLayout';
import { DRAW } from '../src/components/Map/palette';
import { syncOfficialAlerts } from '../src/services/alertSyncService';
import { HOLIDAY_YEARS, buildRuns, dayKind, daysUntilKind, expandHeadway, handoverMinutes, isHoliday, isWithinServiceWindow, lineRunsOn, parseTimeToMinutes, formatMinutes, isoDay, anchorIndex, nextRunAt, scheduledDuration, timingPointIndex } from '../src/utils/schedule';
import { MAX_BODY_BYTES, readCapped } from '../src/services/readCapped';
import { MAX_FEEDBACK_BODY_BYTES, MAX_FEEDBACK_PER_IP, formatFeedbackIssue, resetFeedbackRateLimit, submitFeedback } from '../src/services/feedback';
import festivos from '../src/data/festivos.json';
import { holidaysDue } from './checkHolidaysAhead';
import { noticesReviewDue } from './checkNoticesReviewed';
import { tilesRenewalDue } from './checkTilesRenewed';
import { refusedToEveryone } from './checkParsersUnchanged';
import { NOTICE_META } from '../src/data/structuralNotices';
import { poleToRecord } from './importStopAmenities';
import { PLACED_AT_OSM, POLE_SEEN_AT_OSM, at, councilRow } from './lib';
import { suggestionsFor } from '../src/components/planner/PlaceField';
import { byRank, fareFor, planTrips, MAX_HEADLINE_WALK_MIN, MAX_OPTIONS, TRANSFER_BUFFER_MIN, TRANSFER_BUFFER_ESTIMATED_MIN, WALK_MUST_BEAT_BUS_BY_MIN } from '../src/utils/planner';
import { answerJob, rejoin } from '../src/utils/plannerJob';
import { estimateWalk, getNearbyStops, rankLandmarks, rankSites, NEARBY_STOP_LIMIT_METRES, getNearestStopToCoords, findStop, resolveLocationQuery, QUICK_DESTINATIONS, LUGO_LANDMARKS, lineZones, mainZones, warmSearch, knowDoors, addressesLoaded, loadAddresses, usedSites, NOTHING_USED, pointName, pointQuery, doorFor } from '../src/utils/places';
import { packAlerts, unpackAlerts } from '../src/utils/boardAlerts';
import { busKey, destinationOf, directionBoardingAt, dueWatches, getArrivalsForStop, getNextLineDeparture, networkAtRest, nextRun, nextServiceAtStop, rowKeys, timingPointStopCount, watchLeadFrom } from '../src/utils/arrivals';
import { busStopsInOrder, getScheduledBuses } from '../src/utils/vehicles';
import { squaresOf } from './importSquares';
import { getDistanceMeters } from '../src/utils/geo';
import { hydrateGeometry } from './hydrateGeometry';
import { overpass, stitch } from './osm';
import { rideTimeReport } from './validateRideTimes';

hydrateGeometry();

/**
 * Every gate is offline and deterministic (CLAUDE.md), and this file runs on every push.
 * A check that reaches somebody else's server is refused here and noted, so one swallowed
 * by a catch still fails at the end; checks that need an answer stub fetch and put this back.
 */
const reachedOut: string[] = [];
globalThis.fetch = (async (input: unknown) => {
  reachedOut.push(String(input));
  throw new Error(`the suite tried to reach ${String(input)}; every gate runs offline`);
}) as typeof fetch;

/** The repository root, and a file under it. */
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (path: string) => readFileSync(join(root, path), 'utf8');


/**
 * `pnpm test` runs copies of this file side by side (tools/runTests.ts), and each copy runs a
 * check only if it is the first to claim it, by creating that check's file in the folder they
 * share: the copy held up by a slow check falls behind and the others take the rest. Alone,
 * with no folder, a copy runs every check.
 */
const claims = process.env.TEST_CLAIMS;
let checks = 0;
let declared = 0;
/** Checks that read one costly sample go to one copy together, or each copy works it out. */
const groups = new Map<string, boolean>();
const claim = (together?: string): number => {
  const index = declared++;
  if (!claims) return index;
  // Another copy failed: finish the check in hand, start nothing new.
  if (existsSync(join(claims, 'stop'))) return -1;
  if (together && groups.has(together)) return groups.get(together) ? index : -1;
  let mine = true;
  try {
    closeSync(openSync(join(claims, together ?? String(index)), 'wx'));
  } catch {
    mine = false;
  }
  if (together) groups.set(together, mine);
  return mine ? index : -1;
};
/** A split run is told which check a copy started, to name the one that failed. */
const starting = (index: number, name: string) => {
  if (claims) console.log(`run\t${index}\t\t${name}`);
  return performance.now();
};
const passed = (index: number, name: string, since: number) => {
  checks++;
  console.log(claims ? `ok\t${index}\t${Math.round(performance.now() - since)}\t${name}` : `  ok  ${name}`);
};
const ok = (name: string, fn: () => void, together?: string) => {
  const index = claim(together);
  if (index < 0) return;
  const since = starting(index, name);
  fn();
  passed(index, name, since);
};

/** Same, for the handful of checks that have to await something. */
const okAsync = async (name: string, fn: () => Promise<void>) => {
  const index = claim();
  if (index < 0) return;
  const since = starting(index, name);
  await fn();
  passed(index, name, since);
};

console.log('\nsearch');

ok('regex metacharacters in a query do not throw', () => {
  for (const q of ['avda [', 'C+', 'muralla*', 'a(b', '\\', '^$', 'a{2,']) {
    calculateRelevanceScore('Avda. Coruña 102', '515', 's22', q, 'Avenida da Coruña');
  }
});

ok('accents and abbreviations still match', () => {
  // The council writes «Rolda da Muralla» and the operator «Rda.» and «Ronda»: asked for in Galician, nothing was found.
  for (const stop of BUS_STOPS.filter((b) => /^Rda\. Muralla/.test(b.name))) assert(calculateRelevanceScore(stop.name, stop.code ?? '', stop.id, 'Rolda da Muralla', '') > 0, `«Rolda da Muralla» does not find ${stop.name}`);
  assert(normalizeText('Rúa Muralla') === 'rua muralla');
  assert(calculateRelevanceScore('Avda. Coruña 102', '515', 's22', 'coruna', '') > 0);
  assert(calculateRelevanceScore('Rda. Muralla 56 (Sindicatos)', '101', 's19', 'ronda muralla', '') > 0);
});

console.log('\ndata integrity');

ok('the dataset holds 429 stops, 24 lines and 275 poles with a printed code', () => {
  // A silent change in a count is the failure this dataset has (CLAUDE.md): a generator that
  // drops a line or loses the codes still builds, and every other check passes on less.
  // A real change to the network changes these numbers here, on purpose, with the README.
  assert.strictEqual(BUS_STOPS.length, 429, 'stops');
  assert.strictEqual(BUS_LINES.length, 24, 'lines');
  assert.strictEqual(BUS_STOPS.filter((s) => poleCode(s)).length, 275, 'poles with a printed code');
});

ok('stop ids and codes are unique', () => {
  const ids = new Set<string>();
  const codes = new Set<string>();
  for (const s of BUS_STOPS) {
    assert(!ids.has(s.id), `duplicate stop id ${s.id}`);
    assert(!codes.has(s.code), `duplicate stop code ${s.code} (${s.name})`);
    ids.add(s.id);
    codes.add(s.code);
  }
});

ok('every stop an itinerary lists exists', () => {
  const ids = new Set(BUS_STOPS.map((s) => s.id));
  for (const line of BUS_LINES) {
    for (const dir of line.directions) {
      for (const sid of dir.stops) {
        assert(ids.has(sid), `${line.id}/${dir.id} references missing stop ${sid}`);
      }
    }
  }
});

ok('every stop and line carries the fields the app reads', () => {
  // The generated JSON is imported with a cast, so a field the generator stops emitting
  // reaches the app as undefined and throws far from the cause. Check the shape once, here.
  for (const stop of BUS_STOPS) {
    assert(typeof stop.id === 'string' && stop.id, `a stop has no id`);
    assert(typeof stop.name === 'string' && stop.name, `${stop.id} has no name`);
    assert(Number.isFinite(stop.lat) && Number.isFinite(stop.lng), `${stop.id} has no position`);
    assert(Array.isArray(stop.lines), `${stop.id} has no lines array`);
  }
  for (const line of BUS_LINES) {
    assert(typeof line.id === 'string' && line.id, 'a line has no id');
    assert(typeof line.number === 'string' && line.number, `${line.id} has no number`);
    assert(typeof line.color === 'string' && line.color, `${line.id} has no colour`);
    assert(Array.isArray(line.directions) && line.directions.length > 0, `${line.id} has no directions`);
    for (const direction of line.directions) {
      assert(Array.isArray(direction.stops), `${line.id}/${direction.id} has no stops array`);
      assert(typeof direction.destination === 'string', `${line.id}/${direction.id} has no destination`);
    }
  }
});

ok('stop.lines and the itineraries agree in both directions', () => {
  const served = new Map<string, Set<string>>();
  for (const line of BUS_LINES) {
    for (const dir of line.directions) {
      for (const sid of dir.stops) {
        if (!served.has(sid)) served.set(sid, new Set());
        served.get(sid)!.add(line.id);
      }
    }
  }
  for (const s of BUS_STOPS) {
    const actual = [...(served.get(s.id) || [])].sort().join(',');
    const claimed = [...s.lines].sort().join(',');
    assert(actual === claimed, `${s.id} (${s.name}) claims [${claimed}] but is served by [${actual}]`);
  }
});

ok('no stop repeats within one direction', () => {
  for (const line of BUS_LINES) {
    for (const dir of line.directions) {
      const seen = new Set<string>();
      for (const sid of dir.stops) {
        assert(!seen.has(sid), `${line.id}/${dir.id} visits ${sid} twice`);
        seen.add(sid);
      }
    }
  }
});

ok('route geometry follows the streets, not straight lines', () => {
  for (const line of BUS_LINES) {
    for (const dir of line.directions) {
      if (!dir.stopPathIndex?.length) continue;
      // A straight-line polyline has one point per stop; a snapped one has many more.
      assert(dir.pathCoordinates.length > dir.stops.length * 3, `${line.id}/${dir.id} has only ${dir.pathCoordinates.length} points for ${dir.stops.length} stops`);
      assert(dir.stopPathIndex.length === dir.stops.length, `${line.id}/${dir.id} stopPathIndex length mismatch`);
    }
  }
});

ok('a stop never sits further along the route than the next one', () => {
  // Snapping each stop to its nearest vertex anywhere on the polyline broke where a route
  // uses a street twice: the stop matched the other pass and the bus was drawn backwards.
  for (const line of BUS_LINES) {
    for (const dir of line.directions) {
      if (!dir.stopPathIndex?.length) continue;
      // On the usual road and on the one only some runs take, and every stop on one of the two.
      const roads = [{ path: dir.pathCoordinates, stopPathIndex: dir.stopPathIndex }, ...(dir.branch ? [dir.branch] : [])];
      for (const { path, stopPathIndex } of roads) {
        const on = stopPathIndex.flatMap((v, i) => (v < 0 ? [] : [{ v, i }]));
        on.slice(1).forEach(({ v, i }, k) => assert(v >= on[k].v, `${line.id}/${dir.id}: stop ${i} sits at vertex ${v}, behind stop ${on[k].i} at ${on[k].v}`));
        assert(on.at(-1)!.v <= path.length - 1, `${line.id}/${dir.id} indexes a vertex the polyline does not have`);
      }
      dir.stops.forEach((id, i) => assert(roads.some(({ stopPathIndex }) => stopPathIndex[i] >= 0), `${line.id}/${dir.id}: ${stopName(id)} is on no road drawn for it`));
    }
  }
});

ok('a drawn bus moves at a steady pace, not vertex by vertex', () => {
  // Surveyed vertices are spaced by shape (8.9 m median, 358 m longest); a bus advanced
  // per vertex crawled round roundabouts and flew down straights. Progress is in metres.
  hydrateGeometry();
  const base = new Date(2026, 7, 20, 9, 0, 0);
  const tracks = new Map<string, { lat: number; lng: number }[]>();
  for (let s = 0; s < 300; s += 10) {
    for (const bus of getScheduledBuses(new Date(base.getTime() + s * 1000))) {
      if (!tracks.has(bus.id)) tracks.set(bus.id, []);
      tracks.get(bus.id)!.push({ lat: bus.currentLat, lng: bus.currentLng });
    }
  }

  let checked = 0;
  for (const [id, points] of tracks) {
    if (points.length < 25) continue;
    const steps = points
      .slice(1)
      .map((p, i) => getDistanceMeters(points[i].lat, points[i].lng, p.lat, p.lng))
      .filter((d) => d > 0.01)
      .sort((a, b) => a - b);
    if (steps.length < 15) continue;
    checked++;
    const ratio = steps[steps.length - 1] / steps[Math.floor(steps.length / 2)];
    assert(ratio < 5, `${id} jumps ${ratio.toFixed(1)}x its median step between ticks`);
  }
  assert(checked > 5, `only ${checked} buses had enough samples to judge`);
});

ok('every drawn bus stays on its own route', () => {
  // The end of the chain the two checks above protect: sample the fleet through the day
  // and make sure no vehicle is placed off the polyline it belongs to. Measured to the line,
  // not to its nearest vertex: on 2 November 2026 a bus on the 5.1, on its route, was 61 m
  // from both ends of a straight 161 m piece, and a 60 m limit to the vertices failed it.
  for (const hour of [8, 11, 14, 17, 20]) {
    const now = new Date(2026, 7, 20, hour, 25);
    const fleet = getScheduledBuses(now);
    assert(fleet.length > 0, `no buses at ${hour}:25`);
    for (const bus of fleet) {
      const line = BUS_LINES.find((l) => l.id === bus.lineId)!;
      const dir = line.directions.find((d) => d.id === bus.direction)!;
      const nearest = Math.min(
        ...[dir.pathCoordinates, dir.branch?.path ?? []].flatMap((path) => path.slice(1).map(([lat, lng], i) => {
          const p = projectOnto(bus.currentLat, bus.currentLng, path[i][0], path[i][1], lat, lng);
          return getDistanceMeters(p.lat, p.lng, bus.currentLat, bus.currentLng);
        })),
      );
      assert(nearest < 5, `line ${bus.lineNumber} is ${Math.round(nearest)} m off its route at ${hour}:25`);
    }
  }
});

ok('a square on the map is an area named as one, centred over all its parts', () => {
  // The tiles carry a square only as its edge, so its name read as the next street's; the
  // map draws each at the centre importSquares.ts works out from OSM's areas.
  const box = (lat: number, lon: number, d: number) => [
    { lat, lon },
    { lat, lon: lon + d },
    { lat: lat + d, lon: lon + d },
    { lat: lat + d, lon },
    { lat, lon },
  ];
  const squares = squaresOf([
    { type: 'way', id: 1, tags: { place: 'square', name: 'O Recanto' }, geometry: box(43, -7.56, 0.001) },
    { type: 'way', id: 2, tags: { highway: 'pedestrian', name: 'Praza Aberta' }, geometry: box(43, -7.56, 0.001).slice(0, 3) },
    { type: 'way', id: 3, tags: { leisure: 'park', name: 'Parque Pequeno' }, geometry: box(43.01, -7.56, 0.001) },
    { type: 'way', id: 4, tags: { highway: 'pedestrian', area: 'yes', name: 'Praza Partida' }, geometry: box(43.02, -7.56, 0.001) },
    { type: 'way', id: 5, tags: { leisure: 'park', name: 'Praza Partida' }, geometry: box(43.02, -7.558, 0.002) },
  ]);
  const names = squares.map((s) => s.name);
  assert(names.join() === 'O Recanto,Praza Partida', `kept ${names.join(', ')}: an open line or a park not named as a square got in, or a place=square was dropped`);
  const split = squares[1];
  // Parts of 1 and 4 units of area, centred at (43.0205, -7.5595) and (43.021, -7.557): weighted,
  // 43.0209, -7.5575; the halfway point would be 43.02075, -7.55825.
  assert(Math.abs(split.lat - 43.0209) < 0.00002 && Math.abs(split.lng - -7.5575) < 0.00002, `a square in two parts is centred at ${split.lat}, ${split.lng}`);
});

ok('"go to the bus" goes first to the bus coming toward the stop the line was opened from', () => {
  // The button in a line visits the rows the timetable marks with a bus. Opened from a stop, the
  // first of them down the list was as often a bus that had already left the reader behind.
  const stops = ['a', 'b', 'c', 'd', 'e', 'f'];
  const heading = new Set(['a', 'c', 'e']);
  const order = (from?: number) => busStopsInOrder(stops, heading, from).join();
  assert(order() === 'a,c,e', `with no stop to read from, not down the list: ${order()}`);
  assert(order(3) === 'c,a,e', `from d, not the nearest bus behind it first, then further back, then past it: ${order(3)}`);
  assert(order(4) === 'e,c,a', `from e, not the bus arriving there first: ${order(4)}`);
  assert(order(0) === 'a,c,e', `from the terminus, not the one there and then down the list: ${order(0)}`);
  assert(busStopsInOrder(stops, new Set(), 3).length === 0, 'a bus where the timetable puts none');
});

ok('measured leg distances are at least the straight-line distance', () => {
  // A road cannot be shorter than the straight line, but published stop coordinates sit a
  // median of 7 m off the route, so the bound is the straight line less each stop's offset.
  const TOLERANCE_M = 60;
  for (const line of BUS_LINES) {
    for (const dir of line.directions) {
      const offset = (i: number) => {
        const stop = BUS_STOPS.find((s) => s.id === dir.stops[i]);
        const vertex = dir.pathCoordinates?.[dir.stopPathIndex?.[i] ?? -1];
        return stop && vertex ? getDistanceMeters(vertex[0], vertex[1], stop.lat, stop.lng) : 0;
      };
      dir.legMeters?.forEach((m, i) => {
        const a = BUS_STOPS.find((s) => s.id === dir.stops[i]);
        const b = BUS_STOPS.find((s) => s.id === dir.stops[i + 1]);
        if (!a || !b) return;
        const straight = getDistanceMeters(a.lat, a.lng, b.lat, b.lng);
        const floor = straight - offset(i) - offset(i + 1) - TOLERANCE_M;
        assert(m >= floor, `${line.id}/${dir.id} leg ${i}: road ${m}m well under straight ${straight}m`);
      });
    }
  }
});

ok('a leg that drives far further than the crow flies is the route, not a bad snap', () => {
  // Legs driving four times the straight line are either a real detour (a terminus loop, a
  // one-way system) or a stop snapped to the wrong vertex. The three survivors are detours, and
  // the count is pinned so each has to keep proving it by sitting on the drawn line. The third
  // is the 5.1's: it goes on past one side of the road, turns round and calls at the other.
  const SNAP_M = 30;
  const far: string[] = [];
  for (const line of BUS_LINES) {
    for (const dir of line.directions) {
      if (!dir.stopPathIndex?.length) continue;
      dir.legMeters?.forEach((road, i) => {
        const a = BUS_STOPS.find((s) => s.id === dir.stops[i]);
        const b = BUS_STOPS.find((s) => s.id === dir.stops[i + 1]);
        if (!a || !b) return;
        const straight = getDistanceMeters(a.lat, a.lng, b.lat, b.lng);
        if (straight <= 5 || road / straight <= 4) return;

        far.push(`${line.number}/${dir.id} ${a.name} -> ${b.name} (${road} m vs ${Math.round(straight)} m)`);
        // The detour has to be the drawn line's own doing. If either stop is far from the
        // vertex it was matched to, the length is measuring a mis-snap instead.
        for (const [stop, at] of [
          [a, dir.stopPathIndex[i]],
          [b, dir.stopPathIndex[i + 1]],
        ] as [typeof a, number][]) {
          const vertex = dir.pathCoordinates?.[at];
          assert(vertex, `${line.number}/${dir.id}: ${stop.name} has no vertex on the drawn line`);
          const off = getDistanceMeters(vertex![0], vertex![1], stop.lat, stop.lng);
          assert(off <= SNAP_M, `${line.number}/${dir.id}: ${stop.name} is ${Math.round(off)} m off the line, so its ${road} m leg is a mis-snap and not a detour`);
        }
      });
    }
  }
  assert(far.length === 3, `${far.length} legs drive over four times the straight line, not 3:\n    ${far.join('\n    ')}`);
});

ok('a line ends each direction where the other one starts', () => {
  // The return begins from the pole the outbound left it at. This caught a repair that
  // moved 5.1's first return stop 651 m; the allowance is for a pole on each side of the street.
  for (const line of BUS_LINES) {
    if (line.directions.length < 2) continue;
    const [out, back] = line.directions;
    const at = (id: string) => BUS_STOPS.find((s) => s.id === id);
    const pairs: [string, string][] = [
      [out.stops[out.stops.length - 1], back.stops[0]],
      [back.stops[back.stops.length - 1], out.stops[0]],
    ];
    for (const [endId, startId] of pairs) {
      const end = at(endId);
      const start = at(startId);
      if (!end || !start) continue;
      const gap = getDistanceMeters(end.lat, end.lng, start.lat, start.lng);
      assert(gap < 500, `line ${line.number} finishes at "${end.name}" but the other direction starts ${Math.round(gap)} m away at "${start.name}"`);
    }
  }
});

ok('every stop sits on the route drawn for its line', () => {
  // The counterpart of the short-leg excuse above: a stop's distance from the line must stay
  // small, or the excuse swallows everything. A stop half a kilometre off is the wrong route.
  const offsets: number[] = [];
  for (const line of BUS_LINES) {
    for (const dir of line.directions) {
      let adrift = 0;
      dir.stopPathIndex?.forEach((v, i) => {
        const stop = BUS_STOPS.find((s) => s.id === dir.stops[i]);
        const vertex = v < 0 ? dir.branch?.path[dir.branch.stopPathIndex[i]] : dir.pathCoordinates?.[v];
        if (!stop || !vertex) return;
        const off = getDistanceMeters(vertex[0], vertex[1], stop.lat, stop.lng);
        offsets.push(off);
        if (off > 150) adrift++;
        assert(off < 400, `${line.id}/${dir.id} stop ${i} (${stop.name}) is ${Math.round(off)} m off the route`);
      });
      assert(adrift <= 2, `${line.id}/${dir.id} has ${adrift} stops adrift of the route it draws`);
    }
  }
  const median = [...offsets].sort((a, b) => a - b)[Math.floor(offsets.length / 2)];
  assert(median < 25, `stops sit a median of ${Math.round(median)} m off their route`);
});

ok('a coordinate is the operator’s unless its pin duplicates the next stop’s', () => {
  // Two consecutive stops six metres apart is a mis-entered pin, not a position: the generator
  // takes the same-named surveyed pole for exactly that case and marks it `positionSource`.
  // The one other is a pole seen standing where OSM puts it (POLE_SEEN_AT_OSM, in lib.ts).
  // Where the page gives no pin at all, or another pole's, there is nothing to keep: two checks below have those.
  const moved = BUS_STOPS.filter((s) => s.positionSource === 'osm' && !PLACED_AT_OSM[Number(s.id.slice(1))]);
  assert.deepStrictEqual(moved.map((s) => s.id).sort(), ['s1065', 's133'], `the stops with an OSM position are ${moved.map((s) => s.id).join(', ')}; two are known (s1065, s133), any other needs looking at`);
  const segade = moved.find((s) => s.id === 's1065')!;
  assert(/Monte Segade/.test(segade.name), `the repositioned stop is ${segade.id} ${segade.name}`);
  // Rúa Industria (Aula 9): its grey totem is on the north pavement, on OSM node 11134839623,
  // 43 m from the operator's pin, where there is nothing. The coordinate is the node's.
  const amenities = JSON.parse(read('data/stop-amenities.json'));
  const aula9 = moved.find((s) => s.id === 's133')!;
  assert(amenities.s133?.osmNode === 11134839623, `s133 is placed on OSM node ${amenities.s133?.osmNode}, not the pole seen on the street`);
  assert(aula9.lat === amenities.s133.position[0] && aula9.lng === amenities.s133.position[1], 's133 does not stand on the OSM node recorded for it');
  assert(Object.keys(POLE_SEEN_AT_OSM).every((id) => /\b20\d\d\b/.test(POLE_SEEN_AT_OSM[id]) && BUS_STOPS.some((s) => s.id === id && s.positionSource === 'osm')), 'a pole in POLE_SEEN_AT_OSM says nothing of when it was seen, or the build did not move it');
  const calde = BUS_LINES.find((l) => l.id === '11-Calde')!;
  for (const dir of calde.directions) {
    const i = dir.stops.indexOf(segade.id);
    const before = BUS_STOPS.find((s) => s.id === dir.stops[i - 1])!;
    const after = BUS_STOPS.find((s) => s.id === dir.stops[i + 1])!;
    const gapBefore = getDistanceMeters(before.lat, before.lng, segade.lat, segade.lng);
    const gapAfter = getDistanceMeters(segade.lat, segade.lng, after.lat, after.lng);
    assert(gapBefore > 300 && gapAfter > 300, `${dir.id}: Monte Segade is ${Math.round(gapBefore)} m from ${before.name} and ${Math.round(gapAfter)} m from ${after.name}`);
  }
  // The import that records the pole reads stops.json after the build, where a moved stop
  // already stands on it: a rerun dropped Monte Segade's position, and the next build put
  // it back on the mis-entered pin.
  const pole = { id: 1 };
  assert(poleToRecord({ positionSource: 'osm' }, { node: pole, d: 0 }) === pole, 'a rerun of the amenities import drops the pole a repositioned stop stands on');
  assert(poleToRecord({}, { node: pole, d: 1100 }) === pole, 'the amenities import no longer records a same-named pole far from the pin');
  assert(poleToRecord({}, { node: pole, d: 43 }) === null, 'the amenities import records a nearby pole as a position');
  assert(poleToRecord({ id: 's133' }, { node: pole, d: 43 }) === pole, 'the amenities import does not record the pole seen where OSM puts it');
  // And the rule does not fire on the two pairs the operator publishes close together on
  // purpose -- both sides of Avda. Américas, both ends of Rúa Industria: those stay put. The first
  // pair is the 1.1's, the 1.2's and the 1.4's start: two poles OSM and the contract number apart.
  const close: string[] = [];
  for (const line of BUS_LINES) {
    for (const dir of line.directions) {
      for (let i = 1; i < dir.stops.length; i++) {
        const a = BUS_STOPS.find((s) => s.id === dir.stops[i - 1])!;
        const b = BUS_STOPS.find((s) => s.id === dir.stops[i])!;
        const pair = `${a.id}>${b.id}`;
        if (getDistanceMeters(a.lat, a.lng, b.lat, b.lng) < 30 && !close.includes(pair)) close.push(pair);
      }
    }
  }
  assert(close.join(' ') === 's83>s1 s37>s38 s605>s606', `consecutive stops under 30 m apart: ${close.join(' ') || 'none'}; a new one is a new duplicated pin`);
});

console.log('\nservice calendar');

ok('a daytime window is respected', () => {
  const line = { days: 'De lunes a viernes (laborables)', firstDeparture: '07:00', lastDeparture: '22:00' } as any;
  assert(isWithinServiceWindow(line, parseTimeToMinutes('12:00')));
  assert(!isWithinServiceWindow(line, parseTimeToMinutes('23:30')));
  assert(!isWithinServiceWindow(line, parseTimeToMinutes('05:00')));
});

ok('a window crossing midnight is not reported as finished', () => {
  const night = { days: 'Todos los días', firstDeparture: '22:30', lastDeparture: '06:30' } as any;
  assert(isWithinServiceWindow(night, parseTimeToMinutes('23:30')), '23:30 should be in service');
  assert(isWithinServiceWindow(night, parseTimeToMinutes('02:00')), '02:00 should be in service');
  assert(!isWithinServiceWindow(night, parseTimeToMinutes('12:00')), 'midday should not be');
});

ok('weekday-only lines do not run on Sunday', () => {
  // Read from the service patterns, not from a prose label: the label is written in one
  // language and cannot be the thing the engine reasons about.
  const weekday = { services: [{ days: ['laborable'] }] } as any;
  assert(lineRunsOn(weekday, 'laborable'));
  assert(!lineRunsOn(weekday, 'domingo'));
  assert(lineRunsOn({ services: [{ days: ['laborable', 'sabado', 'domingo'] }] } as any, 'domingo'));
});

ok('every line states its service pattern in structured form', () => {
  // lineRunsOn has no prose fallback any more, so a line without services would be
  // silently treated as never running.
  for (const line of BUS_LINES) {
    assert(Array.isArray(line.services) && line.services.length > 0, `${line.id} has no services`);
    for (const service of line.services) {
      assert(service.days.length > 0, `${line.id} has a service with no days`);
    }
  }
});

ok('a stated frequency is one a rider could use', () => {
  // "Cada 420 min" was a twice-a-day school run presented as a headway.
  for (const line of BUS_LINES) {
    const label = frequencyLabel(line, 'gl');
    const stated = Number((label.match(/\d+/) || [])[0]);
    if (!Number.isFinite(stated)) continue;
    assert(stated >= 5 && stated <= 120, `${line.id} claims a headway of ${stated} min ("${label}")`);
  }
});

ok('the day and frequency labels follow the interface language', () => {
  for (const line of BUS_LINES) {
    const gl = daysLabel(line, 'gl');
    const es = daysLabel(line, 'es');
    assert(gl.length > 0 && es.length > 0, `${line.id} has no day label`);
    // "De lunes a viernes" leaking into a Galician screen is exactly what this replaced.
    assert(!/lunes|viernes|Todos los/.test(gl), `${line.id} shows Spanish in Galician: "${gl}"`);
    assert(frequencyLabel(line, 'gl').length > 0, `${line.id} has no frequency label`);
  }
});

ok('formatMinutes wraps past midnight', () => {
  assert(formatMinutes(1500) === '01:00', formatMinutes(1500));
  assert(formatMinutes(-30) === '23:30', formatMinutes(-30));
});

console.log('\ntimetable');

ok('passing times increase along every run', () => {
  for (const line of BUS_LINES) {
    line.directions.forEach((dir, i) => {
      for (const run of buildRuns(line, i, BUS_STOPS)) {
        // Where it does not call it has no time.
        const t = run.minutesByStopIndex.filter(Number.isFinite);
        assert(t.length > 1 && Number.isFinite(run.minutesByStopIndex[run.from]) && Number.isFinite(run.minutesByStopIndex[run.to]), `${line.id}/${dir.id} has a run that goes nowhere`);
        for (let k = 1; k < t.length; k++) {
          assert(t[k] >= t[k - 1] - 1e-6, `${line.id}/${dir.id} run goes backwards at its stop ${k}`);
        }
      }
    });
  }
});

ok('the fleet is empty outside service hours', () => {
  const deepNight = new Date(2026, 7, 19, 4, 0, 0); // Wednesday 04:00
  const running = getScheduledBuses(deepNight).filter((b) => {
    const line = BUS_LINES.find((l) => l.id === b.lineId)!;
    return isWithinServiceWindow(line, 4 * 60);
  });
  assert(getScheduledBuses(deepNight).length === running.length, 'buses generated for lines that are not running at 04:00');
});

ok('no line has two of its own buses on the same point', () => {
  // Different lines sharing a terminus really do leave together, so only a line
  // overlapping ITSELF is a bug. The map fans coincident markers out so both show.
  const midday = new Date(2026, 7, 19, 13, 30, 0);
  const seen = new Map<string, string>();
  for (const b of getScheduledBuses(midday)) {
    const key = `${b.lineId}|${b.currentLat.toFixed(6)},${b.currentLng.toFixed(6)}`;
    assert(!seen.has(key), `${b.id} overlaps ${seen.get(key)}`);
    seen.set(key, b.id);
  }
});

ok('bus ids are unique', () => {
  const ids = new Set<string>();
  for (const b of getScheduledBuses(new Date(2026, 7, 19, 13, 30, 0))) {
    assert(!ids.has(b.id), `duplicate bus id ${b.id}`);
    ids.add(b.id);
  }
});

/** The four 11s share a number; the id tells them apart. */
const fleetOf = (now: Date, number: string, lineId = number) =>
  getScheduledBuses(now).filter((b) => b.lineNumber === number && b.lineId === lineId);

ok('a bus turning around is drawn once, not as its outbound and its return', () => {
  // Swept every minute of the three service days: one vehicle drawn twice, 139 m apart, for
  // 58 minutes a day, and an outbound drawn eight minutes past its last timing point.
  assert.strictEqual(fleetOf(new Date(2026, 7, 19, 7, 45, 30), '7').length, 1, 'line 7 at 07:45:30');
  assert.strictEqual(fleetOf(new Date(2026, 7, 19, 8, 22, 0), '11', '11-Igrexa de Bóveda').length, 1, 'line 11 Bóveda at 08:22');
  // And it is the return that stays, because that is where the bus is now.
  assert.strictEqual(fleetOf(new Date(2026, 7, 19, 7, 45, 30), '7')[0].direction, 'volta');
});

ok('the handover never takes the second bus off a line that runs two', () => {
  // On the 2 and the 6 the round trip is longer than the headway, so a departure of the other
  // direction inside a run is the other vehicle, not this bus turning. The rail is the last
  // printed timing point.
  assert.strictEqual(fleetOf(new Date(2026, 7, 19, 9, 15, 0), '2').length, 2, 'line 2 at 09:15');
  assert.strictEqual(fleetOf(new Date(2026, 7, 19, 17, 15, 0), '6').length, 2, 'line 6 at 17:15');
  // The same rail keeps the last run of the day whole: without it the 6's 21:05 return
  // was cut at 21:10 against the 21:10 outbound, which is the other bus leaving.
  const lastReturn = fleetOf(new Date(2026, 7, 19, 21, 25, 0), '6').filter((b) => b.direction === 'volta');
  assert.strictEqual(lastReturn.length, 1, 'the 6 has its last return on the road at 21:25');
});

ok('a handover never loses a bus, cuts a printed stretch, or lands outside its run', () => {
  // The contract of handoverMinutes over every run: the marker stops after departure and no
  // later than arrival, never before the last timing point, and no line ever goes dark.
  for (const kind of ['laborable', 'sabado', 'domingo'] as const) {
    for (const line of BUS_LINES) {
      if (!lineRunsOn(line, kind)) continue;
      const handover = handoverMinutes(line, BUS_STOPS, kind);
      const legs = line.directions.flatMap((_, dir) =>
        buildRuns(line, dir, BUS_STOPS, kind).map((run, i) => {
          const t = run.minutesByStopIndex;
          const start = t[run.from];
          const end = t[run.to];
          const until = handover.get(`${dir}|${i}`) ?? end;
          if (until !== end) {
            assert(until > start && until < end, `${line.id} ${dir}|${i} ${kind}: handover ${until} outside (${start}, ${end})`);
            assert(until >= t[run.lastTimingPointIndex], `${line.id} ${dir}|${i} ${kind}: handover before the last timing point`);
          }
          return { start, end, until };
        }),
      );
      for (let m = 0; m < 1440; m++) {
        const onRoad = legs.some((l) => (m >= l.start && m < l.end) || (m + 1440 >= l.start && m + 1440 < l.end));
        const drawn = legs.some((l) => (m >= l.start && m < l.until) || (m + 1440 >= l.start && m + 1440 < l.until));
        assert(!onRoad || drawn, `${line.id} ${kind}: no marker at ${formatMinutes(m)} though a run is underway`);
      }
    }
  }
});

console.log('\nwalking as a real option');

ok('walking is always offered', () => {
  const midday = new Date(2026, 7, 19, 13, 30, 0);
  const options = planTrips('Praza Maior / Concello de Lugo', 'Rolda das Fontiñas', { now: midday });
  const onFoot = options.find((p) => p.segments.every((s) => s.type === 'walk'));
  assert(onFoot, 'no walking-only option offered');
  assert(onFoot!.fare?.busLegs === 0, 'walking option charges a fare');
  assert(onFoot!.totalWaitMinutes === 0, 'walking option has a wait');
});

ok('a bus that spares little of a walk and gets there after it is not offered, and the walk is', () => {
  // Four minutes' wait and two of riding, seventeen on foot, for a walk of 22 that got there first; the answer
  // above it was twenty on foot and three riding, a minute after the walk; and the walk, fifth, was not shown.
  const minutes = (plan: RoutePlanResult, type: string) => plan.segments.reduce((sum, seg) => sum + (seg.type === type ? seg.durationMinutes : 0), 0);
  const there = (plan: RoutePlanResult) => plan.slackMinutes + plan.durationMinutes;
  const isWalk = (plan: RoutePlanResult) => !plan.segments.some((seg) => seg.type === 'bus');
  const questions: [string, string, Date][] = [['Fonte dos Ranchos', 'Cine Cristal', new Date(2026, 10, 25, 11, 45)]];
  for (let i = 0; i < 60; i++) questions.push([BUS_STOPS[(i * 53 + 7) % BUS_STOPS.length].id, BUS_STOPS[(i * 131 + 17) % BUS_STOPS.length].id, new Date(2026, 10, 25, 7 + (i % 14), (i * 37) % 60)]);
  for (const [from, to, now] of questions) {
    const plans = planTrips(from, to, { now });
    const walk = plans.find(isWalk);
    if (!walk) continue;
    for (const plan of plans) {
      if (isWalk(plan) || there(walk) - there(plan) >= 5) continue;
      const spared: number = minutes(walk, 'walk') - minutes(plan, 'walk');
      const longer: number = plan.durationMinutes - walk.durationMinutes;
      assert(spared >= 5, `${from} -> ${to}: a bus that spares ${spared} min of a walk is offered`);
      assert(spared >= 10 || spared - longer >= 5, `${from} -> ${to}: a bus that spares ${spared} min of a walk and takes ${longer} longer is offered`);
    }
    if (plans.slice(0, MAX_OPTIONS).every((plan) => there(plan) >= there(walk))) {
      assert(plans.indexOf(walk) < MAX_OPTIONS, `${from} -> ${to}: the walk gets there before every answer shown and is not one of them`);
    }
  }
});

ok('walking wins when it is genuinely quicker', () => {
  // Two stops a few hundred metres apart: no sane bus itinerary beats the walk.
  const midday = new Date(2026, 7, 19, 13, 30, 0);
  const near = [...BUS_STOPS].sort((a, b) => b.lines.length - a.lines.length)[0];
  const neighbour = BUS_STOPS.map((s) => ({
    s,
    d: getDistanceMeters(near.lat, near.lng, s.lat, s.lng),
  }))
    .filter((x) => x.d > 200 && x.d < 500)
    .sort((a, b) => a.d - b.d)[0];

  const best = planTrips(near.name, neighbour.s.name, { now: midday })[0];
  assert(best, 'no plan at all');
  assert(best.segments.every((s) => s.type === 'walk'), `expected the walk to win over ${best.durationMinutes} min of bus`);
});

ok('a better-connected stop a short walk away is considered', () => {
  // Boarding candidates reach 1.2 km, so a plan may start at a stop that is not the
  // closest one. Anything else forces you to wait for whatever passes your doorstep.
  const midday = new Date(2026, 7, 19, 13, 30, 0);
  const options = planTrips('Fonte dos Ranchos', 'Hospital Lucus Augusti (HULA)', { now: midday });
  const withBus = options.filter((p) => p.segments.some((s) => s.type === 'bus'));
  assert(withBus.length > 1, 'expected several bus itineraries');
  const boardingStops = new Set(withBus.map((p) => p.segments.find((s) => s.type === 'bus')?.fromStop?.id));
  assert(boardingStops.size > 1, 'every itinerary boards at the same stop');
});

console.log('\nhonesty of displayed times');

ok('every published claim is backed by the row that names that stop', () => {
  // Printed, AND printed in the row of a timing point that resolves to this stop: the headway
  // fallback starts at a printed time, so "some time somewhere in the table" cannot fail.
  // Resolved with the engine's own timingPointIndex, so this cannot drift from what ships. The end of a
  // run is printed too, under the table and not in it.
  for (const line of BUS_LINES) {
    for (const kind of ['laborable', 'sabado', 'domingo'] as const) {
      const pattern = line.services.find((p) => p.days.includes(kind));
      line.directions.forEach((direction, i) => {
        const names = direction.stops.map((id) => BUS_STOPS.find((s) => s.id === id)?.name ?? id);
        for (const run of buildRuns(line, i, BUS_STOPS, kind)) {
          for (const index of run.publishedStopIndices) {
            const at = formatMinutes(run.minutesByStopIndex[index]);
            const backing =
              (pattern?.rows ?? []).some((row) => timingPointIndex(row, direction.stops, names) === index && row.times.includes(at)) ||
              (index === run.to && (pattern?.ends ?? []).some((end) => end.at === at && end.stops.includes(direction.stops[index])));
            assert(backing, `${line.number}/${direction.id}/${kind}: "${names[index]}" claims official ${at}, but no printed row for that stop shows it`);
          }
        }
      });
    }
  }
});

ok('the timetable is read with both buses of a line that has two, and with what its marks say', () => {
  // The operator's own markup, cut short. Only the first bus's column was read, and no mark was.
  const cells = (tag: string, texts: string[]) => texts.map((text) => `<${tag}>${text}</${tag}>`).join('');
  const page = (rows: string[][], notes: string, head = '') =>
    `<table class="table table-striped"><tbody>${head}${rows.map(([name, ...times]) => `<tr><th scope="row">${name}</th>${cells('td', times)}</tr>`).join('')}</tbody></table></div></div><div style="text-align:right;">${notes}</div>`;
  const six = parseSchedule(
    page(
      [
        ['Obras Públicas', '<sup>Bus 1</sup> 7:15', '<sup>Bus 2</sup> 7:45', '8:45', '<sup>Bus 1</sup> 21:15', '<sup>Bus 2</sup> 21:45', '21:45'],
        ['Veterinaria', '7:35', '8:05', '9:05', '21:35', '22:05*', '22:05*'],
        ['Piringalla', '8:05', '7:35', '8:35', '22:05**', '21:35', '21:35'],
      ],
      '*Fin de trayecto en Sindicatos a las 22:20 **Fin de trayecto en Obras Públicas a las 22:15',
      `<tr><td></td>${cells('td', ['Primeira saída', 'Última saída'])}</tr><tr><td></td>${cells('td', ['L-V laborais<br>(cada 30 min.)', 'S, D e festivos<br>(cada 60 min.)', 'L-V laborais<br>(cada 30 min.)', 'S, D e festivos<br>(cada 60 min.)'])}</tr>`,
    ),
    '',
  );
  assert.deepEqual(six, [
    {
      days: ['laborable'],
      headwayMinutes: 30,
      rows: [
        { timingPoint: 'Obras Públicas', times: ['07:15', '07:45', '21:15', '21:45'] },
        { timingPoint: 'Veterinaria', times: ['07:35', '08:05', '21:35', '22:05'] },
        { timingPoint: 'Piringalla', times: ['07:35', '08:05', '21:35', '22:05'] },
      ],
      ends: [
        { timingPoint: 'Veterinaria', time: '22:05', place: 'Sindicatos', at: '22:20' },
        { timingPoint: 'Piringalla', time: '22:05', place: 'Obras Públicas', at: '22:15' },
      ],
    },
    {
      days: ['sabado', 'domingo'],
      headwayMinutes: 60,
      rows: [
        { timingPoint: 'Obras Públicas', times: ['08:45', '21:45'] },
        { timingPoint: 'Veterinaria', times: ['09:05', '22:05'] },
        { timingPoint: 'Piringalla', times: ['08:35', '21:35'] },
      ],
      ends: [{ timingPoint: 'Veterinaria', time: '22:05', place: 'Sindicatos', at: '22:20' }],
    },
  ]);
  // "*First departure on Saturdays, Sundays and holidays": until it, those days have none.
  const weekend = parseSchedule(page([['Campus', '7:17', '8:47', '22:17**'], ['Sindicatos', '7:37*', '9:07', '']], '*Primera salida sábados, domingos y festivos **Fin de Trayecto en Sindicatos a las 22:37'), 'Todos los días');
  assert.deepEqual(weekend.map(({ days, rows }) => [days, rows.map((row) => row.times)]), [
    [['laborable'], [['07:17', '08:47', '22:17'], ['07:37', '09:07']]],
    [['sabado', 'domingo'], [['08:47', '22:17'], ['07:37', '09:07']]],
  ]);
  // The church only some runs go to, and a bus that takes a road the page gives no stops for.
  const some = parseSchedule(page([['HULA', '8:35', '9:25', '14:35 (1)']], '*Subirá a la Iglesia de Muxa en sentido HULA-Sindicatos, a las 8:35 y 10:15 (1) HULA (por Castelo, Sindicatos, HULA)'), 'Todos los días');
  assert.deepEqual([some[0].only, some[0].rows[0].times], [[{ place: 'Muxa', runs: [{ timingPoint: 'HULA', time: '08:35' }, { timingPoint: 'HULA', time: '10:15' }] }], ['08:35', '09:25']]);
});

ok('every minute the timetable prints is in the app, at the place it is printed for', () => {
  // Each table was read as one bus and each run as going end to end, so a bus that sets off halfway
  // in the morning was missing and one drawn from the terminus stood for it: the 1.4 of 07:42 at Obras Públicas,
  // the 2 of 07:15 at Sindicatos, every other first and last bus of the 2 and the 6. And between two
  // printed minutes a stop could be eight minutes off its own.
  const unplaced = new Set<string>();
  let compared = 0;
  for (const line of BUS_LINES) for (const service of line.services) for (const kind of service.days) for (const row of service.rows) {
    const at = line.directions.map((direction) => timingPointIndex(row, direction.stops, direction.stops.map(stopName)));
    if (at.every((i) => i < 0)) {
      unplaced.add(`${line.id} ${row.timingPoint}`);
      continue;
    }
    for (const time of row.times) {
      const minute = parseTimeToMinutes(time);
      const nearest = Math.min(...at.flatMap((i, d) => (i < 0 ? [] : buildRuns(line, d, BUS_STOPS, kind).map((run) => Math.abs(run.minutesByStopIndex[i] - minute)).filter(Number.isFinite))));
      assert(nearest < 0.5, `the ${line.id} is printed at ${row.timingPoint} at ${time} on a ${kind}, and the nearest bus here is ${nearest.toFixed(1)} min off`);
      compared++;
    }
  }
  // «Montirón», printed on the way out and on the way back of the 3.1 and the 3.2, was at no stop: the 3.2 came back by it three and a half minutes late.
  assert.deepEqual([...unplaced], [], 'timing points with no stop');
  assert(compared > 800, `only ${compared} printed minutes were compared`);
});

ok('a bus is offered as far as the timetable takes it, and from where it sets off', () => {
  // The marks beside the last times were dropped, "*Fin de trayecto en Rda. Muralla 164 a las 22:47":
  // the 4.2 of 22:45 was announced at the hospital at 23:10, and to somebody waiting there it never came.
  // Copied by hand off the operator's pages, not read from the dataset.
  const LAST: [string, DayKind, string, string, string][] = [
    ['1.1', 'laborable', 'Rda. Muralla 56 (Sindicatos)', '22:15', '21:55'],
    ['1.2', 'domingo', 'Rda. Muralla 56 (Sindicatos)', '22:37', '22:17'],
    ['1.3', 'laborable', 'Rda. Muralla (Obras Públicas)', '22:19', '21:54'],
    ['1.4', 'sabado', 'Rda. Muralla (Obras Públicas)', '22:42', '22:17'],
    ['2', 'laborable', 'Rda. Muralla (Obras Públicas)', '22:20', '22:00'],
    ['2', 'domingo', 'Rda. Muralla 56 (Sindicatos)', '22:15', '22:00'],
    ['3.2', 'laborable', 'Avda. Pablo Iglesias (Veterinaria)', '22:18', '22:00'],
    ['4.1', 'laborable', 'Rda. Muralla 163-164', '22:12', '22:10'],
    ['4.2', 'domingo', 'Rda. Muralla 163-164', '22:47', '22:45'],
    ['6', 'laborable', 'Rda. Muralla 56 (Sindicatos)', '22:20', '22:05'],
  ];
  for (const [id, kind, place, end, start] of LAST) {
    const line = BUS_LINES.find((l) => l.id === id)!;
    const run = line.directions.flatMap((_, d) => buildRuns(line, d, BUS_STOPS, kind).map((run) => ({ run, stops: line.directions[d].stops }))).find(({ run, stops }) => stopName(stops[run.to]) === place && formatMinutes(run.minutesByStopIndex[run.to]) === end);
    assert(run && formatMinutes(run.run.minutesByStopIndex[run.run.from]) === start, `the ${id} of ${start} on a ${kind} does not end at ${place} at ${end}`);
    assert(run.run.minutesByStopIndex.slice(run.run.to + 1).every(Number.isNaN), `the ${id} of ${start} goes on past its end`);
  }
  const at = (h: number, m: number) => new Date(2026, 7, 19, h, m);
  const last = getArrivalsForStop('s19', at(22, 43)).arrivals.find((a) => a.lineNumber === '4.2');
  assert(last?.destination === 'Rda. Muralla 163-164', `the board by the wall sends the last 4.2 to ${last?.destination}`);
  assert(!getArrivalsForStop(HULA_STOP.id, at(22, 50)).arrivals.length, 'a bus is due at the hospital at 22:50, and none goes there any more');
  assert(!planTrips('Rda. Muralla 56 (Sindicatos)', HULA_PLACE, { now: at(22, 40) }).some((plan) => plan.isServiceActive && plan.segments.some((seg) => seg.type === 'bus')), 'a bus to the hospital is offered at 22:40, and the last has gone');
  // Setting off halfway: the board of the stop before it has no such bus.
  for (const [id, way, place, time] of [['2', 0, 'Rda. Muralla 56 (Sindicatos)', '07:15'], ['1.4', 1, 'Rda. Muralla (Obras Públicas)', '07:42'], ['1.1', 0, 'Rda. Muralla 56 (Sindicatos)', '07:15']] as const) {
    const line = BUS_LINES.find((l) => l.id === id)!;
    const [first] = buildRuns(line, way, BUS_STOPS, 'laborable');
    assert(stopName(line.directions[way].stops[first.from]) === place && formatMinutes(first.minutesByStopIndex[first.from]) === time && first.publishedStopIndices.includes(first.from), `the first ${id} does not set off from ${place} at ${time}`);
    assert(first.from > 0 && first.minutesByStopIndex.slice(0, first.from).every(Number.isNaN), `the first ${id} is given at stops before the one it sets off from`);
  }
  // And going in where only some runs do: five 4.1 a day to the church of Muxa, four 11 to Bóveda by the hospital.
  const calls = (id: string, stops: (string | undefined)[]) => {
    const line = BUS_LINES.find((l) => l.id === id)!;
    return line.directions.map((direction, d) => Math.max(0, ...stops.map((stop) => buildRuns(line, d, BUS_STOPS, 'laborable').filter((run) => Number.isFinite(run.minutesByStopIndex[direction.stops.indexOf(stop!)])).length)));
  };
  assert.deepEqual(calls('4.1', BUS_STOPS.filter((stop) => /Muxa.*\*$/.test(stop.name)).map((stop) => stop.id)), [0, 5], 'runs of the 4.1 into Muxa');
  assert.deepEqual(calls('11-Igrexa de Bóveda', BUS_STOPS.filter((stop) => stop.name.startsWith('HULA')).map((stop) => stop.id)), [2, 2], 'runs of the 11 to Bóveda by the hospital');
});

ok('a line whose runs do not all go the same way has each stop of each run, and no other', () => {
  // Since February 2026 the 3.2 goes on to Nadela four times a weekday and the 1.2 goes by Avda. Infanta Elena at weekends.
  // The operator's page says neither: nobody in Nadela was offered those four buses, and at Benigno Rivera one was announced
  // on Sundays that goes by another street.
  const line = (id: string) => BUS_LINES.find((l) => l.id === id)!;
  const runs = (id: string, way: number, kind: DayKind) => buildRuns(line(id), way, BUS_STOPS, kind).map((run) => {
    const { stops } = line(id).directions[way];
    const time = (stop: string) => (Number.isFinite(run.minutesByStopIndex[stops.indexOf(stop)]) ? formatMinutes(run.minutesByStopIndex[stops.indexOf(stop)]) : undefined);
    return { time, start: formatMinutes(run.minutesByStopIndex[run.from]), towards: destinationOf(line(id).directions[way], run), calls: stops.filter((stop) => time(stop)) };
  });
  const [torre, nadela, tolda] = ['s482', 's1111', 's431'];
  const beyond = (kind: DayKind) => runs('3.2', 0, kind).filter((run) => run.towards === 'Nadela').map((run) => [run.start, run.time(nadela)]);
  assert.deepEqual(beyond('laborable'), [['08:00', '08:25'], ['13:00', '13:25'], ['15:00', '15:25'], ['18:00', '18:25']], 'the 3.2 that go on to Nadela');
  assert.deepEqual([beyond('sabado'), beyond('domingo')], [[], []], 'at weekends none does');
  for (const run of runs('3.2', 0, 'laborable')) assert(!!run.time(nadela) === (run.towards === 'Nadela') && (run.time(torre) || run.start === '22:00'), `the 3.2 of ${run.start} to ${run.towards}`);
  const back = runs('3.2', 1, 'laborable');
  assert.deepEqual(back.filter((run) => run.time(nadela)).map((run) => run.start), ['08:25', '13:25', '15:25', '18:25'], 'and from there');
  // "Tolda" at half past is A Tolda on the way back: at the first stop of the way, five sooner, the bus was announced six minutes after it had gone.
  for (const run of back) assert(run.time(tolda)?.endsWith(':30') && !run.time(torre) === !!run.time(nadela), `the 3.2 back of ${run.start} is at A Tolda at ${run.time(tolda)}`);
  for (const way of [0, 1]) {
    const usual = runs('1.4', way, 'laborable').at(3)!.calls;
    for (const kind of ['sabado', 'domingo'] as const) assert.deepEqual(runs('1.2', way, kind).at(3)!.calls.toSorted(), usual.toSorted(), `the 1.2 on a ${kind} goes where the 1.4 does`);
    const weekday = runs('1.2', way, 'laborable').at(3)!.calls;
    assert(weekday.includes('s30') || weekday.includes('s53'), 'on weekdays the 1.2 goes by the N-VI');
    assert(!weekday.includes(way ? 's217' : 's198'), 'and not by Avda. Infanta Elena');
  }
  assert.equal(runs('5.2', 1, 'laborable').at(-1)!.time(line('5.2').directions[1].stops.at(-1)!), '20:30', 'the last 5.2 goes all the way');
  // The 7's page leaves out the last stop of its way back, where the other way starts: from A Ponte nobody was taken to Bolaño by it.
  const [toBolano] = planTrips('A Ponte (cruce Fluvial)', 'Bolaño Ribadeneira 1', { now: new Date(2026, 11, 16, 10, 40) });
  const seventh = toBolano.segments.filter((seg) => seg.type === 'bus');
  assert(seventh.length === 1 && seventh[0].line?.id === '7' && seventh[0].toStop?.id === 's891', `from A Ponte to Bolaño: ${seventh.map((seg) => `${seg.line?.id} to ${seg.toStop?.name}`)}`);
  // One bus goes and comes back: held at "Nadela" both ways, it left Santa Comba six minutes before it got there.
  const [there, home] = [0, 1].map((way) => runs('11-Santa Comba', way, 'laborable'));
  there.forEach((run, i) => assert(run.time('s1113')! <= home[i].start, `the 11 is at Santa Comba at ${run.time('s1113')} and leaves it at ${home[i].start}`));

  // A ride counts, lists and draws the stops its own bus calls at.
  const [plan] = planTrips('Nadela (enfte. Centro Saúde)', 'Rda. Muralla 56 (Sindicatos)', { now: new Date(2026, 11, 16, 8, 15) });
  const leg = plan.segments.find((seg) => seg.type === 'bus')!;
  assert(leg.line?.id === '3.2' && leg.departureTime === '08:25' && !leg.via!.includes(torre) && leg.stopsCount === leg.via!.length + 1, `from Nadela at 08:15: ${leg.line?.id} at ${leg.departureTime}`);
  assert.deepEqual(legStops(leg), [nadela, ...leg.via!, leg.toStop!.id], 'the companion follows the same stops');
  const [out] = planTrips('Rda. Muralla 56 (Sindicatos)', 'Nadela (enfte. Centro Saúde)', { now: new Date(2026, 11, 16, 12, 55) });
  assert(out.segments.some((seg) => seg.type === 'bus' && seg.line?.id === '3.2' && seg.towards === 'Nadela' && seg.arrivalTime === '13:25'), 'and it says where it goes');
  // Drawn along a road but where the 4.1 leaves Muxa out and the 11 the hospital, one each way.
  const straight = new Set<string>();
  for (const { id, directions } of BUS_LINES) directions.forEach((direction, d) => {
    for (const kind of ['laborable', 'domingo'] as const) for (const run of buildRuns(line(id), d, BUS_STOPS, kind)) {
      const calls = direction.stops.flatMap((_, i) => (Number.isFinite(run.minutesByStopIndex[i]) ? [i] : []));
      calls.slice(1).forEach((to, k) => roadFor(direction, calls[k], to) ?? straight.add(`${id}/${direction.id}`));
    }
  });
  assert.deepEqual([...straight].sort(), ['11-Igrexa de Bóveda/ida', '11-Igrexa de Bóveda/volta', '4.1/volta'], 'the ways with a leg on no road');
});

ok('asked about tomorrow at the minute a bus leaves, the answer is that bus', () => {
  // A day added to a run's own minute and taken off again came back a hair past it: after the last bus,
  // a change planned on tomorrow's 09:09 was answered with the 10:09.
  const monday = new Date(2026, 7, 17, 23, 30);
  for (const line of BUS_LINES) line.directions.forEach((direction, d) => {
    for (const run of buildRuns(line, d, BUS_STOPS, 'laborable')) for (let i = run.from; i < run.to; i++) {
      const minute = run.minutesByStopIndex[i];
      if (!Number.isFinite(minute)) continue;
      const next = nextRun(line, d, i, minute + 1440, monday);
      assert(next.day === 1 && next.run!.minutesByStopIndex[i] <= minute + 1e-6, `the ${line.id} of ${formatMinutes(minute)} tomorrow at ${stopName(direction.stops[i])} is passed over for the ${formatMinutes(next.run!.minutesByStopIndex[i])}`);
    }
  });
});

ok('an official time belongs to the run that shows it, not to the direction', () => {
  // The board used to ask "does ANY run of this direction publish this stop?" and then
  // label every run at that stop official. 87 of 128 official badges were false.
  const midday = new Date(2026, 7, 19, 13, 30, 0);
  const nowMinutes = 13 * 60 + 30;
  for (const stop of BUS_STOPS) {
    for (const arrival of getArrivalsForStop(stop.id, midday).arrivals) {
      if (arrival.precision !== 'published') continue;
      const line = BUS_LINES.find((l) => l.id === arrival.lineId)!;
      const backing = line.directions.some((direction, i) => {
        const at = direction.stops.indexOf(stop.id);
        if (at === -1) return false;
        return buildRuns(line, i, BUS_STOPS).some(
          (run) =>
            run.publishedStopIndices.includes(at) &&
            Math.abs((run.minutesByStopIndex[at] ?? -999) - (nowMinutes + arrival.etaMinutes)) <= 1,
        );
      });
      assert(backing, `${stop.id}: ${arrival.lineNumber} at ${arrival.etaTime} claims official with no published run`);
    }
  }
});

ok('a bus whose route comes back by a pole is on its board both times', () => {
  // The operator lists Rda. Mercedes 53 twice on the 3.1 and the 3.2, and Avda. Magoi 92 twice on
  // the 6, and OSM's route goes by twice: with the first pass alone the board said the bus had
  // gone, next in an hour, five minutes before it came back.
  const back = BUS_LINES.flatMap((line) => line.directions.flatMap((direction, d) => (direction.again ?? []).map((again) => ({ line, direction, d, again }))));
  assert.deepEqual(back.map(({ line, again }) => `${line.id} ${again.stop}`).sort(), ['3.1 s246', '3.2 s246', '6 s613'], 'the poles a route comes back by');
  for (const { line, direction, d, again } of back) {
    assert(direction.stops.filter((id) => id === again.stop).length === 1 && again.share > 0 && again.share < 1, `${line.id}: the second pass is not between two stops`);
    const runs = buildRuns(line, d, BUS_STOPS, 'laborable');
    const run = runs[3];
    const [first, second] = [run.minutesByStopIndex[direction.stops.indexOf(again.stop)], run.minutesByStopIndex[direction.stops.indexOf(again.after)]];
    const now = new Date(2026, 7, 19, 0, 0, 0);
    now.setMinutes(Math.ceil(first) + 1);
    const times = getArrivalsForStop(again.stop, now).arrivals.filter((a) => a.lineId === line.id && a.destination === direction.destination);
    const later = times.find((a) => parseTimeToMinutes(a.etaTime) >= Math.round(second) && parseTimeToMinutes(a.etaTime) <= Math.round(first) + 15);
    const next = nextServiceAtStop(again.stop, now);
    assert(next && next.minutesAway <= 15, `${line.id} at ${again.stop}: the next service is ${next?.minutesAway} min off`);
    // One bus seen twice is one bus: three of them stand on the board, and the interval is between buses.
    const buses = getArrivalsForStop(again.stop, new Date(2026, 7, 19, 10, 0)).arrivals.filter((a) => a.lineId === line.id && a.destination === direction.destination && !a.again);
    const starts = runs.map((r) => Math.round(r.minutesByStopIndex[direction.stops.indexOf(again.stop)]));
    const shown = starts.filter((s) => s >= 10 * 60 - 5 && s <= 12 * 60).slice(0, 3);
    assert.deepEqual(buses.map((a) => parseTimeToMinutes(a.etaTime)), shown, `${line.id} at ${again.stop}: the buses on the board`);
    // Three of them at every minute, or no interval is said: one seen only on its way back was one of the three.
    for (let m = 0; m < 60; m++) {
      const due = getArrivalsForStop(again.stop, new Date(2026, 7, 19, 10, m)).arrivals.filter((a) => a.lineId === line.id && a.destination === direction.destination && !a.again);
      const ahead = starts.filter((s) => s >= 10 * 60 + m - 4 && s <= 10 * 60 + m + 119).length;
      assert(due.length >= Math.min(3, ahead), `${line.id} at ${again.stop}, 10:${m}: ${due.length} of ${ahead} buses on the board`);
    }
    assert(later && later.precision === 'estimated' && later.again, `${line.id} at ${again.stop}: gone at ${formatMinutes(first)}, the board says ${times.map((a) => a.etaTime).join(' ')}`);
  }
});

ok('a departure board never offers a bus that terminates there', () => {
  // At HULA the board listed "4.1 to HULA in 10 min" to somebody standing at HULA.
  const midday = new Date(2026, 7, 19, 13, 30, 0);
  for (const stop of BUS_STOPS) {
    for (const arrival of getArrivalsForStop(stop.id, midday).arrivals) {
      const line = BUS_LINES.find((l) => l.id === arrival.lineId)!;
      for (const direction of line.directions) {
        if (direction.destination !== arrival.destination) continue;
        assert(direction.stops[direction.stops.length - 1] !== stop.id, `${stop.id}: ${arrival.lineNumber} to ${arrival.destination} ends here`);
      }
    }
  }
});

ok('only real timing points are called published', () => {
  // A stop the operator prints no time for must never be labelled official.
  const midday = new Date(2026, 7, 19, 13, 30, 0);
  let published = 0;
  let estimated = 0;
  for (const stop of BUS_STOPS) {
    for (const arrival of getArrivalsForStop(stop.id, midday).arrivals) {
      const line = BUS_LINES.find((l) => l.id === arrival.lineId)!;
      // Of the way it goes, which one that stops short of its end is not named after.
      const isTimingPoint = line.directions.some((direction, d) =>
        buildRuns(line, d, BUS_STOPS, 'laborable').some((r) => destinationOf(direction, r) === arrival.destination && r.publishedStopIndices.includes(direction.stops.indexOf(stop.id))),
      );
      if (arrival.precision === 'published') {
        assert(isTimingPoint, `${stop.id}/${arrival.lineId} claims an official time it does not have`);
        published++;
      } else {
        estimated++;
      }
    }
  }
  assert(published > 0 && estimated > 0, 'expected a mix of published and estimated times');
});

ok('a planned trip states the provenance of every bus leg', () => {
  const plan = planTrips('Fonte dos Ranchos', 'HULA', { now: new Date(2026, 7, 19, 13, 30, 0) })[0] ?? null;
  assert(plan, 'no plan returned');
  for (const segment of plan!.segments) {
    if (segment.type !== 'bus') continue;
    assert(segment.precision === 'published' || segment.precision === 'estimated', 'bus segment has no stated precision');
  }
});

console.log('\narrivals and planning');

ok('a busy stop has a board at midday and none at 04:00', () => {
  const busiest = [...BUS_STOPS].sort((a, b) => b.lines.length - a.lines.length)[0];
  const midday = getArrivalsForStop(busiest.id, new Date(2026, 7, 19, 13, 30, 0));
  assert(midday.stop, 'stop not resolved');
  assert(midday.arrivals.length > 0, `no arrivals at ${busiest.name} at 13:30`);
  assert(midday.arrivals.every((a) => a.etaMinutes >= 0), 'negative ETA');
  const night = getArrivalsForStop(busiest.id, new Date(2026, 7, 19, 4, 0, 0));
  assert(night.arrivals.length === 0, `${night.arrivals.length} arrivals invented at 04:00`);
});

ok('every landmark sits near a real stop', () => {
  // A landmark that drifts away from the network resolves to the wrong stop and the
  // planner then reports "no route". HULA was 818 m out and did exactly that.
  const MAX_M = 600;
  for (const lm of LUGO_LANDMARKS) {
    const nearest = getNearestStopToCoords(lm.lat, lm.lng);
    assert(nearest.walkMeters <= MAX_M, `${lm.name} is ${nearest.walkMeters}m from the nearest stop (${nearest.stop.name})`);
  }
});

ok('named destinations resolve to a well-connected stop', () => {
  for (const q of ['HULA', 'Hospital Lucus Augusti (HULA)', 'Campus USC', 'As Termas', 'Fonte dos Ranchos']) {
    const r = resolveLocationQuery(q);
    assert(r !== null, `${q} did not resolve at all`);
    assert(r!.nearestStop.lines.length > 0, `${q} resolved to an unserved stop`);
  }
});

ok('every quick destination points at a real, distinct place', () => {
  // "Rda. Muralla" once carried Praza Maior's query, so two labelled buttons went to the same
  // square, invisible while an unresolvable query silently became BUS_STOPS[0].
  const landed = new Map<string, string>();
  for (const { label, query } of QUICK_DESTINATIONS) {
    const resolved = resolveLocationQuery(query);
    assert(resolved !== null, `"${label}" (${query}) does not resolve`);
    assert(resolved!.nearestStop.lines.length > 0, `"${label}" resolves to a stop no line serves`);
    const already = landed.get(resolved!.name);
    assert(!already, `"${label}" and "${already}" both land on ${resolved!.name}`);
    landed.set(resolved!.name, label);
  }
});

ok('no two landmarks are written at the same point', () => {
  // Two landmarks once carried the same point, so two places a reader can ask for were one.
  // `pnpm check:landmarks` measures them against OSM; this only asks that no two coincide.
  const seen = new Map<string, string>();
  for (const landmark of LUGO_LANDMARKS) {
    const point = `${landmark.lat},${landmark.lng}`;
    const already = seen.get(point);
    assert(!already, `"${landmark.name}" and "${already}" are both at ${point}`);
    seen.set(point, landmark.name);
  }
});

ok('a place the app does not know resolves to nothing, not to a random stop', () => {
  // It used to fall back to BUS_STOPS[0] while keeping the typed text as the name: a query
  // the app never understood came back as a confident itinerary from somewhere else.
  for (const q of ['<script>', 'zzzzqqqq', 'Puerta del Sol', '!!!!']) {
    assert(resolveLocationQuery(q) === null, `"${q}" resolved to something`);
  }
  assert(planTrips('zzzzqqqq', 'HULA', { now: new Date(2026, 7, 20, 9, 30) }).length === 0, 'planned a trip from a place that does not exist');
});

ok('a street or a place OSM names is found, and lands on itself or on what carries its name', () => {
  // Ruta found only stops and 28 places written by hand: «Rúa do Teatro», «Rúa San Marcos» and
  // «Cines Cristal» found nothing, and «A Corredoira» went to «Pintor Corredoira», 10 km away.
  const at = (q: string) => resolveLocationQuery(q);
  const near = (q: string, name: string, list: { name: string; lat: number; lng: number }[]) => {
    const want = list.find((p) => p.name === name)!;
    const got = at(q);
    return !!got && metresBetween(got.lat, got.lng, want.lat, want.lng) < 400;
  };
  for (const q of ['Rúa do Teatro', 'Rúa San Marcos', 'A Corredoira']) assert(near(q, q, STREETS), `«${q}» did not land on the street`);
  assert(near('Rúa Río Neira 20', 'Rúa Río Neira', STREETS), 'a house number kept the street from being found');
  // A house number that is also a pole's code is still a house number: «Avda. Coruña 131» went
  // to pole 131, in Gándaras. The code alone, or marked as one, still goes to the pole.
  assert(near('Rúa Río Neira 131', 'Rúa Río Neira', STREETS), 'a house number was read as a pole code');
  const pole131 = BUS_STOPS.find((s) => s.code === '131')!;
  for (const q of ['131', 'Cód. 131']) assert(at(q)?.name === pole131.name, `«${q}» did not go to pole 131`);
  assert(near('Cines Cristal', 'Cine Cristal', PLACES), '«Cines Cristal» did not find the cinema');
  // «Rúa J», in an industrial estate, went to «Rúa de Juana Ibarbourou»; «A Ponte» still goes to
  // the neighbourhood's stop and not to a lane of that name in the country.
  assert(near('Rúa J', 'Rúa J', STREETS), '«Rúa J» landed on a street that only begins like it');
  assert(at('A Ponte')?.name === 'A Ponte (cruce Fluvial)', `«A Ponte» landed on ${at('A Ponte')?.name}`);
  // Over the lot: each lands on itself, or on a stop or a place that carries its every word (a
  // village on the stop named after it). Every street; every third place, for the time.
  const lands = (p: { name: string; lat: number; lng: number }) => {
    const got = at(p.name);
    return !!got && (metresBetween(got.lat, got.lng, p.lat, p.lng) < 400 || matchesWordsEitherWay(got.name, p.name));
  };
  for (const s of STREETS) assert(lands(s), `the street «${s.name}» landed on ${at(s.name)?.name}`);
  for (const p of [...PLACES, ...OFFICIAL_PLACES].filter((_, i) => i % 3 === 0)) assert(lands(p), `the place «${p.name}» landed on ${at(p.name)?.name}`);
  // And a name is one place: a bank's nine branches each carry their stop.
  const seen = new Set<string>();
  for (const p of [...PLACES, ...OFFICIAL_PLACES]) {
    assert(!seen.has(normalizeText(p.name)), `two places are called «${p.name}»`);
    seen.add(normalizeText(p.name));
  }
});

ok('a street and a number are read as a door, and nothing else is', () => {
  // A house number used to be cut off and the street's middle given instead: «Rúa da Raíña 12»
  // and «Rúa da Raíña 2» were the same point, up to a kilometre from the door on a long street.
  for (const q of ['raíña 12', 'Rúa da Raíña, 12', '12 raíña', 'Rúa da Raíña nº 12'])
    assert.deepEqual(asAddress(q), { street: q.includes('Rúa') ? 'Rúa da Raíña' : 'raíña', number: '12' }, `«${q}» was not read as a street and a number`);
  assert.deepEqual(asAddress('raíña 12 b'), { street: 'raíña', number: '12B' });
  // A pole's code, a line or a stop asked by number is not a door.
  for (const q of ['101', 'Cód. 605', 'liña 6', 'parada 12', 'línea A 6', 'raíña']) assert.equal(asAddress(q), null, `«${q}» was read as a door`);
});

ok('the door asked for, or the nearest on its side of the street, and said so', () => {
  const streets = ADDRESSES.streets as unknown as AddressStreet[];
  const door = (q: string) => findDoor(streets, q);
  // Rúa da Raíña has 2 and 6 but no 4, and its highest number is 23.
  assert.deepEqual(door('raíña 12'), { name: 'Rúa da Raíña, 12', lat: 43.01135, lng: -7.55625 });
  assert.equal(door('raina 4')?.name, 'Rúa da Raíña, 2', 'a missing even number went to the other side, or to the farther neighbour');
  assert.equal(door('raina 4')?.instead, '4', 'a door other than the one asked for was not said to be one');
  assert.equal(door('raíña 6b')?.name, 'Rúa da Raíña, 6B');
  assert.equal(door('raíña 12b')?.name, 'Rúa da Raíña, 12', 'a letter the street does not have lost the number with it');
  assert.equal(door('raíña 99')?.name, 'Rúa da Raíña, 23', 'a number past the end did not stay on its side, at the last door');
  // A street of a place in several parishes is several streets, the parish in its name; also two
  // lanes the walking network names alike, «Camiño da Costa», 6 km apart.
  for (const name of ['A Estrada (Coeo)', 'O Corral de Abaixo (Pia)', 'Camiño da Costa (San Xoan)'])
    assert(streets.some((s) => s[0] === name), `${name}: the parish no longer tells a place from its namesakes`);
  const names = new Set<string>();
  for (const [name] of streets) {
    assert(!names.has(name), `two streets are called «${name}»: one hides the other's doors`);
    names.add(name);
  }
});

ok('a door found takes Ruta to it, and a stop typed whole is still the stop', () => {
  const raina = findDoor(ADDRESSES.streets as unknown as AddressStreet[], 'raíña 12')!;
  const stop = BUS_STOPS.find((s) => s.name === 'Rúa Armórica 39')!;
  const armorica = findDoor(ADDRESSES.streets as unknown as AddressStreet[], stop.name)!;
  // The worker plans with the doors the page found: it has no book of its own.
  // The street named whole matched itself exactly, over its own door: «Ronda da Muralla 999» was the street's middle.
  const muralla = findDoor(ADDRESSES.streets as unknown as AddressStreet[], 'Ronda da Muralla 999')!;
  knowDoors({ 'raíña 12': raina, 'Rúa da Raíña, 12': raina, 'Ronda da Muralla 999': muralla, [stop.name]: armorica });
  for (const [q, door] of [['raíña 12', raina], ['Rúa da Raíña, 12', raina], ['Ronda da Muralla 999', muralla]] as const) {
    const got = resolveLocationQuery(q)!;
    assert(metresBetween(got.lat, got.lng, door.lat, door.lng) < 1, `«${q}» landed on ${got.name}, not on the door`);
  }
  assert.equal(resolveLocationQuery(stop.name)?.name, stop.name, 'a stop named after its street and number lost to the door');
});

ok('what the reader used comes first in Ruta, behind a name typed whole, and nothing is added that does not answer', () => {
  // «fonte dos ranchos» is three poles: the one taken every day had to be picked out of them every time.
  const poles = BUS_STOPS.filter((s) => s.name.startsWith('Fonte dos Ranchos'));
  assert(poles.length >= 3, 'the Fonte dos Ranchos poles are no longer three');
  const before = suggestionsFor('ranchos');
  const mine = poles.find((s) => before.some((r) => r.id === s.id) && before[0].id !== s.id)!;
  assert(mine, 'every pole but the first has left the suggestions');
  const used = { stops: new Set([mine.id]), ends: [] };
  const after = suggestionsFor('ranchos', used);
  assert.equal(after[0].id, mine.id, 'the pole used before is not first');
  assert(after[0].used && !after.slice(1).some((r) => r.used), 'the clock is on the wrong rows');
  assert.deepEqual(after.map((r) => r.id).sort(), before.map((r) => r.id).sort(), 'the history added or dropped a row instead of ordering them');
  // Typed whole, the place of that name, then the pole: «fonte dos ranchos» is also the square's landmark.
  const square = suggestionsFor('fonte dos ranchos', used);
  assert.equal(square[0].name, 'Fonte dos Ranchos', 'the landmark typed whole lost to a pole used before');
  assert.equal(square[1].id, mine.id, 'the pole used before is not next after the name typed whole');
  // Another pole typed whole is what was asked for.
  const whole = poles.find((s) => s.id !== mine.id)!;
  assert.equal(suggestionsFor(whole.name, used)[0].id, whole.id, 'a stop typed whole lost to one used before');
  // A stop planned to by its name is the stop's row, once.
  const byName = suggestionsFor('ranchos', { stops: new Set<string>(), ends: [mine.name] });
  assert.equal(byName[0].id, mine.id, 'a stop that ended a trip is not first');
  assert.equal(byName.filter((r) => r.name === mine.name).length, 1, 'a stop that ended a trip came twice');
  // A door asked for once comes back at its street's words, where the search offers doors only to a number.
  const trips = { stops: new Set<string>(), ends: ['Rúa da Raíña, 12', 'my_location'] };
  const raina = suggestionsFor('raíña', trips);
  assert.equal(raina[0].name, 'Rúa da Raíña, 12', 'the door of a recent trip is not first at its street');
  assert(raina[0].used, 'the door of a recent trip has no clock');
  assert(!suggestionsFor('hula', trips).some((r) => r.name === 'Rúa da Raíña, 12'), 'a place that does not answer the words was offered');
  assert(!suggestionsFor('my', trips).some((r) => r.name === 'my_location'), 'the position token was offered as a place');
});

await okAsync('the search box puts the places of recent trips first, a door once its file is here', async () => {
  const trips = { stops: new Set<string>(), ends: ['Rúa da Raíña, 12'] };
  if (!addressesLoaded()) assert(!usedSites('raíña', 3, trips).some((s) => s.name === 'Rúa da Raíña, 12'), 'a door stood in the middle of its street before the doors came');
  await loadAddresses();
  const [first] = usedSites('raíña', 3, trips);
  assert.equal(first?.name, 'Rúa da Raíña, 12', 'the door of a recent trip is not the first place');
  assert(first.used, 'the door of a recent trip has no clock');
  const door = findDoor(ADDRESSES.streets as unknown as AddressStreet[], 'raíña 12')!;
  assert(metresBetween(first.lat, first.lng, door.lat, door.lng) < 1, 'the door of a recent trip is not where its door is');
  assert.equal(usedSites('raíña', 3, NOTHING_USED).some((s) => s.name === 'Rúa da Raíña, 12'), false, 'a door was offered with no number and no history');
});

await okAsync('a point picked on the map is planned to that very point, named by its door, and kept whole in a link', async () => {
  // Named by its door's name alone it would have moved: over a 200 m grid of the served city the
  // nearest door was 52 m off at the median, and «Avenida de Madrid, 1» found a stop a kilometre away.
  await loadAddresses();
  const door = findDoor(ADDRESSES.streets as unknown as AddressStreet[], 'raíña 12')!;
  const at = { lat: door.lat + 0.0001, lng: door.lng };
  const q = pointQuery(at.lat, at.lng);
  const place = resolveLocationQuery(q);
  assert(place && metresBetween(place.lat, place.lng, at.lat, at.lng) < 2, 'a picked point was planned to somewhere else');
  assert.equal(place.name, pointName(at, doorFor(q), 'gl'));
  assert.notEqual(place.name, pointName(at, null, 'gl'), 'a point beside a door went without its name');
  // The door where the point is, near it, or none: «Preto de» says it is not that door.
  const named = (metres: number) => pointName(at, { name: 'Rúa X, 1', lat: at.lat + metres / 111_320, lng: at.lng }, 'gl');
  assert.equal(named(10), 'Rúa X, 1');
  assert.equal(named(120), 'Preto de Rúa X, 1');
  assert.equal(named(400), 'Punto no mapa');
  // A link's point far from the network is no place, and not a search for its letters.
  assert.equal(resolveLocationQuery('geo:40.41680,-3.70380'), null, 'a point in Madrid was planned to');
  const trip = { from: 'Praza Maior / Concello de Lugo', to: q, mode: 'now' as const, at: '' };
  assert.deepStrictEqual(screenFromLink(tripSearch(trip)!), { tab: 'plan', trip }, 'the link brought back another question');
  assert(planTrips(trip.from, q, { now: new Date('2026-12-16T10:00:00') }).length > 0, 'no trip to a picked point');
  // Kept among the recent trips, the point is not a name the search offers back.
  assert(!suggestionsFor('geo', { stops: new Set(), ends: [q] }).some((r) => r.name === q), 'a point was offered as a name');
  assert.deepStrictEqual(suggestionsFor(q), [], 'a point in a field opened suggestions');
});

ok('the places import believes a chain and the health service over an old OSM point', () => {
  // OSM kept a bank branch that had closed years before (last edited July 2022): the bank's
  // own branch finder had it 116 m away. And most chemists here are mapped by the owner's name
  // alone, which «farmacia» did not find.
  const node = (id: number, name: string, lat: number, lon: number, tags: Record<string, string>, timestamp = '2022-07-20T00:00:00Z') =>
    ({ type: 'node' as const, id, lat, lon, timestamp, tags: { name, ...tags } });
  const brand = (lat: number, lng: number, properties: Record<string, string>) => ({ lat, lng, layer: 'l', properties });
  const { places, dropped, moved } = mergePlaces({
    osm: [
      node(1, 'Abanca', 43.01114, -7.56705, { amenity: 'bank', 'brand:wikidata': 'Q9598744' }),
      node(2, 'Abanca', 43.01646, -7.5507, { amenity: 'bank' }),
      node(8, 'Abanca', 43.0257, -7.5680, { amenity: 'bank', check_date: '2026-08-01' }),
      node(9, 'Abanca', 42.9989, -7.5490, { amenity: 'bank' }),
      node(3, 'Gadis', 43.01139, -7.56747, { shop: 'supermarket' }),
      node(4, 'María Pérez', 43.01436, -7.56518, { amenity: 'pharmacy' }),
      node(5, 'Farmacia Vella', 43.00797, -7.55156, { amenity: 'pharmacy' }),
      node(7, 'Xosé Bao Lema Rial', 43.0175, -7.5640, { amenity: 'pharmacy' }),
      node(6, 'Colexio de Educación Infantil e Primaria Rosalía de Castro', 43.0049, -7.5539, { amenity: 'school' }),
      node(10, 'Edificio Principal do Colexio Rosalía de Castro', 43.0051, -7.5541, { building: 'school' }),
    ],
    brands: [
      brand(43.01113, -7.56563, { brand: 'Abanca', 'brand:wikidata': 'Q9598744', amenity: 'bank', '@spider': 'abanca_es' }),
      brand(43.01636, -7.55064, { brand: 'Abanca', 'brand:wikidata': 'Q9598744', amenity: 'bank', '@spider': 'abanca_es' }),
      brand(43.0145, -7.5603, { brand: 'Correos', amenity: 'post_box', '@spider': 'correos_mailboxes_es' }),
    ],
    health: [
      { folder: 'Farmacias', name: 'LU-151-F', lat: 43.014361, lng: -7.56518, fields: {} },
      { folder: 'Farmacias', name: 'LU-152-F', lat: 43.01752, lng: -7.56405, fields: { TITULAR1: 'ANA ROCHA VILAR' } },
      { folder: 'Centros de saúde', name: 'CENTRO SAUDE A MILAGROSA', lat: 43.0185, lng: -7.5633, fields: {} },
    ],
    schools: [{ name: 'CEIP Rosalía de Castro', lat: 43.0050, lng: -7.5540 }],
    recentSince: '2025-05-20',
  });
  const named = (re: RegExp) => places.filter((p) => re.test(p.name));
  // The finder puts its other branch on OSM's, so its points are the branches': the old one
  // goes to where the bank has it now, and the move is reported.
  assert(!named(/^Abanca/).some((p) => metresBetween(p.lat, p.lng, 43.01114, -7.56705) < 50), 'the closed branch is still a place');
  assert(named(/^Abanca/).some((p) => metresBetween(p.lat, p.lng, 43.01113, -7.56563) < 30), `the branches are ${JSON.stringify(named(/^Abanca/))}`);
  assert(moved.some((d) => d.name === 'Abanca' && /branch finder/.test(d.why)), 'the move was not reported');
  // One the finder does not list stays if somebody checked it on the spot lately, and goes if not.
  assert(named(/^Abanca/).some((p) => metresBetween(p.lat, p.lng, 43.0257, -7.568) < 30), 'a branch checked this summer was dropped');
  assert(!named(/^Abanca/).some((p) => metresBetween(p.lat, p.lng, 42.9989, -7.549) < 30) && dropped.some((d) => /finder/.test(d.why)), 'an unchecked branch the finder lacks stayed');
  assert(named(/^Abanca/).length === 3, `the branches are ${JSON.stringify(named(/^Abanca/))}`);
  // A chain the finder does not cover keeps OSM's; a letterbox is no destination.
  assert(named(/^Gadis$/).length === 1, 'a chain without a branch finder lost its branch');
  assert(!named(/^Correos/).length, 'a letterbox became a place');
  // The chemist SERGAS lists keeps its door's name, now findable; the one it does not list goes.
  assert(named(/^Farmacia María Pérez$/).length === 1, `the chemists are ${JSON.stringify(named(/Farmacia/))}`);
  assert(!named(/Vella/).length && dropped.some((d) => /Vella/.test(d.name)), 'a chemist SERGAS does not list was kept');
  // One whose owner, as OSM has it, is not the one SERGAS lists there is a chemist, not that person's.
  assert(!named(/Bao Lema/).length && named(/^Farmacia$/).length === 1, `the old owner's name stayed: ${JSON.stringify(named(/Farmacia/))}`);
  // A health centre OSM lacks comes from SERGAS, written as words; a school by its official name.
  assert(named(/^Centro de Saúde A Milagrosa$/).length === 1, `the health centres are ${JSON.stringify(places.map((p) => p.name))}`);
  assert(named(/^CEIP Rosalía de Castro$/).length === 1 && !named(/^(Colexio de Educación|Edificio Principal)/).length, 'the school kept two names');
  assert(places.filter((p) => p.source === 'official').every((p) => !/^(Abanca|Gadis)/.test(p.name)), 'a chain came out as official');
  assert(tidyName('HOSPITAL DE CALDE (PSIQUIATRICO)') === 'Hospital de Calde (Psiquiátrico)', tidyName('HOSPITAL DE CALDE (PSIQUIATRICO)'));
  assert(tidyName('CENTRO INTEGRAL SANITARIO (CIS) DE LUGO') === 'Centro Integral Sanitario (CIS) de Lugo', tidyName('CENTRO INTEGRAL SANITARIO (CIS) DE LUGO'));
});

ok("the Catastro's street names come out as a reader writes them", () => {
  // The Catastro writes a type code, no accents, the article after the name and a parish in
  // brackets, all cut at the 28th letter: «Infanta Elena Duquesa De» kept the word cut in two.
  const cases: [string, string][] = [
    ['PZ LIBERDADE (DA)', 'Praza da Liberdade'],
    ['KL ABROTIGAS, DAS', 'Carril das Abrotigas'],
    ['RU SAN ROQUE', 'Rúa San Roque'],
    ['LG SILVA (A) (SAN XOAN DO CAMP', 'A Silva'],
    ['AV INFANTA ELENA DUQUESA DE', 'Avenida Infanta Elena Duquesa'],
  ];
  for (const [raw, want] of cases) assert.equal(tidyStreet(raw), want, raw);
  // The parish tells namesakes apart; one cut at the 28th letter loses its last, half word.
  assert.equal(parishOf('LG SILVA (A) (SAN XOAN DO CAMP'), 'San Xoan');
  assert.equal(parishOf('LG ESTRADA (A) (COEO)'), 'Coeo');
  // Two O Corral de Abaixo 12.8 km apart were one street when a parish cut to one word was dropped whole.
  assert.equal(parishOf('LG CORRAL DE ABAIXO (O) (PIA'), 'Pia');
  // The walking network's name wins when the doors stand along the same street, not another kind of street with that name.
  assert(sameStreet('Rúa da Raíña', 'Rúa Raíña'), 'the same street, spelt two ways, was two');
  assert(!sameStreet('Travesía das Hortas', 'Carril das Hortas'), 'a lane took the name of the alley beside it');
  assert(!sameStreet('Rúa San Roque', 'Rúa San Marcos'), 'two streets that share a word were one');
});

ok('every stop has a door near it, and the doors are counted as the Catastro has them', () => {
  // 18,550 addresses with a number on 21 Aug 2026, less the ones the same number repeats in a
  // street; a door that moved into the country, or a street lost in the import, moves these.
  const streets = ADDRESSES.streets as unknown as AddressStreet[];
  const doors = streets.flatMap((s) => s[1]);
  assert(streets.length > 1000 && doors.length > 18000 && doors.length <= 18550, `${streets.length} streets and ${doors.length} doors`);
  const gaps = BUS_STOPS.map((stop) => Math.min(...doors.map(([, lat, lng]) => metresBetween(stop.lat, stop.lng, lat, lng)))).sort((a, b) => a - b);
  const median = gaps[Math.floor(gaps.length / 2)];
  assert(median < 40, `the door nearest a stop is a median ${Math.round(median)} m away: the doors are not where the stops are`);
});

ok('a place a search found gone stays out until OSM has it edited again', () => {
  // A third of OSM's shops untouched since before 2023 were no longer where OSM had them when
  // searched for one by one (November 2026). The verdict holds for the edit it was made on: a
  // later edit is somebody's newer account of the place, and wins.
  const bar = (id: number, name: string, lat: number, timestamp: string) =>
    ({ type: 'node' as const, id, lat, lon: -7.5590, timestamp, tags: { name, amenity: 'bar' } });
  const gone = [
    { osm: 'node/1', name: 'Bar Pechado', edited: '2019-03-01T10:00:00Z', seen: 'closed' as const },
    { osm: 'node/2', name: 'Bar Reaberto', edited: '2019-03-01T10:00:00Z', seen: 'absent' as const },
  ];
  const { places, dropped, lapsed } = mergePlaces({
    osm: [bar(1, 'Bar Pechado', 43.0108, '2019-03-01T10:00:00Z'), bar(2, 'Bar Reaberto', 43.0120, '2026-12-01T10:00:00Z'), bar(3, 'Bar Aberto', 43.0130, '2019-03-01T10:00:00Z')],
    brands: [],
    health: [],
    schools: [],
    recentSince: '2025-05-20',
    gone,
    checkedOn: '2026-11-21',
  });
  const names = places.map((p) => p.name);
  assert(!names.includes('Bar Pechado') && dropped.some((d) => d.name === 'Bar Pechado' && /closed/.test(d.why)), `the closed bar stayed: ${JSON.stringify(names)}`);
  assert(names.includes('Bar Reaberto') && lapsed.some((d) => d.name === 'Bar Reaberto'), 'a bar edited after the search stayed out, or was not listed to search again');
  assert(names.includes('Bar Aberto'), 'a bar the search did not touch went');
});

ok('the tile archive of the brands is addressed as PMTiles numbers its tiles', () => {
  // The spec's own examples: the zooms above count first, then the Hilbert curve.
  assert.deepStrictEqual([tileId(0, 0, 0), tileId(1, 0, 0), tileId(1, 0, 1), tileId(1, 1, 1), tileId(1, 1, 0), tileId(2, 0, 0)], [0, 1, 2, 3, 4, 5]);
});

ok('a real corridor plans end to end', () => {
  // Line 5ES is published as "Fonte dos Ranchos => ... => HULA". Pinned to a time: read
  // off the wall clock these passed by day and failed after the last bus.
  const plan = planTrips('Fonte dos Ranchos', 'Hospital Lucus Augusti (HULA)', {
    now: new Date(2026, 7, 20, 9, 30),
  })[0] ?? null;
  assert(plan, 'no plan for Fonte dos Ranchos -> HULA, a corridor a single line covers');
  assert(plan!.durationMinutes > 0 && plan!.durationMinutes < 240, `implausible duration: ${plan!.durationMinutes} min`);
});

ok('walking estimates account for the street detour', () => {
  const w = estimateWalk(1000);
  assert(w.meters > 1000, 'walk should be longer than the straight line');
  assert(w.minutes >= 15 && w.minutes <= 20, `implausible walking time: ${w.minutes} min`);
});

ok('planning two connected stops returns a usable itinerary', () => {
  const busiest = [...BUS_STOPS].sort((a, b) => b.lines.length - a.lines.length)[0];
  const line = BUS_LINES.find((l) => l.id === busiest.lines[0])!;
  const dir = line.directions.find((d) => d.stops.indexOf(busiest.id) < d.stops.length - 3)!;
  const from = busiest.id;
  const to = dir.stops[dir.stops.indexOf(busiest.id) + 3];

  const plan = planTrips(from, to, { now: new Date(2026, 7, 20, 9, 30) })[0] ?? null;
  assert(plan, 'no plan returned for two stops on the same line');
  assert(plan!.segments.length > 0, 'empty plan');
  assert(plan!.durationMinutes > 0, 'zero-length trip');
  assert(plan!.segments.every((s) => s.durationMinutes >= 0), 'negative segment duration');
});

ok('an empty board still says when the next bus is', () => {
  // "No departures right now" leaves someone at the stop at 03:00 with no idea whether to
  // wait or go home. Every served stop can name its next departure, across a Sunday into Monday.
  const busiest = [...BUS_STOPS].sort((a, b) => b.lines.length - a.lines.length)[0];
  for (const now of [new Date(2026, 7, 21, 3, 15), new Date(2026, 7, 20, 23, 59), new Date(2026, 7, 23, 6, 0)]) {
    const { arrivals } = getArrivalsForStop(busiest.id, now);
    const next = nextServiceAtStop(busiest.id, now);
    assert(next, 'no next departure offered');
    assert(next!.minutesAway > 0, 'the next departure is in the past');
    if (arrivals.length === 0) assert(next!.minutesAway > 1, 'an empty board should not have a bus arriving now');
  }
});

ok('a line badge can be read', () => {
  // White text on the line colour at 10 px is the one thing a passenger reads at a glance;
  // five lines used to fail WCAG AA for small text.
  const luminance = (hex: string) => {
    const n = parseInt(hex.slice(1), 16);
    const channel = (v: number) => {
      const c = v / 255;
      return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
    };
    return 0.2126 * channel((n >> 16) & 255) + 0.7152 * channel((n >> 8) & 255) + 0.0722 * channel(n & 255);
  };
  for (const line of BUS_LINES) {
    assert(/^#[0-9a-f]{6}$/i.test(line.color), `line ${line.number} has no usable colour`);
    const contrast = 1.05 / (luminance(line.color) + 0.05);
    assert(contrast >= 4.5, `line ${line.number}: white on ${line.color} is ${contrast.toFixed(2)}:1, under the 4.5 small text needs`);
  }
});

console.log('\nitineraries hold together');

/** Segment times in minutes, unwrapped across midnight. A plan only ever moves forward. */
const timeline = (plan: { segments: { departureTime?: string; arrivalTime?: string }[] }): number[] => {
  const raw = plan.segments.flatMap((s) => [
    parseTimeToMinutes(s.departureTime!),
    parseTimeToMinutes(s.arrivalTime!),
  ]);
  let day = 0;
  return raw.map((t, i) => {
    if (i > 0 && t + day < raw[i - 1] + day) day += 1440;
    return t + day;
  });
};

/**
 * A fixed spread of city trips, planned at one moment. Planned once a moment and shared: the
 * checks that use it only read it, and planning it for each was the slowest part of the suite.
 */
const sampled = new Map<number, ReturnType<typeof planTrips>>();
const sampleTrips = (now: Date) => {
  const known = sampled.get(now.getTime());
  if (known) return known;
  const urban = BUS_STOPS.filter((s) => s.zone !== 'Rural');
  const out: ReturnType<typeof planTrips> = [];
  for (let i = 0; i < 120; i++) {
    const a = urban[(i * 37) % urban.length];
    const b = urban[(i * 91 + 13) % urban.length];
    if (a.id !== b.id) out.push(...planTrips(a.name, b.name, { now }));
  }
  sampled.set(now.getTime(), out);
  return out;
};

/** Rush hour, afternoon, after the last bus, and a Sunday. */
const WHEN = [
  new Date(2026, 7, 20, 8, 15),
  new Date(2026, 7, 20, 16, 52),
  new Date(2026, 7, 20, 23, 40),
  new Date(2026, 7, 23, 12, 0),
];

ok('no itinerary asks you to board a bus that already left', () => {
  for (const now of WHEN) {
    for (const plan of sampleTrips(now)) {
      const times = timeline(plan);
      for (let i = 1; i < times.length; i++) {
        assert(times[i] >= times[i - 1], `plan runs backwards: ${plan.segments.map((s) => `${s.type} ${s.departureTime}-${s.arrivalTime}`).join(' | ')}`);
      }
    }
  }
}, 'trips-sampled-at-WHEN');

ok('a transfer leaves time to actually change bus', () => {
  for (const now of WHEN) {
    for (const plan of sampleTrips(now)) {
      const times = timeline(plan);
      const rides = plan.segments.map((s, i) => (s.type === 'bus' ? i : -1)).filter((i) => i >= 0);
      for (let k = 1; k < rides.length; k++) {
        const gap = times[rides[k] * 2] - times[rides[k - 1] * 2 + 1];
        assert(gap >= 2, `only ${gap} min to change bus`);
      }
    }
  }
}, 'trips-sampled-at-WHEN');

ok('no itinerary rides the same line twice', () => {
  // Getting off a 5.1 to wait for another 5.1 was offered, and makes no sense.
  for (const now of WHEN) {
    for (const plan of sampleTrips(now)) {
      const ids = plan.segments.filter((s) => s.type === 'bus').map((s) => s.line!.id);
      assert(new Set(ids).size === ids.length, `rides ${ids.join(' > ')}`);
    }
  }
}, 'trips-sampled-at-WHEN');

ok('an hours-long walk is never the headline suggestion when a bus exists', () => {
  // Ranking on duration alone made a 168-minute walk beat a bus 285 minutes out on a twice-
  // a-day branch. The walk stays in the list and stops leading it; the ceiling is 75 min,
  // because an hour on foot that beats a five-hour wait is still the honest answer.
  const now = new Date(2026, 7, 20, 9, 30);
  const served = BUS_STOPS.filter((s) => s.lines.length > 0);
  let checked = 0;
  // Only two places too far apart to walk between in 75 minutes can lead with a longer walk,
  // so the sample is every hundredth such pair. The stride it replaced came back round after
  // 417 stops: it planned 334 pairs 1,602 times and judged six distinct cases.
  const at = new Map(served.map((s) => [s.id, resolveLocationQuery(s.name)]));
  const far = served.flatMap((a) =>
    served
      .filter((b) => {
        const [p, q] = [at.get(a.id), at.get(b.id)];
        return a.id !== b.id && !!p && !!q && estimateWalk(getDistanceMeters(p.lat, p.lng, q.lat, q.lng)).minutes > 75;
      })
      .map((b) => [a, b] as const),
  );
  for (let i = 0; i < far.length; i += 100) {
    const [a, b] = far[i];
    const plans = planTrips(a.name, b.name, { now });
    const top = plans[0];
    if (!top || top.segments.some((seg) => seg.type === 'bus')) continue;
    if (top.durationMinutes <= 75) continue;
    checked++;
    const bus = plans.find((p) => p.segments.some((seg) => seg.type === 'bus'));
    assert(!bus, `${a.name} → ${b.name}: leads with a ${top.durationMinutes} min walk while a bus plan exists (${bus?.durationMinutes} min)`);
  }
  assert(checked >= 20, `only ${checked} long-walk plans found to judge`);
});

ok('the options offered are visibly different from each other', () => {
  const now = new Date(2026, 7, 20, 16, 52);
  const urban = BUS_STOPS.filter((s) => s.zone !== 'Rural');
  for (let i = 0; i < 60; i++) {
    const a = urban[(i * 37) % urban.length];
    const b = urban[(i * 91 + 13) % urban.length];
    if (a.id === b.id) continue;
    const labels = planTrips(a.name, b.name, { now }).map((p) => p.segments.filter((s) => s.type === 'bus').map((s) => s.line!.number).join('>') || 'walk');
    assert(new Set(labels).size === labels.length, `duplicate option "${labels.join(', ')}"`);
  }
});

console.log('\ntranslations');

ok('a hint that says "press the star" also says the name a screen reader gives it', () => {
  // WCAG 1.3.3. The three empty states said only "press the star", and the button is named
  // "Engadir a gardadas": a screen reader reads the name, never the shape, so the
  // instruction pointed at a control nobody listening could find.
  for (const lang of LANGS) {
    const t = translations(lang);
    for (const [hint, name] of [
      [t.stopHome.emptyBody, t.arrivals.fav],
      [t.favourites.noFavoriteStopsHint, t.arrivals.fav],
      [t.favourites.noFavoriteLinesHint, t.lines.saveLine],
    ]) {
      assert(hint.includes(name), `${lang}: "${hint}" points at the star without its name, "${name}"`);
    }
  }
});

ok('the word under a board action is a word of the name a screen reader gives it, in every language', () => {
  // WCAG 2.5.3. The board's icons gained a word under them; voice control says the word it
  // sees, and finds nothing if the name is other words. The browser audit renders one
  // language, so a translation could break it unseen.
  const words = (s: string) => ` ${s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, ' ').trim()} `;
  for (const lang of LANGS) {
    const t = translations(lang);
    const c = t.arrivals.captions;
    for (const [shown, name] of [
      [c.fav, t.arrivals.fav],
      [c.fav, t.lines.saveLine],
      [c.map, t.arrivals.map],
      [c.planTo, t.arrivals.planTo],
      [c.alarm, t.arrivals.alarmCta],
      [c.watch, t.arrivals.watchCta(5)],
    ]) {
      assert(words(name).includes(words(shown)), `${lang}: the button shows "${shown}" but is named "${name}"`);
    }
  }
});

ok('no translated string is blank', () => {
  for (const lang of LANGS) {
    const blanks: string[] = [];
    const walk = (node: unknown, path: string) => {
      if (typeof node === 'string') {
        if (!node.trim()) blanks.push(path);
      } else if (Array.isArray(node)) node.forEach((v, i) => walk(v, `${path}[${i}]`));
      else if (node && typeof node === 'object') {
        for (const [k, v] of Object.entries(node)) walk(v, path ? `${path}.${k}` : k);
      }
    };
    walk(translations(lang), '');
    assert(blanks.length === 0, `${lang} has empty strings at: ${blanks.join(', ')}`);
  }
});

ok('every language can plan a trip and gets prose in that language', () => {
  // An engine ignoring `lang` would hand back Galician, or interpolate `undefined`, and a
  // non-empty check would pass on it. The same trip has to read differently in each language.
  const now = new Date(2026, 7, 20, 9, 30);
  const byLang = new Map<string, string>();

  for (const lang of LANGS) {
    const plans = planTrips('Fonte dos Ranchos', 'Hospital Lucus Augusti (HULA)', { now, lang });
    assert(plans.length > 0, `${lang}: no plan at all`);
    for (const segment of plans[0].segments) {
      assert(segment.instruction.trim().length > 0, `${lang}: a segment has no instruction`);
      assert(!segment.instruction.includes('undefined'), `${lang}: "undefined" leaked into "${segment.instruction}"`);
    }
    byLang.set(lang, plans[0].segments.map((seg) => seg.instruction).join(' | '));
  }

  const distinct = new Set(byLang.values());
  assert(
    distinct.size === LANGS.length,
    `the itinerary text is identical across languages — the engine is ignoring lang: ` +
      [...byLang].map(([lang, text]) => `${lang}: ${text.slice(0, 70)}`).join('  //  '),
  );
});

ok('the trip companion counts stops against the list, and never backwards', () => {
  // The one piece of the ride mode with no equivalent elsewhere, and the one that can be
  // wrong without looking wrong: a GPS fix counted against the plan's own stop list.
  const now = new Date(2026, 8, 8, 9, 0, 0);
  const plan = planTrips('Fonte dos Ranchos', 'Hospital Lucus Augusti (HULA)', { now })[0];
  assert(plan, 'no plan to follow');
  const leg = plan.segments.find((seg) => seg.type === 'bus');
  assert(leg?.fromStop && leg.toStop, 'the plan has no bus leg to ride');

  const direction = leg.line?.directions.find((d) => d.id === leg.directionId) ?? leg.line?.directions[0];
  const ids = direction?.stops ?? [];
  const ride = ids.slice(ids.indexOf(leg.fromStop!.id), ids.indexOf(leg.toStop!.id) + 1);
  assert(ride.length >= 4, `the ride is only ${ride.length} stops; this check needs a few`);
  const at = (id: string) => {
    const stop = BUS_STOPS.find((s) => s.id === id)!;
    return { lat: stop.lat, lng: stop.lng };
  };

  // At the boarding pole: nothing behind you, the whole ride ahead.
  const start = tripProgress(plan, at(ride[0]));
  assert(start.stops.length === ride.length, `${start.stops.length} stops shown for a ride of ${ride.length}`);
  assert(start.stopsRemaining === ride.length - 1, `${start.stopsRemaining} left at the very first stop`);
  assert(!start.arrived, 'arrived before the bus moved');

  // Riding: the count falls, and the stops behind are marked.
  let seen = rememberPassed(start, new Set());
  const middle = Math.floor(ride.length / 2);
  const half = tripProgress(plan, at(ride[middle]), seen);
  assert(half.stopsRemaining < start.stopsRemaining, `the count did not move between stop 0 and stop ${middle}`);
  assert(half.stops[0].passed && half.stops[middle].passed, 'the stops behind are not marked');
  assert(!half.stops[half.stops.length - 1].passed, 'the alighting stop is marked before arriving');

  // A fix between stops must not walk the count backwards: the phone does not report at
  // every pole, so what was already reached is carried, or the list un-ticks itself.
  seen = rememberPassed(half, seen);
  const nowhere = tripProgress(plan, { lat: 43.05, lng: -7.65 }, seen);
  assert(nowhere.stopsRemaining === half.stopsRemaining, `the count moved from ${half.stopsRemaining} to ${nowhere.stopsRemaining} on a fix between stops`);

  // At the alighting pole: nothing left, and it says so.
  const end = tripProgress(plan, at(ride[ride.length - 1]), seen);
  assert(end.arrived, 'standing at the alighting stop and the mode has not noticed');
  assert(end.stopsRemaining === 0, `${end.stopsRemaining} stops left while standing at the last one`);
  assert(end.metresToAlighting !== null && end.metresToAlighting < AT_STOP_RADIUS_M, 'the distance is wrong at the pole');

  // The radius is wider than thirteen of the published gaps, and that is known rather than
  // tuned away; what must not happen is the count growing quietly after a re-import. One is
  // the two sides of one road, where the 5.1 turns round between them, and two are the poles
  // either side of the crossing where the 5.2 and the 5DS turn since they stopped going on past it.
  // Three are the first two poles of the 1.1, the 1.2 and the 1.4, which the page had as one.
  let tight = 0;
  for (const line of BUS_LINES) {
    for (const direction of line.directions) {
      for (let i = 1; i < direction.stops.length; i++) {
        const a = BUS_STOPS.find((s) => s.id === direction.stops[i - 1]);
        const b = BUS_STOPS.find((s) => s.id === direction.stops[i]);
        if (a && b && getDistanceMeters(a.lat, a.lng, b.lat, b.lng) < AT_STOP_RADIUS_M) tight++;
      }
    }
  }
  assert(tight <= 13, `${tight} consecutive pairs are closer than the ${AT_STOP_RADIUS_M} m radius, up from 13`);

  // Six directions double back along their own avenue, so two stops far apart in the list
  // sit within the radius of each other. Taking the furthest in range ticked nine stops at
  // once; at every such pair the earlier pole must be the one counted.
  let doubledBack = 0;
  for (const line of BUS_LINES) {
    for (const direction of line.directions) {
      const poles = direction.stops.map((id) => BUS_STOPS.find((s) => s.id === id)!).filter(Boolean);
      for (let i = 0; i < poles.length; i++) {
        for (let j = i + 2; j < poles.length; j++) {
          if (getDistanceMeters(poles[i].lat, poles[i].lng, poles[j].lat, poles[j].lng) > AT_STOP_RADIUS_M) continue;
          doubledBack++;
          // A ride that boards before the near pair and gets off after it.
          const from = poles[Math.max(0, i - 1)];
          const to = poles[poles.length - 1];
          const synthetic = {
            segments: [{ type: 'bus', line, directionId: direction.id, fromStop: from, toStop: to }],
          } as unknown as RoutePlanResult;
          const behind = new Set(poles.slice(0, i).map((p) => p.id));
          const here = tripProgress(synthetic, { lat: poles[i].lat, lng: poles[i].lng }, behind);
          const later = here.stops.find((s) => s.id === poles[j].id);
          assert(
            later && !later.passed,
            `${line.number} ${direction.id}: standing at stop ${i} (${poles[i].name}) marks stop ${j} (${poles[j].name}) passed, ${getDistanceMeters(poles[i].lat, poles[i].lng, poles[j].lat, poles[j].lng).toFixed(0)} m away`,
          );
          assert(here.stops.find((s) => s.id === poles[i].id)?.passed, `${line.number} ${direction.id}: stop ${i} itself is not marked`);
        }
      }
    }
  }
  assert(doubledBack >= 6, `only ${doubledBack} doubled-back pairs found; the check is not checking`);
});

ok('the trip companion moves through its phases on fixes alone, rings once a leg, and carries a transfer', () => {
  // The mode is a cursor over plan.segments driven by fixes: nobody is on the bus until seen
  // past the boarding pole, the alert rings once a leg, and a transfer walk does not hand
  // the cursor back to the bus just left.
  const now = new Date(2026, 8, 8, 9, 0, 0);
  const plan = planTrips('Intercentros Campus Universitario USC', 'Hospital Lucus Augusti (HULA)', { now })[0];
  assert(plan, 'no plan to follow');
  const legs = plan.segments.flatMap((seg, i) => (seg.type === 'bus' ? [i] : []));
  assert(legs.length === 2, `this check needs a transfer and the plan has ${legs.length} bus legs`);
  const [first, second] = legs.map((i) => plan.segments[i]);
  assert(first.toStop && second.fromStop && first.toStop.id !== second.fromStop.id, 'this check needs a transfer that walks between two poles');
  const at = (stop: { lat: number; lng: number }) => ({ lat: stop.lat, lng: stop.lng });
  const stopsOf = (leg: number) => {
    const seg = plan.segments[leg];
    const dir = seg.line!.directions.find((d) => d.id === seg.directionId)!;
    return dir.stops.slice(dir.stops.indexOf(seg.fromStop!.id), dir.stops.indexOf(seg.toStop!.id) + 1)
      .map((id) => BUS_STOPS.find((s) => s.id === id)!);
  };
  const ride1 = stopsOf(legs[0]);
  const ride2 = stopsOf(legs[1]);

  let state = startTrip(plan, null, null);
  assert(tripPhase(state, null) === 'waiting', 'a trip just started is not waiting');
  assert(currentLeg(state, null) === legs[0], 'the first leg on screen is not the first bus');

  // Standing at the boarding pole is still waiting: the pole is the first stop.
  let progress = tripProgress(plan, at(ride1[0]), new Set(state.seen));
  let step = advanceTrip(state, progress);
  state = step.state;
  assert(!step.ring, 'rang at the boarding pole');
  assert(tripPhase(state, progress) === 'waiting', 'boarding pole counted as riding');

  // Past the second stop: riding, no alert yet.
  progress = tripProgress(plan, at(ride1[1]), new Set(state.seen));
  step = advanceTrip(state, progress);
  state = step.state;
  assert(!step.ring, 'rang two stops into the ride');
  assert(tripPhase(state, progress) === 'riding', `phase is ${tripPhase(state, progress)} past the second stop`);
  assert(state.boardedLeg === legs[0], 'riding, but the leg was not recorded as boarded');

  // At the alighting pole: the alert, once. A second fix at the same pole is silent.
  progress = tripProgress(plan, at(ride1[ride1.length - 1]), new Set(state.seen));
  step = advanceTrip(state, progress);
  state = step.state;
  assert(step.ring, 'no alert on reaching the alighting pole');
  assert(state.alertedLeg === legs[0], 'the alert was not recorded against its leg');
  step = advanceTrip(state, tripProgress(plan, at(ride1[ride1.length - 1]), new Set(state.seen)));
  assert(!step.ring, 'the alert rang twice for one leg');
  state = step.state;

  // The cursor is on the second bus now, and stays there on the walk to its pole.
  progress = tripProgress(plan, at(second.fromStop!), new Set(state.seen));
  assert(progress.segmentIndex === legs[1], `after alighting the cursor is on segment ${progress.segmentIndex}, not the second bus`);
  assert(tripPhase(state, progress) === 'waiting', 'arrived at the transfer pole and not waiting');
  step = advanceTrip(state, progress);
  assert(!step.ring, 'rang for the second bus while waiting for it');
  state = step.state;

  // Ride the second bus to the end: the last ride done is the walk to the door.
  for (const stop of ride2.slice(1)) {
    progress = tripProgress(plan, at(stop), new Set(state.seen));
    state = advanceTrip(state, progress).state;
  }
  assert(state.alertedLeg === legs[1], 'the second leg never rang');
  assert(tripPhase(state, progress) === 'walking', `phase is ${tripPhase(state, progress)} at the last pole`);

  // The approach is where a second ring would be heard: fixes inside the alarm radius, short
  // of the pole. With the once-a-leg guard taken out it rang on every fix, and the walk above
  // never noticed, because at the pole the cursor has already moved on to the next leg.
  let approach = advanceTrip(startTrip(plan, null, null), tripProgress(plan, at(ride1[1]), new Set())).state;
  const pole = ride1[ride1.length - 1];
  const rang = [0.0016, 0.001].map((north) => {
    const step = advanceTrip(approach, tripProgress(plan, { lat: pole.lat + north, lng: pole.lng }, new Set(approach.seen)));
    approach = step.state;
    return step.ring;
  });
  assert(rang.filter(Boolean).length === 1, `two fixes approaching the alighting pole rang ${rang.filter(Boolean).length} times`);
});

ok('the trip companion asks about a missed bus and answers with the timetable, or with the truth that there is none', () => {
  // A missed bus is asked, not guessed, three minutes past the printed departure; "no" reads
  // the next run of that line from that pole, and says so when there is none left today.
  const now = new Date(2026, 8, 8, 9, 0, 0);
  const plan = planTrips('Fonte dos Ranchos', 'Hospital Lucus Augusti (HULA)', { now })[0];
  assert(plan, 'no plan to follow');
  const leg = plan.segments.findIndex((seg) => seg.type === 'bus');
  const state = startTrip(plan, null, null);
  const departure = legTimes(state, leg).departureMinutes;
  const clock = (minutes: number) => new Date(2026, 8, 8, Math.floor(minutes / 60), Math.round(minutes % 60), 0);

  assert(!shouldAskIfMissed(state, null, clock(departure)), 'asked at the printed departure itself');
  assert(!shouldAskIfMissed(state, null, clock(departure + MISSED_AFTER_MIN - 1)), 'asked inside the margin');
  assert(shouldAskIfMissed(state, null, clock(departure + MISSED_AFTER_MIN)), 'not asked once the margin has passed');

  // "Yes": riding, and the question is gone.
  const onIt = confirmBoarded(state, null);
  assert(tripPhase(onIt, null) === 'riding', 'said yes and still waiting');
  assert(!shouldAskIfMissed(onIt, null, clock(departure + 30)), 'still asking after a yes');

  // "No": the next run of the same line from the same pole, later than the one missed.
  const later = missedBus(state, null, clock(departure + MISSED_AFTER_MIN), 'gl');
  const next = legTimes(later, leg);
  assert(later.replacement && later.replacement.leg === leg, 'no replacement recorded');
  assert(!next.none, 'the timetable had a later run and the mode said there was none');
  assert(next.departureMinutes > departure, `the next run (${next.departureMinutes}) is not after the missed one (${departure})`);
  assert(['published', 'estimated'].includes(next.precision), 'the replacement departure carries no provenance');
  assert(!shouldAskIfMissed(later, null, clock(next.departureMinutes)), 'asking again before the new departure');
  assert(shouldAskIfMissed(later, null, clock(next.departureMinutes + MISSED_AFTER_MIN)), 'the new departure can never be missed');

  // Late enough that the line is done for the day: the answer is that it was the last.
  const lastDeparture = parseTimeToMinutes(plan.segments[leg].line!.lastDeparture);
  const gone = missedBus(state, null, clock(lastDeparture + 30), 'gl');
  assert(gone.replacement?.none, 'nothing left today and the mode offered a bus');
  assert(!shouldAskIfMissed(gone, null, clock(lastDeparture + 90)), 'asking about a bus it already said does not exist');
});

ok('"Vou nesta" rises to the top in the ten minutes before the bus, and a fix can only keep it down', () => {
  // The button is always there; ten minutes before the first bus it leads the answer, and
  // the planner's one-shot fix can only say "not at the pole", never "at the pole".
  const now = new Date(2026, 8, 8, 9, 0, 0);
  const plan = planTrips('Fonte dos Ranchos', 'Hospital Lucus Augusti (HULA)', { now })[0];
  assert(plan, 'no plan to follow');
  const first = plan.segments.find((seg) => seg.type === 'bus')!;
  const departure = parseTimeToMinutes(first.departureTime!);
  const clock = (minutes: number) => new Date(2026, 8, 8, Math.floor(minutes / 60), Math.round(minutes % 60), 0);

  assert(!boardingIsNow(plan, clock(departure - BOARDING_SOON_MIN - 1)), 'prominent eleven minutes out');
  assert(boardingIsNow(plan, clock(departure - BOARDING_SOON_MIN)), 'not prominent ten minutes out');
  assert(boardingIsNow(plan, clock(departure)), 'not prominent at the printed minute');
  assert(!boardingIsNow(plan, clock(departure + 1)), 'prominent after the bus has gone');

  const pole = first.fromStop!;
  assert(boardingIsNow(plan, clock(departure - 2), { lat: pole.lat, lng: pole.lng }), 'at the pole, in time, and not prominent');
  assert(!boardingIsNow(plan, clock(departure - 2), { lat: pole.lat + 0.01, lng: pole.lng }), 'a kilometre away and prominent');
  assert(boardingIsNow(plan, clock(departure - 2), null), 'no fix, in time, and not prominent');
});

ok('a trip survives a reload with its lines put back by id, and refuses one it cannot rebuild', () => {
  // The trip is kept on the device so a locked phone does not end it; lines travel as ids
  // and a copy naming a line the dataset no longer has is dropped, not half-rebuilt.
  const now = new Date(2026, 8, 8, 9, 0, 0);
  const plan = planTrips('Fonte dos Ranchos', 'Hospital Lucus Augusti (HULA)', { now })[0];
  assert(plan, 'no plan to follow');
  const state = { ...startTrip(plan, { name: 'A', lat: 43, lng: -7.5 }, null, now), seen: ['s1'], boardedLeg: 1 };

  const text = packTrip(state);
  assert(!/"directions"/.test(text), 'the copy carries whole lines, not ids');
  const back = unpackTrip(text, now);
  assert(back, 'the copy could not be read back');
  assert(back.plan.segments.every((seg, i) => (seg.line?.id ?? null) === (plan.segments[i].line?.id ?? null)), 'lines did not come back by id');
  assert(back.plan.arrivalTime === plan.arrivalTime && back.seen[0] === 's1' && back.boardedLeg === 1, 'state lost on the way back');
  assert(back.origin?.name === 'A', 'the origin was lost');

  assert(unpackTrip('not json', now) === null, 'garbage came back as a trip');
  assert(unpackTrip(null, now) === null, 'nothing came back as a trip');
  assert(unpackTrip(text.replace(/"lineId":"[^"]+"/, '"lineId":"gone"'), now) === null, 'a line the dataset lacks was rebuilt');
});

ok('a ride is taken up again after the browser was closed, and is gone once it is over', () => {
  // Kept with the tab, closing the browser on the bus lost the ride, and the planner offers no
  // bus that has already left. Kept on the device, a ride nobody left would open the app that
  // evening and stay as a record of where somebody went, so it ends by itself.
  const now = new Date(2026, 8, 8, 9, 0, 0);
  const plan = planTrips('Fonte dos Ranchos', 'Hospital Lucus Augusti (HULA)', { now })[0];
  assert(plan, 'no plan to follow');
  const at = (minutes: number) => new Date(2026, 8, 8, 0, Math.round(minutes), 0);
  const arrives = parseTimeToMinutes(plan.arrivalTime);
  const kept = packTrip(startTrip(plan, null, null, now));
  assert(unpackTrip(kept, at(arrives)), 'the ride was gone when its bus was due to arrive');
  assert(unpackTrip(kept, at(arrives + TRIP_KEPT_MIN - 2)), 'a bus running late lost its rider the ride');
  assert(unpackTrip(kept, at(arrives + TRIP_KEPT_MIN + 2)) === null, 'the ride came back after it was over');

  // "Vou nesta" on a bus the timetable says has left, which is running late, starts now.
  const late = at(arrives + 90);
  assert(unpackTrip(packTrip(startTrip(plan, null, null, late)), new Date(late.getTime() + plan.durationMinutes * 60_000)), 'a ride started late was over before it began');

  // The next bus, after a missed one, takes the end with it.
  const leg = plan.segments.findIndex((seg) => seg.type === 'bus');
  const missedAt = at(legTimes(startTrip(plan, null, null, now), leg).departureMinutes + MISSED_AFTER_MIN);
  const next = missedBus(startTrip(plan, null, null, now), null, missedAt, 'gl');
  assert(!next.replacement!.none && unpackTrip(packTrip(next), at(next.replacement!.departureMinutes + plan.durationMinutes)), 'the ride on the next bus ended by the time of the missed one');
});

await okAsync('the one position watch serves every listener, and a late one gets the last fix', async () => {
  // The map joined the board's alarm and the ride on one watch. What that has to keep: one
  // watchPosition however many listen, every fix to every listener, the last fix at once to
  // one that joins a running watch -- a phone standing still may not report again for a
  // while -- and the watch cleared, and forgotten, when the last listener leaves.
  const g = globalThis as unknown as { navigator: { geolocation?: unknown } };
  const calls = { watch: 0, clear: 0 };
  let report: ((pos: { coords: { latitude: number; longitude: number; accuracy: number } }) => void) | null = null;
  Object.defineProperty(g.navigator, 'geolocation', {
    configurable: true,
    value: {
      watchPosition: (onFix: typeof report) => ((report = onFix), ++calls.watch),
      clearWatch: () => void calls.clear++,
    },
  });
  // Read through calls: after one assert TypeScript narrows a count to a literal and rejects the next.
  const watches = () => calls.watch;
  const clears = () => calls.clear;
  const flush = () => new Promise<void>((resolve) => queueMicrotask(resolve));
  try {
    const board: number[] = [];
    const ride: number[] = [];
    const offBoard = subscribePosition((fix) => board.push(fix.lat), () => {});
    const offRide = subscribePosition((fix) => ride.push(fix.lat), () => {});
    assert(watches() === 1, `two listeners opened ${watches()} watches`);
    report!({ coords: { latitude: 43.01, longitude: -7.55, accuracy: 12 } });
    assert(board[0] === 43.01 && ride[0] === 43.01, 'a fix did not reach every listener');
    const map: { lat: number; accuracy: number }[] = [];
    const offMap = subscribePosition((fix) => map.push(fix), () => {});
    await flush();
    assert(watches() === 1 && map[0]?.lat === 43.01 && map[0].accuracy === 12, `a listener joining a running watch got ${JSON.stringify(map)} and the watch was opened ${watches()} times`);
    offBoard();
    offRide();
    assert(clears() === 0, 'the watch was cleared while the map was still listening');
    offMap();
    assert(clears() === 1, 'the watch outlived its last listener');
    // A new watch has no fix yet, and the second listener to join it must not be handed the
    // old one: an hour-old position read as where the phone is now.
    const later: number[] = [];
    const offLater = subscribePosition((fix) => later.push(fix.lat), () => {});
    const offAnother = subscribePosition((fix) => later.push(fix.lat), () => {});
    await flush();
    assert(watches() === 2 && later.length === 0, 'a new watch handed out a fix from the last one');
    offLater();
    offAnother();
  } finally {
    delete g.navigator.geolocation;
  }
});

ok('a slow fix is not a refusal, and after a refusal the next listener asks afresh', () => {
  // Every error was "denied": a first fix slower than twenty seconds, indoors or with the GPS
  // waking up, told a rider to check permissions that were fine, and the board showed its alarm
  // off while the watch, which goes on after a timeout, ran on and could still ring. After a real
  // refusal the dead watch stayed open, and the ride joined it and said «Localizando» for ever.
  const g = globalThis as unknown as { navigator: { geolocation?: unknown } };
  const calls = { watch: 0, clear: 0 };
  // A plain code, as auditBrowser.ts fakes it: compared with the constant, the refusal was missed.
  let fail: ((error: { code: number }) => void) | null = null;
  Object.defineProperty(g.navigator, 'geolocation', {
    configurable: true,
    value: {
      watchPosition: (_onFix: unknown, onError: typeof fail) => ((fail = onError), ++calls.watch),
      clearWatch: () => void calls.clear++,
    },
  });
  const watches = () => calls.watch;
  const clears = () => calls.clear;
  try {
    const errors: string[] = [];
    const offRide = subscribePosition(() => {}, (reason) => errors.push(reason));
    fail!({ code: 3 });
    assert(errors.length === 0 && clears() === 0, `a timeout reached the listener as "${errors.join()}" or ended the watch`);
    fail!({ code: 1 });
    assert(errors.join() === 'denied' && clears() === 1, `a refusal reached the listener as "${errors.join()}" and cleared ${clears()} watch(es)`);
    const offMap = subscribePosition(() => {}, () => {});
    assert(watches() === 2, 'a listener after a refusal joined the dead watch instead of asking again');
    offRide();
    offMap();
  } finally {
    delete g.navigator.geolocation;
  }
});

ok('the arrival alarm rings once and lets go of the position', () => {
  // It kept the GPS on after ringing until the alarm was turned off or the board left, while
  // the board showed "arrived" and nothing that used it; PRIVACY.md said it ran "until you
  // reach one stop" (31 October 2026). Another listener keeps the watch, and its own fixes.
  const g = globalThis as unknown as { navigator: { geolocation?: unknown } };
  const calls = { clear: 0 };
  let report: ((pos: { coords: { latitude: number; longitude: number; accuracy: number } }) => void) | null = null;
  Object.defineProperty(g.navigator, 'geolocation', {
    configurable: true,
    value: { watchPosition: (onFix: typeof report) => ((report = onFix), 1), clearWatch: () => void calls.clear++ },
  });
  const clears = () => calls.clear;
  const fix = (lat: number) => report!({ coords: { latitude: lat, longitude: -7.55, accuracy: 10 } });
  try {
    const stop = { lat: 43.0, lng: -7.55 };
    const far = stop.lat + (3 * ALARM_RADIUS_M) / 111_320;
    const rang: number[] = [];
    const seen: number[] = [];
    const already: boolean[] = [];
    // Read through functions, as above: TypeScript narrows a length to a literal after one assert.
    const rings = () => rang.length;
    const heard = () => seen.length;
    const alarm = watchForStop(stop, (d, at) => (rang.push(d), already.push(at)), (d) => seen.push(d), () => {});
    fix(far);
    assert(rings() === 0 && heard() === 1 && clears() === 0, 'the alarm rang, or let go, before the stop was near');
    fix(stop.lat);
    assert(rings() === 1 && clears() === 1, `at the stop the alarm rang ${rings()} times and the watch was cleared ${clears()} times`);
    assert(already[0] === false, 'coming from afar, the ring was taken for the reader standing there all along');
    fix(far);
    fix(stop.lat);
    assert(rings() === 1 && heard() === 2, 'the alarm kept listening after it rang');
    alarm.stop();
    assert(clears() === 1, 'turning a rung alarm off cleared a watch it no longer held');

    // With the map following the reader too, the alarm leaves and the map keeps its fixes.
    const map: number[] = [];
    const offMap = subscribePosition((f) => map.push(f.lat), () => {});
    // Set at the pole the reader stands at: answered as "already here", not as a ring to get off.
    const standing: { at?: boolean } = {};
    watchForStop(stop, (_, at) => (standing.at = at), () => {}, () => {});
    fix(stop.lat);
    assert(standing.at === true, 'set at the stop the reader stood at, the alarm rang to get off');
    fix(far);
    assert(clears() === 1 && map.length === 2, 'the rung alarm took the map’s watch with it');
    offMap();
    // Set before the browser was closed: its reader was on the way, and by the stop it has to ring.
    const resumed: boolean[] = [];
    watchForStop(stop, (_, at) => resumed.push(at), () => {}, () => {}, true);
    fix(stop.lat);
    assert(resumed[0] === false, 'an alarm taken up again at its stop said the reader was already there instead of ringing');
  } finally {
    delete g.navigator.geolocation;
  }
});

ok('the bells of a board outlive the browser, for as long as the bus they are for', () => {
  // The alarm to get off at a stop went with the browser and said nothing (25 December 2026).
  const now = Date.parse('2026-12-25T10:00:00Z');
  const [a, b] = BUS_STOPS;
  const text = packAlerts({ alarm: a, watches: [{ stop: b, key: '1.4|HULA|10:39' }] }, now)!;
  const ids = (at: number, from: string | null = text) => {
    const { alarm, watches } = unpackAlerts(from, at);
    return [alarm?.id, ...watches.map((w) => `${w.stop.id} ${w.key}`)];
  };
  assert.deepStrictEqual(ids(now + 60 * 60_000), [a.id, `${b.id} 1.4|HULA|10:39`], 'an hour on, a bell set before closing the browser is gone');
  // The same bus is on the board again the next day, and nobody asked about that one.
  assert.deepStrictEqual(ids(now + 24 * 3_600_000), [undefined], 'a bell of yesterday would ring for today’s bus');
  assert.strictEqual(packAlerts({ alarm: null, watches: [] }, now), null, 'with no bell set, something is still written to the device');
  for (const broken of [null, '', '{', '7', '{"until":9e15}', '{"until":9e15,"watches":[null,{"stop":"nowhere","key":"x"}]}'])
    assert.deepStrictEqual(ids(now, broken), [undefined], `${broken} read back as a bell`);
});

ok('nobody is sent to stand at a pole, and the soonest arrival leads', () => {
  // Every plan used to start at `now`: asking at 09:00 for a 09:28 bus gave 21 minutes of
  // standing and five identical 50-minute journeys. With the departure free to slide, ranking
  // on duration then led with a 22-minute ride at 14:08; what is compared is when you get there.
  const PAIRS: [string, string][] = [
    ['Fonte dos Ranchos', 'Hospital Lucus Augusti (HULA)'],
    ['Praza Maior', 'Campus Universitario'],
    ['Polígono do Ceao', 'Rda. Muralla 56 (Sindicatos)'],
  ];
  for (const hour of [7, 9, 11, 14, 17, 20]) {
    const nowMinutes = hour * 60;
    for (const [from, to] of PAIRS) {
      const plans = planTrips(from, to, { now: new Date(2026, 8, 8, hour, 0, 0) });
      for (const plan of plans) {
        const departed = (parseTimeToMinutes(plan.departureTime) - nowMinutes + 1440) % 1440;
        assert(departed === plan.slackMinutes, `${from} -> ${to} at ${hour}: leaves ${plan.departureTime}, ${departed} min after the question, but claims ${plan.slackMinutes}`);

        // Standing before the first bus is capped at the margin that exists because these buses run
        // early; waits between buses are not: once in the system you cannot set off later.
        const firstBus = plan.segments.findIndex((seg) => seg.type === 'bus');
        if (firstBus > 0 && plan.segments[firstBus - 1].type === 'wait') {
          assert(
            plan.segments[firstBus - 1].durationMinutes <= TRANSFER_BUFFER_ESTIMATED_MIN,
            `${from} -> ${to} at ${hour}: ${plan.segments[firstBus - 1].durationMinutes} min standing at the pole before the first bus`,
          );
        }
      }

      // The top option gets there first, and only a walk that beats it by the documented margin
      // may arrive before it: bus times are interpolated, so three minutes is not a real lead.
      const reach = (p: (typeof plans)[number]) => p.slackMinutes + p.durationMinutes;
      const leader = plans[0];
      for (const plan of plans) {
        if (reach(plan) >= reach(leader)) continue;
        const isWalk = !plan.segments.some((seg) => seg.type === 'bus');
        assert(
          isWalk && reach(leader) - reach(plan) < WALK_MUST_BEAT_BUS_BY_MIN,
          `${from} -> ${to} at ${hour}: the list leads with ${leader.departureTime} -> ${leader.arrivalTime}, ` +
            `but ${plan.departureTime} -> ${plan.arrivalTime} gets there ${reach(leader) - reach(plan)} min sooner`,
        );
      }
    }
  }
});

ok('the itinerary prose does not repeat the figures its own row already shows', () => {
  // Each step's header already shows the clock, the duration and the distance; the sentence
  // used to repeat all three, and a figure printed twice can disagree with itself. No stop
  // name contains a clock and none is followed by a metre word, so the rules are safe.
  const now = new Date(2026, 7, 20, 9, 30);
  for (const lang of LANGS) {
    for (const plan of planTrips('Fonte dos Ranchos', 'Hospital Lucus Augusti (HULA)', { now, lang })) {
      for (const seg of plan.segments) {
        // The bus step draws its own fields and never renders `instruction`.
        if (seg.type === 'bus') continue;
        const clock = seg.instruction.match(/\d{1,2}:\d{2}/);
        assert(!clock, `${lang}: "${clock?.[0]}" is in the header already — "${seg.instruction}"`);
        if (seg.walkMeters) {
          const metres = new RegExp(`\\b${seg.walkMeters}\\s*(m\\b|metros|metres)`);
          assert(!metres.test(seg.instruction), `${lang}: ${seg.walkMeters} m is in the header already — "${seg.instruction}"`);
        }
      }
    }
  }
});

console.log('\nservice notices');

await okAsync('an unreachable operator page is never reported as "all normal"', async () => {
  // A failed fetch came back as `operational_normal`, so one unreachable minute during the
  // hourly job replaced real notices with a claim nobody had checked.
  const realFetch = globalThis.fetch;
  globalThis.fetch = (() => Promise.reject(new Error('offline'))) as typeof fetch;
  try {
    const result = await syncOfficialAlerts(true);
    assert(result.status === 'unreachable', `a failed fetch reported "${result.status}" instead of "unreachable"`);
    assert(result.alerts.length === 0, 'a failed fetch invented notices');
  } finally {
    globalThis.fetch = realFetch;
  }
});

await okAsync('a failed read of the operator is not held for half an hour', async () => {
  // A failure was cached like an answer: one timeout told every reader for thirty minutes
  // that the page could not be read. A failure lasts the outbound cooldown; an answer, the half hour.
  const realFetch = globalThis.fetch;
  const realLog = console.log;
  const down = (() => Promise.reject(new Error('offline'))) as typeof fetch;
  const up = (async () => new Response('<html><body></body></html>', { status: 200 })) as typeof fetch;
  // An hour past whatever the previous check left in the module's cache, so it is expired
  // whichever way it went.
  const t0 = Date.now() + 60 * 60_000;
  // `up` answers the council's feed too, and the read's line went into every deploy log
  // ahead of the real one: "council feed read in 0 ms" where the real read had failed.
  console.log = () => {};
  try {
    globalThis.fetch = down;
    assert((await syncOfficialAlerts(false, t0)).status === 'unreachable', 'the operator was down and the sync did not say so');
    globalThis.fetch = up;
    assert((await syncOfficialAlerts(false, t0 + 30_000)).status === 'unreachable', 'a failure was retried inside the outbound cooldown');
    assert((await syncOfficialAlerts(false, t0 + 61_000)).status !== 'unreachable', 'a minute-old failure was still being served');
    globalThis.fetch = down;
    assert((await syncOfficialAlerts(false, t0 + 122_000)).status !== 'unreachable', 'a minute-old answer was thrown away for a failure');
  } finally {
    globalThis.fetch = realFetch;
    console.log = realLog;
  }
});

await okAsync('the council’s feed cannot hold the operator’s notices back, and says how its read went', async () => {
  // Read after the operator's page and allowed 15 s, a feed that would not connect held the
  // operator's notices back with it: the worker took 16 s to answer on 6 October 2026. And
  // the failed read became an empty list without a word, the same as a feed with nothing in it.
  const realFetch = globalThis.fetch;
  const realTimeout = AbortSignal.timeout;
  const realWarn = console.warn;
  const deadlines = new Map<AbortSignal, number>();
  const warned: string[] = [];
  let allowed = Infinity;
  AbortSignal.timeout = (ms: number) => {
    const signal = realTimeout.call(AbortSignal, ms);
    deadlines.set(signal, ms);
    return signal;
  };
  globalThis.fetch = (async (url: string, init?: RequestInit) => {
    if (!url.includes('concellodelugo.gal')) return new Response('<html><body></body></html>', { status: 200 });
    allowed = deadlines.get(init?.signal as AbortSignal) ?? Infinity;
    throw new TypeError('fetch failed', { cause: { code: 'UND_ERR_CONNECT_TIMEOUT' } });
  }) as typeof fetch;
  console.warn = (line: string) => void warned.push(line);
  try {
    // Two hours ahead, past whatever the check above left in the module's cache.
    const result = await syncOfficialAlerts(true, Date.now() + 2 * 60 * 60_000);
    assert(result.status !== 'unreachable', 'a council feed that would not connect took the operator’s answer down with it');
    assert(allowed <= 5_000, `the council’s feed may hold the operator’s notices back ${allowed} ms`);
    assert(warned.some((line) => line.includes('council feed') && line.includes('UND_ERR_CONNECT_TIMEOUT')), `a failed council read left no line: ${warned.join(' | ') || 'nothing warned'}`);
  } finally {
    globalThis.fetch = realFetch;
    AbortSignal.timeout = realTimeout;
    console.warn = realWarn;
  }
});

await okAsync('the worker does not ask the council’s feed, which never answered it', async () => {
  // Deno Deploy's log held seven council reads on 6 and 13 October 2026, every one "not read
  // after 4 s": each held the operator's notices back four seconds and brought nothing. The
  // hourly snapshot and a self-hosted server.ts still read it, so only the worker asks without it.
  const realFetch = globalThis.fetch;
  const realLog = console.log;
  const asked: string[] = [];
  globalThis.fetch = (async (url: string) => {
    asked.push(String(url));
    return new Response('<html><body></body></html>', { status: 200 });
  }) as typeof fetch;
  console.log = () => {};
  try {
    // Three hours ahead, past whatever the checks above left in the module's cache.
    await syncOfficialAlerts(true, Date.now() + 3 * 60 * 60_000, false);
    assert(asked.length === 1 && !asked.some((url) => url.includes('concellodelugo.gal')), `asked without the council, the sync read ${asked.join(', ')}`);
    await syncOfficialAlerts(true, Date.now() + 4 * 60 * 60_000);
    assert(asked.some((url) => url.includes('concellodelugo.gal')), 'the snapshot and server.ts no longer read the council’s feed');
  } finally {
    globalThis.fetch = realFetch;
    console.log = realLog;
  }
});

ok('what the API sends is read, not trusted: text as text, and links only to the two notice sites', () => {
  // The snapshot was narrowed but the live answer went to the screen as sent, and so did the
  // operator's minutes: a malformed answer could take a screen down, and any link was
  // followed. The council feed's own <link> was relayed unread on the server too.
  for (const good of ['https://buslugo.com/', 'https://buslugo.com/aviso', 'https://www.concellodelugo.gal/es/x']) assert(noticeLink(good) === good, `${good} was refused`);
  for (const bad of ['http://buslugo.com/', 'javascript:alert(1)', 'https://buslugo.com.example.net/', 'https://evilbuslugo.com/', 'data:text/html,x', '//buslugo.com/x', 7]) {
    assert(noticeLink(bad) === undefined, `${String(bad)} was let through as a notice link`);
  }
  const hostile = readSnapshot({
    status: 'active_incidents',
    lastSyncTime: 5,
    message: { a: 1 },
    alerts: [null, 'x', { title: { html: 1 }, linesAffected: '1.1', sections: [{ heading: 3, paragraphs: 'p' }, 'x'], link: 'https://example.net/', severity: 'boom', source: 'someone' }],
  });
  assert(hostile.alerts.length === 1 && hostile.lastSyncTime === '' && hostile.message === '', 'a malformed answer was not narrowed');
  const [notice] = hostile.alerts;
  assert(notice.title === '' && notice.linesAffected.length === 0 && notice.link === undefined && notice.severity === 'info' && notice.source === undefined, `a hostile notice came through: ${JSON.stringify(notice)}`);
  assert(notice.sections?.length === 1 && notice.sections[0].heading === '' && notice.sections[0].paragraphs.length === 0, 'a hostile section came through');
  assert(readSnapshot('nonsense').status === 'unreachable' && readSnapshot(null).alerts.length === 0, 'an answer that is not an object was not narrowed');

  const feed = (link: string) => councilRow('Corte de tráfico na rúa', new Date(), link);
  assert(extractConcelloNotices(feed('https://concellodelugo.gal/es/noticia'))[0]?.link === 'https://concellodelugo.gal/es/noticia', 'the council feed lost its own link');
  assert(extractConcelloNotices(feed('https://example.net/'))[0]?.link === undefined, 'the council feed relayed a link to another site');

  const times = readOperatorTimes({ code: 'Zjge', fetchedAt: 'x', departures: [{ line: '6', towards: 'Ronda', minutes: 8 }, { line: { x: 1 }, towards: 'a', minutes: 1 }, { line: '7', towards: 'b', minutes: 'soon' }, null] });
  assert(times?.departures.length === 1 && times.departures[0].line === '6', `malformed departures reached the board: ${JSON.stringify(times)}`);
  assert(readOperatorTimes({ departures: 'none' }) === null && readOperatorTimes('x') === null, 'an answer with no list of departures was not refused');
});

ok('an answer with no end to it is cut to what a notice is, and read in no time', () => {
  // Nothing bounded a notice on its way to the screen. And the page's own bounds were not
  // enough: 18 KB of lists of stops inside them took 1.1 s to read, 700 KB 43 s, every minute.
  const section = { heading: 'Línea 1.1 '.repeat(500), lines: Array(500).fill('1.1'), paragraphs: Array(500).fill(`quedan suprimidas las paradas de ${'a,b,c,d,f,g,h,j,'.repeat(100)}`) };
  const notice = { title: 'x'.repeat(5000), description: 'y'.repeat(5000), linesAffected: Array(500).fill('1.1'), sections: Array(500).fill(section) };
  const { alerts } = readSnapshot({ status: 'active_incidents', alerts: Array(500).fill(notice) });
  const [read] = alerts;
  const longest = Math.max(read.title.length, read.description.length, ...read.sections!.flatMap((s) => [s.heading, ...s.paragraphs].map((t) => t.length)));
  assert(longest === 600, `a text of ${longest} characters reached the screen`);
  for (const [what, list, most] of [['notices', alerts, 40], ['lines', read.linesAffected, 40], ['sections', read.sections!, 40], ['lines of a section', read.sections![0].lines, 40], ['paragraphs', read.sections![0].paragraphs, 30]] as const) {
    assert(list.length === most, `${list.length} ${what} came through, of ${most}`);
  }
  const since = performance.now();
  readNoticeChanges(alerts, new Date(2026, 9, 7));
  assert(performance.now() - since < 3000, `a page of lists of stops took ${Math.round(performance.now() - since)} ms to read`);
});

/** The San Froilán 2026 notice as the worker served it, the parts that change something. */
const SAN_FROILAN: ServiceAlert = {
  id: 'nav-notice-1',
  title: 'Cambios en las líneas por San Froilán',
  description: 'Refuerzo de transporte urbano los días 3, 4, 5, 9, 10, 11 y 12 de octubre',
  severity: 'warning',
  linesAffected: ['Todas'],
  date: '2026-10-07',
  active: true,
  source: 'operator',
  sections: [
    {
      heading: 'Línea 1.2 : Campus USC – Fingoi – O Ceao – HULA',
      lines: ['1.2'],
      paragraphs: [
        'Prolongación del recorrido hasta las 03:07 (Sindicatos), suprimiendo su recorrido por el HULA y Avda. Benigno Rivera proseguirá por Avda. Infanta Elena, Avenida Paulo Favio Máximo siguiendo su recorrido habitual. Se suprime la parada de Praza de Bretaña y se habilitará una en Celso Emilio Ferreiro esquina Avda. Ramón Ferreiro',
      ],
    },
    {
      heading: 'Línea 10 : Ramón Ferreiro – Cementerio',
      lines: ['10'],
      paragraphs: [
        'Modificación de la parada Avda. Ramón Ferreiro (Femenino) pasará a ubicarse provisionalmente en Avda. Ramón Ferreiro, 14',
        'Los días 5 y 12 de octubre el final del servicio tendrá lugar a la 1:00 del día siguiente',
      ],
    },
    {
      heading: 'Línea 13 : Rda. Muralla (Sindicatos) – As Gándaras',
      lines: ['13'],
      paragraphs: ['Prolongación del recorrido hasta las 03:00 (Cementerio)', 'Los días 5 y 12 de octubre el final del servicio tendrá lugar a la 1:00 del día siguiente'],
    },
    {
      heading: 'Resto de líneas',
      lines: [],
      paragraphs: ['Corte desde Rda. Muralla (Porta Santiago): desvío por rúa Santiago.', 'Paradas provisionales:'],
    },
  ],
};

ok('an operator notice becomes changes the app uses: stops closed and moved, lines running late, on its own days', () => {
  // San Froilán 2026 ran five lines to 03:00 and past, closed a stop for two of them and
  // moved one for another, on seven named days. The app showed the notice and nothing else:
  // its boards said "no buses" at one in the morning, and the planner sent people to a stop
  // the 1.2 and the 1.4 did not call at.
  const changes = readNoticeChanges([SAN_FROILAN], new Date(2026, 9, 1));
  assert(changes, 'a notice with three lines of changes read as none');
  const line = (n: string) => changes.lines.find((c) => c.line === n);
  for (const { days } of [...changes.lines, ...changes.general]) assert(days.join(' ') === '2026-10-03 2026-10-04 2026-10-05 2026-10-09 2026-10-10 2026-10-11 2026-10-12', `the notice's days came out as ${days.join(' ')}`);
  assert(line('1.2')?.until?.time === '03:07' && line('1.2')?.until?.to === 'Sindicatos', 'the 1.2 lost its 03:07 to Sindicatos');
  assert(
    line('1.2')?.closed[0]?.stopId === 's15' && line('1.2')?.closed[0]?.instead === 'Celso Emilio Ferreiro esquina Avda. Ramón Ferreiro',
    `the 1.2's closed stop came out as ${JSON.stringify(line('1.2')?.closed)}: the abbreviation's period cut the replacement short once`,
  );
  assert(line('10')?.moved[0]?.stopId === 's71' && line('10')?.moved[0]?.to === 'Avda. Ramón Ferreiro, 14', `the 10's moved stop came out as ${JSON.stringify(line('10')?.moved)}`);
  assert(line('13')?.until?.time === '03:00' && line('13')?.endsEarly?.time === '01:00' && line('13')?.endsEarly?.days.join(' ') === '2026-10-05 2026-10-12', 'the 13 lost its 03:00 or its early end on the 5th and the 12th');
  assert(changes.general.length === 2, 'the part for every other line was not kept');

  // The night belongs to the day it began on, and a day the notice does not name has nothing.
  assert(changesNow(changes, new Date(2026, 9, 8, 12, 0)) === null, 'the notice applied on the 8th, a day it does not name');
  assert(serviceDay(new Date(2026, 9, 10, 2, 0)) === '2026-10-09' && changesNow(changes, new Date(2026, 9, 10, 2, 0)) !== null, 'two in the morning of the 10th was not still the night of the 9th');
  assert(runsUntil(line('13')!, new Date(2026, 9, 10, 23, 30))?.time === '03:00' && runsUntil(line('13')!, new Date(2026, 9, 12, 23, 30))?.time === '01:00', 'the 13 ran to the wrong hour on the 10th or the 12th');
  assert(runsUntil(line('10')!, new Date(2026, 9, 10, 23, 30)) === undefined && runsUntil(line('10')!, new Date(2026, 9, 12, 23, 30))?.time === '01:00', 'the 10 ran late on a night the notice gives it no extension, or not on the 12th');
  assert(!runsAt(line('1.2')!, new Date(2026, 9, 10, 3, 10)) && runsAt(line('13')!, new Date(2026, 9, 10, 0, 30)), 'a line ran past its notice end, or stopped before it');
  // Read night by night against the live notice: at 05:30 on the 10th, before the first bus,
  // the banner said five lines kept running; at 04:00 a board said the 9 ran until 03:15; on
  // the 12th the 13's 01:00 end borrowed «(Cementerio)» from the 03:00 one; the 10 came after the 12.
  assert(!runsAt(line('1.2')!, new Date(2026, 9, 10, 5, 30)) && runsAt(line('1.2')!, new Date(2026, 9, 10, 23, 30)), 'a festival morning before the first bus read as the festival night');
  assert(runsUntil(line('1.2')!, new Date(2026, 9, 11, 3, 0))?.time === '03:07' && runsUntil(line('1.2')!, new Date(2026, 9, 11, 4, 0)) === undefined, 'an end time already gone was still announced');
  assert(runsUntil(line('13')!, new Date(2026, 9, 10, 23, 30))?.to === 'Cementerio' && runsUntil(line('13')!, new Date(2026, 9, 12, 23, 30))?.to === undefined, 'the early end was given the place written with the late one');
  const backwards = readNoticeChanges([{ ...SAN_FROILAN, sections: [...SAN_FROILAN.sections!].reverse() }], new Date(2026, 9, 1));
  assert(backwards?.lines.map((c) => c.line).join(' ') === '1.2 10 13', `the lines came out in the notice's order, ${backwards?.lines.map((c) => c.line).join(' ')}`);
  // From a line's last printed call at a stop the notice is the only answer the board has, so
  // it is said there unfolded; not before, not after its end, and not on a night it does not extend.
  const head13 = BUS_LINES.find((l) => l.number === '13')!.directions[0].stops[0];
  const head10 = BUS_LINES.find((l) => l.number === '10')!.directions[0].stops[0];
  assert(!pastTimetable(line('13')!, head13, new Date(2026, 9, 10, 20, 0)), 'the 13 was handed to the notice while its timetable still ran');
  assert(pastTimetable(line('13')!, head13, new Date(2026, 9, 10, 23, 30)) && pastTimetable(line('13')!, head13, new Date(2026, 9, 11, 2, 0)), 'the 13 past its last printed call was not handed to the notice');
  assert(!pastTimetable(line('13')!, head13, new Date(2026, 9, 11, 3, 30)) && !pastTimetable(line('13')!, head13, new Date(2026, 9, 10, 5, 30)), 'the notice spoke for the 13 after its end, or on the morning before');
  assert(!pastTimetable(line('10')!, head10, new Date(2026, 9, 10, 23, 30)) && pastTimetable(line('10')!, head10, new Date(2026, 9, 12, 23, 30)), 'the 10 was handed to the notice on a night it does not extend, or not on the 12th');
  // Where a line only ends its run there is no call to be past: on a night the notice extends
  // the 7, Rúa Montevideo's board said from midday that it ran there on the notice's word.
  // The 7 goes on to Bolaño, where it starts, so no line is left like that: cut back to Montevideo, as buslugo.com lists it, it stands for one.
  const sevenBack = BUS_LINES.find((l) => l.id === '7')!.directions[1].stops;
  const bolano = sevenBack.pop()!;
  const onlyEnds = BUS_STOPS.flatMap((stop) =>
    stop.lines
      .map((id) => BUS_LINES.find((l) => l.id === id)!)
      .filter((l) => l.directions.every((d) => !d.stops.includes(stop.id) || d.stops.indexOf(stop.id) === d.stops.length - 1))
      .map((l) => ({ stop, change: { line: l.number, days: [], until: { time: '03:00' }, closed: [], moved: [] } })),
  );
  assert(onlyEnds.length > 0, 'no line only ends its run anywhere, so the next line checks nothing');
  for (const { stop, change } of onlyEnds) assert(!pastTimetable(change, stop.id, new Date(2026, 9, 10, 13, 0)), `the ${change.line} ran past its timetable at ${stop.name}, where it only ends its run`);
  sevenBack.push(bolano);

  // A name in the notice is a stop only when it clearly is one, among the line's own.
  const ofLine = (id: string) => BUS_STOPS.filter((s) => s.lines.includes(id));
  assert(matchStop('Praza de Bretaña', ofLine('1.2')) === 's15', '«Praza de Bretaña» is not «Praza Bretaña» any more');
  assert(matchStop('Avda. Ramón Ferreiro (Femenino)', ofLine('10')) === 's71', '«(Femenino)» did not find «(Feminino)», or found «(Anexa)»');
  assert(matchStop('Rúa que non existe', ofLine('10')) === undefined, 'a stop nobody serves was matched to one');
});

ok('what the notice does at one stop is read one way for the board, the map and the saved stops', () => {
  // The board struck through the 1.2 at Praza Bretaña on San Froilán; the map's stop sheet and
  // the saved stops on the home screen did not read the notice, and gave the 1.2 in minutes there
  // as if it would stop.
  const changes = readNoticeChanges([SAN_FROILAN], new Date(2026, 9, 1));
  const stop = (id: string) => BUS_STOPS.find((s) => s.id === id)!;
  const day = new Date(2026, 9, 9, 10, 0);
  const bretana = atStop(changes, stop('s15'), day);
  assert(bretana.skips('1.2') && !bretana.skips('1.1') && bretana.speaks, 'Praza Bretaña lost the 1.2, or closed it for the 1.1 too');
  assert(bretana.closed.instead === 'Celso Emilio Ferreiro esquina Avda. Ramón Ferreiro', `where to go instead came out as ${bretana.closed.instead}`);
  const moved = atStop(changes, stop('s71'), day);
  assert(moved.moved.some((m) => m.line === '10' && m.to === 'Avda. Ramón Ferreiro, 14') && moved.speaks && !moved.skips('10'), 'the 10 moved off Ramón Ferreiro read as closed there, or not at all');
  const offDay = atStop(changes, stop('s15'), new Date(2026, 9, 8, 10, 0));
  assert(offDay.holding === null && !offDay.skips('1.2') && !offDay.speaks, 'on a day the notice does not name, it still kept the 1.2 off Praza Bretaña');
  // A line running late says nothing while the timetable still answers for it, and is said once it is past its last call.
  const head13 = stop(BUS_LINES.find((l) => l.number === '13')!.directions[0].stops[0]);
  const late13 = (at: Date) => atStop(changes, head13, at).late.find((l) => l.line === '13');
  assert(late13(new Date(2026, 9, 10, 20, 0))?.now === false && late13(new Date(2026, 9, 10, 23, 30))?.now === true, 'the 13 was handed to the notice at the wrong moment');
  assert(atStop(changes, head13, new Date(2026, 9, 10, 23, 30)).speaks, 'the 13 past its timetable said nothing');
});

/** The works notice of November 2026 as /api/alerts served it on the 13th: the 12's closed stops come as a list, by short names. */
const OBRAS_NOV_2026: ServiceAlert = {
  id: 'nav-notice-1',
  title: 'Cambios líneas 7, 8, 9 y 12 por obras',
  description: 'Cambios líneas 7, 8, 9 y 12 por obras',
  severity: 'warning',
  linesAffected: ['Todas'],
  date: '2026-11-13',
  active: true,
  source: 'operator',
  sections: [
    {
      heading: 'Línea 7: Bolaño Rivadeneira – A Ponte',
      lines: ['7'],
      paragraphs: ['(queda suprimido el tramo Bolaño Rivadeneira – Ronda Muralla)', 'Desde R/Anduriñas (en la cual se creará una parada esquina con Rda. Muralla) seguirá por R/Dourtor Xermán Alonso y su recorrido habitual.'],
    },
    {
      heading: 'Línea 12: Bolaño Rivadeneira – Pol. Gándaras',
      lines: ['12'],
      paragraphs: [
        '(quedan suprimidas las paradas de Rda. Muralla, Obras públicas y R/Montevideo)',
        'Desde Rda. Muralla irá por R/Ourense, R/Betanzos, R/Castro Gil, R/García Abad (en la cual se creará una parada esquina Avda. Coruña) y seguirá su recorrido habitual',
      ],
    },
  ],
};

ok('a notice that closes stops in a list closes each one it names clearly, and no other', () => {
  // The works of November 2026 closed three stops for the 12 in one bracket; the notice was read
  // as nothing at all, and every screen and the planner went on boarding the 12 at Obras Públicas
  // and Montevideo. Only «Se suprime la parada de …» was read, and its short names matched no stop.
  const changes = readNoticeChanges([OBRAS_NOV_2026], new Date(2026, 10, 1));
  const twelve = changes?.lines.find((c) => c.line === '12');
  const named = (id: string) => BUS_STOPS.find((s) => s.id === id)!.name;
  assert.deepStrictEqual(twelve?.closed.map((s) => named(s.stopId)), ['Rda. Muralla (Obras Públicas)', 'Rúa Montevideo 7 (Sanatorio NSOG)'], `the 12's closed stops came out as ${JSON.stringify(twelve?.closed)}`);
  // «Rda. Muralla» is three of the 12's stops: it stays in the notice's words, and nothing is closed for it.
  const ofLine = (n: string) => BUS_STOPS.filter((s) => s.lines.some((id) => BUS_LINES.find((l) => l.id === id)?.number === n));
  assert(ofLine('12').filter((s) => /muralla/i.test(s.name)).length > 1 && matchStop('Rda. Muralla', ofLine('12')) === undefined, '«Rda. Muralla» was matched to one stop of several');
  // The 7's dropped stretch closes its terminus, where its departures start, and no other line changes.
  // Bolaño Ribadeneira 1 kept the 7, the 8 and the 9 through the works: a stretch was read as nothing.
  const seven = changes?.lines.find((c) => c.line === '7');
  assert.deepStrictEqual(seven?.closed.map((s) => named(s.stopId)), ['Bolaño Ribadeneira 1'], `the 7's stretch closed ${JSON.stringify(seven?.closed)}`);
  assert.deepStrictEqual(changes?.lines.map((c) => c.line), ['7', '12'], `lines changed: ${changes?.lines.map((c) => c.line).join(' ')}`);
  const bolano = BUS_STOPS.find((s) => s.name === 'Bolaño Ribadeneira 1')!;
  const atBolano = atStop(changes, bolano, new Date(2026, 10, 18, 10, 0));
  assert(atBolano.skips('7') && !atBolano.skips('12') && atBolano.speaks, 'the board at Bolaño kept the 7, or lost the 12');
  // It names no day, so it holds while it is up; and only the 12 is kept off the stop the other ten lines still call at.
  const montevideo = BUS_STOPS.find((s) => s.name === 'Rúa Montevideo 7 (Sanatorio NSOG)')!;
  const here = atStop(changes, montevideo, new Date(2026, 10, 18, 10, 0));
  assert(here.skips('12') && !here.skips('7') && here.speaks, 'Montevideo did not keep the 12 away, or kept the 7 away too');
  const skips = stopSkipper(changes, new Date(2026, 10, 18, 10, 0));
  assert(skips && BUS_LINES.filter((l) => l.number === '12').every((l) => skips(l.id, montevideo.id)) && !skips('7', montevideo.id), 'the planner was not kept off the 12 at Montevideo');
});

ok('two notices up at once each hold on their own days, and a line in both keeps what each says', () => {
  // The days of all of them were put together: with San Froilán's seven up beside works that name
  // no day, the 12 went back to its three closed stops on every day the festival did not name.
  const both = readNoticeChanges([SAN_FROILAN, { ...OBRAS_NOV_2026, id: 'nav-notice-2' }], new Date(2026, 9, 1));
  const lines = (at: Date) => (changesNow(both, at)?.lines ?? []).map((c) => c.line).join(' ');
  assert(lines(new Date(2026, 9, 8, 12, 0)) === '7 12', `on a day the festival does not name, the works change ${lines(new Date(2026, 9, 8, 12, 0)) || 'nothing'}`);
  assert(lines(new Date(2026, 9, 10, 12, 0)) === '1.2 7 10 12 13', `on a festival day the two notices change ${lines(new Date(2026, 9, 10, 12, 0))}`);
  assert(changesNow(both, new Date(2026, 9, 8, 12, 0))?.general.length === 0 && changesNow(both, new Date(2026, 9, 10, 12, 0))?.general.length === 2, 'the festival\'s cuts were told on a day it does not name');
  // The same line in both: the first notice's hours and the second's closed stop, in one.
  const until = { ...OBRAS_NOV_2026, sections: [{ heading: 'Línea 12', lines: ['12'], paragraphs: ['Prolongación del recorrido hasta las 01:00'] }] };
  const twelve = changesNow(readNoticeChanges([until, OBRAS_NOV_2026], new Date(2026, 10, 1)), new Date(2026, 10, 18, 10, 0))?.lines.filter((c) => c.line === '12');
  assert(twelve?.length === 1 && twelve[0].until?.time === '01:00' && twelve[0].closed.length === 2, `the 12 under two notices came out as ${JSON.stringify(twelve)}`);

  // The year a notice says is the year it is for: last October's, still up in September, was read as this October's.
  const dated = (words: string) => ({ ...SAN_FROILAN, title: 'Aviso', description: `Servicio especial ${words}` });
  assert(noticeOver(dated('los días 3 y 4 de octubre de 2026'), new Date(2027, 8, 20, 12, 0)), 'a notice for October 2026 was still to come in September 2027');
  assert(!noticeOver(dated('los días 31 de diciembre de 2026 y 1 de enero de 2027'), new Date(2027, 0, 1, 12, 0)), 'a notice over New Year, with both its years, was over on its last day');
});

ok('a dropped stretch closes its first end and the stops before the road it names, nothing past it', () => {
  // The same rule as the 7's, read where it reaches further. On the 7's outward way Bolaño
  // Ribadeneira 1, Rda. Muralla 95 and 118, then Obras Públicas: a stretch to «Obras Públicas»
  // closes the first three. The 9 leaves Bolaño by Avda. Coruña, with no «Muralla» after it:
  // only Bolaño closes, rather than the whole way.
  const read = (line: string, text: string) => readNoticeChanges([{ ...OBRAS_NOV_2026, sections: [{ heading: `Línea ${line}`, lines: [line], paragraphs: [text] }] }], new Date(2026, 10, 1))?.lines.find((c) => c.line === line);
  const named = (c: ReturnType<typeof read>) => c?.closed.map((s) => BUS_STOPS.find((b) => b.id === s.stopId)!.name);
  const way = BUS_LINES.find((l) => l.number === '7')!.directions[0].stops.slice(0, 4).map((id) => BUS_STOPS.find((s) => s.id === id)!.name);
  assert.deepStrictEqual(way, ['Bolaño Ribadeneira 1', 'Rda. Muralla 95 (S. Fernando)', 'Rda. Muralla 118', 'Rda. Muralla (Obras Públicas)'], `the 7 starts another way now, so this proves nothing: ${way.join(' | ')}`);
  assert.deepStrictEqual(named(read('7', '(queda suprimido el tramo Bolaño Rivadeneira – Obras públicas)')), way.slice(0, 3));
  assert.deepStrictEqual(named(read('9', '(queda suprimido el tramo Bolaño Rivadeneira – Ronda Muralla)')), ['Bolaño Ribadeneira 1']);
  // An end that names no stop of the line closes nothing.
  assert.strictEqual(read('7', '(queda suprimido el tramo Praza Maior – Ronda Muralla)'), undefined, 'a stretch from a stop the 7 never calls at closed something');
});

ok('the planner never boards or leaves a line at a stop the notice closes', () => {
  // The 1.2 and the 1.4 did not call at Praza Bretaña on San Froilán; the planner proposed
  // boarding the 1.4 there all the same.
  const now = new Date(2026, 9, 9, 10, 0);
  const legs = (skipsStop?: (lineId: string, stopId: string) => boolean) =>
    planTrips('Praza Bretaña', 'Benigno Rivera (H. Ferreiro)', { now, skipsStop }).flatMap((p) => p.segments.filter((s) => s.type === 'bus'));
  const atBretana = (s: TripSegment) => s.fromStop?.id === 's15' || s.toStop?.id === 's15';
  assert(legs().some((s) => s.line?.id === '1.4' && atBretana(s)), 'with nothing closed no plan boards the 1.4 at Praza Bretaña, so this check proves nothing');
  const closed = legs((lineId, stopId) => stopId === 's15' && (lineId === '1.2' || lineId === '1.4'));
  assert(!closed.some((s) => (s.line?.id === '1.2' || s.line?.id === '1.4') && atBretana(s)), 'a plan still boards or leaves the 1.2 or the 1.4 at the closed stop');
  assert(closed.some((s) => atBretana(s)), 'closing the stop for two lines closed it for every line');
  // And what the screens are given is what the notice says: the predicate comes from it.
  const skips = stopSkipper(readNoticeChanges([SAN_FROILAN], new Date(2026, 9, 1)), now);
  assert(skips?.('1.2', 's15') && !skips('1.1', 's15') && stopSkipper(readNoticeChanges([SAN_FROILAN], new Date(2026, 9, 1)), new Date(2026, 9, 8, 10, 0)) === undefined, 'the notice closes the wrong lines, or closes them on a day it does not name');

  // Under the notice of the night the trip is on, not of the moment it is asked. Asked at 01:00
  // on the 13th, the night was still the 12th's and the planner kept the 1.2 off Praza Bretaña
  // for the 07:10 of a morning the notice no longer names; at 23:50 on the 8th, the other way.
  const changes = readNoticeChanges([SAN_FROILAN], new Date(2026, 9, 1));
  const asked = (from: Date, departureTime: string, daysAhead: number) => {
    const seen: boolean[] = [];
    const result = underNotice(changes, from, (skipsStop) => {
      seen.push(!!skipsStop?.('1.2', 's15'));
      return [{ departureTime, daysAhead }];
    });
    return { seen: seen.join(' '), leaves: setsOff(result[0], from) };
  };
  assert(asked(new Date(2026, 9, 13, 1, 0), '07:10', 0).seen === 'true false', 'a trip the morning after the festival was planned with the festival night closed');
  assert(asked(new Date(2026, 9, 8, 23, 50), '07:00', 1).seen === 'false true', 'the first bus of a festival day was planned with the stop open');
  assert(asked(new Date(2026, 9, 10, 10, 0), '10:15', 0).seen === 'true', 'a trip on the night it is asked was planned twice');
  // Past the last bus the walk leads, tonight's, and the first bus under it is tomorrow's: it is the bus the notice is about.
  const walkFirst: boolean[] = [];
  underNotice(changes, new Date(2026, 9, 8, 23, 50), (skipsStop) => {
    walkFirst.push(!!skipsStop?.('1.2', 's15'));
    return [{ departureTime: '23:50', daysAhead: 0, segments: [{ type: 'walk' }] }, { departureTime: '07:00', daysAhead: 1, segments: [{ type: 'walk' }, { type: 'bus' }] }];
  });
  assert(walkFirst.join(' ') === 'false true', 'with the walk first, the first bus of a festival day was planned with the stop open');
  assert(setsOff({ departureTime: '00:10', daysAhead: 0 }, new Date(2026, 9, 10, 23, 50)).getDate() === 11, 'a departure past midnight was read as the morning of the day asked');
});

ok('a notice whose own days are over leaves the app as it was', () => {
  // San Froilán ended on the 12th; nothing says the operator takes the notice down on the 13th.
  // Left up, its strip, its count in the badge and its card in Avisos stayed on, a week later.
  assert(!noticeOver(SAN_FROILAN, new Date(2026, 9, 8, 10, 0)), 'a notice with days still to come was over');
  assert(!noticeOver(SAN_FROILAN, new Date(2026, 9, 12, 23, 0)) && !noticeOver(SAN_FROILAN, new Date(2026, 9, 13, 2, 0)), 'the last festival night was over before it ended');
  assert(noticeOver(SAN_FROILAN, new Date(2026, 9, 13, 6, 0)), 'the morning after the last day, the notice still held');
  assert(!noticeOver({ ...SAN_FROILAN, description: 'Cambios en el servicio', title: 'Aviso' }, new Date(2027, 5, 1)), 'a notice that names no day ended by itself');
  const newYear = { ...SAN_FROILAN, description: 'Servicio especial los días 1 y 2 de enero', title: 'Año nuevo' };
  assert(!noticeOver(newYear, new Date(2026, 11, 30, 12, 0)) && noticeOver(newYear, new Date(2027, 0, 3, 12, 0)), 'a January notice read in December was taken as this January, already gone');
  const newYearsEve = { ...SAN_FROILAN, description: 'Servicio especial los días 30 y 31 de diciembre', title: 'Fin de año' };
  assert(noticeOver(newYearsEve, new Date(2027, 0, 2, 12, 0)) && !noticeOver(newYearsEve, new Date(2026, 11, 29, 12, 0)), 'a December notice read in January was taken as next December');
});

ok('a notice says for how long it was to be, and stops changing the app when that is long gone', () => {
  // The works of 19 October 2026, as the operator's page had them five weeks later: the bell shortens
  // the title, and with it went that they were to take two weeks. The 7, the 8 and the 9 were still
  // struck out of their first stop, and the planner kept off it.
  const page = `<ul class="x msg_list"><li><a href="https://buslugo.com">Cambios líneas 7, 8, 9 y 12 por obras</a></li></ul>
    <h1>Debido al corte Puerta San Fernando desde el día 19/10/26 se verán afectadas las siguientes líneas en su recorrido (previsión 2 semanas)</h1>
    <p>&nbsp;</p><h2><strong>Línea 7:  Bolaño Rivadeneira &#8211; A Ponte</strong></h2><p>(queda suprimido el tramo Bolaño Rivadeneira &#8211; Ronda Muralla)</p>
    <p><a href="/lineas"><button class="btn">Consulta de líneas</button></a></p>`;
  const [notice] = extractAlertsFromHtml(page);
  assert(notice.title === 'Cambios líneas 7, 8, 9 y 12 por obras' && notice.description.endsWith('(previsión 2 semanas)') && notice.sections?.length === 1, `the notice came out as ${JSON.stringify(notice)}`);
  assert(isoDay(forecastEnd(notice)!) === '2026-11-02' && forecastEnd(SAN_FROILAN) === null, `two weeks from 19 October end on ${forecastEnd(notice)}`);
  // Works run late: it holds as long again, and no longer, whoever still has it up. Then it is over,
  // out of Avisos too: told there with its forecast weeks gone, it read as works still going on.
  for (const [day, holds] of [[new Date(2026, 9, 25), true], [new Date(2026, 10, 10), true], [new Date(2026, 10, 15, 23), true], [new Date(2026, 10, 16), false], [new Date(2026, 10, 24), false]] as const) {
    assert(outlivedForecast(notice, day) === !holds && noticeOver(notice, day) === !holds, `on ${day.toDateString()} the notice ${holds ? 'no longer holds, or is taken down' : 'still holds, or is still shown'}`);
  }
  for (const [words, end] of [['desde el día 1/12/2026 (previsión de 10 días)', '2026-12-11'], ['desde o día 28/12/26 (previsión 1 semana)', '2027-01-04']] as const) assert.equal(isoDay(forecastEnd({ ...notice, description: words })!), end, words);
  assert(forecastEnd({ ...notice, description: 'desde el día 19/10/26 hasta nuevo aviso' }) === null && forecastEnd({ ...notice, description: 'previsión 2 semanas' }) === null, 'a notice with no start, or no length, was given an end');
});

ok('a notice for days in two months holds on all of them', () => {
  // It was read as far as its first month: for "los días 31 de diciembre y 1 de enero" the
  // notice was over, off the badge and every board, at noon on the first of January.
  const named = (description: string) => ({ ...SAN_FROILAN, title: 'Cambios', description });
  for (const [words, last, after] of [
    ['Los días 31 de diciembre y 1 de enero', new Date(2027, 0, 1, 12), new Date(2027, 0, 2, 12)],
    ['Los días 30 y 31 de octubre y 1 y 2 de noviembre', new Date(2026, 10, 2, 12), new Date(2026, 10, 3, 12)],
    ['Los días 24, 25 y 31 de diciembre de 2026 y los días 1 y 6 de enero de 2027', new Date(2027, 0, 6, 12), new Date(2027, 0, 7, 12)],
    ['Os días 30 de outubro, 1, 2, e 3 de novembro', new Date(2026, 10, 3, 12), new Date(2026, 10, 4, 12)],
    ['Refuerzo de transporte urbano los días 24, 25 y 31 de diciembre y 1 de enero hasta las 03:00', new Date(2027, 0, 1, 12), new Date(2027, 0, 2, 12)],
    // Another sentence's days are not its own.
    ['Los días 3 y 4 de octubre. Los días 5 y 6 de octubre servicio normal', new Date(2026, 9, 4, 12), new Date(2026, 9, 5, 12)],
    ['Los días 3 y 4 de octubre y el 5 de octubre se recupera el servicio', new Date(2026, 9, 4, 12), new Date(2026, 9, 5, 12)],
  ] as const) {
    assert(!noticeOver(named(words), last) && noticeOver(named(words), after), `"${words}" is not over exactly after ${last.toDateString()}`);
    for (const near of [last, new Date(last.getTime() - 5 * 86_400_000)]) assert(changesNow(readNoticeChanges([named(words)], near), last), `"${words}", read on ${near.toDateString()}, changes nothing on ${last.toDateString()}`);
  }
  // The small hours of New Year are the night of the 31st, whatever year the clock says.
  const eve = named('Los días 30 y 31 de diciembre');
  const night = new Date(2027, 0, 1, 2, 0);
  assert(!noticeOver(eve, night) && changesNow(readNoticeChanges([eve], night), night), 'the notice for New Year’s Eve did not hold at two in the morning');
  // A list that names no month is read once and not over and over: 26 days took 1.8 s, and each one more doubled it.
  const since = performance.now();
  assert(!noticeOver(named(`Los días ${Array.from({ length: 31 }, (_, i) => i + 1).join(', ')} del presente mes`), new Date(2026, 9, 7)), 'a notice that names no month ended');
  assert(performance.now() - since < 500, `thirty-one days of no month took ${Math.round(performance.now() - since)} ms to read`);
  // The end a line has on its days is not the next list's.
  const early = { ...named('Los días 3, 4, 5 y 12 de octubre'), sections: [{ heading: 'Línea 13', lines: ['13'], paragraphs: ['Los días 5 y 12 de octubre el final del servicio tendrá lugar a la 1:00. Los días 3 y 4 de octubre, hasta las 03:00.'] }] };
  assert.deepEqual(readNoticeChanges([early], new Date(2026, 9, 2))?.lines[0]?.endsEarly?.days, ['2026-10-05', '2026-10-12'], 'a line ends early on days the notice gives another hour for');
  // A street with a date for a name is no day of the notice's.
  assert(noticeOver(named('Los días 5 y 6 de octubre, en la Rúa 8 de Marzo'), new Date(2026, 9, 7, 12)), 'a street name kept a notice up');
});

ok('when the server does not answer, what is newest is what is shown, with its own date', () => {
  // A failed question put the saved copy on screen, which on a phone can be days older than the
  // answer it already had; and asked once a page, an answer was never old.
  const answer = { data: { ...readSnapshot({ status: 'active_incidents' }), lastSyncTime: '2026-11-23T10:00:00.000Z' }, snapshotAt: null };
  const copy = (fetchedAt?: string) => ({ ...readSnapshot({ status: 'operational_normal' }), fetchedAt });
  const kept = datedNotices(answer, copy('2026-11-20T10:00:00.000Z'));
  assert(kept.data === answer.data && kept.snapshotAt === answer.data.lastSyncTime, 'an answer gave way to an older copy, or lost its date');
  const newer = copy('2026-11-23T12:00:00.000Z');
  assert(datedNotices(answer, newer).data === newer && datedNotices(kept, newer).data === newer, 'a newer copy was left for an older answer');
  assert(datedNotices(answer, readSnapshot({ status: 'unreachable' })).data === answer.data, 'an answer gave way to a copy that could not be read');
  const first = copy('2026-11-20T10:00:00.000Z');
  assert(datedNotices({ data: null, snapshotAt: null }, first).data === first, 'with nothing on screen the copy is not shown');
});

ok('the lines a notice names are the ones it names', () => {
  // "del 4 al 12 de octubre" was the lines 4 and 12, by the l of "del" and "al", and after a
  // plural no line was read: "el 5 de enero, líneas 1.2, 9 y 12" was the line 5.
  const lines = (text: string) => extractAlertsFromHtml(`<ul class="x msg_list"><li>${text}</li></ul>`)[0]?.linesAffected.join(' ');
  for (const [text, named] of [
    ['Corte de tráfico del 4 al 12 de octubre', 'Todas'],
    ['Desvío hasta el 15 de noviembre por obras', 'Todas'],
    ['Retenciones el 5 de enero, líneas 1.2, 9 y 12', '1.2 9 12'],
    ['Liñas 5ES e 13 por Ronda da Muralla', '5ES 13'],
    ['Líneas 7, 8, y 9 desviadas', '7 8 9'],
    ['Liña 1.2 modificada', '1.2'],
    ['Desvío da L5 e da L-4.1', '5 4.1'],
    ['Desvío na liña 8, 10 de novembro por obras', '8'],
    ['Corte na liña 5 e 6 de decembro', '5'],
    ['Liña 1.2, 9:30 a 11:00', '1.2'],
    ['Suprimida la línea 9, 24 y 25 de diciembre', '9'],
    ['Línea 12 y 3 paradas afectadas por corte', '12'],
    // The bell's own words, in October and November of 2026.
    ['Cambios líneas 7, 8, 9 y 12 por obras', '7 8 9 12'],
    ['Cambios en las líneas por San Froilán', 'Todas'],
    ['Error en el sistema de geolocalización', 'Todas'],
    // A list that does not plainly end is every line: some of them is the wrong lines.
    ['Corte de las líneas 8 y 9, 10 de noviembre', 'Todas'],
    ['Retenciones en las líneas 8, 9 y 10:30 horas', 'Todas'],
    ['Retenciones en las líneas 8, 9 y 10.30 horas', 'Todas'],
    ['Líneas 5/8', 'Todas'],
    ['Líneas 5 y la 8', 'Todas'],
  ]) assert.equal(lines(text), named, `"${text}"`);
});

await okAsync('a notification is shown where the page itself may not make one', async () => {
  // Chrome on Android, like nearly every phone browser, throws on the constructor (MDN): the
  // permission was asked for, the error swallowed, and nothing was ever shown.
  const g = globalThis as unknown as { Notification?: unknown };
  const shown: string[] = [];
  const real = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  const fake = (constructor: () => void) => (g.Notification = Object.assign(function () { constructor(); }, { permission: 'granted' }));
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { serviceWorker: { ready: Promise.resolve({ showNotification: async (title: string) => void shown.push(title) }) } } });
  try {
    fake(() => { throw new TypeError('Illegal constructor'); });
    notify('a title', 'a body');
    await new Promise((r) => setTimeout(r, 0));
    assert.deepEqual(shown, ['a title'], 'a phone shows nothing');
    let made = 0;
    fake(() => void made++);
    notify('another', 'a body');
    await new Promise((r) => setTimeout(r, 0));
    assert(made === 1 && shown.length === 1, 'where the page may make one it is made once');
  } finally {
    delete g.Notification;
    if (real) Object.defineProperty(globalThis, 'navigator', real);
  }
});

console.log('\nuntested corners');

ok('nearby stops come back nearest first, with a walk rather than a straight line', () => {
  // The field is walkMeters, not distanceMeters: it is the straight line inflated by
  // the calibrated detour factor, and the screen prints it with a ~.
  const cathedral = { lat: 43.0084, lng: -7.5583 };
  const nearby = getNearbyStops(cathedral.lat, cathedral.lng);

  assert(nearby.length === BUS_STOPS.length, 'getNearbyStops dropped stops');
  for (let i = 1; i < nearby.length; i++) {
    assert(nearby[i].walkMeters >= nearby[i - 1].walkMeters, `stop ${i} is closer than the one before it`);
  }

  const straight = getDistanceMeters(cathedral.lat, cathedral.lng, nearby[0].lat, nearby[0].lng);
  assert(nearby[0].walkMeters >= straight, `a walk of ${nearby[0].walkMeters} m is shorter than the ${Math.round(straight)} m straight line`);
});

ok('the walked hops of a plan are real walks, and the last one reaches the destination', () => {
  // walkHopsOf feeds the router: at most one hop per bus leg plus the last, and fewer is
  // right when the origin is the boarding stop or a change happens at the same pole.
  const now = new Date(2026, 7, 20, 9, 30);
  const plan = planTrips('Fonte dos Ranchos', 'Hospital Lucus Augusti (HULA)', { now })[0];
  assert(plan, 'no plan to take hops from');

  const origin = resolveLocationQuery('Fonte dos Ranchos');
  const destination = resolveLocationQuery('Hospital Lucus Augusti (HULA)');
  assert(origin && destination, 'the endpoints of the test trip do not resolve');
  const hops = walkHopsOf(plan, origin!, destination!);

  const rides = plan.segments.filter((seg) => seg.type === 'bus').length;
  assert(hops.length <= rides + 1, `${rides} bus legs cannot need ${hops.length} walked hops`);
  for (const [from, to] of hops) {
    assert(from[0] !== to[0] || from[1] !== to[1], 'a hop that starts where it ends');
  }
  const last = hops[hops.length - 1];
  assert(!last || (last[1][0] === destination!.lat && last[1][1] === destination!.lng), 'the last walked hop does not end at the destination');
});

await okAsync('a walking route asks nobody for anything', async () => {
  // This used to guard a rate limit for a third-party router that received the reader's own
  // GPS fix. The app routes on the device now; the regression guarded is somebody reaching
  // for fetch again, and the file defended is PRIVACY.md.
  const realFetch = globalThis.fetch;
  const reached: string[] = [];
  globalThis.fetch = (async (input: unknown) => {
    reached.push(String(input));
    throw new Error('the walking router made a network request');
  }) as typeof fetch;

  try {
    const muralla = BUS_STOPS.find((s) => s.name.startsWith('Rda. Muralla 56'))!;
    const ponte = BUS_STOPS.find((s) => s.name.startsWith('A Ponte (cruce'))!;
    const walk = await fetchWalkingPath([muralla.lat, muralla.lng], [ponte.lat, ponte.lng]);
    assert(walk, 'no walking route between two stops in the middle of Lugo');
    assert(walk!.meters > 0 && walk!.minutes > 0, 'a route of no distance and no time');
    assert(!reached.length, `the walking router called out to ${reached.join(', ')}`);

    // An aborted hop throws rather than resolving to null. The effect that calls this
    // aborts on every plan change, and a null would be read as "there is no route here".
    const aborted = new AbortController();
    aborted.abort();
    let threw = '';
    await fetchWalkingPath([muralla.lat, muralla.lng], [ponte.lat, ponte.lng], aborted.signal).catch((e) => {
      threw = (e as Error).name;
    });
    assert(threw === 'AbortError', `an aborted hop settled as "${threw || 'a value'}" instead of throwing`);
  } finally {
    globalThis.fetch = realFetch;
  }
});

await okAsync('an Overpass that cannot be reached is no answer, not a crash', async () => {
  // The retry knew HTTP statuses only. A connection that never opened threw past it and
  // failed the weekly geometry check, which is written to skip when Overpass is down.
  const realFetch = globalThis.fetch;
  const realWarn = console.warn;
  const warned: string[] = [];
  globalThis.fetch = (() => Promise.reject(new TypeError('fetch failed', { cause: { code: 'ETIMEDOUT' } }))) as typeof fetch;
  console.warn = (line: string) => void warned.push(line);
  try {
    assert((await overpass('[out:json];', 1)) === null, 'a connection that never opened escaped overpass() instead of coming back as no answer');
    assert(warned.some((line) => line.includes('ETIMEDOUT')), `the reason never reached the log: ${warned.join(' | ') || 'nothing warned'}`);
  } finally {
    globalThis.fetch = realFetch;
    console.warn = realWarn;
  }
});

ok('ways an editor put out of place in a route relation go back into their gap', () => {
  // 2 November 2026: a roundabout mapped three days before went in first in three relations,
  // two ways of it, and the stitched 1.3, 3.2 and 11 ran a straight 2.6–4.9 km from it to
  // their real start.
  const way = (...pts: [number, number][]) => ({ type: 'way', geometry: pts.map(([lat, lon]) => ({ lat, lon })) });
  const arcIn = way([1, 2], [2, 2]);
  const arcOut = way([2, 2], [1, 3]);
  const start = way([0, 0], [1, 0]);
  const before = way([1, 0], [1, 2]);
  const after = way([1, 3], [1, 5]);
  const want = JSON.stringify([[0, 0], [1, 0], [1, 0], [1, 2], [1, 2], [2, 2], [2, 2], [1, 3], [1, 3], [1, 5]]);
  const got = (members: object[]) => JSON.stringify(stitch(members));
  assert(got([arcIn, arcOut, start, before, after]) === want, `out of place: ${got([arcIn, arcOut, start, before, after])}`);
  assert(got([arcOut, arcIn, start, before, after]) === want, `out of place and listed backwards: ${got([arcOut, arcIn, start, before, after])}`);
  assert(got([start, before, arcIn, arcOut, after]) === want, 'a relation already in order came out different');
  // A way that fits no gap is the relation's own word, even when it does not connect.
  const stray = way([9, 9], [9, 8]);
  assert(JSON.stringify(stitch([stray, start])) === JSON.stringify([[9, 9], [9, 8], [1, 0], [0, 0]]), 'a way with no gap to fill was moved');
});

await okAsync('when Overpass will not answer, a second instance is asked the same question', async () => {
  // FOSSGIS's instance refused connections on 28 September 2026 and answered 504 on
  // 5 October. With nowhere else to ask, the weekly check went two Mondays without
  // comparing a single route.
  const realFetch = globalThis.fetch;
  const realWarn = console.warn;
  const asked: { host: string; body: string }[] = [];
  let theirs = '{"elements":[]}';
  globalThis.fetch = (async (url: string, init?: RequestInit) => {
    const host = new URL(url).host;
    asked.push({ host, body: String(init?.body) });
    return host === 'overpass-api.de' ? new Response('', { status: 504 }) : new Response(theirs, { status: 200 });
  }) as typeof fetch;
  console.warn = () => {};
  try {
    const json = await overpass('[out:json];', 1);
    assert(Array.isArray(json?.elements), 'the second instance answered and overpass() still came back with nothing');
    const hosts = asked.map((a) => a.host);
    assert(hosts.length === 2 && hosts[0] === 'overpass-api.de' && hosts[1] !== hosts[0], `asked ${hosts.join(', ')}: FOSSGIS first, then one other`);
    assert(asked[0].body === asked[1].body, 'the second instance was asked a different question');
    // 7 and 14 December 2026: the second one answered 200 with its XML error page, and parsing it ended the weekly check.
    theirs = '<?xml version="1.0"?><osm/>';
    assert((await overpass('[out:json];', 1)) === null, 'an error page sent as a 200 was taken for an answer');
  } finally {
    globalThis.fetch = realFetch;
    console.warn = realWarn;
  }
});

ok('a saved snapshot stops speaking for the present once it is old', () => {
  // On static hosting the notices always come from the committed snapshot, and a stale one
  // kept asserting "running normally" in the present tense.
  const now = new Date(2026, 7, 25, 12, 0);
  const iso = (hoursAgo: number) => new Date(now.getTime() - hoursAgo * 3600_000).toISOString();

  assert(!isSnapshotStale(null, now), 'a live answer is not a snapshot');
  assert(!isSnapshotStale(iso(1), now), 'an hour-old snapshot should still count');
  assert(!isSnapshotStale(iso(5), now), 'five hours is inside the refresh window');
  // GitHub ran the "hourly" refresh four times a day on 7 and 8 October, eight hours apart at worst.
  assert(!isSnapshotStale(iso(8.5), now), 'a gap between two real refreshes read as a stopped one');
  assert(isSnapshotStale(iso(13), now), 'thirteen hours should read as stale');
  assert(isSnapshotStale(iso(24 * 5), now), 'a five-day-old snapshot is not evidence about now');
  assert(isSnapshotStale('not a date', now), 'an unreadable date is not a fresh one');
});

await okAsync('the capped read returns every byte under the cap, whatever the chunking', async () => {
  // This lived in checkParsersUnchanged.ts, which fetched two live pages twice on every push
  // to prove it. A round trip is a poor way to test a decoder, and it could not test the one
  // thing that goes wrong in a streaming read: a multi-byte character split across chunks,
  // which turns "Muiño" into "Mui\ufffd\ufffdo" without {stream: true}.
  const text = ('Praza Maior — Muiño do Rato, 0,64 € 🚌 ' + 'ñ'.repeat(50) + '\n').repeat(400);
  const bytes = new TextEncoder().encode(text);
  const chunked = (size: number) =>
    new Response(
      new ReadableStream({
        start(controller) {
          for (let i = 0; i < bytes.length; i += size) controller.enqueue(bytes.subarray(i, i + size));
          controller.close();
        },
      }),
    );
  for (const size of [1, 7, 1024]) assert((await readCapped(chunked(size))) === text, `a body read in ${size}-byte chunks came back changed`);

  // The ceiling: cut, and cut to the cap rather than to some multiple of the chunk.
  const big = 'y'.repeat(MAX_BODY_BYTES * 3);
  const one = await readCapped(new Response(big));
  assert(one.length < big.length, 'a body three times the cap came back whole');
  assert(one.length === MAX_BODY_BYTES, `the read stopped at ${one.length} bytes, not the cap of ${MAX_BODY_BYTES}`);
  const many = await readCapped(
    new Response(
      new ReadableStream({
        start(controller) {
          const chunk = new TextEncoder().encode('y'.repeat(65536));
          for (let i = 0; i < 24; i++) controller.enqueue(chunk);
          controller.close();
        },
      }),
    ),
  );
  assert(many.length === MAX_BODY_BYTES, `chunked, the read stopped at ${many.length} bytes, not the cap`);
});

ok('a pole with no coordinates is where its token or its surveyed node says, and on the road its line takes', () => {
  // Twelve listings arrive with no coordinates; dropping all twelve cost a fourteen-line pole.
  // One is recovered because its live-panel token names a located pole. The other eleven stayed
  // out for months, and the 13, the 11 from Calde and the 5.1 called at them with no time shown.
  // Pinned so a thirteenth is noticed.
  const raw = JSON.parse(read('data/official-raw.json'));
  const listings = raw.stops as { ps: number; token?: string; coords?: unknown }[];
  assert(listings.length === 1198, `the operator now lists ${listings.length} poles, not 1198`);

  const placed = new Map(BUS_STOPS.filter((s) => s.officialToken).map((s) => [s.officialToken!, s]));
  const unplaced = listings.filter((s) => !Array.isArray(s.coords));
  assert(unplaced.length === 12, `${unplaced.length} listings have no coordinates, not 12`);

  const recovered = unplaced.filter((s) => s.token && placed.has(s.token) && !PLACED_AT_OSM[s.ps]);
  assert(recovered.length === 1, `${recovered.length} of them are recoverable by token, not 1`);

  // And the one that is recoverable is actually on the stop it belongs to, by its own
  // operator number — the whole point of recovering it.
  for (const listing of recovered) {
    const stop = placed.get(listing.token!)!;
    assert(stop.officialIds?.includes(listing.ps), `${stop.name} does not carry the recovered operator number ${listing.ps}`);
  }

  // The other eleven stand at the node recorded for each, which is where their line passes:
  // on its drawn road, and after the stop the operator lists before them.
  const itineraries = JSON.parse(read('data/official-raw.json')).lines as { id: string; directions: { stops: number[] }[] }[];
  const stopOf = (ps: number) => BUS_STOPS.find((s) => s.officialIds?.includes(ps));
  let checked = 0;
  for (const listing of unplaced) {
    if (recovered.includes(listing)) continue;
    const surveyed = PLACED_AT_OSM[listing.ps];
    const stop = stopOf(listing.ps);
    assert(surveyed && stop, `${listing.ps} has neither coordinates, a known token nor a surveyed node`);
    assert(getDistanceMeters(stop.lat, stop.lng, ...surveyed.at) < 10, `${stop.name} is not at the node recorded for it`);
    assert(surveyed.stop ? stop.id === surveyed.stop : stop.positionSource === 'osm', `${stop.name} does not say where its position comes from`);
    for (const line of itineraries) {
      line.directions.forEach((itinerary, i) => {
        const at = itinerary.stops.indexOf(listing.ps);
        if (at < 0) return;
        const direction = BUS_LINES.find((l) => l.id === line.id)!.directions[i];
        const index = direction.stops.indexOf(stop.id);
        assert(index > 0 && direction.stops[index - 1] === stopOf(itinerary.stops[at - 1])!.id, `${line.id} ${direction.id} does not call at ${stop.name} after the stop listed before it`);
        const off = Math.min(...direction.pathCoordinates!.map(([lat, lng]) => getDistanceMeters(stop.lat, stop.lng, lat, lng)));
        assert(off < 60, `${stop.name} is ${Math.round(off)} m from the road the ${line.id} takes`);
        checked++;
      });
    }
  }
  assert.strictEqual(checked, 11, 'listings placed by a surveyed node');
});

ok('a stop is the pole, on the side and in the order the sheets posted in the shelters give it', () => {
  // The 24 diagrams of the operator's plan, read beside the app. The page sent whoever came back from A Tolda on the 3.1 or the
  // 3.2 to the pole across the avenue, had two poles of the Fonsagrada road with each other's pin, and two of As Pedreiras as one.
  const way = (id: string, i: number) => BUS_LINES.find((l) => l.id === id)!.directions[i].stops;
  const named = (id: string) => BUS_STOPS.find((s) => s.id === id)!;
  const inOrder = (id: string, i: number, ...stops: string[]) => assert.deepEqual(way(id, i).slice(way(id, i).indexOf(stops[0])).slice(0, stops.length), stops, `the ${id}, ${i ? 'back' : 'out'}, does not call at ${stops.map((s) => named(s).name).join(' > ')}`);
  for (const id of ['3.1', '3.2', '11-Santa Comba']) {
    inOrder(id, 0, 's427', 's428');
    inOrder(id, 1, 's432', 's1125');
    assert(!way(id, 0).includes('s1125') && !way(id, 1).includes('s427'), `the ${id} calls on both sides of the avenue at Casa María`);
  }
  for (const id of ['5DS', '5.1', '5.2', '11-Igrexa de Bóveda']) inOrder(id, 0, 's635', 's636');
  // Number 102 of the road is a door of the Catastro's, 159 m from where the stop of that name was.
  const doors = (JSON.parse(read('src/data/addresses.json')).streets as [string, [string, number, number][]][]).find(([street]) => street === 'Estrada a Fonsagrada')![1];
  const [, lat, lng] = doors.find(([number]) => number === '102')!;
  const [track, door] = ['s635', 's636'].map((id) => getDistanceMeters(named(id).lat, named(id).lng, lat, lng));
  assert(door < 50 && track > 100, `«${named('s636').name}» is ${Math.round(door)} m from number 102, and the stop before it ${Math.round(track)} m`);
  for (const id of ['1.1', '1.2', '1.4']) {
    inOrder(id, 0, 's83', 's1');
    assert(way(id, 1).at(-1) === 's83', `the ${id} does not come back to As Pedreiras`);
  }
  assert(!way('1.3', 0).includes('s83') && way('1.3', 0).includes('s1'), 'the 1.3 calls only at the pole across from the swimming pool');
  inOrder('2', 0, 's335', 's2001', 's336');
  inOrder('11-Calde', 0, 's673', 's674', 's675');
  assert(named('s874').name !== named('s824').name, 'the two sides of Pintor Corredoira have one name');
  // And the line says it starts where it does.
  for (const { name, directions } of BUS_LINES.filter((l) => ['1.1', '1.2', '1.4'].includes(l.id))) assert(directions[0].origin === named('s83').name && name.startsWith(`${named('s83').name} - `), `«${name}» starts at ${named('s83').name}`);
});

ok('a name the operator still prints is still findable after merging', () => {
  // A pole listed twice by the operator, once with a token and once under another label, is
  // one stop; merging cost the other label its entry until it was kept as an alias.
  const withAliases = BUS_STOPS.filter((s) => (s.aliases ?? []).length > 0);
  assert(withAliases.length > 0, "no stop carries an alias, so this proves nothing");
  for (const stop of withAliases) {
    for (const alias of stop.aliases!) {
      assert(alias !== stop.name, `${stop.name} lists its own name as an alias`);
      const found = resolveLocationQuery(alias);
      assert(found?.nearestStop.id === stop.id, `"${alias}" no longer resolves to ${stop.name}`);
    }
  }
});

await okAsync('a place found once is the place a fresh search finds, in every language', async () => {
  // What is found without a position is kept, and one language's answer went to the next: a point
  // picked on the map was «Punto no mapa» in Spanish and in English. So each copy here remembers
  // nothing and is asked in its language after this one answered in Galician. Both with the doors:
  // another check in this process may have loaded them here, and the point was then named by one.
  // The second and third points are near a door and far from any, where the words are the language's.
  await loadAddresses();
  const queries = ['geo:43.01210,-7.55580', 'geo:43.05000,-7.62000', 'geo:43.03500,-7.60000', 'Praza Maior', '131', 'Rúa do Teatro', 'Cines Cristal', 'HULA', 'Catedral', 'zzzz qqqq'];
  for (const q of queries) resolveLocationQuery(q, undefined, 'gl');
  for (const lang of LANGS) {
    const copy = (await import(`../src/utils/places.ts?${lang}`)) as { resolveLocationQuery: typeof resolveLocationQuery; loadAddresses: typeof loadAddresses };
    await copy.loadAddresses();
    const fresh = copy.resolveLocationQuery;
    for (const q of queries) assert.deepStrictEqual(resolveLocationQuery(q, undefined, lang), fresh(q, undefined, lang), `«${q}» in ${lang} is not what a fresh search finds`);
  }
});

ok('the search warm-up moves on at every step, even out of time, and ends', () => {
  // Stepped while the page is idle (App.tsx). A step that weighed its budget before doing
  // anything would, handed one already spent, answer where it started and be asked again
  // for ever.
  let next = 0;
  let steps = 0;
  while (next >= 0) {
    const was = next;
    next = warmSearch(next, 0);
    assert(next === -1 || next === was + 1, `a step out of time went from ${was} to ${next}`);
    assert(++steps < 100_000, 'the warm-up never ended');
  }
  assert(steps > BUS_STOPS.length, `the warm-up covered ${steps} names, fewer than the stops alone`);
  assert.equal(warmSearch(0, Infinity), -1, 'one step with all the time it needs did not end');
  assert.equal(warmSearch(-1, Infinity), -1, 'a finished warm-up asked again did not answer finished');
});

ok('no two stops share a point', () => {
  // Nine poles shipped as eighteen stops: same name, same coordinates, two operator ids.
  const seen = new Map<string, string>();
  for (const s of BUS_STOPS) {
    const key = `${s.lat.toFixed(6)},${s.lng.toFixed(6)}`;
    const other = seen.get(key);
    assert(!other, `${s.name} and ${other} are published at the same point`);
    seen.set(key, s.name);
  }
});

ok('a route drawn from a car route says so', () => {
  // Three directions are built from a car's route between stops, which detours where a bus
  // does not; the line page says so. A rebuild silently turning more into car routes shows here.
  const bySource = new Map<string, string[]>();
  for (const line of BUS_LINES) {
    for (const d of line.directions) {
      const src = d.geometrySource ?? 'missing';
      bySource.set(src, [...(bySource.get(src) ?? []), `${line.number} towards ${d.destination}`]);
    }
  }
  assert(!bySource.has('missing'), 'a direction is drawn with no record of where the shape came from');
  const approximate = [...(bySource.get('osrm') ?? []), ...(bySource.get('straight') ?? [])];
  assert(approximate.length <= 3, `${approximate.length} directions are drawn from something other than a survey: ${approximate.join(', ')}`);
});

ok('a trip never rides a bus to reach a stop it could have walked to', () => {
  // Fonte dos Ranchos to HULA led with a one-stop ride whose only purpose was reaching a stop
  // a seven-minute walk away, because the ten nearest candidates were all on one corridor.
  // Pinned: the one-bus trip exists, and of two equal plans the simpler leads. Fixed midday.
  const NOON = { now: new Date(2026, 7, 19, 12, 34, 0) };
  const plans = planTrips('Fonte dos Ranchos', 'Hospital Lucus Augusti (HULA)', NOON);
  assert(plans.length > 0, 'no plan at all from Fonte dos Ranchos to HULA at midday');

  const legs = (p: (typeof plans)[number]) => p.segments.filter((s) => s.type === 'bus');
  const head = plans[0];
  assert(legs(head).length <= 1, `the headline changes bus ${legs(head).length - 1} time(s): ${legs(head).map((s) => `${s.line?.number} for ${s.stopsCount} stop(s)`).join(' then ')}`);

  // No plan anywhere may ask you to ride a single stop. Across the network the best
  // such ride saved three minutes against walking, which a late bus erases.
  const sample = BUS_STOPS.filter((_, i) => i % 47 === 0).slice(0, 8);
  for (const from of sample) {
    for (const to of sample) {
      if (from.id === to.id) continue;
      for (const p of planTrips(from.name, to.name, NOON)) {
        const oneStop = legs(p).find((s) => (s.stopsCount ?? 9) <= 1);
        if (oneStop) {
          assert(false, `${from.name} -> ${to.name} offers line ${oneStop.line?.number} for a single stop`);
        }
      }
    }
  }

  // Nothing that ties on time may lead a plan that gets there with fewer buses.
  for (const from of sample) {
    for (const to of sample) {
      if (from.id === to.id) continue;
      const options = planTrips(from.name, to.name, NOON);
      const best = options[0];
      if (!best) continue;
      // Both sides must ride something: a walk that ties with a bus deliberately loses, so it is
      // not a counter-example to "do not change bus when you need not".
      const simpler = options.find(
        (p) =>
          p.durationMinutes === best.durationMinutes &&
          // The same time and not only as long: one that sets off a quarter of an hour later is another trip.
          p.slackMinutes === best.slackMinutes &&
          legs(p).length > 0 &&
          legs(p).length < legs(best).length,
      );
      // Built inside the branch: an assert message is an argument, so it is evaluated
      // whether or not the assertion fails, and `simpler` is usually undefined.
      if (simpler) {
        assert(false, `${from.name} -> ${to.name}: leads with ${legs(best).length} buses in ${best.durationMinutes} min, ` + `when ${legs(simpler).length} would do it in the same time`);
      }
    }
  }
});

ok('a line that goes there is offered whole, and a bus more only where it earns it', () => {
  // The stops were chosen by line and not by the way it goes, so the pole across the street stood for
  // the right one: to be at As Termas by 17:42 the answer was to leave at 16:44 and change from one
  // minute on the 1.1 to the 2, with none of the five lines that go there offered whole.
  // tools/stressRoutes.ts compares hundreds of answers with the best there is; these are the two reported.
  const buses = (plan: RoutePlanResult) => plan.segments.filter((seg) => seg.type === 'bus');
  const [from, to] = ['Fonte dos Ranchos', 'Centro Comercial As Termas'];
  const by = planTrips(from, to, { now: new Date(2026, 10, 24, 15, 0), arriveBy: 17 * 60 + 42 });
  assert(buses(by[0]).length === 1 && parseTimeToMinutes(by[0].departureTime) >= 17 * 60, `there by 17:42: ${buses(by[0]).map((seg) => seg.line?.number).join(' > ')}, leaving at ${by[0].departureTime}`);
  const now = planTrips(from, to, { now: new Date(2026, 10, 24, 16, 44) });
  for (const number of ['1.1', '1.2', '1.3', '1.4', '2']) assert(now.some((plan) => buses(plan).length === 1 && buses(plan)[0].line!.number === number), `the ${number} goes there and is not offered`);
  // Where the second bus passes three times a day, the first is the last that makes it: the first there
  // was, at half past eight, was a wait of four hours, and was refused.
  const rural = planTrips('Estda. Nova Santiago (Monte Segade)', 'Pías 11', { now: new Date(2026, 7, 19, 8, 13) })[0];
  assert(rural.arrivalTime === '13:30' && rural.totalWaitMinutes < 30, `to Pías 11 from 08:13: ${rural.departureTime} -> ${rural.arrivalTime}, waiting ${rural.totalWaitMinutes} min`);
  // Two poles in one printed minute are one minute to the reader, and the walk is not: the 1.3 to Ramón
  // Ferreiro and nineteen minutes on foot was taken over riding on to Avda. Madrid and seven, there at the same time.
  const teixo = planTrips('Avda. Paulo Fabio Máximo (desp. Inf. Elena)', 'Rúa do Teixo', { now: new Date(2026, 10, 24, 17, 32) })[0];
  assert(teixo.arrivalTime === '18:12' && teixo.walkFromEndMeters < 700, `to Rúa do Teixo: there at ${teixo.arrivalTime}, with ${teixo.walkFromEndMeters} m to walk`);
  // Left out for a simpler trip four minutes later, a change made way for one to the same minute, walking 33.
  const tribunal = planTrips('Método Maravilla', 'Tribunal legal abogados', { now: new Date(2026, 11, 8, 12, 14) })[0];
  assert(tribunal.arrivalTime === '12:55' && tribunal.durationMinutes < 40, `on a holiday at 12:14: ${tribunal.departureTime} -> ${tribunal.arrivalTime}`);
  // Of the one pair of poles that was kept for a line the bus had gone by, and a pole further on still caught it.
  const humanidades = planTrips('Miliario do Camiño de Santiago', 'Facultad Humanidades', { now: new Date(2026, 10, 29, 16, 4) })[0];
  assert(humanidades.arrivalTime <= '16:39', `to Humanidades on a Sunday at 16:04: there at ${humanidades.arrivalTime}`);
  // Off the 5.1 at 11:12, a minute's walk and the margin make 11:17, and the 3.2 goes by at 11:17: three
  // seconds short of it unrounded, it was a bus missed, and the answer came 27 minutes later.
  const conturiz = planTrips('Rúa Río Eume 8', 'Conturiz (Iglesia)', { now: new Date(2026, 7, 19, 10, 42) })[0];
  assert(conturiz.arrivalTime <= '11:37', `to Conturiz from 10:42: there at ${conturiz.arrivalTime}`);
  // Where to be on a line and off it was judged by one run for all it has. Five of the 4.1's go in by Muxa, so from
  // there the answer was 52 minutes on foot with a bus three minutes away; and the 4.2's first of the day is at its last stop ten minutes sooner than the rest.
  const muxa = planTrips('Pista Muxa 8 *', 'Adolfo Suárez 81', { now: new Date(2026, 7, 19, 11, 4) })[0];
  assert(muxa.arrivalTime <= '11:22', `from Pista Muxa at 11:04: there at ${muxa.arrivalTime}`);
  const montevideo = planTrips('HULA (Ent. Personal)', 'Rúa Montevideo 7 (Sanatorio NSOG)', { now: new Date(2026, 7, 19, 10, 38) })[0];
  assert(montevideo.arrivalTime <= '11:08', `from the hospital at 10:38: there at ${montevideo.arrivalTime}`);
  const magoi = planTrips('N-640 (Taller Tractores)', 'Avda. Magoi 12', { now: new Date(2026, 7, 19, 17, 8), arriveBy: 20 * 60 + 8 })[0];
  assert(magoi.departureTime >= '19:30', `to be there by 20:08: leaving at ${magoi.departureTime}`);
  // Nothing on the list but what gets there five minutes sooner than a simpler trip, or spares five of walking.
  // The first of them answers to the one that would lead without it and to the walk, not to one that comes later:
  // that is the trip above, and this sample had met none until the 13 got its four stops back (2 in 1,248 before them).
  const walked = (plan: RoutePlanResult) => plan.segments.reduce((sum, seg) => sum + (seg.type === 'walk' ? seg.durationMinutes : 0), 0);
  const reached = (plan: RoutePlanResult) => plan.slackMinutes + plan.durationMinutes;
  const at = (plan: RoutePlanResult, id: string) => buses(plan).some((seg) => seg.fromStop?.id === id || seg.toStop?.id === id);
  let changes = 0;
  for (const [i, stop] of BUS_STOPS.filter((_, n) => n % 17 === 0).entries()) {
    const other = BUS_STOPS[(i * 131 + 17) % BUS_STOPS.length];
    const now = new Date(2026, 7, 19, 7 + (i % 15), 20);
    const plans = planTrips(stop.name, other.name, { now });
    // A stop a notice closes to every line is none to change at.
    changes += plans.filter((plan) => buses(plan).length > 1 && at(plan, 's19')).length;
    assert(!planTrips(stop.name, other.name, { now, skipsStop: (_, id) => id === 's19' }).some((plan) => at(plan, 's19')), `${stop.name} -> ${other.name}: a bus is changed at a closed stop`);
    for (const plan of plans) {
      const rivals = plan === plans[0] ? plans.filter((p, k) => k === 1 || !buses(p).length) : plans;
      const simpler = rivals.find((p) => p.isServiceActive && buses(p).length < buses(plan).length && reached(p) - reached(plan) < 5 && walked(p) - walked(plan) < 5);
      if (simpler) assert(false, `${stop.name} -> ${other.name}: ${buses(plan).map((seg) => seg.line?.number).join(' > ')} at ${plan.departureTime} earns nothing over ${buses(simpler).map((seg) => seg.line?.number).join(' > ') || 'walking'} at ${simpler.departureTime}`);
    }
  }
  assert(changes > 10, 'the sample changes bus at no stop to close, so this proves nothing');
});

ok('the built page’s one inline script is the one its policy admits', () => {
  // script-src is 'self' plus one SHA-256, the theme script, and a hash admits one byte
  // sequence: what it is vulnerable to is the build rewriting the script it inlines. So the
  // digest is taken of what the built page actually carries. Whether the policy then refuses
  // what it should is asked of a browser, in audit:browser. CI runs this file before the
  // build and again after it; the first run has no page to read.
  const built = join(root, 'dist', 'index.html');
  if (!existsSync(built)) return;
  const html = readFileSync(built, 'utf8');
  // Case-insensitive not because the build would ever write <SCRIPT>, but because a
  // tag match that is not is what CodeQL flags, and it costs a flag to be right.
  const inline = [...html.matchAll(/<script>([\s\S]*?)<\/script>/gi)].map((m) => m[1]);
  assert(inline.length === 1, `the built page has ${inline.length} inline scripts, not exactly 1`);
  const digest = `sha256-${createHash('sha256').update(inline[0], 'utf8').digest('base64')}`;
  assert(digest === THEME_INIT_HASH && CSP_HEADER.includes(`'${digest}'`), `the built page inlines a script whose digest is ${digest}, which the policy does not admit`);
  assert(html.includes(`content="${CSP_META}"`), 'the built page does not carry the policy in its meta tag');
});

ok('the first screen shows only where the app is about to draw it', () => {
  // The stops pages carry the first-visit home, hidden, and the head script shows it
  // (src/firstScreen.tsx). Shown to a reader who keeps saved stops it reads "no saved stops"
  // until React takes over; on a Galician page opened by a Spanish browser, it is Galician
  // words the app swaps a second and a half later. So the script has to agree with pickLang.
  const loaded: ((event: { fontfaces: { family: string }[] }) => void)[] = [];
  const attributes = new Map<string, string>();
  const run = (page: { lang: string; search?: string; local?: Record<string, string>; browser?: string }) => {
    attributes.clear();
    loaded.length = 0;
    const store = (held: Record<string, string> = {}) => ({ getItem: (key: string) => held[key] ?? null });
    const root = { lang: page.lang, classList: { remove() {} }, setAttribute: (name: string, value: string) => attributes.set(name, value) };
    const fonts = { addEventListener: (type: string, handler: (typeof loaded)[number]) => type === 'loadingdone' && loaded.push(handler) };
    runInContext(
      THEME_INIT_SOURCE,
      createContext({ document: { documentElement: root, fonts }, localStorage: store(page.local), location: { search: page.search ?? '' }, navigator: { language: page.browser ?? '' }, window: { matchMedia: () => ({ matches: true }) } }),
    );
    return attributes.has('data-first-screen');
  };
  for (const stored of [null, 'gl', 'es', 'en', 'pt'])
    for (const browser of ['gl-ES', 'es-ES', 'en-GB', 'pt-PT', '']) {
      const drawsGalician = pickLang({ address: null, crawler: false, stored, browser }) === 'gl';
      const shown = run({ lang: 'gl', browser, local: stored ? { 'urbanos-lugo-lang': stored } : {} });
      assert(shown === drawsGalician, `a Galician page, ${stored ?? 'nothing'} stored and a ${browser || 'blank'} browser: the first screen is ${shown ? 'shown' : 'hidden'} where the app draws ${drawsGalician ? 'Galician' : 'another language'}`);
    }
  // An address that names its language decides it, whatever the browser says.
  assert(run({ lang: 'es', browser: 'gl-ES' }) && run({ lang: 'en', browser: 'es-ES' }), 'a Spanish or English page hides its first screen from a browser in another language');
  // Anything kept from an earlier visit makes the home another screen; an empty list keeps nothing.
  for (const key of ['urbanos_lugo_fav_stops', 'urbanos_lugo_fav_lines', 'urbanos-lugo-recent-stops']) {
    assert(!run({ lang: 'es', local: { [key]: '["c1"]' } }), `a reader keeping ${key} gets the first-visit home`);
    assert(run({ lang: 'es', local: { [key]: '[]' } }), `an empty ${key} hides the first screen`);
  }
  assert(!run({ lang: 'es', local: { 'urbanos-lugo-start': 'lines' } }), 'a reader who starts on another tab gets the stops home');
  assert(!run({ lang: 'es', local: { 'urbanos-lugo-trip': '{}' } }), 'a reader on a trip gets the stops home');
  assert(!run({ lang: 'es', search: '?parada=1' }), 'a QR link, which opens a board, gets the stops home');
  // Painted in the fallback face, its paragraph came out a hair smaller than React's, and React's
  // became a new, later LCP: it is shown when the text face has loaded, and not for another face.
  assert(run({ lang: 'es' }) && attributes.get('data-first-screen') === '', 'the first screen is shown before its text face has loaded');
  for (const handler of loaded) handler({ fontfaces: [{ family: '"Atkinson Hyperlegible Mono"' }] });
  assert(attributes.get('data-first-screen') === '', 'the numbers face loading shows the first screen in the fallback text face');
  for (const handler of loaded) handler({ fontfaces: [{ family: `"${TEXT_FACE}"` }] });
  assert(attributes.get('data-first-screen') === 'ready', 'the first screen stays unseen after its text face has loaded');
});

ok('the first screen ships on the stops pages only, each in its own language', () => {
  // The service worker answers every other address with 404.html, so a first screen there or on
  // another tab's page would draw the stops home over that tab. CI runs this file before the
  // build and again after it; the first run has no pages to read.
  if (!existsSync(join(root, 'dist', 'index.html'))) return;
  const page = (dir: string) => readFileSync(join(root, 'dist', dir, 'index.html'), 'utf8');
  for (const lang of SITE_LANGS)
    for (const route of SITE_PATHS) {
      const html = page(pathFor(lang, route));
      const carried = (html.match(/id="first-screen" inert/g) ?? []).length;
      const stops = route === '' || route === PATHS.stops;
      assert(carried === (stops ? 1 : 0), `${lang} ${route || 'root'} carries ${carried} first screens`);
      if (!stops) continue;
      assert(html.includes(translations(lang).stopHome.emptyTitle), `the ${lang} ${route || 'root'} first screen is not in its own language`);
      // Painted in the fallback face it came out smaller than React's, and React's became a new, later LCP.
      const face = /<link rel="preload" href="\/assets\/([^"]+\.woff2)" as="font" type="font\/woff2" crossorigin \/>/.exec(html)?.[1];
      assert(face && existsSync(join(root, 'dist', 'assets', face)), `the ${lang} ${route || 'root'} first screen does not preload its text face`);
    }
  assert(!readFileSync(join(root, 'dist', '404.html'), 'utf8').includes('id="first-screen"'), '404.html, the offline fallback for every address, carries a first screen');
  // The head script waits for a face by name; renamed in the stylesheet, the first screen would never show.
  const css = readdirSync(join(root, 'dist', 'assets')).filter((f) => f.endsWith('.css')).map((f) => readFileSync(join(root, 'dist', 'assets', f), 'utf8')).join('');
  assert([`font-family:${TEXT_FACE}`, `font-family:"${TEXT_FACE}"`, `font-family:'${TEXT_FACE}'`].some((rule) => css.includes(rule)), `no stylesheet declares ${TEXT_FACE}, the face the first screen waits for`);
});

ok('no script the built page fetches holds its first paint', () => {
  // A plain <script src> stops the parser until its file has come and run. The service
  // worker's registration was one, in <head>, and Lighthouse put the paint it held at 450 ms.
  const built = join(root, 'dist', 'index.html');
  if (!existsSync(built)) return;
  const tags = [...readFileSync(built, 'utf8').matchAll(/<script\b[^>]*\bsrc=[^>]*>/gi)].map((m) => m[0]);
  const blocking = tags.filter((tag) => !/\s(defer|async)[\s>=]|type="module"/i.test(tag));
  assert(tags.length > 0 && blocking.length === 0, `the built page waits on ${blocking.join(', ') || 'no script at all'}`);
});

await okAsync('the address the app calls for /api is the one its policy admits, and only that origin', async () => {
  // apiUrl.ts builds the request and csp.ts admits the origin, each reading VITE_API_ORIGIN:
  // name the setting differently in one and the build succeeds, and the published site's
  // notices fail in the browser with nothing said. And the origin alone is admitted, so a
  // stray path or query in the setting cannot widen the policy.
  const saved = process.env.VITE_API_ORIGIN;
  try {
    process.env.VITE_API_ORIGIN = 'https://lugo-api.example.dev/';
    const policy = (await import(`../src/security/csp.ts?${'with-api'}`)) as { CSP_HEADER: string; CSP_META: string };
    const called = new URL(apiUrl('alerts', { VITE_API_ORIGIN: process.env.VITE_API_ORIGIN, BASE_URL: '/' }));
    for (const text of [policy.CSP_HEADER, policy.CSP_META]) {
      const connect = text.match(/connect-src ([^;]+)/)?.[1].split(' ') ?? [];
      assert(connect.includes(called.origin), `the app asks ${called.origin} and connect-src is ${connect.join(' ')}`);
    }
    process.env.VITE_API_ORIGIN = 'https://lugo-api.example.dev/x?y=https://elsewhere.example';
    const widened = (await import(`../src/security/csp.ts?${'with-path'}`)) as { CSP_HEADER: string };
    const connect = widened.CSP_HEADER.match(/connect-src ([^;]+)/)?.[1] ?? '';
    assert(connect.includes(' https://lugo-api.example.dev') && !/elsewhere|\/x/.test(connect), `a path or query in the setting reached the policy: ${connect}`);
  } finally {
    if (saved === undefined) delete process.env.VITE_API_ORIGIN;
    else process.env.VITE_API_ORIGIN = saved;
  }
  // Without the setting the app asks beside the page, and the policy names no other origin to ask.
  assert(apiUrl('alerts', { VITE_API_ORIGIN: undefined, BASE_URL: '/' }) === '/api/alerts', 'without VITE_API_ORIGIN the app asks somewhere other than beside the page');
  const connect = CSP_HEADER.match(/connect-src ([^;]+)/)?.[1].split(' ') ?? [];
  assert(connect.join(' ') === "'self'", `with no API origin set, connect-src admits ${connect.join(' ')}`);
});

ok('a star or a recent stop set in one open copy of the app survives another copy', () => {
  // The installed app and a tab each kept their own list and wrote it whole: a stop starred in
  // one was gone once the other starred something (audit, 19 October 2026).
  const known = new Set(['a', 'b', 'c']);
  assert.deepStrictEqual(toggled([], ['a'], 'b', known), ['a', 'b'], 'a star from the other copy was dropped');
  assert.deepStrictEqual(toggled(['a'], ['a', 'b'], 'a', known), ['b'], 'unstarring dropped what the other copy had starred');
  assert.deepStrictEqual(toggled(['a'], [], 'a', known), [], 'unstarring what the other copy had already removed starred it again');
  assert.deepStrictEqual(toggled(['a'], null, 'b', known), ['a', 'b'], 'with nothing readable stored, the shown list was not kept');
  const isStr = (x: unknown): x is string => typeof x === 'string';
  assert.deepStrictEqual(remembered(['x'], ['y', 'x'], 'z', isStr, (p, q) => p === q, 6), ['z', 'y', 'x'], 'a recent stop from the other copy was lost');
});

ok('a browser that refuses site data still gets the app', () => {
  // With site data blocked, reading window.localStorage throws SecurityError. The helpers
  // took the store as a default parameter, which is evaluated before the try, so the first
  // read -- the language, in App's first render -- threw and the page stayed blank.
  const g = globalThis as unknown as Record<string, unknown>;
  const saved = ['localStorage', 'sessionStorage'].map((name) => [name, Object.getOwnPropertyDescriptor(g, name)] as const);
  for (const [name] of saved) {
    Object.defineProperty(g, name, { configurable: true, get: () => { throw new Error(`SecurityError: Failed to read the '${name}' property`); } });
  }
  const survives = <T>(what: string, run: () => T): T => {
    try {
      return run();
    } catch (error) {
      throw new assert.AssertionError({ message: `${what} threw with site data refused, which blanks the page: ${(error as Error).message}` });
    }
  };
  try {
    assert.strictEqual(survives('reading the language', () => readString('urbanos-lugo-lang')), null);
    assert.strictEqual(survives('reading the trip', () => readString('urbanos-lugo-trip')), null);
    assert.deepStrictEqual(survives('reading the favourites', () => readJson('urbanos_lugo_fav_stops', [])), []);
    survives('saving the theme', () => writeString('urbanos-lugo-theme', 'light'));
    survives('saving a route', () => writeJson('urbanos-lugo-recent-routes', [{ from: 'a', to: 'b' }]));
    survives('clearing the trip', () => writeString('urbanos-lugo-trip', null));
  } finally {
    for (const [name, descriptor] of saved) {
      if (descriptor) Object.defineProperty(g, name, descriptor);
      else delete g[name];
    }
  }
});

ok('no translated string claims a live feed, a remote router or a wake lock', () => {
  // Nobody publishes where this network's buses are: the README says the app never says
  // "real time", and DATA.md keeps EN DIRECTO unused until a feed exists. Those words may
  // appear only to deny it ("non en directo"). The ride's switch never says "wake lock"
  // (DECIDIDO.md). And no string credits a router with the walk: one said "measured by the
  // OpenStreetMap pedestrian router" for three weeks after that router left the app.
  const LIVE = /tempo real|tiempo real|real[- ]?time|en directo|en vivo|ao vivo|\blive\b|EN DIRECTO/i;
  const DENIED = /\b(non|no|not|nunca|never|sen|sin|without)\b/i;
  let read = 0;
  for (const lang of LANGS) {
    const walk = (node: unknown, path: string) => {
      if (typeof node === 'string') {
        read++;
        assert(!LIVE.test(node) || DENIED.test(node), `${lang}.${path} claims a live feed: "${node.slice(0, 80)}"`);
        assert(!/wake ?lock/i.test(node), `${lang}.${path} says "wake lock": "${node.slice(0, 80)}"`);
        assert(!/router|enrutador|routing/i.test(node), `${lang}.${path} credits a router with the walk, which is worked out on the device: "${node.slice(0, 80)}"`);
      } else if (typeof node === 'function') {
        // A number in every slot, or a list of lines for the one function that takes them.
        const call = (arg: unknown) => (node as (...a: unknown[]) => unknown)(...Array(node.length).fill(arg));
        let out: unknown;
        try { out = call(1); } catch { out = call(['1']); }
        walk(out, path);
      } else if (node && typeof node === 'object') {
        for (const [k, v] of Object.entries(node)) walk(v, path ? `${path}.${k}` : k);
      }
    };
    walk(translations(lang), '');
  }
  assert(read > 300, `read only ${read} strings, so this is not walking the dictionaries`);
});

ok('the limiter turns an address away past its minute, with a 429 and a time to come back', () => {
  // The README and SECURITY.md promise 120 requests a minute per address and 30 plans, then
  // a 429 with Retry-After. Only stress:http, against a running server, ever measured it.
  const ask = (ip: string, path: string) => {
    const sent: { status: number; headers: Record<string, string> } = { status: 200, headers: {} };
    let passed = false;
    const res = {
      setHeader: (name: string, value: string) => void (sent.headers[name] = value),
      status: (code: number) => ((sent.status = code), res),
      json: () => res,
    };
    rateLimit({ ip, path, socket: {} } as unknown as Parameters<typeof rateLimit>[0], res as unknown as Parameters<typeof rateLimit>[1], () => (passed = true));
    return { ...sent, passed };
  };
  const reader = `198.51.100.${Date.now() % 200}`;
  for (let i = 1; i <= MAX_PER_WINDOW; i++) assert(ask(reader, '/stops').passed, `request ${i} of ${MAX_PER_WINDOW} was turned away`);
  const over = ask(reader, '/stops');
  assert(!over.passed && over.status === 429, `request ${MAX_PER_WINDOW + 1} in a minute got ${over.status}`);
  assert(Number(over.headers['Retry-After']) >= 1 && Number(over.headers['Retry-After']) <= 60, `the 429 says Retry-After ${over.headers['Retry-After']}`);
  // Planning has its own, lower ceiling, and another address is not touched by either.
  const planner = `203.0.113.${Date.now() % 200}`;
  for (let i = 1; i <= MAX_PLANS_PER_WINDOW; i++) assert(ask(planner, '/plan').passed, `plan ${i} of ${MAX_PLANS_PER_WINDOW} was turned away`);
  assert(ask(planner, '/plan').status === 429, `plan ${MAX_PLANS_PER_WINDOW + 1} in a minute was served`);
  assert(ask(planner, '/stops').passed, 'an address over its plan limit was turned away from everything else');
  assert(ask('192.0.2.1', '/plan').passed, 'one address over its limit turned another away');
});

ok('the services and the worker bundle for a runtime with no Node in it', () => {
  // src/services is imported by the browser, server.ts and the worker, so it may use
  // web standards only (CLAUDE.md). Only the worker's deploy job, on main, ever bundled it
  // that way, so a Node import would have passed every gate and broken the deployment. This
  // is the same esbuild call as `pnpm run worker:build`, for every service too, in memory.
  const entries = ['worker/index.ts', ...readdirSync(join(root, 'src', 'services')).filter((f) => f.endsWith('.ts')).map((f) => `src/services/${f}`)];
  try {
    buildSync({ absWorkingDir: root, entryPoints: entries, bundle: true, format: 'esm', platform: 'neutral', target: 'es2022', write: false, outdir: 'out', logLevel: 'silent' });
  } catch (error) {
    throw new assert.AssertionError({ message: `the services do not bundle without Node: ${(error as Error).message.split('\n').slice(0, 3).join(' ')}` });
  }
});

await okAsync('the worker bundle answers as Cloudflare runs it, with no Node, and turns a malformed address away', async () => {
  // A bundle that builds can still reach for `process` or `Buffer` at run time, which esbuild
  // cannot see and the edge runtime throws on. So the worker is bundled as it deploys and run in
  // a context holding web standards alone, and asked the questions it exists to answer. A
  // malformed escape in the stop code was an uncaught URIError, a 500 from the runtime.
  // The settings come with each request, and Cloudflare's fetch
  // throws on `redirect: 'error'` before asking anyone, as this one does: 1.8.0's worker read
  // every notice as unreachable and every pole as a 502, swallowing the TypeError.
  const { outputFiles } = buildSync({ absWorkingDir: root, entryPoints: ['worker/index.ts'], bundle: true, format: 'iife', globalName: 'worker', platform: 'neutral', target: 'es2022', write: false, logLevel: 'silent' });
  const asked: string[] = [];
  const stored = new Map<string, Response>();
  const web = {
    URL, URLSearchParams, Request, Response, Headers, AbortSignal, AbortController, TextDecoder, TextEncoder, ReadableStream,
    console: { log() {}, warn() {}, error() {} }, setTimeout, clearTimeout, queueMicrotask, encodeURIComponent, decodeURIComponent,
    caches:{ open: async () => ({ match: async (r: Request) => stored.get(r.url)?.clone(), put: async (r: Request, res: Response) => void stored.set(r.url, res), delete: async (r: Request) => stored.delete(r.url) }) },
    fetch: async (input: unknown, init?: RequestInit) => {
      if (init?.redirect !== undefined && init.redirect !== 'follow' && init.redirect !== 'manual') {
        throw new TypeError('Invalid redirect value, must be one of "follow" or "manual"');
      }
      asked.push(String(input));
      if (String(input).startsWith('https://api.github.com/repos/')) {
        return new Response(JSON.stringify({ id: 1, html_url: 'https://github.com/owner/inbox/issues/1' }), { status: 201 });
      }
      return new Response('<div class="sae-content-info"><div class="sae-content-info-line"><p>13</p></div><div class="sae-content-info-time"><p>7</p></div></div></div>', { status: 200 });
    },
  };
  const sandbox = createContext(web);
  runInContext(outputFiles[0].text, sandbox);
  const settings = { ALLOWED_ORIGIN: 'https://owner.github.io', DEPLOY_SHA: 'abc1234', FEEDBACK_REPO: 'owner/inbox', GITHUB_FEEDBACK_TOKEN: 'pat-test' };
  const entry = (sandbox as unknown as { worker: { default: { fetch: (r: Request, env: unknown, ctx: unknown) => Promise<Response> } } }).worker.default;
  const handle = (r: Request) => entry.fetch(r, settings, {});
  const pole = BUS_STOPS.find((s) => poleCode(s))!;

  const version = await handle(new Request('https://api.example/api/version'));
  assert((await version.json()).sha === settings.DEPLOY_SHA, 'the worker did not say which commit it was built from');
  const minutes = await handle(new Request(`https://api.example/api/paradas/${pole.id}/agora`));
  assert(minutes.status === 200, `the operator's minutes came back ${minutes.status}`);
  assert(minutes.headers.get('access-control-allow-origin') === settings.ALLOWED_ORIGIN && stored.size === 1, 'the minutes were not answered and kept for the origin the runtime gave');
  assert((await minutes.json()).departures.length === 1, 'the operator’s minutes lost their departures on the way through the worker');
  const notices = await handle(new Request('https://api.example/api/alerts'));
  assert(notices.status === 200, `the notices came back ${notices.status}`);
  // An unreadable page is answered 200 too, saying so: the status inside is what was read.
  const read = (await notices.json()).status;
  assert(read === 'operational_normal', `the worker read the operator's page as ${read}`);
  // Deno Deploy's log held seven council reads on 6 and 13 October 2026, every one "not read
  // after 4 s": the worker asks the operator alone, and the snapshot and server.ts the council too.
  assert(!asked.some((url) => url.includes('concellodelugo.gal')), `the worker asked the council's feed: ${asked.join(', ')}`);
  const malformed = await handle(new Request('https://api.example/api/paradas/%E0%A4%A/agora'));
  assert(malformed.status === 400, `a malformed stop code came back ${malformed.status}, not 400`);

  const preflight = await handle(new Request('https://api.example/api/feedback', { method: 'OPTIONS', headers: { origin: settings.ALLOWED_ORIGIN } }));
  assert(preflight.status === 204 && preflight.headers.get('access-control-allow-methods') === 'POST, OPTIONS', `feedback preflight came back ${preflight.status}`);
  const crossOrigin = await handle(new Request('https://api.example/api/feedback', { method: 'POST', headers: { origin: 'https://evil.example', 'content-type': 'application/json' }, body: JSON.stringify({ kind: 'problem', message: 'Falla algo na parada' }) }));
  assert(crossOrigin.status === 403, `cross-origin feedback came back ${crossOrigin.status}`);
  const wrongType = await handle(new Request('https://api.example/api/feedback', { method: 'POST', headers: { origin: settings.ALLOWED_ORIGIN, 'content-type': 'text/plain' }, body: 'hola' }));
  assert(wrongType.status === 415, `text/plain feedback came back ${wrongType.status}`);
  const tooBig = await handle(new Request('https://api.example/api/feedback', { method: 'POST', headers: { origin: settings.ALLOWED_ORIGIN, 'content-type': 'application/json' }, body: JSON.stringify({ kind: 'problem', message: 'a'.repeat(MAX_FEEDBACK_BODY_BYTES + 10) }) }));
  assert(tooBig.status === 413, `oversized feedback came back ${tooBig.status}`);
  const accepted = await handle(new Request('https://api.example/api/feedback', { method: 'POST', headers: { origin: settings.ALLOWED_ORIGIN, 'content-type': 'application/json', 'cf-connecting-ip': '198.51.100.7' }, body: JSON.stringify({ kind: 'suggestion', message: 'Mellorar a busca de rúas', stopId: pole.id, lang: 'gl' }) }));
  const acceptedBody = await accepted.json() as Record<string, unknown>;
  assert(accepted.status === 201 && acceptedBody.ok === true && !JSON.stringify(acceptedBody).includes('github.com'), `valid feedback came back ${accepted.status}: ${JSON.stringify(acceptedBody)}`);
});

/** One request to a local server, path sent as written: a client that normalises `..` away cannot test a guard against it. */
const ask = (port: number, path: string, { host = '127.0.0.1', method = 'GET', headers = {}, body }: { host?: string; method?: string; headers?: Record<string, string>; body?: string } = {}) =>
  new Promise<{ status: number; headers: Record<string, string | string[] | undefined>; body: Buffer }>((resolve, reject) => {
    const req = httpRequest({ host, port, path, method, headers }, (res) => {
      const chunks: Buffer[] = [];
      res.on('data', (c: Buffer) => chunks.push(c));
      res.on('end', () => resolve({ status: res.statusCode ?? 0, headers: res.headers, body: Buffer.concat(chunks) }));
    });
    req.on('error', reject);
    req.end(body);
  });

/**
 * server.ts itself, started as `pnpm start` or `pnpm dev` starts it, in a folder holding a
 * build of three files and, beside it, a dist-server/ that must never be served. Returns
 * the port, everything it printed, and a way to stop it.
 */
async function startServer(args: string[], settings: Record<string, string> = {}): Promise<{ port: number; printed: () => string; stop: () => Promise<void>; folder: string }> {
  const folder = mkdtempSync(join(tmpdir(), 'urbanos-server-'));
  mkdirSync(join(folder, 'dist'));
  mkdirSync(join(folder, 'dist-server'));
  writeFileSync(join(folder, 'dist', 'index.html'), '<!doctype html><html lang="gl"><head><title>x</title></head><body><div id="root"></div></body></html>');
  writeFileSync(join(folder, 'dist', 'index.html.br'), brotliCompressSync('<!doctype html><title>compressed</title>'));
  writeFileSync(join(folder, 'dist', 'app.js'), 'console.log("app");');
  writeFileSync(join(folder, 'dist', 'app.js.br'), brotliCompressSync('console.log("app");'));
  writeFileSync(join(folder, 'dist-server', 'secret.cjs'), 'SERVER BUNDLE');
  writeFileSync(join(folder, 'dist-server', 'secret.cjs.br'), brotliCompressSync('SERVER BUNDLE'));
  const port = await new Promise<number>((resolve) => {
    const probe = createNetServer().listen(0, '127.0.0.1', () => {
      const { port: free } = probe.address() as { port: number };
      probe.close(() => resolve(free));
    });
  });
  const env: NodeJS.ProcessEnv = { ...process.env, PORT: String(port) };
  delete env.HOST;
  delete env.TRUST_PROXY;
  Object.assign(env, settings);
  // Node with tsx's loader, not node_modules/.bin/tsx: on Windows that is a .cmd, which spawn cannot start.
  const child = spawn(process.execPath, ['--import', import.meta.resolve('tsx'), join(root, 'server.ts'), ...args], { cwd: folder, env, stdio: ['ignore', 'pipe', 'pipe'] });
  let out = '';
  child.stdout.on('data', (c) => (out += c));
  child.stderr.on('data', (c) => (out += c));
  // Waits for the exit: Windows will not remove a folder that a live process has as its cwd.
  const stop = async () => {
    const exited = child.exitCode !== null || new Promise((r) => child.once('exit', r));
    child.kill();
    await exited;
    rmSync(folder, { recursive: true, force: true });
  };
  for (let waited = 0; ; waited += 100) {
    if (await ask(port, '/api/health').then(() => true, () => false)) break;
    if (waited > 30_000 || child.exitCode !== null) {
      await stop();
      throw new assert.AssertionError({ message: `server.ts ${args.join(' ')} never answered: ${out.slice(-400)}` });
    }
    await new Promise((r) => setTimeout(r, 100));
  }
  return { port, printed: () => out, stop, folder };
}

await okAsync('the built server sends its policy and headers, and keeps the rate limiter, the API and the build to themselves', async () => {
  // What server.ts promises (SECURITY.md, PRIVACY.md), asked over HTTP of the real thing:
  //  - the policy and the headers on every answer, and no cookie, no X-Powered-By;
  //  - /api/PLAN is not /api/plan: routing matched it case-insensitively while the limiter
  //    compared lower case, and 35 of 35 plans were served past a cut-off of 30;
  //  - an unknown /api path is a JSON 404, never the app's page;
  //  - a malformed escape is the caller's 400, not a 500 with a stack trace in the log, and
  //    the log holds a failure's method and path at most, never a query somebody typed;
  //  - a body over 32 KB is refused;
  //  - nothing outside dist/ is served: the precompressed-copy guard let /../dist-server/
  //    through, a sibling whose name also begins "dist".
  const server = await startServer([]);
  try {
    const page = await ask(server.port, '/');
    assert(page.status === 200 && /<div id="root">/.test(String(page.body)), `the page came back ${page.status}`);
    const expected: Record<string, string> = {
      'content-security-policy': CSP_HEADER,
      'x-content-type-options': 'nosniff',
      'x-frame-options': 'DENY',
      'referrer-policy': 'no-referrer',
      'permissions-policy': 'geolocation=(self), camera=(self), screen-wake-lock=(self), microphone=()',
      'cross-origin-opener-policy': 'same-origin',
      'cross-origin-resource-policy': 'same-origin',
    };
    const health = await ask(server.port, '/api/health');
    for (const res of [page, health]) {
      for (const [name, value] of Object.entries(expected)) assert.strictEqual(res.headers[name], value, `${name} is ${res.headers[name]}`);
      assert(!res.headers['x-powered-by'] && !res.headers['set-cookie'], 'the server names itself or sets a cookie');
    }
    assert(health.headers['cache-control'] === 'no-store', `an API answer may be cached: ${health.headers['cache-control']}`);

    const upper = await ask(server.port, '/api/PLAN');
    assert(upper.status === 404 && /Unknown endpoint/.test(String(upper.body)), `/api/PLAN reached the planner: ${upper.status} ${upper.body}`);
    const unknown = await ask(server.port, '/api/nope');
    assert(unknown.status === 404 && /json/.test(String(unknown.headers['content-type'])), `an unknown API path came back ${unknown.status} ${unknown.headers['content-type']}`);
    const plans = [];
    for (let i = 0; i <= MAX_PLANS_PER_WINDOW; i++) plans.push((await ask(server.port, '/api/plan')).status);
    assert(plans.slice(0, MAX_PLANS_PER_WINDOW).every((s) => s === 400) && plans[MAX_PLANS_PER_WINDOW] === 429, `the plans in a minute came back ${plans.join(' ')}`);
    // With no proxy named, a forwarded address is the caller's own say-so and buys no new budget.
    const forged = await ask(server.port, '/api/plan', { headers: { 'x-forwarded-for': '203.0.113.9' } });
    assert(forged.status === 429, `a made-up X-Forwarded-For got past the limit: ${forged.status}`);

    const typed = 'Rúa-da-Raíña-14-segundo';
    const malformed = await ask(server.port, `/api/paradas/%E0%A4%A/agora?from=${encodeURIComponent(typed)}`);
    assert(malformed.status === 400 && /json/.test(String(malformed.headers['content-type'])), `a malformed address came back ${malformed.status}`);
    const big = await ask(server.port, '/api/health', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ x: 'y'.repeat(40_000) }) });
    assert(big.status === 413, `a 40 KB body came back ${big.status}`);
    const badFeedback = await ask(server.port, '/api/feedback', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ kind: 'problem', message: 'abc' }) });
    assert(badFeedback.status === 400, `short feedback came back ${badFeedback.status}`);
    const unconfiguredFeedback = await ask(server.port, '/api/feedback', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ kind: 'problem', message: 'A parada non coincide co poste.' }) });
    assert(unconfiguredFeedback.status === 503, `unconfigured feedback came back ${unconfiguredFeedback.status}`);

    // The compressed copy is served where it exists, so the next question is not answered by its absence.
    const app = await ask(server.port, '/app.js', { headers: { 'accept-encoding': 'br' } });
    assert(app.headers['content-encoding'] === 'br' && String(brotliDecompressSync(app.body)) === 'console.log("app");', 'the build’s compressed copy is not served, so the guard below proves nothing');
    // A page's too: its address is a folder's, and the copy looked for was "/.br", so every page went out whole.
    const root = await ask(server.port, '/?x=1', { headers: { 'accept-encoding': 'br' } });
    assert(root.headers['content-encoding'] === 'br' && /text\/html/.test(String(root.headers['content-type'])) && /compressed/.test(String(brotliDecompressSync(root.body))), `the page came back as ${root.headers['content-encoding'] ?? 'it is on disk'}, ${root.headers['content-type']}`);
    for (const path of ['/../dist-server/secret.cjs', '/%2e%2e/dist-server/secret.cjs', '/..%2fdist-server/secret.cjs']) {
      const res = await ask(server.port, path, { headers: { 'accept-encoding': 'br, gzip' } });
      assert(!res.headers['content-encoding'], `${path} was answered with the compressed copy of a file outside dist/`);
      assert(!String(res.body).includes('SERVER BUNDLE'), `${path} served a file from outside dist/`);
    }
    const printed = server.printed();
    assert(!printed.includes(typed) && !/request failed/.test(printed), `the server logged what a request carried: ${printed.slice(-300)}`);
    // Self-hosting listens everywhere; the development server, below, does not.
    const outward = Object.values(networkInterfaces()).flat().find((a) => a && a.family === 'IPv4' && !a.internal)?.address;
    if (outward) assert((await ask(server.port, '/api/health', { host: outward })).status === 200, `the built server does not answer on ${outward}`);
  } finally {
    await server.stop();
  }
});

ok('the built server starts with nothing that is only there to develop it', () => {
  // Vite was imported at the top: after an install without development dependencies
  // `pnpm start` found no such module, and its version asks for a newer Node than this app.
  const { devDependencies } = JSON.parse(read('package.json')) as { devDependencies: Record<string, string> };
  const { metafile } = buildSync({ absWorkingDir: root, entryPoints: ['server.ts'], bundle: true, platform: 'node', format: 'cjs', packages: 'external', write: false, metafile: true, outdir: 'x', logLevel: 'silent' });
  const needed = Object.values(metafile.outputs).flatMap((o) => o.imports).filter((i) => i.kind !== 'dynamic-import').map((i) => i.path);
  assert(needed.includes('express'), 'what the server imports was not read, so this proves nothing');
  assert.deepEqual(needed.filter((name) => name in devDependencies), [], 'the built server needs a development dependency to start');
});

await okAsync('behind a named proxy each visitor has their own rate limit', async () => {
  // Behind the reverse proxy SECURITY.md advises, every request came from the proxy's address:
  // the whole site was one bucket, and about sixty open boards turned everyone away with 429s.
  const server = await startServer([], { TRUST_PROXY: '1' });
  try {
    const from = (address: string) => ask(server.port, '/api/plan', { headers: { 'x-forwarded-for': address } }).then((res) => res.status);
    const first = [];
    for (let i = 0; i <= MAX_PLANS_PER_WINDOW; i++) first.push(await from('198.51.100.1'));
    assert(first[MAX_PLANS_PER_WINDOW] === 429, `one visitor's plans were not limited: ${first.join(' ')}`);
    const second = await from('198.51.100.2');
    assert(second === 400, `a second visitor behind the same proxy was turned away with the first: ${second}`);
  } finally {
    await server.stop();
  }
});

await okAsync('the development server answers this machine alone, and sends no policy for Vite to trip on', async () => {
  // In development Vite serves any file under the project root, gitignored ones included,
  // and the server listened on 0.0.0.0: a file planted in .claude/ came back 200 through the
  // machine's own Wi-Fi address. And the policy, sent there, refused Vite's inline preamble
  // and its socket: `pnpm dev` drew nothing.
  const server = await startServer(['--dev']);
  try {
    const health = await ask(server.port, '/api/health');
    assert(health.status === 200 && health.headers['x-content-type-options'] === 'nosniff', `the development server answered ${health.status}`);
    assert(!health.headers['content-security-policy'], 'the development server sends the policy, which blanks the page under Vite');
    const outward = Object.values(networkInterfaces()).flat().find((a) => a && a.family === 'IPv4' && !a.internal)?.address;
    if (outward) {
      const reached = await ask(server.port, '/api/health', { host: outward }).then(() => true, () => false);
      assert(!reached, `the development server answers on ${outward}, so anyone on the same network reaches the project folder`);
    }
    // Vite's socket is here too: it opened one of its own on 24678 of every interface, and told
    // whoever on the same network asked what was being edited.
    const upgraded = await new Promise<boolean>((resolve) => {
      const headers = { Connection: 'Upgrade', Upgrade: 'websocket', 'Sec-WebSocket-Version': '13', 'Sec-WebSocket-Key': 'AAAAAAAAAAAAAAAAAAAAAA==', 'Sec-WebSocket-Protocol': 'vite-ping' };
      const req = httpRequest({ host: '127.0.0.1', port: server.port, path: '/', headers }, (res) => resolve((res.resume(), false)));
      req.on('upgrade', (_res, socket) => resolve((socket.destroy(), true)));
      req.on('error', () => resolve(false));
      req.end();
    });
    assert(upgraded, 'Vite’s socket is not on the development server’s own port, so it is on another and on every interface');
  } finally {
    await server.stop();
  }
});

ok('a device on the wrong timezone is told, and one on the right one is not', () => {
  // Every hour on the board is the device's and every hour in the timetable is Lugo's; a
  // device an hour out shifts the whole board with nothing on screen admitting it.
  const summer = new Date(2026, 6, 15, 12, 0, 0); // July: Lugo is on CEST
  const winter = new Date(2026, 0, 15, 12, 0, 0); // January: CET
  const original = process.env.TZ;

  const driftIn = (zone: string, at: Date) => {
    process.env.TZ = zone;
    return clockDriftFromTimetable(new Date(at.getTime()));
  };

  try {
    // Half-hour zones and the southern hemisphere are where a naive hours-only
    // comparison falls over, so both are here.
    const cases: [string, Date, number][] = [
      ['Europe/Madrid', summer, 0],
      ['Europe/Madrid', winter, 0],
      ['Europe/London', summer, -60],
      ['UTC', summer, -120],
      ['Asia/Kolkata', summer, 210],
      ['Australia/Sydney', summer, 480],
    ];
    for (const [zone, at, expected] of cases) {
      const got = driftIn(zone, at);
      assert(got === expected, `${zone} in ${at.getMonth() + 1}/2026: drift ${got} min, expected ${expected}`);
    }
  } finally {
    process.env.TZ = original;
  }
});

ok('the shortcut past the time-zone database agrees with it at every change of the clocks', () => {
  // A phone in Lugo is answered by Lugo's rule without building an Intl formatter, which
  // loads the time-zone database: 150 ms at 6x CPU in the first render of every board. The
  // rule has to be the database's, hour by hour either side of each change, or the board
  // stays silent about a clock that is out.
  // One formatter for every instant: building one for each was most of this check's time.
  const database = new Intl.DateTimeFormat('en', { timeZone: 'Europe/Madrid', timeZoneName: 'longOffset' });
  const madrid = (at: Date) => {
    const name = database.formatToParts(at).find((p) => p.type === 'timeZoneName')?.value ?? '';
    const m = /GMT([+-])(\d{2}):(\d{2})/.exec(name);
    return m ? (m[1] === '-' ? -1 : 1) * (Number(m[2]) * 60 + Number(m[3])) : 0;
  };
  let compared = 0;
  for (let year = 2026; year <= 2032; year++) {
    for (let month = 0; month < 12; month++) {
      // Every hour of the last week of each month: both changes fall in one, and the rest is the plain case.
      for (let hour = 0; hour < 7 * 24; hour++) {
        const at = new Date(Date.UTC(year, month + 1, 1) - (hour + 1) * 3_600_000);
        assert.strictEqual(lugoOffsetByRule(at), madrid(at), `the rule says UTC+${lugoOffsetByRule(at) / 60} at ${at.toISOString()}, the database UTC+${madrid(at) / 60}`);
        compared++;
      }
    }
  }
  assert(compared > 10_000, `compared ${compared} instants, which is too few to have crossed every change`);
});

ok('a link opens the screen it names, as the entry it arrived on, and nothing for a name of nothing', () => {
  // The links were read by an effect after the first render, which pushed a second step over
  // the first: back from a shared line went to the stops tab, a screen nobody had seen. They
  // are read before the first render now, into the entry itself (useTabRoute), by this; that
  // it is one step is the journeys' to hold (audit:journeys).
  const pole = BUS_STOPS.find((s) => s.officialToken)!;
  assert.deepStrictEqual(screenFromLink(`?parada=${pole.officialToken}`), { tab: 'stops', stop: pole.id, qr: true });
  assert.deepStrictEqual(screenFromLink(`?stop=${pole.id}`), { tab: 'stops', stop: pole.id, qr: true });
  const line = BUS_LINES[BUS_LINES.length - 1];
  assert.deepStrictEqual(screenFromLink(`?linea=${line.number}`), { tab: 'lines', line: line.id });
  assert.deepStrictEqual(screenFromLink(`?line=${line.id.toUpperCase()}`), { tab: 'lines', line: line.id });
  assert.deepStrictEqual(screenFromLink(`?parada=${pole.id}&linea=${line.number}`), { tab: 'lines', line: line.id });
  for (const search of ['', '?parada=ZZZZ', '?linea=99.9', '?q=catedral']) assert.strictEqual(screenFromLink(search), null, `"${search}" opens something`);
});

ok('saved stops and lines go to another phone in a link and come back the same, in the fragment, and nothing unknown', () => {
  // New with the saved panel's "Pasar a outro móbil": a line's id holds spaces and accents
  // ("11-Igrexa de Bóveda"), so a list joined by commas or cut at a space would lose it.
  const lines = BUS_LINES.filter((l) => /\s/.test(l.id)).map((l) => l.id).concat(BUS_LINES[0].id);
  assert(lines.length > 1, 'no line id with a space to carry, so this proves less than it says');
  const saved = { stops: BUS_STOPS.slice(0, 12).map((s) => s.id), lines };
  const link = savedLink('https://example.test/', saved);
  // In the fragment, which a browser never sends: the host never learns which stops are kept.
  assert(new URL(link).search === '' && new URL(link).hash.length > 1, `${link} carries the stops where the host sees them`);
  assert.deepStrictEqual(savedFromLink(link), saved);
  assert.deepStrictEqual(savedFromLink(new URL(link).hash), saved, 'the fragment alone did not read the same');
  // A link from an older dataset: what it names that is gone is dropped, the rest kept, each once.
  assert.deepStrictEqual(savedFromLink(`${link}&p=s99999&l=99.9&p=${saved.stops[0]}`), saved);
  for (const other of ['https://example.test/', 'https://example.test/?parada=s1', 'https://example.test/#main', 'https://example.test/#p=s1', 'https://example.test/#gardadas=&p=s99999'])
    assert.strictEqual(savedFromLink(other), null, `${other} was read as saved stops`);
});

ok('a planned trip goes out as a link and comes back as the same question, and never as a position', () => {
  // A stop and a line could be sent; Ruta's answer could not. The link carries the question as
  // typed and the planner on the other phone asks it again on arrival (its first effect).
  const trips = [
    { from: 'Praza Maior', to: 'HULA', mode: 'now', at: '' },
    { from: 'Estación de autobuses', to: 'Campus & Fingoi?', mode: 'depart', at: '08:30' },
    { from: 'Avda. Ramón Ferreiro, 14', to: 'Catedral', mode: 'arrive', at: '23:59' },
  ] as const;
  for (const trip of trips) {
    const search = tripSearch(trip);
    assert(search, `${trip.from} → ${trip.to} gave no link`);
    assert.deepStrictEqual(screenFromLink(search), { tab: 'plan', trip }, `${search} came back as another question`);
  }
  // "Now" is the opener's now: the clock the field held when it was shared stays behind.
  assert.strictEqual(tripSearch({ from: 'HULA', to: 'Catedral', mode: 'now', at: '14:05' }), '?de=HULA&a=Catedral');
  // "My location" is a position on this phone and never goes in a link. From it, the link is the
  // destination alone, which whoever opens it plans from where they are; to it, there is none.
  const fromHere = tripSearch({ from: 'my_location', to: 'HULA', mode: 'arrive', at: '09:00' });
  assert(fromHere === '?a=HULA&chegada=09%3A00' && !fromHere.includes('my_location'), `a trip from the reader's position went out as ${fromHere}`);
  assert.deepStrictEqual(screenFromLink(fromHere), { tab: 'plan', goingTo: { to: 'HULA', mode: 'arrive', at: '09:00' } }, 'the destination alone came back as another question');
  assert.strictEqual(tripSearch({ from: 'HULA', to: 'my_location', mode: 'depart', at: '08:00' }), null, 'a link was made to the reader\'s position');
  // A page's own "how to get here": ?a= alone, or with a blank origin, is the destination; ?de= alone is nothing.
  assert.deepStrictEqual(screenFromLink('?a=Pazo%20de%20Feiras'), { tab: 'plan', goingTo: { to: 'Pazo de Feiras', mode: 'now', at: '' } });
  assert.deepStrictEqual(screenFromLink('?de=%20&a=HULA'), { tab: 'plan', goingTo: { to: 'HULA', mode: 'now', at: '' } }, 'a blank origin was taken for one');
  // A clock that is no clock is a trip for now; a field longer than a field takes is cut there; no destination is no trip.
  assert.deepStrictEqual(screenFromLink('?de=HULA&a=Catedral&saida=25:00'), { tab: 'plan', trip: { from: 'HULA', to: 'Catedral', mode: 'now', at: '' } });
  assert.strictEqual(screenFromLink(`?de=${'x'.repeat(5000)}&a=HULA`)?.trip?.from.length, MAX_QUERY_LENGTH);
  for (const search of ['?de=HULA', '?a=', '?a=%20']) assert.strictEqual(screenFromLink(search), null, `"${search}" opens a trip with no destination`);
  // A line or a stop named beside it is what opens, as before.
  assert.strictEqual(screenFromLink(`?linea=${BUS_LINES[0].number}&de=HULA&a=Catedral`)?.tab, 'lines');
});

ok('a line opened from a stop opens on a way that boards there, whenever one does', () => {
  // A line's page always opened on its first way, wherever it was opened from: from a stop the
  // first way only passes as its last stop, or not at all, the stop was not in the list shown.
  let secondWay = 0;
  for (const line of BUS_LINES) {
    const boards = (way: number, stopId: string) => {
      const at = line.directions[way].stops.indexOf(stopId);
      // A bus that goes on: every 5DS back from the hospital ends at the old one, a stop short of the last.
      return at >= 0 && (['laborable', 'sabado', 'domingo'] as const).some((kind) => buildRuns(line, way, BUS_STOPS, kind).some((run) => run.to > at && Number.isFinite(run.minutesByStopIndex[at])));
    };
    for (const stopId of new Set(line.directions.flatMap((d) => d.stops))) {
      const way = directionBoardingAt(line, stopId);
      if (line.directions.some((_, d) => boards(d, stopId))) assert(boards(way, stopId), `the ${line.number} opened from ${stopId} on a way that does not board there`);
      else assert.strictEqual(way, 0, `the ${line.number} opened from ${stopId}, where no way boards, on way ${way}`);
      if (way > 0) secondWay++;
    }
  }
  assert(secondWay > 0, 'no stop opens a line on its second way, so this checks nothing');
  assert.strictEqual(directionBoardingAt(BUS_LINES[0], 'no-such-stop'), 0, 'a stop off the line opened it on another way than the first');
});

ok('a line opened from a stop shows the next bus to reach that stop, not the one on the road', () => {
  // The page opened on the run on the road now, chosen by its terminus times; from a stop halfway
  // along, that bus had often gone by, and the reader was shown it.
  let wentBy = 0;
  let checked = 0;
  for (const line of BUS_LINES) {
    for (const [way, direction] of line.directions.entries()) {
      const runs = buildRuns(line, way, BUS_STOPS, 'laborable');
      if (!runs.length) continue;
      for (const now of [7 * 60 + 10, 12 * 60 + 30, 20 * 60 + 45]) {
        const onTheRoad = runs.find((r) => r.minutesByStopIndex[r.from] <= now && r.minutesByStopIndex[r.to] >= now);
        for (let at = 1; at < direction.stops.length - 1; at++) {
          const times = runs.map((r) => r.minutesByStopIndex[at]);
          const next = nextRunAt(runs, at, now);
          const coming = times.filter((m) => m >= now);
          if (coming.length) assert.strictEqual(times[next], Math.min(...coming), `the ${line.number} at stop ${at} at ${formatMinutes(now)} opened on ${formatMinutes(times[next])}, not the next bus there`);
          else if (times.some(Number.isFinite)) assert.strictEqual(times[next], Math.max(...times.filter(Number.isFinite)), `the ${line.number} at stop ${at} after its last bus opened on run ${next}`);
          else assert.strictEqual(next, -1, `no ${line.number} reaches stop ${at}, and run ${next} was opened`);
          checked++;
          if (onTheRoad && onTheRoad.minutesByStopIndex[at] < now) wentBy++;
        }
      }
    }
  }
  assert(wentBy > 0 && checked > wentBy, `${wentBy} of ${checked}: the run on the road never went by a stop, so this checks nothing`);
  assert.strictEqual(nextRunAt([], 0, 600), -1, 'no runs gave a run');
});

ok('a code that names no stop resolves to nothing, not to somebody else', () => {
  // findStop fell back to a ranked search, so "../", ".", "-1" and "NaN" each produced a
  // real board for the wrong pole. Every caller resolves an identifier; none is searching.
  const nonsense = ['../', '..', '/', '.', '', '   ', 'ZZZZ', '0', '-1', 'NaN', 'null', '%', '999999'];
  for (const q of nonsense) {
    const hit = findStop(q);
    assert(!hit, `"${q}" resolves to ${hit?.name}`);
  }

  // A fragment of a real name is still a search, not an identifier.
  const first = BUS_STOPS[0];
  assert(!findStop(first.name.slice(0, 5)), `a partial name resolves: "${first.name.slice(0, 5)}"`);

  // And nothing real may have been lost: every id, code, operator number and name.
  for (const stop of BUS_STOPS) {
    assert(findStop(stop.id)?.id === stop.id, `id ${stop.id} no longer resolves`);
    if (stop.code) assert(findStop(stop.code)?.id === stop.id, `code ${stop.code} no longer resolves`);
    // Two names belong to two poles each, so a name resolves to one of them; a reader who
    // needs a specific pole has its code.
    assert(findStop(stop.name)?.name === stop.name, `name "${stop.name}" no longer resolves`);
    for (const official of stop.officialIds ?? []) {
      assert(findStop(String(official)), `operator number ${official} no longer resolves`);
    }
  }
});

ok('a query with nothing left in it matches nothing', () => {
  // Normalising strips punctuation, so "." and "../" reached the matchers as the empty string,
  // which prefix-matches every name at 800 points. The guard fires only on an empty query;
  // everything a person types is scored as before, which the second half checks.
  const empties = ['.', '..', '../', '/', '_', '()', '   ', '...', ','];
  for (const q of empties) {
    assert(normalizeText(q) === '', `"${q}" does not normalise to empty; wrong test case`);
  }
  for (const q of empties) {
    const scored = BUS_STOPS.filter((s) => calculateRelevanceScore(s.name, s.code, s.id, q, s.zone) > 0);
    assert(scored.length === 0, `"${q}" scores against ${scored.length} stops, e.g. ${scored[0]?.name}`);
    const matched = BUS_STOPS.filter((s) => matchesQuery(s.name, q));
    assert(matched.length === 0, `"${q}" word-matches ${matched.length} stops, e.g. ${matched[0]?.name}`);
  }

  // Real searches, unchanged. Accents in both directions and the abbreviation the
  // operator prints ("Rda.") against the word a person types ("Ronda").
  const finds = (q: string) =>
    BUS_STOPS.filter((s) => calculateRelevanceScore(s.name, s.code, s.id, q, s.zone) > 0).length;
  for (const q of ['mur', 'muralla', 'Gándaras', 'gandaras', 'Ronda Muralla', 'termas', 'pedrei']) {
    assert(finds(q) > 0, `"${q}" no longer finds anything`);
  }
});

ok('the search-engine tags are omitted rather than guessed', () => {
  // A canonical or a sitemap with the wrong origin sends crawlers to pages that do not exist,
  // so a build without SITE_URL emits none, and anything but a plain https origin is no URL.
  for (const bad of [undefined, '', 'not a url', 'ftp://example.com', 'http://example.com', 'javascript:alert(1)']) {
    assert(siteUrl(bad) === null, `"${bad}" was accepted as a site URL`);
  }
  assert(siteUrl('http://localhost:3001') === 'http://localhost:3001/', 'localhost is refused, so a local build cannot be checked');
  assert(siteUrl('https://owner.github.io/repo') === 'https://owner.github.io/repo/', 'the trailing slash is not added, so every generated URL would be joined wrong');
});

ok('the structured data does not pass this off as the operator', () => {
  // A crawler reading the structured data must not come away thinking the operator or the
  // council publishes this; the machine-readable copy is the one nobody looks at.
  const site = 'https://example.org/';
  const data = JSON.parse(structuredData(site));

  assert(data['@type'] === 'WebApplication', `@type is ${data['@type']}`);
  assert(data.url === site, 'the url field does not match the site');
  assert(/non oficial/i.test(String(data.disambiguatingDescription)), 'the structured data no longer says the project is unofficial');
  assert(data.isAccessibleForFree === true, 'it is free and should say so');

  // The site name in a search result comes from WebSite data on the home page. The move to
  // urbanos-lugo.github.io was made for that name (NOTAS, Pendente 5), whose plan listed this
  // block, and the item was closed on 13 October without it.
  const website = JSON.parse(websiteData(site));
  assert(website['@type'] === 'WebSite' && website.url === site && website.name === data.name, `the WebSite data reads ${JSON.stringify(website)}, not the app's name at the site's root`);
  // And both are what the build writes into the head: CI builds without SITE_URL, so no
  // built page there carries them, and these tags are the only place it can see them.
  const injected = siteHeadTags(site)
    .map((tag) => /^<script type="application\/ld\+json">(.*)<\/script>$/.exec(tag)?.[1])
    .filter((json): json is string => !!json)
    .map((json) => JSON.parse(json)['@type']);
  assert.deepStrictEqual(injected.sort(), ['WebApplication', 'WebSite'], `the head the build writes carries structured data of types ${injected.join(', ') || 'none'}`);
  assert(siteHeadTags(site).includes(`<link rel="canonical" href="${site}" />`), 'the head the build writes has no canonical link to the site');

  // robots.txt has to point at a sitemap that is actually emitted beside it.
  const robots = robotsTxt(site);
  assert(robots.includes(`Sitemap: ${site}sitemap.xml`), `robots.txt does not name the sitemap: ${robots}`);
  assert(/^User-agent: \*/m.test(robots), 'robots.txt has no user-agent line');

  // With the trailing slash: each tab is a directory on Pages, and the bare path is a
  // 301 to it -- six of the seven sitemap entries redirected.
  const map = sitemapXml(site, ['', 'linhas']);
  assert(map.includes(`<loc>${site}</loc>`), 'the sitemap is missing the site root');
  assert(map.includes(`<loc>${site}linhas/</loc>`), 'a path passed to the sitemap did not come out with its slash');
  assert(!map.includes('//linhas'), 'joining the site URL to a path doubled the slash');
  // One screen, one address: the root and /paradas/ draw the same stops screen, and Search
  // Console read two canonicals as "Duplicate, Google chose a different canonical", rightly.
  assert(canonicalUrl(site, 'paradas') === site, `the stops tab's canonical is ${canonicalUrl(site, 'paradas')}, not the root`);
  assert(canonicalUrl(site, 'linhas') === `${site}linhas/`, 'a tab that is its own screen lost its canonical');
  const full = sitemapXml(site);
  assert(!/paradas\//.test(full), 'the sitemap still lists a /paradas/, which is its language root under another name');
  // Six screens, the 24 lines and the hospital in each of three languages, so a search can return the one in the searcher's.
  const entries = (full.match(/<loc>/g) ?? []).length;
  assert(entries === 3 * (6 + LINE_PAGES.length + 1) && LINE_PAGES.length === 24, `the sitemap has ${entries} entries for ${LINE_PAGES.length} lines, expected 93 for 24`);
  for (const url of [site, `${site}es/`, `${site}en/`, `${site}en/lines/`, `${site}es/lineas/`, `${site}linhas/1.4/`, `${site}es/lineas/11-igrexa-de-boveda/`, `${site}en/lines/5ds/`, `${site}es/lineas/hula/`]) assert(full.includes(`<loc>${url}</loc>`), `the sitemap is missing ${url}`);
  // The settings answer at their address but say nothing about the buses: out of the sitemap,
  // and their page asks not to be indexed. Only theirs: a noindex on any other page drops it from search.
  assert(!/axustes|ajustes|settings/.test(full), 'the sitemap lists the settings page');
  const html = read('index.html');
  for (const lang of SITE_LANGS) {
    for (const route of SITE_PATHS) {
      const noindex = pageHtml(html, route, site, lang).includes('name="robots" content="noindex"');
      assert(noindex === (route === PATHS.settings), `the ${lang} ${route || 'root'} page ${noindex ? 'asks not to be indexed' : 'can be indexed'}`);
    }
  }
  assert(!pageHtml(html, PATHS.lines, site, 'gl', '1.4').includes('noindex'), 'a line page asks not to be indexed');
});

ok('every tab page has its own title, description and canonical', () => {
  // Six copies of index.html carried the root's title, description and canonical: one page
  // listed seven times. The build re-heads every copy, the root among them, with pageHtml on
  // the real template, which is what is run here. A dictionary of its own once gave Google
  // "Lugo city bus" for a Galician page; the root head is the Galician one.
  const html = read('index.html');
  const site = 'https://example.org/';
  assert(pageHead('', 'gl') === ROOT_HEAD, 'ROOT_HEAD is not the Galician root head');

  // "bus" is the word people search; "not official" is what they are owed, in their language.
  // 155 is where a result cuts the description, and 60 the title.
  const OPENER = { gl: /^Non oficial\./, es: /^No oficial\./, en: /^Unofficial\./ };
  const withCanonical = html.replace('<meta name="theme-color"', `<link rel="canonical" href="${site}" />\n    <meta name="theme-color"`);
  // The 24 lines' pages too, each under its line: "horario bus 1.4 lugo" and "línea 2" landed on one page for all 24.
  const pages = [...SITE_PATHS.map((route) => ({ route, line: undefined as string | undefined })), ...[...LINE_PAGES.map((l) => l.id), HULA].map((line) => ({ route: PATHS.lines, line }))];
  for (const lang of SITE_LANGS) {
    const seen = new Set<string>();
    for (const { route, line } of pages) {
      const head = pageHead(route, lang, line);
      const where = `${lang} ${line ?? (route || 'root')}`;
      assert(/\bbus\b/i.test(head.title), `"${head.title}" does not say bus`);
      assert(head.title.length <= 60, `"${head.title}" is ${head.title.length} characters; 60 is where a result cuts it`);
      assert(OPENER[lang].test(head.description), `the ${where} description does not open by saying it is not official`);
      assert(head.description.length <= 155, `the ${where} description is ${head.description.length} characters; 155 is the cut`);
      assert(!/tempo real|tiempo real|real[- ]time|en vivo|en directo|\blive\b/i.test(head.title + head.description), `the ${where} head promises live data`);
      assert(!seen.has(head.title), `two ${lang} pages share the title "${head.title}"`);
      seen.add(head.title);

      // Injected the way the build does it, on a page carrying the root canonical.
      const page = pageHtml(withCanonical, route, site, lang, line);
      assert(page.includes(`<html lang="${lang}"`), `the ${where} page does not say its language`);
      assert(page.includes(`<title>${head.title}</title>`), `the ${where} page did not get its title`);
      assert(page.includes(`<meta name="description" content="${head.description}"`), `the ${where} page did not get its description`);
      assert(page.includes(`<meta property="og:title" content="${head.title}"`), `the ${where} page did not get its og:title`);
      assert(page.includes(`>${head.title}</h1>`), `the ${where} page did not get its own <h1>`);
      assert(page.includes(`<meta property="og:locale" content="${{ gl: 'gl_ES', es: 'es_ES', en: 'en_GB' }[lang]}" />`), `the ${where} page names another locale`);
      // Its own address, except the stops tab, which is its language root's screen and says so.
      assert(page.includes(`<link rel="canonical" href="${canonicalUrl(site, route, lang, line)}" />`), `the ${where} page canonical is not ${canonicalUrl(site, route, lang, line)}`);
      assert((page.match(/rel="canonical"/g) ?? []).length === 1, `the ${where} page has more than one canonical`);
      // And the same screen in the other two, which is what lets a search show each reader theirs.
      for (const other of SITE_LANGS) assert(page.includes(`<link rel="alternate" hreflang="${other}" href="${canonicalUrl(site, route, other, line)}" />`), `the ${where} page does not name its ${other} version`);
      assert(page.includes(`<link rel="alternate" hreflang="x-default" href="${canonicalUrl(site, route, 'gl', line)}" />`), `the ${where} page has no x-default`);

      // BreadcrumbList JSON-LD on tabs (2 items) and line pages (3 items), omitted on stops root.
      const crumbRaw = breadcrumbData(site, route, lang, line);
      if (!line && (route === '' || route === PATHS.stops)) {
        assert(crumbRaw === null && !page.includes('"@type":"BreadcrumbList"'), `${where} root emitted a BreadcrumbList`);
      } else {
        assert(crumbRaw !== null, `${where} omitted BreadcrumbList`);
        const crumb = JSON.parse(crumbRaw);
        assert(crumb['@type'] === 'BreadcrumbList' && crumb.itemListElement.length === (line ? 3 : 2), `${where} breadcrumb has ${crumb.itemListElement.length} items`);
        assert(crumb.itemListElement[crumb.itemListElement.length - 1].item === canonicalUrl(site, route, lang, line), `${where} breadcrumb tail URL does not match canonical`);
        assert(page.includes(`<script type="application/ld+json">${crumbRaw}</script>`), `${where} HTML omitted BreadcrumbList JSON-LD`);
      }
    }
  }

  // A line's page is the line's own: its number and the ends the operator gives it, and its address.
  for (const line of LINE_PAGES) {
    const head = pageHead(PATHS.lines, 'es', line.id);
    assert(head.title.includes(`Línea ${line.number}`) && head.description.includes(line.name), `the ${line.id} page does not carry its number in the title and its name in the description: ${head.title} / ${head.description}`);
    assert(canonicalUrl(site, PATHS.lines, 'es', line.id) === `${site}es/lineas/${line.slug}/`, `the ${line.id} page is not its own canonical`);
  }

  // The preview image the build injects is a file that ships.
  assert(existsSync(join(root, 'public/icon-512.png')), 'public/icon-512.png is gone, so og:image points at nothing');

  // The address a tab link carries is the one the build writes, slash included.
  assert(pathFor('gl', 'linhas') === 'linhas/' && pathFor('es', 'linhas') === 'es/lineas/' && pathFor('en', 'linhas') === 'en/lines/' && pathFor('en', '') === 'en/' && pathFor('gl', '') === '', 'an address lost its trailing slash, so every shared link 301s again');
});

ok('an address names its language, and a search engine reads a bare one in Galician', () => {
  // Google rendered the Galician page with a browser that says English, the app followed the
  // browser, and the result carried an English title over a Galician description. Each
  // language now has its own address, and the address decides.
  assert.deepStrictEqual(Object.keys(LANG_PREFIX), [...LANGS], 'the languages with addresses are not the languages the app speaks');
  assert.deepStrictEqual(parsePath(''), { lang: null, tab: null }, 'the bare root names a language or a tab');
  assert.deepStrictEqual(parsePath('linhas/'), { lang: null, tab: 'lines' }, '/linhas/ is not the lines tab in the bare language');
  assert.deepStrictEqual(parsePath('es/'), { lang: 'es', tab: null }, '/es/ is not the Spanish root');
  assert.deepStrictEqual(parsePath('EN/Lines/'), { lang: 'en', tab: 'lines' }, '/en/lines/ is not the lines in English');
  assert.deepStrictEqual(parsePath('es/lineas/'), { lang: 'es', tab: 'lines' }, '/es/lineas/ is not the lines in Spanish');
  // A tab's word from another language still opens it, and the router rewrites the address.
  assert.deepStrictEqual(parsePath('en/linhas/'), { lang: 'en', tab: 'lines' }, '/en/linhas/ does not open the lines');
  assert.deepStrictEqual(parsePath('gl/linhas/'), { lang: null, tab: null }, 'Galician has no prefix, so /gl/ is not an address');
  // A line's page is its own address under the lines word, in any of them.
  assert.deepStrictEqual(parsePath('es/lineas/1.4/'), { lang: 'es', tab: 'lines', line: '1.4' }, '/es/lineas/1.4/ is not the 1.4 in Spanish');
  assert.deepStrictEqual(parsePath('linhas/11-igrexa-de-boveda/'), { lang: null, tab: 'lines', line: '11-igrexa-de-boveda' }, 'a variant of the 11 is not read from its address');
  assert.deepStrictEqual(parsePath('es/paradas/1.4/'), { lang: 'es', tab: 'stops' }, 'a segment under another tab was read as a line');
  // Every word names one tab, in every language, and none is a language prefix.
  const owner = new Map<string, string>();
  for (const [lang, words] of Object.entries(SLUGS)) {
    for (const [tab, word] of Object.entries(words)) {
      assert(!Object.values(LANG_PREFIX).includes(word as never) && /^[a-z]+$/.test(word), `${lang}'s word for ${tab}, "${word}", is a prefix or not a plain word`);
      assert((owner.get(word) ?? tab) === tab, `"${word}" names both ${owner.get(word)} and ${tab}`);
      owner.set(word, tab);
    }
  }
  const visit = { address: null, crawler: false, stored: null, browser: 'en-US' } as const;
  assert(pickLang(visit) === 'en', 'a reader with an English browser and no choice on record does not get English');
  assert(pickLang({ ...visit, crawler: true }) === 'gl', 'a crawler at a bare address is not read Galician');
  assert(pickLang({ ...visit, crawler: true, address: 'es' }) === 'es', 'a crawler at /es/ is not read Spanish');
  assert(pickLang({ ...visit, stored: 'gl', address: 'en' }) === 'en', 'a shared /en/ link opens in the language on record instead');
  assert(pickLang({ ...visit, stored: 'es' }) === 'es', 'the choice on record no longer beats the browser at a bare address');
  assert(pickLang({ ...visit, stored: 'constructor', browser: 'fr-FR' }) === 'gl', 'a stored value that is no language, or a browser in none of the three, does not fall back to Galician');
  const googlebot = 'Mozilla/5.0 (Linux; Android 6.0.1; Nexus 5X Build/MMB29P) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Mobile Safari/537.36 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)';
  assert(isCrawler(googlebot) && isCrawler('Mozilla/5.0 (compatible; bingbot/2.0; +http://www.bing.com/bingbot.htm)'), 'Googlebot or Bingbot is not taken for a crawler');
  // Search Console's live test names itself without "Googlebot", and drew a bare address in its own browser's language.
  assert(isCrawler(googlebot.replace('Googlebot/2.1; +http://www.google.com/bot.html', 'Google-InspectionTool/1.0')), 'URL Inspection\'s live test is not taken for a crawler');
  for (const agent of ['Google-Extended/1.0', 'GoogleOther', 'OAI-SearchBot/1.0', 'ChatGPT-User/1.0', 'PerplexityBot/1.0', 'ClaudeBot/1.0']) {
    assert(isCrawler(`Mozilla/5.0 (compatible; ${agent})`), `${agent} is not taken for a crawler`);
  }
  assert(!isCrawler('Mozilla/5.0 (Linux; Android 13; CUBOT KingKong 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Mobile Safari/537.36'), 'a phone whose make ends in "bot" is taken for a crawler');
});

ok('the network FAQs derive real lines and service span from the dataset', () => {
  const validIds = new Set(BUS_LINES.map((l) => l.id));
  for (const list of [linesForDestination('hula'), linesForDestination('campus'), linesForDestination('train'), linesForDestination('busStation'), sundayLines()]) {
    assert(list.length > 0, 'an FAQ destination or Sunday list came back empty');
    const ids = list.map((l) => l.id);
    assert(new Set(ids).size === ids.length && ids.every((id) => validIds.has(id)), `FAQ line list holds duplicates or unknown ids: ${ids.join(', ')}`);
    const labels = list.map(faqLineLabel);
    assert(new Set(labels).size === labels.length && labels.every(Boolean), `FAQ line labels are not unique: ${labels.join(', ')}`);
  }
  const span = serviceSpan();
  assert(/^~?\d{2}:\d{2}$/.test(span.first) && /^~?\d{2}:\d{2}$/.test(span.last) && span.first.replace('~', '') < span.last.replace('~', ''), `unexpected service span: ${JSON.stringify(span)}`);
  // The FAQ's first bus went out as 06:50, unmarked, and that time is derived: no timetable prints
  // it. A time with no ~ has to be a terminus departure the timetable does print.
  const printed = new Set<string>();
  for (const line of BUS_LINES) for (const kind of ['laborable', 'sabado', 'domingo'] as const) for (let dir = 0; dir < line.directions.length; dir++) {
    for (const run of buildRuns(line, dir, BUS_STOPS, kind)) if (run.publishedStopIndices.includes(run.from)) printed.add(formatMinutes(run.minutesByStopIndex[run.from]));
  }
  for (const time of [span.first, span.last]) assert(time.startsWith('~') || printed.has(time), `the FAQ gives ${time} as a published first or last bus, and no timetable prints it at a terminus`);
});

ok("the hospital's page gives every bus at its main entrance, both ways, and marks what is not printed", () => {
  assert(HULA_STOP.name.startsWith('HULA (Ent. Principal)') && resolveLocationQuery(HULA_PLACE), 'the hospital has lost its pole or its name');
  const ids = linesForDestination('hula').map((l) => l.id);
  for (const kind of ['laborable', 'sabado', 'domingo'] as const) for (const way of ['to', 'from'] as const) {
    const rows = hospitalTimes(way, kind);
    assert.deepStrictEqual([...new Set(rows.map((r) => r.line.id))], ids, `a line that stops at the hospital has no row (${way}, ${kind})`);
    // The 11 to Bóveda calls halfway: from Bóveda it arrives too, and towards Bóveda it leaves.
    assert(rows.filter((r) => r.line.id === '11-Igrexa de Bóveda').length === 2, `the 11 to Bóveda is missing a direction (${way})`);
    for (const { line, times } of rows) {
      assert(times.length > 0 === lineRunsOn(line, kind), `the ${line.id} has ${times.length} times on a ${kind}`);
      assert(new Set(times.map((time) => time.at)).size === times.length, `the ${line.id} gives one time twice (${way}, ${kind})`);
    }
  }
  // Against the operator's own table: every time it prints for the hospital is on the page, as printed.
  let printed = 0;
  for (const line of linesForDestination('hula')) for (const service of line.services) {
    for (const time of service.rows.filter((row) => /HULA/i.test(row.timingPoint)).flatMap((row) => row.times)) {
      for (const kind of service.days) {
        const shown = (['to', 'from'] as const).flatMap((way) => hospitalTimes(way, kind).filter((r) => r.line.id === line.id).flatMap((r) => r.times));
        assert(shown.some(({ at, published }) => published && formatMinutes(at) === time), `the operator prints ${time} at the hospital for the ${line.id} on a ${kind}, and the page does not`);
        printed++;
      }
    }
  }
  assert(printed > 100, `only ${printed} printed times at the hospital were compared`);
});

ok('every tab has a path, and the build writes a page at each', () => {
  // The tab routes exist for the back gesture; the pages the build writes and the Pages
  // fallback have to stay in step with them, or a path 404s or a working one is missing.
  const slugs = Object.values(PATHS);
  assert(slugs.length === 7, `${slugs.length} tabs have a path, expected 7: ${slugs.join(', ')}`);
  assert(new Set(slugs).size === slugs.length, `two tabs share a path: ${slugs.join(', ')}`);
  for (const lang of SITE_LANGS) assert(new Set(Object.values(SLUGS[lang])).size === slugs.length, `two ${lang} tabs share a word in the address`);
  for (const slug of slugs) {
    assert(SITE_PATHS.includes(slug), `"${slug}" is a tab route but the build writes no page for it`);
  }
  // Every line has an address of its own that leads back to it, plain ASCII, the same in every
  // language. Four lines are an "11": by the number, a link to a variant opened the plain 11.
  const lineSlugs = BUS_LINES.map((l) => lineSlug(l.id));
  assert(new Set(lineSlugs).size === BUS_LINES.length, `two lines share an address: ${lineSlugs.join(' ')}`);
  for (const line of BUS_LINES) {
    const slug = lineSlug(line.id);
    assert(/^[a-z0-9][a-z0-9.-]*$/.test(slug), `the ${line.id} address, "${slug}", is not plain ASCII`);
    assert(lineBySlug(slug)?.id === line.id, `"${slug}" does not lead back to the ${line.id}`);
  }
  assert(lineSlug('1.4') === '1.4' && lineSlug('5DS') === '5ds' && lineSlug('11-Igrexa de Bóveda') === '11-igrexa-de-boveda', 'a line address is not the one the sitemap and the shared links carry');
  assert(pathFor('es', 'linhas', '1.4') === 'es/lineas/1.4/' && pathFor('gl', 'linhas', '1.4') === 'linhas/1.4/', 'a line page lost its tab word or its slash');
  assert(lineBySlug('99.9') === undefined, 'an address naming no line opened one');
  assert(lineBySlug(HULA) === undefined, "a line has taken the hospital page's address");

  // Without 404.html a mistyped link lands on GitHub's own page; without a page per tab every
  // path in sitemap.xml answers 404 and link previews are skipped. Asked of what the build
  // wrote, so the first of CI's two runs, before the build, has nothing to read.
  if (!existsSync(join(root, 'dist', 'index.html'))) return;
  assert(existsSync(join(root, 'dist', '404.html')), 'the build wrote no 404.html, so tab paths break on GitHub Pages');
  for (const lang of SITE_LANGS) {
    for (const route of SITE_PATHS) {
      const page = join(root, 'dist', pathFor(lang, route), 'index.html');
      const title = `<title>${pageHead(route, lang).title}</title>`;
      assert(existsSync(page) && readFileSync(page, 'utf8').includes(title), `/${pathFor(lang, route)} was not built under its own title, so the sitemap lists a 404 or a copy of the root`);
    }
    for (const line of [...LINE_PAGES, { id: HULA, slug: HULA }]) {
      const dir = pathFor(lang, PATHS.lines, line.slug);
      const page = join(root, 'dist', dir, 'index.html');
      const title = `<title>${pageHead(PATHS.lines, lang, line.id).title}</title>`;
      assert(existsSync(page) && readFileSync(page, 'utf8').includes(title), `/${dir} was not built under its line's title`);
    }
  }
});

ok("a notice in the operator’s navigation bar is still a notice", () => {
  // buslugo.com publishes incidents as a bell in its navigation with a msg_list dropdown; this
  // is the real markup from a day it carried a notice while the app said all was normal.
  // A notice we cannot parse is a missing warning; silence reported as normal is a wrong one.
  const navMarkup = `
    <li role="presentation" class="dropdown">
      <a href="javascript:;" class="dropdown-toggle info-number" data-toggle="dropdown">
        <i class="fa fa-bell-o"></i><span class="badge bg-red">1</span>
      </a>
      <ul class="dropdown-menu list-unstyled msg_list">
        <li id="menu-item-913" class="menu-item menu-item-type-custom">
          <a href="#"><i class="fa fa-exclamation-triangle"></i> Retenciones en zona Estación Tren</a>
        </li>
      </ul>
    </li>`;

  const found = extractAlertsFromHtml(navMarkup);
  assert(found.length === 1, `the bell dropdown yielded ${found.length} notices, expected 1`);
  assert(/Retenciones/.test(found[0].title), `the notice came back as "${found[0].title}" rather than what the page said`);
  assert(found[0].severity === 'warning', 'traffic being held up is a warning, not a note');

  // A page with no notices at all must stay empty rather than inventing one.
  assert(extractAlertsFromHtml('<html><body><p>Nada que declarar</p></body></html>').length === 0, 'a page with no notice list produced a notice anyway');
  // Nor is the bell's own "nothing to report" item: on 19 September 2026 it was shown as
  // a notice, counted on the badge and reported as an active incident.
  const quietMarkup = navMarkup.replace('<i class="fa fa-exclamation-triangle"></i> Retenciones en zona Estación Tren', 'No existen avisos en este momento');
  assert(extractAlertsFromHtml(quietMarkup).length === 0, 'the "no notices" item in the bell dropdown was reported as a notice');
});

ok('a notice the operator writes out line by line comes out line by line', () => {
  // San Froilán 2026: the bell said only "Cambios en las líneas por San Froilán", and the
  // changes (four lines past 03:00, stops moved on three) were on the home page it links to,
  // one heading per line. The operator's editor also splits words across tags, and a space
  // per tag printed "recorrido h abitual". A page of the same shape:
  const page = `<html><body><ul class="dropdown-menu list-unstyled msg_list"><li><a href="https://buslugo.com/"><i class="fa fa-warning"></i> Cambios en las líneas por las fiestas</a></li></ul>
    <div><h3></h3></div><div><h1><strong>INFORMACIÓN ESPECIAL</strong></h1><h3><strong>Refuerzo los días 3, 4 y 5</strong></h3><p>&nbsp;</p>
    <h2><strong>Línea 1.2 : Campus &#8211; HULA</strong></h2><p><span>Prolongación hasta las 03:07, siguiendo su recorrido h</span><span>abitual.</span></p>
    <h2><strong>Línea 13 : Rda. Muralla 56 &#8211; Gándaras</strong></h2><p>Hasta las 03:00</p><p>Los días 5 y 12 termina a la 1:00</p>
    <h2></h2><h2><strong>Resto de líneas</strong></h2><p><strong>Corte desde la Muralla</strong>: desvío por rúa Santiago.</p><p>Calle A, 14<br />Calle B (esquina)</p><p>&nbsp;</p>
    <p><a href="/lineas"><button type="button">Consulta de líneas</button></a></p><p>¿Has encontrado algún dato erróneo?</p></div><footer><p>©2026</p></footer></body></html>`;

  const found = extractAlertsFromHtml(page);
  assert.strictEqual(found.length, 1, `the bell and its page came out as ${found.length} notices; they are one`);
  const [notice] = found;
  assert.strictEqual(notice.title, 'Cambios en las líneas por las fiestas');
  assert.strictEqual(notice.link, 'https://buslugo.com/', 'the bell item no longer points at the page its detail is on');
  assert.strictEqual(notice.description, 'Refuerzo los días 3, 4 y 5', 'the days under the title were not read as what the notice says');
  assert.strictEqual(notice.severity, 'warning', 'a notice of closures and diversions read as a note');
  // The street number after the colon is the route, not a line; the site's buttons, what follows them and the footer are not the notice.
  assert.deepStrictEqual(
    notice.sections?.map((s) => [s.heading, s.lines, s.paragraphs]),
    [
      ['Línea 1.2 : Campus – HULA', ['1.2'], ['Prolongación hasta las 03:07, siguiendo su recorrido habitual.']],
      ['Línea 13 : Rda. Muralla 56 – Gándaras', ['13'], ['Hasta las 03:00', 'Los días 5 y 12 termina a la 1:00']],
      ['Resto de líneas', [], ['Corte desde la Muralla: desvío por rúa Santiago.', 'Calle A, 14', 'Calle B (esquina)']],
    ],
  );

  // A page whose headings name no line is the page's own text, not a notice.
  assert.strictEqual(extractAlertsFromHtml(page.replace(/Línea (1\.2|13) :/g, 'Tramo :'))[0].sections, undefined, 'ordinary headings were read as a notice');
  // A bell item pointing anywhere but the operator's own site is not a link we put in our page, and its detail is a notice of its own.
  const elsewhere = extractAlertsFromHtml(page.replace('https://buslugo.com/', 'https://example.org/'));
  assert.strictEqual(elsewhere[0].link, undefined, 'a scraped link to another site became a link in the app');
  assert.deepStrictEqual(elsewhere.map((a) => [a.title, (a.sections ?? []).length]), [['Cambios en las líneas por las fiestas', 0], ['INFORMACIÓN ESPECIAL', 3]]);
});

ok("the city's news is read for closures, diversions and the city's buses, and for nothing else", () => {
  // Sixty days of three council feeds were audited, then six months of all its news: what a
  // passenger could use went out under six tags, so its whole list is read, for a headline
  // announcing a closure or diversion or a sentence saying the city's buses change, and a week.
  const recent = new Date(Date.now() - 3 * 24 * 60 * 60 * 1000);
  const lastMonth = new Date(Date.now() - 20 * 24 * 60 * 60 * 1000);
  const ancient = new Date(Date.now() - 200 * 24 * 60 * 60 * 1000);
  const feed = (items: string) => `<div class="view-content">${items}</div>`;
  const item = (title: string, when: Date, description = 'corpo da nova') => councilRow(title, when, '/es/noticias/x', description);

  const wanted = extractConcelloNotices(feed(item('El Ayuntamiento informa de los cortes de tráfico para este sábado con motivo de la carrera', recent)));
  assert(wanted.length === 1, `a headline announcing closures yielded ${wanted.length} notices, expected 1`);
  assert(wanted[0].source === 'concello', 'a city notice has to say it came from the city');

  // Free festival buses were the one operational item the bus tag carried in a year; that tag
  // is not read and a traffic headline has to announce a change to the street.
  const festival = extractConcelloNotices(feed(item('AUTOBUSES GRATUÍTOS PARA O ARDE LUCUS', recent)));
  assert(festival.length === 0, `a headline with no closure in it yielded ${festival.length} notices`);

  // Matching the body as well as the headline let two of these through when it was first
  // written: a police communiqué and a speech, both of which mention the streets.
  const aside = extractConcelloNotices(feed(item('Comunicado de prensa da Policía Local', recent, 'houbo cortes de tráfico e obras na rúa')));
  assert(aside.length === 0, `a headline that is not about getting around yielded ${aside.length} notices`);

  // A road-safety agreement with the traffic authority reached the screen because "tráfico"
  // was in the vocabulary; only an event word means something changed for getting around.
  const institution = extractConcelloNotices(feed(item('El Ayuntamiento y la Jefatura Provincial de Tráfico de Lugo firmarán un acuerdo para impulsar los cursos de educación vial', recent)));
  assert(institution.length === 0, `an agreement about road-safety courses yielded ${institution.length} notices`);

  // "Apertura" was in the vocabulary for a demand that a street be reopened: a position, not
  // a change on the street.
  const reopening = extractConcelloNotices(feed(item('El Ayuntamiento exige a Adif la apertura inmediata al tráfico de la calle Conde Fontao', recent)));
  assert(reopening.length === 0, `a demand about a street yielded ${reopening.length} notices`);

  // A water main's repair, under «Water», sent nine lines round another way: the headline says nothing of it.
  const lead = 'La intervención principal tendrá lugar el miércoles. Los trabajos también implicarán cambios en la circulación y en el recorrido de los autobuses urbanos, con dos paradas provisionales.';
  const detour = extractConcelloNotices(feed(item('El Ayuntamiento ejecutará la próxima semana la reparación de la fuga de agua en la avenida da Coruña', recent, `<p>${lead}</p>`)));
  assert(detour.length === 1 && detour[0].description.startsWith('Los trabajos también implicarán'), `the buses' detour: ${JSON.stringify(detour.map((n) => n.description))}`);
  assert(detour[0].date.slice(0, 10) === recent.toISOString().slice(0, 10) && detour[0].link === 'https://concellodelugo.gal/es/noticias/x', `its day and link: ${detour[0].date}, ${detour[0].link}`);
  // And what only looks like it, all of it published in those six months.
  for (const [title, lead] of [
    ['ACTUACIÓN PREVIA AL CORTE DE AGUA EN LA AVENIDA DA CORUÑA', ''],
    ['El Ayuntamiento pone en marcha un plan de renovación de marquesinas de autobuses', 'El objetivo es mejorar las condiciones en las que la ciudadanía espera por el autobús urbano.'],
    ['El Ayuntamiento trabaja en un acuerdo de mejoras para modernizar el transporte urbano', 'Las medidas incluyen una app con información en tiempo real y el pago con tarjeta.'],
    ['El Ayuntamiento avanza en la reordenación del tráfico y de la movilidad en el entorno de Ramón Ferreiro', 'La actuación forma parte de la planificación municipal.'],
    ['El Caudal Fest cierra con cerca de 40.000 asistentes', 'Sin incidencias destacables.'],
  ]) assert(extractConcelloNotices(feed(item(title, recent, lead))).length === 0, `"${title}" is read as a change to the streets or the buses`);

  // A closure is news for about a week. The race closures published on a Thursday were
  // still on screen the Tuesday after the race, with fifty-odd days left to run.
  const week = (days: number) => noticeOver({ ...wanted[0], date: new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString() }, new Date());
  assert(!week(6) && week(8), 'a copy of the notices keeps the council’s news for more than a week, or less');
  const stale = extractConcelloNotices(feed(item('Cortes de tráfico por la carrera del sábado', lastMonth)));
  assert(stale.length === 0, 'a closure from three weeks ago is history, not news');
  const older = extractConcelloNotices(feed(item('Cortes de tráfico por la carrera del sábado', ancient)));
  assert(older.length === 0, 'a press release from months ago is history, not news');

  // The body arrives entity-encoded, so stripping tags does nothing and the reader saw
  // `&lt;div class=...&gt;` in a line that pushed the card off the screen.
  const encoded = extractConcelloNotices(feed(item('Corte de tráfico na rúa Nova', recent, '&lt;div class=&quot;field&quot;&gt;&lt;p&gt;A rúa estará cortada&lt;/p&gt;&lt;/div&gt;')));
  assert(encoded.length === 1, 'the encoded item did not come through at all');
  assert(!/[<>]|&[a-z]+;/i.test(encoded[0].description), `markup survived into the description: "${encoded[0].description}"`);
  assert(encoded[0].description === 'A rúa estará cortada', `expected the prose alone, got "${encoded[0].description}"`);
});

ok('the Bolaño notice still describes the lines it names', () => {
  // The one hand-written notice with a checkable claim: that four lines have their head at
  // Bolaño Ribadeneira. Reroute any of them and the notice becomes a lie nothing else notices.
  for (const id of ['7', '8', '9', '12']) {
    const line = BUS_LINES.find((l) => l.id === id);
    assert(line, `line ${id} is named in the Bolaño notice but is not in the data`);
    assert(/^Bolaño Ribadeneira/.test(line!.name), `the notice says line ${id} starts at Bolaño Ribadeneira; the operator calls it "${line!.name}"`);
  }
  assert(BUS_STOPS.some((s) => s.name === 'Bolaño Ribadeneira 1'), 'the stop the notice names is gone from the dataset');
});

ok('a bus whose time has passed stays on the board, marked', () => {
  // Measured against the operator's tracker: a bus five minutes late dropped off after sixty
  // seconds and the board advertised the next one, ninety minutes out, while it was three
  // minutes away. A fixed weekday morning, because the weekly job runs before the first bus.
  const probe = new Date(2026, 7, 19, 9, 0, 0); // a Wednesday, as the rest of this suite uses

  const subject = BUS_STOPS.map((s) => ({ stop: s, board: getArrivalsForStop(s.id, probe).arrivals }))
    .find((s) => s.board.length > 0);
  assert(subject, 'no stop anywhere has a departure at nine on a weekday');
  const stop = subject!.stop;

  const [first] = subject!.board;
  const [hh, mm] = first.etaTime.split(':').map(Number);
  // At the minute on its own row it is "now", not late: an interpolated time on the half
  // minute, printed as the next whole minute and judged from the half, was a minute
  // overdue at the very minute its row announced.
  const onTheMinute = new Date(probe);
  onTheMinute.setHours(hh, mm, 0, 0);
  const due = getArrivalsForStop(stop.id, onTheMinute).arrivals.find((a) => a.etaTime === first.etaTime);
  assert(due, `the ${first.lineNumber} due at ${first.etaTime} is not on the board at ${first.etaTime}`);
  assert(due!.overdueMinutes === undefined && due!.etaMinutes === 0, `at its own minute the row says eta ${due!.etaMinutes}, overdue ${due!.overdueMinutes}`);
  const fourLate = new Date(probe);
  fourLate.setHours(hh, mm + 4, 0, 0);

  const after = getArrivalsForStop(stop.id, fourLate).arrivals;
  const kept = after.find((a) => a.etaTime === first.etaTime);
  assert(kept, `the ${first.lineNumber} due at ${first.etaTime} was dropped four minutes later`);
  assert(kept!.overdueMinutes === 4, `it is on the board but says overdueMinutes ${kept!.overdueMinutes}, expected 4`);

  // And it is not still being called "arriving": that is the most confident label on the
  // screen and this is the least certain row on it.
  assert(kept!.etaMinutes === 0, 'an overdue departure should sit at zero minutes');

  // Past the window it does go, rather than lingering all day.
  const wayLate = new Date(probe);
  wayLate.setHours(hh, mm + 20, 0, 0);
  const gone = getArrivalsForStop(stop.id, wayLate).arrivals.find((a) => a.etaTime === first.etaTime);
  assert(!gone, `the ${first.lineNumber} due at ${first.etaTime} was still listed twenty minutes on`);
});

ok('a line that does not run today is next offered on a day it does run', () => {
  // The planner's weekend pass found it: asked on a Saturday, a weekday-only line was offered
  // at "tomorrow 07:19", a Sunday, when it does not run either.
  const weekdayOnly = BUS_LINES.find((l) => l.services.every((p) => p.days.length === 1 && p.days[0] === 'laborable'));
  assert(weekdayOnly, 'no weekday-only line to ask about');
  const line = weekdayOnly!;
  const direction = line.directions[0];
  const answer = getNextLineDeparture('gl', line, direction.id, direction.stops[0], 7 * 60 + 20, new Date(2026, 7, 22, 7, 20, 0));
  assert(!answer.isServiceActive, `the ${line.id} on a Saturday is marked active`);
  const daysAhead = Math.floor(answer.departureMinutes / (24 * 60));
  assert(daysAhead === 2, `the ${line.id} asked on a Saturday is offered ${daysAhead} day(s) ahead, expected 2 (Monday)`);
  // And on a Friday evening, after its last run, the next one is Monday's: three days ahead.
  // This asked for ">= 1" and so accepted Saturday, which is what the engine answered.
  const late = getNextLineDeparture('gl', line, direction.id, direction.stops[0], 23 * 60, new Date(2026, 7, 21, 23, 0, 0));
  assert(Math.floor(late.departureMinutes / (24 * 60)) === 3 && late.daysAhead === 3, `the ${line.id} on a Friday night is offered ${Math.floor(late.departureMinutes / (24 * 60))} day(s) ahead, expected 3 (Monday)`);
});

ok('a public holiday runs the Sunday timetable, and the file that says which days expires loudly', () => {
  // "Domingos e festivos" is what the operator prints, and to this app a holiday Monday was
  // a Monday: the weekday grid, labelled HORARIO OFICIAL, for buses running the Sunday one.
  const monday12Oct = new Date(2026, 9, 12, 10, 0);
  assert(monday12Oct.getDay() === 1, 'the probe date is not a Monday');
  assert(dayKind(monday12Oct) === 'domingo', `12 October 2026 reads as ${dayKind(monday12Oct)}, not as a Sunday`);
  assert(dayKind(new Date(2026, 9, 13, 10, 0)) === 'laborable', 'the day after the holiday is not a weekday again');
  assert(isHoliday(new Date(2026, 1, 17)), 'Martes de Entroido, a local holiday, is not a holiday');
  assert(!isHoliday(new Date(2026, 4, 17)), '17 May 2026 is a Sunday the decree did not substitute, and must not be listed twice over');

  const weekdayOnly = BUS_LINES.find((l) => l.services.every((p) => p.days.length === 1 && p.days[0] === 'laborable'))!;
  const sundays = BUS_LINES.find((l) => l.services.some((p) => p.days.includes('domingo')))!;
  assert(!lineRunsOn(weekdayOnly, dayKind(monday12Oct)), `the ${weekdayOnly.id} runs on a holiday Monday`);
  assert(lineRunsOn(sundays, dayKind(monday12Oct)), `the ${sundays.id}, which runs on Sundays, does not run on a holiday Monday`);
  // The next-day fallback looks past the holiday: asked on the Sunday before, a weekday-only
  // line is next offered on the Tuesday.
  const dir = weekdayOnly.directions[0];
  const next = getNextLineDeparture('gl', weekdayOnly, dir.id, dir.stops[0], 10 * 60, new Date(2026, 9, 11, 10, 0));
  assert(Math.floor(next.departureMinutes / (24 * 60)) === 2, `asked on the Sunday before a holiday Monday, the ${weekdayOnly.id} is offered ${Math.floor(next.departureMinutes / (24 * 60))} day(s) ahead, expected 2`);
  assert(/festivo|holiday/i.test(getNextLineDeparture('gl', weekdayOnly, dir.id, dir.stops[0], 10 * 60, monday12Oct).serviceNotice ?? ''), 'the notice on a holiday does not say it is one');

  // The file itself: every day well-formed and inside its year, in order, no repeats, each
  // year with a DOG source; and the current year has to be there, or a holiday this year is
  // a weekday again without anyone noticing. Failing on 1 January is the point.
  for (const [year, entry] of Object.entries(festivos)) {
    assert(entry.source.length > 0 && entry.source.every((s) => /DOG/.test(s)), `${year} has no DOG source`);
    let last = '';
    for (const day of entry.days) {
      assert(/^\d{4}-\d{2}-\d{2}$/.test(day) && day.startsWith(year + '-'), `${day} is not a date inside ${year}`);
      assert(!Number.isNaN(Date.parse(day)), `${day} is not a real date`);
      assert(day > last, `${day} is out of order or repeated`);
      last = day;
    }
    assert(entry.days.length >= 12 && entry.days.length <= 16, `${year} lists ${entry.days.length} holidays; Galicia plus two local ones is 14`);
    // The Xunta's decree is out by July and Lugo's two days only in late October, so a year
    // entered early, from the decree alone, would pass the count and miss San Froilán.
    assert(entry.source.some((s) => /local/i.test(s) && /Lugo/.test(s)), `${year} has no source for Lugo's two local holidays, the DOG resolution each autumn`);
  }
  const thisYear = String(new Date().getFullYear());
  assert(HOLIDAY_YEARS.includes(thisYear), `src/data/festivos.json has no entry for ${thisYear}: add the year's holidays from the DOG (see the 2026 entry for the sources)`);
  // And the weekly job's warning ahead of that: quiet through October, due from November
  // until next year is in, and quiet again once it is.
  assert(holidaysDue(['2026'], new Date(2026, 9, 31)) === null, 'the holiday reminder fires before November');
  assert(holidaysDue(['2026'], new Date(2026, 10, 1))?.includes('2027'), 'the holiday reminder is quiet on 1 November with next year missing');
  assert(holidaysDue(['2026'], new Date(2026, 11, 31))?.includes('2027'), 'the holiday reminder is quiet on 31 December with next year missing');
  assert(holidaysDue(['2026', '2027'], new Date(2026, 10, 1)) === null, 'the holiday reminder fires with next year already in');
  assert(holidaysDue(['2027'], new Date(2027, 0, 5)) === null, 'the holiday reminder fires in January, which the suite already covers');
});

ok('the weekly re-read fails on a certificate nobody accepts, and lets weather pass', () => {
  // The pole pages served a certificate that had expired in May 2025, and on 16 November 2026
  // the weekly job said "nothing claimed" and stayed green while every QR showed estimates.
  for (const reason of ['CERT_HAS_EXPIRED', 'CERT_NOT_YET_VALID', 'DEPTH_ZERO_SELF_SIGNED_CERT', 'SELF_SIGNED_CERT_IN_CHAIN', 'UNABLE_TO_VERIFY_LEAF_SIGNATURE', 'ERR_TLS_CERT_ALTNAME_INVALID']) {
    assert(refusedToEveryone(reason), `${reason} reads as weather, and the weekly job stays green`);
  }
  // A timeout was the reason on 9 November; a 403 to a cloud runner recurs every week.
  for (const reason of ['UND_ERR_CONNECT_TIMEOUT', 'TimeoutError', 'ECONNRESET', 'ECONNREFUSED', 'ENOTFOUND', 'HTTP 403', 'HTTP 503']) {
    assert(!refusedToEveryone(reason), `${reason} fails the weekly job, which a passing outage should not`);
  }
});

ok('the board at another time reads the day whose timetable was asked for, a holiday being a Sunday', () => {
  // The board's other time was always today's: asked on a Friday night about 07:30, it gave the
  // weekday times for a Saturday morning, and there was no other day to ask about.
  const friday = new Date(2026, 9, 30, 22, 0);
  assert(daysUntilKind(friday, 'laborable') === 0, 'a Friday does not run its own weekday timetable');
  assert(daysUntilKind(friday, 'sabado') === 1, `asked on a Friday, Saturday is ${daysUntilKind(friday, 'sabado')} days off, not 1`);
  assert(daysUntilKind(friday, 'domingo') === 2, `asked on a Friday, Sunday is ${daysUntilKind(friday, 'domingo')} days off, not 2`);
  // Sunday 11 October: the Monday is a holiday, so the next weekday timetable is Tuesday's.
  assert(daysUntilKind(new Date(2026, 9, 11, 22, 0), 'laborable') === 2, 'the weekday after a Sunday is the holiday Monday');
  // Friday 14 August: Saturday 15 is a holiday, which runs Sunday's, and the next Saturday's is the 22nd.
  const eve = new Date(2026, 7, 14, 22, 0);
  assert(daysUntilKind(eve, 'domingo') === 1, 'a holiday Saturday does not run the Sunday timetable');
  // Christmas 2027 and New Year's Day 2028 are both Saturdays: from the 19th the next one is twenty days off, once the holidays of 2028 are in.
  if ((HOLIDAY_YEARS as readonly string[]).includes('2028')) assert(daysUntilKind(new Date(2027, 11, 19, 12, 0), 'sabado') === 20, 'the next Saturday timetable was looked for no further than two weeks');
  assert(daysUntilKind(eve, 'sabado') === 8, `the next Saturday timetable after a holiday Saturday is ${daysUntilKind(eve, 'sabado')} days off, not 8`);
});

ok('the structural notices are reviewed every five weeks, and each has its words in the three languages', () => {
  // Reviewed on 27 August, by 13 October two of the three were wrong: the intermodal works
  // had been handed over on 9 September, and the "50% and Xente Nova" one was the social fare
  // plus a Xunta card that covers interurban buses only. The Monday job now asks after 35 days.
  assert(noticesReviewDue('2026-10-13', new Date('2026-11-17T12:00:00Z')) === null, 'the notices reminder fires on day 35');
  assert(noticesReviewDue('2026-10-13', new Date('2026-11-18T12:00:00Z'))?.includes('36 days'), 'the notices reminder is quiet on day 36');
  // The texts are matched to NOTICE_META by position: a notice taken out of one list and not
  // the other shows another notice's words under its lines.
  for (const lang of LANGS) {
    const texts = translations(lang).faresContent.notices.length;
    assert(texts === NOTICE_META.length, `${lang} has ${texts} structural notice texts for ${NOTICE_META.length} notices`);
  }
});

ok('a line\u2019s trip time comes from the timetable, not from a road model', () => {
  // The card summed `legSeconds` (free-flow driving) under a heading a reader took for the
  // journey: a bus that stops 39 times cannot beat a car that never stops.
  for (const line of BUS_LINES) {
    for (const [i, direction] of line.directions.entries()) {
      const { minutes: scheduled, published } = scheduledDuration(line, i, BUS_STOPS) ?? {};
      // Printed at both ends, it is the timetable's: the 11 is given 25 minutes to Pías, a car 27.
      if (published) continue;
      // So it is here, under another name: the "Nadela" of 10:00 is the end of the line, 15 minutes after 09:45. A car takes 17.
      if (line.id === '11-Santa Comba' && i === 0) {
        assert(scheduled === 15, `the 11 to Santa Comba takes ${scheduled} min, and the timetable gives it 15`);
        continue;
      }
      assert(scheduled !== undefined, `${line.id} direction ${i} has a timetable this app cannot build a run from`);
      const freeFlow = direction.legSeconds.reduce((a, b) => a + b, 0) / 60;
      assert(
        scheduled! > freeFlow,
        `${line.id}/${i}: the trip time (${scheduled} min) is not longer than free-flow ` +
          `driving (${freeFlow.toFixed(0)} min), so it is a road model rather than the timetable`,
      );
    }
  }
});

ok('the operator’s own stop page is read by class, not by position', () => {
  // Real markup from the operator's stop page, decorative <svg> paths collapsed. An <svg> sits
  // between the classed div and its <p>, the line arrives as "L4.2" and the time as "20 min".
  const block = (line: string, itinerary: string, time: string) => `
    <div class="sae-content-info">
      <div class="sae-content-info-line"> <svg/> <p>${line}</p> </div>
      <div class="sae-content-info-itinerary"> <svg/> <p>${itinerary}</p> </div>
      <div class="sae-content-info-time"> <svg/> <p>${time}</p> </div>
    </div>`;

  const page =
    block('L4.2', 'R. MURALLA-HULA (POR GANDARAS)', '20 min') +
    block('L1.2', 'CAMPUS-FINGOI-O CEAO-HULA', '31 min') +
    block('5DS', 'AVENIDA AMERICAS-MAGOI-FONTIÑAS-HULA', '50 min');

  const read = parseOperatorTimes(page);
  assert(read.length === 3, `expected 3 departures, got ${read.length}`);
  assert(read[0].line === '4.2', `the L prefix survived: "${read[0].line}"`);
  assert(read[0].towards === 'R. MURALLA-HULA (POR GANDARAS)', `itinerary: "${read[0].towards}"`);
  assert(read[0].minutes === 20, `minutes: ${read[0].minutes}`);

  // 5DS is a line number that is not a number, and the L-stripping must not touch it.
  assert(read[2].line === '5DS', `a lettered line was mangled: "${read[2].line}"`);

  // A page with no departures is not an error and not an empty guess: it is no departures.
  assert(parseOperatorTimes('<html><body>Sen saídas</body></html>').length === 0,
    'a page with no blocks produced departures out of nothing');

  // Malformed markup must not hang: the scan was 1.6 s for a megabyte of unclosed blocks,
  // which is why readCapped exists; a quarter of the ceiling stays well inside a second.
  const started = Date.now();
  parseOperatorTimes('<div class="sae-content-info">'.repeat(4000));
  const spent = Date.now() - started;
  assert(spent < 1000, `unclosed blocks took ${spent} ms, which is heading for a stall`);
});

/**
 * Every `${...}` inside a template literal whose own text carries a tag, nested templates
 * included, with where it sits. Strings and comments are stepped over, so a backtick or a
 * brace inside one does not open anything.
 */
function markupInterpolations(code: string): { expr: string; at: number }[] {
  const found: { expr: string; at: number }[] = [];
  const skipQuoted = (k: number) => {
    const quote = code[k];
    for (k++; k < code.length && code[k] !== quote; k++) if (code[k] === '\\') k++;
    return k;
  };
  const skipComment = (k: number) => (code[k + 1] === '/' ? code.indexOf('\n', k) : code.indexOf('*/', k) + 1);
  const readExpression = (k: number): number => {
    for (let depth = 0; k < code.length; k++) {
      const c = code[k];
      if (c === '`') k = readTemplate(k);
      else if (c === "'" || c === '"') k = skipQuoted(k);
      else if (c === '{') depth++;
      else if (c === '}' && depth-- === 0) return k;
    }
    return k;
  };
  const readTemplate = (k: number): number => {
    let text = '';
    const inside: { expr: string; at: number }[] = [];
    for (k++; k < code.length; k++) {
      if (code[k] === '\\') k++;
      else if (code[k] === '`') break;
      else if (code[k] === '$' && code[k + 1] === '{') {
        const end = readExpression(k + 2);
        inside.push({ expr: code.slice(k + 2, end).trim(), at: k });
        k = end;
      } else text += code[k];
    }
    if (/</.test(text)) found.push(...inside);
    return k;
  };
  for (let k = 0; k < code.length; k++) {
    const c = code[k];
    if (c === '/' && (code[k + 1] === '/' || code[k + 1] === '*')) k = skipComment(k);
    else if (c === "'" || c === '"') k = skipQuoted(k);
    else if (c === '`') k = readTemplate(k);
    if (k < 0) break;
  }
  return found;
}

ok('a name bound for a map label arrives as text, whatever it contains', () => {
  // a map popup or hover label takes HTML, not text: a name with a tag in it puts a real element in the DOM. Two
  // maps once carried scraped names straight into innerHTML. Every value the map's labels,
  // popups and pins carry from the dataset goes through escapeHtml, so that is what is asked:
  // nothing in its output can open a tag or leave an attribute, and nothing is lost.
  const hostile = ['<img src=x onerror=alert(1)>', '"><script>alert(1)</script>', "' onmouseover='alert(1)", 'Rúa & Praza <b>', '&lt;already&gt;', 'Avda. Américas 14'];
  const decode = (s: string) => s.replace(/&(lt|gt|quot|#39|amp);/g, (_, e: string) => ({ lt: '<', gt: '>', quot: '"', '#39': "'", amp: '&' })[e]!);
  for (const value of hostile) {
    const out = escapeHtml(value);
    assert(!/[<>"']/.test(out), `escapeHtml left markup in ${JSON.stringify(out)}`);
    assert(!/&(?!(lt|gt|quot|#39|amp);)/.test(out), `escapeHtml left a bare & in ${JSON.stringify(out)}`);
    assert(decode(out) === value, `escapeHtml lost something: ${JSON.stringify(value)} came back ${JSON.stringify(decode(out))}`);
    // The line badge takes a colour into an attribute and a number into the element; its
    // classes are LineBadge's own, written by the code.
    const badge = badgeHtml(value, value);
    assert(/^<span class="[\w .-]*" style="[^"<>]*">[^<>]*<\/span>$/.test(badge), `a hostile line colour or number broke out of the badge: ${badge}`);
  }
  assert(escapeHtml(null) === '' && escapeHtml(undefined) === '', 'a missing value is printed as text');
});

ok('a hidden HTML comment does not come out as visible text', () => {
  // `replace(/<[^>]+>/g, '')` lived in five files, and a comment ends at its first `>`, so
  // everything a page author hid was read out as text. Reproduced before believed.
  assert.strictEqual(plainText('<!-- <p>x</p> --> visible'), 'visible');
  assert.strictEqual(plainText('<script>alert(1)</script>keep'), 'keep');
  assert.strictEqual(plainText('<style>a{}</style>keep'), 'keep');

  // An attribute may carry a quoted `>`, and the whole tag still goes.
  assert.strictEqual(plainText('<img src=x onerror="a>b">text'), 'text');

  // The replacement is a parameter because two callers want the words joined and the
  // rest want them spaced; both must still collapse and trim.
  assert.strictEqual(plainText('<b>a</b> <i>b</i>'), 'a b');
  assert.strictEqual(plainText('<b>a</b><i>b</i>', ''), 'ab');

  // And nothing that is already text is touched.
  assert.strictEqual(plainText('Rda. Muralla 56 (Sindicatos)'), 'Rda. Muralla 56 (Sindicatos)');
});

ok('hostile markup at the read cap parses in milliseconds, not minutes', () => {
  // Four lazy patterns were left when the other scans went linear: the bell's <ul>, a feed
  // field, the <script>/<style> pre-pass, and the operator's blocks, kept quadratic on a
  // reckoning of one stop every 20 s while a server reads 271. Measured at the 512 KB
  // readCapped allows: 49.7 s, 11.3 s, 7.4 s and half a second of a server doing nothing
  // else.
  //
  // Not a fixed limit on one run: that took 223 ms once on a CI runner for work that takes 4
  // here, and the operator's old scan stays under half a second at the cap. A fourfold input
  // costs a linear scan four times as long and a quadratic one sixteen, on any machine, so
  // each shape runs at a quarter of its size and at its size, the fastest of three runs
  // each: a collector's pause lands in one run, the scan in all of them. The 50 ms floor is
  // for ratios of fractions of a millisecond; the old scans take 0.4 to 0.7 s at these sizes.
  const cases: [string, number, (kb: number) => string, (html: string) => unknown][] = [
    ['a <ul whose tag never ends', 64, (kb) => '<ul '.repeat((kb * 1024) / 4), extractAlertsFromHtml],
    // The pattern that was left in the bell took 20 s of it at the cap, and the days of a notice, in the reader's page, two of 64 KB.
    ['a <ul whose class never closes', 64, (kb) => `<ul class="${'msg_list'.repeat((kb * 1024) / 8)}>`, extractAlertsFromHtml],
    ['a bell of days that are none', 64, (kb) => `los dias 0 de mayo${',os dias 0 de mayo'.repeat((kb * 1024) / 18)}`, (said) => noticeOver({ ...SAN_FROILAN, description: said }, new Date(2026, 9, 7))],
    ['a list of unclosed rows', MAX_BODY_BYTES / 1024, (kb) => '<div class="views-row texto-titular"><a href="'.repeat((kb * 1024) / 46), extractConcelloNotices],
    ['a row of unclosed headings', MAX_BODY_BYTES / 1024, (kb) => `<div class="views-row ${'texto-titular"><a href="'.repeat((kb * 1024) / 24)}`, extractConcelloNotices],
    ['unclosed <script openings', 128, (kb) => '<script '.repeat((kb * 1024) / 8), plainText],
    ['unclosed departure blocks', MAX_BODY_BYTES / 1024, (kb) => '<div class="sae-content-info">'.repeat((kb * 1024) / 30), parseOperatorTimes],
    // The walker that reads a notice off the home page, linear from the start; this keeps it so.
    ['a notice with a page of paragraphs', MAX_BODY_BYTES / 1024, (kb) => `<h1>x</h1><h2>Línea 1 : y</h2>${'<p>z</p>'.repeat((kb * 1024) / 8)}`, extractAlertsFromHtml],
    ['an article of unclosed headings', MAX_BODY_BYTES / 1024, (kb) => `<article>aviso de desvío na parada ${'<h2>'.repeat((kb * 1024) / 4)}</article>`, extractAlertsFromHtml],
    ['a notice of unclosed paragraphs', MAX_BODY_BYTES / 1024, (kb) => `<h1>x</h1><h2>Línea 1 : y</h2>${'<p>z'.repeat((kb * 1024) / 4)}`, extractAlertsFromHtml],
  ];
  const fastest = (parse: (html: string) => unknown, html: string) => {
    let best = Infinity;
    for (let run = 0; run < 3; run++) {
      const started = performance.now();
      parse(html);
      best = Math.min(best, performance.now() - started);
    }
    return best;
  };
  for (const [label, kb, markup, parse] of cases) {
    const quarter = fastest(parse, markup(kb / 4));
    const whole = fastest(parse, markup(kb));
    assert(
      whole < Math.max(8 * quarter, 50),
      `${label}: ${quarter.toFixed(1)} ms for ${kb / 4} KB and ${whole.toFixed(1)} ms for ${kb} KB, which is the quadratic scan back`,
    );
  }

  // The walkers search a lower-cased copy and slice the original, so the copy must keep
  // every index: "İ" lower-cases to two code units, and eight of them before an article
  // put "> " at the head of its card.
  const [notice] = extractAlertsFromHtml(`<p>${'İ'.repeat(8)}</p><article><h2>Desvío da liña 5</h2><p>Aviso: desvío por obras</p></article>`);
  assert(notice?.description.startsWith('Desvío da liña 5'), `after eight "İ" the article read "${notice?.description}"`);
});

ok('"stops near me" answers nothing when you are not near any', () => {
  // getNearbyStops ranks every stop, which the planner wants; read as an answer to a person
  // it is nonsense from Madrid, where the first result is 423 km away.
  const madrid = getNearbyStops(40.4168, -3.7038).filter((s) => s.walkMeters <= NEARBY_STOP_LIMIT_METRES);
  assert.strictEqual(madrid.length, 0, 'a phone in Madrid is being offered stops in Lugo');

  const coruna = getNearbyStops(43.3623, -8.4115).filter((s) => s.walkMeters <= NEARBY_STOP_LIMIT_METRES);
  assert.strictEqual(coruna.length, 0, 'a phone in A Coruña is being offered stops in Lugo');

  // The limit has to leave the network intact: the widest gap between neighbours is about
  // 3.5 km, so standing at any stop still finds it.
  for (const stop of BUS_STOPS) {
    const here = getNearbyStops(stop.lat, stop.lng).filter((s) => s.walkMeters <= NEARBY_STOP_LIMIT_METRES);
    assert(here.length > 0, `standing at ${stop.name} finds no stop within the limit`);
  }
});

await okAsync('every request to somebody else’s site has a deadline, says who is asking, and follows no redirect', async () => {
  // Without a deadline one stalled upstream holds a request open for as long as it likes.
  // DATA.md promises the reader identifies itself in its User-Agent. And every host read here
  // is fixed, while a redirect from one was followed wherever it pointed (OWASP's SSRF sheet:
  // an allowlist means nothing to a client that follows). Asked of the requests the two
  // services actually make: the operator's notices, the council's feed, a pole's minutes.
  const realFetch = globalThis.fetch;
  const realLog = console.log;
  const sent: { url: string; init?: RequestInit }[] = [];
  globalThis.fetch = (async (url: string, init?: RequestInit) => {
    sent.push({ url: String(url), init });
    return new Response('<html><body></body></html>', { status: 200 });
  }) as typeof fetch;
  console.log = () => {};
  try {
    // Five hours ahead, past whatever the checks above left in the notices' cache.
    await syncOfficialAlerts(true, Date.now() + 5 * 60 * 60_000);
    await operatorTimesForStop(`outbound-${Date.now()}`);
  } finally {
    globalThis.fetch = realFetch;
    console.log = realLog;
  }
  // The hosts themselves, compared whole: a substring would also take buslugo.com.example.
  const hosts = new Set(sent.map(({ url }) => new URL(url).host));
  assert(hosts.has('buslugo.com') && hosts.has('concellodelugo.gal') && sent.length >= 3, `the services asked ${[...hosts].join(', ')}, so this did not see all three requests`);
  for (const { url, init } of sent) {
    assert(init?.signal instanceof AbortSignal, `${url} is asked with no deadline`);
    assert(init.redirect === 'manual', `${url} follows redirects (${init.redirect ?? 'the default, follow'})`);
    const agent = new Headers(init.headers).get('User-Agent') ?? '';
    assert(/^UrbanosLugoBot\/\d+\.\d+ \(\+\S+; unofficial timetable reader\)$/.test(agent) && agent.includes(REPO_URL), `${url} is asked as "${agent}"`);
  }
  // 'manual' rather than 'error', which Cloudflare's runtime refuses: so the redirect itself has
  // to read as the failure, and nothing may go where it points.
  // Hosts compared whole, as above.
  const reached = new Set<string>();
  globalThis.fetch = (async (url: string) => {
    reached.add(new URL(String(url)).host);
    return new Response(null, { status: 301, headers: { Location: 'https://elsewhere.example/' } });
  }) as typeof fetch;
  console.log = () => {};
  try {
    const notices = await syncOfficialAlerts(true, Date.now() + 6 * 60 * 60_000);
    assert(notices.status === 'unreachable', `a redirected notices page read as ${notices.status}`);
    assert((await operatorTimesForStop(`redirected-${Date.now()}`)) === null, 'a redirected pole page read as minutes');
  } finally {
    globalThis.fetch = realFetch;
    console.log = realLog;
  }
  assert(reached.has('buslugo.com') && !reached.has('elsewhere.example'), `the redirected reads went to ${[...reached].join(', ')}`);
});

await okAsync('fifty people at one pole are one request to the operator, not fifty', async () => {
  // The cache only helps once a read has come back: fifty requests on a cold cache were fifty
  // outbound connections and fifty 502s against somebody else's server. This is the promise
  // of one outbound request a minute however many people are looking.
  const realFetch = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = (async () => {
    calls++;
    // Long enough that every caller below is waiting on this one at the same time.
    await new Promise((r) => setTimeout(r, 40));
    return new Response('<div class="sae-content-info"><div class="sae-content-info-line"><p>13</p></div>' +
      '<div class="sae-content-info-time"><p>7</p></div></div></div>', { status: 200 });
  }) as typeof fetch;

  try {
    const code = `stress-${Date.now()}`; // never cached by anything else in this run
    const answers = await Promise.all(Array.from({ length: 50 }, () => operatorTimesForStop(code)));
    assert(calls === 1, `fifty concurrent readers made ${calls} requests to the operator, not 1`);
    assert(answers.every((a) => a === answers[0]), 'the concurrent readers did not all get the same answer');
    assert(answers[0]?.departures.length === 1, 'the coalesced answer lost its departures');

    // A failed read must not be remembered as a failure: the next caller has to be allowed
    // to try again, which is why the in-flight entry is dropped in `finally`.
    calls = 0;
    globalThis.fetch = (async () => {
      calls++;
      throw new Error('the operator is down');
    }) as typeof fetch;
    const failing = `stress-fail-${Date.now()}`;
    assert((await operatorTimesForStop(failing)) === null, 'a failed read did not answer null');
    assert((await operatorTimesForStop(failing)) === null, 'a failed read did not answer null the second time');
    assert(calls === 2, `a failed read was cached instead of retried (${calls} attempts, expected 2)`);
  } finally {
    globalThis.fetch = realFetch;
  }
});

await okAsync('the two servers answer the pole question the same way, and only for poles they know', async () => {
  // Express and the worker share one decision, so the same code cannot get a 404 from
  // one and a 502 from the other, and no request leaves for a code we cannot resolve.
  const realFetch = globalThis.fetch;
  const asked: string[] = [];
  // Read through a call: after assert(asked.length === 0) TypeScript narrows the length
  // to the literal 0 and rejects the later comparison with 1.
  const requests = () => asked.length;
  const withCode = BUS_STOPS.find((s) => poleCode(s));
  const withoutCode = BUS_STOPS.find((s) => !poleCode(s));
  assert(withCode && withoutCode, 'the dataset no longer has both kinds of stop');
  try {
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      asked.push(String(input));
      throw new Error('the operator is down');
    }) as typeof fetch;

    const unknown = await operatorTimesResponse('no-such-stop');
    assert(unknown.status === 404 && requests() === 0, 'an unknown code was not refused before asking the operator');
    const noCode = await operatorTimesResponse(withoutCode!.id);
    assert(noCode.status === 404 && requests() === 0, 'a stop with no operator code was not refused before asking');
    const down = await operatorTimesResponse(withCode!.id);
    assert(down.status === 502 && requests() === 1, `an unreadable operator page did not answer 502 (${down.status}, ${requests()} requests)`);
    assert(asked[0].endsWith(encodeURIComponent(poleCode(withCode!)!)), `the operator was asked for ${asked[0]}, not for the pole code`);

    globalThis.fetch = (async () =>
      new Response(
        '<div class="sae-content-info"><div class="sae-content-info-line"><p>13</p></div>' +
          '<div class="sae-content-info-time"><p>7</p></div></div></div>',
        { status: 200 },
      )) as typeof fetch;
    const up = await operatorTimesResponse(withCode!.id);
    assert(up.status === 200, `a readable operator page did not answer 200 (${up.status})`);
    assert((up.body as { departures: unknown[] }).departures.length === 1, 'the 200 answer lost its departures');
  } finally {
    globalThis.fetch = realFetch;
  }
});

await okAsync('one server asks the operator’s site a bounded number of times a minute, however it is asked', async () => {
  // The cache holds one stop for twenty seconds and nothing held the whole: one client
  // walking the coded poles once a second made 813 requests a minute to their site, and
  // while it answered errors, which are not cached, ten a second here were ten a second there.
  const realFetch = globalThis.fetch;
  const realNow = Date.now;
  let clock = realNow() + 30 * 86_400_000; // clear of every window the checks above opened
  let sent = 0;
  let failing = false;
  Date.now = () => clock;
  globalThis.fetch = (async () => {
    sent++;
    return failing ? new Response('down', { status: 503 }) : new Response('<div class="sae-content-info"><div class="sae-content-info-time"><p>4</p></div></div></div>', { status: 200 });
  }) as typeof fetch;
  try {
    const coded = BUS_STOPS.filter((s) => poleCode(s));
    for (let second = 0; second < 60; second++, clock += 1000) for (const stop of coded) await operatorTimesResponse(stop.id);
    assert(sent <= MAX_OPERATOR_REQUESTS_PER_MINUTE, `every coded pole once a second for a minute sent ${sent} requests to the operator`);
    assert(sent >= Math.min(coded.length, MAX_OPERATOR_REQUESTS_PER_MINUTE), `the ceiling left only ${sent} requests for a minute of real questions`);

    sent = 0;
    failing = true;
    for (let tenth = 0; tenth < 600; tenth++, clock += 100) await operatorTimesResponse(coded[0].id);
    assert(sent <= MAX_OPERATOR_REQUESTS_PER_MINUTE, `one pole asked ten times a second of a failing site sent ${sent} requests in a minute`);
    // The ceiling is a minute's, not for ever: the next minute asks again.
    clock += 60_000;
    const before = sent;
    await operatorTimesResponse(coded[0].id);
    assert(sent === before + 1, 'the next minute did not ask the operator again');
  } finally {
    Date.now = realNow;
    globalThis.fetch = realFetch;
  }
});

await okAsync('a pole page that fails is asked for once and not by every reader of it', async () => {
  // Only good answers were kept at the edge: while the operator's page failed, as it did from
  // November 2026 with its certificate run out, every reader of every board was one more request
  // to it from every isolate, up to a hundred and twenty a minute each.
  const g = globalThis as unknown as { caches?: unknown };
  const [realCaches, realFetch, realNow] = [g.caches, globalThis.fetch, Date.now];
  const stored = new Map<string, Response>();
  let asked = 0;
  // Clear of whatever the checks above left in the service's own cache and budget.
  Date.now = () => realNow() + 60 * 86_400_000;
  g.caches = { open: async () => ({ match: async (r: Request) => stored.get(r.url)?.clone(), put: async (r: Request, res: Response) => void stored.set(r.url, res), delete: async (r: Request) => stored.delete(r.url) }) };
  globalThis.fetch = (async () => {
    asked++;
    throw new Error('certificate has expired');
  }) as typeof fetch;
  try {
    const { handle } = (await import(`../worker/index.ts?${'failing'}`)) as { handle: (r: Request, env: unknown) => Promise<Response> };
    const env = { ALLOWED_ORIGIN: 'https://owner.github.io' };
    const pole = BUS_STOPS.filter((s) => poleCode(s))[5];
    const ask = (path: string) => handle(new Request(`https://api.example${path}`), env);
    for (let i = 0; i < 30; i++) assert((await ask(`/api/paradas/${pole.id}/agora`)).status === 502, 'a page that cannot be read is not a 502');
    assert(asked === 1, `thirty readers of one failing page asked the operator ${asked} times`);
    // For as long as a good answer, and no longer.
    const [key, copy] = [...stored][0];
    const old = new Headers(copy.headers);
    old.set('x-stored-at', String(Date.now() - 25_000));
    stored.set(key, new Response(await copy.clone().text(), { status: 502, headers: old }));
    await ask(`/api/paradas/${pole.id}/agora`);
    assert(Number(asked) === 2, 'a failure is kept past its twenty seconds');
    // Nor does a failure take the place of an answer another reader got while it was failing.
    const other = BUS_STOPS.filter((s) => poleCode(s))[6];
    const failing: ((error: Error) => void)[] = [];
    globalThis.fetch = (() => new Promise((_, reject) => failing.push(reject))) as typeof fetch;
    const slow = ask(`/api/paradas/${other.id}/agora`);
    while (!failing.length) await new Promise((r) => setTimeout(r, 5));
    const good = new Response(JSON.stringify({ departures: [] }), { status: 200, headers: { 'cache-control': 'public, max-age=20', 'x-stored-at': String(Date.now()), 'access-control-allow-origin': env.ALLOWED_ORIGIN } });
    stored.set([...stored.keys()][0].replace(pole.id, other.id), good);
    await new Promise((r) => setTimeout(r, 20));
    failing[0](new Error('timed out'));
    assert((await slow).status === 200, 'a reader whose own read failed was not given the answer already kept');
    assert([...stored.values()].some((r) => r === good), 'a failure was kept over a good answer');
    // A question with no answer is not kept: nothing here grows with made-up addresses.
    const before = stored.size;
    for (const path of ['/api/paradas/no-such-stop/agora', '/api/nope', '/api/paradas/%E0%A4%A/agora']) await ask(path);
    assert(stored.size === before, 'an unknown address is kept at the edge');
  } finally {
    Date.now = realNow;
    g.caches = realCaches;
    globalThis.fetch = realFetch;
  }
});

await okAsync('the worker answers only for the origin it was given, and keeps one copy per question', async () => {
  // What the worker does and nothing held. With no ALLOWED_ORIGIN it answers with no
  // allow-origin and stores nothing, since a browser throws that answer away. The origin is in
  // the cache key: changed, it served the old origin's copies for half an hour. A copy past
  // its age is not served, because cache.match ignores cache-control and a half-hour answer
  // went out for three days. And a made-up query string was one more stored copy each time.
  const g = globalThis as unknown as { caches?: unknown };
  const [realCaches, realFetch] = [g.caches, globalThis.fetch];
  const stored = new Map<string, Response>();
  // Read through a call, or TypeScript narrows the size to 0 after the first assert.
  const copies = () => stored.size;
  const env: Record<string, string> = {};
  g.caches = {
    open: async () => ({
      match: async (r: Request) => stored.get(r.url)?.clone(),
      put: async (r: Request, res: Response) => void stored.set(r.url, res),
      delete: async (r: Request) => stored.delete(r.url),
    }),
  };
  globalThis.fetch = (async () => new Response('<div class="sae-content-info"><div class="sae-content-info-time"><p>4</p></div></div></div>', { status: 200 })) as typeof fetch;
  // A fresh copy of the module per setting, so nothing a copy read as it loaded carries over.
  const load = async (tag: string): Promise<(r: Request) => Promise<Response>> => {
    const { handle } = (await import(`../worker/index.ts?${tag}`)) as { handle: (r: Request, settings: unknown) => Promise<Response> };
    return (r) => handle(r, env);
  };
  try {
    const pole = BUS_STOPS.filter((s) => poleCode(s))[3];
    const ask = (handle: (r: Request) => Promise<Response>, query = '') => handle(new Request(`https://api.example/api/paradas/${pole.id}/agora${query}`));

    const closed = await ask(await load('no-origin'));
    assert(closed.status === 200 && closed.headers.get('access-control-allow-origin') === '', 'with no ALLOWED_ORIGIN the worker named an origin');
    assert(closed.headers.get('cache-control') === 'no-store' && copies() === 0, 'an answer no browser will accept was kept at the edge');

    env.ALLOWED_ORIGIN = 'https://owner.github.io';
    const open = await load('with-origin');
    const first = await ask(open);
    assert(first.headers.get('access-control-allow-origin') === 'https://owner.github.io', 'the allowed origin is not the one configured');
    assert([...stored.keys()].every((key) => key.includes(encodeURIComponent('https://owner.github.io'))), 'the edge copy is not keyed by the origin it names');
    for (const junk of ['?x=1', '?x=2', '?utm=a&b=c', '?']) await ask(open, junk);
    assert(copies() === 1, `a made-up query string got its own edge copy: ${copies()} stored for one question`);

    // A copy past its twenty seconds is answered afresh, whatever the store still holds.
    const [key, copy] = [...stored][0];
    const stale = new Headers(copy.headers);
    stale.set('x-stored-at', String(Date.now() - 25_000));
    stored.set(key, new Response(await copy.clone().text(), { status: 200, headers: stale }));
    const again = await ask(open);
    assert(Number(again.headers.get('x-stored-at')) > Date.now() - 5_000, 'a copy past its age was served from the edge store');
  } finally {
    g.caches = realCaches;
    globalThis.fetch = realFetch;
  }
});

ok('the published timing points still anchor as many stops as they can', () => {
  // Two thirds of the passing times are modelled rather than printed, because the operator
  // prints one table per loop with two to five timing points. Pinned so a lost anchor shows as a
  // failure: 18 of the 48 directions until December 2026, when the rows that name the end of a
  // line as its title does, "Tolda" or "Abella", were read as the end of it.
  let directions = 0;
  let anchored = 0;
  let bracketed = 0;
  let extrapolated = 0;

  for (const line of BUS_LINES) {
    line.directions.forEach((direction, di) => {
      const runs = buildRuns(line, di, BUS_STOPS, 'laborable');
      if (!runs.length) return;
      directions++;
      const anchors = runs.reduce<number[]>((best, r) => (r.publishedStopIndices.length > best.length ? r.publishedStopIndices : best), []);
      if (anchors.length > 1) anchored++;
      const first = anchors[0] ?? 0;
      const last = anchors[anchors.length - 1] ?? 0;
      direction.stops.forEach((_, i) => {
        if (anchors.length > 1 && i >= first && i <= last) bracketed++;
        else extrapolated++;
      });
    });
  }

  assert(directions === 48, `${directions} directions have a weekday pattern, not 48`);
  assert(anchored === 31, `${anchored} directions are anchored at both ends, not 31 — run pnpm validate:times`);
  assert(bracketed === 645, `${bracketed} stops have their time pinned at both ends, not 645`);
  assert(extrapolated === 570, `${extrapolated} stops sit beyond the last published point, not 570`);
});

ok('a line runs on the days the operator says it runs, and on no others', () => {
  // Sixteen directions run no Sunday expeditions and an audit on a Sunday cannot tell that
  // from buildRuns dropping them; the operator's own sentence per line settles it.
  const raw = JSON.parse(read('data/official-raw.json'));
  const source = new Map<string, { days: string }>((raw.lines as { id: string; days: string }[]).map((l) => [l.id, l]));

  let weekdayOnly = 0;
  let everyDay = 0;
  for (const line of BUS_LINES) {
    const said = source.get(line.id)?.days;
    assert(said, `${line.number} is in the dataset but not in the scrape`);

    const built = new Set((line.services ?? []).flatMap((s) => s.days));
    const sundayRuns = line.directions.reduce((n, _, i) => n + buildRuns(line, i, BUS_STOPS, 'domingo').length, 0);
    const weekdayRuns = line.directions.reduce((n, _, i) => n + buildRuns(line, i, BUS_STOPS, 'laborable').length, 0);
    assert(weekdayRuns > 0, `${line.number} produces no weekday expedition at all`);

    if (/laborable/i.test(said!)) {
      weekdayOnly++;
      assert(!built.has('domingo'), `${line.number} is weekdays-only in the source but was built with a Sunday`);
      assert(sundayRuns === 0, `${line.number} is weekdays-only but produced ${sundayRuns} Sunday expedition(s)`);
    } else {
      everyDay++;
      assert(built.has('domingo'), `${line.number} says "${said}" but no Sunday service was built`);
      assert(sundayRuns > 0, `${line.number} says "${said}" but produced no Sunday expedition`);
    }
  }
  // Counted from the source, so a line changing its calendar shows up here as a number
  // rather than as a silently emptier Sunday.
  assert(weekdayOnly === 8, `${weekdayOnly} lines are weekdays-only in the scrape, not 8`);
  assert(everyDay === 16, `${everyDay} lines run every day in the scrape, not 16`);
});

ok('every stop the operator lists is on the route, but for a pole its line lists twice and where its page is put right', () => {
  // The audit reported directions whose halves differ with no way to tell a one-way itinerary
  // from lost stops. Rebuilt from the scrape, every listed stop is kept or is a pole the way
  // already has; it found a fourteen-line pole missing from line 13's return. Eleven more were
  // counted here as impossible to place, until each was found surveyed in OSM.
  // Where the page has a way wrong or out of date (DATA.md) the difference is these poles, and no other.
  const PUT_RIGHT: Record<string, { more?: string[]; less?: string[] }> = {
    '1.1/ida': { more: ['s83'] },
    '1.2/ida': { more: ['s83', 's197', 's198', 's37'] },
    '1.2/volta': { more: ['s33', 's216', 's217', 's218', 's219'] },
    '1.4/ida': { more: ['s83'] },
    '2/ida': { more: ['s2001'] },
    '3.1/volta': { more: ['s1125'], less: ['s427'] },
    '3.2/ida': { more: ['s1107', 's1108', 's1109', 's1110', 's1111'] },
    '3.2/volta': { more: ['s1111', 's1125'], less: ['s427'] },
    '5DS/volta': { less: ['s71'] },
    '5.1/ida': { more: ['s712', 's713', 's73'] },
    '5.1/volta': { less: ['s73', 's713', 's712'] },
    '5.2/volta': { less: ['s71'] },
    '7/volta': { more: ['s891'] },
    '10/ida': { more: ['s1078'] },
    '11-Igrexa de Bóveda/volta': { more: ['s643'] },
    '11-Calde/ida': { more: ['s674'] },
  };
  const raw = JSON.parse(read('data/official-raw.json'));
  const source = new Map<string, { directions: { stops: number[] }[] }>((raw.lines as { id: string; directions: { stops: number[] }[] }[]).map((l) => [l.id, l]));

  const canonicalByPs = new Map<number, string>();
  for (const stop of BUS_STOPS) for (const ps of stop.officialIds ?? []) canonicalByPs.set(ps, stop.id);

  let repeatedPole = 0;
  let unplaceable = 0;
  for (const line of BUS_LINES) {
    const src = source.get(line.id);
    assert(src, `${line.number} is in the dataset but not in the scrape`);
    line.directions.forEach((direction, i) => {
      const listed = src!.directions[i]?.stops ?? [];
      assert(listed.length > 0, `${line.number}/${direction.id} has no itinerary in the scrape`);

      const kept: string[] = [];
      for (const ps of listed) {
        const canonical = canonicalByPs.get(ps);
        if (!canonical) {
          unplaceable++;
          continue;
        }
        if (kept.includes(canonical)) {
          repeatedPole++;
          continue;
        }
        kept.push(canonical);
      }

      // 5.1's return has its order repaired against the surveyed itinerary, so the built sequence
      // is a permutation of the scrape's; everywhere else the two agree exactly.
      const { more = [], less = [] } = PUT_RIGHT[`${line.id}/${direction.id}`] ?? {};
      assert.deepEqual(direction.stops.filter((id) => !kept.includes(id)).sort(), more.sort(), `${line.number}/${direction.id}: stops the scrape does not give`);
      assert.deepEqual(kept.filter((id) => !direction.stops.includes(id)).sort(), less.sort(), `${line.number}/${direction.id}: stops of the scrape that are lost`);
    });
  }

  // The first is the whole of the asymmetry, and a stop that stops being placeable moves the second.
  assert(repeatedPole === 3, `${repeatedPole} stops were dropped as a repeated pole, not 3`);
  assert(unplaceable === 0, `${unplaceable} stops the operator lists are at no pole`);

  // The one the token recovered, named rather than counted: it is the busiest interchange
  // in the city and it went missing from a line that calls there.
  const thirteen = BUS_LINES.find((l) => l.number === '13')!;
  const sindicatos = BUS_STOPS.find((s) => s.officialToken === 'uilP')!;
  assert(thirteen.directions[1].stops.includes(sindicatos.id), 'line 13 no longer calls at Rda. Muralla 56 (Sindicatos) on the way back');
});

ok('the bounded edit distance agrees with the matrix it replaced', () => {
  // The fuzzy tier answers "within this many edits" and skips on a length gap or an
  // over-budget row; a bound one too tight quietly stops finding the typo it was written
  // for. The plain matrix, kept here only, is checked over every word of every stop name.
  const matrix = (a: string, b: string): number => {
    const grid: number[][] = [];
    for (let i = 0; i <= b.length; i++) grid[i] = [i];
    for (let j = 0; j <= a.length; j++) grid[0][j] = j;
    for (let i = 1; i <= b.length; i++) {
      for (let j = 1; j <= a.length; j++) {
        grid[i][j] =
          b.charAt(i - 1) === a.charAt(j - 1)
            ? grid[i - 1][j - 1]
            : Math.min(grid[i - 1][j - 1] + 1, grid[i][j - 1] + 1, grid[i - 1][j] + 1);
      }
    }
    return grid[b.length][a.length];
  };

  const words = [...new Set(BUS_STOPS.flatMap((s) => normalizeText(s.name).split(' ')))].filter(Boolean);
  // Real words against real words, and against the typos somebody actually makes: a
  // letter dropped, a letter doubled, two letters swapped, and the empty string.
  const queries = [
    '',
    ...words.slice(0, 60).flatMap((w) => [
      w,
      w.slice(1),
      w[0] + w,
      w.length > 2 ? w[1] + w[0] + w.slice(2) : w,
    ]),
  ];

  let pairs = 0;
  for (const query of queries) {
    for (const word of words) {
      for (const max of [1, 2]) {
        pairs++;
        const bounded = withinEditDistance(word, query, max);
        const plain = matrix(word, query) <= max;
        assert(bounded === plain, `withinEditDistance("${word}", "${query}", ${max}) said ${bounded}, the matrix says ${plain}`);
      }
    }
  }
  assert(pairs > 100_000, `only ${pairs} pairs compared, which is not a corpus`);

  // And it still answers the bounded question rather than computing a distance: a ratio
  // against the matrix, not a stopwatch, over the short-word pairs the app actually asks about.
  const time = (run: () => void) => {
    const started = process.hrtime.bigint();
    run();
    return Number(process.hrtime.bigint() - started) / 1e6;
  };
  const typed = ['ronda da muralla', 'avenida das americas', 'a'.repeat(MAX_QUERY_LENGTH)];
  const sweep = (check: (a: string, b: string) => unknown) => () => {
    for (const query of typed) for (const word of words) check(word, query);
  };
  const bounded = sweep((w, q) => withinEditDistance(w, q, 2));
  const plain = sweep((w, q) => matrix(w, q) <= 2);
  bounded();
  plain(); // once each first, so neither side pays for the other's warm-up
  // The fastest of three each: one run against one run read 3.4x on a loaded machine, a
  // collector's pause in the wrong sweep, and lands in one run only.
  const fastest = (run: () => void) => Math.min(time(run), time(run), time(run));
  const fast = fastest(bounded);
  const slow = fastest(plain);
  assert(slow > fast * 10, `the bounded check is only ${(slow / fast).toFixed(1)}x the matrix (${fast.toFixed(1)} vs ${slow.toFixed(1)} ms); it is computing distances again`);
});

ok('a street can be found by any of the names people give it', () => {
  // "Avenida das Américas" found nothing: the abbreviation was expanded, the linking words
  // not. The street types come from counting the dataset, and two of them were missing.
  const best = (query: string) =>
    BUS_STOPS.map((s) => ({ s, score: calculateRelevanceScore(s.name, s.code, s.id, query, s.zone) }))
      .filter((r) => r.score > 0)
      .sort((a, b) => b.score - a.score)[0];

  const cases: [query: string, mustMatch: RegExp][] = [
    ['Avenida das Américas', /Américas/],
    ['Avenida de las Américas', /Américas/],
    ['Avda. Américas', /Américas/],
    ['Estrada da Fonsagrada', /Fonsagrada/],
    ['Carretera Fonsagrada', /Fonsagrada/],
    ['Calzada das Gándaras', /Gándaras/],
    ['Calle Leiteiras', /Leiteiras/],
    ['Ronda da Muralla', /Muralla/],
    // "C/" is how a street is written in Spanish. The slash normalises to a space, so
    // this arrived as a bare "c" that expanded to nothing and matched nothing.
    ['C/ Leiteiras', /Leiteiras/],
    ['C/ Illas Canarias', /Illas Canarias/],
    ['c/ industria', /Industria/],
    // The operator's own shorthand for the same word, inside its own names.
    ['Rúa Vidro', /Vidro/],
    // The ordinal sign is in nineteen names and on nobody's keyboard.
    ['Rúa Armórica n 138', /Armórica/],
    ['Rúa Armórica Nº 138', /Armórica/],
    // Two spellings of one roundabout, both in the data.
    ['Rotonda Avecus', /Avecus/],
    // Galician and Spanish for the same word. The first three pairs are inconsistent
    // inside the data itself, so these check it against its own other spelling.
    ['Cementerio San Froilán', /Cemiterio|Cementerio/],
    ['Cemiterio San Froilán', /Cemiterio|Cementerio/],
    ['Fuente dos Ranchos', /Fonte dos Ranchos/],
    ['Iglesia de Bóveda', /Igrexa de Bóveda/],
    ['Puente', /Ponte/],  // "Ponte Romana" is a place, not a stop; the stop is A Ponte.
    ['Estrada Vieja de Santiago', /Vella de Santiago/],
  ];

  for (const [query, mustMatch] of cases) {
    const hit = best(query);
    assert(hit, `"${query}" finds no stop at all`);
    assert(mustMatch.test(hit.s.name), `"${query}" resolves to ${hit.s.name}`);
    // The filter and the score have to agree, or one hides what the other ranks.
    assert(matchesQuery(hit.s.name, query), `"${query}" scores ${hit.s.name} but filters it out`);
  }

  // Dropping the linking words must not make unrelated names collide.
  assert(/Fonte dos Ranchos/.test(best('Fonte dos Ranchos')?.s.name ?? ''), 'a name made mostly of linking words stopped resolving to itself');

  // A query of only dropped words used to leave the empty string, which every name contains:
  // "de" scored all 417 stops and handed back six at random.
  for (const nothing of ['de', 'da', 'de la', 'do', 'linea']) {
    const hit = best(nothing);
    assert(!hit || normalizeText(hit.s.name).includes(normalizeText(nothing)), `"${nothing}" resolves to ${hit?.s.name}, which does not contain it`);
  }

  // A neighbourhood is how people say where they are and the stop names do not carry it;
  // the zone scores below every match on the name itself.
  for (const [area, least] of [['Piringalla', 8], ['Albeiros', 10], ['O Ceao', 30], ['Campus USC', 20], ['Magoi', 10], ['Casco Histórico', 6]] as const) {
    const found = BUS_STOPS.filter((s) => calculateRelevanceScore(s.name, s.code, s.id, area, s.zone) > 0);
    assert(found.length >= least, `"${area}" finds ${found.length} stops, expected at least ${least}`);
  }
});

ok('a line answers to the words people put in front of its number', () => {
  // "linea 12", "liña 12", "L12" and "bus 12" all returned nothing: only the bare number
  // matched the exact-code test.
  for (const line of BUS_LINES) {
    for (const prefix of ['', 'linea ', 'liña ', 'línea ', 'line ', 'bus ', 'L']) {
      const query = `${prefix}${line.number}`;
      const hit = BUS_LINES.map((l) => ({ l, score: calculateRelevanceScore(l.name, l.number, l.id, query, l.description) }))
        .filter((r) => r.score > 0)
        .sort((a, b) => b.score - a.score)[0];
      assert(hit, `"${query}" finds no line at all`);
      // By number, not by id: four lines are called 11, and nothing in "linea 11" says
      // which of them the reader meant. The screen disambiguates them by destination.
      assert(hit.l.number === line.number, `"${query}" resolves to line ${hit.l.number}`);
    }
  }
});

ok('the pedestrian network is a graph and not a pile of lines', () => {
  // Two ways sharing a node id are joined; a router on a shattered graph does not fail, it
  // quietly answers "no route" for half the city.
  const raw = read('src/data/walk-network.json');
  const graph = JSON.parse(raw) as { scale: number; junctions: number[]; edges: number[] };

  assert(graph.scale === 100_000, `coordinates are stored at 1e-5; found scale ${graph.scale}`);
  assert(graph.junctions.length % 2 === 0, 'junctions are lat/lng pairs and the array is odd');
  const junctionCount = graph.junctions.length / 2;
  assert(junctionCount > 15_000, `only ${junctionCount} junctions; Lugo has more streets than that`);

  // Walk the flat edge runs: a, b, metres, steps, shape length, then that many deltas.
  const neighbours = new Map<number, number[]>();
  let i = 0;
  let edgeCount = 0;
  let metresTotal = 0;
  while (i < graph.edges.length) {
    const a = graph.edges[i];
    const b = graph.edges[i + 1];
    const metres = graph.edges[i + 2];
    const steps = graph.edges[i + 3];
    const shape = graph.edges[i + 4];

    assert(a >= 0 && a < junctionCount, `edge ${edgeCount} starts at junction ${a}, which does not exist`);
    assert(b >= 0 && b < junctionCount, `edge ${edgeCount} ends at junction ${b}, which does not exist`);
    assert(a !== b, `edge ${edgeCount} is a loop from junction ${a} to itself`);
    assert(steps === 0 || steps === 1, `edge ${edgeCount} has a steps flag of ${steps}`);
    // Nothing in a city is one edge of eight kilometres. A run that long means two
    // junctions were joined that should have had the street between them.
    assert(metres >= 0 && metres < 8000, `edge ${edgeCount} claims ${metres} m`);

    (neighbours.get(a) ?? neighbours.set(a, []).get(a)!).push(b);
    (neighbours.get(b) ?? neighbours.set(b, []).get(b)!).push(a);
    metresTotal += metres;
    edgeCount++;
    i += 5 + shape * 2;
  }
  assert(i === graph.edges.length, 'the edge array does not divide into whole edges');
  assert(edgeCount > 20_000, `only ${edgeCount} edges`);

  // 2.524 km of walkable way over a municipality of some 330 km2, parishes included.
  const km = Math.round(metresTotal / 1000);
  assert(km > 1500 && km < 4000, `${km} km of walkable way is not a plausible total for Lugo`);

  // Measured at 98.7% in one piece when written; well under that means the node ids stopped
  // joining and every route would be a straight line again.
  const seen = new Set<number>([0]);
  const stack = [0];
  while (stack.length) {
    const node = stack.pop()!;
    for (const other of neighbours.get(node) ?? []) {
      if (seen.has(other)) continue;
      seen.add(other);
      stack.push(other);
    }
  }
  const connected = (seen.size / junctionCount) * 100;
  assert(connected > 95, `the largest connected piece holds only ${connected.toFixed(1)}% of the junctions`);
});

await okAsync('the walking router returns a route you could actually walk', async () => {
  // The failure that matters is a confident wrong answer, so these check its shape.
  const muralla = BUS_STOPS.find((s) => s.name.startsWith('Rda. Muralla 56'))!;
  const ponte = BUS_STOPS.find((s) => s.name.startsWith('A Ponte (cruce'))!;
  const from: [number, number] = [muralla.lat, muralla.lng];
  const to: [number, number] = [ponte.lat, ponte.lng];

  const route = await routeOnFoot(from, to);
  assert(route, 'no route between two stops in the middle of Lugo');

  // A route shorter than the crow means a slice taken backwards or an edge counted from the
  // wrong end.
  const straight = metresBetween(from[0], from[1], to[0], to[1]);
  assert(route!.meters >= straight, `${route!.meters} m route over a ${Math.round(straight)} m straight line`);
  // And not absurdly longer. Measured over 410 stop pairs the median detour is x1.35,
  // which is the factor the offline estimate has always used.
  assert(route!.meters < straight * 4, `${route!.meters} m for ${Math.round(straight)} m straight is not a route, it is a tour`);

  // The drawn line has to be the route that was measured, or the map and the number
  // disagree about the same walk.
  let drawn = 0;
  for (let i = 1; i < route!.path.length; i++) {
    drawn += metresBetween(route!.path[i - 1][0], route!.path[i - 1][1], route!.path[i][0], route!.path[i][1]);
  }
  assert(Math.abs(drawn - route!.meters) < route!.meters * 0.02 + 5, `the polyline is ${Math.round(drawn)} m but the route claims ${route!.meters} m`);

  // It starts where you are and ends where you asked, not at the nearest corner.
  assert(route!.path[0][0] === from[0] && route!.path[0][1] === from[1], 'the route does not start at the origin');
  const last = route!.path[route!.path.length - 1];
  assert(last[0] === to[0] && last[1] === to[1], 'the route does not end at the destination');

  // Same question, same answer.
  const again = await routeOnFoot(from, to);
  assert(again!.meters === route!.meters && again!.minutes === route!.minutes, 'the router is not deterministic');

  // Both ends on one street: no junction is involved and the answer is the walk along it.
  const nudged: [number, number] = [from[0] + 0.0002, from[1]];
  const short = await routeOnFoot(from, nudged);
  assert(short, 'no route to a point twenty metres away');
  assert(short!.meters < 120, `${short!.meters} m to walk twenty metres up the same street`);

  // Checked over a spread of pairs: endpoints well back from the network (a lay-by on the
  // N-VI) had their approach left out of the total while the drawn line included it.
  let sampled = 0;
  for (let i = 0; i < BUS_STOPS.length; i += 37) {
    for (let j = 11; j < BUS_STOPS.length; j += 53) {
      const a = BUS_STOPS[i];
      const b = BUS_STOPS[j];
      if (a.id === b.id) continue;
      const leg = await routeOnFoot([a.lat, a.lng], [b.lat, b.lng]);
      if (!leg) continue;
      sampled++;

      let drew = 0;
      for (let p = 1; p < leg.path.length; p++) {
        drew += metresBetween(leg.path[p - 1][0], leg.path[p - 1][1], leg.path[p][0], leg.path[p][1]);
      }
      assert(Math.abs(drew - leg.meters) <= leg.meters * 0.02 + 8, `${a.name} -> ${b.name}: draws ${Math.round(drew)} m, reports ${leg.meters} m`);
      const asTheCrowFlies = metresBetween(a.lat, a.lng, b.lat, b.lng);
      assert(leg.meters >= asTheCrowFlies - 1, `${a.name} -> ${b.name}: ${leg.meters} m over a ${Math.round(asTheCrowFlies)} m straight line`);
      assert(leg.minutes >= 1, `${a.name} -> ${b.name}: a walk of ${leg.minutes} min`);
    }
  }
  assert(sampled > 50, `only ${sampled} pairs routed; the sweep is not sweeping`);

  // The last street's climb counts in the search as it does in the answer: flat, the search
  // took the way up to San Eufrasio over the way down, 15 min where 14 would do.
  const fontinas = BUS_STOPS.find((s) => s.name === 'Fontiñas (Inst. San Xillao)')!;
  const abrite = BUS_STOPS.find((s) => s.name === 'San Eufrasio 7 (Abrite)')!;
  const uphill = await routeOnFoot([fontinas.lat, fontinas.lng], [abrite.lat, abrite.lng]);
  assert(uphill && uphill.minutes <= 14, `${fontinas.name} -> ${abrite.name} walks ${uphill?.minutes} min, up the last street`);
});

await okAsync('a point nearest a footway OSM leaves unjoined still walks to its stop', async () => {
  // The walk went to the nearest street, and when that was a piece the rest of the network
  // does not reach (a courtyard footway, a lay-by on the N-VI) it came back null: 9 stops and
  // 16 places had no walk to their nearest stop, and the plan kept a straight line with no
  // climb. The Museo Provincial was one, 13 m from such a footway and 33 m from the street.
  const nearestStop = (p: { lat: number; lng: number }) =>
    BUS_STOPS.filter((s) => s.lat !== p.lat || s.lng !== p.lng).reduce((best, s) => (metresBetween(p.lat, p.lng, s.lat, s.lng) < metresBetween(p.lat, p.lng, best.lat, best.lng) ? s : best));
  for (const stop of BUS_STOPS) {
    const other = nearestStop(stop);
    assert(await routeOnFoot([stop.lat, stop.lng], [other.lat, other.lng]), `${stop.name} has no walk to ${other.name}`);
  }
  const museo = PLACES.find((p) => p.name === 'Museo Provincial de Lugo')!;
  const toMuseo = await routeOnFoot([museo.lat, museo.lng], [nearestStop(museo).lat, nearestStop(museo).lng]);
  assert(toMuseo && toMuseo.meters < 3 * metresBetween(museo.lat, museo.lng, nearestStop(museo).lat, nearestStop(museo).lng), `the Museo Provincial walks ${toMuseo?.meters} m to its stop`);
  // But not across any distance: a mill at the end of a track, 384 m of fields from the main
  // network, keeps no walk rather than a straight line through them. Should OSM join the
  // track, this one goes and the next import says so.
  const mazo = [...PLACES, ...OFFICIAL_PLACES].find((p) => p.name === 'Mazo de Santa Comba')!;
  assert(!(await routeOnFoot([mazo.lat, mazo.lng], [nearestStop(mazo).lat, nearestStop(mazo).lng])), 'the mill is walked to across 384 m of fields');
});

await okAsync('no option promises a bus the measured walk cannot reach', async () => {
  // The plan is built from the estimated walk and the router then measures the pavement;
  // past the cushion the bus is gone and the arrival on screen is unreachable. The planner
  // can be told the measured walks before ranking, and whatever survives is labelled.
  const PAIRS: [string, string][] = [
    ['Avenida das Américas', 'Rda. Muralla 56 (Sindicatos)'],
    ['Avenida das Américas', 'Hospital Lucus Augusti (HULA)'],
    ['Avenida das Américas', 'Campus Universitario'],
    ['Fonte dos Ranchos', 'Hospital Lucus Augusti (HULA)'],
    ['Praza Maior', 'Campus Universitario'],
  ];
  type Place = { lat: number; lng: number };

  /** How far past the cushion the measured walk to the first stop runs. */
  const missedBy = async (plan: RoutePlanResult, origin: Place, destination: Place) => {
    if (!plan.segments.some((seg) => seg.type === 'bus')) return 0;
    const hops = walkHopsOf(plan, origin, destination);
    if (!hops.length) return 0;
    const [a, b] = hops[0];
    const route = await routeOnFoot(a, b);
    if (!route) return 0;
    // Once a measured walk has been handed to planTrips the plan is built on it, and charging
    // the difference again would move a departure that is already right.
    const allowed =
      plan.segments[0]?.type === 'walk'
        ? plan.segments[0].durationMinutes
        : estimateWalk(getDistanceMeters(a[0], a[1], b[0], b[1])).minutes;
    return Math.max(0, route.minutes - allowed - plan.slackMinutes);
  };

  let before = 0;
  let after = 0;

  for (const hour of [7, 9, 14, 19]) {
    for (const [from, to] of PAIRS) {
      const now = new Date(2026, 8, 8, hour, 0, 0);
      const origin = resolveLocationQuery(from);
      const destination = resolveLocationQuery(to);
      assert(origin && destination, `${from} -> ${to}: one of the ends is not in the dataset`);
      let plans = planTrips(from, to, { now }).slice(0, 4);
      if (!plans.length) continue;
      if ((await missedBy(plans[0], origin, destination)) === 0) continue;

      before++;
      const known = new Map<string, number>();
      for (const plan of plans) {
        const boarding = plan.segments.find((seg) => seg.type === 'bus')?.fromStop;
        const first = walkHopsOf(plan, origin, destination)[0];
        if (!boarding || !first) continue;
        const route = await routeOnFoot(first[0], first[1]);
        if (route) known.set(boarding.id, route.minutes);
      }
      // Exactly one retry. A second boards somewhere else again and can oscillate.
      const again = planTrips(from, to, { now, measuredWalkToStop: (id) => known.get(id) }).slice(0, 4);
      if (again.length) plans = again;
      if ((await missedBy(plans[0], origin, destination)) > 0) after++;
    }
  }

  assert(before > 0, 'the sample no longer contains the case this check exists for');
  assert(after < before, `telling the planner the measured walks fixed none of the ${before} unreachable answers`);

  // The other half of the contract: what the retry cannot fix is said, not smoothed over.
  // Five minutes more to the stop than a two-minute cushion: the bus is missed by three, and
  // its arrival moves only by the walk after it. A bus you cannot reach does not arrive later.
  const tight = { departureTime: '10:00', arrivalTime: '10:30', durationMinutes: 30, slackMinutes: 2 } as RoutePlanResult;
  const missed = withMeasuredWalk(tight, { before: 5, after: 3 });
  assert(!missed.reachable && missed.missedBy === 3, `a bus missed by three minutes reads ${JSON.stringify(missed)}`);
  assert(missed.arrival === '10:33' && missed.departure === '09:58', `the missed bus moved to ${missed.departure}-${missed.arrival}`);
  for (const lang of LANGS) {
    assert(translations(lang).planner.unreachableWalk.trim().length > 0, `${lang}: nothing to say it with`);
  }
});

await okAsync('the route options are listed in the order of the arrivals they print', async () => {
  // A row prints its arrival with the measured walk, and the list kept the planner's order,
  // ranked on the estimated one. From Praza Bretaña to Benigno Rivera on a Saturday at 10:00
  // «12, 52 min, ~10:54» headed «1.2, 22 min, ~10:51», the headline with it, in every build
  // since September: the walk at the far end measured 27 minutes where the estimate said 22.
  const QUESTIONS: [Date, string, string][] = [
    [new Date(2026, 9, 17, 10, 0), 'Praza Bretaña', 'Benigno Rivera (H. Ferreiro)'],
    [new Date(2026, 9, 14, 10, 0), 'Praza Bretaña', 'Benigno Rivera (H. Ferreiro)'],
    [new Date(2026, 9, 14, 10, 0), 'Fonte dos Ranchos', 'Hospital Lucus Augusti (HULA)'],
    [new Date(2026, 9, 17, 18, 30), 'Praza Maior', 'Hospital Lucus Augusti (HULA)'],
    [new Date(2026, 9, 17, 12, 0), 'Praza Bretaña', 'Benigno Rivera (H. Ferreiro)'],
  ];
  let disordered = 0;
  for (const [now, from, to] of QUESTIONS) {
    const [origin, destination] = [resolveLocationQuery(from), resolveLocationQuery(to)];
    assert(origin && destination, `${from} -> ${to}: one of the ends is not in the dataset`);
    const ends = { origin: { ...origin, name: from }, destination: { ...destination, name: to } };
    const options = planTrips(from, to, { now }).slice(0, 4).map((option, idx) => ({ option, idx }));
    const paths: WalkPaths = {};
    for (const { option } of options) for (const [a, b] of walkHopsOf(option, origin, destination)) paths[walkHopKey(a, b)] = await routeOnFoot(a, b);
    const fix = (plan: RoutePlanResult) => correctionFor(plan, ends, paths);
    // What each catchable bus row prints, in minutes from the question: the planner's own measure.
    const reached = (list: typeof options) =>
      list
        .filter(({ option }) => option.segments.some((seg) => seg.type === 'bus'))
        .map(({ option }) => withMeasuredWalk(option, fix(option)))
        .filter((shown) => shown.reachable)
        .map((shown) => shown.slackMinutes + shown.durationMinutes);
    const inOrder = (minutes: number[]) => minutes.every((m, i) => i === 0 || minutes[i - 1] <= m);
    if (!inOrder(reached(options))) disordered++;
    const ranked = rankMeasured(options, fix);
    assert(inOrder(reached(ranked)), `${from} -> ${to} at ${now.toTimeString().slice(0, 5)}: the rows print ${reached(ranked).join(', ')} minutes, out of order`);
    // Until a walk is measured nothing moves.
    assert(rankMeasured(options, () => ({ before: 0, after: 0 })).every((o, i) => o.idx === i), `${from} -> ${to}: with no walk measured the planner's order changed`);
  }
  assert(disordered > 0, 'no question in the sample prints its rows out of order any more, so this check proves nothing');
});

await okAsync('asked to be there by a time, the first answer is in time on the walks as measured and no bus on offer leaves later', async () => {
  // The last probe that still caught a bus ran for it, with no margin, and its cushion was the
  // probe's: a walk measured one minute longer left the bus out as missed, though its reader had
  // only to leave a minute sooner. And the rows were put in the order of a question asked to
  // leave now, the shortest first. From the Campus to HULA by 08:30 the answer was to walk and
  // be there at 08:38, with no bus on the list; of 168 questions, 62 were answered late, with a
  // bus marked as missed, or with one that left too soon.
  const QUESTIONS: [string, string, number][] = [
    ['Intercentros Campus Universitario USC', 'Hospital Lucus Augusti (HULA)', 8 * 60 + 30],
    ['Hospital Lucus Augusti (HULA)', 'Intercentros Campus Universitario USC', 14 * 60],
    ['Hospital Lucus Augusti (HULA)', 'Rda. Muralla 56 (Sindicatos)', 14 * 60],
    ['Intercentros Campus Universitario USC', 'Rda. Muralla 56 (Sindicatos)', 18 * 60 + 30],
    ['Praza Maior / Concello de Lugo', 'Hospital Lucus Augusti (HULA)', 18 * 60 + 30],
  ];
  let moved = 0;
  for (const [from, to, by] of QUESTIONS) {
    const now = new Date(2026, 10, 24, Math.floor(by / 60) - 3, 0);
    const [origin, destination] = [resolveLocationQuery(from), resolveLocationQuery(to)];
    assert(origin && destination, `${from} -> ${to}: one of the ends is not in the dataset`);
    const ends = { origin: { ...origin, name: from }, destination: { ...destination, name: to } };
    const plans = planTrips(from, to, { now, arriveBy: by });
    for (const plan of plans) {
      const earliest = Math.max(now.getHours() * 60, by - 180);
      assert(plan.arriveBy === by && plan.slackMinutes === parseTimeToMinutes(plan.departureTime) - earliest, `${from} -> ${to}: leaving ${plan.departureTime} it could leave ${plan.slackMinutes} min sooner`);
      assert(parseTimeToMinutes(plan.arrivalTime) <= by, `${from} -> ${to}: ${plan.arrivalTime} is past ${formatMinutes(by)}`);
    }
    const options = plans.slice(0, 4).map((option, idx) => ({ option, idx }));
    // The four shown wait at the pole what any plan does, rather than run for the bus.
    for (const { option } of options) {
      const bus = option.segments.find((seg) => seg.type === 'bus');
      const walk = option.segments[0].type === 'walk' ? option.segments[0].durationMinutes : 0;
      const margin = bus ? parseTimeToMinutes(bus.departureTime!) - parseTimeToMinutes(option.departureTime) - walk : Infinity;
      assert(margin >= (bus?.precision === 'published' ? TRANSFER_BUFFER_MIN : TRANSFER_BUFFER_ESTIMATED_MIN), `${from} -> ${to}: leaving ${option.departureTime} it reaches the pole ${margin} min before the ${bus?.line?.number}`);
    }
    const paths: WalkPaths = {};
    for (const { option } of options) for (const [a, b] of walkHopsOf(option, origin, destination)) paths[walkHopKey(a, b)] = await routeOnFoot(a, b);
    const fix = (plan: RoutePlanResult) => correctionFor(plan, ends, paths);
    const rides = (plan: RoutePlanResult) => plan.segments.some((seg) => seg.type === 'bus');
    const rows = rankMeasured(options, fix).map(({ option }) => ({ rides: rides(option), ...withMeasuredWalk(option, fix(option)) }));
    if (options.some(({ option }) => fix(option).before > 0)) moved++;
    // Three hours ahead there is time to leave sooner: no bus is out of reach for a longer walk.
    assert(rows.every((row) => row.reachable), `${from} -> ${to} by ${formatMinutes(by)}: a bus three hours off reads as missed`);
    assert(rows.every((row) => row.rides || !row.lateBy), `${from} -> ${to} by ${formatMinutes(by)}: walking it all, measured longer, is set off on no sooner`);
    const [first] = rows;
    assert(!first.lateBy && parseTimeToMinutes(first.arrival) <= by, `${from} -> ${to}: asked for ${formatMinutes(by)}, the first answer arrives ${first.arrival}`);
    const inTime = rows.filter((row) => row.rides && !row.lateBy).map((row) => parseTimeToMinutes(row.departure));
    assert(parseTimeToMinutes(first.departure) >= Math.max(...inTime), `${from} -> ${to} by ${formatMinutes(by)}: the first answer leaves ${first.departure}, and a bus on offer at ${formatMinutes(Math.max(...inTime))}`);
  }
  assert(moved > 0, 'no walk in the sample measures longer than its estimate any more, so this check proves nothing');

  // The walk at the far end can still make it late, and that is said and goes last.
  const tight = { departureTime: '23:20', arrivalTime: '23:48', durationMinutes: 28, slackMinutes: 100, arriveBy: 23 * 60 + 50, isServiceActive: true, segments: [{ type: 'bus' }] } as unknown as RoutePlanResult;
  assert(withMeasuredWalk(tight, { before: 0, after: 14 }).lateBy === 12, `arriving 00:02 for 23:50 reads ${JSON.stringify(withMeasuredWalk(tight, { before: 0, after: 14 }))}`);
  assert(withMeasuredWalk({ ...tight, arriveBy: 10, arrivalTime: '23:58' }, { before: 0, after: 2 }).lateBy === 0, 'arriving at midnight for 00:10 reads late');
  const pair = [tight, { ...tight, departureTime: '23:00', arrivalTime: '23:20', durationMinutes: 20 }].map((option, idx) => ({ option, idx }));
  assert(rankMeasured(pair, (plan) => ({ before: 0, after: plan === tight ? 14 : 0 }))[0].idx === 1, 'a bus that gets there after the time asked heads one that does not');
  for (const lang of LANGS) assert(translations(lang).planner.lateWalk.trim().length > 0, `${lang}: nothing to say it with`);
  // Ranked on the departure each row prints: a longer walk to the first bus puts it behind the second.
  const close = [{ ...tight, departureTime: '23:05', arrivalTime: '23:30' }, { ...tight, departureTime: '23:02', arrivalTime: '23:30' }].map((option, idx) => ({ option, idx }));
  assert(rankMeasured(close, (plan) => ({ before: plan === close[0].option ? 6 : 0, after: 0 }))[0].idx === 1, 'the row that leaves 22:59 heads the one that leaves 23:02');
  // For 00:30, leaving at 00:05 is later than at 23:50, whatever the clocks read.
  const [eve, night] = ['23:50', '00:05'].map((departureTime) => ({ ...tight, departureTime, arrivalTime: '00:25', durationMinutes: 20, arriveBy: 30 }) as RoutePlanResult);
  assert(byRank(night, eve) < 0 && byRank(eve, night) > 0, 'for 00:30, leaving the evening before counts as the later');
  // The day goes with the clock it is printed beside.
  assert(withMeasuredWalk({ ...night, departureTime: '00:00', daysAhead: 1 }, { before: 2, after: 0 }).daysAhead === 0, 'a walk for 00:30 set off on at 23:58 is tomorrow’s');

  // Walking it all has no bus to miss: with no time left to set off sooner, it arrives later.
  const [campus, magoi] = ['Intercentros Campus Universitario USC', 'Avenida de Magoi'].map((name) => ({ ...resolveLocationQuery(name)!, name }));
  const onFoot = planTrips(campus.name, magoi.name, { now: new Date(2026, 10, 24, 22, 20), arriveBy: 22 * 60 + 48 }).find((plan) => plan.segments.every((seg) => seg.type === 'walk'))!;
  const walked = { [walkHopKey([campus.lat, campus.lng], [magoi.lat, magoi.lng])]: await routeOnFoot([campus.lat, campus.lng], [magoi.lat, magoi.lng]) };
  const walk = withMeasuredWalk(onFoot, correctionFor(onFoot, { origin: campus, destination: magoi }, walked));
  assert(walk.reachable && !walk.lateBy && walk.arrival === '22:48' && walk.durationMinutes === 28, `a walk there in time reads ${JSON.stringify(walk)}`);

  // The walk between two buses moves no arrival: the second leaves when it leaves, or is missed.
  const [a, b, c, d] = [0, 1, 2, 3].map((i) => BUS_STOPS[i * 40]);
  const twoBuses = { ...tight, departureTime: '10:00', arrivalTime: '10:40', arriveBy: 11 * 60, segments: [{ type: 'bus', fromStop: a, toStop: b, departureTime: '10:00', arrivalTime: '10:10' }, { type: 'bus', fromStop: c, toStop: d, departureTime: '10:20', arrivalTime: '10:40' }] } as unknown as RoutePlanResult;
  const between = (minutes: number) => correctionFor(twoBuses, { origin: { ...a }, destination: { ...d } }, { [walkHopKey([b.lat, b.lng], [c.lat, c.lng])]: { path: [], meters: 0, minutes } });
  const made = withMeasuredWalk(twoBuses, between(9));
  assert(made.reachable && made.arrival === '10:40', `a change made in time reads ${JSON.stringify(made)}`);
  assert(!withMeasuredWalk(twoBuses, between(13)).reachable, 'a change that takes longer than there is is offered');
});

await okAsync('the steps of an answer add up to its heading once the walks are measured', async () => {
  // The heading said "18 min · 1,3 km" and the step under it 14 min and 980 m: the straight line's.
  const ends = (from: string, to: string) => ({ origin: { ...resolveLocationQuery(from)!, name: from }, destination: { ...resolveLocationQuery(to)!, name: to } });
  let moved = 0;
  for (const [from, to, arriveBy] of [['Praza Bretaña', 'Benigno Rivera (H. Ferreiro)'], ['Avenida de Magoi', 'Rúa da Raiña'], ['Intercentros Campus Universitario USC', 'Avenida de Magoi', 14 * 60], ['Fonte dos Ranchos', 'Hospital Lucus Augusti (HULA)']] as const) {
    const at = ends(from, to);
    for (const plan of planTrips(from, to, { now: new Date(2026, 9, 14, 12, 10), ...(arriveBy && { arriveBy }) }).slice(0, 4)) {
      const paths: WalkPaths = {};
      for (const [a, b] of walkHopsOf(plan, at.origin, at.destination)) paths[walkHopKey(a, b)] = await routeOnFoot(a, b);
      const steps = measuredSteps(plan, at, paths);
      const shown = withMeasuredWalk(plan, correctionFor(plan, at, paths));
      const walks = steps.filter((s) => s.type === 'walk');
      const said = JSON.stringify([shown.departure, shown.arrival, steps.map((s) => [s.type, s.departureTime, s.arrivalTime, s.durationMinutes, s.walkMeters])]);
      if (steps[0].type === 'walk') assert(steps[0].departureTime === shown.departure, `${from} -> ${to}: the first step does not set off with the heading: ${said}`);
      if (steps.at(-1)!.type === 'walk') assert(steps.at(-1)!.arrivalTime === shown.arrival, `${from} -> ${to}: the last step does not arrive with the heading: ${said}`);
      for (const s of walks) assert((parseTimeToMinutes(s.arrivalTime!) - parseTimeToMinutes(s.departureTime!) + 1440) % 1440 === s.durationMinutes, `${from} -> ${to}: a walk's clocks are not its minutes: ${said}`);
      assert(steps.every((s) => s.durationMinutes > 0), `${from} -> ${to}: a step of no minutes: ${said}`);
      if (walks.some((s, i) => s.walkMeters !== plan.segments.filter((p) => p.type === 'walk')[i].walkMeters)) moved++;
      assert.deepStrictEqual(measuredSteps(plan, at, {}), plan.segments, 'with no walk measured the steps are not the plan\'s own');
    }
  }
  assert(moved > 4, `only ${moved} answers had a walk the router measured otherwise, so this checks little`);
});

ok('a time to be there by is held to across midnight', () => {
  // The arrival was compared by its clock, so a walk ending at 00:30 was before 23:50: asked at
  // 23:00 for 23:50, the one answer was to set off at 23:50. And a deadline just past midnight
  // was looked for from midnight on: at 23:30 nothing got anybody anywhere by 00:30.
  const [from, to] = ['Praza Maior / Concello de Lugo', 'Hospital Lucus Augusti (HULA)'];
  const asked = (hour: number, minute: number, arriveBy: number) => planTrips(from, to, { now: new Date(2026, 10, 24, hour, minute), arriveBy });
  for (const [hour, minute, by] of [[23, 0, 23 * 60 + 50], [21, 0, 23 * 60 + 30], [20, 0, 23 * 60 + 50]] as const) {
    const plans = asked(hour, minute, by);
    assert(plans.length > 0, `asked at ${hour}:00 for ${formatMinutes(by)}, nothing gets there`);
    for (const plan of plans) assert(parseTimeToMinutes(plan.departureTime) + plan.durationMinutes <= by, `asked for ${formatMinutes(by)}, ${plan.departureTime}-${plan.arrivalTime} is offered`);
  }
  assert(asked(23, 30, 23 * 60 + 50).length === 0, 'twenty minutes were enough to walk to the HULA');
  const tonight = asked(23, 30, 30);
  assert(tonight.length === 1 && tonight[0].daysAhead === 0 && tonight[0].arrivalTime === '00:30', `asked at 23:30 for 00:30: ${tonight.map((p) => `${p.departureTime}-${p.arrivalTime} in ${p.daysAhead} day(s)`).join(', ') || 'nothing'}`);
  // Setting off after midnight for it is tomorrow's.
  const [near] = planTrips(from, 'Praza de Santo Domingo', { now: new Date(2026, 10, 24, 23, 30), arriveBy: 30 });
  assert(near.daysAhead === 1 && near.departureTime.startsWith('00:'), `a walk of minutes for 00:30 sets off ${near.departureTime} in ${near.daysAhead} day(s)`);
});

await okAsync('from the pole its bus leaves from, no walk is in the way of a trip', async () => {
  // The first hop walked was taken for the walk to the bus, and from the bus's own pole there is
  // none: the first hop is the one at the far end. A walk measured twelve minutes longer at As
  // Termas said "on foot you will not make this bus" to somebody standing at it, on 64 of 465
  // plans, and that walk was handed to the planner as the way to the pole when it asked again.
  let sampled = 0;
  for (let i = 0; i < 40; i++) {
    const stop = BUS_STOPS[(i * 53) % BUS_STOPS.length];
    const origin = resolveLocationQuery(stop.name);
    const destination = resolveLocationQuery('Centro Comercial As Termas');
    assert(origin && destination, `${stop.name}: one of the ends is not in the dataset`);
    const ends = { origin: { ...origin, name: stop.name }, destination: { ...destination, name: 'As Termas' } };
    for (const plan of planTrips(stop.name, 'Centro Comercial As Termas', { now: new Date(2026, 10, 24, 10, 0) }).slice(0, 4)) {
      const boarded = plan.segments.find((seg) => seg.type === 'bus')?.fromStop;
      if (boarded?.lat !== origin.lat || boarded.lng !== origin.lng) continue;
      const hops = walkHopsOf(plan, origin, destination);
      const paths: WalkPaths = {};
      for (const [a, b] of hops) paths[walkHopKey(a, b)] = await routeOnFoot(a, b);
      const fix = correctionFor(plan, ends, paths);
      if (fix.after > 0) sampled++;
      assert(fix.before === 0 && withMeasuredWalk(plan, fix).reachable, `from ${stop.name}, boarding there, the walk to the bus is ${fix.before} min longer than none`);
      assert(hopFromOrigin(hops, origin) === undefined, `from ${stop.name}, boarding there, the walk at the far end reads as the walk to the bus`);
    }
  }
  assert(sampled > 0, 'no walk at the far end measures longer than its estimate any more, so this check proves nothing');
});

await okAsync('walking up a hill costs more than walking down it', async () => {
  // OpenStreetMap has no elevation; until the IGN model was added every walk cost the same
  // both ways, and the climb from the river to the old town is about ninety metres.
  const graph = JSON.parse(
    read('src/data/walk-network.json'),
  ) as { junctions: number[]; heights?: number[] };

  const junctionCount = graph.junctions.length / 2;
  assert(graph.heights, 'the graph carries no heights; run pnpm run data:elevation');
  assert(graph.heights!.length === junctionCount, `${graph.heights!.length} heights for ${junctionCount} junctions`);

  // Delta-coded like the coordinates. Anything outside the city's 357-700 m is a height map
  // read wrong, which puts hills in the wrong places silently.
  let running = 0;
  let low = Infinity;
  let high = -Infinity;
  for (const delta of graph.heights!) {
    running += delta;
    low = Math.min(low, running);
    high = Math.max(high, running);
  }
  assert(low > 300 && low < 400, `the lowest junction is at ${low} m`);
  assert(high > 600 && high < 900, `the highest junction is at ${high} m`);

  // The climb charged is along the street, not the difference between its ends: 3,119 edges
  // hide some climb and 292 hide ten metres, and they would all go flat again silently.
  const withAscent = JSON.parse(
    read('src/data/walk-network.json'),
  ) as { edges: number[]; heights: number[]; up?: number[]; down?: number[] };

  assert(withAscent.up && withAscent.down, 'the graph carries no per-edge ascent');

  // Walk the edge records to pair each edge with its two junctions.
  const junctionHeight: number[] = [];
  let climbing = 0;
  for (const delta of withAscent.heights) {
    climbing += delta;
    junctionHeight.push(climbing);
  }
  let at = 0;
  let edgeIndex = 0;
  let hiddenClimbs = 0;
  while (at < withAscent.edges.length) {
    const a = withAscent.edges[at];
    const b = withAscent.edges[at + 1];
    const shape = withAscent.edges[at + 4];
    const rise = junctionHeight[b] - junctionHeight[a];
    const climbsUp: number = withAscent.up![edgeIndex];
    const climbsDown: number = withAscent.down![edgeIndex];

    assert(climbsUp >= 0 && climbsDown >= 0, `edge ${edgeIndex} climbs a negative amount`);
    // Up must cost more than down over rises big enough for the noise filter not to be the
    // whole story; the two are not exactly the height difference apart.
    if (Math.abs(rise) >= 5) {
      assert(Math.sign(climbsUp - climbsDown) === Math.sign(rise), `edge ${edgeIndex} rises ${rise} m but costs ${climbsUp} m up against ${climbsDown} m down`);
    }
    if (rise <= 0 && climbsUp > 0) hiddenClimbs++;
    at += 5 + shape * 2;
    edgeIndex++;
  }
  assert(hiddenClimbs > 100, `only ${hiddenClimbs} edges climb over level ends; the profile is not being read`);

  const ponte = LUGO_LANDMARKS.find((l) => l.name.includes('Ponte Romana'))!;
  const praza = LUGO_LANDMARKS.find((l) => l.name.includes('Praza Maior'))!;
  const up = await routeOnFoot([ponte.lat, ponte.lng], [praza.lat, praza.lng]);
  const down = await routeOnFoot([praza.lat, praza.lng], [ponte.lat, ponte.lng]);
  assert(up && down, 'no route between the bridge and the square');

  // Once a climb costs something the cheapest way up is not the cheapest way down, so the
  // two are held within a few per cent rather than pinned to the metre.
  const spread = Math.abs(up!.meters - down!.meters) / Math.max(up!.meters, down!.meters);
  assert(spread < 0.1, `${up!.meters} m up against ${down!.meters} m down is a different trip, not a different way up`);
  assert(up!.minutes > down!.minutes, `${up!.minutes} min up the hill against ${down!.minutes} min down it`);
});

ok('an itinerary has no minutes belonging to nothing', () => {
  // The transfer buffer was in the clock but in no segment: a bus arriving at 16:52 above a
  // wait starting at 16:56. It hid a worse thing: a wait starting at the buffered minute put
  // its ends backwards and a next-morning connection passed as a one-minute change.
  const points = [...BUS_STOPS.slice(0, 60).map((s) => s.name), ...LUGO_LANDMARKS.map((l) => l.name)];
  let seed = 987654321;
  const roll = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);

  // Two fixed clocks: read off the real one, the third defect only existed in the minutes
  // before certain departures, so the check was green almost always and red for somebody else.
  const CLOCKS = [7 * 60 + 32, 13 * 60 + 40];

  // The pair that had it: two poles the timetable puts the bus at in the same minute, so the
  // leg printed "07:36 -> 07:36" above "1 min".
  const pairs: [string, string][] = [['Rúa industria (T. Pereira)', 'Rúa Industria (Sum. La Ronda)']];
  for (let i = 0; i < 120; i++) {
    const from = points[Math.floor(roll() * points.length)];
    const to = points[Math.floor(roll() * points.length)];
    if (from !== to) pairs.push([from, to]);
  }

  let options = 0;
  for (const minutes of CLOCKS) {
    const now = new Date(2026, 8, 9, Math.floor(minutes / 60), minutes % 60, 0, 0);
    for (const [from, to] of pairs) {
    for (const plan of planTrips(from, to, { lang: 'gl', now }).slice(0, 3)) {
      options++;
      const trip = `${from} -> ${to}`;

      const legs = plan.segments.reduce((n, s) => n + (s.durationMinutes ?? 0), 0);
      assert(legs === plan.durationMinutes, `${trip}: legs add to ${legs} min, the trip says ${plan.durationMinutes}`);

      // And each leg hands over to the next on the same minute, so there is nowhere for a
      // minute to hide even when the totals happen to agree.
      for (let k = 1; k < plan.segments.length; k++) {
        const ends = plan.segments[k - 1].arrivalTime;
        const starts = plan.segments[k].departureTime;
        assert(ends === starts, `${trip}: a ${plan.segments[k - 1].type} leg ends ${ends}, the next starts ${starts}`);
      }

      // No leg runs backwards. This is what the day-wrap was papering over.
      for (const s of plan.segments) {
        if (!s.departureTime || !s.arrivalTime) continue;
        const span = parseTimeToMinutes(s.arrivalTime) - parseTimeToMinutes(s.departureTime);
        assert(span >= 0 || span + 1440 === (s.durationMinutes ?? 0), `${trip}: a ${s.type} leg runs ${s.departureTime} to ${s.arrivalTime}`);
      }
    }
    }
  }
  assert(options > 400, `only ${options} options planned; the check is not checking`);
});

console.log('\nbasemap style');

/**
 * The two style files in src/data are generated by tools/buildMapStyle.ts. What follows is
 * the set of claims they make, each of which has been false at some point.
 */
const mapStyles = () => {
  return {
    light: JSON.parse(read('src/data/map-style-light.json')),
    dark: JSON.parse(read('src/data/map-style-dark.json')),
  } as Record<string, { version: number; sprite: string; glyphs: string; sources: Record<string, { attribution?: string }>; layers: { id: string; type: string; paint?: Record<string, unknown> }[] }>;
};

/** Relative luminance of #rrggbb, and the WCAG ratio between two of them. */
const relLum = (hex: string): number => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const f = (v: number) => (v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4));
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
};
const contrast = (a: string, b: string): number => {
  const [hi, lo] = [relLum(a), relLum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

ok('the basemap style is still ours, and still credits who it came from', () => {
  for (const [theme, style] of Object.entries(mapStyles())) {
    assert(style.version === 8, `${theme}: style version is ${style.version}`);
    assert(style.layers.length > 40, `${theme}: only ${style.layers.length} layers survived`);

    // Tiles, sprites and glyphs are beside the page, in public/map: the policy in
    // src/security/csp.ts admits no host to ask for them, and nobody is told what is looked at.
    assert(!/https?:/.test(JSON.stringify([style.sprite, style.glyphs, Object.values(style.sources).map(({ attribution: _, ...source }) => source)])), `${theme}: the style names another host, which the policy would block`);
    // Their terms ask for the credit and the file carries it as well as the map control,
    // so a style lifted out of here on its own still says where it came from.
    for (const [name, source] of Object.entries(style.sources)) {
      const credit = source.attribution ?? '';
      for (const owed of ['OpenFreeMap', 'OpenMapTiles', 'openstreetmap.org/copyright']) {
        assert(credit.includes(owed), `${theme}: source ${name} does not credit ${owed}`);
      }
    }
  }
});

ok('every tile, letter and icon a map can ask for is here', () => {
  // The map's files are this site's since a blocker's list stopped the host they came from. One
  // that is missing is a hole in the map, or a name that never draws, and nothing else says so.
  const tile = (key: string) => {
    const file = at('public', 'map', 'tiles', `${key}.pbf`);
    return existsSync(file) ? readFileSync(file) : null;
  };
  const stamp = JSON.parse(read('src/data/map-tiles.json')) as { version: string; tiles: number; bytes: number };
  assert(stamp.version && stamp.tiles === TILES.length, `the stamp says ${stamp.tiles} tiles of «${stamp.version}», and a map can ask for ${TILES.length}`);
  assert.equal(JSON.parse(read('public/map/version.json')).version, stamp.version, 'the run the site says its tiles are from is not the one they are');
  // A renewal that keeps failing keeps the old ones: the Monday job says so past fifty days.
  const run = '20261122_124456_pt';
  assert(tilesRenewalDue(run, new Date('2027-01-11T12:00:00Z')) === null, 'the tiles are called old at fifty days');
  assert(tilesRenewalDue(run, new Date('2027-01-12T12:00:00Z'))?.includes('51 days'), 'nothing is said of tiles fifty-one days old');
  assert(tilesRenewalDue('latest', new Date('2027-01-12T12:00:00Z')), 'tiles of no known day are not asked about');
  assert.equal(unfit(tile, stamp.bytes), null);
  // Torn, short or with a letter nobody kept, they are not put in place.
  assert(/missing/.test(unfit((key) => (key === TILES[7] ? null : tile(key)), stamp.bytes) ?? ''), 'a set with a tile missing is put in place');
  assert(/bytes/.test(unfit(tile, stamp.bytes * 2) ?? ''), 'a set half the size of the last is put in place');
  for (const [theme, style] of Object.entries(mapStyles())) {
    const source = style.sources.openmaptiles as unknown as { minzoom: number; maxzoom: number; bounds: number[] };
    assert.deepEqual([source.minzoom, source.maxzoom, source.bounds], [TILE_ZOOMS.min, TILE_ZOOMS.max, AROUND_LUGO.flat()], `${theme}: the style asks for tiles other than the ones kept`);
    for (const { layout } of style.layers as { layout?: Record<string, unknown> }[]) {
      for (const face of (layout?.['text-font'] as string[] | undefined) ?? []) {
        for (const range of RANGES) assert(existsSync(at('public', 'map', 'fonts', face, `${range}.pbf`)), `${theme}: ${face} ${range} is not kept`);
      }
    }
  }
  for (const sprite of ['sprite', 'sprite@2x']) {
    const icons = JSON.parse(read(`public/map/${sprite}.json`)) as Record<string, unknown>;
    for (const kind of ['hospital', 'railway', 'bus', 'town_hall', 'place_of_worship', 'museum', 'park', 'attraction', 'doctors', 'swimming', 'stadium', 'school', 'police', 'library', 'cemetery', 'shop', 'grocery', 'theatre']) assert(icons[kind], `${sprite} has no icon for a ${kind}`);
    assert(existsSync(at('public', 'map', `${sprite}.png`)), `${sprite}.png is not kept`);
  }
});

ok('every place the map draws by name is in its tiles', () => {
  // The health centres and the public services are drawn by name, since their kind also takes in
  // the private clinics and the towns around. A name OSM changes would drop its place from the
  // map with nothing said; the lists in tools/buildMapStyle.ts are to follow it instead.
  const names = new Set<string>();
  for (const key of TILES.filter((k) => k.startsWith(`${TILE_ZOOMS.max}/`))) {
    const [z, x, y] = key.split('/').map(Number);
    for (const p of decodePoints(readFileSync(at('public', 'map', 'tiles', `${key}.pbf`)), z, x, y)) if (p.layer === 'poi' && p.properties.name) names.add(String(p.properties.name));
  }
  const listed = (e: unknown): string[] => (Array.isArray(e) ? (e[0] === 'literal' && Array.isArray(e[1]) ? e[1] : e.flatMap(listed)) : []);
  for (const [theme, style] of Object.entries(mapStyles())) {
    const wanted = (style.layers as { id: string; filter?: unknown }[]).filter((l) => l.id.startsWith('urbanos_landmarks')).flatMap((l) => listed(l.filter));
    assert(wanted.length > 40, `${theme}: only ${wanted.length} places named; the check is not checking`);
    const gone = wanted.filter((n) => !names.has(n));
    assert.deepEqual(gone, [], `${theme}: the tiles have no place called ${gone.join(', ')}`);
  }
});

ok('no layer asks the sprite for an image it does not have', () => {
  // The published dark style names a sprite pattern the sprite does not have, so every load
  // logged an error and the woods came out unpainted. The generator deletes it; it stays gone.
  for (const [theme, style] of Object.entries(mapStyles())) {
    for (const layer of style.layers) {
      assert(!('fill-pattern' in (layer.paint ?? {})), `${theme}: ${layer.id} paints with a fill-pattern, which this sprite cannot supply`);
    }
  }
});

ok('the street names stay at every zoom, in both themes', () => {
  // They faded out from 15 to 16.5 to leave room for the stop names, and a reader who zoomed
  // in to find a stop lost the name of the street it was on. The two published styles name
  // their layers differently, and the fade once applied to the dark map only, so each
  // theme's own layers are named here.
  const styles = mapStyles();
  const stays = (theme: string, ids: string[]) => {
    const byId = new Map(styles[theme].layers.map((l) => [l.id, l as typeof l & { maxzoom?: number }]));
    for (const id of ids) {
      const layer = byId.get(id);
      assert(layer, `${theme}: there is no layer called ${id}; the published style renamed it`);
      assert(!('text-opacity' in (layer!.paint ?? {})), `${theme}: ${id} has a text-opacity again, which is how the names were faded out`);
      assert((layer!.maxzoom ?? 24) > 18, `${theme}: ${id} stops before the map's last zoom, 18`);
    }
  };
  stays('dark', ['highway_name_other', 'highway_name_motorway']);
  stays('light', ['highway-name-minor', 'highway-name-major', 'highway-name-path']);
});

ok('nothing in the dark basemap competes with the line drawn on top of it', () => {
  const dark = mapStyles().dark;
  const byId = new Map(dark.layers.map((l) => [l.id, l]));
  const colour = (id: string, property: string): string => {
    const value = byId.get(id)?.paint?.[property];
    assert(typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value), `${id}: ${property} is ${String(value)}`);
    return value as string;
  };

  const ground = colour('background', 'background-color');

  // The routes are 6 px polylines with no casing, so only the gap between a line's colour and
  // the street keeps it visible; a raster-era brightness filter once left the faintest at
  // 1.15. The floor is 1.45 because the 11 sits at 1.46 and its badge needs 4.5:1 on it.
  for (const street of ['highway_minor', 'highway_major_inner', 'highway_motorway_inner']) {
    const under = colour(street, 'line-color');
    for (const line of BUS_LINES) {
      const ratio = contrast(line.color, under);
      assert(ratio >= 1.45, `line ${line.number} (${line.color}) is ${ratio.toFixed(2)} against ${street} (${under})`);
    }
  }

  // And the ladder underneath, so a park does not read as a block and a block does not
  // read as the ground. Each step was measured in the browser, not chosen.
  const steps: [string, string, number][] = [
    ['building', 'fill-color', 1.12],
    ['landcover_wood', 'fill-color', 1.12],
    ['landuse_park', 'fill-color', 1.12],
  ];
  for (const [id, property, least] of steps) {
    const ratio = contrast(colour(id, property), ground);
    assert(ratio >= least, `${id} is ${ratio.toFixed(2)} over the ground, which reads as the ground`);
  }

  // Labels are held to the text bar instead, because a label is there to be read.
  for (const id of ['highway_name_other', 'place_town', 'place_city', 'water_name']) {
    const ratio = contrast(colour(id, 'text-color'), ground);
    assert(ratio >= 4.5, `${id} writes at ${ratio.toFixed(2)} over the ground`);
  }
});

ok('the light basemap draws blocks rather than outlines', () => {
  // Published, a building's fill was 1.08 over the ground and its outline 1.24, so every
  // footprint was a wireframe and the town was the colour of the fields; both are checked.
  const light = mapStyles().light;
  const byId = new Map(light.layers.map((l) => [l.id, l]));
  const paint = (id: string, property: string): string => {
    const value = byId.get(id)?.paint?.[property];
    assert(typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value), `${id}: ${property} is ${String(value)}`);
    return value as string;
  };

  const ground = 'rgb(242,243,240)' === String(byId.get('background')?.paint?.['background-color'])
    ? '#f2f3f0'
    : String(byId.get('background')?.paint?.['background-color']);
  assert(/^#[0-9a-f]{6}$/i.test(ground), `the light ground is ${ground}, which this cannot measure`);

  const fill = paint('building', 'fill-color');
  assert(paint('building', 'fill-outline-color') === fill, 'a light building is outlined in a different colour from its fill, so a block reads as linework');
  const step = contrast(fill, ground);
  assert(step >= 1.15, `a light building is ${step.toFixed(2)} over the ground, which reads as the ground`);

  // And the ink still clears the bar non-text contrast asks for over that heavier mass.
  for (const line of BUS_LINES) {
    const ratio = contrast(line.color, fill);
    assert(ratio >= 3, `line ${line.number} (${line.color}) is ${ratio.toFixed(2)} over a light building`);
  }
});

ok('what the basemap left out stays out', () => {
  // DECIDIDO.md: the one-way arrows went in both themes (nobody reading this is driving, and
  // they land where the stop labels need the room); the light residential wash went, and
  // the dark one stays capped at zoom 9, as buildMapStyle.ts says. A re-derived style from
  // a new upstream would bring either back without a word.
  for (const [theme, style] of Object.entries(mapStyles())) {
    const oneWay = style.layers.filter((l) => /oneway/.test(l.id)).map((l) => l.id);
    assert(oneWay.length === 0, `${theme}: one-way arrows are back (${oneWay.join(', ')})`);
  }
  const { light, dark } = mapStyles();
  assert(!light.layers.some((l) => l.id === 'landuse_residential'), 'light: the residential wash is back over the neighbourhoods');
  const residential = dark.layers.find((l) => l.id === 'landuse_residential') as { maxzoom?: number } | undefined;
  assert(!residential || (residential.maxzoom ?? 24) <= 9, `dark: the residential fill reaches zoom ${residential?.maxzoom ?? 'any'}, past the 9 it is capped at`);
});

await okAsync('what the planner remembers never changes what it answers', async () => {
  // The planner keeps what depends on the network alone per stop, and which bus a question
  // lands on while `now` is one instant: "arrive by" went from 1.6 s to 0.6 s on this machine
  // and a tap from 12.4 s to 5.1 s on the throttled phone. A remembered answer handed to the
  // wrong question is a plan that reads perfectly, passes every invariant, and is worse: one
  // key missing its direction of travel changed 168 of 187 answers and no other check failed.
  // So each answer is compared with a copy of the planner that has remembered nothing, asked
  // first, against this one after the reverse questions and other instants filled it.
  const copy = 'fresh'; // a query string makes it another module, with nothing remembered
  const fresh = ((await import(`../src/utils/planner.ts?${copy}`)) as { planTrips: typeof planTrips }).planTrips;
  const at = new Date(2026, 8, 30, 8, 0);
  const pairs = [0, 1, 2, 3, 4, 5].map((i) => [BUS_STOPS[(i * 53) % BUS_STOPS.length].name, BUS_STOPS[(i * 97 + 29) % BUS_STOPS.length].name]);
  const ask = (plan: typeof planTrips, [from, to]: string[]) => JSON.stringify([plan(from, to, { now: at }), plan(from, to, { now: at, arriveBy: 9 * 60 + 30 })]);
  const clean = pairs.map((pair) => ask(fresh, pair));
  for (const [from, to] of pairs) {
    planTrips(to, from, { now: at });
    planTrips(to, from, { now: new Date(2026, 9, 4, 18, 0), lang: 'en' });
  }
  pairs.forEach((pair, i) => assert(ask(planTrips, pair) === clean[i], `${pair[0]} -> ${pair[1]} is answered differently once other questions have been asked`));
});

ok('the planner calls a departure official only when its own run prints that stop', () => {
  // The board had been fixed for exactly this; getNextLineDeparture, which the planner and
  // the ride ask, still asked the whole direction. On a weekday 485 of 16,468 departures --
  // the headway-filled runs of the 2 among them -- came back HORARIO OFICIAL.
  const monday = new Date(2026, 8, 28, 6, 0, 0);
  for (const line of BUS_LINES) {
    line.directions.forEach((direction, d) => {
      const runs = buildRuns(line, d, BUS_STOPS, dayKind(monday));
      direction.stops.forEach((stopId, i) => {
        if (i === direction.stops.length - 1) return;
        for (const run of runs) {
          // Where it is not to be boarded, the answer is another day's.
          if (i >= run.to || !Number.isFinite(run.minutesByStopIndex[i])) continue;
          const dep = getNextLineDeparture('gl', line, direction.id, stopId, Math.round(run.minutesByStopIndex[i]), monday);
          if (dep.precision !== 'published') continue;
          const leaving = runs.filter((r) => Math.round(r.minutesByStopIndex[i]) === dep.departureMinutes);
          assert(leaving.some((r) => r.publishedStopIndices.includes(i)), `${line.number}/${direction.id} ${stopId} at ${formatMinutes(dep.departureMinutes)} is labelled official and no run printing that stop leaves then`);
        }
      });
    });
  }
});

ok('past the last bus, the next one comes from the timetable of the day it runs, and says which day', () => {
  // Rolling over moved today's first run to tomorrow: on a Friday night 664 of the 1,136
  // departures offered for Saturday were wrong, 398 of them on lines that do not run on
  // Saturdays at all.
  const friday = new Date(2026, 9, 2, 23, 30, 0);
  assert(friday.getDay() === 5, 'the probe date is not a Friday');
  const onDay = (ahead: number) => {
    const day = new Date(friday);
    day.setDate(day.getDate() + ahead);
    return dayKind(day);
  };
  for (const line of BUS_LINES) {
    line.directions.forEach((direction, d) => {
      direction.stops.forEach((stopId, i) => {
        if (i === direction.stops.length - 1) return;
        // Every run ends here, or before: the 5DS goes no further than the old hospital on its way back.
        if (!buildRuns(line, d, BUS_STOPS, 'laborable').some((r) => r.to > i)) return;
        const dep = getNextLineDeparture('gl', line, direction.id, stopId, 23 * 60 + 30, friday);
        if (dep.isServiceActive) return;
        const firstAt = (ahead: number) =>
          lineRunsOn(line, onDay(ahead)) ? buildRuns(line, d, BUS_STOPS, onDay(ahead)).filter((r) => r.to > i).map((r) => r.minutesByStopIndex[i]).filter(Number.isFinite).sort((a, b) => a - b)[0] : undefined;
        for (let ahead = 1; ahead < dep.daysAhead; ahead++) assert(firstAt(ahead) === undefined, `${line.number}/${direction.id} ${stopId} skips ${ahead} day(s) ahead, when it does run`);
        const first = firstAt(dep.daysAhead);
        assert(first !== undefined, `${line.number} is offered ${dep.daysAhead} day(s) ahead, a day it does not run at ${stopId}`);
        assert(formatMinutes(first!) === formatMinutes(dep.departureMinutes), `${line.number}/${direction.id} ${stopId}: offered ${formatMinutes(dep.departureMinutes)}, that day's first is ${formatMinutes(first!)}`);
        assert(Math.floor(dep.departureMinutes / (24 * 60)) === dep.daysAhead, 'the day it names and the minute it returns disagree');
      });
    });
  }
  // The notice names the day: "07:00" alone was read as the next morning whichever it was.
  // That Monday is San Froilán, Lugo's own holiday, so a weekday-only line is next on Tuesday.
  const weekdayOnly = BUS_LINES.find((l) => l.services.every((p) => p.days.length === 1 && p.days[0] === 'laborable'))!;
  const dir = weekdayOnly.directions[0];
  const tuesday = getNextLineDeparture('gl', weekdayOnly, dir.id, dir.stops[0], 23 * 60 + 30, friday);
  assert(tuesday.daysAhead === 4 && dayWord('gl', 4, friday) === 'o martes' && (tuesday.serviceNotice ?? '').includes('o martes'), `the notice for Tuesday's bus does not say Tuesday: "${tuesday.serviceNotice}"`);
  assert(dayWord('gl', 3, friday) === 'o luns' && dayWord('es', 1, friday) === 'mañana' && dayWord('en', 0, friday) === '', 'the day words are wrong');
});

ok('asked before midnight, a walk that ends past it does not make tomorrow a running service', () => {
  // From 28 Sep "rolled over" was counted from the minute the walk to the pole ended, so a walk
  // past midnight made the next morning's first bus a running one. At 23:50 the planner then
  // headed with a fifteen-minute walk to Sindicatos for the 07:15 1.1, which passes Praza Bretaña
  // at 07:11, and walking there tonight was not among the options at all; on 15 Sep it led them.
  const night = new Date(2026, 9, 15, 23, 50);
  const plans = planTrips('Praza Bretaña', 'Benigno Rivera (H. Ferreiro)', { now: night });
  assert(plans[0]?.segments.every((seg) => seg.type === 'walk'), `at 23:50 the first answer is ${plans[0]?.departureTime}, not the walk that gets there tonight`);
  const direct = plans.map((p) => p.segments.filter((seg) => seg.type === 'bus')).filter((legs) => legs.length === 1 && legs[0].line?.number === '1.1');
  assert(direct.length > 0 && direct.every(([leg]) => leg.fromStop?.name === 'Praza Bretaña'), `the 1.1 straight there is boarded at ${direct.map(([leg]) => leg.fromStop?.name).join(', ')}, a walk away from the pole it passes first`);
  for (const plan of sampleTrips(night)) assert(!plan.daysAhead || !plan.isServiceActive, `a trip that sets off tomorrow at ${plan.departureTime} was counted as running tonight`);
});

ok('a time already gone today is asked of tomorrow, and the answer says tomorrow', () => {
  // Read as this morning: asked at 21:00, «chegar antes das 08:30» answered nothing at all, "no
  // departure gets you there in time", and «saír ás 08:00» on a Friday night offered Friday's
  // 08:00 arriving 08:35, a bus Saturday does not run, with no day said and «Vou nesta» on it.
  const friday = new Date(2026, 10, 6, 21, 0);
  const saturday = new Date(2026, 10, 7, 7, 30);
  assert(friday.getDay() === 5 && saturday.getDay() === 6, 'the probe dates are not a Friday and a Saturday');
  const times = (plans: ReturnType<typeof planTrips>) => plans.map((p) => `${p.departureTime}-${p.arrivalTime}`).join(' ');
  const arrive = planTrips('Praza Maior', 'HULA', { now: friday, arriveBy: 8 * 60 + 30 });
  assert(arrive.length > 0 && arrive.every((p) => p.daysAhead === 1), `the evening before, arriving by 08:30 gave ${arrive.length} plan(s) on day(s) ${arrive.map((p) => p.daysAhead)}`);
  const depart = planTrips('Praza Maior', 'HULA', { now: friday, departAt: 8 * 60 });
  assert(depart.length > 0 && depart.every((p) => p.daysAhead === 1), `a departure tomorrow morning is on day(s) ${depart.map((p) => p.daysAhead)}, not tomorrow`);
  // Saturday's own buses, without its Monday ones: those say "not today", which the evening before is the wrong day.
  const onSaturday = planTrips('Praza Maior', 'HULA', { now: saturday, departAt: 8 * 60 }).filter((p) => p.isServiceActive);
  assert.equal(times(depart), times(onSaturday), "Friday night's answer for 08:00 is not Saturday's timetable");
  // Within the hour it is still today: a field left at the time it showed when it was opened.
  // (A plan past some line's last bus is on another day either way; tomorrow's question has no plan today at all.)
  assert(planTrips('Praza Maior', 'HULA', { now: friday, departAt: 20 * 60 + 30 }).some((p) => p.isServiceActive && !p.daysAhead), 'half an hour ago was read as tomorrow');
});

ok('an empty board names a bus that can be boarded there, on the day it runs', () => {
  // At 03:00 five poles -- HULA, Facultade Veterinaria, A Tolda, Czda. Gándaras, Calde --
  // answered with a bus that ends its run at that very pole: "5ES at 07:30 to HULA", at HULA.
  const night = new Date(2026, 8, 29, 3, 0, 0);
  for (const stop of BUS_STOPS) {
    const next = nextServiceAtStop(stop.id, night);
    if (!next) continue;
    const line = BUS_LINES.find((l) => l.id === next.lineId)!;
    const boardable = line.directions.some((direction, d) => {
      const i = direction.stops.indexOf(stop.id);
      return i !== -1 && buildRuns(line, d, BUS_STOPS, dayKind(night)).some((run) => i < run.to && destinationOf(direction, run) === next.destination);
    });
    assert(boardable, `${stop.name}: "${next.lineNumber} ${next.time} to ${next.destination}" ends its run here`);
    assert(next.daysAhead === 0, `${stop.name}: at 03:00 the next bus is put ${next.daysAhead} day(s) ahead`);
  }
  const busiest = [...BUS_STOPS].sort((a, b) => b.lines.length - a.lines.length)[0];
  const late = nextServiceAtStop(busiest.id, new Date(2026, 8, 28, 23, 30));
  assert(late && late.daysAhead === 1, 'after the last bus the next one is not put on tomorrow');
});

ok('a headway line keeps its printed last departure', () => {
  // "Every 30 min until 21:45" leaves at 21:45. The expansion stopped at 21:30, which would
  // drop the last bus of the day; every pattern in the dataset happens to land on it today.
  const every30 = expandHeadway(7 * 60 + 30, 21 * 60 + 45, 30);
  assert(every30[every30.length - 1] === 21 * 60 + 45, `the last departure is ${formatMinutes(every30[every30.length - 1])}, not 21:45`);
  const exact = expandHeadway(7 * 60 + 30, 22 * 60, 30);
  assert(exact.length === new Set(exact).size && exact[exact.length - 1] === 22 * 60, 'an exact span gains a duplicate last departure');
});

ok('the night banner is up exactly while no bus is on the road, and names the next one', () => {
  // It read each line's first and last departure from the terminus and the earliest
  // firstDeparture of any line on any day: "no service" for 34 minutes of a weekday while the
  // last buses were still running and on the boards, and "first bus at 07:00" on weekend
  // mornings that begin at 07:10.
  const at = (y: number, mo: number, d: number, h: number, mi: number) => new Date(y, mo, d, h, mi);
  const lastOnRoad = networkAtRest(at(2026, 8, 28, 22, 50));
  assert(!lastOnRoad.atRest, 'at 22:50 on a Monday the banner says no service while the last buses run');
  const night = networkAtRest(at(2026, 8, 28, 23, 30));
  assert(night.atRest && night.daysAhead === 1 && night.firstBus.replace('~', '') === '07:00', `after the last bus on a Monday the next is not Tuesday's first: ${JSON.stringify(night)}`);
  assert(night.firstBus.startsWith('~'), "Tuesday's first run starts at a stop that does not go by the timing point's name, and its time is not marked as worked out");
  const saturdayDawn = networkAtRest(at(2026, 9, 3, 7, 5));
  assert(saturdayDawn.atRest && saturdayDawn.daysAhead === 0 && saturdayDawn.firstBus.replace('~', '') === '07:10', `at 07:05 on a Saturday nothing runs until 07:10: ${JSON.stringify(saturdayDawn)}`);
  const sanFroilanEve = networkAtRest(at(2026, 9, 4, 23, 30));
  assert(sanFroilanEve.firstBus.replace('~', '') === '07:10', `the night before San Froilán the first bus is the Sunday timetable's: ${sanFroilanEve.firstBus}`);
  assert(translations('es').nightBanner.closed('07:10', dayWord('es', 1)) === 'Sin servicio · primer bus mañana a las 07:10', 'the banner sentence does not read');
});

ok('the favourites show a stop’s lines by their number, each once', () => {
  // The badges printed the line's id: on 96 of the 417 stops one read "11-Igrexa de Bóveda",
  // "11-Calde" or "11-Santa Comba" where the bus says "11", and on three the 11 came twice.
  const both = BUS_STOPS.find((s) => s.lines.includes('11') && s.lines.some((id) => id.startsWith('11-')));
  assert(both, 'no stop is served by the 11 and one of its variants any more; the check needs another case');
  const numbers = linesByNumber(both.lines).map((l) => l.number);
  assert(numbers.length === new Set(numbers).size && numbers.includes('11'), `${both.name}: ${numbers.join(' ')}`);
  for (const stop of BUS_STOPS) {
    const distinct = new Set(stop.lines.map((id) => BUS_LINES.find((l) => l.id === id)?.number));
    assert(linesByNumber(stop.lines).length === distinct.size, `${stop.name}: the badges do not match its lines' numbers`);
  }
});

ok('the bell on a departure rings for that bus and no other of its line', () => {
  // It watched the line: at 09:42 the bell on the 5.2 of 10:39 rang at once for the one of 09:39,
  // three minutes gone and kept on the board, and had nothing left to say at 10:34. Over a
  // weekday, 16,240 of 87,923 bells had another bus of their line within its five minutes.
  const at = (hour: number, minute: number) => getArrivalsForStop('s6', new Date(2026, 10, 24, hour, minute)).arrivals;
  const board = at(9, 42);
  const gone = board.find((a) => a.lineNumber === '5.2' && a.overdueMinutes);
  const next = board.find((a) => a.lineNumber === '5.2' && a.etaMinutes > 20);
  assert(gone && next, 'the board this check stands on has no 5.2 gone and another to come');
  const watched = [busKey(next)];
  const now = dueWatches(watched, board, 5);
  assert(now.due.length === 0 && now.waiting.length === 1, `pressed on the ${next.etaTime}, the bell rings for the ${now.due[0]?.etaTime}`);
  const [h, m] = next.etaTime.split(':').map(Number);
  const then = dueWatches(watched, at(h, m - 5), 5);
  assert(then.due.length === 1 && then.due[0].etaTime === next.etaTime && then.waiting.length === 0, `five minutes before the ${next.etaTime} the bell says nothing`);
  // Woken to just after it, the bell does not say a bus gone three minutes arrives in none.
  const past = dueWatches(watched, at(h, m + 3), 5);
  assert(past.due.length === 0 && past.waiting.length === 0, `three minutes past the ${next.etaTime} the bell rings for it`);
  // Slept through, it is let go rather than left ringing for the next one.
  const after = dueWatches(watched, at(h, m + 10), 5);
  assert(after.due.length === 0 && after.waiting.length === 0, 'a bus ten minutes gone is still waited for');
  // Chosen as ten in the settings, the bell rings ten minutes before, and not at fifteen.
  const ten = watchLeadFrom('10');
  assert(dueWatches(watched, at(h, m - 10), ten).due.length === 1, `at ten minutes the bell set to ${ten} says nothing`);
  assert(dueWatches(watched, at(h, m - 15), ten).due.length === 0, 'the bell set to ten rang at fifteen');
  // Only the three offered are read back: anything else stored, or nothing, is the five there always was.
  for (const [stored, want] of [[null, 5], ['3', 3], ['5', 5], ['10', 10], ['7', 5], ['', 5], ['10 ', 5]] as const) {
    assert(watchLeadFrom(stored) === want, `stored ${JSON.stringify(stored)} read as ${watchLeadFrom(stored)}, not ${want}`);
  }
});

ok('a bus whose time is past is never said to be arriving', () => {
  // The saved stops read the minutes alone: zero was "arriving" for the five minutes a departure
  // is kept past its time, on 6,484 of 35,746 boards, where the board said how long ago it was.
  for (const lang of LANGS) {
    const { common } = translations(lang);
    assert.equal(dueWord(lang, { etaMinutes: 0, overdueMinutes: 3 }), common.overdue(3));
    assert.equal(dueWord(lang, { etaMinutes: 0 }), common.arrivingNow);
    assert.equal(dueWord(lang, { etaMinutes: 4 }), null);
  }
});

ok('a place and a street of one name are one row under the trip fields', () => {
  // A row is picked by its name, so the second was the first again: "cine" offered one street twice, and
  // 176 of 6,355 searches of a name or a word of one offered something twice. Two poles keep their codes.
  const seen = new Set<string>();
  const twice = new Set<string>();
  for (const { name } of [...BUS_STOPS, ...LUGO_LANDMARKS, ...PLACES, ...OFFICIAL_PLACES, ...STREETS]) {
    const key = normalizeText(name);
    if (seen.has(key)) twice.add(name);
    seen.add(key);
  }
  assert(twice.size > 30, `only ${twice.size} names are on two lists: this check has nothing to stand on`);
  for (const q of ['cine', ...twice]) {
    const rows = suggestionsFor(q);
    const before = new Set<string>();
    for (const { name, type } of rows) {
      const key = normalizeText(name);
      assert(type === 'stop' || !before.has(key), `"${q}" offers ${name} twice`);
      before.add(key);
    }
    if (q === 'cine') assert(before.has('paseo do cine'), 'the street is not offered at all');
  }
});

ok('the search box finds a street, and a row of it is one place', () => {
  // It asks for "a stop, a line or a street" and knew 28 places. A row is drawn where it is and
  // planned to by its name: with the streets and the places in it, 49 of 2,995 rows planned
  // somewhere else, «A Ponte» 7.8 km off, and "praza maior" was three rows of one square.
  const names = (q: string) => rankSites(q, 3).map((s) => s.name);
  assert(names('Rúa do Teatro').includes('Rúa do Teatro') && names('Cines Cristal').includes('Cine Cristal'), 'the box does not find what Ruta finds');
  for (const q of ['a ponte', 'a tolda', 'vilar', 'piscina', 'praza maior', 'estacion', 'calzada das gandaras', 'mercadona']) {
    const sites = rankSites(q, 3);
    assert(new Set(sites.map((s) => s.name)).size === sites.length, `"${q}" offers one name twice`);
    for (const [i, site] of sites.entries()) {
      const planned = resolveLocationQuery(site.name)!;
      assert(LUGO_LANDMARKS.some((l) => l.name === site.name) || getDistanceMeters(planned.lat, planned.lng, site.lat, site.lng) <= 150, `"${q}": ${site.name} is planned to ${planned.name}`);
      for (const before of sites.slice(0, i)) assert(getDistanceMeters(before.lat, before.lng, site.lat, site.lng) >= 50, `"${q}" offers one place twice: ${before.name}, ${site.name}`);
    }
  }
  assert.deepEqual(names('catedral').filter((name) => name.startsWith('Catedral')), ['Catedral de Lugo (Porta de Santiago)'], 'the cathedral is offered twice');
  // And no landmark gives way to them on a word of its own: "lucus" was three shops and not the hospital.
  for (const word of new Set(LUGO_LANDMARKS.flatMap((l) => [l.name, ...l.name.split(/[s/(),.]+/).filter((w) => w.length > 3)]))) {
    const landmarks = rankLandmarks(word).filter((l) => l.score >= 300).slice(0, 3).map((l) => l.landmark.name);
    assert.deepEqual(names(word).slice(0, landmarks.length), landmarks, `"${word}" offers other places before the landmarks it names`);
  }
});

ok('an area is where its name says, on the stops and in the search for a line', () => {
  // «Cemiterio» was sixteen stops of the N-VI, the nearest 5.4 km from the cemetery, whose own were
  // «A Cheda»; and Czda. Gándaras was A Piringalla's. The search for a line reads the areas, so
  // "cemiterio" offered the 1.1, the 1.2 and the 2.
  const cemetery = LUGO_LANDMARKS.find((l) => l.name.startsWith('Cemiterio Municipal'))!;
  for (const stop of BUS_STOPS) {
    const metres = getDistanceMeters(stop.lat, stop.lng, cemetery.lat, cemetery.lng);
    if (stop.zone === 'Cemiterio') assert(metres < 1000, `${stop.name} is ${metres} m from the cemetery it is named after`);
    if (metres < 300) assert(stop.zone === 'Cemiterio', `${stop.name}, ${metres} m from the cemetery, is in ${stop.zone}`);
    if (stop.name.startsWith('Czda. Gándaras')) assert(stop.zone !== 'A Piringalla', `${stop.name} is in ${stop.zone}`);
  }
  // Where others say each is: OSM's neighbourhoods, and schools, streets and industrial estates of the name. The poles
  // there are in it: «A Cheda», «Acea de Olga», «Casás / Abella» and «A Tolda» named poles one to two kilometres off.
  const places: [zone: string, lat: number, lng: number][] = [
    ['A Cheda', 43.00604, -7.56851], ['Acea de Olga', 43.002, -7.55929], ['Casás / Abella', 43.0169, -7.57051], ['Casás / Abella', 43.0139, -7.5742],
    ['A Milagrosa', 43.01955, -7.56498], ['Albeiros', 43.0287, -7.563], ['As Gándaras', 43.02707, -7.54995], ['Fingoi', 42.99914, -7.5525],
    ['Garabolos', 43.0294, -7.5705], ['Montirón', 43.00021, -7.54245], ['A Tolda', 42.99074, -7.53745], ['A Ponte', 43.00082, -7.56424],
    ['O Carme', 43.0102, -7.5651], ['Sagrado Corazón', 43.0188, -7.5499], ['Fontiñas', 43.0047, -7.5472], ['O Ceao', 43.0467, -7.5677], ['Campus USC', 42.9926, -7.5464],
  ];
  for (const [zone, lat, lng] of places) {
    const [nearest] = [...BUS_STOPS].sort((a, b) => getDistanceMeters(lat, lng, a.lat, a.lng) - getDistanceMeters(lat, lng, b.lat, b.lng));
    assert(nearest.zone === zone, `${nearest.name}, the pole nearest ${zone}, is in ${nearest.zone}`);
  }
  // And a pole the operator names after an area, or for what stands in it.
  const named: [RegExp, string][] = [
    [/\(A Cheda\)/, 'A Cheda'], [/^A Tolda \(/, 'A Tolda'], [/Pq\. Milagrosa|P\. Milagrosa/, 'A Milagrosa'], [/Colexio Casás/, 'Casás / Abella'],
    [/^Rda\. Muralla (?!163)/, 'Centro / Muralla'], [/^Fonte dos Ranchos/, 'Fonte dos Ranchos'], [/^Fontiñas (?!41$|\(esq)/, 'Fontiñas'], [/Gándaras \(|Polígono Gándaras/, 'As Gándaras'],
    [/Facultade? |Fac\. Ciencias|Empresariales/, 'Campus USC'], [/Avda\. Garabolos/, 'Garabolos'], [/^HULA/, 'HULA'],
  ];
  for (const [words, zone] of named) {
    const poles = BUS_STOPS.filter((stop) => words.test(stop.name) && !/^Czda\./.test(stop.name));
    assert(poles.length, `no pole is named after ${zone}`);
    for (const stop of poles) assert(stop.zone === zone, `${stop.name} is in ${stop.zone}`);
  }
  // A hamlet out on the road is nobody's neighbourhood.
  for (const hamlet of ['Recimil', 'San Mamede', 'Conturiz (Iglesia)', 'A Brea 33']) assert(BUS_STOPS.find((stop) => stop.name === hamlet)!.zone === 'Rural', `${hamlet} is in the city`);
  const lines = BUS_LINES.filter((line) => lineZones(line).some(({ zone }) => matchesQuery(zone, 'cemiterio'))).map((line) => line.id);
  assert.deepEqual(lines, ['10', '11-Calde'], 'the lines an area’s name finds');
});

ok('a board row keeps its key while the buses ahead of it leave', () => {
  // 2.4.3: the row's position was in its key, so every departure gave every later row a new
  // one, React built them all again, and the focus on any of them fell to the top of the page.
  // Seen in the browser audit as a board whose Tab stops vanished while it walked them.
  const row = (lineId: string, etaTime: string) => ({ lineId, etaTime });
  const before = rowKeys([row('L1', '09:14'), row('L6', '09:20'), row('L6', '09:20'), row('L2', '09:31')]);
  const after = rowKeys([row('L6', '09:20'), row('L6', '09:20'), row('L2', '09:31')]);
  assert.deepEqual(after, before.slice(1), 'a departure changes the keys of the rows after it');
  assert.equal(new Set(before).size, before.length, 'two runs of a line at the same minute share a key');
});

ok('the fan on the reader points where the top of the screen faces, and nowhere without a compass', () => {
  // The heading comes three ways: iOS's own compass field, Android's absolute reading (whose
  // alpha turns the other way round), and a relative reading, tied to wherever the phone was
  // when the page opened, which would point the fan anywhere and must draw nothing.
  assert.equal(headingFromOrientation({ alpha: 12, webkitCompassHeading: 90 }, 0), 90, 'iOS heading');
  assert.equal(headingFromOrientation({ alpha: 12, webkitCompassHeading: 90, webkitCompassAccuracy: -1 }, 0), null, 'iOS says -1 while its compass needs calibrating');
  assert.equal(headingFromOrientation({ alpha: 300, absolute: true }, 0), 60, 'an absolute alpha of 300 is a heading of 60');
  assert.equal(headingFromOrientation({ alpha: 300, absolute: false }, 0), null, 'a relative reading is not tied to north');
  assert.equal(headingFromOrientation({ alpha: null, absolute: true }, 0), null, 'a desktop answers with no alpha at all');
  // Turned sideways, the top of the screen is what was the phone's side.
  assert.equal(headingFromOrientation({ alpha: 60, absolute: true }, 90), 30, 'landscape adds the screen angle, round past north');
  // Easing toward a new reading: the short way round north, and settling exactly. The first
  // version measured what was left as 359.9 − 0.1 and kept a frame loop running forever.
  assert.equal(turnToward(350, 10, 0.5), 0, '350° to 10° passes north');
  assert.equal(turnToward(10, 350, 0.5), 0, '10° to 350° passes north');
  assert(Math.abs(turnToward(359.9, 0.1, 1) - 0.1) < 1e-9, 'a full step lands on the reading');
  for (let from = 0; from < 360; from += 37) for (let to = 0; to < 360; to += 41) {
    const step = turnToward(from, to, 0.3);
    assert(step >= 0 && step < 360, `${from}→${to} gave ${step}`);
  }
});

ok('the circle of a fix is drawn as far from the reader as the fix is uncertain, every way', () => {
  // The renderer draws the accuracy as a polygon in degrees. A degree of longitude in Lugo is
  // 0.73 of one of latitude: a circle built without that is an ellipse a third too wide.
  for (const metres of [5, 25, 500]) {
    const at: [number, number] = [43.0097, -7.556];
    const ring = accuracyCircle(at, metres).geometry.coordinates[0];
    assert.deepEqual(ring[0], ring[ring.length - 1], 'the ring closes');
    for (const [lng, lat] of ring) {
      const d = metresBetween(at[0], at[1], lat, lng);
      assert(Math.abs(d - metres) < metres * 0.005, `${metres} m: a point of the circle is ${d.toFixed(2)} m out`);
    }
  }
});

ok('a name on a map never covers another name, another stop or the reader', () => {
  // Seen on the small "near me" map: the names were written to the right of each dot whatever
  // was there, two stops across a road wrote one name over the other, and the nearest stop's
  // name ran straight through the reader's dot.
  const view = { width: 375, radius: 12, gap: 5, height: 15, edge: 4 };
  const boxOf = (d: { width: number }, p: { x: number; y: number; align: string }) => {
    const left = p.align === 'left' ? p.x : p.align === 'right' ? p.x - d.width : p.x - d.width / 2;
    return { left, right: left + d.width, top: p.y - view.height / 2, bottom: p.y + view.height / 2 };
  };
  const overlap = (a: { left: number; right: number; top: number; bottom: number }, b: typeof a) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
  const around = (p: { x: number; y: number }) => ({ left: p.x - view.radius, right: p.x + view.radius, top: p.y - view.radius, bottom: p.y + view.radius });
  // A dozen stops on a 240 px small map, in a fixed scatter, and the reader among them. Half
  // of them finding room is the floor: a layout that writes nothing would also cover nothing.
  const dots = Array.from({ length: 12 }, (_, i) => ({ x: (i * 97) % 375, y: (i * 61) % 240, width: 40 + ((i * 53) % 120) }));
  const reader = { x: 180, y: 120 };
  const places = placeNames(dots, { ...view, keepClear: [reader] });
  const written = places.flatMap((p, i) => (p ? [{ i, box: boxOf(dots[i], p) }] : []));
  assert(written.length >= dots.length / 2, `only ${written.length} of ${dots.length} names found room`);
  for (const a of written) {
    assert(!overlap(a.box, around(reader)), `stop ${a.i}'s name covers the reader`);
    for (const [j, d] of dots.entries()) if (j !== a.i) assert(!overlap(a.box, around(d)), `stop ${a.i}'s name covers stop ${j}`);
    for (const b of written) if (b.i > a.i) assert(!overlap(a.box, b.box), `the names of stops ${a.i} and ${b.i} overlap`);
  }
  // The first stop given is the nearest, and with room on its right its name goes there.
  assert.deepEqual(placeNames([{ x: 100, y: 100, width: 80 }], view)[0], { x: 117, y: 100, align: 'left' });
  // Its neighbour across the road, ten pixels on, finds another side rather than writing over it.
  const pair = placeNames([{ x: 100, y: 100, width: 80 }, { x: 110, y: 100, width: 80 }], view);
  assert(pair[1] === null || !overlap(boxOf({ width: 80 }, pair[1]), boxOf({ width: 80 }, pair[0]!)), 'two neighbours wrote one name over the other');
  // Against the right edge, the name goes left, as it always has.
  assert.equal(placeNames([{ x: 360, y: 100, width: 80 }], view)[0]?.align, 'right');
  // And it keeps the side it had while that still fits: chosen afresh each frame, a name
  // panned in from the right edge sat left of its dot there and jumped right a few pixels on.
  const panned = { x: 250, y: 100, width: 80 };
  assert.equal(placeNames([panned], view)[0]?.align, 'left', 'a name with no side yet and room on its right does not go there');
  const leftOfIt = sideOf({ x: 343, y: 100, align: 'right' }, { y: 100 });
  assert.equal(placeNames([panned], view, [leftOfIt])[0]?.align, 'right', 'a name written left of its dot jumped right as soon as there was room');
  // Not a side that has stopped working: kept to the right, at the edge it still goes left.
  assert.equal(placeNames([{ x: 360, y: 100, width: 80 }], view, [0])[0]?.align, 'right', 'a name kept to a side that runs off the screen');
  // A name fading out is drawn on its side by placeOn: anywhere else, it jumped as it faded.
  places.forEach((p, i) => p && assert.deepEqual(placeOn(dots[i], sideOf(p, dots[i]), view), p, `stop ${i}'s name moved as it faded`));
});

ok('a stop name on the trip map clears the 28 px pin, not only the 8 px dot', () => {
  // The trip map draws a pin over each boarding stop and at A and B. Measured from the call's
  // 4 px dot, a boarding stop's name started 9 px out and ran under its own pin, and a call's
  // name beside a pin was written under it.
  const view = { width: 375, radius: 4, gap: 5, height: 15, edge: 4 };
  const pin = 14;
  assert.deepEqual(placeNames([{ x: 100, y: 100, width: 80, radius: pin }], view)[0], { x: 119, y: 100, align: 'left' }, 'a boarding stop name starts under its pin');
  // A pin below and to the right of a call: its edge, not its centre, is in the way of the name on the right.
  const pinAt = { x: 150, y: 118 };
  assert.equal(placeNames([{ x: 100, y: 100, width: 80 }], { ...view, keepClear: [pinAt] })[0]?.align, 'left', 'the scene does not test the pin edge');
  assert.equal(placeNames([{ x: 100, y: 100, width: 80 }], { ...view, keepClear: [{ ...pinAt, radius: pin }] })[0]?.align, 'right', 'a call name was written under the pin beside it');
  assert.deepEqual(placeOn({ x: 100, y: 100, width: 80, radius: pin }, 0, view), { x: 119, y: 100, align: 'left' }, 'a boarding stop name jumped onto its pin as it faded');
});

ok('a stop name steps round a landmark’s name, and is written anyway where it cannot', () => {
  // The hospital, the stations, the university and the town hall now carry their names, drawn
  // by MapLibre, which knows nothing of the stop names on their own canvas. A stop name takes a
  // side clear of them first; with every side over one, it is still written: the stop matters more.
  const view = { width: 375, radius: 4, gap: 5, height: 15, edge: 4 };
  const stop = { x: 100, y: 100, width: 80 };
  const onTheRight = { left: 120, right: 220, top: 92, bottom: 108 };
  assert.equal(placeNames([stop], { ...view, avoid: [onTheRight] })[0]?.align, 'right', 'the stop name covered the landmark’s name on its right');
  const everywhere = { left: 0, right: 375, top: 0, bottom: 300 };
  assert.deepEqual(placeNames([stop], { ...view, avoid: [everywhere] })[0], placeNames([stop], view)[0], 'a stop name was left out for a landmark’s');
  // A side kept from before gives way to a landmark too, rather than staying on it.
  assert.equal(placeNames([stop], { ...view, avoid: [onTheRight] }, [0])[0]?.align, 'right');
});

ok('the trip map’s A steps aside from the boarding pin it would cover, and only while it would', () => {
  // Starting a street from the stop, A and the line's pin were drawn in one place at the zoom
  // the trip opens at. A moves just enough away from it; zoomed in, it is back on its point.
  const size = 28;
  const near = giveWay({ x: 110, y: 100 }, [{ x: 100, y: 100 }], size);
  assert.deepEqual(near, [18, 0], 'A ten px right of the pin is not moved to 28 px right of it');
  const same = giveWay({ x: 100, y: 100 }, [{ x: 100, y: 100 }], size);
  assert(Math.hypot(same[0], same[1]) > size - 0.01 && same[0] < 0 && same[1] < 0, 'A on top of the pin does not step up and left by a pin');
  assert.deepEqual(giveWay({ x: 140, y: 100 }, [{ x: 100, y: 100 }], size), [0, 0], 'A that no longer touches the pin still moves');
  // Two boarding pins in a row by A, as from Fonte dos Ranchos (the 7, then the 5.1): stepping
  // away from the second alone left A five px from the first.
  const a = { x: 100, y: 100 };
  const pins = [{ x: 105, y: 101 }, { x: 119, y: 104 }];
  const [dx, dy] = giveWay(a, pins, size);
  for (const p of pins) assert(Math.hypot(a.x + dx - p.x, a.y + dy - p.y) >= size - 0.5, `A still covers the pin at ${p.x}, ${p.y}`);
});

ok('a tap on a stop name written on the map is a tap on that stop', () => {
  // From zoom 16 the name is the biggest thing saying which stop a dot is, and a tap on it
  // went through to the line underneath or slid the map. Every name written answers for its
  // box and a finger's reach round it, and nothing outside that.
  const view = { width: 375, radius: 7, gap: 5, height: 15, edge: 4 };
  const dots = Array.from({ length: 12 }, (_, i) => ({ x: (i * 97) % 375, y: (i * 61) % 240, width: 40 + ((i * 53) % 120) }));
  const written = placeNames(dots, view).flatMap((place, i) => (place ? [{ item: i, box: nameBox(place, dots[i].width, view.height) }] : []));
  assert(written.length >= dots.length / 2, `only ${written.length} names written to tap`);
  const reach = 8;
  for (const { item, box } of written) {
    const midY = (box.top + box.bottom) / 2;
    assert.equal(nameAt(written, (box.left + box.right) / 2, midY, reach), item, `the middle of name ${item} is not name ${item}`);
    assert.equal(nameAt(written, box.right + reach - 1, midY, reach), item, `just past the end of name ${item}, within a finger's reach, is not name ${item}`);
  }
  // Well away from every name, no name.
  assert.equal(nameAt(written, -50, -50, reach), null);
});

ok('below zoom 16 the network map names its busier stops and keeps the other dots clear', () => {
  // A name at every stop from zoom 15 covered everything else in sight along the corridors
  // (round 114). The stops left unnamed keep their dots: a name written over one of them hides
  // a stop the reader can still tap.
  const { zoom, all, busy } = DRAW.names;
  const { named, clear } = namedAt(BUS_STOPS, zoom, true, DRAW.names);
  assert(named.length > 0 && clear.length > 0, `named ${named.length}, kept clear ${clear.length}: the rule names all or nothing`);
  assert(named.every((s) => s.lines.length >= busy), 'a stop with fewer lines was named at zoom 15');
  const kept = new Set(clear.map(([lat, lng]) => `${lat},${lng}`));
  const quiet = BUS_STOPS.filter((s) => s.lines.length < busy);
  assert.equal(quiet.filter((s) => !kept.has(`${s.lat},${s.lng}`)).length, 0, 'an unnamed stop is not kept clear of the names');
  assert.equal(namedAt(BUS_STOPS, all, true, DRAW.names).named.length, BUS_STOPS.length, `from zoom ${all} a stop went unnamed`);
  // A line chosen is drawn whole and named whole: its quiet stops are the ones its reader is after.
  const onLine = BUS_STOPS.filter((s) => s.lines.includes(BUS_LINES[0].id));
  assert(onLine.some((s) => s.lines.length < busy), 'the first line has no quiet stop to test with');
  assert.equal(namedAt(onLine, zoom, false, DRAW.names).named.length, onLine.length, 'a line chosen lost names at zoom 15');
});

ok('a transfer is free with the card inside the 75 minutes and never with the ordinary ticket', () => {
  // The answer printed 1,28 € under "transfer included" and read as a mistake: only the card
  // carries the transfer. Each price now says why it is what it is, so the rule under it has to
  // hold on both sides of the window. The window runs from the first boarding to the last.
  const buses = (...times: string[]) => times.map((departureTime) => ({ type: 'bus', departureTime }) as TripSegment);
  const euros = (n: number, fare: number) => Number((n * fare).toFixed(2));
  const one = fareFor(buses('07:02'));
  assert.deepEqual([one.busLegs, one.singleTicketEuros, one.citizenCardEuros, one.transfersFree], [1, FARES.singleTicket, FARES.citizenCard, true]);
  const inside = fareFor(buses('07:02', '07:12'));
  assert.deepEqual([inside.singleTicketEuros, inside.citizenCardEuros, inside.transfersFree], [euros(2, FARES.singleTicket), FARES.citizenCard, true]);
  const atEdge = fareFor(buses('07:00', `08:${String(FARES.freeTransferWindowMinutes - 60).padStart(2, '0')}`));
  assert.equal(atEdge.transfersFree, true, 'the 75th minute is still inside');
  const past = fareFor(buses('07:00', '08:20'));
  assert.deepEqual([past.singleTicketEuros, past.citizenCardEuros, past.transfersFree], [euros(2, FARES.singleTicket), euros(2, FARES.citizenCard), false]);
});

ok('a line says what it runs through, not only where it ends', () => {
  // The operator names a line by its two termini: "Opuesto Piscina Pedreiras – Rúa Mercadorías"
  // for the line the council calls "Campus – Fingoi – O Ceao", which told nobody who did not
  // already know the last stop's name which neighbourhoods it served.
  for (const line of BUS_LINES) {
    const all = lineZones(line).map((z) => z.zone);
    const main = mainZones(line);
    assert(main.length >= 1 && main.length <= 4, `${line.number}: ${main.length} zones under its name`);
    assert(!all.includes('Rural'), `${line.number}: "Rural" is no neighbourhood to run through`);
    assert.deepEqual(main, all.filter((z) => main.includes(z)), `${line.number}: the zones are not in the order the line meets them`);
  }
  const campus = mainZones(BUS_LINES.find((l) => l.number === '1.1')!);
  assert(campus.includes('Campus USC') && campus.includes('O Ceao'), `1.1 runs through ${campus.join(', ')}`);
});

ok('the line filters keep what runs today, what the timetable has on the road, what is near and what a notice names', () => {
  // The list once filtered by kind alone. On a Sunday eight lines do not run, and at night none
  // is on the road: a filter that kept them would send the reader to a stop for nothing.
  const sunday = lineFacts(BUS_LINES, new Date('2026-12-20T10:30:00'), [], null, null);
  assert.equal(sunday.today.size, 16, 'lines running on a Sunday');
  assert.equal(sunday.now.size, 11, 'lines with a run on the road on a Sunday at 10:30');
  assert(!sunday.today.has('1.1') && sunday.today.has('1.2'), 'the 1.1 runs on weekdays only, the 1.2 every day');
  const hospitalToday = filterLines(BUS_LINES, { ...ALL_LINES, when: 'today', category: 'hospital' }, sunday);
  assert.deepEqual(hospitalToday.map((l) => l.id), ['1.2', '1.4', '4.1', '4.2', '5DS', '5ES', '5.2'], 'hospital lines on a Sunday');
  // The filter said eight lines beside a page that said nine: the 11 to Bóveda, filed as rural, stops there.
  const hospital = filterLines(BUS_LINES, { ...ALL_LINES, category: 'hospital' }, sunday).map((l) => l.id);
  assert.deepEqual(hospital, linesForDestination('hula').map((l) => l.id), 'the hospital filter and the hospital page name different lines');
  assert(filterLines(BUS_LINES, { ...ALL_LINES, category: 'rural' }, sunday).some((l) => l.id === '11-Igrexa de Bóveda'), 'the 11 to Bóveda left the rural lines');
  const night = lineFacts(BUS_LINES, new Date('2026-12-21T23:45:00'), [], null, null);
  assert.equal(filterLines(BUS_LINES, { ...ALL_LINES, when: 'now' }, night).length, 0, 'a line on the road at 23:45 on a weekday');
  // Near: by A Tolda only its own three, nearest first; with no place yet, nothing is claimed near.
  const tolda = BUS_STOPS.find((s) => s.name === 'A Tolda (UNED)')!;
  const there = lineFacts(BUS_LINES, new Date('2026-12-21T10:30:00'), [], null, { lat: tolda.lat + 0.0012, lng: tolda.lng - 0.001 });
  const near = filterLines(BUS_LINES, { ...ALL_LINES, near: true }, there);
  assert.deepEqual(near.map((l) => l.id).sort(), ['11-Santa Comba', '3.1', '3.2'], 'lines near A Tolda');
  assert(near.every((l) => there.near!.get(l.id)!.walkMeters <= NEAR_LINE_RADIUS_M), 'a line kept as near past the radius');
  assert.equal(filterLines(BUS_LINES, { ...ALL_LINES, near: true }, sunday).length, 0, 'lines kept as near with no location');
  // A notice's own section names the 7; a change read out of one names the 12. The standing note on
  // the old town's terminus is no notice in force and names nothing here.
  const notice = { id: 'n', title: '', severity: 'warning' as const, linesAffected: [], date: '', description: '', active: true, sections: [{ heading: 'Línea 7', lines: ['7'], paragraphs: [] }] };
  const changes: NoticeChanges = { lines: [{ line: '12', days: [], closed: [], moved: [] }], general: [] };
  const named = lineFacts(BUS_LINES, new Date('2026-12-21T10:30:00'), [notice], changes, null);
  assert.deepEqual([...named.notices].sort(), ['12', '7'], 'lines a notice names');
  assert.equal(lineFacts(BUS_LINES, new Date('2026-12-21T10:30:00'), [], null, null).notices.size, 0, 'lines with a notice when none is in force');
  assert(!isFiltered(ALL_LINES) && isFiltered({ ...ALL_LINES, notices: true }), 'filtered or not');
  // Explicit scheduledBuses keeps «now» in lockstep with the list's RunningBuses count.
  const synced = lineFacts(BUS_LINES, new Date('2026-12-21T23:45:00'), [], null, null, [{ lineId: '1.2' }]);
  assert.deepEqual(filterLines(BUS_LINES, { ...ALL_LINES, when: 'now' }, synced).map((l) => l.id), ['1.2'], 'explicit scheduledBuses ignored');
  // Line 11 has multiple variants; linesByNumber keeps its number once for chips and notice summaries.
  const elevens = BUS_LINES.filter((l) => l.number === '11').map((l) => l.id);
  assert(elevens.length > 1, 'expected multiple line 11 variants');
  assert.deepEqual(linesByNumber(elevens).map((l) => l.number), ['11'], 'line 11 variants were not deduplicated by number');
  // A stop without a printed QR token carries an internal code that must never reach PoleCode.
  const unprinted = BUS_STOPS.find((s) => !s.officialToken && s.code);
  assert(unprinted && poleCode(unprinted) === null, 'poleCode returned an internal stop code');
});

ok('the planner answers the same across the worker as on the page', () => {
  // "Arrive by" held the page for 5 to 10 s on a slow phone, so the question crosses to a
  // worker as data: the page's clock as a number (a worker's own clock is one the browser
  // audits cannot pin), the measured walks as a table, and the answer cloned back.
  const now = new Date(2026, 8, 29, 9, 12);
  const job = { from: 'Praza Maior', to: 'HULA', opts: { arriveBy: 10 * 60 }, lang: 'gl' as const, now: now.getTime(), plannedFrom: now.getTime(), changes: null };
  const direct = planTrips('Praza Maior', 'HULA', { arriveBy: 10 * 60, lang: 'gl', now });
  assert(direct.length > 0, 'no plan from Praza Maior to the HULA to compare');
  assert.deepEqual(structuredClone(answerJob(job)), direct, 'the answer changed on its way across');
  // And back on the page it rides the page's own lines and stops, not copies: the streets are
  // written into the page's lines, and a copied line came without them (rolda 43).
  const back = rejoin(structuredClone(answerJob(job)));
  for (const segment of back.flatMap((p) => p.segments)) {
    if (segment.line) assert(segment.line === BUS_LINES.find((l) => l.id === segment.line!.id), `line ${segment.line.id} came back a copy`);
    for (const stop of [segment.fromStop, segment.toStop]) if (stop) assert(stop === BUS_STOPS.find((s) => s.id === stop.id), `stop ${stop.id} came back a copy`);
  }
  // A walk the router measured reaches the planner through the table, as it did as a function.
  const boarding = direct[0].segments.find((s) => s.type === 'bus')?.fromStop;
  assert(boarding, 'the first plan boards no bus');
  const measured = { [boarding.id]: 25 };
  const viaTable = answerJob({ ...job, measured });
  assert.deepEqual(viaTable, planTrips('Praza Maior', 'HULA', { arriveBy: 10 * 60, lang: 'gl', now, measuredWalkToStop: (id) => measured[id] }));
  assert.notDeepEqual(viaTable, direct, 'a 25-minute walk to the first stop changed nothing: the table never reached the planner');
});

await okAsync('feedback formatting, validation, honeypot, rate limits and GitHub delivery', async () => {
  const stop = BUS_STOPS.find((s) => poleCode(s))!;
  const issue = formatFeedbackIssue('problem', '```text\n@everyone\n```\nA marquesiña está na outra beirarrúa.', stop, 'gl');
  assert(issue.title.startsWith(`[Problema] ${stop.name} —`), `unexpected issue title: ${issue.title}`);
  assert(issue.body.includes('````text\n'), 'backticks inside the message escaped the markdown fence');
  assert(issue.body.includes(stop.id) && issue.body.includes(poleCode(stop)!), 'stop metadata missing from issue body');

  resetFeedbackRateLimit();
  const savedFetch = globalThis.fetch;
  const calls: { url: string; init?: RequestInit }[] = [];
  globalThis.fetch = (async (input: unknown, init?: RequestInit) => {
    calls.push({ url: String(input), init });
    return new Response(JSON.stringify({ html_url: 'https://github.com/urbanos-lugo/buzon/issues/42' }), { status: 201 });
  }) as typeof fetch;
  try {
    const bad = await submitFeedback({ kind: 'other', message: 'hola mundo' }, { token: 't', repo: 'urbanos-lugo/buzon' }, '198.51.100.1');
    assert.equal(bad.status, 400);

    const bot = await submitFeedback({ kind: 'problem', message: 'spam message', website: 'https://spam.example' }, { token: 't', repo: 'urbanos-lugo/buzon' }, '198.51.100.1');
    assert.equal(bot.status, 200);
    assert.equal(calls.length, 0, 'honeypot should not call GitHub');

    const unconfigured = await submitFeedback({ kind: 'suggestion', message: 'Engadir horario de festivos' }, {}, '198.51.100.1');
    assert.equal(unconfigured.status, 503);

    for (let i = 0; i < MAX_FEEDBACK_PER_IP; i++) {
      const okRes = await submitFeedback({ kind: 'suggestion', message: `Suxestión válida número ${i + 1}`, stopId: stop.id, lang: 'gl' }, { token: 'pat-xyz', repo: 'urbanos-lugo/buzon' }, '198.51.100.2', 100_000);
      assert.equal(okRes.status, 201);
      assert.deepEqual(okRes.body, { ok: true });
    }
    assert.equal(calls.length, MAX_FEEDBACK_PER_IP);
    assert.equal(calls[0].url, 'https://api.github.com/repos/urbanos-lugo/buzon/issues');
    assert.equal(calls[0].init?.redirect, 'manual');

    const limited = await submitFeedback({ kind: 'suggestion', message: 'Unha cuarta mensaxe seguida' }, { token: 'pat-xyz', repo: 'urbanos-lugo/buzon' }, '198.51.100.2', 100_000);
    assert.equal(limited.status, 429);
  } finally {
    globalThis.fetch = savedFetch;
    resetFeedbackRateLimit();
  }
});

{
  // The other half of the refusal at the top: syncOfficialAlerts and the operator reader turn
  // a failed request into an answer, so a check that forgot its stub would pass on "unreachable".
  // Not claimed: each copy of a split run keeps its own list, so every copy asks.
  const index = declared++;
  const since = starting(index, 'no check reached the network');
  assert(reachedOut.length === 0, `checks tried to reach ${reachedOut.join(', ')}; every gate runs offline`);
  passed(index, 'no check reached the network', since);
}

// A split run counts the checks across its copies, by the number each copy declared.
console.log(claims ? `declared\t${declared}` : `\n${checks} checks passed\n`);
