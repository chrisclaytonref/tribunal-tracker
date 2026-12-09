import { useCallback, useEffect, useState } from 'preact/hooks';
import { call } from '../api';

export interface Loaded<T> { data: T | null; error: string | null; reload: () => void }

/** Fetches an action (with an optional payload) on mount; `reload` fetches it again. */
export function useLoad<T>(action: string, payload?: unknown): Loaded<T> {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  const key = JSON.stringify(payload ?? null);
  useEffect(() => {
    let live = true;
    setError(null);
    call<T>(action, payload).then((d) => { if (live) setData(d); })
      .catch((e) => { if (live) setError(e instanceof Error ? e.message : String(e)); });
    return () => { live = false; };
  }, [action, key, tick]);
  const reload = useCallback(() => setTick((t) => t + 1), []);
  return { data, error, reload };
}

export function SlotBanner({ freeSlots }: { freeSlots: number }) {
  if (freeSlots >= 5) return null;
  const slots = freeSlots === 1 ? '1 suspension slot' : `${freeSlots} suspension slots`;
  return <p class="banner">Only {slots} left in the sheet. Ask the sheet owner to add more (see SETUP.md).</p>;
}
