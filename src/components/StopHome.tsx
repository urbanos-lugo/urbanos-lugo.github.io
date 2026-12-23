import { useEffect, useState, type CSSProperties, type ReactNode } from 'react';
import { Compass, History, QrCode, Route, Search, Star, type LucideIcon } from 'lucide-react';
import { BusLine, BusStop } from '../types';
import { lineById, stopById } from '../data/transitData';
import { NEARBY_STOP_LIMIT_METRES, NearbyStop, getNearbyStops } from '../utils/places';
import { getArrivalsForStop, nextServiceAtStop } from '../utils/arrivals';
import { atStop, type NoticeChanges } from '../utils/noticeChanges';
import { NoticeHere, NotHere } from './ui/NoticeHere';
import { dayWord, dueWord } from '../utils/serviceLabels';
import { useLang, useT } from '../i18n';
import { useClock } from '../hooks/useClock';
import { LazyNearbyMiniMap } from './Map/LazyNearbyMiniMap';
import { LineBadge, lineTint } from './ui/LineBadge';
import { CloseButton, Notice } from './ui/controls';
import { EmptyState } from './ui/EmptyState';
import { NameStack } from './ui/NameStack';
import { Approx } from './ui/Provenance';
import { StopRank } from './ui/StopRank';
import { requestHeadingPermission } from '../services/heading';

interface StopHomeProps {
  favoriteStopIds: string[];
  favoriteLineIds: string[];
  /** A line's page; from a saved line's row, with the stop the row names marked in its route. */
  onSelectLine: (line: BusLine, at?: BusStop) => void;
  recentStopIds: string[];
  onClearRecent: () => void;
  /** Puts these stops back among the recent ones, newest first: "Borrar" undone. */
  onRestoreRecent: (stopIds: string[]) => void;
  onSelectStop: (stop: BusStop) => void;
  onOpenQrScanner: () => void;
  /** The operator's notices read out, as the board gets them: a saved stop's bus that will not call there is struck through here too. */
  changes?: NoticeChanges | null;
  showFeedbackPrompt?: boolean;
  onOpenFeedback?: () => void;
  onDismissFeedbackPrompt?: () => void;
}

/** How many departures to show per saved stop before it becomes a wall of numbers. */
const PER_STOP = 3;

const Heading = ({ icon: Icon, tint, children, action }: { icon: LucideIcon; tint: string; children: ReactNode; action?: ReactNode }) => (
  <div className="mt-7 flex items-center gap-3">
    <h2 className="flex flex-1 items-center gap-2 text-emph font-semibold">
      <Icon className={`h-4.5 w-4.5 shrink-0 ${tint}`} aria-hidden="true" />
      {children}
    </h2>
    {action}
  </div>
);

/** A stop as a plain row: the name, the zone and how many lines; near you, its number on the map above. */
function StopRow({ stop, onSelect, trailing, rank }: { stop: BusStop; onSelect: (stop: BusStop) => void; trailing?: ReactNode; rank?: number }) {
  const t = useT();
  return (
    <li>
      {/* The name keeps its floor and the walk wraps under it: at 200 % text the number beside
          it left "14 liñas" 5 px past the row's edge. */}
      <button onClick={() => onSelect(stop)} className="flex w-full flex-wrap items-center gap-x-3 gap-y-1 rounded-control border border-edge hover:border-ink-3 px-cap-3.5 py-3 text-left">
        {rank !== undefined && <StopRank n={rank} />}
        <NameStack
          floor
          name={stop.name}
          hint={
            <>
              {trailing ? '' : `${stop.zone} · `}
              {t.common.lines(stop.lines.length)}
            </>
          }
        />
        {trailing}
      </button>
    </li>
  );
}

/**
 * The landing screen for the stops tab: the two or three stops a regular traveller uses,
 * already showing their next departures. Saved stops sit above "near me" on purpose:
 * geolocation takes a second, needs a permission and can be refused.
 */
