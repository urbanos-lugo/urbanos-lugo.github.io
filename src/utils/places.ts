/**
 * Where things are: the walking estimate, the landmarks, what somebody typed resolved to
 * a place, and the stops and lines near a point. Pure functions, no React.
 */
import { BUS_STOPS, lineById, stopById } from '../data/transitData';
import PLACES from '../data/places.json';
import OFFICIAL_PLACES from '../data/official-places.json';
import STREETS from '../data/streets.json';
import { Lang, translations } from '../i18n/translations';
import { BusStop, BusLine } from '../types';
import { beginsWithWords, matchesQuery, matchesWordsEitherWay, calculateRelevanceScore, normalizeText, prepareForSearch } from './searchUtils';
import { getDistanceMeters } from './geo';
import { asAddress, findDoor, type AddressStreet, type Door } from './addresses';

/**
 * The first guess at a walk, before the router answers: straight line x 1.35 at 75 m/min.
 * Re-measured over 1,022 real hops the median detour is x1.36, so this under-states half
 * of them; it stays because every screen that shows it is corrected by `walkRouter` within
 * milliseconds, and raising it would flash a worse number on the way to the right one.
 */
const WALK_DETOUR_FACTOR = 1.35;
const WALK_METRES_PER_MINUTE = 75;

export function estimateWalk(straightLineMeters: number): { meters: number; minutes: number } {
  const meters = Math.round(straightLineMeters * WALK_DETOUR_FACTOR);
  return { meters, minutes: Math.max(1, Math.round(meters / WALK_METRES_PER_MINUTE)) };
}

/**
 * The places people name instead of a stop. Each coordinate is the one OSM gives for the
 * feature (`pnpm run check:landmarks` checks it); for a street it is a point on the way.
 */
export const LUGO_LANDMARKS = [
  { name: 'Praza Maior / Concello de Lugo', lat: 43.0098, lng: -7.5562, zone: 'Casco Histórico' },
  { name: 'Catedral de Lugo (Porta de Santiago)', lat: 43.0084, lng: -7.5583, zone: 'Casco Histórico' },
  { name: 'Praza de Santo Domingo', lat: 43.0112, lng: -7.5552, zone: 'Casco Histórico' },
  { name: 'Rúa da Raiña / Praza de España', lat: 43.0104, lng: -7.5568, zone: 'Casco Histórico' },
  { name: 'Estación de Autobuses de Lugo (Praza da Constitución)', lat: 43.00834, lng: -7.55342, zone: 'Centro' },
  { name: 'Estación de Ferrocarril Adif (Praza Conde Fontao)', lat: 43.0151, lng: -7.55216, zone: 'Estación Tren' },
  { name: 'Centro Comercial As Termas', lat: 43.03682, lng: -7.56956, zone: 'As Termas' },
  { name: 'Parque Rosalía de Castro', lat: 43.00581, lng: -7.55957, zone: 'Sur' },
  { name: 'Parque da Milagrosa', lat: 43.02229, lng: -7.56328, zone: 'A Milagrosa' },
  { name: 'Pazo de Feiras e Congresos de Lugo', lat: 43.00312, lng: -7.56828, zone: 'Ribeira Miño' },
  { name: 'Complexo Deportivo Palomar / Ancar', lat: 43.00391, lng: -7.57247, zone: 'Oeste' },
  { name: 'Piscina Municipal As Pedreiras', lat: 42.99154, lng: -7.54363, zone: 'As Pedreiras' },
  { name: 'Pazo Provincial dos Deportes (CB Breogán)', lat: 42.99125, lng: -7.54534, zone: 'As Pedreiras' },
  { name: 'Centro Comercial Abella (Antigo)', lat: 43.01502, lng: -7.57388, zone: 'Casás' },
  // The library building, not the centroid of the campus polygon, which is 237 m from any stop.
  { name: 'Intercentros Campus Universitario USC', lat: 42.99234, lng: -7.54545, zone: 'Campus' },
  { name: 'Facultade de Veterinaria USC', lat: 42.9948, lng: -7.5463, zone: 'Campus' },
  { name: 'Hospital Lucus Augusti (HULA)', lat: 43.0197, lng: -7.5327, zone: 'HULA' },
  { name: 'Rolda das Fontiñas', lat: 43.00688, lng: -7.54715, zone: 'Fontiñas' },
  { name: 'Avenida da Coruña', lat: 43.01974, lng: -7.56259, zone: 'A Milagrosa' },
  { name: 'Avenida Ramón Ferreiro', lat: 43.0048, lng: -7.5528, zone: 'Sur' },
  { name: 'Avenida de Magoi', lat: 42.99478, lng: -7.55032, zone: 'Magoi' },
  { name: 'Avenida das Américas', lat: 43.01099, lng: -7.56763, zone: 'Oeste' },
  { name: 'Fonte dos Ranchos', lat: 43.0135, lng: -7.5672, zone: 'Oeste' },
  { name: 'Barrio da Ponte / Ponte Romana', lat: 43.0012, lng: -7.5662, zone: 'A Ponte' },
  { name: 'A Piringalla (Rúa Lavandeira)', lat: 43.02649, lng: -7.56855, zone: 'A Piringalla' },
  { name: 'Polígono Industrial O Ceao (ITV)', lat: 43.04672, lng: -7.56771, zone: 'O Ceao' },
  { name: 'Polígono As Gándaras', lat: 43.0340, lng: -7.5551, zone: 'As Gándaras' },
  { name: 'Cemiterio Municipal San Froilán', lat: 42.9855, lng: -7.5807, zone: 'Cemiterio' },
];

