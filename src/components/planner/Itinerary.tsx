import { Bus, ChevronDown, Clock, Footprints } from 'lucide-react';
import { useT } from '../../i18n';
import type { BusLine, BusStop, TripSegment } from '../../types';
import { stopById, stopName } from '../../data/transitData';
import { LineBadge } from '../ui/LineBadge';
import { Approx, Provenance } from '../ui/Provenance';
import { NameStack } from '../ui/NameStack';

interface ItineraryProps {
  segments: TripSegment[];
  onSelectStop: (stop: BusStop) => void;
  /** A line's page, with the stop the leg boards it at marked in its route. */
  onSelectLine: (line: BusLine, at?: BusStop) => void;
}

const NODE = { bus: 'bg-accent text-on-accent', wait: 'bg-warn text-warn-ink', walk: 'bg-ink text-bg' };
const CARD = { bus: 'border-edge bg-surface/faint', wait: 'border-warn bg-warn/wash', walk: 'border-edge bg-surface/quiet' };
const ICON = { bus: Bus, wait: Clock, walk: Footprints };

/** The stop you get on or off at: the label and the time on one line, the name whole on the next, never truncated. */
function StopRow({ label, time, estimated = false, stop, onSelect }: { label: string; time?: string; estimated?: boolean; stop?: BusStop; onSelect: (stop: BusStop) => void }) {
  return (
    <div>
      <div className="flex flex-wrap items-baseline justify-between gap-x-2">
        <span className="text-label text-ink-3">{label}</span>
        <span className="tnum shrink-0 text-body font-semibold">
          <Approx on={estimated} />
          {time}
        </span>
      </div>
      <button onClick={() => stop && onSelect(stop)} title={stop?.name} className="flex min-h-tap w-full items-center text-left text-body font-semibold underline underline-offset-link">
        {stop?.name}
      </button>
    </div>
  );
}

function BusStep({ seg, onSelectStop, onSelectLine }: { seg: TripSegment & { line: BusLine } } & Omit<ItineraryProps, 'segments'>) {
  const t = useT();
  const direction = seg.line.directions.find((d) => d.id === seg.directionId);
  const all = direction?.stops ?? [];
  const from = all.indexOf(seg.fromStop?.id ?? '');
  const to = all.indexOf(seg.toStop?.id ?? '');
  const between = from >= 0 && to > from ? all.slice(from + 1, to) : [];
  const count = seg.stopsCount ?? between.length + 1;
  return (
    <div>
      {/* The duration goes under the destination when both do not fit: at 200% text it was 39 px off the screen. */}
      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
        <LineBadge number={seg.line.number} color={seg.line.color} title={seg.line.name} onClick={() => onSelectLine(seg.line, seg.fromStop)} />
        {/* Where this bus is going, not what the line is called: the name is its two termini and did not fit. */}
        <NameStack
          floor
          title={seg.line.name}
          name={
            <>
              <span className="sr-only">{t.service.towards('')}</span>
              <span aria-hidden="true" className="text-ink-3">
                →{' '}
              </span>
              {direction?.destination ?? seg.line.name}
            </>
          }
        />
        <span className="tnum ml-auto shrink-0 text-emph font-bold">{seg.durationMinutes} min</span>
      </div>
      <div className="mt-3">
        <StopRow label={t.planner.board} time={seg.departureTime} stop={seg.fromStop} onSelect={onSelectStop} />
        {/* Under the time it vouches for. At the foot of the leg it sat under the alighting time,
            and in 966 of 6,469 legs that time is one the timetable does not print. */}
        <Provenance precision={seg.precision ?? 'estimated'} />
      </div>
      {/* Collapsed by default: the question is normally "how long", and one tap answers "is my stop on this?". */}
      {between.length === 0 ? (
        <p className="mt-1.5 border-l-strong border-line py-1.5 pl-3 text-label text-ink-3">{t.planner.ride(count, seg.durationMinutes)}</p>
      ) : (
        <details className="disclosure mt-1.5 border-l-strong border-line pl-3">
          <summary className="flex min-h-tap cursor-pointer items-center gap-1.5 text-label text-ink-2">
            <ChevronDown className="disclosure-chevron h-4 w-4 shrink-0" aria-hidden="true" />
            {t.planner.ride(count, seg.durationMinutes)}
          </summary>
          <ol className="pb-2 pl-5.5" aria-label={t.planner.viaStops}>
            {/* Each opens its board, as the stops you get on and off at do. */}
            {between.map((id) => {
              const stop = stopById(id);
              return (
                <li key={id}>
                  <button type="button" disabled={!stop} onClick={() => stop && onSelectStop(stop)} className="flex min-h-tap w-full items-center break-words text-left text-label text-ink-2 underline decoration-dotted underline-offset-link">
                    {stopName(id)}
                  </button>
                </li>
              );
            })}
          </ol>
        </details>
      )}
      <StopRow label={t.planner.alight} time={seg.arrivalTime} estimated={seg.arrivalPrecision !== 'published'} stop={seg.toStop} onSelect={onSelectStop} />
    </div>
  );
}