export function StopHome({ favoriteStopIds, favoriteLineIds, onSelectLine, recentStopIds, onClearRecent, onRestoreRecent, onSelectStop, onOpenQrScanner, changes = null, showFeedbackPrompt, onOpenFeedback, onDismissFeedbackPrompt }: StopHomeProps) {
  const t = useT();
  const lang = useLang();
  const now = useClock(30_000); // the boards below recompute on every render, so a tick is enough
  // What "Borrar" took, until it is undone or a stop is opened, as in Ruta's recent trips (3.3.4,
  // 2.4.3): it wiped the list at a tap and took the focused button with it. The same button
  // says "Desfacer" now, so the focus stays where it was.
  const [cleared, setCleared] = useState<string[]>([]);
  useEffect(() => {
    if (recentStopIds.length) setCleared((was) => (was.length ? [] : was));
  }, [recentStopIds]);

  const [nearby, setNearby] = useState<NearbyStop[]>([]);
  /** Where the phone said it was, and how sure it was, in metres. */
  const [locatedAt, setLocatedAt] = useState<{ lat: number; lng: number; accuracy: number } | null>(null);
  const [locating, setLocating] = useState(false);
  const [locationError, setLocationError] = useState<string | null>(null);

  const locate = () => {
    if (!navigator.geolocation) return setLocationError(t.stopHome.unavailable);
    // In the tap, before anything is awaited: iOS asks for the compass only then.
    requestHeadingPermission();
    setLocating(true);
    setLocationError(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        // Within walking distance, not merely nearest: from Madrid the first answer is 423 km away.
        const near = getNearbyStops(pos.coords.latitude, pos.coords.longitude).filter((s) => s.walkMeters <= NEARBY_STOP_LIMIT_METRES);
        setNearby(near.slice(0, 5));
        setLocatedAt(near.length ? { lat: pos.coords.latitude, lng: pos.coords.longitude, accuracy: Math.max(pos.coords.accuracy ?? 0, 0) } : null);
        setLocationError(near.length ? null : t.stopHome.outOfArea);
        setLocating(false);
      },
      () => {
        // No silent fallback to the centre of Lugo: distances the phone never measured would be worse than no list.
        setLocationError(t.stopHome.denied);
        setLocating(false);
      },
      { timeout: 8000 },
    );
  };

  const saved = favoriteStopIds
    .map(stopById)
    .filter((s): s is BusStop => !!s)
    .map((stop) => {
      const arrivals = getArrivalsForStop(stop.id, now).arrivals.slice(0, PER_STOP);
      // Nothing within the hour: when the next one is, as the board says, rather than only that there is none.
      return { stop, arrivals, next: arrivals.length ? null : nextServiceAtStop(stop.id, now), here: atStop(changes, stop, now) };
    });
  const recent = recentStopIds.filter((id) => !favoriteStopIds.includes(id)).map(stopById).filter((s): s is BusStop => !!s);

  // A saved line crossed with the stops the reader keeps: on its own it was a shortcut to a page one tap away.
  const known = [...saved.map((s) => s.stop), ...recent];
  const savedLines = favoriteLineIds
    .map(lineById)
    .filter((l): l is BusLine => !!l)
    .map((line) => {
      for (const stop of known) {
        // A stop the notice keeps this line away from is no answer to "when does my line come".
        if (!stop.lines.includes(line.id) || atStop(changes, stop, now).skips(line.number)) continue;
        const next = getArrivalsForStop(stop.id, now).arrivals.find((a) => a.lineId === line.id);
        if (next) return { line, stop, next };
      }
      return { line, stop: null, next: null };
    });

  return (
    <div className="page-column px-cap-3.5 pb-8 pt-4 lg:px-0">
      <h2 className="screen-title flex items-center gap-2">
        <Star className="h-5 w-5 shrink-0 text-warn-ink stroke-filled" fill="currentColor" aria-hidden="true" />
        {t.stopHome.saved}
      </h2>

      {saved.length === 0 ? (
        <EmptyState className="mt-4">
          <p className="text-body font-semibold">{t.stopHome.emptyTitle}</p>
          <p className="mt-1.5 text-body leading-prose text-ink-2">{t.stopHome.emptyBody}</p>
          {/* The scanner is in «Atopar unha parada» below, on every home, so it is not offered twice here.
              A link, not a field: it puts the cursor in the search, at the top on a computer and above the tabs on a phone. */}
          <button onClick={() => document.getElementById('site-search')?.focus()} className="mt-2 flex h-tap items-center px-1 text-body font-medium text-ink-2 underline underline-offset-link">
            {t.stopHome.orSearchAbove}
          </button>
        </EmptyState>
      ) : (
        <ul className="mt-3 flex flex-col gap-2">
          {saved.map(({ stop, arrivals, next, here }) => (
            <li key={stop.id}>
              <button onClick={() => onSelectStop(stop)} className="w-full rounded-card border border-edge bg-surface hover:border-ink-3 py-3.5 px-cap-3.5 text-left">
                {/* The name whole, on as many lines as it takes: it is what the reader matches
                    against the pole. The zone shared its line and cut it -- "Rda. Muralla 56 (Si…"
                    on a phone, "Rda. Muralla …" at 320 px, and nothing at all at 200% text. */}
                <NameStack name={stop.name} hint={stop.zone} size="emph" />
                {here.speaks && (
                  <span className="mt-2.5 block rounded-control bg-warn px-2.5 py-1.5 text-label text-warn-ink">
                    <NoticeHere here={here} />
                  </span>
                )}
                {arrivals.length === 0 ? (
                  next ? (
                    <span className="mt-2.5 flex flex-wrap items-center gap-1.5 text-body">
                      <span className="text-label text-ink-3">{t.stopHome.nextLater}</span>
                      <LineBadge number={next.lineNumber} color={lineById(next.lineId)?.color ?? ''} size="row" />
                      <span className="tnum font-semibold">
                        {next.daysAhead > 0 && <span className="mr-1 font-sans text-estimated">{dayWord(lang, next.daysAhead)}</span>}
                        <Approx on={next.precision === 'estimated'} />
                        {next.time}
                      </span>
                    </span>
                  ) : (
                    <span className="mt-2 block text-label text-ink-3">{t.stopHome.none}</span>
                  )
                ) : (
                  <span className="mt-2.5 flex flex-wrap items-center gap-2">
                    {arrivals.map((a, i) => (
                      <span key={`${a.lineId}-${i}`} className="flex items-center gap-1.5">
                        <LineBadge number={a.lineNumber} color={a.lineColor} size="row" />
                        <span className={`tnum text-body font-semibold ${a.overdueMinutes ? 'text-ink-3' : ''} ${here.skips(a.lineNumber) ? 'line-through opacity-struck' : ''}`}>
                          {dueWord(lang, a) ?? (
                            <>
                              <Approx on={a.precision === 'estimated'} />
                              {a.etaMinutes}
                              <span className="ml-0.5 text-label font-normal text-ink-3">{t.common.min}</span>
                            </>
                          )}
                        </span>
                        {here.skips(a.lineNumber) && <NotHere />}
                      </span>
                    ))}
                  </span>
                )}
              </button>
            </li>
          ))}
        </ul>
      )}

      {savedLines.length > 0 && (
        <section>
          <Heading icon={Route} tint="text-accent">
            {t.stopHome.savedLines}
          </Heading>
          <ul className="mt-2 flex flex-col gap-1.5">
            {savedLines.map(({ line, stop, next }) => (
              <li key={line.id}>
                {/* The name whole, and the minutes under it when the three do not fit: at 200% text the
                    name was an ellipsis with 26 px of words in front of it, and held to two lines it
                    still lost its end at 320 px, at 200 % and under a reader's text spacing. */}
                <button onClick={() => onSelectLine(line, stop ?? undefined)} style={lineTint(line.color)} className="line-row tint tint-edge tint-strong w-full cursor-pointer text-left">
                  <LineBadge number={line.number} color={line.color} />
                  <NameStack name={line.name} hint={stop ? t.stopHome.savedLinesAt(stop.name) : t.stopHome.savedLinesNoStop} floor onTint />
                  {next && (
                    <span className="tnum ml-auto shrink-0 text-right">
                      {dueWord(lang, next) ?? (
                        <>
                          <span className="block text-emph font-bold">
                            <Approx on={next.precision !== 'published'} />
                            {next.etaMinutes}
                          </span>
                          <span className="block text-label text-ink-2">{t.common.min}</span>
                        </>
                      )}
                    </span>
                  )}
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {(recent.length > 0 || cleared.length > 0) && (
        <>
          <Heading
            icon={History}
            tint="text-ink-2"
            action={
              <button
                onClick={() => {
                  if (cleared.length) onRestoreRecent(cleared);
                  else {
                    setCleared(recentStopIds);
                    onClearRecent();
                  }
                }}
                className="link min-w-tap justify-end"
              >
                {cleared.length ? t.planner.undoClear : t.stopHome.clearRecent}
              </button>
            }
          >
            {t.stopHome.recent}
          </Heading>
          <span role="status" className="sr-only">
            {cleared.length ? t.stopHome.recentCleared : ''}
          </span>
          <ul className="mt-1 flex flex-col gap-1.5">
            {recent.map((stop) => (
              <StopRow key={stop.id} stop={stop} onSelect={onSelectStop} />
            ))}
          </ul>
        </>
      )}

      <Heading icon={Search} tint="text-ink-2">
        {t.stopHome.find}
      </Heading>
      {/* Both ways to a stop without typing, low on the screen and with or without saved stops:
          the scanner was only on the empty home and in the top bar, the hardest place for a thumb.
          Side by side while both labels fit whole, one under the other when not: sized by a floor
          and shared equally, large text broke «Preto de min» in two inside its half. */}
      <div className="mt-2.5 flex flex-wrap gap-2">
        <button onClick={locate} disabled={locating} className="btn btn-secondary flex-auto">
          <Compass className="h-4.5 w-4.5 shrink-0" aria-hidden="true" />
          {locating ? t.stopHome.locating : t.stopHome.locate}
        </button>
        <button onClick={onOpenQrScanner} className="btn btn-secondary flex-auto">
          <QrCode className="h-4.5 w-4.5 shrink-0" aria-hidden="true" />
          {t.stopHome.scan}
        </button>
      </div>
      {locationError && (
        <p role="alert" className="mt-2 text-label text-ink-2">
          {locationError}
        </p>
      )}
      {locatedAt && (
        <LazyNearbyMiniMap centre={{ ...locatedAt, label: t.stopHome.youAreHere, kind: 'user' }} stops={nearby} onSelectStop={onSelectStop} regionLabel={t.map.nearbyRegion} className="mt-2.5" />
      )}
      {nearby.length > 0 && (
        <ul className="anim-rise mt-2.5 flex flex-col gap-1.5">
          {nearby.map((stop, i) => (
            <StopRow
              key={stop.id}
              stop={stop}
              rank={i + 1}
              onSelect={onSelectStop}
              trailing={
                <span className="tnum shrink-0 text-right">
                  <span className="block text-body font-semibold">{t.common.walkDistance(stop.walkMeters)}</span>
                  <span className="block text-label text-ink-3">{t.stopHome.walk(stop.walkMinutes)}</span>
                </span>
              }
            />
          ))}
        </ul>
      )}

      {/* Shown only after demonstrated use (never on a cold first visit) and dismissible permanently. */}
      {showFeedbackPrompt && onOpenFeedback && onDismissFeedbackPrompt && (saved.length >= 1 || recent.length >= 2) && (
        <Notice className="mt-6">
          <div className="flex items-start gap-2">
            <div className="min-w-0 flex-1">
              <p className="text-note text-ink-2">{t.feedback.promptText}</p>
              <button type="button" onClick={onOpenFeedback} className="link mt-0.5">
                {t.feedback.promptCta}
              </button>
            </div>
            <CloseButton label={t.feedback.dismissPrompt} onClick={onDismissFeedbackPrompt} className="-mr-1.5 -mt-1.5" />
          </div>
        </Notice>
      )}
    </div>
  );
}
