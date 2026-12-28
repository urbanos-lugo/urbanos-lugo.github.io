/**
 * Turns the scraped official data + snapped street geometry into the two files the app
 * reads: src/data/stops.json and src/data/lines.json. Inputs live in data/, outside src/.
 *
 *   npx tsx tools/importOfficialData.ts   # fetch (slow, cached)
 *   npx tsx tools/buildDataset.ts         # shape (fast, offline)
 */
import { existsSync } from 'node:fs';
import { getDistanceMeters as haversine } from '../src/utils/geo';
import { anchorIndex } from '../src/utils/schedule';
import { at, PLACED_AT_OSM, POLE_SEEN_AT_OSM, readJson, writeJson } from './lib';
import { itinerary, NAMES, timetable, UNLISTED } from './putRight';

const raw = readJson(at('data', 'official-raw.json'));
// Optional: written by tools/importStopAmenities.ts from OpenStreetMap surveys.
const amenitiesPath = at('data', 'stop-amenities.json');
const amenities: Record<string, { shelter: boolean | null; bench: boolean | null; tactilePaving: boolean | null; position?: [number, number]; osmNode?: number }> =
  existsSync(amenitiesPath) ? readJson(amenitiesPath) : {};
const routes = readJson(at('data', 'routes.json'));
// Optional: written by tools/importOsmRoutes.ts. The real itineraries, surveyed.
const osmPath = at('data', 'osm-routes.json');
const osmRoutes: { ref: string; name: string; path: [number, number][] }[] = existsSync(osmPath) ? readJson(osmPath) : [];

/**
 * The project's line colours. Five were darkened by the least that clears WCAG AA for
 * the white 10 px number on the badge (line 2 sat at 2.94:1), keeping the hue.
 */
const KNOWN_COLORS: Record<string, string> = {
  '1.1': '#2563eb', '1.2': '#0c857a', '1.3': '#7c3aed', '1.4': '#07819e',
  '2': '#9e6c03', '3.1': '#dc2626', '3.2': '#cc4d0a', '4.1': '#be123c',
  '4.2': '#9f1239', '5.1': '#15803d', '5.2': '#166534', '5DS': '#4d7c0f',
  '5ES': '#52840b', '6': '#1d4ed8', '7': '#7e22ce', '8': '#a21caf',
  '9': '#c026d3', '10': '#475569', '11': '#78350f', '12': '#0369a1', '13': '#1e40af',
};
const FALLBACK_COLORS = ['#334155', '#b45309', '#047857', '#6d28d9', '#b91c1c', '#0f766e'];

/**
 * Anchors used only to give each stop a coarse, filterable zone label: a name is the zone of the
 * stops nearest it. A neighbourhood's stands where somebody else says it is: OSM, a school or a
 * street of that name, or a pole the operator names after it. Until November 2026 they were
 * guessed: «A Cheda» was 1 km from Rúa Río Pambre (A Cheda), «Acea de Olga» 1.7 km from OSM's,
 * and «Casás / Abella» named A Milagrosa's park.
 */
