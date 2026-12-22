import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Star, MapPin, Trash2, ArrowRight, Route, Clock, MonitorSmartphone, Share2, Check, type LucideIcon } from 'lucide-react';
import { useLang, useT } from '../i18n';
import { daysLabel, frequencyLabel } from '../utils/serviceLabels';
import { savedLink, type Saved } from '../utils/links';
import { useShareLink } from '../hooks/useShareLink';
import { BusStop, BusLine } from '../types';
import { BUS_STOPS, BUS_LINES, linesByNumber, poleCode } from '../data/transitData';
import { LineBadge } from './ui/LineBadge';
import { CloseButton, Disclosure, Notice, Segmented } from './ui/controls';
import { DialogTitle } from './ui/DialogTitle';
import { Drawer } from './ui/Drawer';
import { EmptyState } from './ui/EmptyState';

interface FavoritesDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  favoriteStopIds: string[];
  favoriteLineIds: string[];
  onSelectStop: (stop: BusStop) => void;
  onSelectLine: (line: BusLine) => void;
  /** Saves or unsaves: the bin, and "Desfacer" after it. */
  onToggleFavoriteStop: (stopId: string) => void;
  onToggleFavoriteLine: (lineId: string) => void;
  /** What a link or a code from another phone carries that is not saved here yet, offered until added or turned down. */
  incoming: Saved | null;
  onAddIncoming: () => void;
  onSkipIncoming: () => void;
}

/**
 * A link as a QR code, black on white in either theme. The encoder is a chunk of its own,
 * fetched when this is drawn, so the first screen does not carry it. A link too long for one
 * code says so, and the link alone does the job.
 */
function LinkQr({ link }: { link: string }) {
  const t = useT();
  const [qr, setQr] = useState<{ size: number; path: string } | 'too-long' | null>(null);
  useEffect(() => {
    let live = true;
    import('uqr').then(
      ({ encode }) => {
        if (!live) return;
        try {
          // Four modules of white all round: the quiet zone the standard asks for.
          const { size, data } = encode(link, { border: 4 });
          let path = '';
          data.forEach((row, y) => row.forEach((dark, x) => (path += dark ? `M${x} ${y}h1v1h-1z` : '')));
          setQr({ size, path });
        } catch {
          setQr('too-long');
        }
      },
      // Not loaded (offline before it was ever cached): the link still goes.
      () => undefined,
    );
    return () => {
      live = false;
    };
  }, [link]);
  if (qr === 'too-long') return <p className="text-note text-ink-3">{t.favourites.moveTooMany}</p>;
  if (!qr) return null;
  return (
    <svg viewBox={`0 0 ${qr.size} ${qr.size}`} role="img" aria-label={t.favourites.moveQr} shapeRendering="crispEdges" className="mx-auto block w-56 max-w-full rounded-control bg-qr-ground text-qr-ink">
      <path d={qr.path} fill="currentColor" />
    </svg>
  );
}

/** The saved stops and lines as a code and a link for another phone (links.ts savedLink). */
export function MoveToPhone({ stops, lines }: Saved) {
  const t = useT();
  const share = useShareLink();
  const link = savedLink(new URL(import.meta.env.BASE_URL, window.location.origin).href, { stops, lines });
  return (
    <Disclosure
      summary={
        <>
          <MonitorSmartphone className="h-4 w-4 shrink-0" aria-hidden="true" />
          {t.favourites.moveTitle}
        </>
      }
      className="mt-5"
    >
      <div className="flex flex-col gap-3 px-3 pb-3">
        <p className="text-note text-ink-2">{t.favourites.moveHint}</p>
        <LinkQr link={link} />
        <button onClick={() => share.share(link, t.favourites.moveTitle)} className="btn btn-secondary">
          {share.copied ? <Check className="h-4 w-4" aria-hidden="true" /> : <Share2 className="h-4 w-4" aria-hidden="true" />}
          {share.copied ? t.arrivals.copied : share.viaSheet ? t.arrivals.shareSheet : t.arrivals.share}
        </button>
        {share.failedUrl && (
          <Notice>
            {t.arrivals.copyFailed} <span className="tnum block break-all pt-1 text-ink select-all">{share.failedUrl}</span>
          </Notice>
        )}
      </div>
    </Disclosure>
  );
}

/**
 * A saved thing: the body opens it, the bin removes it, the arrow opens it too. Removed, the row
 * stays while the drawer is open and the bin is "Desfacer": the row went at once, with the
 * button that held the focus and nothing said (2.4.3, 4.1.3). The same button, so the focus stays.
 */
