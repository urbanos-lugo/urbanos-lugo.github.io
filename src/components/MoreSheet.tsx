import { ChevronRight } from 'lucide-react';
import { CountBadge } from './ui/CountBadge';
import { Sheet, SheetItem } from './ui/Sheet';
import { tabLink } from '../hooks/useTabRoute';
import { useLang, useT } from '../i18n';
import type { Lang } from '../i18n';
import { asideSections, type Tab } from './navSections';
import { AboutProject } from './ui/AboutProject';
import { LanguageChoice } from './ui/Settings';
import { Wordmark } from './ui/Wordmark';
import type { NavTab } from './navSections';

export interface MoreSheetProps {
  onClose: () => void;
  onOpenTab: (tab: Tab) => void;
  alertCount: number;
  onOpenFeedback: () => void;
  setLang: (lang: Lang) => void;
  /** To the first screen of the tab the app opens on: the sheet's title, the app's name. */
  onHome: () => void;
  start: NavTab;
}

/**
 * The phone's «Máis» tab: everything consulted now and then, out of the way of everything
 * consulted every time, as a sheet rising from the tab that asked for it. The language is here
 * to be found at once; the computer has it at the foot of its rail. Favourites are deliberately
 * NOT here: they are the home screen, and the star in the search.
 */
export function MoreSheet({ onClose, onOpenTab, alertCount, onOpenFeedback, setLang, onHome, start }: MoreSheetProps) {
  const t = useT();
  const lang = useLang();

  return (
    <Sheet
      modal
      label={t.nav.more}
      title={
        <Wordmark
          start={start}
          onHome={() => {
            onHome();
            onClose();
          }}
        />
      }
      closeLabel={t.menu.close}
      onClose={onClose}
    >
      <div className="@container flex flex-col gap-0.5 px-2.5 py-3">
        {asideSections(t, alertCount).map(({ id, Icon, label, badge, name }) => (
          <SheetItem
            key={id}
            icon={Icon}
            label={label}
            name={name}
            iconClassName={id === 'info' ? 'text-warn-ink' : ''}
            {...tabLink(
              id,
              (tab) => {
                onOpenTab(tab);
                onClose();
              },
              lang,
            )}
          >
            {/* A space the row does not draw, between the words and the count: run together, the
                text read "servizo1", which did not match the name "servizo (1)" (2.5.3). */}{' '}
            <CountBadge n={badge} />
            {/* Decoration, the whole row is the link: it goes where the sheet is narrow for its
                text, and the first link's words had broken mid-word, "servi-zo". */}
            <ChevronRight className="hidden h-4.5 w-4.5 shrink-0 text-ink-3 @min-chevron:block" aria-hidden="true" />
          </SheetItem>
        ))}
        <div className="px-3 py-2">
          <LanguageChoice setLang={setLang} />
        </div>
      </div>

      {/* Who made this, and what it does with you: the person holding the phone was the only one not being told. */}
      <div className="flex flex-col gap-1 border-t border-line p-5 text-label text-ink-3">
        <span>{t.menu.sourceTimetables}</span>
        <span>{t.menu.sourceGeometry}</span>
        <span>{t.menu.sourceAddresses}</span>
        <span>{t.menu.sourceNoGps}</span>
        <div className="mt-2 flex flex-col gap-1 border-t border-line pt-2">
          <AboutProject
            onOpenFeedback={() => {
              onClose();
              onOpenFeedback();
            }}
          />
        </div>
      </div>
    </Sheet>
  );
}