const ZONES: { name: string; lat: number; lng: number }[] = [
  { name: 'Centro / Muralla', lat: 43.0121, lng: -7.5559 },
  { name: 'Centro / Muralla', lat: 43.0122, lng: -7.561 }, // the ring's west side, which was Fonte dos Ranchos's
  { name: 'Casco Histórico', lat: 43.0098, lng: -7.5562 },
  { name: 'Estación', lat: 43.0151, lng: -7.55216 },
  { name: 'Sagrado Corazón', lat: 43.0173, lng: -7.5502 },
  { name: 'A Milagrosa', lat: 43.0205, lng: -7.5606 },
  { name: 'A Milagrosa', lat: 43.0195, lng: -7.565 },
  { name: 'A Milagrosa', lat: 43.0223, lng: -7.5633 }, // its park
  { name: 'Albeiros', lat: 43.0287, lng: -7.563 },
  { name: 'A Piringalla', lat: 43.0237, lng: -7.5704 },
  { name: 'Garabolos', lat: 43.0288, lng: -7.5721 },
  { name: 'O Ceao', lat: 43.0385, lng: -7.5671 },
  { name: 'O Ceao', lat: 43.0467, lng: -7.5677 },
  { name: 'As Gándaras', lat: 43.0395, lng: -7.546 },
  { name: 'As Gándaras', lat: 43.034, lng: -7.5551 },
  { name: 'As Gándaras', lat: 43.0271, lng: -7.55 }, // the neighbourhood, south of its industrial estate
  { name: 'As Gándaras', lat: 43.0242, lng: -7.5527 },
  { name: 'HULA', lat: 43.0195, lng: -7.5332 },
  { name: 'Fontiñas', lat: 43.0065, lng: -7.5428 },
  { name: 'Fontiñas', lat: 43.0047, lng: -7.5472 },
  { name: 'Fontiñas', lat: 43.0076, lng: -7.5487 },
  { name: 'Montirón', lat: 43.0002, lng: -7.5425 },
  { name: 'A Tolda', lat: 42.9907, lng: -7.5374 },
  { name: 'A Tolda', lat: 42.9884, lng: -7.5351 },
  { name: 'As Pedreiras', lat: 42.9934, lng: -7.5411 },
  { name: 'Campus USC', lat: 42.9926, lng: -7.5464 },
  { name: 'Campus USC', lat: 42.9914, lng: -7.544 },
  { name: 'Campus USC', lat: 42.9937, lng: -7.5528 }, // along Alfonso X, as far as the council calls it that on the 1.1
  { name: 'Magoi', lat: 42.9968, lng: -7.557 },
  { name: 'Magoi', lat: 42.9945, lng: -7.5577 },
  { name: 'Fingoi', lat: 42.9982, lng: -7.5492 },
  { name: 'Fingoi', lat: 42.9991, lng: -7.5525 },
  { name: 'Acea de Olga', lat: 43.002, lng: -7.5593 },
  { name: 'Sur / Ramón Ferreiro', lat: 43.0048, lng: -7.5528 },
  { name: 'O Carme', lat: 43.0102, lng: -7.5651 },
  { name: 'Oeste / Américas', lat: 43.0118, lng: -7.5696 },
  { name: 'A Cheda', lat: 43.006, lng: -7.5685 },
  { name: 'Fonte dos Ranchos', lat: 43.0135, lng: -7.5672 },
  { name: 'Fonte dos Ranchos', lat: 43.0132, lng: -7.5645 },
  { name: 'Casás / Abella', lat: 43.014, lng: -7.5742 },
  { name: 'Casás / Abella', lat: 43.0169, lng: -7.5705 },
  { name: 'A Ponte', lat: 43.0008, lng: -7.5642 },
  { name: 'A Ponte', lat: 43.0023, lng: -7.5637 },
  { name: 'A Ponte', lat: 43.0052, lng: -7.5644 },
  { name: 'A Ponte', lat: 42.9975, lng: -7.5741 }, // San Lázaro, across the river
  // San Froilán's, by the Friol road: at 43.0325, -7.5812 it named 16 stops of the N-VI, the nearest 5.4 km from it.
  { name: 'Cemiterio', lat: 42.9855, lng: -7.5807 },
  { name: 'Rural', lat: 42.9718, lng: -7.5811 }, // Esperante and Fontao, villages the cemetery reached as far as
];

function zoneFor(lat: number, lng: number): string {
  let best = ZONES[0];
  let bestD = Infinity;
  for (const z of ZONES) {
    const d = haversine(lat, lng, z.lat, z.lng);
    if (d < bestD) {
      bestD = d;
      best = z;
    }
  }
  return bestD > 1970 ? 'Rural' : best.name; // past A Brea, the last pole O Ceao has, and short of Conturiz: out of town
}

/** Metres along a polyline between two of its vertices. */
function pathLength(path: [number, number][], from: number, to: number): number {
  let total = 0;
  for (let i = from; i < to; i++) total += haversine(path[i][0], path[i][1], path[i + 1][0], path[i + 1][1]);
  return total;
}

/** Squared degrees to a vertex — enough to pick the nearest one. */
const near2 = (v: [number, number], stop: { lat: number; lng: number }) => (v[0] - stop.lat) ** 2 + (v[1] - stop.lng) ** 2;

/**
 * Which vertex of the drawn route each stop sits on, in route order. The match can only
 * move forward: the nearest vertex over the whole polyline matched the other pass on a
 * route that uses a street twice, and the bus was drawn backwards across the city.
 */
function stopVertices(path: [number, number][], stops: any[]): number[] {
  const out: number[] = [];
  let cursor = 0;
  for (const stop of stops) {
    let best = cursor;
    let bestD = Infinity;
    for (let k = cursor; k < path.length; k++) {
      const d = near2(path[k], stop);
      if (d < bestD) {
        bestD = d;
        best = k;
      }
    }
    out.push(best);
    cursor = best;
  }
  return out;
}

/**
 * The route the bus really drives, preferring the itinerary mapped in OpenStreetMap:
 * OSRM answers how a car would drive, which sent three lines the long way round the old
 * town it cannot enter. A relation is taken only if it plausibly describes THIS direction:
 * right number, right ends, every stop close to the line and falling along it in order.
 */
