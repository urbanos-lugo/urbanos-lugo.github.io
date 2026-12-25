import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { Lang, translations } from '../i18n';
import { AlarmFailure, notify, primeAlarm, requestNotificationPermission, ringAlarm, subscribePosition } from '../services/stopAlarm';
import { RoutePlanResult } from '../types';
import { readString, writeString } from '../utils/storage';
import { TripFix, TripPlace, TripState, advanceTrip, confirmBoarded, missedBus, packTrip, startTrip, tripProgress, unpackTrip } from '../utils/tripProgress';

/**
 * In `localStorage`, so a ride goes on after the browser is closed and opened again: kept with the
 * tab, it was gone, and the planner offers no bus that has already left. PRIVACY.md lists the key
 * and how long it is kept (TRIP_KEPT_MIN).
 */
const KEY = 'urbanos-lugo-trip';

export interface TripCompanion {
  trip: TripState | null;
  start: (plan: RoutePlanResult, origin: TripPlace | null, destination: TripPlace | null) => void;
  boarded: () => void;
  missed: () => void;
  finish: () => void;
  /** The switch that keeps the screen on during the ride; null where the browser has no such thing. */
  keepAwake: { on: boolean; set: (on: boolean) => void } | null;
}

const CAN_KEEP_AWAKE = typeof navigator !== 'undefined' && 'wakeLock' in navigator;

/**
 * The phone's position, outside React: a fix a second held in `App`'s state re-rendered
 * every tab underneath on every fix. The companion screen subscribes to this store on its
 * own; `App` re-renders only when the trip changes.
 */
interface PositionSnapshot {
  fix: TripFix | null;
  gpsError: AlarmFailure | null;
}
let snapshot: PositionSnapshot = { fix: null, gpsError: null };
const listeners = new Set<() => void>();
const publish = (next: PositionSnapshot) => {
  snapshot = next;
  for (const listener of listeners) listener();
};
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};
const getSnapshot = () => snapshot;

/** The last position the phone gave and whether it refused, for the screen that shows them. */
export const useTripPosition = (): PositionSnapshot => useSyncExternalStore(subscribe, getSnapshot, getSnapshot);

/**
 * The "vou no bus" mode, held above the tabs so a look at the map does not end the ride:
 * the position watch, the alert, the remembered stops, and the copy kept on the device.
 */
export function useTripCompanion(lang: Lang): TripCompanion {
  const [trip, setTrip] = useState<TripState | null>(() => unpackTrip(readString(KEY)));
  // The watch's callback outlives any one render; it reads the trip through here.
  const tripRef = useRef(trip);
  tripRef.current = trip;
  const langRef = useRef(lang);
  langRef.current = lang;

  useEffect(() => {
    writeString(KEY, trip ? packTrip(trip) : null);
  }, [trip]);

  // Opened again, the app is often a second tab beside the old one, and both are on the ride: what
  // one does the other hears, or the old tab put back a ride the new one had left.
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === KEY) setTrip(unpackTrip(e.newValue));
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  // The watch runs for exactly as long as there is a trip; most fixes end in the store above.
  const active = trip !== null;
  useEffect(() => {
    if (!active) return;
    // A ride taken up again had no tap to wake the sound with: the first one on the page does.
    document.addEventListener('click', primeAlarm, { once: true });
    publish({ fix: null, gpsError: null });
    const unsubscribe = subscribePosition(
      (fix) => {
        publish({ fix, gpsError: null });
        const current = tripRef.current;
        if (!current) return;
        const progress = tripProgress(current.plan, fix, new Set(current.seen));
        const { state, ring } = advanceTrip(current, progress);
        if (ring) {
          const stop = current.plan.segments[progress.segmentIndex]?.toStop;
          const t = translations(langRef.current);
          ringAlarm();
          if (stop) notify(t.arrivals.watchTitle, t.arrivals.alarmFired(stop.name));
        }
        if (state !== current) setTrip(state);
      },
      (gpsError) => publish({ ...snapshot, gpsError }),
    );
    return () => {
      document.removeEventListener('click', primeAlarm);
      unsubscribe();
      publish({ fix: null, gpsError: null });
    };
  }, [active]);

  // The Screen Wake Lock: no dialog, no permission, released by the browser when the tab
  // hides, so it is re-requested on visibilitychange. A switch, not a default: it costs battery.
  const [keepAwakeOn, setKeepAwakeOn] = useState(false);
  useEffect(() => {
    if (!CAN_KEEP_AWAKE || !active || !keepAwakeOn) return;
    let sentinel: WakeLockSentinel | null = null;
    let gone = false;
    const hold = async () => {
      if (gone || document.visibilityState !== 'visible') return;
      try {
        const lock = await navigator.wakeLock.request('screen');
        // Switched off, or the trip ended, while the browser was answering: the cleanup has
        // already run and would never release this one, so the screen stayed on.
        if (gone) void lock.release();
        else sentinel = lock;
      } catch {
        sentinel = null; // low battery mode, or a browser that says no
      }
    };
    void hold();
    document.addEventListener('visibilitychange', hold);
    return () => {
      gone = true;
      document.removeEventListener('visibilitychange', hold);
      void sentinel?.release();
    };
  }, [active, keepAwakeOn]);
  useEffect(() => {
    if (!active) setKeepAwakeOn(false);
  }, [active]);

  const start = useCallback((plan: RoutePlanResult, origin: TripPlace | null, destination: TripPlace | null) => {
    setTrip(startTrip(plan, origin, destination));
    void requestNotificationPermission();
  }, []);
  // Both answers are about the leg the last fix put the reader on.
  const boarded = useCallback(() => setTrip((t) => (t ? confirmBoarded(t, tripProgress(t.plan, snapshot.fix, new Set(t.seen))) : t)), []);
  const missed = useCallback(() => setTrip((t) => (t ? missedBus(t, tripProgress(t.plan, snapshot.fix, new Set(t.seen)), new Date(), langRef.current) : t)), []);
  const finish = useCallback(() => setTrip(null), []);
  const keepAwake = useMemo(() => (CAN_KEEP_AWAKE ? { on: keepAwakeOn, set: setKeepAwakeOn } : null), [keepAwakeOn]);

  return { trip, start, boarded, missed, finish, keepAwake };
}
