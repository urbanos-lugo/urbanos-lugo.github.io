import type { ReactNode } from 'react';
import { AlertTriangle, HelpCircle, Newspaper, RefreshCw, CheckCircle2, Clock } from 'lucide-react';
import { LOCALE, useLang, useT } from '../i18n';
import { BusStop, ServiceAlert } from '../types';
import { stopById } from '../data/transitData';
import { atStop, forecastEnd, type NoticeChanges } from '../utils/noticeChanges';
import { serviceSpan } from '../utils/networkFacts';
import { NoticeHere } from './ui/NoticeHere';
import { Notice } from './ui/controls';
import { NOTICE_LANG } from '../utils/operatorNotices';
import type { ServiceAlerts } from '../hooks/useServiceAlerts';
import { NOTICE_META, NOTICES_REVIEWED_ON } from '../data/structuralNotices';
import { NotAffiliated } from './ui/Provenance';
import { SectionLabel } from './ui/SectionLabel';
import { SectionTitle } from './ui/SectionTitle';

interface AlertsViewProps {
  /** Fetched once in App, so this screen and the navigation badge cannot disagree. */
  alerts: ServiceAlerts;
  /** What those notices change, read out of their words, and the stops the reader saved: the ones it changes something at go first. */
  changes?: NoticeChanges | null;
  favoriteStopIds?: string[];
  onSelectStop?: (stop: BusStop) => void;
}

/** The notices, two abreast on a tablet and one under another in each of a computer's two columns: in thirds, the one or two there are left the rest of the row blank. */
const NOTICE_GRID = 'grid grid-cols-1 md:max-lg:grid-cols-2 gap-4';

/** An instant from the feed (ISO, because one scrape serves every language), or the raw value rather than "Invalid Date". */
function formatInstant(value: string | undefined, locale: string): string {
  if (!value) return '—';
  const at = new Date(value);
  if (Number.isNaN(at.getTime())) return value;
  return value.length === 10 ? at.toLocaleDateString(locale, { timeZone: 'UTC' }) : at.toLocaleString(locale);
}


/**
 * The lines a notice names, every one, or "all" from ten up. Past three the rest folded into a
 * "+N" whose names were only in a hover tooltip, which no keyboard and no finger can open, and
 * which a screen reader may never read out.
 */
function LinesAffected({ lines }: { lines: string[] }) {
  const t = useT();
  const chip = 'text-label font-black bg-bg px-1.5 py-0.5 rounded-tag shadow-hair text-ink border border-edge';
  if (lines.length >= 10 || lines.includes('Todas')) return <span className={`${chip} font-bold px-2 whitespace-nowrap`}>{t.fares.allLines}</span>;
  return (
    <>
      {lines.map((l) => (
        <span key={l} className={chip}>
          {l}
        </span>
      ))}
    </>
  );
}

/**
 * A notice's words: the title, the description where it says more, what the caller adds, and
 * the way to the whole. A quoted notice keeps the language it was written in (NOTICE_LANG);
 * the ones this app wrote are the reader's.
 */
function NoticeBody({ title, description, link, lang, children }: { title: string; description: string; link?: string; lang?: string; children?: ReactNode }) {
  const t = useT();
  return (
    <>
      <h3 lang={lang} className="mt-1 break-words font-bold text-ink text-body">
        {title}
      </h3>
      {/* The operator posts a notice as one line, so the title and the description are the same words. */}
      {description !== title && (
        <p lang={lang} className="text-note text-ink-2 mt-1.5">
          {description}
        </p>
      )}
      {children}
      {link && (
        <a href={link} target="_blank" rel="noopener noreferrer" className="link mt-1">
          {t.fares.readInFull}
        </a>
      )}
    </>
  );
}