function realRoute(lineNumber: string, stops: any[]): { path: [number, number][]; order: number[] } | null {
  const candidates = osmRoutes.filter((r) => r.ref === lineNumber || r.ref === lineNumber.split('-')[0]);
  if (!candidates.length || stops.length < 2) return null;

  const first = stops[0];
  const last = stops[stops.length - 1];
  let best: { path: [number, number][]; ends: number } | null = null;
  for (const route of candidates) {
    const tail = route.path[route.path.length - 1];
    const ends = haversine(route.path[0][0], route.path[0][1], first.lat, first.lng) + haversine(tail[0], tail[1], last.lat, last.lng);
    if (!best || ends < best.ends) best = { path: route.path, ends };
  }
  if (!best || best.ends > 600) return null; // that relation is some other branch

  const path = best.path;
  const inOrder = stops.map((_, i) => i);

  // Reading the stops in the given order has to walk forward along the route. A published
  // coordinate is an average across pages, so a couple a few hundred metres off is ordinary;
  // a stop half a kilometre away, or many adrift at once, means this is the wrong route.
  const walksForward = (order: number[]) => {
    const vertices = stopVertices(path, order.map((i) => stops[i]));
    let adrift = 0;
    for (let k = 0; k < order.length; k++) {
      const v = path[vertices[k]];
      const off = haversine(v[0], v[1], stops[order[k]].lat, stops[order[k]].lng);
      if (off > 400) return null;
      if (off > 150) adrift++;
    }
    return adrift <= 2 ? vertices : null;
  };
  if (walksForward(inOrder)) return { path, order: inOrder };

  // The operator's page can list a stop in the wrong place (one return prints two stops
  // early that the route passes near the end, an itinerary that crosses the city four
  // times). Try the order the surveyed route implies, accepted only if it walks forward AND
  // gets dramatically shorter: the two ends never move, because a direction starts where
  // the other left the bus; the longest run already reading forward stays where the page
  // puts it, and only the stops that break it are dropped back where the route passes them.
  const along = stops.map((stop, i) => {
    let vertex = 0;
    let bestDistance = Infinity;
    for (let k = 0; k < path.length; k++) {
      const d = near2(path[k], stop);
      if (d < bestDistance) {
        bestDistance = d;
        vertex = k;
      }
    }
    return { i, vertex };
  });
  const finalIndex = along.length - 1;
  const interior = along.slice(1, finalIndex);

  const runs: number[][] = [];
  for (const item of interior) {
    let longest: number[] = [];
    for (const run of runs) {
      const tail = interior.find((x) => x.i === run[run.length - 1])!;
      if (tail.vertex <= item.vertex && run.length > longest.length) longest = run;
    }
    runs.push([...longest, item.i]);
  }
  const keep = runs.reduce((a, b) => (b.length > a.length ? b : a), []);
  const kept = new Set(keep);
  const displaced = interior.filter((x) => !kept.has(x.i)).sort((a, b) => a.vertex - b.vertex);
  const vertexOf = new Map(along.map((x) => [x.i, x.vertex]));

  const middle: number[] = [];
  let next = 0;
  for (const index of keep) {
    while (next < displaced.length && displaced[next].vertex <= vertexOf.get(index)!) middle.push(displaced[next++].i);
    middle.push(index);
  }
  while (next < displaced.length) middle.push(displaced[next++].i);
  const resorted = [along[0].i, ...middle, along[finalIndex].i];

  if (resorted.every((v, k) => v === inOrder[k]) || !walksForward(resorted)) return null;
  const span = (order: number[]) => {
    let total = 0;
    for (let k = 1; k < order.length; k++) total += haversine(stops[order[k - 1]].lat, stops[order[k - 1]].lng, stops[order[k]].lat, stops[order[k]].lng);
    return total;
  };
  const before = span(inOrder);
  const after = span(resorted);
  if (after > before * 0.7) return null;

  console.log(`        ! ${lineNumber}: moved ${displaced.length} stop(s) the page lists out of place (${(before / 1000).toFixed(1)} km of zig-zag -> ${(after / 1000).toFixed(1)} km)`);
  return { path, order: resorted };
}

/** Sum values[from..to), rounded — merges legs whose intermediate stop was collapsed. */
function sumRange(values: number[], from: number, to: number): number {
  let total = 0;
  for (let i = from; i < to; i++) total += values[i] ?? 0;
  return Math.round(total);
}

function categoryFor(line: any): string {
  const text = `${line.id} ${line.name}`.toLowerCase();
  if (text.includes('hula')) return 'hospital';
  if (line.id.includes('-') || /nadela|p[ií]as|b[óo]veda|calde|santa comba|ramil/.test(text)) return 'rural';
  return 'urbano';
}

// ---- stops -------------------------------------------------------------------

const listings: any[] = [...raw.stops, ...Object.values(UNLISTED)].map((s: any) => ({ ...s, name: NAMES[s.ps] ?? s.name }));
/** Where a listing stands: the operator's pin or, where it gives none or another pole's, the surveyed pole. */
const standsAt = (s: any): [number, number] | undefined => (PLACED_AT_OSM[s.ps]?.stop ? undefined : (PLACED_AT_OSM[s.ps]?.at ?? s.coords));
const located = listings.filter((s) => standsAt(s));

// The operator numbers a stop once per line and direction, so one pole shows up under many
// `ps` ids (one interchange appears 20 times). Collapse by identity: the live-panel token
// first, then the same name within 80 m — published coordinates wobble a few metres between
// pages, while genuinely opposite poles get distinct names.
const MERGE_RADIUS_M = 80;
const canonicalByPs = new Map<number, string>();
const clusters: any[] = [];
const byToken = new Map<string, any>();

