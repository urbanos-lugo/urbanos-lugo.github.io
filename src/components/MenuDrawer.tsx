import { ChevronRight } from 'lucide-react';
import { CloseButton } from './ui/controls';
import { CountBadge } from './ui/CountBadge';
import { NameStack } from './ui/NameStack';
import { Drawer } from './ui/Drawer';
import { Wordmark } from './ui/Wordmark';
import { tabLink } from '../hooks/useTabRoute';
import { useLang, useT } from '../i18n';
import { asideSections, type Tab } from './navSections';
import { AboutProject } from './ui/AboutProject';
import { LanguageChoice, type SettingsProps } from './ui/Settings';

interface MenuDrawerProps extends Pick<SettingsProps, 'start' | 'setLang'> {
  open: boolean;
  onClose: () => void;
  onOpenTab: (tab: Tab) => void;
  /** To the first screen of the tab the app opens on. */
  onHome: () => void;
  alertCount: number;
  onOpenFeedback: () => void;
}

/**
 * Everything consulted now and then, out of the way of everything consulted every time.
 * Favourites are deliberately NOT here: they are the home screen.
 */
export function MenuDrawer({ open, onClose, onOpenTab, onHome, alertCount, onOpenFeedback, ...settings }: MenuDrawerProps) {
  const t = useT();
  const lang = useLang();

  return (
    <Drawer open={open} onClose={onClose} label={t.menu.open} closeLabel={t.menu.close}>
      <div className="flex items-center justify-between border-b border-edge px-cap-4.5 py-4">
        <Wordmark
          start={settings.start}
          onHome={() => {
            onHome();
            onClose();
          }}
        />
        <CloseButton label={t.menu.close} onClick={onClose} />
      </div>

      <div className="flex flex-col gap-0.5 px-2.5 py-3">
        {asideSections(t, alertCount).map(({ id, Icon, label, badge, name }) => (
          <a
            key={id}
            {...tabLink(
              id,
              (tab) => {
                onOpenTab(tab);
                onClose();
              },
              lang,
            )}
            aria-label={name}
            className="flex min-h-14 items-center gap-4 rounded-card px-cap-3 py-2 text-left"
          >
            <Icon className={`h-5 w-5 shrink-0 ${id === 'info' ? 'text-warn-ink' : 'text-ink-2'}`} aria-hidden="true" />
            <NameStack name={label} size="emph" />
            {/* A space the row does not draw, between the words and the count: run together, the
                text read "servizo1", which did not match the name "servizo (1)" (2.5.3). */}{' '}
            <CountBadge n={badge} />
            {/* Decoration, the whole row is the link: it goes where the drawer is narrow for its
                text, and the first link's words had broken mid-word, "servi-zo". */}
            <ChevronRight className="hidden h-4.5 w-4.5 shrink-0 text-ink-3 @min-chevron:block" aria-hidden="true" />
          </a>
        ))}
        <div className="px-3 py-2">
          <LanguageChoice setLang={settings.setLang} />
        </div>
      </div>

      {/* Who made this, and what it does with you: the person holding the phone was the only one not being told. */}
      <div className="mt-auto flex flex-col gap-1 border-t border-line p-5 text-label text-ink-3">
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
    </Drawer>
  );
}
