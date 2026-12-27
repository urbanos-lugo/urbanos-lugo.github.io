import { CreditCard, Info, Phone, Globe, HelpCircle, Smartphone } from 'lucide-react';
import { useMemo, type ReactNode } from 'react';
import { useLang, useT } from '../i18n';
import { BUS_LINES, FARE_CARDS } from '../data/transitData';
import type { BusLine } from '../types';
import { lineLink } from '../hooks/useTabRoute';
import { HULA } from '../routes';
import { faqLineLabel, linesForDestination, serviceSpan, sundayLines } from '../utils/networkFacts';
import { AboutProject } from './ui/AboutProject';
import { NotAffiliated } from './ui/Provenance';
import { SectionLabel } from './ui/SectionLabel';
import { SectionTitle } from './ui/SectionTitle';

/** Where somebody can check any of this: two independent sites that publish the same timetables. */
const PORTALS = [
  { href: 'https://buslugo.com', label: 'buslugo.com' },
  // Not urbanoslugo.com, the operator's own: it redirects off HTTPS, which browsers refuse to follow.
  { href: 'https://tpgalicia.github.io/urban/lugo', label: 'TP Galicia (GitHub)' },
];

const card = 'card py-5 px-cap-5';

const Bullets = ({ title, lines, hollow = false }: { title: string; lines: string[]; hollow?: boolean }) => (
  <div>
    <SectionLabel as="h3">{title}</SectionLabel>
    <ul className="mt-2 space-y-1.5 text-note text-ink">
      {lines.map((line) => (
        <li key={line} className="flex gap-2">
          <span className={`mt-1.75 h-1.5 w-1.5 shrink-0 rounded-pill ${hollow ? 'border border-ink-3' : 'bg-ink-3'}`} aria-hidden="true" />
          <span>{line}</span>
        </li>
      ))}
    </ul>
  </div>
);

