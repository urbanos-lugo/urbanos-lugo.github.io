import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, Bus, Check, Footprints, MapPin } from 'lucide-react';
import { Provenance } from './ui/Provenance';
import { LineBadge } from './ui/LineBadge';
import { SectionLabel } from './ui/SectionLabel';
import { Notice } from './ui/controls';
import { Figure } from './ui/Figure';
import { later } from './ui/later';
import { useT } from '../i18n';
import { TripCompanion, useTripPosition } from '../hooks/useTripCompanion';
import { ALARM_RADIUS_M } from '../services/stopAlarm';
import { stopById } from '../data/transitData';
import { BusStop } from '../types';
import { walkHopsOf } from '../services/walkingPath';
import { useWalkPaths } from '../hooks/useWalkPaths';
import { measuredSteps } from './planner/walkCorrection';
import { useClock } from '../hooks/useClock';
import { useWide } from '../hooks/useWide';
import { formatMinutes, minutesNow } from '../utils/schedule';
import { currentLeg, legTimes, shouldAskIfMissed, tripPhase, tripProgress } from '../utils/tripProgress';

const RouteMap = later(() => import('./Map/RouteMap').then((m) => m.RouteMap));

/** As tall as the answer above it: 37vh is 300 on a 375x812, held so a short phone and a tall desktop both get a map. */
const MAP_HEIGHT = 'h-map-ride min-h-map-ride-min max-h-map-ride-max lg:min-h-map-ride-min-lg';
const TICK_MS = 15_000;
const label = 'caps-label text-ink-2';
const headline = 'mt-1 break-words text-title font-bold leading-name text-ink';
/** Into sight with the least scroll, and at once for a reader who asked for less motion. */
const reveal = (el: HTMLElement | null) =>
  el?.scrollIntoView({ block: 'nearest', behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });

/**
 * "Vou no bus": the screen for the ride itself, glanced at one-handed on a moving bus. One
 * big answer at the top and nothing to fill in. The only measurement is the reader's own
 * GPS, counted against the plan's stop list; every time is the timetable's and says so.
 * The mode never guesses that somebody boarded, missed a bus or arrived: it asks, or it counts.
 */
