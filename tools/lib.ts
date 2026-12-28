/**
 * What every tool needs: where the repository is, JSON in and out, the statistics the
 * reports print, the one-line-per-kind failure collector. Node only; nothing in src/ imports this.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

/** The repository root, whatever directory the script was started from. */
/** One row of the council's list of news, as its page writes it. */
export function councilRow(title: string, when: Date, link: string, lead = ''): string {
  const day = when.toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
  return (
    `<div class="views-row views-row-1"><div class="views-field views-field-field-fecha"><span class="date-display-single">${day}</span></div>` +
    `<div class="views-field views-field-title"><span class="field-content texto-titular"><a href="${link}">${title}</a></span></div>` +
    `<div class="views-field views-field-field-entradilla"><div class="field-content">${lead}</div></div>` +
    `<div class="views-field views-field-term-node-tid"><span class="field-content"><a href="/es/general-temas/agua">Agua</a></span></div></div>`
  );
}

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
/** A path under the root. */
export const at = (...parts: string[]): string => join(ROOT, ...parts);

export function readJson<T = any>(path: string): T {
  return JSON.parse(readFileSync(path, 'utf8')) as T;
}

/** Pretty-printed with a trailing newline, the directory created on the way. */
export function writeJson(path: string, value: unknown, pretty = true): void {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, (pretty ? JSON.stringify(value, null, 2) : JSON.stringify(value)) + '\n');
}

/** The cached JSON at `path`, or the result of `compute`, written there for next time. */
export async function cached<T>(path: string, compute: () => Promise<T>): Promise<T> {
  if (existsSync(path)) return readJson<T>(path);
  const value = await compute();
  writeJson(path, value, false);
  return value;
}

export const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

/** The p-th percentile of a list (nearest rank), 0 for an empty one. */
export const percentile = (xs: number[], p: number): number =>
  xs.length ? [...xs].sort((a, b) => a - b)[Math.min(xs.length - 1, Math.floor((xs.length * p) / 100))] : 0;
export const median = (xs: number[]): number => percentile(xs, 50);
export const mean = (xs: number[]): number => (xs.length ? xs.reduce((n, x) => n + x, 0) / xs.length : 0);

/** Wall-clock milliseconds a synchronous call took. */
export function timed(run: () => unknown): number {
  const started = process.hrtime.bigint();
  run();
  return Number(process.hrtime.bigint() - started) / 1e6;
}

/** Accents off, lower case, one space between words. */
export const fold = (s: string): string =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();

/**
 * Stops whose pole has been seen standing where OpenStreetMap puts it, and not at the
 * operator's pin. The importer records the OSM node for these and the build uses it; the
 * coordinate is always the node's, never one read off the imagery it was checked against.
 * Each entry says what was seen, where and when.
 */
export const POLE_SEEN_AT_OSM: Record<string, string> = {
  s133:
    'Rúa Industria (Aula 9): the operator’s grey totem stands on the north pavement, where OSM ' +
    'puts the pole, 43 m from the operator’s pin, where there is nothing. Street View, 2025 ' +
    'imagery, looked at on 21 September 2026.',
};

interface Placed {
  node: number;
  at: [number, number];
  stop?: string;
}
const numbered = (listings: number[], pole: Placed) => Object.fromEntries(listings.map((ps) => [ps, pole]));

/**
 * Poles buslugo.com lists with no coordinates or with another pole's, by the operator's number, and the OpenStreetMap node
 * that is each of them: the same name, on the same line's route, between the same two stops. Read from the importers' copies
 * of 20 August and 22 November 2026. The one with a `stop` is a pole the dataset already has, listed again by another line.
 */
export const PLACED_AT_OSM: Record<number, Placed> = {
  // Two poles with one pin between them.
  ...numbered([1, 84, 169, 252], { node: 11124295717, at: [42.991652, -7.5439321] }),
  ...numbered([83, 167, 334], { node: 3282453438, at: [42.9916321, -7.5438155] }),
  // Two poles with each other's pin: the Catastro has number 102 where the page puts the track to Castelo.
  ...numbered([635, 735, 798, 1033], { node: 11178311841, at: [43.0115937, -7.5336015] }),
  ...numbered([636, 736, 797, 1032], { node: 11178311842, at: [43.0119073, -7.531507] }),
  2001: { node: 11142670005, at: [42.9997202, -7.5477608] },
  739: { node: 7862645057, at: [43.0128912, -7.5220654], stop: 's1044' },
  1070: { node: 11238397381, at: [42.9565195, -7.5908106] },
  1071: { node: 11238397382, at: [42.9621077, -7.5884733] },
  1072: { node: 11238397383, at: [42.9622973, -7.571] },
  1073: { node: 11238397384, at: [42.9655564, -7.5739814] },
  1074: { node: 11238397385, at: [42.9685625, -7.5841365] },
  1075: { node: 11238397386, at: [42.9750271, -7.5780023] },
  1193: { node: 11220651641, at: [43.0222584, -7.5515605] },
  1194: { node: 11220651642, at: [43.0192369, -7.5495526] },
  1195: { node: 11220651643, at: [43.0173419, -7.5496595] },
  1196: { node: 11220651644, at: [43.016447, -7.5489226] },
};

/**
 * One line per kind of problem, however many times it happens, and the first detail
 * seen. `report()` prints `clean` when there were none, else every kind, and sets the
 * exit code.
 */
export function violations(clean: string, noun: string) {
  const seen = new Map<string, string>();
  return {
    fail(kind: string, detail: string) {
      if (!seen.has(kind)) seen.set(kind, detail);
    },
    report(): void {
      if (!seen.size) return console.log(`${clean}\n`);
      console.log(`\n${seen.size} kind(s) of ${noun}:\n`);
      for (const [kind, detail] of seen) console.log(`  ${kind}\n      first seen: ${detail}`);
      console.log('');
      process.exitCode = 1;
    },
  };
}