/** One notice: who said it (an operator notice is not a council press release), when, which lines, and the words. */
function AlertCard({ alert, when, source }: { alert: ServiceAlert; when: string; source?: string }) {
  const t = useT();
  const warning = alert.severity === 'warning';
  /** A notice with a source was read off somebody else's site, in their words. */
  const quoted = source ? NOTICE_LANG : undefined;
  const locale = LOCALE[useLang()];
  const expected = forecastEnd(alert);
  return (
    <div className={`py-5 px-cap-5 rounded-card border transition-colors ${warning ? 'bg-warn/quiet border-warn' : 'bg-surface/quiet border-edge'}`}>
      {source && <span className="caps-label text-ink-3">{source}</span>}
      <div className="mb-2 mt-1 flex flex-wrap items-center justify-between gap-2">
        <span className={`tag uppercase tracking-caps ${warning ? 'bg-warn text-warn-ink' : 'bg-surface text-accent'}`}>{when}</span>
        {/* Under the date when both do not fit, rather than a third of the row: "Todas as liñas"
            ran 26 px off the screen at 200% text. */}
        <div className="ml-auto flex flex-wrap items-center gap-1 justify-end">
          <LinesAffected lines={alert.linesAffected || []} />
        </div>
      </div>
      <NoticeBody title={alert.title} description={alert.description} link={alert.link} lang={quoted}>
        {expected && expected <= new Date() && <p className="mt-1.5 text-note font-semibold text-warn-ink">{t.fares.forecastOver(expected.toLocaleDateString(locale))}</p>}
        {/* A notice the operator wrote out line by line, read off its home page: each part in its words, its heading naming the line. */}
        {alert.sections?.map((section, i) => (
          <div key={i} lang={quoted} className="rule-above mt-3">
            <h4 className="break-words text-label font-semibold text-ink">{section.heading}</h4>
            {section.paragraphs.map((paragraph, j) => (
              <p key={j} className="mt-1 text-note text-ink-2">
                {paragraph}
              </p>
            ))}
          </div>
        ))}
      </NoticeBody>
    </div>
  );
}