for (const s of located) {
  const [lat, lng] = standsAt(s)!;
  let stop = s.token ? byToken.get(s.token) : undefined;
  if (!stop) {
    // Identical coordinates mean the same pole even under another label (Galician and
    // Spanish spellings). Two different tokens are two panels; one side tokenless, or both,
    // can still be the same pole listed twice — nine poles once shipped as eighteen stops.
    const mergeable = (c: any) => !(c.officialToken && s.token);
    stop =
      clusters.find((c) => mergeable(c) && haversine(c.lat, c.lng, lat, lng) === 0) ||
      clusters.find((c) => mergeable(c) && c.name === s.name && haversine(c.lat, c.lng, lat, lng) <= MERGE_RADIUS_M);
  }
  if (!stop) {
    stop = {
      id: `s${s.ps}`, // the first ps seen at this pole becomes the stable id
      code: s.token || String(s.ps),
      officialIds: [] as number[],
      officialToken: s.token || null,
      name: s.name,
      aliases: [] as string[],
      lat,
      lng,
      samples: 0,
      ...(PLACED_AT_OSM[s.ps] ? { positionSource: 'osm' as const } : {}),
      lines: [] as string[], // filled from the itineraries below: one source of truth
      zone: '',
      // null = nobody has surveyed it. The dataset used to invent step-free access and no shelter.
      shelter: null as boolean | null,
      bench: null as boolean | null,
    };
    clusters.push(stop);
    if (s.token) byToken.set(s.token, stop);
  }

  // A pole with a live panel keeps that identity even when a tokenless twin reached the
  // cluster first; without this five poles lost their scannable code and their own label.
  if (s.token && !stop.officialToken) {
    stop.officialToken = s.token;
    stop.code = s.token;
    if (stop.name !== s.name) stop.aliases.push(stop.name);
    stop.name = s.name;
    byToken.set(s.token, stop);
  }

  // Average the published coordinates instead of trusting whichever page came first.
  stop.lat = (stop.lat * stop.samples + lat) / (stop.samples + 1);
  stop.lng = (stop.lng * stop.samples + lng) / (stop.samples + 1);
  stop.samples++;
  if (s.name !== stop.name && !stop.aliases.includes(s.name)) stop.aliases.push(s.name);
  if (!UNLISTED[s.ps]) stop.officialIds.push(s.ps);
  canonicalByPs.set(s.ps, stop.id);
}

/**
 * Twelve poles are published with no coordinates. One carries the live-panel token of a pole
 * already here, and is that pole listed again on another itinerary; the rest are where
 * PLACED_AT_OSM says. Dropping them cost line 13's return the busiest interchange in the
 * city and four more stops, and the bus from Calde six. tools/test.ts pins the count.
 */
let dropped = 0;
for (const s of listings) {
  if (canonicalByPs.has(s.ps)) continue;
  const pole = (s.token && byToken.get(s.token)) || clusters.find((c) => c.id === PLACED_AT_OSM[s.ps]?.stop);
  if (!pole) {
    dropped++;
    continue;
  }
  pole.officialIds.push(s.ps);
  if (s.name !== pole.name && !pole.aliases.includes(s.name)) pole.aliases.push(s.name);
  canonicalByPs.set(s.ps, pole.id);
}
/** The router was fed only the listings that had the operator's coordinates. */
const routedPs = new Set<number>(raw.stops.filter((s: any) => s.coords).map((s: any) => s.ps));

// ---- the operator's pin against the surveyed pole ------------------------------------

/**
 * Coordinates are the operator's, with two exceptions. One the data itself proves: two
 * consecutive stops of one direction cannot be six metres apart, so a pin that duplicates
 * its neighbour's is a mis-entered coordinate. When a stop is in such a pair AND the OSM
 * importer recorded where the same-named pole is, that position is used and the stop says
 * so (`positionSource: 'osm'`). Either condition alone is only reported. The other is a
 * pole somebody has looked at and found where OSM puts it (POLE_SEEN_AT_OSM in lib.ts),
 * taken from the same record.
 */
const DUPLICATE_PIN_M = 30;
const clusterById = new Map<string, any>(clusters.map((c: any) => [c.id, c]));
const duplicatePairs: [string, string, number][] = [];
for (const line of raw.lines) {
  for (const dir of line.directions) {
    const ids = dir.stops.map((ps: number) => canonicalByPs.get(ps)).filter(Boolean) as string[];
    for (let i = 1; i < ids.length; i++) {
      const a = clusterById.get(ids[i - 1]);
      const b = clusterById.get(ids[i]);
      if (!a || !b || a === b) continue;
      const m = haversine(a.lat, a.lng, b.lat, b.lng);
      if (m < DUPLICATE_PIN_M && !duplicatePairs.some(([x, y]) => x === a.id && y === b.id)) duplicatePairs.push([a.id, b.id, m]);
    }
  }
}
const suspects = new Set(duplicatePairs.flatMap(([a, b]) => [a, b]));
const repositioned: string[] = [];

const stops = clusters.map((c) => {
  const { samples, ...rest } = c;
  const surveyed = amenities[c.id];
  const moved = (suspects.has(c.id) || c.id in POLE_SEEN_AT_OSM) && surveyed?.position ? surveyed.position : null;
  if (moved) repositioned.push(c.id);
  const lat = moved ? moved[0] : c.lat;
  const lng = moved ? moved[1] : c.lng;
  return {
    ...rest,
    lat: Number(lat.toFixed(7)),
    lng: Number(lng.toFixed(7)),
    ...(moved ? { positionSource: 'osm' as const } : {}),
    zone: zoneFor(lat, lng),
    shelter: surveyed?.shelter ?? null,
    bench: surveyed?.bench ?? null,
  };
});

