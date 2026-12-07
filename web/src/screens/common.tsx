import { useCallback, useEffect, useState } from 'preact/hooks';
import { call } from '../api';

export interface Loaded<T> { data: T | null; error: string | null; reload: () => void }

/** Fetches an action on mount; `reload` fetches it again. */
export function useLoad<T>(action: string): Loaded<T> {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    let live = true;
    setError(null);
    call<T>(action).then((d) => { if (live) setData(d); })
      .catch((e) => { if (live) setError(e instanceof Error ? e.message : String(e)); });
    return () => { live = false; };
  }, [action, tick]);
  const reload = useCallback(() => setTick((t) => t + 1), []);
  return { data, error, reload };
}

export function SlotBanner({ freeSlots }: { freeSlots: number }) {
  if (freeSlots >= 5) return null;
  return <p class="banner">Only {freeSlots} suspension slots left in the sheet. Ask the sheet owner to add more (see SETUP.md).</p>;
}