/** A wait or a walk: the heading, the clock span and the sentence. */
function PlainStep({ seg }: { seg: TripSegment }) {
  const t = useT();
  const wait = seg.type === 'wait';
  const Icon = wait ? Clock : Footprints;
  const ink = wait ? 'text-warn-ink' : 'text-ink';
  return (
    <div>
      <div className="flex items-center justify-between gap-2 mb-1.5 flex-wrap">
        <span className={`flex items-center gap-1.5 ${wait ? 'caps-label text-warn-ink' : 'text-label font-bold text-ink'}`}>
          <Icon className={`w-3.5 h-3.5 ${wait ? 'text-warn-ink' : 'text-ink-2'}`} />
          {wait ? t.planner.scheduledWait : seg.walkMeters ? t.planner.walkMetres(seg.walkMeters) : t.planner.walkConnection}
        </span>
        <div className="flex flex-wrap items-center gap-2">
          {seg.departureTime && seg.arrivalTime && (
            <span className={`px-2 py-0.5 rounded-tag font-mono font-bold text-label ${wait ? 'bg-warn text-warn-ink border border-warn' : 'bg-surface text-ink'}`}>
              {seg.departureTime} &rarr; {seg.arrivalTime}
            </span>
          )}
          <span className={`text-body font-black font-mono ${ink}`}>{seg.durationMinutes} min</span>
        </div>
      </div>
      <p className={wait ? 'text-label text-warn-ink font-medium bg-bg/lifted p-2.5 rounded-control border border-warn' : 'text-label text-ink-2 mt-1'}>{seg.instruction}</p>
    </div>
  );
}

/** Step by step: one node and one card per segment, on a timeline. */
export function Itinerary({ segments, onSelectStop, onSelectLine }: ItineraryProps) {
  return (
    <div className="space-y-4 relative pl-6 before:absolute before:left-2.5 before:top-2 before:bottom-2 before:w-0.5 before:bg-surface">
      {segments.map((seg, idx) => {
        const Icon = ICON[seg.type];
        return (
          <div key={idx} className="relative">
            <div className={`absolute -left-6 top-1.5 w-5 h-5 rounded-pill border-strong border-bg shadow-hair flex items-center justify-center ${NODE[seg.type]}`}>
              <Icon className="w-3 h-3" />
            </div>
            <div className={`py-4 px-cap-4 rounded-card border transition-colors ${CARD[seg.type]}`}>
              {seg.type === 'bus' && seg.line ? <BusStep seg={seg as TripSegment & { line: BusLine }} onSelectStop={onSelectStop} onSelectLine={onSelectLine} /> : <PlainStep seg={seg} />}
            </div>
          </div>
        );
      })}
    </div>
  );
}