// Nearest-anchor alone draws Voronoi cells that cut across streets; two rounds of
// majority-vote smoothing over each stop's neighbours make the zones contiguous.
for (let pass = 0; pass < 2; pass++) {
  const smoothed = stops.map((stop: any) => {
    const votes: Record<string, number> = {};
    stops
      .map((other: any) => ({ other, d: haversine(stop.lat, stop.lng, other.lat, other.lng) }))
      .sort((a: any, b: any) => a.d - b.d)
      .slice(0, 9)
      .forEach(({ other, d }: any) => {
        votes[other.zone] = (votes[other.zone] || 0) + 1 / (1 + d / 100); // closer neighbours count for more
      });
    return Object.entries(votes).sort((a, b) => b[1] - a[1])[0][0];
  });
  stops.forEach((stop: any, i: number) => (stop.zone = smoothed[i]));
}
const collapsed = located.length - stops.length;
const stopById = new Map(stops.map((s: any) => [s.id, s]));

// ---- lines -------------------------------------------------------------------

/** A road without what lies between its first pass by a corner and its last. */
function turnedAt(path: [number, number][], corner: [number, number]): [number, number][] {
  const passes = path.flatMap((v, k) => (haversine(v[0], v[1], ...corner) < 20 ? [k] : []));
  if (passes.length < 2) throw new Error(`no road turns at ${corner}`);
  return [...path.slice(0, passes[0] + 1), ...path.slice(passes.at(-1))];
}

const routeMap = new Map<string, any>(routes.map((r: any) => [`${r.lineId}|${r.direction}`, r]));
/** 5 decimals is ~1 m, plenty for a drawn polyline, and roughly halves the payload. */
const round = (p: [number, number][]) => p.map(([lat, lng]) => [Number(lat.toFixed(5)), Number(lng.toFixed(5))] as [number, number]);
const sum = (xs: number[]) => xs.reduce((n, x) => n + x, 0);

