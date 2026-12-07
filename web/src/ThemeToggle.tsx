import { useState } from 'preact/hooks';
import { getThemeChoice, setThemeChoice, type ThemeChoice } from './theme';

const OPTIONS: { value: ThemeChoice; label: string }[] = [
  { value: 'auto', label: 'Auto' },
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
];

/** Auto / Light / Dark switch. Auto follows the device. */
export function ThemeToggle() {
  const [choice, setChoice] = useState<ThemeChoice>(getThemeChoice);
  return (
    <div class="theme-toggle" role="group" aria-label="Theme">
      {OPTIONS.map((o) => (
        <button
          type="button"
          key={o.value}
          aria-pressed={choice === o.value}
          onClick={() => { setThemeChoice(o.value); setChoice(o.value); }}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