function SavedRow({ onOpen, onToggle, removed, removeLabel, children }: { onOpen: () => void; onToggle: () => void; removed: boolean; removeLabel: string; children: ReactNode }) {
  const t = useT();
  return (
    // The buttons go under the text when both do not fit: beside it at 200% text the stop's
    // zone spilled 54 px out of the row.
    <div className="py-3.5 px-cap-3.5 rounded-control border border-edge hover:border-accent hover:bg-surface/wash transition-colors flex flex-wrap items-center justify-between gap-3 group bg-bg shadow-hair">
      <button type="button" onClick={onOpen} className="min-w-floor-row flex-1 cursor-pointer text-left">
        {children}
      </button>
      <div className="ml-auto flex shrink-0 items-center">
        {/* 44 px like every other control: at 28 it sat a finger's width from the arrow. */}
        <button
          onClick={onToggle}
          aria-label={removed ? undefined : removeLabel}
          title={removed ? undefined : removeLabel}
          className={removed ? 'link min-w-tap justify-center px-2' : 'flex h-tap w-tap items-center justify-center text-ink-3 hover:text-warn-ink rounded-control hover:bg-warn transition-colors'}
        >
          {removed ? t.planner.undoClear : <Trash2 className="w-4 h-4" aria-hidden="true" />}
        </button>
        {/* The row's own button already opens it: this one is for the eye, not a second stop for a screen reader. */}
        <button onClick={onOpen} tabIndex={-1} aria-hidden="true" className="p-1.5 text-accent hover:text-accent">
          <ArrowRight className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}

const Empty = ({ icon, title, hint }: { icon: LucideIcon; title: string; hint: string }) => (
  <EmptyState icon={icon}>
    <h3 className="text-body font-bold text-ink-2">{title}</h3>
    <p className="text-label text-ink-3 mt-1">{hint}</p>
  </EmptyState>
);

export function FavoritesDrawer({ isOpen, onClose, favoriteStopIds, favoriteLineIds, onSelectStop, onSelectLine, onToggleFavoriteStop, onToggleFavoriteLine, incoming, onAddIncoming, onSkipIncoming }: FavoritesDrawerProps) {
  const t = useT();
  const lang = useLang();
  const [tab, setTab] = useState<'stops' | 'lines'>('stops');
  /** What was removed since the drawer opened, as "s:<id>" and "l:<id>": those rows stay, to be undone. */
  const [removed, setRemoved] = useState<string[]>([]);
  const [added, setAdded] = useState(false);
  /** Where the focus goes when the offer it was on goes away: the list it was about. */
  const listRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (isOpen) return;
    setRemoved([]);
    setAdded(false);
  }, [isOpen]);
  if (!isOpen) return null;
  const answer = (act: () => void, wasAdded: boolean) => () => {
    listRef.current?.focus();
    setAdded(wasAdded);
    act();
  };

  const favoriteStops = BUS_STOPS.filter((s) => favoriteStopIds.includes(s.id) || removed.includes(`s:${s.id}`));
  const favoriteLines = BUS_LINES.filter((l) => favoriteLineIds.includes(l.id) || removed.includes(`l:${l.id}`));
  const open = (act: () => void) => () => {
    act();
    onClose();
  };
  const toggle = (key: string, act: () => void) => () => {
    setRemoved((was) => (was.includes(key) ? was.filter((k) => k !== key) : [...was, key]));
    act();
  };

  return (
    <Drawer open={isOpen} onClose={onClose} label={t.favourites.title} closeLabel={t.favourites.close}>
      <div className="@container py-5 px-cap-5 border-b border-edge bg-surface">
        <div className="flex items-center justify-between gap-3 mb-4">
          <DialogTitle icon={Star} tone="warn" title={t.favourites.title} subtitle={t.favourites.subtitle} compact />
          <CloseButton label={t.favourites.close} onClick={onClose} />
        </div>
        {/* The tabs' icons go with the star, for the same reason: the word before the picture. */}
        <Segmented
          value={tab}
          onChange={setTab}
          options={[
            {
              id: 'stops',
              label: (
                <span className="flex items-center justify-center gap-1.5">
                  <MapPin className="hidden w-3.5 h-3.5 shrink-0 text-accent @min-icons:block" />
                  {t.favourites.tabStops} ({favoriteStopIds.length})
                </span>
              ),
            },
            {
              id: 'lines',
              label: (
                <span className="flex items-center justify-center gap-1.5">
                  <Route className="hidden w-3.5 h-3.5 shrink-0 @min-icons:block" />
                  {t.favourites.tabLines} ({favoriteLineIds.length})
                </span>
              ),
            },
          ]}
        />
      </div>

      <span role="status" className="sr-only">
        {added ? t.favourites.incomingAdded : removed.length ? t.favourites.removed : ''}
      </span>
      <div ref={listRef} tabIndex={-1} className="flex-1 overflow-y-auto py-5 px-cap-5 space-y-2.5 outline-none">
        {incoming && (
          <section aria-labelledby="incoming-title" className="inset-panel flex flex-col gap-2.5 border-accent">
            <h3 id="incoming-title" className="flex items-center gap-2 text-body font-bold text-ink">
              <MonitorSmartphone className="h-4 w-4 shrink-0 text-accent" aria-hidden="true" />
              {t.favourites.incomingTitle}: {t.favourites.incomingCount(incoming.stops.length, incoming.lines.length)}
            </h3>
            {incoming.stops.length > 0 && <p className="text-label text-ink-2">{BUS_STOPS.filter((s) => incoming.stops.includes(s.id)).map((s) => s.name).join(' · ')}</p>}
            {incoming.lines.length > 0 && (
              <div className="flex flex-wrap gap-1">
                {BUS_LINES.filter((l) => incoming.lines.includes(l.id)).map((line) => (
                  <LineBadge key={line.id} number={line.number} color={line.color} size="inline" />
                ))}
              </div>
            )}
            <div className="flex flex-wrap gap-2">
              <button onClick={answer(onAddIncoming, true)} className="btn btn-primary">
                {t.favourites.incomingAdd}
              </button>
              <button onClick={answer(onSkipIncoming, false)} className="btn btn-secondary">
                {t.favourites.incomingSkip}
              </button>
            </div>
          </section>
        )}
        {tab === 'stops' &&
          (favoriteStops.length === 0 ? (
            <Empty icon={Star} title={t.favourites.noFavoriteStops} hint={t.favourites.noFavoriteStopsHint} />
          ) : (
            favoriteStops.map((stop) => (
              <SavedRow key={stop.id} onOpen={open(() => onSelectStop(stop))} onToggle={toggle(`s:${stop.id}`, () => onToggleFavoriteStop(stop.id))} removed={!favoriteStopIds.includes(stop.id)} removeLabel={t.favourites.remove}>
                <div className="flex items-center gap-2">
                  <MapPin className="w-4 h-4 text-accent shrink-0" />
                  <span className="min-w-0 break-words font-bold text-body text-ink group-hover:text-accent">{stop.name}</span>
                </div>
                <div className="text-label text-ink-3 mt-0.5 ml-6">
                  {poleCode(stop) && (
                    <>
                      {t.favourites.codeShort} <span className="tnum font-bold text-ink-2">{poleCode(stop)}</span> &bull;{' '}
                    </>
                  )}
                  {stop.zone}
                </div>
                <div className="flex gap-1 flex-wrap mt-2 ml-6">
                  {/* The number, once: they printed the line's id, and the 11 and its three
                      variants, "11-Igrexa de Bóveda" among them, are all an "11" on the bus. */}
                  {linesByNumber(stop.lines).map((line) => (
                    <LineBadge key={line.number} number={line.number} color={line.color} size="inline" />
                  ))}
                </div>
              </SavedRow>
            ))
          ))}

        {tab === 'lines' &&
          (favoriteLines.length === 0 ? (
            <Empty icon={Route} title={t.favourites.noFavoriteLines} hint={t.favourites.noFavoriteLinesHint} />
          ) : (
            favoriteLines.map((line) => (
              <SavedRow key={line.id} onOpen={open(() => onSelectLine(line))} onToggle={toggle(`l:${line.id}`, () => onToggleFavoriteLine(line.id))} removed={!favoriteLineIds.includes(line.id)} removeLabel={t.favourites.remove}>
                <div className="flex items-center gap-2.5">
                  <LineBadge number={line.number} color={line.color} size="row" />
                  <div className="min-w-0">
                    <span className="break-words font-bold text-body text-ink group-hover:text-accent">{line.name}</span>
                    <div className="text-label text-ink-3 mt-0.5 flex flex-wrap items-center gap-x-2">
                      <span className="flex items-center gap-1">
                        <Clock className="w-3 h-3 text-ink-3" />
                        {frequencyLabel(line, lang)}
                      </span>
                      <span>&bull;</span>
                      <span>{daysLabel(line, lang)}</span>
                    </div>
                  </div>
                </div>
              </SavedRow>
            ))
          ))}
        {(favoriteStopIds.length > 0 || favoriteLineIds.length > 0) && <MoveToPhone stops={favoriteStopIds} lines={favoriteLineIds} />}
      </div>
    </Drawer>
  );
}