let fallbackIdx = 0;
let osmCount = 0;
let osrmCount = 0;
const lines = raw.lines.map((line: any) => {
  const color = KNOWN_COLORS[line.id] || KNOWN_COLORS[line.number] || FALLBACK_COLORS[fallbackIdx++ % FALLBACK_COLORS.length];

  const directions = line.directions.map((dir: any, i: number) => {
    const dirId = i === 0 ? 'ida' : 'volta';
    const { listed, turnsAt } = itinerary(line.id, i, dir.stops);
    const geo = routeMap.get(`${line.id}|${dirId}`);
    // A stop put in at either end is where it starts or where it goes.
    const endAt = (end: { ps: number; added: boolean }, said: string): string => (end.added ? listings.find((s) => s.ps === end.ps).name : said);
    const destination = endAt(listed.at(-1)!, dir.destination);

    // Map the itinerary's per-line ids onto the collapsed physical stops. The router was
    // fed only the stops that had coordinates, so its arrays are indexed against THAT
    // subset: `geoPos` walks it separately, and a pole recovered since (never sent
    // to the router) must not advance it.
    const kept: number[] = []; // positions in the router's arrays
    const routedLeg: number[] = []; // for each stop, the router's leg the bus is on when it leaves it
    let stopIds: string[] = [];
    let geoPos = -1;
    const twice: { stop: string; after: string; before: string | undefined }[] = [];
    listed.forEach(({ ps, added, stays }, at) => {
      const canonical = canonicalByPs.get(ps);
      if (!canonical) return; // no coordinates: the router never saw it either
      // What is put in was never sent to the router; what is taken out was, and its arrays still count it.
      const routed = !added && routedPs.has(ps);
      if (routed) geoPos++;
      if (!stays) return;
      // Kept once, or the leg indices break; a pole the route comes back by is noted on the side.
      if (stopIds.includes(canonical)) {
        twice.push({ stop: canonical, after: stopIds[stopIds.length - 1], before: listed.slice(at + 1).map((next) => canonicalByPs.get(next.ps)).find(Boolean) });
        return;
      }
      if (routed) kept.push(geoPos);
      routedLeg.push(kept.length - 1);
      stopIds.push(canonical);
    });

    stopIds.forEach((sid: string) => {
      const stop: any = stopById.get(sid);
      if (stop && !stop.lines.includes(line.id)) stop.lines.push(line.id);
    });

    let dirStops = stopIds.map((sid: string) => stopById.get(sid));
    const surveyed = realRoute(line.number, dirStops);
    if (surveyed) osmCount++;
    else if (geo) osrmCount++;

    // A repaired order means the router's legs no longer line up with the stops: they are
    // dropped rather than silently mismatched, and the direction's own average speed stands in.
    const reordered = Boolean(surveyed && surveyed.order.some((v, k) => v !== k));
    if (surveyed && reordered) {
      stopIds = surveyed.order.map((i: number) => stopIds[i]);
      dirStops = surveyed.order.map((i: number) => dirStops[i]);
    }

    // Where along the way from one stop to the next it comes back by: the share of the two straight lines. Not at the end, where nobody boards.
    const again = twice.flatMap(({ stop, after, before }) => {
      if (!before) return [];
      const [a, b, c] = [after, stop, before].map((id) => stopById.get(id) as any);
      const [to, from] = [haversine(a.lat, a.lng, b.lat, b.lng), haversine(b.lat, b.lng, c.lat, c.lng)];
      return [{ stop, after, share: Number((to / (to + from || 1)).toFixed(2)) }];
    });

    const road: [number, number][] = surveyed ? round(surveyed.path) : geo ? round(geo.path) : dirStops.map((st: any) => [st.lat, st.lng] as [number, number]);
    const path = turnsAt ? turnedAt(road, turnsAt) : road;
    const stopPathIndex = surveyed || geo ? stopVertices(path, dirStops) : [];

    // geo arrays are indexed by the original itinerary; re-slice them to the kept stops.
    const osrmMeters: number[] = geo ? kept.slice(0, -1).map((idx: number, k: number) => sumRange(geo.legMeters, idx, kept[k + 1])) : [];
    const osrmSeconds: number[] = geo ? kept.slice(0, -1).map((idx: number, k: number) => sumRange(geo.legSeconds, idx, kept[k + 1])) : [];

    // Distances follow whatever line is drawn; times keep the speed OSRM measured on that
    // corridor and apply it to the real length. OSM maps where a bus goes, not how long it takes.
    // So are they on a car's route once a stop is put in, which the router has no leg for.
    const drawn = surveyed || turnsAt || listed.some(({ added }) => added);
    const legMeters: number[] = drawn ? stopPathIndex.slice(0, -1).map((v, k) => Math.round(pathLength(path, v, stopPathIndex[k + 1]))) : osrmMeters;
    const metresPerSecond = sum(osrmSeconds) > 0 ? sum(osrmMeters) / sum(osrmSeconds) : 6;
    const legSeconds: number[] = drawn
      ? legMeters.map((m, k) => {
          const leg = routedLeg[k];
          return Math.round(!reordered && osrmMeters[leg] > 0 ? (osrmSeconds[leg] * m) / osrmMeters[leg] : m / metresPerSecond);
        })
      : osrmSeconds;

    return {
      id: dirId,
      name: `Sentido ${destination}`,
      origin: endAt(listed[0], dir.origin),
      destination,
      stops: stopIds,
      ...(again.length ? { again } : {}),
      geometrySource: surveyed ? 'osm' : geo ? 'osrm' : 'straight',
      pathCoordinates: path,
      stopPathIndex,
      legMeters,
      legSeconds,
      totalMeters: sum(legMeters),
    };
  });

  // The page's own title, but for a line whose first stop is put right.
  const name = `${directions[0].origin} - ${directions[0].destination}`;
  return {
    id: line.id,
    number: line.number,
    name,
    color,
    category: categoryFor(line),
    days: line.days,
    frequency: line.frequency,
    firstDeparture: line.firstDeparture,
    lastDeparture: line.lastDeparture,
    description: `${name}. ${line.days}. ${line.frequency}.`,
    services: placed(line.id, timetable(line.id, line.services), directions),
    directions,
  };
});

// ---- the runs that go another way ---------------------------------------------

/** The road a way takes from one of its stops to another, where it calls on it, and how fast the bus goes. */
function roadOf(direction: any, first: string, last: string) {
  const [a, b] = [direction.stops.indexOf(first), direction.stops.indexOf(last)];
  const start = direction.stopPathIndex[a];
  return {
    road: direction.pathCoordinates.slice(start, direction.stopPathIndex[b] + 1) as [number, number][],
    calls: new Map<string, number>(direction.stops.slice(a, b + 1).map((id: string, k: number) => [id, direction.stopPathIndex[a + k] - start])),
    pace: sum(direction.legMeters) / sum(direction.legSeconds),
  };
}

/** Puts on a way of a line, at `at` in its list, the stops only some of its runs call at, and the road they take to them. */
function branch(line: any, direction: any, at: number, added: string[], { road, calls, pace }: ReturnType<typeof roadOf>): void {
  const stops: string[] = direction.stops.toSpliced(at, 0, ...added);
  const onRoad = stops.map((id) => calls.get(id) ?? -1);
  const legs: number[] = [];
  for (let i = Math.max(at - 1, 0); i < Math.min(at + added.length, stops.length - 1); i++) {
    const [a, b] = [stopById.get(stops[i]), stopById.get(stops[i + 1])] as any[];
    // Where the other road meets the usual one's list no run goes from the one stop to the next, and nothing reads the leg.
    legs.push(Math.round(onRoad[i] >= 0 && onRoad[i + 1] >= 0 ? pathLength(road, onRoad[i], onRoad[i + 1]) : haversine(a.lat, a.lng, b.lat, b.lng)));
  }
  const replaced = at > 0 && at < direction.stops.length ? 1 : 0;
  direction.legMeters.splice(Math.max(at - 1, 0), replaced, ...legs);
  direction.legSeconds.splice(Math.max(at - 1, 0), replaced, ...legs.map((m) => Math.round(m / pace)));
  direction.stopPathIndex.splice(at, 0, ...added.map(() => -1));
  direction.stops = stops;
  direction.branch = { path: road, stopPathIndex: onRoad };
  const order = (id: string) => raw.lines.findIndex((l: any) => l.id === id);
  for (const id of added) {
    const stop: any = stopById.get(id);
    if (!stop.lines.includes(line.id)) stop.lines = [...stop.lines, line.id].sort((a, b) => order(a) - order(b));
  }
}

