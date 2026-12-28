/**
 * Where a line's page is wrong or older than the service, and what the dataset ships instead: read by the build,
 * and by the comparison with the pages, which would otherwise report each of these every week. Each stands on two
 * sources at least (DATA.md, "Where the page is put right"). The runs that go another way are in buildDataset.ts.
 */
interface Itinerary {
  /** What to take out, by the operator's own numbers. */
  drop?: number[];
  /** What to put in, after which: 0 is before the first. */
  add?: Record<number, number[]>;
  /** The corner it turns round at. */
  turnsAt?: [number, number];
}

const ITINERARIES: Record<string, Itinerary> = {
  // Three stops of the way out, numbered in its order, are filed under the way back.
  '5.1|0': { add: { 711: [712, 713], 718: [719] } },
  '5.1|1': { drop: [712, 713, 719] },
  // The way out starts at the pole the way back ends at, across from the one the page starts it at.
  '1.1|0': { add: { 0: [83] } },
  '1.2|0': { add: { 0: [167], 119: [286] } },
  '1.4|0': { add: { 0: [334] } },
  '2|0': { add: { 335: [2001] } },
  // The way back is given the pole of the way out, on the other side of the avenue.
  '3.1|1': { drop: [433], add: { 433: [1125] } },
  '3.2|1': { drop: [490], add: { 490: [1125] } },
  // With the two pins the wrong way round (PLACED_AT_OSM in lib.ts), the page lists the two stops the wrong way round here.
  '5.2|0': { drop: [797], add: { 798: [797] } },
  '11-Igrexa de Bóveda|0': { drop: [1032], add: { 1033: [1032] } },
  '11-Calde|0': { add: { 1061: [674] } },
  '10|0': { add: { 979: [1078] } },
  // The page stops one short, though its heading says it goes back to Bolaño.
  '7|1': { add: { 917: [944] } },
  '11-Igrexa de Bóveda|1': { add: { 1048: [745] } },
  // Since February 2026 they turn round one crossing sooner, and the stop past it is no longer on the way.
  '5.2|1': { drop: [822], turnsAt: [43.00601, -7.55558] },
  '5DS|1': { drop: [660], turnsAt: [43.00601, -7.55558] },
};

/** A stop the printed plan has and the page gives no line. The number is made up, well past the operator's last. */
export const UNLISTED: Record<number, { ps: number; name: string }> = { 2001: { ps: 2001, name: 'Xardín dos Conservatorios' } };

/** A stop the page calls by the name of the one across the street. */
export const NAMES: Record<number, string> = { 874: 'Pintor Corredoira (enfte. Politécnico)' };

/** A way's stops with what was missing put in, each said whether it stays: one taken out keeps its place in the router's arrays. */
export function itinerary(lineId: string, way: number, stops: number[]): { listed: { ps: number; added: boolean; stays: boolean }[]; turnsAt?: [number, number] } {
  const { drop = [], add = {}, turnsAt } = ITINERARIES[`${lineId}|${way}`] ?? {};
  const put = (after: number) => (add[after] ?? []).map((ps) => ({ ps, added: true, stays: true }));
  return { listed: [...put(0), ...stops.flatMap((ps) => [{ ps, added: false, stays: !drop.includes(ps) }, ...put(ps)])], turnsAt };
}

/**
 * The 5.2's last bus gets to Avda. Américas at 20:30 in the contract and in the plan. The page leaves that out for the
 * note under both, "ends at Rúa da Saúde", which in the contract is the last 5ES's.
 */
export const timetable = (lineId: string, services: any[]): any[] =>
  lineId !== '5.2'
    ? services
    : services.map(({ ends, rows, ...service }) => ({ ...service, rows: rows.map((row: any) => (row.timingPoint === 'Av. Américas' ? { ...row, times: [...row.times, '20:30'] } : row)) }));