/** How the service works: what it costs, what is asked of the people on board, and who to ask when something is wrong. */
export function FaresView({ onOpenLine, onOpenHospital, onOpenFeedback }: { onOpenLine?: (line: BusLine) => void; onOpenHospital?: () => void; onOpenFeedback?: () => void }) {
  const t = useT();
  const lang = useLang();
  // Only two of the eight card strings interpolate a number, so only those are functions.
  const copy = (value: string | ((minutes: number) => string), minutes = 0) => (typeof value === 'function' ? value(minutes) : value);
  const facts = useMemo(
    () => ({
      hula: linesForDestination('hula'),
      campus: linesForDestination('campus'),
      train: linesForDestination('train'),
      busStation: linesForDestination('busStation'),
      sunday: sundayLines(),
      span: serviceSpan(),
    }),
    [],
  );
  const renderLineLinks = (lines: BusLine[]) => (
    <div className="mt-1.5 flex flex-wrap gap-x-1 gap-y-0.5">
      {lines.map((line) => (
        <a key={line.id} {...lineLink(line.id, () => onOpenLine?.(line), lang)} className="link min-w-tap justify-center">
          {faqLineLabel(line)}
        </a>
      ))}
    </div>
  );

  return (
    <div className="page page-gutter py-6 space-y-8">
      <div className="space-y-4">
        <div>
          <SectionTitle icon={CreditCard} subtitle={t.fares.faresSubtitle}>
            {t.fares.faresTitle}
          </SectionTitle>
          {/* Right under the line that names the operator and calls the prices official. */}
          <NotAffiliated />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          {FARE_CARDS.map((fare) => {
            const words = t.fares.cards[fare.id];
            const minutes = 'minutes' in fare ? fare.minutes : 0;
            return (
              <div key={fare.id} className={`${card} flex flex-col justify-between`}>
                <div>
                  <span className="tag bg-surface text-accent uppercase tracking-caps">{words.badge}</span>
                  <h3 className="font-bold text-body text-ink mt-2.5">{words.title}</h3>
                  {/* No invented number when the operator publishes none. */}
                  <div className="text-title font-black text-ink mt-1 font-mono">{fare.price || <span className="text-body text-ink-3">{t.fares.priceNotPublished}</span>}</div>
                  <p className="text-label font-bold text-ink-2 mt-1">{copy(words.subtitle, minutes)}</p>
                  <p className="text-note text-ink-3 mt-2">{copy(words.details, minutes)}</p>
                </div>
                <a href={fare.sourceUrl} target="_blank" rel="noopener noreferrer" className="link mt-3 self-start">
                  {fare.source}
                </a>
              </div>
            );
          })}
        </div>
      </div>

      {/* Summarised rather than copied: their page is the one that counts and is linked. */}
      <div className={card}>
        <SectionTitle icon={Info} subtitle={t.rules.subtitle}>
          {t.rules.title}
        </SectionTitle>
        <div className="mt-4 grid grid-cols-1 gap-5 md:grid-cols-2">
          <Bullets title={t.rules.mustTitle} lines={t.rules.must} />
          <Bullets title={t.rules.mustNotTitle} lines={t.rules.mustNot} hollow />
        </div>
        <a href="https://buslugo.com/normativa/" target="_blank" rel="noopener noreferrer" className="link mt-4">
          {t.rules.sourceLink}
        </a>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className={`${card} space-y-3`}>
          <SectionTitle icon={HelpCircle} small>
            {t.fares.faqTitle}
          </SectionTitle>
          <div className="space-y-3">
            {t.faresContent.faqs.map((faq, i) => (
              <div key={i} className="inset-panel">
                <h3 className="text-label font-bold text-ink">{faq.q}</h3>
                <p className="text-label text-ink-2 mt-1">{faq.a}</p>
              </div>
            ))}
            <div className="inset-panel">
              <h3 className="text-label font-bold text-ink">{t.faresContent.networkFaqs.hula.q}</h3>
              <p className="text-label text-ink-2 mt-1">{t.faresContent.networkFaqs.hula.a(facts.hula.length)}</p>
              {renderLineLinks(facts.hula)}
              <a {...lineLink(HULA, () => onOpenHospital?.(), lang)} className="link">
                {t.hospital.title}
              </a>
            </div>
            <div className="inset-panel">
              <h3 className="text-label font-bold text-ink">{t.faresContent.networkFaqs.campus.q}</h3>
              <p className="text-label text-ink-2 mt-1">{t.faresContent.networkFaqs.campus.a(facts.campus.length)}</p>
              {renderLineLinks(facts.campus)}
            </div>
            <div className="inset-panel">
              <h3 className="text-label font-bold text-ink">{t.faresContent.networkFaqs.stations.q}</h3>
              <p className="text-label text-ink-2 mt-1">{t.faresContent.networkFaqs.stations.a('Pza. Conde Fontao (Estda. FFCC)', 'Rúa Dinán')}</p>
              <p className="text-note font-semibold text-ink-2 mt-2">{t.faresContent.networkFaqs.stations.trainLabel}</p>
              {renderLineLinks(facts.train)}
              <p className="text-note font-semibold text-ink-2 mt-2">{t.faresContent.networkFaqs.stations.busStationLabel}</p>
              {renderLineLinks(facts.busStation)}
            </div>
            <div className="inset-panel">
              <h3 className="text-label font-bold text-ink">{t.faresContent.networkFaqs.sundayAndNight.q}</h3>
              <p className="text-label text-ink-2 mt-1">
                {t.faresContent.networkFaqs.sundayAndNight.a(facts.sunday.length, BUS_LINES.length, facts.span.first, facts.span.last)}
              </p>
              {renderLineLinks(facts.sunday)}
            </div>
            <div className="inset-panel">
              <h3 className="text-label font-bold text-ink">{t.faresContent.networkFaqs.realtime.q}</h3>
              <p className="text-label text-ink-2 mt-1">{t.faresContent.networkFaqs.realtime.a}</p>
            </div>
          </div>
        </div>

        <div className="space-y-6">
          <div className={`${card} space-y-4`}>
            <SectionTitle icon={Info} small>
              {t.fares.contactTitle}
            </SectionTitle>
            <div className="space-y-3 text-label text-ink-2">
              <div className="inset-panel flex items-start gap-3">
                <Phone className="w-4 h-4 text-accent shrink-0 mt-0.5" />
                <div>
                  <div className="font-bold text-ink">{t.fares.phones}</div>
                  <div className="mt-0.5">Concello de Lugo, Tráfico e Transportes: 010 / 982 29 73 50</div>
                  <div>Monbus Urbanos: 982 29 29 00</div>
                </div>
              </div>
              <div className="inset-panel flex items-start gap-3">
                <Globe className="w-4 h-4 text-accent shrink-0 mt-0.5" />
                <div className="min-w-0">
                  <div className="font-bold text-ink">{t.fares.portals}</div>
                  <ul className="mt-1 space-y-0.5">
                    {PORTALS.map((portal) => (
                      <li key={portal.href}>
                        <a href={portal.href} target="_blank" rel="noopener noreferrer" className="link">
                          {portal.label}
                        </a>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            </div>
          </div>

          {/* Ours, under the operator's and the council's and apart from them: whoever writes here should not take this address for theirs. */}
          <div className={`${card} space-y-4`}>
            <SectionTitle icon={Smartphone} small>
              {t.fares.aboutTitle}
            </SectionTitle>
            <div className="flex flex-col gap-1 text-label text-ink-2">
              <AboutProject onOpenFeedback={onOpenFeedback} />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
