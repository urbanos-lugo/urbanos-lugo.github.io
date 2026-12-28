/**
 * Where a line's page is wrong or older than the service, and what the dataset ships instead: read by the build,
 * and by the comparison with the pages, which would otherwise report each of these every week. Each stands on two
 * sources at least (DATA.md, "Where the page is put right"). The runs that go another way are in buildDataset.ts.
 */
interface Itinerary {
  /** What to take out, by the operator's own numbers. */
  drop?: number[];
  /** What to put in, after which. */
  add?: Record<number, number[]>;
  /** The corner it turns round at. */
  turnsAt?: [number, number];
}

const ITINERARIES: Record<string, Itinerary> = {
  // Three stops of the way out, numbered in its order, are filed under the way back.
  '5.1|0': { add: { 711: [712, 713], 718: [719] } },
  '5.1|1': { drop: [712, 713, 719] },
  '1.2|0': { add: { 119: [286] } },
  '10|0': { add: { 979: [1078] } },
  '11-Igrexa de Bóveda|1': { add: { 1048: [745] } },
  // Since February 2026 they turn round one crossing sooner, and the stop past it is no longer on the way.
  '5.2|1': { drop: [822], turnsAt: [43.00601, -7.55558] },
  '5DS|1': { drop: [660], turnsAt: [43.00601, -7.55558] },
};

/** A way's stops with what was missing put in, each said whether it stays: one taken out keeps its place in the router's arrays. */
export function itinerary(lineId: string, way: number, stops: number[]): { listed: { ps: number; added: boolean; stays: boolean }[]; turnsAt?: [number, number] } {
  const { drop = [], add = {}, turnsAt } = ITINERARIES[`${lineId}|${way}`] ?? {};
  return { listed: stops.flatMap((ps) => [{ ps, added: false, stays: !drop.includes(ps) }, ...(add[ps] ?? []).map((ps) => ({ ps, added: true, stays: true }))]), turnsAt };
}

/**
 * The 5.2's last bus gets to Avda. Américas at 20:30 in the contract and in the plan. The page leaves that out for the
 * note under both, "ends at Rúa da Saúde", which in the contract is the last 5ES's.
 */
export const timetable = (lineId: string, services: any[]): any[] =>
  lineId !== '5.2'
    ? services
    : services.map(({ ends, rows, ...service }) => ({ ...service, rows: rows.map((row: any) => (row.timingPoint === 'Av. Américas' ? { ...row, times: [...row.times, '20:30'] } : row)) }));