/**
 * What the council decided on 18 February 2026 and the operator's own feed carried in December, which the page this is read
 * from has not taken in. At weekends and on holidays the 1.2 goes where the 1.4 always does, by Avda. Infanta Elena.
 */
{
  const [line, other] = ['1.2', '1.4'].map((id) => lines.find((l: any) => l.id === id));
  const [weekdays, weekend] = line.services;
  line.directions.forEach((direction: any, i: number) => {
    const usual: string[] = direction.stops.filter((id: string) => !other.directions[i].stops.includes(id));
    const added: string[] = other.directions[i].stops.filter((id: string) => !direction.stops.includes(id));
    const theirs: string[] = other.directions[i].stops;
    const [before, after] = [theirs[theirs.indexOf(added[0]) - 1], theirs[theirs.indexOf(added.at(-1)!) + 1]];
    branch(line, direction, direction.stops.indexOf(after), added, roadOf(other.directions[i], before, after));
    (weekdays.only ??= []).push({ place: 'Avda. Infanta Elena', way: direction.id, stops: added, runs: [] });
    (weekend.only ??= []).push({ place: 'Benigno Rivera', way: direction.id, stops: usual, runs: [] });
  });
}

/**
 * And four times a weekday the 3.2 goes on to Nadela, the way the 11 to Santa Comba does. Nobody prints when it is at either
 * end: the feed has it at Torre de Núñez at 24 past and in Nadela at 25, as the paper that asked the council does.
 */
{
  const line = lines.find((l: any) => l.id === '3.2');
  const [ida, volta] = line.directions;
  const [torre, nadela] = ['s482', 's1111'];
  const on: any = lines.find((l: any) => l.id === '11-Santa Comba').directions[0];
  const there = roadOf(on, torre, nadela);
  const beyond = on.stops.slice(on.stops.indexOf(torre) + 1, on.stops.indexOf(nadela) + 1);
  const home = roadOf(volta, torre, volta.stops[1]);
  branch(line, ida, ida.stops.length, beyond, there);
  const back = [...there.road].reverse();
  branch(line, volta, 0, [nadela], { ...there, road: [...back, ...home.road], calls: new Map([[nadela, 0], [volta.stops[1], back.length + home.calls.get(volta.stops[1])!]]) });

  const at = (hour: number, minute: string) => `${String(hour).padStart(2, '0')}:${minute}`;
  const hours = Array.from({ length: 15 }, (_, i) => i + 7); // Tolda's, 07:30 to 21:30
  const only = (goOn: number[]) => [
    { place: 'Nadela', way: 'ida', stops: beyond, runs: goOn.map((h) => ({ timingPoint: 'Sindicatos', time: at(h, '00'), at: at(h, '25') })) },
    { place: 'Nadela', way: 'volta', stops: [nadela], runs: goOn.map((h) => ({ timingPoint: 'Tolda', time: at(h, '30'), at: at(h, '25') })) },
    { place: ida.destination, way: 'ida', stops: [torre], runs: hours.map((h) => ({ timingPoint: 'Sindicatos', time: at(h, '00'), ...(goOn.includes(h) ? {} : { at: at(h, '24') }) })) },
    { place: ida.destination, way: 'volta', stops: [torre], runs: hours.filter((h) => !goOn.includes(h)).map((h) => ({ timingPoint: 'Tolda', time: at(h, '30'), at: at(h, '24') })) },
  ];
  const [every] = line.services;
  line.services = [
    { ...every, days: ['laborable'], only: only([8, 13, 15, 18]) },
    { ...every, days: ['sabado', 'domingo'], only: only([]) },
  ];
}

/**
 * The timetable's places as stops. It prints the ends of a line as the line's own title does --
 * "Campus", "Ramil", "Tolda" -- which no stop is called, or a stop short of the end is: at "Bóveda" the
 * 11 was timed at "Barbaín (dir. Bóveda)", and the 13 at the first of the seven stops in As Gándaras. The end of the
 * line is where it turns, and one bus is not in two places at the minute printed.
 */
