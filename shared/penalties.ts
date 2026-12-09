import type { PenaltyDTO } from './types';

/** True when the penalty is in force on any day of from..to (inclusive). A backwards range is swapped. */
export function activeBetween(p: PenaltyDTO, from: string, to: string): boolean {
  if (p.needsDetails) return true;
  const lo = from <= to ? from : to;
  const hi = from <= to ? to : from;
  if (p.from !== null && p.from > hi) return false;
  return p.until === null || p.until >= lo;
}