export function TripCompanionView({ companion }: { companion: TripCompanion }) {
  const t = useT();
  const { trip } = companion;
  // The position comes from its own store, so a fix redraws this screen and nothing above it.
  const { fix, gpsError } = useTripPosition();
  const now = useClock(TICK_MS);
  const wide = useWide();
  const progress = useMemo(() => (trip ? tripProgress(trip.plan, fix, new Set(trip.seen)) : null), [trip, fix]);

  // The real pavement for every walked hop, routed on the device and not carried in the stored trip.
  const hops = useMemo(() => walkHopsOf(trip?.plan ?? null, trip?.origin ?? undefined, trip?.destination ?? undefined), [trip?.plan, trip?.origin, trip?.destination]);
  const walkPaths = useWalkPaths(hops);

  // Focusable so the mode's arrival is announced; start at the top, which is where the answer is.
  const headingRef = useRef<HTMLHeadingElement>(null);
  const active = trip !== null;
  useEffect(() => {
    if (!active) return;
    headingRef.current?.focus();
    headingRef.current?.closest('main')?.scrollTo({ top: 0 });
  }, [active]);

  const phase = trip && tripPhase(trip, progress);
  // The alert is the answer's card: with the list scrolled over it, it sounded and was nowhere on the screen.
  const answerRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (phase === 'alighting') reveal(answerRef.current);
  }, [phase]);
  /** Where «Parada actual» sends the map; a new object at each press. */
  const [goTo, setGoTo] = useState<{ lat: number; lng: number } | null>(null);
  const rowRef = useRef<HTMLLIElement>(null);

  if (!trip) return null;

  const leg = currentLeg(trip, progress);
  const segment = trip.plan.segments[leg];
  const times = legTimes(trip, leg);
  const asking = shouldAskIfMissed(trip, progress, now);
  const finalWalk = [...measuredSteps(trip.plan, { origin: trip.origin ?? undefined, destination: trip.destination ?? undefined }, walkPaths)].reverse().find((s) => s.type === 'walk');
  // What the map frames: the leg being made, or the walk to the door once the last bus is behind you.
  const lastSegment = trip.plan.segments.length - 1;
  const focusSegment = phase === 'walking' && trip.plan.segments[lastSegment]?.type === 'walk' ? lastSegment : leg;
  const minutesToAlighting = times.arrivalMinutes !== null ? Math.round(times.arrivalMinutes - minutesNow(now)) : null;
  const minutesToDeparture = Math.round(times.departureMinutes - minutesNow(now));
  // Ticks mean "the bus took you past this"; while waiting the list is plain.
  const riding = phase === 'riding' || phase === 'alighting';
  const nextStop = riding ? progress?.stops.find((s) => !s.passed) : undefined;
  /** The stop to be at now: the one to board at while waiting, then the one the list's arrow is on. None on the last walk. */
  const here: BusStop | undefined = phase === 'waiting' ? segment?.fromStop : nextStop && stopById(nextStop.id);

  const heading = (
    <h2 ref={headingRef} tabIndex={-1} className="sr-only">
      {t.companion.title}
    </h2>
  );
  const answer = (
      /* The one thing that matters, first and biggest. While the alert stands the whole card turns. */
      <div ref={answerRef} className={`space-y-4 ${wide ? 'card py-6 px-cap-6' : phase === 'alighting' ? 'rounded-card border border-warn p-3' : ''} ${phase === 'alighting' ? 'border-warn bg-warn/wash' : ''}`}>
        {phase === 'alighting' && segment?.toStop && (
          <Notice warn size="alarm" role="alert">
            {t.arrivals.alarmFired(segment.toStop.name)}
          </Notice>
        )}

        {phase === 'walking' ? (
          <div>
            <span className={label}>{trip.destination && finalWalk ? t.companion.walkTo : t.companion.arrived}</span>
            <p className={headline}>{trip.destination && finalWalk ? trip.destination.name : segment?.toStop?.name}</p>
            {finalWalk && trip.destination && (
              <p className="mt-2 flex items-center gap-2 text-body text-ink-2">
                <Footprints className="h-4 w-4 shrink-0 text-ink-3" aria-hidden="true" />
                {t.planner.walkLeg(finalWalk.walkMeters ?? 0, finalWalk.durationMinutes)}
              </p>
            )}
          </div>
        ) : phase === 'waiting' ? (
          <div>
            <span className={label}>{t.planner.board}</span>
            <p className={headline}>{segment?.fromStop?.name}</p>
            {segment?.line && (
              <>
                {/* Wrapping: at 200 % text the badge, the clock and "in N min" ran past the card. */}
                <div className="mt-3 flex flex-wrap items-center gap-2.5">
                  <LineBadge number={segment.line.number} color={segment.line.color} size="md" />
                  <span className="sr-only">{t.planner.departureLabel}</span>
                  <span className="tnum text-emph font-semibold text-ink">{times.none ? '—' : formatMinutes(times.departureMinutes)}</span>
                  {/* Keyed on the minute, so the new count rolls into place: one bus, one number, labelled underneath. On the board, fifteen rolling at once would read as live. */}
                  {!times.none && minutesToDeparture >= 0 && (
                    <span key={minutesToDeparture} className="anim-roll-in tnum inline-block text-body text-ink-3">
                      {t.companion.inMinutes(minutesToDeparture)}
                    </span>
                  )}
                </div>
                {!times.none && (
                  <div className="mt-2">
                    <Provenance precision={times.precision} />
                  </div>
                )}
              </>
            )}
            {times.none && <p className="mt-2 text-body font-semibold text-warn-ink">{t.companion.lastOneGone}</p>}
          </div>
        ) : (
          <div>
            <span className={label}>{t.planner.alight}</span>
            <p className={headline}>{segment?.toStop?.name}</p>
            <div className="rule-above mt-3 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-2">
              <Figure value={progress?.stopsRemaining ?? '—'} unit={t.companion.stops(progress?.stopsRemaining ?? 0)} />
              {/* Wrapping, as the card above does: at 200 % text the minutes, the time and the
                  provenance chip ran 106 px out of the card and the screen 58 px past the phone. */}
              {minutesToAlighting !== null && (
                <span className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
                  <span key={minutesToAlighting} className="anim-roll-in tnum inline-block text-emph font-semibold text-ink">
                    {minutesToAlighting >= 0 ? `~${minutesToAlighting} ${t.common.min}` : t.common.overdue(-minutesToAlighting)}
                  </span>
                  <span className="text-ink-3" aria-hidden="true">
                    ·
                  </span>
                  <span className="tnum text-body text-ink-3">{formatMinutes(times.arrivalMinutes ?? 0)}</span>
                  <Provenance precision={times.arrivalPrecision} />
                </span>
              )}
            </div>
            {nextStop && !nextStop.isAlighting && (
              <p className="mt-3">
                <SectionLabel quiet>{t.map.nextStop}</SectionLabel>
                <span className="block text-body font-semibold text-ink">{nextStop.name}</span>
              </p>
            )}
          </div>
        )}

        {/* Asked, not guessed: the printed departure plus three minutes has gone by and the phone has not seen the bus move. */}
        {asking && segment?.line && (
          <div role="group" aria-live="polite" className="anim-rise space-y-2 rounded-control border border-warn bg-warn/wash p-3">
            <p className="text-body font-semibold text-ink">{t.companion.caughtIt(segment.line.number, formatMinutes(times.departureMinutes))}</p>
            <div className="grid grid-cols-2 gap-2">
              <button type="button" onClick={companion.boarded} className="btn btn-primary">
                {t.companion.yesOnIt}
              </button>
              <button type="button" onClick={companion.missed} className="btn btn-secondary bg-bg">
                {t.companion.noMissedIt}
              </button>
            </div>
          </div>
        )}
      </div>
  );

  const map = (
      <div>
        <SectionLabel icon={MapPin} className="mb-2">{t.planner.routeMap}</SectionLabel>
        <RouteMap
          fallback={<div className={`map-placeholder animate-waiting ${MAP_HEIGHT}`} />}
          plan={trip.plan}
          origin={trip.origin ?? undefined}
          destination={trip.destination ?? undefined}
          focusSegment={focusSegment}
          position={fix}
          goTo={goTo}
          walkPaths={walkPaths}
          className={`z-0 ${MAP_HEIGHT} w-full overflow-hidden rounded-card border border-edge`}
        />
      </div>
  );

  const phone = (
      <>
      {/* The phone, not the trip: whether it has a position and whether it will stay awake. */}
      {phase !== 'walking' && (
        <div className="space-y-2 px-1">
          <p className="text-label text-ink-3">
            {gpsError === 'denied' ? t.arrivals.alarmDenied : gpsError === 'unavailable' ? t.arrivals.alarmUnavailable : !fix ? t.planner.locating : `${t.companion.watching(ALARM_RADIUS_M)} ${t.arrivals.alarmForeground}`}
          </p>
          {/* A locked phone stops getting positions; the switch keeps the screen on. Off by default because it costs battery; absent where the browser has no such thing. */}
          {companion.keepAwake && (
            <label className="flex min-h-tap cursor-pointer items-center gap-3">
              <input type="checkbox" className="h-5 w-5 shrink-0 accent-accent" checked={companion.keepAwake.on} onChange={(e) => companion.keepAwake?.set(e.target.checked)} />
              <span className="text-body">
                {t.companion.keepAwake}
                <span className="block text-label text-ink-3">{t.companion.keepAwakeCost}</span>
              </span>
            </label>
          )}
        </div>
      )}
      </>
  );

  const stopsLeft = (
      <>
      {/* The stops still to come, ticked against the GPS, never against the clock. */}
      {progress && progress.stops.length > 0 && phase !== 'walking' && (
        <div>
          <SectionLabel icon={Bus} className="mb-2">{t.planner.viaStops}</SectionLabel>
          <ol className="divide-y divide-line rounded-card border border-edge bg-bg">
            {progress.stops.map((stop) => {
              const passed = riding && stop.passed;
              const isNext = stop.id === nextStop?.id;
              return (
                <li key={stop.id} ref={stop.id === here?.id ? rowRef : undefined} aria-current={isNext ? 'step' : undefined} className={`flex min-h-tap flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2 ${passed ? 'text-ink-3' : 'text-ink'}`}>
                  {/* The arrow is where the GPS says you are, the one measured thing on this screen, so it is the one thing that pulses. */}
                  <span className={`flex h-4 w-4 shrink-0 items-center justify-center ${isNext ? 'live-dot' : ''}`} aria-hidden="true">
                    {passed ? <Check className="anim-tick-in h-4 w-4 text-official stroke-bold" /> : isNext ? <ArrowRight className="anim-drop h-4 w-4 text-accent stroke-bold" /> : <span className="h-1.5 w-1.5 rounded-pill bg-ink-3" />}
                  </span>
                  {/* The name keeps a floor and "baixas aquí" goes under it when both do not fit: beside it
                      at 200 % text the name had 100 px and its longest word ran out of the row. */}
                  <span className={`min-w-floor-name flex-1 break-words text-body ${passed ? 'line-through' : 'font-semibold'}`}>{stop.name}</span>
                  <span className="ml-auto shrink-0 text-label font-semibold text-ink-2">{stop.isAlighting ? t.companion.alightHere : passed ? t.companion.passed : isNext ? t.companion.next : ''}</span>
                </li>
              );
            })}
          </ol>
        </div>
      )}
      </>
  );

  const finishBar = (
      <>
      {/* Always in reach: the mode ends when the reader says so, never on its own. Edge to edge by
          the page's own gutter, which stops growing with the type where the phone has no room
          (px-cap-3.5): in plain rem it grew past it and the bar ran 11 px off the screen at 200 %.
          `trip-bar`: <main> leaves its height free below whatever takes the focus (App.tsx). */}
      <div className="trip-bar anim-sheet-up sticky bottom-0 z-raised page-bleed border-t border-line bg-bg/glass py-3 backdrop-blur-bar">
        <div className="flex gap-2">
          <button type="button" onClick={companion.finish} className={`btn btn-lg flex-1 ${phase === 'walking' ? 'btn-primary' : 'btn-secondary bg-bg'}`}>
            {phase === 'walking' ? t.companion.arrivedDone : t.companion.finish}
          </button>
          {here && (
            <button
              type="button"
              onClick={() => {
                setGoTo({ lat: here.lat, lng: here.lng });
                reveal(rowRef.current);
              }}
              className="btn btn-lg btn-secondary flex-1 bg-bg"
            >
              <ArrowRight className="h-4.5 w-4.5 text-accent stroke-bold" aria-hidden="true" />
              {t.companion.currentStop}
            </button>
          )}
        </div>
      </div>
      </>
  );

  // From lg up, a column: the answer, its map, the rest. Below lg, a sheet over the map the whole
  // screen: the answer and the buttons low, where a thumb holding the phone on a moving bus reaches
  // them. The question whether the bus was caught sat at the top of the screen, and the map in a box halfway down the page.
  if (wide)
    return (
      <div className="page-column page-gutter space-y-4 pt-4">
        {heading}
        {answer}
        {map}
        {phone}
        {stopsLeft}
        {finishBar}
      </div>
    );
  return (
    <div className="relative flex h-full flex-col">
      {heading}
      <div className="relative min-h-0 flex-1">
        <RouteMap fallback={<div className="map-placeholder size-full animate-waiting" />} plan={trip.plan} origin={trip.origin ?? undefined} destination={trip.destination ?? undefined} focusSegment={focusSegment} position={fix} goTo={goTo} walkPaths={walkPaths} className="size-full" />
      </div>
      <div className="page-gutter relative z-map-float max-h-sheet-peek shrink-0 scroll-pb-20 space-y-4 overflow-y-auto overscroll-contain rounded-t-sheet border-t border-edge bg-bg pt-4 shadow-overlay">
        {answer}
        {phone}
        {stopsLeft}
        {finishBar}
      </div>
    </div>
  );
}