export type Landmark = (typeof LUGO_LANDMARKS)[number];

/**
 * The places most trips are to or from, one tap in the planner. `query` must be a name
 * `resolveLocationQuery` finds; tools/test.ts checks each resolves to a distinct place.
 */
export const QUICK_DESTINATIONS: { label: string; query: string }[] = [
  { label: 'Hospital HULA', query: 'Hospital Lucus Augusti (HULA)' },
  { label: 'Campus USC', query: 'Intercentros Campus Universitario USC' },
  { label: 'CC As Termas', query: 'Centro Comercial As Termas' },
  { label: 'Estación Adif', query: 'Estación de Ferrocarril Adif (Praza Conde Fontao)' },
  { label: 'Praza Maior', query: 'Praza Maior / Concello de Lugo' },
  { label: 'Polígono O Ceao', query: 'Polígono Industrial O Ceao (ITV)' },
  { label: 'Fonte dos Ranchos', query: 'Fonte dos Ranchos' },
];

export interface LocationResolution {
  name: string;
  lat: number;
  lng: number;
  nearestStop: BusStop;
  walkMeters: number;
  walkMinutes: number;
  isCustomLocation: boolean;
}

/** Nearest stop to a point, with the estimated WALK there — not the crow's distance. */
export function getNearestStopToCoords(lat: number, lng: number): { stop: BusStop; walkMeters: number; walkMinutes: number } {
  let closest = BUS_STOPS[0];
  let minDistance = Infinity;
  for (const stop of BUS_STOPS) {
    const dist = getDistanceMeters(lat, lng, stop.lat, stop.lng);
    if (dist < minDistance) {
      minDistance = dist;
      closest = stop;
    }
  }
  const walk = estimateWalk(minDistance);
  return { stop: closest, walkMeters: walk.meters, walkMinutes: walk.minutes };
}

const atStop = (stop: BusStop): LocationResolution => ({
  name: stop.name,
  lat: stop.lat,
  lng: stop.lng,
  nearestStop: stop,
  walkMeters: 0,
  walkMinutes: 0,
  isCustomLocation: false,
});

const atPlace = (name: string, lat: number, lng: number): LocationResolution => {
  const nearest = getNearestStopToCoords(lat, lng);
  return { name, lat, lng, nearestStop: nearest.stop, walkMeters: nearest.walkMeters, walkMinutes: nearest.walkMinutes, isCustomLocation: true };
};

const scoreStop = (s: BusStop, q: string) =>
  Math.max(calculateRelevanceScore(s.name, s.code, s.id, q, s.zone), ...(s.aliases ?? []).map((a) => calculateRelevanceScore(a, s.code, s.id, q, s.zone)));

/** Stops ranked by relevance to a query, best first, aliases included. */
export function rankStops(q: string): { stop: BusStop; score: number }[] {
  return BUS_STOPS.map((stop) => ({ stop, score: scoreStop(stop, q) }))
    .filter((c) => c.score > 0)
    .sort((a, b) => b.score - a.score);
}

