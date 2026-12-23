import { ALargeSmall, Globe, House, Moon } from 'lucide-react';
import { navSections, type NavTab } from '../navSections';
import type { LucideIcon } from 'lucide-react';
import { LANGS, LANG_CODE, LANG_NAME, useLang, useT, type Lang } from '../../i18n';
import type { ThemeChoice } from '../../hooks/useTheme';

const pressed = (on: boolean) => `h-tap flex-1 rounded-inset border text-label font-semibold ${on ? 'border-ink bg-ink text-bg' : 'border-edge text-ink-2 hover:border-ink-3 hover:text-ink'}`;

export interface Choice<T> {
  id: T;
  label: string;
  /** The name when the label alone is not enough to find it by voice, as a language's code. */
  name?: string;
  lang?: string;
}

/**
 * A labelled row of choices, one pressed. The heading beside the group is for the eye; the
 * group carries the name. Every setting is one of these, in the settings screen and the menu.
 */
export function Choices<T extends string | number | boolean>({ icon: Icon, label, choices, value, onChoose }: { icon: LucideIcon; label: string; choices: Choice<T>[]; value: T; onChoose: (id: T) => void }) {
  return (
    <div>
      <div className="mb-1.5 flex items-center gap-2 px-1 text-label text-ink-3">
        <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
        {label}
      </div>
      {/* Wraps only when the words do not fit: the four tabs at 200 % text ran 41 px past the drawer. */}
      <div role="group" aria-label={label} className="flex flex-wrap gap-1">
        {choices.map(({ id, label: words, name, lang }) => (
          <button key={String(id)} onClick={() => onChoose(id)} aria-pressed={value === id} aria-label={name} lang={lang} className={pressed(value === id)}>
            {words}
          </button>
        ))}
      </div>
    </div>
  );
}

/**
 * The three languages, each named in itself, with the code kept so "click GL" still finds it by
 * voice. Also in the menu and the desktop rail: whoever cannot read the language the app is in
 * has to find this without reading a word of it, so it is not left inside the settings.
 */
export function LanguageChoice({ setLang }: { setLang: (lang: Lang) => void }) {
  const t = useT();
  const lang = useLang();
  return <Choices icon={Globe} label={t.menu.language} choices={LANGS.map((code) => ({ id: code, label: LANG_CODE[code], name: `${LANG_CODE[code]}: ${LANG_NAME[code]}`, lang: code }))} value={lang} onChoose={setLang} />;
}

export interface SettingsProps {
  theme: ThemeChoice;
  setTheme: (choice: ThemeChoice) => void;
  largeText: boolean;
  setLargeText: (large: boolean) => void;
  start: NavTab;
  setStart: (tab: NavTab) => void;
}

/**
 * Dark, light or automatic, the text size and the tab to open on: the settings screen's first
 * group. Not the language: it had a copy here beside the one in the menu, and is now where it is
 * found at once, at the foot of the computer's rail and in the phone's «Máis».
 */
export function Settings({ theme, setTheme, largeText, setLargeText, start, setStart }: SettingsProps) {
  const t = useT();
  return (
    <div className="flex flex-col gap-3">
      <Choices
        icon={Moon}
        label={t.menu.theme}
        choices={[
          { id: 'auto' as ThemeChoice, label: t.menu.themeAutoShort },
          { id: 'light' as ThemeChoice, label: t.menu.themeLight },
          { id: 'dark' as ThemeChoice, label: t.menu.themeDark },
        ]}
        value={theme}
        onChoose={setTheme}
      />
      <Choices icon={ALargeSmall} label={t.menu.textSize} choices={[{ id: false, label: t.menu.textNormal }, { id: true, label: t.menu.textLarge }]} value={largeText} onChoose={setLargeText} />
      <Choices icon={House} label={t.menu.start} choices={navSections(t).map(({ id, label }) => ({ id, label }))} value={start} onChoose={setStart} />
    </div>
  );
}
