import { useEffect, useState } from 'react';
import { TEXT_SIZE_STORAGE_KEY, THEME_STORAGE_KEY } from '../security/themeInit';
import { readString, writeString } from '../utils/storage';

export type ThemeChoice = 'auto' | 'light' | 'dark';

/**
 * Dark, light, or whatever the device says. Dark by default: this is read standing at a
 * pole, most often after nightfall. Only a choice is stored, so clearing site data returns
 * to dark; the inline theme script reads the same key before the first paint.
 */
export function useTheme(): [ThemeChoice, (choice: ThemeChoice) => void] {
  const [choice, setChoice] = useState<ThemeChoice>(() => {
    const stored = readString(THEME_STORAGE_KEY);
    return stored === 'light' || stored === 'auto' ? stored : 'dark';
  });

  useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const apply = () =>
      document.documentElement.classList.toggle('dark', choice === 'dark' || (choice === 'auto' && media.matches));
    apply();
    if (choice !== 'auto') return;
    media.addEventListener('change', apply);
    return () => media.removeEventListener('change', apply);
  }, [choice]);

  return [
    choice,
    (next) => {
      setChoice(next);
      writeString(THEME_STORAGE_KEY, next === 'dark' ? null : next);
    },
  ];
}

/**
 * The whole page a step larger, for whoever never found the phone's own text setting. Only
 * the choice is stored; the inline script adds the class before the first paint, this keeps
 * it in step after.
 */
export function useLargeText(): [boolean, (large: boolean) => void] {
  const [large, setLarge] = useState(() => readString(TEXT_SIZE_STORAGE_KEY) === 'large');
  useEffect(() => {
    document.documentElement.classList.toggle('text-large', large);
  }, [large]);
  return [
    large,
    (next) => {
      setLarge(next);
      writeString(TEXT_SIZE_STORAGE_KEY, next ? 'large' : null);
    },
  ];
}
