import { History, LocateFixed, MapPin, X } from 'lucide-react';
import { useRef, type ReactNode } from 'react';
import { useT } from '../../i18n';
import { MAX_QUERY_LENGTH, normalizeText } from '../../utils/searchUtils';
import { asPoint, NOTHING_USED, rankLandmarks, rankPlaces, rankStops, usedEnds, usedFirst, usedName, usedStop, type Used } from '../../utils/places';
import { PoleCode } from '../ui/PoleCode';
import { asTyped, walkRows } from '../ui/controls';

/** One row of the origin/destination autocomplete: a real stop, a named place, or a street. */
export interface Suggestion {
  id: string;
  name: string;
  code?: string;
  type: 'stop' | 'landmark' | 'place';
  score: number;
  /** A door: the number asked for, when the street has none and this is the nearest on its side. */
  instead?: string;
  /** Saved, opened lately, or an end of a trip planned lately (usedFirst). */
  used?: boolean;
}

/**
 * The best eight stops, places and streets for what was typed, each name once: a row is picked by
 * its name, so a place and a street of one name were two rows of one answer. Two stops are told apart by their code.
 * What the reader used before goes first, and an end of a recent trip that answers the query is
 * offered even where the search would not find it, a door asked for without its number.
 */
export function suggestionsFor(query: string, used: Used = NOTHING_USED): Suggestion[] {
  const q = query.trim();
  if (!q || q === 'my_location' || asPoint(q)) return [];
  const offered = new Set<string>();
  const rows = [
    ...rankStops(q).map(({ stop, score }): Suggestion => ({ id: stop.id, name: stop.name, code: stop.code, type: 'stop', score, used: usedStop(used, stop) })),
    ...rankLandmarks(q).map(({ landmark, score }, idx): Suggestion => ({ id: `lm-${idx}`, name: landmark.name, type: 'landmark', score, used: usedName(used, landmark.name) })),
    ...rankPlaces(q).map(({ place, score }, idx): Suggestion => ({ id: `pl-${idx}`, name: place.name, type: 'place', score, instead: place.instead, used: usedName(used, place.name) })),
    ...usedEnds(used, q).map((name, idx): Suggestion => ({ id: `used-${idx}`, name, type: 'place', score: 0, used: true })),
  ]
    .sort((a, b) => b.score - a.score)
    .filter(({ name, type }) => {
      const key = normalizeText(name);
      const again = offered.has(key);
      offered.add(key);
      return type === 'stop' || !again;
    });
  return usedFirst(rows, (row) => !!row.used, (row) => row.name, q).slice(0, 8);
}

interface PlaceFieldProps {
  id: string;
  role: 'origin' | 'dest';
  value: string;
  /** What the field shows while `value` is the GPS token. */
  display?: string;
  placeholder: string;
  label: string;
  suggestions: Suggestion[];
  open: boolean;
  onChange: (value: string) => void;
  onFocus: () => void;
  onPick: (name: string) => void;
  /** The focus went somewhere outside this field and its rows. */
  onLeave: () => void;
  /** The keyboard's own key: on to the destination from the origin, and the trip asked from the destination. */
  onEnter: () => void;
  /** The origin's GPS button, or the destination's clear button. */
  trailing: { kind: 'gps'; locating: boolean; onClick: () => void } | { kind: 'clear'; onClick: () => void } | null;
  /** The rows rise from the field, the best next to it: a field at the foot of the screen, the keyboard under it. */
  above?: boolean;
  /** A control in the row, between what is typed and the trailing button: the planner's time, beside where from. */
  aside?: ReactNode;
}

/**
 * Where from or where to: a field with the dot or the ring that says which, the trailing
 * control that fills or empties it, and the rows that open under it. The label is for a
 * screen reader; the placeholder already carries "street, place or stop".
 */
