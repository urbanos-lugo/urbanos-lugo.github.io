import { BUS_LINES, BUS_STOPS } from '../data/transitData';
import { lineSlug } from '../routes';
import { findStop } from './places';
import { MAX_QUERY_LENGTH } from './searchUtils';
import type { Screen } from '../hooks/useTabRoute';

/** The line whose page an address names by its slug (/es/lineas/1.4/), or undefined. */
export const lineBySlug = (slug: string) => BUS_LINES.find((l) => lineSlug(l.id) === slug.toLowerCase());

type Trip = NonNullable<Screen['trip']>;

/** Saved stops and lines, as ids, on their way from one phone to another. */
export interface Saved {
  stops: string[];
  lines: string[];
}

/**
 * The saved stops and lines as a link for another phone: `#gardadas=&p=s12&l=1.1`. In the
 * fragment, which a browser never sends, so the host does not learn which stops a reader
 * keeps; one parameter per id, since a line's id holds spaces.
 */
export function savedLink(base: string, { stops, lines }: Saved): string {
  const params = new URLSearchParams([['gardadas', ''], ...stops.map((id) => ['p', id]), ...lines.map((id) => ['l', id])]);
  return `${base}#${params}`;
}

/** The longest link a field takes: a QR code holds under three thousand characters, and the reader's own stops a few hundred. */
export const MAX_LINK_LENGTH = 2048;

const KNOWN_STOPS = new Set(BUS_STOPS.map((s) => s.id));
const KNOWN_LINES = new Set(BUS_LINES.map((l) => l.id));

/**
 * What a `savedLink` carries, read from a whole link or its fragment: each id once, and only
 * those this dataset has, since a link outlives a rebuilt dataset. Null when it is not one, or
 * carries nothing this app knows.
 */
export function savedFromLink(link: string): Saved | null {
  const hash = link.indexOf('#');
  if (hash < 0) return null;
  const params = new URLSearchParams(link.slice(hash + 1));
  if (!params.has('gardadas')) return null;
  const known = (ids: string[], set: Set<string>) => [...new Set(ids)].filter((id) => set.has(id));
  const saved = { stops: known(params.getAll('p'), KNOWN_STOPS), lines: known(params.getAll('l'), KNOWN_LINES) };
  return saved.stops.length || saved.lines.length ? saved : null;
}

/** A clock a person can ask for, 00:00 to 23:59. */
const CLOCK = /^(?:[01]\d|2[0-3]):[0-5]\d$/;

/**
 * What a link opens: `?linea=` or `?line=` a line's page, by its id or its number;
 * `?parada=`, `?stop=`, `?qr=` or `?ps=` a stop's board as its pole's sticker opens it,
 * resolved the way the scanner resolves a code; `?de=` and `?a=` Ruta's answer to that
 * question, asked again on arrival, leaving at `saida=` or there by `chegada=` when either is
 * a clock; `?a=` alone, Ruta with that destination and the origin left to whoever opens it,
 * which is the link a page can give for "how to get here by bus". Null when it names nothing.
 */
export function screenFromLink(search: string): Screen | null {
  const params = new URLSearchParams(search);
  const lineParam = params.get('linea') || params.get('line');
  const line = lineParam && BUS_LINES.find((l) => l.id.toLowerCase() === lineParam.toLowerCase() || l.number.toLowerCase() === lineParam.toLowerCase());
  if (line) return { tab: 'lines', line: line.id };
  const stopParam = params.get('parada') || params.get('stop') || params.get('qr') || params.get('ps');
  const stop = stopParam && findStop(stopParam);
  if (stop) return { tab: 'stops', stop: stop.id, qr: true };
  // As typed into the fields, and held to what a field takes: the planner reads them as it reads those.
  const from = params.get('de')?.trim().slice(0, MAX_QUERY_LENGTH);
  const to = params.get('a')?.trim().slice(0, MAX_QUERY_LENGTH);
  if (!to) return null;
  const depart = params.get('saida') ?? '';
  const arrive = params.get('chegada') ?? '';
  const when = CLOCK.test(depart) ? { mode: 'depart' as const, at: depart } : CLOCK.test(arrive) ? { mode: 'arrive' as const, at: arrive } : { mode: 'now' as const, at: '' };
  return from ? { tab: 'plan', trip: { from, to, ...when } } : { tab: 'plan', goingTo: { to, ...when } };
}

/**
 * A planned trip as a link's search string, the question rather than the answer: whoever opens
 * it is answered from their own clock. From "my location", the destination alone: that origin
 * is a position on this phone, never put in a link, and whoever opens it gives their own.
 */
export function tripSearch(trip: Trip): string | null {
  if (trip.to === 'my_location') return null;
  const params = new URLSearchParams(trip.from === 'my_location' ? { a: trip.to } : { de: trip.from, a: trip.to });
  if (trip.mode !== 'now') params.set(trip.mode === 'depart' ? 'saida' : 'chegada', trip.at);
  return `?${params}`;
}
