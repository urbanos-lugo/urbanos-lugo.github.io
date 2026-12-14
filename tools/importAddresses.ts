/**
 * Street and number, so a search finds «Rúa da Raíña, 12» and not only the street: the doors of
 * Lugo as the Dirección General del Catastro lists them. OpenStreetMap was measured first and has
 * the same number within 30 m for 16 % of these; CartoCiudad, the other national source, is
 * drawn from this one in Lugo and is downloaded whole only past a captcha.
 *
 * Downloads the Catastro's INSPIRE addresses for the municipality once (27900 is the Catastro's
 * own code for Lugo, not the INE's 27028): a ZIP of about 1.1 MB holding a GML of 38 MB. A server
 * this project does not own: run it by hand (`pnpm run data:addresses`), never in a loop. The ZIP
 * is kept under .cache/, so a second run asks nobody.
 *
 * Writes src/data/addresses.json: only the doors with a number, moved from UTM 29N to latitude
 * and longitude, grouped by street, each street named as the walking network names the way its
 * doors stand along (data/osm-walk-network.json, from `pnpm run data:walk`), else as the Catastro
 * writes it, tidied. The licence lets the information be shared transformed, never the file as it
 * comes, and asks that what is made of it not be called cadastral information: DATA.md.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { pathToFileURL } from 'node:url';
import { metresBetween } from '../src/utils/geo';
import type { AddressStreet } from '../src/utils/addresses';
import { unzipEntry } from './importPlaces';
import { fold } from './lib';

const URL_ZIP = 'https://www.catastro.hacienda.gob.es/INSPIRE/Addresses/27/27900-LUGO/A.ES.SDGC.AD.27900.zip';
const CACHE = '.cache/catastro-ad/A.ES.SDGC.AD.27900.zip';
const ENTRY = 'A.ES.SDGC.AD.27900.gml';
const WAYS = 'data/osm-walk-network.json';
const OUT = 'src/data/addresses.json';
/** A door further than this from every named way is not taken as standing along one. */
const ALONG_M = 60;

/** UTM zone 29N (ETRS89, the GRS80 ellipsoid) to latitude and longitude: Snyder's inverse series. */
export function utm29ToLatLng(easting: number, northing: number): [number, number] {
  const a = 6378137, f = 1 / 298.257222101, k0 = 0.9996;
  const e2 = f * (2 - f), ep2 = e2 / (1 - e2), e1 = (1 - Math.sqrt(1 - e2)) / (1 + Math.sqrt(1 - e2));
  const x = easting - 500000;
  const mu = northing / k0 / (a * (1 - e2 / 4 - (3 * e2 ** 2) / 64 - (5 * e2 ** 3) / 256));
  const p1 = mu + (1.5 * e1 - (27 * e1 ** 3) / 32) * Math.sin(2 * mu) + ((21 * e1 ** 2) / 16 - (55 * e1 ** 4) / 32) * Math.sin(4 * mu)
    + ((151 * e1 ** 3) / 96) * Math.sin(6 * mu) + ((1097 * e1 ** 4) / 512) * Math.sin(8 * mu);
  const s = Math.sin(p1), c = Math.cos(p1), t = Math.tan(p1);
  const n1 = a / Math.sqrt(1 - e2 * s * s), t1 = t * t, c1 = ep2 * c * c, r1 = (a * (1 - e2)) / (1 - e2 * s * s) ** 1.5;
  const d = x / (n1 * k0);
  const lat = p1 - ((n1 * t) / r1) * (d ** 2 / 2 - ((5 + 3 * t1 + 10 * c1 - 4 * c1 ** 2 - 9 * ep2) * d ** 4) / 24
    + ((61 + 90 * t1 + 298 * c1 + 45 * t1 ** 2 - 252 * ep2 - 3 * c1 ** 2) * d ** 6) / 720);
  const lng = (-9 * Math.PI) / 180 + (d - ((1 + 2 * t1 + c1) * d ** 3) / 6 + ((5 - 2 * c1 + 28 * t1 - 3 * c1 ** 2 + 8 * ep2 + 24 * t1 ** 2) * d ** 5) / 120) / c;
  return [(lat * 180) / Math.PI, (lng * 180) / Math.PI];
}

export interface CatastroDoor {
  /** The Catastro's name of the street, as it writes it: «PZ LIBERDADE (DA)». */
  street: string;
  number: string;
  lat: number;
  lng: number;
}

