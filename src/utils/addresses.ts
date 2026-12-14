/**
 * Street and number. `src/data/addresses.json` holds the doors the Dirección General del Catastro
 * lists for Lugo (tools/importAddresses.ts); places.ts loads it only when a search asks for one.
 * Here, what a query asks for and the door that answers it, as pure functions.
 */
import { calculateRelevanceScore, matchesWordsEitherWay, normalizeText } from './searchUtils';

/** A street as shipped: its name, its doors (number, latitude, longitude), then other names it is searched by. */
export type AddressStreet = [name: string, doors: [string, number, number][], ...aliases: string[]];

export interface Door {
  /** «Rúa da Raíña, 12»: the street and the number found, which Ruta finds again by that name. */
  name: string;
  lat: number;
  lng: number;
  /** The number asked for, when the street has no such door and this is the nearest on its side. */
  instead?: string;
}

/** First words before a number that name something other than a street: «liña 6», «línea A 6», «parada 12», «cód. 605». */
const NOT_A_STREET = /^(lina|linea|line|bus|parada|paradas|stop|poste|cod|codigo|code)$/;

/**
 * A query as a street and a number, or null: «raíña 12», «Rúa da Raíña, 12», «raíña nº 12 b»,
 * «12 raíña». The street needs three letters together, so a pole's code alone («101») is not one.
 */
export function asAddress(q: string): { street: string; number: string } | null {
  const s = q.trim();
  const after = s.match(/^(.*?)[\s,]+(?:n[º°o.]?\s*)?(\d{1,4})\s*-?\s*([a-z])?$/i);
  const before = s.match(/^(\d{1,4})([a-z])?[\s,]+(.+)$/i);
  const [street, digits, letter] = after ? [after[1], after[2], after[3]] : before ? [before[3], before[1], before[2]] : [];
  if (!street || !digits || !/\p{L}{3}/u.test(street) || NOT_A_STREET.test(normalizeText(street).replace(/[^a-z ]/g, '').trim().split(' ')[0])) return null;
  return { street: street.replace(/[\s,]+$/, ''), number: `${Number(digits)}${(letter ?? '').toUpperCase()}` };
}

const scoreOf = (name: string, street: string) => calculateRelevanceScore(name, '', '', street) || (matchesWordsEitherWay(name, street) ? 250 : 0);
/** From here a street matches by its words, not by its area or a misspelling (calculateRelevanceScore). */
const BY_WORDS = 250;

/**
 * The door a query asks for: the street that matches it best (one with that very number first,
 * then the shorter name: «Rúa da Raíña» before «Travesía da Raíña»), and on it that number, the
 * same number with or without a letter, or else the nearest number on the same side of the street.
 */
export function findDoor(streets: readonly AddressStreet[], q: string): Door | null {
  const asked = asAddress(q);
  if (!asked) return null;
  let best: { street: AddressStreet; score: number; has: boolean } | null = null;
  for (const street of streets) {
    const [name, doors, ...aliases] = street;
    const score = Math.max(scoreOf(name, asked.street), ...aliases.map((a) => scoreOf(a, asked.street)));
    if (score < BY_WORDS || (best && score < best.score)) continue;
    const has = doors.some((d) => d[0] === asked.number);
    if (!best || score > best.score || (has && !best.has) || (has === best.has && name.length < best.street[0].length)) best = { street, score, has };
  }
  if (!best) return null;
  const [name, doors] = best.street;
  const want = parseInt(asked.number, 10);
  const door =
    doors.find((d) => d[0] === asked.number) ??
    doors.find((d) => parseInt(d[0], 10) === want) ??
    nearestOnSide(doors, want);
  if (!door) return null;
  return { name: `${name}, ${door[0]}`, lat: door[1], lng: door[2], ...(door[0] === asked.number ? {} : { instead: asked.number }) };
}

/** The door nearest in number on the same side (odd or even), else on either: the lower on a tie. */
function nearestOnSide(doors: [string, number, number][], want: number): [string, number, number] | undefined {
  const side = doors.filter((d) => parseInt(d[0], 10) % 2 === want % 2);
  return (side.length ? side : doors).reduce<[string, number, number] | undefined>((best, d) => {
    const [gap, bestGap] = [Math.abs(parseInt(d[0], 10) - want), best ? Math.abs(parseInt(best[0], 10) - want) : Infinity];
    return gap < bestGap || (gap === bestGap && parseInt(d[0], 10) < parseInt(best![0], 10)) ? d : best;
  }, undefined);
}
