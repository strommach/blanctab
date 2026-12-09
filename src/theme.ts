import type { Theme } from './types';

const THEME_KEY = 'blanctab:theme';
const media = window.matchMedia('(prefers-color-scheme: dark)');

function stored(): Theme | null {
  try {
    const t = localStorage.getItem(THEME_KEY);
    return t === 'light' || t === 'dark' ? t : null;
  } catch {
    return null;
  }
}

export function currentTheme(): Theme {
  return document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light';
}

function apply(theme: Theme): void {
  document.documentElement.dataset.theme = theme;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme === 'dark' ? '#18181b' : '#fbfaf8');
}

/** Explicitly toggles the theme; the choice then overrides the OS preference. */
export function toggleTheme(): Theme {
  const next: Theme = currentTheme() === 'dark' ? 'light' : 'dark';
  try {
    // Returning to the OS preference clears the override so it keeps following the system.
    const system: Theme = media.matches ? 'dark' : 'light';
    if (next === system) localStorage.removeItem(THEME_KEY);
    else localStorage.setItem(THEME_KEY, next);
  } catch {
    /* ignore */
  }
  apply(next);
  return next;
}

export function initTheme(onChange: (theme: Theme) => void): void {
  apply(stored() ?? (media.matches ? 'dark' : 'light'));
  media.addEventListener('change', () => {
    if (stored()) return;
    apply(media.matches ? 'dark' : 'light');
    onChange(currentTheme());
  });
}