/** The doors with a number out of the GML, and what was left out. */
export function doorsOf(gml: string): { doors: CatastroDoor[]; addresses: number; withoutNumber: number; updated: string } {
  const streets = new Map<string, string>();
  for (const m of gml.matchAll(/<AD:ThoroughfareName gml:id="ES\.SDGC\.TN\.([\d.]+)">[\s\S]*?<GN:text>([^<]*)<\/GN:text>/g)) streets.set(m[1], m[2].trim());
  const doors: CatastroDoor[] = [];
  let addresses = 0, withoutNumber = 0;
  for (const m of gml.matchAll(/<AD:Address gml:id="[^"]*">([\s\S]*?)<\/AD:Address>/g)) {
    addresses++;
    const pos = m[1].match(/<gml:pos>([\d.]+) ([\d.]+)<\/gml:pos>/);
    // Seven numbers end in a dash («42-»): the number is the same door.
    const number = m[1].match(/<AD:designator>([^<]*)<\/AD:designator>/)?.[1].trim().toUpperCase().replace(/[^0-9A-Z]+$/, '') ?? '';
    const street = streets.get(m[1].match(/#ES\.SDGC\.TN\.([\d.]+)"/)?.[1] ?? '');
    if (!/^\d/.test(number) || !pos || !street) {
      withoutNumber++;
      continue;
    }
    const [lat, lng] = utm29ToLatLng(Number(pos[1]), Number(pos[2]));
    doors.push({ street, number, lat: Number(lat.toFixed(5)), lng: Number(lng.toFixed(5)) });
  }
  // The newest date any address carries: the day the file was last changed.
  const updated = [...gml.matchAll(/(\d{4}-\d{2}-\d{2})T/g)].reduce((latest, m) => (m[1] > latest ? m[1] : latest), '');
  return { doors, addresses, withoutNumber, updated };
}

const TYPES: Record<string, string> = {
  RU: 'Rúa', PZ: 'Praza', AV: 'Avenida', RD: 'Ronda', CM: 'Camiño', TR: 'Travesía', PS: 'Paseo',
  CR: 'Estrada', CZ: 'Calzada', PL: 'Polígono', UR: 'Urbanización', BO: 'Barrio',
  // The walking network writes 17 of the 18 KL streets «Carril das Hortas», «Carril dos Indios»...
  KL: 'Carril',
};
const ARTICLE = '(A|O|AS|OS|DA|DO|DAS|DOS|DE|DEL|LA|EL|LAS|LOS)';
const LOWER = new Set(['a', 'o', 'as', 'os', 'da', 'do', 'das', 'dos', 'de', 'del', 'la', 'el', 'las', 'los', 'e', 'y']);

/**
 * The Catastro's name as a reader writes it: «PZ LIBERDADE (DA)» is «Praza da Liberdade», «KL
 * ABROTIGAS, DAS» is «Carril das Abrotigas». A code this does not know is left out rather than
 * guessed (ES, CJ, PÑ, RC); a place («LG») or a parish («PQ») is its name alone; a title or a parish in
 * brackets, often cut off at the 28th letter, goes. The Catastro writes no accents.
 */
export function tidyName(raw: string): string {
  const [first, ...rest] = raw.trim().split(/\s+/);
  const coded = /^[A-ZÑ]{2}$/.test(first) && rest.length > 0;
  let name = (coded ? rest : [first, ...rest]).join(' ').replace(/\s*\([^)]*$/, '');
  let article = '';
  name = name.replace(new RegExp(`\\s*\\(${ARTICLE}\\)`, 'g'), (_, a: string) => ((article ||= a), ''));
  name = name.replace(/\s*\([^)]*\)/g, '');
  name = name.replace(new RegExp(`,\\s*${ARTICLE}$`), (_, a: string) => ((article ||= a), ''));
  const type = coded ? TYPES[first] : undefined;
  const rest_ = name.split(/[\s,]+/).filter(Boolean);
  // Cut at the 28th letter, the last word may be half of one («OMBREIRO DISEM»), and an article
  // left at the end belonged to the words cut off («DUQUESA DE»).
  if (raw.trim().length >= 28 && !/\(/.test(raw) && rest_.length > 1) rest_.pop();
  while (rest_.length > 1 && LOWER.has(rest_[rest_.length - 1].toLowerCase())) rest_.pop();
  return [type, ...cased([article, ...rest_], !!type)].filter(Boolean).join(' ');
}

/** Words as a name is written: capitals but for the articles after the first word, numerals whole. */
function cased(raw: string[], afterType = false): string[] {
  return raw
    .filter(Boolean)
    .map((w) => w.toLowerCase())
    .map((w, i) =>
      LOWER.has(w) && (i > 0 || afterType) ? w : /^[ivx]{2,4}$/.test(w) ? w.toUpperCase() : w.replace(/(^|-)(\p{L})/gu, (_, sep: string, ch: string) => sep + ch.toUpperCase()),
    );
}

/**
 * The parish a place's name carries in brackets, which tells «A Estrada (Coeo)» from «A Estrada
 * (Bascuas)»: the first bracket that is not an article. The Catastro cuts the whole name at 28
 * letters, so the last word of a bracket left open may be cut too, and goes.
 */
export function parishOf(raw: string): string {
  const groups = [...raw.matchAll(/\(([^()]*)(\)?)/g)].filter((m) => !new RegExp(`^${ARTICLE}$`).test(m[1].trim()));
  if (!groups.length) return '';
  const words = groups[0][1].trim().split(/\s+/);
  const runsToTheCut = !groups[0][2] && groups[0].index! + groups[0][0].length >= raw.trim().length && raw.trim().length >= 28;
  // A word cut in half goes, but not the only one or two: «(PIA» is all that tells two O Corral apart.
  if (runsToTheCut && words.filter((w) => !LOWER.has(w.toLowerCase())).length > 2) words.pop();
  while (words.length && LOWER.has(words[words.length - 1].toLowerCase())) words.pop();
  return cased(words).join(' ');
}

const KIND: Record<string, string> = {
  rua: 'rua', calle: 'rua', praza: 'praza', plaza: 'praza', avenida: 'avenida', ronda: 'ronda', rolda: 'ronda',
  camino: 'camino', travesia: 'travesia', paseo: 'paseo', estrada: 'estrada', carretera: 'estrada',
  calzada: 'calzada', poligono: 'poligono', urbanizacion: 'urbanizacion', barrio: 'barrio', lugar: 'lugar', carril: 'carril',
};
const words = (s: string) => fold(s).replace(/[^a-z0-9 ]+/g, ' ').split(' ').filter(Boolean);

/**
 * Whether a way of the walking network is the street the Catastro names: every word of the
 * Catastro's begins a word of the way's (it cuts names at 28 letters and drops articles), in
 * any order (it writes «Xose Castiñeira (Musico)»), and the kind of street, where both say one,
 * is the same: the doors of «Rúa San Roque» beside «Praza de San Roque» are not the square's.
 */
export function sameStreet(way: string, catastro: string): boolean {
  const [w, c] = [words(way), words(catastro)];
  const [kw, kc] = [KIND[w[0]], KIND[c[0]]];
  if (kw && kc && kw !== kc) return false;
  const sig = (ws: string[]) => ws.filter((x) => !KIND[x] && !LOWER.has(x));
  const [sw, sc] = [sig(w), sig(c)];
  return sc.length > 0 && sc.every((x) => sw.some((y) => y.startsWith(x)));
}

type Way = { name?: string; geometry: [number, number][] };

/** The doors grouped by street, each street named after the way its doors stand along when that way is the same street. */
export function streetsOf(doors: CatastroDoor[], ways: Way[]): { streets: AddressStreet[]; named: number; tidied: number; repeated: number } {
  const CELL = 0.001;
  const cell = (lat: number, lng: number) => `${Math.floor(lat / CELL)},${Math.floor(lng / CELL)}`;
  const grid = new Map<string, { a: [number, number]; b: [number, number]; name: string }[]>();
  for (const way of ways) {
    if (!way.name) continue;
    for (let i = 1; i < way.geometry.length; i++) {
      const [a, b] = [way.geometry[i - 1], way.geometry[i]];
      const seg = { a, b, name: way.name };
      for (let r = Math.floor(Math.min(a[0], b[0]) / CELL); r <= Math.floor(Math.max(a[0], b[0]) / CELL); r++)
        for (let q = Math.floor(Math.min(a[1], b[1]) / CELL); q <= Math.floor(Math.max(a[1], b[1]) / CELL); q++)
          (grid.get(`${r},${q}`) ?? grid.set(`${r},${q}`, []).get(`${r},${q}`)!).push(seg);
    }
  }
  // Metres from a door to a segment, on a flat projection fine at a street's size.
  const ky = metresBetween(43, -7.55, 44, -7.55), kx = metresBetween(43, -7.55, 43, -6.55);
  const toSegment = (p: [number, number], a: [number, number], b: [number, number]) => {
    const [ax, ay, bx, by, px, py] = [a[1] * kx, a[0] * ky, b[1] * kx, b[0] * ky, p[1] * kx, p[0] * ky];
    const [dx, dy] = [bx - ax, by - ay];
    const t = dx || dy ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy))) : 0;
    return Math.hypot(px - ax - t * dx, py - ay - t * dy);
  };
  const nearestWay = (lat: number, lng: number) => {
    let best: string | null = null, bestM = ALONG_M;
    const [r, q] = cell(lat, lng).split(',').map(Number);
    for (let i = -1; i <= 1; i++)
      for (let j = -1; j <= 1; j++)
        for (const s of grid.get(`${r + i},${q + j}`) ?? []) {
          const m = toSegment([lat, lng], s.a, s.b);
          if (m < bestM) [best, bestM] = [s.name, m];
        }
    return best;
  };

  const byCatastro = new Map<string, CatastroDoor[]>();
  for (const d of doors) (byCatastro.get(d.street) ?? byCatastro.set(d.street, []).get(d.street)!).push(d);
  const chosen = [...byCatastro].map(([raw, list]) => {
    const tidy = tidyName(raw);
    const votes = new Map<string, number>();
    for (const d of list) {
      const way = nearestWay(d.lat, d.lng);
      if (way) votes.set(way, (votes.get(way) ?? 0) + 1);
    }
    return { raw, list, tidy, way: [...votes].sort((p, q) => q[1] - p[1]).find(([name]) => sameStreet(name, tidy))?.[0] };
  });
  // One name for several of the Catastro's streets is often several places: «LG ESTRADA (A) (COEO)»,
  // «(BASCUAS)»…, two lanes the walking network calls «Camiño da Costa» 6 km apart, or «LG PAREDES
  // (SAN FIZ)» 5 km from a «LG PAREDES» with no parish. Each piece with a parish then carries it.
  const uses = new Map<string, number>();
  for (const { tidy, way } of chosen) uses.set(way ?? tidy, (uses.get(way ?? tidy) ?? 0) + 1);
  const byName = new Map<string, { doors: Map<string, [string, number, number]>; aliases: Set<string> }>();
  let named = 0, tidied = 0, repeated = 0;
  for (const { raw, list, tidy, way } of chosen) {
    if (way) named++;
    else tidied++;
    const base = way ?? tidy;
    const parish = (uses.get(base) ?? 0) > 1 ? parishOf(raw) : '';
    const name = parish ? `${base} (${parish})` : base;
    const entry = byName.get(name) ?? byName.set(name, { doors: new Map(), aliases: new Set() }).get(name)!;
    if (way && fold(way) !== fold(tidy)) entry.aliases.add(tidy);
    // The same number twice (two entrances, or one street name in two parishes): the first stays.
    for (const d of list) {
      if (entry.doors.has(d.number)) repeated++;
      else entry.doors.set(d.number, [d.number, d.lat, d.lng]);
    }
  }
  const byNumber = (p: [string, number, number], q: [string, number, number]) => parseInt(p[0], 10) - parseInt(q[0], 10) || p[0].localeCompare(q[0]);
  const streets = [...byName]
    .map(([name, { doors: ds, aliases }]): AddressStreet => [name, [...ds.values()].sort(byNumber), ...[...aliases].sort()])
    .sort((p, q) => p[0].localeCompare(q[0], 'gl'));
  return { streets, named, tidied, repeated };
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (!existsSync(CACHE)) {
    console.log(`Asking the Catastro for ${URL_ZIP} ...`);
    const res = await fetch(URL_ZIP, { headers: { 'User-Agent': 'UrbanosLugoOpenData/1.0' }, redirect: 'manual' });
    if (res.status !== 200) throw new Error(`The Catastro answered ${res.status}; nothing written.`);
    mkdirSync('.cache/catastro-ad', { recursive: true });
    writeFileSync(CACHE, new Uint8Array(await res.arrayBuffer()));
  } else console.log(`Read ${CACHE}; delete it to ask the Catastro again.`);
  if (!existsSync(WAYS)) throw new Error(`${WAYS} is missing: run pnpm run data:walk first, which names the streets.`);

  const gml = new TextDecoder('latin1').decode(unzipEntry(new Uint8Array(readFileSync(CACHE)), ENTRY));
  const { doors, addresses, withoutNumber, updated } = doorsOf(gml);
  const { streets, named, tidied, repeated } = streetsOf(doors, JSON.parse(readFileSync(WAYS, 'utf8')));
  const body = `{"updated":${JSON.stringify(updated)},"streets":[\n${streets.map((s) => JSON.stringify(s)).join(',\n')}\n]}\n`;
  writeFileSync(OUT, body);
  const shipped = streets.reduce((n, s) => n + s[1].length, 0);
  console.log(`${addresses} addresses, last changed ${updated}: ${doors.length} with a number, ${withoutNumber} without one.`);
  console.log(`${named + tidied} streets: ${named} named as the walking network names them, ${tidied} as the Catastro writes them, tidied.`);
  console.log(`${streets.length} streets and ${shipped} doors -> ${OUT}; ${repeated} repeated numbers left out.`);
  console.log(`${body.length} bytes, ${gzipSync(body, { level: 9 }).length} in gzip.`);
}
