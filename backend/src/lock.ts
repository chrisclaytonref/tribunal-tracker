import { ApiError } from './errors';

export const BUSY_MESSAGE = 'The sheet is busy. Try again in a moment.';

export interface ScriptLock { tryLock(ms: number): boolean; releaseLock(): void }

/** Runs fn while holding the script lock; a lock timeout becomes a clear 'busy' error. */
export function runLocked<T>(lock: ScriptLock, fn: () => T, waitMs = 10000): T {
  if (!lock.tryLock(waitMs)) throw new ApiError('busy', BUSY_MESSAGE);
  try {
    return fn();
  } finally {
    lock.releaseLock();
  }
}
