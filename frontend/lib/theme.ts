export type ThemePreference = 'light' | 'dark' | 'system';

const STORAGE_KEY = 'sai_theme_pref';

export function readThemePreference(): ThemePreference {
  try {
    const val = window.localStorage.getItem(STORAGE_KEY);
    if (val === 'light' || val === 'dark' || val === 'system') return val;
  } catch {
    // Ignore storage unavailability
  }
  return 'dark';
}

export function applyThemePreference(pref: ThemePreference): 'light' | 'dark' {
  try {
    window.localStorage.setItem(STORAGE_KEY, pref);
  } catch {
    // Ignore
  }
  const prefersDark =
    typeof window !== 'undefined' &&
    window.matchMedia &&
    window.matchMedia('(prefers-color-scheme: dark)').matches;
  const resolved: 'light' | 'dark' = pref === 'system' ? (prefersDark ? 'dark' : 'light') : pref;
  const root = document.documentElement;
  if (resolved === 'dark') {
    root.classList.add('dark');
  } else {
    root.classList.remove('dark');
  }
  return resolved;
}
