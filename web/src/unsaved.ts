// Unsaved-changes guard. Forms report whether they hold edits that aren't saved; leaving the
// page, switching screens or opening another row asks first instead of silently losing them.
import { useEffect } from 'preact/hooks';

const dirty = new Set<string>();
export const DISCARD_MESSAGE = 'You have changes that are not saved. Discard them?';

export function setUnsaved(key: string, on: boolean): void {
  if (on) dirty.add(key);
  else dirty.delete(key);
}

export const hasUnsaved = (): boolean => dirty.size > 0;

/** True when it's fine to move on: nothing unsaved, or the person agreed to discard it. */
export function confirmDiscard(): boolean {
  return !hasUnsaved() || window.confirm(DISCARD_MESSAGE);
}

/** Marks `key` as holding unsaved edits while `on`; cleared when the form goes away. */
export function useUnsaved(key: string, on: boolean): void {
  useEffect(() => {
    setUnsaved(key, on);
    return () => setUnsaved(key, false);
  }, [key, on]);
}

if (typeof window !== 'undefined') {
  window.addEventListener('beforeunload', (e) => {
    if (!hasUnsaved()) return;
    e.preventDefault();
    e.returnValue = '';
  });
}
