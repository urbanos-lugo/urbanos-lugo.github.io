import { LANG_PREFIX } from '../routes';
import type { StorageKey } from '../utils/storage';

/** The key `useTheme` writes, named once so the two cannot drift apart. */
export const THEME_STORAGE_KEY = 'urbanos-lugo-theme' satisfies StorageKey;

/** The key `useLargeText` writes; the same script reads it, so the first paint is already at the chosen size. */
export const TEXT_SIZE_STORAGE_KEY = 'urbanos-lugo-text' satisfies StorageKey;

/** The text face (src/fonts.css): the first screen waits for it, so it paints in the face React paints in. */
export const TEXT_FACE = 'Atkinson Hyperlegible Next';

/** What a returning reader keeps that makes the home screen something other than its first-visit one. */
const LANG_KEY: StorageKey = 'urbanos-lugo-lang';
const KEPT_LISTS: StorageKey[] = ['urbanos_lugo_fav_stops', 'urbanos_lugo_fav_lines', 'urbanos-lugo-recent-stops'];
const KEPT_CHOICES: StorageKey[] = ['urbanos-lugo-start'];
const KEPT_IN_SESSION: StorageKey[] = ['urbanos-lugo-trip'];

/**
 * The script that runs before the first paint, and the page's only inline script.
 *
 * The theme: the app defaults to dark and is read outdoors at night, so a white frame while
 * React boots is the one thing worth blocking render for. `<html>` ships with `class="dark"`;
 * this only undoes it for the two stored choices.
 *
 * The first screen: the stops pages carry, hidden, the home a first-time reader gets
 * (src/firstScreen.tsx). This shows it only when the app is about to draw exactly that: no
 * query in the address (a `?parada=` opens a board), nothing kept from an earlier visit, and,
 * on a page whose address names no language, the language `pickLang` (routes.ts) will choose
 * being the page's own Galician. tools/test.ts runs this against `pickLang`. It is laid out
 * unseen first, so the text face is asked for, and shown once that face has loaded: painted in
 * the fallback, its paragraph came out a hair smaller than React's in the real face, and the
 * browser took React's for a new, later LCP (3.3 s instead of 1.7).
 *
 * Inlined rather than a file because the file cost a round trip on the critical path,
 * and `script-src` carries the SHA-256 of exactly these bytes. A hash admits one byte
 * sequence, narrower than 'self', and cannot survive drift, so this string is the only
 * copy: vite.config.ts inlines it, security/csp.ts hashes it, and tools/test.ts
 * re-derives the digest from the built HTML.
 */
export const THEME_INIT_SOURCE = `(function () {
  var root = document.documentElement;
  // The keyboard lays the page out above it where the browser takes the request (Chromium, which
  // has navigator.virtualKeyboard); elsewhere useKeyboardFit fits the page to what it leaves. In
  // the page itself the key reached Safari too, which logs every viewport key it does not know.
  if ('virtualKeyboard' in navigator) {
    var viewport = document.querySelector('meta[name=viewport]');
    if (viewport) viewport.setAttribute('content', viewport.getAttribute('content') + ', interactive-widget=resizes-content');
  }
  try {
    if (localStorage.getItem('${TEXT_SIZE_STORAGE_KEY}') === 'large') root.classList.add('text-large');
    var stored = localStorage.getItem('${THEME_STORAGE_KEY}');
    if (stored === 'light') {
      root.classList.remove('dark');
    } else if (stored === 'auto' && !window.matchMedia('(prefers-color-scheme: dark)').matches) {
      root.classList.remove('dark');
    }
  } catch (e) {
    // Private browsing throws instead of returning null. The default already applies.
  }
  try {
    if (location.search) return;
    var lists = ${JSON.stringify(KEPT_LISTS)};
    for (var i = 0; i < lists.length; i++) if ((JSON.parse(localStorage.getItem(lists[i]) || '[]') || []).length) return;
    var choices = ${JSON.stringify(KEPT_CHOICES)};
    for (var j = 0; j < choices.length; j++) if (localStorage.getItem(choices[j]) !== null) return;
    var session = ${JSON.stringify(KEPT_IN_SESSION)};
    for (var k = 0; k < session.length; k++) if (sessionStorage.getItem(session[k]) !== null) return;
    if (root.lang === 'gl') {
      var langs = ${JSON.stringify(Object.keys(LANG_PREFIX))};
      var chosen = localStorage.getItem('${LANG_KEY}');
      var browser = (navigator.language || '').slice(0, 2).toLowerCase();
      var lang = langs.indexOf(chosen) >= 0 ? chosen : langs.indexOf(browser) >= 0 ? browser : 'gl';
      if (lang !== 'gl') return;
    }
    root.setAttribute('data-first-screen', '');
    document.fonts.addEventListener('loadingdone', function (event) {
      for (var f = 0; f < event.fontfaces.length; f++) if (event.fontfaces[f].family.replace(/["']/g, '') === '${TEXT_FACE}') root.setAttribute('data-first-screen', 'ready');
    });
  } catch (e) {
    // Storage refused or unreadable: the app draws what it draws, as before this existed.
  }
})();`;