/**
 * A point with a name: a place (`pnpm run data:places`: OSM's and the chains' own in
 * `places.json`, the health service's and the Xunta's in `official-places.json`, apart for
 * their licence) or a street of the walking network (`streets.json`).
 */
type Named = { name: string; lat: number; lng: number; instead?: string };
const NAMED_PLACES: Named[] = [...PLACES, ...OFFICIAL_PLACES];

/**
 * The doors, street and number (addresses.ts), loaded once a query asks for one: 128 KB in gzip
 * that the first screen does not wait for. The planner's worker never loads them: the page sends
 * it the doors its question names (knowDoors), or the file would be fetched and kept twice.
 */
let doorBook: readonly AddressStreet[] | null = null;
let doorLoad: Promise<void> | null = null;
const knownDoors = new Map<string, Door>();

export function loadAddresses(): Promise<void> {
  doorLoad ??= import('../data/addresses.json').then(
    (file) => {
      doorBook = file.default.streets as unknown as AddressStreet[];
      resolved.clear(); // a door asked for before the file came was answered by its street
    },
    (error: unknown) => {
      doorLoad = null; // offline before it was kept: asked again next time
      throw error;
    },
  );
  return doorLoad;
}

export const addressesLoaded = (): boolean => doorBook !== null;

/** The door a query names, street and number, or a point's nearest door; null when none, or no doors here yet. */
export function doorFor(q: string): Door | null {
  const point = asPoint(q);
  return knownDoors.get(q.trim()) ?? (doorBook && (point ? nearestDoor(doorBook, point) : findDoor(doorBook, q)));
}

/**
 * A point picked on the map, as every field, list and link carries a place: a query, written as
 * RFC 5870's geo URI to five decimals (about a metre). Its door's name would not do: the nearest
 * door was 52 m off at the median of a 200 m grid over the served city, and 8 of 709 such names
 * found a stop that begins the same way, one a kilometre off.
 */
export const pointQuery = (lat: number, lng: number): string => `geo:${lat.toFixed(5)},${lng.toFixed(5)}`;
const GEO = /^geo:(-?\d{1,2}(?:\.\d{1,7})?),(-?\d{1,3}(?:\.\d{1,7})?)$/i;
/** Further than this from every stop a point is no trip of this network's: a link's point in Madrid finds no route. */
const POINT_REACH_M = 3000;

/** The point a query is, or null: not a geo URI, or nowhere near the network. */
export function asPoint(q: string): { lat: number; lng: number } | null {
  const m = q.trim().match(GEO);
  if (!m) return null;
  const [lat, lng] = [Number(m[1]), Number(m[2])];
  return BUS_STOPS.some((s) => getDistanceMeters(lat, lng, s.lat, s.lng) <= POINT_REACH_M) ? { lat, lng } : null;
}

function nearestDoor(streets: readonly AddressStreet[], { lat, lng }: { lat: number; lng: number }): Door | null {
  let best: Door | null = null;
  let gap = Infinity;
  for (const [street, doors] of streets)
    for (const [n, dLat, dLng] of doors) {
      const d = getDistanceMeters(lat, lng, dLat, dLng);
      if (d < gap) [gap, best] = [d, { name: `${street}, ${n}`, lat: dLat, lng: dLng }];
    }
  return best;
}

/** A door this close is where the point is; up to the next, the point is near it; further, it has no name of its own. */
const AT_DOOR_M = 40;
const NEAR_DOOR_M = 250;

/** What a picked point is called: its door, near its door, or a point on the map. Never typed by anyone, so never read from a link. */
export function pointName(point: { lat: number; lng: number }, door: Door | null, lang: Lang): string {
  const t = translations(lang).planner;
  const gap = door ? getDistanceMeters(point.lat, point.lng, door.lat, door.lng) : Infinity;
  return door && gap <= AT_DOOR_M ? door.name : door && gap <= NEAR_DOOR_M ? t.nearDoor(door.name) : t.mapPoint;
}

