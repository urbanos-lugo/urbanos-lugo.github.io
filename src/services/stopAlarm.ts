/**
 * "Tell me when to get off": the device position, watched, and the alarm when it comes
 * within ALARM_RADIUS_M of a stop. Runs only while the page is open — a web page cannot
 * wake itself in the background, and the UI says so.
 */
import { getDistanceMeters } from '../utils/geo';

/** Far enough ahead to stand up and press the button. */
export const ALARM_RADIUS_M = 300;

export type AlarmFailure = 'unavailable' | 'denied';

export interface AlarmHandle {
  stop: () => void;
}

interface PositionFix {
  lat: number;
  lng: number;
  /** Metres, as the device reports them: a wifi fix indoors can be five hundred out. */
  accuracy: number;
}

type Listener = { onFix: (fix: PositionFix) => void; onError: (reason: AlarmFailure) => void };

/**
 * One position watch for the whole app: the board's alarm, the trip companion and the
 * map's "follow me" all read it, and two `watchPosition`s would be two GPS clients and two
 * permission prompts. Started by whoever asks first, cleared when the last listener leaves.
 * A listener that joins a running watch is handed the last fix at once: a phone standing
 * still may not report again for a while, and it would wait for nothing.
 */
const listeners = new Set<Listener>();
let watchId: number | null = null;
let lastFix: PositionFix | null = null;

export function subscribePosition(onFix: (fix: PositionFix) => void, onError: (reason: AlarmFailure) => void): () => void {
  if (!navigator.geolocation) {
    onError('unavailable');
    return () => {};
  }
  const listener: Listener = { onFix, onError };
  listeners.add(listener);
  if (watchId === null) {
    watchId = navigator.geolocation.watchPosition(
      (pos) => {
        const fix = { lat: pos.coords.latitude, lng: pos.coords.longitude, accuracy: Math.max(pos.coords.accuracy ?? 0, 0) };
        lastFix = fix;
        for (const l of listeners) l.onFix(fix);
      },
      (error) => {
        // Only a refusal ends a watch. A slow fix (indoors, a GPS waking up) times out and the
        // watch goes on trying: read as "denied", it told a rider to check permissions that
        // were fine, and the board showed its alarm off while the watch ran on and could ring.
        // By its number, PERMISSION_DENIED's: a plain `{ code: 1 }`, as the browser audit fakes
        // it, carries no constant to compare with, and the map waited out a refusal.
        if (error.code !== 1) return;
        // Refused, the watch reports nothing more. Let it go, so whoever asks next asks afresh
        // and hears the answer: joined, a dead watch left the ride saying «Localizando» for ever.
        if (watchId !== null) navigator.geolocation.clearWatch(watchId);
        watchId = null;
        lastFix = null;
        for (const l of listeners) l.onError('denied');
      },
      { enableHighAccuracy: true, maximumAge: 5_000, timeout: 20_000 },
    );
  } else if (lastFix) {
    const fix = lastFix;
    queueMicrotask(() => listeners.has(listener) && listener.onFix(fix));
  }
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0 && watchId !== null) {
      navigator.geolocation.clearWatch(watchId);
      watchId = null;
      lastFix = null;
    }
  };
}

/**
 * Rings once, then lets go of the position: the board shows "arrived" from then on, and a GPS
 * kept on for nothing is battery and a location mark on the phone. `already` when the very first
 * fix is inside the radius: set at the pole the reader stands at (reached by its QR, or as the
 * stop nearby), it rang at once with "get ready to get off". Not for one `resumed`, set before the
 * browser was closed: its reader was on the way, and near the stop is where it has to ring.
 */