export function PlaceField({ id, role, value, display, placeholder, label, suggestions, open, onChange, onFocus, onPick, onLeave, onEnter, trailing, above = false, aside }: PlaceFieldProps) {
  const t = useT();
  const first = role === 'origin';
  /** The focus has just come in: the tap that brought it would put the caret down and undo the selection. */
  const arriving = useRef(false);
  const rowsRef = useRef<HTMLDivElement>(null);
  return (
    // The rows go when the Tab key takes the focus past them: left open, they lay over the
    // time and the calculate button, and the focus went on behind them (WCAG 2.4.11). Only a
    // focus that went somewhere: a tap on a row in Safari takes it nowhere, and the row stays.
    <div
      className={aside ? 'relative flex items-center pr-12' : 'relative'}
      onBlur={(event) => {
        if (event.relatedTarget instanceof Node && !event.currentTarget.contains(event.relatedTarget)) onLeave();
      }}
    >
      <label htmlFor={id} className="sr-only">
        {label}
      </label>
      <span className="pointer-events-none absolute left-5 top-0 flex h-12 items-center text-ink-2" aria-hidden="true">
        <span className={`h-2 w-2 rounded-pill ${first ? 'bg-ink-2' : 'border-strong border-ink-2'}`} />
      </span>
      <input
        id={id}
        maxLength={MAX_QUERY_LENGTH}
        type="text"
        value={display ?? value}
        onChange={(e) => onChange(e.target.value)}
        // Coming in, the place is selected, so what is typed replaces it: a field holding a
        // place -- the planner opens on one, and a pick fills one -- took a backspace per letter
        // first, 46 for the two it opens with. A second tap puts the caret down to edit.
        onFocus={(e) => {
          onFocus();
          arriving.current = true;
          e.currentTarget.select();
        }}
        onClick={(e) => {
          if (arriving.current) e.currentTarget.select();
          arriving.current = false;
        }}
        {...asTyped}
        enterKeyHint={first ? 'next' : 'go'}
        onKeyDown={(e) => {
          if (e.key !== 'Enter') return walkRows(e, e.currentTarget, rowsRef.current);
          e.preventDefault();
          onEnter();
        }}
        placeholder={placeholder}
        className={`anim-fade h-12 bg-transparent pl-11 ${aside ? 'min-w-0 flex-1 pr-2' : 'w-full pr-12'} text-body font-semibold text-ink placeholder:text-ink-3 focus:outline-hidden focus:ring-strong focus:ring-accent ${first ? 'focus:rounded-t-card' : 'focus:rounded-b-card'}`}
      />
      {aside}
      {trailing?.kind === 'gps' && (
        <button
          onClick={trailing.onClick}
          aria-label={trailing.locating ? t.planner.locating : t.planner.useMyLocation}
          title={trailing.locating ? t.planner.locating : t.planner.useMyLocation}
          className="absolute right-0 top-0 flex h-12 w-12 items-center justify-center text-accent"
        >
          <LocateFixed className={`h-4.5 w-4.5 ${trailing.locating ? 'animate-waiting' : ''}`} />
        </button>
      )}
      {trailing?.kind === 'clear' && (
        <button onClick={trailing.onClick} aria-label={t.search.clear} className="absolute right-0 top-0 flex h-12 w-12 items-center justify-center text-ink-3">
          <X className="h-4.5 w-4.5" aria-hidden="true" />
        </button>
      )}
      {open && suggestions.length > 0 && (
        <div
          ref={rowsRef}
          onKeyDown={(e) => walkRows(e, document.getElementById(id), rowsRef.current)}
          // Same order in the page either way, so ↓ from the field meets the best row first (column-reverse, as the app's search).
          className={`anim-drop absolute left-0 right-0 bg-bg border border-edge rounded-control shadow-float z-dropdown divide-y divide-line max-h-suggestions-max overflow-y-auto ${above ? 'bottom-full mb-1 flex flex-col-reverse divide-y-reverse' : 'top-full mt-1'}`}
        >
          {suggestions.map((sug) => (
            <button key={sug.id} type="button" onClick={() => onPick(sug.name)} className="w-full min-h-tap p-2.5 text-label hover:bg-surface cursor-pointer flex items-center justify-between gap-2 transition-colors text-left">
              {/* The name whole, on two lines when it needs them: cut, two poles of one street were
                  the same row at 320 px and every row an ellipsis at 200 %. And 44 px at least, like
                  every row a thumb picks from: at 36 they were the smallest thing a trip is asked with. */}
              <div className="flex min-w-0 items-center gap-2">
                {/* The clock of «Vistas hai pouco» where the reader has been before, in the field's own colour. */}
                {sug.used ? (
                  <History className={`w-3.5 h-3.5 shrink-0 ${first ? 'text-accent' : 'text-warn-ink'}`} aria-hidden="true" />
                ) : (
                  <MapPin className={`w-3.5 h-3.5 shrink-0 ${first ? 'text-accent' : 'text-warn-ink'}`} />
                )}
                <span className="min-w-0 break-words font-bold text-ink">
                  {sug.name}
                  {sug.used && <span className="sr-only">. {t.search.used}</span>}
                  {sug.instead && <span className="block font-normal text-ink-3">{t.search.notThisDoor(sug.instead)}</span>}
                </span>
              </div>
              <PoleCode code={sug.code} />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