/** The doors a question names, found on the page, for the worker that plans it. */
export function knowDoors(doors: Record<string, Door>): void {
  for (const [q, door] of Object.entries(doors)) knownDoors.set(q.trim(), door);
  if (Object.keys(doors).length) resolved.clear();
}

/** A door goes over a street matched by its words (600), under a stop begun whole (800): «Avda. Coruña 131» picked from the list is the stop. */
const DOOR_SCORE = 700;

/** The house number off the end: the streets carry none, so «Rúa Río Neira 20» is the street. */
const streetPart = (q: string) => q.replace(/[\s,]+(?:n[º°o.]?\s*)?\d+\s*[a-z]?$/i, '').trim() || q;

/** 1 for a name typed whole, which goes first among equal scores: «Rúa J» before «Rúa de Juana Ibarbourou». */
const typedWhole = (name: string, q: string) => (normalizeText(name) === normalizeText(q) ? 1 : 0);

/** Named points by relevance to a query, best first: the name's own match, else word by word. */
/** How well a place's or a street's name answers what was typed: its words in order, or all of them in any order. */
const nameScore = (name: string, q: string) => calculateRelevanceScore(name, '', '', q) || (matchesWordsEitherWay(name, q) ? 250 : 0);

function rankNamed(list: Named[], q: string): { place: Named; score: number }[] {
  return list
    .map((place) => ({ place, score: nameScore(place.name, q) }))
    .filter((c) => c.score > 0)
    .sort((a, b) => b.score - a.score || typedWhole(b.place.name, q) - typedWhole(a.place.name, q));
}

/**
 * The places and streets for a query, a place first on a tie: what the search rows offer beside
 * the stops and landmarks. A street is tried with its number first, «Rúa Número 85» being a name.
 * With its door found, the street is the same place told less exactly, and comes after it:
 * «Ronda da Muralla 195» matched the street whole, over the door.
 */
export function rankPlaces(q: string): { place: Named; score: number }[] {
  const door = doorFor(q);
  const named = rankNamed(STREETS, q);
  const streets = (named.length ? named : rankNamed(STREETS, streetPart(q))).map((s) => (door ? { ...s, score: Math.min(s.score, DOOR_SCORE - 1) } : s));
  return [...(door ? [{ place: door, score: DOOR_SCORE }] : []), ...rankNamed(NAMED_PLACES, q), ...streets].sort((a, b) => b.score - a.score || typedWhole(b.place.name, q) - typedWhole(a.place.name, q));
}

/** Every name a search scores, with the area it is also scored by: listed on the first warming step. */
let searched: [name: string, context?: string][] | null = null;

/**
 * Works out the forms of every name a search scores, from `next` until the clock passes
 * `until` (performance.now()), at least one name a step, so a spent budget still moves on.
 * Answers where the next step starts, or -1 once all are done. The first search met them
 * all cold: the planner's two default places took 26-29 ms in Node against 4 warm, and on
 * Ruta's first visit that was one block of the render that a transition cannot split.
 */
export function warmSearch(next: number, until: number): number {
  searched ??= [
    ...BUS_STOPS.flatMap((s) => [s.name, ...(s.aliases ?? [])].map((name): [string, string?] => [name, s.zone])),
    ...LUGO_LANDMARKS.map((l): [string, string?] => [l.name, l.zone]),
    ...NAMED_PLACES.map((p): [string, string?] => [p.name]),
    ...STREETS.map((s): [string, string?] => [s.name]),
  ];
  if (next < 0 || next >= searched.length) return -1;
  let i = next;
  do prepareForSearch(...searched[i++]);
  while (i < searched.length && performance.now() < until);
  return i < searched.length ? i : -1;
}

/** Landmarks ranked by relevance to a query, best first. */
export function rankLandmarks(q: string): { landmark: Landmark; score: number }[] {
  return LUGO_LANDMARKS.map((landmark) => ({ landmark, score: calculateRelevanceScore(landmark.name, '', '', q, landmark.zone) }))
    .filter((c) => c.score > 0)
    .sort((a, b) => b.score - a.score);
}

/**
 * Answers given without a position, by what was typed and the language, which names a point
 * picked on the map: every plan asks its two names again, and a search costs milliseconds.
 * Frozen, being shared by every caller that asks the same.
 */
const resolved = new Map<string, LocationResolution | null>();