export function AlertsView({ alerts, changes = null, favoriteStopIds = [], onSelectStop }: AlertsViewProps) {
  const t = useT();
  const locale = LOCALE[useLang()];
  const { data, snapshotAt, stale, isSyncing, asked, cooldown, refresh } = alerts;

  // The operator is talking about its own buses; the council is publishing news about the city.
  const published = data?.alerts || [];
  const liveAlerts = published.filter((a) => a.source !== 'concello');
  const councilNews = published.filter((a) => a.source === 'concello');
  /** "Could not read the page" is not the same claim as "nothing is wrong". */
  const unreachable = data?.status === 'unreachable';
  const hour = new Date().getHours();
  // From the timetable, not typed in: a typed "from 07:00" outlived a 06:50 first bus.
  const nightSpan = hour >= 22 || hour < 6 ? serviceSpan() : null;
  const monthsSinceReview = Math.floor((Date.now() - new Date(NOTICES_REVIEWED_ON).getTime()) / (1000 * 60 * 60 * 24 * 30.4));
  const structuralNotices: ServiceAlert[] = NOTICE_META.map((meta, i) => ({ ...meta, ...t.faresContent.notices[i], date: NOTICES_REVIEWED_ON, active: true }));
  // A notice names its stops among dozens; which of them are the reader's was theirs to work out.
  // Only what was read out of it: a saved stop not listed here is not one the notice spares.
  const now = new Date();
  const yourStops = favoriteStopIds
    .map(stopById)
    .filter((s): s is BusStop => !!s)
    .map((stop) => ({ stop, here: atStop(changes, stop, now) }))
    .filter(({ here }) => here.speaks);
  const [statusTitle, statusDesc] = !data
    ? [t.fares.refreshing, '']
    : unreachable
      ? [t.fares.unknownStatusTitle, t.fares.unknownStatusDesc]
      : stale
        ? [t.fares.staleStatusTitle, t.fares.staleStatusDesc]
        : [t.fares.normalStatusTitle, t.fares.normalStatusDesc];
  /** Read, and lately enough to speak for now: the only state the tick goes on. */
  const verified = !!data && !unreachable && !stale;

  return (
    <div className="page page-gutter py-6 space-y-8">
      {nightSpan && (
        <div className="p-4 rounded-card bg-surface border border-edge shadow-raised flex items-start gap-3">
          <Clock className="w-5 h-5 text-ink-2 shrink-0 mt-0.5" />
          <div className="text-label">
            <div className="text-body font-semibold">{t.fares.nightWindowTitle}</div>
            <p className="mt-1 text-ink-2 leading-prose">{t.fares.nightWindowBody(nightSpan.first, nightSpan.last)}</p>
          </div>
        </div>
      )}

      <div className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <SectionTitle icon={AlertTriangle} tone="warn" subtitle={t.fares.alertsSubtitle}>
              {t.fares.alertsTitle}
            </SectionTitle>
            <NotAffiliated />
          </div>
          <button
            id="sync-alerts-btn"
            onClick={() => refresh(true)}
            disabled={isSyncing || cooldown > 0}
            // In the cooldown the button is disabled but its countdown must stay legible: full strength, in ink-3.
            className={`btn shrink-0 self-start sm:self-auto ${cooldown > 0 ? 'btn-secondary text-ink-3 disabled:opacity-100' : 'btn-primary'}`}
          >
            {isSyncing ? <RefreshCw className="w-3.5 h-3.5 animate-syncing" /> : cooldown > 0 ? <Clock className="w-3.5 h-3.5 text-ink-2" /> : <RefreshCw className="w-3.5 h-3.5" />}
            <span>{isSyncing ? t.fares.refreshing : cooldown > 0 ? t.fares.cooldownText(cooldown) : t.fares.refreshBtn}</span>
          </button>
          {/* The check, for the ear: that it is under way, and what it found. It changed only the
              button's words and the cards below, which a screen reader is not told about (4.1.3).
              A copy that came back instead of an answer is said as what it is, and what the app
              asks by itself every half hour is not said. */}
          <span role="status" className="sr-only">
            {data && !asked ? '' : isSyncing ? t.fares.refreshing : asked ? (snapshotAt || unreachable ? t.fares.unknownStatusTitle : t.fares.checked(liveAlerts.length)) : ''}
          </span>
        </div>

        {/* Where these came from when it was not from asking just now: the static build reads the last snapshot, and a stale incident read as current is the worse mistake. */}
        {liveAlerts.length > 0 && (snapshotAt || unreachable) && (
          <p className={`rounded-card border px-4 py-3 text-note ${stale ? 'border-warn bg-warn/quiet text-warn-ink' : 'border-edge bg-surface text-ink-2'}`}>
            {unreachable && !snapshotAt ? t.fares.unknownStatusDesc : t.fares.snapshotNotice(formatInstant(snapshotAt ?? undefined, locale))}
          </p>
        )}

        {yourStops.length > 0 && (
          <Notice warn>
            <p className="font-semibold">{t.fares.yourStopsTitle}</p>
            <ul>
              {yourStops.map(({ stop, here }) => (
                <li key={stop.id} className="mt-2">
                  <button onClick={() => onSelectStop?.(stop)} className="link break-words text-left text-warn-ink">
                    {stop.name}
                  </button>
                  <span className="block">
                    <NoticeHere here={here} />
                  </span>
                </li>
              ))}
            </ul>
          </Notice>
        )}

        {/* On a computer the operator's notices and the standing ones side by side. */}
        <div className="space-y-4 lg:grid lg:grid-cols-2 lg:items-start lg:gap-6 lg:space-y-0">
        {liveAlerts.length > 0 ? (
          <div className={NOTICE_GRID}>
            {/* The operator's bell dates nothing, so its `date` is the moment this app read the page, and says so. */}
            {liveAlerts.map((alert) => (
              <AlertCard key={alert.id} alert={alert} when={t.fares.seenAt(formatInstant(alert.date, locale))} source={t.fares.sourceOperator} />
            ))}
          </div>
        ) : (
          <div className="py-5 px-cap-5 rounded-card bg-surface border border-edge flex flex-col sm:max-lg:flex-row sm:max-lg:items-center justify-between gap-4">
            {/* The words under the tick when both do not fit, rather than "comprobació-n". */}
            <div className="flex min-w-0 flex-wrap items-start gap-3.5">
              {/* A green tick is a claim, and it stood over a screen still waiting for its first answer and over a copy days old. */}
              <div className={`shrink-0 rounded-control p-2 mt-0.5 ${verified ? 'bg-official text-on-official' : 'bg-surface text-ink-2 border border-edge'}`}>
                {verified ? <CheckCircle2 className="w-5 h-5" /> : <HelpCircle className="w-5 h-5" />}
              </div>
              <div className="min-w-floor-status flex-1">
                <h3 className={`break-words text-body font-bold ${verified ? 'text-official' : 'text-ink'}`}>{statusTitle}</h3>
                {statusDesc && <p className="text-note text-ink-2 mt-0.5">{statusDesc}</p>}
                <div className="mt-2 flex flex-wrap items-center gap-3 text-label text-official font-medium">
                  <span>
                    {t.fares.lastCheck} <b>{formatInstant(snapshotAt ?? data?.lastSyncTime, locale)}</b>
                    {snapshotAt && <span className="ml-1 text-official">({t.fares.savedCopy})</span>}
                  </span>
                  <span>&bull;</span>
                  <span>
                    {t.fares.source}{' '}
                    {/* One line of text is a 70x16 box; padding pulled back by its own margin gives the thumb 44 px without moving the line. */}
                    <a href="https://buslugo.com" target="_blank" rel="noopener noreferrer" className="link-text inline-block py-3.5 -my-3.5">
                      buslugo.com
                    </a>
                  </span>
                </div>
              </div>
            </div>
            <a href="https://buslugo.com" target="_blank" rel="noopener noreferrer" className="btn btn-outbound shrink-0">
              {t.fares.checkOnBuslugo} &rarr;
            </a>
          </div>
        )}

        <div className="max-lg:pt-2">
          <SectionLabel as="h3">{t.fares.structuralTitle}</SectionLabel>
          <p className="mt-1 text-note text-ink-3">{t.fares.structuralSource}</p>
          {/* They are reviewed monthly; two months means a review was missed, and the reader is told. */}
          {monthsSinceReview >= 2 && <p className="mt-1 text-note font-semibold text-warn-ink">{t.fares.structuralStale(monthsSinceReview)}</p>}
          <div className="mb-3" />
          <div className={NOTICE_GRID}>
            {structuralNotices.map((alert) => (
              <AlertCard key={alert.id} alert={alert} when={t.fares.reviewedOn(new Date(alert.date).toLocaleDateString(locale))} />
            ))}
          </div>
        </div>
        </div>
      </div>

      {/* News from the council: a newspaper column, not a service notice, so below the incidents and without a badge. */}
      {councilNews.length > 0 && (
        <div className="space-y-4">
          <div>
            <SectionTitle icon={Newspaper} tone="quiet" subtitle={t.fares.newsSubtitle}>
              {t.fares.newsTitle}
            </SectionTitle>
          </div>
          <ul className="divide-y divide-line rounded-card border border-edge bg-surface/quiet">
            {councilNews.map((item) => (
              <li key={item.id} className="p-4 sm:p-5">
                {/* The day: the council's list gives no hour. */}
                <span className="caps-label text-ink-3">{formatInstant(item.date.slice(0, 10), locale)}</span>
                <NoticeBody title={item.title} description={item.description} link={item.link} lang={NOTICE_LANG} />
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
