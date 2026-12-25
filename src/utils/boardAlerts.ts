/**
 * What a reader asked a stop's board to tell them, as the device keeps it: the stop to get off at
 * and the buses to be warned of. Closing the browser on the way took the alarm with it and said
 * nothing, and the reader found out at the stop they had missed.
 */
import type { BusStop } from '../types';
import { findStop } from './places';

/** As far ahead as a board looks for buses (arrivals.ts), and longer than any ride here. */
export const ALERTS_KEPT_MIN = 120;

export interface BoardAlerts {
  alarm: BusStop | null;
  /** Each bus by its busKey, and the stop it was asked at. */
  watches: { stop: BusStop; key: string }[];
}

/** As text, the stops by their ids; null when there is nothing to keep. */
export const packAlerts = ({ alarm, watches }: BoardAlerts, now = Date.now()): string | null =>
  alarm || watches.length
    ? JSON.stringify({ alarm: alarm?.id, watches: watches.map(({ stop, key }) => ({ stop: stop.id, key })), until: now + ALERTS_KEPT_MIN * 60_000 })
    : null;

/** Read back; empty when nothing was kept, it cannot be read, or its time is past. */
export function unpackAlerts(text: string | null, now = Date.now()): BoardAlerts {
  const none: BoardAlerts = { alarm: null, watches: [] };
  try {
    const raw = JSON.parse(text ?? 'null');
    if (!(raw?.until > now)) return none;
    const stopOf = (id: unknown) => (typeof id === 'string' ? findStop(id) : undefined);
    return {
      alarm: stopOf(raw.alarm) ?? null,
      watches: raw.watches.flatMap((w: { stop?: unknown; key?: unknown } | null) => {
        const stop = stopOf(w?.stop);
        return stop && typeof w?.key === 'string' ? [{ stop, key: w.key }] : [];
      }),
    };
  } catch {
    return none;
  }
}
