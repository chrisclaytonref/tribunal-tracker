// Light / dark theme. The choice (auto, light or dark) is remembered on this device;
// auto follows the device setting. The result is written to <html data-theme="light|dark">,
// which styles.css reads. index.html runs the same check before the page first paints.
export type ThemeChoice = 'auto' | 'light' | 'dark';

const KEY = 'tribunal-theme';
const DARK_QUERY = '(prefers-color-scheme: dark)';

const darkQuery = (): MediaQueryList | null =>
  typeof window.matchMedia === 'function' ? window.matchMedia(DARK_QUERY) : null;

export function getThemeChoice(): ThemeChoice {
  try {
    const v = localStorage.getItem(KEY);
    return v === 'light' || v === 'dark' ? v : 'auto';
  } catch {
    return 'auto';
  }
}

function resolve(choice: ThemeChoice): 'light' | 'dark' {
  if (choice !== 'auto') return choice;
  return darkQuery()?.matches ? 'dark' : 'light';
}

function apply(choice: ThemeChoice): void {
  document.documentElement.dataset.theme = resolve(choice);
}

export function setThemeChoice(choice: ThemeChoice): void {
  try {
    if (choice === 'auto') localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, choice);
  } catch {
    // Storage blocked: the choice still applies until the page is reloaded.
  }
  apply(choice);
}

/** Applies the saved choice and keeps Auto in step with the device. Call once at start-up. */
export function startTheme(): void {
  apply(getThemeChoice());
  darkQuery()?.addEventListener('change', () => {
    if (getThemeChoice() === 'auto') apply('auto');
  });
}
