import { addDays, daysBetween, formatLongDate } from './dates';
import type { SuspensionCalc, SuspensionState } from '../../shared/types';

export interface SuspensionInput { weeks: number | null; hearingDate: string | null; backdatedTo: string | null }
export type { SuspensionCalc, SuspensionState } from '../../shared/types';

export function computeSuspension(s: SuspensionInput, today: string): SuspensionCalc {
  if (s.weeks === null || s.weeks === undefined || !s.hearingDate) {
    return {
      state: 'incomplete', start: null, lastDay: null, returnDate: null,
      served: 0, remaining: 0, backdateCredit: null,
      label: 'Incomplete: missing weeks or hearing date',
    };
  }
  const weeks = s.weeks;
  const start = s.backdatedTo ?? s.hearingDate;
  const lastDay = addDays(start, weeks * 7 - 1);
  const served = Math.min(weeks, Math.max(0, Math.floor(daysBetween(start, today) / 7)));
  const remaining = weeks - served;
  const backdateCredit = s.backdatedTo
    ? Math.min(weeks, Math.max(0, Math.floor(daysBetween(s.backdatedTo, s.hearingDate) / 7)))
    : null;
  // Not started while the start date is ahead; serving from the start date until every week is done.
  const state: SuspensionState = served >= weeks ? 'served' : today < start ? 'not_yet' : 'in_progress';
  const label =
    state === 'served' ? 'Served'
    : state === 'in_progress' ? `Serving: week ${served + 1} of ${weeks}`
    : `Starts ${formatLongDate(start)}`;
  return { state, start, lastDay, returnDate: addDays(lastDay, 1), served, remaining, backdateCredit, label };
}
