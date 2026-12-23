import { useMemo, useState } from 'react';
import { Bus, ChevronRight, Hospital, Route } from 'lucide-react';
import { useLang, useT } from '../i18n';
import { lineLink } from '../hooks/useTabRoute';
import type { BusLine, BusStop, DayKind } from '../types';
import { atStop, type NoticeChanges } from '../utils/noticeChanges';
import { HULA_STOP, hospitalTimes } from '../utils/networkFacts';
import { formatMinutes } from '../utils/schedule';
import { LineBadge } from './ui/LineBadge';
import { NoticeHere } from './ui/NoticeHere';
import { Approx } from './ui/Provenance';
import { SectionTitle } from './ui/SectionTitle';
import { Notice, Segmented } from './ui/controls';

interface HospitalViewProps {
  now: Date;
  /** The kind of day today is: the one the timetable opens on. */
  today: DayKind;
  changes: NoticeChanges | null;
  onOpenLine: (line: BusLine) => void;
  onSelectStop: (stop: BusStop) => void;
  /** The hospital as Ruta's destination. */
  onPlan: () => void;
}

/**
 * How to get to the HULA by bus, and back: a page of its own among the lines' (/es/lineas/hula/),
 * because that is what people search. Every line's times at the main entrance, on the kind of day
 * asked about.
 */
export function HospitalView({ now, today, changes, onOpenLine, onSelectStop, onPlan }: HospitalViewProps) {
  const t = useT();
  const lang = useLang();
  const [way, setWay] = useState<'to' | 'from'>('to');
  const [pickedDay, setPickedDay] = useState<DayKind | null>(null);
  const day = pickedDay ?? today;
  const rows = useMemo(() => hospitalTimes(way, day), [way, day]);
  const notice = atStop(changes, HULA_STOP, now);

  return (
    <>
      <div className="card space-y-4 py-6 px-cap-6">
        <div>
          <h2 className="flex items-center gap-2 text-emph font-bold text-ink">
            <Hospital className="h-5 w-5 shrink-0 text-accent" aria-hidden="true" />
            {t.hospital.title}
          </h2>
          <p className="mt-1 text-body text-ink-2">{t.hospital.intro(new Set(rows.map((row) => row.line.id)).size)}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={onPlan} className="btn btn-primary">
            <Route className="h-4 w-4" aria-hidden="true" />
            <span>{t.hospital.plan}</span>
          </button>
          <button type="button" onClick={() => onSelectStop(HULA_STOP)} className="btn border border-edge">
            <Bus className="h-4 w-4" aria-hidden="true" />
            <span>{t.hospital.board}</span>
          </button>
        </div>
        {notice.speaks && (
          <Notice warn>
            <NoticeHere here={notice} />
          </Notice>
        )}
      </div>

      <div className="card space-y-4 py-6 px-cap-6">
        <div>
          <SectionTitle icon={Bus} small as="h3" subtitle={way === 'to' ? t.hospital.toHint : t.hospital.fromHint}>
            {t.hospital.times}
          </SectionTitle>
        </div>
        <Segmented
          label={t.hospital.way}
          options={[
            { id: 'to', label: t.hospital.to },
            { id: 'from', label: t.hospital.from },
          ]}
          value={way}
          onChange={setWay}
        />
        <Segmented
          dense
          label={t.lines.dayKindsLabel}
          options={(['laborable', 'sabado', 'domingo'] as const).map((kind) => ({ id: kind, label: t.lines.dayKinds[kind] }))}
          value={day}
          onChange={(kind) => setPickedDay(kind === today ? null : kind)}
        />
        <ul className="divide-y divide-line">
          {rows.map(({ line, direction, times }) => (
            <li key={`${line.id} ${direction.id}`} className="py-2 first:pt-0 last:pb-0">
              <a {...lineLink(line.id, () => onOpenLine(line), lang)} className="flex min-h-tap items-center gap-2.5">
                <LineBadge number={line.number} color={line.color} size="md" className="shadow-hair" />
                <span className="min-w-0 flex-1 break-words text-body font-bold text-ink">
                  {direction.origin} &rarr; {direction.destination}
                </span>
                <ChevronRight className="h-5 w-5 shrink-0 text-ink-3" aria-hidden="true" />
              </a>
              {times.length ? (
                <ol className="tnum mt-1 flex flex-wrap gap-x-3 gap-y-1 font-mono text-body text-ink">
                  {times.map(({ at, published }) => (
                    <li key={at}>
                      <Approx on={!published} />
                      {formatMinutes(at)}
                      {!published && <span className="sr-only">, {t.lines.estimatedSr}</span>}
                    </li>
                  ))}
                </ol>
              ) : (
                <p className="text-label text-ink-2">{t.lines.noRunsOnDay}</p>
              )}
            </li>
          ))}
        </ul>
        {rows.some(({ times }) => times.some(({ published }) => !published)) && <p className="text-note text-ink-3">{t.lines.derivedAtYourStop}</p>}
      </div>
    </>
  );
}