function placed(id: string, services: any[], directions: { stops: string[] }[]) {
  const ENDS: Record<string, 0 | -1> = {
    Campus: 0, Piringalla: 0, 'O Ceao': -1, Ramil: -1, Tolda: -1, Abella: -1, Bóveda: -1, Pías: -1, 'Cemiterio San Froilán': -1, 'Pol. As Gándaras': -1, 'As Gándaras': -1,
  };
  // The 6 has no stop called Obras Públicas: the network's own plan writes its last bus in at "Fogar Sta. María", the stop beside it.
  // And the 5.1 passes two others of Ramón Ferreiro before the one at Fonte do Rei.
  // Montirón is the pole the council's contract with the operator writes as "Rúa Virxe da Esperanza fte. al nº 3, dir. Montirón",
  // the only one it gives that name; the road gets the 3.1 there within a minute of the printed time, both ways.
  // And the 3.2 is at "Tolda" at half past on its way back, at the one stop of A Tolda there: the operator's feed starts it there.
  // The 11's "Nadela" is the end of the line past it: held at Nadela both ways, the one bus left Santa Comba six minutes before it got there.
  const ELSEWHERE: Record<string, string> = { '6 Obras Públicas': 's68', '5.1 R. Ferreiro (Fte. Rei)': 's390', '3.1 Montirón': 's417', '3.2 Montirón': 's417', '3.2 Tolda': 's431', '11-Santa Comba Nadela': 's1113' };
  const names = directions.map(({ stops }) => stops.map((s) => (stopById.get(s) as any).name as string));
  const known = (place: string): string[] | undefined => {
    const there = ELSEWHERE[`${id} ${place}`];
    if (there) return [there];
    if (place in ENDS) return [...new Set(directions.map(({ stops }, way) => stops.at(way ? -1 - ENDS[place] : ENDS[place])!))];
  };
  const found = (place: string) => known(place) ?? directions.flatMap(({ stops }, way) => stops[anchorIndex(place, names[way])] ?? []);
  const sure = (place: string, stops: string[]) => {
    if (!stops.length) throw new Error(`the ${id}'s timetable names "${place}", which is none of its stops`);
    return [...new Set(stops)];
  };
  return services.map(({ rows, ends, only, ...service }) => ({
    ...service,
    rows: rows.map((row: any) => ({ ...row, ...(known(row.timingPoint) ? { stops: known(row.timingPoint) } : {}) })),
    ...(ends ? { ends: ends.map((e: any) => ({ ...e, stops: sure(e.place, found(e.place)) })) } : {}),
    // The list of stops stars the ones only some runs call at ("Igrexa Muxa *"); with none starred, the place's own.
    ...(only ? { only: only.map((o: any) => {
      const all = [...new Set(directions.flatMap(({ stops }) => stops))].map((s) => stopById.get(s) as any);
      const starred = all.filter((s) => s.name.endsWith('*'));
      return { ...o, stops: sure(o.place, (starred.length ? starred : all.filter((s) => s.name.startsWith(o.place))).map((s) => s.id)) };
    }) } : {}),
  }));
}

// A stop nothing serves is dead weight in every list and filter.
const served = stops.filter((s: any) => s.lines.length > 0);
const orphaned = stops.length - served.length;

// Route geometry is 92% of the line data and only needed once a map is on screen, so it ships as its own file.
type Road = { path: [number, number][]; stopPathIndex: number[] };
const geometry: Record<string, Road & { branch?: Road }> = {};
const slimLines = lines.map((line: any) => ({
  ...line,
  directions: line.directions.map((dir: any) => {
    const { pathCoordinates, stopPathIndex, branch: other, ...rest } = dir;
    if (stopPathIndex?.length) geometry[`${line.id}|${dir.id}`] = { path: pathCoordinates, stopPathIndex, ...(other ? { branch: other } : {}) };
    return rest;
  }),
}));

// Refuse to replace good data with a bad scrape: a tenth of the stops or lines going missing
// is a broken run, not a timetable change, and writing it would destroy the working files.
for (const [file, built] of [['stops.json', served], ['lines.json', slimLines]] as const) {
  const path = at('src', 'data', file);
  const before = existsSync(path) ? (readJson<unknown[]>(path)).length : 0;
  if (built.length < before * 0.9) throw new Error(`${file}: built ${built.length}, previously ${before}. That is a broken run, not a timetable change — nothing written.`);
}

writeJson(at('src', 'data', 'stops.json'), served);
writeJson(at('src', 'data', 'lines.json'), slimLines);
writeJson(at('src', 'data', 'route-geometry.json'), geometry, false);

console.log(`stops : ${served.length} physical poles written`);
console.log(`        ${collapsed} duplicate operator ids collapsed, ${dropped} without coordinates, ${orphaned} served by no line`);
console.log(`        ${repositioned.length} placed at the pole OSM surveys under the same name, the operator's pin duplicating a neighbour's or the pole seen there: ${repositioned.join(', ') || 'none'}`);
for (const [a, b, m] of duplicatePairs) {
  if (!repositioned.includes(a) && !repositioned.includes(b)) console.log(`        left as published: ${a} and ${b} are ${Math.round(m)} m apart in one direction`);
}
console.log(`lines : ${lines.length} written`);
console.log(`routes: ${Object.keys(geometry).length} directions with street geometry`);
console.log(`        ${osmCount} drawn from the itinerary surveyed in OSM, ${osrmCount} from OSRM`);
console.log(`sizes : lines.json ${(JSON.stringify(slimLines).length / 1024).toFixed(0)} KB (bundled) + route-geometry.json ${(JSON.stringify(geometry).length / 1024).toFixed(0)} KB (lazy)`);