/**
 * What somebody typed (a stop id or code, a street, a landmark, "my location") as a place,
 * or null when nothing matches: an arbitrary stop instead would plan a confident itinerary from a place nobody asked about.
 */
export function resolveLocationQuery(query: string, userGps?: [number, number], lang: Lang = 'gl'): LocationResolution | null {
  if (userGps) return resolveFresh(query, userGps, lang);
  const key = `${lang}|${query}`;
  if (!resolved.has(key)) {
    if (resolved.size >= 2000) resolved.clear();
    const answer = resolveFresh(query, undefined, lang);
    resolved.set(key, answer && Object.freeze(answer));
  }
  return resolved.get(key) ?? null;
}

function resolveFresh(query: string, userGps: [number, number] | undefined, lang: Lang): LocationResolution | null {
  const q = query.trim();

  if ((q === 'my_location' || q === 'gps' || matchesQuery(q, 'mi ubicacion') || matchesQuery(q, 'a mina localizacion')) && userGps) {
    return atPlace(translations(lang).map.myLocation, userGps[0], userGps[1]);
  }

  // A point picked on the map: that very point, named by the door nearest it when the doors are here.
  const point = asPoint(q);
  if (point) return atPlace(pointName(point, doorFor(q), lang), point.lat, point.lng);
  if (GEO.test(q)) return null; // a point nowhere near the network, not a name to search for

  // An explicit code: the whole query ("101") or one marked as a code ("Cód. 605"). Not any
  // number in a name: «Avda. Coruña 131», a house number, went to the pole whose code is 131.
  const code = q.match(/^#?\s*(\d{3})$/)?.[1] ?? q.match(/(?:\bc[óo]d\.?|#)\s*(\d{3})\b/i)?.[1];
  const byCode = code && BUS_STOPS.find((s) => s.code === code);
  if (byCode) return atStop(byCode);

  const stops = rankStops(q);
  const stopScore = stops[0]?.score ?? 0;
  // A place OSM names or a street of the walking network, its number aside. One that matches
  // better than any stop goes first: «A Corredoira» went to «Pintor Corredoira», 10 km away.
  const named = rankPlaces(q)[0];
  // So does a name typed whole over a stop that only begins like it: «Rúa J», in the As
  // Gándaras estate, went to «Rúa de Juana Ibarbourou».
  const whole = !!named && typedWhole(named.place.name, q) === 1;
  const namedFirst = !!named && (named.score > stopScore || (whole && !!stops[0] && !beginsWithWords(stops[0].stop.name, q)));
  if (!namedFirst && stopScore >= 300) return atStop(stops[0].stop);

  const landmarks = rankLandmarks(q);
  const lm = landmarks[0]?.landmark;
  const namedOverLandmark = namedFirst && (named.score > landmarks[0]?.score || (whole && !!lm && !beginsWithWords(lm.name, q)));
  if (lm && !namedOverLandmark) return atPlace(lm.name, lm.lat, lm.lng);
  // At least as good as any stop: «Cines Cristal», «Rúa do Teatro» and «Rúa San Marcos» found
  // nothing, and most of the city's streets name no stop.
  if (named && named.score >= stopScore) return atPlace(named.place.name, named.place.lat, named.place.lng);
  if (stops.length > 0) return atStop(stops[0].stop);

  // Last chance: match on words rather than prefix score — "Campus USC" against
  // "Intercentros Campus Universitario USC" scores zero above.
  const byWords = LUGO_LANDMARKS.find((lm) => matchesQuery(lm.name, q) || matchesQuery(lm.zone, q));
  if (byWords) return atPlace(byWords.name, byWords.lat, byWords.lng);
  const stopByWords = BUS_STOPS.find((stop) => matchesQuery(stop.name, q) || (stop.aliases ?? []).some((a) => matchesQuery(a, q)));
  return stopByWords ? atStop(stopByWords) : null;
}

/** Two names this close are one place on a screen; a landmark's point is a door of it or its middle, and OSM's own can be further («Catedral», 83 m). */
const ONE_PLACE_M = 50;
const ONE_LANDMARK_M = 100;
/** A name Ruta finds further off than this is another place's. */
const ITS_OWN_M = 150;
/** From here up a score is a match of the name itself and not of its area or of a misspelling (calculateRelevanceScore). */
const BY_NAME = 300;

/**
 * The search box's places: the landmarks, the streets and the places OSM names, as Ruta's fields
 * have them (the box asks for a street, and knew 28 places). A row is shown on the map where it
 * is and planned to by its name, so a place or a street whose name Ruta takes for another point is
 * left out («A Ponte», 7.8 km off; a long street answered by one of its poles, which is a row of
 * its own), and so is one a better row already stands for. A landmark goes first on its name:
 * ranked with the rest, "lucus" was three shops and not the hospital.
 */
export function rankSites(q: string, limit: number): Named[] {
  const sites: (Named & { landmark: boolean })[] = [];
  const ranked = [...rankLandmarks(q).map(({ landmark, score }) => ({ place: landmark as Named, score: score >= BY_NAME ? score + 1000 : score, landmark: true })), ...rankPlaces(q).map((r) => ({ ...r, landmark: false }))].sort((a, b) => b.score - a.score);
  for (const { place, landmark } of ranked) {
    if (sites.length >= limit) break;
    if (!landmark) {
      if (sites.some((s) => s.name === place.name || getDistanceMeters(s.lat, s.lng, place.lat, place.lng) < (s.landmark ? ONE_LANDMARK_M : ONE_PLACE_M))) continue;
      const planned = resolveLocationQuery(place.name);
      if (!planned || getDistanceMeters(planned.lat, planned.lng, place.lat, place.lng) > ITS_OWN_M) continue;
    }
    sites.push({ ...place, landmark });
  }
  return sites;
}

/**
 * What the reader used before, read from the lists the device already keeps, each with its own way
 * to empty it: the stops saved (the star) or opened lately («Borrar» under them), and the two ends
 * of the trips planned lately as they were typed («Borrar» over them).
 */
export interface Used {
  stops: ReadonlySet<string>;
  ends: readonly string[];
}
export const NOTHING_USED: Used = { stops: new Set(), ends: [] };

const sameName = (a: string, b: string) => normalizeText(a) === normalizeText(b);
let stopNames: Set<string> | null = null;
const isStopName = (name: string) => (stopNames ??= new Set(BUS_STOPS.map((s) => normalizeText(s.name)))).has(normalizeText(name));

/** A stop saved, opened lately, or an end of a trip planned lately. */
export const usedStop = (used: Used, stop: BusStop) => used.stops.has(stop.id) || used.ends.some((end) => sameName(end, stop.name));
/** A place or a street that was an end of a trip planned lately. */
export const usedName = (used: Used, name: string) => used.ends.some((end) => sameName(end, name));

/**
 * The ends of the trips planned lately that answer what was typed, best first, each once: a door
 * asked for once, «Rúa da Raíña, 12», comes back at «raíña», where the search offers a door only
 * to a number. Not the position (its token) and not a stop's name, which the stops' rows carry.
 */
export function usedEnds(used: Used, q: string): string[] {
  const ends = new Map<string, string>();
  for (const end of used.ends) if (end !== 'my_location' && !GEO.test(end) && !isStopName(end) && !ends.has(normalizeText(end))) ends.set(normalizeText(end), end);
  return [...ends.values()]
    .map((end) => ({ end, score: nameScore(end, q) }))
    .filter((c) => c.score > 0)
    .sort((a, b) => b.score - a.score)
    .map((c) => c.end);
}

/**
 * Rows used before first, behind only a name typed whole, each group in the search's own order:
 * «fonte dos ranchos» is three poles, and the one taken every day is the one to pick. Nothing is
 * added or left out here, and «Rúa Armórica 39» typed whole is still that stop first.
 */
export function usedFirst<T>(rows: readonly T[], used: (row: T) => boolean, name: (row: T) => string, q: string): T[] {
  const whole = rows.filter((row) => typedWhole(name(row), q));
  const rest = rows.filter((row) => !typedWhole(name(row), q));
  return [...whole, ...rest.filter(used), ...rest.filter((row) => !used(row))];
}

/**
 * The search box's places with the reader's own first: an end of a trip planned lately that
 * answers the query, put where Ruta finds it. A door waits for the doors' file, or it would stand
 * in the middle of its street.
 */
export function usedSites(q: string, limit: number, used: Used): (Named & { used: boolean })[] {
  const ranked = rankSites(q, limit);
  const mine = usedEnds(used, q).flatMap((end): Named[] => {
    if (ranked.some((site) => sameName(site.name, end)) || (asAddress(end) && !addressesLoaded())) return [];
    const at = resolveLocationQuery(end);
    return at ? [{ name: end, lat: at.lat, lng: at.lng }] : [];
  });
  const marked = [...ranked, ...mine].map((site) => ({ ...site, used: usedName(used, site.name) }));
  return usedFirst(marked, (site) => site.used, (site) => site.name, q).slice(0, limit);
}

/**
 * The stop a code names, or nothing. Deliberately exact: every caller is resolving an
 * identifier (a scanned QR, a `?parada=` link), and a ranked fallback once turned a
 * damaged sticker into somebody else's board.
 */
export function findStop(query: string): BusStop | undefined {
  const q = query.trim();
  if (!q) return undefined;
  const lower = q.toLowerCase();
  return (
    BUS_STOPS.find((s) => s.id.toLowerCase() === lower) ||
    BUS_STOPS.find((s) => s.code.toLowerCase() === lower) ||
    BUS_STOPS.find((s) => s.officialIds?.some((id) => String(id) === q)) ||
    BUS_STOPS.find((s) => s.name.toLowerCase() === lower || (s.aliases ?? []).some((a) => a.toLowerCase() === lower))
  );
}

/**
 * How far a stop can be and still answer "which stops are near me": nobody the buses
 * reach is more than about 1.8 km from one, and a list read quickly hides the units.
 */
export const NEARBY_STOP_LIMIT_METRES = 2000;

export type NearbyStop = BusStop & { walkMeters: number; walkMinutes: number };

/** Every stop sorted by estimated walking distance. */
export function getNearbyStops(lat: number, lng: number): NearbyStop[] {
  return BUS_STOPS.map((stop) => {
    const walk = estimateWalk(getDistanceMeters(lat, lng, stop.lat, stop.lng));
    return { ...stop, walkMeters: walk.meters, walkMinutes: walk.minutes };
  }).sort((a, b) => a.walkMeters - b.walkMeters);
}

export interface NearbyLine {
  line: BusLine;
  nearestStop: BusStop;
  walkMeters: number;
}

/** Lines with a stop within `radiusMeters`, nearest stop first. */
export function getNearbyLines(lat: number, lng: number, radiusMeters = 650): NearbyLine[] {
  const seen = new Set<string>();
  const results: NearbyLine[] = [];
  for (const s of getNearbyStops(lat, lng).filter((s) => s.walkMeters <= radiusMeters)) {
    for (const lineId of s.lines) {
      const line = lineById(lineId);
      if (seen.has(lineId) || !line) continue;
      seen.add(lineId);
      results.push({ line, nearestStop: s, walkMeters: s.walkMeters });
    }
  }
  return results;
}

/** Not a neighbourhood: the generator's word for the stops outside the city. */
const NOT_A_PLACE = 'Rural';

/**
 * The zones a line's stops lie in, each once, in the order its first direction meets them
 * (then any only the other direction reaches), with how many of its stops each holds. The
 * operator names a line by its two termini, which says where it ends and not what it passes:
 * "Opuesto Piscina Pedreiras – Rúa Mercadorías" for the line the council calls "Campus –
 * Fingoi – O Ceao". The zones are the dataset's own grouping, not the council's names.
 */
export function lineZones(line: BusLine): { zone: string; stops: number }[] {
  const zones = new Map<string, number>();
  for (const direction of line.directions)
    for (const id of direction.stops) {
      const zone = stopById(id)?.zone;
      if (zone && zone !== NOT_A_PLACE) zones.set(zone, (zones.get(zone) ?? 0) + 1);
    }
  return [...zones].map(([zone, stops]) => ({ zone, stops }));
}

/** The few zones that hold most of a line's stops, still in the order it reaches them: a line's "runs through". */
export function mainZones(line: BusLine, limit = 4): string[] {
  const zones = lineZones(line);
  const kept = new Set([...zones].sort((a, b) => b.stops - a.stops).slice(0, limit));
  return zones.filter((z) => kept.has(z)).map((z) => z.zone);
}