export function watchForStop(target: { lat: number; lng: number }, onApproach: (distanceMeters: number, already: boolean) => void, onDistance: (distanceMeters: number) => void, onError: (reason: AlarmFailure) => void, resumed = false): AlarmHandle {
  let fired = false;
  let first = !resumed;
  const stop = subscribePosition((fix) => {
    if (fired) return;
    const distance = getDistanceMeters(fix.lat, fix.lng, target.lat, target.lng);
    onDistance(distance);
    if (distance <= ALARM_RADIUS_M) {
      fired = true;
      onApproach(distance, first);
      stop();
    }
    first = false;
  }, onError);
  return { stop };
}

/** Ask once for system notifications, and wake the sound, in the tap that sets an alert. Declining is fine: the in-page banner, vibration and sound still fire. */
export async function requestNotificationPermission(): Promise<boolean> {
  primeAlarm();
  if (typeof Notification === 'undefined') return false;
  if (Notification.permission === 'granted') return true;
  if (Notification.permission === 'denied') return false;
  try {
    return (await Notification.requestPermission()) === 'granted';
  } catch {
    return false;
  }
}

/** Show a system notification if allowed. Never throws. */
export function notify(title: string, body: string): void {
  if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return;
  const icon = `${import.meta.env?.BASE_URL ?? '/'}icon-192.png`;
  // renotify: under the same tag, the second alert took the first one's place without a sound.
  const options = { body, tag: 'urbanos-lugo', renotify: true, badge: icon, icon };
  try {
    new Notification(title, options);
  } catch {
    // Phones refuse the constructor to a page: there the service worker shows it, and opens the app when it is tapped.
    navigator.serviceWorker?.ready.then((worker) => worker.showNotification(title, options)).catch(() => {});
  }
}

/** One for the page, asleep between alarms: an awake one keeps the phone's audio running for nothing. */
let audio: AudioContext | null = null;
let ringing = 0;
const audioContext = (): AudioContext | null => {
  const Ctx = window.AudioContext || window.webkitAudioContext;
  return (audio ??= Ctx ? new Ctx() : null);
};
const sleep = () => {
  if (!ringing) void audio?.suspend();
};

/** Called inside a tap, so the alarm can sound later without one: Safari never starts a context no tap has woken. */
export function primeAlarm(): void {
  try {
    audioContext()?.resume().then(sleep, () => {});
  } catch {
    // no sound to be had; the banner and vibration still fire
  }
}

/** When each beep starts, in seconds: three pairs, heard over a bus where one soft second was not, and
    done before the three seconds past which a sound owes a way to stop it (WCAG 1.4.2). */
const BEEPS = [0, 0.24, 0.95, 1.19, 1.9, 2.14];
const BEEP_S = 0.18;

/** Vibrate and beep. Both best-effort: silent failure is fine, a missed stop is not. Firefox and iPhones do not let a page vibrate. */
export function ringAlarm(): void {
  try {
    navigator.vibrate?.([300, 120, 500, 200, 300, 120, 500, 200, 300, 120, 500]);
  } catch {
    // no vibration hardware
  }
  try {
    const ctx = audioContext();
    if (!ctx) return;
    void ctx.resume().catch(() => {});
    const gain = ctx.createGain();
    gain.gain.value = 0;
    gain.connect(ctx.destination);
    const osc = ctx.createOscillator();
    // Square, not sine: its overtones are what a phone's small speaker plays loudest.
    osc.type = 'square';
    osc.connect(gain);
    const start = ctx.currentTime + 0.05;
    BEEPS.forEach((after, i) => {
      osc.frequency.setValueAtTime(i % 2 ? 1319 : 988, start + after);
      gain.gain.setTargetAtTime(0.6, start + after, 0.005);
      gain.gain.setTargetAtTime(0, start + after + BEEP_S, 0.01);
    });
    ringing++;
    osc.onended = () => {
      ringing--;
      sleep();
    };
    osc.start(start);
    osc.stop(start + BEEPS[BEEPS.length - 1] + BEEP_S + 0.1);
  } catch {
    // audio blocked until a user gesture; the banner and vibration still fire
  }
}
